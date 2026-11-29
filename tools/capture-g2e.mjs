// ─────────────────────────────────────────────
// G-2e단계의 화면과 측정: 검사의 몸은 늘 조준 방향, 조준의 반대쪽으로 이동하면 뒷걸음(달리기를 거꾸로 재생)(게임 코드가 아닙니다. 2026-11-29)
//
//   node tools/capture-g2e.mjs [꼬리표]   → docs/style/compare/g2e_*_<꼬리표>.png
//
// tools/capture-g2c.mjs와 같은 방법입니다(준비하는 부분은 그 파일에서 가져왔습니다): 게임을 멈춘 채 캐릭터의 갱신(updatePlayer)을 정해진 프레임 길이로 직접 돌립니다.
// 조준은 마우스의 자리가 아니라 "조준 방향(도)"으로 정합니다(aimPath: 그 방향의 바닥 위에 마우스를 놓습니다. 카메라가 어디에 있든 같은 방향이 됩니다).
// 찍는 것
//   g2e_run8     조준을 화면 오른쪽에 고정하고 8방향으로 이동(앞 3방향 = 앞걸음, 옆 2방향 = 앞걸음으로 옆으로, 뒤 3방향 = 뒷걸음)
//   g2e_attack8  같은 8방향으로 이동하며 1타와 2타(상체 = 공격, 하체 = 달리기: 뒤쪽이면 거꾸로)
//   g2e_gait     앞·옆·뒤로 이동할 때의 한 걸음(0.4초)을 여섯 장으로
// 재는 것(콘솔)
//   이동 방향을 조준에서 70 → 110 → 70도로 천천히 돌릴 때 앞걸음 ↔ 뒷걸음이 바뀌는 횟수(한 번씩이어야 합니다), 틈(80 ~ 100도) 안에서 흔들 때,
//   60 / 144fps에서 한 프레임 튀는 곳(앞걸음 ↔ 뒷걸음 전환, 구르기 → 조준 방향 복귀, 이동하며 연타), 달리기의 박자가 튀는 곳(되감김), 구르기 뒤 몸이 조준 방향으로 돌아오는 시간
// 모델, CONFIG.anim.backpedal, 몸 방향의 규칙(player.js)을 고치면 다시 돌립니다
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
const CROP_SIZE = 520;
const MOUSE_RIGHT = [0.75, 0.0];   // 화면 오른쪽(조준이 캐릭터의 오른쪽 = 세계의 +x)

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
    const file = function (name) { return path.join(OUT_DIR, "g2e_" + name + "_" + TAG + ".png"); };
    const sheet = async function (name, shots, cols, title) {
      const pageB = await context.newPage();
      const cells = shots.map(function (s) {
        return "<figure><img src=\"data:image/png;base64," + s.buffer.toString("base64") + "\"><figcaption>" + s.label + "</figcaption></figure>";
      }).join("");
      await pageB.setContent("<style>body{margin:0;display:inline-block;background:#0d0f14;color:#e9edf2;font:15px sans-serif;padding:14px}h1{font-size:17px;margin:0 0 10px}" +
        ".g{display:grid;grid-template-columns:repeat(" + cols + ",auto);gap:8px;width:max-content}figure{margin:0}img{display:block;width:300px}figcaption{padding:4px 0 6px;max-width:300px}</style>" +
        "<h1>" + title + "</h1><div class=g>" + cells + "</div>");
      const box = await pageB.locator("body").boundingBox();
      await pageB.setViewportSize({ width: Math.ceil(box.width), height: Math.ceil(box.height) });
      await pageB.locator("body").screenshot({ path: file(name), type: "png" });
      await pageB.close();
      console.log("저장:", path.relative(ROOT, file(name)));
    };
    const snap = async function () {
      await page.evaluate(async function () { const { playerActor } = await import("/src/player.js"); playerActor().root.visible = true; });
      await page.waitForTimeout(160);
      const at = await page.evaluate(async function () {
        const scene = await import("/src/scene.js");
        const { player } = await import("/src/player.js");
        const v = player.position.clone();
        v.y = 0.9;
        v.project(scene.camera);
        return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
      });
      const clip = { x: Math.round(Math.max(0, Math.min(1920 - CROP_SIZE, at.x - CROP_SIZE / 2))), y: Math.round(Math.max(0, Math.min(1080 - CROP_SIZE, at.y - CROP_SIZE / 2))), width: CROP_SIZE, height: CROP_SIZE };
      return page.screenshot({ type: "png", clip: clip });
    };

    // 탑 1층의 빈 방, 가까이 당긴 화면. 그리고 캐릭터의 갱신을 직접 돌리는 함수를 페이지에 심습니다
    const ready = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { game, enemies, room } = await import("/src/state.js");
      const { startRun } = await import("/src/run.js");
      const { removeEnemy } = await import("/src/enemy.js");
      const { debugPetsOff } = await import("/src/pet.js");
      const { changeViewTiles } = await import("/src/scene.js");
      const SC = await import("/src/scene.js");
      const { repaintRoom } = await import("/src/room.js");
      const P = await import("/src/player.js");
      const { attack } = await import("/src/combat.js");
      const { keys, mouse } = await import("/src/input.js");
      for (let i = 0; i < 100 && P.playerModelName() !== "catSwordsman"; i++) await new Promise(function (r) { setTimeout(r, 50); });
      CONFIG.rooms.eliteRelicChance = 0;
      debugPetsOff(true);
      game.seed = 20261129;
      startRun("sword");
      await new Promise(function (r) { setTimeout(r, 1700); });
      while (enemies.length > 0) removeEnemy(enemies[0]);
      game.paused = true;
      game.time = 9999;
      CONFIG.camera.follow.viewTilesAcross = 8;
      changeViewTiles(0);
      repaintRoom();
      // 기둥에서 떨어진 자리를 고릅니다(기둥이 캐릭터를 가리지 않고, 달려도 부딪히지 않게)
      let home = { x: 0, z: 0 }, best = -1;
      for (let x = -room.halfW + 7; x <= room.halfW - 7; x += 1) for (let z = -room.halfH + 7; z <= room.halfH - 7; z += 1) {
        let gap = 99;
        for (const p of room.pillars) gap = Math.min(gap, Math.hypot(p.x - x, p.z - z));
        if (gap > best) { best = gap; home = { x: x, z: z }; }
      }
      const V3 = P.player.position.constructor, M4 = P.player.matrixWorld.constructor;
      const BONES = ["mixamorigHead", "mixamorigRightHand", "mixamorigLeftFoot", "mixamorigRightFoot", "mixamorigHips"];
      const v = new V3();
      // 처음 상태로: 자리, 키, 쿨타임, 무적, 동작(모델을 내렸다 올려 번갈아 베기의 차례까지)
      window.__reset = function (opts) {
        for (const k in keys) keys[k] = false;
        mouse.down = false;
        mouse.ndc.set(opts && opts.mouse ? opts.mouse[0] : 0, opts && opts.mouse ? opts.mouse[1] : -0.5);
        P.player.position.set(home.x, 0, home.z);
        game.roll = 0; game.rollInvuln = 0; game.rollCd = 0; game.rollCharges = 9; game.attackCd = 0; game.invuln = 0; game.buffs.invuln = 0; game.hitStop = 0;
        game.paused = true; game.time = 9999;
        P.setCharacterModel(false);
        P.setCharacterModel(true);
        P.updatePlayer(0);
        for (let i = 0; i < 20; i++) P.updatePlayer(1 / 60);   // 몸이 조준 방향으로 다 돌 때까지
      };
      // 캐릭터의 갱신을 fps로 seconds초 돌립니다. events: [{ at 초, keys: ["KeyW", …](그때부터 누르고 있을 키. 빈 배열 = 뗌), do: "attack" | "roll" | "hit" | "hold"(마우스를 누름) | "release" }]
      // 돌려주는 것: 동작이 바뀐 차례, 프레임마다의 몸 방향, 뼈와 검 끝이 한 프레임에 움직인 거리(모델 기준: 몸을 돌린 것은 빼고 자세만)
      window.__sim = function (script) {
        let dt = 1 / script.fps;
        const events = (script.events || []).slice().sort(function (a, b) { return a.at - b.at; });
        const actorOf = function () { return P.playerActor(); };
        const points = function () {
          const actor = actorOf();
          P.player.updateMatrixWorld(true);
          const inv = new M4().copy(actor.root.matrixWorld).invert();
          const out = {};
          actor.root.traverse(function (o) { if (o.isBone && BONES.indexOf(o.name) !== -1) out[o.name] = new V3().setFromMatrixPosition(o.matrixWorld).applyMatrix4(inv); });
          const sword = actor.meshes.find(function (m) { return !m.isSkinnedMesh; });
          const hand = new V3().setFromMatrixPosition(sword.matrixWorld).applyMatrix4(inv);
          let far = -1;
          const pos = sword.geometry.attributes.position;
          for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i).applyMatrix4(sword.matrixWorld).applyMatrix4(inv);
            const d = v.distanceTo(hand);
            if (d > far) { far = d; out.swordTip = v.clone(); }
          }
          return out;
        };
        const scale = CONFIG.models.catSwordsman.scale;   // 모델 기준의 거리를 칸으로
        // 검의 가장 낮은 곳의 높이(칸. 바닥 = 0. 세계 기준)
        const swordLow = function () {
          const sword = actorOf().meshes.find(function (m) { return !m.isSkinnedMesh; });
          const pos = sword.geometry.attributes.position;
          let low = 99;
          for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(sword.matrixWorld); if (v.y < low) low = v.y; }
          return Math.round(low * 1000) / 1000;
        };
        const log = [];
        let last = null, t = 0, next = 0;
        const steps = Math.round(script.seconds * script.fps);
        for (let i = 0; i < steps; i++) {
          const did = [];
          while (next < events.length && events[next].at <= t + 1e-9) {
            const e = events[next++];
            if (e.keys) { for (const k of ["KeyW", "KeyA", "KeyS", "KeyD"]) keys[k] = e.keys.indexOf(k) !== -1; }
            if (e.do === "roll") { P.tryRoll(); did.push("roll"); }
            if (e.do === "hit") { P.hitPlayer(4, null); did.push("hit"); }
            if (e.do === "hold") mouse.down = true;
            if (e.do === "release") mouse.down = false;
            if (e.mouse) mouse.ndc.set(e.mouse[0], e.mouse[1]);   // 조준을 도중에 옮깁니다
            if (e.fps) dt = 1 / e.fps;
            if (e.do === "attack") did.push("want");
          }
          // 조준의 길(script.aimPath: [[초, 조준 방향(도. 0 = 화면 아래, 90 = 오른쪽, 180 = 위)], …]. 사이는 곧게 잇습니다)이 있으면 마우스를 그 방향의 바닥 위에 놓습니다
          if (script.aimPath) {
            const path = script.aimPath;
            let yaw = path[path.length - 1][1];
            if (t <= path[0][0]) yaw = path[0][1];
            else for (let k = 1; k < path.length; k++) if (t <= path[k][0]) { yaw = path[k - 1][1] + (path[k][1] - path[k - 1][1]) * (t - path[k - 1][0]) / (path[k][0] - path[k - 1][0]); break; }
            v.set(P.player.position.x + Math.sin(yaw * Math.PI / 180) * 4, 0, P.player.position.z + Math.cos(yaw * Math.PI / 180) * 4).project(SC.camera);
            mouse.ndc.set(v.x, v.y);
          }
          P.updatePlayer(dt);
          // 게임의 차례 그대로: 캐릭터를 갱신한 뒤, 공격할 수 있으면 공격
          if ((did.indexOf("want") !== -1 && game.roll <= 0) || P.wantsAttack()) { attack(); did.push("attack"); P.playerActor().update(0); }
          const now = points();
          let move = 0, which = "";
          if (last) for (const name in now) { const d = now[name].distanceTo(last[name]) * scale; if (d > move) { move = d; which = name; } }
          last = now;
          const actor = actorOf();
          const f = P.playerFacing();
          log.push({ t: Math.round(t * 1000) / 1000, clip: actor.playing(), legs: actor.legsPlaying(), runAt: actor.timeOf("lower", "run"), runRate: actor.rateOf("lower", "run"), swordLow: swordLow(), busy: actor.busy(), did: did.join("+"), move: Math.round(move * 1000) / 1000, which: which,
            body: Math.round(f.body * 180 / Math.PI), aim: Math.round(f.aim * 180 / Math.PI), back: f.backpedal, moveAngle: Math.round(f.moveAngle * 180 / Math.PI),
            // 검 끝이 조준 방향에서 어느 쪽에 있는지(도. + = 캐릭터의 왼쪽. 모델 기준의 방향 + 몸의 방향 - 조준 방향)
            tipAim: (function () { let d = Math.round(Math.atan2(now.swordTip.x, now.swordTip.z) * 180 / Math.PI + (f.body - f.aim) * 180 / Math.PI) % 360; if (d > 180) d -= 360; if (d <= -180) d += 360; return d; })(),
            weights: actor.weights() });
          t += dt;
        }
        // 동작이 바뀐 차례
        const order = [];
        for (const row of log) if (order.length === 0 || order[order.length - 1].clip !== row.clip) order.push({ t: row.t, clip: row.clip });
        // 한 프레임 튀는 곳: 그 프레임의 이동이 앞뒤 프레임의 3배를 넘고 0.12칸을 넘는 곳
        const spikes = [];
        let turns = 0;
        for (let i = 1; i + 1 < log.length; i++) {
          const around = Math.max(log[i - 1].move, log[i + 1].move, 0.02);
          // 조준이 한 프레임에 5도 넘게 옮겨 간 프레임(도구가 마우스를 순간 이동시킨 곳)은 튄 것으로 세지 않습니다(모델은 조준을 바로 따라갑니다). turns에 따로 셉니다
          if (log[i].move > 0.12 && log[i].move > around * 3 && Math.abs(log[i].aim - log[i - 1].aim) >= 5) { turns += 1; continue; }
          if (log[i].move > 0.12 && log[i].move > around * 3) spikes.push({ t: log[i].t, move: log[i].move, which: log[i].which, before: log[i - 1].move, after: log[i + 1].move, clip: log[i].clip, did: log[i].did, weights: log[i].weights });
        }
        // 하체의 동작이 바뀐 차례, 달리기의 박자가 튄 곳(되풀이의 끝 → 처음 말고 시각이 뒤로 가거나 한 프레임보다 많이 건너뛴 곳), 한 번짜리 동작이 이어지는 사이에 상체에 서기가 끼어든 프레임
        const legsOrder = [];
        for (const row of log) if (legsOrder.length === 0 || legsOrder[legsOrder.length - 1].legs !== row.legs) legsOrder.push({ t: row.t, legs: row.legs });
        const runJumps = [];
        const period = P.playerActor().duration("run");
        for (let i = 1; i < log.length; i++) {
          const a0 = log[i - 1].runAt, a1 = log[i].runAt;
          if (a0 < 0 || a1 < 0) continue;
          let step = a1 - a0;
          if (step < -period / 2) step += period;   // 되풀이의 끝 → 처음
          if (step > period / 2) step -= period;    // 거꾸로 재생(뒷걸음)할 때의 처음 → 끝
          // 그 프레임의 재생 빠르기(음수 = 거꾸로)만큼 나아갔어야 합니다. 그보다 한 프레임 넘게 어긋나면 박자가 튄 것입니다(되감김, 건너뜀)
          const want = dt * log[i].runRate;
          if (Math.abs(step - want) > dt * 1.5 * Math.max(1, Math.abs(log[i].runRate))) runJumps.push({ t: log[i].t, from: Math.round(a0 * 1000) / 1000, to: Math.round(a1 * 1000) / 1000 });
        }
        let idleLeak = 0;
        // (공격으로 들어갈 때 서기가 빠져나가는 것은 세지 않습니다: 한 번짜리 동작이 도는 동안 서기의 무게가 "늘어난" 프레임만)
        for (let i = 1; i < log.length; i++) if (log[i].busy && (log[i].weights.idle || 0) > (log[i - 1].weights.idle || 0) + 1e-6) idleLeak += 1;
        let low = { y: 99 }, lowEnd = null;
        for (const row of log) { if (row.busy && row.busy.indexOf("attack") === 0 && row.swordLow < low.y) low = { y: row.swordLow, t: row.t, clip: row.clip, legs: row.legs }; }
        // 앞걸음 ↔ 뒷걸음이 바뀐 차례
        const gait = [];
        for (const row of log) { if (row.legs !== "run") continue; const g = row.back ? "뒷걸음" : "앞걸음"; if (gait.length === 0 || gait[gait.length - 1].g !== g) gait.push({ t: row.t, g: g, angle: row.moveAngle }); }
        return { turns: turns, gait: gait.map(function (o) { return o.t + "초 " + o.g + "(" + o.angle + "도)"; }).join(" → "), gaitChanges: Math.max(0, gait.length - 1), legsOrder: legsOrder.map(function (o) { return o.t + "초 " + o.legs; }).join(" → "), runJumps: runJumps, idleLeak: idleLeak, swordLow: low,
          order: order.map(function (o) { return o.t + "초 " + o.clip; }).join(" → "), spikes: spikes, maxMove: Math.max.apply(null, log.map(function (r) { return r.move; })),
          last: log[log.length - 1], log: script.keepLog ? log : undefined };
      };
      return { model: P.playerModelName(), home: home, pillarGap: Math.round(best * 10) / 10, report: P.playerModelReport() };
    });
    console.log("준비:", JSON.stringify(ready));
    console.log("섞을 때의 기준 회전이 가장 아슬아슬한 뼈(점수가 0에 가까우면 쪽이 뒤바뀔 수 있음):", JSON.stringify(await page.evaluate(async function () { const P = await import("/src/player.js"); return P.playerActor().mixScores(); })));
    // 처음 상태로 돌린 뒤 카메라가 캐릭터를 따라와 멈출 때까지 기다리고(조준은 "마우스가 가리키는 바닥"이라 카메라가 움직이는 중이면 방향이 달라집니다) 몸을 다시 조준 쪽으로 돌립니다
    const reset = async function (opts) {
      await page.evaluate(function (o) { window.__reset(o); }, opts || null);
      await page.waitForTimeout(420);
      await page.evaluate(async function () { const P = await import("/src/player.js"); for (let i = 0; i < 20; i++) P.updatePlayer(1 / 60); });
    };
    const sim = function (script) { return page.evaluate(function (s) { return window.__sim(s); }, script); };
    const DIRS = [["위", ["KeyW"]], ["오른쪽 위", ["KeyW", "KeyD"]], ["오른쪽", ["KeyD"]], ["오른쪽 아래", ["KeyS", "KeyD"]], ["아래", ["KeyS"]], ["왼쪽 아래", ["KeyS", "KeyA"]], ["왼쪽", ["KeyA"]], ["왼쪽 위", ["KeyW", "KeyA"]]];

    const AIM = 90;   // 조준 방향(도): 화면 오른쪽
    // 조준에서 본 8방향(조준이 오른쪽이므로 앞 = 오른쪽 키)
    const EIGHT = [["앞", ["KeyD"], 0], ["앞·왼쪽 대각", ["KeyD", "KeyW"], 45], ["앞·오른쪽 대각", ["KeyD", "KeyS"], 45], ["옆(왼쪽)", ["KeyW"], 90], ["옆(오른쪽)", ["KeyS"], 90],
      ["뒤·왼쪽 대각", ["KeyA", "KeyW"], 135], ["뒤·오른쪽 대각", ["KeyA", "KeyS"], 135], ["뒤", ["KeyA"], 180]];
    const gaitName = function (row) { return row.legs !== "run" ? "-" : (row.back ? "뒷걸음" : "앞걸음"); };

    // ── 1) 8방향으로 이동(조준은 화면 오른쪽에 고정) ──
    let shots = [];
    console.log("\n8방향으로 이동(조준은 화면 오른쪽 = 90도에 고정. 0.5초 뒤) | 이동 방향(조준 기준) | 이동과 조준 사이의 각도 | 동작 | 걸음 | 달리기의 재생 빠르기 | 몸의 방향 / 조준");
    for (const d of EIGHT) {
      await reset({ mouse: MOUSE_RIGHT });
      const r = await sim({ fps: 60, seconds: 0.5, aimPath: [[0, AIM]], events: [{ at: 0, keys: d[1] }] });
      console.log("  " + [d[0], r.last.moveAngle + "도", r.last.clip, gaitName(r.last), r.last.runRate, r.last.body + " / " + r.last.aim].join(" | "));
      shots.push({ label: d[0] + "(" + d[2] + "도)로 이동 · " + gaitName(r.last), buffer: await snap() });
    }
    await sheet("run8", shots, 4, "8방향으로 이동: 조준은 화면 오른쪽에 고정. 몸은 늘 조준 방향을 보고, 조준에서 100도 넘게 벌어진 쪽으로 이동하면 뒷걸음(달리기를 거꾸로 재생)입니다");

    // ── 2) 같은 8방향으로 이동하며 1타와 2타(공격한 뒤 2프레임) ──
    shots = [];
    console.log("\n8방향으로 이동하며 공격(공격한 뒤 0.067초) | 장면 | 상체의 동작 | 하체의 동작 | 걸음 | 몸의 방향 / 조준 | 검 끝의 방향(조준 기준) | 무게");
    for (const hit of [1, 2]) {
      for (const d of EIGHT) {
        await reset({ mouse: MOUSE_RIGHT });
        const events = [{ at: 0, keys: d[1] }, { at: 0.3, do: "attack" }];
        if (hit === 2) events.push({ at: 0.69, do: "attack" });
        const r = await sim({ fps: 60, seconds: (hit === 2 ? 0.69 : 0.3) + 0.0834, aimPath: [[0, AIM]], events: events });
        console.log("  " + [d[0] + "(으)로 이동하며 " + hit + "타", r.last.clip, r.last.legs, gaitName(r.last), r.last.body + " / " + r.last.aim, r.last.tipAim + "도", JSON.stringify(r.last.weights)].join(" | "));
        shots.push({ label: d[0] + "(으)로 이동하며 " + hit + "타 · 하체 " + r.last.legs + "(" + gaitName(r.last) + ")", buffer: await snap() });
      }
    }
    await sheet("attack8", shots, 8, "8방향으로 이동하며 공격: 조준은 화면 오른쪽. 위 = 1타, 아래 = 2타. 상체 = 공격, 하체 = 달리기(뒤쪽 세 방향은 거꾸로 재생)");

    // ── 3) 한 걸음(0.4초)을 여섯 장으로: 앞, 옆, 뒤 ──
    shots = [];
    for (const d of [EIGHT[0], EIGHT[3], EIGHT[7]]) {
      await reset({ mouse: MOUSE_RIGHT });
      await sim({ fps: 60, seconds: 0.3, aimPath: [[0, AIM]], events: [{ at: 0, keys: d[1] }] });
      for (let k = 0; k < 6; k++) {
        const r = await sim({ fps: 60, seconds: 0.4 / 6, aimPath: [[0, AIM]], events: [{ at: 0, keys: d[1] }] });
        shots.push({ label: d[0] + "(으)로 이동 · " + gaitName(r.last) + " · 걸음의 " + (k + 1) + " / 6", buffer: await snap() });
      }
    }
    await sheet("gait", shots, 6, "한 걸음(0.4초)을 여섯 장으로: 위 = 앞으로(앞걸음), 가운데 = 옆으로(앞걸음인 채 옆으로), 아래 = 뒤로(뒷걸음: 같은 동작을 거꾸로). 조준은 화면 오른쪽");

    // ── 4) 앞걸음 ↔ 뒷걸음이 깜빡이지 않는지: 위(180도)로 이동하면서 조준을 돌립니다(이동과 조준 사이의 각도 = 180 - 조준 방향) ──
    const angleToAim = function (path) { return path.map(function (p) { return [p[0], 180 - p[1]]; }); };
    const sweep = async function (label, fps, anglePath, seconds) {
      await reset({ mouse: MOUSE_RIGHT });
      const r = await sim({ fps: fps, seconds: seconds, aimPath: angleToAim(anglePath), events: [{ at: 0, keys: ["KeyW"] }] });
      console.log("  " + label + " · " + fps + "fps: 걸음이 바뀐 횟수 " + r.gaitChanges + " · 튄 곳 " + r.spikes.length + "곳 · 달리기의 박자가 튄 곳 " + r.runJumps.length + "곳 · 가장 큰 한 프레임 이동 " + r.maxMove + "칸");
      console.log("      걸음: " + r.gait);
      for (const s of r.spikes) console.log("      튄 곳 " + s.t + "초: " + s.which + " " + s.move + "칸(앞 " + s.before + ", 뒤 " + s.after + ") · " + s.clip + " · 무게 " + JSON.stringify(s.weights));
      for (const j of r.runJumps) console.log("      달리기의 박자 " + j.t + "초: " + j.from + " → " + j.to);
      return r;
    };
    console.log("\n앞걸음 ↔ 뒷걸음(켜는 각도 100 · 끄는 각도 80). 위로 이동하면서 조준을 돌려 \"이동과 조준 사이의 각도\"를 바꿉니다");
    const jitter = function (a, b, from) { const path = [[0, from]]; for (let k = 0; k < 20; k++) path.push([0.3 + k * 0.1, k % 2 === 0 ? a : b]); return path; };
    for (const fps of [60, 144]) {
      await sweep("각도 70 → 110 → 70도를 천천히(1.5초씩)", fps, [[0.2, 70], [1.7, 110], [3.2, 70]], 3.4);
      await sweep("각도 0 → 180 → 0도를 빠르게(0.4초씩)", fps, [[0.2, 0], [0.6, 180], [1.0, 0]], 1.3);
      await sweep("틈 안에서 흔들기(85 ↔ 95도를 0.1초마다. 앞걸음에서 시작)", fps, jitter(85, 95, 60), 2.4);
      await sweep("틈 안에서 흔들기(85 ↔ 95도를 0.1초마다. 뒷걸음에서 시작)", fps, jitter(85, 95, 130), 2.4);
      await sweep("틈을 넘나들기(75 ↔ 105도를 0.1초마다)", fps, jitter(75, 105, 60), 2.4);
    }

    // ── 5) 한 프레임 튀는 곳(60 / 144fps): 앞걸음 ↔ 뒷걸음 전환, 구르기 → 조준 방향 복귀, 이동하며 연타 ──
    const run = async function (label, script) {
      await reset({ mouse: MOUSE_RIGHT });
      script.aimPath = script.aimPath || [[0, AIM]];
      script.keepLog = true;
      const r = await sim(script);
      // 구르기가 끝난 뒤 몸이 조준 방향에 닿기까지: 구르기 동작이 끝난 프레임부터 몸의 방향이 조준과 같아진 프레임까지
      let rollNote = "";
      const rollRows = r.log.filter(function (row) { return row.busy === "roll"; });
      if (rollRows.length > 0) {
        const endAt = rollRows[rollRows.length - 1].t;
        const diff = function (row) { let d = Math.abs(row.body - row.aim) % 360; if (d > 180) d = 360 - d; return d; };
        const back = r.log.filter(function (row) { return row.t > endAt && diff(row) <= 1; })[0];
        const during = rollRows[Math.floor(rollRows.length / 2)];
        rollNote = " · 구르는 동안 몸 " + during.body + "도(조준 " + during.aim + "도), 구르기가 끝난 뒤 " + (back ? Math.round((back.t - endAt) * 1000) / 1000 + "초에 조준 방향" : "조준 방향으로 돌아오지 않음");
      }
      console.log("  " + label + ": 튄 곳 " + r.spikes.length + "곳 · 달리기의 박자가 튄 곳 " + r.runJumps.length + "곳 · 공격 동작 사이에 상체에 서기가 끼어든 프레임 " + r.idleLeak + " · 가장 큰 한 프레임 이동 " + r.maxMove + "칸" + rollNote);
      console.log("      상체: " + r.order);
      console.log("      하체: " + r.legsOrder + (r.gait ? " · 걸음: " + r.gait : ""));
      for (const s of r.spikes) console.log("      튄 곳 " + s.t + "초: " + s.which + " " + s.move + "칸(앞 " + s.before + ", 뒤 " + s.after + ") · " + s.clip + " · 무게 " + JSON.stringify(s.weights));
      for (const j of r.runJumps) console.log("      달리기의 박자 " + j.t + "초: " + j.from + " → " + j.to);
    };
    console.log("\n한 프레임 튀는 곳(튄 곳 = 뼈와 검 끝의 한 프레임 이동이 앞뒤 프레임의 3배를 넘고 0.12칸을 넘는 곳. 자세만: 몸을 돌린 것은 뺍니다). 조준은 화면 오른쪽");
    for (const fps of [60, 144]) {
      console.log("  ── " + fps + "fps ──");
      await run("앞 → 뒤 → 앞 → 뒤로 이동 방향을 0.3초마다 바꿈(앞걸음 ↔ 뒷걸음)", { fps: fps, seconds: 1.6, events: [0, 1, 2, 3, 4].map(function (i) { return { at: 0.05 + i * 0.3, keys: i % 2 === 0 ? ["KeyD"] : ["KeyA"] }; }) });
      await run("뒤로 이동하다 뒤로 구르고 계속 뒤로(구르기 → 조준 방향 복귀)", { fps: fps, seconds: 1.4, events: [{ at: 0.05, keys: ["KeyA"] }, { at: 0.4, do: "roll" }] });
      await run("옆으로 이동하다 옆으로 구르고 멈춤", { fps: fps, seconds: 1.4, events: [{ at: 0.05, keys: ["KeyW"] }, { at: 0.4, do: "roll" }, { at: 0.5, keys: [] }] });
      await run("뒤로 구른 직후에 공격(돌아오는 도중: 몸이 바로 조준 방향)", { fps: fps, seconds: 1.4, events: [{ at: 0.05, keys: ["KeyA"] }, { at: 0.4, do: "roll" }, { at: 0.72, do: "attack" }] });
      await run("앞으로 이동하며 연타", { fps: fps, seconds: 2.4, events: [{ at: 0.05, keys: ["KeyD"] }, { at: 0.3, do: "hold" }, { at: 1.9, do: "release" }] });
      await run("옆으로 이동하며 연타", { fps: fps, seconds: 2.4, events: [{ at: 0.05, keys: ["KeyW"] }, { at: 0.3, do: "hold" }, { at: 1.9, do: "release" }] });
      await run("뒤로 이동하며 연타(하체의 달리기가 거꾸로)", { fps: fps, seconds: 2.4, events: [{ at: 0.05, keys: ["KeyA"] }, { at: 0.3, do: "hold" }, { at: 1.9, do: "release" }] });
      await run("연타하면서 앞 → 뒤 → 앞으로 이동 방향을 바꿈", { fps: fps, seconds: 2.4, events: [{ at: 0.05, keys: ["KeyD"] }, { at: 0.3, do: "hold" }, { at: 0.9, keys: ["KeyA"] }, { at: 1.5, keys: ["KeyD"] }, { at: 1.9, do: "release" }] });
      await run("뒤로 달리다 맞음(상체 = 맞음, 하체 = 뒷걸음)", { fps: fps, seconds: 1.2, events: [{ at: 0.05, keys: ["KeyA"] }, { at: 0.4, do: "hit" }] });
      await run("이동하며 조준을 한 바퀴 돌림(0.8초에 360도: 몸이 조준을 바로 따라가고 걸음이 두 번 바뀜)", { fps: fps, seconds: 1.4, aimPath: [[0.2, 90], [1.0, 450]], events: [{ at: 0.05, keys: ["KeyD"] }] });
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
