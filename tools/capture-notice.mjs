// ─────────────────────────────────────────────
// 글자 알림의 화면(게임 코드가 아닙니다. 2026-12-04. 남은 일 4번: 알림 줄이기)
//
//   node tools/capture-notice.mjs [꼬리표]   → docs/style/compare/notice_<꼬리표>.png
//
// 1) 알림 글(토스트)이 두 줄까지 쌓이는 모습: 탑에서 바닥의 유물 둘을 0.9초 간격으로 줍습니다(게임의 줍기 그대로: "유물 획득: …").
//    한 줄일 때 / 두 줄일 때 / 위 줄이 사라지고 아래 줄이 올라온 뒤를 화면 위쪽 가운데만 잘라 찍습니다
// 2) 장소의 이름(화면 가운데 큰 글씨): 탑 1층과 보스. 작은 줄이 없는지
// (2026-12-10: 정비소의 캐릭터 거치대를 없앴습니다. 3)의 "잠긴 거치대" 장면은 v1의 기록이고, 지금 돌리면 그 자리에는 아무것도 없고 E를 눌러도 알림이 뜨지 않습니다)
// 3) 정비소: 위쪽 가운데의 문구("정비소 · 다음: 보스"), 캐릭터 거치대의 꼬리표("캐릭터 교체". "(잠김)" 없음), 거기서 E를 눌렀을 때의 알림(잠긴 이유)
// 4) 지운 HUD(같은 날의 추가 결정): 탑 1층의 첫 화면(왼쪽 아래의 조작 안내, 왼쪽 위의 "남은 적"과 캐릭터 줄이 없는지)과,
//    침식 제단의 버프가 떠 있을 때의 왼쪽 위(버프 줄만 남은 판이 제자리에 뜨는지)
// 터미널에는 장면마다의 글(알림의 줄, 큰 글씨, 위쪽 문구, 꼬리표)을 찍습니다.
// 알림의 목록과 디렉터의 결정은 docs/NOTICE_LIST.md. **알림의 겉모습(index.html의 #toast, .toastLine)이나 CONFIG.hud.toast를 고치면 다시 돌립니다**(지금 판은 v1)
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const TAG = process.argv[2] || "v1";
const PORT = 5194;
const SEED = 20261204;
const W = 1920, H = 1080;
const TOP = { x: 560, y: 0, width: 800, height: 400 };   // 화면 위쪽 가운데(시계와 알림)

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
    const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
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

    await page.evaluate(async function (seed) {
      const { CONFIG } = await import("/src/config.js");
      const { game } = await import("/src/state.js");
      const { newRun, skipTower } = await import("/src/run.js");
      const { startFloor } = await import("/src/floor.js");
      const { clearEnemies } = await import("/src/enemy.js");
      const { player, updatePlayer } = await import("/src/player.js");
      const { mouse, keys } = await import("/src/input.js");
      const { lobbySpots, lobbyLabels } = await import("/src/lobby.js");
      const { spawnRelicDrop, relicDropSpots } = await import("/src/drop.js");
      const { debugPetsOff } = await import("/src/pet.js");
      const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
      const T = window.__nt = {};
      debugPetsOff(true);
      const face = function () {
        for (const code in keys) keys[code] = false;
        mouse.ndc.set(0, 0.6);
        for (let i = 0; i < 30; i++) updatePlayer(1 / 60);
        mouse.ndc.set(0, 0);
      };
      T.lines = function () { return Array.from(document.querySelectorAll("#toast .toastLine:not(.out)")).map(function (el) { return el.textContent; }); };
      T.titleOpacity = function () { return Number(getComputedStyle(document.getElementById("stageTitle")).opacity); };
      T.title = function () { const el = document.getElementById("stageTitle"); return { big: el.querySelector("b") ? el.querySelector("b").textContent : "", small: el.querySelector("span") ? el.querySelector("span").textContent : null }; };
      T.goal = function () { return document.getElementById("lobbyGoal").textContent; };
      T.labels = function () { return lobbyLabels(); };
      // 새 판(시작 로비) → 탑 1층으로(장소의 이름이 뜹니다)
      T.newRun = async function () { window.__reseed(seed); newRun(); await wait(700); };
      // 대문 앞에 세웁니다(이어서 도구가 E를 누릅니다: 게임의 대문 그대로. 장소의 이름은 그 길에서만 뜹니다)
      T.toGate = async function () { const at = lobbySpots().mainGate; player.position.set(at.x, 0, at.z); await wait(250); };
      // 탑 5층의 빈 방에 유물 둘을 떨어뜨려 둡니다(엘리트의 드랍과 같은 물체. 확률은 도구가 1로 둡니다). 캐릭터는 그 사이에
      T.relicRoom = async function () {
        game.floor = 5;
        startFloor("normal");
        clearEnemies();
        game.time = 300; game.buffs.invuln = 0; game.buffs.speed = 0; game.relics = {}; game.toasts.length = 0;
        game.levelPaid = game.level;
        const keep = CONFIG.rooms.eliteRelicChance;
        CONFIG.rooms.eliteRelicChance = 1;
        spawnRelicDrop({ x: -4, y: 0, z: 3 }, "wideView");
        spawnRelicDrop({ x: 4, y: 0, z: 3 }, "thirst");
        CONFIG.rooms.eliteRelicChance = keep;
        player.position.set(0, 0, 3);
        face();
        await wait(1200);
        return relicDropSpots();
      };
      T.stand = function (x, z) { player.position.set(x, 0, z); };
      // 정비소로(게임의 "탑 건너뛰기" 그대로: 화면이 어두워졌다 밝아지고 조금 뒤에 대문의 봉인이 풀립니다). 캐릭터 거치대 앞에 세웁니다
      T.workshop = async function () {
        game.toasts.length = 0;
        skipTower();
        await wait(5200);
        const at = lobbySpots().character;
        player.position.set(at.x, 0, at.z);
        face();
        await wait(900);
        return { phase: game.phase, stage: game.lobbyStage, unsealed: game.gateUnsealed };
      };
    }, SEED);

    const E = function (fn, arg) { return page.evaluate(fn, arg); };
    const shots = {};
    const log = [];
    const top = async function () { return await page.screenshot({ type: "png", clip: TOP }); };
    // 장소의 이름이 가장 또렷할 때까지 기다립니다(나타나는 중이 아니라 다 나타난 때)
    const waitTitle = async function () {
      for (let i = 0; i < 120; i++) {
        if (await E(function () { return window.__nt.titleOpacity(); }) > 0.97) return true;
        await page.waitForTimeout(25);
      }
      return false;
    };

    // ── 2) 탑 1층의 큰 글씨 ──
    await E(function () { return window.__nt.newRun(); });
    await E(function () { return window.__nt.toGate(); });
    await page.keyboard.press("KeyE");
    await waitTitle();
    await page.waitForTimeout(120);
    shots.tower = await page.screenshot({ type: "png" });
    let title = await E(function () { return window.__nt.title(); });
    log.push("탑에 들어갈 때의 큰 글씨: \"" + title.big + "\" · 작은 줄: " + (title.small === null ? "없음" : "\"" + title.small + "\""));
    // 몹이 다가와 때리기 전의 모습을 찍으려고, 큰 글씨가 사라질 때까지 게임을 멈춰 둡니다(들어선 순간의 화면 그대로. HUD는 멈춰 있어도 그려집니다)
    await E(async function () { const { game } = await import("/src/state.js"); game.paused = true; });
    await page.waitForTimeout(2000);
    // ── 4) 탑 1층의 첫 화면(큰 글씨가 사라진 뒤)과, 버프가 떠 있을 때의 왼쪽 위 ──
    shots.floor1 = await page.screenshot({ type: "png" });
    const hudNow = await E(function () {
      const status = document.getElementById("status");
      return { hints: !!document.getElementById("hintList"), stat: !!document.getElementById("statLine"), enemy: !!document.getElementById("enemyLine"), status: getComputedStyle(status).display !== "none" };
    });
    log.push("탑 1층의 첫 화면: 조작 안내 " + (hudNow.hints ? "있음" : "없음") + " · 캐릭터 줄 " + (hudNow.stat ? "있음" : "없음") + " · 남은 적 " + (hudNow.enemy ? "있음" : "없음") + " · 왼쪽 위의 판 " + (hudNow.status ? "보임" : "안 보임(버프 없음)"));
    const buff = await E(async function () {
      const { game } = await import("/src/state.js");
      game.buffs.invuln = 30; game.buffs.speed = 60; game.buffs.speedAmount = 60;   // 침식 제단의 버프 둘을 받은 상태
      await new Promise(function (r) { setTimeout(r, 400); });
      const box = document.getElementById("status").getBoundingClientRect();
      return { text: document.getElementById("buffLine").textContent, left: Math.round(box.left), top: Math.round(box.top), w: Math.round(box.width), h: Math.round(box.height) };
    });
    shots.buff = await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: 800, height: 260 } });
    shots.buffFull = await page.screenshot({ type: "png" });
    log.push("버프가 떠 있을 때의 왼쪽 위: \"" + buff.text + "\" · 판의 자리 (" + buff.left + ", " + buff.top + ") · 크기 " + buff.w + " × " + buff.h + "픽셀");
    await E(async function () { const { game } = await import("/src/state.js"); game.buffs.invuln = 0; game.buffs.speed = 0; game.paused = false; });

    // ── 1) 알림 글 두 줄 ──
    const spots = await E(function () { return window.__nt.relicRoom(); });
    await E(function (s) { window.__nt.stand(s.x, s.z); }, spots[0]);
    await page.waitForTimeout(450);
    shots.toast1 = await top();
    log.push("유물 하나를 주운 뒤의 알림: " + JSON.stringify(await E(function () { return window.__nt.lines(); })));
    await page.waitForTimeout(450);
    await E(function (s) { window.__nt.stand(s.x, s.z); }, spots[1]);
    await page.waitForTimeout(450);
    shots.toast2 = await top();
    shots.toastFull = await page.screenshot({ type: "png" });
    log.push("0.9초 뒤에 하나 더 주운 뒤(두 줄): " + JSON.stringify(await E(function () { return window.__nt.lines(); })));
    // 첫 글이 제 시간(2.8초)이 지나 사라질 때까지 기다렸다가(화면을 찍는 시간이 있어서 정한 시간이 아니라 줄의 수를 봅니다) 아래 줄이 다 올라온 뒤(0.25초)에 찍습니다
    for (let i = 0; i < 160; i++) {
      if ((await E(function () { return window.__nt.lines().length; })) <= 1) break;
      await page.waitForTimeout(25);
    }
    await page.waitForTimeout(330);
    shots.toast3 = await top();
    log.push("첫 글이 사라진 뒤(아래 줄이 올라옴): " + JSON.stringify(await E(function () { return window.__nt.lines(); })));
    await page.waitForTimeout(1500);
    log.push("둘째 글도 사라진 뒤: " + JSON.stringify(await E(function () { return window.__nt.lines(); })));

    // ── 3) 정비소 ──
    await E(function () { return window.__nt.workshop(); });
    shots.workshop = await page.screenshot({ type: "png" });
    log.push("정비소 위쪽 가운데의 문구: \"" + await E(function () { return window.__nt.goal(); }) + "\"");
    log.push("정비소의 꼬리표: " + JSON.stringify(await E(function () { return window.__nt.labels(); })));
    await page.keyboard.press("KeyE");
    await page.waitForTimeout(500);
    shots.locked = await page.screenshot({ type: "png" });
    log.push("잠긴 거치대에 E: 알림 " + JSON.stringify(await E(function () { return window.__nt.lines(); })));

    // ── 2) 보스의 큰 글씨 ──
    await page.waitForTimeout(3200);   // 잠긴 이유의 알림이 사라진 뒤에
    await E(function () { return window.__nt.toGate(); });
    await page.keyboard.press("KeyE");
    await waitTitle();
    await page.waitForTimeout(120);
    shots.boss = await page.screenshot({ type: "png" });
    title = await E(function () { return window.__nt.title(); });
    log.push("보스 방에 들어갈 때의 큰 글씨: \"" + title.big + "\" · 작은 줄: " + (title.small === null ? "없음" : "\"" + title.small + "\""));
    await page.waitForTimeout(2600);

    for (const line of log) console.log(line);

    // ── 한 장에 모으기 ──
    const pageB = await context.newPage();
    const fig = function (buffer, width, label) { return "<figure><img style='width:" + width + "px' src='data:image/png;base64," + buffer.toString("base64") + "'><figcaption>" + label + "</figcaption></figure>"; };
    const html = "<style>body{margin:0;display:inline-block;background:#0d0f14;color:#e9edf2;font:15px sans-serif;padding:14px}h1{font-size:17px;margin:0 0 10px}h2{font-size:15px;margin:14px 0 6px;color:#aab3bd}" +
      ".r{display:flex;gap:10px}figure{margin:0}img{display:block}figcaption{padding:4px 0 6px;max-width:940px}</style>" +
      "<h1>글자 알림 줄이기(2026-12-04): 알림 글은 두 줄까지 쌓임 · 큰 글씨의 작은 줄 없음 · 정비소의 위쪽 문구와 꼬리표</h1>" +
      "<h2>1) 알림 글(토스트): 유물 둘을 0.9초 간격으로 주웠을 때. 화면 위쪽 가운데</h2><div class=r>" +
      fig(shots.toast1, 620, "첫 유물을 주움: 한 줄") + fig(shots.toast2, 620, "0.9초 뒤 둘째 유물: 새 글이 아래에 붙어 두 줄") + fig(shots.toast3, 620, "첫 글이 제 시간(2.8초)이 지나 사라짐: 아래 줄이 올라옴") + "</div>" +
      "<div class=r>" + fig(shots.toastFull, 940, "두 줄일 때의 화면 전체(탑 5층)") + fig(shots.locked, 940, "정비소: 잠긴 캐릭터 거치대에 E를 눌렀을 때의 알림(남긴 알림)") + "</div>" +
      "<h2>2) 장소의 이름: 큰 글씨만(탑 1층의 \"침식 타이머 N초\", 보스의 \"남은 시간 N초\"를 없앰)</h2><div class=r>" +
      fig(shots.tower, 940, "탑 1층에 들어갈 때") + fig(shots.boss, 940, "보스 방에 들어갈 때") + "</div>" +
      "<h2>3) 정비소: 위쪽 문구 \"정비소 · 다음: 보스\"(남은 시간은 오른쪽 아래에만), 캐릭터 거치대의 꼬리표 \"캐릭터 교체\"((잠김) 없음. 자물쇠와 어두운 거치대는 그대로)</h2><div class=r>" +
      fig(shots.workshop, 1400, "정비소 · 캐릭터 거치대 앞") + "</div>" +
      "<h2>4) 지운 HUD: 탑 1층의 조작 안내(왼쪽 아래), 왼쪽 위의 \"남은 적 N\"과 캐릭터 줄(\"검사 · 공격력 12\"). 버프 줄은 남김</h2><div class=r>" +
      fig(shots.floor1, 940, "탑 1층의 첫 화면: 왼쪽 아래에 퍼크 목록만, 왼쪽 위는 비어 있음(버프가 없으면 판도 없음)") +
      fig(shots.buffFull, 940, "침식 제단의 버프를 받은 동안: 왼쪽 위 모서리에 버프 줄만 담긴 판") + "</div><div class=r>" +
      fig(shots.buff, 800, "왼쪽 위를 제 크기로: 버프 줄(무적 · 이동 속도의 남은 초)") + "</div>";
    await pageB.setContent(html);
    const box = await pageB.locator("body").boundingBox();
    await pageB.setViewportSize({ width: Math.ceil(box.width), height: Math.ceil(box.height) });
    const file = path.join(OUT_DIR, "notice_" + TAG + ".png");
    await pageB.locator("body").screenshot({ path: file, type: "png" });
    await pageB.close();
    console.log("저장:", path.relative(ROOT, file));
    console.log("페이지 오류 " + errors.length + "건" + (errors.length ? "\n  " + errors.slice(0, 6).join("\n  ") : ""));
  } finally {
    await browser.close();
    await server.close();
  }
}

main().catch(function (error) { console.error(error); process.exit(1); });
