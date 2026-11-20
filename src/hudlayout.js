import { CONFIG } from "./config.js";
import { hexToCss } from "./utils.js";

// ─────────────────────────────────────────────
// HUD 배치(디렉터, 2026-11-20): HUD 요소들의 자리와 크기를 한 곳에서 맡습니다.
//
// 1) 크기와 여백: CONFIG.hud의 숫자(화면 높이에 대한 비율)를 CSS 변수로 바꿔 #hud에 넣습니다.
//    index.html의 스타일은 그 변수만 씁니다. 그래서 숫자는 config.js 한 곳에서만 고치면 됩니다.
//    단위는 vh(화면 높이의 1%)와 vmin(화면 짧은 변의 1%)이라 창 크기가 바뀌어도 브라우저가 알아서 다시 계산합니다
// 2) 영역: 다른 파일이 HUD의 자리를 알아야 할 때 쓰는 사각형(hudRects). 매 프레임 refreshHudLayout이 다시 잽니다
//      hudRects.clock  시계 + 층수. 화면 밖 화살표의 금지 구역(edgearrows.js)
//      hudRects.bag    가방. 날아가는 아이콘의 도착점과 가림 페이드의 감지 영역(lootbag.js)
// 3) 디버그: CONFIG.debugHudBounds를 켜면 요소마다의 영역, 금지 구역, 가림 감지 영역을 선으로 그립니다
// ─────────────────────────────────────────────

const hudEl = document.getElementById("hud");
const boundsEl = document.getElementById("hudBounds");
const cfg = CONFIG.hud;

function vh(ratio) { return ratio * 100 + "vh"; }

// CONFIG.hud의 값을 CSS 변수로. 색 이름은 CONFIG.colors의 것을 가리킵니다
function applyVars() {
  const set = function (name, value) { hudEl.style.setProperty(name, value); };
  set("--safe", cfg.safeMargin * 100 + "vmin");
  set("--clock", vh(cfg.clock.size));
  set("--clockNumber", vh(cfg.clock.numberSize));
  set("--clockFloor", vh(cfg.clock.floorSize));
  set("--lossText", vh(cfg.clock.lossTextSize));
  set("--lossTime", cfg.clock.lossTextTime + "s");
  set("--pulse", cfg.clock.pulsePeriod + "s");
  set("--perkW", vh(cfg.perkArea.width));
  set("--perkH", vh(cfg.perkArea.height));
  set("--bagTotal", vh(cfg.bag.totalSize));
  set("--hudFill", hexToCss(CONFIG.colors[cfg.clock.fillColor]));
  set("--hudHit", hexToCss(CONFIG.colors[cfg.clock.hitColor]));
  set("--hudFlash", hexToCss(CONFIG.colors[cfg.clock.flashColor]));
  set("--gold", hexToCss(CONFIG.colors.reward));
}
applyVars();

// 다른 파일이 읽는 HUD의 영역(화면의 픽셀 좌표 { left, top, right, bottom }). 화면에 없으면 null
export const hudRects = { clock: null, bag: null, bagFade: null };

function rectOf(element) {
  const r = element.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return null;   // 숨겨진 요소
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
}

const clockArea = document.getElementById("clockArea");
const bagArea = document.getElementById("bagArea");

// ── 디버그: 영역 그리기 ──
// [요소의 id, 이름표]. 화면에 없는 요소(display: none)는 건너뜁니다
const BOUND_TARGETS = [
  ["status", "상태"], ["help", "조작 안내"], ["clockArea", "시계 + 층수"], ["message", "문 안내"], ["toast", "알림"],
  ["bossBar", "보스 체력"], ["bagArea", "가방"], ["perkArea", "예약: 선택지·계열"], ["debugInfo", "디버그 표시"],
];
const boundPool = [];

function boundAt(index) {
  while (boundPool.length <= index) {
    const element = document.createElement("div");
    boundsEl.appendChild(element);
    boundPool.push(element);
  }
  return boundPool[index];
}

function drawBound(index, rect, label, kind) {
  const element = boundAt(index);
  element.className = "hudBound" + (kind ? " " + kind : "");
  element.textContent = label;
  element.style.display = "block";
  element.style.transform = "translate(" + rect.left + "px, " + rect.top + "px)";
  element.style.width = (rect.right - rect.left) + "px";
  element.style.height = (rect.bottom - rect.top) + "px";
}

function drawBounds() {
  let used = 0;
  if (CONFIG.debugHudBounds) {
    // 세이프 에어리어(화면 가장자리의 여백 안쪽)
    const safe = cfg.safeMargin * Math.min(window.innerWidth, window.innerHeight);
    drawBound(used++, { left: safe, top: safe, right: window.innerWidth - safe, bottom: window.innerHeight - safe }, "세이프 에어리어", "");
    for (const target of BOUND_TARGETS) {
      const rect = rectOf(document.getElementById(target[0]));
      if (rect) drawBound(used++, rect, target[1], "");
    }
    if (hudRects.clock) drawBound(used++, hudRects.clock, "화살표 금지 구역", "zone");
    if (hudRects.bagFade) drawBound(used++, hudRects.bagFade, "가림 감지 영역", "fade");
  }
  for (let i = used; i < boundPool.length; i++) boundPool[i].style.display = "none";
}

// 매 프레임 호출(메인 루프가 화살표와 가방보다 먼저 부릅니다): HUD의 영역을 다시 재고, 디버그 선을 그립니다
export function refreshHudLayout() {
  hudRects.clock = rectOf(clockArea);
  hudRects.bag = rectOf(bagArea);
  // 가림 감지 영역: 가방보다 가로·세로로 fadeMargin 비율만큼씩 넓습니다
  const bag = hudRects.bag;
  if (bag) {
    const mx = (bag.right - bag.left) * cfg.bag.fadeMargin;
    const my = (bag.bottom - bag.top) * cfg.bag.fadeMargin;
    hudRects.bagFade = { left: bag.left - mx, top: bag.top - my, right: bag.right + mx, bottom: bag.bottom + my };
  } else {
    hudRects.bagFade = null;
  }
  drawBounds();
}
