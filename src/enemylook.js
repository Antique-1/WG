import * as THREE from "three";
import { CONFIG } from "./config.js";
import { ensureOutlineNormals } from "./outline.js";
import { applyRim, setRim } from "./rim.js";
import { applyInk } from "./ink.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// ─────────────────────────────────────────────
// 적의 몸빛(디렉터, 2026-11-29. G-1 추가에서 고른 것: 적 A 보랏빛 회색 + 예고하는 동안 림 라이트를 보라로)
//
// 적(몹 4종, 엘리트, 용)은 "침식된 존재"입니다: 평소에는 어둡고 채도 낮은 몸(CONFIG.colors.enemyBody. 종류와 엘리트가 전부 같은 색이고 구분은 실루엣과 크기).
// **공격을 예고할 때 몸 전체가 빛나지 않습니다.** 대신 둘이 켜집니다("늘 켜진 것은 차분하게, 순간만 강하게". 적의 네온 금지의 유일한 예외):
//   1) 몸의 침식 균열(가는 선): 평소에는 몸보다 어두운 꺼진 선 → 예고 = 보라(colors.danger) → 공격하는 순간 = 밝은 보라(colors.dangerHot)
//   2) 림 라이트(rim.js): 평소에는 바이옴의 조명색 → 예고와 공격하는 순간에는 같은 보라로, 더 세고 넓게(enemy.look.rim).
//      균열만으로는 예고가 그전(몸 전체가 보라)보다 약해서 디렉터가 고른 보강입니다
// 맞은 순간의 흰 번쩍임은 그전처럼 몸 전체입니다(흰색 = 타격). 균열과 림은 그동안에도 예고를 계속 알립니다.
// 용은 눈과 등줄기가 균열입니다(그전에는 늘 켜진 자홍이었습니다: "캐릭터와 몹에 네온 없음"). 포효하는 동안에는 균열만 점등 곡선으로 켜집니다(림은 그대로: 공격의 예고가 아니라서).
//
// 이 파일은 몸을 만드는 것과 칠하는 것만 합니다. 언제 무엇을 알릴지는 enemy.js와 boss.js가 정해 paintEnemy로 넘깁니다.
// 정비소의 허수아비는 적이 아니라서 이 파일을 쓰지 않습니다(그전 색 그대로, 균열과 림 없음).
// (2026-11-29의 후보 비교용 bodylook.js를 지우고 그 표현을 여기로 옮겼습니다. 균열의 모양은 임시 도형용이고 진짜 모델에서는 모델에 그린 선으로 바꿉니다)
// ─────────────────────────────────────────────

const scratch = new THREE.Color();

// 화면에 보이는 색(sRGB) 기준으로 factor배(roomart.js의 shade와 같은 계산)
function shade(hex, factor) {
  const c = scratch.set(hex).convertLinearToSRGB();
  return new THREE.Color().setRGB(c.r * factor, c.g * factor, c.b * factor, THREE.SRGBColorSpace);
}

// 적의 몸 한 덩어리(상자). 재질에 림 라이트를 걸고(재질마다 제 색: 예고 때 보라로 바꾸려고) 도형에 림이 쓰는 평균 법선을 붙입니다
export function makeEnemyBody(size, color) {
  const material = new THREE.MeshStandardMaterial({ color: color, roughness: 0.6 });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), material);
  ensureOutlineNormals(mesh.geometry);
  applyRim(material, true);
  applyInk(material, "enemy");   // 먹 그림자(2026-11-30. G-3단계): 상자 몸이라 면이 통째로 밝거나 어둡습니다. 예고의 보라 림과 맞은 순간의 흰 번쩍임은 그 위에 더해집니다
  const rim = CONFIG.enemy.look.rim;
  setRim(material, CONFIG.colors.decorGlow, rim.calm.strength, rim.calm.power, rim.topBias);
  return mesh;
}

// 상자 몸(body. 크기 size)의 윗면과 앞면에 균열(가는 선)을 붙입니다. 위에서 내려다보는 카메라라 윗면의 선이 가장 잘 보입니다.
// 선은 조명을 받지 않는 재질 하나이고, 선분들을 도형 하나로 모아 물체 하나로 그립니다(몹마다 그리기 호출 하나). 빛 번짐은 걸지 않습니다("블룸은 두 곳에만")
export function addCracks(body, size) {
  const w = size[0], h = size[1], d = size[2];
  const cw = CONFIG.enemy.look.crack.width * Math.max(w, d);
  const material = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const lift = 0.012;
  const pieces = [];
  const place = new THREE.Object3D();
  const put = function (geometry) {
    place.updateMatrix();
    pieces.push(geometry.applyMatrix4(place.matrix));
  };
  // 윗면: 꺾인 선 하나(몸의 크기에 대한 비율로 적은 점들)
  const top = [[-0.36, -0.4], [0.06, -0.12], [-0.16, 0.14], [0.3, 0.46]];
  for (let i = 0; i + 1 < top.length; i++) {
    const ax = top[i][0] * w, az = top[i][1] * d, bx = top[i + 1][0] * w, bz = top[i + 1][1] * d;
    place.position.set((ax + bx) / 2, h / 2 + lift, (az + bz) / 2);
    place.rotation.set(0, Math.atan2(bx - ax, bz - az), 0);
    put(new THREE.BoxGeometry(cw, 0.02, Math.hypot(bx - ax, bz - az) + cw));
  }
  // 앞면: 윗면의 선이 모서리를 넘어 내려옵니다
  const front = [[0.3, 0.5], [0.08, 0.12], [0.24, -0.26]];
  for (let i = 0; i + 1 < front.length; i++) {
    const ax = front[i][0] * w, ay = front[i][1] * h, bx = front[i + 1][0] * w, by = front[i + 1][1] * h;
    place.position.set((ax + bx) / 2, (ay + by) / 2, d / 2 + lift);
    place.rotation.set(0, 0, -Math.atan2(bx - ax, by - ay));
    put(new THREE.BoxGeometry(cw, Math.hypot(bx - ax, by - ay) + cw, 0.02));
  }
  const merged = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  body.add(new THREE.Mesh(merged, material));
  return material;
}

// 꺼진 균열의 색(몸 색 × enemy.look.crack.idle). 용의 눈과 등줄기를 만들 때도 씁니다
export function crackIdleColor(bodyColor) {
  return shade(bodyColor, CONFIG.enemy.look.crack.idle);
}

// 적 e의 몸빛을 칠합니다(enemy.js와 boss.js가 매 프레임).
//   flash   맞은 순간인지(몸 전체가 흰색)
//   signal  "none" 평소 / "windup" 공격을 예고하는 중 / "strike" 공격하는 순간(돌진 중, 불길, 꼬리) / "roar" 용의 포효(균열만)
//   level   신호의 세기(0 ~ 1. 몹의 예고 0.9, 용의 예고는 0.4에서 0.9로 차오름)
// e가 가진 것: mat(몸의 재질) 또는 bodyMats(용: 몸의 재질들), crackMat(몹: 균열의 재질) 또는 glowMats(용: 눈과 등줄기), type.color(몸 색)
// 칠한 신호는 e.signal, e.signalLevel에 남깁니다(도구가 읽습니다)
export function paintEnemy(e, flash, signal, level) {
  const look = CONFIG.enemy.look;
  const mats = e.bodyMats || [e.mat];
  const lit = signal !== "none";
  const hex = signal === "strike" ? CONFIG.colors.dangerHot : CONFIG.colors.danger;
  const power = lit ? Math.min(1, level) : 0;
  const warn = signal === "windup" || signal === "strike";   // 림까지 보라로 바꾸는 신호(공격의 예고와 공격)

  for (const mat of mats) {
    if (flash) {
      mat.emissive.set(CONFIG.colors.impact);
      mat.emissiveIntensity = 1;
    } else {
      mat.emissiveIntensity = 0;
    }
    // 평소의 림은 캐릭터의 림(CONFIG.rim)과 따로입니다(enemy.look.rim.calm): 캐릭터용으로 고른 "가는 테"를 어두운 상자 몸에 그대로 쓰면 아래쪽 모서리가 조명색으로 밝게 빛나 네온처럼 보입니다
    if (warn) setRim(mat, hex, look.rim.strength * power, look.rim.power, look.rim.topBias);
    else setRim(mat, CONFIG.colors.decorGlow, look.rim.calm.strength, look.rim.calm.power, look.rim.topBias);
  }

  if (!e.crackIdle) e.crackIdle = crackIdleColor(e.type.color);
  if (e.crackMat) {
    if (lit) e.crackMat.color.set(hex).multiplyScalar(power);
    else e.crackMat.color.copy(e.crackIdle);
  }
  if (e.glowMats) {
    for (const mat of e.glowMats) {
      mat.color.copy(e.crackIdle);
      mat.emissive.set(hex);
      mat.emissiveIntensity = power;
    }
  }
  e.signal = signal;
  e.signalLevel = power;
}
