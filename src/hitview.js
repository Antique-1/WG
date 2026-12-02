import * as THREE from "three";
import { CONFIG } from "./config.js";
import { scene } from "./scene.js";
import { enemies, room } from "./state.js";
import { player } from "./player.js";
import { getAttackRange, getAttackArc } from "./progress.js";
import { onSwing } from "./combat.js";

// ─────────────────────────────────────────────
// 판정 보기(디렉터, 2026-11-29. F단계. 개발자 모드의 "판정 보기"): 게임이 실제로 쓰는 판정을 바닥에 선으로 그립니다.
// 모델과 애니메이션을 만들 때 "몸이 어디까지고 공격이 어디까지 닿는지"를 눈으로 맞춰 보려는 확인용 도구입니다(게임의 기능이 아닙니다).
//
// 그리는 것(전부 한 가지 무채색 선 CONFIG.hitView.color. 신호색(금, 보라, 흰색, 자홍, 빨강, 주황, 민트)과 겹치지 않습니다)
//   몸        플레이어, 몹, 엘리트, 용, 허수아비의 몸 반지름(원). 충돌과 "맞는 판정"의 기준입니다
//   기둥      탑의 방 안 기둥의 충돌 판정(원. 반지름 = 기둥의 크기 × env.pillar.hitScale. 2026-12-02: 개발자 모드의 "기둥 판정"으로 배수를 바꿔 보며 모델과 견줍니다)
//   공격 범위  공격을 예고하는 동안과 공격하는 순간, 그리고 그 뒤 hold초 동안(순간 판정은 한 프레임이라 잠깐 남겨 둡니다)
//               플레이어의 휘두르기    부채꼴(공격 거리, 각도). 누르는 순간 판정
//               몹의 휘두르기          부채꼴(reach, arc). 예고가 끝나는 순간 판정
//               몹의 돌진              몸이 지나가는 띠(폭 = 몸 지름, 길이 = 속도 × 시간). 띠에 플레이어의 몸(원)이 겹치면 맞습니다
//               사수의 투사체          날아가는 선(폭 = 투사체 지름, 길이 = 사거리)
//               용의 할퀴기·브레스·꼬리 부채꼴 / 돌진은 띠 / 휘쓸기 브레스는 지금 뿜는 좁은 부채꼴이 돕니다
//   (침식술사의 칸 침식은 칸 자체가 판정이라 따로 그리지 않습니다. 황금 상자, 그림자 펫, 날아가는 투사체도 그리지 않습니다: F단계의 고정 대상이 아닙니다)
//
// 값은 전부 게임이 판정에 쓰는 것을 그대로 읽습니다(적의 종류 설정, CONFIG.boss.patterns, 적 항목의 방향과 상태). 이 파일은 판정을 바꾸지 않습니다.
// 그리는 방법: 선분마다 가는 네모(두 삼각형)를 하나의 도형에 모아 매 프레임 다시 채웁니다(선의 굵기를 칸 단위로 주려고. WebGL의 선은 1픽셀뿐입니다).
// 깊이를 보지 않고 맨 나중에 그려서 바닥의 예고 표시나 몸에 가려지지 않습니다
// ─────────────────────────────────────────────
const cfg = CONFIG.hitView;
const pat = CONFIG.boss.patterns;

const MAX_SEGMENTS = 4000;                                  // 한 프레임에 그릴 수 있는 선분의 수(방 하나에 수백이면 충분합니다)
const positions = new Float32Array(MAX_SEGMENTS * 6 * 3);   // 선분 하나 = 삼각형 둘 = 꼭짓점 여섯
const geometry = new THREE.BufferGeometry();
geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: cfg.color, side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true }));
mesh.frustumCulled = false;   // 꼭짓점이 매 프레임 바뀌므로 경계 상자를 믿지 않습니다
mesh.renderOrder = 999;
mesh.visible = false;
scene.add(mesh);

let on = false;
let used = 0;       // 이번 프레임에 채운 선분의 수
let now = 0;        // 이 파일의 시계(초. 실제 시간)
const held = new WeakMap();   // 적 → { shapes, until }: 마지막으로 그린 공격 범위와 그것을 남겨 둘 때
let playerHeld = null;        // 플레이어의 마지막 휘두르기 { shapes, until }

// 선분 하나(바닥 위. 굵기 cfg.line칸)
function seg(x0, z0, x1, z1) {
  if (used >= MAX_SEGMENTS) return;
  const dx = x1 - x0, dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) return;
  const nx = -dz / len * cfg.line / 2, nz = dx / len * cfg.line / 2;
  const y = cfg.y;
  const o = used * 18;
  const put = function (i, x, z) { positions[o + i * 3] = x; positions[o + i * 3 + 1] = y; positions[o + i * 3 + 2] = z; };
  put(0, x0 + nx, z0 + nz); put(1, x0 - nx, z0 - nz); put(2, x1 + nx, z1 + nz);
  put(3, x1 + nx, z1 + nz); put(4, x0 - nx, z0 - nz); put(5, x1 - nx, z1 - nz);
  used += 1;
}

// 방향(yaw)은 게임과 같이 (sin, cos) = (x, z)입니다
function arcLine(x, z, r, yaw0, yaw1) {
  const steps = Math.max(2, Math.ceil(Math.abs(yaw1 - yaw0) / (Math.PI * 2) * cfg.segments));
  for (let i = 0; i < steps; i++) {
    const a = yaw0 + (yaw1 - yaw0) * i / steps;
    const b = yaw0 + (yaw1 - yaw0) * (i + 1) / steps;
    seg(x + Math.sin(a) * r, z + Math.cos(a) * r, x + Math.sin(b) * r, z + Math.cos(b) * r);
  }
}

// 그릴 모양 하나를 적어 두는 꼴: 남겨 두었다가(hold) 다시 그릴 수 있게 값으로 가집니다
//   { kind: "fan", x, z, yaw, arc, r } / { kind: "strip", x, z, yaw, len, half } / { kind: "ray", x, z, yaw, r }
function draw(shape) {
  if (shape.kind === "fan") {
    const a0 = shape.yaw - shape.arc / 2, a1 = shape.yaw + shape.arc / 2;
    arcLine(shape.x, shape.z, shape.r, a0, a1);
    seg(shape.x, shape.z, shape.x + Math.sin(a0) * shape.r, shape.z + Math.cos(a0) * shape.r);
    seg(shape.x, shape.z, shape.x + Math.sin(a1) * shape.r, shape.z + Math.cos(a1) * shape.r);
  } else if (shape.kind === "strip") {
    const fx = Math.sin(shape.yaw), fz = Math.cos(shape.yaw);
    const sx = fz * shape.half, sz = -fx * shape.half;   // 옆 방향
    const ex = shape.x + fx * shape.len, ez = shape.z + fz * shape.len;
    seg(shape.x + sx, shape.z + sz, ex + sx, ez + sz);
    seg(shape.x - sx, shape.z - sz, ex - sx, ez - sz);
    seg(shape.x + sx, shape.z + sz, shape.x - sx, shape.z - sz);
    seg(ex + sx, ez + sz, ex - sx, ez - sz);
  } else if (shape.kind === "ray") {
    seg(shape.x, shape.z, shape.x + Math.sin(shape.yaw) * shape.r, shape.z + Math.cos(shape.yaw) * shape.r);
  }
}

function circle(x, z, r) {
  arcLine(x, z, r, 0, Math.PI * 2);
}

// 탑의 몹과 엘리트: 지금 예고 중이거나 하고 있는 공격의 범위(없으면 빈 목록)
function mobShapes(e) {
  const p = e.group.position;
  const type = e.type;
  if (e.state === "windup" && e.attack === "melee") {
    return [{ kind: "fan", x: p.x, z: p.z, yaw: e.group.rotation.y, arc: type.melee.arc, r: type.melee.reach }];
  }
  if (e.attack === "lunge" && (e.state === "windup" || e.state === "lunge")) {
    // 돌진의 띠는 예고한 자리에서 시작합니다(뛰는 동안에도 그 자리에 둡니다)
    const record = held.get(e);
    const from = e.state === "lunge" && record && record.shapes[0] && record.shapes[0].kind === "strip" ? record.shapes[0] : { x: p.x, z: p.z };
    return [{ kind: "strip", x: from.x, z: from.z, yaw: Math.atan2(e.lungeDir.x, e.lungeDir.z), len: type.lunge.speed * type.lunge.time, half: e.radius }];
  }
  if (e.state === "windup" && e.attack === "projectile") {
    return [{ kind: "strip", x: p.x, z: p.z, yaw: Math.atan2(e.lungeDir.x, e.lungeDir.z), len: type.projectile.range, half: type.projectile.radius }];
  }
  return [];
}

// 용: 패턴마다의 범위. 예고 중에는 맞을 수 있는 전체 범위, 뿜거나 쓰는 동안에는 지금 판정하는 자리도 같이
function bossShapes(e) {
  const p = e.group.position;
  const attacking = e.state === "windup" || e.state === "breath" || e.state === "tail" || e.state === "lunge";
  if (!attacking || !e.attack) return [];
  if (e.attack === "claw") return [{ kind: "fan", x: p.x, z: p.z, yaw: e.aimYaw, arc: pat.claw.arc, r: pat.claw.reach }];
  if (e.attack === "breath") {
    const b = pat.breath;
    if (!e.sweeping) return [{ kind: "fan", x: p.x, z: p.z, yaw: e.aimYaw, arc: b.arc, r: b.range }];
    // 휘쓸기: 닿는 전체 범위 + 뿜는 동안에는 지금의 좁은 부채꼴
    const shapes = [{ kind: "fan", x: p.x, z: p.z, yaw: e.aimYaw, arc: b.sweep.sweepAngle + b.sweep.arc, r: b.range }];
    if (e.state === "breath") shapes.push({ kind: "fan", x: p.x, z: p.z, yaw: e.group.rotation.y, arc: b.sweep.arc, r: b.range });
    return shapes;
  }
  if (e.attack === "tail") {
    // 꼬리: 뒤쪽을 가운데로 한 넓은 부채꼴(반지름 reach. 실제 판정은 플레이어의 몸 반지름만큼 더 바깥까지입니다: boss.js의 tailSwept) + 쓰는 동안 꼬리의 자리
    const shapes = [{ kind: "fan", x: p.x, z: p.z, yaw: e.group.rotation.y + Math.PI, arc: pat.tail.arc, r: pat.tail.reach }];
    if (e.state === "tail") shapes.push({ kind: "ray", x: p.x, z: p.z, yaw: e.group.rotation.y + e.tailAngle, r: pat.tail.reach });
    return shapes;
  }
  if (e.attack === "charge") {
    const record = held.get(e);
    const from = e.state === "lunge" && record && record.shapes[0] && record.shapes[0].kind === "strip" ? record.shapes[0] : { x: p.x, z: p.z };
    return [{ kind: "strip", x: from.x, z: from.z, yaw: e.aimYaw, len: pat.charge.speed * pat.charge.time, half: e.radius }];
  }
  return [];
}

// 플레이어가 휘두른 순간의 부채꼴을 적어 둡니다(판정은 그 순간 한 번이라 hold초 동안 남겨서 보여 줍니다)
onSwing(function () {
  if (!on) return;
  playerHeld = {
    shapes: [{ kind: "fan", x: player.position.x, z: player.position.z, yaw: player.rotation.y, arc: getAttackArc(), r: getAttackRange() }],
    until: now + cfg.hold,
  };
});

// 판정 보기를 켜고 끕니다(개발자 모드)
export function setHitView(value) {
  on = !!value;
  mesh.visible = on;
  if (!on) playerHeld = null;
}

export function hitViewOn() {
  return on;
}

// 도구용: 이번 프레임에 그린 선분의 수
export function hitViewSegments() {
  return used;
}

// 매 프레임 호출(rawDt: 실제로 흐른 시간. 게임이 멈춰 있어도 지금 상태를 그립니다)
export function updateHitView(rawDt) {
  if (!on) return;
  now += rawDt;
  used = 0;
  mesh.material.color.set(cfg.color);

  circle(player.position.x, player.position.z, CONFIG.player.radius);
  for (const p of room.pillars) if (p.size) circle(p.x, p.z, p.r);   // 탑의 기둥의 충돌 판정(로비의 허수아비는 아래에서 몸으로 그립니다)
  if (playerHeld && now < playerHeld.until) for (const shape of playerHeld.shapes) draw(shape);

  for (const e of enemies) {
    circle(e.group.position.x, e.group.position.z, e.radius);
    const shapes = e.kind === "boss" ? bossShapes(e) : mobShapes(e);
    if (shapes.length > 0) {
      held.set(e, { shapes: shapes, until: now + cfg.hold });
      for (const shape of shapes) draw(shape);
    } else {
      const record = held.get(e);
      if (record && now < record.until) for (const shape of record.shapes) draw(shape);
    }
  }

  geometry.setDrawRange(0, used * 6);
  geometry.attributes.position.needsUpdate = true;
}
