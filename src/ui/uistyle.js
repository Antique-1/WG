import { CONFIG } from "../config.js";
import { setClockLook } from "../clock.js";
import { setWindowLook } from "./winlook.js";
import "./system.css";

// ─────────────────────────────────────────────
// UI 스타일(디렉터, 2026-12-10): "시스템"(웹소설의 시스템 창: 반투명한 짙은 남색 판 + 얇은 하늘색 선. 기본) / "석판"(그전의 석판 재질)
//
//   개발자 모드의 "UI 스타일" 버튼 하나가 바꿉니다(그전의 "시계 모양"·"창 재질" 버튼 둘을 합쳤습니다).
//   스타일 하나 = body의 클래스(ui-system) + 시계 모양(clock.js) + 창 재질(winlook.js)의 묶음입니다(CONFIG.ui.styles).
//     시스템: body.ui-system(겉모습은 ui/system.css. 색·선·빛 번짐의 값은 그 파일의 --sys-… 토큰) · 시계 "지금"(석판 틀 없음) · 창 "지금"(석판 그림 없음)
//     석판:   시계 "석판 틀" · 창 "석판" · 퍼크 카드의 석판 틀(석판의 그림 stone_*.webp와 코드는 지우지 않았습니다: 이 스타일에서만 받습니다)
//   바꾸는 것은 겉모습뿐입니다(글, 배치, 기능은 그대로)
// **.css를 불러오므로 tools/의 노드 스크립트에서는 이 파일을 불러오지 않습니다**
// ─────────────────────────────────────────────

const styles = CONFIG.ui.styles;
let styleId = styles[CONFIG.ui.style] ? CONFIG.ui.style : "system";

export function applyUiStyle() {
  const style = styles[styleId];
  document.body.classList.toggle("ui-system", styleId === "system");
  setClockLook(style.clock);
  setWindowLook(style.window);
}

export function uiStyleId() { return styleId; }
export function uiStyleName() { return styles[styleId].name; }

export function setUiStyle(id) {
  if (!styles[id]) return false;
  styleId = id;
  applyUiStyle();
  return true;
}

export function nextUiStyle() {
  const ids = Object.keys(styles);
  setUiStyle(ids[(ids.indexOf(styleId) + 1) % ids.length]);
  return styleId;
}
