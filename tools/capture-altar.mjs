// ─────────────────────────────────────────────
// 정비소의 "시간의 제단"의 화면(게임 코드가 아닙니다. 2026-12-10)
//
//   node tools/capture-altar.mjs <꼬리표>   → docs/style/compare/altar_<꼬리표>.png
//
// 한 장에 모읍니다:
//   (1) 정비소 전체(방에 맞춘 카메라): 제단의 자리, 상인 둘을 지운 자리
//   (2) 정비소에 들어선 화면(게임의 확대)과 제단 앞에 선 화면("[E] 시간의 제단")
//   (3) 제단의 창(v3부터): 박스 셋(열었을 때 / 퍼크 뽑기를 누른 직후의 3택 창 / 시간이 모자랄 때), 퍼크 승급의 카드(누르기 전 / 점등하는 도중 / 뒤 / 시간이 모자랄 때),
//       유물 구입의 박스(사기 전 / 하나를 산 뒤)
//   (4) 같은 유물 그림을 쓰는 곳: 시작 로비의 유물 진열대의 창, 화면의 유물 줄(유물 15개. 1080p와 720p), 유물의 설명 풍선
//       v2는 "박스 → 항목 화면 셋(한 줄 목록)", v1은 박스 셋을 넣기 전의 기록입니다(둘 다 다시 찍을 수 없습니다)
// 터미널에 찍는 것: 제단의 자리와 구획 띠·시작 자리·대문과의 거리, 몸이 막히는지와 돌아서 지나가지는지, 창의 크기와 스크롤, 뽑기·승급·구입의 시간 변화, 그림을 받았는지, 그리기 호출
// **제단의 자리(lobby.facilities.timeAltar)나 모델, 창의 배치(ui/store.css의 #store.altar), 유물 그림을 고치면 다시 돌립니다**
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const TAG = process.argv[2] || "v3";
const PORT = 5192;
mkdirSync(OUT_DIR, { recursive: true });

const server = await createServer({ root: ROOT, logLevel: "error", server: { port: PORT, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] });
const errors = [];
try {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on("pageerror", function (error) { errors.push(String(error)); });
  page.on("console", function (m) { if (m.type() === "error") errors.push(m.text()); });
  await page.goto("http://localhost:" + PORT + "/?dev=0", { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);

  const shots = {};
  const grab = async function (name) { shots[name] = (await page.screenshot({ type: "png" })).toString("base64"); };

  // 정비소로(퍼크를 여럿 가진 상태: 신화 둘 = 최고 등급)
  const info = await page.evaluate(async function () {
    const { CONFIG } = await import("/src/config.js");
    const { game } = await import("/src/state.js");
    const { takePerk, perkById } = await import("/src/perk.js");
    const { openLobby, lobbySpots } = await import("/src/lobby.js");
    const { resetShop } = await import("/src/shop.js");
    const { resetPicker } = await import("/src/perkpick.js");
    const { modelInfo } = await import("/src/models.js");
    resetShop(); resetPicker();
    game.phase = "lobby"; game.lobbyStage = "after"; game.gateUnsealed = true; game.time = 146;
    for (const pick of [["magicBlade", 1], ["chainLightning", 0], ["execute", 3], ["rift", 0], ["dashSlash", 1], ["shadowPet", 2], ["nimble", 0], ["sharpen", 0], ["sharpen", 2], ["vitalSpot", 3], ["exploit", 1], ["quickHands", 0]]) {
      const perk = perkById(pick[0]);
      if (perk) takePerk(perk, pick[1]);
    }
    openLobby({ onExit: function () {} });
    const a = CONFIG.lobby.facilities.timeAltar;
    const lobby = CONFIG.lobby;
    return {
      altar: a, spawn: lobby.spawn.after, band: lobby.divider.z, bandWidth: CONFIG.env.edgeGlow.width, hall: lobby.size,
      spot: lobbySpots().timeAltar, model: modelInfo(a.model), owned: Object.keys(game.perks).length, perks: JSON.stringify(game.perks),
    };
  });
  await page.waitForTimeout(600);
  const a = info.altar;
  console.log("제단: 홀의 좌표 (" + a.x + ", " + a.z + ") · 몸이 막히는 범위 " + a.w + " × " + a.d + "칸(z " + (a.z - a.d / 2) + " ~ " + (a.z + a.d / 2) + ") · 꼬리표의 높이 " + a.labelHeight + "칸");
  console.log("  구획 띠 z " + (info.band - info.bandWidth / 2) + " ~ " + (info.band + info.bandWidth / 2) + " → 제단의 아래 변과의 틈 " + (info.band - info.bandWidth / 2 - (a.z + a.d / 2)).toFixed(1) + "칸");
  console.log("  정비소의 시작 자리 (" + info.spawn.x + ", " + info.spawn.z + ") → 제단의 앞까지 " + (info.spawn.z - (a.z + a.d / 2)).toFixed(1) + "칸 · 홀의 위쪽 벽(z " + (-info.hall.h / 2) + ")까지 제단의 뒤에서 " + (a.z - a.d / 2 + info.hall.h / 2).toFixed(1) + "칸");
  console.log("  모델: " + (info.model ? "삼각형 " + info.model.triangles + " · 재질 " + info.model.materials + " · 그림 " + info.model.textures : "못 불렀습니다(임시 모습)"));

  // (1) 정비소 전체: 화면에 담는 방식을 "방에 맞춤"으로
  await page.evaluate(async function () {
    const { game } = await import("/src/state.js");
    const scene = await import("/src/scene.js");
    const { repaintLobby } = await import("/src/lobby.js");
    game.paused = false;
    window.__framing = scene.cycleCamera("framing");
    repaintLobby();
  });
  await page.waitForTimeout(900);
  await grab("whole");
  await page.evaluate(async function () {
    const { CONFIG } = await import("/src/config.js");
    const scene = await import("/src/scene.js");
    const { repaintLobby } = await import("/src/lobby.js");
    while (CONFIG.camera.framing !== 0) scene.cycleCamera("framing");
    repaintLobby();
  });
  await page.waitForTimeout(900);
  // (2) 들어선 화면과 제단 앞
  await grab("enter");
  const stand = async function (x, z) {
    await page.evaluate(async function (p) { const { player } = await import("/src/player.js"); player.position.x = p.x; player.position.z = p.z; }, { x: x, z: z });
    await page.waitForTimeout(900);
  };
  await stand(info.spot.x, info.spot.z);
  const perf = await page.evaluate(async function () { const { renderer } = await import("/src/scene.js"); return renderer.info.render.calls; });
  await grab("near");

  // 몸이 막히는지: 제단의 아래에서 위로 2초 걸어 봅니다(가운데 / 옆으로 비껴서)
  const walk = async function (x) {
    await stand(x, info.spot.z + 1);
    await page.keyboard.down("KeyW");
    await page.waitForTimeout(1600);
    await page.keyboard.up("KeyW");
    return page.evaluate(async function () { const { player } = await import("/src/player.js"); return { x: +player.position.x.toFixed(2), z: +player.position.z.toFixed(2) }; });
  };
  const hallZ = info.spot.z - (a.z + a.d / 2 + 0.9);   // 홀의 좌표 → 방의 좌표
  const blocked = await walk(a.x);
  const passed = await walk(a.x + a.w / 2 + 0.8);
  console.log("  가운데로 걸어가면: 방의 좌표 z " + blocked.z + "에서 멈춤(제단의 앞 변 z " + (hallZ + a.z + a.d / 2).toFixed(2) + " + 캐릭터의 몸) · 옆으로 " + (a.w / 2 + 0.8).toFixed(1) + "칸 비껴 걸으면 z " + passed.z + "까지 지나감");
  console.log("  그리기 호출(제단 앞에 섰을 때): " + perf);

  // (3) 제단의 창(디렉터, 2026-12-10. v3): 첫 화면은 박스 셋. 퍼크 뽑기는 박스에서 바로 3택 창, 퍼크 승급은 카드, 유물 구입은 그림이 든 박스
  await stand(info.spot.x, info.spot.z);
  const setTime = async function (t) {
    await page.evaluate(async function (time) { const { game } = await import("/src/state.js"); const { refreshShop } = await import("/src/shop.js"); game.time = time; refreshShop(); }, t);
    await page.waitForTimeout(250);
  };
  const view = function () {
    return page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const store = document.getElementById("store"), scroll = store.querySelector(".stScroll"), slab = store.querySelector(".winSlab");
      const r = slab ? slab.getBoundingClientRect() : { left: 0, top: 0, right: 0, bottom: 0 };
      const cards = Array.from(store.querySelectorAll(".stUpCard"));
      const relicBoxes = Array.from(store.querySelectorAll(".stRelicBox"));
      const pics = Array.from(store.querySelectorAll(".relicIcon img"));
      return { open: store.classList.contains("show"), picker: document.getElementById("shop").classList.contains("show"), time: game.time,
        title: store.querySelector("h1") ? store.querySelector("h1").textContent : "", heads: Array.from(store.querySelectorAll("h2")).map(function (el) { return el.textContent; }),
        boxes: Array.from(store.querySelectorAll(".stBox")).map(function (el) { const b = el.getBoundingClientRect(); return { on: el.classList.contains("on"), off: el.classList.contains("off"), text: Array.from(el.querySelectorAll("p")).map(function (p) { return p.textContent; }).join(" / "), w: Math.round(b.width), h: Math.round(b.height), top: Math.round(b.top) }; }),
        back: !!document.getElementById("stBack"),
        cards: cards.map(function (el) { const b = el.getBoundingClientRect(); return { key: el.dataset.key, off: el.classList.contains("off"), grade: el.querySelector(".pcGrade").textContent, band: el.querySelector(".stUpBand").textContent, left: Math.round(b.left), top: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) }; }),
        relics: relicBoxes.map(function (el) { const b = el.getBoundingClientRect(); return { gone: el.classList.contains("gone"), text: el.textContent, w: Math.round(b.width), h: Math.round(b.height), left: Math.round(b.left) }; }),
        pics: pics.length, picsLoaded: pics.filter(function (i) { return i.complete && i.naturalWidth > 0; }).length, noPic: store.querySelectorAll(".relicIcon.noPic").length,
        slab: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)], scrollHeight: scroll ? scroll.scrollHeight : 0, clientHeight: scroll ? scroll.clientHeight : 0 };
    });
  };
  const logBoxes = function (v) { for (const b of v.boxes) console.log("    " + (b.on ? "[켜짐] " : "       ") + (b.off ? "[어두움] " : "") + b.text); };
  await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.time = 146; });
  await page.mouse.move(40, 40);
  await page.keyboard.press("KeyE");
  await page.waitForTimeout(1100);
  let v = await view();
  console.log("제단의 창(1920 × 1080): 열림 " + v.open + " · \"" + v.title + "\" · 첫 화면의 박스 " + v.boxes.length + "개(" + v.heads.join(" / ") + ") · 박스 " + v.boxes[0].w + " × " + v.boxes[0].h + "픽셀");
  logBoxes(v);
  await grab("menu");

  // 퍼크 뽑기: 박스를 누르면 그 자리에서 값을 내고 3택 창 → 고르면 박스 셋으로
  const t0 = v.time;
  await page.locator('#store .stBox[data-page="draw"]').click();
  await page.waitForTimeout(2600);
  v = await view();
  console.log("  퍼크 뽑기의 박스를 누르면: 남은 시간 " + t0 + " → " + v.time + "초 · 3택 창 " + v.picker + " · 제단의 창 " + v.open + "(뽑기만의 화면 없음)");
  await grab("draw");
  await page.locator("#shop .pc").first().click();
  await page.waitForTimeout(900);
  await page.mouse.move(40, 40);
  await page.waitForTimeout(200);
  v = await view();
  console.log("  하나를 고르면: 3택 창 " + v.picker + " · 제단의 창 " + v.open + " · 박스 " + v.boxes.length + "개의 화면(켜진 박스 " + (v.boxes.findIndex(function (b) { return b.on; }) + 1) + "번째) · 뒤로 버튼 " + v.back);
  // 방금 뽑은 것을 빼고 정해 둔 퍼크로 되돌립니다(화면이 한결같게)
  await page.evaluate(async function (kept) { const { game } = await import("/src/state.js"); const { refreshShop } = await import("/src/shop.js"); game.perks = JSON.parse(kept); refreshShop(); }, info.perks);

  // 시간이 모자랄 때의 첫 화면: 남은 12초(뽑기 15초는 모자라서 박스가 어둡고 눌리지 않음, 승급 10초는 됨), 유물은 다 삼
  const keptStock = await page.evaluate(async function () {
    const { game } = await import("/src/state.js"); const { refreshShop } = await import("/src/shop.js");
    const kept = JSON.stringify(game.shopRelics);
    game.time = 12; game.shopRelics = game.shopRelics.map(function () { return null; }); refreshShop();
    return kept;
  });
  await page.waitForTimeout(300);
  await page.locator('#store .stBox[data-page="draw"]').click();
  await page.waitForTimeout(300);
  await page.mouse.move(40, 40);
  await page.waitForTimeout(200);
  v = await view();
  console.log("  남은 시간 12초 · 유물을 다 샀을 때의 박스(어두운 뽑기 박스를 눌러 봄: 남은 시간 " + v.time + "초, 3택 창 " + v.picker + "):");
  logBoxes(v);
  await grab("menuShort");
  await page.evaluate(async function (stock) { const { game } = await import("/src/state.js"); const { refreshShop } = await import("/src/shop.js"); game.shopRelics = JSON.parse(stock); game.time = 146; refreshShop(); }, keptStock);
  await page.waitForTimeout(250);

  // 퍼크 승급: 카드. 누르는 즉시 승급하고 그 카드가 다음 등급으로 다시 점등
  const go = async function (id) {
    if (await page.locator("#stBack").count()) { await page.locator("#stBack").click(); await page.waitForTimeout(200); }
    await page.locator('#store .stBox[data-page="' + id + '"]').click();
    await page.waitForTimeout(350);
    await page.mouse.move(40, 40);
    await page.waitForTimeout(250);
    return view();
  };
  v = await go("up");
  const perRow = v.cards.filter(function (c) { return c.top === v.cards[0].top; }).length;
  console.log("  퍼크 승급 화면: 카드 " + v.cards.length + "장(한 줄에 " + perRow + "장, 카드 " + v.cards[0].w + " × " + v.cards[0].h + "픽셀) · 석판 y " + v.slab[1] + " ~ " + v.slab[3] +
    " · 내용의 높이 " + v.scrollHeight + " / 보이는 높이 " + v.clientHeight + (v.scrollHeight > v.clientHeight ? " → 스크롤됩니다" : " → 스크롤 없이 다 보입니다"));
  for (const c of v.cards) console.log("    " + c.key.padEnd(18) + c.grade + " · 띠 \"" + c.band + "\"" + (c.off ? " [어두움]" : ""));
  await grab("pageUp");
  const target = v.cards.find(function (c) { return !c.off; });
  await page.locator('#store .stUpCard[data-key="' + target.key + '"]').click();
  await page.mouse.move(40, 40);
  await page.waitForTimeout(140);
  await grab("pageUpIgnite");   // 점등하는 도중
  await page.waitForTimeout(1600);
  const after = await view();
  const now = after.cards.find(function (c) { return c.key === target.key; });
  console.log("  카드 \"" + target.key + "\"를 누르면: 남은 시간 " + v.time + " → " + after.time + "초 · " + target.grade + " → " + now.grade + " · 띠 \"" + now.band + "\" · 자리 그대로 " + (now.left === target.left && now.top === target.top));
  await grab("pageUpAfter");
  // 시간이 모자랄 때의 승급 화면
  await setTime(9);
  await page.mouse.move(40, 40);
  v = await view();
  console.log("  남은 9초의 승급 화면: 어두운 카드 " + v.cards.filter(function (c) { return c.off; }).length + " / " + v.cards.length + " · 띠 \"" + v.cards[0].band + "\"");
  await grab("pageUpShort");
  // 스크롤한 자리는 승급 뒤에도 그대로
  await setTime(146);
  const kept = await page.evaluate(async function () {
    const s = document.querySelector("#store .stScroll");
    s.scrollTop = Math.round((s.scrollHeight - s.clientHeight) / 2);
    const before = s.scrollTop;
    const cards = Array.from(document.querySelectorAll("#store .stUpCard:not(.off)"));
    if (cards.length) cards[cards.length - 1].click();
    await new Promise(function (r) { setTimeout(r, 200); });
    const { game } = await import("/src/state.js");
    return { before: before, after: document.querySelector("#store .stScroll").scrollTop, time: game.time };
  });
  console.log("  스크롤한 채 승급: 스크롤 " + kept.before + " → " + kept.after + " · 남은 시간 " + kept.time + "초");

  // 유물 구입: 그림이 든 정사각형 박스. 하나를 사고(샀습니다), 남은 것은 시간이 모자라게
  await setTime(60);
  v = await go("relic");
  console.log("  유물 구입 화면: 박스 " + v.relics.length + "개(" + v.relics.map(function (b) { return b.w + " × " + b.h; }).join(", ") + "픽셀) · 그림 " + v.picsLoaded + " / " + v.pics + "장 받음(임시 아이콘 " + v.noPic + ") · 석판 y " + v.slab[1] + " ~ " + v.slab[3]);
  await grab("pageRelic");
  await page.locator("#stRelic0").click();
  await page.waitForTimeout(1500);
  await page.mouse.move(40, 40);
  await setTime(22);
  v = await view();
  console.log("  하나를 산 뒤(남은 22초): " + v.relics.map(function (b) { return (b.gone ? "[어두움] " : "") + b.text.replace(/\s+/g, " ").slice(0, 60); }).join(" | "));
  await grab("pageRelicBought");

  // 작은 화면(1280 × 720)에서 석판이 화면 안에 드는지
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(400);
  const small = [(await view()).slab];
  small.push((await go("up")).slab);
  await grab("small");
  console.log("  1280 × 720: 유물 구입 화면의 석판 y " + small[0][1] + " ~ " + small[0][3] + " · 퍼크 승급 화면의 석판 y " + small[1][1] + " ~ " + small[1][3] + "(화면 높이 720)");
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.waitForTimeout(300);
  // 닫기: 항목 화면의 Esc는 뒤로, 첫 화면의 Esc는 창을 닫습니다
  await page.keyboard.press("Escape"); await page.waitForTimeout(200);
  const stillOpen = (await view()).open;
  await page.keyboard.press("Escape"); await page.waitForTimeout(300);
  const closed = await page.evaluate(async function () { const { game } = await import("/src/state.js"); return { open: document.getElementById("store").classList.contains("show"), paused: game.paused }; });
  console.log("  항목 화면에서 Esc: 창이 열린 채 " + stillOpen + " → 첫 화면에서 Esc: 열림 " + closed.open + " · 멈춤 " + closed.paused);

  // (4) 화면의 유물 줄과 설명 풍선: 유물을 전부 가진 상태로(작은 크기에서 그림이 읽히는지)
  const clipOf = function (selector, pad) {
    return page.evaluate(function (a) { const r = document.querySelector(a.selector).getBoundingClientRect(); return { x: Math.max(0, r.left - a.pad), y: Math.max(0, r.top - a.pad), width: r.width + a.pad * 2, height: r.height + a.pad * 2 }; }, { selector: selector, pad: pad });
  };
  await page.evaluate(async function () {
    const { CONFIG } = await import("/src/config.js"); const { game } = await import("/src/state.js");
    for (const relic of CONFIG.relics.list) game.relics[relic.id] = true;
  });
  await page.waitForTimeout(900);
  const bar = await page.evaluate(function () {
    const slots = Array.from(document.querySelectorAll("#relicBar .relicSlot"));
    const r = slots[0].getBoundingClientRect();
    return { slots: slots.length, size: Math.round(r.width), loaded: slots.filter(function (el) { const i = el.querySelector("img"); return i && i.complete && i.naturalWidth > 0; }).length, noPic: document.querySelectorAll("#relicBar .noPic").length };
  });
  console.log("유물 줄(1080p): 칸 " + bar.slots + "개 · 한 칸 " + bar.size + "픽셀 · 그림 " + bar.loaded + "장 받음(임시 아이콘 " + bar.noPic + ")");
  shots.bar = (await page.screenshot({ type: "png", clip: await clipOf("#lowerRight", 14) })).toString("base64");
  const slotAt = await page.evaluate(function () { const r = document.querySelectorAll("#relicBar .relicSlot")[3].getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.mouse.move(slotAt.x, slotAt.y);
  await page.waitForTimeout(300);
  const tip = await page.evaluate(function () { const t = document.getElementById("perkTip"), r = t.getBoundingClientRect(), i = t.querySelector(".relicIcon").getBoundingClientRect(); return { text: t.textContent, w: Math.round(r.width), h: Math.round(r.height), pic: Math.round(i.width) }; });
  console.log("유물의 설명 풍선: \"" + tip.text + "\" · " + tip.w + " × " + tip.h + "픽셀 · 그림 " + tip.pic + "픽셀");
  const tipClip = await page.evaluate(function () { const t = document.getElementById("perkTip").getBoundingClientRect(), b = document.getElementById("lowerRight").getBoundingClientRect(); const x = Math.min(t.left, b.left) - 14, y = t.top - 14; return { x: x, y: y, width: Math.max(t.right, b.right) + 14 - x, height: b.bottom + 14 - y }; });
  shots.tip = (await page.screenshot({ type: "png", clip: tipClip })).toString("base64");
  await page.mouse.move(40, 40);
  // 작은 화면의 유물 줄(720p: 칸이 더 작습니다)
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(500);
  const barSmall = await page.evaluate(function () { return Math.round(document.querySelector("#relicBar .relicSlot").getBoundingClientRect().width); });
  shots.barSmall = (await page.screenshot({ type: "png", clip: await clipOf("#lowerRight", 10) })).toString("base64");
  console.log("유물 줄(720p): 한 칸 " + barSmall + "픽셀");
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.waitForTimeout(300);

  // (5) 시작 로비의 유물 진열대의 창: 새 판을 시작해 진열대 앞에서 E, 하나를 고릅니다
  await page.evaluate(async function () { const { newRun } = await import("/src/run.js"); newRun(); });
  await page.waitForTimeout(1200);
  const standSpot = await page.evaluate(async function () { const { lobbySpots } = await import("/src/lobby.js"); return lobbySpots().relicStand; });
  await stand(standSpot.x, standSpot.z);
  await page.keyboard.press("KeyE");
  await page.waitForTimeout(700);
  await page.locator("#stStart4").click();
  await page.waitForTimeout(1400);
  await page.mouse.move(40, 40);
  await page.waitForTimeout(200);
  const start = await page.evaluate(function () {
    const store = document.getElementById("store"), pics = Array.from(store.querySelectorAll(".relicIcon img")), slot = store.querySelector(".uk-slot").getBoundingClientRect();
    const cells = Array.from(store.querySelectorAll(".stRelic"));
    return { open: store.classList.contains("show"), cells: cells.length, slot: Math.round(slot.width), loaded: pics.filter(function (i) { return i.complete && i.naturalWidth > 0; }).length,
      picked: cells.filter(function (el) { return el.classList.contains("on"); }).map(function (el) { return el.querySelector("b").textContent; }).join(), bar: document.querySelectorAll("#relicBar .relicSlot").length,
      overflow: cells.filter(function (el) { return el.scrollWidth > el.clientWidth + 1; }).length };
  });
  console.log("시작 로비의 유물 진열대의 창: 열림 " + start.open + " · 칸 " + start.cells + "개 · 그림의 칸 " + start.slot + "픽셀 · 그림 " + start.loaded + "장 받음 · 고른 것 \"" + start.picked + "\" · 유물 줄 " + start.bar + "칸 · 넘치는 칸 " + start.overflow);
  await grab("start");

  // ── 한 장에 모으기 ─────────────────────────────────
  const img = function (name, width) { return "<img src='data:image/png;base64," + shots[name] + "' style='display:block;width:" + width + "px'>"; };
  const raw = function (name, scale) { return "<img src='data:image/png;base64," + shots[name] + "' style='display:block;zoom:" + scale + "'>"; };
  const cell = function (label, inner) { return "<div><div style='margin:0 0 6px;color:#aab1bb'>" + label + "</div>" + inner + "</div>"; };
  const row = function (inner) { return "<div style='display:flex;gap:16px;margin-bottom:22px;align-items:flex-start'>" + inner + "</div>"; };
  const head = function (text) { return "<h2 style='font-size:22px;margin:8px 0 12px'>" + text + "</h2>"; };
  let html = "<body style='margin:0;padding:18px;background:#0d0f12;color:#e9edf2;font:16px \"Malgun Gothic\",sans-serif'><div id='sheet' style='display:inline-block'>";
  html += head("1. 시간의 제단 · 박스 셋: 퍼크 뽑기는 누르면 그 자리에서 값을 내고 바로 3택 창(고르면 박스 셋으로)");
  html += row(cell("열었을 때(남은 시간 146초)", img("menu", 960)) + cell("퍼크 뽑기의 박스를 누른 직후: 15초를 내고 3택 창", img("draw", 960)));
  html += row(cell("시간이 모자랄 때(남은 12초): 뽑기의 박스가 어둡고 눌리지 않음. 유물은 다 삼", img("menuShort", 960)) + cell("정비소의 제단 앞", img("near", 960)));
  html += head("2. 퍼크 승급: 가진 퍼크의 카드(3택과 같은 카드). 카드를 누르면 바로 승급하고 그 자리에서 다음 등급으로 다시 점등");
  html += row(cell("승급 화면(가진 퍼크 " + info.owned + "종. 최고 등급은 어둡게 + 이유. 넘치면 이 칸만 스크롤)", img("pageUp", 960)) + cell("카드 하나를 누른 직후(점등하는 도중)", img("pageUpIgnite", 960)));
  html += row(cell("점등이 끝난 뒤: 그 카드만 다음 등급, 띠도 다음 값으로", img("pageUpAfter", 960)) + cell("시간이 모자랄 때(남은 9초): 전부 어둡게 + 이유", img("pageUpShort", 960)));
  html += head("3. 유물 구입: 정사각형 박스(위에 유물 그림, 아래에 이름 · 효과문 · 구입 버튼)");
  html += row(cell("유물 구입 화면(남은 60초)", img("pageRelic", 960)) + cell("하나를 산 뒤(남은 22초): 산 박스는 어둡게 + \"샀습니다\", 남은 것은 시간 부족. 아래에 가진 유물 한 줄", img("pageRelicBought", 960)));
  html += head("4. 같은 그림을 쓰는 곳: 시작 로비의 유물 진열대, 화면의 유물 줄, 유물의 설명 풍선");
  html += row(cell("시작 로비의 유물 진열대의 창(하나를 고른 상태)", img("start", 960)) +
    cell("유물 줄(유물 15개를 전부 가졌을 때. 1080p의 한 칸 " + bar.size + "픽셀): 제 크기 / 3배", raw("bar", 1) + "<div style='height:10px'></div>" + raw("bar", 3)) +
    cell("설명 풍선(유물 줄의 칸에 마우스를 올림): 제 크기 / 2배", raw("tip", 1) + "<div style='height:10px'></div>" + raw("tip", 2)));
  html += row(cell("720p의 유물 줄(한 칸 " + barSmall + "픽셀): 제 크기 / 3배", raw("barSmall", 1) + "<div style='height:10px'></div>" + raw("barSmall", 3)) + cell("1280 × 720의 퍼크 승급 화면", img("small", 960)));
  html += "</div></body>";
  const sheet = await context.newPage();
  await sheet.setViewportSize({ width: 2100, height: 200 });
  await sheet.setContent(html);
  await sheet.waitForTimeout(700);
  const file = path.join(OUT_DIR, "altar_" + TAG + ".png");
  await (await sheet.$("#sheet")).screenshot({ path: file, type: "png" });
  await sheet.close();
  console.log("저장: " + path.relative(ROOT, file));
  if (process.argv[3]) {
    const { writeFileSync } = await import("node:fs");
    for (const name of Object.keys(shots)) writeFileSync(path.join(process.argv[3], "altar_" + name + ".png"), Buffer.from(shots[name], "base64"));
  }
  console.log(errors.length ? "페이지 오류 " + errors.length + "건:\n  " + errors.slice(0, 8).join("\n  ") : "페이지 오류 0건");
} finally {
  await browser.close();
  await server.close();
}
