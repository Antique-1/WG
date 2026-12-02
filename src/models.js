import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { CONFIG } from "./config.js";
import { renderer } from "./scene.js";

// ─────────────────────────────────────────────
// 3D 모델(.glb) 불러오기
//
// 모델 파일은 public/models/ 폴더에 두고, CONFIG.models에 한 줄씩 등록합니다.
// 게임이 켜질 때 등록된 모델을 전부 미리 불러 두고, 쓰는 쪽은 getModel("이름")으로 복사본을 받아 갑니다.
// 아직 다 못 불렀거나 파일이 없으면 getModel이 null을 돌려주므로, 쓰는 쪽은 임시 도형으로 대신합니다
// (모델 파일 하나가 빠져도 게임이 멈추지 않게 하기 위해서입니다)
//
// 원본의 도형과 그림(텍스처)은 복사본들이 같이 씁니다. 복사본을 치울 때는 utils.js의 disposeObject가 아니라
// 이 파일의 releaseModel을 씁니다. disposeObject로 지우면 원본의 그림까지 그래픽 메모리에서 내려가서,
// 다음에 같은 모델이 나올 때 다시 올리느라 화면이 잠깐 멈춥니다
//
// 뼈대 있는 모델(2026-11-29. G-1단계): 한 파일에 든 뼈대, 뼈대에 묶인 메시, 뼈에 붙인 물체(무기), 여러 동작(clip)을 같이 불러 둡니다.
//   - 복사본은 뼈대째 복사합니다(보통의 복사는 메시가 원본의 뼈를 그대로 가리켜서 복사본이 움직이지 않습니다)
//   - 동작은 modelClips("이름")으로 받습니다. 동작을 게임 상태에 잇는 것은 actor.js
//   - CONFIG.models에 palette: true인 모델은 파일에 든 그림을 버리고 공용 팔레트 그림(CONFIG.palette) 한 장을 입힙니다
//   - modelInfo("이름")은 삼각형 수, 뼈 수, 재질 수, 그림 수, 동작의 이름과 길이를 세어 예산(CONFIG.modelBudget)과 견줍니다
// ─────────────────────────────────────────────

const loaded = {};   // 이름 → 다 불러온 원본 (THREE.Group)
const clips = {};    // 이름 → 그 파일에 든 동작들 (THREE.AnimationClip의 배열)
const infos = {};    // 이름 → 세어 둔 숫자(modelInfo)

// 금속 재질은 주변이 비쳐 보여야 금속처럼 보입니다(주변이 없으면 거의 검게 나옵니다).
// 이 게임의 장면에는 비칠 배경이 없으므로, 밝은 방 모양의 가짜 주변을 한 번 만들어 모델의 재질에만 입힙니다.
// 장면 전체(scene.environment)에 넣지 않는 이유: 임시 도형들의 밝기까지 바뀌어 지금까지 맞춘 화면이 달라지기 때문입니다
const pmrem = new THREE.PMREMGenerator(renderer);
const envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
pmrem.dispose();

// 공용 팔레트 그림: 한 칸이 한 색이라 "가장 가까운 픽셀"로 읽고 축소본(밉맵)을 만들지 않습니다(칸의 경계에서 이웃 색이 섞이지 않게).
// glb의 UV는 위쪽이 0이라 그림을 뒤집지 않습니다(flipY 끔). 모델보다 늦게 불러와도 재질이 이 물체를 가리키고 있어서 불러온 순간부터 보입니다
const paletteTexture = new THREE.TextureLoader().load(
  import.meta.env.BASE_URL + "textures/" + CONFIG.palette.file,
  undefined,
  undefined,
  function () { console.warn("팔레트 그림을 불러오지 못했습니다(npm run palette로 만듭니다): " + CONFIG.palette.file); }
);
paletteTexture.colorSpace = THREE.SRGBColorSpace;
paletteTexture.flipY = false;
paletteTexture.magFilter = THREE.NearestFilter;
paletteTexture.minFilter = THREE.NearestFilter;
paletteTexture.generateMipmaps = false;

// 원본을 훑어 수용 기준의 숫자를 셉니다(같은 재질·그림을 여러 메시가 쓰면 한 번만 셉니다)
function countModel(name, root, animations) {
  const info = CONFIG.models[name];
  const materials = new Set();
  const textures = new Set();
  const bones = new Set();
  let triangles = 0;
  let skinned = false;
  let extraMaps = 0;
  root.traverse(function (child) {
    if (child.isBone) bones.add(child);
    if (!child.isMesh) return;
    const geometry = child.geometry;
    triangles += (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3;
    if (child.isSkinnedMesh) skinned = true;
    for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
      materials.add(material);
      if (material.map) textures.add(material.map);
      for (const key of ["normalMap", "roughnessMap", "metalnessMap", "aoMap", "emissiveMap"]) {
        if (material[key]) { textures.add(material[key]); extraMaps += 1; }
      }
    }
  });
  const budget = CONFIG.modelBudget;
  const role = info.role || null;
  const limit = role ? budget.triangles[role] : null;
  const over = [];
  if (limit && triangles > limit) over.push("삼각형 " + triangles + " > " + limit);
  if (role && bones.size > budget.bones) over.push("뼈 " + bones.size + " > " + budget.bones);
  // 모델의 설정에 materials가 적혀 있으면 그 모델만 그 수까지 허용합니다(2026-12-02: 화로 기둥은 돌과 발광, 재질 둘로 만든 모델입니다)
  const materialLimit = info.materials || budget.materials;
  if (role && materials.size > materialLimit) over.push("재질 " + materials.size + " > " + materialLimit);
  if (role && (textures.size > budget.textures || extraMaps > 0)) over.push("텍스처 " + textures.size + "장(한 장만. 노멀 맵 같은 다른 그림 " + extraMaps + "개)");
  return {
    name: name, role: role, triangles: triangles, bones: bones.size, materials: materials.size, textures: textures.size, extraMaps: extraMaps, skinned: skinned,
    clips: animations.map(function (clip) { return { name: clip.name, seconds: clip.duration }; }),
    over: over,   // 예산을 넘은 항목(비어 있으면 예산 안)
  };
}

const loader = new GLTFLoader();
for (const name in CONFIG.models) {
  const info = CONFIG.models[name];
  // BASE_URL: 게임이 올라간 주소의 앞부분(개발 중에는 "/"). 하위 폴더에 배포해도 경로가 맞도록 붙입니다
  const url = import.meta.env.BASE_URL + "models/" + info.file;
  loader.load(
    url,
    function (gltf) {
      const root = gltf.scene;
      root.scale.setScalar(info.scale);
      root.rotation.y = info.rotationY * Math.PI / 180;
      // 숫자는 파일에 든 그대로를 셉니다(팔레트로 바꿔 입히기 전에: 파일이 다른 그림을 들고 왔는지 알 수 있게)
      infos[name] = countModel(name, root, gltf.animations || []);
      root.traverse(function (child) {
        if (!child.isMesh) return;
        child.castShadow = true;
        if (info.palette) {
          if (child.material.map && child.material.map !== paletteTexture) child.material.map.dispose();
          child.material.map = paletteTexture;
          child.material.metalness = 0;   // 금속 재질은 쓰지 않습니다(docs/ART_DIRECTION.md의 에셋 수용 기준)
        }
        if (info.envIntensity > 0) {
          child.material.envMap = envMap;
          child.material.envMapIntensity = info.envIntensity;
        }
      });
      clips[name] = gltf.animations || [];
      loaded[name] = root;
      if (infos[name].over.length > 0) console.warn("모델 \"" + name + "\"이 예산을 넘습니다: " + infos[name].over.join(", "));
    },
    undefined,
    function (error) {
      // 파일이 없거나 깨졌을 때: 게임은 임시 도형으로 계속 돌아갑니다
      console.warn("모델을 불러오지 못했습니다: " + url, error);
    }
  );
}

// name 모델의 복사본을 돌려줍니다. 아직 못 불렀으면 null.
// 재질은 복사본마다 따로 만듭니다(복사본 하나의 색이나 빛을 바꿔도 다른 복사본과 원본이 변하지 않게). 그림은 같이 씁니다.
// 뼈대 있는 모델은 뼈대째 복사합니다(복사본마다 제 뼈를 가져야 따로 움직입니다)
export function getModel(name) {
  const source = loaded[name];
  if (!source) return null;
  const copy = infos[name].skinned ? cloneSkinned(source) : source.clone(true);
  copy.traverse(function (child) {
    if (child.isMesh) child.material = child.material.clone();
  });
  return copy;
}

// name 모델의 파일에 든 동작들(THREE.AnimationClip의 배열). 아직 못 불렀거나 동작이 없으면 빈 배열. 복사본들이 같이 씁니다(동작은 뼈의 이름으로 이어집니다)
export function modelClips(name) {
  return clips[name] || [];
}

// name 모델의 숫자: { triangles, bones, materials, textures, extraMaps, skinned, clips: [{ name, seconds }], over: [예산을 넘은 항목] }. 아직 못 불렀으면 null
export function modelInfo(name) {
  return infos[name] || null;
}

// getModel로 받은 복사본을 다 썼을 때 부릅니다. 복사본마다 따로 만든 재질만 지우고,
// 원본과 같이 쓰는 도형과 그림은 그대로 둡니다
export function releaseModel(copy) {
  copy.traverse(function (child) {
    if (child.isMesh) child.material.dispose();
  });
}

// 복사본 안의 재질을 전부 모아 돌려줍니다 (색이나 빛을 한꺼번에 바꿀 때 씁니다)
export function modelMaterials(copy) {
  const list = [];
  copy.traverse(function (child) {
    if (child.isMesh) list.push(child.material);
  });
  return list;
}
