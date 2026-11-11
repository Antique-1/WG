import * as THREE from "three";
import { CONFIG } from "./config.js";
import { rand, disposeObject } from "./utils.js";
import { scene } from "./scene.js";
import { game, room, enemies } from "./state.js";
import { collide } from "./room.js";
import { player, damagePlayer } from "./player.js";

// ─────────────────────────────────────────────
// 적: 생성, 제거, 행동
//
// 적의 종류(kind)는 CONFIG.enemy.types에 정의돼 있습니다.
//   melee   근접 몹: 바짝 붙어서 앞쪽 부채꼴을 휘두름
//   lunger  돌진 몹: 멀리서 조준한 뒤 직선으로 돌진
//
// 적은 항상 아래 상태 중 하나이고, 상태마다 하는 일과 다음 상태로 넘어가는 조건이 다릅니다.
//   chase   추적: 플레이어에게 걸어감            → 공격 시작 거리 안에 들어오면 windup
//   windup  예고: 멈춰서 공격 준비                → 근접 몹은 방향을 고정한 채 휘두르고 recover
//                                                   돌진 몹은 계속 조준하다가 lunge
//   lunge   돌진(돌진 몹만): 조준한 방향으로 직진 → 돌진 시간이 끝나면 recover
//   recover 빈틈: 아무것도 못 함(반격 기회)       → 시간이 끝나면 chase
// 플레이어에게 맞았을 때의 상태 변화는 combat.js의 attack()에 있습니다
// ─────────────────────────────────────────────

// 계산용 임시 벡터 (매번 새로 만들지 않도록 재사용)
const tmp = new THREE.Vector3();

// 공격 예고 표시를 만듭니다. 예고 중에만 바닥에 보이고 "여기 있으면 맞는다"를 알려 줍니다.
//   근접 몹: 휘두르기가 닿는 앞쪽 부채꼴
//   돌진 몹: 돌진 경로만큼의 띠
// 적 그룹의 자식으로 넣기 때문에 적이 도는 방향을 그대로 따라갑니다
function createAttackMark(kind, type) {
  const mat = new THREE.MeshBasicMaterial({
    color: 0xff8a1f, transparent: true, opacity: 0, depthWrite: false,
  });
  let mesh;
  if (kind === "lunger") {
    const len = type.lungeSpeed * type.lungeTime;
    mesh = new THREE.Mesh(new THREE.PlaneGeometry(CONFIG.enemy.radius * 2, len), mat);
    mesh.position.z = len / 2;   // 적의 발밑에서 앞쪽으로 뻗도록
  } else {
    // 부채꼴: 원의 일부만 그립니다. 시작 각도를 -90도 기준으로 잡아야
    // 아래에서 바닥에 눕혔을 때 부채꼴의 가운데가 적의 앞쪽을 향합니다(플레이어 공격 궤적과 같은 방식)
    mesh = new THREE.Mesh(
      new THREE.CircleGeometry(type.reach, 24, -Math.PI / 2 - type.arc / 2, type.arc),
      mat
    );
  }
  mesh.rotation.x = -Math.PI / 2;  // 세워진 판을 바닥에 눕힘
  mesh.position.y = 0.06;          // 바닥과 겹쳐 깜빡이지 않게 살짝 띄움
  mesh.visible = false;
  return { mesh: mesh, mat: mat };
}

export function spawnEnemies() {
  const cfg = CONFIG.enemy;
  const scale = Math.pow(cfg.growth, game.floor - 1);
  const count = Math.min(cfg.baseCount + Math.floor(game.floor / 2), cfg.maxCount);
  // 이 방의 적 중 몇 마리를 돌진 몹으로 할지. 나머지는 근접 몹입니다
  const lungerCount = Math.round(count * cfg.lungerRatio);

  for (let i = 0; i < count; i++) {
    const kind = i < lungerCount ? "lunger" : "melee";
    const type = cfg.types[kind];

    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: type.color, roughness: 0.6 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(type.size[0], type.size[1], type.size[2]), mat);
    body.position.y = type.size[1] / 2;
    body.castShadow = true;
    group.add(body);

    const barMat = new THREE.SpriteMaterial({ color: 0xe5484d, depthTest: false });
    const bar = new THREE.Sprite(barMat);
    bar.position.y = 2.0;
    bar.scale.set(1.2, 0.13, 1);
    bar.visible = false;
    group.add(bar);

    const mark = createAttackMark(kind, type);
    group.add(mark.mesh);

    // 고르게 퍼뜨리기: 후보 위치를 여러 개 뽑아서, 이미 놓인 적들과 가장 멀리 떨어진 후보를 고릅니다.
    // 완전 무작위로 놓으면 한쪽에 뭉치는 일이 잦은데, 이렇게 하면 빈 곳부터 채워집니다.
    let bestGap = -1;
    for (let c = 0; c < cfg.spawnCandidates; c++) {
      tmp.set(
        rand(-room.halfW + 1.5, room.halfW - 1.5), 0,
        rand(-room.halfH + 1.5, room.halfH - 1.5)
      );
      collide(tmp, cfg.radius);
      // 플레이어 시작 지점 근처는 제외
      if (tmp.distanceTo(player.position) < cfg.spawnSafeDist) continue;

      // 이 후보에서 가장 가까운 적까지의 거리 (클수록 빈 곳)
      let gap = Infinity;
      for (const other of enemies) {
        gap = Math.min(gap, tmp.distanceTo(other.group.position));
      }
      if (gap > bestGap) {
        bestGap = gap;
        group.position.copy(tmp);
      }
    }

    scene.add(group);
    const hp = Math.round(cfg.baseHp * scale);
    enemies.push({
      kind: kind,   // "melee" 또는 "lunger"
      type: type,   // 이 종류의 설정값 (CONFIG.enemy.types 안의 항목)
      group: group, body: body, mat: mat, bar: bar, mark: mark.mesh, markMat: mark.mat,
      hp: hp, maxHp: hp,
      damage: Math.round(cfg.baseDamage * scale),
      state: "chase", timer: 0,  // 방에 들어오면 바로 쫓아옴
      knock: new THREE.Vector3(),
      lungeDir: new THREE.Vector3(),  // 돌진 방향 (예고가 끝나는 순간에 고정)
      lungeHit: false,                // 이번 돌진에서 이미 플레이어와 닿았는지
      flash: 0,
    });
  }
}

export function removeEnemy(enemy) {
  scene.remove(enemy.group);
  disposeObject(enemy.group);
  enemies.splice(enemies.indexOf(enemy), 1);
}

export function clearEnemies() {
  while (enemies.length > 0) removeEnemy(enemies[0]);
}

export function updateEnemies(dt) {
  const cfg = CONFIG.enemy;

  for (const e of enemies) {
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
      if (dist > type.attackStart) {
        pos.addScaledVector(tmp, type.speed * dt);
      } else {
        e.state = "windup";
        e.timer = type.windup;
      }
    } else if (e.state === "windup") {
      // 돌진 몹은 예고 중에도 계속 플레이어를 조준합니다.
      // 근접 몹은 예고를 시작한 순간의 방향 그대로 휘두르므로, 옆이나 뒤로 돌아가면 피할 수 있습니다
      if (e.kind === "lunger") e.group.rotation.y = Math.atan2(tmp.x, tmp.z);
      e.timer -= dt;
      if (e.timer <= 0) {
        if (e.kind === "lunger") {
          // 예고가 끝나는 순간의 방향으로 고정하고 돌진 시작.
          // 돌진 중에는 방향을 못 바꾸므로 옆으로 피하거나 구르면 빗나갑니다
          e.lungeDir.copy(tmp);
          e.lungeHit = false;
          e.state = "lunge";
          e.timer = type.lungeTime;
        } else {
          // 근접 몹: 예고가 끝난 순간, 바라보는 방향의 부채꼴 안에 플레이어가 있으면 맞습니다.
          // 판정 방식은 플레이어의 공격(combat.js)과 같습니다: 거리 확인 → 각도 확인
          const fx = Math.sin(e.group.rotation.y);
          const fz = Math.cos(e.group.rotation.y);
          const dot = tmp.x * fx + tmp.z * fz;   // 길이 1인 두 방향의 내적 = 사이 각도의 코사인
          const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
          // 플레이어가 적의 몸 안에 겹쳐 서 있으면 방향과 관계없이 맞습니다(겹쳐 서면 안전해지는 것을 막음)
          const inArc = angle <= type.arc / 2 || dist < cfg.radius;
          if (dist < type.reach && inArc) damagePlayer(e.damage);
          e.state = "recover";
          e.timer = type.recover;
        }
      }
    } else if (e.state === "lunge") {
      pos.addScaledVector(e.lungeDir, type.lungeSpeed * dt);
      // 몸이 닿으면 피해. 닿는 판정은 돌진 한 번에 한 번만 합니다.
      // 구르기 무적으로 통과했다면 회피 성공이므로, 무적이 끝난 뒤 다시 맞지 않게 하기 위해서입니다
      const touching = pos.distanceTo(player.position) < cfg.radius + CONFIG.player.radius;
      if (touching && !e.lungeHit) {
        e.lungeHit = true;
        damagePlayer(e.damage);
      }
      e.timer -= dt;
      if (e.timer <= 0) {
        e.state = "recover";
        e.timer = type.recover;
      }
    } else if (e.state === "recover") {
      e.timer -= dt;
      if (e.timer <= 0) e.state = "chase";
    }

    // 적끼리 겹치지 않게
    for (const other of enemies) {
      if (other === e) continue;
      const dx = pos.x - other.group.position.x;
      const dz = pos.z - other.group.position.z;
      const d = Math.hypot(dx, dz);
      const min = cfg.radius * 2;
      if (d < min && d > 0.0001) {
        pos.x += (dx / d) * (min - d) * 0.5;
        pos.z += (dz / d) * (min - d) * 0.5;
      }
    }
    collide(pos, cfg.radius);

    // 겉모습: 피격 시 흰색, 예고 중에는 주황색으로 부풀어 오름, 돌진 중에는 붉은색
    // progress는 예고가 얼마나 진행됐는지 (0에서 시작해 1이 되면 공격)
    const progress = e.state === "windup" ? 1 - e.timer / type.windup : 0;
    e.flash = Math.max(0, e.flash - dt);
    if (e.flash > 0) {
      e.mat.emissive.set(0xffffff);
      e.mat.emissiveIntensity = 1;
    } else if (e.state === "windup") {
      e.mat.emissive.set(0xff8a1f);
      e.mat.emissiveIntensity = 0.9;
    } else if (e.state === "lunge") {
      e.mat.emissive.set(0xff3b1f);
      e.mat.emissiveIntensity = 1;
    } else {
      e.mat.emissiveIntensity = 0;
    }
    const swell = e.state === "lunge" ? 1.3 : 1 + 0.3 * progress;
    e.body.scale.set(swell, swell, swell);

    // 공격 범위 표시는 예고 중에만 보이고, 공격이 가까워질수록 진해집니다
    e.mark.visible = e.state === "windup";
    e.markMat.opacity = 0.15 + 0.4 * progress;
  }
}
