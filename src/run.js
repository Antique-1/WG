import { CONFIG } from "./config.js";
import { game, room, enemies, resetGame, initialPerkState } from "./state.js";
import { onTimeUp } from "./timer.js";
import { resetRunLog, printRunLog, noteFarmEnd } from "./runlog.js";
import { getDamage, getRollCharges, getWeaponStage, getLevel, getReturnTime } from "./progress.js";
import { showResult, hideResult } from "./hud.js";
import { buildRoom } from "./room.js";
import { player, applyCharacterLook } from "./player.js";
import { spawnBoss, clearEnemies } from "./enemy.js";
import { collectAllDrops } from "./drop.js";
import { clearCenterObject, finishChest } from "./chest.js";
import { closeAltar } from "./altar.js";
import { startFloor, canReturn } from "./floor.js";
import { resetShop } from "./shop.js";
import { loadRecords, saveRun } from "./record.js";
import { openLobby, closeLobby } from "./lobby.js";

// ─────────────────────────────────────────────
// 한 판의 흐름(디렉터, 2026-11-22): 로비 → 탑 파밍 → 로비 → 보스 → 결과
// 단계는 game.phase에 적혀 있고, 단계를 바꾸는 일은 전부 이 파일에서 합니다.
// 파밍은 판마다 한 번, 보스도 한 번입니다. 되풀이하는 구조가 아닙니다
//
// 시계는 판에 하나입니다(디렉터, 2026-11-23 시계 통합. CONFIG.run.totalTime): 파밍에서 흐르고, 로비에서 멈추고, 보스전에서 이어서 흐릅니다.
// 파밍에서 쓰고 남은 시간이 곧 보스전 시간입니다. 이 파일은 시계를 다시 채우거나 더하지 않습니다(새 판의 resetGame만 처음 값으로 돌립니다)
//
// 판을 끝내는 길은 셋이고 각각 함수 하나입니다
//   returnToLobby()  귀환 계단: 파밍을 끝내고 로비로(남은 시간을 그대로 들고 갑니다) → 상인 → 보스전
//   failFarming()    파밍 중에 시계가 0: 판 실패("침식됨"). 로비와 보스전 없이 바로 결과 화면
//   finishBoss(win)  보스전 종료: 보스 처치(승리) 또는 시계 0(패배) → 결과 화면
//
//   newRun()            새 판: 로비(phase = "lobby", lobbyStage = "start"). 게임을 켰을 때와 결과 화면에서 R을 눌렀을 때
//   로비의 출구         → (화면이 어두워짐) → startFarming()  탑 1층부터 파밍(phase = "farming") → 밝아지며 "탑 1층"
//   귀환 계단에서 E     → returnToLobby()  짧은 연출(phase = "ending": 게임 속도 1 → 0 → 화면이 어두워짐)
//                       → enterLobby("after")  로비(phase = "lobby", lobbyStage = "after"). 자동 환전(밝아진 뒤 결산 연출. tally.js) → 상인 → 보스 문
//   파밍 중 시계 0      → failFarming()    같은 연출(느려짐 → 어두워짐) → 결과(phase = "result". 사유 "침식됨")
//   로비의 출구         → (화면이 어두워짐) → startBoss()     보스전(phase = "boss") → 밝아지며 "보스"
//   보스 처치 또는 시계 0 → finishBoss()  결과(phase = "result")
//   R 키                → newRun()
//
// 로비가 판의 어느 쪽인지는 game.lobbyStage("start" 판 시작 전 / "after" 파밍 후)에 있습니다.
// 로비의 공간과 시설은 lobby.js가 맡고, 출구로 나갈 때 이 파일의 leaveLobby를 부릅니다
// ─────────────────────────────────────────────

const fadeEl = document.getElementById("fade");
const titleEl = document.getElementById("stageTitle");

// 화면을 덮는 검은 막의 진하기(0 투명 ~ 1 완전히 검정). 장소를 옮길 때 씁니다
let fade = 0;
function setFade(value) {
  fade = Math.max(0, Math.min(1, value));
  fadeEl.style.opacity = String(fade);
}

// 장소를 옮기는 연출의 진행 상태.
//   step     "slow"(게임이 느려짐. 파밍이 끝날 때만) → "out"(어두워짐) → "in"(새 장소에서 밝아짐) → null(끝)
//   atBlack  화면이 다 어두워진 순간에 부를 함수(장소를 바꿉니다)
//   title    밝아지기 시작할 때 화면 가운데에 띄울 장소의 이름({ title, sub }). 없으면 띄우지 않습니다
//   hold     밝아지는 동안 게임을 멈춰 둘지(탑·보스 방에 들어갈 때: 화면이 다 보이기 전에 타이머와 적이 움직이지 않게)
const transition = { step: null, time: 0, atBlack: null, title: null, hold: false };

function startTransition(step, atBlack, title, hold) {
  transition.step = step;
  transition.time = 0;
  transition.atBlack = atBlack;
  transition.title = title || null;
  transition.hold = !!hold;
  game.inTransition = true;
}

function cancelTransition() {
  transition.step = null;
  game.inTransition = false;
  setFade(0);
  titleEl.classList.remove("show");
}

// 장소의 이름을 화면 가운데에 띄웁니다(나타났다 사라지는 것은 index.html의 애니메이션)
function showTitle(texts, seconds) {
  const sub = texts.sub.replace("{t}", Math.round(seconds));
  titleEl.innerHTML = "<b>" + texts.title + "</b><span>" + sub + "</span>";
  titleEl.style.setProperty("--titleTime", CONFIG.lobby.transition.titleTime + "s");
  titleEl.classList.remove("show");
  void titleEl.offsetWidth;   // 애니메이션을 처음부터 다시 틀게 합니다(같은 클래스를 뗐다 붙이기만 하면 다시 틀지 않습니다)
  titleEl.classList.add("show");
  // (효과음 자리) 탑이나 보스 방에 들어갈 때
}

// 탑이나 보스 방에 남아 있던 것들을 치우고, 전투 연출용 값들을 처음 상태로 되돌립니다
function clearFight() {
  clearEnemies();
  clearCenterObject();
  closeAltar();
  game.paused = false;
  game.invuln = 0;
  game.attackCd = 0;
  game.roll = 0;
  game.rollInvuln = 0;
  game.rollCd = 0;
  game.hitStop = 0;
  game.shake = 0;
  game.buffs = { speed: 0, speedAmount: 0, invuln: 0 };   // 침식 제단의 버프는 탑 안에서만 갑니다(로비와 보스전으로 가져가지 않습니다)
}

// 로비에 들어갑니다. stage: "start"(판 시작 전) 또는 "after"(파밍 후)
function enterLobby(stage) {
  clearFight();
  game.phase = "lobby";
  game.lobbyStage = stage;
  game.timeScale = 1;
  game.rollCharges = getRollCharges();
  openLobby({ onExit: leaveLobby });
}

// 로비의 출구로 나갑니다: 판 시작 전이면 탑 1층으로, 파밍 후면 보스 방으로.
// 화면이 어두워진 사이에 장소를 바꾸고, 밝아지면서 장소의 이름을 띄웁니다. 그동안 캐릭터와 게임은 멈춰 있습니다
function leaveLobby() {
  if (transition.step) return;   // 이미 옮기는 중
  const toTower = game.lobbyStage === "start";
  const titles = CONFIG.lobby.transition.titles;
  game.paused = true;
  startTransition("out", function () {
    if (toTower) startFarming();
    else startBoss();
    showTitle(toTower ? titles.farming : titles.boss, game.time);
  }, null, true);
}

// 새 판을 시작합니다. 모든 것을 처음 상태로 되돌리고 로비에서 시작합니다.
// 캐릭터는 마지막으로 고른 것(없거나 잠겨 있으면 쓸 수 있는 첫 캐릭터)이고, 로비의 캐릭터 교체에서 바꿀 수 있습니다
export function newRun() {
  resetGame();
  resetRunLog();
  resetShop();
  cancelTransition();
  game.character = loadRecords().selected;
  applyCharacterLook();
  hideResult();
  enterLobby("start");
}

// 탑 1층부터 파밍을 시작합니다(침식 타이머가 흐르기 시작합니다)
function startFarming() {
  closeLobby();
  game.phase = "farming";
  startFloor("normal");
}

// 로비를 건너뛰고 characterId 캐릭터로 바로 1층 파밍을 시작합니다.
// 게임에서는 쓰지 않습니다. 도구(tools/capture-frames.mjs)와 자동 확인이 장면을 빨리 맞추려고 부릅니다
export function startRun(characterId) {
  resetGame();
  resetRunLog();
  resetShop();
  cancelTransition();
  game.character = characterId;
  applyCharacterLook();
  hideResult();
  clearFight();
  startFarming();
}

// ── 판을 끝내는 길 1: 귀환 ──
// 귀환 계단으로 파밍을 끝내고 로비로 돌아갑니다. 번 것을 확정하고, 시계에 남은 시간(소수점 버림)을 그대로 들고 갑니다.
// 단계가 "ending"이 되면 시계는 더 흐르지 않고(timer.js는 파밍과 보스전에서만 시간을 줄입니다), 로비에서도 멈춰 있다가
// 보스 방에 들어가면 그 시간에서 이어서 흐릅니다(startBoss는 시계를 건드리지 않습니다).
// 재화는 여기서 돈으로 바꾸지 않습니다. 로비에 들어설 때 자동으로 바뀝니다(lobby.js의 autoExchange)
function returnToLobby() {
  if (game.phase !== "farming") return;
  game.time = getReturnTime();   // 소수점 버림. 계단의 팻말("보스전 N초")과 같은 함수입니다(progress.js)
  game.farmEnd = { returned: true, floor: game.floor, timeLeft: game.time };
  noteFarmEnd(game.farmEnd);     // 확인용 판 기록에 귀환한 층과 남은 시간을 남깁니다
  printRunLog();                 // 확인용: 층별 방 클리어 시간과 맞아서 잃은 시간을 콘솔에 찍습니다(runlog.js)
  // (효과음 자리) 귀환 계단으로 내려갈 때
  game.phase = "ending";
  game.timeScale = 1;
  finishChest();       // 다 때린 상자가 열리기를 기다리는 중이었다면, 그 보상도 번 것이므로 지금 엽니다
  collectAllDrops();   // 아직 날아오던 재화도 번 것이므로 전부 줍습니다
  startTransition("slow", function () {
    collectAllDrops();   // 느려지는 동안 새로 떨어진 것이 있으면 그것도 줍습니다
    enterLobby("after");
  }, null, false);
}

// 귀환 계단 앞에서 E를 눌렀을 때(main.js): 귀환할 수 있으면(방을 끝냈고 계단 앞에 서 있음. floor.js의 canReturn) 귀환합니다.
// 확인 창은 없습니다. 귀환했으면 true
export function tryReturn() {
  if (transition.step || !canReturn()) return false;
  returnToLobby();
  return true;
}

// ── 판을 끝내는 길 2: 파밍 중에 시계가 0(판 실패) ──
// 귀환하지 못하고 탑 안에서 시간이 다 됐습니다("침식됨"). 로비와 보스전 없이 바로 결과 화면으로 갑니다.
// 번 재화는 사라집니다(돈으로 바뀌는 곳은 로비뿐이라, 로비에 가지 않으면 아무것도 남지 않습니다).
// 연출은 귀환할 때와 같습니다: 게임이 느려짐 → 화면이 어두워짐 → (어두워진 순간 결과 화면을 띄움) → 밝아짐
// (그전에는 타이머 0이면 로비로 가서 보스전을 기본 시간으로 치렀습니다. 디렉터, 2026-11-23에 이것으로 바꿈)
function failFarming() {
  if (game.phase !== "farming") return;
  game.farmEnd = { returned: false, floor: game.floor, timeLeft: 0 };
  noteFarmEnd(game.farmEnd);
  printRunLog();
  // (효과음 자리) 침식됨
  game.phase = "ending";
  game.timeScale = 1;
  startTransition("slow", function () { showOutcome("eroded"); }, null, false);
}

// 개발자 모드(devmode.js)의 "파밍 건너뛰기": 바로 파밍 후 로비로 갑니다. 건너뛰었으면 true.
//   파밍 중이면 지금 귀환한 것과 똑같이 끝냅니다(그때까지 번 재화는 돈이 되고, 시계에 남은 시간을 그대로 들고 갑니다)
//   판 시작 전의 로비면 탑에 들어가지 않고 화면만 어두워졌다가 파밍 후 로비가 됩니다(번 것은 없고 시계는 가득 찬 그대로. 돈은 개발자 모드에서 정합니다)
export function skipFarming() {
  if (transition.step) return false;   // 이미 장소를 옮기는 중
  if (game.phase === "farming") {
    returnToLobby();
    return true;
  }
  if (game.phase === "lobby" && game.lobbyStage === "start") {
    game.paused = true;
    game.farmEnd = { returned: true, floor: game.floor, timeLeft: getReturnTime() };
    startTransition("out", function () { enterLobby("after"); }, null, false);
    return true;
  }
  return false;
}

// 보스전 시작: 보스 방을 만듭니다. 시계는 건드리지 않습니다: 귀환할 때 남긴 시간에서 이어서 흐릅니다(보스전만의 제한 시간은 없습니다)
// (내보내는 이유: 기준 화면을 찍는 도구가 로비를 거치지 않고 바로 보스전을 열 때 씁니다. 게임에서는 leaveLobby만 부릅니다)
export function startBoss() {
  closeLobby();
  clearFight();
  game.phase = "boss";
  game.perkState = initialPerkState();   // 공격 횟수, 누적, 시간제 효과를 처음 상태로
  game.bossHpRatio = 1;
  game.rollCharges = getRollCharges();   // 회피 세트 1단계가 있으면 2번을 채운 채로 시작

  buildRoom({ boss: true });
  player.position.set(0, 0, room.halfH - 3);
  spawnBoss();
}

// ── 판을 끝내는 길 3: 보스전 종료 ──
// win: 보스를 잡았으면 true, 시계가 0이 됐으면 false
function finishBoss(win) {
  if (game.phase !== "boss") return;
  showOutcome(win ? "win" : "bossFail");
}

// 판의 결과를 정리해서 기록에 남기고 결과 화면을 띄웁니다(위의 failFarming과 finishBoss가 부릅니다).
//   outcome  "win" 보스 처치 / "bossFail" 보스전에서 시계 0 / "eroded" 파밍 중에 시계 0(보스 도전 못 함)
function showOutcome(outcome) {
  game.phase = "result";
  const end = game.farmEnd;
  const result = {
    character: game.character,
    outcome: outcome,
    win: outcome === "win",
    bossTried: outcome !== "eroded",           // 보스에 도전했는지(침식된 판은 도전 못 함)
    floor: game.floor,
    dodges: game.dodges,                       // 무적 구르기로 피한 횟수
    perkCount: Object.keys(game.perks).length, // 로비의 상인에게서 고른 선택지 종류 수
    level: getLevel(),
    weaponStage: getWeaponStage(),
    damage: getDamage(),
    timeLeft: game.time,
    // 귀환 기록: 귀환 계단으로 파밍을 끝냈는지, 그때의 층, 그때 남은 시간(= 보스전을 시작한 시간. 시계가 하나라서 같은 값입니다)
    returned: !!(end && end.returned),
    returnFloor: end ? end.floor : game.floor,
    returnTime: end ? end.timeLeft : 0,
    bossDamagePct: Math.round((1 - game.bossHpRatio) * 100),   // 보스 체력을 몇 % 깎았는지(도전 못 했으면 0)
  };
  showResult(result, saveRun(result));
}

// 시계가 0이 됐을 때: 파밍 중이면 판 실패(침식됨), 보스전이면 패배
onTimeUp(function () {
  if (game.phase === "farming") failFarming();
  else if (game.phase === "boss") finishBoss(false);
});

// 매 프레임 호출(게임이 흘러가는 동안): 보스전에서 보스의 남은 체력을 확인하고, 다 깎였으면 승리로 끝냅니다
export function updateRun() {
  if (game.phase !== "boss") return;
  const boss = enemies[0];
  game.bossHpRatio = boss ? Math.max(0, boss.hp / boss.maxHp) : 0;
  if (!boss) finishBoss(true);
}

// 매 프레임 호출(rawDt: 실제로 흐른 시간): 장소를 옮기는 연출을 진행합니다.
//   1) (파밍이 끝날 때만) slowTime초 동안 게임 속도(game.timeScale)가 1에서 0으로 느려집니다(메인 루프가 이 값을 곱해 세계를 움직입니다)
//   2) fadeTime초 동안 화면이 어두워지고, 다 어두워진 순간 장소를 바꿉니다(transition.atBlack)
//   3) fadeTime초 동안 다시 밝아집니다. 탑·보스 방에 들어갈 때는 다 밝아질 때까지 게임을 멈춰 둡니다
export function updateTransition(rawDt) {
  if (!transition.step) return;
  const cfg = CONFIG.lobby.transition;
  transition.time += rawDt;
  if (transition.step === "slow") {
    game.timeScale = Math.max(0, 1 - transition.time / cfg.slowTime);
    if (transition.time >= cfg.slowTime) {
      transition.step = "out";
      transition.time = 0;
    }
  } else if (transition.step === "out") {
    setFade(transition.time / cfg.fadeTime);
    if (transition.time >= cfg.fadeTime) {
      setFade(1);
      transition.atBlack();
      if (transition.hold) game.paused = true;   // 장소를 바꾸는 함수들이 멈춤을 풀어 놓으므로 다시 겁니다
      transition.step = "in";
      transition.time = 0;
    }
  } else if (transition.step === "in") {
    setFade(1 - transition.time / cfg.fadeTime);
    if (transition.time >= cfg.fadeTime) {
      setFade(0);
      if (transition.hold) game.paused = false;
      transition.step = null;
      game.inTransition = false;   // 화면이 다 밝아졌습니다(결산 연출이 이때 시작합니다. tally.js)
    }
  }
}
