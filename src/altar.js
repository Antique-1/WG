import { CONFIG } from "./config.js";
import { game } from "./state.js";
import { spendTime, canSpendTime } from "./timer.js";
import { spawnXp } from "./drop.js";
import { availableRelics, randomRelic, takeRelic, plainEffect } from "./perk.js";

// ─────────────────────────────────────────────
// 침식 제단(디렉터, 2026-11-18. 그전의 침식 상점을 대신함): 탑 안에서 만나는 방.
// 침식 시간을 한 번 바치면(CONFIG.altar.cost초) 결과 하나를 무작위로 받습니다(CONFIG.altar.outcomes).
//   경험치(xp)     CONFIG.xp.altarBase의 몇 배. 구슬로 바뀌어 제단 자리에서 쏟아지고(drop.js의 spawnXp), 창을 닫으면 플레이어에게 빨려 옵니다
//                  (디렉터, 2026-11-27. B-1단계: 그전의 재화 결과를 같은 확률, 같은 배수의 경험치로 바꿨습니다)
//   이동 속도(speed), 무적(invuln)  정해진 시간 동안의 버프. game.buffs에 남은 시간을 적습니다(시간을 줄이는 것은 player.js, 효과는 progress.js와 player.js).
//                  탑 안에서만 가고 탑을 나가면 사라집니다. 같은 버프를 다시 받으면 남은 시간을 새 시간으로 바꿉니다
//   유물(relic)    등반 중 묶음에서 가지지 않은 유물 하나(디렉터, 2026-11-27. B-2단계. 10%. 묶음은 2026-11-29). 바로 얻고 HUD의 유물 줄로 날아갑니다.
//                  유물을 전부 가졌으면 이 결과는 뽑히지 않고 확률표에서도 빠집니다(남은 결과끼리 비율대로 나눕니다)
// 바칠지 말지는 플레이어가 고릅니다. 한 방에서 한 번만 바칠 수 있습니다.
// 창이 열려 있는 동안에는 game.paused가 true라서 게임과 타이머가 멈춥니다.
// 창을 닫으면 방의 할 일이 끝난 것입니다: 쏟아진 구슬이 다 들어온 뒤에 레벨업 3택(올랐으면)과 문이 이어집니다(floor.js)
// ─────────────────────────────────────────────
const altarEl = document.getElementById("altar");

let offered = false;   // 이번에 이미 바쳤는지
let lastResult = "";   // 방금 받은 보상의 문구

// 바칠 수 있는지: 아직 안 바쳤고, 바치고 나서도 시간이 남아야 합니다(시간이 0이 되게 바칠 수는 없음)
function canOffer() {
  return !offered && canSpendTime(CONFIG.altar.cost);
}

// 지금 뽑힐 수 있는 결과들: 확률이 0보다 크고, 유물 결과는 가지지 않은 유물이 남아 있을 때만
function liveOutcomes() {
  const relicLeft = availableRelics("climb").length > 0;   // 제단이 주는 것은 등반 중 묶음의 유물입니다
  return CONFIG.altar.outcomes.filter(function (o) { return o.chance > 0 && (o.kind !== "relic" || relicLeft); });
}

// 보상표에서 하나를 뽑습니다(확률의 합이 1이 아니어도 비율로 나눕니다)
function rollOutcome() {
  const outcomes = liveOutcomes();
  let total = 0;
  for (const o of outcomes) total += o.chance;
  let point = Math.random() * total;
  for (const o of outcomes) {
    point -= o.chance;
    if (point < 0) return o;
  }
  return outcomes[outcomes.length - 1];
}

// 결과 하나를 짧은 글로(제단 창의 확률표에 씁니다)
function outcomeLabel(outcome) {
  if (outcome.kind === "speed") return "이동 속도 +" + outcome.amount + "% " + outcome.seconds + "초";
  if (outcome.kind === "invuln") return "무적 " + outcome.seconds + "초";
  if (outcome.kind === "xp") return "경험치 " + Math.round(CONFIG.xp.altarBase * outcome.mult);
  if (outcome.kind === "relic") return "유물";
  return outcome.kind;
}

function offer() {
  if (!canOffer() || !spendTime(CONFIG.altar.cost)) return;
  offered = true;
  const outcome = rollOutcome();
  if (outcome.kind === "speed") {
    game.buffs.speed = outcome.seconds;
    game.buffs.speedAmount = outcome.amount;
    lastResult = "이동 속도 +" + outcome.amount + "% (" + outcome.seconds + "초)";
  } else if (outcome.kind === "invuln") {
    game.buffs.invuln = outcome.seconds;
    lastResult = "무적 " + outcome.seconds + "초! 그동안 맞아도 시간을 잃지 않습니다";
  } else if (outcome.kind === "xp") {
    const value = Math.round(CONFIG.xp.altarBase * outcome.mult);
    // 제단은 방 가운데에 있습니다. 창이 열려 있는 동안에는 게임이 멈춰 있어서, 쏟아진 구슬은 창을 닫은 뒤에 흩어졌다가 빨려 옵니다.
    // (받기 전에 방을 떠나거나 시간이 끝나도 drop.js의 collectAllDrops가 전부 주워 줍니다)
    spawnXp({ x: 0, z: 0 }, value);
    lastResult = outcome.mult + "배! 경험치 +" + value;
  } else if (outcome.kind === "relic") {
    const relic = randomRelic();
    if (relic && takeRelic(relic.id, { x: 0, y: 1, z: 0 }, "altar")) lastResult = "유물! " + relic.name + " — " + plainEffect(relic.text);
  }
  // (효과음 자리) 제단에 바쳤을 때. 경험치는 배수가 클수록 크게, 버프는 다른 소리
  render();
}

function close() {
  altarEl.classList.remove("show");
  game.paused = false;
}

function render() {
  const cfg = CONFIG.altar;
  const outcomes = liveOutcomes();
  let total = 0;
  for (const o of outcomes) total += o.chance;
  let html = "";
  html += "<h1>침식 제단</h1>";
  html += "<p>침식 시간 " + cfg.cost + "초를 바치면 아래 가운데 하나를 받습니다. 한 번만 바칠 수 있습니다</p>";
  html += "<p>" + outcomes.map(function (o) { return outcomeLabel(o) + " " + Math.round(o.chance / total * 100) + "%"; }).join(" · ") + "</p>";
  html += '<p class="money time">남은 시간 ' + Math.floor(game.time) + "초</p>";
  html += '<div class="items">';
  html += '<button class="item" id="altarOffer"' + (canOffer() ? "" : " disabled") + ">";
  html += "<strong>" + (offered ? "바쳤습니다" : "침식 시간 바치기") + "</strong>";
  html += "<span>시간 -" + cfg.cost + "초</span>";
  html += "</button>";
  html += "</div>";
  html += '<p class="summary">' + (lastResult || "&nbsp;") + "</p>";
  html += '<button class="primary" id="altarClose">' + (offered ? "나가기" : "바치지 않고 나가기") + "</button>";
  altarEl.innerHTML = '<div class="winSlab">' + html + "</div>";   // 창의 석판(ui/winlook.css)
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
