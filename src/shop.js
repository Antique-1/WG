import { CONFIG } from "./config.js";
import { game } from "./state.js";
import { rollChoices, takePerk, perkById } from "./perk.js";
import { getDamage, getAttackInterval, getRollCooldown, getWeaponStage } from "./progress.js";
import { perkCardHtml, revealTimes, tierReachedBy, bindKeywordTips, hideKeywordTip } from "./ui/perkcard.js";

// ─────────────────────────────────────────────
// 상인(로비의 시설. 디렉터, 2026-11-22. 그전에는 방 위에 뜨는 "기지" 화면이었습니다): 번 돈으로 캐릭터를 키우는 창
//
// 창을 열면 무작위 선택지 3개가 퍼크 카드로 나와 있습니다(카드의 겉모습은 src/ui/perkcard.js). 하나를 고르면 돈을 쓰고,
// 다음 3개가 바로 이어서 나옵니다. 돈이 한 번 고를 값보다 적어질 때까지 반복합니다. 따로 "뽑기" 버튼을 누르지 않습니다.
// (돈은 고를 때 씁니다. 나온 3개가 마음에 안 들면 고르지 않고 창을 닫아도 돈은 그대로입니다)
// 나와 있는 3개는 창을 닫았다 열어도 그대로입니다(닫았다 여는 것으로 공짜로 다시 뽑을 수 없게). 새 판을 시작할 때만 비웁니다(resetShop).
// 무엇이 나오고 고르면 어떻게 되는지(뽑기 규칙)는 perk.js에 있고, 이 파일은 화면과 버튼만 맡습니다.
// 창을 여는 것은 lobby.js(상인 시설)이고, 보스 도전은 이 창이 아니라 로비의 보스 문에서 합니다.
//
// 카드의 연출과 클릭(2026-11-22)
//   새 선택지가 나오면 카드가 점등합니다(신화 등급은 전용 등장 연출). 안쪽 면은 네온 빛을 받아 밝아지고 내용이 위에서 아래로 나타납니다.
//   그 전체 연출은 창을 열고 처음 나오는 3장만이고, 고른 뒤와 리롤 뒤의 3장은 짧게 밝아지기만 합니다(2026-11-23. 되풀이해서 보는 연출이라). 연출이 끝나기 전의 클릭은 고르기가 아니라 "건너뛰기"입니다
//   (보지도 않은 카드를 사지 않게 하는 구실도 합니다). 연출이 끝난 뒤의 클릭이 고르기입니다
//   고르면 그 카드의 번짐이 가장 밝아지고 나머지가 잠깐 어두워진 뒤 다음 3개가 나옵니다
//   무언가(강화석 등) 때문에 창을 다시 그릴 때는 이미 본 카드의 등장 연출을 되풀이하지 않습니다
// ─────────────────────────────────────────────
const shopEl = document.getElementById("shop");
const cfg = CONFIG.base;
bindKeywordTips(shopEl);   // 효과문의 키워드에 마우스를 올리면 용어의 뜻이 뜹니다

// 창을 닫을 때 부를 함수. openShop을 부르는 쪽(lobby.js)이 넘겨줍니다.
// shop.js는 "닫혔다"만 알리고 그다음(캐릭터를 다시 움직이게 하기)은 모릅니다
let doneHandler = null;

// 지금 화면에 나와 있는 선택지들 [{ perk, rarity }, ...]. 돈이 부족해서 더 고를 수 없으면 null
let offer = null;
let offerShownAt = 0;     // 지금의 선택지가 나온 시각
let offerMode = "full";   // 지금 선택지의 등장 연출: "full" 전체(창을 열고 처음 나오는 3장) / "quick" 짧게(고른 뒤와 리롤 뒤의 3장. 되풀이해서 보는 것이라 줄입니다)
let introFor = -1;        // 등장 연출을 이미 보여 준 선택지의 시각(같은 선택지를 다시 그릴 때 연출을 되풀이하지 않습니다)
let revealEnd = 0;        // 등장 연출이 끝나는 시각. 그전의 클릭은 건너뛰기입니다
let choosing = false;     // 고른 카드의 연출이 도는 중(그동안에는 다른 클릭을 받지 않습니다)

// 무기 강화석을 방금 쓴 결과 { gain 오른 단계, grade 등급 번호(색), before, after 전후의 무기 단계, lost 끝 단계를 넘어 버려진 단계 }.
// 창에 "+2 · 무기 7단계 → 9단계"로 보여 줍니다. 창을 열 때 비웁니다
let stoneResult = null;

// 선택지가 새로 나온 것으로 표시합니다(등장 연출의 종류와 그 연출이 끝나는 시각도 정합니다). mode: "full" 또는 "quick"
function markNewOffer(mode) {
  offerShownAt = performance.now();
  offerMode = mode;
  // 연출이 끝나는 때 = 세 장 가운데 안쪽 면의 내용이 가장 늦게 다 보이는 때(perkcard.js의 revealTimes. 신화가 있으면 그 카드의 균열 → 섬광 → 점등 뒤)
  let seconds = 0;
  if (offer) {
    for (let i = 0; i < offer.length; i++) seconds = Math.max(seconds, revealTimes(i, offer[i].rarity, mode, offer[i].perk.family ? 5 : 4).done);
  }
  revealEnd = offerShownAt + seconds * 1000;
  // (효과음 자리) 새 선택지가 나왔을 때. 신화 등급이면 균열이 시작될 때와 섬광이 터질 때(CONFIG.ui.mythicReveal의 crack, flashAt)에 따로
}

// 다음 선택지 3개를 내놓습니다. 한 번 고를 돈이 없으면 내놓지 않습니다. mode: 등장 연출("full" 또는 "quick")
function nextOffer(mode) {
  offer = game.money >= cfg.drawPrice ? rollChoices() : null;
  markNewOffer(mode);
}

// 리롤: 리롤권 한 장을 써서 나와 있는 선택지 3개를 돈을 쓰지 않고 다시 뽑습니다(리롤권은 엘리트를 잡으면 얻습니다).
// 돈으로 하는 리롤은 없습니다. 카드 3장은 꺼졌다가 다시 점등합니다
function reroll() {
  if (!offer || game.rerollTickets <= 0 || choosing) return;
  game.rerollTickets -= 1;
  // (효과음 자리) 리롤했을 때
  nextOffer("quick");
  render();
}

// 나와 있는 선택지 중 index번째를 고릅니다: 돈을 쓰고, 선택지를 갖고, 다음 3개를 바로 내놓습니다
function choose(index) {
  if (!offer || game.money < cfg.drawPrice) return;
  game.money -= cfg.drawPrice;
  takePerk(offer[index].perk, offer[index].rarity);
  // (효과음 자리) 선택지를 골랐을 때
  nextOffer("quick");
  render();
}

// 카드를 눌렀을 때: 등장 연출이 도는 중이면 건너뛰고, 끝났으면 고릅니다
function clickCard(index) {
  if (choosing || !offer) return;
  if (performance.now() < revealEnd) {
    // 건너뛰기: 한 번뿐인 등장 연출을 끝난 상태로 넘깁니다(맥동, 도는 빛, 불씨 같은 지속 효과는 그대로)
    for (const card of shopEl.querySelectorAll(".pc")) card.classList.add("pcSkip");
    revealEnd = 0;
    return;
  }
  if (game.money < cfg.drawPrice) return;
  // 고르는 연출: 고른 카드의 번짐이 가장 밝아지고 나머지는 잠깐 어두워집니다. 세트 단계가 달성되면 로비의 목록에서 그 계열 줄이 금색으로 빛납니다(perklist.js)
  choosing = true;
  hideKeywordTip();
  const row = shopEl.querySelector(".pcRow");
  const cards = shopEl.querySelectorAll(".pc");
  if (row) row.classList.add("choosing");
  if (cards[index]) cards[index].classList.add("picked");
  if (tierReachedBy(offer[index]) > 0) {
    // (효과음 자리) 세트 단계를 달성했을 때
  }
  setTimeout(function () {
    choosing = false;
    choose(index);
  }, CONFIG.ui.perkCard.pickTime * 1000);
}

// 도구용(화면을 찍는 스크립트): 나와 있는 선택지를 정해 준 것으로 바꿉니다. list: [{ id 선택지, rarity 등급 번호 }, …], mode: 등장 연출("full" 기본 / "quick"). 게임에서는 부르지 않습니다
export function debugOffer(list, mode) {
  offer = list.map(function (item) { return { perk: perkById(item.id), rarity: item.rarity }; });
  markNewOffer(mode || "full");
  render();
}

// 무기 강화석 쓰기(디렉터, 2026-11-22): 하나를 써서 무기 단계를 굴려 올립니다(CONFIG.stone.gains의 확률표. +1 / +2 / +3).
// 끝 단계를 넘는 만큼은 버려지고, 이미 끝 단계면 쓸 수 없습니다(팔 수만 있습니다)
function useStone() {
  if (game.stones <= 0 || getWeaponStage() >= CONFIG.weapon.maxStage) return;
  const gains = CONFIG.stone.gains;
  let point = Math.random();
  let rolled = gains[gains.length - 1];
  for (const g of gains) {
    point -= g.chance;
    if (point < 0) { rolled = g; break; }
  }
  const before = getWeaponStage();
  game.stones -= 1;
  game.stoneStages += rolled.stages;
  const after = getWeaponStage();
  stoneResult = { gain: rolled.stages, grade: rolled.grade, before: before, after: after, lost: before + rolled.stages - after };
  // (효과음 자리) 강화석을 썼을 때. 많이 오를수록 다른 소리
  render();
}

// 무기 강화석 팔기: 하나를 돈으로 바꿉니다. 그 돈으로 한 번 고를 수 있게 됐으면 선택지를 내놓습니다
function sellStone() {
  if (game.stones <= 0) return;
  game.stones -= 1;
  game.money += CONFIG.stone.sellPrice;
  stoneResult = null;
  // (효과음 자리) 강화석을 팔았을 때
  if (!offer) nextOffer("full");   // 이 창에서 처음 나오는 3장이라 전체 연출
  render();
}

// 강화석 줄의 HTML: "무기 강화석 N개 [사용] [판매 +50]"과 방금 쓴 결과. 가진 것이 없고 보여 줄 결과도 없으면 빈 글
function stoneHtml() {
  if (game.stones <= 0 && !stoneResult) return "";
  const stone = CONFIG.stone;
  const atMax = getWeaponStage() >= CONFIG.weapon.maxStage;
  let html = '<div class="stoneRow">';
  html += "<b>" + stone.name + " " + game.stones + "개</b>";
  html += '<button id="stoneUse"' + (game.stones > 0 && !atMax ? "" : " disabled") + ">" + (atMax ? "사용 (무기가 끝 단계)" : "사용") + "</button>";
  html += '<button id="stoneSell"' + (game.stones > 0 ? "" : " disabled") + ">판매 +" + stone.sellPrice + "</button>";
  if (stoneResult) {
    // 결과: "+2"를 등급색으로(확률이 낮을수록 높은 등급색) 크게 보여 주고 전후의 단계를 같이 적습니다. 커졌다 돌아오는 연출은 CSS(.stoneGain)
    const grade = CONFIG.grades[stoneResult.grade];
    html += '<span class="stoneResult"><span class="stoneGain" style="color:' + grade.css + ";animation-duration:" + stone.resultTime + 's">+' + stoneResult.gain + "</span>";
    html += " 무기 " + stoneResult.before + "단계 → " + stoneResult.after + "단계" + (stoneResult.lost > 0 ? " (끝 단계. +" + stoneResult.lost + "은 버려짐)" : "") + "</span>";
  }
  html += "</div>";
  return html;
}

function render() {
  const bossTime = Math.floor(game.time);   // 시계에 남은 시간 = 보스전을 시작하는 시간(시계는 로비에서 멈춰 있습니다)
  const mode = introFor !== offerShownAt ? offerMode : "none";   // 이 선택지를 처음 그리는 것이면 등장 연출을 보여 줍니다(전체 또는 짧게)
  introFor = offerShownAt;
  hideKeywordTip();

  let html = "";
  html += "<h1>상인</h1>";
  html += '<p class="money">가진 돈 ' + game.money + "</p>";

  if (offer) {
    // 선택지 3개(퍼크 카드). 하나를 누르면 돈을 쓰고 바로 다음 3개가 나옵니다
    html += "<p>하나를 고르면 돈 " + cfg.drawPrice + "을 씁니다 (앞으로 " + Math.floor(game.money / cfg.drawPrice) + "번 고를 수 있음)</p>";
    html += '<div class="pcRow">';
    for (let i = 0; i < offer.length; i++) html += perkCardHtml(offer[i], i, mode);
    html += "</div>";
  } else {
    html += "<p>돈이 부족해서 더 고를 수 없습니다 (한 번에 돈 " + cfg.drawPrice + ")</p>";
  }
  // 리롤: 카드 3장 아래에 버튼과 가진 리롤권 수
  html += '<div class="shopReroll"><button id="shopReroll"' + (offer && game.rerollTickets > 0 ? "" : " disabled") + ">다시 뽑기</button><span>리롤권 " + game.rerollTickets + "장</span></div>";
  // 무기 강화석 줄(가진 것이 있을 때만)
  html += stoneHtml();
  html += '<p class="summary">보스전: 남은 시간 ' + bossTime + "초 · 공격력 " + getDamage() +
          " · 공격 간격 " + getAttackInterval().toFixed(2) + "초 · 구르기 쿨타임 " + getRollCooldown().toFixed(2) + "초" +
          " · 맞으면 -" + CONFIG.boss.hitPenalty + "초 · 보스 체력 " + CONFIG.boss.hp + "</p>";
  // 돈은 고를 때 쓰므로, 선택지가 나와 있어도 고르지 않고 닫을 수 있습니다
  html += '<button class="primary" id="shopStart">닫기</button>';
  html += '<p class="note">보스 도전은 로비의 보스 문에서 합니다 · 남은 돈과 무기 강화석은 다음 판으로 이어지지 않습니다</p>';
  shopEl.innerHTML = html;

  // 방금 만든 카드와 버튼에 클릭 동작을 붙입니다
  for (const card of shopEl.querySelectorAll(".pc")) {
    card.addEventListener("click", function () { clickCard(Number(card.dataset.index)); });
  }
  document.getElementById("shopReroll").addEventListener("click", reroll);
  const useButton = document.getElementById("stoneUse");
  if (useButton) useButton.addEventListener("click", useStone);
  const sellButton = document.getElementById("stoneSell");
  if (sellButton) sellButton.addEventListener("click", sellStone);
  document.getElementById("shopStart").addEventListener("click", function () {
    hideKeywordTip();
    shopEl.classList.remove("show");
    if (doneHandler) doneHandler();
  });
}

// 상인 창을 엽니다. onDone은 "닫기"를 눌렀을 때 부를 함수입니다.
// 나와 있던 선택지가 있으면 그대로 보여 주고(등장 연출 없이), 없으면(처음 열었거나 돈이 모자라서 못 내놨으면) 새로 내놓습니다
export function openShop(onDone) {
  doneHandler = onDone;
  stoneResult = null;   // 앞에서 쓴 강화석의 결과는 다시 열 때 지웁니다
  choosing = false;
  if (!offer) nextOffer("full");   // 이 창에서 처음 나오는 3장이라 전체 연출
  render();
  shopEl.classList.add("show");
}

// 창이 열려 있으면 지금 값으로 다시 그립니다(개발자 모드가 돈이나 강화석을 바꿨을 때). 돈이 생겨 고를 수 있게 됐으면 선택지도 내놓습니다
export function refreshShop() {
  if (!shopEl.classList.contains("show") || choosing) return;
  if (!offer) nextOffer("full");   // 이 창에서 처음 나오는 3장이라 전체 연출
  render();
}

export function closeShop() {
  hideKeywordTip();
  shopEl.classList.remove("show");
}

// 새 판을 시작할 때: 나와 있던 선택지를 비웁니다
export function resetShop() {
  offer = null;
  stoneResult = null;
  choosing = false;
  shopEl.classList.remove("show");
}
