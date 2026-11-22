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
import attackSvg from "./icons/role_attack.svg?raw";
import defenseSvg from "./icons/role_defense.svg?raw";
import mobilitySvg from "./icons/role_mobility.svg?raw";
import utilitySvg from "./icons/role_utility.svg?raw";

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

// 역할 마크(2026-11-22. UI 키트): 선택지의 역할(CONFIG.base.roles의 키)을 알리는 무채색 아이콘.
//   공격 = 검, 방어 = 방패, 기동 = 겹화살표, 보조 = 마주 보는 꺾쇠 둘과 가운데의 네모(디렉터가 후보 셋 가운데 C로 정함.
//   고르지 않은 후보 A, B는 icons/role_utility_a.svg, _b.svg에 남겨 두었습니다)
// 아직 게임 화면에는 쓰지 않습니다(역할은 화면에 나오지 않습니다). 스타일은 src/ui/kit.css의 .uk-icon
const ROLE_SVG = {
  attack: stripComment(attackSvg),
  defense: stripComment(defenseSvg),
  mobility: stripComment(mobilitySvg),
  utility: stripComment(utilitySvg),
};

// 역할 마크의 HTML(UI 키트의 아이콘 부품). 모르는 역할이면 빈 문자열
export function roleIconHtml(key) {
  const svg = ROLE_SVG[key];
  return svg ? '<span class="uk-icon">' + svg + "</span>" : "";
}
