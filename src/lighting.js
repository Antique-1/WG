import * as THREE from "three";
import { CONFIG } from "./config.js";
import { hash01 } from "./utils.js";
import { scene, camera, setAmbientTint } from "./scene.js";

// ─────────────────────────────────────────────
// 바이옴 광원: 구간(바이옴)마다 정해진 조명색으로 화면의 색조를 하나로 묶습니다.
// 수치는 CONFIG.env.lighting과 CONFIG.env.lightTypes, 조명색과 광원 목록은 CONFIG.env.biomes에 있습니다
//
// 하는 일
//   환경광 색조   장면 전체를 고르게 비추는 빛에 조명색을 약하게 섞습니다
//   환경 광원의 색 조명색에서 채도와 명도를 낮춘 색(envLightColor). 화로와 외곽 장식 띠가 이 색으로 빛납니다
//   화로          뒤쪽 벽에 문 양옆으로 겁니다. 불꽃은 환경 광원의 색으로 빛나고 밝기가 불규칙하게 조금 흔들립니다
//   빛무리        불꽃 둘레에 겹쳐 그리는 둥근 그라데이션(스프라이트: 언제나 화면을 마주 보는 판). 불꽃이 빛을 내뿜는 것처럼 보이게 합니다.
//                 블룸 대신 그려 넣는 빛입니다(블룸은 신호색에만 씁니다). 크기와 세기는 광원 종류마다 CONFIG에 따로 있습니다
//   빛 번짐       화로마다 아래 바닥과 둘레 벽에 조명색의 둥근 그라데이션을 깝니다(색을 더하는 방식). 불꽃과 같이 흔들립니다
//   포인트 라이트  실제로 주변 물체를 비추는 광원. 계산이 비싸서 최대 개수(CONFIG.env.lighting.maxPointLights)만 씁니다.
//                 플레이어와 가까운 화로에 붙이고, 나머지 화로의 빛은 빛 번짐으로만 나타냅니다
//
// 왜 빛 번짐을 그려 넣는가: 이 게임의 바닥과 벽은 조명을 받지 않는 재질이라 포인트 라이트를 놓아도 밝아지지 않습니다.
// 그래서 "빛이 닿은 것처럼 보이는 그림"을 바닥과 벽 위에 얹습니다. 포인트 라이트는 캐릭터와 몹에 조명색을 묻히는 데 씁니다
//
// 규칙(docs/ART_DIRECTION.md): 광원과 빛 번짐은 벽 쪽에만 둡니다. 밝기는 강조색(금, 보라, 흰색)보다 낮게 둡니다.
// 화면을 흑백으로 바꿨을 때 환경 광원이 방 가운데와 캐릭터보다 밝으면 안 됩니다(시각적 위계)
// ─────────────────────────────────────────────

const lightGroup = new THREE.Group();
scene.add(lightGroup);

// 둥근 그라데이션 그림: 가운데가 밝고 가장자리로 갈수록 검정. 색을 더하는 재질에 쓰므로 검정은 아무것도 더하지 않습니다.
// 한 번 만들어 모든 빛 번짐이 같이 씁니다(색은 재질이 곱합니다)
function makeGlowTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  // 가운데에서 가장자리까지: 빠르게 어두워지다가 천천히 사라지게
  gradient.addColorStop(0, "rgb(255,255,255)");
  gradient.addColorStop(0.25, "rgb(150,150,150)");
  gradient.addColorStop(0.55, "rgb(55,55,55)");
  gradient.addColorStop(0.8, "rgb(14,14,14)");
  gradient.addColorStop(1, "rgb(0,0,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
export const glowTexture = makeGlowTexture();   // roomart.js도 씁니다(외곽 띠의 발광 지점에서 번지는 빛)

// 같이 쓰는 도형들(화로마다 크기와 위치만 바꿔 씁니다)
const bowlGeometry = new THREE.CylinderGeometry(0.34, 0.2, 0.28, 8);     // 화로의 그릇
const armGeometry = new THREE.BoxGeometry(0.12, 0.1, 1);                 // 벽에서 그릇까지의 받침대(길이는 놓을 때 맞춥니다)
const flameGeometry = new THREE.ConeGeometry(0.24, 0.7, 6);              // 불꽃(위에서 내려다봐도 뾰족해 보이게 길쭉하게)
const wallDiscGeometry = new THREE.PlaneGeometry(2, 2);                  // 벽에 번지는 빛: 벽을 보고 선 네모 판(반지름 1)
// 바닥에 번지는 빛: 원의 앞쪽 절반만 쓰는 판. 원의 중심이 벽과 바닥이 만나는 선에 오고, 벽 뒤쪽 절반은 그리지 않습니다
const floorHalfGeometry = (function () {
  const geometry = new THREE.BufferGeometry();
  // 꼭짓점: 벽 쪽 두 점(z = 0), 방 안쪽 두 점(z = 1). 그림의 위쪽 절반(v 0.5 ~ 1)을 입힙니다
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 0, 1, -1, 0, 1], 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0.5, 1, 0.5, 1, 1, 0, 1], 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
})();

const bodyMaterial = new THREE.MeshBasicMaterial();   // 화로의 그릇과 받침대(빛나지 않는 어두운 색)

// 진짜 광원. 개수가 바뀌면 조명을 받는 재질을 전부 다시 준비해야 해서(화면이 잠깐 멈춥니다),
// 처음에 최대 개수만큼 만들어 장면에 넣어 두고 방이 바뀌어도 위치와 세기만 바꿉니다
const pointLights = [];
for (let i = 0; i < CONFIG.env.lighting.maxPointLights; i++) {
  const light = new THREE.PointLight(0xffffff, 0, 1);
  scene.add(light);
  pointLights.push(light);
}

// 지금 방의 광원들: { x, y, z 광원의 위치, flame 불꽃 재질, halo 빛무리 재질, floor·wall 빛 번짐 재질, phase 흔들림의 엇갈림, power 지금 밝기 배수 }
let sources = [];
let disposables = [];   // 이 방에서만 쓰는 재질. 다음 방을 만들 때 해제합니다
let clock = 0;

function biome() {
  return CONFIG.env.biomes[CONFIG.env.biome];
}

// 환경 광원의 색: 바이옴의 조명색에서 채도와 명도를 낮춘 색(색상은 그대로). 화로의 불꽃과 빛 번짐, 외곽 장식 띠가 씁니다.
// 조명색을 그대로 쓰면 벽 쪽이 화면에서 가장 눈에 띄어서, 시선이 전투 공간(방 가운데와 캐릭터)에 머물도록 한 단계 눌러 둡니다.
// 배수는 CONFIG.env.lighting의 glowSaturation, glowValue. 색 고르는 도구의 "채도(S)"와 "명도(V)" 막대를 내리는 것과 같은 계산입니다
export function envLightColor() {
  const cfg = CONFIG.env.lighting;
  const c = new THREE.Color(biome().lightColor).convertLinearToSRGB();   // 화면에 보이는 값(0 ~ 1)으로
  const max = Math.max(c.r, c.g, c.b);
  // 채도 낮추기: 가장 큰 성분은 그대로 두고 나머지 둘을 그쪽으로 끌어올립니다(셋이 같아지면 회색). 색상은 바뀌지 않습니다
  const tone = function (v) { return (max - (max - v) * cfg.glowSaturation) * cfg.glowValue; };
  return new THREE.Color().setRGB(tone(c.r), tone(c.g), tone(c.b), THREE.SRGBColorSpace);
}

// 화로 하나를 뒤쪽 벽에 겁니다. x 가로 위치, wallZ 벽의 앞면
function addBrazier(x, wallZ, index) {
  const cfg = CONFIG.env.lightTypes.brazier;
  const color = envLightColor();
  const k = cfg.size;                       // 크기 배수
  const out = 0.45 * k;                     // 그릇의 중심이 벽에서 나온 거리
  const y = cfg.height;

  const arm = new THREE.Mesh(armGeometry, bodyMaterial);
  arm.scale.set(k, k, out);
  arm.position.set(x, y - 0.12 * k, wallZ + out / 2);
  lightGroup.add(arm);

  const bowl = new THREE.Mesh(bowlGeometry, bodyMaterial);
  bowl.scale.setScalar(k);
  bowl.position.set(x, y, wallZ + out);
  lightGroup.add(bowl);

  // 불꽃: 환경 광원의 색으로 빛납니다
  const flameMaterial = new THREE.MeshBasicMaterial();
  const flame = new THREE.Mesh(flameGeometry, flameMaterial);
  flame.scale.setScalar(k);
  flame.position.set(x, y + 0.46 * k, wallZ + out);
  lightGroup.add(flame);
  disposables.push(flameMaterial);

  // 빛무리: 불꽃을 가운데에 두고 화면을 마주 보는 둥근 그라데이션(색을 더하는 방식)
  let haloMaterial = null;
  if (cfg.halo.glow > 0 && cfg.halo.size > 0) {
    haloMaterial = new THREE.SpriteMaterial({
      map: glowTexture, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    });
    const halo = new THREE.Sprite(haloMaterial);
    halo.scale.set(cfg.halo.size, cfg.halo.size, 1);
    // 화면을 마주 보는 판이라 위쪽 절반이 뒤로 누워 벽 속에 묻힙니다(묻힌 곳은 안 그려집니다).
    // 판 전체가 벽 앞에 오도록 카메라 쪽으로 당겨 놓습니다. 직교 카메라에서는 당겨도 화면에서의 자리가 그대로입니다
    const toCamera = camera.getWorldDirection(new THREE.Vector3()).negate();
    const screenUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    const pull = toCamera.z > 0.01 ? Math.max(0, ((cfg.halo.size / 2) * Math.abs(screenUp.z) - out) / toCamera.z) : 0;
    halo.position.set(x, y + 0.46 * k, wallZ + out).addScaledVector(toCamera, pull);
    halo.renderOrder = -2;   // 벽과 바닥의 빛 번짐보다 뒤에 그립니다
    lightGroup.add(halo);
    disposables.push(haloMaterial);
  }

  // 빛 번짐: 색을 더하는 재질. 벽과 바닥에 겹쳐 그려도 깜빡이지 않게 화면 쪽으로 아주 조금 당깁니다(polygonOffset)
  const floorMaterial = new THREE.MeshBasicMaterial({
    map: glowTexture, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  const wallMaterial = floorMaterial.clone();
  disposables.push(floorMaterial, wallMaterial);

  if (cfg.floorGlow > 0) {
    const floorGlow = new THREE.Mesh(floorHalfGeometry, floorMaterial);
    floorGlow.scale.set(cfg.floorRadius, 1, cfg.floorRadius);
    floorGlow.position.set(x, 0.0055, wallZ);
    floorGlow.renderOrder = -3;   // 공격 예고 같은 다른 바닥 표시보다 먼저 그려서 그 밑에 깔리게 합니다
    lightGroup.add(floorGlow);
  }
  if (cfg.wallGlow > 0) {
    // 벽 밖(바닥 아래, 벽 위)으로 삐져나오지 않게 반지름을 벽 높이 안으로 줄입니다
    const radius = Math.min(cfg.wallRadius, y, CONFIG.env.wall.height - y);
    const wallGlow = new THREE.Mesh(wallDiscGeometry, wallMaterial);
    wallGlow.scale.set(radius, radius, 1);
    wallGlow.position.set(x, y, wallZ);
    wallGlow.renderOrder = -3;
    lightGroup.add(wallGlow);
  }

  sources.push({
    x: x, y: y + 0.5 * k, z: wallZ + out + 0.25,
    color: color,
    flame: flameMaterial, halo: haloMaterial, floor: floorMaterial, wall: wallMaterial,
    // 화로마다 흔들림이 엇갈리게 하는 값. 번호로 정해지므로 같은 방은 언제나 같게 흔들립니다
    phase: [hash01(7, index, 1) * 100, hash01(7, index, 2) * 100, hash01(7, index, 3) * 100],
    power: 1,
  });
}

// 방의 광원을 새로 놓습니다. roomart.js가 방을 만들 때 부릅니다
//   halfW, halfH  걸을 수 있는 범위의 절반 크기 / doorXs 뒤쪽 벽에 난 문의 가로 위치들
export function buildLights(options) {
  for (const material of disposables) material.dispose();
  disposables = [];
  sources = [];
  lightGroup.clear();

  const current = biome();
  setAmbientTint(current.lightColor, CONFIG.env.lighting.ambientTint);
  bodyMaterial.color.set(current.wall).multiplyScalar(0.45);   // 벽보다 어두운 색(벽 앞에서 윤곽이 보이게)

  const kinds = current.lights || [];
  if (kinds.includes("brazier")) {
    const cfg = CONFIG.env.lightTypes.brazier;
    const door = CONFIG.env.door;
    const side = door.width / 2 + door.frameWidth + cfg.doorGap;   // 문 가운데에서 화로까지
    const limit = options.halfW - 0.8;                              // 방의 귀퉁이에 박히지 않게
    let xs = [];
    for (const x of options.doorXs) xs.push(x - side, x + side);
    if (xs.length === 0) xs = [-options.halfW / 2, options.halfW / 2];   // 문이 없는 방(보스 방): 벽의 좌우에 하나씩
    xs = xs.map(function (x) { return Math.max(-limit, Math.min(limit, x)); });
    xs.forEach(function (x, index) { addBrazier(x, -options.halfH, index); });
  }

  for (const light of pointLights) light.intensity = 0;
  applyPower();
}

// 불규칙한 흔들림: 빠르기가 서로 다른 물결 셋을 더합니다(주기가 맞아떨어지지 않아서 되풀이되는 것처럼 보이지 않습니다).
// 돌려주는 값은 1을 중심으로 ±flicker 범위
function flickerAt(source, time) {
  const cfg = CONFIG.env.lightTypes.brazier;
  const t = time * cfg.flickerSpeed;
  const wave =
    0.5 * Math.sin(t * 7.3 + source.phase[0]) +
    0.3 * Math.sin(t * 13.7 + source.phase[1]) +
    0.2 * Math.sin(t * 23.1 + source.phase[2]);
  return 1 + cfg.flicker * wave;
}

// 지금의 밝기 배수(power)를 불꽃과 빛 번짐의 색에 반영합니다
function applyPower() {
  const cfg = CONFIG.env.lightTypes.brazier;
  for (const s of sources) {
    s.flame.color.copy(s.color).multiplyScalar(cfg.flameGlow * s.power);
    if (s.halo) s.halo.color.copy(s.color).multiplyScalar(cfg.halo.glow * s.power);
    s.floor.color.copy(s.color).multiplyScalar(cfg.floorGlow * s.power);
    s.wall.color.copy(s.color).multiplyScalar(cfg.wallGlow * s.power);
  }
}

// 매 프레임 호출: 불빛을 흔들고, 진짜 광원을 focus(플레이어 위치)와 가까운 화로에 붙입니다.
// 연출이므로 게임이 멈춰 있을 때(히트 스톱, 상점 창)에도 계속 흔들립니다
export function updateLights(dt, focus) {
  if (sources.length === 0) return;
  clock += dt;
  for (const s of sources) s.power = flickerAt(s, clock);
  applyPower();

  // 가까운 순서로 줄 세워 앞에서부터 진짜 광원을 붙입니다. 광원이 닿는 거리가 화로 사이의 간격보다 짧아서,
  // 붙는 화로가 바뀌는 순간에도 캐릭터의 밝기가 튀지 않습니다
  const cfg = CONFIG.env.lightTypes.brazier;
  const nearest = sources.slice().sort(function (a, b) {
    return Math.hypot(a.x - focus.x, a.z - focus.z) - Math.hypot(b.x - focus.x, b.z - focus.z);
  });
  for (let i = 0; i < pointLights.length; i++) {
    const light = pointLights[i];
    const s = nearest[i];
    if (!s) {
      light.intensity = 0;
      continue;
    }
    light.position.set(s.x, s.y, s.z);
    light.color.copy(s.color);
    light.intensity = cfg.pointIntensity * s.power;
    light.distance = cfg.pointRange;
  }
}
