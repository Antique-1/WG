import * as THREE from "three";
import { CONFIG } from "./config.js";
import { rand } from "./utils.js";
import { scene } from "./scene.js";
import { ORBS, orbById, rollMobOrbs, makeOrbs } from "./xp.js";
import { addXp } from "./progress.js";
import { relicById, takeRelic, randomRelic } from "./perk.js";
import { showToast } from "./toast.js";
import { collide } from "./room.js";
import { player } from "./player.js";

// ─────────────────────────────────────────────
// 떨어진 경험치 구슬(작음 / 중간 / 큼): 몹이 죽을 때, 황금 상자가 열릴 때, 침식 제단에 바쳤을 때 쏟아지는 보상
// (디렉터, 2026-11-27. B-1단계: 그전에는 환금 재화 동 / 은 / 금이었습니다. 튀어나오기, 흩어지기, 빨려 오기는 그대로입니다)
// 무엇이 몇 개 나오는지는 xp.js가 정하고, 이 파일은 그것을 탑에 떨어뜨리고 움직이고 줍습니다.
//
// 구슬 하나의 일생은 두 구간입니다.
//   1) 흩어짐: 죽은 자리에서 튀어나와 잠깐(CONFIG.drop.scatterTime) 사방으로 퍼집니다
//   2) 빨려 옴: 그 뒤에는 플레이어 쪽으로 점점 빠르게 날아오고, 닿으면 경험치가 됩니다(progress.js의 addXp)
// 걸어가서 줍는 과정이 없습니다. 탑에서는 시간이 목숨이라 줍는 데 시간을 쓰게 하지 않기 위해서입니다.
//
// 방의 할 일이 끝난 뒤에는 떠 있는 구슬이 다 들어올 때까지 시계가 멈추고(floor.js가 dropsLeft로 기다립니다), 그 뒤에 레벨업 3택과 문이 이어집니다.
// 방을 떠나거나 탑을 끝낼 때 아직 날아오는 중인 구슬은 collectAllDrops가 그 자리에서 전부 줍니다
// ─────────────────────────────────────────────

// 구슬은 모양이 전부 같아서(임시 도형: 팔면체) 도형은 하나, 재질은 구슬마다 하나씩만 만들어 같이 씁니다.
// (같이 쓰는 것이므로 구슬을 지울 때 메모리 해제(dispose)를 하지 않습니다)
// 색은 셋 다 보상의 금색이고(아트 단계에서 다시 정합니다) 구분은 크기와 빛의 세기로 합니다(CONFIG.xp.orbs의 scale, glow)
const cfg = CONFIG.drop;
const geometry = new THREE.OctahedronGeometry(cfg.size);
const orbMats = {};   // 구슬 id → 재질
for (const orb of ORBS) {
  orbMats[orb.id] = new THREE.MeshStandardMaterial({
    color: CONFIG.colors.reward, emissive: CONFIG.colors.reward, emissiveIntensity: orb.glow, roughness: 0.4,
  });
}

// 바닥에 떨어진 유물(디렉터, 2026-11-27. B-2단계): 엘리트가 낮은 확률로 떨어뜨립니다(CONFIG.rooms.eliteRelicChance).
// 구슬과 달리 빨려 오지 않습니다: 죽은 자리에서 튀어나와 멈춘 뒤 제자리에서 돌고, 플레이어가 다가가면 얻습니다(perk.js의 takeRelic).
// **줍지 않고 방을 나가면 놓칩니다**(디렉터, 2026-11-27: 처음에는 방을 나갈 때 얻어 줬습니다). 방을 끝내는 차례(floor.js의 구슬 받기)는 유물을 기다리지 않습니다.
// 떨어졌다는 알림 글은 없습니다(디렉터, 2026-11-27: 나중에 연출 단계에서 빛으로 강조합니다. 지금은 금색으로 빛나는 임시 상자뿐입니다)
// 임시 도형: 금색 상자(보상의 신호색. 구슬과 구분되게 크고 네모납니다). 값은 CONFIG.relics.drop
const relicCfg = CONFIG.relics.drop;
const relicGeometry = new THREE.BoxGeometry(relicCfg.size, relicCfg.size, relicCfg.size);
const relicMat = new THREE.MeshStandardMaterial({
  color: CONFIG.colors.reward, emissive: CONFIG.colors.reward, emissiveIntensity: relicCfg.glow, roughness: 0.3,
});
const relicPieces = [];   // 지금 바닥에 있는 유물 { mesh, vx, vz, age, id }

// 지금 떠 있는 구슬 목록. { mesh, vx, vz, age, orb, delay }
// (리롤권의 금색 표는 2026-11-27에 리롤권과 같이 없앴습니다. 무기 강화석 조각은 2026-11-24에 없앴습니다)
const pieces = [];

// 구슬 하나를 position 자리에서 튀어나오게 합니다. orbId는 구슬의 id("small", "mid", "big")
// delay: 흩어진 뒤 빨려 오기 시작할 때까지 더 기다리는 시간(한 몹이 떨어뜨린 것을 차례로 들어오게)
function addPiece(position, orbId, delay) {
  const orb = orbById(orbId);
  const mesh = new THREE.Mesh(geometry, orbMats[orb.id]);
  mesh.scale.setScalar(orb.scale);
  mesh.position.set(position.x, cfg.height, position.z);
  scene.add(mesh);

  // 튀어나오는 방향과 세기는 구슬마다 무작위
  const angle = rand(0, Math.PI * 2);
  const speed = rand(cfg.scatterSpeed * 0.5, cfg.scatterSpeed);
  pieces.push({
    mesh: mesh,
    vx: Math.sin(angle) * speed,
    vz: Math.cos(angle) * speed,
    age: 0,          // 만들어진 뒤 흐른 시간
    orb: orb,        // 구슬의 정보(CONFIG.xp.orbs의 한 항목)
    delay: delay || 0,
  });
}

// 디버그용 모형(debugview.js): 가만히 떠 있는 구슬 하나(orbId: "small", "mid", "big"). 줍지 못하고 움직이지 않습니다.
// 도형과 재질은 게임의 구슬과 같은 것을 쓰므로 치울 때 해제하지 않습니다
export function makeDropDummy(orbId) {
  const orb = orbById(orbId) || ORBS[0];
  const mesh = new THREE.Mesh(geometry, orbMats[orb.id]);
  mesh.scale.setScalar(orb.scale);
  mesh.position.y = cfg.height;
  return mesh;
}

// 개수 묶음(구슬 id → 개수)을 position 자리에서 쏟습니다. 값이 작은 것부터 gap초씩 차례로 빨려 옵니다(0이면 한꺼번에)
function pour(position, counts, gap) {
  let order = 0;
  for (const orb of ORBS) {   // ORBS는 값이 작은 것부터
    for (let k = 0; k < (counts[orb.id] || 0); k++) {
      addPiece(position, orb.id, order * gap);
      order += 1;
    }
  }
}

// 몹이 죽었을 때: position 자리에서 경험치 count묶음을 튀어나오게 합니다(일반 몹 1묶음, 엘리트 5 ~ 6묶음. enemy.types의 drops).
// 묶음마다 따로 굴립니다: 작은 구슬은 확정, 중간과 큰 구슬은 확률(xp.js의 rollMobOrbs).
// 떨어진 것들은 값이 작은 것부터 stagger초씩 차례로 빨려 옵니다(작은 구슬이 다다닥 들어오고 큰 구슬이 마지막)
export function spawnDrops(position, count) {
  const total = {};   // 이번에 떨어뜨릴 구슬의 개수(묶음을 전부 굴려 더한 것)
  for (let i = 0; i < count; i++) {
    const rolled = rollMobOrbs();
    for (const id in rolled) total[id] = (total[id] || 0) + rolled[id];
  }
  pour(position, total, cfg.stagger);
}

// 황금 상자가 열렸을 때, 침식 제단에 바쳤을 때: 정해진 경험치(total)를 구슬 세 가지로 바꿔서 한꺼번에 쏟습니다.
// 구슬의 값을 전부 더하면 정확히 total입니다(바꾸는 규칙은 xp.js의 makeOrbs). 쏟은 개수 묶음을 돌려줍니다
export function spawnXp(position, total) {
  const counts = makeOrbs(total);
  pour(position, counts, 0);
  return counts;
}

// 엘리트가 죽었을 때: CONFIG.rooms.eliteRelicChance의 확률로 유물 하나를 position 자리에 떨어뜨립니다.
// 등반 중 묶음에서 가지지 않은 것(과 지금 바닥에 떨어져 있지 않은 것) 가운데 무작위입니다(perk.js의 randomRelic). 떨어뜨렸으면 그 유물의 id, 아니면 null.
// forceId를 주면 확률을 굴리지 않고 그 유물을 떨어뜨립니다(확인 도구용)
export function spawnRelicDrop(position, forceId) {
  let id = forceId || null;
  if (!id) {
    if (Math.random() >= CONFIG.rooms.eliteRelicChance) return null;
    const relic = randomRelic(relicPieces.map(function (p) { return p.id; }));
    if (!relic) return null;   // 전부 가졌으면 떨어지지 않습니다
    id = relic.id;
  }
  const mesh = new THREE.Mesh(relicGeometry, relicMat);
  mesh.position.set(position.x, relicCfg.height, position.z);
  mesh.rotation.set(0.6, 0, 0.6);   // 모서리로 서 있는 상자
  scene.add(mesh);
  const angle = rand(0, Math.PI * 2);
  const speed = cfg.scatterSpeed * 0.5;
  relicPieces.push({ mesh: mesh, vx: Math.sin(angle) * speed, vz: Math.cos(angle) * speed, age: 0, id: id });
  // (효과음 자리) 유물이 떨어졌을 때
  return id;
}

// 바닥의 유물 하나를 얻습니다
function collectRelic(piece) {
  const relic = relicById(piece.id);
  if (takeRelic(piece.id, piece.mesh.position, "elite") && relic) showToast("유물 획득: " + relic.name);
  // (효과음 자리) 유물을 얻었을 때
  scene.remove(piece.mesh);
  relicPieces.splice(relicPieces.indexOf(piece), 1);
}

// 지금 바닥에 떨어져 있는 유물의 수(확인 도구용)
export function relicsOnFloor() {
  return relicPieces.length;
}

// 구슬 하나를 줍습니다: 그 구슬의 경험치를 더하고 화면에서 지웁니다
function collect(piece) {
  addXp(piece.orb.value, piece.orb.id, piece.mesh.position);   // 주운 자리는 경험치 막대로 날아가는 연출의 출발점입니다
  // (효과음 자리) 경험치 구슬을 주웠을 때. 작음 / 중간 / 큼마다 다른 소리
  scene.remove(piece.mesh);
  pieces.splice(pieces.indexOf(piece), 1);
}

// 아직 떠 있는 구슬의 수. 방의 할 일을 끝낸 뒤 floor.js가 이것이 0이 될 때까지 기다렸다가 레벨업 3택과 문으로 넘어갑니다
export function dropsLeft() {
  return pieces.length;
}

// 떠 있는 구슬을 지금 전부 줍습니다. 방을 떠날 때와 탑을 끝낼 때 호출합니다.
// 날아오는 도중에 방이 바뀌어도(개발자 모드의 층 이동, 탑 건너뛰기) 얻은 것을 잃지 않게 하기 위해서입니다.
// **바닥의 유물은 줍지 않습니다**: 다가가서 줍지 않고 방을 나가면 놓칩니다(디렉터, 2026-11-27). 여기서는 치우기만 합니다
export function collectAllDrops() {
  while (pieces.length > 0) collect(pieces[0]);
  while (relicPieces.length > 0) scene.remove(relicPieces.pop().mesh);
}

// 매 프레임 호출: 구슬을 움직이고, 플레이어에게 닿은 구슬을 줍습니다. 바닥의 유물은 다가오면 얻습니다
export function updateDrops(dt) {
  for (const p of relicPieces.slice()) {
    const pos = p.mesh.position;
    p.age += dt;
    p.mesh.rotation.y += cfg.spinSpeed * 0.4 * dt;
    if (p.age < cfg.scatterTime) {
      // 튀어나와 멈춥니다(구슬의 흩어짐과 같은 움직임)
      const t = p.age / cfg.scatterTime;
      pos.x += p.vx * (1 - t) * dt;
      pos.z += p.vz * (1 - t) * dt;
      pos.y = relicCfg.height + cfg.hopHeight * Math.sin(Math.PI * t);
      collide(pos, relicCfg.size);
      continue;
    }
    pos.y = relicCfg.height;
    if (Math.hypot(player.position.x - pos.x, player.position.z - pos.z) <= relicCfg.pickupDist) collectRelic(p);
  }

  // 도중에 주운 구슬이 목록에서 빠져도 순회가 꼬이지 않도록 복사본(slice)을 돕니다
  for (const p of pieces.slice()) {
    const pos = p.mesh.position;
    p.age += dt;
    p.mesh.rotation.y += cfg.spinSpeed * dt;

    if (p.age < cfg.scatterTime + p.delay) {
      // 1) 흩어짐: 처음에는 빠르고 끝으로 갈수록 느려집니다. 살짝 떠올랐다가 내려옵니다.
      //    나눠 떨어뜨린 구슬은 흩어진 뒤 제 차례(delay)까지 그 자리에 떠 있습니다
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

// 지금 바닥에 떨어져 있는 유물들의 자리와 id(확인 도구용). [{ id, x, z }, …]
export function relicDropSpots() {
  return relicPieces.map(function (p) { return { id: p.id, x: p.mesh.position.x, z: p.mesh.position.z }; });
}
