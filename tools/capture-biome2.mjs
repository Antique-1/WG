// ─────────────────────────────────────────────
// 바이옴 2가지(10층 단위)와 로비·정비소의 색: 비교 화면과 확인(게임 코드가 아닙니다. 2026-12-04)
//
//   node tools/capture-biome2.mjs [꼬리표]   → docs/style/compare/biome2_<꼬리표>.png, biome2_bosslooks_<꼬리표>.png
//
// biome2            로비(하늘색) · 탑 1층(청록) · 탑 11층(초록) / 정비소 색의 후보 넷(지금 = 갈색, 연한 노랑 A · B · C)마다 셋:
//                   퍼크 상인 앞에 선 화면, 상점 창을 연 화면(창의 색은 UI 토큰 = 팔레트에서 계산), 퍼크 3택(레어 · 전설 · 신화)을 띄운 화면. 전부 게임의 확대
// biome2_bosslooks  보스 방의 후보(지금 모습 / A 오른 길 / B 지층 / C 네 기둥)가 탑의 색이 둘뿐일 때 어떻게 보이는지(방 전체가 보이게 멀리서)
// 확인하는 것(터미널에 찍습니다)
//   1 · 10 · 11 · 20층의 바이옴, 구간 번호, 위험도 단계(그 단계의 값), 나온 몹의 종류 / 그 층들의 엘리트가 고르는 종류와 특성의 수(여러 번 굴려서)
//   20층의 정비소로 가는 문의 빛이 정비소 팔레트의 조명색인지(후보를 바꾸면 따라오는지)
//   디버그 B 키의 차례, 환경 네온이 놓이는 바이옴
//   그리기 호출 수와 삼각형 수: 시작 로비(하늘색 / 그전의 갈색으로 칠했을 때), 정비소(후보마다), 탑 1층, 탑 11층
//   보스 방 후보마다 네온관의 수와 오류
// **env.biomeOrder, 로비·정비소의 팔레트, env.workshopLooks를 고치면 다시 돌립니다**(지금 판은 v1)
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const TAG = process.argv[2] || "v1";
const PORT = 5196;
const SEED = 20261204;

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
      if (message.type() === "error" && !url.endsWith("/favicon.ico")) errors.push(message.text() + " @ " + url);
    });
    await page.addInitScript(seedRandom, SEED);
    await page.goto("http://localhost:" + PORT + "/", { waitUntil: "networkidle" });
    await page.waitForTimeout(1200);
    await page.addStyleTag({ content: "#devToggle, #devPanel, #debugInfo, #perfInfo { display: none !important; }" });
    const file = function (name) { return path.join(OUT_DIR, name + "_" + TAG + ".png"); };

    const sheet = async function (name, shots, cols, title, width) {
      const pageB = await context.newPage();
      const cells = shots.map(function (s) {
        return "<figure><img src=\"data:image/png;base64," + s.buffer.toString("base64") + "\"><figcaption>" + s.label + "</figcaption></figure>";
      }).join("");
      await pageB.setContent("<style>body{margin:0;display:inline-block;background:#0d0f14;color:#e9edf2;font:15px sans-serif;padding:14px}h1{font-size:17px;margin:0 0 10px}" +
        ".g{display:grid;grid-template-columns:repeat(" + cols + ",auto);gap:8px;width:max-content}figure{margin:0}img{display:block;width:" + width + "px}figcaption{padding:4px 0 6px;max-width:" + width + "px}</style>" +
        "<h1>" + title + "</h1><div class=g>" + cells + "</div>");
      const box = await pageB.locator("body").boundingBox();
      await pageB.setViewportSize({ width: Math.ceil(box.width), height: Math.ceil(box.height) });
      await pageB.locator("body").screenshot({ path: file(name), type: "png" });
      await pageB.close();
      console.log("저장:", path.relative(ROOT, file(name)));
    };
    const shot = async function (label) { return { label: label, buffer: await page.screenshot({ type: "png" }) }; };

    const setup = await page.evaluate(async function (args) {
      const { CONFIG } = await import("/src/config.js");
      const { game, enemies, room } = await import("/src/state.js");
      const { startRun, startBoss } = await import("/src/run.js");
      const { startFloor } = await import("/src/floor.js");
      const { clearEnemies, getDangerTier } = await import("/src/enemy.js");
      const { player, updatePlayer } = await import("/src/player.js");
      const { mouse, keys } = await import("/src/input.js");
      const { cycleBiome } = await import("/src/room.js");
      const { openLobby, unsealMainGate, lobbySpots, setWorkshopLook, repaintLobby } = await import("/src/lobby.js");
      const { openShop, closeShop, openShopDraw, debugOffer } = await import("/src/shop.js");
      const { closePicker } = await import("/src/perkpick.js");
      const { perkById, takePerk } = await import("/src/perk.js");
      const { roomInfo } = await import("/src/reward.js");
      const { clearErosion } = await import("/src/erosion.js");
      const { setBossLook, updateNeon, neonInfo, bossLookName } = await import("/src/neon.js");
      const sceneModule = await import("/src/scene.js");
      const { renderFrame } = await import("/src/postfx.js");
      const { debugPetsOff } = await import("/src/pet.js");
      const { pillarKit } = await import("/src/envlook.js");
      const { perfStats, perfFrameStart, perfFrameEnd } = await import("/src/perf.js");
      const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
      const T = window.__b2 = {};
      CONFIG.rooms.eliteRelicChance = 0;
      debugPetsOff(true);
      for (let i = 0; i < 100 && !pillarKit(); i++) await wait(50);

      T.face = function (nx, ny) {
        for (const code in keys) keys[code] = false;
        mouse.ndc.set(nx, ny);
        for (let i = 0; i < 30; i++) updatePlayer(1 / 60);
        mouse.ndc.set(0, 0);
      };
      T.settle = function () { for (let i = 0; i < 40; i++) sceneModule.followTarget(player.position, 0, 1 / 20, mouse.ndc); };
      T.draws = function () {
        perfFrameStart();
        renderFrame();
        perfFrameEnd();
        const s = perfStats();
        return { calls: s.calls, triangles: s.triangles };
      };
      T.zoom = function (tiles) {
        const follow = CONFIG.camera.follow;
        follow.viewTilesRange = [2, 80];
        follow.viewTilesAcross = tiles;
        sceneModule.changeViewTiles(0);
      };
      const hex = function (n) { return "#" + ("00000" + n.toString(16)).slice(-6); };

      // 로비 맵(stage: "start" 시작 로비 / "after" 정비소). 가진 퍼크 몇 개(세트 단계 하나를 연 상태: 목록의 금색 테두리가 보이게)
      T.lobby = async function (stage, spot) {
        closePicker(); closeShop();
        clearEnemies(); clearErosion();
        game.phase = "lobby";
        game.lobbyStage = stage;
        game.gateUnsealed = false;
        game.time = 150;
        openLobby({ onExit: function () {} });
        if (stage === "after") unsealMainGate(true);
        game.perks = {};
        if (stage === "after") {
          for (const pick of [["nimble", 0], ["nimble", 1], ["rollCounter", 0], ["rage", 1], ["callus", 0], ["quickHands", 1], ["chainCut", 2], ["magicBlade", 0], ["chainLightning", 3]]) takePerk(perkById(pick[0]), pick[1]);
        }
        const at = lobbySpots()[spot] || { x: 0, z: 2 };
        player.position.set(at.x, 0, at.z);
        T.face(0, 0.6);
        T.settle();
        game.paused = false;
        await wait(500);
        return { biome: CONFIG.env.biome, lobbyBiome: CONFIG.lobby.biome, light: hex(CONFIG.env.biomes[CONFIG.env.biome].lightColor), floor: hex(CONFIG.env.biomes[CONFIG.env.biome].floor) };
      };
      T.look = function (index) { return setWorkshopLook(index); };
      T.lookNames = CONFIG.env.workshopLooks.list.map(function (l) { return l.name; });
      T.store = function () { closePicker(); openShop(function () {}); };
      T.cards = function () {
        closeShop();
        openShopDraw(function () {});
        debugOffer([{ id: "quickHands", rarity: 1 }, { id: "magicBlade", rarity: 2 }, { id: "shadowPet", rarity: 3 }], "none");
      };
      T.closeAll = function () { closePicker(); closeShop(); game.paused = false; };
      // 시작 로비를 그전의 갈색으로 칠했을 때의 그리기 호출(색만 다른지 보려고). 끝나면 하늘색으로 되돌립니다
      T.lobbyOldDraws = function () {
        const keep = Object.assign({}, CONFIG.env.biomes.lobby);
        Object.assign(CONFIG.env.biomes.lobby, CONFIG.env.workshopLooks.list[0].colors);
        repaintLobby();
        const d = T.draws();
        Object.assign(CONFIG.env.biomes.lobby, keep);
        repaintLobby();
        return d;
      };

      // 탑
      T.tower = async function () {
        window.__reseed(args.seed);
        startRun("sword");
        await wait(1900);
        game.buffs.invuln = 999; game.time = 480;
      };
      T.floor = async function (floor, kind) {
        closePicker();
        game.paused = false;
        game.floor = floor;
        startFloor(kind || "normal");
        game.levelPaid = game.level;
        const tier = CONFIG.enemy.danger.tiers[getDangerTier()];
        const elite = enemies.find(function (e) { return e.kind === "elite"; });
        return {
          floor: floor, biome: CONFIG.env.biome, zone: game.zone, tier: game.dangerTier, tierUsed: getDangerTier(),
          hitPenalty: tier.hitPenalty, windup: tier.windup, maxWindups: tier.maxWindups, patterns: tier.patterns.join("+") || "없음",
          kinds: enemies.map(function (e) { return e.kind; }).sort(),
          elite: elite ? { base: elite.baseKind, traits: elite.traits.length } : null,
          doors: room.doors.map(function (d) { return d.kind; }),
          exitColor: room.doors.length === 1 ? hex(roomInfo("exit").color) : null,
        };
      };
      T.pose = async function () {
        player.position.set(0, 0, 3);
        T.face(0, 0.6);
        T.settle();
        await wait(700);
        game.paused = true;
      };
      T.keyB = function () {
        const out = [];
        const keep = CONFIG.env.biome;
        for (let i = 0; i < 4; i++) { cycleBiome(); out.push(CONFIG.env.biome); }
        while (CONFIG.env.biome !== keep) cycleBiome();
        return out;
      };
      T.neonAt = function (names) {
        const keep = CONFIG.env.biome;
        const out = {};
        for (const n of names) { CONFIG.env.biome = n; updateNeon(); out[n] = neonInfo().built ? neonInfo().meshes : 0; }
        CONFIG.env.biome = keep; updateNeon();
        return out;
      };

      // 보스 방
      T.boss = async function () {
        clearEnemies(); clearErosion();
        window.__reseed(args.seed);
        game.character = "sword";
        game.paused = false;
        startBoss();
        await wait(2800);
        const boss = enemies.find(function (e) { return e.kind === "boss"; });
        boss.state = "chase"; boss.thinkLeft = 999;
        game.paused = true;
        player.position.set(0, 0, 6);
        T.face(0, 0.6);
        T.zoom(30);   // 가로 30타일(타일 한 칸 = 2칸): 방(48 × 36칸) 전체가 보이게
        T.settle();
      };
      T.bossLook = function (index) {
        setBossLook(index);
        let error = null;
        try { updateNeon(); } catch (e) { error = String(e); }
        const info = neonInfo();
        return { name: bossLookName(), meshes: info.meshes, built: info.built, error: error, draws: T.draws() };
      };
      return { looks: T.lookNames, order: CONFIG.env.biomeOrder, per: CONFIG.env.floorsPerBiome, mix: CONFIG.enemy.mix, zoneTiers: CONFIG.enemy.danger.zoneTiers, neonBiomes: CONFIG.env.neon.biomes,
        exitBiome: CONFIG.run.exitDoor.colorBiome, lobbyBiomes: CONFIG.lobby.biomes };
    }, { seed: SEED });

    const E = function (fn, arg) { return page.evaluate(fn, arg); };
    console.log("설정: 바이옴 차례 " + JSON.stringify(setup.order) + " · " + setup.per + "층마다 · 구간 → 위험도 " + JSON.stringify(setup.zoneTiers) + " · 네온 " + JSON.stringify(setup.neonBiomes) +
      " · 로비 맵의 팔레트 " + JSON.stringify(setup.lobbyBiomes) + " · 정비소로 가는 문의 팔레트 " + setup.exitBiome);
    console.log("구성표: " + JSON.stringify(setup.mix));

    const shots = [];
    const draws = {};

    // ── 시작 로비(하늘색) ──
    let info = await E(function () { return window.__b2.lobby("start", "character"); });
    await page.waitForTimeout(500);
    shots.push(await shot("시작 로비 · 하늘색(blue의 색) · 팔레트 " + info.biome + " · 조명색 " + info.light));
    draws["시작 로비(하늘색)"] = await E(function () { return window.__b2.draws(); });
    draws["시작 로비(그전의 갈색으로 칠함)"] = await E(function () { return window.__b2.lobbyOldDraws(); });
    console.log("시작 로비: 팔레트 " + info.biome + " · 조명색 " + info.light + " · 바닥 " + info.floor);

    // ── 탑: 1 · 10 · 11 · 20층 ──
    await E(function () { return window.__b2.tower(); });
    console.log("\n층마다의 바이옴 · 구간 · 위험도 · 몹의 종류");
    const rows = [];
    for (const floor of [1, 10, 11, 20]) {
      const r = await E(function (f) { return window.__b2.floor(f, "normal"); }, floor);
      rows.push(r);
      console.log("  " + floor + "층: 바이옴 " + r.biome + " · 구간 " + (r.zone + 1) + " · 위험도 " + r.tier + "단계(쓰는 단계 " + r.tierUsed + ": 맞으면 × " + r.hitPenalty + ", 예고 × " + r.windup +
        ", 동시 예고 " + r.maxWindups + ", 추가 행동 " + r.patterns + ") · 몹 " + r.kinds.join(", ") + " · 문 " + r.doors.join(", ") + (r.exitColor ? " · 문의 빛 " + r.exitColor : ""));
    }
    // 몹의 종류: 층마다 여러 번 들어가서 나온 종류를 모읍니다(몹 수가 4 ~ 5마리 무작위라)
    for (const floor of [1, 10, 11, 20]) {
      const seen = {}, bases = {}, traits = {};
      for (let i = 0; i < 12; i++) {
        const r = await E(function (f) { return window.__b2.floor(f, "normal"); }, floor);
        seen[r.kinds.join(",")] = (seen[r.kinds.join(",")] || 0) + 1;
        const e = await E(function (f) { return window.__b2.floor(f, "elite"); }, floor);
        if (e.elite) { bases[e.elite.base] = (bases[e.elite.base] || 0) + 1; traits[e.elite.traits] = (traits[e.elite.traits] || 0) + 1; }
      }
      console.log("  " + floor + "층 × 12번: 구성 " + JSON.stringify(seen) + " / 엘리트의 원래 종류 " + JSON.stringify(bases) + " · 특성 수 " + JSON.stringify(traits));
    }
    // 정비소로 가는 문의 빛: 후보를 바꾸면 따라오는지
    const exitColors = [];
    for (let i = 0; i < setup.looks.length; i++) {
      await E(function (n) { window.__b2.look(n); }, i);
      const r = await E(function () { return window.__b2.floor(20, "normal"); });
      exitColors.push(setup.looks[i] + " " + r.exitColor);
    }
    await E(function () { window.__b2.look(0); });
    console.log("  20층의 정비소로 가는 문의 빛(정비소 색의 후보마다): " + exitColors.join(" / "));
    console.log("  디버그 B 키의 차례(네 번): " + JSON.stringify(await E(function () { return window.__b2.keyB(); })));
    console.log("  환경 네온이 놓이는 바이옴(네온관의 수): " + JSON.stringify(await E(function () { return window.__b2.neonAt(["blue", "teal", "green", "lime", "lobby", "workshop", "boss"]); })));

    for (const floor of [1, 11]) {
      await E(function () { window.__reseed(77); });
      const r = await E(function (f) { return window.__b2.floor(f, "normal"); }, floor);
      await E(function () { return window.__b2.pose(); });
      await page.waitForTimeout(400);
      shots.push(await shot("탑 " + floor + "층 · " + (r.biome === "teal" ? "청록" : "초록") + "(" + r.biome + ") · 위험도 " + r.tier + "단계 · 몹 " + r.kinds.join(", ")));
      draws["탑 " + floor + "층(" + r.biome + ". 몹 " + r.kinds.length + "마리)"] = await E(function () { return window.__b2.draws(); });
    }

    // ── 정비소: 후보 넷 ──
    console.log("\n정비소 색의 후보");
    for (let i = 0; i < setup.looks.length; i++) {
      await E(function (n) { window.__b2.look(n); }, i);
      info = await E(function () { return window.__b2.lobby("after", "merchant"); });
      await page.waitForTimeout(700);
      const tag = setup.looks[i] + " · 조명색 " + info.light + " · 바닥 " + info.floor;
      shots.push(await shot("정비소 · " + tag + " · 퍼크 상인 앞"));
      draws["정비소(" + setup.looks[i] + ")"] = await E(function () { return window.__b2.draws(); });
      await E(function () { window.__b2.store(); });
      await page.waitForTimeout(500);
      shots.push(await shot("정비소 · " + setup.looks[i] + " · 상점 창(창의 색은 팔레트에서 계산한 UI 토큰)"));
      await E(function () { window.__b2.cards(); });
      await page.waitForTimeout(900);
      shots.push(await shot("정비소 · " + setup.looks[i] + " · 퍼크 3택(레어 · 전설 · 신화)"));
      await E(function () { window.__b2.closeAll(); });
      console.log("  " + tag + " · 팔레트 " + info.biome);
    }
    await E(function () { window.__b2.look(0); });
    // 차례: 첫 줄 = 로비, 탑 1층, 탑 11층 / 그 아래 후보마다 한 줄
    await sheet("biome2", shots, 3, "바이옴 2가지(1 ~ 10층 청록 · 11 ~ 20층 초록)와 로비 · 정비소의 색 — 정비소 색은 비교 중(기본은 \"지금(갈색)\". 후보 A · B · C는 임시값)", 860);

    // ── 보스 방의 후보 ──
    console.log("\n보스 방의 후보(탑의 색이 둘일 때)");
    await E(function () { return window.__b2.boss(); });
    await page.addStyleTag({ content: "#hud { display: none !important; }" });
    const bossShots = [];
    for (let i = 0; i < 4; i++) {
      const r = await E(function (n) { return window.__b2.bossLook(n); }, i);
      await page.waitForTimeout(500);
      bossShots.push(await shot((i === 0 ? "지금 모습(기본)" : r.name) + " · 네온관 " + r.meshes + "개" + (r.error ? " · 오류: " + r.error : "")));
      console.log("  " + i + " " + r.name + ": 네온 도형 " + r.meshes + "개 · 그리기 호출 " + r.draws.calls + (r.error ? " · 오류 " + r.error : " · 오류 없음"));
    }
    await E(function () { window.__b2.bossLook(0); });
    await sheet("biome2_bosslooks", bossShots, 2, "보스 방의 후보: 탑의 색이 둘(청록, 초록)일 때 — 구성은 고치지 않았습니다(A는 두 색을 돌려 씀)", 940);

    console.log("\n그리기 호출과 삼각형(한 프레임)");
    for (const key in draws) console.log("  " + key + ": 그리기 호출 " + draws[key].calls + " · 삼각형 " + draws[key].triangles);
    console.log("\n페이지 오류 " + errors.length + "건" + (errors.length ? "\n  " + errors.slice(0, 8).join("\n  ") : ""));
  } finally {
    await browser.close();
    await server.close();
  }
}

main().catch(function (error) { console.error(error); process.exit(1); });
