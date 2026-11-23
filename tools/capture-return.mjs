// ─────────────────────────────────────────────
// 조기 귀환의 화면 캡처 (게임 코드가 아닙니다)
//
// 귀환 계단과 그 뒤의 표시를 찍어 docs/style/compare/return_*.png로 저장합니다.
//   node tools/capture-return.mjs
// 장면
//   return_closed   방에 들어선 순간: 몹이 남아 있어 문과 귀환 계단이 닫혀 있습니다(덮개)
//   return_open     방을 끝낸 뒤: 계단이 열리고 팻말에 "보스전 +N초"
//   return_prompt   계단 앞에 섰을 때: 팻말에 "[E] 귀환"이 붙습니다
//   return_arrow    문 쪽(방 위쪽)에 있을 때: 화면 밖의 계단을 화면 아래쪽의 화살표가 가리킵니다
//   return_teal     다른 바이옴(청록)에서의 계단
//   return_tally    귀환한 뒤 로비의 결산 연출: "남긴 시간 N초 → 보스전 +N초"
//   return_tally_stone  그 아래에 강화석 안내가 이어질 때(두 줄)
//   return_goal     로비 위쪽의 다음 목적지: "다음: 보스 · 제한 시간 N초"
//   return_only     재화 없이 귀환했을 때: 결산은 생략되고 남긴 시간 안내만 나옵니다
//   return_result   결과 화면의 귀환 기록 줄
// 방법은 tools/capture-hud.mjs와 같습니다: Vite 개발 서버를 이 안에서 띄우고, 설치돼 있는 크롬을 화면 없이 실행해
// 페이지 안에서 게임의 모듈을 직접 불러 장면을 맞춥니다. 귀환은 실제로 E 키를 눌러서 합니다
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const PORT = 5197;

function seedRandom(seed) {
  let a = seed >>> 0;
  Math.random = function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  window.__reseed = function (value) { a = value >>> 0; };
}

mkdirSync(OUT_DIR, { recursive: true });
const server = await createServer({ root: ROOT, logLevel: "error", server: { port: PORT, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] });
const errors = [];
try {
  const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })).newPage();
  page.on("pageerror", function (error) { errors.push(String(error)); });
  await page.addInitScript(seedRandom, 20261123);
  await page.goto("http://localhost:" + PORT + "/", { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  const shoot = async function (scene) {
    const file = path.join(OUT_DIR, "return_" + scene + ".png");
    await page.screenshot({ path: file, type: "png" });
    console.log("저장:", path.relative(ROOT, file));
  };

  // 탑의 방 하나를 그 층으로 엽니다. clear면 몹을 치워 문과 계단을 엽니다. 캐릭터는 방 아래쪽에서 back칸 떨어진 자리에 세웁니다
  const farm = async function (options) {
    await page.evaluate(async function (args) {
      const { game, room } = await import("/src/state.js");
      const { startRun } = await import("/src/run.js");
      const { startFloor } = await import("/src/floor.js");
      const { clearEnemies } = await import("/src/enemy.js");
      const { addLoot, addStone } = await import("/src/progress.js");
      const { setDoorKinds } = await import("/src/room.js");
      const { player } = await import("/src/player.js");
      const { mouse } = await import("/src/input.js");
      window.__reseed(20261123);
      if (args.first) startRun("sword");
      game.floor = args.floor;
      startFloor("normal");
      setDoorKinds(["elite", "normal"]);
      if (args.clear) clearEnemies();   // 몹이 없으면 방이 클리어되어 문과 계단이 열립니다
      game.time = args.time;
      player.position.set(args.x || 0, 0, args.top ? -room.halfH + 5 : room.halfH - args.back);
      player.rotation.y = 0;
      mouse.ndc.set(0, 0);
      if (args.loot) {
        const at = player.position;
        for (let i = 0; i < 24; i++) addLoot(1, "copper", at);
        for (let i = 0; i < 6; i++) addLoot(10, "silver", at);
        addLoot(50, "gold", at);
        for (let i = 0; i < (args.stones || 0); i++) addStone(at);
      }
    }, options);
  };
  const pause = function (on) {
    return page.evaluate(async function (value) { const { game } = await import("/src/state.js"); game.paused = value; }, on);
  };
  // 결산 연출이 그 구간에 들어설 때까지 기다립니다
  const waitStage = async function (name, extra) {
    for (let i = 0; i < 200; i++) {
      const stage = await page.evaluate(async function () { const { tallyStage } = await import("/src/tally.js"); return tallyStage(); });
      if (stage === name) break;
      await page.waitForTimeout(25);
    }
    await page.waitForTimeout(extra || 0);
  };
  const waitTallyEnd = async function () {
    for (let i = 0; i < 400; i++) {
      const active = await page.evaluate(async function () { const { tallyActive } = await import("/src/tally.js"); return tallyActive(); });
      if (!active) break;
      await page.waitForTimeout(50);
    }
  };

  // 1) 닫힌 계단: 방에 들어선 순간(몹이 남아 있음)
  await farm({ first: true, floor: 1, clear: false, time: 172, back: 5 });
  await pause(true);
  await page.waitForTimeout(500);
  await shoot("closed");
  await pause(false);

  // 2) 열린 계단과 팻말(조금 떨어진 자리) → 3) 계단 앞("[E] 귀환")
  await farm({ floor: 1, clear: true, time: 142.6, back: 5, loot: true, stones: 2 });
  await page.waitForTimeout(3200);   // 문과 계단이 다 켜지고, 가방으로 날아가는 아이콘이 다 들어갈 때까지
  await shoot("open");
  await page.evaluate(async function () {
    const { room } = await import("/src/state.js");
    const { player } = await import("/src/player.js");
    player.position.set(0.8, 0, room.halfH - 0.9);
  });
  await page.waitForTimeout(900);
  await shoot("prompt");

  // 4) 문 쪽에 있을 때: 화면 밖의 계단을 가리키는 화살표
  await page.evaluate(async function () {
    const { room } = await import("/src/state.js");
    const { player } = await import("/src/player.js");
    player.position.set(-3, 0, -room.halfH + 5);
  });
  await page.waitForTimeout(1500);
  await shoot("arrow");

  // 5) 다른 바이옴(청록. 12층)
  await farm({ floor: 12, clear: true, time: 96.2, back: 4.5 });
  await page.waitForTimeout(2200);
  await shoot("teal");

  // 6) 실제로 E를 눌러 귀환합니다 → 로비의 결산 연출(남긴 시간 안내, 강화석 안내)과 다음 목적지
  await page.evaluate(async function () {
    const { game, room } = await import("/src/state.js");
    const { player } = await import("/src/player.js");
    player.position.set(0, 0, room.halfH - 0.9);
    game.time = 62.8;
  });
  await page.waitForTimeout(300);
  await page.keyboard.press("KeyE");
  await waitStage("carry", 330);
  await shoot("tally");
  await waitStage("stone", 330);
  await shoot("tally_stone");
  await waitTallyEnd();
  await page.waitForTimeout(1600);   // 보스 문의 봉인이 풀릴 때까지
  await shoot("goal");
  const carried = await page.evaluate(async function () {
    const { game } = await import("/src/state.js");
    return { carried: game.carriedTime, farmEnd: game.farmEnd, goal: document.getElementById("lobbyGoal").textContent };
  });
  console.log("귀환 결과:", JSON.stringify(carried));

  // 7) 결과 화면의 귀환 기록 줄: 보스전을 시작하고 바로 시간을 끝냅니다
  await page.evaluate(async function () {
    const { startBoss } = await import("/src/run.js");
    const { loseTime } = await import("/src/timer.js");
    startBoss();
    loseTime(9999);
  });
  await page.waitForTimeout(500);
  await shoot("result");

  // 8) 재화 없이 귀환했을 때: 결산은 생략되고 남긴 시간 안내만
  await farm({ first: true, floor: 1, clear: true, time: 150.4, back: 0.9 });
  await page.waitForTimeout(600);
  await page.keyboard.press("KeyE");
  await waitStage("carry", 330);
  await shoot("only");
} finally {
  await browser.close();
  await server.close();
}
console.log(errors.length ? "페이지 오류 " + errors.length + "건: " + errors.join(" | ") : "페이지 오류 0건");
