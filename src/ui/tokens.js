import { CONFIG } from "../config.js";

// ─────────────────────────────────────────────
// UI 토큰 (디렉터, 2026-11-22. docs/style/design_language.md의 6번 "맵 → UI 번역표")
//
// UI의 색을 따로 정하지 않고 맵의 색(바이옴 토큰)에서 계산합니다. 맵이 환경색에 배수를 곱해 쓰는 것과 같은 방식입니다.
// 두 벌을 같은 계산식으로 만듭니다
//   farm   지금 바이옴에서 계산합니다(바이옴이 바뀌면 따라갑니다). 파밍 HUD가 씁니다
//   lobby  로비 팔레트에서 계산합니다(고정). 로비의 UI가 씁니다
// 한 벌의 항목(계산의 배수는 CONFIG.ui.tokens)
//   panel      패널 배경 = wall × 0.62(닫힌 문짝의 어두운 돌과 같은 계산). 불투명도 0.85
//   panelTop   패널 윗변의 가는 줄 = panel보다 한 단계 밝은 색(wall 그대로)
//   face       버튼·슬롯의 면 = wall × 0.85(패널보다 조금 밝은 돌)
//   line       평소의 선 = floor × 1.45(외곽 띠의 새긴 무늬와 같은 색)
//   glow       발광선 = lightColor × 0.7(빛을 받아 드러난 무늬와 같은 색). 반응할 때만 켭니다
//   glowCore   바닥등 틈의 가운데 = glow를 흰색 쪽으로 70% 섞은 색(진행 막대의 채움, 누른 버튼)
//   gap        슬롯 사이의 틈 = shadowColor × 0.7(타일의 줄눈과 같은 색. 가장 어두운 색)
//   hole       빈 슬롯의 네모 = panel보다 한 단계 어두운 색
//   trim       시계의 판과 눈금 = 바이옴의 trim
// 고정 항목(바이옴과 관계없음): 신호색, 등급색 넷, 정보색(문의 방 종류, 재화), 글자색, 글자의 외곽선.
//   순백(#ffffff)은 피격 연출 전용이라 따로 둡니다(hit). 글자와 선에는 쓰지 않습니다
//
// 곱하는 방법은 맵과 같습니다: 돌의 색(panel, line 등)은 화면에 보이는 값(sRGB)에 곱하고(roomart.js의 shade),
// 빛의 색(glow)은 빛의 양(선형 값)에 곱합니다(Three.js의 색 곱셈). 그래야 UI의 선이 맵의 띠와 같은 색이 됩니다.
//
// 이 파일은 CONFIG만 읽습니다(Three.js도, 화면도 쓰지 않음). 그래서 tools/의 노드 스크립트(tools/make-ui-kit.mjs)도 그대로 불러 씁니다.
// 화면에 적용하는 것은 applyUiTokens: 요소에 CSS 변수(--ui-…)로 넣고, 스타일(src/ui/kit.css)은 그 변수만 씁니다
// ─────────────────────────────────────────────

// 0xrrggbb → [r, g, b] (0 ~ 1. 화면에 보이는 값)
function parts(hex) {
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}

function toLinear(v) {
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function toSeen(v) {
  return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

function clamp(v) {
  return Math.max(0, Math.min(1, v));
}

// 돌의 색을 factor배(화면에 보이는 값에 곱함. roomart.js의 shade와 같은 계산)
function shade(rgb, factor) {
  return rgb.map(function (v) { return clamp(v * factor); });
}

// 빛의 색을 factor배(빛의 양에 곱함. 맵의 "조명색 × 0.7"과 같은 계산)
function dim(rgb, factor) {
  return rgb.map(function (v) { return clamp(toSeen(toLinear(v) * factor)); });
}

// 두 색을 화면에 보이는 값 기준으로 섞습니다(t = 0이면 a, 1이면 b)
function mix(a, b, t) {
  return a.map(function (v, i) { return v + (b[i] - v) * t; });
}

function css(rgb) {
  return "#" + rgb.map(function (v) { return Math.round(v * 255).toString(16).padStart(2, "0"); }).join("");
}

function rgba(rgb, alpha) {
  return "rgba(" + rgb.map(function (v) { return Math.round(v * 255); }).join(", ") + ", " + alpha + ")";
}

// 상대 휘도(눈에 보이는 밝기. 0 검정 ~ 1 흰색). "#rrggbb" 글자를 받습니다. 테스트 페이지의 휘도 표가 씁니다
export function luminance(cssColor) {
  const hex = parseInt(cssColor.slice(1), 16);
  const c = parts(hex).map(toLinear);
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

// 바이옴(팔레트) 하나에서 계산한 토큰 한 벌. 값은 전부 CSS 색 글자("#rrggbb" 또는 "rgba(…)")
export function tokensFromPalette(palette) {
  const rule = CONFIG.ui.tokens;
  const wall = parts(palette.wall);
  const floor = parts(palette.floor);
  const panel = shade(wall, rule.panel);
  const glow = dim(parts(palette.lightColor), CONFIG.env.edgeGlow.litBright);
  return {
    panel: rgba(panel, rule.panelAlpha),       // 패널 배경(반투명)
    panelSolid: css(panel),                    // 같은 색의 불투명한 값(휘도를 재거나 불투명한 판이 필요할 때)
    panelTop: css(shade(wall, rule.panelTop)),
    face: css(shade(wall, rule.face)),
    line: css(shade(floor, CONFIG.env.edgeGlow.lineShade)),
    glow: css(glow),
    glowCore: css(mix(glow, [1, 1, 1], CONFIG.env.floorLamp.slitWhite)),
    gap: css(shade(parts(palette.shadowColor), CONFIG.env.floorLight.seam.shade)),
    hole: css(shade(panel, rule.hole)),
    trim: css(parts(palette.trim)),
  };
}

// 토큰 한 벌을 돌려줍니다.
//   set    "farm"(지금 바이옴. 기본) 또는 "lobby"(로비 팔레트)
//   biome  farm일 때 바이옴의 이름을 따로 줄 수 있습니다(테스트 페이지가 바이옴마다 보여 줄 때). 적지 않으면 지금 바이옴(CONFIG.env.biome)
export function uiTokens(set, biome) {
  const name = set === "lobby" ? CONFIG.lobby.biome : biome || CONFIG.env.biome;
  return tokensFromPalette(CONFIG.env.biomes[name]);
}

// 바이옴과 관계없는 고정 토큰. 값과 뜻은 CONFIG의 것을 그대로 가져옵니다(새 색을 만들지 않습니다)
export function fixedTokens() {
  const colors = CONFIG.colors;
  const hex = function (value) { return css(parts(value)); };
  const fixed = CONFIG.ui.fixed;
  const result = {
    ink: fixed.ink,           // 글자
    dim: fixed.dim,           // 흐린 글자
    outline: fixed.outline,   // 글자의 외곽선(캐릭터의 외곽선과 같은 색)
    hit: fixed.hit,           // 순백: 피격 연출 전용. 글자와 선에는 쓰지 않습니다
    reward: hex(colors.reward),   // 신호색: 금 = 보상
    danger: hex(colors.danger),   // 신호색: 보라 = 위험, 침식
    health: hex(colors.health),   // 적의 체력 막대(빨강. "빨강은 신화 전용"의 예외)
  };
  CONFIG.grades.forEach(function (grade, index) { result["grade" + index] = grade.css; });        // 등급색 넷(일반, 레어, 전설, 신화)
  for (const kind in colors.roomType) result["door-" + kind] = hex(colors.roomType[kind]);       // 정보색: 문의 방 종류
  for (const coin of CONFIG.loot.coins) result["coin-" + coin.id] = hex(coin.color);              // 정보색: 재화(동, 은, 금)
  result["coin-stone"] = hex(CONFIG.stone.looks[CONFIG.stone.look].color);                        // 정보색: 무기 강화석
  return result;
}

// 패널의 9-슬라이스 그림(SVG를 주소 글로 만든 것). CSS의 border-image로 씁니다(그림의 가장자리 SLICE픽셀이 테두리).
//   가는 선 두 줄(바깥 선, 안쪽 선): 선의 굵기 = 테두리 폭의 4.5%, 가장자리에서 10%(외곽 띠와 같은 비율)
//   윗변의 가는 줄(panelTop): 바깥 선 바로 아래
//   big이면 네 귀퉁이에 回 장식(외곽 띠의 귀퉁이를 한 겹 줄인 것). 큰 패널에만 씁니다
export const PANEL_SLICE = 32;
export function panelImage(tokens, big) {
  const size = PANEL_SLICE * 3;
  const edge = PANEL_SLICE * 0.10;          // 가장자리에서 바깥 선까지
  const stroke = PANEL_SLICE * 0.045;       // 선의 굵기
  const inner = PANEL_SLICE - edge;         // 안쪽 선의 자리
  const box = function (inset, color, width) {
    return "<rect x='" + inset + "' y='" + inset + "' width='" + (size - inset * 2) + "' height='" + (size - inset * 2) + "' fill='none' stroke='" + color + "' stroke-width='" + width + "'/>";
  };
  let svg = "<svg xmlns='http://www.w3.org/2000/svg' width='" + size + "' height='" + size + "' shape-rendering='crispEdges'>";
  svg += "<rect width='" + size + "' height='" + size + "' fill='" + tokens.panel + "'/>";
  svg += "<rect x='" + edge + "' y='" + (edge + stroke) + "' width='" + (size - edge * 2) + "' height='" + stroke + "' fill='" + tokens.panelTop + "'/>";   // 윗변의 가는 줄
  svg += box(edge, tokens.line, stroke) + box(inner, tokens.line, stroke);
  if (big) {
    // 回: 귀퉁이 정사각형 안의 네모 고리 + 가운데 점
    const a = PANEL_SLICE * 0.30;
    const b = PANEL_SLICE * 0.70;
    const c = PANEL_SLICE * 0.44;
    for (const x of [0, size - PANEL_SLICE]) {
      for (const y of [0, size - PANEL_SLICE]) {
        svg += "<rect x='" + (x + a) + "' y='" + (y + a) + "' width='" + (b - a) + "' height='" + (b - a) + "' fill='none' stroke='" + tokens.line + "' stroke-width='" + stroke + "'/>";
        svg += "<rect x='" + (x + c) + "' y='" + (y + c) + "' width='" + (PANEL_SLICE - c * 2) + "' height='" + (PANEL_SLICE - c * 2) + "' fill='" + tokens.line + "'/>";
      }
    }
  }
  svg += "</svg>";
  return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
}

// 토큰을 CSS 변수의 묶음으로: { "--ui-panel": "rgba(…)", … }. 한 벌의 것과 고정 토큰을 같이 담습니다
export function uiTokenVars(set, biome) {
  const tokens = uiTokens(set, biome);
  const vars = {};
  const kebab = function (name) { return name.replace(/[A-Z]/g, function (c) { return "-" + c.toLowerCase(); }); };
  for (const name in tokens) vars["--ui-" + kebab(name)] = tokens[name];
  vars["--ui-panel-image"] = panelImage(tokens, false);
  vars["--ui-panel-image-big"] = panelImage(tokens, true);
  const fixed = fixedTokens();
  for (const name in fixed) vars["--ui-" + kebab(name)] = fixed[name];
  return vars;
}

// 요소에 토큰을 CSS 변수로 넣습니다(그 요소와 그 안의 부품이 그 색을 씁니다).
// 파밍 HUD는 바이옴이 바뀔 때마다 applyUiTokens(hud, "farm")을 다시 부르고, 로비의 창은 "lobby"로 한 번만 부릅니다
export function applyUiTokens(element, set, biome) {
  const vars = uiTokenVars(set, biome);
  for (const name in vars) element.style.setProperty(name, vars[name]);
}
