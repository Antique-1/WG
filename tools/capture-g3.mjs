// ─────────────────────────────────────────────
// G-3단계 먹 그림자: 화면과 읽힘 측정(게임 코드가 아닙니다. 2026-11-30)
//
//   node tools/capture-g3.mjs [꼬리표] [shots | signals | normals]   → docs/style/compare/g3_*_<꼬리표>.png
//
// 장소 여섯(탑의 네 구간, 보스 방, 정비소)에서 먹 그림자의 값 여덟(끔 / 60 · 80 · 100% × 먹 색 검정·바이옴 / 임시 기본값)을 찍습니다.
//   탑의 장면은 기준 화면(tools/capture-frames.mjs)과 같은 시드·같은 방·같은 캐릭터 자리·게임의 확대입니다. 그 위에 예고하는 근접·돌진 몹, 서 있는 사수·침식술사·엘리트,
//   침식 제단, 황금 상자(모형), 침식된 칸, 구슬을 놓습니다. 보스 방 = 할퀴기를 예고하는 용, 정비소 = 상인 둘·허수아비·캐릭터 거치대.
//   g3_<장소>_<값>_<꼬리표>.png(한 장씩), g3_<장소>_sheet_<꼬리표>.png(여덟을 한 장에)
// 재는 것(값마다. 기준색을 고를 때 쓴 방법: 같은 장면을 두 번 그려 그 물체가 덮는 픽셀의 상대 휘도를 봅니다)
//   캐릭터의 몸과 적의 몸(서 있는 사수. 보스 방은 용)이 덮는 픽셀의 휘도(어두운 10% / 중앙 / 밝은 10%), 그 픽셀의 "몸을 치웠을 때의 바닥" 휘도,
//   대비(밝은 쪽 + 0.05) ÷ (어두운 쪽 + 0.05)의 중앙값, 그리고 **바닥에 묻히는 픽셀의 비율**(대비가 1.3보다 작은 픽셀). 몸의 픽셀은 몸을 한 가지 색으로 칠해 찾습니다(외곽선은 빼고)
// signals: 진하기 100%에서도 예고와 피격이 지금만큼 보이는지(끔과 100%를 나란히): 몹의 예고(보라 림과 균열), 공격하는 순간, 맞은 순간의 흰 번쩍임, 용의 예고, 용의 빈틈 표시.
//          예고가 화면에 더한 밝기(끔과 100%에서)도 잽니다
// normals: 고양이 모델의 경계를 면의 법선과 평균한 법선으로 낸 화면(네 방향 × 80 · 100%)
// 인자를 주지 않으면 셋 다 합니다. **CONFIG.ink, 몸의 색, 모델을 고치면 다시 돌립니다**(지금 판은 v1)
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const ARGS = process.argv.slice(2);
const MODES = ["shots", "signals", "normals", "lights"];
const TAG = ARGS.find(function (a) { return MODES.indexOf(a) < 0 && a.indexOf("only=") !== 0; }) || "v1";
const WANT = MODES.filter(function (m) { return ARGS.indexOf(m) >= 0; });
const DO = function (mode) { return WANT.length === 0 || WANT.indexOf(mode) >= 0; };
const ONLY = (ARGS.find(function (a) { return a.indexOf("only=") === 0; }) || "").slice(5).split(",").filter(Boolean);   // only=blue,boss: 그 장소만
const PORT = 5199;
const SEED = 20261122;                 // 기준 화면과 같은 시드(같은 방)
const PLAYER = { x: -5, z: -3.5 };     // 기준 화면과 같은 캐릭터 자리
const PLACES = [
  { id: "blue", kind: "tower", name: "하늘색 구간" }, { id: "teal", kind: "tower", name: "청록 구간" }, { id: "green", kind: "tower", name: "초록 구간" },
  { id: "lime", kind: "tower", name: "황록 구간" }, { id: "boss", kind: "boss", name: "보스 방" }, { id: "lobby", kind: "lobby", name: "정비소" },
].filter(function (p) { return ONLY.length === 0 || ONLY.indexOf(p.id) >= 0; });
const SETS = [
  { id: "off", label: "끔(지금까지의 모습)", amount: [0, 0, 0], color: "black" },
  { id: "k60", label: "60% · 검정", amount: [0.6, 0.6, 0.6], color: "black" },
  { id: "k80", label: "80% · 검정", amount: [0.8, 0.8, 0.8], color: "black" },
  { id: "k100", label: "100% · 검정", amount: [1, 1, 1], color: "black" },
  { id: "base", label: "임시 기본값(캐릭터 80 · 적 60 · 환경 60, 검정)", amount: null, color: "black" },
  { id: "b60", label: "60% · 바이옴", amount: [0.6, 0.6, 0.6], color: "biome" },
  { id: "b80", label: "80% · 바이옴", amount: [0.8, 0.8, 0.8], color: "biome" },
  { id: "b100", label: "100% · 바이옴", amount: [1, 1, 1], color: "biome" },
];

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
    await page.waitForTimeout(1000);
    await page.addStyleTag({ content: "#devToggle, #devPanel, #hud { display: none !important; }" });
    const file = function (name) { return path.join(OUT_DIR, "g3_" + name + "_" + TAG + ".png"); };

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
    await page.evaluate(async function (args) {
      const { CONFIG } = await import("/src/config.js");
      const { game, enemies, room } = await import("/src/state.js");
      const { startRun, startBoss } = await import("/src/run.js");
      const { clearEnemies, spawnMob, spawnElite, poseSignal } = await import("/src/enemy.js");
      const { paintEnemy } = await import("/src/enemylook.js");
      const { forceBossPattern } = await import("/src/boss.js");
      const { player, playerActor, playerBodyParts, updatePlayer } = await import("/src/player.js");
      const { mouse, keys } = await import("/src/input.js");
      const { setDoorKinds, repaintRoom, collide } = await import("/src/room.js");
      const { openLobby, unsealMainGate, repaintLobby } = await import("/src/lobby.js");
      const { clearErosion, pickCells, erodeCells } = await import("/src/erosion.js");
      const { makeDropDummy } = await import("/src/drop.js");
      const { placeCenterObject, makeChestDummy } = await import("/src/chest.js");
      const sceneModule = await import("/src/scene.js");
      const { renderFrame } = await import("/src/postfx.js");
      const { updateRim } = await import("/src/rim.js");
      const { updateInk, inkInfo } = await import("/src/ink.js");
      const { debugPetsOff } = await import("/src/pet.js");
      const { freezeAllyFx } = await import("/src/allyfx.js");
      const scene = sceneModule.scene;
      const renderer = sceneModule.renderer;
      const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
      const T = window.__g3 = { actors: null, props: [] };
      CONFIG.rooms.eliteRelicChance = 0;
      debugPetsOff(true);
      freezeAllyFx(true);
      const baseAmount = Object.assign({}, CONFIG.ink.amount);

      // 캐릭터를 세우고 화면의 (nx, ny) 쪽을 조준하게 합니다(게임을 멈춘 채 updatePlayer만 돌립니다: 모델의 방향과 서 있는 자세가 맞춰집니다)
      T.face = function (nx, ny) {
        for (const code in keys) keys[code] = false;
        mouse.ndc.set(nx, ny);
        for (let i = 0; i < 30; i++) updatePlayer(1 / 60);
        mouse.ndc.set(0, 0);
      };

      // 값(SETS의 한 줄)을 넣고 지금 있는 곳의 겉모습을 다시 그립니다
      T.apply = function (set) {
        const a = set.amount || [baseAmount.ally, baseAmount.enemy, baseAmount.env];
        CONFIG.ink.enabled = true;
        CONFIG.ink.amount.ally = a[0];
        CONFIG.ink.amount.enemy = a[1];
        CONFIG.ink.amount.env = a[2];
        CONFIG.ink.color = set.color;
        if (game.phase === "lobby") repaintLobby();
        else repaintRoom();
        updateInk();
        return inkInfo();
      };

      // 장소를 놓습니다
      T.place = async function (place) {
        for (const prop of T.props) scene.remove(prop);
        T.props = [];
        game.buffs.invuln = 0;   // 무적 버프를 켜 두면 캐릭터의 몸이 흰 빛으로 맥동해서 먹 그림자가 가려집니다. 멈춘 장면에서는 맞지 않으므로 끕니다
        game.invuln = 0;
        game.time = 9999;
        if (place.kind === "tower") {
          if (!T.tower) {
            window.__reseed(args.seed);
            startRun("sword");
            clearEnemies();
            game.paused = true;
            setDoorKinds(["elite", "normal"]);
            T.tower = true;
            await wait(1700);   // 장소를 옮기는 연출이 끝나게
            player.position.set(args.player.x, 0, args.player.z);
            T.face(0, -0.6);    // 화면 아래쪽(카메라 쪽)을 봅니다: 기준 화면과 같은 방향
            // 물체를 캐릭터 둘레에 놓습니다(기둥과 벽에 걸치면 밀어냅니다)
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
          }
          // 구슬과 황금 상자(모형)는 장소마다 다시 놓습니다(상자의 재질은 만들 때의 값을 씁니다)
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
          CONFIG.env.biome = place.id;
          repaintRoom();
        } else if (place.kind === "boss") {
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
        } else {
          clearEnemies();
          clearErosion();
          game.phase = "lobby";
          game.lobbyStage = "after";
          game.gateUnsealed = false;
          game.paused = true;
          openLobby({ onExit: function () {} });
          unsealMainGate(true);
          player.position.set(0, 0, 2);
          T.face(0, -0.6);
          T.actors = null;
        }
        mouse.ndc.set(0, 0);
        return { biome: CONFIG.env.biome, enemies: enemies.length };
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
      const quant = function (list, q) { return list.length ? list[Math.min(list.length - 1, Math.floor(list.length * q))] : 0; };
      T.grabLum = function () {
        const data = grab();
        const lum = new Float32Array(data.length / 4);
        for (let i = 0; i < lum.length; i++) lum[i] = lumAt(data, i);
        return lum;
      };
      // 몸(mats: 그 몸의 재질들, holder: 숨길 물체)이 덮는 픽셀의 휘도와 그 밑의 바닥의 휘도
      const bodyStats = function (mats, holder) {
        const shown = grab();
        const keep = mats.map(function (m) { return { color: m.color.clone(), emissive: m.emissive.clone(), intensity: m.emissiveIntensity, map: m.map }; });
        for (const m of mats) { m.color.set(0x000000); m.emissive.set(0xff00ff); m.emissiveIntensity = 1; }
        const paint = grab();   // 몸을 자홍 한 색으로 칠한 화면: 몸이 덮는 픽셀을 찾습니다
        mats.forEach(function (m, i) { m.color.copy(keep[i].color); m.emissive.copy(keep[i].emissive); m.emissiveIntensity = keep[i].intensity; });
        holder.visible = false;
        const under = grab();   // 몸을 치운 화면: 그 픽셀의 바닥
        holder.visible = true;
        const body = [], floor = [], ratio = [];
        let buried = 0;
        for (let i = 0; i < paint.length / 4; i++) {
          if (!(paint[i * 4] > 200 && paint[i * 4 + 2] > 200 && paint[i * 4 + 1] < 120)) continue;
          const b = lumAt(shown, i), f = lumAt(under, i);
          const k = (Math.max(b, f) + 0.05) / (Math.min(b, f) + 0.05);
          body.push(b); floor.push(f); ratio.push(k);
          if (k < 1.3) buried += 1;
        }
        body.sort(function (p, q) { return p - q; }); floor.sort(function (p, q) { return p - q; }); ratio.sort(function (p, q) { return p - q; });
        return {
          pixels: body.length, dark: r3(quant(body, 0.1)), mid: r3(quant(body, 0.5)), bright: r3(quant(body, 0.9)),
          floor: r3(quant(floor, 0.5)), contrast: Math.round(quant(ratio, 0.5) * 100) / 100, buried: body.length ? Math.round(buried / body.length * 100) : 0,
        };
      };
      T.measure = function () {
        const out = {};
        const actor = playerActor();
        out.player = bodyStats(actor ? actor.materials : [playerBodyParts().body.material], player);
        if (T.actors) {
          const e = T.actors.idle;
          const keepSignal = e.signal, keepLevel = e.signalLevel;
          if (e.kind === "boss") poseSignal(e, "none", 0);
          out.enemy = bodyStats(e.bodyMats || [e.mat], e.group);
          if (e.kind === "boss") poseSignal(e, keepSignal, keepLevel);
        }
        grab();
        return out;
      };
      // 예고가 화면에 더한 밝기: 예고를 껐을 때와 켰을 때 달라진 픽셀
      T.signal = function () {
        const e = T.actors.windup;
        const diff = function (before, after) {
          const list = [];
          for (let i = 0; i < after.length; i++) if (Math.abs(after[i] - before[i]) > 0.01) list.push(after[i]);
          list.sort(function (p, q) { return p - q; });
          return { area: Math.round(list.length / after.length * 100000) / 1000, median: r3(quant(list, 0.5)), p90: r3(quant(list, 0.9)), max: r3(quant(list, 1)) };
        };
        const keep = e.signalLevel || 0.9;
        poseSignal(e, "none", 0);
        const calm = T.grabLum();
        poseSignal(e, "windup", 0.9);
        const windup = diff(calm, T.grabLum());
        poseSignal(e, "strike", 1);
        const strike = diff(calm, T.grabLum());
        paintEnemy(e, true, "none", 0);
        const flash = diff(calm, T.grabLum());
        poseSignal(e, "windup", keep);
        grab();
        return { windup: windup, strike: strike, flash: flash };
      };
      T.pose = function (who, signal, flash) {
        const e = T.actors[who];
        paintEnemy(e, !!flash, signal, signal === "strike" ? 1 : 0.9);
      };
      // 물체(적의 그룹이나 캐릭터)의 화면 자리
      T.screenOf = function (who) {
        const obj = who === "player" ? player : T.actors[who].group;
        const v = obj.position.clone();
        v.y = 0.9;
        v.project(sceneModule.camera);
        return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
      };
      // 용이 빈틈(공격을 끝낸 직후)이 될 때까지 돌리다가 멈춥니다
      T.bossGap = async function () {
        const boss = enemies.find(function (e) { return e.kind === "boss"; });
        game.paused = false;
        game.buffs.invuln = 9999;
        for (let i = 0; i < 600 && boss.gap !== true; i++) await wait(20);
        await wait(120);
        game.paused = true;
        game.buffs.invuln = 0;
        game.invuln = 0;
        T.face(-0.2, 0.5);
        return boss.gap === true;
      };
      T.setNormal = function (mode) { CONFIG.ink.modelNormal = mode; updateInk(); };
      T.setLight = function (index) { CONFIG.ink.light = index; updateInk(); return CONFIG.ink.lights.map(function (l) { return l.name; }); };
      // 확대를 바꿉니다(화면의 가로에 보이는 타일 수. 게임은 20)
      T.zoom = function (tiles) { CONFIG.camera.follow.viewTilesRange = [2, 40]; CONFIG.camera.follow.viewTilesAcross = tiles; sceneModule.changeViewTiles(0); };
      // 면의 법선과 평균한 법선으로 낸 화면이 얼마나 다른지: 달라진 픽셀 수 ÷ 모델이 덮는 픽셀 수(%)
      T.normalDiff = function () {
        const actor = playerActor();
        const mats = actor.materials;
        const keep = mats.map(function (m) { return { color: m.color.clone(), emissive: m.emissive.clone(), intensity: m.emissiveIntensity }; });
        for (const m of mats) { m.color.set(0x000000); m.emissive.set(0xff00ff); m.emissiveIntensity = 1; }
        const paint = grab();
        mats.forEach(function (m, i) { m.color.copy(keep[i].color); m.emissive.copy(keep[i].emissive); m.emissiveIntensity = keep[i].intensity; });
        let body = 0;
        for (let i = 0; i < paint.length / 4; i++) if (paint[i * 4] > 200 && paint[i * 4 + 2] > 200 && paint[i * 4 + 1] < 120) body += 1;
        T.setNormal("face");
        const a = T.grabLum();
        T.setNormal("smooth");
        const b = T.grabLum();
        let changed = 0;
        for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 0.02) changed += 1;
        return { body: body, changed: changed, percent: body ? Math.round(changed / body * 1000) / 10 : 0 };
      };
    }, { seed: SEED, player: PLAYER });

    const crop = async function (who, size) {
      const at = await page.evaluate(function (name) { return window.__g3.screenOf(name); }, who);
      const clip = { x: Math.round(Math.max(0, Math.min(1920 - size, at.x - size / 2))), y: Math.round(Math.max(0, Math.min(1080 - size, at.y - size / 2))), width: size, height: size };
      return page.screenshot({ type: "png", clip: clip });
    };
    const applySet = async function (set) {
      const info = await page.evaluate(function (s) { return window.__g3.apply(s); }, set);
      await page.waitForTimeout(450);
      return info;
    };
    const SET = function (id) { return SETS.find(function (s) { return s.id === id; }); };

    const lightNames = await page.evaluate(function () { return window.__g3.setLight(0); });
    const NORMAL_LIGHT = 2;   // 법선 비교를 찍을 때의 빛 방향 후보(옆)
    const signalShots = [];
    const signalRows = [];
    const lightRows = [];
    const rows = [];
    for (const place of PLACES) {
      const info = await page.evaluate(function (p) { return window.__g3.place(p); }, place);
      await page.waitForTimeout(1500);
      console.log("장소: " + place.name + " · 팔레트 " + info.biome + " · 적 " + info.enemies);

      if (DO("shots")) {
        const shots = [];
        for (const set of SETS) {
          const ink = await applySet(set);
          const buffer = await page.screenshot({ path: file(place.id + "_" + set.id), type: "png" });
          shots.push({ buffer: buffer, label: set.label });
          const m = await page.evaluate(function () { return window.__g3.measure(); });
          rows.push({ place: place, set: set, m: m, ink: ink });
        }
        await sheet(place.id + "_sheet", shots, 4, "먹 그림자 · " + place.name + ": 위 = 끔 / 60 / 80 / 100%(검정), 아래 = 임시 기본값 / 60 / 80 / 100%(바이옴)", 940);
      }

      // 예고와 피격: 끔과 100%를 나란히
      if (DO("signals") && place.kind !== "lobby" && (place.id === "blue" || place.id === "lime" || place.id === "boss")) {
        for (const id of ["off", "k100"]) {
          const set = SET(id);
          await applySet(set);
          const tail = " · " + place.name + " · " + (id === "off" ? "끔" : "100%");
          if (place.kind === "tower") {
            await page.evaluate(function () { window.__g3.pose("melee", "windup"); window.__g3.pose("lunger", "windup"); });
            await page.waitForTimeout(200);
            signalShots.push({ buffer: await crop("melee", 360), label: "근접 몹의 예고(보라 림과 균열)" + tail });
            await page.evaluate(function () { window.__g3.pose("lunger", "strike"); });
            await page.waitForTimeout(200);
            signalShots.push({ buffer: await crop("lunger", 360), label: "돌진 몹의 공격하는 순간" + tail });
            await page.evaluate(function () { window.__g3.pose("melee", "none", true); });
            await page.waitForTimeout(200);
            signalShots.push({ buffer: await crop("melee", 360), label: "맞은 순간의 흰 번쩍임" + tail });
            await page.evaluate(function () { window.__g3.pose("melee", "windup"); window.__g3.pose("lunger", "windup"); });
          } else {
            signalShots.push({ buffer: await crop("windup", 620), label: "용의 예고(할퀴기)" + tail });
            await page.evaluate(function () { window.__g3.pose("windup", "none", true); });
            await page.waitForTimeout(200);
            signalShots.push({ buffer: await crop("windup", 620), label: "용이 맞은 순간" + tail });
            await page.evaluate(function () { window.__g3.pose("windup", "windup"); });
          }
          const s = await page.evaluate(function () { return window.__g3.signal(); });
          signalRows.push({ place: place, set: set, s: s });
        }
        if (place.kind === "boss") {
          // 용의 빈틈 표시(흰 네모 테두리): 게임을 돌려 빈틈이 된 순간에 멈추고 끔과 100%를 찍습니다
          const gap = await page.evaluate(function () { return window.__g3.bossGap(); });
          for (const id of ["off", "k100"]) {
            await applySet(SET(id));
            signalShots.push({ buffer: await crop("windup", 620), label: "용의 빈틈 표시" + (gap ? "" : "(빈틈을 못 잡음)") + " · " + (id === "off" ? "끔" : "100%") });
          }
        }
      }

      // 고양이의 법선 두 가지(하늘색 구간에서만)
      if (DO("normals") && place.id === "blue") {
        const shots = [];
        await page.evaluate(function (light) { window.__g3.setLight(light); }, NORMAL_LIGHT);
        await page.evaluate(function () { window.__g3.zoom(5); });   // 가까이 당겨서 찍습니다(게임의 확대에서는 모델이 60픽셀쯤이라 차이가 안 보입니다)
        await page.waitForTimeout(1800);   // 카메라가 자리를 잡을 때까지
        const dirs = [["화면 아래쪽(카메라 쪽)", 0, -0.6], ["화면 오른쪽", 0.6, 0.05], ["화면 위쪽(뒤)", 0, 0.7], ["화면 왼쪽", -0.6, 0.05]];
        for (const amount of [0.8, 1]) {
          for (const mode of ["face", "smooth"]) {
            await applySet({ amount: [amount, amount, amount], color: "black" });
            await page.evaluate(function (m) { window.__g3.setNormal(m); }, mode);
            for (const dir of dirs) {
              await page.evaluate(function (d) { window.__g3.face(d[1], d[2]); }, dir);
              await page.waitForTimeout(220);
              shots.push({ buffer: await crop("player", 560), label: (mode === "face" ? "면의 법선" : "평균한 법선") + " · " + Math.round(amount * 100) + "% · " + dir[0] });
            }
          }
        }
        await page.evaluate(function () { window.__g3.setNormal("smooth"); window.__g3.setLight(0); window.__g3.face(0, -0.6); window.__g3.zoom(20); });
        await page.waitForTimeout(1800);
        const diffs = [];
        for (const dir of dirs) {
          await page.evaluate(function (d) { window.__g3.face(d[1], d[2]); }, dir);
          await page.waitForTimeout(200);
          const d = await page.evaluate(function () { return window.__g3.normalDiff(); });
          diffs.push(dir[0] + " " + d.percent + "%(" + d.changed + " / " + d.body + "픽셀)");
        }
        console.log("고양이의 법선 두 가지: 면의 법선과 평균한 법선으로 낸 화면에서 달라진 픽셀 ÷ 모델이 덮는 픽셀(100%, 빛 방향 \"" + lightNames[NORMAL_LIGHT] + "\"): " + diffs.join(" · "));
        await sheet("normals", shots, 4, "고양이 모델의 경계: 면의 법선(위) / 평균한 법선(아래). 80%와 100%, 네 방향. 빛 방향은 \"" + lightNames[NORMAL_LIGHT] + "\"(해 그대로면 그림자 면이 거의 보이지 않아 견줄 수 없습니다)", 440);
      }
      // 빛 방향 후보: 임시 기본값과 100%에서, 게임의 확대와 가까이 당긴 화면
      if (DO("lights") && (place.id === "blue" || place.id === "lime" || place.id === "boss" || place.id === "lobby")) {
        const wide = [], near = [];
        for (const id of ["base", "k100"]) {
          await applySet(SET(id));
          for (let i = 0; i < lightNames.length; i++) {
            await page.evaluate(function (light) { window.__g3.setLight(light); }, i);
            await page.waitForTimeout(250);
            const label = lightNames[i] + " · " + (id === "base" ? "임시 기본값" : "100%");
            wide.push({ buffer: await page.screenshot({ type: "png" }), label: label });
            lightRows.push({ place: place, label: label, m: await page.evaluate(function () { return window.__g3.measure(); }) });
            await page.evaluate(function () { window.__g3.zoom(8); });
            await page.waitForTimeout(1500);
            near.push({ buffer: await crop("player", 760), label: label });
            await page.evaluate(function () { window.__g3.zoom(20); });
            await page.waitForTimeout(1500);
          }
        }
        await page.evaluate(function () { window.__g3.setLight(0); });
        await sheet(place.id + "_lights", wide, lightNames.length, "먹 그림자의 빛 방향 후보 · " + place.name + "(게임의 확대): 위 = 임시 기본값, 아래 = 100%. 기본값은 \"해 그대로\"(지시대로)", 940);
        await sheet(place.id + "_lights_near", near, lightNames.length, "먹 그림자의 빛 방향 후보 · " + place.name + "(가까이): 위 = 임시 기본값, 아래 = 100%", 520);
      }
      await applySet(SET("base"));
    }

    if (signalShots.length > 0) await sheet("signals", signalShots, 6, "예고와 피격: 끔과 100%(검정). 림 라이트, 균열, 흰 번쩍임은 먹 그림자 위에 그대로 더해집니다", 300);

    if (rows.length > 0) {
      console.log("\n읽힘: 몸이 덮는 픽셀의 상대 휘도(어두운 10% / 중앙 / 밝은 10%) · 그 밑의 바닥(중앙) · 대비(중앙값) · 바닥에 묻히는 픽셀(대비 1.3 미만)의 비율");
      console.log("장소 | 값 | 캐릭터: 휘도 | 바닥 | 대비 | 묻힘 % | 적: 휘도 | 바닥 | 대비 | 묻힘 % | 먹색(화면의 색)");
      for (const row of rows) {
        const p = row.m.player, e = row.m.enemy;
        console.log([row.place.name, row.set.label,
          p.dark + " / " + p.mid + " / " + p.bright, p.floor, p.contrast, p.buried,
          e ? e.dark + " / " + e.mid + " / " + e.bright : "-", e ? e.floor : "-", e ? e.contrast : "-", e ? e.buried : "-",
          "#" + row.ink.seen.map(function (v) { return ("0" + Math.round(v * 255).toString(16)).slice(-2); }).join("")].join(" | "));
      }
    }
    if (lightRows.length > 0) {
      console.log("\n빛 방향 후보마다의 읽힘(같은 방법): 장소 | 빛 방향 · 값 | 캐릭터: 휘도(어두운 10% / 중앙 / 밝은 10%) | 바닥 | 대비 | 묻힘 % | 적: 휘도 | 바닥 | 대비 | 묻힘 %");
      for (const row of lightRows) {
        const p = row.m.player, e = row.m.enemy;
        console.log([row.place.name, row.label, p.dark + " / " + p.mid + " / " + p.bright, p.floor, p.contrast, p.buried,
          e ? e.dark + " / " + e.mid + " / " + e.bright : "-", e ? e.floor : "-", e ? e.contrast : "-", e ? e.buried : "-"].join(" | "));
      }
    }
    if (signalRows.length > 0) {
      console.log("\n예고가 화면에 더한 밝기(달라진 픽셀의 상대 휘도): 예고(중앙 / 상위 10% / 최대 / 화면 비율 %) · 공격하는 순간(상위 10% / 최대) · 맞은 순간(중앙 / 상위 10%)");
      for (const row of signalRows) {
        const s = row.s;
        console.log([row.place.name, row.set.label, s.windup.median + " / " + s.windup.p90 + " / " + s.windup.max + " / " + s.windup.area,
          s.strike.p90 + " / " + s.strike.max, s.flash.median + " / " + s.flash.p90].join(" | "));
      }
    }
    console.log("\n페이지 오류 " + errors.length + "건");
    for (const error of errors) console.log("  " + error);
  } finally {
    await browser.close();
    await server.close();
  }
}

main();
