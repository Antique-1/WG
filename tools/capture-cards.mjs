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
//   card_reveal_common.png  등장 장면의 연속 사진(0.1초 간격): 일반 카드, 전체 연출(안쪽 면이 네온과 같이 깜빡이며 밝아진 뒤 내용이 위에서 아래로)
//   card_reveal_mythic.png  등장 장면의 연속 사진: 신화 카드, 전체 연출(균열 → 흔들림 → 섬광 → 점등 → 내용)
//   card_reveal_quick.png   등장 장면의 연속 사진: 일반 카드, 짧은 연출(이어서 나오는 3장. 밝아지기만)
//   연속 사진은 기다렸다 찍지 않고 애니메이션을 멈춘 뒤 정확한 시각으로 옮겨 놓고 찍습니다(찍는 데 걸리는 시간 때문에 박자가 밀리지 않게)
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
    const { openShopDraw } = await import("/src/shop.js");
    game.lobbyStage = "after";
    game.gateUnsealed = true;   // 대문이 이미 열린 정비소(상인은 시계에 남은 시간으로 삽니다. 새 판의 300초 그대로)
    openLobby({ onExit: function () {} });
    for (const pick of [["nimble", 0], ["nimble", 1], ["rollCounter", 0], ["rage", 1], ["callus", 0], ["quickHands", 1], ["chainCut", 2], ["shockwave", 0], ["magicBlade", 0], ["chainLightning", 0], ["flurry", 1]]) takePerk(perkById(pick[0]), pick[1]);
    game.paused = true;
    openShopDraw(function () {});   // 상점 창을 거치지 않고 뽑기의 3택 창을 바로 엽니다(2026-11-27. B-2단계부터 상인은 상점 창을 먼저 엽니다)
  });
  const offer = async function (list, mode) {
    await page.evaluate(async function (args) {
      const { debugOffer } = await import("/src/shop.js");
      debugOffer(args.items, args.mode);
    }, { items: list, mode: mode || "full" });
  };
  // 등장 장면의 연속 사진: 선택지를 띄우고, 상인 창의 애니메이션을 전부 멈춘 뒤 시각마다 그 순간으로 옮겨 놓고 cardIndex번째 카드를 찍어 한 장에 모읍니다
  const sequence = async function (name, title, list, mode, cardIndex, times) {
    await offer(list, mode);
    const frames = [];
    for (const t of times) {
      await page.evaluate(function (ms) {
        for (const animation of document.getAnimations()) {
          const target = animation.effect && animation.effect.target;
          if (!target || !target.closest || !target.closest("#shop")) continue;
          animation.pause();
          animation.currentTime = ms;
        }
      }, t * 1000);
      const box = await page.locator("#shop .pc").nth(cardIndex).boundingBox();
      const shot = await page.screenshot({ type: "png", clip: { x: box.x - 18, y: box.y - 12, width: box.width + 36, height: box.height + 44 } });
      frames.push({ t: t, data: shot.toString("base64") });
    }
    const sheet = await page.context().newPage();
    await sheet.setViewportSize({ width: 1640, height: 100 });   // 높이는 내용만큼만(fullPage로 찍습니다)
    let html = "<body style='margin:0;padding:16px;background:#0d0f12;color:#e9edf2;font:15px sans-serif'><div style='margin:0 0 12px;font-size:17px;font-weight:700'>" + title + "</div><div style='display:flex;flex-wrap:wrap;gap:8px'>";
    for (const frame of frames) html += "<div style='text-align:center'><img style='width:220px;display:block' src='data:image/png;base64," + frame.data + "'><div style='padding:4px 0 8px'>" + frame.t.toFixed(1) + "초</div></div>";
    await sheet.setContent(html + "</div></body>");
    await sheet.waitForTimeout(200);
    const file = path.join(OUT_DIR, name + ".png");
    await sheet.screenshot({ path: file, type: "png", fullPage: true });
    await sheet.close();
    console.log("저장:", path.relative(ROOT, file));
  };
  const steps = function (from, to) {
    const list = [];
    for (let i = Math.round(from * 10); i <= Math.round(to * 10); i++) list.push(i / 10);
    return list;
  };
  await offer([{ id: "sharpen", rarity: 0 }, { id: "closeCall", rarity: 1 }, { id: "lastStand", rarity: 2 }]);
  await page.waitForTimeout(2350);   // 점등이 끝나고 전설의 금빛 스윕이 지나가는 때
  await shoot("card_grades");
  await offer([{ id: "magicBlade", rarity: 3 }, { id: "chainLightning", rarity: 2 }, { id: "rift", rarity: 1 }]);
  await page.waitForTimeout(430);
  await shoot("card_mythic_crack");
  await page.waitForTimeout(540);
  await shoot("card_mythic_flash");
  await page.waitForTimeout(2300);
  await shoot("card_mythic");
  // 소환 계열(D-2단계): 그림자 펫(간판), 대신 맞기(효과문이 가장 긴 카드), 연계. 글이 카드 안에 다 들어가는지 봅니다
  await page.evaluate(async function () {
    const { game } = await import("/src/state.js");
    const { perkById, takePerk } = await import("/src/perk.js");
    takePerk(perkById("shadowPet"), 0);
    takePerk(perkById("petGuard"), 0);
  });
  await offer([{ id: "shadowPet", rarity: 2 }, { id: "petGuard", rarity: 1 }, { id: "petLink", rarity: 0 }]);
  await page.waitForTimeout(2600);
  await shoot("card_summon");
  // 등장 장면의 연속 사진
  const commons = [{ id: "sharpen", rarity: 0 }, { id: "closeCall", rarity: 1 }, { id: "lastStand", rarity: 2 }];
  await sequence("card_reveal_common", "일반 카드 · 전체 연출(창을 열고 처음 나오는 3장)", commons, "full", 0, steps(0, 1.2));
  await sequence("card_reveal_mythic", "신화 카드 · 전체 연출(균열 → 흔들림 → 섬광 → 1.0초에 점등 → 내용)", [{ id: "magicBlade", rarity: 3 }, { id: "chainLightning", rarity: 2 }, { id: "rift", rarity: 1 }], "full", 0, [0, 0.5].concat(steps(0.9, 2.0)));
  await sequence("card_reveal_quick", "일반 카드 · 짧은 연출(이어서 나오는 3장)", commons, "quick", 0, steps(0, 0.6));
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
