import { CONFIG } from "./config.js";
import { game } from "./state.js";
import { getStat, setValue } from "./perk.js";

// ─────────────────────────────────────────────
// 성장: 캐릭터의 지금 수치(공격력, 공격 간격·거리·각도, 이동 속도, 구르기)와 환금 아이템
// 탑에서는 환금 아이템(돈)만 모읍니다. 캐릭터는 기지에서 뽑은 선택지로만 강해집니다(무기 단계와 레벨도 선택지입니다)
//
// 수치는 "기본값(CONFIG) × 기지 선택지의 효과(perk.js의 getStat)"로 그때그때 계산합니다.
// 계산한 값을 따로 저장해 두지 않으므로, 선택지가 늘거나 조건이 바뀌면 바로 반영됩니다
// ─────────────────────────────────────────────

// 이번 판 캐릭터의 설정값 (CONFIG.characters 안의 항목)
export function getCharacter() {
  return CONFIG.characters[game.character];
}

// 지금의 무기 단계 (1 ~ maxStage) = 1 + 카드("무기 강화")로 오른 단계 + 무기 강화석으로 오른 단계. 끝 단계를 넘지 않습니다
// (바꾸면 tools/simulate.mjs의 expectedFight도 같이 고칩니다)
export function getWeaponStage() {
  return Math.min(CONFIG.weapon.maxStage, 1 + getStat("weapon") + game.stoneStages);
}

// 지금의 레벨. 기지에서 고른 "레벨 업" 카드의 합만큼 오릅니다
export function getLevel() {
  return 1 + getStat("level");
}

// 지금의 공격력 = 무기 공격력 × 캐릭터의 피해 배수 × 레벨 보정 × 선택지의 공격력 증가
//   무기 공격력: 한 단계마다 일정 비율씩 곱해집니다 (1.1배씩이면 20단계에서 약 6.1배)
//   레벨 보정:   레벨 1마다 일정 비율씩 더해집니다
// (한 대의 실제 피해는 여기에 "피해 증가"와 치명타가 더 곱해집니다 → combat.js의 attack)
export function getDamage() {
  const weaponDamage = CONFIG.weapon.baseDamage * Math.pow(1 + CONFIG.weapon.damagePerStage, getWeaponStage() - 1);
  const levelMult = 1 + CONFIG.level.damagePerLevel * (getLevel() - 1);
  return Math.round(weaponDamage * getCharacter().damageMult * levelMult * (1 + getStat("power") / 100));
}

// 지금의 공격 간격(초). 선택지의 "공격 간격 감소"(haste)만큼 짧아지고, 대가로 붙은 "공격 간격 증가"(slow)만큼 길어집니다
export function getAttackInterval() {
  return getCharacter().attackCooldown * (1 - getStat("haste") / 100) * (1 + getStat("slow") / 100);
}

// 지금의 공격 거리(칸)
export function getAttackRange() {
  return getCharacter().attackRange + getStat("range");
}

// 지금의 부채꼴 각도(라디안). 설정과 선택지의 수치는 도 단위라 더한 뒤 라디안으로 바꿉니다. 한 바퀴(360도)를 넘지 않습니다
export function getAttackArc() {
  const degrees = Math.min(360, getCharacter().attackArcDeg + getStat("arc"));
  return degrees * Math.PI / 180;
}

// 때렸을 때 적을 밀어내는 세기 (캐릭터마다 다름. 큰 적이 덜 밀리는 것은 combat.js에서 곱합니다)
export function getKnockback() {
  return getCharacter().knockback;
}

// 치명타가 났을 때 피해가 몇 배가 되는지. 강타 세트 1단계가 열리면 더 커집니다
export function getCritMult() {
  return setValue("heavy", "critMult", CONFIG.base.critMult);
}

// 지금의 치명타 확률(%). 선택지의 치명타 확률에 강타 세트 2단계의 값을 더합니다
export function getCritChance() {
  return getStat("crit") + setValue("heavy", "critChance", 0);
}

// 지금의 이동 속도
export function getMoveSpeed() {
  // 침식 제단의 이동 속도 버프가 남아 있으면 그만큼 더 빠릅니다(선택지의 이동 속도와는 곱해집니다)
  const altarBuff = game.buffs.speed > 0 ? game.buffs.speedAmount / 100 : 0;
  return CONFIG.player.speed * (1 + getStat("moveSpeed") / 100) * (1 + altarBuff);
}

// 지금의 구르기 쿨타임(초)
export function getRollCooldown() {
  return getCharacter().rollCooldown * (1 - getStat("rollHaste") / 100);
}

// 구르기를 몇 번까지 모아 둘 수 있는지. 회피 세트 1단계가 열리면 늘어납니다
export function getRollCharges() {
  return setValue("evade", "rollCharges", 1);
}

// 황금 상자를 여는 데 필요한 타격 수 (캐릭터마다 다름)
export function getChestHits() {
  return getCharacter().chestHits;
}

// ── 시간(조기 귀환과 보스전. 디렉터, 2026-11-23) ──

// 지금 귀환하면 보스전으로 이월되는 시간(초) = 남은 시간(소수점 버림) × CONFIG.run.carryRatio(곱한 뒤에도 소수점은 버립니다).
// 귀환 계단의 팻말("보스전 +N초")과 실제 이월(run.js의 endFarming)이 같은 이 함수를 씁니다. 남은 시간이 0이면 0입니다
export function getCarryTime() {
  return Math.floor(Math.floor(Math.max(0, game.time)) * CONFIG.run.carryRatio);
}

// 보스전 제한 시간(초) = 기본값 + 여유 퍼크 + 이월된 시간(game.carriedTime).
// 보스전을 시작할 때의 시계(run.js), 로비 위쪽의 다음 목적지(hud.js), 상인 창의 요약(shop.js)이 같은 이 함수를 씁니다
// (바꾸면 tools/simulate.mjs의 expectedFight도 같이 고칩니다)
export function getBossTime() {
  return CONFIG.boss.time + getStat("bossTime") + game.carriedTime;
}

// ── 환금 아이템 ──

// floor층의 기준 값. 황금 상자와 침식 제단이 "기준 값의 몇 배"로 받을 총액을 정할 때 씁니다(재화 한 개의 값이 아닙니다. 재화의 값은 coins.js).
// 층이 오를수록 CONFIG.loot.growth배씩 커지고 조금씩 무작위로 흔들립니다
export function lootValueAt(floor) {
  const base = CONFIG.loot.baseValue * Math.pow(CONFIG.loot.growth, floor - 1);
  const wobble = 1 + (Math.random() * 2 - 1) * CONFIG.loot.variance;
  return Math.round(base * wobble);
}

// 환금 재화 하나를 얻습니다. 개수와 값은 이 순간에 바로 더합니다.
//   value     그 재화 한 개의 값(CONFIG.loot.coins의 value)
//   kind      재화의 id("copper", "silver", "gold"). 가방의 어느 칸에 셀지를 정합니다
//   position  얻은 자리(세계 좌표 { x, y, z }). 가방으로 날아가는 연출의 출발점입니다
// 연출은 여기서 만들지 않고 "주웠다"는 알림만 game.lootPickups에 적어 둡니다. 그리는 것은 lootbag.js가 합니다(로직과 연출을 나눔)
// 무기 강화석 하나를 주웠습니다: 개수를 늘리고, 가방의 강화석 칸으로 날아가는 연출을 알립니다(값은 0. 가방의 "값" 합계에 들어가지 않습니다)
export function addStone(position) {
  game.stones += 1;
  game.lootPickups.push({
    kind: "stone", value: 0,
    x: position ? position.x : 0, y: position ? position.y : 0, z: position ? position.z : 0,
  });
}

export function addLoot(value, kind, position) {
  game.lootCount += 1;
  game.lootValue += value;
  game.lootKinds[kind] = (game.lootKinds[kind] || 0) + 1;
  game.lootPickups.push({
    kind: kind, value: value,
    x: position ? position.x : 0, y: position ? position.y : 0, z: position ? position.z : 0,
  });
}
