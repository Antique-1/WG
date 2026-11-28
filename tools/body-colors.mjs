// ─────────────────────────────────────────────
// 캐릭터와 적의 기준색 후보의 색 거리 표(게임 코드가 아닙니다. 2026-11-29. G-1 추가)
//
//   node tools/body-colors.mjs   → docs/style/body_color_candidates.md
//
// 후보(src/config.js의 colors.bodyLooks)마다 신호색, 등급색, 방 종류 색, 장소마다의 조명색과 바닥색과의 CIELAB ΔE76을 잽니다
// (tools/ally-colors.mjs, tools/color-conflicts.mjs와 같은 방법. 25 미만 = 헷갈림 / 25 ~ 40 = 주의 / 40 이상 = 괜찮음).
// 몸의 색은 "밝은 면"과 "그늘 면(× bodyLooks.shade)" 두 톤을 다 잽니다. 색을 바꾸지 않습니다. 후보를 고치면 다시 돌립니다.
// 주의: 표의 색은 칠한 색 그대로입니다. 게임 화면의 몸은 조명을 받아 이보다 밝거나 어둡게 보입니다(화면에서 잰 값은 tools/capture-bodycolors.mjs)
// ─────────────────────────────────────────────
import { writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { CONFIG } = await import(pathToFileURL(path.join(ROOT, "src", "config.js")).href);

const rgb = function (hex) { return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map(function (v) { return v / 255; }); };
const toHex = function (c) { return "#" + c.map(function (v) { return Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, "0"); }).join(""); };
const lin = function (v) { return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
function lab(c) {
  const r = lin(c[0]), g = lin(c[1]), b = lin(c[2]);
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = function (t) { return t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; };
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
const luminance = function (c) { return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]); };
const deltaE = function (a, b) { const p = lab(a), q = lab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
const scale = function (c, k) { return c.map(function (v) { return v * k; }); };

const L = CONFIG.colors.bodyLooks;
const C = CONFIG.colors;
const B = CONFIG.env.biomes;
const PLACES = [["blue", "하늘색"], ["teal", "청록"], ["green", "초록"], ["lime", "황록"], ["boss", "보스 방"], ["lobby", "로비"]];

// 견주는 색들: [묶음, 이름, 색]
const others = [
  ["신호색", "보상의 금", rgb(C.reward)], ["신호색", "위험의 보라(예고, 침식)", rgb(C.danger)], ["신호색", "밝은 보라(공격하는 순간)", rgb(C.dangerHot)],
  ["신호색", "타격의 흰색", rgb(C.impact)], ["신호색", "플레이어 편 민트", rgb(C.ally)], ["신호색", "민트의 심지", rgb(C.allyCore)], ["신호색", "적 체력 막대의 빨강", rgb(C.health)],
];
CONFIG.grades.forEach(function (g) { others.push(["등급색", g.name, rgb(g.color)]); });
others.push(["방 종류", "일반 전투 문(무채색)", rgb(C.roomType.normal)], ["방 종류", "엘리트 문(주황)", rgb(C.roomType.elite)]);
for (const place of PLACES) {
  const b = B[place[0]];
  others.push(["조명색", place[1] + " 조명색", rgb(b.lightColor)]);
}
for (const place of PLACES) {
  const b = B[place[0]];
  others.push(["바닥", place[1] + " 그늘진 바닥", rgb(b.shadowColor)], ["바닥", place[1] + " 바닥", rgb(b.floor)], ["바닥", place[1] + " 빛 받은 바닥", rgb(b.litColor)]);
}
others.push(["그 밖", "침식된 칸의 막", rgb(CONFIG.erosion.look.film)], ["그 밖", "외곽선", rgb(CONFIG.outline.color)]);

const lines = [];
const add = function (text) { lines.push(text); };
const mark = function (d) { return d < 25 ? "**" + d.toFixed(0) + "**" : d < 40 ? d.toFixed(0) + " (주의)" : d.toFixed(0); };

function section(title, note, list) {
  // list: [{ name, color }] 후보들. 열 = 후보마다 밝은 면과 그늘 면
  const cols = [];
  for (const item of list) {
    cols.push({ name: item.name + " 밝은 면", c: rgb(item.color) });
    cols.push({ name: item.name + " 그늘 면", c: scale(rgb(item.color), L.shade) });
  }
  add("## " + title);
  add("");
  add(note);
  add("");
  add("| 후보 | 색 | 휘도 |");
  add("| --- | --- | --- |");
  for (const col of cols) add("| " + col.name + " | `" + toHex(col.c) + "` | " + luminance(col.c).toFixed(3) + " |");
  add("");
  add("| 묶음 | 견주는 색 | 값 | " + cols.map(function (c) { return c.name; }).join(" | ") + " |");
  add("| --- | --- | --- | " + cols.map(function () { return "---"; }).join(" | ") + " |");
  for (const other of others) {
    add("| " + other[0] + " | " + other[1] + " | `" + toHex(other[2]) + "` | " + cols.map(function (col) { return mark(deltaE(col.c, other[2])); }).join(" | ") + " |");
  }
  add("");
  // 가장 가까운 것 셋
  add("가장 가까운 색(후보의 밝은 면 기준)");
  add("");
  for (const item of list) {
    const near = others.map(function (o) { return { name: o[1], d: deltaE(rgb(item.color), o[2]) }; }).sort(function (a, b) { return a.d - b.d; }).slice(0, 4);
    add("- " + item.name + ": " + near.map(function (n) { return n.name + " " + n.d.toFixed(0); }).join(", "));
  }
  add("");
  return cols;
}

add("# 캐릭터와 적의 기준색 후보: 색 거리 표");
add("");
add("**이 파일은 `node tools/body-colors.mjs`가 `src/config.js`의 `colors.bodyLooks`로 만든다. 직접 고치지 않는다.** 색은 바꾸지 않았다(후보는 개발자 모드에서만 보인다).");
add("");
add("- 방법: CIELAB의 ΔE76. **굵은 숫자 = 25 미만(헷갈림)**, \"주의\" = 25 ~ 40, 그 밖은 괜찮음(40 이상)");
add("- 몸의 색은 두 톤이다: 밝은 면(칠한 색)과 그늘 면(× " + L.shade + ")");
add("- 표의 색은 칠한 색 그대로다. 화면의 몸은 조명을 받아 달라진다: 화면에서 잰 밝기는 `docs/DEVLOG.md`의 \"G-1 추가\" 항목");
add("");
const playerCols = section("1. 플레이어 캐릭터의 흰색 후보", "네 캐릭터가 같이 쓴다(구분은 실루엣과 무기). 무기·띠 같은 작은 부분의 어두운 색은 `" + toHex(rgb(L.playerDark)) + "`(휘도 " + luminance(rgb(L.playerDark)).toFixed(3) + ").", L.playerList);
const enemyCols = section("2. 적의 침식 색 후보", "몹 4종, 엘리트, 용이 같이 쓴다. 예고할 때 켜지는 균열의 색은 위험의 보라 `" + toHex(rgb(C.danger)) + "`, 공격하는 순간은 밝은 보라 `" + toHex(rgb(C.dangerHot)) + "`. 평소의 균열은 몸 색 × " + L.crack.idle + ".", L.enemyList);

add("## 3. 나와 적, 그리고 예고");
add("");
add("| | " + L.enemyList.map(function (e) { return "적 " + e.name; }).join(" | ") + " |");
add("| --- | " + L.enemyList.map(function () { return "---"; }).join(" | ") + " |");
for (const p of L.playerList) {
  add("| 플레이어 " + p.name + "과의 ΔE(밝은 면끼리) / 휘도의 배수 | " + L.enemyList.map(function (e) {
    return deltaE(rgb(p.color), rgb(e.color)).toFixed(0) + " / " + (luminance(rgb(p.color)) / luminance(rgb(e.color))).toFixed(1) + "배";
  }).join(" | ") + " |");
}
add("| 예고의 균열(보라 `" + toHex(rgb(C.danger)) + "`, 휘도 " + luminance(rgb(C.danger)).toFixed(2) + ")과 몸의 ΔE / 휘도의 배수 | " + L.enemyList.map(function (e) {
  return deltaE(rgb(C.danger), rgb(e.color)).toFixed(0) + " / " + (luminance(rgb(C.danger)) / luminance(rgb(e.color))).toFixed(1) + "배";
}).join(" | ") + " |");
add("| 공격하는 순간의 균열(밝은 보라)과 몸의 ΔE / 휘도의 배수 | " + L.enemyList.map(function (e) {
  return deltaE(rgb(C.dangerHot), rgb(e.color)).toFixed(0) + " / " + (luminance(rgb(C.dangerHot)) / luminance(rgb(e.color))).toFixed(1) + "배";
}).join(" | ") + " |");
add("| 평소의 균열(몸 색 × " + L.crack.idle + ")과 몸의 ΔE | " + L.enemyList.map(function (e) { return deltaE(scale(rgb(e.color), L.crack.idle), rgb(e.color)).toFixed(0); }).join(" | ") + " |");
add("| 침식된 칸의 막과 몸의 ΔE | " + L.enemyList.map(function (e) { return mark(deltaE(rgb(CONFIG.erosion.look.film), rgb(e.color))); }).join(" | ") + " |");
add("");
add("(견줄 값) 지금의 색: 캐릭터 `" + toHex(rgb(C.player)) + "`(휘도 " + luminance(rgb(C.player)).toFixed(2) + "), 근접 몹 `" + toHex(rgb(CONFIG.enemy.types.melee.color)) + "`(" + luminance(rgb(CONFIG.enemy.types.melee.color)).toFixed(2) +
  "), 돌진 몹 `" + toHex(rgb(CONFIG.enemy.types.lunger.color)) + "`(" + luminance(rgb(CONFIG.enemy.types.lunger.color)).toFixed(2) + "), 사수 `" + toHex(rgb(CONFIG.enemy.types.shooter.color)) + "`(" + luminance(rgb(CONFIG.enemy.types.shooter.color)).toFixed(2) +
  "), 침식술사 `" + toHex(rgb(CONFIG.enemy.types.eroder.color)) + "`(" + luminance(rgb(CONFIG.enemy.types.eroder.color)).toFixed(2) + "), 엘리트 `" + toHex(rgb(CONFIG.enemy.elite.color)) + "`(" + luminance(rgb(CONFIG.enemy.elite.color)).toFixed(2) +
  "), 용 `" + toHex(rgb(CONFIG.enemy.types.boss.color)) + "`(" + luminance(rgb(CONFIG.enemy.types.boss.color)).toFixed(2) + ")");
add("");
writeFileSync(path.join(ROOT, "docs", "style", "body_color_candidates.md"), lines.join("\n"), "utf8");
console.log("만들었습니다: docs/style/body_color_candidates.md");
for (const line of lines) if (/^- |^\| 플레이어|^\| 예고|^\| 공격|^\| 침식된|^\| 평소/.test(line)) console.log(line);
