import { CONFIG } from "./config.js";
import { game, enemies } from "./state.js";
import { getDamage, getCharacter } from "./progress.js";

// ─────────────────────────────────────────────
// 화면 정보 (HTML): index.html의 요소를 찾아서 글자와 표시 여부만 바꿉니다.
// updateHud는 메인 루프가 매 프레임 호출합니다. 게임 상태를 읽어서 그대로 그리기만 하므로,
// 다른 파일은 값을 바꾼 뒤 "화면을 갱신하라"고 따로 알릴 필요가 없습니다.
// (쇼핑 화면은 버튼이 있어서 shop.js가 따로 맡습니다)
// ─────────────────────────────────────────────
const el = {
  floorNum: document.getElementById("floorNum"),
  floorUnit: document.getElementById("floorUnit"),
  enemyLine: document.getElementById("enemyLine"),
  timeFill: document.getElementById("timeFill"),
  timeText: document.getElementById("timeText"),
  statLevel: document.getElementById("statLevel"),
  weaponGrade: document.getElementById("weaponGrade"),
  weaponDamage: document.getElementById("weaponDamage"),
  statLoot: document.getElementById("statLoot"),
  message: document.getElementById("message"),
  toast: document.getElementById("toast"),
  bossBar: document.getElementById("bossBar"),
  bossFill: document.getElementById("bossFill"),
  result: document.getElementById("result"),
  resultTitle: document.getElementById("resultTitle"),
  resultBody: document.getElementById("resultBody"),
  resultRecords: document.getElementById("resultRecords"),
};

// 글자가 실제로 바뀔 때만 화면에 씁니다. 매 프레임 같은 글자를 다시 쓰는 낭비를 막습니다
function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

// 초를 "분:초"로 바꿉니다. 올림을 써서 시간이 조금이라도 남아 있으면 0:00으로 보이지 않게 합니다
function formatTime(seconds) {
  const total = Math.ceil(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m + ":" + String(s).padStart(2, "0");
}

// rawDt: 실제로 흐른 시간. 알림 문구가 사라지는 시간을 재는 데 씁니다
export function updateHud(rawDt) {
  const inBoss = game.phase === "boss";

  // 층과 남은 적
  setText(el.floorNum, inBoss ? "보스" : String(game.floor));
  setText(el.floorUnit, inBoss ? "" : "층");
  setText(el.enemyLine, inBoss ? "" : "남은 적 " + enemies.length);

  // 침식 타이머. 막대는 기준 시간(시작 시간) 대비 남은 비율입니다
  const ratio = Math.min(1, game.time / game.timeMax);
  el.timeFill.style.width = ratio * 100 + "%";
  setText(el.timeText, (inBoss ? "보스전 " : "침식까지 ") + formatTime(game.time));
  // 맞은 직후(무적 시간 동안)에는 글자를 강조해서 시간이 깎였음을 알립니다
  el.timeText.classList.toggle("hit", game.invuln > 0);

  // 캐릭터의 강함 (탑에서는 변하지 않고 기지에서만 오릅니다)
  setText(el.statLevel, getCharacter().name + " · Lv." + game.level + " · 공격력 " + getDamage());
  const grade = CONFIG.equipment.grades[game.weapon.grade];
  setText(el.weaponGrade, "[" + grade.name + "]");
  el.weaponGrade.style.color = grade.color;
  setText(el.weaponDamage, " 무기 " + game.weapon.damage);
  setText(el.statLoot, "환금 아이템 " + game.lootCount + "개 (값 " + game.lootValue + ")");

  // 문 안내 문구 (파밍 중, 문이 열렸을 때만)
  const showHint = game.phase === "farming" && game.doorHint !== "";
  setText(el.message, game.doorHint);
  el.message.classList.toggle("show", showHint);

  // 알림 문구: 남은 시간이 있으면 보이고, 시간이 다 되면 사라집니다
  game.toastTime = Math.max(0, game.toastTime - rawDt);
  setText(el.toast, game.toast);
  el.toast.classList.toggle("show", game.toastTime > 0);

  // 보스 체력 막대 (보스전에서만)
  el.bossBar.classList.toggle("show", inBoss);
  el.bossFill.style.width = game.bossHpRatio * 100 + "%";
}

// 결과 화면. result는 run.js의 finishRun이 만든 요약,
// saved는 record.js의 saveRun이 돌려준 것({ records 전체 기록, unlockedNow 이번에 해금된 캐릭터들 })입니다
export function showResult(result, saved) {
  const character = CONFIG.characters[result.character];
  setText(el.resultTitle, result.win ? "보스 처치!" : "실패");
  el.resultTitle.classList.toggle("win", result.win);

  const lines = [];
  if (result.win) {
    lines.push("남은 시간 " + result.timeLeft.toFixed(1) + "초");
  } else {
    lines.push("보스 체력을 " + result.bossDamagePct + "% 깎았습니다");
  }
  lines.push(character.name + " · " + result.floor + "층 도달 · Lv." + result.level + " · [" + result.gradeName + "] 무기 · 공격력 " + result.damage);
  lines.push("기지에서 고른 선택지 " + result.perkCount + "개 · 무적 구르기로 피한 횟수 " + result.dodges + "번");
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
    character.name + " 기록: " + record.runs + "판 중 " + record.clears + "번 처치 · 최고 " + record.bestFloor + "층 · 보스에게 준 최대 피해 " + record.bestBossDamagePct + "%"
  );
  el.result.classList.add("show");
}

export function hideResult() {
  el.result.classList.remove("show");
}
