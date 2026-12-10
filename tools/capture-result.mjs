// ─────────────────────────────────────────────
// 결과 화면의 전 / 후(게임 코드가 아닙니다. 2026-12-10)
//
//   node tools/capture-result.mjs <꼬리표> save=<폴더>   고치기 전: 찍은 것과 글을 폴더에 남깁니다
//   node tools/capture-result.mjs <꼬리표> with=<폴더>   고친 뒤: 폴더의 것을 "전"으로 놓고 지금과 나란히 → docs/style/compare/result_<꼬리표>.png
//   (둘 다 주지 않으면 지금 것만 모읍니다)
//
// 장면 셋(게임의 길 그대로: 시계가 0이 되거나 용의 체력이 0이 되어 결과 화면이 뜰 때까지 기다립니다):
//   tower  탑 7층에서 시계가 0 / boss  보스전에서 용의 체력을 62% 깎고 시계가 0 / win  용을 잡음(남은 시간 83초쯤)
// 터미널: 장면마다의 제목과 글, 줄 수
// **result_v2.png의 "전"은 통계 줄이 가득하던 때의 화면입니다: 그때만 찍을 수 있었으므로 v2를 다시 찍지 않습니다**(다시 돌릴 때는 꼬리표를 v3으로. 결과 화면을 고치면 돌립니다)
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const TAG = process.argv[2] || "v3";
const arg = function (name) { const hit = process.argv.slice(3).find(function (a) { return a.indexOf(name + "=") === 0; }); return hit ? hit.slice(name.length + 1) : null; };
const SAVE = arg("save"), WITH = arg("with");
const PORT = 5194;
const SCENES = [["tower", "탑 7층에서 쓰러짐"], ["boss", "보스전에서 쓰러짐(용의 체력을 62% 깎음)"], ["win", "클리어"]];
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
  for (const scene of SCENES) {
    const id = scene[0];
    await page.evaluate(async function (id) {
      const { CONFIG } = await import("/src/config.js");
      const { game, enemies } = await import("/src/state.js");
      const run = await import("/src/run.js");
      const { takePerk, perkById, takeRelic } = await import("/src/perk.js");
      const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
      const until = async function (test, max) { const t0 = performance.now(); while (!test() && performance.now() - t0 < max) await wait(100); };
      CONFIG.rooms.eliteRelicChance = 0;
      run.newRun();
      await wait(400);
      run.startRun("sword");
      await until(function () { return game.phase === "farming" && !game.paused; }, 8000);
      // 판에 있었을 법한 것들(그전의 결과 화면에는 이것들이 줄줄이 적혔습니다)
      for (const pick of [["magicBlade", 1], ["sharpen", 0], ["nimble", 0], ["quickHands", 2]]) takePerk(perkById(pick[0]), pick[1]);
      game.perkPicks = 4; game.levelPicks = 3; game.elitePicks = 1; game.level = 4;
      takeRelic("thirst", { sx: 0, sy: 0 }, "elite");
      if (id === "tower") {
        run.jumpToFloor(7);
        await until(function () { return game.floor === 7 && !game.paused; }, 8000);
        await wait(500);
        game.time = 0.05;
      } else {
        run.skipTower();
        await until(function () { return game.phase === "lobby" && game.lobbyStage === "after" && !game.paused; }, 10000);
        game.time = id === "win" ? 84 : 60;
        game.spent.draw = 30; game.spent.upgrade = 20; game.shopPicks = 2; game.perkPicks = 6;
        run.startBoss();
        await until(function () { return game.phase === "boss" && !game.paused && enemies.length > 0; }, 10000);
        await wait(600);
        if (id === "boss") {
          enemies[0].hp = enemies[0].maxHp * 0.38;
          await wait(300);
          game.time = 0.05;
        } else {
          enemies[0].hp = 1;
          const { damageEnemy } = await import("/src/combat.js");
          enemies[0].invulnerable = false;
          damageEnemy(enemies[0], 50, false);
        }
      }
      await until(function () { return game.phase === "result" && document.getElementById("result").classList.contains("show"); }, 15000);
      await wait(1500);
    }, id);
    info[id] = await page.evaluate(function () {
      const box = document.getElementById("result");
      const slab = box.querySelector(".winSlab");
      const lines = Array.from(box.querySelectorAll("h1, p")).filter(function (el) { return el.textContent.trim() !== "" && getComputedStyle(el).display !== "none"; }).map(function (el) { return el.textContent.trim(); });
      const r = slab.getBoundingClientRect();
      return { shown: box.classList.contains("show"), lines: lines, size: Math.round(r.width) + " × " + Math.round(r.height) };
    });
    shots[id] = (await page.screenshot({ type: "png" })).toString("base64");
    console.log(scene[1] + ": " + info[id].lines.length + "줄 · 창 " + info[id].size);
    for (const line of info[id].lines) console.log("    " + line);
  }

  if (SAVE) {
    mkdirSync(SAVE, { recursive: true });
    for (const id in shots) writeFileSync(path.join(SAVE, "result_" + id + ".png"), Buffer.from(shots[id], "base64"));
    writeFileSync(path.join(SAVE, "result.json"), JSON.stringify(info));
    console.log("남김: " + SAVE);
  } else {
    let before = null;
    if (WITH && existsSync(path.join(WITH, "result.json"))) {
      before = { info: JSON.parse(readFileSync(path.join(WITH, "result.json"), "utf8")), shots: {} };
      for (const id in shots) before.shots[id] = readFileSync(path.join(WITH, "result_" + id + ".png")).toString("base64");
    }
    const fig = function (data, text) { return '<figure><img src="data:image/png;base64,' + data + '" width="940"><figcaption>' + text + "</figcaption></figure>"; };
    let rows = "";
    for (const scene of SCENES) {
      const id = scene[0];
      rows += "<div class=r>" + (before ? fig(before.shots[id], scene[1] + " · 전: " + before.info[id].lines.length + "줄") : "") + fig(shots[id], scene[1] + (before ? " · 후: " : ": ") + info[id].lines.length + "줄") + "</div>";
    }
    const html = "<style>body{margin:0;background:#0b0d12;color:#cfd6dc;font:15px 'Malgun Gothic',sans-serif;padding:14px}h1{font-size:19px;margin:0 0 10px}.r{display:flex;gap:14px;margin-bottom:14px}figure{margin:0}figcaption{margin-top:5px;color:#9aa4ad}img{display:block}</style>" +
      "<h1>결과 화면 줄이기: 필수 정보만(쓰러진 곳 + 보스에게 준 피해 / 클리어 + 남은 시간)</h1>" + rows;
    const sheet = await context.newPage();
    await sheet.setViewportSize({ width: before ? 1924 : 970, height: 800 });
    await sheet.setContent(html);
    await sheet.waitForTimeout(300);
    const out = path.join(OUT_DIR, "result_" + TAG + ".png");
    await sheet.screenshot({ path: out, fullPage: true });
    console.log("저장: " + path.relative(ROOT, out));
  }
  console.log("페이지 오류 " + errors.length + "건" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
} finally {
  await browser.close();
  await server.close();
}
