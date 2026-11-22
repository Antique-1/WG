// ─────────────────────────────────────────────
// 퍼크 카드의 석판 틀을 한 번 구워 그림 파일로 만듭니다 (게임 코드가 아닙니다)
//
//   node tools/bake-stone.mjs   → public/ui/stone_frame.png
//
// 석판의 질감(노이즈, 왼쪽 위에서 오는 빛의 엠보스, 넓은 얼룩, 금, 모서리의 깨진 자국)은 SVG 필터로 만드는데,
// 그 필터를 게임에서 매번 돌리면 느립니다. 그래서 기준 시안(docs/style/perk_final_mock.html)과 같은 필터로 여기서 한 번만 그려
// 투명한 PNG로 저장하고, 게임은 그 그림을 카드의 틀로 씁니다(9-슬라이스. src/ui/perkcard.css).
// 그림에 들어 있는 것: 아래의 흐린 그림자, 석판의 두께(옆면과 그 위쪽 모서리의 가는 밝은 선), 질감 입힌 석판, 가장자리의 밝고 어두운 빗면,
//   안쪽 턱의 그림자, 홈(네온이 들어갈 어두운 길). 네온과 카드의 내용은 들어 있지 않습니다(등급마다 달라서 게임이 그립니다).
// 석판의 색은 로비의 UI 토큰에서 계산합니다(시안의 녹색 회색은 임시값이었습니다). 로비 팔레트나 치수를 바꾸면 다시 굽습니다.
// 치수(카드 260 × 372, 석판의 두께, 여백)는 src/ui/perkcard.js의 FRAME과 같은 값입니다(같이 고칩니다)
// ─────────────────────────────────────────────
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { CONFIG } from "../src/config.js";
import { uiTokens } from "../src/ui/tokens.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "public", "ui", "stone_frame.png");
const W = 260, H = 372;                             // 카드의 크기(시안과 같음)
const PAD = { left: 12, right: 12, top: 6, bottom: 30 };   // 그림자와 두께가 삐져나오는 여백
const SCALE = 2;                                    // 두 배로 구워 큰 화면에서도 또렷하게

const tk = uiTokens("lobby");
const palette = CONFIG.env.biomes[CONFIG.lobby.biome];
const hex = function (v) { return "#" + v.toString(16).padStart(6, "0"); };
const stone = tk.line;            // 석판의 면: 새긴 무늬색(floor × 1.45). 패널보다 밝은 돌
const side = tk.panelTop;         // 두께의 옆면: 석판보다 어두운 톤(wall)
const sideLine = tk.trim;         // 옆면 위쪽 모서리의 가는 밝은 선
const lightTint = hex(palette.flameCore);   // 엠보스의 빛 색(로비의 가장 밝은 색)
const dark = hex(palette.void);   // 금과 깨진 자국

function ch(x0, y0, x1, y1, c) {
  return "M" + (x0 + c) + " " + y0 + " H" + (x1 - c) + " L" + x1 + " " + (y0 + c) + " V" + (y1 - c) + " L" + (x1 - c) + " " + y1 + " H" + (x0 + c) + " L" + x0 + " " + (y1 - c) + " V" + (y0 + c) + " Z";
}
const OUTER = ch(0, 0, W, H, 16);
const INNER = ch(20, 34, W - 20, H - 20, 8);
// 홈의 길: 석판 두께의 가운데를 한 바퀴 돌고, 위쪽 가운데에서 뇌문 4칸으로 꺾여 올라갑니다(perkcard.js의 groovePath와 같은 길)
const GX0 = 10, GX1 = W - 10, GY0 = 24, GY1 = H - 10, GC = 12;
let G = "M" + (GX0 + GC) + " " + GY0 + " H" + (GX1 - GC) + " L" + GX1 + " " + (GY0 + GC) + " V" + (GY1 - GC) + " L" + (GX1 - GC) + " " + GY1 + " H" + (GX0 + GC) + " L" + GX0 + " " + (GY1 - GC) + " V" + (GY0 + GC) + " Z";
for (let i = 0; i < 4; i++) {
  const x = W / 2 - 44 + i * 22;
  G += " M" + x + " " + GY0 + " V" + (GY0 - 14) + " H" + (x + 16) + " V" + (GY0 - 4) + " H" + (x + 7) + " V" + (GY0 - 9) + " H" + (x + 11);
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W + PAD.left + PAD.right}" height="${H + PAD.top + PAD.bottom}" viewBox="${-PAD.left} ${-PAD.top} ${W + PAD.left + PAD.right} ${H + PAD.top + PAD.bottom}">
 <defs>
  <filter id="stone" x="-5%" y="-5%" width="110%" height="110%">
   <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="4" seed="7" result="n"/>
   <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="2" seed="2" result="big"/>
   <feGaussianBlur in="SourceAlpha" stdDeviation="2.2" result="edge"/>
   <feComposite in="edge" in2="n" operator="arithmetic" k2="1" k3="0.55" result="b1"/>
   <feComposite in="b1" in2="big" operator="arithmetic" k2="1" k3="0.45" result="bump"/>
   <feDiffuseLighting in="bump" surfaceScale="4.5" lighting-color="${lightTint}" diffuseConstant="1.15" result="lit"><feDistantLight azimuth="235" elevation="52"/></feDiffuseLighting>
   <feComposite in="lit" in2="SourceAlpha" operator="in" result="litc"/>
   <feBlend in="SourceGraphic" in2="litc" mode="multiply"/>
  </filter>
  <filter id="gs" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2"/></filter>
  <filter id="grainD" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="3" seed="11"/><feColorMatrix type="matrix" values="0 0 0 0 0.04  0 0 0 0 0.03  0 0 0 0 0.03  0 0 0 -3.2 1.75"/></filter>
  <filter id="grainL" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="1.3" numOctaves="2" seed="23"/><feColorMatrix type="matrix" values="0 0 0 0 0.92  0 0 0 0 0.86  0 0 0 0 0.78  0 0 0 3.4 -2.05"/></filter>
  <filter id="blot" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="3" seed="31"/><feColorMatrix type="matrix" values="0 0 0 0 0.04  0 0 0 0 0.03  0 0 0 0 0.03  0 0 0 -2.4 1.15"/></filter>
  <linearGradient id="bvO" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${lightTint}" stop-opacity=".55"/><stop offset=".5" stop-color="${lightTint}" stop-opacity="0"/><stop offset=".5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".6"/></linearGradient>
  <linearGradient id="bvI" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".7"/><stop offset=".5" stop-color="#000" stop-opacity="0"/><stop offset=".5" stop-color="${lightTint}" stop-opacity="0"/><stop offset="1" stop-color="${lightTint}" stop-opacity=".4"/></linearGradient>
  <clipPath id="fc"><path d="${OUTER} ${INNER}" clip-rule="evenodd"/></clipPath>
 </defs>
 <path d="${OUTER}" fill="#000" opacity=".55" transform="translate(4 7)" filter="url(#gs)"/>
 <path d="${OUTER}" fill="#000" opacity=".5" transform="translate(3 16)" filter="url(#gs)"/>
 <path d="${OUTER}" fill="${side}" transform="translate(0 9)"/>
 <path d="M0 ${H - 16} L16 ${H} H${W - 16} L${W} ${H - 16}" transform="translate(0 9)" fill="none" stroke="${sideLine}" stroke-opacity=".7" stroke-width="1"/>
 <path d="${OUTER} ${INNER}" fill-rule="evenodd" fill="${stone}" filter="url(#stone)"/>
 <g clip-path="url(#fc)">
  <rect width="${W}" height="${H}" filter="url(#blot)" opacity=".8"/>
  <rect width="${W}" height="${H}" filter="url(#grainD)" opacity=".75"/>
  <rect width="${W}" height="${H}" filter="url(#grainL)" opacity=".35"/>
  <path d="M14 120 l5 9 -3 7 6 12 M246 210 l-6 6 2 9 -5 8 M60 343 l8 -5 7 2 M200 6 l4 7 -2 5" fill="none" stroke="${dark}" stroke-width="1.2" opacity=".8"/>
  <path d="M0 70 l7 -2 2 6 -9 3 Z M260 300 l-6 2 -1 -7 7 -2 Z M110 0 l6 4 6 -4 Z" fill="${dark}" opacity=".85"/>
  <path d="M16 0 L30 0 L24 5 L19 3 Z M${W} 40 L${W} 56 L${W - 6} 50 Z M0 ${H - 60} L7 ${H - 54} L0 ${H - 46} Z M${W - 40} ${H} L${W - 30} ${H - 6} L${W - 22} ${H} Z" fill="${dark}"/>
 </g>
 <path d="${ch(1, 1, W - 1, H - 1, 16)}" fill="none" stroke="url(#bvO)" stroke-width="2"/>
 <path d="${ch(21, 35, W - 21, H - 21, 8)}" fill="none" stroke="url(#bvI)" stroke-width="2"/>
 <path d="${INNER}" fill="none" stroke="#000" stroke-opacity=".55" stroke-width="2"/>
 <g clip-path="url(#fc)">
  <path d="${G}" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="7" stroke-linejoin="miter" transform="translate(0 -1.2)"/>
  <path d="${G}" fill="none" stroke="${dark}" stroke-width="5.2" stroke-linejoin="miter"/>
 </g>
</svg>`;

mkdirSync(path.dirname(OUT), { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await (await browser.newContext({ viewport: { width: W + PAD.left + PAD.right, height: H + PAD.top + PAD.bottom }, deviceScaleFactor: SCALE })).newPage();
  await page.setContent("<body style='margin:0;background:transparent'>" + svg + "</body>");
  await page.waitForTimeout(300);
  await page.screenshot({ path: OUT, type: "png", omitBackground: true });
} finally {
  await browser.close();
}
console.log("구웠습니다: " + path.relative(ROOT, OUT) + " (" + (W + PAD.left + PAD.right) * SCALE + " × " + (H + PAD.top + PAD.bottom) * SCALE + "픽셀. 석판 " + stone + ", 옆면 " + side + ")");
