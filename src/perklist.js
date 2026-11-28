import { CONFIG } from "./config.js";
import { game } from "./state.js";
import { perkById, perkEffect, plainEffect, familyProgress } from "./perk.js";
import { hudRects, hudShown, actorsOver, stepToward } from "./hudlayout.js";
import { familyIconHtml } from "./ui/icons.js";
import { pipsHtml } from "./ui/perkcard.js";
import { igniteKeyframes } from "./ui/ignite.js";
import { showTip, hideTip } from "./ui/tip.js";

// 세트 단계를 달성한 줄의 테두리가 금색으로 깜빡이며 켜지는 곡선(점등 문법. 퍼크 카드의 네온과 같은 박자. 스타일은 index.html의 .perkRow.ignite)
igniteKeyframes("perkRowIgnite", function (value) { return "border-color: color-mix(in srgb, var(--gold) " + Math.round(value * 100) + "%, transparent)"; });

// ─────────────────────────────────────────────
// 퍼크 목록(디렉터, 2026-11-20. 2026-11-24에 쓰임새가 바뀜): 화면 왼쪽 아래. 지금까지 얻은 퍼크를 계열별로 한 줄씩 보여 줍니다.
// **로비, 탑, 보스전 어디서나 보입니다**(탑을 오르며 방마다 퍼크를 얻으므로 등반 중에도 항상. 그전에는 로비에서만 보였고 싸우는 동안에는 그 자리를 조작 안내가 썼습니다).
// 퍼크 3택 창과 상인 창 위에도 보입니다(고르면서 세트 진행도를 볼 수 있게).
//
//   계열 줄 넷   계열 아이콘 + 계열 이름 + 세트 진행도("연타 2/3", 3개를 넘으면 "4/6", 6에서 멈춤) + 가진 퍼크의 아이콘.
//                세트 단계를 하나라도 연 줄은 금색 테두리, 끝까지(6개) 연 줄은 숫자도 금색
//                (그 위에 있던 "강화 줄"(무기 단계, 레벨)은 2026-11-24에 레벨·무기 단계와 같이 없앴습니다)
//   아이콘       마우스를 올리면 그 퍼크의 조건과 효과가 뜹니다
//   새로 얻으면  그 줄이 금색으로 짧게 빛나고 진행도 숫자가 커졌다 돌아옵니다(세트 단계를 달성했으면 테두리가 점등)
//   싸우는 동안  조금 차분하게(CONFIG.hud.perkList.fightOpacity), 캐릭터나 몹이 뒤에 오면 더 흐리게(가림 페이드. 조작 안내와 같은 처리)
//
// 이 파일은 game.perks를 읽어서 그리기만 합니다(퍼크 3택 창은 perkpick.js, 뽑기 규칙은 perk.js).
// 무엇이 바뀌었는지는 매 프레임 "지금 가진 것"을 글로 만들어 앞 프레임과 견줘서 알아냅니다. 그래서 perkpick.js는 이 파일을 모릅니다.
// 퍼크 아이콘은 임시 네모 칸 + 이름의 첫 글자입니다. CONFIG.hud.perkList의 perkImages에 그림 경로를 적으면 그 그림으로 바뀝니다.
// 계열은 색 없이 줄 맨 앞의 무채색 아이콘으로만 구분합니다(src/ui/icons.js)
// ─────────────────────────────────────────────

const cfg = CONFIG.hud.perkList;
const base = CONFIG.base;
const listEl = document.getElementById("perkList");

// 선택지의 임시 아이콘(24 × 24): 어두운 네모 칸 + 등급 색 테두리 + 이름의 첫 글자.
// 계열은 색이나 칸의 모양으로 알리지 않습니다(디렉터, 2026-11-22: 계열 색 폐지). 계열은 줄 맨 앞의 계열 아이콘(src/ui/icons.js)이 알립니다.
// 그전에는 계열마다 칸의 모양(원, 마름모, 세모, 육각형)과 채우는 색이 달랐습니다
const TILE_FILL = "#0a0c12";   // 칸의 바탕: 외곽선과 같은 중립의 어두운 색(CONFIG.outline.color)

function iconHtml(perk, owned) {
  const image = cfg.perkImages[perk.id];
  let html;
  if (image) {
    html = '<img src="' + image + '" alt="">';
  } else {
    const stroke = base.rarities[owned.rarity].css;
    html = '<svg viewBox="0 0 24 24"><rect x="2" y="2" width="20" height="20" fill="' + TILE_FILL + '" fill-opacity="0.8" stroke="' + stroke + '" stroke-width="2"/></svg>' +
      '<span class="perkLetter">' + (perk.letter || perk.name.charAt(0)) + "</span>";   // 이름의 첫 글자가 겹치는 퍼크는 letter를 따로 적어 둡니다(config.js)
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
    ? plainEffect(perkEffect(perk, owned.total)) + (owned.picks > 1 ? " (" + owned.picks + "번 고른 합)" : "")
    : plainEffect(perkEffect(perk, perk.values[owned.rarity]));
  return '<b>' + perk.name + '</b> <span style="color:' + rarity.css + '">[' + rarity.name + "]</span><br>" + text;
}

// 줄 하나를 만듭니다. key는 계열 이름. 이름 앞에 무채색 계열 아이콘이 붙습니다
function addRow(key, label, progress, done, empty) {
  const row = document.createElement("div");
  row.className = "perkRow" + (done ? " done" : "") + (empty ? " empty" : "");
  row.dataset.key = key;
  const name = document.createElement("span");
  name.className = "perkFamily";
  name.innerHTML = familyIconHtml(key) + label;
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
  for (const key in base.families) {
    const family = base.families[key];
    // 세트 진행도: 분모는 다음 단계의 개수(3 또는 6)이고 6에서 멈춥니다. 예: 2/3, 4/6, 6/6
    const progress = familyProgress(key);
    const made = addRow(key, family.name, progress.count + "/" + progress.need, progress.tier > 0, progress.count === 0);
    if (progress.full) made.row.classList.add("full");
    // 세트 진행도: 퍼크 카드와 같은 그림(칸 6개를 3개씩 두 묶음 + "가진 개수/다음 단계")
    const progressEl = made.row.querySelector(".perkProgress");
    if (progressEl) progressEl.innerHTML = pipsHtml(progress.count, -1, false);
    // 계열 이름에 마우스를 올리면 그 계열의 세트 보너스를 단계마다 한 줄씩 알려 줍니다(연 단계는 밝게 + "달성")
    let bonusTip = "<b>" + family.name + " 세트 보너스</b>";
    family.tiers.forEach(function (tier, index) {
      const got = index < progress.tier;
      bonusTip += '<span class="tipTier' + (got ? " got" : "") + '">' + tier.count + "개: " + plainEffect(tier.bonus) +
        (got ? ' <span class="tipDone">달성</span>' : "") + "</span>";
    });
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

// 줄마다 "지금 가진 것"을 글로. 앞 프레임과 다르면 그 줄에 바뀐 것이 있다는 뜻입니다(얻음, 등급이 오름, 정비소에서 버림)
function signatures() {
  const result = {};
  for (const key in base.families) result[key] = "";
  for (const id in game.perks) {
    const perk = perkById(id);
    const owned = game.perks[id];
    result[perk.family] += id + ":" + owned.rarity + ":" + owned.picks + ":" + owned.total + ",";
  }
  return result;
}

// 계열마다 지금 열린 세트 단계의 수(0, 1, 2). 앞 프레임보다 늘었으면 세트 단계를 방금 달성한 것입니다
function tiersNow() {
  const result = {};
  for (const key in base.families) result[key] = familyProgress(key).tier;
  return result;
}

// 계열마다 지금 가진 개수(고른 횟수의 합). 앞 프레임보다 줄었으면 정비소에서 버린 것입니다
function countsNow() {
  const result = {};
  for (const key in base.families) result[key] = 0;
  for (const id in game.perks) result[perkById(id).family] += game.perks[id].picks;
  return result;
}

// 새로 얻은 줄의 연출: 진행도 숫자가 커졌다 돌아오고,
//   세트 단계(3 / 6)를 방금 달성했으면(tierUp) 줄의 테두리가 금색으로 깜빡이며 켜집니다(점등 문법: "얻었다"의 신호. 디렉터, 2026-11-23)
//   아니면 줄이 금색으로 짧게 빛납니다
function celebrate(key, tierUp) {
  const row = listEl.querySelector('.perkRow[data-key="' + key + '"]');
  if (!row) return;
  if (tierUp) {
    row.classList.add("ignite");
    // (효과음 자리) 점등 시작: 세트 단계를 달성했을 때
  } else {
    row.querySelector(".perkRowGlow").animate([{ opacity: 0.85 }, { opacity: 0 }], { duration: cfg.glowTime * 1000, easing: "ease-out" });
  }
  row.querySelector(".perkProgress").animate(
    [{ transform: "scale(1)" }, { transform: "scale(" + cfg.punchScale + ")" }, { transform: "scale(1)" }],
    { duration: cfg.punchTime * 1000, easing: "ease-out" }
  );
}

let alpha = 0;          // 단계에 따른 나타남(0 숨김 ~ 1 보임)
let coverAlpha = 1;     // 싸우는 동안의 불투명도(평소 fightOpacity ~ 가려질 때 fadeOpacity). 로비 맵에서는 1
let shownOpacity = -1;  // 화면에 넣어 둔 불투명도(바뀔 때만 다시 넣습니다)
let wasShown = false;
let last = null;        // 앞 프레임의 signatures()
let lastTiers = {};     // 앞 프레임의 tiersNow()
let lastCounts = {};    // 앞 프레임의 countsNow()

// 매 프레임 호출(rawDt: 실제로 흐른 시간. playerPosition: 캐릭터의 자리)
export function updatePerkList(rawDt, playerPosition) {
  const shown = hudShown("perkList");
  alpha = stepToward(alpha, shown ? 1 : 0, rawDt / CONFIG.hud.phaseFadeTime);

  // 싸우는 동안(탑, 보스전): 조금 차분하게 두고, 캐릭터나 몹이 화면에서 이 목록 자리에 오면 더 흐리게 합니다.
  // 창(퍼크 3택, 제단)이 떠 있는 동안과 로비 맵에서는 또렷하게(1) 보입니다: 그때는 목록을 읽는 때입니다
  const fighting = (game.phase === "farming" || game.phase === "boss") && !game.paused;
  let target = 1;
  if (fighting) target = actorsOver(hudRects.perksFade, playerPosition) ? cfg.fadeOpacity : cfg.fightOpacity;
  coverAlpha = stepToward(coverAlpha, target, (1 - cfg.fadeOpacity) / cfg.fadeTime * rawDt);

  const opacity = alpha * coverAlpha;
  if (opacity !== shownOpacity) {
    shownOpacity = opacity;
    listEl.style.opacity = String(opacity);
    listEl.style.display = alpha > 0 ? "flex" : "none";   // 다 사라지면 마우스도 받지 않게 치웁니다
  }

  if (shown) {
    const now = signatures();
    if (!wasShown) {
      // 목록이 막 나타난 순간(게임을 켰을 때, 결과 화면에서 새 판으로): 연출 없이 지금 상태로 그립니다
      rebuild();
    } else {
      const changed = [];
      for (const key in now) if (now[key] !== last[key]) changed.push(key);
      if (changed.length > 0) {
        const tiers = tiersNow();
        const counts = countsNow();
        rebuild();
        // 얻었거나 등급이 올랐을 때만 연출을 냅니다. 정비소에서 버려서 개수가 줄어든 줄은 조용히 다시 그리기만 합니다(금색 빛은 "얻었다"의 신호라서)
        for (const key of changed) {
          if (counts[key] >= (lastCounts[key] || 0)) celebrate(key, tiers[key] > (lastTiers[key] || 0));
        }
      }
    }
    last = now;
    lastTiers = tiersNow();
    lastCounts = countsNow();
  } else if (wasShown) {
    hideTip();
  }
  wasShown = shown;
}
