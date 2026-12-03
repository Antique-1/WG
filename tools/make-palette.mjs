// ─────────────────────────────────────────────
// 팔레트 텍스처를 만듭니다(게임 코드가 아닙니다. 2026-11-29. G-1단계)
//
//   npm run palette   → public/textures/palette.png        (256 × 256. 모든 모델이 같이 쓰는 색 그림 한 장)
//                       docs/style/palette_preview.png      (4배로 키우고 칸 사이에 선을 그은 보기용 그림)
//                       docs/style/palette_layout.md        (칸마다의 자리, Blender의 UV, 색, 뜻)
//
// 색은 전부 src/config.js에서 읽습니다. 새 색을 만들지 않습니다: 설정에 있는 색과, 게임이 이미 쓰는 배수
// (벽의 윗면 = 옆면 × 1.15, 툰의 어두운 면 = 밝은 면 × 0.7)로 만든 색뿐입니다. 설정의 색을 고치면 다시 돌립니다.
//
// 칸은 16 × 16개, 한 칸이 16 × 16픽셀입니다. 한 칸은 한 색입니다. Blender에서는 면의 UV를 칸의 한가운데 한 점으로 모읍니다
// (게임은 이 그림을 "가장 가까운 픽셀" 방식으로 읽으므로 칸 안이면 어디든 같은 색이지만, 한가운데가 가장 안전합니다).
// 줄의 뜻: 0 ~ 5번 줄 = 장소(하늘색, 청록, 초록, 황록, 보스 방, 로비)의 돌 색. 줄마다 칸의 차례가 같아서,
//          같은 모델의 UV를 줄 높이만큼만 옮기면 다른 장소의 색이 됩니다(소품 하나를 장소마다 다시 칠하지 않아도 됩니다).
//          6 ~ 7번 줄 = 캐릭터와 몹의 몸 색(6 = 밝은 면, 7 = 어두운 면) / 8번 줄 = 모델에 쓰는 신호색
// png 파일은 노드의 기본 기능(zlib)만으로 씁니다(그림 도구를 새로 깔지 않으려고)
// ─────────────────────────────────────────────
import { writeFileSync, mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { CONFIG } = await import(pathToFileURL(path.join(ROOT, "src", "config.js")).href);

const GRID = 16;        // 가로·세로의 칸 수
const CELL = 16;        // 한 칸의 픽셀 수
const SIZE = GRID * CELL;

// 화면에 보이는 색(sRGB) 기준으로 factor배(roomart.js의 shade와 같은 계산)
function shade(hex, factor) {
  const ch = function (v) { return Math.max(0, Math.min(255, Math.round(v * factor))); };
  return (ch((hex >> 16) & 255) << 16) | (ch((hex >> 8) & 255) << 8) | ch(hex & 255);
}
const hexText = function (hex) { return "#" + hex.toString(16).padStart(6, "0"); };

const wallCfg = CONFIG.env.wall;
const TOP = wallCfg.topShade;                 // 윗면 = 옆면 × 1.15
const TOON_DARK = 0.7;                        // 툰의 어두운 면(기둥의 2단계 음영과 같은 비율)

// ── 칸의 목록: { col, row, hex, name 무엇인지, from 설정의 어디서 왔는지 } ──
const cells = [];
const put = function (col, row, hex, name, from) { cells.push({ col: col, row: row, hex: hex, name: name, from: from }); };

const PLACES = [
  // 2026-12-04(탑의 구간을 둘로, 로비를 하늘색으로): **줄의 차례와 칸의 색은 바꾸지 않았습니다**(모델의 UV가 칸의 자리를 가리킵니다). 이름표만 고쳤습니다.
  //   줄 0 하늘색 = 지금은 시작 로비의 색(로비 팔레트가 같은 값) / 줄 3 황록 = 쓰지 않는 팔레트(정의만 남음) /
  //   줄 5 = 그전의 로비 색(갈색) = 정비소의 "지금" 색. 정비소의 색은 비교 중이라 팔레트의 설정이 아니라 후보 목록의 첫 줄(env.workshopLooks.list[0])에서 읽습니다:
  //   개발자 모드에서 후보를 바꿔도, 디렉터가 색을 고르기 전에는 이 줄이 달라지지 않습니다(고르면 이 줄을 어떻게 할지 그때 정합니다)
  ["blue", "하늘색(시작 로비. 탑에서는 쓰지 않음)"], ["teal", "청록(1 ~ 10층)"], ["green", "초록(11 ~ 20층)"], ["lime", "황록(쓰지 않음)"],
  ["boss", "보스 방(자홍)"], ["workshop", "정비소(지금 = 갈색. 그전의 로비 색. 비교 중)"],
];
const STONE = [
  ["그늘", function (b) { return b.shadowColor; }, "shadowColor"],
  ["돌 옆면", function (b) { return b.wall; }, "wall"],
  ["돌 윗면", function (b) { return shade(b.wall, TOP); }, "wall × " + TOP],
  ["바닥", function (b) { return b.floor; }, "floor"],
  ["빛 받은 바닥", function (b) { return b.litColor; }, "litColor"],
  ["장식 선 옆면", function (b) { return shade(b.trim, 1 / TOP); }, "trim ÷ " + TOP],
  ["장식 선 윗면", function (b) { return b.trim; }, "trim"],
  ["조명색", function (b) { return b.lightColor; }, "lightColor"],
  ["불꽃 심지", function (b) { return b.flameCore; }, "flameCore"],
];
PLACES.forEach(function (place, row) {
  const fixed = place[0] === "workshop";
  const biome = fixed ? CONFIG.env.workshopLooks.list[0].colors : CONFIG.env.biomes[place[0]];
  STONE.forEach(function (token, col) {
    put(col, row, token[1](biome), place[1] + " · " + token[0], (fixed ? "env.workshopLooks.list[0].colors." : "env.biomes." + place[0] + ".") + token[2]);
  });
});

// 몸 색(디렉터, 2026-11-29. G-1 추가에서 고름): 캐릭터 4종은 회백 하나, 적(몹 4종, 엘리트, 용)은 보랏빛 회색 하나입니다(그전에는 종류마다 다른 색이라 칸이 일곱이었습니다).
// 첫 칸(캐릭터의 몸)의 자리는 그전과 같습니다: 시험 인형의 UV가 그 칸을 가리킵니다
const BODIES = [
  ["캐릭터의 몸(회백)", CONFIG.colors.player, "colors.player"],
  ["적의 몸(몹·엘리트·용)", CONFIG.colors.enemyBody, "colors.enemyBody"],
  ["캐릭터의 작은 부분(무기·띠)", CONFIG.colors.playerDark, "colors.playerDark"],
  ["그림자 펫의 몸", CONFIG.pet.bodyColor, "pet.bodyColor"],
];
BODIES.forEach(function (body, col) {
  put(col, 6, body[1], body[0] + " · 밝은 면", body[2]);
  put(col, 7, shade(body[1], TOON_DARK), body[0] + " · 어두운 면", body[2] + " × " + TOON_DARK);
});
// 적의 침식 균열의 꺼진 색(몸 색 × enemy.look.crack.idle). 켜진 색(보라)은 모델의 칸이 아니라 게임이 예고할 때 켜는 빛입니다
put(BODIES.length, 6, shade(CONFIG.colors.enemyBody, CONFIG.enemy.look.crack.idle), "적의 침식 균열 · 꺼진 색", "colors.enemyBody × " + CONFIG.enemy.look.crack.idle);
put(8, 6, 0xe9edf2, "중립 회백(HUD 글자색. 시험 인형의 검)", "HUD --ink");
put(8, 7, CONFIG.outline.color, "외곽선의 색(거의 검정)", "outline.color");

// 신호색 가운데 모델에 쓰는 것만: 금(보상인 것: 황금 상자, 구슬), 민트(플레이어 편: 펫의 눈). 보라와 흰색은 모델이 아니라 이펙트의 색이라 넣지 않습니다
put(0, 8, CONFIG.colors.reward, "보상의 금 · 밝은 면(보상인 모델에만: 황금 상자, 구슬)", "colors.reward");
put(1, 8, shade(CONFIG.colors.reward, TOON_DARK), "보상의 금 · 어두운 면", "colors.reward × " + TOON_DARK);
put(2, 8, CONFIG.colors.ally, "플레이어 편 민트(펫의 눈과 선에만)", "colors.ally");
put(3, 8, CONFIG.colors.allyCore, "플레이어 편 민트의 심지", "colors.allyCore");

// 무채색 줄(디렉터, 2026-11-29. G-2단계. 임시값): 캐릭터 모델의 작은 부분(눈, 칼날, 쇠붙이, 장비). 검사 모델의 UV가 이 칸들을 가리킵니다(차례와 줄을 바꾸지 않습니다)
const NEUTRAL_ROW = CONFIG.palette.neutralRow;
CONFIG.palette.neutrals.forEach(function (cell, col) {
  put(col, NEUTRAL_ROW, cell.color, "무채색 " + col + " · " + cell.use, "palette.neutrals[" + col + "]");
});

// ── 그림 만들기 ──
const pixels = new Uint8Array(SIZE * SIZE * 4);
for (let i = 0; i < SIZE * SIZE; i++) pixels[i * 4 + 3] = 255;   // 빈 칸은 검정(불투명)
for (const cell of cells) {
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) {
      const at = ((cell.row * CELL + y) * SIZE + cell.col * CELL + x) * 4;
      pixels[at] = (cell.hex >> 16) & 255;
      pixels[at + 1] = (cell.hex >> 8) & 255;
      pixels[at + 2] = cell.hex & 255;
    }
  }
}

// png 쓰기(8비트 RGBA). 줄마다 맨 앞에 필터 번호 0을 붙여 압축하고, 덩어리마다 CRC를 답니다
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c >>> 0;
}
function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "ascii");
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
}
function png(width, height, rgba) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; header[9] = 6;   // 8비트, RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) Buffer.from(rgba.buffer, y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

mkdirSync(path.join(ROOT, "public", "textures"), { recursive: true });
writeFileSync(path.join(ROOT, "public", "textures", "palette.png"), png(SIZE, SIZE, pixels));

// 보기용: 4배로 키우고 칸의 경계에 어두운 선
const ZOOM = 4;
const big = new Uint8Array(SIZE * ZOOM * SIZE * ZOOM * 4);
for (let y = 0; y < SIZE * ZOOM; y++) {
  for (let x = 0; x < SIZE * ZOOM; x++) {
    const from = (Math.floor(y / ZOOM) * SIZE + Math.floor(x / ZOOM)) * 4;
    const to = (y * SIZE * ZOOM + x) * 4;
    const line = x % (CELL * ZOOM) === 0 || y % (CELL * ZOOM) === 0;
    big[to] = line ? 40 : pixels[from];
    big[to + 1] = line ? 44 : pixels[from + 1];
    big[to + 2] = line ? 52 : pixels[from + 2];
    big[to + 3] = 255;
  }
}
writeFileSync(path.join(ROOT, "docs", "style", "palette_preview.png"), png(SIZE * ZOOM, SIZE * ZOOM, big));

// ── 배치표 ──
const lines = [];
const add = function (text) { lines.push(text); };
const uv = function (i) { return ((i + 0.5) / GRID).toFixed(5).replace(/0+$/, "").replace(/\.$/, ""); };
add("# 팔레트 텍스처의 칸 배치표");
add("");
add("**이 파일은 `npm run palette`(`tools/make-palette.mjs`)가 `src/config.js`의 색으로 만든다. 직접 고치지 않는다.** 규칙은 `docs/ART_DIRECTION.md`의 \"G. 아트 기준\".");
add("");
add("- 그림: `public/textures/palette.png`(" + SIZE + " × " + SIZE + "픽셀. 칸 " + GRID + " × " + GRID + "개, 한 칸 " + CELL + " × " + CELL + "픽셀). 보기용으로 키운 것: `docs/style/palette_preview.png`");
add("- **한 칸 = 한 색.** Blender에서 면의 UV를 그 칸의 한가운데 한 점으로 모은다(UV 편집기에서 면을 고르고 크기 0으로 줄인 뒤 아래 표의 UV로 옮긴다)");
add("- 칸의 자리는 왼쪽 위가 (열 0, 줄 0)이다. **Blender의 UV는 왼쪽 아래가 (0, 0)이라 세로가 뒤집힌다**: U = (열 + 0.5) ÷ " + GRID + ", V = 1 - (줄 + 0.5) ÷ " + GRID + ". 아래 표의 UV는 Blender 기준이다");
add("- 0 ~ 5번 줄은 장소마다 같은 차례다. **같은 모델을 다른 장소의 색으로 바꾸려면 UV의 V만 줄 높이(" + (1 / GRID) + ")의 배수만큼 옮긴다**");
add("- 빈 칸(검정)은 쓰지 않는다. 모자라는 색은 새 칸을 멋대로 칠하지 말고 먼저 정한다(설정에 색을 넣고 이 도구를 다시 돌린다)");
add("");
add("## 한눈에 보기");
add("");
add("| 줄 | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |");
add("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
PLACES.forEach(function (place, row) {
  add("| " + row + " " + place[1] + " | " + STONE.map(function (t) { return t[0]; }).join(" | ") + " |");
});
add("| 6 몸 색 · 밝은 면 | " + BODIES.map(function (b) { return b[0]; }).join(" | ") + " | 침식 균열(꺼짐) | | | | 중립 회백 |");
add("| 7 몸 색 · 어두운 면(× " + TOON_DARK + ") | " + BODIES.map(function (b) { return b[0]; }).join(" | ") + " | | | | | 외곽선의 색 |");
add("| 8 신호색(모델에 쓰는 것만) | 금 · 밝은 면 | 금 · 어두운 면 | 민트 | 민트의 심지 | | | | | |");
add("| " + NEUTRAL_ROW + " 무채색(캐릭터 모델의 작은 부분) | " + CONFIG.palette.neutrals.map(function (c) { return c.use; }).join(" | ") + " | | | |");
add("");
add("## 칸마다의 값");
add("");
add("| 열 | 줄 | Blender UV (U, V) | 색 | 무엇 | 설정의 어디 |");
add("| --- | --- | --- | --- | --- | --- |");
for (const cell of cells.slice().sort(function (a, b) { return a.row - b.row || a.col - b.col; })) {
  add("| " + cell.col + " | " + cell.row + " | (" + uv(cell.col) + ", " + uv(GRID - 1 - cell.row) + ") | `" + hexText(cell.hex) + "` | " + cell.name + " | `" + cell.from + "` |");
}
add("");
writeFileSync(path.join(ROOT, "docs", "style", "palette_layout.md"), lines.join("\n"), "utf8");

// Blender 스크립트와 다른 도구가 칸을 이름으로 찾을 수 있게 표를 같이 내보냅니다
writeFileSync(path.join(ROOT, "tools", "blender", "palette_cells.json"), JSON.stringify({
  grid: GRID,
  cells: cells.map(function (c) { return { col: c.col, row: c.row, hex: hexText(c.hex), name: c.name, from: c.from }; }),
}, null, 1), "utf8");

console.log("만들었습니다: public/textures/palette.png (" + cells.length + "칸), docs/style/palette_preview.png, docs/style/palette_layout.md");
