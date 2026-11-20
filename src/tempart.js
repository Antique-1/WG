import * as THREE from "three";

// ─────────────────────────────────────────────
// 임시 그림: 타일 모델과 문양 그림 파일이 아직 없을 때 대신 쓰는 무늬를 코드로 그립니다.
// 보이지 않는 캔버스(그림판)에 그린 뒤 그것을 그림(텍스처)으로 씁니다.
// 디렉터가 만든 모델·그림 파일이 CONFIG.env에 등록되면 그 자리에는 이 파일의 그림이 쓰이지 않습니다
//
// 색 규칙
//   타일 무늬: 흰색(1.0)이 "바닥의 기본 명도"이고, 회색일수록 그만큼 어둡게 나옵니다(색은 쓰는 쪽이 곱합니다)
//   문양: 투명 배경에 흰색 선. 흰 부분이 바이옴의 trim 색으로 칠해집니다
// 무작위 값은 쓰지 않습니다. 같은 이름의 무늬는 언제나 같은 그림입니다(방 배치가 시드로 고정되게)
// ─────────────────────────────────────────────

const TILE_PX = 256;     // 타일 무늬의 가로세로 픽셀 수
const EMBLEM_PX = 512;   // 문양의 가로세로 픽셀 수

const tileCache = {};    // 이름 → 텍스처 (한 번 만든 것을 계속 씁니다)
const emblemCache = {};

function toTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;   // 비스듬히 볼 때 무늬가 뭉개지지 않게
  return texture;
}

function gray(v) {
  const n = Math.round(v * 255);
  return "rgb(" + n + "," + n + "," + n + ")";
}

// ── 타일 무늬 ──
// 모든 타일이 같이 쓰는 바탕: 흰 면.
// (2026-11-20: 가장자리에 그려 넣던 어두운 테두리(명도 0.7배, 3픽셀)를 뺐습니다. 줄눈은 roomart.js의 타일 재질이 그리고,
//  세기는 CONFIG.env.floor.groutStrength로 조절합니다. 그림에 박아 두면 세기를 바꿀 수 없고 덧그린 줄눈과 겹쳐 두 겹이 됩니다)
function drawTileBase(ctx, s) {
  ctx.fillStyle = gray(1);
  ctx.fillRect(0, 0, s, s);
}

const TILE_DRAWERS = {
  base: function () {},

  // 금 간 타일: 한쪽 변에서 안쪽으로 뻗는 금과 깨진 모서리
  crack: function (ctx, s) {
    ctx.strokeStyle = gray(0.68);
    ctx.lineWidth = 4;
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(s * 0.0, s * 0.34);
    ctx.lineTo(s * 0.18, s * 0.40);
    ctx.lineTo(s * 0.30, s * 0.31);
    ctx.lineTo(s * 0.47, s * 0.47);
    ctx.lineTo(s * 0.58, s * 0.44);
    ctx.lineTo(s * 0.74, s * 0.62);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(s * 0.47, s * 0.47);
    ctx.lineTo(s * 0.42, s * 0.66);
    ctx.lineTo(s * 0.50, s * 0.80);
    ctx.stroke();
    ctx.fillStyle = gray(0.74);
    ctx.beginPath();
    ctx.moveTo(s, s * 0.78);
    ctx.lineTo(s, s);
    ctx.lineTo(s * 0.80, s);
    ctx.closePath();
    ctx.fill();
  },

  // 네모 홈 타일: 안쪽에 한 단 낮은 네모 판과 한쪽 모서리의 눈금
  inset: function (ctx, s) {
    const m = s * 0.2;
    ctx.fillStyle = gray(0.9);
    ctx.fillRect(m, m, s - m * 2, s - m * 2);
    ctx.strokeStyle = gray(0.66);
    ctx.lineWidth = 5;
    ctx.strokeRect(m, m, s - m * 2, s - m * 2);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(m, m + s * 0.16);
    ctx.lineTo(m + s * 0.16, m);
    ctx.stroke();
  },

  // 징 타일: 한쪽 모서리에 ㄱ자로 박힌 작은 징 셋과 가는 선
  studs: function (ctx, s) {
    ctx.fillStyle = gray(0.64);
    const d = s * 0.07;
    const spots = [[0.16, 0.16], [0.34, 0.16], [0.16, 0.34]];
    for (const p of spots) ctx.fillRect(s * p[0] - d / 2, s * p[1] - d / 2, d, d);
    ctx.strokeStyle = gray(0.78);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(s * 0.5, s * 0.16);
    ctx.lineTo(s * 0.84, s * 0.16);
    ctx.lineTo(s * 0.84, s * 0.84);
    ctx.stroke();
  },
};

// name 무늬의 타일 그림을 돌려줍니다. 모르는 이름이면 기본 무늬(base)입니다
export function tileTexture(name) {
  const key = TILE_DRAWERS[name] ? name : "base";
  if (!tileCache[key]) {
    const canvas = document.createElement("canvas");
    canvas.width = TILE_PX;
    canvas.height = TILE_PX;
    const ctx = canvas.getContext("2d");
    drawTileBase(ctx, TILE_PX);
    TILE_DRAWERS[key](ctx, TILE_PX);
    tileCache[key] = toTexture(canvas);
  }
  return tileCache[key];
}

// ── 문양 ──
// 아래 도구들은 캔버스 한가운데를 중심으로 그립니다. 길이는 전부 "캔버스 한 변에 대한 비율"입니다
function ring(ctx, s, radius, width) {
  ctx.lineWidth = s * width;
  ctx.beginPath();
  ctx.arc(s / 2, s / 2, s * radius, 0, Math.PI * 2);
  ctx.stroke();
}

// 꼭짓점이 count개인 다각형. turn은 돌린 각도(도). 0이면 첫 꼭짓점이 위를 향합니다
function polygon(ctx, s, count, radius, width, turn) {
  ctx.lineWidth = s * width;
  ctx.lineJoin = "miter";
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const a = (turn * Math.PI) / 180 + (i / count) * Math.PI * 2 - Math.PI / 2;
    const x = s / 2 + Math.cos(a) * s * radius;
    const y = s / 2 + Math.sin(a) * s * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();
}

// 중심에서 바깥으로 뻗는 짧은 눈금 count개 (반지름 from에서 to까지)
function ticks(ctx, s, count, from, to, width) {
  ctx.lineWidth = s * width;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 - Math.PI / 2;
    ctx.moveTo(s / 2 + Math.cos(a) * s * from, s / 2 + Math.sin(a) * s * from);
    ctx.lineTo(s / 2 + Math.cos(a) * s * to, s / 2 + Math.sin(a) * s * to);
  }
  ctx.stroke();
}

const EMBLEM_DRAWERS = {
  // 일반 전투: 겹고리 + 네 방향 눈금
  normal: function (ctx, s) {
    ring(ctx, s, 0.46, 0.008);
    ring(ctx, s, 0.38, 0.022);
    ticks(ctx, s, 4, 0.2, 0.34, 0.014);
    ring(ctx, s, 0.1, 0.012);
  },
  // 엘리트 전투: 고리 + 맞물린 두 삼각형(뾰족한 인상)
  elite: function (ctx, s) {
    ring(ctx, s, 0.46, 0.008);
    ring(ctx, s, 0.41, 0.02);
    polygon(ctx, s, 3, 0.39, 0.02, 0);
    polygon(ctx, s, 3, 0.39, 0.01, 180);
    ring(ctx, s, 0.1, 0.014);
  },
  // 황금 상자: 고리 + 겹친 마름모(보석 모양). 상자의 등급 고리와 겹치지 않게 가운데는 비워 둡니다
  gold: function (ctx, s) {
    ring(ctx, s, 0.46, 0.008);
    polygon(ctx, s, 4, 0.44, 0.02, 0);
    polygon(ctx, s, 4, 0.31, 0.01, 0);
    ticks(ctx, s, 4, 0.31, 0.44, 0.01);
  },
  // 침식 제단(그전 침식 상점): 고리 + 시계 눈금 12개 + 모래시계
  altar: function (ctx, s) {
    ring(ctx, s, 0.46, 0.008);
    ring(ctx, s, 0.4, 0.016);
    ticks(ctx, s, 12, 0.33, 0.38, 0.012);
    ctx.lineWidth = s * 0.014;
    ctx.lineJoin = "miter";
    ctx.beginPath();
    ctx.moveTo(s * 0.36, s * 0.26);
    ctx.lineTo(s * 0.64, s * 0.26);
    ctx.lineTo(s * 0.36, s * 0.74);
    ctx.lineTo(s * 0.64, s * 0.74);
    ctx.closePath();
    ctx.stroke();
  },
  // 보스: 굵은 겹고리 + 여덟 꼭짓점 별(네모 둘을 어긋나게 겹친 것) + 눈금 8개
  boss: function (ctx, s) {
    ring(ctx, s, 0.47, 0.022);
    ring(ctx, s, 0.43, 0.008);
    polygon(ctx, s, 4, 0.41, 0.018, 0);
    polygon(ctx, s, 4, 0.41, 0.018, 45);
    ring(ctx, s, 0.2, 0.016);
    ticks(ctx, s, 8, 0.2, 0.29, 0.012);
    ring(ctx, s, 0.07, 0.012);
  },
};

// kind 방의 임시 문양을 돌려줍니다. 모르는 종류면 일반 전투 문양입니다
export function emblemTexture(kind) {
  const key = EMBLEM_DRAWERS[kind] ? kind : "normal";
  if (!emblemCache[key]) {
    const canvas = document.createElement("canvas");
    canvas.width = EMBLEM_PX;
    canvas.height = EMBLEM_PX;
    const ctx = canvas.getContext("2d");
    ctx.strokeStyle = "#ffffff";
    EMBLEM_DRAWERS[key](ctx, EMBLEM_PX);
    emblemCache[key] = toTexture(canvas);
  }
  return emblemCache[key];
}
