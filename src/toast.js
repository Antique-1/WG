import { CONFIG } from "./config.js";
import { game } from "./state.js";

// ─────────────────────────────────────────────
// 알림 글(토스트): 화면 위쪽 가운데, 시계 아래에 잠깐 띄우는 글
// 여기서는 "무엇을 얼마 동안 띄울지"만 상태에 적고, 실제로 그리는 것은 hud.js가 합니다.
// (성장·보상 파일이 hud.js를 직접 부르지 않게 해서, hud.js가 그 파일들의 값을 읽어 그릴 수 있게 합니다)
//
// 2026-12-04(디렉터): 칸이 하나라 새 글이 앞 글을 바로 덮던 것을 두 줄까지 쌓이게 바꿨습니다.
//   새 글은 아래에 붙고(game.toasts의 끝), 글마다 제 시간(CONFIG.hud.toast.seconds)만큼 떠 있다가 사라집니다.
//   줄 수(maxLines)를 넘으면 가장 오래된 글을 밀어냅니다. 게임의 알림, 개발자 모드의 알림, 디버그 키의 알림이 같은 칸을 씁니다
// ─────────────────────────────────────────────
let nextId = 1;   // 글마다 붙이는 번호(hud.js가 화면의 줄과 짝지을 때 씁니다)

export function showToast(text) {
  const cfg = CONFIG.hud.toast;
  game.toasts.push({ id: nextId, text: text, time: cfg.seconds });
  nextId += 1;
  while (game.toasts.length > cfg.maxLines) game.toasts.shift();
  game.toast = text;
}
