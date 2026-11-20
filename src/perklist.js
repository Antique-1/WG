import { CONFIG } from "./config.js";
import { game } from "./state.js";
import { perkById, conditionText, describePerk, familyCount } from "./perk.js";
import { getWeaponStage, getLevel } from "./progress.js";
import { hudShown, stepToward } from "./hudlayout.js";

// ─────────────────────────────────────────────
// 선택지 목록(디렉터, 2026-11-20): 기지(쇼핑) 화면의 왼쪽 아래. 지금까지 고른 선택지를 계열별로 한 줄씩 보여 줍니다.
// 파밍 중에는 캐릭터가 강해지지 않으므로 이 정보는 기지에서만 필요합니다. 그래서 같은 자리를 싸우는 동안에는 조작 안내(hints.js)가 씁니다.
//
//   강화 줄      무기 단계와 레벨(계열이 없는 "무기 강화", "레벨 업" 카드)
//   계열 줄 넷   계열 이름 + 세트 진행도("연타 2/3") + 가진 선택지의 아이콘. 세트를 다 모은 줄은 금색 테두리
//   아이콘       마우스를 올리면 그 선택지의 조건과 효과가 뜹니다
//   새로 얻으면  그 줄이 금색으로 짧게 빛나고 진행도 숫자가 커졌다 돌아옵니다
//
// 이 파일은 game.perks를 읽어서 그리기만 합니다(기지의 뽑기 화면과 버튼은 shop.js, 뽑기 규칙은 perk.js).
// 무엇이 바뀌었는지는 매 프레임 "지금 가진 것"을 글로 만들어 앞 프레임과 견줘서 알아냅니다. 그래서 shop.js는 이 파일을 모릅니다.
// 아이콘은 계열별 임시 도형 + 선택지 이름의 첫 글자입니다. CONFIG.hud.perkList의 perkImages에 그림 경로를 적으면 그 그림으로 바뀝니다
// ─────────────────────────────────────────────

const cfg = CONFIG.hud.perkList;
const base = CONFIG.base;
const listEl = document.getElementById("perkList");
const tipEl = document.getElementById("perkTip");

// 계열별 임시 도형(24 × 24). 채우는 색은 계열 색, 테두리는 등급 색입니다
const SHAPES = {
  combo: '<circle cx="12" cy="12" r="10"',                       // 연타: 원
  heavy: '<polygon points="12,1.5 22.5,12 12,22.5 1.5,12"',      // 강타: 마름모
  evade: '<polygon points="12,2 22.5,21 1.5,21"',                // 회피: 세모
  grit: '<polygon points="12,1.5 21.5,6.5 21.5,17.5 12,22.5 2.5,17.5 2.5,6.5"',   // 집념: 육각형
};

function iconHtml(perk, owned) {
  const image = cfg.perkImages[perk.id];
  let html;
  if (image) {
    html = '<img src="' + image + '" alt="">';
  } else {
    const fill = base.families[perk.family].color;
    const stroke = base.rarities[owned.rarity].color;
    html = '<svg viewBox="0 0 24 24">' + SHAPES[perk.family] + ' fill="' + fill + '" fill-opacity="0.8" stroke="' + stroke + '" stroke-width="2"/></svg>' +
      '<span class="perkLetter">' + perk.name.charAt(0) + "</span>";
  }
  // "항상" 선택지를 여러 번 골랐으면 고른 횟수를 작게 적습니다
  if (owned.picks > 1) html += '<span class="perkPicks">×' + owned.picks + "</span>";
  return html;
}

// 마우스를 올렸을 때 뜨는 설명: 이름, 등급, 조건과 효과
function tipHtml(perk, owned) {
  const rarity = base.rarities[owned.rarity];
  // "항상" 선택지는 고를 때마다 더해지므로 합친 수치를, 조건이 붙은 선택지는 가진 등급의 수치를 보여 줍니다
  const text = perk.when === "always"
    ? conditionText(perk) + ": " + perk.text.replace("{v}", owned.total) + (owned.picks > 1 ? " (" + owned.picks + "번 고른 합)" : "")
    : describePerk(perk, owned.rarity);
  return '<b>' + perk.name + '</b> <span style="color:' + rarity.color + '">[' + rarity.name + "]</span><br>" + text;
}

function showTip(target, html) {
  tipEl.innerHTML = html;
  tipEl.style.display = "block";
  // 아이콘의 위쪽에, 화면 밖으로 나가지 않게 놓습니다
  const r = target.getBoundingClientRect();
  const t = tipEl.getBoundingClientRect();
  const x = Math.max(4, Math.min(window.innerWidth - t.width - 4, r.left));
  const y = Math.max(4, r.top - t.height - 6);
  tipEl.style.transform = "translate(" + x + "px, " + y + "px)";
}

function hideTip() {
  tipEl.style.display = "none";
}

// 줄 하나를 만듭니다. key는 계열 이름("upgrade"는 강화 줄)
function addRow(key, label, color, progress, done, empty) {
  const row = document.createElement("div");
  row.className = "perkRow" + (done ? " done" : "") + (empty ? " empty" : "");
  row.dataset.key = key;
  const name = document.createElement("span");
  name.className = "perkFamily";
  name.style.color = color;
  name.textContent = label;
  const count = document.createElement("span");
  count.className = "perkProgress";
  count.textContent = progress;
  const icons = document.createElement("span");
  icons.className = "perkIcons";
  const glow = document.createElement("span");
  glow.className = "perkRowGlow";
  row.appendChild(name);
  row.appendChild(count);
  row.appendChild(icons);
  row.appendChild(glow);
  listEl.appendChild(row);
  return { row: row, name: name, icons: icons };
}

// 목록을 지금 가진 것으로 통째로 다시 만듭니다(선택지를 고를 때만 불리므로 가볍습니다)
function rebuild() {
  hideTip();
  listEl.innerHTML = "";
  // 강화 줄: 무기 단계와 레벨
  const upgrade = addRow("upgrade", "강화", "", "", false, false);
  upgrade.name.classList.add("upgrade");
  upgrade.icons.textContent = "무기 " + getWeaponStage() + "/" + CONFIG.weapon.maxStage + "단계 · Lv." + getLevel();
  upgrade.icons.classList.add("text");

  for (const key in base.families) {
    const family = base.families[key];
    const count = familyCount(key);
    const need = base.familyBonusCount;
    const done = count >= need;
    const made = addRow(key, family.name, family.color, Math.min(count, need) + "/" + need, done, count === 0);
    // 계열 이름에 마우스를 올리면 그 계열의 세트 보너스를 알려 줍니다
    const bonusTip = "<b>" + family.name + " 세트 보너스</b> (" + need + "개)" + (done ? ' <span class="tipDone">완성</span>' : "") + "<br>" + family.bonus;
    made.name.addEventListener("mouseenter", function () { showTip(made.name, bonusTip); });
    made.name.addEventListener("mouseleave", hideTip);
    for (const id in game.perks) {
      const perk = perkById(id);
      if (perk.family !== key) continue;
      const owned = game.perks[id];
      const icon = document.createElement("span");
      icon.className = "perkIcon";
      icon.innerHTML = iconHtml(perk, owned);
      const html = tipHtml(perk, owned);
      icon.addEventListener("mouseenter", function () { showTip(icon, html); });
      icon.addEventListener("mouseleave", hideTip);
      made.icons.appendChild(icon);
    }
  }
}

// 줄마다 "지금 가진 것"을 글로. 앞 프레임과 다르면 그 줄에 새로 얻은 것이 있다는 뜻입니다
function signatures() {
  const result = { upgrade: "" };
  for (const key in base.families) result[key] = "";
  for (const id in game.perks) {
    const perk = perkById(id);
    const owned = game.perks[id];
    result[perk.family || "upgrade"] += id + ":" + owned.rarity + ":" + owned.picks + ":" + owned.total + ",";
  }
  return result;
}

// 새로 얻은 줄의 연출: 줄이 금색으로 짧게 빛나고 진행도 숫자가 커졌다 돌아옵니다
function celebrate(key) {
  const row = listEl.querySelector('.perkRow[data-key="' + key + '"]');
  if (!row) return;
  row.querySelector(".perkRowGlow").animate([{ opacity: 0.85 }, { opacity: 0 }], { duration: cfg.glowTime * 1000, easing: "ease-out" });
  row.querySelector(".perkProgress").animate(
    [{ transform: "scale(1)" }, { transform: "scale(" + cfg.punchScale + ")" }, { transform: "scale(1)" }],
    { duration: cfg.punchTime * 1000, easing: "ease-out" }
  );
}

let alpha = 0;          // 단계에 따른 나타남(0 숨김 ~ 1 보임)
let wasShown = false;
let last = null;        // 앞 프레임의 signatures()

// 매 프레임 호출(rawDt: 실제로 흐른 시간)
export function updatePerkList(rawDt) {
  const shown = hudShown("perkList");
  const before = alpha;
  alpha = stepToward(alpha, shown ? 1 : 0, rawDt / CONFIG.hud.phaseFadeTime);
  if (alpha !== before) {
    listEl.style.opacity = String(alpha);
    listEl.style.display = alpha > 0 ? "flex" : "none";   // 다 사라지면 마우스도 받지 않게 치웁니다
  }

  if (shown) {
    const now = signatures();
    if (!wasShown) {
      // 기지에 막 들어온 순간: 연출 없이 지금 상태로 그립니다
      rebuild();
    } else {
      const changed = [];
      for (const key in now) if (now[key] !== last[key]) changed.push(key);
      if (changed.length > 0) {
        rebuild();
        for (const key of changed) celebrate(key);
      }
    }
    last = now;
  } else if (wasShown) {
    hideTip();
  }
  wasShown = shown;
}
