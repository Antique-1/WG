import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CONFIG } from "./config.js";
import { applyInk, inkSide, inkShadow, inkContact } from "./ink.js";
import { hash01, pickWeighted } from "./utils.js";
import { scene } from "./scene.js";
import { buildLights, brazierSpots, flameColor, edgeColor, braziersLit } from "./lighting.js";
import { envNew, envTexture, matchGain, pillarKit } from "./envlook.js";
import { tileLight, lightShare } from "./floorlight.js";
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
//   바닥 타일    칸마다 타일 하나. 시드로 정해진 종류와 방향.
//                타일의 네 모서리마다 광원(화로, 외곽 띠, 기둥 밑동)에서 받는 빛을 계산해서 타일을 "빛을 받은 색"으로 칠합니다(타일별 조명).
//                타일 안에서는 네 모서리의 색이 부드럽게 이어지고, 이웃한 타일과 모서리를 같이 써서 경계에서도 색이 이어집니다.
//                빛을 받는 타일에는 광원 쪽 변에 가는 밝은 선을 넣고, 줄눈은 어두운 색으로 덧그립니다
//   접지 그림자  벽과 바닥이 만나는 선을 따라 끊기지 않고 도는 가는 어두운 띠. 벽이 바닥에 붙어 서 있는 것처럼 보이게 합니다
//   외곽 타일의 빛  방 가장자리의 타일 줄을 따라 도는 굵은 장식 띠(두 줄의 선 + 되풀이 무늬 + 귀퉁이 사각 장식).
//                 스스로 빛나지 않는 새긴 무늬이고, 빛을 받은 구간에서만 무늬가 조명색으로 드러납니다.
//   바닥등       벽 밑동에 붙은 낮은 돌 블록. 방 안쪽을 향한 틈에서 빛이 나와 띠의 무늬와 바닥을 비춥니다(겉모습뿐이고 충돌은 없습니다)
//                 디렉터가 "유지하는 요소"로 정한 것입니다. 벽이나 다른 작업을 하다가 빼지 않습니다
//   가운데 문양  방 종류별 그림을 바이옴의 trim 색으로
//   그림자 받이  바닥은 조명을 받지 않는 재질이라, 그림자만 그리는 투명한 판을 한 장 덮음
//   벽           뒤쪽·좌우는 높게, 앞쪽(카메라 쪽)은 낮은 턱. 안쪽 면은 일직선. 뒤쪽 벽의 문 자리는 뚫고 문틀을 세움
//   방 안 기둥   바이옴의 wall 색. 윗면이 얕은 그릇 모양이고(그 안의 불꽃은 lighting.js가 놓습니다) 윗부분이 조명색으로 물듭니다.
//                방의 주 광원이라 주변 바닥 타일이 빛을 크게 받습니다(타일별 조명)
//
// 환경 재질(디렉터, 2026-12-02. G-4단계. envlook.js의 envNew()가 켜져 있을 때: 탑의 방과 보스 방): 같은 구조에 겉면만 바꿔 그립니다
//   바닥 타일    임시 무늬 대신 돌판 텍스처(env.floor.tiles의 texture). 색 = 텍스처 × 타일별 조명의 색. 텍스처에 틈이 그려져 있어 줄눈은 덧그리지 않습니다(floor.textureSeams)
//   벽           뒤쪽·좌우 벽에 석재 텍스처(env.wall.texture)를 입히고, 꼭대기에 벽면보다 튀어나온 가로판을 얹습니다(wall.cap. 전체 높이는 그대로). 앞쪽 턱과 문틀은 그대로
//   방 안 기둥   원기둥 대신 화로 기둥 모델(env.pillar.model). 돌은 조명을 받는 재질 + 텍스처, 홈과 불씨 판은 조명색으로 빛나는 재질. 접지 그림자는 네모
// 로비와 정비소는 언제나 예전 것입니다(재배치 예정이라 건드리지 않습니다)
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
const Y_TILE_EDGE = 0.0008;  // 빛을 받는 타일의 밝은 모서리 선
const Y_SEAM = 0.0012;       // 줄눈(타일 사이의 틈)
const Y_CONTACT = 0.004;     // 접지 그림자
const Y_EDGE_BASE = 0.002;   // 외곽 장식 띠의 바탕(접지 그림자와 빛 번짐이 그 위에 얹힙니다)
const Y_EDGE_SPILL = 0.0045; // 바닥등에서 방 안쪽으로 퍼지는 빛
const Y_EDGE_LINE = 0.006;   // 외곽 장식 띠의 무늬와 선
const Y_EMBLEM = 0.012;
const Y_SHADOW = 0.02;

// 위를 보고 누운 1×1 판. 타일, 문양, 그림자 받이가 크기만 바꿔 같이 씁니다
const unitPlane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

function palette() {
  return CONFIG.env.biomes[CONFIG.env.biome];
}

// 지금 방의 문 크기. 보통은 CONFIG.env.door이고, 방을 만드는 쪽이 따로 준 값이 있으면 그것을 씁니다(로비의 보스 문 = 대문)
function doorSize() {
  return floorInfo && floorInfo.door ? floorInfo.door : CONFIG.env.door;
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

// 타일 재질을 만듭니다. 보통의 "조명을 받지 않는 재질"에, 타일마다 네 모서리의 색을 받아 타일 안에서 부드럽게 이어 곱하는 처리를 덧붙입니다.
// (타일별 조명: 타일 한 장의 색을 하나로 정하면 타일 단위로 뚝뚝 끊어져 보여서, 모서리마다 색을 주고 그 사이를 잇습니다)
//   타일마다 받는 값(placeTiles가 도형에 붙입니다): tileCenter 타일의 가운데, tileC00 ~ tileC11 네 모서리의 색
//   모서리의 이름: 첫 숫자는 가로(0 = 왼쪽, 1 = 오른쪽), 둘째 숫자는 세로(0 = 뒤쪽, 1 = 앞쪽)
// 타일이 90도씩 돌려 놓여 있어도 되도록, 모서리는 타일의 그림이 아니라 방의 방향(가로 x, 세로 z)을 기준으로 잡습니다
function tileMaterial(map) {
  const material = new THREE.MeshBasicMaterial({ map: map });
  material.onBeforeCompile = function (shader) {
    shader.uniforms.tileSize = { value: CONFIG.env.tileSize };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", [
        "#include <common>",
        "uniform float tileSize;",
        "attribute vec2 tileCenter;",
        "attribute vec3 tileC00;",
        "attribute vec3 tileC10;",
        "attribute vec3 tileC01;",
        "attribute vec3 tileC11;",
        "varying vec2 vTileAt;",
        "varying vec3 vTileC00;",
        "varying vec3 vTileC10;",
        "varying vec3 vTileC01;",
        "varying vec3 vTileC11;",
      ].join("\n"))
      .replace("#include <begin_vertex>", [
        "#include <begin_vertex>",
        "#ifdef USE_INSTANCING",
        "  vec4 tilePlaced = instanceMatrix * vec4(transformed, 1.0);",
        "#else",
        "  vec4 tilePlaced = vec4(transformed, 1.0);",
        "#endif",
        // 타일 안에서의 자리(0 ~ 1): 가로는 x, 세로는 z
        "vTileAt = clamp((tilePlaced.xz - tileCenter) / tileSize + 0.5, 0.0, 1.0);",
        "vTileC00 = tileC00;",
        "vTileC10 = tileC10;",
        "vTileC01 = tileC01;",
        "vTileC11 = tileC11;",
      ].join("\n"));
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", [
        "#include <common>",
        "varying vec2 vTileAt;",
        "varying vec3 vTileC00;",
        "varying vec3 vTileC10;",
        "varying vec3 vTileC01;",
        "varying vec3 vTileC11;",
      ].join("\n"))
      .replace("#include <color_fragment>", [
        "#include <color_fragment>",
        // 네 모서리의 색을 타일 안에서의 자리에 따라 섞어 곱합니다
        "diffuseColor.rgb *= mix(mix(vTileC00, vTileC10, vTileAt.x), mix(vTileC01, vTileC11, vTileAt.x), vTileAt.y);",
      ].join("\n"));
  };
  // 같은 처리를 한 재질끼리만 셰이더를 같이 쓰게 하는 이름표
  material.customProgramCacheKey = function () { return "tile-corners"; };
  return material;
}

function tempFloorKit(id) {
  return [{
    geometry: unitPlane, matrix: tileScale(),
    material: tileMaterial(tileTexture(id)),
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
      material: tileMaterial(src.map),
      tint: tint, authored: !match,
    });
  });
  releaseModel(copy);
  return parts;
}

// 지금 방이 쓰는 타일 목록: 새 환경 재질이면 텍스처 타일(env.floor.tiles), 아니면 예전의 임시 무늬 타일(oldTiles)
function floorTiles() {
  const cfg = CONFIG.env.floor;
  return envNew() ? cfg.tiles : cfg.oldTiles;
}

// 텍스처 타일의 킷(2026-12-02. G-4단계): 판 한 장에 돌판 그림을 입힙니다. 그림은 무채색이고 색은 타일별 조명이 곱합니다(tileMaterial).
// 그림의 평균 밝기로 나눠 둬서(envlook.js의 matchGain) 타일의 평균 색이 임시 무늬 타일일 때와 같습니다.
//   textureMatch "each" = 타일마다 제 평균으로 / "room" = 네 그림을 가중치로 평균한 값 하나로(금과 얼룩이 있는 타일이 그만큼 어둡게)
//   그림의 폴더와 평균 밝기, 밝기 보정은 돌결 세기(floor.grain → floor.grains. 디렉터가 60%로 확정, 2026-12-04)의 것입니다: (그전에는) 개발자 모드의 "바닥 돌결"이 바꾸면 네 종의 그림이 한꺼번에 바뀝니다
function textureKit(tile) {
  const cfg = CONFIG.env.floor;
  const grain = cfg.grains[cfg.grain];
  let mean = grain.means[tile.id] || 1;
  if (cfg.textureMatch === "room") {
    let sum = 0;
    let weight = 0;
    for (const each of cfg.tiles) {
      if (!each.file) continue;
      sum += (grain.means[each.id] || 1) * each.weight;
      weight += each.weight;
    }
    if (weight > 0) mean = sum / weight;
  }
  const gain = matchGain(mean) * grain.level;
  return [{
    geometry: unitPlane, matrix: tileScale(),
    material: tileMaterial(envTexture(grain.folder + tile.file)),
    tint: new THREE.Color(gain, gain, gain), authored: false,
  }];
}

// 타일의 킷을 돌려줍니다. 모델이 등록돼 있고 다 불러졌으면 모델로, 아니면 임시 도형으로.
// 모델을 아직 못 부른 동안에는 임시 도형이 나오고, 다 불러진 뒤에 만드는 방부터 모델로 바뀝니다
function getKit(tile) {
  if (tile.file && envNew()) {
    const key = "texture:" + CONFIG.env.floor.grain + ":" + tile.file + ":" + CONFIG.env.floor.textureMatch;
    if (!kits[key]) kits[key] = textureKit(tile);
    return kits[key];
  }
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

// 지금 방의 바닥 정보. 타일별 조명을 다시 계산할 때(refreshFloorLight) 씁니다
let floorCells = [];        // 칸마다 { ix, iz, x, z, value, authored, meshes: [인스턴스 묶음], index: 묶음 안에서의 번호 }
let floorInfo = null;       // { halfW, halfH, doorXs, pillars, kind, seed, nx, nz }
let floorEdgeMesh = null;   // 빛을 받는 타일의 밝은 모서리 선(조명을 다시 계산하면 새로 만듭니다)

// 타일마다 따로 주는 값들의 이름과 칸 수(tileMaterial의 셰이더가 받는 것과 같아야 합니다)
const TILE_ATTRIBUTES = [["tileCenter", 2], ["tileC00", 3], ["tileC10", 3], ["tileC01", 3], ["tileC11", 3]];

// 킷 하나를 여러 자리에 놓습니다. spots: [{ x, z, turn, meshes }]
//   turn  90도 단위로 돌린 횟수(위에서 봤을 때 반시계 방향). 타일의 색은 여기서 정하지 않고 lightFloor가 칠합니다
function placeTiles(parts, spots) {
  if (spots.length === 0) return;
  for (const part of parts) {
    part.material.color.copy(part.tint);
    // 타일마다 따로 주는 값(네 모서리의 색 등)은 도형에 붙여야 해서, 이 방에서만 쓰는 도형을 하나 만듭니다.
    // 꼭짓점 자료는 킷의 도형 것을 그대로 가리키게 해서 복사하지 않습니다
    const geometry = new THREE.BufferGeometry();
    geometry.index = part.geometry.index;
    for (const name in part.geometry.attributes) geometry.setAttribute(name, part.geometry.attributes[name]);
    for (const item of TILE_ATTRIBUTES) {
      geometry.setAttribute(item[0], new THREE.InstancedBufferAttribute(new Float32Array(spots.length * item[1]), item[1]));
    }
    roomGeometries.push(geometry);

    const mesh = new THREE.InstancedMesh(geometry, part.material, spots.length);
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      cellMatrix.makeRotationY(s.turn * Math.PI / 2).setPosition(s.x, 0, s.z);
      mesh.setMatrixAt(i, partMatrix.multiplyMatrices(cellMatrix, part.matrix));
      geometry.attributes.tileCenter.setXY(i, s.x, s.z);
      s.meshes.push(mesh);
      s.index = i;
    }
    artGroup.add(mesh);
  }
}

// 바닥 타일: 가로 nx칸 × 세로 nz칸. 칸마다 종류, 방향, 명도를 시드와 칸 번호로 정합니다
function placeFloor(nx, nz, seed) {
  const env = CONFIG.env;
  const cfg = env.floor;
  const t = env.tileSize;
  const tiles = floorTiles();
  const bases = tiles.filter(function (tile) { return !tile.variant; });
  const variants = tiles.filter(function (tile) { return tile.variant; });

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
  for (const tile of tiles) total += tile.weight;
  for (const tile of variants) variantTotal += tile.weight;
  const want = total > 0 ? (variantTotal / total) * cells.length : 0;
  const scale = edgeSum > 0 && bases.length > 0 ? want / edgeSum : 0;

  const floorValue = valueOf(palette().floor);
  const spotsByTile = new Map();   // 타일 → 놓을 자리들
  floorCells = [];
  for (const cell of cells) {
    // hash01의 마지막 숫자는 "같은 칸에서 서로 다른 용도의 값"을 얻기 위한 번호입니다
    const isVariant = variants.length > 0 && (bases.length === 0 || hash01(seed, cell.ix, cell.iz, 1) < cell.edge * scale);
    const tile = pickWeighted(isVariant ? variants : bases, hash01(seed, cell.ix, cell.iz, 2));
    if (!spotsByTile.has(tile)) spotsByTile.set(tile, []);
    const spot = {
      ix: cell.ix, iz: cell.iz,
      x: (cell.ix - cx) * t,
      z: (cell.iz - cz) * t,
      turn: Math.floor(hash01(seed, cell.ix, cell.iz, 3) * 4),
      // 명도: 타일마다 아주 조금씩 다르게(타일의 개성은 작은 차이로만 둡니다)
      value: floorValue + (hash01(seed, cell.ix, cell.iz, 4) * 2 - 1) * cfg.valueJitter,
      authored: false,
      meshes: [],
      index: 0,
    };
    spotsByTile.get(tile).push(spot);
    floorCells.push(spot);
  }

  for (const [tile, spots] of spotsByTile) {
    const parts = getKit(tile);
    for (const s of spots) s.authored = parts[0].authored;
    placeTiles(parts, spots);
  }

  // 줄눈: 텍스처 타일에는 타일 사이의 틈이 이미 그려져 있어서 덧그리지 않습니다(floor.textureSeams. 임시값). 임시 무늬 타일에는 그전처럼 그립니다
  if (!envNew() || cfg.textureSeams) addSeams(nx, nz);
  lightFloor();
}

// ── 타일별 조명 ──
// 바닥 타일을 "빛을 받은 색"으로 칠합니다. 계산은 floorlight.js, 수치는 CONFIG.env.floorLight
//   타일의 네 모서리(이웃한 타일과 같이 쓰는 점)마다 받는 빛을 계산해 색을 정하고, 타일 안에서는 그 넷을 부드럽게 잇습니다(tileMaterial).
//   그래서 타일의 경계에서 색이 끊기지 않습니다. tileStep을 올리면 타일마다 "가운데에서 받은 빛의 색" 쪽으로 당겨져 타일 단위로 끊어집니다
const tileEdgeMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
const seamMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });

// 두 색을 "화면에 보이는 값" 기준으로 섞습니다(t = 0이면 a, 1이면 b)
function mixSeen(a, b, t) {
  const p = a.clone().convertLinearToSRGB();
  const q = b.clone().convertLinearToSRGB();
  return new THREE.Color().setRGB(p.r + (q.r - p.r) * t, p.g + (q.g - p.g) * t, p.b + (q.b - p.b) * t, THREE.SRGBColorSpace);
}

// 지금 방의 광원 목록(바닥 타일의 조명 계산용). 종류별 세기와 닿는 거리는 CONFIG.env.floorLight
//   기둥 위의 불꽃: 기둥의 자리(가장 강한 광원) / 화로: 벽과 바닥이 만나는 선 위의 점 / 외곽 띠: 띠의 가운데를 따라 방을 한 바퀴 도는 선
function floorSources() {
  const cfg = CONFIG.env.floorLight;
  const t = CONFIG.env.tileSize;
  const info = floorInfo;
  const sources = [];
  // (화로가 꺼져 있는 동안에는 바닥을 비추지 않습니다. 탑의 방은 방을 끝내야 화로가 켜집니다. lighting.js의 setBraziers)
  for (const x of braziersLit() ? brazierSpots(info.neck ? info.neck.halfW : info.halfW, info.doorXs, doorSize()) : []) {
    sources.push({ kind: "torch", type: "point", x: x, z: -info.halfH, power: cfg.torch.power, range: cfg.torch.range * t });
  }
  for (const p of info.pillars) {
    sources.push({ kind: "pillar", type: "point", x: p.x, z: p.z, power: cfg.pillar.power, range: cfg.pillar.range * t });
  }
  // 바닥등: 벽 쪽에서 방 안쪽으로만 비춥니다
  for (const lamp of lampSpots()) {
    sources.push({
      kind: "lamp", type: "point", x: lamp.x, z: lamp.z, facing: [lamp.fx, lamp.fz],
      power: cfg.lamp.power, range: cfg.lamp.range * t, focus: cfg.lamp.focus,
    });
  }
  // 방을 만드는 쪽이 덧붙인 광원(로비의 시설: 환전소의 그릇, 상인의 등). 탑의 방에는 없습니다
  for (const light of info.extraLights) {
    sources.push({ kind: "extra", type: "point", x: light.x, z: light.z, power: light.power, range: light.range * t });
  }
  // 방 전체에 고르게 깔린 기본 밝기(로비). 0이면 넣지 않습니다
  if (info.baseLight > 0) sources.push({ kind: "base", type: "ambient", power: info.baseLight });
  return sources;
}

// 지금 방의 바닥등 자리들: [{ x, z 벽과 바닥이 만나는 선 위의 점, fx, fz 방 안쪽을 향한 방향 }]. 한 번 구하면 방이 바뀔 때까지 그대로 씁니다.
// 벽마다 CONFIG의 counts에 적힌 개수만큼 놓습니다. 벽을 그 개수로 똑같이 나눠 칸의 한가운데에 하나씩 놓으므로
// 방 크기가 달라져도 고르게 놓이고 귀퉁이에는 놓이지 않습니다. 뒤쪽 벽에서는 문 앞에 걸리는 자리를 뺍니다
function lampSpots() {
  if (!floorInfo) return [];
  if (floorInfo.lamps) return floorInfo.lamps;
  if (floorInfo.lampList) {
    floorInfo.lamps = floorInfo.lampList;   // 방을 만드는 쪽이 자리를 직접 정해 준 경우(로비: 벽의 모양이 네모가 아니라서)
    return floorInfo.lamps;
  }
  const cfg = CONFIG.env.floorLamp;
  const counts = floorInfo.lampCounts || cfg.counts;   // 벽마다의 개수. 방을 만드는 쪽이 따로 주면 그것(로비)
  const lamps = [];
  floorInfo.lamps = lamps;
  const halfW = floorInfo.halfW;
  const halfH = floorInfo.halfH;
  // 길이가 half × 2인 벽을 count칸으로 나눈 칸의 한가운데들(가운데가 0인 좌표)
  const divide = function (half, count) {
    const list = [];
    for (let i = 0; i < count; i++) list.push(-half + half * 2 * (i + 0.5) / count);
    return list;
  };
  for (const x of divide(halfW, counts.back)) {
    const atDoor = floorInfo.doorXs.some(function (doorX) { return Math.abs(x - doorX) < cfg.doorClear; });
    if (!atDoor) lamps.push({ x: x, z: -halfH, fx: 0, fz: 1 });
  }
  for (const x of divide(halfW, counts.front)) lamps.push({ x: x, z: halfH, fx: 0, fz: -1 });
  for (const z of divide(halfH, counts.side)) {
    lamps.push({ x: -halfW, z: z, fx: 1, fz: 0 });
    lamps.push({ x: halfW, z: z, fx: -1, fz: 0 });
  }
  return lamps;
}

// 빛을 share(0 ~ 1)만큼 받은 바닥의 색을 돌려주는 함수를 만듭니다: 바이옴의 세 색을 차례로 잇습니다.
//   0 = shadowColor(빛이 닿지 않는 곳) → floorAt = floor(기본 바닥색) → 1 = litColor(빛을 가장 많이 받은 곳)
// 바닥색에서 조명색으로 곧게 섞는 것과 달리 밝기와 함께 색상도 옮겨 갑니다(shadowColor나 litColor가 없는 바이옴은 기본 바닥색을 대신 씁니다).
// 바닥 타일(lightFloor)과 외곽 띠의 바탕(paintEdgeBase)이 같이 씁니다
function floorRamp() {
  const cfg = CONFIG.env.floorLight;
  const floorLinear = new THREE.Color(palette().floor);
  const shadowColor = new THREE.Color(palette().shadowColor !== undefined ? palette().shadowColor : palette().floor);
  const litColor = new THREE.Color(palette().litColor !== undefined ? palette().litColor : palette().floor);
  const floorAt = Math.max(0.001, Math.min(0.999, cfg.floorAt));
  return function (share) {
    if (share <= floorAt) return mixSeen(shadowColor, floorLinear, Math.max(0, share) / floorAt);
    return mixSeen(floorLinear, litColor, Math.min(1, (share - floorAt) / (1 - floorAt)));
  };
}

// 바닥의 색을 칠하고, 빛을 받는 타일의 밝은 모서리 선을 새로 만듭니다.
// 방을 만들 때 한 번, 그리고 광원의 상태가 바뀔 때(refreshFloorLight)만 부릅니다
function lightFloor() {
  if (!floorInfo) return;
  const cfg = CONFIG.env.floorLight;
  const t = CONFIG.env.tileSize;
  const nx = floorInfo.nx;
  const nz = floorInfo.nz;
  const sources = floorSources();
  const light = new THREE.Color(palette().lightColor);
  const floorLinear = new THREE.Color(palette().floor);
  const floorValue = valueOf(palette().floor);
  const step = Math.max(0, Math.min(1, cfg.tileStep));

  // 자리 (x, z)가 받는 빛의 비율(0 ~ 1)과, 가장 많이 비추는 광원 쪽 방향
  const lightAt = function (x, z) {
    const got = tileLight(x, z, sources, cfg.falloff);
    return { share: lightShare(got.amount, cfg.cap, cfg.steps), dirX: got.dirX, dirZ: got.dirZ };
  };
  // 빛을 share만큼 받은 바닥의 색(shadowColor → floor → litColor)
  const colorOf = floorRamp();

  // 모서리(격자의 교차점)마다의 색. 가로 nx + 1개 × 세로 nz + 1개
  const cornerColors = [];
  for (let iz = 0; iz <= nz; iz++) {
    for (let ix = 0; ix <= nx; ix++) {
      cornerColors.push(colorOf(lightAt(-floorInfo.halfW + ix * t, -floorInfo.halfH + iz * t).share));
    }
  }
  const cornerAt = function (ix, iz) { return cornerColors[iz * (nx + 1) + ix]; };

  const half = t / 2 - cfg.seam.width / 2;   // 타일의 가운데에서 줄눈 안쪽 가장자리까지
  const positions = [];
  const colors = [];
  const indices = [];
  const edgeQuad = function (x0, x1, z0, z1, color) {
    const start = positions.length / 3;
    positions.push(x0, Y_TILE_EDGE, z0, x1, Y_TILE_EDGE, z0, x1, Y_TILE_EDGE, z1, x0, Y_TILE_EDGE, z1);
    for (let i = 0; i < 4; i++) colors.push(color.r, color.g, color.b);
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  };

  const touched = new Set();
  const mixed = new THREE.Color();
  const tint = new THREE.Color();
  for (const cell of floorCells) {
    const center = lightAt(cell.x, cell.z);
    cell.share = center.share;            // 이 타일이 받은 빛(brightTiles가 씁니다)
    const flat = colorOf(center.share);   // 타일 단위로 끊어지는 방식에서의 이 타일의 색
    // 타일의 개성: 타일마다의 작은 명도 차이를 타일 전체에 곱합니다(화면에 보이는 비율을 계산용 값으로 바꿔서)
    const scale = toLinear(Math.max(0, cell.value)) / toLinear(floorValue);
    const corners = [
      ["tileC00", cornerAt(cell.ix, cell.iz)], ["tileC10", cornerAt(cell.ix + 1, cell.iz)],
      ["tileC01", cornerAt(cell.ix, cell.iz + 1)], ["tileC11", cornerAt(cell.ix + 1, cell.iz + 1)],
    ];
    for (const mesh of cell.meshes) {
      for (const corner of corners) {
        // 모서리의 색을 tileStep만큼 "이 타일의 색" 쪽으로 당깁니다(0이면 이웃과 이어지고, 1이면 타일 전체가 한 색)
        mixed.copy(corner[1]).lerp(flat, step).multiplyScalar(scale);
        // 모델의 그림을 만든 그대로 보여 주는 타일(authored)은 색을 통째로 칠하지 않고 "기본 바닥색에 대한 비율"만 곱합니다
        if (cell.authored) {
          mixed.setRGB(mixed.r / Math.max(1e-4, floorLinear.r), mixed.g / Math.max(1e-4, floorLinear.g), mixed.b / Math.max(1e-4, floorLinear.b));
        }
        mesh.geometry.attributes[corner[0]].setXYZ(cell.index, mixed.r, mixed.g, mixed.b);
      }
      touched.add(mesh);
    }

    // 밝은 모서리 선: 가장 많이 비추는 광원을 향한 변의 안쪽(줄눈 바로 안)에 가는 선. 광원이 비스듬히 있으면 두 변에 넣습니다
    if (center.share > cfg.edge.minLight && cfg.edge.width > 0) {
      const edgeColor = mixSeen(tint.copy(flat).multiplyScalar(scale), light, cfg.edge.mix * center.share);
      const ax = Math.abs(center.dirX);
      const az = Math.abs(center.dirZ);
      if (ax > 0 && ax >= az * 0.5) {
        const sx = center.dirX < 0 ? -1 : 1;
        const xa = cell.x + sx * (half - cfg.edge.width);
        const xb = cell.x + sx * half;
        edgeQuad(Math.min(xa, xb), Math.max(xa, xb), cell.z - half, cell.z + half, edgeColor);
      }
      if (az > 0 && az >= ax * 0.5) {
        const sz = center.dirZ < 0 ? -1 : 1;
        const za = cell.z + sz * (half - cfg.edge.width);
        const zb = cell.z + sz * half;
        edgeQuad(cell.x - half, cell.x + half, Math.min(za, zb), Math.max(za, zb), edgeColor);
      }
    }
  }
  for (const mesh of touched) {
    for (const item of TILE_ATTRIBUTES) mesh.geometry.attributes[item[0]].needsUpdate = true;
  }

  // 모서리 선은 통째로 새로 만듭니다(그전 것은 치웁니다)
  if (floorEdgeMesh) {
    artGroup.remove(floorEdgeMesh);
    floorEdgeMesh.geometry.dispose();
    floorEdgeMesh = null;
  }
  if (indices.length > 0) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    floorEdgeMesh = new THREE.Mesh(geometry, tileEdgeMaterial);
    artGroup.add(floorEdgeMesh);
  }
}

// 광원의 상태가 바뀌었을 때 바닥 타일의 조명을 다시 계산합니다(room.js가 문을 열 때 부릅니다).
// 외곽 띠의 바탕도 바닥과 같은 빛을 받으므로 같이 다시 칠합니다
export function refreshFloorLight() {
  lightFloor();
  paintEdgeBase();
}

// 디버그: 빛을 가장 많이 받은 타일부터 count개의 자리 [{ x, z, share }]를 돌려줍니다. 기둥이 선 자리와 방의 맨 가장자리 줄은 뺍니다.
// debugview.js가 가독성 확인용 물체를 놓을 자리를 찾는 데 씁니다
export function brightTiles(count) {
  if (!floorInfo) return [];
  const t = CONFIG.env.tileSize;
  const free = floorCells.filter(function (cell) {
    if (Math.abs(cell.x) > floorInfo.halfW - t || Math.abs(cell.z) > floorInfo.halfH - t) return false;
    return !floorInfo.pillars.some(function (p) { return Math.hypot(p.x - cell.x, p.z - cell.z) < p.r + 1.3; });
  });
  free.sort(function (a, b) { return (b.share || 0) - (a.share || 0); });
  return free.slice(0, count).map(function (cell) { return { x: cell.x, z: cell.z, share: cell.share || 0 }; });
}

// 디버그: 타일 단위로 끊어지는 정도(tileStep)를 CONFIG의 tileStepDebug에 적힌 값들로 차례로 바꾸고 바닥을 다시 칠합니다.
// 바뀐 값을 돌려줍니다. main.js가 T 키에 걸어 둡니다(값을 견줘 보는 용도. 새로 고치면 CONFIG에 적힌 값으로 돌아갑니다)
export function cycleTileStep() {
  const cfg = CONFIG.env.floorLight;
  const values = cfg.tileStepDebug;
  let next = 0;
  for (let i = 0; i < values.length; i++) {
    if (Math.abs(values[i] - cfg.tileStep) < 1e-6) next = (i + 1) % values.length;
  }
  cfg.tileStep = values[next];
  lightFloor();
  return cfg.tileStep;
}

// 줄눈: 타일 사이의 틈을 어두운 색으로 덧그립니다. 타일이 빛을 받아 밝아져도 틈은 어두운 채로 남습니다
function addSeams(nx, nz) {
  const cfg = CONFIG.env.floorLight.seam;
  if (cfg.width <= 0) return;
  const t = CONFIG.env.tileSize;
  const hw = nx * t / 2;
  const hh = nz * t / 2;
  const w = cfg.width / 2;
  const positions = [];
  const indices = [];
  const quad = function (x0, x1, z0, z1) {
    const start = positions.length / 3;
    positions.push(x0, Y_SEAM, z0, x1, Y_SEAM, z0, x1, Y_SEAM, z1, x0, Y_SEAM, z1);
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  };
  for (let i = 0; i <= nx; i++) quad(-hw + i * t - w, -hw + i * t + w, -hh, hh);
  for (let i = 0; i <= nz; i++) quad(-hw, hw, -hh + i * t - w, -hh + i * t + w);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  roomGeometries.push(geometry);
  // 가장 어두운 타일(shadowColor)보다도 어두워야 틈으로 보이므로 그 색을 기준으로 잡습니다
  seamMaterial.color.copy(shade(palette().shadowColor !== undefined ? palette().shadowColor : palette().floor, cfg.shade));
  artGroup.add(new THREE.Mesh(geometry, seamMaterial));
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
// 텍스처를 입히는 벽(새 환경 재질의 뒤쪽·좌우 벽과 가로판)과, 그 벽 아랫부분이 받는 빛의 덧판. 그림과 색은 쓸 때 맞춥니다(wallTextured)
const wallTexMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
const wallLightTexMaterial = new THREE.MeshBasicMaterial({
  vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
});

// 벽의 그림을 재질에 입히고 평균 밝기를 맞춥니다(색 = 텍스처 × 꼭짓점의 벽 색. envlook.js의 matchGain)
function wallTextured(material) {
  const cfg = CONFIG.env.wall;
  const map = envTexture(cfg.texture, true);
  if (material.map !== map) {
    material.map = map;
    material.needsUpdate = true;
  }
  material.color.setScalar(matchGain(cfg.textureMean) * cfg.textureLevel);
  return material;
}

// 상자 여러 개를 도형 하나에 모읍니다(벽 전체를 그리기 명령 한 번으로 그리기 위해서).
// 면마다 색을 따로 줍니다: 윗면은 top, 옆면 네 개는 side. 바닥 면은 보이지 않으므로 만들지 않습니다.
// 그림의 자리(uv)도 같이 넣습니다(2026-12-02. 벽의 텍스처용. 그림을 입히지 않는 재질은 쓰지 않습니다): 방의 좌표를 그대로 써서
// 그림 한 장이 wall.textureSize칸을 덮게 되풀이합니다. 윗면은 (x, z), 앞뒤를 보는 면은 (x, 높이), 좌우를 보는 면은 (z, 높이).
// 벽끼리 좌표를 같이 쓰므로 이어 붙인 벽과 그 위의 덧판(addWallLight)의 그림이 어긋나지 않습니다
function makeBoxes() {
  return { positions: [], colors: [], uvs: [], indices: [] };
}

// 네모 면 하나를 넣습니다. corners: 네 점 [x, y, z], color: 면의 색, axes: 그림의 가로·세로로 쓸 좌표의 번호(0 = x, 1 = y, 2 = z)
function pushFace(boxes, corners, color, axes) {
  const size = CONFIG.env.wall.textureSize;
  const start = boxes.positions.length / 3;
  for (const c of corners) {
    boxes.positions.push(c[0], c[1], c[2]);
    boxes.colors.push(color.r, color.g, color.b);
    boxes.uvs.push(c[axes[0]] / size, c[axes[1]] / size);
  }
  boxes.indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
}

function addBox(boxes, x0, x1, y0, y1, z0, z1, top, side) {
  if (x1 <= x0 || y1 <= y0 || z1 <= z0) return;
  pushFace(boxes, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], top, [0, 2]);    // 윗면
  pushFace(boxes, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], side, [0, 1]);   // 카메라 쪽(+Z)
  pushFace(boxes, [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], side, [0, 1]);   // 뒤쪽(-Z)
  pushFace(boxes, [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], side, [2, 1]);   // 오른쪽(+X)
  pushFace(boxes, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], side, [2, 1]);   // 왼쪽(-X)
}

// 좌우 벽 하나: 안쪽 면이 기운 벽. 단면은 사다리꼴이고 앞뒤(Z)로 길게 뻗습니다.
//   sign   왼쪽 벽은 -1, 오른쪽 벽은 +1
//   face   안쪽 면이 바닥과 만나는 선까지의 거리 / lean 위로 가면서 바깥으로 기우는 길이 / thick 윗면의 폭
function addSideWall(boxes, sign, face, lean, thick, height, z0, z1, top, side) {
  const a = sign * face;                    // 안쪽 면의 아래
  const b = sign * (face + lean);           // 안쪽 면의 위 = 윗면의 안쪽 끝
  const c = sign * (face + lean + thick);   // 바깥 면
  pushFace(boxes, [[b, height, z0], [c, height, z0], [c, height, z1], [b, height, z1]], top, [0, 2]);    // 윗면
  pushFace(boxes, [[a, 0, z0], [a, 0, z1], [b, height, z1], [b, height, z0]], side, [2, 1]);             // 기운 안쪽 면
  pushFace(boxes, [[c, 0, z0], [c, 0, z1], [c, height, z1], [c, height, z0]], side, [2, 1]);             // 바깥 면
  pushFace(boxes, [[a, 0, z1], [c, 0, z1], [c, height, z1], [b, height, z1]], side, [0, 1]);             // 카메라 쪽 단면
  pushFace(boxes, [[a, 0, z0], [c, 0, z0], [c, height, z0], [b, height, z0]], side, [0, 1]);             // 뒤쪽 단면
}

function boxesToGeometry(boxes) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(boxes.positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(boxes.colors, 3));
  if (boxes.uvs.length > 0) geometry.setAttribute("uv", new THREE.Float32BufferAttribute(boxes.uvs, 2));
  geometry.setIndex(boxes.indices);
  roomGeometries.push(geometry);
  return geometry;
}

function boxesToMesh(boxes, material) {
  return new THREE.Mesh(boxesToGeometry(boxes), material || wallMaterial);
}

// ── 외곽 타일의 빛 ──
// 유지하는 요소입니다(docs/ART_DIRECTION.md). 이렇게 그립니다
//   1) 장식 띠: 벽에서 조금 떨어져 가장자리 타일 줄을 따라 한 바퀴 도는 굵은 띠. 기본 상태는 돌에 새긴 무늬입니다.
//      바탕은 그 자리의 바닥보다 조금 어두운 색(바닥 타일과 같은 빛을 받습니다. 2026-11-22. 그전에는 고정된 단색),
//      그 위의 무늬(두 줄의 선, 되풀이 무늬, 귀퉁이 사각 장식)는 바탕보다 조금 밝은 탁한 색(빛나지 않음).
//      무늬는 patterns.js가 코드로 그린 그림이고, 어떤 무늬를 쓸지는 바이옴 정의의 edgePattern에 있습니다
//   2) 은은한 빛: 광원(기둥, 화로)에 가까운 구간에서만 같은 무늬를 조명색으로 한 번 더 얹습니다.
//      세기는 그 자리가 광원에서 받는 빛(바닥 타일의 조명과 같은 계산)에 비례하므로, 광원에서 멀어지면 저절로 꺼집니다.
//      띠 전체가 고르게 빛나지 않습니다. 블룸도 걸지 않습니다
// 벽과 문의 도형은 건드리지 않습니다
const edgeBaseMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
// 무늬용 재질. 검은 바탕에 흰 무늬인 그림을 "색을 더하는 방식"으로 얹으므로 흰 곳에만 재질의 색이 얹힙니다.
// 꼭짓점마다 밝기(0 ~ 1)를 줄 수 있어서 빛나는 정도를 자리마다 다르게 할 수 있습니다
function makePatternMaterial() {
  return new THREE.MeshBasicMaterial({
    vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
}
// 새긴 무늬(변, 귀퉁이)와 광원 가까이에서의 빛(변, 귀퉁이)
const edgeMaterials = {
  straight: makePatternMaterial(), corner: makePatternMaterial(),
  straightGlow: makePatternMaterial(), cornerGlow: makePatternMaterial(),
};

// 그림을 입힐 네모 판들을 도형 하나로 만듭니다(높이는 y로 같습니다).
// quads: [{ corners: [[x, z] × 4], uvs: [[u, v] × 4], shades: [밝기 × 4] (없으면 전부 1) }]
function texturedQuads(quads, y) {
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];
  for (const q of quads) {
    const start = positions.length / 3;
    for (let i = 0; i < 4; i++) {
      positions.push(q.corners[i][0], y, q.corners[i][1]);
      uvs.push(q.uvs[i][0], q.uvs[i][1]);
      const s = q.shades ? q.shades[i] : 1;
      colors.push(s, s, s);
    }
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  roomGeometries.push(geometry);
  return geometry;
}

// 자리 (x, z)가 받는 빛의 비율(0 ~ 1)을 돌려주는 함수를 만듭니다. 바닥 타일의 조명과 같은 계산입니다.
//   forWall이 true면 벽 아랫부분용: 바닥등의 빛이 방 안쪽만이 아니라 사방으로(벽을 타고 옆과 위로) 번지는 것으로 셉니다
// noBase가 true면 방 전체에 깔린 기본 밝기(로비)는 빼고 광원의 빛만 봅니다(외곽 띠의 무늬가 방을 한 바퀴 다 빛나지 않게)
function lightField(forWall, noBase) {
  const cfg = CONFIG.env.floorLight;
  let sources = floorInfo ? floorSources() : [];
  if (noBase) sources = sources.filter(function (s) { return s.kind !== "base"; });
  if (forWall) {
    const glow = CONFIG.env.floorLamp.wallGlow;
    sources = sources.map(function (s) {
      if (s.kind !== "lamp") return s;
      return { kind: "lamp", type: "point", x: s.x, z: s.z, power: s.power * glow, range: s.range };
    });
  }
  return function (x, z) {
    return lightShare(tileLight(x, z, sources, cfg.falloff).amount, cfg.cap, 0);
  };
}

// 외곽 띠의 바탕(디렉터, 2026-11-22): 띠는 바닥에 새긴 무늬이므로 바탕도 그 자리의 바닥 타일과 같은 빛을 받습니다.
// 그전에는 네 변 모두 한 가지 색(바닥색 × baseShade)이라, 빛 받아 밝아진 바닥 사이에서 띠의 바탕만 어두운 줄로 남았습니다.
//   바탕색 = 고정 바탕색과 "그 자리 바닥 타일의 색 × baseShade"를 edgeGlow.baseResponse 비율로 섞은 색(0이면 그전과 같은 고정색)
// 도형은 방을 만들 때 한 번 만들고(addEdgeGlow), 색만 paintEdgeBase가 칠합니다. 타일 조명을 다시 계산할 때(refreshFloorLight) 같이 다시 칠합니다
//   samples  꼭짓점마다 "빛을 재는 자리들"([[x, z], …]). 여러 자리면 그 색들의 평균을 씁니다
let edgeBase = null;   // { geometry, samples }

function paintEdgeBase() {
  if (!edgeBase || !floorInfo) return;
  const cfg = CONFIG.env.edgeGlow;
  const fixed = shade(palette().floor, cfg.baseShade);
  const response = Math.max(0, Math.min(1, cfg.baseResponse || 0));
  const fieldAt = lightField(false);   // 그 자리가 받는 빛(바닥 타일의 조명과 같은 계산: 기둥, 화로, 바닥등)
  const colorOf = floorRamp();
  const colorAt = function (x, z) {
    if (response <= 0) return fixed;
    return mixSeen(fixed, shade(colorOf(fieldAt(x, z)), cfg.baseShade), response);
  };
  const colors = edgeBase.geometry.attributes.color;
  edgeBase.samples.forEach(function (points, index) {
    let r = 0;
    let g = 0;
    let b = 0;
    for (const p of points) {
      const c = colorAt(p[0], p[1]);
      r += c.r;
      g += c.g;
      b += c.b;
    }
    colors.setXYZ(index, r / points.length, g / points.length, b / points.length);
  });
  colors.needsUpdate = true;
}

function addEdgeGlow(halfW, halfH) {
  const cfg = CONFIG.env.edgeGlow;
  const size = cfg.width;
  // 띠가 차지하는 고리: 바깥 가장자리는 벽에서 offset, 안쪽 가장자리는 거기서 width만큼 더 안쪽
  const a = halfW - cfg.offset;      // 바깥 가장자리(가로 절반)
  const c = halfH - cfg.offset;      // 바깥 가장자리(세로 절반)
  const b = a - size;                // 안쪽 가장자리(가로 절반)
  const d = c - size;                // 안쪽 가장자리(세로 절반)
  if (b <= 0 || d <= 0) return;

  // 고정 바탕색: 바닥보다 조금 어두운 색. 바탕이 빛에 반응하지 않을 때(baseResponse 0)의 색이고, 새긴 무늬의 색을 정하는 기준입니다.
  // 실제 바탕은 아래에서 조각으로 만들어 자리마다 받은 빛으로 칠합니다(paintEdgeBase)
  const baseColor = shade(palette().floor, cfg.baseShade);

  const textures = edgeBandTextures(palette().edgePattern);
  const period = cfg.period * textures.stretch;   // 무늬 한 마디의 기준 길이(칸)
  // 무늬가 빛에 반응하는 정도(0 = 새긴 무늬 그대로 ~ 1 = 완전히 조명색): 그 자리의 타일 조명 값 × response
  const fieldAt = lightField(false, true);   // 광원의 빛만(방 전체의 기본 밝기는 뺍니다)
  const lightAt = function (x, z) { return Math.min(1, fieldAt(x, z) * cfg.response); };
  const glowOn = cfg.response > 0;

  // 띠의 변들. along: 변이 뻗은 방향 / outer, inner: 띠의 바깥(벽 쪽)·안쪽 가장자리의 자리 / from, to: 변의 무늬가 놓이는 범위
  // 귀퉁이들. (ox, oz): 벽 쪽 귀퉁이 / (ix, iz): 방 안쪽을 향한 귀퉁이
  const sides = [];
  const cornerSpots = [];
  const neck = floorInfo ? floorInfo.neck : null;
  if (!neck) {
    // 네모난 방(탑의 방): 네 변과 네 귀퉁이
    sides.push({ along: "x", outer: -c, inner: -d, from: -b, to: b });   // 뒤쪽
    sides.push({ along: "x", outer: c, inner: d, from: -b, to: b });     // 앞쪽
    sides.push({ along: "z", outer: -a, inner: -b, from: -d, to: d });   // 왼쪽
    sides.push({ along: "z", outer: a, inner: b, from: -d, to: d });     // 오른쪽
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) cornerSpots.push({ ox: sx * a, oz: sz * c, ix: sx * b, iz: sz * d });
    }
  } else {
    // 뒤쪽이 좁은 통로로 이어지는 방(로비): 띠가 벽을 따라 ㅗ 모양으로 돕니다
    const zn = -halfH + neck.depth;        // 홀의 위쪽 벽(통로가 시작되는 선)
    const na = neck.halfW - cfg.offset;    // 통로의 띠: 바깥 가장자리(가로 절반)
    const nb = na - size;                  // 통로의 띠: 안쪽 가장자리
    const hc = zn + cfg.offset;            // 홀 위쪽 띠: 벽 쪽 가장자리
    const hd = hc + size;                  // 홀 위쪽 띠: 안쪽 가장자리
    sides.push({ along: "x", outer: -c, inner: -d, from: -nb, to: nb });   // 통로의 끝(뒤쪽 벽)
    sides.push({ along: "x", outer: c, inner: d, from: -b, to: b });       // 앞쪽
    for (const sx of [-1, 1]) {
      sides.push({ along: "z", outer: sx * a, inner: sx * b, from: hd, to: d });                              // 홀의 좌우
      sides.push({ along: "x", outer: hc, inner: hd, from: sx < 0 ? -b : na, to: sx < 0 ? -na : b });         // 홀의 위쪽(통로 양옆의 벽 앞)
      sides.push({ along: "z", outer: sx * na, inner: sx * nb, from: -d, to: hc });                           // 통로의 좌우
      cornerSpots.push({ ox: sx * a, oz: c, ix: sx * b, iz: d });         // 앞쪽 귀퉁이
      cornerSpots.push({ ox: sx * a, oz: hc, ix: sx * b, iz: hd });       // 홀 위쪽의 귀퉁이
      cornerSpots.push({ ox: sx * na, oz: -c, ix: sx * nb, iz: -d });     // 통로 끝의 귀퉁이
      cornerSpots.push({ ox: sx * na, oz: hc, ix: sx * nb, iz: hd });     // 통로 입구의 꺾인 귀퉁이
    }
  }
  // 방을 가로지르는 구획 띠(로비): 외곽 띠와 같은 폭과 무늬의 곧은 띠. 좌우 띠의 안쪽 가장자리 사이에 놓입니다
  for (const line of floorInfo ? floorInfo.bandLines : []) {
    sides.push({ along: "x", outer: line.z - size / 2, inner: line.z + size / 2, from: -b, to: b });
  }
  const point = function (side, t, across) { return side.along === "x" ? [t, across] : [across, t]; };
  // 변 위의 네모 한 장. 그림의 세로(v)는 띠의 폭 방향입니다: 0이 바깥 가장자리, 1이 안쪽 가장자리. s0, s1은 양 끝의 밝기
  const sideQuad = function (side, t0, t1, u0, u1, s0, s1) {
    return {
      corners: [point(side, t0, side.outer), point(side, t1, side.outer), point(side, t1, side.inner), point(side, t0, side.inner)],
      uvs: [[u0, 0], [u1, 0], [u1, 1], [u0, 1]],
      shades: [s0, s1, s1, s0],
    };
  };

  // 바탕의 도형: 꼭짓점의 자리(basePositions), 꼭짓점마다 빛을 재는 자리들(baseSamples), 삼각형(baseIndices)
  const basePositions = [];
  const baseSamples = [];
  const baseIndices = [];
  const baseVertex = function (xz, points) {
    basePositions.push(xz[0], Y_EDGE_BASE, xz[1]);
    baseSamples.push(points);
    return baseSamples.length - 1;
  };

  const carvedQuads = [];   // 새긴 무늬(빛을 받은 곳에서는 그만큼 옅어집니다. 두 색이 겹쳐 탁해지지 않게)
  const glowQuads = [];     // 빛을 받아 드러난 무늬(같은 무늬를 조명색으로)
  for (const side of sides) {
    // 변을 무늬로 채웁니다. 무늬가 귀퉁이에서 어색하게 잘리지 않게 마디 수를 무늬가 정한 꼴(정수, 또는 정수 + 반)로 맞추고
    // 무늬가 정한 자리에서 시작합니다. 변의 길이에 딱 맞지 않는 만큼은 무늬가 조금 늘거나 줄어듭니다(patterns.js의 start, extra, stretch)
    const length = side.to - side.from;
    const count = Math.max(textures.extra || 1, Math.round(length / period - textures.extra) + textures.extra);
    const step = length / count;   // 이 변에서의 한 마디의 길이
    // 바탕: 무늬와 같은 방식으로 4분의 1 마디씩 끊어 판을 만들고, 판의 양 끝에서 그 자리(띠의 폭 한가운데)가 받은 빛으로 칠합니다.
    // 양 끝의 색은 판 안에서 자연스럽게 이어집니다
    const baseMiddle = (side.outer + side.inner) / 2;
    const basePieces = Math.ceil(count * 4);
    for (let k = 0; k < basePieces; k++) {
      const t0 = side.from + (k / 4) * step;
      const t1 = side.from + Math.min(count, (k + 1) / 4) * step;
      const s0 = [point(side, t0, baseMiddle)];
      const s1 = [point(side, t1, baseMiddle)];
      const v0 = baseVertex(point(side, t0, side.outer), s0);
      const v1 = baseVertex(point(side, t1, side.outer), s1);
      const v2 = baseVertex(point(side, t1, side.inner), s1);
      const v3 = baseVertex(point(side, t0, side.inner), s0);
      baseIndices.push(v0, v1, v2, v0, v2, v3);
    }
    if (!glowOn) {
      carvedQuads.push(sideQuad(side, side.from, side.to, textures.start, textures.start + count, 1, 1));
      continue;
    }
    // 빛을 받는 정도는 자리마다 다르므로 4분의 1 마디씩 끊어 판을 만들고, 판의 양 끝에 그 자리의 값을 밝기로 줍니다.
    // 조각마다 새긴 무늬는 (1 − 값)만큼, 조명색 무늬는 값만큼 그립니다
    const middle = (side.outer + side.inner) / 2;
    const pieces = Math.ceil(count * 4);
    for (let k = 0; k < pieces; k++) {
      const i0 = k / 4;
      const i1 = Math.min(count, (k + 1) / 4);
      const t0 = side.from + i0 * step;
      const t1 = side.from + i1 * step;
      const p0 = point(side, t0, middle);
      const p1 = point(side, t1, middle);
      const s0 = lightAt(p0[0], p0[1]);
      const s1 = lightAt(p1[0], p1[1]);
      if (s0 < 1 || s1 < 1) carvedQuads.push(sideQuad(side, t0, t1, textures.start + i0, textures.start + i1, 1 - s0, 1 - s1));
      if (s0 >= 0.01 || s1 >= 0.01) glowQuads.push(sideQuad(side, t0, t1, textures.start + i0, textures.start + i1, s0, s1));
    }
  }
  // 귀퉁이: 띠의 폭과 같은 크기의 정사각형 넷. 사방을 두른 선이 이웃한 변의 두 줄과 이어집니다.
  // 그림의 (0, 0)이 방의 바깥 귀퉁이, (1, 1)이 방 안쪽을 향한 귀퉁이가 되도록 입힙니다(귀퉁이마다 그림이 뒤집혀 놓입니다)
  const cornerQuads = [];
  const cornerGlowQuads = [];
  for (const spot of cornerSpots) {
    const midX = (spot.ox + spot.ix) / 2;
    const midZ = (spot.oz + spot.iz) / 2;
    const corners = [[spot.ox, spot.oz], [spot.ix, spot.oz], [spot.ix, spot.iz], [spot.ox, spot.iz]];
    const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
    // 귀퉁이의 바탕: 정사각형을 바깥 귀퉁이에서 안쪽 귀퉁이로 가는 대각선으로 나눈 삼각형 둘(액자의 모서리 이음처럼).
    // 가로 변과 맞닿은 쪽은 그 변의 끝과 같은 색, 세로 변과 맞닿은 쪽은 그 변의 끝과 같은 색이라 변과 귀퉁이 사이에 색이 끊기지 않습니다
    const cornerCenter = [[midX, midZ]];
    const fromRow = [[spot.ix, midZ]];      // 가로 변(뒤쪽·앞쪽)의 끝에서 빛을 잰 자리
    const fromColumn = [[midX, spot.iz]];   // 세로 변(좌우)의 끝에서 빛을 잰 자리
    baseIndices.push(baseVertex(corners[0], cornerCenter), baseVertex(corners[1], fromRow), baseVertex(corners[2], fromRow));
    baseIndices.push(baseVertex(corners[0], cornerCenter), baseVertex(corners[2], fromColumn), baseVertex(corners[3], fromColumn));
    const s = glowOn ? lightAt(midX, midZ) : 0;
    if (s < 1) cornerQuads.push({ corners: corners, uvs: uvs, shades: [1 - s, 1 - s, 1 - s, 1 - s] });
    if (s >= 0.01) cornerGlowQuads.push({ corners: corners, uvs: uvs, shades: [s, s, s, s] });
  }

  // 바탕을 장면에 넣고 지금의 빛으로 칠합니다
  const baseGeometry = new THREE.BufferGeometry();
  baseGeometry.setAttribute("position", new THREE.Float32BufferAttribute(basePositions, 3));
  baseGeometry.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(basePositions.length), 3));
  baseGeometry.setIndex(baseIndices);
  roomGeometries.push(baseGeometry);
  artGroup.add(new THREE.Mesh(baseGeometry, edgeBaseMaterial));
  edgeBase = { geometry: baseGeometry, samples: baseSamples };
  paintEdgeBase();

  // 새긴 무늬의 색: 바닥보다 조금 밝은 탁한 색. 색을 더하는 재질이라 "원하는 색 − 띠의 고정 바탕색"을 얹습니다.
  // 바탕이 빛을 받아 밝아지면 그 위에 같은 양이 더해지므로, 새긴 무늬는 언제나 그 자리의 바탕보다 밝습니다(무늬도 바탕과 같이 밝아집니다)
  const lineColor = shade(palette().floor, cfg.lineShade).sub(baseColor);
  lineColor.setRGB(Math.max(0, lineColor.r), Math.max(0, lineColor.g), Math.max(0, lineColor.b));
  // 드러난 무늬의 색: 조명색에서 채도만 올린 색(env.lighting.edgeSaturation) × 밝기. 밝기와 드러나는 범위는 그전과 같습니다
  const glowColor = edgeColor().multiplyScalar(cfg.litBright);
  const layers = [
    // [판들, 재질 이름, 그림, 색, 높이]
    [carvedQuads, "straight", textures.straight, lineColor, Y_EDGE_LINE],
    [cornerQuads, "corner", textures.corner, lineColor, Y_EDGE_LINE],
    [glowQuads, "straightGlow", textures.straight, glowColor, Y_EDGE_LINE + 0.0002],
    [cornerGlowQuads, "cornerGlow", textures.corner, glowColor, Y_EDGE_LINE + 0.0002],
  ];
  for (const layer of layers) {
    if (layer[0].length === 0) continue;
    const material = edgeMaterials[layer[1]];
    material.map = layer[2];
    material.color.copy(layer[3]);
    const mesh = new THREE.Mesh(texturedQuads(layer[0], layer[4]), material);
    mesh.renderOrder = -3;   // 공격 예고 같은 다른 바닥 표시보다 먼저 그려서 그 밑에 깔리게 합니다
    artGroup.add(mesh);
  }
}

// ── 바닥등 ──
// 벽 밑동에 붙은 낮은 돌 블록. 자리는 lampSpots가 정합니다. 겉모습뿐이고 충돌에는 넣지 않습니다(room.js는 이 물체를 모릅니다).
//   블록       벽보다 어두운 돌색 상자
//   틈         방 안쪽을 향한 면의 가로로 긴 빛나는 띠(양 끝은 조명색, 가운데는 흰색에 가깝게)
//   윗면의 홈  위에서 내려다봐도 빛이 보이게 하는 가는 선. 좌우 벽과 앞쪽 벽의 등은 틈이 화면에 보이지 않아서 이것으로 알아봅니다
//   바닥의 선  블록 바로 앞 바닥의 가늘고 밝은 선
//   퍼지는 빛  방 안쪽으로 부채꼴로 퍼지는 빛 그림(색을 더하는 방식)
// 모든 등의 블록·틈·홈·선은 도형 하나에 모아 한 번에 그립니다. 깜박이지 않습니다
const lampMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
const lampSpillMaterials = CONFIG.env.floorLamp.spillTextures.map(function (file) {
  const url = import.meta.env.BASE_URL + "textures/" + file;
  const texture = new THREE.TextureLoader().load(url, undefined, undefined, function () {
    console.warn("바닥등의 빛 그림을 불러오지 못했습니다(이 그림을 쓰는 빛은 보이지 않습니다): " + url);
  });
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({
    map: texture, vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
});

function addFloorLamps() {
  const lamps = lampSpots();
  if (lamps.length === 0) return;
  const cfg = CONFIG.env.floorLamp;
  const halfW = floorInfo.halfW;
  const halfH = floorInfo.halfH;
  const light = flameColor();   // 기둥과 화로의 불꽃처럼 조명색에서 채도를 올린 색(틈, 홈, 바닥의 선, 퍼지는 빛이 전부 이 색)
  const core = mixSeen(light, new THREE.Color(1, 1, 1), cfg.slitWhite);
  const blockSide = inkSide(shade(palette().wall, cfg.blockShade));   // 옆면은 먹색 쪽으로(먹 그림자의 환경 진하기. ink.js). 윗면은 그대로
  const blockTop = shade(palette().wall, cfg.blockShade * 1.25);

  const boxes = makeBoxes();   // 블록(상자)과 빛나는 판들을 한 도형에 모읍니다
  // 색이 꼭짓점마다 다른 네모 판 하나. points: 네 점 [x, y, z], tones: 네 점의 색
  const quad = function (points, tones) {
    const start = boxes.positions.length / 3;
    for (let i = 0; i < 4; i++) {
      boxes.positions.push(points[i][0], points[i][1], points[i][2]);
      boxes.colors.push(tones[i].r, tones[i].g, tones[i].b);
      boxes.uvs.push(0, 0);   // 그림을 입히지 않는 판(상자의 면들과 꼭짓점 수를 맞추려고 자리만 채웁니다)
    }
    boxes.indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  };
  const w = cfg.width / 2;
  const spillQuads = lampSpillMaterials.map(function () { return []; });
  const spillDepth = cfg.spillDepth * CONFIG.env.tileSize;
  const spillHalf = spillDepth * 1024 / 640 / 2;   // 그림의 가로세로 비율을 지킵니다

  lamps.forEach(function (lamp, index) {
    // 등마다의 좌표계: along 벽을 따라가는 방향, into 방 안쪽 방향. at(s, y, d) = 벽을 따라 s, 높이 y, 벽에서 방 안쪽으로 d만큼 간 점
    const ax = lamp.fz !== 0 ? 1 : 0;
    const az = lamp.fx !== 0 ? 1 : 0;
    const at = function (s, y, d) { return [lamp.x + ax * s + lamp.fx * d, y, lamp.z + az * s + lamp.fz * d]; };

    // 블록
    const p0 = at(-w, 0, 0);
    const p1 = at(w, 0, cfg.depth);
    addBox(boxes, Math.min(p0[0], p1[0]), Math.max(p0[0], p1[0]), 0, cfg.height, Math.min(p0[2], p1[2]), Math.max(p0[2], p1[2]), blockTop, blockSide);

    // 틈: 방 안쪽을 향한 면에서 아주 조금 띄운 판 둘(왼쪽 절반과 오른쪽 절반. 가운데가 밝은 그라데이션)
    const slitHalf = w * 0.72;
    const y0 = cfg.height * 0.38;
    const y1 = cfg.height * 0.66;
    const d = cfg.depth + 0.006;
    quad([at(-slitHalf, y0, d), at(0, y0, d), at(0, y1, d), at(-slitHalf, y1, d)], [light, core, core, light]);
    quad([at(0, y0, d), at(slitHalf, y0, d), at(slitHalf, y1, d), at(0, y1, d)], [core, light, light, core]);

    // 윗면의 홈: 윗면에서 아주 조금 띄운 가는 판 둘
    const grooveHalf = w * 0.6;
    const g0 = cfg.depth * 0.56;
    const g1 = cfg.depth * 0.78;
    const top = cfg.height + 0.004;
    quad([at(-grooveHalf, top, g0), at(0, top, g0), at(0, top, g1), at(-grooveHalf, top, g1)], [light, core, core, light]);
    quad([at(0, top, g0), at(grooveHalf, top, g0), at(grooveHalf, top, g1), at(0, top, g1)], [core, light, light, core]);

    // 바닥의 선: 블록 바로 앞 바닥
    const f0 = cfg.depth + 0.01;
    const f1 = cfg.depth + 0.055;
    quad([at(-slitHalf, 0.007, f0), at(slitHalf, 0.007, f0), at(slitHalf, 0.007, f1), at(-slitHalf, 0.007, f1)], [light, light, light, light]);

    // 퍼지는 빛: 그림의 위쪽 가장자리(가장 밝은 곳)를 벽에 붙이고 방 안쪽으로 펼칩니다. 방 밖으로 나가는 부분은 잘라 냅니다
    if (cfg.spillGlow > 0 && spillQuads.length > 0) {
      // 벽을 따라 s(-spillHalf ~ spillHalf), 방 안쪽으로 d(0 ~ spillDepth)인 네모를 방의 범위로 자릅니다
      const limitS = lamp.fz !== 0 ? halfW : halfH;      // 벽을 따라가는 방향의 방 절반 크기
      const centerS = lamp.fz !== 0 ? lamp.x : lamp.z;   // 그 방향에서의 등의 자리
      const s0 = Math.max(-spillHalf, -limitS - centerS);
      const s1 = Math.min(spillHalf, limitS - centerS);
      const depthLimit = Math.min(spillDepth, (lamp.fz !== 0 ? halfH : halfW) * 2);
      if (s1 > s0) {
        const corner = function (s, dd) { const p = at(s, 0, dd); return [p[0], p[2]]; };
        const uv = function (s, dd) { return [0.5 + s / (spillHalf * 2), 1 - dd / spillDepth]; };
        spillQuads[index % spillQuads.length].push({
          corners: [corner(s0, 0), corner(s1, 0), corner(s1, depthLimit), corner(s0, depthLimit)],
          uvs: [uv(s0, 0), uv(s1, 0), uv(s1, depthLimit), uv(s0, depthLimit)],
        });
      }
    }
  });

  artGroup.add(new THREE.Mesh(boxesToGeometry(boxes), lampMaterial));
  spillQuads.forEach(function (quads, i) {
    if (quads.length === 0) return;
    lampSpillMaterials[i].color.copy(light).multiplyScalar(cfg.spillGlow);
    const mesh = new THREE.Mesh(texturedQuads(quads, Y_EDGE_SPILL), lampSpillMaterials[i]);
    mesh.renderOrder = -2.5;   // 접지 그림자와 외곽 띠 뒤, 가운데 문양 앞
    artGroup.add(mesh);
  });
}

// ── 벽 아랫부분이 받는 빛 ──
// 가까운 광원(바닥등, 기둥, 화로)의 빛을 받은 것처럼 벽의 아랫부분을 물들입니다. 바닥 타일의 조명과 같은 계산을 쓰고
// 타일의 모서리와 같은 자리에서 값을 구하므로, 바닥의 밝은 곳과 벽의 밝은 곳이 이어집니다.
// 벽의 도형은 건드리지 않고, 벽 면 위에 "아래는 물든 색, 위는 벽의 원래 색"인 판을 덧댑니다(위쪽 끝에서 벽과 같은 색이 되어 경계가 보이지 않습니다).
// 뒤쪽 벽과 좌우 벽에만 넣습니다. 문과 문틀의 자리는 뺍니다
const wallLightMaterial = new THREE.MeshBasicMaterial({
  vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
});

//   bodyH     벽 몸체의 높이(가로판이 있으면 그 아래까지) / textured  벽에 그림을 입혔는지(덧판에도 같은 그림을 같은 자리로 입혀야 벽의 그림이 가려지지 않습니다)
function addWallLight(halfW, halfH, doorXs, wallColor, bodyH, textured) {
  const cfg = CONFIG.env.wall;
  if (cfg.lightHeight <= 0 || cfg.lightTint <= 0 || !floorInfo) return;
  const t = CONFIG.env.tileSize;
  const h = Math.min(cfg.lightHeight, bodyH);
  const uvSize = cfg.textureSize;
  const lightAt = lightField(true);
  const litColor = new THREE.Color(palette().litColor !== undefined ? palette().litColor : palette().lightColor);
  const colorAt = function (x, z) { return mixSeen(wallColor, litColor, cfg.lightTint * lightAt(x, z)); };
  const positions = [];
  const colors = [];
  const uvs = [];
  const indices = [];
  // 판 한 장: 아래 두 점(low0, low1)은 그 자리의 물든 색, 위 두 점(high1, high0)은 벽의 원래 색.
  // along: 그림의 가로로 쓸 좌표의 번호(뒤쪽 벽 = 0(x), 좌우 벽 = 2(z)). 세로는 높이입니다(벽의 면과 같은 규칙: pushFace)
  const quad = function (low0, low1, high1, high0, c0, c1, along) {
    const start = positions.length / 3;
    for (const p of [low0, low1, high1, high0]) {
      positions.push(p[0], p[1], p[2]);
      uvs.push(p[along] / uvSize, p[1] / uvSize);
    }
    for (const c of [c0, c1, wallColor, wallColor]) colors.push(c.r, c.g, c.b);
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  };
  // from ~ to 범위를 타일 한 칸씩 끊은 자리들(타일의 모서리와 같은 자리)
  const cuts = function (from, to) {
    const list = [from];
    for (let v = Math.ceil((from + 1e-6) / t) * t; v < to - 1e-6; v += t) list.push(v);
    list.push(to);
    return list;
  };

  // 뒤쪽 벽: 문과 문틀의 자리를 뺀 구간마다
  const door = doorSize();
  const gap = door.width / 2 + door.frameWidth;
  const spans = [];
  let from = -halfW;
  for (const x of doorXs.slice().sort(function (p, q) { return p - q; })) {
    if (x - gap > from) spans.push([from, x - gap]);
    from = x + gap;
  }
  if (halfW > from) spans.push([from, halfW]);
  for (const span of spans) {
    const xs = cuts(span[0], span[1]);
    for (let i = 0; i < xs.length - 1; i++) {
      quad([xs[i], 0, -halfH], [xs[i + 1], 0, -halfH], [xs[i + 1], h, -halfH], [xs[i], h, -halfH],
        colorAt(xs[i], -halfH), colorAt(xs[i + 1], -halfH), 0);
    }
  }
  // 좌우 벽: 기운 안쪽 면을 따라 올라갑니다
  const lean = cfg.sideLean * (h / bodyH);   // 높이 h에서 벽면이 바깥으로 나가 있는 길이
  const zs = cuts(-halfH, halfH);
  for (const sign of [-1, 1]) {
    const x0 = sign * halfW;
    const x1 = sign * (halfW + lean);
    for (let i = 0; i < zs.length - 1; i++) {
      quad([x0, 0, zs[i]], [x0, 0, zs[i + 1]], [x1, h, zs[i + 1]], [x1, h, zs[i]], colorAt(x0, zs[i]), colorAt(x0, zs[i + 1]), 2);
    }
  }
  if (indices.length === 0) return;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  roomGeometries.push(geometry);
  artGroup.add(new THREE.Mesh(geometry, textured ? wallTextured(wallLightTexMaterial) : wallLightMaterial));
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
  const door = doorSize();
  const t = cfg.thickness;
  const faceW = halfW;                        // 좌우 벽의 안쪽 면이 바닥과 만나는 선 = 걸을 수 있는 범위의 가장자리
  const topW = faceW + cfg.sideLean;          // 좌우 벽의 안쪽 면의 꼭대기(윗면의 안쪽 끝)
  const outerH = halfH + t;              // 뒤쪽 벽·앞쪽 턱의 바깥 면

  const wallTop = shade(palette().wall, cfg.topShade);
  // 옆면(카메라 쪽 면, 기운 안쪽 면, 단면)은 먹 그림자의 환경 진하기만큼 먹색 쪽으로 섞습니다(2026-11-30. G-3단계. ink.js의 inkSide). 윗면은 그대로입니다.
  // 벽 아랫부분이 받는 빛(addWallLight)은 이 색에서 시작하므로 빛을 받은 밑동은 그전처럼 물듭니다(빛은 색을 물들일 뿐 그림자의 모양을 바꾸지 않습니다)
  const wallSide = inkSide(shade(palette().wall, cfg.sideShade));
  const boxes = makeBoxes();
  // 새 환경 재질(2026-12-02. G-4단계): 뒤쪽·좌우 벽은 그림을 입히는 묶음(tall)에 따로 모으고, 꼭대기에 가로판을 얹습니다.
  // 벽 몸체는 가로판의 두께만큼 낮아져서 전체 높이(cfg.height)는 그대로입니다. 좌우 벽의 기운 안쪽 면은 그전처럼 꼭대기에서 sideLean만큼 나가 있습니다
  // (몸체가 낮아진 만큼 조금 더 눕습니다: 가로판이 안쪽으로 튀어나와 벽면을 가리므로 벽면이 보이는 폭을 지키려고 그대로 둡니다).
  // 앞쪽 턱, 문틀, 로비의 통로 벽은 그전 묶음(boxes) 그대로입니다
  const fresh = envNew();
  const cap = cfg.cap;
  const bodyH = fresh ? cfg.height - cap.thickness : cfg.height;
  const tall = fresh ? makeBoxes() : boxes;

  // 좌우 벽
  addSideWall(tall, -1, faceW, cfg.sideLean, t, bodyH, -outerH, outerH, wallTop, wallSide);
  addSideWall(tall, 1, faceW, cfg.sideLean, t, bodyH, -outerH, outerH, wallTop, wallSide);

  // 앞쪽 턱(카메라 쪽): 시야를 가리지 않게 낮게. 트인 곳(frontGap. 로비의 탑 입구)이 있으면 그 자리를 비우고 두 토막으로 세웁니다
  const frontGap = floorInfo ? floorInfo.frontGap : null;
  if (frontGap) {
    addBox(boxes, -faceW, frontGap.x0, 0, cfg.frontHeight, halfH, outerH, wallTop, wallSide);
    addBox(boxes, frontGap.x1, faceW, 0, cfg.frontHeight, halfH, outerH, wallTop, wallSide);
  } else {
    addBox(boxes, -faceW, faceW, 0, cfg.frontHeight, halfH, outerH, wallTop, wallSide);
  }

  // 뒤쪽의 좁은 통로(neck. 로비): 통로 양옆을 벽 덩어리로 막습니다. 통로 쪽 면은 좌우 벽처럼 기울어 있고(화면에서 벽면이 보이게),
  // 바깥으로는 좌우 벽의 바깥 면까지 꽉 찹니다. 덩어리의 카메라 쪽 단면이 홀의 위쪽 벽이 됩니다
  const neck = floorInfo ? floorInfo.neck : null;
  if (neck) {
    const zn = -halfH + neck.depth;
    const thick = faceW + t - neck.halfW;
    addSideWall(boxes, -1, neck.halfW, cfg.sideLean, thick, cfg.height, -outerH, zn, wallTop, wallSide);
    addSideWall(boxes, 1, neck.halfW, cfg.sideLean, thick, cfg.height, -outerH, zn, wallTop, wallSide);
  }

  // 뒤쪽 벽: 문 자리(문짝 + 양쪽 문틀)를 비우고 나머지를 채웁니다.
  // 좌우로는 기운 벽의 꼭대기 선까지 뻗어서, 기운 벽면 위쪽의 빈 삼각형을 메웁니다
  const gap = door.width / 2 + door.frameWidth;
  let from = -topW;
  const backSpans = [];   // 뒤쪽 벽의 토막들 [왼쪽 끝, 오른쪽 끝]
  for (const x of doorXs.slice().sort(function (a, b) { return a - b; })) {
    backSpans.push([from, x - gap]);
    from = x + gap;
  }
  backSpans.push([from, topW]);
  for (const span of backSpans) addBox(tall, span[0], span[1], 0, bodyH, -outerH, -halfH, wallTop, wallSide);

  // 가로판: 벽 몸체 위에 얹는 판. 벽면보다 안쪽(방 쪽)과 바깥쪽으로 overhang만큼 튀어나옵니다. 색은 벽의 색 × cap.shade(윗면 밝게, 옆면 한 단계 어둡게는 벽과 같습니다)
  //   뒤쪽 판은 좌우 벽의 바깥 끝까지 뻗어 네 귀퉁이를 덮고(문틀 자리는 비웁니다), 좌우 판은 그 앞에서 앞쪽 끝까지 갑니다(앞쪽 끝은 벽의 단면에 맞춥니다)
  if (fresh) {
    const o = cap.overhang;
    const capTop = shade(palette().wall, cfg.topShade * cap.shade);
    const capSide = inkSide(shade(palette().wall, cfg.sideShade * cap.shade));
    const outerW = topW + t;   // 좌우 벽의 바깥 면
    backSpans.forEach(function (span, index) {
      const x0 = index === 0 ? -outerW - o : span[0];
      const x1 = index === backSpans.length - 1 ? outerW + o : span[1];
      addBox(tall, x0, x1, bodyH, cfg.height, -outerH - o, -halfH + o, capTop, capSide);
    });
    addBox(tall, -outerW - o, -topW + o, bodyH, cfg.height, -halfH + o, outerH, capTop, capSide);
    addBox(tall, topW - o, outerW + o, bodyH, cfg.height, -halfH + o, outerH, capTop, capSide);
  }

  // 문틀: 양쪽 기둥과 윗틀. 벽보다 높고, 벽과 구분되게 바이옴의 trim 색을 씁니다(윗면과 옆면의 밝기 차이는 벽과 같은 비율)
  const frameTop = shade(palette().trim, 1);
  const frameSide = inkSide(shade(palette().trim, cfg.sideShade / cfg.topShade));
  for (const x of doorXs) {
    const inner = door.width / 2;
    const lintel = door.frameHeight - door.frameWidth;   // 윗틀의 아랫면 높이 = 문짝의 높이
    addBox(boxes, x - gap, x - inner, 0, door.frameHeight, -outerH, -halfH, frameTop, frameSide);
    addBox(boxes, x + inner, x + gap, 0, door.frameHeight, -outerH, -halfH, frameTop, frameSide);
    addBox(boxes, x - inner, x + inner, lintel, door.frameHeight, -outerH, -halfH, frameTop, frameSide);
  }

  artGroup.add(boxesToMesh(boxes));
  if (fresh) artGroup.add(boxesToMesh(tall, wallTextured(wallTexMaterial)));
  addWallLight(halfW, halfH, doorXs, wallSide, bodyH, fresh);

  // 벽 밑 바닥: 문짝이 벽 면보다 조금 들어가 있어서 그 앞에 생기는 좁은 틈을 메웁니다.
  // 가로는 걸을 수 있는 범위까지만 깝니다(좌우 벽의 바깥으로 삐져나와 벽 뒤에 다른 것이 보이지 않게)
  baseMaterial.color.copy(shade(palette().floor, cfg.baseShade));
  const base = new THREE.Mesh(unitPlane, baseMaterial);
  // 앞쪽 턱에 트인 곳이 있으면 앞쪽은 걸을 수 있는 범위까지만 깝니다(트인 곳 아래로 내려가는 계단을 덮지 않게)
  const baseFront = frontGap ? halfH : outerH;
  base.scale.set(halfW * 2, 1, outerH + baseFront);
  base.position.set(0, Y_BASE, (baseFront - outerH) / 2);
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
  // 바닥에 지는 그림자(캐릭터, 몹, 상자)는 먹 그림자의 환경 진하기를 따라갑니다(진하기 0이면 그전 그대로: 검정 × shadowOpacity. ink.js의 inkShadow)
  const shadow = inkShadow(CONFIG.env.shadowOpacity);
  shadowMaterial.opacity = shadow.opacity;
  shadowMaterial.color.copy(shadow.color);
  const mesh = new THREE.Mesh(unitPlane, shadowMaterial);
  mesh.scale.set(halfW * 2, 1, halfH * 2);
  mesh.position.y = Y_SHADOW;
  mesh.receiveShadow = true;
  mesh.renderOrder = -1;
  artGroup.add(mesh);
}

// ── 방 안의 기둥(장애물이자 주 광원) ──
// 기둥의 도형: 반지름 1, 높이 1인 기둥(놓을 때 반지름과 높이를 곱합니다). 세 부분을 하나로 합칩니다
//   몸통   옆면. 위아래로 여러 칸으로 나눠서 꼭짓점마다 색을 줄 수 있게 합니다(윗부분이 조명색으로 물드는 그라데이션)
//   테두리 윗면의 바깥쪽 고리
//   그릇   테두리 안쪽으로 얕게 파인 부분. 여기에 불꽃이 놓입니다
// 높이 1을 기준으로 만들므로 그릇의 깊이는 "기둥 높이에 대한 비율"로 넣습니다
// (면의 앞뒤를 맞춰서 한쪽 면만 그립니다. 양쪽 면을 다 그리는 재질로 두면 기둥이 제 그림자를 제 몸에 받아 줄무늬가 생깁니다)
const pillarMaterial = new THREE.MeshToonMaterial({ vertexColors: true });
applyInk(pillarMaterial, "env");   // 먹 그림자(2026-11-30. G-3단계): 해를 등진 쪽 절반이 먹색 쪽으로. 기둥은 둥글어서 경계가 세로 선 하나로 납니다
let pillarGeometry = null;

function makePillarGeometry() {
  const cfg = CONFIG.env.pillar;
  const inner = Math.max(0.2, 1 - cfg.bowlRim);                // 그릇의 반지름
  const depth = Math.min(0.5, cfg.bowlDepth / cfg.height);     // 그릇의 깊이(높이 1 기준)
  const body = new THREE.CylinderGeometry(1, 1, 1, 24, 8, true).translate(0, 0.5, 0);
  const rim = new THREE.RingGeometry(inner, 1, 24).rotateX(-Math.PI / 2).translate(0, 1, 0);
  // 그릇: 테두리에서 가운데의 바닥까지 내려가는 단면을 한 바퀴 돌린 도형.
  // 단면의 점을 바깥에서 안쪽 순서로 적어야 면이 위(그릇 안)를 향합니다. 거꾸로 적으면 면이 아래를 향해 위에서 보이지 않습니다
  const bowl = new THREE.LatheGeometry(
    [new THREE.Vector2(inner, 1), new THREE.Vector2(inner * 0.62, 1 - depth), new THREE.Vector2(0.001, 1 - depth)], 24
  );
  const bodyPart = body.toNonIndexed();
  const geometry = mergeGeometries([bodyPart, rim.toNonIndexed(), bowl.toNonIndexed()]);
  geometry.userData.bodyCount = bodyPart.attributes.position.count;
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count * 3), 3));
  return geometry;
}

// 새 환경 재질의 기둥(2026-12-02. G-4단계): 화로 기둥 모델(envlook.js의 pillarKit).
//   돌   조명을 받는 재질(예전 기둥과 같은 툰 재질) + 모델의 그림. 색 = 텍스처 × 기둥의 색(wall 색 × pillar.brightness. 꼭짓점 색으로 넣습니다). 먹 그림자(환경)가 걸립니다
//        (림 라이트와 외곽선은 캐릭터와 적의 것이라 걸지 않습니다. 예전 기둥과 같습니다)
//   발광 조명을 받지 않는 재질. 색은 바이옴의 조명색(몸통의 세로 홈, 그릇 안의 불씨 판). 빛 번짐(블룸)은 걸지 않습니다
// 기둥이 몇 개든 그리기 호출은 둘입니다(돌 하나, 발광 하나: 인스턴싱)
const pillarStoneMaterial = new THREE.MeshToonMaterial({ vertexColors: true });
applyInk(pillarStoneMaterial, "env");
const pillarGlowMaterial = new THREE.MeshBasicMaterial();
const pillarMatrix = new THREE.Matrix4();

function addModelPillars(pillars, kit) {
  const cfg = CONFIG.env.pillar;
  if (pillarStoneMaterial.map !== kit.map) {
    pillarStoneMaterial.map = kit.map;
    pillarStoneMaterial.side = kit.doubleSided ? THREE.DoubleSide : THREE.FrontSide;
    pillarGlowMaterial.side = pillarStoneMaterial.side;
    pillarStoneMaterial.needsUpdate = true;
  }
  // 그림의 평균 밝기를 맞춥니다: 기둥의 겉면 평균이 "지금 기둥의 색"이 되게(envlook.js의 matchGain)
  pillarStoneMaterial.color.setScalar(matchGain(kit.mean));
  // 발광(홈과 불씨 판)은 바이옴의 조명색 그대로입니다. 그 위의 불꽃은 채도를 올린 색(flameColor)이라 불씨 판 앞에서도 불길이 조금 더 선명하게 갈립니다
  pillarGlowMaterial.color.set(palette().lightColor);

  // 꼭짓점의 색: 기본은 어두운 돌색. 윗부분(그릇)은 "빛 받은 바닥색"(litColor) 쪽으로 은은하게 물듭니다(예전 기둥의 tint, tintReach와 같은 값. modelTint를 끄면 한 가지 색)
  const base = shade(palette().wall, cfg.brightness);
  const light = new THREE.Color(palette().litColor !== undefined ? palette().litColor : palette().lightColor);
  const position = kit.stone.attributes.position;
  const color = kit.stone.attributes.color;
  const reach = Math.max(0.01, cfg.tintReach);
  for (let i = 0; i < position.count; i++) {
    const up = Math.max(0, Math.min(1, (position.getY(i) / kit.height - (1 - reach)) / reach));
    const c = cfg.modelTint ? mixSeen(base, light, cfg.tint * up * up) : base;
    color.setXYZ(i, c.r, c.g, c.b);
  }
  color.needsUpdate = true;

  const parts = [[kit.stone, pillarStoneMaterial]];
  if (kit.glow) parts.push([kit.glow, pillarGlowMaterial]);
  for (const part of parts) {
    const mesh = new THREE.InstancedMesh(part[0], part[1], pillars.length);
    pillars.forEach(function (p, index) {
      const size = p.size || p.r;   // 가로·세로는 기둥의 크기배, 높이는 그대로
      mesh.setMatrixAt(index, pillarMatrix.makeScale(size, 1, size).setPosition(p.x, 0, p.z));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.receiveShadow = true;   // 예전 기둥처럼 그림자를 드리우지는 않고 받기만 합니다
    artGroup.add(mesh);
  }
}

function addPillars(pillars) {
  const cfg = CONFIG.env.pillar;
  // 새 환경 재질이고 모델을 다 불렀으면 모델로. 아직 못 불렀으면 예전 원기둥이 나오고, 불러지는 대로 다시 그립니다(room.js의 updateEnvLook)
  const kit = envNew() && pillars.length > 0 ? pillarKit() : null;
  if (kit) {
    addModelPillars(pillars, kit);
    addPillarContact(pillars, kit);
    return;
  }
  if (!pillarGeometry) pillarGeometry = makePillarGeometry();
  // 꼭짓점의 색: 기본은 어두운 돌색(wall 색 계열). 선명한 조명색은 불꽃에만 쓰고, 기둥에는 "빛 받은 바닥색"(litColor)이 은은하게 묻습니다.
  //   몸통은 맨 윗부분만, 윗면은 가장자리 테두리만 살짝 밝고, 그릇 안은 조금만 물듭니다.
  // 바이옴이 바뀌면 색도 바뀌므로 방을 만들 때마다 다시 칠합니다(기둥이 다 같이 쓰는 도형이라 한 번만 칠하면 됩니다)
  const base = shade(palette().wall, cfg.brightness);
  const light = new THREE.Color(palette().litColor !== undefined ? palette().litColor : palette().lightColor);
  const bowlRadius = Math.max(0.2, 1 - cfg.bowlRim);
  const position = pillarGeometry.attributes.position;
  const color = pillarGeometry.attributes.color;
  const bodyCount = pillarGeometry.userData.bodyCount;   // 몸통(옆면)의 꼭짓점 수. 그 뒤가 윗면의 테두리와 그릇입니다
  const reach = Math.max(0.01, cfg.tintReach);
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    const radius = Math.hypot(position.getX(i), position.getZ(i));   // 가운데 축에서의 거리
    const up = Math.max(0, Math.min(1, (y - (1 - reach)) / reach));   // 0 = 물들지 않는 높이, 1 = 맨 위
    let amount = cfg.tint * up * up;                                 // 몸통: 맨 윗부분만
    if (radius < bowlRadius - 0.001) amount = cfg.bowlTint;           // 그릇 안
    else if (radius < 0.999 && y > 0.999) amount = cfg.rimTint;       // 윗면의 테두리(안쪽 가장자리)
    else if (radius >= 0.999 && y > 0.999 && i >= bodyCount) amount = cfg.rimTint;   // 윗면의 테두리(바깥 가장자리)
    const c = mixSeen(base, light, amount);
    color.setXYZ(i, c.r, c.g, c.b);
  }
  color.needsUpdate = true;

  for (const p of pillars) {
    const body = new THREE.Mesh(pillarGeometry, pillarMaterial);
    const size = p.size || p.r;   // 기둥의 크기(겉모습). 충돌 판정(r)은 이보다 클 수 있습니다(pillar.hitScale)
    body.scale.set(size, cfg.height, size);
    body.position.set(p.x, 0, p.z);
    // 기둥은 그림자를 드리우지 않습니다(한쪽으로 길게 지는 짙은 그림자를 없앴습니다). 캐릭터와 몹의 그림자는 그대로 받습니다
    body.receiveShadow = true;
    artGroup.add(body);
  }

  addPillarContact(pillars, null);
}

// 접지 그림자: 기둥 밑동 둘레의 좁고 옅은 어두운 고리(벽 밑의 접지 그림자와 같은 방식으로 그려 넣습니다).
// 기둥 바로 옆이 가장 어둡고 바깥으로 갈수록 사라집니다. 모든 기둥의 것을 도형 하나에 모읍니다.
//   kit  새 기둥의 부품(있으면 네모난 받침에 맞춘 네모 고리, 없으면 원기둥에 맞춘 둥근 고리)
function addPillarContact(pillars, kit) {
  const cfg = CONFIG.env.pillar;
  if (cfg.contactWidth > 0 && cfg.contactStrength > 0 && pillars.length > 0) {
    const segments = kit ? 4 : 32;
    const positions = [];
    const colors = [];
    const indices = [];
    const dark = 1 - inkContact(cfg.contactStrength);   // 먹 그림자의 환경 진하기를 따라 진해집니다(ink.js)
    for (const p of pillars) {
      const start = positions.length / 3;
      const size = p.size || p.r;
      // 밑동의 크기: 원기둥은 반지름, 새 기둥은 네모난 받침의 한 변의 절반(네 꼭짓점이 귀퉁이에 오게 √2배 한 원 위에 45도씩 돌려 놓습니다)
      const foot = kit ? size * kit.half : size;
      const stretch = kit ? Math.SQRT2 : 1;
      const turn = kit ? Math.PI / 4 : 0;
      // 고리 두 겹: 안쪽(기둥의 옆면보다 조금 안. 어두움)과 바깥쪽(밝음 = 어둡게 하지 않음)
      for (const ring of [[foot * 0.85, dark], [foot + cfg.contactWidth, 1]]) {
        for (let i = 0; i < segments; i++) {
          const angle = i / segments * Math.PI * 2 + turn;
          positions.push(p.x + Math.cos(angle) * ring[0] * stretch, Y_CONTACT, p.z + Math.sin(angle) * ring[0] * stretch);
          colors.push(ring[1], ring[1], ring[1]);
        }
      }
      for (let i = 0; i < segments; i++) {
        const a = start + i;
        const b = start + (i + 1) % segments;
        indices.push(a, b, b + segments, a, b + segments, a + segments);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    roomGeometries.push(geometry);
    const shadow = new THREE.Mesh(geometry, contactMaterial);
    shadow.renderOrder = -3;
    artGroup.add(shadow);
  }
}

// 방의 겉모습을 전부 치웁니다. 새 방을 만들기 전에, 그리고 탑의 방이 아닌 곳(로비)으로 갈 때(room.js의 clearRoom) 부릅니다
export function clearRoomArt() {
  for (const child of artGroup.children) {
    if (child.isInstancedMesh) child.dispose();   // 인스턴스 자리 정보만 해제합니다(도형과 재질은 킷의 것이라 그대로 둡니다)
  }
  for (const geometry of roomGeometries) geometry.dispose();
  roomGeometries = [];
  if (floorEdgeMesh) floorEdgeMesh.geometry.dispose();   // 타일의 모서리 선(조명을 다시 계산할 때마다 새로 만들어서 따로 챙깁니다)
  floorEdgeMesh = null;
  edgeBase = null;   // 외곽 띠의 바탕(도형은 위에서 roomGeometries와 같이 해제했습니다)
  floorCells = [];
  artGroup.clear();
}

// 방의 겉모습을 새로 만듭니다. room.js의 buildRoom이 부릅니다
//   w, h     플레이 범위의 가로·세로(칸). 타일 한 칸(CONFIG.env.tileSize)의 배수여야 합니다
//   kind     방 종류("normal", "elite", "gold", "altar", "boss"). 가운데 문양을 고릅니다
//   seed     방 시드(정수). 같은 시드와 같은 크기면 타일 배치가 언제나 같습니다
//   pillars  방 안의 기둥 목록 [{ x, z, r }]
//   doorXs   뒤쪽 벽에 난 문의 가로 위치들(문이 없는 방은 빈 배열)
// 아래 셋은 탑의 방에서는 주지 않습니다(로비가 씁니다. lobby.js)
//   lights      덧붙이는 광원 [{ x, z, power 세기, range 닿는 거리(타일 칸) }]. 바닥 타일, 벽 밑동, 외곽 띠가 이 빛을 같이 받습니다
//   lampCounts  벽마다의 바닥등 개수 { back, side, front }. 적지 않으면 env.floorLamp.counts
//   emblem      false면 가운데 문양을 그리지 않습니다
//   neck        뒤쪽의 좁은 통로 { halfW 통로의 가로 절반, depth 통로의 깊이 }. 방의 뒤쪽 depth칸은 가로가 halfW × 2로 좁아지고
//               그 양옆은 벽 덩어리로 막힙니다(충돌은 방을 만드는 쪽이 따로 막습니다). 문과 화로는 통로의 끝에 놓이고 외곽 띠가 벽을 따라 돕니다
//   frontGap    앞쪽 턱의 트인 곳 { x0, x1 }
//   lamps       바닥등의 자리를 직접 정한 목록 [{ x, z, fx, fz 방 안쪽을 향한 방향 }]. 주면 lampCounts 대신 이것을 씁니다
//   bandLines   방을 가로지르는 구획 띠 [{ z }]. 외곽 띠와 같은 폭과 무늬
//   door        문의 크기를 따로 줄 때 { width, frameWidth, frameHeight }(적지 않은 값은 env.door). 문틀과 화로의 자리가 이 크기를 따릅니다
//   baseLight   방 전체에 고르게 깔리는 기본 밝기(받은 빛에 더하는 값. env.floorLight.floorAt과 같으면 빛이 안 닿는 곳이 기본 바닥색). 적지 않으면 0
export function buildRoomArt(options) {
  clearRoomArt();
  scene.background.set(palette().void);   // 화면 밖(허공)의 색도 바이옴을 따릅니다
  const t = CONFIG.env.tileSize;
  const nx = Math.round(options.w / t);
  const nz = Math.round(options.h / t);
  const halfW = options.w / 2;
  const halfH = options.h / 2;

  // 타일별 조명이 쓰는 방 정보(광원의 자리를 여기서 알아냅니다)
  floorInfo = {
    halfW: halfW, halfH: halfH, doorXs: options.doorXs || [], pillars: options.pillars || [],
    kind: options.kind, seed: options.seed, nx: nx, nz: nz,
    extraLights: options.lights || [], lampCounts: options.lampCounts || null, baseLight: options.baseLight || 0,
    neck: options.neck || null, frontGap: options.frontGap || null, lampList: options.lamps || null, bandLines: options.bandLines || [],
    door: options.door ? Object.assign({}, CONFIG.env.door, options.door) : null,
  };
  floorEdgeMesh = null;   // 그전 방의 것은 clearRoomArt가 이미 치웠습니다
  placeFloor(nx, nz, options.seed);
  addWalls(halfW, halfH, options.doorXs || []);
  addFloorLamps();                  // 벽 밑동의 바닥등과 거기서 퍼지는 빛
  addEdgeGlow(halfW, halfH);   // 외곽 타일의 빛(유지하는 요소)
  // 바이옴의 광원(화로, 기둥 위의 불꽃)과 환경광 색조
  // (통로가 있으면 화로는 통로의 폭 안에 겁니다)
  buildLights({ halfW: floorInfo.neck ? floorInfo.neck.halfW : halfW, halfH: halfH, doorXs: options.doorXs || [], pillars: options.pillars || [], door: doorSize() });
  if (options.emblem !== false) addEmblem(options.kind);
  addShadowCatcher(halfW, halfH);   // 캐릭터의 그림자는 벽 면까지만 받습니다
  addPillars(options.pillars);
}
