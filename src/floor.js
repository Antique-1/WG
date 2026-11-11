import { CONFIG } from "./config.js";
import { game, room, enemies } from "./state.js";
import { buildRoom, openDoors } from "./room.js";
import { player } from "./player.js";
import { spawnEnemies, clearEnemies } from "./enemy.js";
import { updateHud, setDoorMessage, hideDeadScreen } from "./hud.js";

// ─────────────────────────────────────────────
// 층 진행: 새 층 시작, 방 클리어 확인, 문으로 다음 층 이동, 재시작
// ─────────────────────────────────────────────
export function startFloor() {
  clearEnemies();
  buildRoom();
  player.position.set(0, 0, room.halfH - 2);
  game.cleared = false;
  setDoorMessage(false);
  spawnEnemies();
  updateHud();
}

export function restart() {
  game.floor = 1;
  game.hp = CONFIG.player.maxHp;
  game.dead = false;
  game.invuln = 0;
  game.attackCd = 0;
  // 죽는 순간에 남아 있던 연출·구르기 값이 다음 판으로 넘어가지 않게 초기화
  game.hitStop = 0;
  game.shake = 0;
  game.swing = 0;
  game.roll = 0;
  game.rollInvuln = 0;
  game.rollCd = 0;
  hideDeadScreen();
  startFloor();
}

// 매 프레임 호출: 적을 다 잡았으면 문을 열고, 열린 문에 닿으면 다음 층으로 갑니다
export function updateFloor() {
  if (!game.cleared && enemies.length === 0) {
    game.cleared = true;
    openDoors();
    setDoorMessage(true);
    updateHud();
  }
  if (!game.cleared) return;

  for (const door of room.doors) {
    const d = Math.hypot(player.position.x - door.x, player.position.z - door.z);
    if (d < 1.4) {
      game.floor += 1;
      startFloor();
      return;
    }
  }
}
