import * as THREE from "three";
import { CONFIG } from "./config.js";
import { hash01, makeRng, rand, randInt } from "./utils.js";
import { scene, setAmbientTint } from "./scene.js";
import { markGlow } from "./postfx.js";

// ─────────────────────────────────────────────
// 바이옴 광원: 구간(바이옴)마다 정해진 조명색으로 화면의 색조를 하나로 묶습니다.
// 수치는 CONFIG.env.lighting과 CONFIG.env.lightTypes, 조명색과 광원 목록은 CONFIG.env.biomes에 있습니다
//
// 하는 일
//   환경광 색조   장면 전체를 고르게 비추는 빛에 조명색을 약하게 섞습니다
//   화로          뒤쪽 벽에 문 양옆으로 겁니다. 불꽃은 조명색으로 빛나고 밝기가 불규칙하게 조금 흔들립니다
//   빛 번짐       화로마다 아래 바닥과 둘레 벽에 조명색의 둥근 그라데이션을 깝니다(색을 더하는 방식). 불꽃과 같이 흔들립니다
//   빛 고임       바닥 타일 위에 빛이 고인 듯한 얼룩 몇 개(디렉터가 그린 흑백 그림에 조명색을 입혀 색을 더하는 방식으로 얹음).
//                 자리는 방 시드로 정해져서 같은 방에서는 움직이지 않습니다. 가장자리 쪽에 치우치고 가운데 문양과 문 앞은 피합니다
//   포인트 라이트  실제로 주변 물체를 비추는 광원. 계산이 비싸서 최대 개수(CONFIG.env.lighting.maxPointLights)만 씁니다.
//                 플레이어와 가까운 화로에 붙이고, 나머지 화로의 빛은 빛 번짐으로만 나타냅니다
//
// 왜 빛 번짐을 그려 넣는가: 이 게임의 바닥과 벽은 조명을 받지 않는 재질이라 포인트 라이트를 놓아도 밝아지지 않습니다.
// 그래서 "빛이 닿은 것처럼 보이는 그림"을 바닥과 벽 위에 얹습니다. 포인트 라이트는 캐릭터와 몹에 조명색을 묻히는 데 씁니다
//
// 규칙(docs/ART_DIRECTION.md): 광원과 빛 번짐은 벽 쪽에만 둡니다. 밝기는 강조색(금, 보라, 흰색)보다 낮게 둡니다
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
const glowTexture = makeGlowTexture();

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

// ── 빛 고임 ──
// 그림 파일은 켜질 때 미리 불러 둡니다. 다 불러지기 전에는 아무것도 그려지지 않고(검정 = 빛 없음), 불러지면 그때부터 보입니다
const poolLoader = new THREE.TextureLoader();
// 그림마다 재질을 두 개 만듭니다. 얼룩 하나를 두 방식으로 겹쳐 그려서 CONFIG의 keepDetail 비율로 섞습니다
//   add  순수하게 색을 더함: 결과 = 바닥 + 빛
//   lit  바닥 밝기에 비례해서 더함: 결과 = 바닥 + 바닥 × 빛. 바닥이 어두운 곳(금, 홈, 타일 사이의 선)은 빛을 덜 받아 무늬가 남습니다
const poolMaterials = CONFIG.env.lightPools.textures.map(function (file) {
  const url = import.meta.env.BASE_URL + "textures/" + file;
  const texture = poolLoader.load(url, undefined, undefined, function () {
    console.warn("빛 고임 그림을 불러오지 못했습니다(이 그림을 쓰는 얼룩은 보이지 않습니다): " + url);
  });
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const common = { map: texture, transparent: true, depthWrite: false, side: THREE.DoubleSide };
  return {
    add: new THREE.MeshBasicMaterial(Object.assign({ blending: THREE.AdditiveBlending }, common)),
    lit: new THREE.MeshBasicMaterial(Object.assign({
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor,
    }, common)),
  };
});
const poolGroup = new THREE.Group();
scene.add(poolGroup);
const poolAddColor = new THREE.Color();   // 지금 방의 빛 고임 색(오르내림을 넣기 전). 두 방식에 하나씩
const poolLitColor = new THREE.Color();

// 볼록한 다각형 points([[x, z], ...])를 가로 ±halfW, 세로 ±halfH인 네모 안쪽만 남기고 잘라 냅니다.
// (벽을 넘어가는 얼룩이 방 밖 허공에 그려지지 않게 하는 데 씁니다)
function clipToRoom(points, halfW, halfH) {
  const edges = [
    { axis: 0, limit: -halfW, keepAbove: true }, { axis: 0, limit: halfW, keepAbove: false },
    { axis: 1, limit: -halfH, keepAbove: true }, { axis: 1, limit: halfH, keepAbove: false },
  ];
  let poly = points;
  for (const edge of edges) {
    const inside = function (p) { return edge.keepAbove ? p[edge.axis] >= edge.limit : p[edge.axis] <= edge.limit; };
    const next = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      if (inside(p)) next.push(p);
      if (inside(p) !== inside(q)) {
        const k = (edge.limit - p[edge.axis]) / (q[edge.axis] - p[edge.axis]);
        next.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]);
      }
    }
    poly = next;
    if (poly.length < 3) return [];
  }
  return poly;
}

// 원(가운데 cx, cz, 반지름 r)이 네모(x0 ~ x1, z0 ~ z1)에 걸치는지
function circleTouchesRect(cx, cz, r, x0, x1, z0, z1) {
  const nx = Math.max(x0, Math.min(x1, cx));
  const nz = Math.max(z0, Math.min(z1, cz));
  return Math.hypot(cx - nx, cz - nz) < r;
}

// 빛 고임의 밝기를 맞춥니다. factor는 밝기 배수(오르내림)
function applyPoolLook(factor) {
  for (const pair of poolMaterials) {
    pair.add.color.copy(poolAddColor).multiplyScalar(factor);
    pair.lit.color.copy(poolLitColor).multiplyScalar(factor);
  }
}

// 방의 빛 고임을 새로 놓습니다. 자리, 크기, 방향, 그림은 전부 방 시드에서 나옵니다
function buildPools(options) {
  for (const child of poolGroup.children) child.geometry.dispose();   // (두 판이 같은 도형을 쓰지만 두 번 해제해도 문제없습니다)
  poolGroup.clear();
  const cfg = CONFIG.env.lightPools;
  if (cfg.countMax <= 0 || cfg.intensity <= 0 || poolMaterials.length === 0) return;
  const halfW = options.halfW;
  const halfH = options.halfH;
  const tile = CONFIG.env.tileSize;
  // 방의 다른 것(크기, 기둥, 타일)이 쓰는 난수와 섞이지 않게 시드를 비틀어 따로 씁니다
  const rng = makeRng(((options.seed || 0) ^ 0x51ed270b) >>> 0);

  // 색: 두 방식을 keepDetail 비율로 나눠 가집니다
  const keep = Math.max(0, Math.min(1, cfg.keepDetail));
  const light = new THREE.Color(biome().lightColor);
  const floor = new THREE.Color(biome().floor);
  poolAddColor.copy(light).multiplyScalar(cfg.intensity * (1 - keep));
  // 바닥에 비례하는 쪽은 바닥색이 어두울수록 같은 빛이 약하게 보이므로,
  // 기본 바닥 위에서 "조명색 × intensity"만큼 더해지도록 바닥 밝기(조명색으로 본 밝기)로 나눠 맞춥니다
  const lightSum = light.r + light.g + light.b;
  const floorSeen = lightSum > 0 ? (floor.r * light.r + floor.g * light.g + floor.b * light.b) / lightSum : 1;
  poolLitColor.copy(light).multiplyScalar(cfg.intensity * keep / Math.max(0.001, floorSeen));
  applyPoolLook(1);

  // 피할 곳: 방 가운데의 문양(원), 문 앞(문 너비 × doorClear)
  const emblem = CONFIG.env.emblem;
  const emblemRadius = emblem.opacity > 0 ? (options.kind === "boss" ? emblem.bossSize : emblem.size) / 2 : 0;
  const door = CONFIG.env.door;
  const doorHalf = door.width / 2 + door.frameWidth;

  const count = randInt(cfg.countMin, cfg.countMax, rng);
  const placed = [];   // { x, z, r }  r은 눈에 보이는 얼룩의 반지름
  for (let n = 0; n < count; n++) {
    const size = rand(cfg.sizeMin, cfg.sizeMax, rng) * tile;   // 그림 한 장의 한 변(칸)
    const r = size * 0.4;                                      // 그림의 가장자리 20%는 검정이라 얼룩은 그 안쪽입니다
    const turn = rand(0, Math.PI * 2, rng);
    const pair = poolMaterials[Math.min(poolMaterials.length - 1, Math.floor(rng() * poolMaterials.length))];
    // 자리 고르기: 후보를 뽑아 보고 조건에 안 맞으면 다시 뽑습니다. 끝내 못 찾으면 이 얼룩은 놓지 않습니다
    let spot = null;
    for (let attempt = 0; attempt < 80 && !spot; attempt++) {
      const x = rand(-halfW + cfg.wallGap, halfW - cfg.wallGap, rng);
      const z = rand(-halfH + cfg.wallGap, halfH - cfg.wallGap, rng);
      // 가장자리 쪽일수록 잘 뽑히게: 가운데 0 ~ 벽 1인 값의 거듭제곱을 뽑힐 확률로 씁니다
      const edge = Math.max(Math.abs(x) / halfW, Math.abs(z) / halfH);
      if (rng() > Math.pow(edge, cfg.edgeBias)) continue;
      if (Math.hypot(x, z) < emblemRadius + r) continue;
      let blocked = false;
      for (const doorX of options.doorXs) {
        if (circleTouchesRect(x, z, r, doorX - doorHalf, doorX + doorHalf, -halfH, -halfH + cfg.doorClear)) blocked = true;
      }
      for (const other of placed) {
        if (Math.hypot(x - other.x, z - other.z) < (r + other.r) * cfg.spacing) blocked = true;
      }
      if (!blocked) spot = { x: x, z: z, r: r };
    }
    if (!spot) continue;
    placed.push(spot);

    // 돌려 놓은 네모를 방 안쪽만 남기고 잘라서 도형으로 만듭니다. 그림의 자리(uv)는 자르기 전의 네모를 기준으로 계산합니다
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    const corners = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(function (c) {
      return [spot.x + (c[0] * cos - c[1] * sin) * size, spot.z + (c[0] * sin + c[1] * cos) * size];
    });
    const poly = clipToRoom(corners, halfW, halfH);
    if (poly.length < 3) continue;
    const positions = [];
    const uvs = [];
    for (const p of poly) {
      const dx = (p[0] - spot.x) / size;
      const dz = (p[1] - spot.z) / size;
      positions.push(p[0], 0, p[1]);
      uvs.push(0.5 + dx * cos + dz * sin, 0.5 - dx * sin + dz * cos);
    }
    const indices = [];
    for (let i = 1; i < poly.length - 1; i++) indices.push(0, i, i + 1);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    // 높이: 바닥 타일(0)보다 조금 위. 외곽 띠의 바탕(0.002)보다 위, 접지 그림자(0.004)와 띠의 빛(0.0045 ~)보다 아래.
    // 그리는 순서: 바닥에 겹치는 다른 것들(-3 이상)보다 먼저 그려서, 접지 그림자·외곽 띠·문양·그림자가 전부 이 빛 위에 얹힙니다.
    // 바닥에 비례하는 판(-5)을 먼저 그려야 합니다. 순수하게 더하는 판(-4)이 먼저면 이미 밝아진 바닥에 비례해서 빛이 두 번 불어납니다
    for (const layer of [[pair.lit, keep > 0, -5], [pair.add, keep < 1, -4]]) {
      if (!layer[1]) continue;
      const mesh = new THREE.Mesh(geometry, layer[0]);
      mesh.position.y = 0.003;
      mesh.renderOrder = layer[2];
      poolGroup.add(mesh);
    }
  }
}

// 진짜 광원. 개수가 바뀌면 조명을 받는 재질을 전부 다시 준비해야 해서(화면이 잠깐 멈춥니다),
// 처음에 최대 개수만큼 만들어 장면에 넣어 두고 방이 바뀌어도 위치와 세기만 바꿉니다
const pointLights = [];
for (let i = 0; i < CONFIG.env.lighting.maxPointLights; i++) {
  const light = new THREE.PointLight(0xffffff, 0, 1);
  scene.add(light);
  pointLights.push(light);
}

// 지금 방의 광원들: { x, y, z 광원의 위치, flame 불꽃 재질, glow 빛 번짐 재질, phase 흔들림의 엇갈림, power 지금 밝기 배수 }
let sources = [];
let disposables = [];   // 이 방에서만 쓰는 재질. 다음 방을 만들 때 해제합니다
let clock = 0;

function biome() {
  return CONFIG.env.biomes[CONFIG.env.biome];
}

// 화로 하나를 뒤쪽 벽에 겁니다. x 가로 위치, wallZ 벽의 앞면
function addBrazier(x, wallZ, index) {
  const cfg = CONFIG.env.lightTypes.brazier;
  const color = new THREE.Color(biome().lightColor);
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

  // 불꽃: 조명색으로 빛납니다. 블룸이 걸리는 물체로 지정합니다
  const flameMaterial = new THREE.MeshBasicMaterial();
  const flame = new THREE.Mesh(flameGeometry, flameMaterial);
  flame.scale.setScalar(k);
  flame.position.set(x, y + 0.46 * k, wallZ + out);
  markGlow(flame);
  lightGroup.add(flame);
  disposables.push(flameMaterial);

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
    flame: flameMaterial, floor: floorMaterial, wall: wallMaterial,
    // 화로마다 흔들림이 엇갈리게 하는 값. 번호로 정해지므로 같은 방은 언제나 같게 흔들립니다
    phase: [hash01(7, index, 1) * 100, hash01(7, index, 2) * 100, hash01(7, index, 3) * 100],
    power: 1,
  });
}

// 방의 광원을 새로 놓습니다. roomart.js가 방을 만들 때 부릅니다
//   halfW, halfH  걸을 수 있는 범위의 절반 크기 / doorXs 뒤쪽 벽에 난 문의 가로 위치들
//   seed 방 시드(빛 고임의 자리를 정합니다) / kind 방 종류(가운데 문양의 크기를 알아내는 데 씁니다)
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

  buildPools(options);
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
    s.floor.color.copy(s.color).multiplyScalar(cfg.floorGlow * s.power);
    s.wall.color.copy(s.color).multiplyScalar(cfg.wallGlow * s.power);
  }
}

// 매 프레임 호출: 불빛을 흔들고, 진짜 광원을 focus(플레이어 위치)와 가까운 화로에 붙입니다.
// 연출이므로 게임이 멈춰 있을 때(히트 스톱, 상점 창)에도 계속 흔들립니다
export function updateLights(dt, focus) {
  clock += dt;
  // 빛 고임의 느린 밝기 오르내림(CONFIG의 pulse가 0이면 하지 않습니다)
  const pools = CONFIG.env.lightPools;
  if (pools.pulse > 0 && poolGroup.children.length > 0) {
    applyPoolLook(1 + pools.pulse * Math.sin(clock * Math.PI * 2 / Math.max(0.1, pools.pulseSeconds)));
  }
  if (sources.length === 0) return;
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
