// ─────────────────────────────────────────────
// UI 키트 테스트 페이지를 만드는 스크립트 (게임 코드가 아닙니다)
//
//   npm run uikit            → docs/style/ui_kit.html을 다시 만듭니다
//   npm run uikit -- shots   → 만든 뒤 토큰 넷(초록, 청록, 하늘색, 로비)의 화면도 찍습니다(docs/style/compare/ui_kit_<토큰>.png)
//
// 페이지에는 UI 키트의 모든 부품이 한 화면에 나열돼 있고, 위쪽의 버튼으로 토큰을 바꿔 봅니다.
// 게임과 같은 것을 씁니다: 색은 src/ui/tokens.js가 계산한 토큰, 스타일은 src/ui/kit.css, 아이콘은 src/ui/icons/의 SVG.
// 그것들을 한 파일에 통째로 넣어 만들기 때문에(인라인) 서버 없이 파일을 바로 열어 볼 수 있습니다.
// 토큰의 계산이나 키트의 스타일을 고친 뒤에는 이 스크립트를 다시 돌립니다
// ─────────────────────────────────────────────
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { CONFIG } from "../src/config.js";
import { uiTokens, uiTokenVars, luminance } from "../src/ui/tokens.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "docs", "style", "ui_kit.html");
const SHOTS = process.argv.includes("shots");

// 토큰 넷(초록, 청록, 시작 로비, 정비소): 이름표, 종류(farm / lobby), 바이옴
const SETS = [
  { id: "green", label: "초록", set: "farm", biome: "green" },
  { id: "teal", label: "청록", set: "farm", biome: "teal" },
  // 2026-12-04: 하늘색은 탑에서 빠지고 시작 로비의 색이 됐습니다. 정비소는 팔레트를 따로 갖습니다(지금 = 갈색. 색은 비교 중)
  { id: "lobby", label: "시작 로비(하늘색)", set: "farm", biome: "lobby" },   // "lobby" 벌은 지금 로비 맵의 팔레트 하나만 돌려주므로 이름으로 고를 때는 "farm" 벌로 읽습니다(계산은 같습니다)
  { id: "workshop", label: "정비소(지금)", set: "farm", biome: "workshop" },
];

function icon(name) {
  return readFileSync(path.join(ROOT, "src", "ui", "icons", name + ".svg"), "utf8").replace(/<!--[\s\S]*?-->/g, "").trim();
}
function hexCss(value) {
  return "#" + value.toString(16).padStart(6, "0");
}

// 토큰마다의 CSS 변수 묶음. body에 붙은 클래스(tk-green 등)로 바꿉니다. 페이지의 바탕은 그 바이옴의 바닥색입니다(HUD는 맵 위에 놓이므로)
let tokenCss = "";
for (const s of SETS) {
  const vars = uiTokenVars(s.set, s.biome);
  const palette = CONFIG.env.biomes[s.biome];
  tokenCss += "body.tk-" + s.id + " {\n";
  for (const name in vars) tokenCss += "  " + name + ": " + vars[name] + ";\n";
  tokenCss += "  --map-floor: " + hexCss(palette.floor) + ";\n  --map-lit: " + hexCss(palette.litColor) + ";\n  --map-shadow: " + hexCss(palette.shadowColor) + ";\n}\n";
}

// 원형 시계의 판: 가는 고리 + 굵은 고리 + 12등분 눈금 + 남은 시간의 고리(share: 0 ~ 1)
function clockHtml(share, text) {
  let ticks = "";
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    const r0 = i % 3 === 0 ? 30 : 33;   // 3, 6, 9, 12시의 눈금은 조금 길게
    const x0 = 50 + Math.sin(a) * r0, y0 = 50 - Math.cos(a) * r0;
    const x1 = 50 + Math.sin(a) * 37, y1 = 50 - Math.cos(a) * 37;
    ticks += "<line class='tick' x1='" + x0.toFixed(2) + "' y1='" + y0.toFixed(2) + "' x2='" + x1.toFixed(2) + "' y2='" + y1.toFixed(2) + "' stroke-width='1.4'/>";
  }
  const r = 43.5;
  const length = 2 * Math.PI * r;
  return "<div class='uk-clock'><svg viewBox='0 0 100 100'>" +
    "<circle class='face' cx='50' cy='50' r='48'/>" +
    "<circle class='ring-thick' cx='50' cy='50' r='43.5' stroke-width='7'/>" +
    "<circle class='ring-thin' cx='50' cy='50' r='48' stroke-width='1.2'/>" +
    "<circle class='ring-thin' cx='50' cy='50' r='28' stroke-width='1.2'/>" +
    ticks +
    "<circle class='fill' cx='50' cy='50' r='" + r + "' stroke-width='7' stroke-dasharray='" + (length * share).toFixed(2) + " " + length.toFixed(2) + "' transform='rotate(-90 50 50)'/>" +
    "</svg><div class='time'>" + text + "</div></div>";
}

// 슬롯에 넣어 볼 임시 아이콘. 색은 토큰으로 줍니다(재화의 정보색 토큰은 2026-11-27에 재화와 같이 없앴습니다)
function coinSvg(varName) {
  return "<svg viewBox='0 0 24 24'><rect x='4' y='4' width='16' height='16' fill='var(" + varName + ")'/><rect x='8' y='8' width='8' height='8' fill='none' stroke='#000' stroke-opacity='0.3' stroke-width='1.6'/></svg>";
}

const roles = CONFIG.base.roles;
const families = CONFIG.base.families;
const doorNames = { normal: "일반 전투", elite: "엘리트", gold: "황금 상자", altar: "침식 제단", boss: "보스" };

let body = "";
body += "<header><h1>UI 키트</h1><p>토큰</p><div class='switch'>" +
  SETS.map(function (s) { return "<button data-set='" + s.id + "'>" + s.label + "</button>"; }).join("") +
  "</div><p class='note'>바탕은 그 바이옴의 바닥색입니다(오른쪽 띠: 빛 받은 바닥 / 그늘). 색은 src/ui/tokens.js가 맵의 색에서 계산합니다</p></header>";

// 토큰 견본과 휘도
body += "<section><h2>토큰과 상대 휘도</h2><div class='row top' id='swatches'></div></section>";

// 패널
body += "<section class='half'><h2>패널 (9-슬라이스. 가는 선 두 줄, 윗변의 줄)</h2><div class='row top'>" +
  "<div class='uk-panel'><div class='uk-text'>작은 패널</div><div class='uk-text dim'>남은 적 3</div></div>" +
  "<div class='uk-panel is-glow'><div class='uk-text'>반응할 때</div><div class='uk-text dim'>바깥에 발광선 한 줄</div></div>" +
  "<div class='uk-panel big' style='width:38vh'><div class='uk-text' style='font-size:2.2vh;font-weight:800'>큰 패널</div><div class='uk-text dim'>창에 씁니다. 네 귀퉁이에 回 장식</div></div>" +
  "</div></section>";

// 버튼
body += "<section class='half'><h2>버튼 (기본 / 호버 / 누름 / 비활성)</h2><div class='row'>" +
  "<button class='uk-btn'>기본</button><button class='uk-btn is-hover'>호버</button><button class='uk-btn is-pressed'>누름</button><button class='uk-btn' disabled>비활성</button>" +
  "</div><p class='hint'>호버는 같은 색을 밝게만, 누름은 가운데가 밝은 가로 띠</p>" +
  "<h2>키캡 (마지막: 누른 모습)</h2><div class='row'>" +
  ["W", "A", "S", "D"].map(function (k) { return "<span class='uk-key'>" + k + "</span>"; }).join("") +
  "<span class='uk-key'>Space</span><span class='uk-key is-pressed'>E</span></div></section>";

// 슬롯, 키캡
body += "<section class='half'><h2>슬롯 (틈은 가장 어두운 색, 빈 칸은 네모 안의 네모)</h2><div class='row'>" +
  "<div class='uk-slots' style='grid-template-columns:repeat(3, auto)'>" +
  "<div class='uk-slot'>" + coinSvg("--ui-dim") + "<span class='uk-count'>12</span></div>" +
  "<div class='uk-slot'>" + coinSvg("--ui-ink") + "<span class='uk-count'>3</span></div>" +
  "<div class='uk-slot is-glow'>" + coinSvg("--ui-reward") + "<span class='uk-count'>1</span></div>" +
  "<div class='uk-slot empty'></div><div class='uk-slot empty'></div><div class='uk-slot empty'></div></div>" +
  "<span class='uk-text dim'>셋째 칸: 획득한 순간(테두리에 발광선)</span></div></section>";
// 꼬리표
body += "<section class='half'><h2>꼬리표 (문 팻말형: 어두운 판 + 색 테두리 + 같은 색 글자)</h2><div class='row'>" +
  "<span class='uk-tag'>평소</span>" +
  Object.keys(doorNames).map(function (kind) { return "<span class='uk-tag' style='color:var(--ui-door-" + kind + ")'>" + doorNames[kind] + "</span>"; }).join("") +
  CONFIG.grades.map(function (g, i) { return "<span class='uk-tag' style='color:var(--ui-grade" + i + ")'>" + g.name + "</span>"; }).join("") +
  "</div></section>";

// 시계, 진행 막대
body += "<section class='half'><h2>원형 시계의 판 (가는 고리 + 굵은 고리 + 12등분 눈금)</h2><div class='row'>" + clockHtml(0.72, "2:10") + clockHtml(0.12, "0:21") + "</div></section>";
body += "<section class='half'><h2>진행 막대 (바닥등의 틈: 양 끝은 발광색, 가운데는 밝게)</h2><div class='col'>" +
  "<div class='uk-bar'><i style='width:100%'></i></div><div class='uk-bar'><i style='width:62%'></i></div><div class='uk-bar'><i style='width:18%'></i></div></div></section>";

// 아이콘
body += "<section><h2>아이콘 (선으로 그린 무채색. 색은 글자색을 따라갑니다)</h2><div class='row'>" +
  Object.keys(roles).map(function (key) { return "<div class='cell'><span class='uk-icon'>" + icon("role_" + key) + "</span><span class='uk-text dim'>" + roles[key].name + "</span></div>"; }).join("") +
  "<span class='sep'></span>" +
  Object.keys(families).map(function (key) { return "<div class='cell'><span class='uk-icon'>" + icon("family_" + key) + "</span><span class='uk-text dim'>" + families[key].name + "</span></div>"; }).join("") +
  "<span class='sep'></span>" +
  ["normal", "elite", "gold", "altar"].map(function (kind) { return "<div class='cell'><span class='uk-icon' style='color:var(--ui-door-" + kind + ")'>" + icon("room_" + kind) + "</span><span class='uk-text dim'>" + doorNames[kind] + "</span></div>"; }).join("") +
  "<span class='sep'></span>" +
  [["role_utility", "보조 (확정: C 꺾쇠와 네모)"], ["role_utility_a", "고르지 않은 후보 A (틀 안의 십자)"], ["role_utility_b", "고르지 않은 후보 B (깃발)"]].map(function (c) {
    return "<div class='cell'><span class='uk-icon' style='--uk:1.8vh'>" + icon(c[0]) + "</span><span class='uk-text dim'>" + c[1] + "</span></div>";
  }).join("") +
  "</div></section>";

// 토큰 견본의 자료(토큰마다의 값과 휘도). 페이지 안의 짧은 스크립트가 지금 토큰의 것을 그립니다
const swatchData = {};
for (const s of SETS) {
  const t = uiTokens(s.set, s.biome);
  swatchData[s.id] = [
    ["panel", t.panelSolid, "패널 (목표 0.03 이하)"], ["panelTop", t.panelTop, "윗변의 줄"], ["face", t.face, "버튼·슬롯의 면"],
    ["line", t.line, "평소의 선 (0.09 ~ 0.2)"], ["glow", t.glow, "발광선 (0.25 ~ 0.6)"], ["glowCore", t.glowCore, "틈의 가운데"],
    ["gap", t.gap, "슬롯 사이의 틈"], ["hole", t.hole, "빈 슬롯의 네모"], ["trim", t.trim, "시계의 판"],
  ].map(function (row) { return { name: row[0], color: row[1], note: row[2], lum: luminance(row[1]).toFixed(3) }; });
}

const kitCss = readFileSync(path.join(ROOT, "src", "ui", "kit.css"), "utf8");
const pageCss = `
  html, body { margin: 0; }
  body { background: var(--map-floor); min-height: 100vh; padding: 2vh 3vh; box-sizing: border-box; overflow: hidden; position: relative; }
  body::before { content: ""; position: fixed; right: 0; top: 0; bottom: 0; width: 9vh; background: linear-gradient(180deg, var(--map-lit) 0 50%, var(--map-shadow) 50% 100%); }
  header { display: flex; align-items: baseline; gap: 1.6vh; margin-bottom: 1vh; }
  header h1 { margin: 0; font-size: 3vh; color: var(--ui-ink); }
  header p { margin: 0; color: var(--ui-dim); font-size: 1.6vh; }
  .switch { display: flex; gap: 0.6vh; }
  .switch button { font: inherit; font-size: 1.6vh; font-weight: 700; padding: 0.5vh 1.4vh; background: #10141c; color: #e9edf2; border: 1px solid #5a6472; cursor: pointer; }
  .switch button.on { background: #e9edf2; color: #10141c; }
  main { display: flex; flex-wrap: wrap; gap: 1.2vh 3vh; width: calc(100% - 10vh); }
  section { width: 100%; }
  section.half { width: calc(50% - 1.5vh); }
  h2 { margin: 0 0 0.8vh; font-size: 1.5vh; font-weight: 700; color: var(--ui-dim); }
  .row { display: flex; align-items: center; gap: 1.6vh; flex-wrap: wrap; }
  .row.top { align-items: flex-start; }
  .col { display: flex; flex-direction: column; gap: 1vh; }
  .hint { margin: 0.6vh 0 1vh; font-size: 1.4vh; color: var(--ui-dim); }
  .cell { display: flex; flex-direction: column; align-items: center; gap: 0.4vh; font-size: 1.4vh; }
  .sep { width: 1px; align-self: stretch; background: var(--ui-line); margin: 0 1vh; }
  .sw { display: flex; flex-direction: column; gap: 0.3vh; font-size: 1.3vh; color: var(--ui-ink); width: 15.5vh; }
  .sw i { display: block; height: 3.4vh; border: 1px solid rgba(255, 255, 255, 0.25); }
  .sw b { font-weight: 700; }
  .sw span { color: var(--ui-dim); }
`;
const script = `
  const DATA = ${JSON.stringify(swatchData)};
  function pick(id) {
    document.body.className = "uk tk-" + id;
    for (const b of document.querySelectorAll(".switch button")) b.classList.toggle("on", b.dataset.set === id);
    document.getElementById("swatches").innerHTML = DATA[id].map(function (s) {
      return "<div class='sw'><i style='background:" + s.color + "'></i><b>" + s.name + " " + s.color + "</b><span>휘도 " + s.lum + " · " + s.note + "</span></div>";
    }).join("");
  }
  for (const b of document.querySelectorAll(".switch button")) b.addEventListener("click", function () { pick(b.dataset.set); });
  pick(new URLSearchParams(location.search).get("set") || "${SETS[0].id}");
`;
const html = "<!doctype html>\n<html lang=\"ko\">\n<head>\n<meta charset=\"utf-8\">\n<title>UI 키트</title>\n" +
  "<!-- 이 파일은 tools/make-ui-kit.mjs가 만듭니다(npm run uikit). 직접 고치지 말고 src/ui/tokens.js, src/ui/kit.css를 고친 뒤 다시 만듭니다 -->\n" +
  "<style>\n" + tokenCss + kitCss + pageCss + "</style>\n</head>\n<body class=\"uk\">\n" + body.replace("</header>", "</header><main>") + "</main>\n<script>" + script + "</script>\n</body>\n</html>\n";
mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, html, "utf8");
console.log("만들었습니다: " + path.relative(ROOT, OUT));

// 휘도 표(터미널): 토큰마다 패널, 평소의 선, 발광선
for (const s of SETS) {
  const rows = swatchData[s.id];
  const get = function (name) { return rows.find(function (r) { return r.name === name; }); };
  console.log("  " + s.label.padEnd(4, " ") + " 패널 " + get("panel").color + " " + get("panel").lum + " | 선 " + get("line").color + " " + get("line").lum + " | 발광선 " + get("glow").color + " " + get("glow").lum);
}

if (SHOTS) {
  const { chromium } = await import("playwright-core");
  const dir = path.join(ROOT, "docs", "style", "compare");
  mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })).newPage();
    for (const s of SETS) {
      await page.goto(pathToFileURL(OUT).href + "?set=" + s.id);
      await page.waitForTimeout(300);
      const file = path.join(dir, "ui_kit_" + s.id + ".png");
      await page.screenshot({ path: file, type: "png" });
      console.log("저장: " + path.relative(ROOT, file));
    }
  } finally {
    await browser.close();
  }
}
