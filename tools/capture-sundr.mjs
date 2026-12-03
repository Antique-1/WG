// ─────────────────────────────────────────────
// G-5 이어서: 그림자를 화면 오른쪽 아래로 — 두 방식의 비교 화면과 측정(게임 코드가 아닙니다. 2026-12-04)
//
//   node tools/capture-sundr.mjs [꼬리표]   → docs/style/compare/sun_dr_<꼬리표>.png, sun_dr_windup_<꼬리표>.png, sun_dr_check_<꼬리표>.png
//
// sun_dr         해 방향 "오른쪽 아래"(화면에서 45도) × 그림자 방식 둘(해를 통째로 / 바닥 그림자만) × 그림자 길이 넷 = 8칸 + 지금 모습 1칸.
//                초록 구간의 같은 방, 같은 자리에 플레이어 · 몹 네 종류 · 황금 상자(모형) · 화로 기둥. 가로 타일 8칸으로 당긴 화면
// sun_dr_windup  같은 장면에서 몹 넷이 공격을 예고하는 중: 지금 / 해를 통째로 / 바닥 그림자만(그림자 길이 1.0배)
// sun_dr_check   게임의 확대로: 화면 가장자리의 몹(그림자의 범위), 보스 방, 정비소, 시작 로비 — "오른쪽 아래"의 두 방식
// 재는 것(터미널)
//   칸마다  그림자가 화면에서 놓인 각도(캐릭터의 발 → 머리의 그림자. 0 = 오른쪽, 90 = 아래), 캐릭터와 근접 몹의 그림자가 몸에 가려지는 비율
//   몸마다  보이는 면 가운데 먹으로 어두워진 비율(먹 그림자를 껐을 때보다 휘도가 25% 넘게 낮은 픽셀), 몸의 휘도와 그 뒤의 바닥의 휘도(대비)
//   예고    예고를 켰을 때 달라진 픽셀의 수와 그 픽셀의 휘도(켜기 전 → 뒤)
//   범위    해 방향 넷 × 길이 둘에서 그림자가 그려지는 범위(빛의 방향에서 본 네모)와 그림의 크기, 화면 안의 몹 가운데 그림자가 없는 것이 있는지
//   성능    방식마다 그리기 호출 · 삼각형 · 한 프레임을 그리는 시간
// **CONFIG.sun이나 scene.js의 해·그림자 범위를 고치면 다시 돌립니다**(지금 판은 v1). 그전의 비교(방향 셋 × 길이 넷)는 tools/capture-sun.mjs
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const TAG = process.argv[2] || "v1";
const PORT = 5192;
const SEED = 20261122;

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
    const file = function (name) { return path.join(OUT_DIR, "sun_dr" + (name ? "_" + name : "") + "_" + TAG + ".png"); };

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

    const setup = await page.evaluate(async function (args) {
      const { CONFIG } = await import("/src/config.js");
      const { game, enemies, room } = await import("/src/state.js");
      const { startRun, startBoss } = await import("/src/run.js");
      const { clearEnemies, spawnMob, poseSignal } = await import("/src/enemy.js");
      const { player, playerActor, playerBodyParts, updatePlayer } = await import("/src/player.js");
      const { mouse, keys } = await import("/src/input.js");
      const { setDoorKinds, collide, buildRoom, repaintRoom } = await import("/src/room.js");
      const { openLobby, unsealMainGate } = await import("/src/lobby.js");
      const { clearErosion } = await import("/src/erosion.js");
      const { makeChestDummy } = await import("/src/chest.js");
      const sceneModule = await import("/src/scene.js");
      const { renderFrame } = await import("/src/postfx.js");
      const { updateRim } = await import("/src/rim.js");
      const { updateInk } = await import("/src/ink.js");
      const { debugPetsOff } = await import("/src/pet.js");
      const { pillarKit } = await import("/src/envlook.js");
      const { perfStats, perfFrameStart, perfFrameEnd } = await import("/src/perf.js");
      const V3 = player.position.constructor;
      const scene = sceneModule.scene;
      const renderer = sceneModule.renderer;
      const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
      const T = window.__dr = { props: [], mobs: {}, edge: [] };
      CONFIG.rooms.eliteRelicChance = 0;
      debugPetsOff(true);
      for (let i = 0; i < 100 && !pillarKit(); i++) await wait(50);
      const now = { angle: CONFIG.sun.angle, shadow: CONFIG.sun.shadow, mode: CONFIG.sun.mode };

      T.face = function (nx, ny) {
        for (const code in keys) keys[code] = false;
        mouse.ndc.set(nx, ny);
        for (let i = 0; i < 30; i++) updatePlayer(1 / 60);
        mouse.ndc.set(0, 0);
      };
      // 해의 설정(적지 않으면 지금 값)
      T.sun = function (angle, shadow, mode) {
        CONFIG.sun.angle = angle === null || angle === undefined ? now.angle : angle;
        CONFIG.sun.shadow = shadow === null || shadow === undefined ? now.shadow : shadow;
        CONFIG.sun.mode = mode || now.mode;
        sceneModule.followTarget(player.position, 0, 0, mouse.ndc);   // 해를 바로 옮깁니다(게임에서는 다음 프레임에 옮겨집니다)
        return sceneModule.sunInfo();
      };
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
      T.screenAt = function (x, y, z) {
        const v = new V3(x, y, z).project(sceneModule.camera);
        return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
      };

      // 탑의 방(초록 구간. 가로 17타일, 기둥 셋 이상인 첫 방). 기둥 하나의 옆에 캐릭터, 몹 네 종류, 황금 상자(모형)를 놓습니다
      T.tower = async function () {
        window.__reseed(args.seed);
        startRun("sword");
        clearEnemies();
        game.paused = true;
        await wait(1700);
        game.buffs.invuln = 0; game.invuln = 0; game.time = 9999;
        const t = CONFIG.env.tileSize;
        let seed = 0;
        for (seed = 1; seed < 400; seed++) {
          buildRoom({ kind: "normal", seed: seed });
          if (Math.round(room.halfW * 2 / t) === 17 && room.pillars.length >= 3) break;
        }
        setDoorKinds(["elite", "normal"]);
        CONFIG.env.biome = "green";
        repaintRoom();
        const pillar = room.pillars.slice().sort(function (a, b) { return Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z); })[0];
        const side = pillar.x > 0 ? -1 : 1;   // 방 가운데 쪽
        T.pillar = pillar;
        T.side = side;
        T.home = { x: pillar.x + side * 2.6, z: pillar.z + 0.4 };
        player.position.set(T.home.x, 0, T.home.z);
        T.face(0, -0.6);
        const put = function (dx, dz) { const v = new V3(pillar.x + side * dx, 0, pillar.z + dz); collide(v, 0.6); return v; };
        const look = function (e) { e.group.rotation.y = Math.atan2(player.position.x - e.group.position.x, player.position.z - e.group.position.z); poseSignal(e, "none", 0); };
        T.mobs.melee = spawnMob("melee", put(5.3, -1.8));
        T.mobs.lunger = spawnMob("lunger", put(5.6, 1.9));
        T.mobs.shooter = spawnMob("shooter", put(0.4, 3.1));
        T.mobs.eroder = spawnMob("eroder", put(-2.6, 1.4));
        for (const k in T.mobs) look(T.mobs[k]);
        const chest = makeChestDummy();
        const at = put(2.9, -3.2);
        chest.object.position.set(at.x, 0, at.z);
        scene.add(chest.object);
        T.props.push(chest.object);
        return { seed: seed, halfW: room.halfW, halfH: room.halfH, pillars: room.pillars.length, pillar: { x: pillar.x, z: pillar.z, size: pillar.size }, side: side, home: T.home };
      };
      T.signal = function (name) { for (const k in T.mobs) poseSignal(T.mobs[k], name, name === "none" ? 0 : 1); };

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
      const median = function (values) { if (values.length === 0) return 0; values.sort(function (a, b) { return a - b; }); return values[Math.floor(values.length / 2)]; };
      const r3 = function (v) { return Math.round(v * 1000) / 1000; };
      const ghost = function (mats, on) { for (const m of mats) { m.colorWrite = !on; m.depthWrite = !on; } };
      const extras = function (holder, mats, hide) {
        holder.traverse(function (child) {
          if (!child.isMesh && !child.isSprite) return;
          if (mats.indexOf(child.material) >= 0) return;
          if (hide) { child.userData.sunKeep = child.visible; child.visible = false; }
          else if (child.userData.sunKeep !== undefined) { child.visible = child.userData.sunKeep; delete child.userData.sunKeep; }
        });
      };
      const paintOn = function (mats) {
        const keep = mats.map(function (m) { return { color: m.color.clone(), emissive: m.emissive.clone(), intensity: m.emissiveIntensity }; });
        for (const m of mats) { m.color.set(0x000000); m.emissive.set(0xff00ff); m.emissiveIntensity = 1; }
        return function () { mats.forEach(function (m, i) { m.color.copy(keep[i].color); m.emissive.copy(keep[i].emissive); m.emissiveIntensity = keep[i].intensity; }); };
      };
      const isBody = function (paint, i) { return paint[i * 4] > 200 && paint[i * 4 + 2] > 200 && paint[i * 4 + 1] < 120; };
      // 그 몸의 그림자: 전체 픽셀 수, 그 가운데 몸이 덮는 픽셀의 비율
      const shadowStats = function (mats, holder) {
        const undo = paintOn(mats);
        const paint = grab();
        undo();
        ghost(mats, true); extras(holder, mats, true);
        const cast = grab();                     // 몸은 안 보이고 그림자만
        ghost(mats, false); extras(holder, mats, false);
        holder.visible = false;
        const bare = grab();                     // 몸도 그림자도 없음
        holder.visible = true;
        let full = 0, covered = 0;
        for (let i = 0; i < bare.length / 4; i++) {
          const f = lumAt(bare, i), c = lumAt(cast, i);
          if (!(f - c > 0.003 && c < f * 0.75)) continue;
          full += 1;
          if (isBody(paint, i)) covered += 1;
        }
        return { full: full, visible: full - covered, hidden: full > 0 ? Math.round(covered / full * 100) : 0 };
      };
      // 그 몸의 보이는 면: 먹으로 어두워진 비율(먹 그림자를 껐을 때보다 휘도가 25% 넘게 낮은 픽셀), 몸의 휘도(중앙값)와 그 뒤의 바닥의 휘도(중앙값)
      const bodyStats = function (mats, holder) {
        const undo = paintOn(mats);
        const paint = grab();
        undo();
        const on = grab();
        CONFIG.ink.enabled = false;
        const off = grab();
        CONFIG.ink.enabled = true;
        holder.visible = false;
        const bare = grab();
        holder.visible = true;
        let body = 0, inked = 0;
        const lumBody = [], lumFloor = [];
        for (let i = 0; i < paint.length / 4; i++) {
          if (!isBody(paint, i)) continue;
          body += 1;
          const a = lumAt(on, i);
          if (a < lumAt(off, i) * 0.75) inked += 1;
          lumBody.push(a);
          lumFloor.push(lumAt(bare, i));
        }
        const b = median(lumBody), f = median(lumFloor);
        return { pixels: body, inked: body > 0 ? Math.round(inked / body * 1000) / 10 : 0, body: r3(b), floor: r3(f), contrast: Math.round((Math.max(b, f) + 0.05) / (Math.min(b, f) + 0.05) * 100) / 100 };
      };
      // 예고: 예고를 켰을 때 달라진 픽셀(그 몹의 몸과 둘레)의 수와 휘도(켜기 전 → 뒤. 중앙값)
      const signalStats = function (e) {
        poseSignal(e, "none", 0);
        const a = grab();
        poseSignal(e, "windup", 1);
        const b = grab();
        const before = [], after = [];
        for (let i = 0; i < a.length / 4; i++) {
          const d = Math.abs(a[i * 4] - b[i * 4]) + Math.abs(a[i * 4 + 1] - b[i * 4 + 1]) + Math.abs(a[i * 4 + 2] - b[i * 4 + 2]);
          if (d < 24) continue;
          before.push(lumAt(a, i)); after.push(lumAt(b, i));
        }
        poseSignal(e, "none", 0);
        return { pixels: before.length, before: r3(median(before)), after: r3(median(after)) };
      };
      const playerMats = function () { const actor = playerActor(); return actor ? actor.materials : [playerBodyParts().body.material]; };
      const matsOf = function (e) { return e.bodyMats || [e.mat]; };
      // 그림자가 화면에서 놓인 각도: 캐릭터의 발 → 머리(키 1.9칸)의 그림자가 떨어지는 바닥의 점. 0 = 오른쪽, 90 = 아래, 180 = 왼쪽, -90 = 위
      T.shadowAngle = function () {
        const info = sceneModule.sunInfo();
        const d = info.shadowDirection;
        const k = 1.9 / d[1];
        const foot = T.screenAt(player.position.x, 0, player.position.z);
        const tip = T.screenAt(player.position.x - d[0] * k, 0, player.position.z - d[2] * k);
        return { angle: Math.round(Math.atan2(tip.y - foot.y, tip.x - foot.x) * 1800 / Math.PI) / 10, length: Math.round(Math.hypot(tip.x - foot.x, tip.y - foot.y)) };
      };
      T.cell = function () {
        const out = { angle: T.shadowAngle(), shadow: shadowStats(playerMats(), player), mobShadow: shadowStats(matsOf(T.mobs.melee), T.mobs.melee.group) };
        return out;
      };
      T.bodies = function () {
        const out = { player: bodyStats(playerMats(), player) };
        for (const k in T.mobs) out[k] = bodyStats(matsOf(T.mobs[k]), T.mobs[k].group);
        return out;
      };
      T.signals = function () {
        const out = {};
        for (const k in T.mobs) out[k] = signalStats(T.mobs[k]);
        return out;
      };
      T.draws = function () {
        perfFrameStart();
        renderFrame();
        perfFrameEnd();
        const s = perfStats();
        return { calls: s.calls, triangles: s.triangles };
      };
      // 한 프레임을 그리는 시간(ms): 여러 번 그리고 그래픽 카드가 다 그릴 때까지 기다린 시간의 평균
      T.frameMs = function (count) {
        const gl = renderer.getContext();
        renderFrame(); gl.finish();
        const t0 = performance.now();
        for (let i = 0; i < count; i++) renderFrame();
        gl.finish();
        return Math.round((performance.now() - t0) / count * 100) / 100;
      };

      // 화면 가장자리와 옆으로 먼 자리에 몹을 세웁니다(그림자의 범위를 보려고). 캐릭터 기준의 자리들
      T.edgeMobs = function (spots) {
        for (const e of T.edge) e.group.visible = false;
        T.edge = [];
        for (const s of spots) {
          const v = new V3(player.position.x + s[0], 0, player.position.z + s[1]);
          v.x = Math.max(-room.halfW + 1, Math.min(room.halfW - 1, v.x));
          v.z = Math.max(-room.halfH + 1, Math.min(room.halfH - 1, v.z));
          collide(v, 0.6);
          const e = spawnMob("melee", v);
          poseSignal(e, "none", 0);
          e.label = s[2];
          T.edge.push(e);
        }
      };
      // 세운 몹마다: 그림자의 픽셀 수, 그 몹의 그림자가 떨어지는 바닥의 점(몸통 가운데 높이의 그림자)이 화면 안인지
      T.edgeShadows = function () {
        const info = sceneModule.sunInfo();
        const d = info.shadowDirection;
        return T.edge.map(function (e) {
          const s = shadowStats(matsOf(e), e.group);
          const h = e.type.size[1] * 0.5, k = h / d[1];
          const at = T.screenAt(e.group.position.x - d[0] * k, 0, e.group.position.z - d[2] * k);
          const inside = at.x > 12 && at.x < window.innerWidth - 12 && at.y > 12 && at.y < window.innerHeight - 12;
          return { label: e.label, full: s.full, inside: inside };
        });
      };
      T.clearEdge = function () { for (const e of T.edge) e.group.visible = false; T.edge = []; };
      T.boss = async function () {
        for (const prop of T.props) scene.remove(prop);
        T.props = [];
        clearEnemies(); clearErosion();
        window.__reseed(args.seed);
        game.character = "sword";
        game.paused = false;
        startBoss();
        await wait(2800);
        const boss = enemies.find(function (e) { return e.kind === "boss"; });
        boss.group.position.set(0, 0, -3);
        boss.group.rotation.y = 0.5;
        boss.state = "chase"; boss.thinkLeft = 999;
        game.paused = true;
        game.buffs.invuln = 0; game.invuln = 0;
        player.position.set(7, 0, 4);
        T.face(-0.4, 0.5);
        mouse.ndc.set(0, 0);
      };
      T.lobby = async function (stage) {
        clearEnemies(); clearErosion();
        game.phase = "lobby";
        game.lobbyStage = stage;
        game.gateUnsealed = false;
        game.paused = true;
        openLobby({ onExit: function () {} });
        if (stage === "after") unsealMainGate(true);
        player.position.set(0, 0, 2);
        T.face(0, -0.6);
        await wait(300);
      };
      return { now: now, steps: { angle: CONFIG.sun.angleSteps, shadow: CONFIG.sun.shadowSteps }, sun: sceneModule.sunInfo() };
    }, { seed: SEED });

    const E = function (fn, arg) { return page.evaluate(fn, arg); };
    const DR = setup.steps.angle[3];
    console.log("해 방향의 후보: " + setup.steps.angle.map(function (a) { return Math.round(a * 100) / 100; }).join(" / ") + "도 · \"오른쪽 아래\" = " + Math.round(DR * 100) / 100 + "도");
    console.log("지금: 해의 자리 " + JSON.stringify(setup.sun.offset) + " · 방식 " + setup.sun.mode + " · 빛 " + setup.sun.lights + "개 · 그림자의 범위 " + JSON.stringify(setup.sun.box) + " · 그림 " + setup.sun.mapSize + "픽셀");
    const LENGTHS = [{ v: setup.steps.shadow[0], name: "0.556배(지금)" }, { v: setup.steps.shadow[1], name: "0.8배" }, { v: setup.steps.shadow[2], name: "1.0배" }, { v: setup.steps.shadow[3], name: "1.2배" }];
    const MODES = [{ v: "all", name: "해를 통째로" }, { v: "shadow", name: "바닥 그림자만" }];
    const setSun = async function (angle, shadow, mode) { const r = await E(function (a) { return window.__dr.sun(a[0], a[1], a[2]); }, [angle, shadow, mode]); await page.waitForTimeout(450); return r; };

    const info = await E(function () { return window.__dr.tower(); });
    console.log("방(시드 " + info.seed + "): " + info.halfW * 2 + " × " + info.halfH * 2 + "칸 · 기둥 " + info.pillars + "개");

    // ── 9칸: 가로 타일 8칸으로 당긴 화면 ──
    await E(function () { window.__dr.zoom(8, true); });
    await page.waitForTimeout(1300);
    const center = await E(function () { const T = window.__dr; return T.screenAt(T.pillar.x + T.side * 1.6, 0.8, T.pillar.z + 0.3); });
    const clip = { x: Math.round(Math.max(0, Math.min(1920 - 1240, center.x - 620))), y: Math.round(Math.max(0, Math.min(1080 - 860, center.y - 430))), width: 1240, height: 860 };
    const cells = [];
    const rows = [];
    const bodyRows = [];
    const perfRows = [];
    const shoot = async function () { return await page.screenshot({ type: "png", clip: clip }); };
    await setSun(null, null, "all");
    cells.push({ buffer: await shoot(), label: "지금(해 약 53도 · 그림자 길이 0.556배 · 해를 통째로)" });
    rows.push({ name: "지금", m: await E(function () { return window.__dr.cell(); }) });
    bodyRows.push({ name: "지금", b: await E(function () { return window.__dr.bodies(); }) });
    perfRows.push({ name: "지금", d: await E(function () { return window.__dr.draws(); }), ms: await E(function () { return window.__dr.frameMs(200); }), s: await E(function () { return window.__dr.sun(null, null, "all"); }) });
    for (const mode of MODES) {
      for (const l of LENGTHS) {
        const s = await setSun(DR, l.v, mode.v);
        cells.push({ buffer: await shoot(), label: "오른쪽 아래 · " + mode.name + " · 그림자 길이 " + l.name });
        rows.push({ name: "오른쪽 아래 · " + mode.name + " · " + l.name, m: await E(function () { return window.__dr.cell(); }) });
        if (l === LENGTHS[0] || l === LENGTHS[2] || l === LENGTHS[3]) bodyRows.push({ name: "오른쪽 아래 · " + mode.name + " · " + l.name, b: await E(function () { return window.__dr.bodies(); }) });
        if (l === LENGTHS[2]) perfRows.push({ name: "오른쪽 아래 · " + mode.name + " · " + l.name, d: await E(function () { return window.__dr.draws(); }), ms: await E(function () { return window.__dr.frameMs(200); }), s: s });
      }
    }
    // 차례: 지금 / (해를 통째로 × 길이 넷) / (바닥 그림자만 × 길이 넷). 3칸씩 놓으면 지금 + 통째로 둘 / 통째로 둘 + … 이 되므로 지금을 맨 앞에 두고 4칸씩 놓습니다
    const blank = { buffer: cells[0].buffer, label: cells[0].label };
    const grid = [blank].concat(cells.slice(1, 5), [blank], cells.slice(5, 9));
    await sheet("", [cells[0]].concat(cells.slice(1)), 4, "그림자를 화면 오른쪽 아래로: 첫 칸 = 지금 / 이어서 \"오른쪽 아래\" × 해를 통째로(길이 넷) → 바닥 그림자만(길이 넷) · 초록 구간, 같은 방·같은 자리, 가로 타일 8칸", 760);
    void grid;

    // ── 예고 중인 몹 ──
    const windupShots = [];
    const signalRows = [];
    for (const item of [{ a: null, l: null, mode: "all", name: "지금" }, { a: DR, l: LENGTHS[2].v, mode: "all", name: "오른쪽 아래 · 해를 통째로 · 1.0배" }, { a: DR, l: LENGTHS[2].v, mode: "shadow", name: "오른쪽 아래 · 바닥 그림자만 · 1.0배" }]) {
      await setSun(item.a, item.l, item.mode);
      signalRows.push({ name: item.name, s: await E(function () { return window.__dr.signals(); }) });
      await E(function () { window.__dr.signal("windup"); });
      await page.waitForTimeout(250);
      windupShots.push({ buffer: await shoot(), label: "몹 넷이 공격을 예고하는 중 · " + item.name });
      await E(function () { window.__dr.signal("none"); });
    }
    await sheet("windup", windupShots, 3, "공격을 예고하는 몹(균열과 가장자리가 보라): 지금 / 오른쪽 아래의 두 방식 · 같은 장면", 760);

    // ── 그림자의 범위: 게임의 확대에서 화면 가장자리의 몹 ──
    await setSun(null, null, "all");
    await E(function () { const T = window.__dr; T.zoom(20, false); T.stand(0, 0); });
    await page.waitForTimeout(1100);
    await E(function () { window.__dr.edgeMobs([[-19, 0, "왼쪽 끝"], [19, 0, "오른쪽 끝"], [0, -9, "위쪽 끝"], [0, 8, "아래쪽 끝"], [-18, -8, "왼쪽 위"], [18, -8, "오른쪽 위"], [-18, 7, "왼쪽 아래"], [18, 7, "오른쪽 아래"], [-10, -4, "안쪽 왼쪽 위"], [10, 4, "안쪽 오른쪽 아래"]]); });
    const ANGLES = [{ v: setup.steps.angle[0], name: "지금(약 53도)" }, { v: setup.steps.angle[1], name: "비스듬히 뒤(25도)" }, { v: setup.steps.angle[2], name: "똑바로 뒤(0도)" }, { v: DR, name: "오른쪽 아래" }];
    const rangeRows = [];
    const checkShots = [];
    for (const a of ANGLES) {
      for (const l of [LENGTHS[0], LENGTHS[3]]) {
        const s = await setSun(a.v, l.v, "all");
        rangeRows.push({ name: a.name + " · " + l.name, s: s, e: await E(function () { return window.__dr.edgeShadows(); }) });
      }
    }
    for (const mode of MODES) {
      await setSun(DR, LENGTHS[2].v, mode.v);
      checkShots.push({ buffer: await page.screenshot({ type: "png" }), label: "탑의 방(화면 가장자리에 몹 열) · 오른쪽 아래 · " + mode.name + " · 1.0배" });
    }
    await E(function () { window.__dr.clearEdge(); });
    await E(function () { return window.__dr.boss(); });
    await page.waitForTimeout(1200);
    for (const mode of MODES) {
      await setSun(DR, LENGTHS[2].v, mode.v);
      checkShots.push({ buffer: await page.screenshot({ type: "png" }), label: "보스 방(용) · 오른쪽 아래 · " + mode.name + " · 1.0배" });
    }
    for (const stage of [{ id: "after", name: "정비소" }, { id: "start", name: "시작 로비" }]) {
      await E(function (id) { return window.__dr.lobby(id); }, stage.id);
      await page.waitForTimeout(900);
      for (const mode of MODES) {
        await setSun(DR, LENGTHS[2].v, mode.v);
        checkShots.push({ buffer: await page.screenshot({ type: "png" }), label: stage.name + " · 오른쪽 아래 · " + mode.name + " · 1.0배" });
      }
    }
    await setSun(null, null, "all");
    await sheet("check", checkShots, 2, "\"오른쪽 아래\"의 두 방식을 게임의 확대로: 탑(화면 가장자리의 몹), 보스 방, 정비소, 시작 로비 · 그림자 길이 1.0배", 1280);

    // ── 숫자 ──
    console.log("\n칸마다: 그림자가 화면에서 놓인 각도(0 = 오른쪽, 90 = 아래. 괄호는 머리의 그림자까지의 길이 픽셀) | 캐릭터의 그림자(전체 픽셀 · 몸에 가려지는 비율) | 근접 몹의 그림자");
    for (const row of rows) console.log("  " + [row.name, row.m.angle.angle + "도 (" + row.m.angle.length + ")", row.m.shadow.full + " · " + row.m.shadow.hidden + "%", row.m.mobShadow.full + " · " + row.m.mobShadow.hidden + "%"].join(" | "));
    console.log("\n몸마다: 보이는 면 가운데 먹으로 어두워진 비율 · 몸의 휘도 / 뒤의 바닥의 휘도(대비)");
    for (const row of bodyRows) {
      console.log("  " + row.name);
      for (const k in row.b) console.log("    " + k + ": 먹 " + row.b[k].inked + "% · 몸 " + row.b[k].body + " / 바닥 " + row.b[k].floor + " (대비 " + row.b[k].contrast + ") · " + row.b[k].pixels + "픽셀");
    }
    console.log("\n예고를 켰을 때 달라진 픽셀: 수 · 휘도(켜기 전 → 뒤)");
    for (const row of signalRows) console.log("  " + row.name + ": " + Object.keys(row.s).map(function (k) { return k + " " + row.s[k].pixels + " · " + row.s[k].before + " → " + row.s[k].after; }).join(" / "));
    console.log("\n그림자가 그려지는 범위(빛의 방향에서 본 네모. 칸)와 그림의 크기, 화면 가장자리의 몹 열 가운데 그림자가 없는 것");
    for (const row of rangeRows) {
      const b = row.s.box;
      const w = b.right - b.left, h = b.top - b.bottom;
      const missing = row.e.filter(function (e) { return e.inside && e.full === 0; }).map(function (e) { return e.label; });
      const off = row.e.filter(function (e) { return !e.inside; }).length;
      console.log("  " + row.name + ": " + Math.round(w * 10) / 10 + " × " + Math.round(h * 10) / 10 + "칸 · 그림 " + row.s.mapSize + "픽셀(1칸 " + Math.round(row.s.mapSize / Math.max(w, h) * 10) / 10 + "픽셀) · 그림자가 화면 안에 떨어지는 몹 " + (row.e.length - off) + "마리 가운데 그림자 없음 " + missing.length + (missing.length ? " (" + missing.join(", ") + ")" : "") +
        " · 픽셀 수 " + row.e.map(function (e) { return e.full; }).join(","));
    }
    console.log("\n성능(가로 타일 8칸의 장면): 그리기 호출 · 삼각형 · 한 프레임을 그리는 시간 · 빛의 수 · 그림자용 그림");
    for (const row of perfRows) console.log("  " + row.name + ": " + row.d.calls + " · " + row.d.triangles + " · " + row.ms + "ms · 빛 " + row.s.lights + "개 · " + row.s.mapSize + "픽셀");
    console.log("\n페이지 오류 " + errors.length + "건" + (errors.length ? "\n  " + errors.slice(0, 8).join("\n  ") : ""));
  } finally {
    await browser.close();
    await server.close();
  }
}

main().catch(function (error) { console.error(error); process.exit(1); });
