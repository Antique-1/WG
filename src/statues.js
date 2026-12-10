import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { CONFIG } from "./config.js";
import { scene } from "./scene.js";
import { room } from "./state.js";
import { applyInk } from "./ink.js";

// ─────────────────────────────────────────────
// 방 바깥(보이드)의 배경 석상(디렉터, 2026-12-10. 값은 전부 임시값: CONFIG.env.statue)
//
//   탑의 방: 왼쪽 바깥에 모래시계를 든 인물상, 오른쪽 바깥에 손을 내민 수도자 / 보스 방: 좌우 바깥에 앉은 용 / 로비와 정비소: 없음
//   석상은 방 안쪽을 바라봅니다. 자리 = 좌우 벽의 바깥 면에서 gap칸, 앞뒤로는 방의 가운데. 높이 = 화로 기둥의 높이 × height(2 / 2.5 / 3배)
//
// **겉모습뿐입니다**: 충돌 판정이 없고(room.js의 collide가 모릅니다), 그림자를 드리우지도 받지도 않습니다(방 바닥에 석상의 그림자가 떨어지지 않게).
//   방의 크기(room.halfW)와 지금 바이옴만 읽고 방 생성·전투는 건드리지 않습니다(neon.js와 같은 방식: 메인 루프가 updateStatues를 매 프레임 불러
//   방이나 설정이 달라졌을 때만 다시 놓습니다)
// 모습 = 어둠 속 실루엣: 재질은 화로 기둥과 같은 방식(툰 재질 + 먹 그림자 + 모델에 든 그림)이고, 꼭짓점의 색으로 어둡게 깔되
//   방 쪽을 향한 면(모델의 앞 +Z)만 그 층의 조명색 쪽으로 살짝 물들입니다(tint, tintFocus)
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

function palette() {
  return CONFIG.env.biomes[CONFIG.env.biome];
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

// 꼭짓점의 색: 어두운 돌색(그 장소의 벽색 × brightness). 방 쪽을 향한 면(법선의 +Z 성분)만 조명색 쪽으로 물듭니다
function paint(kit) {
  const cfg = CONFIG.env.statue;
  const base = shade(palette().wall, cfg.brightness);
  const light = new THREE.Color(palette().lightColor);
  const normal = kit.geometry.attributes.normal;
  const color = kit.geometry.attributes.color;
  for (let i = 0; i < color.count; i++) {
    const facing = Math.pow(Math.max(0, normal.getZ(i)), cfg.tintFocus);
    const c = cfg.tint > 0 ? mixSeen(base, light, cfg.tint * facing) : base;
    color.setXYZ(i, c.r, c.g, c.b);
  }
  color.needsUpdate = true;
}

// 지금 방에 놓을 석상들: [왼쪽 모델, 오른쪽 모델]. 놓지 않는 곳이면 null
function wanted() {
  if (!on) return null;
  const cfg = CONFIG.env.statue;
  if (CONFIG.env.biome === CONFIG.env.bossBiome) return cfg.boss;
  if (palette().tower === false) return null;   // 로비와 정비소
  return cfg.tower;
}

function clear() {
  while (group.children.length) group.remove(group.children[0]);   // 도형과 재질은 모델마다 하나를 계속 씁니다(지우지 않습니다)
}

export function updateStatues() {
  const cfg = CONFIG.env.statue;
  const want = wanted();
  const key = want === null ? "" : [want.join("/"), CONFIG.env.biome, room.seed, room.halfW, room.halfH, cfg.height, cfg.gap, cfg.z, cfg.baseY, cfg.brightness, cfg.tint, cfg.tintFocus,
    want.map(function (name) { return ensure(name).state; }).join("/")].join("|");
  if (key === builtFor) return;
  builtFor = key;
  clear();
  if (want === null) return;
  const scale = cfg.pillarHeight * cfg.height;                       // 모델은 높이 1칸 기준
  const x = room.halfW + CONFIG.env.wall.thickness + cfg.gap;        // 좌우 벽의 바깥 면에서 gap칸
  const painted = {};
  want.forEach(function (name, index) {
    const kit = ensure(name);
    if (kit.state !== "ready") return;
    if (!painted[name]) { paint(kit); painted[name] = true; }
    const side = index === 0 ? -1 : 1;                               // 0 = 왼쪽, 1 = 오른쪽
    const mesh = new THREE.Mesh(kit.geometry, kit.material);
    mesh.position.set(side * x, cfg.baseY, cfg.z);
    mesh.rotation.y = -side * Math.PI / 2;                           // 모델의 앞(+Z)이 방 안쪽을 보게: 왼쪽 석상은 +X, 오른쪽 석상은 -X
    mesh.scale.setScalar(scale);
    mesh.castShadow = false;                                         // 방 바닥에 그림자를 드리우지 않습니다
    mesh.receiveShadow = false;
    group.add(mesh);
  });
}

// 개발자 모드: 석상을 켜고 끕니다 / 높이를 2 → 2.5 → 3배로 돌립니다
export function statuesOn() { return on; }
export function setStatues(value) { on = !!value; }
export function statueHeight() { return CONFIG.env.statue.height; }
export function setStatueHeight(value) { CONFIG.env.statue.height = value; }
export function nextStatueHeight() {
  const cfg = CONFIG.env.statue;
  cfg.height = cfg.heights[(cfg.heights.indexOf(cfg.height) + 1) % cfg.heights.length];
  return cfg.height;
}

// 도구용: 지금 놓인 석상의 수와 삼각형, 모델마다의 상태, 자리
export function statueInfo() {
  let triangles = 0;
  for (const mesh of group.children) triangles += (mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.attributes.position.count) / 3;
  const states = {};
  for (const name in kits) states[name] = kits[name].state;
  return { on: on, count: group.children.length, triangles: triangles, states: states, height: CONFIG.env.statue.height,
    spots: group.children.map(function (m) { return { x: m.position.x, z: m.position.z, scale: m.scale.x, rotationY: m.rotation.y, castShadow: m.castShadow }; }) };
}
