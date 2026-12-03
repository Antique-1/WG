import * as THREE from "three";
import { CONFIG } from "./config.js";
import { hexToCss } from "./utils.js";
import { camera } from "./scene.js";
import { game, enemies } from "./state.js";
import { applyUiTokens } from "./ui/tokens.js";

// ─────────────────────────────────────────────
// HUD 배치(디렉터, 2026-11-20): HUD 요소들의 자리와 크기를 한 곳에서 맡습니다.
//
// 1) 크기와 여백: CONFIG.hud의 숫자(화면 높이에 대한 비율)를 CSS 변수로 바꿔 #hud에 넣습니다.
//    index.html의 스타일은 그 변수만 씁니다. 그래서 숫자는 config.js 한 곳에서만 고치면 됩니다.
//    단위는 vh(화면 높이의 1%)와 vmin(화면 짧은 변의 1%)이라 창 크기가 바뀌어도 브라우저가 알아서 다시 계산합니다
// 2) 영역: 다른 파일이 HUD의 자리를 알아야 할 때 쓰는 사각형(hudRects). 매 프레임 refreshHudLayout이 다시 잽니다
//      hudRects.clock  시계 + 층수. 화면 밖 화살표의 금지 구역(edgearrows.js)
//      hudRects.xp     경험치 막대(레벨 숫자까지). 가림 페이드의 감지 영역 / hudRects.xpBar 막대만. 날아가는 구슬 아이콘의 도착점(xpbar.js)
//      hudRects.hints  왼쪽 아래의 조작 안내. 가림 페이드의 감지 영역(hints.js)
//      hudRects.perks  왼쪽 아래의 퍼크 목록. 싸우는 동안의 가림 페이드의 감지 영역(perklist.js)
// 3) 단계: 어느 게임 단계에 무엇이 보이는지를 표 하나(SHOWN_IN)에 모았습니다. HUD 파일들은 hudShown("이름")으로 묻습니다.
//    단계는 run.js가 바꾸는 game.phase를 그대로 읽습니다. HUD가 단계를 따로 짐작하지 않습니다
// 4) 디버그: CONFIG.debugHudBounds를 켜면 요소마다의 영역, 금지 구역, 가림 감지 영역을 선으로 그립니다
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
  set("--erodePulse", cfg.clock.erodePulsePeriod + "s");
  set("--hintText", vh(cfg.hints.textSize));
  set("--hintCap", vh(cfg.hints.capSize));
  set("--hintGap", vh(cfg.hints.rowGap));
  set("--perkText", vh(cfg.perkList.textSize));
  set("--perkIcon", vh(cfg.perkList.iconSize));
  set("--xpW", vh(cfg.xpBar.width));
  set("--xpH", vh(cfg.xpBar.height));
  set("--xpLevel", vh(cfg.xpBar.levelSize));
  set("--xpGain", vh(cfg.xpBar.gainSize));
  set("--xpText", vh(cfg.xpBar.textSize));
  set("--relicIcon", vh(cfg.relicBar.iconSize));
  set("--relicGap", vh(cfg.relicBar.gap));
  // 시계의 색은 UI 토큰을 가리킵니다(CONFIG.hud.clock에 토큰의 이름이 적혀 있습니다. 예: "glow" → var(--ui-glow))
  set("--hudFill", "var(--ui-" + cfg.clock.fillColor + ")");
  set("--hudDanger", "var(--ui-" + cfg.clock.dangerColor + ")");
  set("--hudHit", "var(--ui-" + cfg.clock.hitColor + ")");
  set("--hudFlash", "var(--ui-" + cfg.clock.flashColor + ")");
  set("--gold", hexToCss(CONFIG.colors.reward));
}
applyVars();

// 다른 파일이 읽는 HUD의 영역(화면의 픽셀 좌표 { left, top, right, bottom }). 화면에 없으면 null
export const hudRects = { clock: null, xp: null, xpBar: null, xpFade: null, hints: null, hintsFade: null, perks: null, perksFade: null };

// 어느 단계(game.phase)에 무엇이 보이는지. 단계가 바뀔 때의 나타남·사라짐은 각 파일이 CONFIG.hud.phaseFadeTime초에 걸쳐 처리합니다
//   hints     조작 안내: 탑 1층에서만(디렉터, 2026-11-24. 그전에는 싸우는 내내). 퍼크 목록 바로 위에 쌓입니다
//   perkList  퍼크 목록: 로비, 탑, 보스전 어디서나(디렉터, 2026-11-24: 탑을 오르며 퍼크를 얻으므로 등반 중에도 항상. 그전에는 로비에서만)
//   xp        경험치 막대: 탑 안(과 판 실패의 연출 동안). 정비소와 보스전에는 없습니다(경험치는 탑에서만 얻습니다. 2026-11-27. 그전에는 가방)
//   relics    유물 줄: 유물을 가진 동안 어디서나(결과 화면만 빼고). 경험치 막대(정비소에서는 남은 시간) 바로 위
//   clock     시계(침식 타이머): 싸우는 동안. 로비 맵에서는 시계가 멈춰 있어서 숨깁니다
//   goal      장소의 이름과 다음 목적지("로비 · 탑 1층부터" / "정비소 · 다음: 보스"): 로비 맵에서만. 시계가 있던 위쪽 가운데에 나옵니다
// "ending"은 시계가 0이 되어 판이 실패했을 때의 짧은 연출 동안의 단계입니다(run.js)
const SHOWN_IN = {
  hints: function () { return game.phase === "farming" && game.floor === 1; },
  perkList: function () { return game.phase === "lobby" || game.phase === "farming" || game.phase === "boss" || game.phase === "ending"; },
  xp: function () { return game.phase === "farming" || (game.phase === "ending" && game.failedIn === "tower"); },
  // 유물 줄: 유물을 하나라도 가졌을 때, 탑과 정비소와 보스전에서(2026-11-27. 결과 화면에서는 숨깁니다: 결과에 목록이 글로 나옵니다)
  relics: function () { return Object.keys(game.relics).length > 0 && game.phase !== "result"; },
  clock: function () { return game.phase === "farming" || game.phase === "ending" || game.phase === "boss"; },
  goal: function () { return game.phase === "lobby"; },
};
export function hudShown(name) {
  return SHOWN_IN[name]();
}

// value를 target 쪽으로 step만큼 옮깁니다(넘어가지 않게). 불투명도를 서서히 바꾸는 데 씁니다
export function stepToward(value, target, step) {
  if (value < target) return Math.min(target, value + step);
  return Math.max(target, value - step);
}

// 캐릭터나 몹이 화면에서 zone(픽셀 사각형) 안에 있는지. 가림 페이드에 씁니다(그 요소가 캐릭터나 몹을 가리고 있다는 뜻)
const point = new THREE.Vector3();
function onScreenInside(zone, x, y, z) {
  point.set(x, y, z).project(camera);
  const sx = (point.x + 1) / 2 * window.innerWidth;
  const sy = (1 - point.y) / 2 * window.innerHeight;
  return sx >= zone.left && sx <= zone.right && sy >= zone.top && sy <= zone.bottom;
}
export function actorsOver(zone, playerPosition) {
  if (!zone) return false;
  if (onScreenInside(zone, playerPosition.x, 1, playerPosition.z)) return true;
  for (const e of enemies) {
    // 몹의 몸 한가운데 높이를 기준으로 봅니다
    if (onScreenInside(zone, e.group.position.x, e.type.size[1] / 2, e.group.position.z)) return true;
  }
  return false;
}

// 사각형을 가로·세로로 자기 크기의 ratio배만큼씩 넓힙니다(가림 감지 영역)
function grow(rect, ratio) {
  if (!rect) return null;
  const mx = (rect.right - rect.left) * ratio;
  const my = (rect.bottom - rect.top) * ratio;
  return { left: rect.left - mx, top: rect.top - my, right: rect.right + mx, bottom: rect.bottom + my };
}

function rectOf(element) {
  const r = element.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return null;   // 숨겨진 요소
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
}

const clockArea = document.getElementById("clockArea");
const xpArea = document.getElementById("xpArea");
const xpBar = document.getElementById("xpBar");
const hintList = document.getElementById("hintList");
const perkList = document.getElementById("perkList");

// ── 디버그: 영역 그리기 ──
// [요소의 id, 이름표]. 화면에 없는 요소(display: none)는 건너뜁니다
const BOUND_TARGETS = [
  ["status", "상태"], ["clockArea", "시계 + 층수"], ["message", "문 안내"], ["toast", "알림"],
  ["bossBar", "보스 체력"], ["xpArea", "경험치 막대"], ["hintList", "조작 안내"], ["perkList", "선택지 목록"], ["debugInfo", "디버그 표시"],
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
    if (hudRects.xpFade) drawBound(used++, hudRects.xpFade, "가림 감지 영역", "fade");
    if (hudRects.hintsFade && hudShown("hints")) drawBound(used++, hudRects.hintsFade, "가림 감지 영역", "fade");
  }
  for (let i = used; i < boundPool.length; i++) boundPool[i].style.display = "none";
}

// 매 프레임 호출(메인 루프가 화살표와 경험치 막대보다 먼저 부릅니다): HUD의 영역을 다시 재고, 디버그 선을 그립니다
// UI 토큰(src/ui/tokens.js)을 화면에 넣습니다: 싸우는 동안은 farm(지금 바이옴. 바이옴이 바뀌면 따라갑니다), 로비 맵(시작 로비, 정비소)에서는 lobby(로비 팔레트).
// 단계나 바이옴이 바뀔 때만 다시 넣습니다. HUD의 스타일(index.html)은 이 변수(--ui-…)만 씁니다
let tokenKey = "";
function refreshUiTokens() {
  const set = game.phase === "lobby" ? "lobby" : "farm";
  const key = set + ":" + CONFIG.env.biome + ":" + CONFIG.env.workshopLooks.look;   // 정비소 색의 후보를 바꾸면(개발자 모드) 같은 이름의 팔레트라도 다시 넣습니다
  if (key === tokenKey) return;
  tokenKey = key;
  applyUiTokens(document.body, set);
}

export function refreshHudLayout() {
  refreshUiTokens();
  hudRects.clock = rectOf(clockArea);
  hudRects.xp = rectOf(xpArea);
  hudRects.xpBar = rectOf(xpBar);
  hudRects.hints = rectOf(hintList);
  // 가림 감지 영역: 그 요소보다 가로·세로로 fadeMargin 비율만큼씩 넓습니다
  hudRects.xpFade = grow(hudRects.xp, cfg.xpBar.fadeMargin);
  hudRects.hintsFade = grow(hudRects.hints, cfg.hints.fadeMargin);
  hudRects.perks = rectOf(perkList);
  hudRects.perksFade = grow(hudRects.perks, cfg.perkList.fadeMargin);
  drawBounds();
}
