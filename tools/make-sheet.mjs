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
import { conditionText, perkEffect, plainEffect, relicById, relicsOf, rarityWeights } from "../src/perk.js";
import { game } from "../src/state.js";

// 단골손님의 할인을 넣은 값(perk.js의 workshopPrice와 같은 계산: 초 단위로 올림)
function discounted(seconds) {
  return Math.ceil(seconds * (1 - relicById("regular").stats.priceCut / 100) - 1e-9);
}
import { ORBS, bundleValue, makeOrbs, xpToNext } from "../src/xp.js";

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
  rollHaste: "구르기 쿨타임 감소(%)", guard: "잃는 시간 감소(%)",
  petHaste: "펫의 공격 간격 감소(%)", petDamage: "펫의 피해 증가(%)",
};

// 눈에 보이는 퍼크의 효과 이름을 한글로(2026-11-28. D-1단계). 수치 칸의 뜻을 같이 적습니다
const EFFECT_NAMES = {
  blade: "마법 칼날 (칼날 하나의 피해. 공격력의 %)", lightning: "연쇄 번개 (한 명에게 주는 피해. 공격력의 %)",
  execute: "처형 (수치는 보스에게 대신 주는 피해 증가 %. 처형의 기준 체력은 비고)", rift: "균열 (범위 피해. 공격력의 %)",
  dash: "질주 베기 (피해. 공격력의 %)", stun: "기절 (초)", freeze: "시계 정지 (처치 한 번에 더하는 초)", burn: "피해 증가(%) (공격마다 시간을 씀)",
  // 소환 계열(2026-11-28. D-2단계)
  pet: "그림자 펫 (펫의 공격 한 번의 피해. 공격력의 %)", pack: "펫 +1마리 (수치는 펫의 피해 증가 %)", link: "연계 (그 적에게 펫의 피해 증가 %)",
  guard: "대신 맞기 (막은 펫이 빠져 있는 시간. 초)", mark: "표식 (그 적에게 내 공격의 피해 증가 %)",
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
  if (perk.signature && perk.effect === "blade") notes.push("간판 퍼크(세트 3개 칼날 2, 6개 칼날 3 + 관통)");
  if (perk.effect === "pet") notes.push("간판 퍼크. 이 퍼크가 없으면 소환 계열의 나머지는 3택에 나오지 않음. 공격 간격 " + perk.interval + "초, 캐릭터에게서 " + CONFIG.pet.range + "칸 안의 적. 정비소에서 교체할 수 없음(버리기는 됨)");
  if (perk.effect === "pack") notes.push("펫은 전부 합쳐 " + CONFIG.pet.max + "마리까지(" + (CONFIG.pet.max - 1) + "번까지만 고를 수 있음). 어느 등급이든 +1마리");
  if (perk.effect === "link") notes.push("내가 때린 적이 " + perk.window + "초 동안 연계. 펫이 그 적을 먼저 노림");
  if (perk.effect === "guard") notes.push("나와 있는 펫이 있어야 함. 횟수의 제한은 없음. 방을 옮겨도 시간은 이어지고 정비소에 가면 바로 돌아옴");
  if (perk.effect === "mark") notes.push("표식 " + perk.markTime + "초. 펫의 피해에는 듣지 않음");
  const gate = base.families[perk.family].gate;
  if (gate && gate !== perk.id) notes.push("그림자 펫이 있어야 나옴");
  if (perk.chance) notes.push("확률 " + perk.chance + "%, 가까운 적 " + perk.targets + "명(튀는 거리 " + CONFIG.perkFx.lightning.jump + "칸). 튈 적이 없으면 맞은 적에게 한 번");
  if (perk.executeAt) notes.push("처형의 기준 체력 " + perk.executeAt.join(" / ") + "%(몹과 엘리트). 보스는 처형되지 않고 대신 언제나 수치만큼 피해 증가");
  if (perk.effect === "rift") notes.push(perk.delay + "초 뒤 반지름 " + perk.radius + "칸");
  if (perk.bonus) notes.push("가지고 있는 동안 " + STAT_NAMES[perk.bonus.stat] + " +" + perk.bonus.value + "(등급과 관계없음)");
  if (perk.effect === "blade") notes.push("사거리 " + CONFIG.perkFx.blade.range + "칸 안의 가장 가까운 적");
  if (perk.effect === "stun") notes.push("보스는 " + CONFIG.perkFx.stun.bossMult + "배");
  if (perk.cap) notes.push("한 번에 최대 " + perk.cap + "초까지 쌓임. 멈춤일 뿐 시간이 늘지 않음");
  if (perk.cost) notes.push("공격 한 번에 " + perk.cost + "초(쌍검은 공격 " + CONFIG.characters.dual.burnEvery + "번에 한 번). 남은 시간 " + base.lowTime + "초 이하면 소모와 피해 증가가 같이 멈춤");
  const cap = base.statCaps[perk.stat];
  if (cap !== undefined) notes.push("합친 값 상한 " + cap);
  return notes.join(". ");
}

function perkRow(perk) {
  const effect = perk.area ? "범위 피해 (반지름 " + perk.area + "칸, 공격력의 %)" : perk.effect ? EFFECT_NAMES[perk.effect] : STAT_NAMES[perk.stat];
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

add("## 1. 퍼크 3택 기본값");
add();
add("고칠 곳: `src/config.js`의 `base`. 퍼크는 세 곳에서 얻는다: 탑에서 레벨이 오를 때마다(방을 끝냈을 때 오른 만큼) 3개 가운데 하나를 무료로, 엘리트 방을 끝낼 때 레어 이상의 3개 가운데 하나를 무료로, 정비소의 상인에게서 3개 가운데 하나를 시간으로. **화폐는 시간 하나다(2026-11-27). 재화와 돈은 없앴다**");
add();
table(["항목", "값", "config.js의 이름"], [
  ["정비소의 상점에서 하나를 뽑을 때 쓰는 시간", CONFIG.workshop.prices.draw + "초(쓰고 나서도 시간이 남아야 살 수 있다. 상점의 다른 값은 8번 표)", "`workshop.prices.draw`"],
  ["레벨업 3택, 엘리트 3택", "무료(반드시 하나. 리롤 없음: 리롤은 정비소의 3택에만 있다)", ""],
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
const eliteTotal = CONFIG.rooms.eliteRarities.reduce(function (sum, w) { return sum + w; }, 0);
table(["등급", "가중치", "확률", "엘리트 3택의 확률(`rooms.eliteRarities`)"], base.rarities.map(function (r, index) {
  return [r.name, r.weight, num(r.weight / rarityTotal * 100, 1) + "%", num(CONFIG.rooms.eliteRarities[index] / eliteTotal * 100, 1) + "%"];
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
add("- 퍼크는 탑을 오르며 얻으므로 탑의 몹, 엘리트, 보스에게 똑같이 효과가 난다(예외: 집념 세트의 보호막은 보스전에서만)");
add();
const perkHeader = ["이름", "조건", "효과"].concat(GRADE_NAMES, ["역할", "한 칸에 나올 확률", "비고", "id"]);
for (const key in base.families) {
  const family = base.families[key];
  add("### " + family.name);
  add();
  table(perkHeader, base.perks.filter(function (p) { return p.family === key; }).map(perkRow));
}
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

add("## 4. 공격력");
add();
add("고칠 곳: `src/config.js`의 `weapon.baseDamage`와 `characters`의 `damageMult`. **무기 단계, 무기 강화석, 레벨은 없앴다(2026-11-24). 성장 통로는 퍼크 하나다**");
add();
add("- 공격력 = 무기 공격력(" + CONFIG.weapon.baseDamage + ") × 캐릭터의 피해 배수 × 퍼크의 공격력 증가");
add("- 한 대의 피해 = 공격력 × (1 + 퍼크의 피해 증가) × 치명타");
add();
add("아래는 퍼크가 없을 때 캐릭터별 한 대의 피해다");
add();
const charIds = Object.keys(CONFIG.characters);
table(["캐릭터", "피해 배수", "한 대의 피해", "공격 간격(초)", "쉬지 않고 때릴 때 초당 피해"], charIds.map(function (id) {
  const c = CONFIG.characters[id];
  const hit = Math.round(CONFIG.weapon.baseDamage * c.damageMult);
  return [c.name, c.damageMult, hit, c.attackCooldown, num(hit / c.attackCooldown, 1)];
}));

add("## 5. 침식 제단 (탑 안, 침식 시간을 한 번 바치고 무작위 보상)");
add();
add("고칠 곳: `src/config.js`의 `altar`와 `xp.altarBase`. 한 방에서 한 번만 바칠 수 있고, 바치지 않고 지나가도 된다. 바치는 시간: " + CONFIG.altar.cost + "초");
add();
// 결과의 종류: 경험치(xp), 이동 속도 버프(speed), 무적 버프(invuln). 확률이 0인 결과(유물의 자리)는 표에서 뺍니다
const altarLive = CONFIG.altar.outcomes.filter(function (o) { return o.chance > 0; });
const altarXp = altarLive.filter(function (o) { return o.kind === "xp"; });
const altarXpChance = altarXp.reduce(function (sum, o) { return sum + o.chance; }, 0);
const altarAvg = altarXp.reduce(function (sum, o) { return sum + o.chance * o.mult; }, 0);
table(["받는 것", "확률"], altarLive.map(function (o) {
  let what = "경험치 " + Math.round(CONFIG.xp.altarBase * o.mult) + " (기준값 " + CONFIG.xp.altarBase + "의 " + o.mult + "배)";
  if (o.kind === "speed") what = "버프: 이동 속도 +" + o.amount + "%, " + o.seconds + "초";
  if (o.kind === "invuln") what = "버프: 무적 " + o.seconds + "초(맞아도 시간을 잃지 않음)";
  if (o.kind === "relic") what = "유물 하나(가지지 않은 것 가운데 무작위. 목록은 8번 표)";
  return [what, num(o.chance * 100, 1) + "%"];
}));
const altarRelicChance = altarLive.filter(function (o) { return o.kind === "relic"; }).reduce(function (sum, o) { return sum + o.chance; }, 0);
add("- 경험치가 나올 확률 " + num(altarXpChance * 100, 0) + "%, 버프가 나올 확률 " + num((1 - altarXpChance - altarRelicChance) * 100, 0) + "%, 유물이 나올 확률 " + num(altarRelicChance * 100, 0) + "%. 버프는 탑 안에서만 가고 탑을 나가면 사라진다");
add("- 한 번 바칠 때의 경험치 평균: 약 " + num(altarAvg * CONFIG.xp.altarBase, 0) + "(기준값의 약 " + num(altarAvg, 1) + "배. 경험치가 나왔을 때만 보면 약 " + num(altarAvg / altarXpChance * CONFIG.xp.altarBase, 0) + ")");
add("- 유물의 " + num(altarRelicChance * 100, 0) + "%는 경험치 네 칸에서 비율대로 덜어 낸 것이다(2026-11-27. 그전 30 / 22 / 12 / 6%. 버프 두 칸은 그대로). 유물을 전부 가졌으면 유물 칸이 빠지고 나머지끼리 비율대로 나눈다");
add();

add("## 6. 경험치와 레벨");
add();
add("**화폐는 시간 하나다(2026-11-27). 환금 재화(동 / 은 / 금)와 돈은 없앴다.** 몹, 황금 상자, 침식 제단은 경험치 구슬을 준다. 레벨은 능력치를 올리지 않고, 방을 끝냈을 때 오른 레벨 수만큼 퍼크 3택을 준다. 고칠 곳: `xp`");
add();
table(["구슬", "한 개의 경험치", "몹의 드랍 한 묶음의 평균 개수"], ORBS.map(function (o) { return [o.name, o.value, o.perBundle]; }));
add("- 한 묶음의 평균 경험치: " + num(bundleValue(), 2) + ". 개수의 정수 부분은 확정이고 소수 부분은 그 확률로 1개 더다. 층이 올라도 같다");
add("- 일반 몹은 " + CONFIG.enemy.types.melee.drops[0] + "묶음, 엘리트는 " + CONFIG.enemy.elite.drops[0] + " ~ " + CONFIG.enemy.elite.drops[1] + "묶음(`enemy.types`의 `drops`)");
add();

add("### 레벨 곡선");
add();
add("고칠 곳: `xp.levelCurve`. 레벨 n에서 n + 1로 오르는 데 필요한 경험치 = " + CONFIG.xp.levelCurve.base + " + " + CONFIG.xp.levelCurve.step + " × (n - 1)");
add();
const curveRows = [];
let curveTotal = 0;
for (let level = 1; level <= 10; level++) {
  curveTotal += xpToNext(level);
  curveRows.push([level + " → " + (level + 1), xpToNext(level), curveTotal, level + "번째"]);
}
table(["레벨", "필요한 경험치", "누적", "레벨업"], curveRows);

add("### 총량을 구슬로 바꾸기 (황금 상자, 침식 제단)");
add();
add("황금 상자와 침식 제단은 받을 경험치가 먼저 정해지고, 그 값을 구슬 세 가지로 바꿔서 쏟는다. 합계는 정확히 같다. 고칠 곳: `xp.change`");
add();
add("- " + ORBS[2].name + ": 총량의 " + num(CONFIG.xp.change.bigShare * 100, 0) + "%까지(한 개 값 단위로 내림)");
add("- " + ORBS[1].name + ": 남은 값. " + CONFIG.xp.change.breakMidFrom + "개 이상이면 하나를 " + ORBS[0].name + "로 푼다");
add("- " + ORBS[0].name + ": 그 나머지");
add();
const orbsText = function (counts) {
  const parts = [];
  for (let i = ORBS.length - 1; i >= 0; i--) if (counts[ORBS[i].id] > 0) parts.push(ORBS[i].name + " " + counts[ORBS[i].id]);
  return parts.join(" · ");
};
table(["황금 상자의 등급", "배수", "경험치(기준값 " + CONFIG.xp.chestBase + ")", "쏟는 구슬"], CONFIG.goldChest.grades.map(function (g) {
  const value = Math.round(CONFIG.xp.chestBase * g.rewardMult);
  return [g.name, g.rewardMult + "배", value, orbsText(makeOrbs(value))];
}));

add("## 7. 참고: 경험치가 얼마나 벌리는가");
add();
add("레벨 곡선과 기준값을 정할 때 견줘 볼 숫자다. 고칠 곳은 `xp`(구슬, 기준값, 레벨 곡선), `goldChest`(황금 상자의 등급), `altar`(제단의 확률), `enemy`(몹 수와 묶음 수)");
add();
const mobsAvg = (CONFIG.enemy.mobsPerRoom[0] + CONFIG.enemy.mobsPerRoom[1]) / 2;   // 층과 관계없이 일정(범위의 가운데)
const eliteAvg = (CONFIG.enemy.elite.drops[0] + CONFIG.enemy.elite.drops[1]) / 2;
const normalXp = bundleValue() * mobsAvg;
table(["방", "평균 경험치", "일반 전투 방의 몇 배", "그 밖에 주는 것"], [
  ["일반 전투", num(normalXp, 1), "1", "(몹 " + mobsAvg + "마리)"],
  ["엘리트 전투", num(normalXp + bundleValue() * eliteAvg, 1), num((normalXp + bundleValue() * eliteAvg) / normalXp, 1), "엘리트 3택 한 번(레어 이상)"],
  ["황금 상자", num(CONFIG.xp.chestBase * chestAvg, 1), num(CONFIG.xp.chestBase * chestAvg / normalXp, 1), "(등급에 따라 " + CONFIG.goldChest.grades.map(function (g) { return Math.round(CONFIG.xp.chestBase * g.rewardMult); }).join(" / ") + ")"],
  ["침식 제단(바쳤을 때)", num(altarAvg * CONFIG.xp.altarBase, 1), num(altarAvg * CONFIG.xp.altarBase / normalXp, 1), "시간 -" + CONFIG.altar.cost + "초. " + num((1 - altarXpChance) * 100, 0) + "%는 버프"],
]);
add("- 황금 상자: 끝까지 열었을 때의 평균은 기준값의 약 " + num(chestAvg, 1) + "배");
add("- 한 판의 방은 언제나 " + CONFIG.run.maxFloor + "개다(엘리트를 잡아도 층을 건너뛰지 않는다). 한 판의 어림은 `docs/DEVLOG.md`의 2026-11-27 항목");
add();

// ── 8. 정비소의 시간 상점과 유물(2026-11-27. B-2단계) ──
add("## 8. 정비소의 시간 상점과 유물");
add();
add("**화폐는 시간 하나다.** 정비소의 \"시간의 제단\" 하나에서 산다(2026-12-10. 그전에는 상인 둘): 퍼크 뽑기와 리롤, 퍼크 승급(등급 올리기), 유물 구입. 교체와 버리기는 창에서 뺐다(값은 설정에 남아 있다). 정비소에서는 시계에 남은 시간으로 사고, 쓰고 남은 시간이 보스전의 시간이다. 사고 나서도 시간이 남아야 살 수 있다. 판의 전체 시간: " + CONFIG.run.totalTime + "초(`run.totalTime`. 임시값). 고칠 곳: `src/config.js`의 `workshop`, `relics`");
add();
const shopPrices = CONFIG.workshop.prices;
table(["사는 것", "값", "규칙", "config.js의 이름"], [
  ["퍼크 뽑기", shopPrices.draw + "초", "버튼을 누를 때 낸다. 3택에서 반드시 하나를 고르고(고를 때는 무료) 상점 창으로 돌아온다. 등급 확률은 1번의 표", "`workshop.prices.draw`"],
  ["등급 올리기", shopPrices.upgrade + "초", "가진 퍼크 하나를 한 단계. 신화가 끝", "`workshop.prices.upgrade`"],
  ["교체", shopPrices.swap + "초", "가진 퍼크 하나를 버리고 같은 계열의 다른 퍼크 3택(그 퍼크 자신은 나오지 않는다)", "`workshop.prices.swap`"],
  ["리롤", shopPrices.reroll + "초", "정비소의 3택(뽑기, 교체)에서 3장을 다시 뽑는다. 횟수 제한 없음", "`workshop.prices.reroll`"],
  ["버리기", shopPrices.discard > 0 ? shopPrices.discard + "초" : "무료", "가진 퍼크 하나를 없앤다. 세트 진행도도 줄어든다. 되돌릴 수 없어서 한 번 더 묻는다", "`workshop.prices.discard`"],
  ["유물", "유물마다(아래 표)", "가지지 않은 정비소 유물을 전부 진열(" + CONFIG.workshop.relicSlots + "칸). 산 칸은 빈다", "`workshop.relicSlots`, `relics.list`의 `price`"],
]);
add();
add("유물이 바꾸는 값: **단골손님**이 있으면 위의 값과 유물의 값이 전부 내려간다(초 단위로 올림: " +
  ["draw", "upgrade", "swap", "reroll"].map(function (k) { return shopPrices[k] + " → " + discounted(shopPrices[k]); }).join(" / ") +
  "초). **무료 재추첨**이 있으면 리롤 처음 " + relicById("freeReroll").stats.freeRerolls + "번이 무료다");
add();
add("### 유물 (" + CONFIG.relics.list.length + "개. 값은 전부 임시값)");
add();
add("**유물은 판의 규칙을 바꾸는 것이다**(퍼크 = 어떻게 싸우나 / 유물 = 판의 규칙). 패시브이고 칸 제한이 없으며 같은 유물은 하나만 가진다. 등급은 없다. 시간을 늘리거나 되돌려 주는 유물은 없다. 고칠 곳: `relics.list`");
add();
add("묶음은 셋이다(얻는 곳). 시작 유물은 시작 로비의 유물 진열대에서 하나를 무료로 고르고(고르지 않아도 된다. 대문에 들어가기 전까지 바꿀 수 있다), 고른 유물은 그 판의 드랍에서 빠진다");
add();
table(["묶음", "이름", "효과", "정비소의 값", "id"], CONFIG.relics.list.map(function (r) {
  return [r.group.map(function (g) { return CONFIG.relics.groups[g]; }).join(" · "), r.name, plainEffect(r.text), r.price ? r.price + "초 → 단골손님 " + discounted(r.price) + "초" : "-", "`" + r.id + "`"];
}));
add();
table(["얻는 곳", "확률 / 값", "config.js의 이름"], [
  ["시작 로비의 유물 진열대", "무료. 시작 묶음(" + relicsOf("start").length + "개) 가운데 하나", "`relics.list`의 `group`에 `\"start\"`"],
  ["엘리트를 잡았을 때", num(CONFIG.rooms.eliteRelicChance * 100, 0) + "%(등반 중 묶음 " + relicsOf("climb").length + "개에서 가지지 않은 것 가운데 무작위. 바닥에 떨어지고 다가가면 얻는다. 줍지 않고 방을 나가면 놓친다)", "`rooms.eliteRelicChance`"],
  ["침식 제단", num(altarRelicChance * 100, 0) + "%(5번의 표. 등반 중 묶음에서)", "`altar.outcomes`의 `kind: \"relic\"`"],
  ["정비소의 시간의 제단", "유물마다의 값(시간). 정비소 묶음 " + relicsOf("shop").length + "개", "`relics.list`의 `price`"],
]);
add();
add("### 유물이 바꾸는 3택의 등급 확률");
add();
add("기본 가중치(1번의 표)에 유물의 값을 더한 뒤(0 아래로는 내려가지 않는다), \"레어 이상\"이 걸려 있으면 일반을 뺀다(레어 : 전설 : 신화의 비율은 그대로). 게임과 같은 함수(`perk.js`의 `rarityWeights`)로 계산한 값이다");
add();
const shiftCases = [
  ["기본", [], "level"],
  ["행운의 주사위", ["luckyDice"], "level"],
  ["유리 대포 또는 짧은 모래시계(레어 이상)", ["glassCannon"], "level"],
  ["유리 대포 + 짧은 모래시계(겹쳐도 한 번)", ["glassCannon", "shortGlass"], "level"],
  ["행운의 주사위 + 유리 대포", ["luckyDice", "glassCannon"], "level"],
  ["엘리트 3택: 기본", [], "elite"],
  ["엘리트 3택: 행운의 주사위", ["luckyDice"], "elite"],
  ["정비소의 3택: 연금술", ["alchemy"], "shop"],
  ["정비소의 3택: 행운의 주사위 + 연금술", ["luckyDice", "alchemy"], "shop"],
];
table(["경우(레벨업 3택. 따로 적은 것만 다른 3택)"].concat(GRADE_NAMES), shiftCases.map(function (c) {
  const kept = game.relics;
  game.relics = {};
  for (const id of c[1]) game.relics[id] = true;
  const weights = rarityWeights(c[2]);
  game.relics = kept;
  const total = weights.reduce(function (sum, w) { return sum + w; }, 0);
  return [c[0]].concat(weights.map(function (w) { return num(w / total * 100, 1) + "%"; }));
}));
add();

// ── 메모 칸: 이미 있는 파일에서 그대로 가져옵니다 ──
let memo = MEMO_MARK + " (여기부터는 다시 만들어도 지워지지 않는다)\n\n플레이하면서 고치고 싶은 숫자를 적어 두는 칸이다.\n\n- \n";
if (existsSync(outPath)) {
  const old = readFileSync(outPath, "utf8");
  const at = old.indexOf("\n" + MEMO_MARK);
  if (at >= 0) memo = old.slice(at + 1);
}

writeFileSync(outPath, lines.join("\n") + "\n" + memo, "utf8");
console.log("만들었습니다: docs/SHOP_DATA.md (선택지 " + base.perks.length + "개)");
