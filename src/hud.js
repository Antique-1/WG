import { CONFIG } from "./config.js";
import { game } from "./state.js";
import { hudShown } from "./hudlayout.js";

// ─────────────────────────────────────────────
// 화면 정보 (HTML): index.html의 요소를 찾아서 글자와 표시 여부만 바꿉니다.
// updateHud는 메인 루프가 매 프레임 호출합니다. 게임 상태를 읽어서 그대로 그리기만 하므로,
// 다른 파일은 값을 바꾼 뒤 "화면을 갱신하라"고 따로 알릴 필요가 없습니다.
// (퍼크 3택 창과 상인 창은 버튼이 있어서 perkpick.js와 shop.js가 따로 맡습니다)
// 층과 침식 타이머는 위쪽 가운데의 시계(clock.js), 경험치와 레벨은 오른쪽 아래의 경험치 막대(xpbar.js)가 맡습니다.
// 요소들의 자리와 크기는 hudlayout.js와 index.html의 스타일에 있습니다
// ─────────────────────────────────────────────
const el = {
  wallet: document.getElementById("lobbyWallet"),
  toast: document.getElementById("toast"),
  bossBar: document.getElementById("bossBar"),
  bossFill: document.getElementById("bossFill"),
  bossName: document.getElementById("bossName"),
  goal: document.getElementById("lobbyGoal"),
  buffLine: document.getElementById("buffLine"),
  result: document.getElementById("result"),
  resultTitle: document.getElementById("resultTitle"),
  resultBody: document.getElementById("resultBody"),
};

// 글자가 실제로 바뀔 때만 화면에 씁니다. 매 프레임 같은 글자를 다시 쓰는 낭비를 막습니다
function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

// ── 알림 글(토스트. 2026-12-04: 두 줄까지 쌓임) ──
// game.toasts(toast.js가 넣습니다)의 글 하나마다 화면의 줄(.toastLine) 하나를 둡니다. 번호(id)로 짝짓습니다.
// 새 글의 줄은 아래에 붙으며 나타나고, 시간이 다 됐거나 밀려난 글의 줄은 흐려지면서 높이가 0으로 줄어듭니다(그래서 아래 줄이 미끄러지듯 올라옵니다)
const toastLines = new Map();   // id → 줄의 요소

function leaveToast(line) {
  const fade = CONFIG.hud.toast.fade;
  line.style.height = line.offsetHeight + "px";   // 높이를 숫자로 적어 둬야 0으로 줄어드는 것이 이어져 보입니다(auto에서는 바로 0이 됩니다)
  void line.offsetHeight;
  line.classList.add("out");
  setTimeout(function () { line.remove(); }, fade * 1000 + 60);
}

function updateToasts(rawDt) {
  const list = game.toasts;
  for (let i = list.length - 1; i >= 0; i--) {
    list[i].time -= rawDt;
    if (list[i].time <= 0) list.splice(i, 1);
  }
  // 없어진 글의 줄을 치웁니다(시간이 다 됨, 셋째 글에 밀려남, 새 판)
  for (const [id, line] of toastLines) {
    if (list.some(function (t) { return t.id === id; })) continue;
    toastLines.delete(id);
    leaveToast(line);
  }
  // 새 글의 줄을 아래에 붙입니다
  for (const t of list) {
    if (toastLines.has(t.id)) continue;
    const line = document.createElement("div");
    line.className = "toastLine";
    line.textContent = t.text;
    el.toast.appendChild(line);
    toastLines.set(t.id, line);
  }
}

// rawDt: 실제로 흐른 시간. 알림 글이 사라지는 시간을 재는 데 씁니다
let walletHtml = "";   // 지갑에 지금 적혀 있는 글(바뀔 때만 화면을 건드립니다)

export function updateHud(rawDt) {
  const inBoss = game.phase === "boss";

  // 정비소의 지갑(오른쪽 아래. 탑에서 경험치 막대가 있던 자리): 남은 시간(초). 화폐는 시간 하나입니다(디렉터, 2026-11-27):
  // 여기서 쓰고 남은 시간으로 보스와 싸웁니다. 시작 로비에서는 쓸 곳이 없어서 보이지 않습니다(위쪽 가운데에 300초가 적혀 있습니다)
  const inWorkshop = game.phase === "lobby" && game.lobbyStage === "after";
  if (inWorkshop) {
    const wallet = "<span>남은 시간</span><br><b>" + Math.floor(game.time) + "초</b>";
    if (wallet !== walletHtml) {
      walletHtml = wallet;
      el.wallet.innerHTML = wallet;
    }
  }
  el.wallet.classList.toggle("show", inWorkshop);

  // (왼쪽 위의 "남은 적 N"(디버그)과 캐릭터 줄("검사 · 공격력 12")은 2026-12-04에 없앴습니다: 디렉터. 왼쪽 위의 판에는 버프 줄만 남고, 버프가 없으면 판째 숨습니다)
  // 침식 제단에서 받은 버프의 남은 시간(있을 때만). 예: "무적 8초 · 이동 속도 +60% 42초"
  const buffs = [];
  if (game.buffs.invuln > 0) buffs.push("무적 " + Math.ceil(game.buffs.invuln) + "초");
  if (game.buffs.speed > 0) buffs.push("이동 속도 +" + game.buffs.speedAmount + "% " + Math.ceil(game.buffs.speed) + "초");
  setText(el.buffLine, buffs.join(" · "));
  el.buffLine.classList.toggle("hide", buffs.length === 0);

  // 장소의 이름과 다음 목적지(로비 맵에서만): 시계가 있던 위쪽 가운데에 "로비 · 탑 1층부터 · 300초" 또는 "정비소 · 다음: 보스 · 남은 시간 N초".
  // 창(상인, 캐릭터 교체, 안내판)이 열려 있는 동안에는 창의 제목과 겹치므로 숨깁니다.
  // 시계는 로비 맵에서 멈춰 있으므로 이 숫자는 그곳에 있는 동안 바뀌지 않습니다
  const showGoal = hudShown("goal") && !game.paused;
  if (showGoal) setText(el.goal, CONFIG.lobby.goalTexts[game.lobbyStage].replace("{t}", Math.floor(game.time)));
  el.goal.classList.toggle("show", showGoal);

  // 알림 글(두 줄까지 쌓입니다): 글마다 남은 시간을 줄이고, 화면의 줄을 지금 떠 있는 글에 맞춥니다
  updateToasts(rawDt);

  // 보스 체력 막대 (보스전에서만)
  el.bossBar.classList.toggle("show", inBoss);
  el.bossFill.style.width = game.bossHpRatio * 100 + "%";
  // 보스의 이름과 페이즈(2026-11-27. C-2단계): "용" / 2페이즈면 "용 · 2페이즈"(막대의 50% 자리에 넘어가는 표시가 있습니다. index.html의 #bossHalf)
  setText(el.bossName, CONFIG.enemy.types.boss.name + (game.bossPhase >= 2 ? " · 2페이즈" : ""));
}

// 결과 화면. result는 run.js의 showOutcome이 만든 요약(win 클리어 여부, failedIn 실패한 곳 "tower" / "boss", floor 도달한 층, timeLeft 끝났을 때 남은 시간, bossDamagePct …)입니다.
// 기록(record.js의 saveRun)은 run.js가 그전처럼 저장합니다: 이 화면에는 적지 않습니다
export function showResult(result) {
  // 필수 정보만(디렉터, 2026-12-10: "너무 난잡하다"). 제목 한 줄 + 글 한 줄까지입니다.
  //   실패: 쓰러진 곳("N층에서 쓰러짐" / "보스전에서 쓰러짐") + 보스전까지 갔을 때만 보스에게 준 피해
  //   승리: "클리어" + 남은 시간
  // 뺀 것(화면에서만. 기록은 record.js가 그대로 저장합니다): 레벨, 고른 퍼크 수, 유물과 얻은 곳, 시작 유물, 정비소에서 쓴 시간, 보스의 페이즈와 침식 손실,
  //   시간 퍼크로 쓴 시간, 피한 횟수, 캐릭터별 기록(최고 기록), 실패 사유 "침식됨", 새 캐릭터 해금의 알림(지금은 캐릭터가 전부 열려 있어 뜰 일이 없습니다:
  //   해금 조건을 되살리면 알릴 곳을 다시 정합니다)
  let title;
  let line = "";
  if (result.win) {
    title = "클리어";
    line = "남은 시간 " + Math.floor(result.timeLeft) + "초";
  } else if (result.failedIn === "boss") {
    title = "보스전에서 쓰러짐";
    line = CONFIG.enemy.types.boss.name + "의 체력 " + result.bossDamagePct + "% 깎음";
  } else {
    title = result.floor + "층에서 쓰러짐";
  }
  setText(el.resultTitle, title);
  el.resultTitle.classList.toggle("win", result.win);
  el.resultBody.innerHTML = line ? "<p>" + line + "</p>" : "";
  el.result.classList.add("show");
}

export function hideResult() {
  el.result.classList.remove("show");
}
