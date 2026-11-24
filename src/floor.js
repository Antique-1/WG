import { game, room, enemies } from "./state.js";
import { CONFIG } from "./config.js";
import { noteCombatRoomCleared, noteChestRoomEntered } from "./reward.js";
import { buildRoom, openDoors } from "./room.js";
import { player } from "./player.js";
import { spawnRoomEnemies, clearEnemies, getDangerTier } from "./enemy.js";
import { startRoomLog, markRoomCleared } from "./runlog.js";
import { collectAllDrops } from "./drop.js";
import { placeCenterObject, clearCenterObject, centerObjectKind, touchedAltar, blockByChest, finishChest } from "./chest.js";
import { openAltar } from "./altar.js";
import { openPerkReward } from "./perkpick.js";
import { showToast } from "./toast.js";

// ─────────────────────────────────────────────
// 층 진행(탑): 새 층 시작, 방 클리어, 퍼크 보상, 문으로 다음 층 이동
// 탑은 1층부터 CONFIG.run.maxFloor(20)층까지이고 전부 싸웁니다(디렉터, 2026-11-24. 11단계 구조 변경)
//
// 방 종류에 따른 흐름
//   normal   일반 전투: 몹이 죽을 때마다 환금 조각을 떨어뜨림(combat.js → drop.js). 다 잡으면 퍼크 3택
//   elite    엘리트 전투: 위와 같고, 엘리트를 잡으면 층을 건너뜁니다(run.eliteSkip). 다 잡으면 퍼크 3택
//   gold     황금 상자: 몹이 없고 처음부터 가운데에 황금 상자. 공격해서 엽니다(combat.js → chest.js). 퍼크 3택은 없습니다
//   altar    침식 제단: 몹이 없고 처음부터 가운데에 제단. 닿으면 침식 시간을 바칠지 고르는 창이 열림. 퍼크 3택은 없습니다
//
// 방을 끝내면
//   전투 방: 시계 정지 + 조작 잠금(game.paused) → 퍼크 카드 3장(perkpick.js. 무료, 반드시 하나) → 고르면 문이 열립니다
//   그 밖의 방: 바로 문이 열립니다
//   문은 보통 둘이고, 마지막 층(maxFloor)의 방에는 정비소로 가는 문 하나뿐입니다(room.js가 방을 만들 때 정합니다. 문의 종류 "exit")
//
// 탑을 나가는 길은 정비소로 가는 문 하나입니다(그전의 귀환 계단은 2026-11-24에 없앴습니다).
// 그 문에 닿으면 onTowerExit으로 등록된 함수를 부릅니다. 단계를 바꾸는 일은 run.js가 합니다
// (이 파일이 run.js를 불러오지 않는 이유: run.js가 이 파일을 가져다 쓰고 있어서 서로 물리게 됩니다. timer.js의 onTimeUp과 같은 방법)
// ─────────────────────────────────────────────

let exitHandler = null;   // 정비소로 가는 문에 닿았을 때 부를 함수(run.js가 등록합니다)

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
  game.roomKind = kind;
  game.cleared = false;
  game.eliteDown = false;
  game.picking = false;
  if (kind === "gold") noteChestRoomEntered();   // 상자 방 출현 확률표의 수를 0으로(콘솔에 간격 기록)
  // 바이옴과 위험도 단계: 층 번호로 정합니다. 마지막 바이옴을 지나면 마지막 바이옴이 이어집니다.
  // 방을 만들기 전에 정해야 방의 색이 맞게 나옵니다. 방 안에서는 바뀌지 않습니다(엘리트를 잡아 층이 올라도 다음 방부터)
  const index = biomeIndexAt(game.floor);
  const order = CONFIG.env.biomeOrder;
  CONFIG.env.biome = order[Math.min(index, order.length - 1)];
  game.dangerTier = index;
  finishChest();       // 다 때린 상자가 열리기를 기다리는 중이었다면 지금 엽니다(아래에서 그 조각까지 줍습니다)
  collectAllDrops();   // 앞 방에서 아직 날아오던 조각은 방을 떠나는 순간 전부 줍습니다
  clearEnemies();
  clearCenterObject();
  buildRoom({ kind: kind, exit: isLastFloor() });   // 마지막 층이면 문 둘 대신 정비소로 가는 문 하나
  player.position.set(0, 0, room.halfH - 2);
  spawnRoomEnemies(kind);
  startRoomLog(game.floor, kind, getDangerTier());   // 확인용 판 기록(runlog.js)

  // 몹이 없는 방은 처음부터 가운데에 물체가 놓여 있습니다
  if (kind === "gold" || kind === "altar") placeCenterObject(kind);
}

// 방의 할 일이 다 끝났습니다: 문을 엽니다(문 안의 방 종류 아이콘도 이때 나타납니다)
function finishRoom() {
  game.picking = false;
  game.paused = false;
  openDoors();
  // (효과음 자리) 문이 열렸을 때
}

// 매 프레임 호출
export function updateFloor() {
  // 0) 엘리트 전투 방에서 엘리트를 잡은 순간: 층을 CONFIG.run.eliteSkip만큼 건너뜁니다(한 방에 한 번).
  //    마지막 층은 항상 싸웁니다: 건너뛰어도 maxFloor - 1층을 넘지 않습니다(문을 지나며 1층이 더 올라 마지막 층에 닿습니다).
  //    엘리트가 떨어뜨린 조각은 죽는 순간(combat.js) 이미 오르기 전 층의 값으로 정해졌습니다
  if (game.roomKind === "elite" && !game.eliteDown && !enemies.some(function (e) { return e.kind === "elite"; })) {
    game.eliteDown = true;
    const before = game.floor;
    game.floor = Math.max(before, Math.min(before + CONFIG.run.eliteSkip, CONFIG.run.maxFloor - 1));
    const skipped = game.floor - before;
    // 리롤권은 엘리트가 죽는 순간 금색 표로 떨어져 플레이어에게 날아옵니다(combat.js → drop.js)
    showToast("엘리트 처치!" + (skipped > 0 ? " " + skipped + "층 건너뜀" : "") + (CONFIG.rooms.eliteRerollTickets > 0 ? " · 리롤권 획득" : ""));
  }

  // 1) 방의 할 일을 끝낸 순간
  //    전투 방: 몹을 다 잡았을 때. 시계가 멈추고 퍼크 3택이 뜹니다. 하나를 고르면 문이 열립니다(finishRoom)
  //    황금 상자 방: 상자를 열었을 때 / 침식 제단 방: 제단을 쓰고 창을 닫았을 때(바치지 않고 나가도 열립니다). 바로 문이 열립니다
  //    상자는 열리면, 제단은 닿으면 가운데 물체가 사라지므로 "가운데 물체가 없다"로 판정합니다. 제단의 창이 떠 있는 동안에는 게임이 멈춰 있어 이 줄에 오지 않습니다
  const centerRoom = game.roomKind === "gold" || game.roomKind === "altar";
  const centerDone = !centerRoom || centerObjectKind() === null;
  if (!game.cleared && enemies.length === 0 && centerDone) {
    game.cleared = true;
    markRoomCleared();
    noteCombatRoomCleared();   // 일반 전투 방이면 상자 방 출현 확률표의 수 +1(콘솔에 굴림 결과)
    const combatRoom = game.roomKind === "normal" || game.roomKind === "elite";
    // 퍼크 3택: 창이 떠 있는 동안 game.paused라 시계, 몹, 캐릭터, 날아오던 재화가 전부 멈춥니다(고른 뒤에 이어서 빨려 옵니다).
    // 내놓을 퍼크가 하나도 없으면(가질 수 있는 것이 바닥남) 창을 열지 않고 바로 문을 엽니다
    if (combatRoom && openPerkReward(finishRoom)) {
      game.picking = true;
      game.paused = true;
      // (효과음 자리) 방을 깨고 퍼크 3택이 떴을 때
      return;
    }
    finishRoom();
  }

  // 2) 가운데 물체: 침식 제단은 닿으면 창이 열리고, 황금 상자는 몸으로 뚫고 지나갈 수 없습니다
  //    (황금 상자를 여는 것은 공격입니다. combat.js의 attack이 처리합니다)
  if (touchedAltar()) openAltar();
  blockByChest(player.position, CONFIG.player.radius);

  // (문 뒤의 방 종류를 화면 가운데의 글로 알리던 안내는 2026-11-22에 없앴습니다. 문의 팻말이 아이콘과 색으로 알립니다. room.js)

  // 3) 열린 문에 닿으면 다음 층으로. 마지막 층의 문(종류 "exit")이면 탑을 나가 정비소로 갑니다(run.js)
  if (!game.cleared || game.picking) return;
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
