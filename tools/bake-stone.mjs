// ─────────────────────────────────────────────
// 퍼크 카드의 석판 틀을 한 번 구워 그림 파일로 만듭니다 (게임 코드가 아닙니다)
//
//   node tools/bake-stone.mjs      → public/ui/stone_frame.png(퍼크 카드의 틀)
//   node tools/bake-stone.mjs ui   → 시계의 석판 틀 둘(public/ui/stone_clock.webp, stone_clock_neon.webp)과 창의 석판(stone_panel.webp).
//                                    디렉터, 2026-12-10(남은 일 7번): 같은 질감(같은 SVG 필터와 붓 자국)을 시계와 창에도 씁니다. 맨 아래의 "석판 UI"
//
// 석판의 질감(노이즈, 왼쪽 위에서 오는 빛의 엠보스, 넓은 얼룩, 금, 모서리의 깨진 자국)은 SVG 필터로 만드는데,
// 그 필터를 게임에서 매번 돌리면 느립니다. 그래서 기준 시안(docs/style/perk_final_mock.html)과 같은 필터로 여기서 한 번만 그려
// 투명한 PNG로 저장하고, 게임은 그 그림을 카드의 틀로 씁니다(9-슬라이스. src/ui/perkcard.css).
// 그림에 들어 있는 것: 아래의 흐린 그림자, 석판의 두께(옆면과 그 위쪽 모서리의 가는 밝은 선), 질감 입힌 석판, 가장자리의 밝고 어두운 빗면,
//   안쪽 턱의 그림자, 홈(네온이 들어갈 어두운 길). 네온과 카드의 내용은 들어 있지 않습니다(등급마다 달라서 게임이 그립니다).
// 석판의 색은 CONFIG.ui.perkCard.stone에 있습니다(디렉터, 2026-11-23: 무채색 회색. 그전에는 로비 토큰에서 계산한 갈색 돌). 색이나 치수를 바꾸면 다시 굽습니다.
// 치수(카드 260 × 372, 석판의 두께, 여백)는 src/ui/perkcard.js의 FRAME과 같은 값입니다(같이 고칩니다)
//
// 붓 자국(디렉터, 2026-11-30. CONFIG.ui.perkCard.stone.brush): SVG로 그린 그림의 "석판 면"(불투명하고 밝은 화소)에만
//   1) 고운 알갱이를 녹이고(그 면 안에서만 흐림) 2) 한 방향으로 길게 늘인 노이즈 세 겹으로 붓 자국을 넣고(밝기에 곱함)
//   3) 아주 큰 얼룩으로 차가운 회색 ↔ 따뜻한 회색을 살짝 오가게 합니다. 가장자리의 밝은 선, 금, 깨진 자국, 홈, 그림자, 옆면의 화소는 그대로입니다.
//   (디렉터가 후보 넷을 만들어 견줘 보고 "강하게"를 골랐습니다. 그 방법을 그대로 옮긴 것이고 노이즈의 자리는 시드로 정해져 구울 때마다 같습니다)
//   node tools/bake-stone.mjs plain <파일>  붓 자국 없이(그전의 모습) 그 파일로 굽습니다(견줄 때)
// ─────────────────────────────────────────────
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { CONFIG } from "../src/config.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PLAIN = process.argv[2] === "plain";   // 붓 자국 없이 굽기(견줄 때)
const UI = process.argv[2] === "ui";         // 시계의 틀과 창의 석판을 굽기(카드의 틀은 건드리지 않습니다)
const OUT = PLAIN && process.argv[3] ? path.resolve(process.argv[3]) : path.join(ROOT, "public", "ui", "stone_frame.png");
// PNG를 화소로 풀고 다시 묶는 도구: playwright-core 안에 들어 있는 것(pngjs)을 빌려 씁니다(따로 설치하지 않으려고. playwright-core의 판이 바뀌어 못 찾으면 여기서 알립니다)
let PNG = null;
try {
  PNG = createRequire(import.meta.url)("playwright-core/lib/utilsBundle").PNG;
} catch (error) {
  PNG = null;
}
const W = 260, H = 372;                             // 카드의 크기(시안과 같음)
const PAD = { left: 12, right: 12, top: 6, bottom: 30 };   // 그림자와 두께가 삐져나오는 여백
const SCALE = 2;                                    // 두 배로 구워 큰 화면에서도 또렷하게

const colors = CONFIG.ui.perkCard.stone;
const stone = colors.face;          // 석판의 면
const side = colors.side;           // 두께의 옆면: 석판보다 어두운 톤
const sideLine = colors.sideLine;   // 옆면 위쪽 모서리의 가는 밝은 선
const lightTint = colors.light;     // 엠보스의 빛 색
const dark = colors.dark;           // 금과 깨진 자국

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

// ── 붓 자국 ──
// 시드 난수(mulberry32): 구울 때마다 같은 자리에 같은 붓 자국이 나오게
function makeRandom(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 가우시안 흐림(가로 sx, 세로 sy 픽셀. 0이면 그 방향은 그대로). field: Float32Array(w × h). 가장자리는 끝 값을 늘여 씁니다
function blur(field, w, h, sx, sy) {
  const pass = function (src, sigma, horizontal) {
    if (!(sigma > 0)) return src;
    const radius = Math.ceil(sigma * 3);
    const kernel = new Float32Array(radius * 2 + 1);
    let sum = 0;
    for (let i = -radius; i <= radius; i++) { kernel[i + radius] = Math.exp(-i * i / (2 * sigma * sigma)); sum += kernel[i + radius]; }
    for (let i = 0; i < kernel.length; i++) kernel[i] /= sum;
    const out = new Float32Array(src.length);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let v = 0;
        for (let k = -radius; k <= radius; k++) {
          const xx = horizontal ? Math.max(0, Math.min(w - 1, x + k)) : x;
          const yy = horizontal ? y : Math.max(0, Math.min(h - 1, y + k));
          v += src[yy * w + xx] * kernel[k + radius];
        }
        out[y * w + x] = v;
      }
    }
    return out;
  };
  return pass(pass(field, sx, true), sy, false);
}

// 평균 0, 표준편차 target으로 맞춥니다
function normalize(field, target) {
  let mean = 0;
  for (let i = 0; i < field.length; i++) mean += field[i];
  mean /= field.length;
  let variance = 0;
  for (let i = 0; i < field.length; i++) variance += (field[i] - mean) * (field[i] - mean);
  const k = target / Math.sqrt(variance / field.length || 1);
  for (let i = 0; i < field.length; i++) field[i] = (field[i] - mean) * k;
  return field;
}

// 한 방향으로 길게 늘인 노이즈 한 겹(w × h). 가로로 긴 노이즈를 넉넉한 판에 만든 뒤 방향만큼 돌려서 읽습니다
function strokeLayer(w, h, stroke, random, spread) {
  const size = Math.ceil(Math.hypot(w, h)) + 8;
  let field = new Float32Array(size * size);
  for (let i = 0; i < field.length; i++) field[i] = random() * 2 - 1;
  field = normalize(blur(field, size, size, stroke.long, stroke.thick), spread);
  // angle: 음수 = 오른쪽으로 갈수록 내려감(그림의 세로는 아래가 +라서 부호를 뒤집습니다)
  const theta = -stroke.angle * Math.PI / 180;
  const cos = Math.cos(theta), sin = Math.sin(theta);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x - w / 2, dy = y - h / 2;
      const u = Math.max(0, Math.min(size - 1.001, cos * dx + sin * dy + size / 2));
      const v = Math.max(0, Math.min(size - 1.001, -sin * dx + cos * dy + size / 2));
      const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0;
      const a = field[y0 * size + x0], b = field[y0 * size + x0 + 1], c = field[(y0 + 1) * size + x0], d = field[(y0 + 1) * size + x0 + 1];
      out[y * w + x] = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
    }
  }
  return out;
}

// 구운 그림(PNG의 바이트)의 석판 면에 붓 자국을 넣어 새 바이트를 돌려줍니다. 석판 면이 아닌 화소는 한 바이트도 바꾸지 않습니다
function brushStone(buffer, brush) {
  const png = PNG.sync.read(buffer);
  const w = png.width, h = png.height, data = png.data, count = w * h;
  const random = makeRandom(brush.seed);
  // 석판 면: 불투명하고 가장 밝은 채널이 faceMin 이상
  const mask = new Float32Array(count);
  let face = 0;
  for (let i = 0; i < count; i++) {
    if (data[i * 4 + 3] === 255 && Math.max(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]) >= brush.faceMin) { mask[i] = 1; face += 1; }
  }
  // 1) 알갱이 녹이기: 면 안의 화소끼리만 섞습니다(면 밖의 어두운 홈이나 금이 번져 들어오지 않게: 가린 값을 흐린 것 ÷ 가림막을 흐린 것)
  const weight = blur(mask, w, h, brush.melt, brush.melt);
  const channels = [0, 1, 2].map(function (c) {
    const src = new Float32Array(count);
    for (let i = 0; i < count; i++) src[i] = data[i * 4 + c] * mask[i];
    const soft = blur(src, w, h, brush.melt, brush.melt);
    for (let i = 0; i < count; i++) soft[i] = mask[i] ? soft[i] / Math.max(1e-6, weight[i]) : data[i * 4 + c];
    return soft;
  });
  // 2) 붓 자국: 세 겹을 무게대로 더하고 -1 ~ 1로 자른 뒤 단계로 끊고 조금 흐립니다
  let strokes = new Float32Array(count);
  for (const stroke of brush.strokes) {
    const layer = strokeLayer(w, h, stroke, random, brush.spread);
    for (let i = 0; i < count; i++) strokes[i] += layer[i] * stroke.weight;
  }
  const steps = Math.max(2, brush.levels) - 1;
  for (let i = 0; i < count; i++) {
    const v = Math.max(-1, Math.min(1, strokes[i]));
    strokes[i] = Math.round((v + 1) / 2 * steps) / steps * 2 - 1;
  }
  strokes = blur(strokes, w, h, brush.soften, brush.soften);
  // 석판 면에서의 평균을 0으로 맞춥니다: 붓 자국이 면 전체의 밝기를 올리거나 내리지 않게(시드에 따라 밝은 자국이나 어두운 자국이 면에 더 많이 걸립니다)
  let strokeMean = 0;
  for (let i = 0; i < count; i++) strokeMean += strokes[i] * mask[i];
  strokeMean /= Math.max(1, face);
  for (let i = 0; i < count; i++) strokes[i] -= strokeMean;
  // 3) 아주 큰 얼룩: 차가운 회색 ↔ 따뜻한 회색
  let tint = new Float32Array(count);
  for (let i = 0; i < count; i++) tint[i] = random() * 2 - 1;
  tint = normalize(blur(tint, w, h, brush.tintBlur, brush.tintBlur), brush.tintSpread);
  const warm = brush.strength * brush.tint;
  for (let i = 0; i < count; i++) {
    if (!mask[i]) continue;
    const gain = 1 + brush.strength * strokes[i];
    const t = Math.max(-1, Math.min(1, tint[i])) * warm;
    data[i * 4] = Math.max(0, Math.min(255, Math.round(channels[0][i] * gain * (1 + t))));
    data[i * 4 + 1] = Math.max(0, Math.min(255, Math.round(channels[1][i] * gain)));
    data[i * 4 + 2] = Math.max(0, Math.min(255, Math.round(channels[2][i] * gain * (1 - t))));
  }
  return { buffer: PNG.sync.write(png), face: face, total: count };
}

// ── 석판 UI(시계의 틀, 창의 석판. 2026-12-10) ──
// 카드와 같은 필터(고운 노이즈 + 큰 얼룩을 높이로 삼아 왼쪽 위에서 빛을 비춘 엠보스)를 쓰고, 구운 뒤 같은 붓 자국을 넣습니다.
// 카드와 다른 점: 두께(옆면)·바닥의 그림자·금이 없고 색이 어둡습니다. 알갱이 덧칠(grain)은 붓 자국이 어차피 녹이므로 넣지 않습니다
function stoneDefs(light) {
  return `<filter id="stone" x="-5%" y="-5%" width="110%" height="110%">
   <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="4" seed="7" result="n"/>
   <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="2" seed="2" result="big"/>
   <feGaussianBlur in="SourceAlpha" stdDeviation="2.2" result="edge"/>
   <feComposite in="edge" in2="n" operator="arithmetic" k2="1" k3="0.55" result="b1"/>
   <feComposite in="b1" in2="big" operator="arithmetic" k2="1" k3="0.45" result="bump"/>
   <feDiffuseLighting in="bump" surfaceScale="4.5" lighting-color="${light}" diffuseConstant="1.15" result="lit"><feDistantLight azimuth="235" elevation="52"/></feDiffuseLighting>
   <feComposite in="lit" in2="SourceAlpha" operator="in" result="litc"/>
   <feBlend in="SourceGraphic" in2="litc" mode="multiply"/>
  </filter>
  <filter id="stoneFlat" x="0" y="0" width="100%" height="100%">
   <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="4" seed="17" result="n"/>
   <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="5" result="big"/>
   <feComposite in="n" in2="big" operator="arithmetic" k2="0.5" k3="0.5" result="bump"/>
   <feDiffuseLighting in="bump" surfaceScale="3" lighting-color="${light}" diffuseConstant="1.15" result="lit"><feDistantLight azimuth="235" elevation="52"/></feDiffuseLighting>
   <feComposite in="lit" in2="SourceAlpha" operator="in" result="litc"/>
   <feBlend in="SourceGraphic" in2="litc" mode="multiply"/>
  </filter>
  <filter id="blot" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="3" seed="31"/><feColorMatrix type="matrix" values="0 0 0 0 0.04  0 0 0 0 0.03  0 0 0 0 0.03  0 0 0 -2.4 1.15"/></filter>
  <linearGradient id="bvO" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${light}" stop-opacity=".5"/><stop offset=".5" stop-color="${light}" stop-opacity="0"/><stop offset=".5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".7"/></linearGradient>
  <linearGradient id="bvI" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".75"/><stop offset=".5" stop-color="#000" stop-opacity="0"/><stop offset=".5" stop-color="${light}" stop-opacity="0"/><stop offset="1" stop-color="${light}" stop-opacity=".3"/></linearGradient>`;
}

// 시계의 석판 틀: 고리 모양의 석판(가운데는 비어 있습니다: 판과 눈금, 숫자, 남은 시간 고리는 게임이 그립니다). 홈이 있으면 그 안에 네온이 들어갑니다.
// 그림의 한 변은 150칸(카드의 칸과 같은 크기쯤)이고 시계의 좌표(지름 100)에 1.5를 곱해 옮깁니다
const CLOCK_SIZE = 150;
function clockSvg(look, face) {
  const S = CLOCK_SIZE, k = S / 100, c = S / 2;
  const ro = look.bezel.outer * k - 0.75, ri = look.bezel.inner * k;
  const circle = function (r) { return "M" + (c - r) + " " + c + " a" + r + " " + r + " 0 1 0 " + (2 * r) + " 0 a" + r + " " + r + " 0 1 0 " + (-2 * r) + " 0 Z"; };
  const ring = circle(ro) + " " + circle(ri);
  let groove = "";
  if (look.groove) {
    const gr = look.groove.r * k, gw = look.groove.w * k;
    groove = `<circle cx="${c}" cy="${c}" r="${gr}" fill="none" stroke="#000" stroke-opacity=".35" stroke-width="${gw + 1.8}" transform="translate(0 -1)"/>
  <circle cx="${c}" cy="${c}" r="${gr}" fill="none" stroke="${dark}" stroke-width="${gw}"/>`;
  }
  // 깨진 자국 둘(틀의 바깥 가장자리. 작게)
  const chip = function (deg, size) {
    const a = deg * Math.PI / 180, x = c + Math.cos(a) * ro, y = c + Math.sin(a) * ro;
    const b = a + size / ro, x2 = c + Math.cos(b) * ro, y2 = c + Math.sin(b) * ro;
    const m = a + size / ro / 2, x3 = c + Math.cos(m) * (ro - size * 0.5), y3 = c + Math.sin(m) * (ro - size * 0.5);
    return "M" + x.toFixed(2) + " " + y.toFixed(2) + " L" + x3.toFixed(2) + " " + y3.toFixed(2) + " L" + x2.toFixed(2) + " " + y2.toFixed(2) + " Z";
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">
 <defs>${stoneDefs(lightTint)}<clipPath id="rc"><path d="${ring}" clip-rule="evenodd"/></clipPath></defs>
 <path d="${ring}" fill-rule="evenodd" fill="${face}" filter="url(#stone)"/>
 <g clip-path="url(#rc)">
  <rect width="${S}" height="${S}" filter="url(#blot)" opacity=".7"/>
  <path d="${chip(-152, 5)} ${chip(38, 4)} ${chip(118, 3.4)}" fill="${dark}" opacity=".9"/>
  ${groove}
 </g>
 <circle cx="${c}" cy="${c}" r="${ro - 0.8}" fill="none" stroke="url(#bvO)" stroke-width="1.6"/>
 <circle cx="${c}" cy="${c}" r="${ri + 0.8}" fill="none" stroke="url(#bvI)" stroke-width="1.6"/>
 <circle cx="${c}" cy="${c}" r="${ri}" fill="none" stroke="#000" stroke-opacity=".55" stroke-width="1.4"/>
</svg>`;
}

// 창의 석판: 테두리의 띠(도드라진 석판) + 안쪽의 한 단 들어간 어두운 면. 완전 직각이고 불투명합니다(그림자와 두께 없음).
// 게임은 9-슬라이스로 씁니다: 귀퉁이의 깨진 자국은 잘리는 폭(slice) 안에만 둡니다(변과 가운데는 늘어나므로 금을 넣지 않습니다)
function panelSvg(p) {
  const PW = p.size[0], PH = p.size[1], B = p.bandWidth;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${PW}" height="${PH}" viewBox="0 0 ${PW} ${PH}">
 <defs>${stoneDefs(lightTint)}</defs>
 <rect width="${PW}" height="${PH}" fill="${p.band}" filter="url(#stone)"/>
 <rect x="${B}" y="${B}" width="${PW - B * 2}" height="${PH - B * 2}" fill="${p.field}" filter="url(#stoneFlat)"/>
 <rect width="${PW}" height="${PH}" filter="url(#blot)" opacity=".55"/>
 <path d="M0 9 L5 5 L0 0 Z M${PW} ${PH - 11} L${PW - 6} ${PH - 5} L${PW} ${PH} Z M${PW - 12} 0 L${PW - 7} 4 L${PW - 2} 0 Z M3 ${PH} L8 ${PH - 4} L14 ${PH} Z" fill="${dark}" opacity=".9"/>
 <rect x="1" y="1" width="${PW - 2}" height="${PH - 2}" fill="none" stroke="url(#bvO)" stroke-width="2"/>
 <rect x="${B + 1}" y="${B + 1}" width="${PW - B * 2 - 2}" height="${PH - B * 2 - 2}" fill="none" stroke="url(#bvI)" stroke-width="2"/>
 <rect x="${B}" y="${B}" width="${PW - B * 2}" height="${PH - B * 2}" fill="none" stroke="#000" stroke-opacity=".6" stroke-width="1.6"/>
</svg>`;
}

// SVG를 두 배로 그려 PNG의 바이트로(배경은 투명)
async function render(browser, markup, width, height) {
  const page = await (await browser.newContext({ viewport: { width: width, height: height }, deviceScaleFactor: SCALE })).newPage();
  await page.setContent("<body style='margin:0;background:transparent'>" + markup + "</body>");
  await page.waitForTimeout(300);
  const shot = await page.screenshot({ type: "png", omitBackground: true });
  await page.close();
  return shot;
}

// PNG의 바이트를 WebP로(크롬의 캔버스가 다시 묶습니다. 투명도는 그대로)
async function toWebp(browser, buffer, quality) {
  const page = await (await browser.newContext()).newPage();
  const data = await page.evaluate(async function (arg) {
    const image = new Image();
    image.src = "data:image/png;base64," + arg.base64;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
    canvas.getContext("2d").drawImage(image, 0, 0);
    return canvas.toDataURL("image/webp", arg.quality).split(",")[1];
  }, { base64: buffer.toString("base64"), quality: quality });
  await page.close();
  return Buffer.from(data, "base64");
}

const brush = colors.brush;
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  if (UI) {
    if (!PNG) throw new Error("PNG를 푸는 도구(playwright-core 안의 pngjs)를 찾지 못했습니다. playwright-core의 판을 확인하세요.");
    const ui = CONFIG.ui.stoneUi;
    const outDir = path.join(ROOT, "public");
    const write = async function (file, shot, tuned, note) {
      const result = brushStone(shot, tuned);
      const webp = await toWebp(browser, result.buffer, ui.quality);
      const out = path.join(outDir, file);
      mkdirSync(path.dirname(out), { recursive: true });
      writeFileSync(out, webp);
      console.log("구웠습니다: " + path.relative(ROOT, out) + " (" + note + " · " + (webp.length / 1024).toFixed(0) + "KB · 붓 자국을 넣은 화소 " + Math.round(result.face / result.total * 100) + "%)");
    };
    // 시계의 틀: 모양마다 한 장. 붓 자국은 카드와 같은 값(같은 크기로 굽습니다)이고, 면이 어두워서 "석판 면"의 기준만 낮춥니다
    const looks = CONFIG.hud.clock.looks;
    for (const id of Object.keys(looks)) {
      if (!looks[id].image) continue;
      const shot = await render(browser, clockSvg(looks[id], ui.clock.face), CLOCK_SIZE, CLOCK_SIZE);
      await write(looks[id].image, shot, Object.assign({}, brush, { faceMin: 30 }), "시계 모양 \"" + looks[id].name + "\" " + CLOCK_SIZE * SCALE + " × " + CLOCK_SIZE * SCALE + "픽셀");
    }
    // 창의 석판: 붓 자국의 굵기와 길이를 줄여서(창은 구운 것보다 크게 늘어납니다)
    const p = ui.panel;
    const scaled = Object.assign({}, brush, {
      faceMin: p.faceMin, strength: p.strength, soften: brush.soften * p.strokeScale,
      strokes: brush.strokes.map(function (s) { return Object.assign({}, s, { thick: s.thick * p.strokeScale, long: s.long * p.strokeScale }); }),
    });
    const shot = await render(browser, panelSvg(p), p.size[0], p.size[1]);
    await write(p.image, shot, scaled, "창의 석판 " + p.size[0] * SCALE + " × " + p.size[1] * SCALE + "픽셀");
  } else {
    mkdirSync(path.dirname(OUT), { recursive: true });
    const shot = await render(browser, svg, W + PAD.left + PAD.right, H + PAD.top + PAD.bottom);
    if (PLAIN || !brush) {
      writeFileSync(OUT, shot);
      console.log("붓 자국 없이 구웠습니다.");
    } else if (!PNG) {
      writeFileSync(OUT, shot);
      console.warn("PNG를 푸는 도구(playwright-core 안의 pngjs)를 찾지 못해 붓 자국 없이 구웠습니다. playwright-core의 판을 확인하세요.");
    } else {
      const result = brushStone(shot, brush);
      writeFileSync(OUT, result.buffer);
      console.log("붓 자국: 세기 ±" + Math.round(brush.strength * 100) + "% · 석판 면 " + result.face + "화소(그림의 " + Math.round(result.face / result.total * 100) + "%)에만 넣었습니다.");
    }
    console.log("구웠습니다: " + path.relative(ROOT, OUT) + " (" + (W + PAD.left + PAD.right) * SCALE + " × " + (H + PAD.top + PAD.bottom) * SCALE + "픽셀. 석판 " + stone + ", 옆면 " + side + ")");
  }
} finally {
  await browser.close();
}
