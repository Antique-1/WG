// ─────────────────────────────────────────────
// HUD 화면 캡처 (게임 코드가 아닙니다)
//
// HUD의 겉모습을 고치기 전과 후를 견줄 화면을 찍어 docs/style/compare/에 저장합니다.
//   node tools/capture-hud.mjs before   → hud_<장면>_before.png
//   node tools/capture-hud.mjs after    → hud_<장면>_after.png
// 장면
//   farm_start                        방에 들어선 순간: 문이 닫혀 있고 문 옆의 화로가 꺼져 있습니다
//   farm_blue, farm_teal, farm_green  탑의 세 바이옴: 경험치 막대가 조금 차 있고 문이 열려 있습니다(문 안의 방 종류 아이콘, 문 뒤 방의 색으로 켜진 화로)
//   danger                            남은 시간이 위기(30초 이하)이고 방금 맞은 순간(시계의 피격 연출)
//   boss                              보스전(보스 체력 막대)
//   lobby                             로비(왼쪽 아래의 선택지 목록과 툴팁, 위쪽의 다음 목적지)
// 방법은 tools/capture-frames.mjs와 같습니다: Vite 개발 서버를 이 안에서 띄우고, 설치돼 있는 크롬을 화면 없이 실행해
// 페이지 안에서 게임의 모듈을 직접 불러 장면을 맞춥니다. 문 뒤의 방 종류는 정해 둡니다(room.js의 setDoorKinds)
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const TAG = process.argv[2] || "after";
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
  await page.addInitScript(seedRandom, 20261122);
  await page.goto("http://localhost:" + PORT + "/", { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  const shoot = async function (scene) {
    const file = path.join(OUT_DIR, "hud_" + scene + "_" + TAG + ".png");
    await page.screenshot({ path: file, type: "png" });
    console.log("저장:", path.relative(ROOT, file));
  };

  // 탑의 방 하나를 그 층으로 열고, 경험치를 조금 넣고(레벨이 오르지 않을 만큼: 오르면 방이 끝날 때 3택 창이 떠서 HUD를 가립니다), 몹을 치워 문을 엽니다
  const farm = async function (floor, keepEnemies) {
    await page.evaluate(async function (args) {
      const { game, room } = await import("/src/state.js");
      const { startRun } = await import("/src/run.js");
      const { startFloor } = await import("/src/floor.js");
      const { clearEnemies } = await import("/src/enemy.js");
      const { addXp } = await import("/src/progress.js");
      const { setDoorKinds } = await import("/src/room.js");
      const { player } = await import("/src/player.js");
      const { mouse } = await import("/src/input.js");
      window.__reseed(20261122);
      if (args.first) startRun("sword");
      game.floor = args.floor;
      startFloor("normal");
      setDoorKinds(["elite", "gold"]);
      if (!args.keepEnemies) clearEnemies();   // 몹이 없으면 방이 클리어되어 문이 열립니다
      game.time = 150;
      player.position.set(0, 0, -room.halfH + 7);
      player.rotation.y = 0;
      mouse.ndc.set(0, 0);
      if (args.first) {
        const at = player.position;
        for (let i = 0; i < 12; i++) addXp(1, "small", at);
        for (let i = 0; i < 3; i++) addXp(5, "mid", at);
      }
    }, { floor: floor, first: floor === 1, keepEnemies: keepEnemies === true });
    await page.waitForTimeout(keepEnemies ? 500 : 3200);   // 문이 열리고, 경험치 막대로 날아가는 아이콘이 다 들어갈 때까지
  };
  // 방에 들어선 순간: 몹이 남아 있어서 문이 닫혀 있고, 문 옆의 화로는 꺼져 있고, 방 종류 아이콘도 아직 없습니다
  await farm(1, true);
  await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.paused = true; });
  await page.waitForTimeout(300);
  await shoot("farm_start");
  await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.paused = false; });
  await farm(1);
  await shoot("farm_blue");
  await farm(12);
  await shoot("farm_teal");
  await farm(22);
  await shoot("farm_green");

  // 위기 + 방금 맞은 순간
  await page.evaluate(async function () {
    const { game } = await import("/src/state.js");
    game.time = 24;
  });
  await page.waitForTimeout(700);
  await page.evaluate(async function () {
    const { game } = await import("/src/state.js");
    game.time -= 4;
    game.hitLossAmount = 4;
    game.hitLossSeq += 1;       // 시계가 피격 연출(번쩍임, 떨어지는 조각, "-4s")을 냅니다
  });
  await page.waitForTimeout(160);
  await shoot("danger");

  // 보스전
  await page.evaluate(async function () {
    const { startBoss } = await import("/src/run.js");
    const { game } = await import("/src/state.js");
    startBoss();
    game.paused = true;
  });
  await page.waitForTimeout(1500);
  await shoot("boss");

  // 로비: 선택지를 몇 개 쥐고(목록과 툴팁이 보이게) 파밍 후의 로비를 엽니다
  await page.evaluate(async function () {
    const { game } = await import("/src/state.js");
    const { newRun } = await import("/src/run.js");
    const { perkById, takePerk } = await import("/src/perk.js");
    const { player } = await import("/src/player.js");
    newRun();
    for (const pick of [["quickHands", 1], ["chainCut", 2], ["shockwave", 0], ["sharpen", 3], ["nimble", 1], ["callus", 2]]) takePerk(perkById(pick[0]), pick[1]);
    player.position.set(-3, 0, 6);
  });
  await page.waitForTimeout(1500);
  const icon = page.locator("#perkList .perkFamily").first();   // 계열 이름의 설명(세트 보너스). 2026-12-04: 가진 퍼크의 한 글자 칸은 없앴습니다
  if (await icon.count()) await icon.hover();
  await page.waitForTimeout(400);
  await shoot("lobby");
} finally {
  await browser.close();
  await server.close();
}
console.log(errors.length ? "페이지 오류 " + errors.length + "건: " + errors.join(" | ") : "페이지 오류 0건");
