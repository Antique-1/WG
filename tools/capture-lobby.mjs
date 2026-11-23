// ─────────────────────────────────────────────
// 로비 확인 + 스크린샷 (게임 코드가 아닙니다)
//
// 한 판의 흐름(로비 → 탑 파밍 → 로비 → 보스 → 결과 → 새 판)을 실제 페이지에서 끝까지 돌려 보며
// 단계마다 상태를 확인하고, 로비의 화면을 docs/lobby/에 찍습니다.
//
//   npm run lobbyshots            → docs/lobby/lobby_v1_*.png
//   npm run lobbyshots -- v2      → 판 번호를 바꿔서 찍습니다(로비의 겉모습을 바꾸기 전과 후를 견줄 때)
//
// 방법은 tools/capture-frames.mjs와 같습니다: Vite 개발 서버를 스크립트 안에서 띄우고, Playwright로 설치돼 있는 크롬을
// 화면 없이 실행합니다. 캐릭터는 자리를 직접 옮겨 놓고, 시설은 실제로 E 키를 눌러서 엽니다(버튼도 실제로 누릅니다).
// 마지막에 "확인" 줄이 전부 통과인지와 페이지 오류가 0건인지를 봅니다
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "lobby");
const VERSION = process.argv[2] || "v1";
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
      const file = "lobby_" + VERSION + "_" + name + ".png";
      await page.screenshot({ path: path.join(OUT_DIR, file), type: "png" });
      console.log("저장:", path.relative(ROOT, path.join(OUT_DIR, file)));
    };
    // 게임 상태를 읽습니다
    const state = function () {
      return page.evaluate(async function () {
        const { game, room, enemies } = await import("/src/state.js");
        const shown = function (id) { const el = document.getElementById(id); return !!el && getComputedStyle(el).display !== "none" && el.getBoundingClientRect().width > 0; };
        return {
          phase: game.phase, stage: game.lobbyStage, floor: game.floor, time: Math.round(game.time), money: game.money, loot: game.lootValue,
          exchanged: game.exchanged, paused: game.paused, character: game.character, perks: Object.keys(game.perks).length,
          toast: game.toast, enemies: enemies.length, roomW: room.halfW * 2, roomH: room.halfH * 2,
          clock: shown("clockArea"), goal: shown("lobbyGoal") ? document.getElementById("lobbyGoal").textContent : null,
          bag: document.getElementById("bagArea").classList.contains("show"),
          perkList: shown("perkList"), hints: Number(getComputedStyle(document.getElementById("hintList")).opacity) > 0.01,
          select: document.getElementById("select").classList.contains("show"),
          shop: document.getElementById("shop").classList.contains("show"),
          confirm: document.getElementById("lobbyConfirm").classList.contains("show"),
          result: document.getElementById("result").classList.contains("show"),
          fade: Number(document.getElementById("fade").style.opacity || 0),
        };
      });
    };
    // 캐릭터를 시설 앞에 세웁니다(시설의 가로 자리 x, 벽에서 조금 떨어진 자리)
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
    // 시설과 문 앞에서 E가 닿는 자리(lobby.js가 알려 줍니다. 배치가 바뀌어도 이 도구는 고치지 않아도 됩니다)
    const spots = await page.evaluate(async function () {
      const { lobbySpots } = await import("/src/lobby.js");
      return lobbySpots();
    });

    // ── 1) 판 시작 전의 로비 ──
    console.log("1) 판 시작 전의 로비");
    let s = await state();
    check("게임을 켜면 로비(판 시작 전)", s.phase === "lobby" && s.stage === "start", { phase: s.phase, stage: s.stage });
    check("로비의 크기: 가로 30, 세로는 홀 24 + 통로 8", s.roomW === 30 && s.roomH === 32, [s.roomW, s.roomH]);
    const spawnStart = await position();
    check("판 시작 전: 캐릭터는 홀 아래쪽 가운데에 나타남", Math.abs(spawnStart.x) < 0.5 && spawnStart.z > 10 && spawnStart.z < 14.5, spawnStart);
    check("시계는 숨고 다음 목적지가 보임(판의 시계 240초)", !s.clock && s.goal === "1층부터 · 240초", { clock: s.clock, goal: s.goal });
    check("가방은 숨고 선택지 목록이 보임", !s.bag && s.perkList && !s.hints, { bag: s.bag, perkList: s.perkList, hints: s.hints });
    await shoot("start");

    await standAt(spots.merchant.x, spots.merchant.z);
    await pressE();
    s = await state();
    check("판 시작 전: 상인은 비활성(창이 열리지 않음)", !s.shop && s.toast.indexOf("아직 돈이 없습니다") === 0, s.toast);

    await standAt(spots.character.x, spots.character.z);
    await shoot("start_prompt");
    await pressE();
    s = await state();
    check("판 시작 전: 캐릭터 교체 창이 열리고 캐릭터가 멈춤", s.select && s.paused, { select: s.select, paused: s.paused });
    await shoot("character");
    await page.locator("#selectClose").click();
    await page.waitForTimeout(200);
    s = await state();
    check("닫기를 누르면 창이 닫히고 다시 움직임", !s.select && !s.paused);

    // 허수아비: 앞에 서서 마우스를 허수아비에 대고 2초 동안 누르고 있습니다(실제 공격)
    const dummySpot = await page.evaluate(async function () {
      const { lobbySpots } = await import("/src/lobby.js");
      const { camera } = await import("/src/scene.js");
      const { player } = await import("/src/player.js");
      const d = lobbySpots().dummy;
      // 먼저 때리는 자리에 서고(카메라가 따라옵니다), 그 뒤에 허수아비가 화면의 어디에 있는지 잽니다
      return { x: d.x, z: d.z, targetX: d.targetX, targetZ: d.targetZ };
    });
    await standAt(dummySpot.x, dummySpot.z);
    await page.waitForTimeout(700);
    Object.assign(dummySpot, await page.evaluate(async function (d) {
      const { camera } = await import("/src/scene.js");
      const { player } = await import("/src/player.js");
      const p = player.position.clone().set(d.targetX, 1, d.targetZ).project(camera);
      return { sx: (p.x + 1) / 2 * window.innerWidth, sy: (1 - p.y) / 2 * window.innerHeight };
    }, dummySpot));
    await page.mouse.move(dummySpot.sx, dummySpot.sy);
    await page.waitForTimeout(150);
    await page.mouse.down();
    await page.waitForTimeout(2000);
    await page.mouse.up();
    await page.waitForTimeout(300);
    const meterNow = await page.evaluate(async function () {
      const { dummyMeter } = await import("/src/lobby.js");
      const { getDamage, getAttackInterval } = await import("/src/progress.js");
      const { enemies } = await import("/src/state.js");
      return Object.assign(dummyMeter(), { expected: getDamage() / getAttackInterval(), enemies: enemies.length });
    });
    check("로비에서 공격: 허수아비가 맞고 초당 피해가 나옴(기대값의 ±15%)", meterNow.total > 0 && Math.abs(meterNow.dps / meterNow.expected - 1) < 0.15 && meterNow.enemies === 1,
      { text: meterNow.text, dps: Math.round(meterNow.dps), expected: Math.round(meterNow.expected) });

    // 보스 판정: "보스가 빈틈일 때 피해 증가" 선택지(빈틈 노리기)를 쥐고 허수아비를 때리면 빈틈일 때의 초당 피해가 더 높아야 합니다
    await page.waitForTimeout(3300);   // 앞의 측정이 끝나기를 기다립니다(3초 동안 때리지 않으면 새로 잽니다)
    const gapPerk = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { perkById, takePerk, describePerk } = await import("/src/perk.js");
      const rarity = 2;   // 등급 번호(0 일반 ~ 3 신화). 2 = 전설
      takePerk(perkById("exploit"), rarity);
      return CONFIG.base.rarities[rarity].name + " " + perkById("exploit").name + ": " + describePerk(perkById("exploit"), rarity);
    });
    await page.mouse.down();
    await page.waitForTimeout(12000);
    await page.mouse.up();
    await page.waitForTimeout(200);
    const gapMeter = await page.evaluate(async function () {
      const { dummyMeter } = await import("/src/lobby.js");
      const { game } = await import("/src/state.js");
      const m = dummyMeter();
      delete game.perks.exploit;   // 확인이 끝났으니 돌려놓습니다
      return m;
    });
    check("허수아비는 보스 판정: 빈틈 조건 선택지가 빈틈일 때만 발동(빈틈의 초당 피해가 더 높음)", gapMeter.gapTime > 1.5 && gapMeter.gapDps > gapMeter.openDps * 1.2,
      { perk: gapPerk, openDps: Math.round(gapMeter.openDps), gapDps: Math.round(gapMeter.gapDps), openTime: Math.round(gapMeter.openTime * 10) / 10, gapTime: Math.round(gapMeter.gapTime * 10) / 10 });
    await shoot("dummy_gap");

    // 통로 양옆의 벽 덩어리: 안에 세워도 밖으로 밀려납니다
    await standAt(-10, -12);
    const pushed = await position();
    check("통로 양옆의 벽은 몸이 막힘", pushed.z > -8.2 || pushed.x > -5.2, pushed);

    await standAt(spots.guide.x, spots.guide.z);
    await pressE();
    s = await state();
    check("안내판 → 게임 설명 창이 열리고 캐릭터가 멈춤", s.confirm && s.paused, { confirm: s.confirm, paused: s.paused });
    await shoot("guide");
    await page.locator("#lobbyGuideClose").click();
    await page.waitForTimeout(200);
    s = await state();
    check("닫기 → 창이 닫히고 다시 움직임", !s.confirm && !s.paused);

    await standAt(spots.bossGate.x, spots.bossGate.z);
    await pressE();
    s = await state();
    check("판 시작 전: 보스 문은 봉인(안내만 뜸)", s.phase === "lobby" && !s.paused && s.toast.indexOf("아직 봉인되어 있습니다") === 0, s.toast);
    await shoot("start_bossgate");
    await shoot("dummy");
    await standAt(3, 10);   // 구르기는 홀의 넓은 곳에서 확인합니다(통로는 좁습니다)
    const beforeRoll = await position();
    await page.keyboard.down("KeyA");
    await page.keyboard.press("Space");
    await page.waitForTimeout(450);
    await page.keyboard.up("KeyA");
    const afterRoll = await position();
    check("로비에서 구르기: 걷는 것보다 멀리 움직임", beforeRoll.x - afterRoll.x > 3.2, { moved: Math.round((beforeRoll.x - afterRoll.x) * 10) / 10 });

    await standAt(spots.towerGate.x, spots.towerGate.z);
    await pressE();
    s = await state();
    check("탑 입구를 쓰면 화면이 어두워지는 동안 로비에 멈춰 있음", s.phase === "lobby" && s.paused && s.fade > 0, { phase: s.phase, paused: s.paused, fade: Math.round(s.fade * 100) / 100 });
    await page.waitForTimeout(280);
    s = await state();
    const towerTitle = (await page.locator("#stageTitle").innerText()).split("\n").join(" / ");
    check("어두워진 사이에 탑으로 바뀌고 장소의 이름이 뜸(밝아질 때까지 타이머는 멈춤)", s.phase === "farming" && s.paused && s.time === 240 && towerTitle.indexOf("탑 1층") === 0,
      { phase: s.phase, paused: s.paused, time: s.time, title: towerTitle });
    await shoot("enter_tower");
    await page.waitForTimeout(700);
    s = await state();
    check("탑 입구(판 시작 전) → 탑 1층 파밍(시계 240초에서 시작)", s.phase === "farming" && s.floor === 1 && s.time >= 238 && s.time <= 240, { phase: s.phase, floor: s.floor, time: s.time });
    check("파밍 HUD: 시계와 조작 안내, 가방이 보이고 목적지는 숨음", s.clock && s.hints && s.bag && s.goal === null && !s.perkList, { clock: s.clock, hints: s.hints, bag: s.bag, goal: s.goal });

    // 탑의 문: 몹을 다 치우면 문이 열리고, 열린 문에 들어가면 다음 층이 됩니다
    // (2026-11-22에 문 안내 문구를 지우다 이 처리가 같이 지워진 적이 있어서 넣은 확인입니다)
    const doorWalk = await page.evaluate(async function () {
      const { game, room } = await import("/src/state.js");
      const { clearEnemies } = await import("/src/enemy.js");
      const { player } = await import("/src/player.js");
      const hiddenAtStart = room.doors.every(function (door) { return door.label.visible === false; });   // 문이 닫혀 있는 동안 팻말은 숨어 있습니다
      clearEnemies();
      await new Promise(function (resolve) { setTimeout(resolve, 400); });   // 방이 클리어되어 문이 열릴 때까지
      const before = { floor: game.floor, cleared: game.cleared, doors: room.doors.length, signsHiddenAtStart: hiddenAtStart,
        signsShownWhenOpen: room.doors.every(function (door) { return door.label.visible === true; }) };
      player.position.set(room.doors[0].x, 0, room.doors[0].z + 0.3);
      await new Promise(function (resolve) { setTimeout(resolve, 400); });
      return { before: before, floor: game.floor, phase: game.phase, time: Math.round(game.time) };
    });
    check("탑: 방 종류 아이콘은 문이 열릴 때 나타남(그전에는 숨김)", doorWalk.before.signsHiddenAtStart && doorWalk.before.signsShownWhenOpen, doorWalk.before);
    check("탑: 방을 클리어하고 열린 문에 들어가면 다음 층", doorWalk.before.cleared && doorWalk.floor === doorWalk.before.floor + 1 && doorWalk.phase === "farming", doorWalk);

    // 황금 상자 방과 침식 제단 방: 들어서면 문이 닫혀 있고, 상자를 열거나 제단을 쓰고 나오면 열립니다
    const centerRooms = await page.evaluate(async function () {
      const { game, room } = await import("/src/state.js");
      const { startFloor } = await import("/src/floor.js");
      const { hitChest } = await import("/src/chest.js");
      const { getChestHits } = await import("/src/progress.js");
      const { player } = await import("/src/player.js");
      const wait = function (ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); };
      const open = function () { return room.doors.every(function (door) { return door.look.open.visible; }); };
      const result = {};
      // 이 확인이 번 것(상자의 재화)은 끝나고 되돌립니다(뒤의 확인들이 돈을 셉니다)
      const { collectAllDrops } = await import("/src/drop.js");
      const kept = { value: game.lootValue, count: game.lootCount, kinds: Object.assign({}, game.lootKinds), stones: game.stones, time: game.time, floor: game.floor };
      startFloor("gold");
      await wait(400);
      result.goldClosedAtStart = !open() && !game.cleared;
      for (let i = 0; i < getChestHits(); i++) hitChest(player.position);
      await wait(1500);   // 다 때린 뒤 열릴 때까지 조금 기다립니다
      result.goldOpenAfterChest = open() && game.cleared;
      startFloor("altar");
      await wait(400);
      result.altarClosedAtStart = !open() && !game.cleared;
      player.position.set(0, 0, 0);   // 제단에 닿습니다 → 창이 열립니다
      await wait(400);
      result.altarWindow = document.getElementById("altar").classList.contains("show");
      document.getElementById("altarClose").click();   // 바치지 않고 나가기
      await wait(400);
      result.altarOpenAfterUse = open() && game.cleared;
      collectAllDrops();
      game.lootValue = kept.value;
      game.lootCount = kept.count;
      game.lootKinds = kept.kinds;
      game.lootPickups.length = 0;
      game.stones = kept.stones;
      game.time = kept.time;
      game.floor = kept.floor;
      return result;
    });
    check("황금 상자 방: 상자를 열어야 문이 열림", centerRooms.goldClosedAtStart && centerRooms.goldOpenAfterChest, centerRooms);
    check("침식 제단 방: 제단을 쓰고 나와야 문이 열림(바치지 않아도)", centerRooms.altarClosedAtStart && centerRooms.altarWindow && centerRooms.altarOpenAfterUse, centerRooms);

    // 귀환 계단(조기 귀환, 2026-11-23): 방을 끝내야 열리고, 걸어 들어가서는 발동하지 않고, 계단 앞에서 E를 눌러야 귀환합니다
    const stairs = await page.evaluate(async function () {
      const { game, room } = await import("/src/state.js");
      const { startFloor } = await import("/src/floor.js");
      const { clearEnemies } = await import("/src/enemy.js");
      const { tryReturn } = await import("/src/run.js");
      const { player } = await import("/src/player.js");
      const wait = function (ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); };
      const result = {};
      game.floor = 12;
      startFloor("normal");
      await wait(300);
      player.position.set(0, 0, room.halfH - 0.9);   // 계단 바로 앞
      await wait(300);
      result.closedInFight = !!room.stairs && !room.stairs.open;
      result.blockedInFight = tryReturn() === false && game.phase === "farming";   // 전투 중에는 못 씁니다
      clearEnemies();
      await wait(600);
      result.openAfterClear = room.stairs.open && game.cleared;
      result.noWalkIn = game.phase === "farming";     // 계단 앞에 서 있기만 해서는 귀환하지 않습니다
      result.labelNear = room.stairs.labelKey;
      player.position.set(0, 0, 0);                   // 계단에서 먼 자리
      await wait(300);
      result.labelFar = room.stairs.labelKey;
      result.blockedWhenFar = tryReturn() === false && game.phase === "farming";
      return result;
    });
    check("귀환 계단: 전투 중에는 닫혀 있고 쓸 수 없음", stairs.closedInFight && stairs.blockedInFight, stairs);
    check("귀환 계단: 방을 끝내면 문과 같이 열림(걸어 들어가서는 발동하지 않음)", stairs.openAfterClear && stairs.noWalkIn, stairs);
    check("귀환 계단의 팻말: '보스전 N초', 계단 앞에서는 '[E] 귀환'이 붙음(멀면 E가 듣지 않음)",
      /^보스전 \d+초$/.test(stairs.labelFar) && /^\[E\] 귀환 · 보스전 \d+초$/.test(stairs.labelNear) && stairs.blockedWhenFar,
      { near: stairs.labelNear, far: stairs.labelFar });

    // ── 2) 파밍이 끝나고 로비로(귀환 계단으로 끝냅니다: 12층에서 62.8초를 남기고) ──
    console.log("2) 조기 귀환 → 로비");
    await page.evaluate(async function () {
      const { game, room } = await import("/src/state.js");
      const { addLoot } = await import("/src/progress.js");
      const { player } = await import("/src/player.js");
      // 재화를 조금 주운 것으로 해 둡니다(동 30, 은 20, 금 6 = 값 530)
      for (let i = 0; i < 30; i++) addLoot(1, "copper", null);
      for (let i = 0; i < 20; i++) addLoot(10, "silver", null);
      for (let i = 0; i < 6; i++) addLoot(50, "gold", null);
      game.rerollTickets = 1;
      game.time = 62.8;
      player.position.set(0, 0, room.halfH - 0.9);   // 계단 앞
    });
    await page.waitForTimeout(300);
    await shoot("return_stairs");
    await page.keyboard.press("KeyE");   // 실제로 E를 눌러 귀환합니다
    await page.waitForTimeout(120);
    s = await state();
    const ended = await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      return { end: game.farmEnd, time: game.time };
    });
    check("계단 앞에서 E → 시계가 멈추고 넘어가는 연출(ending). 남은 시간은 소수점을 버린 62초로 보존됨",
      s.phase === "ending" && ended.end.returned && ended.end.floor === 12 && ended.end.timeLeft === 62 && ended.time === 62, ended);
    await page.waitForTimeout(1500);
    s = await state();
    check("연출이 끝나면 로비(파밍 후)이고 화면이 다시 밝음", s.phase === "lobby" && s.stage === "after" && s.fade === 0, { phase: s.phase, stage: s.stage, fade: s.fade });
    check("로비에 들어서면 재화가 연출보다 먼저 한 번에 돈이 됨(가방 HUD는 사라짐)", s.money === 530 && s.exchanged && !s.bag, { money: s.money, bag: s.bag });

    // 결산 연출(tally.js): 화면이 밝아지면 시작해서 조작을 잠그고, 가진 돈 표시는 총액 확정에서 오릅니다
    const tally = function () {
      return page.evaluate(async function () {
        const { game } = await import("/src/state.js");
        const { tallyActive, tallyStage } = await import("/src/tally.js");
        return {
          active: tallyActive(), stage: tallyStage(), paused: game.paused, hidden: game.moneyHidden, money: game.money,
          wallet: document.getElementById("lobbyWallet").innerText.split("\n")[0],
          layer: getComputedStyle(document.getElementById("tallyLayer")).display !== "none",
        };
      });
    };
    const waitTally = async function (done, limit) {
      for (let i = 0; i < limit / 50; i++) {
        const now = await tally();
        if (done(now)) return now;
        await page.waitForTimeout(50);
      }
      return tally();
    };
    let t = await waitTally(function (now) { return now.stage === "sell" || now.stage === "gap"; }, 6000);
    check("결산 연출: 판매 중에는 조작이 잠기고 가진 돈 표시는 아직 예전 값(실제 돈은 이미 최종값)", t.active && t.paused && t.layer && t.wallet === "돈 0" && t.money === 530 && t.hidden === 530, t);
    await shoot("tally");
    t = await waitTally(function (now) { return !now.active; }, 12000);
    check("결산 연출이 끝나면 조작이 풀리고 가진 돈 표시가 최종값", !t.active && !t.paused && !t.layer && t.wallet === "돈 530" && t.hidden === 0, t);
    // 건너뛰기: 스페이스 두 번이면 바로 끝난 상태이고 금액은 같습니다(연출만 다시 틀어 봅니다: 돈 75를 미리 주고 그만큼의 연출을 시작)
    await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const { startTally } = await import("/src/tally.js");
      game.money += 75;
      startTally({ counts: { copper: 5, silver: 2, gold: 1 }, value: 75 });
    });
    await waitTally(function (now) { return now.stage !== "wait"; }, 3000);
    await page.keyboard.press("Space");
    t = await tally();
    const afterOne = t.active;
    await page.keyboard.press("Space");
    await page.waitForTimeout(100);
    t = await tally();
    const rolled = await page.evaluate(async function () { const { game } = await import("/src/state.js"); return game.roll > 0; });
    check("결산 연출 건너뛰기: 한 번은 빨리 감기, 두 번이면 바로 끝(금액은 같고 캐릭터가 구르지 않음)", afterOne && !t.active && !t.paused && t.wallet === "돈 605" && t.money === 605 && !rolled, { afterOne: afterOne, t: t, rolled: rolled });
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.money -= 75; });
    s = await state();   // 연출이 끝난 뒤의 상태로 다시 읽습니다(연출 중에는 멈춤 상태라 다음 목적지가 숨어 있습니다)
    check("시계는 숨고 다음 목적지는 보스 + 남은 시간(귀환할 때 남긴 62초. 로비에서는 흐르지 않음)", !s.clock && s.goal === "다음: 보스 · 남은 시간 62초" && s.time === 62, { clock: s.clock, goal: s.goal, time: s.time });
    const spawnAfter = await position();
    check("파밍 후: 캐릭터는 탑 입구(계단 위)에 나타남", Math.abs(spawnAfter.x) < 0.5 && spawnAfter.z > 14.5, spawnAfter);
    await page.waitForTimeout(600);
    await shoot("after");

    await standAt(spots.character.x, spots.character.z);
    await pressE();
    s = await state();
    check("파밍 후: 캐릭터 교체는 잠김", !s.select && s.toast.indexOf("캐릭터 교체는 판을 시작하기 전에만") === 0, s.toast);

    await standAt(spots.towerGate.x, spots.towerGate.z);
    await pressE();
    s = await state();
    check("파밍 후: 탑 입구는 잠김(안내만 뜸)", s.phase === "lobby" && s.toast.indexOf("탑에는 한 판에 한 번만") === 0, s.toast);

    await standAt(spots.merchant.x, spots.merchant.z);
    await pressE();
    s = await state();
    check("상인 → 선택지 창이 열림", s.shop && s.paused, { shop: s.shop });
    await page.waitForTimeout(300);
    await shoot("merchant");
    const names = function () { return page.locator("#shop .pc .pcName").allTextContents(); };
    const before = await names();
    await page.locator("#shopStart").click();
    await page.waitForTimeout(200);
    await pressE();
    await page.waitForTimeout(300);
    const again = await names();
    check("창을 닫았다 열어도 나와 있던 선택지가 그대로(공짜 다시 뽑기 없음)", before.join() === again.join() && before.length === 3, { before: before, again: again });
    // 카드를 누릅니다. 등장 연출이 끝나기 전의 클릭은 건너뛰기라서(고르지 않음), 연출이 끝날 때까지 기다렸다가 누릅니다
    await page.waitForTimeout(2600);
    await page.locator("#shop .pc").first().click();
    await page.waitForTimeout(500);   // 고른 뒤 다음 선택지가 나올 때까지
    await page.waitForTimeout(300);
    s = await state();
    check("하나를 고르면 돈 50을 쓰고 선택지를 가짐", s.money === 480 && s.perks === 1, { money: s.money, perks: s.perks });

    // 무기 강화석(2026-11-22): 상인 창에 강화석 줄이 나오고, 쓰면 무기 단계가 오르고, 팔면 돈이 됩니다
    await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      game.stones = 3;
    });
    await page.locator("#shopStart").click();   // 닫았다 다시 열어 강화석 줄이 나오게 합니다
    await page.waitForTimeout(200);
    await pressE();
    const stoneState = function () {
      return page.evaluate(async function () {
        const { game } = await import("/src/state.js");
        const { getWeaponStage } = await import("/src/progress.js");
        const row = document.querySelector("#shop .stoneRow");
        return { stones: game.stones, stage: getWeaponStage(), money: game.money, row: row ? row.innerText.split(/\s+/).join(" ") : null };
      });
    };
    const stone0 = await stoneState();
    check("상인 창에 무기 강화석 줄이 나옴", stone0.row !== null && stone0.row.indexOf("3개") >= 0 && stone0.row.indexOf("판매 +50") >= 0, stone0.row);
    await page.locator("#stoneUse").click();
    await page.waitForTimeout(150);
    const stone1 = await stoneState();
    check("강화석 사용: 1개 줄고 무기 단계가 1 ~ 3 오름", stone1.stones === 2 && stone1.stage - stone0.stage >= 1 && stone1.stage - stone0.stage <= 3 && stone1.money === stone0.money, { stage: stone0.stage + " → " + stone1.stage, row: stone1.row });
    await page.waitForTimeout(600);
    await shoot("merchant_stone");
    await page.locator("#stoneSell").click();
    await page.waitForTimeout(150);
    const stone2 = await stoneState();
    check("강화석 판매: 1개 줄고 돈 +50", stone2.stones === 1 && stone2.money === stone1.money + 50 && stone2.stage === stone1.stage, { money: stone1.money + " → " + stone2.money });
    await page.locator("#shopStart").click();
    await page.waitForTimeout(200);

    await standAt(spots.bossGate.x, spots.bossGate.z);
    await pressE();
    await page.waitForTimeout(420);
    const bossTitle = (await page.locator("#stageTitle").innerText()).split("\n").join(" / ");
    s = await state();
    check("보스 방에 들어갈 때도 장소의 이름이 뜸(남은 시간 62초)", s.phase === "boss" && bossTitle.indexOf("보스") === 0 && bossTitle.indexOf("남은 시간 62초") > 0, { title: bossTitle });
    await shoot("enter_boss");
    await page.waitForTimeout(600);
    s = await state();
    check("보스 문(파밍 후) → 보스전. 시계는 귀환할 때 남긴 62초에서 이어서 흐름(더하는 값 없음)", s.phase === "boss" && s.enemies === 1 && s.time >= 60 && s.time <= 62, { phase: s.phase, enemies: s.enemies, time: s.time });
    check("보스전 HUD: 시계와 조작 안내가 보이고 목적지와 가방은 숨음", s.clock && s.hints && s.goal === null && !s.bag, { clock: s.clock, hints: s.hints, goal: s.goal, bag: s.bag });

    // ── 3) 결과와 새 판 ──
    console.log("3) 결과 → 새 판");
    await page.evaluate(async function () {
      const { loseTime } = await import("/src/timer.js");
      loseTime(9999);
    });
    await page.waitForTimeout(300);
    s = await state();
    check("보스전 타이머 0 → 결과 화면", s.phase === "result" && s.result, s.phase);
    const resultInfo = await page.evaluate(async function () {
      const { loadRecords } = await import("/src/record.js");
      const { game } = await import("/src/state.js");
      return { body: document.getElementById("resultBody").innerText, last: loadRecords().characters[game.character].lastRun, returns: loadRecords().characters[game.character].returns };
    });
    check("결과 화면과 기록에 귀환한 층과 그때 남은 시간(= 보스전 시작 시간)이 남음",
      resultInfo.body.indexOf("12층에서 귀환 · 남은 시간 62초로 보스전 시작") >= 0 &&
      resultInfo.last && resultInfo.last.boss === "fail" && resultInfo.last.returned && resultInfo.last.returnFloor === 12 && resultInfo.last.returnTime === 62 && resultInfo.returns === 1,
      { last: resultInfo.last, returns: resultInfo.returns });
    await shoot("result");
    await page.keyboard.press("KeyR");
    await page.waitForTimeout(500);
    s = await state();
    check("R → 새 판은 다시 첫 로비(돈, 선택지, 재화가 처음 상태)", s.phase === "lobby" && s.stage === "start" && s.money === 0 && s.perks === 0 && s.loot === 0 && !s.result && s.goal === "1층부터 · 240초" && s.time === 240,
      { phase: s.phase, stage: s.stage, money: s.money, perks: s.perks, loot: s.loot });

    // ── 3-2) 파밍 중에 시계가 0: 판 실패("침식됨"). 로비와 보스전 없이 바로 결과 화면 ──
    console.log("3-2) 파밍 중 시계 0 → 판 실패");
    await page.evaluate(async function () {
      const { startRun } = await import("/src/run.js");
      const { game } = await import("/src/state.js");
      const { clearEnemies } = await import("/src/enemy.js");
      const { addLoot } = await import("/src/progress.js");
      const { loseTime } = await import("/src/timer.js");
      startRun("sword");
      clearEnemies();
      game.floor = 7;
      for (let i = 0; i < 12; i++) addLoot(10, "silver", null);   // 번 재화(값 120)는 사라져야 합니다
      loseTime(9999);
    });
    await page.waitForTimeout(120);
    s = await state();
    check("파밍 중 시계 0 → 넘어가는 연출(ending)", s.phase === "ending" && s.time === 0, { phase: s.phase, time: s.time });
    await page.waitForTimeout(1700);
    s = await state();
    const eroded = await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const { loadRecords } = await import("/src/record.js");
      const mine = loadRecords().characters[game.character];
      return { end: game.farmEnd, body: document.getElementById("resultBody").innerText, title: document.getElementById("resultTitle").innerText,
        last: mine.lastRun, erodedCount: mine.eroded, records: document.getElementById("resultRecords").innerText };
    });
    check("판 실패: 로비와 보스전 없이 바로 결과 화면(사유 '침식됨', 도달한 층). 번 재화는 돈이 되지 않음",
      s.phase === "result" && s.result && s.fade === 0 && s.money === 0 && !s.exchanged && eroded.title === "실패" &&
      eroded.body.indexOf("침식됨") >= 0 && eroded.body.indexOf("7층") >= 0 && eroded.end && !eroded.end.returned,
      { phase: s.phase, money: s.money, body: eroded.body.split("\n").slice(0, 2) });
    check("기록: 보스 도전은 '도전 못 함'으로 구분되고 침식된 판으로 셈",
      eroded.last && eroded.last.boss === "none" && !eroded.last.returned && eroded.erodedCount === 1 && eroded.body.indexOf("도전 못 함") >= 0,
      { last: eroded.last, eroded: eroded.erodedCount, records: eroded.records });
    await shoot("eroded");
    await page.keyboard.press("KeyR");
    await page.waitForTimeout(500);
    s = await state();
    check("R → 다시 첫 로비(시계가 240초로 돌아옴)", s.phase === "lobby" && s.stage === "start" && s.time === 240 && !s.result, { phase: s.phase, time: s.time });

    // ── 4) 개발자 모드(devmode.js): 파밍 건너뛰기, 돈과 강화석 바꾸기 ──
    console.log("4) 개발자 모드");
    await page.keyboard.press("Backquote");
    await page.waitForTimeout(200);
    await page.locator("#devSkip").click();
    await page.waitForTimeout(1800);
    s = await state();
    check("개발자 모드: 판 시작 전 로비에서 파밍 건너뛰기 → 파밍 후 로비(시계는 가득 찬 그대로)", s.phase === "lobby" && s.stage === "after" && !s.paused && s.goal === "다음: 보스 · 남은 시간 240초", { phase: s.phase, stage: s.stage, paused: s.paused, goal: s.goal });
    await page.locator("#devMoney").fill("300");
    await page.locator("#devStones").fill("4");
    await page.locator("#devTickets").fill("2");
    const dev = await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      return { money: game.money, stones: game.stones, tickets: game.rerollTickets };
    });
    check("개발자 모드: 적은 값으로 돈, 무기 강화석, 리롤권이 바뀜", dev.money === 300 && dev.stones === 4 && dev.tickets === 2, dev);
    await page.evaluate(async function () {
      const { openShop } = await import("/src/shop.js");
      const { game } = await import("/src/state.js");
      game.paused = true;
      openShop(function () { game.paused = false; });
    });
    await page.locator("#devMoney").fill("150");
    await page.waitForTimeout(200);
    const shopText = await page.locator("#shop .money").innerText();
    const cards = await page.locator("#shop .pc").count();
    check("개발자 모드: 상인 창이 열려 있어도 바꾼 돈이 바로 반영됨", shopText.indexOf("150") >= 0 && cards === 3, { shopText: shopText, cards: cards });
    await shoot("devmode");
  } finally {
    await browser.close();
    await server.close();
  }
  const failed = checks.filter(function (c) { return !c.ok; });
  console.log("확인 " + checks.length + "건 중 실패 " + failed.length + "건");
  if (errors.length > 0) {
    console.log("페이지 오류 " + errors.length + "건:");
    for (const error of errors) console.log("  " + error);
  } else {
    console.log("페이지 오류 0건");
  }
  if (failed.length > 0 || errors.length > 0) process.exitCode = 1;
}

main();
