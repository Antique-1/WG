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
        await until(function () { return st.statueInfo().count >= 2; }, 8000);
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

  // v2(2026-12-10): 전(그전의 배치: 좌우 하나씩 · 3칸 · 바탕 0.5 · 불빛 없음) / 후(넷 · 1.5칸 · 바탕 0.8 · 불빛 세 단계). 청록 = 넓은 방, 초록 = 좁은 방을 찾아 씁니다
  await page.evaluate(async function () {
    const { CONFIG } = await import("/src/config.js");
    const { game, room } = await import("/src/state.js");
    const run = await import("/src/run.js");
    const st = window.__s.st;
    const cfg = CONFIG.env.statue;
    const now = { tower: cfg.tower.slice(), boss: cfg.boss.slice(), gap: cfg.gap, brightness: cfg.brightness, light: cfg.light };
    window.__s.look = async function (which) {
      if (which === "before") { cfg.tower = ["hourglass", "monk"]; cfg.boss = ["dragon", "dragon"]; cfg.gap = 3; cfg.brightness = 0.5; cfg.light = "off"; }
      else { cfg.tower = now.tower.slice(); cfg.boss = now.boss.slice(); cfg.gap = now.gap; cfg.brightness = now.brightness; cfg.light = which; }
      await window.__s.wait(300);
    };
    // 그 구간(층 from ~ to)에서 가장 넓은(wide) 또는 가장 좁은 방의 층
    window.__s.pick = async function (from, to, wide) {
      if (game.phase !== "farming") { run.newRun(); await window.__s.wait(400); run.startRun("sword"); await window.__s.until(function () { return game.phase === "farming" && !game.paused; }); }
      let best = from, bestW = wide ? -1 : 1e9;
      for (let f = from; f <= to; f++) {
        run.jumpToFloor(f);
        await window.__s.until(function () { return game.floor === f && !game.paused; });
        await window.__s.wait(150);
        if (wide ? room.halfW > bestW : room.halfW < bestW) { bestW = room.halfW; best = f; }
      }
      return best;
    };
    window.__s.share = function () { return st.statueOnScreen().map(function (s) { return (s.side < 0 ? "왼쪽" : "오른쪽") + (s.z < 0 ? " 뒤 " : " 앞 ") + Math.round(s.share * 100) + "%"; }).join(" · "); };
    window.__s.count = function () { return st.statueInfo().count; };
  });
  // 불빛이 화면에 더한 밝기: 같은 장면을 불빛 없이 / 있이 찍어 달라진 화소의 상대 휘도
  const lightStat = async function (offShot, onShot) {
    return await page.evaluate(async function (arg) {
      const load = async function (b64) { const image = new Image(); await new Promise(function (r) { image.onload = r; image.src = "data:image/png;base64," + b64; });
        const canvas = document.createElement("canvas"); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight; const ctx = canvas.getContext("2d"); ctx.drawImage(image, 0, 0); return ctx.getImageData(0, 0, canvas.width, canvas.height).data; };
      const p = await load(arg.off), q = await load(arg.on);
      const lin = function (v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      const lum = function (d, i) { return 0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]); };
      const values = [];
      for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > 18) values.push(lum(q, i));
      values.sort(function (x, y) { return x - y; });
      if (!values.length) return "달라진 화소 없음";
      const avg = values.reduce(function (x, y) { return x + y; }, 0) / values.length;
      return "달라진 화소 " + (values.length / (p.length / 4) * 100).toFixed(1) + "% · 휘도 평균 " + avg.toFixed(3) + " · 밝은 쪽 5% " + values[Math.floor(values.length * 0.95)].toFixed(3) + " · 최대 " + values[values.length - 1].toFixed(3);
    }, { off: offShot, on: onShot });
  };
  const png = async function () { return (await page.screenshot({ type: "png" })).toString("base64"); };

  const tealFloor = await page.evaluate(async function () { return await window.__s.pick(2, 10, true); });
  const greenFloor = await page.evaluate(async function () { return await window.__s.pick(11, 20, false); });
  const PLACES = [[tealFloor, "탑 " + tealFloor + "층(청록 · 넓은 방)"], [greenFloor, "탑 " + greenFloor + "층(초록 · 좁은 방)"], ["boss", "보스 방"]];
  const cells = [];
  for (const place of PLACES) {
    await page.evaluate(async function (p) { await window.__s.look("weak"); await window.__s.go(p); }, place[0]);
    const row = { name: place[1], shots: [] };
    const shots = {};
    for (const which of ["before", "off", "weak", "strong"]) {
      await page.evaluate(async function (w) { await window.__s.look(w); await window.__s.stand(-0.8); }, which);
      const perf = await page.evaluate(async function () { return await window.__s.perf(); });
      shots[which] = await png();
      row.shots.push({ label: which === "before" ? "전(둘 · 3칸 · 바탕 0.5)" : "후 · 불빛 " + { off: "꺼짐", weak: "약하게(기본)", strong: "강하게" }[which], shot: shots[which] });
      row[which] = perf;
      if (which === "before" || which === "weak") row["share_" + which] = await page.evaluate(function () { return window.__s.share(); });
      if (DUMP) writeFileSync(path.join(DUMP, "statue2_" + place[0] + "_" + which + ".png"), Buffer.from(shots[which], "base64"));
    }
    row.weakStat = await lightStat(shots.off, shots.weak);
    row.strongStat = await lightStat(shots.off, shots.strong);
    // 가운데에 섰을 때(기본 불빛)와 석상을 끈 모습
    await page.evaluate(async function () { await window.__s.look("weak"); await window.__s.stand(0); });
    row.shareCenter = await page.evaluate(function () { return window.__s.share(); });
    const center = await png();
    row.shots.push({ label: "후 · 방의 가운데에 섰을 때(약하게)", shot: center });
    if (DUMP) writeFileSync(path.join(DUMP, "statue2_" + place[0] + "_center.png"), Buffer.from(center, "base64"));
    await page.evaluate(async function () { await window.__s.height(0); });
    row.none = await page.evaluate(async function () { return await window.__s.perf(); });
    await page.evaluate(async function () { await window.__s.height(2.5); await window.__s.roomView(true); });
    const whole = await png();
    row.shots.push({ label: "후 · 방 전체(방에 맞춘 카메라)", shot: whole });
    if (DUMP) writeFileSync(path.join(DUMP, "statue2_" + place[0] + "_room.png"), Buffer.from(whole, "base64"));
    row.info = await page.evaluate(function () { return window.__s.info(); });
    await page.evaluate(async function () { await window.__s.roomView(false); });
    cells.push(row);
    const i = row.info;
    console.log(place[1] + ": 방의 반폭 " + i.halfW + " · 반길이 " + i.halfH + " · 석상 " + i.count + "개(삼각형 " + i.triangles + ") · x ±" + Math.abs(i.spots[0].x).toFixed(1) + " · z " + Array.from(new Set(i.spots.map(function (s) { return s.z.toFixed(1); }))).join(" / ") + " · 그리는 물체 " + i.objects);
    console.log("  화면 안에 들어온 비율(왼쪽 벽 가까이): 전 = " + row.share_before);
    console.log("                                     후 = " + row.share_weak);
    console.log("  화면 안에 들어온 비율(방의 가운데):   후 = " + row.shareCenter);
    console.log("  한 프레임: 석상 없음 = 그리기 호출 " + row.none.calls + " · 삼각형 " + row.none.triangles + " / 전(둘) = " + row.before.calls + " · " + row.before.triangles + " / 후(넷 · 약하게) = " + row.weak.calls + " · " + row.weak.triangles + " / 후(강하게) = " + row.strong.calls + " · " + row.strong.triangles);
    console.log("  불빛이 더한 밝기(꺼짐과 견줌): 약하게 = " + row.weakStat + " / 강하게 = " + row.strongStat);
  }
  console.log("석상 모델의 요청: " + statueRequests.join(", "));

  // ── 한 장으로 ──
  const sheet = await context.newPage();
  const cw = 560;
  await sheet.setViewportSize({ width: cw * 6 + 16 * 5 + 40, height: 900 });
  let html = '<body style="margin:0;background:#0c0d10;color:#dfe3e6;font-family:Pretendard,\'Malgun Gothic\',sans-serif;padding:16px 20px 20px">' +
    '<h1 style="font-size:22px;margin:0 0 4px">방 바깥의 배경 석상 v2: 전 / 후(불빛 꺼짐 · 약하게 · 강하게) / 가운데에 섰을 때 / 방 전체</h1>' +
    '<p style="margin:0 0 14px;font-size:14px;color:#9aa3aa">앞의 네 칸은 캐릭터가 왼쪽 벽 가까이에 있을 때(게임의 확대). 후 = 방마다 넷 · 벽에서 1.5칸 · 바탕 벽색 × 0.8 · 발밑의 불빛. 값은 임시값</p>';
  for (const row of cells) {
    html += '<div style="display:flex;gap:16px;margin-bottom:14px">';
    for (const s of row.shots) html += '<figure style="margin:0"><img src="data:image/png;base64,' + s.shot + '" width="' + cw + '" style="display:block"><figcaption style="font-size:14px;padding:5px 0 0">' + row.name + " · " + s.label + "</figcaption></figure>";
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
