import * as THREE from "three";
import { CONFIG } from "./config.js";
import { startIgnite, clearIgnites, scaleColor } from "./ui/ignite.js";
import { rand, randInt, makeRng, hash01, disposeObject, hexToCss } from "./utils.js";
import { scene, camera, frameRoom, isRoomFraming } from "./scene.js";
import { markGlow } from "./postfx.js";
import { game, room } from "./state.js";
import { rollDoorKinds, roomInfo, chestDoorIndex } from "./reward.js";
import { buildRoomArt, refreshFloorLight, clearRoomArt } from "./roomart.js";
import { igniteBraziers, clearLights, setBraziers, braziersLit } from "./lighting.js";
import { uiTokens } from "./ui/tokens.js";
import { roomIconPaths } from "./ui/icons.js";
import { makeStairsLook } from "./stairs.js";

// ─────────────────────────────────────────────
// 방: 생성, 문, 벽·기둥 충돌
// 방의 겉모습(바닥 타일, 벽과 문틀, 기둥, 문양)은 roomart.js가 그립니다. 이 파일은 크기·기둥 위치·문짝과 충돌을 맡습니다
// ─────────────────────────────────────────────
const roomGroup = new THREE.Group();   // 문과 팻말
scene.add(roomGroup);
let lastArt = null;                    // 지금 방의 겉모습을 그릴 때 넘긴 값(겉모습만 다시 그릴 때 씁니다)

// 색 hex를 factor배 밝게(1보다 작으면 어둡게) 한 색. 화면에 보이는 밝기 기준으로 곱합니다
function shade(hex, factor) {
  const c = new THREE.Color(hex).convertLinearToSRGB();
  return new THREE.Color().setRGB(c.r * factor, c.g * factor, c.b * factor, THREE.SRGBColorSpace);
}

// 꼭짓점마다 색을 준 네모 판들을 도형 하나로 만듭니다.
// quads: [{ corners: [[x, y, z] × 4], colors: [색 × 4] }]. 꼭짓점 사이의 색은 자연스럽게 섞입니다(그라데이션)
function quadGeometry(quads) {
  const positions = [];
  const colors = [];
  const indices = [];
  for (const q of quads) {
    const start = positions.length / 3;
    for (let i = 0; i < 4; i++) {
      positions.push(q.corners[i][0], q.corners[i][1], q.corners[i][2]);
      colors.push(q.colors[i].r, q.colors[i].g, q.colors[i].b);
    }
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return geometry;
}

// 문 하나의 겉모습을 만듭니다. 닫힌 모습과 열린 모습을 둘 다 만들어 두고, 열릴 때 바꿔 보여 줍니다(openDoors).
//   닫힘: 빛나지 않는 어두운 문짝 두 장
//   열림: 어두운 통로(아래로 갈수록 조금 밝아짐) + 문틀 안쪽 가장자리의 발광 테두리 + 문 앞 바닥에 번지는 빛.
//         테두리와 바닥의 빛은 그 문 뒤에 있는 방 종류의 색입니다. 열렸다는 것을 밝기가 아니라 색으로 알립니다
//   x 문의 가로 위치 / wallZ 뒤쪽 벽의 앞면 / colorHex 방 종류 색
// 로비의 출구도 이 함수를 씁니다(lobby.js. 만든 것을 로비의 그룹으로 옮겨 갑니다)
//   size  문의 크기를 따로 줄 때 { width, frameWidth, frameHeight }(로비의 보스 문 = 대문). 적지 않으면 env.door
export function makeDoorLook(x, wallZ, colorHex, size) {
  const cfg = size ? Object.assign({}, CONFIG.env.door, size) : CONFIG.env.door;
  const biome = CONFIG.env.biomes[CONFIG.env.biome];
  const half = cfg.width / 2;
  const top = cfg.frameHeight - cfg.frameWidth;      // 문틀의 윗틀 아래 = 문이 뚫린 높이
  const depth = CONFIG.env.wall.thickness;           // 문이 뚫린 깊이 = 벽의 두께

  // 닫힌 문: 문짝 두 장. 가운데에 가는 틈을 둬서 양쪽으로 열리는 문으로 보이게 합니다
  const closed = new THREE.Group();
  const leafColor = shade(biome.wall, cfg.closedShade);
  const seam = 0.05;
  const leafZ = wallZ - 0.1;                         // 문짝은 벽 면보다 조금 들어가 있습니다
  const leaf = function (x0, x1) {
    return { corners: [[x0, 0, leafZ], [x1, 0, leafZ], [x1, top, leafZ], [x0, top, leafZ]], colors: [leafColor, leafColor, leafColor, leafColor] };
  };
  const seamColor = shade(biome.wall, cfg.closedShade * 0.5);
  closed.add(new THREE.Mesh(
    quadGeometry([
      leaf(x - half, x - seam),
      leaf(x + seam, x + half),
      { corners: [[x - seam, 0, leafZ], [x + seam, 0, leafZ], [x + seam, top, leafZ], [x - seam, top, leafZ]], colors: [seamColor, seamColor, seamColor, seamColor] },
    ]),
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
  ));

  // 열린 문
  const open = new THREE.Group();
  open.visible = false;

  // 통로 안쪽: 뚫린 자리의 맨 뒤에 세운 어두운 판. 위는 거의 검정, 아래로 갈수록 조금 밝아집니다
  const backZ = wallZ - depth + 0.02;
  const dark = shade(biome.floor, cfg.insideTopShade);
  const lit = shade(biome.floor, cfg.insideBottomShade);
  open.add(new THREE.Mesh(
    quadGeometry([{ corners: [[x - half, 0, backZ], [x + half, 0, backZ], [x + half, top, backZ], [x - half, top, backZ]], colors: [lit, lit, dark, dark] }]),
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
  ));

  // 발광 테두리: 문틀의 앞면에서 뚫린 자리에 맞닿은 가장자리(양쪽 세로 줄과 위쪽 가로 줄)
  const glowColor = new THREE.Color(colorHex).multiplyScalar(cfg.glow);
  const g = cfg.glowWidth;
  const rimZ = wallZ + 0.015;                        // 문틀 앞면보다 살짝 앞(겹쳐서 깜빡이지 않게)
  const flat = [glowColor, glowColor, glowColor, glowColor];
  const rim = new THREE.Mesh(
    quadGeometry([
      { corners: [[x - half - g, 0, rimZ], [x - half, 0, rimZ], [x - half, top, rimZ], [x - half - g, top, rimZ]], colors: flat },
      { corners: [[x + half, 0, rimZ], [x + half + g, 0, rimZ], [x + half + g, top, rimZ], [x + half, top, rimZ]], colors: flat },
      { corners: [[x - half - g, top, rimZ], [x + half + g, top, rimZ], [x + half + g, top + g, rimZ], [x - half - g, top + g, rimZ]], colors: flat },
    ]),
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
  );
  markGlow(rim);   // 빛 번짐(블룸)이 걸리는 물체로 지정
  open.add(rim);

  // 문 앞 바닥에 번지는 빛: 색을 더하는 그라데이션 판. 문 바로 앞 가운데가 가장 밝고, 멀어질수록·옆으로 갈수록 사라집니다
  if (cfg.floorGlow > 0 && cfg.floorGlowTiles > 0) {
    const reach = cfg.floorGlowTiles * CONFIG.env.tileSize;     // 방 안쪽으로 번지는 거리
    const spread = half + cfg.frameWidth + reach * 0.6;         // 좌우로 퍼지는 폭의 절반
    const light = new THREE.Color(colorHex).multiplyScalar(cfg.floorGlow);
    const y = 0.005;
    // 판을 잘게 나눠 꼭짓점마다 밝기를 줍니다(성기게 나누면 빛의 가장자리가 각져 보입니다).
    // 밝기 = 가로 감쇠 × 세로 감쇠. 가로는 문 너비 안에서 1이고 그 밖으로 갈수록 줄며, 세로는 문에서 멀어질수록 줍니다
    const cols = 12;
    const rows = 6;
    const core = half / spread;                                 // 문 너비가 전체 폭에서 차지하는 비율
    const power = function (c, r) {
      const u = Math.abs((c / cols) * 2 - 1);                   // 0 가운데 ~ 1 좌우 끝
      const side = u <= core ? 1 : Math.pow(1 - (u - core) / (1 - core), 2);
      return side * Math.pow(1 - r / rows, 2);
    };
    const at = function (c, r) { return light.clone().multiplyScalar(power(c, r)); };
    const px = function (c) { return x - spread + (c / cols) * spread * 2; };
    const pz = function (r) { return wallZ + (r / rows) * reach; };
    const quads = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        quads.push({
          corners: [[px(c), y, pz(r)], [px(c + 1), y, pz(r)], [px(c + 1), y, pz(r + 1)], [px(c), y, pz(r + 1)]],
          colors: [at(c, r), at(c + 1, r), at(c + 1, r + 1), at(c, r + 1)],
        });
      }
    }
    const glow = new THREE.Mesh(
      quadGeometry(quads),
      new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide })
    );
    glow.renderOrder = -2;   // 공격 예고 같은 다른 바닥 표시보다 먼저 그려서 그 밑에 깔리게 합니다
    open.add(glow);
  }

  roomGroup.add(closed);
  roomGroup.add(open);
  // glows: 문이 열릴 때 점등하는 것들(발광 테두리, 문 앞 바닥의 빛). 꼭짓점 색을 쓰는 재질이라 재질의 색이 밝기의 배수입니다
  return { closed: closed, open: open, glows: open.children.slice(1) };
}

// 방 벽과 기둥 밖으로 밀어내는 충돌 처리 (원 기준)
// 충돌은 벽의 모양과 관계없이 걸을 수 있는 범위(room.halfW, halfH)의 가장자리에서 막힙니다. 벽은 그 선에 맞춰 세워져 있습니다
export function collide(pos, radius) {
  pos.x = Math.max(-room.halfW + radius, Math.min(room.halfW - radius, pos.x));
  pos.z = Math.max(-room.halfH + radius, Math.min(room.halfH - radius, pos.z));
  for (const p of room.pillars) {
    const dx = pos.x - p.x;
    const dz = pos.z - p.z;
    const dist = Math.hypot(dx, dz);
    const min = radius + p.r;
    if (dist < min && dist > 0.0001) {
      pos.x = p.x + (dx / dist) * min;
      pos.z = p.z + (dz / dist) * min;
    }
  }
}

// 문 위에 띄우는 글자 팻말을 만듭니다.
// 3D 화면에는 글자를 바로 쓸 수 없어서, 보이지 않는 캔버스(그림판)에 글자를 그린 뒤
// 그 그림을 항상 카메라를 바라보는 판(Sprite)에 붙입니다
// wide: 팻말의 가로 배수(적지 않으면 1 = 가로 4칸). 글이 긴 팻말은 1.5처럼 넓힙니다(로비의 시설 꼬리표가 씁니다. lobby.js)
// icon: 방 종류의 이름("normal", "elite", "gold", "altar"). 주면 글 왼쪽에 그 방 종류의 아이콘을 같은 색으로 그립니다.
//       글이 비어 있으면("") 아이콘만 있는 정사각형 팻말이 됩니다(탑의 문 팻말. 디렉터, 2026-11-22: 방 종류는 아이콘으로만 알립니다)
//       "return"을 주면 귀환 계단의 아이콘입니다(내려가는 계단과 아래 화살표)
// 겉모습은 UI 키트의 꼬리표(문 팻말형)입니다: 어두운 판(UI 토큰의 panel. 지금 바이옴의 색) + 색 테두리 + 같은 색 글자, 직각
export function makeLabel(text, cssColor, wide = 1, icon = null) {
  if (icon && text === "") return makeIconLabel(cssColor, icon);
  const width = Math.round(256 * wide);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = uiTokens("farm").panel;   // 지금 바이옴의 패널 색(로비에서는 로비 팔레트가 지금 바이옴입니다)
  ctx.fillRect(0, 0, width, 64);
  ctx.strokeStyle = cssColor;
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, width - 6, 58);
  ctx.fillStyle = cssColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  // 아이콘: 24 × 24 칸의 선 그림을 40픽셀로 키워 왼쪽에 그립니다. 글은 남은 자리의 가운데에 놓습니다
  const paths = icon ? roomIconPaths(icon) : [];
  let left = 0;
  if (paths.length > 0) {
    const size = 40;
    ctx.save();
    ctx.translate(14, (64 - size) / 2);
    ctx.scale(size / 24, size / 24);
    ctx.lineWidth = 2.2;
    ctx.lineJoin = "miter";
    for (const d of paths) ctx.stroke(new Path2D(d));
    ctx.restore();
    left = 14 + size;
  }
  // 글이 자리를 넘치면 글자를 줄입니다(아이콘이 들어간 긴 이름)
  const space = width - left - 16;
  let fontSize = 30;
  ctx.font = "bold " + fontSize + 'px "Malgun Gothic", "Noto Sans KR", sans-serif';
  while (fontSize > 18 && ctx.measureText(text).width > space) {
    fontSize -= 1;
    ctx.font = "bold " + fontSize + 'px "Malgun Gothic", "Noto Sans KR", sans-serif';
  }
  ctx.fillText(text, left + (width - left) / 2, 34);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
  sprite.scale.set(4 * wide, 1, 1);
  return sprite;
}

// 아이콘만 있는 정사각형 팻말: 어두운 판 + 색 테두리 + 같은 색의 방 종류 아이콘. 크기와 자리는 placeLabel이 정합니다(env.door.labelIconSize).
// 글 팻말처럼 언제나 카메라를 보는 판(Sprite)이 아니라 문의 면에 붙은 판입니다(디렉터, 2026-11-22: 문의 기울기에 맞춰서).
// 그래서 화면에서 문과 같이 기울어 보입니다(원근 때문에 화면 가장자리의 문은 비스듬합니다)
function makeIconLabel(cssColor, icon) {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = uiTokens("farm").panel;
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = cssColor;
  ctx.lineWidth = 9;
  ctx.strokeRect(4.5, 4.5, size - 9, size - 9);
  // 아이콘: 24 × 24 칸의 선 그림을 판의 가운데에 크게
  const draw = 84;
  ctx.translate((size - draw) / 2, (size - draw) / 2);
  ctx.scale(draw / 24, draw / 24);
  ctx.lineWidth = 2.4;
  ctx.lineJoin = "miter";
  for (const d of roomIconPaths(icon)) ctx.stroke(new Path2D(d));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  // 문의 면(뒤쪽 벽과 나란한 세운 면)에 놓이는 판. 문의 빛에 가리지 않게 깊이와 관계없이 맨 위에 그립니다
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false })
  );
  plate.renderOrder = 10;
  plate.userData.iconOnly = true;
  return plate;
}

// 탑의 방을 통째로 치웁니다: 문과 팻말, 바닥·벽·기둥의 겉모습, 광원. 방의 충돌 정보도 비웁니다.
// 탑의 방이 아닌 공간(로비)을 만들기 전에 부릅니다(lobby.js). 다음에 buildRoom을 부르면 방이 다시 만들어집니다
export function clearRoom() {
  clearIgnites();   // 켜지는 중이던 문과 화로의 점등을 그만둡니다(물체가 치워집니다)
  disposeObject(roomGroup);
  roomGroup.clear();
  room.pillars = [];
  room.doors = [];
  room.stairs = null;
  lastArt = null;
  clearRoomArt();
  clearLights();
}

// 길이를 타일 한 칸의 배수로 맞춥니다(바닥 타일이 방 가장자리에서 잘리지 않게)
function snapToTile(length) {
  const t = CONFIG.env.tileSize;
  return Math.max(t, Math.round(length / t) * t);
}

// 방 생성. 크기와 기둥 배치가 방마다 달라집니다.
//   options.kind  방 종류(가운데 문양을 고르는 데 씁니다). 적지 않으면 "normal"
//   options.boss  true면 보스 방: 크기가 정해져 있고 기둥과 문이 없습니다
//   options.seed  방 시드(정수). 적지 않으면 이번 판의 시드와 층 번호로 만듭니다
// 방의 크기, 기둥, 바닥 타일 배치는 전부 방 시드에서 나옵니다. 시드가 같으면 같은 방이 만들어집니다
// (문 뒤의 방 종류와 적의 배치는 시드와 관계없이 매번 무작위입니다)
export function buildRoom(options = {}) {
  const isBoss = options.boss === true;
  const kind = isBoss ? "boss" : options.kind || "normal";
  // 보스 방은 층 번호 대신 0을 섞습니다(탑의 층은 1부터라 겹치지 않습니다)
  const seed = options.seed !== undefined ? options.seed : Math.floor(hash01(game.seed, isBoss ? 0 : game.floor) * 4294967296);
  const rng = makeRng(seed);
  // 보스 방은 층 번호와 관계없이 보스 전용 팔레트를 씁니다(디렉터, 2026-11-22: 자홍). 탑의 방은 floor.js가 층 번호로 이미 정해 두었습니다.
  // 겉모습을 그리기 전에 바꿔야 방의 색이 맞게 나옵니다
  if (isBoss) CONFIG.env.biome = CONFIG.env.bossBiome;

  disposeObject(roomGroup);
  roomGroup.clear();
  room.pillars = [];
  room.doors = [];
  room.stairs = null;
  room.seed = seed;

  const w = snapToTile(isBoss ? CONFIG.boss.roomW : rand(CONFIG.room.minW, CONFIG.room.maxW, rng));
  const h = snapToTile(isBoss ? CONFIG.boss.roomH : rand(CONFIG.room.minH, CONFIG.room.maxH, rng));
  room.halfW = w / 2;
  room.halfH = h / 2;

  // 기둥 (문 앞과 시작 지점은 비워 둠). 보스 방에는 없습니다
  if (!isBoss) {
    const pillarCount = randInt(CONFIG.room.minPillars, CONFIG.room.maxPillars, rng);
    const gap = CONFIG.room.pillarGap * CONFIG.env.tileSize;   // 기둥끼리 떨어져야 하는 최소 거리(칸)
    for (let i = 0; i < pillarCount; i++) {
      const r = rand(0.7, 1.1, rng);
      // 자리를 뽑아 보고 다른 기둥과 너무 가까우면 다시 뽑습니다. 끝내 못 찾으면 이 기둥은 놓지 않습니다
      for (let attempt = 0; attempt < 40; attempt++) {
        const x = rand(-room.halfW + 3, room.halfW - 3, rng);
        const z = rand(-room.halfH + 3.5, room.halfH - 4.5, rng);
        const tooClose = room.pillars.some(function (p) { return Math.hypot(p.x - x, p.z - z) < gap; });
        if (tooClose) continue;
        room.pillars.push({ x: x, z: z, r: r });
        break;
      }
    }
  }

  // 문 2개의 가로 위치(뒤쪽 벽). 보스 방에는 문이 없습니다
  const doorXs = isBoss ? [] : [-w / 4, w / 4];

  // 겉모습: 바닥, 벽(문 자리는 뚫고 문틀을 세움), 기둥
  // 카메라에 방의 크기를 알립니다("방에 맞춤"일 때 이 크기에 맞춰 화면을 잡습니다).
  // 화면 위쪽으로는 문틀 꼭대기까지 담습니다(문이 없는 보스 방은 화로가 다 보이는 높이까지)
  frameRoom({
    halfW: room.halfW, halfH: room.halfH,
    topHeight: doorXs.length > 0 ? CONFIG.env.door.frameHeight : CONFIG.env.lightTypes.brazier.height + 1.6,
  });
  lastArt = { w: w, h: h, kind: kind, seed: seed, pillars: room.pillars, doorXs: doorXs };
  // 탑의 방은 앞쪽 턱의 가운데를 터서 귀환 계단을 놓습니다(보스 방에는 없습니다. 아래 buildStairs)
  if (!isBoss) {
    const stairs = CONFIG.run.returnStairs;
    lastArt.frontGap = { x0: stairs.x - stairs.w / 2, x1: stairs.x + stairs.w / 2 };
  }
  // 문 옆의 화로는 꺼진 채로 시작합니다. 방을 끝내 문이 열리면 그 문 뒤 방의 종류 색으로 켜집니다(openDoors. 디렉터, 2026-11-22).
  // 문이 없는 보스 방의 화로는 처음부터 바이옴의 조명색으로 켜져 있습니다
  setBraziers(doorXs.length === 0, null);
  buildRoomArt(lastArt);

  // 문과 팻말. 문마다 그 뒤에 있는 방의 종류를 무작위로 뽑아 걸고, 문 위 팻말에 보여 줍니다.
  // 한 방의 문끼리는 종류가 겹치지 않습니다(reward.js의 rollDoorKinds).
  // 처음에는 닫혀 있고(어두운 문짝), 방을 클리어하면 열립니다(openDoors)
  // 문 하나는 상자 방 출현 확률표에 따라 황금 상자 방이 될 수 있습니다(reward.js의 chestDoorIndex. 일반·엘리트 전투 방에서만)
  const doorCfg = CONFIG.env.door;
  const chestIndex = chestDoorIndex(kind, doorXs.length);
  const doorKinds = rollDoorKinds(doorXs.length, chestIndex);
  for (const [index, x] of doorXs.entries()) {
    const doorKind = doorKinds[index];
    const info = roomInfo(doorKind);

    const look = makeDoorLook(x, -room.halfH, info.color);

    const label = makeLabel("", hexToCss(info.color), 1, doorKind);   // 글 없이 방 종류의 아이콘만(색은 방 종류 색)
    label.visible = false;   // 문이 닫혀 있는 동안에는 숨깁니다. 방을 끝내 문이 열릴 때 같이 나타납니다(디렉터, 2026-11-22. openDoors)
    placeLabel(label, x);
    roomGroup.add(label);

    room.doors.push({ x: x, z: -room.halfH + 0.6, kind: doorKind, look: look, label: label });
  }
  setBraziers(braziersLit(), brazierColors());   // 화로가 켜질 때의 색을 정해 둡니다(문 뒤 방의 종류 색)
  if (!isBoss) buildStairs(false);               // 귀환 계단. 문과 같이 닫힌 채로 시작합니다
}

// ── 귀환 계단(디렉터, 2026-11-23. 조기 귀환) ──
// 방 아래쪽(앞쪽 턱) 가운데의 내려가는 계단. 방을 끝내 문이 열릴 때 같이 열리고(openDoors), 그 앞에서 E를 누르면 파밍을 끝내고 로비로 돌아갑니다.
// 문 둘은 위쪽에 있어서 동선이 겹치지 않습니다. 모양은 로비의 탑 입구와 같은 계단입니다(stairs.js).
// 색은 무채색입니다(run.returnStairs.color): 금(보상), 보라(위험), 방 종류 색을 쓰지 않습니다.
// 이 파일은 겉모습, 팻말, "쓸 수 있는 거리인가"만 맡습니다. E를 받는 것은 main.js, 파밍을 끝내는 것은 run.js입니다
//   room.stairs = { x, z 계단의 한가운데(화면 밖 화살표가 가리키는 자리), rect 쓸 수 있는 범위의 기준 네모, look 겉모습, open 열렸는지, label 팻말, labelKey 팻말에 적힌 글 }

// 계단을 만들어 방에 놓습니다. open: 열린 모습으로 놓을지(겉모습만 다시 그릴 때 그전의 상태를 넘겨줍니다)
function buildStairs(open) {
  const cfg = CONFIG.run.returnStairs;
  const look = makeStairsLook({
    x: cfg.x, z0: room.halfH, w: cfg.w, steps: cfg.steps, stepDepth: cfg.stepDepth, stepDrop: cfg.stepDrop,
    palette: CONFIG.env.biomes[CONFIG.env.biome],
    stepShades: CONFIG.lobby.art.stepShades,   // 단마다의 어두워지는 정도는 로비의 탑 입구와 같은 값을 씁니다
    light: new THREE.Color(cfg.color).multiplyScalar(CONFIG.env.door.glow),
  });
  look.closed.visible = !open;
  look.open.visible = open;
  roomGroup.add(look.base);
  roomGroup.add(look.closed);
  roomGroup.add(look.open);
  const half = cfg.w / 2;
  room.stairs = {
    x: cfg.x, z: room.halfH + look.run / 2,
    rect: { x0: cfg.x - half, x1: cfg.x + half, z0: room.halfH, z1: room.halfH + CONFIG.env.wall.thickness },
    look: look, open: open, label: null, labelKey: "",
  };
}

// 매 프레임 호출(파밍 중, 방을 끝낸 뒤. floor.js): 팻말을 지금 남은 시간으로 맞추고, 캐릭터가 계단을 쓸 수 있는 거리에 있는지를 돌려줍니다.
// 팻말: 문 팻말과 같은 스타일로 아이콘 + "보스전 N초"(N = 지금 남은 시간 = 지금 귀환하면 보스전을 시작할 시간. 초가 바뀔 때만 새로 그립니다).
// 쓸 수 있는 거리에 서면 글 앞에 "[E] 귀환"이 붙습니다
//   position 캐릭터의 자리 / seconds 지금 남은 시간(초. 소수점 버림. run.js와 같은 계산을 floor.js가 넘겨줍니다)
export function updateReturnStairs(position, seconds) {
  const stairs = room.stairs;
  if (!stairs || !stairs.open) return false;
  const cfg = CONFIG.run.returnStairs;
  const dx = Math.max(stairs.rect.x0 - position.x, 0, position.x - stairs.rect.x1);
  const dz = Math.max(stairs.rect.z0 - position.z, 0, position.z - stairs.rect.z1);
  const near = Math.hypot(dx, dz) <= cfg.interactRadius;
  const text = (near ? cfg.promptText : "") + cfg.labelText.replace("{n}", seconds);
  if (text !== stairs.labelKey) {
    if (stairs.label) {
      roomGroup.remove(stairs.label);
      disposeObject(stairs.label);
    }
    stairs.label = makeLabel(text, hexToCss(cfg.color), near ? 2.3 : 1.5, "return");
    stairs.label.position.set(stairs.x, cfg.labelY, room.halfH + stairs.look.run + cfg.labelGap);
    roomGroup.add(stairs.label);
    stairs.labelKey = text;
  }
  return near;
}

// 화로마다의 색: 문마다 양옆에 하나씩 있으므로 문의 방 종류 색을 두 번씩 적습니다(순서는 lighting.js의 brazierSpots: 문 1의 왼쪽, 오른쪽, 문 2의 왼쪽, 오른쪽)
function brazierColors() {
  if (room.doors.length === 0) return null;
  const colors = [];
  for (const door of room.doors) {
    const color = roomInfo(door.kind).color;
    colors.push(color, color);
  }
  return colors;
}

// 문의 방 종류 팻말을 놓습니다. 보통은 문 위에 놓고, 카메라가 "방에 맞춤"일 때는 문 위가 화면 밖으로 잘리므로
// 문 안쪽(문이 뚫린 자리의 앞, 조금 작게)에 놓습니다. x는 문의 가로 위치
function placeLabel(label, x) {
  const cfg = CONFIG.env.door;
  // labelInside가 켜져 있으면 언제나 문 안쪽에 놓습니다(2026-11-22: 문에서 떨어져 있어도 팻말이 화면 위로 잘리지 않게.
  // 화면 가운데의 문 안내 문구를 없앤 뒤로는 팻말이 문 뒤의 방 종류를 알리는 유일한 글입니다)
  if (label.userData.iconOnly) {
    // 아이콘만 있는 팻말: 문이 뚫린 자리의 앞면(벽의 앞면)에 세워 놓습니다. 문의 면에 붙어 있어서 화면에서 문과 같이 기울어 보입니다.
    // 카메라가 위에서 비스듬히 내려다보므로 세운 면은 세로가 눌려 보입니다(지금 각도에서 약 0.47배). 그만큼 세로로 늘려 놓아
    // 화면에서는 정사각형으로 보이게 합니다. 눌리는 비율은 지금 카메라가 보는 방향에서 계산합니다(카메라 각도를 바꿔도 맞습니다)
    const forward = camera.getWorldDirection(new THREE.Vector3());
    const squash = Math.max(0.2, Math.sqrt(1 - forward.y * forward.y));
    label.position.set(x, cfg.labelInsideY, -room.halfH + 0.03);
    label.scale.set(cfg.labelIconSize, cfg.labelIconSize / squash, 1);
  } else if (cfg.labelInside || isRoomFraming()) {
    label.position.set(x, cfg.labelInsideY, -room.halfH + 0.3);
    label.scale.set(cfg.labelInsideWidth, cfg.labelInsideWidth / 4, 1);
  } else {
    label.position.set(x, cfg.frameHeight + 0.9, -room.halfH - 0.1);
    label.scale.set(4, 1, 1);
  }
}

// 도구용: 지금 방의 문 뒤의 방 종류를 정해 준 것으로 바꿉니다(문의 색과 팻말까지). kinds: ["elite", "normal"]처럼 문마다 하나씩.
// 화면을 찍는 도구들이 같은 장면을 만들 때 씁니다(문의 종류는 난수로 뽑혀서 그대로 두면 찍을 때마다 달라집니다). 게임에서는 부르지 않습니다
export function setDoorKinds(kinds) {
  room.doors.forEach(function (door, index) {
    if (!kinds[index]) return;
    door.kind = kinds[index];
    const info = roomInfo(door.kind);
    roomGroup.remove(door.label);
    disposeObject(door.label);
    door.label = makeLabel("", hexToCss(info.color), 1, door.kind);
    door.label.visible = door.look.open.visible;   // 팻말은 문이 열려 있을 때만 보입니다
    roomGroup.add(door.label);
  });
  repaintRoom();   // 문의 겉모습을 새 종류의 색으로 다시 그리고 팻말의 자리를 잡습니다
}

// 디버그: 방의 겉모습만 다시 그립니다. 방의 크기, 기둥의 자리, 문 뒤의 방 종류, 문이 열렸는지는 그대로 둡니다.
// (buildRoom을 다시 부르면 문 뒤의 방 종류를 새로 뽑아 버려서 게임의 상태가 달라집니다)
export function repaintRoom() {
  if (!lastArt) return;
  setBraziers(braziersLit(), brazierColors());   // 문의 종류가 바뀌었을 수 있으므로 화로의 색도 다시 정합니다
  buildRoomArt(lastArt);
  for (const door of room.doors) {
    const wasOpen = door.look.open.visible;
    for (const part of [door.look.closed, door.look.open]) {
      roomGroup.remove(part);
      disposeObject(part);
    }
    door.look = makeDoorLook(door.x, -room.halfH, roomInfo(door.kind).color);
    door.look.closed.visible = !wasOpen;
    door.look.open.visible = wasOpen;
    placeLabel(door.label, door.x);   // 카메라 설정이 바뀌었을 수 있으므로 팻말의 자리도 다시 잡습니다
  }
  // 귀환 계단도 지금 바이옴의 색으로 다시 만듭니다(팻말은 다음 프레임에 updateReturnStairs가 다시 그립니다)
  if (room.stairs) {
    const old = room.stairs;
    for (const part of [old.look.base, old.look.closed, old.look.open, old.label]) {
      if (!part) continue;
      roomGroup.remove(part);
      disposeObject(part);
    }
    buildStairs(old.open);
  }
}

// 디버그: 바이옴을 CONFIG.env.biomes에 적힌 다음 것으로 바꾸고 지금 방을 그 색으로 다시 그립니다. 바뀐 바이옴의 이름을 돌려줍니다.
// main.js가 B 키에 걸어 둡니다(바이옴끼리 견줘 보는 용도. 층에 따라 바이옴이 바뀌는 기능은 아직 없습니다)
export function cycleBiome() {
  // 탑에서 나오는 차례(CONFIG.env.biomeOrder)대로 넘기고, 그 목록에 없는 바이옴은 뒤에 붙입니다
  const names = CONFIG.env.biomeOrder.concat(Object.keys(CONFIG.env.biomes).filter(function (n) {
    return CONFIG.env.biomeOrder.indexOf(n) === -1 && CONFIG.env.biomes[n].tower !== false;   // 로비의 팔레트는 탑에서 쓰지 않습니다
  }));
  CONFIG.env.biome = names[(names.indexOf(CONFIG.env.biome) + 1) % names.length];
  repaintRoom();
  return CONFIG.env.biome;
}

// 문을 엽니다(방 아래쪽의 귀환 계단도 같이 열립니다). 문짝이 사라지고 어두운 통로가 보이며, 문틀 안쪽 테두리와 문 앞 바닥, 양옆의 화로가 방 종류의 색으로 켜집니다.
// 켜질 때는 점등 문법대로 깜빡이며 켜집니다(디렉터, 2026-11-23. ui/ignite.js. "열렸다"의 신호). 문이 둘이어도 동시에 켜집니다(ui.ignite.doorStagger = 0).
// 화로는 바닥 타일과 벽 밑동, 외곽 띠를 비추는 광원이기도 해서 방의 겉모습을 통째로 다시 그려야 하는데, 그 무거운 계산은
// 깜빡임이 끝나 빛이 안정된 때(약 0.3초)에 한 번만 합니다. 깜빡이는 동안에는 문 테두리, 문 앞 빛, 화로의 불꽃과 빛 번짐처럼 가벼운 것만 바꿉니다.
// (처음에는 점등이 다 끝난 1.3초 뒤에 다시 그렸는데 바닥이 뒤늦게 툭 밝아져서 당겼습니다)
// instant: 연출 없이 바로 다 켜진 상태로(화면을 찍는 도구용)
export function openDoors(instant) {
  for (const door of room.doors) {
    door.look.closed.visible = false;
    door.look.open.visible = true;
    door.label.visible = true;   // 문 뒤의 방 종류를 알리는 아이콘은 문이 열릴 때 나타납니다
  }
  // 귀환 계단도 같이 열립니다(덮개가 사라지고 계단 아래의 빛이 켜집니다. 팻말은 updateReturnStairs가 그립니다)
  const stairs = room.stairs;
  if (stairs) {
    stairs.open = true;
    stairs.look.closed.visible = false;
    stairs.look.open.visible = true;
  }
  const relight = function () {
    if (lastArt) buildRoomArt(lastArt);
    else refreshFloorLight();
  };
  if (instant || room.doors.length === 0) {
    setBraziers(true, brazierColors());
    relight();
    return;
  }
  const stagger = CONFIG.ui.ignite.doorStagger;
  const delays = [];
  room.doors.forEach(function (door, index) {
    const delay = index * stagger;
    delays.push(delay, delay);   // 문마다 양옆의 화로 둘
    // 마지막 문의 빛이 안정되면 방의 겉모습을 다시 그립니다(화로의 빛이 바닥 타일에 닿습니다)
    startIgnite(door.look.glows.map(function (mesh) { return scaleColor(mesh.material); }), { delay: delay, onStable: index === room.doors.length - 1 ? relight : null });
  });
  igniteBraziers(brazierColors(), delays);
  // 귀환 계단의 빛도 문과 같은 박자로 깜빡이며 켜집니다(열림의 문법)
  if (stairs) startIgnite(stairs.look.glows.map(function (mesh) { return scaleColor(mesh.material); }), {});
  // (효과음 자리) 점등 시작: 문이 열렸을 때
}
