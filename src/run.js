import { CONFIG } from "./config.js";
import { game, room, enemies, resetGame, initialPerkState } from "./state.js";
import { onTimeUp } from "./timer.js";
import { resetRunLog, printRunLog, noteTowerEnd } from "./runlog.js";
import { getDamage, getRollCharges } from "./progress.js";
import { showResult, hideResult } from "./hud.js";
import { buildRoom } from "./room.js";
import { player, applyCharacterLook } from "./player.js";
import { clearEnemies } from "./enemy.js";
import { spawnDragon } from "./boss.js";
import { collectAllDrops } from "./drop.js";
import { clearCenterObject, finishChest } from "./chest.js";
import { closeAltar } from "./altar.js";
import { closePicker } from "./perkpick.js";
import { startFloor, onTowerExit } from "./floor.js";
import { resetShop } from "./shop.js";
import { loadRecords, saveRun } from "./record.js";
import { openLobby, closeLobby } from "./lobby.js";
import { playSound } from "./sound.js";

// ─────────────────────────────────────────────
// 한 판의 흐름(디렉터, 2026-11-24. 11단계 구조 변경): 시작 로비 → 대문 → 탑 1 ~ 20층 → 정비소 → 대문 → 보스 → 결과
// 단계는 game.phase에 적혀 있고, 단계를 바꾸는 일은 전부 이 파일에서 합니다.
// 탑은 판마다 한 번, 보스도 한 번입니다. 되풀이하는 구조가 아닙니다.
// (그전 구조: 로비 → 탑 파밍(돈만 범) → 로비에서 쇼핑 → 보스. 파밍 동안 빌드가 없고 빌드를 써 보는 곳이 보스전 한 번뿐이라 바꿨습니다.
//  지금은 탑을 오르며 경험치를 모아 레벨이 오를 때와 엘리트 방을 끝낼 때 퍼크를 얻고 바로 써 봅니다. 그 3택은 floor.js와 perkpick.js가 맡습니다.
//  화폐는 시간 하나입니다(디렉터, 2026-11-27): 탑에서 아끼고, 정비소에서 쓰고, 남은 시간으로 보스와 싸웁니다)
//
// 시계는 판에 하나입니다(CONFIG.run.totalTime): 탑의 방과 보스 방에서 흐르고, 시작 로비·정비소·퍼크를 고르는 동안·장소를 옮기는 연출 동안에는 멈춥니다.
// 이 파일은 시계를 다시 채우거나 더하지 않습니다(새 판의 resetGame만 처음 값으로 돌립니다). 보스전은 남은 시간에서 이어서 흐릅니다
//
// 판이 끝나는 길은 둘이고 각각 함수 하나입니다
//   failRun()        시계가 0: 판 실패("침식됨"). 탑에서든 보스 방에서든 같습니다. 느려짐 → 어두워짐 → 결과 화면
//   winRun()         보스 처치: 승리 → 결과 화면
//
//   newRun()            새 판: 시작 로비(phase = "lobby", lobbyStage = "start"). 게임을 켰을 때와 결과 화면에서 R을 눌렀을 때
//   시작 로비의 대문    → (화면이 어두워짐) → startFarming()   탑 1층(phase = "farming") → 밝아지며 "탑 1층"
//   탑 20층의 문        → enterWorkshop()  (화면이 어두워짐) → 정비소(phase = "lobby", lobbyStage = "after") → 밝아지며 "정비소"
//                         들어서며 "남은 시간 N초 · 여기서 쓰고 남은 시간으로 보스와 싸웁니다"가 잠깐 뜹니다 → 상인(시간으로 삼) → 대문
//   정비소의 대문       → (화면이 어두워짐) → startBoss()      보스전(phase = "boss") → 밝아지며 "보스"
//   시계 0(탑, 보스 방) → failRun()   짧은 연출(phase = "ending": 게임 속도 1 → 0 → 화면이 어두워짐) → 결과(phase = "result". 사유 "침식됨")
//   보스 처치           → winRun()    결과(phase = "result")
//   R 키                → newRun()
//
// 로비 맵이 판의 어느 쪽인지는 game.lobbyStage("start" 시작 로비 / "after" 정비소)에 있습니다.
// 공간과 시설은 lobby.js가 맡고, 대문으로 나갈 때 이 파일의 leaveLobby를 부릅니다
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
//   step     "slow"(게임이 느려짐. 판 실패 때만) → "out"(어두워짐) → "in"(새 장소에서 밝아짐) → null(끝)
//   atBlack  화면이 다 어두워진 순간에 부를 함수(장소를 바꿉니다)
//   hold     밝아지는 동안 게임을 멈춰 둘지(탑·보스 방에 들어갈 때: 화면이 다 보이기 전에 타이머와 적이 움직이지 않게)
const transition = { step: null, time: 0, atBlack: null, hold: false };

function startTransition(step, atBlack, hold) {
  transition.step = step;
  transition.time = 0;
  transition.atBlack = atBlack;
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
  const sub = texts.sub.replace("{t}", Math.floor(seconds));
  titleEl.innerHTML = "<b>" + texts.title + "</b>" + (sub ? "<span>" + sub + "</span>" : "");   // 작은 줄은 있을 때만(탑 1층과 보스는 큰 글씨만: 2026-12-04)
  titleEl.style.setProperty("--titleTime", CONFIG.lobby.transition.titleTime + "s");
  titleEl.classList.remove("show");
  void titleEl.offsetWidth;   // 애니메이션을 처음부터 다시 틀게 합니다(같은 클래스를 뗐다 붙이기만 하면 다시 틀지 않습니다)
  titleEl.classList.add("show");
  // (효과음 자리) 탑, 정비소, 보스 방에 들어갈 때
}

// 탑이나 보스 방에 남아 있던 것들을 치우고, 전투 연출용 값들을 처음 상태로 되돌립니다
function clearFight() {
  clearEnemies();
  clearCenterObject();
  closeAltar();
  closePicker();          // 떠 있던 퍼크 3택 창(개발자 모드로 탑을 건너뛸 때)
  game.picking = false;
  game.settling = false;
  game.paused = false;
  game.invuln = 0;
  game.attackCd = 0;
  game.roll = 0;
  game.rollInvuln = 0;
  game.rollCd = 0;
  game.hitStop = 0;
  game.shake = 0;
  game.buffs = { speed: 0, speedAmount: 0, invuln: 0 };   // 침식 제단의 버프는 탑 안에서만 갑니다(정비소와 보스전으로 가져가지 않습니다)
}

// 로비 맵에 들어갑니다. stage: "start"(시작 로비) 또는 "after"(정비소)
function enterLobby(stage) {
  clearFight();
  game.phase = "lobby";
  game.lobbyStage = stage;
  game.timeScale = 1;
  game.rollCharges = getRollCharges();
  openLobby({ onExit: leaveLobby });
}

// 대문으로 나갑니다: 시작 로비에서는 탑 1층으로, 정비소에서는 보스 방으로.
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
  }, true);
}

// 새 판을 시작합니다. 모든 것을 처음 상태로 되돌리고 시작 로비에서 시작합니다.
// 캐릭터는 마지막으로 고른 것(없거나 잠겨 있으면 쓸 수 있는 첫 캐릭터)이고, 시작 로비의 캐릭터 교체에서 바꿀 수 있습니다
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

// 탑 1층을 시작합니다(침식 타이머가 흐르기 시작합니다)
function startFarming() {
  closeLobby();
  game.phase = "farming";
  startFloor("normal");
}

// 시작 로비를 건너뛰고 characterId 캐릭터로 바로 탑 1층을 시작합니다.
// 게임에서는 쓰지 않습니다. 도구(tools/capture-frames.mjs 등)와 자동 확인이 장면을 빨리 맞추려고 부릅니다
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

// ── 탑을 끝내고 정비소로(탑 20층의 문) ──
// 시계에 남은 시간을 그대로 들고 갑니다. 정비소에서는 시계가 멈춰 있고(상인에게서 살 때만 줄어듭니다), 보스 방에 들어가면 그 시간에서 이어서 흐릅니다.
// 화면이 어두워지기 시작하는 순간부터 게임을 멈춥니다(game.paused): 문에 닿은 뒤의 연출 동안 시계가 더 줄지 않게
function enterWorkshop() {
  if (game.phase !== "farming" || transition.step) return;
  game.towerClear = { floor: game.floor, timeLeft: Math.floor(game.time) };
  noteTowerEnd({ cleared: true, floor: game.floor, timeLeft: game.towerClear.timeLeft });   // 확인용 판 기록
  printRunLog();        // 확인용: 층별 방 클리어 시간과 맞아서 잃은 시간을 콘솔에 찍습니다(runlog.js)
  finishChest();        // 다 때린 상자가 열리기를 기다리는 중이었다면 지금 엽니다
  collectAllDrops();    // 아직 날아오던 구슬이 있으면 전부 줍니다(보통은 문이 열리기 전에 다 들어옵니다. 개발자 모드의 탑 건너뛰기 때 남습니다)
  game.paused = true;
  // (효과음 자리) 탑을 끝내고 정비소로 들어갈 때
  startTransition("out", function () {
    enterLobby("after");
    showTitle(CONFIG.lobby.transition.titles.workshop, game.time);
  }, false);
}
onTowerExit(enterWorkshop);   // 탑의 마지막 층에서 정비소로 가는 문에 닿으면 floor.js가 부릅니다

// 개발자 모드(devmode.js)의 "탑 건너뛰기": 바로 정비소로 갑니다. 건너뛰었으면 true.
//   탑 안이면 지금 탑을 끝낸 것과 똑같이 넘어갑니다(가진 퍼크와 시계에 남은 시간을 그대로 들고 갑니다. 아직 받지 않은 레벨업 3택은 사라집니다)
//   시작 로비면 탑에 들어가지 않고 화면만 어두워졌다가 정비소가 됩니다(시계는 가득 찬 그대로. 남은 시간은 개발자 모드에서 바꿀 수 있습니다)
export function skipTower() {
  if (transition.step) return false;   // 이미 장소를 옮기는 중
  if (game.phase === "farming") {
    enterWorkshop();
    return true;
  }
  if (game.phase === "lobby" && game.lobbyStage === "start") {
    game.paused = true;
    game.towerClear = { floor: game.floor, timeLeft: Math.floor(game.time) };
    startTransition("out", function () {
      enterLobby("after");
      showTitle(CONFIG.lobby.transition.titles.workshop, game.time);
    }, false);
    return true;
  }
  return false;
}

// 개발자 모드의 "층 이동": 탑 안에서 floor층의 일반 전투 방으로 바로 갑니다(20층 근처를 빨리 확인하려고). 옮겼으면 true.
// 시작 로비에서는 쓸 수 없습니다(대문으로 탑에 들어간 뒤에 씁니다). 가진 퍼크, 경험치와 레벨, 시계는 그대로입니다
export function jumpToFloor(floor) {
  if (transition.step || game.phase !== "farming") return false;
  closePicker();
  closeAltar();
  game.picking = false;
  game.settling = false;
  game.paused = false;
  game.floor = Math.max(1, Math.min(CONFIG.run.maxFloor, Math.floor(floor) || 1));
  startFloor("normal");
  return true;
}

// 보스전 시작: 보스 방을 만듭니다. 시계는 건드리지 않습니다: 탑을 끝냈을 때 남은 시간에서 이어서 흐릅니다(보스전만의 제한 시간은 없습니다)
// (내보내는 이유: 기준 화면을 찍는 도구가 정비소를 거치지 않고 바로 보스전을 열 때 씁니다. 게임에서는 leaveLobby만 부릅니다)
export function startBoss() {
  closeLobby();
  clearFight();
  game.phase = "boss";
  game.perkState = initialPerkState();   // 공격 횟수, 누적, 시간제 효과, 보호막을 쓴 횟수를 처음 상태로
  game.bossHpRatio = 1;
  game.bossStartTime = Math.floor(game.time);   // 보스전을 시작할 때의 시간 = 정비소에서 쓰고 남은 시간(결과 화면과 기록)
  game.bossErosionLoss = 0;   // 보스전에서 침식 칸에 잃은 시간(erosion.js가 더함)
  game.freeze = 0;            // 탑에서 남은 "시간 동결"의 정지 시간은 보스전으로 들고 가지 않습니다
  game.rollCharges = getRollCharges();   // 회피 세트 1단계가 있으면 2번을 채운 채로 시작

  buildRoom({ boss: true });
  player.position.set(0, 0, room.halfH - 3);
  spawnDragon();   // 용(boss.js. 2026-11-27. C-2단계)
}

// ── 판이 끝나는 길 1: 시계가 0(판 실패) ──
// 탑에서든 보스 방에서든 같습니다("침식됨". 디렉터, 2026-11-24: 그전에는 보스전의 시간 초과가 연출 없이 바로 결과 화면이었습니다).
// 연출: 게임이 느려짐 → 화면이 어두워짐 → (어두워진 순간 결과 화면을 띄움) → 밝아짐.
// (경험치와 레벨은 판 안에서만 가므로 어디서 끝나든 남는 것은 기록뿐입니다)
function failRun() {
  if (game.phase !== "farming" && game.phase !== "boss") return;
  game.failedIn = game.phase === "boss" ? "boss" : "tower";
  if (game.failedIn === "tower") {
    noteTowerEnd({ cleared: false, floor: game.floor, timeLeft: 0 });
    printRunLog();
  }
  closePicker();
  closeAltar();
  playSound("death");
  game.phase = "ending";
  game.timeScale = 1;
  startTransition("slow", function () { showOutcome(false); }, false);
}

// ── 판이 끝나는 길 2: 보스 처치(승리) ──
function winRun() {
  if (game.phase !== "boss") return;
  playSound("victory");
  showOutcome(true);
}

// 판의 결과를 정리해서 기록에 남기고 결과 화면을 띄웁니다(위의 failRun과 winRun이 부릅니다)
function showOutcome(win) {
  game.phase = "result";
  const cleared = game.towerClear;   // 탑을 끝냈을 때의 기록(탑에서 실패했으면 null)
  const result = {
    character: game.character,
    win: win,                                   // 클리어 여부(보스 처치)
    failedIn: win ? null : game.failedIn,       // 실패했으면 시계가 0이 된 곳: "tower" / "boss"
    bossTried: win || game.failedIn === "boss", // 보스 방에 들어갔는지
    floor: game.floor,                          // 도달한 층(탑을 끝냈으면 20)
    timeLeft: Math.max(0, game.time),           // 끝났을 때 남은 시간(초). 실패했으면 0
    towerTimeLeft: cleared ? cleared.timeLeft : 0,   // 탑을 끝냈을 때 남은 시간(탑에서 실패했으면 0). 보스전을 시작한 시간은 여기서 정비소에서 쓴 만큼을 뺀 bossStartTime
    dodges: game.dodges,                        // 무적 구르기로 피한 횟수
    level: game.level,                          // 레벨(탑에서 모은 경험치로 오른 것. 능력치와는 관계없습니다)
    perkCount: Object.keys(game.perks).length,  // 가진 퍼크의 종류 수
    perkPicks: game.perkPicks,                  // 퍼크를 고른 횟수 전체(레벨업 + 엘리트 + 상인)
    levelPicks: game.levelPicks,                // 그 가운데 레벨업 3택
    elitePicks: game.elitePicks,                // 그 가운데 엘리트 3택
    shopPicks: game.shopPicks,                  // 그 가운데 정비소의 상점(뽑기와 교체)
    relics: Object.keys(game.relics),           // 가진 유물의 id들(얻은 차례)
    startRelic: game.startRelic,                // 시작 로비에서 고른 시작 유물(고르지 않았으면 null. 2026-11-29. D-3단계)
    relicFrom: Object.keys(game.relics).reduce(function (map, id) { if (game.relicFrom[id]) map[id] = game.relicFrom[id]; return map; }, {}),   // 가진 유물마다 얻은 곳: start 시작 / elite 엘리트 / altar 제단 / shop 정비소 / dev 개발자 모드
    spent: Object.assign({}, game.spent),       // 정비소에서 쓴 시간(초): draw 뽑기 / upgrade 등급 올리기 / swap 교체 / reroll 리롤 / relic 유물
    bossStartTime: game.bossStartTime,          // 보스전을 시작할 때의 시간(초). 보스 방에 가지 못했으면 null
    damage: getDamage(),
    bossDamagePct: Math.round((1 - game.bossHpRatio) * 100),   // 보스 체력을 몇 % 깎았는지(보스 방에 못 갔으면 0)
    bossPhase: game.bossPhase,                  // 도달한 페이즈(0 = 보스 방에 못 감, 1, 2. 2026-11-27. C-2단계)
    bossErosionLoss: Math.round(game.bossErosionLoss * 10) / 10,   // 보스전에서 침식 칸에 잃은 시간(초)
    burnSpent: Math.round(game.burnSpent * 10) / 10,     // 퍼크 "시간 연소"로 쓴 시간(초. 2026-11-28)
    frozenTime: Math.round(game.frozenTime * 10) / 10,   // 퍼크 "시간 동결"로 시계가 멈춰 있던 시간(초)
    petBlocks: game.petBlocks,                           // 퍼크 "대신 맞기"로 펫이 대신 맞은 횟수(2026-11-28. D-2단계)
  };
  saveRun(result);       // 기록은 그전처럼 전부 저장합니다(결과 화면에는 적지 않습니다. 2026-12-10)
  showResult(result);
}

// 시계가 0이 됐을 때: 탑에서든 보스 방에서든 판 실패(침식됨)
onTimeUp(failRun);

// 매 프레임 호출(게임이 흘러가는 동안): 보스전에서 보스의 남은 체력을 확인하고, 다 깎였으면 승리로 끝냅니다
export function updateRun() {
  if (game.phase !== "boss") return;
  const boss = enemies[0];
  game.bossHpRatio = boss ? Math.max(0, boss.hp / boss.maxHp) : 0;
  if (!boss) winRun();
}

// 매 프레임 호출(rawDt: 실제로 흐른 시간): 장소를 옮기는 연출을 진행합니다.
//   1) (판 실패 때만) slowTime초 동안 게임 속도(game.timeScale)가 1에서 0으로 느려집니다(메인 루프가 이 값을 곱해 세계를 움직입니다)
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
      game.inTransition = false;   // 화면이 다 밝아졌습니다(정비소의 대문이 이때부터 봉인이 풀릴 때를 셉니다. lobby.js)
    }
  }
}
