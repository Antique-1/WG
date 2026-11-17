import * as THREE from "three";

// ─────────────────────────────────────────────
// 코드로 그리는 무늬: 방 가장자리의 장식 띠에 쓰는 그림을 캔버스(보이지 않는 그림판)에 그려 텍스처로 만듭니다.
// 이미지 파일을 쓰지 않는 이유: 바이옴마다 무늬를 바꾸거나 새로 만들 때 여기에 그리는 함수만 추가하면 됩니다.
// (tempart.js는 "진짜 에셋이 오기 전의 임시 그림"이고, 이 파일의 무늬는 계속 쓰는 것입니다)
//
// 그림의 규칙
//   검은 바탕에 흰 무늬. 쓰는 쪽은 "색을 더하는 재질"에 입히므로 검정은 아무것도 더하지 않고 흰 곳만 빛납니다.
//   흰 곳의 색은 재질이 곱합니다(바이옴의 조명색). 그래서 그림 하나로 어느 바이옴의 색이든 낼 수 있습니다
//
// 띠의 무늬 한 벌은 그림 두 장입니다
//   straight  변을 따라 되풀이되는 한 마디. 가로가 띠의 길이 방향(한 마디), 세로가 띠의 폭 방향
//             위아래 가장자리 근처에 가는 선이 한 줄씩 지나가고, 그 사이에 무늬가 놓입니다.
//             마디가 이어 붙을 때 무늬가 잘리지 않도록, 가로의 양 끝(이음매)에 걸치는 무늬는 반쪽씩 양쪽에 그립니다
//   corner    네 귀퉁이에 놓는 정사각형. 사방을 두른 선이 이웃한 변의 두 줄과 그대로 이어집니다.
//             어느 귀퉁이에 놓아도 되도록 상하좌우가 같은 모양으로 그립니다
// ─────────────────────────────────────────────

const SIZE = 256;          // 그림의 가로세로 픽셀 수
const LINE_INSET = 0.1;    // 두 줄의 선이 띠의 가장자리에서 들어온 거리(띠의 폭에 대한 비율). straight와 corner가 같아야 선이 이어집니다
const LINE_WIDTH = 0.045;  // 선의 굵기(띠의 폭에 대한 비율)

const cache = {};          // 무늬 이름 → { straight, corner }

function makeCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.strokeStyle = "#ffffff";
  ctx.fillStyle = "#ffffff";
  ctx.lineWidth = SIZE * LINE_WIDTH;
  ctx.lineJoin = "miter";
  return { canvas: canvas, ctx: ctx };
}

function toTexture(canvas, repeatX) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;   // 비스듬히 볼 때 무늬가 뭉개지지 않게
  if (repeatX) texture.wrapS = THREE.RepeatWrapping;   // 가로로 되풀이
  return texture;
}

// 마름모. (cx, cy) 가운데, r 가운데에서 꼭짓점까지. 길이는 전부 그림 한 변에 대한 비율입니다
function diamond(ctx, cx, cy, r, filled) {
  ctx.beginPath();
  ctx.moveTo(SIZE * cx, SIZE * (cy - r));
  ctx.lineTo(SIZE * (cx + r), SIZE * cy);
  ctx.lineTo(SIZE * cx, SIZE * (cy + r));
  ctx.lineTo(SIZE * (cx - r), SIZE * cy);
  ctx.closePath();
  if (filled) ctx.fill();
  else ctx.stroke();
}

// 가로로 끝에서 끝까지 지나가는 선 두 줄(띠의 바깥쪽 선과 안쪽 선)
function twoLines(ctx) {
  for (const y of [LINE_INSET, 1 - LINE_INSET]) {
    ctx.beginPath();
    ctx.moveTo(0, SIZE * y);
    ctx.lineTo(SIZE, SIZE * y);
    ctx.stroke();
  }
}

// 사방을 두른 선(귀퉁이용)
function frame(ctx) {
  const a = SIZE * LINE_INSET;
  ctx.strokeRect(a, a, SIZE - a * 2, SIZE - a * 2);
}

// 무늬 목록. 새 무늬는 여기에 한 묶음 추가하고, 바이옴 정의(CONFIG.env.biomes)의 edgePattern에 그 이름을 적습니다
const EDGE_PATTERNS = {
  // 마름모와 작은 점이 번갈아 나오는 무늬. 바닥 타일의 네모 홈·징 무늬, 가운데 문양의 선과 같은 굵기와 느낌으로 맞췄습니다
  diamond: {
    // 한 마디: 가운데에 마름모(테두리만), 양 끝 이음매에 작은 점(속이 찬 작은 마름모)이 반쪽씩
    straight: function (ctx) {
      twoLines(ctx);
      diamond(ctx, 0.5, 0.5, 0.21, false);
      diamond(ctx, 0.5, 0.5, 0.05, true);
      diamond(ctx, 0, 0.5, 0.07, true);
      diamond(ctx, 1, 0.5, 0.07, true);
    },
    // 귀퉁이: 사방을 두른 선 안에 겹친 네모와 마름모(사각 장식)
    corner: function (ctx) {
      frame(ctx);
      const b = SIZE * 0.27;
      ctx.strokeRect(b, b, SIZE - b * 2, SIZE - b * 2);
      diamond(ctx, 0.5, 0.5, 0.15, false);
      diamond(ctx, 0.5, 0.5, 0.05, true);
    },
  },
};

// name 무늬의 띠 그림 두 장을 돌려줍니다. 모르는 이름이면 기본 무늬(diamond)입니다. 한 번 만든 것은 계속 씁니다
export function edgeBandTextures(name) {
  const key = EDGE_PATTERNS[name] ? name : "diamond";
  if (!cache[key]) {
    const straight = makeCanvas();
    EDGE_PATTERNS[key].straight(straight.ctx);
    const corner = makeCanvas();
    EDGE_PATTERNS[key].corner(corner.ctx);
    cache[key] = { straight: toTexture(straight.canvas, true), corner: toTexture(corner.canvas, false) };
  }
  return cache[key];
}
