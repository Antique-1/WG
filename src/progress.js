import { CONFIG } from "./config.js";
import { game } from "./state.js";
import { getStat } from "./perk.js";

// ─────────────────────────────────────────────
// 성장: 캐릭터의 지금 수치(공격력, 공격 간격, 구르기 쿨타임)와 환금 아이템
// 탑에서는 환금 아이템(돈)만 모읍니다. 캐릭터는 기지에서 뽑은 선택지로만 강해집니다
//
// 수치는 "기본값(CONFIG) × 기지 선택지의 효과(perk.js의 getStat)"로 그때그때 계산합니다.
// 계산한 값을 따로 저장해 두지 않으므로, 선택지가 늘거나 조건이 바뀌면 바로 반영됩니다
// ─────────────────────────────────────────────

// 지금의 공격력 = 무기 공격력 × 레벨 보정 × 선택지의 공격력 증가
// (한 대의 실제 피해는 여기에 "피해 증가"와 치명타가 더 곱해집니다 → combat.js의 attack)
export function getDamage() {
  const levelMult = 1 + CONFIG.level.damagePerLevel * (game.level - 1);
  return Math.round(game.weapon.damage * levelMult * (1 + getStat("power") / 100));
}

// 지금의 공격 간격(초). 선택지의 "공격 간격 감소"만큼 짧아집니다
export function getAttackInterval() {
  return CONFIG.player.attackCooldown * (1 - getStat("haste") / 100);
}

// 지금의 구르기 쿨타임(초)
export function getRollCooldown() {
  return CONFIG.player.rollCooldown * (1 - getStat("rollHaste") / 100);
}

// ── 환금 아이템 ──

// floor층에서 얻는 환금 아이템 한 개의 값. 층이 오를수록 몬스터 성장률만큼 커지고 조금씩 무작위로 흔들립니다
export function lootValueAt(floor) {
  const base = CONFIG.loot.baseValue * Math.pow(CONFIG.enemy.growth, floor - 1);
  const wobble = 1 + (Math.random() * 2 - 1) * CONFIG.loot.variance;
  return Math.round(base * wobble);
}

export function addLoot(value) {
  game.lootCount += 1;
  game.lootValue += value;
}
