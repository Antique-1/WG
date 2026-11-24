import { CONFIG } from "./config.js";
import { game } from "./state.js";
import { skipTower, jumpToFloor } from "./run.js";
import { refreshShop } from "./shop.js";
import { showToast } from "./toast.js";

// ─────────────────────────────────────────────
// 개발자 모드(디렉터, 2026-11-23): 정비소와 보스전, 탑의 뒤쪽 층을 빨리 시험하려고 넣은 확인용 패널
//
// 오른쪽 위의 "개발자 모드" 버튼이나 ` 키(숫자 1의 왼쪽)로 패널을 엽니다. 패널에서 할 수 있는 것
//   탑 건너뛰기    시작 로비나 탑 안에서 누르면 바로 정비소로 갑니다(run.js의 skipTower. 상인과 대문이 열린 상태. 가진 퍼크와 남은 시간은 그대로)
//   층 이동        탑 안에서 적은 층의 일반 전투 방으로 바로 갑니다(run.js의 jumpToFloor. 2026-11-24: 20층 근처와 넷째 구간을 빨리 확인하려고).
//                  20을 적으면 마지막 층이라 그 방을 끝내면 정비소로 가는 문이 열립니다
//   돈 / 리롤권    숫자를 적으면 그 값으로 바뀝니다(상인 창이 열려 있으면 창도 바로 따라갑니다). 무기 강화석 칸은 강화석과 같이 없앴습니다
// 패널은 게임을 멈추지 않습니다. 패널 안의 키 입력과 클릭은 게임에 전해지지 않습니다(숫자를 적다가 캐릭터가 공격하거나 구르지 않게)
// 켜고 끄는 값은 CONFIG.devMode. 꺼져 있으면 버튼도 키도 없습니다. 과제 제출 전에 끕니다
// 값을 직접 바꾸는 확인용 기능이라 기록(record.js)에는 손대지 않습니다. 다만 이렇게 깬 판도 기록에는 남으니 제출용 기록을 남길 때는 쓰지 않습니다
// ─────────────────────────────────────────────

const toggleEl = document.getElementById("devToggle");
const panelEl = document.getElementById("devPanel");
const skipEl = document.getElementById("devSkip");
const floorEl = document.getElementById("devFloor");
const jumpEl = document.getElementById("devJump");

// 패널에서 바꿀 수 있는 값들: 입력 칸의 id → game의 항목
const FIELDS = [
  { input: document.getElementById("devMoney"), key: "money" },
  { input: document.getElementById("devTickets"), key: "rerollTickets" },
];

let open = false;

function setOpen(next) {
  open = next;
  panelEl.classList.toggle("show", open);
  toggleEl.classList.toggle("on", open);
  if (open) sync();
  else if (document.activeElement && panelEl.contains(document.activeElement)) document.activeElement.blur();
}

// 패널의 글을 지금 게임의 값에 맞춥니다(적고 있는 칸은 건드리지 않습니다)
function sync() {
  for (const field of FIELDS) {
    if (document.activeElement === field.input) continue;
    const text = String(game[field.key]);
    if (field.input.value !== text) field.input.value = text;
  }
  // 건너뛸 수 있는 때: 시작 로비, 탑 안
  const inTower = game.phase === "farming";
  const canSkip = inTower || (game.phase === "lobby" && game.lobbyStage === "start");
  skipEl.disabled = !canSkip;
  skipEl.textContent = canSkip ? "탑 건너뛰기 → 정비소" : game.phase === "lobby" ? "탑 건너뛰기 (이미 정비소)" : "탑 건너뛰기 (지금은 못 씀)";
  // 층 이동은 탑 안에서만. 적고 있지 않을 때는 칸에 지금 층을 보여 줍니다
  floorEl.max = String(CONFIG.run.maxFloor);
  if (document.activeElement !== floorEl) floorEl.value = String(game.floor);
  jumpEl.disabled = !inTower;
  jumpEl.textContent = inTower ? "그 층으로 이동 (1 ~ " + CONFIG.run.maxFloor + ")" : "층 이동 (탑 안에서만)";
}

// 개발자 모드를 켭니다(main.js가 게임을 켤 때 한 번 부릅니다). CONFIG.devMode가 꺼져 있으면 아무것도 하지 않습니다
export function initDevMode() {
  if (!CONFIG.devMode) return;
  toggleEl.classList.add("show");
  toggleEl.addEventListener("click", function () { setOpen(!open); });
  window.addEventListener("keydown", function (e) {
    if (e.code === "Backquote" && !e.repeat) setOpen(!open);
  });

  // 패널과 버튼 안의 입력은 게임에 전하지 않습니다(input.js와 main.js는 window에서 듣습니다)
  for (const el of [panelEl, toggleEl]) {
    for (const type of ["keydown", "keyup", "mousedown", "mouseup"]) {
      el.addEventListener(type, function (e) {
        if (type === "keydown" && e.code === "Backquote") return;   // 패널을 닫는 키는 통과
        e.stopPropagation();
      });
    }
  }

  for (const field of FIELDS) {
    field.input.addEventListener("input", function () {
      const value = Math.max(0, Math.floor(Number(field.input.value) || 0));
      game[field.key] = value;
      refreshShop();   // 상인 창이 열려 있으면 가진 돈, 고를 수 있는 횟수를 다시 그립니다
    });
  }

  skipEl.addEventListener("click", function () {
    if (skipTower()) showToast("개발자 모드: 탑을 건너뜁니다");
    sync();
  });

  jumpEl.addEventListener("click", function () {
    const floor = Math.floor(Number(floorEl.value) || 0);
    floorEl.blur();   // 칸에서 손을 떼야 다음 맞춤(sync)이 지금 층을 다시 보여 줍니다
    if (jumpToFloor(floor)) showToast("개발자 모드: " + game.floor + "층으로 이동");
    sync();
  });

  // 게임에서 값이 바뀌면(돈을 쓰거나 리롤권을 줍거나 층이 오르면) 패널도 따라가게 가끔 맞춥니다. 매 프레임일 필요는 없습니다
  setInterval(function () { if (open) sync(); }, 250);
}
