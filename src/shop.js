import { CONFIG } from "./config.js";
import { game } from "./state.js";
import { rollChoices, takePerk, describePerk, perkById, getStat, familyCount, hasFamilyBonus } from "./perk.js";
import { getDamage, getAttackInterval, getRollCooldown, getWeaponStage, getLevel } from "./progress.js";

// ─────────────────────────────────────────────
// 기지(쇼핑): 파밍이 끝난 뒤, 환금 아이템을 판 돈으로 캐릭터를 키우는 화면
//
// 돈을 내고 뽑으면 무작위 선택지 3개가 나오고, 그중 하나를 고릅니다. 돈이 떨어질 때까지 반복합니다.
// 무엇이 나오고 고르면 어떻게 되는지(뽑기 규칙)는 perk.js에 있고, 이 파일은 화면과 버튼만 맡습니다.
// 버튼이 있는 화면이라 HTML을 직접 만들어 넣고, 무언가 바뀔 때마다 통째로 다시 그립니다
// ─────────────────────────────────────────────
const shopEl = document.getElementById("shop");
const cfg = CONFIG.base;

// 기지를 떠날 때 부를 함수. openShop을 부르는 쪽(run.js)이 넘겨줍니다.
// shop.js는 "끝났다"만 알리고 그다음(보스전 시작)은 모릅니다
let doneHandler = null;

// 방금 뽑아서 지금 골라야 하는 선택지들 [{ perk, rarity }, ...]. 뽑지 않은 상태면 null
let offer = null;

// 돈을 내고 선택지 3개를 뽑습니다
function draw() {
  if (offer || game.money < cfg.drawPrice) return;
  game.money -= cfg.drawPrice;
  offer = rollChoices();
  // (효과음 자리) 뽑기. 높은 등급이 나오면 다른 소리
  render();
}

// 뽑힌 선택지 중 index번째를 고릅니다
function choose(index) {
  if (!offer) return;
  takePerk(offer[index].perk, offer[index].rarity);
  offer = null;
  // (효과음 자리) 선택지를 골랐을 때
  render();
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

  let html = '<button class="card" data-index="' + index + '" style="border-color:' + rarity.color + '">';
  html += '<span class="rarity" style="color:' + rarity.color + '">[' + rarity.name + "]</span>";
  html += "<strong>" + perk.name + "</strong>";
  // 계열과, 지금 그 계열을 몇 개 모았는지. 고르면 보너스가 열리는 카드는 알려 줍니다
  if (family) {
    const count = familyCount(perk.family);
    const adds = !owned || perk.when === "always";   // 교체는 개수가 늘지 않습니다
    const opens = adds && count + 1 === cfg.familyBonusCount;
    html += '<span class="family" style="color:' + family.color + '">' + family.name + " (지금 " + count + "/" + cfg.familyBonusCount + ")" +
            (opens ? " · 고르면 계열 보너스!" : "") + "</span>";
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
        ? perk.text.replace("{v}", owned.total)
        : "[" + cfg.rarities[owned.rarity].name + "]";
      names.push(perk.name + " " + detail);
    }
    if (names.length === 0) continue;
    // 계열 이름 옆에 "모은 개수/보너스에 필요한 개수"를 보여 주고(다 모았으면 개수만), 보너스가 열렸으면 그 내용을 덧붙입니다
    const count = familyCount(key);
    const countText = count < cfg.familyBonusCount ? count + "/" + cfg.familyBonusCount : count + "개";
    html += '<div><b style="color:' + family.color + '">' + family.name + " " + countText + "</b>";
    html += names.join(" · ");
    if (hasFamilyBonus(key)) html += ' <span class="bonus">★ 계열 보너스: ' + family.bonus + "</span>";
    html += "</div>";
  }
  return html;
}

function render() {
  const bossTime = CONFIG.boss.time + getStat("bossTime");
  const canDraw = game.money >= cfg.drawPrice;

  let html = "";
  html += "<h1>기지</h1>";
  html += "<p>" + game.floor + "층 도달 · 환금 아이템 " + game.lootCount + "개를 팔았습니다</p>";
  html += '<p class="money">가진 돈 ' + game.money + "</p>";

  if (offer) {
    // 뽑은 뒤: 선택지 3개 중 하나를 골라야 합니다
    html += "<p>하나를 고르세요</p>";
    html += '<div class="items">';
    for (let i = 0; i < offer.length; i++) html += cardHtml(offer[i], i);
    html += "</div>";
  } else {
    // 뽑기 전: 뽑기 버튼
    html += '<button class="primary" id="shopDraw"' + (canDraw ? "" : " disabled") + ">";
    html += "뽑기 (돈 " + cfg.drawPrice + ")</button>";
    html += "<p>" + (canDraw ? "무작위 선택지 " + cfg.choices + "개 중 하나를 고릅니다" : "돈이 부족해서 더 뽑을 수 없습니다") + "</p>";
  }

  html += '<div class="owned">' + ownedHtml() + "</div>";
  html += '<p class="summary">보스전: 제한 시간 ' + bossTime + "초 · 공격력 " + getDamage() +
          " · 공격 간격 " + getAttackInterval().toFixed(2) + "초 · 구르기 쿨타임 " + getRollCooldown().toFixed(2) + "초" +
          " · 맞으면 -" + CONFIG.boss.hitPenalty + "초 · 보스 체력 " + CONFIG.boss.hp + "</p>";
  // 뽑아 놓고 고르지 않은 채로는 떠날 수 없습니다(낸 돈이 사라지는 실수를 막음)
  html += '<button class="primary" id="shopStart"' + (offer ? " disabled" : "") + ">보스에게 도전</button>";
  html += '<p class="note">남은 돈은 다음 판으로 이어지지 않습니다</p>';
  shopEl.innerHTML = html;

  // 방금 만든 버튼들에 클릭 동작을 붙입니다
  for (const button of shopEl.querySelectorAll(".card")) {
    button.addEventListener("click", function () { choose(Number(button.dataset.index)); });
  }
  const drawButton = document.getElementById("shopDraw");
  if (drawButton) drawButton.addEventListener("click", draw);
  document.getElementById("shopStart").addEventListener("click", function () {
    shopEl.classList.remove("show");
    if (doneHandler) doneHandler();
  });
}

// 기지 화면을 엽니다. onDone은 "보스에게 도전"을 눌렀을 때 부를 함수입니다
export function openShop(onDone) {
  doneHandler = onDone;
  offer = null;
  render();
  shopEl.classList.add("show");
}

export function closeShop() {
  shopEl.classList.remove("show");
}
