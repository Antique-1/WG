import * as THREE from "three";
import { CONFIG } from "./config.js";

// ─────────────────────────────────────────────
// 기본 장면: 렌더러, 카메라, 조명
// ─────────────────────────────────────────────
export const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

export const scene = new THREE.Scene();
// 방 밖(허공)의 색은 바이옴의 void입니다. 방을 만들 때 roomart.js가 그 바이옴의 색으로 다시 맞춥니다
scene.background = new THREE.Color(CONFIG.env.biomes[CONFIG.env.biome].void);

// 카메라: 직교(멀어도 크기가 같게 보임)와 원근(멀면 작게 보임) 가운데 CONFIG.camera.projection에 적힌 것을 씁니다.
// 보는 각도와 위치는 둘이 같습니다. 직교 카메라는 "화면에 들어오는 범위"를 상하좌우 길이로 정합니다
const isOrtho = CONFIG.camera.projection === "orthographic";
export const camera = isOrtho
  ? new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200)
  : new THREE.PerspectiveCamera(CONFIG.camera.fov, 1, 0.1, 200);

// 화면 비율에 맞춰 카메라가 보는 범위를 다시 계산합니다(처음 한 번, 그리고 창 크기가 바뀔 때마다)
function fitCamera() {
  const aspect = window.innerWidth / window.innerHeight;
  if (isOrtho) {
    const halfH = CONFIG.camera.angles[CONFIG.camera.angle].viewHeight / 2;
    camera.left = -halfH * aspect;
    camera.right = halfH * aspect;
    camera.top = halfH;
    camera.bottom = -halfH;
  } else {
    camera.aspect = aspect;
  }
  camera.updateProjectionMatrix();
}
// 카메라의 자리: 캐릭터에서 본 카메라의 위치(CAMERA_BASE)와 카메라가 보는 점(캐릭터의 조금 앞, LOOK_AHEAD).
// 눕힌 각도(CONFIG.camera.angles의 pitch: 바닥에서 올려 잰 각도)와 거리(distance)에서 계산합니다.
// 처음부터 쓰던 값(위치 (0, 25, 15), 보는 점 (0, 0, 1.5))은 각도 약 61.6도, 거리 약 28.4에 해당합니다
const LOOK_AHEAD = 1.5;
const CAMERA_BASE = new THREE.Vector3();
function applyCameraAngle() {
  const angle = CONFIG.camera.angles[CONFIG.camera.angle];
  const pitch = angle.pitch * Math.PI / 180;
  CAMERA_BASE.set(0, Math.sin(pitch) * CONFIG.camera.distance, LOOK_AHEAD + Math.cos(pitch) * CONFIG.camera.distance);
  camera.position.copy(CAMERA_BASE);
  camera.lookAt(0, 0, LOOK_AHEAD);
  camera.updateMatrixWorld();
  fitCamera();
}
applyCameraAngle();

// 디버그: 카메라의 각도를 CONFIG.camera.angles에 적힌 다음 것으로 바꿉니다. 바뀐 각도의 이름(label)을 돌려줍니다.
// main.js가 C 키에 걸어 둡니다(각도끼리 견줘 보는 용도. 새로 고치면 CONFIG에 적힌 각도로 돌아갑니다).
// 화면을 마주 보는 판(빛무리)의 자리는 카메라의 방향에서 나오므로, 부른 쪽이 방의 겉모습을 다시 그려야 합니다
export function cycleCameraAngle() {
  CONFIG.camera.angle = (CONFIG.camera.angle + 1) % CONFIG.camera.angles.length;
  applyCameraAngle();
  return CONFIG.camera.angles[CONFIG.camera.angle].label;
}

// 환경광: 장면 전체를 고르게 비추는 빛(하늘 쪽 색, 땅 쪽 색). 조명을 받는 물체(캐릭터, 몹, 상자, 방 안 기둥)에만 영향을 줍니다
const AMBIENT_SKY = 0xcfd8ff;   // 바이옴 조명색을 섞기 전의 기본 하늘색
const ambient = new THREE.HemisphereLight(AMBIENT_SKY, 0x20242c, 1.1);
scene.add(ambient);

// 환경광에 바이옴의 조명색을 섞습니다. amount는 섞는 비율(0 = 기본 색 그대로, 1 = 조명색으로 완전히 바뀜).
// 방을 만들 때 lighting.js가 부릅니다
const tintColor = new THREE.Color();
export function setAmbientTint(colorHex, amount) {
  ambient.color.set(AMBIENT_SKY).lerp(tintColor.set(colorHex), amount);
}
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
// 그림자는 조명 주변 일정 범위(아래 ±18)에만 그려집니다.
// 방이 그보다 크므로 조명도 플레이어를 따라다니게 합니다(followTarget에서 위치 갱신)
const SUN_OFFSET = new THREE.Vector3(8, 18, 6);
sun.position.copy(SUN_OFFSET);
scene.add(sun.target);   // 조명이 비추는 지점. 장면에 넣어야 위치 변경이 반영됩니다
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -18;
sun.shadow.camera.right = 18;
sun.shadow.camera.top = 18;
sun.shadow.camera.bottom = -18;
scene.add(sun);

window.addEventListener("resize", function () {
  fitCamera();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// 카메라와 그림자용 조명이 target(플레이어 위치)을 따라가게 합니다.
// 각도는 그대로 두고 위치만 같이 옮기므로 플레이어가 항상 화면의 같은 자리에 보입니다.
// shake는 화면 흔들림 세기로, 그만큼 카메라 위치를 무작위로 흔듭니다
export function followTarget(target, shake) {
  camera.position.set(
    target.x + CAMERA_BASE.x + (Math.random() - 0.5) * shake,
    CAMERA_BASE.y,
    target.z + CAMERA_BASE.z + (Math.random() - 0.5) * shake
  );
  sun.position.copy(target).add(SUN_OFFSET);
  sun.target.position.copy(target);
}
