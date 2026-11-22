import * as THREE from "three";
import { CONFIG } from "./config.js";
import { disposeObject } from "./utils.js";
import { scene, frameRoom } from "./scene.js";
import { game, room } from "./state.js";
import { showToast } from "./toast.js";
import { coinsText } from "./coins.js";
import { clearRoom, makeLabel } from "./room.js";
import { getAttackInterval } from "./progress.js";
import { player, applyCharacterLook } from "./player.js";
import { spawnDummy, flashEnemy, removeEnemy } from "./enemy.js";
import { openShop, closeShop } from "./shop.js";
import { openCharacterSelect, closeCharacterSelect } from "./character.js";

// ─────────────────────────────────────────────
// 로비(디렉터, 2026-11-22): 판을 시작할 때와 파밍이 끝난 뒤에 들르는 걸어 다니는 공간. 그전의 기지 화면(방 위에 뜨는 창)을 대신합니다.
// 바이옴이 없는 고정 공간이고, 지금은 회색 도형으로만 만든 그레이박스입니다(아트는 다음 단계).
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

// 허수아비와 초당 피해 측정
let dummy = null;         // 허수아비(적 목록에 들어 있는 항목. enemy.js)
let dummyLabel = null;    // 허수아비 위의 꼬리표
let dummyText = "";       // 꼬리표에 지금 적혀 있는 글
// clock 로비에서 흐른 게임 시간 / active 지금 재는 중인지 / total 이번 측정의 피해 합 / first, last 첫 타격과 마지막 타격의 시각 / wait 꼬리표를 다시 쓸 때까지 남은 시간
const meter = { clock: 0, active: false, total: 0, first: 0, last: 0, wait: 0 };

// ── 도형 ──

// 윗면과 옆면의 색이 다른 상자(환경은 "평평한 두 톤"으로 입체를 냅니다). 조명을 받지 않는 재질입니다
function box(w, h, d, topColor, sideColor) {
  const side = new THREE.MeshBasicMaterial({ color: sideColor });
  const top = new THREE.MeshBasicMaterial({ color: topColor });
  // 상자의 여섯 면: 오른쪽, 왼쪽, 위, 아래, 앞, 뒤
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [side, side, top, side, side, side]);
}

// 바닥 위에 놓인 상자를 그룹에 넣습니다. (x, z)는 가운데, 바닥에서 y0 높이부터 h만큼
function addBox(x, z, w, h, d, topColor, sideColor, y0 = 0) {
  const mesh = box(w, h, d, topColor, sideColor);
  mesh.position.set(x, y0 + h / 2, z);
  lobbyGroup.add(mesh);
  return mesh;
}

// 바닥에 깐 평평한 네모(입구와 출구 앞의 표시)
function addMat(x, z, w, d, color) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ color: color }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, 0.006, z);
  lobbyGroup.add(mesh);
}

// 바닥: 회색 판 + 타일 한 칸마다의 격자 선 + 캐릭터의 그림자를 받는 투명한 판
function addFloor(halfW, halfH) {
  const colors = cfg.colors;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(halfW * 2, halfH * 2), new THREE.MeshBasicMaterial({ color: colors.floor }));
  floor.rotation.x = -Math.PI / 2;
  lobbyGroup.add(floor);

  const t = CONFIG.env.tileSize;
  const points = [];
  for (let x = 0; x <= halfW; x += t) {
    for (const sx of x === 0 ? [0] : [x, -x]) points.push(sx, 0.004, -halfH, sx, 0.004, halfH);
  }
  for (let z = 0; z <= halfH; z += t) {
    for (const sz of z === 0 ? [0] : [z, -z]) points.push(-halfW, 0.004, sz, halfW, 0.004, sz);
  }
  const lines = new THREE.BufferGeometry();
  lines.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  lobbyGroup.add(new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: colors.floorLine })));

  // 바닥이 조명을 받지 않는 재질이라 그림자가 지지 않습니다. 그림자만 그리는 투명한 판을 한 장 덧깝니다
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(halfW * 2, halfH * 2), new THREE.ShadowMaterial({ opacity: 0.35 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.01;
  shadow.receiveShadow = true;
  lobbyGroup.add(shadow);
}

// 벽: 탑의 방과 같은 치수(env.wall). 뒤쪽과 좌우는 높게, 앞쪽은 낮은 턱. 뒤쪽 벽은 출구 자리를 비웁니다
function addWalls(halfW, halfH, exitX) {
  const colors = cfg.colors;
  const wall = CONFIG.env.wall;
  const door = CONFIG.env.door;
  const t = wall.thickness;
  const gap = door.width / 2 + door.frameWidth;   // 출구의 가운데에서 문틀 바깥까지
  const left = -halfW - t;
  const right = halfW + t;
  // 뒤쪽 벽: 출구의 왼쪽 토막과 오른쪽 토막
  for (const span of [[left, exitX - gap], [exitX + gap, right]]) {
    const w = span[1] - span[0];
    if (w > 0) addBox((span[0] + span[1]) / 2, -halfH - t / 2, w, wall.height, t, colors.wallTop, colors.wallSide);
  }
  addBox(-halfW - t / 2, 0, t, wall.height, halfH * 2, colors.wallTop, colors.wallSide);
  addBox(halfW + t / 2, 0, t, wall.height, halfH * 2, colors.wallTop, colors.wallSide);
  addBox(0, halfH + t / 2, halfW * 2 + t * 2, wall.frontHeight, t, colors.wallTop, colors.wallSide);
}

// ── 시설 ──
// 임시 도형은 시설마다 윤곽이 다르게 잡았습니다(멀리서도 어느 시설인지 구분되게). 전부 회색 상자입니다

function addFacility(id, rect, labelAt) {
  facilities.push({ id: id, name: cfg.facilities[id].name, rect: rect, labelAt: labelAt, label: null, labelKey: "" });
}

// 벽 앞에 놓이는 시설의 바닥 범위(가운데 x, 가로 w, 깊이 d)
function footprint(f, halfH) {
  const z0 = -halfH + cfg.backGap;
  return { x0: f.x - f.w / 2, x1: f.x + f.w / 2, z0: z0, z1: z0 + f.d };
}

function buildFacilities(halfW, halfH) {
  const colors = cfg.colors;
  const top = colors.facilityTop;
  const side = colors.facilitySide;

  // 환전소: 낮고 넓은 계산대 + 그 위의 작은 상자(저울 자리)
  const ex = cfg.facilities.exchange;
  const exRect = footprint(ex, halfH);
  const exZ = (exRect.z0 + exRect.z1) / 2;
  addBox(ex.x, exZ, ex.w, ex.h, ex.d, top, side);
  addBox(ex.x + ex.w * 0.25, exZ - 0.1, 0.7, 0.5, 0.6, top, side, ex.h);
  addFacility("exchange", exRect, { x: ex.x, y: cfg.labelHeight, z: exZ });

  // 상인: 가판대 + 기둥 둘 + 지붕 판
  const me = cfg.facilities.merchant;
  const meRect = footprint(me, halfH);
  const meZ = (meRect.z0 + meRect.z1) / 2;
  const roofY = 2.2;
  addBox(me.x, meZ, me.w, me.h, me.d, top, side);
  for (const sx of [-1, 1]) addBox(me.x + sx * (me.w / 2 - 0.12), meZ, 0.24, roofY - me.h, 0.24, top, side, me.h);
  addBox(me.x, meZ, me.w + 0.4, 0.2, me.d + 0.4, top, side, roofY);
  addFacility("merchant", meRect, { x: me.x, y: cfg.labelHeight, z: meZ });

  // 캐릭터 교체: 낮은 단 위에 선 판 셋(캐릭터가 서는 자리)
  const ch = cfg.facilities.character;
  const chRect = footprint(ch, halfH);
  const chZ = (chRect.z0 + chRect.z1) / 2;
  addBox(ch.x, chZ, ch.w, ch.h, ch.d, top, side);
  for (const sx of [-1, 0, 1]) addBox(ch.x + sx * (ch.w / 2 - 0.55), chZ, 0.6, 1.7, 0.4, top, side, ch.h);
  addFacility("character", chRect, { x: ch.x, y: cfg.labelHeight, z: chZ });

  // 출구: 뒤쪽 벽에 뚫린 문(탑의 문과 같은 치수). 문틀 + 어두운 문 안쪽 + 문 앞 바닥의 표시
  const exit = cfg.facilities.exit;
  const door = CONFIG.env.door;
  const t = CONFIG.env.wall.thickness;
  const half = door.width / 2;
  const opening = door.frameHeight - door.frameWidth;   // 문이 뚫린 높이
  for (const sx of [-1, 1]) addBox(exit.x + sx * (half + door.frameWidth / 2), -halfH - t / 2, door.frameWidth, door.frameHeight, t, top, side);
  addBox(exit.x, -halfH - t / 2, door.width, door.frameWidth, t, top, side, opening);
  const inside = new THREE.Mesh(new THREE.PlaneGeometry(door.width, opening), new THREE.MeshBasicMaterial({ color: colors.doorInside }));
  inside.position.set(exit.x, opening / 2, -halfH - t + 0.02);
  lobbyGroup.add(inside);
  addMat(exit.x, -halfH + 0.9, door.width, 1.6, colors.mat);
  addFacility("exit", { x0: exit.x - half, x1: exit.x + half, z0: -halfH - t, z1: -halfH }, { x: exit.x, y: door.frameHeight + 0.9, z: -halfH - 0.1 });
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
  scene.background.set(cfg.colors.void);
  // 카메라는 파밍과 같습니다(같은 각도와 확대, 캐릭터를 따라가고 가장자리에서 멈춤). 화면 위쪽으로는 출구의 문틀까지 담습니다
  frameRoom({ halfW: halfW, halfH: halfH, topHeight: CONFIG.env.door.frameHeight });

  addFloor(halfW, halfH);
  addWalls(halfW, halfH, cfg.facilities.exit.x);
  addMat(cfg.entrance.x, halfH - 0.9, 2.6, 1.6, cfg.colors.mat);   // 입구의 바닥 표시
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
  if (!built) return;
  if (dummy) removeEnemy(dummy);   // 이미 치워졌어도(새 판을 시작하며 적을 전부 치운 뒤) 문제없습니다
  dummy = null;
  dummyLabel = null;
  disposeObject(lobbyGroup);
  lobbyGroup.clear();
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
