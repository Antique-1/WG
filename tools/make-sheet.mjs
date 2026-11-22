// ─────────────────────────────────────────────
// 상점 데이터 시트 만들기: src/config.js의 숫자를 읽어서 docs/SHOP_DATA.md 표로 뽑아냅니다
//
// 실행: npm run sheet
//
// 왜 손으로 쓰지 않고 자동으로 뽑는가: 숫자의 원본은 config.js 하나입니다.
// 표를 손으로 따로 쓰면 숫자를 고칠 때마다 두 군데를 고쳐야 하고, 언젠가 서로 어긋납니다.
// 그래서 수정은 config.js에서만 하고, 표는 이 스크립트로 다시 뽑습니다.
// 시트 맨 아래 "메모" 칸에 직접 적은 내용은 다시 뽑아도 지워지지 않습니다
// ─────────────────────────────────────────────
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { CONFIG } from "../src/config.js";
import { conditionText, perkEffect, plainEffect } from "../src/perk.js";
import { COINS, mobDropAverage, mobDropValue, makeChange, coinsText } from "../src/coins.js";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outPath = path.join(root, "docs", "SHOP_DATA.md");
const MEMO_MARK = "## 메모";

const base = CONFIG.base;
const GRADE_NAMES = CONFIG.grades.map(function (g) { return g.name; });   // 등급 이름(선택지와 황금 상자 공통): 일반, 레어, 전설, 신화
// 세트 보너스가 열리는 개수를 글로. 계열마다 같은 값이라 첫 계열의 것을 읽습니다. 예: "3개, 6개"
const SET_COUNTS = base.families[Object.keys(base.families)[0]].tiers.map(function (t) { return t.count + "개"; }).join(", ");
const lines = [];
const add = function (text) { lines.push(text === undefined ? "" : text); };

// 표 한 개를 마크다운으로 적습니다. header는 제목 줄, rows는 줄마다의 칸 배열
function table(header, rows) {
  add("| " + header.join(" | ") + " |");
  add("|" + header.map(function () { return "---"; }).join("|") + "|");
  for (const row of rows) add("| " + row.join(" | ") + " |");
  add();
}

// 소수점 아래를 필요한 만큼만 보여 줍니다 (0.30000000000000004 같은 값 정리)
function num(value, digits) {
  return String(Number(value.toFixed(digits === undefined ? 2 : digits)));
}

// 수치 이름을 한글로
const STAT_NAMES = {
  haste: "공격 간격 감소(%)", power: "공격력 증가(%)", damage: "피해 증가(%)", crit: "치명타 확률(%)",
  rollHaste: "구르기 쿨타임 감소(%)", bossTime: "보스전 시간(초)", arc: "부채꼴 각도(도)", range: "공격 거리(칸)",
  moveSpeed: "이동 속도(%)", guard: "잃는 시간 감소(%)", bossSlow: "보스 둔화(%)", slow: "공격 간격 증가(%)",
  weapon: "무기 단계", level: "레벨",
};

// 선택지의 가중치(없으면 1)와, 아무것도 안 가진 상태에서 한 칸에 나올 확률
const totalWeight = base.perks.reduce(function (sum, p) { return sum + (p.weight || 1); }, 0);
function slotChance(perk) {
  return num((perk.weight || 1) / totalWeight * 100, 1) + "%";
}

// 선택지 한 줄의 "비고": 합산인지 교체인지, 누적·대가·가중치
function perkNote(perk) {
  const notes = [];
  notes.push(perk.when === "always" ? "여러 번 고르면 합산" : "하나만 가짐(높은 등급으로 교체)");
  if (perk.stacks) notes.push("최대 " + perk.stacks + "번 누적");
  if (perk.also) notes.push("대가: " + STAT_NAMES[perk.also.stat] + " +" + perk.also.value + " (고를 때마다)");
  const cap = base.statCaps[perk.stat];
  if (cap !== undefined) notes.push("합친 값 상한 " + cap);
  return notes.join(". ");
}

function perkRow(perk) {
  const effect = perk.area ? "범위 피해 (반지름 " + perk.area + "칸, 공격력의 %)" : STAT_NAMES[perk.stat];
  return [
    perk.name, conditionText(perk), effect,
    perk.values[0], perk.values[1], perk.values[2], perk.values[3],
    (perk.roles || []).map(function (role) { return base.roles[role].name; }).join(" · "),
    slotChance(perk), perkNote(perk), "`" + perk.id + "`",
  ];
}

// 황금 상자를 끝까지 열었을 때의 평균 보상 배수를 계산합니다(기준 타격 수로 때렸을 때).
// 방법: "지금 각 등급일 확률"을 들고, 한 대 때릴 때마다 승급 확률만큼을 다음 등급으로 옮깁니다
function chestAverageMult() {
  const grades = CONFIG.goldChest.grades;
  let chance = grades.map(function (g, i) { return i === 0 ? 1 : 0; });   // 처음에는 전부 첫 등급
  for (let hit = 0; hit < CONFIG.goldChest.baseHits; hit++) {
    const next = chance.slice();
    for (let i = 0; i < grades.length - 1; i++) {
      const moved = chance[i] * grades[i].upChance;
      next[i] -= moved;
      next[i + 1] += moved;
    }
    chance = next;
  }
  return chance.reduce(function (sum, c, i) { return sum + c * grades[i].rewardMult; }, 0);
}
const chestAvg = chestAverageMult();

// ── 문서 내용 ──

add("# 상점 데이터 시트");
add();
add("상점에 관한 숫자를 한눈에 보고 고칠 곳을 찾기 위한 표다. **이 파일은 `npm run sheet`로 자동으로 만들어진다.**");
add();
add("- 숫자의 원본은 `src/config.js`다. **고칠 때는 이 파일이 아니라 `src/config.js`를 고친다**");
add("- 고친 뒤 터미널에서 `npm run sheet`를 실행하면 이 표가 새 숫자로 다시 만들어진다");
add("- 이 파일의 표를 직접 고쳐도 게임에는 반영되지 않고, 다음에 다시 만들 때 지워진다");
add("- 맨 아래 \"메모\" 칸에 적은 내용은 다시 만들어도 남는다. 플레이하면서 고치고 싶은 것을 거기에 적어 두면 된다");
add("- 전부 임시값이다. 밸런스는 아직 맞추지 않았다");
add();

add("## 1. 기지 뽑기 기본값");
add();
add("고칠 곳: `src/config.js`의 `base`");
add();
table(["항목", "값", "config.js의 이름"], [
  ["선택지 하나를 고를 때 쓰는 돈", base.drawPrice, "`base.drawPrice`"],
  ["한 번에 나오는 선택지 수", base.choices, "`base.choices`"],
  ["세트 보너스가 열리는 개수", SET_COUNTS, "`base.families`의 `tiers`의 `count`"],
  ["치명타 피해 배수", base.critMult, "`base.critMult`"],
  ["\"남은 시간 N초 이하\" 조건의 기준", base.lowTime + "초", "`base.lowTime`"],
  ["누적 효과가 초기화되는 시간", base.stackResetTime + "초 동안 못 때리면", "`base.stackResetTime`"],
]);

add("### 등급과 확률");
add();
add("고칠 곳: `base.rarities`의 `weight`. 선택지의 등급별 수치는 아래 2번 표의 " + GRADE_NAMES.join(" / ") + " 칸이다. 등급의 이름과 색은 `config.js` 맨 위의 `GRADES`(황금 상자와 공통)");
add();
const rarityTotal = base.rarities.reduce(function (sum, r) { return sum + r.weight; }, 0);
table(["등급", "가중치", "확률"], base.rarities.map(function (r) {
  return [r.name, r.weight, num(r.weight / rarityTotal * 100, 1) + "%"];
}));

add("### 합친 값의 상한");
add();
add("고칠 곳: `base.statCaps`. 여기 없는 수치는 상한이 없다");
add();
table(["수치", "상한"], Object.keys(base.statCaps).map(function (stat) {
  return [STAT_NAMES[stat], base.statCaps[stat]];
}));

add("## 2. 선택지");
add();
add("고칠 곳: `base.perks`. 한 줄이 선택지 하나다. 맨 오른쪽 칸의 이름(`id`)으로 그 줄을 찾으면 된다");
add();
add("- 수치 칸은 `values`의 [" + GRADE_NAMES.join(", ") + "] 순서다");
add("- 역할 칸은 `roles`(" + Object.keys(base.roles).map(function (key) { return base.roles[key].name + " `" + key + "`"; }).join(", ") + "). 첫 번째가 주 역할이다");
add("- \"한 칸에 나올 확률\"은 아무것도 가지지 않았을 때, 선택지 3칸 가운데 한 칸에 그 선택지가 나올 확률이다(`weight`로 정해진다. 적지 않으면 1)");
add("- 선택지는 기지에서만 얻으므로 효과가 나는 곳은 보스전이다");
add();
const perkHeader = ["이름", "조건", "효과"].concat(GRADE_NAMES, ["역할", "한 칸에 나올 확률", "비고", "id"]);
for (const key in base.families) {
  const family = base.families[key];
  add("### " + family.name);
  add();
  table(perkHeader, base.perks.filter(function (p) { return p.family === key; }).map(perkRow));
}
add("### 강화 (계열 없음)");
add();
add("무기와 레벨은 이 카드로만 오른다. 계열 개수에는 들어가지 않는다");
add();
table(perkHeader, base.perks.filter(function (p) { return !p.family; }).map(perkRow));

add("## 3. 세트 보너스 (계열 보너스)");
add();
add("고칠 곳: `base.families`의 `tiers`. 같은 계열의 선택지를 " + SET_COUNTS + " 모으면 단계가 하나씩 열린다(등급과 상관없이 고른 횟수로 센다). 높은 단계는 낮은 단계에 더해지고, 마지막 단계에서 멈춘다(더 모아도 늘지 않는다)");
add();
const setRows = [];
for (const key in base.families) {
  const f = base.families[key];
  const count = base.perks.filter(function (p) { return p.family === key; }).length;
  f.tiers.forEach(function (tier, index) {
    // 단계의 값은 계열마다 이름이 다른 항목에 들어 있습니다(count, bonus가 아닌 것)
    const values = Object.keys(tier).filter(function (k) { return k !== "count" && k !== "bonus"; })
      .map(function (k) { return "`" + k + ": " + tier[k] + "`"; }).join(", ");
    setRows.push([index === 0 ? f.name : "", tier.count + "개", plainEffect(tier.bonus), values, index === 0 ? count : ""]);
  });
}
table(["계열", "단계", "보너스", "값", "선택지 수"], setRows);

add("## 4. 무기 단계와 레벨");
add();
add("고칠 곳: `src/config.js`의 `weapon`, `level`. 오르는 폭은 2번 표의 \"무기 강화\", \"레벨 업\" 줄이다");
add();
add("- 공격력 = 무기 공격력 × 캐릭터의 피해 배수 × 레벨 보정 × 선택지의 공격력 증가");
add("- 무기 공격력 = " + CONFIG.weapon.baseDamage + " × " + num(1 + CONFIG.weapon.damagePerStage) + "^(단계 - 1). 끝은 " + CONFIG.weapon.maxStage + "단계");
add("- 레벨 보정 = 1 + " + CONFIG.level.damagePerLevel + " × (레벨 - 1). 레벨은 상한이 없다");
add();
add("아래는 레벨 1, 다른 선택지가 없을 때 캐릭터별 한 대의 피해다");
add();
const charIds = Object.keys(CONFIG.characters);
const stageRows = [];
for (let stage = 1; stage <= CONFIG.weapon.maxStage; stage++) {
  const mult = Math.pow(1 + CONFIG.weapon.damagePerStage, stage - 1);
  const row = [stage, num(mult) + "배"];
  for (const id of charIds) row.push(Math.round(CONFIG.weapon.baseDamage * mult * CONFIG.characters[id].damageMult));
  stageRows.push(row);
}
table(["단계", "1단계 대비"].concat(charIds.map(function (id) { return CONFIG.characters[id].name; })), stageRows);

add("## 5. 침식 제단 (탑 안, 침식 시간을 한 번 바치고 무작위 보상)");
add();
add("고칠 곳: `src/config.js`의 `altar`. 한 방에서 한 번만 바칠 수 있고, 바치지 않고 지나가도 된다. 바치는 시간: " + CONFIG.altar.cost + "초");
add();
// 결과의 종류: 재화(coins), 이동 속도 버프(speed), 무적 버프(invuln)
const altarCoins = CONFIG.altar.outcomes.filter(function (o) { return !o.kind || o.kind === "coins"; });
const altarCoinChance = altarCoins.reduce(function (sum, o) { return sum + o.chance; }, 0);
const altarAvg = altarCoins.reduce(function (sum, o) { return sum + o.chance * o.mult; }, 0);
table(["받는 것", "확률"], CONFIG.altar.outcomes.map(function (o) {
  let what = "재화: 그 층 기준 값의 " + o.mult + "배";
  if (o.kind === "speed") what = "버프: 이동 속도 +" + o.amount + "%, " + o.seconds + "초";
  if (o.kind === "invuln") what = "버프: 무적 " + o.seconds + "초(맞아도 시간을 잃지 않음)";
  if (o.kind === "stone") what = CONFIG.stone.name + " " + o.count + "개";
  return [what, num(o.chance * 100, 1) + "%"];
}));
const altarStoneChance = CONFIG.altar.outcomes.filter(function (o) { return o.kind === "stone"; }).reduce(function (sum, o) { return sum + o.chance; }, 0);
add("- 재화가 나올 확률 " + num(altarCoinChance * 100, 0) + "%, " + CONFIG.stone.name + "이 나올 확률 " + num(altarStoneChance * 100, 0) + "%, 버프가 나올 확률 " + num((1 - altarCoinChance - altarStoneChance) * 100, 0) + "%. 버프는 탑 안에서만 가고 파밍이 끝나면 사라진다");
add("- 한 번 바칠 때의 재화 평균: 그 층 기준 값의 약 " + num(altarAvg, 1) + "배(재화가 나왔을 때만 보면 약 " + num(altarAvg / altarCoinChance, 1) + "배)");
add("- 받는 값은 동 / 은 / 금으로 바뀌어 쏟아진다(아래 6번의 \"총액을 재화로 바꾸기\")");
add();

add("### 무기 강화석 (탑에서 줍고, 로비의 상인 창에서 쓰거나 판다)");
add();
add("고칠 곳: `src/config.js`의 `stone`. 환금 재화가 아니다: 가방의 \"값\" 합계에 들어가지 않고 자동 환전에서도 팔리지 않는다. 판이 끝나면 0개");
add();
table(["쓰면 오르는 무기 단계", "확률"], CONFIG.stone.gains.map(function (g) { return ["+" + g.stages, num(g.chance * 100, 0) + "%"]; }));
const stoneAvg = CONFIG.stone.gains.reduce(function (sum, g) { return sum + g.stages * g.chance; }, 0);
const stoneAltar = CONFIG.altar.outcomes.filter(function (o) { return o.kind === "stone"; });
add("- 평균 +" + num(stoneAvg, 2) + "단계(공격력 약 " + num((Math.pow(1 + CONFIG.weapon.damagePerStage, stoneAvg) - 1) * 100, 0) + "% 증가). 무기의 끝 단계(" + CONFIG.weapon.maxStage + ")를 넘는 만큼은 버려진다");
add("- 얻는 곳: 일반 몹(근접, 돌진)이 죽을 때 " + num(CONFIG.stone.mobChance * 100, 1) + "% 확률로 1개" +
    stoneAltar.map(function (o) { return ", 침식 제단의 결과로 " + o.count + "개(" + num(o.chance * 100, 0) + "%)"; }).join("") + ". 엘리트, 보스, 허수아비는 떨어뜨리지 않는다");
add("- 팔 때: 돈 +" + CONFIG.stone.sellPrice + "(선택지 한 번의 가격은 " + CONFIG.base.drawPrice + ")");
add("- 한 판에 얻는 개수(시뮬레이터, 2026-11-22): 보통 실력 평균 약 3.1개, 잘하는 실력 평균 약 3.8개. 한 판에 잡는 일반 몹은 약 30 ~ 37마리, 침식 제단에 바치는 횟수는 약 1.4 ~ 1.8번(숫자를 바꾸면 `npm run sim`으로 다시 잰다)");
add();
add("## 6. 환금 재화와 드랍 테이블");
add();
add("탑에서 얻는 환금 아이템은 전부 아래 세 가지다(이름은 임시). 한 개의 값은 어느 층에서나 같고, 번 돈 = 개수 × 값의 합이다. 고칠 곳: `loot.coins`");
add();
table(["재화", "한 개의 값"], COINS.map(function (c) { return [c.name, c.value]; }));

add("### 몹의 드랍");
add();
add("고칠 곳: `drop`의 `copper`, `silverChance`, `goldChance`, 몹 종류별 묶음 수는 `enemy.types`의 `drops`");
add();
add("- 일반 몹은 1묶음, 엘리트는 " + CONFIG.enemy.types.elite.drops[0] + "~" + CONFIG.enemy.types.elite.drops[1] + "묶음을 떨어뜨린다(엘리트는 리롤권 " + CONFIG.rooms.eliteRerollTickets + "장도 확정). 묶음마다 따로 굴린다");
add("- 한 묶음: " + COINS[0].name + " " + CONFIG.drop.copper + "개 확정 + 확률로 " + COINS[1].name + " 1개 + 확률로 " + COINS[2].name + " 1개");
add("- 층이 오르면 한 묶음의 평균 값이 층마다 " + CONFIG.loot.growth + "배씩 커지도록 은·금의 확률만 오른다(동의 개수는 그대로)");
add();
const pct = function (p) { return num(p * 100, 1) + "%"; };
const dropRows = [];
for (const floor of [1, 5, 10, 15, 20, 30, 40]) {
  const avg = mobDropAverage(floor);
  dropRows.push([floor + "층", avg.copper + "개", pct(avg.silver), pct(avg.gold), num(mobDropValue(floor), 1)]);
}
table(["층", COINS[0].name + "(확정)", COINS[1].name + " 1개가 나올 확률", COINS[2].name + " 1개가 나올 확률", "한 묶음의 평균 값"], dropRows);

add("### 총액을 재화로 바꾸기 (황금 상자, 침식 제단)");
add();
add("황금 상자와 침식 제단은 받을 값(그 층 기준 값 × 배수)이 먼저 정해지고, 그 값을 동 / 은 / 금으로 바꿔서 쏟는다. 합계는 정확히 같다. 고칠 곳: `loot.change`");
add();
add("- 그 층의 기준 값 = " + CONFIG.loot.baseValue + " × " + CONFIG.loot.growth + "^(층 - 1), ±" + num(CONFIG.loot.variance * 100, 0) + "% (`loot.baseValue`, `growth`, `variance`)");
add("- 금: 총액의 " + num(CONFIG.loot.change.goldShare * 100, 0) + "%까지를 금으로(한 개 값 단위로 내림)");
add("- 은: 남은 값을 은으로. 은이 " + CONFIG.loot.change.breakSilverFrom + "개 이상이면 하나를 동으로 푼다");
add("- 동: 그 나머지");
add();
const changeRows = [];
for (const floor of [1, 10, 20, 30]) {
  const value = Math.round(CONFIG.loot.baseValue * Math.pow(CONFIG.loot.growth, floor - 1));
  const row = [floor + "층", value];
  for (const g of CONFIG.goldChest.grades) row.push(coinsText(makeChange(Math.round(value * g.rewardMult))) + " (값 " + Math.round(value * g.rewardMult) + ")");
  changeRows.push(row);
}
table(["층", "기준 값"].concat(CONFIG.goldChest.grades.map(function (g) { return g.name + " 상자(" + g.rewardMult + "배)"; })), changeRows);
add("(기준 값이 흔들리지 않았을 때의 예. 침식 제단도 같은 규칙으로 바꾼다)");
add();

add("## 7. 참고: 돈이 얼마나 벌리는가");
add();
add("가격을 정할 때 견줘 볼 숫자다. 고칠 곳은 `loot`(재화와 기준 값), `drop`(몹의 드랍), `goldChest`(황금 상자), `enemy`(몹 수)");
add();
add("- 황금 상자: 등급에 따라 기준 값의 " + CONFIG.goldChest.grades.map(function (g) { return g.rewardMult; }).join(" / ") + "배 (끝까지 열었을 때의 평균은 약 " + num(chestAvg, 1) + "배)");
add();
const eliteAvg = (CONFIG.enemy.types.elite.drops[0] + CONFIG.enemy.types.elite.drops[1]) / 2;
const incomeRows = [];
for (const floor of [1, 3, 5, 8, 10, 15, 20]) {
  const value = CONFIG.loot.baseValue * Math.pow(CONFIG.loot.growth, floor - 1);
  const bundle = mobDropValue(floor);   // 몹의 드랍 한 묶음의 평균 값
  const mobs = (CONFIG.enemy.mobsPerRoom[0] + CONFIG.enemy.mobsPerRoom[1]) / 2;   // 층과 관계없이 일정(범위의 가운데)
  incomeRows.push([
    floor + "층", Math.round(value), mobs,
    Math.round(bundle * mobs),
    Math.round(bundle * (mobs + eliteAvg)),
    Math.round(value * chestAvg),
    num(bundle * mobs / base.drawPrice, 1) + "번",
  ]);
}
table(["층", "기준 값", "일반 몹 수", "일반 전투 방 평균 수입", "엘리트 전투 방 평균 수입", "황금 상자 평균 수입", "일반 전투 방 하나로 뽑는 횟수"], incomeRows);

// ── 메모 칸: 이미 있는 파일에서 그대로 가져옵니다 ──
let memo = MEMO_MARK + " (여기부터는 다시 만들어도 지워지지 않는다)\n\n플레이하면서 고치고 싶은 숫자를 적어 두는 칸이다.\n\n- \n";
if (existsSync(outPath)) {
  const old = readFileSync(outPath, "utf8");
  const at = old.indexOf("\n" + MEMO_MARK);
  if (at >= 0) memo = old.slice(at + 1);
}

writeFileSync(outPath, lines.join("\n") + "\n" + memo, "utf8");
console.log("만들었습니다: docs/SHOP_DATA.md (선택지 " + base.perks.length + "개)");
