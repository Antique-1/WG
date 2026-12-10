import * as THREE from "three";
import { CONFIG } from "./config.js";
import { randInt, pickWeighted, disposeObject } from "./utils.js";
import { scene } from "./scene.js";
import { addOutline } from "./outline.js";
import { applyInk } from "./ink.js";
import { makeEnemyBody, crackIdleColor, paintEnemy } from "./enemylook.js";
import { game, room, enemies } from "./state.js";
import { collide } from "./room.js";
import { player, hitPlayer, lastMoveDir } from "./player.js";
import { spawnEnemy, makeGapMark, showStunMark } from "./enemy.js";
import { pickCellsWeighted, warnCells, erodeCells, cellTotal, activeCount } from "./erosion.js";
import { igniteValue } from "./ui/ignite.js";
import { playSound } from "./sound.js";

// ─────────────────────────────────────────────
// 용 보스(디렉터, 2026-11-27. C-2단계): 그전의 보스는 휘두르기와 돌진만 하는 "큰 몹"이었습니다(enemy.js의 상태 기계).
// 지금은 패턴 셋과 페이즈가 있어서 이 파일이 따로 움직입니다. 피해, 넉백, 데미지 숫자, 체력 막대는 다른 적과 같습니다
// (적 목록 enemies에 들어가 있고 combat.js가 그대로 때립니다. enemy.js의 updateEnemies는 보스를 건너뜁니다).
//
// 패턴(CONFIG.boss.patterns. 수치는 임시값). 거리와 "플레이어가 정면 쪽인지 뒤·옆인지"로 고르고 같은 패턴을 연달아 쓰지 않습니다(choosePattern의 표)
//   할퀴기(claw)   가까울 때(정면 쪽). 앞쪽 짧은 부채꼴을 예고 → 휘두름, 짧은 예고 뒤 같은 방향으로 한 번 더(2연타. 도중에 돌아서지 않음)
//   브레스(breath) 중간 거리, 또는 가까울 때 할퀴기 대신(그때는 먼저 백스텝). 앞쪽 부채꼴을 보라로 예고 → 불길(밝은 보라). 불길이 나오는 동안 부채꼴 안에 있으면 맞습니다
//                  (연속 피격은 맞은 뒤 무적 시간이 막습니다: 지금 규칙. 구르기 무적으로 피한 "회피"는 불길 한 번에 한 번만 셉니다: touchOnce). 2페이즈: 좁은 불길이 좌우로 휘씁니다(예고 = 휘쓸 범위 전체 + 방향 화살표)
//   돌진(charge)   멀 때, 그리고 중간 거리에서 바로 앞이 브레스였을 때. 예고 띠 → 직선 돌진 한 번(1·2페이즈 같음. 2026-11-27의 C-2 수정: 그전에는 2페이즈에 3번 연속)
//   꼬리 휩쓸기(tail) 플레이어가 용의 뒤나 옆에 가까이 있을 때(2026-11-27의 C-2 수정). 뒤쪽 220도를 예고 → 꼬리가 한쪽에서 다른 쪽으로 쓸고 지나감.
//                  용은 돌지 않습니다. 2페이즈는 왕복 2번
//   백스텝(backstep) 패턴이 아니라 브레스의 앞 동작: 플레이어가 가까우면 뒤로 물러난 뒤 예고를 시작합니다(판정 없음, 무적 아님. 벽·기둥까지만)
// 모든 패턴 뒤에 빈틈(recover)이 있고 그동안 바닥에 흰 네모 테두리(enemy.js의 makeGapMark)가 켜집니다.
//
// 페이즈(CONFIG.boss.phase2): 체력이 50% 이하가 되는 순간 한 번 포효합니다(무적 roarTime초, 화면 흔들림, 몸의 자홍 빛이 점등 문법으로 다시 켜짐.
//   시계는 흐릅니다). 그 뒤 2페이즈: 브레스가 휘쓸기로, 꼬리 휩쓸기가 왕복으로, 바닥 칸 침식이 시작됩니다(CONFIG.boss.erosion. erosion.js의 침식 칸).
//   침식된 칸은 보스전이 끝날 때까지 남고(쌓임) 바닥의 40%에서 멈춥니다. 용이 서 있는 칸과 입구 칸은 고르지 않습니다.
//
// 상태(e.state): chase(다음 패턴까지 걸어감) → (브레스면 backstep) → windup(예고) → 패턴마다: claw는 바로 판정 / breath(불길) / lunge(돌진) / tail(꼬리)
//               → recover(빈틈) → chase
//               turn(꼬리 휩쓸기 뒤에도 플레이어가 뒤·옆이면 돌아섬) / roar(2페이즈로 넘어가는 포효. 무적)
//               stun(2026-11-28. 퍼크 "흘리기": 무적 구르기로 용의 공격을 피하면 하던 패턴을 멈추고 기절. 시간은 몹의 절반 = perkFx.stun.bossMult.
//                    빈틈이 아니라서 흰 네모 테두리는 켜지지 않고 머리 위에 흰 표시가 돕니다. 끝나면 chase)
// 방향: chase 동안 용은 플레이어 쪽을 봅니다. 다만 플레이어가 뒤·옆으로 꼬리 거리 안에 붙어 있으면 돌지도 걷지도 않습니다(곧 꼬리를 씁니다).
//   그래서 "뒤·옆"은 패턴이 끝난 뒤(예고 때 고정한 방향 그대로인 빈틈 동안) 플레이어가 돌아 들어갔을 때 생깁니다
// ─────────────────────────────────────────────

const cfg = CONFIG.boss;
const pat = cfg.patterns;
const tmp = new THREE.Vector3();

// ── 겉모습 ──

function markMaterial(color) {
  return new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
}

function layFlat(mesh, y) {
  mesh.rotation.x = -Math.PI / 2;   // 세워진 판을 바닥에 눕힘
  mesh.position.y = y;
  mesh.visible = false;
  return mesh;
}

// 앞쪽(+z)을 가운데로 하는 부채꼴(용의 몸 가운데가 원점). yaw0 ~ yaw1은 앞쪽에서 잰 각도(라디안. 오른쪽이 +)
// CircleGeometry의 각도 θ와 바닥의 방향(yaw)은 θ = yaw - π/2 로 이어집니다(눕힌 뒤 θ = -π/2가 앞쪽)
function fan(radius, yaw0, yaw1, color, y) {
  return layFlat(new THREE.Mesh(new THREE.CircleGeometry(radius, 40, yaw0 - Math.PI / 2, yaw1 - yaw0), markMaterial(color)), y);
}

// 휘쓰는 방향의 화살표: 반지름 r의 호(yaw0 → yaw1) + 끝의 삼각형. dir = +1이면 yaw가 커지는 쪽(오른쪽)으로
function sweepArrow(r, yaw0, yaw1, dir) {
  const group = new THREE.Group();
  const band = layFlat(new THREE.Mesh(new THREE.RingGeometry(r - 0.18, r + 0.18, 40, 1, yaw0 - Math.PI / 2, yaw1 - yaw0), markMaterial(CONFIG.colors.danger)), 0.08);
  group.add(band);
  // 삼각형: 끝 각도(휘쓸기가 끝나는 쪽)에서 진행 방향으로 뾰족하게. 눕힌 판의 좌표(X = 바닥 x, Y = -바닥 z)로 계산합니다
  const end = dir > 0 ? yaw1 : yaw0;
  const px = r * Math.sin(end), py = -r * Math.cos(end);
  const tx = dir * Math.cos(end), ty = dir * Math.sin(end);   // 진행 방향
  const nx = Math.sin(end), ny = -Math.cos(end);             // 바깥 방향
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([
    px + tx * 0.9, py + ty * 0.9, 0,
    px + nx * 0.55, py + ny * 0.55, 0,
    px - nx * 0.55, py - ny * 0.55, 0,
  ], 3));
  const head = layFlat(new THREE.Mesh(geometry, markMaterial(CONFIG.colors.danger)), 0.08);
  group.add(head);
  group.userData.parts = [band, head];
  return group;
}

// 용의 몸(임시 도형): 몸통, 목과 머리(앞 = +z), 꼬리(뒤).
// 눈과 등줄기는 침식 균열입니다(2026-11-29. 디렉터: 적에 늘 켜진 네온 없음. 그전에는 늘 자홍으로 빛났습니다): 평소에는 꺼진 어두운 조각이고
// 공격을 예고할 때 보라로 켜집니다(enemylook.js의 paintEnemy). 빛 번짐은 걸지 않습니다("블룸은 두 곳에만")
function buildDragon(e) {
  const look = cfg.look;
  const type = e.type;
  const bodyMats = [];
  const glowMats = [];
  // 몸 전체의 배율(look.scale): 모든 치수와 자리에 곱합니다. 그룹을 통째로 키우지 않는 이유: 바닥 표시(buildMarks)가 같은 그룹의 자식이라 같이 커지면 판정과 어긋납니다
  const k = look.scale;
  const part = function (size, x, y, z, outline) {
    const mesh = makeEnemyBody([size[0] * k, size[1] * k, size[2] * k], type.color);   // 어두운 몸 + 림 라이트(몹과 같은 몸. enemylook.js)
    mesh.position.set(x * k, y * k, z * k);
    mesh.castShadow = true;
    if (outline) addOutline(mesh, "box");
    e.group.add(mesh);
    bodyMats.push(mesh.material);
    return mesh;
  };
  const idle = crackIdleColor(type.color);
  const glowPart = function (size, x, y, z) {
    const mat = new THREE.MeshStandardMaterial({ color: idle, emissive: CONFIG.colors.danger, emissiveIntensity: 0, roughness: 0.4 });
    applyInk(mat, "enemy");   // 눈과 등줄기도 몸과 같이 먹 그림자를 받습니다(켜졌을 때의 보라는 스스로 내는 빛이라 그 위에 그대로)
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0] * k, size[1] * k, size[2] * k), mat);
    mesh.position.set(x * k, y * k, z * k);
    e.group.add(mesh);
    glowMats.push(mat);
  };
  const t = look.torso;
  const torso = part(t, 0, t[1] / 2 + 0.2, 0, true);
  part([0.9, 0.9, 1.2], 0, look.headY - 0.25, t[2] / 2 + 0.35, false);   // 목
  const h = look.head;
  part(h, 0, look.headY, look.headZ, true);
  // 눈 둘(머리의 앞쪽 위)
  for (const s of [-1, 1]) glowPart([0.22, 0.16, 0.12], s * h[0] * 0.28, look.headY + h[1] * 0.22, look.headZ + h[2] / 2 + 0.02);
  // 등줄기 셋
  for (let i = 0; i < 3; i++) glowPart([0.3, 0.35, 0.3], 0, t[1] + 0.35, t[2] * 0.3 - i * t[2] * 0.3);
  // 꼬리: 뒤로 갈수록 작고 낮아집니다. 몸통 뒤 끝에 붙은 축(tail) 아래에 두어 꼬리 휩쓸기 때 통째로 들고 휘두릅니다
  //   축의 회전 순서 YXZ: 먼저 드는 각도(x), 그다음 휘두르는 방향(y)
  const tail = new THREE.Group();
  const baseY = 0.9;
  tail.position.set(0, baseY * k, (-t[2] / 2 + 0.1) * k);
  tail.rotation.order = "YXZ";
  e.group.add(tail);
  let size = look.tail.slice();
  let z = -size[2] / 2;
  for (let i = 0; i < look.tailSegments; i++) {
    const seg = part(size, 0, Math.max(size[1] / 2, 0.9 - i * 0.25) - baseY, z, i === 0);
    e.group.remove(seg);
    tail.add(seg);
    z -= size[2] * 0.9;
    size = [size[0] * 0.72, size[1] * 0.8, size[2] * 0.9];
  }
  e.tailPivot = tail;
  e.body = torso;
  e.mat = torso.material;
  e.bodyMats = bodyMats;
  e.glowMats = glowMats;
}

// 예고와 불길의 바닥 표시. 용의 그룹 자식이라 용이 도는 대로 따라 돕니다
function buildMarks(e) {
  const b = pat.breath;
  const s = b.sweep;
  const c = pat.claw;
  const half = s.sweepAngle / 2 + s.arc / 2;   // 휘쓸기가 닿는 전체 범위의 절반
  const marks = {
    claw: fan(c.reach, -c.arc / 2, c.arc / 2, CONFIG.colors.danger, 0.06),
    breath: fan(b.range, -b.arc / 2, b.arc / 2, CONFIG.colors.danger, 0.06),
    sweep: fan(b.range, -half, half, CONFIG.colors.danger, 0.06),
    flame: fan(b.range, -b.arc / 2, b.arc / 2, CONFIG.colors.dangerHot, 0.07),
    flameNarrow: fan(b.range, -s.arc / 2, s.arc / 2, CONFIG.colors.dangerHot, 0.07),
    charge: layFlat(new THREE.Mesh(new THREE.PlaneGeometry(e.radius * 2, pat.charge.speed * pat.charge.time), markMaterial(CONFIG.colors.danger)), 0.06),
    arrows: [sweepArrow(b.range * 0.62, -s.sweepAngle / 2, s.sweepAngle / 2, 1), sweepArrow(b.range * 0.62, -s.sweepAngle / 2, s.sweepAngle / 2, -1)],
    // 꼬리 휩쓸기: 예고 = 뒤쪽(π)을 가운데로 한 넓은 부채꼴 / 쓸고 지나가는 꼬리 자리 = 좁은 밝은 보라 부채꼴(축 tailHot이 꼬리의 각도로 돎)
    tail: fan(pat.tail.reach, Math.PI - pat.tail.arc / 2, Math.PI + pat.tail.arc / 2, CONFIG.colors.danger, 0.06),
    tailHot: new THREE.Group(),
    tailHotFan: fan(pat.tail.reach, -pat.tail.hotArc / 2, pat.tail.hotArc / 2, CONFIG.colors.dangerHot, 0.07),
  };
  marks.tailHot.add(marks.tailHotFan);
  marks.charge.position.z = pat.charge.speed * pat.charge.time / 2;   // 몸 밑에서 앞쪽으로 뻗도록
  for (const key of ["claw", "breath", "sweep", "flame", "flameNarrow", "charge", "tail", "tailHot"]) e.group.add(marks[key]);
  for (const arrow of marks.arrows) {
    for (const p of arrow.userData.parts) p.visible = false;
    e.group.add(arrow);
  }
  e.bossMarks = marks;
}

// ── 만들기 ──

// 보스 방의 위쪽 가운데에 용을 놓습니다(run.js의 startBoss). 체력과 맞았을 때 잃는 시간은 CONFIG.boss
export function spawnDragon() {
  const e = spawnEnemy("boss", { position: { x: 0, y: 0, z: -room.halfH + cfg.spawnBack }, hp: cfg.hp, hitPenalty: cfg.hitPenalty });
  // spawnEnemy가 만든 상자 몸은 치우고 용의 몸을 붙입니다
  e.group.remove(e.body);
  disposeObject(e.body);   // 상자와 거기 붙은 균열, 외곽선까지
  e.crackMat = null;       // 용의 균열은 눈과 등줄기입니다(glowMats)
  buildDragon(e);
  buildMarks(e);
  playSound("boss_roar");   // 용의 등장(2페이즈로 넘어가는 포효에서도 같은 소리)
  e.phase = 1;
  e.lastPattern = null;
  e.thinkLeft = pat.think;
  e.aimYaw = 0;
  e.hitsLeft = 0;
  e.tailLeft = 0;        // 남은 꼬리 휩쓸기 수(2페이즈 왕복)
  e.tailDir = 1;         // 꼬리가 쓰는 방향(+1 / -1)
  e.tailAngle = Math.PI; // 꼬리의 지금 각도(용의 정면에서 잰 것. π = 바로 뒤 = 쉬는 자리)
  e.tailLift = 0;        // 꼬리를 든 각도
  e.sweepDir = 1;
  e.fireAge = 0;
  e.dodgeCounted = false;   // 지금의 불길이나 꼬리 휩쓸기 한 번에서 "무적 구르기로 피함"을 이미 셌는지(아래 touchOnce)
  e.roarAge = -1;
  e.erodeClock = 0;
  e.invulnerable = false;
  e.ejecting = false;       // 구르기나 돌진이 끝났는데 플레이어가 아직 몸 안이라 밖으로 밀어내는 중인지(blockBody)
  e.group.rotation.y = Math.PI;   // 처음에는 아래(플레이어가 들어오는 쪽)를 봅니다
  game.bossPhase = 1;
  return e;
}

// ── 패턴 ──

function yawTo(e) {
  return Math.atan2(player.position.x - e.group.position.x, player.position.z - e.group.position.z);
}

function distTo(e) {
  return Math.hypot(player.position.x - e.group.position.x, player.position.z - e.group.position.z);
}

// 플레이어가 용의 앞쪽 yaw 방향, 각도 arc, 거리 range의 부채꼴 안에 있는지(용의 몸에 겹쳐 서 있으면 방향과 관계없이 안)
function inCone(e, yaw, arc, range) {
  const dist = distTo(e);
  if (dist < e.radius) return true;
  if (dist > range) return false;
  let diff = yawTo(e) - yaw;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));   // -π ~ π로
  return Math.abs(diff) <= arc / 2;
}

// -π ~ π로
function wrapAngle(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

// 플레이어가 용의 지금 방향(몸이 보는 쪽)에서 잰 각도(-π ~ π. 0 = 바로 앞, ±π = 바로 뒤)
function sideAngle(e) {
  return wrapAngle(yawTo(e) - e.group.rotation.y);
}

// 플레이어가 용의 뒤나 옆에 있는지(정면에서 tail.behind보다 뒤쪽)
function isBehind(e) {
  return Math.abs(sideAngle(e)) > pat.tail.behind;
}

// 다음 패턴(디렉터, 2026-11-27의 C-2 수정). 바로 앞 패턴과 같은 것은 고르지 않습니다. 쓸 것이 없으면 null(걸어가며 다시 봄)
//   가까이(tail.range 안) + 뒤·옆        → 꼬리 휩쓸기. 바로 앞이 꼬리면 "turn"(돌아선 뒤 아래 줄로 다시 고름)
//   가까이(claw.start 안) + 정면 쪽       → 할퀴기와 브레스(백스텝 → 브레스) 중 하나(closeChoice의 비율. 바로 앞 것은 빼고)
//   중간 거리(breath.maxDist 안)          → 브레스(백스텝 없음). 바로 앞이 브레스면 돌진 한 번(디렉터, 2026-11-28. 처음에는 "걸어옴"이었는데,
//                                           용이 플레이어보다 느려서 중간 거리를 돌면 브레스 한 번 뒤로 아무 공격도 하지 않았습니다: 창병은 그 거리에서 때릴 수 있습니다)
//   멀리                                  → 돌진 한 번. 바로 앞이 돌진이면 null(걸어와서 중간 거리에서 브레스)
function choosePattern(e, dist) {
  const last = e.lastPattern;
  if (dist <= pat.tail.range && isBehind(e)) return last === "tail" ? "turn" : "tail";
  if (dist <= pat.claw.start) {
    const options = ["claw", "breath"].filter(function (name) { return name !== last; })
      .map(function (name) { return { name: name, weight: pat.closeChoice[name] }; });
    return pickWeighted(options).name;
  }
  if (dist <= pat.breath.maxDist) return last === "breath" ? "charge" : "breath";
  return last === "charge" ? null : "charge";
}

// 백스텝으로 dir 쪽으로 물러날 수 있는 거리(벽과 기둥까지. 최대 backstep.dist). 몸의 반지름만큼 떨어진 곳까지 STEP칸씩 짚어 봅니다
const BACK_STEP = 0.1;   // 짚어 보는 간격(칸. 계산의 정밀도이고 밸런스 값이 아닙니다)
function backRoom(e, dir) {
  const p = e.group.position;
  let d = 0;
  while (d + BACK_STEP <= pat.backstep.dist + 1e-6) {
    const x = p.x + dir.x * (d + BACK_STEP);
    const z = p.z + dir.z * (d + BACK_STEP);
    if (Math.abs(x) > room.halfW - e.radius || Math.abs(z) > room.halfH - e.radius) break;
    if (room.pillars.some(function (q) { return Math.hypot(x - q.x, z - q.z) < e.radius + q.r; })) break;
    d += BACK_STEP;
  }
  return d;
}

// 예고를 시작합니다. 이 순간 플레이어 쪽을 향해 방향을 고정합니다(꼬리 휩쓸기만 지금 방향 그대로: 뒤·옆을 쓸어야 해서)
function beginWindup(e) {
  const name = e.attack;
  if (name !== "tail") {
    e.aimYaw = yawTo(e);
    e.group.rotation.y = e.aimYaw;
  } else {
    e.aimYaw = e.group.rotation.y;
  }
  e.state = "windup";
  e.gap = false;
  if (name === "claw") {
    e.windupTotal = pat.claw.windup;
    e.hitsLeft = pat.claw.hits;
  } else if (name === "breath") {
    e.sweeping = e.phase >= 2 && cfg.phase2.sweep;
    e.windupTotal = e.sweeping ? pat.breath.sweep.windup : pat.breath.windup;
    e.sweepDir = Math.random() < 0.5 ? -1 : 1;
  } else if (name === "tail") {
    e.windupTotal = pat.tail.windup;
    e.tailLeft = e.phase >= 2 ? cfg.phase2.tailCount : 1;
    e.tailDir = Math.random() < 0.5 ? -1 : 1;
    e.tailFrom = e.tailAngle;
    e.liftFrom = e.tailLift;
  } else {
    e.windupTotal = pat.charge.windup;
  }
  e.timer = e.windupTotal;
  // (효과음 자리) 용이 패턴을 예고할 때(패턴마다 다른 소리)
}

// 패턴을 시작합니다. 브레스는 플레이어가 가까우면(backstep.near 안) 먼저 뒤로 물러나고, 예고는 물러난 뒤에 시작합니다
function startPattern(e, name) {
  e.attack = name;
  e.lastPattern = name;
  e.gap = false;
  if (name === "breath" && distTo(e) <= pat.backstep.near) {
    const dir = new THREE.Vector3(e.group.position.x - player.position.x, 0, e.group.position.z - player.position.z);
    if (dir.lengthSq() < 1e-6) dir.set(-Math.sin(e.group.rotation.y), 0, -Math.cos(e.group.rotation.y));   // 겹쳐 있으면 보는 쪽의 반대로
    dir.normalize();
    const space = backRoom(e, dir);
    if (space >= pat.backstep.minDist) {
      e.state = "backstep";
      e.timer = pat.backstep.time;
      e.backDir = dir;
      e.backSpeed = space / pat.backstep.time;
      e.group.rotation.y = yawTo(e);
      // (효과음 자리) 용이 뒤로 뛸 때
      return;
    }
  }
  beginWindup(e);
}

// 꼬리 휩쓸기 뒤에도 플레이어가 뒤·옆이면: turn초 동안 플레이어 쪽으로 돌아선 뒤 할퀴기나 브레스를 고릅니다
function startTurn(e) {
  e.state = "turn";
  e.timer = pat.turn;
  e.turnFrom = e.group.rotation.y;
  e.gap = false;
}

// 꼬리가 쓰기 시작하는 각도와 끝나는 각도(용의 정면에서 잰 것. 뒤쪽 π를 가운데로 arc만큼)
function tailStart(e) { return Math.PI - e.tailDir * pat.tail.arc / 2; }
function tailEnd(e) { return Math.PI + e.tailDir * pat.tail.arc / 2; }

// 꼬리가 a0 → a1로 쓸고 지나간 자리에 플레이어가 있는지(반지름 reach 안. 플레이어의 몸 폭만큼 각도를 넓혀 봅니다)
function tailSwept(e, a0, a1) {
  const dist = distTo(e);
  if (dist > pat.tail.reach + CONFIG.player.radius) return false;
  if (dist < e.radius) return true;
  let rel = sideAngle(e);
  if (rel < 0) rel += Math.PI * 2;   // 꼬리의 각도와 같은 0 ~ 2π로
  const pad = Math.asin(Math.min(1, CONFIG.player.radius / dist));
  return rel >= Math.min(a0, a1) - pad && rel <= Math.max(a0, a1) + pad;
}

// 여러 프레임에 걸쳐 판정하는 공격(불길, 꼬리 휩쓸기)이 이번 프레임에 플레이어에게 닿았을 때 부릅니다.
//   맞는 것은 그대로입니다: 닿는 프레임마다 hitPlayer를 부르고, 연속 피격은 맞은 뒤 무적이 막습니다(불길 한 번에 최대 두 번).
//   **구르기 무적으로 피한 것("회피")은 그 공격 한 번에 한 번만 셉니다**(디렉터, 2026-11-29. 돌진의 lungeHit, 투사체의 spent와 같은 규칙).
//   그전에는 불길 안에 있는 프레임마다 회피가 세어져서(구르기 한 번에 열 번쯤) "잔영"이 여러 번 터지고 회피 세트 6개의 "구르기 충전 +1"이 계속 찼습니다.
//   센 뒤에도 구르기 무적이 끝나면 그 불길에 맞습니다. dodgeCounted는 불길과 꼬리 휩쓸기가 시작될 때마다(2페이즈의 왕복은 한 번씩 따로) 꺼집니다
function touchOnce(e) {
  const dodging = game.rollInvuln > 0;
  if (dodging && e.dodgeCounted) return;
  if (dodging) e.dodgeCounted = true;
  hitPlayer(e.hitPenalty, e);
}

// 이어지는 예고(할퀴기의 두 번째): 짧게. 방향은 첫 예고 때 고정한 그대로입니다(디렉터, 2026-11-28: 할퀴기 도중에는 용이 돌아서지 않습니다.
// 그전에는 여기서 플레이어 쪽으로 다시 돌았습니다. 첫 타 뒤에 옆이나 뒤로 빠지면 두 번째는 맞지 않습니다)
function continuePattern(e, windup) {
  e.state = "windup";
  e.windupTotal = windup;
  e.timer = windup;
}

function startRecover(e, seconds) {
  e.state = "recover";
  e.timer = seconds;
  e.gap = true;
}

// 2페이즈로: 하던 패턴을 멈추고 포효합니다(무적). 몸의 자홍 빛이 점등 곡선으로 다시 켜지고 화면이 짧게 흔들립니다
function startRoar(e) {
  e.phase = 2;
  game.bossPhase = 2;
  e.state = "roar";
  e.timer = cfg.phase2.roarTime;
  e.roarAge = 0;
  e.invulnerable = true;
  e.gap = false;
  e.attack = null;
  game.shake = Math.max(game.shake, cfg.phase2.roarShake);
  e.erodeClock = cfg.erosion.first;
  playSound("boss_roar");
}

// 2페이즈의 바닥 칸 침식: 무작위 칸(플레이어 둘레는 더 자주)을 예고 → 침식. 남는 시간은 영원(보스전이 끝날 때까지). 바닥의 maxRatio까지만
function erosionWeight(e) {
  const er = cfg.erosion;
  const t = CONFIG.env.tileSize;
  const bx = e.group.position.x, bz = e.group.position.z;
  return function (c) {
    // 입구 칸: 플레이어가 들어선 앞쪽 벽(+z) 첫 줄의 가운데
    if (c.z > room.halfH - er.entranceRows * t && Math.abs(c.x) <= er.entranceHalf) return 0;
    // 용이 서 있는 칸(몸이 걸친 칸)
    const dx = Math.max(Math.abs(bx - c.x) - t / 2, 0);
    const dz = Math.max(Math.abs(bz - c.z) - t / 2, 0);
    if (dx * dx + dz * dz < e.radius * e.radius) return 0;
    return Math.hypot(c.x - player.position.x, c.z - player.position.z) <= er.nearRadius ? er.nearWeight : 1;
  };
}

function erosionRoom(e) {
  return Math.floor(cellTotal() * cfg.erosion.maxRatio) - activeCount(e);
}

function castErosion(e) {
  const left = erosionRoom(e);
  if (left <= 0) return;
  const count = Math.min(left, randInt(cfg.erosion.cells[0], cfg.erosion.cells[1]));
  warnCells(pickCellsWeighted(count, erosionWeight(e)), e, Infinity);
  // (효과음 자리) 용이 바닥을 침식시킬 때
}

// ── 몸 막기(디렉터, 2026-11-30): 플레이어가 용의 몸을 걸어서 통과하지 못하게 ──
// 용의 가운데에서 min(용의 몸 반지름 + 플레이어의 몸 반지름 = 2.6칸)보다 가까우면 플레이어를 가운데에서 바깥쪽으로 밀어냅니다. 용은 밀리지 않습니다.
// 용과 플레이어가 이번 프레임의 이동을 다 끝낸 뒤에 부릅니다(updateBoss의 끝). 판정(맞는 거리, 돌진의 "몸끼리 닿음", "몸 안이면 방향과 관계없이 맞음")은 건드리지 않습니다.
//   보통(걸어서 닿았을 때)           그 거리까지 바로 밀어냅니다: 원 밖에서 멈추고, 비스듬히 걸으면 둘레를 따라 미끄러집니다
//   막지 않는 때                     플레이어가 구르는 동안, 용이 돌진하는 동안
//   그 상태가 끝났는데 아직 안(ejecting)  순간 이동시키지 않고 bodyBlock.pushSpeed로 바깥쪽으로. 정확히 가운데라 방향이 없으면 플레이어가 마지막으로 움직이던 방향으로
//   벽·기둥                          밀어낸 뒤에 방의 충돌을 다시 겁니다(벽이나 기둥을 뚫고 밀어내지 않습니다). 벽이 되밀어 아직 안이면 "끼인" 것입니다:
//                                    밀기와 방의 충돌을 몇 번 번갈아 걸어 "용의 원 밖이면서 방 안"인 자리(벽을 따라 옆으로 빠진 자리)를 찾고, 그쪽으로 한 프레임에 pushSpeed까지만 옮깁니다.
//                                    그런 자리가 없으면(구석) 겹친 채로 둡니다. 용에게서 더 가까워지는 쪽으로는 옮기지 않습니다(떨리지 않게)
const BLOCK_EPS = 1e-4;        // 거리의 허용 오차(칸. 계산의 정밀도이고 밸런스 값이 아닙니다)
const BLOCK_ROUNDS = 8;        // 끼었을 때 밀기와 방의 충돌을 번갈아 거는 횟수
const blockAt = new THREE.Vector3();
const blockFrom = new THREE.Vector3();

// 점 p를 용의 가운데에서 min 거리까지 바깥쪽으로 옮깁니다(이미 밖이면 그대로)
function pushOutOf(e, p, min) {
  const pos = e.group.position;
  let dx = p.x - pos.x, dz = p.z - pos.z;
  let dist = Math.hypot(dx, dz);
  if (dist >= min) return;
  if (dist < BLOCK_EPS) {
    const dir = lastMoveDir();   // 정확히 가운데: 방향이 없으므로 플레이어가 마지막으로 움직이던 방향으로
    dx = dir.x; dz = dir.z; dist = 1;
  }
  p.x = pos.x + dx / dist * min;
  p.z = pos.z + dz / dist * min;
}

function blockBody(e, dt) {
  const block = cfg.bodyBlock;
  const pos = e.group.position;
  const p = player.position;
  const radius = CONFIG.player.radius;
  const min = e.radius + radius;
  const depthOf = function (q) { return min - Math.hypot(q.x - pos.x, q.z - pos.z); };   // 몸 안으로 들어온 깊이(0 이하면 밖)
  if (!block || !block.enabled) { e.ejecting = false; return; }
  const inside = depthOf(p) > BLOCK_EPS;
  // 막지 않는 때: 구르는 동안, 용이 돌진하는 동안. 끝났을 때 안에 있으면 그때부터 밀어냅니다(ejecting)
  if (game.roll > 0 || e.state === "lunge") { e.ejecting = inside; return; }
  if (!inside) { e.ejecting = false; return; }

  const maxStep = block.pushSpeed * dt;
  blockFrom.copy(p);
  // 1) 방을 보지 않고 밀어낼 자리 → 방의 충돌. 벽이나 기둥이 되밀지 않으면 그 자리가 답입니다
  blockAt.copy(p);
  pushOutOf(e, blockAt, min);
  const wantX = blockAt.x, wantZ = blockAt.z;
  collide(blockAt, radius);
  let squeezed = Math.hypot(blockAt.x - wantX, blockAt.z - wantZ) > BLOCK_EPS;
  if (squeezed) {
    // 2) 끼임: 번갈아 걸어 벽을 따라 옆으로 빠진 자리를 찾습니다
    for (let i = 0; i < BLOCK_ROUNDS && depthOf(blockAt) > BLOCK_EPS; i++) {
      pushOutOf(e, blockAt, min);
      collide(blockAt, radius);
    }
    // 가운데와 벽 사이에 딱 일직선으로 끼면 밀기와 벽이 서로 되돌려 제자리입니다: 벽을 따라가는 쪽(플레이어가 움직이던 쪽)으로 한 걸음 내 봅니다
    if (Math.hypot(blockAt.x - p.x, blockAt.z - p.z) < BLOCK_EPS && maxStep > 0) {
      const dx = p.x - pos.x, dz = p.z - pos.z, dist = Math.hypot(dx, dz) || 1;
      const dir = lastMoveDir();
      const side = (-dz / dist) * dir.x + (dx / dist) * dir.z >= 0 ? 1 : -1;
      blockAt.set(p.x + side * (-dz / dist) * maxStep, 0, p.z + side * (dx / dist) * maxStep);
      collide(blockAt, radius);
    }
  }
  // 한 프레임에 옮기는 거리: 걸어서 닿은 보통의 경우는 바로(원 밖에서 멈춤), 밀려나는 중이거나 끼었을 때는 pushSpeed까지만(튀지 않게)
  let mx = blockAt.x - p.x, mz = blockAt.z - p.z;
  const move = Math.hypot(mx, mz);
  if ((e.ejecting || squeezed) && move > maxStep) {
    const k = move > 0 ? maxStep / move : 0;
    mx *= k; mz *= k;
  }
  p.x += mx;
  p.z += mz;
  collide(p, radius);
  // 용에게서 더 가까워졌으면(끼인 자리에서 벽이 되민 경우) 옮기지 않은 것으로 합니다: 겹친 채로 가만히 둡니다
  if (depthOf(p) > depthOf(blockFrom) + BLOCK_EPS) p.copy(blockFrom);
  if (depthOf(p) <= BLOCK_EPS) e.ejecting = false;
}

// ── 매 프레임 ──

function setMarks(e, progress) {
  const m = e.bossMarks;
  const telegraph = 0.15 + 0.4 * progress;   // 다른 공격 예고와 같은 진하기
  const windup = e.state === "windup";
  m.claw.visible = windup && e.attack === "claw";
  m.breath.visible = windup && e.attack === "breath" && !e.sweeping;
  m.sweep.visible = windup && e.attack === "breath" && e.sweeping;
  m.charge.visible = windup && e.attack === "charge";
  m.tail.visible = windup && e.attack === "tail";
  for (const key of ["claw", "breath", "sweep", "charge", "tail"]) m[key].material.opacity = telegraph;
  for (let i = 0; i < 2; i++) {
    const on = m.sweep.visible && (i === 0) === (e.sweepDir > 0);
    for (const p of m.arrows[i].userData.parts) {
      p.visible = on;
      p.material.opacity = 0.35 + 0.5 * progress;
    }
  }
  // 불길: 밝은 보라(적이 실제로 공격하는 순간)가 일렁입니다
  const firing = e.state === "breath";
  m.flame.visible = firing && !e.sweeping;
  m.flameNarrow.visible = firing && e.sweeping;
  const op = cfg.flame.opacity;
  const flicker = op[0] + (op[1] - op[0]) * (0.5 + 0.5 * Math.sin(e.fireAge * cfg.flame.flicker * Math.PI * 2));
  m.flame.material.opacity = flicker;
  m.flameNarrow.material.opacity = flicker;
  // 꼬리 휩쓸기: 꼬리가 지나가는 자리(밝은 보라)가 꼬리의 각도를 따라 돕니다
  m.tailHot.visible = e.state === "tail";
  m.tailHot.rotation.y = e.tailAngle;
  m.tailHotFan.visible = m.tailHot.visible;
  m.tailHotFan.material.opacity = op[1];
}

// 꼬리의 자세: 예고 동안 쓸기 시작할 쪽으로 가며 들고, 쓰는 동안 조금 든 채 돌고, 그 밖에는 바로 뒤(π)로 천천히 돌아와 내려놓습니다
function poseTail(e, progress, dt) {
  const lift = cfg.look.tailLift;
  if (e.state === "windup" && e.attack === "tail") {
    e.tailAngle = e.tailFrom + (tailStart(e) - e.tailFrom) * progress;
    e.tailLift = e.liftFrom + (lift - e.liftFrom) * progress;
  } else if (e.state === "tail") {
    e.tailLift = lift * 0.4;
  } else {
    const k = Math.min(1, dt * 8);
    e.tailAngle += (Math.PI - e.tailAngle) * k;
    e.tailLift += (0 - e.tailLift) * k;
  }
  e.tailPivot.rotation.y = e.tailAngle - Math.PI;   // 꼬리 도형은 바로 뒤(π)를 향해 만들어져 있습니다
  e.tailPivot.rotation.x = e.tailLift;
}

function paintBody(e, progress, dt) {
  e.flash = Math.max(0, e.flash - dt);
  // 맞은 순간 = 몸 전체가 흰색. 예고 = 균열(눈, 등줄기)과 림 라이트가 보라로 차오름, 공격하는 동안 = 밝은 보라.
  // 포효하는 동안에는 균열만 점등 곡선으로 켜집니다(2페이즈로 넘어가는 순간의 신호. 공격의 예고가 아니라서 림은 그대로).
  // 2026-11-29(디렉터): 그전에는 예고할 때 몸 전체가 보라로 빛났고 눈과 등줄기는 늘 자홍(2페이즈에 더 밝게)이었습니다
  let signal = "none";
  let level = 0;
  if (e.state === "windup") { signal = "windup"; level = 0.4 + 0.5 * progress; }
  else if (e.state === "lunge" || e.state === "breath" || e.state === "tail") { signal = "strike"; level = 0.8; }
  else if (e.state === "roar") { signal = "roar"; level = igniteValue(Math.max(0, e.roarAge)); }
  paintEnemy(e, e.flash > 0, signal, level);
}

// 매 프레임 호출(main.js. 탑의 몹 다음): 보스전의 용을 움직입니다. 보스가 없으면 아무것도 하지 않습니다
export function updateBoss(frameDt) {
  const e = enemies.find(function (x) { return x.kind === "boss"; });
  if (!e || !e.bossMarks) return;
  // (퍼크의 적 둔화 enemySlow는 2026-11-28에 없앴습니다. 용의 시간은 게임의 시간 그대로 흐릅니다)
  const dt = frameDt;
  const pos = e.group.position;

  // 넉백(용은 enemy.types.boss.knockbackMult만큼만 밀립니다. combat.js가 넣음)
  pos.addScaledVector(e.knock, dt);
  e.knock.multiplyScalar(Math.max(0, 1 - 10 * dt));

  // 2페이즈로 넘어가는 순간(한 번)
  if (e.phase === 1 && e.hp <= e.maxHp * cfg.phase2.ratio) startRoar(e);

  // 퍼크 "흘리기"(2026-11-28): 무적 구르기로 피한 공격이 용의 것이면 용이 기절합니다(하던 패턴을 그 자리에서 멈춤. 불길과 꼬리도 멈춥니다).
  // 포효(무적) 중에는 기절하지 않습니다. 기절 시간은 몹의 bossMult배
  if (e.stunPending > 0) {
    if (e.state !== "roar") {
      e.state = "stun";
      e.timer = e.stunPending * CONFIG.perkFx.stun.bossMult;
      e.stunAge = 0;
      e.attack = null;
      e.gap = false;
      // (효과음 자리) 용이 기절했을 때
    }
    e.stunPending = 0;
  }

  const dist = distTo(e);
  if (e.state === "stun") {
    e.timer -= dt;
    e.stunAge += dt;
    if (e.timer <= 0) {
      e.state = "chase";
      e.thinkLeft = pat.think;
    }
  } else if (e.state === "roar") {
    e.timer -= dt;
    e.roarAge += frameDt;
    if (e.timer <= 0) {
      e.invulnerable = false;
      e.state = "chase";
      e.thinkLeft = pat.think;
    }
  } else if (e.state === "chase") {
    // 플레이어가 뒤·옆으로 꼬리 거리 안에 붙어 있으면 돌지도 걷지도 않습니다(곧 꼬리 휩쓸기). 아니면 플레이어 쪽을 보고 다가갑니다
    const planted = dist <= pat.tail.range && isBehind(e);
    if (!planted) {
      e.group.rotation.y = yawTo(e);
      // 할퀴기 거리보다 멀면 다가갑니다(바짝 붙지는 않습니다)
      if (dist > pat.claw.start * 0.8) {
        tmp.set(player.position.x - pos.x, 0, player.position.z - pos.z).normalize();
        pos.addScaledVector(tmp, e.type.speed * dt);
      }
    }
    e.thinkLeft -= dt;
    if (e.thinkLeft <= 0) {
      const next = choosePattern(e, dist);
      if (next === "turn") startTurn(e);
      else if (next) startPattern(e, next);
    }
  } else if (e.state === "turn") {
    // 돌아서기: turn초 동안 지금 플레이어 쪽으로(따라 돌면서). 끝나면 바로 다시 고릅니다(이제 정면이라 할퀴기나 브레스)
    e.timer -= dt;
    const u = Math.min(1, 1 - e.timer / pat.turn);
    e.group.rotation.y = e.turnFrom + wrapAngle(yawTo(e) - e.turnFrom) * u;
    if (e.timer <= 0) {
      e.group.rotation.y = yawTo(e);
      e.state = "chase";
      e.thinkLeft = 0;
    }
  } else if (e.state === "backstep") {
    // 백스텝: 플레이어 반대쪽으로 물러납니다(몸은 플레이어를 향함. 판정 없음, 무적 아님). 끝나면 물러난 자리에서 브레스의 예고
    pos.addScaledVector(e.backDir, e.backSpeed * dt);
    e.group.rotation.y = yawTo(e);
    e.timer -= dt;
    if (e.timer <= 0) beginWindup(e);
  } else if (e.state === "windup") {
    e.timer -= dt;
    if (e.timer <= 0) {
      if (e.attack === "claw") {
        playSound("boss_claw");
        if (inCone(e, e.aimYaw, pat.claw.arc, pat.claw.reach)) hitPlayer(e.hitPenalty, e);
        e.hitsLeft -= 1;
        if (e.hitsLeft > 0) continuePattern(e, pat.claw.comboWindup);
        else startRecover(e, pat.claw.recover);
      } else if (e.attack === "breath") {
        e.state = "breath";
        playSound("boss_breath");
        e.fireAge = 0;
        e.dodgeCounted = false;   // 새 불길: 회피를 다시 셀 수 있습니다
      } else if (e.attack === "tail") {
        e.state = "tail";
        e.dodgeCounted = false;   // 꼬리 휩쓸기 한 번(2페이즈의 되돌아오는 휩쓸기도 따로 한 번)
        e.timer = pat.tail.sweep;
        e.tailAngle = tailStart(e);
      } else {
        e.state = "lunge";
        playSound("boss_charge");
        e.timer = pat.charge.time;
        e.lungeHit = false;
        e.lungeDir.set(Math.sin(e.aimYaw), 0, Math.cos(e.aimYaw));
      }
    }
  } else if (e.state === "breath") {
    // 불길: 나오는 동안 부채꼴 안에 있으면 맞습니다(맞은 뒤 무적 시간이 연속 피격을 막습니다). 휘쓸기면 부채꼴이 한쪽에서 다른 쪽으로 돕니다
    e.fireAge += dt;
    const b = pat.breath;
    const fire = e.sweeping ? b.sweep.fire : b.fire;
    const u = Math.min(1, e.fireAge / fire);
    let yaw = e.aimYaw;
    let arc = b.arc;
    if (e.sweeping) {
      yaw = e.aimYaw + e.sweepDir * (-b.sweep.sweepAngle / 2 + b.sweep.sweepAngle * u);
      arc = b.sweep.arc;
      e.group.rotation.y = yaw;   // 머리(몸 전체)를 휘두릅니다
    }
    if (inCone(e, yaw, arc, b.range)) touchOnce(e);
    if (e.fireAge >= fire) {
      e.group.rotation.y = e.aimYaw;
      startRecover(e, b.recover);
    }
  } else if (e.state === "lunge") {
    pos.addScaledVector(e.lungeDir, pat.charge.speed * dt);
    const touching = dist < e.radius + CONFIG.player.radius;
    if (touching && !e.lungeHit) {
      e.lungeHit = true;
      hitPlayer(e.hitPenalty, e);
    }
    e.timer -= dt;
    if (e.timer <= 0) startRecover(e, pat.charge.recover);   // 한 번 뛰고 끝(1·2페이즈 같음)
  } else if (e.state === "tail") {
    // 꼬리 휩쓸기: 꼬리가 한쪽 끝에서 다른 쪽 끝으로 sweep초에 쓸고 지나갑니다. 이번 프레임에 지나간 자리에 있으면 맞습니다(용은 돌지 않음)
    e.timer -= dt;
    const u = Math.min(1, 1 - e.timer / pat.tail.sweep);
    const before = e.tailAngle;
    e.tailAngle = tailStart(e) + (tailEnd(e) - tailStart(e)) * u;
    if (tailSwept(e, before, e.tailAngle)) touchOnce(e);
    if (e.timer <= 0) {
      e.tailLeft -= 1;
      if (e.tailLeft > 0) {
        // 2페이즈 왕복: 짧은 예고 뒤 반대 방향으로 한 번 더(끝난 자리가 다음의 시작 자리)
        e.tailDir = -e.tailDir;
        e.state = "windup";
        e.windupTotal = pat.tail.returnWindup;
        e.timer = pat.tail.returnWindup;
        e.tailFrom = e.tailAngle;
        e.liftFrom = e.tailLift;
      } else {
        startRecover(e, pat.tail.recover);
      }
    }
  } else if (e.state === "recover") {
    e.timer -= dt;
    if (e.timer <= 0) {
      e.state = "chase";
      e.gap = false;
      e.thinkLeft = pat.think;
    }
  }

  // 2페이즈의 바닥 칸 침식(포효가 끝난 뒤부터)
  if (e.phase >= 2 && e.state !== "roar") {
    e.erodeClock -= dt;
    if (e.erodeClock <= 0) {
      e.erodeClock = cfg.erosion.every;
      castErosion(e);
    }
  }

  collide(pos, e.radius);
  blockBody(e, dt);   // 몸 막기: 용과 플레이어의 이동이 다 끝난 뒤에 플레이어를 용의 몸 밖으로(구르는 동안과 용이 돌진하는 동안은 막지 않습니다)
  const progress = e.state === "windup" ? 1 - e.timer / Math.max(1e-6, e.windupTotal) : 0;
  poseTail(e, progress, dt);
  setMarks(e, progress);
  paintBody(e, progress, dt);
  showStunMark(e, e.state === "stun", e.stunAge || 0);

  // 빈틈 표시: 빈틈인 동안 용 둘레의 바닥에 흰 네모 테두리(방에 직접 놓아 용이 돌아도 같이 돌지 않게. 지우는 것은 enemy.js의 removeEnemy)
  if (!e.gapMark) {
    const mark = CONFIG.enemy.gapMark;
    e.gapMark = makeGapMark(e.radius * 2 + mark.pad * 2, mark.line);
    scene.add(e.gapMark);
  }
  e.gapMark.visible = e.gap === true;
  e.gapMark.position.set(pos.x, 0, pos.z);
}

// ── 도구용(개발자 모드, 흐름 확인) ──

function theBoss() {
  return enemies.find(function (x) { return x.kind === "boss"; }) || null;
}

// 패턴 하나를 지금 바로 시작합니다(거리와 연속 방지를 무시). name: "claw" / "breath" / "charge" / "tail"
// (브레스는 게임과 같이 플레이어가 가까우면 백스텝부터 합니다)
export function forceBossPattern(name) {
  const e = theBoss();
  if (!e || e.state === "roar") return false;
  startPattern(e, name);
  return true;
}

// 체력을 50%로(다음 프레임에 2페이즈로 넘어갑니다)
export function setBossHalf() {
  const e = theBoss();
  if (!e) return false;
  e.hp = Math.min(e.hp, Math.floor(e.maxHp * cfg.phase2.ratio));
  return true;
}

// 바닥 칸 침식을 지금 최대(바닥의 maxRatio)까지 채웁니다(예고 없이 바로. 2페이즈가 아니어도)
export function fillBossErosion() {
  const e = theBoss();
  if (!e) return 0;
  const left = erosionRoom(e);
  if (left > 0) erodeCells(pickCellsWeighted(left, erosionWeight(e)), e, Infinity);
  return left;
}
