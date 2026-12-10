import { CONFIG } from "./config.js";
import { game } from "./state.js";
import { spendTime, canSpendTime } from "./timer.js";
import {
  perkById, perkEffect, plainEffect, effectHtml, familyProgress, ownedEntries, upgradeBlock, upgradeEntry, discardEntry, canReplace, isGate,
  relicById, ownedRelics, availableRelics, takeRelic, startRelics, setStartRelic, workshopPrice, freeRerollsLeft, runTotalTime,
} from "./perk.js";
import { getDamage, getAttackInterval, getRollCooldown } from "./progress.js";
import { openPicker, refreshPicker, closePicker, resetPicker, pickerOpen } from "./perkpick.js";
import { perkCardHtml, pipsHtml, bindKeywordTips, hideKeywordTip, revealTimes } from "./ui/perkcard.js";
import { familyIconHtml, relicIconHtml } from "./ui/icons.js";
import { playSound } from "./sound.js";
import "./ui/kit.css";
import "./ui/store.css";

// ─────────────────────────────────────────────
// 정비소의 상점(디렉터, 2026-11-27. B-2단계): 상인과 상호작용하면 열리는 창. **화폐는 시간 하나입니다.**
// **상점은 둘입니다(디렉터, 2026-11-27. 처음에는 한 창에 세 부분이었습니다)**: 퍼크 상인(퍼크 뽑기 + 가진 퍼크 관리. openShop)과
// 유물 상인(유물. openRelicShop). 정비소에 시설이 따로 서 있고(lobby.js), 창의 요소와 규칙은 같이 씁니다(아래의 mode)
// 시계에 남은 시간으로 사고, 사는 순간 시계에서 빠집니다. 사고 나서도 시간이 남아야 살 수 있습니다(timer.js의 spendTime).
// 여기서 쓰고 남은 시간이 보스전의 시간입니다. 사는 것 말고는 정비소에서 시계가 흐르지 않습니다.
//
// 물건은 세 가지입니다(앞의 둘은 퍼크 상인, 셋째는 유물 상인. 값은 CONFIG.workshop.prices. 전부 임시값)
//   퍼크 뽑기        **버튼을 누르는 순간 draw초를 내고** 3택이 뜹니다(perkpick.js의 창). 닫을 수 없고 반드시 하나를 고르며,
//                    고르면 이 창으로 돌아옵니다(한 번에 하나씩. 더 사려면 다시 누릅니다). 마음에 들지 않으면 리롤(reroll초).
//                    (디렉터, 2026-11-27: 처음에는 3장을 먼저 보고 고를 때 시간이 빠졌고, 고르면 다음 3장이 이어서 나왔습니다.
//                     보고 나서 살지 말지 고르는 구조가 되고, 원하는 만큼만 사고 멈추기가 어려워서 바꿨습니다)
//   가진 퍼크 관리   가진 퍼크를 계열별로 보여 주고(이름, 등급 색, 세트 진행도), 하나를 고르면 셋 가운데 하나를 합니다
//                      등급 올리기(upgrade초)  그 하나의 등급을 한 단계(신화가 끝). 카드가 새 등급의 색으로 점등합니다
//                      교체(swap초)            그 하나를 버리고 같은 계열의 다른 퍼크 3택(그 퍼크 자신은 나오지 않음. 반드시 하나. 리롤 가능)
//                      버리기(무료)            그 하나를 없앱니다. 세트 진행도도 그만큼 줄어듭니다.
//                                              무료이고 되돌릴 수 없어서 한 번 더 묻습니다(디렉터, 2026-11-27): 버튼이 "버립니다 / 취소"로 바뀝니다
//                    "항상" 퍼크를 여러 번 골랐으면 고른 한 번 한 번이 목록에 따로따로 있고, 고른 그 하나만 바뀝니다(perk.js의 each)
//   유물             유물 상인을 처음 열 때 가지지 않은 정비소 유물(group "shop")을 전부 진열합니다(relicSlots칸. 디렉터, 2026-11-29). 산 칸은 빕니다
// 살 수 없는 버튼은 흐리게 하고 이유를 꼬리표로 붙입니다("시간이 모자랍니다" 등).
// 유물이 바꾸는 값(2026-11-29. D-3단계): "단골손님"이 있으면 모든 값이 20% 내려가고(초 단위로 올림. 아래 price), "무료 재추첨"이 있으면 리롤 처음 3번이 무료입니다(rerollCost)
//
// **시작 유물 고르기(openStartRelics. 디렉터, 2026-11-29)**: 시작 로비의 유물 진열대가 여는 창. 상점이 아니지만(전부 무료) 같은 요소와 같은 부품을 써서 여기에 있습니다(mode "start").
//   시작 유물의 목록에서 하나를 고릅니다. 고른 것을 다시 누르면 내려놓고, 다른 것을 누르면 바꿉니다. 고르지 않고 닫아도 됩니다.
//   고르는 순간 바로 가집니다(유물 줄, 퍼크, 전체 시간. perk.js의 setStartRelic). 대문에 들어가면 이 창을 열 수 없으므로 그때 정해집니다
//
// 겉모습은 UI 키트(ui/kit.css의 패널, 버튼, 슬롯, 꼬리표)와 로비 토큰입니다. 이 창만의 배치는 ui/store.css. 완전 직각이고 큰 패널의 귀퉁이에 回.
// 뽑기 규칙과 가진 퍼크의 기록을 바꾸는 일은 perk.js, 3택 창의 화면은 perkpick.js에 있습니다. 창을 여는 것은 lobby.js(상인 시설)입니다.
// (그전: 2026-11-24 ~ 26에는 돈으로 3택만 팔았고, B-1단계에서 돈이 시간 15초로 바뀌었습니다)
// ─────────────────────────────────────────────
const prices = CONFIG.workshop.prices;
const storeEl = document.getElementById("store");
bindKeywordTips(storeEl);   // 효과문의 키워드에 마우스를 올리면 용어의 뜻이 뜹니다

let mode = "perk";        // 지금 열린 창: "altar" 시간의 제단(정비소. 2026-12-10) / "start" 시작 유물 고르기(시작 로비) / "perk" 퍼크 상인 · "relic" 유물 상인(그전의 창 둘. 게임에서는 열지 않습니다)
let justUp = "";          // 방금 승급한 카드("퍼크 id:몇 번째"). 다음에 그릴 때 그 카드가 새 등급으로 한 번 점등합니다(제단 창)
let altarPage = "menu";   // 제단 창의 화면: "menu" 박스 셋(열 때마다 여기서 시작) / "up" 퍼크 승급 / "relic" 유물 구입 (퍼크 뽑기는 화면이 없습니다: 박스에서 바로 3택 창)
let menuIndex = 0;        // 박스 셋 화면에서 밝게 켜진 박스(마우스를 올리거나 위·아래 키로 옮깁니다)
let onDone = null;        // 창을 닫았을 때 부를 함수(lobby.js가 캐릭터를 다시 움직이게 합니다)
let selected = null;      // 관리 칸에서 고른 것 { id 퍼크, index 그 퍼크의 몇 번째 것 }. 없으면 null
let cardMode = "none";    // 고른 퍼크의 카드를 다음에 그릴 때의 등장 연출("full" = 방금 등급이 올라 점등 / "none")
let confirming = false;   // 버리기를 한 번 눌러 "정말 버릴까요?"를 묻는 중인지(다른 퍼크를 고르거나 다른 일을 하면 풀립니다)

// 시간을 씁니다. kind: 무엇에 썼는지("draw" / "upgrade" / "swap" / "reroll" / "relic". 결과 화면과 기록에 종류별로 남깁니다). 썼으면 true
function pay(kind, seconds) {
  if (seconds <= 0) return true;
  if (!spendTime(seconds)) return false;
  game.spent[kind] += seconds;
  return true;
}

// 지금의 값(초): 기본값에 유물 "단골손님"의 할인을 넣습니다(kind: prices의 이름)
function price(kind) {
  return workshopPrice(prices[kind]);
}

// 지금 리롤 한 번의 값: 유물 "무료 재추첨"의 무료 횟수가 남아 있으면 0
function rerollCost() {
  return freeRerollsLeft() > 0 ? 0 : price("reroll");
}

// 리롤 버튼 옆의 글(무료가 남아 있을 때만)
function rerollNote() {
  const left = freeRerollsLeft();
  return left > 0 ? "무료 재추첨: " + left + "번 남음" : "";
}

// 3택 창에서 리롤했을 때: 시간을 냈으면 쓴 시간에 적고, 무료였으면 무료 횟수를 하나 씁니다
function noteReroll(kind, seconds) {
  if (kind !== "reroll") return;
  if (seconds > 0) game.spent.reroll += seconds;
  else game.freeRerollsUsed += 1;
}

// 진열할 유물을 정합니다(이번 판에 유물 상인을 처음 열 때 한 번): 가지지 않은 정비소 유물을 목록의 차례대로, relicSlots칸까지
function stockRelics() {
  if (game.shopRelics !== null) return;
  game.shopRelics = availableRelics("shop").slice(0, CONFIG.workshop.relicSlots).map(function (r) { return r.id; });
  game.shopShelf = game.shopRelics.slice();   // 산 칸도 무엇이었는지 남깁니다(산 박스에 그 유물의 그림)
}

// 값이 적힌 버튼 하나. why: 살 수 없는 이유(있으면 버튼을 흐리게 하고 꼬리표로 붙입니다)
function buttonHtml(id, label, seconds, why) {
  const cost = seconds > 0 ? '<b class="stCost">' + seconds + "초</b>" : '<b class="stCost">무료</b>';
  return '<div class="stBuy"><button class="uk-btn" id="' + id + '"' + (why ? " disabled" : "") + ">" + label + cost + "</button>" +
    (why ? '<span class="uk-tag stWhy">' + why + "</span>" : "") + "</div>";
}

// 시간이 모자라면 그 이유, 아니면 ""
function timeWhy(seconds) {
  return seconds > 0 && !canSpendTime(seconds) ? "시간이 모자랍니다" : "";
}

// 고른 것이 아직 있는지(버리거나 교체한 뒤에는 없습니다)
function selectedEntry() {
  if (!selected) return null;
  const owned = game.perks[selected.id];
  if (!owned || owned.each[selected.index] === undefined) return null;
  return { perk: perkById(selected.id), index: selected.index, rarity: owned.each[selected.index] };
}

// ── 화면 ──

function drawPanelHtml() {
  let html = '<section class="uk-panel big stCol stDraw"><h2>퍼크 뽑기</h2>';
  // 지금 시간으로 몇 번 뽑을 수 있는지: 내고 나서도 시간이 남아야 하므로(spendTime) 딱 나누어떨어지면 한 번이 빠집니다
  const draw = price("draw");
  const draws = Math.max(0, Math.ceil(game.time / draw) - 1);
  html += '<p class="stText">시간 ' + draw + "초를 내고 3장 가운데 하나를 고릅니다 (지금 시간으로 " + draws + "번 뽑을 수 있음)</p>";
  html += buttonHtml("stDraw", "퍼크 뽑기", draw, timeWhy(draw));
  html += '<p class="stText dim">리롤 ' + price("reroll") + "초: 뽑기와 교체에서 나온 3장을 다시 뽑습니다" + (rerollNote() ? " · " + rerollNote() : "") + "</p>";
  return html + "</section>";
}

function managePanelHtml() {
  const entries = ownedEntries();
  let html = '<section class="uk-panel big stCol stManage"><h2>가진 퍼크 관리</h2>';
  if (entries.length === 0) {
    return html + '<p class="stText dim">가진 퍼크가 없습니다</p></section>';
  }
  // 계열마다 한 줄: 계열 아이콘과 이름, 세트 진행도, 가진 것들의 꼬리표(등급 색 테두리 + 이름). 누르면 고릅니다
  html += '<div class="stFams">';
  for (const key in CONFIG.base.families) {
    const mine = entries.filter(function (e) { return e.perk.family === key; });
    const progress = familyProgress(key);
    html += '<div class="stFam' + (mine.length === 0 ? " none" : "") + '"><span class="stFamName">' + familyIconHtml(key) + CONFIG.base.families[key].name + "</span>" +
      pipsHtml(progress.count, -1, false) + '<span class="stTags">';
    for (const e of mine) {
      const on = selected && selected.id === e.perk.id && selected.index === e.index;
      html += '<button class="uk-tag stPerk' + (on ? " on" : "") + '" data-id="' + e.perk.id + '" data-index="' + e.index + '" style="color:' + CONFIG.grades[e.rarity].css + '">' + e.perk.name + "</button>";
    }
    html += "</span></div>";
  }
  html += "</div>";

  // 고른 것: 왼쪽에 그 퍼크의 카드, 오른쪽에 할 수 있는 일 셋
  const entry = selectedEntry();
  if (!entry) return html + '<p class="stText dim stPick">퍼크를 하나 고르면 등급을 올리거나, 같은 계열의 다른 퍼크로 바꾸거나, 버릴 수 있습니다</p></section>';
  const grade = CONFIG.grades[entry.rarity];
  const block = upgradeBlock(entry.perk.id, entry.index);
  const next = block === "max" ? null : CONFIG.grades[entry.rarity + 1];
  html += '<div class="stDetail"><div class="stCard">' + perkCardHtml({ perk: entry.perk, rarity: entry.rarity }, 0, cardMode, "owned") + "</div>";
  html += '<div class="stActs">';
  // 등급 올리기: 지금 값 → 다음 값을 같이 적습니다
  const last = grade.name.charCodeAt(grade.name.length - 1);
  const josa = (last - 0xac00) % 28 === 0 ? "가" : "이";   // 받침이 있으면 "이"(전설이), 없으면 "가"(신화가)
  let upWhy = block === "max" ? grade.name + josa + " 끝입니다" : block === "cap" ? "합친 값이 상한입니다" : timeWhy(price("upgrade"));
  html += '<p class="stText"><span style="color:' + grade.css + '">' + grade.name + "</span>" +
    (next ? ' → <span style="color:' + next.css + '">' + next.name + "</span> · " + plainEffect(perkEffect(entry.perk, entry.perk.values[entry.rarity + 1])) : " · 가장 높은 등급") + "</p>";
  html += buttonHtml("stUpgrade", "등급 올리기", price("upgrade"), upWhy);
  // 교체: 같은 계열에서 대신 나올 퍼크가 있어야 합니다
  // 계열의 문을 여는 간판 퍼크(그림자 펫)는 교체할 수 없습니다(바꾸면 그 계열의 나머지가 쓸모없어집니다. 버리기는 됩니다. 2026-11-28)
  const swapWhy = isGate(entry.perk.id) ? "간판 퍼크는 교체할 수 없습니다" : !canReplace(entry.perk.id) ? "바꿀 퍼크가 없습니다" : timeWhy(price("swap"));
  html += '<p class="stText">같은 계열(' + CONFIG.base.families[entry.perk.family].name + ")의 다른 퍼크 3장 가운데 하나로 바꿉니다</p>";
  html += buttonHtml("stSwap", "교체", price("swap"), swapWhy);
  // 버리기: 무료이고 되돌릴 수 없어서 한 번 더 묻습니다. 새 창을 띄우지 않고 그 자리의 버튼이 "버립니다 / 취소"로 바뀝니다
  if (confirming) {
    html += '<p class="stText"><b>정말 버릴까요?</b> 버릴 퍼크: ' + entry.perk.name + " · 되돌릴 수 없고 세트 진행도가 하나 줄어듭니다</p>";
    html += '<div class="stBuy"><button class="uk-btn" id="stDiscardYes">버립니다</button><button class="uk-btn" id="stDiscardNo">취소</button></div>';
  } else {
    html += '<p class="stText">이 퍼크를 없앱니다. 세트 진행도가 하나 줄어듭니다</p>';
    html += buttonHtml("stDiscard", "버리기", price("discard"), "");
  }
  return html + "</div></div></section>";
}

function relicPanelHtml() {
  let html = '<section class="uk-panel big stCol stRelics"><h2>유물</h2>';
  html += '<p class="stText dim">판의 규칙을 바꾸는 패시브. 칸 제한이 없고 같은 유물은 하나만 가집니다</p><div class="stShelf">';
  const stock = game.shopRelics || [];
  for (let i = 0; i < CONFIG.workshop.relicSlots; i++) {
    const relic = stock[i] ? relicById(stock[i]) : null;
    if (!relic) {
      // 산 칸(또는 진열할 것이 없던 칸): 빈 슬롯
      html += '<div class="stRelic gone"><span class="uk-slot empty"></span><span class="stRelicText"><b class="dim">' + (stock[i] === null ? "샀습니다" : "진열할 유물이 없습니다") + "</b></span></div>";
      continue;
    }
    html += '<div class="stRelic"><span class="uk-slot">' + relicIconHtml(relic) + '</span><span class="stRelicText"><b>' + relic.name + "</b><span>" + effectHtml(relic.text) + "</span></span>" +
      buttonHtml("stRelic" + i, "사기", workshopPrice(relic.price), timeWhy(workshopPrice(relic.price))) + "</div>";
  }
  html += "</div>";
  // 가진 유물
  const mine = ownedRelics();
  html += '<p class="stText dim stMine">가진 유물 ' + mine.length + "개" + (mine.length > 0 ? ": " + mine.map(function (r) { return r.name; }).join(", ") : "") + "</p>";
  return html + "</section>";
}

// 시작 유물 고르기(시작 로비의 유물 진열대): 시작 유물의 목록을 3칸씩 놓습니다. 칸마다 아이콘, 이름, 효과문, 버튼(고르기 / 내려놓기). 전부 무료
function startPanelHtml() {
  const list = startRelics();
  const mine = game.startRelic ? relicById(game.startRelic) : null;
  let html = '<section class="uk-panel big stCol stRelics"><h2>시작 유물</h2>';
  html += '<p class="stText dim">판의 규칙을 바꾸는 유물 하나를 가지고 시작합니다. 고른 유물은 이 판의 탑에서 다시 나오지 않습니다</p><div class="stShelf stStartGrid">';
  for (let i = 0; i < list.length; i++) {
    const relic = list[i];
    const on = mine === relic;
    // 칸의 왼쪽은 그 유물의 그림(디렉터, 2026-12-10. 슬롯이 그림을 꽉 채운 큰 칸이 됩니다: ui/store.css의 #store.start .uk-slot)
    html += '<div class="stRelic' + (on ? " on" : "") + '"><span class="uk-slot' + (on ? " is-glow" : "") + '">' + relicIconHtml(relic) + '</span><span class="stRelicText"><b>' + relic.name +
      (on ? ' <span class="uk-tag">고름</span>' : "") + "</b><span>" + effectHtml(relic.text) + "</span></span>" +
      '<div class="stBuy"><button class="uk-btn" id="stStart' + i + '">' + (on ? "내려놓기" : "고르기") + "</button></div></div>";
  }
  html += "</div>";
  html += '<p class="stText dim stMine">' + (mine ? "고른 시작 유물: " + mine.name : "고른 시작 유물이 없습니다(고르지 않고 탑에 들어가도 됩니다)") + " · 이 판의 시간 " + runTotalTime() + "초</p>";
  return html + "</section>";
}

// ── 시간의 제단의 창(디렉터, 2026-12-10) ──
// 그전의 퍼크 상인 창(뽑기 + 가진 퍼크 관리)과 유물 상인 창을 하나로 합쳤습니다. 같은 날 디렉터가 두 번 더 바꿨고 지금은 이렇습니다:
//   첫 화면   열 때마다 가로로 긴 박스 셋(퍼크 뽑기 / 퍼크 승급 / 유물 구입). Esc·닫기 = 창을 닫음
//   퍼크 뽑기 **화면이 없습니다.** 박스를 누르면(Enter도) 그 자리에서 값을 내고 3택 창(perkpick.js. 리롤도 그대로) → 고르면 박스 셋으로 돌아옵니다.
//             시간이 모자라면 그 박스만 어둡고(.off) 눌러도 아무 일이 없습니다(이유가 한 줄)
//   퍼크 승급 가진 퍼크를 퍼크 카드(3택과 같은 카드. 가진 것마다 한 장)로 늘어놓고, 카드 아래 띠에 "→ 다음 등급 · 값".
//             **카드를 누르는 즉시** 값을 내고 승급하고, 그 카드가 그 자리에서 새 등급으로 다시 점등합니다(카드의 등장 연출 "full").
//             최고 등급·합친 값이 상한·시간 부족인 카드는 어둡고(.off) 띠에 이유. 한 줄에 altarMenu.cards장, 넘치면 그 칸이 스크롤
//   유물 구입 진열된 유물을 정사각형 박스로 가로로. 박스마다 위에 유물 그림, 아래에 이름·효과문·구입 버튼(값). 산 박스는 "샀습니다"로 어둡게(그림은 남습니다). 아래에 가진 유물 한 줄
// 항목 화면: 위쪽에 "뒤로"(Esc도 같습니다). 머리(창 이름 + 남은 시간)와 닫기는 늘 보이고 스크롤은 항목의 내용 칸(.stScroll)만. 같은 화면을 다시 그릴 때는 스크롤한 자리를 지킵니다.
// **교체와 버리기는 창에 없습니다**(디렉터. 아래의 swap·discard·managePanelHtml은 지우지 않고 쓰지 않게만 두었습니다)
function upgradeCardsHtml() {
  const entries = ownedEntries();
  if (entries.length === 0) return '<p class="stText dim">가진 퍼크가 없습니다. 퍼크 뽑기에서 퍼크를 뽑으면 여기서 등급을 올릴 수 있습니다</p>';
  const cfg = CONFIG.workshop.altarMenu;
  const cost = price("upgrade");
  let html = '<div class="stCards" style="--stCardCols:' + cfg.cards + '">';
  entries.forEach(function (e, i) {
    const block = upgradeBlock(e.perk.id, e.index);
    const next = block === "max" ? null : CONFIG.grades[e.rarity + 1];
    const key = e.perk.id + ":" + e.index;
    const why = block === "max" ? cfg.why.max : block === "cap" ? cfg.why.cap : timeWhy(cost) ? cfg.why.time : "";
    // 방금 승급한 카드(.fresh): 등장 연출을 다시 틀고, 더 올릴 수 없게 됐어도(최고 등급, 시간 부족) 연출이 끝난 뒤에 어두워집니다(--dimAt. 새 등급을 밝은 채로 보여 주려고)
    const fresh = key === justUp;
    const dimAt = fresh ? revealTimes(0, e.rarity, "full", e.perk.family ? 5 : 4).done + cfg.dimHold : 0;
    html += '<div class="stUpCard' + (why ? " off" : "") + (fresh ? " fresh" : "") + '" id="stUp' + i + '" role="button" data-key="' + key + '" style="--dimAt:' + dimAt.toFixed(2) + 's">';
    html += perkCardHtml({ perk: e.perk, rarity: e.rarity }, 0, fresh ? "full" : "none", "owned");
    html += '<div class="stUpBand">';
    if (next) html += '<span class="stUpNext">→ <b style="color:' + next.css + '">' + next.name + '</b> · <b class="stUpCost">' + cost + "초</b></span>";
    if (why) html += '<span class="stUpWhy">' + why + "</span>";
    html += "</div></div>";
  });
  return html + "</div>";
}

function relicBoxesHtml() {
  const cfg = CONFIG.workshop.altarMenu;
  const stock = game.shopRelics || [];
  const shelf = game.shopShelf || [];
  let html = '<div class="stRelicBoxes">';
  let boxes = 0;
  for (let i = 0; i < CONFIG.workshop.relicSlots; i++) {
    if (stock[i] === undefined) continue;   // 진열할 것이 없던 칸
    boxes += 1;
    const sold = !stock[i];
    const relic = relicById(stock[i] || shelf[i]) || null;   // 산 칸은 진열했을 때의 유물(없으면 글만)
    html += '<div class="stRelicBox' + (sold ? " gone" : "") + '">';
    html += '<div class="stRelicPic">' + (relic ? relicIconHtml(relic) : "") + "</div>";
    if (relic) html += '<span class="stRelicText"><b>' + relic.name + "</b><span>" + effectHtml(relic.text) + "</span></span>";
    if (sold) html += '<p class="stSold">' + cfg.sold + "</p>";
    else html += buttonHtml("stRelic" + i, "구입", workshopPrice(relic.price), timeWhy(workshopPrice(relic.price)));
    html += "</div>";
  }
  if (boxes === 0) html += '<p class="stText dim">진열할 유물이 없습니다</p>';
  html += "</div>";
  const mine = ownedRelics();
  html += '<p class="stText dim stMine">가진 유물 ' + mine.length + "개" + (mine.length > 0 ? ": " + mine.map(function (r) { return '<span class="stMineItem">' + relicIconHtml(r) + r.name + "</span>"; }).join(", ") : "") + "</p>";
  return html;
}

// 박스 셋 화면의 박스마다: 설명(값과 수를 채운 것)과, 지금 할 수 없으면 그 이유. off: 눌러도 아무 일이 없는 박스(퍼크 뽑기인데 시간이 모자랄 때. 나머지 둘은 할 수 없어도 들어갈 수 있습니다)
function altarMenuItems() {
  const cfg = CONFIG.workshop.altarMenu;
  return cfg.items.map(function (item) {
    let n = 0, count = 0, why = "", off = false;
    if (item.id === "draw") {
      n = price("draw");
      count = Math.max(0, Math.ceil(game.time / n) - 1);   // 내고 나서도 시간이 남아야 하므로 딱 나누어떨어지면 한 번이 빠집니다
      if (timeWhy(n)) { why = cfg.why.time; off = true; }
    } else if (item.id === "up") {
      const entries = ownedEntries();
      count = entries.filter(function (e) { return upgradeBlock(e.perk.id, e.index) === ""; }).length;
      n = price("upgrade");
      if (entries.length === 0) why = cfg.why.noPerk;
      else if (count === 0) why = cfg.why.maxed;
      else if (timeWhy(n)) why = cfg.why.time;
    } else {
      const left = (game.shopRelics || []).filter(Boolean).map(relicById);
      count = left.length;
      if (count === 0) why = cfg.why.soldOut;
      else if (left.every(function (relic) { return timeWhy(workshopPrice(relic.price)); })) why = cfg.why.time;
    }
    // 뽑을 수 없을 때는 "0번 뽑을 수 있음"을 붙이지 않습니다(이유 줄이 말합니다)
    return { id: item.id, name: item.name, text: item.text.replace("{n}", n) + (item.count && !off ? " · " + item.count.replace("{n}", count) : ""), why: why, off: off };
  });
}

// 한 항목의 화면에 들어가는 구역(퍼크 승급 / 유물 구입)
function altarSectionHtml(page) {
  if (page === "up") {
    return '<section class="stSec stSecUp"><h2>퍼크 승급</h2><p class="stText dim">카드를 누르면 그 퍼크의 등급이 한 단계 오릅니다 · ' + price("upgrade") + "초</p>" + upgradeCardsHtml() + "</section>";
  }
  return '<section class="stSec stSecRelic"><h2>유물 구입</h2><p class="stText dim">판의 규칙을 바꾸는 패시브. 칸 제한이 없고 같은 유물은 하나만 가집니다</p>' + relicBoxesHtml() + "</section>";
}

// 박스 셋 화면에서 켜진 박스를 옮깁니다(다시 그리지 않고 표시만)
function markMenu() {
  storeEl.querySelectorAll(".stBox").forEach(function (el, i) { el.classList.toggle("on", i === menuIndex); });
}

// 제단 창의 화면을 바꿉니다(박스 셋 ↔ 항목). 항목에서 돌아오면 그 항목의 박스가 켜져 있습니다
function openAltarPage(page) {
  const items = CONFIG.workshop.altarMenu.items;
  const at = items.findIndex(function (item) { return item.id === (page === "menu" ? altarPage : page); });
  if (at !== -1) menuIndex = at;
  altarPage = page;
  justUp = "";
  // (효과음 자리) 제단 창의 화면이 바뀔 때
  render();
}

function renderAltar() {
  storeEl.classList.remove("start");
  storeEl.classList.remove("relics");
  storeEl.classList.add("altar");
  const before = storeEl.querySelector(".stScroll");
  const scrolled = before && before.dataset.page === altarPage ? before.scrollTop : 0;   // 같은 화면을 다시 그릴 때만 스크롤한 자리를 지킵니다
  const cfg = CONFIG.workshop.altarMenu;
  let html = '<div class="stHead"><h1>' + CONFIG.lobby.facilities.timeAltar.name + '</h1><div class="stTime"><b>남은 시간 <span class="stNum">' + Math.floor(game.time) + "</span>초</b><span>여기서 쓰고 남은 시간이 보스전의 시간입니다</span></div></div>";
  if (altarPage === "menu") {
    // 첫 화면: 가로로 긴 박스 셋. 버튼처럼 켜진 박스가 밝아지고 누르면 그 항목의 화면으로 들어갑니다(퍼크 뽑기는 바로 3택 창으로: enterBox)
    html += '<div class="stMenu">';
    altarMenuItems().forEach(function (item, i) {
      html += '<div class="stBox uk-panel' + (i === menuIndex ? " on" : "") + (item.off ? " off" : "") + '" role="button" data-page="' + item.id + '"><h2>' + item.name + '</h2><p class="stText">' + item.text + "</p>" +
        (item.why ? '<p class="stText dim stBoxWhy">' + item.why + "</p>" : "") + "</div>";
    });
    html += "</div>";
  } else {
    html += '<div class="stBackRow"><button class="uk-btn" id="stBack">' + cfg.back + "</button></div>";
    html += '<div class="stScroll uk-panel big" data-page="' + altarPage + '">' + altarSectionHtml(altarPage) + "</div>";
  }
  html += '<p class="stText dim stSummary">보스전: 공격력 ' + getDamage() + " · 공격 간격 " + getAttackInterval().toFixed(2) + "초 · 구르기 쿨타임 " + getRollCooldown().toFixed(2) + "초 · 맞으면 -" +
    CONFIG.boss.hitPenalty + "초 · 보스 체력 " + CONFIG.boss.hp + " · 보스 도전은 정비소의 대문에서 합니다</p>";
  html += '<button class="uk-btn stClose" id="stClose">닫기</button>';
  storeEl.innerHTML = '<div class="winSlab">' + html + "</div>";   // 창의 석판(ui/winlook.css)
  justUp = "";
  const scroll = storeEl.querySelector(".stScroll");
  if (scroll) scroll.scrollTop = scrolled;

  const on = function (id, handler) {
    const el = document.getElementById(id);
    if (el) el.addEventListener("click", handler);
  };
  storeEl.querySelectorAll(".stBox").forEach(function (el, i) {
    el.addEventListener("mouseenter", function () { menuIndex = i; markMenu(); });
    el.addEventListener("click", function () { enterBox(el.dataset.page); });
  });
  on("stBack", function () { openAltarPage("menu"); });
  on("stClose", finish);
  if (altarPage === "up") ownedEntries().forEach(function (e, i) { on("stUp" + i, function () { upgradeAt(e.perk.id, e.index); }); });
  if (altarPage === "relic") for (let i = 0; i < CONFIG.workshop.relicSlots; i++) on("stRelic" + i, function (event) { buyRelic(i, event.currentTarget); });
}

// 제단 창의 키(디렉터, 2026-12-10). 박스 셋 화면: 위·아래(화살표, W·S)로 박스를 옮기고 Enter로 들어가고 Esc로 창을 닫습니다. 항목 화면: Esc = 뒤로.
// 3택 창이 떠 있는 동안에는 이 창이 숨어 있어서 듣지 않습니다. e.code를 씁니다(한글 입력 상태에서도 듣게)
window.addEventListener("keydown", function (e) {
  if (mode !== "altar" || !storeEl.classList.contains("show") || e.repeat) return;
  if (e.code === "Escape") {
    e.preventDefault();
    if (altarPage === "menu") finish();
    else openAltarPage("menu");
    return;
  }
  if (altarPage !== "menu") return;
  const count = CONFIG.workshop.altarMenu.items.length;
  if (e.code === "ArrowUp" || e.code === "KeyW") {
    menuIndex = (menuIndex + count - 1) % count;
    markMenu();
  } else if (e.code === "ArrowDown" || e.code === "KeyS") {
    menuIndex = (menuIndex + 1) % count;
    markMenu();
  } else if (e.code === "Enter" || e.code === "NumpadEnter") {
    e.preventDefault();
    enterBox(CONFIG.workshop.altarMenu.items[menuIndex].id);
  }
});

// 박스 하나를 골랐을 때(클릭이나 Enter). 퍼크 뽑기는 화면이 없습니다: 그 자리에서 값을 내고 3택 창으로(시간이 모자라면 아무 일도 없습니다). 나머지는 그 항목의 화면으로
function enterBox(id) {
  if (id === "draw") drawPerks();
  else openAltarPage(id);
}

// 제단 창의 승급: 누른 카드의 퍼크 하나의 등급을 한 단계 올립니다. 그 카드가 그 자리에서 새 등급으로 다시 점등합니다(점등 문법: 얻었다. 퍼크 카드의 등장 연출 그대로)
function upgradeAt(id, index) {
  if (upgradeBlock(id, index) !== "" || !pay("upgrade", price("upgrade"))) return;
  upgradeEntry(id, index);
  justUp = id + ":" + index;
  playSound("altar_buy");
  render();
}

function renderStart() {
  storeEl.classList.remove("altar");
  storeEl.classList.add("relics");
  storeEl.classList.add("start");   // 칸이 셋씩 두 줄이라 패널을 조금 넓힙니다(ui/store.css)
  let html = '<div class="stHead"><h1>유물 진열대</h1><div class="stTime"><b>시작 유물 하나 · 무료</b><span>대문에 들어가기 전까지 바꿀 수 있습니다</span></div></div>';
  html += '<div class="stCols">' + startPanelHtml() + "</div>";
  html += '<button class="uk-btn stClose" id="stClose">닫기</button>';
  storeEl.innerHTML = html;
  document.getElementById("stClose").addEventListener("click", finish);
  const list = startRelics();
  for (let i = 0; i < list.length; i++) {
    document.getElementById("stStart" + i).addEventListener("click", function (event) { pickStart(list[i].id, event.currentTarget); });
  }
}

function render() {
  hideKeywordTip();
  if (mode === "start") {
    renderStart();
    return;
  }
  if (mode === "altar") {
    renderAltar();
    return;
  }
  storeEl.classList.remove("altar");
  const relicShop = mode === "relic";
  storeEl.classList.remove("start");
  storeEl.classList.toggle("relics", relicShop);
  let html = '<div class="stHead"><h1>' + (relicShop ? "유물 상인" : "퍼크 상인") + '</h1><div class="stTime"><b>남은 시간 ' + Math.floor(game.time) + "초</b><span>여기서 쓰고 남은 시간이 보스전의 시간입니다</span></div></div>";
  html += '<div class="stCols">' + (relicShop ? relicPanelHtml() : drawPanelHtml() + managePanelHtml()) + "</div>";
  html += '<p class="stText dim stSummary">보스전: 공격력 ' + getDamage() + " · 공격 간격 " + getAttackInterval().toFixed(2) + "초 · 구르기 쿨타임 " + getRollCooldown().toFixed(2) + "초 · 맞으면 -" +
    CONFIG.boss.hitPenalty + "초 · 보스 체력 " + CONFIG.boss.hp + " · 보스 도전은 정비소의 대문에서 합니다</p>";
  html += '<button class="uk-btn stClose" id="stClose">닫기</button>';
  storeEl.innerHTML = '<div class="winSlab">' + html + "</div>";   // 창의 석판(ui/winlook.css. 퍼크 상인과 유물 상인. 유물 진열대의 창은 감싸지 않습니다)
  cardMode = "none";   // 점등은 한 번만(다음에 다시 그릴 때는 켜진 상태로)

  const on = function (id, handler) {
    const el = document.getElementById(id);
    if (el) el.addEventListener("click", handler);
  };
  on("stDraw", drawPerks);
  on("stUpgrade", upgrade);
  on("stSwap", swap);
  on("stDiscard", function () { confirming = true; render(); });   // 첫 클릭은 묻기만 합니다
  on("stDiscardYes", discard);
  on("stDiscardNo", function () { confirming = false; render(); });
  on("stClose", finish);
  for (const tag of storeEl.querySelectorAll(".stPerk")) {
    tag.addEventListener("click", function () {
      selected = { id: tag.dataset.id, index: Number(tag.dataset.index) };
      confirming = false;
      render();
    });
  }
  for (let i = 0; i < CONFIG.workshop.relicSlots; i++) on("stRelic" + i, function (event) { buyRelic(i, event.currentTarget); });
}

function show() {
  render();
  storeEl.classList.add("show");
}

function hide() {
  hideKeywordTip();
  storeEl.classList.remove("show");
}

// ── 사는 일 ──

// 퍼크 뽑기: **누르는 순간 draw초를 내고** 3택 창으로 넘어갑니다. 반드시 하나를 고르고, 고르면 이 창으로 돌아옵니다
// (제단의 창: 박스 셋 화면에서 바로 부르고 박스 셋 화면으로 돌아옵니다. 디렉터, 2026-12-10)
function drawPerks() {
  if (timeWhy(price("draw")) || !pay("draw", price("draw"))) return;
  altarPage = "menu";
  playSound("altar_buy");
  hide();
  if (!openDraw(show)) show();   // 내놓을 것이 없으면 그냥 돌아옵니다(퍼크는 언제나 다시 고를 수 있어서 오지 않는 길입니다)
}

// 뽑기의 3택 창을 엽니다(perkpick.js). 값은 이미 냈으므로 고를 때는 시간이 빠지지 않습니다. 닫기 버튼이 없습니다. 리롤은 됩니다
function openDraw(onClose) {
  return openPicker({
    key: "shop", kind: "shop", rerollPrice: rerollCost, rerollNote: rerollNote,
    title: "퍼크 뽑기",
    lead: function () { return "시간 " + price("draw") + "초를 냈습니다. 3장 가운데 하나를 고르세요 (남은 시간 " + Math.floor(game.time) + "초)"; },
    onSpend: noteReroll,
    onPick: function () { game.shopPicks += 1; },
    onClose: onClose,
  });
}

// 등급 올리기: 고른 그 하나의 등급을 한 단계 올립니다. 카드가 새 등급의 색으로 점등합니다(점등 문법)
function upgrade() {
  const entry = selectedEntry();
  if (!entry || upgradeBlock(entry.perk.id, entry.index) !== "" || !pay("upgrade", price("upgrade"))) return;
  upgradeEntry(entry.perk.id, entry.index);
  confirming = false;
  cardMode = "full";
  // (효과음 자리) 퍼크의 등급이 올랐을 때
  render();
}

// 버리기: 고른 그 하나를 없앱니다(무료). 세트 진행도도 그만큼 줄어듭니다. "버립니다"를 눌렀을 때만 옵니다(확인 단계를 거친 뒤)
function discard() {
  const entry = selectedEntry();
  if (!entry || !confirming) return;
  discardEntry(entry.perk.id, entry.index);
  confirming = false;
  selected = null;
  // (효과음 자리) 퍼크를 버렸을 때
  render();
}

// 교체: 고른 그 하나를 버리고, 같은 계열의 다른 퍼크 3택을 받습니다(그 퍼크 자신은 나오지 않습니다). 등급 확률은 base.rarities.
// 값을 낸 뒤라서 3택은 닫을 수 없고 반드시 하나를 고릅니다(무료). 리롤은 됩니다
function swap() {
  const entry = selectedEntry();
  if (!entry || !canReplace(entry.perk.id) || !pay("swap", price("swap"))) return;
  const perk = entry.perk;
  discardEntry(perk.id, entry.index);
  confirming = false;
  selected = null;
  hide();
  const opened = openPicker({
    key: "swap", kind: "shop", rerollPrice: rerollCost, rerollNote: rerollNote,
    only: function (other) { return other.family === perk.family && other.id !== perk.id; },
    title: "퍼크 교체",
    lead: function () { return "버린 퍼크: " + perk.name + " · " + CONFIG.base.families[perk.family].name + " 계열의 다른 퍼크 가운데 하나를 고르세요 (남은 시간 " + Math.floor(game.time) + "초)"; },
    onSpend: noteReroll,
    onPick: function () { game.shopPicks += 1; },
    onClose: show,
  });
  if (!opened) show();   // 내놓을 것이 없으면(미리 확인하므로 오지 않는 길) 그냥 돌아옵니다
}

// 유물 사기: 진열된 index번째 칸. 산 칸은 비웁니다. 얻은 유물은 HUD의 유물 줄로 날아갑니다(relicbar.js)
function buyRelic(index, button) {
  const id = game.shopRelics ? game.shopRelics[index] : null;
  const relic = id ? relicById(id) : null;
  if (!relic || !pay("relic", workshopPrice(relic.price))) return;
  // 날아가는 연출의 출발점: 그 칸의 아이콘 자리(화면 좌표)
  const slot = button.closest(".stRelicBox, .stRelic").querySelector(".relicIcon").getBoundingClientRect();
  takeRelic(id, { sx: (slot.left + slot.right) / 2, sy: (slot.top + slot.bottom) / 2 }, "shop");
  game.shopRelics[index] = null;
  playSound("altar_buy");
  render();
}

// 시작 유물을 고릅니다(시작 로비). 고른 것을 다시 누르면 내려놓습니다. 무료이고 대문에 들어가기 전까지 몇 번이든 바꿀 수 있습니다
function pickStart(id, button) {
  const slot = button.closest(".stRelic").querySelector(".uk-slot").getBoundingClientRect();
  setStartRelic(game.startRelic === id ? null : id, { sx: (slot.left + slot.right) / 2, sy: (slot.top + slot.bottom) / 2 });
  // (효과음 자리) 시작 유물을 골랐을 때 / 내려놓았을 때
  render();
}

// 창을 닫고 닫혔음을 알립니다
function finish() {
  const done = onDone;
  hide();
  onDone = null;
  if (done) done();
}

// ── 다른 파일이 부르는 것 ──

// 시간의 제단의 창을 엽니다(정비소. 퍼크 뽑기 / 퍼크 승급 / 유물 구입). done은 "닫기"를 눌렀을 때 부를 함수입니다(lobby.js가 캐릭터를 다시 움직이게 합니다).
// 유물의 진열은 이번 판에 처음 열 때 한 번 정합니다
export function openTimeAltar(done) {
  mode = "altar";
  onDone = done;
  justUp = "";
  altarPage = "menu";   // 열 때마다 박스 셋 화면에서 시작합니다(3택 창에서 돌아올 때도 박스 셋입니다: 퍼크 뽑기의 박스가 켜진 채)
  menuIndex = 0;
  stockRelics();
  show();
}

// (그전의 창. 2026-12-10부터 게임에서는 열지 않습니다: 정비소의 상인 둘을 제단 하나로 합쳤습니다. 되살릴 수 있게 지우지 않았습니다)
// 퍼크 상인의 창을 엽니다(퍼크 뽑기 + 가진 퍼크 관리). done은 "닫기"를 눌렀을 때 부를 함수입니다(lobby.js가 캐릭터를 다시 움직이게 합니다)
export function openShop(done) {
  mode = "perk";
  onDone = done;
  selected = null;
  confirming = false;
  cardMode = "none";
  show();
}

// 유물 상인의 창을 엽니다(유물). 진열은 이번 판에 처음 열 때 한 번 정합니다
export function openRelicShop(done) {
  mode = "relic";
  onDone = done;
  stockRelics();
  show();
}

// 시작 유물 고르기 창을 엽니다(시작 로비의 유물 진열대. lobby.js). done은 "닫기"를 눌렀을 때 부를 함수
export function openStartRelics(done) {
  mode = "start";
  onDone = done;
  show();
}

// 상점이 열려 있는지(상점 창 자체나, 거기서 연 3택 창)
export function shopOpen() {
  return storeEl.classList.contains("show") || pickerOpen() === "shop" || pickerOpen() === "swap";
}

// 상점이 열려 있으면 지금 값으로 다시 그립니다(개발자 모드가 남은 시간이나 유물을 바꿨을 때)
export function refreshShop() {
  if (storeEl.classList.contains("show")) render();
  else if (pickerOpen() === "shop" || pickerOpen() === "swap") refreshPicker();
}

// 상점을 닫습니다(로비를 떠날 때)
export function closeShop() {
  hide();
  onDone = null;
  if (pickerOpen() === "shop" || pickerOpen() === "swap") closePicker();
}

// 새 판을 시작할 때: 열려 있던 창을 닫습니다(탑의 보상 창도 같이). 진열된 유물은 game.shopRelics라 새 판의 상태와 같이 비워집니다
export function resetShop() {
  hide();
  onDone = null;
  selected = null;
  resetPicker();
}

// 도구용(화면을 찍는 스크립트): 상점 창을 거치지 않고 뽑기의 3택 창을 바로 엽니다(시간을 내지 않습니다)
export function openShopDraw(done) {
  openDraw(done || function () {});
}

// 도구용: 열려 있는 3택 창의 선택지를 정해 준 것으로 바꿉니다(perkpick.js의 것을 그대로 내보냅니다)
export { debugOffer } from "./perkpick.js";

// 도구용: 관리 칸에서 퍼크 하나를 고른 상태로 만듭니다(화면을 찍을 때)
export function debugSelect(perkId, index) {
  selected = { id: perkId, index: index || 0 };
  confirming = false;
  if (storeEl.classList.contains("show")) render();
}
