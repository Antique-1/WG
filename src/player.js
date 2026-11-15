import * as THREE from "three";
import { CONFIG } from "./config.js";
import { scene, camera } from "./scene.js";
import { game } from "./state.js";
import { collide } from "./room.js";
import { mouse, readMoveInput } from "./input.js";
import { loseTime } from "./timer.js";
import { onRoll, onDodge, onHurt } from "./perk.js";
import { getRollCooldown } from "./progress.js";

// ─────────────────────────────────────────────
// 플레이어: 겉모습, 이동, 조준, 구르기, 맞았을 때의 처리
// (적을 때리는 판정은 combat.js에 있습니다)
// ─────────────────────────────────────────────
export const player = new THREE.Group();
scene.add(player);

const playerMat = new THREE.MeshStandardMaterial({ color: 0x4fb3ff, roughness: 0.5 });
const playerBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.5, 0.9, 6, 14), playerMat);
playerBody.position.y = 0.95;
playerBody.castShadow = true;
player.add(playerBody);

// 바라보는 방향 표시
const nose = new THREE.Mesh(
  new THREE.BoxGeometry(0.28, 0.28, 0.55),
  new THREE.MeshStandardMaterial({ color: 0xe9edf2 })
);
nose.position.set(0, 1.15, 0.55);
player.add(nose);

// 공격 궤적 (부채꼴). 공격하면 잠깐 나타났다가 사라집니다
export const SWING_TIME = 0.14;
const swingMat = new THREE.MeshBasicMaterial({
  color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false,
});
const swingMesh = new THREE.Mesh(
  new THREE.RingGeometry(
    0.7, CONFIG.player.attackRange, 28, 1,
    -Math.PI / 2 - CONFIG.player.attackArc / 2, CONFIG.player.attackArc
  ),
  swingMat
);
swingMesh.rotation.x = -Math.PI / 2;
swingMesh.position.y = 0.15;
player.add(swingMesh);

// 조준 계산용 (매 프레임 새로 만들지 않도록 한 번만 만들어 재사용)
const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const aimPoint = new THREE.Vector3();

// 구르기 시작. 이동 키를 누르고 있으면 그 방향으로, 아니면 바라보는 방향으로 구릅니다
export function tryRoll() {
  const cfg = CONFIG.player;
  if (game.rollCd > 0) return;

  const move = readMoveInput();
  if (move.x !== 0 || move.z !== 0) {
    game.rollDirX = move.x;
    game.rollDirZ = move.z;
  } else {
    game.rollDirX = Math.sin(player.rotation.y);
    game.rollDirZ = Math.cos(player.rotation.y);
  }
  game.roll = cfg.rollTime;
  game.rollInvuln = cfg.rollInvuln;
  game.rollCd = getRollCooldown();
  onRoll();   // 기지 선택지에 "굴렀다"를 알림 (구르기 직후 효과용)
  // (효과음 자리) 구르기
}

export function updatePlayer(dt) {
  const cfg = CONFIG.player;
  const rolling = game.roll > 0;

  if (rolling) {
    // 구르는 동안에는 이동 키를 무시하고 처음 정한 방향으로만 움직입니다
    player.position.x += game.rollDirX * cfg.rollSpeed * dt;
    player.position.z += game.rollDirZ * cfg.rollSpeed * dt;
  } else {
    const move = readMoveInput();
    player.position.x += move.x * cfg.speed * dt;
    player.position.z += move.z * cfg.speed * dt;
  }
  collide(player.position, cfg.radius);

  // 마우스가 가리키는 바닥 지점을 바라봄
  raycaster.setFromCamera(mouse.ndc, camera);
  if (raycaster.ray.intersectPlane(groundPlane, aimPoint)) {
    const dx = aimPoint.x - player.position.x;
    const dz = aimPoint.z - player.position.z;
    if (Math.hypot(dx, dz) > 0.2) player.rotation.y = Math.atan2(dx, dz);
  }

  game.attackCd = Math.max(0, game.attackCd - dt);
  game.invuln = Math.max(0, game.invuln - dt);
  game.roll = Math.max(0, game.roll - dt);
  game.rollInvuln = Math.max(0, game.rollInvuln - dt);
  game.rollCd = Math.max(0, game.rollCd - dt);

  // 무적 시간 동안 깜빡임
  playerBody.visible = game.invuln <= 0 || Math.floor(game.invuln * 20) % 2 === 0;

  // 구르는 동안 몸을 낮게 눌러서 표시 (임시 도형용 연출, 나중에 애니메이션으로 교체)
  playerBody.scale.y = rolling ? 0.6 : 1;
  playerBody.position.y = rolling ? 0.57 : 0.95;
}

// 지금 공격을 시작해도 되는지. 구르는 중에는 공격할 수 없습니다
// (회피와 공격 중 하나를 고르게 하기 위해)
export function wantsAttack() {
  return mouse.down && game.attackCd <= 0 && game.roll <= 0;
}

// 공격 궤적을 서서히 지웁니다. 히트 스톱 중에도 사라지도록 실제 시간(rawDt)을 받습니다
export function updateSwingEffect(rawDt) {
  game.swing = Math.max(0, game.swing - rawDt);
  swingMat.opacity = (game.swing / SWING_TIME) * 0.55;
}

// 플레이어가 맞았을 때. 체력이 없으므로 침식 타이머가 timeLoss초만큼 깎입니다
export function hitPlayer(timeLoss) {
  // 구르기 무적 중이면 "무적으로 피한 것"입니다. 기지 선택지에 알립니다
  if (game.rollInvuln > 0) {
    onDodge();
    // (효과음 자리) 무적 구르기로 피했을 때
    return;
  }
  // 맞은 직후의 무적 중에는 맞지 않습니다
  if (game.invuln > 0) return;
  game.invuln = CONFIG.player.invulnTime;
  game.shake = Math.max(game.shake, 0.45);
  onHurt();   // 기지 선택지에 "맞았다"를 알림
  // (효과음 자리) 맞았을 때
  loseTime(timeLoss);
}
