// ─────────────────────────────────────────────
// 정비소의 색(로비와 같은 파랑)과 시작 로비의 대문의 색의 전 / 후(게임 코드가 아닙니다. 2026-12-10)
//
//   node tools/capture-lobbyblue.mjs <꼬리표> [dump=<폴더>]   → docs/style/compare/lobbyblue_<꼬리표>.png (기본 v1)
//
// 같은 장면을 색만 바꿔 두 번 찍습니다(1280 × 720):
//   전 = 정비소 상아(개발자 모드의 "정비소 색: 상아") · 시작 로비의 대문 자홍(gates.main.lightBiome.start를 비움) / 후 = 지금의 기본(둘 다 로비의 파랑)
// 장면: 정비소 전체(방에 맞춘 카메라), 정비소의 제단 앞(게임의 확대), 제단의 창(박스 셋), 정비소의 대문(보스로: 바뀌지 않아야 함), 시작 로비의 대문 앞, 시작 로비 전체
// 터미널: 제단의 창의 글자의 대비(전 / 후), 장면마다의 팔레트와 대문의 빛의 색
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const TAG = (process.argv[2] && process.argv[2].indexOf("=") === -1) ? process.argv[2] : "v1";
const DUMP = (process.argv.slice(2).find(function (a) { return a.indexOf("dump=") === 0; }) || "").slice(5);
const PORT = 5200;
mkdirSync(OUT_DIR, { recursive: true });
if (DUMP) mkdirSync(DUMP, { recursive: true });

const server = await createServer({ root: ROOT, logLevel: "error", server: { port: PORT, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] });
const errors = [];
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on("pageerror", function (error) { errors.push(String(error)); });
  page.on("console", function (m) { if (m.type() === "error") errors.push(m.text()); });
  await page.goto("http://localhost:" + PORT + "/?dev=0", { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);

  await page.evaluate(async function () {
    const { CONFIG } = await import("/src/config.js");
    const { game } = await import("/src/state.js");
    const run = await import("/src/run.js");
    const lobby = await import("/src/lobby.js");
    const scene = await import("/src/scene.js");
    const { player } = await import("/src/player.js");
    const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    const until = async function (test, max) { const t0 = performance.now(); while (!test() && performance.now() - t0 < (max || 10000)) await wait(100); };
    const startBiome = CONFIG.lobby.gates.main.lightBiome.start;
    window.__b = {
      wait: wait, until: until,
      // 전 = 그전의 색(정비소 상아, 시작 로비의 대문 자홍) / 후 = 지금의 기본
      look: async function (which) {
        CONFIG.lobby.gates.main.lightBiome.start = which === "before" ? null : startBiome;
        if (game.lobbyStage === "after") lobby.setWorkshopLook(which === "before" ? "ivory" : "lobby");
        else { CONFIG.lobby.biomes.after = CONFIG.lobby.workshopLooks[which === "before" ? "ivory" : "lobby"].biome; lobby.repaintLobby(); }
        await wait(500);
      },
      stand: async function (x, z) { game.paused = false; player.position.set(x, 0, z); await wait(900); },
      roomView: async function (on) {
        if (on) { while (!scene.isRoomFraming()) scene.cycleCamera("framing"); }
        else { while (scene.isRoomFraming()) scene.cycleCamera("framing"); }
        await wait(500);
      },
      spots: function () { return lobby.lobbySpots(); },
      state: function () { return { stage: game.lobbyStage, biome: CONFIG.env.biome, light: CONFIG.env.biomes[CONFIG.env.biome].lightColor.toString(16), look: lobby.workshopLookId(), labels: lobby.lobbyLabels() }; },
      toWorkshop: async function () {
        run.startRun("sword");
        await until(function () { return game.phase === "farming" && !game.paused; });
        run.skipTower();
        await until(function () { return game.phase === "lobby" && game.lobbyStage === "after" && !game.paused; }, 12000);
        await until(function () { return game.gateUnsealed; }, 6000);
        await wait(1500);
        game.time = 146;
      },
    };
  });

  const pairs = [];
  const shoot = async function () { return (await page.screenshot({ type: "png" })).toString("base64"); };
  const pair = async function (name, measure) {
    const out = { name: name };
    for (const which of ["before", "after"]) {
      await page.evaluate(async function (w) { await window.__b.look(w); }, which);
      out[which] = await shoot();
      out[which + "State"] = await page.evaluate(function () { return window.__b.state(); });
      if (measure) out[which + "Contrast"] = await measure(out[which]);
      if (DUMP) writeFileSync(path.join(DUMP, "lobbyblue_" + (pairs.length + 1) + "_" + which + ".png"), Buffer.from(out[which], "base64"));
    }
    pairs.push(out);
    console.log("찍음: " + name + " · 전 = " + out.beforeState.biome + "(" + out.beforeState.light + ") / 후 = " + out.afterState.biome + "(" + out.afterState.light + ")");
  };
  // 판 위의 글자의 대비(글자색 ÷ 그 자리의 화소의 중앙값)
  const contrast = function (items) {
    return async function (shot) {
      return await page.evaluate(async function (arg) {
        const image = new Image();
        await new Promise(function (r) { image.onload = r; image.src = "data:image/png;base64," + arg.shot; });
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(image, 0, 0);
        const lin = function (v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
        const lum = function (r, g, b) { return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); };
        const out = [];
        for (const item of arg.items) {
          const text = document.querySelector(item.text), panel = document.querySelector(item.panel || item.text);
          if (!text || !panel) continue;
          const r = panel.getBoundingClientRect();
          const data = ctx.getImageData(Math.max(0, Math.round(r.left)), Math.max(0, Math.round(r.top)), Math.max(1, Math.round(r.width)), Math.max(1, Math.round(r.height))).data;
          const values = [];
          for (let i = 0; i < data.length; i += 4) values.push(lum(data[i], data[i + 1], data[i + 2]));
          values.sort(function (a, b) { return a - b; });
          const back = values[Math.floor(values.length / 2)];
          const m = getComputedStyle(text).color.match(/[\d.]+/g).map(Number);
          const ink = lum(m[0], m[1], m[2]);
          out.push(item.name + " " + ((Math.max(ink, back) + 0.05) / (Math.min(ink, back) + 0.05)).toFixed(1) + " : 1");
        }
        return out.join(" · ");
      }, { shot: shot, items: items });
    };
  };

  // ── 시작 로비 ──
  await page.evaluate(async function () { await window.__b.roomView(true); });
  await pair("시작 로비 전체(대문 = 탑 1층으로 가는 문)");
  await page.evaluate(async function () { await window.__b.roomView(false); const s = window.__b.spots(); await window.__b.stand(s.mainGate.x, s.mainGate.z + 5); });
  await pair("시작 로비의 대문 앞");

  // ── 정비소 ──
  await page.evaluate(async function () { await window.__b.toWorkshop(); await window.__b.roomView(true); });
  await pair("정비소 전체");
  await page.evaluate(async function () { await window.__b.roomView(false); const s = window.__b.spots(); await window.__b.stand(s.timeAltar.x, s.timeAltar.z + 1.5); });
  await pair("정비소: 시간의 제단 앞");
  await page.evaluate(async function () { const s = window.__b.spots(); await window.__b.stand(s.mainGate.x, s.mainGate.z + 5); });
  await pair("정비소의 대문 앞(보스로 가는 문: 그대로 자홍)");
  await page.evaluate(async function () {
    const { game } = await import("/src/state.js");
    const { openTimeAltar } = await import("/src/shop.js");
    const s = window.__b.spots();
    await window.__b.stand(s.timeAltar.x, s.timeAltar.z + 1.5);
    game.paused = true;
    openTimeAltar(function () {});
    await window.__b.wait(500);
  });
  await page.mouse.move(4, 4);
  await pair("정비소: 시간의 제단의 창", contrast([
    { name: "박스의 설명 글", text: "#store .stBox .stText", panel: "#store .stBox:nth-child(2)" },
    { name: "창의 이름", text: "#store h1", panel: "#store .stHead" },
    { name: "아래의 안내 글", text: "#store .stSummary", panel: "#store .stSummary" },
    { name: "오른쪽 아래의 남은 시간", text: "#lobbyWallet", panel: "#lobbyWallet" },
    { name: "퍼크 목록의 줄", text: ".perkRow", panel: ".perkRow" },
  ]));
  const windowPair = pairs[pairs.length - 1];
  console.log("\n제단의 창의 글자의 대비(글자색 ÷ 그 자리의 화소의 중앙값)");
  console.log("  전(상아): " + windowPair.beforeContrast);
  console.log("  후(파랑): " + windowPair.afterContrast);

  // ── 한 장으로 ──
  const sheet = await context.newPage();
  const cw = 800;
  await sheet.setViewportSize({ width: cw * 2 + 60, height: 900 });
  let html = '<body style="margin:0;background:#0c0d10;color:#dfe3e6;font-family:Pretendard,\'Malgun Gothic\',sans-serif;padding:16px 20px 20px">' +
    '<h1 style="font-size:22px;margin:0 0 4px">정비소의 색과 시작 로비의 대문: 전 / 후 · 1280 × 720</h1>' +
    '<p style="margin:0 0 14px;font-size:14px;color:#9aa3aa">전 = 정비소 상아 · 시작 로비의 대문 자홍 / 후 = 둘 다 로비의 파랑(정비소의 보스 대문은 그대로 자홍). 배치 · 기능 · 수치는 같습니다</p>';
  for (const p of pairs) {
    html += '<div style="display:flex;gap:20px;margin-bottom:14px">';
    for (const side of [["before", "전"], ["after", "후"]]) {
      html += '<figure style="margin:0"><img src="data:image/png;base64,' + p[side[0]] + '" width="' + cw + '" style="display:block"><figcaption style="font-size:14px;padding:5px 0 0">' + side[1] + " · " + p.name + "</figcaption></figure>";
    }
    html += "</div>";
  }
  html += "</body>";
  await sheet.setContent(html);
  await sheet.waitForTimeout(600);
  const file = path.join(OUT_DIR, "lobbyblue_" + TAG + ".png");
  await sheet.screenshot({ path: file, fullPage: true });
  console.log("저장: " + file);
  await sheet.close();
} finally {
  await browser.close();
  await server.close();
}
console.log(errors.length ? "페이지 오류 " + errors.length + "건:\n" + errors.slice(0, 8).join("\n") : "페이지 오류 0건");
