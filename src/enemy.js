import * as THREE from "three";
import { CONFIG } from "./config.js";
import { rand, disposeObject } from "./utils.js";
import { scene } from "./scene.js";
import { game, room, enemies } from "./state.js";
import { collide } from "./room.js";
import { player, damagePlayer } from "./player.js";

// ─────────────────────────────────────────────
// 적: 생성, 제거, 행동(상태에 따라 추적 → 예고 → 공격 → 빈틈)
// ─────────────────────────────────────────────

// 계산용 임시 벡터 (매번 새로 만들지 않도록 재사용)
const tmp = new THREE.Vector3();

export function spawnEnemies() {
  const cfg = CONFIG.enemy;
  const scale = Math.pow(cfg.growth, game.floor - 1);
  const count = Math.min(cfg.baseCount + Math.floor(game.floor / 2), cfg.maxCount);

  for (let i = 0; i < count; i++) {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0xc8524a, roughness: 0.6 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1, 1.3, 1), mat);
    body.position.y = 0.65;
    body.castShadow = true;
    group.add(body);

    const barMat = new THREE.SpriteMaterial({ color: 0xe5484d, depthTest: false });
    const bar = new THREE.Sprite(barMat);
    bar.position.y = 2.0;
    bar.scale.set(1.2, 0.13, 1);
    bar.visible = false;
    group.add(bar);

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
      group: group, body: body, mat: mat, bar: bar,
      hp: hp, maxHp: hp,
      damage: Math.round(cfg.baseDamage * scale),
      state: "chase", timer: 0,  // 방에 들어오면 바로 쫓아옴
      knock: new THREE.Vector3(),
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
    const pos = e.group.position;

    // 넉백
    pos.addScaledVector(e.knock, dt);
    e.knock.multiplyScalar(Math.max(0, 1 - 10 * dt));

    tmp.subVectors(player.position, pos);
    tmp.y = 0;
    const dist = tmp.length();
    if (dist > 0.0001) tmp.divideScalar(dist);

    if (e.state === "chase") {
      e.group.rotation.y = Math.atan2(tmp.x, tmp.z);
      if (dist > cfg.attackRange * 0.85) {
        pos.addScaledVector(tmp, cfg.speed * dt);
      } else {
        e.state = "windup";
        e.timer = cfg.windup;
      }
    } else if (e.state === "windup") {
      e.timer -= dt;
      if (e.timer <= 0) {
        if (dist < cfg.attackRange + 0.2) damagePlayer(e.damage);
        e.state = "recover";
        e.timer = cfg.recover;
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

    // 겉모습: 피격 시 흰색, 공격 예고 시 주황색으로 부풀어 오름
    e.flash = Math.max(0, e.flash - dt);
    if (e.flash > 0) {
      e.mat.emissive.set(0xffffff);
      e.mat.emissiveIntensity = 1;
    } else if (e.state === "windup") {
      e.mat.emissive.set(0xff8a1f);
      e.mat.emissiveIntensity = 0.9;
    } else {
      e.mat.emissiveIntensity = 0;
    }
    const swell = e.state === "windup" ? 1 + 0.3 * (1 - e.timer / cfg.windup) : 1;
    e.body.scale.set(swell, swell, swell);
  }
}
