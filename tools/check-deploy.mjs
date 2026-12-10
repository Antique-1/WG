// ─────────────────────────────────────────────
// 배포판 확인(게임 코드가 아닙니다. 2026-12-10. 남은 일 5번: 첫 배포)
//
//   node tools/check-deploy.mjs              → 배포용으로 빌드하고(npm run build와 같음) dist/를 http://localhost:4196/WG/ 에 띄워서 확인
//   node tools/check-deploy.mjs <주소>       → 그 주소를 확인(실제 배포: node tools/check-deploy.mjs https://antique-1.github.io/WG/)
//
// 배포판에는 /src 모듈이 없어서(한 파일로 묶입니다) 다른 캡처 도구처럼 게임의 상태를 직접 읽지 못합니다.
// 그래서 **사람이 하는 것처럼 키를 누르고 화면의 글(HTML)을 읽어서** 확인합니다. 두 번 돕니다: 주소 그대로(배포판의 모습) / 주소 끝에 ?dev
//   1) 처음 불러오기(캐시 없이): 404나 실패한 요청, 콘솔 오류, "불러오지 못했습니다" 경고가 없는지. 모델·그림 파일이 전부 200으로 왔는지.
//      불러오는 시간(문서, load, 마지막 파일까지)과 전송 크기
//   2) 저장된 선택을 대검으로 적어 놓고 다시 열기 → 캐릭터 교체 창(왼쪽으로 걸어가 E): 배포판은 창병·쌍검·대검이 잠겨 있고 고른 것이 검사,
//      ?dev는 전부 열려 있고 고른 것이 대검
//   3) 시작 로비 → 위쪽의 대문(W로 걸어가 E) → 탑 1층
//   4) 탑 1층에서 디버그 키(T, B, C, P, F, H, G, [, ], `): 배포판은 아무 일도 없고(알림 글 없음, 디버그 표시 없음, 개발자 모드 버튼 없음),
//      ?dev는 H에 알림이 뜨고 디버그 표시와 개발자 모드 버튼이 보임
//   5) ?dev만: 개발자 모드의 "탑 건너뛰기" → 정비소 → 대문 → 보스 방
// CSS가 가리키는 그림(퍼크 카드의 석판 틀)은 3택이 떠야 불려서, 묶인 CSS에서 주소를 찾아 직접 받아 봅니다.
// 화면은 docs/deploy/check_<local | live>_<장면>.jpg. 끝에 "확인 N건 중 M건 통과"를 찍습니다(전부 통과가 아니면 종료 코드 1).
// **vite.config.js의 base, public/의 파일, 개발 스위치(CONFIG.dev), 캐릭터 잠금을 고치면 다시 돌립니다**
// ─────────────────────────────────────────────
import { build, preview } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync, readdirSync, statSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { CONFIG } from "../src/config.js";   // 유물의 목록(유물 그림이 전부 왔는지 보려고)

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR_BASE = path.join(ROOT, "docs", "deploy");
const PORT = 4196;
const W = 1600, H = 900;
const RECORD_KEY = "tower-test-records-v2";   // record.js의 KEY와 같은 이름
// 인자: 주소(http로 시작)와 "keep". keep을 붙이면 화면을 기록으로 남기고(docs/deploy/), 없으면 저장소에 넣지 않는 폴더(docs/deploy/run/)에 찍습니다
//   (2026-12-10. 디렉터: 확인을 돌릴 때마다 다시 찍히는 화면은 커밋하지 않습니다)
const ARGS = process.argv.slice(2);
const KEEP = ARGS.includes("keep");
const LIVE = ARGS.find(function (a) { return /^https?:/.test(a); }) || null;
const OUT_DIR = KEEP ? OUT_DIR_BASE : path.join(OUT_DIR_BASE, "run");
const TAG = LIVE ? "live" : "local";

const checks = [];
function check(name, ok, detail) {
  checks.push({ name: name, ok: ok === true });
  console.log((ok === true ? "  통과  " : "  실패  ") + name + (detail !== undefined ? "  → " + detail : ""));
}
const kb = function (bytes) { return (bytes / 1024).toFixed(0) + " KB"; };
const mb = function (bytes) { return (bytes / 1048576).toFixed(2) + " MB"; };

// dist/ 안의 파일 전부(상대 경로 → 크기)
function listFiles(dir, base, out) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    const rel = base ? base + "/" + name : name;
    if (statSync(full).isDirectory()) listFiles(full, rel, out);
    else out[rel] = statSync(full).size;
  }
  return out;
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  let server = null;
  let baseUrl = LIVE;
  let distFiles = null;
  if (!LIVE) {
    await build({ root: ROOT, logLevel: "warn" });
    server = await preview({ root: ROOT, logLevel: "error", preview: { port: PORT, strictPort: true } });
    const base = server.config.base;
    baseUrl = "http://localhost:" + PORT + base;
    distFiles = listFiles(path.join(ROOT, "dist"), "", {});
    console.log("배포용 빌드를 띄웠습니다: " + baseUrl + "  (base = " + base + ")");
    check("base가 /WG/인가", base === "/WG/", base);
  } else {
    if (!baseUrl.endsWith("/")) baseUrl += "/";
    console.log("확인할 주소: " + baseUrl);
  }

  const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] });
  const seen = {};   // 두 번의 실행에서 받은 파일(주소의 경로 → 상태)
  try {
    for (const mode of ["plain", "dev"]) {
      const dev = mode === "dev";
      const url = baseUrl + (dev ? "?dev" : "");
      console.log("\n━━ " + (dev ? "?dev를 붙였을 때" : "주소 그대로(배포판의 모습)") + ": " + url);
      const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
      const page = await context.newPage();
      const errors = [], warnings = [], bad = [], failed = [], done = [];
      let navStart = 0;
      page.on("pageerror", function (error) { errors.push(String(error)); });
      page.on("console", function (message) {
        if (message.type() === "error") errors.push(message.text() + " @ " + (message.location().url || ""));
        if (message.type() === "warning") warnings.push(message.text());
      });
      page.on("response", function (response) {
        const u = new URL(response.url());
        if (u.protocol === "data:") return;
        // 한 번이라도 200으로 받았으면 받은 것입니다(다시 열 때는 캐시에 있어서 304로 옵니다)
        if (seen[u.pathname] !== 200) seen[u.pathname] = response.status();
        if (response.status() >= 400) bad.push(response.status() + " " + response.url());
      });
      page.on("requestfailed", function (request) { failed.push(request.url() + " (" + (request.failure() ? request.failure().errorText : "?") + ")"); });
      page.on("requestfinished", function (request) {
        const at = Date.now() - navStart;
        request.sizes().then(function (s) {
          done.push({ url: request.url(), at: at, bytes: s.responseBodySize + s.responseHeadersSize, body: s.responseBodySize });
        }).catch(function () {});
      });

      const shot = function (name) {
        return page.screenshot({ path: path.join(OUT_DIR, "check_" + TAG + "_" + mode + "_" + name + ".jpg"), type: "jpeg", quality: 80 });
      };
      const text = function (sel) { return page.evaluate(function (s) { const el = document.querySelector(s); return el ? el.textContent.trim() : null; }, sel); };
      const visible = function (sel) {
        return page.evaluate(function (s) {
          const el = document.querySelector(s);
          if (!el) return false;
          const style = getComputedStyle(el);
          return style.display !== "none" && style.visibility !== "hidden" && el.getClientRects().length > 0;
        }, sel);
      };
      const toasts = function () { return page.evaluate(function () { return Array.from(document.querySelectorAll("#toast .toastLine")).map(function (el) { return el.textContent; }); }); };
      // 키를 누른 채 조금씩 걸으며(걸음마다 E도 눌러 보고) 조건이 될 때까지 갑니다. 조건이 됐으면 true
      const walkUntil = async function (code, cond, options) {
        const o = Object.assign({ step: 160, max: 60, interact: true }, options);
        for (let i = 0; i < o.max; i++) {
          if (await cond()) return true;
          await page.keyboard.down(code);
          await page.waitForTimeout(o.step);
          await page.keyboard.up(code);
          if (o.interact) await page.keyboard.press("KeyE");
          await page.waitForTimeout(60);
        }
        return await cond();
      };

      // ── 1) 처음 불러오기
      navStart = Date.now();
      await page.goto(url, { waitUntil: "load" });
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(1500);   // 모델을 풀어 장면에 넣을 때까지
      const nav = await page.evaluate(function () {
        const n = performance.getEntriesByType("navigation")[0];
        return { dom: n.domContentLoadedEventEnd, load: n.loadEventEnd };
      });
      const first = done.slice();
      const lastAt = first.reduce(function (m, r) { return Math.max(m, r.at); }, 0);
      const total = first.reduce(function (s, r) { return s + r.bytes; }, 0);
      console.log("  처음 불러오기: 요청 " + first.length + "건, 전송 " + mb(total) +
                  " · 문서 준비 " + (nav.dom / 1000).toFixed(2) + "초 · load " + (nav.load / 1000).toFixed(2) + "초 · 마지막 파일까지 " + (lastAt / 1000).toFixed(2) + "초");
      first.sort(function (a, b) { return b.bytes - a.bytes; });
      for (const r of first.slice(0, 8)) console.log("      " + kb(r.bytes).padStart(9) + "  " + new URL(r.url).pathname);
      check("시작 로비가 뜨는가", String(await text("#lobbyGoal")).startsWith("로비"), await text("#lobbyGoal"));
      // 소리(2026-12-10): 처음 불러오기에는 소리 파일을 받지 않습니다(효과음은 첫 입력 뒤에, 배경음은 그 장소에 들어갈 때)
      const earlySound = first.filter(function (r) { return r.url.indexOf("/sounds/") !== -1; });
      check("처음 불러오기에 소리 파일을 받지 않는가", earlySound.length === 0, earlySound.length + "건");
      // 방 바깥의 석상(2026-12-10): 모델 셋은 처음 불러오기에 받지 않습니다(탑의 방이나 보스 방에 처음 들어설 때)
      const earlyStatue = first.filter(function (r) { return r.url.indexOf("statue_") !== -1; });
      check("처음 불러오기에 석상 모델을 받지 않는가", earlyStatue.length === 0, earlyStatue.length + "건");
      await shot("1_lobby");

      // ── 2) 캐릭터 교체 창: 저장된 선택을 대검으로 적어 놓고 다시 엽니다
      await page.evaluate(function (key) { localStorage.setItem(key, JSON.stringify({ selected: "great" })); }, RECORD_KEY);
      await page.reload({ waitUntil: "load" });
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(1200);
      // 거치대는 캐릭터가 나타나는 자리의 왼쪽 위에 있습니다: 위로 한 걸음 올라간 뒤(쓸 수 있는 거리 안의 줄) 왼쪽으로 걸으며 E를 눌러 봅니다
      await page.keyboard.down("KeyW");
      await page.waitForTimeout(130);
      await page.keyboard.up("KeyW");
      const opened = await walkUntil("KeyA", function () { return visible("#select"); }, { max: 30, step: 120 });
      check("캐릭터 교체 창이 열리는가(왼쪽으로 걸어가 E)", opened);
      const cards = await page.evaluate(function () {
        return Array.from(document.querySelectorAll("#select .card.character")).map(function (el) {
          return { id: el.dataset.id, disabled: el.disabled, locked: el.classList.contains("locked"), selected: el.classList.contains("selected"),
                   icon: !!el.querySelector(".lockIcon"), note: (el.querySelector(".own") || {}).textContent || "" };
        });
      });
      const byId = {};
      for (const c of cards) byId[c.id] = c;
      const three = ["spear", "dual", "great"];
      console.log("      " + cards.map(function (c) { return c.id + (c.selected ? "(고름)" : "") + (c.locked ? "[잠김: " + c.note + "]" : ""); }).join("  "));
      if (!dev) {
        check("창병·쌍검·대검이 보이되 잠겨 있는가(자물쇠, 누를 수 없음)", cards.length === 4 && three.every(function (id) { return byId[id] && byId[id].disabled && byId[id].locked && byId[id].icon; }));
        check("검사는 고를 수 있는가", !!byId.sword && !byId.sword.disabled && !byId.sword.locked);
        check("저장된 선택(대검)이 잠겨 있어 검사로 돌아갔는가", !!byId.sword && byId.sword.selected && !byId.great.selected);
        await page.evaluate(function () { document.querySelector('#select .card[data-id="great"]').click(); });   // 잠긴 카드를 눌러 봅니다
        await page.waitForTimeout(200);
        check("잠긴 카드를 눌러도 창이 그대로인가", await visible("#select"));
      } else {
        check("?dev: 네 캐릭터를 모두 고를 수 있는가", cards.length === 4 && cards.every(function (c) { return !c.disabled && !c.locked; }));
        check("?dev: 저장된 선택(대검)이 그대로인가", !!byId.great && byId.great.selected);
      }
      await shot("2_characters");
      await page.evaluate(function () { document.querySelector('#select .card[data-id="sword"]').click(); });   // 검사로 고르고 닫습니다
      await page.waitForTimeout(300);
      check("검사를 고르면 창이 닫히는가", !(await visible("#select")));

      // ── 3) 시작 로비 → 대문 → 탑 1층 (자리를 처음으로 돌리려고 다시 엽니다)
      await page.reload({ waitUntil: "load" });
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(1200);
      const inTower = await walkUntil("KeyW", async function () { return (await visible("#clockArea")) && (await text("#clockFloor")) === "1 / 20"; }, { max: 60 });
      check("대문(W로 걸어가 E) → 탑 1층", inTower, "층 표시 " + (await text("#clockFloor")));
      await page.waitForTimeout(600);
      check("큰 글씨 \"탑 1층\"", String(await text("#stageTitle")).indexOf("탑 1층") !== -1, await text("#stageTitle"));
      await page.waitForTimeout(2600);   // 화면이 다 밝아지고 게임이 흐르기 시작할 때까지
      await shot("3_tower1");

      // ── 4) 디버그 키와 디버그 표시
      if (!dev) {
        for (const code of ["KeyT", "KeyB", "KeyC", "KeyP", "KeyF", "KeyH", "KeyG", "BracketLeft", "BracketRight", "Backquote"]) {
          await page.keyboard.press(code);
          await page.waitForTimeout(120);
        }
        const lines = await toasts();
        check("디버그 키(T B C P F H G [ ] `)를 눌러도 알림이 없는가", lines.length === 0, JSON.stringify(lines));
        check("개발자 모드의 버튼과 패널이 없는가", !(await visible("#devToggle")) && !(await visible("#devPanel")));
        check("디버그 표시(화면 가로 타일)가 없는가", !(await visible("#debugInfo")), await text("#debugInfo"));
        check("층 표시가 그대로인가(키가 방을 바꾸지 않음)", (await text("#clockFloor")) === "1 / 20");
        await shot("4_keys");
      } else {
        await page.keyboard.press("KeyH");
        await page.waitForTimeout(250);
        const lines = await toasts();
        check("?dev: H 키에 알림이 뜨는가", lines.some(function (t) { return t.indexOf("위험도") !== -1; }), JSON.stringify(lines));
        check("?dev: 개발자 모드의 버튼이 보이는가", await visible("#devToggle"));
        check("?dev: 디버그 표시가 보이는가", (await visible("#debugInfo")) && String(await text("#debugInfo")).indexOf("화면 가로") !== -1, await text("#debugInfo"));
        await page.keyboard.press("Backquote");
        await page.waitForTimeout(200);
        check("?dev: ` 키로 개발자 모드의 패널이 열리는가", await visible("#devPanel"));
        await shot("4_devpanel");

        // ── 5) 탑 건너뛰기 → 정비소 → 대문 → 보스 방
        await page.click("#devSkip");
        await page.waitForTimeout(400);
        await page.keyboard.press("Backquote");   // 패널을 닫습니다
        const inShop = await walkUntil("KeyS", async function () { return String(await text("#lobbyGoal")).startsWith("정비소") && (await visible("#lobbyGoal")); }, { max: 40, step: 100, interact: false });
        check("?dev: 탑 건너뛰기 → 정비소", inShop, await text("#lobbyGoal"));
        await page.waitForTimeout(2600);
        await shot("5_workshop");
        // 시간의 제단(2026-12-10)이 시작 자리와 대문 사이의 길 한가운데에 서 있어서 돌아갑니다:
        // 곧장 올라가 제단 앞에서 E → 창이 열리는지 보고 닫은 뒤, 오른쪽으로 비껴 제단을 지나 다시 가운데로 와서 대문으로 갑니다
        const atAltar = await walkUntil("KeyW", async function () { return (await visible("#store")) && String(await text("#store h1")).indexOf("시간의 제단") !== -1; }, { max: 30 });
        check("?dev: 정비소의 제단(W로 걸어가 E) → 제단의 창의 첫 화면(박스 셋: 퍼크 뽑기 / 퍼크 승급 / 유물 구입)", atAltar && (await page.locator("#store .stBox").count()) === 3 &&
          (await page.evaluate(function () { return Array.from(document.querySelectorAll("#store h2")).map(function (el) { return el.textContent; }).join(" / "); })) === "퍼크 뽑기 / 퍼크 승급 / 유물 구입", await text("#store h1"));
        await page.waitForTimeout(500);
        await shot("5_altar");
        // 박스 셋(2026-12-10): 아래 키로 둘째 박스 → Enter로 그 항목의 화면 → Esc로 박스 셋으로
        await page.keyboard.press("ArrowDown");
        await page.keyboard.press("Enter");
        await page.waitForTimeout(300);
        const inPage = (await text("#store h2")) + (await visible("#stBack") ? " · 뒤로" : "");
        await shot("5_altar_page");
        await page.keyboard.press("Escape");
        await page.waitForTimeout(300);
        check("?dev: 제단의 창: 아래 키 + Enter → 퍼크 승급 화면(뒤로 버튼) → Esc → 박스 셋", inPage === "퍼크 승급 · 뒤로" && (await page.locator("#store .stBox").count()) === 3 && (await visible("#store")), inPage);
        // 유물 구입(2026-12-10): 박스마다 유물 그림이 뜨는지(그림을 못 받으면 .noPic이 붙어 임시 아이콘으로 돌아갑니다)
        await page.keyboard.press("ArrowDown");
        await page.keyboard.press("Enter");
        await page.waitForTimeout(900);
        const relicPics = await page.evaluate(function () {
          return Array.from(document.querySelectorAll("#store .stRelicBox .relicIcon")).map(function (el) {
            const img = el.querySelector("img");
            return (img.complete && img.naturalWidth > 0 && !el.classList.contains("noPic") ? "" : "없음:") + img.getAttribute("src").split("/").pop() + " " + img.naturalWidth;
          });
        });
        await shot("5_altar_relic");
        check("?dev: 제단의 유물 구입 화면: 진열된 유물의 박스마다 그림이 뜸", (await text("#store h2")) === "유물 구입" && relicPics.length === CONFIG.workshop.relicSlots && relicPics.every(function (t) { return t.indexOf("없음") !== 0; }), relicPics.join(", "));
        await page.keyboard.press("Escape");
        await page.waitForTimeout(300);
        await page.click("#stClose");
        await page.waitForTimeout(300);
        const hold = async function (code, ms) { await page.keyboard.down(code); await page.waitForTimeout(ms); await page.keyboard.up(code); await page.waitForTimeout(80); };
        await hold("KeyD", 500);    // 오른쪽으로 약 4칸(제단의 반폭 1.6칸 + 몸)
        await hold("KeyW", 900);    // 제단을 지나 위로 약 7칸
        await hold("KeyA", 500);    // 다시 가운데로(대문으로 가는 통로는 가운데의 10칸)
        const inBoss = await walkUntil("KeyW", async function () { return (await visible("#bossBar")) && (await text("#clockFloor")) === "보스"; }, { max: 70 });
        check("?dev: 정비소의 대문 → 보스 방", inBoss, "층 표시 " + (await text("#clockFloor")));
        await page.waitForTimeout(3200);
        await shot("6_boss");
      }

      // ── 이 실행의 요청과 콘솔
      const missing = warnings.filter(function (t) { return t.indexOf("불러오지 못했습니다") !== -1 || t.indexOf("찾지 못했습니다") !== -1; });
      check("404 등 실패한 응답 0건", bad.length === 0, bad.length + "건" + (bad.length ? ": " + bad.join(", ") : ""));
      check("끊긴 요청 0건", failed.length === 0, failed.length + "건" + (failed.length ? ": " + failed.join(", ") : ""));
      check("콘솔 오류 0건", errors.length === 0, errors.length + "건" + (errors.length ? ": " + errors.slice(0, 3).join(" | ") : ""));
      check("모델·그림을 못 불렀다는 경고 0건", missing.length === 0, missing.length + "건" + (missing.length ? ": " + missing.join(" | ") : ""));
      const other = warnings.filter(function (t) { return missing.indexOf(t) === -1; });
      if (other.length > 0) console.log("      (그 밖의 콘솔 경고 " + other.length + "건: " + other.slice(0, 3).join(" | ").slice(0, 300) + ")");
      await context.close();
    }

    // ── 모델·그림 파일이 왔는지, CSS가 가리키는 그림
    console.log("\n━━ 파일");
    const paths = Object.keys(seen);
    const got = function (tail) { return paths.some(function (p) { return p.endsWith(tail) && seen[p] === 200; }); };
    const need = ["models/cat_swordsman.glb", "models/GoldChest.glb", "models/pillar_brazier.glb", "textures/palette.png",
                  "textures/light_spill_01.png", "textures/light_spill_02.png", "textures/env/wall_smooth.jpg",
                  "textures/env/grain60/floor_base.jpg", "textures/env/grain60/floor_crack.jpg", "textures/env/grain60/floor_hairline.jpg", "textures/env/grain60/floor_heavy.jpg"];
    const lost = need.filter(function (tail) { return !got(tail); });
    check("모델 3개와 그림 8개가 전부 200으로 왔는가", lost.length === 0, lost.length ? "못 받은 것: " + lost.join(", ") : need.length + "개");
    // 유물 그림(2026-12-10): 게임이 시작한 뒤에 뒤에서 미리 받으므로(ui/icons.js의 preloadRelicImages) 플레이하는 동안 전부 왔어야 합니다
    const art = CONFIG.relics.art;
    const relicLost = CONFIG.relics.list.map(function (r) { return art.folder + r.id + art.ext; }).filter(function (tail) { return !got(tail); });
    check("유물 그림 " + CONFIG.relics.list.length + "장이 전부 200으로 왔는가", relicLost.length === 0, relicLost.length ? "못 받은 것: " + relicLost.join(", ") : CONFIG.relics.list.length + "장");
    // 소리(2026-12-10): 효과음은 첫 입력 뒤에 한꺼번에 받고, 배경음은 그 장소에 들어갈 때 받습니다(<audio>라 206으로 올 수도 있습니다).
    //   플레이하는 동안 받은 것을 보고, 전부(효과음 28개 + 배경음 3곡)를 그 주소에서 직접 받아 봅니다
    const snd = CONFIG.sound;
    const sfxLost = snd.sfx.filter(function (name) { return !got(snd.folder + "sfx/" + name + ".mp3"); });
    check("소리: 플레이하는 동안 효과음 " + snd.sfx.length + "개를 전부 200으로 받았는가", sfxLost.length === 0, sfxLost.length ? "못 받은 것: " + sfxLost.join(", ") : snd.sfx.length + "개");
    const heard = function (name) { return paths.some(function (p) { return p.endsWith(snd.folder + "bgm/" + name + ".mp3") && (seen[p] === 200 || seen[p] === 206); }); };
    const bgmNames = Array.from(new Set(Object.values(snd.bgm)));
    const bgmLost = bgmNames.filter(function (name) { return !heard(name); });
    check("소리: 로비 · 탑 · 보스전에 들어가며 배경음 " + bgmNames.length + "곡을 받았는가", bgmLost.length === 0, bgmLost.length ? "못 받은 것: " + bgmLost.join(", ") : bgmNames.join(", "));
    const soundBad = [];
    let soundBytes = 0;
    for (const tail of snd.sfx.map(function (n) { return "sfx/" + n + ".mp3"; }).concat(bgmNames.map(function (n) { return "bgm/" + n + ".mp3"; }))) {
      try {
        const res = await fetch(baseUrl + snd.folder + tail);
        const body = await res.arrayBuffer();
        soundBytes += body.byteLength;
        if (res.status !== 200 || body.byteLength < 1000 || !/audio|mpeg|octet/.test(res.headers.get("content-type") || "")) soundBad.push(tail + " (" + res.status + ", " + body.byteLength + "바이트, " + res.headers.get("content-type") + ")");
      } catch (error) { soundBad.push(tail + " (" + error.message + ")"); }
    }
    check("소리 파일 " + (snd.sfx.length + bgmNames.length) + "개가 그 주소에서 열리는가(직접 받아 보기)", soundBad.length === 0, soundBad.length ? soundBad.join(", ") : mb(soundBytes));
    // 글꼴(2026-12-10): 본문 글꼴과 지금의 제목 글꼴은 플레이하는 동안 왔어야 하고(미리 받기), 라이선스 파일도 같이 올라가 있어야 합니다
    const fontLost = ["fonts/wg-body.woff2", "fonts/wg-title-hahmlet.woff2"].filter(function (tail) { return !got(tail); });
    check("글꼴: 본문 글꼴과 제목 글꼴(함렛)이 200으로 왔는가", fontLost.length === 0, fontLost.length ? "못 받은 것: " + fontLost.join(", ") : "2개");
    const licenses = [];
    for (const name of ["OFL-Pretendard.txt", "OFL-Hahmlet.txt", "README.txt"]) {
      const res = await fetch(new URL("fonts/" + name, baseUrl));
      if (res.status === 200) seen[new URL("fonts/" + name, baseUrl).pathname] = 200;
      else licenses.push(name + " " + res.status);
    }
    check("글꼴: 라이선스 파일 둘과 README가 글꼴 옆에 있는가", licenses.length === 0, licenses.length ? licenses.join(", ") : "3개");
    // 시계 모양의 석판 틀(2026-12-10): 기본 모양 "지금"은 그림을 쓰지 않아서 플레이로는 불리지 않습니다. 개발자 모드에서 바꿨을 때 404가 아닌지 직접 받아 봅니다
    const clockLost = [];
    for (const name of ["ui/stone_clock.webp", "ui/stone_clock_neon.webp"]) {
      const res = await fetch(new URL(name, baseUrl));
      if (res.status === 200) seen[new URL(name, baseUrl).pathname] = 200;
      else clockLost.push(name + " " + res.status);
    }
    check("시계 모양의 석판 틀 그림 둘이 올라가 있는가", clockLost.length === 0, clockLost.length ? clockLost.join(", ") : "2개");
    // 석상 모델 셋(2026-12-10): 탑의 둘은 탑 1층에 들어설 때 받았어야 하고, 셋 다 그 주소에서 열려야 합니다(용은 보스 방에서 받습니다)
    const statueLost = [];
    for (const name of ["models/statue_hourglass.glb", "models/statue_monk.glb", "models/statue_dragon.glb"]) {
      const res = await fetch(new URL(name, baseUrl));
      if (res.status === 200) seen[new URL(name, baseUrl).pathname] = 200;
      else statueLost.push(name + " " + res.status);
    }
    const statuePlayed = ["models/statue_hourglass.glb", "models/statue_monk.glb"].filter(function (tail) { return !got(tail); });
    check("석상 모델 셋이 올라가 있고, 탑의 둘은 플레이하는 동안(탑 1층) 받았는가", statueLost.length === 0 && statuePlayed.length === 0, statueLost.concat(statuePlayed.map(function (n) { return n + " 플레이 중에 안 받음"; })).join(", ") || "3개");
    const cssPath = paths.find(function (p) { return p.endsWith(".css"); });
    const css = await (await fetch(new URL(cssPath, baseUrl))).text();
    const urls = Array.from(css.matchAll(/url\(([^)]+)\)/g)).map(function (m) { return m[1].replace(/["']/g, ""); }).filter(function (u) { return !u.startsWith("data:") && !u.startsWith("#"); });
    for (const u of Array.from(new Set(urls))) {
      const res = await fetch(new URL(u, new URL(cssPath, baseUrl)));
      check("CSS의 그림 " + u, res.status === 200, "상태 " + res.status);
      if (res.status === 200) seen[new URL(u, new URL(cssPath, baseUrl)).pathname] = 200;   // 아래의 "받지 않은 파일"에서 빼려고
    }

    if (distFiles) {
      // 로컬: dist/의 크기와, GitHub Pages가 글 파일을 gzip으로 보낼 때의 어림
      const base = new URL(baseUrl).pathname;
      let all = 0, used = 0, usedGz = 0;
      const unused = [];
      for (const rel in distFiles) {
        all += distFiles[rel];
        const hit = rel === "index.html" ? true : seen[base + rel] === 200;
        if (!hit) { unused.push(rel + " (" + kb(distFiles[rel]) + ")"); continue; }
        used += distFiles[rel];
        usedGz += /\.(html|js|css|svg|json)$/.test(rel) ? gzipSync(readFileSync(path.join(ROOT, "dist", rel))).length : distFiles[rel];
      }
      console.log("  dist/ 전체 " + mb(all) + " · 이 확인에서 실제로 받은 파일 " + mb(used) + " · 글 파일을 gzip으로 보내면 약 " + mb(usedGz));
      console.log("  그 크기를 받는 시간의 어림: 10Mbps " + (usedGz * 8 / 10e6).toFixed(1) + "초 · 50Mbps " + (usedGz * 8 / 50e6).toFixed(1) + "초 · 100Mbps " + (usedGz * 8 / 100e6).toFixed(1) + "초");
      console.log("  dist/에 있지만 이 확인에서 한 번도 받지 않은 파일 " + unused.length + "개: " + unused.join(", "));
    }
  } finally {
    await browser.close();
    if (server) await new Promise(function (resolve) { server.httpServer.close(resolve); });
  }

  const passed = checks.filter(function (c) { return c.ok; }).length;
  console.log("\n확인 " + checks.length + "건 중 " + passed + "건 통과" + (passed === checks.length ? "" : "  ← 실패: " + checks.filter(function (c) { return !c.ok; }).map(function (c) { return c.name; }).join(" / ")));
  process.exit(passed === checks.length ? 0 : 1);
}

main().catch(function (error) {
  console.error(error);
  process.exit(1);
});
