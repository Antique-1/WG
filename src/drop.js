import * as THREE from "three";
import { CONFIG } from "./config.js";
import { rand } from "./utils.js";
import { scene } from "./scene.js";
import { game } from "./state.js";
import { showToast } from "./toast.js";
import { addLoot, lootValueAt } from "./progress.js";
import { collide } from "./room.js";
import { player } from "./player.js";

// ─────────────────────────────────────────────
// 환금 조각: 몹이 죽을 때 떨어뜨리는 보상
//
// 조각 하나의 일생은 두 구간입니다.
//   1) 흩어짐: 죽은 자리에서 튀어나와 잠깐(CONFIG.drop.scatterTime) 사방으로 퍼집니다
//   2) 빨려 옴: 그 뒤에는 플레이어 쪽으로 점점 빠르게 날아오고, 닿으면 환금 아이템으로 들어갑니다
// 걸어가서 줍는 과정이 없습니다. 탑에서는 시간이 목숨이라 줍는 데 시간을 쓰게 하지 않기 위해서입니다.
//
// 값은 조각을 만드는 순간에 정해 두고, 플레이어에게 닿는 순간에 더합니다.
// 방을 떠나거나 파밍이 끝날 때 아직 날아오는 중인 조각은 collectAllDrops가 그 자리에서 전부 줍니다
// ─────────────────────────────────────────────

// 조각은 모양이 전부 같아서 도형과 재질을 한 번만 만들어 같이 씁니다.
// (같이 쓰는 것이므로 조각을 지울 때 메모리 해제(dispose)를 하지 않습니다)
const cfg = CONFIG.drop;
const geometry = new THREE.OctahedronGeometry(cfg.size);
const normalMat = new THREE.MeshStandardMaterial({
  color: CONFIG.colors.reward, emissive: CONFIG.colors.reward, emissiveIntensity: 0.7, roughness: 0.4,
});
const bigMat = new THREE.MeshStandardMaterial({
  color: CONFIG.colors.rewardBig, emissive: CONFIG.colors.rewardBig, emissiveIntensity: 0.9, roughness: 0.4,
});

// 리롤권: 엘리트가 떨어뜨리는 금색 표. 보상의 신호색(금색)이고, 조각과 구분되게 납작한 네모(카드) 모양입니다.
// 조각과 똑같이 튀어나왔다가 빨려 오고, 주우면 환금 아이템이 아니라 리롤권 수(game.rerollTickets)가 늘어납니다
const ticketGeometry = new THREE.BoxGeometry(cfg.size * 2.2, cfg.size * 0.35, cfg.size * 1.5);
const ticketMat = new THREE.MeshStandardMaterial({
  color: CONFIG.colors.reward, emissive: CONFIG.colors.reward, emissiveIntensity: 0.9, roughness: 0.3,
});

// 지금 떠 있는 조각 목록. { mesh, vx, vz, age, value, big, ticket, delay, toast, kind }
const pieces = [];

// 값이 value인 조각 하나를 position 자리에서 튀어나오게 합니다. big이면 큰 조각 모양, ticket이면 리롤권(값 없음)입니다.
// delay: 흩어진 뒤 빨려 오기 시작할 때까지 더 기다리는 시간(나눠 떨어뜨린 조각을 차례로 들어오게)
// toast: 주울 때 띄울 알림 문구(없으면 null)
// kind: 가방(HUD)의 어느 칸에 셀지(CONFIG.hud.bagItems의 id). 적지 않으면 큰 조각은 "bigPiece", 나머지는 "piece"
function addPiece(position, value, big, ticket, delay, toast, kind) {
  const mesh = new THREE.Mesh(ticket ? ticketGeometry : geometry, ticket ? ticketMat : big ? bigMat : normalMat);
  if (big) mesh.scale.setScalar(cfg.bigScale);
  mesh.position.set(position.x, cfg.height, position.z);
  scene.add(mesh);

  // 튀어나오는 방향과 세기는 조각마다 무작위
  const angle = rand(0, Math.PI * 2);
  const speed = rand(cfg.scatterSpeed * 0.5, cfg.scatterSpeed);
  pieces.push({
    mesh: mesh,
    vx: Math.sin(angle) * speed,
    vz: Math.cos(angle) * speed,
    age: 0,          // 만들어진 뒤 흐른 시간
    value: value,
    big: big,
    ticket: !!ticket,
    delay: delay || 0,
    toast: toast || null,
    kind: kind || (big ? "bigPiece" : "piece"),
  });
}

// 디버그용 모형(debugview.js): 가만히 떠 있는 환금 조각 하나. 줍지 못하고 움직이지 않습니다.
// 도형과 재질은 게임의 조각과 같은 것을 쓰므로 치울 때 해제하지 않습니다
export function makeDropDummy(big) {
  const mesh = new THREE.Mesh(geometry, big ? bigMat : normalMat);
  if (big) mesh.scale.setScalar(cfg.bigScale);
  mesh.position.y = cfg.height;
  return mesh;
}

// 몹이 죽었을 때: position 자리에서 조각 count개를 튀어나오게 합니다.
// 조각마다 따로 값을 정합니다: 그 층 환금 값의 valueRatio배이고, bigChance 확률로 bigMult배짜리 큰 조각이 됩니다.
// 조각 값의 배수(game.dropValueMult)도 곱합니다. 그전에는 침식 상점에서 올렸고, 침식 제단으로 바뀐 뒤(2026-11-18)로는 올리는 곳이 없어 언제나 1입니다
// 조각 하나는 CONFIG.drop.split개로 나뉘어 튀어나오고(값도 나눔. 합은 그대로), splitStagger초씩 차례로 빨려 옵니다.
// 큰 조각이면 나뉜 조각이 전부 큰 조각 모양이고, 알림은 마지막 조각을 주울 때 합계로 한 번만 띄웁니다
export function spawnDrops(position, count) {
  const split = Math.max(1, Math.round(cfg.split || 1));
  let order = 0;   // 이번에 떨어진 조각 전체에서의 순서(차례로 들어오게)
  for (let i = 0; i < count; i++) {
    const big = Math.random() < cfg.bigChance;
    const value = Math.max(1, Math.round(
      lootValueAt(game.floor) * cfg.valueRatio * (big ? cfg.bigMult : 1) * game.dropValueMult
    ));
    // 나누어떨어지지 않는 나머지는 첫 조각에 얹어서 합이 정확히 value가 되게 합니다(값이 split보다 작으면 0인 조각도 생기지만 합은 같습니다)
    const each = Math.floor(value / split);
    const rest = value - each * split;
    for (let k = 0; k < split; k++) {
      const toast = big && k === split - 1 ? "큰 조각! (값 " + value + ")" : null;
      addPiece(position, each + (k === 0 ? rest : 0), big, false, order * cfg.splitStagger, toast);
      order += 1;
    }
  }
}

// 엘리트가 죽었을 때: position 자리에서 리롤권 count장을 튀어나오게 합니다(CONFIG.rooms.eliteRerollTickets)
export function spawnTickets(position, count) {
  for (let i = 0; i < count; i++) addPiece(position, 0, false, true);
}

// 황금 상자가 열렸을 때: 정해진 값(total)을 조각 count개로 똑같이 나눠서 쏟습니다.
// 나누어떨어지지 않는 나머지는 첫 조각에 얹어서, 조각 값의 합이 정확히 total이 되게 합니다
export function spawnLoot(position, total, count) {
  const each = Math.floor(total / count);
  const rest = total - each * count;
  for (let i = 0; i < count; i++) {
    addPiece(position, each + (i === 0 ? rest : 0), false, false, 0, null, "chest");
  }
}

// 조각 하나를 줍습니다: 값을 환금 아이템에 더하고(리롤권이면 리롤권 수를 늘리고) 화면에서 지웁니다
function collect(piece) {
  if (piece.ticket) game.rerollTickets += 1;
  else if (piece.value > 0) addLoot(piece.value, piece.kind, piece.mesh.position);   // 주운 자리는 가방으로 날아가는 연출의 출발점입니다
  if (piece.toast) showToast(piece.toast);
  // (효과음 자리) 조각을 주웠을 때. 큰 조각은 다른 소리
  scene.remove(piece.mesh);
  pieces.splice(pieces.indexOf(piece), 1);
}

// 떠 있는 조각을 지금 전부 줍습니다. 방을 떠날 때와 파밍이 끝날 때 호출합니다.
// 날아오는 도중에 문에 들어가거나 타이머가 끝나도 번 것을 잃지 않게 하기 위해서입니다
export function collectAllDrops() {
  while (pieces.length > 0) collect(pieces[0]);
}

// 매 프레임 호출: 조각을 움직이고, 플레이어에게 닿은 조각을 줍습니다
export function updateDrops(dt) {
  // 도중에 주운 조각이 목록에서 빠져도 순회가 꼬이지 않도록 복사본(slice)을 돕니다
  for (const p of pieces.slice()) {
    const pos = p.mesh.position;
    p.age += dt;
    p.mesh.rotation.y += cfg.spinSpeed * dt;

    if (p.age < cfg.scatterTime + p.delay) {
      // 1) 흩어짐: 처음에는 빠르고 끝으로 갈수록 느려집니다. 살짝 떠올랐다가 내려옵니다.
      //    나눠 떨어뜨린 조각은 흩어진 뒤 제 차례(delay)까지 그 자리에 떠 있습니다
      const t = Math.min(1, p.age / cfg.scatterTime);   // 0에서 시작해 1이 되면 흩어짐 끝
      pos.x += p.vx * (1 - t) * dt;
      pos.z += p.vz * (1 - t) * dt;
      pos.y = cfg.height + cfg.hopHeight * Math.sin(Math.PI * t);
      collide(pos, cfg.size);   // 벽이나 기둥 속으로 들어가지 않게
      continue;
    }

    // 2) 빨려 옴: 플레이어 쪽으로 직선으로 날아옵니다. 시간이 지날수록 빨라져서 도망쳐도 반드시 따라잡습니다
    const dx = player.position.x - pos.x;
    const dz = player.position.z - pos.z;
    const dist = Math.hypot(dx, dz);
    const step = (cfg.pullSpeed + cfg.pullAccel * (p.age - cfg.scatterTime - p.delay)) * dt;
    if (dist <= cfg.pickupDist || step >= dist) {
      collect(p);
      continue;
    }
    pos.x += (dx / dist) * step;
    pos.z += (dz / dist) * step;
    pos.y = cfg.height;
  }
}
