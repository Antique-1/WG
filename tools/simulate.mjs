// ─────────────────────────────────────────────
// **구조 변경 전 기준입니다(2026-11-24. 11단계).** 이 시뮬레이터는 "파밍 → 로비에서 쇼핑 → 보스" 구조를 계산합니다
// (귀환 시점, 번 돈으로 기지에서 고르는 횟수, 무기 단계와 레벨, 무기 강화석). 지금 게임은 "탑을 오르며 방마다 퍼크 → 정비소 → 보스"라서 맞지 않습니다.
// 그래서 실행하면 아래의 경고만 내고 끝냅니다(계산은 하지 않습니다). 새 구조에 맞게 다시 쓰는 것은 밸런스 단계의 일입니다.
// 아래의 코드는 그때 참고하려고 그대로 남겨 두었습니다(없어진 값 CONFIG.stone, CONFIG.level, weapon.maxStage 등을 읽으므로 그대로는 돌지 않습니다)
//
// 밸런스 시뮬레이터: src/config.js의 숫자로 수천 판을 계산해서 "한 판에 돈이 얼마나 벌리고,
// 몇 번 고르고, 보스 체력을 얼마나 깎는지"의 분포를 보여 줍니다
//
// 실행: npm run sim
//       npm run sim -- return        귀환 시점을 견주는 표(무기별·실력별. 아래 RETURN_AT). 판 수: npm run sim -- return 3000
//
// 시계는 판에 하나입니다(디렉터, 2026-11-23 시계 통합. CONFIG.run.totalTime): 파밍에서 쓰고 남은 시간이 곧 보스전 시간이고,
// 귀환하기 전에 시계가 0이 되면 판 실패입니다(보스에 도전하지 못합니다). 그래서 모든 계산에 "언제 귀환하는가"(귀환 시점 X)가 들어갑니다
//
// 실제 게임을 돌리는 것이 아니라 "어림 계산"입니다. 화면도 조작도 없고, 플레이어의 실력은
// 아래 SKILLS의 숫자 몇 개(공격을 넣는 시간의 비율, 피하는 확률 등)로 가정합니다.
// 그래서 결과의 절대값보다 "숫자를 바꿨을 때 어느 쪽으로 얼마나 움직이는지"를 보는 데 씁니다.
// 실제 체감과 다르면 SKILLS의 가정을 고쳐서 맞춥니다
//
// 뽑기 규칙(무엇이 나오는지, 합산·교체)은 게임 코드(src/perk.js)를 그대로 가져다 씁니다.
// 전투는 src/combat.js와 같은 계산식을 "평균값"으로 옮긴 것입니다(expectedFight)
// ─────────────────────────────────────────────
import { CONFIG } from "../src/config.js";
import { game } from "../src/state.js";
import { rollChoices, perkById, setValueAt } from "../src/perk.js";
import { rollDoorKinds } from "../src/reward.js";
// import { rollMobCoins, coinsValue } from "../src/coins.js";   // 2026-11-27: 재화를 없애면서 coins.js가 없어졌습니다. 이 줄을 살려 두면 아래의 경고도 못 내고 멈춥니다(이 도구는 다시 씁니다)

// 구조 변경 전 기준: 경고만 내고 끝냅니다(2026-11-24). 이 아래는 실행되지 않습니다
console.warn("[시뮬레이터] 구조 변경 전 기준입니다(2026-11-24. 11단계).");
console.warn("  이 도구는 '파밍 → 로비에서 쇼핑 → 보스' 구조(귀환 시점, 무기 단계, 레벨, 무기 강화석)를 계산합니다.");
console.warn("  지금 게임은 '탑 1 ~ " + CONFIG.run.maxFloor + "층을 오르며 방마다 퍼크 → 정비소 → 보스'라서 숫자가 맞지 않습니다. 계산하지 않고 끝냅니다.");
console.warn("  새 구조의 시뮬레이터는 밸런스 단계에서 다시 만듭니다. 그때까지는 게임의 콘솔 판 기록([판 기록])으로 방마다의 시간을 봅니다.");
process.exit(0);

const base = CONFIG.base;

// 플레이어 실력 가정. 실제 플레이와 다르면 여기를 고칩니다
export const SKILLS = {
  보통: {
    uptime: 0.50,        // 보스전에서 공격을 넣고 있는 시간의 비율 (나머지는 피하고 쫓아가는 시간)
    dodge: 0.65,         // 보스의 공격 한 번을 피할 확률
    hitChance: 0.12,     // 탑에서 몹 한 마리당 한 대 맞을 확률
    cleave: 1.25,        // 한 번 휘두를 때 평균 몇 마리가 맞는지
    roomOverhead: 5,     // 방 하나에서 싸움 말고 드는 시간(초): 다가가기, 조준
    perMobOverhead: 0.6, // 몹 한 마리마다 더 드는 시간(초)
    doorTime: 3,         // 문까지 걸어가는 시간(초)
    smart: 0.6,          // 선택지 3개 중 가장 좋은 것을 고를 확률 (아니면 아무거나)
  },
  잘함: {
    uptime: 0.68, dodge: 0.88, hitChance: 0.05, cleave: 1.45,
    roomOverhead: 4, perMobOverhead: 0.4, doorTime: 2.5, smart: 0.9,
  },
};

// 캐릭터의 공격 모양이 탑 전투와 보스전에 주는 영향(어림. 2026-11-18에 넣음. 그전에는 캐릭터마다 공격 간격과 피해만 달랐습니다)
//   부채꼴이 넓을수록 한 번에 여러 마리를 맞힙니다: 한 번에 맞는 몹 수 = 실력의 cleave × (각도 ÷ 90도)^ARC_CLEAVE_POWER (1마리 아래로는 내려가지 않음)
//   공격 거리가 길수록 몹에게 덜 다가갑니다: 몹 한 마리마다 더 드는 시간 = perMobOverhead × (2.6칸 ÷ 거리)^REACH_OVERHEAD_POWER
//   보스전에서도 공격 거리가 길수록 공격을 넣는 시간이 깁니다: 기지 선택지의 "공격 거리 +1칸"과 같이 칸마다 +4%로 셉니다(검사 2.6칸 기준)
const ARC_CLEAVE_POWER = 0.6;
const REACH_OVERHEAD_POWER = 0.5;
const BASE_RANGE = 2.6;

const BOSS_CYCLE = 2.4;   // 보스가 공격 한 번을 하고 다음 공격을 할 때까지 걸리는 시간(초) 어림값
const BOSS_GAP = 0.6;     // 그중 공격 뒤의 빈틈(초)
const ALTAR_KEEP = 25;    // 침식 제단: 바치고 나서도 이만큼(초)은 남아야 바친다고 봅니다
const ALTAR_WALK_SHARE = 0.55;    // 침식 제단의 이동 속도 버프: 탑에서 걷는 데 드는 시간의 비율 어림값(다가가기, 문까지 걷기)
const ALTAR_ROOM_SECONDS = 12;    // 침식 제단의 무적 버프: 전투 방 하나에 드는 시간 어림값(그동안 맞을 기회가 몹 수만큼 있다고 봅니다)

// 귀환 시점의 전략 값(디렉터, 2026-11-23): 방을 끝냈을 때 남은 시간이 X초 이하면 그 방에서 귀환합니다.
// 귀환하면 계단까지 걷는 시간(실력 가정의 doorTime과 같다고 봅니다)을 뺀 남은 시간(소수점 버림)이 곧 보스전 시간입니다.
// 방을 끝내기 전이나 계단까지 걷는 동안 시계가 0이 되면 판 실패입니다
export const RETURN_AT = [30, 45, 60, 90, 120, 150];
// 표가 아닌 요약(npm run sim)에서 쓰는 귀환 시점. 넷째 값으로 바꿀 수 있습니다: node tools/simulate.mjs 3000 sword use 90
export const DEFAULT_RETURN_AT = 60;

function rand(min, max) { return min + Math.random() * (max - min); }
function randInt(min, max) { return Math.floor(rand(min, max + 1)); }

// ── 탑 파밍 ──

// 문 두 개의 방 종류를 뽑고 하나를 고릅니다. 고르는 순서: 황금 상자 > 엘리트 > 침식 제단 > 일반.
// withChest면 문 하나가 황금 상자 방입니다(상자 방 출현 확률표에 성공했을 때). 다른 문은 가중치로 뽑습니다(황금 상자의 가중치는 0).
// 두 문의 종류는 겹치지 않습니다: 게임과 같은 함수(src/reward.js의 rollDoorKinds)로 뽑습니다
function pickDoor(withChest) {
  if (withChest) return "gold";
  const doors = rollDoorKinds(2, -1);
  for (const want of ["gold", "elite", "altar", "normal"]) if (doors.includes(want)) return want;
  return "normal";
}

// 한 판의 파밍을 계산합니다. { money 번 돈, floor 도달 층, kills 잡은 일반 몹 수, altars 침식 제단에 바친 횟수, stones 얻은 무기 강화석 수,
//   returned 귀환했는지(false면 판 실패: 파밍 중에 시계가 0), bossTime 귀환할 때 남은 시간(초) = 보스전 시간 }
//   returnAt  귀환 시점: 방을 끝냈을 때 남은 시간이 이 값(초) 이하면 귀환합니다
export function simulateFarming(skill, charId, returnAt) {
  const char = CONFIG.characters[charId];
  const damage = Math.round(CONFIG.weapon.baseDamage * char.damageMult);
  let time = CONFIG.run.totalTime;   // 판의 시계(파밍과 보스전이 나눠 씁니다)
  let floor = 1;
  let money = 0;
  let kind = "normal";
  let kills = 0;      // 잡은 일반 몹(근접, 돌진)의 수. 엘리트는 세지 않습니다
  let altars = 0;     // 침식 제단에 바친 횟수
  let stones = 0;     // 얻은 무기 강화석(일반 몹이 mobChance로 1개, 제단의 결과로 count개)
  let roomKills = 0;  // 이 방에서 잡는 일반 몹 수
  let sinceChest = 0;   // 마지막 상자 방 뒤로 클리어한 일반 전투 방 수(src/reward.js의 chestDoorIndex와 같은 규칙)
  let returned = false; // 귀환 계단으로 끝냈는지(끝까지 false면 판 실패)
  let bossTime = 0;     // 귀환할 때 남은 시간(초) = 보스전 시간

  while (time > 0) {
    // 그 층의 기준 값: 황금 상자와 침식 제단의 총액에 씁니다(동 / 은 / 금으로 바꿔 받아도 합계는 같으므로 값만 셉니다)
    const value = CONFIG.loot.baseValue * Math.pow(CONFIG.loot.growth, floor - 1);
    // 위험도 단계(enemy.js의 getDangerTier와 같은 계산). 몹 수와 체력은 층과 관계없이 일정하고, 맞았을 때 잃는 시간만 단계마다 커집니다.
    // (단계마다 늘어나는 공격 패턴은 여기서 따로 계산하지 않습니다. 실력 가정의 hitChance가 그대로입니다)
    const danger = CONFIG.enemy.danger;
    const tier = danger.tiers[Math.min(danger.tiers.length - 1, Math.floor((floor - 1) / CONFIG.env.floorsPerBiome))];   // 바이옴 번호 = 위험도 단계
    let cost = 0;    // 이 방에서 쓰는 시간
    let income = 0;  // 이 방에서 버는 돈
    roomKills = 0;

    if (kind === "normal" || kind === "elite") {
      const mobs = randInt(CONFIG.enemy.mobsPerRoom[0], CONFIG.enemy.mobsPerRoom[1]);
      const hp = CONFIG.enemy.baseHp;
      const cleave = Math.max(1, skill.cleave * Math.pow(char.attackArcDeg / 90, ARC_CLEAVE_POWER));
      const perMob = skill.perMobOverhead * Math.pow(BASE_RANGE / char.attackRange, REACH_OVERHEAD_POWER);
      let swings = mobs * Math.ceil(hp / damage) / cleave;
      let pieces = mobs;
      let threats = mobs;   // 맞을 기회의 수
      if (kind === "elite") {
        const elite = CONFIG.enemy.elite;   // 2026-11-27: 엘리트는 종류가 아니라 CONFIG.enemy.elite(이 코드는 실행되지 않습니다)
        swings += Math.ceil(hp * elite.hpMult / damage);
        pieces += randInt(elite.drops[0], elite.drops[1]);
        threats += 3;
      }
      // (공격이 맞을 때의 히트 스톱 동안에는 침식 타이머도 멈추므로 시간에 넣지 않습니다)
      cost = swings * char.attackCooldown + skill.roomOverhead + mobs * perMob;
      for (let i = 0; i < threats; i++) {
        if (Math.random() < skill.hitChance) cost += CONFIG.enemy.baseHitPenalty * tier.hitPenalty;
      }
      // 몹의 드랍 한 묶음마다 동 / 은 / 금을 게임과 같은 함수로 굴립니다(src/coins.js)
      for (let i = 0; i < pieces; i++) income += coinsValue(rollMobCoins(floor));
      roomKills = mobs;
    } else if (kind === "gold") {
      const chest = CONFIG.goldChest;
      let grade = 0;
      for (let i = 0; i < char.chestHits; i++) {
        if (Math.random() < chest.grades[grade].upChance * (chest.baseHits / char.chestHits)) grade += 1;
      }
      cost = char.chestHits * char.attackCooldown + 3 + chest.openDelay;   // 다 때린 뒤 열릴 때까지 기다리는 시간 포함
      income = value * chest.grades[grade].rewardMult;
    } else {
      // 침식 제단: 바치고 나서도 ALTAR_KEEP초 넘게, 그리고 귀환 시점보다 많이 남으면 한 번 바칩니다
      // (남은 시간이 보스전 시간이므로, 귀환하려던 시간 밑으로 내려가면서까지 바치지는 않는다고 봅니다)
      cost = 2;
      if (time - CONFIG.altar.cost > Math.max(ALTAR_KEEP, returnAt)) {
        cost += CONFIG.altar.cost;
        altars += 1;
        let point = Math.random();
        let outcome = CONFIG.altar.outcomes[CONFIG.altar.outcomes.length - 1];
        for (const o of CONFIG.altar.outcomes) { point -= o.chance; if (point < 0) { outcome = o; break; } }
        if (outcome.kind === "speed") {
          // 이동 속도 버프: 걷는 데 드는 시간이 줄어든 만큼 시간을 번 것으로 칩니다(어림: 지속 시간의 절반쯤이 걷는 시간)
          cost -= outcome.seconds * ALTAR_WALK_SHARE * (1 - 1 / (1 + outcome.amount / 100));
        } else if (outcome.kind === "invuln") {
          // 무적 버프: 그동안 맞아서 잃었을 시간만큼 번 것으로 칩니다(어림: 방 하나에 약 12초, 몹 4.5마리)
          cost -= outcome.seconds / ALTAR_ROOM_SECONDS * 4.5 * skill.hitChance * CONFIG.enemy.baseHitPenalty * tier.hitPenalty;
        } else if (outcome.kind === "stone") {
          stones += outcome.count;   // 무기 강화석
        } else {
          income = value * outcome.mult;
        }
      }
    }

    // 방을 다 끝내기 전에 시간이 끝나면 판 실패입니다(아래에서 빠져나갑니다. 번 것은 사라지므로 돈은 뜻이 없지만 그전 계산을 그대로 둡니다)
    if (cost >= time) {
      if (kind === "normal" || kind === "elite") {
        money += income * (time / cost);
        roomKills = Math.floor(roomKills * (time / cost));
      } else {
        roomKills = 0;
      }
    }
    // 잡은 일반 몹마다 강화석을 굴립니다
    kills += roomKills;
    for (let i = 0; i < roomKills; i++) if (Math.random() < CONFIG.stone.mobChance) stones += 1;
    if (cost >= time) break;
    money += income;
    if (kind === "elite") floor += CONFIG.rooms.eliteFloorBonus;   // 엘리트를 잡으면 층수 보너스
    // 귀환: 방을 끝냈을 때 남은 시간이 returnAt초 이하면 계단으로 갑니다(게임의 run.js와 같은 계산: 남은 시간의 소수점을 버림).
    // 계단까지 걷는 동안 시계가 0이 되면 판 실패입니다
    if (time - cost <= returnAt) {
      const left = Math.floor(time - cost - skill.doorTime);
      if (left > 0) {
        returned = true;
        bossTime = left;
      }
      break;
    }
    time -= cost + skill.doorTime;
    let withChest = false;
    if (kind === "normal") sinceChest += 1;
    if ((kind === "normal" || kind === "elite") && sinceChest > 0) {
      // 엘리트 전투 방은 수를 늘리지 않고 지금 수로 굴립니다
      const table = CONFIG.rooms.chestChanceTable;
      withChest = Math.random() < table[Math.min(sinceChest, table.length) - 1];
    }
    kind = pickDoor(withChest);
    if (kind === "gold") sinceChest = 0;
    floor += 1;
  }
  return { money: Math.round(money), floor: floor, kills: kills, altars: altars, stones: stones, returned: returned, bossTime: bossTime };
}

// ── 보스전 ──

// 가진 선택지(perks)로 보스전을 치렀을 때의 평균 결과를 계산합니다.
// 조건이 붙은 선택지는 "그 조건이 맞는 시간의 비율"만큼만 효과가 있는 것으로 칩니다.
// 돌려주는 값: { hit 한 대의 평균 피해, interval 공격 간격, dps 쉬지 않고 때릴 때의 초당 피해, seconds 실제로 싸우는 시간, damage 보스에게 주는 피해 }
//   stoneStages  무기 강화석으로 오른 무기 단계(적지 않으면 0)
//   bossTime     보스전 시간(초) = 귀환할 때 남은 시간. 보스전만의 제한 시간이나 더하는 값은 없습니다(시계는 판에 하나)
export function expectedFight(perks, charId, skill, stoneStages, bossTime) {
  const char = CONFIG.characters[charId];
  const baseTime = bossTime;

  // 계열 개수
  const family = {};
  for (const id in perks) {
    const f = perkById(id).family;
    if (f) family[f] = (family[f] || 0) + perks[id].picks;
  }
  // 세트 보너스의 값(3개·6개 두 단계). src/perk.js의 setValue와 같은 규칙이고, 여기서는 위에서 센 개수를 넣습니다
  const setOf = function (f, key, fallback) { return setValueAt(f, family[f] || 0, key, fallback); };

  // 조건이 맞는 시간의 비율을 넣어 수치의 평균을 구합니다. 보스 둔화가 다시 비율에 영향을 주므로 두 번 돕니다
  let avg = {};
  let cycle = BOSS_CYCLE;
  let seconds = baseTime;
  let dodge = skill.dodge;
  let interval = char.attackCooldown;
  let areaThird = 0;
  let areaDodge = 0;
  for (let pass = 0; pass < 3; pass++) {
    const dodgesPerSec = dodge / cycle;
    const hurtsPerSec = (1 - dodge) / cycle;
    const rollsPerSec = 1 / cycle;   // 보스가 공격할 때마다 한 번 구른다고 봅니다
    avg = {};
    areaThird = 0;
    areaDodge = 0;
    for (const id in perks) {
      const perk = perkById(id);
      const owned = perks[id];
      let active = 0;   // 조건이 맞는 시간의 비율 (누적형은 평균 누적 횟수)
      if (perk.when === "always") active = 1;
      else if (perk.when === "onHit") active = perk.stacks * 0.8 * dodge;   // 맞으면 초기화되므로 잘 피할수록 많이 쌓임
      else if (perk.when === "third") active = 1 / 3;
      else if (perk.when === "afterRoll") active = Math.min(1, rollsPerSec * (perk.duration || interval / skill.uptime));
      else if (perk.when === "onDodge") active = Math.min(1, dodgesPerSec * (perk.duration || 0));
      else if (perk.when === "onHurt") active = Math.min(1, hurtsPerSec * perk.duration);
      else if (perk.when === "lowTime") active = Math.min(1, base.lowTime / seconds);
      else if (perk.when === "bossGap") active = BOSS_GAP / BOSS_CYCLE;

      if (perk.area) {
        if (perk.when === "third") areaThird += owned.total;
        if (perk.when === "onDodge") areaDodge += owned.total;
      } else {
        avg[perk.stat] = (avg[perk.stat] || 0) + owned.total * active;
      }
      if (perk.also) avg[perk.also.stat] = (avg[perk.also.stat] || 0) + perk.also.value * owned.picks * active;
    }
    for (const stat in base.statCaps) if (avg[stat] > base.statCaps[stat]) avg[stat] = base.statCaps[stat];

    interval = char.attackCooldown * (1 - (avg.haste || 0) / 100) * (1 + (avg.slow || 0) / 100);
    cycle = BOSS_CYCLE / (1 - (avg.bossSlow || 0) / 100);
    // 구르기가 자주 돌거나 발이 빠르면 조금 더 잘 피한다고 봅니다 (어림)
    dodge = Math.min(0.97, skill.dodge + 0.0015 * (avg.rollHaste || 0) + 0.002 * (avg.moveSpeed || 0) +
                     (setOf("evade", "rollCharges", 1) > 1 ? 0.04 : 0) +      // 회피 세트 1단계: 구르기를 모아 둠
                     (setOf("evade", "dodgeRefund", 0) > 0 ? 0.03 : 0));      // 회피 세트 2단계: 피하면 구르기가 바로 참 (어림)

    // 실제로 싸우는 시간: 맞을 때마다 시간이 깎이므로 제한 시간보다 짧습니다
    const penalty = CONFIG.boss.hitPenalty * (1 - (avg.guard || 0) / 100);
    const free = setOf("grit", "freeHits", 0) * penalty;   // 집념 세트: 시간을 잃지 않고 넘기는 피격(1단계 한 대, 2단계 세 대)
    seconds = (baseTime + free) / (1 + (1 - dodge) / cycle * penalty);
  }

  // 공격력과 한 대의 평균 피해 (src/progress.js, src/combat.js와 같은 식)
  const stage = Math.min(CONFIG.weapon.maxStage, 1 + (avg.weapon || 0) + (stoneStages || 0));   // src/progress.js의 getWeaponStage와 같은 식
  const level = 1 + (avg.level || 0);
  const power = CONFIG.weapon.baseDamage * Math.pow(1 + CONFIG.weapon.damagePerStage, stage - 1) * char.damageMult *
                (1 + CONFIG.level.damagePerLevel * (level - 1)) * (1 + (avg.power || 0) / 100);
  const critMult = setOf("heavy", "critMult", base.critMult);                              // 강타 세트 1단계
  const crit = Math.min(100, (avg.crit || 0) + setOf("heavy", "critChance", 0)) / 100;     // 강타 세트 2단계: 치명타 확률 +
  // 연타 세트: 1단계는 확률로 한 번 더, 2단계는 세 번째 공격마다 반드시 한 번 더(나머지 두 번은 1단계의 확률)
  const extraChance = setOf("combo", "extraHitChance", 0);
  const twice = 1 + (setOf("combo", "extraHitOnThird", false) ? (2 * extraChance + 1) / 3 : extraChance);
  const hit = power * (1 + (avg.damage || 0) / 100) * (1 + crit * (critMult - 1)) * twice + power * areaThird / 100 / 3;

  // 공격을 넣는 시간의 비율: 멀리, 넓게 닿거나 발이 빠르면 조금 더 오래 때린다고 봅니다 (어림)
  const uptime = Math.min(0.92, skill.uptime * (1 + 0.04 * ((avg.range || 0) + char.attackRange - BASE_RANGE) + 0.0015 * (avg.arc || 0) + 0.004 * (avg.moveSpeed || 0)));
  const dps = hit / interval;
  const damage = (dps * uptime + (dodge / cycle) * power * areaDodge / 100) * seconds;
  return { hit: hit, interval: interval, dps: dps, seconds: seconds, damage: damage, stage: stage, level: level };
}

// 선택지를 가집니다 (src/perk.js의 takePerk와 같은 규칙. 여기서는 game이 아닌 perks 객체에 넣습니다)
function take(perks, choice) {
  const perk = choice.perk;
  const value = perk.values[choice.rarity];
  const owned = perks[perk.id];
  if (owned && perk.when === "always") {
    perks[perk.id] = { rarity: Math.max(owned.rarity, choice.rarity), total: owned.total + value, picks: owned.picks + 1 };
  } else {
    perks[perk.id] = { rarity: choice.rarity, total: value, picks: 1 };
  }
}

// 무기 강화석 하나를 썼을 때 오르는 단계를 굴립니다(게임의 shop.js와 같은 확률표)
function rollStone() {
  let point = Math.random();
  for (const g of CONFIG.stone.gains) { point -= g.chance; if (point < 0) return g.stages; }
  return CONFIG.stone.gains[CONFIG.stone.gains.length - 1].stages;
}

// 기지: 강화석을 먼저 쓰고(무기가 끝 단계면 팔고), 돈이 떨어질 때까지 고릅니다. 가진 선택지와 강화석으로 오른 단계를 돌려줍니다
//   stones  가진 무기 강화석 수(적지 않으면 0) / policy "use"(기본: 끝 단계가 아니면 쓴다) 또는 "sell"(전부 판다. 견줘 보는 용도)
//   bossTime 보스전 시간(초) = 귀환할 때 남은 시간. 보스전의 길이에 따라 좋은 선택지가 달라지므로 고를 때의 계산에 넣습니다
export function simulateBase(money, charId, skill, stones, policy, bossTime) {
  let perks = {};
  let picks = 0;
  let stoneStages = 0;
  let sold = 0;
  for (let i = 0; i < (stones || 0); i++) {
    if (policy !== "sell" && 1 + stoneStages < CONFIG.weapon.maxStage) {
      stoneStages = Math.min(CONFIG.weapon.maxStage - 1, stoneStages + rollStone());
    } else {
      money += CONFIG.stone.sellPrice;
      sold += 1;
    }
  }
  while (money >= base.drawPrice) {
    game.perks = perks;                 // rollChoices는 game.perks를 보고 나올 수 있는 것을 정합니다
    const choices = rollChoices();
    let chosen = choices[randInt(0, choices.length - 1)];
    if (Math.random() < skill.smart) {
      // 보스전 피해가 가장 커지는 것을 고릅니다
      let best = -1;
      for (const c of choices) {
        const trial = Object.assign({}, perks);
        take(trial, c);
        const d = expectedFight(trial, charId, skill, stoneStages, bossTime).damage;
        if (d > best) { best = d; chosen = c; }
      }
    }
    perks = Object.assign({}, perks);
    take(perks, chosen);
    money -= base.drawPrice;
    picks += 1;
  }
  return { perks: perks, picks: picks, stoneStages: stoneStages, sold: sold };
}

// ── 여러 판 돌리기 ──

function percentile(sorted, p) {
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
}

// 한 판(파밍 → 기지 → 보스전)을 계산해 한 줄로 돌려줍니다
//   returnAt  귀환 시점(초. simulateFarming)
// 귀환하지 못한 판(판 실패)은 보스에 도전하지 못하므로 failed만 true이고 나머지는 0입니다
function runOnce(skill, charId, policy, returnAt) {
  const farm = simulateFarming(skill, charId, returnAt);
  if (!farm.returned) {
    return { failed: true, floor: farm.floor, money: 0, picks: 0, pct: 0, dps: 0, stage: 1, level: 1, kills: farm.kills, altars: farm.altars, stones: farm.stones, bossTime: 0 };
  }
  const b = simulateBase(farm.money, charId, skill, policy === "none" ? 0 : farm.stones, policy, farm.bossTime);
  const fight = expectedFight(b.perks, charId, skill, b.stoneStages, farm.bossTime);
  return { failed: false, floor: farm.floor, money: farm.money, picks: b.picks, pct: Math.min(100, fight.damage / CONFIG.boss.hp * 100),
    dps: fight.dps, stage: fight.stage, level: fight.level, kills: farm.kills, altars: farm.altars, stones: farm.stones, bossTime: farm.bossTime };
}

// 귀환 시점을 견줍니다: RETURN_AT의 값마다 runs판을 돌려 한 줄씩 돌려줍니다(무기 하나, 실력 하나)
//   failed 판 실패율(%. 파밍 중에 시계가 0) / kill 보스 처치율(%. 실패한 판까지 넣은 전체 판 기준)
//   아래 넷은 귀환한 판만의 값: floor 귀환한 층(중간값) / money 번 돈(중간값) / picks 고른 퍼크 수(중간값) / bossTime 보스전 시작 시간(평균)
//   pct 보스 체력을 깎은 비율(전체 판의 중간값. %)
export function simulateReturn(skillName, charId, runs, policy) {
  const skill = SKILLS[skillName];
  const table = [];
  for (const returnAt of RETURN_AT) {
    const rows = [];
    for (let i = 0; i < runs; i++) rows.push(runOnce(skill, charId, policy, returnAt));
    const back = rows.filter(function (r) { return !r.failed; });   // 귀환한 판
    const median = function (list, key) {
      if (list.length === 0) return 0;
      const sorted = list.map(function (r) { return r[key]; }).sort(function (a, b) { return a - b; });
      return percentile(sorted, 0.5);
    };
    table.push({
      returnAt: returnAt,
      failed: (runs - back.length) / runs * 100,
      floor: median(back, "floor"), money: median(back, "money"), picks: median(back, "picks"),
      bossTime: back.length > 0 ? back.reduce(function (sum, r) { return sum + r.bossTime; }, 0) / back.length : 0,
      pct: median(rows, "pct"),
      kill: rows.filter(function (r) { return r.pct >= 100; }).length / runs * 100,
    });
  }
  return table;
}

// runs판을 돌려 요약합니다
//   policy    무기 강화석을 어떻게 하는지: "use"(기본) / "sell"(전부 판다) / "none"(강화석이 없는 것으로 친다. 넣기 전과 견줄 때)
//   returnAt  귀환 시점(초). 적지 않으면 DEFAULT_RETURN_AT. 귀환하지 못한 판(판 실패)은 돈과 보스 피해가 0으로 들어갑니다
export function simulate(skillName, charId, runs, policy, returnAt) {
  const skill = SKILLS[skillName];
  const rows = [];
  for (let i = 0; i < runs; i++) rows.push(runOnce(skill, charId, policy, returnAt || DEFAULT_RETURN_AT));
  const mean = function (key) { return (rows.reduce(function (sum, r) { return sum + r[key]; }, 0) / runs); };
  // 강화석 개수의 분포: 0개, 1개, … 6개 이상인 판의 비율
  const share = [];
  for (let n = 0; n <= 6; n++) {
    const count = rows.filter(function (r) { return n === 6 ? r.stones >= 6 : r.stones === n; }).length;
    share.push((n === 6 ? "6+" : n) + "개 " + (count / runs * 100).toFixed(0) + "%");
  }
  const col = function (key) { return rows.map(function (r) { return r[key]; }).sort(function (a, b) { return a - b; }); };
  const three = function (key, digits) {
    const s = col(key);
    return [0.1, 0.5, 0.9].map(function (p) { return percentile(s, p).toFixed(digits || 0); }).join(" / ");
  };
  const rate = function (test) { return (rows.filter(test).length / runs * 100).toFixed(1) + "%"; };
  return {
    "도달 층 (하위 10% / 중간 / 상위 10%)": three("floor"),
    "번 돈": three("money"),
    "고른 횟수": three("picks"),
    "무기 단계": three("stage"),
    "레벨": three("level"),
    "쉬지 않고 때릴 때 초당 피해": three("dps"),
    "보스 체력을 깎은 비율(%)": three("pct"),
    "보스 처치율": rate(function (r) { return r.pct >= 100; }),
    "판 실패율(파밍 중 시계 0)": rate(function (r) { return r.failed; }),
    "보스전 시작 시간(초)": three("bossTime"),
    "잡은 일반 몹 (평균)": mean("kills").toFixed(1),
    "침식 제단에 바친 횟수 (평균)": mean("altars").toFixed(2),
    "무기 강화석 (평균 / 중간값)": mean("stones").toFixed(2) + " / " + percentile(col("stones"), 0.5),
    "무기 강화석의 분포": share.join(" · "),
    "10층 이상 도달": rate(function (r) { return r.floor >= 10; }),
    "보스 체력 50% 이상": rate(function (r) { return r.pct >= 50; }),
  };
}

// 글을 화면 폭 width칸에 맞춰 오른쪽을 빈칸으로 채웁니다(한글은 두 칸으로 셉니다. 표의 열을 맞추는 데 씁니다)
function pad(text, width) {
  let used = 0;
  for (const ch of String(text)) used += ch.charCodeAt(0) > 0x2e7f ? 2 : 1;
  return String(text) + " ".repeat(Math.max(0, width - used));
}

// 귀환 시점을 견주는 표를 찍습니다: npm run sim -- return [판 수] [캐릭터]
function printReturnTables(runs, charIds) {
  console.log("귀환 시점 비교: " + runs + "판씩 · 판의 시계 " + CONFIG.run.totalTime + "초(파밍과 보스전이 나눠 씀) · 보스 체력 " + CONFIG.boss.hp);
  console.log("X = 방을 끝냈을 때 남은 시간이 X초 이하면 그 방에서 귀환. 귀환하기 전에 시계가 0이 되면 판 실패(보스 도전 못 함)");
  console.log("(어림 계산입니다. 귀환 층, 번 돈, 고른 퍼크, 보스전 시작 시간은 귀환한 판만의 값이고(앞 셋은 중간값, 시작 시간은 평균),");
  console.log(" 판 실패율과 처치율은 전체 판 기준입니다)\n");
  const heads = [["X(초)", 7], ["귀환 층", 9], ["번 돈", 8], ["고른 퍼크", 11], ["보스전 시작", 13], ["판 실패율", 11], ["깎은 체력", 11], ["처치율", 8]];
  for (const charId of charIds) {
    for (const skillName in SKILLS) {
      console.log("■ " + CONFIG.characters[charId].name + " · 실력 " + skillName);
      console.log("  " + heads.map(function (h) { return pad(h[0], h[1]); }).join(""));
      const table = simulateReturn(skillName, charId, runs, "use");
      let best = table[0];
      for (const row of table) if (row.kill > best.kill) best = row;
      for (const row of table) {
        const cells = [row.returnAt, row.floor, row.money, row.picks, row.bossTime.toFixed(0) + "초", row.failed.toFixed(1) + "%", row.pct.toFixed(0) + "%", row.kill.toFixed(1) + "%"];
        console.log("  " + cells.map(function (c, i) { return pad(c, heads[i][1]); }).join("") + (row === best ? " ← 처치율 최고" : ""));
      }
      console.log();
    }
  }
}

// 터미널에서 직접 실행했을 때만 표를 찍습니다 (다른 파일이 가져다 쓸 때는 찍지 않음)
if (typeof process !== "undefined" && process.argv[1] && process.argv[1].endsWith("simulate.mjs") && process.argv[2] === "return") {
  printReturnTables(Number(process.argv[3]) || 2000, process.argv[4] ? [process.argv[4]] : Object.keys(CONFIG.characters));
} else if (typeof process !== "undefined" && process.argv[1] && process.argv[1].endsWith("simulate.mjs")) {
  const runs = Number(process.argv[2]) || 3000;
  // 넷째 값: 무기 강화석을 어떻게 하는지(use 기본 / sell 전부 판다 / none 강화석이 없는 것으로). 예: node tools/simulate.mjs 4000 sword sell
  // 다섯째 값: 귀환 시점(초. 적지 않으면 DEFAULT_RETURN_AT). 예: node tools/simulate.mjs 4000 sword use 90
  const policy = process.argv[4] || "use";
  const returnAt = Number(process.argv[5]) || DEFAULT_RETURN_AT;
  console.log("밸런스 시뮬레이션: " + runs + "판씩 · 판의 시계 " + CONFIG.run.totalTime + "초 · 귀환 시점 " + returnAt + "초 이하 · 보스 체력 " + CONFIG.boss.hp + " · 고를 때마다 돈 " + base.drawPrice);
  console.log("(어림 계산입니다. 실력 가정은 tools/simulate.mjs의 SKILLS. 귀환하지 못한 판은 돈과 보스 피해가 0으로 들어갑니다)\n");
  if (policy !== "use") console.log("(무기 강화석: " + policy + ")\n");
  for (const charId of process.argv[3] ? [process.argv[3]] : ["sword"]) {
    for (const skillName in SKILLS) {
      console.log("■ " + CONFIG.characters[charId].name + " · 실력 " + skillName);
      const result = simulate(skillName, charId, runs, policy, returnAt);
      for (const key in result) console.log("  " + key.padEnd(28, " ") + result[key]);
      console.log();
    }
  }
}
