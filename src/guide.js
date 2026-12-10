import * as THREE from "three";
import { CONFIG } from "./config.js";
import { game } from "./state.js";
import { camera } from "./scene.js";
import { hudShown, actorsOver, stepToward } from "./hudlayout.js";
import { keys, mouse } from "./input.js";
import { loadSettings, saveSetting } from "./record.js";
import { lobbyStartSpot } from "./lobby.js";

// ─────────────────────────────────────────────
// 시작 로비의 조작 안내(디렉터, 2026-12-10. 남은 일 7번)
//
// 시작 로비에 있는 동안 캐릭터가 나타나는 자리 옆에 계속 떠 있는 작은 판입니다: 한 줄 = 키캡(또는 마우스 그림) + 동사.
//   이동 W A S D · 조준 마우스 · 공격 마우스 왼쪽 · 구르기 Space · 시설과 문 E   (줄의 내용은 CONFIG.hud.guide.rows)
//   정비소와 탑, 보스 방에서는 뜨지 않습니다(어느 단계에 보이는지는 hudlayout.js의 표 "guide"). 창이 열려 있는 동안에도 숨습니다
//   자리는 화면이 아니라 맵에 붙어 있습니다(시작 자리 + CONFIG.hud.guide.offset을 매 프레임 화면 좌표로 옮깁니다):
//     캐릭터가 멀리 가면 화면 밖으로 나갑니다. 캐릭터가 이 판 뒤에 오면 흐려집니다(가림 페이드. 경험치 막대와 같은 방식)
//   그 키를 누르면 그 키캡이 잠깐 눌린 모습이 됩니다(입력은 input.js의 지금 상태를 읽습니다)
//
// 스위치 "조작 및 팁 표시"(나중에 팁 창도 이 스위치를 따릅니다): 판의 "숨기기" 버튼이나 F1 키로 끄고 켭니다.
//   끄면 화면 왼쪽 위에 작은 "조작 안내 보기" 버튼만 남고(시작 로비에서만), 누르면 다시 켜집니다.
//   꺼 둔 것은 기억합니다(record.js의 설정. 새로고침해도, 다음 판에도 꺼진 채)
// 이 파일은 조작을 바꾸지 않습니다. 보여 주기만 합니다. 스타일은 index.html의 #guide 묶음
// ─────────────────────────────────────────────

const cfg = CONFIG.hud.guide;
const panelEl = document.getElementById("guide");
const showEl = document.getElementById("guideShow");

// 마우스 그림(20 × 28. 직각). button: "left"면 왼쪽 버튼을 채워서 강조, "move"면 양옆에 움직임 표시
function mouseSvg(button) {
  let svg = '<svg viewBox="-6 0 32 28">' +
    '<rect x="2" y="1.5" width="16" height="25" style="fill:var(--ui-face)" stroke="currentColor" stroke-opacity="0.75" stroke-width="1.6"/>' +
    '<path d="M10 1.5 V11 M2 11 H18" stroke="currentColor" stroke-opacity="0.75" stroke-width="1.4" fill="none"/>';
  if (button === "left") svg += '<path class="mouseButton" d="M10 2.3 V10.3 H2.8 V2.3 Z" fill="currentColor" fill-opacity="0.7"/>';
  if (button === "move") {
    svg += '<path d="M-1 10 L-4.5 14 L-1 18 M21 10 L24.5 14 L21 18" stroke="currentColor" stroke-opacity="0.75" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
  }
  return svg + "</svg>";
}

// 줄들을 만듭니다. 키캡마다 { element, codes(이 키캡을 누른 것으로 볼 키들), mouse, wasDown, press(눌린 모습이 남은 시간) }
// 줄은 두 묶음으로 나눠 나란히 놓습니다(앞의 cfg.split줄 / 나머지 + "숨기기" 버튼): 한 줄로 쌓으면 판이 길어져 아래쪽 벽까지 내려갑니다
const caps = [];
const blocks = [document.createElement("div"), document.createElement("div")];
for (const block of blocks) { block.className = "guideRows"; panelEl.appendChild(block); }
for (let index = 0; index < cfg.rows.length; index++) {
  const row = cfg.rows[index];
  const rowsEl = blocks[index < cfg.split ? 0 : 1];
  const capsEl = document.createElement("div");
  capsEl.className = "guideCaps";
  for (const def of row.caps) {
    const element = document.createElement("div");
    if (def.mouse) {
      element.className = "keycap mouse";
      element.innerHTML = mouseSvg(def.mouse);
    } else {
      element.className = "keycap";
      element.textContent = def.text;
    }
    capsEl.appendChild(element);
    caps.push({ element: element, codes: def.codes || [], mouse: def.mouse || "", wasDown: false, press: 0 });
  }
  const label = document.createElement("div");
  label.className = "guideLabel";
  label.textContent = row.label;
  rowsEl.appendChild(capsEl);
  rowsEl.appendChild(label);
}

// 버튼 둘: 판의 구석의 "숨기기"와, 숨긴 뒤 화면 구석에 남는 "조작 안내 보기". 둘 다 키 이름을 같이 적습니다
function makeButton(element, text) {
  element.innerHTML = '<span class="keycap">' + cfg.keyLabel + "</span><span>" + text + "</span>";
  // 누르는 것이 게임에 전해지지 않게(마우스 왼쪽 = 공격) 하고, 버튼에 포커스가 남지 않게 합니다(남으면 스페이스가 버튼을 다시 누릅니다)
  element.addEventListener("mousedown", function (e) { e.stopPropagation(); e.preventDefault(); });
  element.addEventListener("click", function (e) {
    e.stopPropagation();
    toggleGuide();
    element.blur();
  });
}
const hideEl = document.createElement("button");
hideEl.id = "guideHide";
hideEl.type = "button";
makeButton(hideEl, cfg.hideText);
blocks[1].appendChild(hideEl);   // 둘째 묶음의 마지막 줄(두 칸을 다 씁니다)
makeButton(showEl, cfg.showText);

// 스위치 "조작 및 팁 표시". 저장된 값이 없으면 켜져 있습니다
let enabled = loadSettings().showGuide !== false;

export function guideEnabled() { return enabled; }

export function setGuide(value) {
  enabled = value === true;
  saveSetting("showGuide", enabled);
}

// 시작 로비에 있고 창이 열려 있지 않을 때만 끄고 켭니다(F1 키, 버튼). 바꿨으면 true
export function toggleGuide() {
  if (!hudShown("guide") || game.paused) return false;
  setGuide(!enabled);
  return true;
}

const anchor = new THREE.Vector3();
let alpha = 0;                    // 나타남(0 숨김 ~ 1 보임)
let cover = cfg.opacity;          // 평소의 불투명도 ~ 캐릭터가 뒤에 왔을 때의 불투명도
let shownOpacity = -1, shownX = NaN, shownY = NaN, showButton = null;
const zone = { left: 0, right: 0, top: 0, bottom: 0 };
let rect = null;                  // 화면에서의 자리(도구가 읽습니다)
let warmed = false;               // 눌린 키캡의 모습을 한 번 그려 두었는지(아래 updateGuide)

// 매 프레임 호출(rawDt: 실제로 흐른 시간. playerPosition: 캐릭터의 자리). 카메라를 옮긴 뒤에 부릅니다
export function updateGuide(rawDt, playerPosition) {
  const here = hudShown("guide") && !game.paused;
  const shown = here && enabled;
  alpha = stepToward(alpha, shown ? 1 : 0, rawDt / CONFIG.hud.phaseFadeTime);

  // "조작 안내 보기" 버튼: 시작 로비에서 꺼 두었을 때만
  const button = here && !enabled;
  if (button !== showButton) {
    showButton = button;
    showEl.classList.toggle("show", button);
  }

  if (alpha > 0) {
    // 자리: 시작 자리 옆의 한 점(맵의 좌표)을 화면 좌표로. 판의 왼쪽 변의 가운데가 그 점에 옵니다
    const spot = lobbyStartSpot();
    anchor.set(spot.x + cfg.offset.x, cfg.offset.y, spot.z + cfg.offset.z).project(camera);
    const x = Math.round((anchor.x + 1) / 2 * window.innerWidth);
    const y = Math.round((1 - anchor.y) / 2 * window.innerHeight);
    if (x !== shownX || y !== shownY) {
      shownX = x; shownY = y;
      panelEl.style.transform = "translate(" + x + "px, " + y + "px) translateY(-50%)";
    }
    // 가림 페이드: 캐릭터가 화면에서 이 판의 자리에 오면 흐리게
    const w = panelEl.offsetWidth, h = panelEl.offsetHeight;
    rect = { left: x, right: x + w, top: y - h / 2, bottom: y + h / 2 };
    zone.left = rect.left - w * cfg.fadeMargin; zone.right = rect.right + w * cfg.fadeMargin;
    zone.top = rect.top - h * cfg.fadeMargin; zone.bottom = rect.bottom + h * cfg.fadeMargin;
    const covered = shown && actorsOver(zone, playerPosition);
    cover = stepToward(cover, covered ? cfg.fadeOpacity : cfg.opacity, (cfg.opacity - cfg.fadeOpacity) / cfg.fadeTime * rawDt);
  } else {
    rect = null;
  }

  const opacity = alpha * cover;
  if (opacity !== shownOpacity) {
    shownOpacity = opacity;
    panelEl.style.opacity = String(opacity);
    panelEl.style.display = opacity > 0 ? "flex" : "none";
    panelEl.classList.toggle("live", shown);   // 사라지는 동안에는 버튼이 눌리지 않게
  }

  // 처음 나타날 때 키캡들을 한 번 눌린 모습으로 그려 둡니다(판이 떠오르는 0.1초 동안. 거의 보이지 않습니다):
  // 눌린 모습을 처음 그리는 프레임이 길어서(화면 없이 돌리는 크롬에서 약 0.13초), 그대로 두면 판의 첫 키 입력에서 화면이 멈칫하고 첫 걸음이 짧아집니다
  if (shown && !warmed) {
    warmed = true;
    for (const cap of caps) {
      cap.press = cfg.pressTime;
      cap.element.classList.add("pressed");
    }
  }
  // 눌림: 키(또는 마우스 왼쪽 버튼)가 눌린 순간부터 pressTime초 동안 그 키캡을 눌린 모습으로
  for (const cap of caps) {
    let down = cap.mouse === "left" && mouse.down;
    for (const code of cap.codes) if (keys[code]) down = true;
    if (down && !cap.wasDown && shown) cap.press = cfg.pressTime;
    cap.wasDown = down;
    if (cap.press > 0) {
      cap.press -= rawDt;
      cap.element.classList.toggle("pressed", cap.press > 0);
    }
  }
}

// 도구용: 지금 화면에서의 자리(보이지 않으면 null)와 상태
export function guideInfo() {
  return { enabled: enabled, rect: rect, opacity: shownOpacity, button: showButton === true };
}
