import { CONFIG } from "./config.js";

// ─────────────────────────────────────────────
// 환금 재화(디렉터, 2026-11-20): 동 / 은 / 금. 탑에서 얻는 환금 아이템은 전부 이 세 가지입니다(이름은 임시).
// 한 개의 값(액면가)은 어느 층에서나 같습니다(CONFIG.loot.coins. 지금 동 1 / 은 10 / 금 50).
// 그래서 번 돈 = 동의 개수 × 1 + 은의 개수 × 10 + 금의 개수 × 50 이고, 가방의 개수만 보고 돈을 셀 수 있습니다.
//
// 이 파일은 "무엇이 몇 개 나오는가"의 계산만 합니다. 화면에 그리지 않고 게임 상태도 읽지 않습니다.
// 그래서 게임(drop.js, altar.js)과 밸런스 시뮬레이터(tools/simulate.mjs), 데이터 시트(tools/make-sheet.mjs)가 같은 함수를 씁니다.
//
// 나오는 길은 두 가지입니다.
//   1) 몹의 드랍(rollMobCoins)   확률표로 굴립니다: 동은 확정, 은과 금은 확률. 층이 오르면 은·금의 확률이 오릅니다
//   2) 정해진 총액(makeChange)    황금 상자와 침식 제단은 받을 값이 먼저 정해지고, 그 값을 동/은/금으로 바꿔서 쏟습니다
//
// 개수 묶음은 { copper: 3, silver: 1, gold: 0 }처럼 재화 id → 개수의 객체로 주고받습니다
// ─────────────────────────────────────────────

export const COINS = CONFIG.loot.coins;   // 값이 작은 것부터 [동, 은, 금]

const byId = {};
for (const coin of COINS) byId[coin.id] = coin;

// 재화 하나의 정보({ id, name, value, color, scale }). 없는 id면 undefined
export function coinById(id) {
  return byId[id];
}

// 개수 묶음의 값 합계
export function coinsValue(counts) {
  let total = 0;
  for (const coin of COINS) total += (counts[coin.id] || 0) * coin.value;
  return total;
}

// 개수 묶음을 "금 2 · 은 5 · 동 12" 같은 글로 바꿉니다(값이 큰 것부터, 0개인 것은 뺌)
export function coinsText(counts) {
  const parts = [];
  for (let i = COINS.length - 1; i >= 0; i--) {
    const n = counts[COINS[i].id] || 0;
    if (n > 0) parts.push(COINS[i].name + " " + n);
  }
  return parts.join(" · ");
}

// ── 1) 몹의 드랍 ──

// floor층에서 몹의 드랍 한 묶음(enemy.types의 drops 한 개)에 들어 있는 재화의 "평균 개수".
// 동은 확정 개수, 은과 금은 1층의 확률(CONFIG.drop.silverChance, goldChance)에 층 보정을 곱한 값입니다.
// 층 보정: 한 묶음의 평균 값이 층마다 CONFIG.loot.growth배씩 커지도록 은·금의 확률만 올립니다(동의 개수는 그대로).
//   한 묶음의 평균 값(1층) = 동 3 × 1 + 은 0.21 × 10 + 금 0.01 × 50 = 5.6
//   20층의 평균 값 = 5.6 × 1.02^19 = 8.2 → 동 3은 그대로이므로 은·금의 몫이 2.6 → 5.2로 2배 → 은 42%, 금 2%
// 평균 개수가 1을 넘으면(아주 높은 층) 확정 개수 + 나머지 확률이 됩니다(예: 1.3 = 1개 확정 + 30% 확률로 1개 더)
export function mobDropAverage(floor) {
  const cfg = CONFIG.drop;
  const copperValue = cfg.copper * byId.copper.value;
  const bonusValue = cfg.silverChance * byId.silver.value + cfg.goldChance * byId.gold.value;
  const target = (copperValue + bonusValue) * Math.pow(CONFIG.loot.growth, floor - 1);
  const scale = bonusValue > 0 ? Math.max(0, (target - copperValue) / bonusValue) : 0;
  return { copper: cfg.copper, silver: cfg.silverChance * scale, gold: cfg.goldChance * scale };
}

// 한 묶음의 평균 값(시트와 시뮬레이터의 어림 계산용)
export function mobDropValue(floor) {
  return coinsValue(mobDropAverage(floor));
}

// floor층에서 몹의 드랍 한 묶음을 굴립니다. 예: { copper: 3, silver: 1, gold: 0 }
export function rollMobCoins(floor) {
  const average = mobDropAverage(floor);
  const counts = {};
  for (const coin of COINS) {
    const expected = average[coin.id] || 0;
    const sure = Math.floor(expected);
    counts[coin.id] = sure + (Math.random() < expected - sure ? 1 : 0);
  }
  return counts;
}

// ── 2) 정해진 총액을 동/은/금으로 바꾸기 ──

// 값 total을 동/은/금으로 바꿉니다. 합계는 정확히 total입니다(동의 값이 1이어야 나머지 없이 맞습니다).
// 금 몇 개로만 주면 쏟아지는 맛이 없고 동으로만 주면 너무 많아서, 세 가지가 섞이게 나눕니다(CONFIG.loot.change).
//   금: 총액의 goldShare만큼을 금으로(한 개 값 단위로 내림)
//   은: 남은 값을 은으로. 다만 은이 breakSilverFrom개 이상이면 하나를 빼서 동으로 풉니다(동이 늘 조금은 섞이게)
//   동: 그 나머지 전부
// 예(동 1 / 은 10 / 금 50): 14 → 은 1 · 동 4, 42 → 은 3 · 동 12, 112 → 금 1 · 은 5 · 동 12, 280 → 금 3 · 은 12 · 동 10
export function makeChange(total) {
  const cfg = CONFIG.loot.change;
  let rest = Math.max(0, Math.round(total));
  const gold = Math.floor(rest * cfg.goldShare / byId.gold.value);
  rest -= gold * byId.gold.value;
  let silver = Math.floor(rest / byId.silver.value);
  if (silver >= cfg.breakSilverFrom) silver -= 1;
  rest -= silver * byId.silver.value;
  const copper = Math.floor(rest / byId.copper.value);
  return { copper: copper, silver: silver, gold: gold };
}
