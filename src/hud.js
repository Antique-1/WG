import { CONFIG } from "./config.js";
import { game, enemies } from "./state.js";

// ─────────────────────────────────────────────
// 화면 정보 (HTML): index.html의 요소를 찾아서 글자와 표시 여부만 바꿉니다
// ─────────────────────────────────────────────
const floorNumEl = document.getElementById("floorNum");
const enemyLineEl = document.getElementById("enemyLine");
const hpFillEl = document.getElementById("hpFill");
const hpTextEl = document.getElementById("hpText");
const messageEl = document.getElementById("message");
const deadEl = document.getElementById("dead");
const deadFloorEl = document.getElementById("deadFloor");

export function updateHud() {
  floorNumEl.textContent = String(game.floor);
  enemyLineEl.textContent = "남은 적 " + enemies.length;
  hpFillEl.style.width = (game.hp / CONFIG.player.maxHp) * 100 + "%";
  hpTextEl.textContent = "체력 " + game.hp + " / " + CONFIG.player.maxHp;
}

// "문이 열렸습니다" 안내 문구 켜기/끄기
export function setDoorMessage(visible) {
  messageEl.classList.toggle("show", visible);
}

export function showDeadScreen() {
  deadFloorEl.textContent = String(game.floor);
  deadEl.classList.add("show");
  setDoorMessage(false);
}

export function hideDeadScreen() {
  deadEl.classList.remove("show");
}
