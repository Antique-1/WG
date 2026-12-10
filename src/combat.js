import * as THREE from "three";
import { CONFIG } from "./config.js";
import { randInt, disposeObject } from "./utils.js";
import { scene } from "./scene.js";
import { markGlow } from "./postfx.js";
import { game, enemies } from "./state.js";
import { burnTime } from "./timer.js";
import { getStat, ownedAreas, setValue, onAttackStart, onAttackEnd, onKill, executeLine, burnActive, burnEvery, ownedEffect } from "./perk.js";
import { getDamage, getAttackInterval, getAttackRange, getAttackArc, getCritMult, getCritChance, getKnockback, getCharacter } from "./progress.js";
import { player, showSwing } from "./player.js";
import { removeEnemy } from "./enemy.js";
import { spawnDrops, spawnRelicDrop } from "./drop.js";
import { spawnDamageText } from "./damagetext.js";
import { getChestTarget, hitChest } from "./chest.js";
import { playSound, playSwing } from "./sound.js";
import { hitFx, debrisFx } from "./vfx.js";

// ─────────────────────────────────────────────
// 전투: 플레이어의 공격이 무엇에 맞는지 판정하고 결과를 적용합니다
// (플레이어와 적 양쪽을 다 알아야 하는 규칙이라 따로 둡니다)
// 공격이 맞는 대상은 적과 황금 상자 두 가지입니다
//
// 한 대의 피해 = 공격력(getDamage) × (1 + 퍼크의 "피해 증가") × 치명타
// 퍼크의 효과는 perk.js에 물어서 얻습니다(getStat). 이 파일은 퍼크를 하나하나 알지 못합니다.
// 퍼크는 탑의 몹, 엘리트, 보스, 허수아비에게 똑같이 발동합니다(2026-11-24). "피해 증가"는 맞은 적마다 따로 묻습니다:
// "빈틈인 적에게 피해 +N%"가 한 번의 휘두르기에 맞은 적들 가운데 빈틈인 적에게만 붙어야 하기 때문입니다(getStat("damage", 적))
//
// 눈에 보이는 퍼크(디렉터, 2026-11-28. D-1단계)와 이 파일:
//   처형        어떤 피해든 여기(damageEnemy)를 지나므로 여기서 봅니다: 맞은 뒤의 체력이 기준 이하면 그 자리에서 처치(흰 섬광)
//   시간 동결   적이 죽으면 perk.js의 onKill에 알립니다
//   시간 연소   휘두를 때마다 시간을 씁니다(attack의 끝)
//   마법 칼날, 연쇄 번개, 균열, 질주 베기   magic.js가 맡습니다. 이 파일은 휘두를 때마다 "이렇게 휘둘렀다"만 알리고(onSwing으로 등록한 함수),
//               magic.js는 피해를 줄 때 이 파일의 strike를 부릅니다: 공격력의 % × 그 적에 대한 피해 증가 × 치명타. 휘두르기와 같은 계산 경로입니다
//               (magic.js가 이 파일을 가져다 쓰므로, 이 파일이 magic.js를 부르면 서로 물립니다. timer.js의 onTimeUp과 같은 방법입니다)
// ─────────────────────────────────────────────

// 휘두를 때마다 부를 함수(magic.js가 등록). info: { hits 맞은 적들의 자리 [{ enemy, x, z }](가까운 순), crit 치명타였는지 }
// (듣는 쪽이 둘이 됐습니다: magic.js와 pet.js(연계). 등록한 차례대로 부릅니다. 2026-11-28)
const swingHandlers = [];
export function onSwing(handler) {
  swingHandlers.push(handler);
}

// 플레이어 앞의 부채꼴 안에, (x, z)에 있는 반지름 radius짜리 대상이 들어오는지 판정합니다.
// 방법: 거리 확인 → 바라보는 방향과의 각도 확인. 들어오면 플레이어에서 대상까지의 거리를, 아니면 -1을 돌려줍니다
function swingDistance(x, z, radius) {
  const dx = x - player.position.x;
  const dz = z - player.position.z;
  const dist = Math.hypot(dx, dz);
  if (dist > getAttackRange() + radius) return -1;

  // 바라보는 방향(fx, fz)과 대상 방향의 내적 = 사이 각도의 코사인 (아주 가까우면 각도 무시)
  const fx = Math.sin(player.rotation.y);
  const fz = Math.cos(player.rotation.y);
  const dot = dist > 0.0001 ? (dx * fx + dz * fz) / dist : 1;
  const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
  if (dist > 1.0 && angle > getAttackArc() / 2) return -1;
  return dist;
}

// 적 하나에게 피해를 줍니다. 넉백과 경직, 죽었을 때의 처리까지 여기서 합니다. crit이면 치명타(데미지 숫자가 크게 나옴)
//   light  퍼크 효과의 피해(마법 칼날, 번개, 균열, 질주 베기)면 true: 피해만 주고 넉백과 멈칫은 주지 않습니다.
//          휘두르기 사이사이에 칼날이 계속 맞으므로, 멈칫까지 주면 몹이 공격을 시작할 틈이 줄어 몹의 규칙이 바뀝니다
// (내보내는 이유: 확인 도구가 몹을 바로 죽여 드랍을 볼 때 씁니다. 게임에서는 이 파일과 strike를 거쳐 magic.js가 부릅니다)
export function damageEnemy(e, damage, crit, light) {
  // 이미 죽은 적은 다시 맞지 않습니다. 한 번에 여러 번 피해가 들어올 때(겹치는 범위 공격, 칼날 여럿) 죽은 적이 구슬을 두 번 떨어뜨리는 것을 막습니다
  if (e.hp <= 0) return;
  // 무적인 적(용 보스가 2페이즈로 넘어가며 포효하는 동안. boss.js)은 맞지 않습니다
  if (e.invulnerable) return;
  const dx = e.group.position.x - player.position.x;
  const dz = e.group.position.z - player.position.z;
  const dist = Math.hypot(dx, dz);

  e.hp -= damage;
  e.flash = 0.12;
  // 데미지 숫자: 맞은 적의 머리 위에
  spawnDamageText(e.group.position.x, e.type.size[1] + 0.4, e.group.position.z, damage, !!crit);
  // 처형(2026-11-28): 맞은 뒤의 체력이 기준 이하면 그 자리에서 처치합니다(몹과 엘리트만. 보스는 그 체력에서 피해가 늘 뿐이고 그 계산은 perk.js의 getStat).
  // 흰 섬광 = 플레이어의 타격(colors.impact)
  if (e.hp > 0 && e.hp <= executeLine(e)) {
    e.hp = 0;
    executeFlash(e.group.position.x, e.group.position.z, e.radius);
    // (효과음 자리) 처형
  }
  e.bar.visible = true;
  e.bar.scale.x = e.barWidth * Math.max(0, e.hp / e.maxHp);

  // 슈퍼아머: 예고·돌진 중인 적은 맞아도 공격을 멈추지 않고 거의 밀려나지 않습니다.
  // 이게 없으면 공격 버튼만 누르고 있어도 적이 영원히 공격을 못 합니다.
  // (플레이어 공격 간격이 적의 예고 시간보다 짧아서 매번 끊기기 때문)
  const armored = e.state === "windup" || e.state === "lunge";
  // 큰 적(엘리트·보스)은 종류 설정의 knockbackMult만큼만 밀립니다
  const typeMult = e.type.knockbackMult === undefined ? 1 : e.type.knockbackMult;
  const knock = getKnockback() * typeMult * (armored ? CONFIG.enemy.armorKnockback : 1);
  if (!light && dist > 0.0001) e.knock.set((dx / dist) * knock, 0, (dz / dist) * knock);

  // 슈퍼아머가 아닐 때만 잠깐 경직.
  // 이미 빈틈(recover) 상태였다면 남은 시간과 비교해 긴 쪽을 유지합니다.
  // 그러지 않으면 공격 후의 긴 빈틈이 한 대 맞는 순간 짧은 경직으로 줄어들어 버립니다
  // 종류 설정에 stunMult가 있으면 그 비율만큼만 멈칫하고, 0이면(보스) 멈칫하지 않습니다
  const stunMult = e.type.stunMult === undefined ? 1 : e.type.stunMult;
  const stun = CONFIG.enemy.hitStun * stunMult;
  // 기절(퍼크 "흘리기")한 적은 맞아도 기절이 풀리지 않습니다: 멈칫으로 바꾸면 긴 기절이 짧은 멈칫으로 줄어듭니다
  if (!light && !armored && stun > 0 && e.state !== "stun") {
    e.timer = e.state === "recover" ? Math.max(e.timer, stun) : stun;
    e.state = "recover";
  }

  if (e.hp <= 0) {
    onKill();   // 퍼크에 "적을 처치했다"를 알립니다(시간 동결)
    // 죽은 자리에 경험치 구슬을 떨어뜨립니다. 몇 묶음인지는 종류 설정의 drops [최소, 최대]에서 뽑습니다(일반 몹 1묶음, 엘리트 5 ~ 6묶음)
    // (보스처럼 drops가 없는 종류는 떨어뜨리지 않습니다. 엘리트의 리롤권은 2026-11-27에 없앴습니다)
    const drops = e.type.drops;
    if (drops) spawnDrops(e.group.position, randInt(drops[0], drops[1]));
    // 엘리트는 낮은 확률로 유물 하나를 떨어뜨립니다(확률은 drop.js가 CONFIG.rooms.eliteRelicChance로 굴립니다. 2026-11-27)
    if (e.kind === "elite") spawnRelicDrop(e.group.position);
    playSound("enemy_die");
    // 처치 파편(vfx.js): 그 적의 몸 색의 조각
    debrisFx(e.group.position.x, e.group.position.z, e.type.color, e.kind === "boss" ? CONFIG.vfx.debris.bossCount : e.kind === "elite" ? CONFIG.vfx.debris.eliteCount : CONFIG.vfx.debris.count, e.radius, e.type.size[1]);
    removeEnemy(e);
  }
}

// 퍼크 효과의 피해 한 번(마법 칼날, 번개, 균열, 질주 베기. magic.js가 부릅니다): 공격력의 percent%를 e에게 줍니다.
// 휘두르기와 같은 계산 경로입니다: 공격력(퍼크의 공격력 증가) × (1 + 그 적에 대한 피해 증가) × 치명타. 처형도 같이 듣습니다(damageEnemy).
//   치명타는 효과가 맞을 때마다 따로 굴립니다. 다만 효과의 치명타와 적중은 다른 효과(균열, 번개)를 다시 부르지 않습니다(끝없이 이어지지 않게).
//   "휘두르기 한 번"에 묶인 피해 증가(세 번째 공격마다, 구르기 직후 첫 공격)는 넣지 않습니다(getStat의 셋째 값. perk.js의 activeAmount)
//   넉백과 멈칫은 주지 않습니다(damageEnemy의 light)
// 준 피해를 돌려줍니다
export function strike(e, percent) {
  if (e.hp <= 0 || e.invulnerable) return 0;
  const crit = Math.random() * 100 < getCritChance();
  const damage = Math.max(1, Math.round(getDamage() * percent / 100 * (1 + getStat("damage", e, true) / 100) * (crit ? getCritMult() : 1)));
  damageEnemy(e, damage, crit, true);
  return damage;
}

// 펫의 공격 한 번(pet.js가 부릅니다. 2026-11-28. D-2단계): 공격력의 percent%를 e에게 줍니다. strike와 같은 계산 경로에 펫의 몫을 더한 것입니다:
//   공격력 × percent% × (1 + 펫의 피해 증가: 무리, 연계(그 적이 연계 중일 때), 소환 세트 3개) × (1 + 그 적에 대한 피해 증가) × 치명타
//   "그 적에 대한 피해 증가"에서 휘두르기에 묶인 것과 "표식"(내 공격에만), "시간 연소"는 뺍니다(getStat의 셋째 값 "pet"). 처형은 같이 듣습니다.
//   넉백과 멈칫은 주지 않습니다. { damage 준 피해, killed 이 공격으로 죽었는지 }를 돌려주고, 맞지 않는 적이면 null
export function petStrike(e, percent) {
  if (e.hp <= 0 || e.invulnerable) return null;
  const crit = Math.random() * 100 < getCritChance();
  const petBonus = getStat("petDamage", e, "pet") + setValue("summon", "petBoost", 0);
  const damage = Math.max(1, Math.round(getDamage() * percent / 100 * (1 + petBonus / 100) * (1 + getStat("damage", e, "pet") / 100) * (crit ? getCritMult() : 1)));
  damageEnemy(e, damage, crit, true);
  return { damage: damage, killed: e.hp <= 0 };
}

// ── 범위 피해 (기지 선택지의 충격파 등) ──

const AREA_FX_TIME = 0.25;   // 범위 표시가 퍼지며 사라지는 시간(초)
const areaFx = [];           // 지금 보이는 범위 표시들. { mesh, time }

// (x, z)를 중심으로 반지름 radius 안의 적 전부에게 damage 피해를 주고, 바닥에 범위를 잠깐 표시합니다
function areaDamage(x, z, radius, damage) {
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.8, radius, 48),
    new THREE.MeshBasicMaterial({
      color: CONFIG.colors.impact, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false,   // 흰색 = 플레이어의 공격
    })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, 0.12, z);
  scene.add(mesh);
  areaFx.push({ mesh: mesh, time: AREA_FX_TIME });
  // (효과음 자리) 범위 피해

  for (const e of enemies.slice()) {
    const d = Math.hypot(e.group.position.x - x, e.group.position.z - z);
    if (d <= radius + e.radius) damageEnemy(e, damage);
  }
}

// 매 프레임 호출: 무적 구르기로 피한 자리가 있으면, 그 자리에 선택지 "잔영"의 범위 피해를 냅니다.
// 피한 사실은 player.js가 perk.js에 알리고, perk.js는 자리만 적어 둡니다(game.perkState.dodgeSpots).
// player.js가 이 파일을 직접 부르지 않는 이유: 이 파일이 player.js를 가져다 쓰고 있어서, 서로 물리게 되기 때문입니다
export function resolveDodgeAreas() {
  const spots = game.perkState.dodgeSpots;
  if (spots.length === 0) return;
  const power = getDamage();
  for (const spot of spots) {
    for (const area of ownedAreas("onDodge")) {
      areaDamage(spot.x, spot.z, area.radius, Math.round(power * area.percent / 100));
    }
  }
  spots.length = 0;   // 처리했으니 비웁니다
}

// 처형의 섬광(2026-11-28): 처치되는 자리의 바닥에서 흰 고리가 빠르게 퍼지며 사라집니다. 범위 표시와 같은 목록에 넣어 같이 흘립니다
function executeFlash(x, z, bodyRadius) {
  const cfg = CONFIG.perkFx.execute;
  const radius = bodyRadius + cfg.flashSize;
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(radius * 0.55, radius, 32),
    new THREE.MeshBasicMaterial({ color: CONFIG.colors.impact, transparent: true, opacity: 1, side: THREE.DoubleSide, depthWrite: false })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, 0.13, z);
  if (CONFIG.perkFx.glow) markGlow(mesh);
  scene.add(mesh);
  areaFx.push({ mesh: mesh, time: cfg.flashTime, total: cfg.flashTime, peak: 1 });
}

// 매 프레임 호출: 범위 표시가 안에서 바깥으로 퍼지며 흐려지게 합니다. 히트 스톱 중에도 보이도록 실제 시간을 받습니다
export function updateAreaFx(rawDt) {
  for (const fx of areaFx.slice()) {
    fx.time -= rawDt;
    const t = Math.max(0, fx.time / (fx.total || AREA_FX_TIME));   // 1에서 시작해 0으로
    fx.mesh.scale.setScalar(1 - 0.5 * t);
    fx.mesh.material.opacity = (fx.peak || 0.8) * t;
    if (fx.time <= 0) {
      scene.remove(fx.mesh);
      disposeObject(fx.mesh);
      areaFx.splice(areaFx.indexOf(fx), 1);
    }
  }
}

// ── 공격 ──

// 이번 공격 뒤에 다음 공격까지 기다리는 시간(초).
// 보통은 공격 간격 그대로입니다. 연타(캐릭터 설정의 burst)가 있으면 몇 대를 빠르게 이어 치고 잠깐 쉬는 리듬이 됩니다:
// 묶음 안에서는 간격 × quick, 묶음의 마지막 대 뒤에는 그만큼 길게 쉬어서 평균은 공격 간격과 같습니다(쉬지 않고 때릴 때의 초당 피해가 그대로)
function nextAttackWait() {
  const interval = getAttackInterval();
  const burst = getCharacter().burst;
  if (!burst) return interval;
  // 한동안 공격을 쉬었으면 새 묶음의 첫 대부터
  if (game.sinceAttack > burst.resetGap + interval) game.burstCount = 0;
  game.burstCount = (game.burstCount % burst.hits) + 1;
  const last = game.burstCount >= burst.hits;   // 묶음의 마지막 대인지
  return interval * (last ? burst.hits - (burst.hits - 1) * burst.quick : burst.quick);
}

export function attack() {
  // 대기 시간을 새로 재되, 프레임 도중에 이미 지나간 자투리(0 이하인 attackCd)를 빼고 시작합니다.
  // 이렇게 해야 평균 공격 간격이 화면 주사율과 관계없이 설정값과 같아집니다(이유는 player.js의 updatePlayer)
  game.attackCd = Math.min(game.attackCd, 0) + nextAttackWait();
  game.sinceAttack = 0;
  showSwing(getAttackRange(), getAttackArc());   // 지금의 공격 거리와 각도대로 궤적을 보여 줌
  playSwing();   // 휘두르는 소리 둘을 번갈아

  // 몇 번째 공격인지 셉니다. 이 호출 뒤부터 "세 번째 공격마다" 조건의 선택지가 켜진 상태로 계산됩니다
  const third = onAttackStart();

  // 이번 공격의 피해를 정합니다. 조건이 맞는 퍼크의 효과는 getStat이 알아서 합쳐 줍니다
  const power = getDamage();                                   // 공격력 (무기 × 캐릭터 × 퍼크의 공격력 증가)
  const crit = Math.random() * 100 < getCritChance();          // 치명타가 났는지(퍼크의 확률 + 강타 세트 2단계). 한 번 휘두를 때 한 번 굴립니다
  const critMult = crit ? getCritMult() : 1;
  // 적 하나에게 들어가는 피해: 그 적을 넘겨 "피해 증가"를 묻습니다(빈틈인 적에게만 붙는 퍼크가 있어서 적마다 다를 수 있습니다)
  const damageTo = function (e) {
    return Math.round(power * (1 + getStat("damage", e) / 100) * critMult);
  };

  // 연타 세트: 이번 공격이 한 번 더 들어갑니다(맞은 적마다 같은 피해를 한 번 더).
  //   1단계(3개) 일정 확률로 / 2단계(6개) 세 번째 공격은 반드시(나머지 공격은 1단계의 확률 그대로)
  const twice = (third && setValue("combo", "extraHitOnThird", false)) || Math.random() < setValue("combo", "extraHitChance", 0);

  let hitAny = false;
  let hitFoe = false;    // 적을 맞혔는지(상자만 맞혔으면 상자의 소리만 냅니다)
  let hitBoss = false;
  const hits = [];   // 이번 휘두르기에 맞은 적들 { enemy, x, z, dist }. 맞은 순간의 자리를 적어 둡니다(그 적이 이 공격에 죽어도 번개와 균열의 출발점으로 씁니다)

  // 1) 적: 부채꼴 안에 있는 적 전부에게 피해
  // 도중에 죽은 적이 목록에서 빠져도 순회가 꼬이지 않도록 복사본(slice)을 돕니다
  for (const e of enemies.slice()) {
    const swingDist = swingDistance(e.group.position.x, e.group.position.z, e.radius);
    if (swingDist < 0) continue;
    hitAny = true;
    hitFoe = true;
    if (e.kind === "boss") hitBoss = true;
    hits.push({ enemy: e, x: e.group.position.x, z: e.group.position.z, dist: swingDist });
    const damage = damageTo(e);
    damageEnemy(e, damage, crit);
    if (twice && e.hp > 0) damageEnemy(e, damage, crit);
  }

  // 2) 황금 상자: 부채꼴 안에 있으면 한 대 때린 것으로 칩니다.
  //    상자는 피해량을 따지지 않고 "몇 번 때렸는지"만 셉니다(무기가 강해도 여는 시간은 같음)
  const chest = getChestTarget();
  if (chest && swingDistance(chest.x, chest.z, chest.radius) >= 0) {
    hitAny = true;
    hitFx(chest.x, chest.z, player.position.x, player.position.z, chest.radius, false);
    hitChest(player.position);   // 플레이어의 자리를 넘겨, 상자가 맞은 반대쪽으로 흔들리게 합니다
  }

  // 3) 세 번째 공격의 범위 피해(충격파): 맞았는지와 관계없이 플레이어 주변에 터집니다
  if (third) {
    for (const area of ownedAreas("third")) {
      areaDamage(player.position.x, player.position.z, area.radius, Math.round(power * area.percent / 100));
    }
  }

  if (hitAny) {
    game.hitStop = 0.05;
    // 치명타는 화면이 더 크게 흔들립니다
    game.shake = Math.max(game.shake, crit ? 0.5 : 0.25);
    // 맞은 소리: 보스를 맞혔거나 치명타면 무거운 소리(상자만 맞혔으면 chest.js가 상자의 소리를 냅니다)
    //   보통의 타격 소리는 CONFIG.sound.hitSound(디렉터가 고른 후보 A)를 hitVolume배로: 휘두르는 소리와 같이 나서 조금 낮춥니다(2026-12-10)
    if (hitFoe) {
      if (hitBoss || crit) playSound("hit_heavy");
      else playSound(CONFIG.sound.hitSound, { volume: CONFIG.sound.hitVolume });
    }
    // 타격 섬광(vfx.js): 맞은 적마다 그 몸의 플레이어 쪽에
    for (const h of hits) hitFx(h.x, h.z, player.position.x, player.position.z, h.enemy.radius, crit);
  }

  // 시간 연소(2026-11-28): 타고 있는 동안에는 휘두를 때마다(맞았는지와 관계없이) 시간을 씁니다. 피해 증가는 위의 damageTo가 이미 넣었습니다(getStat의 burning 조건).
  // 피해를 다 계산한 뒤에 씁니다: 이 소모로 남은 시간이 기준 아래로 내려가도 이번 공격까지는 늘어난 피해로 들어갑니다
  // 쓰는 간격은 캐릭터마다 다릅니다(perk.js의 burnEvery): 쌍검은 공격 2번에 한 번, 나머지는 공격마다. 피해 증가는 모든 공격에 붙습니다
  if (burnActive()) {
    game.burnSwings += 1;
    if (game.burnSwings % burnEvery() === 0) burnTime(ownedEffect("burn").perk.cost);
  }

  // 공격이 끝났음을 알립니다(적중 누적 증가, "구르기 직후 첫 공격" 소모)
  onAttackEnd(hitAny);

  // 눈에 보이는 퍼크(마법 칼날, 연쇄 번개, 균열)에 "이렇게 휘둘렀다"를 알립니다(magic.js). 맞은 적은 가까운 순서로
  if (swingHandlers.length > 0) {
    hits.sort(function (a, b) { return a.dist - b.dist; });
    for (const handler of swingHandlers) handler({ hits: hits, crit: crit });
  }
}
