// ─────────────────────────────────────────────
// 왼쪽 아래 퍼크 목록의 화면과 가림 페이드의 확인(게임 코드가 아닙니다. 2026-12-04)
//
//   node tools/capture-perklist.mjs [꼬리표] [save=<폴더>] [with=<폴더>]   → docs/style/compare/perklist_<꼬리표>.png
//
// 퍼크를 계열 넷에 걸쳐 가진 상태(연타 5 · 강타 1 · 회피 3 · 집념 2)로 두 곳에서 찍습니다: 탑(싸우는 동안: 불투명도 0.8)과 정비소(1).
// 화면의 왼쪽 아래를 크게 자른 것과 화면 전체를 한 장에 모읍니다.
// 재는 것: 목록의 영역(hudRects.perks)과 가림 감지 영역(perksFade)의 크기, 줄의 높이,
//          캐릭터를 화면의 정해진 점들에 세웠을 때 목록이 흐려지는지(게임의 actorsOver 그대로. 목록의 불투명도도 읽습니다)
// save=<폴더>  찍은 그림과 잰 값을 그 폴더에 따로 남깁니다(고치기 전의 모습을 남겨 둘 때)
// with=<폴더>  그 폴더에 남겨 둔 것을 "전"으로 놓고 지금 것("후")과 나란히 모읍니다. 전의 영역 안에 있던 점들에서 지금도 흐려지는지 같이 봅니다
// (v1 = 2026-12-04에 목록에서 "가진 퍼크의 한 글자 칸"을 지우기 전과 후. 전의 그림은 그때만 찍을 수 있었습니다: 지금 돌리면 지금 모습만 나옵니다)
// **퍼크 목록의 겉모습(index.html의 .perkRow …, CONFIG.hud.perkList)을 고치면 다시 돌립니다**
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const args = process.argv.slice(2);
const opt = function (name) { const a = args.find(function (x) { return x.indexOf(name + "=") === 0; }); return a ? a.slice(name.length + 1) : null; };
const TAG = args.find(function (a) { return a.indexOf("=") === -1; }) || "v1";
const SAVE = opt("save");
const WITH = opt("with");
const PORT = 5195;
const SEED = 20261204;
const W = 1920, H = 1080, SCALE = 2;                       // 글자가 또렷하게 2배로 찍습니다
const CROP = { x: 0, y: H - 400, width: 620, height: 400 };   // 왼쪽 아래(화면의 점 기준)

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
  if (SAVE) mkdirSync(SAVE, { recursive: true });
  const server = await createServer({ root: ROOT, logLevel: "error", server: { port: PORT, strictPort: true } });
  await server.listen();
  const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] });
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE });
    const page = await context.newPage();
    page.on("pageerror", function (error) { errors.push(String(error)); });
    page.on("console", function (message) {
      const url = message.location().url || "";
      if (message.type() === "error" && !url.endsWith("/favicon.ico")) errors.push(message.text() + " @ " + url);
    });
    await page.addInitScript(seedRandom, SEED);
    await page.goto("http://localhost:" + PORT + "/", { waitUntil: "networkidle" });
    await page.waitForTimeout(1200);
    await page.addStyleTag({ content: "#devToggle, #devPanel, #debugInfo, #perfInfo { display: none !important; }" });

    await page.evaluate(async function (seed) {
      const { CONFIG } = await import("/src/config.js");
      const { game, enemies } = await import("/src/state.js");
      const { startRun } = await import("/src/run.js");
      const { startFloor } = await import("/src/floor.js");
      const { clearEnemies } = await import("/src/enemy.js");
      const { player, updatePlayer } = await import("/src/player.js");
      const { mouse, keys } = await import("/src/input.js");
      const { openLobby, unsealMainGate } = await import("/src/lobby.js");
      const { perkById, takePerk } = await import("/src/perk.js");
      const { hudRects, actorsOver } = await import("/src/hudlayout.js");
      const { debugPetsOff } = await import("/src/pet.js");
      const sceneModule = await import("/src/scene.js");
      const V3 = player.position.constructor;
      const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
      const T = window.__pl = {};
      CONFIG.rooms.eliteRelicChance = 0;
      debugPetsOff(true);
      const give = function () {
        game.perks = {};
        for (const pick of [["nimble", 0], ["nimble", 1], ["rollCounter", 0], ["rage", 1], ["callus", 0], ["quickHands", 1], ["chainCut", 2], ["shockwave", 0], ["magicBlade", 0], ["chainLightning", 3], ["flurry", 1]]) takePerk(perkById(pick[0]), pick[1]);
      };
      const face = function () {
        for (const code in keys) keys[code] = false;
        mouse.ndc.set(0, 0.6);
        for (let i = 0; i < 30; i++) updatePlayer(1 / 60);
        mouse.ndc.set(0, 0);
      };
      // 탑 3층(청록). 몹을 치워 방이 끝난 상태(문이 열린 뒤): 싸우는 단계 그대로이고 게임은 멈춰 있지 않습니다(목록은 "싸우는 동안"의 불투명도)
      T.tower = async function () {
        window.__reseed(seed);
        startRun("sword");
        await wait(1900);
        game.floor = 3;
        startFloor("normal");
        clearEnemies();
        game.time = 9999; game.buffs.invuln = 9999;
        give();
        game.levelPaid = game.level;
        player.position.set(0, 0, 2);
        face();
        await wait(1500);
      };
      T.workshop = async function () {
        clearEnemies();
        game.phase = "lobby"; game.lobbyStage = "after"; game.gateUnsealed = false; game.paused = false; game.time = 150;
        openLobby({ onExit: function () {} });
        unsealMainGate(true);
        give();
        player.position.set(0, 0, 4);
        face();
        await wait(1200);
      };
      const rect = function (r) { return r ? { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.right - r.left), h: Math.round(r.bottom - r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) } : null; };
      T.measure = function () {
        const list = document.getElementById("perkList");
        const rows = Array.from(list.querySelectorAll(".perkRow")).map(function (row) { const b = row.getBoundingClientRect(); return { key: row.dataset.key, w: Math.round(b.width), h: Math.round(b.height * 10) / 10 }; });
        return { perks: rect(hudRects.perks), fade: rect(hudRects.perksFade), rows: rows, opacity: Number(list.style.opacity), icons: list.querySelectorAll(".perkIcon").length,
          viewport: [window.innerWidth, window.innerHeight] };
      };
      // 화면의 점 (sx, sy)에 보이는 바닥의 자리(세계 좌표)
      T.groundAt = function (sx, sy) {
        const cam = sceneModule.camera;
        const nx = sx / window.innerWidth * 2 - 1, ny = -(sy / window.innerHeight * 2 - 1);
        const near = new V3(nx, ny, -1).unproject(cam), far = new V3(nx, ny, 1).unproject(cam);
        const d = far.sub(near);
        const t = -near.y / d.y;
        return { x: near.x + d.x * t, z: near.z + d.z * t };
      };
      // 캐릭터가 화면의 그 점에 서 있다고 할 때 목록이 가려진 것으로 치는지(게임이 쓰는 actorsOver 그대로. 캐릭터를 실제로 옮기지는 않습니다: 방 밖의 점일 수 있습니다)
      T.covered = function (sx, sy) {
        const g = T.groundAt(sx, sy);
        return actorsOver(hudRects.perksFade, new V3(g.x, 0, g.z));
      };
      T.enemies = function () { return enemies.length; };
    }, SEED);

    const E = function (fn, arg) { return page.evaluate(fn, arg); };
    const crop = async function () { return await page.screenshot({ type: "png", clip: CROP }); };
    const full = async function () { return await page.screenshot({ type: "png" }); };
    const now = { shots: {}, data: {} };

    await E(function () { return window.__pl.tower(); });
    now.shots.fight = await crop();
    now.shots.full = await full();
    now.data.fight = await E(function () { return window.__pl.measure(); });
    // 가림 감지: 목록의 세로 가운데 높이에서 가로로 20픽셀마다
    const yMid = Math.round(now.data.fight.perks.y + now.data.fight.perks.h / 2);
    const probes = [];
    for (let x = 20; x <= 640; x += 20) probes.push({ x: x, y: yMid, covered: await E(function (p) { return window.__pl.covered(p[0], p[1]); }, [x, yMid]) });
    now.data.probes = probes;

    await E(function () { return window.__pl.workshop(); });
    now.shots.lobby = await crop();
    now.data.lobby = await E(function () { return window.__pl.measure(); });
    // 계열 이름에 마우스를 올리면 뜨는 세트 보너스의 설명(남는 것)
    await page.locator("#perkList .perkFamily").first().hover();
    await page.waitForTimeout(400);
    now.shots.tip = await crop();
    await page.mouse.move(W / 2, H / 2);

    const report = function (label, d) {
      console.log(label + ": 목록 " + d.fight.perks.w + " × " + d.fight.perks.h + "픽셀(오른쪽 끝 x = " + d.fight.perks.right + ") · 가림 감지 영역 " + d.fight.fade.w + " × " + d.fight.fade.h + "(오른쪽 끝 x = " + d.fight.fade.right +
        ") · 줄의 높이 " + d.fight.rows.map(function (r) { return r.h; }).join(", ") + " · 줄의 폭 " + d.fight.rows.map(function (r) { return r.w; }).join(", ") + " · 한 글자 칸 " + d.fight.icons + "개" +
        " · 불투명도 탑 " + d.fight.opacity + " / 정비소 " + d.lobby.opacity);
      const on = d.probes.filter(function (p) { return p.covered; }).map(function (p) { return p.x; });
      console.log("  캐릭터가 목록의 높이(y = " + d.probes[0].y + ")에서 화면의 x에 서면 흐려지는 범위: " + (on.length ? on[0] + " ~ " + on[on.length - 1] + "픽셀" : "없음") + "(20픽셀마다 잼)");
    };

    if (SAVE) {
      for (const key in now.shots) writeFileSync(path.join(SAVE, "perklist_" + key + ".png"), now.shots[key]);
      writeFileSync(path.join(SAVE, "perklist.json"), JSON.stringify(now.data, null, 1));
      console.log("남겨 둠:", SAVE);
    }
    let before = null;
    if (WITH && existsSync(path.join(WITH, "perklist.json"))) {
      before = { data: JSON.parse(readFileSync(path.join(WITH, "perklist.json"), "utf8")), shots: {} };
      for (const key of ["fight", "full", "lobby", "tip"]) before.shots[key] = readFileSync(path.join(WITH, "perklist_" + key + ".png"));
      report("전", before.data);
    }
    report(before ? "후" : "지금", now.data);

    // 한 장에 모으기
    const pageB = await context.newPage();
    const img = function (buffer, width) { return "<img style='width:" + width + "px' src='data:image/png;base64," + buffer.toString("base64") + "'>"; };
    const sets = before ? [["지우기 전", before], ["지운 뒤", now]] : [["지금", now]];
    const sizeOf = function (d) { return "목록 " + d.fight.perks.w + " × " + d.fight.perks.h + "픽셀 · 가림 감지 " + d.fight.fade.w + " × " + d.fight.fade.h; };
    let html = "<style>body{margin:0;display:inline-block;background:#0d0f14;color:#e9edf2;font:15px sans-serif;padding:14px}h1{font-size:17px;margin:0 0 10px}" +
      ".g{display:grid;grid-template-columns:repeat(" + sets.length + ",auto);gap:8px 12px;width:max-content}figure{margin:0}img{display:block}figcaption{padding:4px 0 8px}</style>" +
      "<h1>왼쪽 아래 퍼크 목록: 가진 퍼크의 한 글자 칸을 지우기 전 / 뒤 (연타 5 · 강타 1 · 회피 3 · 집념 2. 화면 1920 × 1080의 왼쪽 아래 " + CROP.width + " × " + CROP.height + ")</h1><div class=g>";
    const rowOf = function (key, label, width) {
      for (const set of sets) html += "<figure>" + img(set[1].shots[key], width) + "<figcaption>" + set[0] + " · " + label + (key === "fight" ? " · " + sizeOf(set[1].data) : "") + "</figcaption></figure>";
    };
    rowOf("fight", "탑(싸우는 동안: 불투명도 0.8)", 930);
    rowOf("lobby", "정비소(불투명도 1)", 930);
    rowOf("tip", "계열 이름에 마우스를 올렸을 때(세트 보너스의 설명. 그대로)", 930);
    rowOf("full", "탑 · 화면 전체", 930);
    html += "</div>";
    await pageB.setContent(html);
    const box = await pageB.locator("body").boundingBox();
    await pageB.setViewportSize({ width: Math.ceil(box.width), height: Math.ceil(box.height) });
    const file = path.join(OUT_DIR, "perklist_" + TAG + ".png");
    await pageB.locator("body").screenshot({ path: file, type: "png", scale: "css" });
    await pageB.close();
    console.log("저장:", path.relative(ROOT, file));
    console.log("페이지 오류 " + errors.length + "건" + (errors.length ? "\n  " + errors.slice(0, 6).join("\n  ") : ""));
  } finally {
    await browser.close();
    await server.close();
  }
}

main().catch(function (error) { console.error(error); process.exit(1); });
