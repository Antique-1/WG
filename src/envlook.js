import * as THREE from "three";
import { CONFIG } from "./config.js";
import { renderer } from "./scene.js";
import { getModel, releaseModel } from "./models.js";

// ─────────────────────────────────────────────
// 환경 재질(디렉터, 2026-12-02. G-4단계): 방의 겉면을 "새 것"(바닥·벽 텍스처, 기둥 모델)으로 그릴지와, 그때 쓰는 그림·모델을 맡습니다.
// 방의 구조, 조명, 카메라는 그대로이고 겉면만 바뀝니다. 그리는 일은 roomart.js(바닥, 벽, 기둥)와 lighting.js(기둥의 불꽃)가 하고,
// 이 파일은 그 둘이 같이 묻는 것만 가집니다(roomart.js가 lighting.js를 가져다 쓰므로, 둘이 같이 쓰는 것은 그 앞에 있어야 합니다)
//
//   envNew()        지금 방을 새 것으로 그릴지: env.materials.on이 켜져 있고 지금 바이옴이 탑의 것(전투 방, 보스 방)일 때.
//                   **로비와 정비소(바이옴 lobby. tower: false)는 언제나 예전 것입니다**(디렉터: 재배치 예정이라 건드리지 않습니다)
//   envTexture()    public/textures/ 안의 그림을 불러 둡니다(한 번 부르면 같은 것을 돌려줍니다). 그림이 늦게 와도 재질이 이 물체를 가리키고 있어 온 순간부터 보입니다
//   matchGain()     그림의 평균 밝기를 "지금의 색"에 맞추는 배수(아래)
//   pillarKit()     기둥 모델에서 뽑은 부품(돌, 발광). 모델을 아직 못 불렀으면 null → 그동안은 예전 기둥(원기둥)이 나옵니다
//   envKey()        겉모습을 다시 그려야 하는지를 가리는 이름표: 개발자 모드가 값을 바꾸거나 기둥 모델이 막 불러졌을 때 달라집니다(room.js의 updateEnvLook이 매 프레임 봅니다)
//
// 밝기 맞추기(env.floor.matchValue와 같은 생각): 텍스처는 무채색이고 색은 지금처럼 바이옴과 조명이 입힙니다.
//   그림을 그대로 곱하면 평균 밝기만큼 어두워지므로(평균 0.5면 화면에서 절반), 재질의 색에 "1 ÷ 평균 밝기"를 곱해 둡니다.
//   그러면 그림에서 평균 밝기인 픽셀이 지금의 색 그대로 나오고, 그보다 밝은 곳은 조금 밝게, 금과 얼룩은 어둡게 나옵니다(방 전체의 밝기는 그대로).
//   곱하는 값은 계산용 색(선형)의 배수라서 평균 밝기(화면의 값)를 계산용 값으로 바꿔 나눕니다
// ─────────────────────────────────────────────

// 지금 방을 새 환경 재질로 그릴지
export function envNew() {
  const biome = CONFIG.env.biomes[CONFIG.env.biome];
  return CONFIG.env.materials.on === true && biome.tower !== false;
}

// ── 그림 ──
const textures = {};   // 파일 이름 → THREE.Texture

// file: public/textures/ 안의 이름("env/floor_base.jpg"). repeat: 되풀이해서 까는 그림인지(벽)
export function envTexture(file, repeat) {
  if (!textures[file]) {
    const url = import.meta.env.BASE_URL + "textures/" + file;
    const texture = new THREE.TextureLoader().load(url, undefined, undefined, function () {
      console.warn("환경 그림을 불러오지 못했습니다(그 면은 색만 나옵니다): " + url);
    });
    texture.colorSpace = THREE.SRGBColorSpace;
    // 비스듬히 내려다보는 바닥과 벽이 뭉개지지 않게(화면에서 타일 한 장이 약 96픽셀이라 256픽셀 그림을 줄여 그립니다)
    texture.anisotropy = Math.min(CONFIG.env.materials.anisotropy, renderer.capabilities.getMaxAnisotropy());
    if (repeat) {
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
    }
    textures[file] = texture;
  }
  return textures[file];
}

// 화면에 보이는 밝기 v(0 ~ 1)를 계산용 밝기로
function toLinear(v) {
  return new THREE.Color().setRGB(v, v, v, THREE.SRGBColorSpace).r;
}

// 평균 밝기가 mean(화면의 값. 0 ~ 1)인 그림을 지금의 색에 맞추는 배수(재질의 색에 곱합니다)
export function matchGain(mean) {
  return 1 / toLinear(Math.min(1, Math.max(0.05, mean)));
}

// ── 기둥 모델 ──
// 모델(models의 env.pillar.model)에서 부품을 한 번 뽑아 둡니다: 돌(텍스처가 든 재질)과 발광(env.pillar.glowMaterial이라는 이름의 재질).
//   stone, glow  도형(반지름 1칸 기준. 놓을 때 가로·세로에 기둥의 크기를 곱합니다. 높이는 그대로). stone에는 꼭짓점 색을 넣을 칸(color)이 있습니다
//   map          돌의 그림(모델 파일에 든 것) / mean  그 그림의 평균 밝기(아래 atlasMean) / doubleSided  모델의 재질이 양면인지
//   half         받침의 한 변의 절반(파일에서는 1.01) / height  꼭대기의 높이(3.02)
let kit = null;
let kitFailed = false;   // 모델은 불러졌는데 부품을 못 뽑았을 때(메시가 없음): 다시 시도하지 않습니다(예전 원기둥으로 둡니다)

// 돌의 그림이 "기둥의 겉면에서" 평균 얼마나 밝은지(화면의 값 0 ~ 1): 삼각형마다 그림의 색을 몇 점 읽어 삼각형의 넓이로 평균합니다.
// 그림 전체의 평균을 쓰지 않는 이유: 그림에는 쓰지 않는 칸과 조금만 쓰는 어두운 칸이 섞여 있어서, 겉면에 실제로 보이는 비율과 다릅니다.
// 그림을 읽지 못하면 null(맞추지 않고 env.pillar.textureMean을 씁니다)
function atlasMean(geometry, map) {
  const image = map && map.image;
  if (!image || !geometry.attributes.uv) return null;
  try {
    const size = 128;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(image, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size).data;
    const valueAt = function (u, v) {
      // 모델의 그림은 뒤집지 않으므로(flipY 끔) v가 그대로 위에서부터의 자리입니다. 뒤집는 그림이면 거꾸로 읽습니다
      const px = Math.min(size - 1, Math.max(0, Math.floor((u - Math.floor(u)) * size)));
      const vv = map.flipY ? 1 - v : v;
      const py = Math.min(size - 1, Math.max(0, Math.floor((vv - Math.floor(vv)) * size)));
      const i = (py * size + px) * 4;
      return Math.max(data[i], data[i + 1], data[i + 2]) / 255;
    };
    const pos = geometry.attributes.position;
    const uv = geometry.attributes.uv;
    const index = geometry.index;
    const count = index ? index.count : pos.count;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    let sum = 0;
    let area = 0;
    for (let i = 0; i < count; i += 3) {
      const ia = index ? index.getX(i) : i, ib = index ? index.getX(i + 1) : i + 1, ic = index ? index.getX(i + 2) : i + 2;
      a.fromBufferAttribute(pos, ia); b.fromBufferAttribute(pos, ib); c.fromBufferAttribute(pos, ic);
      const w = b.sub(a).cross(c.sub(a)).length() / 2;
      if (w <= 0) continue;
      // 삼각형 안의 일곱 점: 가운데, 가운데와 꼭짓점 사이 셋, 변의 가운데 셋
      const ua = uv.getX(ia), va = uv.getY(ia), ub = uv.getX(ib), vb = uv.getY(ib), uc = uv.getX(ic), vc = uv.getY(ic);
      const points = [[1 / 3, 1 / 3, 1 / 3], [0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]];
      let value = 0;
      for (const p of points) value += valueAt(ua * p[0] + ub * p[1] + uc * p[2], va * p[0] + vb * p[1] + vc * p[2]);
      sum += value / points.length * w;
      area += w;
    }
    return area > 0 ? sum / area : null;
  } catch (error) {
    return null;
  }
}

export function pillarKit() {
  if (kit) return kit;
  if (kitFailed) return null;
  const cfg = CONFIG.env.pillar;
  const copy = getModel(cfg.model);
  if (!copy) return null;
  copy.updateMatrixWorld(true);
  let stone = null;
  let glow = null;
  copy.traverse(function (child) {
    if (!child.isMesh) return;
    if (child.material.name === cfg.glowMaterial) glow = child;
    else if (!stone) stone = child;
  });
  if (!stone) {
    releaseModel(copy);
    kitFailed = true;
    console.warn("기둥 모델에서 메시를 찾지 못했습니다(예전 원기둥으로 그립니다): " + cfg.model);
    return null;
  }
  // 도형은 복사해서 모델의 배율과 방향을 구워 넣습니다(원본은 models.js의 것이라 고치지 않습니다)
  const bake = function (mesh) { return mesh.geometry.clone().applyMatrix4(mesh.matrixWorld); };
  const stoneGeometry = bake(stone);
  stoneGeometry.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(stoneGeometry.attributes.position.count * 3).fill(1), 3));
  stoneGeometry.computeBoundingBox();
  const box = stoneGeometry.boundingBox;
  const map = stone.material.map || null;
  const measured = atlasMean(stoneGeometry, map);
  kit = {
    stone: stoneGeometry,
    glow: glow ? bake(glow) : null,
    map: map,
    mean: measured !== null ? measured : cfg.textureMean,
    measured: measured !== null,
    doubleSided: stone.material.side === THREE.DoubleSide,
    half: Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z),
    height: box.max.y,
  };
  releaseModel(copy);   // 복사본의 재질만 지웁니다(도형과 그림은 원본과 같이 씁니다)
  return kit;
}

// 겉모습을 다시 그려야 하는지를 가리는 이름표(개발자 모드가 바꾸는 값들 + 기둥 모델이 불러졌는지)
export function envKey() {
  const env = CONFIG.env;
  return [env.materials.on ? "new" : "old", pillarKit() ? "kit" : "nokit", env.pillar.hitScale, env.wall.cap.overhang, env.pillar.fire.height, env.floor.textureMatch, env.floor.textureSeams, env.floor.grain].join("|");
}

// 도구용: 새 환경 재질이 쓰는 그림들의 크기와 그래픽 메모리 어림(가로 × 세로 × 4바이트 × 축소본 4/3)
export function envTextureInfo() {
  const list = [];
  const add = function (name, texture) {
    const image = texture && texture.image;
    if (!image || !image.width) return;
    list.push({ name: name, width: image.width, height: image.height, bytes: Math.round(image.width * image.height * 4 * (texture.generateMipmaps ? 4 / 3 : 1)) });
  };
  for (const file in textures) add(file, textures[file]);
  if (kit && kit.map) add("pillar_brazier.glb의 그림", kit.map);
  return list;
}
