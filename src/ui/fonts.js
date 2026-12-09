// ─────────────────────────────────────────────
// 글꼴(2026-12-10. 남은 일 6번)
//
// 글꼴은 둘입니다: 본문(프리텐다드)과 제목(명조. 지금은 후보 셋을 견주는 중).
//   글꼴 파일은 public/fonts/의 서브셋(게임이 쓰는 글자만. tools/subset-fonts.mjs)이고 @font-face는 fonts.css(자동 생성)에 있습니다.
//   어느 요소가 어느 글꼴인지는 CSS가 변수 둘로 정합니다: --font-body(나머지 전부), --font-title(제목: index.html의 "제목 글꼴" 규칙).
//   이 파일은 그 변수에 값을 넣고(applyFonts), 제목 후보를 바꾸고(setTitleFont), 캔버스에 글을 그리는 쪽에 글꼴 이름을 내줍니다(canvasFont).
// 글꼴이 늦게 와도 글은 비지 않습니다(font-display: swap): 올 때까지 SYSTEM의 시스템 글꼴로 보이다가 바뀝니다.
// 캔버스에 그린 글(room.js의 꼬리표)은 그린 뒤에 바뀌지 않으므로, 게임을 시작하기 전에 본문 글꼴을 잠깐 기다립니다(loadFonts. main.js)
// **.css를 불러오므로 tools/의 노드 스크립트에서는 이 파일을 불러오지 않습니다**
// ─────────────────────────────────────────────
import "./fonts.css";
import { CONFIG } from "../config.js";

// 글꼴을 넣기 전에 쓰던 시스템 글꼴의 차례(글꼴 파일이 오기 전, 서브셋에 없는 글자, 제목 후보 "지금(시스템)")
const SYSTEM = '"Pretendard", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif';

let titleId = CONFIG.ui.fonts.title;

export function bodyStack() {
  return '"' + CONFIG.ui.fonts.body + '", ' + SYSTEM;
}

// 제목의 글꼴 차례: 후보의 글꼴 → (그 글꼴에 없는 글자는) 본문 글꼴 → 시스템 글꼴. "지금(시스템)"은 글꼴을 넣기 전의 차례 그대로
export function titleStack() {
  const face = CONFIG.ui.fonts.titles[titleId];
  return face && face.family ? '"' + face.family + '", ' + bodyStack() : SYSTEM;
}

export function applyFonts() {
  const style = document.documentElement.style;
  style.setProperty("--font-body", bodyStack());
  style.setProperty("--font-title", titleStack());
}

export function titleFontId() { return titleId; }
export function titleFontName() { return CONFIG.ui.fonts.titles[titleId].name; }

// 제목 글꼴을 바꿉니다(개발자 모드의 "제목 글꼴"). 글꼴 파일은 처음 쓰일 때 브라우저가 받습니다
export function setTitleFont(id) {
  if (!CONFIG.ui.fonts.titles[id]) return false;
  titleId = id;
  applyFonts();
  return true;
}

export function nextTitleFont() {
  const ids = Object.keys(CONFIG.ui.fonts.titles);
  setTitleFont(ids[(ids.indexOf(titleId) + 1) % ids.length]);
  return titleId;
}

// 캔버스에 글을 그릴 때의 글꼴(ctx.font에 넣는 글). 꼬리표는 본문 글꼴입니다
export function canvasFont(weight, px) {
  return weight + " " + px + "px " + bodyStack();
}

// 본문 글꼴과 지금의 제목 글꼴을 받아 둡니다. 다 받았거나 CONFIG.ui.fonts.waitMs가 지나면 끝납니다(끝난 값: 다 받았으면 true).
// 기다리는 이유는 캔버스의 꼬리표 하나입니다: 글꼴이 오기 전에 그리면 시스템 글꼴로 그려진 채 남습니다.
// 시간이 지나도록 못 받았으면 게임은 그대로 시작하고, 나중에 글꼴이 오면 onLate를 한 번 부릅니다(로비의 꼬리표를 다시 그리게)
export function loadFonts(onLate) {
  if (!document.fonts || !document.fonts.load) return Promise.resolve(false);
  const sample = "가0A";
  const wanted = [document.fonts.load("700 16px " + JSON.stringify(CONFIG.ui.fonts.body), sample)];
  const face = CONFIG.ui.fonts.titles[titleId];
  if (face && face.family) wanted.push(document.fonts.load("700 16px " + JSON.stringify(face.family), sample));
  let done = false, late = false;
  const all = Promise.all(wanted).then(function () {
    done = true;
    if (late && onLate) onLate();
    return true;
  }).catch(function () { return false; });   // 글꼴을 못 받아도 게임은 시스템 글꼴로 돕니다
  const timeout = new Promise(function (resolve) {
    setTimeout(function () { if (!done) late = true; resolve(false); }, CONFIG.ui.fonts.waitMs);
  });
  return Promise.race([all, timeout]);
}
