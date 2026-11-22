// ─────────────────────────────────────────────
// UI 아이콘 (디렉터, 2026-11-22)
//
// 계열(연타, 강타, 회피, 집념)은 색이 아니라 무채색 아이콘의 모양으로만 구분합니다. 그래서 계열에는 색이 없습니다.
// 그림은 src/ui/icons/ 안의 SVG 파일이고(기준: docs/style/perk_final_mock.html), 여기서 파일의 글을 그대로 읽어
// 화면에 직접 끼워 넣습니다(인라인 SVG). 그래야 선의 색이 놓인 자리의 글자색(currentColor)을 따라갑니다:
// 평소에는 글자와 같은 회백, 흐린 줄에서는 같이 흐려집니다. 그림을 바꾸려면 같은 이름의 SVG 파일만 갈아 끼우면 됩니다
// (24 × 24 칸, 선 굵기 2, 채우지 않음, 색은 currentColor).
//
// "?raw"는 Vite의 기능입니다: 파일을 그림으로 불러오지 않고 안에 적힌 글을 문자열로 가져옵니다
// ─────────────────────────────────────────────
import comboSvg from "./icons/family_combo.svg?raw";
import heavySvg from "./icons/family_heavy.svg?raw";
import evadeSvg from "./icons/family_evade.svg?raw";
import gritSvg from "./icons/family_grit.svg?raw";

// 계열의 키(CONFIG.base.families의 키) → SVG 글. 파일 맨 위의 설명 주석은 떼어 냅니다
const FAMILY_SVG = {
  combo: stripComment(comboSvg),
  heavy: stripComment(heavySvg),
  evade: stripComment(evadeSvg),
  grit: stripComment(gritSvg),
};

function stripComment(text) {
  return text.replace(/<!--[\s\S]*?-->/g, "").trim();
}

// 계열 아이콘의 HTML. 글자 사이에 끼워 넣는 작은 그림이고 크기는 글자 크기를 따라갑니다(.famIcon. 스타일은 index.html).
// 모르는 계열이면 빈 문자열
export function familyIconHtml(key) {
  const svg = FAMILY_SVG[key];
  return svg ? '<span class="famIcon">' + svg + "</span>" : "";
}
