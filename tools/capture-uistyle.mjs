// ─────────────────────────────────────────────
// UI 스타일 "시스템"의 전 / 후 화면과 측정(게임 코드가 아닙니다. 2026-12-10)
//
//   node tools/capture-uistyle.mjs <꼬리표>   → docs/style/compare/ui_<꼬리표>.png (기본 v2)
//
// 같은 장면을 스타일만 바꿔 두 번 찍습니다(1280 × 720):
//   전 = 그전의 기본(창 = 석판, 시계 = 지금, 퍼크 카드 = 석판 틀) / 후 = 시스템(지금의 기본)
// 장면: 제단의 창 셋(박스 셋, 퍼크 승급, 유물 구입), 퍼크 3택, 결과 화면, 시작 로비(조작 안내), 탑의 HUD(청록 3층, 초록 13층), 보스전의 HUD
// 터미널: 판 위의 글자의 대비(글자색 ÷ 판이 실제로 그려진 화소의 중앙값. 뒤 화면이 비친 뒤의 값), 하늘색과 레어 등급색·청록 바닥·조명색 사이의 ΔE76
// **UI 스타일(src/ui/system.css의 토큰)을 고치면 다시 돌립니다**
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const TAG = process.argv[2] || "v2";
const PORT = 5197;
const W = 1280, H = 720;
// ink를 붙이면(2026-12-10): 전 = 시스템 / 후 = 먹(카드 "먹"). 3택은 카드 "지금 모양"도 한 줄 더. 꼬리표는 v3으로: node tools/capture-uistyle.mjs v3 ink
const INK = process.argv.includes("ink");
const DUMP = (process.argv.slice(3).find(function (a) { return a.indexOf("dump=") === 0; }) || "").slice(5);   // 주면 "후"의 화면을 제 크기로 그 폴더에(눈으로 볼 때)
if (DUMP) mkdirSync(DUMP, { recursive: true });
mkdirSync(OUT_DIR, { recursive: true });

const server = await createServer({ root: ROOT, logLevel: "error", server: { port: PORT, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] });
const errors = [];
try {
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on("pageerror", function (error) { errors.push(String(error)); });
  page.on("console", function (m) { if (m.type() === "error") errors.push(m.text()); });
  await page.goto("http://localhost:" + PORT + "/?dev=0", { waitUntil: "networkidle" });
  if (INK) await page.evaluate(function () { document.documentElement.dataset.ink = "1"; });
  await page.waitForTimeout(1500);

  // 페이지에 심는 도구
  await page.evaluate(async function () {
    const { CONFIG } = await import("/src/config.js");
    const { game } = await import("/src/state.js");
    const ui = await import("/src/ui/uistyle.js");
    const clock = await import("/src/clock.js");
    const win = await import("/src/ui/winlook.js");
    const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    CONFIG.rooms.eliteRelicChance = 0;
    window.__u = {
      wait: wait,
      until: async function (test, max) { const t0 = performance.now(); while (!test() && performance.now() - t0 < (max || 10000)) await wait(100); },
      // 전 = 그전의 기본(석판 창 + 지금 시계 + 석판 카드) / 후 = 시스템
      ink: document.documentElement.dataset.ink === "1",
      cardLook: function (id) { ui.setCardLook(id); },
      style: function (which) {
        if (window.__u.ink) { ui.setUiStyle(which === "after" ? "ink" : "system"); return; }
        if (which === "after") { ui.setUiStyle("system"); return; }
        document.body.classList.remove("ui-system");
        clock.setClockLook("now");
        win.setWindowLook("stone");
      },
      perks: async function () {
        const { takePerk, perkById } = await import("/src/perk.js");
        for (const pick of [["magicBlade", 1], ["chainLightning", 0], ["execute", 2], ["rift", 0], ["dashSlash", 1], ["nimble", 0], ["sharpen", 0], ["sharpen", 2], ["vitalSpot", 3], ["quickHands", 0]]) {
          const perk = perkById(pick[0]);
          if (perk) takePerk(perk, pick[1]);
        }
      },
      // 탑의 그 층에서: 퍼크와 유물을 가지고, 경험치를 조금 얻고, 알림 글 두 줄(게임의 글 그대로)
      tower: async function (floor) {
        const run = await import("/src/run.js");
        const { takeRelic, relicById } = await import("/src/perk.js");
        const { addXp } = await import("/src/progress.js");
        const { showToast } = await import("/src/toast.js");
        run.newRun();
        await wait(400);
        run.startRun("sword");
        await window.__u.until(function () { return game.phase === "farming" && !game.paused; });
        await window.__u.perks();
        run.jumpToFloor(floor);
        await window.__u.until(function () { return game.floor === floor && !game.paused; });
        await wait(1200);
        takeRelic("thirst", { sx: 0, sy: 0 }, "elite");
        takeRelic("wideView", { sx: 0, sy: 0 }, "altar");
        addXp(31, "mid", null);
        game.time = 263;
        await wait(1600);
        showToast("유물 획득: " + relicById("thirst").name);
        showToast("유물 획득: " + relicById("wideView").name);
        await wait(500);
        game.paused = true;   // 같은 프레임을 두 번 찍게 세워 둡니다
        await wait(200);
      },
    };
  });

  const pairs = [];   // { name, before, after }
  const measures = [];
  const shoot = async function () { return (await page.screenshot({ type: "png" })).toString("base64"); };
  // 판 위의 글자의 대비: 요소의 글자색과, 그 요소(또는 판)의 자리의 화소 중앙값
  const contrast = async function (label, shot, items) {
    const rows = await page.evaluate(async function (arg) {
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
        const text = document.querySelector(item.text);
        const panel = document.querySelector(item.panel || item.text);
        if (!text || !panel) { out.push({ name: item.name, missing: true }); continue; }
        let r = panel.getBoundingClientRect();
        if (item.strip) r = { left: r.left + 6, top: r.top + r.height / 2 - 8, width: 24, height: 16 };   // 붓 자국의 가장 진한 곳(왼쪽 끝. 글자가 없는 자리)
        if (r.width < 2 || r.height < 2) { out.push({ name: item.name, missing: true }); continue; }
        const data = ctx.getImageData(Math.max(0, Math.round(r.left)), Math.max(0, Math.round(r.top)), Math.round(r.width), Math.round(r.height)).data;
        const values = [];
        for (let i = 0; i < data.length; i += 4) values.push(lum(data[i], data[i + 1], data[i + 2]));
        values.sort(function (a, b) { return a - b; });
        const back = values[Math.floor(values.length / 2)], backHigh = values[Math.floor(values.length * 0.9)];
        const m = getComputedStyle(text).color.match(/[\d.]+/g).map(Number);
        const ink = lum(m[0], m[1], m[2]);
        out.push({ name: item.name, color: getComputedStyle(text).color, ratio: (Math.max(ink, back) + 0.05) / (Math.min(ink, back) + 0.05), worst: (Math.max(ink, backHigh) + 0.05) / (Math.min(ink, backHigh) + 0.05) });
      }
      return out;
    }, { shot: shot, items: items });
    for (const row of rows) measures.push(Object.assign({ scene: label }, row));
  };
  const pair = async function (name, items) {
    await page.evaluate(function () { window.__u.style("before"); });
    await page.waitForTimeout(700);
    const before = await shoot();
    await page.evaluate(function () { window.__u.style("after"); });
    await page.waitForTimeout(500);
    const after = await shoot();
    pairs.push({ name: name, before: before, after: after, labels: INK ? ["시스템", "먹"] : ["전", "후"] });
    if (DUMP) writeFileSync(path.join(DUMP, "after_" + pairs.length + ".png"), Buffer.from(after, "base64"));
    if (items) await contrast(name, after, items);
    console.log("찍음: " + name);
  };

  // ── 시작 로비(조작 안내) ──
  await page.evaluate(async function () { const g = await import("/src/guide.js"); g.setGuide(true); });
  await page.waitForTimeout(800);
  await pair("시작 로비(조작 안내, 위쪽의 장소 문구)", [
    { name: "조작 안내의 글", text: "#guide", panel: "#guide" },
    { name: "위쪽의 장소 문구", text: "#lobbyGoal", panel: "#lobbyGoal" },
  ]);

  if (DUMP) {
    // 눈으로만 보는 장면(시트에는 넣지 않습니다): 캐릭터 교체 창, 퍼크 목록의 설명 풍선, 음량 판
    await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const { openCharacterSelect } = await import("/src/character.js");
      game.paused = true;
      openCharacterSelect(function () {}, {});
      await window.__u.wait(400);
    });
    await page.screenshot({ path: path.join(DUMP, "extra_select.png") });
    await page.evaluate(async function () { const { closeCharacterSelect } = await import("/src/character.js"); const { game } = await import("/src/state.js"); closeCharacterSelect(); game.paused = false; });
    await page.locator("#soundBtn").click();
    await page.locator(".perkRow").first().locator("span, b, div").first().hover().catch(function () {});
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(DUMP, "extra_sound.png") });
    await page.locator("#soundBtn").click();
    await page.mouse.move(4, 4);
  }

  // ── 탑의 HUD ──
  for (const scene of [[3, "탑 3층(청록)의 HUD"], [13, "탑 13층(초록)의 HUD"]]) {
    await page.evaluate(async function (floor) { await window.__u.tower(floor); }, scene[0]);
    await pair(scene[1], [
      { name: "알림 글", text: ".toastLine", panel: ".toastLine" },
      { name: "퍼크 목록의 줄", text: ".perkRow", panel: ".perkRow" },
      { name: "시계의 숫자", text: "#clockNumber", panel: "#clockNumber" },
      { name: "층수 배지", text: "#clockFloor", panel: "#clockFloor" },
      { name: "경험치 막대의 글", text: "#xpArea", panel: "#xpArea" },
    ]);
    if (scene[0] === 3) {
      // ── 퍼크 3택(레어 · 전설 · 신화: 하늘색 선과 레어의 파랑이 한 화면에) ──
      await page.evaluate(async function () {
        const { game } = await import("/src/state.js");
        const { openPerkReward, debugOffer } = await import("/src/perkpick.js");
        game.picking = true; game.paused = true;
        openPerkReward({ kind: "level", level: 2, index: 1, total: 1 }, function () {});
        debugOffer([{ id: "chainLightning", rarity: 1 }, { id: "execute", rarity: 2 }, { id: "shadowPet", rarity: 3 }], "none");
        await window.__u.wait(600);
      });
      await pair("퍼크 3택(레어 · 전설 · 신화)", [
        { name: "카드의 효과문", text: "#shop .pc .pcDesc", panel: "#shop .pc .pcBody" },
        { name: "3택 창의 제목", text: "#shop h1", panel: "#shop h1" },
      ]);
      if (INK) {
        // 카드 두 가지: 먹(방금 찍은 "후") / 지금 모양
        await page.evaluate(function () { window.__u.cardLook("now"); });
        await page.waitForTimeout(500);
        const nowShot = await shoot();
        pairs.push({ name: "퍼크 3택의 카드 두 가지(먹 스타일)", before: pairs[pairs.length - 1].after, after: nowShot, labels: ["카드: 먹", "카드: 지금 모양"] });
        if (DUMP) writeFileSync(path.join(DUMP, "after_cardnow.png"), Buffer.from(nowShot, "base64"));
        await contrast("퍼크 3택(카드: 지금 모양)", nowShot, [{ name: "카드의 효과문", text: "#shop .pc .pcDesc", panel: "#shop .pc .pcBody" }]);
        await page.evaluate(function () { window.__u.cardLook("ink"); });
      }
      await page.evaluate(async function () { const { resetPicker } = await import("/src/perkpick.js"); const { game } = await import("/src/state.js"); resetPicker(); document.getElementById("shop").classList.remove("show"); game.picking = false; });
    }
  }

  // ── 결과 화면(탑 7층에서 쓰러짐) ──
  await page.evaluate(async function () {
    const { game } = await import("/src/state.js");
    const run = await import("/src/run.js");
    run.newRun();
    await window.__u.wait(400);
    run.startRun("sword");
    await window.__u.until(function () { return game.phase === "farming" && !game.paused; });
    run.jumpToFloor(7);
    await window.__u.until(function () { return game.floor === 7 && !game.paused; });
    await window.__u.wait(500);
    game.time = 0.05;
    await window.__u.until(function () { return game.phase === "result" && document.getElementById("result").classList.contains("show"); }, 15000);
    await window.__u.wait(1500);
  });
  await pair("결과 화면", [{ name: "결과 화면의 제목", text: "#resultTitle", panel: "#resultTitle" }]);

  // ── 정비소: 시간의 제단의 창 셋 ──
  await page.evaluate(async function () {
    const { game } = await import("/src/state.js");
    const run = await import("/src/run.js");
    const { openTimeAltar } = await import("/src/shop.js");
    run.newRun();
    await window.__u.wait(400);
    run.startRun("sword");
    await window.__u.until(function () { return game.phase === "farming" && !game.paused; });
    await window.__u.perks();
    run.skipTower();
    await window.__u.until(function () { return game.phase === "lobby" && game.lobbyStage === "after" && !game.paused; }, 12000);
    await window.__u.wait(1500);
    game.time = 146;
    game.paused = true;
    openTimeAltar(function () {});
    await window.__u.wait(400);
  });
  await page.mouse.move(4, 4);
  await pair("시간의 제단: 박스 셋", [
    { name: "박스의 설명 글", text: "#store .stBox .stText", panel: "#store .stBox:nth-child(2)" },
    { name: "머리의 남은 시간", text: "#store .stTime b", panel: "#store .stTime b" },
  ].concat(INK ? [
    { name: "하늘색 붓 자국(가장 진한 곳) 위의 흰 글(항목의 이름)", text: "#store .stBox.on h2", panel: "#store .stBox.on", strip: true },
    { name: "하늘색 붓 자국(가장 진한 곳) 위의 설명 글", text: "#store .stBox.on .stText", panel: "#store .stBox.on", strip: true },
    { name: "남은 시간의 큰 숫자", text: "#store .stTime .stNum", panel: "#store .stTime .stNum" },
    { name: "창의 이름", text: "#store h1", panel: "#store h1" },
  ] : []));
  await page.locator('#store .stBox[data-page="up"]').click();
  await page.mouse.move(4, 4);
  await page.waitForTimeout(500);
  await pair("시간의 제단: 퍼크 승급", [{ name: "승급 카드의 띠", text: "#store .stUpNext", panel: "#store .stUpBand" }]);
  await page.locator("#stBack").click();
  await page.waitForTimeout(200);
  await page.locator('#store .stBox[data-page="relic"]').click();
  await page.mouse.move(4, 4);
  await page.waitForTimeout(500);
  await pair("시간의 제단: 유물 구입", [{ name: "유물의 효과문", text: "#store .stRelicBox .stRelicText", panel: "#store .stRelicBox .stRelicText" }]);

  // ── 보스전의 HUD ──
  await page.evaluate(async function () {
    const { game, enemies } = await import("/src/state.js");
    const run = await import("/src/run.js");
    const { closeShop } = await import("/src/shop.js");
    closeShop();
    game.paused = false;
    game.time = 121;
    run.startBoss();
    await window.__u.until(function () { return game.phase === "boss" && !game.paused && enemies.length > 0; }, 12000);
    await window.__u.wait(2600);
    enemies[0].hp = enemies[0].maxHp * 0.72;
    await window.__u.wait(300);
    game.paused = true;
    await window.__u.wait(200);
  });
  await pair("보스전의 HUD", [
    { name: "보스 이름", text: "#bossName", panel: "#bossName" },
    { name: "시계의 숫자", text: "#clockNumber", panel: "#clockNumber" },
  ]);

  // ── 한 장으로 ──
  const sheet = await context.newPage();
  const cellW = 800;
  await sheet.setViewportSize({ width: cellW * 2 + 60, height: 900 });
  let html = '<body style="margin:0;background:#0c0d10;color:#dfe3e6;font-family:Pretendard,\'Malgun Gothic\',sans-serif;padding:16px 20px 20px">' +
    '<h1 style="font-size:22px;margin:0 0 4px">' + (INK ? "UI 스타일: 시스템 / 먹과 붓 · 1280 × 720" : "UI 스타일: 전(석판) / 후(시스템 창) · 1280 × 720") + "</h1>" +
    '<p style="margin:0 0 14px;font-size:14px;color:#9aa3aa">같은 장면을 스타일만 바꿔 찍었습니다. 글 · 배치 · 기능은 같습니다</p>';
  for (const p of pairs) {
    html += '<div style="display:flex;gap:20px;margin-bottom:14px">';
    for (const side of [["before", p.labels[0]], ["after", p.labels[1]]]) {
      html += '<figure style="margin:0"><img src="data:image/png;base64,' + p[side[0]] + '" width="' + cellW + '" style="display:block"><figcaption style="font-size:14px;padding:5px 0 0">' + side[1] + " · " + p.name + "</figcaption></figure>";
    }
    html += "</div>";
  }
  html += "</body>";
  await sheet.setContent(html);
  await sheet.waitForTimeout(600);
  const file = path.join(OUT_DIR, "ui_" + TAG + ".png");
  await sheet.screenshot({ path: file, fullPage: true });
  console.log("저장: " + file);
  await sheet.close();

  // ── 측정 ──
  console.log("\n글자의 대비(" + (INK ? "먹" : "시스템") + " 스타일. 글자색 ÷ 그 자리의 화소: 중앙값 / 밝은 쪽 10%를 바탕으로 봤을 때)");
  for (const m of measures) {
    if (m.missing) { console.log("  " + m.scene + " · " + m.name + ": 요소 없음"); continue; }
    console.log("  " + m.scene + " · " + m.name + ": " + m.ratio.toFixed(1) + " : 1 / " + m.worst.toFixed(1) + " : 1  (" + m.color + ")");
  }
  const colors = await page.evaluate(async function () {
    const { CONFIG } = await import("/src/config.js");
    const hex = function (n) { return typeof n === "number" ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : [parseInt(n.slice(1, 3), 16), parseInt(n.slice(3, 5), 16), parseInt(n.slice(5, 7), 16)]; };
    const lab = function (c) {
      const l = c.map(function (v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
      const x = (0.4124 * l[0] + 0.3576 * l[1] + 0.1805 * l[2]) / 0.95047, y = 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2], z = (0.0193 * l[0] + 0.1192 * l[1] + 0.9505 * l[2]) / 1.08883;
      const f = function (t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; };
      return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
    };
    const de = function (a, b) { const p = lab(hex(a)), q = lab(hex(b)); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
    const line = getComputedStyle(document.documentElement).getPropertyValue("--sys-line-rgb").split(",").map(function (v) { return Number(v.trim()); });
    const lineHex = "#" + line.map(function (v) { return v.toString(16).padStart(2, "0"); }).join("");
    const b = CONFIG.env.biomes;
    const out = { line: lineHex, rows: [] };
    const add = function (name, color) { out.rows.push([name, de(lineHex, color)]); };
    add("레어 등급색", CONFIG.grades[1].color);
    add("일반 등급색", CONFIG.grades[0].color);
    add("청록 구간의 조명색", b.teal.lightColor); add("청록 구간의 바닥", b.teal.floor); add("청록 구간의 빛 받은 바닥", b.teal.litColor);
    add("초록 구간의 조명색", b.green.lightColor);
    add("시작 로비(하늘색)의 조명색", b.lobby.lightColor);
    add("플레이어 편 색(민트)", CONFIG.colors.ally);
    add("VFX의 형광 시안", CONFIG.vfx.neon.hitColors.cyan.color);
    return out;
  });
  console.log("\n하늘색 " + colors.line + "과의 색 거리(ΔE76. 25 미만 헷갈림 / 25 ~ 40 주의)");
  for (const row of colors.rows) console.log("  " + row[0] + ": " + row[1].toFixed(1));
} finally {
  await browser.close();
  await server.close();
}
console.log(errors.length ? "\n페이지 오류 " + errors.length + "건:\n" + errors.slice(0, 8).join("\n") : "\n페이지 오류 0건");
