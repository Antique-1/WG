// ─────────────────────────────────────────────
// G-2c단계의 화면과 측정: 이동하며 공격할 때 상체와 하체를 따로 틀기, 기울이기를 "밀기"로(게임 코드가 아닙니다. 2026-11-29)
//
//   node tools/capture-g2c.mjs [꼬리표]   → docs/style/compare/g2c_*_<꼬리표>.png
//
// tools/capture-g2b.mjs와 같은 방법입니다: 게임을 멈춘 채 캐릭터의 갱신(updatePlayer)을 정해진 프레임 길이로 직접 돌립니다.
// 찍는 것
//   g2c_attack     서서 공격(온몸) / 앞·옆·뒤로 이동하며 1타와 2타(상체 = 공격, 하체 = 달리기. 조준은 화면 오른쪽)
//   g2c_startstop  공격 도중에 이동을 시작할 때와 멈출 때
//   g2c_hit        달리다 맞기(상체 = 맞음, 하체 = 달리기)와 서서 맞기
//   g2c_tilt       기울기 0 / 12 / 22도에서 카메라 쪽과 반대쪽을 벨 때(미는 방식: 검이 바닥 밑으로 내려가지 않는지)
// 재는 것(콘솔)
//   하체의 동작의 차례, 달리기의 박자가 튀는 곳, 상체에 서기가 끼어드는 프레임, 144fps에서 한 프레임 튀는 곳,
//   검이 가장 낮을 때의 높이(서서 공격 / 이동하며 공격. 베는 구간과 끝자세), 기울기마다의 검의 높이
// 모델, CONFIG.models의 split, CONFIG.anim의 값을 고치면 다시 돌립니다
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
    const file = function (name) { return path.join(OUT_DIR, "g2c_" + name + "_" + TAG + ".png"); };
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

    // ── 1) 서서 공격과 이동하며 공격(조준은 화면 오른쪽) ──
    const shots = [];
    const MOVES = [["서서", []], ["앞으로(조준 쪽 = 오른쪽) 이동하며", ["KeyD"]], ["옆으로(위) 이동하며", ["KeyW"]], ["뒤로(왼쪽) 이동하며", ["KeyA"]]];
    console.log("\n서서 공격과 이동하며 공격(공격한 뒤 0.067초 = 2프레임) | 장면 | 상체의 동작 | 하체의 동작 | 몸의 방향 / 조준(도. 90 = 화면 오른쪽) | 걸음 | 검 끝의 방향(조준 기준) | 무게");
    for (const hit of [1, 2]) {
      for (const m of MOVES) {
        await reset({ mouse: MOUSE_RIGHT });
        const events = [{ at: 0, keys: m[1] }, { at: 0.3, do: "attack" }];
        if (hit === 2) events.push({ at: 0.69, do: "attack" });
        const r = await sim({ fps: 60, seconds: (hit === 2 ? 0.69 : 0.3) + 0.0834, events: events });
        console.log("  " + [m[0] + " " + hit + "타", r.last.clip, r.last.legs, r.last.body + " / " + r.last.aim, r.last.legs === "run" ? (r.last.back ? "뒷걸음" : "앞걸음") : "-", r.last.tipAim + "도", JSON.stringify(r.last.weights)].join(" | "));
        shots.push({ label: m[0] + " " + hit + "타 · 상체 " + r.last.clip + " / 하체 " + r.last.legs + (r.last.legs === "run" ? (r.last.back ? "(뒷걸음)" : "(앞걸음)") : ""), buffer: await snap() });
      }
    }
    await sheet("attack", shots, 4, "서서 공격(온몸)과 이동하며 공격(상체 = 공격, 하체 = 달리기. 몸은 늘 조준 방향이고 뒤로 이동하면 하체의 달리기가 거꾸로 돕니다). 조준은 화면 오른쪽. 위 = 1타, 아래 = 2타");

    // ── 2) 공격 도중에 이동을 시작할 때와 멈출 때 ──
    shots.length = 0;
    console.log("\n공격 도중에 이동을 시작 / 멈춤(하체만 0.08초 동안 섞습니다)");
    await reset({ mouse: MOUSE_RIGHT });
    let r = await sim({ fps: 60, seconds: 0.2 + 0.1 + 0.05, events: [{ at: 0.2, do: "attack" }, { at: 0.3, keys: ["KeyW"] }] });
    console.log("  서서 공격 → 0.1초 뒤 위로 이동 시작 → 0.05초 뒤: 상체 " + r.last.clip + " / 하체 " + r.last.legs + " · 무게 " + JSON.stringify(r.last.weights));
    shots.push({ label: "서서 공격 중에 이동 시작(0.05초 뒤) · 하체 " + r.last.legs, buffer: await snap() });
    r = await sim({ fps: 60, seconds: 0.15, events: [] });
    console.log("    0.2초 뒤: 상체 " + r.last.clip + " / 하체 " + r.last.legs + " · 무게 " + JSON.stringify(r.last.weights));
    shots.push({ label: "0.2초 뒤 · 상체 " + r.last.clip + " / 하체 " + r.last.legs, buffer: await snap() });
    await reset({ mouse: MOUSE_RIGHT });
    r = await sim({ fps: 60, seconds: 0.3 + 0.1 + 0.05, events: [{ at: 0, keys: ["KeyW"] }, { at: 0.3, do: "attack" }, { at: 0.4, keys: [] }] });
    console.log("  위로 이동하며 공격 → 0.1초 뒤 멈춤 → 0.05초 뒤: 상체 " + r.last.clip + " / 하체 " + r.last.legs + " · 무게 " + JSON.stringify(r.last.weights));
    shots.push({ label: "이동하며 공격 중에 멈춤(0.05초 뒤) · 하체 " + r.last.legs, buffer: await snap() });
    r = await sim({ fps: 60, seconds: 0.15, events: [] });
    console.log("    0.2초 뒤: 상체 " + r.last.clip + " / 하체 " + r.last.legs + " · 무게 " + JSON.stringify(r.last.weights));
    shots.push({ label: "0.2초 뒤 · 상체 " + r.last.clip + " / 하체 " + r.last.legs, buffer: await snap() });
    await sheet("startstop", shots, 4, "공격 도중에 이동을 시작할 때와 멈출 때: 하체만 섞이고 상체의 공격은 이어집니다");
    // 상체의 공격 동작이 끊기거나 처음으로 돌아가지 않는지: 이동을 시작·멈춰도 공격 동작의 시각이 이어지는지
    await reset({ mouse: MOUSE_RIGHT });
    const cont = await page.evaluate(async function () {
      const P = await import("/src/player.js");
      const out = window.__sim({ fps: 120, seconds: 0.2 + 0.36, keepLog: true, events: [{ at: 0.2, do: "attack" }, { at: 0.28, keys: ["KeyW"] }, { at: 0.38, keys: [] }, { at: 0.46, keys: ["KeyD"] }] });
      return { order: out.order, legs: out.legsOrder, upperAt: Math.round(P.playerActor().timeOf("upper", "attack") * 1000) / 1000, spikes: out.spikes.length, idleLeak: out.idleLeak };
    });
    console.log("  공격 중에 이동 시작 → 멈춤 → 다시 이동: 상체 " + cont.order + " · 하체 " + cont.legs + " · 튄 곳 " + cont.spikes + "곳 · 상체에 서기가 끼어든 프레임 " + cont.idleLeak);

    // ── 3) 달리다 맞기 ──
    shots.length = 0;
    console.log("\n맞기(맞은 뒤 0.1초) | 장면 | 상체 | 하체");
    for (const c of [["서서 맞기", []], ["위로 달리다 맞기", ["KeyW"]], ["조준 쪽으로 달리다 맞기", ["KeyD"]]]) {
      await reset({ mouse: MOUSE_RIGHT });
      r = await sim({ fps: 60, seconds: 0.4, events: [{ at: 0, keys: c[1] }, { at: 0.3, do: "hit" }] });
      console.log("  " + [c[0], r.last.clip, r.last.legs, JSON.stringify(r.last.weights)].join(" | "));
      shots.push({ label: c[0] + " · 상체 " + r.last.clip + " / 하체 " + r.last.legs, buffer: await snap() });
    }
    await sheet("hit", shots, 3, "맞기: 달리다 맞으면 상체만 맞음 동작, 하체는 달리기를 잇습니다");

    // ── 4) 검이 가장 낮을 때의 높이: 서서 공격과 이동하며 공격 ──
    console.log("\n검의 가장 낮은 높이(칸. 바닥 = 0. 120fps로 훑음) | 장면 | 동작 | 베는 구간(0 ~ 0.1초)의 가장 낮은 높이 | 그 뒤(마무리 ~ 끝자세)의 가장 낮은 높이 | 끝자세의 높이");
    for (const m of [["서서", []], ["앞으로 이동하며", ["KeyD"]], ["옆으로 이동하며", ["KeyW"]], ["뒤로 이동하며", ["KeyA"]]]) {
      for (const hit of [1, 2]) {
        await reset({ mouse: MOUSE_RIGHT });
        const low = await page.evaluate(async function (args) {
          const events = [{ at: 0, keys: args.keys }, { at: 0.3, do: "attack" }];
          let from = 0.3;
          if (args.hit === 2) { events.push({ at: 0.69, do: "attack" }); from = 0.69; }
          const out = window.__sim({ fps: 120, seconds: from + 0.41, keepLog: true, events: events });
          const want = args.hit === 2 ? "attack2" : "attack";
          const rows = out.log.filter(function (row) { return row.busy === want; });
          const start = rows[0].t;
          const cut = Math.min.apply(null, rows.filter(function (row) { return row.t - start <= 0.1; }).map(function (row) { return row.swordLow; }));
          const rest = Math.min.apply(null, rows.filter(function (row) { return row.t - start > 0.1; }).map(function (row) { return row.swordLow; }));
          const end = rows.filter(function (row) { return row.t - start >= 0.36; })[0];
          return { cut: cut, rest: rest, end: end ? end.swordLow : null, legs: rows[Math.floor(rows.length / 2)].legs };
        }, { keys: m[1], hit: hit });
        console.log("  " + [m[0], hit + "타(하체 " + low.legs + ")", low.cut, low.rest, low.end].join(" | "));
      }
    }

    // ── 5) 기울기 0 / 12 / 22도: 카메라 쪽과 반대쪽을 벨 때 ──
    shots.length = 0;
    console.log("\n기울기(미는 방식)에서 검의 높이: 서서 1타를 끝까지(120fps) | 기울기 | 베는 쪽 | 검의 가장 낮은 높이(칸) | 머리 꼭대기의 높이(칸) | 머리 꼭대기가 화면 위쪽으로 밀린 거리(칸)");
    const FACES2 = [["카메라 쪽(화면 아래)", [0, -0.8]], ["반대쪽(화면 위)", [0, 0.8]]];
    for (const tilt of [0, 12, 22]) {
      for (const face of FACES2) {
        await page.evaluate(async function (tilt) { const { CONFIG } = await import("/src/config.js"); CONFIG.anim.cameraTilt = tilt; }, tilt);
        await reset({ mouse: face[1] });
        const m = await page.evaluate(async function () {
          const P = await import("/src/player.js");
          const V3 = P.player.position.constructor;
          // 서 있는 자세에서 머리 꼭대기(가장 높은 꼭짓점)
          P.player.updateMatrixWorld(true);
          const body = P.playerActor().meshes.find(function (mesh) { return mesh.isSkinnedMesh; });
          const v = new V3();
          let top = null;
          for (let i = 0; i < body.geometry.attributes.position.count; i++) {
            body.getVertexPosition(i, v);
            v.applyMatrix4(body.matrixWorld);
            if (!top || v.y > top.y) top = v.clone();
          }
          const out = window.__sim({ fps: 120, seconds: 0.1 + 0.4, keepLog: true, events: [{ at: 0.1, do: "attack" }] });
          const rows = out.log.filter(function (row) { return row.busy === "attack"; });
          return { low: Math.min.apply(null, rows.map(function (row) { return row.swordLow; })), topY: Math.round(top.y * 100) / 100, topZ: Math.round((top.z - P.player.position.z) * 100) / 100 };
        });
        if (tilt === 0) face.base = m;
        console.log("  " + [tilt + "도", face[0], m.low, m.topY, Math.round((face.base.topZ - m.topZ) * 100) / 100].join(" | "));
        // 화면: 베는 도중(공격한 뒤 0.05초)
        await reset({ mouse: face[1] });
        await sim({ fps: 60, seconds: 0.1 + 0.05, events: [{ at: 0.1, do: "attack" }] });
        shots.push({ label: "기울기 " + tilt + "도 · " + face[0] + "을 벰 · 검의 가장 낮은 높이 " + m.low + "칸", buffer: await snap() });
      }
    }
    await page.evaluate(async function () { const { CONFIG } = await import("/src/config.js"); CONFIG.anim.cameraTilt = 12; });
    await sheet("tilt", shots, 2, "모델 기울기(미는 방식): 위에서부터 0 / 12 / 22도. 왼쪽 = 카메라 쪽을 벨 때, 오른쪽 = 반대쪽을 벨 때");

    // ── 6) 144fps: 이동하며 연타 ──
    const run144 = async function (label, script) {
      await reset({ mouse: MOUSE_RIGHT });
      const res = await sim(script);
      console.log("  " + label + ": 튄 곳 " + res.spikes.length + "곳 · 달리기의 박자가 튄 곳 " + res.runJumps.length + "곳 · 공격 동작 사이에 상체에 서기가 끼어든 프레임 " + res.idleLeak + " · 가장 큰 한 프레임 이동 " + res.maxMove + "칸");
      console.log("      상체: " + res.order);
      console.log("      하체: " + res.legsOrder);
      for (const s of res.spikes) console.log("      튄 곳 " + s.t + "초: " + s.which + " " + s.move + "칸(앞 " + s.before + ", 뒤 " + s.after + ") · " + s.clip + " · 무게 " + JSON.stringify(s.weights));
      for (const j of res.runJumps) console.log("      달리기의 박자 " + j.t + "초: " + j.from + " → " + j.to);
    };
    console.log("\n144fps(튄 곳 = 뼈와 검 끝의 한 프레임 이동이 앞뒤 프레임의 3배를 넘고 0.12칸을 넘는 곳)");
    await run144("위로 이동하며 연타(마우스를 누르고 있음. 조준은 오른쪽)", { fps: 144, seconds: 2.4, events: [{ at: 0.05, keys: ["KeyW"] }, { at: 0.3, do: "hold" }, { at: 1.9, do: "release" }] });
    await run144("뒤로 이동하며 연타", { fps: 144, seconds: 2.4, events: [{ at: 0.05, keys: ["KeyA"] }, { at: 0.3, do: "hold" }, { at: 1.9, do: "release" }] });
    await run144("옆으로(위) 이동하며 연타하다 뒤로(왼쪽)로 방향을 바꿈(하체의 달리기가 도는 자리에서 거꾸로)", { fps: 144, seconds: 2.4, events: [{ at: 0.05, keys: ["KeyW"] }, { at: 0.3, do: "hold" }, { at: 1.0, keys: ["KeyA"] }, { at: 1.9, do: "release" }] });
    await run144("연타하면서 이동을 0.15초마다 시작·멈춤", { fps: 144, seconds: 2.2, events: [{ at: 0.1, do: "hold" }, { at: 1.8, do: "release" }].concat([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (i) { return { at: 0.2 + i * 0.15, keys: i % 2 === 0 ? ["KeyW"] : [] }; })) });
    await run144("이동하며 공격 → 구르기 → 이동하며 공격 → 맞음", { fps: 144, seconds: 2.0, events: [{ at: 0.05, keys: ["KeyD"] }, { at: 0.3, do: "attack" }, { at: 0.45, do: "roll" }, { at: 0.8, do: "attack" }, { at: 1.3, do: "hit" }] });
    await run144("60fps · 위로 이동하며 연타", { fps: 60, seconds: 2.4, events: [{ at: 0.05, keys: ["KeyW"] }, { at: 0.3, do: "hold" }, { at: 1.9, do: "release" }] });
    await run144("서서 연타(온몸. 견줄 값)", { fps: 144, seconds: 2.0, events: [{ at: 0.1, do: "hold" }, { at: 1.4, do: "release" }] });

    console.log("\n페이지 오류 " + errors.length + "건");
    for (const error of errors) console.log("  " + error);
  } finally {
    await browser.close();
    await server.close();
  }
}

main();
