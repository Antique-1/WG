// ─────────────────────────────────────────────
// 글꼴의 화면과 측정(게임 코드가 아닙니다. 2026-12-10. 남은 일 6번)
//
//   node tools/capture-font.mjs <꼬리표>   → docs/style/compare/font_<꼬리표>.png
//
// 화면(v2부터. 디렉터가 함렛을 고르고 제목 글꼴을 쓰는 곳을 넓힌 뒤): 세 줄 = 지금 / 넓히기 전(제목 글꼴이 창의 제목과 카드 이름에만) / 넣기 전(시스템 글꼴),
//   칸 = 장소 이름 큰 글씨 · 퍼크 상인 창(구역 제목) · 유물 상인 창(유물의 이름) · 캐릭터 교체 창(캐릭터의 이름) · 위쪽의 장소 문구.
//   맨 아래에 탑의 시계(층수 배지: 넓히기 전 / 지금, 100 → 99초, 10 → 9초)와 정비소의 남은 시간
//   **v1(font_v1.png)은 제목 후보 셋(함렛 / 송명 / 나눔명조 ExtraBold)을 견준 판입니다: 그 둘의 글꼴 파일을 지웠으므로 다시 찍을 수 없습니다(v1로 돌리지 않습니다)**
// 측정(터미널에 찍습니다):
//   (1) 글꼴이 실제로 왔는지(본문, 제목), 숫자의 폭이 고정인지(0 ~ 9의 폭이 같은지)
//   (2) 글꼴을 넣기 전(시스템 글꼴)과 견줘 줄 수가 달라졌거나 자리를 넘치는 글: 퍼크 카드 전부(29장 × 일반·신화), 상인 창 둘, 유물 진열대,
//       캐릭터 교체 창, 침식 제단 창, 결과 화면, 탑의 HUD(알림 글 두 줄 포함), 캔버스에 그리는 꼬리표의 폭
//       "넣기 전"은 글꼴의 변수 둘을 시스템 글꼴의 차례로 되돌려서 만듭니다(같은 화면, 같은 상태에서 글꼴만 다르게)
// **글꼴이나 제목 규칙, 카드·창의 치수를 고치면 다시 돌립니다**
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const TAG = process.argv[2] || "v2";
if (TAG === "v1") { console.error("v1은 제목 후보 셋을 견준 기록입니다(다시 찍을 수 없습니다). 꼬리표를 v2 이상으로 주세요"); process.exit(1); }
// 2026-12-10에 제목 글꼴을 넓힌 곳("넓히기 전"의 화면은 이 선택자들만 본문 글꼴로 되돌려서 만듭니다). index.html의 "제목 글꼴" 규칙의 둘째 줄과 같습니다
const WIDENED = "#store h2, #store .stRelicText b, .shopbox .card.character strong, #lobbyGoal, #clockFloor";
const PORT = 5187;
const SYSTEM = '"Pretendard", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif';
mkdirSync(OUT_DIR, { recursive: true });

const server = await createServer({ root: ROOT, logLevel: "error", server: { port: PORT, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] });
const errors = [];
try {
  const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })).newPage();
  page.on("pageerror", function (error) { errors.push(String(error)); });
  page.on("console", function (m) { if (m.type() === "error") errors.push(m.text()); });
  await page.goto("http://localhost:" + PORT + "/", { waitUntil: "networkidle" });
  await page.waitForTimeout(800);

  // 글꼴 바꾸기: "new" = 게임 그대로 / "narrow" = 넓히기 전(넓힌 곳만 본문 글꼴로) / "old" = 넣기 전(변수 둘을 시스템 글꼴로)
  const setFontsOn = async function (target, mode) {
    await target.evaluate(async function (arg) {
      const fonts = await import("/src/ui/fonts.js");
      fonts.applyFonts();
      let style = document.getElementById("fontNarrow");
      if (!style) { style = document.createElement("style"); style.id = "fontNarrow"; document.head.appendChild(style); }
      style.textContent = arg.mode === "narrow" ? arg.widened + " { font-family: var(--font-body) !important; }" : "";
      if (arg.mode === "old") {
        document.documentElement.style.setProperty("--font-body", arg.system);
        document.documentElement.style.setProperty("--font-title", arg.system);
      }
      await document.fonts.ready;
    }, { mode: mode, system: SYSTEM, widened: WIDENED });
    await target.evaluate(function () { return document.fonts.ready; });
    await target.waitForTimeout(250);
  };
  const setFonts = function (mode) { return setFontsOn(page, mode); };

  // ── (1) 글꼴이 왔는지, 숫자의 폭 ───────────────────
  const loaded = await page.evaluate(async function () {
    const { CONFIG } = await import("/src/config.js");
    const families = [CONFIG.ui.fonts.body, CONFIG.ui.fonts.title];
    const out = {};
    for (const family of families) {
      const faces = await document.fonts.load('700 20px "' + family + '"', "가0A");
      out[family] = faces.length > 0 && faces[0].status === "loaded";
    }
    // 숫자의 폭: 본문 글꼴로 0 ~ 9를 하나씩 재서 가장 넓은 것과 가장 좁은 것의 차이를 봅니다(폭 고정이면 0)
    const probe = document.createElement("span");
    probe.style.cssText = "position:absolute;left:-999px;top:0;font-size:100px;white-space:pre";
    document.body.appendChild(probe);
    const widths = function (variant) {
      probe.style.fontVariantNumeric = variant;
      const w = [];
      for (let d = 0; d < 10; d++) { probe.textContent = String(d).repeat(10); w.push(probe.getBoundingClientRect().width / 10); }
      return { min: Math.min.apply(null, w).toFixed(2), max: Math.max.apply(null, w).toFixed(2) };
    };
    const digits = { tabular: widths("tabular-nums"), proportional: widths("proportional-nums"), family: getComputedStyle(probe).fontFamily.slice(0, 40) };
    probe.remove();
    return { loaded: out, digits: digits };
  });
  console.log("글꼴이 왔는지:", JSON.stringify(loaded.loaded));
  console.log("숫자의 폭(본문 글꼴, 100px에서 0 ~ 9): 폭 고정 " + loaded.digits.tabular.min + " ~ " + loaded.digits.tabular.max + "px · 폭 고정을 끄면 " + loaded.digits.proportional.min + " ~ " + loaded.digits.proportional.max + "px");

  // ── 장면 준비 ─────────────────────────────────
  // 정비소: 퍼크를 계열 넷에 걸쳐 가진 상태
  const toWorkshop = async function () {
    await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const { takePerk, perkById } = await import("/src/perk.js");
      const { openLobby } = await import("/src/lobby.js");
      const { resetShop } = await import("/src/shop.js");
      const { resetPicker } = await import("/src/perkpick.js");
      resetShop(); resetPicker();
      game.phase = "lobby";
      game.lobbyStage = "after";
      game.gateUnsealed = true;
      game.time = 446;
      openLobby({ onExit: function () {} });
      if (Object.keys(game.perks).length === 0) {
        for (const pick of [["magicBlade", 1], ["chainLightning", 0], ["execute", 2], ["rift", 0], ["dashCut", 1], ["shadowPet", 3], ["timeFreeze", 0]]) {
          const perk = perkById(pick[0]);
          if (perk) takePerk(perk, pick[1]);
        }
      }
      game.paused = true;
    });
    await page.waitForTimeout(300);
  };
  const closeAll = async function () {
    await page.evaluate(async function () {
      const { closeShop, resetShop } = await import("/src/shop.js");
      const { closePicker, resetPicker } = await import("/src/perkpick.js");
      const { closeCharacterSelect } = await import("/src/character.js");
      const { closeAltar } = await import("/src/altar.js");
      const { hideResult } = await import("/src/hud.js");
      try { closePicker(); } catch (e) {}
      try { closeShop(); } catch (e) {}
      try { closeCharacterSelect(); } catch (e) {}
      try { closeAltar(); } catch (e) {}
      try { hideResult(); } catch (e) {}
      resetShop(); resetPicker();
      const title = document.getElementById("stageTitle");
      title.style.animation = ""; title.style.opacity = ""; title.innerHTML = "";
    });
  };
  const perkIds = await page.evaluate(async function () {
    const { CONFIG } = await import("/src/config.js");
    return CONFIG.base.perks.map(function (p) { return p.id; });
  });

  const scenes = {
    // 장소 이름 큰 글씨: 정비소의 글(큰 글씨 + 작은 줄)을 연출 없이 띄워 둡니다
    title: async function () {
      await page.evaluate(async function () {
        const { CONFIG } = await import("/src/config.js");
        const t = CONFIG.lobby.transition.titles.workshop;
        const el = document.getElementById("stageTitle");
        el.innerHTML = "<b>" + t.title + "</b>" + (t.sub ? "<span>" + t.sub.replace("{t}", "446") + "</span>" : "");
        el.style.animation = "none";
        el.style.opacity = "1";
      });
    },
    // 퍼크 3택 창: 카드 넷(일반 · 레어 · 전설 · 신화). 등장 연출 없이
    pick: async function (list) {
      await page.evaluate(async function (items) {
        const { openShopDraw } = await import("/src/shop.js");
        const { debugOffer } = await import("/src/perkpick.js");
        openShopDraw(function () {});
        debugOffer(items, "none");
      }, list || [{ id: "magicBlade", rarity: 0 }, { id: "execute", rarity: 1 }, { id: "shadowPet", rarity: 2 }, { id: "timeBurn", rarity: 3 }]);
    },
    // 퍼크 상인 창: 가진 퍼크 하나를 골라 놓은 모습
    store: async function () {
      await page.evaluate(async function () {
        const { openShop, debugSelect } = await import("/src/shop.js");
        openShop(function () {});
        debugSelect("magicBlade", 0);
      });
    },
    relicShop: async function () {
      await page.evaluate(async function () { const { openRelicShop } = await import("/src/shop.js"); openRelicShop(function () {}); });
    },
    startRelics: async function () {
      await page.evaluate(async function () { const { openStartRelics } = await import("/src/shop.js"); openStartRelics(function () {}); });
    },
    characters: async function () {
      await page.evaluate(async function () { const { openCharacterSelect } = await import("/src/character.js"); openCharacterSelect(function () {}, {}); });
    },
    altar: async function () {
      await page.evaluate(async function () { const { openAltar } = await import("/src/altar.js"); openAltar(); });
    },
  };

  // ── (2) 줄 수와 넘침 재기 ─────────────────────────
  // root 안에서 글을 직접 가진 요소마다: 글, 줄 수(높이 ÷ 줄 간격), 제 칸을 넘치는지, 부모나 root 밖으로 나가는지
  const measure = async function (rootSelector) {
    return page.evaluate(function (sel) {
      const roots = [...document.querySelectorAll(sel)];
      const out = [];
      for (let r = 0; r < roots.length; r++) {
        const root = roots[r];
        const rootRect = root.getBoundingClientRect();
        if (rootRect.width === 0 || rootRect.height === 0) continue;
        const all = [root].concat([...root.querySelectorAll("*")]);
        all.forEach(function (el, index) {
          const own = [...el.childNodes].some(function (n) { return n.nodeType === 3 && n.textContent.trim() !== ""; });
          if (!own) return;
          if (el.classList.contains("clockLossText")) return;   // 시계에서 떨어져 나가는 "-15s"는 일부러 칸 밖으로 날아가는 연출입니다
          const style = getComputedStyle(el);
          if (style.display === "none" || style.visibility === "hidden") return;
          const rect = el.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) return;
          let line = parseFloat(style.lineHeight);
          if (!isFinite(line)) line = parseFloat(style.fontSize) * 1.2;
          const inline = style.display.startsWith("inline") && style.display === "inline";
          const lines = inline ? el.getClientRects().length : Math.max(1, Math.round(rect.height / line));
          out.push({
            key: sel + "#" + r + "#" + index, tag: el.tagName.toLowerCase() + (el.className && typeof el.className === "string" ? "." + el.className.split(" ")[0] : ""),
            text: el.textContent.trim().replace(/\s+/g, " ").slice(0, 34), lines: lines,
            overflow: el.scrollWidth > el.clientWidth + 1 && !inline,
            outside: rect.right > rootRect.right + 1 || rect.left < rootRect.left - 1 || rect.bottom > rootRect.bottom + 1,
          });
        });
      }
      return out;
    }, rootSelector);
  };
  const report = [];
  const compare = function (label, before, after) {
    const byKey = new Map(before.map(function (m) { return [m.key, m]; }));
    let changed = 0, more = 0, bad = 0;
    for (const a of after) {
      const b = byKey.get(a.key);
      const lineChange = b && b.lines !== a.lines;
      const nowBad = (a.overflow || a.outside) && !(b && (b.overflow || b.outside));
      if (lineChange) changed++;
      if (lineChange && a.lines > b.lines) more++;
      if (nowBad) bad++;
      // 줄이 줄어든 곳(글꼴이 좁아져서)은 수만 세고, 줄이 늘었거나 새로 넘치는 곳만 목록에 적습니다
      if ((lineChange && a.lines > b.lines) || nowBad) report.push(label + " · " + a.tag + " \"" + a.text + "\": " + (lineChange ? "줄 " + b.lines + " → " + a.lines : "") + (nowBad ? " 넘침" + (a.outside ? "(칸 밖)" : "") : ""));
    }
    return { count: after.length, changed: changed, more: more, bad: bad, stillBad: after.filter(function (a) { return a.overflow || a.outside; }).length };
  };
  // 같은 장면을 넣기 전의 글꼴과 지금의 글꼴로 잽니다
  const measureScene = async function (label, open, rootSelector) {
    await closeAll();
    await open();
    await page.waitForTimeout(200);
    await setFonts("old");
    const before = await measure(rootSelector);
    await setFonts("new");
    const result = compare(label, before, await measure(rootSelector));
    console.log("  " + label + " (글 " + before.length + "곳)  줄 줄어듦 " + (result.changed - result.more) + " · 줄 늘어남 " + result.more + " · 새로 넘침 " + result.bad);
  };

  await toWorkshop();
  console.log("넣기 전과 견준 줄 수·넘침:");
  // 퍼크 카드 전부: 세 장씩, 일반과 신화
  for (const rarity of [0, 3]) {
    for (let i = 0; i < perkIds.length; i += 3) {
      const items = perkIds.slice(i, i + 3).map(function (id) { return { id: id, rarity: rarity }; });
      await measureScene("퍼크 카드 " + ["일반", "", "", "신화"][rarity] + " " + items.map(function (x) { return x.id; }).join(","), function () { return scenes.pick(items); }, "#shop .pc");
    }
  }
  await measureScene("퍼크 3택 창(카드 넷)", function () { return scenes.pick(); }, "#shop");
  await measureScene("퍼크 상인 창", scenes.store, "#store");
  await measureScene("유물 상인 창", scenes.relicShop, "#store");
  await measureScene("캐릭터 교체 창", scenes.characters, "#select");
  await measureScene("침식 제단 창", scenes.altar, "#altar");
  // 위쪽의 장소 문구(#lobbyGoal)는 게임이 멈춰 있는 동안(창이 열려 있을 때) 숨으므로 멈춤을 풀고 잽니다
  const unpause = async function () {
    await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.paused = false; });
    await page.waitForTimeout(250);
  };
  await measureScene("정비소의 HUD", unpause, "#lobbyGoal, #lobbyWallet, #perkList");
  // 시작 로비의 유물 진열대
  await closeAll();
  await page.evaluate(async function () {
    const { game } = await import("/src/state.js");
    const { openLobby } = await import("/src/lobby.js");
    game.lobbyStage = "start";
    openLobby({ onExit: function () {} });
    game.paused = true;
  });
  await measureScene("유물 진열대 창", scenes.startRelics, "#store");
  // 탑의 HUD + 알림 글 두 줄 + 결과 화면
  await closeAll();
  await page.evaluate(async function () {
    const { game } = await import("/src/state.js");
    const { startRun } = await import("/src/run.js");
    const { showToast } = await import("/src/toast.js");
    const { CONFIG } = await import("/src/config.js");
    startRun("sword");
    game.time = 100;
    game.buffs = game.buffs || {};
    const relics = CONFIG.relics.list;
    showToast("유물 획득: " + relics[0].name);
    showToast("용의 비늘 조각이 막았습니다 · 남은 횟수 2");
  });
  await page.waitForTimeout(1700);
  await measureScene("탑의 HUD와 알림 글 두 줄", async function () {
    await page.evaluate(async function () {
      const { showToast } = await import("/src/toast.js");
      showToast("유물 획득: 짧은 모래시계"); showToast("용의 비늘 조각이 막았습니다 · 남은 횟수 2");
    });
  }, "#clockArea, #xpArea, #perkList, #toast");
  await measureScene("결과 화면", async function () {
    await page.evaluate(async function () {
      const { showResult } = await import("/src/hud.js");
      const { loadRecords } = await import("/src/record.js");
      showResult({ win: false, failedIn: "boss", bossTried: true, character: "sword", floor: 20, timeLeft: 0, towerTimeLeft: 132, level: 9, perkCount: 11, perkPicks: 11, levelPicks: 8, elitePicks: 2, shopPicks: 1,
        relics: ["luckyDice"], relicFrom: { luckyDice: "start" }, startRelic: "luckyDice", spent: { draw: 15, upgrade: 10, swap: 0, reroll: 3, relic: 30 }, bossStartTime: 74, bossPhase: 2, bossDamagePct: 61, bossErosionLoss: 12,
        burnSpent: 4, frozenTime: 6, dodges: 14 }, { unlockedNow: [], records: loadRecords() });
    });
  }, "#result");
  await closeAll();
  if (report.length === 0) console.log("  → 줄이 늘어나거나 새로 넘치는 글이 없습니다");
  else { console.log("  → 줄이 늘어났거나 새로 넘치는 곳 " + report.length + "건:"); for (const line of report) console.log("     " + line); }

  // 캔버스에 그리는 꼬리표의 폭(room.js의 makeLabel: 30픽셀 굵은 글씨): 넣기 전(맑은 고딕)과 지금
  const labels = await page.evaluate(async function (system) {
    const { CONFIG } = await import("/src/config.js");
    const { canvasFont } = await import("/src/ui/fonts.js");
    const texts = [];
    for (const key of Object.keys(CONFIG.lobby.facilities)) if (CONFIG.lobby.facilities[key].label) texts.push(CONFIG.lobby.facilities[key].label);
    texts.push(CONFIG.run.exitDoor.label || "정비소", "유물 진열대 · 짧은 모래시계", "허수아비 · 초당 피해 1234", "캐릭터 교체 [E]", "신속 · 침식 흔적");
    const ctx = document.createElement("canvas").getContext("2d");
    return texts.map(function (text) {
      ctx.font = 'bold 30px "Malgun Gothic", "Noto Sans KR", sans-serif';
      const before = ctx.measureText(text).width;
      ctx.font = canvasFont("bold", 30);
      return { text: text, before: Math.round(before), after: Math.round(ctx.measureText(text).width) };
    });
  }, SYSTEM);
  console.log("꼬리표의 폭(30픽셀 굵은 글씨, 넣기 전 → 지금): " + labels.map(function (l) { return l.text + " " + l.before + " → " + l.after; }).join(" / "));

  // ── 화면 ─────────────────────────────────────
  const shots = {};
  const grab = async function (clip) {
    return (await page.screenshot({ type: "png", clip: clip })).toString("base64");
  };
  // 요소들을 다 담는 네모(여백을 조금 두고)
  const boxOf = async function (selector, pad) {
    return page.evaluate(function (arg) {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const el of document.querySelectorAll(arg.selector)) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        x0 = Math.min(x0, r.left); y0 = Math.min(y0, r.top); x1 = Math.max(x1, r.right); y1 = Math.max(y1, r.bottom);
      }
      x0 = Math.max(0, Math.floor(x0 - arg.pad)); y0 = Math.max(0, Math.floor(y0 - arg.pad));
      return { x: x0, y: y0, width: Math.min(innerWidth, Math.ceil(x1 + arg.pad)) - x0, height: Math.min(innerHeight, Math.ceil(y1 + arg.pad)) - y0 };
    }, { selector: selector, pad: pad });
  };
  const STORE = "#store .stHead, #store section", CHARS = "#select h1, #select .card, #select .note";
  await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.toasts.length = 0; });
  await page.waitForTimeout(200);
  await toWorkshop();
  const MODES = [["new", "지금: 제목 = 함렛 · 본문 = 프리텐다드(제목 글꼴을 넓힌 뒤)"], ["narrow", "넓히기 전: 제목 글꼴이 창의 제목과 카드 이름에만"], ["old", "넣기 전(시스템 글꼴)"]];
  for (const mode of MODES) {
    const id = mode[0];
    await closeAll(); await setFonts(id);
    await scenes.title(); await page.waitForTimeout(150);
    shots[id + "_title"] = await grab({ x: 480, y: 250, width: 960, height: 340 });
    await closeAll(); await unpause();
    shots[id + "_goal"] = await grab(await boxOf("#lobbyGoal", 12));
    await scenes.store(); await page.waitForTimeout(300);
    shots[id + "_store"] = await grab(await boxOf(STORE, 14));
    await closeAll(); await scenes.relicShop(); await page.waitForTimeout(300);
    shots[id + "_relics"] = await grab(await boxOf(STORE, 14));
    await closeAll(); await scenes.characters(); await page.waitForTimeout(300);
    shots[id + "_chars"] = await grab(await boxOf(CHARS, 16));
  }
  await closeAll();
  await setFonts("new");

  // 시계(탑)와 정비소의 남은 시간: 100 → 99초, 10 → 9초. 화면을 3배로 찍습니다
  const big = await (await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 3 })).newPage();
  big.on("pageerror", function (error) { errors.push(String(error)); });
  await big.goto("http://localhost:" + PORT + "/", { waitUntil: "networkidle" });
  await big.waitForTimeout(800);
  const clockShots = [];
  for (const where of ["tower", "workshop"]) {
    await big.evaluate(async function (place) {
      const { game } = await import("/src/state.js");
      const { startRun } = await import("/src/run.js");
      const { openLobby } = await import("/src/lobby.js");
      if (place === "tower") startRun("sword");
      else { game.phase = "lobby"; game.lobbyStage = "after"; game.gateUnsealed = true; openLobby({ onExit: function () {} }); }
    }, where);
    await big.waitForTimeout(1900);   // 장소의 큰 글씨가 사라질 때까지
    for (const seconds of (where === "tower" ? [-100, 100, 99, 10, 9] : [100, 99, 10, 9])) {   // 음수 = 넓히기 전의 모습으로 그 초
      await setFontsOn(big, seconds < 0 ? "narrow" : "new");
      await big.evaluate(async function (t) {
        const { game } = await import("/src/state.js");
        game.paused = true;
        game.time = t;
      }, Math.abs(seconds));
      await big.waitForTimeout(250);
      const box = await big.locator(where === "tower" ? "#clockArea" : "#lobbyWallet").boundingBox();
      const pad = 8;
      const data = (await big.screenshot({ type: "png", clip: { x: box.x - pad, y: box.y - pad, width: box.width + pad * 2, height: box.height + pad * 2 } })).toString("base64");
      const text = await big.evaluate(function (sel) { return document.querySelector(sel).textContent.trim().replace(/\s+/g, " "); }, where === "tower" ? "#clockArea" : "#lobbyWallet");
      clockShots.push({ where: where, seconds: Math.abs(seconds), narrow: seconds < 0, data: data, w: box.width + pad * 2, text: text });
    }
    await big.evaluate(async function () { const { game } = await import("/src/state.js"); game.paused = false; });
  }
  console.log("시계의 글: " + clockShots.map(function (c) { return (c.where === "tower" ? "탑 " : "정비소 ") + c.seconds + "초 = \"" + c.text + "\""; }).join(" / "));
  await big.close();

  // 한 장에 모으기
  const img = function (data, width) { return "<img style='display:block;width:" + width + "px' src='data:image/png;base64," + data + "'>"; };
  let html = "<body style='margin:0;padding:18px;background:#0d0f12;color:#e9edf2;font:16px \"Malgun Gothic\",sans-serif'><div id='sheet' style='display:inline-block'>";
  html += "<div style='font-size:20px;font-weight:700;margin-bottom:10px'>글꼴 · 제목 = 함렛(디렉터가 고름), 본문 = 프리텐다드 · 칸: 장소 이름 큰 글씨와 위쪽의 장소 문구 / 퍼크 상인 창 / 유물 상인 창 / 캐릭터 교체 창</div>";
  for (const row of MODES) {
    html += "<div style='margin:14px 0 6px;font-weight:700'>" + row[1] + "</div><div style='display:flex;gap:8px;align-items:flex-start'>";
    html += "<div>" + img(shots[row[0] + "_title"], 560) + "<div style='height:8px'></div>" + img(shots[row[0] + "_goal"], 360) + "</div>";
    html += img(shots[row[0] + "_store"], 1300) + img(shots[row[0] + "_relics"], 900) + img(shots[row[0] + "_chars"], 900) + "</div>";
  }
  html += "<div style='margin:18px 0 6px;font-weight:700'>탑의 시계(숫자 = 본문 글꼴 + 폭 고정, 층수 배지 = 제목 글꼴)와 정비소의 남은 시간: 100 → 99초, 10 → 9초</div><div style='display:flex;gap:10px;align-items:flex-end'>";
  for (const c of clockShots) html += "<div style='text-align:center'>" + img(c.data, Math.round(c.w * 1.5)) + "<div style='padding-top:4px'>" + (c.narrow ? "넓히기 전 · " : "") + c.seconds + "초</div></div>";
  html += "</div></div></body>";
  const sheet = await page.context().newPage();
  await sheet.setViewportSize({ width: 4400, height: 200 });
  await sheet.setContent(html);
  await sheet.waitForTimeout(300);
  const file = path.join(OUT_DIR, "font_" + TAG + ".png");
  await (await sheet.$("#sheet")).screenshot({ path: file, type: "png" });
  await sheet.close();
  console.log("저장:", path.relative(ROOT, file));
  console.log("페이지 오류 " + errors.length + "건" + (errors.length ? ": " + errors.slice(0, 5).join(" | ") : ""));
} finally {
  await browser.close();
  await server.close();
}
