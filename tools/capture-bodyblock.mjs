// ─────────────────────────────────────────────
// 용의 몸 막기: 측정과 화면(게임 코드가 아닙니다. 2026-11-30)
//
//   node tools/capture-bodyblock.mjs [꼬리표]   → docs/style/compare/bodyblock_<꼬리표>.png
//
// 보스 방에서 게임을 멈춘 채 도구가 updatePlayer와 updateBoss를 정해진 프레임 길이(60 / 144fps)로 직접 돌립니다(키의 상태를 정해 놓고).
// 용은 기절 상태로 세워 두거나(스스로 움직이지 않게) 도구가 직접 옮깁니다. 돌진만 게임의 패턴 그대로 돌립니다.
// 재는 것(막는 거리 = 용의 몸 반지름 2.1 + 플레이어의 몸 반지름 0.5 = 2.6칸)
//   걷기      8방향에서 용의 가운데로 걸어감: 가장 가까이 간 거리(2.6이어야 함). 비스듬히 걸어감: 둘레를 따라 미끄러져 지나가는지
//   구르기    가운데를 지나는 구르기, 가운데에 못 미치는 구르기, 옆을 스치는 구르기: 구르는 동안의 가장 가까운 거리(통과하는지),
//             끝난 뒤 밖으로 나오기까지의 시간, 그동안 한 프레임에 옮겨진 가장 큰 거리(pushSpeed × 프레임 길이를 넘지 않아야 함), 나온 쪽
//   돌진      용이 돌진하는 길에 서 있음: 맞은 횟수(1), 돌진이 끝났을 때 몸 안이면 밀려나는지
//   용이 밀기 용을 걷는 속도로 플레이어 쪽으로 옮김(빈 바닥 / 벽 앞 한가운데 / 벽 앞 비스듬히 / 구석 / 기둥 앞): 한 프레임에 옮겨진 가장 큰 거리,
//             방향이 뒤집힌 횟수(떨림), 끝났을 때 겹쳤는지
//   좁은 틈   용과 벽 사이의 틈이 플레이어보다 좁을 때 그 틈으로 계속 걸어 들어감: 어귀에서 멈춰 흔들리지 않는지
//   끔        boss.bodyBlock.enabled를 끄면 그전처럼 걸어서 통과하는지
// 화면: 판정 보기를 켜고 네 장면(걸어서 멈춘 자리 / 구르기 뒤 밀려나는 중 / 벽에 끼어 옆으로 빠지는 중 / 구석에 겹친 채)을 한 장에.
// boss.bodyBlock이나 boss.js의 blockBody를 고치면 다시 돌립니다(지금 판은 v1)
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
    await page.waitForTimeout(900);
    await page.addStyleTag({ content: "#devToggle, #devPanel, #hud { display: none !important; }" });

    await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { game, enemies, room } = await import("/src/state.js");
      const { startRun, startBoss } = await import("/src/run.js");
      const { player, updatePlayer, tryRoll } = await import("/src/player.js");
      const { updateBoss, forceBossPattern } = await import("/src/boss.js");
      const { keys, mouse } = await import("/src/input.js");
      const { debugPetsOff } = await import("/src/pet.js");
      const { setHitView } = await import("/src/hitview.js");
      const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
      debugPetsOff(true);
      startRun("sword");
      await wait(1800);
      startBoss();
      await wait(3000);
      game.paused = true;
      setHitView(true);
      const boss = enemies.find(function (e) { return e.kind === "boss"; });
      const MIN = boss.radius + CONFIG.player.radius;
      const T = window.__bb = { MIN: MIN, radius: boss.radius, halfW: room.halfW, halfH: room.halfH, pillars: room.pillars.length };
      const r3 = function (v) { return Math.round(v * 1000) / 1000; };

      // 처음 상태로: 용을 (bx, bz)에 기절로 세우고 플레이어를 (px, pz)에. 키는 전부 뗍니다
      T.reset = function (bx, bz, px, pz) {
        for (const code in keys) keys[code] = false;
        mouse.ndc.set(0, 0);
        game.roll = 0; game.rollInvuln = 0; game.invuln = 0; game.buffs.invuln = 0; game.buffs.speed = 0;
        game.rollCharges = 3; game.rollCd = 0; game.time = 9999; game.hitStop = 0;
        boss.group.position.set(bx, 0, bz);
        boss.knock.set(0, 0, 0);
        boss.state = "stun"; boss.timer = 1e9; boss.stunAge = 0; boss.attack = null; boss.gap = false; boss.ejecting = false;
        boss.hp = boss.maxHp; boss.stunPending = 0;
        player.position.set(px, 0, pz);
      };
      T.hold = function (codes) {
        for (const code in keys) keys[code] = false;
        for (const code of codes) keys[code] = true;
      };
      const dist = function () { return Math.hypot(player.position.x - boss.group.position.x, player.position.z - boss.group.position.z); };
      // seconds 동안 fps로 돌립니다. each(i, dt): 프레임마다 먼저 부르는 함수(용을 옮기거나 키를 바꿉니다). 프레임마다의 기록을 돌려줍니다
      T.run = function (fps, seconds, each) {
        const dt = 1 / fps;
        const log = [];
        for (let i = 0; i < Math.round(seconds * fps); i++) {
          const before = { x: player.position.x, z: player.position.z };
          if (each) each(i, dt);
          const rolling = game.roll > 0;
          updatePlayer(dt);
          const mid = { x: player.position.x, z: player.position.z };   // 플레이어의 제 이동이 끝난 자리(몸 막기가 걸리기 전)
          updateBoss(dt);
          log.push({ d: dist(), rolling: rolling, state: boss.state, ejecting: boss.ejecting,
            push: Math.hypot(player.position.x - mid.x, player.position.z - mid.z), px: player.position.x - mid.x, pz: player.position.z - mid.z,
            x: player.position.x, z: player.position.z, own: Math.hypot(mid.x - before.x, mid.z - before.z) });
        }
        return log;
      };
      // 기록의 요약: 가장 가까운 거리, 몸 막기가 한 프레임에 옮긴 가장 큰 거리, 미는 방향이 뒤집힌 횟수(떨림), 끝의 거리
      T.sum = function (log, from) {
        const part = log.slice(from || 0);
        let minD = 99, maxPush = 0, flips = 0, last = null;
        for (const row of part) {
          if (row.d < minD) minD = row.d;
          if (row.push > maxPush) maxPush = row.push;
          if (row.push > 1e-3) {
            if (last && last.px * row.px + last.pz * row.pz < 0) flips += 1;
            last = row;
          }
        }
        return { minDist: r3(minD), maxPush: r3(maxPush), flips: flips, endDist: r3(part[part.length - 1].d) };
      };
      T.dist = dist;
      T.rollNow = function () { tryRoll(); };
      T.runUntilRollEnds = function () { for (let i = 0; i < 200 && game.roll > 0; i++) T.run(60, 1 / 60); };
      T.boss = boss;
      T.r3 = r3;

      // ── 걷기 ──
      T.walk = function (fps) {
        const dirs = [["KeyD"], ["KeyD", "KeyS"], ["KeyS"], ["KeyS", "KeyA"], ["KeyA"], ["KeyA", "KeyW"], ["KeyW"], ["KeyW", "KeyD"]];
        const out = [];
        for (const codes of dirs) {
          const mx = (codes.indexOf("KeyD") >= 0 ? 1 : 0) - (codes.indexOf("KeyA") >= 0 ? 1 : 0);
          const mz = (codes.indexOf("KeyS") >= 0 ? 1 : 0) - (codes.indexOf("KeyW") >= 0 ? 1 : 0);
          const len = Math.hypot(mx, mz);
          T.reset(0, 0, -mx / len * 7, -mz / len * 7);   // 가운데에서 7칸 떨어진 곳에서 가운데를 향해
          T.hold(codes);
          const s = T.sum(T.run(fps, 1.6));
          out.push(s.minDist + "→" + s.endDist);
        }
        // 비스듬히: 오른쪽으로 걷는데 용이 길에서 1.2칸 비켜 서 있습니다. 둘레를 따라 미끄러져 지나가야 합니다
        T.reset(0, 0, -7, 1.2);
        T.hold(["KeyD"]);
        const log = T.run(fps, 2.4);
        const s = T.sum(log);
        return { head: out, slide: { minDist: s.minDist, endX: r3(player.position.x), endZ: r3(player.position.z), flips: s.flips, maxPush: s.maxPush } };
      };

      // ── 구르기 ──
      // startDist: 가운데에서 떨어진 거리(왼쪽에서 오른쪽으로 구릅니다), side: 길이 가운데에서 비켜난 거리
      T.roll = function (fps, startDist, side, keepWalking) {
        T.reset(0, 0, -startDist, side);
        T.hold(["KeyD"]);
        T.run(fps, 2 / fps);          // 이동 방향을 잡습니다
        tryRoll();
        if (!keepWalking) T.hold([]);
        const log = T.run(fps, 1.2);
        const rollFrames = log.filter(function (row) { return row.rolling; });
        const after = log.filter(function (row) { return !row.rolling; });
        let outAt = -1;
        for (let i = 0; i < after.length; i++) if (after[i].d >= MIN - 1e-3) { outAt = i; break; }
        const during = T.sum(rollFrames);
        const post = T.sum(after);
        const endOfRoll = rollFrames[rollFrames.length - 1];
        return { rollMin: during.minDist, rollEnd: r3(endOfRoll.d), rollEndX: r3(endOfRoll.x), pushedDuringRoll: during.maxPush,
          outAfter: outAt < 0 ? "안 나옴" : r3(outAt / fps) + "초", maxPush: post.maxPush, limit: r3(CONFIG.boss.bodyBlock.pushSpeed / fps), flips: post.flips,
          endDist: post.endDist, endX: r3(player.position.x), endZ: r3(player.position.z) };
      };

      // ── 돌진 ──
      // 플레이어를 용의 앞 ahead칸에 세우고 돌진을 시킵니다(돌진 거리 15칸: 15칸 앞이면 용이 플레이어 위에서 멈춥니다)
      T.charge = function (fps, ahead) {
        T.reset(0, -8, 0, -8 + ahead);
        boss.state = "chase"; boss.thinkLeft = 999; boss.lastPattern = null; boss.timer = 0;
        const seq = game.hitLossSeq;
        forceBossPattern("charge");
        const log = T.run(fps, CONFIG.boss.patterns.charge.windup + CONFIG.boss.patterns.charge.time + 0.8);
        const lunge = log.filter(function (row) { return row.state === "lunge"; });
        const after = log.slice(log.indexOf(lunge[lunge.length - 1]) + 1);
        let outAt = -1;
        for (let i = 0; i < after.length; i++) if (after[i].d >= MIN - 1e-3) { outAt = i; break; }
        const lungeSum = T.sum(lunge);
        const post = T.sum(after);
        return { hits: game.hitLossSeq - seq, lungeMin: lungeSum.minDist, pushedDuringLunge: lungeSum.maxPush, lungeEnd: r3(lunge[lunge.length - 1].d),
          outAfter: outAt < 0 ? "안 나옴" : r3(outAt / fps) + "초", maxPush: post.maxPush, limit: r3(CONFIG.boss.bodyBlock.pushSpeed / fps), flips: post.flips, endDist: post.endDist };
      };

      // ── 용이 밀기 ──
      // 용을 (bx, bz)에서 (tx, tz)로 걷는 속도로 옮깁니다. 플레이어는 (px, pz)에 가만히 서 있습니다
      T.shove = function (fps, bx, bz, tx, tz, px, pz, seconds) {
        T.reset(bx, bz, px, pz);
        const speed = boss.type.speed;
        const log = T.run(fps, seconds, function (i, dt) {
          const dx = tx - boss.group.position.x, dz = tz - boss.group.position.z, left = Math.hypot(dx, dz);
          if (left > 1e-6) { const step = Math.min(left, speed * dt); boss.group.position.x += dx / left * step; boss.group.position.z += dz / left * step; }
        });
        const s = T.sum(log);
        return { minDist: s.minDist, maxPush: s.maxPush, limit: r3(CONFIG.boss.bodyBlock.pushSpeed / fps), flips: s.flips, endDist: s.endDist,
          overlapped: s.endDist < MIN - 1e-3, endX: r3(player.position.x), endZ: r3(player.position.z), bossZ: r3(boss.group.position.z), bossX: r3(boss.group.position.x) };
      };
      T.addPillar = function (x, z, r) { room.pillars.push({ x: x, z: z, r: r, test: true }); };
      T.clearPillars = function () { for (let i = room.pillars.length - 1; i >= 0; i--) if (room.pillars[i].test) room.pillars.splice(i, 1); };

      // ── 좁은 틈 ──
      // 용이 벽 가까이 서 있어 용과 벽 사이의 틈(0.3칸)이 플레이어의 몸(지름 1칸)보다 좁습니다. 벽을 따라 그 틈으로 계속 걸어 들어갑니다: 틈의 어귀에서 멈춰 가만히 있어야 합니다
      T.pinch = function (fps) {
        T.reset(0, room.halfH - 2.4, -8, room.halfH - 0.5);
        T.hold(["KeyD"]);
        const log = T.run(fps, 2.5);
        const tail = log.slice(-Math.round(fps * 0.5));   // 마지막 0.5초: 프레임이 끝난 자리가 얼마나 흔들리는지
        let wobble = 0;
        for (let i = 1; i < tail.length; i++) wobble = Math.max(wobble, Math.hypot(tail[i].x - tail[i - 1].x, tail[i].z - tail[i - 1].z));
        const s = T.sum(log);
        return { minDist: s.minDist, endDist: s.endDist, endX: r3(player.position.x), flips: s.flips, wobble: r3(wobble), maxPush: s.maxPush };
      };

      // ── 끔 ──
      T.off = function (fps) {
        CONFIG.boss.bodyBlock.enabled = false;
        T.reset(0, 0, -7, 0);
        T.hold(["KeyD"]);
        const s = T.sum(T.run(fps, 1.6));
        CONFIG.boss.bodyBlock.enabled = true;
        return { minDist: s.minDist, endX: r3(player.position.x) };
      };
    });

    const info = await page.evaluate(function () { const T = window.__bb; return { MIN: T.MIN, radius: T.radius, halfW: T.halfW, halfH: T.halfH, pillars: T.pillars }; });
    console.log("막는 거리 " + info.MIN + "칸(용의 몸 반지름 " + info.radius + " + 플레이어 0.5) · 보스 방 " + info.halfW * 2 + " × " + info.halfH * 2 + "칸 · 기둥 " + info.pillars + "개");
    const J = function (o) { return JSON.stringify(o); };
    for (const fps of [60, 144]) {
      console.log("\n── " + fps + "fps ──");
      const walk = await page.evaluate(function (f) { return window.__bb.walk(f); }, fps);
      console.log("걷기 8방향(가장 가까이 간 거리 → 끝의 거리): " + walk.head.join(" · "));
      console.log("걷기 비스듬히(용이 길에서 1.2칸 비켜 섬): " + J(walk.slide));
      const rolls = [["가운데를 지남(3.0칸 앞에서)", 3.0, 0], ["가운데에 못 미침(6.0칸 앞에서)", 6.0, 0], ["옆을 스침(3.6칸 앞, 1.6칸 비켜)", 3.6, 1.6], ["한가운데에서 끝남(4.8칸 앞에서)", 4.8, 0]];
      for (const r of rolls) console.log("구르기 · " + r[0] + ": " + J(await page.evaluate(function (a) { return window.__bb.roll(a[0], a[1], a[2], false); }, [fps, r[1], r[2]])));
      console.log("구르기 · 가운데를 지남 + 끝난 뒤에도 안쪽으로 계속 걸음(왼쪽에서 3.0칸, 오른쪽 키를 누른 채): " + J(await page.evaluate(function (f) { return window.__bb.roll(f, 3.0, 0, true); }, fps)));
      for (const ahead of [8, 15, 13.5]) console.log("돌진 · 플레이어가 용의 앞 " + ahead + "칸: " + J(await page.evaluate(function (a) { return window.__bb.charge(a[0], a[1]); }, [fps, ahead])));
      const hw = info.halfW, hh = info.halfH;
      const shoves = [
        ["빈 바닥(용이 플레이어 쪽으로 6칸 걸음)", [0, -6, 0, 0, 0, 1, 2.5]],
        ["벽 앞 한가운데(플레이어가 앞쪽 벽에 붙어 섬, 용이 정면으로 다가옴)", [0, hh - 8, 0, hh - 2.1, 0, hh - 0.5, 3.5]],
        ["벽 앞 비스듬히(용이 0.4칸 비켜서 다가옴)", [0.4, hh - 8, 0.4, hh - 2.1, 0, hh - 0.5, 3.5]],
        ["구석(플레이어가 구석에 섬, 용이 대각선으로 다가옴)", [hw - 7, hh - 7, hw - 2.1, hh - 2.1, hw - 0.5, hh - 0.5, 3.5]],
      ];
      for (const s of shoves) console.log("용이 밀기 · " + s[0] + ": " + J(await page.evaluate(function (a) { const T = window.__bb; return T.shove(a[0], a[1][0], a[1][1], a[1][2], a[1][3], a[1][4], a[1][5], a[1][6]); }, [fps, s[1]])));
      // 기둥 앞: 반지름 1칸의 기둥을 잠깐 놓고 플레이어를 기둥 앞에 세운 뒤 용을 그쪽으로 옮깁니다
      console.log("용이 밀기 · 기둥 앞(플레이어가 기둥에 붙어 섬, 용이 정면으로): " + J(await page.evaluate(function (f) {
        const T = window.__bb;
        T.addPillar(0, 6, 1);
        const out = T.shove(f, 0, -4, 0, 2.6, 0, 4.5, 3.5);
        T.clearPillars();
        return out;
      }, fps)));
      console.log("좁은 틈(용과 벽 사이 0.3칸)으로 벽을 따라 계속 걸어 들어감: " + J(await page.evaluate(function (f) { return window.__bb.pinch(f); }, fps)));
      console.log("끔(enabled false. 그전처럼 통과해야 함): " + J(await page.evaluate(function (f) { return window.__bb.off(f); }, fps)));
    }

    // ── 화면: 판정 보기를 켠 네 장면 ──
    const shots = [];
    const shoot = async function (label, setup) {
      await page.evaluate(setup);
      await page.waitForTimeout(900);   // 카메라가 자리를 잡게
      const at = await page.evaluate(async function () {
        const scene = await import("/src/scene.js");
        const { player } = await import("/src/player.js");
        const v = player.position.clone();
        v.project(scene.camera);
        return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
      });
      const size = 620;
      const clip = { x: Math.round(Math.max(0, Math.min(1920 - size, at.x - size / 2))), y: Math.round(Math.max(0, Math.min(1080 - size, at.y - size / 2))), width: size, height: size };
      shots.push({ buffer: await page.screenshot({ type: "png", clip: clip }), label: label });
    };
    await shoot("걸어서 닿음: 몸의 원끼리 맞닿은 자리에서 멈춤", function () { const T = window.__bb; T.reset(0, 0, -7, 0); T.hold(["KeyD"]); T.run(60, 1.2); T.hold([]); });
    await shoot("구르기로 파고든 뒤: 밖으로 밀려나는 중(끝난 지 3프레임)", function () { const T = window.__bb; T.reset(0, 0, -6, 0); T.hold(["KeyD"]); T.run(60, 2 / 60); T.rollNow(); T.hold([]); T.runUntilRollEnds(); T.run(60, 3 / 60); });
    await shoot("벽에 낌: 벽을 따라 옆으로 빠지는 중", function () { const T = window.__bb; T.shove(60, 0.4, T.halfH - 8, 0.4, T.halfH - 2.1, 0, T.halfH - 0.5, 1.72); });
    await shoot("구석: 빠질 자리가 없어 겹친 채로", function () { const T = window.__bb; T.shove(60, T.halfW - 7, T.halfH - 7, T.halfW - 2.1, T.halfH - 2.1, T.halfW - 0.5, T.halfH - 0.5, 3.5); });
    const sheet = await context.newPage();
    const cells = shots.map(function (s) { return "<figure><img src=\"data:image/png;base64," + s.buffer.toString("base64") + "\"><figcaption>" + s.label + "</figcaption></figure>"; }).join("");
    await sheet.setContent("<style>body{margin:0;display:inline-block;background:#0d0f14;color:#e9edf2;font:15px sans-serif;padding:14px}h1{font-size:17px;margin:0 0 10px}" +
      ".g{display:grid;grid-template-columns:repeat(4,auto);gap:8px;width:max-content}figure{margin:0}img{display:block;width:440px}figcaption{padding:4px 0 6px;max-width:440px}</style>" +
      "<h1>용의 몸 막기(판정 보기를 켬: 큰 원 = 용의 몸 2.1칸, 작은 원 = 플레이어의 몸 0.5칸. 두 원이 맞닿는 거리 2.6칸에서 막힙니다)</h1><div class=g>" + cells + "</div>");
    const box = await sheet.locator("body").boundingBox();
    await sheet.setViewportSize({ width: Math.ceil(box.width), height: Math.ceil(box.height) });
    const file = path.join(OUT_DIR, "bodyblock_" + TAG + ".png");
    await sheet.locator("body").screenshot({ path: file, type: "png" });
    console.log("\n저장:", path.relative(ROOT, file));
    console.log("페이지 오류 " + errors.length + "건");
    for (const error of errors) console.log("  " + error);
  } finally {
    await browser.close();
    await server.close();
  }
}

main();
