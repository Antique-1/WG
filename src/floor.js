import { game, room, enemies } from "./state.js";
import { roomInfo, grantTime, grantChest } from "./reward.js";
import { buildRoom, openDoors } from "./room.js";
import { player } from "./player.js";
import { spawnRoomEnemies, clearEnemies } from "./enemy.js";
import { placeCenterObject, clearCenterObject, hasCenterObject, takeTouchedObject } from "./chest.js";
import { openTimeShop } from "./timeshop.js";

// ─────────────────────────────────────────────
// 층 진행(탑 파밍): 새 층 시작, 방 클리어와 보상, 문으로 다음 층 이동
//
// 방 종류에 따른 흐름
//   normal   일반 전투: 몹을 다 잡으면 가운데에 파밍 상자
//   elite    엘리트 전투: 몹과 엘리트를 다 잡으면 가운데에 더 좋은 파밍 상자
//   time     시간 회복: 몹을 다 잡으면 상자 대신 침식 시간 회복
//   gold     황금 상자: 몹이 없고 처음부터 가운데에 황금 상자
//   timeshop 침식 상점: 몹이 없고 처음부터 가운데에 상점
// 어느 방이든 몹이 없어지면 문 2개가 열립니다
// ─────────────────────────────────────────────

// 새 층을 시작합니다. kind는 이 방의 종류(들어온 문에 걸려 있던 것)이고, 1층은 "normal"입니다
export function startFloor(kind) {
  game.roomKind = kind;
  game.cleared = false;
  game.doorHint = "";
  clearEnemies();
  clearCenterObject();
  buildRoom();
  player.position.set(0, 0, room.halfH - 2);
  spawnRoomEnemies(kind);

  // 몹이 없는 방은 처음부터 가운데에 물체가 놓여 있습니다
  if (kind === "gold" || kind === "timeshop") placeCenterObject(kind);
}

// 매 프레임 호출
export function updateFloor() {
  // 1) 몹을 다 잡은 순간: 보상을 내놓고 문을 엽니다
  if (!game.cleared && enemies.length === 0) {
    game.cleared = true;
    const kind = game.roomKind;
    if (kind === "time") grantTime();
    else if (kind === "normal" || kind === "elite") placeCenterObject(kind);   // 파밍 상자 생성

    openDoors();
    // 방이 화면보다 커서 문과 상자가 안 보일 수 있으므로, 위치와 문 뒤의 방 종류를 글로도 알려 줍니다
    const centerText = !hasCenterObject() ? "" : (kind === "timeshop" ? "가운데에 침식 상점 · " : "가운데에 상자 · ");
    game.doorHint =
      centerText + "문(방 위쪽) 왼쪽: " + roomInfo(room.doors[0].kind).label +
      " / 오른쪽: " + roomInfo(room.doors[1].kind).label;
  }

  // 2) 가운데 물체에 닿았는지: 상자면 내용을 받고, 침식 상점이면 창을 엽니다
  const touched = takeTouchedObject();
  if (touched === "timeshop") openTimeShop();
  else if (touched !== null) grantChest(touched);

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
