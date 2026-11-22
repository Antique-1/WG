import * as THREE from "three";
import { CONFIG } from "./config.js";
import { disposeObject } from "./utils.js";
import { scene, frameRoom } from "./scene.js";
import { game, room } from "./state.js";
import { showToast } from "./toast.js";
import { markGlow } from "./postfx.js";
import { addOutline } from "./outline.js";
import { flameColor, setBraziers, igniteBraziers } from "./lighting.js";
import { startIgnite, clearIgnites, scaleColor } from "./ui/ignite.js";
import { buildRoomArt } from "./roomart.js";
import { clearRoom, makeLabel, makeDoorLook } from "./room.js";
import { loadRecords } from "./record.js";
import { getAttackInterval } from "./progress.js";
import { player, applyCharacterLook } from "./player.js";
import { spawnDummy, flashEnemy, removeEnemy, makeGapMark } from "./enemy.js";
import { openShop, closeShop } from "./shop.js";
import { openCharacterSelect, closeCharacterSelect } from "./character.js";
import { startTally, cancelTally } from "./tally.js";

// ─────────────────────────────────────────────
// 로비(디렉터, 2026-11-22): 판을 시작할 때와 파밍이 끝난 뒤에 들르는 걸어 다니는 공간. 그전의 기지 화면(방 위에 뜨는 창)을 대신합니다.
// 탑 안이 아닌 고정 공간입니다. 겉모습(2026-11-22 로비 아트): "따뜻한 쉼터". 형태, 재질, 빛의 규칙은 탑과 같고 색만 다릅니다.
//   바닥, 벽, 외곽 띠, 문틀, 타일별 조명은 탑의 방과 같은 코드(roomart.js)가 로비 팔레트(CONFIG.env.biomes.lobby)로 그립니다.
//   이 파일은 시설의 형태와 시설의 빛만 그립니다. 빛은 시설에 모읍니다(상인의 등이 가장 밝은 곳. 환전소의 그릇은 환전소와 같이 없앴습니다)
//   로비에 있는 동안에는 CONFIG.env.biome이 "lobby"이고, 로비를 닫을 때 탑의 바이옴으로 되돌립니다(보스 방이 로비 색으로 나오지 않게)
//
// 판의 흐름: 로비(판 시작 전) → 탑 파밍 → 로비(파밍 후) → 보스 → 결과. 로비가 어느 쪽인지는 game.lobbyStage에 있습니다
//   "start"  판 시작 전: 캐릭터 교체를 쓸 수 있고, 상인은 비활성(돈이 없음). 탑 입구가 열려 있고 보스 문은 봉인
//   "after"  파밍 후:    들어서는 순간 가방의 재화가 자동으로 돈이 됩니다(환전소는 없앴습니다. 디렉터, 2026-11-22).
//                        상인 → 보스 문 순서로 씁니다. 캐릭터 교체는 잠기고 탑 입구는 닫힙니다
//
// 배치(디렉터, 2026-11-22 세로 축): 아래 = 탑 입구(내려가는 계단), 위 = 보스 문(홀 위쪽 가운데의 좁은 통로 끝).
//   시설은 2 × 2: 아래 줄 = 캐릭터 교체(왼쪽), 안내판(오른쪽) / 위 줄 = 상인(왼쪽), 허수아비(오른쪽).
//   좌표: 방 전체(홀 + 통로)의 한가운데가 (0, 0), -z가 위(보스 문), +z가 아래(탑 입구). CONFIG의 자리는 홀의 좌표라 layout().hallZ를 더합니다
//
// 시설(자리와 크기는 CONFIG.lobby.facilities)과 문 둘(gates). interactRadius 안에 서면 꼬리표가 "[E] 이름"으로 바뀌고 E로 엽니다
//   상인(merchant)          선택지 3개 중 하나를 돈으로 고르는 창을 엽니다(shop.js의 화면과 규칙을 그대로 씁니다)
//   캐릭터 교체(character)  해금된 캐릭터 가운데 고르는 창을 엽니다(character.js)
//   안내판(guide)           게임 설명 창을 엽니다(글은 CONFIG.lobby.guideText. 언제나 쓸 수 있습니다)
//   탑 입구(towerGate)      판 시작 전에 열려 있습니다(탑 1층으로). 파밍 후에는 닫힙니다
//   보스 문(bossGate)       파밍 후에 열립니다(보스 방으로). 판 시작 전에는 봉인
//   나가는 일은 run.js가 합니다(openLobby에 넘겨받은 함수 하나. 어디로 가는지는 run.js가 game.lobbyStage로 정합니다)
//
// 허수아비(dummy): 때려 보며 초당 피해를 확인하는 표적. 로비에서는 공격과 구르기를 탑과 똑같이 할 수 있습니다(메인 루프).
//   적 목록에 들어 있는 "죽지 않는 적"이라 공격의 계산이 탑과 같고(enemy.js의 spawnDummy), 깎인 체력을 이 파일이 매 프레임 읽어
//   초당 피해를 꼬리표에 적은 뒤 체력을 도로 채웁니다.
//   보스 판정 표적입니다(2026-11-22): 적 항목에 bossJudge를 켜 두어 선택지의 조건이 보스전과 같게 발동하고(perk.js의 bossFoe),
//   보스의 빈틈을 흉내 내 gap 상태를 주기로 켜고 끕니다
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
let walls = [];           // 몸이 막히는 벽 덩어리(통로 양옆)의 바닥 범위 [{ x0, x1, z0, z1 }]
let gapMark = null;       // 허수아비가 빈틈일 때 켜지는 바닥의 네모 테두리
// 보스 문의 봉인 해제(디렉터, 2026-11-23. 점등 문법): 파밍 후 로비에 막 들어섰을 때는 문이 아직 봉인된 모습이고, 조금 뒤에 깜빡이며 열립니다
let gatePending = false;  // 봉인이 풀리기를 기다리는 중인지(파밍 후 로비에 방금 들어온 때)
let gateTimer = -1;       // 봉인이 풀릴 때까지 남은 시간(초). 음수면 세지 않습니다(결산 연출이 끝나기를 기다리는 중이거나 기다릴 것이 없음)
let gateLook = null;      // 그동안 들고 있는 문의 두 모습 { closed, open, glows }
let gateSeals = [];       // 봉인된 문짝의 틈에서 새는 빛(봉인이 풀리면 숨깁니다)

// 허수아비와 초당 피해 측정
let dummy = null;         // 허수아비(적 목록에 들어 있는 항목. enemy.js)
let dummyLabel = null;    // 허수아비 위의 꼬리표
let dummyText = "";       // 꼬리표에 지금 적혀 있는 글
// clock 로비에서 흐른 게임 시간 / active 지금 재는 중인지 / total 이번 측정의 피해 합 / first, last 첫 타격과 마지막 타격의 시각 / wait 꼬리표를 다시 쓸 때까지 남은 시간
// gapClock 빈틈 주기를 재는 시계 / open, gap 빈틈이 아닐 때와 빈틈일 때의 피해 합과 그 상태로 있던 시간(상태별 초당 피해용)
const meter = { clock: 0, active: false, total: 0, first: 0, last: 0, wait: 0, gapClock: 0, open: { total: 0, time: 0, hits: 0 }, gap: { total: 0, time: 0, hits: 0 } };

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

// 빛의 색(빛나는 면에 칠하는 색): 조명색의 채도를 조금 올린 색 × 밝기
function glowColor() {
  return flameColor().multiplyScalar(cfg.art.glow);
}

// ── 공간 ──

// 로비의 치수. 좌표는 방 전체(홀 + 통로)의 한가운데가 (0, 0)입니다
//   halfW, halfH  방 전체의 절반 크기 / hallTop 홀의 위쪽 벽(통로가 시작되는 선) / hallZ 홀의 한가운데 / neckHalf 통로의 가로 절반
function layout() {
  const halfW = cfg.size.w / 2;
  const halfH = (cfg.size.h + cfg.corridor.d) / 2;
  const hallTop = -halfH + cfg.corridor.d;
  return { halfW: halfW, halfH: halfH, hallTop: hallTop, hallZ: (hallTop + halfH) / 2, neckHalf: cfg.corridor.w / 2 };
}

// 보스 문의 크기(대문). 탑의 문(env.door)과 다른 값만 CONFIG.lobby.gates.boss에 있습니다
function bossDoor() {
  const gate = cfg.gates.boss;
  return Object.assign({}, CONFIG.env.door, { width: gate.width, frameWidth: gate.frameWidth, frameHeight: gate.frameHeight });
}

// 문에 비치는 빛의 색: 문 너머의 장소를 알립니다. 탑 입구 = 탑의 첫 바이옴의 조명색, 보스 문 = 보스 방의 색(값은 CONFIG에서 읽기만 합니다)
function gateColor(which) {
  if (which === "boss") return CONFIG.colors.roomType.boss;
  return CONFIG.env.biomes[CONFIG.env.biomeOrder[0]].lightColor;
}

// 시설의 바닥 범위. CONFIG의 자리(홀의 좌표: 가운데 x, z, 가로 w, 깊이 d)를 방의 좌표로 옮깁니다
function footprint(f) {
  const z = layout().hallZ + f.z;
  return { x0: f.x - f.w / 2, x1: f.x + f.w / 2, z0: z - f.d / 2, z1: z + f.d / 2 };
}

// 시설이 바닥에 비추는 빛의 자리(타일별 조명의 광원). 상인의 등 둘, (판 시작 전에만) 캐릭터 거치대
function facilityLights() {
  const power = cfg.art.lights;
  const lights = [];
  const me = cfg.facilities.merchant;
  const meRect = footprint(me);
  for (const x of lanternXs(me)) lights.push({ x: x, z: meRect.z1 - 0.45, power: power.merchant.power, range: power.merchant.range });
  if (game.lobbyStage !== "after") {
    const ch = cfg.facilities.character;
    const chRect = footprint(ch);
    lights.push({ x: ch.x, z: chRect.z1, power: power.rack.power, range: power.rack.range });
  }
  return lights;
}

// 상인의 등 둘의 가로 자리(진열대의 양 끝)
function lanternXs(me) {
  return [me.x - me.w / 2 + 0.13, me.x + me.w / 2 - 0.13];
}

// 바닥등의 자리: 홀의 좌우 벽과 앞쪽 턱(탑 입구의 좌우 토막)에만 둡니다. 통로 양옆의 벽, 홀 위쪽 벽, 보스 문 앞은 비웁니다
function lampList(L) {
  const lamps = [];
  const counts = cfg.lampCounts;
  for (let i = 0; i < counts.side; i++) {
    const z = L.hallTop + (L.halfH - L.hallTop) * (i + 0.5) / counts.side;
    lamps.push({ x: -L.halfW, z: z, fx: 1, fz: 0 });
    lamps.push({ x: L.halfW, z: z, fx: -1, fz: 0 });
  }
  const gateHalf = cfg.gates.tower.w / 2;
  for (let i = 0; i < counts.frontEach; i++) {
    const x = gateHalf + (L.halfW - gateHalf) * (i + 0.5) / counts.frontEach;
    lamps.push({ x: -x, z: L.halfH, fx: 0, fz: -1 });
    lamps.push({ x: x, z: L.halfH, fx: 0, fz: -1 });
  }
  return lamps;
}

// 보스 문: 통로 끝의 뒤쪽 벽. 탑의 문과 같은 모습입니다(room.js의 makeDoorLook). 문틀과 양옆의 화로는 roomart.js가 만듭니다.
//   파밍 후: 열린 문(어두운 통로 + 문틀 안쪽의 빛나는 테두리 + 문 앞 바닥의 빛)
//   판 시작 전: 봉인. 닫힌 문짝이고, 문짝 사이의 틈과 문 밑으로 보스 방의 빛만 샙니다
function buildBossGate(L) {
  const open = gateOpen();
  const color = gateColor("boss");
  const look = makeDoorLook(0, -L.halfH, color, bossDoor());
  gateLook = null;
  gateSeals = [];
  if (gatePending) {
    // 봉인이 곧 풀립니다: 닫힌 모습을 보여 주되 열린 모습도 들고 있다가 unsealBossGate에서 바꿉니다
    look.closed.visible = true;
    look.open.visible = false;
    lobbyGroup.add(look.closed);
    lobbyGroup.add(look.open);
    gateLook = look;
  } else {
    const keep = open ? look.open : look.closed;
    const drop = open ? look.closed : look.open;
    drop.removeFromParent();
    disposeObject(drop);
    keep.visible = true;
    lobbyGroup.add(keep);   // 로비의 그룹으로 옮겨 로비를 닫을 때 같이 치웁니다
  }
  if (!open) {
    const door = bossDoor();
    const top = door.frameHeight - door.frameWidth;
    const light = new THREE.Color(color).multiplyScalar(door.glow);
    const z = -L.halfH - 0.09;   // 문짝(벽 면에서 0.1 들어간 자리)의 바로 앞
    gateSeals.push(addFlat(lobbyGroup, 0, top / 2, z, 0.07, top, 0.01, light, true));            // 문짝 사이의 틈
    gateSeals.push(addFlat(lobbyGroup, 0, 0.03, z, door.width, 0.05, 0.01, light.clone(), true));   // 문 밑의 틈
  }
}

// 보스 문이 지금 열린 모습인지: 파밍 후이고 봉인 해제를 기다리는 중이 아닐 때
function gateOpen() {
  return game.lobbyStage === "after" && !gatePending;
}

// 보스 문의 봉인을 풉니다(파밍 후 로비. 디렉터, 2026-11-23): 문짝이 사라지고 대문의 테두리, 문 앞의 빛, 양옆의 화로가
// 보스 방의 색(자홍)으로 깜빡이며 켜집니다(점등 문법. 탑의 문이 열릴 때와 같은 박자). 빛이 안정되면(약 0.3초) 방의 겉모습을 한 번 다시 그립니다(화로의 빛이 바닥에 닿음).
// 부르는 때: 결산 연출이 끝났을 때(tally.js가 알림), 결산할 것이 없으면 화면이 다 밝아진 뒤 gates.boss.unsealDelay초(updateLobby).
// instant: 연출 없이 바로 열린 상태로(화면을 찍는 도구용)
export function unsealBossGate(instant) {
  if (!built || !gatePending) return;
  gatePending = false;
  gateTimer = -1;
  const look = gateLook;
  look.closed.visible = false;
  look.open.visible = true;
  for (const seal of gateSeals) seal.visible = false;
  const colors = [gateColor("boss"), gateColor("boss")];
  const relight = function () {
    if (built) buildRoomArt(spaceArt(layout()));
  };
  if (instant) {
    setBraziers(true, colors);
    relight();
    return;
  }
  startIgnite(look.glows.map(function (mesh) { return scaleColor(mesh.material); }), { onStable: relight });   // 빛이 안정된 때(약 0.3초)에 바닥의 빛을 다시 그립니다
  igniteBraziers(colors, [0, 0]);
  // (효과음 자리) 점등 시작: 보스 문의 봉인이 풀렸을 때
}

// 탑 입구: 홀 아래쪽(앞쪽 낮은 턱)의 가운데를 튼 내려가는 계단. 위에서 봐도 "아래로 내려간다"가 읽히게 단이 내려갈수록 어둡습니다.
//   판 시작 전: 열림. 계단 양옆의 난간 안쪽 선과 계단 맨 아래가 탑의 첫 바이옴의 조명색으로 빛납니다(문 너머의 빛)
//   파밍 후: 닫힘. 계단 위를 어두운 덮개 두 장이 덮고 자물쇠가 뜹니다
function buildTowerGate(L) {
  const gate = cfg.gates.tower;
  const wall = CONFIG.env.wall;
  const open = game.lobbyStage !== "after";
  const t = tokens();
  const half = gate.w / 2;
  const z0 = L.halfH;                              // 걸을 수 있는 범위의 앞쪽 끝 = 계단이 시작되는 선
  const run = gate.steps * gate.stepDepth;         // 계단 전체의 깊이
  const bottom = -gate.steps * gate.stepDrop;      // 맨 아래 단의 높이
  const flat = function (w, h, color) {
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: color, side: THREE.DoubleSide }));
  };
  // 단: 디딤판(위를 보는 면)과 챌판(단과 단 사이의 세운 면. 카메라 쪽을 봅니다)
  for (let i = 1; i <= gate.steps; i++) {
    const k = cfg.art.stepShades[Math.min(i - 1, cfg.art.stepShades.length - 1)];
    const tread = flat(gate.w, gate.stepDepth, shade(t.floor, k));
    tread.rotation.x = -Math.PI / 2;
    tread.position.set(0, -i * gate.stepDrop, z0 + (i - 0.5) * gate.stepDepth);
    lobbyGroup.add(tread);
    const riser = flat(gate.w, gate.stepDrop, shade(t.floor, k * 0.7));
    riser.position.set(0, -(i - 0.5) * gate.stepDrop, z0 + (i - 1) * gate.stepDepth);
    lobbyGroup.add(riser);
  }
  // 계단 양옆의 벽(바닥 아래로 파인 면)과 난간(앞쪽 턱과 같은 높이의 낮은 벽)
  for (const sx of [-1, 1]) {
    const cheek = flat(run, -bottom, shade(t.wall, wall.sideShade * 0.75));
    cheek.rotation.y = Math.PI / 2;
    cheek.position.set(sx * half, bottom / 2, z0 + run / 2);
    lobbyGroup.add(cheek);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.4, wall.frontHeight, run - wall.thickness), [
      new THREE.MeshBasicMaterial({ color: shade(t.wall, wall.sideShade) }), new THREE.MeshBasicMaterial({ color: shade(t.wall, wall.sideShade) }),
      new THREE.MeshBasicMaterial({ color: shade(t.wall, wall.topShade) }), new THREE.MeshBasicMaterial({ color: shade(t.wall, wall.sideShade) }),
      new THREE.MeshBasicMaterial({ color: shade(t.wall, wall.sideShade) }), new THREE.MeshBasicMaterial({ color: shade(t.wall, wall.sideShade) }),
    ]);
    rail.position.set(sx * (half + 0.2), wall.frontHeight / 2, z0 + wall.thickness + (run - wall.thickness) / 2);
    lobbyGroup.add(rail);
  }
  if (open) {
    // 문 너머의 빛: 계단 맨 아래의 빛나는 면과 난간 안쪽 가장자리의 선
    const light = new THREE.Color(gateColor("tower")).multiplyScalar(CONFIG.env.door.glow);
    const end = flat(gate.w, gate.stepDrop * 1.5, light);
    end.position.set(0, bottom + gate.stepDrop * 0.75, z0 + run);
    markGlow(end);
    lobbyGroup.add(end);
    for (const sx of [-1, 1]) addFlat(lobbyGroup, sx * (half - 0.04), 0.02, z0 + run / 2, 0.08, 0.04, run, light.clone(), true);
  } else {
    // 닫힘: 계단 위를 덮은 어두운 덮개 두 장(가운데에 가는 틈) + 자물쇠
    const lidColor = shade(t.wall, CONFIG.env.door.closedShade);
    for (const sx of [-1, 1]) {
      const lid = flat(half - 0.04, run, lidColor);
      lid.rotation.x = -Math.PI / 2;
      lid.position.set(sx * (half + 0.04) / 2, 0.01, z0 + run / 2);
      lobbyGroup.add(lid);
    }
    const seam = flat(0.08, run, shade(t.wall, CONFIG.env.door.closedShade * 0.5));
    seam.rotation.x = -Math.PI / 2;
    seam.position.set(0, 0.008, z0 + run / 2);
    lobbyGroup.add(seam);
    const icon = makeLockIcon(cfg.colors.labelLocked);
    icon.position.set(0, 0.6, z0 + run / 2);
    lobbyGroup.add(icon);
  }
}

// 바닥, 벽, 외곽 띠, 문틀(탑의 방과 같은 코드)과 문 둘
function spaceArt(L) {
  const gate = cfg.gates.tower;
  return {
    w: L.halfW * 2, h: L.halfH * 2, kind: "lobby", seed: cfg.tileSeed, pillars: [], doorXs: [0],
    lights: facilityLights(), lamps: lampList(L), baseLight: cfg.art.baseLight, emblem: false,
    neck: { halfW: L.neckHalf, depth: cfg.corridor.d },            // 홀 위쪽 가운데의 통로(양옆은 벽 덩어리)
    door: bossDoor(),                                              // 보스 문은 대문 크기
    frontGap: { x0: -gate.w / 2, x1: gate.w / 2 },                 // 앞쪽 턱의 트인 곳(탑 입구)
    bandLines: [{ z: L.hallZ + cfg.divider.z }],                   // 홀을 가로지르는 구획 띠
  };
}

function buildSpace() {
  const L = layout();
  // 보스 문 양옆의 화로: 탑의 문과 같은 규칙입니다. 봉인돼 있는 동안에는 꺼져 있고, 문이 열리면 보스 방의 색으로 켜집니다
  // (파밍 후 로비에 막 들어선 때는 아직 봉인된 모습입니다. unsealBossGate가 깜빡이며 엽니다)
  setBraziers(gateOpen(), [gateColor("boss"), gateColor("boss")]);
  buildRoomArt(spaceArt(L));
  buildBossGate(L);
  buildTowerGate(L);
  // 통로 양옆의 벽 덩어리는 몸이 막힙니다(겉모습은 roomart.js가 만들었습니다)
  walls = [
    { x0: -L.halfW - 1, x1: -L.neckHalf, z0: -L.halfH - 1, z1: L.hallTop },
    { x0: L.neckHalf, x1: L.halfW + 1, z0: -L.halfH - 1, z1: L.hallTop },
  ];
}

// ── 시설 ──
// 시설마다 윤곽이 다릅니다(멀리서도 어느 시설인지 구분되게): 안내판 = 선 돌판, 상인 = 사람과 등 둘, 캐릭터 교체 = 무기가 선 판

// gate: 문이면 true(꼬리표가 탑의 문 팻말과 같은 크기이고, 몸을 막는 일은 방의 벽이 합니다)
function addFacility(id, rect, labelAt, gate = false) {
  facilities.push({ id: id, rect: rect, labelAt: labelAt, gate: gate, label: null, labelKey: "" });
}

// 상인: 상인의 자리(캐릭터는 임시 도형) + 낮고 굵은 진열대 + 진열대 양 끝의 등 둘
function buildMerchant() {
  const me = cfg.facilities.merchant;
  const rect = footprint(me);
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
function buildRack() {
  if (rackGroup) {
    lobbyGroup.remove(rackGroup);
    disposeObject(rackGroup);
  }
  rackGroup = new THREE.Group();
  lobbyGroup.add(rackGroup);
  const art = cfg.art;
  const ch = cfg.facilities.character;
  const rect = footprint(ch);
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

// 안내판: 낮은 받침 위에 선 넓은 돌판. 앞면에 글줄을 나타내는 가는 선 몇 줄이 새겨져 있습니다. E로 게임 설명 창을 엽니다
function buildGuide() {
  const g = cfg.facilities.guide;
  const rect = footprint(g);
  const z = (rect.z0 + rect.z1) / 2;
  const t = tokens();
  const boardW = g.w - 0.3;
  const boardH = 1.3;
  const boardY = g.h + 0.35;                 // 돌판의 아랫면 높이
  addContact(lobbyGroup, rect);
  addBlock(lobbyGroup, g.x, z, g.w, g.h, g.d);                                // 받침
  for (const sx of [-1, 1]) addBlock(lobbyGroup, g.x + sx * (boardW / 2 - 0.15), z, 0.18, 0.35, 0.18, g.h);   // 다리 둘
  addBlock(lobbyGroup, g.x, z, boardW, boardH, 0.16, boardY);                 // 돌판
  const front = z + 0.08 + 0.011;
  const line = shade(t.trim, cfg.art.lineBright);
  addFlat(lobbyGroup, g.x, boardY + boardH - 0.2, front, boardW - 0.5, 0.09, 0.02, line);            // 제목 줄
  for (let i = 0; i < 3; i++) addFlat(lobbyGroup, g.x - (i === 2 ? 0.2 : 0), boardY + boardH - 0.5 - i * 0.24, front, boardW - (i === 2 ? 0.8 : 0.4), 0.05, 0.02, shade(t.trim, 0.75));   // 글줄
  addFacility("guide", rect, { x: g.x, y: cfg.labelHeight, z: z });
}

function buildFacilities() {
  const L = layout();
  buildMerchant();
  buildGuide();
  const rack = buildRack();
  addFacility("character", rack.rect, { x: cfg.facilities.character.x, y: cfg.labelHeight, z: rack.z });
  // 문 둘(겉모습은 buildSpace가 만들었습니다). 쓸 수 있는 범위는 문이 난 벽의 그 자리입니다
  const door = bossDoor();
  const t = CONFIG.env.wall.thickness;
  addFacility("bossGate", { x0: -door.width / 2, x1: door.width / 2, z0: -L.halfH - t, z1: -L.halfH }, { x: 0, y: door.frameHeight - door.frameWidth / 2, z: -L.halfH + 0.05 }, true);   // 꼬리표는 윗틀에 현판처럼
  const half = cfg.gates.tower.w / 2;
  addFacility("towerGate", { x0: -half, x1: half, z0: L.halfH, z1: L.halfH + t }, { x: 0, y: 0.4, z: L.halfH + cfg.gates.tower.steps * cfg.gates.tower.stepDepth + 1.1 }, true);
}

// ── 시설의 상태와 꼬리표 ──

// 시설을 지금 쓸 수 있는지와 꼬리표에 적을 글. { ok 쓸 수 있는지, text 평소의 글, why 쓸 수 없을 때 E를 누르면 띄울 안내 }
function facilityState(id) {
  const after = game.lobbyStage === "after";
  // 문 둘: 꼬리표에 상태(1층 / 잠김, 봉인 / 보스)를 같이 적습니다
  if (id === "towerGate") {
    const gate = cfg.gates.tower;
    if (after) return { ok: false, text: gate.name + " (" + gate.labels.after + ")", why: "탑에는 한 판에 한 번만 들어갑니다. 위쪽의 보스 문으로 가세요" };
    return { ok: true, text: gate.name + " · " + gate.labels.start };
  }
  if (id === "bossGate") {
    const gate = cfg.gates.boss;
    if (!after) return { ok: false, text: gate.name + " (" + gate.labels.start + ")", why: "아직 봉인되어 있습니다. 탑에 다녀오면 열립니다" };
    return { ok: true, text: gate.name + " · " + gate.labels.after };
  }
  const name = cfg.facilities[id].name;
  if (id === "merchant") {
    if (!after) return { ok: false, text: name + " (비활성)", why: "아직 돈이 없습니다. 탑에 다녀오면 열립니다" };
    return { ok: true, text: name };
  }
  if (id === "guide") return { ok: true, text: name };   // 안내판은 언제나 읽을 수 있습니다
  // 캐릭터 교체
  if (after) return { ok: false, text: name + " (잠김)", why: "캐릭터 교체는 판을 시작하기 전에만 할 수 있습니다" };
  return { ok: true, text: name };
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
    if (!f.gate) f.label.scale.multiplyScalar(cfg.labelScale);   // 문 둘의 꼬리표는 탑의 문 팻말과 같은 크기 그대로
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

// 시설과 통로 양옆의 벽 덩어리를 몸으로 뚫고 지나가지 못하게 밀어냅니다(원과 네모의 충돌). 문은 방의 벽에 있어서 따로 막지 않습니다
function pushOut(pos, radius, r) {
  const nx = Math.max(r.x0, Math.min(r.x1, pos.x));   // 네모에서 캐릭터와 가장 가까운 점
  const nz = Math.max(r.z0, Math.min(r.z1, pos.z));
  const dx = pos.x - nx;
  const dz = pos.z - nz;
  const dist = Math.hypot(dx, dz);
  if (dist >= radius) return;
  if (dist > 0.0001) {
    pos.x = nx + (dx / dist) * radius;
    pos.z = nz + (dz / dist) * radius;
  } else {
    pos.z = r.z1 + radius;   // 네모 안에 들어와 있으면 앞쪽(방 안쪽)으로 내보냅니다
  }
}

function blockByFacilities(pos, radius) {
  for (const f of facilities) {
    if (!f.gate) pushOut(pos, radius, f.rect);
  }
  for (const r of walls) pushOut(pos, radius, r);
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

// 자동 환전(디렉터, 2026-11-22: 환전소를 없앰): 파밍이 끝나 로비에 들어서는 순간 가방의 재화가 전부 돈이 됩니다. 돈은 여기서 처음 생깁니다.
// openLobby가 파밍 후의 로비를 열 때 한 번 부릅니다(그전에는 환전소 앞에서 E를 눌러야 했습니다).
// 돈은 여기서 한 번에 다 줍니다. 그 뒤의 결산 연출(tally.js. 2026-11-23)은 보여 주기만 해서, 연출을 건너뛰거나 끊겨도 금액은 같습니다.
// 무기 강화석은 팔리지 않습니다(상인 창에서 쓰거나 팝니다)
function autoExchange() {
  if (game.lobbyStage !== "after" || game.exchanged) return;
  const sold = { counts: Object.assign({}, game.lootKinds), value: game.lootValue };
  if (game.lootValue > 0) game.money += game.lootValue;
  game.exchanged = true;
  // 화면이 다 밝아지면 결산 연출이 시작됩니다(팔 것도 강화석도 없으면 아무 일도 없습니다).
  // 보스 문의 봉인은 결산 연출이 끝난 뒤에 풀립니다. 조작을 잠그는 연출이 없으면 화면이 밝아진 뒤 unsealDelay초에 풀립니다(updateLobby)
  const tallying = startTally(sold, function () { gateTimer = 0; });
  if (gatePending && !tallying) gateTimer = cfg.gates.boss.unsealDelay;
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
    buildRack();   // 거치대의 빛나는 선을 새 캐릭터의 칸으로 옮깁니다
    showToast("캐릭터: " + CONFIG.characters[id].name);
    resume();
  }, { title: "캐릭터 교체", note: "캐릭터를 누르면 그 캐릭터로 바꿉니다. 탑에 들어간 뒤에는 바꿀 수 없습니다", onClose: resume });
}

// 안내판: 게임 설명 창을 엽니다(출구 확인 창과 같은 틀을 씁니다). 글은 CONFIG.lobby.guideText
function useGuide() {
  game.paused = true;
  const text = cfg.guideText;
  const escape = function (value) { return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); };
  let html = "";
  html += "<h1>" + escape(text.title) + "</h1>";
  for (const lineText of text.lines) html += "<p>" + escape(lineText) + "</p>";
  html += '<div class="items">';
  html += '<button class="primary" id="lobbyGuideClose">닫기</button>';
  html += "</div>";
  confirmEl.innerHTML = html;
  document.getElementById("lobbyGuideClose").addEventListener("click", function () {
    closeConfirm();
    resume();
  });
  confirmEl.classList.add("show");
}

function leave() {
  closeConfirm();
  game.paused = false;
  if (exitHandler) exitHandler();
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
  if (nearId === "merchant") useMerchant();
  else if (nearId === "character") useCharacter();
  else if (nearId === "guide") useGuide();
  else if (nearId === "towerGate") leave();      // 판 시작 전에만 열려 있습니다(탑 1층으로)
  else if (nearId === "bossGate") leave();       // 파밍 후에만 열려 있습니다(보스 방으로)
}

// ── 허수아비 ──

// 허수아비의 자리(방의 좌표)
function dummyAt() {
  return { x: cfg.dummy.x, z: layout().hallZ + cfg.dummy.z };
}

function setDummyLabel(text) {
  if (text === dummyText) return;
  if (dummyLabel) {
    lobbyGroup.remove(dummyLabel);
    disposeObject(dummyLabel);
  }
  const at = dummyAt();
  dummyLabel = makeLabel(text, cfg.colors.label, text.length > 7 ? 1.5 : 1);
  dummyLabel.scale.multiplyScalar(cfg.labelScale);
  dummyLabel.position.set(at.x, cfg.dummy.size[1] + 2.1, at.z);   // 데미지 숫자가 뜨는 자리보다 위
  lobbyGroup.add(dummyLabel);
  dummyText = text;
}

// 꼬리표의 글: 초당 피해, 합계, 빈틈 여부(아직 때리지 않았으면 이름만)
function dummyLabelText() {
  const gap = dummy && dummy.gap ? " · 빈틈" : "";
  if (meter.total <= 0) return "허수아비" + gap;
  return "초당 피해 " + Math.round(dummyDps()) + " · 합계 " + Math.round(meter.total) + gap;
}

// 빈틈일 때 허수아비 둘레의 바닥에 켜지는 네모 테두리(흰색 = 때릴 기회). 평소에는 숨겨 둡니다
function buildGapMark() {
  const mark = cfg.dummy.gapMark;
  const at = dummyAt();
  gapMark = makeGapMark(mark.size, mark.line);   // 보스의 빈틈 표시와 같은 모양(enemy.js)
  gapMark.position.set(at.x, 0, at.z);
  gapMark.visible = false;
  lobbyGroup.add(gapMark);
}

// 이번 측정의 초당 피해. 피해의 합 ÷ (첫 타격부터 마지막 타격까지의 시간 + 공격 간격 한 번).
// 공격 간격을 한 번 더하는 이유: N번 때린 시간은 간격 N번인데 첫 타격과 마지막 타격 사이는 N-1번이라, 그대로 나누면 값이 부풀려집니다
function dummyDps() {
  if (meter.total <= 0) return 0;
  return meter.total / (meter.last - meter.first + getAttackInterval());
}

// 도구(tools/capture-lobby.mjs)가 읽는 허수아비의 측정값.
//   openDps, gapDps  빈틈이 아닐 때와 빈틈일 때의 초당 피해(그 상태에서 넣은 피해 ÷ 그 상태로 있던 시간. 빈틈은 0.6초로 짧아서 오래 재야 고릅니다)
//   openHit, gapHit  그 상태에서 한 번 때릴 때의 평균 피해 / openRate, gapRate 그 상태에서 초당 때린 횟수
export function dummyMeter() {
  const rate = function (part) { return part.time > 0 ? part.total / part.time : 0; };
  const perHit = function (part) { return part.hits > 0 ? part.total / part.hits : 0; };
  const hitRate = function (part) { return part.time > 0 ? part.hits / part.time : 0; };
  return {
    total: meter.total, dps: dummyDps(), active: meter.active, text: dummyText, gap: !!(dummy && dummy.gap),
    openDps: rate(meter.open), gapDps: rate(meter.gap), openTime: meter.open.time, gapTime: meter.gap.time,
    openHit: perHit(meter.open), gapHit: perHit(meter.gap), openRate: hitRate(meter.open), gapRate: hitRate(meter.gap),
  };
}

// 매 프레임: 이번 프레임에 깎인 체력을 읽어 측정에 더하고 체력을 도로 채웁니다. dt는 게임 시간(히트 스톱 중에는 0)
function updateDummy(dt) {
  if (!dummy) return;
  flashEnemy(dummy, dt);         // 맞은 순간의 흰 번쩍임
  dummy.bar.visible = false;     // 체력 막대는 보여 주지 않습니다(죽지 않는 표적)
  meter.clock += dt;
  // 이번 프레임의 피해와 시간은 "때릴 때의 상태"(아래에서 빈틈을 바꾸기 전의 상태)에 넣습니다
  const part = dummy.gap ? meter.gap : meter.open;
  const dealt = dummy.maxHp - dummy.hp;
  if (dealt > 0) {
    dummy.hp = dummy.maxHp;
    if (!meter.active) {
      // 새 측정을 시작합니다
      meter.active = true;
      meter.total = 0;
      meter.first = meter.clock;
      for (const each of [meter.open, meter.gap]) {
        each.total = 0;
        each.time = 0;
        each.hits = 0;
      }
    }
    meter.total += dealt;
    meter.last = meter.clock;
    part.total += dealt;
    part.hits += 1;
  }
  if (meter.active) part.time += dt;
  // 한동안 때리지 않으면 측정을 끝냅니다(꼬리표에는 마지막 결과가 남고, 다음 타격부터 새로 잽니다)
  if (meter.active && meter.clock - meter.last > cfg.dummy.resetTime) {
    meter.active = false;
    // 끝난 뒤 기다린 시간은 상태별 초당 피해에서 뺍니다(마지막 타격 뒤의 빈 시간이 섞이지 않게 어림으로 한쪽에서 덜어 냅니다)
  }

  // 빈틈 흉내: 보스처럼 주기마다 빈틈 상태를 켜고 끕니다. 주기의 마지막 부분이 빈틈이고, 길이는 보스의 값(recover) 그대로입니다
  // 때리고 있는 동안에만 돕니다(gapOnlyWhenHit. 디렉터, 2026-11-22: 아무도 안 때리는데 혼자 깜빡인다). 측정이 끝나면 빈틈을 끄고 주기를 처음으로 돌립니다
  let changed = false;
  if (cfg.dummy.bossJudge) {
    const running = meter.active || !cfg.dummy.gapOnlyWhenHit;
    if (running) meter.gapClock += dt;
    else meter.gapClock = 0;
    const cycle = cfg.dummy.gapCycle;
    const inGap = running && (meter.gapClock % cycle) >= cycle - CONFIG.enemy.types.boss.recover;
    if (inGap !== dummy.gap) {
      dummy.gap = inGap;
      if (gapMark) gapMark.visible = inGap;
      changed = true;
    }
  }

  meter.wait -= dt;
  if (changed || (meter.wait <= 0 && meter.total > 0)) {
    if (meter.wait <= 0) meter.wait = cfg.dummy.labelRefresh;
    setDummyLabel(dummyLabelText());
  }
}

// 도구(tools/capture-lobby.mjs)용: 시설과 문 앞에서 E가 닿는 자리, 허수아비를 때리는 자리(방의 좌표)
export function lobbySpots() {
  const L = layout();
  const spots = {};
  for (const id in cfg.facilities) {
    const r = footprint(cfg.facilities[id]);
    spots[id] = { x: (r.x0 + r.x1) / 2, z: r.z1 + 0.9 };
  }
  spots.bossGate = { x: 0, z: -L.halfH + 1.0 };
  spots.towerGate = { x: 0, z: L.halfH - 1.0 };
  const at = dummyAt();
  spots.dummy = { x: at.x - 1.6, z: at.z + 0.4, targetX: at.x, targetZ: at.z };
  return spots;
}

// ── 만들기와 치우기 ──

// 로비를 장면에 놓고 캐릭터를 입구에 세웁니다. game.lobbyStage는 부르는 쪽(run.js)이 먼저 정해 둡니다.
//   handlers.onExit  출구로 나갈 때 부를 함수
export function openLobby(handlers) {
  exitHandler = handlers.onExit;
  closeLobby();
  clearRoom();   // 탑의 방(바닥, 벽, 문, 광원)을 치웁니다

  const L = layout();
  room.halfW = L.halfW;
  room.halfH = L.halfH;
  room.pillars = [];   // 새 배열로 바꿉니다(디버그용 모형이 "방이 바뀌었다"를 이것으로 알아챕니다)
  room.doors = [];
  room.seed = 0;
  // 로비의 팔레트로 바꿉니다. 탑의 바이옴은 적어 두었다가 로비를 닫을 때 되돌립니다(탑과 보스 방의 색은 그대로여야 합니다)
  towerBiome = CONFIG.env.biome;
  CONFIG.env.biome = cfg.biome;
  // 카메라는 파밍과 같습니다(같은 각도와 확대, 캐릭터를 따라가고 가장자리에서 멈춤). 화면 위쪽으로는 보스 문의 문틀까지 담습니다
  frameRoom({ halfW: L.halfW, halfH: L.halfH, topHeight: bossDoor().frameHeight, backEdge: cfg.gates.boss.viewBack });

  // 파밍 후 로비에 방금 들어온 때(아직 환전 전)라면 보스 문은 봉인된 모습으로 시작하고 조금 뒤에 깜빡이며 열립니다.
  // 이미 환전을 마친 로비를 다시 여는 때(도구)는 처음부터 열려 있습니다
  gatePending = game.lobbyStage === "after" && !game.exchanged;
  gateTimer = -1;
  buildSpace();        // 바닥, 벽, 외곽 띠, 통로, 문 둘
  buildFacilities();

  // 허수아비: 적 목록에 넣고(공격이 닿게), 몸으로 뚫지 못하게 방의 기둥 목록에도 넣습니다(room.js의 collide가 봅니다)
  const at = dummyAt();
  dummy = spawnDummy(at.x, at.z, cfg.dummy);
  dummy.bossJudge = cfg.dummy.bossJudge === true;   // 보스 판정 표적(perk.js의 bossFoe가 봅니다)
  dummy.gap = false;
  room.pillars.push({ x: at.x, z: at.z, r: cfg.dummy.radius });
  buildGapMark();
  meter.clock = 0;
  meter.active = false;
  meter.total = 0;
  meter.wait = 0;
  meter.gapClock = 0;
  for (const each of [meter.open, meter.gap]) {
    each.total = 0;
    each.time = 0;
    each.hits = 0;
  }
  dummyText = "";
  setDummyLabel(dummyLabelText());

  // 캐릭터: 판 시작 전에는 홀 아래쪽 가운데, 파밍 후에는 탑 입구(계단 위)
  const spawn = cfg.spawn[game.lobbyStage] || cfg.spawn.start;
  player.position.set(spawn.x, 0, L.hallZ + spawn.z);
  player.visible = true;
  nearId = null;
  built = true;
  autoExchange();      // 파밍 후라면 가방의 재화를 돈으로 바꿉니다
  refreshLabels();
}

// 로비를 장면에서 치웁니다(탑이나 보스 방으로 갈 때). 열려 있던 로비의 창도 닫습니다
export function closeLobby() {
  gatePending = false;   // 봉인 해제를 기다리던 것도 그만둡니다(아래의 cancelTally가 끝남을 알려도 문을 건드리지 않게)
  gateTimer = -1;
  if (built) clearIgnites();
  cancelTally();   // 결산 연출이 돌고 있었다면 끝난 상태로(돈은 이미 받았습니다)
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
  gapMark = null;
  walls = [];
  facilities = [];
  nearId = null;
  built = false;
}

// 매 프레임 호출(로비에서만. dt: 게임 시간. 창이 열려 있거나 히트 스톱 중이면 0):
// 시설을 뚫지 못하게 막고, 쓸 수 있는 거리에 있는 시설을 찾아 꼬리표에 "[E]"를 붙이고, 허수아비의 초당 피해를 잽니다
export function updateLobby(dt) {
  if (!built) return;
  // 보스 문의 봉인 해제를 기다리는 중이면 시간을 셉니다(화면이 다 밝아진 뒤부터)
  if (gateTimer >= 0 && !game.inTransition) {
    gateTimer -= dt;
    if (gateTimer <= 0 && dt > 0) unsealBossGate(false);
  }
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
