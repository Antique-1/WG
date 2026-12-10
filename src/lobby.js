import * as THREE from "three";
import { CONFIG } from "./config.js";
import { disposeObject } from "./utils.js";
import { scene, frameRoom } from "./scene.js";
import { game, room } from "./state.js";
import { markGlow } from "./postfx.js";
import { addOutline } from "./outline.js";
import { applyInk, inkSide, inkContact } from "./ink.js";
import { flameColor, setBraziers, igniteBraziers } from "./lighting.js";
import { startIgnite, clearIgnites, scaleColor } from "./ui/ignite.js";
import { buildRoomArt } from "./roomart.js";
import { clearRoom, makeLabel, makeDoorLook } from "./room.js";
import { makeStairsLook } from "./stairs.js";
import { loadRecords, usable } from "./record.js";
import { getAttackInterval } from "./progress.js";
import { player, applyCharacterLook } from "./player.js";
import { spawnDummy, flashEnemy, removeEnemy, makeGapMark } from "./enemy.js";
import { relicById, startRelics } from "./perk.js";
import { openTimeAltar, openStartRelics, closeShop } from "./shop.js";
import { getModel, releaseModel } from "./models.js";
import { matchGain, pillarKit } from "./envlook.js";
import { openCharacterSelect, closeCharacterSelect } from "./character.js";
import { playSound } from "./sound.js";

// ─────────────────────────────────────────────
// 로비 맵(디렉터, 2026-11-22. 2026-11-24에 쓰임새가 바뀜): 걸어 다니는 고정 공간 하나를 판의 두 곳에서 씁니다.
// 탑 안이 아닌 공간입니다. 겉모습(2026-11-22 로비 아트): "따뜻한 쉼터". 형태, 재질, 빛의 규칙은 탑과 같고 색만 다릅니다.
//   바닥, 벽, 외곽 띠, 문틀, 타일별 조명은 탑의 방과 같은 코드(roomart.js)가 로비 팔레트(CONFIG.env.biomes.lobby)로 그립니다.
//   이 파일은 시설의 형태와 시설의 빛만 그립니다. 빛은 시설에 모읍니다
//   이 맵에 있는 동안에는 CONFIG.env.biome이 "lobby"이고, 닫을 때 탑의 바이옴으로 되돌립니다(보스 방이 로비 색으로 나오지 않게)
//
// 판의 흐름(디렉터, 2026-11-24. 11단계): 시작 로비 → 대문 → 탑 1 ~ 20층 → 정비소 → 대문 → 보스 → 결과. 어느 쪽인지는 game.lobbyStage에 있습니다
//   "start"  시작 로비: 캐릭터 교체와 안내판만 있습니다(상인과 허수아비는 숨깁니다). 대문은 열려 있고 들어가면 탑 1층입니다
//   "after"  정비소(임시: 지금은 그전의 "파밍 후 로비"를 그대로 씁니다. 새 기능은 다음 단계):
//            시간의 제단(시계에 남은 시간으로 퍼크와 유물을 삽니다. 디렉터, 2026-12-10: 그전의 상인 둘을 제단 하나로)과 허수아비가 있고, 캐릭터 교체는 잠깁니다.
//            대문은 들어서고 조금 뒤에 봉인이 풀리고(점등), 들어가면 보스 방입니다. 남은 시간은 오른쪽 아래에 적혀 있습니다(hud.js)
//            (그전에는 들어서는 순간 가방의 재화가 돈이 되는 결산 연출이 있었습니다. 재화와 돈은 2026-11-27에 없앴습니다)
//
// 배치(디렉터, 2026-11-22 세로 축): 위 = 대문(홀 위쪽 가운데의 좁은 통로 끝), 아래 = 닫힌 계단(장식).
//   시설: 아래 줄 = 캐릭터 교체(왼쪽), 안내판(오른쪽) / 위 줄 = 유물 진열대(왼쪽. 시작 로비에만), 허수아비(오른쪽. 정비소에만) / 홀 가운데 = 시간의 제단(정비소에만).
//   좌표: 방 전체(홀 + 통로)의 한가운데가 (0, 0), -z가 위(대문), +z가 아래(계단). CONFIG의 자리는 홀의 좌표라 layout().hallZ를 더합니다
//
// 시설(자리와 크기는 CONFIG.lobby.facilities)과 대문(gates.main). interactRadius 안에 서면 꼬리표가 "[E] 이름"으로 바뀌고 E로 엽니다
//   시간의 제단(timeAltar)  시간으로 퍼크를 뽑고, 가진 퍼크의 등급을 올리고, 유물을 사는 창 하나를 엽니다(shop.js의 openTimeAltar. 디렉터, 2026-12-10). 정비소에만 있습니다.
//                           그전에는 퍼크 상인(merchant)과 유물 상인(relicMerchant) 둘이었습니다(겉모습을 만들던 buildMerchant는 커밋 0c36cc9에 있습니다)
//   캐릭터 교체(character)  캐릭터를 고르는 창을 엽니다(character.js). 시작 로비에서만 쓸 수 있습니다
//   유물 진열대(relicStand) 시작 유물 하나를 고르는 창을 엽니다(shop.js의 openStartRelics. 디렉터, 2026-11-29. D-3단계). 시작 로비에만 있습니다(퍼크 상인의 자리).
//                           꼬리표에 고른 유물의 이름이 붙고, 진열대 위에서 고른 유물의 물건이 빛납니다. 대문에 들어가기 전까지 바꿀 수 있습니다
//   안내판(guide)           게임 설명 창을 엽니다(글은 CONFIG.lobby.guideText. 언제나 쓸 수 있습니다)
//   대문(mainGate)          시작 로비: 탑 1층으로 / 정비소: 보스 방으로. 겉모습과 색(자홍)은 그전의 "보스 문" 그대로입니다(아트 단계에서 다시 정합니다)
//   아래쪽의 계단           그전의 "탑 입구". 지금은 언제나 닫힌 모습(덮개와 자물쇠)의 장식이고 상호작용이 없습니다
//   나가는 일은 run.js가 합니다(openLobby에 넘겨받은 함수 하나. 어디로 가는지는 run.js가 game.lobbyStage로 정합니다)
//
// 허수아비(dummy. 정비소에만): 때려 보며 초당 피해를 확인하는 표적. 이 맵에서는 공격과 구르기를 탑과 똑같이 할 수 있습니다(메인 루프).
//   적 목록에 들어 있는 "죽지 않는 적"이라 공격의 계산이 탑과 같고(enemy.js의 spawnDummy), 깎인 체력을 이 파일이 매 프레임 읽어
//   초당 피해를 꼬리표에 적은 뒤 체력을 도로 채웁니다.
//   보스의 빈틈을 흉내 내 gap 상태를 주기로 켜고 끕니다("적이 빈틈일 때" 조건의 퍼크를 시험해 볼 수 있게. perk.js)
//
// 창이 열려 있는 동안에는 game.paused가 true라서 캐릭터가 멈춥니다(메인 루프가 봅니다).
// 이 맵에는 타이머, 몹, 피격이 없습니다(시계는 멈춰 있습니다). 이 파일은 공간과 시설만 맡고, 단계를 바꾸는 일은 run.js가 합니다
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
let standGroup = null;    // 유물 진열대 위의 물건들(시작 유물을 바꾸면 이것만 다시 그립니다)
let walls = [];           // 몸이 막히는 벽 덩어리(통로 양옆)의 바닥 범위 [{ x0, x1, z0, z1 }]
let gapMark = null;       // 허수아비가 빈틈일 때 켜지는 바닥의 네모 테두리
// 대문의 봉인 해제(디렉터, 2026-11-23. 점등 문법): 정비소에 막 들어섰을 때는 문이 아직 봉인된 모습이고, 조금 뒤에 깜빡이며 열립니다(시작 로비에서는 처음부터 열려 있습니다)
let gatePending = false;  // 봉인이 풀리기를 기다리는 중인지(정비소에 방금 들어온 때)
let gateTimer = -1;       // 봉인이 풀릴 때까지 남은 시간(초). 음수면 세지 않습니다(기다릴 것이 없음). 화면이 다 밝아진 뒤부터 줄어듭니다
let gateLook = null;      // 그동안 들고 있는 문의 두 모습 { closed, open, glows }
let gateSeals = [];       // 봉인된 문짝의 틈에서 새는 빛(봉인이 풀리면 숨깁니다)

// 허수아비와 초당 피해 측정
let dummy = null;         // 허수아비(적 목록에 들어 있는 항목. enemy.js). 정비소에만 있습니다(시작 로비에서는 null)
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

// 두 색(hex)을 화면에 보이는 값 그대로 섞은 색(hex). t = 0이면 a, 1이면 b
function mixHex(a, b, t) {
  const ch = function (shift) { return Math.round(((a >> shift) & 255) * (1 - t) + ((b >> shift) & 255) * t); };
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

// 꼬리표(와 자물쇠)의 색: 그 장소의 팔레트에서 계산합니다(디렉터, 2026-12-04. 그전에는 호박색 로비에 맞춘 고정색 셋이었습니다. 비율은 CONFIG.lobby.colors).
//   kind: "label" 평소 / "active" 가까이 가서 "[E]"가 붙었을 때 / "locked" 잠긴 것(지금은 아래쪽의 닫힌 계단의 자물쇠만). CSS 색 문자열을 돌려줍니다(room.js의 makeLabel이 받는 꼴)
function labelColor(kind) {
  const p = tokens();
  const c = cfg.colors;
  let hex;
  if (kind === "locked") {
    const s = c.lockedShade;
    hex = (Math.round(((p.trim >> 16) & 255) * s) << 16) | (Math.round(((p.trim >> 8) & 255) * s) << 8) | Math.round((p.trim & 255) * s);
  } else {
    hex = mixHex(p.trim, p.flameCore, kind === "active" ? c.activeMix : c.labelMix);
  }
  return "#" + ("00000" + hex.toString(16)).slice(-6);
}

// 시설의 돌 블록: 윗면과 옆면의 색이 다른 상자("평평한 두 톤"). (x, z)는 가운데, 바닥에서 y0 높이부터 h만큼. dim은 색에 곱하는 값(잠긴 시설은 어둡게)
function addBlock(group, x, z, w, h, d, y0 = 0, dim = 1) {
  const art = cfg.art;
  // 옆면은 먹 그림자의 환경 진하기만큼 먹색 쪽으로(2026-11-30. G-3단계. ink.js의 inkSide). 윗면은 그대로
  const side = new THREE.MeshBasicMaterial({ color: inkSide(shade(tokens().wall, art.blockSide * dim)) });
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
  const material = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: inkContact(cfg.art.shadow), depthWrite: false });   // 먹 그림자의 환경 진하기를 따라 진해집니다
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

// 대문의 크기. 탑의 문(env.door)과 다른 값만 CONFIG.lobby.gates.main에 있습니다
function mainDoor() {
  const gate = cfg.gates.main;
  return Object.assign({}, CONFIG.env.door, { width: gate.width, frameWidth: gate.frameWidth, frameHeight: gate.frameHeight });
}

// 문에 비치는 빛의 색. 대문("boss") = 보스 방의 자홍: 시작 로비에서 탑으로 통할 때도 같은 색입니다(디렉터, 2026-11-24: 대문의 겉모습과 색은 그대로 두고 아트 단계에서 다시 정합니다).
// 그 밖("tower") = 탑의 첫 바이옴의 조명색: 아래쪽 계단의 열린 모습에 쓰던 색이고, 계단이 닫힌 장식이 된 지금은 화면에 나오지 않습니다
//   2026-12-10(디렉터): 시작 로비의 대문(탑 1층으로)은 로비 팔레트의 파랑입니다(gates.main.lightBiome). 정비소의 대문(보스로)은 그전처럼 자홍
function gateColor(which) {
  if (which === "boss") {
    const biome = cfg.gates.main.lightBiome ? cfg.gates.main.lightBiome[game.lobbyStage] : null;
    return biome && CONFIG.env.biomes[biome] ? CONFIG.env.biomes[biome].lightColor : CONFIG.colors.roomType.boss;
  }
  return CONFIG.env.biomes[CONFIG.env.biomeOrder[0]].lightColor;
}

// 시설의 바닥 범위. CONFIG의 자리(홀의 좌표: 가운데 x, z, 가로 w, 깊이 d)를 방의 좌표로 옮깁니다
function footprint(f) {
  const z = layout().hallZ + f.z;
  return { x0: f.x - f.w / 2, x1: f.x + f.w / 2, z0: z - f.d / 2, z1: z + f.d / 2 };
}

// 시설이 바닥에 비추는 빛의 자리(타일별 조명의 광원). 정비소: 시간의 제단의 수정 / 시작 로비: 캐릭터 거치대와 유물 진열대의 등(그 시설이 있을 때만 빛도 있습니다)
function facilityLights() {
  const power = cfg.art.lights;
  const lights = [];
  if (game.lobbyStage === "after") {
    // 시간의 제단의 수정(둘레의 바닥을 비춥니다)
    const altar = cfg.facilities.timeAltar;
    const altarRect = footprint(altar);
    lights.push({ x: altar.x, z: (altarRect.z0 + altarRect.z1) / 2, power: power.altar.power, range: power.altar.range });
  } else {
    const ch = cfg.facilities.character;
    const chRect = footprint(ch);
    lights.push({ x: ch.x, z: chRect.z1, power: power.rack.power, range: power.rack.range });
    // 유물 진열대의 등 둘(시작 로비에만)
    const st = cfg.facilities.relicStand;
    const stRect = footprint(st);
    for (const x of lanternXs(st)) lights.push({ x: x, z: stRect.z1 - 0.45, power: power.stand.power, range: power.stand.range });
  }
  return lights;
}

// 상인의 등 둘의 가로 자리(진열대의 양 끝)
function lanternXs(me) {
  return [me.x - me.w / 2 + 0.13, me.x + me.w / 2 - 0.13];
}

// 바닥등의 자리: 홀의 좌우 벽과 앞쪽 턱(아래쪽 계단의 좌우 토막)에만 둡니다. 통로 양옆의 벽, 홀 위쪽 벽, 대문 앞은 비웁니다
function lampList(L) {
  const lamps = [];
  const counts = cfg.lampCounts;
  for (let i = 0; i < counts.side; i++) {
    const z = L.hallTop + (L.halfH - L.hallTop) * (i + 0.5) / counts.side;
    lamps.push({ x: -L.halfW, z: z, fx: 1, fz: 0 });
    lamps.push({ x: L.halfW, z: z, fx: -1, fz: 0 });
  }
  const gateHalf = cfg.gates.stairs.w / 2;
  for (let i = 0; i < counts.frontEach; i++) {
    const x = gateHalf + (L.halfW - gateHalf) * (i + 0.5) / counts.frontEach;
    lamps.push({ x: -x, z: L.halfH, fx: 0, fz: -1 });
    lamps.push({ x: x, z: L.halfH, fx: 0, fz: -1 });
  }
  return lamps;
}

// 대문: 통로 끝의 뒤쪽 벽. 탑의 문과 같은 모습입니다(room.js의 makeDoorLook). 문틀과 양옆의 화로는 roomart.js가 만듭니다.
//   열림: 어두운 통로 + 문틀 안쪽의 빛나는 테두리 + 문 앞 바닥의 빛(시작 로비에서는 처음부터, 정비소에서는 봉인이 풀린 뒤)
//   봉인(정비소에 막 들어선 때): 닫힌 문짝이고, 문짝 사이의 틈과 문 밑으로 빛만 샙니다
function buildMainGate(L) {
  const open = gateOpen();
  const color = gateColor("boss");
  const look = makeDoorLook(0, -L.halfH, color, mainDoor());
  gateLook = null;
  gateSeals = [];
  if (gatePending) {
    // 봉인이 곧 풀립니다: 닫힌 모습을 보여 주되 열린 모습도 들고 있다가 unsealMainGate에서 바꿉니다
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
    const door = mainDoor();
    const top = door.frameHeight - door.frameWidth;
    const light = new THREE.Color(color).multiplyScalar(door.glow);
    const z = -L.halfH - 0.09;   // 문짝(벽 면에서 0.1 들어간 자리)의 바로 앞
    gateSeals.push(addFlat(lobbyGroup, 0, top / 2, z, 0.07, top, 0.01, light, true));            // 문짝 사이의 틈
    gateSeals.push(addFlat(lobbyGroup, 0, 0.03, z, door.width, 0.05, 0.01, light.clone(), true));   // 문 밑의 틈
  }
}

// 대문이 지금 열린 모습인지: 봉인 해제를 기다리는 중(정비소에 막 들어선 때)만 아니면 열려 있습니다
function gateOpen() {
  return !gatePending;
}

// 대문의 봉인을 풉니다(정비소. 디렉터, 2026-11-23): 문짝이 사라지고 대문의 테두리, 문 앞의 빛, 양옆의 화로가
// 보스 방의 색(자홍)으로 깜빡이며 켜집니다(점등 문법. 탑의 문이 열릴 때와 같은 박자). 빛이 안정되면(약 0.3초) 방의 겉모습을 한 번 다시 그립니다(화로의 빛이 바닥에 닿음).
// 부르는 때: 정비소에 들어서서 화면이 다 밝아진 뒤 gates.main.unsealDelay초(updateLobby). 그전에는 결산 연출이 끝났을 때였습니다(2026-11-27에 없앰).
// instant: 연출 없이 바로 열린 상태로(화면을 찍는 도구용)
export function unsealMainGate(instant) {
  if (!built || !gatePending) return;
  gatePending = false;
  gateTimer = -1;
  game.gateUnsealed = true;   // 이번 판에는 다시 봉인된 모습으로 시작하지 않습니다(도구가 정비소를 다시 열 때)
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
  playSound("door_open");   // 대문의 봉인이 풀릴 때도 문이 열리는 소리
}

// 아래쪽의 계단(장식. 디렉터, 2026-11-24): 홀 아래쪽(앞쪽 낮은 턱)의 가운데를 튼 내려가는 계단. 언제나 닫힌 모습입니다:
// 계단 위를 어두운 덮개 두 장이 덮고 자물쇠가 떠 있습니다. 상호작용이 없습니다(시설 목록에 넣지 않습니다. 탑에는 위쪽의 대문으로 들어갑니다).
// (그전에는 "탑 입구"였습니다: 판 시작 전에 열려 있고 E로 탑 1층에 들어갔습니다)
// 계단의 모양은 stairs.js가 만듭니다
function buildStairsDecor(L) {
  const gate = cfg.gates.stairs;
  const run = gate.steps * gate.stepDepth;         // 계단 전체의 깊이
  const look = makeStairsLook({
    x: 0, z0: L.halfH, w: gate.w, steps: gate.steps, stepDepth: gate.stepDepth, stepDrop: gate.stepDrop,
    palette: tokens(), stepShades: cfg.art.stepShades,
    light: new THREE.Color(gateColor("tower")).multiplyScalar(CONFIG.env.door.glow),
  });
  lobbyGroup.add(look.base);
  disposeObject(look.open);      // 열린 모습은 쓰지 않습니다
  lobbyGroup.add(look.closed);
  const icon = makeLockIcon(labelColor("locked"));
  icon.position.set(0, 0.6, L.halfH + run / 2);
  lobbyGroup.add(icon);
}

// 바닥, 벽, 외곽 띠, 문틀(탑의 방과 같은 코드)과 대문, 아래쪽 계단
function spaceArt(L) {
  const gate = cfg.gates.stairs;
  return {
    w: L.halfW * 2, h: L.halfH * 2, kind: "lobby", seed: cfg.tileSeed, pillars: [], doorXs: [0],
    lights: facilityLights(), lamps: lampList(L), baseLight: cfg.art.baseLight, emblem: false,
    neck: { halfW: L.neckHalf, depth: cfg.corridor.d },            // 홀 위쪽 가운데의 통로(양옆은 벽 덩어리)
    door: mainDoor(),                                              // 대문의 크기
    frontGap: { x0: -gate.w / 2, x1: gate.w / 2 },                 // 앞쪽 턱의 트인 곳(아래쪽 계단)
  };
}

function buildSpace() {
  const L = layout();
  // 대문 양옆의 화로: 탑의 문과 같은 규칙입니다. 봉인돼 있는 동안에는 꺼져 있고, 문이 열려 있으면 대문의 색으로 켜져 있습니다
  // (정비소에 막 들어선 때는 아직 봉인된 모습입니다. unsealMainGate가 깜빡이며 엽니다)
  setBraziers(gateOpen(), [gateColor("boss"), gateColor("boss")]);
  buildRoomArt(spaceArt(L));
  buildMainGate(L);
  buildStairsDecor(L);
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

// 시간의 제단(정비소. 디렉터, 2026-12-10): 홀 가운데의 큰 제단 하나. 모델(models.workshopAltar)은 화로 기둥과 같은 재질 둘이라 같은 방식으로 입힙니다:
//   돌(pillar_stone)  = 조명을 받는 툰 재질 + 모델의 그림 + 먹 그림자. 색은 이 장소의 벽색 × 기둥의 밝기(env.pillar.brightness), 그림의 평균 밝기로 나눠 맞춥니다
//   발광(pillar_glow) = 조명을 받지 않는 재질. 이 장소(정비소 팔레트)의 빛의 색(꼭대기의 수정과 홈). 빛 번짐이 걸립니다
// 모델을 못 불렀으면 화로 기둥 모델을 fallbackScale배로 키워 세우고, 그것도 없으면 돌 블록과 빛나는 상자로 대신합니다.
// **모델의 그림은 원본과 같이 쓰는 것이라 lobbyGroup에 넣지 않습니다**(disposeObject가 그림까지 지웁니다): 따로 든 altarGroup을 clearAltar가 도형과 재질만 지웁니다
let altarGroup = null;
function clearAltar() {
  if (!altarGroup) return;
  scene.remove(altarGroup);
  altarGroup.traverse(function (child) {
    if (!child.isMesh) return;
    child.geometry.dispose();
    child.material.dispose();
  });
  altarGroup = null;
}

function buildTimeAltar() {
  const a = cfg.facilities.timeAltar;
  const rect = footprint(a);
  const z = (rect.z0 + rect.z1) / 2;
  const pillar = CONFIG.env.pillar;
  clearAltar();
  addContact(lobbyGroup, rect);
  let copy = getModel(a.model);
  let scale = a.scale || 1;          // 모델을 게임에서 키우는 배율(디렉터, 2026-12-10: 1.4. 모델 파일은 고치지 않습니다)
  if (!copy) {
    copy = getModel(pillar.model);   // 임시: 화로 기둥을 키워서
    scale = a.fallbackScale * (a.scale || 1);
  }
  if (copy) {
    copy.updateMatrixWorld(true);
    const kit = pillarKit();         // 같은 그림(pillar_atlas)의 평균 밝기를 화로 기둥에서 잰 값으로
    const stoneColor = new THREE.Color(shade(tokens().wall, pillar.brightness)).multiplyScalar(matchGain(kit ? kit.mean : pillar.textureMean));
    altarGroup = new THREE.Group();
    copy.traverse(function (child) {
      if (!child.isMesh) return;
      const geometry = child.geometry.clone().applyMatrix4(child.matrixWorld);
      let mesh;
      if (child.material.name === pillar.glowMaterial) {
        mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: glowColor(), side: child.material.side }));
        markGlow(mesh);
      } else {
        const material = new THREE.MeshToonMaterial({ map: child.material.map || null, color: stoneColor, side: child.material.side });
        applyInk(material, "env");
        mesh = new THREE.Mesh(geometry, material);
        mesh.receiveShadow = true;
      }
      altarGroup.add(mesh);
    });
    releaseModel(copy);   // 복사본의 재질만 지웁니다(도형과 그림은 원본의 것)
    altarGroup.scale.setScalar(scale);
    altarGroup.position.set(a.x, 0, z);
    scene.add(altarGroup);
  } else {
    addBlock(lobbyGroup, a.x, z, a.w, a.h, a.d);
    addFlat(lobbyGroup, a.x, a.h + 0.9, z, 1.0, 1.8, 1.0, glowColor(), true);
  }
  addFacility("timeAltar", rect, { x: a.x, y: a.labelHeight, z: z });
}

// 유물 진열대(시작 로비. 임시 도형): 상인이 없는 낮은 진열대 + 양 끝의 등 둘 + 진열대 위에 시작 유물마다 받침과 물건 하나.
// 상인의 진열대와 같은 꼴이라 "여기서 무언가를 고른다"로 읽힙니다. 사람이 없고 물건이 여럿인 것으로 구분합니다
function buildRelicStand() {
  const me = cfg.facilities.relicStand;
  const rect = footprint(me);
  const t = tokens();
  const standZ = rect.z1 - 0.45;
  addContact(lobbyGroup, rect);
  addBlock(lobbyGroup, me.x, standZ, me.w, me.h, 0.9);
  addFlat(lobbyGroup, me.x, me.h - 0.15, rect.z1 + 0.011, me.w - 0.6, 0.06, 0.02, shade(t.trim, cfg.art.lineBright));
  for (const x of lanternXs(me)) {
    addBlock(lobbyGroup, x, standZ, 0.2, 1.05, 0.2, me.h);
    addFlat(lobbyGroup, x, me.h + 1.05 + 0.2, standZ, 0.4, 0.4, 0.4, glowColor(), true);
    addFlat(lobbyGroup, x, me.h + 1.05 + 0.2, standZ + 0.201, 0.18, 0.18, 0.01, t.flameCore, true);
    addFlat(lobbyGroup, x, me.h + 1.05 + 0.401, standZ, 0.18, 0.01, 0.18, t.flameCore, true);
    addBlock(lobbyGroup, x, standZ, 0.52, 0.08, 0.52, me.h + 1.47);
  }
  buildStandItems();
  addFacility("relicStand", rect, { x: me.x, y: cfg.labelHeight, z: (rect.z0 + rect.z1) / 2 });
}

// 진열대 위의 물건들: 시작 유물마다 받침 하나와 물건 하나. 고른 유물의 물건은 빛나고 받침 앞에 빛나는 선이 붙습니다(캐릭터 거치대의 "지금 캐릭터"와 같은 표시).
// 시작 유물을 바꾸면 이 함수만 다시 부릅니다
function buildStandItems() {
  if (standGroup) {
    lobbyGroup.remove(standGroup);
    disposeObject(standGroup);
  }
  standGroup = new THREE.Group();
  lobbyGroup.add(standGroup);
  const me = cfg.facilities.relicStand;
  const rect = footprint(me);
  const t = tokens();
  const standZ = rect.z1 - 0.45;
  const list = startRelics();
  const inner = me.w - 0.9;                 // 등 둘의 안쪽
  const slot = inner / list.length;
  list.forEach(function (relic, index) {
    const x = me.x - inner / 2 + slot * (index + 0.5);
    const on = game.startRelic === relic.id;
    addFlat(standGroup, x, me.h + 0.06, standZ, 0.3, 0.12, 0.34, shade(t.trim, 0.6));                                   // 받침
    addFlat(standGroup, x, me.h + 0.29, standZ, 0.2, 0.34, 0.2, on ? glowColor() : shade(t.trim, 0.9), on);            // 물건(고른 것은 빛납니다)
    if (on) addFlat(standGroup, x, me.h + 0.02, standZ + 0.42, slot - 0.1, 0.04, 0.06, glowColor(), true);             // 고른 칸 앞의 빛나는 선
  });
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

// 캐릭터 교체: 무기 거치대(시작 로비에만 놓입니다. 2026-12-10: 정비소의 잠긴 거치대는 없앴습니다). 캐릭터마다 한 칸(검 / 창 / 쌍검 / 대검).
// 쓸 수 없는 칸(해금하지 않았거나 배포판에서 잠긴 캐릭터)은 비어 있고 어둡습니다. 지금 캐릭터의 칸 앞에는 빛나는 선이 있습니다.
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
  const records = loadRecords();
  const ids = Object.keys(CONFIG.characters);
  const slot = ch.w / ids.length;
  const boardFront = rect.z0 + 0.24;

  addContact(rackGroup, rect);
  addBlock(rackGroup, ch.x, z, ch.w, ch.h, ch.d);                                 // 낮은 단
  addBlock(rackGroup, ch.x, rect.z0 + 0.12, ch.w, 1.6, 0.24, ch.h);               // 뒤에 세운 판
  ids.forEach(function (id, index) {
    const x = ch.x - ch.w / 2 + slot * (index + 0.5);
    const open = usable(records, id);   // 해금됐고 배포판에서 잠기지 않은 캐릭터(2026-12-10)
    // 칸: 판에 파인 면. 해금하지 않은 칸은 더 어둡습니다
    addFlat(rackGroup, x, ch.h + 0.78, boardFront + 0.011, slot - 0.14, 1.4, 0.02, shade(t.wall, art.blockSide * art.insetShade * (open ? 1 : art.lockedShade)));
    if (open) addWeapon(rackGroup, id, x, ch.h, boardFront + 0.16, shade(t.trim, 1.3));
    // 지금 캐릭터의 칸: 단 앞쪽의 빛나는 선
    if (id === game.character) addFlat(rackGroup, x, ch.h + 0.03, rect.z1 - 0.14, slot - 0.2, 0.06, 0.1, glowColor(), true);
  });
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
  if (game.lobbyStage === "after") {
    // 정비소의 시설은 시간의 제단 하나입니다(디렉터, 2026-12-10. 그전에는 퍼크 상인과 유물 상인 둘, 그리고 잠긴 캐릭터 거치대와 안내판도 있었습니다).
    // 허수아비는 시설이 아니라 적 목록의 표적입니다(openLobby가 놓습니다)
    buildTimeAltar();
  } else {
    // 시작 로비: 유물 진열대(퍼크 상인의 자리. 디렉터, 2026-11-29), 안내판, 캐릭터 거치대
    buildRelicStand();
    buildGuide();
    const rack = buildRack();
    addFacility("character", rack.rect, { x: cfg.facilities.character.x, y: cfg.labelHeight, z: rack.z });
  }
  // 대문(겉모습은 buildSpace가 만들었습니다). 쓸 수 있는 범위는 문이 난 벽의 그 자리입니다. 아래쪽의 계단은 장식이라 시설이 아닙니다
  const door = mainDoor();
  const t = CONFIG.env.wall.thickness;
  addFacility("mainGate", { x0: -door.width / 2, x1: door.width / 2, z0: -L.halfH - t, z1: -L.halfH }, { x: 0, y: door.frameHeight - door.frameWidth / 2, z: -L.halfH + 0.05 }, true);   // 꼬리표는 윗틀에 현판처럼
}

// ── 시설의 상태와 꼬리표 ──

// 시설의 꼬리표에 적을 글. { text }
// (놓인 시설은 전부 쓸 수 있습니다. "지금은 쓸 수 없는 시설"(정비소의 잠긴 캐릭터 거치대)과 그 이유의 알림은 2026-12-10에 거치대와 같이 없앴습니다)
function facilityState(id) {
  const after = game.lobbyStage === "after";
  // 대문: 꼬리표에 문 너머의 장소를 같이 적습니다(시작 로비 "대문 · 탑 1층" / 정비소 "대문 · 보스")
  if (id === "mainGate") {
    const gate = cfg.gates.main;
    return { text: gate.name + " · " + gate.labels[after ? "after" : "start"] };
  }
  const name = cfg.facilities[id].name;
  // 시간의 제단(정비소에만), 안내판과 캐릭터 교체(시작 로비에만)는 이름 그대로
  // 유물 진열대(시작 로비에만 놓입니다): 꼬리표에 고른 시작 유물의 이름을 붙입니다
  if (id === "relicStand") {
    const mine = game.startRelic ? relicById(game.startRelic) : null;
    return { text: name + " · " + (mine ? mine.name : "고르지 않음") };
  }
  return { text: name };
}

// 꼬리표를 지금 상태에 맞춥니다(글이나 색이 바뀔 때만 새로 만듭니다). 문 팻말과 같은 스타일입니다(room.js의 makeLabel)
function refreshLabels() {
  for (const f of facilities) {
    const state = facilityState(f.id);
    const near = f.id === nearId;
    const text = near ? "[E] " + state.text : state.text;
    const color = labelColor(near ? "active" : "label");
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

// 시간의 제단: 퍼크 뽑기 / 퍼크 승급 / 유물 구입의 창 하나(shop.js)
function useTimeAltar() {
  game.paused = true;
  openTimeAltar(resume);
}

// 유물 진열대: 시작 유물을 고르는 창. 닫으면 진열대 위의 물건과 꼬리표를 고른 것에 맞춥니다
function useRelicStand() {
  game.paused = true;
  openStartRelics(function () {
    buildStandItems();
    resume();
  });
}

function useCharacter() {
  game.paused = true;
  openCharacterSelect(function (id) {
    game.character = id;
    applyCharacterLook();
    buildRack();   // 거치대의 빛나는 선을 새 캐릭터의 칸으로 옮깁니다(알림 글 "캐릭터: ○○"은 2026-12-04에 없앴습니다: 겉모습, 거치대의 선, 왼쪽 위의 이름이 알립니다)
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
  // (효과음 자리) 시설을 열었을 때
  if (nearId === "timeAltar") useTimeAltar();
  else if (nearId === "relicStand") useRelicStand();
  else if (nearId === "character") useCharacter();
  else if (nearId === "guide") useGuide();
  else if (nearId === "mainGate") leave();       // 대문: 시작 로비에서는 탑 1층으로, 정비소에서는 보스 방으로(어디로 가는지는 run.js가 정합니다)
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
  dummyLabel = makeLabel(text, labelColor("label"), text.length > 7 ? 1.5 : 1);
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

// 시작 로비에서 캐릭터가 나타나는 자리(방의 좌표). 조작 안내(guide.js)가 이 옆에 뜹니다
export function lobbyStartSpot() {
  return { x: cfg.spawn.start.x, z: layout().hallZ + cfg.spawn.start.z };
}

// 도구(tools/capture-lobby.mjs)용: 시설과 대문 앞에서 E가 닿는 자리, 허수아비를 때리는 자리(방의 좌표).
// 자리만 알려 줍니다(상인과 허수아비는 정비소에만 놓이고, stairs는 장식인 아래쪽 계단의 앞입니다)
export function lobbySpots() {
  const L = layout();
  const spots = {};
  for (const id in cfg.facilities) {
    const r = footprint(cfg.facilities[id]);
    spots[id] = { x: (r.x0 + r.x1) / 2, z: r.z1 + 0.9 };
  }
  spots.mainGate = { x: 0, z: -L.halfH + 1.0 };
  spots.stairs = { x: 0, z: L.halfH - 1.0 };
  const at = dummyAt();
  spots.dummy = { x: at.x - 1.6, z: at.z + 0.4, targetX: at.x, targetZ: at.z };
  return spots;
}

// 시작 유물이 창 밖에서 바뀌었을 때(개발자 모드): 진열대 위의 물건을 다시 그립니다. 꼬리표는 updateLobby가 따라갑니다
export function refreshRelicStand() {
  if (built && standGroup) buildStandItems();
}

// 도구용: 지금 놓인 시설들의 꼬리표의 글(쓸 수 있는 거리에 있으면 "[E] "가 붙어 있습니다)
export function lobbyLabels() {
  return facilities.map(function (f) { return f.labelKey.split("|")[0]; });
}

// ── 만들기와 치우기 ──

// 로비 맵을 장면에 놓고 캐릭터를 세웁니다(시작 로비 또는 정비소). game.lobbyStage는 부르는 쪽(run.js)이 먼저 정해 둡니다.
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
  // 팔레트는 로비 맵의 쓰임새마다 다릅니다(디렉터, 2026-12-04): 시작 로비 = 하늘색(lobby), 정비소 = 정비소 팔레트(workshop). cfg.biome에 적어 두면
  // 이 파일의 tokens()와 UI 토큰(ui/tokens.js의 "lobby" 벌)이 같이 따라갑니다
  towerBiome = CONFIG.env.biome;
  cfg.biome = cfg.biomes[game.lobbyStage] || cfg.biomes.start;
  CONFIG.env.biome = cfg.biome;
  // 카메라는 탑과 같습니다(같은 각도와 확대, 캐릭터를 따라가고 가장자리에서 멈춤). 화면 위쪽으로는 대문의 문틀까지 담습니다
  frameRoom({ halfW: L.halfW, halfH: L.halfH, topHeight: mainDoor().frameHeight, backEdge: cfg.gates.main.viewBack });

  // 정비소에 방금 들어온 때라면 대문은 봉인된 모습으로 시작하고, 화면이 다 밝아진 뒤 unsealDelay초에 깜빡이며 열립니다(updateLobby가 셉니다).
  // 시작 로비, 그리고 봉인이 이미 풀린 정비소를 다시 여는 때(도구)는 처음부터 열려 있습니다
  gatePending = game.lobbyStage === "after" && !game.gateUnsealed;
  gateTimer = gatePending ? cfg.gates.main.unsealDelay : -1;
  buildSpace();        // 바닥, 벽, 외곽 띠, 통로, 대문, 아래쪽 계단
  buildFacilities();

  // 허수아비(정비소에만. 디렉터, 2026-11-24: 시작 로비에서는 숨깁니다): 적 목록에 넣고(공격이 닿게), 몸으로 뚫지 못하게 방의 기둥 목록에도 넣습니다(room.js의 collide가 봅니다)
  dummy = null;
  dummyText = "";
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
  if (game.lobbyStage === "after") {
    const at = dummyAt();
    dummy = spawnDummy(at.x, at.z, cfg.dummy);
    dummy.gap = false;
    room.pillars.push({ x: at.x, z: at.z, r: cfg.dummy.radius });
    buildGapMark();
    setDummyLabel(dummyLabelText());
  }

  // 캐릭터: 시작 로비에서는 홀 아래쪽 가운데, 정비소에서는 아래쪽 계단 앞
  const spawn = cfg.spawn[game.lobbyStage] || cfg.spawn.start;
  player.position.set(spawn.x, 0, L.hallZ + spawn.z);
  player.visible = true;
  nearId = null;
  built = true;
  refreshLabels();
}

// 로비의 겉모습만 다시 그립니다("그릴 때 정해지는 색"을 바꿨을 때: 먹 그림자의 환경 진하기를 바꿔 가며 찍는 도구가 씁니다. tools/capture-g3.mjs). 캐릭터의 자리, 대문의 봉인, 허수아비는 그대로 둡니다
// 정비소의 색(디렉터, 2026-12-10): "lobby" 로비와 같은 파랑(기본) / "ivory" 그전의 상아. 개발자 모드의 "정비소 색" 버튼이 바꿉니다.
//   정비소에 있는 중이면 그 자리에서 다시 그립니다(캐릭터의 자리, 대문, 허수아비는 그대로)
export function workshopLookId() {
  for (const id in cfg.workshopLooks) if (cfg.workshopLooks[id].biome === cfg.biomes.after) return id;
  return "lobby";
}
export function workshopLookName() { return cfg.workshopLooks[workshopLookId()].name; }
export function setWorkshopLook(id) {
  if (!cfg.workshopLooks[id]) return false;
  cfg.biomes.after = cfg.workshopLooks[id].biome;
  if (built && game.lobbyStage === "after") {
    cfg.biome = cfg.biomes.after;
    CONFIG.env.biome = cfg.biome;
    repaintLobby();
  }
  return true;
}
export function nextWorkshopLook() {
  const ids = Object.keys(cfg.workshopLooks);
  setWorkshopLook(ids[(ids.indexOf(workshopLookId()) + 1) % ids.length]);
  return workshopLookId();
}

export function repaintLobby() {
  if (!built) return;
  disposeObject(lobbyGroup);
  lobbyGroup.clear();
  clearAltar();
  rackGroup = null;
  standGroup = null;
  gapMark = null;
  dummyLabel = null;
  walls = [];
  facilities = [];
  nearId = null;
  buildSpace();
  buildFacilities();
  if (dummy) {
    buildGapMark();
    dummyText = "";   // 꼬리표를 새로 만들게(같은 글이면 만들지 않고 넘어가므로)
    setDummyLabel(dummyLabelText());
  }
  refreshLabels();
}

// 로비를 장면에서 치웁니다(탑이나 보스 방으로 갈 때). 열려 있던 로비의 창도 닫습니다
export function closeLobby() {
  gatePending = false;   // 봉인 해제를 기다리던 것도 그만둡니다
  gateTimer = -1;
  if (built) clearIgnites();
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
  clearAltar();
  rackGroup = null;
  standGroup = null;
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
  // 대문의 봉인 해제를 기다리는 중이면 시간을 셉니다(화면이 다 밝아진 뒤부터)
  if (gateTimer >= 0 && !game.inTransition) {
    gateTimer -= dt;
    if (gateTimer <= 0 && dt > 0) unsealMainGate(false);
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
