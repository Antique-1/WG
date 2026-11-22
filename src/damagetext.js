import * as THREE from "three";
import { CONFIG } from "./config.js";
import { camera } from "./scene.js";
import { game } from "./state.js";

// ─────────────────────────────────────────────
// 데미지 숫자(디렉터, 2026-11-18): 플레이어의 공격이 적에게 맞을 때마다 준 피해를 맞은 자리 위에 띄웁니다.
// 숫자는 잠깐 커졌다가 제 크기로 돌아오며 위로 떠오르고, 끝에 가서 흐려지며 사라집니다.
// 색은 플레이어의 공격·타격의 신호색(흰색, CONFIG.colors.impact)이고, 치명타는 더 크게 나옵니다.
// 3D 장면이 아니라 HTML 글자입니다(index.html의 #damageText 안에 만들어 넣습니다). 그래서 어느 카메라에서도 또렷하고,
// 매 프레임 세계의 자리를 화면 좌표로 옮겨서 카메라가 움직여도 맞은 자리를 따라갑니다. 값은 CONFIG.damageText
// ─────────────────────────────────────────────

const container = document.getElementById("damageText");
const pool = [];        // 만들어 둔 글자 요소들
const live = [];        // 지금 떠 있는 숫자 { element, x, y, z, age, crit }
const point = new THREE.Vector3();

function takeElement() {
  // 남는 요소가 있으면 다시 씁니다. 한꺼번에 너무 많으면 가장 오래된 숫자를 지우고 그 요소를 씁니다
  const used = new Set(live.map(function (n) { return n.element; }));
  for (const element of pool) if (!used.has(element)) return element;
  if (pool.length < CONFIG.damageText.maxCount) {
    const element = document.createElement("div");
    element.className = "damageNumber";
    container.appendChild(element);
    pool.push(element);
    return element;
  }
  const oldest = live.shift();
  return oldest.element;
}

// 세계의 자리 (x, y, z)에 피해 amount를 띄웁니다. crit이면 치명타(크게)
export function spawnDamageText(x, y, z, amount, crit) {
  const cfg = CONFIG.damageText;
  if (!cfg.enabled) return;
  const element = takeElement();
  element.textContent = String(amount);
  element.style.fontSize = (crit ? cfg.critSize : cfg.size) * 100 + "vh";   // 화면 높이에 대한 비율
  element.style.color = "#" + CONFIG.colors.impact.toString(16).padStart(6, "0");
  element.style.display = "block";
  // 한 자리에 여러 숫자가 겹치지 않게 옆으로 조금 흩뜨립니다
  const jx = (Math.random() * 2 - 1) * cfg.jitter;
  const jz = (Math.random() * 2 - 1) * cfg.jitter * 0.5;
  live.push({ element: element, x: x + jx, y: y, z: z + jz, age: 0, crit: crit });
}

// 매 프레임 호출(rawDt: 히트 스톱 중에도 흐르는 실제 시간): 숫자를 띄우고 흐리게 하고, 다 된 것은 숨깁니다
export function updateDamageText(rawDt) {
  const cfg = CONFIG.damageText;
  const playing = game.phase === "farming" || game.phase === "boss" || game.phase === "lobby";   // 로비에서는 허수아비를 때린 숫자
  const w = window.innerWidth;
  const h = window.innerHeight;
  for (let i = live.length - 1; i >= 0; i--) {
    const n = live[i];
    n.age += rawDt;
    if (!playing || n.age >= cfg.life) {
      n.element.style.display = "none";
      live.splice(i, 1);
      continue;
    }
    const t = n.age / cfg.life;   // 0 → 1
    // 떠오름: 처음에 빠르고 끝으로 갈수록 느려집니다
    const rise = cfg.rise * (1 - (1 - t) * (1 - t));
    point.set(n.x, n.y + rise, n.z).project(camera);
    // 크기: 나온 순간 popScale배로 튀어나왔다가 popTime초 동안 제 크기로
    const pop = n.age < cfg.popTime ? cfg.popScale - (cfg.popScale - 1) * (n.age / cfg.popTime) : 1;
    // 흐려짐: 마지막 fadeShare 구간에서
    const fadeStart = 1 - cfg.fadeShare;
    const alpha = t < fadeStart ? 1 : 1 - (t - fadeStart) / cfg.fadeShare;
    n.element.style.opacity = String(alpha);
    n.element.style.transform = "translate(" + ((point.x + 1) / 2 * w) + "px, " + ((1 - point.y) / 2 * h) + "px) translate(-50%, -50%) scale(" + pop * (n.crit ? 1.1 : 1) + ")";
  }
}
