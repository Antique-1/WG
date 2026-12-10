// ─────────────────────────────────────────────
// 정비소의 "시간의 제단"의 화면(게임 코드가 아닙니다. 2026-12-10)
//
//   node tools/capture-altar.mjs <꼬리표>   → docs/style/compare/altar_<꼬리표>.png
//
// 한 장에 모읍니다:
//   (1) 정비소 전체(방에 맞춘 카메라): 제단의 자리, 상인 둘을 지운 자리
//   (2) 정비소에 들어선 화면(게임의 확대)과 제단 앞에 선 화면("[E] 시간의 제단")
//   (3) 제단의 창: 퍼크를 여럿 가진 상태(최고 등급과 시간이 모자란 줄이 섞이게) / 스크롤한 상태 / 시간이 거의 없을 때 / 창 재질 "지금"
// 터미널에 찍는 것: 제단의 자리와 구획 띠·시작 자리·대문과의 거리, 몸이 막히는지와 돌아서 지나가지는지, 창의 크기와 스크롤, 그리기 호출
// **제단의 자리(lobby.facilities.timeAltar)나 모델, 창의 배치(ui/store.css의 #store.altar)를 고치면 다시 돌립니다**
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
mkdirSync(OUT_DIR, { recursive: true });

const server = await createServer({ root: ROOT, logLevel: "error", server: { port: PORT, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] });
const errors = [];
try {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on("pageerror", function (error) { errors.push(String(error)); });
  page.on("console", function (m) { if (m.type() === "error") errors.push(m.text()); });
  await page.goto("http://localhost:" + PORT + "/?dev=0", { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);

  const shots = {};
  const grab = async function (name) { shots[name] = (await page.screenshot({ type: "png" })).toString("base64"); };

  // 정비소로(퍼크를 여럿 가진 상태: 신화 둘 = 최고 등급)
  const info = await page.evaluate(async function () {
    const { CONFIG } = await import("/src/config.js");
    const { game } = await import("/src/state.js");
    const { takePerk, perkById } = await import("/src/perk.js");
    const { openLobby, lobbySpots } = await import("/src/lobby.js");
    const { resetShop } = await import("/src/shop.js");
    const { resetPicker } = await import("/src/perkpick.js");
    const { modelInfo } = await import("/src/models.js");
    resetShop(); resetPicker();
    game.phase = "lobby"; game.lobbyStage = "after"; game.gateUnsealed = true; game.time = 146;
    for (const pick of [["magicBlade", 1], ["chainLightning", 0], ["execute", 3], ["rift", 0], ["dashSlash", 1], ["shadowPet", 2], ["nimble", 0], ["sharpen", 0], ["sharpen", 2], ["vitalSpot", 3], ["exploit", 1], ["quickHands", 0]]) {
      const perk = perkById(pick[0]);
      if (perk) takePerk(perk, pick[1]);
    }
    openLobby({ onExit: function () {} });
    const a = CONFIG.lobby.facilities.timeAltar;
    const lobby = CONFIG.lobby;
    return {
      altar: a, spawn: lobby.spawn.after, band: lobby.divider.z, bandWidth: CONFIG.env.edgeGlow.width, hall: lobby.size,
      spot: lobbySpots().timeAltar, model: modelInfo(a.model), owned: Object.keys(game.perks).length,
    };
  });
  await page.waitForTimeout(600);
  const a = info.altar;
  console.log("제단: 홀의 좌표 (" + a.x + ", " + a.z + ") · 몸이 막히는 범위 " + a.w + " × " + a.d + "칸(z " + (a.z - a.d / 2) + " ~ " + (a.z + a.d / 2) + ") · 꼬리표의 높이 " + a.labelHeight + "칸");
  console.log("  구획 띠 z " + (info.band - info.bandWidth / 2) + " ~ " + (info.band + info.bandWidth / 2) + " → 제단의 아래 변과의 틈 " + (info.band - info.bandWidth / 2 - (a.z + a.d / 2)).toFixed(1) + "칸");
  console.log("  정비소의 시작 자리 (" + info.spawn.x + ", " + info.spawn.z + ") → 제단의 앞까지 " + (info.spawn.z - (a.z + a.d / 2)).toFixed(1) + "칸 · 홀의 위쪽 벽(z " + (-info.hall.h / 2) + ")까지 제단의 뒤에서 " + (a.z - a.d / 2 + info.hall.h / 2).toFixed(1) + "칸");
  console.log("  모델: " + (info.model ? "삼각형 " + info.model.triangles + " · 재질 " + info.model.materials + " · 그림 " + info.model.textures : "못 불렀습니다(임시 모습)"));

  // (1) 정비소 전체: 화면에 담는 방식을 "방에 맞춤"으로
  await page.evaluate(async function () {
    const { game } = await import("/src/state.js");
    const scene = await import("/src/scene.js");
    const { repaintLobby } = await import("/src/lobby.js");
    game.paused = false;
    window.__framing = scene.cycleCamera("framing");
    repaintLobby();
  });
  await page.waitForTimeout(900);
  await grab("whole");
  await page.evaluate(async function () {
    const { CONFIG } = await import("/src/config.js");
    const scene = await import("/src/scene.js");
    const { repaintLobby } = await import("/src/lobby.js");
    while (CONFIG.camera.framing !== 0) scene.cycleCamera("framing");
    repaintLobby();
  });
  await page.waitForTimeout(900);
  // (2) 들어선 화면과 제단 앞
  await grab("enter");
  const stand = async function (x, z) {
    await page.evaluate(async function (p) { const { player } = await import("/src/player.js"); player.position.x = p.x; player.position.z = p.z; }, { x: x, z: z });
    await page.waitForTimeout(900);
  };
  await stand(info.spot.x, info.spot.z);
  const perf = await page.evaluate(async function () { const { renderer } = await import("/src/scene.js"); return renderer.info.render.calls; });
  await grab("near");

  // 몸이 막히는지: 제단의 아래에서 위로 2초 걸어 봅니다(가운데 / 옆으로 비껴서)
  const walk = async function (x) {
    await stand(x, info.spot.z + 1);
    await page.keyboard.down("KeyW");
    await page.waitForTimeout(1600);
    await page.keyboard.up("KeyW");
    return page.evaluate(async function () { const { player } = await import("/src/player.js"); return { x: +player.position.x.toFixed(2), z: +player.position.z.toFixed(2) }; });
  };
  const hallZ = info.spot.z - (a.z + a.d / 2 + 0.9);   // 홀의 좌표 → 방의 좌표
  const blocked = await walk(a.x);
  const passed = await walk(a.x + a.w / 2 + 0.8);
  console.log("  가운데로 걸어가면: 방의 좌표 z " + blocked.z + "에서 멈춤(제단의 앞 변 z " + (hallZ + a.z + a.d / 2).toFixed(2) + " + 캐릭터의 몸) · 옆으로 " + (a.w / 2 + 0.8).toFixed(1) + "칸 비껴 걸으면 z " + passed.z + "까지 지나감");
  console.log("  그리기 호출(제단 앞에 섰을 때): " + perf);

  // (3) 제단의 창
  await stand(info.spot.x, info.spot.z);
  const setTime = async function (t) {
    await page.evaluate(async function (time) { const { game } = await import("/src/state.js"); const { refreshShop } = await import("/src/shop.js"); game.time = time; refreshShop(); }, t);
    await page.waitForTimeout(250);
  };
  await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.time = 27; });
  await page.keyboard.press("KeyE");
  await page.waitForTimeout(1100);
  const box = await page.evaluate(function () {
    const store = document.getElementById("store"), scroll = store.querySelector(".stScroll"), slab = store.querySelector(".winSlab");
    const r = slab.getBoundingClientRect();
    return { open: store.classList.contains("show"), title: store.querySelector("h1").textContent, heads: Array.from(store.querySelectorAll("h2")).map(function (el) { return el.textContent; }),
      rows: store.querySelectorAll(".stRow.stUp").length, relics: store.querySelectorAll(".stRow.stRelic").length,
      slab: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)], scrollHeight: scroll.scrollHeight, clientHeight: scroll.clientHeight };
  });
  console.log("제단의 창(1920 × 1080, 퍼크 " + box.rows + "줄): 열림 " + box.open + " · \"" + box.title + "\" · 구역 " + box.heads.join(" / ") + " · 유물 " + box.relics + "줄");
  console.log("  석판 x " + box.slab[0] + " ~ " + box.slab[2] + ", y " + box.slab[1] + " ~ " + box.slab[3] + " · 구역들의 높이 " + box.scrollHeight + "픽셀 / 보이는 높이 " + box.clientHeight + "픽셀" + (box.scrollHeight > box.clientHeight ? " → 스크롤됩니다" : " → 스크롤 없이 다 보입니다"));
  await grab("win");
  await page.evaluate(function () { const s = document.querySelector("#store .stScroll"); s.scrollTop = s.scrollHeight; });
  await page.waitForTimeout(250);
  await grab("winScrolled");
  // 승급을 한 번 눌러 봅니다: 스크롤한 자리가 그대로인지
  await page.evaluate(function () { const s = document.querySelector("#store .stScroll"); s.scrollTop = Math.round((s.scrollHeight - s.clientHeight) / 2); });
  const kept = await page.evaluate(async function () {
    const s = document.querySelector("#store .stScroll");
    const before = s.scrollTop;
    const button = Array.from(document.querySelectorAll("#store .stRow.stUp button")).find(function (b) { return !b.disabled; });
    if (button) button.click();
    await new Promise(function (r) { setTimeout(r, 200); });
    const { game } = await import("/src/state.js");
    return { before: before, after: document.querySelector("#store .stScroll").scrollTop, time: game.time, lit: document.querySelectorAll("#store .stRow.lit").length };
  });
  console.log("  승급을 누른 뒤: 스크롤 " + kept.before + " → " + kept.after + " · 남은 시간 " + kept.time + "초 · 점등한 줄 " + kept.lit);
  await setTime(8);
  await page.evaluate(function () { document.querySelector("#store .stScroll").scrollTop = 0; });
  await page.waitForTimeout(700);
  await grab("winPoor");
  await setTime(27);
  await page.evaluate(async function () { const w = await import("/src/ui/winlook.js"); w.setWindowLook("now"); document.querySelector("#store .stScroll").scrollTop = 0; });
  await page.waitForTimeout(400);
  await grab("winNow");
  await page.evaluate(async function () { const w = await import("/src/ui/winlook.js"); w.setWindowLook("stone"); });
  // 작은 화면(1280 × 720)에서 석판이 화면 안에 드는지
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(400);
  const small = await page.evaluate(function () {
    const r = document.querySelector("#store .winSlab").getBoundingClientRect(), s = document.querySelector("#store .stScroll");
    return { slab: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)], scroll: s.scrollHeight > s.clientHeight, close: document.getElementById("stClose").getBoundingClientRect().bottom };
  });
  console.log("  1280 × 720: 석판 y " + small.slab[1] + " ~ " + small.slab[3] + " · 닫기 버튼의 아래 " + Math.round(small.close) + " · 스크롤 " + small.scroll);
  await page.setViewportSize({ width: 1920, height: 1080 });

  // ── 한 장에 모으기 ─────────────────────────────────
  const img = function (name, width) { return "<img src='data:image/png;base64," + shots[name] + "' style='display:block;width:" + width + "px'>"; };
  const cell = function (label, inner) { return "<div><div style='margin:0 0 6px;color:#aab1bb'>" + label + "</div>" + inner + "</div>"; };
  const row = function (inner) { return "<div style='display:flex;gap:16px;margin-bottom:22px'>" + inner + "</div>"; };
  const head = function (text) { return "<h2 style='font-size:22px;margin:8px 0 12px'>" + text + "</h2>"; };
  let html = "<body style='margin:0;padding:18px;background:#0d0f12;color:#e9edf2;font:16px \"Malgun Gothic\",sans-serif'><div id='sheet' style='display:inline-block'>";
  html += head("1. 정비소: 상인 둘 대신 홀 가운데의 \"시간의 제단\" 하나 (홀의 좌표 x " + a.x + ", z " + a.z + ")");
  html += row(cell("정비소 전체(방에 맞춘 카메라)", img("whole", 960)) + cell("제단 앞에 섰을 때(게임의 확대)", img("near", 960)));
  html += row(cell("정비소에 들어선 화면", img("enter", 960)) + cell("제단의 창 · 창 재질 \"지금\"(견주기)", img("winNow", 960)));
  html += head("2. 제단의 창: 퍼크 뽑기 / 퍼크 승급 / 유물 구입 (가진 퍼크 " + box.rows + "개. 남은 시간 27초: 비싼 유물은 시간이 모자람)");
  html += row(cell("열었을 때", img("win", 960)) + cell("아래로 스크롤했을 때", img("winScrolled", 960)));
  html += row(cell("남은 시간 8초: 살 수 있는 것이 없을 때", img("winPoor", 960)));
  html += "</div></body>";
  const sheet = await context.newPage();
  await sheet.setViewportSize({ width: 2100, height: 200 });
  await sheet.setContent(html);
  await sheet.waitForTimeout(500);
  const file = path.join(OUT_DIR, "altar_" + TAG + ".png");
  await (await sheet.$("#sheet")).screenshot({ path: file, type: "png" });
  await sheet.close();
  console.log("저장: " + path.relative(ROOT, file));
  if (process.argv[3]) {
    const { writeFileSync } = await import("node:fs");
    for (const name of Object.keys(shots)) writeFileSync(path.join(process.argv[3], "altar_" + name + ".png"), Buffer.from(shots[name], "base64"));
  }
  console.log(errors.length ? "페이지 오류 " + errors.length + "건:\n  " + errors.slice(0, 8).join("\n  ") : "페이지 오류 0건");
} finally {
  await browser.close();
  await server.close();
}
