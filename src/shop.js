import { CONFIG } from "./config.js";
import { game } from "./state.js";
import { getDamage, getAttackInterval, getRollCooldown } from "./progress.js";
import { openPicker, refreshPicker, closePicker, resetPicker, pickerOpen } from "./perkpick.js";

// ─────────────────────────────────────────────
// 상인(정비소의 시설): 시계에 남은 시간으로 퍼크를 더 고르는 창
// (디렉터, 2026-11-27. B-1단계: 화폐는 시간 하나입니다. 그전에는 탑에서 번 돈으로 샀습니다. 정비소의 나머지 상점은 B-2단계에서 넣습니다)
//
// 창을 열면 무작위 선택지 3개가 퍼크 카드로 나와 있습니다. 하나를 고르면 시간(CONFIG.base.drawTime초)이 그 순간 시계에서 빠지고,
// 다음 3개가 바로 이어서 나옵니다. 쓰고 나서도 시간이 남아야 고를 수 있습니다(남은 시간이 drawTime 이하면 더 못 삽니다).
// 여기서 쓴 시간만큼 보스전이 짧아집니다. 시간은 고를 때 씁니다: 나온 3개가 마음에 안 들면 고르지 않고 창을 닫아도 시간은 그대로입니다.
// 나와 있는 3개는 창을 닫았다 열어도 그대로입니다(닫았다 여는 것으로 공짜로 다시 뽑을 수 없게). 새 판을 시작할 때만 비웁니다(resetShop).
//
// 창의 화면, 카드의 연출, 클릭은 perkpick.js에 있습니다(탑의 레벨업·엘리트 3택과 같은 창을 같이 씁니다).
// 이 파일은 상인의 값(가격, 글)만 정해서 그 창을 엽니다. 창을 여는 것은 lobby.js(상인 시설)이고, 보스 도전은 이 창이 아니라 정비소의 대문에서 합니다
// ─────────────────────────────────────────────
const cfg = CONFIG.base;

// 지금 남은 시간으로 앞으로 몇 번 고를 수 있는지(고르고 나서도 시간이 남아야 하므로 딱 떨어지는 마지막 한 번은 못 삽니다)
function picksLeft() {
  return Math.max(0, Math.ceil(game.time / cfg.drawTime) - 1);
}

// 카드 아래의 요약과 안내: 보스전을 시작할 때의 값들
function footHtml() {
  const bossTime = Math.floor(game.time);   // 시계에 남은 시간 = 보스전을 시작하는 시간(시계는 정비소에서 멈춰 있습니다)
  return '<p class="summary">보스전: 남은 시간 ' + bossTime + "초 · 공격력 " + getDamage() +
    " · 공격 간격 " + getAttackInterval().toFixed(2) + "초 · 구르기 쿨타임 " + getRollCooldown().toFixed(2) + "초" +
    " · 맞으면 -" + CONFIG.boss.hitPenalty + "초 · 보스 체력 " + CONFIG.boss.hp + "</p>" +
    '<p class="note">보스 도전은 정비소의 대문에서 합니다 · 여기서 쓴 시간만큼 보스전이 짧아집니다</p>';
}

// 상인 창을 엽니다. onDone은 "닫기"를 눌렀을 때 부를 함수입니다(lobby.js가 캐릭터를 다시 움직이게 합니다).
// 나와 있던 선택지가 있으면 그대로 보여 주고(등장 연출 없이), 없으면(처음 열었거나 시간이 모자라서 못 내놨으면) 새로 내놓습니다
export function openShop(onDone) {
  openPicker({
    key: "shop", price: cfg.drawTime, repeat: true, closable: true, fresh: false,
    title: "상인",
    lead: function () { return "하나를 고르면 시간 " + cfg.drawTime + "초를 씁니다 (앞으로 " + picksLeft() + "번 고를 수 있음)"; },
    empty: "시간이 부족해서 더 고를 수 없습니다 (한 번에 " + cfg.drawTime + "초. 쓰고 나서도 시간이 남아야 합니다)",
    foot: footHtml,
    onPick: function () { game.shopPicks += 1; },
    onClose: onDone,
  });
}

// 상인 창이 열려 있으면 지금 값으로 다시 그립니다(개발자 모드가 남은 시간을 바꿨을 때)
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
