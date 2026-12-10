import { game, room, enemies } from "./state.js";
import { CONFIG } from "./config.js";
import { noteCombatRoomCleared, noteChestRoomEntered } from "./reward.js";
import { buildRoom, openDoors } from "./room.js";
import { player } from "./player.js";
import { spawnRoomEnemies, clearEnemies, getDangerTier } from "./enemy.js";
import { startRoomLog, markRoomCleared, noteRoomPick } from "./runlog.js";
import { collectAllDrops, dropsLeft } from "./drop.js";
import { placeCenterObject, clearCenterObject, centerObjectKind, touchedAltar, blockByChest, finishChest } from "./chest.js";
import { openAltar } from "./altar.js";
import { openPerkReward } from "./perkpick.js";
import { playSound } from "./sound.js";

// ─────────────────────────────────────────────
// 층 진행(탑): 새 층 시작, 방의 할 일, 구슬 받기, 퍼크 3택(엘리트 보상, 레벨업), 문으로 다음 층 이동
// 탑은 1층부터 CONFIG.run.maxFloor(20)층까지이고 방은 언제나 20개입니다(엘리트를 잡으면 층을 건너뛰던 것은 2026-11-27에 없앴습니다)
//
// 방 종류와 그 방의 할 일(디렉터, 2026-11-27. B-1단계: 재화를 없애고 경험치와 레벨업으로)
//   normal   일반 전투: 몹을 전부 잡습니다. 몹이 죽을 때마다 경험치 구슬을 떨어뜨립니다(combat.js → drop.js)
//   elite    엘리트 전투: 위와 같고 엘리트 한 마리가 더 있습니다(경험치가 많습니다). 끝내면 엘리트 3택 한 번
//   gold     황금 상자: 몹이 없고 가운데에 황금 상자. 공격해서 열면(combat.js → chest.js) 등급에 따른 경험치 구슬을 쏟습니다
//   altar    침식 제단: 몹이 없고 가운데에 제단. 닿으면 창이 열리고(시간을 바치면 경험치나 버프), 창을 닫으면 할 일이 끝납니다
//
// 방의 할 일을 끝낸 뒤의 차례
//   1) 구슬 받기(game.settling): 떠 있는 구슬이 플레이어에게 다 들어올 때까지 기다립니다. **이 동안 시계가 멈춥니다**(메인 루프). 조작은 됩니다.
//      구슬이 들어오는 연출 때문에 시간을 잃지 않게 하려는 것입니다(1초 안쪽입니다). 디렉터 승인(2026-11-27):
//      경험치는 구슬이 닿는 대로 들어오고 레벨업의 점등도 그때 나오지만, 퍼크 카드만 방이 끝난 뒤에 나옵니다
//   2) 퍼크 3택(game.picking): 시계 정지 + 조작 잠금(game.paused). 엘리트 방이면 엘리트 3택을 먼저 한 번,
//      이어서 이 방에서 오른 레벨 수만큼(game.level - game.levelPaid) 레벨업 3택을 차례로 띄웁니다(perkpick.js. 무료, 반드시 하나, 리롤 없음)
//      전투 중에는 레벨이 올라도 멈추지 않습니다. 오른 레벨이 없고 엘리트 방도 아니면 3택 없이 바로 3)으로 갑니다
//   3) 문이 열립니다. 문은 보통 둘이고, 마지막 층(maxFloor)의 방에는 정비소로 가는 문 하나뿐입니다(room.js. 문의 종류 "exit")
//
// 탑을 나가는 길은 정비소로 가는 문 하나입니다. 그 문에 닿으면 onTowerExit으로 등록된 함수를 부릅니다. 단계를 바꾸는 일은 run.js가 합니다
// (이 파일이 run.js를 불러오지 않는 이유: run.js가 이 파일을 가져다 쓰고 있어서 서로 물리게 됩니다. timer.js의 onTimeUp과 같은 방법)
// ─────────────────────────────────────────────

let exitHandler = null;   // 정비소로 가는 문에 닿았을 때 부를 함수(run.js가 등록합니다)
let pickWait = 0;         // 구슬을 다 받은 뒤 3택이 뜨기까지 남은 틈(초. CONFIG.xp.pickDelay). 레벨 숫자의 점등을 볼 시간입니다
let rewards = [];         // 이 방에서 띄울 3택들 [{ kind: "elite" } 또는 { kind: "level", level }]. 차례로 하나씩 띄웁니다

export function onTowerExit(handler) {
  exitHandler = handler;
}

// floor층의 바이옴 번호(0부터): CONFIG.env.floorsPerBiome층마다 하나씩 오릅니다
export function biomeIndexAt(floor) {
  return Math.floor((floor - 1) / CONFIG.env.floorsPerBiome);
}

// 지금 방이 탑의 마지막 층인지(이 방을 끝내면 정비소로 가는 문이 열립니다)
export function isLastFloor() {
  return game.floor >= CONFIG.run.maxFloor;
}

// 새 층을 시작합니다. kind는 이 방의 종류(들어온 문에 걸려 있던 것)이고, 1층은 "normal"입니다
export function startFloor(kind) {
  playSound("floor_enter");
  game.roomKind = kind;
  game.cleared = false;
  game.eliteDown = false;
  game.settling = false;
  game.picking = false;
  rewards = [];
  if (kind === "gold") noteChestRoomEntered();   // 상자 방 출현 확률표의 수를 0으로(콘솔에 간격 기록)
  // 바이옴과 위험도 단계: 층 번호로 정합니다. 마지막 바이옴을 지나면 마지막 바이옴이 이어집니다.
  // 방을 만들기 전에 정해야 방의 색이 맞게 나옵니다. 방 안에서는 바뀌지 않습니다
  const index = biomeIndexAt(game.floor);
  const order = CONFIG.env.biomeOrder;
  CONFIG.env.biome = order[Math.min(index, order.length - 1)];
  // 구간 번호와 그 구간의 위험도 단계(2026-12-04: 둘을 나눴습니다. 구간은 둘인데 단계는 0과 2를 씁니다. enemy.danger.zoneTiers)
  const zoneTiers = CONFIG.enemy.danger.zoneTiers;
  game.zone = index;
  game.dangerTier = zoneTiers[Math.min(index, zoneTiers.length - 1)];
  finishChest();       // 다 때린 상자가 열리기를 기다리는 중이었다면 지금 엽니다(아래에서 그 구슬까지 줍습니다)
  collectAllDrops();   // 앞 방에서 아직 날아오던 구슬은 방을 떠나는 순간 전부 줍니다(보통은 문이 열리기 전에 다 들어옵니다. 개발자 모드의 층 이동 때 남습니다).
                       // 그때 오른 레벨의 3택은 사라지지 않고 이 방을 끝낼 때 같이 뜹니다(game.levelPaid가 그대로라서)
  clearEnemies();
  clearCenterObject();
  buildRoom({ kind: kind, exit: isLastFloor() });   // 마지막 층이면 문 둘 대신 정비소로 가는 문 하나
  player.position.set(0, 0, room.halfH - 2);
  spawnRoomEnemies(kind);
  startRoomLog(game.floor, kind, getDangerTier());   // 확인용 판 기록(runlog.js)

  // 몹이 없는 방은 처음부터 가운데에 물체가 놓여 있습니다
  if (kind === "gold" || kind === "altar") placeCenterObject(kind);
}

// 방의 차례가 다 끝났습니다: 문을 엽니다(문 안의 방 종류 아이콘도 이때 나타납니다)
function finishRoom() {
  game.settling = false;
  game.picking = false;
  game.paused = false;
  openDoors();
  playSound("door_open");
}

// 이 방의 3택을 차례로 띄웁니다. 하나를 고를 때마다 다음 것이 이어서 뜨고, 다 고르면 문이 열립니다.
// 내놓을 퍼크가 하나도 없으면(가질 수 있는 것이 바닥남) 그 3택은 건너뜁니다
function nextReward(index) {
  if (index >= rewards.length) {
    finishRoom();
    return;
  }
  const reward = rewards[index];
  const opened = openPerkReward(
    { kind: reward.kind, level: reward.level, index: index + 1, total: rewards.length },
    function () {
      noteRoomPick(reward.kind);   // 확인용 판 기록
      if (reward.kind === "level") game.levelPaid += 1;   // 이 레벨의 3택을 받았습니다(HUD의 "+N"이 하나 줄어듭니다)
      nextReward(index + 1);
    }
  );
  if (!opened) {
    if (reward.kind === "level") game.levelPaid += 1;
    nextReward(index + 1);
    return;
  }
  // (효과음 자리) 엘리트 보상 / 레벨업 3택이 떴을 때
}

// 구슬을 다 받았습니다: 이 방에서 받을 3택의 목록을 만들고 첫 것을 띄웁니다(없으면 바로 문이 열립니다)
function startRewards() {
  rewards = [];
  // 엘리트 3택이 레벨업 3택보다 먼저입니다(디렉터, 2026-11-27). 레벨과 상관없이 한 번이고 레어 이상만 나옵니다(CONFIG.rooms.eliteRarities).
  // (엘리트가 낮은 확률로 유물을 주는 것은 B-2단계에서 여기에 넣습니다: CONFIG.rooms.eliteRelicChance는 지금 0이고 읽지 않습니다)
  if (game.roomKind === "elite") rewards.push({ kind: "elite" });
  for (let level = game.levelPaid + 1; level <= game.level; level++) rewards.push({ kind: "level", level: level });
  game.settling = false;
  if (rewards.length === 0) {
    finishRoom();
    return;
  }
  // 3택이 떠 있는 동안 game.paused라 시계, 몹, 캐릭터가 전부 멈춥니다
  game.picking = true;
  game.paused = true;
  nextReward(0);
}

// 매 프레임 호출(dt: 게임 시간)
export function updateFloor(dt) {
  // 0) 엘리트 전투 방에서 엘리트를 잡은 순간을 적어 둡니다(한 방에 한 번). 보상(경험치, 엘리트 3택)은 따로 옵니다.
  //    (알림 글 "엘리트 처치!"는 2026-12-04에 없앴습니다. 디렉터: 구슬이 쏟아지고 방을 끝내면 엘리트 보상 창이 뜨므로 글이 없어도 압니다)
  if (game.roomKind === "elite" && !game.eliteDown && !enemies.some(function (e) { return e.kind === "elite"; })) {
    game.eliteDown = true;
    // (유물이 떨어졌다는 글은 넣지 않습니다. 디렉터, 2026-11-27: 유물의 드랍은 나중에 연출 단계에서 빛으로 강조합니다)
  }

  // 1) 방의 할 일을 끝낸 순간
  //    전투 방: 몹을 다 잡았을 때 / 황금 상자 방: 상자를 열었을 때 / 침식 제단 방: 제단의 창을 닫았을 때(바치지 않고 나가도 됩니다)
  //    상자는 열리면, 제단은 닿으면 가운데 물체가 사라지므로 "가운데 물체가 없다"로 판정합니다. 제단의 창이 떠 있는 동안에는 게임이 멈춰 있어 이 줄에 오지 않습니다
  const centerRoom = game.roomKind === "gold" || game.roomKind === "altar";
  const centerDone = !centerRoom || centerObjectKind() === null;
  if (!game.cleared && enemies.length === 0 && centerDone) {
    game.cleared = true;
    game.settling = true;   // 이 순간부터 시계가 멈춥니다(메인 루프가 봅니다)
    pickWait = CONFIG.xp.pickDelay;
    markRoomCleared();
    noteCombatRoomCleared();   // 일반 전투 방이면 상자 방 출현 확률표의 수 +1(콘솔에 굴림 결과)
  }

  // 2) 구슬 받기: 떠 있는 구슬이 다 들어오기를 기다립니다. 다 들어왔고 받을 3택이 있으면 짧은 틈(pickDelay) 뒤에 3택을 띄웁니다.
  //    받을 3택이 없으면 틈 없이 바로 문이 열립니다
  if (game.settling) {
    if (dropsLeft() > 0) return;
    const hasReward = game.roomKind === "elite" || game.level > game.levelPaid;
    if (hasReward && pickWait > 0) {
      pickWait -= dt;
      return;
    }
    startRewards();
    if (game.picking) return;
  }

  // 3) 가운데 물체: 침식 제단은 닿으면 창이 열리고, 황금 상자는 몸으로 뚫고 지나갈 수 없습니다
  //    (황금 상자를 여는 것은 공격입니다. combat.js의 attack이 처리합니다)
  if (touchedAltar()) openAltar();
  blockByChest(player.position, CONFIG.player.radius);

  // 4) 열린 문에 닿으면 다음 층으로. 마지막 층의 문(종류 "exit")이면 탑을 나가 정비소로 갑니다(run.js)
  if (!game.cleared || game.settling || game.picking) return;
  for (const door of room.doors) {
    const d = Math.hypot(player.position.x - door.x, player.position.z - door.z);
    if (d < 1.4) {
      if (door.kind === "exit") {
        if (exitHandler) exitHandler();
        return;
      }
      game.floor = Math.min(game.floor + 1, CONFIG.run.maxFloor);
      startFloor(door.kind);
      return;
    }
  }
}
