import * as THREE from "three";
import { CONFIG } from "./config.js";
import { disposeObject } from "./utils.js";
import { scene, frameRoom } from "./scene.js";
import { game, room } from "./state.js";
import { showToast } from "./toast.js";
import { coinsText } from "./coins.js";
import { markGlow } from "./postfx.js";
import { addOutline } from "./outline.js";
import { flameColor } from "./lighting.js";
import { buildRoomArt } from "./roomart.js";
import { clearRoom, makeLabel, makeDoorLook } from "./room.js";
import { loadRecords } from "./record.js";
import { getAttackInterval } from "./progress.js";
import { player, applyCharacterLook } from "./player.js";
import { spawnDummy, flashEnemy, removeEnemy } from "./enemy.js";
import { openShop, closeShop } from "./shop.js";
import { openCharacterSelect, closeCharacterSelect } from "./character.js";

// ─────────────────────────────────────────────
// 로비(디렉터, 2026-11-22): 판을 시작할 때와 파밍이 끝난 뒤에 들르는 걸어 다니는 공간. 그전의 기지 화면(방 위에 뜨는 창)을 대신합니다.
// 탑 안이 아닌 고정 공간입니다. 겉모습(2026-11-22 로비 아트): "따뜻한 쉼터". 형태, 재질, 빛의 규칙은 탑과 같고 색만 다릅니다.
//   바닥, 벽, 외곽 띠, 문틀, 타일별 조명은 탑의 방과 같은 코드(roomart.js)가 로비 팔레트(CONFIG.env.biomes.lobby)로 그립니다.
//   이 파일은 시설의 형태와 시설의 빛만 그립니다. 빛은 시설에 모읍니다(환전소의 그릇과 상인의 등이 가장 밝은 두 곳)
//   로비에 있는 동안에는 CONFIG.env.biome이 "lobby"이고, 로비를 닫을 때 탑의 바이옴으로 되돌립니다(보스 방이 로비 색으로 나오지 않게)
//
// 판의 흐름: 로비(판 시작 전) → 탑 파밍 → 로비(파밍 후) → 보스 → 결과. 로비가 어느 쪽인지는 game.lobbyStage에 있습니다
//   "start"  판 시작 전: 캐릭터 교체를 쓸 수 있고, 환전소와 상인은 비활성(돈과 재화가 없음). 출구는 탑 1층으로
//   "after"  파밍 후:    환전소 → 상인 → 출구(보스 방) 순서로 씁니다. 캐릭터 교체는 잠깁니다
//
// 시설 넷(자리와 크기는 CONFIG.lobby.facilities). 시설에서 interactRadius 안에 서면 꼬리표가 "[E] 이름"으로 바뀌고 E로 엽니다
//   환전소(exchange)        가방의 재화를 돈으로 바꿉니다(지금은 즉시). 탑 안의 침식 제단(altar.js)과 다른 시설입니다
//   상인(merchant)          선택지 3개 중 하나를 돈으로 고르는 창을 엽니다(shop.js의 화면과 규칙을 그대로 씁니다)
//   캐릭터 교체(character)  해금된 캐릭터 가운데 고르는 창을 엽니다(character.js)
//   출구(exit)              문 위 꼬리표에 목적지(1층 / 보스)가 적혀 있습니다. 나가는 일은 run.js가 합니다(openLobby에 넘겨받은 함수)
//
// 허수아비(dummy): 때려 보며 초당 피해를 확인하는 표적. 로비에서는 공격과 구르기를 탑과 똑같이 할 수 있습니다(메인 루프).
//   적 목록에 들어 있는 "죽지 않는 적"이라 공격의 계산이 탑과 같고(enemy.js의 spawnDummy), 깎인 체력을 이 파일이 매 프레임 읽어
//   초당 피해를 꼬리표에 적은 뒤 체력을 도로 채웁니다
//
// 창이 열려 있는 동안에는 game.paused가 true라서 캐릭터가 멈춥니다(메인 루프가 봅니다).
// 로비에는 타이머, 몹, 피격이 없습니다. 이 파일은 공간과 시설만 맡고, 단계를 바꾸는 일은 run.js가 합니다
// ─────────────────────────────────────────────
const cfg = CONFIG.lobby;
const lobbyGroup = new THREE.Group();
scene.add(lobbyGroup);
const confirmEl = document.getElementById("lobbyConfirm");

let built = false;        // 로비가 지금 장면에 놓여 있는지
let exitHandler = null;   // 출구로 나갈 때 부를 함수(run.js가 넘겨줍니다)
let facilities = [];      // 지금 놓인 시설들: { id, name, rect { x0, x1, z0, z1 }, labelAt { x, y, z }, label, labelKey }
let nearId = null;        // 지금 캐릭터가 쓸 수 있는 거리에 있는 시설(없으면 null)
let towerBiome = null;    // 로비에 들어오기 전의 바이옴 이름(로비를 닫을 때 되돌립니다)
let rackGroup = null;     // 캐릭터 거치대(캐릭터를 바꾸면 이것만 다시 그립니다)

// 허수아비와 초당 피해 측정
let dummy = null;         // 허수아비(적 목록에 들어 있는 항목. enemy.js)
let dummyLabel = null;    // 허수아비 위의 꼬리표
let dummyText = "";       // 꼬리표에 지금 적혀 있는 글
// clock 로비에서 흐른 게임 시간 / active 지금 재는 중인지 / total 이번 측정의 피해 합 / first, last 첫 타격과 마지막 타격의 시각 / wait 꼬리표를 다시 쓸 때까지 남은 시간
const meter = { clock: 0, active: false, total: 0, first: 0, last: 0, wait: 0 };

// ── 색과 도형 ──
// 색은 전부 로비 팔레트의 토큰에서 계산합니다(CONFIG.env.biomes.lobby). 재질은 조명을 받지 않는 평평한 색입니다(언릿)

function tokens() {
  return CONFIG.env.biomes[cfg.biome];
}

// 색 hex를 factor배 밝게(1보다 작으면 어둡게) 한 색. 화면에 보이는 밝기 기준으로 곱합니다(room.js와 같은 방법)
function shade(hex, factor) {
  const c = new THREE.Color(hex).convertLinearToSRGB();
  return new THREE.Color().setRGB(Math.min(1, c.r * factor), Math.min(1, c.g * factor), Math.min(1, c.b * factor), THREE.SRGBColorSpace);
}

// 시설의 돌 블록: 윗면과 옆면의 색이 다른 상자("평평한 두 톤"). (x, z)는 가운데, 바닥에서 y0 높이부터 h만큼. dim은 색에 곱하는 값(잠긴 시설은 어둡게)
function addBlock(group, x, z, w, h, d, y0 = 0, dim = 1) {
  const art = cfg.art;
  const side = new THREE.MeshBasicMaterial({ color: shade(tokens().wall, art.blockSide * dim) });
  const top = new THREE.MeshBasicMaterial({ color: shade(tokens().wall, art.blockTop * dim) });
  // 상자의 여섯 면: 오른쪽, 왼쪽, 위, 아래, 앞, 뒤
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [side, side, top, side, side, side]);
  mesh.position.set(x, y0 + h / 2, z);
  group.add(mesh);
  return mesh;
}

// 한 가지 색의 상자(장식 선, 무기, 빛나는 면). glow가 true면 빛 번짐(블룸)이 걸리는 물체로 지정합니다
function addFlat(group, x, y, z, w, h, d, color, glow = false) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: color }));
  mesh.position.set(x, y, z);
  if (glow) markGlow(mesh);
  group.add(mesh);
  return mesh;
}

// 바닥에 깐 평평한 네모. 바닥의 다른 장식처럼 캐릭터 둘레의 빛에 같이 밝아지게 먼저 그립니다(renderOrder -2)
function addFloorPlane(group, x, z, w, d, material, y) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  mesh.renderOrder = -2;
  group.add(mesh);
  return mesh;
}

// 시설 밑동의 접지 그림자: 바닥에 붙어 있다는 것을 알리는 어두운 네모(탑의 기둥 밑동과 같은 역할)
function addContact(group, rect) {
  const grow = cfg.art.shadowGrow;
  const material = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: cfg.art.shadow, depthWrite: false });
  addFloorPlane(group, (rect.x0 + rect.x1) / 2, (rect.z0 + rect.z1) / 2 + grow / 2, rect.x1 - rect.x0 + grow * 2, rect.z1 - rect.z0 + grow, material, 0.004);
}

// 바닥에 새긴 네모 테두리(입구의 표시). 외곽 띠의 "새긴 무늬"와 같은 색입니다
function addFloorOutline(group, x, z, w, d) {
  const line = 0.07;
  const material = new THREE.MeshBasicMaterial({ color: shade(tokens().floor, CONFIG.env.edgeGlow.lineShade) });
  addFloorPlane(group, x, z - d / 2, w, line, material, 0.006);
  addFloorPlane(group, x, z + d / 2, w, line, material, 0.006);
  addFloorPlane(group, x - w / 2, z, line, d, material, 0.006);
  addFloorPlane(group, x + w / 2, z, line, d, material, 0.006);
}

// 빛의 색(빛나는 면에 칠하는 색): 조명색의 채도를 조금 올린 색 × 밝기
function glowColor() {
  return flameColor().multiplyScalar(cfg.art.glow);
}

// ── 공간 ──

// 출구에 비치는 빛의 색: 문 너머의 장소를 알립니다. 판 시작 전 = 탑의 첫 바이옴의 조명색, 파밍 후 = 보스 방의 색
function exitColor() {
  const own = cfg.art.exitGlow[game.lobbyStage];
  if (own !== null && own !== undefined) return own;
  if (game.lobbyStage === "after") return CONFIG.colors.roomType.boss;
  return CONFIG.env.biomes[CONFIG.env.biomeOrder[0]].lightColor;
}

// 벽 앞에 놓이는 시설의 바닥 범위(가운데 x, 가로 w, 깊이 d)
function footprint(f, halfH) {
  const z0 = -halfH + cfg.backGap;
  return { x0: f.x - f.w / 2, x1: f.x + f.w / 2, z0: z0, z1: z0 + f.d };
}

// 시설이 바닥에 비추는 빛의 자리(타일별 조명의 광원). 환전소의 그릇, 상인의 등 둘, (판 시작 전에만) 캐릭터 거치대
function facilityLights(halfH) {
  const power = cfg.art.lights;
  const lights = [];
  const ex = cfg.facilities.exchange;
  const exRect = footprint(ex, halfH);
  lights.push({ x: ex.x, z: (exRect.z0 + exRect.z1) / 2, power: power.exchange.power, range: power.exchange.range });
  const me = cfg.facilities.merchant;
  const meRect = footprint(me, halfH);
  for (const x of lanternXs(me)) lights.push({ x: x, z: meRect.z1 - 0.45, power: power.merchant.power, range: power.merchant.range });
  if (game.lobbyStage !== "after") {
    const ch = cfg.facilities.character;
    const chRect = footprint(ch, halfH);
    lights.push({ x: ch.x, z: chRect.z1, power: power.rack.power, range: power.rack.range });
  }
  return lights;
}

// 상인의 등 둘의 가로 자리(진열대의 양 끝)
function lanternXs(me) {
  return [me.x - me.w / 2 + 0.13, me.x + me.w / 2 - 0.13];
}

// 바닥, 벽, 외곽 띠, 문틀(탑의 방과 같은 코드)과 출구의 문
function buildSpace(halfW, halfH) {
  const exit = cfg.facilities.exit;
  buildRoomArt({
    w: halfW * 2, h: halfH * 2, kind: "lobby", seed: cfg.tileSeed, pillars: [], doorXs: [exit.x],
    lights: facilityLights(halfH), lampCounts: cfg.lampCounts, baseLight: cfg.art.baseLight, emblem: false,
  });
  // 출구: 탑의 열린 문과 같은 모습(어두운 통로 + 문틀 안쪽의 빛나는 테두리 + 문 앞 바닥의 빛). 빛의 색이 목적지를 알립니다
  const look = makeDoorLook(exit.x, -halfH, exitColor());
  look.closed.removeFromParent();
  disposeObject(look.closed);
  look.open.visible = true;
  lobbyGroup.add(look.open);   // 로비의 그룹으로 옮겨 로비를 닫을 때 같이 치웁니다
  // 입구의 표시(캐릭터가 나타나는 자리)
  addFloorOutline(lobbyGroup, cfg.entrance.x + 0.3, cfg.entrance.z - 0.3, 2.2, 1.6);   // 외곽 띠와 겹치지 않게 조금 안쪽으로
}

// ── 시설 ──
// 시설마다 윤곽이 다릅니다(멀리서도 어느 시설인지 구분되게): 환전소 = 낮은 계산대와 빛나는 그릇, 상인 = 사람과 등 둘, 캐릭터 교체 = 무기가 선 판

function addFacility(id, rect, labelAt) {
  facilities.push({ id: id, name: cfg.facilities[id].name, rect: rect, labelAt: labelAt, label: null, labelKey: "" });
}

// 환전소: 낮은 사각 계산대 + 가운데의 원형 그릇(재화가 모이고 빛이 나는 곳. 원은 빛에만 씁니다)
function buildExchange(halfH) {
  const ex = cfg.facilities.exchange;
  const rect = footprint(ex, halfH);
  const z = (rect.z0 + rect.z1) / 2;
  const t = tokens();
  addContact(lobbyGroup, rect);
  addBlock(lobbyGroup, ex.x, z, ex.w, ex.h, ex.d);
  // 계산대 앞면의 장식 선
  addFlat(lobbyGroup, ex.x, ex.h - 0.17, rect.z1 + 0.011, ex.w - 0.3, 0.06, 0.02, shade(t.trim, cfg.art.lineBright));
  // 그릇: 위가 넓은 낮은 원통. 원통의 면: 옆, 윗면, 아랫면
  const side = new THREE.MeshBasicMaterial({ color: shade(t.wall, cfg.art.blockSide) });
  const rim = new THREE.MeshBasicMaterial({ color: shade(t.wall, cfg.art.blockTop) });
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.42, 0.26, 28), [side, rim, side]);
  bowl.position.set(ex.x, ex.h + 0.13, z);
  lobbyGroup.add(bowl);
  // 그릇 안의 빛: 조명색의 원판 + 한가운데의 가장 밝은 점(탑의 불꽃처럼 몸체와 심지)
  const light = new THREE.Mesh(new THREE.CircleGeometry(0.43, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: glowColor() }));
  light.position.set(ex.x, ex.h + 0.262, z);
  markGlow(light);
  lobbyGroup.add(light);
  const core = new THREE.Mesh(new THREE.CircleGeometry(0.2, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: t.flameCore }));
  core.position.set(ex.x, ex.h + 0.264, z);
  markGlow(core);
  lobbyGroup.add(core);
  addFacility("exchange", rect, { x: ex.x, y: cfg.labelHeight, z: z });
}

// 상인: 상인의 자리(캐릭터는 임시 도형) + 낮고 굵은 진열대 + 진열대 양 끝의 등 둘
function buildMerchant(halfH) {
  const me = cfg.facilities.merchant;
  const rect = footprint(me, halfH);
  const z = (rect.z0 + rect.z1) / 2;
  const t = tokens();
  const standZ = rect.z1 - 0.45;
  addContact(lobbyGroup, rect);
  // 상인(임시 도형): 캐릭터이므로 조명을 받는 재질과 외곽선을 씁니다
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.8, 6, 14), new THREE.MeshStandardMaterial({ color: cfg.art.merchantColor, roughness: 0.6 }));
  body.position.set(me.x, 0.82, rect.z0 + 0.42);
  body.castShadow = true;
  addOutline(body, "round");
  lobbyGroup.add(body);
  // 진열대: 낮고 굵은 블록 + 앞면의 장식 선 + 위에 놓인 물건 셋(임시 도형)
  addBlock(lobbyGroup, me.x, standZ, me.w, me.h, 0.9);
  addFlat(lobbyGroup, me.x, me.h - 0.15, rect.z1 + 0.011, me.w - 0.6, 0.06, 0.02, shade(t.trim, cfg.art.lineBright));
  for (const dx of [-0.6, 0, 0.6]) addFlat(lobbyGroup, me.x + dx, me.h + 0.13, standZ, 0.3, 0.26, 0.3, shade(t.trim, 0.8));
  // 등: 가는 기둥 위의 빛나는 상자(빛은 점으로) + 덮개
  for (const x of lanternXs(me)) {
    addBlock(lobbyGroup, x, standZ, 0.2, 1.05, 0.2, me.h);
    addFlat(lobbyGroup, x, me.h + 1.05 + 0.2, standZ, 0.4, 0.4, 0.4, glowColor(), true);
    addFlat(lobbyGroup, x, me.h + 1.05 + 0.2, standZ + 0.201, 0.18, 0.18, 0.01, t.flameCore, true);   // 등 속의 가장 밝은 점(앞면)
    addFlat(lobbyGroup, x, me.h + 1.05 + 0.401, standZ, 0.18, 0.01, 0.18, t.flameCore, true);         // 윗면
    addBlock(lobbyGroup, x, standZ, 0.52, 0.08, 0.52, me.h + 1.47);
  }
  addFacility("merchant", rect, { x: me.x, y: cfg.labelHeight, z: z });
}

// 거치대의 무기 하나(임시 도형). 날이 위를 보게 세웁니다. (x, z) 세우는 자리, y0 밑동의 높이
function addWeapon(group, id, x, y0, z, color) {
  const w = cfg.art.weapons[id];
  if (!w) return;
  const offsets = w.count === 2 ? [-0.15, 0.15] : [0];
  for (const dx of offsets) {
    addFlat(group, x + dx, y0 + w.blade[1] / 2, z, w.blade[0], w.blade[1], 0.06, color);
    if (w.guard > 0) addFlat(group, x + dx, y0 + 0.24, z, w.guard, 0.07, 0.1, color);
    if (w.tip) addFlat(group, x + dx, y0 + w.blade[1] + w.tip[1] / 2, z, w.tip[0], w.tip[1], 0.06, color);
  }
}

// 잠금 아이콘(자물쇠): 직각으로만 그립니다. 꼬리표처럼 언제나 카메라를 보는 판입니다
function makeLockIcon(cssColor) {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  ctx.strokeStyle = cssColor;
  ctx.fillStyle = cssColor;
  ctx.lineWidth = 7;
  ctx.strokeRect(20, 8, 24, 26);     // 고리
  ctx.fillRect(10, 28, 44, 30);      // 몸통
  ctx.clearRect(29, 37, 6, 12);      // 열쇠 구멍
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false }));
  sprite.scale.set(0.9, 0.9, 1);
  return sprite;
}

// 캐릭터 교체: 무기 거치대. 캐릭터마다 한 칸(검 / 창 / 쌍검 / 대검). 해금하지 않은 칸은 비어 있고 어둡습니다.
// 지금 캐릭터의 칸 앞에는 빛나는 선이 있고, 파밍 후에는 전체가 어두워지고 자물쇠가 뜹니다(잠김).
// 캐릭터를 바꾸면 이 함수만 다시 불러 거치대를 새로 그립니다
function buildRack(halfH) {
  if (rackGroup) {
    lobbyGroup.remove(rackGroup);
    disposeObject(rackGroup);
  }
  rackGroup = new THREE.Group();
  lobbyGroup.add(rackGroup);
  const art = cfg.art;
  const ch = cfg.facilities.character;
  const rect = footprint(ch, halfH);
  const z = (rect.z0 + rect.z1) / 2;
  const t = tokens();
  const locked = game.lobbyStage === "after";
  const dim = locked ? art.lockedShade : 1;
  const unlocked = loadRecords().unlocked;
  const ids = Object.keys(CONFIG.characters);
  const slot = ch.w / ids.length;
  const boardFront = rect.z0 + 0.24;

  addContact(rackGroup, rect);
  addBlock(rackGroup, ch.x, z, ch.w, ch.h, ch.d, 0, dim);                         // 낮은 단
  addBlock(rackGroup, ch.x, rect.z0 + 0.12, ch.w, 1.6, 0.24, ch.h, dim);          // 뒤에 세운 판
  ids.forEach(function (id, index) {
    const x = ch.x - ch.w / 2 + slot * (index + 0.5);
    const open = unlocked[id] === true;
    // 칸: 판에 파인 면. 해금하지 않은 칸은 더 어둡습니다
    addFlat(rackGroup, x, ch.h + 0.78, boardFront + 0.011, slot - 0.14, 1.4, 0.02, shade(t.wall, art.blockSide * art.insetShade * dim * (open ? 1 : art.lockedShade)));
    if (open) addWeapon(rackGroup, id, x, ch.h, boardFront + 0.16, shade(t.trim, 1.3 * dim));
    // 지금 캐릭터의 칸: 단 앞쪽의 빛나는 선(잠겼을 때는 끕니다)
    if (!locked && id === game.character) addFlat(rackGroup, x, ch.h + 0.03, rect.z1 - 0.14, slot - 0.2, 0.06, 0.1, glowColor(), true);
  });
  if (locked) {
    const icon = makeLockIcon(cfg.colors.labelLocked);
    icon.position.set(ch.x, ch.h + 1.0, rect.z1 + 0.1);
    rackGroup.add(icon);
  }
  return { rect: rect, z: z };
}

function buildFacilities(halfW, halfH) {
  buildExchange(halfH);
  buildMerchant(halfH);
  const rack = buildRack(halfH);
  addFacility("character", rack.rect, { x: cfg.facilities.character.x, y: cfg.labelHeight, z: rack.z });
  // 출구: 뒤쪽 벽의 문(겉모습은 buildSpace가 만들었습니다)
  const exit = cfg.facilities.exit;
  const door = CONFIG.env.door;
  const half = door.width / 2;
  addFacility("exit", { x0: exit.x - half, x1: exit.x + half, z0: -halfH - CONFIG.env.wall.thickness, z1: -halfH }, { x: exit.x, y: door.frameHeight + 0.9, z: -halfH - 0.1 });
}

// ── 시설의 상태와 꼬리표 ──

// 시설을 지금 쓸 수 있는지와 꼬리표에 적을 글. { ok 쓸 수 있는지, text 평소의 글, why 쓸 수 없을 때 E를 누르면 띄울 안내 }
function facilityState(id) {
  const after = game.lobbyStage === "after";
  const name = cfg.facilities[id].name;
  if (id === "exchange") {
    if (!after) return { ok: false, text: name + " (비활성)", why: "환전할 재화가 없습니다. 탑에 다녀오면 열립니다" };
    if (game.exchanged) return { ok: false, text: name + " (환전 완료)", why: "이미 환전했습니다" };
    if (game.lootValue <= 0) return { ok: false, text: name + " (재화 없음)", why: "환전할 재화가 없습니다" };
    return { ok: true, text: name };
  }
  if (id === "merchant") {
    if (!after) return { ok: false, text: name + " (비활성)", why: "아직 돈이 없습니다. 탑에 다녀오면 열립니다" };
    return { ok: true, text: name };
  }
  if (id === "character") {
    if (after) return { ok: false, text: name + " (잠김)", why: "캐릭터 교체는 판을 시작하기 전에만 할 수 있습니다" };
    return { ok: true, text: name };
  }
  // 출구: 목적지를 같이 적습니다
  return { ok: true, text: name + " · " + cfg.exitLabels[game.lobbyStage] };
}

// 꼬리표를 지금 상태에 맞춥니다(글이나 색이 바뀔 때만 새로 만듭니다). 문 팻말과 같은 스타일입니다(room.js의 makeLabel)
function refreshLabels() {
  for (const f of facilities) {
    const state = facilityState(f.id);
    const near = f.id === nearId && state.ok;
    const text = near ? "[E] " + state.text : state.text;
    const color = !state.ok ? cfg.colors.labelLocked : near ? cfg.colors.labelActive : cfg.colors.label;
    const key = text + "|" + color;
    if (key === f.labelKey) continue;
    if (f.label) {
      lobbyGroup.remove(f.label);
      disposeObject(f.label);
    }
    f.label = makeLabel(text, color, text.length > 7 ? 1.5 : 1);
    if (f.id !== "exit") f.label.scale.multiplyScalar(cfg.labelScale);   // 출구의 꼬리표는 탑의 문 팻말과 같은 크기 그대로
    f.label.position.set(f.labelAt.x, f.labelAt.y, f.labelAt.z);
    lobbyGroup.add(f.label);
    f.labelKey = key;
  }
}

// 점 (x, z)에서 네모(rect)까지의 거리. 안에 있으면 0
function distanceToRect(x, z, rect) {
  const dx = Math.max(rect.x0 - x, 0, x - rect.x1);
  const dz = Math.max(rect.z0 - z, 0, z - rect.z1);
  return Math.hypot(dx, dz);
}

// 시설을 몸으로 뚫고 지나가지 못하게 밀어냅니다(원과 네모의 충돌). 출구는 벽에 있어서 따로 막지 않습니다
function blockByFacilities(pos, radius) {
  for (const f of facilities) {
    if (f.id === "exit") continue;
    const r = f.rect;
    const nx = Math.max(r.x0, Math.min(r.x1, pos.x));   // 네모에서 캐릭터와 가장 가까운 점
    const nz = Math.max(r.z0, Math.min(r.z1, pos.z));
    const dx = pos.x - nx;
    const dz = pos.z - nz;
    const dist = Math.hypot(dx, dz);
    if (dist >= radius) continue;
    if (dist > 0.0001) {
      pos.x = nx + (dx / dist) * radius;
      pos.z = nz + (dz / dist) * radius;
    } else {
      pos.z = r.z1 + radius;   // 네모 안에 들어와 있으면 앞쪽(방 안쪽)으로 내보냅니다
    }
  }
}

// ── 창 ──

function closeConfirm() {
  confirmEl.classList.remove("show");
}

// 창을 닫은 뒤: 캐릭터를 다시 움직이게 하고 꼬리표를 맞춥니다
function resume() {
  game.paused = false;
  refreshLabels();
}

function useExchange() {
  // 지금은 즉시 바꿉니다(연출은 뒤 단계). 돈은 여기서 처음 생깁니다
  const text = coinsText(game.lootKinds);
  game.money += game.lootValue;
  game.exchanged = true;
  showToast("환전: " + text + " → 돈 " + game.lootValue);
  // (효과음 자리) 환전했을 때
  refreshLabels();
}

function useMerchant() {
  game.paused = true;
  openShop(resume);
}

function useCharacter() {
  game.paused = true;
  openCharacterSelect(function (id) {
    game.character = id;
    applyCharacterLook();
    buildRack(room.halfH);   // 거치대의 빛나는 선을 새 캐릭터의 칸으로 옮깁니다
    showToast("캐릭터: " + CONFIG.characters[id].name);
    resume();
  }, { title: "캐릭터 교체", note: "캐릭터를 누르면 그 캐릭터로 바꿉니다. 탑에 들어간 뒤에는 바꿀 수 없습니다", onClose: resume });
}

function leave() {
  closeConfirm();
  game.paused = false;
  if (exitHandler) exitHandler();
}

function useExit() {
  // 파밍 후인데 환전하지 않은 재화가 있으면 한 번 묻습니다(나가면 그 재화는 돈이 되지 못합니다)
  const unsold = game.lobbyStage === "after" && !game.exchanged && game.lootValue > 0;
  if (!unsold) {
    leave();
    return;
  }
  game.paused = true;
  let html = "";
  html += "<h1>출구</h1>";
  html += "<p>환전하지 않은 재화가 있습니다. 그래도 나갈까요?</p>";
  html += '<p class="money">' + coinsText(game.lootKinds) + " (값 " + game.lootValue + ")</p>";
  html += '<div class="items">';
  html += '<button class="primary" id="lobbyStay">돌아가기</button>';
  html += '<button class="primary" id="lobbyLeave">그래도 나가기</button>';
  html += "</div>";
  html += '<p class="note">나가면 보스 방으로 갑니다. 환전하지 않은 재화는 돈이 되지 않습니다</p>';
  confirmEl.innerHTML = html;
  document.getElementById("lobbyStay").addEventListener("click", function () {
    closeConfirm();
    resume();
  });
  document.getElementById("lobbyLeave").addEventListener("click", leave);
  confirmEl.classList.add("show");
}

// E 키를 눌렀을 때(메인 루프가 로비에서만 부릅니다): 가까이 있는 시설을 엽니다. 쓸 수 없는 시설이면 이유를 알려 줍니다
export function interactLobby() {
  if (!built || game.paused || !nearId) return;
  const state = facilityState(nearId);
  if (!state.ok) {
    showToast(state.why);
    return;
  }
  // (효과음 자리) 시설을 열었을 때
  if (nearId === "exchange") useExchange();
  else if (nearId === "merchant") useMerchant();
  else if (nearId === "character") useCharacter();
  else if (nearId === "exit") useExit();
}

// ── 허수아비 ──

function setDummyLabel(text) {
  if (text === dummyText) return;
  if (dummyLabel) {
    lobbyGroup.remove(dummyLabel);
    disposeObject(dummyLabel);
  }
  dummyLabel = makeLabel(text, cfg.colors.label, text.length > 7 ? 1.5 : 1);
  dummyLabel.scale.multiplyScalar(cfg.labelScale);
  dummyLabel.position.set(cfg.dummy.x, cfg.dummy.size[1] + 2.1, cfg.dummy.z);   // 데미지 숫자가 뜨는 자리보다 위
  lobbyGroup.add(dummyLabel);
  dummyText = text;
}

// 이번 측정의 초당 피해. 피해의 합 ÷ (첫 타격부터 마지막 타격까지의 시간 + 공격 간격 한 번).
// 공격 간격을 한 번 더하는 이유: N번 때린 시간은 간격 N번인데 첫 타격과 마지막 타격 사이는 N-1번이라, 그대로 나누면 값이 부풀려집니다
function dummyDps() {
  if (meter.total <= 0) return 0;
  return meter.total / (meter.last - meter.first + getAttackInterval());
}

// 도구(tools/capture-lobby.mjs)가 읽는 허수아비의 측정값
export function dummyMeter() {
  return { total: meter.total, dps: dummyDps(), active: meter.active, text: dummyText };
}

// 매 프레임: 이번 프레임에 깎인 체력을 읽어 측정에 더하고 체력을 도로 채웁니다. dt는 게임 시간(히트 스톱 중에는 0)
function updateDummy(dt) {
  if (!dummy) return;
  flashEnemy(dummy, dt);         // 맞은 순간의 흰 번쩍임
  dummy.bar.visible = false;     // 체력 막대는 보여 주지 않습니다(죽지 않는 표적)
  meter.clock += dt;
  const dealt = dummy.maxHp - dummy.hp;
  if (dealt > 0) {
    dummy.hp = dummy.maxHp;
    if (!meter.active) {
      // 새 측정을 시작합니다
      meter.active = true;
      meter.total = 0;
      meter.first = meter.clock;
    }
    meter.total += dealt;
    meter.last = meter.clock;
  }
  // 한동안 때리지 않으면 측정을 끝냅니다(꼬리표에는 마지막 결과가 남고, 다음 타격부터 새로 잽니다)
  if (meter.active && meter.clock - meter.last > cfg.dummy.resetTime) meter.active = false;

  meter.wait -= dt;
  if (meter.wait <= 0 && meter.total > 0) {
    meter.wait = cfg.dummy.labelRefresh;
    setDummyLabel("초당 피해 " + Math.round(dummyDps()) + " · 합계 " + Math.round(meter.total));
  }
}

// ── 만들기와 치우기 ──

// 로비를 장면에 놓고 캐릭터를 입구에 세웁니다. game.lobbyStage는 부르는 쪽(run.js)이 먼저 정해 둡니다.
//   handlers.onExit  출구로 나갈 때 부를 함수
export function openLobby(handlers) {
  exitHandler = handlers.onExit;
  closeLobby();
  clearRoom();   // 탑의 방(바닥, 벽, 문, 광원)을 치웁니다

  const halfW = cfg.size.w / 2;
  const halfH = cfg.size.h / 2;
  room.halfW = halfW;
  room.halfH = halfH;
  room.pillars = [];   // 새 배열로 바꿉니다(디버그용 모형이 "방이 바뀌었다"를 이것으로 알아챕니다)
  room.doors = [];
  room.seed = 0;
  // 로비의 팔레트로 바꿉니다. 탑의 바이옴은 적어 두었다가 로비를 닫을 때 되돌립니다(탑과 보스 방의 색은 그대로여야 합니다)
  towerBiome = CONFIG.env.biome;
  CONFIG.env.biome = cfg.biome;
  // 카메라는 파밍과 같습니다(같은 각도와 확대, 캐릭터를 따라가고 가장자리에서 멈춤). 화면 위쪽으로는 출구의 문틀까지 담습니다
  frameRoom({ halfW: halfW, halfH: halfH, topHeight: CONFIG.env.door.frameHeight });

  buildSpace(halfW, halfH);        // 바닥, 벽, 외곽 띠, 출구의 문
  buildFacilities(halfW, halfH);

  // 허수아비: 적 목록에 넣고(공격이 닿게), 몸으로 뚫지 못하게 방의 기둥 목록에도 넣습니다(room.js의 collide가 봅니다)
  dummy = spawnDummy(cfg.dummy.x, cfg.dummy.z, cfg.dummy);
  room.pillars.push({ x: cfg.dummy.x, z: cfg.dummy.z, r: cfg.dummy.radius });
  meter.clock = 0;
  meter.active = false;
  meter.total = 0;
  meter.wait = 0;
  dummyText = "";
  setDummyLabel("허수아비");

  player.position.set(cfg.entrance.x, 0, cfg.entrance.z);
  player.visible = true;
  nearId = null;
  built = true;
  refreshLabels();
}

// 로비를 장면에서 치웁니다(탑이나 보스 방으로 갈 때). 열려 있던 로비의 창도 닫습니다
export function closeLobby() {
  closeConfirm();
  closeShop();
  closeCharacterSelect();
  if (towerBiome) {
    CONFIG.env.biome = towerBiome;   // 탑의 바이옴으로 되돌립니다
    towerBiome = null;
  }
  if (!built) return;
  if (dummy) removeEnemy(dummy);   // 이미 치워졌어도(새 판을 시작하며 적을 전부 치운 뒤) 문제없습니다
  dummy = null;
  dummyLabel = null;
  disposeObject(lobbyGroup);
  lobbyGroup.clear();
  rackGroup = null;
  facilities = [];
  nearId = null;
  built = false;
}

// 매 프레임 호출(로비에서만. dt: 게임 시간. 창이 열려 있거나 히트 스톱 중이면 0):
// 시설을 뚫지 못하게 막고, 쓸 수 있는 거리에 있는 시설을 찾아 꼬리표에 "[E]"를 붙이고, 허수아비의 초당 피해를 잽니다
export function updateLobby(dt) {
  if (!built) return;
  updateDummy(dt);
  blockByFacilities(player.position, CONFIG.player.radius);
  let best = null;
  let bestDist = cfg.interactRadius;
  for (const f of facilities) {
    const d = distanceToRect(player.position.x, player.position.z, f.rect);
    if (d <= bestDist) {
      best = f.id;
      bestDist = d;
    }
  }
  if (best !== nearId) {
    nearId = best;
    refreshLabels();
  }
}
