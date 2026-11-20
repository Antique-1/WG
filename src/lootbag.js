import * as THREE from "three";
import { CONFIG } from "./config.js";
import { camera } from "./scene.js";
import { game, enemies } from "./state.js";
import { hudRects } from "./hudlayout.js";
import { createBag, bagIconHtml } from "./bag.js";

// ─────────────────────────────────────────────
// 파밍 HUD의 가방(디렉터, 2026-11-20): 화면 오른쪽 아래. 탑에서 모은 환금 아이템을 가방의 칸에 보여 줍니다(그전에는 왼쪽 위의 글자 한 줄).
// 가방 그림 자체는 bag.js의 부품이고, 이 파일은 그 부품을 게임 상태에 잇는 일을 합니다.
//
//   1) 개수와 합계   game.lootKinds(종류별 개수)와 game.lootValue(값의 합계 = 쇼핑에서 받을 돈)를 읽어 보여 줍니다
//   2) 획득 연출     주운 자리에서 그 종류의 칸으로 아이콘이 휘어 날아가고, 도착하면 칸이 금색으로 빛나며 숫자가 커졌다 돌아옵니다
//   3) 가림 페이드   캐릭터나 몹이 화면에서 가방 자리에 오면 가방을 흐리게 해서 가리지 않게 합니다
//
// 로직과 연출을 나눕니다: 개수와 값은 줍는 순간 progress.js의 addLoot가 이미 더했습니다(game.lootPickups에 알림만 남깁니다).
// 여기서는 그 알림으로 날아가는 아이콘을 만들고, 가방의 숫자는 "실제 값 - 아직 날아가는 중인 것"으로 보여 줘서 아이콘이 도착할 때 오르게 합니다.
// 연출이 끊겨도(단계가 바뀌거나 너무 많이 주워도) 실제 값은 맞습니다. 값은 CONFIG.hud의 bag, lootFly
// ─────────────────────────────────────────────

const flyCfg = CONFIG.hud.lootFly;
const bagCfg = CONFIG.hud.bag;
const areaEl = document.getElementById("bagArea");
const totalEl = document.getElementById("bagTotal");
const flyLayer = document.getElementById("lootFly");
const bag = createBag(areaEl);
const items = {};   // 종류 id → CONFIG.hud.bagItems의 항목
for (const item of CONFIG.hud.bagItems) items[item.id] = item;

const pool = [];      // 만들어 둔 날아가는 아이콘 요소 { element, kind(지금 그려진 종류) }
const flying = [];    // 지금 날아가는(또는 출발을 기다리는) 것 { slot, kind, value, x0, y0, wait, age }
const point = new THREE.Vector3();
let launchGap = 0;    // 다음 아이콘이 출발하기까지 남은 간격(초). 한꺼번에 주운 것을 stagger초씩 차례로 보냅니다
let opacity = 1;      // 가방의 지금 불투명도(가림 페이드)
let shownTotal = "";

function takeSlot() {
  for (const slot of pool) if (!slot.busy) return slot;
  if (pool.length >= flyCfg.max) return null;
  const element = document.createElement("div");
  element.className = "lootFly";
  flyLayer.appendChild(element);
  const slot = { element: element, kind: "", busy: false };
  pool.push(slot);
  return slot;
}

function release(index) {
  const f = flying[index];
  f.slot.busy = false;
  f.slot.element.style.display = "none";
  flying.splice(index, 1);
}

// 주운 것 하나의 연출을 시작합니다. 그 종류의 칸이 없거나 날릴 자리가 없으면 연출 없이 넘어갑니다(숫자는 바로 오릅니다)
function launch(pickup) {
  if (!bag.has(pickup.kind)) return;
  const slot = takeSlot();
  if (!slot) return;
  // 주운 자리의 화면 좌표. 화면 밖이면(방을 떠나며 한꺼번에 주운 조각 등) 화면 가장자리에서 출발합니다
  point.set(pickup.x, pickup.y, pickup.z).project(camera);
  const w = window.innerWidth;
  const h = window.innerHeight;
  const x0 = Math.max(0, Math.min(w, (point.x + 1) / 2 * w));
  const y0 = Math.max(0, Math.min(h, (1 - point.y) / 2 * h));
  if (slot.kind !== pickup.kind) {
    slot.kind = pickup.kind;
    slot.element.innerHTML = bagIconHtml(items[pickup.kind]);
  }
  slot.busy = true;
  flying.push({ slot: slot, kind: pickup.kind, value: pickup.value, x0: x0, y0: y0, wait: launchGap, age: 0 });
  launchGap += flyCfg.stagger;
}

// 매 프레임 호출(rawDt: 실제로 흐른 시간. playerPosition: 캐릭터의 자리). 카메라가 자리를 잡고 hudlayout.js가 영역을 잰 뒤에 부릅니다
export function updateLootBag(rawDt, playerPosition) {
  const farming = game.phase === "farming";
  areaEl.classList.toggle("show", farming);

  // 새로 주운 것들: 파밍 중이면 날아가는 연출을 만들고, 아니면(판이 끝나며 한꺼번에 주운 것) 연출 없이 비웁니다
  if (game.lootPickups.length > 0) {
    if (farming) for (const pickup of game.lootPickups) launch(pickup);
    game.lootPickups.length = 0;
  }
  if (!farming) {
    while (flying.length > 0) release(0);
    launchGap = 0;
    return;
  }

  // 날아가는 아이콘. 제단 창이 열려 있는 동안(game.paused)에는 멈춰 두었다가, 창을 닫으면 날아갑니다(창에 가려서 안 보이므로)
  const dt = game.paused ? 0 : rawDt;
  launchGap = Math.max(0, launchGap - dt);
  const size = flyCfg.size * window.innerHeight;
  for (let i = flying.length - 1; i >= 0; i--) {
    const f = flying[i];
    let t = 0;
    if (f.wait > 0) f.wait -= dt;
    else {
      f.age += dt;
      t = f.age / flyCfg.time;
    }
    if (t >= 1) {
      bag.arrive(f.kind);   // 도착: 그 칸만 금색으로 빛나고 숫자가 커졌다 돌아옵니다
      release(i);
      continue;
    }
    // 길: 출발점 → 도착점(칸의 한가운데)을 위로 휘는 곡선으로 잇습니다(2차 베지에 곡선. 가운데 조절점을 길의 옆으로 밀어 둔 것).
    // 천천히 떠올라 점점 빨라지며 칸으로 빨려 들어갑니다
    const end = bag.slotCenter(f.kind);
    const e = t * t;
    const dx = end.x - f.x0;
    const dy = end.y - f.y0;
    const dist = Math.hypot(dx, dy);
    // 조절점: 길의 한가운데에서 길과 직각인 방향으로(두 방향 가운데 화면 위쪽으로) 거리의 arc배만큼 밀어 둡니다
    let px = dy / (dist || 1);
    let py = -dx / (dist || 1);
    if (py > 0) { px = -px; py = -py; }
    const cx = f.x0 + dx / 2 + px * dist * flyCfg.arc;
    const cy = f.y0 + dy / 2 + py * dist * flyCfg.arc;
    const x = (1 - e) * (1 - e) * f.x0 + 2 * (1 - e) * e * cx + e * e * end.x;
    const y = (1 - e) * (1 - e) * f.y0 + 2 * (1 - e) * e * cy + e * e * end.y;
    const style = f.slot.element.style;
    style.display = "block";
    style.width = size + "px";
    style.height = size + "px";
    style.transform = "translate(" + (x - size / 2) + "px, " + (y - size / 2) + "px) scale(" + (1 + (flyCfg.endScale - 1) * e) + ")";
  }

  // 가방의 숫자: 실제 값에서 아직 날아가는 중인 것을 뺀 값. 아이콘이 도착하면 그만큼 오릅니다
  const pendingCount = {};
  let pendingValue = 0;
  for (const f of flying) {
    pendingCount[f.kind] = (pendingCount[f.kind] || 0) + 1;
    pendingValue += f.value;
  }
  for (const id in items) bag.setCount(id, (game.lootKinds[id] || 0) - (pendingCount[id] || 0));
  const total = "값 " + (game.lootValue - pendingValue);
  if (total !== shownTotal) {
    shownTotal = total;
    totalEl.textContent = total;
  }

  // 가림 페이드: 캐릭터나 몹의 화면 자리가 감지 영역(가방보다 조금 넓음) 안이면 흐리게, 벗어나면 다시 또렷하게
  let covered = false;
  const zone = hudRects.bagFade;
  if (zone) {
    const inside = function (x, y, z) {
      point.set(x, y, z).project(camera);
      const sx = (point.x + 1) / 2 * window.innerWidth;
      const sy = (1 - point.y) / 2 * window.innerHeight;
      return sx >= zone.left && sx <= zone.right && sy >= zone.top && sy <= zone.bottom;
    };
    covered = inside(playerPosition.x, 1, playerPosition.z);
    for (let i = 0; i < enemies.length && !covered; i++) {
      const e = enemies[i];
      covered = inside(e.group.position.x, e.type.size[1] / 2, e.group.position.z);
    }
  }
  const target = covered ? bagCfg.fadeOpacity : 1;
  if (opacity !== target) {
    const step = (1 - bagCfg.fadeOpacity) / bagCfg.fadeTime * rawDt;
    opacity = opacity < target ? Math.min(target, opacity + step) : Math.max(target, opacity - step);
    areaEl.style.opacity = String(opacity);
  }
}
