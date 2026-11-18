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

// ── 카메라 ──
// 직교 카메라와 원근 카메라를 둘 다 만들어 두고, 지금 쓰는 쪽을 camera로 내보냅니다.
// (게임 중에 바꿀 수 있어서 camera는 "지금 쓰는 카메라"를 가리키는 이름입니다. 다른 파일은 쓸 때마다 이 이름으로 읽습니다)
// 설정은 CONFIG.camera: 투영 방식(projection), 눕힌 각도(angle), 화면에 담는 방식(framing)
const orthoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
const perspCamera = new THREE.PerspectiveCamera(30, 1, 1, 400);
export let camera = orthoCamera;

const LOOK_AHEAD = 1.5;              // "캐릭터를 따라감": 카메라가 캐릭터보다 이만큼 앞(화면 아래쪽)을 봅니다
const back = new THREE.Vector3();    // 보는 점에서 카메라 쪽으로 가는 방향(눕힌 각도에서 나옵니다)
let distance = 0;                    // 보는 점에서 카메라까지의 거리
let roomInfo = null;                 // 지금 방의 크기(frameRoom이 받습니다). "방에 맞춤"에 씁니다
// "방에 맞춤"일 때 카메라가 볼 수 있는 점(세로 위치)의 범위.
//   lookTop     이 값일 때 뒤쪽 벽의 문틀 꼭대기가 화면 맨 위에 옵니다(더 앞을 보면 문틀이 잘립니다)
//   lookBottom  이 값일 때 앞쪽 벽의 바닥등이 화면 맨 아래에 옵니다(더 뒤를 보면 바닥등이 잘립니다)
let roomFit = false;
let lookTop = 0;
let lookBottom = 0;

function current(list, index) {
  return list[Math.max(0, Math.min(list.length - 1, index))];
}

// 카메라를 "보는 점 (x, 0, z)에서 back 방향으로 distance만큼 떨어진 자리"에 놓습니다. 방향은 눕힌 각도로 정해져 있어 바뀌지 않습니다
function placeCamera(x, z) {
  camera.position.set(x + back.x * distance, back.y * distance, z + back.z * distance);
}

// 보는 점의 세로 위치가 lookZ일 때, 점 (0, y, z)가 화면의 세로 어디에 오는지(-1 맨 아래 ~ 1 맨 위)
const probe = new THREE.Vector3();
function screenY(lookZ, y, z) {
  placeCamera(0, lookZ);
  camera.updateMatrixWorld();
  return probe.set(0, y, z).project(camera).y;
}

// 점 (0, y, z)가 화면의 세로 want(-1 ~ 1) 자리에 오게 하는 보는 점의 세로 위치를 찾습니다.
// 보는 점이 앞으로(z가 커지는 쪽) 갈수록 화면 속의 점은 위로 올라가므로, 범위를 반씩 좁혀 가며 찾습니다(이분법)
function solveLook(y, z, want) {
  let low = -300;
  let high = 300;
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    if (screenY(mid, y, z) < want) low = mid;
    else high = mid;
  }
  return (low + high) / 2;
}

// 지금 설정(투영 방식, 각도, 화면에 담는 방식, 방의 크기, 창의 크기)에 맞춰 카메라를 다시 맞춥니다
function setupCamera() {
  const cfg = CONFIG.camera;
  const projection = current(cfg.projections, cfg.projection);
  const angle = current(cfg.angles, cfg.angle);
  const framing = current(cfg.framings, cfg.framing);
  const isOrtho = projection.type !== "perspective";
  const aspect = window.innerWidth / window.innerHeight;
  camera = isOrtho ? orthoCamera : perspCamera;

  // 방향: 눕힌 각도만으로 정해집니다
  const pitch = angle.pitch * Math.PI / 180;
  back.set(0, Math.sin(pitch), Math.cos(pitch));
  camera.position.copy(back);
  camera.lookAt(0, 0, 0);

  roomFit = framing.type === "room" && roomInfo !== null;
  // 화면의 세로 절반에 들어오는 범위(보는 점의 깊이에서, 칸)
  //   캐릭터를 따라감: 각도마다 정해 둔 viewHeight
  //   방에 맞춤: 바닥의 좌우 폭이 화면 폭의 fill만큼 차도록
  const halfView = roomFit ? roomInfo.halfW / cfg.fill / aspect : angle.viewHeight / 2;
  if (isOrtho) {
    orthoCamera.left = -halfView * aspect;
    orthoCamera.right = halfView * aspect;
    orthoCamera.top = halfView;
    orthoCamera.bottom = -halfView;
    distance = cfg.distance;
  } else {
    // 원근 카메라: 시야각이 좁을수록 같은 범위를 담으려면 멀리 물러나야 합니다
    let fov = projection.fov;
    if (roomFit && projection.backRatio) {
      // 방의 뒤쪽 폭 ÷ 앞쪽 폭 = (거리 − 방의 깊이 절반) ÷ (거리 + 방의 깊이 절반). 이 값이 backRatio 이상이 되는 거리를 구하고,
      // 그 거리에서 같은 범위가 화면에 담기도록 시야각을 좁힙니다(방의 깊이는 카메라가 보는 방향으로 잰 것)
      const reach = roomInfo.halfH * Math.cos(pitch);
      const need = reach * (1 + projection.backRatio) / (1 - projection.backRatio);
      fov = Math.min(fov, Math.atan(halfView / need) * 360 / Math.PI);
    }
    perspCamera.fov = fov;
    perspCamera.aspect = aspect;
    distance = halfView / Math.tan(fov * Math.PI / 360);
  }
  const fitDepth = function () {
    if (!isOrtho) {
      perspCamera.near = Math.max(1, distance - 80);
      perspCamera.far = distance + 100;
    }
    camera.updateProjectionMatrix();
    if (roomFit) {
      lookTop = solveLook(roomInfo.topHeight + cfg.topMargin, -roomInfo.halfH, 1);
      lookBottom = solveLook(0, roomInfo.halfH + cfg.bottomMargin, -1);
    }
  };
  fitDepth();
  if (roomFit && !isOrtho) {
    // 원근 카메라에서는 앞쪽 바닥이 화면 한가운데보다 넓게 보입니다. 가장 앞을 볼 때 방의 앞쪽 귀퉁이가
    // 화면 폭의 maxFill을 넘으면 그만큼 뒤로 물러납니다(몇 번 되풀이하면 맞습니다)
    for (let i = 0; i < 4; i++) {
      placeCamera(0, lookBottom <= lookTop ? (lookBottom + lookTop) / 2 : lookBottom);
      camera.updateMatrixWorld();
      const edge = Math.abs(probe.set(roomInfo.halfW, 0, roomInfo.halfH).project(camera).x);
      if (edge <= cfg.maxFill) break;
      distance *= edge / cfg.maxFill;
      fitDepth();
    }
  }
  placeCamera(0, LOOK_AHEAD);
  camera.updateMatrixWorld();
}
setupCamera();

// 방이 새로 만들어졌을 때 room.js가 부릅니다. "방에 맞춤"일 때 이 크기에 맞춰 카메라를 다시 맞춥니다.
//   info: { halfW, halfH 걸을 수 있는 범위의 절반 크기, topHeight 뒤쪽 벽에서 화면에 담을 높이(문틀 꼭대기) }
export function frameRoom(info) {
  roomInfo = info;
  setupCamera();
}

// 지금 카메라가 "방에 맞춤"인지(room.js가 팻말을 어디에 놓을지 정하는 데 씁니다)
export function isRoomFraming() {
  return current(CONFIG.camera.framings, CONFIG.camera.framing).type === "room";
}

// 지금 카메라 설정을 한 줄로(디버그 키를 눌렀을 때 화면에 띄웁니다)
export function cameraLabel() {
  const cfg = CONFIG.camera;
  return current(cfg.projections, cfg.projection).label + " · " + current(cfg.angles, cfg.angle).label + " · " +
    current(cfg.framings, cfg.framing).label;
}

// 디버그: 카메라 설정 하나를 목록의 다음 것으로 바꿉니다. what: "projection"(투영 방식), "angle"(눕힌 각도), "framing"(화면에 담는 방식).
// main.js가 P, C, F 키에 걸어 둡니다(견줘 보는 용도. 새로 고치면 CONFIG에 적힌 번호로 돌아갑니다).
// 화면을 마주 보는 판(빛무리)과 팻말의 자리가 카메라에 달려 있으므로, 부른 쪽이 방의 겉모습을 다시 그려야 합니다
export function cycleCamera(what) {
  const cfg = CONFIG.camera;
  cfg[what] = (cfg[what] + 1) % cfg[what + "s"].length;
  setupCamera();
  return cameraLabel();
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
  setupCamera();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// 카메라와 그림자용 조명이 target(플레이어 위치)을 따라가게 합니다.
// 각도는 그대로 두고 위치만 같이 옮기므로 플레이어가 항상 화면의 같은 자리에 보입니다.
// shake는 화면 흔들림 세기로, 그만큼 카메라 위치를 무작위로 흔듭니다
export function followTarget(target, shake) {
  let x = target.x;
  let z = target.z + LOOK_AHEAD;
  if (roomFit) {
    // 방에 맞춤: 좌우로는 방의 한가운데에 고정. 세로는 방이 다 들어오면 가운데에 멈춰 있고,
    // 넘치면 "문틀 꼭대기가 화면 맨 위에 오는 자리"와 "바닥등이 화면 맨 아래에 오는 자리" 사이에서 캐릭터를 따라갑니다
    x = 0;
    if (lookBottom <= lookTop) z = (lookBottom + lookTop) / 2;
    else z = Math.max(lookTop, Math.min(lookBottom, z));
  }
  placeCamera(x + (Math.random() - 0.5) * shake, z + (Math.random() - 0.5) * shake);
  sun.position.copy(target).add(SUN_OFFSET);
  sun.target.position.copy(target);
}
