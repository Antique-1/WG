import { CONFIG } from "./config.js";
import { game } from "./state.js";
import { getDamage } from "./progress.js";

// ─────────────────────────────────────────────
// 쇼핑: 파밍이 끝난 뒤, 환금 아이템을 판 돈으로 보스전을 준비하는 화면
// 버튼이 있는 화면이라 HTML을 직접 만들어 넣고, 살 때마다 다시 그립니다
// ─────────────────────────────────────────────
const shopEl = document.getElementById("shop");

// 쇼핑을 마쳤을 때 부를 함수. openShop을 부르는 쪽(run.js)이 넘겨줍니다.
// shop.js는 "끝났다"만 알리고 그다음(보스전 시작)은 모릅니다
let doneHandler = null;

// 물건의 지금 가격. 같은 물건을 살 때마다 priceGrowth배로 오릅니다
function priceOf(item) {
  const count = game.bought[item.id] || 0;
  return Math.round(item.price * Math.pow(CONFIG.shop.priceGrowth, count));
}

function buy(item) {
  const price = priceOf(item);
  if (game.money < price) return;
  game.money -= price;
  game.bought[item.id] = (game.bought[item.id] || 0) + 1;
  // 효과 적용: 물건의 id가 game.bonus 안의 이름과 같습니다. add는 더하고 mul은 곱합니다
  if (item.add) game.bonus[item.id] += item.add;
  if (item.mul) game.bonus[item.id] *= item.mul;
  render();
}

function render() {
  const bossTime = CONFIG.boss.time + game.bonus.bossTime;
  const penalty = Math.round(CONFIG.boss.hitPenalty * game.bonus.hitPenaltyMult * 10) / 10;

  let html = "";
  html += "<h1>침식되었습니다</h1>";
  html += "<p>" + game.floor + "층 도달 · Lv." + game.level + " · 환금 아이템 " + game.lootCount + "개를 팔았습니다</p>";
  html += '<p class="money">가진 돈 ' + game.money + "</p>";
  html += '<div class="items">';
  for (const item of CONFIG.shop.items) {
    const price = priceOf(item);
    const count = game.bought[item.id] || 0;
    const disabled = game.money < price ? " disabled" : "";
    html += '<button class="item" data-id="' + item.id + '"' + disabled + ">";
    html += "<strong>" + item.name + "</strong>";
    html += "<span>가격 " + price + (count > 0 ? " · " + count + "번 삼" : "") + "</span>";
    html += "</button>";
  }
  html += "</div>";
  html += '<p class="summary">보스전: 제한 시간 ' + bossTime + "초 · 공격력 " + getDamage() +
          " · 맞으면 -" + penalty + "초 · 보스 체력 " + CONFIG.boss.hp + "</p>";
  html += '<button class="primary" id="shopStart">보스에게 도전</button>';
  html += '<p class="note">남은 돈은 다음 판으로 이어지지 않습니다</p>';
  shopEl.innerHTML = html;

  // 방금 만든 버튼들에 클릭 동작을 붙입니다
  for (const button of shopEl.querySelectorAll(".item")) {
    const item = CONFIG.shop.items.find(function (it) { return it.id === button.dataset.id; });
    button.addEventListener("click", function () { buy(item); });
  }
  document.getElementById("shopStart").addEventListener("click", function () {
    shopEl.classList.remove("show");
    if (doneHandler) doneHandler();
  });
}

// 쇼핑 화면을 엽니다. onDone은 "보스에게 도전"을 눌렀을 때 부를 함수입니다
export function openShop(onDone) {
  doneHandler = onDone;
  render();
  shopEl.classList.add("show");
}

export function closeShop() {
  shopEl.classList.remove("show");
}
