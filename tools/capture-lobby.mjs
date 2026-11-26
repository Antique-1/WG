// ─────────────────────────────────────────────
// 흐름 확인 + 스크린샷 (게임 코드가 아닙니다)
//
// 한 판의 흐름을 실제 페이지에서 끝까지 돌려 보며 단계마다 상태를 확인하고, 화면을 docs/lobby/에 찍습니다.
//   시작 로비 → 대문 → 탑(몹이 경험치 구슬을 떨어뜨리고, 방을 끝내면 오른 레벨만큼 퍼크 3택. 엘리트 방은 엘리트 3택 먼저)
//   → 20층의 문 → 정비소(남은 시간, 상인은 시간으로, 허수아비) → 대문 → 보스 → 결과
//   판 실패 두 가지: 탑에서 시계 0 / 보스 방에서 시계 0. 그리고 보스를 잡은 판
// (2026-11-27. B-1단계: 재화·돈·리롤권·결산 연출·엘리트의 층 건너뛰기를 없애고 경험치와 레벨업으로 바꾼 흐름에 맞춰 다시 썼습니다.
//  그전의 판은 2026-11-24의 "전투 방마다 3택 + 재화" 흐름이었습니다)
//
//   npm run lobbyshots            → docs/lobby/flow_v4_*.png
//   npm run lobbyshots -- v5      → 판 번호를 바꿔서 찍습니다(겉모습을 바꾸기 전과 후를 견줄 때)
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
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "lobby");
const VERSION = process.argv[2] || "v4";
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
    // 게임 상태를 읽습니다
    const state = function () {
      return page.evaluate(async function () {
        const { CONFIG } = await import("/src/config.js");
        const { game, room, enemies } = await import("/src/state.js");
        const { getDangerTier } = await import("/src/enemy.js");
        const { dropsLeft } = await import("/src/drop.js");
        const shown = function (id) { const el = document.getElementById(id); return !!el && getComputedStyle(el).display !== "none" && el.getBoundingClientRect().width > 0; };
        const opacity = function (id) { return Number(getComputedStyle(document.getElementById(id)).opacity); };
        const shop = document.getElementById("shop");
        const text = function (selector) { const el = shop.querySelector(selector); return el ? el.textContent : ""; };
        return {
          phase: game.phase, stage: game.lobbyStage, floor: game.floor, time: game.time,
          level: game.level, levelPaid: game.levelPaid, xp: game.xp, xpTotal: game.xpTotal, drops: dropsLeft(),
          paused: game.paused, picking: game.picking, settling: game.settling, cleared: game.cleared, character: game.character,
          perks: Object.keys(game.perks).length, perkPicks: game.perkPicks, levelPicks: game.levelPicks, elitePicks: game.elitePicks, shopPicks: game.shopPicks,
          gateUnsealed: game.gateUnsealed,
          toast: game.toast, enemies: enemies.length, kinds: enemies.map(function (e) { return e.kind; }),
          roomW: room.halfW * 2, roomH: room.halfH * 2, roomKind: game.roomKind,
          doors: room.doors.map(function (d) { return { kind: d.kind, open: d.look.open.visible, x: d.x, z: d.z }; }),
          biome: CONFIG.env.biome, tier: game.dangerTier, tierUsed: getDangerTier(),
          clock: shown("clockArea"), clockFloor: document.getElementById("clockFloor").textContent,
          goal: shown("lobbyGoal") ? document.getElementById("lobbyGoal").textContent : null,
          stat: document.getElementById("statLine").textContent,
          xpBar: shown("xpArea"), xpLevelText: document.getElementById("xpLevel").textContent, xpGainText: document.getElementById("xpGain").textContent,
          xpText: document.getElementById("xpText").textContent, xpIgnite: document.getElementById("xpLevel").classList.contains("ignite"),
          wallet: shown("lobbyWallet") ? document.getElementById("lobbyWallet").textContent : null,
          perkList: shown("perkList") && opacity("perkList") > 0.01, perkRows: document.querySelectorAll("#perkList .perkRow").length,
          hints: shown("hintList") && opacity("hintList") > 0.01,
          select: document.getElementById("select").classList.contains("show"),
          shop: shop.classList.contains("show"), shopTitle: text("h1"), shopStep: text(".pickStep"), shopText: shop.textContent,
          cards: shop.querySelectorAll(".pc").length, closable: !!document.getElementById("shopStart"), reroll: !!document.getElementById("shopReroll"),
          cardGrades: Array.from(shop.querySelectorAll(".pc")).map(function (el) { return Number((el.className.match(/\bg(\d)\b/) || [0, -1])[1]); }),
          cardQuick: Array.from(shop.querySelectorAll(".pc")).every(function (el) { return el.classList.contains("pcQuick"); }),
          altar: document.getElementById("altar").classList.contains("show"), altarText: document.getElementById("altar").textContent,
          confirm: document.getElementById("lobbyConfirm").classList.contains("show"),
          result: document.getElementById("result").classList.contains("show"),
          resultText: document.getElementById("resultTitle").textContent + " | " + document.getElementById("resultBody").textContent,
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
        totalTime: CONFIG.run.totalTime, drawTime: CONFIG.base.drawTime, altarCost: CONFIG.altar.cost, altarBase: CONFIG.xp.altarBase,
        chestBase: CONFIG.xp.chestBase, chestMults: CONFIG.goldChest.grades.map(function (g) { return g.rewardMult; }),
        need1: xpToNext(1), need2: xpToNext(2), eliteRarities: CONFIG.rooms.eliteRarities, eliteDrops: CONFIG.enemy.types.elite.drops,
      };
    });

    // ── 1) 시작 로비 ──
    console.log("1) 시작 로비");
    let s = await state();
    check("게임을 켜면 시작 로비", s.phase === "lobby" && s.stage === "start", { phase: s.phase, stage: s.stage });
    check("판의 시계는 300초이고 로비에서는 숨음", cfg.totalTime === 300 && Math.round(s.time) === 300 && !s.clock, { time: s.time, clock: s.clock });
    check("위쪽 가운데: 장소의 이름과 다음 목적지", s.goal === "로비 · 탑 1층부터 · 300초", s.goal);
    check("상인과 허수아비는 숨김(적 목록이 비어 있음)", s.enemies === 0, s.kinds);
    check("퍼크 목록이 보이고(계열 줄 넷) 조작 안내는 숨음", s.perkList && s.perkRows === 4 && !s.hints, { perkList: s.perkList, rows: s.perkRows, hints: s.hints });
    check("시작 로비: 경험치 막대와 남은 시간 표시(지갑)는 없음", !s.xpBar && s.wallet === null, { xpBar: s.xpBar, wallet: s.wallet });
    check("왼쪽 위: 캐릭터와 공격력만", s.stat.indexOf("공격력") !== -1 && s.stat.indexOf("Lv") === -1, s.stat);
    const unlocked = await page.evaluate(async function () { const { loadRecords } = await import("/src/record.js"); return loadRecords().unlocked; });
    check("캐릭터 넷이 조건 없이 전부 열려 있음", Object.keys(unlocked).length === 4 && Object.values(unlocked).every(function (v) { return v === true; }), unlocked);
    await shoot("start_lobby");

    await standAt(spots.merchant.x, spots.merchant.z);
    await pressE();
    s = await state();
    check("시작 로비: 상인 자리에서 E를 눌러도 아무 창도 열리지 않음", !s.shop && !s.paused, { shop: s.shop });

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
    check("대문으로 들어가면 탑 1층", s.phase === "farming" && s.floor === 1 && s.title.indexOf("탑 1층") === 0, { phase: s.phase, floor: s.floor, title: s.title });
    check("층수 배지는 'N / 20'", s.clockFloor === "1 / 20" && s.clock, s.clockFloor);
    check("1층: 조작 안내와 퍼크 목록이 같이 보임", s.hints && s.perkList, { hints: s.hints, perkList: s.perkList });
    check("문 둘이 닫혀 있음", s.doors.length === 2 && s.doors.every(function (d) { return !d.open; }), s.doors);
    check("1 ~ 5층은 첫 바이옴(하늘색)", s.biome === "blue" && s.tier === 0, { biome: s.biome, tier: s.tier });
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

    // 퍼크는 탑의 몹에게도 발동: "빈틈인 적에게 피해"는 빈틈인 몹에게만, "적 속도 감소"는 모든 적에게
    const perkCheck = await page.evaluate(async function () {
      const { game, enemies } = await import("/src/state.js");
      const { perkById, takePerk, getStat, onHurt } = await import("/src/perk.js");
      const { startFloor } = await import("/src/floor.js");
      game.floor = 2;
      startFloor("normal");
      const kept = Object.assign({}, game.perks);
      game.perks = {};
      takePerk(perkById("exploit"), 2);   // 전설 "빈틈 노리기": 빈틈인 적에게 피해 +50%
      takePerk(perkById("flurry"), 2);    // 전설 "몰아치기": 적이 빈틈일 때 공격 간격 -30%
      takePerk(perkById("endure"), 2);    // 전설 "버티기": 피격되면 3초 동안 적 속도 -45%
      const a = enemies[0];
      const b = enemies[1];
      const none = { toGap: getStat("damage", a), haste: getStat("haste") };
      a.gap = true;
      const one = { toGap: getStat("damage", a), toOther: getStat("damage", b), haste: getStat("haste") };
      a.gap = false;
      const slowBefore = getStat("enemySlow");
      onHurt();
      const slowAfter = getStat("enemySlow");
      game.perkState.buffs = {};
      game.perks = kept;
      return { kinds: [a.kind, b.kind], none: none, one: one, slowBefore: slowBefore, slowAfter: slowAfter };
    });
    check("탑의 몹에게도 퍼크 발동: 빈틈인 몹에게만 피해 증가, 몹 하나라도 빈틈이면 공격 간격 감소",
      perkCheck.none.toGap === 0 && perkCheck.none.haste === 0 && perkCheck.one.toGap === 50 && perkCheck.one.toOther === 0 && perkCheck.one.haste === 30, perkCheck);
    check("적 둔화는 탑에서도 켜짐(피격 뒤 적 속도 -45%)", perkCheck.slowBefore === 0 && perkCheck.slowAfter === 45, { before: perkCheck.slowBefore, after: perkCheck.slowAfter });

    // ── 4) 문으로 다음 층, 방 종류별 ──
    console.log("4) 층 진행과 방 종류");
    await goRoom(1, "normal");
    await clearRoom();
    s = await state();
    await standAt(s.doors[0].x, s.doors[0].z);
    await page.waitForTimeout(300);
    s = await state();
    check("열린 문에 닿으면 다음 층(2층)", s.floor === 2 && s.clockFloor === "2 / 20", { floor: s.floor, badge: s.clockFloor });
    check("2층부터는 조작 안내가 숨고 퍼크 목록만", !s.hints && s.perkList, { hints: s.hints, perkList: s.perkList });

    // 침식 제단: 바치지 않고 나가면 바로 문이 열립니다
    await goRoom(3, "altar");
    await standAt(0, 0);
    await page.waitForTimeout(300);
    s = await state();
    check("침식 제단 방: 닿으면 제단 창. 결과는 경험치 또는 버프(재화와 유물은 표에 없음)", s.altar && s.paused && s.altarText.indexOf("경험치 " + cfg.altarBase * 2) !== -1 && s.altarText.indexOf("무적") !== -1 && s.altarText.indexOf("재화") === -1 && s.altarText.indexOf("relic") === -1,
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
      cfg.chestMults.some(function (m) { return chestGain === cfg.chestBase * m; }) && s.toast.indexOf("상자! 경험치 +" + chestGain) !== -1 && s.doors.every(function (d) { return d.open; }), { gained: chestGain, toast: s.toast });

    // 엘리트: 층을 건너뛰지 않고, 경험치를 많이 주고, 방을 끝내면 엘리트 3택이 레벨업 3택보다 먼저
    await goRoom(5, "elite");
    s = await state();
    const eliteBefore = s.xpTotal;
    await killAll("elite");
    await page.waitForTimeout(1800);   // 엘리트가 떨어뜨린 구슬이 다 들어올 때까지
    s = await state();
    check("엘리트를 잡아도 층은 그대로(건너뛰기 없음)이고 경험치를 많이 줌", s.floor === 5 && s.toast === "엘리트 처치!" && !s.shop && s.xpTotal - eliteBefore >= cfg.eliteDrops[0] * 3, { floor: s.floor, toast: s.toast, gained: s.xpTotal - eliteBefore });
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
    // 엘리트 3택의 등급: 여러 번 뽑아 일반이 한 번도 없는지
    const eliteRoll = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { rollChoices } = await import("/src/perk.js");
      const count = [0, 0, 0, 0];
      for (let i = 0; i < 400; i++) for (const c of rollChoices(CONFIG.rooms.eliteRarities)) count[c.rarity] += 1;
      return count;
    });
    check("엘리트 3택의 등급: 일반은 나오지 않고 레어 > 전설 > 신화", eliteRoll[0] === 0 && eliteRoll[1] > eliteRoll[2] && eliteRoll[2] > eliteRoll[3] && eliteRoll[3] > 0, eliteRoll);

    // ── 5) 바이옴 네 구간 ──
    console.log("5) 바이옴과 위험도 단계");
    const biomes = [];
    for (const floor of [1, 5, 6, 10, 11, 15, 16, 20]) {
      await goRoom(floor, "normal");
      s = await state();
      biomes.push(floor + ":" + s.biome + ":" + s.tier + ":" + s.tierUsed);
    }
    check("바이옴은 5층마다(하늘색 → 청록 → 초록 → 황록), 넷째 구간의 위험도는 셋째 단계의 것",
      biomes.join(" ") === "1:blue:0:0 5:blue:0:0 6:teal:1:1 10:teal:1:1 11:green:2:2 15:green:2:2 16:lime:3:2 20:lime:3:2", biomes);

    // 개발자 모드: 층 이동과 경험치 더하기
    const jumped = await page.evaluate(async function () {
      const { jumpToFloor } = await import("/src/run.js");
      return jumpToFloor(17);
    });
    await page.waitForTimeout(600);
    s = await state();
    check("개발자 모드의 층 이동(17층, 넷째 구간)", jumped && s.floor === 17 && s.biome === "lime" && s.roomKind === "normal", { floor: s.floor, biome: s.biome });
    const devBefore = s.xpTotal;
    await page.locator("#devToggle").click();
    await page.locator("#devXp").fill("30");
    await page.locator("#devXpAdd").click();
    await page.waitForTimeout(200);
    s = await state();
    check("개발자 모드의 경험치 더하기(+30)", s.xpTotal === devBefore + 30, { before: devBefore, after: s.xpTotal, toast: s.toast });
    await page.locator("#devToggle").click();
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.paused = true; });   // 몹이 움직이지 않게 멈춰 두고 찍습니다
    await page.waitForTimeout(300);
    await shoot("tower_lime");
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.paused = false; });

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
    await standAt(s.doors[0].x + 2.5, s.doors[0].z + 5.5);
    await page.waitForTimeout(600);
    await shoot("tower_exit_door");
    s = await state();
    const timeAtDoor = s.time;
    // 문에 닿은 직후를 봅니다(화면이 어두워지는 0.35초 안에. standAt의 기다림을 쓰지 않습니다)
    await page.evaluate(async function (door) {
      const { player } = await import("/src/player.js");
      player.position.set(door.x, 0, door.z);
    }, s.doors[0]);
    await page.waitForTimeout(120);
    s = await state();
    check("그 문에 닿으면 화면이 어두워지며 시계가 멈춤", s.phase === "farming" && s.paused && s.fade > 0, { phase: s.phase, paused: s.paused, fade: s.fade });
    await page.waitForTimeout(650);
    s = await state();
    check("들어서면 정비소. 화면 가운데에 '남은 시간 N초 · 여기서 쓰고 남은 시간으로 보스와 싸웁니다'",
      s.phase === "lobby" && s.stage === "after" && s.title.indexOf("정비소") === 0 && s.title.indexOf("남은 시간 " + Math.floor(timeAtDoor) + "초 · 여기서 쓰고 남은 시간으로 보스와 싸웁니다") !== -1,
      { phase: s.phase, stage: s.stage, title: s.title });
    check("막 들어선 때의 대문은 봉인된 모습", !s.gateUnsealed, s.gateUnsealed);
    await page.waitForTimeout(250);
    await shoot("workshop_title");
    await waitTransition();
    s = await state();
    check("결산 연출 없이 화면이 밝아지면 바로 움직일 수 있음", !s.paused, { paused: s.paused });
    await page.waitForTimeout(2200);   // 대문의 봉인이 풀립니다(점등)
    s = await state();
    check("조금 뒤에 대문의 봉인이 풀림", s.gateUnsealed, s.gateUnsealed);
    check("정비소: 시계와 경험치 막대는 숨고, 위쪽에 장소의 이름, 오른쪽 아래에 남은 시간", !s.clock && !s.xpBar && s.goal === "정비소 · 다음: 보스 · 남은 시간 " + Math.floor(timeAtDoor) + "초" && s.wallet === "남은 시간" + Math.floor(timeAtDoor) + "초",
      { goal: s.goal, wallet: s.wallet });
    const timeInShop = s.time;
    check("탑에서 남은 시간이 그대로 보존됨", Math.abs(timeInShop - timeAtDoor) < 0.5, { door: timeAtDoor, workshop: timeInShop });
    check("정비소에는 허수아비가 있고 퍼크와 레벨은 그대로", s.enemies === 1 && s.kinds[0] === "dummy" && s.perks === perksBefore && s.level === levelBefore, { kinds: s.kinds, perks: s.perks, level: s.level });
    await standAt(0, 6);
    await page.waitForTimeout(900);
    await shoot("workshop");

    await standAt(spots.character.x, spots.character.z);
    await pressE();
    s = await state();
    check("정비소: 캐릭터 교체는 잠김", !s.select && s.toast.indexOf("캐릭터 교체는") === 0, s.toast);

    // 상인: 시간으로 삽니다
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.time = 100; });
    await standAt(spots.merchant.x, spots.merchant.z);
    await pressE();
    await page.waitForTimeout(3200);
    s = await state();
    check("정비소: 상인 창(시간으로 고르기, 닫기 버튼 있음, 리롤 없음)", s.shop && s.shopTitle === "상인" && s.cards === 3 && s.closable && !s.reroll && s.paused && s.shopText.indexOf("시간 " + cfg.drawTime + "초를 씁니다") !== -1 && s.shopText.indexOf("남은 시간 100초") !== -1,
      { title: s.shopTitle, cards: s.cards, closable: s.closable, text: s.shopText.slice(0, 80) });
    await shoot("workshop_merchant");
    const picksInShop = s.perkPicks;
    await page.locator("#shop.show .pc").first().click();
    await page.waitForTimeout(900);
    s = await state();
    check("상인에게서 하나를 고르면 그 순간 시계에서 " + cfg.drawTime + "초가 빠지고 다음 3장이 이어서 나옴", Math.abs(s.time - (100 - cfg.drawTime)) < 0.01 && s.shop && s.cards === 3 && s.shopPicks === 1 && s.perkPicks === picksInShop + 1,
      { time: s.time, cards: s.cards, shopPicks: s.shopPicks });
    // 시간이 모자라면 살 수 없습니다: 남은 시간을 한 번 값과 같게 맞추면(쓰고 나면 0) 선택지가 나오지 않습니다
    await page.evaluate(async function (drawTime) {
      const { game } = await import("/src/state.js");
      const { refreshShop } = await import("/src/shop.js");
      game.time = drawTime + 5;
      refreshShop();
    }, cfg.drawTime);
    await page.waitForTimeout(700);
    await page.locator("#shop.show .pc").first().click();
    await page.waitForTimeout(900);
    s = await state();
    check("시간이 모자라면 살 수 없음(남은 5초: 선택지가 나오지 않음)", Math.abs(s.time - 5) < 0.01 && s.shop && s.cards === 0 && s.shopText.indexOf("시간이 부족") !== -1 && s.shopPicks === 2, { time: s.time, cards: s.cards, shopPicks: s.shopPicks });
    await page.locator("#shopStart").click();
    await page.waitForTimeout(300);
    s = await state();
    check("닫기를 누르면 창이 닫히고 다시 움직임", !s.shop && !s.paused);
    check("오른쪽 아래의 남은 시간이 쓴 만큼 줄어 있음", s.wallet === "남은 시간5초", s.wallet);
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.time = 60; });   // 아래 보스 방의 확인을 위해 시간을 맞춰 둡니다
    const t3 = 60;
    await page.waitForTimeout(800);
    s = await state();
    check("정비소에서는 시계가 멈춰 있음", Math.abs(t3 - s.time) < 0.001, { before: t3, after: s.time });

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
    const aim = await page.evaluate(async function (d) {
      const { camera } = await import("/src/scene.js");
      const { player } = await import("/src/player.js");
      const p = player.position.clone().set(d.targetX, 1, d.targetZ).project(camera);
      return { sx: (p.x + 1) / 2 * window.innerWidth, sy: (1 - p.y) / 2 * window.innerHeight };
    }, spots.dummy);
    await page.mouse.move(aim.sx, aim.sy);
    await page.waitForTimeout(150);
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
    await standAt(spots.mainGate.x, spots.mainGate.z);
    await pressE();
    await waitTransition();
    s = await state();
    check("정비소의 대문으로 들어가면 보스 방", s.phase === "boss" && s.kinds[0] === "boss" && s.title.indexOf("보스") === 0, { phase: s.phase, kinds: s.kinds, title: s.title });
    check("보스전은 정비소에서 쓰고 남은 시간에서 이어서 흐름(다시 채우지 않음)", s.time <= t3 && s.time > t3 - 3 && s.clockFloor === "보스", { workshop: t3, boss: s.time, badge: s.clockFloor });
    check("보스 방에서도 퍼크 목록이 보이고 조작 안내와 경험치 막대는 없음", s.perkList && !s.hints && !s.xpBar, { perkList: s.perkList, hints: s.hints, xpBar: s.xpBar });
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.time = 0.4; });
    await page.waitForTimeout(550);
    s = await state();
    check("보스 방에서 0초: 감속 연출(바로 결과 화면이 아님)", s.phase === "ending" && !s.result, { phase: s.phase, result: s.result });
    await page.waitForTimeout(1400);
    s = await state();
    check("보스 방에서 0초 → 결과 화면: 실패, 사유 '침식됨', 도달한 층 20, 레벨과 고른 퍼크",
      s.phase === "result" && s.result && s.resultText.indexOf("실패") === 0 && s.resultText.indexOf("침식됨") !== -1 && s.resultText.indexOf("도달한 층 20 / 20") !== -1 &&
      s.resultText.indexOf("레벨 " + s.level + " · 고른 퍼크 " + s.perkPicks + "번(레벨업 " + s.levelPicks + " · 엘리트 " + s.elitePicks + " · 상인 " + s.shopPicks + ")") !== -1, s.resultText);
    await shoot("result_eroded_boss");
    let record = await page.evaluate(async function () { const { loadRecords } = await import("/src/record.js"); return loadRecords().characters.sword; });
    check("기록: 클리어 여부, 도달한 층, 남은 시간, 레벨, 고른 퍼크 수", record.runs === 1 && record.clears === 0 && record.bossFails === 1 && record.lastRun.win === false && record.lastRun.floor === 20 && record.lastRun.timeLeft === 0 &&
      record.lastRun.failedIn === "boss" && record.lastRun.level === s.level && record.lastRun.perkPicks === s.perkPicks && record.bestLevel === s.level, record);

    // ── 8) 새 판: 탑에서 시계 0 ──
    console.log("8) 탑에서 시계 0");
    await page.keyboard.press("KeyR");
    await page.waitForTimeout(600);
    s = await state();
    check("R: 새 판은 시작 로비에서(시계 300초, 퍼크 없음, 레벨 1, 경험치 0)", s.phase === "lobby" && s.stage === "start" && Math.round(s.time) === 300 && s.perks === 0 && s.level === 1 && s.xpTotal === 0 && s.perkPicks === 0 && !s.result,
      { phase: s.phase, time: s.time, perks: s.perks, level: s.level, xp: s.xpTotal });
    await standAt(spots.mainGate.x, spots.mainGate.z);
    await pressE();
    await waitTransition();
    await goRoom(7, "normal");
    await addXp(50);
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.time = 0.4; });
    await page.waitForTimeout(2000);
    s = await state();
    check("탑에서 0초 → 정비소 없이 결과 화면: 실패, 사유 '침식됨', 도달한 층 7, 레벨 2", s.phase === "result" && s.result && s.resultText.indexOf("침식됨") !== -1 && s.resultText.indexOf("탑 7 / 20층에서") !== -1 && s.resultText.indexOf("도전 못 함") !== -1 &&
      s.resultText.indexOf("레벨 2 · 고른 퍼크 0번") !== -1 && s.resultText.indexOf("재화") === -1, s.resultText);
    await shoot("result_eroded_tower");
    record = await page.evaluate(async function () { const { loadRecords } = await import("/src/record.js"); return loadRecords().characters.sword; });
    check("기록: 탑에서 침식된 판", record.runs === 2 && record.eroded === 1 && record.lastRun.floor === 7 && record.lastRun.failedIn === "tower" && record.lastRun.level === 2, record);

    // ── 9) 새 판: 개발자 모드로 탑을 건너뛰고 보스 처치 ──
    console.log("9) 보스 처치");
    await page.keyboard.press("KeyR");
    await page.waitForTimeout(600);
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
    await killAll("boss");
    await page.waitForTimeout(500);
    s = await state();
    check("보스 처치 → 결과 화면: 클리어와 남은 시간", s.phase === "result" && s.resultText.indexOf("보스 처치!") === 0 && s.resultText.indexOf("클리어") !== -1, s.resultText);
    await shoot("result_win");
    record = await page.evaluate(async function () { const { loadRecords } = await import("/src/record.js"); return loadRecords().characters.sword; });
    check("기록: 클리어한 판과 남은 시간", record.runs === 3 && record.clears === 1 && record.lastRun.win === true && record.lastRun.timeLeft > 0 && record.bestTimeLeft === record.lastRun.timeLeft, record);

    await page.keyboard.press("KeyR");
    await page.waitForTimeout(500);
    s = await state();
    check("R: 다시 시작 로비", s.phase === "lobby" && s.stage === "start" && !s.result);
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
