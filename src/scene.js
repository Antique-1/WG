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

// "캐릭터를 따라감"일 때의 상태
const look = { x: 0, z: 0 };         // 카메라가 지금 보는 점(바닥 위). 캐릭터 쪽으로 부드럽게 따라갑니다
let lookSnap = true;                 // 다음 프레임에 따라가는 과정 없이 바로 그 자리로 옮길지(방이 새로 만들어졌을 때)
let halfViewWidth = 0;               // 보는 점의 깊이에서 화면의 가로 절반에 들어오는 범위(칸)
let followFit = false;               // 방의 크기를 알고 있어서 확대와 가장자리 제한을 쓰는지
// 가장자리 제한: 보는 점이 벗어나면 안 되는 범위. 방이 화면보다 작은 방향은 min > max가 되고, 그때는 가운데에 고정합니다
let lookMinX = 0;
let lookMaxX = 0;
let lookMinZ = 0;
let lookMaxZ = 0;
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
  followFit = framing.type !== "room" && roomInfo !== null;
  // 화면의 세로 절반에 들어오는 범위(보는 점의 깊이에서, 칸)
  //   캐릭터를 따라감(방이 아직 없을 때도): 화면의 가로에 타일 follow.viewTilesAcross칸이 보이도록. 방 크기와 관계없이 같은 확대입니다
  //   방에 맞춤: 바닥의 좌우 폭이 화면 폭의 fill만큼 차도록
  let halfView = cfg.follow.viewTilesAcross * CONFIG.env.tileSize / 2 / aspect;
  if (roomFit) halfView = roomInfo.halfW / cfg.fill / aspect;
  halfViewWidth = halfView * aspect;
  if (isOrtho) {
    orthoCamera.left = -halfView * aspect;
    orthoCamera.right = halfView * aspect;
    orthoCamera.top = halfView;
    orthoCamera.bottom = -halfView;
    distance = cfg.distance;
  } else {
    // 원근 카메라: 시야각이 좁을수록 같은 범위를 담으려면 멀리 물러나야 합니다
    let fov = projection.fov;
    if (roomInfo !== null && projection.backRatio) {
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
    if (followFit) {
      // 가장자리 제한: 화면에 벽 바깥이 edge만큼만 보이는 자리까지만 갈 수 있습니다.
      //   세로: "벽에서 edge만큼 바깥의 바닥 점"이 화면의 맨 위(뒤쪽)·맨 아래(앞쪽)에 딱 걸리는 자리
      //   가로: 방의 절반 + edge − 화면의 가로 절반
      const edge = cfg.follow.edgeTiles * CONFIG.env.tileSize;
      // (뒤쪽은 방이 backEdge를 따로 주면 그만큼까지 봅니다: 로비의 대문처럼 높은 문이 화면 위로 잘리지 않게)
      lookMinZ = solveLook(0, -roomInfo.halfH - (roomInfo.backEdge || edge), 1);
      lookMaxZ = solveLook(0, roomInfo.halfH + edge, -1);
      lookMaxX = roomInfo.halfW + edge - halfViewWidth;
      lookMinX = -lookMaxX;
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
  placeCamera(look.x, look.z);
  camera.updateMatrixWorld();
}
setupCamera();

// 방이 새로 만들어졌을 때 room.js가 부릅니다. "방에 맞춤"일 때 이 크기에 맞춰 카메라를 다시 맞춥니다.
//   info: { halfW, halfH 걸을 수 있는 범위의 절반 크기, topHeight 뒤쪽 벽에서 화면에 담을 높이(문틀 꼭대기),
//           backEdge "캐릭터를 따라감"일 때 뒤쪽 벽 너머로 화면에 담는 거리(칸. 적지 않으면 follow.edgeTiles) }
// 디버그용: 화면의 가로에 보이는 타일의 수를 step만큼 바꾸고(범위 안에서) 바뀐 값을 돌려줍니다
export function changeViewTiles(step) {
  const cfg = CONFIG.camera.follow;
  cfg.viewTilesAcross = Math.max(cfg.viewTilesRange[0], Math.min(cfg.viewTilesRange[1], cfg.viewTilesAcross + step));
  setupCamera();
  return cfg.viewTilesAcross;
}

export function frameRoom(info) {
  roomInfo = info;
  lookSnap = true;   // 새 방에서는 그전 방의 자리에서 미끄러져 오지 않고 바로 캐릭터를 비춥니다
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
// 해의 자리(보는 점에서 해까지)는 CONFIG.sun의 "방향 + 그림자 길이"에서 계산합니다(디렉터, 2026-12-02. 그전에는 숫자 셋 (8, 18, 6)이었습니다):
//   높이 h, 바닥에서의 거리 = h × shadow(그림자 길이), 그 방향 = +z에서 +x로 angle도. 전체 거리는 distance라서 h = distance ÷ √(1 + shadow²)
//   지금 값을 넣으면 (8, 18, 6)이 나옵니다(계산의 끝자리 오차는 소수 아홉째 자리에서 반올림해 없앱니다: 그전과 똑같은 자리)
//
// 그림자 방식(2026-12-04. CONFIG.sun.mode. 비교 중):
//   "all"     해를 통째로: 빛 하나(sun)가 조명도 주고 그림자도 드리웁니다. 먹 그림자(ink.js)도 같은 방향을 봅니다. 기본 = 그전과 같은 화면
//   "shadow"  바닥 그림자만: 빛이 둘입니다. sun은 그전의 해(CONFIG.sun.shade) 그대로 조명과 먹 그림자의 방향을 정하고 그림자는 드리우지 않습니다.
//             shadowSun은 세기가 0이라 아무것도 밝히지 않고 **그림자만** 드리웁니다(바닥의 그림자 받이는 빛의 세기와 관계없이 "그림자가 진 곳"을 칠합니다).
//             알아 둘 것: 조명을 받는 물체에 지는 그림자(기둥에 드리우던 캐릭터의 그림자)는 이 방식에서는 생기지 않습니다(세기 0인 빛의 그림자는 가릴 빛이 없습니다)
const SUN_OFFSET = new THREE.Vector3();      // 명암을 정하는 해의 자리(보는 점에서)
const SHADOW_OFFSET = new THREE.Vector3();   // 바닥 그림자를 드리우는 해의 자리("all"이면 위와 같습니다)
// 해가 있는 쪽의 방향(길이 1). 먹 그림자(ink.js)가 "해를 향한 면인지"를 가릴 때 씁니다. **같은 물체를 고쳐 씁니다**(가져다 쓰는 쪽은 값을 따로 담아 두지 않고 쓸 때마다 읽습니다).
// "shadow" 방식에서는 명암을 정하는 해(그전의 해)의 방향입니다: 그림자만 옮겨도 먹 그림자는 달라지지 않습니다
export const sunDirection = new THREE.Vector3();
const shadowDirection = new THREE.Vector3();   // 바닥 그림자를 드리우는 해의 방향
const shadowSun = new THREE.DirectionalLight(0xffffff, 0);   // 그림자만 드리우는 빛("shadow" 방식에서만 장면에 넣습니다)
let sunKey = "";   // 지금 자리를 계산할 때의 설정(달라지면 다시 계산합니다)

function offsetOf(angleDeg, shadow, distance, out) {
  const angle = angleDeg * Math.PI / 180;
  const height = distance / Math.sqrt(1 + shadow * shadow);
  const flat = height * shadow;
  const round = function (v) { return Math.round(v * 1e9) / 1e9; };
  return out.set(round(Math.sin(angle) * flat), round(height), round(Math.cos(angle) * flat));
}

// 그림자를 드리우는 빛(방식에 따라 sun이나 shadowSun)
function shadowCaster() {
  return CONFIG.sun.mode === "shadow" ? shadowSun : sun;
}

// 해의 자리와 방식을 지금 설정에 맞춥니다. followTarget이 매 프레임 부릅니다(달라졌을 때만 계산합니다. 개발자 모드의 버튼은 CONFIG.sun의 값만 바꾸면 됩니다)
function placeSun() {
  const cfg = CONFIG.sun;
  const split = cfg.mode === "shadow";
  const key = cfg.angle + "|" + cfg.shadow + "|" + cfg.distance + "|" + cfg.mode + "|" + cfg.shade.angle + "|" + cfg.shade.shadow;
  if (key === sunKey) return;
  sunKey = key;
  offsetOf(cfg.angle, cfg.shadow, cfg.distance, SHADOW_OFFSET);
  if (split) offsetOf(cfg.shade.angle, cfg.shade.shadow, cfg.distance, SUN_OFFSET);
  else SUN_OFFSET.copy(SHADOW_OFFSET);
  sunDirection.copy(SUN_OFFSET).normalize();
  shadowDirection.copy(SHADOW_OFFSET).normalize();
  // 그림자를 드리우는 빛을 바꿉니다(빛의 수가 달라지면 재질들이 한 번 다시 준비됩니다: 버튼을 누른 순간 한 번 멈칫합니다)
  sun.castShadow = !split;
  if (split && !shadowSun.parent) {
    scene.add(shadowSun);
    scene.add(shadowSun.target);
  } else if (!split && shadowSun.parent) {
    scene.remove(shadowSun);
    scene.remove(shadowSun.target);
  }
}
scene.add(sun.target);   // 조명이 비추는 지점. 장면에 넣어야 위치 변경이 반영됩니다
sun.castShadow = true;
shadowSun.castShadow = true;
scene.add(sun);
placeSun();
sun.position.copy(SUN_OFFSET);

// ── 그림자가 그려지는 범위(2026-12-04에 고침) ──
// 그림자는 그림자용 카메라(빛의 방향에서 내려다본 네모)가 담는 범위에만 그려집니다.
// 그전: 플레이어를 가운데에 둔 ±18칸의 고정된 네모. 네모가 해의 방향을 축으로 돌아서, 방향에 따라 화면 안인데도 네모 밖인 몹이 그림자 없이 섰습니다
//       (지금의 해에서는 옆으로 29칸부터라 화면 밖이었지만, 똑바로 뒤(0도)에서는 19칸부터였습니다. docs/ART_DIRECTION.md의 G-19).
// 지금: **화면에 보이는 바닥(화면의 네 귀퉁이가 닿는 바닥의 네 점)을 빛의 방향에서 봤을 때의 네모**에 boxMargin을 더한 범위를 매 프레임 잡습니다.
//       바닥의 한 점에 지는 그림자와 그 그림자를 드리운 물체는 빛의 방향에서 보면 같은 자리라서, 보이는 바닥을 덮으면 그 위에 지는 그림자가 전부 그려집니다.
//       해의 방향, 그림자 길이, 화면의 확대가 무엇이든 따라갑니다. 그림의 크기는 그전의 촘촘함(mapDensity)이 되게 맞춥니다(mapMax까지)
const UP = new THREE.Vector3(0, 1, 0);
const boxCenter = new THREE.Vector3();
const boxX = new THREE.Vector3();
const boxY = new THREE.Vector3();
const rayA = new THREE.Vector3();
const rayB = new THREE.Vector3();
const groundHit = new THREE.Vector3();
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const shadowBox = { left: -18, right: 18, bottom: -18, top: 18, map: 2048 };   // 지금 잡혀 있는 범위(도구가 읽습니다)

// 화면의 점(-1 ~ 1)이 닿는 바닥(y = 0)의 점
function groundAt(nx, ny, out) {
  rayA.set(nx, ny, -1).unproject(camera);
  rayB.set(nx, ny, 1).unproject(camera).sub(rayA);
  const t = rayB.y < -1e-6 ? -rayA.y / rayB.y : 1;   // (카메라는 언제나 바닥을 내려다봅니다. 바닥에 닿지 않는 시선이면 먼 쪽 끝을 씁니다)
  return out.copy(rayA).addScaledVector(rayB, t);
}

function fitShadowBox(light, direction) {
  const cfg = CONFIG.sun;
  groundAt(0, 0, boxCenter);
  // 그림자용 카메라의 가로·세로 축(three.js가 빛의 자리에서 보는 점을 바라보게 놓는 방식 그대로: 가로 = 위 × 방향, 세로 = 방향 × 가로)
  boxX.crossVectors(UP, direction).normalize();
  boxY.crossVectors(direction, boxX);
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity, toward = 0;
  for (const c of CORNERS) {
    groundAt(c[0], c[1], groundHit).sub(boxCenter);
    const x = groundHit.dot(boxX), y = groundHit.dot(boxY);
    left = Math.min(left, x); right = Math.max(right, x);
    bottom = Math.min(bottom, y); top = Math.max(top, y);
    toward = Math.max(toward, groundHit.dot(direction));   // 해 쪽으로 가장 가까운 바닥까지의 거리(빛을 그보다 멀리 둡니다)
  }
  const m = cfg.boxMargin;
  left -= m; right += m; bottom -= m; top += m;
  // 그림의 크기: 그전의 촘촘함이 되게(256픽셀 단위로 올림)
  const map = Math.min(cfg.mapMax, Math.max(1024, Math.ceil(Math.max(right - left, top - bottom) * cfg.mapDensity / 256) * 256));
  const cam = light.shadow.camera;
  if (Math.abs(cam.left - left) > 1e-3 || Math.abs(cam.right - right) > 1e-3 || Math.abs(cam.bottom - bottom) > 1e-3 || Math.abs(cam.top - top) > 1e-3) {
    cam.left = left; cam.right = right; cam.bottom = bottom; cam.top = top;
    cam.updateProjectionMatrix();
  }
  if (light.shadow.mapSize.x !== map) {
    light.shadow.mapSize.set(map, map);
    if (light.shadow.map) { light.shadow.map.dispose(); light.shadow.map = null; }   // 다음 프레임에 새 크기로 다시 만듭니다
  }
  shadowBox.left = left; shadowBox.right = right; shadowBox.bottom = bottom; shadowBox.top = top; shadowBox.map = map;
  // 빛의 자리: 보이는 바닥의 어느 점보다도 해 쪽으로 멀리(앞쪽 범위에 잘리지 않게). 방향만 같으면 조명은 달라지지 않습니다
  light.target.position.copy(boxCenter);
  light.position.copy(boxCenter).addScaledVector(direction, cfg.distance + toward + m + 8);
}

window.addEventListener("resize", function () {
  setupCamera();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// 카메라와 그림자용 조명이 target(플레이어 위치)을 따라가게 합니다.
// 각도는 그대로 두고 위치만 같이 옮기므로 플레이어가 항상 화면의 같은 자리에 보입니다.
// shake는 화면 흔들림 세기로, 그만큼 카메라 위치를 무작위로 흔듭니다
// 도구용: 지금 해의 자리(보는 점에서 해까지)와 그림자용 카메라의 범위
//   offset · direction 명암을 정하는 해 / shadowOffset · shadowDirection 바닥 그림자를 드리우는 해("all"이면 같습니다) / box 그림자가 그려지는 범위(빛의 방향에서 본 네모. 칸)
export function sunInfo() {
  const light = shadowCaster();
  const cam = light.shadow.camera;
  return { offset: SUN_OFFSET.toArray(), direction: sunDirection.toArray(), shadowOffset: SHADOW_OFFSET.toArray(), shadowDirection: shadowDirection.toArray(), mode: CONFIG.sun.mode,
    box: { left: shadowBox.left, right: shadowBox.right, bottom: shadowBox.bottom, top: shadowBox.top }, half: Math.max(-shadowBox.left, shadowBox.right, -shadowBox.bottom, shadowBox.top),
    near: cam.near, far: cam.far, mapSize: shadowBox.map, bias: light.shadow.bias, normalBias: light.shadow.normalBias, lights: shadowSun.parent ? 2 : 1 };
}

export function followTarget(target, shake, dt, aim) {
  const cfg = CONFIG.camera.follow;
  let x = target.x;
  let z = target.z + cfg.lookAhead;
  if (roomFit) {
    // 방에 맞춤: 좌우로는 방의 한가운데에 고정. 세로는 방이 다 들어오면 가운데에 멈춰 있고,
    // 넘치면 "문틀 꼭대기가 화면 맨 위에 오는 자리"와 "바닥등이 화면 맨 아래에 오는 자리" 사이에서 캐릭터를 따라갑니다
    x = 0;
    if (lookBottom <= lookTop) z = (lookBottom + lookTop) / 2;
    else z = Math.max(lookTop, Math.min(lookBottom, z));
    look.x = x;
    look.z = z;
  } else {
    // 캐릭터를 따라감
    // 1) 조준 보정: 마우스가 가리키는 쪽으로 화면을 조금 밀어 줍니다(마우스가 화면 끝에 있을 때 화면 폭의 aimShift만큼)
    if (aim && cfg.aimShift > 0) {
      const shift = cfg.aimShift * halfViewWidth * 2;
      x += Math.max(-1, Math.min(1, aim.x)) * shift;
      z -= Math.max(-1, Math.min(1, aim.y)) * shift;   // 화면의 위쪽은 방의 뒤쪽(z가 작은 쪽)
    }
    // 2) 가장자리 제한: 방 밖이 너무 많이 보이는 자리로는 가지 않습니다. 방이 화면보다 작은 방향은 방의 가운데에 고정합니다
    if (followFit) {
      x = lookMinX > lookMaxX ? 0 : Math.max(lookMinX, Math.min(lookMaxX, x));
      z = lookMinZ > lookMaxZ ? (lookMinZ + lookMaxZ) / 2 : Math.max(lookMinZ, Math.min(lookMaxZ, z));
    }
    // 3) 감속 보간: 가야 할 자리까지 남은 거리의 일정 비율만큼씩 다가갑니다. 멀면 빨리, 가까우면 천천히 움직여서 살짝 늦게 부드럽게 따라옵니다.
    //    (프레임 시간이 달라져도 같은 빠르기가 되도록 지수 꼴로 계산합니다)
    if (lookSnap || !(cfg.speed > 0) || !(dt > 0)) {
      look.x = x;
      look.z = z;
    } else {
      const step = 1 - Math.exp(-cfg.speed * dt);
      look.x += (x - look.x) * step;
      look.z += (z - look.z) * step;
    }
    lookSnap = false;
  }
  placeCamera(look.x + (Math.random() - 0.5) * shake, look.z + (Math.random() - 0.5) * shake);
  camera.updateMatrixWorld();
  placeSun();   // 해의 방향, 그림자 길이, 그림자 방식의 설정이 바뀌었으면 자리를 다시 계산합니다
  // 그림자를 드리우는 빛: 화면에 보이는 바닥을 덮게 범위와 자리를 잡습니다(2026-12-04. 그전에는 플레이어 둘레 ±18칸)
  fitShadowBox(shadowCaster(), shadowDirection);
  // "바닥 그림자만"일 때의 조명용 빛: 방향만 뜻이 있습니다(그전처럼 플레이어를 따라가게 둡니다)
  if (CONFIG.sun.mode === "shadow") {
    sun.position.copy(target).add(SUN_OFFSET);
    sun.target.position.copy(target);
  }
}
