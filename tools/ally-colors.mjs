// ─────────────────────────────────────────────
// 플레이어 편 색 후보의 색 거리 표(게임 코드가 아닙니다. 2026-11-28. D-1단계)
//
//   node tools/ally-colors.mjs   → docs/style/ally_color_candidates.md
//
// 후보(CONFIG.colors.allyVariants)마다, 지금 게임이 쓰는 색 전부와의 거리를 CIELAB ΔE76으로 잽니다.
// HSL 색상각이 아니라 ΔE로 재는 이유: 초록 근처는 색상각이 움직여도 눈에는 덜 달라 보입니다(2026-11-26의 넷째 바이옴에서 겪은 것).
// 어림: ΔE 2 = 겨우 구분, 10 = 나란히 놓으면 다른 색, 25 이상 = 따로 봐도 다른 색, 50 이상 = 전혀 다른 색.
// 숫자의 원본은 src/config.js입니다. 후보나 다른 색을 고치면 다시 돌립니다(표를 직접 고치지 않습니다)
// ─────────────────────────────────────────────
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { CONFIG } from "../src/config.js";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outPath = path.join(root, "docs", "style", "ally_color_candidates.md");

// sRGB 색 값 → CIELAB(D65)
function lab(hex) {
  const c = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map(function (v) {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  const x = (c[0] * 0.4124 + c[1] * 0.3576 + c[2] * 0.1805) / 0.95047;
  const y = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
  const z = (c[0] * 0.0193 + c[1] * 0.1192 + c[2] * 0.9505) / 1.08883;
  const f = function (t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; };
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
function deltaE(a, b) {
  const p = lab(a);
  const q = lab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
function luminance(hex) {
  const c = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map(function (v) {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
}
const hex = function (v) { return "#" + v.toString(16).padStart(6, "0"); };

const biomes = CONFIG.env.biomes;
const BIOME_NAMES = { teal: "청록(1 ~ 10층)", green: "초록(11 ~ 20층)", boss: "보스 방", lobby: "시작 로비(하늘색)", workshop: "정비소(지금 = 갈색)" };   // 2026-12-04: 탑의 구간이 넷(5층 단위)에서 둘(10층 단위)로 줄었습니다. 펫은 로비 맵에서도 따라다닙니다
// 견줄 색을 묶음으로: [묶음 이름, [[이름, 색 값], …]]
const groups = [
  ["신호색과 정보색(뜻이 고정된 색. 헷갈리면 안 되는 것)", [
    ["금(보상)", CONFIG.colors.reward], ["보라(위험·침식·공격 예고)", CONFIG.colors.danger], ["밝은 보라(실제로 공격하는 순간)", CONFIG.colors.dangerHot],
    ["흰색(플레이어의 타격)", CONFIG.colors.impact], ["주황(엘리트 문)", CONFIG.colors.roomType.elite], ["자홍(보스 방)", CONFIG.colors.roomType.boss],
    ["빨강(신화 등급)", CONFIG.grades[3].color], ["빨강(적의 체력 막대)", CONFIG.colors.health], ["파랑(레어 등급)", CONFIG.grades[1].color], ["노랑(전설 등급)", CONFIG.grades[2].color],
  ]],
  ["바이옴의 조명색(불꽃, 바닥등, 외곽 띠의 드러난 무늬. 그 구간에서 마법의 선이 묻히는지)", Object.keys(BIOME_NAMES).map(function (k) { return [BIOME_NAMES[k], biomes[k].lightColor]; })],
  ["바이옴의 빛 받은 바닥(마법의 선이 놓이는 가장 밝은 바닥)", Object.keys(BIOME_NAMES).map(function (k) { return [BIOME_NAMES[k], biomes[k].litColor]; })],
  ["바이옴의 기본 바닥", Object.keys(BIOME_NAMES).map(function (k) { return [BIOME_NAMES[k], biomes[k].floor]; })],
  ["몸의 색", [
    ["근접 몹", CONFIG.enemy.types.melee.color], ["돌진 몹", CONFIG.enemy.types.lunger.color], ["사수", CONFIG.enemy.types.shooter.color], ["침식술사", CONFIG.enemy.types.eroder.color],
    ["엘리트", CONFIG.enemy.elite.color], ["용", CONFIG.enemy.types.boss.color], ["캐릭터의 몸(회백)", CONFIG.colors.player],
  ]],
];

const variants = Object.keys(CONFIG.colors.allyVariants).map(function (id) { return Object.assign({ id: id }, CONFIG.colors.allyVariants[id]); });
const lines = [];
const add = function (text) { lines.push(text === undefined ? "" : text); };

add("# 플레이어 편 색 후보 (D-1단계. 2026-11-28)");
add();
add("**이 파일은 `node tools/ally-colors.mjs`로 자동으로 만든다.** 숫자의 원본은 `src/config.js`(`colors.allyVariants`와 견주는 색들)다. 표를 직접 고치지 않는다.");
add();
add("- 플레이어 편 색: 플레이어 쪽의 마법이 쓰는 색 하나. 마법 칼날, 연쇄 번개, 균열, 질주 베기의 궤적, D-2의 펫");
add("- 거리는 CIELAB ΔE76이다. 어림: 10 = 나란히 놓으면 다른 색 / 25 이상 = 따로 봐도 다른 색 / 50 이상 = 전혀 다른 색");
add("- 비교 화면: `docs/style/compare/ally_sheet_v1.png`(후보 × 바이옴), `ally_set6_v1.png`(마법 칼날 세트 6개). 다시 찍기: `node tools/capture-ally.mjs v1`");
add("- 게임 중에 바꿔 보기: 개발자 모드(` 키)의 \"플레이어 편 색\" 버튼");
add();
add("## 후보");
add();
add("| 후보 | 색 | 심지 | 휘도 | 신호색·정보색과의 최소 거리 | 조명색과의 최소 거리 | 몸의 색과의 최소 거리 |");
add("|---|---|---|---|---|---|---|");
const minOf = function (color, list) {
  let best = null;
  for (const item of list) {
    const d = deltaE(color, item[1]);
    if (!best || d < best.d) best = { d: d, name: item[0] };
  }
  return best.d.toFixed(0) + " (" + best.name + ")";
};
for (const v of variants) {
  add("| " + v.name + (v.id === CONFIG.colors.allyVariant ? " **(고른 색. 디렉터, 2026-11-28)**" : "") + " | `" + hex(v.color) + "` | `" + hex(v.core) + "` | " + luminance(v.color).toFixed(2) +
    " | " + minOf(v.color, groups[0][1]) + " | " + minOf(v.color, groups[1][1]) + " | " + minOf(v.color, groups[4][1]) + " |");
}
add();
add("흰색(플레이어의 타격)과의 거리는 신호색 칸의 최소에 들어 있다. 흰색은 같은 편의 색이라(둘 다 \"플레이어가 한 것\") 가까워도 뜻이 뒤집히지는 않는다.");
add();
for (const group of groups) {
  add("## " + group[0]);
  add();
  add("| 견주는 색 | 값 | " + variants.map(function (v) { return v.name + " `" + hex(v.color) + "`"; }).join(" | ") + " |");
  add("|---|---|" + variants.map(function () { return "---"; }).join("|") + "|");
  for (const item of group[1]) {
    add("| " + item[0] + " | `" + hex(item[1]) + "` | " + variants.map(function (v) {
      const d = deltaE(v.color, item[1]);
      return d < 25 ? "**" + d.toFixed(0) + "**" : d.toFixed(0);   // 25보다 가까우면 굵게
    }).join(" | ") + " |");
  }
  add();
}
writeFileSync(outPath, lines.join("\n") + "\n", "utf8");
console.log("만들었습니다: " + path.relative(root, outPath));
console.log(lines.slice(9, 16).join("\n"));
