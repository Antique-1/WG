import { game } from "./state.js";
import { showEndScreen } from "./hud.js";

// ─────────────────────────────────────────────
// 침식 타이머: 탑에서는 체력 대신 남은 시간이 목숨입니다.
// 시간은 저절로 흐르고(updateTimer), 맞으면 추가로 깎입니다(loseTime).
// 시간을 줄이는 길을 loseTime 하나로 모아서, "0이 되면 끝"이라는 규칙을 한 곳에서만 처리합니다
// ─────────────────────────────────────────────

// 매 프레임 호출: 흐른 시간만큼 타이머를 줄입니다
export function updateTimer(dt) {
  loseTime(dt);
}

// 타이머를 seconds초만큼 줄입니다. 0이 되면 파밍이 끝납니다
export function loseTime(seconds) {
  if (game.ended) return;
  game.time = Math.max(0, game.time - seconds);
  if (game.time <= 0) {
    game.ended = true;
    showEndScreen();
  }
}
