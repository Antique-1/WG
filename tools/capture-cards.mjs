// ─────────────────────────────────────────────
// 퍼크 카드 화면 캡처 (게임 코드가 아닙니다)
//
//   node tools/capture-cards.mjs   → docs/style/compare/card_*.png
//
// 상인 창의 퍼크 카드를 정해 둔 상태로 띄워 찍습니다(선택지는 shop.js의 debugOffer로 정합니다)
//   card_grades.png         일반 / 레어 / 전설(전설은 세트 3단계를 달성하는 카드: 금색 상자, 금빛 스윕)
//   card_mythic_crack.png   신화의 등장 연출: 균열(네온이 켜지기 전)
//   card_mythic_flash.png   신화의 등장 연출: 섬광
//   card_mythic.png         신화(세트 6단계를 달성하는 카드) + 강화 카드 + 이미 가진 선택지를 바꾸는 카드
//   card_lobby_hud.png      로비의 HUD(왼쪽 아래 선택지 목록의 세트 진행도, 오른쪽 아래 지갑, 위쪽의 다음 목적지)
// 카드나 상인 창, 로비 HUD의 겉모습을 고친 뒤에 돌립니다
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const PORT = 5196;
mkdirSync(OUT_DIR, { recursive: true });
const server = await createServer({ root: ROOT, logLevel: "error", server: { port: PORT, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] });
const errors = [];
try {
  const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })).newPage();
  page.on("pageerror", function (error) { errors.push(String(error)); });
  await page.goto("http://localhost:" + PORT + "/", { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  const shoot = async function (name) {
    const file = path.join(OUT_DIR, name + ".png");
    await page.screenshot({ path: file, type: "png" });
    console.log("저장:", path.relative(ROOT, file));
  };
  // 파밍 후의 로비에서 선택지를 몇 개 쥔 상태를 만듭니다: 강타 0개, 회피 3개, 집념 2개, 연타 5개
  await page.evaluate(async function () {
    const { game } = await import("/src/state.js");
    const { perkById, takePerk } = await import("/src/perk.js");
    const { openLobby } = await import("/src/lobby.js");
    const { openShop } = await import("/src/shop.js");
    game.lobbyStage = "after";
    game.exchanged = true;
    game.money = 500;
    game.rerollTickets = 2;
    game.stones = 2;
    openLobby({ onExit: function () {} });
    for (const pick of [["nimble", 0], ["lightFoot", 1], ["rollCounter", 0], ["leeway", 1], ["callus", 0], ["quickHands", 1], ["chainCut", 2], ["shockwave", 0], ["wideCut", 0], ["flurry", 1]]) takePerk(perkById(pick[0]), pick[1]);
    game.paused = true;
    openShop(function () {});
  });
  const offer = async function (list) {
    await page.evaluate(async function (items) {
      const { debugOffer } = await import("/src/shop.js");
      debugOffer(items);
    }, list);
  };
  await offer([{ id: "sharpen", rarity: 0 }, { id: "momentum", rarity: 1 }, { id: "lastStand", rarity: 2 }]);
  await page.waitForTimeout(2350);   // 점등이 끝나고 전설의 금빛 스윕이 지나가는 때
  await shoot("card_grades");
  await offer([{ id: "quicken", rarity: 3 }, { id: "weaponUp", rarity: 2 }, { id: "rollCounter", rarity: 1 }]);
  await page.waitForTimeout(430);
  await shoot("card_mythic_crack");
  await page.waitForTimeout(540);
  await shoot("card_mythic_flash");
  await page.waitForTimeout(2300);
  await shoot("card_mythic");
  // 로비의 HUD: 상인 창을 닫고 찍습니다
  await page.evaluate(async function () {
    const { closeShop } = await import("/src/shop.js");
    const { game } = await import("/src/state.js");
    const { player } = await import("/src/player.js");
    closeShop();
    game.paused = false;
    player.position.set(0, 0, 8);
  });
  await page.waitForTimeout(1200);
  await shoot("card_lobby_hud");
} finally {
  await browser.close();
  await server.close();
}
console.log(errors.length ? "페이지 오류 " + errors.length + "건: " + errors.join(" | ") : "페이지 오류 0건");
