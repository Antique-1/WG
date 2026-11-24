import { CONFIG } from "./config.js";
import { game } from "./state.js";
import { hudRects, hudShown, actorsOver, stepToward } from "./hudlayout.js";
import { keys, mouse } from "./input.js";

// ─────────────────────────────────────────────
// 조작 안내 목록(디렉터, 2026-11-20): 화면 왼쪽 아래. "어느 키가 무엇인지"를 한 줄에 하나씩 보여 줍니다.
// **탑 1층에서만 나옵니다**(디렉터, 2026-11-24. 그전에는 싸우는 내내). 왼쪽 아래에는 퍼크 목록(perklist.js)이 늘 있어서, 그 목록 바로 위에 쌓입니다
// (자리는 index.html의 #lowerLeft: 아래에서 위로 쌓는 세로 줄)
//
//   한 줄 = 키캡(또는 마우스 그림) + 짧은 동사 하나. 줄의 순서와 문구는 CONFIG.hud.controlHints
//   그 키를 누르면 그 키캡이 잠깐 눌린 모습이 됩니다(입력은 input.js의 지금 상태를 읽습니다. 따로 키를 듣지 않습니다)
//   늘 떠 있으므로 작고 차분하게(불투명도 CONFIG.hud.hintOpacity), 캐릭터나 몹이 뒤에 오면 더 흐리게
//   언제 보이는지는 hudlayout.js의 표(hudShown)가 게임 단계(game.phase)로 정하고, 바뀔 때는 서서히 나타나고 사라집니다
// 이 파일은 조작을 바꾸지 않습니다. 보여 주기만 합니다. 스타일은 index.html의 #hintList 묶음
// ─────────────────────────────────────────────

const cfg = CONFIG.hud.hints;
const listEl = document.getElementById("hintList");

// 마우스 그림(20 × 28. 2026-11-22: 직각으로. UI에서 원은 시계뿐입니다). button: "left"면 왼쪽 버튼을 채워서 강조, "move"면 양옆에 움직임 표시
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
const caps = [];
for (const hint of CONFIG.hud.controlHints) {
  const row = document.createElement("div");
  row.className = "hintCaps";
  for (const def of hint.caps) {
    const element = document.createElement("div");
    if (def.image) {
      // 디렉터가 그린 키 그림이 있으면 그 그림을 씁니다
      element.className = "keycap image";
      element.innerHTML = '<img src="' + def.image + '" alt="">';
    } else if (def.mouse) {
      element.className = "keycap mouse";
      element.innerHTML = mouseSvg(def.mouse);
    } else {
      element.className = "keycap";
      element.textContent = def.text;
    }
    row.appendChild(element);
    caps.push({ element: element, codes: def.codes || [], mouse: def.mouse || "", wasDown: false, press: 0 });
  }
  const label = document.createElement("div");
  label.className = "hintLabel";
  label.textContent = hint.label;
  listEl.appendChild(row);
  listEl.appendChild(label);
}

let phaseAlpha = 0;                 // 단계에 따른 나타남(0 숨김 ~ 1 보임)
let coverAlpha = CONFIG.hud.hintOpacity;   // 평소의 불투명도 ~ 가려질 때의 불투명도
let shownOpacity = -1;

// 매 프레임 호출(rawDt: 실제로 흐른 시간. playerPosition: 캐릭터의 자리)
export function updateHints(rawDt, playerPosition) {
  // 창이 열려 있는 동안(game.paused. 퍼크 3택, 제단)에는 조작할 수 없으므로 같이 숨깁니다
  const shown = hudShown("hints") && !game.paused;
  phaseAlpha = stepToward(phaseAlpha, shown ? 1 : 0, rawDt / CONFIG.hud.phaseFadeTime);

  // 가림 페이드: 캐릭터나 몹이 화면에서 이 목록 자리에 오면 더 흐리게
  const covered = shown && actorsOver(hudRects.hintsFade, playerPosition);
  const speed = (CONFIG.hud.hintOpacity - cfg.fadeOpacity) / cfg.fadeTime * rawDt;
  coverAlpha = stepToward(coverAlpha, covered ? cfg.fadeOpacity : CONFIG.hud.hintOpacity, speed);

  const opacity = phaseAlpha * coverAlpha;
  if (opacity !== shownOpacity) {
    shownOpacity = opacity;
    listEl.style.opacity = String(opacity);
    listEl.style.display = opacity > 0 ? "grid" : "none";   // 다 사라지면 자리도 비웁니다(퍼크 목록 위에 빈칸이 남지 않게)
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
