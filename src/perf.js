import { CONFIG } from "./config.js";
import { renderer } from "./scene.js";

// ─────────────────────────────────────────────
// 성능 표시(2026-11-29. G-1단계. 개발자 모드에서 켭니다): 초당 프레임, 한 프레임의 그리기 호출 수, 삼각형 수
//
// 모델의 예산(CONFIG.modelBudget)을 지키는지 눈으로 보려는 것입니다. 목표는 "내장 그래픽 노트북에서 60fps", 그리기 호출 150 이하.
//   그리기 호출(draw call): 그래픽 카드에 "이 도형을 그려라"고 한 번 시키는 것. 물체 하나(재질 하나)가 보통 한 번이고, 수가 많을수록 CPU가 바쁩니다.
//   삼각형: 그 프레임에 그린 삼각형의 합.
// 이 게임은 한 프레임에 장면을 여러 번 그립니다(그림자용 한 번, 빛 번짐용 한 번, 본 그림 한 번, 그리고 화면 전체에 입히는 효과 몇 번).
// 그래서 렌더러가 세는 숫자를 프레임마다 직접 비우고(perfFrameStart) 그 프레임의 것을 전부 더해서 읽습니다(perfFrameEnd).
// 숫자는 "한 프레임에 그래픽 카드가 실제로 한 일"이라 화면에 보이는 물체의 수보다 큽니다.
// 켜져 있지 않아도 숫자는 셉니다(도구가 perfStats로 읽습니다). 화면에 적는 것만 켜고 끕니다. 과제 제출 전에 뺄 수 있는 파일입니다
// ─────────────────────────────────────────────

renderer.info.autoReset = false;   // 그리기마다 저절로 비우지 않게: 한 프레임의 여러 번 그리기를 더해서 읽습니다

const el = document.getElementById("perfInfo");
let shown = false;
let last = performance.now();
let frames = 0;
let elapsed = 0;
let worst = 0;          // 그 구간에서 가장 길었던 프레임(밀리초)
const stats = { fps: 0, ms: 0, worstMs: 0, calls: 0, triangles: 0, geometries: 0, textures: 0 };

// 한 프레임을 그리기 직전에 부릅니다(main.js)
export function perfFrameStart() {
  renderer.info.reset();
}

// 한 프레임을 다 그린 뒤에 부릅니다(main.js). 실제 시간으로 프레임 사이의 간격을 잽니다(게임의 dt는 0.05초에서 잘립니다)
export function perfFrameEnd() {
  const now = performance.now();
  const gap = now - last;
  last = now;
  frames += 1;
  elapsed += gap;
  worst = Math.max(worst, gap);
  stats.calls = renderer.info.render.calls;
  stats.triangles = renderer.info.render.triangles;
  if (elapsed < CONFIG.perf.every * 1000) return;
  stats.fps = frames * 1000 / elapsed;
  stats.ms = elapsed / frames;
  stats.worstMs = worst;
  stats.geometries = renderer.info.memory.geometries;
  stats.textures = renderer.info.memory.textures;
  frames = 0;
  elapsed = 0;
  worst = 0;
  if (!shown) return;
  const budget = CONFIG.modelBudget.drawCalls;
  el.textContent = Math.round(stats.fps) + " fps (" + stats.ms.toFixed(1) + "ms, 가장 긴 프레임 " + stats.worstMs.toFixed(0) + "ms)\n" +
    "그리기 호출 " + stats.calls + (stats.calls > budget ? " (목표 " + budget + " 넘음)" : " / " + budget) + "\n" +
    "삼각형 " + stats.triangles.toLocaleString("en-US");
}

export function setPerfView(on) {
  shown = !!on;
  el.style.display = shown ? "block" : "none";
  if (!shown) el.textContent = "";
}

export function perfViewOn() {
  return shown;
}

// 도구용: 마지막으로 잰 값(fps와 ms는 perf.every초마다의 평균, calls와 triangles는 방금 그린 프레임의 것)
export function perfStats() {
  return Object.assign({}, stats);
}
