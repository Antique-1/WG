import * as THREE from "three";
import { CONFIG } from "./config.js";
import { rand, randInt, disposeObject, hexToCss } from "./utils.js";
import { scene } from "./scene.js";
import { markGlow } from "./postfx.js";
import { addOutline } from "./outline.js";
import { applyInk } from "./ink.js";
import { makeEnemyBody, addCracks, paintEnemy } from "./enemylook.js";
import { game, room, enemies } from "./state.js";
import { collide, makeLabel } from "./room.js";
import { player, hitPlayer } from "./player.js";
import { getStat } from "./perk.js";
import { cellAt, pickCells, warnCells, erodeCells, releaseOwner, clearErosion } from "./erosion.js";
import { playSound } from "./sound.js";

// ─────────────────────────────────────────────
// 적: 생성, 제거, 행동
//
// 적의 종류(kind)는 CONFIG.enemy.types에 정의돼 있습니다.
//   melee    근접 몹: 바짝 붙어서 앞쪽 부채꼴을 휘두름
//   lunger   돌진 몹: 멀리서 방향을 정한 뒤 직선으로 돌진
//   shooter  사수(2026-11-27. 2026-12-04부터 1층부터): 플레이어와 거리를 유지하며 보라 예고선 뒤 투사체를 쏨. 체력이 낮음
//   eroder   침식술사(2026-11-27. 11층부터): 사수보다 멀리서, 플레이어 둘레의 바닥 칸을 예고 → 침식시킴(erosion.js). 잡으면 그 칸들이 사라짐
//   boss     보스(용. 2026-11-27): 몸의 기본값만 이 종류에 있고 패턴과 페이즈는 boss.js가 움직입니다(updateEnemies는 건너뜀)
//   elite    엘리트(2026-11-27): 따로 정의된 종류가 아니라, 그 구간에 나오는 종류 하나를 키우고(CONFIG.enemy.elite) 특성을 붙인 것입니다
//            (makeEliteType). 적의 kind는 "elite"이고 원래 종류는 baseKind, 특성은 traits(신속, 침식 흔적)
//   (그전의 elite 종류는 근접·돌진·장판·투사체를 전부 썼습니다)
//
// 방 하나의 몹 구성(2026-11-27): 구간(바이옴)마다 CONFIG.enemy.mix의 비율대로 몹 수를 나눕니다(spawnRoomEnemies).
//
// 공격 방식은 넷이고 종류의 설정에 적힌 공격만 씁니다: melee(휘두르기), lunge(돌진), projectile(투사체), erode(칸 침식).
// 여럿을 가진 종류는 가까운 공격부터 고릅니다. 투사체와 칸 침식은 한 번 쓰면 cooldown(침식은 every) 동안 다시 쓰지 않습니다.
// stopAt이 있는 종류(사수, 침식술사)는 그 거리까지 다가오면 그 자리에 서서 공격합니다. 플레이어가 가까워져도 물러나지 않습니다
// (디렉터, 2026-11-27: 몹은 도망치지 않는다. 그전에는 keep 범위를 유지하려고 물러나서 쫓아다녀야 했고 전투가 늘어졌습니다)
//
// 위험도 단계(dangerTier. CONFIG.enemy.danger): 몹 수와 체력은 층과 관계없이 일정하고, 구간마다 정해진 단계(zoneTiers: 1 ~ 10층 0단계, 11 ~ 20층 2단계)에 따라
//   맞았을 때 잃는 시간, 예고 시간, 동시에 예고할 수 있는 몹의 수, 추가 행동이 달라집니다.
//   추가 행동(그 단계의 patterns에 이름이 있고 종류에 수치가 있을 때만):
//     combo       휘두르기를 마치면 플레이어 쪽으로 돌아서서 짧은 예고 뒤 한 번 더 휘두름(2연타)
//     redirect    돌진을 마치면 플레이어 쪽으로 방향을 다시 잡고 짧은 예고 뒤 한 번 더 돌진
//   (근접 몹의 장판 area와 돌진 몹의 투사체 projectile은 2026-11-27에 없앴습니다: 침식술사와 사수가 그 역할을 맡습니다)
//   보스는 단계와 관계없이 0단계처럼 행동합니다
//
// 적은 항상 아래 상태 중 하나이고, 상태마다 하는 일과 다음 상태로 넘어가는 조건이 다릅니다.
//   chase   추적: 플레이어에게 걸어감(stopAt이 있으면 그 거리에서 섬) → 쓸 수 있는 공격의 시작 거리 안에 들어오면 windup
//   windup  예고: 방향을 고정하고 멈춰서 공격 준비 → 휘두르기면 그 자리에서 치고 recover(2연타면 한 번 더 windup)
//                                                   돌진이면 lunge, 투사체면 쏘고 recover, 칸 침식이면 칸들의 예고를 시작하고 recover
//           동시에 예고할 수 있는 몹의 수가 단계마다 정해져 있어서, 자리가 없으면 chase에서 그 자리에 멈춰 기다립니다
//   lunge   돌진: 고정한 방향으로 직진            → 돌진 시간이 끝나면 recover(방향 전환이 남았으면 다시 windup)
//   recover 빈틈: 아무것도 못 함(반격 기회)       → 시간이 끝나면 chase
//           (맞아서 잠깐 멈칫할 때도 이 상태를 씁니다. 공격을 마친 뒤의 진짜 빈틈일 때만 gap이 true입니다)
//   stun    기절(2026-11-28. 퍼크 "흘리기"): 하던 공격과 예고를 멈추고 서 있음 → 시간이 끝나면 chase.
//           빈틈이 아닙니다(gap은 false). 머리 위에 흰 표시가 돕니다. 기절한 동안에는 맞아도 멈칫(recover)으로 바뀌지 않습니다(combat.js)
// 플레이어에게 맞았을 때의 상태 변화는 combat.js의 attack()에 있습니다
// ─────────────────────────────────────────────

// 계산용 임시 벡터 (매번 새로 만들지 않도록 재사용)
const tmp = new THREE.Vector3();
const probe = new THREE.Vector3();

// ── 위험도 단계 ──
// 디버그 키(H)로 고정한 단계. null이면 층 번호로 계산합니다
let tierOverride = null;

// 지금의 위험도 단계(0부터). 지금 방의 구간의 단계(floor.js가 방에 들어갈 때 enemy.danger.zoneTiers에서 골라 game.dangerTier에 적음)이고, 표보다 높으면 표의 마지막 단계입니다
export function getDangerTier() {
  const top = CONFIG.enemy.danger.tiers.length - 1;
  if (tierOverride !== null) return Math.min(top, tierOverride);
  return Math.min(top, game.dangerTier);
}

// 디버그용: 단계를 자동 → 0 → 1 → 2 → 자동 … 차례로 바꿉니다. 고정한 단계(자동이면 null)를 돌려줍니다.
// 이미 방에 있는 몹에게도 바로 적용됩니다(단계는 몹을 만들 때가 아니라 공격할 때마다 읽습니다)
export function cycleDangerTier() {
  const count = CONFIG.enemy.danger.tiers.length;
  if (tierOverride === null) tierOverride = 0;
  else if (tierOverride + 1 < count) tierOverride += 1;
  else tierOverride = null;
  return tierOverride;
}

// 보스는 단계와 관계없이 처음 모습 그대로입니다
const BOSS_TIER = { hitPenalty: 1, windup: 1, maxWindups: Infinity, patterns: [] };

function tierFor(e) {
  return e.kind === "boss" ? BOSS_TIER : CONFIG.enemy.danger.tiers[getDangerTier()];
}

// 이 몹이 지금 단계에서 name 행동을 쓰는지: 단계의 목록에 있고, 종류에 그 수치가 적혀 있어야 합니다
function uses(tier, type, name) {
  return tier.patterns.indexOf(name) !== -1 && !!type[name];
}

// 이 몹에게 맞았을 때 잃는 시간(초). 단계의 배수를 곱하고 소수 첫째 자리까지
function penaltyOf(e) {
  return Math.round(e.hitPenalty * tierFor(e).hitPenalty * 10) / 10;
}

// 공격 예고 표시를 만듭니다. 예고 중에만 바닥에 보이고 "여기 있으면 맞는다"를 알려 줍니다.
// 적 그룹의 자식으로 넣기 때문에 적이 도는 방향을 그대로 따라갑니다
function makeMarkMaterial() {
  return new THREE.MeshBasicMaterial({
    color: CONFIG.colors.danger, transparent: true, opacity: 0, depthWrite: false,   // 보라 = 위험(공격 예고)
  });
}

function layFlat(mesh) {
  mesh.rotation.x = -Math.PI / 2;  // 세워진 판을 바닥에 눕힘
  mesh.position.y = 0.06;          // 바닥과 겹쳐 깜빡이지 않게 살짝 띄움
  mesh.visible = false;
  return mesh;
}

// 휘두르기 표시: 앞쪽 부채꼴.
// 원의 일부만 그립니다. 시작 각도를 -90도 기준으로 잡아야 눕혔을 때 부채꼴의 가운데가 앞을 향합니다
function createFanMark(melee) {
  const geometry = new THREE.CircleGeometry(melee.reach, 24, -Math.PI / 2 - melee.arc / 2, melee.arc);
  return layFlat(new THREE.Mesh(geometry, makeMarkMaterial()));
}

// 띠 모양 표시: 적의 발밑에서 앞쪽으로 len만큼 뻗는 폭 width의 띠. 돌진 경로(폭은 몸 크기)와 투사체 경로(폭은 투사체 크기)에 씁니다
function createStripMark(width, len) {
  const mesh = layFlat(new THREE.Mesh(new THREE.PlaneGeometry(width, len), makeMarkMaterial()));
  mesh.position.z = len / 2;   // 적의 발밑에서 앞쪽으로 뻗도록
  return mesh;
}

// ── 투사체 ──
// 몹이 쏜 투사체 목록. 몹과 따로 움직이므로(쏜 몹이 죽어도 날아감) 따로 둡니다
const projectiles = [];
const PROJECTILE_HEIGHT = 0.9;   // 날아가는 높이(칸). 캐릭터 몸의 가운데쯤

function fireProjectile(e) {
  const cfg = e.type.projectile;
  // 도형은 투사체마다 따로 만듭니다(치울 때 도형까지 지우므로 같이 쓰면 다른 투사체의 도형이 사라집니다)
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(cfg.radius, 16, 12),
    new THREE.MeshBasicMaterial({ color: CONFIG.colors.danger })   // 보라 = 위험
  );
  addOutline(mesh, "round");
  const start = e.radius + cfg.radius;
  mesh.position.set(e.group.position.x + e.lungeDir.x * start, PROJECTILE_HEIGHT, e.group.position.z + e.lungeDir.z * start);
  scene.add(mesh);
  playSound("shooter_fire");
  projectiles.push({
    mesh: mesh, dir: e.lungeDir.clone(), speed: cfg.speed, radius: cfg.radius,
    owner: e,                    // 쏜 적(퍼크 "흘리기": 무적으로 피하면 이 적이 기절합니다. 이미 죽었어도 문제없습니다)
    left: cfg.range - start,     // 남은 비행 거리
    penalty: penaltyOf(e),       // 쏜 순간의 단계로 정합니다
    spent: false,                // 무적 구르기로 피했으면 다시 맞지 않게
  });
}

// 도구용: 지금 날아가는 투사체의 수
export function projectileCount() {
  return projectiles.length;
}

function removeProjectile(index) {
  const shot = projectiles[index];
  scene.remove(shot.mesh);
  disposeObject(shot.mesh);
  projectiles.splice(index, 1);
}

function updateProjectiles(dt) {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const shot = projectiles[i];
    const pos = shot.mesh.position;
    pos.addScaledVector(shot.dir, shot.speed * dt);
    shot.left -= shot.speed * dt;
    // 벽과 기둥: 충돌 계산이 위치를 밀어냈으면 닿은 것입니다
    probe.copy(pos);
    collide(probe, shot.radius);
    const hitWall = Math.abs(probe.x - pos.x) + Math.abs(probe.z - pos.z) > 1e-6;
    // 플레이어: 바닥에서 본 거리로 판정합니다
    const touching = Math.hypot(pos.x - player.position.x, pos.z - player.position.z) < shot.radius + CONFIG.player.radius;
    if (touching && !shot.spent) {
      const dodged = game.rollInvuln > 0;   // 무적 구르기 중이면 회피(hitPlayer가 회피로 셉니다). 투사체는 그대로 지나갑니다
      hitPlayer(shot.penalty, shot.owner);
      if (dodged) shot.spent = true;
      else { removeProjectile(i); continue; }
    }
    if (shot.left <= 0 || hitWall) removeProjectile(i);
  }
}

// 디버그용 모형(debugview.js): kind 종류 몹의 겉모습만 만든 것. 적 목록에 넣지 않으므로 움직이지도 공격하지도 맞지도 않습니다
export function makeEnemyDummy(kind) {
  const type = CONFIG.enemy.types[kind];
  const group = new THREE.Group();
  // 게임의 몹과 같은 몸(어두운 몸 + 꺼진 균열 + 림 라이트. enemylook.js)
  const body = makeEnemyBody(type.size, type.color);
  const shell = { mat: body.material, crackMat: addCracks(body, type.size), type: type };
  paintEnemy(shell, false, "none", 0);
  // 모형은 매 프레임 칠하는 쪽이 없으므로 그려지기 직전에 다시 칠합니다(림 라이트의 색이 지금 바이옴의 조명색을 따라가게. 바이옴을 바꿔 가며 찍는 도구에서 처음의 색으로 남았습니다)
  body.onBeforeRender = function () { paintEnemy(shell, false, "none", 0); };
  body.position.y = type.size[1] / 2;
  body.castShadow = true;
  addOutline(body, "box");
  group.add(body);
  return group;
}

// 디버그용 모형: 보라색 공격 범위 표시 하나(근접 몹의 휘두르기 예고. 예고가 중간쯤 진행됐을 때의 진하기)
export function makeDangerMarkDummy() {
  const mark = createFanMark(CONFIG.enemy.types.melee.melee);
  mark.material.opacity = 0.15 + 0.4 * 0.6;
  mark.visible = true;
  return mark;
}

// 적을 놓을 자리를 고릅니다(결과는 target에 씀).
// 후보 위치를 여러 개 뽑아서, 이미 놓인 적들과 가장 멀리 떨어진 후보를 고릅니다.
// 완전 무작위로 놓으면 한쪽에 뭉치는 일이 잦은데, 이렇게 하면 빈 곳부터 채워집니다
//
// 플레이어 시작 지점 근처(안전 거리 안)에 떨어진 후보는 세지 않고 다시 뽑습니다.
// 전에는 후보 3개를 뽑고 끝이라, 3개가 전부 안전 거리 안이면 자리를 못 정해서 적이 방 정중앙(0, 0)에 놓였습니다
// (적 100마리 중 1.4마리. 작은 방에서는 정중앙이 안전 거리 안쪽입니다)
const SPAWN_MAX_TRIES = 30;   // 혹시라도 끝없이 도는 것을 막는 안전장치. 보통은 3~5번 안에 끝납니다

function pickSpawnPosition(target, radius) {
  const cfg = CONFIG.enemy;
  let bestGap = -1;
  let found = 0;        // 안전 거리 밖에서 찾은 후보 수
  let farthest = -1;    // 예비용: 안전 거리 안의 후보 중 플레이어에게서 가장 먼 거리
  for (let tries = 0; found < cfg.spawnCandidates && tries < SPAWN_MAX_TRIES; tries++) {
    tmp.set(
      rand(-room.halfW + 1.5, room.halfW - 1.5), 0,
      rand(-room.halfH + 1.5, room.halfH - 1.5)
    );
    collide(tmp, radius);
    // 플레이어 시작 지점 근처는 제외
    const fromPlayer = tmp.distanceTo(player.position);
    if (fromPlayer < cfg.spawnSafeDist) {
      // 쓸 수 있는 후보를 끝내 하나도 못 찾았을 때를 대비해, 그나마 가장 먼 자리를 적어 둡니다
      // (방이 안전 거리보다 작아지게 설정값을 바꿨을 때만 쓰이는 길입니다)
      if (found === 0 && fromPlayer > farthest) {
        farthest = fromPlayer;
        target.copy(tmp);
      }
      continue;
    }
    found += 1;

    // 이 후보에서 가장 가까운 적까지의 거리 (클수록 빈 곳)
    let gap = Infinity;
    for (const other of enemies) {
      gap = Math.min(gap, tmp.distanceTo(other.group.position));
    }
    if (gap > bestGap) {
      bestGap = gap;
      target.copy(tmp);
    }
  }
}

// kind 종류의 적 한 마리를 만들어 방에 놓습니다.
// options로 위치(position), 체력(hp), 맞았을 때 깎이는 시간(hitPenalty)을 직접 정할 수 있습니다(보스용).
// 정하지 않으면 기본값을 씁니다. 체력과 맞았을 때 잃는 시간은 층과 관계없이 일정합니다(위험도 단계의 배수는 맞을 때 곱합니다)
//   options.type  종류 설정을 직접 넘깁니다(CONFIG.enemy.types에 없는 것. 로비의 허수아비, 엘리트(makeEliteType)가 씁니다)
// 만든 적(enemies에 넣은 항목)을 돌려줍니다
export function spawnEnemy(kind, options = {}) {
  const cfg = CONFIG.enemy;
  const type = options.type || cfg.types[kind];
  const radius = type.radius || cfg.radius;

  const group = new THREE.Group();
  // 몸: 적은 어두운 몸 + 침식 균열 + 림 라이트(enemylook.js. 2026-11-29). 정비소의 허수아비는 적이 아니라서 그전의 상자 그대로입니다
  const isFoe = kind !== "dummy";
  const body = isFoe
    ? makeEnemyBody(type.size, type.color)
    : new THREE.Mesh(new THREE.BoxGeometry(type.size[0], type.size[1], type.size[2]), new THREE.MeshStandardMaterial({ color: type.color, roughness: 0.6 }));
  const mat = body.material;
  if (!isFoe) applyInk(mat, "env");   // 허수아비는 방 안의 물건으로 칩니다(먹 그림자의 진하기는 환경의 값. 적의 몸은 makeEnemyBody가 겁니다)
  const crackMat = isFoe ? addCracks(body, type.size) : null;
  body.position.y = type.size[1] / 2;
  body.castShadow = true;
  addOutline(body, "box");   // 어두운 외곽선(밝은 바닥 위에서도 윤곽이 보이게). 몸의 자식이라 공격할 때 몸과 같이 부풉니다
  group.add(body);

  // 체력 막대 (맞기 전에는 숨김). 큰 적은 막대도 길게
  const barWidth = Math.max(1.2, type.size[0] * 1.2);
  // 색은 CONFIG.colors.health(빨강). 적의 체력 막대는 "빨강은 신화 등급 전용" 규칙의 예외입니다(디렉터, 2026-11-22)
  const bar = new THREE.Sprite(new THREE.SpriteMaterial({ color: CONFIG.colors.health, depthTest: false }));
  bar.position.y = type.size[1] + 0.7;
  bar.scale.set(barWidth, 0.13, 1);
  bar.visible = false;
  group.add(bar);

  // 이 종류가 가진 공격마다 예고 표시를 하나씩 만듭니다
  const marks = {};
  if (type.melee) marks.melee = createFanMark(type.melee);
  if (type.lunge) marks.lunge = createStripMark(radius * 2, type.lunge.speed * type.lunge.time);
  if (type.projectile) marks.projectile = createStripMark(type.projectile.radius * 2, type.projectile.range);
  for (const key in marks) group.add(marks[key]);
  // (칸 침식 erode는 몸의 표시가 없습니다: 고른 칸들의 테두리가 깜빡이는 것이 예고입니다. erosion.js)

  // 엘리트의 특성 이름: 체력 막대 위에 짧은 꼬리표로(디렉터, 2026-11-27. "신속 · 침식 흔적"). 맞기 전부터 보입니다(어떤 엘리트인지 미리 알게)
  let traitLabel = null;
  if (type.traits && type.traits.length > 0) {
    const lc = cfg.elite.label;
    const text = type.traits.map(function (id) { return cfg.eliteTraits.list[id].name; }).join(" · ");
    const wide = (text.length * lc.charPx + lc.padPx) / 256;   // 글자 수에 맞춘 꼬리표의 가로(makeLabel의 캔버스는 256 × wide 픽셀)
    traitLabel = makeLabel(text, hexToCss(CONFIG.colors.roomType.elite), wide);
    traitLabel.scale.set(4 * wide * lc.size, lc.size, 1);   // makeLabel은 세로 1칸으로 만듭니다. 글자 크기에 맞게 줄입니다
    traitLabel.position.y = type.size[1] + 0.7 + lc.height;
    group.add(traitLabel);
  }

  if (options.position) group.position.copy(options.position);
  else pickSpawnPosition(group.position, radius);

  scene.add(group);
  // 체력: 기본값 × 종류의 배수. 유물 "굶주린 탑"(mobHp. %)이 있으면 탑의 몹과 엘리트가 그만큼 더 단단합니다.
  // 용과 허수아비는 체력을 직접 받으므로(options.hp) 이 유물과 관계없습니다
  const hp = options.hp || Math.round(cfg.baseHp * type.hpMult * (1 + getStat("mobHp") / 100));
  const opening = cfg.openingDelay;
  const enemy = {
    kind: kind,      // "melee", "lunger", "shooter", "eroder", "elite", "boss"
    baseKind: type.baseKind || kind,   // 엘리트면 원래 종류(키운 종류), 아니면 kind와 같음
    traits: type.traits || [],         // 엘리트의 특성들("swift", "trail")
    type: type,      // 이 종류의 설정값 (CONFIG.enemy.types 안의 항목. 엘리트는 makeEliteType이 만든 것)
    radius: radius,  // 몸 크기(충돌 반지름)
    group: group, body: body, mat: mat, bar: bar, barWidth: barWidth, marks: marks, traitLabel: traitLabel,
    crackMat: crackMat,   // 침식 균열의 재질(예고할 때 보라로 켜집니다. enemylook.js의 paintEnemy). 허수아비는 null
    signal: "none", signalLevel: 0,   // 지금 몸이 알리는 신호(paintEnemy가 적습니다. 도구가 읽습니다)
    hp: hp, maxHp: hp,
    // 한 대 맞히면 깎는 시간(초)의 기본값. 실제로는 위험도 단계의 배수를 곱합니다(penaltyOf)
    hitPenalty: options.hitPenalty || cfg.baseHitPenalty,
    state: "chase", timer: 0,  // 방에 들어오면 바로 쫓아옴
    attack: null,              // 지금 준비 중이거나 하고 있는 공격: "melee", "lunge", "projectile", "erode"
    knock: new THREE.Vector3(),
    lungeDir: new THREE.Vector3(),  // 공격 방향 (예고를 시작하는 순간에 고정)
    lungeHit: false,                // 이번 돌진에서 이미 플레이어와 닿았는지
    gap: false,                     // 공격을 마친 뒤의 빈틈인지 (맞아서 잠깐 멈칫한 것과 구분. "보스가 빈틈일 때" 조건용)
    windupTotal: 0,                 // 지금 예고의 전체 시간(진행 정도를 계산하는 데 씀)
    comboLeft: 0,                   // 남은 연속 휘두르기 횟수
    redirectLeft: 0,                // 남은 방향 전환 돌진 횟수
    // 투사체·칸 침식을 다시 쓰기까지 남은 시간. 방에 들어오자마자 한꺼번에 쏘지 않게 처음에는 openingDelay 안에서 무작위로 시작합니다
    cool: { projectile: rand(opening[0], opening[1]), erode: rand(opening[0], opening[1]) },
    flash: 0,
    stunPending: 0,                 // 퍼크 "흘리기"가 적어 둔 기절 시간(초. player.js의 hitPlayer). 다음 프레임에 기절 상태로 들어가며 0이 됩니다
    stunMark: null,                 // 기절 표시(머리 위에 도는 흰 조각들). 처음 기절할 때 만듭니다
  };
  enemies.push(enemy);
  return enemy;
}

// 로비의 허수아비(lobby.js가 부릅니다): 맞기만 하는 표적 하나를 (x, z)에 놓고 돌려줍니다.
// 적 목록(enemies)에 들어가므로 플레이어의 공격이 탑의 몹과 똑같은 계산으로 들어갑니다(피해, 치명타, 추가타, 데미지 숫자).
// 체력이 아주 커서 죽지 않고, 로비에서는 updateEnemies를 부르지 않으므로 움직이거나 공격하지 않습니다.
// 맞았을 때의 번쩍임은 flashEnemy로 lobby.js가 처리합니다. 치울 때는 다른 적처럼 removeEnemy나 clearEnemies
export function spawnDummy(x, z, type) {
  return spawnEnemy("dummy", { type: type, position: new THREE.Vector3(x, 0, z), hp: 1e9 });
}

// 도구용: 멈춰 둔 장면에서 적 e의 몸빛을 정합니다(signal: "none" / "windup" / "strike". level 0 ~ 1). 게임에서는 updateEnemies와 boss.js가 매 프레임 정합니다
export function poseSignal(e, signal, level) {
  paintEnemy(e, false, signal, level === undefined ? 0.9 : level);
}

// 맞은 순간의 흰 번쩍임만 처리합니다(updateEnemies가 돌지 않는 로비의 허수아비용. 탑의 몹은 updateEnemies가 같은 일을 합니다)
export function flashEnemy(e, dt) {
  e.flash = Math.max(0, e.flash - dt);
  if (e.flash > 0) {
    e.mat.emissive.set(CONFIG.colors.impact);
    e.mat.emissiveIntensity = 1;
  } else {
    e.mat.emissiveIntensity = 0;
  }
}

// ── 구간별 구성과 엘리트(2026-11-27. C-1단계) ──

// 지금 방의 구간 번호(0부터). 바이옴 번호(game.zone. floor.js가 방에 들어갈 때 적음)이고 mix 표보다 높으면 표의 마지막 줄입니다
// (2026-12-04: 위험도 단계(game.dangerTier)와 나눴습니다. 그전에는 둘이 같은 번호였습니다)
function zoneIndex() {
  return Math.max(0, Math.min(game.zone, CONFIG.enemy.mix.length - 1));
}

// count마리를 zone 구간의 비율(CONFIG.enemy.mix)대로 나눠 종류 이름의 배열로 돌려줍니다.
// 최대 나머지 방식: 비율 × 마리 수의 정수 부분을 먼저 주고, 남는 마리는 소수 부분이 큰 종류부터 하나씩(같으면 표의 앞 종류).
// 무작위가 아니라서 같은 마리 수면 구성이 같고, 비율이 너무 작지 않은 한 표의 종류가 전부 한 마리 이상 나옵니다
export function mixFor(count, zone) {
  const table = CONFIG.enemy.mix[Math.min(zone, CONFIG.enemy.mix.length - 1)];
  const kinds = Object.keys(table).filter(function (k) { return table[k] > 0; });
  let total = 0;
  for (const k of kinds) total += table[k];
  const shares = kinds.map(function (k, i) {
    const exact = table[k] / total * count;
    return { kind: k, order: i, n: Math.floor(exact), rest: exact - Math.floor(exact) };
  });
  let left = count;
  for (const s of shares) left -= s.n;
  const byRest = shares.slice().sort(function (a, b) { return b.rest - a.rest || a.order - b.order; });
  for (let i = 0; i < left; i++) byRest[i % byRest.length].n += 1;
  const list = [];
  for (const s of shares) for (let i = 0; i < s.n; i++) list.push(s.kind);
  return list;
}

// zone 구간에 나오는 종류들(mix 표에서 비율이 0보다 큰 것)
export function zoneKinds(zone) {
  const table = CONFIG.enemy.mix[Math.min(zone, CONFIG.enemy.mix.length - 1)];
  return Object.keys(table).filter(function (k) { return table[k] > 0; });
}

// zone 구간의 엘리트에게 붙일 특성을 무작위로 고릅니다(겹치지 않게. 수는 eliteTraits.countByZone)
export function rollEliteTraits(zone) {
  const cfg = CONFIG.enemy.eliteTraits;
  const pool = Object.keys(cfg.list);
  const count = cfg.countByZone[Math.min(zone, cfg.countByZone.length - 1)];
  const picked = [];
  while (picked.length < count && pool.length > 0) picked.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  return picked;
}

// 엘리트의 종류 설정을 만듭니다: baseKind 종류(CONFIG.enemy.types)를 복사해 키우고(CONFIG.enemy.elite) 특성을 얹습니다.
// 공격의 종류와 예고 시간은 원래 종류 그대로입니다. 몸이 커진 만큼 휘두르기와 돌진의 거리를 늘립니다(elite.reachFromBody)
export function makeEliteType(baseKind, traitIds) {
  const cfg = CONFIG.enemy;
  const ec = cfg.elite;
  const base = cfg.types[baseKind];
  const type = structuredClone(base);   // 원래 종류의 설정은 건드리지 않습니다(공격 수치까지 깊게 복사)
  type.baseKind = baseKind;
  // 특성은 목록(eliteTraits.list)의 차례로 둡니다(꼬리표가 늘 "신속 · 침식 흔적"처럼 같은 차례로 나오게)
  const order = Object.keys(cfg.eliteTraits.list);
  type.traits = traitIds.slice().sort(function (a, b) { return order.indexOf(a) - order.indexOf(b); });
  type.color = ec.color;
  type.size = base.size.map(function (v) { return v * ec.scale; });
  type.radius = ec.radius;
  type.hpMult = ec.hpMult;
  type.drops = ec.drops.slice();
  type.knockbackMult = ec.knockbackMult;
  const grow = ec.radius - (base.radius || cfg.radius);
  if (ec.reachFromBody && grow > 0) {
    if (type.melee) {
      type.melee.start += grow;
      type.melee.reach += grow;
    }
    if (type.lunge) type.lunge.start += grow;
  }
  for (const id of traitIds) {
    if (id === "swift") {
      const swift = cfg.eliteTraits.list.swift;
      type.speed *= swift.speedMult;
      type.recover *= swift.recoverMult;
    }
    // 침식 흔적(trail)은 수치를 바꾸지 않고 움직이는 동안 updateEnemies가 처리합니다
  }
  return type;
}

// 탑의 방 하나에 적을 채웁니다. roomKind는 이 방의 종류입니다.
//   황금 상자 방("gold")과 침식 제단("altar")은 적이 없고, 엘리트 전투("elite")는 엘리트가 한 마리 더 나옵니다
export function spawnRoomEnemies(roomKind) {
  if (roomKind === "gold" || roomKind === "altar") return;

  const cfg = CONFIG.enemy;
  const zone = zoneIndex();
  const count = randInt(cfg.mobsPerRoom[0], cfg.mobsPerRoom[1]);   // 층과 관계없이 일정한 범위
  for (const kind of mixFor(count, zone)) spawnEnemy(kind);
  if (roomKind === "elite") {
    // 엘리트: 그 구간에 나오는 종류 가운데 하나를 무작위로 골라 키우고 특성을 붙입니다
    const kinds = zoneKinds(zone);
    spawnElite(kinds[Math.floor(Math.random() * kinds.length)], rollEliteTraits(zone));
  }
}

// 몹 한 마리(개발자 모드와 확인 도구도 씁니다). kind: CONFIG.enemy.types의 이름. position을 주면 그 자리에, 없으면 빈 곳에
export function spawnMob(kind, position) {
  return spawnEnemy(kind, position ? { position: position } : {});
}

// 엘리트 한 마리: baseKind 종류를 키우고 traitIds 특성을 붙입니다(개발자 모드와 확인 도구도 씁니다)
export function spawnElite(baseKind, traitIds, position) {
  const options = { type: makeEliteType(baseKind, traitIds) };
  if (position) options.position = position;
  return spawnEnemy("elite", options);
}

// (보스는 boss.js의 spawnDragon이 만듭니다. 2026-11-27. C-2단계: 용)

// 기절 표시(2026-11-28. 퍼크 "흘리기"): 기절한 적의 머리 위에서 도는 흰 조각 셋. 흰색 = 때릴 기회(빈틈 표시와 같은 색).
// 처음 기절할 때 만들어 적의 그룹에 붙여 두고 보였다 숨겼다 합니다. 탑의 몹(이 파일)과 용(boss.js)이 같이 씁니다
//   age: 도는 각도를 정하는 시간(초)
export function showStunMark(e, on, age) {
  if (!on) {
    if (e.stunMark) e.stunMark.visible = false;
    return;
  }
  const cfg = CONFIG.perkFx.stun;
  if (!e.stunMark) {
    const mark = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const piece = new THREE.Mesh(new THREE.BoxGeometry(cfg.markSize, cfg.markSize, cfg.markSize), new THREE.MeshBasicMaterial({ color: CONFIG.colors.impact }));
      const a = i / 3 * Math.PI * 2;
      // 몸이 클수록 넓게 돕니다(용의 머리 위에서도 보이게)
      const orbit = cfg.markOrbit + e.radius * 0.4;
      piece.position.set(Math.sin(a) * orbit, 0, Math.cos(a) * orbit);
      piece.rotation.set(0.6, a, 0.6);
      markGlow(piece);
      mark.add(piece);
    }
    mark.position.y = e.type.size[1] + 1.0;
    e.group.add(mark);
    e.stunMark = mark;
  }
  e.stunMark.visible = true;
  // 적이 도는 방향과 관계없이 제자리에서 돌게, 적의 회전을 빼고 돌립니다
  e.stunMark.rotation.y = age * cfg.markSpin - e.group.rotation.y;
}

// 빈틈 표시: 바닥에 놓이는 흰 네모 테두리(한 변 size, 선의 굵기 line. 칸). 원점이 가운데인 그룹을 돌려줍니다.
// 보스(이 파일)와 로비의 허수아비(lobby.js)가 같이 씁니다. 흰색 = 때릴 기회(colors.impact). 빛 번짐이 걸립니다
export function makeGapMark(size, line) {
  const group = new THREE.Group();
  const half = size / 2;
  const strip = function (w, d, x, z) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.02, d), new THREE.MeshBasicMaterial({ color: CONFIG.colors.impact }));
    mesh.position.set(x, 0.03, z);
    markGlow(mesh);
    group.add(mesh);
  };
  for (const s of [-1, 1]) {
    strip(size + line, line, 0, s * half);
    strip(line, size - line, s * half, 0);
  }
  return group;
}

export function removeEnemy(enemy) {
  // 이미 지운 적이면 아무것도 하지 않습니다. 목록에 없는 적은 indexOf가 -1을 돌려주는데,
  // 그대로 splice(-1, 1)을 하면 목록의 "마지막 적"이 대신 지워집니다(엉뚱한 적이 사라지는 버그)
  const index = enemies.indexOf(enemy);
  if (index === -1) return;
  scene.remove(enemy.group);
  disposeObject(enemy.group);
  // 이 적이 만든 침식 칸(침식술사의 칸, 엘리트의 흔적)은 짧게 깜빡이며 꺼집니다(erosion.js)
  releaseOwner(enemy);
  if (enemy.gapMark) {
    scene.remove(enemy.gapMark);
    disposeObject(enemy.gapMark);
  }
  enemies.splice(index, 1);
}

export function clearEnemies() {
  clearErosion();   // 방을 통째로 치울 때는 침식 칸도 연출 없이 바로 지웁니다(꺼지는 연출이 새 방에 남지 않게)
  while (enemies.length > 0) removeEnemy(enemies[0]);
  while (projectiles.length > 0) removeProjectile(projectiles.length - 1);
}

// 지금 거리에서 시작할 공격을 고릅니다. 가까우면 휘두르기, 그보다 멀면 돌진, 더 멀면 투사체, 칸 침식. 없으면 null.
// 투사체와 칸 침식은 그 종류의 기본 공격입니다(사수, 침식술사. 2026-11-27. 그전에는 위험도 단계의 추가 행동이었습니다)
function chooseAttack(e, dist) {
  const type = e.type;
  if (type.melee && dist <= type.melee.start) return "melee";
  if (type.lunge && dist <= type.lunge.start) return "lunge";
  if (type.projectile && e.cool.projectile <= 0 && dist <= type.projectile.start) return "projectile";
  if (type.erode && e.cool.erode <= 0 && dist <= type.erode.start) return "erode";
  return null;
}

// 추적의 걸음: 플레이어에게 다가갑니다. stopAt이 있는 종류(사수, 침식술사)는 그 거리 안이면 그 자리에 섭니다(물러나지 않습니다)
function approach(e, pos, dir, dist, dt) {
  const stopAt = e.type.stopAt;
  if (stopAt !== undefined && dist <= stopAt) return;
  pos.addScaledVector(dir, e.type.speed * dt);
}

// 지금 예고 중인 몹의 수(보스는 세지 않습니다)
function windupCount() {
  let count = 0;
  for (const other of enemies) if (other.state === "windup" && other.kind !== "boss") count += 1;
  return count;
}

// 예고를 시작합니다. 이 순간 플레이어를 향하는 방향(dir)이 공격 방향으로 고정됩니다.
// 예고 중에는 플레이어를 따라 돌지 않으므로, 바닥 표시 밖으로 나가면 피할 수 있습니다
function startWindup(e, attack, dir, tier) {
  const type = e.type;
  e.attack = attack;
  e.lungeDir.copy(dir);
  e.state = "windup";
  e.windupTotal = type[attack].windup * tier.windup;
  e.timer = e.windupTotal;
  e.comboLeft = attack === "melee" && uses(tier, type, "combo") ? 1 : 0;
  e.redirectLeft = attack === "lunge" && uses(tier, type, "redirect") ? 1 : 0;
  if (attack === "projectile") e.cool.projectile = type.projectile.cooldown;
  if (attack === "erode") e.cool.erode = type.erode.every;
}

// 이어지는 두 번째 예고(2연타, 방향 전환 돌진): 플레이어 쪽으로 돌아서서 짧게 예고합니다.
// 2연타는 예고 상태가 끊기지 않고 이어지므로 자리를 그대로 씁니다. 방향 전환은 돌진하는 동안 자리를 비우므로 다시 자리가 있어야 합니다(updateEnemies)
function continueWindup(e, attack, dir, windup) {
  e.attack = attack;
  e.lungeDir.copy(dir);
  e.group.rotation.y = Math.atan2(dir.x, dir.z);
  e.state = "windup";
  e.windupTotal = windup;
  e.timer = windup;
}

// frameDt: 이번 프레임에 흐른 시간
// (퍼크의 적 둔화 enemySlow는 그것을 쓰던 "압박", "버티기"와 같이 2026-11-28에 없앴습니다. 적의 시간은 게임의 시간 그대로 흐릅니다)
export function updateEnemies(frameDt) {
  for (const e of enemies) {
    // 보스(용)는 패턴과 페이즈가 따로 있어서 boss.js의 updateBoss가 움직입니다(2026-11-27. C-2단계)
    if (e.kind === "boss") continue;
    const dt = frameDt;
    const type = e.type;
    const pos = e.group.position;
    const tier = tierFor(e);
    e.cool.projectile = Math.max(0, e.cool.projectile - dt);
    e.cool.erode = Math.max(0, e.cool.erode - dt);

    // 넉백
    pos.addScaledVector(e.knock, dt);
    e.knock.multiplyScalar(Math.max(0, 1 - 10 * dt));

    // tmp = 플레이어를 향하는 길이 1짜리 방향, dist = 플레이어까지의 거리
    tmp.subVectors(player.position, pos);
    tmp.y = 0;
    const dist = tmp.length();
    if (dist > 0.0001) tmp.divideScalar(dist);

    // 퍼크 "흘리기"(2026-11-28): 무적 구르기로 피한 공격의 주인은 기절합니다. 하던 공격과 예고를 그 자리에서 멈춥니다(돌진 중이었어도 멈춤)
    if (e.stunPending > 0) {
      e.state = "stun";
      e.timer = e.stunPending;
      e.stunAge = 0;
      e.stunPending = 0;
      e.attack = null;
      e.gap = false;
      e.comboLeft = 0;
      e.redirectLeft = 0;
      // (효과음 자리) 적이 기절했을 때
    }

    if (e.state === "stun") {
      e.timer -= dt;
      e.stunAge += dt;
      if (e.timer <= 0) e.state = "chase";
    } else if (e.state === "chase") {
      e.group.rotation.y = Math.atan2(tmp.x, tmp.z);
      const next = chooseAttack(e, dist);
      if (next === null) {
        approach(e, pos, tmp, dist, dt);   // 사수와 침식술사는 stopAt에서 섭니다
      } else if (windupCount() < tier.maxWindups) {
        startWindup(e, next, tmp, tier);
      }
      // 공격할 거리인데 예고할 자리가 없으면(동시 예고 수가 꽉 참) 그 자리에 멈춰 기다립니다
    } else if (e.state === "windup") {
      e.timer -= dt;
      if (e.timer <= 0) {
        if (e.attack === "erode") {
          // 칸 침식: 지금 플레이어 둘레(radius칸 안)의 칸을 cells개 골라 예고를 시작합니다. warnTime초 뒤에 침식되고 life초 동안 남습니다(erosion.js)
          const er = type.erode;
          warnCells(pickCells(player.position.x, player.position.z, er.radius, randInt(er.cells[0], er.cells[1])), e, er.life);
          playSound("eroder_cast");
          e.state = "recover";
          e.timer = type.recover;
          e.gap = true;
        } else if (e.attack === "projectile") {
          fireProjectile(e);
          e.state = "recover";
          e.timer = type.recover;
          e.gap = true;
        } else if (e.attack === "lunge") {
          // 예고를 시작할 때 고정해 둔 방향(lungeDir)으로 돌진 시작
          e.lungeHit = false;
          e.state = "lunge";
          e.timer = type.lunge.time;
        } else {
          // 휘두르기: 예고가 끝난 순간, 바라보는 방향의 부채꼴 안에 플레이어가 있으면 맞습니다.
          // 판정 방식은 플레이어의 공격(combat.js)과 같습니다: 거리 확인 → 각도 확인
          const fx = Math.sin(e.group.rotation.y);
          const fz = Math.cos(e.group.rotation.y);
          const dot = tmp.x * fx + tmp.z * fz;   // 길이 1인 두 방향의 내적 = 사이 각도의 코사인
          const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
          // 플레이어가 적의 몸 안에 겹쳐 서 있으면 방향과 관계없이 맞습니다(겹쳐 서면 안전해지는 것을 막음)
          const inArc = angle <= type.melee.arc / 2 || dist < e.radius;
          if (dist < type.melee.reach && inArc) hitPlayer(penaltyOf(e), e);
          if (e.comboLeft > 0) {
            // 2연타: 플레이어 쪽으로 돌아서서 짧게 예고하고 한 번 더 휘두릅니다
            e.comboLeft -= 1;
            continueWindup(e, "melee", tmp, type.combo.windup * tier.windup);
          } else {
            e.state = "recover";
            e.timer = type.recover;
            e.gap = true;
          }
        }
      }
    } else if (e.state === "lunge") {
      pos.addScaledVector(e.lungeDir, type.lunge.speed * dt);
      // 몸이 닿으면 맞습니다. 닿는 판정은 돌진 한 번에 한 번만 합니다.
      // 구르기 무적으로 통과했다면 회피 성공이므로, 무적이 끝난 뒤 다시 맞지 않게 하기 위해서입니다
      const touching = pos.distanceTo(player.position) < e.radius + CONFIG.player.radius;
      if (touching && !e.lungeHit) {
        e.lungeHit = true;
        hitPlayer(penaltyOf(e), e);
      }
      e.timer -= dt;
      if (e.timer <= 0) {
        if (e.redirectLeft > 0 && windupCount() < tier.maxWindups) {
          // 방향 전환: 플레이어 쪽으로 방향을 다시 잡고 짧게 예고한 뒤 한 번 더 돌진합니다.
          // 돌진하는 동안 다른 몹이 예고 자리를 채웠으면 방향 전환 없이 빈틈으로 넘어갑니다(동시 예고 수를 넘지 않게)
          e.redirectLeft -= 1;
          continueWindup(e, "lunge", tmp, type.redirect.windup * tier.windup);
        } else {
          e.state = "recover";
          e.timer = type.recover;
          e.gap = true;
        }
      }
    } else if (e.state === "recover") {
      e.timer -= dt;
      if (e.timer <= 0) {
        e.state = "chase";
        e.gap = false;
      }
    }

    // 적끼리 겹치지 않게
    for (const other of enemies) {
      if (other === e) continue;
      const dx = pos.x - other.group.position.x;
      const dz = pos.z - other.group.position.z;
      const d = Math.hypot(dx, dz);
      const min = e.radius + other.radius;
      if (d < min && d > 0.0001) {
        pos.x += (dx / d) * (min - d) * 0.5;
        pos.z += (dz / d) * (min - d) * 0.5;
      }
    }
    collide(pos, e.radius);

    // 엘리트의 침식 흔적: 지금 선 칸을 침식시킵니다(예고 없이 바로. 같은 칸에 서 있는 동안에는 남는 시간을 계속 새로 채웁니다).
    // 떠나면 그 칸은 trail.life초 뒤에 흐려지며 사라집니다. 엘리트가 죽으면 흔적도 전부 꺼집니다(removeEnemy)
    if (e.traits.indexOf("trail") !== -1) {
      const cell = cellAt(pos.x, pos.z);
      if (cell) erodeCells([cell], e, CONFIG.enemy.eliteTraits.list.trail.life);
    }

    // 겉모습: 피격 시 몸 전체가 흰색. 예고 중에는 부풀어 오르며 몸의 침식 균열과 림 라이트가 보라로, 돌진 중에는 더 밝은 보라로 켜집니다
    // (색의 의미는 CONFIG.colors: 흰색 = 타격 순간, 보라 = 위험. 2026-11-29(디렉터): 그전에는 예고할 때 몸 전체가 보라로 빛났습니다. enemylook.js)
    // progress는 예고가 얼마나 진행됐는지 (0에서 시작해 1이 되면 공격)
    const inWindup = e.state === "windup";
    const progress = inWindup ? 1 - e.timer / Math.max(1e-6, e.windupTotal) : 0;
    e.flash = Math.max(0, e.flash - dt);
    paintEnemy(e, e.flash > 0, inWindup ? "windup" : e.state === "lunge" ? "strike" : "none", inWindup ? 0.9 : 1);
    const swell = e.state === "lunge" ? 1.3 : 1 + 0.3 * progress;
    e.body.scale.set(swell, swell, swell);
    showStunMark(e, e.state === "stun", e.stunAge || 0);

    // 공격 범위 표시: 예고 중인 공격의 표시만 보이고, 공격이 가까워질수록 진해집니다
    for (const key in e.marks) {
      const mark = e.marks[key];
      mark.visible = inWindup && e.attack === key;
      mark.material.opacity = 0.15 + 0.4 * progress;
    }
  }

  updateProjectiles(frameDt);
}
