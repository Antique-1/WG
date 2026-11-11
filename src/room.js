import * as THREE from "three";
import { CONFIG } from "./config.js";
import { rand, randInt, disposeObject, hexToCss } from "./utils.js";
import { scene } from "./scene.js";
import { room } from "./state.js";
import { rollDoorReward, rewardInfo } from "./reward.js";

// ─────────────────────────────────────────────
// 방: 생성, 문, 벽·기둥 충돌
// ─────────────────────────────────────────────
const roomGroup = new THREE.Group();
scene.add(roomGroup);

// 방 벽과 기둥 밖으로 밀어내는 충돌 처리 (원 기준)
export function collide(pos, radius) {
  pos.x = Math.max(-room.halfW + radius, Math.min(room.halfW - radius, pos.x));
  pos.z = Math.max(-room.halfH + radius, Math.min(room.halfH - radius, pos.z));
  for (const p of room.pillars) {
    const dx = pos.x - p.x;
    const dz = pos.z - p.z;
    const dist = Math.hypot(dx, dz);
    const min = radius + p.r;
    if (dist < min && dist > 0.0001) {
      pos.x = p.x + (dx / dist) * min;
      pos.z = p.z + (dz / dist) * min;
    }
  }
}

// 문 위에 띄우는 글자 팻말을 만듭니다.
// 3D 화면에는 글자를 바로 쓸 수 없어서, 보이지 않는 캔버스(그림판)에 글자를 그린 뒤
// 그 그림을 항상 카메라를 바라보는 판(Sprite)에 붙입니다
function makeLabel(text, cssColor) {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "rgba(16, 20, 28, 0.88)";
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = cssColor;
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 250, 58);
  ctx.fillStyle = cssColor;
  ctx.font = 'bold 30px "Malgun Gothic", "Noto Sans KR", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 128, 34);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
  sprite.scale.set(4, 1, 1);
  return sprite;
}

// 방 생성. 크기와 기둥 배치가 매번 달라집니다.
// options.boss가 true면 보스 방: 크기가 정해져 있고 기둥과 문이 없습니다
export function buildRoom(options = {}) {
  const isBoss = options.boss === true;

  disposeObject(roomGroup);
  roomGroup.clear();
  room.pillars = [];
  room.doors = [];

  const w = isBoss ? CONFIG.boss.roomW : Math.round(rand(CONFIG.room.minW, CONFIG.room.maxW));
  const h = isBoss ? CONFIG.boss.roomH : Math.round(rand(CONFIG.room.minH, CONFIG.room.maxH));
  room.halfW = w / 2;
  room.halfH = h / 2;

  const floorMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({ color: isBoss ? 0x2b2530 : 0x2a303b, roughness: 0.95 })
  );
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.receiveShadow = true;
  roomGroup.add(floorMesh);

  const wallMat = new THREE.MeshStandardMaterial({ color: 0x4a5261, roughness: 0.9 });
  const wallDefs = [
    [w + 1, 0.5, 0, -room.halfH - 0.25],
    [w + 1, 0.5, 0, room.halfH + 0.25],
    [0.5, h, -room.halfW - 0.25, 0],
    [0.5, h, room.halfW + 0.25, 0],
  ];
  for (const d of wallDefs) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(d[0], 2, d[1]), wallMat.clone());
    wall.position.set(d[2], 1, d[3]);
    wall.castShadow = true;
    wall.receiveShadow = true;
    roomGroup.add(wall);
  }

  if (isBoss) return;

  // 기둥 (문 앞과 시작 지점은 비워 둠)
  const pillarCount = randInt(CONFIG.room.minPillars, CONFIG.room.maxPillars);
  for (let i = 0; i < pillarCount; i++) {
    const r = rand(0.7, 1.1);
    const x = rand(-room.halfW + 3, room.halfW - 3);
    const z = rand(-room.halfH + 3.5, room.halfH - 4.5);
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(r, r, 2.4, 20),
      new THREE.MeshStandardMaterial({ color: 0x596273, roughness: 0.85 })
    );
    pillar.position.set(x, 1.2, z);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    roomGroup.add(pillar);
    room.pillars.push({ x: x, z: z, r: r });
  }

  // 문 2개 (위쪽 벽). 문마다 보상 종류를 무작위로 뽑아 걸고, 문 위 팻말에 보여 줍니다.
  // 그 문으로 들어가서 다음 방을 깨면 그 보상을 받습니다
  const doorXs = [-w / 4, w / 4];
  for (const x of doorXs) {
    const reward = rollDoorReward();
    const info = rewardInfo(reward);

    const mat = new THREE.MeshStandardMaterial({
      color: 0x3a3f4a, emissive: 0x000000, roughness: 0.6,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.8, 0.5), mat);
    mesh.position.set(x, 1.4, -room.halfH - 0.1);
    roomGroup.add(mesh);

    const label = makeLabel(info.label, hexToCss(info.color));
    label.position.set(x, 3.9, -room.halfH - 0.1);
    roomGroup.add(label);

    room.doors.push({ x: x, z: -room.halfH + 0.6, mesh: mesh, mat: mat, reward: reward });
  }
}

// 문을 엽니다. 보상 종류의 색으로 빛나게 해서 열렸음을 알립니다
export function openDoors() {
  for (const door of room.doors) {
    const color = rewardInfo(door.reward).color;
    door.mat.color.set(color);
    door.mat.emissive.set(color);
    door.mat.emissiveIntensity = 0.7;
  }
}
