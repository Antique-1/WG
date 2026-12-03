// ─────────────────────────────────────────────
// 정비소 색: 견준 후보의 기록과 색의 계산, 등급색과의 거리의 표(게임 코드가 아닙니다. 2026-12-04)
//
//   node tools/workshop-colors.mjs   → docs/style/workshop_color_candidates.md, 터미널에 config.js에 넣을 값
//
// 정비소는 로비와 팔레트를 나눴습니다(env.biomes.workshop). 그전의 색(로비와 같이 쓰던 갈색 계열. 아래 OLD)을 디렉터가 "너무 똥색 같다"고 해서
// 연한 노랑 후보 셋(A · B · C)과 견줬고, **디렉터가 C(상아)를 골랐습니다(2026-12-04).** 설정에는 고른 값만 있고(env.biomes.workshop),
// 고르지 않은 것(그전의 갈색, A, B)은 이 도구 안에 기록으로 남아 있습니다(tools/body-colors.mjs와 같은 방식).
// 만드는 방법은 다른 바이옴과 같습니다: 토큰마다 색상(H)과 채도(S)를 정하고, 목표 휘도가 되게 명도(L)를 풉니다.
//   목표 휘도 = 그전의 색(OLD)의 토큰마다의 휘도(쉬는 공간이라 탑보다 조금 밝은 그 값 그대로: 바닥 0.062, 벽 0.030, 조명색 0.42 …)
// **정비소의 색을 고칠 때는 이 파일의 CANDIDATES에서 고른 줄(PICKED)의 색상·채도를 고치고, 도구가 찍는 값을 config.js의 env.biomes.workshop에 옮깁니다**
//   (도구가 설정의 값과 같은지 봅니다)
// 표: 후보마다 조명색·바닥·빛 받은 바닥·상점 창의 판(UI 토큰 panel)과 등급색(전설 노랑, 보상의 금색) 사이의 색상 차이(도), 휘도 대비, 색 차이(CIELAB ΔE76).
//   정비소는 퍼크를 파는 곳이라 등급색이 묻히면 안 됩니다(전설 45도, 금 41도가 노랑과 가깝습니다)
// ─────────────────────────────────────────────
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { CONFIG } from "../src/config.js";
import { uiTokens } from "../src/ui/tokens.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TOKENS = ["void", "shadowColor", "wall", "floor", "trim", "litColor", "lightColor", "flameCore"];

// 그전의 색(2026-12-04까지 로비와 정비소가 같이 쓰던 로비 팔레트 "따뜻한 쉼터". 갈색 계열). 후보의 목표 휘도가 이 값의 휘도입니다
const OLD = { void: 0x181012, floor: 0x5a4135, wall: 0x3f2c28, trim: 0x9a7b67, shadowColor: 0x351e22, litColor: 0xa68047, lightColor: 0xd3a47b, flameCore: 0xf1e2c8 };
const PICKED = "C";   // 디렉터가 고른 후보(2026-12-04)

// 후보: 토큰마다 [색상(도), 채도(%)]. 그늘에서 빛 받은 곳까지 색상이 28도 움직입니다(황록 바이옴과 비슷한 폭. 더 넓히면 그늘이 주황으로 돌아가 다시 갈색으로 보입니다)
const CANDIDATES = [
  { id: "A", name: "연한 노랑 A · 노랑(52도. 중간 채도)",
    hs: { void: [30, 18], shadowColor: [30, 22], wall: [42, 20], floor: [48, 24], trim: [50, 20], litColor: [58, 38], lightColor: [52, 45], flameCore: [56, 60] } },
  { id: "B", name: "연한 노랑 B · 레몬(64도. 중간 채도. 초록 쪽으로)",
    hs: { void: [42, 18], shadowColor: [42, 22], wall: [54, 20], floor: [60, 24], trim: [62, 20], litColor: [70, 38], lightColor: [64, 55], flameCore: [68, 60] } },
  { id: "C", name: "연한 노랑 C · 상아(48도. 낮은 채도)",
    hs: { void: [30, 10], shadowColor: [30, 10], wall: [40, 9], floor: [46, 10], trim: [48, 9], litColor: [54, 18], lightColor: [50, 30], flameCore: [52, 40] } },
];

// ── 색 계산 ──
const hexOf = function (rgb) { return "#" + rgb.map(function (v) { return ("0" + Math.round(v * 255).toString(16)).slice(-2); }).join(""); };
const rgbOf = function (hex) { return [(hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255]; };
const lin = function (c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const lum = function (rgb) { return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]); };
function hslToRgb(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s, hp = ((h % 360) + 360) % 360 / 60, x = c * (1 - Math.abs(hp % 2 - 1));
  const [r, g, b] = hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x];
  const m = l - c / 2;
  return [r + m, g + m, b + m];
}
function rgbToHsl(rgb) {
  const max = Math.max(rgb[0], rgb[1], rgb[2]), min = Math.min(rgb[0], rgb[1], rgb[2]), l = (max + min) / 2, d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === rgb[0] ? ((rgb[1] - rgb[2]) / d + 6) % 6 : max === rgb[1] ? (rgb[2] - rgb[0]) / d + 2 : (rgb[0] - rgb[1]) / d + 4;
  return [h * 60, s, l];
}
// 색상 h, 채도 s에서 휘도가 target이 되는 명도를 찾습니다(명도가 오르면 휘도도 오르므로 반씩 좁혀 갑니다). 8비트로 반올림한 색을 돌려줍니다
function solve(h, s, target) {
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (lum(hslToRgb(h, s, mid)) < target) lo = mid; else hi = mid;
  }
  return hslToRgb(h, s, (lo + hi) / 2).map(function (v) { return Math.round(v * 255) / 255; });
}
function lab(rgb) {
  const x = (0.4124 * lin(rgb[0]) + 0.3576 * lin(rgb[1]) + 0.1805 * lin(rgb[2])) / 0.95047;
  const y = 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
  const z = (0.0193 * lin(rgb[0]) + 0.1192 * lin(rgb[1]) + 0.9505 * lin(rgb[2])) / 1.08883;
  const f = function (t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; };
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
const deltaE = function (a, b) { const p = lab(a), q = lab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
const hueGap = function (a, b) { const d = Math.abs(rgbToHsl(a)[0] - rgbToHsl(b)[0]) % 360; return d > 180 ? 360 - d : d; };
const contrast = function (a, b) { const p = lum(a), q = lum(b); return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05); };
const r1 = function (v) { return Math.round(v * 10) / 10; };
const r2 = function (v) { return Math.round(v * 100) / 100; };
const r3 = function (v) { return Math.round(v * 1000) / 1000; };

// ── "그전(갈색)" = 그전의 로비 팔레트. 그 휘도가 후보의 목표입니다 ──
const now = OLD;
const targets = {};
for (const key of TOKENS) targets[key] = lum(rgbOf(now[key]));

const built = [{ id: "now", name: "그전(갈색. 그전의 로비 팔레트)", colors: {} }];
for (const key of TOKENS) built[0].colors[key] = rgbOf(now[key]);
for (const cand of CANDIDATES) {
  const colors = {};
  for (const key of TOKENS) colors[key] = solve(cand.hs[key][0], cand.hs[key][1] / 100, targets[key]);
  built.push({ id: cand.id, name: cand.name, colors: colors, hs: cand.hs });
}

// ── config.js에 넣을 값과, 지금 설정과 같은지(고른 후보) ──
const picked = built.find(function (look) { return look.id === PICKED; });
console.log("고른 후보 " + PICKED + "의 색(config.js의 env.biomes.workshop에 넣을 값):");
console.log("  " + TOKENS.map(function (key) { return key + ": 0x" + hexOf(picked.colors[key]).slice(1); }).join(", ") + ", fogColor: 0x" + hexOf(picked.colors.shadowColor).slice(1));
let same = CONFIG.env.biomes.workshop.fogColor === parseInt(hexOf(picked.colors.shadowColor).slice(1), 16);
for (const key of TOKENS) if (CONFIG.env.biomes.workshop[key] !== parseInt(hexOf(picked.colors[key]).slice(1), 16)) same = false;
console.log(same ? "설정의 값과 같습니다" : "!! 설정(config.js)의 값과 다릅니다: 위의 값을 넣으세요");
const title = function (l) { return l.id === "now" ? "그전(갈색)" : l.id === PICKED ? l.id + " (고름)" : l.id; };

// ── 표 ──
const grades = [["전설 노랑", rgbOf(CONFIG.grades[2].color)], ["보상의 금색", rgbOf(CONFIG.colors.reward)]];
const others = [["레어 파랑", rgbOf(CONFIG.grades[1].color)], ["일반", rgbOf(CONFIG.grades[0].color)], ["신화 빨강", rgbOf(CONFIG.grades[3].color)]];
const lines = [];
const add = function (text) { lines.push(text); };
add("# 정비소 색: 견준 후보의 기록 (자동으로 만든 표)");
add("");
add("`node tools/workshop-colors.mjs`가 만든다. **직접 고치지 않는다.** **디렉터가 " + PICKED + "(상아)를 골랐다(2026-12-04).** 설정에는 고른 값만 있고(`env.biomes.workshop`) 나머지는 이 도구 안의 기록이다. 견준 화면은 `docs/style/compare/biome2_v1.png`, 고른 뒤의 화면은 `biome2_v2.png`.");
add("");
add("- 정비소는 로비와 팔레트를 나눴다(`env.biomes.workshop`). \"그전(갈색)\"은 2026-12-04까지 로비와 정비소가 같이 쓰던 로비 팔레트다(디렉터: \"너무 똥색 같다\")");
add("- 후보는 다른 바이옴과 같은 방법으로 만든다: 토큰마다 색상과 채도를 정하고 **그전 색의 그 토큰과 같은 휘도가 되게 명도를 푼다**(바닥 " + r3(targets.floor) + " · 벽 " + r3(targets.wall) + " · 빛 받은 바닥 " + r3(targets.litColor) + " · 조명색 " + r3(targets.lightColor) + ")");
add("- 색상 차이 = HSL 색상각의 차이(도). 휘도 대비 = (밝은 쪽 + 0.05) ÷ (어두운 쪽 + 0.05). 색 차이 = CIELAB ΔE76(25 미만 헷갈림 / 25 ~ 40 주의. `docs/style/color_conflicts.md`와 같은 기준)");
add("- 등급색: 전설 노랑 " + hexOf(grades[0][1]) + "(색상 " + r1(rgbToHsl(grades[0][1])[0]) + "도, 휘도 " + r3(lum(grades[0][1])) + ") / 보상의 금색 " + hexOf(grades[1][1]) + "(색상 " + r1(rgbToHsl(grades[1][1])[0]) + "도, 휘도 " + r3(lum(grades[1][1])) + ")");
add("");
add("## 후보의 색");
add("");
add("| 토큰 | " + built.map(title).join(" | ") + " |");
add("|---|" + built.map(function () { return "---|"; }).join(""));
for (const key of TOKENS) {
  add("| " + key + "(휘도 " + r3(targets[key]) + ") | " + built.map(function (l) {
    const hsl = rgbToHsl(l.colors[key]);
    return "`" + hexOf(l.colors[key]) + "` hsl(" + Math.round(hsl[0]) + ", " + Math.round(hsl[1] * 100) + "%, " + r1(hsl[2] * 100) + "%)";
  }).join(" | ") + " |");
}
add("");
for (const look of built.slice(1)) add("- **" + look.id + "**: " + look.name.replace(/^연한 노랑 . · /, ""));
add("");

// UI 토큰(상점 창의 판과 발광선)은 팔레트에서 계산합니다: 후보를 잠깐 바이옴으로 등록해 같은 함수로 읽습니다
const parseCss = function (css) {
  const m = /rgba?\(([^)]+)\)/.exec(css);
  if (m) { const p = m[1].split(",").map(Number); return [p[0] / 255, p[1] / 255, p[2] / 255]; }
  return rgbOf(parseInt(css.replace("#", ""), 16));
};
const surfacesOf = function (look) {
  const palette = Object.assign({}, CONFIG.env.biomes.workshop);
  for (const key of TOKENS) palette[key] = parseInt(hexOf(look.colors[key]).slice(1), 16);
  CONFIG.env.biomes.__candidate = palette;
  const ui = uiTokens("farm", "__candidate");
  delete CONFIG.env.biomes.__candidate;
  return [["조명색(불꽃, 등, 문의 빛)", look.colors.lightColor], ["바닥", look.colors.floor], ["빛 받은 바닥", look.colors.litColor],
    ["상점 창의 판(UI panel)", parseCss(ui.panel)], ["UI의 발광선(glow)", parseCss(ui.glow)]];
};

add("## 등급색과의 거리");
add("");
add("칸의 값: **색상 차이(도) · 휘도 대비 · ΔE76**. 등급색(전설 노랑, 보상의 금색)이 그 면 위에 놓이거나 그 옆에서 빛날 때 구분되는 정도다.");
add("");
for (const grade of grades) {
  add("### " + grade[0] + " " + hexOf(grade[1]));
  add("");
  add("| 면 | " + built.map(title).join(" | ") + " |");
  add("|---|" + built.map(function () { return "---|"; }).join(""));
  const per = built.map(surfacesOf);
  for (let i = 0; i < per[0].length; i++) {
    add("| " + per[0][i][0] + " | " + per.map(function (list) {
      const c = list[i][1];
      const d = deltaE(c, grade[1]);
      return hexOf(c) + " · " + r1(hueGap(c, grade[1])) + "도 · " + r2(contrast(c, grade[1])) + " · " + r1(d) + (d < 25 ? " ⚠" : d < 40 ? " △" : "");
    }).join(" | ") + " |");
  }
  add("");
}
add("## 다른 등급색과 조명색의 거리(참고)");
add("");
add("| 등급색 | " + built.map(title).join(" | ") + " |");
add("|---|" + built.map(function () { return "---|"; }).join(""));
for (const other of others) {
  add("| " + other[0] + " " + hexOf(other[1]) + " | " + built.map(function (l) {
    const c = l.colors.lightColor;
    return r1(hueGap(c, other[1])) + "도 · " + r2(contrast(c, other[1])) + " · " + r1(deltaE(c, other[1]));
  }).join(" | ") + " |");
}
add("");
add("⚠ = ΔE 25 미만(헷갈림), △ = 25 ~ 40(주의).");
add("");
writeFileSync(path.join(ROOT, "docs", "style", "workshop_color_candidates.md"), lines.join("\n"), "utf8");
console.log("\n저장: docs/style/workshop_color_candidates.md");
console.log(lines.slice(lines.indexOf("## 등급색과의 거리")).join("\n"));
