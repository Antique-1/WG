import { CONFIG } from "./config.js";
import { game } from "./state.js";
import { getStat, setValue } from "./perk.js";
import { xpToNext } from "./xp.js";
import { noteRoomXp } from "./runlog.js";

// ─────────────────────────────────────────────
// 캐릭터의 지금 수치(공격력, 공격 간격·거리·각도, 이동 속도, 구르기)와 경험치 얻기
// 캐릭터는 퍼크로만 강해집니다(디렉터, 2026-11-24: 레벨, 무기 단계, 무기 강화석을 없앴습니다. 성장 통로는 퍼크 하나).
// 퍼크는 탑을 오르며 레벨이 오를 때와 엘리트 방을 끝낼 때, 그리고 정비소의 상인에게서 시간으로 얻습니다. 레벨 자체는 능력치를 올리지 않습니다.
//
// 수치는 "기본값(CONFIG) × 퍼크의 효과(perk.js의 getStat)"로 그때그때 계산합니다.
// 계산한 값을 따로 저장해 두지 않으므로, 퍼크가 늘거나 조건이 바뀌면 바로 반영됩니다
// ─────────────────────────────────────────────

// 이번 판 캐릭터의 설정값 (CONFIG.characters 안의 항목)
export function getCharacter() {
  return CONFIG.characters[game.character];
}

// 지금의 공격력 = 무기 공격력 × 캐릭터의 피해 배수 × 퍼크의 공격력 증가
// (한 대의 실제 피해는 여기에 "피해 증가"와 치명타가 더 곱해집니다 → combat.js의 attack)
// 그전에는 무기 단계(× 1.1^(단계 - 1))와 레벨(+10%씩)이 더 곱해졌습니다. 2026-11-24에 없앴고 그 몫은 보정하지 않았습니다(밸런스 단계에서 맞춥니다)
export function getDamage() {
  return Math.round(CONFIG.weapon.baseDamage * getCharacter().damageMult * (1 + getStat("power") / 100));
}

// 지금의 공격 간격(초). 퍼크의 "공격 간격 감소"(haste)만큼 짧아집니다
// (대가로 붙던 "공격 간격 증가"(slow)는 그것을 쓰던 "무거운 일격"과 같이 2026-11-28에 없앴습니다)
export function getAttackInterval() {
  return getCharacter().attackCooldown * (1 - getStat("haste") / 100);
}

// 지금의 공격 거리(칸). 캐릭터의 값 그대로입니다(거리를 늘리던 "긴 날"은 2026-11-28에 없앴습니다)
export function getAttackRange() {
  return getCharacter().attackRange;
}

// 지금의 부채꼴 각도(라디안). 설정은 도 단위라 라디안으로 바꿉니다(각도를 늘리던 "넓은 베기"는 2026-11-28에 없앴습니다)
export function getAttackArc() {
  return getCharacter().attackArcDeg * Math.PI / 180;
}

// 때렸을 때 적을 밀어내는 세기 (캐릭터마다 다름. 큰 적이 덜 밀리는 것은 combat.js에서 곱합니다)
// (이 값과 아래 둘을 바꾸던 임시 유물 "무거운 추", "긴 구르기", "두꺼운 가죽"은 2026-11-29에 없앴습니다. 지금은 기본값 그대로입니다)
export function getKnockback() {
  return getCharacter().knockback;
}

// 구르기의 이동 속도(= 거리. 구르는 시간은 그대로입니다)
export function getRollSpeed() {
  return CONFIG.player.rollSpeed;
}

// 맞은 뒤의 무적 시간(초)
export function getInvulnTime() {
  return CONFIG.player.invulnTime;
}

// 치명타가 났을 때 피해가 몇 배가 되는지. 강타 세트 1단계가 열리면 더 커집니다
export function getCritMult() {
  return setValue("heavy", "critMult", CONFIG.base.critMult);
}

// 지금의 치명타 확률(%). 퍼크의 치명타 확률에 강타 세트 2단계의 값을 더합니다
export function getCritChance() {
  return getStat("crit") + setValue("heavy", "critChance", 0);
}

// 지금의 이동 속도
export function getMoveSpeed() {
  // 침식 제단의 이동 속도 버프가 남아 있으면 그만큼 더 빠릅니다(퍼크의 이동 속도 "가벼운 발"은 2026-11-28에 없앴습니다)
  const altarBuff = game.buffs.speed > 0 ? game.buffs.speedAmount / 100 : 0;
  return CONFIG.player.speed * (1 + altarBuff);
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

// ── 경험치 ──

// 경험치 구슬 하나를 얻습니다(디렉터, 2026-11-27. 그전의 addLoot 자리). 경험치와 레벨은 이 순간에 바로 오릅니다.
//   value     그 구슬의 경험치(CONFIG.xp.orbs의 value)
//   kind      구슬의 id("small", "mid", "big"). 날아가는 아이콘의 크기를 정합니다. 개발자 모드처럼 구슬 없이 더할 때는 null
//   position  얻은 자리(세계 좌표 { x, y, z }). 경험치 막대로 날아가는 연출의 출발점입니다
// 레벨이 올라도 여기서는 아무 일도 일어나지 않습니다: 방을 끝냈을 때 floor.js가 game.level - game.levelPaid만큼 퍼크 3택을 띄웁니다.
// 연출은 여기서 만들지 않고 "주웠다"는 알림만 game.xpPickups에 적어 둡니다. 그리는 것은 xpbar.js가 합니다(로직과 연출을 나눔)
//
// 유물의 경험치 증가(xpGain. 갈증 +30%, 굶주린 탑 +100%. 둘 다 있으면 합)가 있으면 여기서 곱합니다: 구슬, 황금 상자, 침식 제단의 경험치가 전부 이 함수를 지납니다.
// 경험치는 언제나 정수입니다: 곱하고 남은 소수는 game.xpCarry에 모아 다음 구슬에 얹습니다(작은 구슬 1 × 1.3 = 1, 1, 1, 2, …)
export function addXp(value, kind, position) {
  const boosted = value * (1 + getStat("xpGain") / 100) + game.xpCarry;
  value = Math.floor(boosted + 1e-9);
  game.xpCarry = boosted - value;
  game.xpTotal += value;
  game.xp += value;
  while (game.xp >= xpToNext(game.level)) {
    game.xp -= xpToNext(game.level);
    game.level += 1;
  }
  noteRoomXp(value);   // 확인용 판 기록(방마다 얻은 경험치)
  if (kind && position) game.xpPickups.push({ kind: kind, value: value, x: position.x, y: position.y, z: position.z });
}
