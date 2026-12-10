import * as THREE from "three";
import { CONFIG } from "./config.js";
import { scene, camera } from "./scene.js";
import { addOutline, ensureOutlineNormals } from "./outline.js";
import { applyRim } from "./rim.js";
import { applyInk } from "./ink.js";
import { createActor } from "./actor.js";
import { modelInfo } from "./models.js";
import { game } from "./state.js";
import { collide } from "./room.js";
import { mouse, readMoveInput } from "./input.js";
import { loseTime } from "./timer.js";
import { getStat, setValue, onRoll, onDodge, onHurt, useFreeHit, ownedEffect, scaleBlocksLeft } from "./perk.js";
import { showToast } from "./toast.js";
import { ringFx } from "./allyfx.js";
import { getRollCooldown, getRollCharges, getMoveSpeed, getRollSpeed, getInvulnTime } from "./progress.js";
import { addHitLoss } from "./runlog.js";
import { playSound } from "./sound.js";
import { vfxOn, slashFx, hurtFx, hurtLevel, hurtColor, hurtGlow, hurtTint, ghostFx } from "./vfx.js";

// ─────────────────────────────────────────────
// 플레이어: 겉모습, 이동, 조준, 구르기, 맞았을 때의 처리
// (적을 때리는 판정은 combat.js에 있습니다)
// ─────────────────────────────────────────────
export const player = new THREE.Group();
scene.add(player);

const playerMat = new THREE.MeshStandardMaterial({ color: CONFIG.colors.player, roughness: 0.5 });
const playerBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.5, 0.9, 6, 14), playerMat);
playerBody.position.y = 0.95;
playerBody.castShadow = true;
addOutline(playerBody, "round");   // 어두운 외곽선(밝은 바닥 위에서도 윤곽이 보이게)
// 림 라이트(2026-11-29. 디렉터가 기준색을 고른 뒤): 가장자리에 지금 바이옴의 조명색. 흰 몸에서는 약하게만 보입니다(분리는 밝기와 외곽선이 맡습니다)
ensureOutlineNormals(playerBody.geometry);
applyRim(playerMat);
applyInk(playerMat, "ally");   // 먹 그림자(2026-11-30. G-3단계): 해를 등진 쪽이 먹색으로. 림 라이트는 그 위에 더해집니다
player.add(playerBody);

// 캐릭터의 겉모습을 맞춥니다 (판을 시작할 때 run.js가 호출). 지금은 몸 색만 칠합니다
export function applyCharacterLook() {
  // 몸 색은 어느 캐릭터든 같은 회백입니다(디렉터, 2026-11-29: 캐릭터 4종은 전부 흰색 계열, 구분은 실루엣과 무기. 화면에서 가장 밝은 몸 = 나. 그전에는 노랑).
  // 캐릭터마다 다른 색(CONFIG.characters의 color)은 선택 화면의 카드에만 씁니다
  playerMat.color.set(CONFIG.colors.player);
  // 모델이 있는 캐릭터(지금은 검사)면 모델을, 아니면 도형을 세웁니다(아래 syncModel)
  syncModel();
}

// 바라보는 방향 표시(코). 색은 캐릭터의 작은 부분의 어두운 색(colors.playerDark. 흰 몸 위에서 보이게. 그전에는 중립 회백)
const nose = new THREE.Mesh(
  new THREE.BoxGeometry(0.28, 0.28, 0.55),
  new THREE.MeshStandardMaterial({ color: CONFIG.colors.playerDark })
);
nose.position.set(0, 1.15, 0.55);
addOutline(nose, "box");
ensureOutlineNormals(nose.geometry);
applyRim(nose.material);
applyInk(nose.material, "ally");
player.add(nose);

// ── 모델: 캐릭터 자리에 뼈대 있는 모델을 넣고 게임 상태에 맞는 동작을 틉니다(2026-11-29. G-1단계의 틀 → G-2단계에서 검사의 진짜 모델) ──
// 어떤 모델을 세울지(wantedModel): 캐릭터의 설정에 모델이 적혀 있으면 그 모델(characters의 model. 지금은 검사 = 고양이), 없으면 도형(캡슐과 코).
//   개발자 모드: "캐릭터 모델"을 끄면 모델이 있는 캐릭터도 도형으로, "시험 모델"을 켜면 어느 캐릭터든 막대 인형으로 봅니다.
//   모델 파일은 게임이 켜진 뒤에 불러와지므로(models.js) 아직 못 불렀으면 도형으로 서 있다가 불러온 프레임에 바뀝니다. 파일이 없거나 동작이 모자라면 도형 그대로입니다
// 상태와 동작: 서 있음 = idle / 걷는 중 = run(빠르기는 anim.runRate × 지금 이동 속도 ÷ 걷기 속도) / 구르는 중 = roll / 맞아서 시간을 잃은 순간 = hit(한 번)
//             휘두른 순간 = attack(한 번. 만든 빠르기 그대로). **모델에 attack2가 있으면 번갈아 벱니다**: attack → attack2 → attack …
//             (마지막 공격에서 anim.comboReset초 넘게 쉬면 다시 attack부터. 디렉터, 2026-11-29). 없는 동작의 상태에서는 idle을 틉니다
// 판정과 타이밍은 그대로입니다: 모델은 게임의 상태를 보고 동작을 틀 뿐이고, 게임이 동작을 기다리지 않습니다
// 도형에 있던 표현을 모델에도 잇습니다: 맞은 직후 무적 동안의 깜빡임, 침식 제단의 무적 버프(몸이 흰색으로 맥동), 구르는 동안 몸을 낮추기(구르기 동작이 없는 모델),
//   그림자(models.js가 켭니다), 외곽선과 림 라이트(actor.js). 캐릭터 둘레의 빛(playerglow.js)과 공격 궤적은 캐릭터의 자리를 따라가므로 그대로입니다.
//   코(얼굴 방향 표시)는 모델에 얼굴과 검이 있어서 숨깁니다
let actor = null;          // 캐릭터 자리에 넣은 모델(actor.js). 없으면 도형
let hitSeqSeen = 0;        // 맞음 동작을 튼 마지막 피격 번호(game.hitLossSeq)
let movedThisFrame = false;
let testOn = false;        // 개발자 모드의 "시험 모델"이 켜져 있는지
let shapesOnly = false;    // 개발자 모드의 "캐릭터 모델"을 꺼서 도형으로 보는 중인지
const unusable = {};       // 쓸 수 없다고 판정한 모델(동작이 모자람): 프레임마다 다시 만들어 보지 않게
let comboStep = 0;         // 다음 공격이 몇 번째 베기인지(0 = attack, 1 = attack2)
let sinceSwing = 999;      // 마지막 공격부터 흐른 시간(초. 게임 시간)

// ── 몸 방향과 기울기(2026-11-29. G-2b단계 → G-2e단계에서 규칙을 바꿈. 모델을 쓰는 캐릭터만) ──
// 캐릭터의 그룹(player)의 방향은 조준 방향 그대로입니다(마우스. 공격 판정, 마법, 서서 구를 때의 방향이 이 값을 씁니다: 건드리지 않습니다).
// 모델의 방향(bodyYaw. 세계 기준의 각도)은 따로 가집니다. **규칙(디렉터, 2026-11-29. G-2e단계): 모델은 늘 조준 방향을 봅니다**(서 있을 때, 이동할 때, 공격할 때 모두.
//   마우스를 움직이면 바로 따라갑니다). 예외는 구르기 하나입니다: 구르는 동안에는 구르는 방향을 보고, 끝나면 anim.turnSpeed(도/초)로 조준 방향으로 돌아옵니다
//   (돌아오는 도중에 공격하면 바로 조준 방향입니다: 판정은 누르는 즉시 조준 방향으로 납니다).
//   이동 방향이 조준 방향과 많이 벌어지면(뒤로 이동) 달리기 동작을 거꾸로 재생합니다(뒷걸음. 아래 backpedal과 anim.backpedal).
//   (그전의 규칙: G-2b = 이동 중에는 이동 방향·공격하는 동안만 조준 방향 / 같은 날의 허리 비틀기 = 공격 중에도 다리는 이동 방향·상체만 조준 방향.
//    디렉터가 해 보고 둘 다 걷어 냈습니다. 허리 비틀기의 코드는 커밋 bee6866에 있습니다)
// 기울기(anim.cameraTilt): 위에서 내려다보는 카메라라 모델이 눌려 보여서, 머리가 화면 위쪽(카메라에서 멀어지는 쪽 = 세계의 -z)으로 가게 기울입니다.
//   **돌리지 않고 밉니다(2026-11-29. G-2c단계)**: 높이는 그대로 두고, 높이 h인 점을 h × tan(각도)만큼 화면 위쪽(-z)으로 밉니다. 발과 바닥 높이의 점은 제자리이고
//   어떤 것도 더 낮아지지 않습니다. (G-2b에서는 발을 축으로 돌렸는데, 그러면 캐릭터 앞쪽(카메라 쪽)에 있는 것이 바닥 밑으로 내려갔습니다:
//   카메라 쪽을 벨 때 검 끝이 12도에서 약 0.4칸.)
//   몸이 어느 쪽을 보든 화면에서 같은 방향으로 기웁니다(몸을 돌린 "뒤에" 세계 기준으로 밉니다). 캐릭터의 자리(판정, 둘레의 빛, 공격 궤적)는 그대로입니다.
// 모델은 player의 자식인 modelHolder 아래에 답니다. modelHolder의 변환 = (조준 방향을 되돌림) × (높이에 비례해 -z로 밂) × (몸 방향).
//   "미는" 변환은 자리·회전·크기로 나타낼 수 없어서 modelHolder의 행렬을 직접 씁니다(matrixAutoUpdate를 끕니다)
const modelHolder = new THREE.Group();
modelHolder.matrixAutoUpdate = false;
player.add(modelHolder);
let bodyYaw = 0;           // 모델이 보는 방향(세계 기준. 라디안)
let returning = false;     // 구르기가 끝난 뒤 조준 방향으로 돌아오는 중인지(다 돌아오거나 공격하면 꺼집니다. 꺼져 있으면 모델이 조준을 바로 따라갑니다)
let backpedal = false;     // 달리기를 거꾸로 재생하는 중인지(뒷걸음: 이동 방향이 조준 방향의 반대쪽)
let moveDirX = 0;          // 마지막으로 움직인 방향(뒷걸음인지를 정할 때 조준 방향과 견줍니다)
let moveDirZ = 1;
const shearMatrix = new THREE.Matrix4();
const turnMatrix = new THREE.Matrix4();

// modelHolder의 변환을 지금의 조준 방향, 몸 방향, 기울기로 맞춥니다
function poseModel() {
  const k = Math.tan(CONFIG.anim.cameraTilt * Math.PI / 180);
  // 높이 y에 비례해 z를 -k × y만큼 옮기는 행렬(x와 y는 그대로)
  shearMatrix.set(
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, -k, 1, 0,
    0, 0, 0, 1
  );
  modelHolder.matrix.makeRotationY(-player.rotation.y).multiply(shearMatrix).multiply(turnMatrix.makeRotationY(bodyYaw));
  modelHolder.matrixWorldNeedsUpdate = true;
}

// 이동 방향(마지막으로 움직인 방향)과 조준 방향 사이의 각도(라디안. 0 = 조준 쪽으로 이동, π = 정반대로 이동)
function moveAngle() {
  let diff = (Math.atan2(moveDirX, moveDirZ) - player.rotation.y) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff);
}

// from에서 to 쪽으로(가까운 쪽으로 돌아) 최대 step만큼 돈 각도
function turnToward(from, to, step) {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  if (Math.abs(diff) <= step) return to;
  return from + Math.sign(diff) * step;
}

// 지금 세워야 하는 모델의 이름(없으면 null = 도형)
function wantedModel() {
  if (testOn) return CONFIG.anim.testModel;
  if (shapesOnly) return null;
  const character = CONFIG.characters[game.character];
  return (character && character.model) || null;
}

// 세워야 하는 모델과 지금 서 있는 것이 다르면 바꿉니다(판을 시작할 때, 캐릭터를 바꿨을 때, 개발자 모드의 버튼, 그리고 모델을 다 불러온 프레임)
function syncModel() {
  let want = wantedModel();
  if (want && unusable[want]) want = null;
  const have = actor ? actor.name : null;
  if (want === have) return;
  if (want && !modelInfo(want)) return;   // 아직 못 불렀습니다: 불러올 때까지 지금 모습 그대로(매 프레임 다시 봅니다)
  if (actor) {
    actor.dispose();
    actor = null;
  }
  playerBody.visible = true;
  nose.visible = true;
  comboStep = 0;
  returning = false;
  backpedal = false;
  if (!want) return;
  const made = createActor(want);
  if (!made) {
    unusable[want] = true;   // 이유는 actor.js가 콘솔에 적었습니다. 도형으로 둡니다
    return;
  }
  actor = made;
  modelHolder.add(actor.root);
  bodyYaw = player.rotation.y;
  poseModel();
  playerBody.visible = false;
  nose.visible = false;
  hitSeqSeen = game.hitLossSeq;
  actor.play("idle");
}

// 개발자 모드의 "시험 모델": 켜면 어느 캐릭터든 막대 인형으로, 끄면 그 캐릭터의 본래 모습(모델이 있으면 모델, 없으면 도형)으로 돌아갑니다.
// { ok, message }를 돌려줍니다(못 켰으면 ok가 false. 이유는 콘솔에도 나옵니다)
export function setPlayerModel(on) {
  testOn = !!on;
  syncModel();
  if (!on) return { ok: true, message: actor ? "캐릭터의 모델로 돌아왔습니다" : "도형으로 돌아왔습니다" };
  if (!actor || actor.name !== CONFIG.anim.testModel) {
    testOn = false;
    syncModel();
    return { ok: false, message: "모델을 쓸 수 없어 그전 모습으로 둡니다(이유는 콘솔)" };
  }
  return { ok: true, message: playerModelReport() };
}

// 시험 모델이 켜져 있는지
export function playerModelOn() {
  return actor !== null && actor.name === CONFIG.anim.testModel;
}

// 개발자 모드의 "캐릭터 모델": 끄면 모델이 있는 캐릭터도 도형(캡슐)으로 봅니다(견줘 보는 용도. 기본은 켜짐)
export function setCharacterModel(on) {
  shapesOnly = !on;
  syncModel();
}
export function characterModelOn() {
  return !shapesOnly;
}

// 지금 서 있는 모델의 이름(도형이면 null)
export function playerModelName() {
  return actor ? actor.name : null;
}

// 도구용: 지금 서 있는 모델의 액터(actor.js. 도형이면 null). 화면을 찍는 도구가 동작의 한 순간을 놓고 뼈와 검의 자리를 잽니다
export function playerActor() {
  return actor;
}

// 켜져 있는 모델의 숫자를 한 줄로(개발자 모드가 알림과 콘솔에 띄웁니다): 삼각형, 뼈, 재질, 동작의 길이, 공격 동작의 길이가 공격 간격과 맞는지
export function playerModelReport() {
  if (!actor) return "";
  const info = actor.info;
  const interval = CONFIG.characters[game.character].attackCooldown;
  const length = actor.duration("attack");
  const gap = Math.abs(length - interval);
  const fit = gap <= CONFIG.anim.lengthTolerance ? "맞음" : "다름(" + (length > interval ? "+" : "-") + gap.toFixed(3) + "초. Blender에서 맞춥니다)";
  const text = "삼각형 " + info.triangles + " · 뼈 " + info.bones + " · 재질 " + info.materials + " · 텍스처 " + info.textures +
    " · 동작 " + info.clips.map(function (c) { return c.name + " " + c.seconds.toFixed(2) + "초"; }).join(", ") +
    " · 공격 동작 " + length.toFixed(3) + "초 / 공격 간격 " + interval + "초: " + fit +
    (actor.missing.length > 0 ? " · 없는 동작 " + actor.missing.join(", ") + "(idle로 대신)" : "") +
    (info.over.length > 0 ? " · 예산 넘음: " + info.over.join(", ") : " · 예산 안");
  return text;
}

// 도구용: 몸이 보는 방향(세계 기준. 라디안)과 조준 방향
export function playerFacing() {
  return { body: bodyYaw, aim: player.rotation.y, backpedal: backpedal, moveAngle: moveAngle() };   // backpedal = 뒷걸음(달리기를 거꾸로 재생) 중인지 / moveAngle = 이동 방향과 조준 방향 사이의 각도(라디안)
}

// 마지막으로 움직이던 방향(길이 1. 한 번도 움직이지 않았으면 조준 방향). 용의 몸 막기가 "정확히 가운데에 겹쳐 방향이 없을 때" 밀어낼 쪽으로 씁니다(boss.js)
export function lastMoveDir() {
  if (moveDirX !== 0 || moveDirZ !== 0) return { x: moveDirX, z: moveDirZ };
  return { x: Math.sin(player.rotation.y), z: Math.cos(player.rotation.y) };
}

// 도구용: 지금 틀고 있는 동작의 이름(모델이 꺼져 있으면 null)
export function playerModelClip() {
  return actor ? actor.playing() : null;
}

// 도구용: 도형의 몸과 코(흐름 확인이 색을 읽습니다)
export function playerBodyParts() {
  return { body: playerBody, nose: nose };
}

// 공격 궤적 (부채꼴). 공격하면 잠깐 나타났다가 사라집니다.
// 공격 거리와 각도는 기지 선택지에 따라 달라지므로, 도형은 공격할 때 그때의 크기로 만듭니다(showSwing)
const SWING_TIME = 0.14;
let ghostClock = 0;   // 다음 구르기 잔상까지 남은 시간(vfx.js)

// 피격의 물들이기(vfx.js의 형광 스타일. 2026-12-10): 재질의 바탕색을 level만큼 그 색 쪽으로 섞고, 끝나면 원래 색으로 되돌립니다
const tintColor = new THREE.Color();
function tintBody(material, level, color) {
  if (level > 0) {
    if (!material.userData.hurtBase) material.userData.hurtBase = material.color.clone();
    material.color.copy(material.userData.hurtBase).lerp(tintColor.set(color), Math.min(1, level));
  } else if (material.userData.hurtBase) {
    material.color.copy(material.userData.hurtBase);
    material.userData.hurtBase = null;
  }
}
const swingMat = new THREE.MeshBasicMaterial({
  color: CONFIG.colors.impact, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false,
});
const swingMesh = new THREE.Mesh(new THREE.BufferGeometry(), swingMat);
swingMesh.rotation.x = -Math.PI / 2;
swingMesh.position.y = 0.15;
player.add(swingMesh);
let swingRange = 0;   // 지금 궤적 도형이 어떤 거리와 각도로 만들어져 있는지
let swingArc = 0;

// 공격 궤적을 보여 줍니다. 거리나 각도가 지난번과 다를 때만 도형을 새로 만듭니다(매번 만들면 낭비)
export function showSwing(range, arc) {
  if (range !== swingRange || arc !== swingArc) {
    swingMesh.geometry.dispose();
    // 원의 일부만 그립니다. 시작 각도를 -90도 기준으로 잡아야 눕혔을 때 부채꼴의 가운데가 앞을 향합니다
    swingMesh.geometry = new THREE.RingGeometry(Math.min(0.7, range * 0.3), range, 28, 1, -Math.PI / 2 - arc / 2, arc);
    swingRange = range;
    swingArc = arc;
  }
  game.swing = SWING_TIME;
  slashFx(player, range, arc);   // 베기 궤적(vfx.js): 판정이 난 이 프레임에 흰 초승달(VFX가 꺼져 있으면 아래의 흰 부채꼴이 그대로 나옵니다)
  // 휘두른 순간에 공격 동작을 처음부터(판정은 이미 났습니다: 검사의 공격은 누르는 즉시 판정).
  // 번갈아 베기: 모델에 attack2가 있으면 attack → attack2 → attack … (마지막 공격에서 anim.comboReset초 넘게 쉬었으면 다시 attack부터). 겉모습만 바뀝니다
  if (actor) {
    const anim = CONFIG.anim;
    if (sinceSwing > anim.comboReset) comboStep = 0;
    const second = comboStep === 1 && actor.has("attack2");
    // 이동하며 공격하면 상체만 공격 동작을 틀고 하체는 달리기를 이어 갑니다(G-2c단계. 상체와 하체를 나눌 수 있는 모델만. 서서 공격하면 온몸)
    actor.playOnce(second ? "attack2" : "attack", { blend: anim.attackBlend, hold: anim.attackHold, legs: movedThisFrame && game.roll <= 0 ? "run" : undefined });
    comboStep = second || !actor.has("attack2") ? 0 : 1;
    // 공격을 시작하는 순간 몸은 바로 조준 방향입니다(구르기 뒤에 돌아오는 중이었어도 기다리지 않습니다: 판정은 이미 조준 방향으로 났습니다)
    bodyYaw = player.rotation.y;
    returning = false;
    poseModel();
  }
  sinceSwing = 0;
}

// 조준 계산용 (매 프레임 새로 만들지 않도록 한 번만 만들어 재사용)
const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const aimPoint = new THREE.Vector3();

// 구르기 시작. 이동 키를 누르고 있으면 그 방향으로, 아니면 바라보는 방향으로 구릅니다
export function tryRoll() {
  const cfg = CONFIG.player;
  // 쓸 수 있는 횟수가 없거나 이미 구르는 중이면 구르지 않습니다
  if (game.rollCharges <= 0 || game.roll > 0) return;

  const move = readMoveInput();
  if (move.x !== 0 || move.z !== 0) {
    game.rollDirX = move.x;
    game.rollDirZ = move.z;
  } else {
    game.rollDirX = Math.sin(player.rotation.y);
    game.rollDirZ = Math.cos(player.rotation.y);
  }
  game.roll = cfg.rollTime;
  game.rollInvuln = cfg.rollInvuln;
  // 횟수를 하나 쓰고, 다시 차는 시간이 돌고 있지 않으면 지금부터 잽니다
  game.rollCharges -= 1;
  if (game.rollCd <= 0) game.rollCd = getRollCooldown();
  onRoll();   // 기지 선택지에 "굴렀다"를 알림 (구르기 직후 효과용)
  // 모델: 구르는 순간 몸을 바로 구르는 방향으로 돌리고 구르기 동작을 한 번 틉니다(하던 공격·맞음의 동작은 끊깁니다). 재생 속도는 만든 그대로입니다
  if (actor) {
    bodyYaw = Math.atan2(game.rollDirX, game.rollDirZ);
    returning = true;   // 구르기가 끝나면 조준 방향으로 turnSpeed로 돌아옵니다(updatePlayer)
    actor.playOnce("roll", { blend: CONFIG.anim.rollBlend });   // 구르기 동작이 없는 모델이면 아무 일도 없습니다(몸을 낮추는 것으로 대신합니다)
    poseModel();
  }
  playSound("roll");
}

export function updatePlayer(dt) {
  const cfg = CONFIG.player;
  const rolling = game.roll > 0;
  syncModel();        // 세워야 하는 모델이 바뀌었거나 방금 다 불러왔으면 바꿉니다(대부분의 프레임에는 아무 일도 없습니다)
  sinceSwing += dt;   // 마지막 공격부터 흐른 시간(번갈아 베기의 차례를 처음으로 돌릴지 정합니다)

  if (rolling) {
    // 구르는 동안에는 이동 키를 무시하고 처음 정한 방향으로만 움직입니다
    const rollSpeed = getRollSpeed();
    player.position.x += game.rollDirX * rollSpeed * dt;
    player.position.z += game.rollDirZ * rollSpeed * dt;
  } else {
    const move = readMoveInput();
    const speed = getMoveSpeed();
    player.position.x += move.x * speed * dt;
    player.position.z += move.z * speed * dt;
    movedThisFrame = move.x !== 0 || move.z !== 0;
    if (movedThisFrame) {
      moveDirX = move.x;
      moveDirZ = move.z;
    }
  }
  collide(player.position, cfg.radius);

  // 마우스가 가리키는 바닥 지점을 바라봄
  raycaster.setFromCamera(mouse.ndc, camera);
  if (raycaster.ray.intersectPlane(groundPlane, aimPoint)) {
    const dx = aimPoint.x - player.position.x;
    const dz = aimPoint.z - player.position.z;
    if (Math.hypot(dx, dz) > 0.2) player.rotation.y = Math.atan2(dx, dz);
  }

  // 공격 대기 시간. 0 아래로 내려간 만큼은 "이번 프레임 도중에 이미 지나간 시간"입니다.
  // 이 프레임에 바로 공격하면 combat.js의 attack이 그 자투리를 다음 공격의 대기 시간에서 빼 줍니다(시간 이월).
  // 자투리를 버리면 공격 간격이 프레임 단위로 올림돼서, 화면 주사율이 낮거나 공격이 빠를수록 설정값보다 느려집니다
  // (고치기 전: 60Hz에서 쌍검 4.5%, 공격 간격 감소를 다 모은 쌍검 9.2% 느림).
  // 준비가 됐는데 공격하지 않고 넘어간 프레임의 자투리는 버립니다(else). 쌓아 두면 쉬었다가 누를 때 연달아 나가게 됩니다
  if (game.attackCd > 0) game.attackCd -= dt;
  else game.attackCd = 0;
  game.sinceAttack += dt;   // 마지막 공격부터 흐른 시간(연타의 묶음을 새로 시작할지 정하는 데 씁니다. combat.js)
  // 침식 제단에서 받은 버프의 남은 시간
  game.buffs.speed = Math.max(0, game.buffs.speed - dt);
  game.buffs.invuln = Math.max(0, game.buffs.invuln - dt);
  game.invuln = Math.max(0, game.invuln - dt);
  game.roll = Math.max(0, game.roll - dt);
  game.rollInvuln = Math.max(0, game.rollInvuln - dt);

  // 구르기 횟수 채우기: 최대보다 적으면 쿨타임이 돌고, 끝날 때마다 하나씩 찹니다
  const maxCharges = getRollCharges();
  if (game.rollCharges < maxCharges) {
    game.rollCd -= dt;
    if (game.rollCd <= 0) {
      game.rollCharges += 1;
      game.rollCd = game.rollCharges < maxCharges ? getRollCooldown() : 0;
    }
  } else {
    game.rollCd = 0;
  }

  // 무적 시간 동안 깜빡임
  const blink = game.invuln <= 0 || Math.floor(game.invuln * 20) % 2 === 0;
  playerBody.visible = blink && !actor;
  // 침식 제단의 무적 버프: 몸이 은은하게 빛나며 느리게 맥동합니다(맞은 직후의 빠른 깜빡임과 구분됩니다).
  // 끝나기 2초 전부터는 빠르게 깜빡여 곧 끝난다는 것을 알립니다
  let buffGlow = 0;
  if (game.buffs.invuln > 0) {
    const fast = game.buffs.invuln < 2;
    buffGlow = 0.3 + 0.25 * Math.sin(game.buffs.invuln * (fast ? 24 : 7));
    playerMat.emissive.set(CONFIG.colors.impact);
  }
  // 피격의 붉은 번쩍임(vfx.js. 2026-12-10): 맞은 순간 몸이 짧게 붉게(무적 버프 중에는 맞지 않으므로 둘이 겹치지 않습니다)
  const hurt = hurtLevel();
  const glowColor = hurt > 0 ? hurtColor() : CONFIG.colors.impact;   // 색과 세기는 VFX의 스타일에 따라(지금 / 형광)
  if (hurt > 0) buffGlow = hurt * hurtGlow();
  playerMat.emissive.set(glowColor);
  playerMat.emissiveIntensity = buffGlow;
  const tintLevel = hurt > 0 ? hurt * hurtTint() : 0;   // 형광 스타일: 몸의 바탕색도 피격의 색 쪽으로
  tintBody(playerMat, tintLevel, glowColor);
  // 구르기 잔상(vfx.js): 구르는 동안 그 순간의 모습을 ghost.every초마다 남깁니다
  if (rolling) {
    ghostClock -= dt;
    if (ghostClock <= 0) {
      ghostClock += CONFIG.vfx.ghost.every;
      ghostFx(actor ? actor.meshes : [playerBody]);
    }
  } else {
    ghostClock = CONFIG.vfx.ghost.first;
  }

  // 구르는 동안 몸을 낮게 눌러서 표시 (임시 도형용 연출, 나중에 애니메이션으로 교체)
  playerBody.scale.y = rolling ? 0.6 : 1;
  playerBody.position.y = rolling ? 0.57 : 0.95;

  // 모델이 켜져 있으면 지금 상태에 맞는 동작을 틉니다
  if (actor) {
    actor.setVisible(blink);
    // 침식 제단의 무적 버프의 몸빛을 모델의 재질에도(도형과 같은 흰색 맥동)
    for (const material of actor.materials) {
      material.emissive.set(glowColor);
      material.emissiveIntensity = buffGlow;
      tintBody(material, tintLevel, glowColor);
    }
    const anim = CONFIG.anim;
    // 맞아서 시간을 잃은 순간: 맞음 동작은 서 있거나 달릴 때만 틉니다(디렉터, 2026-11-29). 공격 동작이 도는 중(끝난 뒤 머무는 시간까지)이거나 구르는 중이면 틀지 않습니다
    // (깜빡임과 화면 흔들림은 그대로). 맞음 동작이 도는 중에 공격하거나 구르면 그 동작이 맞음을 끊고 바로 시작합니다(조작은 막지 않습니다)
    const running = movedThisFrame && !rolling;
    // 뒷걸음(G-2e단계): 모델은 늘 조준 방향을 보므로, 조준의 반대쪽으로 이동하면 달리기를 거꾸로 재생합니다. 이동 방향이 조준에서 enter도보다 크게 벌어지면 켜고,
    // 켜진 뒤에는 exit도 안으로 돌아와야 끕니다(틈이 있어서 90도 근처에서 깜빡이지 않습니다). 서 있는 동안에는 끕니다(다시 움직일 때 앞걸음부터 봅니다).
    // 동작을 되감지 않고 빠르기의 부호만 바꿉니다(actor.js는 이미 도는 동작이면 빠르기만 맞춥니다). 이동하며 공격·맞음의 하체에도 같은 값이 갑니다
    if (!movedThisFrame) backpedal = false;
    else if (!rolling) {
      const angle = moveAngle() * 180 / Math.PI;
      if (!backpedal && angle > anim.backpedal.enter) backpedal = true;
      else if (backpedal && angle < anim.backpedal.exit) backpedal = false;
    }
    const runRate = anim.runRate * getMoveSpeed() / cfg.speed * (backpedal ? -1 : 1);
    // 달리다 맞으면 상체만 맞음 동작을 틀고 하체는 달리기를 잇습니다(G-2c단계). 서 있으면 온몸
    if (game.hitLossSeq > hitSeqSeen && !rolling && !actor.busy()) actor.playOnce("hit", { blend: anim.hitBlend, legs: running ? "run" : undefined });
    hitSeqSeen = game.hitLossSeq;
    // 공격이나 맞음 동작이 도는 동안 이동을 시작하거나 멈추면 하체만 달리기 ↔ 그 동작의 하체로 바꿉니다(상체의 동작은 그대로 이어집니다). 구르기는 온몸 동작입니다
    const doing = actor.busy();
    if (doing && doing !== "roll") actor.setLegs(running ? "run" : null, runRate);
    // 되풀이하는 동작: 달리기나 서기(한 번짜리 동작이 도는 동안에는 끼어들지 않습니다). 구르기는 tryRoll이 한 번짜리로 틀었습니다
    if (running) actor.play("run", runRate);
    else actor.play("idle");
    // 몸 방향(위의 규칙): 구르는 중 = 구르는 방향, 구르기가 끝난 뒤 = 조준 방향으로 turnSpeed로 돌아옴, 그 밖에는 언제나 조준 방향 그대로
    if (rolling) {
      bodyYaw = Math.atan2(game.rollDirX, game.rollDirZ);
      returning = true;
    } else if (returning) {
      bodyYaw = turnToward(bodyYaw, player.rotation.y, anim.turnSpeed * Math.PI / 180 * dt);
      if (bodyYaw === player.rotation.y) returning = false;
    } else {
      bodyYaw = player.rotation.y;
    }
    poseModel();
    // 구르기 동작이 없는 모델(시험 인형)은 도형처럼 몸을 낮춰서 구르는 중임을 알립니다
    const base = CONFIG.models[actor.name].scale;
    actor.root.scale.set(base, base * (rolling && !actor.has("roll") ? 0.6 : 1), base);
    actor.update(dt);
  }
}

// 지금 공격을 시작해도 되는지. 구르는 중에는 공격할 수 없습니다
// (회피와 공격 중 하나를 고르게 하기 위해)
export function wantsAttack() {
  return mouse.down && game.attackCd <= 0 && game.roll <= 0;
}

// 공격 궤적을 서서히 지웁니다. 히트 스톱 중에도 사라지도록 실제 시간(rawDt)을 받습니다
export function updateSwingEffect(rawDt) {
  game.swing = Math.max(0, game.swing - rawDt);
  swingMat.opacity = vfxOn() ? 0 : (game.swing / SWING_TIME) * 0.55;   // VFX가 켜져 있으면 초승달(vfx.js의 slashFx)이 대신합니다
}

// 플레이어가 맞았을 때. 체력이 없으므로 침식 타이머가 timeLoss초만큼 깎입니다
//   source  그 공격을 한 적(enemies의 항목. 투사체면 그것을 쏜 적). 퍼크 "흘리기"가 무적으로 피한 공격의 주인을 기절시킬 때 씁니다(없어도 됩니다)
export function hitPlayer(timeLoss, source) {
  // 구르기 무적 중이면 "무적으로 피한 것"입니다. 기지 선택지에 알립니다
  if (game.rollInvuln > 0) {
    game.dodges += 1;
    onDodge(player.position.x, player.position.z);
    // 흘리기(2026-11-28): 그 공격을 한 적이 기절합니다. 여기서는 "기절시켜 달라"는 시간만 적에게 적어 둡니다(stunPending).
    // 실제로 멈추는 것은 그 적을 움직이는 쪽(enemy.js의 updateEnemies, boss.js의 updateBoss)이 다음 프레임에 합니다:
    // 이 파일이 enemy.js를 부르면 서로 물리게 됩니다(enemy.js가 이 파일을 가져다 씁니다). 보스의 절반도 boss.js가 곱합니다
    const stun = ownedEffect("stun");
    if (stun && source) source.stunPending = Math.max(source.stunPending || 0, stun.value);
    // 회피 세트 2단계(6개): 무적으로 피하면 구르기 횟수가 바로 찹니다(모아 둘 수 있는 횟수를 넘지는 않습니다).
    // 구르는 도중에는 다시 구를 수 없으므로, 이 구르기가 끝난 뒤에 바로 한 번 더 쓸 수 있게 되는 것입니다
    const refund = setValue("evade", "dodgeRefund", 0);
    if (refund > 0) game.rollCharges = Math.min(getRollCharges(), game.rollCharges + refund);
    // (효과음 자리) 무적 구르기로 피했을 때
    return;
  }
  // 침식 제단의 무적 버프 중에는 맞아도 아무 일도 없습니다(무적 구르기로 피한 것으로 세지는 않습니다)
  if (game.buffs.invuln > 0) return;
  // 맞은 직후의 무적 중에는 맞지 않습니다
  if (game.invuln > 0) return;
  // 용의 비늘 조각(유물. 2026-11-29): 용에게 처음 맞는 3번은 시간을 잃지 않습니다. 용의 공격(할퀴기, 브레스, 돌진, 꼬리)만이고 침식된 칸은 피격이 아니라 지형이라 막지 않습니다.
  // 펫의 대신 맞기보다 먼저 씁니다("처음 3번"). 대신 맞기처럼 "피격"으로 치지 않고 맞은 뒤의 무적은 줍니다(불길이 세 번을 한꺼번에 쓰지 않게).
  // 막는 순간 캐릭터 둘레에 플레이어 편 색(민트)의 고리가 짧게 퍼집니다. **막을 뿐입니다. 시간을 늘리거나 돌려주지 않습니다**
  if (source && source.kind === "boss" && scaleBlocksLeft() > 0) {
    game.scaleUsed += 1;
    game.invuln = getInvulnTime();
    const flash = CONFIG.relics.scaleFlash;
    ringFx(player.position.x, player.position.z, flash.radius, flash.life);
    showToast("용의 비늘 조각이 막았습니다 (남은 " + scaleBlocksLeft() + "번)");
    // (효과음 자리) 비늘 조각이 막았을 때
    return;
  }
  // 대신 맞기(소환 계열. 2026-11-28): 나와 있는 펫이 있으면 펫 하나가 대신 맞습니다(그 펫은 한동안 빠집니다: pet.js). 시간을 잃지 않고 "피격"으로도 치지 않습니다
  // (분노 같은 "피격되면" 퍼크가 켜지지 않고 적중 누적도 그대로). 맞은 뒤의 무적은 줍니다: 용의 불길처럼 여러 프레임에 걸친 공격이 펫을 한꺼번에 다 쓰지 않게.
  // 그 펫을 실제로 치우는 것은 pet.js가 game.petBlockSeq가 오른 것을 보고 합니다(이 파일이 pet.js를 부르면 서로 물립니다)
  const guard = ownedEffect("guard");
  if (guard && game.petsActive > 0) {
    game.petsActive -= 1;
    game.petBlocks += 1;
    game.petBlockSeq += 1;
    game.invuln = getInvulnTime();
    // (효과음 자리) 펫이 대신 맞았을 때
    return;
  }
  game.invuln = getInvulnTime();
  game.shake = Math.max(game.shake, 0.45);
  onHurt();   // 기지 선택지에 "맞았다"를 알림
  playSound("hurt");
  hurtFx();   // 몸의 붉은 번쩍임과 화면 가장자리의 비네트(vfx.js)

  // 집념 계열 보너스: 보스전에서 처음 맞는 한 대는 시간을 잃지 않습니다
  if (useFreeHit()) return;
  // 선택지 "굳은살"만큼 잃는 시간이 줄어들고, 유물 "유리 대포"(hitLoss. %)만큼 늘어납니다(둘을 곱합니다)
  const lost = timeLoss * (1 + getStat("hitLoss") / 100) * (1 - getStat("guard") / 100);
  addHitLoss(lost);   // 확인용 판 기록(runlog.js)
  // 시계(clock.js)에 "맞아서 이만큼 잃었다"를 알립니다. 시계는 횟수가 바뀐 것을 보고 번쩍임과 "-4s"를 냅니다.
  // loseTime보다 먼저 적습니다(시간이 0이 되면 loseTime 안에서 단계가 바뀝니다)
  game.hitLossAmount = lost;
  game.hitLossSeq += 1;
  loseTime(lost);
}
