import "./winlook.css";
import { CONFIG } from "../config.js";

// ─────────────────────────────────────────────
// 창 재질(디렉터, 2026-12-10. 남은 일 7번. **비교 중**: 개발자 모드의 "창 재질" 버튼)
//
// 창 다섯(퍼크 상인, 유물 상인, 캐릭터 교체, 침식 제단, 결과 화면)의 바탕과 테두리를 석판으로 그릴지를 정합니다.
//   창의 내용은 저마다 .winSlab 하나에 싸여 있습니다(shop.js, character.js, altar.js, index.html의 #result).
//   "지금"이면 그 틀은 없는 것처럼 지나가고(display: contents: 배치가 그전과 같습니다), "석판"이면 그 틀이 석판 한 장이 됩니다.
//   이 파일은 body에 win-stone 클래스를 붙이고 떼기만 합니다. 겉모습은 winlook.css, 석판의 그림은 tools/bake-stone.mjs ui
//   (퍼크 3택 창, 안내판의 창, 유물 진열대의 창, 개발자 모드의 패널은 대상이 아닙니다: 디렉터가 "이번에는 다섯만")
// **.css를 불러오므로 tools/의 노드 스크립트에서는 이 파일을 불러오지 않습니다**
// ─────────────────────────────────────────────

const looks = CONFIG.ui.stoneUi.windows;
let lookId = looks[CONFIG.ui.stoneUi.window] ? CONFIG.ui.stoneUi.window : "now";

export function applyWindowLook() {
  document.body.classList.toggle("win-stone", lookId === "stone");
}

export function windowLookId() { return lookId; }
export function windowLookName() { return looks[lookId].name; }

export function setWindowLook(id) {
  if (!looks[id]) return false;
  lookId = id;
  applyWindowLook();
  return true;
}

export function nextWindowLook() {
  const ids = Object.keys(looks);
  setWindowLook(ids[(ids.indexOf(lookId) + 1) % ids.length]);
  return lookId;
}
