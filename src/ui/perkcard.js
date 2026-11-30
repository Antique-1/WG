import { CONFIG } from "../config.js";
import { game } from "../state.js";
import { perkEffect, effectHtml, familyCount } from "../perk.js";
import { familyIconHtml, roleIconSvg } from "./icons.js";
import { igniteKeyframes, igniteStableAt } from "./ignite.js";
import "./perkcard.css";

// ─────────────────────────────────────────────
// 퍼크 카드(디렉터, 2026-11-22. 기준 시안: docs/style/perk_final_mock.html)
//
// 상인 창에서 고르는 선택지 한 장. 디자인 언어의 "의도된 예외"입니다(design_language.md 6-2):
// 깎은 모서리, 석판 질감, 두께, 홈 속의 네온을 씁니다. 직각·평면 규칙으로 고치지 않습니다.
//
// 한 장의 구성(아래에서 위로 겹칩니다)
//   석판 틀  구워 둔 그림(public/ui/stone_frame.png. tools/bake-stone.mjs)을 9-슬라이스로. 질감 필터를 실시간으로 돌리지 않습니다
//   네온     SVG 3겹: 번짐(흐림, 석판 영역으로 잘림) → 관(등급 색) → 심지(등급 색에 흰색을 섞은 색). 홈을 따라 한 바퀴 돌고 위쪽 가운데에서 뇌문 4칸
//   안쪽 면  계열 배지와 세트 진행도, 역할 마크, 이름, 효과문, 세트 보너스 상자, 등급 (신화는 배경과 글자 사이에 불씨의 층)
// 안쪽 면은 네온 빛을 받아 밝아지고, 글자는 그 뒤에 위에서 아래로 나타납니다(CONFIG.ui.perkCard.textReveal. 석판 틀은 처음부터 보입니다)
// 등급이 드물수록 연출이 큽니다: 전부 점등 + 맥동 / 전설은 뇌문 반짝임 + 금빛 스윕 / 신화는 전용 등장 연출(CONFIG.ui.mythicReveal)
// 치수는 시안과 같은 260 × 372칸이고, 스타일(perkcard.css)이 카드의 폭(--pcW)에 맞춰 통째로 키웁니다.
// 이 파일은 카드의 HTML만 만듭니다. 고르기와 건너뛰기는 perkpick.js가 맡습니다
// ─────────────────────────────────────────────

const W = 260;
const H = 372;
// 깎은 모서리의 네모 길
function chamfer(x0, y0, x1, y1, c) {
  return "M" + (x0 + c) + " " + y0 + " H" + (x1 - c) + " L" + x1 + " " + (y0 + c) + " V" + (y1 - c) + " L" + (x1 - c) + " " + y1 + " H" + (x0 + c) + " L" + x0 + " " + (y1 - c) + " V" + (y0 + c) + " Z";
}
const OUTER = chamfer(0, 0, W, H, 16);            // 석판의 바깥(깎은 모서리 16)
const INNER = chamfer(20, 34, W - 20, H - 20, 8); // 안쪽 면(깎은 모서리 8). 석판의 두께: 좌우·아래 20, 위 34
// 뇌문 4칸(위쪽 가운데에서 꺾여 올라가는 네온). tools/bake-stone.mjs의 홈과 같은 길입니다(같이 고칩니다)
const MEANDER = (function () {
  let d = "";
  for (let i = 0; i < 4; i++) {
    const x = W / 2 - 44 + i * 22;
    d += " M" + x + " 24 V10 H" + (x + 16) + " V20 H" + (x + 7) + " V15 H" + (x + 11);
  }
  return d;
})();
// 홈의 길: 석판 두께의 가운데를 한 바퀴(RING) + 뇌문
const RING = "M22 24 H" + (W - 22) + " L" + (W - 10) + " 36 V" + (H - 22) + " L" + (W - 22) + " " + (H - 10) + " H22 L10 " + (H - 22) + " V36 Z";
const GROOVE = RING + MEANDER;
// 신화 등급의 균열(석판의 금이 빨갛게 빛납니다)
const CRACKS = "M0 92 L8 98 L6 108 L14 116 L11 126 M260 210 L251 214 L254 224 L246 232 M70 350 L76 341 L86 344 L92 336 M188 0 L192 9 L188 15 L195 22 M0 260 L9 262 L12 271";

let serial = 0;   // 카드마다 다른 번호(SVG 안의 필터와 잘라 내기 영역의 이름이 겹치지 않게)

function rgba(css, alpha) {
  const n = parseInt(css.slice(1), 16);
  return "rgba(" + ((n >> 16) & 255) + ", " + ((n >> 8) & 255) + ", " + (n & 255) + ", " + alpha + ")";
}

// 네온(SVG). c 등급 색, core 심지의 색, rarity 등급 번호
function neonSvg(c, core, rarity) {
  const id = "pc" + (serial += 1);
  const legend = rarity === 2;
  const mythic = rarity === 3;
  let svg = '<svg class="pcNeon" viewBox="0 0 ' + W + " " + H + '">';
  svg += "<defs>";
  svg += '<filter id="' + id + 'b" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="3.5"/></filter>';
  svg += '<clipPath id="' + id + 'c"><path d="' + OUTER + " " + INNER + '" clip-rule="evenodd"/></clipPath>';
  if (legend) svg += '<linearGradient id="' + id + 's" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="' + core + '" stop-opacity="0"/><stop offset=".5" stop-color="' + core + '" stop-opacity=".3"/><stop offset="1" stop-color="' + core + '" stop-opacity="0"/></linearGradient>';
  svg += "</defs>";
  if (mythic) {
    // 균열: 네온이 켜지기 전에 석판의 금이 먼저 빨갛게 빛납니다
    svg += '<g class="pcCrack" clip-path="url(#' + id + 'c)"><path d="' + CRACKS + '" fill="none" stroke="' + c + '" stroke-width="5" filter="url(#' + id + 'b)" opacity=".9"/>' +
      '<path d="' + CRACKS + '" fill="none" stroke="' + core + '" stroke-width="1.4"/></g>';
  }
  // 꺼진 네온관: 켜지기 전에도 홈 안에 보이는 어두운 관(켜지면 같은 굵기의 켜진 관이 그 위를 덮습니다)
  const off = CONFIG.ui.perkCard.tubeOff;
  svg += '<path d="' + GROOVE + '" fill="none" stroke="' + off.tube + '" stroke-width="2.8" stroke-linejoin="miter" stroke-linecap="square"/>';
  svg += '<path d="' + GROOVE + '" fill="none" stroke="' + off.line + '" stroke-width="0.7" stroke-linejoin="miter" stroke-linecap="square"/>';
  // 네온 3겹: 번짐(석판 영역으로 자름) → 관 → 심지
  svg += '<g class="pcIgnite">';
  svg += '<g clip-path="url(#' + id + 'c)"><path class="pcHalo" d="' + GROOVE + '" fill="none" stroke="' + c + '" stroke-width="9" filter="url(#' + id + 'b)"/></g>';
  svg += '<path d="' + GROOVE + '" fill="none" stroke="' + c + '" stroke-width="2.8" stroke-linejoin="miter" stroke-linecap="square"/>';
  svg += '<path d="' + GROOVE + '" fill="none" stroke="' + core + '" stroke-width="1.1" stroke-linejoin="miter" stroke-linecap="square"/>';
  svg += "</g>";
  if (legend) {
    // 전설: 뇌문 반짝임 + 금빛 스윕(석판 위를 비스듬히 지나가는 빛의 띠. 석판 영역으로 자름)
    svg += '<g class="pcGlint"><path d="' + MEANDER + '" fill="none" stroke="' + c + '" stroke-width="7" filter="url(#' + id + 'b)"/><path d="' + MEANDER + '" fill="none" stroke="' + core + '" stroke-width="1.6"/></g>';
    svg += '<g clip-path="url(#' + id + 'c)"><rect class="pcSheen" x="0" y="-40" width="70" height="' + (H + 80) + '" fill="url(#' + id + 's)" transform="skewX(-18)"/></g>';
  }
  if (mythic) svg += '<path class="pcChase" d="' + RING + '" pathLength="1000" fill="none" stroke="' + core + '" stroke-width="3" stroke-linecap="round"/>';   // 홈을 따라 도는 빛 한 점. 한 바퀴의 길(RING)만 씁니다: 점선은 이어지지 않은 길마다 처음부터 다시 시작해서, 뇌문까지 넣으면 뇌문 네 칸에 빛이 붙어 있게 됩니다
  return svg + "</svg>";
}

// 세트 진행도의 계산. own 지금 가진 개수, adds 이 카드가 개수를 늘리는지(교체는 늘리지 않습니다)
//   after 고른 뒤의 개수(6에서 멈춤) / need 다음 단계(3 또는 6) / lit 숫자와 칸이 점등되는지 / reached 이 카드로 달성되는 단계(없으면 0)
function setProgress(own, adds) {
  const full = own >= 6;
  const after = full ? 6 : adds ? own + 1 : own;
  const lit = adds && !full;
  return { after: after, need: after <= 3 ? 3 : 6, lit: lit, reached: lit && (after === 3 || after === 6) ? after : 0 };
}

// 세트 진행도: 칸 6개(3개씩 두 묶음) + "고른 뒤 개수 / 다음 단계". 로비의 목록(perklist.js)도 같은 그림을 씁니다(newAt: 점등할 칸의 번호. 없으면 -1)
export function pipsHtml(count, newAt, numberLit) {
  const shown = Math.min(6, count);
  const need = Math.max(shown, newAt + 1) <= 3 ? 3 : 6;
  let html = '<span class="pcPips">';
  for (let i = 0; i < 6; i++) html += '<i class="' + (i === newAt ? "new" : i < shown ? "on" : "") + (i === 3 ? " gap" : "") + '"></i>';
  const after = newAt >= 0 ? newAt + 1 : shown;
  return html + "<b>" + (numberLit ? '<span class="nn">' + after + "</span>" : after) + "/" + need + "</b></span>";
}

// 세트 보너스 상자: 모든 계열 카드에 언제나 나옵니다. 달성한 단계는 밝게, 이 카드로 달성되는 단계는 금색, 먼 단계는 흐리게
function setBoxHtml(familyKey, own, reached) {
  const family = CONFIG.base.families[familyKey];
  let html = '<span class="pcSet pcBlk' + (reached ? " gold" : "") + '" style="--i:3"><span class="pcSetHead">' + familyIconHtml(familyKey) + "<b>세트 보너스</b></span>";
  for (const tier of family.tiers) {
    const state = own >= tier.count ? " got" : reached === tier.count ? " hit" : "";
    html += '<span class="pcTier' + state + '"><span class="tn">' + tier.count + "</span><span>" + effectHtml(tier.bonus) + "</span></span>";
  }
  return html + "</span>";
}

// 점등의 곡선은 공용 값(CONFIG.ui.ignite. ui/ignite.js)에서 만듭니다. 문, 황금 상자, 세트 달성과 박자가 같습니다.
//   pcIgnite  네온의 불투명도 = 밝기
//   pcShade   안쪽 면을 덮은 검은 막의 진하기 = --pcShade × (1 - 밝기). 네온과 같은 박자로 걷힙니다
igniteKeyframes("pcIgnite", function (value) { return "opacity: " + value; });
igniteKeyframes("pcShade", function (value) { return "opacity: calc(var(--pcShade) * " + (1 - value).toFixed(3) + ")"; });

// 등장 연출의 시간표(초). index: 카드의 차례, rarity: 등급, mode: "full" 전체 / "quick" 짧게 / "none" 없음, blocks: 순차 등장하는 블록의 수
//   igniteAt 네온이 켜지기 시작하는 때 / textAt 첫 블록이 나타나기 시작하는 때 / done 안쪽 면의 내용이 다 보이는 때
// shop.js도 이 값으로 "언제부터 클릭이 고르기인가"를 정합니다
// 모든 시간에 등장 연출의 빠르기(CONFIG.ui.perkCard.revealSpeed. 1 = 지금, 0.75 = 4분의 3의 시간)를 곱합니다(디렉터, 2026-11-29. F단계: 개발자 모드에서 후보를 바꿔 봅니다).
// 카드의 스타일 변수(perkCardHtml)도 같은 배수를 곱하므로 화면의 연출과 "클릭이 고르기가 되는 때"가 같이 줄어듭니다
export function revealTimes(index, rarity, mode, blocks) {
  const card = CONFIG.ui.perkCard;
  const text = card.textReveal;
  const k = card.revealSpeed;
  const igniteAt = (rarity === 3 ? CONFIG.ui.mythicReveal.igniteAt : index * CONFIG.ui.ignite.stagger) * k;   // 신화는 균열 → 흔들림 → 섬광 뒤에 켜집니다
  if (mode === "none") return { igniteAt: 0, textAt: 0, done: 0 };
  if (mode === "quick") return { igniteAt: igniteAt, textAt: igniteAt, done: igniteAt + text.quick * k };
  const textAt = igniteAt + igniteStableAt() * k;   // 네온이 안정된 직후
  return { igniteAt: igniteAt, textAt: textAt, done: textAt + ((Math.max(1, blocks || 5) - 1) * text.stagger + text.block) * k };
}

// 카드 한 장의 HTML. choice: { perk, rarity }, index: 놓이는 차례(점등의 엇갈림),
// mode: 등장 연출. "full" 전체(안쪽 면의 배경이 네온과 같이 깜빡이며 밝아진 뒤 내용이 위에서 아래로) / "quick" 짧게(배경이 밝아지며 내용이 한꺼번에) / "none" 없음(켜진 상태로 바로)
// 어느 쪽이든 네온이 켜지기 전에는 석판 틀, 꺼진 네온관, 어두운 안쪽 면의 배경만 보이고 글자는 보이지 않습니다
// view: "owned"면 이미 가진 퍼크를 보여 주는 카드입니다(정비소의 "가진 퍼크 관리". 2026-11-27): 세트 진행도는 지금 개수 그대로이고
//       (이 카드로 늘지 않습니다) "가진 것에 더해집니다" 같은 안내도 붙이지 않습니다. 주지 않으면 고르기 전의 선택지 카드입니다
export function perkCardHtml(choice, index, mode, view) {
  const ownedView = view === "owned";
  const perk = choice.perk;
  const grade = CONFIG.grades[choice.rarity];
  const core = CONFIG.ui.perkCard.cores[choice.rarity];
  const owned = game.perks[perk.id];
  const mythic = choice.rarity === 3;
  const reveal = CONFIG.ui.mythicReveal;
  const card = CONFIG.ui.perkCard;

  const text = card.textReveal;
  // 순차 등장하는 블록의 수: 계열 배지와 역할, 이름, 효과문, (세트 보너스 상자), 등급
  const blocks = perk.family ? 5 : 4;
  const times = revealTimes(index, choice.rarity, mode, blocks);
  // 네온(pcIgnite)과 안쪽 면의 빛 반응(pcLit)이 같은 값(--igniteAt, --igniteTime)을 써서 박자가 어긋나지 않습니다
  // 등장 연출의 빠르기(revealSpeed): 한 번뿐인 연출의 시간에 전부 같은 배수를 곱합니다(점등의 길이 --igniteTime도 이 카드 안에서만 줄입니다: 문의 점등은 그대로).
  // 켜진 뒤의 지속 효과(맥동, 도는 빛 --mChase, 불씨)는 곱하지 않습니다
  const k = card.revealSpeed;
  const sec = function (value) { return (value * k).toFixed(3) + "s"; };
  let style = "--c:" + grade.css + ";--core:" + core + ";--spill:" + rgba(grade.css, 0.14) +
    ";--igniteAt:" + times.igniteAt.toFixed(3) + "s;--igniteTime:" + sec(CONFIG.ui.ignite.duration) + ";--pcShade:" + (1 - text.dark).toFixed(3) +
    ";--trAt:" + times.textAt.toFixed(3) + "s;--trStagger:" + sec(text.stagger) + ";--trBlock:" + sec(text.block) + ";--trRise:" + text.rise + ";--trQuick:" + sec(text.quick) +
    ";--pipAt:" + times.done.toFixed(3) + "s";
  if (mythic) {
    style += ";--mCrack:" + sec(reveal.crack) + ";--mShakeAt:" + sec(reveal.shakeAt) + ";--mShake:" + sec(reveal.shake) + ";--mFlashAt:" + sec(reveal.flashAt) + ";--mFlash:" + sec(reveal.flash) +
      ";--mIgniteAt:" + sec(reveal.igniteAt) + ";--mChase:" + reveal.chase + "s";
  }
  let html = '<div class="pc g' + choice.rarity + (mythic ? " myth" : "") + (mode === "full" ? " pcFull" : mode === "quick" ? " pcQuick" : " pcSkip") + '" data-index="' + index + '" style="' + style + '"><div class="pcInner">';
  if (mythic) html += '<span class="pcAura"></span>';
  html += '<span class="pcFrame"></span>' + neonSvg(grade.css, core, choice.rarity);

  // 안쪽 면
  let body = "";
  let reached = 0;
  const roles = (perk.roles || []).map(function (role) {
    return '<span class="pcRole">' + roleIconSvg(role) + "<i>" + CONFIG.base.roles[role].name + "</i></span>";
  }).join("");
  if (perk.family) {
    // 계열 배지 + 세트 진행도. 조건이 붙은 선택지를 이미 갖고 있으면 교체라서 개수가 늘지 않습니다
    const own = familyCount(perk.family);
    const progress = setProgress(own, !ownedView && (!owned || perk.when === "always"));
    reached = progress.reached;
    // 간판 퍼크(2026-11-28): 계열 칩 옆에 "간판" 칩을 답니다. 그 계열의 세트를 모을수록 세지는 퍼크입니다(얼마나 세지는지는 아래 세트 보너스 상자에).
    // 안내 줄(pcNote)이 아니라 칩으로 다는 이유: 연타의 세트 보너스 상자가 다섯 줄이라 안내 줄을 더 넣으면 맨 아래의 등급 글자가 잘립니다
    const sig = perk.signature ? '<span class="pcChip sig">간판</span>' : "";
    body += '<span class="pcTop pcBlk" style="--i:0"><span class="pcFam"><span class="pcChips"><span class="pcChip">' + familyIconHtml(perk.family) + CONFIG.base.families[perk.family].name + "</span>" + sig + "</span>" +
      pipsHtml(own, progress.lit ? own : -1, progress.lit) + '</span><span class="pcRoles">' + roles + "</span></span>";
  } else {
    body += '<span class="pcTop pcBlk" style="--i:0"><span class="pcFam"><span class="pcChip up">강화</span></span><span class="pcRoles">' + roles + "</span></span>";
  }
  body += '<span class="pcName pcBlk" style="--i:1">' + perk.name + "</span>";
  body += '<span class="pcDesc pcBlk" style="--i:2">' + effectHtml(perkEffect(perk, perk.values[choice.rarity])) + "</span>";
  // 고르면 어떻게 되는지(이미 가진 선택지의 합산과 교체). 강화 카드(무기 단계, 레벨)의 전후 단계 표시는 그 카드들과 같이 없앴습니다(2026-11-24)
  let note = "";
  if (ownedView) note = "";
  else if (owned && perk.when === "always") note = "가진 것에 더해집니다 (지금 " + owned.picks + "개)";
  else if (owned) note = "가진 것을 바꿉니다 (" + CONFIG.grades[owned.rarity].name + " → " + grade.name + ")";
  if (note) body += '<span class="pcNote pcBlk" style="--i:2">' + note + "</span>";   // 효과문과 같은 블록
  if (perk.family) body += setBoxHtml(perk.family, familyCount(perk.family), reached);
  body += '<span class="pcGrade pcBlk" style="--i:' + (blocks - 1) + '">' + grade.name + "</span>";
  // 신화의 불씨: 안쪽 면의 맨 앞 층(.pcEmbers)에 넣습니다. 층의 순서는 안쪽 면의 배경 → 불씨 → 글자와 세트 보너스 상자.
  // (처음에는 안쪽 면 밖에 두었는데, 불투명한 안쪽 면이 그 위를 덮어서 하나도 보이지 않았습니다. 2026-11-23)
  // 안쪽 면의 깎은 모서리로 잘리므로 패널 안에서만 보이고, 배경이 칠해진 칸(세트 보너스 상자)의 뒤에서는 가려집니다.
  // --ed는 불씨마다의 무작위 지연입니다(네온이 켜진 뒤부터 셉니다. 건너뛰면 바로부터. perkcard.css)
  let embers = "";
  if (mythic) {
    embers = '<span class="pcEmbers">';
    for (let e = 0; e < reveal.embers; e++) {
      embers += '<i class="pcEmber" style="left:' + (4 + Math.random() * 92).toFixed(1) + "%;--ed:" + (0.1 + Math.random() * 2.4).toFixed(2) + "s;animation-duration:" + (1.6 + Math.random() * 1.4).toFixed(2) + 's"></i>';
    }
    embers += "</span>";
  }
  html += '<span class="pcBody">' + embers + body + "</span>";
  return html + "</div></div>";
}

// 이 선택지를 고르면 세트 단계가 달성되는지(달성되는 단계의 개수 3 또는 6, 아니면 0). perkpick.js가 고르는 순간의 연출에 씁니다
// ── 석판 질감의 후보(디렉터, 2026-11-30. 비교용. 개발자 모드의 "석판 질감") ──
// 퍼크 카드의 틀 그림만 후보(CONFIG.ui.perkCard.stoneCandidates)로 바꿉니다. 다른 UI에는 닿지 않습니다(.pcFrame만 봅니다. 이 그림을 쓰는 곳은 퍼크 카드뿐입니다).
// 방법: 문서의 뿌리에 그림의 주소(--pcStone)와 표시(data-stone)를 넣으면 perkcard.css의 규칙이 틀의 그림을 그것으로 바꿉니다.
//   카드가 떠 있는 동안에도 바로 바뀌고, 카드를 새로 그려도(다시 뽑기, 다음 3택) 뿌리의 값이라 그대로 남습니다. 새로고침하면 0번("지금")으로 돌아갑니다.
//   0번은 값을 넣지 않고 지웁니다: 버튼을 누르지 않으면 화면이 그전과 똑같습니다.
// 후보 그림은 미리 불러 둡니다(preloadStoneFrames): 처음 바꾸는 순간에 그림을 받아 오느라 틀이 한 프레임 비지 않게. 다 불러오기 전에는 바꾸지 않습니다
let stoneIndex = 0;
const stoneImages = [];   // 미리 불러 둔 그림들(놓지 않고 들고 있어야 브라우저가 풀어 둔 그림을 버리지 않습니다)
let stoneReady = null;

function stoneUrl(index) {
  return import.meta.env.BASE_URL + CONFIG.ui.perkCard.stoneCandidates[index].file;
}

// 후보 그림을 전부 미리 불러 풀어 둡니다. 다 되면 끝나는 약속을 돌려줍니다(여러 번 불러도 한 번만 합니다). 개발자 모드가 켜질 때 부릅니다
export function preloadStoneFrames() {
  if (stoneReady) return stoneReady;
  const list = CONFIG.ui.perkCard.stoneCandidates;
  stoneReady = Promise.all(list.map(function (item, index) {
    const image = new Image();
    image.src = stoneUrl(index);
    stoneImages.push(image);
    // decode: 받아 온 그림을 그릴 수 있게 풀어 두는 것까지 끝났을 때 알려 줍니다. 못 불렀으면 콘솔에 남기고 넘어갑니다(그 후보는 고를 수 없습니다)
    return image.decode().then(function () { return true; }, function () {
      console.warn("석판 질감의 후보 그림을 불러오지 못했습니다: " + image.src);
      return false;
    });
  }));
  return stoneReady;
}

// 석판 질감을 index번 후보로 바꿉니다(0 = 지금). 그 그림을 아직 못 불렀으면 바꾸지 않고 false
export function setStoneFrame(index) {
  const list = CONFIG.ui.perkCard.stoneCandidates;
  const next = ((index % list.length) + list.length) % list.length;
  const image = stoneImages[next];
  if (next !== 0 && !(image && image.complete && image.naturalWidth > 0)) return false;
  stoneIndex = next;
  const root = document.documentElement;
  if (next === 0) {
    root.removeAttribute("data-stone");
    root.style.removeProperty("--pcStone");
  } else {
    root.style.setProperty("--pcStone", "url(\"" + stoneUrl(next) + "\")");
    root.setAttribute("data-stone", String(next));
  }
  return true;
}

// 지금 고른 석판 질감의 번호와 이름
export function stoneFrameIndex() {
  return stoneIndex;
}
export function stoneFrameName() {
  return CONFIG.ui.perkCard.stoneCandidates[stoneIndex].name;
}

export function tierReachedBy(choice) {
  const perk = choice.perk;
  if (!perk.family) return 0;
  const owned = game.perks[perk.id];
  return setProgress(familyCount(perk.family), !owned || perk.when === "always").reached;
}

// 키워드 툴팁: 효과문의 키워드(.kw)에 마우스를 올리면 용어의 뜻(CONFIG.base.keywords)을 보여 줍니다. root 안의 키워드에 한 번만 걸어 둡니다
let tipEl = null;
export function bindKeywordTips(root) {
  if (!tipEl) {
    tipEl = document.createElement("div");
    tipEl.id = "kwTip";
    document.body.appendChild(tipEl);
  }
  root.addEventListener("mouseover", function (event) {
    const kw = event.target.closest ? event.target.closest(".kw") : null;
    if (!kw) return;
    const word = kw.dataset.kw;
    const rect = kw.getBoundingClientRect();
    tipEl.innerHTML = "<b>" + word + "</b><br>" + (CONFIG.base.keywords[word] || "");
    tipEl.style.display = "block";
    tipEl.style.left = Math.max(8, Math.min(window.innerWidth - tipEl.offsetWidth - 8, rect.left)) + "px";
    tipEl.style.top = (rect.bottom + 6) + "px";
  });
  root.addEventListener("mouseout", function (event) {
    if (event.target.closest && event.target.closest(".kw")) tipEl.style.display = "none";
  });
}
export function hideKeywordTip() {
  if (tipEl) tipEl.style.display = "none";
}
