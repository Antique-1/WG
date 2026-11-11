import { CONFIG } from "./config.js";
import { game, enemies } from "./state.js";

// ─────────────────────────────────────────────
// 화면 정보 (HTML): index.html의 요소를 찾아서 글자와 표시 여부만 바꿉니다.
// updateHud는 메인 루프가 매 프레임 호출합니다. 게임 상태를 읽어서 그대로 그리기만 하므로,
// 다른 파일은 값을 바꾼 뒤 "화면을 갱신하라"고 따로 알릴 필요가 없습니다
// ─────────────────────────────────────────────
const floorNumEl = document.getElementById("floorNum");
const enemyLineEl = document.getElementById("enemyLine");
const timeFillEl = document.getElementById("timeFill");
const timeTextEl = document.getElementById("timeText");
const messageEl = document.getElementById("message");
const endEl = document.getElementById("end");
const endFloorEl = document.getElementById("endFloor");

// 초를 "분:초"로 바꿉니다. 올림을 써서 시간이 조금이라도 남아 있으면 0:00으로 보이지 않게 합니다
function formatTime(seconds) {
  const total = Math.ceil(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m + ":" + String(s).padStart(2, "0");
}

export function updateHud() {
  floorNumEl.textContent = String(game.floor);
  enemyLineEl.textContent = "남은 적 " + enemies.length;

  // 막대는 시작 시간 대비 비율. 보상으로 시작 시간보다 늘어나도 100%를 넘지 않게 자릅니다
  const ratio = Math.min(1, game.time / CONFIG.timer.start);
  timeFillEl.style.width = ratio * 100 + "%";
  timeTextEl.textContent = "침식까지 " + formatTime(game.time);
  // 맞은 직후(무적 시간 동안)에는 글자를 강조해서 시간이 깎였음을 알립니다
  timeTextEl.classList.toggle("hit", game.invuln > 0);
}

// "문이 열렸습니다" 안내 문구 켜기/끄기
export function setDoorMessage(visible) {
  messageEl.classList.toggle("show", visible);
}

// 타이머가 끝났을 때의 화면
export function showEndScreen() {
  endFloorEl.textContent = String(game.floor);
  endEl.classList.add("show");
  setDoorMessage(false);
}

export function hideEndScreen() {
  endEl.classList.remove("show");
}
