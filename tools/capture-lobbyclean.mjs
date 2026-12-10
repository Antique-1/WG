// ─────────────────────────────────────────────
// 로비·정비소 정리의 전 / 후 화면(게임 코드가 아닙니다. 2026-12-10)
//
//   node tools/capture-lobbyclean.mjs <꼬리표> save=<폴더>   고치기 전: 찍은 것과 잰 값을 폴더에 남깁니다
//   node tools/capture-lobbyclean.mjs <꼬리표> with=<폴더>   고친 뒤: 폴더의 것을 "전"으로 놓고 지금과 나란히 → docs/style/compare/lobby_clean_<꼬리표>.png
//   (둘 다 주지 않으면 지금 것만 한 줄로 모읍니다)
//
// 찍는 것: 시작 로비 전체, 정비소 전체(화면에 담는 방식을 "방에 맞춤"으로 놓고)
// 터미널: 놓인 시설의 꼬리표, 그리기 호출(게임의 확대에서 시작 자리에 섰을 때)
// **lobby_clean_v1.png의 "전"은 구획 띠와 정비소의 캐릭터 거치대·안내판이 있던 때의 화면입니다: 그때만 찍을 수 있었으므로 v1을 다시 찍지 않습니다**
// (다시 돌릴 때는 꼬리표를 v2로. 로비 맵의 배치를 고치면 돌립니다)
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const TAG = process.argv[2] || "v2";
const arg = function (name) { const hit = process.argv.slice(3).find(function (a) { return a.indexOf(name + "=") === 0; }); return hit ? hit.slice(name.length + 1) : null; };
const SAVE = arg("save"), WITH = arg("with");
const PORT = 5193;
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
  const info = {};
  for (const stage of ["start", "after"]) {
    // 그 장소의 로비 맵을 놓습니다(정비소는 대문의 봉인이 풀린 뒤의 모습)
    info[stage] = await page.evaluate(async function (stage) {
      const { game } = await import("/src/state.js");
      const { openLobby, lobbyLabels } = await import("/src/lobby.js");
      const { renderer } = await import("/src/scene.js");
      game.phase = "lobby"; game.lobbyStage = stage; game.gateUnsealed = true; game.paused = false;
      if (stage === "after") game.time = 146;
      openLobby({ onExit: function () {} });
      openLobby({ onExit: function () {} });
      await new Promise(function (r) { setTimeout(r, 1200); });
      return { labels: lobbyLabels(), calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    }, stage);
    // 전체: 화면에 담는 방식을 "방에 맞춤"으로
    await page.evaluate(async function () {
      const scene = await import("/src/scene.js");
      const { repaintLobby } = await import("/src/lobby.js");
      scene.cycleCamera("framing");
      repaintLobby();
    });
    await page.waitForTimeout(900);
    shots[stage] = (await page.screenshot({ type: "png" })).toString("base64");
    await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const scene = await import("/src/scene.js");
      const { repaintLobby } = await import("/src/lobby.js");
      while (CONFIG.camera.framing !== 0) scene.cycleCamera("framing");
      repaintLobby();
    });
    await page.waitForTimeout(500);
    console.log((stage === "start" ? "시작 로비" : "정비소") + ": 꼬리표 " + JSON.stringify(info[stage].labels) + " · 그리기 호출 " + info[stage].calls + " · 삼각형 " + info[stage].triangles);
  }

  if (SAVE) {
    mkdirSync(SAVE, { recursive: true });
    for (const stage in shots) writeFileSync(path.join(SAVE, "lobbyclean_" + stage + ".png"), Buffer.from(shots[stage], "base64"));
    writeFileSync(path.join(SAVE, "lobbyclean.json"), JSON.stringify(info));
    console.log("남김: " + SAVE);
  }
  let before = null;
  if (WITH && existsSync(path.join(WITH, "lobbyclean.json"))) {
    before = { info: JSON.parse(readFileSync(path.join(WITH, "lobbyclean.json"), "utf8")), shots: {} };
    for (const stage in shots) before.shots[stage] = readFileSync(path.join(WITH, "lobbyclean_" + stage + ".png")).toString("base64");
    for (const stage in shots) console.log("  " + (stage === "start" ? "시작 로비" : "정비소") + "의 그리기 호출: " + before.info[stage].calls + " → " + info[stage].calls + " · 삼각형 " + before.info[stage].triangles + " → " + info[stage].triangles);
  }

  // 한 장에 모읍니다
  const fig = function (data, text) { return '<figure><img src="data:image/png;base64,' + data + '" width="940"><figcaption>' + text + "</figcaption></figure>"; };
  const row = function (stage, name) {
    const now = name + (before ? " · 후" : "") + ": 꼬리표 " + info[stage].labels.join(" / ") + " · 그리기 호출 " + info[stage].calls;
    return "<div class=r>" + (before ? fig(before.shots[stage], name + " · 전: 꼬리표 " + before.info[stage].labels.join(" / ") + " · 그리기 호출 " + before.info[stage].calls) : "") + fig(shots[stage], now) + "</div>";
  };
  const html = "<style>body{margin:0;background:#0b0d12;color:#cfd6dc;font:15px 'Malgun Gothic',sans-serif;padding:14px}h1{font-size:19px;margin:0 0 10px}.r{display:flex;gap:14px;margin-bottom:14px}figure{margin:0}figcaption{margin-top:5px;color:#9aa4ad}img{display:block}</style>" +
    "<h1>로비·정비소 정리: 홀을 가로지르던 구획 띠를 지우고, 정비소에서 캐릭터 거치대와 안내판을 뺌(방 전체가 보이게 맞춘 카메라)</h1>" + row("start", "시작 로비") + row("after", "정비소");
  const sheet = await context.newPage();
  await sheet.setViewportSize({ width: before ? 1924 : 970, height: 800 });
  await sheet.setContent(html);
  await sheet.waitForTimeout(300);
  const out = path.join(OUT_DIR, "lobby_clean_" + TAG + ".png");
  if (!SAVE) {
    await sheet.screenshot({ path: out, fullPage: true });
    console.log("저장: " + path.relative(ROOT, out));
  }
  console.log("페이지 오류 " + errors.length + "건" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
} finally {
  await browser.close();
  await server.close();
}
