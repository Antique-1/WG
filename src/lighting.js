import * as THREE from "three";
import { CONFIG } from "./config.js";
import { igniteValue, igniteClock } from "./ui/ignite.js";
import { hash01 } from "./utils.js";
import { scene, camera, setAmbientTint } from "./scene.js";
import { markGlow } from "./postfx.js";
import { envNew, pillarKit } from "./envlook.js";

// ─────────────────────────────────────────────
// 바이옴 광원: 구간(바이옴)마다 정해진 조명색으로 화면의 색조를 하나로 묶습니다.
// 수치는 CONFIG.env.lighting과 CONFIG.env.lightTypes, 조명색과 광원 목록은 CONFIG.env.biomes에 있습니다
//
// 하는 일
//   환경광 색조   장면 전체를 고르게 비추는 빛에 조명색을 약하게 섞습니다
//   화로          뒤쪽 벽에 문 양옆으로 겁니다. 불꽃은 조명색으로 빛나고 밝기가 불규칙하게 조금 흔들립니다
//   빛 번짐       화로마다 아래 바닥과 둘레 벽에 조명색의 둥근 그라데이션을 깝니다(색을 더하는 방식). 불꽃과 같이 흔들립니다
//   기둥의 불꽃   방 안 기둥의 그릇 모양 윗면에 놓는 불꽃. 방의 주 광원입니다(바닥 타일이 받는 빛은 roomart.js가 방을 만들 때 계산합니다).
//                 심지(흰색에 가까운 가장 밝은 부분) + 몸체(조명색) + 빛무리(색을 더하는 스프라이트). 아주 약하고 느리게 크기만 일렁입니다
//                 새 환경 재질(2026-12-02. G-4단계. envlook.js)에서는 화로 기둥의 그릇 안에서 타오르는 큰 불꽃입니다:
//                 가운데 큰 불길 하나 + 둘레의 작은 불길 여러 개(불길마다 엇갈려 일렁임) + 심지 + 빛무리(buildPillarFire)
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

// ── 기둥의 불꽃 ──
// 불꽃의 도형: 밑면의 반지름 1, 높이 2.2인 뿔(밑면이 높이 0에 오게 올려 둡니다). 기둥마다 크기만 바꿔 씁니다
const pillarFlameGeometry = new THREE.ConeGeometry(1, 2.2, 8).translate(0, 1.1, 0);
// 심지와 몸체는 조명을 받지 않는 재질, 빛무리는 색을 더하는 스프라이트. 모든 기둥이 같이 씁니다(색은 방을 만들 때 맞춥니다)
const pillarBodyMaterial = new THREE.MeshBasicMaterial();
const pillarCoreMaterial = new THREE.MeshBasicMaterial();
const pillarHaloMaterial = new THREE.SpriteMaterial({
  map: glowTexture, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
});
const pillarFlameGroup = new THREE.Group();
scene.add(pillarFlameGroup);
let pillarFlames = [];   // 지금 방의 기둥 불꽃들: { parts: [{ object, size }], phase }

// 두 색을 "화면에 보이는 값" 기준으로 섞습니다(t = 0이면 a, 1이면 b)
function mixSeen(a, b, t) {
  const p = a.clone().convertLinearToSRGB();
  const q = b.clone().convertLinearToSRGB();
  return new THREE.Color().setRGB(p.r + (q.r - p.r) * t, p.g + (q.g - p.g) * t, p.b + (q.b - p.b) * t, THREE.SRGBColorSpace);
}

// 지금 바이옴의 조명색에서 채도만 올린 색. amount: 0 = 조명색 그대로, 1 = 그 색상에서 가장 선명한 색.
// 가장 밝은 색 성분은 그대로 두고 나머지 성분을 낮춰서, 밝기는 지키고 흰 기운만 뺍니다(HSV의 채도 S를 1 쪽으로 옮기는 것).
// 화면에 보이는 색(sRGB) 기준으로 계산합니다
function vividLight(amount) {
  const boost = Math.max(0, Math.min(1, amount));
  const seen = new THREE.Color(biome().lightColor).getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
  const max = Math.max(seen.r, seen.g, seen.b);
  const min = Math.min(seen.r, seen.g, seen.b);
  if (max <= 0 || max === min || boost === 0) return new THREE.Color(biome().lightColor);   // 검정이나 회색은 올릴 채도가 없습니다
  const saturation = (max - min) / max;
  const factor = (saturation + (1 - saturation) * boost) / saturation;
  const push = function (c) { return Math.max(0, max - (max - c) * factor); };
  return new THREE.Color().setRGB(push(seen.r), push(seen.g), push(seen.b), THREE.SRGBColorSpace);
}

// 불꽃의 색(기둥 위의 불꽃, 화로의 불꽃, 바닥등의 빛): CONFIG.env.lighting.flameSaturation만큼 채도를 올린 조명색
export function flameColor() {
  // 바이옴이 flameSaturation을 따로 적어 두면 그 값을 씁니다(로비: 채도를 낮게)
  const own = biome().flameSaturation;
  return vividLight(own !== undefined ? own : CONFIG.env.lighting.flameSaturation);
}

// 외곽 띠의 드러난 무늬(뇌문)의 색: CONFIG.env.lighting.edgeSaturation만큼 채도를 올린 조명색(디렉터, 2026-11-22).
// 밝기는 쓰는 쪽(roomart.js)이 edgeGlow.litBright를 곱해서 정합니다. 여기서는 채도만 올립니다
export function edgeColor() {
  const own = biome().edgeSaturation;   // 바이옴이 따로 적어 둔 값이 있으면 그것(로비)
  return vividLight(own !== undefined ? own : CONFIG.env.lighting.edgeSaturation);
}

// ── 새 기둥의 불꽃(디렉터, 2026-12-02. G-4단계) ──
// 화로 기둥의 그릇 안에서 타오르는 큰 불꽃. 값은 CONFIG.env.pillar.fire, 색과 심지·빛무리의 비율은 예전 불꽃(pillar.flame)의 것을 그대로 씁니다.
//   몸체    가운데 큰 불길 하나 + 둘레의 작은 불길 여러 개(뿔). 그릇 안쪽의 폭을 채웁니다. 불길의 수와 크기는 기둥의 번호로 정해져서 같은 방은 언제나 같습니다
//   심지    가운데 불길의 밑동 앞에 놓는 작고 밝은 뿔(카메라 쪽으로 당겨 놓아야 둘레의 불길에 가리지 않습니다)
//   빛무리  색을 더하는 스프라이트(기둥마다 하나). 세기는 그대로이고 불꽃이 커진 만큼만 커집니다
// 불길이 여럿이라 물체를 따로 만들면 그리기 호출이 기둥마다 8번쯤 늡니다. 그래서 방 안의 모든 기둥의 몸체를 도형 하나에, 심지를 도형 하나에 모으고
// (그리기 호출 둘), 일렁임은 매 프레임 꼭짓점의 자리를 고쳐서 냅니다(꼭짓점 천 개 남짓이라 가볍습니다): 불길마다 밑동을 축으로 높이가 ±flicker만큼 늘고 줄며, 폭은 그 절반만큼 반대로 움직입니다
let fire = null;   // { body, core: { mesh, rest 처음 자리, tongues: [{ start, count, x, y, z, phase }] }, halos: [{ object, size, phase }] }

// 불길(뿔)들을 도형 하나에 모읍니다. list: [{ x, y, z 밑동의 가운데, radius, height, phase }]
function makeFireMesh(list, material) {
  const cone = pillarFlameGeometry.attributes.position;   // 밑면의 반지름 1, 높이 2.2, 밑면이 높이 0
  const coneIndex = pillarFlameGeometry.index;
  const positions = new Float32Array(list.length * cone.count * 3);
  const indices = [];
  const tongues = [];
  list.forEach(function (t, k) {
    const start = k * cone.count;
    for (let i = 0; i < cone.count; i++) {
      positions[(start + i) * 3] = t.x + cone.getX(i) * t.radius;
      positions[(start + i) * 3 + 1] = t.y + cone.getY(i) / 2.2 * t.height;
      positions[(start + i) * 3 + 2] = t.z + cone.getZ(i) * t.radius;
    }
    for (let i = 0; i < coneIndex.count; i++) indices.push(start + coneIndex.getX(i));
    tongues.push({ start: start, count: cone.count, x: t.x, y: t.y, z: t.z, phase: t.phase });
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;   // 꼭짓점이 매 프레임 움직이므로 처음의 경계를 믿지 않습니다(방에 하나뿐인 물체입니다)
  pillarFlameGroup.add(mesh);
  return { mesh: mesh, rest: positions.slice(), tongues: tongues };
}

function buildPillarFire(pillars) {
  const pillar = CONFIG.env.pillar;
  const cfg = pillar.fire;
  const old = pillar.flame;
  const toCamera = camera.getWorldDirection(new THREE.Vector3()).negate();
  const bodies = [];
  const cores = [];
  const halos = [];
  pillars.forEach(function (p, index) {
    const size = p.size || p.r;
    const fill = cfg.fill * size;   // 그릇 안쪽의 반폭
    const phase = hash01(11, index, 1) * Math.PI * 2;
    // 가운데 큰 불길
    const centerRadius = fill * cfg.centerRadius;
    bodies.push({ x: p.x, y: cfg.baseY, z: p.z, radius: centerRadius, height: cfg.height, phase: phase });
    // 둘레의 작은 불길: 고르게 둘러 놓되 자리, 굵기, 높이를 번호로 조금씩 다르게
    for (let i = 0; i < cfg.tongues; i++) {
      const angle = (i + hash01(13, index, i) * 0.6) / cfg.tongues * Math.PI * 2;
      const radius = fill * (cfg.tongueRadius[0] + (cfg.tongueRadius[1] - cfg.tongueRadius[0]) * hash01(17, index, i));
      const height = cfg.height * (cfg.tongueHeight[0] + (cfg.tongueHeight[1] - cfg.tongueHeight[0]) * hash01(19, index, i));
      bodies.push({
        x: p.x + Math.cos(angle) * fill * cfg.ringAt, y: cfg.baseY, z: p.z + Math.sin(angle) * fill * cfg.ringAt,
        radius: radius, height: height, phase: phase + hash01(23, index, i) * Math.PI * 2,
      });
    }
    // 심지: 가운데 불길의 밑동. 둘레의 불길과 그릇의 앞쪽 테두리보다 카메라 쪽에 놓습니다(화면에서의 자리는 거의 그대로입니다)
    const coreAt = new THREE.Vector3(p.x, cfg.baseY + centerRadius * 0.15, p.z).addScaledVector(toCamera, fill * 1.3);
    cores.push({ x: coreAt.x, y: coreAt.y, z: coreAt.z, radius: centerRadius * old.coreSize, height: cfg.height * old.coreSize, phase: phase });
    // 빛무리: 불꽃의 아래쪽 3분의 1 높이에. 기둥에 묻혀 잘리지 않게 카메라 쪽으로 당깁니다
    if (old.haloGlow > 0 && old.haloSize > 0) {
      const halo = new THREE.Sprite(pillarHaloMaterial);
      halo.position.set(p.x, cfg.baseY + cfg.height * 0.3, p.z).addScaledVector(toCamera, size * 1.3);
      halo.renderOrder = -2;
      const haloSize = Math.max(old.haloSize * size * 2, cfg.height * cfg.haloHeight);
      halo.scale.setScalar(haloSize);
      pillarFlameGroup.add(halo);
      halos.push({ object: halo, size: haloSize, phase: phase });
    }
  });
  fire = { body: makeFireMesh(bodies, pillarBodyMaterial), core: makeFireMesh(cores, pillarCoreMaterial), halos: halos };
}

// 느린 물결 둘을 더한 값(-1 ~ 1). 예전 불꽃과 같은 꼴입니다
function fireWave(time, speed, phase) {
  return 0.65 * Math.sin(time * speed + phase) + 0.35 * Math.sin(time * speed * 1.7 + phase * 2.3);
}

function flickerPillarFire(time) {
  const cfg = CONFIG.env.pillar.fire;
  if (!fire || cfg.flicker <= 0) return;
  const speed = Math.PI * 2 / Math.max(0.1, cfg.flickerSeconds);
  for (const part of [fire.body, fire.core]) {
    const positions = part.mesh.geometry.attributes.position.array;
    const rest = part.rest;
    for (const t of part.tongues) {
      const wave = fireWave(time, speed, t.phase);
      const tall = 1 + cfg.flicker * wave;         // 높이
      const wide = 1 - cfg.flicker * 0.5 * wave;   // 폭(길어질 때 조금 가늘어집니다)
      for (let i = t.start * 3; i < (t.start + t.count) * 3; i += 3) {
        positions[i] = t.x + (rest[i] - t.x) * wide;
        positions[i + 1] = t.y + (rest[i + 1] - t.y) * tall;
        positions[i + 2] = t.z + (rest[i + 2] - t.z) * wide;
      }
    }
    part.mesh.geometry.attributes.position.needsUpdate = true;
  }
  for (const halo of fire.halos) halo.object.scale.setScalar(halo.size * (1 + cfg.flicker * 0.5 * fireWave(time, speed, halo.phase)));
}

// 기둥마다 불꽃을 놓습니다. pillars: [{ x, z, r 충돌 판정, size 겉모습의 크기 }]
function buildPillarFlames(pillars) {
  // 새 불꽃의 모은 도형은 방마다 새로 만드므로 치울 때 해제합니다(예전 불꽃의 물체는 모든 기둥이 같이 쓰는 도형이라 그대로 둡니다)
  for (const child of pillarFlameGroup.children) if (child.isMesh && child.geometry !== pillarFlameGeometry) child.geometry.dispose();
  pillarFlameGroup.clear();
  pillarFlames = [];
  fire = null;
  if (!pillars || pillars.length === 0) return;
  const pillar = CONFIG.env.pillar;
  const cfg = pillar.flame;
  const light = new THREE.Color(biome().lightColor);
  const flame = flameColor();   // 몸체와 빛무리는 채도를 올린 색으로
  pillarBodyMaterial.color.copy(flame);
  // 심지의 색: 바이옴이 정해 두었으면(flameCore) 그 색, 아니면 조명색을 흰색 쪽으로 섞은 색
  if (biome().flameCore !== undefined) pillarCoreMaterial.color.set(biome().flameCore);
  else pillarCoreMaterial.color.copy(mixSeen(light, new THREE.Color(1, 1, 1), cfg.coreWhite));
  pillarHaloMaterial.color.copy(flame).multiplyScalar(cfg.haloGlow);

  // 새 환경 재질이고 기둥 모델이 다 불러졌으면(기둥이 화로 기둥으로 서 있으면) 그릇 안의 큰 불꽃으로
  if (envNew() && pillarKit()) {
    buildPillarFire(pillars);
    return;
  }

  // 카메라 쪽 방향. 심지와 빛무리를 이쪽으로 조금 당겨 놓습니다(직교 카메라에서는 당겨도 화면에서의 자리가 그대로입니다)
  //   심지: 몸체 속에 넣으면 몸체에 가려 안 보이므로 몸체 앞에 둡니다
  //   빛무리: 화면을 마주 보는 판이라 그대로 두면 아래쪽이 기둥 속에 묻혀 잘립니다
  const toCamera = camera.getWorldDirection(new THREE.Vector3()).negate();
  pillars.forEach(function (p0, index) {
    const p = { x: p0.x, z: p0.z, r: p0.size || p0.r };   // 불꽃은 기둥의 겉모습 크기를 따릅니다(충돌 판정 r은 그보다 클 수 있습니다: env.pillar.hitScale)
    const radius = cfg.size * p.r;                   // 몸체의 반지름
    const baseY = pillar.height - pillar.bowlDepth;  // 그릇의 바닥
    const parts = [];

    const body = new THREE.Mesh(pillarFlameGeometry, pillarBodyMaterial);
    body.position.set(p.x, baseY, p.z);
    parts.push({ object: body, size: radius });

    const core = new THREE.Mesh(pillarFlameGeometry, pillarCoreMaterial);
    core.position.set(p.x, baseY + radius * 0.15, p.z).addScaledVector(toCamera, radius * 1.1);
    parts.push({ object: core, size: radius * cfg.coreSize });

    if (cfg.haloGlow > 0 && cfg.haloSize > 0) {
      const halo = new THREE.Sprite(pillarHaloMaterial);
      halo.position.set(p.x, baseY + radius * 0.9, p.z).addScaledVector(toCamera, p.r * 1.3);
      halo.renderOrder = -2;
      parts.push({ object: halo, size: cfg.haloSize * p.r * 2 });
    }
    for (const part of parts) {
      part.object.scale.setScalar(part.size);
      pillarFlameGroup.add(part.object);
    }
    // 기둥마다 일렁임이 엇갈리게 하는 값. 번호로 정해지므로 같은 방은 언제나 같게 일렁입니다
    pillarFlames.push({ parts: parts, phase: hash01(11, index, 1) * Math.PI * 2 });
  });
}

// 기둥 불꽃의 일렁임: 크기만 아주 조금, 느리게 변합니다(느린 물결 둘을 더해 되풀이되는 티가 덜 나게)
function flickerPillarFlames(time) {
  flickerPillarFire(time);
  const cfg = CONFIG.env.pillar.flame;
  if (cfg.flicker <= 0 || pillarFlames.length === 0) return;
  const speed = Math.PI * 2 / Math.max(0.1, cfg.flickerSeconds);
  for (const flame of pillarFlames) {
    const wave = 0.65 * Math.sin(time * speed + flame.phase) + 0.35 * Math.sin(time * speed * 1.7 + flame.phase * 2.3);
    const k = 1 + cfg.flicker * wave;
    for (const part of flame.parts) part.object.scale.setScalar(part.size * k);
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

// 화로의 켜짐과 색(디렉터, 2026-11-22): 탑의 방에서는 문 옆의 화로가 꺼져 있다가, 방을 끝내 문이 열리면 그 문 뒤 방의 종류 색으로 켜집니다.
//   lit     화로가 켜져 있는지(방의 화로 전부가 같이 켜지고 꺼집니다)
//   colors  화로마다의 색(0xrrggbb. 순서는 brazierSpots). null이면 바이옴의 조명색(문이 없는 보스 방)
// 방을 만드는 쪽(room.js, lobby.js)이 setBraziers로 정하고, 화로를 만들 때(buildLights) 이 값을 읽습니다.
// 켜짐이 바뀌면 room.js가 방의 겉모습을 다시 그립니다(화로는 바닥 타일을 비추는 광원이기도 해서 바닥의 빛도 같이 달라집니다)
const brazierPlan = { lit: true, colors: null };
let lastBuild = null;   // 마지막으로 광원을 놓을 때 받은 값(화로만 다시 놓을 때 씁니다. igniteBraziers)
export function setBraziers(lit, colors) {
  brazierPlan.lit = lit;
  if (colors !== undefined) brazierPlan.colors = colors;
}
export function braziersLit() {
  return brazierPlan.lit;
}

// 화로를 점등합니다(디렉터, 2026-11-23. 점등 문법: ui/ignite.js): 꺼져 있던 화로들을 colors의 색으로 켜되, 깜빡이며 켜지게 합니다.
// delays: 화로마다 시작을 늦추는 시간(초. 순서는 brazierSpots). 문이 둘이면 문마다 엇갈립니다.
// 화로의 물체(불꽃, 빛 번짐)만 새 색으로 다시 놓고 밝기에 곡선을 곱합니다. 바닥 타일의 빛은 건드리지 않습니다(무거운 계산이라 부르는 쪽이 다 켜진 뒤에 한 번 다시 그립니다)
export function igniteBraziers(colors, delays) {
  setBraziers(true, colors);
  if (lastBuild) buildLights(lastBuild);
  sources.forEach(function (s, index) {
    s.igniteStart = igniteClock() + ((delays && delays[index]) || 0);
    s.power = 0;
  });
  applyPower();
}

// 화로 하나를 뒤쪽 벽에 겁니다. x 가로 위치, wallZ 벽의 앞면
function addBrazier(x, wallZ, index) {
  const cfg = CONFIG.env.lightTypes.brazier;
  // 색: 정해 준 색(문 뒤 방의 종류 색)이 있으면 그 색, 없으면 바이옴의 조명색
  const custom = brazierPlan.colors && brazierPlan.colors[index] !== undefined ? brazierPlan.colors[index] : null;
  const color = new THREE.Color(custom !== null ? custom : biome().lightColor);
  const lit = brazierPlan.lit;
  const glowing = [];   // 켜져 있을 때만 보이는 것들(불꽃, 심지, 빛 번짐)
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
  glowing.push(flame);
  disposables.push(flameMaterial);

  // 심지: 불꽃 속의 가장 밝은 점(기둥 위의 불꽃과 같은 구성: 몸체 + 심지). 한 가지 색의 도형만으로는 빛으로 읽히지 않아서 넣었습니다.
  // 색은 바이옴의 flameCore(없으면 조명색을 흰색 쪽으로 섞은 색). 몸체 속에 넣으면 가려서 안 보이므로 카메라 쪽으로 조금 당겨 놓습니다
  let coreMaterial = null;
  let coreColor = null;
  if (cfg.coreSize > 0) {
    coreColor = custom === null && biome().flameCore !== undefined
      ? new THREE.Color(biome().flameCore)
      : mixSeen(color, new THREE.Color(1, 1, 1), CONFIG.env.pillar.flame.coreWhite);   // 정해 준 색이면 그 색을 흰색 쪽으로 섞은 심지
    coreMaterial = new THREE.MeshBasicMaterial({ color: coreColor });
    const core = new THREE.Mesh(flameGeometry, coreMaterial);
    const toCamera = camera.getWorldDirection(new THREE.Vector3()).negate();
    core.scale.setScalar(k * cfg.coreSize);
    // 불꽃의 아랫부분(그릇 바로 위)에 밑동을 맞춥니다. 불꽃의 높이는 0.7, 가운데가 y + 0.46
    core.position.set(x, y + (0.46 - 0.35 + 0.35 * cfg.coreSize + 0.04) * k, wallZ + out).addScaledVector(toCamera, 0.3 * k);
    markGlow(core);
    lightGroup.add(core);
    glowing.push(core);
    disposables.push(coreMaterial);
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
    glowing.push(floorGlow);
  }
  if (cfg.wallGlow > 0) {
    // 벽 밖(바닥 아래, 벽 위)으로 삐져나오지 않게 반지름을 벽 높이 안으로 줄입니다
    const radius = Math.min(cfg.wallRadius, y, CONFIG.env.wall.height - y);
    const wallGlow = new THREE.Mesh(wallDiscGeometry, wallMaterial);
    wallGlow.scale.set(radius, radius, 1);
    wallGlow.position.set(x, y, wallZ);
    wallGlow.renderOrder = -3;
    lightGroup.add(wallGlow);
    glowing.push(wallGlow);
  }
  // 꺼져 있는 화로는 그릇과 받침만 보입니다
  for (const mesh of glowing) mesh.visible = lit;

  sources.push({
    x: x, y: y + 0.5 * k, z: wallZ + out + 0.25,
    color: color,
    lit: lit,
    // 불꽃만 채도를 올린 색으로 칠합니다(빛 번짐과 포인트 라이트는 조명색 그대로). 정해 준 색(방 종류 색)은 그 색 그대로 칠합니다
    flameColor: custom !== null ? color.clone() : flameColor(),
    flame: flameMaterial, floor: floorMaterial, wall: wallMaterial,
    core: coreMaterial, coreColor: coreColor,   // 심지(없으면 null). 불꽃과 같이 흔들립니다
    // 화로마다 흔들림이 엇갈리게 하는 값. 번호로 정해지므로 같은 방은 언제나 같게 흔들립니다
    phase: [hash01(7, index, 1) * 100, hash01(7, index, 2) * 100, hash01(7, index, 3) * 100],
    power: 1,
  });
}

// 화로가 걸리는 가로 자리들: 문마다 양옆에 하나씩, 문이 없는 방(보스 방)은 벽의 좌우에 하나씩. 이 바이옴이 화로를 쓰지 않으면 빈 목록.
// 바닥 타일의 조명 계산(roomart.js)도 같은 자리를 써야 해서 따로 떼어 둡니다
//   doorSize  문의 크기를 따로 줄 때(로비의 보스 문). 적지 않으면 env.door
export function brazierSpots(halfW, doorXs, doorSize) {
  if (!(biome().lights || []).includes("brazier")) return [];
  const cfg = CONFIG.env.lightTypes.brazier;
  const door = doorSize || CONFIG.env.door;
  const side = door.width / 2 + door.frameWidth + cfg.doorGap;   // 문 가운데에서 화로까지
  const limit = halfW - 0.8;                                      // 방의 귀퉁이에 박히지 않게
  let xs = [];
  for (const x of doorXs) xs.push(x - side, x + side);
  if (xs.length === 0) xs = [-halfW / 2, halfW / 2];
  return xs.map(function (x) { return Math.max(-limit, Math.min(limit, x)); });
}

// 방의 광원을 전부 치웁니다(로비처럼 바이옴의 광원이 없는 공간으로 갈 때. room.js의 clearRoom이 부릅니다).
// 환경광의 색조도 바이옴 조명색을 섞기 전의 기본 색으로 되돌립니다
export function clearLights() {
  for (const material of disposables) material.dispose();
  disposables = [];
  sources = [];
  lightGroup.clear();
  for (const light of pointLights) light.intensity = 0;
  buildPillarFlames([]);
  lastBuild = null;
  setAmbientTint(0xffffff, 0);
  setBraziers(true, null);   // 화로의 켜짐과 색도 처음 상태로(다음 방을 만드는 쪽이 다시 정합니다)
}

// 방의 광원을 새로 놓습니다. roomart.js가 방을 만들 때 부릅니다
//   halfW, halfH  걸을 수 있는 범위의 절반 크기 / doorXs 뒤쪽 벽에 난 문의 가로 위치들 / pillars 방 안의 기둥들 [{ x, z, r }]
export function buildLights(options) {
  lastBuild = options;
  for (const material of disposables) material.dispose();
  disposables = [];
  sources = [];
  lightGroup.clear();

  const current = biome();
  setAmbientTint(current.lightColor, CONFIG.env.lighting.ambientTint);
  bodyMaterial.color.set(current.wall).multiplyScalar(0.45);   // 벽보다 어두운 색(벽 앞에서 윤곽이 보이게)

  brazierSpots(options.halfW, options.doorXs, options.door).forEach(function (x, index) { addBrazier(x, -options.halfH, index); });

  for (const light of pointLights) light.intensity = 0;
  applyPower();

  buildPillarFlames(options.pillars);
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
    s.flame.color.copy(s.flameColor).multiplyScalar(cfg.flameGlow * s.power);
    if (s.core) s.core.color.copy(s.coreColor).multiplyScalar(s.power);
    s.floor.color.copy(s.color).multiplyScalar(cfg.floorGlow * s.power);
    s.wall.color.copy(s.color).multiplyScalar(cfg.wallGlow * s.power);
  }
}

// 매 프레임 호출: 불빛을 흔들고, 진짜 광원을 focus(플레이어 위치)와 가까운 화로에 붙입니다.
// 연출이므로 게임이 멈춰 있을 때(히트 스톱, 상점 창)에도 계속 흔들립니다
export function updateLights(dt, focus) {
  clock += dt;
  flickerPillarFlames(clock);
  if (sources.length === 0) return;
  for (const s of sources) {
    s.power = flickerAt(s, clock);
    // 점등 중인 화로: 밝기에 점등 곡선을 곱합니다(불꽃, 빛 번짐, 진짜 광원이 같이 깜빡입니다)
    if (s.igniteStart !== undefined) {
      const age = igniteClock() - s.igniteStart;
      if (age >= CONFIG.ui.ignite.duration) s.igniteStart = undefined;
      else s.power *= igniteValue(age);
    }
  }
  applyPower();

  // 가까운 순서로 줄 세워 앞에서부터 진짜 광원을 붙입니다. 광원이 닿는 거리가 화로 사이의 간격보다 짧아서,
  // 붙는 화로가 바뀌는 순간에도 캐릭터의 밝기가 튀지 않습니다
  const cfg = CONFIG.env.lightTypes.brazier;
  const nearest = sources.filter(function (s) { return s.lit; }).sort(function (a, b) {   // 꺼진 화로에는 진짜 광원을 붙이지 않습니다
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
