import { game, room, enemies } from "./state.js";
import { CONFIG } from "./config.js";
import { roomInfo, noteCombatRoomCleared, noteChestRoomEntered } from "./reward.js";
import { buildRoom, openDoors } from "./room.js";
import { player } from "./player.js";
import { spawnRoomEnemies, clearEnemies, getDangerTier } from "./enemy.js";
import { startRoomLog, markRoomCleared } from "./runlog.js";
import { collectAllDrops } from "./drop.js";
import { placeCenterObject, clearCenterObject, centerObjectKind, touchedAltar, blockByChest, finishChest } from "./chest.js";
import { openAltar } from "./altar.js";
import { showToast } from "./toast.js";

// ─────────────────────────────────────────────
// 층 진행(탑 파밍): 새 층 시작, 방 클리어, 문으로 다음 층 이동
//
// 방 종류에 따른 흐름
//   normal   일반 전투: 몹이 죽을 때마다 환금 조각을 떨어뜨림(combat.js → drop.js). 상자는 없음
//   elite    엘리트 전투: 위와 같고, 엘리트가 조각을 많이 쏟음
//   gold     황금 상자: 몹이 없고 처음부터 가운데에 황금 상자. 공격해서 엽니다(combat.js → chest.js)
//   altar    침식 제단: 몹이 없고 처음부터 가운데에 제단. 닿으면 침식 시간을 바칠지 고르는 창이 열림
// 어느 방이든 몹이 없어지면 문 2개가 열립니다
// ─────────────────────────────────────────────

// floor층의 바이옴 번호(0부터): CONFIG.env.floorsPerBiome층마다 하나씩 오릅니다
export function biomeIndexAt(floor) {
  return Math.floor((floor - 1) / CONFIG.env.floorsPerBiome);
}

// 새 층을 시작합니다. kind는 이 방의 종류(들어온 문에 걸려 있던 것)이고, 1층은 "normal"입니다
export function startFloor(kind) {
  game.roomKind = kind;
  game.cleared = false;
  game.eliteDown = false;
  if (kind === "gold") noteChestRoomEntered();   // 상자 방 출현 확률표의 수를 0으로(콘솔에 간격 기록)
  // 바이옴과 위험도 단계: 층 번호로 정합니다. 마지막 바이옴을 지나면 마지막 바이옴이 이어집니다.
  // 방을 만들기 전에 정해야 방의 색이 맞게 나옵니다. 방 안에서는 바뀌지 않습니다(엘리트를 잡아 층이 올라도 다음 방부터)
  const index = biomeIndexAt(game.floor);
  const order = CONFIG.env.biomeOrder;
  CONFIG.env.biome = order[Math.min(index, order.length - 1)];
  game.dangerTier = index;
  game.doorHint = "";
  finishChest();       // 다 때린 상자가 열리기를 기다리는 중이었다면 지금 엽니다(아래에서 그 조각까지 줍습니다)
  collectAllDrops();   // 앞 방에서 아직 날아오던 조각은 방을 떠나는 순간 전부 줍습니다
  clearEnemies();
  clearCenterObject();
  buildRoom({ kind: kind });
  player.position.set(0, 0, room.halfH - 2);
  spawnRoomEnemies(kind);
  startRoomLog(game.floor, kind, getDangerTier());   // 확인용 판 기록(runlog.js)

  // 몹이 없는 방은 처음부터 가운데에 물체가 놓여 있습니다
  if (kind === "gold" || kind === "altar") placeCenterObject(kind);
}

// 매 프레임 호출
export function updateFloor() {
  // 0) 엘리트 전투 방에서 엘리트를 잡은 순간: 층수가 CONFIG.rooms.eliteFloorBonus만큼 오릅니다(한 방에 한 번).
  //    엘리트가 떨어뜨린 조각은 죽는 순간(combat.js) 이미 오르기 전 층의 값으로 정해졌습니다
  if (game.roomKind === "elite" && !game.eliteDown && !enemies.some(function (e) { return e.kind === "elite"; })) {
    game.eliteDown = true;
    game.floor += CONFIG.rooms.eliteFloorBonus;
    // 리롤권은 엘리트가 죽는 순간 금색 표로 떨어져 플레이어에게 날아옵니다(combat.js → drop.js). 개수는 기지에서만 보여 줍니다
    showToast("엘리트 처치! 층수 +" + CONFIG.rooms.eliteFloorBonus + (CONFIG.rooms.eliteRerollTickets > 0 ? " · 리롤권 획득" : ""));
  }

  // 1) 몹을 다 잡은 순간(몹이 없는 방은 들어오자마자): 문을 엽니다.
  //    전투 방의 보상은 몹이 죽을 때 이미 조각으로 떨어졌으므로 여기서 따로 주는 것은 없습니다
  if (!game.cleared && enemies.length === 0) {
    game.cleared = true;
    markRoomCleared();
    noteCombatRoomCleared();   // 일반 전투 방이면 상자 방 출현 확률표의 수 +1(콘솔에 굴림 결과)
    openDoors();
    // (효과음 자리) 문이 열렸을 때
  }

  // 2) 가운데 물체: 침식 상점은 닿으면 창이 열리고, 황금 상자는 몸으로 뚫고 지나갈 수 없습니다
  //    (황금 상자를 여는 것은 공격입니다. combat.js의 attack이 처리합니다)
  if (touchedAltar()) openAltar();
  blockByChest(player.position, CONFIG.player.radius);

  // 방이 화면보다 커서 문과 상자가 안 보일 수 있으므로, 위치와 문 뒤의 방 종류를 글로도 알려 줍니다.
  // 상자를 열거나 상점을 쓰고 나면 그 안내는 빠져야 해서 매 프레임 다시 만듭니다
  if (game.cleared) {
    const center = centerObjectKind();
    const centerText =
      center === "altar" ? "가운데에 침식 제단 · " :
      center === "gold" ? "가운데에 황금 상자(공격해서 열기) · " : "";
    game.doorHint =
      centerText + "문(방 위쪽) 왼쪽: " + roomInfo(room.doors[0].kind).label +
      " / 오른쪽: " + roomInfo(room.doors[1].kind).label;
  }

  // 3) 열린 문에 닿으면 다음 층으로
  if (!game.cleared) return;
  for (const door of room.doors) {
    const d = Math.hypot(player.position.x - door.x, player.position.z - door.z);
    if (d < 1.4) {
      game.floor += 1;
      startFloor(door.kind);
      return;
    }
  }
}
