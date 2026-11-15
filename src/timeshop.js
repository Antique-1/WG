import { CONFIG } from "./config.js";
import { game } from "./state.js";
import { addLoot, lootValueAt } from "./progress.js";

// ─────────────────────────────────────────────
// 침식 상점: 탑 안에서 만나는 상점. 돈이 아니라 침식 시간(초)을 내고 삽니다
// 탑에서는 돈만 벌기 때문에 파는 것도 전부 돈에 관한 것입니다(물건 목록은 CONFIG.timeShop.items)
// 창이 열려 있는 동안에는 game.paused가 true라서 게임과 타이머가 멈춥니다
// (판이 끝난 뒤 돈으로 사는 쇼핑은 shop.js입니다)
// ─────────────────────────────────────────────
const shopEl = document.getElementById("timeshop");

let sold = {};        // 이번에 들러서 이미 산 물건. 예: { loot: true }
let lastResult = "";  // 방금 산 물건의 결과 문구

// 살 수 있는지: 아직 안 샀고, 사고 나서도 시간이 남아야 합니다(시간이 0이 되게 살 수는 없음)
function canBuy(item) {
  return !sold[item.id] && game.time > item.cost;
}

function buy(item) {
  if (!canBuy(item)) return;
  game.time -= item.cost;
  sold[item.id] = true;

  // 물건이 무엇을 주는지는 물건 설정에 적힌 항목으로 정해집니다.
  // (이름으로 구분하지 않으므로, 같은 종류의 물건은 config.js에 한 줄만 추가하면 됩니다)
  if (item.lootMult) {
    // 환금 아이템을 바로 받음
    const value = Math.round(lootValueAt(game.floor) * item.lootMult);
    addLoot(value);
    lastResult = "환금 아이템 획득 (값 " + value + ")";
  }
  if (item.dropMult) {
    // 이번 판 동안 몹이 떨어뜨리는 조각의 값이 커짐
    game.dropValueMult *= item.dropMult;
    lastResult = "조각의 값이 " + Math.round(game.dropValueMult * 100) + "%가 됐습니다";
  }
  // (효과음 자리) 침식 상점에서 물건을 샀을 때
  render();
}

function close() {
  shopEl.classList.remove("show");
  game.paused = false;
}

function render() {
  let html = "";
  html += "<h1>침식 상점</h1>";
  html += "<p>침식 시간을 내고 삽니다. 물건마다 한 번씩만 살 수 있습니다</p>";
  html += '<p class="money time">남은 시간 ' + Math.floor(game.time) + "초</p>";
  html += '<div class="items">';
  for (const item of CONFIG.timeShop.items) {
    const disabled = canBuy(item) ? "" : " disabled";
    html += '<button class="item" data-id="' + item.id + '"' + disabled + ">";
    html += "<strong>" + item.name + "</strong>";
    html += "<span>" + (sold[item.id] ? "구매함" : "시간 -" + item.cost + "초") + "</span>";
    html += "</button>";
  }
  html += "</div>";
  html += '<p class="summary">' + (lastResult || "&nbsp;") + "</p>";
  html += '<button class="primary" id="timeshopClose">나가기</button>';
  shopEl.innerHTML = html;

  // 방금 만든 버튼들에 클릭 동작을 붙입니다
  for (const button of shopEl.querySelectorAll(".item")) {
    const item = CONFIG.timeShop.items.find(function (it) { return it.id === button.dataset.id; });
    button.addEventListener("click", function () { buy(item); });
  }
  document.getElementById("timeshopClose").addEventListener("click", close);
}

// 침식 상점 창을 엽니다. 게임을 멈추고, 나가기를 누르면 다시 흐릅니다
export function openTimeShop() {
  game.paused = true;
  sold = {};
  lastResult = "";
  render();
  shopEl.classList.add("show");
}

// 창을 강제로 닫습니다 (새 판을 시작할 때)
export function closeTimeShop() {
  shopEl.classList.remove("show");
}
