// ─────────────────────────────────────────────
// 유틸: 여러 파일에서 같이 쓰는 작은 도구 함수
// ─────────────────────────────────────────────
export function rand(min, max) { return min + Math.random() * (max - min); }
export function randInt(min, max) { return Math.floor(rand(min, max + 1)); }

// 가중치에 따라 하나를 뽑습니다. items는 { weight: 숫자 }를 가진 객체들의 배열.
// 예: weight가 3인 것은 1인 것보다 세 배 자주 뽑힙니다.
// 방법: 가중치를 전부 더한 길이의 막대에서 무작위 지점을 찍고, 그 지점이 속한 칸을 고릅니다
export function pickWeighted(items) {
  let total = 0;
  for (const item of items) total += item.weight;
  let point = Math.random() * total;
  for (const item of items) {
    point -= item.weight;
    if (point < 0) return item;
  }
  return items[items.length - 1];
}

// 0xff9a3d 같은 숫자 색을 "#ff9a3d" 같은 CSS 색 글자로 바꿉니다
// (Three.js는 숫자 색을, HTML과 캔버스는 글자 색을 씁니다)
export function hexToCss(hex) {
  return "#" + hex.toString(16).padStart(6, "0");
}

// 장면에서 뺀 물체의 도형·재질·그림(텍스처) 메모리를 해제합니다.
// Three.js는 장면에서 빼기만 해서는 그래픽 메모리가 남아 있어서 직접 해제해야 합니다
export function disposeObject(obj) {
  obj.traverse(function (child) {
    if (child.geometry) child.geometry.dispose();
    if (child.material) {
      if (child.material.map) child.material.map.dispose();
      child.material.dispose();
    }
  });
}
