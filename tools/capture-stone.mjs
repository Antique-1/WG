// ─────────────────────────────────────────────
// 퍼크 카드의 석판 질감 후보: 화면과 "바꾸는 순간에 틀이 비지 않는지"(게임 코드가 아닙니다. 2026-11-30)
//
//   node tools/capture-stone.mjs [꼬리표]   → docs/style/compare/stone_*_<꼬리표>.png
//
// 후보 다섯(지금 / 약하게 / 중간 / 강하게 / 큰 붓. CONFIG.ui.perkCard.stoneCandidates)을 등급 넷(일반, 레어, 전설, 신화)의 카드로 두 화면에서 찍습니다.
//   정비소의 퍼크 뽑기(상인의 3택 창)와 탑의 보상 화면(레벨업 3택). 등급 넷을 한 번에 보려고 카드를 4장 띄웁니다
//   (탑에서는 유물 "넓은 시야"가 있을 때의 진짜 배치이고, 정비소의 뽑기는 게임에서 3장이라 4장은 비교용입니다. 카드 한 장의 모습은 같습니다)
//   stone_<lobby | tower>_<후보>_<꼬리표>.png  화면 한 장씩
//   stone_sheet_<꼬리표>.png                   후보 다섯을 위에서 아래로(왼쪽 = 정비소의 뽑기, 오른쪽 = 탑의 보상)
//   stone_near_<꼬리표>.png                    레어 카드 한 장을 두 배로 크게(그림의 원래 크기에 가깝게) 후보 다섯을 나란히
// 재는 것
//   바꾸는 순간: 개발자 모드의 "석판 질감" 버튼을 실제로 눌러 세 바퀴 돌리는 동안 브라우저가 화면에 내보낸 프레임을 전부 받아(화면 녹화) 서로 다른 그림의 수를 셉니다.
//   움직이는 것(3D 화면, 카드의 애니메이션, 알림)을 전부 멈추거나 숨기고 재므로, 틀이 비거나 반만 그려진 프레임이 한 번이라도 나오면 후보의 수(다섯)보다 많은 그림이 나옵니다
//   유지되는지: 후보를 고른 채 다시 뽑기(리롤), 창을 닫았다 다시 열기를 해도 틀의 그림이 그대로인지
// 후보 그림이나 카드의 틀을 고치면 다시 돌립니다(지금 판은 v1)
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const TAG = process.argv[2] || "v1";
const PORT = 5196;
const IDS = ["now", "soft", "mid", "strong", "bigbrush"];
const CARDS = [{ id: "sharpen", rarity: 0 }, { id: "closeCall", rarity: 1 }, { id: "lastStand", rarity: 2 }, { id: "magicBlade", rarity: 3 }];

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const server = await createServer({ root: ROOT, logLevel: "error", server: { port: PORT, strictPort: true } });
  await server.listen();
  const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] });
  const errors = [];
  const file = function (name) { return path.join(OUT_DIR, "stone_" + name + "_" + TAG + ".png"); };
  try {
    // 화면을 여는 것부터 장면을 놓는 것까지(scale: 화면 배율. 가까이 볼 때는 2)
    const open = async function (scale) {
      const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: scale });
      const page = await context.newPage();
      page.on("pageerror", function (error) { errors.push(String(error)); });
      await page.goto("http://localhost:" + PORT + "/", { waitUntil: "networkidle" });
      await page.waitForTimeout(700);
      await page.addStyleTag({ content: "#devToggle, #devPanel { display: none !important; }" });
      const names = await page.evaluate(async function () {
        const { CONFIG } = await import("/src/config.js");
        const { preloadStoneFrames } = await import("/src/ui/perkcard.js");
        const loaded = await preloadStoneFrames();
        return { names: CONFIG.ui.perkCard.stoneCandidates.map(function (c) { return c.name; }), loaded: loaded };
      });
      return { context: context, page: page, names: names.names, loaded: names.loaded };
    };
    // 정비소의 퍼크 뽑기(상인의 3택 창)를 엽니다
    const lobbyDraw = async function (page) {
      await page.evaluate(async function () {
        const { game } = await import("/src/state.js");
        const { perkById, takePerk } = await import("/src/perk.js");
        const { openLobby } = await import("/src/lobby.js");
        const { openShopDraw } = await import("/src/shop.js");
        game.lobbyStage = "after";
        game.gateUnsealed = true;
        openLobby({ onExit: function () {} });
        for (const pick of [["nimble", 0], ["rollCounter", 0], ["rage", 1], ["quickHands", 1], ["chainCut", 2]]) takePerk(perkById(pick[0]), pick[1]);
        game.paused = true;
        openShopDraw(function () {});
      });
      await page.waitForTimeout(600);
    };
    // 탑의 보상 화면(레벨업 3택. 유물 "넓은 시야"로 4장)을 엽니다
    const towerReward = async function (page) {
      await page.evaluate(async function () {
        const { game } = await import("/src/state.js");
        const { startRun } = await import("/src/run.js");
        const { clearEnemies } = await import("/src/enemy.js");
        const { takeRelic } = await import("/src/perk.js");
        const { closeShop } = await import("/src/shop.js");
        const { openPerkReward } = await import("/src/perkpick.js");
        closeShop();
        game.paused = false;
        startRun("sword");
        clearEnemies();
        game.paused = true;
        await new Promise(function (r) { setTimeout(r, 1800); });   // 장소를 옮기는 연출이 끝나게
        takeRelic("wideView", null, "dev");
        game.picking = true;
        game.paused = true;
        openPerkReward({ kind: "level", level: 2, index: 1, total: 1 }, function () {});
      });
      await page.waitForTimeout(600);
    };
    const offer = async function (page, cards) {
      await page.evaluate(async function (list) {
        const { debugOffer } = await import("/src/perkpick.js");
        debugOffer(list, "none");
      }, cards);
      await page.waitForTimeout(1400);   // 신화의 지속 효과(불씨, 도는 빛)가 자리를 잡게
    };
    const setStone = async function (page, index) {
      return page.evaluate(async function (i) {
        const { setStoneFrame, stoneFrameName } = await import("/src/ui/perkcard.js");
        const ok = setStoneFrame(i);
        return { ok: ok, name: stoneFrameName(), source: getComputedStyle(document.querySelector("#shop .pcFrame")).borderImageSource };
      }, index);
    };
    const rowClip = async function (page) {
      const box = await page.locator("#shop .pcRow").boundingBox();
      return { x: Math.max(0, box.x - 10), y: Math.max(0, box.y - 6), width: Math.min(1920, box.width + 20), height: box.height + 6 };
    };

    // ── 1) 화면: 후보 다섯 × 등급 넷, 두 화면 ──
    const view = await open(1);
    const page = view.page;
    console.log("후보: " + view.names.join(" / ") + " · 미리 불러 둔 그림 " + view.loaded.filter(Boolean).length + " / " + view.loaded.length);
    const rows = IDS.map(function () { return {}; });
    for (const where of ["lobby", "tower"]) {
      if (where === "lobby") await lobbyDraw(page);
      else await towerReward(page);
      await offer(page, CARDS);
      for (let i = 0; i < IDS.length; i++) {
        const info = await setStone(page, i);
        await page.waitForTimeout(250);
        await page.screenshot({ path: file(where + "_" + IDS[i]), type: "png" });
        rows[i][where] = await page.screenshot({ type: "png", clip: await rowClip(page) });
        if (where === "lobby") console.log("  " + info.name + " → 틀의 그림: " + info.source.replace("http://localhost:" + PORT, ""));
      }
      await setStone(page, 0);
    }
    const sheet = await view.context.newPage();
    let html = "<style>body{margin:0;display:inline-block;background:#0d0f14;color:#e9edf2;font:15px sans-serif;padding:14px}h1{font-size:17px;margin:0 0 10px}" +
      ".g{display:grid;grid-template-columns:auto auto;gap:8px 12px;width:max-content}figure{margin:0}img{display:block;width:940px}figcaption{padding:4px 0 6px}</style>" +
      "<h1>퍼크 카드의 석판 질감 후보: 왼쪽 = 정비소의 퍼크 뽑기, 오른쪽 = 탑의 보상 화면(레벨업). 등급은 왼쪽부터 일반 · 레어 · 전설 · 신화</h1><div class=g>";
    rows.forEach(function (row, i) {
      for (const where of ["lobby", "tower"]) html += "<figure><img src=\"data:image/png;base64," + row[where].toString("base64") + "\"><figcaption>" + view.names[i] + "</figcaption></figure>";
    });
    await sheet.setContent(html + "</div>");
    const box = await sheet.locator("body").boundingBox();
    await sheet.setViewportSize({ width: Math.ceil(box.width), height: Math.ceil(box.height) });
    await sheet.locator("body").screenshot({ path: file("sheet"), type: "png" });
    await sheet.close();
    console.log("저장:", path.relative(ROOT, file("sheet")), "· 한 장씩 stone_<lobby | tower>_<" + IDS.join(" | ") + ">_" + TAG + ".png");

    // ── 2) 유지되는지: 후보를 고른 채 다시 뽑기, 닫았다 다시 열기 ──
    await lobbyDraw(page);
    const keep = await page.evaluate(async function () {
      const { setStoneFrame } = await import("/src/ui/perkcard.js");
      const { closeShop, openShopDraw } = await import("/src/shop.js");
      const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
      const source = function () { const el = document.querySelector("#shop .pcFrame"); return el ? getComputedStyle(el).borderImageSource.replace(location.origin, "") : "(카드 없음)"; };
      const out = { before: source() };
      setStoneFrame(3);
      out.picked = source();
      const reroll = Array.from(document.querySelectorAll("#shop button")).find(function (b) { return b.textContent.indexOf("다시 뽑기") >= 0; });
      out.rerollButton = !!reroll;
      if (reroll) { reroll.click(); await wait(300); }
      out.afterReroll = source();
      closeShop();
      await wait(200);
      openShopDraw(function () {});
      await wait(300);
      out.afterReopen = source();
      setStoneFrame(0);
      out.backToNow = source();
      return out;
    });
    console.log("유지: 처음 " + keep.before + " → 강하게 " + keep.picked + " → 다시 뽑기 뒤 " + keep.afterReroll + (keep.rerollButton ? "" : "(다시 뽑기 버튼을 못 찾음)") + " → 닫았다 다시 연 뒤 " + keep.afterReopen + " → 지금으로 " + keep.backToNow);

    // ── 3) 바꾸는 순간에 틀이 비는 프레임이 없는지 ──
    // 움직이는 것을 전부 멈추거나 숨깁니다(3D 화면, HUD, 알림, 카드의 애니메이션): 화면이 달라지는 까닭이 틀의 그림 하나만 남게
    await offer(page, CARDS);
    await page.addStyleTag({ content: "canvas, #toast { visibility: hidden !important; } *, *::before, *::after { animation-play-state: paused !important; transition: none !important; }" });
    await page.evaluate(function () { for (const a of document.getAnimations()) a.pause(); });
    await page.waitForTimeout(500);
    const client = await view.context.newCDPSession(page);
    const frames = [];
    client.on("Page.screencastFrame", function (event) {
      frames.push(createHash("sha1").update(event.data).digest("hex").slice(0, 8));
      client.send("Page.screencastFrameAck", { sessionId: event.sessionId }).catch(function () {});
    });
    await client.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
    await page.waitForTimeout(400);
    const labels = [];
    const stillBefore = await page.screenshot({ type: "png" });   // 누르기 전("지금")의 화면: 한 바퀴 돌아온 뒤의 "지금"과 같은지 봅니다
    await page.waitForTimeout(300);
    const baseFrames = frames.length;   // 여기까지는 누르기 전의 프레임입니다(화면을 찍는 것도 프레임을 한두 장 냅니다)
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < IDS.length; i++) {
        const name = await page.evaluate(async function () {
          document.getElementById("devStone").click();
          await new Promise(function (r) { setTimeout(r, 260); });
          return document.getElementById("devStone").textContent;
        });
        labels.push(name.replace("석판 질감: ", "").replace(" (눌러서 다음)", "") + "@" + frames.length);
      }
    }
    await page.waitForTimeout(300);
    const stillAfter = await page.screenshot({ type: "png" });
    await client.send("Page.stopScreencast");

    const all = frames.slice();   // 여기까지 받은 프레임(세는 동안 늦게 들어오는 것은 뺍니다)
    const distinct = Array.from(new Set(all));
    const pressed = Array.from(new Set(all.slice(baseFrames)));   // 누른 뒤에 나온 프레임만(녹화를 켠 순간의 첫 프레임은 뺍니다)
    console.log("바꾸는 순간: 버튼을 " + labels.length + "번 누르는 동안 화면에 나온 프레임 " + (all.length - baseFrames) + "장(한 번 누를 때 " + Math.round((all.length - baseFrames) / labels.length * 100) / 100 + "장) · 서로 다른 그림 " + pressed.length + "가지(후보는 " + IDS.length + "가지: 같으면 틀이 비거나 반만 그려진 프레임이 없었던 것)");
    // 한 바퀴 돌아온 "지금"의 화면을 누르기 전과 픽셀마다 견줍니다(다른 화소의 수와 가장 큰 차이. 0 ~ 255)
    const comparePage = await view.context.newPage();
    const same = await comparePage.evaluate(async function (pair) {
      const load = function (data) { return new Promise(function (resolve) { const image = new Image(); image.onload = function () { resolve(image); }; image.src = "data:image/png;base64," + data; }); };
      const read = async function (data) {
        const image = await load(data);
        const canvas = document.createElement("canvas");
        canvas.width = image.width; canvas.height = image.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(image, 0, 0);
        return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      };
      const a = await read(pair[0]), b = await read(pair[1]);
      let count = 0, max = 0;
      for (let i = 0; i < a.length; i += 4) {
        const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
        if (d > 0) { count += 1; if (d > max) max = d; }
      }
      return { count: count, max: max, total: a.length / 4 };
    }, [stillBefore.toString("base64"), stillAfter.toString("base64")]);
    await comparePage.close();
    console.log("  한 바퀴 돌아온 \"지금\"의 화면과 누르기 전의 화면: 다른 화소 " + same.count + "개(화면의 " + Math.round(same.count / same.total * 10000) / 100 + "%), 가장 큰 차이 " + same.max + " / 255");
    console.log("  프레임의 차례: " + all.map(function (h) { return distinct.indexOf(h); }).join(" "));
    await view.context.close();

    // ── 4) 가까이: 레어 카드 한 장을 두 배로 ──
    const near = await open(2);
    await lobbyDraw(near.page);
    await offer(near.page, [{ id: "sharpen", rarity: 0 }, { id: "closeCall", rarity: 1 }, { id: "lastStand", rarity: 2 }]);
    const shots = [];
    for (let i = 0; i < IDS.length; i++) {
      await setStone(near.page, i);
      await near.page.waitForTimeout(250);
      const card = await near.page.locator("#shop .pc").nth(1).boundingBox();
      shots.push(await near.page.screenshot({ type: "png", clip: { x: card.x - 14, y: card.y - 8, width: card.width + 28, height: card.height + 40 } }));
    }
    const sheet2 = await near.context.newPage();
    let html2 = "<style>body{margin:0;display:inline-block;background:#0d0f14;color:#e9edf2;font:15px sans-serif;padding:14px}h1{font-size:17px;margin:0 0 10px}" +
      ".g{display:grid;grid-template-columns:repeat(5,auto);gap:10px;width:max-content}figure{margin:0}img{display:block;width:352px}figcaption{padding:4px 0 6px}</style>" +
      "<h1>석판 질감 후보를 가까이서(레어 카드. 화면 배율 2배 = 그림의 원래 크기에 가깝게)</h1><div class=g>";
    shots.forEach(function (shot, i) { html2 += "<figure><img src=\"data:image/png;base64," + shot.toString("base64") + "\"><figcaption>" + near.names[i] + "</figcaption></figure>"; });
    await sheet2.setContent(html2 + "</div>");
    const box2 = await sheet2.locator("body").boundingBox();
    await sheet2.setViewportSize({ width: Math.ceil(box2.width), height: Math.ceil(box2.height) });
    await sheet2.locator("body").screenshot({ path: file("near"), type: "png" });
    console.log("저장:", path.relative(ROOT, file("near")));
    await near.context.close();

    console.log("페이지 오류 " + errors.length + "건");
    for (const error of errors) console.log("  " + error);
  } finally {
    await browser.close();
    await server.close();
  }
}

main();
