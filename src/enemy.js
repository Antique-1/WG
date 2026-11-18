import * as THREE from "three";
import { CONFIG } from "./config.js";
import { rand, disposeObject } from "./utils.js";
import { scene } from "./scene.js";
import { addOutline } from "./outline.js";
import { game, room, enemies } from "./state.js";
import { collide } from "./room.js";
import { getStat } from "./perk.js";
import { player, hitPlayer } from "./player.js";

// ─────────────────────────────────────────────
// 적: 생성, 제거, 행동
//
// 적의 종류(kind)는 CONFIG.enemy.types에 정의돼 있습니다.
//   melee   근접 몹: 바짝 붙어서 앞쪽 부채꼴을 휘두름
//   lunger  돌진 몹: 멀리서 방향을 정한 뒤 직선으로 돌진
//   elite   엘리트: 크고 튼튼하며 두 공격을 다 씀
//   boss    보스: 가장 크고 두 공격을 다 씀
//
// 공격 방식은 melee(휘두르기)와 lunge(돌진) 두 가지이고, 종류의 설정에 적힌 공격만 씁니다.
// 둘 다 가진 종류는 가까우면 휘두르고, 멀면 돌진합니다.
//
// 적은 항상 아래 상태 중 하나이고, 상태마다 하는 일과 다음 상태로 넘어가는 조건이 다릅니다.
//   chase   추적: 플레이어에게 걸어감            → 쓸 수 있는 공격의 시작 거리 안에 들어오면 windup
//   windup  예고: 방향을 고정하고 멈춰서 공격 준비 → 휘두르기면 그 자리에서 치고 recover
//                                                   돌진이면 lunge
//   lunge   돌진: 고정한 방향으로 직진            → 돌진 시간이 끝나면 recover
//   recover 빈틈: 아무것도 못 함(반격 기회)       → 시간이 끝나면 chase
//           (맞아서 잠깐 멈칫할 때도 이 상태를 씁니다. 공격을 마친 뒤의 진짜 빈틈일 때만 gap이 true입니다)
// 플레이어에게 맞았을 때의 상태 변화는 combat.js의 attack()에 있습니다
// ─────────────────────────────────────────────

// 계산용 임시 벡터 (매번 새로 만들지 않도록 재사용)
const tmp = new THREE.Vector3();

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

// 돌진 표시: 돌진 경로만큼의 띠 (폭은 몸 크기)
function createStripMark(lunge, radius) {
  const len = lunge.speed * lunge.time;
  const mesh = layFlat(new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, len), makeMarkMaterial()));
  mesh.position.z = len / 2;   // 적의 발밑에서 앞쪽으로 뻗도록
  return mesh;
}

// 디버그용 모형(debugview.js): kind 종류 몹의 겉모습만 만든 것. 적 목록에 넣지 않으므로 움직이지도 공격하지도 맞지도 않습니다
export function makeEnemyDummy(kind) {
  const type = CONFIG.enemy.types[kind];
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(type.size[0], type.size[1], type.size[2]),
    new THREE.MeshStandardMaterial({ color: type.color, roughness: 0.6 })
  );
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
// 정하지 않으면 지금 층에 맞춰 계산합니다
function spawnEnemy(kind, options = {}) {
  const cfg = CONFIG.enemy;
  const type = cfg.types[kind];
  const radius = type.radius || cfg.radius;
  const scale = Math.pow(cfg.growth, game.floor - 1);   // 층에 따른 강화 배수

  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: type.color, roughness: 0.6 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(type.size[0], type.size[1], type.size[2]), mat);
  body.position.y = type.size[1] / 2;
  body.castShadow = true;
  addOutline(body, "box");   // 어두운 외곽선(밝은 바닥 위에서도 윤곽이 보이게). 몸의 자식이라 공격할 때 몸과 같이 부풉니다
  group.add(body);

  // 체력 막대 (맞기 전에는 숨김). 큰 적은 막대도 길게
  const barWidth = Math.max(1.2, type.size[0] * 1.2);
  const bar = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xe5484d, depthTest: false }));
  bar.position.y = type.size[1] + 0.7;
  bar.scale.set(barWidth, 0.13, 1);
  bar.visible = false;
  group.add(bar);

  // 이 종류가 가진 공격마다 예고 표시를 하나씩 만듭니다
  const marks = {};
  if (type.melee) marks.melee = createFanMark(type.melee);
  if (type.lunge) marks.lunge = createStripMark(type.lunge, radius);
  for (const key in marks) group.add(marks[key]);

  if (options.position) group.position.copy(options.position);
  else pickSpawnPosition(group.position, radius);

  scene.add(group);
  const hp = options.hp || Math.round(cfg.baseHp * scale * type.hpMult);
  enemies.push({
    kind: kind,      // "melee", "lunger", "elite", "boss"
    type: type,      // 이 종류의 설정값 (CONFIG.enemy.types 안의 항목)
    radius: radius,  // 몸 크기(충돌 반지름)
    group: group, body: body, mat: mat, bar: bar, barWidth: barWidth, marks: marks,
    hp: hp, maxHp: hp,
    // 한 대 맞히면 깎는 시간(초), 소수 첫째 자리까지
    hitPenalty: options.hitPenalty || Math.round(cfg.baseHitPenalty * scale * 10) / 10,
    state: "chase", timer: 0,  // 방에 들어오면 바로 쫓아옴
    attack: null,              // 지금 준비 중이거나 하고 있는 공격: "melee" 또는 "lunge"
    knock: new THREE.Vector3(),
    lungeDir: new THREE.Vector3(),  // 공격 방향 (예고를 시작하는 순간에 고정)
    lungeHit: false,                // 이번 돌진에서 이미 플레이어와 닿았는지
    gap: false,                     // 공격을 마친 뒤의 빈틈인지 (맞아서 잠깐 멈칫한 것과 구분. "보스가 빈틈일 때" 조건용)
    flash: 0,
  });
}

// 탑의 방 하나에 적을 채웁니다. roomKind는 이 방의 종류입니다.
//   황금 상자 방("gold")과 침식 상점("timeshop")은 적이 없고, 엘리트 전투("elite")는 엘리트가 한 마리 더 나옵니다
export function spawnRoomEnemies(roomKind) {
  if (roomKind === "gold" || roomKind === "timeshop") return;

  const cfg = CONFIG.enemy;
  const count = Math.min(cfg.baseCount + Math.floor(game.floor / 2), cfg.maxCount);
  // 이 방의 적 중 몇 마리를 돌진 몹으로 할지. 나머지는 근접 몹입니다
  const lungerCount = Math.round(count * cfg.lungerRatio);
  for (let i = 0; i < count; i++) {
    spawnEnemy(i < lungerCount ? "lunger" : "melee");
  }
  if (roomKind === "elite") spawnEnemy("elite");
}

// 보스 한 마리를 방 위쪽 가운데에 놓습니다. 체력은 층과 관계없이 정해진 값입니다
export function spawnBoss() {
  spawnEnemy("boss", {
    position: new THREE.Vector3(0, 0, -room.halfH + 5),
    hp: CONFIG.boss.hp,
    hitPenalty: CONFIG.boss.hitPenalty,
  });
}

export function removeEnemy(enemy) {
  // 이미 지운 적이면 아무것도 하지 않습니다. 목록에 없는 적은 indexOf가 -1을 돌려주는데,
  // 그대로 splice(-1, 1)을 하면 목록의 "마지막 적"이 대신 지워집니다(엉뚱한 적이 사라지는 버그)
  const index = enemies.indexOf(enemy);
  if (index === -1) return;
  scene.remove(enemy.group);
  disposeObject(enemy.group);
  enemies.splice(index, 1);
}

export function clearEnemies() {
  while (enemies.length > 0) removeEnemy(enemies[0]);
}

// 지금 거리에서 시작할 공격을 고릅니다. 가까우면 휘두르기, 그보다 멀면 돌진, 더 멀면 없음(null)
function chooseAttack(type, dist) {
  if (type.melee && dist <= type.melee.start) return "melee";
  if (type.lunge && dist <= type.lunge.start) return "lunge";
  return null;
}

// frameDt: 이번 프레임에 흐른 시간
export function updateEnemies(frameDt) {
  // 기지 선택지의 보스 둔화: 보스에게만 시간이 느리게 흐르게 합니다.
  // 이동뿐 아니라 예고, 돌진, 빈틈까지 전부 같은 비율로 느려집니다
  const bossDt = frameDt * (1 - getStat("bossSlow") / 100);

  for (const e of enemies) {
    const dt = e.kind === "boss" ? bossDt : frameDt;
    const type = e.type;
    const pos = e.group.position;

    // 넉백
    pos.addScaledVector(e.knock, dt);
    e.knock.multiplyScalar(Math.max(0, 1 - 10 * dt));

    // tmp = 플레이어를 향하는 길이 1짜리 방향, dist = 플레이어까지의 거리
    tmp.subVectors(player.position, pos);
    tmp.y = 0;
    const dist = tmp.length();
    if (dist > 0.0001) tmp.divideScalar(dist);

    if (e.state === "chase") {
      e.group.rotation.y = Math.atan2(tmp.x, tmp.z);
      const next = chooseAttack(type, dist);
      if (next === null) {
        pos.addScaledVector(tmp, type.speed * dt);
      } else {
        // 예고 시작. 이 순간 바라보던 방향이 공격 방향으로 고정됩니다.
        // 예고 중에는 플레이어를 따라 돌지 않으므로, 바닥 표시 밖으로 나가면 피할 수 있습니다
        e.attack = next;
        e.lungeDir.copy(tmp);
        e.state = "windup";
        e.timer = type[next].windup;
      }
    } else if (e.state === "windup") {
      e.timer -= dt;
      if (e.timer <= 0) {
        if (e.attack === "lunge") {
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
          if (dist < type.melee.reach && inArc) hitPlayer(e.hitPenalty);
          e.state = "recover";
          e.timer = type.recover;
          e.gap = true;
        }
      }
    } else if (e.state === "lunge") {
      pos.addScaledVector(e.lungeDir, type.lunge.speed * dt);
      // 몸이 닿으면 맞습니다. 닿는 판정은 돌진 한 번에 한 번만 합니다.
      // 구르기 무적으로 통과했다면 회피 성공이므로, 무적이 끝난 뒤 다시 맞지 않게 하기 위해서입니다
      const touching = pos.distanceTo(player.position) < e.radius + CONFIG.player.radius;
      if (touching && !e.lungeHit) {
        e.lungeHit = true;
        hitPlayer(e.hitPenalty);
      }
      e.timer -= dt;
      if (e.timer <= 0) {
        e.state = "recover";
        e.timer = type.recover;
        e.gap = true;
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

    // 겉모습: 피격 시 흰색, 예고 중에는 보라색으로 부풀어 오름, 돌진 중에는 더 밝은 보라색
    // (색의 의미는 CONFIG.colors: 흰색 = 타격 순간, 보라 = 위험)
    // progress는 예고가 얼마나 진행됐는지 (0에서 시작해 1이 되면 공격)
    const inWindup = e.state === "windup";
    const progress = inWindup ? 1 - e.timer / type[e.attack].windup : 0;
    e.flash = Math.max(0, e.flash - dt);
    if (e.flash > 0) {
      e.mat.emissive.set(CONFIG.colors.impact);
      e.mat.emissiveIntensity = 1;
    } else if (inWindup) {
      e.mat.emissive.set(CONFIG.colors.danger);
      e.mat.emissiveIntensity = 0.9;
    } else if (e.state === "lunge") {
      e.mat.emissive.set(CONFIG.colors.dangerHot);
      e.mat.emissiveIntensity = 1;
    } else {
      e.mat.emissiveIntensity = 0;
    }
    const swell = e.state === "lunge" ? 1.3 : 1 + 0.3 * progress;
    e.body.scale.set(swell, swell, swell);

    // 공격 범위 표시: 예고 중인 공격의 표시만 보이고, 공격이 가까워질수록 진해집니다
    for (const key in e.marks) {
      const mark = e.marks[key];
      mark.visible = inWindup && e.attack === key;
      mark.material.opacity = 0.15 + 0.4 * progress;
    }
  }
}
