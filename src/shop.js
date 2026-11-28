import { CONFIG } from "./config.js";
import { game } from "./state.js";
import { spendTime, canSpendTime } from "./timer.js";
import {
  perkById, perkEffect, plainEffect, effectHtml, familyProgress, ownedEntries, upgradeBlock, upgradeEntry, discardEntry, canReplace, isGate,
  relicById, ownedRelics, availableRelics, takeRelic,
} from "./perk.js";
import { getDamage, getAttackInterval, getRollCooldown } from "./progress.js";
import { openPicker, refreshPicker, closePicker, resetPicker, pickerOpen } from "./perkpick.js";
import { perkCardHtml, pipsHtml, bindKeywordTips, hideKeywordTip } from "./ui/perkcard.js";
import { familyIconHtml, relicIconHtml } from "./ui/icons.js";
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
//   유물             유물 상인을 처음 열 때 가지지 않은 유물 가운데 무작위 relicSlots개를 진열합니다. 산 칸은 비고, 다시 뽑는 기능은 없습니다
// 살 수 없는 버튼은 흐리게 하고 이유를 꼬리표로 붙입니다("시간이 모자랍니다" 등).
//
// 겉모습은 UI 키트(ui/kit.css의 패널, 버튼, 슬롯, 꼬리표)와 로비 토큰입니다. 이 창만의 배치는 ui/store.css. 완전 직각이고 큰 패널의 귀퉁이에 回.
// 뽑기 규칙과 가진 퍼크의 기록을 바꾸는 일은 perk.js, 3택 창의 화면은 perkpick.js에 있습니다. 창을 여는 것은 lobby.js(상인 시설)입니다.
// (그전: 2026-11-24 ~ 26에는 돈으로 3택만 팔았고, B-1단계에서 돈이 시간 15초로 바뀌었습니다)
// ─────────────────────────────────────────────
const prices = CONFIG.workshop.prices;
const storeEl = document.getElementById("store");
bindKeywordTips(storeEl);   // 효과문의 키워드에 마우스를 올리면 용어의 뜻이 뜹니다

let mode = "perk";        // 지금 열린 상점: "perk" 퍼크 상인 / "relic" 유물 상인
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

// 진열할 유물을 정합니다(이번 판에 상점을 처음 열 때 한 번). 가지지 않은 것 가운데 무작위
function stockRelics() {
  if (game.shopRelics !== null) return;
  const pool = availableRelics();
  const picked = [];
  while (picked.length < CONFIG.workshop.relicSlots && pool.length > 0) {
    picked.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0].id);
  }
  game.shopRelics = picked;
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
  const draws = Math.max(0, Math.ceil(game.time / prices.draw) - 1);
  html += '<p class="stText">시간 ' + prices.draw + "초를 내고 3장 가운데 하나를 고릅니다 (지금 시간으로 " + draws + "번 뽑을 수 있음)</p>";
  html += buttonHtml("stDraw", "퍼크 뽑기", prices.draw, timeWhy(prices.draw));
  html += '<p class="stText dim">리롤 ' + prices.reroll + "초: 뽑기와 교체에서 나온 3장을 다시 뽑습니다</p>";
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
  // (끝 등급은 보통 신화이고, maxRarity가 있는 퍼크(대신 맞기)는 그 등급이 끝입니다)
  const last = grade.name.charCodeAt(grade.name.length - 1);
  const josa = (last - 0xac00) % 28 === 0 ? "가" : "이";   // 받침이 있으면 "이"(전설이), 없으면 "가"(신화가)
  let upWhy = block === "max" ? grade.name + josa + " 끝입니다" : block === "cap" ? "합친 값이 상한입니다" : timeWhy(prices.upgrade);
  html += '<p class="stText"><span style="color:' + grade.css + '">' + grade.name + "</span>" +
    (next ? ' → <span style="color:' + next.css + '">' + next.name + "</span> · " + plainEffect(perkEffect(entry.perk, entry.perk.values[entry.rarity + 1])) : " · 가장 높은 등급") + "</p>";
  html += buttonHtml("stUpgrade", "등급 올리기", prices.upgrade, upWhy);
  // 교체: 같은 계열에서 대신 나올 퍼크가 있어야 합니다
  // 계열의 문을 여는 간판 퍼크(그림자 펫)는 교체할 수 없습니다(바꾸면 그 계열의 나머지가 쓸모없어집니다. 버리기는 됩니다. 2026-11-28)
  const swapWhy = isGate(entry.perk.id) ? "간판 퍼크는 교체할 수 없습니다" : !canReplace(entry.perk.id) ? "바꿀 퍼크가 없습니다" : timeWhy(prices.swap);
  html += '<p class="stText">같은 계열(' + CONFIG.base.families[entry.perk.family].name + ")의 다른 퍼크 3장 가운데 하나로 바꿉니다</p>";
  html += buttonHtml("stSwap", "교체", prices.swap, swapWhy);
  // 버리기: 무료이고 되돌릴 수 없어서 한 번 더 묻습니다. 새 창을 띄우지 않고 그 자리의 버튼이 "버립니다 / 취소"로 바뀝니다
  if (confirming) {
    html += '<p class="stText"><b>정말 버릴까요?</b> 버릴 퍼크: ' + entry.perk.name + " · 되돌릴 수 없고 세트 진행도가 하나 줄어듭니다</p>";
    html += '<div class="stBuy"><button class="uk-btn" id="stDiscardYes">버립니다</button><button class="uk-btn" id="stDiscardNo">취소</button></div>';
  } else {
    html += '<p class="stText">이 퍼크를 없앱니다. 세트 진행도가 하나 줄어듭니다</p>';
    html += buttonHtml("stDiscard", "버리기", prices.discard, "");
  }
  return html + "</div></div></section>";
}

function relicPanelHtml() {
  let html = '<section class="uk-panel big stCol stRelics"><h2>유물</h2>';
  html += '<p class="stText dim">패시브 장비. 칸 제한이 없고 탑과 보스전 모두에서 듣습니다</p><div class="stShelf">';
  const stock = game.shopRelics || [];
  for (let i = 0; i < CONFIG.workshop.relicSlots; i++) {
    const relic = stock[i] ? relicById(stock[i]) : null;
    if (!relic) {
      // 산 칸(또는 진열할 것이 없던 칸): 빈 슬롯
      html += '<div class="stRelic gone"><span class="uk-slot empty"></span><span class="stRelicText"><b class="dim">' + (stock[i] === null ? "샀습니다" : "진열할 유물이 없습니다") + "</b></span></div>";
      continue;
    }
    html += '<div class="stRelic"><span class="uk-slot">' + relicIconHtml(relic) + '</span><span class="stRelicText"><b>' + relic.name + "</b><span>" + effectHtml(relic.text) + "</span></span>" +
      buttonHtml("stRelic" + i, "사기", relic.price, timeWhy(relic.price)) + "</div>";
  }
  html += "</div>";
  // 가진 유물
  const mine = ownedRelics();
  html += '<p class="stText dim stMine">가진 유물 ' + mine.length + "개" + (mine.length > 0 ? ": " + mine.map(function (r) { return r.name; }).join(", ") : "") + "</p>";
  return html + "</section>";
}

function render() {
  hideKeywordTip();
  const relicShop = mode === "relic";
  storeEl.classList.toggle("relics", relicShop);
  let html = '<div class="stHead"><h1>' + (relicShop ? "유물 상인" : "퍼크 상인") + '</h1><div class="stTime"><b>남은 시간 ' + Math.floor(game.time) + "초</b><span>여기서 쓰고 남은 시간이 보스전의 시간입니다</span></div></div>";
  html += '<div class="stCols">' + (relicShop ? relicPanelHtml() : drawPanelHtml() + managePanelHtml()) + "</div>";
  html += '<p class="stText dim stSummary">보스전: 공격력 ' + getDamage() + " · 공격 간격 " + getAttackInterval().toFixed(2) + "초 · 구르기 쿨타임 " + getRollCooldown().toFixed(2) + "초 · 맞으면 -" +
    CONFIG.boss.hitPenalty + "초 · 보스 체력 " + CONFIG.boss.hp + " · 보스 도전은 정비소의 대문에서 합니다</p>";
  html += '<button class="uk-btn stClose" id="stClose">닫기</button>';
  storeEl.innerHTML = html;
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
function drawPerks() {
  if (timeWhy(prices.draw) || !pay("draw", prices.draw)) return;
  // (효과음 자리) 퍼크를 뽑았을 때
  hide();
  if (!openDraw(show)) show();   // 내놓을 것이 없으면 그냥 돌아옵니다(퍼크는 언제나 다시 고를 수 있어서 오지 않는 길입니다)
}

// 뽑기의 3택 창을 엽니다(perkpick.js). 값은 이미 냈으므로 고를 때는 시간이 빠지지 않습니다. 닫기 버튼이 없습니다. 리롤은 됩니다
function openDraw(onClose) {
  return openPicker({
    key: "shop", rerollPrice: prices.reroll,
    title: "퍼크 뽑기",
    lead: function () { return "시간 " + prices.draw + "초를 냈습니다. 3장 가운데 하나를 고르세요 (남은 시간 " + Math.floor(game.time) + "초)"; },
    onSpend: function (kind, seconds) { if (kind === "reroll") game.spent.reroll += seconds; },
    onPick: function () { game.shopPicks += 1; },
    onClose: onClose,
  });
}

// 등급 올리기: 고른 그 하나의 등급을 한 단계 올립니다. 카드가 새 등급의 색으로 점등합니다(점등 문법)
function upgrade() {
  const entry = selectedEntry();
  if (!entry || upgradeBlock(entry.perk.id, entry.index) !== "" || !pay("upgrade", prices.upgrade)) return;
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
  if (!entry || !canReplace(entry.perk.id) || !pay("swap", prices.swap)) return;
  const perk = entry.perk;
  discardEntry(perk.id, entry.index);
  confirming = false;
  selected = null;
  hide();
  const opened = openPicker({
    key: "swap", rerollPrice: prices.reroll,
    only: function (other) { return other.family === perk.family && other.id !== perk.id; },
    title: "퍼크 교체",
    lead: function () { return "버린 퍼크: " + perk.name + " · " + CONFIG.base.families[perk.family].name + " 계열의 다른 퍼크 가운데 하나를 고르세요 (남은 시간 " + Math.floor(game.time) + "초)"; },
    onSpend: function (kind, seconds) { if (kind === "reroll") game.spent.reroll += seconds; },
    onPick: function () { game.shopPicks += 1; },
    onClose: show,
  });
  if (!opened) show();   // 내놓을 것이 없으면(미리 확인하므로 오지 않는 길) 그냥 돌아옵니다
}

// 유물 사기: 진열된 index번째 칸. 산 칸은 비웁니다. 얻은 유물은 HUD의 유물 줄로 날아갑니다(relicbar.js)
function buyRelic(index, button) {
  const id = game.shopRelics ? game.shopRelics[index] : null;
  const relic = id ? relicById(id) : null;
  if (!relic || !pay("relic", relic.price)) return;
  // 날아가는 연출의 출발점: 그 칸의 아이콘 자리(화면 좌표)
  const slot = button.closest(".stRelic").querySelector(".uk-slot").getBoundingClientRect();
  takeRelic(id, { sx: (slot.left + slot.right) / 2, sy: (slot.top + slot.bottom) / 2 });
  game.shopRelics[index] = null;
  // (효과음 자리) 유물을 샀을 때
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
