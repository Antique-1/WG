import * as THREE from "three";
import { CONFIG } from "./config.js";
import { hash01, pickWeighted } from "./utils.js";
import { scene } from "./scene.js";
import { markGlow } from "./postfx.js";
import { buildLights, envLightColor } from "./lighting.js";
import { getModel, releaseModel } from "./models.js";
import { tileTexture, emblemTexture } from "./tempart.js";
import { edgeBandTextures } from "./patterns.js";

// ─────────────────────────────────────────────
// 방 환경 아트: 방의 겉모습을 그립니다. 충돌과 문은 room.js가 맡고, 이 파일은 보이는 것만 맡습니다.
// 수치와 색은 전부 CONFIG.env에 있습니다. 색은 바이옴의 바탕색 계열(void, floor, wall, trim)만 씁니다.
// 강조색(CONFIG.colors)은 의미가 고정된 색이라 배경에는 쓰지 않습니다(docs/ART_DIRECTION.md)
//
// 그리는 것
//   벽 밑 바닥   벽이 선 자리까지 깔리는 어두운 판. 문짝 앞의 좁은 틈으로만 보입니다
//   바닥 타일    칸마다 타일 하나. 시드로 정해진 종류와 방향
//   접지 그림자  벽과 바닥이 만나는 선을 따라 끊기지 않고 도는 가는 어두운 띠. 벽이 바닥에 붙어 서 있는 것처럼 보이게 합니다
//   가운데 조명  방 가운데(전투 공간)의 바닥을 가장자리보다 조금 밝게 하는 둥근 그라데이션
//   외곽 타일의 빛  방 가장자리의 타일 줄을 따라 도는 굵은 장식 띠(두 줄의 선 + 되풀이 무늬 + 귀퉁이 사각 장식이 빛남)
//                 + 띠 둘레 바닥과 벽 아랫부분에 살짝 번지는 빛.
//                 디렉터가 "유지하는 요소"로 정한 것입니다. 벽이나 다른 작업을 하다가 빼지 않습니다
//   가운데 문양  방 종류별 그림을 바이옴의 trim 색으로
//   그림자 받이  바닥은 조명을 받지 않는 재질이라, 그림자만 그리는 투명한 판을 한 장 덮음
//   벽           뒤쪽·좌우는 높게, 앞쪽(카메라 쪽)은 낮은 턱. 안쪽 면은 일직선. 뒤쪽 벽의 문 자리는 뚫고 문틀을 세움
//   방 안 기둥   바이옴의 wall 색 + 밑동의 빛나는 고리(색은 CONFIG.colors.decorGlow)
//
// 벽은 보이는 모습일 뿐입니다. 충돌은 room.js의 collide가 걸을 수 있는 범위의 가장자리에서 막습니다.
// 직교 카메라는 방을 정면 위에서 내려다보므로, 똑바로 선 좌우 벽의 안쪽 면은 화면에 나오지 않습니다(옆에서 보는 면이라 폭이 0).
// 그래서 좌우 벽의 안쪽 면을 위로 갈수록 바깥으로 기울여(CONFIG.env.wall.sideLean) 벽면이 띠로 보이게 합니다.
// 옛 탑다운 2D 게임들이 좌우 벽을 펼쳐 그리던 것과 같은 눈속임입니다
//
// 타일 한 종류는 "부품 목록(킷)"으로 다룹니다. 부품 하나 = 도형 + 재질 + 타일 안에서의 위치.
// 모델이 등록돼 있으면 모델에서 부품을 뽑고, 없으면 임시 도형으로 부품을 만듭니다. 놓는 코드는 둘을 구분하지 않습니다.
// 같은 타일 수백 장은 "인스턴싱"으로 한 번에 그립니다(부품 하나당 그리기 명령 1번)
//
// 메모리: 킷의 도형·재질·그림은 방이 바뀌어도 계속 씁니다. 방마다 새로 만드는 것(인스턴스 묶음, 벽, 그림자 띠)만
// clearRoomArt에서 해제합니다. room.js의 disposeObject가 건드리지 않도록 이 파일만의 그룹(artGroup)에 담습니다
// ─────────────────────────────────────────────

const artGroup = new THREE.Group();
scene.add(artGroup);
let roomGeometries = [];   // 이 방에서만 쓰는 도형. 다음 방을 만들 때 해제합니다

// 바닥에 겹쳐 놓는 것들의 높이. 같은 높이에 두면 겹친 면이 깜빡이므로 조금씩 띄웁니다.
// (적의 공격 예고는 0.06, 황금 상자의 고리는 0.04에 있어서 전부 그 아래에 둡니다)
const Y_BASE = -0.01;        // 벽 밑 바닥은 바닥 타일보다 살짝 아래
const Y_CONTACT = 0.004;     // 접지 그림자
const Y_EDGE_BASE = 0.002;   // 외곽 장식 띠의 바탕(접지 그림자와 빛 번짐이 그 위에 얹힙니다)
const Y_CENTER_LIGHT = 0.003; // 가운데 조명
const Y_EDGE_SPILL = 0.0045; // 외곽 타일의 빛이 바닥에 번진 것
const Y_EDGE_HALO = 0.0058;  // 외곽 장식 띠의 빛무리(무늬 바로 밑)
const Y_EDGE_LINE = 0.006;   // 외곽 장식 띠의 빛나는 무늬와 선
const Y_PILLAR_RING = 0.008;
const Y_EMBLEM = 0.012;
const Y_SHADOW = 0.02;

// 위를 보고 누운 1×1 판. 타일, 문양, 그림자 받이가 크기만 바꿔 같이 씁니다
const unitPlane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

function palette() {
  return CONFIG.env.biomes[CONFIG.env.biome];
}

// 장식이 내는 빛의 색: CONFIG.colors.decorGlow(지금 바이옴의 조명색을 가리킵니다). 방 안 기둥의 고리가 씁니다.
// 외곽 장식 띠는 2026-11-18부터 채도와 명도를 낮춘 색(lighting.js의 envLightColor)을 씁니다
function decorGlow() {
  return new THREE.Color(CONFIG.colors.decorGlow);
}

// 화면에 보이는 밝기 v(0 ~ 1)를 계산용 밝기로 바꿉니다(색끼리 곱할 때는 계산용 값을 써야 합니다)
function toLinear(v) {
  return new THREE.Color().setRGB(v, v, v, THREE.SRGBColorSpace).r;
}

// 색 hex를 factor배 밝게(1보다 작으면 어둡게) 한 색. "화면에 보이는 밝기" 기준으로 곱하므로 0.75면 눈에 25% 어두워 보입니다
function shade(hex, factor) {
  const c = new THREE.Color(hex).convertLinearToSRGB();
  return new THREE.Color().setRGB(c.r * factor, c.g * factor, c.b * factor, THREE.SRGBColorSpace);
}

// 색 hex의 명도(0 ~ 1): 빨강·초록·파랑 가운데 가장 큰 값
function valueOf(hex) {
  const c = new THREE.Color(hex).convertLinearToSRGB();
  return Math.max(c.r, c.g, c.b);
}

// ── 킷: 타일 한 종류의 부품 목록 ──
// 부품: { geometry, matrix, material, tint, authored }
//   tint     재질에 곱해 둘 색. 임시 도형은 흰색, 모델은 제 색(밝기를 맞출 때는 평균이 1이 되게 나눈 값)
//   authored 모델의 그림을 만든 그대로 보여 줄지(CONFIG.env.floor.matchValue가 false인 모델)
const kits = {};

function tileScale() {
  const t = CONFIG.env.tileSize;
  return new THREE.Matrix4().makeScale(t, 1, t);
}

function tempFloorKit(id) {
  return [{
    geometry: unitPlane, matrix: tileScale(),
    material: new THREE.MeshBasicMaterial({ map: tileTexture(id) }),
    tint: new THREE.Color(1, 1, 1), authored: false,
  }];
}

// 재질의 평균 명도(0 ~ 1)를 어림합니다. 그림을 16×16으로 줄여 평균을 내고 재질의 색을 곱합니다.
// 모델 타일의 밝기를 바이옴의 바닥 색에 맞추는 데 씁니다
function meanValue(material) {
  let mean = 1;
  const image = material.map && material.map.image;
  if (image) {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 16;
      canvas.height = 16;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(image, 0, 0, 16, 16);
      const data = ctx.getImageData(0, 0, 16, 16).data;
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) sum += Math.max(data[i], data[i + 1], data[i + 2]);
      mean = sum / (256 * 255);
    } catch (error) {
      mean = 1;   // 그림을 읽지 못하면 맞추지 않고 그대로 씁니다
    }
  }
  const c = material.color.clone().convertLinearToSRGB();
  return Math.min(1, Math.max(0.05, mean * Math.max(c.r, c.g, c.b)));
}

// 모델에서 킷을 만듭니다. 아직 못 불렀으면 null.
// 모델의 도형과 그림은 그대로 쓰고, 재질만 조명을 받지 않는 것으로 새로 만듭니다
function modelKit(modelName) {
  const copy = getModel(modelName);
  if (!copy) return null;
  const match = CONFIG.env.floor.matchValue;
  const parts = [];
  copy.updateMatrixWorld(true);
  copy.traverse(function (child) {
    if (!child.isMesh) return;
    const src = child.material;
    const tint = src.color.clone();
    if (match) tint.multiplyScalar(1 / toLinear(meanValue(src)));
    parts.push({
      geometry: child.geometry, matrix: child.matrixWorld.clone(),
      material: new THREE.MeshBasicMaterial({ map: src.map }),
      tint: tint, authored: !match,
    });
  });
  releaseModel(copy);
  return parts;
}

// 타일의 킷을 돌려줍니다. 모델이 등록돼 있고 다 불러졌으면 모델로, 아니면 임시 도형으로.
// 모델을 아직 못 부른 동안에는 임시 도형이 나오고, 다 불러진 뒤에 만드는 방부터 모델로 바뀝니다
function getKit(tile) {
  if (tile.model) {
    const key = "model:" + tile.model;
    if (!kits[key]) {
      const parts = modelKit(tile.model);
      if (parts) kits[key] = parts;
    }
    if (kits[key]) return kits[key];
  }
  const key = "temp:" + tile.id;
  if (!kits[key]) kits[key] = tempFloorKit(tile.id);
  return kits[key];
}

// ── 놓기 ──
const cellMatrix = new THREE.Matrix4();
const partMatrix = new THREE.Matrix4();

// 킷 하나를 여러 자리에 놓습니다. spots: [{ x, z, turn, color }]
//   turn  90도 단위로 돌린 횟수(위에서 봤을 때 반시계 방향). color는 그 칸의 바닥 색(명도가 칸마다 조금씩 다릅니다)
function placeTiles(parts, spots) {
  if (spots.length === 0) return;
  for (const part of parts) {
    part.material.color.copy(part.tint);
    const mesh = new THREE.InstancedMesh(part.geometry, part.material, spots.length);
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      cellMatrix.makeRotationY(s.turn * Math.PI / 2).setPosition(s.x, 0, s.z);
      mesh.setMatrixAt(i, partMatrix.multiplyMatrices(cellMatrix, part.matrix));
      mesh.setColorAt(i, s.color);
    }
    artGroup.add(mesh);
  }
}

// 바닥 타일: 가로 nx칸 × 세로 nz칸. 칸마다 종류, 방향, 명도를 시드와 칸 번호로 정합니다
function placeFloor(nx, nz, seed) {
  const env = CONFIG.env;
  const cfg = env.floor;
  const t = env.tileSize;
  const bases = cfg.tiles.filter(function (tile) { return !tile.variant; });
  const variants = cfg.tiles.filter(function (tile) { return tile.variant; });

  // 칸마다 "외곽 정도"(0 중앙 구역 ~ 1 맨 바깥 줄)를 구합니다. 변형 타일이 나올 확률은 이 값에 비례합니다.
  // 방의 가로세로가 달라도 구역이 방 모양을 따라가도록, 가운데에서 떨어진 정도를 가로·세로 따로 재서 큰 쪽을 씁니다
  const cx = (nx - 1) / 2;
  const cz = (nz - 1) / 2;
  const cells = [];
  let edgeSum = 0;
  for (let iz = 0; iz < nz; iz++) {
    for (let ix = 0; ix < nx; ix++) {
      const far = Math.max(cx > 0 ? Math.abs(ix - cx) / cx : 0, cz > 0 ? Math.abs(iz - cz) / cz : 0);
      // 제곱근: 중앙 구역을 벗어나면 금방 올라가고 그 뒤로는 완만합니다. 그냥 비례로 두면 맨 바깥 줄이 거의 전부 변형 타일이 됩니다
      const edge = far <= cfg.centerZone ? 0 : Math.sqrt((far - cfg.centerZone) / (1 - cfg.centerZone));
      edgeSum += edge;
      cells.push({ ix: ix, iz: iz, edge: edge });
    }
  }

  // 방 전체에서 변형 타일이 차지하는 비율이 가중치의 비율(변형 합 ÷ 전체 합)과 같아지도록 확률의 크기를 맞춥니다.
  // 중앙에는 변형이 없으므로 그 몫이 외곽에 더해집니다
  let total = 0;
  let variantTotal = 0;
  for (const tile of cfg.tiles) total += tile.weight;
  for (const tile of variants) variantTotal += tile.weight;
  const want = total > 0 ? (variantTotal / total) * cells.length : 0;
  const scale = edgeSum > 0 && bases.length > 0 ? want / edgeSum : 0;

  const floorValue = valueOf(palette().floor);
  const spotsByTile = new Map();   // 타일 → 놓을 자리들
  for (const cell of cells) {
    // hash01의 마지막 숫자는 "같은 칸에서 서로 다른 용도의 값"을 얻기 위한 번호입니다
    const isVariant = variants.length > 0 && (bases.length === 0 || hash01(seed, cell.ix, cell.iz, 1) < cell.edge * scale);
    const tile = pickWeighted(isVariant ? variants : bases, hash01(seed, cell.ix, cell.iz, 2));
    const value = floorValue + (hash01(seed, cell.ix, cell.iz, 4) * 2 - 1) * cfg.valueJitter;
    if (!spotsByTile.has(tile)) spotsByTile.set(tile, []);
    spotsByTile.get(tile).push({
      x: (cell.ix - cx) * t,
      z: (cell.iz - cz) * t,
      turn: Math.floor(hash01(seed, cell.ix, cell.iz, 3) * 4),
      value: value,
    });
  }

  for (const [tile, spots] of spotsByTile) {
    const parts = getKit(tile);
    const authored = parts[0].authored;
    for (const s of spots) {
      // 밝기를 맞추는 타일은 바닥 색(명도 흔들림 포함)을 그대로 곱하고, 만든 그대로 보여 주는 모델은 흔들림(기준 대비 비율)만 곱합니다
      s.color = authored
        ? new THREE.Color().setScalar(toLinear(s.value) / toLinear(floorValue))
        : shade(palette().floor, s.value / floorValue);
    }
    placeTiles(parts, spots);
  }
}

// 가운데가 (0, 0)인 직사각형 고리 여러 겹을 띠로 이은 도형을 만듭니다.
// loops: 바깥에서 안쪽 순서로 [{ hw 가로 절반, hh 세로 절반, y 높이, color }]. 색은 꼭짓점마다 주고 그 사이는 자연스럽게 섞입니다
function loopStrip(loops) {
  const positions = [];
  const colors = [];
  const indices = [];
  for (const loop of loops) {
    const corners = [[-loop.hw, -loop.hh], [loop.hw, -loop.hh], [loop.hw, loop.hh], [-loop.hw, loop.hh]];
    for (const c of corners) {
      positions.push(c[0], loop.y, c[1]);
      colors.push(loop.color.r, loop.color.g, loop.color.b);
    }
  }
  for (let s = 0; s < loops.length - 1; s++) {
    for (let c = 0; c < 4; c++) {
      const a = s * 4 + c;
      const b = s * 4 + (c + 1) % 4;
      const b2 = (s + 1) * 4 + (c + 1) % 4;
      const a2 = (s + 1) * 4 + c;
      indices.push(a, b, b2, a, b2, a2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  roomGeometries.push(geometry);
  return geometry;
}

// ── 가운데 조명 ──
// 방 가운데(전투 공간)의 바닥을 가장자리보다 조금 밝게 합니다. 바닥은 조명을 받지 않는 재질이라, 진짜 조명 대신
// 가운데가 밝고 가장자리로 갈수록 사라지는 둥근 그라데이션을 "색을 더하는 방식"으로 깝니다.
// 시선이 벽 쪽(화로, 장식 띠)이 아니라 싸우는 곳에 머물게 하려는 것입니다(docs/ART_DIRECTION.md의 "시각적 위계")
function makePoolTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  // 가운데는 평평하게 밝고, 바깥으로 갈수록 천천히 → 빠르게 → 천천히 사라집니다(경계가 눈에 띄지 않게)
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const v = Math.round(255 * (1 - t * t * (3 - 2 * t)));
    gradient.addColorStop(t, "rgb(" + v + "," + v + "," + v + ")");
  }
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
const centerLightMaterial = new THREE.MeshBasicMaterial({
  map: makePoolTexture(), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
});

function addCenterLight(halfW, halfH) {
  const cfg = CONFIG.env.centerLight;
  if (cfg.boost <= 1 || cfg.reach <= 0) return;
  // 더할 색 = (바닥 색 × boost) − 바닥 색. 한가운데의 바닥이 바닥 색의 boost배로 보이게 됩니다(색상은 바닥 그대로)
  centerLightMaterial.color.copy(shade(palette().floor, cfg.boost)).sub(new THREE.Color(palette().floor));
  const mesh = new THREE.Mesh(unitPlane, centerLightMaterial);
  mesh.scale.set(halfW * 2 * cfg.reach, 1, halfH * 2 * cfg.reach);
  mesh.position.y = Y_CENTER_LIGHT;
  mesh.renderOrder = -3;   // 문양, 그림자, 공격 예고보다 먼저 그려서 그 밑에 깔리게 합니다
  artGroup.add(mesh);
}

// ── 접지 그림자 ──
// 색을 곱하는 재질: 그려지는 색이 뒤의 색에 곱해집니다(흰색은 그대로 두고, 어두울수록 뒤를 어둡게 만듭니다)
const contactMaterial = new THREE.MeshBasicMaterial({
  vertexColors: true, blending: THREE.MultiplyBlending, premultipliedAlpha: true,
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
});

// 벽과 바닥이 만나는 선을 따라 어두운 띠를 깝니다. 벽 바로 앞이 가장 어둡고 방 안쪽으로 갈수록 사라집니다.
// 실제 그림자가 아니라 그려 넣은 것입니다(조명이 만드는 그림자는 방이 넓어서 벽까지 닿지 않습니다)
//   faceW, faceH  벽의 안쪽 면까지의 거리(가로, 세로)
function addContactShadow(faceW, faceH) {
  const cfg = CONFIG.env.wall;
  if (cfg.shadowStrength <= 0 || cfg.shadowWidth <= 0) return;
  const loop = function (inset, dark) {   // inset: 벽 면에서 방 안쪽으로 들어온 거리 / dark: 어두운 정도(0 ~ 1)
    const f = 1 - cfg.shadowStrength * dark;
    return { hw: Math.max(0, faceW - inset), hh: Math.max(0, faceH - inset), y: Y_CONTACT, color: new THREE.Color(f, f, f) };
  };
  const w = cfg.shadowWidth;
  const mesh = new THREE.Mesh(loopStrip([loop(0, 1), loop(w * 0.3, 0.5), loop(w * 0.65, 0.15), loop(w, 0)]), contactMaterial);
  mesh.renderOrder = -3;   // 반투명한 것들 가운데 가장 먼저 그려서, 공격 예고 같은 다른 바닥 표시가 그 위에 얹히게 합니다
  artGroup.add(mesh);
}

// ── 벽 ──
const wallMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
const baseMaterial = new THREE.MeshBasicMaterial();

// 상자 여러 개를 도형 하나에 모읍니다(벽 전체를 그리기 명령 한 번으로 그리기 위해서).
// 면마다 색을 따로 줍니다: 윗면은 top, 옆면 네 개는 side. 바닥 면은 보이지 않으므로 만들지 않습니다
function makeBoxes() {
  return { positions: [], colors: [], indices: [] };
}

function addBox(boxes, x0, x1, y0, y1, z0, z1, top, side) {
  if (x1 <= x0 || y1 <= y0 || z1 <= z0) return;
  const face = function (corners, color) {
    const start = boxes.positions.length / 3;
    for (const c of corners) {
      boxes.positions.push(c[0], c[1], c[2]);
      boxes.colors.push(color.r, color.g, color.b);
    }
    boxes.indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  };
  face([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], top);    // 윗면
  face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], side);   // 카메라 쪽(+Z)
  face([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], side);   // 뒤쪽(-Z)
  face([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], side);   // 오른쪽(+X)
  face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], side);   // 왼쪽(-X)
}

// 좌우 벽 하나: 안쪽 면이 기운 벽. 단면은 사다리꼴이고 앞뒤(Z)로 길게 뻗습니다.
//   sign   왼쪽 벽은 -1, 오른쪽 벽은 +1
//   face   안쪽 면이 바닥과 만나는 선까지의 거리 / lean 위로 가면서 바깥으로 기우는 길이 / thick 윗면의 폭
function addSideWall(boxes, sign, face, lean, thick, height, z0, z1, top, side) {
  const a = sign * face;                    // 안쪽 면의 아래
  const b = sign * (face + lean);           // 안쪽 면의 위 = 윗면의 안쪽 끝
  const c = sign * (face + lean + thick);   // 바깥 면
  const quad = function (corners, color) {
    const start = boxes.positions.length / 3;
    for (const p of corners) {
      boxes.positions.push(p[0], p[1], p[2]);
      boxes.colors.push(color.r, color.g, color.b);
    }
    boxes.indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  };
  quad([[b, height, z0], [c, height, z0], [c, height, z1], [b, height, z1]], top);    // 윗면
  quad([[a, 0, z0], [a, 0, z1], [b, height, z1], [b, height, z0]], side);             // 기운 안쪽 면
  quad([[c, 0, z0], [c, 0, z1], [c, height, z1], [c, height, z0]], side);             // 바깥 면
  quad([[a, 0, z1], [c, 0, z1], [c, height, z1], [b, height, z1]], side);             // 카메라 쪽 단면
  quad([[a, 0, z0], [c, 0, z0], [c, height, z0], [b, height, z0]], side);             // 뒤쪽 단면
}

function boxesToGeometry(boxes) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(boxes.positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(boxes.colors, 3));
  geometry.setIndex(boxes.indices);
  roomGeometries.push(geometry);
  return geometry;
}

function boxesToMesh(boxes) {
  return new THREE.Mesh(boxesToGeometry(boxes), wallMaterial);
}

// ── 외곽 타일의 빛 ──
// 유지하는 요소입니다(docs/ART_DIRECTION.md). 세 부분으로 그립니다
//   1) 장식 띠: 벽에서 조금 떨어져 가장자리 타일 줄을 따라 한 바퀴 도는 굵은 띠.
//      바탕은 바닥보다 조금 어두운 단색이고, 그 위의 무늬(두 줄의 선, 되풀이 무늬, 귀퉁이 사각 장식)만 빛납니다.
//      무늬 밑에는 빛무리(무늬를 흐리게 번지게 한 그림)를 겹쳐서 선이 둘레로 빛을 내는 것처럼 보이게 합니다.
//      블룸은 걸지 않습니다(블룸은 신호색에만 씁니다. 2026-11-18)
//      무늬는 patterns.js가 코드로 그린 그림이고, 어떤 무늬를 쓸지는 바이옴 정의의 edgePattern에 있습니다
//   2) 바닥에 번진 빛: 띠 둘레의 바닥에 색을 더하는 그라데이션
//   3) 벽 아랫부분에 번진 빛: 뒤쪽 벽과 좌우 벽의 아랫부분에 색을 더하는 그라데이션(문이 뚫린 자리는 뺍니다)
// 벽과 문의 도형은 건드리지 않고 그 위에 빛만 얹습니다
const edgeBaseMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
// 빛나는 무늬용 재질(변과 귀퉁이). 검은 바탕에 흰 무늬인 그림을 "색을 더하는 방식"으로 얹으므로 흰 곳만 조명색으로 빛납니다
function makePatternMaterial() {
  return new THREE.MeshBasicMaterial({
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
}
const edgeStraightMaterial = makePatternMaterial();
const edgeCornerMaterial = makePatternMaterial();
const edgeHaloStraightMaterial = makePatternMaterial();   // 빛무리(변)
const edgeHaloCornerMaterial = makePatternMaterial();     // 빛무리(귀퉁이)

// 그림을 입힐 네모 판들을 도형 하나로 만듭니다. quads: [{ corners: [[x, z] × 4], uvs: [[u, v] × 4] }] (높이는 y로 같습니다)
function texturedQuads(quads, y) {
  const positions = [];
  const uvs = [];
  const indices = [];
  for (const q of quads) {
    const start = positions.length / 3;
    for (let i = 0; i < 4; i++) {
      positions.push(q.corners[i][0], y, q.corners[i][1]);
      uvs.push(q.uvs[i][0], q.uvs[i][1]);
    }
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  roomGeometries.push(geometry);
  return geometry;
}
// 색을 더하는 재질: 그려지는 색이 뒤의 색에 더해집니다(검정은 아무것도 더하지 않음).
// polygonOffset: 벽 면과 같은 자리에 겹쳐 그려도 깜빡이지 않게 화면 쪽으로 아주 조금 당깁니다
const lightMaterial = new THREE.MeshBasicMaterial({
  vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
});

function addEdgeGlow(halfW, halfH, doorXs) {
  const cfg = CONFIG.env.edgeGlow;
  if (cfg.glow <= 0) return;
  const color = envLightColor();   // 바이옴 조명색에서 채도와 명도를 낮춘 색(lighting.js)
  const black = new THREE.Color(0, 0, 0);

  // 1) 장식 띠
  // 띠가 차지하는 고리: 바깥 가장자리는 벽에서 offset, 안쪽 가장자리는 거기서 width만큼 더 안쪽
  const a = halfW - cfg.offset;      // 바깥 가장자리(가로 절반)
  const c = halfH - cfg.offset;      // 바깥 가장자리(세로 절반)
  const b = a - cfg.width;           // 안쪽 가장자리(가로 절반)
  const d = c - cfg.width;           // 안쪽 가장자리(세로 절반)
  if (b > 0 && d > 0) {
    // 바탕: 바닥보다 조금 어두운 단색 고리
    const baseColor = shade(palette().floor, cfg.baseShade);
    artGroup.add(new THREE.Mesh(
      loopStrip([
        { hw: a, hh: c, y: Y_EDGE_BASE, color: baseColor },
        { hw: b, hh: d, y: Y_EDGE_BASE, color: baseColor },
      ]),
      edgeBaseMaterial
    ));

    // 변: 귀퉁이 사이를 무늬로 채웁니다. 무늬가 귀퉁이에서 어색하게 잘리지 않게, 마디 수를 무늬가 정한 꼴(정수, 또는 정수 + 반)로 맞추고
    // 무늬가 정한 자리에서 시작합니다. 변의 길이에 딱 맞지 않는 만큼은 무늬가 조금 늘거나 줄어듭니다(patterns.js의 start, extra, stretch)
    const haloOn = cfg.halo.glow > 0 && cfg.halo.size > 0;
    const textures = edgeBandTextures(palette().edgePattern, haloOn ? cfg.halo.size / cfg.width : 0);
    const period = cfg.period * textures.stretch;   // 한 마디의 길이(칸)
    const span = function (length) {
      const count = Math.max(textures.extra || 1, Math.round(length / period - textures.extra) + textures.extra);
      return [textures.start, textures.start + count];
    };
    const ux = span(b * 2);   // 위아래 변(가로 방향)의 그림 범위
    const uz = span(d * 2);   // 좌우 변(세로 방향)의 그림 범위
    // 그림의 세로(v)는 띠의 폭 방향입니다: 0이 바깥 가장자리, 1이 안쪽 가장자리
    const straights = [
      { corners: [[-b, -c], [b, -c], [b, -d], [-b, -d]], uvs: [[ux[0], 0], [ux[1], 0], [ux[1], 1], [ux[0], 1]] },   // 뒤쪽 변
      { corners: [[-b, c], [b, c], [b, d], [-b, d]], uvs: [[ux[0], 0], [ux[1], 0], [ux[1], 1], [ux[0], 1]] },       // 앞쪽 변
      { corners: [[-a, -d], [-a, d], [-b, d], [-b, -d]], uvs: [[uz[0], 0], [uz[1], 0], [uz[1], 1], [uz[0], 1]] },   // 왼쪽 변
      { corners: [[a, -d], [a, d], [b, d], [b, -d]], uvs: [[uz[0], 0], [uz[1], 0], [uz[1], 1], [uz[0], 1]] },       // 오른쪽 변
    ];
    // 귀퉁이: 띠의 폭과 같은 크기의 정사각형 넷. 사방을 두른 선이 이웃한 변의 두 줄과 이어집니다.
    // 그림의 (0, 0)이 방의 바깥 귀퉁이, (1, 1)이 방 안쪽을 향한 귀퉁이가 되도록 입힙니다(귀퉁이마다 그림이 뒤집혀 놓입니다)
    const corners = [];
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        corners.push({
          corners: [[sx * a, sz * c], [sx * b, sz * c], [sx * b, sz * d], [sx * a, sz * d]],
          uvs: [[0, 0], [1, 0], [1, 1], [0, 1]],
        });
      }
    }
    const glowColor = color.clone().multiplyScalar(cfg.glow);
    edgeStraightMaterial.map = textures.straight;
    edgeStraightMaterial.color.copy(glowColor);
    edgeCornerMaterial.map = textures.corner;
    edgeCornerMaterial.color.copy(glowColor);
    for (const part of [[straights, edgeStraightMaterial], [corners, edgeCornerMaterial]]) {
      const mesh = new THREE.Mesh(texturedQuads(part[0], Y_EDGE_LINE), part[1]);
      mesh.renderOrder = -3;   // 공격 예고 같은 다른 바닥 표시보다 먼저 그려서 그 밑에 깔리게 합니다
      artGroup.add(mesh);
    }
    // 빛무리: 같은 자리에 "무늬를 흐리게 한 그림"을 한 겹 더 깝니다(무늬 바로 밑)
    if (textures.halo) {
      const haloColor = color.clone().multiplyScalar(cfg.halo.glow);
      edgeHaloStraightMaterial.map = textures.halo.straight;
      edgeHaloStraightMaterial.color.copy(haloColor);
      edgeHaloCornerMaterial.map = textures.halo.corner;
      edgeHaloCornerMaterial.color.copy(haloColor);
      for (const part of [[straights, edgeHaloStraightMaterial], [corners, edgeHaloCornerMaterial]]) {
        const mesh = new THREE.Mesh(texturedQuads(part[0], Y_EDGE_HALO), part[1]);
        mesh.renderOrder = -3;
        artGroup.add(mesh);
      }
    }
  }

  // 2) 바닥에 번진 빛: 띠의 가운데에서 멀어질수록 약해집니다. 벽 쪽으로는 벽에서 0, 방 안쪽으로는 spillReach에서 0이 됩니다
  if (cfg.spill > 0 && cfg.spillReach > 0) {
    const center = cfg.offset + cfg.width / 2;   // 띠의 가운데가 벽에서 떨어진 거리
    const loop = function (fromWall) {   // fromWall: 벽에서 방 안쪽으로 떨어진 거리
      const fade = fromWall <= center ? fromWall / center : Math.max(0, 1 - (fromWall - center) / cfg.spillReach);
      return {
        hw: Math.max(0, halfW - fromWall), hh: Math.max(0, halfH - fromWall), y: Y_EDGE_SPILL,
        color: color.clone().multiplyScalar(cfg.spill * fade * fade),
      };
    };
    const o = center;
    const r = cfg.spillReach;
    const spill = new THREE.Mesh(
      loopStrip([loop(0), loop(o * 0.5), loop(o), loop(o + r * 0.3), loop(o + r * 0.65), loop(o + r)]),
      lightMaterial
    );
    spill.renderOrder = -3;
    artGroup.add(spill);
  }

  // 3) 벽 아랫부분에 번진 빛
  if (cfg.wallGlow > 0 && cfg.wallGlowHeight > 0) {
    const wall = CONFIG.env.wall;
    const h = Math.min(cfg.wallGlowHeight, wall.height);
    const low = color.clone().multiplyScalar(cfg.wallGlow);
    const quads = makeBoxes();
    const quad = function (corners) {   // corners: 아래 두 점, 위 두 점 순서. 아래는 밝고 위는 0
      const start = quads.positions.length / 3;
      const colors = [low, low, black, black];
      for (let i = 0; i < 4; i++) {
        quads.positions.push(corners[i][0], corners[i][1], corners[i][2]);
        quads.colors.push(colors[i].r, colors[i].g, colors[i].b);
      }
      quads.indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
    };
    // 뒤쪽 벽: 문이 뚫린 자리(문짝 너비)를 빼고 채웁니다. 문틀의 앞면에는 얹습니다
    const doorHalf = CONFIG.env.door.width / 2;
    let from = -halfW;
    for (const x of doorXs.slice().sort(function (a, b) { return a - b; })) {
      if (x - doorHalf > from) quad([[from, 0, -halfH], [x - doorHalf, 0, -halfH], [x - doorHalf, h, -halfH], [from, h, -halfH]]);
      from = x + doorHalf;
    }
    if (halfW > from) quad([[from, 0, -halfH], [halfW, 0, -halfH], [halfW, h, -halfH], [from, h, -halfH]]);
    // 좌우 벽: 기운 안쪽 면을 따라 올라갑니다
    const lean = wall.sideLean * (h / wall.height);   // 높이 h에서 벽면이 바깥으로 나가 있는 길이
    for (const sign of [-1, 1]) {
      const x0 = sign * halfW;
      const x1 = sign * (halfW + lean);
      quad([[x0, 0, -halfH], [x0, 0, halfH], [x1, h, halfH], [x1, h, -halfH]]);
    }
    const glow = new THREE.Mesh(boxesToGeometry(quads), lightMaterial);
    glow.renderOrder = -3;
    artGroup.add(glow);
  }
}

// 벽과 문틀을 세웁니다.
//   halfW, halfH  걸을 수 있는 범위의 절반 크기
//   doorXs        뒤쪽 벽에 뚫을 문의 가로 위치들(없으면 빈 배열)
// 자리 잡기(위에서 본 모습)
//   네 벽 모두 안쪽 면의 밑동이 범위의 가장자리(x = ±halfW, z = ∓halfH)에 딱 붙습니다. 안쪽 면은 일직선입니다
//   좌우 벽의 안쪽 면은 위로 갈수록 바깥으로 sideLean만큼 기웁니다(직교 카메라에서 벽면이 보이게 하는 눈속임)
//   벽의 바깥쪽에는 아무것도 두지 않습니다. 벽 뒤는 화면 밖 색(배경)만 보입니다
//   좌우 벽은 뒤쪽 끝에서 앞쪽 끝까지 통으로 서서 네 귀퉁이를 맡습니다(앞쪽 끝의 단면이 보여서 벽의 높이가 읽힙니다)
function addWalls(halfW, halfH, doorXs) {
  const cfg = CONFIG.env.wall;
  const door = CONFIG.env.door;
  const t = cfg.thickness;
  const faceW = halfW;                        // 좌우 벽의 안쪽 면이 바닥과 만나는 선 = 걸을 수 있는 범위의 가장자리
  const topW = faceW + cfg.sideLean;          // 좌우 벽의 안쪽 면의 꼭대기(윗면의 안쪽 끝)
  const outerH = halfH + t;              // 뒤쪽 벽·앞쪽 턱의 바깥 면

  const wallTop = shade(palette().wall, cfg.topShade);
  const wallSide = shade(palette().wall, cfg.sideShade);
  const boxes = makeBoxes();

  // 좌우 벽
  addSideWall(boxes, -1, faceW, cfg.sideLean, t, cfg.height, -outerH, outerH, wallTop, wallSide);
  addSideWall(boxes, 1, faceW, cfg.sideLean, t, cfg.height, -outerH, outerH, wallTop, wallSide);

  // 앞쪽 턱(카메라 쪽): 시야를 가리지 않게 낮게
  addBox(boxes, -faceW, faceW, 0, cfg.frontHeight, halfH, outerH, wallTop, wallSide);

  // 뒤쪽 벽: 문 자리(문짝 + 양쪽 문틀)를 비우고 나머지를 채웁니다.
  // 좌우로는 기운 벽의 꼭대기 선까지 뻗어서, 기운 벽면 위쪽의 빈 삼각형을 메웁니다
  const gap = door.width / 2 + door.frameWidth;
  let from = -topW;
  for (const x of doorXs.slice().sort(function (a, b) { return a - b; })) {
    addBox(boxes, from, x - gap, 0, cfg.height, -outerH, -halfH, wallTop, wallSide);
    from = x + gap;
  }
  addBox(boxes, from, topW, 0, cfg.height, -outerH, -halfH, wallTop, wallSide);

  // 문틀: 양쪽 기둥과 윗틀. 벽보다 높고, 벽과 구분되게 바이옴의 trim 색을 씁니다(윗면과 옆면의 밝기 차이는 벽과 같은 비율)
  const frameTop = shade(palette().trim, door.frameShade);
  const frameSide = shade(palette().trim, door.frameShade * cfg.sideShade / cfg.topShade);
  for (const x of doorXs) {
    const inner = door.width / 2;
    const lintel = door.frameHeight - door.frameWidth;   // 윗틀의 아랫면 높이 = 문짝의 높이
    addBox(boxes, x - gap, x - inner, 0, door.frameHeight, -outerH, -halfH, frameTop, frameSide);
    addBox(boxes, x + inner, x + gap, 0, door.frameHeight, -outerH, -halfH, frameTop, frameSide);
    addBox(boxes, x - inner, x + inner, lintel, door.frameHeight, -outerH, -halfH, frameTop, frameSide);
  }

  artGroup.add(boxesToMesh(boxes));

  // 벽 밑 바닥: 문짝이 벽 면보다 조금 들어가 있어서 그 앞에 생기는 좁은 틈을 메웁니다.
  // 가로는 걸을 수 있는 범위까지만 깝니다(좌우 벽의 바깥으로 삐져나와 벽 뒤에 다른 것이 보이지 않게)
  baseMaterial.color.copy(shade(palette().floor, cfg.baseShade));
  const base = new THREE.Mesh(unitPlane, baseMaterial);
  base.scale.set(halfW * 2, 1, outerH * 2);
  base.position.y = Y_BASE;
  artGroup.add(base);

  addContactShadow(halfW, halfH);
}

// ── 가운데 문양 ──
// 그림 파일이 CONFIG.env.emblem.textures에 등록돼 있으면 켜질 때 미리 불러 둡니다. 없거나 못 부르면 임시 문양을 씁니다
const emblemFiles = {};      // 방 종류 → 불러온 그림
const emblemMaterials = {};  // 방 종류 → 재질
const textureLoader = new THREE.TextureLoader();
for (const kind in CONFIG.env.emblem.textures) {
  const file = CONFIG.env.emblem.textures[kind];
  if (!file) continue;
  const url = import.meta.env.BASE_URL + "textures/" + file;
  textureLoader.load(
    url,
    function (texture) {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      emblemFiles[kind] = texture;
    },
    undefined,
    function () {
      console.warn("문양 그림을 불러오지 못했습니다(임시 문양으로 대신합니다): " + url);
    }
  );
}

function addEmblem(kind) {
  const cfg = CONFIG.env.emblem;
  if (cfg.opacity <= 0) return;
  if (!emblemMaterials[kind]) {
    emblemMaterials[kind] = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
  }
  const material = emblemMaterials[kind];
  material.map = emblemFiles[kind] || emblemTexture(kind);
  material.color.set(palette().trim);   // 흰 문양에 색을 곱해 바이옴의 trim 색으로 만듭니다
  material.opacity = cfg.opacity;
  const size = kind === "boss" ? cfg.bossSize : cfg.size;
  const mesh = new THREE.Mesh(unitPlane, material);
  mesh.scale.set(size, 1, size);
  mesh.position.y = Y_EMBLEM;
  mesh.renderOrder = -2;
  artGroup.add(mesh);
}

// ── 그림자 받이 ──
// 그림자가 진 곳만 어둡게 칠하고 나머지는 투명한 재질. 조명을 받지 않는 바닥 위에 그림자만 얹습니다
const shadowMaterial = new THREE.ShadowMaterial({ depthWrite: false });

function addShadowCatcher(halfW, halfH) {
  shadowMaterial.opacity = CONFIG.env.shadowOpacity;
  const mesh = new THREE.Mesh(unitPlane, shadowMaterial);
  mesh.scale.set(halfW * 2, 1, halfH * 2);
  mesh.position.y = Y_SHADOW;
  mesh.receiveShadow = true;
  mesh.renderOrder = -1;
  artGroup.add(mesh);
}

// ── 방 안의 기둥(장애물) ──
const pillarGeometry = new THREE.CylinderGeometry(1, 1, 1, 24);
const pillarMaterial = new THREE.MeshToonMaterial();
const pillarRingMaterial = new THREE.MeshBasicMaterial();
let pillarRingGeometry = null;

function addPillars(pillars) {
  const cfg = CONFIG.env.pillar;
  if (!pillarRingGeometry) {
    pillarRingGeometry = new THREE.RingGeometry(1, 1 + cfg.ringWidth, 40).rotateX(-Math.PI / 2);
  }
  pillarMaterial.color.copy(shade(palette().wall, cfg.brightness));
  pillarRingMaterial.color.copy(decorGlow()).multiplyScalar(cfg.ringGlow);
  for (const p of pillars) {
    const body = new THREE.Mesh(pillarGeometry, pillarMaterial);
    body.scale.set(p.r, cfg.height, p.r);
    body.position.set(p.x, cfg.height / 2, p.z);
    body.castShadow = true;
    body.receiveShadow = true;
    artGroup.add(body);

    const ring = new THREE.Mesh(pillarRingGeometry, pillarRingMaterial);
    ring.scale.set(p.r, 1, p.r);
    ring.position.set(p.x, Y_PILLAR_RING, p.z);
    markGlow(ring);
    artGroup.add(ring);
  }
}

function clearRoomArt() {
  for (const child of artGroup.children) {
    if (child.isInstancedMesh) child.dispose();   // 인스턴스 자리 정보만 해제합니다(도형과 재질은 킷의 것이라 그대로 둡니다)
  }
  for (const geometry of roomGeometries) geometry.dispose();
  roomGeometries = [];
  artGroup.clear();
}

// 방의 겉모습을 새로 만듭니다. room.js의 buildRoom이 부릅니다
//   w, h     플레이 범위의 가로·세로(칸). 타일 한 칸(CONFIG.env.tileSize)의 배수여야 합니다
//   kind     방 종류("normal", "elite", "gold", "timeshop", "boss"). 가운데 문양을 고릅니다
//   seed     방 시드(정수). 같은 시드와 같은 크기면 타일 배치가 언제나 같습니다
//   pillars  방 안의 기둥 목록 [{ x, z, r }]
//   doorXs   뒤쪽 벽에 난 문의 가로 위치들(문이 없는 방은 빈 배열)
export function buildRoomArt(options) {
  clearRoomArt();
  scene.background.set(palette().void);   // 화면 밖(허공)의 색도 바이옴을 따릅니다
  const t = CONFIG.env.tileSize;
  const nx = Math.round(options.w / t);
  const nz = Math.round(options.h / t);
  const halfW = options.w / 2;
  const halfH = options.h / 2;

  placeFloor(nx, nz, options.seed);
  addCenterLight(halfW, halfH);     // 방 가운데의 바닥을 조금 밝게(시선을 전투 공간으로)
  addWalls(halfW, halfH, options.doorXs || []);
  addEdgeGlow(halfW, halfH, options.doorXs || []);   // 외곽 타일의 빛(유지하는 요소)
  buildLights({ halfW: halfW, halfH: halfH, doorXs: options.doorXs || [] });   // 바이옴의 광원(화로 등)과 환경광 색조
  addEmblem(options.kind);
  addShadowCatcher(halfW, halfH);   // 캐릭터의 그림자는 벽 면까지만 받습니다
  addPillars(options.pillars);
}
