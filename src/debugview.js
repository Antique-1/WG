import { disposeObject } from "./utils.js";
import { CONFIG } from "./config.js";
import { scene } from "./scene.js";
import { game, room } from "./state.js";
import { brightTiles } from "./roomart.js";
import { makeEnemyDummy, makeDangerMarkDummy } from "./enemy.js";
import { makeDropDummy } from "./drop.js";
import { makeChestDummy } from "./chest.js";

// ─────────────────────────────────────────────
// 디버그: 가독성 확인용 물체. 게임의 기능이 아니라 "빛을 가장 많이 받은 바닥 위에서도 몹·보상·공격 예고가 잘 보이는지"를
// 눈으로 견줘 보려고 넣어 둔 도구입니다(main.js가 G 키에 걸어 둡니다).
//
// 켜면 가장 밝게 물든 타일들 위에 아래 것들을 하나씩 세워 놓고, 다시 누르면 치웁니다
//   몹 종류별로 하나씩(보스는 뺍니다) / 경험치 구슬 몇 개 / 황금 상자 하나 / 보라색 공격 범위 표시 하나
// 전부 "겉모습만 있는 모형"입니다. 적 목록에 들어가지 않아서 움직이지도 공격하지도 맞지도 않고, 방의 클리어 조건과도 관계없습니다.
// 다른 방으로 넘어가면 저절로 치워집니다
// ─────────────────────────────────────────────

let placed = [];        // 지금 놓여 있는 모형들: { object, dispose }
let placedRoom = null;  // 모형을 놓았을 때의 방의 기둥 목록. 방을 새로 만들면 목록이 새것으로 바뀌므로, 이것으로 방이 바뀌었는지 알아냅니다

function clear() {
  for (const item of placed) {
    scene.remove(item.object);
    item.dispose();
  }
  placed = [];
  placedRoom = null;
}

function put(object, x, z, dispose) {
  object.position.x += x;
  object.position.z += z;
  scene.add(object);
  placed.push({ object: object, dispose: dispose });
}

// 모형을 놓거나(꺼져 있을 때) 치웁니다(켜져 있을 때). 놓았으면 true, 치웠으면 false를 돌려줍니다
export function toggleReadability() {
  if (placed.length > 0) {
    clear();
    return false;
  }
  const kinds = Object.keys(CONFIG.enemy.types).filter(function (kind) { return kind !== "boss"; });
  // 가장 밝은 타일부터 차례로 하나씩 씁니다: 몹들, 경험치 구슬, 황금 상자, 공격 범위 표시
  const spots = brightTiles(kinds.length + 3);
  let next = 0;
  const take = function () { return spots[Math.min(next++, spots.length - 1)]; };
  if (spots.length === 0) return false;

  for (const kind of kinds) {
    const spot = take();
    const dummy = makeEnemyDummy(kind);
    put(dummy, spot.x, spot.z, function () { disposeObject(dummy); });
  }
  // 경험치 구슬: 작은 것 둘, 중간 하나, 큰 것 하나를 타일 한 칸에 흩어 놓습니다(도형과 재질은 게임의 구슬과 같이 쓰므로 해제하지 않습니다)
  const dropSpot = take();
  [[-0.5, -0.4, "small"], [0.45, -0.35, "small"], [-0.1, 0.45, "mid"], [0.5, 0.4, "big"]].forEach(function (d) {
    put(makeDropDummy(d[2]), dropSpot.x + d[0], dropSpot.z + d[1], function () {});
  });
  const chestSpot = take();
  const chest = makeChestDummy();
  put(chest.object, chestSpot.x, chestSpot.z, chest.dispose);
  const markSpot = take();
  const mark = makeDangerMarkDummy();
  put(mark, markSpot.x, markSpot.z, function () { disposeObject(mark); });

  placedRoom = room.pillars;
  return true;
}

// 화면 오른쪽 위의 디버그 표시(오른쪽 아래는 경험치 막대(그전에는 가방)의 자리라 2026-11-20에 옮김): 지금의 확대(화면의 가로에 보이는 타일의 수). 싸우는 중에만 보입니다
const info = document.getElementById("debugInfo");
let infoText = "";

function updateInfo() {
  const playing = CONFIG.debugHud && (game.phase === "farming" || game.phase === "boss");   // 디버그 표시를 껐으면 나오지 않습니다
  const text = playing ? "화면 가로: 타일 " + CONFIG.camera.follow.viewTilesAcross + "칸  ·  [ 줄이기  ] 늘리기" : "";
  if (text === infoText) return;   // 글자가 바뀔 때만 화면을 건드립니다
  infoText = text;
  info.textContent = text;
  info.style.display = text ? "block" : "none";
}

// 매 프레임 호출: 모형을 놓은 뒤 방이 바뀌었으면 치우고, 디버그 표시를 맞춥니다
export function updateDebugView() {
  if (placed.length > 0 && placedRoom !== room.pillars) clear();
  updateInfo();
}
