import { CONFIG } from "./config.js";
import { pickWeighted } from "./utils.js";
import { game } from "./state.js";
import { showToast } from "./toast.js";
import { addLoot, lootValueAt, giveWeapon } from "./progress.js";

// ─────────────────────────────────────────────
// 방 종류와 보상: 문에 걸 방 종류를 뽑고, 방에서 얻는 보상(상자 내용, 시간 회복)을 줍니다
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

// "시간 회복" 방을 깼을 때: 침식 타이머를 늘립니다
export function grantTime() {
  game.time += CONFIG.rooms.timeGain;
  showToast("시간 +" + CONFIG.rooms.timeGain + "초");
}

// 상자를 열었을 때: kind 종류("normal", "elite", "gold")의 상자 내용을 줍니다.
// 환금 아이템 몇 개와, 확률에 따라 장비 하나가 나옵니다
export function grantChest(kind) {
  const chest = CONFIG.chest[kind];
  const floor = game.floor;
  const messages = [];

  let lootTotal = 0;
  for (let i = 0; i < chest.loot; i++) {
    const value = Math.round(lootValueAt(floor) * chest.lootMult);
    addLoot(value);
    lootTotal += value;
  }
  if (chest.loot > 0) messages.push("환금 아이템 " + chest.loot + "개 (값 " + lootTotal + ")");

  if (Math.random() < chest.gearChance) {
    messages.push(giveWeapon(floor, chest.gradeBoost));
  }

  showToast(messages.join(" · "));
}
