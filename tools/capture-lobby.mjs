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
    const pressE = async function () {
      await page.keyboard.press("KeyE");
      await page.waitForTimeout(250);
    };
    const spots = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const f = CONFIG.lobby.facilities;
      const z = -CONFIG.lobby.size.h / 2 + 2.6;
      return { exchange: { x: f.exchange.x, z: z }, merchant: { x: f.merchant.x, z: z }, character: { x: f.character.x, z: z }, exit: { x: f.exit.x, z: -CONFIG.lobby.size.h / 2 + 1.0 } };
    });

    // ── 1) 판 시작 전의 로비 ──
    console.log("1) 판 시작 전의 로비");
    let s = await state();
    check("게임을 켜면 로비(판 시작 전)", s.phase === "lobby" && s.stage === "start", { phase: s.phase, stage: s.stage });
    check("로비의 크기는 config의 lobby.size", s.roomW === 20 && s.roomH === 13, [s.roomW, s.roomH]);
    check("시계는 숨고 다음 목적지가 보임", !s.clock && s.goal === "1층부터", { clock: s.clock, goal: s.goal });
    check("가방은 숨고 선택지 목록이 보임", !s.bag && s.perkList && !s.hints, { bag: s.bag, perkList: s.perkList, hints: s.hints });
    await shoot("start");

    await standAt(spots.exchange.x, spots.exchange.z);
    await pressE();
    s = await state();
    check("판 시작 전: 환전소는 비활성(안내만 뜸)", s.money === 0 && !s.exchanged && s.toast.indexOf("환전할 재화가 없습니다") === 0, s.toast);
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
      const { CONFIG } = await import("/src/config.js");
      const { camera } = await import("/src/scene.js");
      const { player } = await import("/src/player.js");
      const d = CONFIG.lobby.dummy;
      const p = player.position.clone().set(d.x, 1, d.z).project(camera);   // 허수아비가 화면의 어디에 있는지
      return { x: d.x, z: d.z, sx: (p.x + 1) / 2 * window.innerWidth, sy: (1 - p.y) / 2 * window.innerHeight };
    });
    await standAt(dummySpot.x - 1.6, dummySpot.z + 0.4);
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
    await shoot("dummy");
    const position = function () {
      return page.evaluate(async function () { const { player } = await import("/src/player.js"); return { x: player.position.x, z: player.position.z }; });
    };
    const beforeRoll = await position();
    await page.keyboard.down("KeyA");
    await page.keyboard.press("Space");
    await page.waitForTimeout(450);
    await page.keyboard.up("KeyA");
    const afterRoll = await position();
    check("로비에서 구르기: 걷는 것보다 멀리 움직임", beforeRoll.x - afterRoll.x > 3.2, { moved: Math.round((beforeRoll.x - afterRoll.x) * 10) / 10 });

    await standAt(spots.exit.x, spots.exit.z);
    await pressE();
    s = await state();
    check("출구를 쓰면 화면이 어두워지는 동안 로비에 멈춰 있음", s.phase === "lobby" && s.paused && s.fade > 0, { phase: s.phase, paused: s.paused, fade: Math.round(s.fade * 100) / 100 });
    await page.waitForTimeout(280);
    s = await state();
    const towerTitle = (await page.locator("#stageTitle").innerText()).split("\n").join(" / ");
    check("어두워진 사이에 탑으로 바뀌고 장소의 이름이 뜸(밝아질 때까지 타이머는 멈춤)", s.phase === "farming" && s.paused && s.time === 180 && towerTitle.indexOf("탑 1층") === 0,
      { phase: s.phase, paused: s.paused, time: s.time, title: towerTitle });
    await shoot("enter_tower");
    await page.waitForTimeout(700);
    s = await state();
    check("출구(판 시작 전) → 탑 1층 파밍", s.phase === "farming" && s.floor === 1 && s.time >= 178, { phase: s.phase, floor: s.floor, time: s.time });
    check("파밍 HUD: 시계와 조작 안내, 가방이 보이고 목적지는 숨음", s.clock && s.hints && s.bag && s.goal === null && !s.perkList, { clock: s.clock, hints: s.hints, bag: s.bag, goal: s.goal });

    // ── 2) 파밍이 끝나고 로비로 ──
    console.log("2) 파밍 종료 → 로비");
    await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const { addLoot } = await import("/src/progress.js");
      const { clearEnemies } = await import("/src/enemy.js");
      const { loseTime } = await import("/src/timer.js");
      clearEnemies();
      // 재화를 조금 주운 것으로 해 둡니다(동 30, 은 20, 금 6 = 값 530)
      for (let i = 0; i < 30; i++) addLoot(1, "copper", null);
      for (let i = 0; i < 20; i++) addLoot(10, "silver", null);
      for (let i = 0; i < 6; i++) addLoot(50, "gold", null);
      game.rerollTickets = 1;
      game.floor = 12;
      loseTime(9999);
    });
    await page.waitForTimeout(120);
    s = await state();
    check("타이머 0 → 넘어가는 연출(ending)", s.phase === "ending", s.phase);
    await page.waitForTimeout(1500);
    s = await state();
    check("연출이 끝나면 로비(파밍 후)이고 화면이 다시 밝음", s.phase === "lobby" && s.stage === "after" && s.fade === 0, { phase: s.phase, stage: s.stage, fade: s.fade });
    check("돈은 아직 0이고 재화가 가방에 남아 있음", s.money === 0 && s.loot === 530 && s.bag, { money: s.money, loot: s.loot, bag: s.bag });
    check("시계는 숨고 다음 목적지는 보스", !s.clock && s.goal === "다음: 보스", { clock: s.clock, goal: s.goal });
    await page.waitForTimeout(3500);   // 가방으로 날아가는 아이콘이 다 들어갈 때까지
    await shoot("after");

    await standAt(spots.character.x, spots.character.z);
    await pressE();
    s = await state();
    check("파밍 후: 캐릭터 교체는 잠김", !s.select && s.toast.indexOf("캐릭터 교체는 판을 시작하기 전에만") === 0, s.toast);

    await standAt(spots.exit.x, spots.exit.z);
    await pressE();
    s = await state();
    check("환전하지 않고 출구 → 확인 창", s.confirm && s.paused && s.phase === "lobby", { confirm: s.confirm, paused: s.paused });
    await shoot("exit_confirm");
    await page.locator("#lobbyStay").click();
    await page.waitForTimeout(200);
    s = await state();
    check("돌아가기 → 로비에 그대로", !s.confirm && !s.paused && s.phase === "lobby");

    await standAt(spots.exchange.x, spots.exchange.z);
    await pressE();
    await page.waitForTimeout(500);
    s = await state();
    check("환전소 → 재화가 돈이 되고 가방이 사라짐", s.money === 530 && s.exchanged && !s.bag, { money: s.money, bag: s.bag, toast: s.toast });
    await pressE();
    s = await state();
    check("다시 환전할 수 없음", s.money === 530 && s.toast === "이미 환전했습니다", s.toast);

    await standAt(spots.merchant.x, spots.merchant.z);
    await pressE();
    s = await state();
    check("상인 → 선택지 창이 열림", s.shop && s.paused, { shop: s.shop });
    await page.waitForTimeout(300);
    await shoot("merchant");
    const names = function () { return page.locator("#shop .card strong").allTextContents(); };
    const before = await names();
    await page.locator("#shopStart").click();
    await page.waitForTimeout(200);
    await pressE();
    await page.waitForTimeout(300);
    const again = await names();
    check("창을 닫았다 열어도 나와 있던 선택지가 그대로(공짜 다시 뽑기 없음)", before.join() === again.join() && before.length === 3, { before: before, again: again });
    await page.locator("#shop .card").first().click();
    await page.waitForTimeout(300);
    s = await state();
    check("하나를 고르면 돈 50을 쓰고 선택지를 가짐", s.money === 480 && s.perks === 1, { money: s.money, perks: s.perks });
    await page.locator("#shopStart").click();
    await page.waitForTimeout(200);

    await standAt(spots.exit.x, spots.exit.z);
    await pressE();
    await page.waitForTimeout(420);
    const bossTitle = (await page.locator("#stageTitle").innerText()).split("\n").join(" / ");
    s = await state();
    check("보스 방에 들어갈 때도 장소의 이름이 뜸", s.phase === "boss" && bossTitle.indexOf("보스") === 0, { title: bossTitle });
    await shoot("enter_boss");
    await page.waitForTimeout(600);
    s = await state();
    check("출구(파밍 후) → 보스전(확인 창 없이)", s.phase === "boss" && s.enemies === 1 && s.time >= 59, { phase: s.phase, enemies: s.enemies, time: s.time });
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
    await page.keyboard.press("KeyR");
    await page.waitForTimeout(500);
    s = await state();
    check("R → 새 판은 다시 첫 로비(돈, 선택지, 재화가 처음 상태)", s.phase === "lobby" && s.stage === "start" && s.money === 0 && s.perks === 0 && s.loot === 0 && !s.result && s.goal === "1층부터",
      { phase: s.phase, stage: s.stage, money: s.money, perks: s.perks, loot: s.loot });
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
