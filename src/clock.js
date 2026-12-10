import { CONFIG } from "./config.js";
import { game } from "./state.js";
import { hudShown } from "./hudlayout.js";

// ─────────────────────────────────────────────
// 원형 시계(디렉터, 2026-11-20): 침식 타이머를 화면 위쪽 가운데에 원으로 보여 줍니다(그전에는 왼쪽 위의 막대와 글자).
// 맞으면 시간이 깎이는 게임이라 타이머가 체력 막대 구실을 합니다. 그래서 가장 잘 보이는 자리에 크게 둡니다.
//
//   남은 시간의 고리  12시에서부터 시계 방향으로 깎여 나갑니다(래디얼 타이머). 가운데에 남은 시간 "2:14", 아래에 층수 "12 / 20"(지금 층 / 탑의 마지막 층. 디렉터, 2026-11-24. 그전 "12F")
//   맞았을 때         시계 전체가 잠깐 번쩍이고, 깎인 만큼의 고리 조각이 떨어져 나가며 사라지고, 옆에 "-4s"가 떠오릅니다
//   위기 상태         남은 시간이 CONFIG.hud.timerDangerSeconds 이하면 테두리가 위험색으로 바뀌어 맥동합니다(스타일은 index.html의 #clock.danger)
//   침식된 칸 위      플레이어가 침식된 바닥 칸 위에 서 있는 동안(game.onErosion. erosion.js) 고리와 테두리가 보라로 빠르게 맥동합니다(#clock.eroding).
//                     맞았을 때의 연출(번쩍임, 조각, "-15s")은 쓰지 않습니다: 피격이 아니라 지형이라서(디렉터, 2026-11-27)
//   시계가 멈춘 동안  퍼크 "시간 동결"의 정지 시간이 남아 있는 동안(game.freeze) 고리가 무채색으로 바뀌고 맥동이 멈추며, 숫자 아래에 남은 정지 시간이 뜹니다(#clock.frozen).
//                     색을 쓰지 않는 이유: 보라 = 위험, 금 = 보상, 바이옴 조명색 = 평소. "멈춤"은 색이 빠진 상태로 알립니다(2026-11-28)
//
// 그리는 방법: SVG 하나에 판 → 빈 고리 → 남은 시간 고리 → 떨어지는 조각 → 테두리 순서로 쌓습니다.
// 남은 시간 고리는 "가득 찬 고리"를 그려 놓고 부채꼴 마스크로 잘라서 보여 줍니다. 그래서 고리를 그림 파일(CONFIG.hud.clock.fillImage)로
// 바꿔도 깎이는 동작은 그대로입니다. 그림이 없으면(null) 코드로 그린 임시 도형이 나옵니다.
// 맞았다는 사실은 player.js가 game.hitLossSeq를 올려서 알립니다. 이 파일은 상태를 읽어서 그리기만 합니다
// ─────────────────────────────────────────────

const cfg = CONFIG.hud.clock;
const areaEl = document.getElementById("clockArea");
const clockEl = document.getElementById("clock");
const svg = document.getElementById("clockSvg");
const numberEl = document.getElementById("clockNumber");
const floorEl = document.getElementById("clockFloor");
const flashEl = document.getElementById("clockFlash");
const lossEl = document.getElementById("clockLoss");
const frozenEl = document.getElementById("clockFrozen");

// 시계 모양(디렉터, 2026-12-10. 남은 일 7번. 비교 중): CONFIG.hud.clock.looks의 하나. 개발자 모드의 "시계 모양" 버튼이 setClockLook으로 바꿉니다.
//   지금            코드로 그린 판 + 굵은 고리 + 테두리의 선(그전 그대로)
//   석판 틀         테두리의 선 대신 석판의 고리(구운 그림. 퍼크 카드의 석판 질감). 판, 눈금, 굵은 고리는 그대로
//   석판 틀 + 네온  석판 틀이 넓어지고 그 홈 안에 남은 시간 고리가 가는 네온관(번짐 + 관 + 심지)으로 들어갑니다
// 숫자는 어느 모양에서나 글꼴 그대로이고, 위기·피격·침식·정지의 변화는 같은 스타일(색과 빛)이 맡습니다: 모양은 "어디에 무엇을 그리는지"만 바꿉니다
let lookId = cfg.looks[cfg.look] ? cfg.look : "now";
let look = cfg.looks[lookId];

// SVG 안의 좌표는 0 ~ 100(가운데 50)입니다
let RING_R = 37;          // 고리의 반지름(선의 가운데). 모양마다 다릅니다(build가 맞춥니다)
let RING_W = 11;          // 고리의 굵기
// 부채꼴 마스크: 반지름 25의 원을 굵기 50의 선으로 그리면 원판 전체(반지름 0 ~ 50)를 덮습니다.
// 그 선을 점선(dash)으로 일부만 그리면 부채꼴이 됩니다. 선은 3시에서 시작하므로 -90도 돌려 12시에서 시작하게 합니다
const WEDGE_R = 25;
const WEDGE_LEN = 2 * Math.PI * WEDGE_R;   // 한 바퀴의 길이
const CHIP_COUNT = 3;     // 한꺼번에 떨어질 수 있는 조각의 수(맞은 뒤 무적 시간이 있어 보통 하나면 충분합니다)

function wedgeMask(id) {
  return '<mask id="' + id + '" maskUnits="userSpaceOnUse" x="-50" y="-50" width="200" height="200">' +
    '<circle cx="50" cy="50" r="' + WEDGE_R + '" fill="none" stroke="#fff" stroke-width="' + (WEDGE_R * 2) + '" transform="rotate(-90 50 50)"/></mask>';
}

// 가득 찬 고리 하나. 그림 파일이 있으면 그 그림, 네온 모양이면 네온관 세 겹(번짐 → 관 → 심지), 그 밖에는 굵은 원
function fullRing() {
  if (cfg.fillImage) return '<image href="' + cfg.fillImage + '" x="0" y="0" width="100" height="100"/>';
  const ring = function (name, width, more) {
    return '<circle' + (name ? ' class="' + name + '"' : "") + ' cx="50" cy="50" r="' + RING_R + '" stroke-width="' + width + '"' + (more || "") + "/>";
  };
  if (look.neon) return ring("neonGlow", RING_W * 2.6, ' filter="url(#clockNeonBlur)"') + ring("neonTube", RING_W) + ring("neonCore", RING_W * 0.38);
  return ring("", RING_W);
}

function build() {
  RING_R = look.ringR || 37;
  RING_W = look.ringW || 11;
  const stone = !!look.image;                       // 석판 틀이 있는 모양
  const rim = stone ? look.bezel.inner : 48;        // 판의 가장자리 = 테두리의 선의 자리(석판 틀이 있으면 그 안쪽 가장자리)
  let html = "<defs>" + wedgeMask("clockWedge");
  for (let i = 0; i < CHIP_COUNT; i++) html += wedgeMask("clockChipMask" + i);
  html += '<filter id="clockNeonBlur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="1.5"/></filter>';
  html += "</defs>";
  // 판: 그림이 있으면 그 그림, 없으면 어두운 원판
  html += cfg.faceImage
    ? '<image href="' + cfg.faceImage + '" x="0" y="0" width="100" height="100"/>'
    : '<circle class="clockFace" cx="50" cy="50" r="' + rim + '"/>';
  if (!cfg.faceImage) {
    // 판의 무늬(UI 키트의 시계 판. 맵의 가운데 문양과 같은 문법): 안쪽의 가는 고리와 12등분 눈금. 3, 6, 9, 12시의 눈금은 조금 깁니다
    const inner = look.neon ? rim - 1.5 : RING_R - RING_W / 2;   // 눈금의 바깥 끝: 굵은 고리의 안쪽 가장자리(네온 모양은 고리가 틀 안에 있어서 판의 가장자리)
    html += '<circle class="clockInner" cx="50" cy="50" r="' + (inner - 6.5) + '"/>';
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      const r0 = inner - (i % 3 === 0 ? 5 : 3.2);
      const r1 = inner - 0.8;
      html += '<line class="clockTick" x1="' + (50 + Math.sin(a) * r0).toFixed(2) + '" y1="' + (50 - Math.cos(a) * r0).toFixed(2) +
        '" x2="' + (50 + Math.sin(a) * r1).toFixed(2) + '" y2="' + (50 - Math.cos(a) * r1).toFixed(2) + '"/>';
    }
  }
  // 석판 틀(구운 그림. tools/bake-stone.mjs ui): 판 위, 고리 아래. 네온은 이 그림의 홈 위에 그려집니다
  if (stone) html += '<image class="clockStone" href="' + import.meta.env.BASE_URL + look.image + '" x="0" y="0" width="100" height="100"/>';
  html += '<circle class="clockTrack" cx="50" cy="50" r="' + RING_R + '" stroke-width="' + RING_W + '"/>';
  html += '<g class="clockFill" mask="url(#clockWedge)">' + fullRing() + "</g>";
  for (let i = 0; i < CHIP_COUNT; i++) html += '<g class="clockChip" mask="url(#clockChipMask' + i + ')">' + fullRing() + "</g>";
  html += '<circle class="clockBorder" cx="50" cy="50" r="' + rim + '"/>';
  svg.innerHTML = html;
  for (const id of Object.keys(cfg.looks)) clockEl.classList.toggle("look-" + id, id === lookId);
}
build();

let wedgeArc = null;
const chips = [];   // { group, arc, age(-1이면 쉬는 중), dirX, dirY }
// build가 SVG를 새로 채운 뒤에 그 안의 요소들을 다시 잡습니다
function grab() {
  wedgeArc = svg.querySelector("#clockWedge circle");
  chips.length = 0;
  for (let i = 0; i < CHIP_COUNT; i++) {
    chips.push({ group: svg.querySelectorAll(".clockChip")[i], arc: svg.querySelector("#clockChipMask" + i + " circle"), age: -1, dirX: 0, dirY: 0 });
  }
}
grab();

export function clockLookId() { return lookId; }
export function clockLookName() { return look.name; }
// 시계 모양을 바꿉니다(개발자 모드, 도구). 남은 시간과 상태는 다음 프레임에 그대로 다시 그려집니다
export function setClockLook(id) {
  if (!cfg.looks[id]) return false;
  lookId = id;
  look = cfg.looks[id];
  build();
  grab();
  shownRatio = -1;
  return true;
}
export function nextClockLook() {
  const ids = Object.keys(cfg.looks);
  setClockLook(ids[(ids.indexOf(lookId) + 1) % ids.length]);
  return lookId;
}

// 부채꼴 마스크를 "12시에서 시계 방향으로 from ~ to 구간"(0 ~ 1)만 보이게 맞춥니다
function setWedge(arc, from, to) {
  arc.setAttribute("stroke-dasharray", Math.max(0, to - from) * WEDGE_LEN + " " + WEDGE_LEN);
  arc.setAttribute("stroke-dashoffset", String(-from * WEDGE_LEN));
}

// 초를 "분:초"로 바꿉니다. 올림을 써서 시간이 조금이라도 남아 있으면 0:00으로 보이지 않게 합니다
function formatTime(seconds) {
  const total = Math.ceil(seconds);
  return Math.floor(total / 60) + ":" + String(total % 60).padStart(2, "0");
}

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

let lastSeq = 0;        // 마지막으로 본 game.hitLossSeq
let lastRatio = 1;      // 앞 프레임의 남은 시간 비율(맞기 직전의 값으로 씁니다)
let flashLeft = 0;      // 번쩍임이 남은 시간(초)
let shownRatio = -1;    // 화면에 그려 둔 비율(바뀔 때만 다시 그립니다)

// 맞았을 때의 연출: 번쩍임, 떨어지는 조각, "-4s"
function startHit(before, after, lost) {
  flashLeft = cfg.flashTime;
  flashEl.style.opacity = "1";

  // 깎인 구간: 고리는 시계 방향으로 깎이므로 남은 구간은 (1 - 비율) ~ 1입니다. 방금 사라진 구간은 (1 - before) ~ (1 - after)
  if (before > after) {
    const chip = chips.find(function (c) { return c.age < 0; }) || chips[0];
    setWedge(chip.arc, 1 - before, 1 - after);
    // 조각이 밀려나는 방향: 그 구간의 한가운데에서 바깥쪽(12시 = 위, 시계 방향)
    const mid = (1 - (before + after) / 2) * Math.PI * 2;
    chip.dirX = Math.sin(mid);
    chip.dirY = -Math.cos(mid);
    chip.age = 0;
    chip.group.style.display = "block";
  }

  // "-4s": 딱 떨어지지 않으면 소수 첫째 자리까지
  const rounded = Math.round(lost * 10) / 10;
  const text = document.createElement("div");
  text.className = "clockLossText";
  text.textContent = "-" + (Number.isInteger(rounded) ? rounded : rounded.toFixed(1)) + "s";
  text.addEventListener("animationend", function () { text.remove(); });
  lossEl.appendChild(text);
}

// 매 프레임 호출(rawDt: 히트 스톱 중에도 흐르는 실제 시간)
export function updateClock(rawDt) {
  // 로비 맵(시작 로비, 정비소)에서는 시계가 멈춰 있으므로 통째로 숨깁니다(어느 단계에 보이는지는 hudlayout.js의 표). 그 자리에는 장소의 이름과 다음 목적지가 나옵니다(hud.js)
  areaEl.classList.toggle("hide", !hudShown("clock"));
  const inBoss = game.phase === "boss";
  const playing = game.phase === "farming" || inBoss || game.phase === "ending";
  // 보스 방에서 실패하는 연출 동안에도 배지는 "보스"로 둡니다(game.failedIn. 단계가 "ending"으로 바뀌어 있습니다)
  const bossBadge = inBoss || (game.phase === "ending" && game.failedIn === "boss");
  const ratio = Math.max(0, Math.min(1, game.time / game.timeMax));

  if (ratio !== shownRatio) {
    shownRatio = ratio;
    setWedge(wedgeArc, 1 - ratio, 1);
  }
  setText(numberEl, formatTime(game.time));
  setText(floorEl, bossBadge ? "보스" : game.floor + " / " + CONFIG.run.maxFloor);
  clockEl.classList.toggle("danger", playing && game.time <= CONFIG.hud.timerDangerSeconds);
  clockEl.classList.toggle("eroding", playing && game.onErosion);
  // 시간 동결: 정지 시간이 남아 있는 동안. 남은 초를 소수 첫째 자리까지 적습니다
  const frozen = playing && game.freeze > 0;
  clockEl.classList.toggle("frozen", frozen);
  // 금고 열쇠: 시계가 느리게 흐르는 동안(황금 상자가 서 있는 동안) 같은 자리에 "느리게 ×0.5"를 적습니다(색과 고리는 그대로)
  const slow = playing && !frozen && game.phase === "farming" && game.clockRate < 1;
  setText(frozenEl, frozen ? "정지 " + game.freeze.toFixed(1) : slow ? "느리게 ×" + game.clockRate : "");

  // 맞았는지: 횟수가 늘었으면 연출을 시작합니다(새 판을 시작해 0으로 돌아간 것은 연출 없이 따라갑니다)
  if (game.hitLossSeq !== lastSeq) {
    if (game.hitLossSeq > lastSeq) startHit(lastRatio, ratio, game.hitLossAmount);
    lastSeq = game.hitLossSeq;
  }
  lastRatio = ratio;

  if (flashLeft > 0) {
    flashLeft -= rawDt;
    if (flashLeft <= 0) flashEl.style.opacity = "0";
  }

  // 떨어지는 조각: 바깥으로 밀려나면서(처음에 빠르게) 아래로 떨어지고 흐려집니다
  for (const chip of chips) {
    if (chip.age < 0) continue;
    chip.age += rawDt;
    const t = chip.age / cfg.chipTime;
    if (t >= 1) {
      chip.age = -1;
      chip.group.style.display = "none";
      continue;
    }
    const out = (1 - (1 - t) * (1 - t)) * cfg.chipDrift * 100;
    const fall = t * t * cfg.chipFall * 100;
    chip.group.setAttribute("transform", "translate(" + (chip.dirX * out) + " " + (chip.dirY * out + fall) + ")");
    chip.group.style.opacity = String(1 - t);
  }
}
