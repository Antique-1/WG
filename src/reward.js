import { CONFIG } from "./config.js";
import { pickWeighted } from "./utils.js";

// ─────────────────────────────────────────────
// 방 종류: 문에 걸 방 종류를 뽑습니다. 방 종류와 가중치는 CONFIG.rooms.kinds에 있습니다
// (방마다의 보상은 다른 파일에 있습니다. 몹 드롭은 drop.js, 황금 상자는 chest.js, 침식 상점은 timeshop.js)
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

// 방 종류의 표시 정보(이름, 색). 이름은 CONFIG.rooms.kinds, 색은 CONFIG.colors.roomType에 있습니다
export function roomInfo(kind) {
  return { label: CONFIG.rooms.kinds[kind].label, color: CONFIG.colors.roomType[kind] };
}
