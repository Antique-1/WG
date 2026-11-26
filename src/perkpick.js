import { CONFIG } from "./config.js";
import { game } from "./state.js";
import { spendTime, canSpendTime } from "./timer.js";
import { rollChoices, takePerk, perkById } from "./perk.js";
import { perkCardHtml, revealTimes, tierReachedBy, bindKeywordTips, hideKeywordTip } from "./ui/perkcard.js";

// ─────────────────────────────────────────────
// 퍼크 3택 창(2026-11-24. 11단계에서 shop.js의 것을 꺼내 같이 쓰게 만들었습니다): 퍼크 카드 3장 가운데 하나를 고르는 창.
// 세 곳이 같은 창, 같은 카드(src/ui/perkcard.js), 같은 연출을 씁니다. 다른 것은 값뿐입니다(디렉터, 2026-11-27. B-1단계)
//   레벨업 3택      openPerkReward({ kind: "level" … }): 방을 끝냈을 때 그 방에서 오른 레벨 수만큼 차례로. 무료, 반드시 하나, 고르면 닫힙니다(floor.js가 엽니다)
//   엘리트 3택      openPerkReward({ kind: "elite" … }): 엘리트 방을 끝내면 한 번. 일반 등급은 나오지 않습니다(CONFIG.rooms.eliteRarities)
//   정비소의 상점   shop.js의 퍼크 뽑기(시간을 내고 고르고, 고르면 다음 3장이 이어서 나옵니다. "돌아가기"로 닫습니다)와
//                   교체(가진 퍼크 하나를 버리고 같은 계열의 3장 가운데 하나를 반드시 고릅니다). 이 둘에만 리롤이 있습니다
// 무엇이 나오고 고르면 어떻게 되는지(뽑기 규칙)는 perk.js에 있고, 이 파일은 화면과 버튼만 맡습니다.
// 창의 요소는 index.html의 #shop 하나를 같이 씁니다(두 창이 동시에 열리는 일은 없습니다: 상인은 정비소에만 있습니다)
//
// 카드의 연출과 클릭(2026-11-22 ~ 23. 그대로)
//   새 선택지가 나오면 카드가 점등합니다(신화 등급은 전용 등장 연출). 안쪽 면은 네온 빛을 받아 밝아지고 내용이 위에서 아래로 나타납니다.
//   그 전체 연출("full")은 창이 처음 뜰 때의 3장만이고, 이어서 나오는 3장(상인에게서 고른 뒤, 탑에서 여러 번 고를 때의 둘째부터)은 짧게 밝아지기만 합니다("quick").
//   연출이 끝나기 전의 클릭은 고르기가 아니라 "건너뛰기"입니다(보지도 않은 카드를 고르지 않게 하는 구실도 합니다.
//   탑에서는 마지막 몹을 잡던 마우스 연타가 카드를 고르는 것으로 이어지지 않게 막아 줍니다). 연출이 끝난 뒤의 클릭이 고르기입니다
//   고르면 그 카드의 번짐이 가장 밝아지고 나머지가 잠깐 어두워진 뒤 다음 3장이 나오거나(상인) 창이 닫힙니다(탑)
//   무언가 때문에 창을 다시 그릴 때는 이미 본 카드의 등장 연출을 되풀이하지 않습니다
// 리롤(디렉터, 2026-11-27. B-2단계): 정비소에서 뜬 3택(뽑기, 교체)에서만 쓸 수 있습니다. 시간(rerollPrice초)을 내고 3장을 다시 뽑습니다. 횟수 제한 없음.
// **등반 중의 3택(레벨업, 엘리트)에는 리롤이 없습니다**(rerollPrice를 주지 않습니다). 그전의 리롤권은 B-1단계에서 없앴습니다
// ─────────────────────────────────────────────
const windowEl = document.getElementById("shop");
bindKeywordTips(windowEl);   // 효과문의 키워드에 마우스를 올리면 용어의 뜻이 뜹니다

// 지금 열려 있는 창의 설정(openPicker에 넘긴 값). 닫혀 있으면 null
//   key       나와 있는 선택지를 적어 둘 칸의 이름("shop" 상인 / "reward" 탑의 보상). 상인의 3장은 창을 닫았다 열어도 그대로여야 해서 칸을 나눕니다
//   price     하나를 고를 때 쓰는 시간(초. 0이면 무료). 화폐는 시간 하나입니다: 고르는 순간 시계에서 빠지고, 쓰고 나서도 시간이 남아야 고를 수 있습니다(timer.js의 spendTime)
//   rarities  등급마다의 가중치(없으면 base.rarities. 엘리트 3택이 줍니다)
//   only      나올 수 있는 퍼크를 거르는 함수(없으면 전부. 교체가 "같은 계열의 다른 퍼크"만 뽑을 때 줍니다)
//   rerollPrice  리롤 한 번의 시간(초). 주면 카드 아래에 "다시 뽑기" 버튼이 나옵니다(정비소의 3택만 줍니다)
//   onSpend(kind, seconds)  시간을 썼을 때(kind: "pick" 고르기 / "reroll" 리롤). 상점이 쓴 시간을 종류별로 적어 둡니다
//   closeLabel  닫기 버튼의 글(없으면 "닫기")
//   repeat    고른 뒤에 다음 3장을 이어서 내놓을지(상인). false면 고르는 순간 창이 닫힙니다(탑)
//   closable  고르지 않고 닫을 수 있는지("닫기" 버튼)
//   intro     창이 뜰 때 나오는 3장의 등장 연출: "full"(기본) / "quick"(탑에서 여러 번 이어 고를 때의 둘째부터)
//   step      창 위에 적을 차례("2 / 3"). 한 방에서 여러 번 고를 때만 줍니다
//   title     창의 제목 / lead() 카드 위의 안내 한 줄 / empty 선택지를 못 내놓을 때의 글 / foot() 카드 아래에 덧붙일 HTML
//   onPick(choice) 하나를 골랐을 때 / onClose() 창이 닫혔을 때(닫기 버튼, 또는 repeat가 아닌 창에서 고른 뒤)
let session = null;

const offers = {};        // 칸마다 지금 나와 있는 선택지들 [{ perk, rarity }, ...]. 없으면 null
let offerShownAt = 0;     // 지금의 선택지가 나온 시각
let offerMode = "full";   // 지금 선택지의 등장 연출: "full" 전체 / "quick" 짧게
let introFor = -1;        // 등장 연출을 이미 보여 준 선택지의 시각(같은 선택지를 다시 그릴 때 연출을 되풀이하지 않습니다)
let revealEnd = 0;        // 등장 연출이 끝나는 시각. 그전의 클릭은 건너뛰기입니다
let choosing = false;     // 고른 카드의 연출이 도는 중(그동안에는 다른 클릭을 받지 않습니다)

function currentOffer() {
  return session ? offers[session.key] || null : null;
}

// 지금 창에서 하나를 고를 시간이 있는지(무료면 언제나)
function canPay() {
  return session.price <= 0 || canSpendTime(session.price);
}

// 선택지가 새로 나온 것으로 표시합니다(등장 연출의 종류와 그 연출이 끝나는 시각도 정합니다). mode: "full" 또는 "quick"
function markNewOffer(mode) {
  offerShownAt = performance.now();
  offerMode = mode;
  // 연출이 끝나는 때 = 세 장 가운데 안쪽 면의 내용이 가장 늦게 다 보이는 때(perkcard.js의 revealTimes. 신화가 있으면 그 카드의 균열 → 섬광 → 점등 뒤)
  let seconds = 0;
  const offer = currentOffer();
  if (offer) {
    for (let i = 0; i < offer.length; i++) seconds = Math.max(seconds, revealTimes(i, offer[i].rarity, mode, offer[i].perk.family ? 5 : 4).done);
  }
  revealEnd = offerShownAt + seconds * 1000;
  // (효과음 자리) 새 선택지가 나왔을 때. 신화 등급이면 균열이 시작될 때와 섬광이 터질 때(CONFIG.ui.mythicReveal의 crack, flashAt)에 따로
}

// 다음 선택지 3개를 내놓습니다. 한 번 고를 시간이 없으면(상인) 내놓지 않습니다. mode: 등장 연출("full" 또는 "quick")
function nextOffer(mode) {
  const rolled = canPay() ? rollChoices(session.rarities, session.only) : null;
  offers[session.key] = rolled && rolled.length > 0 ? rolled : null;
  markNewOffer(mode);
}

// 리롤을 할 수 있는지: 정비소의 3택이고(rerollPrice), 선택지가 나와 있고, 리롤하고 나서도 시간이 남는지
function canReroll() {
  return session.rerollPrice !== undefined && !!currentOffer() && canSpendTime(session.rerollPrice);
}

// 리롤: 시간을 내고 나와 있는 3장을 다시 뽑습니다(짧은 등장 연출). 고르는 값은 따로입니다
function reroll() {
  if (!session || choosing || !canReroll() || !spendTime(session.rerollPrice)) return;
  if (session.onSpend) session.onSpend("reroll", session.rerollPrice);
  // (효과음 자리) 리롤했을 때
  nextOffer("quick");
  render();
}

// 창을 닫고 닫혔음을 알립니다
function finish() {
  const done = session ? session.onClose : null;
  hideKeywordTip();
  windowEl.classList.remove("show");
  session = null;
  choosing = false;
  if (done) done();
}

// 나와 있는 선택지 중 index번째를 고릅니다: (상인이면 시간을 쓰고) 퍼크를 갖고, 다음 3개를 내놓거나 창을 닫습니다
function choose(index) {
  const offer = currentOffer();
  if (!session || !offer || !canPay()) return;
  const choice = offer[index];
  if (session.price > 0) {
    spendTime(session.price);
    if (session.onSpend) session.onSpend("pick", session.price);
  }
  takePerk(choice.perk, choice.rarity);
  game.perkPicks += 1;
  if (session.onPick) session.onPick(choice);
  // (효과음 자리) 선택지를 골랐을 때
  if (session.repeat) {
    nextOffer("quick");
    render();
  } else {
    offers[session.key] = null;   // 이 3장은 끝났습니다(다음에는 새로 뽑습니다)
    finish();
  }
}

// 카드를 눌렀을 때: 등장 연출이 도는 중이면 건너뛰고, 끝났으면 고릅니다
function clickCard(index) {
  const offer = currentOffer();
  if (choosing || !offer) return;
  if (performance.now() < revealEnd) {
    // 건너뛰기: 한 번뿐인 등장 연출을 끝난 상태로 넘깁니다(맥동, 도는 빛, 불씨 같은 지속 효과는 그대로)
    for (const card of windowEl.querySelectorAll(".pc")) card.classList.add("pcSkip");
    revealEnd = 0;
    return;
  }
  if (!canPay()) return;
  // 고르는 연출: 고른 카드의 번짐이 가장 밝아지고 나머지는 잠깐 어두워집니다. 세트 단계가 달성되면 왼쪽 아래의 목록에서 그 계열 줄이 금색으로 켜집니다(perklist.js)
  choosing = true;
  hideKeywordTip();
  const row = windowEl.querySelector(".pcRow");
  const cards = windowEl.querySelectorAll(".pc");
  if (row) row.classList.add("choosing");
  if (cards[index]) cards[index].classList.add("picked");
  if (tierReachedBy(offer[index]) > 0) {
    // (효과음 자리) 세트 단계를 달성했을 때
  }
  const opened = session;
  setTimeout(function () {
    if (session !== opened) return;   // 그사이에 창이 닫혔거나 다른 창으로 바뀌었으면 아무것도 하지 않습니다
    choosing = false;
    choose(index);
  }, CONFIG.ui.perkCard.pickTime * 1000);
}

function render() {
  if (!session) return;
  const offer = currentOffer();
  const mode = introFor !== offerShownAt ? offerMode : "none";   // 이 선택지를 처음 그리는 것이면 등장 연출을 보여 줍니다(전체 또는 짧게)
  introFor = offerShownAt;
  hideKeywordTip();

  let html = "";
  if (session.step) html += '<p class="pickStep">' + session.step + "</p>";   // 한 방에서 여러 번 고를 때의 차례("2 / 3")
  html += "<h1>" + session.title + "</h1>";
  if (session.price > 0) html += '<p class="money time">남은 시간 ' + Math.floor(game.time) + "초</p>";
  if (offer) {
    html += "<p>" + session.lead() + "</p>";
    html += '<div class="pcRow">';
    for (let i = 0; i < offer.length; i++) html += perkCardHtml(offer[i], i, mode);
    html += "</div>";
  } else {
    html += "<p>" + session.empty + "</p>";
  }
  // 리롤(정비소의 3택만): 버튼에 값을 적고, 시간이 모자라면 흐리게 하고 이유를 꼬리표로 붙입니다
  if (session.rerollPrice !== undefined && offer) {
    const ok = canReroll();
    html += '<div class="shopReroll"><button id="shopReroll"' + (ok ? "" : " disabled") + ">다시 뽑기 <b>" + session.rerollPrice + "초</b></button>" +
      (ok ? "" : '<span class="shopWhy">시간이 모자랍니다</span>') + "</div>";
  }
  if (session.foot) html += session.foot();
  if (session.closable) html += '<button class="primary" id="shopStart">' + (session.closeLabel || "닫기") + "</button>";
  windowEl.innerHTML = html;

  // 방금 만든 카드와 버튼에 클릭 동작을 붙입니다
  for (const card of windowEl.querySelectorAll(".pc")) {
    card.addEventListener("click", function () { clickCard(Number(card.dataset.index)); });
  }
  const rerollButton = document.getElementById("shopReroll");
  if (rerollButton) rerollButton.addEventListener("click", reroll);
  const closeButton = document.getElementById("shopStart");
  if (closeButton) closeButton.addEventListener("click", finish);
}

// 창을 엽니다. options는 위 session의 설명 그대로입니다.
//   options.fresh  true면 그 칸에 나와 있던 3장을 버리고 새로 뽑습니다(탑의 보상). false면 나와 있던 것을 그대로 보여 줍니다(상인: 닫았다 여는 것으로 공짜로 다시 뽑을 수 없게)
// 돌려주는 값: 창을 열었으면 true. 내놓을 선택지가 하나도 없어서(가질 수 있는 퍼크가 바닥남) 열지 않았으면 false(그때는 onClose도 부르지 않습니다)
export function openPicker(options) {
  session = options;
  choosing = false;
  if (options.fresh || !offers[options.key]) nextOffer(options.intro || "full");
  if (!offers[options.key] && !options.closable) {
    session = null;
    return false;
  }
  render();
  windowEl.classList.toggle("reward", options.key === "reward");   // 탑에서는 위쪽의 시계 아래에서 시작합니다(index.html의 #shop.reward)
  windowEl.classList.add("show");
  return true;
}

// 탑의 방 보상(디렉터, 2026-11-27. B-1단계): 무료, 반드시 하나를 고릅니다(건너뛰기 없음. 닫기 버튼이 없습니다). 리롤도 없습니다(rerollPrice를 주지 않습니다).
//   reward.kind   "level"(레벨업 3택. 등급 확률은 base.rarities) / "elite"(엘리트 3택. CONFIG.rooms.eliteRarities: 일반 등급이 나오지 않습니다)
//   reward.level  레벨업 3택이면 그 레벨(제목에 적습니다)
//   reward.index, reward.total  이 방에서 고르는 것 가운데 몇 번째인지(1부터)와 전체 수. 둘 이상이면 창 위에 "N / M"을 적고, 둘째부터는 카드가 짧게 등장합니다
// onDone: 하나를 골라 창이 닫혔을 때 부를 함수(floor.js가 다음 3택을 띄우거나 문을 엽니다). 창을 열었으면 true
export function openPerkReward(reward, onDone) {
  const elite = reward.kind === "elite";
  return openPicker({
    key: "reward", price: 0, repeat: false, closable: false, fresh: true,
    rarities: elite ? CONFIG.rooms.eliteRarities : null,
    intro: reward.index > 1 ? "quick" : "full",
    step: reward.total > 1 ? reward.index + " / " + reward.total : "",
    title: elite ? "엘리트 보상" : "레벨 업 · Lv " + reward.level,
    lead: function () {
      return (elite ? "엘리트를 잡았습니다. 레어 이상의 퍼크 가운데 하나를 고르세요" : "레벨이 올랐습니다. 하나를 고르세요") +
        " · 고르는 동안 시계는 멈춥니다 (남은 시간 " + Math.ceil(game.time) + "초)";
    },
    empty: "",
    onPick: function () {
      if (elite) game.elitePicks += 1;
      else game.levelPicks += 1;
    },
    onClose: onDone,
  });
}

// 창이 열려 있으면 지금 값으로 다시 그립니다(개발자 모드가 남은 시간을 바꿨을 때). 시간이 생겨 고를 수 있게 됐으면 선택지도 내놓습니다
export function refreshPicker() {
  if (!session || !windowEl.classList.contains("show") || choosing) return;
  if (!currentOffer()) nextOffer("full");
  render();
}

// 지금 열려 있는 창의 칸 이름("shop" / "reward"). 닫혀 있으면 null
export function pickerOpen() {
  return session ? session.key : null;
}

// 창을 닫습니다(알리지 않고. 장소를 옮기거나 새 판을 시작할 때). 탑의 보상 3장과 교체의 3장은 버립니다
export function closePicker() {
  hideKeywordTip();
  windowEl.classList.remove("show");
  offers.reward = null;
  offers.swap = null;
  session = null;
  choosing = false;
}

// 새 판을 시작할 때: 나와 있던 선택지를 전부 비웁니다
export function resetPicker() {
  closePicker();
  offers.shop = null;
}

// 도구용(화면을 찍는 스크립트): 지금 열려 있는 창의 선택지를 정해 준 것으로 바꿉니다. list: [{ id 선택지, rarity 등급 번호 }, …], mode: 등장 연출("full" 기본 / "quick"). 게임에서는 부르지 않습니다
export function debugOffer(list, mode) {
  if (!session) return;
  offers[session.key] = list.map(function (item) { return { perk: perkById(item.id), rarity: item.rarity }; });
  markNewOffer(mode || "full");
  render();
}
