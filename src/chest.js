import * as THREE from "three";
import { CONFIG } from "./config.js";
import { applyInk } from "./ink.js";
import { disposeObject } from "./utils.js";
import { scene } from "./scene.js";
import { getChestHits } from "./progress.js";
import { getStat } from "./perk.js";
import { collide } from "./room.js";
import { player } from "./player.js";
import { spawnXp } from "./drop.js";
import { getModel, releaseModel, modelMaterials } from "./models.js";
import { playSound } from "./sound.js";

// ─────────────────────────────────────────────
// 방 가운데에 놓이는 물체: 황금 상자 또는 침식 상점. 한 방에 하나만 있습니다
// (일반·엘리트 전투 방에는 상자가 없습니다. 그 방의 보상은 몹이 떨어뜨리는 경험치 구슬입니다 → drop.js)
//
// 황금 상자: 공격해서 엽니다.
//   때릴 때마다 확률로 등급이 오르고(레어 → 에픽 → 유니크 → 레전드리),
//   정해진 타격 수만큼 때리면 그때의 등급으로 열리면서 경험치 구슬을 쏟습니다(디렉터, 2026-11-27: 그전에는 환금 재화).
//   공격이 상자에 닿았는지는 combat.js가 판정해서 hitChest를 부릅니다
// 침식 제단: 몸으로 닿으면 창이 열립니다(창을 여는 일은 floor.js가 합니다)
// ─────────────────────────────────────────────
const TOUCH_DIST = 1.4;      // 침식 제단: 이 거리 안으로 들어오면 닿은 것으로 봅니다
const TICK_ROW_WIDTH = 2.4;  // 상자 위 눈금 줄의 전체 너비

// 지금 방에 놓여 있는 물체. 없으면 null
//   공통: kind("gold" 또는 "altar"), mesh(장면에 넣은 물체. 황금 상자는 몸통·눈금·바닥 고리를 묶은 그룹)
//   황금 상자만: grade(등급 순서), hitsLeft(남은 타격 수), ticks(눈금들), flash(번쩍임 남은 시간),
//               opening(다 때려서 열리기를 기다리는 중인지), openTimer(열릴 때까지 남은 시간),
//               model(모델 복사본. 임시 도형이면 null), materials(등급 색을 입힐 몸통 재질들), ring(바닥 고리),
//               glow(평소에 등급 색으로 빛나는 세기)
let current = null;

// 눈금 한 칸: 항상 카메라를 향하는 작은 사각형(스프라이트)
function makeTick(width) {
  const tick = new THREE.Sprite(new THREE.SpriteMaterial({ color: CONFIG.goldChest.tickColor, depthTest: false }));
  tick.scale.set(width, 0.2, 1);
  return tick;
}

// kind 종류의 물체를 방 가운데에 놓습니다. kind: "gold"(황금 상자), "altar"(침식 제단)
export function placeCenterObject(kind) {
  clearCenterObject();

  // 가운데에 기둥이 있으면 그 옆으로 밀어내서 놓습니다
  const spot = new THREE.Vector3(0, 0, 0);
  collide(spot, 0.9);

  let mesh;
  if (kind === "altar") {
    // 침식 제단: 빛나는 받침대(그전 침식 상점의 겉모습 그대로)
    mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.7, 0.9, 1.2, 8),
      new THREE.MeshStandardMaterial({
        color: CONFIG.colors.roomType.altar, emissive: CONFIG.colors.roomType.altar, emissiveIntensity: 0.6, roughness: 0.4,
      })
    );
    mesh.position.set(spot.x, 0.6, spot.z);
    applyInk(mesh.material, "env");   // 먹 그림자(2026-11-30. G-3단계). 제단이 스스로 내는 빛은 그 위에 그대로 더해집니다
    current = { kind: kind, mesh: mesh };
  } else {
    // 황금 상자: 몸통 + 바닥 고리 + 눈금을 한 그룹으로 묶습니다. 그룹의 원점은 바닥(y = 0)입니다
    const cfg = CONFIG.goldChest;
    mesh = new THREE.Group();
    mesh.position.set(spot.x, 0, spot.z);

    // 몸통: 모델(public/models의 GoldChest.glb)을 쓰고, 아직 못 불렀거나 파일이 없으면 임시 상자 도형을 씁니다
    const model = getModel("goldChest");
    let materials;
    let body;   // 상자의 몸통(맞을 때 흔들리는 부분). 모델이거나 임시 상자 도형
    if (model) {
      mesh.add(model);
      materials = modelMaterials(model);
      body = model;
    } else {
      const box = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.9, 0.9), new THREE.MeshStandardMaterial({ roughness: 0.5 }));
      box.position.y = 0.45;
      box.castShadow = true;
      mesh.add(box);
      materials = [box.material];
      body = box;
    }
    for (const material of materials) applyInk(material, "env");   // 먹 그림자. 등급의 빛(emissive)은 그 위에 그대로

    // 바닥 고리: 등급을 색으로 알려 줍니다. 모델은 제 그림(금색)을 그대로 보여 주므로,
    // 임시 도형처럼 몸통 전체를 등급 색으로 칠하는 대신 고리와 은은한 빛으로 등급을 나타냅니다
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(cfg.ringInner, cfg.ringOuter, 40),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: cfg.ringOpacity, side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;   // 바닥과 겹쳐 깜빡이지 않게 살짝 띄움
    mesh.add(ring);

    // 남은 타격 수 눈금: 타격 수만큼의 칸을 상자 위에 한 줄로 놓습니다. 때릴 때마다 오른쪽부터 하나씩 어두워집니다
    const hits = getChestHits();
    const step = TICK_ROW_WIDTH / hits;          // 칸 하나가 차지하는 너비(틈 포함)
    const ticks = [];
    for (let i = 0; i < hits; i++) {
      const tick = makeTick(step * 0.75);
      tick.position.set((i - (hits - 1) / 2) * step, cfg.tickHeight, 0);
      tick.visible = cfg.showTicks;   // 몇 번 쳐야 열리는지 보여 주지 않을 때는 숨깁니다(세는 것은 그대로)
      mesh.add(tick);   // 상자 그룹의 자식이라 상자와 함께 움직이고 함께 지워집니다
      ticks.push(tick);
    }
    current = {
      kind: kind, mesh: mesh, grade: 0, hitsLeft: hits, ticks: ticks, flash: 0, opening: false, openTimer: 0,
      model: model, materials: materials, ring: ring,
      glow: model ? cfg.modelGlow : cfg.boxGlow,
      // 맞을 때의 흔들림: 몸통과 그 원래 자리·기울기·크기, 남은 시간, 밀리는 방향
      body: body, bodyPosition: body.position.clone(), bodyRotation: body.rotation.clone(), bodyScale: body.scale.clone(),
      shake: 0, shakeX: 0, shakeZ: 1,
    };
    paintGrade();   // 첫 등급(레어)의 색으로 시작합니다
  }
  mesh.castShadow = true;   // (침식 상점용. 황금 상자는 그룹이라 안의 몸통에 따로 켜 둡니다)
  scene.add(mesh);
}

// 디버그용 모형(debugview.js): 황금 상자의 겉모습만 만든 것(몸통 + 첫 등급 색의 바닥 고리). 때릴 수 없고 열리지 않습니다.
// 돌려주는 값: { object 장면에 넣을 그룹, dispose 치울 때 부를 함수 }
export function makeChestDummy() {
  const cfg = CONFIG.goldChest;
  const color = cfg.grades[0].color;
  const group = new THREE.Group();
  const model = getModel("goldChest");
  let materials;
  if (model) {
    group.add(model);
    materials = modelMaterials(model);
  } else {
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.9, 0.9), new THREE.MeshStandardMaterial({ roughness: 0.5 }));
    box.position.y = 0.45;
    box.castShadow = true;
    group.add(box);
    materials = [box.material];
  }
  for (const material of materials) {
    applyInk(material, "env");
    material.emissive.set(color);
    material.emissiveIntensity = model ? cfg.modelGlow : cfg.boxGlow;
    if (!model) material.color.set(color);
  }
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(cfg.ringInner, cfg.ringOuter, 40),
    new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: cfg.ringOpacity, side: THREE.DoubleSide, depthWrite: false })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  group.add(ring);
  return {
    object: group,
    dispose: function () {
      // 모델 복사본은 원본과 도형·그림을 같이 쓰므로 따로 떼어 내서 재질만 지웁니다(이유는 models.js 맨 위)
      if (model) {
        group.remove(model);
        releaseModel(model);
      }
      disposeObject(group);
    },
  };
}

// 놓여 있는 물체를 치웁니다 (새 방을 만들 때, 상자가 열렸을 때)
export function clearCenterObject() {
  if (!current) return;
  scene.remove(current.mesh);
  // 모델 복사본은 원본과 도형·그림을 같이 쓰므로 따로 떼어 내서 재질만 지웁니다(이유는 models.js 맨 위)
  if (current.model) {
    current.mesh.remove(current.model);
    releaseModel(current.model);
  }
  disposeObject(current.mesh);
  current = null;
}

// 지금 방에 놓여 있는 물체의 종류. 없으면 null
export function centerObjectKind() {
  return current ? current.kind : null;
}

// 지금 시계가 흐르는 빠르기(1 = 보통). 유물 "금고 열쇠"(chestClock. %)가 있으면 황금 상자가 방에 서 있는 동안(들어와서 열릴 때까지) 느려집니다(50 = 절반 속도).
// 상자가 열리면 current가 비므로 바로 1로 돌아옵니다. 메인 루프가 매 프레임 game.clockRate에 적습니다(timer.js와 clock.js가 읽습니다)
// 도구용: 지금 놓인 황금 상자의 등급 번호(0 = 일반). 상자가 없으면 -1(흐름 확인이 등급이 올랐는지를 봅니다. 그전에는 알림 글로 봤습니다)
export function chestGrade() {
  return current && current.kind === "gold" ? current.grade : -1;
}

export function chestClockRate() {
  if (!current || current.kind !== "gold") return 1;
  return Math.max(0, 1 - getStat("chestClock") / 100);
}

// 매 프레임 호출: 플레이어가 침식 제단에 닿았으면 제단을 치우고 true를 돌려줍니다
export function touchedAltar() {
  if (!current || current.kind !== "altar") return false;
  const dx = player.position.x - current.mesh.position.x;
  const dz = player.position.z - current.mesh.position.z;
  if (Math.hypot(dx, dz) > TOUCH_DIST) return false;
  clearCenterObject();
  return true;
}

// ── 황금 상자 ──

// 지금 등급의 색을 상자에 입힙니다: 바닥 고리의 색, 몸통이 내는 빛의 색.
// 임시 상자 도형은 제 그림이 없으므로 몸통의 바탕색도 등급 색으로 칠합니다
function paintGrade() {
  const color = CONFIG.goldChest.grades[current.grade].color;
  current.ring.material.color.set(color);
  for (const material of current.materials) {
    material.emissive.set(color);
    material.emissiveIntensity = current.glow;
    if (!current.model) material.color.set(color);
  }
}

// 공격 판정용: 상자가 있으면 그 위치와 크기를 돌려줍니다. 없으면 null
export function getChestTarget() {
  if (!current || current.kind !== "gold") return null;
  return { x: current.mesh.position.x, z: current.mesh.position.z, radius: CONFIG.goldChest.radius };
}

// 상자가 한 대 맞았을 때 (combat.js가 호출). from: 때린 쪽의 자리(플레이어). 상자가 그 반대쪽으로 밀리며 흔들립니다
export function hitChest(from) {
  if (!current || current.kind !== "gold") return;
  if (current.opening) return;   // 다 때려서 열리기를 기다리는 중에는 더 맞지 않습니다
  const cfg = CONFIG.goldChest;
  const grade = cfg.grades[current.grade];

  // 0) 흔들림을 시작합니다(updateChest가 움직입니다). 때린 쪽에서 상자 쪽으로 가는 방향으로 밀립니다
  current.shake = cfg.hitShake.time;
  const dx = from ? current.mesh.position.x - from.x : 0;
  const dz = from ? current.mesh.position.z - from.z : -1;
  const dist = Math.hypot(dx, dz) || 1;
  current.shakeX = dx / dist;
  current.shakeZ = dz / dist;

  // 1) 등급 승급 굴림. 확률은 "기준 타격 수(검)일 때의 확률 × (기준 타격 수 ÷ 이 캐릭터의 타격 수)"입니다.
  //    적게 때리는 캐릭터는 한 번에 오를 확률이 높아져서, 다 열었을 때의 기대 등급이 비슷해집니다
  //    유물 "금고 열쇠"(chestUp. %)가 있으면 그 확률이 1.5배입니다
  const chance = grade.upChance * (cfg.baseHits / getChestHits()) * (1 + getStat("chestUp") / 100);
  if (Math.random() < chance) {
    current.grade += 1;
    current.flash = cfg.flashTime;
    paintGrade();   // 등급이 오른 것은 상자의 색과 번쩍임으로 알립니다(알림 글 "○○ 등급으로 상승!"은 2026-12-04에 없앴습니다: 디렉터)
    // (효과음 자리) 상자 등급이 올랐을 때
  }

  // 2) 눈금 하나를 어둡게 하고, 다 때렸으면 잠깐 뒤에 엽니다.
  //    바로 열면 마지막 한 대에서 등급이 올랐을 때 그 순간(번쩍임과 색 변화)이 보이기도 전에 상자가 사라집니다.
  //    그래서 openDelay만큼 기다렸다가 엽니다(기다리는 것은 updateChest가 합니다)
  current.hitsLeft -= 1;
  current.ticks[current.hitsLeft].material.color.set(CONFIG.goldChest.tickUsedColor);
  playSound("chest_hit");
  if (current.hitsLeft <= 0) {
    current.opening = true;
    current.openTimer = cfg.openDelay;
  }
}

// 다 때려서 열리기를 기다리는 상자가 있으면 지금 바로 엽니다.
// 방을 떠나거나 침식 타이머가 끝나는 순간에 부릅니다(기다리는 사이에 상자가 치워져서 보상을 못 받는 일을 막음)
export function finishChest() {
  if (current && current.kind === "gold" && current.opening) openChest();
}

// 상자가 열림: 지금 등급의 경험치(CONFIG.xp.chestBase × 등급 배수)를 구슬로 바꿔 쏟고 상자를 치웁니다.
// 상자가 사라지면 방의 할 일이 끝난 것이고, 쏟아진 구슬이 다 들어온 뒤에 레벨업 3택과 문이 이어집니다(floor.js)
function openChest() {
  const grade = CONFIG.goldChest.grades[current.grade];
  const value = Math.round(CONFIG.xp.chestBase * grade.rewardMult);
  spawnXp(current.mesh.position, value);
  // (알림 글 "○○ 상자! 경험치 +N"은 2026-12-04에 없앴습니다. 디렉터가 알고 고른 것: 등급의 이름과 받은 숫자는 글로 나오지 않습니다. 상자의 색, 구슬, 경험치 막대가 알립니다)
  playSound("chest_open");
  clearCenterObject();
}

// 매 프레임 호출: 등급이 오른 순간의 번쩍임(잠깐 커지고 밝아졌다가 돌아옴).
// 히트 스톱 중에도 보여야 하므로 실제 시간(rawDt)을 받습니다
export function updateChest(rawDt) {
  if (!current || current.kind !== "gold") return;
  current.flash = Math.max(0, current.flash - rawDt);
  const t = current.flash / CONFIG.goldChest.flashTime;   // 1에서 시작해 0으로
  // 열리기를 기다리는 동안에는 조금씩 부풀어 오릅니다(곧 터진다는 신호). swell: 0에서 시작해 열리는 순간 1
  let swell = 0;
  if (current.opening) {
    current.openTimer -= rawDt;
    swell = 1 - Math.max(0, current.openTimer) / CONFIG.goldChest.openDelay;
  }
  current.mesh.scale.setScalar(1 + CONFIG.goldChest.flashScale * t + CONFIG.goldChest.openSwell * swell);

  // 맞을 때의 흔들림: 몸통만 움직입니다(바닥의 등급 고리는 그대로).
  // p는 1에서 시작해 0으로. 밀려났다 돌아오고, 그동안 좌우로 흔들리며, 맞는 순간 살짝 납작해집니다
  const shakeCfg = CONFIG.goldChest.hitShake;
  current.shake = Math.max(0, current.shake - rawDt);
  const p = shakeCfg.time > 0 ? current.shake / shakeCfg.time : 0;
  const wobble = Math.sin((1 - p) * Math.PI * 2 * shakeCfg.waves) * p;   // 흔들림(점점 잦아듭니다)
  const lean = (p * p + wobble * 0.6) * shakeCfg.tilt;                   // 맞은 반대쪽으로 기울었다가 흔들리며 섭니다
  const body = current.body;
  body.position.copy(current.bodyPosition);
  body.position.x += current.shakeX * shakeCfg.push * p * p;
  body.position.z += current.shakeZ * shakeCfg.push * p * p;
  // 밀리는 방향으로 넘어가듯 기웁니다(가로축과 세로축으로 나눠 돌립니다)
  body.rotation.set(current.bodyRotation.x + current.shakeZ * lean, current.bodyRotation.y, current.bodyRotation.z - current.shakeX * lean);
  body.scale.set(current.bodyScale.x * (1 + shakeCfg.squash * 0.5 * p * p), current.bodyScale.y * (1 - shakeCfg.squash * p * p), current.bodyScale.z * (1 + shakeCfg.squash * 0.5 * p * p));
  for (const material of current.materials) material.emissiveIntensity = current.glow + CONFIG.goldChest.flashGlow * t;
  if (current.opening && current.openTimer <= 0) openChest();   // 이 줄 뒤로는 current가 없습니다(상자가 치워짐)
}

// 플레이어가 상자를 뚫고 지나가지 못하게 밀어냅니다 (상자 옆에 서서 때리게 하기 위해)
export function blockByChest(pos, radius) {
  if (!current || current.kind !== "gold") return;
  const dx = pos.x - current.mesh.position.x;
  const dz = pos.z - current.mesh.position.z;
  const d = Math.hypot(dx, dz);
  const min = CONFIG.goldChest.radius + radius;
  if (d < min && d > 0.0001) {
    pos.x += (dx / d) * (min - d);
    pos.z += (dz / d) * (min - d);
  }
}
