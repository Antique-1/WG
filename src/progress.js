import { CONFIG } from "./config.js";
import { pickWeighted } from "./utils.js";
import { game } from "./state.js";
import { showToast } from "./toast.js";

// ─────────────────────────────────────────────
// 성장: 레벨·경험치, 무기, 환금 아이템, 그리고 이들로부터 계산되는 공격력
// ─────────────────────────────────────────────

// 지금 한 대의 공격력 = 무기 공격력 × 레벨 보정 × 쇼핑 보정
export function getDamage() {
  const levelMult = 1 + CONFIG.level.damagePerLevel * (game.level - 1);
  return Math.round(game.weapon.damage * levelMult * game.bonus.damageMult);
}

// ── 레벨 ──

// 다음 레벨까지 필요한 경험치
export function xpToNext() {
  return CONFIG.level.xpBase + CONFIG.level.xpPerLevel * game.level;
}

// 적을 잡았을 때. 경험치가 차면 레벨이 오릅니다(한 번에 여러 레벨이 오를 수도 있어서 while)
export function gainXp(amount) {
  game.xp += amount;
  while (game.xp >= xpToNext()) {
    game.xp -= xpToNext();
    game.level += 1;
    showToast("레벨 업! Lv." + game.level);
  }
}

// "레벨 업" 문 보상. 경험치는 그대로 두고 레벨만 올립니다
export function addLevel(count) {
  game.level += count;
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

// ── 무기 ──

// floor층에서 나온 grade등급 무기의 공격력.
// 몬스터는 층마다 growth배 강해지는데, 무기는 그 0.7 비율로만 따라갑니다(지수에 0.7을 곱함).
// 등급이 높으면 "몇 층 앞선 무기"로 계산해서 더 강합니다
export function weaponDamageAt(floor, grade) {
  const eq = CONFIG.equipment;
  const effectiveFloor = floor - 1 + eq.grades[grade].floorsAhead;
  return Math.round(eq.baseDamage * Math.pow(CONFIG.enemy.growth, eq.growthRatio * effectiveFloor));
}

// 무기를 하나 뽑아서 줍니다. boost만큼 등급을 올려 줍니다(엘리트·보물 방).
// 지금 무기보다 강하면 자동으로 바꾸고, 약하면 환금 아이템으로 바꿉니다.
// 화면에 띄울 문구를 돌려줍니다
export function giveWeapon(floor, boost) {
  const grades = CONFIG.equipment.grades;
  const rolled = grades.indexOf(pickWeighted(grades));
  const grade = Math.min(grades.length - 1, rolled + boost);
  const damage = weaponDamageAt(floor, grade);
  const name = "[" + grades[grade].name + "] 무기";

  if (damage > game.weapon.damage) {
    game.weapon = { grade: grade, damage: damage };
    return name + " 장착 (공격력 " + damage + ")";
  }
  const value = Math.round(lootValueAt(floor) * CONFIG.equipment.sellRatio);
  addLoot(value);
  return name + "는 지금 것보다 약해 환금 아이템으로 (값 " + value + ")";
}
