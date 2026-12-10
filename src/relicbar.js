import * as THREE from "three";
import { CONFIG } from "./config.js";
import { camera } from "./scene.js";
import { game } from "./state.js";
import { hudShown } from "./hudlayout.js";
import { relicById, plainEffect } from "./perk.js";
import { flightPoint } from "./xpbar.js";
import { relicIconHtml } from "./ui/icons.js";
import { igniteKeyframes } from "./ui/ignite.js";
import { showTip, hideTip } from "./ui/tip.js";

// ─────────────────────────────────────────────
// 유물 줄 HUD(디렉터, 2026-11-27. B-2단계): 화면 오른쪽 아래, 경험치 막대(정비소에서는 남은 시간) 바로 위.
// 가진 유물을 작은 아이콘으로 한 줄에 보여 줍니다(칸 제한이 없어서 얻는 대로 왼쪽으로 늘어납니다).
//   마우스를 올리면  이름과 효과가 뜹니다(왼쪽 아래의 퍼크 목록과 같은 설명 풍선. ui/tip.js)
//   얻으면           아이콘이 얻은 자리(바닥의 유물, 제단, 상점의 칸)에서 이 줄로 휘어 날아오고(경험치 구슬의 날아가는 길을 같이 씁니다. xpbar.js의 flightPoint),
//                    도착하면 칸에서 깜빡이며 켜집니다(점등 문법. ui/ignite.js. "얻었다"의 신호)
// 탑, 정비소, 보스전에서 보입니다(유물은 탑과 보스전 모두에서 듣습니다). 퍼크 3택 창과 상점 창 위에도 보입니다.
// 아이콘은 임시 도형입니다(ui/icons.js의 relicIconHtml). 이 파일은 game.relics를 읽어 그리기만 합니다(얻는 일은 perk.js의 takeRelic)
// ─────────────────────────────────────────────

const cfg = CONFIG.hud.relicBar;
const barEl = document.getElementById("relicBar");
const flyLayer = document.getElementById("xpFly");   // 날아가는 아이콘을 놓는 층(경험치 구슬과 같은 층)

// 칸이 깜빡이며 켜지는 곡선(점등 문법. 스타일은 index.html의 .relicSlot.ignite)
igniteKeyframes("relicIgnite", function (value) { return "opacity: " + (0.15 + 0.85 * value).toFixed(3); });

const slots = {};     // 유물 id → 그 칸의 요소
const flying = [];    // 날아오는 중인 아이콘 { id, element, x0, y0, age }
const point = new THREE.Vector3();

function tipHtml(relic) {
  // 왼쪽에 그 유물의 그림, 오른쪽에 이름과 효과(디렉터, 2026-12-10)
  return '<div class="tipRelic">' + relicIconHtml(relic) + '<div class="tipBody"><b>' + relic.name + "</b> <span class=\"tipTier\">유물</span>" + plainEffect(relic.text) + "</div></div>";
}

// 유물 하나의 칸을 줄에 더합니다. hidden: 아이콘이 날아와 도착할 때까지 비워 둡니다
function addSlot(relic, hidden) {
  const slot = document.createElement("span");
  // 시작 유물은 칸의 왼쪽 위 귀퉁이에 작은 네모 표시가 붙습니다(index.html의 .relicSlot.start. 디렉터, 2026-11-29)
  slot.className = "relicSlot" + (hidden ? " wait" : "") + (game.startRelic === relic.id ? " start" : "");
  slot.innerHTML = relicIconHtml(relic);
  const html = tipHtml(relic);
  slot.addEventListener("mouseenter", function () { showTip(slot, html); });
  slot.addEventListener("mouseleave", hideTip);
  barEl.appendChild(slot);
  slots[relic.id] = slot;
  return slot;
}

function clear() {
  hideTip();
  barEl.innerHTML = "";
  for (const id in slots) delete slots[id];
  while (flying.length > 0) flying.pop().element.remove();
}

// 얻은 자리의 화면 좌표. from: 세계 좌표 { x, y, z } / 화면 좌표 { sx, sy } / 없으면 화면 한가운데
function startPoint(from) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (from && from.sx !== undefined) return { x: from.sx, y: from.sy };
  if (from && from.x !== undefined) {
    point.set(from.x, from.y || 0, from.z).project(camera);
    return { x: Math.max(0, Math.min(w, (point.x + 1) / 2 * w)), y: Math.max(0, Math.min(h, (1 - point.y) / 2 * h)) };
  }
  return { x: w / 2, y: h / 2 };
}

// 매 프레임 호출(rawDt: 실제로 흐른 시간)
export function updateRelicBar(rawDt) {
  const shown = hudShown("relics");
  barEl.classList.toggle("show", shown);
  if (!shown) {
    if (barEl.childElementCount > 0 || flying.length > 0) clear();
    game.relicPickups.length = 0;
    return;
  }

  // 가진 것과 줄을 맞춥니다(새 판에서 비워졌거나, 연출 없이 생긴 것)
  for (const id in slots) if (!game.relics[id]) { clear(); break; }
  const arriving = {};
  for (const pickup of game.relicPickups) arriving[pickup.id] = pickup;
  for (const id in game.relics) {
    if (slots[id]) continue;
    const relic = relicById(id);
    if (!relic) continue;
    const pickup = arriving[id];
    const slot = addSlot(relic, !!pickup);
    if (pickup) {
      // 날아오는 아이콘을 만듭니다(출발점 = 얻은 자리)
      const element = document.createElement("div");
      element.className = "relicFly";
      element.innerHTML = relicIconHtml(relic);
      flyLayer.appendChild(element);
      const start = startPoint(pickup.from);
      flying.push({ id: id, element: element, x0: start.x, y0: start.y, age: 0, slot: slot });
    }
  }
  game.relicPickups.length = 0;

  // 날아오는 아이콘: 얻은 자리 → 그 칸. 도착하면 칸이 깜빡이며 켜집니다
  const size = cfg.flySize * window.innerHeight;
  for (let i = flying.length - 1; i >= 0; i--) {
    const f = flying[i];
    f.age += rawDt;
    const t = f.age / cfg.flyTime;
    const r = f.slot.getBoundingClientRect();
    if (t >= 1 || r.width <= 0) {
      f.element.remove();
      f.slot.classList.remove("wait");
      f.slot.classList.add("ignite");
      // (효과음 자리) 유물이 유물 줄에 들어왔을 때
      flying.splice(i, 1);
      continue;
    }
    const at = flightPoint(f.x0, f.y0, (r.left + r.right) / 2, (r.top + r.bottom) / 2, t);
    f.element.style.width = size + "px";
    f.element.style.height = size + "px";
    f.element.style.transform = "translate(" + (at.x - size / 2) + "px, " + (at.y - size / 2) + "px)";
  }
}
