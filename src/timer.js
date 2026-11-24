import { game } from "./state.js";

// ─────────────────────────────────────────────
// 침식 타이머: 체력 대신 남은 시간이 목숨입니다. 탑과 보스전이 같은 타이머를 씁니다(판에 하나. 처음 값은 CONFIG.run.totalTime).
// 시간은 저절로 흐르고(updateTimer), 맞으면 추가로 깎입니다(loseTime).
// 시간을 줄이는 길을 loseTime 하나로 모아서, "0이 되면 끝"이라는 규칙을 한 곳에서만 처리합니다
// ─────────────────────────────────────────────

// 시간이 0이 됐을 때 부를 함수. run.js가 onTimeUp으로 등록합니다.
// 흐르는 곳은 탑의 방과 보스 방입니다. 로비, 정비소, 퍼크를 고르는 동안, 장소를 옮기는 연출 동안에는 멈춥니다
// (멈추는 방법: 메인 루프가 game.paused인 동안에는 updateTimer를 부르지 않고, 아래 loseTime은 탑과 보스전이 아닌 단계에서는 줄이지 않습니다).
// 타이머는 "0이 됐다"는 사실만 알리고, 그다음에 무슨 일이 일어나는지(판 실패. run.js)는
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
  // 타이머는 탑과 보스전 중에만 흐릅니다 (로비, 정비소, 판 실패의 연출, 결과 화면에서는 멈춤)
  if (game.phase !== "farming" && game.phase !== "boss") return;
  game.time = Math.max(0, game.time - seconds);
  if (game.time <= 0 && timeUpHandler) timeUpHandler();
}
