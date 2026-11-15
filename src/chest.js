import * as THREE from "three";
import { CONFIG } from "./config.js";
import { disposeObject } from "./utils.js";
import { scene } from "./scene.js";
import { collide } from "./room.js";
import { player } from "./player.js";

// ─────────────────────────────────────────────
// 방 가운데에 놓이는 물체: 황금 상자 또는 침식 상점
// (일반·엘리트 전투 방에는 상자가 없습니다. 그 방의 보상은 몹이 떨어뜨리는 환금 조각입니다 → drop.js)
// 한 방에 하나만 있고, 플레이어가 몸으로 닿으면 사라지면서 "무엇에 닿았는지"를 알려 줍니다.
// 닿았을 때 실제로 무슨 일이 일어나는지(보상 지급, 상점 열기)는 floor.js가 정합니다
// ─────────────────────────────────────────────
const TOUCH_DIST = 1.4;   // 이 거리 안으로 들어오면 닿은 것으로 봅니다

let current = null;   // 지금 방에 놓여 있는 물체. 없으면 null. { kind, mesh }

// kind 종류의 물체를 방 가운데에 놓습니다. kind: "gold"(황금 상자), "timeshop"(침식 상점)
export function placeCenterObject(kind) {
  clearCenterObject();

  let mesh;
  if (kind === "timeshop") {
    // 침식 상점: 빛나는 받침대
    mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.7, 0.9, 1.2, 8),
      new THREE.MeshStandardMaterial({
        color: CONFIG.timeShop.color, emissive: CONFIG.timeShop.color, emissiveIntensity: 0.6, roughness: 0.4,
      })
    );
    mesh.position.y = 0.6;
  } else {
    // 상자: 종류마다 색이 다릅니다
    const color = CONFIG.chest[kind].color;
    mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 0.9, 0.9),
      new THREE.MeshStandardMaterial({ color: color, emissive: color, emissiveIntensity: 0.35, roughness: 0.5 })
    );
    mesh.position.y = 0.45;
  }
  mesh.castShadow = true;

  // 가운데에 기둥이 있으면 그 옆으로 밀어내서 놓습니다
  const spot = new THREE.Vector3(0, 0, 0);
  collide(spot, 0.9);
  mesh.position.x = spot.x;
  mesh.position.z = spot.z;

  scene.add(mesh);
  current = { kind: kind, mesh: mesh };
}

// 놓여 있는 물체를 치웁니다 (새 방을 만들 때 호출)
export function clearCenterObject() {
  if (!current) return;
  scene.remove(current.mesh);
  disposeObject(current.mesh);
  current = null;
}

// 지금 방에 물체가 놓여 있는지
export function hasCenterObject() {
  return current !== null;
}

// 매 프레임 호출: 플레이어가 물체에 닿았으면 물체를 치우고 그 종류를 돌려줍니다. 아니면 null
export function takeTouchedObject() {
  if (!current) return null;
  const dx = player.position.x - current.mesh.position.x;
  const dz = player.position.z - current.mesh.position.z;
  if (Math.hypot(dx, dz) > TOUCH_DIST) return null;

  const kind = current.kind;
  clearCenterObject();
  return kind;
}
