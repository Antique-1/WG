import { CONFIG } from "./config.js";
import { game } from "./state.js";
import { rollChoices, takePerk, describePerk, perkById, getStat, familyCount, familyProgress, perkEffect, plainEffect } from "./perk.js";
import { getDamage, getAttackInterval, getRollCooldown, getWeaponStage, getLevel } from "./progress.js";
import { familyIconHtml } from "./ui/icons.js";

// ─────────────────────────────────────────────
// 상인(로비의 시설. 디렉터, 2026-11-22. 그전에는 방 위에 뜨는 "기지" 화면이었습니다): 환전한 돈으로 캐릭터를 키우는 창
//
// 창을 열면 무작위 선택지 3개가 나와 있습니다. 하나를 고르면 돈을 쓰고, 다음 3개가 바로 이어서 나옵니다.
// 돈이 한 번 고를 값보다 적어질 때까지 반복합니다. 따로 "뽑기" 버튼을 누르지 않습니다.
// (돈은 고를 때 씁니다. 나온 3개가 마음에 안 들면 고르지 않고 창을 닫아도 돈은 그대로입니다)
// 나와 있는 3개는 창을 닫았다 열어도 그대로입니다(닫았다 여는 것으로 공짜로 다시 뽑을 수 없게). 새 판을 시작할 때만 비웁니다(resetShop).
// 무엇이 나오고 고르면 어떻게 되는지(뽑기 규칙)는 perk.js에 있고, 이 파일은 화면과 버튼만 맡습니다.
// 창을 여는 것은 lobby.js(상인 시설)이고, 보스 도전은 이 창이 아니라 로비의 출구에서 합니다.
// 버튼이 있는 화면이라 HTML을 직접 만들어 넣고, 무언가 바뀔 때마다 통째로 다시 그립니다
// ─────────────────────────────────────────────
const shopEl = document.getElementById("shop");
const cfg = CONFIG.base;

// 창을 닫을 때 부를 함수. openShop을 부르는 쪽(lobby.js)이 넘겨줍니다.
// shop.js는 "닫혔다"만 알리고 그다음(캐릭터를 다시 움직이게 하기)은 모릅니다
let doneHandler = null;

// 지금 화면에 나와 있는 선택지들 [{ perk, rarity }, ...]. 돈이 부족해서 더 고를 수 없으면 null
let offer = null;

// 선택지가 화면에 나온 시각. 나온 직후의 클릭은 무시하는 데 씁니다.
// 고르면 같은 자리에 바로 다음 카드가 나오기 때문에, 빠르게 두 번 눌리면 보지도 않은 카드를 사게 됩니다
let offerShownAt = 0;
const CLICK_GUARD_MS = 200;

// 무기 강화석을 방금 쓴 결과 { gain 오른 단계, grade 등급 번호(색), before, after 전후의 무기 단계, lost 끝 단계를 넘어 버려진 단계 }.
// 창에 "+2 · 무기 7단계 → 9단계"로 보여 줍니다. 창을 열 때 비웁니다
let stoneResult = null;

// 다음 선택지 3개를 내놓습니다. 한 번 고를 돈이 없으면 내놓지 않습니다
function nextOffer() {
  offer = game.money >= cfg.drawPrice ? rollChoices() : null;
  offerShownAt = performance.now();
  // (효과음 자리) 새 선택지가 나왔을 때. 높은 등급이 섞여 있으면 다른 소리
}

// 리롤: 리롤권 한 장을 써서 나와 있는 선택지 3개를 돈을 쓰지 않고 다시 뽑습니다(리롤권은 엘리트를 잡으면 얻습니다).
// 돈으로 하는 리롤은 없습니다
function reroll() {
  if (!offer || game.rerollTickets <= 0) return;
  if (performance.now() - offerShownAt < CLICK_GUARD_MS) return;
  game.rerollTickets -= 1;
  // (효과음 자리) 리롤했을 때
  nextOffer();
  render();
}

// 나와 있는 선택지 중 index번째를 고릅니다: 돈을 쓰고, 선택지를 갖고, 다음 3개를 바로 내놓습니다
function choose(index) {
  if (!offer || game.money < cfg.drawPrice) return;
  if (performance.now() - offerShownAt < CLICK_GUARD_MS) return;
  game.money -= cfg.drawPrice;
  takePerk(offer[index].perk, offer[index].rarity);
  // (효과음 자리) 선택지를 골랐을 때
  nextOffer();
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
  if (!offer) nextOffer();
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

// 선택지 카드 한 장의 HTML. 테두리와 등급 글자를 등급 색으로 칠합니다
function cardHtml(choice, index) {
  const perk = choice.perk;
  const rarity = cfg.rarities[choice.rarity];
  const family = cfg.families[perk.family];
  const owned = game.perks[perk.id];

  // 카드 아래의 작은 글씨: 고르면 어떻게 되는지
  let ownText = "";
  if (perk.stat === "weapon") {
    // 무기 강화: 지금 단계와 고른 뒤의 단계 (끝 단계를 넘지 않음)
    const after = Math.min(CONFIG.weapon.maxStage, getWeaponStage() + perk.values[choice.rarity]);
    ownText = "무기 " + getWeaponStage() + "단계 → " + after + "단계 (끝 " + CONFIG.weapon.maxStage + "단계)";
  } else if (perk.stat === "level") {
    ownText = "Lv." + getLevel() + " → Lv." + (getLevel() + perk.values[choice.rarity]);
  } else if (owned && perk.when === "always") {
    ownText = "가진 것에 더해집니다 (지금 " + owned.picks + "개)";
  } else if (owned) {
    ownText = "가진 것을 바꿉니다 (" + cfg.rarities[owned.rarity].name + " → " + rarity.name + ")";
  }

  let html = '<button class="card" data-index="' + index + '" style="border-color:' + rarity.css + '">';
  html += '<span class="rarity" style="color:' + rarity.css + '">[' + rarity.name + "]</span>";
  html += "<strong>" + perk.name + "</strong>";
  // 계열과, 지금 그 계열을 몇 개 모았는지. 고르면 보너스가 열리는 카드는 알려 줍니다
  if (family) {
    const progress = familyProgress(perk.family);    // 세트 진행도(분모는 다음 단계: 3 또는 6, 6에서 멈춤)
    const adds = !owned || perk.when === "always";   // 교체는 개수가 늘지 않습니다
    // 이 카드를 고르면 열리는 세트 단계의 번호(0부터). 없으면 -1
    const next = familyCount(perk.family) + 1;
    const opens = adds ? family.tiers.findIndex(function (tier) { return tier.count === next; }) : -1;
    // 계열은 색이 아니라 무채색 아이콘으로 알립니다(디렉터, 2026-11-22)
    html += '<span class="family">' + familyIconHtml(perk.family) + family.name + " (지금 " + progress.count + "/" + progress.need + ")" +
            (opens >= 0 ? " · 고르면 세트 " + (opens + 1) + "단계!" : "") + "</span>";
  }
  // 계열이 없는 카드는 강화 카드(무기 강화, 레벨 업)입니다
  if (!family) html += '<span class="family upgrade">강화</span>';
  html += '<span class="desc">' + describePerk(perk, choice.rarity) + "</span>";
  html += '<span class="own">' + ownText + "</span>";
  html += "</button>";
  return html;
}

// 가진 선택지 목록의 HTML. 맨 위에 무기 단계와 레벨을, 그 아래에 계열별로 한 줄씩 보여 줍니다
function ownedHtml() {
  let html = '<div><b class="upgrade">강화</b>무기 ' + getWeaponStage() + "/" + CONFIG.weapon.maxStage + "단계 · Lv." + getLevel() + "</div>";
  for (const key in cfg.families) {
    const family = cfg.families[key];
    const names = [];
    for (const id in game.perks) {
      const perk = perkById(id);
      if (perk.family !== key) continue;
      const owned = game.perks[id];
      // "항상" 선택지는 합친 수치를, 조건이 붙은 선택지는 가진 등급을 보여 줍니다
      const detail = perk.when === "always"
        ? plainEffect(perkEffect(perk, owned.total))
        : "[" + cfg.rarities[owned.rarity].name + "]";
      names.push(perk.name + " " + detail);
    }
    if (names.length === 0) continue;
    // 계열 이름 옆에 세트 진행도("모은 개수/다음 단계의 개수". 6에서 멈춤)를 보여 주고, 연 세트 단계의 내용을 덧붙입니다
    const progress = familyProgress(key);
    html += '<div><b class="familyName">' + familyIconHtml(key) + family.name + " " + progress.count + "/" + progress.need + "</b>";
    html += names.join(" · ");
    for (let i = 0; i < progress.tier; i++) {
      html += ' <span class="bonus">★ 세트 ' + family.tiers[i].count + "개: " + plainEffect(family.tiers[i].bonus) + "</span>";
    }
    html += "</div>";
  }
  return html;
}

function render() {
  const bossTime = CONFIG.boss.time + getStat("bossTime");

  let html = "";
  html += "<h1>상인</h1>";
  html += "<p>" + game.floor + "층 도달</p>";   // (재화는 로비에 들어설 때 자동으로 돈이 됩니다. lobby.js)
  html += '<p class="money">가진 돈 ' + game.money + "</p>";

  if (offer) {
    // 선택지 3개. 하나를 누르면 돈을 쓰고 바로 다음 3개가 나옵니다
    html += "<p>하나를 고르면 돈 " + cfg.drawPrice + "을 씁니다 (앞으로 " + Math.floor(game.money / cfg.drawPrice) + "번 고를 수 있음)</p>";
    html += '<div class="items">';
    for (let i = 0; i < offer.length; i++) html += cardHtml(offer[i], i);
    html += "</div>";
    // 리롤 버튼과 가진 리롤권 수(리롤권 수는 기지 화면에서만 보여 줍니다)
    html += '<button id="shopReroll"' + (game.rerollTickets > 0 ? "" : " disabled") + ">다시 뽑기 (리롤권 " + game.rerollTickets + "장)</button>";
  } else {
    html += "<p>돈이 부족해서 더 고를 수 없습니다 (한 번에 돈 " + cfg.drawPrice + ") · 리롤권 " + game.rerollTickets + "장</p>";
  }

  // 무기 강화석 줄(가진 것이 있을 때만. 리롤권처럼 창 아래쪽에 둡니다)
  html += stoneHtml();
  html += '<div class="owned">' + ownedHtml() + "</div>";
  html += '<p class="summary">보스전: 제한 시간 ' + bossTime + "초 · 공격력 " + getDamage() +
          " · 공격 간격 " + getAttackInterval().toFixed(2) + "초 · 구르기 쿨타임 " + getRollCooldown().toFixed(2) + "초" +
          " · 맞으면 -" + CONFIG.boss.hitPenalty + "초 · 보스 체력 " + CONFIG.boss.hp + "</p>";
  // 돈은 고를 때 쓰므로, 선택지가 나와 있어도 고르지 않고 닫을 수 있습니다
  html += '<button class="primary" id="shopStart">닫기</button>';
  html += '<p class="note">보스 도전은 로비의 보스 문에서 합니다 · 남은 돈과 무기 강화석은 다음 판으로 이어지지 않습니다</p>';
  shopEl.innerHTML = html;

  // 방금 만든 버튼들에 클릭 동작을 붙입니다
  for (const button of shopEl.querySelectorAll(".card")) {
    button.addEventListener("click", function () { choose(Number(button.dataset.index)); });
  }
  const rerollButton = document.getElementById("shopReroll");
  if (rerollButton) rerollButton.addEventListener("click", reroll);
  const useButton = document.getElementById("stoneUse");
  if (useButton) useButton.addEventListener("click", useStone);
  const sellButton = document.getElementById("stoneSell");
  if (sellButton) sellButton.addEventListener("click", sellStone);
  document.getElementById("shopStart").addEventListener("click", function () {
    shopEl.classList.remove("show");
    if (doneHandler) doneHandler();
  });
}

// 상인 창을 엽니다. onDone은 "닫기"를 눌렀을 때 부를 함수입니다.
// 나와 있던 선택지가 있으면 그대로 보여 주고, 없으면(처음 열었거나 돈이 모자라서 못 내놨으면) 새로 내놓습니다
export function openShop(onDone) {
  doneHandler = onDone;
  stoneResult = null;   // 앞에서 쓴 강화석의 결과는 다시 열 때 지웁니다
  if (!offer) nextOffer();
  render();
  shopEl.classList.add("show");
}

export function closeShop() {
  shopEl.classList.remove("show");
}

// 새 판을 시작할 때: 나와 있던 선택지를 비웁니다
export function resetShop() {
  offer = null;
  stoneResult = null;
  shopEl.classList.remove("show");
}
