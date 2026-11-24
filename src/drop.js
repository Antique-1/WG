import * as THREE from "three";
import { CONFIG } from "./config.js";
import { rand } from "./utils.js";
import { scene } from "./scene.js";
import { game } from "./state.js";
import { showToast } from "./toast.js";
import { COINS, coinById, rollMobCoins, makeChange } from "./coins.js";
import { addLoot } from "./progress.js";
import { collide } from "./room.js";
import { player } from "./player.js";

// ─────────────────────────────────────────────
// 떨어진 환금 재화(동 / 은 / 금): 몹이 죽을 때, 황금 상자가 열릴 때, 침식 제단에 바쳤을 때 쏟아지는 보상
// 무엇이 몇 개 나오는지는 coins.js가 정하고, 이 파일은 그것을 탑에 떨어뜨리고 움직이고 줍습니다.
// (아래 주석의 "조각"은 떨어져 있는 재화 한 개를 가리킵니다. 리롤권도 같은 방식으로 움직여서 여기에 같이 있습니다)
//
// 조각 하나의 일생은 두 구간입니다.
//   1) 흩어짐: 죽은 자리에서 튀어나와 잠깐(CONFIG.drop.scatterTime) 사방으로 퍼집니다
//   2) 빨려 옴: 그 뒤에는 플레이어 쪽으로 점점 빠르게 날아오고, 닿으면 환금 아이템으로 들어갑니다
// 걸어가서 줍는 과정이 없습니다. 탑에서는 시간이 목숨이라 줍는 데 시간을 쓰게 하지 않기 위해서입니다.
//
// 무슨 재화인지는 조각을 만드는 순간에 정해 두고, 플레이어에게 닿는 순간에 그 재화의 값을 더합니다.
// 방을 떠나거나 탑을 끝낼 때 아직 날아오는 중인 조각은 collectAllDrops가 그 자리에서 전부 줍니다
// ─────────────────────────────────────────────

// 조각은 모양이 전부 같아서(임시 도형: 팔면체) 도형은 하나, 재질은 재화마다 하나씩만 만들어 같이 씁니다.
// (같이 쓰는 것이므로 조각을 지울 때 메모리 해제(dispose)를 하지 않습니다)
// 재화의 구분은 색과 크기로 합니다(CONFIG.loot.coins의 color, scale, glow)
const cfg = CONFIG.drop;
const geometry = new THREE.OctahedronGeometry(cfg.size);
const coinMats = {};   // 재화 id → 재질
for (const coin of COINS) {
  coinMats[coin.id] = new THREE.MeshStandardMaterial({
    color: coin.color, emissive: coin.color, emissiveIntensity: coin.glow, roughness: 0.4,
  });
}

// 리롤권: 엘리트가 떨어뜨리는 금색 표. 보상의 신호색(금색)이고, 조각과 구분되게 납작한 네모(카드) 모양입니다.
// 조각과 똑같이 튀어나왔다가 빨려 오고, 주우면 환금 아이템이 아니라 리롤권 수(game.rerollTickets)가 늘어납니다
const ticketGeometry = new THREE.BoxGeometry(cfg.size * 2.2, cfg.size * 0.35, cfg.size * 1.5);
const ticketMat = new THREE.MeshStandardMaterial({
  color: CONFIG.colors.reward, emissive: CONFIG.colors.reward, emissiveIntensity: 0.9, roughness: 0.3,
});

// 지금 떠 있는 조각 목록. { mesh, vx, vz, age, coin, ticket, delay, toast }
// (무기 강화석 조각은 2026-11-24에 강화석과 같이 없앴습니다)
const pieces = [];

// 조각 하나를 position 자리에서 튀어나오게 합니다. coinId는 재화의 id("copper", "silver", "gold"), null이면 리롤권(값 없음)입니다.
// delay: 흩어진 뒤 빨려 오기 시작할 때까지 더 기다리는 시간(한 몹이 떨어뜨린 것을 차례로 들어오게)
// toast: 주울 때 띄울 알림 문구(없으면 null)
function addPiece(position, coinId, delay, toast) {
  const coin = coinId ? coinById(coinId) : null;
  const mesh = coin ? new THREE.Mesh(geometry, coinMats[coin.id]) : new THREE.Mesh(ticketGeometry, ticketMat);
  if (coin) mesh.scale.setScalar(coin.scale);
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
    coin: coin,          // 재화의 정보(CONFIG.loot.coins의 한 항목). 리롤권이면 null
    ticket: !coin,
    delay: delay || 0,
    toast: toast || null,
  });
}

// 디버그용 모형(debugview.js): 가만히 떠 있는 재화 하나(coinId: "copper", "silver", "gold"). 줍지 못하고 움직이지 않습니다.
// 도형과 재질은 게임의 조각과 같은 것을 쓰므로 치울 때 해제하지 않습니다
export function makeDropDummy(coinId) {
  const coin = coinById(coinId) || COINS[0];
  const mesh = new THREE.Mesh(geometry, coinMats[coin.id]);
  mesh.scale.setScalar(coin.scale);
  mesh.position.y = cfg.height;
  return mesh;
}

// 몹이 죽었을 때: position 자리에서 드랍 count묶음을 튀어나오게 합니다(일반 몹 1묶음, 엘리트 6 ~ 8묶음).
// 묶음마다 따로 굴립니다: 동은 확정, 은과 금은 확률(CONFIG.drop. 층이 오르면 은·금의 확률이 오릅니다. coins.js의 rollMobCoins).
// 떨어진 것들은 값이 작은 것부터 stagger초씩 차례로 빨려 옵니다(동이 다다닥 들어오고 금이 마지막).
// 금은 주울 때 알림을 띄웁니다(몹에게서는 드물게 나오는 것이라 놓치지 않게)
export function spawnDrops(position, count) {
  const total = {};   // 이번에 떨어뜨릴 재화의 개수(묶음을 전부 굴려 더한 것)
  for (let i = 0; i < count; i++) {
    const rolled = rollMobCoins(game.floor);
    for (const id in rolled) total[id] = (total[id] || 0) + rolled[id];
  }
  let order = 0;   // 이번에 떨어진 것 전체에서의 순서(차례로 들어오게)
  for (const coin of COINS) {   // COINS는 값이 작은 것부터
    for (let k = 0; k < (total[coin.id] || 0); k++) {
      const toast = coin.id === "gold" ? coin.name + "! (+" + coin.value + ")" : null;
      addPiece(position, coin.id, order * cfg.stagger, toast);
      order += 1;
    }
  }
}

// 엘리트가 죽었을 때: position 자리에서 리롤권 count장을 튀어나오게 합니다(CONFIG.rooms.eliteRerollTickets)
export function spawnTickets(position, count) {
  for (let i = 0; i < count; i++) addPiece(position, null);
}

// 황금 상자가 열렸을 때, 침식 제단에 바쳤을 때: 정해진 값(total)을 동/은/금으로 바꿔서 한꺼번에 쏟습니다.
// 재화의 값을 전부 더하면 정확히 total입니다(바꾸는 규칙은 coins.js의 makeChange). 쏟은 개수 묶음을 돌려줍니다(알림 문구용)
export function spawnCoins(position, total) {
  const counts = makeChange(total);
  for (const coin of COINS) {
    for (let k = 0; k < (counts[coin.id] || 0); k++) addPiece(position, coin.id);
  }
  return counts;
}

// 조각 하나를 줍습니다: 그 재화의 값을 환금 아이템에 더하고(리롤권이면 리롤권 수를 늘리고) 화면에서 지웁니다
function collect(piece) {
  if (piece.ticket) game.rerollTickets += 1;
  else addLoot(piece.coin.value, piece.coin.id, piece.mesh.position);   // 주운 자리는 가방으로 날아가는 연출의 출발점입니다
  if (piece.toast) showToast(piece.toast);
  // (효과음 자리) 재화를 주웠을 때. 동 / 은 / 금마다 다른 소리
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
