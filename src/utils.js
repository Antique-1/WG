// ─────────────────────────────────────────────
// 유틸: 여러 파일에서 같이 쓰는 작은 도구 함수
// ─────────────────────────────────────────────
// rng는 0 이상 1 미만의 수를 돌려주는 함수입니다. 적지 않으면 매번 다른 값(Math.random)을 쓰고,
// makeRng(시드)로 만든 것을 넘기면 시드가 같을 때 항상 같은 값이 나옵니다
export function rand(min, max, rng = Math.random) { return min + rng() * (max - min); }
export function randInt(min, max, rng = Math.random) { return Math.floor(rand(min, max + 1, rng)); }

// 시드 난수: 같은 시드(정수)로 만들면 언제나 같은 순서의 수가 나오는 난수 함수를 돌려줍니다.
// 방을 "시드 하나"로 다시 똑같이 만들 수 있게 하려고 씁니다 (알고리즘은 mulberry32)
export function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 정수 몇 개를 섞어 0 이상 1 미만의 수 하나를 만듭니다. 넣은 값이 같으면 결과도 항상 같습니다.
// makeRng는 "부른 순서"에 따라 값이 정해지지만, 이것은 "넣은 값"(예: 시드, 칸의 가로·세로 번호)만으로 정해집니다.
// 그래서 칸을 어떤 순서로 채우든 같은 칸에는 같은 타일이 나옵니다
export function hash01(seed, a = 0, b = 0, c = 0) {
  let h = seed >>> 0;
  h = Math.imul(h ^ (a + 0x9e3779b9), 0x85ebca6b); h ^= h >>> 13;
  h = Math.imul(h ^ (b + 0x7f4a7c15), 0xc2b2ae35); h ^= h >>> 16;
  h = Math.imul(h ^ (c + 0x165667b1), 0x27d4eb2f); h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}

// 가중치에 따라 하나를 뽑습니다. items는 { weight: 숫자 }를 가진 객체들의 배열.
// 예: weight가 3인 것은 1인 것보다 세 배 자주 뽑힙니다.
// 방법: 가중치를 전부 더한 길이의 막대에서 무작위 지점을 찍고, 그 지점이 속한 칸을 고릅니다
// roll은 그 지점을 정하는 0 이상 1 미만의 수입니다. 적지 않으면 매번 다르게 뽑습니다
export function pickWeighted(items, roll = Math.random()) {
  let total = 0;
  for (const item of items) total += item.weight;
  let point = roll * total;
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
      // 면마다 재질이 다른 물체는 재질이 목록으로 들어 있습니다(예: 로비의 두 톤 상자)
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      for (const material of materials) {
        if (material.map) material.map.dispose();
        material.dispose();
      }
    }
  });
}
