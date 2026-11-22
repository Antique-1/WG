import { CONFIG } from "./config.js";
import { game, room, enemies, resetGame, initialPerkState } from "./state.js";
import { onTimeUp } from "./timer.js";
import { resetRunLog, printRunLog } from "./runlog.js";
import { getStat } from "./perk.js";
import { getDamage, getRollCharges, getWeaponStage, getLevel } from "./progress.js";
import { showResult, hideResult } from "./hud.js";
import { buildRoom } from "./room.js";
import { player, applyCharacterLook } from "./player.js";
import { spawnBoss, clearEnemies } from "./enemy.js";
import { collectAllDrops } from "./drop.js";
import { clearCenterObject, finishChest } from "./chest.js";
import { closeAltar } from "./altar.js";
import { startFloor } from "./floor.js";
import { resetShop } from "./shop.js";
import { loadRecords, saveRun } from "./record.js";
import { openLobby, closeLobby } from "./lobby.js";

// ─────────────────────────────────────────────
// 한 판의 흐름(디렉터, 2026-11-22): 로비 → 탑 파밍 → 로비 → 보스 → 결과
// 단계는 game.phase에 적혀 있고, 단계를 바꾸는 일은 전부 이 파일에서 합니다.
// 파밍은 판마다 한 번(침식 타이머 180초, 층 사이에 이어짐), 보스도 한 번입니다. 되풀이하는 구조가 아닙니다
//
//   newRun()            새 판: 로비(phase = "lobby", lobbyStage = "start"). 게임을 켰을 때와 결과 화면에서 R을 눌렀을 때
//   로비의 출구         → startFarming()  탑 1층부터 파밍(phase = "farming")
//   타이머 0            → beginEnding()   짧은 연출(phase = "ending": 게임 속도 1 → 0 → 화면이 어두워짐)
//                       → enterLobby("after")  로비(phase = "lobby", lobbyStage = "after"). 환전소 → 상인 → 출구
//   로비의 출구         → startBoss()     보스전(phase = "boss")
//   보스 처치 또는 타이머 0 → finishRun()  결과(phase = "result")
//   R 키                → newRun()
//
// 로비가 판의 어느 쪽인지는 game.lobbyStage("start" 판 시작 전 / "after" 파밍 후)에 있습니다.
// 로비의 공간과 시설은 lobby.js가 맡고, 출구로 나갈 때 이 파일의 leaveLobby를 부릅니다
// ─────────────────────────────────────────────

const fadeEl = document.getElementById("fade");

// 화면을 덮는 검은 막의 진하기(0 투명 ~ 1 완전히 검정). 로비로 넘어갈 때 씁니다
let fade = 0;
function setFade(value) {
  fade = Math.max(0, Math.min(1, value));
  fadeEl.style.opacity = String(fade);
}

// 파밍이 끝나 로비로 넘어가는 연출의 진행 상태. step: "slow"(느려짐) → "out"(어두워짐) → "in"(로비에서 밝아짐) → null(끝)
const ending = { step: null, time: 0 };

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
  game.doorHint = "";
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

// 로비의 출구로 나갑니다: 판 시작 전이면 탑 1층으로, 파밍 후면 보스 방으로
function leaveLobby() {
  if (game.lobbyStage === "start") startFarming();
  else startBoss();
}

// 새 판을 시작합니다. 모든 것을 처음 상태로 되돌리고 로비에서 시작합니다.
// 캐릭터는 마지막으로 고른 것(없거나 잠겨 있으면 쓸 수 있는 첫 캐릭터)이고, 로비의 캐릭터 교체에서 바꿀 수 있습니다
export function newRun() {
  resetGame();
  resetRunLog();
  resetShop();
  ending.step = null;
  setFade(0);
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
  ending.step = null;
  setFade(0);
  game.character = characterId;
  applyCharacterLook();
  hideResult();
  clearFight();
  startFarming();
}

// 파밍 종료(타이머 0): 번 것을 확정하고 로비로 넘어가는 연출을 시작합니다.
// 재화는 여기서 돈으로 바꾸지 않습니다. 로비의 환전소에서 바꿉니다
function beginEnding() {
  printRunLog();       // 확인용: 층별 방 클리어 시간과 맞아서 잃은 시간을 콘솔에 찍습니다(runlog.js)
  game.phase = "ending";
  game.timeScale = 1;
  finishChest();       // 다 때린 상자가 열리기를 기다리는 중에 시간이 끝났다면, 그 보상도 번 것이므로 지금 엽니다
  collectAllDrops();   // 아직 날아오던 재화도 번 것이므로 전부 줍습니다
  ending.step = "slow";
  ending.time = 0;
}

// 보스전 시작: 보스 방을 만들고 타이머를 보스전 제한 시간으로 맞춥니다
function startBoss() {
  closeLobby();
  clearFight();
  game.phase = "boss";
  game.time = CONFIG.boss.time + getStat("bossTime");   // 선택지 "여유"만큼 길어짐
  game.perkState = initialPerkState();                  // 공격 횟수, 누적, 시간제 효과를 처음 상태로
  game.timeMax = game.time;
  game.bossHpRatio = 1;
  game.rollCharges = getRollCharges();   // 회피 세트 1단계가 있으면 2번을 채운 채로 시작

  buildRoom({ boss: true });
  player.position.set(0, 0, room.halfH - 3);
  spawnBoss();
}

// 한 판의 끝: 결과를 정리해서 기록에 남기고 결과 화면을 띄웁니다
function finishRun(win) {
  game.phase = "result";
  const result = {
    character: game.character,
    win: win,
    floor: game.floor,
    dodges: game.dodges,                       // 무적 구르기로 피한 횟수
    perkCount: Object.keys(game.perks).length, // 로비의 상인에게서 고른 선택지 종류 수
    level: getLevel(),
    weaponStage: getWeaponStage(),
    damage: getDamage(),
    timeLeft: game.time,
    bossDamagePct: Math.round((1 - game.bossHpRatio) * 100),   // 보스 체력을 몇 % 깎았는지
  };
  showResult(result, saveRun(result));
}

// 타이머가 0이 됐을 때: 파밍 중이면 로비로 넘어가는 연출을, 보스전이면 실패로 끝냅니다
onTimeUp(function () {
  if (game.phase === "farming") beginEnding();
  else if (game.phase === "boss") finishRun(false);
});

// 매 프레임 호출(게임이 흘러가는 동안): 보스전에서 보스의 남은 체력을 확인하고, 다 깎였으면 승리로 끝냅니다
export function updateRun() {
  if (game.phase !== "boss") return;
  const boss = enemies[0];
  game.bossHpRatio = boss ? Math.max(0, boss.hp / boss.maxHp) : 0;
  if (!boss) finishRun(true);
}

// 매 프레임 호출(rawDt: 실제로 흐른 시간): 파밍이 끝나 로비로 넘어가는 연출을 진행합니다.
//   1) slowTime초 동안 게임 속도(game.timeScale)가 1에서 0으로 느려집니다(메인 루프가 이 값을 곱해 세계를 움직입니다)
//   2) fadeTime초 동안 화면이 어두워지고, 다 어두워진 순간 로비를 만들어 캐릭터를 입구에 세웁니다
//   3) fadeTime초 동안 다시 밝아집니다
export function updateTransition(rawDt) {
  if (!ending.step) return;
  const cfg = CONFIG.lobby.transition;
  ending.time += rawDt;
  if (ending.step === "slow") {
    game.timeScale = Math.max(0, 1 - ending.time / cfg.slowTime);
    if (ending.time >= cfg.slowTime) {
      ending.step = "out";
      ending.time = 0;
    }
  } else if (ending.step === "out") {
    setFade(ending.time / cfg.fadeTime);
    if (ending.time >= cfg.fadeTime) {
      collectAllDrops();   // 느려지는 동안 새로 떨어진 것이 있으면 그것도 줍습니다
      enterLobby("after");
      ending.step = "in";
      ending.time = 0;
    }
  } else if (ending.step === "in") {
    setFade(1 - ending.time / cfg.fadeTime);
    if (ending.time >= cfg.fadeTime) {
      setFade(0);
      ending.step = null;
    }
  }
}
