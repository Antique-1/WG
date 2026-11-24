// ─────────────────────────────────────────────
// 흐름 확인 + 스크린샷 (게임 코드가 아닙니다)
//
// 한 판의 흐름(2026-11-24. 11단계 구조 변경)을 실제 페이지에서 끝까지 돌려 보며 단계마다 상태를 확인하고, 화면을 docs/lobby/에 찍습니다.
//   시작 로비 → 대문 → 탑(전투 방을 깨면 퍼크 3택) → 20층의 문 → 정비소(결산, 상인, 허수아비) → 대문 → 보스 → 결과
//   판 실패 두 가지: 탑에서 시계 0 / 보스 방에서 시계 0. 그리고 보스를 잡은 판
//
//   npm run lobbyshots            → docs/lobby/flow_v3_*.png
//   npm run lobbyshots -- v4      → 판 번호를 바꿔서 찍습니다(겉모습을 바꾸기 전과 후를 견줄 때)
//
// 방법은 tools/capture-frames.mjs와 같습니다: Vite 개발 서버를 스크립트 안에서 띄우고, Playwright로 설치돼 있는 크롬을
// 화면 없이 실행합니다. 캐릭터는 자리를 직접 옮겨 놓고, 시설은 실제로 E 키를 눌러서 엽니다(카드와 버튼도 실제로 누릅니다).
// 몹은 게임의 피해 함수(combat.js의 damageEnemy)로 바로 잡습니다(전투를 손으로 하지는 않습니다).
// 마지막에 "확인" 줄이 전부 통과인지와 페이지 오류가 0건인지를 봅니다.
// **흐름(run.js, floor.js), 퍼크 3택(perkpick.js), 로비 맵(lobby.js, shop.js, character.js)을 고치면 이것을 돌려 봅니다**
// (그전의 흐름(로비 → 파밍 → 귀환 계단 → 로비 → 보스)을 확인하던 판은 2026-11-24에 이것으로 갈아 썼습니다. 그때의 화면은 lobby_v1 ~ v2_*.png)
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "lobby");
const VERSION = process.argv[2] || "v3";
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
        const shown = function (id) { const el = document.getElementById(id); return !!el && getComputedStyle(el).display !== "none" && el.getBoundingClientRect().width > 0; };
        const opacity = function (id) { return Number(getComputedStyle(document.getElementById(id)).opacity); };
        const shop = document.getElementById("shop");
        return {
          phase: game.phase, stage: game.lobbyStage, floor: game.floor, time: game.time, money: game.money, loot: game.lootValue,
          exchanged: game.exchanged, paused: game.paused, picking: game.picking, cleared: game.cleared, character: game.character,
          perks: Object.keys(game.perks).length, perkPicks: game.perkPicks, tickets: game.rerollTickets,
          toast: game.toast, enemies: enemies.length, kinds: enemies.map(function (e) { return e.kind; }),
          roomW: room.halfW * 2, roomH: room.halfH * 2, roomKind: game.roomKind,
          doors: room.doors.map(function (d) { return { kind: d.kind, open: d.look.open.visible, x: d.x, z: d.z }; }),
          biome: CONFIG.env.biome, tier: game.dangerTier, tierUsed: getDangerTier(),
          clock: shown("clockArea"), clockFloor: document.getElementById("clockFloor").textContent,
          goal: shown("lobbyGoal") ? document.getElementById("lobbyGoal").textContent : null,
          stat: document.getElementById("statLine").textContent,
          bag: document.getElementById("bagArea").classList.contains("show"),
          perkList: shown("perkList") && opacity("perkList") > 0.01, perkRows: document.querySelectorAll("#perkList .perkRow").length,
          hints: shown("hintList") && opacity("hintList") > 0.01,
          select: document.getElementById("select").classList.contains("show"),
          shop: shop.classList.contains("show"), shopTitle: shop.querySelector("h1") ? shop.querySelector("h1").textContent : "",
          cards: shop.querySelectorAll(".pc").length, closable: !!document.getElementById("shopStart"),
          altar: document.getElementById("altar").classList.contains("show"),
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
    const position = function () {
      return page.evaluate(async function () { const { player } = await import("/src/player.js"); return { x: player.position.x, z: player.position.z }; });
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
    // 퍼크 3택 창에서 첫 카드를 고릅니다. 등장 연출이 도는 중의 클릭은 건너뛰기라서, 창이 닫힐 때까지(탑) 또는 한 번 고를 때까지 누릅니다
    const pickCard = async function () {
      for (let i = 0; i < 4; i++) {
        const before = (await state()).perkPicks;
        const card = page.locator("#shop.show .pc").first();
        if (await card.count() === 0) return;
        await card.click();
        await page.waitForTimeout(700);   // 고르는 연출(pickTime)과 그 뒤의 처리
        const s = await state();
        if (!s.shop || s.perkPicks > before) return;
      }
    };
    // 탑의 다른 방으로 바로 갑니다(게임의 startFloor를 그대로 부릅니다. 층과 방 종류를 정해서)
    const goRoom = async function (floor, kind) {
      await page.evaluate(async function (args) {
        const { game } = await import("/src/state.js");
        const { startFloor } = await import("/src/floor.js");
        game.paused = false;
        game.floor = args.floor;
        startFloor(args.kind);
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
    const totalTime = await page.evaluate(async function () { const { CONFIG } = await import("/src/config.js"); return CONFIG.run.totalTime; });

    // ── 1) 시작 로비 ──
    console.log("1) 시작 로비");
    let s = await state();
    check("게임을 켜면 시작 로비", s.phase === "lobby" && s.stage === "start", { phase: s.phase, stage: s.stage });
    check("판의 시계는 300초이고 로비에서는 숨음", totalTime === 300 && Math.round(s.time) === 300 && !s.clock, { time: s.time, clock: s.clock });
    check("위쪽 가운데: 장소의 이름과 다음 목적지", s.goal === "로비 · 탑 1층부터 · 300초", s.goal);
    check("상인과 허수아비는 숨김(적 목록이 비어 있음)", s.enemies === 0, s.kinds);
    check("퍼크 목록이 보이고(계열 줄 넷, 강화 줄 없음) 조작 안내는 숨음", s.perkList && s.perkRows === 4 && !s.hints, { perkList: s.perkList, rows: s.perkRows, hints: s.hints });
    check("왼쪽 위: 캐릭터와 공격력만(레벨·무기 단계 없음)", s.stat.indexOf("공격력") !== -1 && s.stat.indexOf("Lv") === -1 && s.stat.indexOf("단계") === -1, s.stat);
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
    check("문 둘이 닫혀 있고 귀환 계단은 없음", s.doors.length === 2 && s.doors.every(function (d) { return !d.open; }), s.doors);
    check("1 ~ 5층은 첫 바이옴(하늘색)", s.biome === "blue" && s.tier === 0, { biome: s.biome, tier: s.tier });
    const t0 = s.time;
    await page.waitForTimeout(1000);
    s = await state();
    check("탑의 방에서는 시계가 흐름", t0 - s.time > 0.6, { before: t0, after: s.time });
    await shoot("tower_floor1");

    // ── 3) 전투 방을 깨면 퍼크 3택 ──
    console.log("3) 퍼크 3택");
    await killAll();
    s = await state();
    check("전투 방을 깨면 퍼크 3택 창: 카드 3장, 닫기 버튼 없음", s.shop && s.cards === 3 && !s.closable && s.shopTitle === "퍼크 선택", { shop: s.shop, cards: s.cards, closable: s.closable, title: s.shopTitle });
    check("고르는 동안 조작이 잠기고 문은 아직 닫혀 있음", s.picking && s.paused && s.doors.every(function (d) { return !d.open; }), { picking: s.picking, paused: s.paused });
    const t1 = s.time;
    await page.waitForTimeout(3200);   // 카드의 등장 연출이 끝날 때까지
    s = await state();
    check("고르는 동안 시계가 멈춤", Math.abs(t1 - s.time) < 0.001, { before: t1, after: s.time });
    check("퍼크 3택 창 위에도 퍼크 목록이 보임", s.perkList);
    await shoot("tower_perkpick");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    s = await state();
    check("건너뛸 수 없음(Esc를 눌러도 창이 그대로)", s.shop && s.picking);
    await pickCard();
    s = await state();
    check("하나를 고르면 퍼크를 얻고(무료) 창이 닫히며 문이 열림", s.perks === 1 && s.perkPicks === 1 && s.money === 0 && !s.shop && !s.picking && !s.paused && s.doors.every(function (d) { return d.open; }),
      { perks: s.perks, shop: s.shop, paused: s.paused, doors: s.doors.map(function (d) { return d.open; }) });
    const t2 = s.time;
    await page.waitForTimeout(800);
    s = await state();
    check("고른 뒤에는 시계가 다시 흐름", t2 - s.time > 0.4, { before: t2, after: s.time });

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
    await killAll();
    await page.waitForTimeout(2600);
    await pickCard();
    s = await state();
    await standAt(s.doors[0].x, s.doors[0].z);
    await page.waitForTimeout(300);
    s = await state();
    check("열린 문에 닿으면 다음 층(2층)", s.floor === 2 && s.clockFloor === "2 / 20", { floor: s.floor, badge: s.clockFloor });
    check("2층부터는 조작 안내가 숨고 퍼크 목록만", !s.hints && s.perkList, { hints: s.hints, perkList: s.perkList });

    await goRoom(3, "altar");
    await standAt(0, 0);
    await page.waitForTimeout(300);
    s = await state();
    check("침식 제단 방: 닿으면 제단 창", s.altar && s.paused, { altar: s.altar });
    await page.locator("#altarClose").click();
    await page.waitForTimeout(400);
    s = await state();
    check("침식 제단 방에는 퍼크 3택이 없고 바로 문이 열림", s.cleared && !s.shop && !s.picking && s.doors.every(function (d) { return d.open; }), { shop: s.shop, picking: s.picking });

    await goRoom(5, "elite");
    await killAll("elite");
    await page.waitForTimeout(1800);   // 엘리트가 떨어뜨린 리롤권이 날아와 주워질 때까지
    s = await state();
    check("엘리트를 잡으면 2층 건너뜀(5 → 7)과 리롤권 1장", s.floor === 7 && s.tickets === 1 && !s.shop, { floor: s.floor, tickets: s.tickets, toast: s.toast });
    await killAll();
    await page.waitForTimeout(2600);
    s = await state();
    check("엘리트 방도 다 잡으면 퍼크 3택", s.shop && s.cards === 3 && s.picking);
    const offerBefore = await page.evaluate(function () { return Array.from(document.querySelectorAll("#shop .pcName")).map(function (el) { return el.textContent; }).join(","); });
    await page.locator("#shopReroll").click();
    await page.waitForTimeout(900);
    s = await state();
    const offerAfter = await page.evaluate(function () { return Array.from(document.querySelectorAll("#shop .pcName")).map(function (el) { return el.textContent; }).join(","); });
    check("탑의 3택에서도 리롤권으로 다시 뽑기", s.tickets === 0 && s.cards === 3 && s.shop, { tickets: s.tickets, before: offerBefore, after: offerAfter });
    await pickCard();

    await goRoom(19, "elite");
    await killAll("elite");
    s = await state();
    check("마지막 층은 건너뛰지 않음(19층의 엘리트 → 19층 그대로)", s.floor === 19, s.floor);
    await goRoom(18, "elite");
    await killAll("elite");
    s = await state();
    check("18층의 엘리트 → 19층(20층은 항상 싸움)", s.floor === 19, s.floor);

    // ── 5) 바이옴 네 구간 ──
    console.log("5) 바이옴과 위험도 단계");
    const biomes = [];
    for (const floor of [1, 5, 6, 10, 11, 15, 16, 20]) {
      await goRoom(floor, "normal");
      s = await state();
      biomes.push(floor + ":" + s.biome + ":" + s.tier + ":" + s.tierUsed);
    }
    check("바이옴은 5층마다(하늘색 → 청록 → 초록 → 자홍), 넷째 구간의 위험도는 셋째 단계의 것",
      biomes.join(" ") === "1:blue:0:0 5:blue:0:0 6:teal:1:1 10:teal:1:1 11:green:2:2 15:green:2:2 16:magenta:3:2 20:magenta:3:2", biomes);

    // 개발자 모드의 층 이동으로 넷째 구간에 갑니다
    const jumped = await page.evaluate(async function () {
      const { jumpToFloor } = await import("/src/run.js");
      return jumpToFloor(17);
    });
    await page.waitForTimeout(600);
    s = await state();
    check("개발자 모드의 층 이동(17층, 자홍 구간)", jumped && s.floor === 17 && s.biome === "magenta" && s.roomKind === "normal", { floor: s.floor, biome: s.biome });
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.paused = true; });   // 몹이 움직이지 않게 멈춰 두고 찍습니다
    await page.waitForTimeout(300);
    await shoot("tower_magenta");
    await page.evaluate(async function () {
      const { openDoors, setDoorKinds } = await import("/src/room.js");
      const { clearEnemies } = await import("/src/enemy.js");
      const { player } = await import("/src/player.js");
      const { room } = await import("/src/state.js");
      clearEnemies();
      setDoorKinds(["normal", "elite"]);
      openDoors(true);
      player.position.set(0, 0, -room.halfH + 6);
    });
    await page.waitForTimeout(900);
    await shoot("tower_magenta_doors");
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.paused = false; });

    // ── 6) 20층: 정비소로 가는 문 하나 ──
    console.log("6) 20층과 정비소");
    await goRoom(20, "normal");
    s = await state();
    check("20층의 방에는 문이 하나(정비소로)", s.doors.length === 1 && s.doors[0].kind === "exit" && !s.doors[0].open, s.doors);
    await page.evaluate(async function () {
      const { addLoot } = await import("/src/progress.js");
      for (let i = 0; i < 37; i++) addLoot(1, "copper", null);
      for (let i = 0; i < 9; i++) addLoot(10, "silver", null);
      for (let i = 0; i < 3; i++) addLoot(50, "gold", null);
    });
    await killAll();
    await page.waitForTimeout(2600);
    await pickCard();
    s = await state();
    check("20층도 깨면 퍼크 3택 뒤에 문이 열림", !s.shop && s.doors[0].open && s.floor === 20, { doors: s.doors, floor: s.floor });
    const perksBefore = s.perks;
    await standAt(s.doors[0].x + 2.5, s.doors[0].z + 5.5);
    await page.waitForTimeout(1300);   // 몹이 떨어뜨린 재화가 다 주워질 때까지
    await shoot("tower_exit_door");
    s = await state();
    const timeAtDoor = s.time;
    const lootBefore = s.loot;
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
    check("들어서면 정비소(로비 맵의 '파밍 후' 상태)와 장소의 이름", s.phase === "lobby" && s.stage === "after" && s.title.indexOf("정비소") === 0, { phase: s.phase, stage: s.stage, title: s.title });
    check("재화는 들어서는 순간 돈이 됨", s.money === lootBefore && s.exchanged, { money: s.money, loot: lootBefore });
    await page.waitForTimeout(250);
    await shoot("workshop_title");
    // 결산 연출: 판매 중에는 조작이 잠깁니다. 스페이스 두 번으로 건너뜁니다
    await waitTransition();
    await page.waitForTimeout(900);
    const tallyNow = await page.evaluate(async function () {
      const { tallyActive, tallyStage } = await import("/src/tally.js");
      const { game } = await import("/src/state.js");
      return { active: tallyActive(), stage: tallyStage(), paused: game.paused, hidden: game.moneyHidden };
    });
    check("결산 연출이 돌고 그동안 조작이 잠김", tallyNow.active && tallyNow.paused, tallyNow);
    await shoot("workshop_tally");
    await page.keyboard.press("Space");
    await page.waitForTimeout(120);
    await page.keyboard.press("Space");
    await page.waitForTimeout(1500);   // 연출이 끝나면 대문의 봉인이 풀립니다(점등)
    s = await state();
    check("결산이 끝나면 조작이 풀리고 금액은 그대로", !s.paused && s.money === lootBefore, { paused: s.paused, money: s.money });
    check("정비소: 시계는 숨고 위쪽에 장소의 이름과 남은 시간", !s.clock && s.goal === "정비소 · 다음: 보스 · 남은 시간 " + Math.floor(timeAtDoor) + "초", s.goal);
    const timeInShop = s.time;
    check("탑에서 남은 시간이 그대로 보존됨", Math.abs(timeInShop - timeAtDoor) < 0.5, { door: timeAtDoor, workshop: timeInShop });
    check("정비소에는 허수아비가 있고(상인도) 퍼크는 그대로", s.enemies === 1 && s.kinds[0] === "dummy" && s.perks === perksBefore, { kinds: s.kinds, perks: s.perks });
    await standAt(0, 6);
    await page.waitForTimeout(900);
    await shoot("workshop");

    await standAt(spots.character.x, spots.character.z);
    await pressE();
    s = await state();
    check("정비소: 캐릭터 교체는 잠김", !s.select && s.toast.indexOf("캐릭터 교체는") === 0, s.toast);

    await standAt(spots.merchant.x, spots.merchant.z);
    await pressE();
    await page.waitForTimeout(3200);
    s = await state();
    check("정비소: 상인 창(돈으로 고르기, 닫기 버튼 있음)", s.shop && s.shopTitle === "상인" && s.cards === 3 && s.closable && s.paused, { title: s.shopTitle, cards: s.cards, closable: s.closable });
    await shoot("workshop_merchant");
    const moneyBefore = s.money;
    await page.locator("#shop.show .pc").first().click();
    await page.waitForTimeout(900);
    s = await state();
    check("상인에게서 하나를 고르면 돈 50을 쓰고 다음 3장이 이어서 나옴", s.money === moneyBefore - 50 && s.shop && s.cards === 3, { money: s.money, cards: s.cards });
    await page.locator("#shopStart").click();
    await page.waitForTimeout(300);
    s = await state();
    check("닫기를 누르면 창이 닫히고 다시 움직임", !s.shop && !s.paused);
    const t3 = s.time;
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
    check("보스전은 남은 시간에서 이어서 흐름(다시 채우지 않음)", s.time <= timeInShop && s.time > timeInShop - 3 && s.clockFloor === "보스", { workshop: timeInShop, boss: s.time, badge: s.clockFloor });
    check("보스 방에서도 퍼크 목록이 보이고 조작 안내는 없음", s.perkList && !s.hints, { perkList: s.perkList, hints: s.hints });
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.time = 0.4; });
    await page.waitForTimeout(550);
    s = await state();
    check("보스 방에서 0초: 감속 연출(바로 결과 화면이 아님)", s.phase === "ending" && !s.result, { phase: s.phase, result: s.result });
    await page.waitForTimeout(1400);
    s = await state();
    check("보스 방에서 0초 → 결과 화면: 실패, 사유 '침식됨', 도달한 층 20", s.phase === "result" && s.result && s.resultText.indexOf("실패") === 0 && s.resultText.indexOf("침식됨") !== -1 && s.resultText.indexOf("도달한 층 20 / 20") !== -1, s.resultText);
    await shoot("result_eroded_boss");
    let record = await page.evaluate(async function () { const { loadRecords } = await import("/src/record.js"); return loadRecords().characters.sword; });
    check("기록: 클리어 여부, 도달한 층, 끝났을 때 남은 시간", record.runs === 1 && record.clears === 0 && record.bossFails === 1 && record.lastRun.win === false && record.lastRun.floor === 20 && record.lastRun.timeLeft === 0 && record.lastRun.failedIn === "boss", record);

    // ── 8) 새 판: 탑에서 시계 0 ──
    console.log("8) 탑에서 시계 0");
    await page.keyboard.press("KeyR");
    await page.waitForTimeout(600);
    s = await state();
    check("R: 새 판은 시작 로비에서(시계 300초, 퍼크와 돈 없음)", s.phase === "lobby" && s.stage === "start" && Math.round(s.time) === 300 && s.perks === 0 && s.money === 0 && !s.result, { phase: s.phase, time: s.time, perks: s.perks, money: s.money });
    await standAt(spots.mainGate.x, spots.mainGate.z);
    await pressE();
    await waitTransition();
    await goRoom(7, "normal");
    await page.evaluate(async function () {
      const { addLoot } = await import("/src/progress.js");
      const { game } = await import("/src/state.js");
      for (let i = 0; i < 20; i++) addLoot(10, "silver", null);
      game.time = 0.4;
    });
    await page.waitForTimeout(2000);
    s = await state();
    check("탑에서 0초 → 정비소 없이 결과 화면: 실패, 사유 '침식됨', 도달한 층 7", s.phase === "result" && s.result && s.resultText.indexOf("침식됨") !== -1 && s.resultText.indexOf("탑 7 / 20층에서") !== -1 && s.resultText.indexOf("도전 못 함") !== -1, s.resultText);
    check("탑에서 실패하면 번 재화는 돈이 되지 않음", s.money === 0 && s.loot === 200, { money: s.money, loot: s.loot });
    await shoot("result_eroded_tower");
    record = await page.evaluate(async function () { const { loadRecords } = await import("/src/record.js"); return loadRecords().characters.sword; });
    check("기록: 탑에서 침식된 판", record.runs === 2 && record.eroded === 1 && record.lastRun.floor === 7 && record.lastRun.failedIn === "tower", record);

    // ── 9) 새 판: 개발자 모드로 탑을 건너뛰고 보스 처치 ──
    console.log("9) 보스 처치");
    await page.keyboard.press("KeyR");
    await page.waitForTimeout(600);
    const jumpInLobby = await page.evaluate(async function () { const { jumpToFloor } = await import("/src/run.js"); return jumpToFloor(10); });
    check("층 이동은 시작 로비에서는 못 씀", jumpInLobby === false);
    await standAt(spots.mainGate.x, spots.mainGate.z);
    await pressE();
    await waitTransition();
    await killAll();
    s = await state();
    check("(준비) 1층의 퍼크 3택이 떠 있음", s.shop && s.picking);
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
