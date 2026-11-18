import { CONFIG } from "./config.js";
import { pickWeighted, hash01 } from "./utils.js";
import { game } from "./state.js";

// ─────────────────────────────────────────────
// 방 종류: 문에 걸 방 종류를 뽑습니다. 방 종류와 가중치는 CONFIG.rooms.kinds에 있습니다
// (방마다의 보상은 다른 파일에 있습니다. 몹 드롭은 drop.js, 황금 상자는 chest.js, 침식 제단은 altar.js)
// ─────────────────────────────────────────────

// 문 하나에 걸 방 종류를 가중치에 따라 무작위로 뽑습니다. 예: "normal", "elite"
// (황금 상자 방은 가중치가 0이라 여기서는 나오지 않고, 위 chestDoorIndex로만 나옵니다)
export function rollDoorKind() {
  const kinds = CONFIG.rooms.kinds;
  // { normal: {weight..}, ... } 를 [{ kind: "normal", weight.. }, ...] 배열로 바꿔서 뽑습니다
  const list = Object.keys(kinds).map(function (kind) {
    return { kind: kind, weight: kinds[kind].weight };
  });
  return pickWeighted(list).kind;
}

// 황금 상자 방의 출현(CONFIG.rooms.chestChanceTable): roomKind 방의 문 doorCount개 가운데 상자 방으로 할 문의 번호를 돌려줍니다(없으면 -1).
// 일반 전투 방: "이 방을 클리어하면 몇 번째 일반 전투 방이 되는가"(지금 수 + 1)로 확률을 정합니다.
// 엘리트 전투 방: 수를 늘리지 않으므로 지금 수로 확률을 정합니다(0이면 나오지 않음). 침식 제단과 상자 방은 굴리지 않습니다.
// 문 위 팻말은 방에 들어설 때부터 보이므로, 굴림은 클리어할 때가 아니라 문을 만들 때 미리 합니다(문은 클리어해야 열리므로 결과는 같습니다).
// 수를 늘리고 결과를 콘솔에 찍는 것은 클리어하는 순간입니다(floor.js의 noteCombatRoomCleared).
// 난수는 판의 시드와 층 번호로 정해집니다(같은 판의 같은 층은 언제나 같은 결과)
export function chestDoorIndex(roomKind, doorCount) {
  game.chestRoll = null;
  if ((roomKind !== "normal" && roomKind !== "elite") || doorCount <= 0) return -1;
  const table = CONFIG.rooms.chestChanceTable;
  const since = game.combatRoomsSinceChest + (roomKind === "normal" ? 1 : 0);
  if (since <= 0) return -1;
  const chance = table[Math.min(since, table.length) - 1];
  const roll = hash01(game.seed, game.floor, 7101);
  const success = roll < chance;
  game.chestRoll = { since: since, chance: chance, roll: roll, success: success, elite: roomKind === "elite" };
  return success ? Math.floor(hash01(game.seed, game.floor, 7102) * doorCount) : -1;
}

// 전투 방을 클리어했을 때: 일반 전투 방이면 수를 하나 늘리고, 문을 만들 때 굴려 둔 결과를 콘솔에 찍습니다(CONFIG.rooms.debugChestRoll).
// 엘리트 전투 방은 수를 늘리지 않고 결과만 찍습니다
export function noteCombatRoomCleared() {
  if (game.roomKind !== "normal" && game.roomKind !== "elite") return;
  if (game.roomKind === "normal") game.combatRoomsSinceChest += 1;
  const r = game.chestRoll;
  if (CONFIG.rooms.debugChestRoll && r) {
    console.log("[ChestRoll] since=" + r.since + " chance=" + r.chance.toFixed(2) + " roll=" + r.roll.toFixed(2) + " → " + (r.success ? "success" : "fail") + (r.elite ? " (엘리트 방: 수는 그대로)" : ""));
  }
}

// 상자 방에 들어왔을 때: 몇 번째 일반 전투 방 만에 왔는지 콘솔에 찍고(실제 평균 간격을 보는 기록) 수를 0으로 돌립니다
export function noteChestRoomEntered() {
  console.log("몹 방 " + game.combatRoomsSinceChest + "개 만에 상자 방");
  game.combatRoomsSinceChest = 0;
}

// 방 종류의 표시 정보(이름, 색). 이름은 CONFIG.rooms.kinds, 색은 CONFIG.colors.roomType에 있습니다
export function roomInfo(kind) {
  return { label: CONFIG.rooms.kinds[kind].label, color: CONFIG.colors.roomType[kind] };
}
