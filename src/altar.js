import { CONFIG } from "./config.js";
import { game } from "./state.js";
import { coinsText } from "./coins.js";
import { lootValueAt } from "./progress.js";
import { spawnCoins } from "./drop.js";

// ─────────────────────────────────────────────
// 침식 제단(디렉터, 2026-11-18. 그전의 침식 상점을 대신함): 탑 안에서 만나는 방.
// 침식 시간을 한 번 바치면(CONFIG.altar.cost초) 그 층 기준 값의 몇 배를 무작위로 받습니다(CONFIG.altar.outcomes).
// 받는 값은 동/은/금으로 바뀌어 제단 자리에서 쏟아지고(drop.js의 spawnCoins), 창을 닫으면 플레이어에게 빨려 옵니다.
// 바칠지 말지는 플레이어가 고릅니다. 한 방에서 한 번만 바칠 수 있습니다.
// 창이 열려 있는 동안에는 game.paused가 true라서 게임과 타이머가 멈춥니다
// (판이 끝난 뒤 돈으로 사는 쇼핑은 shop.js입니다)
// ─────────────────────────────────────────────
const altarEl = document.getElementById("altar");

let offered = false;   // 이번에 이미 바쳤는지
let lastResult = "";   // 방금 받은 보상의 문구

// 바칠 수 있는지: 아직 안 바쳤고, 바치고 나서도 시간이 남아야 합니다(시간이 0이 되게 바칠 수는 없음)
function canOffer() {
  return !offered && game.time > CONFIG.altar.cost;
}

// 보상표에서 하나를 뽑습니다(확률의 합이 1이 아니어도 비율로 나눕니다)
function rollOutcome() {
  const outcomes = CONFIG.altar.outcomes;
  let total = 0;
  for (const o of outcomes) total += o.chance;
  let point = Math.random() * total;
  for (const o of outcomes) {
    point -= o.chance;
    if (point < 0) return o;
  }
  return outcomes[outcomes.length - 1];
}

function offer() {
  if (!canOffer()) return;
  game.time -= CONFIG.altar.cost;
  offered = true;
  const outcome = rollOutcome();
  const value = Math.round(lootValueAt(game.floor) * outcome.mult);
  // 제단은 방 가운데에 있습니다. 창이 열려 있는 동안에는 게임이 멈춰 있어서, 쏟아진 재화는 창을 닫은 뒤에 흩어졌다가 빨려 옵니다.
  // (줍기 전에 방을 떠나거나 시간이 끝나도 drop.js의 collectAllDrops가 전부 주워 줍니다)
  const counts = spawnCoins({ x: 0, z: 0 }, value);
  lastResult = outcome.mult + "배! " + coinsText(counts) + " (값 " + value + ")";
  // (효과음 자리) 제단에 바쳤을 때. 배수가 클수록 크게
  render();
}

function close() {
  altarEl.classList.remove("show");
  game.paused = false;
}

function render() {
  const cfg = CONFIG.altar;
  let total = 0;
  for (const o of cfg.outcomes) total += o.chance;
  let html = "";
  html += "<h1>침식 제단</h1>";
  html += "<p>침식 시간 " + cfg.cost + "초를 바치면 이 층 기준 값(약 " + Math.round(CONFIG.loot.baseValue * Math.pow(CONFIG.loot.growth, game.floor - 1)) + ")의 몇 배를 동 / 은 / 금으로 받습니다. 한 번만 바칠 수 있습니다</p>";
  html += "<p>" + cfg.outcomes.map(function (o) { return o.mult + "배 " + Math.round(o.chance / total * 100) + "%"; }).join(" · ") + "</p>";
  html += '<p class="money time">남은 시간 ' + Math.floor(game.time) + "초</p>";
  html += '<div class="items">';
  html += '<button class="item" id="altarOffer"' + (canOffer() ? "" : " disabled") + ">";
  html += "<strong>" + (offered ? "바쳤습니다" : "침식 시간 바치기") + "</strong>";
  html += "<span>시간 -" + cfg.cost + "초</span>";
  html += "</button>";
  html += "</div>";
  html += '<p class="summary">' + (lastResult || "&nbsp;") + "</p>";
  html += '<button class="primary" id="altarClose">' + (offered ? "나가기" : "바치지 않고 나가기") + "</button>";
  altarEl.innerHTML = html;
  document.getElementById("altarOffer").addEventListener("click", offer);
  document.getElementById("altarClose").addEventListener("click", close);
}

// 제단 창을 엽니다. 게임을 멈추고, 나가기를 누르면 다시 흐릅니다
export function openAltar() {
  game.paused = true;
  offered = false;
  lastResult = "";
  render();
  altarEl.classList.add("show");
}

// 창을 강제로 닫습니다 (새 판을 시작할 때)
export function closeAltar() {
  altarEl.classList.remove("show");
}
