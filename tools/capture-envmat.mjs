// ─────────────────────────────────────────────
// G-4단계 환경 재질(바닥·벽 텍스처, 화로 기둥 모델): 화면과 측정(게임 코드가 아닙니다. 2026-12-02)
//
//   node tools/capture-envmat.mjs [꼬리표] [shots | details | collide | grain]   → docs/style/compare/envmat_*_<꼬리표>.png
//
// shots    새 것과 예전 것을 나란히: 초록 구간(가로 15타일 방), 하늘색 구간(가로 19타일 방), 보스 방(envmat_<장소>_<new | old>, envmat_<장소>_sheet), 네 구간의 새 것(envmat_biomes).
//          방은 시드를 차례로 넣어 보며 그 폭이고 기둥이 셋 이상인 첫 방을 씁니다(기둥의 자리는 방의 시드에서 나옵니다). 그 위에 G-3단계의 장면처럼
//          예고하는 근접·돌진 몹, 서 있는 사수·침식술사·엘리트, 제단, 황금 상자(모형), 침식 칸, 구슬을 놓습니다. 보스 방 = 할퀴기를 예고하는 용.
//          재는 것(G-3단계와 같은 방법: 같은 장면을 두 번 그려 그 물체가 덮는 픽셀의 상대 휘도를 봅니다)
//            캐릭터와 적(서 있는 사수. 보스 방은 용)의 몸이 덮는 픽셀의 휘도, 그 밑의 바닥의 휘도, 대비의 중앙값, 바닥에 묻히는 픽셀(대비 1.3 미만)의 비율, 그 몸의 그림자가 진 바닥
//            근접 몹의 바닥 예고 표시(부채꼴): 표시가 덮는 픽셀의 휘도와 그 밑의 바닥, 대비, 묻히는 픽셀의 비율. 몸의 예고(보라 림과 균열)가 더한 밝기
//            빈 방의 바닥의 휘도(방 안쪽 / 벽 밑: 평균, 중앙, 어두운 5% · 1%, 밝은 5%, 거의 검은 픽셀의 비율). 바닥의 픽셀은 화면의 점을 바닥으로 되쏘아 찾습니다(기둥에 가리는 점은 뺍니다)
//            뒤쪽 벽면의 휘도, **그림마다의 평균 밝기(설정의 mean과 다르면 알립니다: 그림 파일을 바꾸면 config.js의 mean을 같이 고칩니다)**
// details  초록 구간(15타일 방)에서 가까이 당겨 찍습니다: 줄눈을 덧그렸을 때와 아닐 때(envmat_seam), 밝기를 맞추는 기준 둘(envmat_match), 가로판 돌출 0.15 / 0.3과 벽 화로(envmat_cap, envmat_brazier),
//          기둥의 새 것·윗부분 물들이기 끔·예전 것(envmat_pillar), 불꽃 높이 1.6 / 2.4 / 3.0(envmat_fire), 기둥 판정 1.0 ~ 1.3배의 원(envmat_hit)
// collide  기둥의 판정이 닿는 곳을 숫자로: 방 600개의 가로 폭의 분포, 기둥의 수, 기둥과 벽·기둥끼리의 가장 좁은 틈(판정 1.0 ~ 1.3배),
//          기둥과 벽 사이를 지나가 보기(플레이어, 몹, 엘리트, 펫. 60 / 144fps), 투사체가 막히는 거리, 침식시킬 수 없는 칸의 수, 몹을 놓는 자리가 판정 밖인지
// grain    바닥의 돌결 세기 넷(100 / 60 / 35 / 15%. floor.grains)을 초록 구간의 같은 방(17타일)에서 나란히(envmat_grain: 게임의 확대 / envmat_grain_near: 빛이 닿는 곳과 닿지 않는 곳을 가까이).
//          세기마다와 예전 재질의 "방 안쪽 바닥의 밝기"(평균, 어두운 5%, 중간, 밝은 5%, 그리고 밝은 5% ÷ 어두운 5%)와 그림마다의 평균 밝기를 찍습니다
// 인자를 주지 않으면 넷 다 합니다. **env.materials, 바닥·벽의 텍스처, 기둥 모델, pillar.fire·hitScale, wall.cap을 고치면 다시 돌립니다**(지금 판은 v1)
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const ARGS = process.argv.slice(2);
const MODES = ["shots", "details", "collide", "grain"];
const TAG = ARGS.find(function (a) { return MODES.indexOf(a) < 0; }) || "v1";
const WANT = MODES.filter(function (m) { return ARGS.indexOf(m) >= 0; });
const DO = function (mode) { return WANT.length === 0 || WANT.indexOf(mode) >= 0; };
const PORT = 5199;
const SEED = 20261122;                 // 난수의 시드(문의 종류 같은 것이 실행마다 같게)
const PLAYER = { x: -5, z: -3.5 };     // 캐릭터 자리(기준 화면·G-3의 장면과 같은 자리)
const LOOKS = [{ id: "old", label: "예전 것(임시 무늬 타일, 단색 벽, 원기둥)", on: false }, { id: "new", label: "새 것(텍스처 바닥·벽, 가로판, 화로 기둥)", on: true }];

function seedRandom(seed) {
  let a = seed >>> 0;
  Math.random = function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  window.__reseed = function (value) { a = value >>> 0; };
}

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
    page.on("console", function (message) {
      const url = message.location().url || "";
      if (message.type() === "error" && !url.endsWith("/favicon.ico")) errors.push(message.text() + " @ " + url);
    });
    await page.addInitScript(seedRandom, SEED);
    await page.goto("http://localhost:" + PORT + "/", { waitUntil: "networkidle" });
    await page.waitForTimeout(1200);
    await page.addStyleTag({ content: "#devToggle, #devPanel, #hud { display: none !important; }" });
    const file = function (name) { return path.join(OUT_DIR, "envmat_" + name + "_" + TAG + ".png"); };

    // 여러 장을 한 장에 모읍니다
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

    // 페이지에 도구를 심습니다
    const setup = await page.evaluate(async function (args) {
      const { CONFIG } = await import("/src/config.js");
      const { game, enemies, room } = await import("/src/state.js");
      const { startRun, startBoss } = await import("/src/run.js");
      const { clearEnemies, spawnMob, spawnElite, poseSignal } = await import("/src/enemy.js");
      const { forceBossPattern } = await import("/src/boss.js");
      const { player, playerActor, playerBodyParts, updatePlayer } = await import("/src/player.js");
      const { mouse, keys } = await import("/src/input.js");
      const { setDoorKinds, repaintRoom, collide, updateEnvLook, buildRoom, openDoors } = await import("/src/room.js");
      const { clearErosion, pickCells, erodeCells, cellAt } = await import("/src/erosion.js");
      const { makeDropDummy } = await import("/src/drop.js");
      const { placeCenterObject, makeChestDummy } = await import("/src/chest.js");
      const sceneModule = await import("/src/scene.js");
      const { renderFrame } = await import("/src/postfx.js");
      const { updateRim } = await import("/src/rim.js");
      const { updateInk } = await import("/src/ink.js");
      const { debugPetsOff } = await import("/src/pet.js");
      const { freezeAllyFx } = await import("/src/allyfx.js");
      const { setHitView, updateHitView } = await import("/src/hitview.js");
      const { pillarKit, envTextureInfo, envNew } = await import("/src/envlook.js");
      const { modelInfo } = await import("/src/models.js");
      const V3 = player.position.constructor;   // THREE.Vector3(페이지 안에서는 "three"를 이름으로 부를 수 없어서 있는 물체에서 꺼냅니다)
      const scene = sceneModule.scene;
      const renderer = sceneModule.renderer;
      const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
      const T = window.__em = { actors: null, props: [] };
      CONFIG.rooms.eliteRelicChance = 0;
      debugPetsOff(true);
      freezeAllyFx(true);
      const base = { on: CONFIG.env.materials.on, hit: CONFIG.env.pillar.hitScale, over: CONFIG.env.wall.cap.overhang, fire: CONFIG.env.pillar.fire.height,
        seams: CONFIG.env.floor.textureSeams, match: CONFIG.env.floor.textureMatch, tint: CONFIG.env.pillar.modelTint, grain: CONFIG.env.floor.grain };
      for (let i = 0; i < 100 && !pillarKit(); i++) await wait(50);   // 기둥 모델이 불러질 때까지

      T.face = function (nx, ny) {
        for (const code in keys) keys[code] = false;
        mouse.ndc.set(nx, ny);
        for (let i = 0; i < 30; i++) updatePlayer(1 / 60);
        mouse.ndc.set(0, 0);
      };

      // 겉모습의 설정을 바꾸고 방을 다시 그립니다(적지 않은 값은 config.js의 값)
      T.look = function (opts) {
        const o = Object.assign({}, base, opts || {});
        CONFIG.env.materials.on = o.on;
        CONFIG.env.pillar.hitScale = o.hit;
        CONFIG.env.wall.cap.overhang = o.over;
        CONFIG.env.pillar.fire.height = o.fire;
        CONFIG.env.floor.textureSeams = o.seams;
        CONFIG.env.floor.textureMatch = o.match;
        CONFIG.env.pillar.modelTint = o.tint;
        CONFIG.env.floor.grain = o.grain;
        updateEnvLook();
        for (const p of room.pillars) if (p.size) p.r = p.size * o.hit;
        repaintRoom();
        return { fresh: envNew(), pillars: room.pillars.map(function (p) { return { x: p.x, z: p.z, r: p.r, size: p.size }; }) };
      };

      // 탑에 들어갑니다(빈 방)
      T.tower = async function () {
        window.__reseed(args.seed);
        startRun("sword");
        clearEnemies();
        game.paused = true;
        await wait(1700);
        game.buffs.invuln = 0;
        game.invuln = 0;
        game.time = 9999;
      };
      // 가로 타일 수가 tiles이고 기둥이 minPillars개 이상인 방을 시드를 차례로 넣어 찾아 만듭니다. 빈 방입니다(물체는 populate가 놓습니다)
      T.room = function (tiles, minPillars) {
        for (const prop of T.props) scene.remove(prop);
        T.props = [];
        T.actors = null;
        clearEnemies();
        clearErosion();
        const t = CONFIG.env.tileSize;
        let seed = 0;
        for (seed = 1; seed < 400; seed++) {
          buildRoom({ kind: "normal", seed: seed });
          // 캐릭터를 세울 자리가 기둥의 판정에서 1.5칸 넘게 떨어진 방만
          const clear = room.pillars.every(function (p) { return Math.hypot(p.x - args.player.x, p.z - args.player.z) > p.r + 1.5; });
          if (Math.round(room.halfW * 2 / t) === tiles && room.pillars.length >= minPillars && clear) break;
        }
        setDoorKinds(["elite", "normal"]);
        player.position.set(args.player.x, 0, args.player.z);
        T.face(0, -0.6);
        return { seed: seed, tilesW: Math.round(room.halfW * 2 / t), tilesH: Math.round(room.halfH * 2 / t), pillars: room.pillars.length, halfW: room.halfW, halfH: room.halfH };
      };
      T.biome = function (id) {
        CONFIG.env.biome = id;
        repaintRoom();
      };
      // 물체를 놓습니다(G-3의 장면과 같은 배치)
      T.populate = function () {
        const at = function (dx, dz, r) {
          const v = player.position.clone();
          v.x = Math.max(-room.halfW + 1.5, Math.min(room.halfW - 1.5, v.x + dx));
          v.z = Math.max(-room.halfH + 1.5, Math.min(room.halfH - 1.5, v.z + dz));
          collide(v, r || 1);
          return v;
        };
        const lookAtPlayer = function (e) { e.group.rotation.y = Math.atan2(player.position.x - e.group.position.x, player.position.z - e.group.position.z); };
        const windup = function (e, attack) {
          const dx = player.position.x - e.group.position.x, dz = player.position.z - e.group.position.z, dist = Math.hypot(dx, dz);
          lookAtPlayer(e);
          e.state = "windup"; e.attack = attack;
          e.lungeDir.set(dx / dist, 0, dz / dist);
          e.marks[attack].visible = true;
          e.marks[attack].material.opacity = 0.39;
          poseSignal(e, "windup", 0.9);
          e.body.scale.setScalar(1.18);
        };
        const melee = spawnMob("melee", at(-1.9, 1.6));
        const lunger = spawnMob("lunger", at(5.4, -1.2));
        const shooter = spawnMob("shooter", at(3.4, 3.4));
        const eroder = spawnMob("eroder", at(9.5, 2.6));
        const elite = spawnElite("melee", ["swift"], at(-6.2, 4.2, 1.6));
        for (const e of [shooter, eroder, elite]) { lookAtPlayer(e); poseSignal(e, "none", 0); }
        windup(melee, "melee");
        windup(lunger, "lunge");
        const cells = at(7.5, 5.5);
        erodeCells(pickCells(cells.x, cells.z, 2.6, 5), "dev", null);
        placeCenterObject("altar");
        T.actors = { windup: melee, idle: shooter, melee: melee, lunger: lunger };
        T.props = [];
        ["small", "big"].forEach(function (id, i) {
          const orb = makeDropDummy(id);
          orb.position.set(player.position.x + 1.6 + i * 1.3, 0.5, player.position.z + 2.2);
          scene.add(orb);
          T.props.push(orb);
        });
        const chest = makeChestDummy();
        chest.object.position.set(player.position.x + 12, 0, player.position.z - 1.5);
        scene.add(chest.object);
        T.props.push(chest.object);
      };
      T.boss = async function () {
        for (const prop of T.props) scene.remove(prop);
        T.props = [];
        clearEnemies();
        clearErosion();
        window.__reseed(args.seed);
        game.character = "sword";
        game.paused = false;
        startBoss();
        await wait(2800);
        game.paused = false;
        game.buffs.invuln = 9999;
        const boss = enemies.find(function (e) { return e.kind === "boss"; });
        boss.group.position.set(0, 0, -4);
        boss.group.rotation.y = 0;
        boss.state = "chase"; boss.thinkLeft = 999; boss.lastPattern = null;
        player.position.set(2.6, 0, 3.2);
        forceBossPattern("claw");
        for (let i = 0; i < 300 && boss.state !== "windup"; i++) await wait(20);
        await wait(160);
        game.paused = true;
        game.buffs.invuln = 0;
        game.invuln = 0;
        player.position.set(4.2, 0, 4.4);
        T.face(-0.2, 0.5);
        erodeCells(pickCells(-7, 4, 3, 7), "dev", null);
        T.actors = { windup: boss, idle: boss };
        mouse.ndc.set(0, 0);
        const t = CONFIG.env.tileSize;
        return { tilesW: Math.round(room.halfW * 2 / t), tilesH: Math.round(room.halfH * 2 / t) };
      };

      // ── 측정 ──
      const canvas = document.createElement("canvas");
      const lin = new Float32Array(256);
      for (let i = 0; i < 256; i++) { const c = i / 255; lin[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
      const grab = function () {
        updateRim();
        updateInk();
        renderFrame();
        canvas.width = renderer.domElement.width;
        canvas.height = renderer.domElement.height;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(renderer.domElement, 0, 0);
        return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      };
      const lumAt = function (data, i) { return 0.2126 * lin[data[i * 4]] + 0.7152 * lin[data[i * 4 + 1]] + 0.0722 * lin[data[i * 4 + 2]]; };
      const r3 = function (v) { return Math.round(v * 1000) / 1000; };
      const r4 = function (v) { return Math.round(v * 10000) / 10000; };
      const quant = function (list, q) { return list.length ? list[Math.min(list.length - 1, Math.floor(list.length * q))] : 0; };
      const sorted = function (list) { return list.sort(function (p, q) { return p - q; }); };

      // 몸(mats: 그 몸의 재질들, holder: 숨길 물체)이 덮는 픽셀의 휘도와 그 밑의 바닥의 휘도, 그리고 그 몸의 그림자가 진 바닥의 휘도
      const bodyStats = function (mats, holder) {
        const shown = grab();
        const keep = mats.map(function (m) { return { color: m.color.clone(), emissive: m.emissive.clone(), intensity: m.emissiveIntensity }; });
        for (const m of mats) { m.color.set(0x000000); m.emissive.set(0xff00ff); m.emissiveIntensity = 1; }
        const paint = grab();
        mats.forEach(function (m, i) { m.color.copy(keep[i].color); m.emissive.copy(keep[i].emissive); m.emissiveIntensity = keep[i].intensity; });
        holder.visible = false;
        const under = grab();
        holder.visible = true;
        const body = [], floor = [], ratio = [], shadow = [], lit = [];
        let buried = 0;
        for (let i = 0; i < paint.length / 4; i++) {
          const b = lumAt(shown, i), f = lumAt(under, i);
          if (!(paint[i * 4] > 200 && paint[i * 4 + 2] > 200 && paint[i * 4 + 1] < 120)) {
            // 몸이 아닌데 몸을 치우면 밝아지는 픽셀 = 그 몸의 그림자(외곽선의 픽셀이 조금 섞입니다)
            if (f - b > 0.004 && b < f * 0.7) { shadow.push(b); lit.push(f); }
            continue;
          }
          const k = (Math.max(b, f) + 0.05) / (Math.min(b, f) + 0.05);
          body.push(b); floor.push(f); ratio.push(k);
          if (k < 1.3) buried += 1;
        }
        sorted(body); sorted(floor); sorted(ratio); sorted(shadow); sorted(lit);
        return {
          pixels: body.length, dark: r3(quant(body, 0.1)), mid: r3(quant(body, 0.5)), bright: r3(quant(body, 0.9)),
          floor: r3(quant(floor, 0.5)), contrast: Math.round(quant(ratio, 0.5) * 100) / 100, buried: body.length ? Math.round(buried / body.length * 100) : 0,
          shadowPixels: shadow.length, shadowMid: r4(quant(shadow, 0.5)), shadowDark: r4(quant(shadow, 0.05)), shadowFloor: r4(quant(lit, 0.5)),
        };
      };
      const playerStats = function () {
        const actor = playerActor();
        return bodyStats(actor ? actor.materials : [playerBodyParts().body.material], player);
      };
      const enemyStats = function (e) {
        const keepSignal = e.signal, keepLevel = e.signalLevel;
        if (e.kind === "boss") poseSignal(e, "none", 0);
        const out = bodyStats(e.bodyMats || [e.mat], e.group);
        if (e.kind === "boss") poseSignal(e, keepSignal, keepLevel);
        return out;
      };
      // 캐릭터와 적(서 있는 사수. 보스 방은 용)
      T.measure = function () {
        const out = { player: playerStats() };
        if (T.actors) out.enemy = enemyStats(T.actors.idle);
        grab();
        return out;
      };
      // 예고: 바닥의 예고 표시(부채꼴)가 덮는 픽셀의 휘도와 그 밑의 바닥, 대비, 묻히는 픽셀. 그리고 몸의 예고(보라 림과 균열)가 더한 밝기
      T.signal = function () {
        const e = T.actors.windup;
        const lumAll = function () { const data = grab(); const lum = new Float32Array(data.length / 4); for (let i = 0; i < lum.length; i++) lum[i] = lumAt(data, i); return lum; };
        const keep = e.signalLevel || 0.9;
        const mark = e.marks && e.attack ? e.marks[e.attack] : null;
        poseSignal(e, "none", 0);
        if (mark) mark.visible = false;
        const calm = lumAll();
        let markStats = null;
        if (mark) {
          mark.visible = true;
          const withMark = lumAll();
          const on = [], under = [], ratio = [];
          let buried = 0;
          for (let i = 0; i < withMark.length; i++) {
            if (Math.abs(withMark[i] - calm[i]) <= 0.004) continue;
            const k = (Math.max(withMark[i], calm[i]) + 0.05) / (Math.min(withMark[i], calm[i]) + 0.05);
            on.push(withMark[i]); under.push(calm[i]); ratio.push(k);
            if (k < 1.3) buried += 1;
          }
          sorted(on); sorted(under); sorted(ratio);
          markStats = { pixels: on.length, mid: r3(quant(on, 0.5)), floor: r3(quant(under, 0.5)), contrast: Math.round(quant(ratio, 0.5) * 100) / 100, low: Math.round(quant(ratio, 0.1) * 100) / 100, buried: on.length ? Math.round(buried / on.length * 100) : 0 };
        }
        const before = lumAll();
        poseSignal(e, "windup", 0.9);
        const after = lumAll();
        const list = [];
        for (let i = 0; i < after.length; i++) if (Math.abs(after[i] - before[i]) > 0.01) list.push(after[i]);
        sorted(list);
        poseSignal(e, "windup", keep);
        grab();
        return { body: { median: r3(quant(list, 0.5)), p90: r3(quant(list, 0.9)), max: r3(quant(list, 1)) }, mark: markStats };
      };

      // 빈 방의 바닥의 휘도: 화면의 점(4픽셀 간격)을 바닥으로 되쏘아 두 구역을 따로 모읍니다: 방 안쪽(벽에서 inner칸 넘게 떨어진 곳) / 벽 밑(벽에서 inner칸 안).
      // 기둥(불꽃까지)에 가리는 점은 뺍니다. 캐릭터는 숨깁니다
      T.floorStats = function () {
        player.visible = false;
        const data = grab();
        player.visible = true;
        const cam = sceneModule.camera;
        const w = renderer.domElement.width, h = renderer.domElement.height;
        const near = new V3(), far = new V3();
        const inner = 1.6, top = 6;
        const zones = { inside: [], foot: [] };
        const grain = [];
        for (let py = 2; py < h; py += 4) {
          for (let px = 2; px < w; px += 4) {
            // 화면의 점을 지나는 선: 가까운 면의 점에서 먼 면의 점으로(직교든 원근이든 같은 계산)
            near.set(px / w * 2 - 1, -(py / h * 2 - 1), -1).unproject(cam);
            far.set(px / w * 2 - 1, -(py / h * 2 - 1), 1).unproject(cam);
            const o = near, d = far.sub(near);
            if (d.y >= -1e-6) continue;
            const t0 = -o.y / d.y;
            const gx = o.x + d.x * t0, gz = o.z + d.z * t0;
            if (Math.abs(gx) > room.halfW - 0.05 || Math.abs(gz) > room.halfH - 0.05) continue;
            // 그 점을 보는 선이 기둥의 둘레(높이 top까지)를 지나면 뺍니다
            const t1 = (top - o.y) / d.y;
            const ax = o.x + d.x * t1, az = o.z + d.z * t1;
            let blocked = false;
            for (const p of room.pillars) {
              const vx = gx - ax, vz = gz - az;
              const len2 = vx * vx + vz * vz;
              const k = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - ax) * vx + (p.z - az) * vz) / len2)) : 0;
              if (Math.hypot(p.x - (ax + vx * k), p.z - (az + vz * k)) < (p.size || p.r) * 1.5 + 0.5) { blocked = true; break; }
            }
            if (blocked) continue;
            const edge = Math.min(room.halfW - Math.abs(gx), room.halfH - Math.abs(gz));
            const here = lumAt(data, py * w + px);
            (edge <= inner ? zones.foot : zones.inside).push(here);
            if (edge > inner && px + 2 < w) {
              const next = lumAt(data, py * w + px + 2);
              grain.push(Math.abs(here - next) / Math.max(1e-4, Math.max(here, next)));
            }
          }
        }
        const out = {};
        for (const name in zones) {
          const list = sorted(zones[name]);
          const mean = list.reduce(function (s, v) { return s + v; }, 0) / Math.max(1, list.length);
          let black = 0;
          for (const v of list) if (v < 0.004) black += 1;
          out[name] = { n: list.length, mean: r4(mean), mid: r4(quant(list, 0.5)), p5: r4(quant(list, 0.05)), p1: r4(quant(list, 0.01)), p95: r4(quant(list, 0.95)), black: Math.round(black / Math.max(1, list.length) * 1000) / 10 };
        }
        sorted(grain);
        out.inside.rough = Math.round(quant(grain, 0.5) * 1000) / 10;
        out.inside.rough90 = Math.round(quant(grain, 0.9) * 1000) / 10;
        return out;
      };
      // 뒤쪽 벽의 면의 휘도: 벽면 위의 점들(문과 화로의 둘레는 빼고, 가로판에 가리지 않는 높이까지)을 화면으로 옮겨 읽습니다. 기둥에 가리는 점은 뺍니다
      T.wallStats = function () {
        player.visible = false;
        const data = grab();
        player.visible = true;
        const cam = sceneModule.camera;
        const w = renderer.domElement.width, h = renderer.domElement.height;
        const door = CONFIG.env.door;
        const skip = door.width / 2 + door.frameWidth + CONFIG.env.lightTypes.brazier.doorGap + 1.2;
        const list = [];
        const v = new V3();
        for (let x = -room.halfW + 1; x <= room.halfW - 1; x += 0.2) {
          if (room.doors.some(function (dr) { return Math.abs(x - dr.x) < skip; })) continue;
          for (let y = 0.3; y <= 1.25; y += 0.1) {
            let blocked = false;
            for (const p of room.pillars) {
              const ax = cam.position.x, az = cam.position.z, vx = x - ax, vz = -room.halfH - az;
              const k = Math.max(0, Math.min(1, ((p.x - ax) * vx + (p.z - az) * vz) / (vx * vx + vz * vz)));
              if (Math.hypot(p.x - (ax + vx * k), p.z - (az + vz * k)) < (p.size || p.r) * 1.5 + 0.5) { blocked = true; break; }
            }
            if (blocked) continue;
            v.set(x, y, -room.halfH).project(cam);
            const px = Math.round((v.x * 0.5 + 0.5) * w), py = Math.round((-v.y * 0.5 + 0.5) * h);
            if (px < 0 || py < 0 || px >= w || py >= h) continue;
            list.push(lumAt(data, py * w + px));
          }
        }
        sorted(list);
        return { n: list.length, mean: r4(list.reduce(function (s, x) { return s + x; }, 0) / Math.max(1, list.length)), mid: r4(quant(list, 0.5)) };
      };
      // 환경 그림마다의 평균 밝기: 화면의 값(가장 큰 채널 ÷ 255의 평균. 설정의 mean과 견줍니다)과 계산용 값(선형)의 평균
      T.textureMeans = async function () {
        const out = [];
        const items = [];
        const floor = CONFIG.env.floor;
        for (const g of Object.keys(floor.grains).sort(function (a, b) { return Number(b) - Number(a); })) {
          for (const t of floor.tiles) items.push({ name: floor.grains[g].folder + t.file, set: floor.grains[g].means[t.id] });
        }
        items.push({ name: CONFIG.env.wall.texture, set: CONFIG.env.wall.textureMean });
        const toLin = function (x) { return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
        for (const item of items) {
          const img = new Image();
          img.src = "/textures/" + item.name + "?measure=" + Date.now();
          await img.decode();
          const c = document.createElement("canvas");
          c.width = img.width; c.height = img.height;
          const ctx = c.getContext("2d", { willReadFrequently: true });
          ctx.drawImage(img, 0, 0);
          const d = ctx.getImageData(0, 0, c.width, c.height).data;
          let seen = 0, linear = 0;
          for (let i = 0; i < d.length; i += 4) { const m = Math.max(d[i], d[i + 1], d[i + 2]); seen += m / 255; linear += lin[m]; }
          const n = d.length / 4;
          out.push({ name: item.name, size: img.width, seen: r3(seen / n), linear: r4(linear / n), ratio: r3((linear / n) / toLin(seen / n)), set: item.set, off: Math.abs(item.set - seen / n) > 0.005 });
        }
        return out;
      };

      // 화면의 자리
      T.screenAt = function (x, y, z) {
        const v = new V3(x, y, z).project(sceneModule.camera);
        return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
      };
      // 확대(화면의 가로에 보이는 타일 수. 게임은 20). close를 켜면 가까이 당겨 찍는 동안만 카메라가 벽 너머까지 가고 캐릭터를 화면 한가운데에 둡니다(게임의 값은 2칸, 1.5칸)
      const followBase = { edgeTiles: CONFIG.camera.follow.edgeTiles, lookAhead: CONFIG.camera.follow.lookAhead };
      T.zoom = function (tiles, close) {
        const follow = CONFIG.camera.follow;
        follow.viewTilesRange = [2, 40];
        follow.viewTilesAcross = tiles;
        follow.edgeTiles = close ? 8 : followBase.edgeTiles;
        follow.lookAhead = close ? 0 : followBase.lookAhead;
        sceneModule.changeViewTiles(0);
      };
      T.stand = function (x, z) { player.position.set(x, 0, z); T.face(0, -0.6); };
      T.hide = function (on) {
        for (const e of enemies) e.group.visible = !on;
        for (const prop of T.props) prop.visible = !on;
      };
      T.hitView = function (on) { setHitView(on); updateHitView(0.016); };
      T.open = function () { openDoors(true); };
      T.info = function () {
        const kit = pillarKit();
        return {
          kit: kit ? { mean: Math.round(kit.mean * 1000) / 1000, measured: kit.measured, half: kit.half, height: kit.height, doubleSided: kit.doubleSided } : null,
          model: modelInfo(CONFIG.env.pillar.model), textures: envTextureInfo(), memory: Object.assign({}, renderer.info.memory),
        };
      };

      // ── 기둥의 판정과 방 만들기 ──
      // 방 count개를 만들어(시드만 다르게) 가로 폭의 분포, 기둥과 벽·기둥끼리의 틈, 놓인 기둥의 수를 모읍니다(room.js의 buildRoom을 그대로 부릅니다)
      T.rooms = function (count, hit) {
        const keepHit = CONFIG.env.pillar.hitScale;
        CONFIG.env.pillar.hitScale = hit;
        const t = CONFIG.env.tileSize;
        let pillars = 0, minSide = 99, minBack = 99, minFront = 99, minPair = 99;
        const counts = {}, widths = {};
        for (let i = 0; i < count; i++) {
          buildRoom({ kind: "normal", seed: 1000 + i });
          counts[room.pillars.length] = (counts[room.pillars.length] || 0) + 1;
          const tiles = Math.round(room.halfW * 2 / t);
          widths[tiles] = (widths[tiles] || 0) + 1;
          room.pillars.forEach(function (p, a) {
            pillars += 1;
            minSide = Math.min(minSide, room.halfW - Math.abs(p.x) - p.r);
            minBack = Math.min(minBack, p.z + room.halfH - p.r);
            minFront = Math.min(minFront, room.halfH - p.z - p.r);
            room.pillars.forEach(function (q, b) { if (b > a) minPair = Math.min(minPair, Math.hypot(p.x - q.x, p.z - q.z) - p.r - q.r); });
          });
        }
        CONFIG.env.pillar.hitScale = keepHit;
        const r2 = function (v) { return Math.round(v * 100) / 100; };
        return { rooms: count, pillars: pillars, perRoom: counts, widths: widths, minSide: r2(minSide), minBack: r2(minBack), minFront: r2(minFront), minPair: r2(minPair) };
      };
      // 기둥(크기 size, 판정 hit배)과 좌우 벽 사이를 반지름 radius인 몸이 speed로 지나가 봅니다. wallGap: 기둥의 가운데에서 벽까지의 거리.
      // 벽 쪽에 붙어 앞에서 뒤로 걸어가며(목표는 틈 건너편), 지나갔는지와 걸린 시간, 한 프레임에 움직인 가장 큰 거리, 미는 방향이 뒤집힌 횟수를 봅니다
      T.squeeze = function (size, hit, wallGap, radius, speed, fps) {
        const keep = room.pillars;
        const px = room.halfW - wallGap;
        room.pillars = [{ x: px, z: 0, r: size * hit, size: size }];
        const pos = new V3(room.halfW - radius - 0.2, 0, 5);
        const goal = new V3(room.halfW - radius - 0.2, 0, -5);
        const dt = 1 / fps;
        let time = 0, flips = 0, lastSide = 0, maxJump = 0, passed = false;
        for (let i = 0; i < fps * 8; i++) {
          const before = pos.clone();
          const dx = goal.x - pos.x, dz = goal.z - pos.z, dist = Math.hypot(dx, dz);
          if (dist < 0.3) { passed = true; break; }
          const wantX = pos.x + dx / dist * speed * dt, wantZ = pos.z + dz / dist * speed * dt;
          pos.x = wantX; pos.z = wantZ;
          collide(pos, radius);
          const pushX = pos.x - wantX;
          const side = Math.abs(pushX) < 1e-6 ? 0 : Math.sign(pushX);
          if (side !== 0 && lastSide !== 0 && side !== lastSide) flips += 1;
          if (side !== 0) lastSide = side;
          maxJump = Math.max(maxJump, Math.hypot(pos.x - before.x, pos.z - before.z));
          time += dt;
        }
        room.pillars = keep;
        return { passed: passed, time: Math.round(time * 100) / 100, flips: flips, maxJump: Math.round(maxJump * 1000) / 1000, step: Math.round(speed * dt * 1000) / 1000 };
      };
      // 투사체(반지름 radius)가 기둥을 향해 곧게 날아갈 때 기둥의 가운데에서 얼마나 떨어진 곳에서 막히는지
      T.shot = function (size, hit, radius, speed, fps) {
        const keep = room.pillars;
        room.pillars = [{ x: 0, z: 0, r: size * hit, size: size }];
        const pos = new V3(-6, 0, 0);
        const probe = new V3();
        let stop = null;
        for (let i = 0; i < fps * 3; i++) {
          pos.x += speed / fps;
          probe.copy(pos);
          collide(probe, radius);
          if (Math.abs(probe.x - pos.x) + Math.abs(probe.z - pos.z) > 1e-6) { stop = -pos.x; break; }
        }
        room.pillars = keep;
        return stop === null ? null : Math.round(stop * 100) / 100;
      };
      // 지금 방에서 침식시킬 수 없는 칸의 수(기둥에 걸친 칸 + 문 앞)
      T.blockedCells = function (hit) {
        for (const p of room.pillars) if (p.size) p.r = p.size * hit;
        const t = CONFIG.env.tileSize;
        let blocked = 0, total = 0;
        for (let z = -room.halfH + t / 2; z < room.halfH; z += t) for (let x = -room.halfW + t / 2; x < room.halfW; x += t) { total += 1; if (!cellAt(x, z)) blocked += 1; }
        for (const p of room.pillars) if (p.size) p.r = p.size * CONFIG.env.pillar.hitScale;
        return { blocked: blocked, total: total };
      };
      // 몹을 n마리 놓아 보고 기둥의 판정 안에 놓인 것이 있는지
      T.spawnCheck = function (n) {
        let inside = 0;
        for (let i = 0; i < n; i++) {
          const e = spawnMob(["melee", "lunger", "shooter", "eroder"][i % 4]);
          for (const p of room.pillars) if (Math.hypot(e.group.position.x - p.x, e.group.position.z - p.z) < p.r + e.radius - 1e-3) inside += 1;
        }
        clearEnemies();
        return inside;
      };
      return { base: base };
    }, { seed: SEED, player: PLAYER });
    console.log("설정의 값:", JSON.stringify(setup.base));

    const E = function (fn, arg) { return page.evaluate(fn, arg); };
    const look = async function (opts) { const r = await E(function (o) { return window.__em.look(o); }, opts); await page.waitForTimeout(500); return r; };
    const clipAt = async function (x, y, z, w, h) {
      const at = await E(function (p) { return window.__em.screenAt(p[0], p[1], p[2]); }, [x, y, z]);
      return { x: Math.round(Math.max(0, Math.min(1920 - w, at.x - w / 2))), y: Math.round(Math.max(0, Math.min(1080 - h, at.y - h / 2))), width: w, height: h };
    };
    const makeRoom = async function (tiles) {
      const r = await E(function (n) { return window.__em.room(n, 3); }, tiles);
      await page.waitForTimeout(700);
      console.log("방(시드 " + r.seed + "): 가로 " + r.tilesW + " × 세로 " + r.tilesH + "타일(" + r.halfW * 2 + " × " + r.halfH * 2 + "칸) · 기둥 " + r.pillars + "개");
      return r;
    };

    await E(function () { return window.__em.tower(); });

    const floorRows = [];
    const wallRows = [];
    const rows = [];
    const signalRows = [];
    const sh = function (s) { return s.shadowPixels > 20 ? s.shadowMid + " / " + s.shadowDark + " ← " + s.shadowFloor : "-"; };
    const bodyRow = function (s) { return s ? [s.dark + " / " + s.mid + " / " + s.bright, s.floor, s.contrast, s.buried + "%", sh(s)].join(" | ") : "-"; };

    // ── 새 것과 예전 것을 나란히: 초록(15타일 방), 하늘색(19타일 방) ──
    const PLACES = [{ id: "green", name: "초록 구간", tiles: 15 }, { id: "teal", name: "청록 구간", tiles: 19 }];   // 2026-12-04: 탑의 구간이 넷(5층 단위)에서 둘(10층 단위)로 줄었습니다. v1의 19타일 방은 하늘색 구간이었습니다
    if (DO("shots")) {
      for (const place of PLACES) {
        const r = await makeRoom(place.tiles);
        await E(function (id) { window.__em.biome(id); }, place.id);
        // 빈 방: 바닥과 벽의 휘도
        for (const item of LOOKS) {
          await look({ on: item.on });
          floorRows.push({ place: place.name + " " + r.tilesW + "타일", look: item.id, s: await E(function () { return window.__em.floorStats(); }) });
          wallRows.push({ place: place.name, look: item.id, s: await E(function () { return window.__em.wallStats(); }) });
        }
        if (place.id === "green") {
          for (const extra of [{ label: "new(match room)", o: { on: true, match: "room" } }, { label: "new(줄눈 덧그림)", o: { on: true, seams: true } }]) {
            await look(extra.o);
            floorRows.push({ place: place.name + " " + r.tilesW + "타일", look: extra.label, s: await E(function () { return window.__em.floorStats(); }) });
          }
        }
        // 물체를 놓고 찍습니다
        await E(function () { window.__em.populate(); });
        const shots = [];
        for (const item of LOOKS) {
          await look({ on: item.on });
          const buffer = await page.screenshot({ path: file(place.id + "_" + item.id), type: "png" });
          shots.push({ buffer: buffer, label: item.label + " · 가로 " + r.tilesW + "타일" });
          rows.push({ place: place.name, look: item.id, m: await E(function () { return window.__em.measure(); }) });
          signalRows.push({ place: place.name, look: item.id, s: await E(function () { return window.__em.signal(); }) });
        }
        await sheet(place.id + "_sheet", shots, 2, "환경 재질 · " + place.name + "(가로 " + r.tilesW + "타일 방): 예전 것 / 새 것(같은 방, 같은 자리)", 1280);
      }
      // 탑의 구간마다의 새 것(19타일 방 그대로)
      const all = [];
      for (const biome of [{ id: "teal", name: "청록(1 ~ 10층)" }, { id: "green", name: "초록(11 ~ 20층)" }]) {
        await E(function (id) { window.__em.biome(id); }, biome.id);
        await look({ on: true });
        all.push({ buffer: await page.screenshot({ type: "png" }), label: biome.name });
        if (biome.id === "green") {   // 청록은 위에서 이미 쟀습니다(19타일 방). 초록은 15타일 방에서 쟀고 여기는 19타일 방입니다
          rows.push({ place: biome.name, look: "new", m: await E(function () { return window.__em.measure(); }) });
          signalRows.push({ place: biome.name, look: "new", s: await E(function () { return window.__em.signal(); }) });
        }
      }
      await sheet("biomes", all, 2, "환경 재질 · 새 것: 탑의 두 구간(가로 19타일 방)", 1280);
    }

    // ── 가까이 당겨 찍기(초록 구간, 15타일 방) ──
    if (DO("details")) {
      const r = await makeRoom(15);
      await E(function () { window.__em.biome("green"); });
      const state = await look({ on: true });
      const pillars = state.pillars;
      const pillar = pillars.slice().sort(function (a, b) { return Math.hypot(a.x - PLAYER.x, a.z - PLAYER.z) - Math.hypot(b.x - PLAYER.x, b.z - PLAYER.z); })[0];
      console.log("가까이 볼 기둥: (" + pillar.x.toFixed(2) + ", " + pillar.z.toFixed(2) + ") 크기 " + pillar.size.toFixed(2) + " · 판정 " + pillar.r.toFixed(2));
      const near = async function (x, z, tiles) {
        await E(function (a) { window.__em.zoom(a[2], a[2] < 20); window.__em.stand(a[0], a[1]); }, [x, z, tiles]);
        await page.waitForTimeout(1300);
      };

      // 1) 줄눈: 덧그리지 않음(지금) / 덧그림 / 예전 것. 바닥을 가까이
      await near(pillar.x + (pillar.x > 0 ? -5 : 5), pillar.z + 3.5, 7);
      const seamClip = { x: 360, y: 240, width: 1200, height: 680 };
      const seamShots = [];
      for (const item of [{ o: { on: true, seams: false }, label: "새 것 · 줄눈을 덧그리지 않음(지금: 텍스처의 틈만)" }, { o: { on: true, seams: true }, label: "새 것 · 줄눈을 덧그림(예전처럼 0.05칸의 어두운 선)" }, { o: { on: false }, label: "예전 것(임시 무늬 타일 + 줄눈)" }]) {
        await look(item.o);
        seamShots.push({ buffer: await page.screenshot({ type: "png", clip: seamClip }), label: item.label });
      }
      await sheet("seam", seamShots, 3, "바닥 타일의 틈: 텍스처에 그려진 틈과 덧그리는 줄눈(가로 타일 7칸으로 당김)", 900);

      // 2) 밝기를 맞추는 기준: 타일마다(each) / 방 전체(room). 게임의 확대
      await near(PLAYER.x, PLAYER.z, 20);
      const matchShots = [];
      for (const item of [{ match: "each", label: "each(지금): 타일마다 제 평균으로. 금 간 타일도 평균은 같은 밝기" }, { match: "room", label: "room: 네 그림의 평균 하나로. 금이 많은 타일은 그만큼 어둡게" }]) {
        await look({ on: true, match: item.match });
        matchShots.push({ buffer: await page.screenshot({ type: "png" }), label: item.label });
      }
      await sheet("match", matchShots, 2, "텍스처 타일의 밝기를 맞추는 기준(floor.textureMatch)", 1280);

      // 3) 가로판 돌출과 벽 화로: 뒤쪽 벽의 문 옆(화로)과 왼쪽 벽을 가까이. 문을 열어 화로를 켭니다
      await E(function () { window.__em.open(); });
      const doorX = -r.halfW / 2;   // 왼쪽 문
      const brazierX = doorX - 2.6 / 2 - 0.55 - 1.1;   // 왼쪽 문의 왼쪽 화로(문 너비 2.6, 문틀 0.55, 화로까지 1.1)
      await near(brazierX - 1.2, -r.halfH + 1.6, 8);
      const capShots = [];
      const backClip = await clipAt(brazierX - 0.6, 1.4, -r.halfH, 1400, 760);
      for (const item of [{ o: { on: true, over: 0.15 }, label: "뒤쪽 벽 · 가로판 돌출 0.15칸" }, { o: { on: true, over: 0.3 }, label: "뒤쪽 벽 · 가로판 돌출 0.3칸(지금) · 벽 화로(높이 2.2 그대로)" }, { o: { on: false }, label: "뒤쪽 벽 · 예전 것(가로판 없음)" }]) {
        await look(item.o);
        capShots.push({ buffer: await page.screenshot({ type: "png", clip: backClip }), label: item.label });
      }
      await near(-r.halfW + 2.4, 1, 8);
      const sideClip = await clipAt(-r.halfW + 1.2, 1.2, 1, 1400, 760);
      for (const item of [{ o: { on: true, over: 0.15 }, label: "왼쪽 벽 · 가로판 돌출 0.15칸" }, { o: { on: true, over: 0.3 }, label: "왼쪽 벽 · 가로판 돌출 0.3칸(지금)" }, { o: { on: false }, label: "왼쪽 벽 · 예전 것" }]) {
        await look(item.o);
        capShots.push({ buffer: await page.screenshot({ type: "png", clip: sideClip }), label: item.label });
      }
      await sheet("cap", capShots, 3, "벽의 가로판(두께 0.42칸, 색 = 벽 윗면 × 1.25)과 벽 화로 · 가로 타일 8칸으로 당김", 900);
      // 벽 화로와 가로판이 겹치는 곳만 더 가까이(가로 타일 4칸)
      await near(brazierX - 0.4, -r.halfH + 0.9, 4);
      const brazierClip = await clipAt(brazierX, 1.9, -r.halfH + 0.3, 1100, 800);
      const brazierShots = [];
      for (const item of [{ o: { on: true, over: 0.3 }, label: "새 것 · 가로판 돌출 0.3칸(지금)" }, { o: { on: true, over: 0.15 }, label: "새 것 · 돌출 0.15칸" }, { o: { on: false }, label: "예전 것" }]) {
        await look(item.o);
        brazierShots.push({ buffer: await page.screenshot({ type: "png", clip: brazierClip }), label: item.label });
      }
      await sheet("brazier", brazierShots, 3, "벽 화로(높이 2.2칸 그대로)와 가로판 · 가로 타일 4칸으로 당김", 800);

      // 4) 기둥: 새 것 / 윗부분 물들이기 끔 / 예전 것, 불꽃 높이 셋, 판정 넷
      const side = pillar.x > 0 ? -1 : 1;   // 캐릭터를 기둥의 방 가운데 쪽 옆에 세웁니다
      await near(pillar.x + side * 2.3, pillar.z + 1.0, 8);
      const clip = await clipAt(pillar.x + side * 0.7, 2.0, pillar.z, 900, 860);
      const pillarShots = [];
      for (const item of [{ o: { on: true }, label: "새 것(화로 기둥 모델 + 큰 불꽃. 윗부분 물들이기 켬)" }, { o: { on: true, tint: false }, label: "새 것 · 윗부분 물들이기 끔(pillar.modelTint)" }, { o: { on: false }, label: "예전 것(원기둥)" }]) {
        await look(item.o);
        pillarShots.push({ buffer: await page.screenshot({ type: "png", clip: clip }), label: item.label });
      }
      await sheet("pillar", pillarShots, 3, "방 안의 기둥 · 가로 타일 8칸으로 당김(캐릭터의 키 1.9칸)", 700);

      const fireShots = [];
      for (const fire of [1.6, 2.4, 3.0]) {
        await look({ on: true, fire: fire });
        fireShots.push({ buffer: await page.screenshot({ type: "png", clip: clip }), label: "불꽃 높이 " + fire + "칸" + (fire === 2.4 ? "(지금)" : "") });
      }
      await sheet("fire", fireShots, 3, "화로 기둥의 불꽃 높이(pillar.fire.height) · 일렁임 ±8%", 700);

      const hitShots = [];
      for (const hit of [1.0, 1.1, 1.2, 1.3]) {
        await look({ on: true, hit: hit });
        await E(function () { window.__em.hitView(true); });
        await page.waitForTimeout(200);
        hitShots.push({ buffer: await page.screenshot({ type: "png", clip: clip }), label: "판정 " + hit + "배" + (hit === 1.2 ? "(지금)" : "") + " · 원 = 몸으로 막히는 범위" });
      }
      await E(function () { window.__em.hitView(false); });
      await sheet("hit", hitShots, 4, "기둥의 충돌 판정(pillar.hitScale) · 판정 보기의 원(기둥과 캐릭터)", 560);
      await look({});
      await E(function (p) { window.__em.zoom(20, false); window.__em.stand(p.x, p.z); }, PLAYER);
      await page.waitForTimeout(900);
    }

    // ── 바닥의 돌결 세기 넷(초록 구간, 같은 방) ──
    const grainRows = [];
    if (DO("grain")) {
      const r = await makeRoom(17);
      await E(function (id) { window.__em.biome(id); }, "green");
      // 2026-12-04: 디렉터가 60%로 확정했고 후보(100 / 35 / 15%)의 설정과 그림 폴더(grain35, grain15)를 지웠습니다. 넷을 견준 화면은 envmat_grain_v1.png · envmat_grain_near_v1.png로 남아 있습니다.
      // 지금은 고른 값과 예전 재질만 찍습니다(꼬리표를 v2로)
      const GRAINS = [{ id: "60", label: "돌결 60%(디렉터가 확정)" }];
      const state = await look({ on: true });
      // 게임의 확대: 방 전체(빛이 닿는 기둥 둘레와 닿지 않는 방 한가운데·구석이 함께 보입니다)
      const wide = [];
      for (const g of GRAINS) {
        await look({ on: true, grain: g.id });
        wide.push({ buffer: await page.screenshot({ path: file("grain" + g.id), type: "png" }), label: g.label });
        grainRows.push({ look: g.label, s: await E(function () { return window.__em.floorStats(); }) });
      }
      await look({ on: false });
      grainRows.push({ look: "예전 재질(환경 재질: 예전 것)", s: await E(function () { return window.__em.floorStats(); }) });
      await sheet("grain", wide, 2, "바닥의 돌결 세기 · 초록 구간, 가로 " + r.tilesW + "타일 방(같은 방, 같은 자리). 균열과 틈은 그대로, 잔 돌결만 약하게", 1280);
      // 가까이: 기둥 하나의 옆(빛이 닿는 곳)에서 방 안쪽의 어두운 곳까지 한 화면에
      const pillar = state.pillars.slice().sort(function (a, b) { return Math.hypot(a.x - PLAYER.x, a.z - PLAYER.z) - Math.hypot(b.x - PLAYER.x, b.z - PLAYER.z); })[0];
      const toward = pillar.x > 0 ? -1 : 1;   // 방 가운데 쪽
      await E(function (a) { window.__em.zoom(9, true); window.__em.stand(a[0], a[1]); }, [pillar.x + toward * 4.2, pillar.z + 1.5]);
      await page.waitForTimeout(1300);
      const near = [];
      for (const g of GRAINS) {
        await look({ on: true, grain: g.id });
        near.push({ buffer: await page.screenshot({ type: "png", clip: { x: 160, y: 140, width: 1600, height: 800 } }), label: g.label + " · 기둥 옆(빛이 닿는 곳)에서 방 안쪽(닿지 않는 곳)까지" });
      }
      await look({ on: false });
      near.push({ buffer: await page.screenshot({ type: "png", clip: { x: 160, y: 140, width: 1600, height: 800 } }), label: "예전 재질(임시 무늬 타일)" });
      await sheet("grain_near", near, 2, "바닥의 돌결 세기 · 가까이(가로 타일 9칸으로 당김)", 1280);
      await look({});
      await E(function (p) { window.__em.zoom(20, false); window.__em.stand(p.x, p.z); }, PLAYER);
      await page.waitForTimeout(900);
    }

    // ── 보스 방 ──
    if (DO("shots")) {
      const b = await E(function () { return window.__em.boss(); });
      await page.waitForTimeout(1200);
      console.log("보스 방: 가로 " + b.tilesW + " × 세로 " + b.tilesH + "타일");
      const shots = [];
      for (const item of LOOKS) {
        await look({ on: item.on });
        shots.push({ buffer: await page.screenshot({ path: file("boss_" + item.id), type: "png" }), label: item.label });
        rows.push({ place: "보스 방", look: item.id, m: await E(function () { return window.__em.measure(); }) });
        signalRows.push({ place: "보스 방", look: item.id, s: await E(function () { return window.__em.signal(); }) });
        floorRows.push({ place: "보스 방(용과 침식 칸이 있는 화면)", look: item.id, s: await E(function () { return window.__em.floorStats(); }) });
      }
      await sheet("boss_sheet", shots, 2, "환경 재질 · 보스 방: 예전 것 / 새 것(할퀴기를 예고하는 용)", 1280);
      await look({});
    }

    // ── 숫자 ──
    const info = await E(function () { return window.__em.info(); });
    console.log("\n기둥 모델: " + JSON.stringify(info.kit) + " · 예산을 넘은 항목 " + JSON.stringify(info.model ? info.model.over : null));
    let bytes = 0;
    for (const t of info.textures) { bytes += t.bytes; console.log("  그림 " + t.name + ": " + t.width + " × " + t.height + " · 약 " + (t.bytes / 1024 / 1024).toFixed(2) + "MB"); }
    console.log("  새 환경 재질의 그림 합계: 약 " + (bytes / 1024 / 1024).toFixed(2) + "MB(축소본 포함) · 지금 그래픽 메모리에 올라 있는 그림 " + info.memory.textures + "장, 도형 " + info.memory.geometries + "개");
    const means = await E(function () { return window.__em.textureMeans(); });
    console.log("\n그림의 평균 밝기: 화면의 값 · 계산용 값의 평균 · 그 평균 ÷ \"화면의 평균을 계산용으로 바꾼 값\"(1보다 큰 만큼 밝게 나옵니다)");
    for (const m of means) console.log("  " + m.name + "(" + m.size + "픽셀): " + m.seen + " · " + m.linear + " · " + m.ratio + (m.off ? "  ← 설정의 값(" + m.set + ")과 다릅니다: 그림이 바뀌었으면 config.js의 mean을 고칩니다" : "  (설정 " + m.set + ")"));

    if (floorRows.length > 0) {
      console.log("\n빈 방의 바닥의 상대 휘도: 방 안쪽(벽에서 1.6칸 넘게 떨어진 곳) / 벽 밑(그 안). 평균 · 중앙 · 어두운 5% · 어두운 1% · 밝은 5% · 거의 검은 픽셀(휘도 0.004 미만) %");
      console.log("방 | 겉모습 | 안쪽: 평균 | 중앙 | 5% | 1% | 95% | 검은 % | 벽 밑: 평균 | 중앙 | 5% | 1% | 검은 %");
      for (const row of floorRows) {
        const a = row.s.inside, b = row.s.foot;
        console.log([row.place, row.look, a.mean, a.mid, a.p5, a.p1, a.p95, a.black, b.mean, b.mid, b.p5, b.p1, b.black].join(" | "));
      }
    }
    if (grainRows.length > 0) {
      console.log("\n돌결 세기마다의 방 안쪽 바닥의 밝기(초록 구간, 같은 방. 상대 휘도): 평균 · 가장 어두운 5% · 중간 · 가장 밝은 5% · 밝은 5% ÷ 어두운 5% · 어두운 1% · 거의 검은 픽셀 %");
      for (const row of grainRows) {
        const a = row.s.inside;
        console.log([row.look, a.mean, a.p5, a.mid, a.p95, Math.round(a.p95 / a.p5 * 100) / 100, a.p1, a.black, a.rough + " / " + a.rough90].join(" | "));
      }
    }
    if (wallRows.length > 0) {
      console.log("\n뒤쪽 벽의 면의 상대 휘도(문과 화로의 둘레는 빼고): 평균 · 중앙");
      for (const row of wallRows) console.log([row.place, row.look, row.s.mean, row.s.mid, "점 " + row.s.n].join(" | "));
    }
    if (rows.length > 0) {
      console.log("\n읽힘(G-3과 같은 방법): 몸이 덮는 픽셀의 상대 휘도(어두운 10% / 중앙 / 밝은 10%) | 그 밑의 바닥(중앙) | 대비(중앙값) | 바닥에 묻히는 픽셀(대비 1.3 미만) | 그 몸의 그림자가 진 바닥(중앙 / 어두운 5% ← 그림자가 없을 때의 중앙)");
      for (const row of rows) {
        console.log(row.place + " · " + row.look);
        console.log("  캐릭터: " + bodyRow(row.m.player));
        if (row.m.enemy) console.log("  적(" + (row.place === "보스 방" ? "용" : "서 있는 사수") + "): " + bodyRow(row.m.enemy));
      }
    }
    if (signalRows.length > 0) {
      console.log("\n예고: 바닥의 예고 표시(근접 몹의 부채꼴)가 덮는 픽셀의 휘도(중앙) ← 그 밑의 바닥(중앙) · 대비(중앙값 / 낮은 10%) · 묻히는 픽셀(대비 1.3 미만) | 몸의 예고(보라 림과 균열)가 더한 밝기(중앙 / 상위 10% / 최대)");
      for (const row of signalRows) {
        const s = row.s;
        console.log([row.place, row.look, s.mark ? s.mark.mid + " ← " + s.mark.floor + " · " + s.mark.contrast + " / " + s.mark.low + " · " + s.mark.buried + "%" : "-(용의 예고 표시는 재지 않음)", s.body.median + " / " + s.body.p90 + " / " + s.body.max].join(" | "));
      }
    }

    // ── 기둥의 판정과 방 만들기 ──
    if (DO("collide")) {
      await E(function () { return window.__em.tower(); });
      console.log("\n방 600개(시드 1000 ~ 1599): 가로 타일 수의 분포, 판정 배수마다 놓인 기둥의 수와 가장 좁은 틈(칸. 기둥의 판정 원의 가장자리에서)");
      console.log("판정 | 가로 타일 수: 방 수 | 기둥 수(방마다의 개수: 방 수) | 좌우 벽 | 뒤쪽 벽 | 앞쪽 턱 | 기둥끼리");
      for (const hit of [1.0, 1.1, 1.2, 1.3]) {
        const r = await E(function (h) { return window.__em.rooms(600, h); }, hit);
        console.log([hit + "배", JSON.stringify(r.widths), r.pillars + " (" + JSON.stringify(r.perRoom) + ")", r.minSide, r.minBack, r.minFront, r.minPair].join(" | "));
      }
      // 지나가 보기: 가장 큰 기둥(크기 1.1)이 벽에 가장 가까이 놓였을 때(가운데에서 벽까지 3 + 판정이 커진 만큼)와, 판정만 키우고 자리를 옮기지 않았을 때(3)
      const bodies = [{ name: "플레이어(0.5)", r: 0.5, speed: 8 }, { name: "몹(0.55)", r: 0.55, speed: 4 }, { name: "엘리트(0.9)", r: 0.9, speed: 4 }, { name: "펫(0.3)", r: 0.3, speed: 9 }];
      console.log("\n가장 큰 기둥(크기 1.1)과 좌우 벽 사이를 지나가 보기(60 / 144fps): 지나갔는지 · 걸린 시간(초) · 미는 방향이 뒤집힌 횟수 · 한 프레임에 움직인 가장 큰 거리(걸음 한 번의 거리)");
      console.log("판정 | 기둥의 가운데 ~ 벽 | 틈 | 몸 | 60fps | 144fps");
      for (const hit of [1.0, 1.2, 1.3]) {
        for (const moved of [true, false]) {
          if (hit === 1.0 && !moved) continue;
          const wallGap = 3 + (moved ? 1.1 * (hit - 1) : 0);
          for (const body of bodies) {
            const cells = [];
            for (const fps of [60, 144]) {
              const r = await E(function (a) { return window.__em.squeeze(1.1, a[0], a[1], a[2], a[3], a[4]); }, [hit, wallGap, body.r, body.speed, fps]);
              cells.push((r.passed ? "지나감 " + r.time + "초" : "못 지나감") + " · 뒤집힘 " + r.flips + " · " + r.maxJump + "(" + r.step + ")");
            }
            console.log([hit + "배", wallGap.toFixed(2) + (moved ? "(지금: 판정만큼 벽에서 뗌)" : "(자리를 옮기지 않았다면)"), (wallGap - 1.1 * hit).toFixed(2), body.name, cells[0], cells[1]].join(" | "));
          }
        }
      }
      console.log("\n투사체(반지름 0.3, 초당 9칸)가 크기 1.0인 기둥의 한가운데로 날아갈 때 막히는 거리(기둥의 가운데에서. 60fps. 한 프레임에 0.15칸씩 날아갑니다)");
      for (const hit of [1.0, 1.1, 1.2, 1.3]) console.log("  판정 " + hit + "배: " + await E(function (h) { return window.__em.shot(1.0, h, 0.3, 9, 60); }, hit) + "칸");
      await E(async function () { const { buildRoom } = await import("/src/room.js"); buildRoom({ kind: "normal", seed: 77 }); });
      console.log("\n방 하나(시드 77)에서 침식시킬 수 없는 칸의 수(기둥에 걸친 칸 + 문 앞 칸)");
      for (const hit of [1.0, 1.2, 1.3]) { const r = await E(function (h) { return window.__em.blockedCells(h); }, hit); console.log("  판정 " + hit + "배: " + r.blocked + " / " + r.total + "칸"); }
      console.log("몹 200마리를 놓아 봤을 때 기둥의 판정 안에 놓인 수: " + await E(function () { return window.__em.spawnCheck(200); }));
    }

    console.log("\n페이지 오류 " + errors.length + "건");
    for (const error of errors) console.log("  " + error);
  } finally {
    await browser.close();
    await server.close();
  }
}

main();
