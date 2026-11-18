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
import { closeTimeShop } from "./timeshop.js";
import { startFloor } from "./floor.js";
import { openShop, closeShop } from "./shop.js";
import { saveRun } from "./record.js";
import { openCharacterSelect, closeCharacterSelect } from "./character.js";

// ─────────────────────────────────────────────
// 한 판의 흐름: 파밍 → 기지(쇼핑) → 보스 → 결과
// 단계는 game.phase에 적혀 있고, 단계를 바꾸는 일은 전부 이 파일에서 합니다
//
//   openSelect() 캐릭터 선택 화면 (phase = "select"). 게임을 켰을 때와 결과 화면에서 R을 눌렀을 때
//   캐릭터 선택  → startRun()   파밍 시작 (phase = "farming")
//   타이머 0     → enterShop()  (phase = "shop")
//   도전 버튼    → startBoss()  (phase = "boss")
//   보스 처치 또는 타이머 0 → finishRun()  (phase = "result")
//   R 키         → openSelect()
// ─────────────────────────────────────────────

// 캐릭터 선택 화면을 엽니다. 캐릭터를 고르면 그 캐릭터로 새 판을 시작합니다
export function openSelect() {
  game.phase = "select";
  hideResult();
  closeShop();
  closeTimeShop();
  openCharacterSelect(startRun);
}

// 새 판을 시작합니다. 모든 것을 처음 상태로 되돌리고, 고른 캐릭터로 1층부터 파밍합니다
export function startRun(characterId) {
  resetGame();
  resetRunLog();
  game.character = characterId;
  applyCharacterLook();
  hideResult();
  closeShop();
  closeTimeShop();
  closeCharacterSelect();
  startFloor("normal");
}

// 파밍 종료: 환금 아이템을 전부 돈으로 바꾸고 기지(쇼핑) 화면을 엽니다
function enterShop() {
  printRunLog();       // 확인용: 층별 방 클리어 시간과 맞아서 잃은 시간을 콘솔에 찍습니다(runlog.js)
  game.phase = "shop";
  finishChest();       // 다 때린 상자가 열리기를 기다리는 중에 시간이 끝났다면, 그 보상도 번 것이므로 지금 엽니다
  collectAllDrops();   // 아직 날아오던 조각도 번 것이므로, 돈으로 바꾸기 전에 전부 줍습니다
  game.money = game.lootValue;
  openShop(startBoss);
}

// 보스전 시작: 보스 방을 만들고 타이머를 보스전 제한 시간으로 맞춥니다
function startBoss() {
  game.phase = "boss";
  game.time = CONFIG.boss.time + getStat("bossTime");   // 기지 선택지 "여유"만큼 길어짐
  game.perkState = initialPerkState();                  // 공격 횟수, 누적, 시간제 효과를 처음 상태로
  game.timeMax = game.time;
  game.bossHpRatio = 1;
  // 파밍이 끝나는 순간에 남아 있던 무적·구르기·연출 값을 정리합니다
  game.invuln = 0;
  game.attackCd = 0;
  game.roll = 0;
  game.rollInvuln = 0;
  game.rollCd = 0;
  game.rollCharges = getRollCharges();   // 회피 계열 보너스가 있으면 2번을 채운 채로 시작
  game.hitStop = 0;

  clearEnemies();
  clearCenterObject();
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
    perkCount: Object.keys(game.perks).length, // 기지에서 고른 선택지 종류 수
    level: getLevel(),
    weaponStage: getWeaponStage(),
    damage: getDamage(),
    timeLeft: game.time,
    bossDamagePct: Math.round((1 - game.bossHpRatio) * 100),   // 보스 체력을 몇 % 깎았는지
  };
  showResult(result, saveRun(result));
}

// 타이머가 0이 됐을 때: 파밍 중이면 쇼핑으로, 보스전이면 실패로 끝납니다
onTimeUp(function () {
  if (game.phase === "farming") enterShop();
  else if (game.phase === "boss") finishRun(false);
});

// 매 프레임 호출: 보스전에서 보스의 남은 체력을 확인하고, 다 깎였으면 승리로 끝냅니다
export function updateRun() {
  if (game.phase !== "boss") return;
  const boss = enemies[0];
  game.bossHpRatio = boss ? Math.max(0, boss.hp / boss.maxHp) : 0;
  if (!boss) finishRun(true);
}
