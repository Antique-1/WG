import { game } from "./state.js";

// ─────────────────────────────────────────────
// 침식 타이머: 체력 대신 남은 시간이 목숨입니다. 탑 파밍과 보스전이 같은 타이머를 씁니다.
// 시간은 저절로 흐르고(updateTimer), 맞으면 추가로 깎입니다(loseTime).
// 시간을 줄이는 길을 loseTime 하나로 모아서, "0이 되면 끝"이라는 규칙을 한 곳에서만 처리합니다
// ─────────────────────────────────────────────

// 시간이 0이 됐을 때 부를 함수. run.js가 onTimeUp으로 등록합니다.
// 시계는 판에 하나입니다(2026-11-23 시계 통합. 처음 값은 CONFIG.run.totalTime): 파밍에서 흐르고, 로비에서 멈추고, 보스전에서 이어서 흐릅니다.
// 타이머는 "0이 됐다"는 사실만 알리고, 그다음에 무슨 일이 일어나는지(파밍 중이면 판 실패, 보스전이면 패배)는
// 모릅니다. 이렇게 하면 timer.js가 run.js를 불러올 필요가 없어서 파일들이 서로 물고 물리지 않습니다
let timeUpHandler = null;

export function onTimeUp(handler) {
  timeUpHandler = handler;
}

// 매 프레임 호출: 흐른 시간만큼 타이머를 줄입니다
export function updateTimer(dt) {
  loseTime(dt);
}

// 타이머를 seconds초만큼 줄입니다
export function loseTime(seconds) {
  // 타이머는 파밍과 보스전 중에만 흐릅니다 (로비, 귀환하는 연출, 결과 화면에서는 멈춤)
  if (game.phase !== "farming" && game.phase !== "boss") return;
  game.time = Math.max(0, game.time - seconds);
  if (game.time <= 0 && timeUpHandler) timeUpHandler();
}
