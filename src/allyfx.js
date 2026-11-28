import * as THREE from "three";
import { CONFIG } from "./config.js";
import { scene } from "./scene.js";
import { markGlow } from "./postfx.js";

// ─────────────────────────────────────────────
// 플레이어 편 마법의 겉모습(디렉터, 2026-11-28. D-1단계): 마법 칼날, 연쇄 번개의 줄, 균열, 질주 베기의 궤적.
// 색은 플레이어 편 색 하나입니다(CONFIG.colors.ally. 심지는 allyCore). D-2의 펫도 이 색을 씁니다.
//
// 표현 규칙(디자인 언어의 "빛은 선으로, 면은 어둡게"): 마법은 빛나는 선과 작은 발광체로만 그립니다. 넓은 면을 칠하지 않습니다.
//   선 하나 = 색 띠(ally) + 그 위의 가는 심지(allyCore). 바이옴의 불꽃(몸체 + 심지)과 같은 문법입니다
//   점등 문법(ui/ignite.js)은 쓰지 않습니다: 그건 "열렸다 / 얻었다"의 신호입니다. 여기의 빛은 그냥 나타나서 흐려집니다
//
// 이 파일은 그리기만 합니다. 누구에게 날아가고 누가 맞는지는 magic.js가 정합니다(로직과 연출을 나눔).
// 색은 물체를 만들 때마다 CONFIG에서 읽습니다. 개발자 모드에서 후보 색을 바꾸면 그 뒤에 만들어지는 것부터 새 색입니다
// (마법의 물체는 전부 1초 안에 사라지므로 따로 다시 칠하지 않습니다)
// ─────────────────────────────────────────────

const fx = CONFIG.perkFx;

// 바닥과 나란한 띠 하나짜리 도형(가로 1 × 세로 1, 세로가 z 방향). 모든 선이 이 도형을 같이 쓰고 크기만 다르게 놓습니다
const QUAD = new THREE.PlaneGeometry(1, 1);
QUAD.rotateX(-Math.PI / 2);
QUAD.userData.shared = true;

// 칼날의 도형: 앞(+z)이 뾰족한 연 모양. 길이 1 × 폭 1로 만들어 두고 놓을 때 크기를 곱합니다
const KITE = new THREE.BufferGeometry();
KITE.setAttribute("position", new THREE.Float32BufferAttribute([
  0, 0, 0.5,   0.5, 0, 0.12,   0, 0, -0.5,
  0, 0, 0.5,   0, 0, -0.5,   -0.5, 0, 0.12,
], 3));
KITE.userData.shared = true;

function material(color, opacity) {
  return new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: opacity, depthWrite: false, side: THREE.DoubleSide });
}

function glow(mesh) {
  if (fx.glow) markGlow(mesh);
  return mesh;
}

// 물체를 장면에서 빼고 지웁니다. 같이 쓰는 도형(QUAD, KITE)은 지우지 않습니다
function drop(obj) {
  scene.remove(obj);
  obj.traverse(function (child) {
    if (child.geometry && !child.geometry.userData.shared) child.geometry.dispose();
    if (child.material) child.material.dispose();
  });
}

// 그룹 안의 모든 재질의 불투명도를 "처음 값 × k"로 맞춥니다(처음 값은 userData.base에 적어 둡니다)
function fade(obj, k) {
  obj.traverse(function (child) {
    if (!child.material) return;
    if (child.userData.base === undefined) child.userData.base = child.material.opacity;
    child.material.opacity = child.userData.base * k;
  });
}

// 선 하나(색 띠 + 심지). (x0, z0) → (x1, z1), 굵기 width, 높이 y. 그룹을 돌려줍니다(장면에는 부르는 쪽이 넣습니다)
function makeLine(width, opacity) {
  const group = new THREE.Group();
  const band = glow(new THREE.Mesh(QUAD, material(CONFIG.colors.ally, opacity)));
  const core = glow(new THREE.Mesh(QUAD, material(CONFIG.colors.allyCore, Math.min(1, opacity + 0.15))));
  core.position.y = 0.005;
  group.add(band);
  group.add(core);
  group.userData.width = width;
  return group;
}

function placeLine(line, x0, y, z0, x1, z1) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const length = Math.max(0.001, Math.hypot(dx, dz));
  line.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
  line.rotation.y = Math.atan2(dx, dz);
  line.children[0].scale.set(line.userData.width, 1, length);
  line.children[1].scale.set(line.userData.width * 0.35, 1, length);
}

// 잠깐 보였다 사라지는 것들 { obj, age, life, step(obj, t 0 → 1) }
const fading = [];

function addFading(obj, life, step) {
  scene.add(obj);
  fading.push({ obj: obj, age: 0, life: life, step: step || null });
}

// ── 마법 칼날 ──

// 칼날 하나의 겉모습(연 모양 + 심지 + 뒤로 끌리는 빛 줄기). 앞이 +z입니다. 장면에 넣어서 돌려줍니다
export function createBlade() {
  const b = fx.blade;
  const group = new THREE.Group();
  const body = glow(new THREE.Mesh(KITE, material(CONFIG.colors.ally, 0.95)));
  body.scale.set(b.width, 1, b.length);
  const core = glow(new THREE.Mesh(KITE, material(CONFIG.colors.allyCore, 1)));
  core.scale.set(b.width * 0.4, 1, b.length * 0.7);
  core.position.y = 0.01;
  // 빛 줄기: 칼날의 꼬리에서 뒤로. 날아가기 시작하면 길어집니다(setBladeTrail)
  const tail = glow(new THREE.Mesh(QUAD, material(CONFIG.colors.ally, 0.45)));
  tail.visible = false;
  group.add(body);
  group.add(core);
  group.add(tail);
  group.userData.tail = tail;
  scene.add(group);
  return group;
}

// 칼날 뒤의 빛 줄기의 길이(칸). 0이면 숨깁니다
export function setBladeTrail(blade, length) {
  const tail = blade.userData.tail;
  tail.visible = length > 0.05;
  if (!tail.visible) return;
  tail.scale.set(fx.blade.width * 0.3, 1, length);
  tail.position.set(0, -0.01, -fx.blade.length / 2 - length / 2);
}

// 칼날을 치웁니다. 맞아서 사라질 때는 그 자리에 짧은 빛(작은 십자)을 남깁니다
export function removeBlade(blade, hit) {
  if (hit) {
    const spark = new THREE.Group();
    for (const turn of [0, Math.PI / 2]) {
      const line = makeLine(0.07, 0.9);
      placeLine(line, -0.35, 0, 0, 0.35, 0);
      line.rotation.y += turn;
      spark.add(line);
    }
    spark.position.copy(blade.position);
    spark.rotation.y = blade.rotation.y + Math.PI / 4;
    addFading(spark, fx.blade.trailLife, function (obj, t) { obj.scale.setScalar(0.6 + 0.8 * t); });
  }
  drop(blade);
}

// ── 연쇄 번개 ──

// 점들을 차례로 잇는 번개 줄. points: [{ x, z }, …](둘 이상). 마디마다 옆으로 조금씩 벗어난 꺾은선이고 life초 동안 흐려집니다
export function boltFx(points) {
  const l = fx.lightning;
  const group = new THREE.Group();
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    if (length < 0.01) continue;
    const nx = -dz / length;   // 줄에 수직인 방향
    const nz = dx / length;
    let px = a.x;
    let pz = a.z;
    for (let s = 1; s <= l.segments; s++) {
      const u = s / l.segments;
      const off = s === l.segments ? 0 : (Math.random() * 2 - 1) * l.jitter;   // 끝점은 적의 자리에 정확히
      const qx = a.x + dx * u + nx * off;
      const qz = a.z + dz * u + nz * off;
      const line = makeLine(l.width, 1);
      placeLine(line, px, l.height, pz, qx, qz);
      group.add(line);
      px = qx;
      pz = qz;
    }
  }
  addFading(group, l.life, null);
}

// ── 균열 ──

// (x, z)에 균열을 놓습니다: 가운데에서 뻗는 꺾인 금들 + 터질 범위(radius)의 가는 고리. 장면에 넣어서 돌려줍니다
export function createRift(x, z, radius) {
  const r = fx.rift;
  const group = new THREE.Group();
  const cracks = new THREE.Group();
  const turn = Math.random() * Math.PI * 2;
  for (let i = 0; i < r.lines; i++) {
    const a0 = turn + (i + (Math.random() - 0.5) * 0.5) / r.lines * Math.PI * 2;
    const a1 = a0 + (Math.random() - 0.5) * 1.1;   // 한 번 꺾입니다
    const len = radius * r.reach * (0.7 + Math.random() * 0.3);
    const mx = Math.sin(a0) * len * 0.5;
    const mz = Math.cos(a0) * len * 0.5;
    const ex = mx + Math.sin(a1) * len * 0.5;
    const ez = mz + Math.cos(a1) * len * 0.5;
    const first = makeLine(r.width, 1);
    placeLine(first, 0, 0, 0, mx, mz);
    const second = makeLine(r.width * 0.75, 1);
    placeLine(second, mx, 0, mz, ex, ez);
    cracks.add(first);
    cracks.add(second);
  }
  const ring = glow(new THREE.Mesh(new THREE.RingGeometry(radius - r.ring, radius, 48), material(CONFIG.colors.ally, 1)));
  ring.rotation.x = -Math.PI / 2;
  group.add(cracks);
  group.add(ring);
  group.userData.cracks = cracks;
  group.userData.ring = ring;
  group.position.set(x, 0.09, z);
  scene.add(group);
  setRiftProgress(group, 0);
  return group;
}

// 균열이 터지기까지의 진행(0 → 1): 금이 밝아지며 떨리고, 범위 고리가 서서히 진해집니다
export function setRiftProgress(rift, t) {
  fade(rift.userData.cracks, 0.55 + 0.45 * t * (0.8 + 0.2 * Math.sin(t * 40)));
  fade(rift.userData.ring, 0.12 + 0.4 * t);
}

// 균열이 터집니다: 금이 범위 끝까지 뻗고 고리가 번쩍인 뒤 사라집니다(이 뒤로는 알아서 지워집니다)
export function burstRift(rift) {
  const r = fx.rift;
  scene.remove(rift);
  addFading(rift, r.burstTime, function (obj, t) {
    obj.userData.cracks.scale.setScalar(1 + (1 / r.reach - 1) * Math.min(1, t * 2.2));
    obj.userData.ring.scale.setScalar(1 + 0.08 * t);
  });
}

// 터지지 않고 치울 때(방이 바뀔 때)
export function removeRift(rift) {
  drop(rift);
}

// ── 질주 베기의 궤적 ──

// (x, z)에서 시작하는 궤적. 구르는 동안 moveTrail로 끝점을 옮기고, 구르기가 끝나면 releaseTrail로 흐려지게 합니다
export function createTrail(x, z) {
  const line = makeLine(fx.dash.trailWidth, 0.9);
  line.userData.from = { x: x, z: z };
  placeLine(line, x, 0.1, z, x, z + 0.001);
  scene.add(line);
  return line;
}

export function moveTrail(trail, x, z) {
  placeLine(trail, trail.userData.from.x, 0.1, trail.userData.from.z, x, z);
}

export function releaseTrail(trail) {
  scene.remove(trail);
  addFading(trail, fx.dash.trailLife, null);
}

// ── 그림자 펫이 쓰는 것(2026-11-28. D-2단계. pet.js가 부릅니다) ──

// 펫이 때린 자리에 남는 짧은 빛 줄기 하나. (x, y, z) 가운데, yaw 방향으로 length만큼. life초 동안 조금 길어지며 사라집니다
export function slashFx(x, y, z, yaw, length, life) {
  const group = new THREE.Group();
  const line = makeLine(0.07, 0.95);
  placeLine(line, 0, 0, -length / 2, 0, length / 2);
  group.add(line);
  group.position.set(x, y, z);
  group.rotation.y = yaw;
  addFading(group, life, function (obj, t) { obj.scale.set(1, 1, 0.7 + 0.5 * t); });
}

// 바닥에서 퍼지며 사라지는 가는 고리 하나(세트 6개의 폭발, 대신 맞기). 반지름 radius, life초
export function ringFx(x, z, radius, life) {
  const ring = glow(new THREE.Mesh(new THREE.RingGeometry(radius - fx.rift.ring, radius, 40), material(CONFIG.colors.ally, 0.95)));
  ring.rotation.x = -Math.PI / 2;
  const group = new THREE.Group();
  group.add(ring);
  group.position.set(x, 0.1, z);
  addFading(group, life, function (obj, t) { obj.scale.setScalar(0.45 + 0.55 * t); });
}

// 표식: 적의 머리 위에 뜨는 작은 마름모(선 넷). 사라지지 않는 물체라 장면에 넣지 않고 돌려줍니다(pet.js가 적의 그룹에 붙이고, 적이 지워질 때 같이 지워집니다)
export function createMarkIcon(size, line) {
  const group = new THREE.Group();
  const h = size / 2;
  const corners = [[0, -h], [h, 0], [0, h], [-h, 0]];
  for (let i = 0; i < 4; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % 4];
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), material(CONFIG.colors.ally, 1));
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    strip.position.set((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2);
    strip.rotation.y = Math.atan2(dx, dz);
    strip.scale.set(line, 1, Math.hypot(dx, dz) + line);
    glow(strip);
    group.add(strip);
  }
  return group;
}

// ── 매 프레임 ──

// 사라지는 것들을 흐리게 하고, 다 된 것은 지웁니다. 히트 스톱 중에도 흘러가게 실제 시간(rawDt)을 받습니다
export function updateAllyFx(rawDt) {
  if (frozen) return;
  for (let i = fading.length - 1; i >= 0; i--) {
    const item = fading[i];
    item.age += rawDt;
    const t = Math.min(1, item.age / item.life);
    if (item.step) item.step(item.obj, t);
    fade(item.obj, 1 - t);
    if (t >= 1) {
      drop(item.obj);
      fading.splice(i, 1);
    }
  }
}

// 도구용(비교 화면을 찍을 때): 켜면 사라지는 것들이 흐려지지 않고 그대로 멈춥니다(ui/ignite.js의 freezeIgnite와 같은 쓰임)
let frozen = false;
export function freezeAllyFx(on) {
  frozen = on;
}

// 사라지는 중인 것들을 바로 지웁니다(방이 바뀔 때. magic.js가 부릅니다)
export function clearAllyFx() {
  while (fading.length > 0) drop(fading.pop().obj);
}
