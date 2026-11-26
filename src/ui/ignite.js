import { CONFIG } from "../config.js";

// ─────────────────────────────────────────────
// 점등 문법(디렉터, 2026-11-23. 8-2단계): "깜빡이며 켜지는 네온"을 한 곳에서 정해 여러 곳이 같은 박자로 씁니다.
//
// 뜻: 무언가 열렸다 / 얻었다. 그 순간에만 씁니다.
//   쓰는 곳      퍼크 카드의 네온(ui/perkcard.js), 문이 열릴 때의 문 테두리·문 앞 빛·양옆 화로(room.js, lighting.js),
//               로비 보스 문의 봉인이 풀릴 때(lobby.js), 세트 단계를 달성했을 때 목록의 줄(perklist.js),
//               레벨이 올랐을 때 경험치 막대의 레벨 숫자(xpbar.js. 2026-11-27)
//               (황금 상자의 등급에도 넣었다가 디렉터가 되돌렸습니다. 2026-11-23)
//   쓰지 않는 곳  늘 보이는 HUD(시계의 고리, 경험치 막대의 채움), 장식(바닥등, 뇌문 띠), 보통 몹과 드랍. 아무 데나 쓰면 신호가 묽어집니다
//
// 곡선은 CONFIG.ui.ignite 하나에 있습니다: duration(초), stagger(여럿이 엇갈리는 간격), keys([시각의 비율, 밝기] 목록).
// 구간마다 값이 바로 바뀝니다(부드럽게 잇지 않습니다. CSS의 steps(1, end)와 같습니다): 꺼짐 → 켜짐 → 거의 꺼짐 → 켜져서 유지.
//
// 세 가지로 씁니다
//   igniteValue(초)                  점등이 시작된 뒤 흐른 시간 → 밝기(0 ~ 1). 제 갱신 함수에서 밝기에 곱해 쓰는 곳(화로)
//   igniteKeyframes(이름, 값 → CSS)   같은 곡선의 @keyframes를 만들어 페이지에 넣습니다(퍼크 카드, 목록의 줄). 길이는 CSS 변수 --igniteTime
//   startIgnite(대상들, { delay })    3D 물체의 밝기에 곡선을 곱합니다(문 테두리, 문 앞 빛). 매 프레임 updateIgnite가 진행합니다
// 3D 쪽은 전부 이 파일의 시계(igniteClock) 하나로 흘러서, 화면을 찍는 도구가 시계를 멈추고 원하는 순간으로 옮겨 놓을 수 있습니다(freezeIgnite, stepIgnite)
// ─────────────────────────────────────────────

const cfg = CONFIG.ui.ignite;

// 점등이 시작된 뒤 seconds초가 흘렀을 때의 밝기(0 ~ 1). 시작하기 전(음수)이면 꺼진 값, 끝난 뒤면 마지막 값
export function igniteValue(seconds) {
  const t = seconds / cfg.duration;
  let value = cfg.keys[0][1];
  if (t < 0) return value;
  for (const key of cfg.keys) {
    if (t >= key[0]) value = key[1];
    else break;
  }
  return value;
}

// 마지막 깜빡임이 끝나 빛이 안정되는 때(시작에서 몇 초 뒤). 퍼크 카드의 글자가 이때부터 나타납니다
export function igniteStableAt() {
  const last = cfg.keys[cfg.keys.length - 1][1];
  let at = cfg.keys[cfg.keys.length - 1][0];
  for (let i = cfg.keys.length - 1; i >= 0 && cfg.keys[i][1] === last; i--) at = cfg.keys[i][0];
  return at * cfg.duration;
}

// ── CSS ──
// 같은 곡선의 @keyframes를 만들어 페이지에 넣습니다. declare(밝기) → 그 순간의 CSS 선언(예: "opacity: 0.15").
// 쓰는 쪽의 규칙: animation: <이름> var(--igniteTime) steps(1, end) <지연> both;
let styleEl = null;
export function igniteKeyframes(name, declare) {
  if (typeof document === "undefined") return;
  if (!styleEl) {
    styleEl = document.createElement("style");
    styleEl.id = "igniteKeyframes";
    document.head.appendChild(styleEl);
    document.documentElement.style.setProperty("--igniteTime", cfg.duration + "s");
  }
  let css = "@keyframes " + name + " {";
  for (const key of cfg.keys) css += " " + (key[0] * 100) + "% { " + declare(key[1]) + "; }";
  styleEl.textContent += css + " }\n";
}

// ── 3D ──
let clock = 0;         // 점등의 시계(초). 매 프레임 updateIgnite가 실제 시간만큼 올립니다
let frozen = false;    // 도구용: 시계를 멈춰 두고 stepIgnite로만 옮깁니다
const running = [];    // 돌고 있는 점등 { targets, start, onDone }

// 지금의 시계. 제 갱신 함수에서 igniteValue를 쓰는 곳이 "시작한 때"를 적어 둘 때 씁니다
export function igniteClock() {
  return clock;
}

// 재질의 색에 밝기를 곱하는 대상 하나를 만듭니다(꼭짓점 색을 쓰는 재질: 재질의 색 = 배수. 처음에는 흰색 = 1배)
export function scaleColor(material) {
  const base = material.color.clone();
  return function (value) { material.color.copy(base).multiplyScalar(value); };
}

// 점등을 시작합니다. targets: 밝기(0 ~ 1)를 받아 물체에 반영하는 함수들.
// options.delay 시작을 늦추는 시간(초. 여럿이 엇갈릴 때), options.onDone 다 켜진 뒤(길이가 끝났을 때)에 한 번 부를 함수,
// options.onStable 깜빡임이 끝나 빛이 안정된 때(igniteStableAt. 약 0.3초)에 한 번 부를 함수(문이 이때 바닥의 빛을 다시 그립니다).
// 부르는 순간 대상들은 꺼진 값이 됩니다(늦춰 둔 것도 기다리는 동안 꺼져 있습니다)
export function startIgnite(targets, options) {
  const opt = options || {};
  const item = { targets: targets, start: clock + (opt.delay || 0), onDone: opt.onDone || null, onStable: opt.onStable || null };
  running.push(item);
  for (const set of targets) set(igniteValue(clock - item.start));
  return item;
}

// 돌고 있는 점등을 전부 그만둡니다(방을 새로 만들 때: 대상 물체가 치워지므로). onDone은 부르지 않습니다
export function clearIgnites() {
  running.length = 0;
}

function advance() {
  for (let i = running.length - 1; i >= 0; i--) {
    const item = running[i];
    const age = clock - item.start;
    const done = age >= cfg.duration;
    for (const set of item.targets) set(done ? cfg.keys[cfg.keys.length - 1][1] : igniteValue(age));
    if (item.onStable && age >= igniteStableAt()) {
      const stable = item.onStable;
      item.onStable = null;
      stable();
    }
    if (done) {
      running.splice(i, 1);
      if (item.onDone) item.onDone();
    }
  }
}

// 매 프레임 호출(rawDt: 실제로 흐른 시간). 메인 루프가 화로와 상자를 갱신하기 전에 부릅니다
export function updateIgnite(rawDt) {
  if (!frozen) clock += rawDt;
  advance();
}

// 도구용(화면을 찍는 스크립트): 시계를 멈추고, 원하는 만큼만 옮깁니다
export function freezeIgnite(on) {
  frozen = on;
}
export function stepIgnite(seconds) {
  clock += seconds;
  advance();
}
