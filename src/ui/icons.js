// ─────────────────────────────────────────────
// UI 아이콘 (디렉터, 2026-11-22)
//
// 계열(연타, 강타, 회피, 집념, 소환)은 색이 아니라 무채색 아이콘의 모양으로만 구분합니다. 그래서 계열에는 색이 없습니다.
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
import summonSvg from "./icons/family_summon.svg?raw";
import attackSvg from "./icons/role_attack.svg?raw";
import defenseSvg from "./icons/role_defense.svg?raw";
import mobilitySvg from "./icons/role_mobility.svg?raw";
import utilitySvg from "./icons/role_utility.svg?raw";
import roomNormalSvg from "./icons/room_normal.svg?raw";
import roomEliteSvg from "./icons/room_elite.svg?raw";
import roomGoldSvg from "./icons/room_gold.svg?raw";
import roomAltarSvg from "./icons/room_altar.svg?raw";
import roomReturnSvg from "./icons/room_return.svg?raw";
import { CONFIG } from "../config.js";

// 계열의 키(CONFIG.base.families의 키) → SVG 글. 파일 맨 위의 설명 주석은 떼어 냅니다
const FAMILY_SVG = {
  combo: stripComment(comboSvg),
  heavy: stripComment(heavySvg),
  evade: stripComment(evadeSvg),
  grit: stripComment(gritSvg),
  summon: stripComment(summonSvg),   // 소환(2026-11-28. D-2단계): 뾰족한 귀가 둘 달린 머리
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

// 역할 마크의 SVG 글(퍼크 카드가 제 틀 안에 넣습니다). 모르는 역할이면 빈 문자열
export function roleIconSvg(key) {
  return ROLE_SVG[key] || "";
}

// 역할 마크의 HTML(UI 키트의 아이콘 부품). 모르는 역할이면 빈 문자열
export function roleIconHtml(key) {
  const svg = ROLE_SVG[key];
  return svg ? '<span class="uk-icon">' + svg + "</span>" : "";
}

// 방 종류 아이콘(2026-11-22): 문의 팻말에 그리는 그림. 일반 전투 = 엇갈린 검, 엘리트 = 뿔 셋의 관, 황금 상자 = 상자, 침식 제단 = 받침 위의 마름모.
// 팻말은 3D 화면 안의 그림판(캔버스)에 그리므로 HTML이 아니라 선의 길(SVG의 path d 글)을 돌려줍니다. 24 × 24 칸 기준이고 선으로만 그립니다
// "return"은 방 종류가 아니라 귀환 계단의 팻말에 그리는 그림입니다(내려가는 계단과 아래 화살표. 2026-11-23)
const ROOM_SVG = { normal: roomNormalSvg, elite: roomEliteSvg, gold: roomGoldSvg, altar: roomAltarSvg, return: roomReturnSvg };
const roomPaths = {};
export function roomIconPaths(kind) {
  if (!ROOM_SVG[kind]) return [];
  if (!roomPaths[kind]) {
    roomPaths[kind] = [];
    const found = stripComment(ROOM_SVG[kind]).matchAll(/ d="([^"]+)"/g);
    for (const m of found) roomPaths[kind].push(m[1]);
  }
  return roomPaths[kind];
}

// 유물의 그림(디렉터, 2026-12-10): 디렉터의 손그림을 줄인 것(public/ui/relics/<유물 id>.webp. npm run relics. 값은 CONFIG.relics.art).
// 쓰는 곳은 전부 이 함수 하나를 거칩니다: 제단의 유물 화면과 시작 로비의 유물 진열대의 창(shop.js), 유물의 설명 풍선과 화면의 유물 줄(relicbar.js).
// 크기는 놓인 자리의 글자 크기(1em = 칸의 한 변)이고 그림이 칸을 꽉 채웁니다(스타일은 index.html의 .relicIcon).
// 그림을 받지 못하면(파일이 없는 새 유물) 그전의 임시 아이콘(육각 틀 + 이름의 첫 글자. 2026-11-27)이 대신 나옵니다: .noPic
const relicArt = CONFIG.relics.art;
export function relicImageUrl(relic) {
  return import.meta.env.BASE_URL + relicArt.folder + relic.id + relicArt.ext;
}
export function relicIconHtml(relic) {
  return '<span class="relicIcon" data-letter="' + relic.name.charAt(0) + '"><svg viewBox="0 0 24 24"><polygon points="12,1.5 21,6.75 21,17.25 12,22.5 3,17.25 3,6.75" fill="none" stroke="currentColor" stroke-width="1.6"/>' +
    '<polygon points="12,5 18,8.5 18,15.5 12,19 6,15.5 6,8.5" fill="currentColor" fill-opacity="0.16"/></svg>' +
    '<img src="' + relicImageUrl(relic) + '" alt="" draggable="false" onerror="this.parentNode.classList.add(\'noPic\')"></span>';
}

// 유물 그림을 미리 받아 둡니다(main.js가 게임을 시작한 뒤에 부릅니다): 처음 불러오기를 막지 않고 뒤에서 받습니다.
// 받아 두지 않으면 유물을 얻은 순간(날아가는 아이콘)과 창을 연 순간에 그림이 비어 있다가 늦게 나옵니다
const warmed = [];
export function preloadRelicImages() {
  if (warmed.length > 0) return;
  for (const relic of CONFIG.relics.list) {
    const image = new Image();
    image.decoding = "async";
    image.src = relicImageUrl(relic);
    warmed.push(image);   // 들고 있어야 브라우저가 풀어 둔 그림을 버리지 않습니다
  }
}
