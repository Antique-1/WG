import * as THREE from "three";
import { CONFIG } from "./config.js";
import { hexToCss } from "./utils.js";
import { camera } from "./scene.js";
import { game, room, enemies } from "./state.js";
import { hudRects } from "./hudlayout.js";
import { roomInfo } from "./reward.js";

// ─────────────────────────────────────────────
// 화면 밖 표시: 화면에 보이지 않는 것이 어느 쪽에 있는지 화면 가장자리의 작은 화살표로 알려 줍니다.
// 카메라가 방의 일부만 비추기 때문에(방 폭의 75%쯤) 화면 밖의 몹과 문을 놓치지 않게 하려는 것입니다.
//   몹       화면 밖에 있는 몹마다 화살표 하나. 색은 위험색(보라)
//   열린 문  방을 다 깨서 문이 열렸는데 그 문이 화면 밖이면 화살표 하나. 색은 그 문의 방 종류 색. 몹의 화살표보다 큽니다
//   귀환 계단  문과 같이 열리는 방 아래쪽의 계단(room.js)이 화면 밖이면 화살표 하나. 색은 무채색. 크기는 문과 같습니다
// 화살표는 3D 장면이 아니라 HTML 요소입니다(index.html의 #edgeArrows 안에 만들어 넣습니다). 크기와 여백은 CONFIG.edgeArrows(화면 높이에 대한 비율)
// 금지 구역(2026-11-20): 위쪽 가운데의 시계 + 층수 자리(hudlayout.js의 hudRects.clock)에 들어오는 화살표는 그 구역의 왼쪽이나 오른쪽 바깥으로 밀어서 놓습니다
// ─────────────────────────────────────────────

const container = document.getElementById("edgeArrows");
const pool = [];                       // 만들어 둔 화살표 요소들(모자라면 더 만들고, 남으면 숨깁니다)
const point = new THREE.Vector3();

function arrowAt(index) {
  while (pool.length <= index) {
    const element = document.createElement("div");
    element.className = "edgeArrow";
    container.appendChild(element);
    pool.push(element);
  }
  return pool[index];
}

// 세계의 점 (x, y, z)가 화면 밖이면 화살표 하나를 그 방향의 화면 가장자리에 놓고 true를 돌려줍니다. 화면 안이면 아무것도 하지 않습니다.
// sizeRatio: 화살표의 크기(화면 높이에 대한 비율)
function show(index, x, y, z, color, sizeRatio) {
  const cfg = CONFIG.edgeArrows;
  point.set(x, y, z).project(camera);   // 화면 좌표: 가운데 (0, 0), 가장자리 ±1
  if (Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1) return false;

  // 화면 가운데에서 그 점으로 가는 방향을 따라, 화면 가장자리에서 margin만큼 안쪽까지 갑니다
  const w = window.innerWidth;
  const h = window.innerHeight;
  const dx = point.x * w / 2;
  const dy = -point.y * h / 2;          // 화면의 픽셀 좌표는 아래로 갈수록 커집니다
  const size = sizeRatio * h;
  const margin = cfg.margin * h;
  const limitX = w / 2 - margin;
  const limitY = h / 2 - margin;
  const scale = Math.min(limitX / Math.max(1e-6, Math.abs(dx)), limitY / Math.max(1e-6, Math.abs(dy)));
  // 화살표의 한가운데(화면의 픽셀 좌표)
  let cx = w / 2 + dx * scale;
  const cy = h / 2 + dy * scale;
  // 금지 구역(시계 + 층수)에 걸리면 가까운 쪽 옆으로 밀어냅니다. 가리키는 방향(회전)은 그대로 둡니다
  const zone = hudRects.clock;
  if (zone) {
    const half = size / 2;
    if (cx > zone.left - half && cx < zone.right + half && cy > zone.top - half && cy < zone.bottom + half) {
      cx = cx < (zone.left + zone.right) / 2 ? zone.left - half : zone.right + half;
    }
  }
  const element = arrowAt(index);
  element.style.display = "block";
  element.style.width = size + "px";
  element.style.height = size + "px";
  element.style.background = color;
  // 화살표 그림은 오른쪽을 가리키는 세모입니다. 가리킬 방향만큼 돌립니다
  element.style.transform =
    "translate(" + (cx - size / 2) + "px, " + (cy - size / 2) + "px) rotate(" + Math.atan2(dy, dx) + "rad)";
  return true;
}

// 매 프레임 호출: 화면 밖의 몹과 열린 문에 화살표를 놓습니다. 싸우는 중이 아니면 전부 숨깁니다
export function updateEdgeArrows() {
  const cfg = CONFIG.edgeArrows;
  let used = 0;
  if (game.phase === "farming" || game.phase === "boss") {
    const danger = hexToCss(CONFIG.colors.danger);
    for (const e of enemies) {
      if (used >= cfg.maxArrows) break;
      // 몹의 몸 한가운데 높이를 기준으로 봅니다
      if (show(used, e.group.position.x, e.type.size[1] / 2, e.group.position.z, danger, cfg.enemySize)) used++;
    }
    for (const door of room.doors) {
      if (used >= cfg.maxArrows) break;
      if (!door.look.open.visible) continue;   // 닫힌 문은 알리지 않습니다
      const color = hexToCss(roomInfo(door.kind).color);
      if (show(used, door.x, CONFIG.env.door.frameHeight / 2, -room.halfH, color, cfg.doorSize)) used++;
    }
    // 열린 귀환 계단도 문과 같은 규칙으로 알립니다(색은 계단의 무채색. 2026-11-23)
    const stairs = room.stairs;
    if (stairs && stairs.open && used < cfg.maxArrows) {
      if (show(used, stairs.x, 0, stairs.z, hexToCss(CONFIG.run.returnStairs.color), cfg.doorSize)) used++;
    }
  }
  for (let i = used; i < pool.length; i++) pool[i].style.display = "none";
}
