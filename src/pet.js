import * as THREE from "three";
import { CONFIG } from "./config.js";
import { scene } from "./scene.js";
import { markGlow } from "./postfx.js";
import { addOutline } from "./outline.js";
import { game, room, enemies } from "./state.js";
import { collide } from "./room.js";
import { petLoadout, ownedEffect } from "./perk.js";
import { player } from "./player.js";
import { onSwing, petStrike, strike } from "./combat.js";
import { slashFx, ringFx, createMarkIcon } from "./allyfx.js";
import { playSound } from "./sound.js";

// ─────────────────────────────────────────────
// 그림자 펫(디렉터, 2026-11-28. D-2단계): 소환 계열의 간판 퍼크 "그림자 펫"으로 생기는 펫.
// 따라다니며 싸우는 두 번째 간판 빌드입니다(첫째는 연타의 마법 칼날). 고르면 바로 펫 한 마리가 생기고, 소환 퍼크가 모일수록 세집니다:
//   무리 = 마리 수(최대 pet.max) / 맹공 = 공격 간격 / 연계 = 내가 때린 적을 먼저, 더 세게 / 표식 = 펫이 때린 적이 내 공격에 더 아프게
//   대신 맞기 = 내가 맞을 공격을 펫 하나가 대신 맞음 / 세트 3개 = 크기와 피해 +50% / 세트 6개 = 펫이 처치한 자리에 작은 폭발
//
// 규칙
//   펫은 맞지 않고 죽지 않습니다. 몹의 공격을 무시하고 몹도 펫을 밀치지 않습니다(단순하게: 디렉터). 벽과 기둥은 지나지 못합니다
//   캐릭터가 마지막으로 움직인 방향의 뒤쪽을 따라다니다가, 캐릭터에게서 pet.range칸 안에 적이 오면 달려가 때리고 한 걸음 물러났다가 다시 달려듭니다
//   방을 옮기면 캐릭터 곁에 같이 들어옵니다. 로비 맵(시작 로비, 정비소)에서는 따라다니기만 합니다. 보스전에도 함께입니다
//   "대신 맞기"로 빠진 펫은 그 퍼크의 값(일반 60초)만큼 지나야 돌아옵니다. 방을 옮겨도 그 시간은 이어지고, 정비소에 들어가면 전부 바로 돌아옵니다(디렉터, 2026-11-29.
//   처음에는 "다음 방에서 돌아옴, 방마다 N번"이었습니다)
//   펫이 여러 마리면 서로 다른 적을 노립니다(적이 모자라면 같이). "연계"가 있으면 내가 방금 때린 적이 먼저입니다
//
// 피해는 combat.js의 petStrike로 줍니다: 휘두르기와 같은 계산 경로(공격력, 치명타, 그 적에 대한 피해 증가, 처형)에 펫의 피해 증가를 곱한 것입니다.
// 몇 마리가 얼마나 세게, 얼마나 자주 때리는지는 perk.js의 petLoadout이 가진 퍼크에서 계산합니다. 이 파일은 그것을 읽어 펫을 움직입니다.
// 색은 플레이어 편 색(colors.ally)이고 몸은 어둡습니다("빛은 선으로, 면은 어둡게": 눈과 몸 둘레의 선만 빛납니다). 값은 CONFIG.pet
// ─────────────────────────────────────────────

const cfg = CONFIG.pet;

const pets = [];     // 지금 나와 있는 펫들 { group, body, state, target, cd, timer, dirX, dirZ, bob }
const away = [];     // 대신 맞아 빠져 있는 펫마다, 돌아오기까지 남은 시간(초)
let roomKey = "";    // 지금 방을 가리키는 글. 달라지면 방이 바뀐 것입니다
let roomPillars = null;   // 지금 방의 기둥 목록(방을 만들 때마다 새 배열입니다. 같은 층을 다시 만들어도 "방이 바뀌었다"를 알아채게: debugview.js와 같은 방법)
let seenBlock = 0;   // 마지막으로 본 game.petBlockSeq
const lastMove = { x: 0, z: 1 };            // 캐릭터가 마지막으로 움직인 방향(길이 1). 펫이 그 뒤쪽에 섭니다
const lastPlayer = new THREE.Vector3();     // 앞 프레임의 캐릭터 자리
const probe = new THREE.Vector3();

// 확인 도구가 보는 셈(이번 판에 일어난 횟수). 게임은 쓰지 않습니다
export const petLog = { hits: 0, kills: 0, linked: 0, marks: 0, blasts: 0, blastHits: 0 };

// ── 겉모습 ──

// 펫 한 마리의 몸(임시 도형): 어두운 몸통과 머리, 뾰족한 귀 둘, 빛나는 눈 둘. 몸 둘레에 가는 민트 선. 앞이 +z입니다
function buildPet() {
  const group = new THREE.Group();
  const dark = new THREE.MeshBasicMaterial({ color: cfg.bodyColor });
  const edge = { color: CONFIG.colors.ally, width: cfg.edge };
  const s = cfg.size;
  const part = function (w, h, d, x, y, z) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), dark);
    mesh.position.set(x, y, z);
    addOutline(mesh, "box", edge);   // 민트 테두리(캐릭터와 몹의 어두운 외곽선과 같은 방법. 색과 굵기만 다릅니다)
    group.add(mesh);
    return mesh;
  };
  const body = part(s[0], s[1], s[2], 0, s[1] / 2 + 0.06, 0);
  // 머리: 몸통 앞에 조금 높게. 귀 둘
  const headY = s[1] * 0.75 + 0.06;
  const headZ = s[2] / 2 + s[0] * 0.25;
  part(s[0] * 0.86, s[1] * 0.8, s[0] * 0.8, 0, headY, headZ);
  for (const side of [-1, 1]) part(s[0] * 0.22, s[1] * 0.42, s[0] * 0.22, side * s[0] * 0.27, headY + s[1] * 0.58, headZ - s[0] * 0.1);
  // 눈: 머리 앞면의 작은 발광체 둘(빛 번짐은 눈에만 겁니다: 여러 마리여도 빛의 양이 작게)
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(cfg.eye, cfg.eye, 0.03), new THREE.MeshBasicMaterial({ color: CONFIG.colors.allyCore }));
    // 머리 윗면의 앞쪽 모서리에 얹습니다: 카메라가 위에서 내려다보므로 앞면에만 두면 펫이 화면 위쪽을 볼 때 눈이 보이지 않습니다
    eye.scale.set(1, 0.6, 3);
    eye.position.set(side * s[0] * 0.2, headY + s[1] * 0.4 + 0.01, headZ + s[0] * 0.3);
    if (CONFIG.perkFx.glow) markGlow(eye);
    group.add(eye);
  }
  scene.add(group);
  return { group: group, body: body, state: "follow", target: null, cd: 0, timer: 0, dirX: 0, dirZ: 1, bob: Math.random() * 6 };
}

function removePet(pet) {
  scene.remove(pet.group);
  pet.group.traverse(function (child) {
    if (child.geometry) child.geometry.dispose();
    if (child.material) child.material.dispose();
  });
}

// ── 자리와 대상 ──

// i번째 펫이 따라다닐 자리(n마리 가운데): 캐릭터가 마지막으로 움직인 방향의 뒤쪽에서 좌우로 벌려 섭니다
function slotOf(i, n, out) {
  const angle = Math.atan2(lastMove.x, lastMove.z) + Math.PI + (i - (n - 1) / 2) * cfg.followSpread;
  out.set(player.position.x + Math.sin(angle) * cfg.followDist, 0, player.position.z + Math.cos(angle) * cfg.followDist);
  return out;
}

function validTarget(e) {
  if (!e || e.hp <= 0 || e.invulnerable || enemies.indexOf(e) === -1) return false;
  // 캐릭터에게서 range칸 안(몸의 가장자리까지)
  return Math.hypot(e.group.position.x - player.position.x, e.group.position.z - player.position.z) - e.radius <= cfg.range;
}

// 이 펫이 노릴 적: 펫에게 가장 가까운 적. 다만
//   다른 펫이 이미 노리는 적은 뒤로 미룹니다(펫이 흩어져 서로 다른 적을 맡게: 디렉터, 2026-11-29. 적이 펫보다 적으면 남는 펫은 같이 칩니다)
//   "연계"를 가졌으면 연계 중인 적(내가 방금 때린 적)이 그 무엇보다 먼저입니다(그때는 전부 그 적에게 모입니다)
const TAKEN = 500;     // 다른 펫이 노리는 적에게 더하는 거리(방보다 훨씬 큰 값. 밸런스 값이 아닙니다)
const LINKED = 2000;   // 연계 중인 적에게서 빼는 거리
function pickTarget(pet) {
  const linkFirst = !!ownedEffect("link");
  let best = null;
  let bestScore = Infinity;
  for (const e of enemies) {
    if (!validTarget(e)) continue;
    const d = Math.hypot(e.group.position.x - pet.group.position.x, e.group.position.z - pet.group.position.z) - e.radius;
    const taken = pets.some(function (other) { return other !== pet && other.target === e; });
    const score = d + (taken ? TAKEN : 0) - (linkFirst && e.linkLeft > 0 ? LINKED : 0);
    if (score < bestScore) {
      bestScore = score;
      best = e;
    }
  }
  return best;
}

// ── 일어난 일 ──

// 내가 휘둘러 맞힌 적(combat.js가 부릅니다): "연계"를 가졌으면 그 적들이 window초 동안 연계 상태가 됩니다
onSwing(function (info) {
  const link = ownedEffect("link");
  if (!link || pets.length === 0) return;
  for (const hit of info.hits) {
    if (hit.enemy.hp > 0) hit.enemy.linkLeft = link.perk.window;
  }
});

// 펫이 적을 때립니다: 피해, 빛 줄기, 표식, (죽였으면) 세트 6개의 폭발
function hitWith(pet, e, loadout) {
  const linked = e.linkLeft > 0;
  const x = e.group.position.x;
  const z = e.group.position.z;
  const result = petStrike(e, loadout.percent);
  if (!result) return;
  petLog.hits += 1;
  if (linked && ownedEffect("link")) petLog.linked += 1;
  slashFx(x, Math.min(1.0, e.type.size[1] * 0.6), z, Math.atan2(pet.dirX, pet.dirZ) + (Math.random() - 0.5) * 1.6, cfg.slash * (1 + loadout.boost / 100), cfg.slashLife);
  playSound("pet_attack");
  const mark = ownedEffect("mark");
  if (mark && !result.killed) {
    e.markLeft = mark.perk.markTime;
    petLog.marks += 1;
  }
  if (result.killed) {
    petLog.kills += 1;
    if (loadout.blast) {
      // 세트 6개: 처치한 자리에 작은 폭발. 피해는 퍼크 효과의 경로(strike)로 줍니다. 이 폭발로 죽은 적은 다시 폭발하지 않습니다(펫이 직접 처치한 것이 아니라서)
      ringFx(x, z, loadout.blast.radius, cfg.blastLife);
      petLog.blasts += 1;
      for (const other of enemies.slice()) {
        if (other.hp <= 0) continue;
        if (Math.hypot(other.group.position.x - x, other.group.position.z - z) > loadout.blast.radius + other.radius) continue;
        strike(other, loadout.blast.percent);
        petLog.blastHits += 1;
      }
      // (효과음 자리) 펫의 폭발
    }
  }
}

// 표식의 표시: 표식이 남아 있는 적의 머리 위에 작은 민트 마름모를 띄웁니다(처음 표식이 붙을 때 만들어 적의 그룹에 붙여 둡니다)
function showMark(e, age) {
  const on = e.markLeft > 0;
  if (!on) {
    if (e.markIcon) e.markIcon.visible = false;
    return;
  }
  if (!e.markIcon) {
    e.markIcon = createMarkIcon(cfg.markSize * (1 + e.radius * 0.5), cfg.markLine);
    e.markIcon.position.y = e.type.size[1] + cfg.markHeight;
    e.group.add(e.markIcon);
  }
  e.markIcon.visible = true;
  e.markIcon.rotation.y = age * 2 - e.group.rotation.y;   // 적이 도는 것과 관계없이 천천히 돕니다
}

// ── 매 프레임 ──

function moveToward(pos, x, z, speed, dt, stopAt) {
  const dx = x - pos.x;
  const dz = z - pos.z;
  const d = Math.hypot(dx, dz);
  if (d <= stopAt) return d;
  const step = Math.min(d - stopAt, speed * dt);
  pos.x += dx / d * step;
  pos.z += dz / d * step;
  return d - step;
}

let age = 0;

// 매 프레임 호출(main.js. 싸우는 동안과 로비 맵에서): 펫의 수를 가진 퍼크에 맞추고, 따라다니고, 싸우게 합니다
export function updatePets(dt) {
  age += dt;
  // 방이 바뀌었으면(다음 층, 정비소, 보스 방, 새 판): 펫을 캐릭터 곁으로 옮깁니다. 로비 맵(정비소, 새 판의 시작 로비)에 들어서면 대신 맞아 빠져 있던 펫이 전부 돌아옵니다(재충전)
  const key = game.phase + ":" + game.lobbyStage + ":" + game.floor + ":" + room.seed;
  const moved = key !== roomKey || room.pillars !== roomPillars;
  if (moved) {
    roomKey = key;
    roomPillars = room.pillars;
    if (game.phase === "lobby") away.length = 0;
    lastPlayer.copy(player.position);
  }
  // 새 판을 시작하면 번호가 0으로 돌아갑니다(빠져 있던 펫도 돌아옵니다)
  if (game.petBlockSeq < seenBlock) {
    seenBlock = game.petBlockSeq;
    away.length = 0;
  }

  // 캐릭터가 마지막으로 움직인 방향
  const mx = player.position.x - lastPlayer.x;
  const mz = player.position.z - lastPlayer.z;
  const ml = Math.hypot(mx, mz);
  if (ml > 0.02 && ml < 3) {
    lastMove.x = mx / ml;
    lastMove.z = mz / ml;
  }
  lastPlayer.copy(player.position);

  // 대신 맞아 빠져 있는 펫: 시간이 다 되면 돌아옵니다(아래에서 펫의 수를 맞출 때 다시 나옵니다)
  for (let i = away.length - 1; i >= 0; i--) {
    away[i] -= dt;
    if (away[i] <= 0) {
      away.splice(i, 1);
      ringFx(player.position.x - lastMove.x * cfg.followDist, player.position.z - lastMove.z * cfg.followDist, cfg.radius * 2.2, cfg.guardLife);
      // (효과음 자리) 펫이 돌아왔을 때
    }
  }

  // 대신 맞기: 맞을 때마다(hitPlayer가 번호를 올립니다) 캐릭터와 가장 가까운 펫 하나가 빠집니다. 캐릭터 둘레에 민트 고리
  while (seenBlock < game.petBlockSeq) {
    seenBlock += 1;
    if (pets.length === 0) continue;
    const guard = ownedEffect("guard");
    let nearest = 0;
    for (let i = 1; i < pets.length; i++) {
      if (pets[i].group.position.distanceTo(player.position) < pets[nearest].group.position.distanceTo(player.position)) nearest = i;
    }
    const pet = pets.splice(nearest, 1)[0];
    ringFx(player.position.x, player.position.z, cfg.guardRing, cfg.guardLife);
    ringFx(pet.group.position.x, pet.group.position.z, cfg.radius * 2.2, cfg.guardLife);
    removePet(pet);
    away.push(guard ? guard.value : 60);   // 그 펫이 빠져 있을 시간(대신 맞기의 등급 값)
  }

  // 펫의 수를 가진 퍼크에 맞춥니다(그림자 펫이 없으면 0)
  const loadout = disabled ? null : petLoadout();
  const want = loadout ? Math.max(0, loadout.count - away.length) : 0;
  if (!loadout) away.length = 0;   // 그림자 펫이 없어졌으면 빠져 있던 것도 없던 일입니다
  while (pets.length > want) removePet(pets.pop());
  while (pets.length < want) {
    const pet = buildPet();
    slotOf(pets.length, want, pet.group.position);
    collide(pet.group.position, cfg.radius);
    pets.push(pet);
  }
  game.petsActive = pets.length;

  // 적에게 남은 연계와 표식의 시간(이 파일이 적어 둔 것)
  for (const e of enemies) {
    if (e.linkLeft > 0) e.linkLeft -= dt;
    if (e.markLeft > 0) e.markLeft -= dt;
    showMark(e, age);
  }
  if (pets.length === 0) return;

  const fighting = game.phase === "farming" || game.phase === "boss" || game.phase === "ending";
  const scale = 1 + loadout.boost / 100;
  for (let i = 0; i < pets.length; i++) {
    const pet = pets[i];
    const pos = pet.group.position;
    pet.cd = Math.max(0, pet.cd - dt);
    pet.group.scale.setScalar(scale);
    const bodyRadius = cfg.radius * scale;

    // 방을 옮겼거나 캐릭터와 너무 벌어졌으면 곁으로 바로 옮깁니다
    if (moved || pos.distanceTo(player.position) > cfg.teleport) {
      slotOf(i, pets.length, pos);
      pet.state = "follow";
      pet.target = null;
    }

    if (!fighting) {
      pet.state = "follow";
      pet.target = null;
    } else if (pet.state === "follow" || pet.state === "chase") {
      // 대상이 없거나 못 쓰게 됐으면 다시 고릅니다. 연계를 가졌으면 내가 방금 때린 적으로 바로 옮깁니다
      if (!validTarget(pet.target) || (ownedEffect("link") && !(pet.target.linkLeft > 0))) pet.target = pickTarget(pet);
      pet.state = pet.target ? "chase" : "follow";
    }

    let squash = 1;
    if (pet.state === "follow") {
      slotOf(i, pets.length, probe);
      const left = moveToward(pos, probe.x, probe.z, cfg.followSpeed, dt, 0.05);
      if (left > cfg.arrive) {
        pet.dirX = (probe.x - pos.x) / Math.max(1e-6, left);
        pet.dirZ = (probe.z - pos.z) / Math.max(1e-6, left);
      } else {
        // 자리에 왔으면 캐릭터가 가는 쪽을 봅니다
        pet.dirX = lastMove.x;
        pet.dirZ = lastMove.z;
      }
    } else if (pet.state === "chase") {
      const e = pet.target;
      const tx = e.group.position.x;
      const tz = e.group.position.z;
      const reach = e.radius + bodyRadius + cfg.reach;
      const d = Math.hypot(tx - pos.x, tz - pos.z);
      if (d > 1e-6) {
        pet.dirX = (tx - pos.x) / d;
        pet.dirZ = (tz - pos.z) / d;
      }
      // 다음 공격이 가까워지면 달려듭니다(그전에는 물러난 자리에서 기다립니다). 닿았고 쿨타임이 끝났으면 움츠립니다
      const timeToReach = Math.max(0, d - reach) / cfg.chaseSpeed;
      if (pet.cd <= timeToReach + 0.05) moveToward(pos, tx, tz, cfg.chaseSpeed, dt, reach);
      if (pet.cd <= 0 && Math.hypot(tx - pos.x, tz - pos.z) <= reach + 0.05) {
        pet.state = "windup";
        pet.timer = cfg.windup;
      }
    } else if (pet.state === "windup") {
      pet.timer -= dt;
      squash = 0.72;
      if (pet.timer <= 0) {
        const e = pet.target;
        if (validTarget(e) && Math.hypot(e.group.position.x - pos.x, e.group.position.z - pos.z) <= e.radius + bodyRadius + cfg.reach + 0.8) hitWith(pet, e, loadout);
        pet.cd = loadout.interval;
        pet.state = "hop";
        pet.timer = cfg.hopTime;
      }
    } else if (pet.state === "hop") {
      // 때린 뒤 한 걸음 물러납니다(보던 방향의 반대로)
      pos.x -= pet.dirX * cfg.hop / cfg.hopTime * dt;
      pos.z -= pet.dirZ * cfg.hop / cfg.hopTime * dt;
      pet.timer -= dt;
      if (pet.timer <= 0) pet.state = "chase";
    }

    // 펫끼리 겹치지 않게, 벽과 기둥을 지나지 않게
    for (let j = 0; j < pets.length; j++) {
      if (j === i) continue;
      const other = pets[j].group.position;
      const dx = pos.x - other.x;
      const dz = pos.z - other.z;
      const d = Math.hypot(dx, dz);
      const min = bodyRadius * 2;
      if (d < min && d > 1e-4) {
        pos.x += dx / d * (min - d) * 0.5;
        pos.z += dz / d * (min - d) * 0.5;
      }
    }
    collide(pos, bodyRadius);

    // 겉모습: 가는 쪽을 보고, 살짝 까딱이고, 때리기 직전에 움츠립니다
    pet.group.rotation.y = Math.atan2(pet.dirX, pet.dirZ);
    pet.bob += dt * 9;
    pos.y = 0.04 + Math.abs(Math.sin(pet.bob)) * 0.05;
    pet.group.scale.set(scale * (2 - squash), scale * squash, scale * (2 - squash));
  }
}

// 도구용(화면을 찍을 때): 나와 있는 펫을 정한 자리와 방향에 세웁니다. poses: [{ x, z, yaw, squash(선택) }, …]. 게임을 멈춘 채로 부릅니다
export function debugPosePets(poses) {
  poses.forEach(function (pose, i) {
    const pet = pets[i];
    if (!pet) return;
    pet.group.position.set(pose.x, 0.06, pose.z);
    pet.group.rotation.y = pose.yaw;
    const loadout = petLoadout();
    const scale = loadout ? 1 + loadout.boost / 100 : 1;
    const squash = pose.squash || 1;
    pet.group.scale.set(scale * (2 - squash), scale * squash, scale * (2 - squash));
  });
}

// 도구용(흐름 확인): 펫을 통째로 끕니다. 흐름 확인은 3택을 무작위로 고르므로 그림자 펫이 우연히 뽑히면 펫이 몹과 용을 때려 다른 확인의 숫자가 달라집니다.
// 그래서 도구는 펫을 꺼 두고 펫을 확인하는 구간에서만 켭니다. 게임에서는 쓰지 않습니다
let disabled = false;
export function debugPetsOff(off) {
  disabled = off;
}

// 도구용: 대신 맞아 빠져 있는 펫들의 남은 시간과 마지막으로 본 번호
export function petDebug() {
  return { away: away.slice(), seenBlock: seenBlock, roomKey: roomKey };
}

// 도구용: 빠져 있는 펫들의 남은 시간을 전부 seconds초로 맞춥니다(돌아오는 것을 60초 기다리지 않고 확인할 때)
export function debugPetReturn(seconds) {
  for (let i = 0; i < away.length; i++) away[i] = seconds;
}

// 도구용: 지금 나와 있는 펫의 수와 상태, 자리
export function petInfo() {
  return pets.map(function (pet) {
    return { x: pet.group.position.x, z: pet.group.position.z, state: pet.state, cd: pet.cd, scale: pet.group.scale.y, target: pet.target ? enemies.indexOf(pet.target) : -1 };
  });
}
