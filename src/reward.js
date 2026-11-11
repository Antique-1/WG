import { CONFIG } from "./config.js";
import { pickWeighted } from "./utils.js";
import { game } from "./state.js";
import { showToast } from "./toast.js";
import { addLevel, addLoot, lootValueAt, giveWeapon } from "./progress.js";

// ─────────────────────────────────────────────
// 문 보상: 문에 걸 보상 종류를 뽑고, 방을 깼을 때 그 보상을 줍니다
// 보상 종류와 가중치는 CONFIG.reward.kinds에 있습니다
// ─────────────────────────────────────────────

// 문 하나에 걸 보상 종류를 가중치에 따라 무작위로 뽑습니다. 예: "time", "gear"
export function rollDoorReward() {
  const kinds = CONFIG.reward.kinds;
  // { time: {weight..}, ... } 를 [{ kind: "time", weight.. }, ...] 배열로 바꿔서 뽑습니다
  const list = Object.keys(kinds).map(function (kind) {
    return { kind: kind, weight: kinds[kind].weight };
  });
  return pickWeighted(list).kind;
}

// 보상 종류의 표시 정보(이름, 색)
export function rewardInfo(kind) {
  return CONFIG.reward.kinds[kind];
}

// 방을 깼을 때 호출: kind 종류의 보상을 실제로 줍니다
export function grantReward(kind) {
  const cfg = CONFIG.reward;
  const floor = game.floor;
  const messages = [];

  if (kind === "time") {
    game.time += cfg.timeGain;
    messages.push("시간 +" + cfg.timeGain + "초");
  } else if (kind === "level") {
    addLevel(1);
    messages.push("레벨 업! Lv." + game.level);
  } else if (kind === "loot") {
    const value = lootValueAt(floor);
    addLoot(value);
    messages.push("환금 아이템 획득 (값 " + value + ")");
  } else if (kind === "gear") {
    messages.push(giveWeapon(floor, 0));
  } else if (kind === "elite") {
    // 엘리트 방: 한 등급 높은 장비 + 값이 큰 환금 아이템
    messages.push(giveWeapon(floor, cfg.eliteGradeBoost));
    const value = lootValueAt(floor) * cfg.eliteLootMult;
    addLoot(value);
    messages.push("환금 아이템 획득 (값 " + value + ")");
  } else if (kind === "treasure") {
    // 보물 방: 전투 없이 한 등급 높은 장비
    messages.push(giveWeapon(floor, cfg.eliteGradeBoost));
  }

  showToast(messages.join(" · "));
}
