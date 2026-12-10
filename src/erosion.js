import * as THREE from "three";
import { CONFIG } from "./config.js";
import { scene } from "./scene.js";
import { markGlow } from "./postfx.js";
import { game, room } from "./state.js";
import { player } from "./player.js";
import { loseTime } from "./timer.js";
import { getStat } from "./perk.js";
import { igniteValue, igniteStableAt } from "./ui/ignite.js";
import { addErosionLoss } from "./runlog.js";
import { playSound } from "./sound.js";

// ─────────────────────────────────────────────
// 바닥 칸 침식(디렉터, 2026-11-27. C-1단계): 방의 바닥 타일 한 칸(CONFIG.env.tileSize = 2칸)이 보라로 침식되고,
// 그 칸에 몸이 닿아 있는 동안 초당 시간이 줄어듭니다(CONFIG.erosion.lossPerSecond). 피격이 아니라 지형이라서 구르기 무적 중에도 줄어듭니다.
// 침식술사(enemy.js의 erode 공격), 엘리트의 침식 흔적(enemy.js), 용 보스(C-2단계)가 같은 이 파일을 씁니다. 몹은 침식된 칸의 영향을 받지 않습니다.
//
// 칸의 상태
//   예고(warn)    warnTime초 동안 칸의 테두리가 보라로 깜빡이고, 안쪽 면이 공격 예고처럼 점점 진해집니다
//   침식(eroded)  칸을 보라 막으로 덮습니다(바닥을 어둡게 누르는 반투명 막 + 보라 기운 + 빛나는 보라 테두리). 바닥의 바이옴 색이 비칩니다
//   꺼짐(off)     정상으로 돌아가는 연출: 남는 시간이 다 되면 흐려지고(fade), 만든 쪽이 죽으면 점등 문법을 거꾸로 돌려 깜빡이며 꺼집니다(flicker)
// 칸마다 "누가 만들었는지(owner)"와 남는 시간(life. Infinity면 영원)을 가집니다. 만든 쪽을 releaseOwner로 넘기면 그 칸들이 전부 꺼집니다.
//
// 칸의 자리: 바닥 타일과 같은 격자입니다. 방의 걸을 수 있는 범위(room.halfW, halfH)의 왼쪽 위 귀퉁이에서 tileSize마다 한 칸(roomart.js의 placeFloor와 같은 계산).
// 이 파일은 바닥 타일을 건드리지 않고, 칸 위에 덧판을 얹어 그립니다(바닥 재질과 타일별 조명은 그대로)
//
// **그리기(2026-11-29. H 전에 묶음. 디렉터 승인)**: 칸마다 물체를 만들지 않습니다. 모든 칸을 층 셋(막, 보라 기운, 테두리)의 도형 세 개에 모아 그립니다.
//   그전에는 칸 하나가 물체 여섯(막, 기운, 테두리 넷)이라 용 2페이즈(172칸)에서 그리기 호출이 약 660번이었습니다(G-1단계에서 잰 값).
//   지금은 칸이 몇 개든 그리기 호출이 층마다 하나입니다. 칸마다 다른 불투명도는 꼭짓점 색의 알파로 넘깁니다(겉모습은 그전과 같습니다).
//   칸이 생기거나 사라지거나 밝기가 바뀌면 도형의 자료를 통째로 다시 채웁니다(flush. 칸이 가장 많을 때 432칸 × 꼭짓점 24개라 가볍습니다)
//
// 시계(clock.js)에 "지금 침식된 칸 위에 있다"를 game.onErosion으로 알립니다. 시계는 그동안 고리가 보라로 맥동합니다
// ─────────────────────────────────────────────

const cfg = CONFIG.erosion;
const look = cfg.look;

const cells = new Map();   // 지금 상태가 있는 칸들. 열쇠 "ix,iz" → { ix, iz, x, z, state, owner, life, age, offMode, fillA, tintA, lineA(층마다의 지금 불투명도) }

// ── 그리기: 층 셋(막, 보라 기운, 테두리)을 도형 하나씩에 모읍니다 ──
// 층마다 네모(quad)들을 담는 도형 하나와 물체 하나. 네모 하나 = 꼭짓점 4개(자리 3 + 색 4: 알파가 그 칸의 불투명도).
// 그리는 차례(renderOrder)와 높이는 그전의 칸마다의 물체와 같습니다: 막 -0.6 → 기운 -0.5 → 테두리 -0.4.
// 캐릭터 둘레의 빛(playerglow.js, -1.5)보다 나중에 그려서 캐릭터가 칸 위에 서도 막이 밝아지지 않습니다(가장 위험한 자리가 가장 잘 보여야 합니다)
function makeLayer(order, quadsPerCell, glow) {
  const geometry = new THREE.BufferGeometry();
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = order;
  mesh.frustumCulled = false;   // 도형의 자료가 매번 바뀌므로 화면 밖 판정(경계 구)을 쓰지 않습니다
  if (glow) markGlow(mesh);
  scene.add(mesh);
  return { mesh: mesh, geometry: geometry, quadsPerCell: quadsPerCell, capacity: 0, position: null, color: null, count: 0 };
}
const layers = {
  fill: makeLayer(-0.6, 1, false),            // 막: 바닥을 어둡게 누르는 반투명한 면
  tint: makeLayer(-0.5, 1, false),            // 보라 기운: 막 위에 얹는 보라. 예고 동안에는 이것만 진해집니다(공격 예고와 같은 문법)
  line: makeLayer(-0.4, 4, look.lineGlow),    // 테두리 네 줄(보라. look.lineGlow면 빛 번짐이 걸립니다)
};
let dirty = false;   // 칸이 생기거나 사라지거나 밝기가 바뀌어 도형을 다시 채워야 하는지

// 층의 도형이 네모 quads개를 담을 수 있게 자리를 늘립니다(모자랄 때만 두 배씩)
function reserve(layer, quads) {
  if (quads <= layer.capacity) return;
  const capacity = Math.max(quads, layer.capacity * 2, 64);
  layer.position = new THREE.BufferAttribute(new Float32Array(capacity * 12), 3);
  layer.color = new THREE.BufferAttribute(new Float32Array(capacity * 16), 4);
  layer.position.setUsage(THREE.DynamicDrawUsage);
  layer.color.setUsage(THREE.DynamicDrawUsage);
  const index = new Uint32Array(capacity * 6);
  for (let q = 0; q < capacity; q++) index.set([q * 4, q * 4 + 2, q * 4 + 1, q * 4 + 1, q * 4 + 2, q * 4 + 3], q * 6);
  layer.geometry.dispose();   // 그전 크기의 자료를 그래픽 카드에서 내립니다
  layer.geometry.setAttribute("position", layer.position);
  layer.geometry.setAttribute("color", layer.color);
  layer.geometry.setIndex(new THREE.BufferAttribute(index, 1));
  layer.capacity = capacity;
}

// 층에 바닥에 누운 네모 하나를 더합니다: 가운데 (cx, cz), 높이 y, 가로 w(x), 세로 d(z), 색 c(작업 색 공간의 Color), 불투명도 a
function pushQuad(layer, cx, y, cz, w, d, c, a) {
  const p = layer.position.array, k = layer.color.array;
  const at = layer.count * 12, ct = layer.count * 16;
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
  p[at] = x0; p[at + 1] = y; p[at + 2] = z0;
  p[at + 3] = x1; p[at + 4] = y; p[at + 5] = z0;
  p[at + 6] = x0; p[at + 7] = y; p[at + 8] = z1;
  p[at + 9] = x1; p[at + 10] = y; p[at + 11] = z1;
  for (let i = 0; i < 4; i++) { k[ct + i * 4] = c.r; k[ct + i * 4 + 1] = c.g; k[ct + i * 4 + 2] = c.b; k[ct + i * 4 + 3] = a; }
  layer.count += 1;
}

const filmColor = new THREE.Color();
const dangerColor = new THREE.Color();

// 지금의 칸들로 세 층의 도형을 다시 채웁니다(바뀐 것이 있을 때만)
function flush() {
  if (!dirty) return;
  dirty = false;
  const size = CONFIG.env.tileSize;
  const inner = size - look.inset * 2;        // 칸 안쪽 면의 한 변
  const half = inner / 2 - look.line / 2;     // 가운데에서 테두리의 가운데까지
  filmColor.set(look.film);
  dangerColor.set(CONFIG.colors.danger);
  for (const key in layers) {
    reserve(layers[key], cells.size * layers[key].quadsPerCell);
    layers[key].count = 0;
  }
  for (const cell of cells.values()) {
    if (cell.fillA > 0) pushQuad(layers.fill, cell.x, look.y, cell.z, inner, inner, filmColor, cell.fillA);
    if (cell.tintA > 0) pushQuad(layers.tint, cell.x, look.y + 0.004, cell.z, inner, inner, dangerColor, cell.tintA);
    if (cell.lineA > 0) {
      // 위·아래 테두리는 칸의 폭 그대로, 왼쪽·오른쪽은 귀퉁이가 겹치지 않게 짧게
      for (const s of [-1, 1]) {
        pushQuad(layers.line, cell.x, look.y + 0.008, cell.z + s * half, inner, look.line, dangerColor, cell.lineA);
        pushQuad(layers.line, cell.x + s * half, look.y + 0.008, cell.z, look.line, inner - look.line * 2, dangerColor, cell.lineA);
      }
    }
  }
  for (const key in layers) {
    const layer = layers[key];
    layer.geometry.setDrawRange(0, layer.count * 6);
    layer.mesh.visible = layer.count > 0;
    if (layer.capacity > 0) {
      layer.position.needsUpdate = true;
      layer.color.needsUpdate = true;
    }
  }
}

// ── 격자 ──

// 방의 칸 수(가로 nx, 세로 nz)
function gridSize() {
  const t = CONFIG.env.tileSize;
  return { nx: Math.round((room.halfW * 2) / t), nz: Math.round((room.halfH * 2) / t), t: t };
}

// 칸 (ix, iz)의 가운데 자리
function cellCenter(ix, iz) {
  const t = CONFIG.env.tileSize;
  return { x: -room.halfW + (ix + 0.5) * t, z: -room.halfH + (iz + 0.5) * t };
}

// 침식시킬 수 없는 칸인지: 기둥에 걸친 칸, 문 앞의 칸(뒤쪽 벽에서 doorRows줄 안이고 문의 가로 자리에서 doorHalf칸 안)
function blocked(ix, iz) {
  const t = CONFIG.env.tileSize;
  const c = cellCenter(ix, iz);
  const half = t / 2;
  for (const p of room.pillars) {
    // 사각형(칸)과 원(기둥)이 겹치는지: 원의 가운데에서 사각형까지의 가장 가까운 거리
    const dx = Math.max(Math.abs(p.x - c.x) - half, 0);
    const dz = Math.max(Math.abs(p.z - c.z) - half, 0);
    if (dx * dx + dz * dz < p.r * p.r) return true;
  }
  if (iz < cfg.exclude.doorRows) {
    for (const door of room.doors) if (Math.abs(c.x - door.x) < cfg.exclude.doorHalf) return true;
  }
  return false;
}

// (x, z) 자리의 칸. 방 밖이거나 침식시킬 수 없는 칸이면 null
export function cellAt(x, z) {
  const g = gridSize();
  const ix = Math.floor((x + room.halfW) / g.t);
  const iz = Math.floor((z + room.halfH) / g.t);
  if (ix < 0 || iz < 0 || ix >= g.nx || iz >= g.nz || blocked(ix, iz)) return null;
  return { ix: ix, iz: iz };
}

// 칸 고르기: (cx, cz)에서 radius칸 안에 가운데가 있는 칸들 가운데, 침식시킬 수 있고 지금 아무 상태도 없는 칸을 무작위로 count개까지
export function pickCells(cx, cz, radius, count) {
  const g = gridSize();
  const pool = [];
  for (let iz = 0; iz < g.nz; iz++) {
    for (let ix = 0; ix < g.nx; ix++) {
      const c = cellCenter(ix, iz);
      if (Math.hypot(c.x - cx, c.z - cz) > radius) continue;
      if (cells.has(ix + "," + iz) || blocked(ix, iz)) continue;
      pool.push({ ix: ix, iz: iz });
    }
  }
  const picked = [];
  while (picked.length < count && pool.length > 0) picked.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  return picked;
}

// 가중치로 칸 고르기(용 보스의 2페이즈. 2026-11-27. C-2단계): 방 전체에서, 침식시킬 수 있고 지금 아무 상태도 없는 칸 가운데 count개까지.
// weight(칸 { ix, iz, x, z })가 돌려주는 값에 비례해 뽑고(되돌려 넣지 않음), 0이면 그 칸은 고르지 않습니다
export function pickCellsWeighted(count, weight) {
  const g = gridSize();
  const pool = [];
  let total = 0;
  for (let iz = 0; iz < g.nz; iz++) {
    for (let ix = 0; ix < g.nx; ix++) {
      if (cells.has(ix + "," + iz) || blocked(ix, iz)) continue;
      const c = cellCenter(ix, iz);
      const w = weight({ ix: ix, iz: iz, x: c.x, z: c.z });
      if (w > 0) {
        pool.push({ ix: ix, iz: iz, w: w });
        total += w;
      }
    }
  }
  const picked = [];
  while (picked.length < count && pool.length > 0) {
    let point = Math.random() * total;
    let index = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      point -= pool[i].w;
      if (point < 0) { index = i; break; }
    }
    const cell = pool.splice(index, 1)[0];
    total -= cell.w;
    picked.push({ ix: cell.ix, iz: cell.iz });
  }
  return picked;
}

// 방의 바닥 칸 수(침식시킬 수 없는 칸도 셉니다. "바닥의 몇 %"의 기준)
export function cellTotal() {
  const g = gridSize();
  return g.nx * g.nz;
}

// owner가 만든 칸 가운데 예고 중이거나 침식된 칸의 수(꺼지는 중인 칸은 빼고)
export function activeCount(owner) {
  let count = 0;
  for (const cell of cells.values()) if (cell.owner === owner && cell.state !== "off") count += 1;
  return count;
}

// ── 칸 만들기와 치우기 ──

function makeCell(ix, iz, owner, life, state) {
  const c = cellCenter(ix, iz);
  const cell = { ix: ix, iz: iz, x: c.x, z: c.z, state: state, owner: owner, life: life, age: 0, offMode: "", fillA: 0, tintA: 0, lineA: 0 };
  cells.set(ix + "," + iz, cell);
  paint(cell);   // 만드는 순간 칠합니다(게임이 멈춰 있어도 바로 보이게. 부른 쪽이 flush로 도형에 옮깁니다. 다음 칠하기는 updateErosion)
  return cell;
}

function dropCell(cell) {
  cells.delete(cell.ix + "," + cell.iz);
  dirty = true;
}

// 예고를 시작합니다: 칸들이 warnTime초 동안 깜빡인 뒤 침식됩니다. life는 침식된 뒤 남는 시간(초. 없으면 영원)
export function warnCells(list, owner, life) {
  for (const c of list) {
    if (cells.has(c.ix + "," + c.iz)) continue;
    makeCell(c.ix, c.iz, owner, life === undefined ? Infinity : life, "warn");
  }
  flush();
}

// 예고 없이 바로 침식합니다(엘리트의 침식 흔적). 이미 같은 쪽이 만든 침식된 칸이면 남는 시간만 새로 채우고, 다른 쪽이 만든 칸이면 건드리지 않습니다
export function erodeCells(list, owner, life) {
  for (const c of list) {
    const old = cells.get(c.ix + "," + c.iz);
    if (old) {
      if (old.owner === owner && old.state === "eroded") {
        old.age = 0;
        old.life = life === undefined ? Infinity : life;
      }
      continue;
    }
    makeCell(c.ix, c.iz, owner, life === undefined ? Infinity : life, "eroded");
  }
  flush();
}

// 만든 쪽(owner)의 칸을 전부 정상으로 돌립니다: 점등 문법을 거꾸로 돌려 짧게 깜빡이며 꺼집니다(침식술사나 엘리트를 잡았을 때. enemy.js의 removeEnemy)
export function releaseOwner(owner) {
  for (const cell of cells.values()) {
    if (cell.owner !== owner || cell.state === "off") continue;
    if (cell.state === "warn") {
      dropCell(cell);   // 아직 예고 중이던 칸은 바로 지웁니다(침식되기 전이라 꺼지는 연출이 필요 없습니다)
      continue;
    }
    cell.state = "off";
    cell.offMode = "flicker";
    cell.age = 0;
  }
  flush();
}

// 전부 바로 지웁니다(방을 나갈 때, 새 판. enemy.js의 clearEnemies가 부릅니다)
export function clearErosion() {
  for (const cell of Array.from(cells.values())) dropCell(cell);
  flush();
  game.onErosion = false;
}

// 바닥 전체 가운데 침식된 칸(예고 중인 칸은 빼고)의 비율(0 ~ 1)
export function erodedRatio() {
  const g = gridSize();
  let count = 0;
  for (const cell of cells.values()) if (cell.state === "eroded") count += 1;
  return g.nx * g.nz > 0 ? count / (g.nx * g.nz) : 0;
}

// 도구용: 지금 칸들의 상태 [{ ix, iz, x, z, state, owner }, …]
export function erosionCells() {
  return Array.from(cells.values()).map(function (c) {
    return { ix: c.ix, iz: c.iz, x: c.x, z: c.z, state: c.state, owner: c.owner && c.owner.kind ? c.owner.kind : c.owner };
  });
}

// (x, z)에 있는 반지름 r의 원이 침식된 칸에 닿아 있는지
function touchingEroded(x, z, r) {
  const half = CONFIG.env.tileSize / 2;
  for (const cell of cells.values()) {
    if (cell.state !== "eroded") continue;
    const dx = Math.max(Math.abs(x - cell.x) - half, 0);
    const dz = Math.max(Math.abs(z - cell.z) - half, 0);
    if (dx * dx + dz * dz < r * r) return true;
  }
  return false;
}

// ── 매 프레임 ──

// dt: 게임 시간. 칸의 상태를 넘기고, 겉모습을 맞추고, 플레이어가 침식된 칸 위에 있으면 시간을 줄입니다
export function updateErosion(dt) {
  const warnTime = cfg.warnTime;
  let erodedNow = false;
  for (const cell of Array.from(cells.values())) {
    cell.age += dt;
    if (cell.state === "warn" && cell.age >= warnTime) {
      cell.state = "eroded";
      cell.age = 0;
      erodedNow = true;   // 소리는 프레임에 한 번만(용의 침식은 열 칸이 한꺼번에 바뀝니다)
    } else if (cell.state === "eroded" && cell.age >= cell.life) {
      cell.state = "off";
      cell.offMode = "fade";
      cell.age = 0;
    } else if (cell.state === "off" && cell.age >= (cell.offMode === "flicker" ? look.offTime : look.fadeTime)) {
      dropCell(cell);
      continue;
    }
    paint(cell);
  }
  if (erodedNow) playSound("erosion_tile");
  flush();   // 바뀐 밝기와 칸을 도형에 옮깁니다

  // 플레이어: 발(footRadius)이 침식된 칸에 들어가 있으면 초당 lossPerSecond초. 탑과 보스전에서만 줄어듭니다(loseTime이 단계를 봅니다).
  // 방을 끝내고 구슬을 받는 동안(game.settling)에는 시계가 멈춰 있으므로 줄이지 않습니다
  const on = touchingEroded(player.position.x, player.position.z, cfg.footRadius);
  game.onErosion = on && (game.phase === "farming" || game.phase === "boss");
  if (game.onErosion && !game.settling && dt > 0) {
    // 유물 "침식 내성"(erosionCut. %)이 있으면 그만큼 덜 잃습니다(탑과 보스전 모두)
    const lost = cfg.lossPerSecond * dt * Math.max(0, 1 - getStat("erosionCut") / 100);
    addErosionLoss(lost);   // 확인용 판 기록(runlog.js. 탑 안에서만 셉니다)
    if (game.phase === "boss") game.bossErosionLoss += lost;   // 보스전에서 침식 칸에 잃은 시간(결과 화면과 기록. 2026-11-27. C-2단계)
    loseTime(lost);
  }
}

// 칸의 겉모습(층마다의 불투명도)을 지금 상태에 맞춥니다. 값이 바뀌었으면 도형을 다시 채우게 표시합니다(실제로 옮기는 것은 flush)
function paint(cell) {
  let fillA, tintA, lineA;
  if (cell.state === "warn") {
    // 예고: 테두리가 깜빡이고(초당 warnBlink번), 안쪽 면의 보라가 점점 진해집니다. 막(어둡게 누르는 면)은 아직 없습니다
    const progress = Math.min(1, cell.age / cfg.warnTime);
    const blinkOn = Math.floor(cell.age * look.warnBlink * 2) % 2 === 0;
    lineA = blinkOn ? look.lineOpacity : 0.15;
    tintA = look.warnFill[0] + (look.warnFill[1] - look.warnFill[0]) * progress;
    fillA = 0;
  } else {
    // 침식된 칸의 밝기(1 = 다 켜짐)
    let v = 1;
    if (cell.state === "off") {
      if (cell.offMode === "flicker") {
        // 점등 곡선을 거꾸로: 켜지는 깜빡임(igniteStableAt초)을 끝에서 처음으로 offTime초 동안 되감습니다
        const u = Math.min(1, cell.age / look.offTime);
        v = igniteValue(igniteStableAt() * (1 - u));
      } else {
        v = Math.max(0, 1 - cell.age / look.fadeTime);
      }
    }
    fillA = look.filmOpacity * v;
    tintA = look.tint * v;
    lineA = look.lineOpacity * v;
  }
  if (fillA !== cell.fillA || tintA !== cell.tintA || lineA !== cell.lineA) {
    cell.fillA = fillA;
    cell.tintA = tintA;
    cell.lineA = lineA;
    dirty = true;
  }
}

// 도구용(화면을 찍는 스크립트): 예고 중인 칸들의 경과 시간을 seconds로 맞추고 겉모습을 다시 칠합니다(게임을 멈춘 채 예고의 한 순간을 찍으려고)
export function debugSetWarnAge(seconds) {
  for (const cell of cells.values()) {
    if (cell.state !== "warn") continue;
    cell.age = seconds;
    paint(cell);
  }
  flush();
}

// 도구용: 침식 칸을 그리는 물체의 수(칸의 수와 관계없이 층마다 하나)와 지금 담긴 네모의 수
export function erosionDrawInfo() {
  return { meshes: Object.keys(layers).length, quads: layers.fill.count + layers.tint.count + layers.line.count, cells: cells.size };
}
