import { CONFIG } from "./config.js";
import { hexToCss } from "./utils.js";
import { loadRecords, saveSelected } from "./record.js";

// ─────────────────────────────────────────────
// 캐릭터 선택 화면: 판을 시작하기 전에 캐릭터를 고릅니다
// 캐릭터의 수치와 해금 조건은 CONFIG.characters에, 해금 여부와 기록은 record.js(브라우저 저장소)에 있습니다.
// 이 파일은 화면과 버튼만 맡습니다. 고른 뒤에 판을 시작하는 일은 run.js가 합니다
// ─────────────────────────────────────────────
const selectEl = document.getElementById("select");

// 캐릭터 한 명의 카드 HTML. 잠긴 캐릭터는 누를 수 없고 해금 조건을 보여 줍니다
function cardHtml(id, records) {
  const c = CONFIG.characters[id];
  const unlocked = records.unlocked[id];
  const record = records.characters[id];
  const color = hexToCss(c.color);
  const damage = Math.round(CONFIG.equipment.baseDamage * c.damageMult);

  let html = '<button class="card character' + (id === records.selected ? " selected" : "") + '" data-id="' + id + '"';
  html += ' style="border-color:' + color + '"' + (unlocked ? "" : " disabled") + ">";
  html += "<strong>" + c.name + "</strong>";
  html += '<span class="family" style="color:' + color + '">' + c.desc + "</span>";
  html += '<span class="desc">공격 거리 ' + c.attackRange + "칸 · 각도 " + c.attackArcDeg + "도<br>" +
          "간격 " + c.attackCooldown + "초 · 한 대 " + damage + "<br>" +
          "구르기 쿨타임 " + c.rollCooldown + "초</span>";
  if (unlocked) {
    html += '<span class="own">' + record.runs + "판 · 보스 처치 " + record.clears + "번<br>" +
            "최고 " + record.bestFloor + "층 · 보스 최대 피해 " + record.bestBossDamagePct + "%</span>";
  } else {
    html += '<span class="own lock">잠김<br>해금: ' + c.unlock.text + "</span>";
  }
  html += "</button>";
  return html;
}

// 캐릭터 선택 화면을 엽니다. onPick은 캐릭터를 골랐을 때 부를 함수이고, 고른 캐릭터의 id를 넘겨줍니다
export function openCharacterSelect(onPick) {
  const records = loadRecords();

  let html = "";
  html += "<h1>캐릭터 선택</h1>";
  html += "<p>쉬지 않고 때릴 때의 초당 피해는 네 캐릭터가 비슷합니다. 공격하는 모양이 다릅니다</p>";
  html += '<div class="items">';
  for (const id in CONFIG.characters) html += cardHtml(id, records);
  html += "</div>";
  html += '<p class="note">캐릭터를 누르면 1층부터 시작합니다</p>';
  selectEl.innerHTML = html;

  for (const button of selectEl.querySelectorAll(".card")) {
    button.addEventListener("click", function () {
      const id = button.dataset.id;
      saveSelected(id);
      selectEl.classList.remove("show");
      // (효과음 자리) 캐릭터를 골랐을 때
      onPick(id);
    });
  }
  selectEl.classList.add("show");
}

export function closeCharacterSelect() {
  selectEl.classList.remove("show");
}
