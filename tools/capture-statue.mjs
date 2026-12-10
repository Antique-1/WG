// ─────────────────────────────────────────────
// 방 바깥의 배경 석상의 화면과 측정(게임 코드가 아닙니다. 2026-12-10)
//
//   node tools/capture-statue.mjs <꼬리표> [dump=<폴더>]   → docs/style/compare/statue_<꼬리표>.jpg·png (기본 v1)
//
// 장소 셋(탑 3층 청록, 탑 13층 초록, 보스 방) × 칸 다섯:
//   끔 / 높이 2배 / 2.5배 / 3배(게임의 확대. 캐릭터를 왼쪽 벽 가까이에 세워 카메라가 방의 왼쪽 가장자리에 간 때) / 방 전체(방에 맞춘 카메라, 2.5배)
// 터미널: 석상의 자리와 크기, 그림자를 드리우지 않는지, 그리기 호출과 삼각형(끔 / 켬), 석상 모델을 언제 받았는지(처음 불러오기에 없는지)
// **석상의 값(CONFIG.env.statue)이나 모델을 고치면 다시 돌립니다**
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
const PORT = 5199;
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
  const statueRequests = [];
  let phase = "처음 불러오기";
  page.on("request", function (r) { if (r.url().indexOf("statue_") !== -1) statueRequests.push(phase + ": " + r.url().split("/").pop()); });
  await page.goto("http://localhost:" + PORT + "/?dev=0", { waitUntil: "networkidle" });
  await page.waitForTimeout(2500);
  console.log("처음 불러오기(시작 로비에서 2.5초)까지 받은 석상 모델: " + (statueRequests.length ? statueRequests.join(", ") : "없음"));
  phase = "탑에 들어선 뒤";

  await page.evaluate(async function () {
    const { CONFIG } = await import("/src/config.js");
    const { game, room, enemies } = await import("/src/state.js");
    const run = await import("/src/run.js");
    const st = await import("/src/statues.js");
    const scene = await import("/src/scene.js");
    const { player } = await import("/src/player.js");
    const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    const until = async function (test, max) { const t0 = performance.now(); while (!test() && performance.now() - t0 < (max || 10000)) await wait(100); };
    CONFIG.rooms.eliteRelicChance = 0;
    window.__s = {
      wait: wait, until: until, st: st,
      // 그 장소로(캐릭터를 왼쪽 벽 가까이, 방의 가운데 깊이에)
      go: async function (place) {
        game.paused = false;
        if (place === "boss") {
          run.newRun(); await wait(400);
          run.startRun("sword");
          await until(function () { return game.phase === "farming" && !game.paused; });
          run.skipTower();
          await until(function () { return game.phase === "lobby" && game.lobbyStage === "after" && !game.paused; }, 12000);
          run.startBoss();
          await until(function () { return game.phase === "boss" && !game.paused && enemies.length > 0; }, 12000);
          await wait(1500);
        } else {
          if (game.phase !== "farming") { run.newRun(); await wait(400); run.startRun("sword"); await until(function () { return game.phase === "farming" && !game.paused; }); }
          run.jumpToFloor(place);
          await until(function () { return game.floor === place && !game.paused; });
          await wait(1200);
        }
        game.time = 300;
        await until(function () { return st.statueInfo().count === 2; }, 8000);
      },
      // 캐릭터를 세우고 카메라가 따라올 때까지 기다린 뒤 세워 둡니다
      stand: async function (xRatio) {
        game.paused = false;
        player.position.set(room.halfW * xRatio, 0, 0);
        game.invuln = 99;
        await wait(900);
        game.paused = true;
        await wait(150);
      },
      height: async function (value) { if (value === 0) st.setStatues(false); else { st.setStatues(true); st.setStatueHeight(value); } await wait(250); },
      roomView: async function (on) {
        if (on) { while (!scene.isRoomFraming()) scene.cycleCamera("framing"); }
        else { while (scene.isRoomFraming()) scene.cycleCamera("framing"); }
        game.paused = false; await wait(500); game.paused = true; await wait(150);
      },
      perf: async function () {
        const { renderer } = scene;
        await wait(120);
        return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
      },
      info: function () { return Object.assign({ halfW: room.halfW, halfH: room.halfH, wall: CONFIG.env.wall.thickness, cfg: JSON.parse(JSON.stringify(CONFIG.env.statue)) }, st.statueInfo()); },
    };
  });

  const PLACES = [[3, "탑 3층(청록)"], [13, "탑 13층(초록)"], ["boss", "보스 방"]];
  const cells = [];
  for (const place of PLACES) {
    await page.evaluate(async function (p) { await window.__s.go(p); await window.__s.stand(-0.8); }, place[0]);
    const row = { name: place[1], shots: [] };
    for (const h of [0, 2, 2.5, 3]) {
      await page.evaluate(async function (h) { await window.__s.height(h); }, h);
      const perf = await page.evaluate(async function () { return await window.__s.perf(); });
      const shot = (await page.screenshot({ type: "jpeg", quality: 92 })).toString("base64");
      row.shots.push({ label: h === 0 ? "끔" : "높이 " + h + "배(화로 기둥의 " + h + "배)", shot: shot });
      if (h === 0) row.off = perf;
      if (h === 2.5) row.on = perf;
      if (DUMP) writeFileSync(path.join(DUMP, "statue_" + place[0] + "_" + String(h).replace(".", "") + ".jpg"), Buffer.from(shot, "base64"));
    }
    await page.evaluate(async function () { await window.__s.height(2.5); await window.__s.roomView(true); });
    const whole = (await page.screenshot({ type: "jpeg", quality: 92 })).toString("base64");
    row.shots.push({ label: "방 전체(방에 맞춘 카메라) · 2.5배", shot: whole });
    if (DUMP) writeFileSync(path.join(DUMP, "statue_" + place[0] + "_room.jpg"), Buffer.from(whole, "base64"));
    row.info = await page.evaluate(function () { return window.__s.info(); });
    // 오른쪽 가장자리에 갔을 때(시트에는 넣지 않고 dump에만)
    await page.evaluate(async function () { await window.__s.roomView(false); await window.__s.stand(0.8); });
    if (DUMP) await page.screenshot({ path: path.join(DUMP, "statue_" + place[0] + "_right.jpg"), type: "jpeg", quality: 92 });
    cells.push(row);
    const i = row.info;
    console.log(place[1] + ": 방의 반폭 " + i.halfW + " · 석상 " + i.count + "개(삼각형 " + i.triangles + ") · 자리 x " + i.spots.map(function (s) { return s.x.toFixed(1); }).join(" / ") +
      " · z " + i.spots[0].z + " · 배율 " + i.spots[0].scale.toFixed(2) + "(높이 " + i.spots[0].scale.toFixed(2) + "칸) · 그림자를 드리움 " + i.spots.some(function (s) { return s.castShadow; }));
    console.log("  한 프레임: 끔 = 그리기 호출 " + row.off.calls + " · 삼각형 " + row.off.triangles + " / 켬(2.5배) = " + row.on.calls + " · " + row.on.triangles +
      "  (+" + (row.on.calls - row.off.calls) + "번 · +" + (row.on.triangles - row.off.triangles) + ")");
  }
  console.log("석상 모델의 요청: " + statueRequests.join(", "));

  // ── 한 장으로 ──
  const sheet = await context.newPage();
  const cw = 640;
  await sheet.setViewportSize({ width: cw * 5 + 16 * 4 + 40, height: 900 });
  let html = '<body style="margin:0;background:#0c0d10;color:#dfe3e6;font-family:Pretendard,\'Malgun Gothic\',sans-serif;padding:16px 20px 20px">' +
    '<h1 style="font-size:22px;margin:0 0 4px">방 바깥의 배경 석상: 끔 / 높이 2 · 2.5 · 3배 / 방 전체</h1>' +
    '<p style="margin:0 0 14px;font-size:14px;color:#9aa3aa">앞의 네 칸은 게임의 확대(캐릭터가 왼쪽 벽 가까이에 있을 때). 탑 = 왼쪽 모래시계 인물상 · 오른쪽 수도자 / 보스 방 = 좌우에 용. 값은 임시값</p>';
  for (const row of cells) {
    html += '<div style="display:flex;gap:16px;margin-bottom:14px">';
    for (const s of row.shots) html += '<figure style="margin:0"><img src="data:image/jpeg;base64,' + s.shot + '" width="' + cw + '" style="display:block"><figcaption style="font-size:14px;padding:5px 0 0">' + row.name + " · " + s.label + "</figcaption></figure>";
    html += "</div>";
  }
  html += "</body>";
  await sheet.setContent(html);
  await sheet.waitForTimeout(600);
  const file = path.join(OUT_DIR, "statue_" + TAG + ".png");
  await sheet.screenshot({ path: file, fullPage: true });
  console.log("저장: " + file);
  await sheet.close();
} finally {
  await browser.close();
  await server.close();
}
console.log(errors.length ? "페이지 오류 " + errors.length + "건:\n" + errors.slice(0, 8).join("\n") : "페이지 오류 0건");
