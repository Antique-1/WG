// ─────────────────────────────────────────────
// 색 충돌 점검표(게임 코드가 아닙니다. 2026-11-29. G-1단계)
//
//   node tools/color-conflicts.mjs   → docs/style/color_conflicts.md
//
// 신호색이 바이옴의 색, 네온, 바닥과 헷갈리지 않는지를 CIELAB의 ΔE76으로 잽니다(바이옴 색을 정할 때와 같은 방법. 2026-11-26).
//   - 플레이어 편 민트 ↔ 청록·초록·황록 바이옴의 조명색과 그 네온(관의 색 = 채도를 올린 조명색 × env.neon.brightness)
//   - 위험의 보라(예고, 침식) ↔ 보스 방의 자홍과 보스 방 후보의 네온색(지나온 네 바이옴의 색)
//   - 보상의 금 ↔ 황록 바이옴의 따뜻한 바닥
// 판정의 기준(이 프로젝트에서 겪은 값): ΔE 15는 플레이 중에 구분되지 않았고(연두 ↔ 초록. 2026-11-26), 30 안팎은 "알고 두는 겹침"으로 남겨 두었습니다(초록 조명 ↔ 돌진 몹).
//   그래서 25 미만 = 헷갈림 / 25 ~ 40 = 주의(크기·모양·움직임으로 갈라야 함) / 40 이상 = 괜찮음.
// 색은 src/config.js에서 읽습니다. **색을 바꾸지 않습니다**: 표와 고칠 방법의 제안만 적습니다. 설정의 색을 고치면 다시 돌립니다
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
function deltaE(a, b) {
  const p = lab(a), q = lab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
// 네온관의 색(src/neon.js의 tubeColor와 같은 계산): 채도를 올린 조명색 × 밝기
function tube(hex, bright) {
  const c = rgb(hex);
  const max = Math.max(c[0], c[1], c[2]);
  const min = Math.min(c[0], c[1], c[2]);
  const amount = CONFIG.env.neon.saturation;
  let out = c;
  if (max > 0 && max !== min) {
    const saturation = (max - min) / max;
    const factor = (saturation + (1 - saturation) * amount) / saturation;
    out = c.map(function (v) { return Math.max(0, max - (max - v) * factor); });
  }
  return out.map(function (v) { return v * bright; });
}

const B = CONFIG.env.biomes;
const C = CONFIG.colors;
// 2026-12-04: 탑의 바이옴은 청록(1 ~ 10층)과 초록(11 ~ 20층) 둘이고, 하늘색은 시작 로비의 색, 황록은 쓰지 않는 팔레트입니다. 정비소는 팔레트를 따로 갖습니다(색은 비교 중: tools/workshop-colors.mjs)
const NAMES = { blue: "하늘색", teal: "청록", green: "초록", lime: "황록(쓰지 않음)", boss: "보스 방", lobby: "시작 로비(하늘색)", workshop: "정비소(지금 = 갈색)" };
const TOWER = CONFIG.env.biomeOrder;   // 탑에서 쓰는 바이옴
const neonBright = CONFIG.env.neon.brightness;
const bossBright = CONFIG.env.bossLooks.brightness;

const lines = [];
const add = function (text) { lines.push(text); };
const verdict = function (d) { return d < 25 ? "**헷갈림**" : d < 40 ? "주의" : "괜찮음"; };
const rows = [];   // 요약용
function table(title, note, signal, signalName, others) {
  add("### " + title);
  add("");
  if (note) { add(note); add(""); }
  add("| 견주는 색 | 값 | 휘도 | " + signalName + " `" + toHex(signal) + "`(휘도 " + luminance(signal).toFixed(2) + ")과의 ΔE | 판정 |");
  add("| --- | --- | --- | --- | --- |");
  for (const other of others) {
    const d = deltaE(signal, other[1]);
    add("| " + other[0] + " | `" + toHex(other[1]) + "` | " + luminance(other[1]).toFixed(2) + " | " + d.toFixed(0) + " | " + verdict(d) + " |");
    rows.push({ pair: signalName + " ↔ " + other[0], d: d });
  }
  add("");
}

add("# 색 충돌 점검표 (G-1단계)");
add("");
add("**이 파일은 `node tools/color-conflicts.mjs`가 `src/config.js`의 색으로 만든다. 직접 고치지 않는다.** 색은 바꾸지 않았다: 표와 제안뿐이다.");
add("");
add("- 방법: CIELAB의 ΔE76(두 색이 눈에 얼마나 달라 보이는지의 거리. 바이옴의 색을 정할 때와 같은 방법)");
add("- 판정의 기준: 이 프로젝트에서 ΔE 15는 플레이 중에 구분되지 않았고(연두 ↔ 초록), 30 안팎은 \"알고 두는 겹침\"이었다(초록 조명 ↔ 돌진 몹). 그래서 **25 미만 = 헷갈림 / 25 ~ 40 = 주의 / 40 이상 = 괜찮음**");
add("- 네온의 색 = 채도를 올린 조명색 × 밝기(탑의 네온 " + neonBright + ", 보스 방 후보 " + bossBright + ". `env.neon`, `env.bossLooks`). 어둡게 한 색이라 조명색 그대로보다 신호색에서 멀다");
add("- ΔE는 \"나란히 놓은 두 색\"의 거리다. 실제 화면에서는 크기, 모양, 움직임, 블룸이 더해지므로 이 표는 위험한 쌍을 찾는 데 쓴다");
add("");
add("## 1. 플레이어 편 민트 ↔ 바이옴의 조명색과 네온");
add("");
const mint = rgb(C.ally);
table("민트(마법 칼날, 번개, 균열, 궤적, 펫의 선)", "민트는 가는 선과 작은 발광체로만 나온다. 견주는 것은 같은 꼴(선과 불꽃)로 나오는 바이옴의 빛이다.", mint, "민트",
  TOWER.flatMap(function (name) {
    return [
      [NAMES[name] + " 조명색(불꽃, 드러난 띠의 무늬)", rgb(B[name].lightColor)],
      [NAMES[name] + " 네온관(밝기 " + neonBright + ")", tube(B[name].lightColor, neonBright)],
      [NAMES[name] + " 빛 받은 바닥", rgb(B[name].litColor)],
    ];
  }).concat(["lobby", "workshop"].flatMap(function (name) {   // 로비 맵에는 네온관이 없습니다. 펫이 따라다니고 허수아비에게 마법이 듣습니다
    return [
      [NAMES[name] + " 조명색(불꽃, 등)", rgb(B[name].lightColor)],
      [NAMES[name] + " 빛 받은 바닥", rgb(B[name].litColor)],
    ];
  })));
table("민트의 심지(가장 밝은 가운데)", "", rgb(C.allyCore), "민트의 심지",
  TOWER.concat(["lobby"]).map(function (name) { return [NAMES[name] + " 불꽃 심지", rgb(B[name].flameCore)]; }));

add("## 2. 위험의 보라 ↔ 보스 방의 자홍과 보스 방 후보의 네온");
add("");
const danger = rgb(C.danger);
table("보라(공격 예고, 침식 칸의 테두리)", "보스 방의 2페이즈는 보라 칸이 바닥의 40%까지 깔린다. 그 위와 둘레의 빛이 보라와 갈라져야 한다.", danger, "보라",
  [
    ["보스 방 조명색(자홍. 불꽃, 띠의 무늬)", rgb(B.boss.lightColor)],
    ["보스 방 네온관(자홍. 후보 B·C의 띠와 벽 윗선)", tube(B.boss.lightColor, bossBright * 1.3)],
    ["보스 방 바닥", rgb(B.boss.floor)],
    ["보스 방 빛 받은 바닥", rgb(B.boss.litColor)],
  ].concat(CONFIG.env.biomeOrder.map(function (name) { return ["보스 방 후보의 네온: " + NAMES[name], tube(B[name].lightColor, bossBright)]; })));
table("밝은 보라(적이 실제로 공격하는 순간의 몸빛, 용의 불길)", "", rgb(C.dangerHot), "밝은 보라",
  [
    ["보스 방 조명색(자홍)", rgb(B.boss.lightColor)],
    ["보스 방 불꽃 심지", rgb(B.boss.flameCore)],
    ["시작 로비(하늘색) 불꽃 심지", rgb(B.lobby.flameCore)],
  ]);
table("침식된 칸의 어두운 막", "침식된 칸은 \"어두운 보라 막 + 보라 테두리\"다. 막의 색이 보스 방의 바닥과 가까우면 칸이 테두리로만 읽힌다.", rgb(CONFIG.erosion.look.film), "침식된 칸의 막",
  [
    ["보스 방 그늘진 바닥", rgb(B.boss.shadowColor)],
    ["보스 방 바닥", rgb(B.boss.floor)],
  ]);

add("## 3. 보상의 금 ↔ 황록 바이옴의 따뜻한 바닥");
add("");
add("**황록 팔레트는 2026-12-04부터 쓰지 않는다(탑의 구간을 둘로 줄임. 정의만 남아 있다).** 되살릴 때 볼 값으로 남긴다. 금과 정비소 색의 후보는 `docs/style/workshop_color_candidates.md`.");
add("");
const gold = rgb(C.reward);
table("금(경험치 구슬, 황금 상자, 황금 방의 문)", "황록 팔레트만 바닥이 따뜻한 톤이다(의도된 예외. 2026-11-26. 그때는 16 ~ 20층).", gold, "금",
  [
    ["황록 바닥", rgb(B.lime.floor)],
    ["황록 빛 받은 바닥", rgb(B.lime.litColor)],
    ["황록 장식 선(문틀, 문양)", rgb(B.lime.trim)],
    ["황록 조명색", rgb(B.lime.lightColor)],
    ["황록 불꽃 심지", rgb(B.lime.flameCore)],
    ["(견줄 값) 초록 빛 받은 바닥", rgb(B.green.litColor)],
    ["(견줄 값) 초록 조명색", rgb(B.green.lightColor)],
  ]);

add("## 4. 보스 방 후보에서 민트가 네온과 만날 때");
add("");
table("민트 ↔ 보스 방 후보의 네온", "보스 방에 지나온 바이옴의 색을 모으면 청록·초록의 관이 민트의 마법과 한 화면에 나온다.", mint, "민트",
  CONFIG.env.biomeOrder.map(function (name) { return ["보스 방 후보의 네온: " + NAMES[name], tube(B[name].lightColor, bossBright)]; }));

// 5. 팔레트의 무채색 줄(캐릭터 모델의 작은 부분. 2026-11-29. G-2단계) ↔ 신호색과 장소의 조명색
add("## 5. 팔레트의 무채색 줄 ↔ 신호색과 조명색");
add("");
add("검사 모델의 눈, 칼날, 쇠붙이, 장비가 쓰는 여섯 칸(`palette.neutrals`. 임시값)이다. 모델의 작은 면에 칠하는 색이라 화면에서는 조명을 받아 이보다 어둡거나 밝게 보인다. **굵은 숫자 = 25 미만**.");
add("");
{
  const against = [
    ["흰색(타격)", rgb(C.impact)], ["보라(예고)", rgb(C.danger)], ["밝은 보라(공격)", rgb(C.dangerHot)], ["금(보상)", rgb(C.reward)],
    ["민트", rgb(C.ally)], ["민트의 심지", rgb(C.allyCore)], ["캐릭터의 몸", rgb(C.player)], ["적의 몸", rgb(C.enemyBody)],
  ].concat(TOWER.concat(["boss", "lobby", "workshop"]).map(function (name) { return [(NAMES[name] || name) + " 조명색", rgb(B[name].lightColor)]; }));
  add("| 칸 | 값 | 쓰임 | 휘도 | " + against.map(function (a) { return a[0]; }).join(" | ") + " |");
  add("| --- | --- | --- | --- | " + against.map(function () { return "---"; }).join(" | ") + " |");
  CONFIG.palette.neutrals.forEach(function (cell, col) {
    const c = rgb(cell.color);
    const cols = against.map(function (a) {
      const d = deltaE(c, a[1]);
      if (d < 40) rows.push({ pair: "무채색 " + col + "(" + cell.use + ") ↔ " + a[0], d: d });
      return d < 25 ? "**" + d.toFixed(0) + "**" : d.toFixed(0);
    });
    add("| " + col + " | `" + toHex(c) + "` | " + cell.use + " | " + luminance(c).toFixed(2) + " | " + cols.join(" | ") + " |");
  });
  add("");
}

// 요약: 헷갈림과 주의만
const risky = rows.filter(function (r) { return r.d < 40; }).sort(function (a, b) { return a.d - b.d; });
add("## 요약: ΔE 40 미만인 쌍");
add("");
add("| 쌍 | ΔE | 판정 |");
add("| --- | --- | --- |");
for (const r of risky) add("| " + r.pair + " | " + r.d.toFixed(0) + " | " + verdict(r.d) + " |");
add("");
writeFileSync(path.join(ROOT, "docs", "style", "color_conflicts.md"), lines.join("\n"), "utf8");
console.log("만들었습니다: docs/style/color_conflicts.md");
for (const r of risky) console.log("  " + r.d.toFixed(0).padStart(3) + "  " + r.pair);
