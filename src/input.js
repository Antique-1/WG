import * as THREE from "three";

// ─────────────────────────────────────────────
// 입력: 키보드와 마우스의 "지금 상태"만 기록합니다.
// 그 입력으로 무엇을 할지는 player.js와 main.js가 정합니다
// ─────────────────────────────────────────────

// 눌려 있는 키. 예: keys.KeyW === true
export const keys = {};

// 마우스 상태. ndc는 화면 가운데가 (0, 0), 가장자리가 ±1인 좌표(조준 계산에 사용)
export const mouse = { down: false, ndc: new THREE.Vector2(0, -0.5) };

// e.code를 쓰면 한글 입력 상태에서도 WASD가 동작합니다
window.addEventListener("keydown", function (e) { keys[e.code] = true; });
window.addEventListener("keyup", function (e) { keys[e.code] = false; });
// 창이 포커스를 잃으면 keyup을 못 받아 키가 눌린 채로 남으므로 전부 뗀 것으로 처리
window.addEventListener("blur", function () {
  for (const k in keys) keys[k] = false;
  mouse.down = false;
});
window.addEventListener("mousemove", function (e) {
  mouse.ndc.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouse.ndc.y = -(e.clientY / window.innerHeight) * 2 + 1;
});
window.addEventListener("mousedown", function (e) { if (e.button === 0) mouse.down = true; });
window.addEventListener("mouseup", function (e) { if (e.button === 0) mouse.down = false; });
window.addEventListener("contextmenu", function (e) { e.preventDefault(); });

// 이동 키 입력을 길이 1짜리 방향으로 돌려줍니다 (입력이 없으면 x, z 모두 0)
export function readMoveInput() {
  const mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  const mz = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
  const len = Math.hypot(mx, mz);
  if (len === 0) return { x: 0, z: 0 };
  return { x: mx / len, z: mz / len };
}
