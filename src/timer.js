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

// 매 프레임 호출: 흐른 시간만큼 타이머를 줄입니다.
// 퍼크 "시간 동결"의 정지 시간(game.freeze)이 남아 있으면 그것부터 씁니다: 그동안 시계는 흐르지 않습니다(디렉터, 2026-11-28).
// **멈춤일 뿐입니다. 시간이 늘거나 돌아오지 않습니다.** 멈춘 동안에도 피격과 침식된 칸의 손실(아래 loseTime을 직접 부르는 쪽)은 그대로 깎입니다.
// 구슬을 받는 동안이나 퍼크를 고르는 동안에는 이 함수가 불리지 않으므로 정지 시간도 줄지 않습니다(메인 루프)
export function updateTimer(dt) {
  if (game.freeze > 0) {
    const held = Math.min(game.freeze, dt);
    game.freeze -= held;
    game.frozenTime += held;   // 이번 판에 시계가 멈춰 있던 시간의 합(결과 화면)
    dt -= held;
  }
  // 시계의 빠르기(game.clockRate. 보통 1): 유물 "금고 열쇠"가 있으면 황금 상자가 서 있는 동안 0.5입니다(메인 루프가 chest.js에 물어 매 프레임 적습니다).
  // **느리게 흐를 뿐입니다. 시간이 늘거나 돌아오지 않습니다.** 정지 시간(위)은 실제 시간대로 줄어듭니다
  if (dt > 0) loseTime(dt * game.clockRate);
}

// 타이머를 seconds초만큼 줄입니다
export function loseTime(seconds) {
  // 타이머는 탑과 보스전 중에만 흐릅니다 (로비, 정비소, 판 실패의 연출, 결과 화면에서는 멈춤)
  if (game.phase !== "farming" && game.phase !== "boss") return;
  game.time = Math.max(0, game.time - seconds);
  if (game.time <= 0 && timeUpHandler) timeUpHandler();
}

// 퍼크 "시간 연소"가 공격 한 번에 쓰는 시간(디렉터, 2026-11-28). 쓴 만큼을 game.burnSpent에 따로 적습니다(결과 화면).
// 남은 시간이 CONFIG.base.lowTime초보다 많을 때만 불리므로(perk.js의 burnActive) 이것으로 시계가 0이 되지는 않습니다
export function burnTime(seconds) {
  game.burnSpent += seconds;
  loseTime(seconds);
}

// 시간을 써서 무언가를 삽니다(침식 제단에 바치기, 정비소의 상인. 화폐는 시간 하나입니다. 디렉터, 2026-11-27).
// 쓰고 나서도 시간이 남아야 살 수 있습니다(남은 시간이 seconds 이하면 사지 못하고 false). 샀으면 그만큼 줄이고 true.
// 시계가 멈춰 있는 정비소에서도 줄어듭니다(위 loseTime은 탑과 보스전에서만 줄입니다). 0이 되는 일이 없으므로 판 실패를 알리지 않습니다
export function spendTime(seconds) {
  if (!canSpendTime(seconds)) return false;
  game.time -= seconds;
  return true;
}

// 시간 seconds초를 쓸 수 있는지(쓰고 나서도 남는지)
export function canSpendTime(seconds) {
  return game.time > seconds;
}
