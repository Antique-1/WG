import * as THREE from "three";
import { CONFIG } from "./config.js";
import { scene } from "./scene.js";
import { markGlow } from "./postfx.js";
import { room } from "./state.js";
import { envNew } from "./envlook.js";

// ─────────────────────────────────────────────
// 환경 네온과 보스 방의 여러 색 조합(디렉터, 2026-11-29. G-1단계)
//   환경 네온은 기본으로 켜져 있습니다(디렉터, 2026-11-29. env.neon.on. 개발자 모드에서 끄고 켜 볼 수 있습니다). 보스 방의 후보는 개발자 모드에서만 켭니다(기본 = 지금 모습)
//
// 1) 환경 네온(setEnvNeon): 탑의 구간 전부(env.neon.biomes. 2026-12-04부터 청록과 초록 둘)의 방에 늘 켜진 가는 네온관을 놓습니다. 지금 넣는 곳은 벽 윗선뿐입니다(env.neon.parts).
//      벽 윗선(뒤쪽·좌우 벽의 윗면 안쪽 모서리, 앞쪽 턱의 윗면) / 문틀의 바깥 모서리 / 외곽 띠의 바깥쪽 홈(띠의 가는 선의 자리)
//    규칙: 색은 그 바이옴의 조명색 하나, 가는 선, 깜빡이지 않음. 신호색을 쓰지 않습니다. 밝기는 적의 예고·타격과 보상보다 낮게(env.neon.brightness)
// 2) 보스 방의 후보(setBossLook): 지금 도형 그대로, 탑에서 지나온 바이옴의 색을 네온관과 바닥에 번지는 빛으로 모읍니다(env.bossLooks). 바탕의 자홍 조명은 그대로입니다
//      A 오른 길: 방을 네 구역으로 나눠 구역마다 오른 차례의 색(앞 왼쪽 → 뒤 왼쪽 → 뒤 오른쪽 → 앞 오른쪽)
//      (2026-12-04: 탑의 바이옴이 넷에서 둘로 줄어 세 후보 모두 색이 둘뿐입니다. 구성은 고치지 않았습니다: A는 두 색을 돌려 쓰고, B는 두 줄, C는 왼쪽에 두 기둥만 섭니다)
//      B 지층: 뒤쪽과 좌우 벽의 면에 가로 네 줄(아래가 1구간). 바닥의 띠는 자홍
//      C 뒤쪽 벽의 네 기둥: 뒤쪽 벽에만 세로 네 줄. 나머지 벽 윗선과 띠는 자홍
//
// 방의 겉모습을 만드는 코드(roomart.js)는 건드리지 않습니다: 이 파일이 방의 크기와 문의 자리(state.js의 room), 벽의 치수(CONFIG.env.wall)를 읽어 덧붙이기만 합니다.
// 방이 바뀌었는지는 매 프레임 스스로 알아챕니다(updateNeon. pet.js와 같은 방법). 관 전체가 도형 하나(꼭짓점 색)라 그리기 호출은 하나씩만 늡니다.
// 시험이 끝나 방향이 정해지면 roomart.js로 옮기거나 지웁니다
// ─────────────────────────────────────────────

const group = new THREE.Group();
scene.add(group);
let envOn = CONFIG.env.neon.on;
let builtFor = "";   // 지금 놓인 것이 어떤 방·어떤 설정으로 만든 것인지(달라지면 다시 만듭니다)

// 조명색 hex의 채도를 amount만큼 올리고(lighting.js의 vividLight와 같은 계산: 가장 밝은 성분은 두고 흰 기운만 뺍니다) 밝기를 bright배로
function tubeColor(hex, amount, bright) {
  const seen = new THREE.Color(hex).getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
  const max = Math.max(seen.r, seen.g, seen.b);
  const min = Math.min(seen.r, seen.g, seen.b);
  let r = seen.r, g = seen.g, b = seen.b;
  if (max > 0 && max !== min && amount > 0) {
    const saturation = (max - min) / max;
    const factor = (saturation + (1 - saturation) * Math.min(1, amount)) / saturation;
    const push = function (c) { return Math.max(0, max - (max - c) * factor); };
    r = push(r); g = push(g); b = push(b);
  }
  return new THREE.Color().setRGB(r * bright, g * bright, b * bright, THREE.SRGBColorSpace);
}

// 상자들을 모아 도형 하나로 만드는 그릇. 관 하나 = 가는 상자 하나
function makeBatch() {
  return { positions: [], colors: [], indices: [] };
}
function addBox(batch, x0, x1, y0, y1, z0, z1, color) {
  const base = batch.positions.length / 3;
  for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) {
    batch.positions.push(x, y, z);
    batch.colors.push(color.r, color.g, color.b);
  }
  // 꼭짓점 번호: x(0,1) × 4 + y(0,1) × 2 + z(0,1). 양면으로 그리므로 감는 방향은 따지지 않습니다
  const faces = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];
  for (const f of faces) batch.indices.push(base + f[0], base + f[1], base + f[2], base + f[0], base + f[2], base + f[3]);
}
// 선 하나: (x0, y0, z0)에서 (x1, y1, z1)까지(축에 나란한 선만), 굵기 w
function addLine(batch, x0, y0, z0, x1, y1, z1, w, color) {
  const h = w / 2;
  addBox(batch, Math.min(x0, x1) - h, Math.max(x0, x1) + h, Math.min(y0, y1) - h, Math.max(y0, y1) + h, Math.min(z0, z1) - h, Math.max(z0, z1) + h, color);
}
// 바닥에 번지는 빛: 벽 쪽 변(a → b)이 밝고 방 안쪽으로 depth만큼 가며 사라지는 네모(색을 더합니다)
function addSpill(batch, ax, az, bx, bz, nx, nz, depth, color) {
  const base = batch.positions.length / 3;
  const y = 0.006;
  batch.positions.push(ax, y, az, bx, y, bz, bx + nx * depth, y, bz + nz * depth, ax + nx * depth, y, az + nz * depth);
  batch.colors.push(color.r, color.g, color.b, color.r, color.g, color.b, 0, 0, 0, 0, 0, 0);
  batch.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}
function batchMesh(batch, material) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(batch.positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(batch.colors, 3));
  geometry.setIndex(batch.indices);
  return new THREE.Mesh(geometry, material);
}

function clear() {
  for (const child of group.children) {
    child.geometry.dispose();
    child.material.dispose();
  }
  group.clear();
}

// 방의 치수(roomart.js의 addWalls와 같은 값을 읽습니다)
function dims() {
  const wall = CONFIG.env.wall;
  const band = CONFIG.env.edgeGlow;
  return {
    halfW: room.halfW, halfH: room.halfH,
    H: wall.height, t: wall.thickness, lean: wall.sideLean, front: wall.frontHeight,
    topW: room.halfW + wall.sideLean,
    // 새 환경 재질(2026-12-02)의 가로판이 벽면보다 방 쪽으로 튀어나온 길이(없으면 0). 벽 윗선은 가로판의 안쪽 모서리를 따라갑니다
    over: envNew() ? wall.cap.overhang : 0,
    bandX: room.halfW - band.offset - band.width * 0.1,   // 띠의 바깥쪽 가는 선의 자리(띠의 가장자리에서 폭의 10% 안쪽)
    bandZ: room.halfH - band.offset - band.width * 0.1,
  };
}

// 벽 윗선: color(x, z)가 그 자리의 색을 돌려줍니다. splits가 있으면 그 자리에서 선을 끊어 색을 바꿉니다(보스 방의 구역)
function wallTopLines(batch, d, w, colorAt, doorGaps, splitX, splitZ) {
  const inset = w / 2 + 0.05;
  const y = d.H + w / 2;
  // 윗면의 안쪽 모서리: 가로판이 없으면 벽면의 꼭대기(뒤쪽 z = -halfH, 좌우 x = ±topW), 있으면 거기서 방 쪽으로 over만큼 나온 가로판의 모서리
  const backZ = -d.halfH + d.over - inset;
  const sideX = d.topW - d.over + inset;
  const endX = d.topW - d.over;   // 뒤쪽 선의 양 끝(좌우 선과 만나는 자리)
  // 뒤쪽 벽: 문틀 자리(doorGaps)는 비웁니다
  const cuts = [-endX];
  for (const gap of doorGaps) cuts.push(gap[0], gap[1]);
  cuts.push(endX);
  for (let i = 0; i < cuts.length; i += 2) {
    const xs = [cuts[i]].concat(splitX.filter(function (x) { return x > cuts[i] && x < cuts[i + 1]; }), [cuts[i + 1]]);
    for (let k = 0; k + 1 < xs.length; k++) addLine(batch, xs[k], y, backZ, xs[k + 1], y, backZ, w, colorAt((xs[k] + xs[k + 1]) / 2, -d.halfH));
  }
  // 좌우 벽과 앞쪽 턱
  const zs = [-d.halfH + d.over].concat(splitZ, [d.halfH]);
  for (const sign of [-1, 1]) {
    for (let k = 0; k + 1 < zs.length; k++) addLine(batch, sign * sideX, y, zs[k], sign * sideX, y, zs[k + 1], w, colorAt(sign * d.halfW, (zs[k] + zs[k + 1]) / 2));
  }
  const xs = [-d.halfW].concat(splitX, [d.halfW]);
  for (let k = 0; k + 1 < xs.length; k++) addLine(batch, xs[k], d.front + w / 2, d.halfH + inset, xs[k + 1], d.front + w / 2, d.halfH + inset, w, colorAt((xs[k] + xs[k + 1]) / 2, d.halfH));
}

// 외곽 띠의 바깥쪽 홈을 따라 한 바퀴
function bandLines(batch, d, w, colorAt, splitX, splitZ) {
  const y = 0.02;
  const xs = [-d.bandX].concat(splitX, [d.bandX]);
  const zs = [-d.bandZ].concat(splitZ, [d.bandZ]);
  for (const sign of [-1, 1]) {
    for (let k = 0; k + 1 < xs.length; k++) addLine(batch, xs[k], y, sign * d.bandZ, xs[k + 1], y, sign * d.bandZ, w, colorAt((xs[k] + xs[k + 1]) / 2, sign * d.bandZ));
    for (let k = 0; k + 1 < zs.length; k++) addLine(batch, sign * d.bandX, y, zs[k], sign * d.bandX, y, zs[k + 1], w, colorAt(sign * d.bandX, (zs[k] + zs[k + 1]) / 2));
  }
}

// 탑의 방: 벽 윗선, 문틀, 띠의 홈. 색은 그 바이옴의 조명색 하나
function buildEnv() {
  const cfg = CONFIG.env.neon;
  const d = dims();
  const door = CONFIG.env.door;
  const color = tubeColor(CONFIG.env.biomes[CONFIG.env.biome].lightColor, cfg.saturation, cfg.brightness);
  const one = function () { return color; };
  const w = cfg.width;
  const batch = makeBatch();
  const gapHalf = door.width / 2 + door.frameWidth;
  const gaps = room.doors.map(function (dr) { return [dr.x - gapHalf, dr.x + gapHalf]; }).sort(function (a, b) { return a[0] - b[0]; });
  if (cfg.parts.wallTop) wallTopLines(batch, d, w, one, gaps, [], []);
  if (cfg.parts.band) bandLines(batch, d, w, one, [], []);
  if (cfg.parts.doorFrame) {
    // 문틀의 앞면에서 바깥 모서리를 따라 ㄷ자: 양쪽 세로 줄(벽 위로 솟은 부분만)과 꼭대기의 가로 줄
    const z = -d.halfH + w / 2 + 0.01;
    const inset = w / 2 + 0.05;
    for (const gap of gaps) {
      addLine(batch, gap[0] + inset, d.H, z, gap[0] + inset, door.frameHeight - inset, z, w, color);
      addLine(batch, gap[1] - inset, d.H, z, gap[1] - inset, door.frameHeight - inset, z, w, color);
      addLine(batch, gap[0] + inset, door.frameHeight - inset, z, gap[1] - inset, door.frameHeight - inset, z, w, color);
    }
  }
  const mesh = batchMesh(batch, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  if (cfg.bloom) markGlow(mesh);
  group.add(mesh);
}

// 보스 방의 후보
function buildBoss(look) {
  const cfg = CONFIG.env.bossLooks;
  const neon = CONFIG.env.neon;
  const d = dims();
  const w = neon.width;
  const biomes = CONFIG.env.biomes;
  const climb = CONFIG.env.biomeOrder.map(function (name) { return tubeColor(biomes[name].lightColor, neon.saturation, cfg.brightness); });
  const own = tubeColor(biomes[CONFIG.env.bossBiome].lightColor, neon.saturation, cfg.brightness * 1.3);   // 자홍은 같은 배수에서 어두워서 조금 올립니다
  const spillOf = function (c) { return c.clone().multiplyScalar(cfg.spill / cfg.brightness); };
  const tubes = makeBatch();
  const spills = makeBatch();
  const ownAt = function () { return own; };

  if (look.kind === "path") {
    // 네 구역: 앞 왼쪽(입구에서 볼 때 가까운 왼쪽) → 뒤 왼쪽 → 뒤 오른쪽 → 앞 오른쪽. 시계 방향으로 한 바퀴가 오른 길입니다
    const zone = function (x, z) { return x < 0 ? (z > 0 ? 0 : 1) : (z < 0 ? 2 : 3); };
    // (2026-12-04: 탑의 바이옴이 넷에서 둘로 줄어 색이 둘뿐입니다. 구역은 넷 그대로라 색을 돌려 씁니다(청록, 초록, 청록, 초록).
    //  돌려 쓰지 않으면 없는 색을 읽어 매 프레임 오류가 나고 화면이 멈춥니다. 이 후보의 구성 자체는 고치지 않았습니다: 디렉터가 따로 정합니다)
    const colorAt = function (x, z) { return climb[zone(x, z) % climb.length]; };
    wallTopLines(tubes, d, w, colorAt, [], [0], [0]);
    bandLines(tubes, d, w, colorAt, [0], [0]);
    if (cfg.spill > 0) {
      const dep = cfg.spillDepth;
      for (const sx of [-1, 1]) {
        const x0 = sx < 0 ? -d.halfW : 0;
        const x1 = sx < 0 ? 0 : d.halfW;
        addSpill(spills, x0, -d.halfH, x1, -d.halfH, 0, 1, dep, spillOf(colorAt(sx, -1)));     // 뒤쪽 벽
        addSpill(spills, x0, d.halfH, x1, d.halfH, 0, -1, dep, spillOf(colorAt(sx, 1)));       // 앞쪽 턱
        for (const sz of [-1, 1]) {
          const z0 = sz < 0 ? -d.halfH : 0;
          const z1 = sz < 0 ? 0 : d.halfH;
          addSpill(spills, sx * d.halfW, z0, sx * d.halfW, z1, -sx, 0, dep, spillOf(colorAt(sx, sz)));   // 좌우 벽
        }
      }
    }
  } else if (look.kind === "strata") {
    // 벽의 면에 가로 네 줄. 좌우 벽은 위로 갈수록 바깥으로 기울어 있어 높이에 맞춰 자리를 옮깁니다
    climb.forEach(function (color, i) {
      const y = d.H * (0.2 + 0.2 * i);
      const lean = d.lean * y / d.H;
      addLine(tubes, -d.halfW - lean, y, -d.halfH + w / 2 + 0.01, d.halfW + lean, y, -d.halfH + w / 2 + 0.01, w, color);
      for (const sign of [-1, 1]) addLine(tubes, sign * (d.halfW + lean - w / 2 - 0.01), y, -d.halfH, sign * (d.halfW + lean - w / 2 - 0.01), y, d.halfH, w, color);
    });
    bandLines(tubes, d, w, ownAt, [], []);
  } else {
    // 뒤쪽 벽의 네 기둥: 벽의 면을 타고 올라가 윗면을 가로지르는 굵은 세로 줄 넷. 나머지는 자홍
    const bar = w * 2.2;
    climb.forEach(function (color, i) {
      const x = d.halfW * (-0.6 + 0.4 * i);
      addLine(tubes, x, 0.05, -d.halfH + bar / 2 + 0.01, x, d.H, -d.halfH + bar / 2 + 0.01, bar, color);
      addLine(tubes, x, d.H + bar / 2, -d.halfH, x, d.H + bar / 2, -d.halfH - d.t, bar, color);
      if (cfg.spill > 0) addSpill(spills, x - 1.6, -d.halfH, x + 1.6, -d.halfH, 0, 1, cfg.spillDepth, spillOf(color));
    });
    wallTopLines(tubes, d, w, ownAt, [], [], []);
    bandLines(tubes, d, w, ownAt, [], []);
  }

  const mesh = batchMesh(tubes, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  if (neon.bloom) markGlow(mesh);
  group.add(mesh);
  if (spills.positions.length > 0) {
    const glow = batchMesh(spills, new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    glow.renderOrder = -2;   // 공격 예고와 침식 칸보다 먼저 그려서 그 밑에 깔리게(문 앞 바닥의 빛과 같은 차례)
    group.add(glow);
  }
}

// 지금 방에 놓을 것이 무엇인지: "env"(탑의 네온을 넣는 바이옴), 보스 방의 후보 번호, 아무것도 없으면 ""
function wanted() {
  const biome = CONFIG.env.biome;
  if (biome === CONFIG.env.bossBiome) return CONFIG.env.bossLooks.look > 0 ? "boss" + CONFIG.env.bossLooks.look : "";
  if (envOn && CONFIG.env.neon.biomes.indexOf(biome) !== -1) return "env";
  return "";
}

// 메인 루프가 매 프레임 부릅니다. 방이나 설정이 달라졌을 때만 다시 만듭니다
export function updateNeon() {
  const want = wanted();
  const key = want === "" ? "" : [want, CONFIG.env.biome, room.seed, room.halfW, room.halfH, room.doors.map(function (dr) { return dr.x; }).join("/"), envNew() ? CONFIG.env.wall.cap.overhang : 0].join("|");
  if (key === builtFor) return;
  builtFor = key;
  clear();
  if (want === "env") buildEnv();
  else if (want !== "") buildBoss(CONFIG.env.bossLooks.list[CONFIG.env.bossLooks.look - 1]);
}

// 환경 네온(탑의 방)을 켜고 끕니다
export function setEnvNeon(on) {
  envOn = !!on;
}
export function envNeonOn() {
  return envOn;
}

// 보스 방의 후보를 바꿉니다. index: 0 = 지금 모습, 1부터 env.bossLooks.list의 차례. 적지 않으면 다음 것으로. 고른 번호를 돌려줍니다
export function setBossLook(index) {
  const cfg = CONFIG.env.bossLooks;
  cfg.look = index === undefined ? (cfg.look + 1) % (cfg.list.length + 1) : Math.max(0, Math.min(cfg.list.length, index));
  return cfg.look;
}
export function bossLookName() {
  const cfg = CONFIG.env.bossLooks;
  return cfg.look === 0 ? "지금 모습" : cfg.list[cfg.look - 1].name;
}

// 도구용: 지금 놓인 것(없으면 ""), 관을 이루는 삼각형 수
export function neonInfo() {
  let triangles = 0;
  for (const child of group.children) triangles += child.geometry.index.count / 3;
  return { built: builtFor.split("|")[0], triangles: triangles, meshes: group.children.length };
}
