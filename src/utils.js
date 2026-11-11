// ─────────────────────────────────────────────
// 유틸: 여러 파일에서 같이 쓰는 작은 도구 함수
// ─────────────────────────────────────────────
export function rand(min, max) { return min + Math.random() * (max - min); }
export function randInt(min, max) { return Math.floor(rand(min, max + 1)); }

// 장면에서 뺀 물체의 도형·재질 메모리를 해제합니다.
// Three.js는 장면에서 빼기만 해서는 그래픽 메모리가 남아 있어서 직접 해제해야 합니다
export function disposeObject(obj) {
  obj.traverse(function (child) {
    if (child.geometry) child.geometry.dispose();
    if (child.material) child.material.dispose();
  });
}
