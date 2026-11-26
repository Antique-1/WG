import { CONFIG } from "./config.js";

// ─────────────────────────────────────────────
// 경험치와 레벨의 계산(디렉터, 2026-11-27. B-1단계. 그전의 coins.js(환금 재화 동 / 은 / 금) 자리)
// 몹, 황금 상자, 침식 제단이 전부 경험치 구슬 세 가지(작음 / 중간 / 큼. CONFIG.xp.orbs)를 줍니다.
//
// 이 파일은 "무엇이 몇 개 나오는가"와 "경험치가 몇 레벨인가"의 계산만 합니다. 화면에 그리지 않고 게임 상태도 읽지 않습니다.
// 그래서 게임(drop.js, progress.js, xpbar.js)과 데이터 시트(tools/make-sheet.mjs)가 같은 함수를 씁니다.
// 경험치를 실제로 더하는 일(game.xp, game.level)은 progress.js의 addXp가 합니다
//
// 구슬이 나오는 길은 두 가지입니다
//   1) 몹의 드랍(rollMobOrbs)     묶음마다 굴립니다: 작은 구슬은 확정, 중간과 큰 구슬은 확률(xp.orbs의 perBundle)
//   2) 정해진 총량(makeOrbs)       황금 상자와 침식 제단은 받을 경험치가 먼저 정해지고, 그 값을 구슬로 바꿔서 쏟습니다
// 개수 묶음은 { small: 3, mid: 1, big: 0 }처럼 구슬 id → 개수의 객체로 주고받습니다
//
// 레벨: 1에서 시작합니다. 레벨 n에서 n + 1로 오르는 데 필요한 경험치는 xpToNext(n)이고 레벨마다 늘어납니다(xp.levelCurve).
// **레벨은 능력치를 올리지 않습니다.** 레벨이 주는 것은 방을 끝냈을 때의 퍼크 3택 한 번입니다(floor.js)
// ─────────────────────────────────────────────

export const ORBS = CONFIG.xp.orbs;   // 값이 작은 것부터 [작은 구슬, 중간 구슬, 큰 구슬]

const byId = {};
for (const orb of ORBS) byId[orb.id] = orb;
const SMALL = ORBS[0];
const MID = ORBS[1];
const BIG = ORBS[2];

// 구슬 하나의 정보({ id, name, value, perBundle, scale, glow }). 없는 id면 undefined
export function orbById(id) {
  return byId[id];
}

// 개수 묶음의 경험치 합계
export function orbsValue(counts) {
  let total = 0;
  for (const orb of ORBS) total += (counts[orb.id] || 0) * orb.value;
  return total;
}

// ── 1) 몹의 드랍 ──

// 몹의 드랍 한 묶음의 평균 경험치(시트와 어림 계산용). 지금 값으로 5
export function bundleValue() {
  let total = 0;
  for (const orb of ORBS) total += orb.perBundle * orb.value;
  return total;
}

// 몹의 드랍 한 묶음을 굴립니다. 예: { small: 3, mid: 1, big: 0 }
// 구슬마다 perBundle의 정수 부분은 확정이고 소수 부분은 그 확률로 1개 더입니다(3 = 3개, 0.3 = 30% 확률로 1개)
export function rollMobOrbs() {
  const counts = {};
  for (const orb of ORBS) {
    const sure = Math.floor(orb.perBundle);
    counts[orb.id] = sure + (Math.random() < orb.perBundle - sure ? 1 : 0);
  }
  return counts;
}

// ── 2) 정해진 총량을 구슬로 바꾸기 ──

// 경험치 total을 구슬 세 가지로 바꿉니다. 합계는 정확히 total입니다(작은 구슬의 값이 1이어야 나머지 없이 맞습니다).
//   큰 구슬: 총량의 bigShare만큼을 큰 구슬로(한 개 값 단위로 내림)
//   중간 구슬: 남은 값을 중간 구슬로. 다만 breakMidFrom개 이상이면 하나를 빼서 작은 구슬로 풉니다(작은 구슬이 늘 조금은 섞이게)
//   작은 구슬: 그 나머지 전부
// 예(1 / 5 / 25): 15 → 중간 2 · 작은 5 / 60 → 큰 1 · 중간 6 · 작은 5 / 150 → 큰 4 · 중간 9 · 작은 5
export function makeOrbs(total) {
  const cfg = CONFIG.xp.change;
  let rest = Math.max(0, Math.round(total));
  const big = Math.floor(rest * cfg.bigShare / BIG.value);
  rest -= big * BIG.value;
  let mid = Math.floor(rest / MID.value);
  if (mid >= cfg.breakMidFrom) mid -= 1;
  rest -= mid * MID.value;
  const small = Math.floor(rest / SMALL.value);
  const counts = {};
  counts[SMALL.id] = small;
  counts[MID.id] = mid;
  counts[BIG.id] = big;
  return counts;
}

// ── 레벨 ──

// 레벨 level에서 다음 레벨로 오르는 데 필요한 경험치(레벨 1부터). base + step × (level - 1)
export function xpToNext(level) {
  const curve = CONFIG.xp.levelCurve;
  return Math.max(1, Math.round(curve.base + curve.step * (level - 1)));
}

// 지금까지 얻은 경험치의 합(total)이 몇 레벨의 어디쯤인지. { level 레벨, xp 그 레벨에서 쌓인 경험치, need 다음 레벨까지 필요한 경험치 }
// 화면의 경험치 막대가 "아직 날아오는 중인 구슬을 뺀 값"을 보여 줄 때와 어림 계산에 씁니다
export function levelAt(total) {
  let level = 1;
  let rest = Math.max(0, total);
  let need = xpToNext(level);
  while (rest >= need) {
    rest -= need;
    level += 1;
    need = xpToNext(level);
  }
  return { level: level, xp: rest, need: need };
}
