import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CONFIG } from "./config.js";
import { hash01, pickWeighted } from "./utils.js";
import { scene } from "./scene.js";
import { markGlow } from "./postfx.js";
import { getModel, releaseModel } from "./models.js";
import { tileTexture, emblemTexture } from "./tempart.js";

// ─────────────────────────────────────────────
// 방 환경 아트: 방의 겉모습을 그립니다. 충돌과 문은 room.js가 맡고, 이 파일은 보이는 것만 맡습니다.
// 수치와 색은 전부 CONFIG.env에 있습니다. 색은 바이옴의 바탕색 계열(void, floor, wall, trim)만 씁니다.
// 강조색(CONFIG.colors)은 의미가 고정된 색이라 배경에는 쓰지 않습니다(docs/ART_DIRECTION.md)
//
// 그리는 것 (아래에서 위로 쌓이는 순서)
//   바닥 타일    칸마다 타일 하나. 시드로 정해진 종류와 방향
//   테두리 타일  플레이 범위 바로 바깥 한 칸. 직선과 코너를 외곽선 방향에 맞춰 놓음
//   번지는 빛    테두리의 홈에서 바닥으로 퍼지는 빛(색을 더하는 그라데이션 띠)
//   가운데 문양  방 종류별 그림을 바이옴의 trim 색으로
//   그림자 받이  바닥은 조명을 받지 않는 재질이라, 그림자만 그리는 투명한 판을 한 장 덮음
//   플랫폼 옆면  테두리 바깥쪽 아래로 내려가는 면. 아래로 갈수록 검정으로 사라짐
//   기둥         바이옴의 wall 색 + 밑동의 trim 색 고리
//
// 타일 한 종류는 "부품 목록(킷)"으로 다룹니다. 부품 하나 = 도형 + 재질 + 타일 안에서의 위치.
// 모델이 등록돼 있으면 모델에서 부품을 뽑고, 없으면 임시 도형으로 부품을 만듭니다. 놓는 코드는 둘을 구분하지 않습니다.
// 같은 타일 수백 장은 "인스턴싱"으로 한 번에 그립니다(부품 하나당 그리기 명령 1번)
//
// 메모리: 킷의 도형·재질·그림은 방이 바뀌어도 계속 씁니다. 방마다 새로 만드는 것(인스턴스 묶음, 띠, 옆면)만
// clearRoomArt에서 해제합니다. room.js의 disposeObject가 건드리지 않도록 이 파일만의 그룹(artGroup)에 담습니다
// ─────────────────────────────────────────────

const artGroup = new THREE.Group();
scene.add(artGroup);
let roomGeometries = [];   // 이 방에서만 쓰는 도형. 다음 방을 만들 때 해제합니다

// 바닥에 겹쳐 놓는 것들의 높이. 같은 높이에 두면 겹친 면이 깜빡이므로 조금씩 띄웁니다.
// (적의 공격 예고는 0.06, 황금 상자의 고리는 0.04에 있어서 전부 그 아래에 둡니다)
const Y_SPILL = 0.003;
const Y_GROOVE = 0.006;
const Y_PILLAR_RING = 0.008;
const Y_EMBLEM = 0.012;
const Y_SHADOW = 0.02;

// 위를 보고 누운 1×1 판. 타일, 문양, 그림자 받이가 크기만 바꿔 같이 씁니다
const unitPlane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

function palette() {
  return CONFIG.env.biomes[CONFIG.env.biome];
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
// 부품: { geometry, matrix, material, role, tint, authored }
//   role     "floor" 바닥 면 / "border" 테두리의 홈이 아닌 면 / "glow" 빛나는 홈
//   tint     재질에 곱해 둘 색. 임시 도형은 흰색, 모델은 제 색(밝기를 맞출 때는 평균이 1이 되게 나눈 값)
//   authored 모델의 그림을 만든 그대로 보여 줄지(CONFIG.env.floor.matchValue가 false인 모델)
const kits = {};

function tileScale() {
  const t = CONFIG.env.tileSize;
  return new THREE.Matrix4().makeScale(t, 1, t);
}

function tempFloorKit(id) {
  return [{
    geometry: unitPlane, matrix: tileScale(), role: "floor",
    material: new THREE.MeshBasicMaterial({ map: tileTexture(id) }),
    tint: new THREE.Color(1, 1, 1), authored: false,
  }];
}

// 임시 테두리 타일: 평평한 판 + 빛나는 홈(직선은 한 줄, 코너는 ㄱ자).
// 기준 방향은 CONFIG.env.border의 설명과 같습니다(직선: 홈이 X 방향, 방 안쪽이 +Z / 코너: 홈이 +X와 +Z로 나감)
function tempBorderKit(corner) {
  const cfg = CONFIG.env.border;
  const gw = cfg.grooveWidth;
  const o = cfg.grooveOffset;
  let groove;
  if (corner) {
    const len = 0.5 - o + gw / 2;            // 꺾이는 점에서 타일 끝까지
    const mid = (o - gw / 2 + 0.5) / 2;
    const a = new THREE.PlaneGeometry(len, gw).rotateX(-Math.PI / 2).translate(mid, 0, o);
    const b = new THREE.PlaneGeometry(gw, len).rotateX(-Math.PI / 2).translate(o, 0, mid);
    groove = mergeGeometries([a, b]);
    a.dispose();
    b.dispose();
  } else {
    groove = new THREE.PlaneGeometry(1, gw).rotateX(-Math.PI / 2).translate(0, 0, o);
  }
  return [
    {
      geometry: unitPlane, matrix: tileScale(), role: "border",
      material: new THREE.MeshBasicMaterial({ map: tileTexture("base") }),
      tint: new THREE.Color(1, 1, 1), authored: false,
    },
    {
      geometry: groove, matrix: tileScale().setPosition(0, Y_GROOVE, 0), role: "glow",
      material: new THREE.MeshBasicMaterial(),
      tint: new THREE.Color(1, 1, 1), authored: false,
    },
  ];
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
// 모델의 도형과 그림은 그대로 쓰고, 재질만 조명을 받지 않는 것으로 새로 만듭니다.
// 테두리 모델에서는 이름에 "glow"가 들어간 재질이 빛나는 홈입니다
function modelKit(modelName, isBorder) {
  const copy = getModel(modelName);
  if (!copy) return null;
  const match = CONFIG.env.floor.matchValue;
  const parts = [];
  copy.updateMatrixWorld(true);
  copy.traverse(function (child) {
    if (!child.isMesh) return;
    const src = child.material;
    const glow = isBorder && /glow/i.test(src.name);
    const tint = src.color.clone();
    if (match && !glow) tint.multiplyScalar(1 / toLinear(meanValue(src)));
    parts.push({
      geometry: child.geometry, matrix: child.matrixWorld.clone(),
      role: glow ? "glow" : isBorder ? "border" : "floor",
      material: new THREE.MeshBasicMaterial({ map: glow ? null : src.map }),
      tint: glow ? new THREE.Color(1, 1, 1) : tint, authored: !match,
    });
  });
  releaseModel(copy);
  return parts;
}

// 타일의 킷을 돌려줍니다. 모델이 등록돼 있고 다 불러졌으면 모델로, 아니면 임시 도형으로.
// 모델을 아직 못 부른 동안에는 임시 도형이 나오고, 다 불러진 뒤에 만드는 방부터 모델로 바뀝니다
function getKit(modelName, tempKey, makeTemp, isBorder) {
  if (modelName) {
    const key = "model:" + modelName;
    if (!kits[key]) {
      const parts = modelKit(modelName, isBorder);
      if (parts) kits[key] = parts;
    }
    if (kits[key]) return kits[key];
  }
  const key = "temp:" + tempKey;
  if (!kits[key]) kits[key] = makeTemp();
  return kits[key];
}

// 킷의 재질 색을 지금의 설정값으로 맞춥니다(방을 만들 때마다 부릅니다. 팔레트나 명도를 바꾸면 다음 방부터 반영됩니다)
function applyKitColors(parts) {
  const env = CONFIG.env;
  const v = valueOf(palette().floor);
  for (const part of parts) {
    const color = part.material.color;
    if (part.role === "glow") {
      color.set(palette().trim).multiplyScalar(env.border.glow);
    } else if (part.role === "border") {
      // 바닥보다 약간 어둡게. 만든 그대로 보여 주는 모델은 "바닥 대비 어두워지는 비율"만 곱합니다
      color.copy(part.tint);
      if (part.authored) color.multiplyScalar(toLinear(v * env.border.darken) / toLinear(v));
      else color.multiply(shade(palette().floor, env.border.darken));
    } else {
      color.copy(part.tint);   // 바닥의 색은 타일마다 명도가 조금씩 다르므로 칸마다 따로 곱합니다(placeFloor에서 정한 색)
    }
  }
}

// ── 놓기 ──
const cellMatrix = new THREE.Matrix4();
const partMatrix = new THREE.Matrix4();

// 킷 하나를 여러 자리에 놓습니다. spots: [{ x, z, turn, color }]
//   turn  90도 단위로 돌린 횟수(위에서 봤을 때 반시계 방향). color는 바닥 타일만 씁니다
function placeTiles(parts, spots) {
  if (spots.length === 0) return;
  applyKitColors(parts);
  for (const part of parts) {
    const mesh = new THREE.InstancedMesh(part.geometry, part.material, spots.length);
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      cellMatrix.makeRotationY(s.turn * Math.PI / 2).setPosition(s.x, 0, s.z);
      mesh.setMatrixAt(i, partMatrix.multiplyMatrices(cellMatrix, part.matrix));
      if (part.role === "floor") mesh.setColorAt(i, s.color);
    }
    if (part.role === "glow") markGlow(mesh);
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
    const parts = getKit(tile.model, "floor:" + tile.id, function () { return tempFloorKit(tile.id); }, false);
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

// 테두리 타일: 바닥 바깥쪽 한 줄. 변에는 직선, 네 귀퉁이에는 코너를 방 안쪽을 향하게 돌려 놓습니다
function placeBorder(nx, nz) {
  const cfg = CONFIG.env.border;
  const t = CONFIG.env.tileSize;
  const cx = (nx - 1) / 2;
  const cz = (nz - 1) / 2;
  const at = function (ix, iz, turn) { return { x: (ix - cx) * t, z: (iz - cz) * t, turn: turn }; };

  // turn: 직선은 방 안쪽이 +Z일 때가 0, 코너는 방 안쪽이 오른쪽 아래(+X, +Z)일 때가 0
  const straights = [];
  for (let ix = 0; ix < nx; ix++) {
    straights.push(at(ix, -1, 0));     // 위쪽 변
    straights.push(at(ix, nz, 2));     // 아래쪽 변
  }
  for (let iz = 0; iz < nz; iz++) {
    straights.push(at(-1, iz, 1));     // 왼쪽 변
    straights.push(at(nx, iz, -1));    // 오른쪽 변
  }
  const corners = [at(-1, -1, 0), at(nx, -1, -1), at(nx, nz, 2), at(-1, nz, 1)];

  placeTiles(getKit(cfg.straightModel, "border:straight", function () { return tempBorderKit(false); }, true), straights);
  placeTiles(getKit(cfg.cornerModel, "border:corner", function () { return tempBorderKit(true); }, true), corners);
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

// 색을 더하는 재질: 그려지는 색이 뒤의 색에 더해집니다(검정은 아무것도 더하지 않음). 빛이 비친 것처럼 보입니다
const spillMaterial = new THREE.MeshBasicMaterial({
  vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide,
});
const skirtMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });

// 번지는 빛: 홈의 선에서 가장 밝고, 안쪽으로는 바닥 spill.tiles칸까지, 바깥쪽으로는 플랫폼 끝까지 약해집니다
function addSpill(halfW, halfH) {
  const env = CONFIG.env;
  if (env.spill.opacity <= 0 || env.spill.tiles <= 0) return;
  const t = env.tileSize;
  const gap = t * (0.5 - env.border.grooveOffset);    // 홈이 플레이 범위의 가장자리에서 바깥으로 떨어진 거리
  const reach = gap + env.spill.tiles * t;            // 홈에서 빛이 닿는 거리
  const trim = new THREE.Color(palette().trim);
  const loop = function (offset) {                    // offset: 플레이 범위의 가장자리에서 바깥(+) 또는 안(-)으로 떨어진 거리
    const fade = Math.max(0, 1 - Math.abs(offset - gap) / reach);
    return {
      hw: Math.max(0, halfW + offset), hh: Math.max(0, halfH + offset), y: Y_SPILL,
      color: trim.clone().multiplyScalar(env.spill.opacity * fade * fade),   // 제곱: 홈 근처에서 빠르게, 멀리서 천천히 약해짐
    };
  };
  const loops = [loop(t), loop((t + gap) / 2), loop(gap)];
  for (const k of [0.12, 0.3, 0.55, 0.8, 1]) loops.push(loop(gap - reach * k));
  const mesh = new THREE.Mesh(loopStrip(loops), spillMaterial);
  mesh.renderOrder = -3;   // 반투명한 것들 가운데 가장 먼저 그려서, 공격 예고 같은 다른 바닥 표시가 그 위에 얹히게 합니다
  artGroup.add(mesh);
}

// 플랫폼 옆면: 바깥 가장자리에서 아래로 내려가는 면. 위는 테두리 면보다 어두운 색, 아래는 허공의 색(허공에 녹아듭니다)
function addSkirt(outerW, outerH) {
  const cfg = CONFIG.env.platform;
  if (cfg.depth <= 0) return;
  const mesh = new THREE.Mesh(
    loopStrip([
      { hw: outerW, hh: outerH, y: 0, color: shade(palette().floor, CONFIG.env.border.darken * cfg.sideDarken) },
      { hw: outerW, hh: outerH, y: -cfg.depth, color: new THREE.Color(palette().void) },
    ]),
    skirtMaterial
  );
  artGroup.add(mesh);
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

function addShadowCatcher(outerW, outerH) {
  shadowMaterial.opacity = CONFIG.env.shadowOpacity;
  const mesh = new THREE.Mesh(unitPlane, shadowMaterial);
  mesh.scale.set(outerW * 2, 1, outerH * 2);
  mesh.position.y = Y_SHADOW;
  mesh.receiveShadow = true;
  mesh.renderOrder = -1;
  artGroup.add(mesh);
}

// ── 기둥 ──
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
  pillarRingMaterial.color.set(palette().trim).multiplyScalar(cfg.ringGlow);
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
//   pillars  기둥 목록 [{ x, z, r }]
export function buildRoomArt(options) {
  clearRoomArt();
  scene.background.set(palette().void);   // 화면 밖(허공)의 색도 바이옴을 따릅니다
  const t = CONFIG.env.tileSize;
  const nx = Math.round(options.w / t);
  const nz = Math.round(options.h / t);
  const halfW = options.w / 2;
  const halfH = options.h / 2;

  placeFloor(nx, nz, options.seed);
  placeBorder(nx, nz);
  addSpill(halfW, halfH);
  addEmblem(options.kind);
  addShadowCatcher(halfW + t, halfH + t);
  addSkirt(halfW + t, halfH + t);
  addPillars(options.pillars);
}
