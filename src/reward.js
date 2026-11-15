import { CONFIG } from "./config.js";
import { pickWeighted } from "./utils.js";
import { game } from "./state.js";
import { showToast } from "./toast.js";
import { addLoot, lootValueAt } from "./progress.js";

// ─────────────────────────────────────────────
// 방 종류와 보상: 문에 걸 방 종류를 뽑고, 상자를 열었을 때 내용을 줍니다
// 방 종류와 가중치는 CONFIG.rooms.kinds, 상자 내용은 CONFIG.chest에 있습니다
// ─────────────────────────────────────────────

// 문 하나에 걸 방 종류를 가중치에 따라 무작위로 뽑습니다. 예: "normal", "elite"
export function rollDoorKind() {
  const kinds = CONFIG.rooms.kinds;
  // { normal: {weight..}, ... } 를 [{ kind: "normal", weight.. }, ...] 배열로 바꿔서 뽑습니다
  const list = Object.keys(kinds).map(function (kind) {
    return { kind: kind, weight: kinds[kind].weight };
  });
  return pickWeighted(list).kind;
}

// 방 종류의 표시 정보(이름, 색)
export function roomInfo(kind) {
  return CONFIG.rooms.kinds[kind];
}

// 상자를 열었을 때: kind 종류의 상자 내용을 줍니다. 지금 상자는 황금 상자("gold") 하나뿐입니다.
// 환금 아이템만 나옵니다(탑에서는 돈만 법니다)
export function grantChest(kind) {
  const chest = CONFIG.chest[kind];

  let lootTotal = 0;
  for (let i = 0; i < chest.loot; i++) {
    const value = Math.round(lootValueAt(game.floor) * chest.lootMult);
    addLoot(value);
    lootTotal += value;
  }
  showToast("환금 아이템 " + chest.loot + "개 (값 " + lootTotal + ")");
}
