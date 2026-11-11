import { game, room, enemies } from "./state.js";
import { rewardInfo, grantReward } from "./reward.js";
import { buildRoom, openDoors } from "./room.js";
import { player } from "./player.js";
import { spawnRoomEnemies, clearEnemies } from "./enemy.js";

// ─────────────────────────────────────────────
// 층 진행(탑 파밍): 새 층 시작, 방 클리어와 보상, 문으로 다음 층 이동
//
// 흐름: 문에 보상이 걸려 있음 → 그 문으로 들어감 → 그 방의 적을 다 잡으면 보상을 받음
//       → 새 문 2개가 열림 → 반복
// ─────────────────────────────────────────────

// 새 층을 시작합니다. reward는 이 방을 깨면 받는 보상 종류(들어온 문에 걸려 있던 것)이고, 1층은 null입니다
export function startFloor(reward) {
  game.roomReward = reward;
  game.cleared = false;
  game.doorHint = "";
  clearEnemies();
  buildRoom();
  player.position.set(0, 0, room.halfH - 2);
  spawnRoomEnemies(reward);
}

// 매 프레임 호출: 적을 다 잡았으면 보상을 주고 문을 열며, 열린 문에 닿으면 다음 층으로 갑니다
export function updateFloor() {
  if (!game.cleared && enemies.length === 0) {
    game.cleared = true;
    if (game.roomReward) grantReward(game.roomReward);
    openDoors();
    // 방이 화면보다 커서 문이 안 보일 수 있으므로, 문의 위치와 보상을 글로도 알려 줍니다
    game.doorHint =
      "문이 열렸습니다 (방 위쪽) · 왼쪽: " + rewardInfo(room.doors[0].reward).label +
      " / 오른쪽: " + rewardInfo(room.doors[1].reward).label;
  }
  if (!game.cleared) return;

  for (const door of room.doors) {
    const d = Math.hypot(player.position.x - door.x, player.position.z - door.z);
    if (d < 1.4) {
      game.floor += 1;
      startFloor(door.reward);
      return;
    }
  }
}
