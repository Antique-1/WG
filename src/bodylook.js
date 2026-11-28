import * as THREE from "three";
import { CONFIG } from "./config.js";
import { game, enemies } from "./state.js";
import { playerBodyParts } from "./player.js";
import { ensureOutlineNormals } from "./outline.js";
import { applyRim, removeRim, updateRim } from "./rim.js";

// ─────────────────────────────────────────────
// 캐릭터와 적의 기준색 후보(디렉터, 2026-11-29. G-1 추가. 개발자 모드에서만 켭니다. 기본은 꺼짐 = 지금 모습)
//
// 지금의 도형(캡슐, 상자, 용의 상자들)에 색만 입혀서 후보를 견줘 봅니다. 값은 CONFIG.colors.bodyLooks.
//   캐릭터: 흰색 계열의 몸 + 어두운 코(무기·띠 같은 작은 부분의 색)
//   적(몹 4종, 엘리트, 용): 어둡고 채도 낮은 몸. **공격을 예고할 때 몸 전체가 빛나는 대신 몸의 침식 균열(가는 선)이 보라로 켜집니다.**
//     평소의 균열은 몸보다 어두운 꺼진 선입니다. 공격하는 순간에는 밝은 보라(colors.dangerHot). 맞은 순간의 흰 번쩍임은 그대로 몸 전체입니다.
//     용은 지금의 눈과 등줄기(늘 켜진 자홍)를 균열로 씁니다: 평소에는 꺼지고 예고할 때 보라로 켜집니다
//   후보를 켠 몸에는 림 라이트(rim.js)도 겁니다(흰 몸과 어두운 몸에서 가장자리의 빛이 보이는지 보려고)
//
// 몹과 용의 코드(enemy.js, boss.js)는 건드리지 않습니다. 그쪽이 매 프레임 정한 몸빛(재질의 emissive)을 이 파일이 뒤에서 읽어
// "보라 계열이면 몸에서 걷어 내고 균열로 옮깁니다". 그래서 메인 루프에서 몹과 용을 움직인 뒤에 불러야 합니다(updateBodyLook).
// 게임이 멈춰 있는 동안에는 그쪽이 몸빛을 다시 정하지 않으므로 마지막에 읽은 신호를 기억해 둡니다.
// 디렉터가 색을 고르면 그 값을 config의 본래 자리에 넣고 이 파일은 지웁니다(균열의 표현은 모델을 만들 때 다시 정합니다)
// ─────────────────────────────────────────────

const NOSE_COLOR = 0xe9edf2;   // 지금 코의 색(player.js). 후보를 끄면 이 색으로 되돌립니다
const scratch = new THREE.Color();
let playerOn = false;          // 캐릭터에 후보의 색이 칠해져 있는지

function looks() {
  return CONFIG.colors.bodyLooks;
}

// 화면에 보이는 색(sRGB) 기준으로 factor배(roomart.js의 shade와 같은 계산)
function shade(hex, factor) {
  const c = scratch.set(hex).convertLinearToSRGB();
  return new THREE.Color().setRGB(c.r * factor, c.g * factor, c.b * factor, THREE.SRGBColorSpace);
}

// 후보를 차례로 넘깁니다(0 지금 모습 → 1 → 2 → 3 → 0). kind: "player" / "enemy". index를 주면 그 번호로
export function cycleBodyLook(kind, index) {
  const cfg = looks();
  const count = cfg[kind + "List"].length + 1;
  cfg[kind] = index === undefined ? (cfg[kind] + 1) % count : Math.max(0, Math.min(count - 1, index));
  return cfg[kind];
}

export function bodyLookName(kind) {
  const cfg = looks();
  return cfg[kind] === 0 ? "지금 모습" : cfg[kind + "List"][cfg[kind] - 1].name;
}

function rimOn(mesh) {
  if (mesh.material.userData.bodyRim) return;
  ensureOutlineNormals(mesh.geometry);
  applyRim(mesh.material);
  mesh.material.userData.bodyRim = true;
}
function rimOff(mesh) {
  if (!mesh.material.userData.bodyRim) return;
  removeRim(mesh.material);
  mesh.material.userData.bodyRim = false;
}

// ── 캐릭터 ──
function updatePlayerLook() {
  const cfg = looks();
  const parts = playerBodyParts();
  if (cfg.player === 0) {
    if (!playerOn) return;
    parts.body.material.color.set(CONFIG.colors.player);
    parts.nose.material.color.set(NOSE_COLOR);
    rimOff(parts.body);
    rimOff(parts.nose);
    playerOn = false;
    return;
  }
  parts.body.material.color.set(cfg.playerList[cfg.player - 1].color);
  parts.nose.material.color.set(cfg.playerDark);
  rimOn(parts.body);
  rimOn(parts.nose);
  playerOn = true;
}

// ── 적 ──
// 상자 몸의 윗면과 앞면에 균열(가는 선)을 붙입니다. 위에서 내려다보는 카메라라 윗면의 선이 가장 잘 보입니다
function addCracks(e) {
  const size = e.type.size;
  const w = size[0], h = size[1], d = size[2];
  const cw = looks().crack.width * Math.max(w, d);
  const material = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const meshes = [];
  const lift = 0.012;
  // 윗면: 꺾인 선 하나(몸의 크기에 대한 비율로 적은 점들)
  const top = [[-0.36, -0.4], [0.06, -0.12], [-0.16, 0.14], [0.3, 0.46]];
  for (let i = 0; i + 1 < top.length; i++) {
    const ax = top[i][0] * w, az = top[i][1] * d, bx = top[i + 1][0] * w, bz = top[i + 1][1] * d;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(cw, 0.02, Math.hypot(bx - ax, bz - az) + cw), material);
    mesh.position.set((ax + bx) / 2, h / 2 + lift, (az + bz) / 2);
    mesh.rotation.y = Math.atan2(bx - ax, bz - az);
    meshes.push(mesh);
  }
  // 앞면: 윗면의 선이 모서리를 넘어 내려옵니다
  const front = [[0.3, 0.5], [0.08, 0.12], [0.24, -0.26]];
  for (let i = 0; i + 1 < front.length; i++) {
    const ax = front[i][0] * w, ay = front[i][1] * h, bx = front[i + 1][0] * w, by = front[i + 1][1] * h;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(cw, Math.hypot(bx - ax, by - ay) + cw, 0.02), material);
    mesh.position.set((ax + bx) / 2, (ay + by) / 2, d / 2 + lift);
    mesh.rotation.z = -Math.atan2(bx - ax, by - ay);
    meshes.push(mesh);
  }
  for (const mesh of meshes) e.body.add(mesh);
  return { material: material, meshes: meshes };
}

function bodyMeshes(e) {
  if (!e.bodyMats) return [e.body];
  const list = [];
  e.group.traverse(function (o) { if (o.isMesh && e.bodyMats.indexOf(o.material) !== -1) list.push(o); });
  return list;
}

function restoreEnemy(e) {
  const look = e.bodyLook;
  for (const mesh of bodyMeshes(e)) {
    mesh.material.color.set(look.color);
    rimOff(mesh);
  }
  // 걷어 냈던 예고의 몸빛을 돌려줍니다(멈춰 있는 동안에는 몹의 코드가 다시 칠하지 않습니다)
  if (look.signal) {
    for (const mat of e.bodyMats || [e.mat]) {
      mat.emissive.set(look.signal.color);
      mat.emissiveIntensity = look.signal.power;
    }
  }
  if (look.cracks) {
    for (const mesh of look.cracks.meshes) { e.body.remove(mesh); mesh.geometry.dispose(); }
    look.cracks.material.dispose();
  }
  if (e.glowMats) {
    for (const mat of e.glowMats) {
      mat.color.set(CONFIG.colors.roomType.boss);
      mat.emissive.set(CONFIG.colors.roomType.boss);
      mat.emissiveIntensity = CONFIG.boss.look.glow;
    }
  }
  e.bodyLook = null;
}

function updateEnemyLook(e, live) {
  const cfg = looks();
  if (cfg.enemy === 0) {
    if (e.bodyLook) restoreEnemy(e);
    return;
  }
  if (!e.bodyLook) e.bodyLook = { color: e.mat.color.getHex(), signal: null, cracks: e.glowMats ? null : addCracks(e) };
  const look = e.bodyLook;
  const body = cfg.enemyList[cfg.enemy - 1].color;
  for (const mesh of bodyMeshes(e)) {
    mesh.material.color.set(body);
    rimOn(mesh);
  }
  // 몹과 용의 코드가 정한 몸빛을 읽습니다. 흰색(맞은 순간)은 그대로 두고, 보라 계열(예고, 공격하는 순간)만 균열로 옮깁니다
  const mat = e.mat;
  const white = mat.emissive.getHex() === CONFIG.colors.impact;
  if (mat.emissiveIntensity > 0 && !white) look.signal = { color: mat.emissive.getHex(), power: mat.emissiveIntensity };
  else if (live || (mat.emissiveIntensity > 0 && white)) look.signal = null;   // 게임이 흘러가는 중에 몸빛이 없으면 예고가 끝난 것
  if (!white) for (const m of e.bodyMats || [mat]) m.emissiveIntensity = 0;

  const idle = shade(body, cfg.crack.idle);
  if (look.cracks) {
    if (look.signal) look.cracks.material.color.set(look.signal.color).multiplyScalar(Math.min(1, look.signal.power));
    else look.cracks.material.color.copy(idle);
  }
  if (e.glowMats) {
    // 용: 눈과 등줄기가 균열입니다. 늘 켜진 자홍 대신, 평소에는 꺼진 선이고 예고할 때 보라로 켜집니다
    for (const m of e.glowMats) {
      m.color.copy(idle);
      if (look.signal) {
        m.emissive.set(look.signal.color);
        m.emissiveIntensity = Math.min(1, look.signal.power);
      } else {
        m.emissiveIntensity = 0;
      }
    }
  }
}

// 메인 루프가 매 프레임(몹과 용을 움직인 뒤, 그리기 전에) 부릅니다. 후보가 둘 다 꺼져 있고 되돌릴 것도 없으면 아무것도 하지 않습니다
export function updateBodyLook() {
  const cfg = looks();
  updatePlayerLook();
  // 게임이 흘러가는 중인지: 그동안에는 몹의 코드가 매 프레임 몸빛을 다시 정합니다(멈춰 있거나 히트 스톱 중에는 정하지 않습니다)
  const live = (game.phase === "farming" || game.phase === "boss" || game.phase === "ending") && !game.paused && !(game.hitStop > 0);
  let any = cfg.player > 0;
  for (const e of enemies) {
    if (e.kind === "dummy") continue;   // 정비소의 허수아비는 적이 아닙니다
    if (cfg.enemy > 0 || e.bodyLook) {
      updateEnemyLook(e, live);
      any = true;
    }
  }
  if (any) updateRim();
}
