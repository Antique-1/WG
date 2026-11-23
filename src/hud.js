import { CONFIG } from "./config.js";
import { game, enemies } from "./state.js";
import { getDamage, getCharacter, getWeaponStage, getLevel } from "./progress.js";
import { hudShown } from "./hudlayout.js";

// ─────────────────────────────────────────────
// 화면 정보 (HTML): index.html의 요소를 찾아서 글자와 표시 여부만 바꿉니다.
// updateHud는 메인 루프가 매 프레임 호출합니다. 게임 상태를 읽어서 그대로 그리기만 하므로,
// 다른 파일은 값을 바꾼 뒤 "화면을 갱신하라"고 따로 알릴 필요가 없습니다.
// (쇼핑 화면은 버튼이 있어서 shop.js가 따로 맡습니다)
// 층과 침식 타이머는 위쪽 가운데의 시계(clock.js), 환금 아이템은 오른쪽 아래의 가방(lootbag.js)이 맡습니다(2026-11-20).
// 요소들의 자리와 크기는 hudlayout.js와 index.html의 스타일에 있습니다
// ─────────────────────────────────────────────
const el = {
  enemyLine: document.getElementById("enemyLine"),
  wallet: document.getElementById("lobbyWallet"),
  statLevel: document.getElementById("statLevel"),
  statWeapon: document.getElementById("statWeapon"),
  toast: document.getElementById("toast"),
  bossBar: document.getElementById("bossBar"),
  bossFill: document.getElementById("bossFill"),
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

// rawDt: 실제로 흐른 시간. 알림 문구가 사라지는 시간을 재는 데 씁니다
let walletHtml = "";   // 지갑에 지금 적혀 있는 글(바뀔 때만 화면을 건드립니다)

export function updateHud(rawDt) {
  const inBoss = game.phase === "boss";

  // (결산 연출 동안에는 아직 올리지 않은 돈 game.moneyHidden을 빼고 보여 줍니다. tally.js)
  // 로비의 지갑(오른쪽 아래): 가진 돈, 리롤권, 무기 강화석. 파밍에서 가방이 있던 자리입니다(재화는 로비에 들어설 때 돈이 됩니다)
  const inLobby = game.phase === "lobby";
  if (inLobby) {
    const wallet = "<b>돈 " + (game.money - game.moneyHidden) + "</b><br><span>리롤권 " + game.rerollTickets + "장" + (game.stones > 0 ? " · " + CONFIG.stone.name + " " + game.stones + "개" : "") + "</span>";
    if (wallet !== walletHtml) {
      walletHtml = wallet;
      el.wallet.innerHTML = wallet;
    }
  }
  el.wallet.classList.toggle("show", inLobby);

  // 남은 적(파밍 중에만. 보스전과 로비에서는 숨깁니다). 디버그 표시라서 CONFIG.debugHud가 꺼져 있으면 나오지 않습니다
  const hideEnemies = inBoss || game.phase === "lobby" || !CONFIG.debugHud;
  setText(el.enemyLine, hideEnemies ? "" : "남은 적 " + enemies.length);
  el.enemyLine.classList.toggle("hide", hideEnemies);

  // 침식 제단에서 받은 버프의 남은 시간(있을 때만). 예: "무적 8초 · 이동 속도 +60% 42초"
  const buffs = [];
  if (game.buffs.invuln > 0) buffs.push("무적 " + Math.ceil(game.buffs.invuln) + "초");
  if (game.buffs.speed > 0) buffs.push("이동 속도 +" + game.buffs.speedAmount + "% " + Math.ceil(game.buffs.speed) + "초");
  setText(el.buffLine, buffs.join(" · "));
  el.buffLine.classList.toggle("hide", buffs.length === 0);

  // 다음 목적지(로비에서만): 시계가 있던 위쪽 가운데에 "1층부터" 또는 "다음: 보스"
  // 로비의 창(상인, 캐릭터 교체, 출구 확인)이 열려 있는 동안에는 창의 제목과 겹치므로 숨깁니다
  const showGoal = hudShown("goal") && !game.paused;
  // 시계에 남은 시간을 같이 적습니다(디렉터, 2026-11-23 시계 통합): 판 시작 전 "1층부터 · 240초", 파밍 후 "다음: 보스 · 남은 시간 N초".
  // 시계는 로비에서 멈춰 있으므로 이 숫자는 로비에 있는 동안 바뀌지 않습니다
  if (showGoal) setText(el.goal, CONFIG.lobby.goalTexts[game.lobbyStage].replace("{t}", Math.floor(game.time)));
  el.goal.classList.toggle("show", showGoal);

  // 캐릭터의 강함: 파밍 중에는 보여 주지 않습니다(디렉터, 2026-11-20). 탑에서는 변하지 않는 값이라 "여기서도 오르나?" 하는 혼동을 줍니다.
  // 로비(상인에게서 올리는 곳)와 보스전에서는 보여 줍니다
  const hideStats = game.phase === "farming" || game.phase === "ending";
  el.statLevel.classList.toggle("hide", hideStats);
  el.statWeapon.classList.toggle("hide", hideStats);
  setText(el.statLevel, getCharacter().name + " · Lv." + getLevel() + " · 공격력 " + getDamage());
  setText(el.statWeapon, "무기 " + getWeaponStage() + "/" + CONFIG.weapon.maxStage + "단계");

  // 알림 문구: 남은 시간이 있으면 보이고, 시간이 다 되면 사라집니다
  game.toastTime = Math.max(0, game.toastTime - rawDt);
  setText(el.toast, game.toast);
  el.toast.classList.toggle("show", game.toastTime > 0);

  // 보스 체력 막대 (보스전에서만)
  el.bossBar.classList.toggle("show", inBoss);
  el.bossFill.style.width = game.bossHpRatio * 100 + "%";
}

// 결과 화면. result는 run.js의 showOutcome이 만든 요약(outcome: "win" 보스 처치 / "bossFail" 보스전에서 시계 0 / "eroded" 파밍 중에 시계 0),
// saved는 record.js의 saveRun이 돌려준 것({ records 전체 기록, unlockedNow 이번에 해금된 캐릭터들 })입니다
export function showResult(result, saved) {
  const character = CONFIG.characters[result.character];
  setText(el.resultTitle, result.win ? "보스 처치!" : "실패");
  el.resultTitle.classList.toggle("win", result.win);

  const lines = [];
  if (result.outcome === "eroded") {
    // 파밍 중에 시계가 0: 귀환하지 못해 보스에 도전하지 못했습니다(번 재화도 사라집니다)
    lines.push('<span class="reason">침식됨</span> · 탑 ' + result.floor + "층에서 시간이 다 됐습니다");
    lines.push("보스: 도전 못 함 · 번 재화는 사라졌습니다");
  } else if (result.win) {
    lines.push("남은 시간 " + result.timeLeft.toFixed(1) + "초");
  } else {
    lines.push("보스 체력을 " + result.bossDamagePct + "% 깎았습니다");
  }
  lines.push(character.name + " · " + result.floor + "층 도달 · Lv." + result.level + " · 무기 " + result.weaponStage + "단계 · 공격력 " + result.damage);
  lines.push("상인에게서 고른 선택지 " + result.perkCount + "개 · 무적 구르기로 피한 횟수 " + result.dodges + "번");
  // 귀환 기록(2026-11-23): 어느 층에서 시간을 얼마나 남기고 돌아왔는지. 그 남은 시간이 곧 보스전을 시작한 시간입니다(시계가 하나)
  if (result.bossTried) lines.push(result.returnFloor + "층에서 귀환 · 남은 시간 " + result.returnTime + "초로 보스전 시작");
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
    character.name + " 기록: " + record.runs + "판 중 " + record.clears + "번 처치 · 침식 " + record.eroded + "번 · 최고 " + record.bestFloor + "층 · 보스에게 준 최대 피해 " + record.bestBossDamagePct + "%"
  );
  el.result.classList.add("show");
}

export function hideResult() {
  el.result.classList.remove("show");
}
