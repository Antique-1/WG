// ─────────────────────────────────────────────
// 흐름 확인 + 스크린샷 (게임 코드가 아닙니다)
//
// 한 판의 흐름을 실제 페이지에서 끝까지 돌려 보며 단계마다 상태를 확인하고, 화면을 docs/lobby/에 찍습니다.
//   시작 로비 → 대문 → 탑(몹이 경험치 구슬을 떨어뜨리고, 방을 끝내면 오른 레벨만큼 퍼크 3택. 엘리트 방은 엘리트 3택 먼저)
//   → 20층의 문 → 정비소(남은 시간, 시간 상점: 퍼크 뽑기·리롤·등급 올리기·버리기·교체·유물, 허수아비) → 대문 → 보스 → 결과
//   유물: 엘리트의 드랍, 침식 제단의 결과, 상점에서 사기 세 경로와 HUD의 유물 줄
//   판 실패 두 가지: 탑에서 시계 0 / 보스 방에서 시계 0. 그리고 보스를 잡은 판
// (2026-11-27. B-1단계: 재화·돈·리롤권·결산 연출·엘리트의 층 건너뛰기를 없애고 경험치와 레벨업으로 바꾼 흐름에 맞춰 다시 썼습니다.
//  그전의 판은 2026-11-24의 "전투 방마다 3택 + 재화" 흐름이었습니다)
//
//   npm run lobbyshots            → 확인만. 화면은 docs/lobby/run/flow_v5_*.png(저장소에 넣지 않는 폴더. .gitignore)
//   npm run lobbyshots -- v5      → 판 번호를 주면 기록으로 남깁니다: docs/lobby/flow_v5_*.png(저장소에 들어가는 화면을 덮어씁니다)
//   npm run lobbyshots -- v6      → 판 번호를 바꿔서 찍습니다(겉모습을 바꾸기 전과 후를 견줄 때)
// (2026-12-10. 디렉터: 흐름 확인의 화면을 돌릴 때마다 커밋하지 않습니다. 55장 약 80MB가 매번 새 파일로 쌓여 저장소가 2.1GB가 됐습니다.
//  저장소의 docs/lobby/flow_v5_*.png는 마지막으로 기록해 둔 판입니다: 화면이 실제로 달라져 기록을 바꿀 때만 판 번호를 줍니다)
//
// 방법은 tools/capture-frames.mjs와 같습니다: Vite 개발 서버를 스크립트 안에서 띄우고, Playwright로 설치돼 있는 크롬을
// 화면 없이 실행합니다. 캐릭터는 자리를 직접 옮겨 놓고, 시설은 실제로 E 키를 눌러서 엽니다(카드와 버튼도 실제로 누릅니다).
// 몹은 게임의 피해 함수(combat.js의 damageEnemy)로 바로 잡고, 경험치는 필요한 만큼 게임의 함수(progress.js의 addXp)로 더합니다.
// 마지막에 "확인" 줄이 전부 통과인지와 페이지 오류가 0건인지를 봅니다.
// **흐름(run.js, floor.js), 퍼크 3택(perkpick.js), 경험치(xp.js, drop.js, xpbar.js), 로비 맵(lobby.js, shop.js, character.js)을 고치면 이것을 돌려 봅니다**
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const KEEP = !!process.argv[2];   // 판 번호를 줬으면 기록으로 남기는 실행
const OUT_DIR = KEEP ? path.join(ROOT, "docs", "lobby") : path.join(ROOT, "docs", "lobby", "run");
const VERSION = process.argv[2] || "v5";
const PORT = 5197;

const checks = [];
function check(name, ok, detail) {
  checks.push({ name: name, ok: !!ok, detail: detail });
  console.log((ok ? "  통과  " : "  실패  ") + name + (detail !== undefined ? "  → " + JSON.stringify(detail) : ""));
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
      if (url.endsWith("/favicon.ico")) return;
      if (message.type() === "error") errors.push(message.text() + " @ " + url);
    });
    // 저장된 기록이 없는 상태에서 시작합니다(마지막으로 고른 캐릭터가 없는 첫 실행)
    await page.goto("http://localhost:" + PORT + "/", { waitUntil: "networkidle" });
    await page.waitForTimeout(600);

    const shoot = async function (name) {
      const file = "flow_" + VERSION + "_" + name + ".png";
      await page.screenshot({ path: path.join(OUT_DIR, file), type: "png" });
      console.log("저장:", path.relative(ROOT, path.join(OUT_DIR, file)));
    };
    // 펫을 켜고 끕니다(pet.js의 debugPetsOff). 3택은 무작위라 그림자 펫이 우연히 뽑힐 수 있는데, 그러면 펫이 몹과 용을 때려 다른 확인의 숫자가 달라집니다.
    // 그래서 처음부터 꺼 두고, 펫을 확인하는 구간에서만 켭니다
    const petsOn = function (on) { return page.evaluate(async function (on) { const { debugPetsOff } = await import("/src/pet.js"); debugPetsOff(!on); }, on); };
    await petsOn(false);
    // 엘리트의 유물 드랍(10%)도 꺼 둡니다(D-3단계. 2026-11-29): 유물이 판의 규칙을 바꾸므로(경험치 +30%, 3택이 4장, 피격 +50% …)
    // 우연히 떨어지면 뒤의 확인의 숫자가 달라집니다. 드랍을 확인하는 구간에서만 확률을 올리고, 진짜 값은 window.__realRelicChance에 적어 둡니다
    await page.evaluate(async function () { const { CONFIG } = await import("/src/config.js"); window.__realRelicChance = CONFIG.rooms.eliteRelicChance; CONFIG.rooms.eliteRelicChance = 0; });
    // 게임 상태를 읽습니다
    const state = function () {
      return page.evaluate(async function () {
        const { CONFIG } = await import("/src/config.js");
        const { game, room, enemies } = await import("/src/state.js");
        const { getDangerTier } = await import("/src/enemy.js");
        const { dropsLeft } = await import("/src/drop.js");
        const shown = function (id) { const el = document.getElementById(id); return !!el && getComputedStyle(el).display !== "none" && el.getBoundingClientRect().width > 0; };
        const opacity = function (id) { return Number(getComputedStyle(document.getElementById(id)).opacity); };
        const { lobbyLabels } = await import("/src/lobby.js");
        const shop = document.getElementById("shop");
        const text = function (selector) { const el = shop.querySelector(selector); return el ? el.textContent : ""; };
        return {
          phase: game.phase, stage: game.lobbyStage, floor: game.floor, time: game.time,
          level: game.level, levelPaid: game.levelPaid, xp: game.xp, xpTotal: game.xpTotal, drops: dropsLeft(),
          paused: game.paused, picking: game.picking, settling: game.settling, cleared: game.cleared, character: game.character,
          perks: Object.keys(game.perks).length, perkPicks: game.perkPicks, levelPicks: game.levelPicks, elitePicks: game.elitePicks, shopPicks: game.shopPicks,
          gateUnsealed: game.gateUnsealed,
          labels: lobbyLabels(),
          relics: Object.keys(game.relics), startRelic: game.startRelic, relicFrom: Object.assign({}, game.relicFrom), startMarks: document.querySelectorAll("#relicBar .relicSlot.start").length, spent: Object.assign({}, game.spent), shopRelics: game.shopRelics ? game.shopRelics.slice() : null, bossStartTime: game.bossStartTime,
          store: document.getElementById("store").classList.contains("show"), storeText: document.getElementById("store").textContent,
          storeHeads: Array.from(document.querySelectorAll("#store h2")).map(function (el) { return el.textContent; }),
          storePerks: Array.from(document.querySelectorAll("#store .stPerk")).map(function (el) { return el.dataset.id + ":" + el.dataset.index; }),
          storeRows: Array.from(document.querySelectorAll("#store .stUpCard")).map(function (el) { return el.dataset.key; }),
          storeBoxes: Array.from(document.querySelectorAll("#store .stBox")).map(function (el) { return (el.classList.contains("on") ? "[켜짐] " : "") + el.dataset.page + ": " + Array.from(el.querySelectorAll("p")).map(function (p) { return p.textContent; }).join(" / "); }),
          storeBack: !!document.getElementById("stBack"),
          // 승급 카드마다: 이름 · 카드의 등급 · 띠의 글, 어두운 카드면 " [꺼짐]"
          storeRowText: (function () { const out = {}; for (const el of document.querySelectorAll("#store .stUpCard")) out[el.dataset.key] = el.querySelector(".pcName").textContent + " · " + el.querySelector(".pcGrade").textContent + " · " + el.querySelector(".stUpBand").textContent + (el.classList.contains("off") ? " [꺼짐]" : ""); return out; })(),
          // 유물 박스마다: 글, 어두운(산) 박스면 "[샀음] "
          storeRelicBoxes: Array.from(document.querySelectorAll("#store .stRelicBox")).map(function (el) { return (el.classList.contains("gone") ? "[샀음] " : "") + el.textContent; }),
          storeCard: (function () { const el = document.querySelector("#store .pc"); return el ? el.className : ""; })(),
          storeWhy: Array.from(document.querySelectorAll("#store .stWhy")).map(function (el) { return el.textContent; }),
          disabled: Array.from(document.querySelectorAll("#store button:disabled")).map(function (el) { return el.id; }),
          relicBar: shown("relicBar"), relicSlots: document.querySelectorAll("#relicBar .relicSlot").length,
          tip: getComputedStyle(document.getElementById("perkTip")).display !== "none" ? document.getElementById("perkTip").textContent : null,
          cardNames: Array.from(shop.querySelectorAll(".pcName")).map(function (el) { return el.textContent; }),
          cardFamilies: Array.from(shop.querySelectorAll(".pcChip")).map(function (el) { return el.textContent; }),
          rerollOff: !!(document.getElementById("shopReroll") && document.getElementById("shopReroll").disabled),
          toast: game.toast, toasts: game.toasts.map(function (t) { return t.text; }),
          toastLines: Array.from(document.querySelectorAll("#toast .toastLine:not(.out)")).map(function (el) { return el.textContent; }),
          enemies: enemies.length, kinds: enemies.map(function (e) { return e.kind; }),
          roomW: room.halfW * 2, roomH: room.halfH * 2, roomKind: game.roomKind,
          doors: room.doors.map(function (d) { return { kind: d.kind, open: d.look.open.visible, x: d.x, z: d.z }; }),
          biome: CONFIG.env.biome, tier: game.dangerTier, tierUsed: getDangerTier(),
          clock: shown("clockArea"), clockFloor: document.getElementById("clockFloor").textContent,
          goal: shown("lobbyGoal") ? document.getElementById("lobbyGoal").textContent : null,
          // 왼쪽 위의 판: 버프 줄만 남았습니다(2026-12-04. 캐릭터 줄과 "남은 적"을 없앰). status = 판이 보이는지, buff = 버프 줄의 글, statGone = 지운 요소가 없는지
          status: shown("status"), buff: document.getElementById("buffLine").textContent,
          statGone: !document.getElementById("statLine") && !document.getElementById("enemyLine"),
          xpBar: shown("xpArea"), xpLevelText: document.getElementById("xpLevel").textContent, xpGainText: document.getElementById("xpGain").textContent,
          xpText: document.getElementById("xpText").textContent, xpIgnite: document.getElementById("xpLevel").classList.contains("ignite"),
          wallet: shown("lobbyWallet") ? document.getElementById("lobbyWallet").textContent : null,
          perkList: shown("perkList") && opacity("perkList") > 0.01, perkRows: document.querySelectorAll("#perkList .perkRow").length,
          hints: !!document.getElementById("hintList"),   // 조작 안내는 2026-12-04에 없앴습니다(요소째)
          select: document.getElementById("select").classList.contains("show"),
          shop: shop.classList.contains("show"), shopTitle: text("h1"), shopStep: text(".pickStep"), shopText: shop.textContent,
          cards: shop.querySelectorAll(".pc").length, closable: !!document.getElementById("shopStart"), reroll: !!document.getElementById("shopReroll"),
          cardGrades: Array.from(shop.querySelectorAll(".pc")).map(function (el) { return Number((el.className.match(/\bg(\d)\b/) || [0, -1])[1]); }),
          cardQuick: Array.from(shop.querySelectorAll(".pc")).every(function (el) { return el.classList.contains("pcQuick"); }),
          altar: document.getElementById("altar").classList.contains("show"), altarText: document.getElementById("altar").textContent,
          confirm: document.getElementById("lobbyConfirm").classList.contains("show"),
          result: document.getElementById("result").classList.contains("show"),
          resultText: document.getElementById("resultTitle").textContent + " | " + document.getElementById("resultBody").textContent,
          // 결과 화면에 보이는 줄들(제목, 글, 아래의 R 키 안내)
          resultLines: Array.from(document.querySelectorAll("#result h1, #result p")).filter(function (el) { return el.textContent.trim() !== "" && getComputedStyle(el).display !== "none"; }).map(function (el) { return el.textContent.trim(); }),
          title: document.getElementById("stageTitle").textContent,
          fade: Number(document.getElementById("fade").style.opacity || 0),
        };
      });
    };
    const standAt = async function (x, z) {
      await page.evaluate(async function (p) {
        const { player } = await import("/src/player.js");
        player.position.set(p.x, 0, p.z);
      }, { x: x, z: z });
      await page.waitForTimeout(250);
    };
    const pressE = async function () {
      await page.keyboard.press("KeyE");
      await page.waitForTimeout(250);
    };
    // 방의 몹을 전부(또는 정해 준 종류만) 게임의 피해 함수로 잡습니다
    const killAll = async function (onlyKind) {
      await page.evaluate(async function (kind) {
        const { enemies } = await import("/src/state.js");
        const { damageEnemy } = await import("/src/combat.js");
        for (const e of enemies.slice()) if (!kind || e.kind === kind) damageEnemy(e, 999999, false);
      }, onlyKind || null);
      await page.waitForTimeout(300);
    };
    // 경험치를 더합니다(게임의 함수. 구슬 없이 바로)
    const addXp = async function (amount) {
      await page.evaluate(async function (value) {
        const { addXp } = await import("/src/progress.js");
        addXp(value, null, null);
      }, amount);
      await page.waitForTimeout(150);
    };
    // 떠 있는 구슬이 다 들어오고 방의 차례(구슬 받기 → 3택의 틈)가 지나갈 때까지 기다립니다. 3택이 떴거나 문이 열리면 끝
    const waitSettle = async function () {
      for (let i = 0; i < 60; i++) {
        await page.waitForTimeout(100);
        const s = await state();
        if (s.shop || (s.cleared && !s.settling && !s.picking)) break;
      }
      await page.waitForTimeout(150);
    };
    // 퍼크 3택 창에서 첫 카드를 하나 고릅니다. 등장 연출이 도는 중의 클릭은 건너뛰기라서, 고른 횟수가 오를 때까지 누릅니다
    const pickCard = async function () {
      const before = (await state()).perkPicks;
      for (let i = 0; i < 6; i++) {
        const card = page.locator("#shop.show .pc").first();
        if (await card.count() === 0) return;
        await card.click();
        await page.waitForTimeout(450);   // 고르는 연출(pickTime)과 그 뒤의 처리
        if ((await state()).perkPicks > before) return;
      }
    };
    // 떠 있는 3택을 전부 고릅니다(레벨이 우연히 오른 방을 정리할 때)
    const pickAll = async function () {
      for (let i = 0; i < 8; i++) {
        if (!(await state()).shop) return;
        await pickCard();
        await page.waitForTimeout(150);
      }
    };
    // 방을 끝냅니다: 몹을 다 잡고, 구슬을 받고, 뜬 3택을 전부 고릅니다(문이 열린 상태가 됩니다)
    const clearRoom = async function () {
      await killAll();
      await waitSettle();
      await pickAll();
    };
    // 탑의 다른 방으로 바로 갑니다(게임의 startFloor를 그대로 부릅니다. 층과 방 종류를 정해서).
    // 앞 방에서 받지 않은 레벨업이 있으면 이 방을 끝낼 때 같이 뜨므로, 확인이 섞이지 않게 받은 것으로 맞춰 둡니다
    const goRoom = async function (floor, kind) {
      await page.evaluate(async function (args) {
        const { game } = await import("/src/state.js");
        const { startFloor } = await import("/src/floor.js");
        const { closePicker } = await import("/src/perkpick.js");
        closePicker();
        game.paused = false;
        game.floor = args.floor;
        startFloor(args.kind);
        game.levelPaid = game.level;
      }, { floor: floor, kind: kind });
      await page.waitForTimeout(300);
    };
    const waitTransition = async function () {
      for (let i = 0; i < 40; i++) {
        await page.waitForTimeout(150);
        const moving = await page.evaluate(async function () { const { game } = await import("/src/state.js"); return game.inTransition; });
        if (!moving) break;
      }
      await page.waitForTimeout(200);
    };
    const spots = await page.evaluate(async function () {
      const { lobbySpots } = await import("/src/lobby.js");
      return lobbySpots();
    });
    const cfg = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { xpToNext } = await import("/src/xp.js");
      return {
        totalTime: CONFIG.run.totalTime, prices: CONFIG.workshop.prices, altarCards: CONFIG.workshop.altarMenu.cards, relics: CONFIG.relics.list, altarCost: CONFIG.altar.cost, altarBase: CONFIG.xp.altarBase,
        chestBase: CONFIG.xp.chestBase, chestMults: CONFIG.goldChest.grades.map(function (g) { return g.rewardMult; }),
        need1: xpToNext(1), need2: xpToNext(2), eliteRarities: CONFIG.rooms.eliteRarities, eliteDrops: CONFIG.enemy.elite.drops,
      };
    });

    // ── 1) 시작 로비 ──
    console.log("1) 시작 로비");
    let s = await state();
    check("게임을 켜면 시작 로비", s.phase === "lobby" && s.stage === "start", { phase: s.phase, stage: s.stage });
    check("판의 시계는 " + cfg.totalTime + "초이고 로비에서는 숨음", cfg.totalTime === 480 && Math.round(s.time) === cfg.totalTime && !s.clock, { time: s.time, clock: s.clock });
    check("위쪽 가운데: 장소의 이름과 다음 목적지", s.goal === "로비 · 탑 1층부터 · " + cfg.totalTime + "초", s.goal);
    check("상인과 허수아비는 숨김(적 목록이 비어 있음)", s.enemies === 0, s.kinds);
    check("퍼크 목록이 보이고(계열 줄 다섯) 조작 안내는 없음", s.perkList && s.perkRows === 5 && !s.hints, { perkList: s.perkList, rows: s.perkRows, hints: s.hints });
    check("시작 로비: 경험치 막대와 남은 시간 표시(지갑)는 없음", !s.xpBar && s.wallet === null, { xpBar: s.xpBar, wallet: s.wallet });
    check("왼쪽 위: 캐릭터 줄과 '남은 적'은 없고(2026-12-04에 없앰), 버프가 없으면 판이 보이지 않음", s.statGone && !s.status && s.buff === "", { gone: s.statGone, status: s.status, buff: s.buff });
    // (시작 로비에서 봅니다: 버프의 시간이 줄지 않고, 탑에서 보면 그동안 몹에게 맞아 뒤의 검사가 흔들립니다)
    // 버프 줄: 침식 제단의 버프가 있으면 왼쪽 위에 판이 나타나고(판에는 그 줄 하나), 없어지면 판째 숨음
    const buffLine = await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
      const read = function () {
        const el = document.getElementById("status");
        const box = el.getBoundingClientRect();
        return { shown: getComputedStyle(el).display !== "none" && box.width > 0, text: document.getElementById("buffLine").textContent, lines: el.children.length,
          left: Math.round(box.left), top: Math.round(box.top), w: Math.round(box.width), h: Math.round(box.height) };
      };
      const keep = { invuln: game.buffs.invuln, speed: game.buffs.speed, amount: game.buffs.speedAmount };
      game.buffs.invuln = 8; game.buffs.speed = 42; game.buffs.speedAmount = 60;
      await wait(200);
      const on = read();
      game.buffs.invuln = 0; game.buffs.speed = 0;
      await wait(200);
      const off = read();
      game.buffs.invuln = keep.invuln; game.buffs.speed = keep.speed; game.buffs.speedAmount = keep.amount;
      await wait(100);
      return { on: on, off: off, safe: Math.round(Math.min(window.innerWidth, window.innerHeight) * 0.02) };
    });
    check("버프 줄: 버프가 있으면 왼쪽 위 모서리(가장자리 여백 안쪽)에 판이 나타나 '무적 N초 · 이동 속도 +60% N초' 한 줄, 없어지면 판째 숨음",
      buffLine.on.shown && buffLine.on.lines === 1 && /^무적 \d+초 · 이동 속도 \+60% \d+초$/.test(buffLine.on.text) && buffLine.on.left > 0 && buffLine.on.left < 80 && buffLine.on.top > 0 && buffLine.on.top < 80 &&
      buffLine.on.h > 10 && buffLine.on.h < 60 && !buffLine.off.shown && buffLine.off.text === "", buffLine);
    // 해(디렉터가 고름, 2026-12-04): 방향 = 오른쪽 아래(약 -138.66도 = 해가 방의 왼쪽 뒤) · 그림자 길이 0.556배 · 해 하나. 후보와 버튼 셋은 고른 뒤 없앰
    const sun0 = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { sunInfo, scene } = await import("/src/scene.js");
      const i = sunInfo();
      const r = function (v) { return Math.round(v * 1000) / 1000; };
      let lights = 0;
      scene.traverse(function (o) { if (o.isDirectionalLight) lights += 1; });
      return { angle: r(CONFIG.sun.angle), shadow: r(CONFIG.sun.shadow), offset: i.offset.map(r).join(), lights: lights, boxW: r(i.box.right - i.box.left), boxH: r(i.box.top - i.box.bottom), map: i.mapSize,
        steps: typeof CONFIG.sun.angleSteps + "," + typeof CONFIG.sun.shadowSteps + "," + typeof CONFIG.sun.mode,
        buttons: ["devSunAngle", "devSunShadow", "devSunMode"].filter(function (id) { return !!document.getElementById(id); }).length };
    });
    check("해: 디렉터가 고른 값(방향 약 -138.66도 = 그림자가 화면 오른쪽 아래로, 그림자 길이 0.556배, 빛 하나). 해의 자리는 방의 왼쪽 뒤. 후보 목록과 버튼 셋은 없음",
      sun0.angle === -138.655 && sun0.shadow === 0.556 && sun0.offset === "-6.606,18,-7.507" && sun0.lights === 1 && sun0.steps === "undefined,undefined,undefined" && sun0.buttons === 0, sun0);
    check("그림자의 범위는 화면에 보이는 바닥을 덮는 네모(그전의 고정된 36칸보다 넓음)이고 그림의 크기는 그에 맞춤", sun0.boxW > 36 && sun0.boxH > 20 && sun0.map >= 2048 && sun0.map <= 4096, sun0);
    // 환경 재질의 네 값(디렉터가 확정, 2026-12-04): 바닥 돌결 60% · 기둥 판정 1.2배 · 가로판 돌출 0.3칸 · 불꽃 높이 2.4칸. 후보와 개발자 모드의 버튼 넷은 없앰
    const envFixed = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const env = CONFIG.env;
      return { grain: env.floor.grain, grains: Object.keys(env.floor.grains).join(), folder: env.floor.grains[env.floor.grain].folder, hit: env.pillar.hitScale, over: env.wall.cap.overhang, fire: env.pillar.fire.height,
        steps: [typeof env.pillar.hitScaleSteps, typeof env.wall.cap.overhangSteps, typeof env.pillar.fire.heightSteps].join(),
        buttons: ["devGrain", "devPillarHit", "devCapOver", "devFireHeight"].filter(function (id) { return !!document.getElementById(id); }).length, envButton: !!document.getElementById("devEnvLook") };
    });
    check("환경 재질의 확정 값: 바닥 돌결 60%(그림 폴더 env/grain60/), 기둥 판정 1.2배, 가로판 돌출 0.3칸, 불꽃 높이 2.4칸. 후보 목록과 버튼 넷은 없고 '환경 재질' 버튼은 남아 있음",
      envFixed.grain === "60" && envFixed.grains === "60" && envFixed.folder === "env/grain60/" && envFixed.hit === 1.2 && envFixed.over === 0.3 && envFixed.fire === 2.4 &&
      envFixed.steps === "undefined,undefined,undefined" && envFixed.buttons === 0 && envFixed.envButton, envFixed);
    // 바이옴 2가지와 로비의 색(2026-12-04): 시작 로비는 로비 팔레트이고 그 색 아홉은 하늘색(blue)의 값. 로비만의 설정은 그대로. 하늘색과 황록은 탑에서 빠지고 정의만 남음
    const COLOR_KEYS = ["void", "floor", "wall", "trim", "shadowColor", "litColor", "lightColor", "flameCore", "fogColor"];
    const lobbyPal = await page.evaluate(async function (keys) {
      const { CONFIG } = await import("/src/config.js");
      const b = CONFIG.env.biomes;
      return { biome: CONFIG.env.biome, lobbyBiome: CONFIG.lobby.biome, same: keys.every(function (k) { return b.lobby[k] === b.blue[k]; }), light: b.lobby.lightColor.toString(16),
        tower: b.lobby.tower, pattern: b.lobby.edgePattern, flameSat: b.lobby.flameSaturation, edgeSat: b.lobby.edgeSaturation, lights: b.lobby.lights.join(),
        order: CONFIG.env.biomeOrder.join(), per: CONFIG.env.floorsPerBiome, unused: [!!b.blue.unused, !!b.lime.unused, !!b.teal.unused, !!b.green.unused].join(),
        glow: document.body.style.getPropertyValue("--ui-glow") };
    }, COLOR_KEYS);
    check("시작 로비의 팔레트: 색 아홉이 하늘색(blue)의 값이고 로비만의 설정(탑에서 안 씀, 화로, 뇌문, 낮은 채도 올리기)은 그대로",
      lobbyPal.biome === "lobby" && lobbyPal.lobbyBiome === "lobby" && lobbyPal.same && lobbyPal.light === "70c4ff" && lobbyPal.tower === false && lobbyPal.pattern === "meander" &&
      lobbyPal.flameSat === 0.2 && lobbyPal.edgeSat === 0.2 && lobbyPal.lights === "brazier", lobbyPal);
    check("탑의 바이옴은 청록 → 초록 둘이고 10층마다 바뀜. 하늘색과 황록은 정의만 남음(쓰지 않음 표시)", lobbyPal.order === "teal,green" && lobbyPal.per === 10 && lobbyPal.unused === "true,true,false,false", lobbyPal);
    const unlocked = await page.evaluate(async function () { const { loadRecords } = await import("/src/record.js"); return loadRecords().unlocked; });
    check("캐릭터 넷이 조건 없이 전부 열려 있음", Object.keys(unlocked).length === 4 && Object.values(unlocked).every(function (v) { return v === true; }), unlocked);
    await shoot("start_lobby");

    // 유물 진열대(D-3단계. 2026-11-29): 퍼크 상인의 자리에 서 있고 E로 시작 유물을 고릅니다
    console.log("1-2) 시작 유물");
    const startList = cfg.relics.filter(function (r) { return r.group.indexOf("start") !== -1; });
    const startIndex = function (id) { return startList.findIndex(function (r) { return r.id === id; }); };
    const startInfo = function () {
      return page.evaluate(async function () {
        const { game } = await import("/src/state.js");
        const perk = await import("/src/perk.js");
        return {
          names: Array.from(document.querySelectorAll("#store .stRelic .stRelicText > b")).map(function (el) { return el.childNodes[0].textContent.trim(); }),
          buttons: Array.from(document.querySelectorAll("#store .stRelic button")).map(function (el) { return el.textContent; }),
          perks: JSON.stringify(game.perks), timeMax: game.timeMax,
          climbLeft: perk.availableRelics("climb").map(function (r) { return r.id; }),
          level: perk.rarityWeights("level").join(),
          bladeBlock: game.perks.magicBlade ? perk.upgradeBlock("magicBlade", 0) : null,
        };
      });
    };
    await standAt(spots.relicStand.x, spots.relicStand.z);
    await page.waitForTimeout(400);
    s = await state();
    check("시작 로비: 퍼크 상인의 자리에 유물 진열대(꼬리표에 '고르지 않음'), 상인은 없음", s.labels.indexOf("[E] 유물 진열대 · 고르지 않음") !== -1 && !s.labels.some(function (l) { return l.indexOf("상인") !== -1; }), s.labels);
    await shoot("start_relic_stand");
    await pressE();
    await page.waitForTimeout(400);
    s = await state();
    let si = await startInfo();
    check("유물 진열대에서 E: 시작 유물의 목록 창(시작 묶음 " + startList.length + "개, 전부 '고르기'), 캐릭터가 멈춤",
      s.store && s.paused && s.storeText.indexOf("유물 진열대") === 0 && startList.length === 6 && si.names.join() === startList.map(function (r) { return r.name; }).join() &&
      si.buttons.every(function (b) { return b === "고르기"; }) && s.storeText.indexOf("고른 시작 유물이 없습니다") !== -1, { names: si.names, buttons: si.buttons });
    // 짧은 모래시계: 전체 시간 -60초
    await page.locator("#stStart" + startIndex("shortGlass")).click();
    await page.waitForTimeout(1900);   // 아이콘이 유물 줄로 날아와 켜질 때까지
    s = await state();
    si = await startInfo();
    check("짧은 모래시계를 고르면 바로 가짐: 전체 시간 " + (cfg.totalTime - 60) + "초, 유물 줄에 들어오고 시작 유물의 표시가 붙음",
      s.startRelic === "shortGlass" && s.relics.join() === "shortGlass" && s.relicFrom.shortGlass === "start" && Math.round(s.time) === cfg.totalTime - 60 && si.timeMax === cfg.totalTime - 60 &&
      s.relicBar && s.relicSlots === 1 && s.startMarks === 1 && s.storeText.indexOf("고른 시작 유물: 짧은 모래시계 · 이 판의 시간 " + (cfg.totalTime - 60) + "초") !== -1 && si.buttons[startIndex("shortGlass")] === "내려놓기",
      { start: s.startRelic, time: s.time, slots: s.relicSlots, marks: s.startMarks, buttons: si.buttons });
    check("짧은 모래시계: 레벨업 3택이 전부 레어 이상(일반의 가중치 0, 나머지의 비율은 그대로)", si.level === "0,29,9,2", si.level);
    await shoot("start_relic_window");
    // 그림자의 서약으로 바꿈: 그전 것의 효과는 걷힘
    await page.locator("#stStart" + startIndex("shadowOath")).click();
    await page.waitForTimeout(1900);
    s = await state();
    si = await startInfo();
    check("다른 유물을 누르면 바뀜(그림자의 서약): 시간은 " + cfg.totalTime + "초로 돌아오고 그림자 펫을 일반 등급으로 가짐. 고른 퍼크 수에는 세지 않음",
      s.startRelic === "shadowOath" && s.relics.join() === "shadowOath" && Math.round(s.time) === cfg.totalTime && si.perks === JSON.stringify({ shadowPet: { rarity: 0, total: 50, picks: 1, each: [0] } }) &&
      s.perkPicks === 0 && s.relicSlots === 1 && s.startMarks === 1, { start: s.startRelic, time: s.time, perks: si.perks, picks: s.perkPicks });
    await page.locator("#stClose").click();
    await petsOn(true);
    await page.waitForTimeout(900);
    s = await state();
    const lobbyPets = await page.evaluate(async function () { const { petInfo } = await import("/src/pet.js"); return petInfo().length; });
    check("창을 닫으면 다시 움직이고, 꼬리표에 고른 유물의 이름, 그림자 펫이 곁에 나타남", !s.store && !s.paused && s.labels.indexOf("[E] 유물 진열대 · 그림자의 서약") !== -1 && lobbyPets === 1 &&
      s.goal === "로비 · 탑 1층부터 · " + cfg.totalTime + "초", { labels: s.labels, pets: lobbyPets, goal: s.goal });
    // 화면은 진열대에서 조금 물러나서 찍습니다(펫이 캐릭터 뒤쪽에 서서 진열대에 가려집니다). 찍은 뒤 돌아와 다시 엽니다
    await standAt(spots.relicStand.x + 1.2, spots.relicStand.z + 2.2);
    await page.waitForTimeout(1200);
    await shoot("start_relic_chosen");
    await petsOn(false);
    await standAt(spots.relicStand.x, spots.relicStand.z);
    await page.waitForTimeout(300);
    await pressE();
    await page.waitForTimeout(400);
    // 칼날의 서약: 마법 칼날. 레벨업으로 얻은 것과 같은 기록이라 등급을 올릴 수 있습니다
    await page.locator("#stStart" + startIndex("bladeOath")).click();
    await page.waitForTimeout(500);
    s = await state();
    si = await startInfo();
    check("칼날의 서약으로 바꾸면 그림자 펫은 사라지고 마법 칼날(일반)을 가짐. 등급 올리기를 막는 것이 없음",
      s.startRelic === "bladeOath" && si.perks === JSON.stringify({ magicBlade: { rarity: 0, total: 25, picks: 1, each: [0] } }) && si.bladeBlock === "", { perks: si.perks, block: si.bladeBlock });
    // 행운의 주사위(시작과 등반 중 둘 다에 있는 유물): 시작 유물로 고르면 그 판의 드랍에서 빠집니다
    await page.locator("#stStart" + startIndex("luckyDice")).click();
    await page.waitForTimeout(500);
    s = await state();
    si = await startInfo();
    const climbAll = cfg.relics.filter(function (r) { return r.group.indexOf("climb") !== -1; }).length;
    const neverDice = await page.evaluate(async function () {
      const { randomRelic } = await import("/src/perk.js");
      for (let i = 0; i < 400; i++) if (randomRelic().id === "luckyDice") return false;
      return true;
    });
    check("행운의 주사위를 시작 유물로 고르면 그 판의 드랍(등반 중 묶음 " + climbAll + "개)에서 빠짐. 퍼크는 없음",
      s.startRelic === "luckyDice" && si.perks === "{}" && si.climbLeft.length === climbAll - 1 && si.climbLeft.indexOf("luckyDice") === -1 && neverDice, { left: si.climbLeft, never: neverDice });
    check("행운의 주사위: 레벨업 3택의 등급 가중치 60 / 29 / 9 / 2 → 40 / 39 / 16 / 5", si.level === "40,39,16,5", si.level);
    // 고른 것을 다시 누르면 내려놓습니다(고르지 않고 시작할 수 있습니다)
    await page.locator("#stStart" + startIndex("luckyDice")).click();
    await page.waitForTimeout(500);
    s = await state();
    si = await startInfo();
    check("고른 유물을 다시 누르면 내려놓음: 시작 유물 없음, 유물 줄이 비고 시계는 " + cfg.totalTime + "초",
      s.startRelic === null && s.relics.length === 0 && !s.relicBar && Math.round(s.time) === cfg.totalTime && si.perks === "{}" && si.level === "60,29,9,2" && si.buttons.every(function (b) { return b === "고르기"; }),
      { start: s.startRelic, relics: s.relics, time: s.time });
    await page.locator("#stClose").click();
    await page.waitForTimeout(300);
    s = await state();
    check("고르지 않고 닫아도 됨(꼬리표는 다시 '고르지 않음')", !s.store && !s.paused && s.labels.indexOf("[E] 유물 진열대 · 고르지 않음") !== -1, s.labels);

    // F단계(2026-11-29): 개발자 모드의 판정 보기, 그리고 디렉터가 고른 값(걷기 8 · 구르기 16 = 4.8칸, 3택 연출 0.75배)
    console.log("1-3) 판정 보기, 이동 속도, 3택 연출 속도");
    await standAt(0, 4);
    await page.locator("#devToggle").click();
    const fState = function () {
      return page.evaluate(async function () {
        const { CONFIG } = await import("/src/config.js");
        const { hitViewOn, hitViewSegments } = await import("/src/hitview.js");
        const { getMoveSpeed, getRollSpeed } = await import("/src/progress.js");
        const { revealTimes, perkCardHtml } = await import("/src/ui/perkcard.js");
        const { perkById } = await import("/src/perk.js");
        const html = perkCardHtml({ perk: perkById("sharpen"), rarity: 0 }, 2, "full");
        return {
          on: hitViewOn(), segments: hitViewSegments(), speed: getMoveSpeed(), roll: getRollSpeed(), rollTime: CONFIG.player.rollTime, rollInvuln: CONFIG.player.rollInvuln,
          reveal: CONFIG.ui.perkCard.revealSpeed, done: Math.round(revealTimes(2, 0, "full", 5).done * 1000) / 1000, quick: Math.round(revealTimes(2, 0, "quick", 5).done * 1000) / 1000,
          mythic: Math.round(revealTimes(0, 3, "full", 5).done * 1000) / 1000,
          igniteTime: (html.match(/--igniteTime:([\d.]+)s/) || [0, ""])[1], trBlock: (html.match(/--trBlock:([\d.]+)s/) || [0, ""])[1],
          hitButton: document.getElementById("devHitView").textContent,
          candidateButtons: ["devSpeed", "devReveal"].filter(function (id) { return !!document.getElementById(id); }).length,
          candidates: [CONFIG.player.speedCandidates, CONFIG.ui.perkCard.revealSpeedCandidates].filter(function (v) { return v !== undefined; }).length,
        };
      });
    };
    let fs = await fState();
    check("이동 속도(디렉터, 2026-11-29): 걷기 8, 구르기 속도 16(걷기의 2배), 구르기 시간 0.3초와 무적 0.25초는 그대로. 후보 목록과 버튼은 없음",
      fs.speed === 8 && fs.roll === 16 && fs.rollTime === 0.3 && fs.rollInvuln === 0.25 && fs.candidateButtons === 0 && fs.candidates === 0, fs);
    check("3택 연출 속도 0.75배: 입력까지 0.8초(그전 1.066초), 짧은 연출 0.57초, 신화 1.28초, 카드의 점등 길이 0.825초와 블록의 시간 0.135초",
      fs.reveal === 0.75 && fs.done === 0.8 && fs.quick === 0.57 && fs.mythic === 1.28 && fs.igniteTime === "0.825" && fs.trBlock === "0.135", fs);
    await page.locator("#devHitView").click();
    await page.waitForTimeout(300);
    fs = await fState();
    check("판정 보기를 켜면 선이 그려짐(시작 로비: 플레이어의 몸 반지름 원)", fs.on && fs.segments > 20 && fs.hitButton === "판정 보기: 켜짐", { on: fs.on, segments: fs.segments });
    await page.locator("#devHitView").click();
    await page.waitForTimeout(200);
    fs = await fState();
    check("다시 누르면 꺼짐", !fs.on && fs.hitButton === "판정 보기: 꺼짐", fs.hitButton);

    // G-1단계(2026-11-29): 개발자 모드의 성능 표시, 시험 모델(모델 파이프라인), 환경 네온, 보스 방 후보. 전부 기본은 꺼짐이고 켰다가 도로 끕니다
    console.log("1-4) 성능 표시, 시험 모델, 환경 네온, 보스 방 후보");
    await page.locator("#devPerf").click();
    await page.waitForTimeout(900);
    let g1 = await page.evaluate(function () {
      const el = document.getElementById("perfInfo");
      return { shown: getComputedStyle(el).display !== "none", text: el.textContent, button: document.getElementById("devPerf").textContent };
    });
    await page.locator("#devPerf").click();
    await page.waitForTimeout(200);
    const perfOff = await page.evaluate(function () { return getComputedStyle(document.getElementById("perfInfo")).display; });
    check("성능 표시: 켜면 fps · 그리기 호출 · 삼각형이 오른쪽 위에 나오고, 다시 누르면 사라짐",
      g1.shown && /fps/.test(g1.text) && /그리기 호출 \d+/.test(g1.text) && /삼각형 [\d,]+/.test(g1.text) && g1.button === "성능 표시: 켜짐" && perfOff === "none", { g1, perfOff });

    await page.locator("#devModel").click();
    await page.waitForTimeout(500);
    g1 = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { game } = await import("/src/state.js");
      const { player, playerModelOn, playerModelClip, playerModelReport } = await import("/src/player.js");
      const { modelInfo } = await import("/src/models.js");
      const { attack } = await import("/src/combat.js");
      const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
      let outlines = 0, bones = 0, skinned = 0, capsule = null;
      player.traverse(function (o) {
        if (o.userData.isOutline) outlines += 1;
        if (o.isBone) bones += 1;
        if (o.isSkinnedMesh && !o.userData.isOutline) skinned += 1;
        if (o.isMesh && o.geometry.type === "CapsuleGeometry" && capsule === null) capsule = o.visible;
      });
      const out = { on: playerModelOn(), idle: playerModelClip(), outlines: outlines, bones: bones, skinned: skinned, capsuleShown: capsule, info: modelInfo("testRig"),
        report: playerModelReport(), button: document.getElementById("devModel").textContent, want: CONFIG.models.testRig.clips.join() };
      attack();   // 시작 로비에서도 휘두를 수 있습니다(맞을 것은 없습니다)
      out.atSwing = playerModelClip();
      await wait(700);
      out.afterSwing = playerModelClip();
      return out;
    });
    await page.locator("#devModel").click();
    await page.waitForTimeout(300);
    const modelOff = await page.evaluate(async function () {
      const { player, playerModelOn } = await import("/src/player.js");
      let bones = 0, capsule = null;
      player.traverse(function (o) { if (o.isBone) bones += 1; if (o.isMesh && o.geometry.type === "CapsuleGeometry" && capsule === null) capsule = o.visible; });
      return { on: playerModelOn(), bones: bones, capsuleShown: capsule, button: document.getElementById("devModel").textContent };
    });
    check("시험 모델: 켜면 캐릭터 자리에 뼈대 있는 모델(뼈 15, 재질 1, 텍스처 1, 동작 idle·attack)이 서고 도형은 숨음. 외곽선도 뼈대에 묶임",
      g1.on && g1.bones === 15 && g1.skinned === 1 && g1.outlines === 2 && g1.capsuleShown === false && g1.info.materials === 1 && g1.info.textures === 1 && g1.info.over.length === 0 &&
      g1.info.clips.map(function (c) { return c.name; }).sort().join() === "attack,idle" && g1.button === "시험 모델(막대 인형): 켜짐", g1);
    check("시험 모델: 서 있으면 idle, 휘두른 순간 attack, 끝나면 다시 idle. 공격 동작의 길이는 공격 간격과 반 프레임 안(보고에 '맞음')",
      g1.idle === "idle" && g1.atSwing === "attack" && g1.afterSwing === "idle" && /공격 간격 0\.38초: 맞음/.test(g1.report), { idle: g1.idle, atSwing: g1.atSwing, afterSwing: g1.afterSwing, report: g1.report });
    check("시험 모델: 다시 누르면 그 캐릭터의 본래 모습으로 돌아옴(검사 = 고양이 모델: 뼈 28. 막대 인형의 뼈는 치워짐)", !modelOff.on && modelOff.bones === 28 && modelOff.capsuleShown === false && modelOff.button === "시험 모델(막대 인형): 꺼짐", modelOff);

    // G-2단계(2026-11-29): 검사의 진짜 모델(고양이). 검사만 모델이고 다른 캐릭터는 도형, 번갈아 베기, 도형에 있던 표현(깜빡임, 무적 버프의 몸빛), 개발자 모드의 "캐릭터 모델"
    const cat = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { game } = await import("/src/state.js");
      const { player, playerModelName, playerModelClip, playerActor, applyCharacterLook } = await import("/src/player.js");
      const { modelInfo } = await import("/src/models.js");
      const { attack } = await import("/src/combat.js");
      const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
      const look = function () {
        let outlines = 0, bones = 0, skinned = 0, plain = 0, capsule = null, rim = 0;
        player.traverse(function (o) {
          if (o.userData.isOutline) { outlines += 1; return; }
          if (o.isBone) bones += 1;
          if (o.isSkinnedMesh) skinned += 1;
          if (o.isMesh && o.geometry.type === "CapsuleGeometry" && capsule === null) capsule = o.visible;
        });
        const actor = playerActor();
        if (actor) for (const mesh of actor.meshes) { if (!mesh.isSkinnedMesh) plain += 1; if (mesh.material.customProgramCacheKey && mesh.material.customProgramCacheKey().split("|").indexOf("rim") >= 0) rim += 1; }
        return { name: playerModelName(), bones: bones, skinned: skinned, sword: plain, outlines: outlines, rim: rim, capsuleShown: capsule };
      };
      const out = { character: game.character, sword: look(), info: modelInfo("catSwordsman"), budget: CONFIG.modelBudget.triangles.player, model: CONFIG.models.catSwordsman,
        palette: CONFIG.palette.neutralRow + ":" + CONFIG.palette.neutrals.map(function (c) { return c.color.toString(16); }).join() };
      // 번갈아 베기: 0.38초 간격으로 세 번, 0.75초 쉬고 한 번
      out.order = [];
      await wait(700);
      attack(); out.order.push(playerModelClip());
      await wait(380); attack(); out.order.push(playerModelClip());
      await wait(380); attack(); out.order.push(playerModelClip());
      await wait(750); attack(); out.order.push(playerModelClip());
      await wait(700);
      out.after = playerModelClip();
      // 침식 제단의 무적 버프의 몸빛, 맞은 직후의 깜빡임이 모델에도
      const actor = playerActor();
      game.buffs.invuln = 5;
      await wait(120);
      out.buffGlow = Math.max.apply(null, actor.materials.map(function (m) { return m.emissiveIntensity; }));
      out.buffColor = actor.materials[0].emissive.getHexString();
      game.buffs.invuln = 0;
      game.invuln = 0.5;
      const seen = {};
      for (let i = 0; i < 30; i++) { seen[actor.root.visible] = true; await wait(16); }
      out.blink = Object.keys(seen).sort().join();
      game.invuln = 0;
      await wait(60);
      out.glowOff = Math.max.apply(null, actor.materials.map(function (m) { return m.emissiveIntensity; }));
      out.shownAgain = actor.root.visible;
      // 다른 캐릭터는 도형
      game.character = "spear";
      applyCharacterLook();
      out.spear = look();
      game.character = "sword";
      applyCharacterLook();
      out.back = look();
      return out;
    });
    check("검사 모델: 검사일 때 캐릭터 자리에 고양이 모델(뼈 28, 몸은 뼈대에 묶인 메시 하나, 검은 손 뼈에 붙은 메시 하나, 재질 1, 삼각형 5,692 = 예산 6,000 안, 동작 여섯: idle·run·attack·attack2·roll·hit)이 서고 도형은 숨음. 몸과 검에 외곽선과 림 라이트",
      cat.character === "sword" && cat.sword.name === "catSwordsman" && cat.sword.bones === 28 && cat.sword.skinned === 1 && cat.sword.sword === 1 && cat.sword.outlines === 2 && cat.sword.rim === 2 && cat.sword.capsuleShown === false &&
      cat.info.triangles === 5692 && cat.info.materials === 1 && cat.info.textures === 1 && cat.info.over.length === 0 && cat.budget === 6000 && cat.model.scale === 1.945 &&
      cat.info.clips.map(function (c) { return c.name; }).sort().join() === "attack,attack2,hit,idle,roll,run" && cat.palette === "9:f4f6f8,d5dadf,9aa1a8,5f666e,3a4048,1e2126", cat);
    check("검사 모델: 번갈아 베기(0.38초 간격으로 attack → attack2 → attack, 0.75초 쉬면 다시 attack부터). 끝나면 idle",
      cat.order.join() === "attack,attack2,attack,attack" && cat.after === "idle", { order: cat.order, after: cat.after });
    check("검사 모델: 도형에 있던 표현이 모델에도(침식 제단의 무적 버프 = 몸이 흰색으로 빛남, 맞은 직후의 무적 = 깜빡임). 끝나면 꺼지고 보임",
      cat.buffGlow > 0 && cat.buffColor === "ffffff" && cat.blink === "false,true" && cat.glowOff === 0 && cat.shownAgain === true, { buffGlow: cat.buffGlow, blink: cat.blink, glowOff: cat.glowOff });
    check("검사만 모델: 창병은 도형(캡슐. 뼈 없음), 검사로 돌아오면 다시 고양이 모델",
      cat.spear.name === null && cat.spear.bones === 0 && cat.spear.capsuleShown === true && cat.back.name === "catSwordsman" && cat.back.capsuleShown === false, { spear: cat.spear, back: cat.back });
    await page.locator("#devCharModel").click();
    await page.waitForTimeout(200);
    const catOff = await page.evaluate(async function () {
      const { player, playerModelName } = await import("/src/player.js");
      let bones = 0, capsule = null;
      player.traverse(function (o) { if (o.isBone) bones += 1; if (o.isMesh && o.geometry.type === "CapsuleGeometry" && capsule === null) capsule = o.visible; });
      return { name: playerModelName(), bones: bones, capsuleShown: capsule, button: document.getElementById("devCharModel").textContent };
    });
    await page.locator("#devCharModel").click();
    await page.waitForTimeout(200);
    const catOn = await page.evaluate(async function () {
      const { playerModelName } = await import("/src/player.js");
      return { name: playerModelName(), button: document.getElementById("devCharModel").textContent };
    });
    check("개발자 모드의 캐릭터 모델: 끄면 검사도 도형(캡슐)으로, 다시 누르면 고양이 모델로. 기본은 켜짐",
      catOff.name === null && catOff.bones === 0 && catOff.capsuleShown === true && catOff.button === "캐릭터 모델: 꺼짐(도형)" && catOn.name === "catSwordsman" && catOn.button === "캐릭터 모델: 켜짐", { catOff, catOn });

    // G-2b단계(2026-11-29): 달리기·구르기·맞음의 동작, 몸 방향(이동·구르기 = 그 방향, 공격 = 조준 방향), 맞음 동작의 규칙, 개발자 모드의 달리기 재생·모델 기울기
    const body = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { game } = await import("/src/state.js");
      const P = await import("/src/player.js");
      const { attack } = await import("/src/combat.js");
      const { keys, mouse } = await import("/src/input.js");
      const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
      const deg = function (rad) { let d = Math.round(rad * 180 / Math.PI) % 360; if (d > 180) d -= 360; if (d <= -180) d += 360; return d; };
      const read = function () { const f = P.playerFacing(); return { clip: P.playerModelClip(), busy: P.playerActor().busy(), body: deg(f.body), aim: deg(f.aim), back: f.backpedal, rate: P.playerActor().rateOf("lower", "run") }; };
      const out = { clips: CONFIG.models.catSwordsman.clips.join(), roll: [P.playerActor().duration("roll"), CONFIG.player.rollTime, CONFIG.anim.lengthTolerance],
        lengths: ["run", "roll", "hit"].map(function (c) { return Math.round(P.playerActor().duration(c) * 1000) / 1000; }).join(), defaults: [CONFIG.anim.runRate, CONFIG.anim.cameraTilt, CONFIG.anim.turnSpeed, CONFIG.anim.rollBlend, CONFIG.anim.hitBlend].join() };
      const home = { x: P.player.position.x, z: P.player.position.z };
      const back = function () { for (const k in keys) keys[k] = false; P.player.position.set(home.x, 0, home.z); game.roll = 0; game.rollCharges = 9; game.rollCd = 0; game.invuln = 0; };
      mouse.ndc.set(0.6, 0);   // 조준은 화면 오른쪽
      await wait(700);
      out.stand = read();
      keys.KeyD = true;         // 조준 쪽(오른쪽)으로 달리기: 앞걸음
      await wait(350);
      out.runUp = read();
      attack();                 // 달리는 중에 공격: 몸은 조준 방향 그대로
      out.attackNow = read();
      await wait(120);
      out.attackMid = read();
      game.hitLossSeq += 1;     // 공격 동작 중에 맞음: 맞음 동작은 틀지 않습니다
      await wait(60);
      out.hitInAttack = read();
      await wait(600);
      out.runAgain = read();
      keys.KeyD = false; keys.KeyA = true;   // 조준의 반대쪽(왼쪽)으로 달리다(뒷걸음) 구르기
      await wait(300);
      P.tryRoll();
      out.rollNow = read();
      await wait(120);
      out.rollMid = read();
      game.hitLossSeq += 1;     // 구르는 중에 맞음: 틀지 않습니다
      await wait(50);
      out.hitInRoll = read();
      await wait(500);
      out.runLeft = read();
      game.hitLossSeq += 1;     // 달리는 중에 맞음: 맞음 동작
      await wait(80);
      out.hitRunning = read();
      keys.KeyA = false;
      await wait(500);
      game.hitLossSeq += 1;     // 서서 맞음
      await wait(80);
      out.hitStanding = read();
      attack();                 // 맞음 동작 도중에 공격: 끊고 바로 시작
      out.attackCutsHit = read();
      await wait(700);
      out.end = read();
      // 기울기(G-2c단계: 돌리지 않고 밉니다): 모델을 든 그룹의 위쪽 방향이 세계에서 [0, 1, -tan(각도)]인지(높이는 그대로, 높이에 비례해 화면 위쪽 = -z로). 몸 방향과 관계없이 같습니다
      const actor = P.playerActor();
      P.player.updateMatrixWorld(true);
      const V3 = P.player.position.constructor;
      const holder = actor.root.parent;
      const up = new V3(0, 1, 0).applyMatrix4(holder.matrixWorld).sub(new V3(0, 0, 0).applyMatrix4(holder.matrixWorld));
      out.tiltUp = [up.x, up.y, up.z].map(function (v) { return Math.round(v * 1000) / 1000; });
      out.tiltWant = [0, 1, -Math.round(Math.tan(CONFIG.anim.cameraTilt * Math.PI / 180) * 1000) / 1000];
      // G-2c단계: 이동하며 공격하면 상체는 공격·하체는 달리기, 서서 공격하면 온몸. 공격 도중에 이동을 시작하거나 멈추면 하체만 바뀌고 상체의 동작은 이어짐. 달리다 맞으면 상체만 맞음
      const legs = function () { return { clip: actor.playing(), legs: actor.legsPlaying(), upperAt: Math.round(actor.timeOf("upper", actor.playing()) * 1000) / 1000 }; };
      out.layered = actor.layered;
      out.split = CONFIG.models.catSwordsman.split.lower.length;
      await wait(700);
      attack(); await wait(80);
      out.standAttack = legs();
      keys.KeyD = true; await wait(140);        // 공격 도중에 이동 시작(조준 쪽으로: 앞걸음)
      out.startMove = legs();
      await wait(500);                          // 공격이 끝나고 달리는 중
      out.running = legs();
      const runAt0 = actor.timeOf("lower", "run");
      attack(); await wait(60);                 // 이동하며 공격
      out.moveAttack = legs();
      // 달리기가 처음으로 되감기지 않고 달리던 박자에서 이어졌는지: 그 사이(약 0.06초)에 흐른 만큼만 나아갔는지(한 바퀴 0.4초)
      const runStep = actor.timeOf("lower", "run") === -1 ? -1 : (((actor.timeOf("lower", "run") - runAt0) % 0.4) + 0.4) % 0.4;
      out.runKept = runStep > 0.02 && runStep < 0.2;
      out.runAtAfter = Math.round(actor.timeOf("lower", "run") * 1000) / 1000;
      out.runAtBefore = Math.round(runAt0 * 1000) / 1000;
      keys.KeyD = false; await wait(140);       // 공격 도중에 멈춤
      out.stopMove = legs();
      await wait(600);
      keys.KeyA = true; await wait(300);
      game.invuln = 0; game.hitLossSeq += 1; await wait(80);   // 달리다 맞음
      out.runHit = legs();
      out.runHitRate = actor.rateOf("lower", "run");   // 조준의 반대쪽으로 달리는 중이라 하체의 달리기가 거꾸로 돕니다(뒷걸음)
      keys.KeyA = false;
      await wait(600);
      out.final = legs();
      back();
      return out;
    });
    const near = function (a, b) { let d = Math.abs(a - b) % 360; if (d > 180) d = 360 - d; return d <= 3; };
    check("검사 모델의 동작 여섯: 설정의 clips, 길이 run 0.4 · roll 0.3 · hit 0.267초, 구르기 동작의 길이가 구르기 시간(0.3초)과 반 프레임 안. 디렉터가 고른 값: 달리기 재생 1배, 기울기 12도. 임시값: 도는 빠르기 1080도/초, 구르기·맞음으로 들어갈 때 섞기 0.03초",
      body.clips === "idle,run,attack,attack2,roll,hit" && body.lengths === "0.4,0.3,0.267" && Math.abs(body.roll[0] - body.roll[1]) <= body.roll[2] && body.defaults === "1,12,1080,0.03,0.03", { clips: body.clips, lengths: body.lengths, roll: body.roll, defaults: body.defaults });
    check("몸 방향(G-2e단계): 몸은 늘 조준 방향(서 있을 때, 조준 쪽으로 달릴 때 = 앞걸음, 달리다 공격할 때, 조준의 반대쪽으로 달릴 때 = 뒷걸음: 달리기를 거꾸로 재생). 구르는 동안에만 구르는 방향(-90도)이고 끝나면 조준 방향으로 돌아옴",
      near(body.stand.body, body.stand.aim) && body.stand.clip === "idle" && body.runUp.clip === "run" && body.runUp.body === body.runUp.aim && !body.runUp.back && body.runUp.rate > 0 &&
      body.attackNow.clip === "attack" && body.attackNow.body === body.attackNow.aim && body.attackMid.body === body.attackMid.aim && body.runAgain.clip === "run" && body.runAgain.body === body.runAgain.aim &&
      body.rollNow.clip === "roll" && near(body.rollNow.body, -90) && near(body.rollMid.body, -90) && body.runLeft.clip === "run" && body.runLeft.body === body.runLeft.aim && body.runLeft.back && body.runLeft.rate < 0,
      { stand: body.stand, runUp: body.runUp, attackNow: body.attackNow, attackMid: body.attackMid, runAgain: body.runAgain, rollNow: body.rollNow, rollMid: body.rollMid, runLeft: body.runLeft });
    check("맞음 동작: 서 있거나 달릴 때만 틂(공격 동작 중과 구르는 중에는 틀지 않음). 맞음 동작 도중에 공격하면 끊고 바로 공격. 끝나면 idle",
      body.hitInAttack.clip === "attack" && body.hitInRoll.clip === "roll" && body.hitRunning.clip === "hit" && body.hitStanding.clip === "hit" && body.attackCutsHit.clip.indexOf("attack") === 0 && body.end.clip === "idle",
      { hitInAttack: body.hitInAttack.clip, hitInRoll: body.hitInRoll.clip, hitRunning: body.hitRunning.clip, hitStanding: body.hitStanding.clip, attackCutsHit: body.attackCutsHit.clip, end: body.end.clip });
    check("모델 기울기(미는 방식): 높이는 그대로 두고 높이에 비례해 화면 위쪽으로 밂(위쪽 방향 = [0, 1, -tan 12도]. 돌리지 않으므로 어떤 것도 낮아지지 않음). 몸 방향과 관계없음",
      Math.abs(body.tiltUp[0] - body.tiltWant[0]) < 0.002 && Math.abs(body.tiltUp[1] - body.tiltWant[1]) < 0.002 && Math.abs(body.tiltUp[2] - body.tiltWant[2]) < 0.002, { up: body.tiltUp, want: body.tiltWant });
    check("상체와 하체를 따로 틂(G-2c단계): 서서 공격 = 온몸(하체도 attack), 공격 도중에 이동을 시작하면 하체만 run(상체의 공격은 이어짐), 이동하며 공격 = 상체 공격·하체 run(달리던 박자 그대로), 도중에 멈추면 하체만 공격의 하체로, 달리다 맞으면 상체 hit·하체 run(조준의 반대쪽으로 달리던 중이면 하체의 run이 거꾸로: 뒷걸음)",
      body.layered && body.split === 14 && body.standAttack.clip.indexOf("attack") === 0 && body.standAttack.legs === body.standAttack.clip &&
      body.startMove.clip === body.standAttack.clip && body.startMove.legs === "run" && body.startMove.upperAt > body.standAttack.upperAt &&
      body.running.clip === "run" && body.running.legs === "run" && body.moveAttack.clip.indexOf("attack") === 0 && body.moveAttack.legs === "run" && body.runKept &&
      body.stopMove.clip === body.moveAttack.clip && body.stopMove.legs === body.moveAttack.clip && body.stopMove.upperAt > body.moveAttack.upperAt &&
      body.runHit.clip === "hit" && body.runHit.legs === "run" && body.runHitRate < 0 && body.final.clip === "idle" && body.final.legs === "idle",
      { standAttack: body.standAttack, startMove: body.startMove, running: body.running, moveAttack: body.moveAttack, runAt: [body.runAtBefore, body.runAtAfter], stopMove: body.stopMove, runHit: body.runHit, final: body.final });
    const g2bButtons = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      return { buttons: [document.getElementById("devRunRate"), document.getElementById("devTilt")].filter(Boolean).length, lists: CONFIG.anim.runRateSteps === undefined && CONFIG.anim.cameraTiltSteps === undefined,
        tilt: CONFIG.anim.cameraTilt, rate: CONFIG.anim.runRate, twist: CONFIG.models.catSwordsman.split.twist === undefined && CONFIG.anim.twistFlip === undefined, backpedal: CONFIG.anim.backpedal.enter + "," + CONFIG.anim.backpedal.exit };
    });
    check("달리기 재생·모델 기울기의 후보 버튼과 후보 목록은 디렉터가 고른 뒤 없음(재생 1배, 기울기 12도). 허리 비틀기의 설정은 걷어 냄. 뒷걸음의 임시값: 켜는 각도 100 · 끄는 각도 80",
      g2bButtons.buttons === 0 && g2bButtons.lists && g2bButtons.tilt === 12 && g2bButtons.rate === 1 && g2bButtons.twist && g2bButtons.backpedal === "100,80", g2bButtons);

    // G-2d단계: 검사의 판정 각도는 디렉터가 100도로 골랐고(공격 동작을 다시 만든 뒤 90 / 120 / 150 / 180을 견줘 보고), 대검은 120 → 140도로 넓혔습니다. 후보 버튼과 목록은 없습니다.
    // 판정이 그 값을 따르는지: 죽지 않는 표적을 조준 방향에서 45도 옆(2칸), 55도 옆(2칸), 거의 뒤(0.9칸)에 놓고 휘둘러 봅니다(절반이 50도라 45도는 맞고 55도는 안 맞습니다. 1칸 안은 각도와 관계없이 맞습니다)
    const arcPick = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { game } = await import("/src/state.js");
      const { spawnDummy, removeEnemy } = await import("/src/enemy.js");
      const { attack } = await import("/src/combat.js");
      const { getAttackArc, getAttackRange } = await import("/src/progress.js");
      const P = await import("/src/player.js");
      const yaw = P.player.rotation.y;
      const swing = function (deg, dist) {
        const a = yaw + deg * Math.PI / 180;
        const d = spawnDummy(P.player.position.x + Math.sin(a) * dist, P.player.position.z + Math.cos(a) * dist, CONFIG.lobby.dummy);
        const hp = d.hp;
        game.attackCd = 0;
        attack();
        const hit = d.hp < hp;
        removeEnemy(d);
        return hit;
      };
      const C = CONFIG.characters;
      return { arcs: [C.sword.attackArcDeg, C.spear.attackArcDeg, C.dual.attackArcDeg, C.great.attackArcDeg].join(), arc: Math.round(getAttackArc() * 180 / Math.PI), range: getAttackRange(), cooldown: C.sword.attackCooldown,
        button: document.getElementById("devArc") !== null, list: C.sword.arcSteps !== undefined, side45: swing(45, 2), side45b: swing(-45, 2), side55: swing(55, 2), side55b: swing(-55, 2), close: swing(170, 0.9) };
    });
    check("판정 각도(디렉터가 고름, G-2d단계): 검사 100도 · 창 24 · 쌍검 60 · 대검 140도. 검 판정 각도의 후보 버튼과 목록은 고른 뒤 없음. 공격 거리 2.6칸과 공격 간격 0.38초는 그대로",
      arcPick.arcs === "100,24,60,140" && arcPick.arc === 100 && !arcPick.button && !arcPick.list && arcPick.range === 2.6 && arcPick.cooldown === 0.38, arcPick);
    check("검사의 판정이 100도를 따름: 조준에서 좌우 45도 옆(2칸)의 표적은 맞고 55도 옆은 안 맞음. 1칸 안이면 각도와 관계없이 맞음",
      arcPick.side45 && arcPick.side45b && !arcPick.side55 && !arcPick.side55b && arcPick.close, { side45: [arcPick.side45, arcPick.side45b], side55: [arcPick.side55, arcPick.side55b], close: arcPick.close });

    // G-3단계: 먹 그림자(ink.js). 디렉터가 고른 값(셋 다 60%, 검정, 해 그대로)과 후보·버튼이 없는지, 조명을 받는 재질에 걸렸는지, 환경의 옆면과 바닥 그림자의 계산, 로비를 다시 그려도 시설이 그대로인지
    const ink = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const I = await import("/src/ink.js");
      const P = await import("/src/player.js");
      const { makeEnemyBody } = await import("/src/enemylook.js");
      const { lobbyLabels, lobbySpots } = await import("/src/lobby.js");
      const { sunDirection } = await import("/src/scene.js");
      const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
      const cfg = CONFIG.ink;
      const out = { defaults: [cfg.enabled, cfg.amount.ally, cfg.amount.enemy, cfg.amount.env, cfg.color.toString(16), cfg.soft, cfg.modelNormal].join(),
        leftovers: ["steps", "lights", "light", "black", "biomeMix"].filter(function (key) { return cfg[key] !== undefined; }).join() };
      const ids = ["devInkAlly", "devInkEnemy", "devInkEnv", "devInkColor", "devInkLight"];
      out.buttons = ids.filter(function (id) { return document.getElementById(id) !== null; }).length;
      // 걸린 곳: 검사의 모델, 적의 몸(림 라이트와 같이)
      const actor = P.playerActor();
      out.modelKey = actor ? actor.materials[0].customProgramCacheKey() : "";
      const body = makeEnemyBody([1, 1, 1], 0x4a4458);
      out.enemyKey = body.material.customProgramCacheKey();
      body.geometry.dispose(); body.material.dispose();
      await wait(120);
      out.info = I.inkInfo();
      out.sun = sunDirection.toArray().map(function (v) { return Math.round(v * 1000) / 1000; }).join();
      out.light = out.info.light.map(function (v) { return Math.round(v * 1000) / 1000; }).join();
      // 환경의 옆면과 바닥의 그림자: 진하기 0이면 그전 그대로, 1이면 먹색 그대로
      const hex = function (c) { return c.getHexString(); };
      const side = I.inkColor().set(0x808080);
      const keep = cfg.amount.env;
      cfg.amount.env = 0;
      out.side0 = hex(I.inkSide(side)); out.shadow0 = I.inkShadow(0.4); out.contact0 = I.inkContact(0.4);
      cfg.amount.env = 1;
      out.side1 = hex(I.inkSide(side)); out.shadow1 = I.inkShadow(0.4); out.contact1 = I.inkContact(0.4);
      out.inkHex = hex(I.inkColor());
      cfg.amount.env = 0.6;
      out.sideMid = hex(I.inkSide(side));
      cfg.amount.env = keep;
      out.shadow0 = { opacity: out.shadow0.opacity, color: hex(out.shadow0.color) };
      out.shadow1 = { opacity: out.shadow1.opacity, color: hex(out.shadow1.color) };
      // 로비를 다시 그려도(환경의 진하기를 바꿔 가며 찍는 도구가 씁니다) 시설의 꼬리표와 자리, 캐릭터의 자리가 그대로여야 합니다
      const { repaintLobby } = await import("/src/lobby.js");
      const snapshot = function () { return JSON.stringify([lobbyLabels(), lobbySpots(), P.player.position.toArray()]); };
      const before = snapshot();
      cfg.amount.env = 1;
      repaintLobby();
      await wait(80);
      cfg.amount.env = keep;
      repaintLobby();
      await wait(80);
      out.lobbySame = snapshot() === before;
      out.after = [cfg.enabled, cfg.amount.ally, cfg.amount.enemy, cfg.amount.env].join();
      return out;
    });
    check("먹 그림자(G-3단계. 디렉터가 고른 값): 켜짐, 진하기 캐릭터 · 적 · 환경 60%, 먹 색 검정(#0a0c12), 경계 0.03, 모델은 평균한 법선. 후보 목록(진하기의 단계, 빛 방향, 바이옴 색)과 개발자 모드의 버튼 다섯은 고른 뒤 없음",
      ink.defaults === "true,0.6,0.6,0.6,a0c12,0.03,smooth" && ink.leftovers === "" && ink.buttons === 0, { defaults: ink.defaults, leftovers: ink.leftovers, buttons: ink.buttons });
    check("먹 그림자가 걸린 곳: 검사의 모델(림 라이트와 같이, 모델용), 적의 몸(림 라이트와 같이). 셰이더가 보는 값이 설정과 같고 빛 방향은 해의 방향",
      ink.modelKey === "rim|ink:model" && ink.enemyKey === "rim|ink:face" && ink.info.ally === 0.6 && ink.info.enemy === 0.6 && ink.info.env === 0.6 && ink.info.smooth === 1 && ink.light === ink.sun,
      { model: ink.modelKey, enemy: ink.enemyKey, info: ink.info, sun: ink.sun });
    check("환경의 옆면과 바닥의 그림자: 진하기 0이면 그전 그대로(옆면의 색 그대로, 그림자는 검정 × 0.4), 1이면 먹색 그대로(옆면 = 먹색, 그림자의 불투명도 1), 그 사이는 그 사이",
      ink.side0 === "808080" && ink.side1 === ink.inkHex && ink.sideMid !== ink.side0 && ink.sideMid !== ink.side1 && Math.abs(ink.shadow0.opacity - 0.4) < 1e-6 && ink.shadow0.color === "000000" &&
      Math.abs(ink.shadow1.opacity - 1) < 1e-6 && ink.shadow1.color === ink.inkHex && Math.abs(ink.contact0 - 0.4) < 1e-6 && Math.abs(ink.contact1 - 1) < 1e-6,
      { side: [ink.side0, ink.sideMid, ink.side1], ink: ink.inkHex, shadow: [ink.shadow0, ink.shadow1], contact: [ink.contact0, ink.contact1] });
    check("로비의 겉모습을 다시 그려도(먹 그림자의 환경 진하기를 바꿨다 되돌림) 시설의 꼬리표·자리와 캐릭터의 자리가 그대로이고 값이 처음과 같음",
      ink.lobbySame && ink.after === "true,0.6,0.6,0.6", { lobbySame: ink.lobbySame, after: ink.after });

    // 석판 질감(디렉터가 "강하게"를 고름, 2026-11-30): 고른 질감은 굽는 도구가 stone_frame.png에 넣었고, 후보 그림·목록·버튼과 틀의 그림을 바꾸던 값은 없습니다
    const stone = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const perkcard = await import("/src/ui/perkcard.js");
      const root = document.documentElement;
      const gone = await fetch("/ui/stone_candidates/stone_frame_strong.png").then(function (r) { return !(r.ok && (r.headers.get("content-type") || "").indexOf("image") === 0); }, function () { return true; });
      const frame = await new Promise(function (resolve) { const image = new Image(); image.onload = function () { resolve(image.naturalWidth + "x" + image.naturalHeight); }; image.onerror = function () { resolve("못 부름"); }; image.src = "/ui/stone_frame.png"; });
      const b = CONFIG.ui.perkCard.stone.brush;
      return { button: document.getElementById("devStone") !== null, list: CONFIG.ui.perkCard.stoneCandidates !== undefined, switcher: typeof perkcard.setStoneFrame === "function",
        mark: root.getAttribute("data-stone"), value: root.style.getPropertyValue("--pcStone"), candidateGone: gone, frame: frame, strength: b.strength, strokes: b.strokes.length };
    });
    check("석판 질감(디렉터가 \"강하게\"를 고름): 붓 자국의 세기 ±22%(세 겹), 틀의 그림은 stone_frame.png 하나(568 × 816). 후보 그림·후보 목록·\"석판 질감\" 버튼·그림을 바꾸던 값은 고른 뒤 없음",
      !stone.button && !stone.list && !stone.switcher && stone.mark === null && stone.value === "" && stone.candidateGone && stone.frame === "568x816" && stone.strength === 0.22 && stone.strokes === 3, stone);

    // 환경 네온과 보스 방 후보: 버튼은 켜고 끄기만 하고, 실제로 놓이는지는 "지금 방의 바이옴"으로 정해집니다.
    // 시작 로비에서는 아무것도 놓이지 않아야 하고, 바이옴만 잠깐 바꿔서(다시 그리지는 않고) 어디에 놓이는지를 봅니다.
    // 환경 네온은 기본으로 켜져 있습니다(디렉터, 2026-11-29): 버튼을 누르지 않고 기본 상태를 보고, 끄기는 버튼으로 눌러 봅니다
    const neonDefault = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { envNeonOn } = await import("/src/neon.js");
      return { config: CONFIG.env.neon.on, on: envNeonOn(), button: document.getElementById("devNeon").textContent };
    });
    const lookNames = [await page.evaluate(function () { return document.getElementById("devBossLook").textContent; })];
    for (let i = 0; i < 4; i++) {
      await page.locator("#devBossLook").click();
      lookNames.push(await page.evaluate(function () { return document.getElementById("devBossLook").textContent; }));
    }
    g1 = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { updateNeon, neonInfo, envNeonOn, setBossLook, setEnvNeon } = await import("/src/neon.js");
      const at = function (biome) { CONFIG.env.biome = biome; updateNeon(); return neonInfo().built + ":" + neonInfo().meshes; };
      const keep = CONFIG.env.biome;
      const out = { on: envNeonOn(), button: document.getElementById("devNeon").textContent, lobby: at(keep), blue: at("blue"), teal: at("teal"), green: at("green"), lime: at("lime"), workshop: at("workshop"), bossNow: at("boss") };
      setBossLook(1); out.bossA = at("boss");
      setBossLook(2); out.bossB = at("boss");
      setBossLook(3); out.bossC = at("boss");
      setBossLook(0);
      out.after = at(keep);
      out.defaults = [CONFIG.env.bossLooks.look, envNeonOn()].join();
      return out;
    });
    await page.locator("#devNeon").click();   // 끕니다
    const neonOff = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { updateNeon, neonInfo, envNeonOn } = await import("/src/neon.js");
      const keep = CONFIG.env.biome;
      CONFIG.env.biome = "teal"; updateNeon();
      const blue = neonInfo().built + ":" + neonInfo().meshes;
      CONFIG.env.biome = keep; updateNeon();
      return { on: envNeonOn(), blue: blue, button: document.getElementById("devNeon").textContent };
    });
    await page.locator("#devNeon").click();   // 다시 켭니다(기본 상태로)
    g1.blueOff = neonOff.blue;
    g1.backOn = await page.evaluate(async function () { const { envNeonOn } = await import("/src/neon.js"); return envNeonOn(); });
    check("환경 네온: 기본으로 켜져 있고(디렉터, 2026-11-29) 탑의 두 구간(청록, 초록)의 방에 놓임(2026-12-04: 쓰지 않는 하늘색·황록, 로비, 정비소, 보스 방에는 없음). 개발자 모드에서 끄면 사라지고 다시 누르면 켜짐",
      neonDefault.config === true && neonDefault.on && neonDefault.button === "환경 네온(탑의 벽 윗선): 켜짐" && g1.on && g1.lobby === ":0" && g1.blue === ":0" && g1.teal === "env:1" && g1.green === "env:1" && g1.lime === ":0" && g1.workshop === ":0" && g1.bossNow === ":0" &&
      !neonOff.on && neonOff.button === "환경 네온(탑의 벽 윗선): 꺼짐" && g1.blueOff === ":0" && g1.backOn, { neonDefault, neonOff, g1 });
    check("보스 방 후보: 버튼이 지금 모습 → A → B → C → 지금 모습으로 돌고, 후보는 보스 방에서만 놓임. 기본은 지금 모습(아무것도 없음)",
      lookNames.map(function (s) { return s.replace("보스 방 후보: ", "").replace(" (눌러서 다음)", "").slice(0, 1); }).join("") === "지ABC지" &&
      g1.bossA.indexOf("boss1:") === 0 && g1.bossB.indexOf("boss2:") === 0 && g1.bossC.indexOf("boss3:") === 0 && g1.after === ":0" && g1.defaults === "0,true", { lookNames, g1 });

    // G-1 추가(2026-11-29. 디렉터가 고른 뒤): 캐릭터는 회백(A), 적은 전부 보랏빛 회색(A), 후보의 버튼은 없음. 시계의 고리는 발광선으로 되돌림.
    // 적의 예고(균열과 보라 림 라이트)는 탑에서 몹을 놓고 아래의 "적의 몸빛" 확인에서 봅니다
    g1 = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { playerBodyParts } = await import("/src/player.js");
      const parts = playerBodyParts();
      const out = { body: parts.body.material.color.getHexString() + "/" + parts.nose.material.color.getHexString() };
      out.player = CONFIG.colors.player.toString(16) + "/" + CONFIG.colors.playerDark.toString(16);
      const types = CONFIG.enemy.types;
      out.enemies = [types.melee.color, types.lunger.color, types.shooter.color, types.eroder.color, types.boss.color, CONFIG.enemy.elite.color, CONFIG.colors.enemyBody]
        .map(function (c) { return c.toString(16); }).filter(function (c, i, list) { return list.indexOf(c) === i; }).join();
      out.buttons = [document.getElementById("devBodyPlayer"), document.getElementById("devBodyEnemy")].filter(Boolean).length;
      out.candidates = CONFIG.colors.bodyLooks === undefined;
      const hud = getComputedStyle(document.getElementById("hud"));
      // 색 변수는 풀린 값으로 돌아옵니다: 고리의 색이 지금 장소의 발광선(--ui-glow)과 같고 장식 선(--ui-trim)과 다른지를 봅니다
      const body = getComputedStyle(document.body);
      out.clockFill = hud.getPropertyValue("--hudFill").trim();
      out.trim = body.getPropertyValue("--ui-trim").trim();
      out.glow = body.getPropertyValue("--ui-glow").trim();
      out.xpFill = getComputedStyle(document.getElementById("xpFill")).backgroundImage;
      out.neon = JSON.stringify(CONFIG.env.neon.parts) + CONFIG.env.neon.bloom;
      out.mobClips = CONFIG.anim.clips.mob.join();
      return out;
    });
    check("기준색(디렉터, 2026-11-29): 캐릭터의 몸은 회백 e8ecef·코는 어두운 색 3a4048, 몹 4종·엘리트·용의 몸 색은 전부 4a4458 하나. 후보의 버튼과 후보 목록은 없음",
      g1.body === "e8ecef/3a4048" && g1.player === "e8ecef/3a4048" && g1.enemies === "4a4458" && g1.buttons === 0 && g1.candidates, g1);
    check("디렉터의 정리(2026-11-29): 시계의 고리는 발광선(되돌림), 경험치 막대의 채움에 그라데이션 발광 없음, 환경 네온은 벽 윗선만·빛 번짐 없음, 몹의 동작 이름에 idle·run",
      g1.clockFill !== "" && g1.clockFill === g1.glow && g1.clockFill !== g1.trim && g1.xpFill === "none" && g1.neon === '{"wallTop":true,"doorFrame":false,"band":false}false' && g1.mobClips === "idle,run,windup,attack,hit,die",
      { clockFill: g1.clockFill, trim: g1.trim, glow: g1.glow, xpFill: g1.xpFill, neon: g1.neon, mobClips: g1.mobClips });
    await page.locator("#devToggle").click();
    const rolled = await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const { player, tryRoll } = await import("/src/player.js");
      const x0 = player.position.x, z0 = player.position.z;
      game.rollCharges = 1;
      tryRoll();
      await new Promise(function (r) { setTimeout(r, 900); });
      return Math.hypot(player.position.x - x0, player.position.z - z0);
    });
    check("실제로 구르면 약 4.8칸(프레임 하나만큼은 더 갈 수 있음)", rolled > 4.65 && rolled < 5.75, Math.round(rolled * 100) / 100);

    await standAt(spots.stairs.x, spots.stairs.z);
    await pressE();
    await page.waitForTimeout(600);
    s = await state();
    check("아래쪽 계단은 장식: E를 눌러도 아무 일도 없음", s.phase === "lobby" && s.stage === "start" && s.fade === 0, { phase: s.phase });

    await standAt(spots.character.x, spots.character.z);
    await pressE();
    s = await state();
    check("캐릭터 교체 창이 열리고 캐릭터가 멈춤", s.select && s.paused, { select: s.select, paused: s.paused });
    await page.locator("#selectClose").click();
    await page.waitForTimeout(200);

    await standAt(spots.mainGate.x, spots.mainGate.z + 2.5);
    await page.waitForTimeout(500);
    await shoot("start_gate");
    await standAt(spots.mainGate.x, spots.mainGate.z);
    await pressE();
    await waitTransition();

    // ── 2) 탑 1층 ──
    console.log("2) 탑 1층");
    s = await state();
    check("대문으로 들어가면 탑 1층", s.phase === "farming" && s.floor === 1 && s.title === "탑 1층", { phase: s.phase, floor: s.floor, title: s.title });   // 큰 글씨만(작은 줄 "침식 타이머 N초"는 2026-12-04에 없앰)
    check("층수 배지는 'N / 20'", s.clockFloor === "1 / 20" && s.clock, s.clockFloor);
    check("시작 유물을 고르지 않고 들어가도 됨(유물 없음, 시계는 " + cfg.totalTime + "초에서 시작)", s.startRelic === null && s.relics.length === 0 && s.time > cfg.totalTime - 5 && s.time <= cfg.totalTime, { start: s.startRelic, time: s.time });
    check("1층: 조작 안내는 없고(2026-12-04에 없앰) 퍼크 목록만 보임. 왼쪽 위의 판도 없음(남은 적, 캐릭터 줄 없음)", !s.hints && s.perkList && s.statGone && !s.status, { hints: s.hints, perkList: s.perkList, status: s.status });
    check("문 둘이 닫혀 있음", s.doors.length === 2 && s.doors.every(function (d) { return !d.open; }), s.doors);
    check("1 ~ 10층은 첫 바이옴(청록. 2026-12-04: 탑의 구간은 둘)", s.biome === "teal" && s.tier === 0, { biome: s.biome, tier: s.tier });
    check("오른쪽 아래: 경험치 막대(레벨 1, 0 / " + cfg.need1 + ")", s.xpBar && s.level === 1 && s.xpLevelText === "Lv 1" && s.xpText === "0 / " + cfg.need1 && s.xpGainText === "",
      { xpBar: s.xpBar, level: s.xpLevelText, text: s.xpText });
    const t0 = s.time;
    await page.waitForTimeout(1000);
    s = await state();
    check("탑의 방에서는 시계가 흐름", t0 - s.time > 0.6, { before: t0, after: s.time });
    await shoot("tower_floor1");

    // ── 3) 경험치와 레벨업 3택 ──
    console.log("3) 경험치와 레벨업 3택");
    // 몹 하나를 잡으면 구슬이 떨어지고 빨려 와서 경험치가 됩니다
    await page.evaluate(async function () {
      const { enemies } = await import("/src/state.js");
      const { damageEnemy } = await import("/src/combat.js");
      damageEnemy(enemies[0], 999999, false);
    });
    await page.waitForTimeout(120);
    s = await state();
    check("몹이 죽으면 경험치 구슬이 떨어짐(작은 구슬 3개 이상)", s.drops >= 3 && s.xpTotal === 0, { drops: s.drops, xp: s.xpTotal });
    await page.waitForTimeout(1500);
    s = await state();
    check("구슬은 플레이어에게 빨려 와 경험치가 됨(재화와 돈은 없음)", s.drops === 0 && s.xpTotal >= 3 && s.xpText.indexOf(s.xp + " / ") === 0, { xp: s.xpTotal, text: s.xpText });

    // 전투 중에 레벨이 올라도 멈추지 않습니다: 경험치를 두 레벨만큼 더해 둡니다
    await addXp(cfg.need1 + cfg.need2 - s.xpTotal);
    await page.waitForTimeout(300);
    s = await state();
    const tFight = s.time;
    check("전투 중에는 레벨이 올라도 멈추지 않음(창 없음, 조작 그대로)", s.level === 3 && s.levelPaid === 1 && !s.shop && !s.paused && !s.picking, { level: s.level, shop: s.shop, paused: s.paused });
    check("경험치 막대: 레벨 숫자가 오르고 점등, 이번 방에서 오른 레벨 '+2'", s.xpLevelText === "Lv 3" && s.xpGainText === "+2" && s.xpIgnite, { level: s.xpLevelText, gain: s.xpGainText, ignite: s.xpIgnite });
    await page.waitForTimeout(600);
    s = await state();
    check("그동안 시계는 계속 흐름", tFight - s.time > 0.4, { before: tFight, after: s.time });
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.paused = true; });   // 몹이 움직이지 않게 멈춰 두고 찍습니다
    await page.waitForTimeout(200);
    await shoot("tower_xpbar");
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.paused = false; });

    // 방을 끝내면: 구슬을 받는 동안 시계가 멈추고, 이어서 오른 레벨 수만큼 3택
    const settle = await page.evaluate(async function () {
      const { game, enemies } = await import("/src/state.js");
      const { damageEnemy } = await import("/src/combat.js");
      const { dropsLeft } = await import("/src/drop.js");
      // 사수가 죽어도 날아오던 투사체는 남습니다(게임의 동작. 2026-12-04부터 사수가 1층부터 나와서 이 검사에서 한 번 맞았습니다: 구슬을 받는 동안 15초를 잃음).
      // 이 검사는 "시계가 흐르지 않는지"만 봅니다: 맞지 않게 맞은 직후의 무적을 걸어 둡니다
      game.invuln = 5;
      for (const e of enemies.slice()) damageEnemy(e, 999999, false);
      const frame = function () { return new Promise(function (done) { requestAnimationFrame(done); }); };
      await frame();
      await frame();
      const first = { settling: game.settling, time: game.time, drops: dropsLeft(), cleared: game.cleared };
      let last = first.time;
      let frames = 0;
      while (game.settling && frames < 600) { last = game.time; frames += 1; await frame(); }
      return { first: first, last: last, frames: frames, picking: game.picking };
    });
    check("방의 할 일을 끝내면 구슬이 다 들어올 때까지 시계가 멈춤", settle.first.settling && settle.first.cleared && settle.first.drops > 0 && Math.abs(settle.first.time - settle.last) < 0.02 && settle.frames > 5, settle);
    await page.waitForTimeout(200);
    s = await state();
    check("이어서 레벨업 3택: 카드 3장, 닫기·리롤 버튼 없음", s.shop && s.cards === 3 && !s.closable && !s.reroll && s.shopTitle === "레벨 업 · Lv 2", { shop: s.shop, cards: s.cards, closable: s.closable, reroll: s.reroll, title: s.shopTitle });
    check("창 위에 차례 '1 / 2'", s.shopStep === "1 / 2", s.shopStep);
    check("고르는 동안 조작이 잠기고 문은 아직 닫혀 있음", s.picking && s.paused && s.doors.every(function (d) { return !d.open; }), { picking: s.picking, paused: s.paused });
    const t1 = s.time;
    await page.waitForTimeout(3200);   // 카드의 등장 연출이 끝날 때까지
    s = await state();
    check("고르는 동안 시계가 멈춤", Math.abs(t1 - s.time) < 0.001, { before: t1, after: s.time });
    check("3택 창 위에도 퍼크 목록과 경험치 막대('+2')가 보임", s.perkList && s.xpBar && s.xpGainText === "+2", { perkList: s.perkList, xpBar: s.xpBar, gain: s.xpGainText });
    await shoot("tower_levelup_1");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    s = await state();
    check("건너뛸 수 없음(Esc를 눌러도 창이 그대로)", s.shop && s.picking);
    await pickCard();
    await page.waitForTimeout(600);
    s = await state();
    check("하나를 고르면 다음 3택이 이어서: '2 / 2', 짧은 등장, 남은 레벨 '+1'", s.shop && s.shopTitle === "레벨 업 · Lv 3" && s.shopStep === "2 / 2" && s.cards === 3 && s.cardQuick && s.xpGainText === "+1" && s.perkPicks === 1,
      { title: s.shopTitle, step: s.shopStep, quick: s.cardQuick, gain: s.xpGainText, picks: s.perkPicks });
    await shoot("tower_levelup_2");
    await pickCard();
    await page.waitForTimeout(300);
    s = await state();
    check("다 고르면 창이 닫히고 문이 열림(레벨업 3택 2번, 무료)", !s.shop && !s.picking && !s.paused && s.perkPicks === 2 && s.levelPicks === 2 && s.levelPaid === 3 && s.xpGainText === "" && !s.xpIgnite && s.doors.every(function (d) { return d.open; }),
      { shop: s.shop, picks: s.perkPicks, levelPaid: s.levelPaid, gain: s.xpGainText, doors: s.doors.map(function (d) { return d.open; }) });
    const t2 = s.time;
    await page.waitForTimeout(800);
    s = await state();
    check("고른 뒤에는 시계가 다시 흐름", t2 - s.time > 0.4, { before: t2, after: s.time });

    // 레벨이 오르지 않은 방: 3택 없이 문이 열립니다(그전에는 전투 방마다 3택이었습니다)
    await goRoom(2, "normal");
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.xp = 0; });   // 이 방의 몹으로는 레벨이 오르지 않게(다음 레벨까지 64)
    const picksBefore = (await state()).perkPicks;
    await killAll();
    await waitSettle();
    s = await state();
    check("레벨이 오르지 않은 방은 3택 없이 문이 열림", !s.shop && !s.picking && s.perkPicks === picksBefore && s.level === 3 && s.xpTotal > 0 && s.doors.every(function (d) { return d.open; }),
      { shop: s.shop, level: s.level, picks: s.perkPicks });

    // 퍼크는 탑의 몹에게도 발동: "빈틈인 적에게 피해"는 빈틈인 몹에게만
    // (적 둔화의 확인은 그 수치를 쓰던 "압박", "버티기"와 같이 2026-11-28에 뺐습니다)
    const perkCheck = await page.evaluate(async function () {
      const { game, enemies } = await import("/src/state.js");
      const { perkById, takePerk, getStat } = await import("/src/perk.js");
      const { startFloor } = await import("/src/floor.js");
      game.floor = 2;
      startFloor("normal");
      const kept = Object.assign({}, game.perks);
      game.perks = {};
      takePerk(perkById("exploit"), 2);   // 전설 "빈틈 노리기": 빈틈인 적에게 피해 +50%
      takePerk(perkById("flurry"), 2);    // 전설 "몰아치기": 적이 빈틈일 때 공격 간격 -30%
      const a = enemies[0];
      const b = enemies[1];
      const none = { toGap: getStat("damage", a), haste: getStat("haste") };
      a.gap = true;
      const one = { toGap: getStat("damage", a), toOther: getStat("damage", b), haste: getStat("haste") };
      a.gap = false;
      game.perkState.buffs = {};
      game.perks = kept;
      return { kinds: [a.kind, b.kind], none: none, one: one };
    });
    check("탑의 몹에게도 퍼크 발동: 빈틈인 몹에게만 피해 증가, 몹 하나라도 빈틈이면 공격 간격 감소",
      perkCheck.none.toGap === 0 && perkCheck.none.haste === 0 && perkCheck.one.toGap === 50 && perkCheck.one.toOther === 0 && perkCheck.one.haste === 30, perkCheck);

    // ── 4) 문으로 다음 층, 방 종류별 ──
    console.log("4) 층 진행과 방 종류");
    await goRoom(1, "normal");
    await clearRoom();
    s = await state();
    await standAt(s.doors[0].x, s.doors[0].z);
    await page.waitForTimeout(300);
    s = await state();
    check("열린 문에 닿으면 다음 층(2층)", s.floor === 2 && s.clockFloor === "2 / 20", { floor: s.floor, badge: s.clockFloor });
    check("2층에서도 퍼크 목록만(조작 안내 없음)", !s.hints && s.perkList, { hints: s.hints, perkList: s.perkList });

    // 침식 제단: 바치지 않고 나가면 바로 문이 열립니다
    await goRoom(3, "altar");
    await standAt(0, 0);
    await page.waitForTimeout(300);
    s = await state();
    check("침식 제단 방: 닿으면 제단 창. 결과는 경험치, 버프, 유물 10%(재화는 없음)", s.altar && s.paused && s.altarText.indexOf("경험치 " + cfg.altarBase * 2) !== -1 && s.altarText.indexOf("무적") !== -1 && s.altarText.indexOf("유물 10%") !== -1 && s.altarText.indexOf("재화") === -1,
      { altar: s.altar, text: s.altarText.slice(0, 140) });
    await page.locator("#altarClose").click();
    await waitSettle();
    s = await state();
    check("바치지 않고 나가면 3택 없이 바로 문이 열림", s.cleared && !s.shop && !s.picking && s.doors.every(function (d) { return d.open; }), { shop: s.shop, picking: s.picking });

    // 침식 제단: 20초를 바쳐 경험치(첫 결과 = 2배가 나오게 난수를 잠깐 고정합니다)
    await goRoom(3, "altar");
    await standAt(0, 0);
    await page.waitForTimeout(300);
    s = await state();
    const altarBefore = { time: s.time, xp: s.xpTotal };
    await page.evaluate(function () {
      const keep = Math.random;
      Math.random = function () { return 0; };
      document.getElementById("altarOffer").click();
      Math.random = keep;
    });
    await page.waitForTimeout(200);
    s = await state();
    check("제단에 바치면 시간 -20초, 경험치 구슬이 쏟아짐(창이 열린 동안에는 멈춰 있음)", Math.abs(altarBefore.time - s.time - cfg.altarCost) < 0.01 && s.drops > 0 && s.xpTotal === altarBefore.xp && s.altarText.indexOf("경험치 +" + cfg.altarBase * 2) !== -1,
      { time: altarBefore.time - s.time, drops: s.drops, text: s.altarText.slice(-60) });
    await page.locator("#altarClose").click();
    await waitSettle();
    await pickAll();
    s = await state();
    check("창을 닫으면 구슬이 들어와 경험치 +" + cfg.altarBase * 2 + ", 그 뒤에 문이 열림", s.xpTotal === altarBefore.xp + cfg.altarBase * 2 && s.drops === 0 && s.doors.every(function (d) { return d.open; }), { gained: s.xpTotal - altarBefore.xp });

    // 황금 상자: 다 때리면 등급에 따른 경험치 구슬을 쏟습니다
    await goRoom(4, "gold");
    s = await state();
    const chestBefore = s.xpTotal;
    await page.evaluate(async function () {
      const { hitChest } = await import("/src/chest.js");
      const { getChestHits } = await import("/src/progress.js");
      const { player } = await import("/src/player.js");
      for (let i = 0; i < getChestHits(); i++) hitChest(player.position);
    });
    await page.waitForTimeout(300);
    s = await state();
    check("황금 상자: 다 때려도 열리기 전에는 방이 끝나지 않음(시계가 흐름)", !s.cleared && !s.settling && s.xpTotal === chestBefore, { cleared: s.cleared });
    await waitSettle();
    await pickAll();
    s = await state();
    const chestGain = s.xpTotal - chestBefore;
    check("황금 상자가 열리면 등급에 따른 경험치(" + cfg.chestMults.map(function (m) { return cfg.chestBase * m; }).join(" / ") + "), 그 뒤에 문이 열림",
      cfg.chestMults.some(function (m) { return chestGain === cfg.chestBase * m; }) && s.toast.indexOf("상자!") === -1 && s.toast.indexOf("등급으로 상승") === -1 && s.doors.every(function (d) { return d.open; }), { gained: chestGain, toast: s.toast });

    // 엘리트: 층을 건너뛰지 않고, 경험치를 많이 주고, 방을 끝내면 엘리트 3택이 레벨업 3택보다 먼저
    await goRoom(5, "elite");
    s = await state();
    const eliteBefore = s.xpTotal;
    await killAll("elite");
    await page.waitForTimeout(1800);   // 엘리트가 떨어뜨린 구슬이 다 들어올 때까지
    s = await state();
    check("엘리트를 잡아도 층은 그대로(건너뛰기 없음)이고 경험치를 많이 줌", s.floor === 5 && s.toast.indexOf("엘리트") === -1 && !s.shop && s.xpTotal - eliteBefore >= cfg.eliteDrops[0] * 3, { floor: s.floor, toast: s.toast, gained: s.xpTotal - eliteBefore });
    // 레벨업 하나가 같이 뜨게 경험치를 맞춰 둡니다
    await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const { xpToNext } = await import("/src/xp.js");
      const { addXp } = await import("/src/progress.js");
      game.levelPaid = game.level;
      addXp(xpToNext(game.level) - game.xp, null, null);
      game.xp = 0;   // 남은 몹의 구슬로 한 번 더 오르지 않게
    });
    const eliteLevel = (await state()).level;
    await killAll();
    await waitSettle();
    s = await state();
    check("엘리트 방을 끝내면 엘리트 3택이 먼저: 제목 '엘리트 보상', '1 / 2', 일반 등급 없음", s.shop && s.shopTitle === "엘리트 보상" && s.shopStep === "1 / 2" && s.cards === 3 && s.cardGrades.every(function (g) { return g >= 1; }) && !s.closable && !s.reroll,
      { title: s.shopTitle, step: s.shopStep, grades: s.cardGrades });
    await page.waitForTimeout(3200);
    await shoot("tower_elite_pick");
    await pickCard();
    await page.waitForTimeout(500);
    s = await state();
    check("이어서 레벨업 3택('2 / 2')", s.shop && s.shopTitle === "레벨 업 · Lv " + eliteLevel && s.shopStep === "2 / 2" && s.elitePicks === 1, { title: s.shopTitle, step: s.shopStep, elitePicks: s.elitePicks });
    await pickCard();
    await page.waitForTimeout(300);
    s = await state();
    check("둘 다 고르면 문이 열림", !s.shop && !s.picking && s.elitePicks === 1 && s.levelPaid === s.level && s.doors.every(function (d) { return d.open; }), { shop: s.shop, levelPaid: s.levelPaid, level: s.level });
    // ── 유물: 침식 제단의 결과, 엘리트의 드랍, 효과 ──
    console.log("4-2) 유물");
    // 앞의 엘리트 방에서 10%의 확률로 이미 유물이 떨어졌을 수 있으므로, 여기서부터는 유물이 없는 상태로 맞춰 놓고 확인합니다
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.relics = {}; game.relicPickups.length = 0; });
    await page.waitForTimeout(200);
    // 침식 제단: 유물 결과가 나오게 난수를 잠깐 고정합니다(0.95 = 유물의 구간 0.90 ~ 1.00. 표의 마지막 칸)
    await goRoom(6, "altar");
    await standAt(0, 0);
    await page.waitForTimeout(300);
    s = await state();
    const relicAltar = { time: s.time, relics: s.relics.length };
    await page.evaluate(function () {
      const keep = Math.random;
      Math.random = function () { return 0.95; };
      document.getElementById("altarOffer").click();
      Math.random = keep;
    });
    await page.waitForTimeout(1900);   // 아이콘이 유물 줄로 날아와 켜질 때까지
    s = await state();
    check("침식 제단: 유물 결과 → 시간 -20초, 유물 하나를 얻음", Math.abs(relicAltar.time - s.time - cfg.altarCost) < 0.01 && s.relics.length === relicAltar.relics + 1 && s.altarText.indexOf("유물! ") !== -1,
      { relics: s.relics, text: s.altarText.slice(-70) });
    check("얻은 유물이 오른쪽 아래의 유물 줄에 나옴(제단 창 위에서도)", s.relicBar && s.relicSlots === 1, { relicBar: s.relicBar, slots: s.relicSlots });
    await page.locator("#altarClose").click();
    await waitSettle();
    await pickAll();
    // 유물 줄의 아이콘에 마우스를 올리면 이름과 효과
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.paused = true; });
    await page.locator("#relicBar .relicSlot").first().hover();
    await page.waitForTimeout(300);
    s = await state();
    const firstRelic = cfg.relics.find(function (r) { return r.id === s.relics[0]; });
    check("유물 아이콘에 마우스를 올리면 이름과 효과가 뜸", !!s.tip && s.tip.indexOf(firstRelic.name) !== -1, s.tip);
    await shoot("relic_hud_tip");
    await page.mouse.move(600, 400);
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.paused = false; });

    // 엘리트: 확률로 유물이 바닥에 떨어지고(여기서는 확률을 1로 올려 확인합니다), 다가가면 얻습니다
    await goRoom(7, "elite");
    await page.evaluate(async function () { const { CONFIG } = await import("/src/config.js"); window.__relicChance = CONFIG.rooms.eliteRelicChance; CONFIG.rooms.eliteRelicChance = 1; });
    await killAll("elite");
    await page.evaluate(async function () { const { CONFIG } = await import("/src/config.js"); CONFIG.rooms.eliteRelicChance = window.__relicChance; });
    await page.waitForTimeout(700);
    const dropSpots = await page.evaluate(async function () { const { relicDropSpots } = await import("/src/drop.js"); return relicDropSpots(); });
    s = await state();
    check("엘리트를 잡으면 유물이 바닥에 떨어짐(구슬처럼 빨려 오지 않고 그 자리에 있음)", dropSpots.length === 1 && s.relics.length === 1 && s.relics.indexOf(dropSpots[0].id) === -1, { spots: dropSpots, relics: s.relics });
    check("엘리트를 잡은 순간에는 알림 글이 없음('엘리트 처치!'는 2026-12-04에 없앰. 유물이 떨어졌다는 글도 없음)", s.toast.indexOf("엘리트") === -1 && s.toasts.every(function (t) { return t.indexOf("엘리트") === -1; }), { toast: s.toast, toasts: s.toasts });
    await killAll();
    await waitSettle();
    s = await state();
    check("바닥의 유물을 줍지 않아도 방의 차례는 기다리지 않음(엘리트 3택이 뜸)", s.shop && s.shopTitle === "엘리트 보상" && s.relics.length === 1, { shop: s.shop, title: s.shopTitle });
    await pickAll();
    await standAt(dropSpots[0].x, dropSpots[0].z);
    await page.waitForTimeout(1500);
    s = await state();
    check("제단과 엘리트가 주는 유물은 등반 중 묶음의 것이고 얻은 곳이 남음(제단 / 엘리트)", s.relics.every(function (id) { return cfg.relics.find(function (r) { return r.id === id; }).group.indexOf("climb") !== -1; }) &&
      s.relicFrom[s.relics[0]] === "altar" && s.relicFrom[dropSpots[0].id] === "elite" && s.startMarks === 0, { relics: s.relics, from: s.relicFrom });
    check("다가가면 자동으로 얻음(알림, 유물 줄 2칸)", s.relics.length === 2 && s.relics.indexOf(dropSpots[0].id) !== -1 && s.toast.indexOf("유물 획득: ") === 0 && s.relicSlots === 2, { relics: s.relics, toast: s.toast, slots: s.relicSlots });
    // 줍지 않고 방을 나가면 놓칩니다(디렉터, 2026-11-27): 유물 하나를 바닥에 놓고 다음 방으로 갑니다
    const leftBehind = await page.evaluate(async function () {
      const { spawnRelicDrop, relicsOnFloor } = await import("/src/drop.js");
      const { availableRelics } = await import("/src/perk.js");
      const id = spawnRelicDrop({ x: 6, z: 6 }, availableRelics("climb")[0].id);
      return { id: id, onFloor: relicsOnFloor() };
    });
    await goRoom(8, "normal");
    const afterLeave = await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const { relicsOnFloor } = await import("/src/drop.js");
      return { relics: Object.keys(game.relics), onFloor: relicsOnFloor() };
    });
    check("바닥의 유물을 줍지 않고 방을 나가면 놓침(얻지 못하고 바닥에서도 사라짐)", leftBehind.onFloor === 1 && afterLeave.onFloor === 0 && afterLeave.relics.length === 2 && afterLeave.relics.indexOf(leftBehind.id) === -1,
      { left: leftBehind, after: afterLeave });
    const chanceCheck = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      return { elite: window.__realRelicChance, altar: CONFIG.altar.outcomes.filter(function (o) { return o.kind === "relic"; })[0].chance,
        sum: CONFIG.altar.outcomes.reduce(function (t, o) { return t + o.chance; }, 0) };
    });
    check("유물의 확률: 엘리트 10%, 제단 10%(제단 결과의 합은 1)", chanceCheck.elite === 0.1 && chanceCheck.altar === 0.1 && Math.abs(chanceCheck.sum - 1) < 0.0001, chanceCheck);

    // 유물의 규칙(D-3단계. 2026-11-29): 유물을 쥐었다 놓으며 값을 확인한 뒤 유물이 없는 상태로 돌려놓습니다(뒤의 확인이 유물의 영향을 받지 않게)
    // 적의 몸빛(디렉터, 2026-11-29): 예고할 때 몸 전체가 빛나지 않고 침식 균열과 림 라이트가 보라로 켜집니다. 게임의 몹 갱신(updateEnemies)을 한 프레임씩 돌려 봅니다
    const mobLook = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { spawnMob, spawnElite, removeEnemy, updateEnemies } = await import("/src/enemy.js");
      const { rimOf } = await import("/src/rim.js");
      const read = function (e) {
        const rim = rimOf(e.mat);
        return { signal: e.signal, body: e.mat.color.getHexString(), glow: e.mat.emissiveIntensity > 0 ? e.mat.emissive.getHexString() : "", crack: e.crackMat.color.getHexString(), rim: rim.color.toString(16), rimStrength: Math.round(rim.strength * 100) / 100 };
      };
      const m = spawnMob("melee", { x: 8, y: 0, z: 8 });
      const el = spawnElite("shooter", ["swift"], { x: 10, y: 0, z: 8 });
      const out = { eliteBody: el.mat.color.getHexString(), eliteCrack: !!el.crackMat, light: CONFIG.colors.decorGlow.toString(16) };
      m.state = "recover"; m.timer = 5; m.flash = 0;
      updateEnemies(0.001);
      out.idle = read(m);
      m.state = "windup"; m.attack = "melee"; m.timer = 0.2; m.windupTotal = 0.3;
      updateEnemies(0.001);
      out.windup = read(m);
      m.flash = 0.1;
      updateEnemies(0.001);
      out.hit = read(m);
      m.flash = 0;
      // 공격하는 순간의 몸빛은 돌진 중인 돌진 몹으로 봅니다(근접 몹의 휘두르기는 예고가 끝나는 순간에 판정이라 그 상태가 없습니다)
      const dash = spawnMob("lunger", { x: 9, y: 0, z: 6 });
      dash.state = "lunge"; dash.attack = "lunge"; dash.timer = 5; dash.lungeHit = true;
      updateEnemies(0.001);
      out.strike = read(dash);
      removeEnemy(dash);
      m.state = "recover"; m.timer = 5;
      updateEnemies(0.001);
      out.after = read(m);
      out.want = { rim: Math.round(CONFIG.enemy.look.rim.strength * 0.9 * 100) / 100, calm: CONFIG.enemy.look.rim.calm.strength };   // 적의 평소 림은 캐릭터의 림(CONFIG.rim)과 따로입니다
      removeEnemy(m);
      removeEnemy(el);
      return out;
    });
    check("적의 몸빛: 평소에는 어두운 몸(4a4458)·꺼진 균열·림은 조명색. 예고 = 몸은 빛나지 않고 균열과 림이 보라(9b5cff), 공격하는 순간 = 밝은 보라(d9c2ff), 끝나면 평소로. 엘리트도 같은 몸 색과 균열",
      mobLook.idle.signal === "none" && mobLook.idle.body === "4a4458" && mobLook.idle.glow === "" && mobLook.idle.rim === mobLook.light && mobLook.idle.rimStrength === mobLook.want.calm &&
      mobLook.windup.signal === "windup" && mobLook.windup.glow === "" && mobLook.windup.crack !== mobLook.idle.crack && mobLook.windup.rim === "9b5cff" && mobLook.windup.rimStrength === mobLook.want.rim &&
      mobLook.strike.signal === "strike" && mobLook.strike.rim === "d9c2ff" && mobLook.strike.glow === "" &&
      mobLook.after.crack === mobLook.idle.crack && mobLook.after.rim === mobLook.light && mobLook.eliteBody === "4a4458" && mobLook.eliteCrack, mobLook);

    // 용의 몸 막기(2026-11-30)는 용만입니다: 탑의 방에서는 몹과 엘리트의 몸에 겹쳐 서 있어도 밀려나지 않습니다(그전과 같음)
    const mobPass = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { game } = await import("/src/state.js");
      const { spawnMob, spawnElite, removeEnemy, updateEnemies } = await import("/src/enemy.js");
      const { updateBoss } = await import("/src/boss.js");
      const { player } = await import("/src/player.js");
      const keepPaused = game.paused;
      const keep = player.position.clone();
      const out = {};
      const list = [["mob", spawnMob("melee", { x: keep.x + 0.2, y: 0, z: keep.z })], ["elite", spawnElite("melee", [], { x: keep.x + 0.3, y: 0, z: keep.z })]];
      for (const pair of list) {
        const e = pair[1];
        e.state = "recover"; e.timer = 5;   // 공격하지 않게 붙잡아 둡니다
        for (let i = 0; i < 5; i++) { updateEnemies(0.001); updateBoss(0.001); }   // 아주 짧게만 돌립니다(방의 다른 몹이 움직여 뒤의 확인이 달라지지 않게). 막는 규칙이 있다면 한 프레임에 밀려납니다
        out[pair[0]] = { moved: Math.round(player.position.distanceTo(keep) * 1000) / 1000, dist: Math.round(Math.hypot(player.position.x - e.group.position.x, player.position.z - e.group.position.z) * 100) / 100, touch: e.radius + CONFIG.player.radius };
        removeEnemy(e);
        player.position.copy(keep);
      }
      game.paused = keepPaused;
      return out;
    });
    check("탑의 방에서는 몹과 엘리트의 몸이 플레이어를 막지 않음(용의 몸 막기는 용만): 몸에 겹쳐 서 있어도 플레이어가 밀려나지 않음",
      mobPass.mob.moved === 0 && mobPass.mob.dist < mobPass.mob.touch && mobPass.elite.moved === 0 && mobPass.elite.dist < mobPass.elite.touch, mobPass);
    check("적의 몸빛: 맞은 순간에는 몸 전체가 흰색이고 균열과 림은 예고를 계속 알림",
      mobLook.hit.glow === "ffffff" && mobLook.hit.crack === mobLook.windup.crack && mobLook.hit.rim === "9b5cff", mobLook.hit);

    // 침식 칸의 그리기(2026-11-29. H 전에 묶음): 칸이 몇 개든 그리는 물체는 층 셋(막, 보라 기운, 테두리)뿐이고 칸마다 물체를 만들지 않습니다
    const erosionDraw = await page.evaluate(async function () {
      const { scene } = await import("/src/scene.js");
      const { pickCells, erodeCells, warnCells, clearErosion, erosionDrawInfo } = await import("/src/erosion.js");
      const { player } = await import("/src/player.js");
      const count = function () { let n = 0; scene.traverse(function () { n += 1; }); return n; };
      const out = { before: erosionDrawInfo(), objects: count() };
      const eroded = pickCells(player.position.x, player.position.z, 40, 5);
      erodeCells(eroded, "check");
      out.eroded = erosionDrawInfo();
      const warned = pickCells(player.position.x, player.position.z, 40, 2);
      warnCells(warned, "check");
      out.warned = erosionDrawInfo();
      out.objectsWith = count();
      clearErosion();
      out.cleared = erosionDrawInfo();
      out.picked = [eroded.length, warned.length].join();
      return out;
    });
    check("침식 칸의 그리기: 칸이 늘어도 장면의 물체 수는 그대로(층 셋에 모아 그림). 침식된 칸 5개 = 네모 30개(막 1 + 기운 1 + 테두리 4), 예고 중인 칸 2개 = 네모 10개(막 없음), 지우면 0",
      erosionDraw.before.cells === 0 && erosionDraw.before.meshes === 3 && erosionDraw.picked === "5,2" && erosionDraw.eroded.quads === 30 && erosionDraw.warned.quads === 40 && erosionDraw.warned.cells === 7 &&
      erosionDraw.objectsWith === erosionDraw.objects && erosionDraw.cleared.quads === 0 && erosionDraw.cleared.cells === 0, erosionDraw);

    const relicRules = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { game } = await import("/src/state.js");
      const perk = await import("/src/perk.js");
      const { addXp } = await import("/src/progress.js");
      const { hitPlayer } = await import("/src/player.js");
      const { spawnMob, spawnElite, removeEnemy } = await import("/src/enemy.js");
      const kept = { perks: game.perks, xp: game.xp, xpTotal: game.xpTotal, level: game.level, time: game.time };
      const own = function (ids) { game.relics = {}; for (const id of ids) game.relics[id] = true; };
      const out = {};
      // 1) 3택의 등급 가중치
      const w = function (ids, kind) { own(ids); return perk.rarityWeights(kind).join(); };
      out.w = {
        base: w([], "level"), baseElite: w([], "elite"), baseShop: w([], "shop"),
        dice: w(["luckyDice"], "level"), diceElite: w(["luckyDice"], "elite"), diceShop: w(["luckyDice"], "shop"),
        alchemyShop: w(["alchemy"], "shop"), alchemyLevel: w(["alchemy"], "level"), alchemyElite: w(["alchemy"], "elite"), both: w(["luckyDice", "alchemy"], "shop"),
        glass: w(["glassCannon"], "level"), glassElite: w(["glassCannon"], "elite"), glassShop: w(["glassCannon"], "shop"),
        short: w(["shortGlass"], "level"), shortElite: w(["shortGlass"], "elite"),
        twice: w(["glassCannon", "shortGlass"], "level"), diceGlass: w(["luckyDice", "glassCannon"], "level"),
      };
      // 2) 넓은 시야: 레벨업 3택만 4장
      game.perks = {};
      own(["wideView"]);
      out.choices = [perk.choiceCount("level"), perk.choiceCount("elite"), perk.choiceCount("shop")].join();
      const four = perk.rollChoices(perk.rarityWeights("level"), null, perk.choiceCount("level"));
      out.four = four.length + ":" + new Set(four.map(function (c) { return c.perk.id; })).size;
      // 3) 레어 이상: 일반이 한 번도 나오지 않음
      own(["glassCannon"]);
      out.commons = 0;
      for (let i = 0; i < 300; i++) for (const c of perk.rollChoices(perk.rarityWeights("level"))) if (c.rarity === 0) out.commons += 1;
      // 4) 한 방향: 가진 계열(연타)의 퍼크가 나오는 비율
      perk.takePerk(perk.perkById("quickHands"), 0);
      const share = function () {
        let hit = 0, all = 0;
        for (let i = 0; i < 1200; i++) for (const c of perk.rollChoices(perk.rarityWeights("level"))) { all += 1; if (c.perk.family === "combo") hit += 1; }
        return hit / all;
      };
      own([]);
      out.plainShare = share();
      own(["oneWay"]);
      out.pushedShare = share();
      game.perks = {};
      // 5) 경험치: 갈증 +30%, 굶주린 탑 2배, 둘 다면 합(+130%). 소수는 다음 구슬에 얹음(작은 구슬 10개 = 13)
      const gain = function (ids, list) { own(ids); game.xpCarry = 0; const before = game.xpTotal; for (const v of list) addXp(v, null, null); return game.xpTotal - before; };
      out.xp = [gain([], [10]), gain(["thirst"], [10]), gain(["hungryTower"], [10]), gain(["thirst", "hungryTower"], [10]), gain(["thirst"], [1, 1, 1, 1, 1, 1, 1, 1, 1, 1])].join();
      game.xp = kept.xp; game.xpTotal = kept.xpTotal; game.level = kept.level; game.xpCarry = 0;
      // 6) 굶주린 탑: 탑의 몹과 엘리트의 체력 +50%
      own([]);
      const m0 = spawnMob("melee", { x: 8, y: 0, z: 8 });
      const e0 = spawnElite("melee", [], { x: 9, y: 0, z: 8 });
      own(["hungryTower"]);
      const m1 = spawnMob("melee", { x: 10, y: 0, z: 8 });
      const e1 = spawnElite("melee", [], { x: 11, y: 0, z: 8 });
      out.hp = [m0.maxHp, m1.maxHp, e0.maxHp, e1.maxHp].join();
      out.hpWant = [CONFIG.enemy.baseHp, Math.round(CONFIG.enemy.baseHp * 1.5), e0.maxHp, Math.round(e0.maxHp * 1.5)].join();
      for (const e of [m0, e0, m1, e1]) removeEnemy(e);
      // 7) 유리 대포: 피격으로 잃는 시간 +50%
      const hurt = function (ids) {
        own(ids);
        game.invuln = 0; game.rollInvuln = 0; game.buffs.invuln = 0;
        const before = game.time;
        hitPlayer(10, null);
        return Math.round((before - game.time) * 100) / 100;
      };
      out.hurt = [hurt([]), hurt(["glassCannon"])].join();
      game.invuln = 0;
      game.time = kept.time;
      // 8) 정비소: 단골손님의 값(초 단위로 올림), 무료 재추첨의 횟수
      const prices = [CONFIG.workshop.prices.draw, CONFIG.workshop.prices.upgrade, CONFIG.workshop.prices.swap, CONFIG.workshop.prices.reroll, 30, 25];
      own([]);
      out.pricesBase = prices.map(perk.workshopPrice).join();
      own(["regular"]);
      out.pricesCut = prices.map(perk.workshopPrice).join();
      own(["freeReroll"]);
      game.freeRerollsUsed = 0;
      out.free = perk.freeRerollsLeft();
      own([]);
      out.freeNone = perk.freeRerollsLeft();
      game.perks = kept.perks;
      game.relics = {};
      game.relicFrom = {};
      game.relicPickups.length = 0;
      return out;
    });
    check("유물의 등급 가중치: 기본 60 / 29 / 9 / 2, 엘리트 0 / 60 / 30 / 10", relicRules.w.base === "60,29,9,2" && relicRules.w.baseElite === "0,60,30,10" && relicRules.w.baseShop === "60,29,9,2", relicRules.w);
    check("행운의 주사위: 모든 3택(레벨업, 엘리트, 정비소)에 일반 -20, 레어 +10, 전설 +7, 신화 +3(0 아래로는 안 내려감)",
      relicRules.w.dice === "40,39,16,5" && relicRules.w.diceElite === "0,70,37,13" && relicRules.w.diceShop === "40,39,16,5", relicRules.w);
    check("연금술: 정비소의 3택에만 같은 값, 주사위와는 더해짐(20 / 49 / 23 / 8)", relicRules.w.alchemyShop === "40,39,16,5" && relicRules.w.alchemyLevel === "60,29,9,2" && relicRules.w.alchemyElite === "0,60,30,10" && relicRules.w.both === "20,49,23,8", relicRules.w);
    check("유리 대포: 레벨업·엘리트 3택이 레어 이상(나머지의 비율 그대로), 정비소의 3택은 그대로 / 짧은 모래시계: 레벨업만",
      relicRules.w.glass === "0,29,9,2" && relicRules.w.glassElite === "0,60,30,10" && relicRules.w.glassShop === "60,29,9,2" && relicRules.w.short === "0,29,9,2" && relicRules.w.shortElite === "0,60,30,10" && relicRules.commons === 0,
      { w: relicRules.w, commons: relicRules.commons });
    check("같은 효과가 겹치면 한 번만(유리 대포 + 짧은 모래시계 = 하나일 때와 같음). 주사위 + 유리 대포 = 0 / 39 / 16 / 5", relicRules.w.twice === relicRules.w.glass && relicRules.w.diceGlass === "0,39,16,5", relicRules.w);
    check("넓은 시야: 레벨업 3택만 4장(엘리트와 정비소는 3장), 4장은 서로 다른 퍼크", relicRules.choices === "4,3,3" && relicRules.four === "4:4", { choices: relicRules.choices, four: relicRules.four });
    check("한 방향: 이미 가진 계열의 퍼크가 더 잘 나옴(가중치 2배)", relicRules.pushedShare > relicRules.plainShare * 1.35 && relicRules.pushedShare < relicRules.plainShare * 2.05,
      { plain: Math.round(relicRules.plainShare * 1000) / 1000, pushed: Math.round(relicRules.pushedShare * 1000) / 1000 });
    check("경험치: 갈증 +30%, 굶주린 탑 2배, 둘 다면 +130%, 소수는 다음 구슬에 얹어 정수로(작은 구슬 10개 = 13)", relicRules.xp === "10,13,20,23,13", relicRules.xp);
    check("굶주린 탑: 탑의 몹과 엘리트의 체력 +50%", relicRules.hp === relicRules.hpWant, { hp: relicRules.hp, want: relicRules.hpWant });
    check("유리 대포: 피격으로 잃는 시간 +50%(10초 → 15초)", relicRules.hurt === "10,15", relicRules.hurt);
    check("단골손님: 정비소의 값 -20%, 초 단위로 올림(15 / 10 / 5 / 3 / 30 / 25 → 12 / 8 / 4 / 3 / 24 / 20)", relicRules.pricesBase === "15,10,5,3,30,25" && relicRules.pricesCut === "12,8,4,3,24,20", { base: relicRules.pricesBase, cut: relicRules.pricesCut });
    check("무료 재추첨: 무료 리롤 3번(없으면 0번)", relicRules.free === 3 && relicRules.freeNone === 0, { free: relicRules.free, none: relicRules.freeNone });

    // 넓은 시야를 쥐고 레벨업 3택을 실제로 띄웁니다: 카드 4장
    await goRoom(8, "normal");
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.relics = { wideView: true }; });
    await addXp(200);
    await killAll();
    await waitSettle();
    await page.waitForTimeout(3200);
    s = await state();
    check("넓은 시야: 레벨업 3택 창에 카드가 4장", s.shop && s.cards === 4 && s.shopTitle.indexOf("레벨 업") === 0, { cards: s.cards, title: s.shopTitle });
    await shoot("relic_wide_view");
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.relics = {}; });
    await pickAll();

    // 금고 열쇠: 황금 상자가 서 있는 동안 시계가 절반 속도, 때릴 때 등급이 오를 확률 1.5배
    await goRoom(9, "gold");
    const vault = await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const { hitChest, chestClockRate } = await import("/src/chest.js");
      // 시계가 줄어든 양 ÷ 그동안 흐른 게임 시간. 게임 시간은 game.sinceAttack(마지막 공격부터 흐른 시간. 매 프레임 게임의 dt만큼 늡니다)으로 잽니다.
      // 실제 시간으로 나누면 방을 막 만든 직후처럼 프레임이 느린 구간에서 값이 낮게 나옵니다(게임의 한 프레임은 0.05초까지만 셉니다)
      const rate = function (ms) {
        return new Promise(function (resolve) {
          const before = game.time;
          const clock0 = game.sinceAttack;
          const t0 = performance.now();
          const tick = function () {
            if (performance.now() - t0 >= ms) resolve((before - game.time) / Math.max(1e-6, game.sinceAttack - clock0)); else requestAnimationFrame(tick);
          };
          tick();
        });
      };
      const out = {};
      game.relics = {};
      game.paused = false;
      // 3택은 무작위라 앞에서 "시간 동결"을 골랐을 수 있습니다: 몹을 잡을 때 쌓인 정지 시간이 남아 있으면 시계가 멈춰 있어 재지 못합니다. 퍼크를 잠깐 비우고 정지 시간을 0으로 둡니다
      const keptPerks = game.perks;
      game.perks = {};
      game.freeze = 0;
      out.rateNone = chestClockRate();
      out.lossNone = await rate(1200);
      out.labelNone = document.getElementById("clockFrozen").textContent;
      game.relics = { vaultKey: true };
      out.rateKey = chestClockRate();
      out.lossKey = await rate(1200);
      out.labelKey = document.getElementById("clockFrozen").textContent;
      // 등급 승급: 난수를 0.09로 고정합니다(검의 기본 확률 0.074보다 크고 1.5배인 0.111보다 작습니다). 열쇠가 없으면 안 오르고 있으면 오릅니다
      const keep = Math.random;
      Math.random = function () { return 0.09; };
      game.relics = {};
      // 등급이 올랐는지는 상자의 등급 번호로 봅니다(알림 글 "○○ 등급으로 상승!"은 2026-12-04에 없앴습니다)
      const { chestGrade } = await import("/src/chest.js");
      const grade0 = chestGrade();
      hitChest({ x: 0, z: 3 });
      out.upNone = chestGrade() > grade0;
      const grade1 = chestGrade();
      game.relics = { vaultKey: true };
      hitChest({ x: 0, z: 3 });
      out.upKey = chestGrade() > grade1;
      out.noToast = game.toasts.every(function (t) { return t.text.indexOf("등급") === -1; });
      Math.random = keep;
      game.relics = {};
      game.perks = keptPerks;
      return out;
    });
    check("금고 열쇠: 황금 상자가 서 있는 동안 시계가 절반 속도(없으면 보통 속도), 시계 아래에 '느리게 ×0.5'",
      vault.rateNone === 1 && vault.rateKey === 0.5 && vault.lossNone > 0.8 && vault.lossNone < 1.2 && vault.lossKey > 0.38 && vault.lossKey < 0.62 && vault.labelNone === "" && vault.labelKey === "느리게 ×0.5", vault);
    check("금고 열쇠: 상자를 때릴 때 등급이 오를 확률 1.5배(같은 난수에서 열쇠가 있을 때만 오름)", !vault.upNone && vault.upKey && vault.noToast, vault);
    await goRoom(9, "normal");
    const afterChest = await page.evaluate(async function () { const { game } = await import("/src/state.js"); const { chestClockRate } = await import("/src/chest.js"); game.relics = { vaultKey: true }; const r = chestClockRate(); game.relics = {}; return r; });
    check("금고 열쇠: 황금 상자가 없는 방에서는 시계가 보통 속도", afterChest === 1, afterChest);

    // 엘리트 3택의 등급: 여러 번 뽑아 일반이 한 번도 없는지
    const eliteRoll = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { rollChoices } = await import("/src/perk.js");
      const count = [0, 0, 0, 0];
      for (let i = 0; i < 400; i++) for (const c of rollChoices(CONFIG.rooms.eliteRarities)) count[c.rarity] += 1;   // 유물이 없으면 rarityWeights("elite")가 이 값입니다(위의 확인)
      return count;
    });
    check("엘리트 3택의 등급: 일반은 나오지 않고 레어 > 전설 > 신화", eliteRoll[0] === 0 && eliteRoll[1] > eliteRoll[2] && eliteRoll[2] > eliteRoll[3] && eliteRoll[3] > 0, eliteRoll);

    // ── 5) 바이옴 두 구간(2026-12-04: 넷 → 둘. 10층 단위) ──
    console.log("5) 바이옴과 위험도 단계");
    const biomes = [];
    for (const floor of [1, 5, 6, 10, 11, 15, 16, 20]) {
      await goRoom(floor, "normal");
      s = await state();
      biomes.push(floor + ":" + s.biome + ":" + s.tier + ":" + s.tierUsed);
    }
    check("바이옴은 10층마다(청록 → 초록). 위험도는 1 ~ 10층 0단계, 11 ~ 20층 2단계(1단계는 쓰는 구간 없음)",
      biomes.join(" ") === "1:teal:0:0 5:teal:0:0 6:teal:0:0 10:teal:0:0 11:green:2:2 15:green:2:2 16:green:2:2 20:green:2:2", biomes);

    // 개발자 모드: 층 이동과 경험치 더하기
    const jumped = await page.evaluate(async function () {
      const { jumpToFloor } = await import("/src/run.js");
      return jumpToFloor(17);
    });
    await page.waitForTimeout(600);
    s = await state();
    check("개발자 모드의 층 이동(17층, 둘째 구간 = 초록)", jumped && s.floor === 17 && s.biome === "green" && s.roomKind === "normal", { floor: s.floor, biome: s.biome });
    const devBefore = s.xpTotal;
    await page.locator("#devToggle").click();
    await page.locator("#devXp").fill("30");
    await page.locator("#devXpAdd").click();
    await page.waitForTimeout(200);
    s = await state();
    check("개발자 모드의 경험치 더하기(+30)", s.xpTotal === devBefore + 30, { before: devBefore, after: s.xpTotal, toast: s.toast });
    const devRelics = s.relics.length;
    await page.locator("#devRelic").click();
    await page.waitForTimeout(200);
    s = await state();
    check("개발자 모드의 유물 주기(+1. 묶음의 기본은 등반 중: 목록의 첫 번째)", s.relics.length === devRelics + 1 && s.relics.indexOf("luckyDice") !== -1 && s.relicFrom.luckyDice === "dev", { relics: s.relics, toast: s.toast });
    await page.locator("#devRelicGroup").selectOption("shop");
    await page.locator("#devRelic").click();
    await page.waitForTimeout(200);
    s = await state();
    check("개발자 모드: 묶음을 정비소로 바꾸면 정비소 유물을 줌", s.relics.indexOf("dragonScale") !== -1, s.relics);
    // 시작 유물 바꾸기: 없음 → 시작 유물을 차례로(이미 가진 행운의 주사위는 건너뜀) → 없음. 탑 안에서는 시계를 건드리지 않습니다
    // (버튼을 한 번의 평가 안에서 잇달아 눌러 그사이에 시간이 흐르지 않게 합니다: 방의 몹에게 맞으면 시계가 줄어 "시계가 그대로"를 볼 수 없습니다)
    const devStartKept = await page.evaluate(async function () { const { game } = await import("/src/state.js"); return { perks: JSON.stringify(game.perks), time: game.time }; });
    const devStarts = await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const seen = [];
      for (let i = 0; i < 6; i++) {
        document.getElementById("devStartRelic").click();
        seen.push(String(game.startRelic));
      }
      return seen;
    });
    const devStartAfter = await page.evaluate(async function (kept) {
      const { game } = await import("/src/state.js");
      const out = { blade: !!game.perks.magicBlade, pet: !!game.perks.shadowPet, timeDiff: Math.abs(game.time - kept.time), relics: Object.keys(game.relics) };
      game.perks = JSON.parse(kept.perks);   // 서약이 준 퍼크와 개발자 모드로 준 유물을 걷어 냅니다(뒤의 확인이 유물의 영향을 받지 않게)
      game.relics = {};
      game.relicFrom = {};
      game.startRelic = null;
      return out;
    }, devStartKept);
    check("개발자 모드의 시작 유물 바꾸기: 차례로 바뀌고 끝에는 없음(가진 주사위는 건너뜀). 서약은 퍼크를 주고, 탑 안에서는 시계가 그대로",
      devStarts.join() === "bladeOath,shadowOath,shortGlass,hungryTower,vaultKey,null" && devStartAfter.blade && devStartAfter.pet && devStartAfter.timeDiff < 0.5 && devStartAfter.relics.join() === "luckyDice,dragonScale",
      { seen: devStarts, after: devStartAfter });
    await page.locator("#devRelicGroup").selectOption("climb");
    await page.locator("#devToggle").click();
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.paused = true; });   // 몹이 움직이지 않게 멈춰 두고 찍습니다
    await page.waitForTimeout(300);
    await shoot("tower_floor17");
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.paused = false; });

    // ── 5-2) 새 몹과 바닥 칸 침식, 엘리트 특성(C-1단계. 2026-11-27) ──
    console.log("5-2) 새 몹, 바닥 칸 침식, 엘리트 특성");
    // 구간마다 나오는 종류: 방에 들어가 몹의 종류를 셉니다(몹 수는 4 ~ 5마리 무작위라 종류의 집합으로 봅니다)
    const zoneSets = [];
    for (const floor of [1, 6, 11, 16]) {
      await goRoom(floor, "normal");
      const kinds = await page.evaluate(async function () {
        const { enemies } = await import("/src/state.js");
        return enemies.map(function (e) { return e.kind; }).sort();
      });
      zoneSets.push(floor + ":" + Array.from(new Set(kinds)).sort().join("+") + "(" + kinds.length + ")");
    }
    check("구간마다 나오는 종류(2026-12-04: 두 구간): 1 ~ 10층 근접·돌진·사수 / 11 ~ 20층 + 침식술사(네 종류)",
      zoneSets[0].indexOf("1:lunger+melee+shooter(") === 0 && zoneSets[1].indexOf("6:lunger+melee+shooter(") === 0 &&
      zoneSets[2].indexOf("11:eroder+lunger+melee+shooter(") === 0 && zoneSets[3].indexOf("16:eroder+lunger+melee+shooter(") === 0, zoneSets);
    const mixTable = await page.evaluate(async function () {
      const { mixFor } = await import("/src/enemy.js");
      const out = {};
      for (let zone = 0; zone < 4; zone++) for (const n of [4, 5]) out[zone + "/" + n] = mixFor(n, zone).join(",");
      const { CONFIG } = await import("/src/config.js");
      out.rows = CONFIG.enemy.mix.length;
      out.zoneTiers = CONFIG.enemy.danger.zoneTiers.join();
      out.tiers = CONFIG.enemy.danger.tiers.length;
      out.traits = CONFIG.enemy.eliteTraits.countByZone.join();
      return out;
    });
    check("구간별 구성표(최대 나머지 방식. 두 줄): 몹 수가 같으면 구성도 같음. 표보다 높은 구간은 마지막 줄. 위험도의 표는 세 단계 그대로이고 구간의 연결만 0 · 2, 엘리트의 특성 수는 1 · 2",
      mixTable.rows === 2 && mixTable["0/4"] === "melee,melee,lunger,shooter" && mixTable["0/5"] === "melee,melee,lunger,lunger,shooter" && mixTable["1/4"] === "melee,lunger,shooter,eroder" &&
      mixTable["1/5"] === "melee,melee,lunger,shooter,eroder" && mixTable["3/5"] === mixTable["1/5"] && mixTable.zoneTiers === "0,2" && mixTable.tiers === 3 && mixTable.traits === "1,2", mixTable);
    const removedPatterns = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const t = CONFIG.enemy.types;
      return { meleeArea: !!t.melee.area, lungerProjectile: !!t.lunger.projectile, tiers: CONFIG.enemy.danger.tiers.map(function (x) { return x.patterns.join("+"); }), combo: !!t.melee.combo, redirect: !!t.lunger.redirect };
    });
    check("근접 몹의 장판과 돌진 몹의 투사체는 없고, 2연타와 방향 전환은 그대로", !removedPatterns.meleeArea && !removedPatterns.lungerProjectile && removedPatterns.combo && removedPatterns.redirect &&
      removedPatterns.tiers.join(" ") === " combo+redirect combo+redirect", removedPatterns);

    // 몹 하나만 남긴 방을 만듭니다(그 방의 몹을 치우고 kind를 at 자리에 놓음). 맞아서 시간을 잃지 않게 제단의 무적 버프를 겁니다(침식 칸은 지형이라 무적이어도 줍니다)
    const soloRoom = async function (floor, kind, at) {
      await goRoom(floor, "normal");
      await page.evaluate(async function (args) {
        const { game, enemies, room } = await import("/src/state.js");
        const { removeEnemy, spawnMob } = await import("/src/enemy.js");
        const { player } = await import("/src/player.js");
        while (enemies.length > 0) removeEnemy(enemies[0]);
        room.pillars.length = 0;   // 기둥의 충돌을 끕니다: 몹을 놓은 자리가 기둥에 걸리면 밀려나서 거리의 확인이 가끔 틀렸습니다(판마다 기둥의 자리가 다릅니다)
        player.position.set(0, 0, 2);
        game.buffs.invuln = 999;
        window.__solo = spawnMob(args.kind, { x: args.x, y: 0, z: args.z });   // 자리는 x, y, z만 읽습니다(Vector3.copy)
      }, { kind: kind, x: at[0], z: at[1] });
    };
    const soloDist = function () {
      return page.evaluate(async function () {
        const { player } = await import("/src/player.js");
        const e = window.__solo;
        return Math.hypot(e.group.position.x - player.position.x, e.group.position.z - player.position.z);
      });
    };

    // 사수: 가까이 있어도 물러나지 않고(디렉터, 2026-11-27: 몹은 도망치지 않는다), 예고선(보라 띠) 뒤 투사체를 쏩니다
    await soloRoom(6, "shooter", [0, -1]);
    const shooterStart = await soloDist();
    let shooterWindup = null;
    for (let i = 0; i < 40 && !shooterWindup; i++) {
      await page.waitForTimeout(100);
      shooterWindup = await page.evaluate(async function () {
        const e = window.__solo;
        if (e.state === "windup" && e.attack === "projectile" && e.marks.projectile.visible) {
          const { game } = await import("/src/state.js");
          game.paused = true;   // 예고선이 보이는 순간에 멈춰 찍습니다
          return { dist: 0 };
        }
        return null;
      });
    }
    if (shooterWindup) {
      shooterWindup.dist = await soloDist();
      await page.waitForTimeout(200);
      await shoot("shooter_windup");
      await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.paused = false; });
    }
    let shots = 0;
    for (let i = 0; i < 20 && shots === 0; i++) {
      await page.waitForTimeout(100);
      shots = await page.evaluate(async function () { const { projectileCount } = await import("/src/enemy.js"); return projectileCount(); });
    }
    await page.waitForTimeout(1500);
    const shooterEnd = await soloDist();
    // 처음 거리는 3칸으로 놓지만, 그 방의 기둥(판마다 자리가 다름)에 걸리면 조금 밀려 3.1칸쯤이 되기도 합니다. 그래서 "처음 거리에서 멀어지지 않았는지"로 봅니다
    check("사수: 플레이어가 가까워도 물러나지 않음(3칸 그대로)", shooterStart <= 3.5 && shooterEnd <= shooterStart + 0.3, { start: shooterStart, end: shooterEnd });
    check("사수: 보라 예고선(띠) 뒤에 투사체를 쏨", !!shooterWindup && shots > 0, { windup: shooterWindup, shots: shots });
    const shooterInfo = await page.evaluate(function () { const e = window.__solo; return { hp: e.maxHp, color: e.type.color.toString(16) }; });
    // 몹의 체력은 설정에서 계산합니다(2026-11-29: 기본 20 → 33, 사수·침식술사의 배수 0.8 → 0.6. 숫자를 적어 두면 값을 바꿀 때마다 틀립니다)
    const hpWant = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const c = CONFIG.enemy;
      return { base: c.baseHp, shooter: Math.round(c.baseHp * c.types.shooter.hpMult), eroder: Math.round(c.baseHp * c.types.eroder.hpMult), elite: Math.round(c.baseHp * c.elite.hpMult) };
    });
    // 멀리서는 다가오다 멈춤: 16칸 떨어뜨려 놓고 기다립니다(사수 stopAt 10칸, 침식술사 12칸)
    const farApproach = async function (floor, kind) {
      await soloRoom(floor, kind, [0, 0]);
      const start = await page.evaluate(async function () {
        const { room } = await import("/src/state.js");
        const { player } = await import("/src/player.js");
        // 플레이어는 방의 앞쪽 가운데, 몹은 그 앞(뒤쪽 벽 방향) 16칸(방이 짧으면 뒤쪽 벽 앞까지)
        player.position.set(0, 0, room.halfH - 1.5);
        const z = Math.max(-room.halfH + 1.5, room.halfH - 1.5 - 16);
        window.__solo.group.position.set(0, 0, z);
        return room.halfH - 1.5 - z;
      });
      await page.waitForTimeout(4500);
      const end = await soloDist();
      await page.waitForTimeout(800);
      const later = await soloDist();
      return { start: start, end: end, later: later };
    };
    const shooterFar = await farApproach(6, "shooter");
    check("사수: 멀리서는 다가오다 10칸에서 멈춤", shooterFar.start > 12 && shooterFar.end <= 10.2 && shooterFar.end >= 9.4 && Math.abs(shooterFar.later - shooterFar.end) < 0.2, shooterFar);
    const eroderFar = await farApproach(11, "eroder");
    check("침식술사: 멀리서는 다가오다 12칸에서 멈춤", eroderFar.start > 13 && eroderFar.end <= 12.2 && eroderFar.end >= 11.4 && Math.abs(eroderFar.later - eroderFar.end) < 0.2, eroderFar);
    await page.evaluate(async function () { const { clearErosion } = await import("/src/erosion.js"); clearErosion(); });

    // 구슬과 3택의 빠르기(디렉터, 2026-11-27: 구슬 약 2배, 3택 전 틈 0.15초): 레벨업 하나를 걸어 두고 가까운 몹 한 마리를 잡아,
    // 잡은 순간 → 구슬을 다 받은 순간 → 3택이 뜬 순간을 잽니다(실제 시간)
    await soloRoom(1, "melee", [0, -1]);
    const pace = await page.evaluate(async function () {
      const { game, enemies } = await import("/src/state.js");
      const { addXp } = await import("/src/progress.js");
      const { xpToNext } = await import("/src/xp.js");
      const { damageEnemy } = await import("/src/combat.js");
      const { dropsLeft } = await import("/src/drop.js");
      addXp(xpToNext(game.level) - game.xp, null, null);   // 레벨업 하나(3택이 방을 끝낼 때 뜨게)
      const shop = document.getElementById("shop");
      const t0 = performance.now();
      damageEnemy(enemies[0], 999999, false);
      return await new Promise(function (resolve) {
        let t1 = null;
        const tick = function () {
          const now = performance.now();
          if (t1 === null && dropsLeft() === 0) t1 = now;
          if (shop.classList.contains("show")) { resolve({ orbs: (t1 - t0) / 1000, pick: (now - t1) / 1000 }); return; }
          if (now - t0 > 5000) { resolve({ orbs: t1 ? (t1 - t0) / 1000 : -1, pick: -1 }); return; }
          requestAnimationFrame(tick);
        };
        tick();
      });
    });
    check("구슬이 빨리 들어옴(잡고 나서 다 받기까지 0.5초 안. 그전 값으로는 0.54 ~ 0.66초를 쟀음)", pace.orbs > 0 && pace.orbs < 0.5, pace);
    check("구슬을 다 받고 3택이 뜨기까지 0.3초 안(pickDelay 0.15초)", pace.pick >= 0 && pace.pick < 0.3, pace);
    await pickAll();
    check("사수: 체력이 낮음(기본 체력 × 사수의 배수. 지금 33 × 0.6 = 20)", shooterInfo.hp === hpWant.shooter && hpWant.shooter < hpWant.base && hpWant.shooter === 20 && hpWant.eroder === 20 && hpWant.base === 33, { shooterInfo, hpWant });

    // 침식술사: 멀리서 플레이어 둘레(반경 3칸)의 3 ~ 5칸을 예고 → 침식. 잡으면 그 칸들이 사라짐
    await soloRoom(11, "eroder", [0, -7]);
    await page.waitForTimeout(150);   // 놓은 자리가 기둥에 걸리면 첫 프레임에 밀려나므로 그 뒤부터 잽니다
    const eroderStart = await soloDist();
    let warned = [];
    for (let i = 0; i < 50 && warned.length === 0; i++) {
      await page.waitForTimeout(100);
      warned = await page.evaluate(async function () {
        const { erosionCells } = await import("/src/erosion.js");
        const list = erosionCells().filter(function (c) { return c.state === "warn"; });
        if (list.length > 0) { const { game } = await import("/src/state.js"); game.paused = true; }
        return list;
      });
    }
    const warnInfo = await page.evaluate(async function () {
      const { player } = await import("/src/player.js");
      const { erosionCells } = await import("/src/erosion.js");
      const list = erosionCells();
      // 둘레에 기둥이 있으면 고를 칸이 모자랄 수 있습니다(방은 판마다 무작위): 그때는 남은 빈 칸이 없어야 맞습니다
      const { pickCells } = await import("/src/erosion.js");
      const free = pickCells(player.position.x, player.position.z, 3, 99).length;
      return { n: list.length, free: free, far: Math.max.apply(null, list.map(function (c) { return Math.hypot(c.x - player.position.x, c.z - player.position.z); })), owner: list.map(function (c) { return c.owner; }) };
    });
    await page.evaluate(async function () { const { debugSetWarnAge } = await import("/src/erosion.js"); debugSetWarnAge(0.6); });
    await page.waitForTimeout(200);
    await shoot("eroder_warn");
    const eroderStay = await soloDist();
    check("침식술사: 12칸 안이면 그 자리에 섬(다가오지도 물러나지도 않음)", eroderStart < 12 && Math.abs(eroderStay - eroderStart) < 0.3, { start: eroderStart, stay: eroderStay });
    check("침식술사: 플레이어 둘레 3칸 안의 3 ~ 5칸을 예고(테두리 깜빡임. 기둥 때문에 빈 칸이 모자라면 있는 만큼)", (warnInfo.n >= 3 || (warnInfo.n >= 1 && warnInfo.free === 0)) && warnInfo.n <= 5 && warnInfo.far <= 3.01 && warnInfo.owner.every(function (o) { return o === "eroder"; }), warnInfo);
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.paused = false; });
    await page.waitForTimeout(1300);
    const erodedNow = await page.evaluate(async function () {
      const { erosionCells, erodedRatio } = await import("/src/erosion.js");
      const { game } = await import("/src/state.js");
      game.paused = true;
      return { states: erosionCells().map(function (c) { return c.state; }), ratio: erodedRatio() };
    });
    await page.waitForTimeout(200);
    await shoot("eroder_cells");
    check("예고 1초 뒤 침식(보라 막과 테두리), 침식된 비율이 0보다 큼", erodedNow.states.indexOf("eroded") !== -1 && erodedNow.ratio > 0, erodedNow);
    // 침식된 칸 위에 서면 초당 3초 + 시계 1초 = 초당 4초. 구르기 무적 중에도(지형이라서). 시계의 고리가 보라로 맥동
    const onCell = await page.evaluate(async function () {
      const { erosionCells } = await import("/src/erosion.js");
      const { player } = await import("/src/player.js");
      const cell = erosionCells().find(function (c) { return c.state === "eroded"; });
      player.position.set(cell.x, 0, cell.z);
      return cell;
    });
    const lossOf = async function (seconds, rolling) {
      return page.evaluate(async function (args) {
        const { game } = await import("/src/state.js");
        const { player } = await import("/src/player.js");
        const x = player.position.x, z = player.position.z;
        game.paused = false;
        const before = game.time;
        const t0 = performance.now();
        await new Promise(function (resolve) {
          const tick = function () {
            player.position.set(x, 0, z);   // 침식술사의 넉백이나 이동이 없게 자리를 붙잡아 둡니다
            if (args.rolling) game.rollInvuln = 1;
            if (performance.now() - t0 >= args.ms) resolve(); else requestAnimationFrame(tick);
          };
          tick();
        });
        const real = (performance.now() - t0) / 1000;
        game.paused = true;
        return { lost: before - game.time, real: real, eroding: document.getElementById("clock").classList.contains("eroding"), invuln: game.rollInvuln > 0 };
      }, { ms: seconds * 1000, rolling: rolling });
    };
    const standing = await lossOf(1, false);
    check("침식된 칸 위에 서 있는 동안 초당 3초를 더 잃음(시계 1초 + 침식 3초 ≈ 초당 4초), 시계 고리가 보라로 맥동", standing.lost / standing.real > 3.4 && standing.lost / standing.real < 4.4 && standing.eroding, standing);
    const rollingLoss = await lossOf(0.6, true);
    check("구르기 무적 중에도 침식 칸은 시간을 깎음(피격이 아니라 지형)", rollingLoss.lost / rollingLoss.real > 3.4 && rollingLoss.invuln, rollingLoss);
    // 유물 "침식 내성": 침식 칸에서 잃는 시간 -50%(시계 1초 + 침식 1.5초 ≈ 초당 2.5초)
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.relics = { erosionWard: true }; });
    const wardLoss = await lossOf(1, false);
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.relics = {}; });
    check("침식 내성: 침식된 칸에서 잃는 시간 -50%(초당 4초 → 약 2.5초)", wardLoss.lost / wardLoss.real > 2.1 && wardLoss.lost / wardLoss.real < 2.9 && wardLoss.eroding, wardLoss);
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.rollInvuln = 0; game.paused = false; });
    // 잡는 순간의 칸 상태(꺼지는 연출은 0.35초라 같은 순간에 읽습니다)
    const offState = await page.evaluate(async function () {
      const { enemies } = await import("/src/state.js");
      const { damageEnemy } = await import("/src/combat.js");
      const { erosionCells } = await import("/src/erosion.js");
      for (const e of enemies.slice()) if (e.kind === "eroder") damageEnemy(e, 999999, false);
      return erosionCells().map(function (c) { return c.state; });
    });
    await page.waitForTimeout(600);
    const afterKill = await page.evaluate(async function () {
      const { erosionCells } = await import("/src/erosion.js");
      const { game } = await import("/src/state.js");
      return { left: erosionCells().length, onErosion: game.onErosion, eroding: document.getElementById("clock").classList.contains("eroding") };
    });
    check("침식술사를 잡으면 그가 만든 칸이 깜빡이며 꺼지고(off) 전부 사라짐", offState.length > 0 && offState.every(function (s) { return s === "off"; }) && afterKill.left === 0 && !afterKill.onErosion && !afterKill.eroding, { off: offState, after: afterKill });
    const blockedOk = await page.evaluate(async function () {
      const { pickCells, cellAt } = await import("/src/erosion.js");
      const { room } = await import("/src/state.js");
      const all = pickCells(0, 0, 999, 9999);
      const total = Math.round(room.halfW) * Math.round(room.halfH);   // 칸 수 = (2halfW / 2) × (2halfH / 2)
      return { picked: all.length, total: total, allFree: all.every(function (c) { const t = 2; return cellAt(-room.halfW + (c.ix + 0.5) * t, -room.halfH + (c.iz + 0.5) * t) !== null; }), pillars: room.pillars.length };
    });
    check("칸 고르기는 기둥에 걸친 칸과 문 앞 칸을 빼고 고름", blockedOk.allFree && blockedOk.picked < blockedOk.total, blockedOk);

    // 엘리트: 그 구간의 종류 가운데 하나 + 특성(1구간 = 1 ~ 10층 1개, 2구간 = 11 ~ 20층 2개)
    await goRoom(3, "elite");
    const eliteLow = await page.evaluate(async function () {
      const { enemies } = await import("/src/state.js");
      const e = enemies.find(function (x) { return x.kind === "elite"; });
      return { base: e.baseKind, traits: e.traits.slice(), hp: e.maxHp };
    });
    check("1구간의 엘리트: 그 구간의 종류(근접, 돌진, 사수) 가운데 하나를 키운 것, 특성 1개, 체력 = 기본 × 9(지금 297. 원래 종류와 관계없음)",
      ["melee", "lunger", "shooter"].indexOf(eliteLow.base) >= 0 && eliteLow.traits.length === 1 && eliteLow.hp === hpWant.elite && hpWant.elite === 297, { eliteLow, hpWant });   // 엘리트의 체력은 원래 종류와 관계없이 기본 체력 × 9입니다(사수를 키워도 297)
    await goRoom(16, "elite");
    const eliteHigh = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { enemies } = await import("/src/state.js");
      const { player } = await import("/src/player.js");
      const { game } = await import("/src/state.js");
      const e = enemies.find(function (x) { return x.kind === "elite"; });
      const base = CONFIG.enemy.types[e.baseKind];
      // 엘리트만 남기고 플레이어 가까이(5칸 앞)에 둡니다. 맞아서 시간을 잃지 않게 무적 버프
      for (const other of enemies.slice()) if (other !== e) { const { removeEnemy } = await import("/src/enemy.js"); removeEnemy(other); }
      e.group.position.set(player.position.x + 3, 0, player.position.z - 5);
      game.buffs.invuln = 999;
      window.__elite = e;
      return { base: e.baseKind, traits: e.traits.slice().sort(), speed: e.type.speed / base.speed, recover: e.type.recover / base.recover, size: e.type.size[1] / base.size[1],
        label: e.traitLabel ? e.traitLabel.visible : false, color: e.type.color.toString(16) };
    });
    check("2구간(11 ~ 20층)의 엘리트: 특성 2개(신속 · 침식 흔적), 신속 = 이동 × 1.35 · 빈틈 × 0.7, 크기 × 1.6, 체력 막대 위에 특성 꼬리표, 몸 색은 적의 몸 색",
      eliteHigh.traits.join(",") === "swift,trail" && Math.abs(eliteHigh.speed - 1.35) < 1e-6 && Math.abs(eliteHigh.recover - 0.7) < 1e-6 && Math.abs(eliteHigh.size - 1.6) < 1e-6 && eliteHigh.label && eliteHigh.color === "4a4458", eliteHigh);   // 엘리트의 몸 색은 적의 몸 색 하나입니다(2026-11-29. 그전 b03a5a)
    await page.waitForTimeout(1800);
    const trail = await page.evaluate(async function () {
      const { erosionCells } = await import("/src/erosion.js");
      const { game } = await import("/src/state.js");
      game.paused = true;
      return erosionCells().filter(function (c) { return c.owner === "elite"; }).map(function (c) { return c.state; });
    });
    await page.waitForTimeout(200);
    await shoot("elite_traits");
    check("침식 흔적: 엘리트가 지나간 칸이 예고 없이 침식됨", trail.length > 0 && trail.indexOf("eroded") !== -1, trail);
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.paused = false; });
    await killAll("elite");
    await page.waitForTimeout(700);
    const trailAfter = await page.evaluate(async function () { const { erosionCells } = await import("/src/erosion.js"); return erosionCells().length; });
    check("엘리트를 잡으면 흔적도 사라짐", trailAfter === 0, trailAfter);
    await waitSettle();
    await pickAll();

    // 개발자 모드: 몹 종류별 소환, 엘리트 특성 골라 소환, 칸 침식 켜기
    await goRoom(16, "normal");
    await page.locator("#devToggle").click();
    const devBeforeCount = await page.evaluate(async function () { const { enemies } = await import("/src/state.js"); return enemies.length; });
    await page.locator("#devMobKind").selectOption("eroder");
    await page.locator("#devMob").click();
    await page.locator("#devTraitTrail").uncheck();
    await page.locator("#devElite").click();
    await page.locator("#devErosion").click();
    await page.waitForTimeout(300);
    const devSpawn = await page.evaluate(async function () {
      const { enemies } = await import("/src/state.js");
      const { erosionCells } = await import("/src/erosion.js");
      const last = enemies.slice(-2);
      return { count: enemies.length, kinds: last.map(function (e) { return e.kind + ":" + e.baseKind + ":" + e.traits.join("+"); }), cells: erosionCells().filter(function (c) { return c.owner === "dev"; }).length };
    });
    check("개발자 모드: 몹 소환(침식술사), 엘리트 소환(신속만 고름), 칸 침식 켜기", devSpawn.count === devBeforeCount + 2 && devSpawn.kinds[0] === "eroder:eroder:" && devSpawn.kinds[1] === "elite:eroder:swift" && devSpawn.cells >= 3, devSpawn);
    await page.locator("#devErosion").click();
    await page.waitForTimeout(600);
    const devOff = await page.evaluate(async function () { const { erosionCells } = await import("/src/erosion.js"); return erosionCells().filter(function (c) { return c.owner === "dev"; }).length; });
    check("개발자 모드: 칸 침식 끄기 → 그 칸들이 꺼짐", devOff === 0, devOff);
    await page.locator("#devTraitTrail").check();
    await page.locator("#devToggle").click();
    await killAll();
    await waitSettle();
    await pickAll();

    // ── 5-3) 눈에 보이는 퍼크(D-1단계. 2026-11-28): 뺀 8개와 넣은 8개, 퍼크마다의 발동 ──
    console.log("5-3) 눈에 보이는 퍼크");
    const perkSet = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const ids = CONFIG.base.perks.map(function (p) { return p.id; });
      const count = {};
      for (const p of CONFIG.base.perks) count[p.family] = (count[p.family] || 0) + 1;
      return {
        n: ids.length, count: count,
        gone: ["wideCut", "quicken", "longBlade", "heavyBlow", "lightFoot", "momentum", "pressure", "endure"].filter(function (id) { return ids.indexOf(id) !== -1; }),
        added: ["magicBlade", "chainLightning", "execute", "rift", "dashSlash", "parry", "timeFreeze", "timeBurn"].filter(function (id) { return ids.indexOf(id) !== -1; }).length,
        signature: CONFIG.base.perks.filter(function (p) { return p.signature; }).map(function (p) { return p.id; }),
        effects: CONFIG.base.perks.filter(function (p) { return p.effect && p.when === "always"; }).length,
      };
    });
    check("퍼크 29개: 뺀 8개가 없고 D-1의 8개와 소환 6개가 있음(계열마다 6 · 6 · 6 · 5 · 6), 간판은 마법 칼날과 그림자 펫",
      perkSet.n === 29 && perkSet.gone.length === 0 && perkSet.added === 8 && perkSet.count.combo === 6 && perkSet.count.heavy === 6 && perkSet.count.evade === 6 && perkSet.count.grit === 5 &&
      perkSet.count.summon === 6 && perkSet.signature.join() === "magicBlade,shadowPet" && perkSet.effects === 1, perkSet);

    // 이 구간의 확인이 뒤의 확인에 섞이지 않게, 가진 퍼크와 시계, 경험치를 적어 두었다가 끝에 되돌립니다
    const d1Kept = await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      return { perks: JSON.stringify(game.perks), relics: JSON.stringify(game.relics), time: game.time, xp: game.xp, level: game.level, xpTotal: game.xpTotal, levelPaid: game.levelPaid, dodges: game.dodges };
    });
    // 장면: 3층의 방에서 몹을 치우고 정한 퍼크와 몹을 놓습니다. 몹은 캐릭터의 오른쪽(+x)으로 [종류, 오른쪽 몇 칸, 아래 몇 칸, 체력]. 제자리에 서 있습니다(이동 속도 0).
    //   방이 끝나면 레벨업 3택이 떠서 게임이 멈추므로, 칼날과 번개가 닿지 않는 먼 구석에 지킴이 몹 하나를 세워 둡니다. 기둥의 충돌은 끕니다(자리가 밀리지 않게)
    const d1Scene = async function (perks, mobs) {
      await goRoom(3, "normal");
      await page.evaluate(async function (arg) {
        const { game, enemies, room } = await import("/src/state.js");
        const { removeEnemy, spawnMob } = await import("/src/enemy.js");
        const { perkById } = await import("/src/perk.js");
        const { player } = await import("/src/player.js");
        const { magicLog, clearMagic } = await import("/src/magic.js");
        while (enemies.length > 0) removeEnemy(enemies[0]);
        clearMagic();
        room.pillars.length = 0;   // 배열을 새로 바꾸지 않고 비웁니다(새 배열이면 magic.js와 pet.js가 "방이 바뀌었다"로 봅니다)
        game.relics = {};   // 앞에서 얻은 유물(체력이 가득한 적에게 피해 +50% 등)이 피해의 숫자를 바꾸지 않게 비웁니다(끝에 되돌립니다)
        game.perks = {};
        for (const p of arg.perks) {
          const perk = perkById(p[0]);
          const owned = game.perks[p[0]];
          if (owned) { owned.each.push(p[1]); owned.picks += 1; owned.total += perk.values[p[1]]; owned.rarity = Math.max(owned.rarity, p[1]); }
          else game.perks[p[0]] = { rarity: p[1], total: perk.values[p[1]], picks: 1, each: [p[1]] };
        }
        game.time = 300; game.freeze = 0; game.buffs.invuln = 999; game.invuln = 0; game.rollInvuln = 0; game.roll = 0; game.rollCharges = 1; game.rollCd = 0;
        game.perkState.stacks = 0; game.perkState.attackCount = 0; game.perkState.rollReady = false; game.perkState.buffs = {};
        const px = -room.halfW + 6;
        player.position.set(px, 0, 0);
        const still = function (e, hp) {
          e.type = Object.assign({}, e.type, { speed: 0 });
          e.cool.projectile = 999; e.cool.erode = 999;
          if (hp) { e.hp = hp; e.maxHp = hp; }
          return e;
        };
        still(spawnMob("shooter", { x: room.halfW - 2, y: 0, z: -room.halfH + 2 }), 9999);
        window.__d1 = arg.mobs.map(function (m) { return still(spawnMob(m[0], { x: px + m[1], y: 0, z: m[2] }), m[3]); });
        for (const k in magicLog) magicLog[k] = 0;
      }, { perks: perks, mobs: mobs });
    };
    // 캐릭터의 오른쪽을 보고 n번 휘두릅니다(사이에 gap밀리초). 그 뒤의 상태를 돌려줍니다
    const d1Swing = function (n, gap) {
      return page.evaluate(async function (arg) {
        const { attack } = await import("/src/combat.js");
        const { game, enemies } = await import("/src/state.js");
        const { player } = await import("/src/player.js");
        const { magicLog, magicCounts } = await import("/src/magic.js");
        for (let i = 0; i < arg.n; i++) {
          game.attackCd = 0;
          player.rotation.y = Math.PI / 2;
          attack();
          await new Promise(function (r) { setTimeout(r, arg.gap); });
        }
        return {
          log: Object.assign({}, magicLog), counts: magicCounts(), hp: window.__d1.map(function (e) { return e.hp; }),
          alive: window.__d1.map(function (e) { return enemies.indexOf(e) !== -1; }), states: window.__d1.map(function (e) { return e.state; }),
          time: game.time, freeze: game.freeze, burn: game.burnSpent,
        };
      }, { n: n, gap: gap });
    };
    const QUICK5 = [["quickHands", 0], ["quickHands", 0], ["quickHands", 0], ["quickHands", 0], ["quickHands", 0]];

    // 마법 칼날: 세트가 없으면 1개, 연타 세트 3개면 2개, 6개면 3개 + 관통. 휘두르기가 닿지 않는 5칸 밖의 몹을 칼날이 맞힙니다(검사의 공격력 12 × 25% = 3)
    await d1Scene([["magicBlade", 0]], [["melee", 5, 0, 500]]);
    let d1 = await d1Swing(1, 600);
    check("마법 칼날: 휘두를 때마다 칼날 1개가 가장 가까운 적에게 날아가 맞음(공격력의 25% = 3)", d1.log.blades === 1 && d1.log.bladeHits === 1 && d1.hp[0] === 497 && d1.counts.blades === 0, d1);
    await d1Scene([["magicBlade", 0], ["quickHands", 0], ["quickHands", 0]], [["melee", 5, 0, 500], ["melee", 8, 0, 500]]);
    d1 = await d1Swing(1, 700);
    check("마법 칼날 · 연타 세트 3개: 칼날 2개(가까운 적부터 하나씩), 관통하지 않음", d1.log.blades === 2 && d1.log.bladeHits === 2 && d1.log.pierceHits === 0 && d1.hp[0] + d1.hp[1] === 994, d1);
    await d1Scene([["magicBlade", 0]].concat(QUICK5), [["melee", 5, 0, 500], ["melee", 8, 0, 500]]);
    d1 = await d1Swing(1, 900);
    check("마법 칼날 · 연타 세트 6개: 칼날 3개 + 관통(앞의 몹을 지나 뒤의 몹까지)", d1.log.blades === 3 && d1.log.pierceHits >= 2 && d1.hp[0] === 491 && d1.hp[1] === 491, d1);
    await d1Scene(QUICK5.concat([["quickHands", 0]]), [["melee", 5, 0, 500]]);
    d1 = await d1Swing(1, 400);
    check("마법 칼날이 없으면 연타 세트 6개여도 칼날이 나오지 않음", d1.log.blades === 0 && d1.hp[0] === 500, d1.log);
    await d1Scene([["magicBlade", 0]], [["melee", 11, 0, 500]]);
    d1 = await d1Swing(1, 400);
    check("마법 칼날: 사거리(9칸) 안에 적이 없으면 나오지 않음", d1.log.blades === 0 && d1.hp[0] === 500, d1.log);
    // 퍼크의 계산 경로: 공격력 증가(날 세우기 신화 +40% → 17)와 "빈틈인 적에게 피해 +50%"가 칼날의 피해에 같이 계산됩니다(17 × 25% × 1.5 = 6)
    await d1Scene([["magicBlade", 0], ["sharpen", 3], ["exploit", 2]], [["melee", 5, 0, 500]]);
    await page.evaluate(function () { const e = window.__d1[0]; e.state = "recover"; e.timer = 99; e.gap = true; });
    d1 = await d1Swing(1, 600);
    check("마법 칼날의 피해는 퍼크의 계산 경로로(공격력 증가와 빈틈인 적에게 피해 증가가 같이 계산됨: 3 → 6)", d1.hp[0] === 494, d1.hp);

    // 연쇄 번개: 확률을 100%로 올려 놓고 봅니다. 맞은 몹에게서 가까운 몹 둘에게 차례로 튀고(공격력의 50% = 6), 먼 몹에게는 튀지 않습니다
    const setChance = function (value) { return page.evaluate(async function (v) { const { perkById } = await import("/src/perk.js"); perkById("chainLightning").chance = v; }, value); };
    await setChance(100);
    await d1Scene([["chainLightning", 0]], [["melee", 2, 0, 500], ["melee", 4.5, 1.5, 500], ["melee", 7, 3, 500], ["melee", 2, 9, 500]]);
    d1 = await d1Swing(1, 300);
    check("연쇄 번개: 맞은 적에게서 가까운 적 2명에게 튐(먼 적에게는 튀지 않음)", d1.log.bolts === 1 && d1.log.boltHits === 2 && d1.hp.join() === "488,494,494,500", d1);
    await d1Scene([["chainLightning", 0]], [["melee", 2, 0, 500]]);
    d1 = await d1Swing(1, 300);
    check("연쇄 번개: 튈 적이 없으면 맞은 적에게 한 번 떨어짐(휘두르기 12 + 번개 6)", d1.log.bolts === 1 && d1.log.boltHits === 1 && d1.hp[0] === 482, { log: d1.log, hp: d1.hp });
    await setChance(35);

    // 처형: 맞은 뒤의 체력이 15%(일반 등급) 이하면 즉시 처치. 보스에게는 처형 대신 그 체력에서 피해 증가
    await d1Scene([["execute", 0]], [["melee", 2, 0.4, 100], ["melee", 2, -0.4, 100]]);
    await page.evaluate(function () { window.__d1[0].hp = 26; window.__d1[1].hp = 28; });
    d1 = await d1Swing(1, 200);
    check("처형: 맞은 뒤 체력이 15% 이하(26 → 14)인 몹은 즉시 처치, 16%(28 → 16)인 몹은 남음", d1.alive[0] === false && d1.alive[1] === true && d1.hp[1] === 16, d1);
    const execBoss = await page.evaluate(async function () {
      const { getStat, executeLine } = await import("/src/perk.js");
      const low = { kind: "boss", hp: 1500, maxHp: 12000 };    // 12.5%
      const high = { kind: "boss", hp: 6000, maxHp: 12000 };
      return { low: getStat("damage", low), high: getStat("damage", high), bossLine: executeLine(low), dummyLine: executeLine({ kind: "dummy", hp: 5, maxHp: 1e9 }), mobLine: executeLine({ kind: "melee", hp: 20, maxHp: 20 }) };
    });
    check("처형: 보스는 처형되지 않고 대신 언제나 피해 +10%(체력과 관계없음). 허수아비도 처형되지 않음",
      execBoss.low === 10 && execBoss.high === 10 && execBoss.bossLine === 0 && execBoss.dummyLine === 0 && execBoss.mobLine === 3, execBoss);

    // 균열: 치명타가 난 자리에 생기고 0.6초 뒤 반지름 2.5칸으로 터집니다. 치명타 확률이 0이면 생기지 않습니다
    await d1Scene([["rift", 0], ["vitalSpot", 3], ["vitalSpot", 3], ["vitalSpot", 3], ["vitalSpot", 3]], [["melee", 2, 0, 500], ["melee", 3.5, 1.5, 500], ["melee", 8, 0, 500]]);
    d1 = await d1Swing(1, 150);
    const riftBefore = { rifts: d1.log.rifts, waiting: d1.counts.rifts, hits: d1.log.riftHits };
    await page.waitForTimeout(800);
    d1 = await d1Swing(0, 0);
    check("균열: 치명타가 난 자리에 생겨 0.6초 뒤 터짐(반지름 안의 몹 둘만 맞음)", riftBefore.rifts === 1 && riftBefore.waiting === 1 && riftBefore.hits === 0 &&
      d1.log.riftHits === 2 && d1.counts.rifts === 0 && d1.hp[1] < 500 && d1.hp[2] === 500, { before: riftBefore, after: d1 });
    await d1Scene([["rift", 0]], [["melee", 2, 0, 500]]);
    d1 = await d1Swing(3, 60);
    const riftCrit = await page.evaluate(async function () { const { getStat } = await import("/src/perk.js"); return getStat("crit"); });
    check("균열: 균열만 가져도 치명타 확률 +10%(급소가 없어도 생길 수 있게)", riftCrit === 10, riftCrit);

    // 질주 베기: 구르기로 몹을 지나가면 한 번 맞습니다(공격력의 80% = 10)
    await d1Scene([["dashSlash", 0]], [["melee", 2, 0, 500]]);
    await page.evaluate(async function () {
      const { player, tryRoll } = await import("/src/player.js");
      player.rotation.y = Math.PI / 2;
      tryRoll();
    });
    await page.waitForTimeout(600);
    d1 = await d1Swing(0, 0);
    check("질주 베기: 구르기 경로의 몹이 한 번 맞음(공격력의 80% = 10)", d1.log.dashHits === 1 && d1.hp[0] === 490 && d1.counts.dashing === false, d1);

    // 흘리기: 무적으로 피하면 그 공격을 한 적이 기절합니다. 근접 몹의 휘두르기와 사수의 투사체를 실제로 피해 봅니다(구르기 무적을 길게 켜 둡니다)
    const waitStun = async function (ms) {
      let info = null;
      for (let waited = 0; waited <= ms; waited += 60) {
        info = await page.evaluate(async function () {
          const { game } = await import("/src/state.js");
          const e = window.__d1[0];
          return { state: e.state, timer: e.timer, mark: !!(e.stunMark && e.stunMark.visible), marks: Object.keys(e.marks).some(function (k) { return e.marks[k].visible; }), gap: e.gap, time: game.time, dodges: game.dodges };
        });
        if (info.state === "stun") break;
        await page.waitForTimeout(60);
      }
      return info;
    };
    await d1Scene([["parry", 0]], [["melee", 1.2, 0, 500]]);   // 근접 몹이 휘두르기를 시작하는 거리 안에
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.rollInvuln = 6; });
    let stun = await waitStun(3000);
    check("흘리기: 근접 몹의 휘두르기를 무적으로 피하면 그 몹이 기절(1초. 예고 표시가 꺼지고 머리 위에 표시. 빈틈은 아님)",
      stun.state === "stun" && stun.timer > 0.5 && stun.timer <= 1 && stun.mark && !stun.marks && stun.gap === false, stun);
    d1 = await d1Swing(1, 100);
    check("흘리기: 기절한 몹은 맞아도 기절이 풀리지 않음", d1.states[0] === "stun" && d1.hp[0] === 488, { state: d1.states[0], hp: d1.hp[0] });
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.rollInvuln = 0; });
    await page.waitForTimeout(1200);
    d1 = await d1Swing(0, 0);
    check("흘리기: 기절이 끝나면 다시 움직임", d1.states[0] !== "stun", d1.states);
    await d1Scene([["parry", 0]], [["shooter", 6, 0, 500]]);
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); window.__d1[0].cool.projectile = 0; game.rollInvuln = 6; });
    stun = await waitStun(4000);
    check("흘리기: 투사체를 무적으로 피하면 그것을 쏜 사수가 기절", stun.state === "stun" && stun.mark, stun);
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.rollInvuln = 0; });

    // 시간 동결: 처치할 때마다 시계가 멈춥니다. 한 번에 최대 3초까지만 쌓이고, 멈춘 동안에도 피격의 손실은 그대로입니다
    const FOUR = [["melee", 2, 0.5, 5], ["melee", 2, -0.5, 5], ["melee", 2.4, 0.2, 5], ["melee", 2.4, -0.2, 5]];
    await d1Scene([["timeFreeze", 0]], FOUR);
    d1 = await d1Swing(1, 0);
    check("시간 동결(일반 0.3초): 넷을 잡으면 정지 시간이 이어서 쌓임(약 1.2초)", d1.alive.join() === "false,false,false,false" && d1.freeze > 1.1 && d1.freeze <= 1.2001, { freeze: d1.freeze });
    await d1Scene([["timeFreeze", 3]], FOUR);
    d1 = await d1Swing(1, 0);
    const freezeStart = { freeze: d1.freeze, time: d1.time };
    await page.waitForTimeout(1000);
    const freezeMid = await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const { loseTime } = await import("/src/timer.js");
      const before = { time: game.time, freeze: game.freeze, cls: document.getElementById("clock").className, text: document.getElementById("clockFrozen").textContent };
      loseTime(5);   // 멈춘 동안의 피격 손실(피격과 침식 칸은 loseTime을 직접 부릅니다)
      return { before: before, afterHit: game.time };
    });
    check("시간 동결(신화 1.5초): 넷을 잡아도 한 번에 최대 3초", freezeStart.freeze > 2.9 && freezeStart.freeze <= 3, freezeStart);
    check("시간 동결: 멈춘 동안 시계가 줄지 않고(1초 뒤에도 그대로) 시계에 '정지'가 뜸", Math.abs(freezeMid.before.time - freezeStart.time) < 0.06 && freezeMid.before.freeze > 1.6 && freezeMid.before.freeze < 2.3 &&
      /frozen/.test(freezeMid.before.cls) && /^정지 \d\.\d$/.test(freezeMid.before.text), freezeMid.before);
    check("시간 동결: 멈춘 동안에도 피격의 시간 손실은 그대로(멈춤일 뿐)", Math.abs(freezeMid.before.time - freezeMid.afterHit - 5) < 0.05, freezeMid);
    await shoot("perk_freeze_clock");
    await page.waitForTimeout(2600);
    const freezeEnd = await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const t0 = game.time;
      await new Promise(function (r) { setTimeout(r, 500); });
      return { freeze: game.freeze, flowed: t0 - game.time, cls: document.getElementById("clock").className, frozenTime: game.frozenTime };
    });
    check("시간 동결: 정지 시간이 끝나면 시계가 다시 흐름(시간이 늘거나 돌아오지 않음)", freezeEnd.freeze === 0 && freezeEnd.flowed > 0.3 && !/frozen/.test(freezeEnd.cls) && freezeEnd.frozenTime > 3, freezeEnd);

    // 시간 연소: 휘두를 때마다 0.2초를 쓰고 피해 +60%(12 → 19). 남은 시간이 20초 이하면 소모와 피해 증가가 같이 멈춥니다
    await d1Scene([["timeBurn", 0]], [["melee", 2, 0, 5000]]);
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.burnSpent = 0; });
    d1 = await d1Swing(3, 30);
    check("시간 연소: 공격마다 시간 0.2초를 쓰고 피해 +60%(세 번에 0.6초, 한 대 19)", Math.abs(d1.burn - 0.6) < 1e-6 && d1.hp[0] === 5000 - 57 && Math.abs(d1.time - 299.4) < 0.15, d1);
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.time = 20; });
    d1 = await d1Swing(3, 30);
    check("시간 연소: 남은 시간이 20초 이하면 소모와 피해 증가가 같이 멈춤(한 대 12)", Math.abs(d1.burn - 0.6) < 1e-6 && d1.hp[0] === 5000 - 57 - 36, d1);
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.time = 300; game.settling = true; });
    d1 = await d1Swing(1, 30);
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.settling = false; });
    check("시간 연소: 구슬을 받는 동안(시계가 멈춘 동안)에는 쓰지 않음", Math.abs(d1.burn - 0.6) < 1e-6, d1.burn);
    // 쌍검은 공격 2번에 한 번만 시간을 씁니다(피해 증가는 네 대 모두: 쌍검의 한 대 11 → 18. 2026-11-29에 한 대가 10 → 11이 됐습니다)
    // 한 대의 피해는 설정에서 계산합니다(숫자를 적어 두면 쌍검의 값을 바꿀 때마다 틀립니다): 반올림(반올림(12 × 피해 배수) × 1.6)
    const dualHit = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      return Math.round(Math.round(CONFIG.weapon.baseDamage * CONFIG.characters.dual.damageMult) * 1.6);
    });
    await d1Scene([["timeBurn", 0]], [["melee", 1.6, 0, 5000]]);
    const dualText = await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const { perkById, describePerk } = await import("/src/perk.js");
      game.character = "dual"; game.burnSpent = 0; game.burnSwings = 0;
      return describePerk(perkById("timeBurn"), 0);
    });
    d1 = await d1Swing(4, 30);
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.character = "sword"; game.burnSwings = 0; });
    check("시간 연소: 쌍검은 공격 2번에 한 번 시간을 씀(네 번에 0.4초. 피해 증가는 네 대 모두 +60%)", Math.abs(d1.burn - 0.4) < 1e-6 && d1.hp[0] === 5000 - dualHit * 4 && dualHit === 18 && dualText.indexOf("공격 2번마다 시간 0.2초") !== -1, { burn: d1.burn, hp: d1.hp[0], hit: dualHit, text: dualText });

    // 화면: 마법 칼날 세트 6개가 날아가는 순간, 균열, 번개(연출을 멈춰 놓고 찍습니다)
    await setChance(100);
    await d1Scene([["magicBlade", 2], ["chainLightning", 1], ["rift", 1], ["vitalSpot", 3], ["vitalSpot", 3], ["vitalSpot", 3], ["vitalSpot", 3]].concat(QUICK5),
      [["melee", 2, 0, 5000], ["lunger", 4.5, 1.5, 5000], ["melee", 6.5, -1, 5000]]);
    await page.evaluate(async function () {
      const { attack } = await import("/src/combat.js");
      const { game } = await import("/src/state.js");
      const { player } = await import("/src/player.js");
      const { freezeAllyFx } = await import("/src/allyfx.js");
      freezeAllyFx(true);
      game.attackCd = 0;
      player.rotation.y = Math.PI / 2;
      attack();
      await new Promise(function (r) { setTimeout(r, 190); });
      game.paused = true;
    });
    await page.waitForTimeout(300);
    await shoot("perk_magic");
    await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const { freezeAllyFx } = await import("/src/allyfx.js");
      freezeAllyFx(false);
      game.paused = false;
    });
    await setChance(35);

    // 퍼크 카드: 간판 퍼크의 표시와 세트 보너스의 "마법 칼날이 있으면"
    const cardText = await page.evaluate(async function () {
      const { perkCardHtml } = await import("/src/ui/perkcard.js");
      const { perkById, describePerk } = await import("/src/perk.js");
      const box = document.createElement("div");
      box.innerHTML = perkCardHtml({ perk: perkById("magicBlade"), rarity: 0 }, 0, "none");
      const text = box.textContent;
      const sigEl = box.querySelector(".pcChip.sig");
      const all = ["magicBlade", "chainLightning", "execute", "rift", "dashSlash", "parry", "timeFreeze", "timeBurn"].map(function (id) { return describePerk(perkById(id), 0); });
      return { text: text, all: all, sig: sigEl ? sigEl.textContent : "" };
    });
    check("퍼크 카드: 마법 칼날에 '간판' 칩과 세트 보너스의 '마법 칼날이 있으면 칼날 +1 / 관통과 칼날 +2'",
      cardText.sig === "간판" && cardText.text.indexOf("마법 칼날이 있으면 칼날 +1") !== -1 && cardText.text.indexOf("마법 칼날이 있으면 관통과 칼날 +2") !== -1, cardText.text);
    check("새 퍼크의 효과문: 자리가 전부 채워지고 수치로 끝남", cardText.all.every(function (line) { return line.indexOf("{") === -1 && line.indexOf("undefined") === -1 && /[\d초%]$/.test(line); }), cardText.all);

    // 개발자 모드: 퍼크 주기, 등급 바꾸기, 플레이어 편 색
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.perks = {}; });
    await page.locator("#devToggle").click();
    await page.locator("#devPerk").selectOption("magicBlade");
    await page.locator("#devPerkGrade").selectOption("1");
    await page.locator("#devPerkGive").click();
    const devGive1 = await page.evaluate(async function () { const { game } = await import("/src/state.js"); return JSON.stringify(game.perks.magicBlade || null); });
    await page.locator("#devPerkGrade").selectOption("3");
    await page.locator("#devPerkGive").click();
    await page.locator("#devPerk").selectOption("quickHands");
    await page.locator("#devPerkGive").click();
    await page.locator("#devPerkGive").click();
    const devGive2 = await page.evaluate(async function () { const { game } = await import("/src/state.js"); return { blade: game.perks.magicBlade, quick: game.perks.quickHands }; });
    check("개발자 모드: 퍼크 주기(레어) → 등급 바꾸기(신화), '항상' 퍼크는 하나씩 더해짐",
      devGive1 === JSON.stringify({ rarity: 1, total: 40, picks: 1, each: [1] }) && devGive2.blade.rarity === 3 && devGive2.blade.picks === 1 && devGive2.blade.total === 120 && devGive2.quick.picks === 2 && devGive2.quick.total === 60, { first: devGive1, second: devGive2 });
    const allyIds = [];
    for (let i = 0; i < 3; i++) {
      await page.locator("#devAlly").click();
      allyIds.push(await page.evaluate(async function () { const { CONFIG } = await import("/src/config.js"); return CONFIG.colors.allyVariant + ":" + CONFIG.colors.ally.toString(16); }));
    }
    check("개발자 모드: 플레이어 편 색을 후보 셋으로 차례로 바꿈(끝에는 처음 색으로)", allyIds.join() === "cyan:33e7ff,rose:fa9ead,mint:33ffb4", allyIds);
    await page.locator("#devToggle").click();

    // ── 5-4) 소환 계열과 그림자 펫(D-2단계. 2026-11-28) ──
    console.log("5-4) 소환 계열과 그림자 펫");
    await petsOn(true);
    // 3택의 규칙: 그림자 펫이 없으면 소환 계열의 나머지는 나오지 않고, 그림자 펫은 처음부터 나옵니다
    const offerRule = await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const { rollChoices, perkById, upgradeBlock, canReplace, isGate } = await import("/src/perk.js");
      const roll = function (times, weights) {
        const seen = {};
        for (let i = 0; i < times; i++) for (const c of rollChoices(weights)) seen[c.perk.id + ":" + c.rarity] = true;
        return Object.keys(seen);
      };
      const others = ["pack", "frenzy", "petLink", "petGuard", "petMark"];
      const has = function (list, id) { return list.some(function (key) { return key.split(":")[0] === id; }); };
      const give = function (id, rarity, picks) {
        const perk = perkById(id);
        const each = [];
        for (let i = 0; i < picks; i++) each.push(rarity);
        game.perks[id] = { rarity: rarity, total: perk.values[rarity] * picks, picks: picks, each: each };
      };
      game.perks = {};
      const without = roll(300);
      give("shadowPet", 0, 1);
      const withPet = roll(300);
      give("pack", 0, 2);
      const fullPack = roll(300);
      const mythicOnly = roll(200, [0, 0, 0, 1]);
      give("petGuard", 2, 1);
      // 그림자 펫을 버리면: 소환 퍼크는 남지만 나머지가 다시 나오지 않습니다
      delete game.perks.shadowPet;
      const afterDiscard = roll(300);
      give("shadowPet", 0, 1);
      const result = {
        withoutOthers: others.filter(function (id) { return has(without, id); }), withoutPet: has(without, "shadowPet"),
        withOthers: others.filter(function (id) { return has(withPet, id); }).length,
        packAtMax: has(fullPack, "pack"), guardMythic: mythicOnly.indexOf("petGuard:3") !== -1,
        afterDiscardOthers: others.filter(function (id) { return has(afterDiscard, id); }), afterDiscardPet: has(afterDiscard, "shadowPet"),
        replacePet: canReplace("shadowPet"), replacePack: canReplace("pack"), gate: isGate("shadowPet"), gateBlade: isGate("magicBlade"),
      };
      game.perks = {};
      return result;
    });
    check("3택: 그림자 펫이 없으면 소환 계열의 나머지 다섯은 나오지 않고, 그림자 펫은 나옴", offerRule.withoutOthers.length === 0 && offerRule.withoutPet, offerRule);
    check("3택: 그림자 펫을 가지면 나머지 다섯이 나옴. 무리는 펫이 3마리면 더 나오지 않음", offerRule.withOthers === 5 && !offerRule.packAtMax, offerRule);
    check("3택: 그림자 펫을 버리면 소환 퍼크는 남아도 나머지는 다시 나오지 않음(그림자 펫은 나옴)", offerRule.afterDiscardOthers.length === 0 && offerRule.afterDiscardPet, offerRule);
    check("교체: 그림자 펫은 교체할 수 없음(계열의 문). 다른 소환 퍼크는 됨. 마법 칼날은 문이 아님", offerRule.replacePet === false && offerRule.replacePack === true && offerRule.gate && !offerRule.gateBlade, offerRule);

    // 펫의 상태를 읽습니다
    const petRead = function () {
      return page.evaluate(async function () {
        const { game } = await import("/src/state.js");
        const { petLog, petInfo } = await import("/src/pet.js");
        const { petLoadout, getStat } = await import("/src/perk.js");
        const info = petInfo();
        const lo = petLoadout();
        return {
          log: Object.assign({}, petLog), pets: info.length, states: info.map(function (p) { return p.state; }), scale: info.length ? Math.round(info[0].scale * 100) / 100 : 0,
          hp: window.__d1.map(function (e) { return e.hp; }), marks: window.__d1.map(function (e) { return e.markLeft > 0; }), icons: window.__d1.map(function (e) { return !!(e.markIcon && e.markIcon.visible); }),
          active: game.petsActive, time: game.time, targets: info.map(function (p) { return p.target; }), hitSeq: game.hitLossSeq,
          loadout: lo ? { count: lo.count, interval: Math.round(lo.interval * 1000) / 1000, boost: lo.boost, blast: !!lo.blast } : null, haste: getStat("petHaste"),
          dist: info.map(function (p) { return Math.round(Math.hypot(p.x - window.__d1px, p.z - window.__d1pz) * 10) / 10; }),
        };
      });
    };
    const petScene = async function (perks, mobs) {
      await d1Scene(perks, mobs);
      await page.evaluate(async function () {
        const { petLog } = await import("/src/pet.js");
        const { player } = await import("/src/player.js");
        for (const k in petLog) petLog[k] = 0;
        window.__d1px = player.position.x; window.__d1pz = player.position.z;
      });
    };

    // 그림자 펫: 생기고, 가까운 적을 1초마다 때립니다(공격력 12의 50% = 6)
    await petScene([["shadowPet", 0]], [["melee", 3, 0, 500]]);
    await page.waitForTimeout(2600);
    let pet = await petRead();
    check("그림자 펫: 한 마리가 생겨 가까운 적을 때림(한 번에 공격력의 50% = 6, 약 1초마다)", pet.pets === 1 && pet.log.hits >= 1 && pet.log.hits <= 3 && pet.hp[0] === 500 - 6 * pet.log.hits, pet);
    await petScene([["shadowPet", 0]], []);
    await page.waitForTimeout(2200);   // 화면 없는 크롬은 프레임이 느려 게임 시간이 실제보다 덜 흐릅니다(한 프레임에 최대 0.05초). 넉넉히 기다립니다
    pet = await petRead();
    check("그림자 펫: 적이 없으면 캐릭터 곁을 따라다님", pet.pets === 1 && pet.states[0] === "follow" && pet.dist[0] < 2.2, pet);
    await petScene([["shadowPet", 0]], [["melee", 17, 0, 500]]);
    await page.waitForTimeout(1500);
    pet = await petRead();
    check("그림자 펫: 탐색 범위(캐릭터에게서 12칸) 밖의 적은 쫓아가지 않음", pet.log.hits === 0 && pet.states[0] === "follow", pet);
    await petScene([["shadowPet", 0]], [["melee", 10, 0, 500]]);
    await page.waitForTimeout(3200);
    pet = await petRead();
    check("그림자 펫: 10칸 떨어진 적은 쫓아가 때림(탐색 범위 12칸)", pet.log.hits >= 1, { hits: pet.log.hits, hp: pet.hp });

    // 무리: 고를 때마다 +1마리, 전부 합쳐 3마리까지. 피해는 무리의 값만큼(일반 +5%씩)
    await petScene([["shadowPet", 0], ["pack", 0]], [["melee", 3, 0, 5000]]);
    await page.waitForTimeout(600);
    const twoPets = (await petRead()).pets;
    await petScene([["shadowPet", 0], ["pack", 0], ["pack", 0], ["pack", 0]], [["melee", 3, 0, 5000]]);
    await page.waitForTimeout(2400);
    pet = await petRead();
    await shoot("perk_pets");
    check("무리: 한 번에 +1마리, 세 번을 가져도 3마리까지", twoPets === 2 && pet.pets === 3 && pet.loadout.count === 3 && pet.log.hits >= 3, { two: twoPets, pets: pet.pets, hits: pet.log.hits });
    // 흩어지기: 펫 셋, 몹 셋이면 서로 다른 몹을 하나씩 맡습니다. 몹이 하나면 셋이 같이 칩니다(위의 장면)
    await petScene([["shadowPet", 0], ["pack", 0], ["pack", 0]], [["melee", 3, 0, 5000], ["melee", 3, 3.5, 5000], ["melee", 3, -3.5, 5000]]);
    await page.waitForTimeout(3000);
    pet = await petRead();
    check("펫이 여러 마리면 서로 다른 적으로 흩어짐(펫 셋이 몹 셋을 하나씩)", pet.targets.slice().sort().join() === "1,2,3" && pet.hp.every(function (hp) { return hp < 5000; }), { targets: pet.targets, hp: pet.hp });

    // 맹공: 공격 간격 감소. 상한 60%(신화 둘 = 100%여도 60%: 1초 → 0.4초)
    await petScene([["shadowPet", 0], ["frenzy", 3], ["frenzy", 3]], [["melee", 3, 0, 5000]]);
    await page.waitForTimeout(2200);
    pet = await petRead();
    check("맹공: 펫의 공격 간격 감소는 60%까지(1초 → 0.4초)", pet.haste === 60 && pet.loadout.interval === 0.4 && pet.log.hits >= 2, { haste: pet.haste, interval: pet.loadout.interval, hits: pet.log.hits });

    // 세트 3개: 펫의 크기와 피해 +50%(6 → 9)
    await petScene([["shadowPet", 0], ["frenzy", 0], ["frenzy", 0]], [["melee", 3, 0, 5000]]);
    await page.waitForTimeout(1800);
    pet = await petRead();
    check("소환 세트 3개: 펫의 크기와 피해 +50%(한 번에 6 → 9)", pet.loadout.boost === 50 && pet.log.hits >= 1 && pet.hp[0] === 5000 - 9 * pet.log.hits && pet.scale > 1.05, pet);

    // 연계: 내가 때린 적은 2.5초 동안 연계 상태가 되고, 펫은 그 적을 먼저 노리며 그 적에게 피해 +30%(6 → 8).
    //   몹 둘 가운데 내 휘두르기가 닿지 않는 쪽(위쪽 4칸)을 펫이 때리게 해 두고(그쪽에 캐릭터를 잠깐 붙였다 뗍니다), 다른 쪽을 내가 때립니다
    await petScene([["shadowPet", 0], ["petLink", 0]], [["melee", 2, 0, 5000], ["melee", 0, -4, 5000]]);
    const link = await page.evaluate(async function () {
      const { attack } = await import("/src/combat.js");
      const { game } = await import("/src/state.js");
      const { player } = await import("/src/player.js");
      const { petLog, petInfo } = await import("/src/pet.js");
      const a = window.__d1[0];
      const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
      await wait(1300);
      const hitsBefore = petLog.hits;
      const hp0 = a.hp;
      game.attackCd = 0;
      player.rotation.y = Math.PI / 2;
      attack();
      const afterSwing = a.hp;
      const linkLeft = a.linkLeft;
      await wait(1900);
      return { swing: hp0 - afterSwing, linkLeft: linkLeft, linked: petLog.linked, hits: petLog.hits - hitsBefore, petDamage: afterSwing - a.hp, target: petInfo()[0].target };
    });
    check("연계: 내가 때린 적이 연계 상태(2.5초)가 되고, 펫이 그 적을 노려 피해 +30%(6 → 8)", link.swing === 12 && link.linkLeft === 2.5 && link.linked >= 1 && link.target === 1 &&
      link.petDamage === 8 * link.linked + 6 * (link.hits - link.linked), link);

    // 표식: 펫이 때린 적은 3초 동안 내 공격에 +15%(12 → 14). 펫의 피해에는 듣지 않습니다(6 그대로)
    await petScene([["shadowPet", 0], ["petMark", 0]], [["melee", 2, 0, 5000]]);
    await page.waitForTimeout(1600);
    const markSwing = await page.evaluate(async function () {
      const { attack } = await import("/src/combat.js");
      const { game } = await import("/src/state.js");
      const { player } = await import("/src/player.js");
      const { petLog } = await import("/src/pet.js");
      const e = window.__d1[0];
      const before = e.hp;
      const marked = e.markLeft > 0;
      game.attackCd = 0;
      player.rotation.y = Math.PI / 2;
      attack();
      return { marked: marked, swing: before - e.hp, petHits: petLog.hits, petDamage: 5000 - before, icon: !!(e.markIcon && e.markIcon.visible) };
    });
    check("표식: 펫이 때린 적에게 표식(머리 위의 표시)이 붙고 내 공격의 피해 +15%(12 → 14). 펫의 피해는 그대로(6)",
      markSwing.marked && markSwing.icon && markSwing.swing === 14 && markSwing.petHits >= 1 && markSwing.petDamage === 6 * markSwing.petHits, markSwing);

    // 대신 맞기: 펫 하나가 대신 맞아 시간을 잃지 않습니다. 막은 펫은 등급의 시간만큼 빠집니다(일반 60초, 레어 50초). 횟수의 제한은 없고, 나와 있는 펫이 없으면 그대로 맞습니다
    await petScene([["shadowPet", 0], ["pack", 0], ["petGuard", 1]], [["melee", 17, 0, 500]]);
    await page.waitForTimeout(500);
    const guardHits = await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const { hitPlayer } = await import("/src/player.js");
      game.buffs.invuln = 0;
      const t0 = game.time;
      const seq0 = game.hitLossSeq;
      const out = [];
      for (let i = 0; i < 3; i++) {
        game.invuln = 0;
        hitPlayer(15, null);
        out.push({ lost: Math.round((t0 - game.time) * 10) / 10, active: game.petsActive, hurt: game.hitLossSeq - seq0, invuln: game.invuln > 0 });
        await new Promise(function (r) { setTimeout(r, 120); });
      }
      game.buffs.invuln = 999;
      return out;
    });
    await shoot("perk_pet_guard");
    pet = await petRead();
    const awayRare = await page.evaluate(async function () { const { petDebug } = await import("/src/pet.js"); return petDebug().away; });
    check("대신 맞기(레어): 펫이 둘이면 두 대를 대신 맞아 시간을 잃지 않고(피격으로 치지 않음, 맞은 뒤 무적은 있음) 그 펫들이 빠짐",
      guardHits[0].lost < 0.3 && guardHits[0].active === 1 && guardHits[0].hurt === 0 && guardHits[0].invuln && guardHits[1].lost < 0.5 && guardHits[1].active === 0, guardHits);
    check("대신 맞기: 나와 있는 펫이 없으면 그대로 맞음(시간 -15초)", guardHits[2].lost >= 15 && guardHits[2].hurt === 1 && pet.pets === 0, { third: guardHits[2], pets: pet.pets });
    check("대신 맞기(레어): 막은 펫은 50초 동안 빠짐", awayRare.length === 2 && awayRare.every(function (s) { return s > 47 && s <= 50; }), awayRare);
    await goRoom(4, "normal");
    await page.evaluate(async function () { const { enemies } = await import("/src/state.js"); window.__d1 = []; for (const e of enemies) e.type = Object.assign({}, e.type, { speed: 0 }); });
    await page.waitForTimeout(600);
    pet = await petRead();
    const awayNext = await page.evaluate(async function () { const { petDebug, debugPetReturn } = await import("/src/pet.js"); const a = petDebug().away.length; debugPetReturn(0.2); return a; });
    check("대신 맞기: 방을 옮겨도 빠진 펫은 돌아오지 않음(시간이 이어짐)", pet.pets === 0 && awayNext === 2, { pets: pet.pets, away: awayNext });
    await page.waitForTimeout(1200);
    pet = await petRead();
    check("대신 맞기: 시간이 다 되면 펫이 돌아옴", pet.pets === 2, { pets: pet.pets });
    await petScene([["shadowPet", 0], ["petGuard", 0]], [["melee", 17, 0, 500]]);
    await page.waitForTimeout(400);
    const guardCommon = await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const { hitPlayer } = await import("/src/player.js");
      const { petDebug, debugPetReturn } = await import("/src/pet.js");
      game.buffs.invuln = 0;
      const t0 = game.time;
      game.invuln = 0; hitPlayer(15, null);
      await new Promise(function (r) { setTimeout(r, 200); });
      game.buffs.invuln = 999;
      const out = { lost: t0 - game.time, away: petDebug().away };
      debugPetReturn(0.05);   // 뒤의 확인에 섞이지 않게 바로 돌려놓습니다
      return out;
    });
    check("대신 맞기(일반): 막은 펫은 60초(1분) 동안 빠짐", guardCommon.lost < 0.4 && guardCommon.away.length === 1 && guardCommon.away[0] > 57 && guardCommon.away[0] <= 60, guardCommon);

    // 세트 6개: 펫이 적을 처치하면 그 자리에 작은 폭발(주변 2칸)
    await petScene([["shadowPet", 3], ["pack", 0], ["pack", 0], ["frenzy", 0], ["frenzy", 0], ["frenzy", 0]], [["melee", 3, 0, 5], ["melee", 4.2, 0.8, 5000], ["melee", 18, 0, 5000]]);
    await page.waitForTimeout(2500);
    pet = await petRead();
    check("소환 세트 6개: 펫이 적을 처치하면 그 자리에 폭발(주변 2칸의 적이 맞음)", pet.loadout.blast && pet.log.kills >= 1 && pet.log.blasts >= 1 && pet.log.blastHits >= 1 && pet.hp[2] === 5000, pet);

    // 카드와 목록, 효과문
    const petCard = await page.evaluate(async function () {
      const { perkCardHtml } = await import("/src/ui/perkcard.js");
      const { perkById, describePerk } = await import("/src/perk.js");
      const box = document.createElement("div");
      box.innerHTML = perkCardHtml({ perk: perkById("shadowPet"), rarity: 0 }, 0, "none");
      const sig = box.querySelector(".pcChip.sig");
      return {
        sig: sig ? sig.textContent : "", chip: box.querySelector(".pcChip").textContent.trim(), icon: !!box.querySelector(".pcChip .famIcon svg"),
        text: box.textContent, rows: document.querySelectorAll("#perkList .perkRow").length,
        all: ["shadowPet", "pack", "frenzy", "petLink", "petGuard", "petMark"].map(function (id) { return describePerk(perkById(id), 0); }),
      };
    });
    check("퍼크 카드: 그림자 펫에 '소환' 칩(계열 아이콘)과 '간판' 칩, 세트 보너스 둘. 퍼크 목록은 계열 줄 다섯",
      petCard.sig === "간판" && petCard.chip === "소환" && petCard.icon && petCard.text.indexOf("그림자 펫의 크기와 피해 +50%") !== -1 && petCard.text.indexOf("주변 2칸에 범위 피해 x0.8") !== -1 && petCard.rows === 5, petCard);
    check("소환 퍼크의 효과문: 자리가 전부 채워지고 수치로 끝남", petCard.all.every(function (line) { return line.indexOf("{") === -1 && line.indexOf("undefined") === -1 && /[\d초%번]$/.test(line); }), petCard.all);

    // 개발자 모드: 펫 수 바꾸기(0 → 1 → 2 → 3 → 0)
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.perks = {}; });
    await page.locator("#devToggle").click();
    const devPets = [];
    for (let i = 0; i < 4; i++) {
      await page.locator("#devPets").click();
      // 펫은 다음 프레임에 맞춰집니다. 바뀔 때까지(최대 3초) 기다렸다가 읽습니다
      devPets.push(await page.evaluate(async function (want) {
        const { game } = await import("/src/state.js");
        const { petInfo } = await import("/src/pet.js");
        for (let waited = 0; waited < 3000 && petInfo().length !== want; waited += 100) await new Promise(function (r) { setTimeout(r, 100); });
        return petInfo().length + ":" + (game.perks.shadowPet ? 1 : 0) + ":" + (game.perks.pack ? game.perks.pack.picks : 0);
      }, (i + 1) % 4));
    }
    const devPetState = await page.evaluate(async function () { const { game } = await import("/src/state.js"); const { petDebug } = await import("/src/pet.js"); return Object.assign({ paused: game.paused, picking: game.picking, phase: game.phase }, petDebug()); });
    check("개발자 모드: 펫 수 바꾸기(1 → 2 → 3 → 0마리. 그림자 펫과 무리를 고쳐서 맞춤)", devPets.join() === "1:1:0,2:1:1,3:1:2,0:0:0", { seen: devPets, state: devPetState });
    await page.locator("#devToggle").click();
    await petsOn(false);

    // 되돌리기
    await goRoom(3, "normal");
    await page.evaluate(async function (kept) {
      const { game } = await import("/src/state.js");
      game.perks = JSON.parse(kept.perks);
      game.relics = JSON.parse(kept.relics);
      game.time = kept.time; game.xp = kept.xp; game.level = kept.level; game.xpTotal = kept.xpTotal; game.levelPaid = kept.levelPaid; game.dodges = kept.dodges;
      game.freeze = 0; game.frozenTime = 0; game.burnSpent = 0; game.xpPickups.length = 0;
    }, d1Kept);

    // ── 6) 20층: 정비소로 가는 문 하나 ──
    console.log("6) 20층과 정비소");
    await goRoom(20, "normal");
    s = await state();
    check("20층의 방에는 문이 하나(정비소로)", s.doors.length === 1 && s.doors[0].kind === "exit" && !s.doors[0].open, s.doors);
    await clearRoom();
    s = await state();
    check("20층도 끝내면 문이 열림", !s.shop && s.doors[0].open && s.floor === 20, { doors: s.doors, floor: s.floor });

    const perksBefore = s.perks;
    const levelBefore = s.level;
    // 대신 맞기의 재충전(D-2단계): 20층에서 펫이 한 번 대신 맞게 해 두고(60초 동안 빠짐), 정비소에 들어서면 바로 돌아오는지 봅니다
    await petsOn(true);
    const rechargeBefore = await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const { perkById } = await import("/src/perk.js");
      const { hitPlayer } = await import("/src/player.js");
      const { petInfo, petDebug } = await import("/src/pet.js");
      const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
      window.__rechargeKept = JSON.stringify(game.perks);
      delete game.perks.pack;   // 펫은 한 마리만(우연히 무리를 가졌어도)
      for (const id of ["shadowPet", "petGuard"]) game.perks[id] = { rarity: 0, total: perkById(id).values[0], picks: 1, each: [0] };
      await wait(500);
      const invuln = game.buffs.invuln;
      game.buffs.invuln = 0; game.invuln = 0;
      hitPlayer(15, null);
      game.buffs.invuln = invuln;
      await wait(400);
      return { pets: petInfo().length, away: petDebug().away.length };
    });
    await standAt(s.doors[0].x + 2.5, s.doors[0].z + 5.5);
    await page.waitForTimeout(600);
    await shoot("tower_exit_door");
    const exitLight = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { roomInfo } = await import("/src/reward.js");
      return { biome: CONFIG.run.exitDoor.colorBiome, after: CONFIG.lobby.biomes.after, door: roomInfo("exit").color.toString(16), workshop: CONFIG.env.biomes[CONFIG.lobby.biomes.after].lightColor.toString(16), lobby: CONFIG.env.biomes.lobby.lightColor.toString(16) };
    });
    check("정비소로 가는 문의 빛은 정비소가 쓰는 팔레트의 조명색(2026-12-10: 정비소 = 로비와 같은 파랑)", exitLight.biome === null && exitLight.after === "lobby" && exitLight.door === exitLight.workshop && exitLight.door === exitLight.lobby, exitLight);
    s = await state();
    const timeAtDoor = s.time;
    // 문에 닿은 직후를 봅니다(화면이 어두워지는 0.35초 안에. standAt의 기다림을 쓰지 않습니다)
    await page.evaluate(async function (door) {
      const { player } = await import("/src/player.js");
      player.position.set(door.x, 0, door.z);
    }, s.doors[0]);
    await page.waitForTimeout(120);
    s = await state();
    // 문에 닿아 시계가 멈춘 때의 시간. 문 앞에서 읽은 값(timeAtDoor)과 닿는 순간 사이에 시계가 조금 흐르므로(정수 초의 경계를 넘으면 화면의 글과 1초 어긋납니다. 2026-11-29에 한 번 그랬습니다) 멈춘 뒤의 값을 기준으로 삼습니다
    const timeStopped = s.time;
    check("그 문에 닿으면 화면이 어두워지며 시계가 멈춤(문 앞에서 읽은 시간과 0.5초 안)", s.phase === "farming" && s.paused && s.fade > 0 && timeAtDoor - timeStopped >= 0 && timeAtDoor - timeStopped < 0.5, { phase: s.phase, paused: s.paused, fade: s.fade, timeAtDoor: timeAtDoor, timeStopped: timeStopped });
    await page.waitForTimeout(650);
    s = await state();
    check("들어서면 정비소. 화면 가운데에 '남은 시간 N초 · 여기서 쓰고 남은 시간으로 보스와 싸웁니다'",
      s.phase === "lobby" && s.stage === "after" && s.title.indexOf("정비소") === 0 && s.title.indexOf("남은 시간 " + Math.floor(timeStopped) + "초 · 여기서 쓰고 남은 시간으로 보스와 싸웁니다") !== -1,
      { phase: s.phase, stage: s.stage, title: s.title });
    check("막 들어선 때의 대문은 봉인된 모습", !s.gateUnsealed, s.gateUnsealed);
    await page.waitForTimeout(250);
    await shoot("workshop_title");
    await waitTransition();
    s = await state();
    check("결산 연출 없이 화면이 밝아지면 바로 움직일 수 있음", !s.paused, { paused: s.paused });
    await page.waitForTimeout(500);
    const rechargeAfter = await page.evaluate(async function () { const { petInfo, petDebug } = await import("/src/pet.js"); return { pets: petInfo().length, away: petDebug().away.length }; });
    check("대신 맞기: 정비소에 들어서면 빠져 있던 펫이 바로 돌아옴(재충전)", rechargeBefore.pets === 0 && rechargeBefore.away === 1 && rechargeAfter.pets === 1 && rechargeAfter.away === 0, { before: rechargeBefore, after: rechargeAfter });
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.perks = JSON.parse(window.__rechargeKept); });
    await petsOn(false);
    await page.waitForTimeout(2200);   // 대문의 봉인이 풀립니다(점등)
    s = await state();
    check("조금 뒤에 대문의 봉인이 풀림", s.gateUnsealed, s.gateUnsealed);
    check("정비소: 시계와 경험치 막대는 숨고, 위쪽에 장소의 이름, 오른쪽 아래에 남은 시간", !s.clock && !s.xpBar && s.goal === "정비소 · 다음: 보스" && s.wallet === "남은 시간" + Math.floor(timeStopped) + "초",
      { goal: s.goal, wallet: s.wallet });
    const timeInShop = s.time;
    check("탑에서 남은 시간이 그대로 보존됨", Math.abs(timeInShop - timeAtDoor) < 0.5, { door: timeAtDoor, workshop: timeInShop });
    check("정비소에는 허수아비가 있고 퍼크와 레벨은 그대로", s.enemies === 1 && s.kinds[0] === "dummy" && s.perks === perksBefore && s.level === levelBefore, { kinds: s.kinds, perks: s.perks, level: s.level });
    await standAt(0, 6);
    await page.waitForTimeout(900);
    await shoot("workshop");
    // 정비소의 팔레트(2026-12-10. 디렉터): 시작 로비와 같은 파랑 팔레트. 그전의 상아(env.biomes.workshop)는 남아 있고 개발자 모드의 "정비소 색"으로 되돌려 봄
    const ws0 = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const lobbyMod = await import("/src/lobby.js");
      const waitMs = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
      const first = { biome: CONFIG.env.biome, lobbyBiome: CONFIG.lobby.biome, after: CONFIG.lobby.biomes.after, look: lobbyMod.workshopLookId(), glow: document.body.style.getPropertyValue("--ui-glow"),
        gate: CONFIG.lobby.gates.main.lightBiome.after, buttonText: document.getElementById("devWorkshopLook") ? document.getElementById("devWorkshopLook").textContent : null };
      lobbyMod.setWorkshopLook("ivory");
      await waitMs(250);
      const pal = CONFIG.env.biomes.workshop;
      const hex = function (n) { return n.toString(16); };
      return { biome: CONFIG.env.biome, lobbyBiome: CONFIG.lobby.biome, light: hex(pal.lightColor), floor: hex(pal.floor), wall: hex(pal.wall), lit: hex(pal.litColor), shadow: hex(pal.shadowColor), fog: hex(pal.fogColor),
        tower: pal.tower, pattern: pal.edgePattern, flameSat: pal.flameSaturation, edgeSat: pal.edgeSaturation, lights: pal.lights.join(),
        glow: document.body.style.getPropertyValue("--ui-glow"), looks: typeof CONFIG.env.workshopLooks, button: !!document.getElementById("devWorkshopLook"), first: first, backTo: (lobbyMod.setWorkshopLook("lobby"), await waitMs(250), CONFIG.env.biome + "/" + CONFIG.lobby.biome + "/" + document.body.style.getPropertyValue("--ui-glow")) };
    });
    check("정비소는 시작 로비와 같은 파랑 팔레트(lobby)를 씀(디렉터, 2026-12-10): UI의 색도 시작 로비와 같고, 보스로 가는 대문은 그전처럼 자홍. 되돌린 뒤에도 파랑",
      ws0.first.biome === "lobby" && ws0.first.lobbyBiome === "lobby" && ws0.first.after === "lobby" && ws0.first.look === "lobby" && ws0.first.glow !== "" && ws0.first.glow === lobbyPal.glow && ws0.first.gate === null &&
      ws0.backTo === "lobby/lobby/" + lobbyPal.glow, { first: ws0.first, backTo: ws0.backTo, lobbyGlow: lobbyPal.glow });
    check("정비소 색을 \"상아\"로 바꾸면 그전의 정비소 팔레트(workshop: 조명색 b8ae7b, 바닥 4a463c, 벽 33302b. 설정은 남아 있음). 형태 설정은 로비와 같음. UI의 색은 시작 로비(하늘색)와 다름",
      ws0.biome === "workshop" && ws0.lobbyBiome === "workshop" && ws0.light === "b8ae7b" && ws0.floor === "4a463c" && ws0.wall === "33302b" && ws0.lit === "8c8861" && ws0.shadow === "272420" && ws0.fog === ws0.shadow &&
      ws0.tower === false && ws0.pattern === "meander" && ws0.flameSat === 0.2 && ws0.edgeSat === 0.2 && ws0.lights === "brazier" && ws0.glow !== "" && ws0.glow !== lobbyPal.glow, { ws0, lobbyGlow: lobbyPal.glow });
    check("개발자 모드의 \"정비소 색: 로비와 같음 / 상아\" 버튼(기본 = 로비와 같음). 12월 4일의 후보 목록(env.workshopLooks)은 그대로 없음", ws0.looks === "undefined" && ws0.button && ws0.first.buttonText === "정비소 색: 로비와 같음 (로비와 같음 / 상아)", { looks: ws0.looks, button: ws0.first.buttonText });

    // 정비소에는 캐릭터 교체(잠긴 거치대)와 안내판이 없습니다(디렉터, 2026-12-10). 남는 것: 시간의 제단, 허수아비, 대문
    const cleanInfo = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { game } = await import("/src/state.js");
      game.toasts.length = 0;
      return { divider: typeof CONFIG.lobby.divider, dummies: (await import("/src/state.js")).enemies.length };
    });
    await page.waitForTimeout(400);
    await standAt(spots.character.x, spots.character.z);
    await pressE();
    const atRack = await state();
    // 거치대가 서 있던 자리를 걸어서 지나가 봅니다(몸 판정이 없어야 합니다): 자리의 아래에서 위로 2칸
    const rackSpot = await page.evaluate(async function () { const { CONFIG } = await import("/src/config.js"); return CONFIG.lobby.facilities.character.d; });
    await page.keyboard.down("KeyW");
    await page.waitForTimeout(450);
    await page.keyboard.up("KeyW");
    const walked = await page.evaluate(async function () { const { player } = await import("/src/player.js"); return player.position.z; });
    await standAt(spots.guide.x, spots.guide.z);
    await pressE();
    s = await state();
    check("정비소: 캐릭터 교체(잠긴 거치대)와 안내판이 없음: 꼬리표는 시간의 제단과 대문뿐, 그 자리에서 E를 눌러도 창·알림이 없고 몸이 막히지 않음(걸어서 지나감)",
      s.labels.join("|") === "시간의 제단|대문 · 보스" && !atRack.select && !atRack.paused && atRack.toastLines.length === 0 && !s.confirm && !s.paused && s.toastLines.length === 0 &&
      walked < spots.character.z - 0.9 - rackSpot && cleanInfo.dummies === 1, { labels: s.labels, toast: atRack.toastLines, confirm: s.confirm, walkedTo: walked, from: spots.character.z, dummies: cleanInfo.dummies });
    check("홀을 가로지르던 구획 띠의 설정이 없음(lobby.divider)", cleanInfo.divider === "undefined", cleanInfo);
    // 알림 글이 두 줄까지 쌓이는지(2026-12-04): 새 글은 아래에, 셋째 글은 가장 오래된 글을 밀어내고, 글마다 제 시간만큼 떠 있음
    const toastStack = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { game } = await import("/src/state.js");
      const { showToast } = await import("/src/toast.js");
      const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
      const lines = function () { return Array.from(document.querySelectorAll("#toast .toastLine:not(.out)")).map(function (el) { return el.textContent; }).join(" | "); };
      const cfg = CONFIG.hud.toast;
      game.toasts.length = 0;
      await wait(500);
      const out = { seconds: cfg.seconds, max: cfg.maxLines, empty: lines() };
      showToast("가"); await wait(300);
      out.one = lines();
      showToast("나"); await wait(500);
      out.two = lines();
      showToast("다"); await wait(200);
      out.three = lines();
      out.state = game.toasts.map(function (t) { return t.text; }).join(" | ");
      // "나"는 "다"보다 0.5초 먼저 떴으므로 먼저 사라집니다(0.5초 먼저)
      await wait((cfg.seconds - 0.7) * 1000 + 250);   // 0.3 + 0.5 + 0.2 = 1.0초가 지났습니다. "나"는 3.1초에, "다"는 3.6초에 사라집니다: 3.35초에 봅니다
      out.afterFirst = lines();
      await wait(500);
      out.afterAll = lines();
      await wait(400);
      out.left = document.querySelectorAll("#toast .toastLine").length;
      return out;
    });
    check("알림 글은 두 줄까지 쌓임: 새 글은 아래에, 셋째 글이 오면 가장 오래된 글을 밀어냄, 글마다 제 시간(2.8초)만큼 떠 있다가 사라짐",
      toastStack.seconds === 2.8 && toastStack.max === 2 && toastStack.empty === "" && toastStack.one === "가" && toastStack.two === "가 | 나" && toastStack.three === "나 | 다" && toastStack.state === "나 | 다" &&
      toastStack.afterFirst === "다" && toastStack.afterAll === "" && toastStack.left === 0, toastStack);

    // ── 시간의 제단: 시간으로 삽니다(퍼크 뽑기와 리롤, 퍼크 승급, 유물 구입). 디렉터, 2026-12-10: 퍼크 상인과 유물 상인을 제단 하나로. 교체와 버리기는 없앰 ──
    console.log("6-2) 정비소의 시간의 제단");
    // 유물이 바꾸는 정비소의 값(D-3단계): 단골손님(값 -20%, 초 단위로 올림)과 무료 재추첨(리롤 처음 3번 무료)을 쥐고 실제로 삽니다.
    // 끝나면 쓴 시간과 고른 횟수를 0으로 돌려놓습니다(아래의 확인이 처음 상태에서 시작하게)
    await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      window.__shopKept = { perks: JSON.stringify(game.perks), time: game.time, perkPicks: game.perkPicks };
      game.relics = { regular: true, freeReroll: true };
      game.freeRerollsUsed = 0;
      game.time = 200;
    });
    await standAt(spots.timeAltar.x, spots.timeAltar.z);
    await page.waitForTimeout(400);
    s = await state();
    check("정비소: 상인이 없고 홀 가운데에 시간의 제단 하나(가까이 가면 '[E] 시간의 제단')", s.labels.indexOf("[E] 시간의 제단") !== -1 && !s.labels.some(function (l) { return l.indexOf("상인") !== -1; }), s.labels);
    await pressE();
    await page.waitForTimeout(500);
    // 제단의 창(디렉터, 2026-12-10): 첫 화면은 박스 셋이고 박스를 고르면 그 항목의 화면입니다. altarGo는 그 항목의 화면으로 갑니다(다른 항목에 있으면 "뒤로"를 거쳐서. "menu"면 박스 셋으로)
    const altarGo = async function (pageId) {
      if (await page.locator("#stBack").count()) { await page.locator("#stBack").click(); await page.waitForTimeout(150); }
      if (pageId !== "menu") { await page.locator('#store .stBox[data-page="' + pageId + '"]').click(); await page.waitForTimeout(250); }
      return state();
    };
    const cutMenu = await state();
    const cutRelic = await altarGo("relic");
    const cutUp = await altarGo("up");
    s = await altarGo("menu");
    check("단골손님: 제단의 값이 내려감(뽑기 12초: 박스의 설명, 승급 8초: 화면의 안내 줄, 유물 30 → 24초 · 25 → 20초)",
      s.store && cutMenu.storeBoxes[0].indexOf("12초를 내고 퍼크 3장 가운데 하나를 고릅니다") !== -1 && cutUp.storeText.indexOf("한 단계 오릅니다 · 8초") !== -1 &&
      cutRelic.storeText.indexOf("구입24초") !== -1 && cutRelic.storeText.indexOf("구입20초") !== -1,
      { menu: cutMenu.storeBoxes, up: cutUp.storeText.slice(0, 120) });
    await page.locator('#store .stBox[data-page="draw"]').click();
    await page.waitForTimeout(3000);
    s = await state();
    check("단골손님: 뽑기의 박스를 누르면 12초가 빠짐. 3택의 리롤 버튼은 '무료'(무료 재추첨이 몇 번 남았는지 보임)", Math.abs(s.time - 188) < 0.01 && s.spent.draw === 12 && s.shop && s.shopText.indexOf("다시 뽑기 무료") !== -1 && s.shopText.indexOf("무료 재추첨: 3번 남음") !== -1, { time: s.time, text: s.shopText.slice(-60) });
    for (let i = 0; i < 3; i++) {
      await page.locator("#shopReroll").click();
      await page.waitForTimeout(900);
    }
    s = await state();
    const freeUsed = await page.evaluate(async function () { const { game } = await import("/src/state.js"); return game.freeRerollsUsed; });
    check("무료 재추첨: 리롤 세 번은 시간이 빠지지 않음. 넷째부터는 값(3초)", Math.abs(s.time - 188) < 0.01 && s.spent.reroll === 0 && freeUsed === 3 && s.shopText.indexOf("다시 뽑기 3초") !== -1 && s.shopText.indexOf("무료 재추첨") === -1,
      { time: s.time, used: freeUsed, text: s.shopText.slice(-40) });
    await shoot("relic_free_reroll");
    await page.locator("#shopReroll").click();
    await page.waitForTimeout(900);
    s = await state();
    check("무료를 다 쓴 뒤의 리롤: 3초가 빠짐", Math.abs(s.time - 185) < 0.01 && s.spent.reroll === 3, { time: s.time, spent: s.spent });
    await pickCard();
    await page.waitForTimeout(400);
    await page.locator("#stClose").click();
    await page.waitForTimeout(300);
    await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      game.perks = JSON.parse(window.__shopKept.perks);
      game.time = window.__shopKept.time;
      game.perkPicks = window.__shopKept.perkPicks;
      game.shopPicks = 0;
      game.spent = { draw: 0, upgrade: 0, swap: 0, reroll: 0, relic: 0 };
      game.freeRerollsUsed = 0;
      game.shopRelics = null;
      game.relics = {};
    });

    // 확인이 한결같게 가진 퍼크를 정해 둡니다: "날 세우기" 일반 두 번(여러 번 고르면 합산), "빈틈 노리기" 전설, "급소" 신화(전부 강타 = 4개), "빠른 손" 일반(연타)
    const setPerks = async function () {
      await page.evaluate(async function () {
        const { game } = await import("/src/state.js");
        const { perkById, takePerk } = await import("/src/perk.js");
        const { refreshShop } = await import("/src/shop.js");
        game.perks = {};
        takePerk(perkById("sharpen"), 0);
        takePerk(perkById("sharpen"), 0);
        takePerk(perkById("exploit"), 2);
        takePerk(perkById("vitalSpot"), 3);
        takePerk(perkById("quickHands"), 0);
        refreshShop();
      });
    };
    await setPerks();
    await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      game.time = 200;
      // 유물은 정비소와 보스전에 영향이 없는 것 하나만 가진 상태로 맞춥니다(금고 열쇠: 황금 상자 방에서만 듣습니다). 진열은 제단의 창을 처음 열 때 정해집니다
      game.relics = { vaultKey: true };
      game.shopRelics = null;
    });
    await standAt(spots.timeAltar.x, spots.timeAltar.z);
    await page.mouse.move(30, 30);   // 여는 순간 마우스가 박스 위에 있으면 그 박스가 켜집니다(게임의 동작). 확인이 한결같게 구석으로 치워 둡니다
    await pressE();
    await page.waitForTimeout(500);
    s = await state();
    const altarLayout = await page.evaluate(function () {
      const store = document.getElementById("store");
      const boxes = Array.from(store.querySelectorAll(".stBox")).map(function (el) { const r = el.getBoundingClientRect(); return { top: Math.round(r.top), left: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height) }; });
      const time = store.querySelector(".stTime").getBoundingClientRect(), h1 = store.querySelector("h1").getBoundingClientRect();
      const box = store.querySelector(".stBox");
      return { boxes: boxes, timeRight: time.left > h1.right, scroll: !!store.querySelector(".stScroll"),
        titleFont: getComputedStyle(store.querySelector("h1")).fontFamily.split(",")[0].replace(/"/g, ""), boxFont: getComputedStyle(box.querySelector("h2")).fontFamily.split(",")[0].replace(/"/g, ""),
        stone: document.body.classList.contains("ui-ink") && getComputedStyle(store.querySelector(".winSlab")).borderImageSource.includes("ink_panel"), boxStone: getComputedStyle(box).borderImageSource === "none" && getComputedStyle(box, "::after").maskImage.includes("ink_dry"), cursor: getComputedStyle(box).cursor };
    });
    check("제단과 상호작용하면 첫 화면: 머리(창 이름 = 제목 글꼴, 오른쪽에 남은 시간)와 가로로 긴 박스 셋이 위에서 아래로(퍼크 뽑기 / 퍼크 승급 / 유물 구입. 이름은 제목 글꼴). 항목의 내용은 아직 없음. UI 스타일(먹: 창은 번진 먹 판, 박스는 상자 없이 마른 붓 선)을 따름",
      s.store && s.paused && s.storeText.indexOf("시간의 제단") === 0 && s.storeText.indexOf("남은 시간 200초") !== -1 && s.storeText.indexOf("쓰고 남은 시간이 보스전의 시간") !== -1 &&
      s.storeHeads.join(",") === "퍼크 뽑기,퍼크 승급,유물 구입" && altarLayout.boxes.length === 3 && altarLayout.boxes.every(function (b) { return b.w > b.h * 4 && b.left === altarLayout.boxes[0].left; }) &&
      altarLayout.boxes[0].top < altarLayout.boxes[1].top && altarLayout.boxes[1].top < altarLayout.boxes[2].top && !altarLayout.scroll && !s.storeBack && s.storeRows.length === 0 && s.disabled.indexOf("stDraw") === -1 &&
      !(await page.locator("#stDraw").count()) && altarLayout.timeRight && altarLayout.titleFont === "WG Title Hahmlet" && altarLayout.boxFont === "WG Title Hahmlet" && altarLayout.stone && altarLayout.boxStone && altarLayout.cursor === "pointer",
      { heads: s.storeHeads, layout: altarLayout });
    const drawsText = function (time) { return "지금 시간으로 " + Math.max(0, Math.ceil(time / cfg.prices.draw) - 1) + "번 뽑을 수 있음"; };
    check("박스의 한 줄 설명: 뽑기의 값(" + cfg.prices.draw + "초)과 뽑을 수 있는 횟수, 올릴 수 있는 퍼크 수(신화 하나를 뺀 4개), 남은 진열 수(2개). 할 수 있는 항목에는 이유가 없고 첫 박스가 켜져 있음",
      s.storeBoxes.join("|") === "[켜짐] draw: " + cfg.prices.draw + "초를 내고 퍼크 3장 가운데 하나를 고릅니다 · " + drawsText(200) + "|up: 가진 퍼크의 등급을 올립니다 · 올릴 수 있는 퍼크 4개|relic: 판의 규칙을 바꾸는 유물을 삽니다 · 남은 진열 2개", s.storeBoxes);
    await shoot("store_menu");
    const boxAt = await page.evaluate(function () { const r = document.querySelectorAll("#store .stBox")[2].getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await page.mouse.move(boxAt.x, boxAt.y);
    await page.waitForTimeout(150);
    const hoverLit = (await state()).storeBoxes.findIndex(function (b) { return b.indexOf("[켜짐]") === 0; });
    const hoverLook = await page.evaluate(function () { const b = document.querySelectorAll("#store .stBox"); return [getComputedStyle(b[0], "::before").maskImage || "none", getComputedStyle(b[2], "::before").maskImage || "none", getComputedStyle(b[2].querySelector("h2")).color]; });   // 먹 스타일: 켜진 박스에만 글 뒤의 붓 자국(::before)
    await page.mouse.move(30, 30);
    await page.keyboard.press("ArrowUp"); await page.keyboard.press("ArrowUp");   // 셋째 → 첫째로 되돌립니다
    await page.waitForTimeout(100);
    check("마우스를 올리면 그 박스가 켜짐(먹 스타일): 켜진 박스에만 글 뒤에 하늘색 붓 자국이 깔리고 이름이 흰색, 나머지는 바탕 없이 글만", hoverLit === 2 && hoverLook[1].indexOf("ink_swash") !== -1 && hoverLook[0].indexOf("ink_swash") === -1 && hoverLook[2] === "rgb(255, 255, 255)", { lit: hoverLit, look: hoverLook });
    // 키보드: 위·아래(화살표, W·S)로 켜진 박스를 옮기고 Enter로 들어갑니다
    const litAt = async function () { return (await state()).storeBoxes.findIndex(function (b) { return b.indexOf("[켜짐]") === 0; }); };
    const litPath = [];
    for (const code of ["ArrowDown", "KeyS", "KeyS", "KeyW", "ArrowUp"]) { await page.keyboard.press(code); await page.waitForTimeout(80); litPath.push(await litAt()); }
    await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    s = await state();
    check("박스 셋 화면의 키: 아래 · S · S(끝에서 처음으로) · W(처음에서 끝으로) · 위 = 둘째 박스, Enter로 그 항목에 들어감", litPath.join() === "1,2,0,2,1" && s.store && s.storeHeads.join() === "퍼크 승급", { lit: litPath, heads: s.storeHeads });
    check("박스를 고르면 그 항목의 화면만 보임(퍼크 승급. 다른 구역과 박스는 없음), 위쪽에 '뒤로', 머리의 남은 시간은 그대로",
      s.storeHeads.join() === "퍼크 승급" && s.storeBoxes.length === 0 && s.storeBack && s.storeText.indexOf("시간의 제단남은 시간 200초") === 0 && s.storeText.indexOf("퍼크 뽑기") === -1 && s.storeText.indexOf("유물 구입") === -1 &&
      (await page.evaluate(function () { const b = document.getElementById("stBack").getBoundingClientRect(), p = document.querySelector("#store .stScroll").getBoundingClientRect(); return b.bottom <= p.top && document.querySelector("#store .stScroll").dataset.page === "up"; })),
      { heads: s.storeHeads, back: s.storeBack });
    // 퍼크 승급(디렉터, 2026-12-10): 가진 퍼크의 카드(3택과 같은 퍼크 카드)를 늘어놓고, 카드 아래 띠에 "→ 다음 등급 · 값"
    const cardLayout = await page.evaluate(function () {
      const cards = Array.from(document.querySelectorAll("#store .stUpCard"));
      const rect = function (el) { const r = el.getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), w: Math.round(r.width), bottom: Math.round(r.bottom) }; };
      const first = cards[0], pc = first.querySelector(".pc"), band = first.querySelector(".stUpBand");
      const maxed = document.querySelector('#store .stUpCard[data-key="vitalSpot:0"]');
      return { count: cards.length, pcs: document.querySelectorAll("#store .stUpCard .pc").length, sameCard: pc.querySelector(".pcFrame") !== null && pc.querySelector(".pcNeon") !== null && pc.querySelector(".pcName") !== null,
        tops: cards.map(function (el) { return rect(el).top; }), lefts: cards.map(function (el) { return rect(el).left; }), bandBelow: rect(band).top >= rect(pc).bottom, cursor: getComputedStyle(first).cursor,
        grades: cards.map(function (el) { return el.querySelector(".pc").className.match(/\bg(\d)\b/)[1]; }).join(""),
        dim: getComputedStyle(maxed.querySelector(".pc")).filter, lit: getComputedStyle(pc).filter, maxCursor: getComputedStyle(maxed).cursor, buttons: document.querySelectorAll("#store .stUpCard button").length };
    });
    check("퍼크 승급: 가진 퍼크가 퍼크 카드로 한 장씩(합산 퍼크 두 번 = 두 장. 3택과 같은 카드: 석판 틀, 네온, 이름). 카드는 가로로 나란히, 카드 아래에 띠",
      s.storeRows.length === 5 && cardLayout.count === 5 && cardLayout.pcs === 5 && cardLayout.sameCard && s.storeRows.indexOf("sharpen:0") !== -1 && s.storeRows.indexOf("sharpen:1") !== -1 &&
      cardLayout.tops.every(function (t) { return t === cardLayout.tops[0]; }) && cardLayout.lefts.every(function (x, i) { return i === 0 || x > cardLayout.lefts[i - 1]; }) && cardLayout.bandBelow && cardLayout.cursor === "pointer" && cardLayout.buttons === 0,
      cardLayout);
    check("띠의 글 '→ 다음 등급 · 값'(승급 " + cfg.prices.upgrade + "초). 카드는 지금 등급의 모습",
      s.storeRowText["sharpen:0"] === "날 세우기 · 일반 · → 레어 · " + cfg.prices.upgrade + "초" && s.storeRowText["exploit:0"] === "빈틈 노리기 · 전설 · → 신화 · " + cfg.prices.upgrade + "초" && s.storeRowText["quickHands:0"].indexOf("→ 레어 · " + cfg.prices.upgrade + "초") !== -1,
      s.storeRowText);
    check("최고 등급: 신화 퍼크의 카드는 어둡고 띠에 '최고 등급'(화살표와 값 없음). 손 모양 커서도 아님",
      s.storeRowText["vitalSpot:0"] === "급소 · 신화 · 최고 등급 [꺼짐]" && cardLayout.dim.indexOf("brightness(0.4") === 0 && cardLayout.lit === "none" && cardLayout.maxCursor === "default", { text: s.storeRowText["vitalSpot:0"], dim: cardLayout.dim, lit: cardLayout.lit });
    check("교체와 버리기가 없음(고르는 단계와 버튼도 없음: 카드를 바로 누름)", s.storePerks.length === 0 && s.storeText.indexOf("교체") === -1 && s.storeText.indexOf("버리기") === -1 &&
      !(await page.locator("#stSwap, #stDiscard, #stUpgrade").count()), { text: s.storeText.slice(0, 80) });
    await shoot("store");
    // 뒤로: Esc와 "뒤로" 버튼. 박스 셋으로 돌아오면 들어갔던 박스가 켜져 있습니다
    await page.keyboard.press("Escape");
    await page.waitForTimeout(250);
    s = await state();
    check("항목 화면에서 Esc: 창은 열린 채 박스 셋으로 돌아옴(들어갔던 박스가 켜져 있음)", s.store && s.paused && s.storeBoxes.length === 3 && !s.storeBack && (await litAt()) === 1, { boxes: s.storeBoxes });
    s = await altarGo("relic");
    const inRelic = s.storeHeads.join();
    await page.locator("#stBack").click();
    await page.waitForTimeout(250);
    s = await state();
    const backLit = s.storeBoxes.length;   // (켜진 박스는 보지 않습니다: "뒤로"를 누른 마우스가 첫 박스의 자리에 있어서 그 박스가 켜집니다)
    s = await altarGo("up");
    check("'뒤로' 버튼: 유물 구입 → 뒤로(박스 셋) → 다른 항목(퍼크 승급)으로", inRelic === "유물 구입" && backLit === 3 && s.storeHeads.join() === "퍼크 승급" && s.storeBack, { relic: inRelic, lit: backLit, heads: s.storeHeads });
    s = await altarGo("menu");

    // 퍼크 뽑기(디렉터, 2026-12-10): 뽑기만의 화면이 없습니다. 박스를 누르는 순간 값을 내고 3택 창이 뜨고, 반드시 하나를 고르고, 고르면 박스 셋 화면으로 돌아옵니다
    const picksInShop = s.perkPicks;
    await page.locator('#store .stBox[data-page="draw"]').click();
    await page.waitForTimeout(250);
    s = await state();
    check("퍼크 뽑기의 박스를 누르는 순간 시계에서 " + cfg.prices.draw + "초가 빠지고 바로 3택 창이 뜸(뽑기만의 화면·버튼 없음)", Math.abs(s.time - (200 - cfg.prices.draw)) < 0.01 && s.spent.draw === cfg.prices.draw && s.shop && !s.store && s.shopTitle === "퍼크 뽑기" && s.perkPicks === picksInShop &&
      !(await page.locator("#stDraw").count()), { time: s.time, spent: s.spent, shop: s.shop });
    await page.waitForTimeout(3000);
    s = await state();
    check("뽑기의 3택 창: 카드 3장, 닫기·돌아가기 버튼 없음, 리롤 " + cfg.prices.reroll + "초", s.cards === 3 && !s.closable && s.shopText.indexOf("돌아가기") === -1 && s.shopText.indexOf("닫기") === -1 && s.reroll && !s.rerollOff &&
      s.shopText.indexOf("다시 뽑기 " + cfg.prices.reroll + "초") !== -1, { cards: s.cards, closable: s.closable, reroll: s.reroll });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    const escInPicker = await state();
    check("3택 창이 떠 있는 동안의 Esc는 아무 일도 없음(반드시 하나를 고름)", escInPicker.shop && !escInPicker.store && escInPicker.paused, { shop: escInPicker.shop, store: escInPicker.store });
    const drawBefore = s.cardNames.join(",");
    await page.locator("#shopReroll").click();
    await page.waitForTimeout(900);
    s = await state();
    const afterReroll = 200 - cfg.prices.draw - cfg.prices.reroll;
    check("리롤: 시간 -" + cfg.prices.reroll + "초, 3장을 다시 뽑음(횟수 제한 없음)", Math.abs(s.time - afterReroll) < 0.01 && s.cards === 3 && s.spent.reroll === cfg.prices.reroll && s.reroll, { time: s.time, before: drawBefore, after: s.cardNames.join(",") });
    await shoot("store_draw");
    await pickCard();
    await page.waitForTimeout(400);
    await page.mouse.move(30, 30);
    await page.waitForTimeout(100);
    s = await state();
    check("하나를 고르면(고를 때는 시간이 빠지지 않음) 다음 3장 없이 제단의 창으로 돌아옴: 박스 셋 화면(뒤로 버튼 없음)", s.store && !s.shop && Math.abs(s.time - afterReroll) < 0.01 && s.shopPicks === 1 && s.perkPicks === picksInShop + 1 && s.spent.draw === cfg.prices.draw &&
      s.storeText.indexOf("시간의 제단") === 0 && s.storeBoxes.length === 3 && !s.storeBack && s.storeHeads.join(",") === "퍼크 뽑기,퍼크 승급,유물 구입", { store: s.store, shop: s.shop, time: s.time, spent: s.spent, boxes: s.storeBoxes.length });
    check("돌아온 창의 남은 시간과 뽑을 수 있는 횟수가 지금 값", s.storeText.indexOf("남은 시간 " + afterReroll + "초") !== -1 && s.storeBoxes[0].indexOf(drawsText(afterReroll)) !== -1, s.storeBoxes[0]);
    // 한 번 더: 이번에는 키로(첫 박스에서 Enter). 누를 때마다 다시 내고 새 3장이 나옵니다
    await page.keyboard.press("ArrowUp"); await page.keyboard.press("ArrowDown");
    while ((await litAt()) !== 0) { await page.keyboard.press("ArrowDown"); await page.waitForTimeout(60); }
    await page.keyboard.press("Enter");
    await page.waitForTimeout(3200);
    s = await state();
    check("첫 박스에서 Enter: 다시 " + cfg.prices.draw + "초를 내고 새 3택", Math.abs(s.time - (afterReroll - cfg.prices.draw)) < 0.01 && s.spent.draw === cfg.prices.draw * 2 && s.shop && s.cards === 3 && !s.closable, { time: s.time, spent: s.spent });
    await pickCard();
    await page.waitForTimeout(400);
    await page.mouse.move(30, 30);
    s = await state();
    check("고르면 다시 박스 셋 화면으로(뽑기 두 번 = 고른 퍼크 둘)", s.store && !s.shop && s.shopPicks === 2 && s.perkPicks === picksInShop + 2 && s.storeBoxes.length === 3 && !s.storeBack, { shopPicks: s.shopPicks, boxes: s.storeBoxes.length });

    // 퍼크 승급: 다시 정해 둔 퍼크로(뽑기에서 고른 것을 빼고) 확인합니다. 카드를 누르는 즉시 값을 내고 승급하고, 그 카드가 그 자리에서 다음 등급으로 바뀝니다
    await setPerks();
    await page.waitForTimeout(200);
    await altarGo("up");
    const cardAt = function (key) { return page.evaluate(function (key) { const el = document.querySelector('#store .stUpCard[data-key="' + key + '"]'), r = el.getBoundingClientRect(), pc = el.querySelector(".pc"); return { left: Math.round(r.left), top: Math.round(r.top), cls: pc.className, grade: el.querySelector(".pcGrade").textContent }; }, key); };
    const beforeUp = await page.evaluate(async function () { const { game } = await import("/src/state.js"); const { familyCount } = await import("/src/perk.js"); return { time: game.time, sharpen: JSON.parse(JSON.stringify(game.perks.sharpen)), heavy: familyCount("heavy") }; });
    const cardBefore = await cardAt("sharpen:0");
    await shoot("store_upgrade_before");
    await page.locator('#store .stUpCard[data-key="sharpen:0"]').click();
    await page.waitForTimeout(120);
    const cardLit = await cardAt("sharpen:0");
    const others = await page.evaluate(function () { return Array.from(document.querySelectorAll("#store .stUpCard .pc.pcFull")).length; });
    await page.mouse.move(30, 30);
    await page.waitForTimeout(1500);
    s = await state();
    const afterUp = await page.evaluate(async function () { const { game } = await import("/src/state.js"); const { familyCount } = await import("/src/perk.js"); return { time: game.time, sharpen: JSON.parse(JSON.stringify(game.perks.sharpen)), heavy: familyCount("heavy") }; });
    check("카드를 누르는 즉시 승급: 시간 -" + cfg.prices.upgrade + "초, 그 카드의 하나만 한 단계(일반 → 레어. 합 16 → 21), 세트 진행도는 그대로",
      Math.abs(beforeUp.time - afterUp.time - cfg.prices.upgrade) < 0.01 && beforeUp.sharpen.each.join() === "0,0" && afterUp.sharpen.each.join() === "1,0" && beforeUp.sharpen.total === 16 && afterUp.sharpen.total === 21 &&
      afterUp.sharpen.picks === 2 && afterUp.sharpen.rarity === 1 && afterUp.heavy === beforeUp.heavy && s.spent.upgrade === cfg.prices.upgrade, { before: beforeUp.sharpen, after: afterUp.sharpen });
    check("승급한 카드가 그 자리에서 다음 등급의 카드로 바뀌며 한 번 점등(카드의 등장 연출 그대로. 그 카드 하나만), 띠는 다음 값으로(→ 전설). 다른 카드는 그대로",
      cardBefore.cls.indexOf("g0") !== -1 && cardBefore.grade === "일반" && cardLit.cls.indexOf("g1") !== -1 && cardLit.cls.indexOf("pcFull") !== -1 && cardLit.grade === "레어" && others === 1 &&
      cardLit.left === cardBefore.left && cardLit.top === cardBefore.top && s.storeRowText["sharpen:0"] === "날 세우기 · 레어 · → 전설 · " + cfg.prices.upgrade + "초" && s.storeRowText["sharpen:1"].indexOf("일반 · → 레어") !== -1 &&
      s.storeText.indexOf("남은 시간 " + Math.round(afterUp.time) + "초") !== -1, { before: cardBefore, lit: cardLit, full: others, rows: s.storeRowText });
    await shoot("store_upgrade_after");
    // 어두운 카드(최고 등급)는 눌러도 아무 일이 없습니다
    await page.locator('#store .stUpCard[data-key="vitalSpot:0"]').click();
    await page.waitForTimeout(200);
    const afterMax = await page.evaluate(async function () { const { game } = await import("/src/state.js"); return { time: game.time, each: game.perks.vitalSpot.each.join() }; });
    await page.mouse.move(30, 30);
    check("최고 등급의 카드는 눌러도 아무 일이 없음(시간 그대로)", Math.abs(afterMax.time - afterUp.time) < 0.01 && afterMax.each === "3", afterMax);
    // 전설 → 신화: 신화의 등장 연출로 바뀌고, 끝나면 최고 등급의 어두운 카드가 됩니다
    await page.locator('#store .stUpCard[data-key="exploit:0"]').click();
    await page.waitForTimeout(120);
    const mythLit = await cardAt("exploit:0");
    await page.mouse.move(30, 30);
    await page.waitForTimeout(300);
    s = await state();
    check("전설 → 신화: 그 카드가 신화의 카드로(신화의 등장 연출), 띠는 '최고 등급'이고 어두워짐", mythLit.cls.indexOf("g3") !== -1 && mythLit.cls.indexOf("myth") !== -1 && mythLit.cls.indexOf("pcFull") !== -1 &&
      s.storeRowText["exploit:0"] === "빈틈 노리기 · 신화 · 최고 등급 [꺼짐]" && s.spent.upgrade === cfg.prices.upgrade * 2, { cls: mythLit.cls, text: s.storeRowText["exploit:0"] });
    // 가진 퍼크가 없으면 한 줄 안내
    const emptyText = await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const { refreshShop } = await import("/src/shop.js");
      const kept = game.perks;
      game.perks = {};
      refreshShop();
      const text = document.querySelector("#store .stSecUp").textContent;
      const rows = document.querySelectorAll("#store .stUpCard").length;
      game.perks = kept;
      refreshShop();
      return { text: text, rows: rows };
    });
    check("가진 퍼크가 없으면 승급 화면에 한 줄 안내", emptyText.rows === 0 && emptyText.text.indexOf("가진 퍼크가 없습니다") !== -1, emptyText);

    // 그림자 펫(소환의 간판): 승급 화면에 다른 퍼크처럼 카드로 나옵니다. 펫은 정비소에서 따라다니기만 합니다(D-2단계)
    await petsOn(true);
    const petShopKept = await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const { perkById } = await import("/src/perk.js");
      const { refreshShop } = await import("/src/shop.js");
      const kept = JSON.stringify(game.perks);
      delete game.perks.pack;
      game.perks.shadowPet = { rarity: 0, total: perkById("shadowPet").values[0], picks: 1, each: [0] };
      refreshShop();
      return kept;
    });
    await page.waitForTimeout(300);
    s = await state();
    // 창이 열려 있는 동안에는 게임이 멈춰 있어서(펫도 멈춤) 잠깐 풀어 펫이 나오게 한 뒤 다시 멈춥니다
    const petInShop = await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const { petInfo, petLog } = await import("/src/pet.js");
      const hits0 = petLog.hits;
      game.paused = false;
      await new Promise(function (r) { setTimeout(r, 900); });
      game.paused = true;
      return petInfo().map(function (p) { return p.state; }).concat(["hits:" + (petLog.hits - hits0)]);
    });
    check("정비소: 그림자 펫도 승급 화면의 카드 한 장(일반 → 레어. '간판' 칩). 교체와 버리기는 없음",
      s.storeRows.indexOf("shadowPet:0") !== -1 && s.storeRowText["shadowPet:0"].indexOf("그림자 펫 · 일반 · → 레어") === 0 && s.storeText.indexOf("간판") !== -1 && s.storeText.indexOf("교체") === -1 && s.storeText.indexOf("버리기") === -1, s.storeRowText["shadowPet:0"]);
    check("정비소: 펫이 같이 들어와 따라다니기만 함(허수아비를 때리지 않음)", petInShop.join() === "follow,hits:0", petInShop);
    await shoot("store_pet");
    await page.evaluate(async function (kept) {
      const { game } = await import("/src/state.js");
      const { refreshShop } = await import("/src/shop.js");
      game.perks = JSON.parse(kept);
      refreshShop();
    }, petShopKept);
    await petsOn(false);

    // 유물 구입(디렉터, 2026-12-10): 진열된 유물을 정사각형 박스로 가로로. 박스마다 위에 유물 그림, 아래에 이름·효과문·구입 버튼(값)
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); const { refreshShop } = await import("/src/shop.js"); game.time = 100; refreshShop(); });
    await page.waitForTimeout(300);
    s = await altarGo("relic");
    const relicLayout = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const boxes = Array.from(document.querySelectorAll("#store .stRelicBox"));
      const mine = document.querySelector("#store .stMine");
      return { boxes: boxes.map(function (el) {
        const r = el.getBoundingClientRect(), pic = el.querySelector(".stRelicPic").getBoundingClientRect(), img = el.querySelector(".relicIcon img"), name = el.querySelector(".stRelicText > b").getBoundingClientRect(), buy = el.querySelector(".stBuy").getBoundingClientRect();
        return { left: Math.round(r.left), top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), picW: Math.round(pic.width), picH: Math.round(pic.height), picTop: pic.top < name.top && name.top < buy.top, inside: pic.left >= r.left && pic.right <= r.right && buy.bottom <= r.bottom + 1,
          src: img.getAttribute("src"), loaded: img.complete && img.naturalWidth === CONFIG.relics.art.size && img.naturalHeight === CONFIG.relics.art.size, noPic: el.querySelector(".relicIcon").classList.contains("noPic") };
      }), mineBelow: mine.getBoundingClientRect().top >= boxes[0].getBoundingClientRect().bottom, minePics: Array.from(mine.querySelectorAll("img")).map(function (i) { return i.getAttribute("src"); }) };
    });
    check("유물 구입: 정비소 묶음의 유물을 전부 진열(용의 비늘 조각 30초, 침식 내성 25초). 등반 중 묶음의 유물은 팔지 않음. 아래에 가진 유물 한 줄(작은 그림 + 이름)",
      s.shopRelics.join() === "dragonScale,erosionWard" && s.storeText.indexOf("용의 비늘 조각") !== -1 && s.storeText.indexOf("구입30초") !== -1 && s.storeText.indexOf("침식 내성") !== -1 && s.storeText.indexOf("구입25초") !== -1 &&
      s.storeText.indexOf("가진 유물 1개: 금고 열쇠") !== -1 && relicLayout.mineBelow && relicLayout.minePics.length === 1 && relicLayout.minePics[0].indexOf("ui/relics/vaultKey.webp") !== -1, { stock: s.shopRelics, owned: s.relics, mine: relicLayout.minePics });
    check("유물의 박스: 정사각형이 가로로 나란히. 박스마다 위에 그 유물의 그림(256 × 256의 게임용 그림), 아래에 이름 · 효과문 · 구입 버튼",
      relicLayout.boxes.length === 2 && relicLayout.boxes.every(function (b) { return Math.abs(b.w - b.h) <= 2 && b.picW === b.picH && b.picW > b.w * 0.4 && b.picTop && b.inside && b.loaded && !b.noPic; }) &&
      relicLayout.boxes[0].top === relicLayout.boxes[1].top && relicLayout.boxes[1].left > relicLayout.boxes[0].left + relicLayout.boxes[0].w - 1 &&
      relicLayout.boxes[0].src.indexOf("ui/relics/dragonScale.webp") !== -1 && relicLayout.boxes[1].src.indexOf("ui/relics/erosionWard.webp") !== -1, relicLayout.boxes);
    // 유물 사기: 값만큼 시간이 빠지고 그 박스가 "샀습니다"로 어두워지며(그림은 남음) 유물 줄에 들어옵니다
    const stock = s.shopRelics.slice();
    const buyIndex = stock.findIndex(function (id) { return id !== null; });
    const bought = cfg.relics.find(function (r) { return r.id === stock[buyIndex]; });
    const beforeBuy = await state();
    await page.locator("#stRelic" + buyIndex).click();
    await page.waitForTimeout(1900);
    s = await state();
    const goneBox = await page.evaluate(function () { const el = document.querySelector("#store .stRelicBox.gone"); return el ? { filter: getComputedStyle(el).filter, pic: !!el.querySelector(".relicIcon img"), button: !!el.querySelector("button") } : null; });
    check("유물 구입: 시간 -" + bought.price + "초, 산 박스는 그림과 이름을 남긴 채 어둡게 + '샀습니다'(구입 버튼 없음), 유물 줄에 들어옴(창 위에서도 보임)", Math.abs(beforeBuy.time - s.time - bought.price) < 0.01 && s.relics.indexOf(bought.id) !== -1 && s.shopRelics[buyIndex] === null &&
      s.relicSlots === beforeBuy.relicSlots + 1 && s.relicBar && s.spent.relic === bought.price && s.storeRelicBoxes[buyIndex].indexOf("[샀음] " + bought.name) === 0 && s.storeRelicBoxes[buyIndex].indexOf("샀습니다") !== -1 &&
      !!goneBox && goneBox.pic && !goneBox.button && goneBox.filter.indexOf("brightness(0.5") === 0 && s.storeText.indexOf("가진 유물 2개: 금고 열쇠, " + bought.name) !== -1,
      { relic: bought.id, time: beforeBuy.time - s.time, slots: s.relicSlots, boxes: s.storeRelicBoxes, gone: goneBox });
    await shoot("relicstore_bought");

    // 시간이 모자랄 때: 뽑기의 박스는 어둡고 눌러도 아무 일이 없고, 못 사는 유물의 버튼은 꺼지고 이유가 꼬리표로 붙습니다
    await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const { refreshShop } = await import("/src/shop.js");
      game.time = 12;
      refreshShop();
    });
    await page.waitForTimeout(300);
    const shortRelic = await state();
    const shortUp = await altarGo("up");
    const shortMenu = await altarGo("menu");
    const shortLook = await page.evaluate(function () { const b = document.querySelectorAll("#store .stBox"); return { off: Array.from(b).map(function (el) { return el.classList.contains("off"); }).join(), draw: parseFloat(getComputedStyle(b[0]).opacity), up: parseFloat(getComputedStyle(b[1]).opacity), cursor: getComputedStyle(b[0]).cursor }; });
    check("시간이 모자랄 때(남은 12초): 남은 유물은 못 사고(이유가 꼬리표로), 승급 " + cfg.prices.upgrade + "초는 살 수 있음(카드가 어둡지 않음)",
      shortRelic.disabled.filter(function (id) { return id.indexOf("stRelic") === 0; }).length === stock.filter(function (id) { return id !== null; }).length - 1 && shortRelic.storeWhy.indexOf("시간이 모자랍니다") !== -1 &&
      shortUp.storeRowText["sharpen:1"].indexOf("[꺼짐]") === -1, { relic: shortRelic.disabled, why: shortRelic.storeWhy, up: shortUp.storeRowText["sharpen:1"] });
    check("박스 셋(남은 12초): 뽑기의 박스는 어둡고(다른 박스보다 어두움. 켜져 있어도) 이유 한 줄 '시간이 모자랍니다', 뽑을 수 있는 횟수는 붙지 않음. 유물 구입의 박스에도 이유, 승급의 박스에는 없음",
      shortMenu.storeBoxes[0].indexOf("고릅니다 / 시간이 모자랍니다") !== -1 && shortMenu.storeBoxes[0].indexOf("뽑을 수 있음") === -1 && shortMenu.storeBoxes[1].indexOf("/") === -1 && shortMenu.storeBoxes[2].indexOf("남은 진열 1개 / 시간이 모자랍니다") !== -1 &&
      shortLook.off === "true,false,false" && shortLook.draw < shortLook.up && shortLook.cursor === "default", { boxes: shortMenu.storeBoxes, look: shortLook });
    await shoot("store_short");
    await page.locator('#store .stBox[data-page="draw"]').click();
    await page.waitForTimeout(200);
    await page.mouse.move(30, 30);
    while ((await litAt()) !== 0) { await page.keyboard.press("ArrowDown"); await page.waitForTimeout(60); }
    await page.keyboard.press("Enter");
    await page.waitForTimeout(200);
    s = await state();
    check("어두운 뽑기 박스는 눌러도(클릭, Enter) 아무 일도 없음: 창 그대로, 시간 그대로", s.store && !s.shop && Math.abs(s.time - 12) < 0.01 && s.storeBoxes.length === 3 && s.spent.draw === cfg.prices.draw * 2, { store: s.store, shop: s.shop, time: s.time });
    s = await altarGo("relic");
    check("그런 때에도 유물 구입의 박스는 들어가짐", s.storeHeads.join() === "유물 구입" && s.storeBack, s.storeHeads);
    await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const { refreshShop } = await import("/src/shop.js");
      game.time = 10;   // 딱 값만큼: 사고 나면 0이 되므로 못 삽니다
      refreshShop();
    });
    await page.waitForTimeout(200);
    s = await altarGo("up");
    const spentUp = s.spent.upgrade;
    await page.locator('#store .stUpCard[data-key="sharpen:1"]').click();
    await page.waitForTimeout(200);
    await page.mouse.move(30, 30);
    const afterShort = await state();
    check("사고 나서도 시간이 남아야 함(남은 10초로는 10초짜리 승급을 못 함): 카드가 전부 어둡고 띠에 '시간이 모자랍니다'(최고 등급은 '최고 등급'). 눌러도 아무 일이 없음",
      s.storeRows.length >= 4 && Object.keys(s.storeRowText).every(function (key) { return s.storeRowText[key].indexOf("[꺼짐]") !== -1; }) && s.storeRowText["sharpen:1"] === "날 세우기 · 일반 · → 레어 · " + cfg.prices.upgrade + "초시간이 모자랍니다 [꺼짐]" &&
      s.storeRowText["vitalSpot:0"].indexOf("최고 등급") !== -1 && Math.abs(afterShort.time - 10) < 0.01 && afterShort.spent.upgrade === spentUp, s.storeRowText);
    // 카드가 많으면 여러 줄로 놓이고, 넘치면 항목의 내용 칸이 스크롤됩니다. 다시 그려도 스크롤한 자리는 그대로입니다
    const scrollInfo = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { game } = await import("/src/state.js");
      const { perkById, takePerk } = await import("/src/perk.js");
      const { refreshShop } = await import("/src/shop.js");
      const kept = JSON.stringify(game.perks);
      for (const id of ["magicBlade", "chainLightning", "execute", "rift", "dashSlash", "nimble", "quickHands", "quickHands", "sharpen", "sharpen"]) takePerk(perkById(id), 0);
      refreshShop();
      const store = document.getElementById("store");
      let scroll = store.querySelector(".stScroll");
      const cards = Array.from(store.querySelectorAll(".stUpCard"));
      const tops = cards.map(function (el) { return Math.round(el.getBoundingClientRect().top); });
      const out = { rows: cards.length, perRow: tops.filter(function (t) { return t === tops[0]; }).length, cols: CONFIG.workshop.altarMenu.cards, lines: Array.from(new Set(tops)).length, scrolls: scroll.scrollHeight > scroll.clientHeight + 4,
        wide: cards.every(function (el) { const r = el.getBoundingClientRect(), p = scroll.getBoundingClientRect(); return r.left >= p.left - 1 && r.right <= p.right + 1; }) };
      const slab = store.querySelector(".winSlab").getBoundingClientRect();
      out.inside = slab.top >= 0 && slab.bottom <= innerHeight;
      out.closeVisible = document.getElementById("stClose").getBoundingClientRect().bottom <= innerHeight;
      out.headVisible = store.querySelector(".stHead").getBoundingClientRect().top >= 0;
      scroll.scrollTop = 180;
      refreshShop();
      out.kept = store.querySelector(".stScroll").scrollTop;
      game.perks = JSON.parse(kept);
      refreshShop();
      return out;
    });
    check("카드가 많으면 여러 줄(한 줄에 " + cfg.altarCards + "장), 넘치면 항목의 내용 칸만 스크롤됨(창은 화면 안, 머리와 닫기는 늘 보임, 카드는 칸의 폭 안). 다시 그려도 스크롤한 자리 그대로",
      scrollInfo.rows >= 15 && scrollInfo.perRow === scrollInfo.cols && scrollInfo.lines >= 3 && scrollInfo.scrolls && scrollInfo.wide && scrollInfo.inside && scrollInfo.closeVisible && scrollInfo.headVisible && scrollInfo.kept === 180, scrollInfo);
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); const { refreshShop } = await import("/src/shop.js"); game.time = 12; refreshShop(); });
    await page.locator("#stClose").click();
    await page.waitForTimeout(300);
    s = await state();
    check("닫기를 누르면 창이 닫히고 다시 움직임. 진열은 다시 열어도 그대로(산 박스는 산 채)", !s.store && !s.shop && !s.paused && s.shopRelics[buyIndex] === null && s.shopRelics.length === stock.length, { stock: s.shopRelics });
    check("오른쪽 아래의 남은 시간이 지금 값(12초)이고 그 위에 유물 줄", s.wallet === "남은 시간12초" && s.relicBar, { wallet: s.wallet, relicBar: s.relicBar });
    check("산 유물의 얻은 곳은 정비소", s.relicFrom[bought.id] === "shop", s.relicFrom);
    // 다시 열면 언제나 박스 셋 화면부터입니다(닫을 때 퍼크 승급 화면이었어도). 할 수 없는 항목도 박스는 보이고 이유가 붙습니다
    await page.mouse.move(30, 30);
    await pressE();
    await page.waitForTimeout(500);
    s = await state();
    check("다시 열면 박스 셋 화면부터(첫 박스가 켜짐)", s.store && s.storeBoxes.length === 3 && !s.storeBack && s.storeBoxes[0].indexOf("[켜짐]") === 0, s.storeBoxes);
    const whyBoxes = await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const { refreshShop } = await import("/src/shop.js");
      const read = function () { return Array.from(document.querySelectorAll("#store .stBox")).map(function (el) { const why = el.querySelector(".stBoxWhy"); return why ? why.textContent + (getComputedStyle(why).color !== getComputedStyle(el.querySelector("h2")).color ? "(흐림)" : "") : ""; }); };
      const kept = { perks: game.perks, stock: game.shopRelics, time: game.time };
      const out = {};
      game.time = 200; game.perks = {}; game.shopRelics = kept.stock.map(function () { return null; }); refreshShop();
      out.none = read();
      game.perks = { vitalSpot: { rarity: 3, total: 30, picks: 1, each: [3] } }; refreshShop();
      out.maxed = read();
      game.perks = kept.perks; game.shopRelics = kept.stock; game.time = kept.time; refreshShop();
      return out;
    });
    check("할 수 없는 항목의 박스에 흐린 이유 한 줄: 가진 퍼크가 없음 / 올릴 수 있는 퍼크가 없음(전부 최고 등급) / 진열을 다 삼. 시간이 넉넉하면 뽑기에는 이유가 없음",
      whyBoxes.none.join("|") === "|가진 퍼크가 없습니다(흐림)|진열된 유물을 다 샀습니다(흐림)" && whyBoxes.maxed[1] === "올릴 수 있는 퍼크가 없습니다(흐림)", whyBoxes);
    await page.locator('#store .stBox[data-page="relic"]').click();
    await page.waitForTimeout(250);
    s = await state();
    const enteredRelic = s.storeHeads.join();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    const afterBack = await state();
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    s = await state();
    check("박스 → 항목 → Esc(박스 셋) → Esc: 박스 셋 화면의 Esc는 창을 닫고 다시 움직임", enteredRelic === "유물 구입" && afterBack.store && afterBack.storeBoxes.length === 3 && !s.store && !s.shop && !s.paused,
      { entered: enteredRelic, back: afterBack.storeBoxes.length, store: s.store, paused: s.paused });
    // 없앤 것(디렉터, 2026-12-10): 교체와 버리기는 창에 없고(코드는 남김), 상인 둘의 시설과 설정은 없습니다
    const gone = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const shop = await import("/src/shop.js");
      return { merchant: CONFIG.lobby.facilities.merchant !== undefined || CONFIG.lobby.facilities.relicMerchant !== undefined, altar: CONFIG.lobby.facilities.timeAltar.name,
        model: CONFIG.models.workshopAltar.file, open: typeof shop.openTimeAltar, menu: CONFIG.workshop.altarMenu.items.map(function (i) { return i.id; }).join(), prices: JSON.stringify(CONFIG.workshop.prices) };
    });
    check("설정: 상인 둘의 시설이 없고 시간의 제단(이름은 설정의 값, 모델 workshop_altar.glb)이 있음. 값(workshop.prices)은 그대로",
      !gone.merchant && gone.altar === "시간의 제단" && gone.model === "workshop_altar.glb" && gone.open === "function" && gone.menu === "draw,up,relic" && gone.prices === JSON.stringify({ draw: 15, upgrade: 10, swap: 5, reroll: 3, discard: 0 }), gone);
    // 유물 그림(디렉터, 2026-12-10): 유물마다 게임용 그림이 있고(256 × 256 WebP), 유물 줄·설명 풍선·제단의 창이 같은 그림을 씁니다
    const relicArt = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { relicImageUrl, relicIconHtml } = await import("/src/ui/icons.js");
      const art = CONFIG.relics.art;
      const sizes = await Promise.all(CONFIG.relics.list.map(function (relic) {
        return new Promise(function (done) { const image = new Image(); image.onload = function () { done(image.naturalWidth + "x" + image.naturalHeight); }; image.onerror = function () { done("없음:" + relic.id); }; image.src = relicImageUrl(relic); });
      }));
      const slot = document.querySelector("#relicBar .relicSlot");
      const img = slot ? slot.querySelector(".relicIcon img") : null;
      // 그림이 없는 유물(파일이 없는 새 유물)은 그전의 임시 아이콘으로 돌아갑니다
      const probe = document.createElement("div");
      probe.style.cssText = "position:fixed;left:0;top:0;font-size:40px";
      probe.innerHTML = relicIconHtml({ id: "__none__", name: "없는 유물" });
      document.body.appendChild(probe);
      await new Promise(function (r) { setTimeout(r, 500); });
      const icon = probe.querySelector(".relicIcon");
      const fallback = { noPic: icon.classList.contains("noPic"), img: getComputedStyle(icon.querySelector("img")).display, svg: getComputedStyle(icon.querySelector("svg")).display, letter: getComputedStyle(icon, "::after").content };
      probe.remove();
      return { count: sizes.length, sizes: Array.from(new Set(sizes)).join(), size: art.size, folder: art.folder, bar: img ? { src: img.getAttribute("src"), ok: img.complete && img.naturalWidth > 0, w: Math.round(img.getBoundingClientRect().width), slot: Math.round(slot.getBoundingClientRect().width) } : null, fallback: fallback };
    });
    check("유물 그림: 유물 " + cfg.relics.length + "개마다 게임용 그림(256 × 256)이 있고 화면의 유물 줄도 그 그림. 그림이 없는 유물은 그전의 임시 아이콘(육각 틀 + 첫 글자)",
      relicArt.count === cfg.relics.length && relicArt.sizes === "256x256" && relicArt.size === 256 && relicArt.folder === "ui/relics/" && !!relicArt.bar && relicArt.bar.ok && relicArt.bar.src.indexOf("ui/relics/") !== -1 &&
      relicArt.fallback.noPic && relicArt.fallback.img === "none" && relicArt.fallback.svg === "block" && relicArt.fallback.letter.indexOf("없") !== -1, relicArt);
    // 아래 보스 방의 확인을 위해 시간을 맞추고, 산 유물(용의 비늘 조각: 용의 피격을 막음)을 내려놓습니다. 비늘 조각은 보스 방에서 따로 확인합니다
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.time = 60; delete game.relics.dragonScale; delete game.relics.erosionWard; });
    const t3 = 60;
    await page.waitForTimeout(800);
    s = await state();
    check("정비소에서는 사는 것 말고는 시계가 흐르지 않음", Math.abs(t3 - s.time) < 0.001, { before: t3, after: s.time });

    // 허수아비: 빈틈 조건의 퍼크를 쥐고 때리면 빈틈일 때의 초당 피해가 더 높아야 합니다(실제 마우스 공격)
    await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const { perkById, takePerk } = await import("/src/perk.js");
      game.keptPerks = Object.assign({}, game.perks);
      game.perks = {};
      takePerk(perkById("exploit"), 2);
    });
    await standAt(spots.dummy.x, spots.dummy.z);
    await page.waitForTimeout(700);
    const aimAt = function () { return page.evaluate(async function (d) {
      const { camera } = await import("/src/scene.js");
      const { player } = await import("/src/player.js");
      const p = player.position.clone().set(d.targetX, 1, d.targetZ).project(camera);
      return { sx: (p.x + 1) / 2 * window.innerWidth, sy: (1 - p.y) / 2 * window.innerHeight };
    }, spots.dummy); };
    // 카메라가 마우스 쪽으로 화면을 조금 밀기 때문에(camera.follow), 마우스를 옮기면 허수아비의 화면 자리도 따라 움직입니다.
    // 그래서 몇 번 다시 맞춥니다(2026-11-27: 상점의 닫기 버튼을 누른 자리에서 한 번에 옮기면 조준이 빗나가 첫 대만 맞았습니다)
    for (let i = 0; i < 5; i++) {
      const aim = await aimAt();
      await page.mouse.move(aim.sx, aim.sy);
      await page.waitForTimeout(450);
    }
    await page.mouse.down();
    await page.waitForTimeout(10000);
    await page.mouse.up();
    await page.waitForTimeout(200);
    const gapMeter = await page.evaluate(async function () {
      const { dummyMeter } = await import("/src/lobby.js");
      const { game } = await import("/src/state.js");
      const m = dummyMeter();
      game.perks = game.keptPerks;   // 확인이 끝났으니 돌려놓습니다
      delete game.keptPerks;
      return m;
    });
    check("허수아비: 빈틈 조건의 퍼크가 빈틈일 때만 발동(빈틈의 한 대가 더 큼)", gapMeter.total > 0 && gapMeter.gapTime > 1 && gapMeter.gapHit > gapMeter.openHit * 1.3,
      { openHit: Math.round(gapMeter.openHit), gapHit: Math.round(gapMeter.gapHit), gapTime: Math.round(gapMeter.gapTime * 10) / 10 });

    // ── 7) 보스 방: 남은 시간에서 이어서, 0초면 판 실패 ──
    console.log("7) 보스 방에서 시계 0");
    // 굶주린 탑(탑의 몹 체력 +50%)을 쥐고 들어갑니다: 용의 체력은 그대로여야 합니다(확인한 뒤 내려놓습니다)
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.relics.hungryTower = true; });
    await standAt(spots.mainGate.x, spots.mainGate.z);
    await pressE();
    await waitTransition();
    const dragonHp = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { game, enemies } = await import("/src/state.js");
      const boss = enemies.find(function (e) { return e.kind === "boss"; });
      delete game.relics.hungryTower;
      return { hp: boss.maxHp, want: CONFIG.boss.hp };
    });
    check("굶주린 탑은 용의 체력을 올리지 않음", dragonHp.hp === dragonHp.want, dragonHp);
    await page.waitForTimeout(300);
    s = await state();
    check("정비소의 대문으로 들어가면 보스 방", s.phase === "boss" && s.kinds[0] === "boss" && s.title === "보스", { phase: s.phase, kinds: s.kinds, title: s.title });
    check("보스전은 정비소에서 쓰고 남은 시간에서 이어서 흐름(다시 채우지 않음)", s.time <= t3 && s.time > t3 - 3 && s.clockFloor === "보스" && s.bossStartTime === t3, { workshop: t3, boss: s.time, badge: s.clockFloor, start: s.bossStartTime });
    check("보스 방에서도 퍼크 목록과 유물 줄이 보이고 조작 안내와 경험치 막대는 없음", s.perkList && s.relicBar && s.relicSlots === s.relics.length && !s.hints && !s.xpBar, { perkList: s.perkList, relicBar: s.relicBar, hints: s.hints, xpBar: s.xpBar });
    await shoot("boss_relics");

    // ── 7-2) 용(C-2단계. 2026-11-27): 패턴 넷의 예고와 판정, 백스텝, 패턴 고르기 표, 페이즈 전환, 휘쓸기 브레스, 2페이즈의 한 번 돌진과 꼬리 왕복, 바닥 칸 침식 ──
    console.log("7-2) 용의 패턴과 페이즈");
    const bossBefore = await page.evaluate(async function () { const { game } = await import("/src/state.js"); const t = game.time; game.time = 900; return t; });   // 확인하는 동안 시계가 다 되지 않게(끝나면 되돌립니다)
    const bossInfo = function () {
      return page.evaluate(async function () {
        const { enemies, game } = await import("/src/state.js");
        const e = enemies.find(function (x) { return x.kind === "boss"; });
        const m = e.bossMarks;
        return { state: e.state, attack: e.attack, phase: e.phase, hp: e.hp, maxHp: e.maxHp, gap: e.gap, gapMark: !!(e.gapMark && e.gapMark.visible), invulnerable: e.invulnerable,
          sweeping: !!e.sweeping, tailLeft: e.tailLeft, x: e.group.position.x, z: e.group.position.z, yaw: e.group.rotation.y, hits: game.hitLossSeq, time: game.time, bossPhase: game.bossPhase, shake: game.shake,
          marks: { claw: m.claw.visible, breath: m.breath.visible, sweep: m.sweep.visible, charge: m.charge.visible, flame: m.flame.visible, flameNarrow: m.flameNarrow.visible,
            tail: m.tail.visible, tailHot: m.tailHot.visible,
            arrow: m.arrows.some(function (a) { return a.userData.parts[0].visible; }) },
          name: document.getElementById("bossName").textContent, half: !!document.getElementById("bossHalf") };
      });
    };
    // 용을 방 위쪽 가운데(뒤쪽 벽에서 8칸: 백스텝 4.5칸을 다 물러날 자리가 있게)에 세우고 플레이어를 d칸 앞(아래)에 둡니다.
    //   거리는 용이 1.5배가 된 뒤의 값입니다(디렉터, 2026-11-28): 가까이 3.5 / 뒤·옆 4.5 / 중간 9 / 멀리 15(할퀴기 5.1, 꼬리 6, 브레스 13.5칸)
    // 용은 패턴을 강제할 때까지 고르지 않게 붙잡아 둡니다
    const bossSetup = async function (d) {
      await page.evaluate(async function (d) {
        const { enemies, game, room } = await import("/src/state.js");
        const { player } = await import("/src/player.js");
        const e = enemies.find(function (x) { return x.kind === "boss"; });
        e.group.position.set(0, 0, -room.halfH + 8);
        e.knock.set(0, 0, 0);
        e.state = "chase"; e.gap = false; e.thinkLeft = 999; e.lastPattern = null;
        player.position.set(0, 0, -room.halfH + 8 + d);
        game.buffs.invuln = 0; game.invuln = 0; game.rollInvuln = 0;
        game.paused = false;
      }, d);
      await page.waitForTimeout(100);
    };
    const force = function (name) { return page.evaluate(async function (name) { const { forceBossPattern } = await import("/src/boss.js"); return forceBossPattern(name); }, name); };
    const pause = function (on) { return page.evaluate(async function (on) { const { game } = await import("/src/state.js"); game.paused = on; }, on); };
    // 조건이 맞을 때까지 기다립니다(최대 ms). 맞으면 그때의 정보, 아니면 마지막 정보
    const waitBoss = async function (test, ms) {
      let info = null;
      for (let i = 0; i < ms / 50; i++) {
        info = await bossInfo();
        if (test(info)) return info;
        await page.waitForTimeout(50);
      }
      return info;
    };
    // 플레이어를 그 자리에 붙잡아 두는 동안(용의 넉백 없이) 기다립니다
    const holdPlayer = function (ms) {
      return page.evaluate(async function (ms) {
        const { player } = await import("/src/player.js");
        const x = player.position.x, z = player.position.z;
        const t0 = performance.now();
        await new Promise(function (resolve) { const tick = function () { player.position.set(x, 0, z); if (performance.now() - t0 >= ms) resolve(); else requestAnimationFrame(tick); }; tick(); });
      }, ms);
    };

    // 용의 몸 막기(2026-11-30. boss.js의 blockBody): 게임을 멈춘 채 updatePlayer와 updateBoss를 60fps로 직접 돌려 봅니다(용은 기절로 세워 둡니다. 돌진만 게임의 패턴 그대로).
    //   걸어서는 2.6칸(용의 몸 2.1 + 플레이어 0.5)에서 멈춤 / 비스듬히 걸으면 둘레를 따라 미끄러져 지나감 / 구르기로는 통과하고 끝났을 때 안이면 초당 pushSpeed로 밀려남(순간 이동 아님) /
    //   돌진은 지나가며 한 번 맞고 끝났을 때 안이면 밀려남 / 용이 다가오면 밀려남 / 벽에 끼면 옆으로 빠지고 구석이면 겹친 채 가만히 / 끄면 그전처럼 통과
    const block = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { game, enemies, room } = await import("/src/state.js");
      const { player, updatePlayer, tryRoll } = await import("/src/player.js");
      const { updateBoss, forceBossPattern } = await import("/src/boss.js");
      const { keys, mouse } = await import("/src/input.js");
      const boss = enemies.find(function (e) { return e.kind === "boss"; });
      const cfg = CONFIG.boss.bodyBlock;
      const MIN = boss.radius + CONFIG.player.radius;
      const r3 = function (v) { return Math.round(v * 1000) / 1000; };
      const keepPaused = game.paused, keepTime = game.time, keepBoss = boss.group.position.clone(), keepPlayer = player.position.clone();
      game.paused = true;
      const dist = function () { return Math.hypot(player.position.x - boss.group.position.x, player.position.z - boss.group.position.z); };
      const hold = function (codes) { for (const code in keys) keys[code] = false; for (const code of codes) keys[code] = true; };
      const reset = function (bx, bz, px, pz) {
        hold([]);
        mouse.ndc.set(0, 0);
        game.roll = 0; game.rollInvuln = 0; game.invuln = 0; game.buffs.invuln = 0; game.rollCharges = 3; game.rollCd = 0; game.hitStop = 0;
        boss.group.position.set(bx, 0, bz);
        boss.knock.set(0, 0, 0);
        boss.state = "stun"; boss.timer = 1e9; boss.stunAge = 0; boss.attack = null; boss.gap = false; boss.ejecting = false; boss.stunPending = 0;
        player.position.set(px, 0, pz);
      };
      // seconds 동안 60fps로. 돌려주는 값: 가장 가까운 거리, 몸 막기가 한 프레임에 옮긴 가장 큰 거리, 미는 방향이 뒤집힌 횟수
      const run = function (seconds, each, only) {
        let minD = 99, maxPush = 0, flips = 0, last = null;
        for (let i = 0; i < Math.round(seconds * 60); i++) {
          if (each) each(1 / 60);
          updatePlayer(1 / 60);
          const mx = player.position.x, mz = player.position.z;
          updateBoss(1 / 60);
          if (only && !only()) continue;
          const px = player.position.x - mx, pz = player.position.z - mz, push = Math.hypot(px, pz);
          minD = Math.min(minD, dist());
          maxPush = Math.max(maxPush, push);
          if (push > 1e-3) { if (last && last.px * px + last.pz * pz < 0) flips += 1; last = { px: px, pz: pz }; }
        }
        return { minDist: r3(minD), maxPush: r3(maxPush), flips: flips, endDist: r3(dist()) };
      };
      const out = { config: cfg.enabled + "," + cfg.pushSpeed, min: MIN, limit: r3(cfg.pushSpeed / 60) };
      // 걷기: 왼쪽 7칸에서 가운데로 / 길에서 1.2칸 비켜 선 용을 스쳐 지나감
      reset(0, 0, -7, 0); hold(["KeyD"]);
      out.walk = run(1.6);
      reset(0, 0, -7, 1.2); hold(["KeyD"]);
      out.slide = run(2.4);
      out.slide.endX = r3(player.position.x);
      // 구르기: 6칸 앞에서 가운데 쪽으로(가운데에 못 미쳐 몸 안에서 끝남) → 구르는 동안과 끝난 뒤를 따로
      reset(0, 0, -6, 0); hold(["KeyD"]); run(2 / 60);
      tryRoll(); hold([]);
      out.rollDuring = run(0.6, null, function () { return game.roll > 0; });
      reset(0, 0, -6, 0); hold(["KeyD"]); run(2 / 60);
      tryRoll(); hold([]);
      out.rollAfter = run(0.9, null, function () { return game.roll <= 0; });
      out.rollAfter.endX = r3(player.position.x);
      // 돌진: 플레이어가 용의 앞 15칸(돌진 거리)에 서 있음 → 용이 플레이어 위에서 멈춘 뒤 밀려남.
      //   (여기서는 제단의 무적 버프를 켜 둡니다: 맞으면 시간·기록·퍼크의 "피격"이 달라져 뒤의 확인에 영향을 줍니다. 돌진이 한 번 맞히는 것은 아래의 돌진 확인과 tools/capture-bodyblock.mjs가 봅니다)
      reset(0, -8, 0, 7);
      game.buffs.invuln = 5;
      boss.state = "chase"; boss.thinkLeft = 999; boss.lastPattern = null;
      const seq = game.hitLossSeq;
      forceBossPattern("charge");
      const lunge = run(CONFIG.boss.patterns.charge.windup + CONFIG.boss.patterns.charge.time + 0.02, null, function () { return boss.state === "lunge"; });
      out.charge = { hits: game.hitLossSeq - seq, lungeMin: lunge.minDist, pushedDuringLunge: lunge.maxPush, endOfLunge: r3(dist()) };
      const after = run(0.6);
      out.charge.after = after;
      game.buffs.invuln = 0;
      // 용이 다가옴(걷는 속도로 6칸): 플레이어가 밀려남
      reset(0, -6, 0, 1);
      out.shove = run(2.2, function (dt) { if (boss.group.position.z < 0) boss.group.position.z = Math.min(0, boss.group.position.z + boss.type.speed * dt); });
      // 벽에 낌(용이 0.4칸 비켜서 벽 앞의 플레이어에게 다가옴): 옆으로 빠짐 / 구석: 겹친 채 가만히
      const hh = room.halfH, hw = room.halfW;
      const walkTo = function (tx, tz) { return function (dt) {
        const dx = tx - boss.group.position.x, dz = tz - boss.group.position.z, left = Math.hypot(dx, dz);
        if (left > 1e-6) { const step = Math.min(left, boss.type.speed * dt); boss.group.position.x += dx / left * step; boss.group.position.z += dz / left * step; }
      }; };
      reset(0.4, hh - 8, 0, hh - 0.5);
      out.wall = run(3.5, walkTo(0.4, hh - 2.1));
      out.wall.wallZ = r3(hh - player.position.z);
      reset(hw - 7, hh - 7, hw - 0.5, hh - 0.5);
      out.corner = run(3.5, walkTo(hw - 2.1, hh - 2.1));
      // 끔: 그전처럼 걸어서 통과
      cfg.enabled = false;
      reset(0, 0, -7, 0); hold(["KeyD"]);
      out.off = run(1.6);
      cfg.enabled = true;
      // 되돌립니다
      hold([]);
      game.roll = 0; game.rollInvuln = 0; game.invuln = 0; game.rollCharges = 3; game.rollCd = 0; game.time = keepTime;
      boss.group.position.copy(keepBoss);
      boss.state = "chase"; boss.thinkLeft = 999; boss.lastPattern = null; boss.gap = false; boss.attack = null; boss.ejecting = false; boss.hp = boss.maxHp;
      player.position.copy(keepPlayer);
      game.paused = keepPaused;
      return out;
    });
    check("용의 몸 막기: 설정(켜짐, 밀어내는 빠르기 초당 20칸). 걸어서는 용의 가운데에서 2.6칸(몸 2.1 + 플레이어 0.5)에서 멈추고, 비스듬히 걸으면 둘레를 따라 미끄러져 지나감(떨림 없음)",
      block.config === "true,20" && Math.abs(block.min - 2.6) < 1e-9 && block.walk.minDist === 2.6 && block.walk.endDist === 2.6 && block.slide.minDist === 2.6 && block.slide.endX > 5 && block.slide.flips === 0,
      { config: block.config, walk: block.walk, slide: block.slide });
    check("용의 몸 막기: 구르는 동안에는 막지 않고(몸 안으로 들어감), 끝났을 때 몸 안이면 순간 이동 없이 초당 20칸으로 밀려나 2.6칸 밖으로(한 프레임에 0.333칸까지). 가운데에 못 미쳤으면 온 쪽으로 나옴",
      block.rollDuring.minDist < 2.1 && block.rollAfter.endDist === 2.6 && block.rollAfter.maxPush <= block.limit + 1e-6 && block.rollAfter.maxPush > 0.3 && block.rollAfter.flips === 0 && block.rollAfter.endX < 0,
      { during: block.rollDuring, after: block.rollAfter, limit: block.limit });
    check("용의 몸 막기: 용이 돌진하는 동안에는 막지 않음(용이 플레이어의 자리를 지나가고 플레이어는 밀리지 않음). 돌진이 끝났을 때 몸 안이면 초당 20칸으로 밀려남",
      block.charge.hits === 0 && block.charge.lungeMin < 2.1 && block.charge.pushedDuringLunge === 0 && block.charge.endOfLunge < 2.6 && block.charge.after.endDist === 2.6 && block.charge.after.maxPush <= block.limit + 1e-6 && block.charge.after.flips === 0,
      block.charge);
    check("용의 몸 막기: 용이 다가오면 플레이어가 밀려남(2.6칸 유지). 용과 벽 사이에 끼면 벽을 따라 옆으로 빠지고(한 프레임에 0.333칸까지, 떨림 없음), 구석이면 겹친 채 가만히. 끄면 그전처럼 걸어서 통과",
      block.shove.minDist === 2.6 && block.shove.endDist === 2.6 && block.shove.flips === 0 &&
      block.wall.endDist === 2.6 && block.wall.maxPush <= block.limit + 1e-6 && block.wall.flips === 0 && Math.abs(block.wall.wallZ - 0.5) < 1e-6 &&
      block.corner.endDist < 2.6 && block.corner.maxPush === 0 && block.off.minDist < 1,
      { shove: block.shove, wall: block.wall, corner: block.corner, off: block.off });

    // 한 프레임도 놓치지 않고 용의 상태가 바뀌는 순간을 적습니다(백스텝은 0.25초뿐이라 50ms 간격의 확인으로는 놓칠 수 있어서). hold면 플레이어를 그 자리에 붙잡아 둡니다.
    //   until: 이 상태에 들어가면(첫 기록 뒤) 멈춤 / pauseAt: 이 조건(e를 받는 식의 글)이 맞는 순간 게임을 멈추고 끝냄(그 순간을 찍으려고)
    const traceBoss = function (ms, opts) {
      return page.evaluate(async function (args) {
        const { enemies, game } = await import("/src/state.js");
        const { player } = await import("/src/player.js");
        const e = enemies.find(function (x) { return x.kind === "boss"; });
        const x0 = player.position.x, z0 = player.position.z;
        const pauseAt = args.pauseAt ? new Function("e", "return " + args.pauseAt) : null;
        const out = [];
        let last = null;
        const t0 = performance.now();
        let prev = t0;
        if (window.__traceClock === undefined) window.__traceClock = 0;
        const note = function () {
          const m = e.bossMarks;
          return { state: e.state, attack: e.attack, x: e.group.position.x, z: e.group.position.z, yaw: e.group.rotation.y, hits: game.hitLossSeq, tailDir: e.tailDir, tailAngle: e.tailAngle,
            t: window.__traceClock, marks: m.claw.visible || m.breath.visible || m.sweep.visible || m.charge.visible || m.tail.visible };
        };
        await new Promise(function (resolve) {
          const tick = function () {
            const now = performance.now();
            if (!game.paused) window.__traceClock += (now - prev) / 1000;
            prev = now;
            if (args.hold) player.position.set(x0, 0, z0);
            const key = e.state + "/" + e.attack;
            if (key !== last) { out.push(note()); last = key; }
            if (pauseAt && pauseAt(e)) { game.paused = true; out.push(note()); resolve(); return; }
            if (performance.now() - t0 >= args.ms || (args.until && out.length > 1 && e.state === args.until)) { out.push(note()); resolve(); return; }
            requestAnimationFrame(tick);
          };
          tick();
        });
        return out;
      }, { ms: ms, hold: !!(opts && opts.hold), until: opts && opts.until, pauseAt: opts && opts.pauseAt });
    };
    // 같은 상태가 이어서 적힌 것(멈춘 순간의 기록, 다음 기록의 첫 줄)은 하나로
    const dedupe = function (tr) { return tr.filter(function (x, i) { return i === 0 || x.state !== tr[i - 1].state || x.attack !== tr[i - 1].attack; }); };
    const states = function (tr) { return dedupe(tr).map(function (x) { return x.state; }); };
    // 용의 방향을 정합니다(0 = 아래(플레이어가 서는 쪽)를 봄, π = 위(벽 쪽)를 봄 = 플레이어가 바로 뒤)
    const faceBoss = function (yaw) { return page.evaluate(async function (yaw) { const { enemies } = await import("/src/state.js"); enemies.find(function (x) { return x.kind === "boss"; }).group.rotation.y = yaw; }, yaw); };
    // 용을 패턴을 고르기 직전으로(바로 앞 패턴 last). 다음 프레임에 게임의 choosePattern이 고릅니다
    const letChoose = function (last) {
      return page.evaluate(async function (last) { const { enemies } = await import("/src/state.js"); const e = enemies.find(function (x) { return x.kind === "boss"; }); e.lastPattern = last; e.thinkLeft = 0; }, last);
    };

    let b = await bossInfo();
    check("용: 보스 체력 막대에 50% 표시, 이름 '용'", b.half && b.name === "용" && b.phase === 1 && b.bossPhase === 1, { name: b.name, phase: b.phase });
    // 용의 몸빛(디렉터, 2026-11-29): 몸은 적의 몸 색, 눈과 등줄기는 늘 켜진 자홍이 아니라 침식 균열(평소 꺼짐, 예고할 때 보라)
    const dragonLook = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { enemies } = await import("/src/state.js");
      const { poseSignal } = await import("/src/enemy.js");
      const { rimOf } = await import("/src/rim.js");
      const e = enemies.find(function (x) { return x.kind === "boss"; });
      const read = function () {
        return {
          body: e.bodyMats.map(function (m) { return m.color.getHexString(); }).filter(function (c, i, l) { return l.indexOf(c) === i; }).join(),
          bodyGlow: Math.max.apply(null, e.bodyMats.map(function (m) { return m.emissiveIntensity; })),
          eyes: Math.max.apply(null, e.glowMats.map(function (m) { return m.emissiveIntensity; })),
          eyeColor: e.glowMats[0].emissive.getHexString(),
          rim: rimOf(e.mat).color.toString(16),
        };
      };
      const keep = { signal: e.signal, level: e.signalLevel };
      const out = { parts: e.glowMats.length, magenta: CONFIG.colors.roomType.boss.toString(16), light: CONFIG.colors.decorGlow.toString(16) };
      poseSignal(e, "none", 0); out.idle = read();
      poseSignal(e, "windup", 0.9); out.windup = read();
      poseSignal(e, "roar", 1); out.roar = read();
      poseSignal(e, keep.signal, keep.level);
      return out;
    });
    check("용의 몸빛: 몸은 4a4458, 눈과 등줄기(균열 5개)는 평소에 꺼져 있고(늘 켜진 자홍 없음) 예고할 때 보라로 켜지며 림도 보라. 포효에는 균열만 켜지고 림은 조명색",
      dragonLook.idle.body === "4a4458" && dragonLook.parts === 5 && dragonLook.idle.eyes === 0 && dragonLook.idle.bodyGlow === 0 && dragonLook.idle.rim === dragonLook.light &&
      dragonLook.windup.eyes === 0.9 && dragonLook.windup.eyeColor === "9b5cff" && dragonLook.windup.bodyGlow === 0 && dragonLook.windup.rim === "9b5cff" &&
      dragonLook.roar.eyes === 1 && dragonLook.roar.rim === dragonLook.light, dragonLook);

    // 할퀴기: 가까이(3.5칸) → 부채꼴 예고 → 2연타. 그 자리에 서 있으면 두 번 다 맞음 → 빈틈과 흰 테두리. 백스텝은 하지 않음
    await bossSetup(3.5);
    let hits0 = (await bossInfo()).hits;
    await force("claw");
    b = await waitBoss(function (x) { return x.state === "windup" && x.marks.claw; }, 600);
    await pause(true);
    await shoot("boss_claw");
    await pause(false);
    const clawWarn = b;
    // 맞은 뒤 무적이 두 번째 예고보다 짧으면 두 번 다 맞고, 길면(앞에서 유물 "두꺼운 가죽"을 샀을 때) 한 번
    const clawExpect = await page.evaluate(async function () {
      const { getInvulnTime } = await import("/src/progress.js");
      const { CONFIG } = await import("/src/config.js");
      return getInvulnTime() < CONFIG.boss.patterns.claw.comboWindup ? 2 : 1;
    });
    let tr = await traceBoss(2500, { hold: true, until: "recover" });
    b = await bossInfo();
    check("할퀴기: 앞쪽 짧은 부채꼴 예고 → 2연타(그 자리에 서 있으면 두 번 다 맞음. 두 번째 예고 0.55초 > 맞은 뒤 무적 0.5초) → 빈틈과 흰 네모 테두리", clawWarn.marks.claw && b.hits - hits0 === clawExpect && b.state === "recover" && b.gap && b.gapMark, { warn: clawWarn.marks, hits: b.hits - hits0, expect: clawExpect, state: b.state, gap: b.gapMark });
    check("할퀴기 앞에는 백스텝이 없음", states(tr).indexOf("backstep") === -1, states(tr));
    // 할퀴기 도중에는 용이 돌아서지 않음(디렉터, 2026-11-28): 첫 타를 맞은 뒤 용의 뒤로 빠지면 두 번째는 같은 방향이라 맞지 않습니다.
    //   닿는 거리는 7.5칸(각도 144도는 그대로. 1.5배 전에는 5칸): 5칸보다 먼 곳에서도 맞습니다
    await bossSetup(7.3);
    await force("claw");
    const clawTurn = await page.evaluate(async function () {
      const { enemies, game } = await import("/src/state.js");
      const { player } = await import("/src/player.js");
      const e = enemies.find(function (x) { return x.kind === "boss"; });
      const yaw0 = e.group.rotation.y, hits = game.hitLossSeq;
      const x0 = player.position.x, z0 = player.position.z;
      let turned = 0, moved = false, firstHits = null;
      const t0 = performance.now();
      await new Promise(function (resolve) {
        const tick = function () {
          turned = Math.max(turned, Math.abs(e.group.rotation.y - yaw0));
          if (!moved && e.hitsLeft === 1) { moved = true; firstHits = game.hitLossSeq - hits; }   // 첫 타가 끝난 순간
          // 첫 타까지는 그 자리(7.3칸에 놓고 용이 조금 다가온 자리), 그 뒤로는 용의 바로 뒤 3.5칸
          if (moved) player.position.set(e.group.position.x - Math.sin(yaw0) * 3.5, 0, e.group.position.z - Math.cos(yaw0) * 3.5);
          else player.position.set(x0, 0, z0);
          if (e.state === "recover" || performance.now() - t0 > 3000) resolve(); else requestAnimationFrame(tick);
        };
        tick();
      });
      return { turned: turned, first: firstHits, total: game.hitLossSeq - hits, state: e.state };
    });
    check("할퀴기: 5칸보다 먼 곳에서도 맞고(닿는 거리 7.5칸), 두 번째 앞에 용이 돌아서지 않아 뒤로 빠지면 두 번째는 맞지 않음", clawTurn.first === 1 && clawTurn.total === 1 && clawTurn.turned < 0.001 && clawTurn.state === "recover", clawTurn);

    // 브레스(중간 거리 9칸): 백스텝 없이 부채꼴 예고 → 불길(밝은 보라). 불길 안에 있으면 맞음
    await bossSetup(9);
    hits0 = (await bossInfo()).hits;
    await force("breath");
    b = await waitBoss(function (x) { return x.state === "windup" && x.marks.breath; }, 600);
    await pause(true);
    await shoot("boss_breath_warn");
    await pause(false);
    const breathWarn = b;
    b = await waitBoss(function (x) { return x.state === "breath"; }, 1500);
    await pause(true);
    await shoot("boss_breath_fire");
    await pause(false);
    const breathFire = b;
    await holdPlayer(700);
    b = await waitBoss(function (x) { return x.state === "recover"; }, 2000);
    check("브레스(중간 거리): 백스텝 없이 앞쪽 부채꼴을 보라로 예고 → 불길(밝은 보라) 안에 있으면 맞음 → 빈틈", breathWarn.marks.breath && !breathWarn.sweeping && breathFire.marks.flame && b.hits > hits0 && b.gap,
      { warn: breathWarn.marks.breath, flame: breathFire.marks.flame, hits: b.hits - hits0 });
    // 브레스의 방향은 예고를 시작할 때 고정: 예고 중에 옆으로 비키면 맞지 않음
    await bossSetup(9);
    hits0 = (await bossInfo()).hits;
    await force("breath");
    await page.evaluate(async function () {
      const { player } = await import("/src/player.js");
      const { room } = await import("/src/state.js");
      player.position.set(7, 0, -room.halfH + 8);   // 용의 옆 7칸(부채꼴 밖)
    });
    await holdPlayer(2000);
    b = await bossInfo();
    check("브레스: 예고를 시작할 때 방향이 고정되어, 옆으로 비키면 맞지 않음", b.hits === hits0, { hits: b.hits - hits0 });

    // 백스텝 → 브레스(가까이 3.5칸): 플레이어 반대쪽으로 4.5칸(backstep.dist)을 0.25초에 물러난 뒤(그동안 예고 없음, 판정 없음) 물러난 자리에서 예고
    await bossSetup(3.5);
    hits0 = (await bossInfo()).hits;
    const z0 = (await bossInfo()).z;
    await force("breath");
    tr = await traceBoss(800, { hold: true, pauseAt: "e.state === 'backstep' && e.timer < 0.13" });
    await shoot("boss_backstep");
    await pause(false);
    tr = tr.concat(await traceBoss(1200, { hold: true, pauseAt: "e.state === 'windup' && e.timer < 0.4" }));
    await shoot("boss_backstep_warn");
    await pause(false);
    tr = dedupe(tr);
    const backIn = tr.find(function (x) { return x.state === "backstep"; });
    const backOut = tr.find(function (x) { return x.state === "windup"; });
    const backHit = backOut ? backOut.hits - hits0 : -1;
    check("가까울 때 브레스: 백스텝(4.5칸, 0.25초, 플레이어 쪽을 봄) → 예고(백스텝이 끝난 뒤) → 불길", backIn && backOut && backIn.attack === "breath" && !backIn.marks && backOut.marks &&
      Math.abs((z0 - backOut.z) - 4.5) < 0.35 && backOut.t - backIn.t > 0.2 && backOut.t - backIn.t < 0.4 && backHit === 0,
      { states: states(tr), moved: backOut && z0 - backOut.z, time: backOut && backIn && backOut.t - backIn.t, hits: backHit, marksDuringBack: backIn && backIn.marks });
    await waitBoss(function (x) { return x.state === "recover"; }, 2500);
    // 백스텝 중에는 판정이 없음(겹쳐 있어도 맞지 않음), 무적이 아님(때릴 수 있음)
    await bossSetup(3.5);
    hits0 = (await bossInfo()).hits;
    await force("breath");
    const backTouch = await page.evaluate(async function () {
      const { enemies, game } = await import("/src/state.js");
      const { player } = await import("/src/player.js");
      const { damageEnemy } = await import("/src/combat.js");
      const e = enemies.find(function (x) { return x.kind === "boss"; });
      const hp = e.hp;
      damageEnemy(e, 100, false);
      const hits = game.hitLossSeq;
      // 백스텝이 끝날 때까지 플레이어를 용의 몸에 붙여 둡니다
      await new Promise(function (resolve) { const tick = function () { if (e.state !== "backstep") { resolve(); return; } player.position.set(e.group.position.x, 0, e.group.position.z + e.radius * 0.5); requestAnimationFrame(tick); }; tick(); });
      return { state: e.state, damage: hp - e.hp, hits: game.hitLossSeq - hits };
    });
    check("백스텝 중에는 판정 없음(몸에 붙어 있어도 맞지 않음), 무적이 아님(맞으면 체력이 깎임)", backTouch.damage > 0 && backTouch.hits === 0, backTouch);
    await bossSetup(9);
    await waitBoss(function (x) { return x.state === "chase"; }, 200);
    // 벽을 등졌을 때: 뒤에 1.2칸뿐이면(minDist 1.5칸보다 짧음) 백스텝 없이 바로 예고 / 2칸이면 2칸만 물러남(벽을 뚫지 않음. 백스텝은 4.5칸)
    const wallBack = async function (room) {
      await page.evaluate(async function (room) {
        const { enemies, game } = await import("/src/state.js");
        const { player } = await import("/src/player.js");
        const st = await import("/src/state.js");
        const e = enemies.find(function (x) { return x.kind === "boss"; });
        const top = -st.room.halfH + e.radius + room;
        e.group.position.set(0, 0, top);
        e.knock.set(0, 0, 0);
        e.state = "chase"; e.gap = false; e.thinkLeft = 999; e.lastPattern = null;
        player.position.set(0, 0, top + 3.5);
        game.invuln = 0;
      }, room);
      await page.waitForTimeout(60);
      const zStart = (await bossInfo()).z;
      await force("breath");
      const t = await traceBoss(700, { hold: true, until: "windup" });
      await waitBoss(function (x) { return x.state === "recover"; }, 2500);
      const w = t.find(function (x) { return x.state === "windup"; });
      return { states: states(t), moved: w ? zStart - w.z : null };
    };
    const wall05 = await wallBack(1.2);
    const wall2 = await wallBack(2);
    check("벽을 등졌을 때: 뒤가 1.5칸보다 짧으면(1.2칸) 백스텝 없이 바로 예고, 2칸이면 벽까지(2칸)만 물러남", wall05.states.indexOf("backstep") === -1 && Math.abs(wall05.moved) < 0.05 &&
      wall2.states.indexOf("backstep") !== -1 && Math.abs(wall2.moved - 2) < 0.15, { wall05: wall05, wall2: wall2 });

    // 돌진(1페이즈): 13.5칸보다 멀 때. 1번. 앞에 백스텝 없음
    await bossSetup(15);
    await force("charge");
    b = await waitBoss(function (x) { return x.state === "windup" && x.marks.charge; }, 600);
    const chargeWarn = b;
    tr = dedupe(await traceBoss(2500, { until: "recover" }));
    let dashes = states(tr).filter(function (s) { return s === "lunge"; }).length;
    check("돌진(1페이즈): 예고 띠 → 1번 돌진 → 빈틈(백스텝 없음)", chargeWarn.marks.charge && dashes === 1 && tr[tr.length - 1].state === "recover" && states(tr).indexOf("backstep") === -1, { warn: chargeWarn.marks.charge, states: states(tr) });

    // 꼬리 휩쓸기: 플레이어가 용의 바로 뒤 4.5칸 → 용이 돌지 않고 꼬리 휩쓸기를 고름 → 뒤쪽 220도 예고(0.5초) → 꼬리가 쓸고 지나감(0.35초. 맞음) → 빈틈 0.9초
    //   먼저 화면을 찍는 판(예고와 휩쓸기에서 멈춤), 그다음 멈추지 않고 시간과 맞은 횟수를 재는 판
    await bossSetup(4.5);
    await faceBoss(Math.PI);
    await letChoose(null);
    await traceBoss(600, { hold: true, pauseAt: "e.state === 'windup' && e.attack === 'tail' && e.timer < 0.15" });
    await shoot("boss_tail_warn");
    const tailWarn = await bossInfo();
    await pause(false);
    await traceBoss(600, { hold: true, pauseAt: "e.state === 'tail' && e.timer < 0.2" });
    await shoot("boss_tail_sweep");
    const tailSweep = await bossInfo();
    await pause(false);
    await waitBoss(function (x) { return x.state === "recover"; }, 1500);
    await bossSetup(4.5);
    await faceBoss(Math.PI);
    hits0 = (await bossInfo()).hits;
    await letChoose(null);
    tr = dedupe(await traceBoss(3000, { hold: true, until: "chase" }));
    const tailWin = tr.find(function (x) { return x.state === "windup" && x.attack === "tail"; });
    const tailRun = tr.find(function (x) { return x.state === "tail"; });
    const tailRec = tr.find(function (x) { return x.state === "recover"; });
    const tailEnd = tr[tr.length - 1];
    check("꼬리 휩쓸기: 뒤 4.5칸이면 고름(용은 돌지 않음) → 뒤쪽 220도를 보라로 예고 0.5초 → 꼬리가 쓸고 지나감(밝은 보라) 0.35초 → 맞음 → 빈틈 0.9초와 흰 테두리(백스텝 없음)",
      tailWin && tailRun && tailRec && tailWarn.marks.tail && tailWarn.gap === false && tailSweep.marks.tailHot && Math.abs(tailWin.yaw - Math.PI) < 0.01 && Math.abs(tailRun.t - tailWin.t - 0.5) < 0.1 &&
      Math.abs(tailRec.t - tailRun.t - 0.35) < 0.1 && tailEnd.state === "chase" && Math.abs(tailEnd.t - tailRec.t - 0.9) < 0.1 && tailEnd.hits - hits0 === 1 && tailSweep.gapMark === false && states(tr).indexOf("backstep") === -1,
      { states: states(tr), windup: tailRun && tailWin && tailRun.t - tailWin.t, sweep: tailRec && tailRun && tailRec.t - tailRun.t, recover: tailRec && tailEnd.t - tailRec.t, hits: tailEnd.hits - hits0, yaw: tailWin && tailWin.yaw, warn: tailWarn.marks.tail, hot: tailSweep.marks.tailHot });
    // 옆(정면에서 108도) 4.5칸이어도 꼬리 / 정면 쪽 4.5칸이면 꼬리를 쓰지 않음 / 뒤 7.5칸(꼬리 거리 6칸 밖)이면 돌아서서 브레스. 정면 4.5칸에서 꼬리를 쓰면(개발자 모드) 맞지 않음
    const choice = await page.evaluate(async function () {
      const { enemies, room } = await import("/src/state.js");
      const { player } = await import("/src/player.js");
      const { updateBoss } = await import("/src/boss.js");
      const e = enemies.find(function (x) { return x.kind === "boss"; });
      const out = {};
      const one = function (d, yaw, last) {
        e.group.position.set(0, 0, -room.halfH + 8);
        player.position.set(0, 0, -room.halfH + 8 + d);
        e.group.rotation.y = yaw;
        e.state = "chase"; e.thinkLeft = 0; e.lastPattern = last;
        updateBoss(0.0001);
        const got = e.state === "windup" || e.state === "backstep" ? e.attack : e.state === "turn" ? "(돌아섬)" : "(걸음)";
        e.state = "chase"; e.thinkLeft = 999;
        return got;
      };
      // 용의 방향 yaw: 0 = 플레이어 쪽(정면), π = 플레이어가 바로 뒤, 0.6π = 플레이어가 옆(정면에서 108도)
      for (const d of [3, 4.5, 9, 15]) for (const last of [null, "claw", "breath", "charge", "tail"]) out[d + "/front/" + last] = one(d, 0, last);
      for (const last of [null, "claw", "tail"]) out["4.5/back/" + last] = one(4.5, Math.PI, last);
      out["4.5/side/null"] = one(4.5, Math.PI * 0.6, null);
      out["4.5/side80/null"] = one(4.5, Math.PI * 0.44, null);
      out["7.5/back/null"] = one(7.5, Math.PI, null);
      // 가까이 + 정면의 할퀴기 : 브레스(50 : 50)
      const mix = { claw: 0, breath: 0 };
      for (let i = 0; i < 40; i++) { const got = one(3, 0, null); mix[got] = (mix[got] || 0) + 1; }
      out.mix = mix;
      return out;
    });
    check("패턴 고르기: 가까이+정면 할퀴기·브레스(바로 앞 것은 빼고), 가까이(6칸)+뒤·옆 꼬리, 중간 브레스(바로 앞이 브레스면 돌진), 멀리 돌진, 같은 패턴은 연달아 쓰지 않음",
      choice["3/front/claw"] === "breath" && choice["3/front/breath"] === "claw" && choice["3/front/charge"] !== undefined && choice["4.5/back/null"] === "tail" && choice["4.5/back/claw"] === "tail" &&
      choice["4.5/side/null"] === "tail" && choice["4.5/side80/null"] !== "tail" && choice["7.5/back/null"] === "breath" && choice["9/front/null"] === "breath" && choice["9/front/breath"] === "charge" &&
      choice["9/front/charge"] === "breath" && choice["15/front/null"] === "charge" && choice["15/front/charge"] === "(걸음)" && choice["15/front/breath"] === "charge" &&
      choice["4.5/back/tail"] === "(돌아섬)" && choice.mix.claw > 8 && choice.mix.breath > 8 && choice.mix.claw + choice.mix.breath === 40, choice);
    // 꼬리 휩쓸기 뒤에도 플레이어가 뒤에 있으면: 0.3초 돌아선 뒤 할퀴기나 브레스(가까우니 브레스면 백스텝부터)
    await bossSetup(4.5);
    await faceBoss(Math.PI);
    await letChoose("tail");
    tr = dedupe(await traceBoss(1200, { hold: true, pauseAt: "e.state === 'windup' || e.state === 'backstep'" }));
    await pause(false);
    const turnIn = tr.find(function (x) { return x.state === "turn"; });
    const turnOut = tr[tr.length - 1];
    check("꼬리 휩쓸기 뒤에도 뒤에 있으면 0.3초 돌아선 뒤 할퀴기나 브레스", turnIn && (turnOut.attack === "claw" || turnOut.attack === "breath") && Math.abs(turnOut.t - turnIn.t - 0.3) < 0.1 && Math.abs(Math.cos(turnOut.yaw)) > 0.95 && Math.cos(turnOut.yaw) > 0,
      { states: states(tr), turn: turnIn && turnOut.t - turnIn.t, then: turnOut.attack, yaw: turnOut.yaw });
    await waitBoss(function (x) { return x.state === "recover"; }, 3000);
    // 정면 쪽에서는 꼬리에 맞지 않음(꼬리는 뒤쪽 220도만 쓺)
    await bossSetup(4.5);
    await faceBoss(0);
    hits0 = (await bossInfo()).hits;
    await force("tail");
    await traceBoss(1500, { hold: true, until: "recover" });
    b = await bossInfo();
    check("꼬리 휩쓸기는 정면 쪽(140도)에는 닿지 않음", b.hits === hits0, { hits: b.hits - hits0 });

    // 페이즈 전환: 체력 50% → 포효(무적 1.5초, 화면 흔들림, 자홍 빛 점등). 그동안 시계는 흐름
    await bossSetup(9);
    await page.evaluate(async function () { const { setBossHalf } = await import("/src/boss.js"); setBossHalf(); });
    b = await waitBoss(function (x) { return x.state === "roar"; }, 500);
    const roarStart = b;
    await page.waitForTimeout(120);
    await pause(true);
    await shoot("boss_roar");
    await pause(false);
    const roarHit = await page.evaluate(async function () {
      const { enemies } = await import("/src/state.js");
      const { damageEnemy } = await import("/src/combat.js");
      const e = enemies.find(function (x) { return x.kind === "boss"; });
      const hp = e.hp;
      damageEnemy(e, 500, false);
      return hp - e.hp;
    });
    b = await waitBoss(function (x) { return x.state !== "roar"; }, 2500);
    check("페이즈 전환: 체력 50%에서 포효(무적이라 맞지 않음, 화면 흔들림), 이름 '용 · 2페이즈'", roarStart.state === "roar" && roarStart.invulnerable && roarStart.shake > 0.3 && roarHit === 0 &&
      b.phase === 2 && !b.invulnerable && b.name === "용 · 2페이즈" && b.bossPhase === 2, { roar: roarStart.state, shake: roarStart.shake, damage: roarHit, phase: b.phase, name: b.name });
    check("포효하는 동안 시계는 흐름", roarStart.time - b.time > 1.2, { flowed: roarStart.time - b.time });

    // 2페이즈 브레스: 휘쓸기(좁은 부채꼴이 돎). 예고 = 휘쓸 범위 + 방향 화살표
    await bossSetup(9);
    await force("breath");
    b = await waitBoss(function (x) { return x.state === "windup" && x.marks.sweep; }, 600);
    await pause(true);
    await shoot("boss_sweep_warn");
    await pause(false);
    const sweepWarn = b;
    b = await waitBoss(function (x) { return x.state === "breath"; }, 1500);
    const yawA = b.yaw;
    // 불길이 0.45라디안 넘게 돌 때까지 기다립니다(정해진 시간만 기다리면, 화면 없는 크롬의 프레임이 느린 날에는 게임 시간이 덜 흘러 덜 돌아 있습니다)
    await waitBoss(function (x) { return x.state !== "breath" || Math.abs(x.yaw - yawA) > 0.45; }, 4000);
    await pause(true);
    const sweepFire = await bossInfo();
    await shoot("boss_sweep_fire");
    await pause(false);
    check("2페이즈 브레스: 휘쓸기(예고에 휘쓸 범위와 방향 화살표, 불길이 좌우로 돎)", sweepWarn.sweeping && sweepWarn.marks.sweep && sweepWarn.marks.arrow && sweepFire.marks.flameNarrow && Math.abs(sweepFire.yaw - yawA) > 0.4,
      { warn: sweepWarn.marks, turned: Math.abs(sweepFire.yaw - yawA) });
    await waitBoss(function (x) { return x.state === "recover"; }, 2500);
    // 2페이즈 휘쓸기에도 가까우면 백스텝
    await bossSetup(3.5);
    const zs = (await bossInfo()).z;
    await force("breath");
    tr = await traceBoss(1000, { hold: true, pauseAt: "e.state === 'windup' && e.timer < 0.5" });
    await shoot("boss_sweep_backstep");
    b = await bossInfo();
    await pause(false);
    check("2페이즈 휘쓸기 브레스도 가까우면 백스텝 → 휘쓸기 예고", states(tr).indexOf("backstep") !== -1 && b.marks.sweep && b.sweeping && Math.abs(zs - b.z - 4.5) < 0.35, { states: states(tr), moved: zs - b.z });
    await waitBoss(function (x) { return x.state === "recover"; }, 3000);

    // 2페이즈 돌진: 한 번만(연속 없음)
    await bossSetup(15);
    await force("charge");
    tr = await traceBoss(1200, { pauseAt: "e.state === 'lunge' && e.timer < 0.35" });
    await page.waitForTimeout(30);
    await shoot("boss_charge_p2");
    await pause(false);
    tr = dedupe(tr.concat(await traceBoss(2500, { until: "recover" })));
    dashes = states(tr).filter(function (s) { return s === "lunge"; }).length;
    check("2페이즈 돌진: 한 번만(연속 없음) → 빈틈", dashes === 1 && tr[tr.length - 1].state === "recover" && states(tr).indexOf("windup") === states(tr).lastIndexOf("windup"), { states: states(tr) });

    // 2페이즈 꼬리 휩쓸기: 왕복 2번(첫 번째 뒤 0.3초 예고 → 반대 방향). 빈틈은 두 번째 뒤에
    await bossSetup(4.5);
    await faceBoss(Math.PI);
    hits0 = (await bossInfo()).hits;
    await letChoose(null);
    tr = await traceBoss(2000, { hold: true, pauseAt: "e.state === 'windup' && e.attack === 'tail' && e.tailLeft === 1 && e.timer < 0.12" });
    await shoot("boss_tail2_return");
    await pause(false);
    tr = dedupe(tr.concat(await traceBoss(1500, { hold: true, until: "recover" })));
    const sweeps = tr.filter(function (x) { return x.state === "tail"; });
    const between = tr.filter(function (x) { return x.state === "windup" && x.attack === "tail"; });
    const backWin = between.length >= 2 && sweeps.length >= 2 ? sweeps[1].t - between[1].t : null;
    check("2페이즈 꼬리 휩쓸기: 왕복 2번(두 번째는 반대 방향, 사이에 0.3초 예고) → 그 뒤에 빈틈", sweeps.length === 2 && sweeps[0].tailDir === -sweeps[1].tailDir && backWin !== null && Math.abs(backWin - 0.3) < 0.1 &&
      tr[tr.length - 1].state === "recover" && states(tr).filter(function (s) { return s === "recover"; }).length === 1,
      { states: states(tr), dirs: sweeps.map(function (x) { return x.tailDir; }), returnWindup: backWin, hits: tr[tr.length - 1].hits - hits0 });

    // 2페이즈 바닥 칸 침식: 몇 초마다 10칸(디렉터, 2026-11-28. 그전 4 ~ 6칸), 용이 선 칸과 입구 칸은 고르지 않음, 바닥의 40%에서 멈춤, 남아 쌓임
    await bossSetup(3.5);   // 3.5칸이면 용이 걷지 않습니다(할퀴기 거리 안). 고른 칸과 용의 자리를 같은 순간에 견주려고
    await page.evaluate(async function () {
      const { enemies } = await import("/src/state.js");
      const { clearErosion } = await import("/src/erosion.js");
      clearErosion();   // 앞의 확인 동안 쌓인 칸을 비우고 한 번만 봅니다
      const e = enemies.find(function (x) { return x.kind === "boss"; });
      e.erodeClock = 0.05;   // 곧바로 한 번
    });
    await page.waitForTimeout(400);
    const firstCast = await page.evaluate(async function () {
      const { erosionCells } = await import("/src/erosion.js");
      const { enemies, room } = await import("/src/state.js");
      const e = enemies.find(function (x) { return x.kind === "boss"; });
      const mine = erosionCells().filter(function (c) { return c.owner === "boss"; });
      const t = 2;
      const underBoss = mine.filter(function (c) { const dx = Math.max(Math.abs(e.group.position.x - c.x) - 1, 0), dz = Math.max(Math.abs(e.group.position.z - c.z) - 1, 0); return dx * dx + dz * dz < e.radius * e.radius; }).length;
      const entrance = mine.filter(function (c) { return c.z > room.halfH - t && Math.abs(c.x) <= 3; }).length;
      return { n: mine.length, underBoss: underBoss, entrance: entrance };
    });
    check("2페이즈 침식: 한 번에 10칸 예고 → 침식, 용이 선 칸과 입구 칸은 고르지 않음", firstCast.n === 10 && firstCast.underBoss === 0 && firstCast.entrance === 0, firstCast);
    const filled = await page.evaluate(async function () {
      const { fillBossErosion } = await import("/src/boss.js");
      const { erosionCells, cellTotal } = await import("/src/erosion.js");
      fillBossErosion();
      const mine = erosionCells().filter(function (c) { return c.owner === "boss"; });
      return { n: mine.length, total: cellTotal(), ratio: mine.length / cellTotal() };
    });
    await page.evaluate(async function () {
      const { enemies } = await import("/src/state.js");
      const e = enemies.find(function (x) { return x.kind === "boss"; });
      e.erodeClock = 0.05;
    });
    await page.waitForTimeout(1500);
    const capped = await page.evaluate(async function () {
      const { erosionCells, cellTotal } = await import("/src/erosion.js");
      const mine = erosionCells().filter(function (c) { return c.owner === "boss"; });
      return { n: mine.length, eroded: mine.filter(function (c) { return c.state === "eroded"; }).length, ratio: mine.length / cellTotal() };
    });
    check("침식 칸은 쌓이고 바닥의 40%에서 멈춤(그 뒤로는 새로 침식하지 않음)", filled.ratio <= 0.4 && filled.ratio > 0.37 && capped.n === filled.n && capped.eroded === capped.n, { filled: filled, after: capped });
    // 침식 칸 위에 서면 보스전의 침식 손실이 쌓임(결과 화면과 기록)
    await page.evaluate(async function () {
      const { erosionCells } = await import("/src/erosion.js");
      const { player } = await import("/src/player.js");
      const cell = erosionCells().find(function (c) { return c.owner === "boss" && c.state === "eroded"; });
      player.position.set(cell.x, 0, cell.z);
    });
    await holdPlayer(600);
    const bossLoss = await page.evaluate(async function () { const { game } = await import("/src/state.js"); return game.bossErosionLoss; });
    check("보스전에서 침식 칸에 잃은 시간이 쌓임", bossLoss > 1, bossLoss);
    await page.evaluate(async function () {
      const { game, room, enemies } = await import("/src/state.js");
      const { player } = await import("/src/player.js");
      const e = enemies.find(function (x) { return x.kind === "boss"; });
      player.position.set(0, 0, room.halfH - 3);
      e.group.position.set(0, 0, -room.halfH + 8);
      e.state = "recover"; e.timer = 0.6; e.gap = true;
      game.paused = true;
    });
    await page.waitForTimeout(300);
    await shoot("boss_phase2_erosion");

    // 그림자 펫(D-2단계): 보스전에도 함께 들어와 용을 때립니다
    await petsOn(true);
    const petBoss = await page.evaluate(async function () {
      const { game, enemies } = await import("/src/state.js");
      const { perkById } = await import("/src/perk.js");
      const { petLog, petInfo } = await import("/src/pet.js");
      const { player } = await import("/src/player.js");
      const kept = JSON.stringify(game.perks);
      delete game.perks.pack;
      game.perks.shadowPet = { rarity: 0, total: perkById("shadowPet").values[0], picks: 1, each: [0] };
      game.paused = false;
      const boss = enemies.find(function (x) { return x.kind === "boss"; });
      boss.state = "recover"; boss.timer = 5; boss.gap = false;
      player.position.set(boss.group.position.x, 0, boss.group.position.z + 5);
      game.buffs.invuln = 999;
      for (const k in petLog) petLog[k] = 0;
      const hp0 = boss.hp;
      await new Promise(function (r) { setTimeout(r, 2600); });
      const out = { pets: petInfo().length, hits: petLog.hits, damage: hp0 - boss.hp };
      game.perks = JSON.parse(kept);
      game.buffs.invuln = 0;
      return out;
    });
    check("그림자 펫: 보스전에도 함께 들어와 용을 때림", petBoss.pets === 1 && petBoss.hits >= 1 && petBoss.damage > 0, petBoss);
    await petsOn(false);

    // 흘리기(D-1단계): 용의 할퀴기를 무적으로 피하면 용이 기절합니다(시간은 몹의 절반: 전설 2초 → 1초). 빈틈 표시(흰 네모)는 켜지지 않습니다
    const parryKept = await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const { perkById, takePerk } = await import("/src/perk.js");
      const kept = JSON.stringify(game.perks);
      takePerk(perkById("parry"), 2);
      game.paused = false;
      return kept;
    });
    await bossSetup(3.5);
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.rollInvuln = 5; });
    await force("claw");
    const bossStun = await waitBoss(function (b) { return b.state === "stun"; }, 2500);
    const bossStunMore = await page.evaluate(async function () {
      const { enemies, game } = await import("/src/state.js");
      const e = enemies.find(function (x) { return x.kind === "boss"; });
      game.rollInvuln = 0;
      return { state: e.state, timer: e.timer, gap: e.gap, mark: !!(e.stunMark && e.stunMark.visible), gapMark: !!(e.gapMark && e.gapMark.visible), claw: e.bossMarks.claw.visible };
    });
    check("흘리기: 용의 할퀴기를 무적으로 피하면 용이 기절(몹의 절반 = 1초. 예고가 꺼지고 빈틈 표시는 켜지지 않음)",
      bossStunMore.state === "stun" && bossStunMore.timer > 0.4 && bossStunMore.timer <= 1 && bossStunMore.mark && !bossStunMore.gapMark && !bossStunMore.claw && bossStunMore.gap === false, { stun: bossStun, more: bossStunMore });
    await shoot("boss_stun");
    await page.waitForTimeout(1300);
    const bossStunEnd = await page.evaluate(async function () { const { enemies } = await import("/src/state.js"); return enemies.find(function (x) { return x.kind === "boss"; }).state; });
    check("흘리기: 용의 기절이 끝나면 다시 움직임", bossStunEnd !== "stun", bossStunEnd);
    await page.evaluate(async function (kept) {
      const { game } = await import("/src/state.js");
      game.perks = JSON.parse(kept);
      game.burnSpent = 12.4;    // 결과 화면의 "시간 연소로 쓴 시간" 줄을 보려고 적어 둡니다
      game.frozenTime = 3.2;
    }, parryKept);

    // 버그 수정(2026-11-29): 여러 프레임에 걸친 공격(불길, 꼬리 휩쓸기)을 구르기 무적으로 피하면 회피는 그 공격 한 번에 한 번만 셉니다.
    //   그전에는 불길 안의 프레임마다 세어져 잔영이 여러 번 터지고 회피 세트 6개의 구르기 충전이 계속 찼습니다.
    //   퍼크는 잔영(일반) + 날랜 몸 5개(회피 세트 6개: 구르기 충전 2번까지, 회피하면 +1). 공격이 나오는 동안 내내 구르기 무적을 켜 둡니다(한 번 구르는 것보다 길게: 더 엄한 조건).
    //   잔영이 몇 번 터졌는지는 플레이어 곁에 세운 몹이 입은 피해(한 번에 공격력 12)로 셉니다
    const dodgeOnce = function (pattern, phase) {
      return page.evaluate(async function (arg) {
        const { game, enemies, room } = await import("/src/state.js");
        const { perkById } = await import("/src/perk.js");
        const { player } = await import("/src/player.js");
        const { spawnMob, removeEnemy } = await import("/src/enemy.js");
        const { forceBossPattern } = await import("/src/boss.js");
        const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
        const boss = enemies.find(function (x) { return x.kind === "boss"; });
        const kept = { perks: JSON.stringify(game.perks), relics: JSON.stringify(game.relics), phase: boss.phase, hp: boss.hp, dodges: game.dodges };
        game.perks = {}; game.relics = {};
        const give = function (id, picks) {
          const each = [];
          for (let i = 0; i < picks; i++) each.push(0);
          game.perks[id] = { rarity: 0, total: perkById(id).values[0] * picks, picks: picks, each: each };
        };
        give("afterimage", 1);
        give("nimble", 5);
        boss.phase = arg.phase;
        if (arg.phase === 1) boss.hp = boss.maxHp;   // 1페이즈의 브레스를 보려고(체력이 절반 아래면 다시 포효합니다)
        const bz = -room.halfH + 8;
        boss.group.position.set(0, 0, bz);
        boss.group.rotation.y = 0;
        boss.knock.set(0, 0, 0);
        boss.state = "chase"; boss.gap = false; boss.thinkLeft = 999; boss.lastPattern = null; boss.stunPending = 0;
        // 불길은 9칸 앞(중간 거리: 백스텝 없이 바로 예고), 꼬리는 용의 몸 안(꼬리가 쓰는 동안 매 프레임 닿는 자리)
        //   (2026-11-30: 용의 몸 막기가 생겨 걸어서는 몸 안에 설 수 없습니다. 이 확인은 "매 프레임 닿아도 회피는 한 번"을 보는 것이라, 꼬리를 볼 때만 몸 막기를 잠깐 끕니다.
        //    게임에서는 구르기로 몸 안을 지나는 동안 이렇게 됩니다: 구르는 동안에는 막지 않습니다)
        const { CONFIG } = await import("/src/config.js");
        const blockWas = CONFIG.boss.bodyBlock.enabled;
        if (arg.pattern === "tail") { CONFIG.boss.bodyBlock.enabled = false; player.position.set(0.6, 0, bz + 0.6); }
        else player.position.set(0, 0, bz + 9);
        const mob = spawnMob("melee", { x: player.position.x + 2.2, y: 0, z: player.position.z });
        mob.type = Object.assign({}, mob.type, { speed: 0 });   // 제자리에(휘두르기를 시작하는 거리 밖이라 공격하지 않습니다)
        mob.hp = 99999; mob.maxHp = 99999;
        game.buffs.invuln = 0; game.invuln = 0; game.paused = false;
        game.rollCharges = 0; game.rollCd = 999;   // 구르기 충전이 저절로 차지 않게: 차는 것은 회피 세트 6개의 +1뿐
        const seq0 = game.hitLossSeq;
        forceBossPattern(arg.pattern);
        let fired = 0;
        let sweeping = false;
        for (let i = 0; i < 240; i++) {
          game.rollInvuln = 1;
          if (boss.state === "breath" || boss.state === "tail") { fired += 1; sweeping = sweeping || !!boss.sweeping; }
          if (fired > 0 && (boss.state === "recover" || boss.state === "chase")) break;
          await wait(25);
        }
        game.rollInvuln = 0;
        await wait(200);
        const out = { dodges: game.dodges - kept.dodges, afterimage: (99999 - mob.hp) / 12, charges: game.rollCharges, hurt: game.hitLossSeq - seq0, fired: fired, sweeping: sweeping };
        removeEnemy(mob);
        CONFIG.boss.bodyBlock.enabled = blockWas;
        if (arg.pattern === "tail") player.position.set(0, 0, bz + 4);   // 몸 막기를 다시 켜기 전에 몸 밖으로 옮겨 둡니다
        game.perks = JSON.parse(kept.perks); game.relics = JSON.parse(kept.relics); game.dodges = kept.dodges;
        boss.phase = kept.phase; boss.hp = kept.hp;
        boss.state = "chase"; boss.gap = false; boss.thinkLeft = 999;
        game.rollCharges = 1; game.rollCd = 0; game.invuln = 0;
        return out;
      }, { pattern: pattern, phase: phase });
    };
    const dodgeBreath = await dodgeOnce("breath", 1);
    check("브레스를 구르기 무적으로 피하면 회피 1번, 잔영 1번, 회피 세트 6개의 구르기 충전 +1도 한 번만(피격 없음)",
      dodgeBreath.fired > 3 && !dodgeBreath.sweeping && dodgeBreath.dodges === 1 && dodgeBreath.afterimage === 1 && dodgeBreath.charges === 1 && dodgeBreath.hurt === 0, dodgeBreath);
    const dodgeSweep = await dodgeOnce("breath", 2);
    check("휘쓸기 브레스(2페이즈)도 같음: 회피 1번, 잔영 1번, 충전 +1 한 번", dodgeSweep.fired > 3 && dodgeSweep.sweeping && dodgeSweep.dodges === 1 && dodgeSweep.afterimage === 1 && dodgeSweep.charges === 1 && dodgeSweep.hurt === 0, dodgeSweep);
    const dodgeTail = await dodgeOnce("tail", 2);
    check("꼬리 휩쓸기도 한 번에 회피 1번(2페이즈의 왕복 두 번 = 2번. 용의 몸 안에 있어 매 프레임 닿아도)", dodgeTail.fired > 3 && dodgeTail.dodges === 2 && dodgeTail.afterimage === 2 && dodgeTail.charges === 2 && dodgeTail.hurt === 0, dodgeTail);
    // 맞을 때의 판정은 그대로: 구르지 않고 불길 안에 서 있으면 맞은 뒤 무적(0.5초)이 끝날 때마다 다시 맞습니다(불길 1초에 2번)
    const breathHits = await page.evaluate(async function () {
      const { game, enemies, room } = await import("/src/state.js");
      const { player } = await import("/src/player.js");
      const { forceBossPattern } = await import("/src/boss.js");
      const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
      const boss = enemies.find(function (x) { return x.kind === "boss"; });
      const kept = { perks: JSON.stringify(game.perks), relics: JSON.stringify(game.relics), phase: boss.phase, hp: boss.hp, dodges: game.dodges, time: game.time };
      game.perks = {}; game.relics = {};
      boss.phase = 1; boss.hp = boss.maxHp;
      const bz = -room.halfH + 8;
      boss.group.position.set(0, 0, bz); boss.knock.set(0, 0, 0);
      boss.state = "chase"; boss.gap = false; boss.thinkLeft = 999; boss.lastPattern = null;
      player.position.set(0, 0, bz + 9);
      game.buffs.invuln = 0; game.invuln = 0; game.rollInvuln = 0; game.paused = false;
      const seq0 = game.hitLossSeq;
      forceBossPattern("breath");
      let fired = false;
      for (let i = 0; i < 240; i++) {
        if (boss.state === "breath") fired = true;
        if (fired && boss.state !== "breath") break;
        await wait(25);
      }
      const out = { hits: game.hitLossSeq - seq0, dodges: game.dodges - kept.dodges };
      game.perks = JSON.parse(kept.perks); game.relics = JSON.parse(kept.relics); game.time = kept.time;
      boss.phase = kept.phase; boss.hp = kept.hp; boss.state = "chase"; boss.gap = false; boss.thinkLeft = 999; game.invuln = 0;
      return out;
    });
    // 보통 2번입니다. 불길 1초와 맞은 뒤 무적 0.5초가 딱 맞물려서, 프레임이 맞아떨어지면 불길의 마지막 프레임에 세 번째로 맞는 일이 있습니다
    // (2026-11-29에 흐름 확인에서 한 번 나옴. 게임의 동작이고 F단계에서는 판정을 바꾸지 않아 고치지 않았습니다: docs/DEVLOG.md의 F단계 항목)
    check("브레스에 맞는 판정은 그대로: 구르지 않고 불길 안에 있으면 맞은 뒤 무적이 끝날 때마다 맞음(불길 한 번에 2번. 프레임이 맞물리면 3번)", breathHits.hits >= 2 && breathHits.hits <= 3 && breathHits.dodges === 0, breathHits);
    // 용의 비늘 조각(유물): 용에게 처음 맞는 3번은 시간을 잃지 않습니다. 몹의 공격과 넷째 피격은 그대로입니다
    const scale = await page.evaluate(async function () {
      const { game, enemies } = await import("/src/state.js");
      const { hitPlayer } = await import("/src/player.js");
      const { scaleBlocksLeft } = await import("/src/perk.js");
      const boss = enemies.find(function (x) { return x.kind === "boss"; });
      const kept = { perks: game.perks, relics: game.relics, time: game.time, used: game.scaleUsed };
      game.perks = {};
      game.relics = { dragonScale: true };
      game.scaleUsed = 0;
      const hit = function (source) {
        game.invuln = 0; game.rollInvuln = 0; game.buffs.invuln = 0;
        const before = game.time;
        const seq = game.hitLossSeq;
        hitPlayer(15, source);
        return Math.round((before - game.time) * 10) / 10 + ":" + (game.hitLossSeq - seq) + ":" + scaleBlocksLeft();
      };
      const out = { mob: hit({ kind: "melee" }), boss: [hit(boss), hit(boss), hit(boss), hit(boss)], toast: game.toast, invulnAfter: 0 };
      game.invuln = 0;
      game.scaleUsed = 0;
      hitPlayer(15, boss);
      out.invulnAfter = game.invuln;   // 막은 뒤에도 맞은 뒤의 무적이 걸림(불길이 세 번을 한꺼번에 쓰지 않게)
      out.toast = game.toast;
      game.perks = kept.perks; game.relics = kept.relics; game.time = kept.time; game.scaleUsed = kept.used; game.invuln = 0;
      return out;
    });
    check("용의 비늘 조각: 몹의 공격은 막지 않고(15초 잃음), 용의 피격은 처음 3번을 막고(시간 손실 없음, 피격으로 치지 않음) 넷째부터는 그대로",
      scale.mob === "15:1:3" && scale.boss.join() === "0:0:2,0:0:1,0:0:0,15:1:0" && scale.invulnAfter > 0 && scale.toast.indexOf("용의 비늘 조각이 막았습니다") === 0, scale);
    await page.evaluate(async function (t) { const { game } = await import("/src/state.js"); game.time = t; game.paused = false; }, bossBefore);
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.time = 0.4; });
    await page.waitForTimeout(550);
    s = await state();
    check("보스 방에서 0초: 감속 연출(바로 결과 화면이 아님)", s.phase === "ending" && !s.result, { phase: s.phase, result: s.result });
    await page.waitForTimeout(1400);
    s = await state();
    // 결과 화면은 필수 정보만(디렉터, 2026-12-10): 쓰러진 곳 + (보스전까지 갔으면) 보스에게 준 피해. 통계 줄은 화면에서 뺐고 기록은 그대로 저장합니다
    check("보스 방에서 0초 → 결과 화면: '보스전에서 쓰러짐' + '용의 체력 N% 깎음'(이 둘과 R 키 안내뿐)",
      s.phase === "result" && s.result && /^보스전에서 쓰러짐 \| 용의 체력 5\d% 깎음$/.test(s.resultText) && s.resultLines.length === 3 && s.resultLines[2].indexOf("R 키") === 0 && !s.relicBar, s.resultLines);
    check("결과 화면에서 뺀 것: 레벨, 고른 퍼크 수, 유물, 정비소에서 쓴 시간, 시작 유물, 기록, 실패 사유의 글, 그 밖의 통계 줄",
      !/레벨|퍼크|유물|정비소|기록|침식|페이즈|구르기|공격력|도달한 층|상인|교체/.test(s.resultLines.join(" ")) && !(await page.locator("#resultRecords").count()), s.resultLines);
    await shoot("result_eroded_boss");
    let record = await page.evaluate(async function () { const { loadRecords } = await import("/src/record.js"); return loadRecords().characters.sword; });
    check("기록: 클리어 여부, 도달한 층, 남은 시간, 레벨, 고른 퍼크 수", record.runs === 1 && record.clears === 0 && record.bossFails === 1 && record.lastRun.win === false && record.lastRun.floor === 20 && record.lastRun.timeLeft === 0 &&
      record.lastRun.failedIn === "boss" && record.lastRun.level === s.level && record.lastRun.perkPicks === s.perkPicks && record.bestLevel === s.level, record);
    check("기록: 보스의 페이즈, 준 피해, 침식 칸에서 잃은 시간", record.lastRun.bossPhase === 2 && record.lastRun.bossDamagePct >= 50 && record.lastRun.bossErosionLoss > 1, { phase: record.lastRun.bossPhase, dmg: record.lastRun.bossDamagePct, loss: record.lastRun.bossErosionLoss });
    check("기록: 유물, 정비소에서 쓴 시간, 보스전을 시작한 시간", record.lastRun.relics.length === s.relics.length && record.lastRun.spent.relic === s.spent.relic && record.lastRun.spent.upgrade === s.spent.upgrade && record.lastRun.bossStartTime === t3, record.lastRun);

    // ── 8) 새 판: 탑에서 시계 0 ──
    console.log("8) 탑에서 시계 0");
    await page.keyboard.press("KeyR");
    await page.waitForTimeout(600);
    s = await state();
    check("R: 새 판은 시작 로비에서(시계 가득, 퍼크·유물 없음, 레벨 1, 경험치 0)", s.phase === "lobby" && s.stage === "start" && Math.round(s.time) === cfg.totalTime && s.perks === 0 && s.relics.length === 0 && !s.relicBar && s.shopRelics === null && s.level === 1 && s.xpTotal === 0 && s.perkPicks === 0 && !s.result,
      { phase: s.phase, time: s.time, perks: s.perks, level: s.level, xp: s.xpTotal });
    // 이번 판은 시작 유물을 고르고 들어갑니다(짧은 모래시계): 탑의 시계가 420초에서 시작하고, 결과 화면과 기록에 남습니다
    await standAt(spots.relicStand.x, spots.relicStand.z);
    await pressE();
    await page.waitForTimeout(400);
    await page.locator("#stStart" + startIndex("shortGlass")).click();
    await page.waitForTimeout(300);
    await page.locator("#stClose").click();
    await page.waitForTimeout(300);
    await standAt(spots.mainGate.x, spots.mainGate.z);
    await pressE();
    await waitTransition();
    s = await state();
    check("짧은 모래시계를 고르고 들어가면 탑의 시계가 " + (cfg.totalTime - 60) + "초에서 시작(유물 줄에 시작 유물의 표시)", s.phase === "farming" && s.time <= cfg.totalTime - 60 && s.time > cfg.totalTime - 65 && s.startRelic === "shortGlass" && s.relicBar && s.startMarks === 1,
      { time: s.time, start: s.startRelic, marks: s.startMarks });
    await goRoom(7, "normal");
    await addXp(50);
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.time = 0.4; });
    await page.waitForTimeout(2000);
    s = await state();
    check("탑에서 0초 → 정비소 없이 결과 화면: '7층에서 쓰러짐' 한 줄(보스에게 준 피해의 줄 없음)과 R 키 안내뿐", s.phase === "result" && s.result && s.resultText === "7층에서 쓰러짐 | " &&
      s.resultLines.length === 2 && s.resultLines[1].indexOf("R 키") === 0, s.resultLines);
    await shoot("result_eroded_tower");
    record = await page.evaluate(async function () { const { loadRecords } = await import("/src/record.js"); return loadRecords().characters.sword; });
    check("기록: 탑에서 침식된 판", record.runs === 2 && record.eroded === 1 && record.lastRun.floor === 7 && record.lastRun.failedIn === "tower" && record.lastRun.level === 2, record);
    check("기록(화면에는 없고 저장만): 고른 시작 유물, 유물마다 얻은 곳", record.lastRun.startRelic === "shortGlass" &&
      record.lastRun.relicFrom.shortGlass === "start" && record.lastRun.relics.join() === "shortGlass", { last: record.lastRun });

    // ── 9) 새 판: 개발자 모드로 탑을 건너뛰고 보스 처치 ──
    console.log("9) 보스 처치");
    await page.keyboard.press("KeyR");
    await page.waitForTimeout(600);
    s = await state();
    check("새 판: 시작 유물은 이어지지 않음(고르지 않은 상태, 시계 " + cfg.totalTime + "초)", s.startRelic === null && s.relics.length === 0 && Math.round(s.time) === cfg.totalTime && s.labels.indexOf("유물 진열대 · 고르지 않음") !== -1, { start: s.startRelic, time: s.time, labels: s.labels });
    const jumpInLobby = await page.evaluate(async function () { const { jumpToFloor } = await import("/src/run.js"); return jumpToFloor(10); });
    check("층 이동은 시작 로비에서는 못 씀", jumpInLobby === false);
    await standAt(spots.mainGate.x, spots.mainGate.z);
    await pressE();
    await waitTransition();
    await addXp(cfg.need1);
    await killAll();
    await waitSettle();
    s = await state();
    check("(준비) 1층의 레벨업 3택이 떠 있음", s.shop && s.picking);
    const skipped = await page.evaluate(async function () { const { skipTower } = await import("/src/run.js"); return skipTower(); });
    await waitTransition();
    await page.waitForTimeout(600);
    s = await state();
    check("탑 건너뛰기: 3택이 떠 있어도 정비소로(창은 닫힘)", skipped && s.phase === "lobby" && s.stage === "after" && !s.shop && !s.picking, { phase: s.phase, stage: s.stage, shop: s.shop });
    await page.waitForTimeout(1200);
    await standAt(spots.mainGate.x, spots.mainGate.z);
    await pressE();
    await waitTransition();
    s = await state();
    check("(준비) 보스 방", s.phase === "boss");
    // 용의 침식 칸을 깔아 둔 채로 잡습니다: 잡으면 칸이 꺼져야 합니다(결과 화면 뒤에 켜진 채 남던 것을 2026-11-28에 고침)
    const cellsBeforeKill = await page.evaluate(async function () {
      const { fillBossErosion } = await import("/src/boss.js");
      const { erosionCells } = await import("/src/erosion.js");
      fillBossErosion();
      return erosionCells().length;
    });
    await killAll("boss");
    await page.waitForTimeout(900);
    s = await state();
    check("보스 처치 → 결과 화면: '클리어' + 남은 시간 한 줄(과 R 키 안내뿐)", s.phase === "result" && /^클리어 \| 남은 시간 \d+초$/.test(s.resultText) && s.resultLines.length === 3, s.resultLines);
    const cellsAfterKill = await page.evaluate(async function () { const { erosionCells } = await import("/src/erosion.js"); return erosionCells().length; });
    check("보스 처치: 용의 침식 칸이 꺼짐(결과 화면 뒤에 남지 않음)", cellsBeforeKill > 0 && cellsAfterKill === 0, { before: cellsBeforeKill, after: cellsAfterKill });
    await shoot("result_win");
    record = await page.evaluate(async function () { const { loadRecords } = await import("/src/record.js"); return loadRecords().characters.sword; });
    check("기록: 클리어한 판과 남은 시간", record.runs === 3 && record.clears === 1 && record.lastRun.win === true && record.lastRun.timeLeft > 0 && record.bestTimeLeft === record.lastRun.timeLeft, record);

    await page.keyboard.press("KeyR");
    await page.waitForTimeout(500);
    s = await state();
    check("R: 다시 시작 로비", s.phase === "lobby" && s.stage === "start" && !s.result);

    {
    // ── 개발 스위치와 배포판의 캐릭터 잠금(2026-12-10. 첫 배포). 배포판에서는 주소에 ?dev가 없으면 꺼지고, 개발 서버에서는 ?dev=0으로 그 모습을 봅니다.
    //    (배포용으로 빌드한 것 자체의 확인은 node tools/check-deploy.mjs)
    const devOn = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { loadRecords, usable } = await import("/src/record.js");
      const r = loadRecords();
      return { dev: CONFIG.dev, devMode: CONFIG.devMode, debugHud: CONFIG.debugHud, lock: CONFIG.characterLock,
               usable: Object.keys(CONFIG.characters).filter(function (id) { return usable(r, id); }),
               toggle: getComputedStyle(document.getElementById("devToggle")).display };
    });
    check("개발 스위치: 개발 서버에서는 켜져 있고(개발자 모드, 디버그 표시) 네 캐릭터를 모두 고를 수 있음",
      devOn.dev === true && devOn.devMode === true && devOn.debugHud === true && devOn.usable.length === 4 && devOn.toggle !== "none" && devOn.lock.modelOnly === true, devOn);

    const plainContext = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    const plain = await plainContext.newPage();
    plain.on("pageerror", function (error) { errors.push("(?dev=0) " + String(error)); });
    plain.on("console", function (message) {
      const url = message.location().url || "";
      if (message.type() === "error" && !url.endsWith("/favicon.ico")) errors.push("(?dev=0) " + message.text() + " @ " + url);
    });
    await plain.goto("http://localhost:" + PORT + "/?dev=0", { waitUntil: "networkidle" });
    await plain.waitForTimeout(600);
    const off = await plain.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { game } = await import("/src/state.js");
      const { loadRecords, saveSelected, usable } = await import("/src/record.js");
      const { newRun } = await import("/src/run.js");
      const first = loadRecords();
      const out = { dev: CONFIG.dev, devMode: CONFIG.devMode, debugHud: CONFIG.debugHud,
                    locked: Object.keys(first.locked).filter(function (id) { return first.locked[id]; }),
                    unlocked: Object.keys(first.unlocked).filter(function (id) { return first.unlocked[id]; }),
                    usable: Object.keys(CONFIG.characters).filter(function (id) { return usable(first, id); }),
                    toggle: getComputedStyle(document.getElementById("devToggle")).display };
      // 저장된 선택이 잠긴 캐릭터일 때: 검사로 돌아가는지(저장소에 직접 적습니다), 잠긴 캐릭터는 고른 것으로 저장되지 않는지
      localStorage.setItem("tower-test-records-v2", JSON.stringify({ selected: "great", unlocked: { great: true } }));
      out.selectedAfterGreat = loadRecords().selected;
      saveSelected("dual");
      out.selectedAfterSave = loadRecords().selected;
      out.storedLocked = JSON.parse(localStorage.getItem("tower-test-records-v2")).locked;
      newRun();
      out.character = game.character;
      return out;
    });
    check("?dev=0(배포판의 모습): 개발 스위치·개발자 모드·디버그 표시가 꺼짐, 개발자 모드의 버튼 없음",
      off.dev === false && off.devMode === false && off.debugHud === false && off.toggle === "none", off);
    check("?dev=0: 모델이 없는 창병·쌍검·대검이 잠기고(해금과는 따로) 검사만 고를 수 있음",
      off.locked.join() === "spear,dual,great" && off.unlocked.length === 4 && off.usable.join() === "sword", { locked: off.locked, usable: off.usable });
    check("?dev=0: 저장된 선택이 잠긴 캐릭터면 검사로, 잠긴 캐릭터는 고른 것으로 저장되지 않음, 잠금은 저장하지 않음",
      off.selectedAfterGreat === "sword" && off.selectedAfterSave === "sword" && off.character === "sword" && off.storedLocked === undefined, off);
    // 캐릭터 교체 창: 잠긴 카드 셋(자물쇠, 누를 수 없음)
    const offCards = await plain.evaluate(async function () {
      const { openCharacterSelect, closeCharacterSelect } = await import("/src/character.js");
      let picked = null;
      openCharacterSelect(function (id) { picked = id; }, {});
      const cards = Array.from(document.querySelectorAll("#select .card.character")).map(function (el) {
        return { id: el.dataset.id, disabled: el.disabled, locked: el.classList.contains("locked"), icon: !!el.querySelector(".lockIcon"), text: el.querySelector(".own").textContent };
      });
      document.querySelector('#select .card[data-id="spear"]').click();
      const afterLocked = picked;
      document.querySelector('#select .card[data-id="sword"]').click();
      closeCharacterSelect();
      return { cards: cards, afterLocked: afterLocked, picked: picked };
    });
    check("?dev=0: 캐릭터 교체 창에 넷이 다 보이고 셋은 자물쇠 + \"준비 중\", 눌러도 골라지지 않음, 검사는 골라짐",
      offCards.cards.length === 4 && offCards.cards.slice(1).every(function (c) { return c.disabled && c.locked && c.icon && c.text.indexOf("준비 중") !== -1; }) &&
      !offCards.cards[0].disabled && !offCards.cards[0].locked && offCards.afterLocked === null && offCards.picked === "sword", offCards);
    // 탑에서 디버그 키: 아무 일도 없어야 합니다(바이옴, 타일 끊어짐, 카메라, 확대, 위험도, 알림 글, 개발자 모드의 패널). 게임의 키(구르기)는 그대로
    await plain.evaluate(async function () { const { startRun } = await import("/src/run.js"); startRun("sword"); });
    await plain.waitForTimeout(400);
    const snap = function () {
      return plain.evaluate(async function () {
        const { CONFIG } = await import("/src/config.js");
        const { game } = await import("/src/state.js");
        const { getDangerTier } = await import("/src/enemy.js");
        return { phase: game.phase, biome: CONFIG.env.biome, tileStep: CONFIG.env.floorLight.tileStep, camera: JSON.stringify([CONFIG.camera.projection, CONFIG.camera.angle, CONFIG.camera.framing]),
                 tiles: CONFIG.camera.follow.viewTilesAcross, tier: getDangerTier(), toasts: game.toasts.length, roll: game.roll,
                 panel: getComputedStyle(document.getElementById("devPanel")).display, info: getComputedStyle(document.getElementById("debugInfo")).display };
      });
    };
    const before = await snap();
    for (const code of ["KeyT", "KeyB", "KeyC", "KeyP", "KeyF", "KeyH", "KeyG", "BracketLeft", "BracketRight", "Backquote"]) {
      await plain.keyboard.press(code);
      await plain.waitForTimeout(60);
    }
    const after = await snap();
    check("?dev=0: 탑에서 디버그 키(T B C P F H G [ ] `)를 눌러도 아무 일이 없음(바이옴, 타일 끊어짐, 카메라, 확대, 위험도, 알림, 패널, 디버그 표시)",
      before.phase === "farming" && after.biome === before.biome && after.tileStep === before.tileStep && after.camera === before.camera && after.tiles === before.tiles &&
      after.tier === before.tier && after.toasts === 0 && after.panel === "none" && after.info === "none", { before: before, after: after });
    await plain.keyboard.press("Space");
    await plain.waitForTimeout(80);
    const rolled = await snap();
    check("?dev=0: 게임의 키는 그대로(스페이스 = 구르기)", rolled.roll > 0, rolled.roll);
    await plainContext.close();
    }

    // ── 글꼴(2026-12-10. 남은 일 6번): 본문 = 프리텐다드, 제목 = 명조 후보(비교 중), 숫자는 폭 고정
    {
      const fonts = await page.evaluate(async function () {
        const { CONFIG } = await import("/src/config.js");
        const f = await import("/src/ui/fonts.js");
        await document.fonts.ready;
        const loaded = {};
        for (const family of [CONFIG.ui.fonts.body, CONFIG.ui.fonts.title]) {
          const faces = await document.fonts.load('700 20px "' + family + '"', "가0A");
          loaded[family] = faces.length > 0 && faces[0].status === "loaded";
        }
        const familyOf = function (el) { return getComputedStyle(el).fontFamily.split(",")[0].replace(/"/g, ""); };
        // 제목 규칙(변수 --font-title을 쓰는 규칙)에 그 선택자가 들어 있는지
        const ruled = function (selector) {
          return Array.from(document.styleSheets).some(function (sheet) {
            return Array.from(sheet.cssRules).some(function (rule) { return rule.selectorText && rule.selectorText.includes(selector) && rule.style.fontFamily.includes("--font-title"); });
          });
        };
        const title = document.createElement("h1");
        document.getElementById("result").appendChild(title);
        const out = {
          loaded: loaded, title: CONFIG.ui.fonts.title, candidates: CONFIG.ui.fonts.titles !== undefined,
          button: !!document.getElementById("devTitleFont"), switcher: typeof f.setTitleFont !== "undefined" || typeof f.nextTitleFont !== "undefined",
          body: familyOf(document.body), h1: familyOf(title),
          floor: familyOf(document.getElementById("clockFloor")), goal: familyOf(document.getElementById("lobbyGoal")),
          missing: [".pcName", "#bossName", "#stageTitle b", "#store h1", "#store h2", "#store .stRelicText b", ".shopbox .card.character strong"].filter(function (s) { return !ruled(s); }),
          numeric: getComputedStyle(document.getElementById("clockArea")).fontVariantNumeric,
          canvas: f.canvasFont("bold", 30),
          waitMs: CONFIG.ui.fonts.waitMs,
        };
        title.remove();
        return out;
      });
      check("글꼴: 본문 글꼴과 제목 글꼴(함렛)의 파일이 옴", Object.values(fonts.loaded).length === 2 && Object.values(fonts.loaded).every(Boolean), fonts.loaded);
      check("글꼴: 본문은 프리텐다드의 서브셋(WG Body), 제목은 함렛(디렉터가 고름): 창의 h1·층수 배지·위쪽의 장소 문구가 제목 글꼴이고, 제목 규칙에 퍼크 카드의 이름·보스 이름·상인 창의 구역 제목·유물의 이름·캐릭터 카드의 이름이 들어 있음",
        fonts.body === "WG Body" && fonts.title === "WG Title Hahmlet" && fonts.h1 === "WG Title Hahmlet" && fonts.floor === "WG Title Hahmlet" && fonts.goal === "WG Title Hahmlet" && fonts.missing.length === 0,
        { body: fonts.body, h1: fonts.h1, floor: fonts.floor, goal: fonts.goal, missing: fonts.missing });
      check("글꼴: 제목 글꼴의 후보 목록과 개발자 모드의 \"제목 글꼴\" 버튼이 없음(고른 뒤 지움)", !fonts.candidates && !fonts.button && !fonts.switcher, { candidates: fonts.candidates, button: fonts.button, switcher: fonts.switcher });
      check("글꼴: 숫자의 폭 고정(시계가 tabular-nums를 물려받음), 캔버스의 꼬리표도 본문 글꼴", fonts.numeric.includes("tabular-nums") && fonts.canvas.includes("WG Body"), { numeric: fonts.numeric, canvas: fonts.canvas.slice(0, 40) });
      // ── UI 통일(2026-12-10. 남은 일 7번): 시작 로비의 조작 안내, 시계 모양, 창 재질
      const ui = await page.evaluate(async function () {
        const { CONFIG } = await import("/src/config.js");
        const { game } = await import("/src/state.js");
        const run = await import("/src/run.js");
        const g = await import("/src/guide.js");
        const clock = await import("/src/clock.js");
        const win = await import("/src/ui/winlook.js");
        const uis = await import("/src/ui/uistyle.js");
        const { loadSettings } = await import("/src/record.js");
        const { openCharacterSelect, closeCharacterSelect } = await import("/src/character.js");
        const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
        const out = {};
        run.newRun();
        game.paused = false;
        g.setGuide(true);
        await wait(700);
        out.lobby = { rect: g.guideInfo().rect !== null, button: g.guideInfo().button, rows: document.querySelectorAll("#guide .guideLabel").length,
          labels: Array.from(document.querySelectorAll("#guide .guideLabel")).map(function (el) { return el.textContent; }).join(" "), inside: null };
        const r = g.guideInfo().rect;
        if (r) out.lobby.inside = r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
        out.toggled = g.toggleGuide();
        await wait(500);
        out.off = { enabled: g.guideEnabled(), rect: g.guideInfo().rect !== null, button: g.guideInfo().button, saved: loadSettings().showGuide };
        // 창이 열려 있는 동안에는 끄고 켜지지 않고 버튼도 숨습니다
        openCharacterSelect(function () {}, {});
        game.paused = true;
        await wait(300);
        out.paused = { toggled: g.toggleGuide(), button: g.guideInfo().button };
        closeCharacterSelect();
        game.paused = false;
        g.setGuide(true);
        await wait(500);
        out.on = { enabled: g.guideEnabled(), rect: g.guideInfo().rect !== null, saved: loadSettings().showGuide };
        run.startRun("sword");
        await wait(2600);
        out.tower = { phase: game.phase, rect: g.guideInfo().rect !== null, button: g.guideInfo().button, toggled: g.toggleGuide() };
        // 시계 모양
        out.clock = { look: clock.clockLookId(), config: CONFIG.hud.clock.look, ids: Object.keys(CONFIG.hud.clock.looks).join(","), button: !!document.getElementById("devClockLook"), each: [] };
        for (const id of Object.keys(CONFIG.hud.clock.looks)) {
          clock.setClockLook(id);
          await wait(120);
          const svg = document.getElementById("clockSvg") || document.querySelector("#clock svg");
          out.clock.each.push({ id: id, stone: !!svg.querySelector(".clockStone"), neon: !!svg.querySelector(".neonTube"), number: document.getElementById("clockTime") ? document.getElementById("clockTime").textContent : document.querySelector("#clock").textContent.trim() });
        }
        uis.setUiStyle(CONFIG.ui.style);
        // UI 스타일(2026-12-10): 시스템(기본) / 석판. 그전의 "시계 모양"·"창 재질" 버튼 둘은 "UI 스타일" 하나가 됐습니다
        out.style = { id: uis.uiStyleId(), config: CONFIG.ui.style, ids: Object.keys(CONFIG.ui.styles).join(","), body: document.body.classList.contains("ui-ink"), stoneBody: document.body.classList.contains("win-stone"),
          card: uis.cardLookId(), cardBody: document.body.classList.contains("card-ink"), cardButton: !!document.getElementById("devCardLook"), cardIds: Object.keys(CONFIG.ui.ink.cards).join(","),
          inkToken: getComputedStyle(document.documentElement).getPropertyValue("--ink-panel").trim(),
          clock: clock.clockLookId(), win: win.windowLookId(), button: !!document.getElementById("devUiStyle"), oldButtons: !!document.getElementById("devClockLook") || !!document.getElementById("devWinLook"),
          lineToken: getComputedStyle(document.documentElement).getPropertyValue("--sys-line-rgb").trim(), panelToken: getComputedStyle(document.documentElement).getPropertyValue("--sys-panel").trim() };
        out.win = {};
        game.paused = true;
        openCharacterSelect(function () {}, {});
        await wait(200);
        const slab = document.querySelector("#select .winSlab");
        // 시스템: 창의 틀이 선으로 된 판(그림 없음) / 석판: 같은 틀이 석판 그림, 시계는 석판 틀
        out.win.ink = slab ? getComputedStyle(slab).display + " " + (getComputedStyle(slab).borderImageSource.includes("ink_panel") ? "먹" : "그림 없음") : "틀 없음";
        uis.setUiStyle("system");
        await wait(120);
        out.win.system = getComputedStyle(slab).display + " " + getComputedStyle(slab).borderImageSource + " " + getComputedStyle(slab).borderTopStyle + " " + document.body.classList.contains("ui-system") + " " + document.body.classList.contains("ui-ink");
        uis.setUiStyle("stone");
        await wait(120);
        out.win.stone = getComputedStyle(slab).display + " " + (getComputedStyle(slab).borderImageSource.includes("stone_panel") ? "석판" : "그림 없음");
        out.win.stoneState = { body: document.body.classList.contains("ui-system") || document.body.classList.contains("ui-ink"), stoneBody: document.body.classList.contains("win-stone"), clock: clock.clockLookId(), clockStone: !!document.querySelector("#clock .clockStone") };
        uis.setUiStyle(CONFIG.ui.style);
        await wait(120);
        out.win.back = { body: document.body.classList.contains("ui-ink"), clock: clock.clockLookId(), clockStone: !!document.querySelector("#clock .clockStone") };
        closeCharacterSelect();
        out.win.slabs = ["#result .winSlab"].filter(function (s) { return !document.querySelector(s); });
        run.newRun();
        game.paused = false;
        return out;
      });
      check("조작 안내: 시작 로비에서 시작 자리 옆에 뜸(다섯 줄: 이동 · 조준 · 공격 · 구르기 · 시설과 문. 화면 안)",
        ui.lobby.rect && !ui.lobby.button && ui.lobby.rows === 5 && ui.lobby.labels === "이동 조준 공격 구르기 시설과 문" && ui.lobby.inside === true, ui.lobby);
      check("조작 안내: 끄면 판이 사라지고 \"조작 안내 보기\" 버튼만 남으며 꺼 둔 것이 저장됨(스위치 \"조작 및 팁 표시\"). 다시 켜면 돌아옴",
        ui.toggled === true && ui.off.enabled === false && !ui.off.rect && ui.off.button === true && ui.off.saved === false && ui.on.enabled === true && ui.on.rect && ui.on.saved === true, { off: ui.off, on: ui.on });
      check("조작 안내: 창이 열려 있는 동안과 탑에서는 뜨지 않고 끄고 켜지지도 않음",
        ui.paused.toggled === false && ui.paused.button === false && ui.tower.phase === "farming" && !ui.tower.rect && !ui.tower.button && ui.tower.toggled === false, { paused: ui.paused, tower: ui.tower });
      check("시계 모양: 기본 스타일(먹)의 시계는 \"지금\" 모양(석판 틀 없음). 모양 셋(now, stone, neon)의 코드는 남아 있고 석판 틀과 네온은 그 모양에서만 그려짐. 숫자는 글 그대로",
        ui.clock.look === "now" && ui.clock.config === "now" && ui.clock.ids === "now,stone,neon" && !ui.clock.button &&
        ui.clock.each[0].stone === false && ui.clock.each[1].stone === true && ui.clock.each[1].neon === false && ui.clock.each[2].stone === true && ui.clock.each[2].neon === true, ui.clock);
      check("UI 스타일: 기본은 \"먹\"(body.ui-ink, 시계 = 지금, 창 = 석판 그림 없음)이고 스타일은 셋(먹 / 시스템 / 석판). 개발자 모드의 버튼은 \"UI 스타일\"과 \"카드\"(기본 = 먹. 지금 모양 / 먹). 시스템의 토큰(--sys-…)과 먹의 토큰(--ink-…)이 남아 있음",
        ui.style.id === "ink" && ui.style.config === "ink" && ui.style.ids === "ink,system,stone" && ui.style.body && !ui.style.stoneBody && ui.style.clock === "now" && ui.style.win === "now" &&
        ui.style.card === "ink" && ui.style.cardBody && ui.style.cardButton && ui.style.cardIds === "now,ink" && ui.style.inkToken.indexOf("4, 7, 14") !== -1 &&
        ui.style.button && !ui.style.oldButtons && ui.style.lineToken === "127, 212, 255" && ui.style.panelToken.indexOf("8, 14, 28") !== -1, ui.style);
      check("UI 스타일: 먹이면 창의 틀이 구운 먹 판, 시스템으로 바꾸면 그림 없이 선으로 된 판, 석판으로 바꾸면 석판 그림 + 시계의 석판 틀, 되돌리면 다시 먹(시스템과 석판의 그림과 코드는 남아 있음)",
        ui.win.ink === "flex 먹" && ui.win.system === "flex none solid true false" && ui.win.stone === "flex 석판" && ui.win.stoneState.body === false && ui.win.stoneState.stoneBody === true && ui.win.stoneState.clock === "stone" && ui.win.stoneState.clockStone === true &&
        ui.win.back.body === true && ui.win.back.clock === "now" && ui.win.back.clockStone === false && ui.win.slabs.length === 0, ui.win);

      // 방 바깥의 배경 석상(2026-12-10. statues.js): 탑 = 왼쪽 모래시계 인물상 · 오른쪽 수도자, 보스 방 = 좌우에 용, 로비와 정비소 = 없음. 겉모습뿐(그림자 없음)
      const statue = await page.evaluate(async function () {
        const { CONFIG } = await import("/src/config.js");
        const { game, room, enemies } = await import("/src/state.js");
        const run = await import("/src/run.js");
        const st = await import("/src/statues.js");
        const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
        const until = async function (test, max) { const t0 = performance.now(); while (!test() && performance.now() - t0 < max) await wait(100); };
        const cfg = CONFIG.env.statue;
        const layoutOf = function (spots) { return spots.map(function (s) { return (s.x < 0 ? "L" : "R") + (s.z < 0 ? "뒤" : "앞") + ":" + s.name; }).sort().join(","); };
        const out = { cfg: { on: cfg.on, height: cfg.height, heights: cfg.heights.join(","), gap: cfg.gap, z: cfg.z, tower: cfg.tower.join(","), boss: cfg.boss.join(","), brightness: cfg.brightness, light: cfg.light, zSpots: cfg.zSpots.map(function (v) { return v.toFixed(3); }).join(",") },
          registered: Object.keys(CONFIG.models).filter(function (k) { return String(CONFIG.models[k].file).indexOf("statue_") === 0; }).length,
          buttons: [document.getElementById("devStatue"), document.getElementById("devStatueHeight"), document.getElementById("devStatueLight")].map(function (b) { return b ? b.textContent : null; }) };
        run.newRun();
        game.paused = false;
        await wait(500);
        out.lobby = st.statueInfo().count;
        run.startRun("sword");
        await until(function () { return game.phase === "farming" && !game.paused && st.statueInfo().count === 4; }, 10000);
        const want = room.halfW + CONFIG.env.wall.thickness + cfg.gap;
        const t = st.statueInfo();
        out.tower = { count: t.count, triangles: t.triangles, x: t.spots.map(function (s) { return s.x; }), wantX: want, z: t.spots.map(function (s) { return s.z; }), scale: t.spots.map(function (s) { return s.scale; }),
          layout: layoutOf(t.spots), zOk: t.spots.every(function (s) { return Math.abs(Math.abs(s.z) - room.halfH / 3) < 1e-6; }), plate: t.plate, objects: t.objects,
          faceIn: t.spots.length === 4 && t.spots.every(function (s) { return Math.abs(s.rotationY - (s.x < 0 ? Math.PI / 2 : -Math.PI / 2)) < 1e-6; }), shadow: t.spots.some(function (s) { return s.castShadow; }),
          pillars: room.pillars.length, states: t.states };
        st.setStatueLight("off"); await wait(150);
        out.lightOff = { plate: st.statueInfo().plate, objects: st.statueInfo().objects };
        st.setStatueLight("weak"); await wait(150);
        st.setStatues(false); await wait(150);
        out.off = st.statueInfo().count;
        st.setStatues(true); st.setStatueHeight(3); await wait(150);
        out.tall = st.statueInfo().spots.map(function (s) { return s.scale; });
        st.setStatueHeight(cfg.heights[1]); await wait(150);
        run.skipTower();
        await until(function () { return game.phase === "lobby" && game.lobbyStage === "after" && !game.paused; }, 12000);
        await wait(300);
        out.workshop = st.statueInfo().count;
        run.startBoss();
        await until(function () { return game.phase === "boss" && !game.paused && enemies.length > 0 && st.statueInfo().count === 4; }, 12000);
        const b = st.statueInfo();
        out.boss = { count: b.count, triangles: b.triangles, objects: b.objects, layout: layoutOf(b.spots), x: b.spots.map(function (s) { return s.x; }), wantX: room.halfW + CONFIG.env.wall.thickness + cfg.gap, shadow: b.spots.some(function (s) { return s.castShadow; }) };
        run.newRun();
        game.paused = false;
        await wait(400);
        out.back = st.statueInfo().count;
        return out;
      });
      check("석상: 탑의 방의 좌우 바깥에 둘씩 넷(왼쪽 = 모래시계 인물상(뒤) · 수도자(앞), 오른쪽 = 수도자(뒤) · 모래시계 인물상(앞): 삼각형 8,000). 자리 = 벽의 바깥 면에서 2.2칸 · 방 길이의 1/3과 2/3, 방 안쪽을 봄, 높이 = 화로 기둥의 2.5배, 바탕 = 벽색 × 0.8. 그림자를 드리우지 않음",
        statue.cfg.on === true && statue.cfg.height === 2.5 && statue.cfg.heights === "2,2.5,3" && statue.cfg.gap === 2.2 && statue.cfg.brightness === 0.8 && statue.cfg.zSpots === "0.333,0.667" && statue.cfg.tower === "hourglass,monk,monk,hourglass" &&
        statue.tower.count === 4 && statue.tower.triangles === 8000 && statue.tower.layout === "L뒤:hourglass,L앞:monk,R뒤:monk,R앞:hourglass" && statue.tower.x.every(function (x) { return Math.abs(Math.abs(x) - statue.tower.wantX) < 1e-6; }) &&
        statue.tower.zOk && statue.tower.scale.every(function (v) { return Math.abs(v - 3.02 * 2.5) < 1e-6; }) && statue.tower.faceIn && statue.tower.shadow === false, statue.tower);
      check("석상의 불빛: 기본은 약하게. 발밑의 빛나는 판은 석상 넷의 것이 도형 하나이고 같은 모델은 인스턴싱(탑 = 그리는 물체 셋: 모델 둘 + 판). 끄면 판이 없음(물체 둘). 진짜 광원은 늘지 않음",
        statue.cfg.light === "weak" && statue.tower.plate === true && statue.tower.objects === 3 && statue.lightOff.plate === false && statue.lightOff.objects === 2, { light: statue.cfg.light, tower: { plate: statue.tower.plate, objects: statue.tower.objects }, off: statue.lightOff });
      check("석상: 보스 방에는 좌우에 용 둘씩 넷(삼각형 12,800. 그리는 물체 둘: 용 + 판), 시작 로비와 정비소에는 없음. 모델은 CONFIG.models에 등록하지 않음(처음 불러오기에 받지 않고 탑에 들어설 때 받음)",
        statue.cfg.boss === "dragon,dragon,dragon,dragon" && statue.boss.count === 4 && statue.boss.triangles === 12800 && statue.boss.objects === 2 && statue.boss.x.every(function (x) { return Math.abs(Math.abs(x) - statue.boss.wantX) < 1e-6; }) && statue.boss.shadow === false &&
        statue.lobby === 0 && statue.workshop === 0 && statue.back === 0 && statue.registered === 0, { boss: statue.boss, lobby: statue.lobby, workshop: statue.workshop, back: statue.back, registered: statue.registered });
      check("석상: 개발자 모드의 \"석상: 켜짐 / 꺼짐\", \"석상 높이: 2배 / 2.5배 / 3배\", \"석상 불빛: 꺼짐 / 약하게 / 강하게\" 버튼. 끄면 사라지고 3배로 바꾸면 그 높이",
        statue.buttons[0] === "석상: 켜짐" && statue.buttons[1] === "석상 높이: 2.5배 (2배 / 2.5배 / 3배)" && statue.buttons[2] === "석상 불빛: 약하게 (꺼짐 / 약하게 / 강하게)" && statue.off === 0 && statue.tall.length === 4 && statue.tall.every(function (v) { return Math.abs(v - 3.02 * 3) < 1e-6; }), { buttons: statue.buttons, off: statue.off, tall: statue.tall });

      // 게임의 글자가 글꼴 서브셋에 다 들어 있는지(새 글을 넣고 npm run fonts를 돌리지 않으면 그 글자만 시스템 글꼴로 나옵니다)
      const sub = spawnSync(process.execPath, [path.join(ROOT, "tools", "subset-fonts.mjs"), "check"], { cwd: ROOT, encoding: "utf8" });
      const lastLine = String(sub.stdout || "").trim().split(/\r?\n/).pop();
      check("글꼴: 게임의 글자가 서브셋에 전부 들어 있음(npm run fonts -- check)", sub.status === 0, lastLine);
    }
  } finally {
    await browser.close();
    await server.close();
  }

  const failed = checks.filter(function (c) { return !c.ok; });
  console.log("");
  console.log("확인 " + checks.length + "건 중 통과 " + (checks.length - failed.length) + "건, 실패 " + failed.length + "건 · 페이지 오류 " + errors.length + "건");
  for (const c of failed) console.log("  실패: " + c.name + "  → " + JSON.stringify(c.detail));
  for (const e of errors) console.log("  오류: " + e);
  if (failed.length > 0 || errors.length > 0) process.exitCode = 1;
}

main();
