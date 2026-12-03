// ─────────────────────────────────────────────
// G-2단계의 화면과 측정: 검사 모델(고양이)을 게임에 넣은 것을 확인합니다(게임 코드가 아닙니다. 2026-11-29)
//
//   node tools/capture-g2.mjs [꼬리표]   → docs/style/compare/g2_*_<꼬리표>.png
//
// 찍는 것
//   g2_stand_<장소>   게임의 기본 확대(가로 20타일)에서 서 있는 모습. 장소: lobby(시작 로비의 캐릭터 거치대 근처), blue, teal, green, lime
//   g2_close_<장소>   가까이 당긴 화면(가로 8타일). 림 라이트와 외곽선을 보는 용도
//   g2_attack_sheet   1타(attack)와 2타(attack2)의 연속 화면(0, 1, 2, 3, 5, 8, 11프레임. 판정 보기를 켠 채)
//   g2_hitview        판정 보기와 겹친 화면(몸 반지름 0.5칸, 공격 범위 2.6칸 · 지금의 판정 각도. 1타의 0프레임과 3프레임, 2타의 0프레임과 3프레임)
//   g2_rim_sheet      림 라이트: 끔 / 지금 값 / 제안 값을 장소마다 나란히
// 재는 것(콘솔에 찍습니다)
//   몸의 크기(키, 가장 넓은 반지름, 머리의 폭), 검 끝의 자리(동작의 프레임마다: 닿는 거리와 방향), 연타할 때 동작이 튀는 곳(검 끝이 한 프레임에 움직인 거리),
//   번갈아 베기의 차례(0.38초 간격 / 0.7초 쉰 뒤), 림 라이트가 보이는 정도(끔과 견줘 달라진 픽셀)
// 동작의 한 순간은 게임을 멈춘 채 모델의 동작 시계만 직접 옮겨서 놓습니다(player.js의 playerActor). 판정과 타이밍은 건드리지 않습니다.
// 모델, 림 라이트(CONFIG.rim), 번갈아 베기의 값(CONFIG.anim)을 고치면 다시 돌립니다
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
const FPS = 30;                                  // 동작을 만든 프레임 수(초당)
const TOWER = [["teal", 1], ["green", 11]];   // 2026-12-04: 탑의 구간이 넷(5층 단위)에서 둘(10층 단위)로 줄었습니다. 그전의 화면(v1 등)은 네 구간의 것입니다
// 림 라이트의 제안 값(값을 바꾸지 않습니다: 화면과 숫자만 만듭니다)
const RIM_TRIES = [
  { name: "끔", strength: 0, power: 2.2, topBias: 0.6 },
  { name: "지금", strength: null, power: null, topBias: null },
  { name: "그전 값", strength: 0.9, power: 2.2, topBias: 0.6 },                // 2026-11-29에 디렉터가 "가는 테"(1.2 · 3.5 · 0.3)를 골라 지금 값이 됐습니다
  { name: "고르지 않은 제안(넓고 세게)", strength: 1.6, power: 2.2, topBias: 0.3 },
];
const CROP_SIZE = 600;   // 가까이 찍는 화면의 한 변(픽셀). 캐릭터가 화면의 어디에 있든 캐릭터를 가운데에 두고 자릅니다(아래 crop)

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
    page.on("console", function (msg) { if (/모델|동작|팔레트/.test(msg.text())) console.log("  [콘솔 " + msg.type() + "] " + msg.text()); });
    await page.goto("http://localhost:" + PORT + "/", { waitUntil: "networkidle" });
    await page.waitForTimeout(1200);
    await page.addStyleTag({ content: "#devToggle, #devPanel { display: none !important; }" });
    const file = function (name) { return path.join(OUT_DIR, "g2_" + name + "_" + TAG + ".png"); };
    const shoot = async function (name, clip) {
      await page.screenshot({ path: file(name), type: "png", clip: clip });
      console.log("저장:", path.relative(ROOT, file(name)));
    };
    // 여러 장을 한 장에 모읍니다: [{ label, buffer }]를 가로로 cols장씩
    const sheet = async function (name, shots, cols, title) {
      const pageB = await context.newPage();
      const cells = shots.map(function (s) {
        return "<figure><img src=\"data:image/png;base64," + s.buffer.toString("base64") + "\"><figcaption>" + s.label + "</figcaption></figure>";
      }).join("");
      await pageB.setContent("<style>body{margin:0;display:inline-block;background:#0d0f14;color:#e9edf2;font:15px sans-serif;padding:14px}h1{font-size:17px;margin:0 0 10px}" +
        ".g{display:grid;grid-template-columns:repeat(" + cols + ",auto);gap:8px;width:max-content}figure{margin:0}img{display:block;width:300px}figcaption{padding:4px 0 6px}</style>" +
        "<h1>" + title + "</h1><div class=g>" + cells + "</div>");
      const box = await pageB.locator("body").boundingBox();
      await pageB.setViewportSize({ width: Math.ceil(box.width), height: Math.ceil(box.height) });
      await pageB.locator("body").screenshot({ path: file(name), type: "png" });
      await pageB.close();
      console.log("저장:", path.relative(ROOT, file(name)));
    };
    const zoom = function (tiles) {
      return page.evaluate(async function (tiles) {
        const { CONFIG } = await import("/src/config.js");
        const { changeViewTiles } = await import("/src/scene.js");
        const { repaintRoom } = await import("/src/room.js");
        const { mouse } = await import("/src/input.js");
        CONFIG.camera.follow.viewTilesAcross = tiles;
        changeViewTiles(0);
        repaintRoom();
        mouse.ndc.set(0, 0);
      }, tiles);
    };
    // 캐릭터가 화면에서 서 있는 자리를 가운데로 한 네모(카메라는 방의 가장자리에서 멈추고 마우스 쪽으로 밀리므로 캐릭터가 화면 한가운데에 있지 않습니다)
    const crop = async function () {
      const at = await page.evaluate(async function () {
        const scene = await import("/src/scene.js");
        const { player } = await import("/src/player.js");
        const v = player.position.clone();
        v.y = 0.9;
        v.project(scene.camera);
        return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
      });
      return { x: Math.round(Math.max(0, Math.min(1920 - CROP_SIZE, at.x - CROP_SIZE / 2))), y: Math.round(Math.max(0, Math.min(1080 - CROP_SIZE, at.y - CROP_SIZE / 2))), width: CROP_SIZE, height: CROP_SIZE };
    };
    const hud = function (show) { return page.evaluate(function (show) { document.getElementById("hud").style.visibility = show ? "" : "hidden"; }, show); };

    // 모델이 서 있는지 기다립니다(파일을 불러온 뒤의 프레임에 캐릭터 자리로 들어옵니다)
    const model = await page.evaluate(async function () {
      const { playerModelName, playerModelReport } = await import("/src/player.js");
      for (let i = 0; i < 100 && playerModelName() !== "catSwordsman"; i++) await new Promise(function (r) { setTimeout(r, 50); });
      return { name: playerModelName(), report: playerModelReport() };
    });
    console.log("모델:", model.name, "·", model.report);

    // 림 라이트의 값을 바꿔 가며 가까이 찍고, 끔과 견줘 달라진 픽셀을 잽니다
    const rimShots = [];
    const rimRows = [];
    const rimPass = async function (place) {
      for (const t of RIM_TRIES) {
        const m = await page.evaluate(async function (t) {
          const { CONFIG } = await import("/src/config.js");
          const { renderer } = await import("/src/scene.js");
          const { renderFrame } = await import("/src/postfx.js");
          const { updateRim } = await import("/src/rim.js");
          const { player } = await import("/src/player.js");
          window.__rimKeep = window.__rimKeep || { strength: CONFIG.rim.strength, power: CONFIG.rim.power, topBias: CONFIG.rim.topBias };
          const keep = window.__rimKeep;
          const canvas = window.__canvas || (window.__canvas = document.createElement("canvas"));
          canvas.width = renderer.domElement.width;
          canvas.height = renderer.domElement.height;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          const lin = new Float32Array(256);
          for (let i = 0; i < 256; i++) { const c = i / 255; lin[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
          const grab = function () {
            updateRim();
            renderFrame();
            ctx.drawImage(renderer.domElement, 0, 0);
            const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
            const lum = new Float32Array(canvas.width * canvas.height);
            for (let i = 0; i < lum.length; i++) lum[i] = 0.2126 * lin[data[i * 4]] + 0.7152 * lin[data[i * 4 + 1]] + 0.0722 * lin[data[i * 4 + 2]];
            return lum;
          };
          const set = function (v) { CONFIG.rim.strength = v.strength; CONFIG.rim.power = v.power; CONFIG.rim.topBias = v.topBias; };
          // 몸이 차지하는 픽셀(캐릭터를 숨긴 화면과 견줌)과 림을 끈 화면
          set({ strength: 0, power: keep.power, topBias: keep.topBias });
          player.visible = false;
          const empty = grab();
          player.visible = true;
          const off = grab();
          let body = 0;
          for (let i = 0; i < off.length; i++) if (Math.abs(off[i] - empty[i]) > 0.01) body += 1;
          set(t.strength === null ? keep : t);
          const on = grab();
          let changed = 0, sum = 0, max = 0;
          for (let i = 0; i < on.length; i++) {
            const d = on[i] - off[i];
            if (Math.abs(d) > 0.01) { changed += 1; sum += d; if (d > max) max = d; }
          }
          return { body: body, share: body ? Math.round(changed / body * 1000) / 10 : 0, mean: changed ? Math.round(sum / changed * 1000) / 1000 : 0, max: Math.round(max * 1000) / 1000,
            value: t.strength === null ? keep : t };
        }, t);
        await page.waitForTimeout(120);
        rimShots.push({ label: place + " · " + t.name + " (세기 " + m.value.strength + ", 몰림 " + m.value.power + ", 위쪽 " + m.value.topBias + ")", buffer: await page.screenshot({ type: "png", clip: await crop() }) });
        rimRows.push([place, t.name, m.value.strength, m.value.power, m.value.topBias, m.share + "%", m.mean, m.max].join(" | "));
      }
      // 값을 되돌립니다
      await page.evaluate(async function () {
        const { CONFIG } = await import("/src/config.js");
        Object.assign(CONFIG.rim, window.__rimKeep);
      });
    };

    // ── 1) 시작 로비: 캐릭터 거치대 근처 ──
    await page.evaluate(async function () {
      const { lobbySpots } = await import("/src/lobby.js");
      const { player } = await import("/src/player.js");
      const { game } = await import("/src/state.js");
      const { mouse } = await import("/src/input.js");
      const spot = lobbySpots().rack || lobbySpots().character || Object.values(lobbySpots())[0];
      player.position.set(spot.x + 2.2, 0, spot.z + 0.6);
      mouse.ndc.set(0, 0);
      game.paused = true;
      player.rotation.y = 0.4;
    });
    await page.waitForTimeout(900);
    await shoot("stand_lobby");
    await zoom(8);
    await hud(false);
    await page.waitForTimeout(500);
    await shoot("close_lobby", await crop());
    await rimPass("로비");
    await hud(true);

    // ── 2) 탑의 구간마다: 서 있는 모습 ──
    await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { game } = await import("/src/state.js");
      const { startRun } = await import("/src/run.js");
      const { debugPetsOff } = await import("/src/pet.js");
      CONFIG.rooms.eliteRelicChance = 0;
      debugPetsOff(true);
      game.seed = 20261129;
      game.paused = false;
      startRun("sword");
      await new Promise(function (r) { setTimeout(r, 1700); });
    });
    const tower = function (floor) {
      return page.evaluate(async function (floor) {
        const { game, enemies, room } = await import("/src/state.js");
        const { startFloor } = await import("/src/floor.js");
        const { removeEnemy } = await import("/src/enemy.js");
        const { player } = await import("/src/player.js");
        game.paused = false;
        game.floor = floor;
        startFloor("normal");
        while (enemies.length > 0) removeEnemy(enemies[0]);
        game.buffs.invuln = 0;
        game.time = 9999;
        player.position.set(0, 0, -room.halfH + 9);
        player.rotation.y = 0.4;
        await new Promise(function (r) { setTimeout(r, 150); });
        game.paused = true;
        // 기둥이 캐릭터를 가리지 않게: 가까운 기둥이 있으면 캐릭터를 옆으로 옮깁니다
        for (const p of room.pillars) if (Math.hypot(p.x - player.position.x, p.z - player.position.z) < 3.5) player.position.x = p.x + 4.5;
      }, floor);
    };
    for (const place of TOWER) {
      await tower(place[1]);
      await zoom(20);
      await hud(true);
      await page.waitForTimeout(700);
      await shoot("stand_" + place[0]);
      await zoom(8);
      await hud(false);
      await page.waitForTimeout(500);
      await shoot("close_" + place[0], await crop());
      await rimPass(place[0]);
    }
    await sheet("rim_sheet", rimShots, RIM_TRIES.length, "림 라이트: 끔 / 지금 값(디렉터가 고른 가는 테) / 그전 값 / 고르지 않은 제안. 가로 8타일로 당긴 화면");
    console.log("\n림 라이트 | 장소 | 후보 | 세기 | 몰림 | 위쪽 치우침 | 몸의 픽셀 가운데 달라진 비율 | 더해진 밝기(평균) | 최대");
    for (const row of rimRows) console.log("  " + row);

    // ── 3) 몸의 크기와 검 끝의 자리(하늘색 구간. 가까이 당긴 화면, 판정 보기 켬) ──
    await tower(1);
    await zoom(8);
    await page.evaluate(async function () {
      const { player } = await import("/src/player.js");
      const { CONFIG } = await import("/src/config.js");
      const { setHitView } = await import("/src/hitview.js");
      player.rotation.y = 0;
      CONFIG.hitView.hold = 999;
      setHitView(true);
    });
    // 모델의 꼭짓점을 캐릭터 기준의 좌표(앞 = +z, 1 = 1칸)로 훑습니다
    const measureBody = await page.evaluate(async function () {
      const { player, playerActor } = await import("/src/player.js");
      const THREE = { Matrix4: player.matrixWorld.constructor, Vector3: player.position.constructor };   // 페이지 안에서는 three를 이름으로 불러올 수 없어 게임의 물체에서 틀을 빌립니다
      const actor = playerActor();
      actor.update(0);
      player.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(player.matrixWorld).invert();
      const v = new THREE.Vector3();
      const out = {};
      for (const mesh of actor.meshes) {
        let maxY = -9, minY = 9, radius = 0, headHalf = 0, minX = 9, maxX = -9, minZ = 9, maxZ = -9;
        const pts = [];
        const count = mesh.geometry.attributes.position.count;
        for (let i = 0; i < count; i++) {
          if (mesh.isSkinnedMesh) mesh.getVertexPosition(i, v); else v.fromBufferAttribute(mesh.geometry.attributes.position, i);
          v.applyMatrix4(mesh.matrixWorld).applyMatrix4(inv);
          pts.push([v.x, v.y, v.z]);
          maxY = Math.max(maxY, v.y); minY = Math.min(minY, v.y);
          minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); minZ = Math.min(minZ, v.z); maxZ = Math.max(maxZ, v.z);
          radius = Math.max(radius, Math.hypot(v.x, v.z));
        }
        // 머리: 키의 위쪽 35%에 든 꼭짓점들의 좌우 폭과 반지름
        let headR = 0, hx0 = 9, hx1 = -9;
        for (const p of pts) if (p[1] > minY + (maxY - minY) * 0.65) { headR = Math.max(headR, Math.hypot(p[0], p[2])); hx0 = Math.min(hx0, p[0]); hx1 = Math.max(hx1, p[0]); }
        // 몸통: 키의 15 ~ 60%
        let torsoR = 0;
        for (const p of pts) if (p[1] > minY + (maxY - minY) * 0.15 && p[1] < minY + (maxY - minY) * 0.6) torsoR = Math.max(torsoR, Math.hypot(p[0], p[2]));
        const r2 = function (n) { return Math.round(n * 100) / 100; };
        out[mesh.name || "mesh"] = { vertices: count, height: r2(maxY), bottom: r2(minY), x: [r2(minX), r2(maxX)], z: [r2(minZ), r2(maxZ)], farthest: r2(radius), headWidth: r2(hx1 - hx0), headRadius: r2(headR), torsoRadius: r2(torsoR) };
      }
      return out;
    });
    console.log("\n몸의 크기(서 있는 자세. 캐릭터 기준: 앞 = +z, 칸):", JSON.stringify(measureBody));

    // 동작 clip의 frame번째 프레임의 자세를 놓고 검의 자리를 잽니다. blend를 0으로 두어 동작 그대로의 자세를 봅니다
    const pose = function (steps) {
      return page.evaluate(async function (args) {
        const { CONFIG } = await import("/src/config.js");
        const { game } = await import("/src/state.js");
        const { attack } = await import("/src/combat.js");
        const { player, playerActor, playerModelClip } = await import("/src/player.js");
        const THREE = { Matrix4: player.matrixWorld.constructor, Vector3: player.position.constructor };   // 페이지 안에서는 three를 이름으로 불러올 수 없어 게임의 물체에서 틀을 빌립니다
        const actor = playerActor();
        const keep = { blend: CONFIG.anim.attackBlend, base: CONFIG.anim.blend };
        if (args.pure) { CONFIG.anim.attackBlend = 0; CONFIG.anim.blend = 0; }
        game.paused = true;
        game.hitStop = 0;
        const sword = actor.meshes.find(function (m) { return !m.isSkinnedMesh; });
        const v = new THREE.Vector3();
        const tip = function () {
          player.updateMatrixWorld(true);
          const inv = new THREE.Matrix4().copy(player.matrixWorld).invert();
          // 검의 꼭짓점 가운데 손(검의 원점)에서 가장 먼 것 = 검 끝. 그리고 캐릭터에게서 가장 먼 꼭짓점의 거리 = 닿는 거리
          const hand = new THREE.Vector3().setFromMatrixPosition(sword.matrixWorld).applyMatrix4(inv);
          let best = null, far = -1, reach = 0;
          const pos = sword.geometry.attributes.position;
          for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i).applyMatrix4(sword.matrixWorld).applyMatrix4(inv);
            const d = v.distanceTo(hand);
            if (d > far) { far = d; best = v.clone(); }
            reach = Math.max(reach, Math.hypot(v.x, v.z));
          }
          const r2 = function (n) { return Math.round(n * 100) / 100; };
          // 방향: 0도 = 정면, +는 캐릭터의 왼쪽(+x), -는 오른쪽
          return { x: r2(best.x), y: r2(best.y), z: r2(best.z), reach: r2(reach), tipDist: r2(Math.hypot(best.x, best.z)), angle: Math.round(Math.atan2(best.x, best.z) * 180 / Math.PI), hand: [r2(hand.x), r2(hand.y), r2(hand.z)] };
        };
        const out = [];
        for (const step of args.steps) {
          if (step.attack) { attack(); actor.update(0); }
          if (step.dt) actor.update(step.dt);
          if (step.read) out.push(Object.assign({ at: step.read, clip: playerModelClip() }, tip()));
        }
        CONFIG.anim.attackBlend = keep.blend;
        CONFIG.anim.blend = keep.base;
        return out;
      }, steps);
    };
    // 서기로 되돌립니다(동작의 시계를 넉넉히 흘려 한 번짜리 동작을 끝내고, 번갈아 베기의 차례도 처음으로)
    const rest = function () {
      return page.evaluate(async function () {
        const { game } = await import("/src/state.js");
        const { playerActor, setCharacterModel } = await import("/src/player.js");
        setCharacterModel(false);   // 모델을 한 번 내렸다 올리면 번갈아 베기의 차례가 처음으로 돌아갑니다
        setCharacterModel(true);
        game.paused = true;
        playerActor().update(0);
      });
    };

    // 프레임마다의 검 끝(동작 그대로의 자세): 1타 0 ~ 11프레임, 이어서 2타 0 ~ 11프레임
    await rest();
    const frames = [];
    const steps1 = [{ attack: true, read: "1타 0f" }];
    for (let f = 1; f <= 11; f++) steps1.push({ dt: 1 / FPS, read: "1타 " + f + "f" });
    steps1.push({ attack: true, read: "2타 0f" });
    for (let f = 1; f <= 11; f++) steps1.push({ dt: 1 / FPS, read: "2타 " + f + "f" });
    const tips = await pose({ pure: true, steps: steps1 });
    console.log("\n검 끝의 자리(동작 그대로. 캐릭터 기준: 앞 = +z, +x = 캐릭터의 왼쪽. 칸) | 프레임 | 동작 | 검 끝 x, y, z | 검 끝까지의 거리 | 검이 닿는 가장 먼 거리 | 방향(도. 0 = 정면)");
    for (const t of tips) console.log("  " + [t.at, t.clip, t.x + ", " + t.y + ", " + t.z, t.tipDist, t.reach, t.angle].join(" | "));

    // 화면: 1타와 2타의 0, 1, 2, 3, 5, 8, 11프레임(판정 보기 켬)
    await rest();
    const SHOW = [0, 1, 2, 3, 5, 8, 11];
    const strip = [];
    for (const hit of [1, 2]) {
      let at = 0;
      await pose({ pure: true, steps: [{ attack: true }] });
      for (const f of SHOW) {
        if (f > at) await pose({ pure: true, steps: [{ dt: (f - at) / FPS }] });
        at = f;
        await page.waitForTimeout(140);
        const buffer = await page.screenshot({ type: "png", clip: await crop() });
        strip.push({ label: hit + "타 " + f + "프레임 (" + (f / FPS).toFixed(3) + "초)", buffer: buffer });
        if ((f === 0 || f === 3)) await page.screenshot({ path: file("hitview_hit" + hit + "_f" + f), type: "png", clip: await crop() });
      }
    }
    const arcNow = await page.evaluate(async function () { const { CONFIG } = await import("/src/config.js"); return CONFIG.characters.sword.attackArcDeg; });
    await sheet("attack_sheet", strip, SHOW.length, "검사 모델의 번갈아 베기: 위 = 1타(attack. 오른쪽 → 왼쪽), 아래 = 2타(attack2. 왼쪽 → 오른쪽). 흰 선 = 판정(몸 반지름 0.5칸, 공격 범위 2.6칸 · " + arcNow + "도)");

    // ── 4) 연타할 때 동작이 튀는 곳: 60fps로 동작의 시계를 옮기며 검 끝이 한 프레임에 움직인 거리를 봅니다 ──
    const chain = async function (interval, hold, label, fps) {
      await rest();
      const result = await page.evaluate(async function (args) {
        const { CONFIG } = await import("/src/config.js");
        const { attack } = await import("/src/combat.js");
        const { player, playerActor, playerModelClip } = await import("/src/player.js");
        const THREE = { Matrix4: player.matrixWorld.constructor, Vector3: player.position.constructor };   // 페이지 안에서는 three를 이름으로 불러올 수 없어 게임의 물체에서 틀을 빌립니다
        const actor = playerActor();
        const keepHold = CONFIG.anim.attackHold;
        CONFIG.anim.attackHold = args.hold;
        const sword = actor.meshes.find(function (m) { return !m.isSkinnedMesh; });
        const v = new THREE.Vector3();
        const tip = function () {
          player.updateMatrixWorld(true);
          const inv = new THREE.Matrix4().copy(player.matrixWorld).invert();
          const hand = new THREE.Vector3().setFromMatrixPosition(sword.matrixWorld).applyMatrix4(inv);
          let best = null, far = -1;
          const pos = sword.geometry.attributes.position;
          for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i).applyMatrix4(sword.matrixWorld).applyMatrix4(inv);
            const d = v.distanceTo(hand);
            if (d > far) { far = d; best = v.clone(); }
          }
          return best;
        };
        const dt = 1 / args.fps;
        const log = [];
        let last = null, t = 0, next = 0, hits = 0;
        // 세 번 휘두릅니다: 사이의 두 이음매(1타 → 2타, 2타 → 1타)를 봅니다. 공격은 실제 게임처럼 "간격이 지난 첫 프레임"에 나갑니다
        while (hits < 3 || t < next + 0.1) {
          let swung = false;
          if (hits < 3 && t >= next - 1e-9) { attack(); hits += 1; next += args.interval; swung = true; }
          else actor.play("idle");
          actor.update(swung ? 0 : dt);
          if (!swung) t += dt;
          const p = tip();
          const move = last ? p.distanceTo(last) : 0;
          log.push({ t: Math.round(t * 1000) / 1000, clip: playerModelClip(), swung: swung, move: Math.round(move * 100) / 100 });
          last = p;
          if (t > 3) break;
        }
        CONFIG.anim.attackHold = keepHold;
        // 이음매: 휘두른 프레임과 그 앞뒤 세 프레임
        const seams = [];
        log.forEach(function (row, i) { if (row.swung && i > 0) seams.push(log.slice(Math.max(0, i - 3), i + 4).map(function (r) { return (r.swung ? "[" : "") + r.clip + " " + r.move + (r.swung ? "]" : ""); }).join(" → ")); });
        return { clips: log.filter(function (r) { return r.swung; }).map(function (r) { return r.clip; }).join(" → "), seams: seams, maxMove: Math.max.apply(null, log.map(function (r) { return r.move; })) };
      }, { interval: interval, hold: hold, fps: fps || 60 });
      console.log("  " + label + ": 동작 " + result.clips + " · 한 프레임에 검 끝이 가장 많이 움직인 거리 " + result.maxMove + "칸");
      for (const seam of result.seams) console.log("      이음매(검 끝이 프레임마다 움직인 칸. [ ] = 휘두른 프레임): " + seam);
    };
    console.log("\n연타할 때의 이음매(60fps로 흘림)");
    await chain(0.38, 0.05, "공격 간격 0.38초(검사의 기본), 마지막 자세로 머물기 0.05초(지금 값)");
    await chain(0.38, 0, "공격 간격 0.38초, 머물기 없음(견줄 값)");
    await chain(0.38, 0.05, "144fps · 공격 간격 0.38초, 머물기 0.05초(지금 값)", 144);
    await chain(0.38, 0, "144fps · 공격 간격 0.38초, 머물기 없음(견줄 값)", 144);
    await chain(0.30, 0.05, "공격 간격 0.30초(공격 속도 퍼크를 모았을 때: 동작이 끝나기 전에 다음 공격)");
    await chain(0.24, 0.05, "공격 간격 0.24초(더 모았을 때)");

    // ── 5) 번갈아 베기의 차례(실제 시간으로) ──
    await rest();
    const order = await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const { attack } = await import("/src/combat.js");
      const { playerModelClip } = await import("/src/player.js");
      const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
      game.paused = false;
      game.time = 9999;
      await wait(800);
      const out = [];
      attack(); out.push(playerModelClip());
      await wait(380); attack(); out.push(playerModelClip());
      await wait(380); attack(); out.push(playerModelClip());
      await wait(750); attack(); out.push("(0.75초 쉼) " + playerModelClip());
      await wait(380); attack(); out.push(playerModelClip());
      await wait(700);
      out.push("(끝난 뒤) " + playerModelClip());
      game.paused = true;
      return out;
    });
    console.log("\n번갈아 베기의 차례: " + order.join(" → "));

    console.log("\n페이지 오류 " + errors.length + "건");
    for (const error of errors) console.log("  " + error);
  } finally {
    await browser.close();
    await server.close();
  }
}

main();
