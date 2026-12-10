// ─────────────────────────────────────────────
// UI 통일의 화면(게임 코드가 아닙니다. 2026-12-10. 남은 일 7번)
//
//   node tools/capture-ui.mjs <꼬리표>   → docs/style/compare/ui_<꼬리표>.png
//
// 한 장에 모읍니다:
//   (1) 시작 로비의 첫 화면: 조작 안내를 켠 것 / 숨긴 뒤(왼쪽 위의 "조작 안내 보기")
//   (2) 시계 모양 셋(지금 / 석판 틀 / 석판 틀 + 네온 선) × 평소 · 얼마 안 남았을 때 · 맞아서 깎이는 순간(3배로)
//   (3) 창 다섯(퍼크 상인, 유물 상인, 캐릭터 교체, 침식 제단, 결과 화면) × 창 재질 지금 / 석판
// 터미널에 찍는 것: 조작 안내의 자리(화면 좌표), F1과 버튼으로 끄고 켜지는지, 꺼 둔 것이 저장되는지(새로고침 뒤에도),
//   정비소와 탑에서는 뜨지 않는지, 창의 석판 그림을 언제 받는지
// **조작 안내(CONFIG.hud.guide), 시계 모양(hud.clock.looks), 창 재질(ui.stoneUi, ui/winlook.css), 석판 그림을 고치면 다시 돌립니다**
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const TAG = process.argv[2] || "v1";
const PORT = 5189;
mkdirSync(OUT_DIR, { recursive: true });

const server = await createServer({ root: ROOT, logLevel: "error", server: { port: PORT, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] });
const errors = [];
const requests = [];
try {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on("pageerror", function (error) { errors.push(String(error)); });
  page.on("console", function (m) { if (m.type() === "error") errors.push(m.text()); });
  page.on("request", function (r) { if (/\/ui\/stone_/.test(r.url())) requests.push(r.url().replace(/^.*\/ui\//, "")); });
  // 개발 스위치를 끈 주소로 엽니다(배포판의 모습: 오른쪽 위의 개발자 모드 버튼과 디버그 표시가 없습니다)
  const URL = "http://localhost:" + PORT + "/?dev=0";
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);

  const shots = {};
  const grab = async function (name, clip) {
    shots[name] = (await page.screenshot({ type: "png", clip: clip })).toString("base64");
  };
  const guide = async function () {
    return page.evaluate(async function () {
      const g = await import("/src/guide.js");
      const saved = JSON.parse(localStorage.getItem("tower-test-records-v2") || "{}");
      return Object.assign({ saved: saved.settings || null }, g.guideInfo());
    });
  };

  // ── (1) 시작 로비의 조작 안내 ─────────────────────────────────
  console.log("처음 불러온 직후에 받은 석판 그림:", requests.length ? requests.join(", ") : "없음(창을 열거나 시계 모양을 바꿀 때 받습니다)");
  let info = await guide();
  console.log("조작 안내(시작 로비, 1920 × 1080): 켜짐 " + info.enabled + " · 자리 x " + Math.round(info.rect.left) + " ~ " + Math.round(info.rect.right) + ", y " + Math.round(info.rect.top) + " ~ " + Math.round(info.rect.bottom) + " · 불투명도 " + info.opacity);
  await grab("lobbyOn");
  await page.keyboard.press("F1");
  await page.waitForTimeout(600);
  info = await guide();
  console.log("  F1을 누른 뒤: 켜짐 " + info.enabled + " · \"조작 안내 보기\" 버튼 " + info.button + " · 저장 " + JSON.stringify(info.saved));
  await grab("lobbyOff");
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  info = await guide();
  console.log("  새로고침한 뒤: 켜짐 " + info.enabled + " · 버튼 " + info.button + " (꺼진 채여야 합니다)");
  await page.click("#guideShow");
  await page.waitForTimeout(500);
  info = await guide();
  const swung = await page.evaluate(async function () { const { game } = await import("/src/state.js"); return game.attackCooldown > 0; });
  console.log("  \"조작 안내 보기\"를 누른 뒤: 켜짐 " + info.enabled + " · 저장 " + JSON.stringify(info.saved) + " · 그 클릭으로 공격이 나갔는지 " + swung);
  await page.click("#guideHide");
  await page.waitForTimeout(400);
  console.log("  판의 \"숨기기\"를 누른 뒤: 켜짐 " + (await guide()).enabled);
  await page.keyboard.press("F1");
  await page.waitForTimeout(400);
  // 캐릭터가 판 뒤로 가면 흐려지는지: 캐릭터를 판의 가운데 밑으로 옮겨 봅니다
  const faded = await page.evaluate(async function () {
    const { player } = await import("/src/player.js");
    const { lobbyStartSpot } = await import("/src/lobby.js");
    const { CONFIG } = await import("/src/config.js");
    const g = await import("/src/guide.js");
    const spot = lobbyStartSpot(), off = CONFIG.hud.guide.offset;
    const before = { x: player.position.x, z: player.position.z };
    player.position.x = spot.x + off.x + 2.5; player.position.z = spot.z + off.z + 0.6;
    await new Promise(function (r) { setTimeout(r, 700); });
    const opacity = g.guideInfo().opacity;
    player.position.x = before.x; player.position.z = before.z;
    return opacity;
  });
  console.log("  캐릭터가 판 뒤에 섰을 때의 불투명도: " + faded.toFixed(2) + " (평소 0.92)");

  // 정비소와 탑에서는 뜨지 않는지
  const elsewhere = await page.evaluate(async function () {
    const { game } = await import("/src/state.js");
    const run = await import("/src/run.js");
    const g = await import("/src/guide.js");
    const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    const out = {};
    run.startRun("sword");
    await wait(2600);
    out.tower = { phase: game.phase, guide: g.guideInfo().rect !== null, button: g.guideInfo().button };
    run.skipTower();
    await wait(3200);
    out.workshop = { phase: game.phase, stage: game.lobbyStage, guide: g.guideInfo().rect !== null, button: g.guideInfo().button };
    return out;
  });
  console.log("  탑: " + JSON.stringify(elsewhere.tower) + " · 정비소: " + JSON.stringify(elsewhere.workshop) + " (둘 다 안내도 버튼도 없어야 합니다)");

  // ── (2) 시계 모양 셋 × 상태 셋 ─────────────────────────────────
  await page.evaluate(async function () {
    const run = await import("/src/run.js");
    const { game } = await import("/src/state.js");
    run.newRun();
    run.startRun("sword");
    await new Promise(function (r) { setTimeout(r, 2800); });
    const { clearEnemies } = await import("/src/enemy.js");
    clearEnemies();
    game.paused = true;   // 시계가 흐르지 않게(시계의 그림은 멈춰 있어도 갱신됩니다)
  });
  const big = await (await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 3 })).newPage();
  big.on("pageerror", function (error) { errors.push(String(error)); });
  await big.goto(URL, { waitUntil: "networkidle" });
  await big.waitForTimeout(1200);
  await big.evaluate(async function () {
    const run = await import("/src/run.js");
    const { game } = await import("/src/state.js");
    run.startRun("sword");
    await new Promise(function (r) { setTimeout(r, 2800); });
    const { clearEnemies } = await import("/src/enemy.js");
    clearEnemies();
    game.paused = true;
    document.getElementById("toast").style.display = "none";
  });
  const looks = await big.evaluate(async function () { const { CONFIG } = await import("/src/config.js"); return Object.keys(CONFIG.hud.clock.looks).map(function (id) { return { id: id, name: CONFIG.hud.clock.looks[id].name }; }); });
  const clockClip = await big.evaluate(function () {
    const r = document.getElementById("clockArea").getBoundingClientRect();
    return { x: Math.round(r.left - 80), y: 0, width: Math.round(r.width + 160), height: Math.round(r.bottom + 14) };
  });
  const states = [
    { id: "calm", name: "평소(312초)", time: 312 },
    { id: "low", name: "얼마 안 남았을 때(24초)", time: 24 },
    { id: "hit", name: "맞아서 깎이는 순간(-15초)", time: 150, hit: 15 },
  ];
  for (const look of looks) {
    for (const state of states) {
      await big.evaluate(async function (arg) {
        const clock = await import("/src/clock.js");
        const { game } = await import("/src/state.js");
        clock.setClockLook(arg.look);
        game.time = arg.time;
        await new Promise(function (r) { setTimeout(r, 700); });   // 앞 장면의 번쩍임과 조각이 끝나기를
        if (arg.hit) {
          game.time -= arg.hit;
          game.hitLossAmount = arg.hit;
          game.hitLossSeq += 1;
          await new Promise(function (r) { setTimeout(r, 130); });
        }
      }, { look: look.id, time: state.time, hit: state.hit || 0 });
      shots["clock_" + look.id + "_" + state.id] = (await big.screenshot({ type: "png", clip: clockClip })).toString("base64");
    }
  }
  console.log("시계 모양: " + looks.map(function (l) { return l.name; }).join(" / ") + " × " + states.length + "가지 상태를 찍었습니다");
  await big.close();

  // ── (3) 창 다섯 × 창 재질 둘 ─────────────────────────────────
  await page.evaluate(async function () {
    const { game } = await import("/src/state.js");
    const { takePerk, perkById } = await import("/src/perk.js");
    const { openLobby } = await import("/src/lobby.js");
    const { resetShop } = await import("/src/shop.js");
    const { resetPicker } = await import("/src/perkpick.js");
    const run = await import("/src/run.js");
    run.newRun();
    resetShop(); resetPicker();
    game.phase = "lobby"; game.lobbyStage = "after"; game.gateUnsealed = true; game.time = 146;
    openLobby({ onExit: function () {} });
    for (const pick of [["magicBlade", 1], ["chainLightning", 0], ["execute", 2], ["rift", 0], ["dashCut", 1], ["shadowPet", 3], ["timeFreeze", 0]]) {
      const perk = perkById(pick[0]);
      if (perk) takePerk(perk, pick[1]);
    }
    game.paused = true;
  });
  await page.waitForTimeout(500);
  const closeAll = async function () {
    await page.evaluate(async function () {
      const { closeShop, resetShop } = await import("/src/shop.js");
      const { closeCharacterSelect } = await import("/src/character.js");
      const { closeAltar } = await import("/src/altar.js");
      const { hideResult } = await import("/src/hud.js");
      try { closeShop(); } catch (e) {}
      try { closeCharacterSelect(); } catch (e) {}
      try { closeAltar(); } catch (e) {}
      try { hideResult(); } catch (e) {}
      resetShop();
    });
  };
  const windows = [
    { id: "store", name: "퍼크 상인", open: async function () {
      const { openShop, debugSelect } = await import("/src/shop.js");
      openShop(function () {});
      debugSelect("magicBlade", 0);
    } },
    { id: "relic", name: "유물 상인", open: async function () { const { openRelicShop } = await import("/src/shop.js"); openRelicShop(function () {}); } },
    { id: "select", name: "캐릭터 교체", open: async function () { const { openCharacterSelect } = await import("/src/character.js"); openCharacterSelect(function () {}, {}); } },
    { id: "altar", name: "침식 제단", open: async function () { const { openAltar } = await import("/src/altar.js"); openAltar(); } },
    { id: "result", name: "결과 화면", open: async function () {
      const { showResult } = await import("/src/hud.js");
      const { loadRecords } = await import("/src/record.js");
      showResult({ win: false, failedIn: "boss", bossTried: true, character: "sword", floor: 20, timeLeft: 0, towerTimeLeft: 132, level: 9, perkCount: 11, perkPicks: 11, levelPicks: 8, elitePicks: 2, shopPicks: 1,
        relics: ["luckyDice"], relicFrom: { luckyDice: "start" }, startRelic: "luckyDice", spent: { draw: 15, upgrade: 10, swap: 0, reroll: 3, relic: 30 }, bossStartTime: 74, bossPhase: 2, bossDamagePct: 61, bossErosionLoss: 12,
        burnSpent: 4, frozenTime: 6, dodges: 14 }, { unlockedNow: [], records: loadRecords() });
    } },
  ];
  const before = requests.length;
  for (const win of windows) {
    for (const material of ["now", "stone"]) {
      await page.evaluate(async function (id) { const w = await import("/src/ui/winlook.js"); w.setWindowLook(id); }, material);
      await page.evaluate(win.open);
      await page.waitForTimeout(material === "stone" ? 900 : 500);
      await grab("win_" + win.id + "_" + material);
      await closeAll();
    }
  }
  console.log("창을 여는 동안 받은 석판 그림:", requests.slice(before).join(", ") || "없음");
  // 석판일 때 창의 내용이 화면 밖으로 나가는지(1920 × 1080과 1280 × 720)
  for (const size of [[1920, 1080], [1280, 720]]) {
    await page.setViewportSize({ width: size[0], height: size[1] });
    const over = [];
    for (const win of windows) {
      await page.evaluate(async function () { const w = await import("/src/ui/winlook.js"); w.setWindowLook("stone"); });
      await page.evaluate(win.open);
      await page.waitForTimeout(350);
      const box = await page.evaluate(function () {
        const slab = Array.from(document.querySelectorAll(".winSlab")).find(function (el) { return el.offsetParent !== null && getComputedStyle(el).display !== "contents"; });
        if (!slab) return null;
        const r = slab.getBoundingClientRect();
        return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom) };
      });
      if (!box) over.push(win.name + ": 석판이 없음");
      else if (box.left < 0 || box.top < 0 || box.right > size[0] || box.bottom > size[1]) over.push(win.name + " " + JSON.stringify(box));
      await closeAll();
    }
    console.log("  " + size.join(" × ") + "에서 화면 밖으로 나간 석판: " + (over.length ? over.join(" / ") : "없음"));
  }
  await page.setViewportSize({ width: 1920, height: 1080 });

  // ── 한 장에 모으기 ─────────────────────────────────
  const img = function (name, width) { return "<img src='data:image/png;base64," + shots[name] + "' style='display:block;width:" + width + "px'>"; };
  const cell = function (label, inner) { return "<div><div style='margin:0 0 6px;color:#aab1bb'>" + label + "</div>" + inner + "</div>"; };
  const row = function (inner) { return "<div style='display:flex;gap:16px;margin-bottom:22px'>" + inner + "</div>"; };
  const head = function (text) { return "<h2 style='font-size:22px;margin:8px 0 12px'>" + text + "</h2>"; };
  let html = "<body style='margin:0;padding:18px;background:#0d0f12;color:#e9edf2;font:16px \"Malgun Gothic\",sans-serif'><div id='sheet' style='display:inline-block'>";
  html += head("1. 시작 로비의 조작 안내 (끄기: 판의 \"숨기기\" 버튼 또는 F1. 꺼 둔 것은 기억합니다)");
  html += row(cell("켬(처음 화면)", img("lobbyOn", 960)) + cell("숨긴 뒤(왼쪽 위에 \"조작 안내 보기\"만 남습니다)", img("lobbyOff", 960)));
  html += head("2. 시계 모양 후보 셋 (개발자 모드의 \"시계 모양\". 기본은 \"지금\". 3배로 찍음)");
  for (const look of looks) {
    html += row(states.map(function (state) { return cell(look.name + " · " + state.name, img("clock_" + look.id + "_" + state.id, 632)); }).join(""));
  }
  html += head("3. 창 다섯 × 창 재질 (개발자 모드의 \"창 재질\". 기본은 \"석판\")");
  for (const win of windows) {
    html += row(cell(win.name + " · 지금", img("win_" + win.id + "_now", 960)) + cell(win.name + " · 석판", img("win_" + win.id + "_stone", 960)));
  }
  html += "</div></body>";
  const sheet = await context.newPage();
  await sheet.setViewportSize({ width: 2100, height: 200 });
  await sheet.setContent(html);
  await sheet.waitForTimeout(500);
  const file = path.join(OUT_DIR, "ui_" + TAG + ".png");
  await (await sheet.$("#sheet")).screenshot({ path: file, type: "png" });
  await sheet.close();
  console.log("저장: " + path.relative(ROOT, file));
  // 가까이 보는 용도(도구를 고칠 때): 조각들을 따로도 남기려면 둘째 인자로 폴더를 줍니다
  if (process.argv[3]) {
    const { writeFileSync } = await import("node:fs");
    for (const name of Object.keys(shots)) writeFileSync(path.join(process.argv[3], "ui_" + name + ".png"), Buffer.from(shots[name], "base64"));
  }
  console.log(errors.length ? "페이지 오류 " + errors.length + "건:\n  " + errors.slice(0, 8).join("\n  ") : "페이지 오류 0건");
} finally {
  await browser.close();
  await server.close();
}
