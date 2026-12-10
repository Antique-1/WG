import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { CONFIG } from "./config.js";
import { scene, camera } from "./scene.js";
import { markGlow } from "./postfx.js";
import { room } from "./state.js";
import { applyInk } from "./ink.js";

// ─────────────────────────────────────────────
// 방 바깥(보이드)의 배경 석상(디렉터, 2026-12-10. 값은 전부 임시값: CONFIG.env.statue)
//
//   **같은 날 디렉터가 고쳤습니다("너무 안 보인다"): 방마다 4개(좌우 바깥에 2개씩), 벽에 더 붙이고(3 → 1.5칸), 바탕을 밝히고(벽색 × 0.5 → 0.8), 발밑에서 위로 비추는 불빛.**
//   탑의 방: 왼쪽에 모래시계 인물상(뒤)·수도자(앞), 오른쪽에 수도자(뒤)·모래시계 인물상(앞) / 보스 방: 용 넷 / 로비와 정비소: 없음
//   석상은 방 안쪽을 바라봅니다. 자리 = 좌우 벽의 바깥 면에서 gap칸, 앞뒤로는 방 길이의 zSpots 지점(1/3, 2/3). 높이 = 화로 기둥의 높이 × height(2 / 2.5 / 3배)
//
// **겉모습뿐입니다**: 충돌 판정이 없고(room.js의 collide가 모릅니다), 그림자를 드리우지도 받지도 않습니다(방 바닥에 석상의 그림자가 떨어지지 않게).
//   방의 크기(room.halfW, halfH)와 지금 바이옴만 읽고 방 생성·전투는 건드리지 않습니다(neon.js와 같은 방식: 메인 루프가 updateStatues를 매 프레임 불러
//   방이나 설정이 달라졌을 때만 다시 놓습니다)
// 재질은 화로 기둥과 같은 방식(툰 재질 + 먹 그림자 + 모델에 든 그림)이고 밝기와 빛은 **꼭짓점의 색**으로 냅니다:
//   바탕 = 그 장소의 벽색 × brightness / 방 쪽을 향한 면(모델의 앞 +Z)은 조명색 쪽으로 살짝(tint) /
//   **발밑의 불빛(가짜 조명)**: 꼭짓점의 높이가 낮을수록(그리고 면이 아래를 향할수록) 그 층의 조명색 쪽으로 섞습니다 → 아래쪽이 밝고 위로 갈수록 어두워집니다.
//   진짜 광원을 석상마다 두지 않습니다(포인트 라이트를 늘리면 조명 받는 재질 전부가 비싸집니다). 꼭짓점의 색은 놓을 때 한 번 칠할 뿐이라 프레임마다 드는 값이 없습니다.
//   발밑의 빛나는 판(둥글게 번지는 그림 한 장. 색을 더하는 방식 + 빛 번짐)은 석상 넷의 것을 도형 하나에 모아 한 번에 그립니다
// 그리기: 같은 모델의 석상은 인스턴싱으로 한 번에(탑 = 모델 둘 → 2번, 보스 방 = 1번) + 판 1번. 빛 번짐용 그림에 한 번씩 더 들어갑니다
// **모델은 처음 불러오기에 받지 않습니다**: CONFIG.models에 등록하지 않고(등록하면 켜질 때 미리 받습니다) 이 파일이 "처음 필요해진 때"(탑의 방이나 보스 방에
//   들어설 때. 그때는 장소를 옮기는 연출로 화면이 어둡습니다) 직접 받습니다. 못 받으면 그 석상만 없습니다
// 원본은 art/statues/(디렉터가 만든 것: 고치지 않습니다). public/models/의 것은 그대로 복사한 것입니다
// ─────────────────────────────────────────────

const group = new THREE.Group();
group.name = "statues";
scene.add(group);

const loader = new GLTFLoader();
const kits = {};          // 모델 이름 → { state: "loading" | "ready" | "failed", geometry, material, triangles }
let on = !!CONFIG.env.statue.on;
let builtFor = null;
let placed = [];          // 지금 놓인 석상들(도구용): { name, x, z, scale, rotationY, side }
let plateTexture = null;

function palette() {
  return CONFIG.env.biomes[CONFIG.env.biome];
}
function lightLevel() {
  const cfg = CONFIG.env.statue;
  return cfg.lights[cfg.light] || cfg.lights.off;
}

// 화면에 보이는 색(sRGB) 기준으로 어둡게 / 섞기(roomart.js의 shade, mixSeen과 같은 계산)
function shade(hex, factor) {
  const c = new THREE.Color(hex).convertLinearToSRGB();
  return new THREE.Color().setRGB(c.r * factor, c.g * factor, c.b * factor, THREE.SRGBColorSpace);
}
function mixSeen(a, b, t) {
  const p = a.clone().convertLinearToSRGB();
  const q = b.clone().convertLinearToSRGB();
  return new THREE.Color().setRGB(p.r + (q.r - p.r) * t, p.g + (q.g - p.g) * t, p.b + (q.b - p.b) * t, THREE.SRGBColorSpace);
}

// 모델 하나를 받아 둡니다(한 번만). 다 받으면 다음 프레임에 다시 놓이게 builtFor를 비웁니다
function ensure(name) {
  if (kits[name]) return kits[name];
  const kit = kits[name] = { state: "loading", geometry: null, material: null, triangles: 0 };
  const file = CONFIG.env.statue.models[name].file;
  loader.load(import.meta.env.BASE_URL + "models/" + file, function (gltf) {
    let mesh = null;
    gltf.scene.updateWorldMatrix(true, true);
    gltf.scene.traverse(function (o) { if (o.isMesh && !mesh) mesh = o; });
    if (!mesh) { kit.state = "failed"; console.warn("석상 모델에 메시가 없습니다: " + file); return; }
    const geometry = mesh.geometry.clone();
    geometry.applyMatrix4(mesh.matrixWorld);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    geometry.setAttribute("color", new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count * 3).fill(1), 3));
    const material = new THREE.MeshToonMaterial({ vertexColors: true, map: mesh.material.map || null });
    applyInk(material, "env");   // 먹 그림자: 해를 등진 면이 먹색 쪽으로(화로 기둥과 같습니다)
    kit.geometry = geometry;
    kit.material = material;
    kit.triangles = (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3;
    kit.state = "ready";
    builtFor = null;
  }, undefined, function () {
    kit.state = "failed";
    console.warn("석상 모델을 불러오지 못했습니다: " + file);
  });
  return kit;
}

// 꼭짓점의 색: 돌색(그 장소의 벽색 × brightness) + 방 쪽을 향한 면의 물듦 + 발밑의 불빛(낮을수록, 면이 아래를 향할수록 조명색 쪽으로)
function paint(kit) {
  const cfg = CONFIG.env.statue;
  const level = lightLevel();
  const base = shade(palette().wall, cfg.brightness);
  const light = new THREE.Color(palette().lightColor);
  const position = kit.geometry.attributes.position;
  const normal = kit.geometry.attributes.normal;
  const color = kit.geometry.attributes.color;
  const box = kit.geometry.boundingBox;
  const tall = Math.max(1e-6, box.max.y - box.min.y);
  for (let i = 0; i < color.count; i++) {
    const facing = Math.pow(Math.max(0, normal.getZ(i)), cfg.tintFocus);
    const low = 1 - Math.min(1, Math.max(0, (position.getY(i) - box.min.y) / tall));            // 1 = 발밑, 0 = 꼭대기
    const under = cfg.upFacing + (1 - cfg.upFacing) * Math.max(0, -normal.getY(i));            // 아래를 향한 면이 더 받습니다
    const up = level.up * Math.pow(low, cfg.upFalloff) * under;
    const amount = Math.min(1, cfg.tint * facing + up);
    const c = amount > 0 ? mixSeen(base, light, amount) : base;
    color.setXYZ(i, c.r, c.g, c.b);
  }
  color.needsUpdate = true;
}

// 지금 방에 놓을 석상들. 넷이면 [왼쪽 뒤, 왼쪽 앞, 오른쪽 뒤, 오른쪽 앞], 둘이면 [왼쪽, 오른쪽](방의 가운데: 그전의 배치. 도구가 견줄 때). 놓지 않는 곳이면 null
function wanted() {
  if (!on) return null;
  const cfg = CONFIG.env.statue;
  if (CONFIG.env.biome === CONFIG.env.bossBiome) return cfg.boss;
  if (palette().tower === false) return null;   // 로비와 정비소
  return cfg.tower;
}

// 석상마다의 자리: { name, side(-1 왼쪽 / 1 오른쪽), z }
function spotsOf(want) {
  const cfg = CONFIG.env.statue;
  if (want.length === 2) return [{ name: want[0], side: -1, z: cfg.z }, { name: want[1], side: 1, z: cfg.z }];
  const zAt = function (ratio) { return -room.halfH + room.halfH * 2 * ratio; };   // 뒤쪽 벽(-z)에서 방 길이의 ratio 지점
  return [
    { name: want[0], side: -1, z: zAt(cfg.zSpots[0]) }, { name: want[1], side: -1, z: zAt(cfg.zSpots[1]) },
    { name: want[2], side: 1, z: zAt(cfg.zSpots[0]) }, { name: want[3], side: 1, z: zAt(cfg.zSpots[1]) },
  ];
}

// 발밑의 빛: 가운데가 밝고 가장자리로 사라지는 둥근 그림(검은 곳은 색을 더하지 않습니다)
function plateMap() {
  if (plateTexture) return plateTexture;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "#ffffff"); g.addColorStop(0.35, "#8a8a8a"); g.addColorStop(1, "#000000");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  plateTexture = new THREE.CanvasTexture(canvas);
  plateTexture.colorSpace = THREE.SRGBColorSpace;
  return plateTexture;
}

function clear() {
  for (const child of group.children.slice()) {
    group.remove(child);
    if (child.isInstancedMesh) child.dispose();                     // 인스턴스의 행렬만 지웁니다(도형과 재질은 모델마다 하나를 계속 씁니다)
    else { child.geometry.dispose(); child.material.dispose(); }    // 발밑의 판
  }
  placed = [];
}

export function updateStatues() {
  const cfg = CONFIG.env.statue;
  const want = wanted();
  const key = want === null ? "" : [want.join("/"), CONFIG.env.biome, room.seed, room.halfW, room.halfH, cfg.height, cfg.gap, cfg.z, cfg.zSpots.join("/"), cfg.baseY, cfg.brightness, cfg.tint, cfg.tintFocus,
    cfg.light, cfg.upFalloff, cfg.upFacing, cfg.plateSize,
    want.map(function (name) { return ensure(name).state; }).join("/")].join("|");
  if (key === builtFor) return;
  builtFor = key;
  clear();
  if (want === null) return;
  const scale = cfg.pillarHeight * cfg.height;                       // 모델은 높이 1칸 기준
  const x = room.halfW + CONFIG.env.wall.thickness + cfg.gap;        // 좌우 벽의 바깥 면에서 gap칸
  const byName = {};
  for (const spot of spotsOf(want)) {
    const kit = ensure(spot.name);
    if (kit.state !== "ready") continue;
    (byName[spot.name] = byName[spot.name] || []).push(spot);
  }
  const dummy = new THREE.Object3D();
  for (const name in byName) {
    const kit = kits[name];
    paint(kit);
    const mesh = new THREE.InstancedMesh(kit.geometry, kit.material, byName[name].length);   // 같은 모델은 한 번에 그립니다
    byName[name].forEach(function (spot, i) {
      dummy.position.set(spot.side * x, cfg.baseY, spot.z);
      dummy.rotation.set(0, -spot.side * Math.PI / 2, 0);            // 모델의 앞(+Z)이 방 안쪽을 보게: 왼쪽 석상은 +X, 오른쪽 석상은 -X
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      placed.push({ name: name, x: dummy.position.x, z: spot.z, scale: scale, rotationY: dummy.rotation.y, side: spot.side, castShadow: false });
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;                                      // 인스턴스들이 방의 양쪽 끝에 흩어져 있어서 도형 하나의 범위로는 가릴 수 없습니다
    mesh.castShadow = false;                                         // 방 바닥에 그림자를 드리우지 않습니다
    mesh.receiveShadow = false;
    group.add(mesh);
  }
  // 발밑의 빛나는 판: 석상마다 네모 하나를 도형 하나에 모읍니다(색을 더하는 방식. 빛 번짐에 넣습니다). 불빛이 꺼져 있으면 만들지 않습니다
  const level = lightLevel();
  if (level.plate > 0 && placed.length) {
    const r = scale * cfg.plateSize;
    const positions = [], uvs = [], indices = [];
    placed.forEach(function (s, i) {
      const y = cfg.baseY + cfg.plateY;
      positions.push(s.x - r, y, s.z - r, s.x + r, y, s.z - r, s.x + r, y, s.z + r, s.x - r, y, s.z + r);
      uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
      indices.push(i * 4, i * 4 + 2, i * 4 + 1, i * 4, i * 4 + 3, i * 4 + 2);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    const material = new THREE.MeshBasicMaterial({ map: plateMap(), color: new THREE.Color(palette().lightColor).multiplyScalar(level.plate),
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const plate = new THREE.Mesh(geometry, material);
    plate.frustumCulled = false;
    markGlow(plate);
    group.add(plate);
  }
}

// 개발자 모드: 석상을 켜고 끕니다 / 높이를 2 → 2.5 → 3배로 돌립니다 / 발밑의 불빛을 꺼짐 → 약하게 → 강하게로 돌립니다
export function statuesOn() { return on; }
export function setStatues(value) { on = !!value; }
export function statueHeight() { return CONFIG.env.statue.height; }
export function setStatueHeight(value) { CONFIG.env.statue.height = value; }
export function nextStatueHeight() {
  const cfg = CONFIG.env.statue;
  cfg.height = cfg.heights[(cfg.heights.indexOf(cfg.height) + 1) % cfg.heights.length];
  return cfg.height;
}
export function statueLight() { return CONFIG.env.statue.light; }
export function statueLightName() { return lightLevel().name; }
export function setStatueLight(id) { if (CONFIG.env.statue.lights[id]) CONFIG.env.statue.light = id; }
export function nextStatueLight() {
  const cfg = CONFIG.env.statue;
  const ids = Object.keys(cfg.lights);
  cfg.light = ids[(ids.indexOf(cfg.light) + 1) % ids.length];
  return cfg.light;
}

// 도구용: 지금 놓인 석상의 수와 삼각형, 모델마다의 상태, 자리, 그리는 물체의 수(인스턴싱한 모델 + 판)
export function statueInfo() {
  let triangles = 0;
  for (const s of placed) triangles += kits[s.name].triangles;
  const states = {};
  for (const name in kits) states[name] = kits[name].state;
  return { on: on, count: placed.length, triangles: triangles, states: states, height: CONFIG.env.statue.height, light: CONFIG.env.statue.light,
    objects: group.children.length, plate: group.children.some(function (c) { return !c.isInstancedMesh; }),
    spots: placed.map(function (s) { return { name: s.name, x: s.x, z: s.z, scale: s.scale, rotationY: s.rotationY, castShadow: false }; }) };
}

// 도구용: 석상마다 화면 안에 들어온 비율(석상을 감싼 상자를 화면에 비춘 네모 가운데 화면 안에 있는 넓이의 비율. 0 ~ 1)
export function statueOnScreen() {
  const v = new THREE.Vector3();
  const w = window.innerWidth, h = window.innerHeight;
  return placed.map(function (s) {
    const box = kits[s.name].geometry.boundingBox;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).multiplyScalar(s.scale);
      v.applyAxisAngle(new THREE.Vector3(0, 1, 0), s.rotationY);
      v.x += s.x; v.y += CONFIG.env.statue.baseY; v.z += s.z;
      v.project(camera);
      const sx = (v.x + 1) / 2 * w, sy = (1 - v.y) / 2 * h;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    const area = Math.max(1e-6, (x1 - x0) * (y1 - y0));
    const inside = Math.max(0, Math.min(x1, w) - Math.max(x0, 0)) * Math.max(0, Math.min(y1, h) - Math.max(y0, 0));
    return { name: s.name, side: s.side, z: s.z, share: inside / area };
  });
}
