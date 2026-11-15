import { CONFIG } from "./config.js";
import { game } from "./state.js";

// ─────────────────────────────────────────────
// 성장: 공격력 계산과 환금 아이템
// 탑에서는 환금 아이템(돈)만 모읍니다. 레벨과 무기는 탑에서 오르지 않고 기지에서만 올립니다
// ─────────────────────────────────────────────

// 지금 한 대의 공격력 = 무기 공격력 × 레벨 보정 × 쇼핑 보정
export function getDamage() {
  const levelMult = 1 + CONFIG.level.damagePerLevel * (game.level - 1);
  return Math.round(game.weapon.damage * levelMult * game.bonus.damageMult);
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
