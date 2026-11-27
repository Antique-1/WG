import * as THREE from "three";
import { CONFIG } from "./config.js";
import { randInt } from "./utils.js";
import { scene } from "./scene.js";
import { markGlow } from "./postfx.js";
import { addOutline } from "./outline.js";
import { game, room, enemies } from "./state.js";
import { collide } from "./room.js";
import { getStat } from "./perk.js";
import { player, hitPlayer } from "./player.js";
import { spawnEnemy, makeGapMark } from "./enemy.js";
import { pickCellsWeighted, warnCells, erodeCells, cellTotal, activeCount } from "./erosion.js";
import { igniteValue } from "./ui/ignite.js";

// ─────────────────────────────────────────────
// 용 보스(디렉터, 2026-11-27. C-2단계): 그전의 보스는 휘두르기와 돌진만 하는 "큰 몹"이었습니다(enemy.js의 상태 기계).
// 지금은 패턴 셋과 페이즈가 있어서 이 파일이 따로 움직입니다. 피해, 넉백, 데미지 숫자, 체력 막대는 다른 적과 같습니다
// (적 목록 enemies에 들어가 있고 combat.js가 그대로 때립니다. enemy.js의 updateEnemies는 보스를 건너뜁니다).
//
// 패턴(CONFIG.boss.patterns. 수치는 임시값). 거리로 고르고 같은 패턴을 연달아 쓰지 않습니다(choosePattern)
//   할퀴기(claw)   가까울 때. 앞쪽 짧은 부채꼴을 예고 → 휘두름, 짧은 예고 뒤 한 번 더(2연타)
//   브레스(breath) 중간 거리. 앞쪽 부채꼴을 보라로 예고 → 불길(밝은 보라). 불길이 나오는 동안 부채꼴 안에 있으면 맞습니다
//                  (연속 피격은 맞은 뒤 무적 시간이 막습니다: 지금 규칙). 2페이즈: 좁은 불길이 좌우로 휘씁니다(예고 = 휘쓸 범위 전체 + 방향 화살표)
//   돌진(charge)   멀 때. 예고 띠 → 직선 돌진. 1페이즈 1번, 2페이즈 3번 연속(사이에 짧은 예고로 방향을 다시 잡음)
// 모든 패턴 뒤에 빈틈(recover)이 있고 그동안 바닥에 흰 네모 테두리(enemy.js의 makeGapMark)가 켜집니다.
//
// 페이즈(CONFIG.boss.phase2): 체력이 50% 이하가 되는 순간 한 번 포효합니다(무적 roarTime초, 화면 흔들림, 몸의 자홍 빛이 점등 문법으로 다시 켜짐.
//   시계는 흐릅니다). 그 뒤 2페이즈: 브레스가 휘쓸기로, 돌진이 3번, 바닥 칸 침식이 시작됩니다(CONFIG.boss.erosion. erosion.js의 침식 칸).
//   침식된 칸은 보스전이 끝날 때까지 남고(쌓임) 바닥의 40%에서 멈춥니다. 용이 서 있는 칸과 입구 칸은 고르지 않습니다.
//
// 상태(e.state): chase(다음 패턴까지 걸어감) → windup(예고) → 패턴마다: claw는 바로 판정 / breath(불길) / lunge(돌진) → recover(빈틈) → chase
//               roar(2페이즈로 넘어가는 포효. 무적)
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

// 용의 몸(임시 도형): 몸통, 목과 머리(앞 = +z), 꼬리(뒤). 눈과 등줄기는 자홍으로 빛납니다(보스 전용 색)
function buildDragon(e) {
  const look = cfg.look;
  const type = e.type;
  const bodyMats = [];
  const glowMats = [];
  const part = function (size, x, y, z, outline) {
    const mat = new THREE.MeshStandardMaterial({ color: type.color, roughness: 0.6 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    if (outline) addOutline(mesh, "box");
    e.group.add(mesh);
    bodyMats.push(mat);
    return mesh;
  };
  const glowPart = function (size, x, y, z) {
    const mat = new THREE.MeshStandardMaterial({ color: CONFIG.colors.roomType.boss, emissive: CONFIG.colors.roomType.boss, emissiveIntensity: look.glow, roughness: 0.4 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), mat);
    mesh.position.set(x, y, z);
    markGlow(mesh);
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
  // 꼬리: 뒤로 갈수록 작고 낮아집니다
  let size = look.tail.slice();
  let z = -t[2] / 2 - size[2] / 2 + 0.1;
  for (let i = 0; i < look.tailSegments; i++) {
    part(size, 0, Math.max(size[1] / 2, 0.9 - i * 0.25), z, i === 0);
    z -= size[2] * 0.9;
    size = [size[0] * 0.72, size[1] * 0.8, size[2] * 0.9];
  }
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
  };
  marks.charge.position.z = pat.charge.speed * pat.charge.time / 2;   // 몸 밑에서 앞쪽으로 뻗도록
  for (const key of ["claw", "breath", "sweep", "flame", "flameNarrow", "charge"]) e.group.add(marks[key]);
  for (const arrow of marks.arrows) {
    for (const p of arrow.userData.parts) p.visible = false;
    e.group.add(arrow);
  }
  e.bossMarks = marks;
}

// ── 만들기 ──

// 보스 방의 위쪽 가운데에 용을 놓습니다(run.js의 startBoss). 체력과 맞았을 때 잃는 시간은 CONFIG.boss
export function spawnDragon() {
  const e = spawnEnemy("boss", { position: { x: 0, y: 0, z: -room.halfH + 5 }, hp: cfg.hp, hitPenalty: cfg.hitPenalty });
  // spawnEnemy가 만든 상자 몸은 치우고 용의 몸을 붙입니다
  e.group.remove(e.body);
  e.body.geometry.dispose();
  e.body.material.dispose();
  buildDragon(e);
  buildMarks(e);
  e.phase = 1;
  e.lastPattern = null;
  e.thinkLeft = pat.think;
  e.aimYaw = 0;
  e.hitsLeft = 0;
  e.dashesLeft = 0;
  e.sweepDir = 1;
  e.fireAge = 0;
  e.roarAge = -1;
  e.erodeClock = 0;
  e.invulnerable = false;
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

// 이 거리에서 쓸 수 있는 패턴인지
function allowed(name, dist) {
  if (name === "claw") return dist <= pat.claw.start;
  if (name === "breath") return dist <= pat.breath.maxDist;
  return dist >= pat.charge.minDist;
}

// 다음 패턴: 거리로 먼저 고르고(가까우면 할퀴기, 중간이면 브레스, 멀면 돌진), 바로 앞 패턴과 같으면 그다음 후보. 쓸 것이 없으면 null(더 걸어감)
function choosePattern(e, dist) {
  let order;
  if (dist <= pat.claw.start) order = ["claw", "breath", "charge"];
  else if (dist <= pat.breath.maxDist) order = ["breath", "charge", "claw"];
  else order = ["charge", "breath", "claw"];
  for (const name of order) if (name !== e.lastPattern && allowed(name, dist)) return name;
  return null;
}

// 예고를 시작합니다. 이 순간 플레이어 쪽을 향해 방향을 고정합니다
function startPattern(e, name) {
  e.attack = name;
  e.lastPattern = name;
  e.aimYaw = yawTo(e);
  e.group.rotation.y = e.aimYaw;
  e.state = "windup";
  e.gap = false;
  if (name === "claw") {
    e.windupTotal = pat.claw.windup;
    e.hitsLeft = pat.claw.hits;
  } else if (name === "breath") {
    e.sweeping = e.phase >= 2 && cfg.phase2.sweep;
    e.windupTotal = e.sweeping ? pat.breath.sweep.windup : pat.breath.windup;
    e.sweepDir = Math.random() < 0.5 ? -1 : 1;
  } else {
    e.windupTotal = pat.charge.windup;
    e.dashesLeft = e.phase >= 2 ? cfg.phase2.chargeCount : pat.charge.count;
  }
  e.timer = e.windupTotal;
  // (효과음 자리) 용이 패턴을 예고할 때(패턴마다 다른 소리)
}

// 이어지는 예고(할퀴기의 두 번째, 돌진의 방향 다시 잡기): 플레이어 쪽으로 돌아서서 짧게
function continuePattern(e, windup) {
  e.aimYaw = yawTo(e);
  e.group.rotation.y = e.aimYaw;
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
  // (효과음 자리) 용의 포효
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

// ── 매 프레임 ──

function setMarks(e, progress) {
  const m = e.bossMarks;
  const telegraph = 0.15 + 0.4 * progress;   // 다른 공격 예고와 같은 진하기
  const windup = e.state === "windup";
  m.claw.visible = windup && e.attack === "claw";
  m.breath.visible = windup && e.attack === "breath" && !e.sweeping;
  m.sweep.visible = windup && e.attack === "breath" && e.sweeping;
  m.charge.visible = windup && e.attack === "charge";
  for (const key of ["claw", "breath", "sweep", "charge"]) m[key].material.opacity = telegraph;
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
}

function paintBody(e, progress, dt) {
  e.flash = Math.max(0, e.flash - dt);
  let color = null;
  let intensity = 0;
  if (e.flash > 0) { color = CONFIG.colors.impact; intensity = 1; }
  else if (e.state === "windup") { color = CONFIG.colors.danger; intensity = 0.4 + 0.5 * progress; }
  else if (e.state === "lunge" || e.state === "breath") { color = CONFIG.colors.dangerHot; intensity = 0.8; }
  for (const mat of e.bodyMats) {
    if (color !== null) mat.emissive.set(color);
    mat.emissiveIntensity = intensity;
  }
  // 눈과 등줄기의 자홍 빛: 1페이즈 look.glow, 포효하는 동안 점등 곡선으로 다시 켜져 2페이즈 glowBoost
  let glow = cfg.look.glow;
  if (e.phase >= 2) glow = e.roarAge >= 0 ? cfg.phase2.glowBoost * igniteValue(e.roarAge) : cfg.phase2.glowBoost;
  for (const mat of e.glowMats) mat.emissiveIntensity = glow;
}

// 매 프레임 호출(main.js. 탑의 몹 다음): 보스전의 용을 움직입니다. 보스가 없으면 아무것도 하지 않습니다
export function updateBoss(frameDt) {
  const e = enemies.find(function (x) { return x.kind === "boss"; });
  if (!e || !e.bossMarks) return;
  // 퍼크의 적 둔화는 용에게도 걸립니다(그전 보스와 같음)
  const dt = frameDt * (1 - getStat("enemySlow") / 100);
  const pos = e.group.position;

  // 넉백(용은 enemy.types.boss.knockbackMult만큼만 밀립니다. combat.js가 넣음)
  pos.addScaledVector(e.knock, dt);
  e.knock.multiplyScalar(Math.max(0, 1 - 10 * dt));

  // 2페이즈로 넘어가는 순간(한 번)
  if (e.phase === 1 && e.hp <= e.maxHp * cfg.phase2.ratio) startRoar(e);

  const dist = distTo(e);
  if (e.state === "roar") {
    e.timer -= dt;
    e.roarAge += frameDt;
    if (e.timer <= 0) {
      e.invulnerable = false;
      e.state = "chase";
      e.thinkLeft = pat.think;
    }
  } else if (e.state === "chase") {
    e.group.rotation.y = yawTo(e);
    e.thinkLeft -= dt;
    // 할퀴기 거리보다 멀면 다가갑니다(바짝 붙지는 않습니다)
    if (dist > pat.claw.start * 0.8) {
      tmp.set(player.position.x - pos.x, 0, player.position.z - pos.z).normalize();
      pos.addScaledVector(tmp, e.type.speed * dt);
    }
    if (e.thinkLeft <= 0) {
      const next = choosePattern(e, dist);
      if (next) startPattern(e, next);
    }
  } else if (e.state === "windup") {
    e.timer -= dt;
    if (e.timer <= 0) {
      if (e.attack === "claw") {
        if (inCone(e, e.aimYaw, pat.claw.arc, pat.claw.reach)) hitPlayer(e.hitPenalty);
        e.hitsLeft -= 1;
        if (e.hitsLeft > 0) continuePattern(e, pat.claw.comboWindup);
        else startRecover(e, pat.claw.recover);
      } else if (e.attack === "breath") {
        e.state = "breath";
        e.fireAge = 0;
      } else {
        e.state = "lunge";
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
    if (inCone(e, yaw, arc, b.range)) hitPlayer(e.hitPenalty);
    if (e.fireAge >= fire) {
      e.group.rotation.y = e.aimYaw;
      startRecover(e, b.recover);
    }
  } else if (e.state === "lunge") {
    pos.addScaledVector(e.lungeDir, pat.charge.speed * dt);
    const touching = dist < e.radius + CONFIG.player.radius;
    if (touching && !e.lungeHit) {
      e.lungeHit = true;
      hitPlayer(e.hitPenalty);
    }
    e.timer -= dt;
    if (e.timer <= 0) {
      e.dashesLeft -= 1;
      if (e.dashesLeft > 0) continuePattern(e, pat.charge.redirectWindup);
      else startRecover(e, pat.charge.recover);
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
  const progress = e.state === "windup" ? 1 - e.timer / Math.max(1e-6, e.windupTotal) : 0;
  setMarks(e, progress);
  paintBody(e, progress, dt);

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

// 패턴 하나를 지금 바로 시작합니다(거리와 연속 방지를 무시). name: "claw" / "breath" / "charge"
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
