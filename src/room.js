import * as THREE from "three";
import { CONFIG } from "./config.js";
import { rand, randInt, disposeObject } from "./utils.js";
import { scene } from "./scene.js";
import { room } from "./state.js";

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

// 방 생성: 크기와 기둥 배치가 매번 달라집니다
export function buildRoom() {
  disposeObject(roomGroup);
  roomGroup.clear();
  room.pillars = [];
  room.doors = [];

  const w = Math.round(rand(CONFIG.room.minW, CONFIG.room.maxW));
  const h = Math.round(rand(CONFIG.room.minH, CONFIG.room.maxH));
  room.halfW = w / 2;
  room.halfH = h / 2;

  const floorMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({ color: 0x2a303b, roughness: 0.95 })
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

  // 문 2개 (위쪽 벽). type은 나중에 일반/엘리트/특별 방으로 확장할 자리입니다
  const doorXs = [-w / 4, w / 4];
  for (const x of doorXs) {
    const mat = new THREE.MeshStandardMaterial({
      color: 0x3a3f4a, emissive: 0x000000, roughness: 0.6,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.8, 0.5), mat);
    mesh.position.set(x, 1.4, -room.halfH - 0.1);
    roomGroup.add(mesh);
    room.doors.push({ x: x, z: -room.halfH + 0.6, mesh: mesh, mat: mat, type: "normal" });
  }
}

export function openDoors() {
  for (const door of room.doors) {
    door.mat.color.set(0x2f7f6c);
    door.mat.emissive.set(0x5fd3b3);
    door.mat.emissiveIntensity = 0.9;
  }
}
