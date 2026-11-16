import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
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
// ─────────────────────────────────────────────

const loaded = {};   // 이름 → 다 불러온 원본 (THREE.Group)

// 금속 재질은 주변이 비쳐 보여야 금속처럼 보입니다(주변이 없으면 거의 검게 나옵니다).
// 이 게임의 장면에는 비칠 배경이 없으므로, 밝은 방 모양의 가짜 주변을 한 번 만들어 모델의 재질에만 입힙니다.
// 장면 전체(scene.environment)에 넣지 않는 이유: 임시 도형들의 밝기까지 바뀌어 지금까지 맞춘 화면이 달라지기 때문입니다
const pmrem = new THREE.PMREMGenerator(renderer);
const envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
pmrem.dispose();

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
      root.traverse(function (child) {
        if (!child.isMesh) return;
        child.castShadow = true;
        child.material.envMap = envMap;
        child.material.envMapIntensity = info.envIntensity;
      });
      loaded[name] = root;
    },
    undefined,
    function (error) {
      // 파일이 없거나 깨졌을 때: 게임은 임시 도형으로 계속 돌아갑니다
      console.warn("모델을 불러오지 못했습니다: " + url, error);
    }
  );
}

// name 모델의 복사본을 돌려줍니다. 아직 못 불렀으면 null.
// 재질은 복사본마다 따로 만듭니다(복사본 하나의 색이나 빛을 바꿔도 다른 복사본과 원본이 변하지 않게). 그림은 같이 씁니다
export function getModel(name) {
  const source = loaded[name];
  if (!source) return null;
  const copy = source.clone(true);
  copy.traverse(function (child) {
    if (child.isMesh) child.material = child.material.clone();
  });
  return copy;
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
