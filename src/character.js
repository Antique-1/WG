import { CONFIG } from "./config.js";
import { hexToCss } from "./utils.js";
import { loadRecords, saveSelected, usable } from "./record.js";

// ─────────────────────────────────────────────
// 캐릭터 교체 창(로비의 시설. 디렉터, 2026-11-22. 그전에는 판을 시작하기 전에 뜨는 캐릭터 선택 화면이었습니다)
// 이번 판에 쓸 캐릭터를 고릅니다(지금은 CONFIG.unlockAllCharacters로 전부 열려 있습니다). 탑에 들어가기 전(시작 로비)에만 열 수 있습니다.
// 캐릭터의 수치와 해금 조건은 CONFIG.characters에, 해금 여부와 기록은 record.js(브라우저 저장소)에 있습니다.
// 이 파일은 화면과 버튼만 맡습니다. 창을 여는 것과 고른 뒤의 처리(캐릭터의 겉모습 바꾸기)는 lobby.js가 합니다
// ─────────────────────────────────────────────
const selectEl = document.getElementById("select");

// 자물쇠 그림(배포판에서 잠긴 캐릭터의 카드. 선의 색은 놓인 자리의 글자색을 따라갑니다)
const LOCK_SVG = '<svg class="lockIcon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V8a5 5 0 0 1 10 0v3" fill="none" stroke="currentColor" stroke-width="2"/>' +
                 '<rect x="5" y="11" width="14" height="10" fill="currentColor"/></svg>';

// 캐릭터 한 명의 카드 HTML. 쓸 수 없는 캐릭터는 누를 수 없습니다: 해금 전이면 해금 조건을, 배포판에서 잠긴 캐릭터(모델이 아직 없음. record.js의 locked)면
// 자물쇠와 "준비 중"을 보여 주고 카드를 어둡게 합니다(디렉터, 2026-12-10)
function cardHtml(id, records) {
  const c = CONFIG.characters[id];
  const locked = records.locked[id] === true;
  const unlocked = records.unlocked[id] && !locked;
  const record = records.characters[id];
  const color = hexToCss(c.color);
  const damage = Math.round(CONFIG.weapon.baseDamage * c.damageMult);

  let html = '<button class="card character' + (id === records.selected ? " selected" : "") + (locked ? " locked" : "") + '" data-id="' + id + '"';
  html += ' style="border-color:' + color + '"' + (unlocked ? "" : " disabled") + ">";
  html += "<strong>" + c.name + (locked ? LOCK_SVG : "") + "</strong>";
  html += '<span class="family" style="color:' + color + '">' + c.desc + "</span>";
  html += '<span class="desc">공격 거리 ' + c.attackRange + "칸 · 각도 " + c.attackArcDeg + "도<br>" +
          (c.burst ? c.burst.hits + "연타 · 평균 간격 " : "간격 ") + c.attackCooldown + "초 · 한 대 " + damage + "<br>" +
          "구르기 쿨타임 " + c.rollCooldown + "초</span>";
  if (unlocked) {
    html += '<span class="own">' + record.runs + "판 · 보스 처치 " + record.clears + "번<br>" +
            "최고 " + record.bestFloor + "층 · 보스 최대 피해 " + record.bestBossDamagePct + "%</span>";
  } else if (locked) {
    html += '<span class="own lock">잠김 · ' + CONFIG.characterLock.text + "</span>";
  } else {
    html += '<span class="own lock">잠김<br>해금: ' + c.unlock.text + "</span>";
  }
  html += "</button>";
  return html;
}

// 캐릭터 교체 창을 엽니다. onPick은 캐릭터를 골랐을 때 부를 함수이고, 고른 캐릭터의 id를 넘겨줍니다.
//   options.title    창의 제목 / options.note  아래쪽의 안내 문구
//   options.onClose  고르지 않고 닫았을 때 부를 함수. 주면 "닫기" 버튼이 생깁니다
export function openCharacterSelect(onPick, options = {}) {
  const records = loadRecords();

  let html = "";
  html += "<h1>" + (options.title || "캐릭터 선택") + "</h1>";
  html += "<p>쉬지 않고 때릴 때의 초당 피해는 네 캐릭터가 비슷합니다. 공격하는 모양이 다릅니다</p>";
  html += '<div class="items">';
  for (const id in CONFIG.characters) html += cardHtml(id, records);
  html += "</div>";
  if (options.onClose) html += '<button class="primary" id="selectClose">닫기</button>';
  html += '<p class="note">' + (options.note || "캐릭터를 누르면 그 캐릭터로 바꿉니다") + "</p>";
  selectEl.innerHTML = '<div class="winSlab">' + html + "</div>";   // 창의 석판(ui/winlook.css)

  for (const button of selectEl.querySelectorAll(".card")) {
    button.addEventListener("click", function () {
      const id = button.dataset.id;
      if (!usable(records, id)) return;   // 잠긴 카드는 disabled라 눌리지 않지만, 한 번 더 막습니다
      saveSelected(id);
      selectEl.classList.remove("show");
      // (효과음 자리) 캐릭터를 골랐을 때
      onPick(id);
    });
  }
  if (options.onClose) {
    document.getElementById("selectClose").addEventListener("click", function () {
      selectEl.classList.remove("show");
      options.onClose();
    });
  }
  selectEl.classList.add("show");
}

export function closeCharacterSelect() {
  selectEl.classList.remove("show");
}
