import { CONFIG } from "./config.js";
import { pickWeighted } from "./utils.js";
import { game, enemies } from "./state.js";

// ─────────────────────────────────────────────
// 퍼크(선택지): 가진 퍼크가 지금 얼마만큼의 효과를 내는지 계산합니다.
// 퍼크는 탑에서 레벨이 오를 때마다와 엘리트 방을 끝낼 때(무료 3택), 그리고 정비소의 상인에게서 시간으로 얻습니다
// (디렉터, 2026-11-27. B-1단계. 그전에는 전투 방을 깰 때마다 하나씩이었고 상인은 돈을 받았습니다).
// 효과는 탑의 몹, 엘리트, 보스, 허수아비에게 똑같이 발동합니다. 보스전에서만 동작하는 것은 집념 세트의 보호막(useFreeHit) 하나입니다
//
// 선택지 하나는 "조건(when) × 효과(stat 또는 area)"입니다. 목록은 CONFIG.base.perks에 한 줄씩 있습니다.
//   예) 배수진 = 조건 "남은 시간 20초 이하" × 효과 "공격력 +25%"
//
// 다른 파일은 선택지를 하나하나 알 필요가 없습니다. 두 가지만 합니다.
//   1) 수치가 필요할 때 getStat("haste")처럼 묻습니다. 가진 선택지 중 조건이 맞는 것만 합쳐서 돌려줍니다
//   2) 일이 일어나면 알립니다(공격함, 굴렀음, 피했음, 맞았음). 그러면 조건의 상태가 바뀝니다
// 그래서 새 선택지를 추가할 때는 config.js에 한 줄만 넣으면 되고, 이 파일과 전투 코드는 고치지 않습니다
// (새로운 종류의 조건이나 수치를 만들 때만 코드를 고칩니다)
//
// 가진 선택지는 game.perks에, 조건의 상태(몇 번째 공격인지, 버프 남은 시간 등)는 game.perkState에 있습니다
//
// 유물(디렉터, 2026-11-27. B-2단계의 틀 → 2026-11-29. D-3단계의 진짜 목록)도 이 파일이 계산합니다: **유물은 판의 규칙을 바꾸는 것**입니다(CONFIG.relics.list).
// 가진 유물은 game.relics에 있습니다({ 유물 id: true }). 칸 제한이 없고 같은 유물은 하나만 가집니다. 묶음은 셋입니다(시작 / 등반 중 / 정비소: 한 줄의 group).
//   수치로 된 효과(stats)는 퍼크와 같은 getStat에 더해집니다: 쓰는 쪽은 getStat("xpGain")처럼 묻습니다(경험치 progress.js, 몹 체력 enemy.js,
//     피격으로 잃는 시간과 비늘 조각 player.js, 침식 칸 erosion.js, 황금 상자 chest.js, 정비소의 값과 무료 리롤 shop.js)
//   3택을 바꾸는 효과(등급 가중치, 레어 이상, 카드 수, 가진 계열의 가중치)는 아래의 rarityWeights, choiceCount, rollChoices가 봅니다
//   시작 유물(퍼크를 가지고 시작, 전체 시간을 줄임)은 setStartRelic이 맡습니다
// 정비소의 "가진 퍼크 관리"(등급 올리기, 버리기, 교체)도 이 파일의 함수로 합니다(화면은 shop.js)
//
// 눈에 보이는 퍼크(디렉터, 2026-11-28. D-1단계): 마법 칼날, 연쇄 번개, 균열, 질주 베기, 흘리기, 시간 동결은 수치(stat)가 아니라 효과(effect)를 가집니다.
// 이 파일은 "그 효과를 가졌는지와 그 값"만 알려 줍니다(ownedEffect). 칼날을 날리고 번개를 튀기는 일은 magic.js와 combat.js가 합니다.
// 처형의 보스 쪽 효과와 시간 연소의 피해 증가는 수치(damage)라서 getStat에 그대로 더해집니다(조건 vsBoss, burning)
//
// 소환 계열(디렉터, 2026-11-28. D-2단계): 간판 퍼크 "그림자 펫"이 있어야 그 계열의 나머지가 3택에 나옵니다(families.summon.gate. 아래 canOffer).
// 이 파일은 펫이 몇 마리이고 얼마나 세게, 얼마나 자주 때리는지만 알려 줍니다(petLoadout). 펫을 움직이고 때리게 하는 것은 pet.js입니다
// ─────────────────────────────────────────────
const cfg = CONFIG.base;

export function perkById(id) {
  return cfg.perks.find(function (p) { return p.id === id; });
}

// ── 유물 ──

export function relicById(id) {
  return CONFIG.relics.list.find(function (r) { return r.id === id; });
}

// 가진 유물의 목록(얻은 차례대로)
export function ownedRelics() {
  return Object.keys(game.relics).map(relicById).filter(Boolean);
}

// group 묶음("start" 시작 / "climb" 등반 중 / "shop" 정비소)의 유물 목록(가졌는지와 관계없이)
export function relicsOf(group) {
  return CONFIG.relics.list.filter(function (r) { return r.group.indexOf(group) !== -1; });
}

// group 묶음에서 아직 가지지 않은 유물의 목록. exclude: 여기서도 빼고 싶은 유물 id들(바닥에 떨어져 있는 것)
//   **시작 유물로 고른 것은 가진 유물이라 여기서 빠집니다**(행운의 주사위, 금고 열쇠를 시작 유물로 골랐으면 그 판의 드랍에 나오지 않습니다)
export function availableRelics(group, exclude) {
  return relicsOf(group).filter(function (r) { return !game.relics[r.id] && !(exclude && exclude.indexOf(r.id) !== -1); });
}

// 등반 중 묶음에서 가지지 않은 유물 하나를 무작위로 고릅니다(없으면 null). 엘리트의 드랍과 침식 제단이 씁니다
export function randomRelic(exclude) {
  const pool = availableRelics("climb", exclude);
  return pool.length > 0 ? pool[Math.floor(Math.random() * pool.length)] : null;
}

// 유물을 가집니다. 이미 가졌거나 없는 유물이면 false.
//   from    얻은 자리. 세계 좌표 { x, y, z }(바닥에서 주웠을 때, 제단) 또는 화면 좌표 { sx, sy }(창에서 얻었을 때). 없으면 화면 한가운데.
//           HUD의 유물 줄로 날아가는 연출의 출발점입니다(그리는 것은 relicbar.js. 여기서는 알림만 game.relicPickups에 적어 둡니다)
//   source  얻은 곳("start" 시작 유물 / "elite" 엘리트 / "altar" 제단 / "shop" 정비소 / "dev" 개발자 모드). 결과 화면과 기록에 남깁니다
export function takeRelic(id, from, source) {
  if (!relicById(id) || game.relics[id]) return false;
  game.relics[id] = true;
  game.relicFrom[id] = source || "dev";
  game.relicPickups.push({ id: id, from: from || null });
  return true;
}

// ── 시작 유물(디렉터, 2026-11-29. D-3단계) ──
// 시작 로비의 유물 진열대에서 하나를 고릅니다(무료. 고르지 않아도 됩니다). 대문에 들어가기 전까지 바꿀 수 있습니다.
// 고르는 순간에 바로 가집니다: 유물 줄에 들어오고, 퍼크를 주는 유물이면 그 퍼크가 생기고(그림자 펫이 곁에 나타납니다),
// 전체 시간을 줄이는 유물이면 시계가 줄어든 값으로 바뀝니다. 바꾸면 그전 것의 효과를 걷어 냅니다
// (시작 로비에서는 다른 퍼크가 없고 시계가 가득이라 "처음 상태 + 지금 고른 것"으로 다시 맞추면 됩니다).

// 시작 유물로 고를 수 있는 목록
export function startRelics() {
  return relicsOf("start");
}

// 시작 유물을 id로 바꿉니다(null이면 고르지 않은 상태로). from: 유물 줄로 날아갈 출발점(takeRelic과 같음).
// 시작 로비 밖에서 부르면(개발자 모드) 유물만 바꿉니다: 그전 유물이 준 퍼크는 그대로 두고 시계도 건드리지 않습니다(새 유물이 주는 퍼크는 없으면 줍니다)
export function setStartRelic(id, from) {
  const inStartLobby = game.phase === "lobby" && game.lobbyStage === "start";
  const before = game.startRelic ? relicById(game.startRelic) : null;
  if (before) {
    delete game.relics[before.id];
    delete game.relicFrom[before.id];
    if (inStartLobby && before.startPerk) delete game.perks[before.startPerk];
  }
  game.startRelic = null;
  const relic = id ? relicById(id) : null;
  if (relic && relic.group.indexOf("start") !== -1 && takeRelic(relic.id, from, "start")) {
    game.startRelic = relic.id;
    // 가지고 시작하는 퍼크: 일반 등급. 레벨업으로 얻은 것과 똑같은 기록입니다(정비소에서 등급을 올리거나 버릴 수 있습니다). "고른 퍼크 수"에는 세지 않습니다
    if (relic.startPerk && !game.perks[relic.startPerk]) takePerk(perkById(relic.startPerk), 0);
  }
  if (inStartLobby) {
    game.timeMax = runTotalTime();
    game.time = game.timeMax;
  }
}

// 이번 판의 전체 시간(초): CONFIG.run.totalTime에서 시작 유물이 줄이는 만큼을 뺀 값(짧은 모래시계)
export function runTotalTime() {
  let total = CONFIG.run.totalTime;
  for (const relic of ownedRelics()) total -= relic.timeCut || 0;
  return total;
}

// ── 유물이 바꾸는 3택과 정비소의 규칙 ──

// kind 3택("level" 레벨업 / "elite" 엘리트 / "shop" 정비소의 뽑기와 교체)의 등급 가중치 [일반, 레어, 전설, 신화].
// 기본값(레벨업과 정비소 = base.rarities, 엘리트 = rooms.eliteRarities)에 가진 유물의 rarityShift를 더하고(여럿이면 합. 0 아래로는 내려가지 않습니다),
// "레어 이상"(rareOnly)이 하나라도 걸려 있으면 일반의 가중치를 0으로 합니다(레어 : 전설 : 신화의 비율은 그대로. 여러 유물이 걸어도 결과는 같습니다)
export function rarityWeights(kind) {
  const weights = kind === "elite" ? CONFIG.rooms.eliteRarities.slice() : cfg.rarities.map(function (r) { return r.weight; });
  let rareOnly = false;
  for (const relic of ownedRelics()) {
    if (relic.rarityShift && relic.shiftAt.indexOf(kind) !== -1) {
      for (let i = 0; i < weights.length; i++) weights[i] += relic.rarityShift[i] || 0;
    }
    if (relic.rareOnly && relic.rareOnly.indexOf(kind) !== -1) rareOnly = true;
  }
  for (let i = 0; i < weights.length; i++) weights[i] = Math.max(0, weights[i]);
  if (rareOnly) weights[0] = 0;
  return weights;
}

// kind 3택에 나오는 카드의 수(기본 base.choices장. 넓은 시야: 레벨업 3택이 4장)
export function choiceCount(kind) {
  let count = cfg.choices;
  for (const relic of ownedRelics()) if (relic.choices && relic.choices[kind]) count = Math.max(count, relic.choices[kind]);
  return count;
}

// 3택에서 perk가 뽑힐 가중치의 배수(한 방향: 이미 가진 계열의 퍼크가 2배)
function familyWeight(perk) {
  let mult = 1;
  if (!perk.family || familyCount(perk.family) === 0) return mult;
  for (const relic of ownedRelics()) if (relic.familyWeight) mult *= relic.familyWeight;
  return mult;
}

// 정비소의 값(초)에 단골손님의 할인을 넣은 값. 초 단위로 올립니다(3초의 20% 할인은 2.4 → 3초: 그대로)
export function workshopPrice(seconds) {
  const cut = Math.min(100, getStat("priceCut"));
  return Math.ceil(seconds * (1 - cut / 100) - 1e-9);
}

// 정비소에 남은 무료 리롤의 수(무료 재추첨)
export function freeRerollsLeft() {
  return Math.max(0, getStat("freeRerolls") - game.freeRerollsUsed);
}

// 용의 비늘 조각이 앞으로 막아 줄 횟수
export function scaleBlocksLeft() {
  return Math.max(0, getStat("bossBlocks") - game.scaleUsed);
}

// ── 설명 문구 ──

// 조건만 짧게 글로 바꿉니다(데이터 시트의 "조건" 칸용. 화면의 효과문은 아래 perkEffect가 만듭니다). 예: "남은 시간 20초 이하일 때"
export function conditionText(perk) {
  const d = perk.duration;
  if (perk.when === "always") return "항상";
  if (perk.when === "onHit") return "적중할 때마다";
  if (perk.when === "third") return "세 번째 공격마다";
  if (perk.when === "afterRoll") return "구르기 직후 첫 공격";
  if (perk.when === "onDodge") return d ? "무적으로 피하면 " + d + "초간" : perk.effect === "stun" ? "무적으로 피하면" : "무적으로 피한 자리에";
  if (perk.when === "lowTime") return "남은 시간 " + cfg.lowTime + "초 이하일 때";
  if (perk.when === "bossGap") return "적이 빈틈일 때";
  if (perk.when === "onHurt") return "맞으면 " + d + "초간";
  if (perk.when === "onAttack") return "공격할 때마다";
  if (perk.when === "onHitChance") return "적중할 때 " + perk.chance + "% 확률로";
  if (perk.when === "onCrit") return "치명타가 나면";
  if (perk.when === "onRollPath") return "구르는 경로의 적에게";
  if (perk.when === "onKill") return "적을 처치할 때마다";
  if (perk.when === "vsBoss") return "보스에게(몹과 엘리트는 처형)";
  if (perk.when === "burning") return "남은 시간 " + cfg.lowTime + "초보다 많을 때 공격마다";
  if (perk.when === "pet") return perk.effect === "guard" ? "맞을 때(나와 있는 펫이 있으면)" : "가지고 있는 동안";
  if (perk.when === "linked") return "내가 때린 적에게(펫의 피해)";
  if (perk.when === "marked") return "펫이 때린 적에게(내 공격의 피해)";
  return "";
}

// ── 효과문(디렉터, 2026-11-22) ──
// 데이터의 효과문에는 표시가 들어 있습니다: [키워드], <수치>, 그리고 채울 자리 {v} {x} {d} {low}(config.js의 perks 설명).

// 효과문의 자리를 채웁니다(표시는 그대로 남습니다). value: 수치(등급의 값이나, 여러 번 고른 "항상" 선택지의 합)
//   {e}는 그 등급의 executeAt(처형의 기준 체력)입니다: 등급을 따로 받지 않으므로 values에서 value의 자리를 찾아 같은 자리의 값을 씁니다.
//   그 밖의 {이름}은 그 선택지에 적힌 같은 이름의 값으로 채웁니다({chance}, {targets}, {delay}, {radius}, {cap}, {cost}. 2026-11-28)
export function perkEffect(perk, value) {
  return perk.text
    .replace("{v}", value)
    .replace("{x}", Math.round(value) / 100)
    .replace("{d}", perk.duration)
    .replace("{low}", cfg.lowTime)
    .replace("{e}", perk.executeAt ? perk.executeAt[Math.max(0, perk.values.indexOf(value))] : "")
    .replace("{bonus}", perk.bonus ? perk.bonus.value : "")
    .replace("{petMax}", CONFIG.pet.max)
    // 시간 연소가 시간을 쓰는 간격은 캐릭터마다 다릅니다(쌍검은 공격 2번에 한 번). 지금 캐릭터의 것으로 적습니다
    .replace("{per}", burnEvery() > 1 ? "공격 " + burnEvery() + "번마다" : "공격마다")
    .replace(/\{(\w+)\}/g, function (whole, key) { return perk[key] === undefined ? whole : perk[key]; });
}

// 표시를 뗀 보통 글(알림, 데이터 시트, 색을 못 쓰는 자리)
export function plainEffect(marked) {
  return marked.replace(/[\[\]<>]/g, "");
}

// 표시를 HTML로: 키워드는 <b class="kw" data-kw="용어">, 수치는 <b class="num">. 색과 밑줄, 툴팁은 쓰는 쪽의 스타일과 코드가 맡습니다
export function effectHtml(marked) {
  // 수치를 먼저 바꿉니다(키워드를 먼저 바꾸면 그 태그의 꺾쇠가 수치의 표시로 읽힙니다)
  return marked
    .replace(/<([^<>]+)>/g, "$1")
    .replace(/\[([^\]]+)\]/g, '<b class="kw" data-kw="$1">$1</b>')
    .replace(//g, '<b class="num">')
    .replace(//g, "</b>");
}

// 선택지의 rarity 등급의 효과문(보통 글). 예: "빈틈인 적에게 피해 +20%"
export function describePerk(perk, rarity) {
  return plainEffect(perkEffect(perk, perk.values[rarity]));
}

// ── 뽑기와 획득 ──

// 이 선택지가 rarity 등급으로 뽑기에 나올 수 있는지.
//   "항상" 선택지: 몇 번이든 나옵니다. 다만 합친 값이 상한(statCaps)에 닿았으면 골라도 소용없으므로 나오지 않습니다
//                  (예: 공격 간격 감소가 이미 70%면 "빠른 손"은 더 나오지 않음)
//   조건이 붙은 선택지: 하나만 가지므로, 가진 것보다 높은 등급일 때만 나옵니다
//   계열의 문(families의 gate. 2026-11-28): 그 계열의 간판 퍼크를 가지기 전에는 같은 계열의 다른 퍼크가 나오지 않습니다(소환: 그림자 펫이 없으면 나머지는 효과가 없습니다)
//   무리: 펫이 최대 수(pet.max)가 되면 더 나오지 않습니다(그림자 펫 1 + 무리 pet.max - 1번)
function canOffer(perk, rarity) {
  const gate = cfg.families[perk.family].gate;
  if (gate && gate !== perk.id && !game.perks[gate]) return false;
  const owned = game.perks[perk.id];
  if (!owned) return true;
  if (perk.effect === "pack" && owned.picks >= CONFIG.pet.max - 1) return false;
  if (perk.when === "always") {
    const cap = cfg.statCaps[perk.stat];
    return cap === undefined || owned.total < cap;
  }
  return rarity > owned.rarity;
}

// 선택지 3개를 뽑습니다. [{ perk, rarity }, ...]
// 칸마다 등급을 먼저 뽑고, 그 등급으로 나올 수 있는 선택지 중 하나를 고릅니다. 같은 선택지가 두 칸에 나오지는 않습니다
//   weights  등급마다의 가중치 배열(등급 차례: 일반, 레어, 전설, 신화). 주지 않으면 base.rarities의 weight를 씁니다.
//            엘리트 3택이 "일반은 나오지 않고 레어 이상이 더 자주"로 뽑을 때 줍니다(CONFIG.rooms.eliteRarities. 2026-11-27)
//   only     나올 수 있는 선택지를 거르는 함수(선택지 → true / false). 주지 않으면 전부.
//            정비소의 교체가 "같은 계열의 다른 퍼크"만 뽑을 때 줍니다(2026-11-27. B-2단계)
//   count  카드의 수(주지 않으면 base.choices장)
export function rollChoices(weights, only, count) {
  const want = count || cfg.choices;
  const choices = [];
  const grades = cfg.rarities
    .map(function (r, index) { return { index: index, weight: weights ? weights[index] || 0 : r.weight }; })
    .filter(function (g) { return g.weight > 0; });
  if (grades.length === 0) return choices;
  // 나올 수 있는 선택지가 없는 등급이 뽑히면 다시 뽑습니다. tries는 혹시라도 끝없이 도는 것을 막는 안전장치
  for (let tries = 0; choices.length < want && tries < 200; tries++) {
    const rarity = pickWeighted(grades).index;
    const pool = [];
    for (const perk of cfg.perks) {
      const taken = choices.some(function (c) { return c.perk === perk; });
      // 가중치: 유물 "한 방향"이 있으면 이미 가진 계열의 퍼크가 2배로 잘 나옵니다
      if (!taken && (!only || only(perk)) && canOffer(perk, rarity)) pool.push({ perk: perk, weight: (perk.weight || 1) * familyWeight(perk) });
    }
    if (pool.length > 0) choices.push({ perk: pickWeighted(pool).perk, rarity: rarity });
  }
  return choices;
}

// 선택지를 가집니다.
//   "항상" 선택지: 고를 때마다 수치를 더합니다(합산)
//   조건이 붙은 선택지: 하나만 가지므로 새 등급의 수치로 바꿉니다(교체)
// 가진 선택지 하나의 기록: { rarity 가장 높은 등급, total 수치의 합, picks 고른 횟수, each 고른 것마다의 등급 [0, 1, …] }
//   each(2026-11-27. B-2단계): "항상" 선택지를 여러 번 골랐을 때 한 번 한 번의 등급을 따로 적어 둡니다(그전에는 합과 횟수만 있었습니다).
//   정비소에서 그 가운데 하나만 등급을 올리거나 버릴 수 있게 하려는 것입니다. total은 언제나 each의 등급 값들의 합이고, picks는 each의 길이입니다.
//   조건이 붙은 선택지는 each가 한 칸입니다
export function takePerk(perk, rarity) {
  const value = perk.values[rarity];
  const owned = game.perks[perk.id];
  if (owned && perk.when === "always") {
    owned.each.push(rarity);
    owned.total += value;
    owned.picks += 1;
    owned.rarity = Math.max(owned.rarity, rarity);
  } else {
    game.perks[perk.id] = { rarity: rarity, total: value, picks: 1, each: [rarity] };
  }
}

// ── 가진 퍼크 관리(정비소의 시간 상점. 디렉터, 2026-11-27. B-2단계) ──
// 화면과 값(시간)은 shop.js가 맡고, 여기서는 가진 퍼크의 기록만 바꿉니다.
// "가진 것 하나"(아래의 entry)는 고른 한 번을 뜻합니다: "항상" 선택지를 세 번 골랐으면 셋이 따로따로입니다

// each의 값들로 합(total), 횟수(picks), 가장 높은 등급(rarity)을 다시 맞춥니다
function recount(perk, owned) {
  let total = 0;
  let top = 0;
  for (const rarity of owned.each) {
    total += perk.values[rarity];
    top = Math.max(top, rarity);
  }
  // 소수 값(공격 거리 0.3칸 등)을 더하다 생기는 긴 꼬리를 정리합니다
  owned.total = Math.round(total * 1000) / 1000;
  owned.picks = owned.each.length;
  owned.rarity = top;
}

// 가진 것 전부를 하나씩 풀어 놓은 목록. [{ perk, index 그 퍼크의 each에서의 번호, rarity 그 한 번의 등급 }, …]. 차례는 CONFIG.base.perks 그대로
export function ownedEntries() {
  const list = [];
  for (const perk of cfg.perks) {
    const owned = game.perks[perk.id];
    if (!owned) continue;
    owned.each.forEach(function (rarity, index) { list.push({ perk: perk, index: index, rarity: rarity }); });
  }
  return list;
}

// 그 하나의 등급을 올릴 수 없는 이유. 올릴 수 있으면 "". "max" 신화가 끝 / "cap" 합친 값이 이미 상한이라 올려도 소용없음 / "none" 가진 것이 아님
export function upgradeBlock(perkId, index) {
  const perk = perkById(perkId);
  const owned = game.perks[perkId];
  if (!perk || !owned || owned.each[index] === undefined) return "none";
  if (owned.each[index] >= cfg.rarities.length - 1) return "max";
  const cap = cfg.statCaps[perk.stat];
  if (cap !== undefined && owned.total >= cap) return "cap";
  return "";
}

// 그 하나의 등급을 한 단계 올립니다. 값은 그 퍼크의 다음 등급 값으로 바뀝니다("항상" 선택지는 그 하나의 몫만 바뀌어 합이 그만큼 늡니다). 올렸으면 새 등급, 못 올렸으면 -1
export function upgradeEntry(perkId, index) {
  if (upgradeBlock(perkId, index) !== "") return -1;
  const perk = perkById(perkId);
  const owned = game.perks[perkId];
  owned.each[index] += 1;
  recount(perk, owned);
  return owned.each[index];
}

// 그 하나를 버립니다. 세트 진행도(familyCount)도 그만큼 줄어듭니다. 버렸으면 true
export function discardEntry(perkId, index) {
  const perk = perkById(perkId);
  const owned = game.perks[perkId];
  if (!perk || !owned || owned.each[index] === undefined) return false;
  owned.each.splice(index, 1);
  if (owned.each.length === 0) {
    delete game.perks[perkId];
    delete game.perkState.buffs[perkId];   // 그 퍼크의 시간제 효과가 켜져 있었다면 같이 끕니다
    if (perk.effect === "freeze") game.freeze = 0;   // 시간 동결을 버리면 남은 정지 시간도 사라집니다
  } else {
    recount(perk, owned);
  }
  return true;
}

// 교체: perkId를 버렸을 때 같은 계열에서 대신 나올 수 있는 퍼크가 있는지(그 퍼크 자신은 빼고). shop.js가 시간을 받기 전에 확인합니다
// 계열의 문을 여는 퍼크(그림자 펫)는 교체할 수 없습니다(디렉터, 2026-11-28): 바꾸면 같은 계열의 다른 퍼크가 나오는데 펫이 없으면 쓸모가 없습니다. 버리기는 됩니다
export function canReplace(perkId) {
  const perk = perkById(perkId);
  if (!perk || isGate(perkId)) return false;
  return cfg.perks.some(function (other) {
    if (other.family !== perk.family || other.id === perkId) return false;
    return cfg.rarities.some(function (r, rarity) { return r.weight > 0 && canOffer(other, rarity); });
  });
}

// 그 퍼크가 제 계열의 문을 여는 퍼크인지(families의 gate. 소환의 그림자 펫)
export function isGate(perkId) {
  const perk = perkById(perkId);
  return !!perk && cfg.families[perk.family].gate === perkId;
}

// ── 계열 ──

// 그 계열의 선택지를 몇 개 가졌는지. 등급과 상관없이 고른 선택지 하나를 1개로 셉니다
export function familyCount(family) {
  let count = 0;
  for (const id in game.perks) {
    if (perkById(id).family === family) count += game.perks[id].picks;
  }
  return count;
}

// ── 세트 보너스 (3개·6개 두 단계. 디렉터, 2026-11-22) ──
// 계열마다 CONFIG.base.families의 tiers에 단계가 적혀 있습니다: [{ count: 3, … }, { count: 6, … }].
// 같은 계열을 count개 모으면 그 단계가 열리고, 마지막 단계(6개)에서 멈춥니다(더 모아도 세트 효과는 늘지 않습니다).
// 아래 "…At" 함수 둘은 개수를 받아 계산만 합니다(게임 상태를 읽지 않음). 시뮬레이터(tools/simulate.mjs)도 이 둘을 씁니다

// 개수가 count일 때 그 계열의 세트 단계가 몇 개 열렸는지 (0, 1, 2)
export function tiersReachedAt(family, count) {
  let reached = 0;
  for (const tier of cfg.families[family].tiers) if (count >= tier.count) reached += 1;
  return reached;
}

// 개수가 count일 때 세트 보너스의 값 하나. 열린 단계 가운데 그 값(key)을 가진 가장 높은 단계의 것을 돌려주고, 없으면 fallback.
// 예: setValueAt("grit", 6, "freeHits", 0) → 3 (1단계의 1이 아니라 2단계의 3)
export function setValueAt(family, count, key, fallback) {
  const tiers = cfg.families[family].tiers;
  for (let i = tiersReachedAt(family, count) - 1; i >= 0; i--) {
    if (tiers[i][key] !== undefined) return tiers[i][key];
  }
  return fallback;
}

// 지금 가진 선택지로 그 계열의 세트 단계가 몇 개 열렸는지
export function familyTier(family) {
  return tiersReachedAt(family, familyCount(family));
}

// 지금 가진 선택지로 세트 보너스의 값 하나. 전투 코드는 이렇게 묻습니다: setValue("heavy", "critMult", 기본 배수)
export function setValue(family, key, fallback) {
  return setValueAt(family, familyCount(family), key, fallback);
}

// 화면에 보여 줄 세트 진행도. { count 가진 개수(마지막 단계의 개수까지만), need 다음 단계의 개수(다 열었으면 마지막 단계), tier 열린 단계 수, full 다 열었는지 }
// 예: 2개 → 2/3, 4개 → 4/6, 7개 → 6/6
export function familyProgress(family) {
  const tiers = cfg.families[family].tiers;
  const count = familyCount(family);
  const tier = tiersReachedAt(family, count);
  const full = tier >= tiers.length;
  const last = tiers[tiers.length - 1].count;
  return { count: Math.min(count, last), need: full ? last : tiers[tier].count, tier: tier, full: full };
}

// 집념 세트: 보스전에서 처음 맞는 몇 대는 시간을 잃지 않습니다(1단계 한 대, 2단계 세 대).
// **보스전에서만 동작합니다.** 탑에서도 퍼크가 발동하게 바꾼 뒤(2026-11-24)에도 이것은 정의를 그대로 두었습니다(디렉터: 보스전 전용 효과는 그대로 두고 목록만 보고)
// 맞았을 때 호출합니다. 이번 피격을 시간 손실 없이 넘길 수 있으면 true를 돌려주고 한 번 쓴 것으로 셉니다
export function useFreeHit() {
  if (game.phase !== "boss") return false;
  if (game.perkState.freeHitsUsed >= setValue("grit", "freeHits", 0)) return false;
  game.perkState.freeHitsUsed += 1;
  return true;
}

// ── 조건 ──

// "적이 빈틈일 때"(when: "bossGap". 디렉터, 2026-11-24: 보스만이 아니라 모든 적). 빈틈 = 그 적이 공격을 끝낸 직후의 상태(적 항목의 gap. enemy.js가 켜고 끕니다.
// 정비소의 허수아비는 lobby.js가 보스의 빈틈을 흉내 내 켜고 끕니다).
//   target을 주면 그 적이 빈틈인지: 한 대의 피해처럼 맞은 적마다 따지는 수치("빈틈 노리기". combat.js가 맞은 적을 넘깁니다)
//   target이 없으면 방 안의 적 가운데 하나라도 빈틈인지: 공격 간격처럼 상대를 가릴 수 없는 수치("몰아치기")
// (그전에는 bossFoe()라는 함수가 "보스전의 보스나 로비의 허수아비" 하나만 돌려줬고, 탑의 몹에게는 발동하지 않았습니다)
function gapActive(target) {
  if (target) return target.gap === true;
  return enemies.some(function (e) { return e.gap === true; });
}

// 지금 캐릭터에게 "시간 연소"가 공격 몇 번에 한 번 시간을 쓰는지(캐릭터 설정의 burnEvery. 적지 않았으면 공격마다 = 1. 쌍검은 2: 디렉터, 2026-11-28)
export function burnEvery() {
  const character = CONFIG.characters[game.character];
  return (character && character.burnEvery) || 1;
}

// "시간 연소"가 지금 타고 있는지(디렉터, 2026-11-28): 싸우는 중이고, 방에 적이 있고, 남은 시간이 lowTime초보다 많을 때.
// 이때만 휘두를 때마다 시간을 쓰고(combat.js) 피해가 늡니다. 남은 시간이 lowTime초 이하가 되면 소모와 피해 증가가 같이 멈춥니다.
// 방에 적이 없을 때(방을 끝낸 뒤, 상자 방, 제단 방)와 구슬을 받는 동안, 정비소에서도 멈춥니다: 때릴 적이 없는데 시간만 타지 않게
export function burnActive() {
  const fighting = game.phase === "farming" || game.phase === "boss";
  return fighting && !game.settling && enemies.length > 0 && game.time > cfg.lowTime && !!ownedEffect("burn");
}

// 지금 이 선택지의 조건이 맞는지. 맞으면 1, 아니면 0을 돌려줍니다.
// 누적되는 선택지(onHit)는 지금 쌓인 횟수를 돌려줍니다. 그래서 "수치 × 이 값"이 지금의 효과입니다
//   target  이 수치를 적용할 적(없으면 null). 빈틈 조건과 유물의 "체력이 가득한 적" 조건이 이 값을 봅니다
//   fx      휘두르기가 아니라 퍼크 효과(마법 칼날, 번개, 균열, 질주 베기)의 피해를 계산하는 중인지. 그때는 "휘두르기 한 번"에 묶인 조건
//           (세 번째 공격마다, 구르기 직후 첫 공격)을 켜지 않습니다: 그 조건들은 휘두르기가 끝날 때 꺼지는데, 칼날은 그 뒤에 맞기도 하고
//           구르는 도중의 질주 베기가 "구르기 직후 첫 공격"을 쓰지도 않고 여러 번 받게 되기 때문입니다.
//           "pet"이면 펫의 피해입니다(2026-11-28): 위에 더해 "표식"(내 공격에만 듣는 것)과 "시간 연소"(내 휘두르기가 시간을 쓰는 대가)를 켜지 않고, "연계"는 이때만 켭니다
// (유물도 같은 모양의 항목이라 이 함수로 판정합니다)
function activeAmount(perk, target, fx) {
  const ps = game.perkState;
  const buffOn = ps.buffs[perk.id] > 0 ? 1 : 0;   // 시간제 효과가 켜져 있는지
  const fighting = game.phase === "farming" || game.phase === "boss";

  if (perk.when === "always") return 1;
  if (perk.when === "onHit") return Math.min(ps.stacks, perk.stacks);
  if (perk.when === "third") return ps.third && !fx ? 1 : 0;
  if (perk.when === "afterRoll") return ps.rollReady && !fx ? 1 : 0;
  if (perk.when === "onDodge") return buffOn;
  if (perk.when === "onHurt") return buffOn;
  if (perk.when === "lowTime") return fighting && game.time <= cfg.lowTime ? 1 : 0;
  if (perk.when === "bossGap") return gapActive(target) ? 1 : 0;
  // 처형의 보스 쪽 효과: 맞는 적이 보스면 언제나(디렉터, 2026-11-28: 보스는 처형되지 않고 대신 추가 피해). 몹과 엘리트는 피해 증가가 아니라 처형입니다(executeLine)
  if (perk.when === "vsBoss") return target && target.kind === "boss" ? 1 : 0;
  // 시간 연소: 타고 있는 동안(펫의 피해에는 듣지 않습니다)
  if (perk.when === "burning") return burnActive() && fx !== "pet" ? 1 : 0;
  // 소환 계열: 연계 = 내가 방금 때린 적에게 펫의 피해 / 표식 = 펫이 방금 때린 적에게 내 공격의 피해(pet.js가 적에게 남은 시간을 적어 둡니다)
  if (perk.when === "linked") return target && target.linkLeft > 0 && fx === "pet" ? 1 : 0;
  if (perk.when === "marked") return target && target.markLeft > 0 && fx !== "pet" ? 1 : 0;
  return 0;
}

// ── 눈에 보이는 퍼크의 효과(2026-11-28) ──

// name 효과를 가진 퍼크를 가졌으면 { perk, value 그 등급의 값, rarity }, 아니면 null. 효과의 퍼크는 하나만 가지므로 값은 가진 등급의 값입니다
export function ownedEffect(name) {
  for (const id in game.perks) {
    const perk = perkById(id);
    if (perk.effect === name) return { perk: perk, value: perk.values[game.perks[id].rarity], rarity: game.perks[id].rarity };
  }
  return null;
}

// 처형의 기준: 이 적의 체력이 이 값 이하가 되면 그 자리에서 처치됩니다. 처형되지 않는 적이거나 퍼크가 없으면 0.
// 보스(대신 피해 증가)와 허수아비(죽지 않는 표적)는 처형되지 않습니다
export function executeLine(target) {
  const owned = ownedEffect("execute");
  if (!owned || target.kind === "boss" || target.kind === "dummy") return 0;
  return target.maxHp * owned.perk.executeAt[owned.rarity] / 100;
}

// 그림자 펫(2026-11-28. D-2단계): 지금 펫이 몇 마리이고 어떻게 싸우는지. 그림자 펫이 없으면 null(무리, 맹공 등을 가졌어도 펫이 없으면 아무 일도 없습니다)
//   count 마리 수(그림자 펫 1 + 무리를 고른 횟수. pet.max까지) / percent 한 번의 공격 피해(공격력의 %) / interval 공격 간격(초. 맹공만큼 짧아짐)
//   boost 세트 3개의 크기·피해 증가(%. 없으면 0) / blast 세트 6개의 폭발 { percent, radius }(없으면 null)
// 펫의 피해 증가(무리, 연계, 세트 3개)는 적마다 다를 수 있어서 여기 넣지 않고 combat.js의 petStrike가 getStat("petDamage", 적)으로 묻습니다
export function petLoadout() {
  const owned = ownedEffect("pet");
  if (!owned) return null;
  const pack = game.perks.pack;
  const blast = setValue("summon", "petBlast", 0);
  return {
    count: Math.min(CONFIG.pet.max, 1 + (pack ? pack.picks : 0)),
    percent: owned.value,
    interval: owned.perk.interval * (1 - getStat("petHaste") / 100),
    boost: setValue("summon", "petBoost", 0),
    blast: blast > 0 ? { percent: blast, radius: setValue("summon", "petBlastRadius", 0) } : null,
  };
}

// 마법 칼날: 한 번 휘두를 때 나가는 칼날의 수와 관통 여부(연타 세트로 늘어납니다). 퍼크가 없으면 null
export function bladeLoadout() {
  const owned = ownedEffect("blade");
  if (!owned) return null;
  return { percent: owned.value, count: setValue("combo", "blades", 1), pierce: setValue("combo", "bladePierce", false) };
}

// ── 수치 ──

// 가진 선택지 가운데 지금 조건이 맞는 것들이 stat 수치를 얼마나 바꾸는지 합쳐서 돌려줍니다.
// 예: getStat("haste")가 25면 "공격 간격 -25%". CONFIG.base.statCaps에 상한이 있으면 그 값을 넘지 않습니다
//   target  그 수치를 적용할 적(선택). 한 대의 피해를 맞은 적마다 계산할 때 넘깁니다: getStat("damage", 적). "빈틈인 적에게"가 그 적에게만 붙습니다
//   fx      퍼크 효과의 피해를 계산하는 중이면 true, 펫의 피해면 "pet"(위 activeAmount의 설명. combat.js의 strike와 petStrike가 넘깁니다)
export function getStat(stat, target, fx) {
  let sum = 0;
  for (const id in game.perks) {
    const perk = perkById(id);
    const owned = game.perks[id];
    if (perk.stat === stat) sum += owned.total * activeAmount(perk, target || null, fx || false);
    // 가지고 있는 동안 언제나 더해지는 수치(bonus. 등급과 관계없음): 균열의 치명타 확률 +10
    if (perk.bonus && perk.bonus.stat === stat) sum += perk.bonus.value;
  }
  // 가진 유물의 수치(stats): 가지고 있는 동안 언제나 더해집니다(2026-11-29. D-3단계. 같은 수치를 가진 유물이 둘이면 합)
  for (const id in game.relics) {
    const relic = relicById(id);
    if (relic && relic.stats && relic.stats[stat] !== undefined) sum += relic.stats[stat];
  }
  const cap = cfg.statCaps[stat];
  return cap === undefined ? sum : Math.min(sum, cap);
}

// 가진 선택지 가운데 조건이 when인 범위 피해들. [{ radius 반지름, percent 공격력의 몇 % }, ...]
export function ownedAreas(when) {
  const list = [];
  for (const id in game.perks) {
    const perk = perkById(id);
    if (perk.when === when && perk.area) list.push({ radius: perk.area, percent: game.perks[id].total });
  }
  return list;
}

// ── 일어난 일 알림 ──
// 전투 코드가 "무슨 일이 일어났다"만 알리면, 여기서 조건의 상태를 바꿉니다

// when 조건의 시간제 선택지를 가지고 있으면 그 지속 시간을 (다시) 채웁니다
function startBuffs(when) {
  for (const id in game.perks) {
    const perk = perkById(id);
    if (perk.when === when && perk.duration) game.perkState.buffs[id] = perk.duration;
  }
}

// 공격을 시작할 때: 몇 번째 공격인지 세고, 세 번째마다 third를 켭니다. 이번이 세 번째 공격인지를 돌려줍니다
export function onAttackStart() {
  const ps = game.perkState;
  ps.attackCount += 1;
  ps.third = ps.attackCount % 3 === 0;
  return ps.third;
}

// 공격 판정이 끝났을 때. hitAny: 무엇이든 맞았는지
export function onAttackEnd(hitAny) {
  const ps = game.perkState;
  ps.third = false;
  ps.rollReady = false;           // "구르기 직후 첫 공격"은 이 공격으로 끝
  if (hitAny) {
    ps.stacks += 1;               // 적중 누적 (쓸 때 선택지의 최대 횟수로 자름)
    ps.stackTimer = cfg.stackResetTime;
  }
}

// 구르기를 시작했을 때
export function onRoll() {
  game.perkState.rollReady = true;
}

// 적을 처치했을 때(combat.js). 시간 동결: 시계가 멈춰 있을 시간을 더합니다. 남은 정지 시간에 이어서 더하되 한 번에 cap초까지만 쌓입니다
// (멈춤일 뿐입니다. 시간이 늘거나 돌아오지 않습니다. 정지 시간을 쓰는 것은 timer.js의 updateTimer)
export function onKill() {
  const freeze = ownedEffect("freeze");
  if (freeze) game.freeze = Math.min(freeze.perk.cap, game.freeze + freeze.value);
}

// 무적 구르기로 공격을 피했을 때. (x, z)는 피한 자리
export function onDodge(x, z) {
  startBuffs("onDodge");
  // 피한 자리의 범위 피해(잔영)는 적에게 피해를 주는 일이라 전투 코드(combat.js)가 합니다. 여기서는 자리만 적어 둡니다
  game.perkState.dodgeSpots.push({ x: x, z: z });
}

// 맞았을 때
export function onHurt() {
  startBuffs("onHurt");
  game.perkState.stacks = 0;      // 맞으면 적중 누적이 초기화
}

// 매 프레임 호출: 시간제 효과의 남은 시간을 줄이고, 오래 못 때렸으면 누적을 초기화합니다
export function updatePerks(dt) {
  const ps = game.perkState;
  for (const id in ps.buffs) ps.buffs[id] = Math.max(0, ps.buffs[id] - dt);
  if (ps.stacks > 0) {
    ps.stackTimer -= dt;
    if (ps.stackTimer <= 0) ps.stacks = 0;
  }
}
