import { game } from "./state.js";

// ─────────────────────────────────────────────
// 알림 문구: 보상을 받거나 레벨이 올랐을 때 화면에 잠깐 띄우는 글
// 여기서는 "무엇을 얼마 동안 띄울지"만 상태에 적고, 실제로 그리는 것은 hud.js가 합니다.
// (성장·보상 파일이 hud.js를 직접 부르지 않게 해서, hud.js가 그 파일들의 값을 읽어 그릴 수 있게 합니다)
// ─────────────────────────────────────────────
const TOAST_SECONDS = 2.8;

export function showToast(text) {
  game.toast = text;
  game.toastTime = TOAST_SECONDS;
}
