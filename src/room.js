import * as THREE from "three";
import { CONFIG } from "./config.js";
import { rand, randInt, makeRng, hash01, disposeObject, hexToCss } from "./utils.js";
import { scene } from "./scene.js";
import { game, room } from "./state.js";
import { rollDoorKind, roomInfo } from "./reward.js";
import { buildRoomArt } from "./roomart.js";

// ─────────────────────────────────────────────
// 방: 생성, 문, 벽·기둥 충돌
// 방의 겉모습(바닥 타일, 벽과 문틀, 기둥, 문양)은 roomart.js가 그립니다. 이 파일은 크기·기둥 위치·문짝과 충돌을 맡습니다
// ─────────────────────────────────────────────
const roomGroup = new THREE.Group();   // 문과 팻말
scene.add(roomGroup);

// 방 벽과 기둥 밖으로 밀어내는 충돌 처리 (원 기준)
// 충돌은 벽의 모양과 관계없이 걸을 수 있는 범위(room.halfW, halfH)의 가장자리에서 막힙니다. 벽은 그 선에 맞춰 세워져 있습니다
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

// 길이를 타일 한 칸의 배수로 맞춥니다(바닥 타일이 방 가장자리에서 잘리지 않게)
function snapToTile(length) {
  const t = CONFIG.env.tileSize;
  return Math.max(t, Math.round(length / t) * t);
}

// 방 생성. 크기와 기둥 배치가 방마다 달라집니다.
//   options.kind  방 종류(가운데 문양을 고르는 데 씁니다). 적지 않으면 "normal"
//   options.boss  true면 보스 방: 크기가 정해져 있고 기둥과 문이 없습니다
//   options.seed  방 시드(정수). 적지 않으면 이번 판의 시드와 층 번호로 만듭니다
// 방의 크기, 기둥, 바닥 타일 배치는 전부 방 시드에서 나옵니다. 시드가 같으면 같은 방이 만들어집니다
// (문 뒤의 방 종류와 적의 배치는 시드와 관계없이 매번 무작위입니다)
export function buildRoom(options = {}) {
  const isBoss = options.boss === true;
  const kind = isBoss ? "boss" : options.kind || "normal";
  // 보스 방은 층 번호 대신 0을 섞습니다(탑의 층은 1부터라 겹치지 않습니다)
  const seed = options.seed !== undefined ? options.seed : Math.floor(hash01(game.seed, isBoss ? 0 : game.floor) * 4294967296);
  const rng = makeRng(seed);

  disposeObject(roomGroup);
  roomGroup.clear();
  room.pillars = [];
  room.doors = [];
  room.seed = seed;

  const w = snapToTile(isBoss ? CONFIG.boss.roomW : rand(CONFIG.room.minW, CONFIG.room.maxW, rng));
  const h = snapToTile(isBoss ? CONFIG.boss.roomH : rand(CONFIG.room.minH, CONFIG.room.maxH, rng));
  room.halfW = w / 2;
  room.halfH = h / 2;

  // 기둥 (문 앞과 시작 지점은 비워 둠). 보스 방에는 없습니다
  if (!isBoss) {
    const pillarCount = randInt(CONFIG.room.minPillars, CONFIG.room.maxPillars, rng);
    for (let i = 0; i < pillarCount; i++) {
      const r = rand(0.7, 1.1, rng);
      const x = rand(-room.halfW + 3, room.halfW - 3, rng);
      const z = rand(-room.halfH + 3.5, room.halfH - 4.5, rng);
      room.pillars.push({ x: x, z: z, r: r });
    }
  }

  // 문 2개의 가로 위치(뒤쪽 벽). 보스 방에는 문이 없습니다
  const doorXs = isBoss ? [] : [-w / 4, w / 4];

  // 겉모습: 바닥, 벽(문 자리는 뚫고 문틀을 세움), 기둥
  buildRoomArt({ w: w, h: h, kind: kind, seed: seed, pillars: room.pillars, doorXs: doorXs });

  // 문짝과 팻말. 문짝은 문틀 안에 살짝 들어가 서 있고, 열리면 방 종류의 색으로 빛납니다(openDoors).
  // 문마다 그 뒤에 있는 방의 종류를 무작위로 뽑아 걸고, 문 위 팻말에 보여 줍니다
  const doorCfg = CONFIG.env.door;
  const leafHeight = doorCfg.frameHeight - doorCfg.frameWidth;   // 문틀의 윗틀 아래까지
  for (const x of doorXs) {
    const doorKind = rollDoorKind();
    const info = roomInfo(doorKind);

    const mat = new THREE.MeshStandardMaterial({
      color: 0x3a3f4a, emissive: 0x000000, roughness: 0.6,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(doorCfg.width, leafHeight, 0.4), mat);
    mesh.position.set(x, leafHeight / 2, -room.halfH - 0.3);   // 앞면이 벽 면보다 0.1칸 들어가 있습니다
    roomGroup.add(mesh);

    const label = makeLabel(info.label, hexToCss(info.color));
    label.position.set(x, doorCfg.frameHeight + 0.9, -room.halfH - 0.1);
    roomGroup.add(label);

    room.doors.push({ x: x, z: -room.halfH + 0.6, mesh: mesh, mat: mat, kind: doorKind });
  }
}

// 문을 엽니다. 방 종류의 색으로 빛나게 해서 열렸음을 알립니다
export function openDoors() {
  for (const door of room.doors) {
    const color = roomInfo(door.kind).color;
    door.mat.color.set(color);
    door.mat.emissive.set(color);
    door.mat.emissiveIntensity = 0.7;
  }
}
