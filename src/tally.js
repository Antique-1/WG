import { CONFIG } from "./config.js";
import { game } from "./state.js";
import { COINS } from "./coins.js";
import { createBag, bagIconHtml } from "./bag.js";
import { flightPoint } from "./lootbag.js";
import { mouse } from "./input.js";

// ─────────────────────────────────────────────
// 자동 결산 연출(디렉터, 2026-11-23. 8단계): 파밍 후 로비에 들어서면 가방의 동 / 은 / 금이 돈으로 바뀌는 것을 보여 줍니다.
// 환전소를 없앤 뒤(2026-11-22) 알림 한 줄("환전: … → 돈 N")이던 것을, 로비 입장을 "보상을 받는 순간"으로 만들려고 연출로 바꿨습니다.
//
// 로직과 연출을 나눕니다: 돈은 연출이 시작되기 전에 lobby.js의 autoExchange가 한 번에 다 줍니다(game.money는 이미 최종값).
// 이 파일은 보여 주기만 합니다. 화면의 "가진 돈"만 잠깐 예전 값으로 보이게 하고(game.moneyHidden = 아직 화면에 올리지 않은 돈. hud.js가 뺍니다)
// 연출이 끝나거나 건너뛰면 0으로 돌려놓습니다. 그래서 연출이 어떻게 끊겨도 최종 금액은 같습니다.
//
// 차례(화면이 다 밝아진 뒤. 시간은 전부 CONFIG.exchangeTally)
//   1) 준비       조작을 잠그고(game.paused) 화면 가장자리를 살짝 어둡게
//   2) 가방 확대   오른쪽 아래의 가방이 화면 한가운데로 오며 2배(CONFIG.exchangeTally.scale. 끝에서 살짝 넘쳤다 돌아오는 ease-out-back)
//   3) 칸별 판매   동 → 은 → 금 가운데 가진 칸만 차례로: 아이콘이 커졌다 돌아오고, 개수가 0까지 줄고, 코인 몇 개가 가진 돈 표시로 날아가고, 칸 위에 "+금액"
//   4) 총액 확정   가진 돈의 숫자가 최종값까지 올라가고, 다 오르면 커졌다 돌아오며 금색으로 번쩍
//   4-2) 남긴 시간 조기 귀환으로 이월된 시간이 있으면(game.carriedTime > 0) 가방 아래에 "남긴 시간 N초 → 보스전 +N초"(디렉터, 2026-11-23).
//                 강화석 안내 자리의 바로 위 줄이고, 강화석 안내가 이어지면 그것이 끝날 때 같이 사라집니다. 색은 로비 팔레트의 글자색(금색 아님)
//   5) 강화석     팔리지 않고 남습니다. 있으면 그 칸이 한 번 빛나고 가방 아래에 "강화석 N개: 상인에게서 사용·판매"
//   6) 복귀       가방이 제자리로 돌아가 사라지고 조작이 풀립니다
// 연출 동안에는 위쪽의 다음 목적지 표시가 숨습니다(game.paused일 때 숨는 규칙 그대로. 디렉터 확정, 2026-11-23)
// 건너뛰기: 클릭이나 스페이스 한 번 = 남은 연출을 4배속, 두 번 = 바로 끝난 상태
// 동 / 은 / 금이 하나도 없으면 연출 없이 바로 움직일 수 있습니다(강화석만 있으면 조작을 잠그지 않고 5번만 가방 자리에서 보여 줍니다)
// 그때도 남긴 시간 안내(4-2)만은 가방 자리에서 보여 줍니다(조작은 잠그지 않습니다. 강화석이 없으면 가방은 보이지 않고 글만 나옵니다)
//
// 가방은 bag.js의 부품을 하나 더 만들어 씁니다(파밍 HUD의 가방은 건드리지 않습니다). 로비에서는 오른쪽 아래에 지갑이 있어서,
// 이 가방의 제자리는 지갑 바로 위입니다. 코인이 날아가는 길은 lootbag.js와 같은 곡선입니다(flightPoint)
// ─────────────────────────────────────────────

const cfg = CONFIG.exchangeTally;
const hudEl = document.getElementById("hud");
const walletEl = document.getElementById("lobbyWallet");

// 화면 가장자리를 어둡게 하는 막: HUD의 맨 아래 층에 둡니다(HUD의 글자는 어두워지지 않게)
const dimEl = document.createElement("div");
dimEl.id = "tallyDim";
dimEl.style.setProperty("--tallyDim", String(cfg.dim));
hudEl.insertBefore(dimEl, hudEl.firstChild);

// 가방, "+금액" 글자, 날아가는 코인, 번쩍임을 담는 층: 화면을 덮는 검은 막(#fade)보다 아래에 둡니다
const layerEl = document.createElement("div");
layerEl.id = "tallyLayer";
hudEl.insertBefore(layerEl, document.getElementById("fade"));
const bagWrap = document.createElement("div");
bagWrap.id = "tallyBag";
layerEl.appendChild(bagWrap);
const bag = createBag(bagWrap);
const noteEl = document.createElement("div");
noteEl.id = "tallyNote";
layerEl.appendChild(noteEl);
const carryEl = document.createElement("div");   // 남긴 시간 안내(강화석 안내의 바로 위 줄)
carryEl.id = "tallyCarry";
layerEl.appendChild(carryEl);
const flashEl = document.createElement("div");
flashEl.id = "tallyFlash";
layerEl.appendChild(flashEl);

const bagItems = {};
for (const item of CONFIG.hud.bagItems) bagItems[item.id] = item;

const coinPool = [];   // 날아가는 코인의 요소 { element, kind, busy }
const gainPool = [];   // "+금액" 글자의 요소 { element, busy }

// 지금 돌고 있는 연출. 없으면 null
//   counts 판 재화의 개수, value 그 합계(돈), stones 강화석 수, lock 조작을 잠갔는지(동 / 은 / 금이 있을 때)
//   carried 보스전으로 이월된 시간(초), timeLeft 귀환할 때 남은 시간(초). 이월이 0이면 남긴 시간 안내는 나오지 않습니다
//   stages 차례로 지나갈 구간들 [{ name, dur, kind }], index 지금 구간, time 그 구간에서 흐른 시간
//   speed 빠르기(건너뛰기 한 번이면 skipSpeed), skips 건너뛰기를 누른 횟수, started 화면이 밝아져 실제로 시작했는지
//   coins 날아가는 코인들, gains 떠 있는 "+금액" 글자들, home / move 가방의 제자리와 한가운데까지의 거리
let run = null;

function easeOutBack(t) {
  const c = cfg.overshoot;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
}
function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

// 연출을 준비합니다(lobby.js의 autoExchange가 돈을 준 직후에 부릅니다). sold: { counts 판 재화의 개수 { copper, silver, gold }, value 받은 돈 }
// 여기서는 조작을 잠그고 가진 돈 표시를 예전 값으로 묶어 두기만 합니다. 실제 시작은 화면이 다 밝아진 뒤(updateTally)
// onDone: 조작을 잠근 연출이 끝났을 때(가방이 제자리로 돌아와 잠금이 풀릴 때, 또는 건너뛰어 바로 끝났을 때) 한 번 부를 함수.
// 돌려주는 값: 조작을 잠그는 연출을 시작했으면 true(그때만 onDone이 불립니다)
export function startTally(sold, onDone) {
  cancelTally();
  const kinds = COINS.filter(function (coin) { return (sold.counts[coin.id] || 0) > 0; });
  const stones = game.stones;
  const carried = game.carriedTime;   // 조기 귀환으로 보스전에 이월된 시간(초). 타이머 0으로 끝났으면 0
  if (kinds.length === 0 && stones <= 0 && carried <= 0) return false;   // 보여 줄 것이 없으면 연출 없이 바로 움직일 수 있습니다

  const stages = [];
  const lock = kinds.length > 0;
  if (lock) {
    stages.push({ name: "prepare", dur: cfg.prepare });
    stages.push({ name: "grow", dur: cfg.grow });
    // 칸별 판매: 칸당 slot초, 칸 사이 slotGap초. 판매 구간이 maxSell초를 넘으면 칸당 시간을 줄여 맞춥니다
    let slot = cfg.slot;
    const gaps = (kinds.length - 1) * cfg.slotGap;
    if (kinds.length * slot + gaps > cfg.maxSell) slot = Math.max(cfg.slotMin, (cfg.maxSell - gaps) / kinds.length);
    kinds.forEach(function (coin, i) {
      if (i > 0) stages.push({ name: "gap", dur: cfg.slotGap });
      stages.push({ name: "sell", dur: slot, kind: coin.id, order: i });
    });
    stages.push({ name: "total", dur: cfg.total });
    if (carried > 0) stages.push({ name: "carry", dur: cfg.carryNote });
    if (stones > 0) stages.push({ name: "stone", dur: cfg.stoneNote });
    stages.push({ name: "back", dur: cfg.back });
    stages.push({ name: "fade", dur: cfg.fade });
    game.paused = true;                 // 조작 잠금(로비에서는 창이 열려 있을 때와 같은 멈춤)
    game.moneyHidden = sold.value;      // 가진 돈 표시는 4번(총액 확정)에서 오릅니다
  } else {
    // 동 / 은 / 금이 없을 때: 조작을 잠그지 않고 가방 자리에서 남긴 시간 안내와 강화석 안내만 보여 줍니다
    stages.push({ name: "appear", dur: cfg.fade });
    if (carried > 0) stages.push({ name: "carry", dur: cfg.carryNote });
    if (stones > 0) stages.push({ name: "stone", dur: cfg.stoneNote });
    stages.push({ name: "fade", dur: cfg.fade });
  }
  run = {
    counts: Object.assign({}, sold.counts), value: sold.value, stones: stones, lock: lock,
    carried: carried, timeLeft: game.farmEnd ? game.farmEnd.timeLeft : carried,
    locked: lock,   // 조작을 잠그는 연출로 시작했는지(lock은 조작이 풀리면 false가 되지만 이 값은 그대로입니다. 안내 글의 자리를 정합니다)
    stages: stages, index: 0, time: 0, speed: 1, skips: 0, started: false,
    coins: [], gains: [], home: null, move: { x: 0, y: 0 },
    onDone: lock ? onDone || null : null,
  };
  return lock;
}

// 연출이 끝났음을 한 번만 알립니다(로비가 이때 보스 문의 봉인을 풉니다)
function notifyDone() {
  if (!run || !run.onDone) return;
  const done = run.onDone;
  run.onDone = null;
  done();
}

// 연출을 바로 끝난 상태로 만듭니다(두 번째 건너뛰기, 로비를 떠날 때). 최종 금액은 이미 game.money에 있습니다
export function cancelTally() {
  if (!run) return;
  for (const coin of run.coins) releaseCoin(coin);
  for (const gain of run.gains) releaseGain(gain);
  layerEl.classList.remove("show");
  layerEl.style.opacity = "1";
  dimEl.style.opacity = "0";
  noteEl.style.opacity = "0";
  carryEl.style.opacity = "0";
  bagWrap.style.transform = "none";
  game.moneyHidden = 0;
  if (run.lock) game.paused = false;
  notifyDone();
  run = null;
}

// 연출이 돌고 있는지, 지금 어느 구간인지(도구와 확인용. 시작을 기다리는 중이면 "wait", 없으면 null)
export function tallyActive() {
  return !!run;
}
export function tallyStage() {
  if (!run) return null;
  return run.started ? run.stages[run.index].name : "wait";
}

// 건너뛰기: 한 번 = 남은 연출을 skipSpeed배속, 두 번 = 바로 끝. 조작을 잠근 연출이 실제로 시작한 뒤에만 받습니다. 받았으면 true
function skip() {
  if (!run || !run.started || !run.lock) return false;
  run.skips += 1;
  if (run.skips === 1) run.speed = cfg.skipSpeed;
  else cancelTally();
  return true;
}
// 건너뛰는 데 쓴 입력이 게임의 조작으로 이어지지 않게 합니다(두 번째 입력으로 잠금이 풀리는 순간 캐릭터가 공격하거나 구르지 않게):
// 클릭은 "누르고 있음"을 지우고, 스페이스는 뒤에 등록된 main.js의 구르기까지 가지 않게 막습니다(이 파일이 main.js보다 먼저 듣습니다)
window.addEventListener("mousedown", function (e) {
  if (e.button === 0 && skip()) mouse.down = false;
});
window.addEventListener("keydown", function (e) {
  if (e.code === "Space" && !e.repeat && skip()) {
    e.preventDefault();
    e.stopImmediatePropagation();
  }
});

function takeCoin(kind) {
  let slot = null;
  for (const each of coinPool) if (!each.busy) { slot = each; break; }
  if (!slot) {
    const element = document.createElement("div");
    element.className = "lootFly";   // 파밍에서 날아가는 아이콘과 같은 스타일
    layerEl.appendChild(element);
    slot = { element: element, kind: "", busy: false };
    coinPool.push(slot);
  }
  if (slot.kind !== kind) {
    slot.kind = kind;
    slot.element.innerHTML = bagIconHtml(bagItems[kind]);
  }
  slot.busy = true;
  return slot;
}
function releaseCoin(coin) {
  coin.slot.busy = false;
  coin.slot.element.style.display = "none";
}
function takeGain() {
  for (const each of gainPool) if (!each.busy) { each.busy = true; return each; }
  const element = document.createElement("div");
  element.className = "tallyGain";
  layerEl.appendChild(element);
  const slot = { element: element, busy: true };
  gainPool.push(slot);
  return slot;
}
function releaseGain(gain) {
  gain.slot.busy = false;
  gain.slot.element.style.display = "none";
}

function walletCenter() {
  const r = walletEl.getBoundingClientRect();
  return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
}

// 실제 시작(화면이 다 밝아진 순간): 가방을 제자리(지갑 바로 위)에 놓고 개수를 채웁니다
function begin() {
  run.started = true;
  for (const coin of COINS) bag.setCount(coin.id, run.counts[coin.id] || 0);
  bag.setCount("stone", run.stones);
  layerEl.classList.add("show");
  layerEl.style.opacity = "0";
  noteEl.style.opacity = "0";
  carryEl.style.opacity = "0";
  bagWrap.style.transform = "none";
  // 동 / 은 / 금도 강화석도 없이 남긴 시간 안내만 보여 줄 때는 빈 가방을 띄우지 않습니다(자리는 그대로 두고 글의 기준으로만 씁니다)
  bagWrap.style.visibility = run.lock || run.stones > 0 ? "visible" : "hidden";
  const wallet = walletEl.getBoundingClientRect();
  const h = window.innerHeight;
  bagWrap.style.bottom = (h - wallet.top + cfg.homeGap * h) + "px";
  const r = bagWrap.getBoundingClientRect();
  run.home = { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
  run.move = { x: window.innerWidth / 2 - run.home.x, y: h / 2 - run.home.y };
  enter(run.stages[0]);
}

// 가방의 자리와 크기: k = 0 제자리(1배) ~ 1 화면 한가운데(scale배). ease-out-back은 1을 살짝 넘었다 돌아옵니다
function placeBag(k) {
  bagWrap.style.transform = "translate(" + run.move.x * k + "px, " + run.move.y * k + "px) scale(" + (1 + (cfg.scale - 1) * k) + ")";
}

// 구간에 들어설 때 한 번 하는 일
function enter(stage) {
  if (stage.name === "sell") {
    const count = run.counts[stage.kind];
    const coin = COINS.find(function (c) { return c.id === stage.kind; });
    bag.punchIcon(stage.kind, cfg.punch, Math.max(0.08, stage.dur / run.speed));
    // 코인 몇 개가 칸에서 가진 돈 표시로 날아갑니다(개수는 가진 수에 맞추되 coinsMin ~ coinsMax개)
    const flying = Math.max(cfg.coinsMin, Math.min(cfg.coinsMax, count));
    const from = bag.slotCenter(stage.kind);
    for (let i = 0; i < flying; i++) {
      run.coins.push({ slot: takeCoin(stage.kind), x0: from.x, y0: from.y, wait: stage.dur * cfg.coinSpread * i / flying, age: 0 });
    }
    // 칸 위에 "+금액"(보상의 금색). 옆 칸과 겹치지 않게 칸의 위쪽 가장자리에서 떠오릅니다
    const gain = takeGain();
    gain.element.textContent = "+" + count * coin.value;
    run.gains.push({ slot: gain, kind: stage.kind, age: 0 });
    // (효과음 자리) 칸 하나가 팔릴 때. 칸마다 음높이를 조금씩 올립니다(stage.order = 0, 1, 2 …)
  } else if (stage.name === "carry") {
    carryEl.textContent = cfg.carryText.replace("{n}", run.timeLeft).replace("{c}", run.carried);
  } else if (stage.name === "stone") {
    bag.arrive("stone");   // 강화석 칸이 한 번 빛납니다(팔리지 않고 남는다는 표시)
    noteEl.textContent = cfg.stoneText.replace("{n}", run.stones);
  } else if (stage.name === "total") {
    // (효과음 자리) 총액이 올라가기 시작할 때
  }
}

// 구간이 끝날 때 한 번 하는 일(건너뛰어 여러 구간을 한꺼번에 지나가도 빠지지 않습니다)
function leave(stage) {
  if (stage.name === "prepare") dimEl.style.opacity = "1";
  else if (stage.name === "grow") placeBag(1);
  else if (stage.name === "sell") bag.setCount(stage.kind, 0);
  else if (stage.name === "total") {
    game.moneyHidden = 0;
    // 최종값에서 가진 돈 표시가 커졌다 돌아오고 금색으로 번쩍입니다
    const r = walletEl.getBoundingClientRect();
    flashEl.style.left = r.left + "px";
    flashEl.style.top = r.top + "px";
    flashEl.style.width = r.width + "px";
    flashEl.style.height = r.height + "px";
    flashEl.animate([{ opacity: cfg.flashOpacity }, { opacity: 0 }], { duration: cfg.flashTime * 1000 / run.speed, easing: "ease-out" });
    walletEl.animate([{ transform: "scale(1)" }, { transform: "scale(" + cfg.totalPunch + ")" }, { transform: "scale(1)" }],
      { duration: cfg.totalPunchTime * 1000 / run.speed, easing: "ease-out" });
    // (효과음 자리) 총액이 확정됐을 때
  } else if (stage.name === "carry") {
    // 강화석 안내가 이어지면 그동안에도 떠 있다가 같이 사라집니다. 이어지지 않으면 여기서 끝
    carryEl.style.opacity = followedByStone(stage) ? "1" : "0";
  } else if (stage.name === "stone") {
    noteEl.style.opacity = "0";
    carryEl.style.opacity = "0";
  } else if (stage.name === "back") {
    placeBag(0);
    dimEl.style.opacity = "0";
    // 가방이 제자리로 돌아왔으면 조작을 풉니다(가방이 사라지는 동안에는 이미 움직일 수 있습니다)
    if (run.lock) {
      game.paused = false;
      run.lock = false;
    }
    notifyDone();
  }
}

// 남긴 시간 안내 구간의 바로 다음이 강화석 안내 구간인지
function followedByStone(stage) {
  const next = run.stages[run.stages.indexOf(stage) + 1];
  return !!next && next.name === "stone";
}

// 안내 글 두 줄의 자리: 가방의 아래쪽 가운데. 남긴 시간 안내가 있으면 그것이 윗줄이고 강화석 안내는 한 줄 아래로 내려갑니다.
// 조작을 잠그지 않는 연출(동 / 은 / 금이 없을 때)에서는 가방이 제자리(지갑 바로 위)에 있어서, 글을 가방 아래에 두면 지갑과 겹칩니다.
// 그때는 가방의 위쪽에 둡니다(남긴 시간 안내가 윗줄인 것은 같습니다)
function placeNotes() {
  const line = cfg.noteLine * window.innerHeight;
  const rows = (run.carried > 0 ? 1 : 0) + (run.stones > 0 ? 1 : 0);
  let r = bagWrap.getBoundingClientRect();
  let top = r.bottom;   // 조작을 잠근 연출: 가방 아래에서 시작
  let center = (r.left + r.right) / 2;
  if (!run.locked) {
    // 잠그지 않은 연출: 가방(가방이 안 보이면 지갑)의 위에서 줄 수만큼 올라간 곳에서 시작합니다.
    // 화면 오른쪽 끝이라 글이 화면 밖으로 나가지 않게 가로 자리를 안쪽으로 당깁니다
    if (run.stones <= 0) r = walletEl.getBoundingClientRect();
    top = r.top - (rows + 0.6) * line;
    const half = Math.max(run.carried > 0 ? carryEl.offsetWidth : 0, run.stones > 0 ? noteEl.offsetWidth : 0) / 2;
    const margin = CONFIG.hud.safeMargin * Math.min(window.innerWidth, window.innerHeight);
    center = Math.min((r.left + r.right) / 2, window.innerWidth - margin - half);
  }
  const x = center + "px";
  carryEl.style.left = x;
  carryEl.style.top = top + "px";
  noteEl.style.left = x;
  noteEl.style.top = top + (run.carried > 0 ? line : 0) + "px";
}

// 구간 안에서 매 프레임 하는 일. p: 그 구간의 진행(0 ~ 1)
function apply(stage, p) {
  if (stage.name === "prepare") {
    layerEl.style.opacity = String(p);
    dimEl.style.opacity = String(p);
  } else if (stage.name === "appear") {
    layerEl.style.opacity = String(p);
  } else if (stage.name === "grow") {
    layerEl.style.opacity = "1";
    placeBag(easeOutBack(p));
  } else if (stage.name === "sell") {
    const count = run.counts[stage.kind];
    bag.setCount(stage.kind, Math.round(count * (1 - p)));
  } else if (stage.name === "total") {
    game.moneyHidden = Math.round(run.value * (1 - easeOutCubic(p)));
  } else if (stage.name === "carry") {
    // 남긴 시간 안내: 짧게 나타나고, 강화석 안내가 이어지지 않을 때만 이 구간의 끝에서 사라집니다
    const edge = cfg.noteFade / stage.dur;
    const out = followedByStone(stage) ? 1 : (1 - p) / edge;
    carryEl.style.opacity = String(Math.max(0, Math.min(1, p / edge, out)));
    placeNotes();
  } else if (stage.name === "stone") {
    // 글자는 처음과 끝에 짧게 나타나고 사라집니다
    const edge = cfg.noteFade / stage.dur;
    noteEl.style.opacity = String(Math.max(0, Math.min(1, p / edge, (1 - p) / edge)));
    // 위 줄의 남긴 시간 안내는 이미 떠 있고, 강화석 안내와 같이 사라집니다
    if (run.carried > 0) carryEl.style.opacity = String(Math.max(0, Math.min(1, (1 - p) / edge)));
    placeNotes();
  } else if (stage.name === "back") {
    const k = 1 - easeInOut(p);
    placeBag(k);
    dimEl.style.opacity = String(k);
  } else if (stage.name === "fade") {
    layerEl.style.opacity = String(1 - p);
  }
}

// 매 프레임 호출(rawDt: 실제로 흐른 시간). 메인 루프가 HUD를 갱신한 뒤에 부릅니다
export function updateTally(rawDt) {
  if (!run) return;
  if (!run.started) {
    if (game.phase !== "lobby") { cancelTally(); return; }
    if (game.inTransition) return;   // 화면이 다 밝아질 때까지 기다립니다(run.js)
    begin();
  }
  const dt = rawDt * run.speed;

  // 구간을 진행합니다(빠르게 돌리면 한 프레임에 여러 구간을 지나갈 수 있습니다)
  run.time += dt;
  while (run.time >= run.stages[run.index].dur) {
    leave(run.stages[run.index]);
    run.time -= run.stages[run.index].dur;
    run.index += 1;
    if (run.index >= run.stages.length) { cancelTally(); return; }
    enter(run.stages[run.index]);
  }
  const stage = run.stages[run.index];
  apply(stage, stage.dur > 0 ? run.time / stage.dur : 1);

  // 날아가는 코인: 칸에서 가진 돈 표시까지 lootbag.js와 같은 곡선으로
  const size = cfg.coinSize * window.innerHeight;
  const target = walletCenter();
  for (let i = run.coins.length - 1; i >= 0; i--) {
    const coin = run.coins[i];
    if (coin.wait > 0) { coin.wait -= dt; continue; }
    coin.age += dt;
    const t = coin.age / cfg.coinFly;
    if (t >= 1) {
      releaseCoin(coin);
      run.coins.splice(i, 1);
      continue;
    }
    const at = flightPoint(coin.x0, coin.y0, target.x, target.y, t);
    const style = coin.slot.element.style;
    style.display = "block";
    style.width = size + "px";
    style.height = size + "px";
    style.transform = "translate(" + (at.x - size / 2) + "px, " + (at.y - size / 2) + "px) scale(" + at.scale + ")";
  }

  // "+금액" 글자: 칸의 위쪽 가장자리에서 조금 떠오르다 흐려집니다
  for (let i = run.gains.length - 1; i >= 0; i--) {
    const gain = run.gains[i];
    gain.age += dt;
    const t = gain.age / cfg.gainTime;
    if (t >= 1) {
      releaseGain(gain);
      run.gains.splice(i, 1);
      continue;
    }
    const center = bag.slotCenter(gain.kind);
    const half = bag.slotSize(gain.kind) / 2;
    const style = gain.slot.element.style;
    style.display = "block";
    style.opacity = String(t < cfg.gainHold ? 1 : 1 - (t - cfg.gainHold) / (1 - cfg.gainHold));
    style.transform = "translate(" + center.x + "px, " + (center.y - half - cfg.gainRise * window.innerHeight * easeOutCubic(t)) + "px) translate(-50%, -100%)";
  }
}
