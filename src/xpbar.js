import * as THREE from "three";
import { CONFIG } from "./config.js";
import { hexToCss } from "./utils.js";
import { camera } from "./scene.js";
import { game } from "./state.js";
import { hudRects, hudShown, actorsOver, stepToward } from "./hudlayout.js";
import { orbById, levelAt } from "./xp.js";
import { igniteKeyframes } from "./ui/ignite.js";
import { playSound } from "./sound.js";
import { levelUpFx } from "./vfx.js";

// ─────────────────────────────────────────────
// 경험치 막대 HUD(디렉터, 2026-11-27. B-1단계): 화면 오른쪽 아래. 그전에 가방(bag.js, lootbag.js)이 있던 자리입니다.
//   위: 이번 방에서 오른 레벨 "+N"(아직 3택을 받지 않은 레벨업 수)과 레벨 숫자 "Lv 3"
//   가운데: 경험치 막대(UI 키트의 진행 막대 처방: 어두운 틈 + 가는 선 + 발광선의 채움. 색은 UI 토큰)
//   아래: 그 레벨에서 쌓인 경험치 "12 / 55"
//
//   1) 값          game.xpTotal(이번 판에 얻은 경험치)을 xp.js의 levelAt으로 레벨과 채움으로 바꿔 보여 줍니다
//   2) 획득 연출   주운 자리에서 막대의 채움 끝으로 구슬 아이콘이 휘어 날아가고, 도착하면 막대가 차며 테두리가 금색으로 짧게 빛납니다
//   3) 레벨업      보이는 레벨이 오르면 레벨 숫자가 깜빡이며 금색으로 켜집니다(점등 문법. ui/ignite.js. "얻었다"의 신호).
//                  받을 3택이 남아 있는 동안 금색이고, 방을 끝내고 3택을 다 고르면 원래 색으로 돌아갑니다
//   4) 가림 페이드 캐릭터나 몹이 화면에서 막대 자리에 오면 흐리게 해서 가리지 않게 합니다
//
// 로직과 연출을 나눕니다: 경험치와 레벨은 줍는 순간 progress.js의 addXp가 이미 올렸습니다(game.xpPickups에 알림만 남깁니다).
// 여기서는 그 알림으로 날아가는 아이콘을 만들고, 막대는 "실제 값 - 아직 날아가는 중인 것"으로 보여 줘서 아이콘이 도착할 때 차게 합니다.
// 연출이 끊겨도(단계가 바뀌거나 너무 많이 주워도) 실제 값은 맞습니다. 3택이 몇 번 뜨는지는 이 파일이 아니라 floor.js가 실제 값으로 정합니다.
// 퍼크 3택 창과 제단 창 위에도 보입니다(index.html에서 그 창들보다 뒤에 있습니다). 값은 CONFIG.hud의 xpBar, xpFly
// ─────────────────────────────────────────────

const flyCfg = CONFIG.hud.xpFly;
const barCfg = CONFIG.hud.xpBar;
const areaEl = document.getElementById("xpArea");
const levelEl = document.getElementById("xpLevel");
const gainEl = document.getElementById("xpGain");
const barEl = document.getElementById("xpBar");
const fillEl = document.getElementById("xpFill");
const textEl = document.getElementById("xpText");
const flyLayer = document.getElementById("xpFly");
const gold = hexToCss(CONFIG.colors.reward);

// 레벨 숫자가 금색으로 깜빡이며 켜지는 곡선(점등 문법. 퍼크 카드의 네온과 같은 박자. 스타일은 index.html의 #xpLevel.ignite)
igniteKeyframes("xpLevelIgnite", function (value) { return "color: color-mix(in srgb, var(--gold) " + Math.round(value * 100) + "%, var(--ui-ink))"; });

const pool = [];      // 만들어 둔 날아가는 아이콘 요소 { element, kind(지금 그려진 구슬), busy }
const flying = [];    // 지금 날아가는(또는 출발을 기다리는) 것 { slot, value, x0, y0, wait, age, size }
const point = new THREE.Vector3();
let launchGap = 0;    // 다음 아이콘이 출발하기까지 남은 간격(초). 한꺼번에 주운 것을 stagger초씩 차례로 보냅니다
let opacity = 1;      // 막대의 지금 불투명도(가림 페이드)
let shownLevel = 1;   // 화면에 보이는 레벨(아이콘이 도착할 때 따라옵니다)
let shownText = "";
let shownGain = "";
let shownFill = -1;

// 구슬의 임시 아이콘: 마름모(탑에 떨어지는 구슬이 팔면체라 위에서 본 모양). 색은 보상의 금색
const ICON = "<svg viewBox='0 0 24 24'><polygon points='12,2 21,12 12,22 3,12' fill='" + gold + "'/>" +
  "<polygon points='12,2 15.5,12 12,22 8.5,12' fill='#fff' fill-opacity='0.35'/></svg>";

function takeSlot() {
  for (const slot of pool) if (!slot.busy) return slot;
  if (pool.length >= flyCfg.max) return null;
  const element = document.createElement("div");
  element.className = "xpFly";
  element.innerHTML = ICON;
  flyLayer.appendChild(element);
  const slot = { element: element, busy: false };
  pool.push(slot);
  return slot;
}

function release(index) {
  const f = flying[index];
  f.slot.busy = false;
  f.slot.element.style.display = "none";
  flying.splice(index, 1);
}

// 날아가는 길 위의 한 점. (x0, y0) 출발점 → (x1, y1) 도착점, t: 진행(0 ~ 1). 돌려주는 것: { x, y, scale 그때의 크기 배수 }
// 위로 휘는 곡선입니다(2차 베지에 곡선. 가운데 조절점을 길의 옆으로 밀어 둔 것). 천천히 떠올라 점점 빨라지며 도착점으로 빨려 들어갑니다.
// 유물이 HUD의 유물 줄로 날아갈 때도 이 길을 씁니다(relicbar.js)
export function flightPoint(x0, y0, x1, y1, t) {
  const e = t * t;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dist = Math.hypot(dx, dy);
  // 조절점: 길의 한가운데에서 길과 직각인 방향으로(두 방향 가운데 화면 위쪽으로) 거리의 arc배만큼 밀어 둡니다
  let px = dy / (dist || 1);
  let py = -dx / (dist || 1);
  if (py > 0) { px = -px; py = -py; }
  const cx = x0 + dx / 2 + px * dist * flyCfg.arc;
  const cy = y0 + dy / 2 + py * dist * flyCfg.arc;
  return {
    x: (1 - e) * (1 - e) * x0 + 2 * (1 - e) * e * cx + e * e * x1,
    y: (1 - e) * (1 - e) * y0 + 2 * (1 - e) * e * cy + e * e * y1,
    scale: 1 + (flyCfg.endScale - 1) * e,
  };
}

// 주운 구슬 하나의 연출을 시작합니다. 날릴 자리가 없으면 연출 없이 넘어갑니다(막대는 바로 찹니다)
function launch(pickup) {
  const slot = takeSlot();
  if (!slot) return;
  // 주운 자리의 화면 좌표. 화면 밖이면 화면 가장자리에서 출발합니다
  point.set(pickup.x, pickup.y, pickup.z).project(camera);
  const w = window.innerWidth;
  const h = window.innerHeight;
  const x0 = Math.max(0, Math.min(w, (point.x + 1) / 2 * w));
  const y0 = Math.max(0, Math.min(h, (1 - point.y) / 2 * h));
  const orb = orbById(pickup.kind);
  slot.busy = true;
  flying.push({ slot: slot, value: pickup.value, x0: x0, y0: y0, wait: launchGap, age: 0, size: flyCfg.size * (orb ? orb.scale / 0.8 : 1) });
  launchGap += flyCfg.stagger;
}

// 구슬이 도착한 순간: 막대의 테두리가 금색으로 짧게 빛납니다
function arrive() {
  barEl.animate([{ borderColor: gold, offset: 0 }], { duration: barCfg.glowTime * 1000, easing: "ease-out" });
}

// 매 프레임 호출(rawDt: 실제로 흐른 시간. playerPosition: 캐릭터의 자리). 카메라가 자리를 잡고 hudlayout.js가 영역을 잰 뒤에 부릅니다
export function updateXpBar(rawDt, playerPosition) {
  const shown = hudShown("xp");   // 탑 안에서만 보입니다(어느 단계에 보이는지는 hudlayout.js의 표)
  areaEl.classList.toggle("show", shown);

  // 새로 주운 구슬들: 보이는 동안이면 날아가는 연출을 만들고, 아니면 연출 없이 비웁니다
  if (game.xpPickups.length > 0) {
    if (shown) for (const pickup of game.xpPickups) launch(pickup);
    game.xpPickups.length = 0;
  }
  if (!shown) {
    while (flying.length > 0) release(0);
    launchGap = 0;
    shownLevel = game.level;
    return;
  }

  // 날아가는 아이콘. 창이 열려 있어도(퍼크 3택) 계속 날아갑니다: 막대가 그 창 위에 보이기 때문입니다
  launchGap = Math.max(0, launchGap - rawDt);
  const rect = hudRects.xpBar;
  for (let i = flying.length - 1; i >= 0; i--) {
    const f = flying[i];
    let t = 0;
    if (f.wait > 0) f.wait -= rawDt;
    else {
      f.age += rawDt;
      t = f.age / flyCfg.time;
    }
    if (t >= 1 || !rect) {
      arrive();
      release(i);
      continue;
    }
    // 길: 출발점 → 도착점(막대의 채움 끝)을 위로 휘는 곡선으로
    const endX = rect.left + (rect.right - rect.left) * Math.max(0, shownFill);
    const endY = (rect.top + rect.bottom) / 2;
    const at = flightPoint(f.x0, f.y0, endX, endY, t);
    const size = f.size * window.innerHeight;
    const style = f.slot.element.style;
    style.display = "block";
    style.width = size + "px";
    style.height = size + "px";
    style.transform = "translate(" + (at.x - size / 2) + "px, " + (at.y - size / 2) + "px) scale(" + at.scale + ")";
  }

  // 보이는 값: 실제 경험치에서 아직 날아가는 중인 것을 뺀 값. 아이콘이 도착하면 그만큼 오릅니다
  let pending = 0;
  for (const f of flying) pending += f.value;
  const now = levelAt(game.xpTotal - pending);
  const fill = now.xp / now.need;
  if (fill !== shownFill) {
    shownFill = fill;
    fillEl.style.width = (fill * 100).toFixed(1) + "%";
  }
  const text = now.xp + " / " + now.need;
  if (text !== shownText) {
    shownText = text;
    textEl.textContent = text;
  }

  // 레벨 숫자: 보이는 레벨이 오르면 점등합니다. 받을 3택이 남아 있는 동안(보이는 레벨 > 3택을 준 레벨) 금색으로 켜져 있습니다
  if (now.level !== shownLevel) {
    const up = now.level > shownLevel;
    shownLevel = now.level;
    levelEl.textContent = "Lv " + now.level;
    if (up) {
      levelEl.classList.remove("ignite");
      void levelEl.offsetWidth;   // 애니메이션을 처음부터 다시 틀게 합니다
      levelEl.classList.add("ignite");
      playSound("levelup");
      levelUpFx();   // 캐릭터 자리의 금색 빛 기둥(vfx.js)
    }
  } else if (levelEl.textContent === "") {
    levelEl.textContent = "Lv " + now.level;
  }
  const waiting = Math.max(0, now.level - game.levelPaid);   // 아직 3택을 받지 않은 레벨업 수
  if (waiting === 0) levelEl.classList.remove("ignite");
  const gain = waiting > 0 ? "+" + waiting : "";
  if (gain !== shownGain) {
    shownGain = gain;
    gainEl.textContent = gain;
  }

  // 가림 페이드: 캐릭터나 몹의 화면 자리가 감지 영역(막대보다 조금 넓음) 안이면 흐리게, 벗어나면 다시 또렷하게.
  // 퍼크 3택을 고르는 동안에는 흐리게 하지 않습니다(캐릭터가 멈춰 있고 막대의 "+N"을 봐야 합니다)
  const target = !game.picking && actorsOver(hudRects.xpFade, playerPosition) ? barCfg.fadeOpacity : 1;
  if (opacity !== target) {
    opacity = stepToward(opacity, target, (1 - barCfg.fadeOpacity) / barCfg.fadeTime * rawDt);
    areaEl.style.opacity = String(opacity);
  }
}
