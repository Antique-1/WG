import * as THREE from "three";

// ─────────────────────────────────────────────
// 코드로 그리는 무늬: 방 가장자리의 장식 띠에 쓰는 그림을 캔버스(보이지 않는 그림판)에 그려 텍스처로 만듭니다.
// 이미지 파일을 쓰지 않는 이유: 바이옴마다 무늬를 바꾸거나 새로 만들 때 여기에 그리는 함수만 추가하면 됩니다.
// (tempart.js는 "진짜 에셋이 오기 전의 임시 그림"이고, 이 파일의 무늬는 계속 쓰는 것입니다)
//
// 그림의 규칙
//   검은 바탕에 흰 무늬. 쓰는 쪽은 "색을 더하는 재질"에 입히므로 검정은 아무것도 더하지 않고 흰 곳에만 색이 얹힙니다.
//   흰 곳의 색은 재질이 곱합니다. 그래서 그림 하나로 어두운 선도, 어느 바이옴의 조명색으로 빛나는 무늬도 낼 수 있습니다
//
// 띠는 세 가지 조각을 이어 붙여 만듭니다 (roomart.js의 addEdgeGlow)
//   변의 무늬   발광 지점 사이를 채우는 되풀이 무늬. 빛나지 않는 어두운 선으로 그립니다
//   발광 지점   변의 중간중간에 끼워 넣는 정사각형 마디. 가운데의 마름모만 조명색으로 빛납니다
//   귀퉁이     네 귀퉁이의 정사각형. 가운데의 장식만 조명색으로 빛납니다(귀퉁이도 발광 지점입니다)
//
// 무늬 한 벌이 그리는 그림
//   straight    변을 따라 되풀이되는 한 마디. 가로(u)가 띠의 길이 방향(한 마디), 세로(v)가 띠의 폭 방향
//               v = 0이 띠의 바깥 가장자리(벽 쪽), v = 1이 안쪽 가장자리(방 쪽)입니다.
//               양쪽 가장자리 근처에 가는 선이 한 줄씩 지나가고, 그 사이에 무늬가 놓입니다.
//               마디가 이어 붙을 때 무늬가 끊기지 않도록, 이음매(u = 0과 1)를 넘어가는 선은 양쪽에 이어서 그립니다
//   node        발광 지점의 어두운 부분: 지나가는 두 줄의 선, 양옆의 변에서 오는 선을 가운데 장식까지 이어 주는 선
//   nodeGlow    발광 지점의 빛나는 부분: 가운데의 마름모. u = 0과 1인 변에 양옆의 변이 붙습니다(좌우가 같은 모양)
//   corner      귀퉁이의 어두운 부분. (u, v) = (0, 0)이 방의 바깥 귀퉁이, (1, 1)이 방 안쪽을 향한 귀퉁이입니다
//               (roomart.js가 귀퉁이마다 그림을 뒤집어 입혀서 넷 다 이 방향이 됩니다).
//               u = 1인 변과 v = 1인 변에 이웃한 변의 띠가 붙습니다. 사방을 두른 선이 이웃한 띠의 두 줄과 이어집니다
//   cornerGlow  귀퉁이의 빛나는 부분: 가운데의 장식
//
// 빛무리용 그림(nodeHalo, cornerHalo): 빛나는 부분을 흐리게 번진 모습으로 한 번 더 그린 것. 쓰는 쪽이 또렷한 무늬 밑에
//   겹쳐 그려서 "무늬가 빛나며 둘레로 번지는" 모습을 만듭니다(블룸 대신 그려 넣는 빛). 번진 빛만 들어 있습니다
//
// 변의 무늬가 끝에서 어색하게 잘리지 않게 하는 값 (무늬마다 다릅니다)
//   start   변의 무늬가 시작하는 자리(마디 안에서의 위치, 0 ~ 1). 무늬의 "끊어도 깔끔한 곳"을 고릅니다
//   extra   마디 수를 "정수 + extra"로 맞춥니다. 시작과 끝이 같은 모양이 되게 하는 값(0 또는 0.5)
//   stretch 한 마디의 길이 배수. CONFIG.env.edgeGlow.period에 곱합니다(선이 많은 무늬는 길게 잡아야 뭉개지지 않습니다)
// ─────────────────────────────────────────────

const SIZE = 256;          // 그림의 가로세로 픽셀 수
const LINE_INSET = 0.1;    // 두 줄의 선이 띠의 가장자리에서 들어온 거리(띠의 폭에 대한 비율). 모든 조각이 같아야 선이 이어집니다
const LINE_WIDTH = 0.045;  // 두 줄의 선의 굵기(띠의 폭에 대한 비율)
const KEY_WIDTH = 0.055;   // 무늬를 그리는 선의 굵기

const cache = {};          // 무늬 이름과 빛무리 크기 → 그림 한 벌

// 그림판을 만듭니다. blur가 0보다 크면 "번진 빛만" 그려지는 그림판입니다(blur는 번지는 정도, 픽셀).
// 번진 빛만 그리는 방법: 캔버스의 그림자 기능을 씁니다. 도형은 그림판 밖 멀리(왼쪽으로 FAR만큼)에 그리고,
// 그 도형의 흐린 흰 그림자만 제자리(오른쪽으로 FAR만큼)에 떨어지게 합니다. 어느 브라우저에서나 되는 방법입니다
const FAR = SIZE * 4;
function makeCanvas(blur) {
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
  ctx.lineCap = "butt";
  if (blur > 0) {
    ctx.shadowColor = "#ffffff";
    ctx.shadowBlur = blur;
    ctx.shadowOffsetX = FAR;
    ctx.translate(-FAR, 0);
  }
  return { canvas: canvas, ctx: ctx };
}

// linear: 그림의 밝기 값을 "빛의 양" 그대로 쓸지. 빛무리용 그림은 그렇게 씁니다.
// (보통 그림처럼 다루면 옅은 값이 훨씬 더 옅어져서 번진 빛이 거의 안 보입니다. 블룸도 빛의 양으로 번지게 하므로 같은 방식입니다)
function toTexture(canvas, repeatX, linear) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  texture.anisotropy = 4;   // 비스듬히 볼 때 무늬가 뭉개지지 않게
  if (repeatX) texture.wrapS = THREE.RepeatWrapping;   // 가로로 되풀이
  return texture;
}

// 그림 좌표 (u, v)를 캔버스의 픽셀 자리로 바꿉니다. 캔버스는 위가 0이고 그림은 아래가 v = 0이라 세로를 뒤집습니다
function px(u) { return SIZE * u; }
function py(v) { return SIZE * (1 - v); }

// 꺾은선. points: [[u, v], ...]
function polyline(ctx, points) {
  ctx.beginPath();
  ctx.moveTo(px(points[0][0]), py(points[0][1]));
  for (let i = 1; i < points.length; i++) ctx.lineTo(px(points[i][0]), py(points[i][1]));
  ctx.stroke();
}

// 마름모. (u, v) 가운데, r 가운데에서 꼭짓점까지
function diamond(ctx, u, v, r, filled) {
  ctx.beginPath();
  ctx.moveTo(px(u), py(v - r));
  ctx.lineTo(px(u + r), py(v));
  ctx.lineTo(px(u), py(v + r));
  ctx.lineTo(px(u - r), py(v));
  ctx.closePath();
  if (filled) ctx.fill();
  else ctx.stroke();
}

// 가로로 끝에서 끝까지 지나가는 선 두 줄(띠의 바깥쪽 선과 안쪽 선).
// (그림의 양 끝을 넘겨 그립니다. 그림판 밖은 어차피 잘립니다)
function twoLines(ctx) {
  polyline(ctx, [[-1, LINE_INSET], [2, LINE_INSET]]);
  polyline(ctx, [[-1, 1 - LINE_INSET], [2, 1 - LINE_INSET]]);
}

// 사방을 두른 선(귀퉁이용)
function frame(ctx) {
  const a = LINE_INSET;
  ctx.strokeRect(px(a), py(1 - a), px(1 - a) - px(a), py(a) - py(1 - a));
}

// 발광 지점의 마름모: 테두리만 있는 마름모 안에 속이 찬 작은 마름모. 모든 무늬가 같이 씁니다
const NODE_R = 0.25;       // 마름모의 가운데에서 꼭짓점까지(띠의 폭에 대한 비율)
function nodeDiamond(ctx) {
  ctx.lineWidth = SIZE * KEY_WIDTH;
  diamond(ctx, 0.5, 0.5, NODE_R, false);
  diamond(ctx, 0.5, 0.5, 0.1, true);
}

// 뇌문의 세 높이(띠의 폭 방향 위치). 바깥쪽부터 낮은 줄, 가운데 줄, 높은 줄
const KEY_LOW = 0.27;
const KEY_MID = 0.5;
const KEY_HIGH = 0.73;

// 무늬 목록. 새 무늬는 여기에 한 묶음 추가하고, 바이옴 정의(CONFIG.env.biomes)의 edgePattern에 그 이름을 적습니다
const EDGE_PATTERNS = {
  // 뇌문(雷文): 한 줄의 선이 직각으로 꺾이며 갈고리 모양을 되풀이하는 무늬. 번개무늬라고도 하고, 서양의 미앤더(그릭 키)와 같은 계통입니다.
  // 한 마디의 길: 낮은 줄을 따라 오른쪽으로 → 위로 → 높은 줄을 따라 오른쪽으로 → 가운데 줄까지 내려와 → 왼쪽으로 되돌아와 → 낮은 줄로 내려옴.
  // 끝난 자리가 다음 마디의 시작이라 선이 끊기지 않고 이어집니다
  meander: {
    start: 0.5,     // 낮은 줄만 지나가는 자리에서 변의 무늬를 시작하고 끝냅니다(선 하나만 발광 지점이나 귀퉁이로 이어집니다)
    extra: 0,
    stretch: 1.5,   // 선이 촘촘해서 한 마디를 길게 잡습니다
    straight: function (ctx) {
      twoLines(ctx);
      ctx.lineWidth = SIZE * KEY_WIDTH;
      // 이음매를 넘어가는 선이 끊기지 않게 앞뒤 마디까지 같이 그립니다(캔버스 밖은 잘립니다)
      for (const k of [-1, 0, 1]) {
        polyline(ctx, [
          [k, KEY_LOW], [k + 2 / 3, KEY_LOW], [k + 2 / 3, KEY_HIGH], [k + 4 / 3, KEY_HIGH],
          [k + 4 / 3, KEY_MID], [k + 1, KEY_MID], [k + 1, KEY_LOW],
        ]);
      }
    },
    // 발광 지점: 양옆의 변에서 오는 낮은 줄이 조금 들어와 가운데 높이로 꺾여 올라가 마름모의 좌우 꼭짓점에 닿습니다
    // (어두운 선이 빛나는 마름모에 꽂히는 모양)
    node: function (ctx) {
      twoLines(ctx);
      ctx.lineWidth = SIZE * KEY_WIDTH;
      const tip = 0.5 - NODE_R;
      polyline(ctx, [[-1, KEY_LOW], [0.12, KEY_LOW], [0.12, KEY_MID], [tip, KEY_MID]]);
      polyline(ctx, [[2, KEY_LOW], [0.88, KEY_LOW], [0.88, KEY_MID], [1 - tip, KEY_MID]]);
    },
    nodeGlow: nodeDiamond,
    // 귀퉁이: 사방을 두른 선과, 이웃한 변에서 오는 낮은 줄을 그 선까지 이어 주는 짧은 선 둘(u = 1인 변, v = 1인 변)
    corner: function (ctx) {
      frame(ctx);
      ctx.lineWidth = SIZE * KEY_WIDTH;
      polyline(ctx, [[1 - LINE_INSET, KEY_LOW], [2, KEY_LOW]]);
      polyline(ctx, [[KEY_LOW, 1 - LINE_INSET], [KEY_LOW, 2]]);
    },
    // 귀퉁이의 빛나는 장식: 네모나게 말려 들어가는 선(回 모양의 뇌문)
    cornerGlow: function (ctx) {
      ctx.lineWidth = SIZE * KEY_WIDTH;
      polyline(ctx, [
        [0.27, 0.27], [0.73, 0.27], [0.73, 0.73], [0.27, 0.73], [0.27, 0.42],
        [0.58, 0.42], [0.58, 0.58], [0.42, 0.58],
      ]);
    },
  },

  // 마름모와 작은 점이 번갈아 나오는 무늬(처음에 쓰던 것)
  diamond: {
    start: 0.25,    // 점과 마름모 사이의 빈 자리에서 시작합니다
    extra: 0.5,     // 정수 + 반 마디: 마름모로 시작해 마름모로 끝납니다
    stretch: 1,
    // 한 마디: 가운데에 마름모(테두리만), 양 끝 이음매에 작은 점(속이 찬 작은 마름모)이 반쪽씩
    straight: function (ctx) {
      twoLines(ctx);
      diamond(ctx, 0.5, 0.5, 0.21, false);
      diamond(ctx, 0.5, 0.5, 0.05, true);
      diamond(ctx, 0, 0.5, 0.07, true);
      diamond(ctx, 1, 0.5, 0.07, true);
    },
    node: function (ctx) {
      twoLines(ctx);
    },
    nodeGlow: nodeDiamond,
    // 귀퉁이: 사방을 두른 선 안에 네모
    corner: function (ctx) {
      frame(ctx);
      ctx.strokeRect(px(0.27), py(0.73), px(0.73) - px(0.27), py(0.27) - py(0.73));
    },
    // 귀퉁이의 빛나는 장식: 마름모
    cornerGlow: function (ctx) {
      diamond(ctx, 0.5, 0.5, 0.15, false);
      diamond(ctx, 0.5, 0.5, 0.05, true);
    },
  },
};

// name 무늬의 띠 그림 한 벌과 변을 채우는 값(start, extra, stretch)을 돌려줍니다.
//   돌려주는 그림: straight, node, corner(어두운 선용) / nodeGlow, cornerGlow(빛나는 부분) / nodeHalo, cornerHalo(빛무리. 없으면 null)
//   haloSize  빛이 무늬에서 번지는 거리(띠의 폭에 대한 비율). 0이면 빛무리용 그림을 만들지 않습니다
// 모르는 이름이면 뇌문(meander)입니다. 한 번 만든 것은 계속 씁니다
export function edgeBandTextures(name, haloSize) {
  const patternName = EDGE_PATTERNS[name] ? name : "meander";
  const blur = Math.max(0, Math.round(SIZE * (haloSize || 0) * 2));   // 그림자의 흐림 값은 번지는 거리의 약 두 배로 줍니다
  const key = patternName + ":" + blur;
  if (!cache[key]) {
    const pattern = EDGE_PATTERNS[patternName];
    const draw = function (which, blurPx, repeatX) {
      const board = makeCanvas(blurPx);
      pattern[which](board.ctx);
      return toTexture(board.canvas, repeatX, blurPx > 0);
    };
    cache[key] = {
      straight: draw("straight", 0, true), node: draw("node", 0, false), corner: draw("corner", 0, false),
      nodeGlow: draw("nodeGlow", 0, false), cornerGlow: draw("cornerGlow", 0, false),
      nodeHalo: blur > 0 ? draw("nodeGlow", blur, false) : null,
      cornerHalo: blur > 0 ? draw("cornerGlow", blur, false) : null,
      start: pattern.start, extra: pattern.extra, stretch: pattern.stretch,
    };
  }
  return cache[key];
}
