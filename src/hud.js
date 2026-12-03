import { CONFIG } from "./config.js";
import { game, enemies } from "./state.js";
import { getDamage, getCharacter } from "./progress.js";
import { hudShown } from "./hudlayout.js";
import { relicById } from "./perk.js";

// ─────────────────────────────────────────────
// 화면 정보 (HTML): index.html의 요소를 찾아서 글자와 표시 여부만 바꿉니다.
// updateHud는 메인 루프가 매 프레임 호출합니다. 게임 상태를 읽어서 그대로 그리기만 하므로,
// 다른 파일은 값을 바꾼 뒤 "화면을 갱신하라"고 따로 알릴 필요가 없습니다.
// (퍼크 3택 창과 상인 창은 버튼이 있어서 perkpick.js와 shop.js가 따로 맡습니다)
// 층과 침식 타이머는 위쪽 가운데의 시계(clock.js), 경험치와 레벨은 오른쪽 아래의 경험치 막대(xpbar.js)가 맡습니다.
// 요소들의 자리와 크기는 hudlayout.js와 index.html의 스타일에 있습니다
// ─────────────────────────────────────────────
const el = {
  enemyLine: document.getElementById("enemyLine"),
  wallet: document.getElementById("lobbyWallet"),
  statLine: document.getElementById("statLine"),
  toast: document.getElementById("toast"),
  bossBar: document.getElementById("bossBar"),
  bossFill: document.getElementById("bossFill"),
  bossName: document.getElementById("bossName"),
  goal: document.getElementById("lobbyGoal"),
  buffLine: document.getElementById("buffLine"),
  result: document.getElementById("result"),
  resultTitle: document.getElementById("resultTitle"),
  resultBody: document.getElementById("resultBody"),
  resultRecords: document.getElementById("resultRecords"),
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

  // 남은 적(탑 안에서만. 보스전과 로비 맵에서는 숨깁니다). 디버그 표시라서 CONFIG.debugHud가 꺼져 있으면 나오지 않습니다
  const hideEnemies = inBoss || game.phase === "lobby" || !CONFIG.debugHud;
  setText(el.enemyLine, hideEnemies ? "" : "남은 적 " + enemies.length);
  el.enemyLine.classList.toggle("hide", hideEnemies);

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

  // 캐릭터의 지금 수치(왼쪽 위): 캐릭터 이름과 공격력. 퍼크로 오르는 값이라 탑에서도 보여 줍니다(2026-11-24.
  // 그전에는 레벨과 무기 단계를 적었고, 탑에서는 오르지 않는 값이라 파밍 중에는 숨겼습니다. 레벨과 무기 단계는 없앴습니다)
  setText(el.statLine, getCharacter().name + " · 공격력 " + getDamage());

  // 알림 글(두 줄까지 쌓입니다): 글마다 남은 시간을 줄이고, 화면의 줄을 지금 떠 있는 글에 맞춥니다
  updateToasts(rawDt);

  // 보스 체력 막대 (보스전에서만)
  el.bossBar.classList.toggle("show", inBoss);
  el.bossFill.style.width = game.bossHpRatio * 100 + "%";
  // 보스의 이름과 페이즈(2026-11-27. C-2단계): "용" / 2페이즈면 "용 · 2페이즈"(막대의 50% 자리에 넘어가는 표시가 있습니다. index.html의 #bossHalf)
  setText(el.bossName, CONFIG.enemy.types.boss.name + (game.bossPhase >= 2 ? " · 2페이즈" : ""));
}

// 결과 화면. result는 run.js의 showOutcome이 만든 요약(win 클리어 여부, failedIn 실패한 곳 "tower" / "boss", floor 도달한 층, timeLeft 끝났을 때 남은 시간 …),
// saved는 record.js의 saveRun이 돌려준 것({ records 전체 기록, unlockedNow 이번에 해금된 캐릭터들 })입니다.
// 보여 주는 것(디렉터, 2026-11-24): 클리어 여부, 도달한 층, 끝났을 때 남은 시간. 실패한 판은 사유 "침식됨"(탑에서든 보스 방에서든 같습니다)
export function showResult(result, saved) {
  const character = CONFIG.characters[result.character];
  const maxFloor = CONFIG.run.maxFloor;
  setText(el.resultTitle, result.win ? "보스 처치!" : "실패");
  el.resultTitle.classList.toggle("win", result.win);

  const lines = [];
  if (result.win) {
    lines.push("클리어 · 탑 " + maxFloor + "층과 보스 · 남은 시간 " + result.timeLeft.toFixed(1) + "초");
  } else if (result.failedIn === "boss") {
    // 보스 방에서 시계가 0
    lines.push('<span class="reason">침식됨</span> · 보스 방에서 시간이 다 됐습니다 (탑 ' + result.floor + " / " + maxFloor + "층 완료)");
    // 탑을 끝냈을 때의 시간과 보스전을 시작한 시간은 다릅니다(그 사이에 정비소에서 씁니다. 2026-11-27). 보스전을 시작한 시간은 아래의 "정비소에서 쓴 시간" 줄에 있습니다
    lines.push("보스 체력을 " + result.bossDamagePct + "% 깎았습니다 · 탑을 끝냈을 때 남은 시간 " + result.towerTimeLeft + "초");
  } else {
    // 탑에서 시계가 0
    lines.push('<span class="reason">침식됨</span> · 탑 ' + result.floor + " / " + maxFloor + "층에서 시간이 다 됐습니다");
    lines.push("보스: 도전 못 함");
  }
  lines.push(character.name + " · 도달한 층 " + result.floor + " / " + maxFloor + " · 남은 시간 " + Math.floor(result.timeLeft) + "초 · 공격력 " + result.damage);
  // 레벨과 고른 퍼크(2026-11-27): 레벨은 탑에서 모은 경험치로 오른 것이고, 퍼크는 레벨업 3택, 엘리트 3택, 정비소의 상인(시간)에게서 고른 것입니다
  lines.push("레벨 " + result.level + " · 고른 퍼크 " + result.perkPicks + "번(레벨업 " + result.levelPicks + " · 엘리트 " + result.elitePicks + " · 상인 " + result.shopPicks + ") · 가진 퍼크 " + result.perkCount + "종");
  // 유물과 정비소에서 쓴 시간(2026-11-27. B-2단계): 화폐가 시간이라 무엇에 얼마를 썼는지와 보스전을 시작한 시간을 같이 적습니다
  // 유물마다 얻은 곳을 괄호로 적고, 시작 유물을 따로 적습니다(2026-11-29. D-3단계)
  const relicNames = result.relics.map(function (id) {
    const from = CONFIG.relics.sources[result.relicFrom[id]];
    return (relicById(id) ? relicById(id).name : id) + (from ? "(" + from + ")" : "");
  });
  const startRelic = result.startRelic ? relicById(result.startRelic) : null;
  lines.push("시작 유물: " + (startRelic ? startRelic.name : "고르지 않음") + " · 유물 " + relicNames.length + "개" + (relicNames.length > 0 ? ": " + relicNames.join(", ") : ""));
  const spent = result.spent;
  const spentTotal = spent.draw + spent.upgrade + spent.swap + spent.reroll + spent.relic;
  lines.push("정비소에서 쓴 시간 " + spentTotal + "초(뽑기 " + spent.draw + " · 등급 " + spent.upgrade + " · 교체 " + spent.swap + " · 리롤 " + spent.reroll + " · 유물 " + spent.relic + ")" +
    (result.bossStartTime !== null ? " · 보스전을 시작한 시간 " + result.bossStartTime + "초" : ""));
  // 보스전(2026-11-27. C-2단계): 도달한 페이즈, 보스에게 준 피해 비율, 침식 칸에서 잃은 시간
  if (result.bossTried) {
    lines.push("보스: " + result.bossPhase + "페이즈 도달 · 준 피해 " + result.bossDamagePct + "% · 침식 칸에서 잃은 시간 " + result.bossErosionLoss + "초");
  }
  // 시간 퍼크(2026-11-28): 시간 연소로 쓴 시간은 따로 적습니다(정비소에서 쓴 시간과 섞이지 않게). 그 퍼크를 쓴 판에만 나옵니다
  if (result.burnSpent > 0 || result.frozenTime > 0) {
    const parts = [];
    if (result.burnSpent > 0) parts.push("시간 연소로 쓴 시간 " + result.burnSpent + "초");
    if (result.frozenTime > 0) parts.push("시간 동결로 시계가 멈춘 시간 " + result.frozenTime + "초");
    lines.push(parts.join(" · "));
  }
  lines.push("무적 구르기로 피한 횟수 " + result.dodges + "번" + (result.petBlocks > 0 ? " · 펫이 대신 맞은 횟수 " + result.petBlocks + "번" : ""));
  // 이번 판으로 새로 해금된 캐릭터가 있으면 알려 줍니다
  for (const id of saved.unlockedNow) {
    lines.push('<span class="unlock">새 캐릭터 해금: ' + CONFIG.characters[id].name + "</span>");
    // (효과음 자리) 캐릭터 해금
  }
  el.resultBody.innerHTML = lines.map(function (line) { return "<p>" + line + "</p>"; }).join("");

  // 기록은 캐릭터별로 따로 남습니다
  const record = saved.records.characters[result.character];
  setText(
    el.resultRecords,
    character.name + " 기록: " + record.runs + "판 중 " + record.clears + "번 클리어 · 침식 탑 " + record.eroded + "번 / 보스 방 " + record.bossFails + "번 · 최고 " + record.bestFloor + "층 · 최고 레벨 " + record.bestLevel + " · 보스에게 준 최대 피해 " + record.bestBossDamagePct + "%"
  );
  el.result.classList.add("show");
}

export function hideResult() {
  el.result.classList.remove("show");
}
