// ─────────────────────────────────────────────
// G-2b단계의 화면과 측정: 검사 모델의 달리기·구르기·맞음, 몸 방향, 카메라 쪽 기울기, 섞기(게임 코드가 아닙니다. 2026-11-29)
//
//   node tools/capture-g2b.mjs [꼬리표]   → docs/style/compare/g2b_*_<꼬리표>.png
//
// 게임을 멈춘 채 도구가 캐릭터의 갱신(player.js의 updatePlayer)을 정해진 프레임 길이로 직접 돌립니다(키와 마우스의 상태를 정해 놓고).
// 그래서 60fps든 144fps든 같은 장면을 프레임 단위로 다시 만들 수 있습니다. 판정과 타이밍은 게임의 것 그대로입니다.
// 찍는 것
//   g2b_run8        마우스를 화면 오른쪽에 두고 8방향으로 달리기(몸은 이동 방향, 조준은 오른쪽)
//   g2b_roll4       4방향 구르기(구르는 도중)
//   g2b_hit         서서 맞기 / 달리다 맞기 / 공격 중에 맞기 / 구르는 중에 맞기(뒤의 둘은 맞음 동작이 나오지 않아야 합니다)
//   g2b_runattack   위로 달리다 오른쪽을 조준한 채 공격: 공격 직전 / 공격한 프레임 / 다음 프레임들
//   g2b_tilt        기울기 0 / 12 / 22도 × 앞 / 옆 / 뒤
// 재는 것(콘솔)
//   몸 방향이 규칙대로 도는지, 동작의 차례, 144fps에서 한 프레임 튀는 곳(뼈와 검 끝이 한 프레임에 움직인 거리가 앞뒤 프레임보다 유난히 큰 곳),
//   공격 뒤 머무는 시간(anim.attackHold)이 있을 때와 없을 때, 달리기 재생 1.0 / 1.4 / 1.8배에서의 발 미끄러짐, 기울기 때문에 몸이 화면 위로 밀려 보이는 거리
// 모델, CONFIG.anim의 값(runRate, turnSpeed, rollBlend, hitBlend, cameraTilt, attackHold)을 고치면 다시 돌립니다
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
    const file = function (name) { return path.join(OUT_DIR, "g2b_" + name + "_" + TAG + ".png"); };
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
        const dt = 1 / script.fps;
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
            if (e.do === "attack") did.push("want");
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
          log.push({ t: Math.round(t * 1000) / 1000, clip: actor.playing(), busy: actor.busy(), did: did.join("+"), move: Math.round(move * 1000) / 1000, which: which,
            body: Math.round(f.body * 180 / Math.PI), aim: Math.round(f.aim * 180 / Math.PI), upper: Math.round(f.upper * 180 / Math.PI), twist: Math.round(f.twist * 1800 / Math.PI) / 10, weights: actor.weights() });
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
          // 공격을 시작하는 프레임에 상체를 바로 조준 쪽으로 돌리는 것(허리 비틀기가 한 프레임에 20도 넘게 바뀐 곳)은 튄 것으로 세지 않습니다:
          // 의도한 돌리기입니다(그전에는 모델 전체를 돌렸고, 그것은 "몸을 돌린 것"이라 이 측정에 들지 않았습니다). turns에 따로 셉니다
          if (log[i].move > 0.12 && log[i].move > around * 3 && (Math.abs(log[i].twist - log[i - 1].twist) >= 20 || Math.abs(log[i].aim - log[i - 1].aim) >= 5)) { turns += 1; continue; }   // 조준이 한 프레임에 5도 넘게 옮겨 간 프레임(도구가 마우스를 순간 이동시킨 곳)도 같습니다: 상체가 조준을 그대로 따라간 것입니다
          if (log[i].move > 0.12 && log[i].move > around * 3) spikes.push({ t: log[i].t, move: log[i].move, which: log[i].which, before: log[i - 1].move, after: log[i + 1].move, clip: log[i].clip, did: log[i].did, weights: log[i].weights });
        }
        return { order: order.map(function (o) { return o.t + "초 " + o.clip; }).join(" → "), spikes: spikes, maxMove: Math.max.apply(null, log.map(function (r) { return r.move; })),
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

    // ── 1) 8방향 달리기(조준은 오른쪽) ──
    const shots = [];
    console.log("\n8방향 달리기(마우스는 화면 오른쪽) | 방향 | 동작 | 몸 방향(도. 0 = 화면 아래, 90 = 오른쪽, 180 = 위) | 조준 방향");
    for (const d of DIRS) {
      await reset({ mouse: MOUSE_RIGHT });
      const r = await sim({ fps: 60, seconds: 0.55, events: [{ at: 0, keys: d[1] }] });
      console.log("  " + [d[0], r.last.clip, r.last.body, r.last.aim].join(" | "));
      shots.push({ label: d[0] + "로 달리기 · 몸 " + r.last.body + "도 / 조준 " + r.last.aim + "도", buffer: await snap() });
    }
    await sheet("run8", shots, 4, "8방향 달리기: 마우스는 화면 오른쪽(조준 90도). 몸은 달리는 방향을 봅니다");

    // ── 2) 4방향 구르기 ──
    shots.length = 0;
    console.log("\n4방향 구르기(구르기를 시작한 뒤 0.15초) | 방향 | 동작 | 몸 방향 | 조준 방향 | 동작의 차례");
    for (const d of [DIRS[0], DIRS[2], DIRS[4], DIRS[6]]) {
      await reset({ mouse: MOUSE_RIGHT });
      const r = await sim({ fps: 60, seconds: 0.35, events: [{ at: 0, keys: d[1] }, { at: 0.2, do: "roll" }] });
      console.log("  " + [d[0], r.last.clip, r.last.body, r.last.aim, r.order].join(" | "));
      shots.push({ label: d[0] + "로 구르기(0.15초) · 몸 " + r.last.body + "도", buffer: await snap() });
    }
    await reset({ mouse: MOUSE_RIGHT });
    let r = await sim({ fps: 60, seconds: 0.15, events: [{ at: 0, do: "roll" }] });
    console.log("  서서 구르기(조준 방향으로) | " + [r.last.clip, r.last.body, r.last.aim].join(" | "));
    shots.push({ label: "서서 구르기(조준 방향 = 오른쪽) · 몸 " + r.last.body + "도", buffer: await snap() });
    await reset({ mouse: MOUSE_RIGHT });
    r = await sim({ fps: 60, seconds: 0.9, events: [{ at: 0, keys: ["KeyW"] }, { at: 0.2, do: "roll" }] });
    console.log("  위로 달리다 구르고 계속 달리기: " + r.order);
    await sheet("roll4", shots, 5, "구르기: 몸은 구르는 방향을 봅니다(조준은 오른쪽 그대로)");

    // ── 3) 맞기 ──
    shots.length = 0;
    console.log("\n맞기(맞은 뒤 0.1초) | 장면 | 그때의 동작 | 동작의 차례");
    const hitCases = [
      ["서서 맞기", [{ at: 0.2, do: "hit" }], 0.3],
      ["위로 달리다 맞기", [{ at: 0, keys: ["KeyW"] }, { at: 0.3, do: "hit" }], 0.4],
      ["공격 중에 맞기(맞음 동작 없음)", [{ at: 0.2, do: "attack" }, { at: 0.3, do: "hit" }], 0.4],
      ["구르는 중에 맞기(맞음 동작 없음)", [{ at: 0, keys: ["KeyD"] }, { at: 0.2, do: "roll" }, { at: 0.47, do: "hit" }], 0.5],
    ];
    for (const c of hitCases) {
      await reset({ mouse: MOUSE_RIGHT });
      const res = await sim({ fps: 60, seconds: c[2], events: c[1] });
      console.log("  " + [c[0], res.last.clip + (res.last.busy ? "(한 번짜리)" : ""), res.order].join(" | "));
      shots.push({ label: c[0] + " · 동작 " + res.last.clip, buffer: await snap() });
    }
    await sheet("hit", shots, 4, "맞기: 맞음 동작은 서 있거나 달릴 때만(공격 중과 구르는 중에는 깜빡임과 화면 흔들림만)");
    // 맞음 동작이 도는 중에 공격·구르기: 끊고 바로 시작하는지, 맞음 동작이 끝나면 돌아오는지
    await reset({ mouse: MOUSE_RIGHT });
    r = await sim({ fps: 60, seconds: 0.8, events: [{ at: 0.1, do: "hit" }, { at: 0.2, do: "attack" }] });
    console.log("  맞음 동작 도중(0.1초 뒤)에 공격: " + r.order);
    await reset({ mouse: MOUSE_RIGHT });
    r = await sim({ fps: 60, seconds: 0.8, events: [{ at: 0.1, do: "hit" }, { at: 0.2, do: "roll" }] });
    console.log("  맞음 동작 도중(0.1초 뒤)에 구르기: " + r.order);
    await reset({ mouse: MOUSE_RIGHT });
    r = await sim({ fps: 60, seconds: 0.8, events: [{ at: 0, keys: ["KeyA"] }, { at: 0.2, do: "hit" }] });
    console.log("  왼쪽으로 달리다 맞고 계속 달리기: " + r.order + " (움직임은 막히지 않습니다)");

    // ── 4) 달리다 공격: 바로 조준 방향으로 도는지 ──
    shots.length = 0;
    await reset({ mouse: MOUSE_RIGHT });
    r = await sim({ fps: 60, seconds: 0.3, events: [{ at: 0, keys: ["KeyW"] }] });
    console.log("\n위로 달리다 공격(조준은 오른쪽) | 공격 직전: 몸 " + r.last.body + "도 / 조준 " + r.last.aim + "도");
    shots.push({ label: "공격 직전(위로 달리는 중) · 몸 " + r.last.body + "도", buffer: await snap() });
    r = await sim({ fps: 60, seconds: 1 / 60, events: [{ at: 0, do: "attack" }] });
    console.log("  공격한 프레임: 동작 " + r.last.clip + " · 다리 " + r.last.body + "도 / 상체 " + r.last.upper + "도 / 조준 " + r.last.aim + "도 · 무게 " + JSON.stringify(r.last.weights));
    shots.push({ label: "공격한 프레임 · 다리 " + r.last.body + "도 / 상체 " + r.last.upper + "도(섞기 시작: 자세는 아직 달리기)", buffer: await snap() });
    for (const n of [1, 2, 4]) {
      r = await sim({ fps: 60, seconds: (n === 4 ? 2 : 1) / 60, events: [] });
      shots.push({ label: "공격 뒤 " + n + "프레임(" + (n / 60).toFixed(3) + "초) · 다리 " + r.last.body + "도 / 상체 " + r.last.upper + "도 · " + r.last.clip, buffer: await snap() });
    }
    r = await sim({ fps: 60, seconds: 0.6, events: [] });
    console.log("  공격이 끝난 뒤(계속 위로 달림): 동작 " + r.last.clip + " · 몸 " + r.last.body + "도");
    shots.push({ label: "공격이 끝난 뒤(다시 위로) · 몸 " + r.last.body + "도 · " + r.last.clip, buffer: await snap() });
    await sheet("runattack", shots, 6, "위로 달리다 오른쪽으로 공격: 다리는 달리던 방향(위) 그대로, 상체만 허리에서 조준 방향(오른쪽)으로 돕니다");

    // ── 5) 기울기 0 / 12 / 22도 × 앞 / 옆 / 뒤 ──
    shots.length = 0;
    const FACES = [["앞(화면 아래를 봄)", [0, -0.8]], ["옆(오른쪽을 봄)", [0.75, 0]], ["뒤(화면 위를 봄)", [0, 0.8]]];
    console.log("\n기울기(서 있는 자세. 기울기 0도일 때와 견준 값. 칸 = 바닥의 한 칸이 화면에서 차지하는 세로 길이) | 기울기 | 보는 쪽 | 몸(화면에 비친 모습)의 세로 가운데가 화면 위로 밀린 거리(칸) | 머리 꼭대기가 밀린 거리(칸)");
    for (const tilt of [0, 12, 22]) {
      for (const face of FACES) {
        await page.evaluate(async function (tilt) { const { CONFIG } = await import("/src/config.js"); CONFIG.anim.cameraTilt = tilt; }, tilt);
        await reset({ mouse: face[1] });
        // 화면에서의 밀림: 몸의 꼭짓점을 화면에 비춰 세로 가운데와 가장 높은 곳을 찾고, 기울기 0일 때와의 차이를 "바닥의 한 칸이 화면에서 차지하는 세로 길이"로 나눕니다
        const m = await page.evaluate(async function () {
          const scene = await import("/src/scene.js");
          const { player, playerActor } = await import("/src/player.js");
          const actor = playerActor();
          player.updateMatrixWorld(true);
          const V3 = player.position.constructor;
          const v = new V3();
          const body = actor.meshes.find(function (mesh) { return mesh.isSkinnedMesh; });
          let top = 9, bottom = -9, topWorld = null;
          for (let i = 0; i < body.geometry.attributes.position.count; i++) {
            body.getVertexPosition(i, v);
            v.applyMatrix4(body.matrixWorld);
            const w = v.clone();
            v.project(scene.camera);
            if (v.y > bottom) { bottom = v.y; topWorld = w; }   // 화면의 위쪽이 +y
            if (v.y < top) top = v.y;
          }
          const sy = function (x, y, z) { return new V3(x, y, z).project(scene.camera).y; };
          const p = player.position;
          const tile = Math.abs(sy(p.x, 0, p.z - 0.5) - sy(p.x, 0, p.z + 0.5));   // 바닥의 한 칸(앞뒤)이 화면에서 차지하는 세로 길이
          return { center: (top + bottom) / 2, high: bottom, tile: tile, origin: sy(p.x, 0, p.z), topWorld: [topWorld.x - p.x, topWorld.y, topWorld.z - p.z].map(function (n) { return Math.round(n * 100) / 100; }) };
        });
        if (tilt === 0) FACES[FACES.indexOf(face)].base = m;
        const base = face.base;
        const r2 = function (n) { return Math.round(n * 100) / 100; };
        // 카메라가 캐릭터를 따라 움직이는 중일 수 있으므로 같은 프레임의 캐릭터 자리(판정 원의 가운데)를 기준으로 잽니다
        const rel = function (x) { return ((x.center - x.origin) / x.tile); };
        const relHigh = function (x) { return ((x.high - x.origin) / x.tile); };
        console.log("  " + [tilt + "도", face[0], r2(rel(m) - rel(base)), r2(relHigh(m) - relHigh(base))].join(" | "));
        shots.push({ label: "기울기 " + tilt + "도 · " + face[0], buffer: await snap() });
      }
    }
    await page.evaluate(async function () { const { CONFIG } = await import("/src/config.js"); CONFIG.anim.cameraTilt = window.__tiltKeep === undefined ? 12 : window.__tiltKeep; });
    await sheet("tilt", shots, 3, "모델 기울기: 위에서부터 0 / 12 / 22도. 왼쪽부터 앞 / 옆 / 뒤. 어느 쪽을 보든 화면에서 같은 방향(위)으로 기웁니다");

    // ── 6) 144fps에서 한 프레임 튀는 곳 ──
    const pops = async function (label, script, hold, rate) {
      await reset({ mouse: MOUSE_RIGHT });
      const res = await page.evaluate(async function (args) {
        const { CONFIG } = await import("/src/config.js");
        const keep = CONFIG.anim.attackHold, keepRate = CONFIG.anim.runRate;
        if (args.hold !== null) CONFIG.anim.attackHold = args.hold;
        if (args.rate !== null) CONFIG.anim.runRate = args.rate;
        const out = window.__sim(args.script);
        CONFIG.anim.attackHold = keep;
        CONFIG.anim.runRate = keepRate;
        return out;
      }, { script: script, hold: hold === undefined || hold === null ? null : hold, rate: rate === undefined ? null : rate });
      console.log("  " + label + ": 가장 큰 한 프레임 이동 " + res.maxMove + "칸 · 튄 곳 " + res.spikes.length + "곳" + (res.spikes.length ? "" : "(없음)"));
      console.log("      동작: " + res.order);
      for (const s of res.spikes) console.log("      튄 곳 " + s.t + "초: " + s.which + " " + s.move + "칸(앞 " + s.before + ", 뒤 " + s.after + ") · " + s.clip + " · " + s.did + " · 무게 " + JSON.stringify(s.weights));
      return res;
    };
    console.log("\n144fps에서 한 프레임 튀는 곳(자세만. 몸을 돌린 것은 뺍니다. 튄 곳 = 그 프레임의 이동이 앞뒤 프레임의 3배를 넘고 0.12칸을 넘는 곳)");
    const HOLD4 = [{ at: 0.1, do: "hold" }, { at: 1.4, do: "release" }];
    await pops("연타(마우스를 누르고 있음. 공격 간격 0.38초) · 머물기 0.05초(지금 값)", { fps: 144, seconds: 2.0, events: HOLD4 });
    await pops("연타 · 머물기 없음(견줄 값)", { fps: 144, seconds: 2.0, events: HOLD4 }, 0);
    await pops("60fps 연타 · 머물기 없음", { fps: 60, seconds: 2.0, events: HOLD4 }, 0);
    await pops("달리기 → 공격 → 달리기 → 구르기 → 달리기 → 멈춤", { fps: 144, seconds: 2.4, events: [{ at: 0.05, keys: ["KeyW"] }, { at: 0.5, do: "attack" }, { at: 1.2, do: "roll" }, { at: 1.9, keys: [] }] });
    await pops("달리면서 연타(위로 달리며 오른쪽으로)", { fps: 144, seconds: 2.0, events: [{ at: 0.05, keys: ["KeyW"] }, { at: 0.3, do: "hold" }, { at: 1.5, do: "release" }] });
    await pops("공격 → 바로 구르기(공격 0.1초 뒤) → 구르기가 끝나자마자 공격", { fps: 144, seconds: 1.6, events: [{ at: 0.1, do: "attack" }, { at: 0.2, do: "roll" }, { at: 0.51, do: "attack" }] });
    await pops("서기 ↔ 달리기를 짧게 되풀이(0.05초마다 눌렀다 뗌: 섞는 도중에 끼어들기)", { fps: 144, seconds: 1.0, events: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(function (i) { return { at: 0.1 + i * 0.05, keys: i % 2 === 0 ? ["KeyD"] : [] }; }) });
    const TOGGLE = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(function (i) { return { at: 0.1 + i * 0.05, keys: i % 2 === 0 ? ["KeyD"] : [] }; });
    await pops("서기 ↔ 달리기를 짧게 되풀이 · 달리기 재생 1.4배(견줄 값)", { fps: 144, seconds: 1.0, events: TOGGLE }, null, 1.4);
    await pops("서기 ↔ 달리기를 짧게 되풀이 · 달리기 재생 1.8배(견줄 값)", { fps: 144, seconds: 1.0, events: TOGGLE }, null, 1.8);
    await pops("서기 ↔ 달리기를 짧게 되풀이 · 60fps", { fps: 60, seconds: 1.0, events: TOGGLE });
    await pops("달리다 맞고 → 맞음 도중에 공격 → 구르기", { fps: 144, seconds: 1.6, events: [{ at: 0.05, keys: ["KeyA"] }, { at: 0.3, do: "hit" }, { at: 0.4, do: "attack" }, { at: 0.9, do: "roll" }] });
    await pops("서서 공격을 끝내고 서기로(머물기 0.05초)", { fps: 144, seconds: 1.0, events: [{ at: 0.1, do: "attack" }] });

    // ── 7) 달리기의 발 미끄러짐: 재생 1.0 / 1.4 / 1.8배 ──
    console.log("\n달리기의 발 미끄러짐(걷기 초당 8칸) | 재생 | 한 걸음의 주기(초) | 닿아 있는 발이 몸의 뒤로 가는 빠르기 = 동작의 보폭이 맞는 속도(칸/초) | 발이 바닥 위를 미끄러지는 빠르기(칸/초) | 걷는 속도에 대한 비율");
    for (const rate of [1.0, 1.4, 1.8]) {
      await page.evaluate(async function (rate) { const { CONFIG } = await import("/src/config.js"); CONFIG.anim.runRate = rate; CONFIG.anim.cameraTilt = 0; }, rate);
      await reset({ mouse: MOUSE_RIGHT });
      const slide = await page.evaluate(async function () {
        const { CONFIG } = await import("/src/config.js");
        const { keys } = await import("/src/input.js");
        const P = await import("/src/player.js");
        const V3 = P.player.position.constructor;
        keys.KeyD = true;
        const fps = 240, dt = 1 / fps;
        for (let i = 0; i < 60; i++) P.updatePlayer(dt);   // 달리기 동작으로 다 넘어간 뒤부터 잽니다
        const feet = [];
        const actor = P.playerActor();
        actor.root.traverse(function (o) { if (o.isBone && (o.name === "mixamorigLeftFoot" || o.name === "mixamorigRightFoot")) feet.push(o); });
        const M4 = P.player.matrixWorld.constructor;
        const scale = CONFIG.models.catSwordsman.scale;
        const steps = Math.round(fps * 0.4 / CONFIG.anim.runRate * 3);   // 세 걸음 주기
        const rows = [];
        for (let i = 0; i < steps; i++) {
          P.updatePlayer(dt);
          P.player.updateMatrixWorld(true);
          // 몸(모델) 기준의 발의 자리(앞 = +z. 칸으로 바꿈): 벽에 막히거나 방향이 달라도 같은 값입니다
          const inv = new M4().copy(actor.root.matrixWorld).invert();
          rows.push(feet.map(function (f) { const p = new V3().setFromMatrixPosition(f.matrixWorld).applyMatrix4(inv); return { y: p.y * scale, z: p.z * scale }; }));
        }
        keys.KeyD = false;
        // 발이 바닥에 닿아 있는 동안(가장 낮은 높이에서 0.05칸 안) 발이 몸의 뒤쪽으로 가는 빠르기 = 이 동작이 "걷는다고 보이는" 빠르기
        let planted = 0, back = 0;
        feet.forEach(function (f, k) {
          let low = 9;
          for (const row of rows) low = Math.min(low, row[k].y);
          for (let i = 1; i < rows.length; i++) {
            if (rows[i][k].y < low + 0.05 && rows[i - 1][k].y < low + 0.05) {
              planted += dt;
              back += rows[i - 1][k].z - rows[i][k].z;
            }
          }
        });
        const stride = planted > 0 ? back / planted : 0;
        return { period: 0.4 / CONFIG.anim.runRate, plantedShare: planted / (steps * dt * feet.length), stride: stride, speed: CONFIG.player.speed - stride, walk: CONFIG.player.speed };
      });
      const r2 = function (n) { return Math.round(n * 100) / 100; };
      console.log("  " + [rate + "배", r2(slide.period), r2(slide.stride), r2(slide.speed) + " (발이 닿아 있는 시간은 한 걸음의 " + Math.round(slide.plantedShare * 100) + "%)", Math.round(slide.speed / slide.walk * 100) + "%"].join(" | "));
    }

    console.log("\n페이지 오류 " + errors.length + "건");
    for (const error of errors) console.log("  " + error);
  } finally {
    await browser.close();
    await server.close();
  }
}

main();
