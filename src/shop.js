import { CONFIG } from "./config.js";
import { game } from "./state.js";
import { getDamage, getAttackInterval, getRollCooldown } from "./progress.js";
import { openPicker, refreshPicker, closePicker, resetPicker, pickerOpen } from "./perkpick.js";

// ─────────────────────────────────────────────
// 상인(정비소의 시설. 디렉터, 2026-11-24. 그전에는 "파밍 후 로비"의 시설, 더 전에는 방 위에 뜨는 "기지" 화면): 탑에서 번 돈으로 퍼크를 더 고르는 창
//
// 창을 열면 무작위 선택지 3개가 퍼크 카드로 나와 있습니다. 하나를 고르면 돈(CONFIG.base.drawPrice)을 쓰고,
// 다음 3개가 바로 이어서 나옵니다. 돈이 한 번 고를 값보다 적어질 때까지 반복합니다. 따로 "뽑기" 버튼을 누르지 않습니다.
// (돈은 고를 때 씁니다. 나온 3개가 마음에 안 들면 고르지 않고 창을 닫아도 돈은 그대로입니다)
// 나와 있는 3개는 창을 닫았다 열어도 그대로입니다(닫았다 여는 것으로 공짜로 다시 뽑을 수 없게). 새 판을 시작할 때만 비웁니다(resetShop).
//
// 창의 화면, 카드의 연출, 클릭, 리롤은 perkpick.js에 있습니다(탑의 전투 방 보상과 같은 창을 같이 씁니다. 2026-11-24에 이 파일에서 꺼냈습니다).
// 이 파일은 상인의 값(가격, 글)만 정해서 그 창을 엽니다. 창을 여는 것은 lobby.js(상인 시설)이고, 보스 도전은 이 창이 아니라 정비소의 대문에서 합니다.
// (무기 강화석의 사용·판매 줄은 2026-11-24에 강화석과 같이 없앴습니다)
// ─────────────────────────────────────────────
const cfg = CONFIG.base;

// 카드 아래의 요약과 안내: 보스전을 시작할 때의 값들
function footHtml() {
  const bossTime = Math.floor(game.time);   // 시계에 남은 시간 = 보스전을 시작하는 시간(시계는 정비소에서 멈춰 있습니다)
  return '<p class="summary">보스전: 남은 시간 ' + bossTime + "초 · 공격력 " + getDamage() +
    " · 공격 간격 " + getAttackInterval().toFixed(2) + "초 · 구르기 쿨타임 " + getRollCooldown().toFixed(2) + "초" +
    " · 맞으면 -" + CONFIG.boss.hitPenalty + "초 · 보스 체력 " + CONFIG.boss.hp + "</p>" +
    '<p class="note">보스 도전은 정비소의 대문에서 합니다 · 남은 돈은 다음 판으로 이어지지 않습니다</p>';
}

// 상인 창을 엽니다. onDone은 "닫기"를 눌렀을 때 부를 함수입니다(lobby.js가 캐릭터를 다시 움직이게 합니다).
// 나와 있던 선택지가 있으면 그대로 보여 주고(등장 연출 없이), 없으면(처음 열었거나 돈이 모자라서 못 내놨으면) 새로 내놓습니다
export function openShop(onDone) {
  openPicker({
    key: "shop", price: cfg.drawPrice, repeat: true, closable: true, fresh: false,
    title: "상인",
    lead: function () { return "하나를 고르면 돈 " + cfg.drawPrice + "을 씁니다 (앞으로 " + Math.floor(game.money / cfg.drawPrice) + "번 고를 수 있음)"; },
    empty: "돈이 부족해서 더 고를 수 없습니다 (한 번에 돈 " + cfg.drawPrice + ")",
    foot: footHtml,
    onClose: onDone,
  });
}

// 상인 창이 열려 있으면 지금 값으로 다시 그립니다(개발자 모드가 돈이나 리롤권을 바꿨을 때)
export function refreshShop() {
  if (pickerOpen() === "shop") refreshPicker();
}

// 상인 창을 닫습니다(로비를 떠날 때. 나와 있던 3개는 그대로 남습니다)
export function closeShop() {
  if (pickerOpen() === "shop") closePicker();
}

// 새 판을 시작할 때: 나와 있던 선택지를 비웁니다(탑의 보상 창도 같이)
export function resetShop() {
  resetPicker();
}

// 도구용(화면을 찍는 스크립트): 열려 있는 창의 선택지를 정해 준 것으로 바꿉니다(perkpick.js의 것을 그대로 내보냅니다)
export { debugOffer } from "./perkpick.js";
