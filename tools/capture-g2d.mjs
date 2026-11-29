// ─────────────────────────────────────────────
// G-2d단계의 화면과 측정: 검사의 새 공격 동작과 판정 각도 후보(게임 코드가 아닙니다. 2026-11-29)
//
//   node tools/capture-g2d.mjs [꼬리표] [fight]   → docs/style/compare/g2d_*_<꼬리표>.png   (fight를 붙이면 화면과 1)을 건너뛰고 2)만 잽니다)
//
// 디렉터가 검사의 공격 동작을 다시 만들었고(1타 = 오른쪽 뒤에서 왼쪽 뒤로, 2타 = 그 반대) 판정의 각도를 동작에 맞춰 다시 골랐습니다:
// 90 / 120 / 150 / 180도를 견줘 보고 **100도**로 정했고, 대검도 120 → 140도로 넓혔습니다(2026-11-29). 견준 값은 이 파일의 ARCS에 기록으로 남아 있습니다(설정에는 고른 값만 있습니다).
// 찍는 것
//   g2d_arc_sheet     각도 후보마다 한 줄: 1타와 2타의 0 ~ 3프레임(판정 보기 켬. 흰 선 = 몸 반지름과 그 각도의 부채꼴). 캐릭터는 화면 아래(카메라 쪽)를 봅니다
//   g2d_arc<각도>     그 각도의 한 줄만 크게
// 재는 것(콘솔)
//   1) 누른 뒤 검이 조준 방향을 지나는 때(60 / 144fps. 맞혀서 히트 스톱이 걸렸을 때와 아닐 때, 섞는 시간 attackBlend가 지금 값일 때와 0일 때)
//   2) 각도마다 한 번 휘두를 때 맞는 몹의 수와 방 하나를 치우는 시간: 몹이 가장 많은 방(5마리)을 단순한 조작으로 여러 번 치워 봅니다.
//      게임을 멈춘 채 도구가 캐릭터·몹·침식의 갱신을 60fps로 직접 돌립니다(그리지 않으므로 빠릅니다). 히트 스톱도 게임처럼 셉니다.
//      조작(셋): "가까운 몹" = 가장 가까운 몹을 조준 / "가장 많이" = 그 순간 가장 많은 몹이 맞는 방향을 조준(조준을 잘하는 사람) /
//                "모아서" = 다가오는 몹(근접, 돌진)이 살아 있는 동안에는 걸어가지 않고 제자리에서 기다렸다가 가장 많이 맞는 방향을 조준(몹을 모아 치는 사람. 넓은 각도에 가장 유리한 쪽).
//                앞의 둘은 닿는 거리 밖이면 가장 가까운 몹에게 걸어가고, 셋 다 닿는 거리 안에 몹이 있으면 공격을 누릅니다. 구르지 않고 피하지 않습니다(맞아도 멈추지 않으므로 치우는 시간에는 영향이 없습니다).
//      방과 몹의 자리는 시드로 정해서 각도마다 같은 방에서 시작합니다. **밸런스 값은 바꾸지 않습니다(재기만 합니다)**
//      대검도 같은 방법으로 그전 각도(120)와 지금 각도(140)를 잽니다
// 모델, 판정 각도의 후보, 공격 동작을 고치면 다시 돌립니다
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const TAG = process.argv[2] || "v1";
const PORT = 5199;
const CROP_SIZE = 560;
const FPS = 30;          // 동작을 만든 프레임(30fps)
const ROOMS = 12;        // 각도·조작·층마다 치워 보는 방의 수
const FLOORS = [[1, "1층(근접 3 + 돌진 2)"], [16, "16층(근접 2 + 돌진·사수·침식술사)"]];
const ONLY_FIGHT = process.argv[3] === "fight";
const ARCS = [90, 100, 120, 150, 180];   // 견줘 본 검사의 판정 각도(도). 고른 값은 100
const GREAT_ARCS = [120, 140];           // 대검: 그전 값과 지금 값

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const server = await createServer({ root: ROOT, logLevel: "error", server: { port: PORT, strictPort: true } });
  await server.listen();
  const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] });
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on("pageerror", function (error) { errors.push(String(error)); });
    await page.goto("http://localhost:" + PORT + "/", { waitUntil: "networkidle" });
    await page.waitForTimeout(1200);
    await page.addStyleTag({ content: "#devToggle, #devPanel, #hud { display: none !important; }" });
    const file = function (name) { return path.join(OUT_DIR, "g2d_" + name + "_" + TAG + ".png"); };
    const sheet = async function (name, shots, cols, title, width) {
      const pageB = await context.newPage();
      const cells = shots.map(function (s) {
        return "<figure><img src=\"data:image/png;base64," + s.buffer.toString("base64") + "\"><figcaption>" + s.label + "</figcaption></figure>";
      }).join("");
      await pageB.setContent("<style>body{margin:0;display:inline-block;background:#0d0f14;color:#e9edf2;font:15px sans-serif;padding:14px}h1{font-size:17px;margin:0 0 10px}" +
        ".g{display:grid;grid-template-columns:repeat(" + cols + ",auto);gap:8px;width:max-content}figure{margin:0}img{display:block;width:" + width + "px}figcaption{padding:4px 0 6px;max-width:" + width + "px}</style>" +
        "<h1>" + title + "</h1><div class=g>" + cells + "</div>");
      const box = await pageB.locator("body").boundingBox();
      await pageB.setViewportSize({ width: Math.ceil(box.width), height: Math.ceil(box.height) });
      await pageB.locator("body").screenshot({ path: file(name), type: "png" });
      await pageB.close();
      console.log("저장:", path.relative(ROOT, file(name)));
    };
    const crop = async function () {
      const at = await page.evaluate(async function () {
        const scene = await import("/src/scene.js");
        const { player } = await import("/src/player.js");
        const v = player.position.clone();
        v.y = 0.6;
        v.project(scene.camera);
        return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
      });
      return { x: Math.round(Math.max(0, Math.min(1920 - CROP_SIZE, at.x - CROP_SIZE / 2))), y: Math.round(Math.max(0, Math.min(1080 - CROP_SIZE, at.y - CROP_SIZE / 2))), width: CROP_SIZE, height: CROP_SIZE };
    };

    // 탑 1층의 빈 방, 가까이 당긴 화면, 판정 보기 켬
    const ready = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { game, enemies, room } = await import("/src/state.js");
      const { startRun } = await import("/src/run.js");
      const { removeEnemy } = await import("/src/enemy.js");
      const { debugPetsOff } = await import("/src/pet.js");
      const { changeViewTiles } = await import("/src/scene.js");
      const { repaintRoom } = await import("/src/room.js");
      const { setHitView } = await import("/src/hitview.js");
      const { onSwing } = await import("/src/combat.js");
      const P = await import("/src/player.js");
      for (let i = 0; i < 100 && P.playerModelName() !== "catSwordsman"; i++) await new Promise(function (r) { setTimeout(r, 50); });
      CONFIG.rooms.eliteRelicChance = 0;
      debugPetsOff(true);
      game.seed = 20261129;
      startRun("sword");
      await new Promise(function (r) { setTimeout(r, 1700); });
      while (enemies.length > 0) removeEnemy(enemies[0]);
      game.paused = true;
      game.time = 9999;
      CONFIG.camera.follow.viewTilesAcross = 9;
      changeViewTiles(0);
      repaintRoom();
      CONFIG.hitView.hold = 999;
      setHitView(true);
      let home = { x: 0, z: 0 }, best = -1;
      for (let x = -room.halfW + 7; x <= room.halfW - 7; x += 1) for (let z = -room.halfH + 7; z <= room.halfH - 7; z += 1) {
        let gap = 99;
        for (const p of room.pillars) gap = Math.min(gap, Math.hypot(p.x - x, p.z - z));
        if (gap > best) { best = gap; home = { x: x, z: z }; }
      }
      P.player.position.set(home.x, 0, home.z);
      window.__home = home;
      window.__arc0 = CONFIG.characters.sword.attackArcDeg;
      window.__swingHits = 0;
      onSwing(function (info) { window.__swingHits = info.hits.length; });
      return { model: P.playerModelName(), arc: CONFIG.characters.sword.attackArcDeg, report: P.playerModelReport() };
    });
    console.log("준비:", JSON.stringify(ready));
    await page.waitForTimeout(500);

    // ── 화면: 각도마다 1타와 2타의 0 ~ 3프레임(동작 그대로의 자세: 섞지 않습니다) ──
    // step: { arc 각도를 바꾸고 처음 상태로 } / { attack } / { dt }
    const pose = function (step) {
      return page.evaluate(async function (s) {
        const { CONFIG } = await import("/src/config.js");
        const { game } = await import("/src/state.js");
        const { attack } = await import("/src/combat.js");
        const { setHitView } = await import("/src/hitview.js");
        const P = await import("/src/player.js");
        game.paused = true; game.hitStop = 0; game.time = 9999;
        if (s.arc) {
          CONFIG.characters.sword.attackArcDeg = s.arc;
          setHitView(false); setHitView(true);       // 앞 각도의 부채꼴을 지웁니다
          P.setCharacterModel(false); P.setCharacterModel(true);   // 번갈아 베기의 차례를 처음으로
          P.player.position.set(window.__home.x, 0, window.__home.z);
          P.player.rotation.y = 0;                    // 화면 아래(카메라 쪽)를 봅니다
          P.playerActor().update(0);
        }
        const keep = { a: CONFIG.anim.attackBlend, b: CONFIG.anim.blend };
        CONFIG.anim.attackBlend = 0; CONFIG.anim.blend = 0;
        if (s.attack) { game.attackCd = 0; attack(); P.playerActor().update(0); }
        if (s.dt) P.playerActor().update(s.dt);
        CONFIG.anim.attackBlend = keep.a; CONFIG.anim.blend = keep.b;
        return P.playerModelClip();
      }, step);
    };
    const all = [];
    for (const arc of ONLY_FIGHT ? [] : ARCS) {
      const row = [];
      await pose({ arc: arc });
      await page.waitForTimeout(450);   // 카메라가 캐릭터를 따라와 멈출 때까지
      for (const hit of [1, 2]) {
        await pose({ attack: true });
        for (let f = 0; f <= 3; f++) {
          if (f > 0) await pose({ dt: 1 / FPS });
          await page.waitForTimeout(150);
          row.push({ label: arc + "도 · " + hit + "타 " + f + "프레임 (" + (f / FPS).toFixed(3) + "초)", buffer: await page.screenshot({ type: "png", clip: await crop() }) });
        }
        await pose({ dt: 0.5 });   // 동작을 끝까지(다음 공격이 이 자세에서 이어집니다)
      }
      await sheet("arc" + arc, row, 4, "검 판정 각도 " + arc + "도: 위 = 1타(오른쪽 뒤 → 왼쪽 뒤), 아래 = 2타(그 반대). 흰 선 = 판정(몸 반지름 0.5칸, 공격 범위 2.6칸 · " + arc + "도). 판정은 0프레임(누른 순간)에 한 번", 420);
      for (const s of row) all.push(s);
    }
    if (all.length > 0) await sheet("arc_sheet", all, 8, "검 판정 각도의 후보(한 줄에 하나): " + ARCS.join(" / ") + "도. 왼쪽 넷 = 1타의 0 ~ 3프레임, 오른쪽 넷 = 2타의 0 ~ 3프레임. 캐릭터는 화면 아래를 봅니다", 300);
    await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { setHitView } = await import("/src/hitview.js");
      CONFIG.characters.sword.attackArcDeg = window.__arc0;
      setHitView(false);
    });

    // ── 1) 누른 뒤 검이 조준 방향을 지나는 때 ──
    // 게임의 차례 그대로(캐릭터의 갱신 → 공격. 공격한 프레임에는 동작이 아직 한 번도 흐르지 않은 채로 그려집니다) 정해진 프레임 길이로 돌리며
    // 프레임마다 검 끝의 방향(조준 방향 기준. + = 캐릭터의 왼쪽)을 적습니다. hitStop이 있으면 게임처럼 그동안 갱신을 건너뜁니다
    const late = function (opts) {
      return page.evaluate(async function (o) {
        const { CONFIG } = await import("/src/config.js");
        const { game } = await import("/src/state.js");
        const { attack } = await import("/src/combat.js");
        const { keys, mouse } = await import("/src/input.js");
        const P = await import("/src/player.js");
        const V3 = P.player.position.constructor, M4 = P.player.matrixWorld.constructor;
        const keep = CONFIG.anim.attackBlend;
        CONFIG.anim.attackBlend = o.blend;
        for (const k in keys) keys[k] = false;
        mouse.down = false;
        game.paused = true; game.hitStop = 0; game.attackCd = 0; game.roll = 0; game.time = 9999;
        P.setCharacterModel(false); P.setCharacterModel(true);
        P.player.position.set(window.__home.x, 0, window.__home.z);
        const dt = 1 / o.fps;
        for (let i = 0; i < 40; i++) P.updatePlayer(dt);
        const v = new V3();
        const angle = function () {
          const actor = P.playerActor();
          P.player.updateMatrixWorld(true);
          const inv = new M4().copy(P.player.matrixWorld).invert();
          const sword = actor.meshes.find(function (m) { return !m.isSkinnedMesh; });
          const hand = new V3().setFromMatrixPosition(sword.matrixWorld).applyMatrix4(inv);
          let far = -1, tip = null;
          const pos = sword.geometry.attributes.position;
          for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(sword.matrixWorld).applyMatrix4(inv); const d = v.distanceTo(hand); if (d > far) { far = d; tip = v.clone(); } }
          return Math.atan2(tip.x, tip.z) * 180 / Math.PI;
        };
        const rows = [];
        // o.swings번 휘두릅니다(공격 간격마다). 마지막 휘두르기를 봅니다
        let t = 0, swung = 0, pressAt = -1, next = 0, cross = null, first = null, prev = null;
        for (let i = 0; i < 400 && (pressAt < 0 || t - pressAt < 0.3); i++) {
          if (game.hitStop > 0) { game.hitStop -= dt; }
          else {
            P.updatePlayer(dt);
            if (swung < o.swings && t >= next - 1e-9) {
              game.attackCd = 0;
              attack();
              swung += 1; next = t + CONFIG.characters.sword.attackCooldown;
              if (o.hitStop) game.hitStop = o.hitStop;   // 적을 맞혔을 때의 멈춤(combat.js가 거는 값)
              if (swung === o.swings) pressAt = t;
            }
          }
          const a = angle();
          if (pressAt >= 0) {
            const since = Math.round((t - pressAt) * 1000) / 1000;
            if (rows.length < 9) rows.push(since + "초 " + Math.round(a) + "도");
            // 1타는 오른쪽(-) → 왼쪽(+), 2타는 그 반대로 지나갑니다
            if (cross === null && prev !== null && t > pressAt && Math.sign(a) !== Math.sign(prev) && Math.abs(a - prev) < 250) cross = since;
            if (first === null && prev !== null && t > pressAt && Math.abs(a - prev) > 3) first = since;
          }
          prev = a;
          t += dt;
        }
        CONFIG.anim.attackBlend = keep;
        return { cross: cross, first: first, rows: rows.join(" → ") };
      }, opts);
    };
    console.log("\n누른 뒤 검이 조준 방향을 지나는 때(화면에 그려지는 프레임 기준. 판정은 0초) | 경우 | 검이 움직이기 시작한 프레임 | 검이 조준 방향을 지난 프레임 | 프레임마다의 검의 방향(+ = 캐릭터의 왼쪽)");
    const hitStop = 0.05;
    for (const c of ONLY_FIGHT ? [] : [
      ["60fps · 1타 · 빈 휘두르기 · 섞기 0.03초(지금)", { fps: 60, swings: 1, blend: 0.03, hitStop: 0 }],
      ["60fps · 1타 · 맞힘(히트 스톱 0.05초) · 섞기 0.03초(지금)", { fps: 60, swings: 1, blend: 0.03, hitStop: hitStop }],
      ["60fps · 1타 · 빈 휘두르기 · 섞기 0", { fps: 60, swings: 1, blend: 0, hitStop: 0 }],
      ["60fps · 1타 · 맞힘 · 섞기 0", { fps: 60, swings: 1, blend: 0, hitStop: hitStop }],
      ["60fps · 2타(연타) · 빈 휘두르기 · 섞기 0.03초(지금)", { fps: 60, swings: 2, blend: 0.03, hitStop: 0 }],
      ["60fps · 2타(연타) · 맞힘 · 섞기 0.03초(지금)", { fps: 60, swings: 2, blend: 0.03, hitStop: hitStop }],
      ["144fps · 1타 · 빈 휘두르기 · 섞기 0.03초(지금)", { fps: 144, swings: 1, blend: 0.03, hitStop: 0 }],
      ["144fps · 1타 · 맞힘 · 섞기 0.03초(지금)", { fps: 144, swings: 1, blend: 0.03, hitStop: hitStop }],
      ["144fps · 1타 · 맞힘 · 섞기 0", { fps: 144, swings: 1, blend: 0, hitStop: hitStop }],
    ]) {
      const r = await late(c[1]);
      console.log("  " + c[0] + " | " + r.first + "초 | " + r.cross + "초 | " + r.rows);
    }

    // ── 2) 각도마다 한 번 휘두를 때 맞는 몹의 수와 방 하나를 치우는 시간 ──
    const fight = function (opts) {
      return page.evaluate(async function (o) {
        const { CONFIG } = await import("/src/config.js");
        const { game, enemies } = await import("/src/state.js");
        const { startFloor } = await import("/src/floor.js");
        const { updateEnemies } = await import("/src/enemy.js");
        const { updateErosion } = await import("/src/erosion.js");
        const { collectAllDrops } = await import("/src/drop.js");
        const { attack } = await import("/src/combat.js");
        const { keys, mouse } = await import("/src/input.js");
        const P = await import("/src/player.js");
        // 시드 난수: 각도가 달라도 같은 방, 같은 몹의 자리에서 시작합니다
        let s = o.seed >>> 0;
        const realRandom = Math.random;
        Math.random = function () { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
        const sword = CONFIG.characters[o.char || "sword"];   // 재는 캐릭터(이름은 sword지만 대검도 이 값으로 잽니다)
        const keep = { arc: sword.attackArcDeg, mobs: CONFIG.enemy.mobsPerRoom, char: game.character };
        game.character = o.char || "sword";
        sword.attackArcDeg = o.arc;
        CONFIG.enemy.mobsPerRoom = [keep.mobs[1], keep.mobs[1]];   // 몹이 가장 많은 방
        game.seed = o.seed;
        game.floor = o.floor;
        game.paused = true;
        startFloor("normal");
        const mobs = enemies.length;
        for (const k in keys) keys[k] = false;
        game.attackCd = 0; game.roll = 0; game.hitStop = 0;
        const range = sword.attackRange, half = o.arc * Math.PI / 360;
        const dt = 1 / 60;
        let t = 0, swings = 0, hitSwings = 0, hits = 0, max = 0;
        const counts = [0, 0, 0, 0, 0, 0];
        // 그 방향으로 휘두르면 맞는 몹의 수(게임의 판정과 같은 식: combat.js의 swingDistance)
        const wouldHit = function (yaw) {
          let n = 0;
          const fx = Math.sin(yaw), fz = Math.cos(yaw);
          for (const e of enemies) {
            const dx = e.group.position.x - P.player.position.x, dz = e.group.position.z - P.player.position.z;
            const d = Math.hypot(dx, dz);
            if (d > range + e.radius) continue;
            const ang = Math.acos(Math.max(-1, Math.min(1, d > 0.0001 ? (dx * fx + dz * fz) / d : 1)));
            if (d > 1.0 && ang > half) continue;
            n += 1;
          }
          return n;
        };
        while (enemies.length > 0 && t < 120) {
          game.time = 9999;
          game.buffs.invuln = 9999;   // 맞아도 시간을 잃지 않게(맞는다고 캐릭터가 멈추지는 않습니다)
          if (game.hitStop > 0) { game.hitStop -= dt; t += dt; continue; }
          // 가장 가까운 몹
          let near = null, nd = 1e9;
          for (const e of enemies) { const d = Math.hypot(e.group.position.x - P.player.position.x, e.group.position.z - P.player.position.z) - e.radius; if (d < nd) { nd = d; near = e; } }
          const dx = near.group.position.x - P.player.position.x, dz = near.group.position.z - P.player.position.z;
          const dist = Math.hypot(dx, dz) || 1;
          let coming = false;   // 다가오는 몹(멈추는 거리가 없는 종류: 근접, 돌진)이 살아 있는지
          for (const e of enemies) if (e.type.stopAt === undefined) coming = true;
          const walk = nd > range * 0.75 && !(o.policy === "wait" && coming);   // 닿는 거리의 3/4보다 멀면 다가갑니다("모아서"는 다가오는 몹이 있는 동안 기다립니다)
          keys.KeyD = walk && dx > 0.38 * dist; keys.KeyA = walk && dx < -0.38 * dist;
          keys.KeyS = walk && dz > 0.38 * dist; keys.KeyW = walk && dz < -0.38 * dist;
          mouse.down = nd <= range;
          P.updatePlayer(dt);
          // 조준: 캐릭터의 갱신이 마우스로 정한 방향을 조작의 방향으로 덮어씁니다(판정은 player.rotation.y를 봅니다)
          let yaw = Math.atan2(dx, dz);
          if (o.policy !== "near" && mouse.down) {
            let bestN = wouldHit(yaw), bestYaw = yaw;
            for (let i = 1; i <= 36; i++) for (const side of [1, -1]) {
              const y = yaw + side * i * Math.PI / 36;
              const n = wouldHit(y);
              if (n > bestN) { bestN = n; bestYaw = y; }   // 같으면 가까운 몹 쪽에 더 가까운 방향
            }
            yaw = bestYaw;
          }
          P.player.rotation.y = yaw;
          if (P.wantsAttack()) {
            window.__swingHits = 0;
            attack();
            swings += 1;
            const n = window.__swingHits;
            if (n > 0) { hitSwings += 1; hits += n; max = Math.max(max, n); }
            counts[Math.min(5, n)] += 1;
          }
          updateEnemies(dt);
          updateErosion(dt);
          t += dt;
        }
        const left = enemies.length;
        mouse.down = false;
        for (const k in keys) keys[k] = false;
        collectAllDrops();
        sword.attackArcDeg = keep.arc;
        game.character = keep.char;
        CONFIG.enemy.mobsPerRoom = keep.mobs;
        Math.random = realRandom;
        return { mobs: mobs, time: t, swings: swings, hitSwings: hitSwings, hits: hits, max: max, counts: counts, left: left };
      }, opts);
    };
    const r2 = function (n) { return Math.round(n * 100) / 100; };
    for (const who of [["sword", "검사", ARCS], ["great", "대검", GREAT_ARCS]])
    for (const policy of [["near", "가까운 몹을 조준"], ["best", "가장 많이 맞는 방향을 조준"], ["wait", "모아서(다가오는 몹을 제자리에서 기다렸다가 가장 많이 맞는 방향)"]]) {
      for (const floor of FLOORS) {
        console.log("\n" + who[1] + " · 한 번 휘두를 때 맞는 몹의 수 · " + floor[1] + " · 조작: " + policy[1] + " · 방 " + ROOMS + "개(몹 5마리)" +
          "\n  각도 | 맞힌 휘두르기 한 번의 평균 | 최대 | 1 / 2 / 3 / 4 / 5마리가 맞은 휘두르기의 비율 | 빈 휘두르기 | 방 하나를 치우는 시간(평균 · 가장 빠른 방 ~ 가장 느린 방) | 방 하나의 휘두르기 수 | 못 치운 방");
        for (const arc of who[2]) {
          let swings = 0, hitSwings = 0, hits = 0, max = 0, time = 0, fast = 1e9, slow = 0, stuck = 0;
          const counts = [0, 0, 0, 0, 0, 0];
          for (let i = 0; i < ROOMS; i++) {
            const r = await fight({ arc: arc, floor: floor[0], seed: 7000 + floor[0] * 100 + i, policy: policy[0], char: who[0] });
            swings += r.swings; hitSwings += r.hitSwings; hits += r.hits; max = Math.max(max, r.max); time += r.time;
            fast = Math.min(fast, r.time); slow = Math.max(slow, r.time);
            if (r.left > 0) stuck += 1;
            r.counts.forEach(function (c, k) { counts[k] += c; });
          }
          const share = [1, 2, 3, 4, 5].map(function (k) { return Math.round(counts[k] / Math.max(1, hitSwings) * 100) + "%"; }).join(" / ");
          console.log("  " + [arc + "도", r2(hits / Math.max(1, hitSwings)), max, share, Math.round(counts[0] / Math.max(1, swings) * 100) + "%",
            r2(time / ROOMS) + "초 · " + r2(fast) + " ~ " + r2(slow), r2(swings / ROOMS), stuck].join(" | "));
        }
      }
    }

    console.log("\n페이지 오류 " + errors.length + "건");
    for (const error of errors) console.log("  " + error);
  } finally {
    await browser.close();
    await server.close();
  }
}

main().catch(function (error) {
  console.error(error);
  process.exit(1);
});
