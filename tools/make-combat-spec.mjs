// ─────────────────────────────────────────────
// 전투 판정·타이밍 시트를 만드는 스크립트(게임 코드가 아닙니다. 2026-11-29. F단계)
//
//   npm run spec   → docs/COMBAT_SPEC.md
//
// src/config.js의 값을 읽어 "모델과 애니메이션이 맞춰야 할 판정과 타이밍"을 한 장으로 정리합니다.
// 대상: 검사(플레이어), 몹 4종(근접, 돌진, 사수, 침식술사), 엘리트, 용. (창병·쌍검·대검, 황금 상자, 그림자 펫, 투사체의 속도·크기는 넣지 않습니다)
// 표를 직접 고치지 말고 config.js를 고친 뒤 다시 만듭니다. 다만 F단계에서 고정한 값은 바꾸면 모델과 애니메이션도 다시 맞춰야 합니다.
// 판정 방식의 설명(누르는 순간 판정, 예고가 끝나는 순간 판정 등)은 코드(combat.js, enemy.js, boss.js)를 읽고 손으로 적은 것입니다:
// 판정 코드를 고치면 이 파일의 설명도 같이 고칩니다
// ─────────────────────────────────────────────
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { CONFIG } from "../src/config.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "docs", "COMBAT_SPEC.md");
const FPS = 30;
const REACT = 0.2;   // "보고 움직이기까지"의 가정(초). 피하는 기준의 표에만 씁니다

const out = [];
const add = function (text) { out.push(text === undefined ? "" : text); };
const table = function (head, rows) {
  add("| " + head.join(" | ") + " |");
  add("|" + head.map(function () { return "---"; }).join("|") + "|");
  for (const row of rows) add("| " + row.join(" | ") + " |");
  add();
};
// 숫자를 짧게(소수 셋째 자리까지, 뒤의 0은 뗌)
const n = function (value) { return String(Math.round(value * 1000) / 1000); };
const deg = function (rad) { return n(Math.round(rad * 180 / Math.PI * 10) / 10) + "도"; };
// 시간: "0.45초 (13.5f)". 프레임은 30fps
const t = function (sec) { return n(sec) + "초 (" + n(Math.round(sec * FPS * 10) / 10) + "f)"; };
// 애니메이션 표의 프레임: 반올림한 정수(가장 짧아도 1)
const fr = function (sec) { return sec <= 0 ? "0f" : Math.max(1, Math.round(sec * FPS)) + "f"; };
const key = function (pathText) { return "`" + pathText + "`"; };
const ok = function (flag) { return flag ? "됨" : "안 됨"; };

const P = CONFIG.player;
const S = CONFIG.characters.sword;
const E = CONFIG.enemy;
const T = E.types;
const B = CONFIG.boss;
const pat = B.patterns;
const tiers = E.danger.tiers;
// 구간(2026-12-04: 탑의 구간은 둘이고, 구간마다 쓰는 위험도 단계는 enemy.danger.zoneTiers입니다. 1단계는 쓰는 구간이 없어 시트에 나오지 않습니다)
const PER = CONFIG.env.floorsPerBiome;
const used = E.danger.zoneTiers.map(function (index) { return tiers[index]; });            // 구간마다의 단계의 값
const ZONES = used.map(function (tier, i) { return (i * PER + 1) + " ~ " + (i + 1) * PER + "층"; });   // 구간마다의 층 범위
const HEAD = ZONES.join(" / ");
const has = function (tier, pattern) { return tier.patterns.indexOf(pattern) >= 0; };
// 그 추가 행동(2연타, 방향 전환)이 처음 붙는 층과, 그 종류의 몹이 처음 나오는 층("N층부터")
const fromFloor = function (pattern) { const i = used.findIndex(function (tier) { return has(tier, pattern); }); return i < 0 ? "없음" : (i * PER + 1) + "층부터"; };
const firstFloor = function (kind) { const i = E.mix.findIndex(function (row) { return row[kind] > 0; }); return (i * PER + 1) + "층부터"; };
const later = used.find(function (tier) { return tier.windup !== used[0].windup; }) || used[used.length - 1];   // 예고가 짧아지는 구간의 단계
const laterFloor = (used.indexOf(later) * PER + 1) + "층";
const bossR = T.boss.radius;
const tile = CONFIG.env.tileSize;
const rollDist = P.rollSpeed * P.rollTime;

add("# 전투 판정·타이밍 시트 (COMBAT_SPEC)");
add();
add("**이 문서는 `npm run spec`(`tools/make-combat-spec.mjs`)이 `src/config.js`에서 만든다. 표를 직접 고치지 않는다.**");
add();
add("모델과 애니메이션을 만들 때 맞춰야 할 판정(몸 크기, 공격 범위)과 타이밍(예고, 타격, 빈틈)을 모은 것이다. **F단계(디렉터, 2026-11-29)에서 \"지금 값 그대로\" 고정했다.** 여기에 적힌 값을 바꾸면 모델과 애니메이션도 다시 맞춰야 한다(`config.js`의 그 줄에 \"F 고정\"이라고 적혀 있다).");
add();
add("- 대상: **검사**(플레이어. H단계에서 먼저 모델을 만들 캐릭터), **몹 4종**(근접, 돌진, 사수, 침식술사), **엘리트**, **용**");
add("- 넣지 않은 것(고정 대상이 아님): 창병·쌍검·대검, 황금 상자, 그림자 펫, 투사체의 속도·크기·사거리");
add("- 같은 날 디렉터가 값을 골라 고정한 것: **이동 속도**(걷기 " + n(CONFIG.player.speed) + ", 구르기 " + n(CONFIG.player.rollSpeed * CONFIG.player.rollTime) + "칸. 그전 걷기 7, 구르기 4.2칸)와 **퍼크 3택의 연출 속도**(" + n(CONFIG.ui.perkCard.revealSpeed) + "배). 6번");
add("- **같은 날 다시 고른 값(G-2d단계): 검사의 부채꼴 각도 " + n(S.attackArcDeg) + "도**(F단계에서 고정한 값은 90도). 디렉터가 검사의 공격 동작을 다시 만든 뒤(1타 = 오른쪽 뒤에서 왼쪽 뒤로, 2타 = 그 반대. 검이 약 230도를 쓴다) 90 / 120 / 150 / 180도를 견줘 보고 정했다. 공격 거리, 공격 간격, 맞는 시점(누르는 순간)은 그대로다. 이 값도 고정이다");
add();

// ── 0. 읽는 법 ──
add("## 0. 읽는 법");
add();
add("- **거리의 단위는 칸**이다. 바닥 타일 한 칸의 한 변이 " + tile + "칸이다(" + key("env.tileSize") + ")");
add("- **거리는 몸의 가운데에서 가운데까지** 잰다. 몸은 전부 원이다(몸 반지름). 벽·기둥과의 충돌도 이 원으로 한다");
add("- **시간은 초와 30fps 프레임(f)** 으로 같이 적는다. 0.45초 = 13.5f");
add("- **방향 고정**: 적은 예고를 시작하는 순간의 플레이어 쪽으로 방향을 정하고, 예고하는 동안 따라 돌지 않는다(바닥의 보라 표시 밖으로 나가면 피한다)");
add("- **판정 방식(코드 그대로)**");
add();
table(["공격", "언제 판정하나", "맞는 조건"], [
  ["검사의 휘두르기", "**공격 버튼을 누른 그 순간**(예비 동작 없음)", "거리 ≤ 공격 거리 + 적의 몸 반지름, 그리고 바라보는 방향에서 부채꼴의 절반 안(1칸 안이면 방향과 관계없이 맞음)"],
  ["몹의 휘두르기(근접 몹)", "예고가 끝나는 순간 한 번", "거리 < 닿는 거리(플레이어의 몸 가운데 기준), 그리고 부채꼴의 절반 안(몹의 몸 안에 겹쳐 있으면 방향과 관계없이 맞음)"],
  ["돌진(돌진 몹, 용)", "뛰는 동안 매 프레임. 한 번의 돌진에 한 번만", "몸끼리 닿음: 거리 < 적의 몸 반지름 + 플레이어의 몸 반지름"],
  ["용의 할퀴기", "예고가 끝나는 순간 한 번(2타는 따로 두 번)", "거리 ≤ 닿는 거리(플레이어의 몸 가운데 기준)이고 부채꼴 안, 또는 용의 몸 안"],
  ["용의 브레스", "불길이 나오는 동안 매 프레임", "거리 ≤ 닿는 거리이고 부채꼴 안, 또는 용의 몸 안. 연속 피격은 맞은 뒤 무적(" + n(P.invulnTime) + "초)이 막는다"],
  ["용의 꼬리 휩쓸기", "꼬리가 쓸고 지나가는 프레임에", "거리 ≤ 닿는 거리 + 플레이어의 몸 반지름, 그리고 꼬리가 그 프레임에 지나간 각도 안"],
  ["사수의 투사체", "날아가는 동안 닿으면 한 번", "(투사체의 값은 이 시트에 넣지 않는다)"],
  ["침식된 바닥 칸", "칸 위에 서 있는 동안", "발(반지름 " + n(CONFIG.erosion.footRadius) + "칸)이 칸 안. 피격이 아니라 지형이다(구르기 무적 중에도 시간을 잃는다)"],
]);
add("- **위험도 단계(구간)**: 탑의 구간이 오르면 몹의 예고가 짧아진다(" + key("enemy.danger.tiers[].windup") + "). " + used.map(function (tier, i) { return ZONES[i] + " ×" + n(tier.windup); }).join(" / ") +
  ". " + fromFloor("combo") + " 근접 몹의 2연타와 돌진 몹의 방향 전환이 붙는다. 용은 단계와 관계없다" +
  " (2026-12-04: 탑의 구간을 넷에서 둘로 줄였다. 그전에는 1 ~ 5층 ×" + n(tiers[0].windup) + " / 6 ~ 10층 ×" + n(tiers[1].windup) + " / 11 ~ 20층 ×" + n(tiers[2].windup) + "이고 2연타와 방향 전환이 6층부터였다)");
add();

// ── 1. 검사 ──
add("## 1. 검사 (플레이어)");
add();
add("### 판정");
add();
table(["값", "수치", "config 키"], [
  ["몸 반지름", n(P.radius) + "칸", key("player.radius")],
  ["공격 거리", n(S.attackRange) + "칸(몸 가운데에서)", key("characters.sword.attackRange")],
  ["부채꼴 각도", n(S.attackArcDeg) + "도(바라보는 방향의 좌우 " + n(S.attackArcDeg / 2) + "도씩). 디렉터가 G-2d단계에서 다시 고른 값(그전 90도)", key("characters.sword.attackArcDeg")],
  ["적의 몸까지 닿는 거리(적의 가운데 기준)", "일반 몹 " + n(S.attackRange + E.radius) + "칸 / 엘리트 " + n(S.attackRange + E.elite.radius) + "칸 / 용 " + n(S.attackRange + bossR) + "칸", "공격 거리 + 적의 몸 반지름"],
]);
add("### 타이밍");
add();
table(["동작", "시간", "config 키", "비고"], [
  ["공격 간격", t(S.attackCooldown), key("characters.sword.attackCooldown"), "퍼크(공격 간격 감소)로 줄어든다. 버튼을 누르고 있으면 이 간격으로 이어진다"],
  ["공격이 닿는 순간", "**0초 (0f)**: 휘두르는 즉시", "-", "예비 동작이 없다. 누른 프레임에 판정하고 다음 공격까지 기다린다"],
  ["타격 순간의 멈춤(히트 스톱)", t(0.05), "코드의 상수(`combat.js`)", "맞혔을 때만. 게임 시간 전체가 멈춘다. 맞히는 동안 실제 공격 간격은 " + n(S.attackCooldown + 0.05) + "초"],
  ["구르기 시간", t(P.rollTime), key("player.rollTime"), "구르는 동안에는 방향을 바꿀 수 없고 공격할 수 없다"],
  ["구르기 무적", t(P.rollInvuln) + "(구르기 시작부터)", key("player.rollInvuln"), "끝의 " + n(P.rollTime - P.rollInvuln) + "초(" + n((P.rollTime - P.rollInvuln) * FPS) + "f)는 맞을 수 있다"],
  ["구르기 쿨타임", t(S.rollCooldown), key("characters.sword.rollCooldown"), "구르기 횟수 하나가 다시 차는 시간(퍼크로 줄어든다)"],
  ["맞은 뒤 무적", t(P.invulnTime), key("player.invulnTime"), "몸이 깜빡인다"],
  ["걷는 속도 / 구르기 속도·거리", "초당 " + n(P.speed) + "칸 / 초당 " + n(P.rollSpeed) + "칸 · " + n(rollDist) + "칸", key("player.speed") + ", " + key("player.rollSpeed"), "구르기 속도는 걷기의 2배. 디렉터가 2026-11-29에 정함(그전 걷기 7, 구르기 4.2칸. 6번)"],
]);

// ── 2. 몹 ──
add("## 2. 몹 4종");
add();
add("공통: 몸 반지름 " + n(E.radius) + "칸(" + key("enemy.radius") + "). 맞으면 " + t(E.hitStun) + " 멈칫한다(" + key("enemy.hitStun") + "). **예고와 돌진 중에는 맞아도 멈칫하지 않고(슈퍼아머) 넉백도 " +
  n(E.armorKnockback * 100) + "%만 받는다**(" + key("enemy.armorKnockback") + "). 공격을 끝내면 빈틈(recover) 동안 서 있다가 다시 쫓는다");
add();
const w3 = function (base) { return used.map(function (tier) { return t(base * tier.windup); }).join(" / "); };

// 근접 몹
(function () {
  const m = T.melee;
  add("### 근접 몹");
  add();
  table(["값", "수치", "config 키"], [
    ["몸 반지름", n(E.radius) + "칸", key("enemy.radius")],
    ["걷는 속도", "초당 " + n(m.speed) + "칸", key("enemy.types.melee.speed")],
    ["예고를 시작하는 거리", n(m.melee.start) + "칸 안", key("enemy.types.melee.melee.start")],
    ["닿는 거리", n(m.melee.reach) + "칸(몹의 가운데에서 플레이어의 가운데까지)", key("enemy.types.melee.melee.reach")],
    ["부채꼴 각도", deg(m.melee.arc), key("enemy.types.melee.melee.arc")],
  ]);
  table(["동작", HEAD, "config 키", "비고"], [
    ["예고", w3(m.melee.windup), key("enemy.types.melee.melee.windup"), "몸이 부풀며 균열과 가장자리가 보라로 켜지고 바닥에 부채꼴"],
    ["휘두르기(타격)", "예고가 끝나는 순간 (0f)", "-", "한 프레임 판정"],
    ["2연타의 예고", used.map(function (tier) { return has(tier, "combo") ? t(m.combo.windup * tier.windup) : "없음"; }).join(" / "), key("enemy.types.melee.combo.windup"), fromFloor("combo") + ". 플레이어 쪽으로 다시 돌아선 뒤 한 번 더"],
    ["빈틈", t(m.recover), key("enemy.types.melee.recover"), "마지막 휘두르기 뒤"],
    ["한 주기(붙어 있을 때)", used.map(function (tier) { return n(m.melee.windup * tier.windup + (has(tier, "combo") ? m.combo.windup * tier.windup : 0) + m.recover) + "초"; }).join(" / "), "-", "예고 + (2연타의 예고) + 빈틈"],
  ]);
})();

// 돌진 몹
(function () {
  const m = T.lunger;
  const len = m.lunge.speed * m.lunge.time;
  add("### 돌진 몹");
  add();
  table(["값", "수치", "config 키"], [
    ["몸 반지름", n(E.radius) + "칸", key("enemy.radius")],
    ["걷는 속도", "초당 " + n(m.speed) + "칸", key("enemy.types.lunger.speed")],
    ["예고를 시작하는 거리", n(m.lunge.start) + "칸 안", key("enemy.types.lunger.lunge.start")],
    ["돌진 거리", n(len) + "칸(초당 " + n(m.lunge.speed) + "칸 × " + n(m.lunge.time) + "초)", key("enemy.types.lunger.lunge.speed") + ", " + key("…lunge.time")],
    ["예고 띠의 폭", n(E.radius * 2) + "칸(몸 지름)", "-"],
    ["닿는 거리", n(E.radius + P.radius) + "칸(몸끼리 닿음)", "몸 반지름 + 플레이어의 몸 반지름"],
  ]);
  table(["동작", HEAD, "config 키", "비고"], [
    ["예고", w3(m.lunge.windup), key("enemy.types.lunger.lunge.windup"), "방향을 고정하고 바닥에 띠"],
    ["돌진(타격)", t(m.lunge.time), key("enemy.types.lunger.lunge.time"), "뛰는 내내 판정. 한 번만 맞는다"],
    ["방향 전환의 예고", used.map(function (tier) { return has(tier, "redirect") ? t(m.redirect.windup * tier.windup) : "없음"; }).join(" / "), key("enemy.types.lunger.redirect.windup"), fromFloor("redirect") + ". 플레이어 쪽으로 방향을 다시 잡고 한 번 더 돌진"],
    ["빈틈", t(m.recover), key("enemy.types.lunger.recover"), "마지막 돌진 뒤"],
    ["한 주기", used.map(function (tier) { return n(m.lunge.windup * tier.windup + m.lunge.time + (has(tier, "redirect") ? m.redirect.windup * tier.windup + m.lunge.time : 0) + m.recover) + "초"; }).join(" / "), "-", "예고 + 돌진 + (방향 전환의 예고 + 돌진) + 빈틈"],
  ]);
})();

// 사수
(function () {
  const m = T.shooter;
  add("### 사수 (" + firstFloor("shooter") + ")");
  add();
  table(["값", "수치", "config 키"], [
    ["몸 반지름", n(E.radius) + "칸", key("enemy.radius")],
    ["걷는 속도", "초당 " + n(m.speed) + "칸", key("enemy.types.shooter.speed")],
    ["서는 거리", n(m.stopAt) + "칸까지 다가와 선다(물러나지 않는다)", key("enemy.types.shooter.stopAt")],
    ["쏘기 시작하는 거리", n(m.projectile.start) + "칸 안", key("enemy.types.shooter.projectile.start")],
    ["투사체", "(크기·속도·사거리는 고정 대상이 아니다. 참고: 반지름 " + n(m.projectile.radius) + "칸, 초당 " + n(m.projectile.speed) + "칸, " + n(m.projectile.range) + "칸)", key("enemy.types.shooter.projectile")],
  ]);
  table(["동작", HEAD, "config 키", "비고"], [
    ["예고", w3(m.projectile.windup), key("enemy.types.shooter.projectile.windup"), "방향을 고정하고 바닥에 가는 띠"],
    ["쏘기", "예고가 끝나는 순간 (0f)", "-", "투사체가 몸 앞에서 떠난다"],
    ["빈틈", t(m.recover), key("enemy.types.shooter.recover"), ""],
    ["다시 쏘기까지", t(m.projectile.cooldown), key("enemy.types.shooter.projectile.cooldown"), "예고를 시작한 때부터 잰다. 그동안은 서 있거나 다가온다"],
  ]);
})();

// 침식술사
(function () {
  const m = T.eroder;
  add("### 침식술사 (" + firstFloor("eroder") + ")");
  add();
  table(["값", "수치", "config 키"], [
    ["몸 반지름", n(E.radius) + "칸", key("enemy.radius")],
    ["걷는 속도", "초당 " + n(m.speed) + "칸", key("enemy.types.eroder.speed")],
    ["서는 거리", n(m.stopAt) + "칸까지 다가와 선다(물러나지 않는다)", key("enemy.types.eroder.stopAt")],
    ["침식을 쓰는 거리", n(m.erode.start) + "칸 안", key("enemy.types.eroder.erode.start")],
    ["침식 칸", "한 칸 = " + tile + " × " + tile + "칸(바닥 타일). 플레이어 둘레 " + n(m.erode.radius) + "칸 안에서 " + m.erode.cells[0] + " ~ " + m.erode.cells[1] + "칸", key("enemy.types.eroder.erode.radius") + ", " + key("….cells")],
  ]);
  table(["동작", HEAD, "config 키", "비고"], [
    ["예고(몸)", w3(m.erode.windup), key("enemy.types.eroder.erode.windup"), "몸이 부풀며 균열과 가장자리가 보라로 켜진다. 바닥 표시는 없다"],
    ["시전", "예고가 끝나는 순간 (0f)", "-", "고른 칸들이 깜빡이기 시작한다"],
    ["칸의 예고", t(CONFIG.erosion.warnTime), key("erosion.warnTime"), "칸의 테두리가 보라로 깜빡인 뒤 침식된다"],
    ["칸이 남는 시간", t(m.erode.life), key("enemy.types.eroder.erode.life"), "침식술사를 잡으면 바로 꺼진다"],
    ["빈틈", t(m.recover), key("enemy.types.eroder.recover"), ""],
    ["다시 쓰기까지", t(m.erode.every), key("enemy.types.eroder.erode.every"), "예고를 시작한 때부터 잰다"],
  ]);
})();

// ── 3. 엘리트 ──
(function () {
  const ec = E.elite;
  const grow = ec.radius - E.radius;
  const swift = E.eliteTraits.list.swift;
  add("## 3. 엘리트");
  add();
  add("엘리트는 따로 있는 종류가 아니라 **그 구간의 몹 하나를 키운 것**이다. 공격의 종류와 예고 시간은 원래 몹 그대로다. 달라지는 것만 적는다");
  add();
  table(["값", "수치", "config 키"], [
    ["겉모습의 배율", "원래 몹 × " + n(ec.scale), key("enemy.elite.scale")],
    ["몸 반지름", n(ec.radius) + "칸(원래 " + n(E.radius) + ")", key("enemy.elite.radius")],
    ["공격 거리의 보정", "몸이 커진 만큼(+" + n(grow) + "칸) 휘두르기와 돌진의 거리를 늘린다", key("enemy.elite.reachFromBody")],
    ["근접 엘리트", "예고를 시작하는 거리 " + n(T.melee.melee.start + grow) + "칸, 닿는 거리 " + n(T.melee.melee.reach + grow) + "칸, 부채꼴 " + deg(T.melee.melee.arc), "근접 몹의 값 + " + n(grow)],
    ["돌진 엘리트", "예고를 시작하는 거리 " + n(T.lunger.lunge.start + grow) + "칸, 돌진 거리 " + n(T.lunger.lunge.speed * T.lunger.lunge.time) + "칸(그대로), 띠의 폭 " + n(ec.radius * 2) + "칸, 닿는 거리 " + n(ec.radius + P.radius) + "칸", "돌진 몹의 값 + " + n(grow)],
    ["사수·침식술사 엘리트", "서는 거리와 쓰는 거리는 원래 몹 그대로", "-"],
    ["특성 \"신속\"", "걷는 속도 × " + n(swift.speedMult) + ", **빈틈 × " + n(swift.recoverMult) + "**(근접·돌진·사수 " + n(T.melee.recover * swift.recoverMult) + "초, 침식술사 " + n(T.eroder.recover * swift.recoverMult) + "초)", key("enemy.eliteTraits.list.swift")],
    ["특성 \"침식 흔적\"", "지나간 바닥 칸이 " + n(E.eliteTraits.list.trail.life) + "초 동안 침식된다(타이밍과 관계없음)", key("enemy.eliteTraits.list.trail")],
  ]);
})();

// ── 4. 용 ──
add("## 4. 용 (보스)");
add();
add("용은 위험도 단계와 관계없다. 맞아도 멈칫하지 않는다. 체력 " + n(B.phase2.ratio * 100) + "% 이하에서 포효하고 2페이즈가 된다. **길이 값은 전부 1.5배로 키운 뒤의 값이다**(" + key("boss.look.scale") + " " + n(B.look.scale) + ")");
add();
table(["값", "수치", "config 키"], [
  ["몸 반지름", n(bossR) + "칸", key("enemy.types.boss.radius")],
  ["걷는 속도", "초당 " + n(T.boss.speed) + "칸", key("enemy.types.boss.speed")],
  ["할퀴기", "부채꼴 " + deg(pat.claw.arc) + ", 닿는 거리 " + n(pat.claw.reach) + "칸. 고르는 거리 " + n(pat.claw.start) + "칸 안(정면)", key("boss.patterns.claw")],
  ["브레스(1페이즈)", "부채꼴 " + deg(pat.breath.arc) + ", 닿는 거리 " + n(pat.breath.range) + "칸. 고르는 거리 " + n(pat.breath.maxDist) + "칸 안", key("boss.patterns.breath")],
  ["휩쓸기 브레스(2페이즈)", deg(pat.breath.sweep.arc) + "의 부채꼴이 " + deg(pat.breath.sweep.sweepAngle) + "를 돈다(닿는 전체 범위 " + deg(pat.breath.sweep.sweepAngle + pat.breath.sweep.arc) + "). 닿는 거리 " + n(pat.breath.range) + "칸", key("boss.patterns.breath.sweep")],
  ["돌진", "거리 " + n(pat.charge.speed * pat.charge.time) + "칸(초당 " + n(pat.charge.speed) + "칸 × " + n(pat.charge.time) + "초), 띠의 폭 " + n(bossR * 2) + "칸, 닿는 거리 " + n(bossR + P.radius) + "칸(몸끼리 닿음)", key("boss.patterns.charge")],
  ["꼬리 휩쓸기", "뒤쪽을 가운데로 " + deg(pat.tail.arc) + ", 닿는 거리 " + n(pat.tail.reach) + "칸(+ 플레이어의 몸 반지름 " + n(P.radius) + "). 쓰는 조건: 뒤·옆(정면에서 " + deg(pat.tail.behind) + " 넘게)으로 " + n(pat.tail.range) + "칸 안", key("boss.patterns.tail")],
  ["백스텝", n(pat.backstep.dist) + "칸 뒤로. 브레스를 쏠 때 플레이어가 " + n(pat.backstep.near) + "칸 안이면", key("boss.patterns.backstep")],
]);
(function () {
  const c = pat.claw, b = pat.breath, s = pat.breath.sweep, ch = pat.charge, tl = pat.tail, bs = pat.backstep;
  table(["패턴", "순서와 시간", "합계", "config 키"], [
    ["할퀴기 2타", "예고 " + t(c.windup) + " → 1타(순간) → 예고 " + t(c.comboWindup) + " → 2타(순간) → 빈틈 " + t(c.recover), n(c.windup + c.comboWindup + c.recover) + "초", key("boss.patterns.claw") + " (windup, comboWindup, recover)"],
    ["브레스(1페이즈)", "(가까우면 백스텝 " + t(bs.time) + ") → 예고 " + t(b.windup) + " → 불길 " + t(b.fire) + " → 빈틈 " + t(b.recover), n(b.windup + b.fire + b.recover) + "초(+ 백스텝 " + n(bs.time) + ")", key("boss.patterns.breath") + " (windup, fire, recover)"],
    ["휩쓸기 브레스(2페이즈)", "(가까우면 백스텝 " + t(bs.time) + ") → 예고 " + t(s.windup) + " → 불길 " + t(s.fire) + "(머리를 한쪽에서 다른 쪽으로) → 빈틈 " + t(b.recover), n(s.windup + s.fire + b.recover) + "초(+ 백스텝 " + n(bs.time) + ")", key("boss.patterns.breath.sweep") + " (windup, fire)"],
    ["돌진", "예고 " + t(ch.windup) + " → 돌진 " + t(ch.time) + " → 빈틈 " + t(ch.recover), n(ch.windup + ch.time + ch.recover) + "초", key("boss.patterns.charge")],
    ["꼬리 휩쓸기(1페이즈)", "예고 " + t(tl.windup) + "(꼬리를 듦) → 휩쓸기 " + t(tl.sweep) + " → 빈틈 " + t(tl.recover), n(tl.windup + tl.sweep + tl.recover) + "초", key("boss.patterns.tail") + " (windup, sweep, recover)"],
    ["꼬리 휩쓸기 왕복(2페이즈)", "예고 " + t(tl.windup) + " → 휩쓸기 " + t(tl.sweep) + " → 예고 " + t(tl.returnWindup) + " → 반대로 휩쓸기 " + t(tl.sweep) + " → 빈틈 " + t(tl.recover),
      n(tl.windup + tl.sweep * B.phase2.tailCount + tl.returnWindup * (B.phase2.tailCount - 1) + tl.recover) + "초", key("boss.patterns.tail.returnWindup") + ", " + key("boss.phase2.tailCount")],
    ["백스텝", t(bs.time) + " 동안 " + n(bs.dist) + "칸. 판정 없음, 무적 아님", n(bs.time) + "초", key("boss.patterns.backstep")],
    ["포효(2페이즈로)", t(B.phase2.roarTime) + " 동안 멈춰 서서 무적. 시계는 흐른다", n(B.phase2.roarTime) + "초", key("boss.phase2.roarTime")],
    ["돌아서기", t(pat.turn) + "(꼬리 뒤에도 플레이어가 뒤·옆이면)", n(pat.turn) + "초", key("boss.patterns.turn")],
    ["패턴 사이", "빈틈이 끝난 뒤 적어도 " + t(pat.think) + " 걷는다", "-", key("boss.patterns.think")],
  ]);
})();
add("- 할퀴기의 2타는 1타와 같은 방향이다(도중에 돌아서지 않는다). 브레스와 꼬리는 여러 프레임에 걸쳐 판정한다");
add("- 빈틈(recover) 동안 용 둘레의 바닥에 흰 네모 테두리가 켜진다(때릴 기회)");
add();
// 용의 몸 막기(2026-11-30. boss.js의 blockBody). 판정이 아니라 이동의 규칙입니다: 이 글은 코드를 읽고 손으로 적은 것이라 blockBody를 고치면 같이 고칩니다
(function () {
  const block = B.bodyBlock;
  const touch = bossR + P.radius;
  add("### 용의 몸 막기 (" + key("boss.bodyBlock") + ". 2026-11-30)");
  add();
  add("**판정이 아니라 이동의 규칙이다.** 위의 판정과 타이밍(검이 닿는 거리 " + n(S.attackRange + bossR) + "칸, 돌진의 \"몸끼리 닿음\", 할퀴기·브레스·꼬리의 \"용의 몸 안에 있으면 방향과 관계없이 맞음\")은 그대로다. 용만 막는다: 일반 몹과 엘리트는 그전처럼 통과한다" +
    (block && block.enabled ? "" : " (**지금은 꺼져 있다**: " + key("boss.bodyBlock.enabled") + ")"));
  add();
  table(["규칙", "내용"], [
    ["막는 거리", "용의 가운데에서 " + n(touch) + "칸(용의 몸 반지름 " + n(bossR) + " + 플레이어의 몸 반지름 " + n(P.radius) + "). 그보다 가까워지면 플레이어를 가운데에서 바깥쪽으로 그 거리까지 밀어낸다. 용은 밀리지 않는다"],
    ["걸어서 닿으면", "원 밖에서 멈춘다. 비스듬히 걸으면 용의 둘레를 따라 미끄러진다. 용이 움직여 닿아도 플레이어가 밀려난다"],
    ["막지 않는 때", "플레이어가 구르는 동안(구르기로는 통과한다), 용이 돌진하는 동안(지나가며 한 번 맞힌다)"],
    ["그 뒤에 아직 몸 안이면", "순간 이동시키지 않고 초당 " + n(block ? block.pushSpeed : 0) + "칸으로 바깥쪽으로 밀어낸다(한가운데에서 " + n(block ? Math.round(touch / block.pushSpeed * 100) / 100 : 0) + "초). 정확히 가운데라 방향이 없으면 플레이어가 마지막으로 움직이던 방향으로"],
    ["벽·기둥", "밀어낸 뒤에 방의 충돌을 다시 건다(벽이나 기둥을 뚫고 밀어내지 않는다). 용과 벽 사이에 끼면 벽을 따라 옆으로 빠지고(한 프레임에 초당 " + n(block ? block.pushSpeed : 0) + "칸까지), 빠질 자리가 없으면 겹친 채로 둔다"],
    ["언제나", "1페이즈, 2페이즈, 포효(무적) 중에도 막는다. 용이 죽으면 막지 않는다"],
  ]);
  add("- 그래서 **걸어서는 용의 가운데에서 " + n(touch) + "칸 안으로 들어갈 수 없다.** \"용의 몸 안에 있으면 방향과 관계없이 맞음\"(가운데에서 " + n(bossR) + "칸 안)은 구르기로 파고들었거나 돌진이 지나간 직후(밀려나는 약 " + n(block ? Math.round(touch / block.pushSpeed * 100) / 100 : 0) + "초 동안)에만 걸린다");
  add("- 용이 걸어서 다가오는 것(패턴 사이)은 가운데에서 " + n(pat.claw.start * 0.8) + "칸에서 멈추므로 용이 걸어서 플레이어를 미는 일은 없다. 용이 플레이어를 미는 것은 돌진이 끝난 자리, 그리고 용이 벽이나 기둥에 밀려 옮겨질 때다");
  add();
})();

// ── 5. 애니메이션 기준 ──
add("## 5. 애니메이션 기준");
add();
add("**동작 하나 = 예비 동작(예고 시간) → 타격 프레임(공격이 닿는 순간) → 회수(빈틈 시간).** 길이는 30fps 프레임으로 반올림한 값이다(괄호 안은 초). 몹의 예고는 " + ZONES[0] + "의 길이로 만들고, " + laterFloor + "부터는 재생 속도로 맞춘다(×" +
  n(1 / later.windup) + "배 빠르게)");
add();
(function () {
  const A = function (who, name, pre, hit, post, note) { return [who, name, pre, hit, post, note]; };
  const c = pat.claw, b = pat.breath, s = pat.breath.sweep, ch = pat.charge, tl = pat.tail;
  table(["대상", "동작", "예비 동작", "타격", "회수", "비고"], [
    A("검사", "베기", "0f(없음)", "0f(누른 프레임)", fr(S.attackCooldown) + " (" + n(S.attackCooldown) + "초: 다음 공격까지)", "예비 동작이 없으므로 첫 1 ~ 2f에 칼이 지나가야 판정과 맞는다. 연타하면 " + fr(S.attackCooldown) + "마다 이어진다"),
    A("검사", "구르기", "0f", "-", fr(P.rollTime) + " (" + n(P.rollTime) + "초)", "앞의 " + n(P.rollInvuln * FPS) + "f(" + n(P.rollInvuln) + "초)가 무적. 이동 거리 " + n(rollDist) + "칸"),
    A("검사", "피격", "-", "-", fr(P.invulnTime) + " (" + n(P.invulnTime) + "초: 무적 깜빡임)", "멈칫이나 넉백은 없다(바로 움직일 수 있다)"),
    A("근접 몹", "휘두르기", fr(T.melee.melee.windup) + " (" + n(T.melee.melee.windup) + "초)", "예고의 마지막 프레임", fr(T.melee.recover) + " (" + n(T.melee.recover) + "초)", fromFloor("combo") + " 2연타: 1타 뒤 예비 " + fr(T.melee.combo.windup * later.windup) + " → 2타 → 회수"),
    A("돌진 몹", "돌진", fr(T.lunger.lunge.windup) + " (" + n(T.lunger.lunge.windup) + "초)", fr(T.lunger.lunge.time) + " 동안 (" + n(T.lunger.lunge.time) + "초, " + n(T.lunger.lunge.speed * T.lunger.lunge.time) + "칸)", fr(T.lunger.recover) + " (" + n(T.lunger.recover) + "초)", fromFloor("redirect") + " 방향 전환: 돌진 뒤 예비 " + fr(T.lunger.redirect.windup * later.windup) + " → 한 번 더 돌진 → 회수"),
    A("사수", "쏘기", fr(T.shooter.projectile.windup) + " (" + n(T.shooter.projectile.windup) + "초)", "예고의 마지막 프레임(투사체가 떠남)", fr(T.shooter.recover) + " (" + n(T.shooter.recover) + "초)", "다음 쏘기까지 " + n(T.shooter.projectile.cooldown) + "초"),
    A("침식술사", "침식 시전", fr(T.eroder.erode.windup) + " (" + n(T.eroder.erode.windup) + "초)", "예고의 마지막 프레임(칸이 깜빡이기 시작)", fr(T.eroder.recover) + " (" + n(T.eroder.recover) + "초)", "다음 시전까지 " + n(T.eroder.erode.every) + "초"),
    A("몹 공통", "피격(멈칫)", "-", "-", fr(E.hitStun) + " (" + n(E.hitStun) + "초)", "예고와 돌진 중에는 나오지 않는다(슈퍼아머). 용은 멈칫하지 않는다"),
    A("용", "할퀴기 2타", fr(c.windup) + " (" + n(c.windup) + "초)", "1타: 예고의 마지막 프레임 → " + fr(c.comboWindup) + " 뒤 2타", fr(c.recover) + " (" + n(c.recover) + "초)", "두 번 다 같은 방향"),
    A("용", "브레스", fr(b.windup) + " (" + n(b.windup) + "초)", fr(b.fire) + " 동안 (" + n(b.fire) + "초)", fr(b.recover) + " (" + n(b.recover) + "초)", "가까우면 앞에 백스텝 " + fr(pat.backstep.time)),
    A("용", "휩쓸기 브레스", fr(s.windup) + " (" + n(s.windup) + "초)", fr(s.fire) + " 동안 (" + n(s.fire) + "초: 머리가 " + deg(s.sweepAngle) + " 돎)", fr(b.recover) + " (" + n(b.recover) + "초)", "2페이즈. 도는 방향은 좌우 무작위"),
    A("용", "돌진", fr(ch.windup) + " (" + n(ch.windup) + "초)", fr(ch.time) + " 동안 (" + n(ch.time) + "초, " + n(ch.speed * ch.time) + "칸)", fr(ch.recover) + " (" + n(ch.recover) + "초)", ""),
    A("용", "꼬리 휩쓸기", fr(tl.windup) + " (" + n(tl.windup) + "초: 꼬리를 듦)", fr(tl.sweep) + " 동안 (" + n(tl.sweep) + "초: 꼬리가 " + deg(tl.arc) + " 쓺)", fr(tl.recover) + " (" + n(tl.recover) + "초)", "2페이즈 왕복: 첫 휩쓸기 뒤 예비 " + fr(tl.returnWindup) + " → 반대로 " + fr(tl.sweep)),
    A("용", "백스텝", "0f", "-", fr(pat.backstep.time) + " (" + n(pat.backstep.time) + "초, " + n(pat.backstep.dist) + "칸)", "판정 없음"),
    A("용", "포효", "-", "-", fr(B.phase2.roarTime) + " (" + n(B.phase2.roarTime) + "초)", "무적. 2페이즈로 넘어갈 때 한 번"),
  ]);
})();
add("### 모델의 크기");
add();
add("모델은 **몸 반지름**과 **공격 거리**에 맞춘다. 몸통의 폭은 몸 반지름의 원 안에 들어오게 하고(충돌과 맞는 판정이 이 원이다), 무기나 팔이 닿는 끝은 공격 거리에 맞춘다");
add();
table(["대상", "몸(지름)", "무기·팔이 닿는 길이", "계산"], [
  ["검사", n(P.radius * 2) + "칸", "**검의 길이 약 " + n(S.attackRange - P.radius) + "칸**(몸 가장자리에서 " + n(S.attackRange) + "칸 지점까지)", "공격 거리 " + n(S.attackRange) + " - 몸 반지름 " + n(P.radius)],
  ["근접 몹", n(E.radius * 2) + "칸", "팔·무기 약 " + n(T.melee.melee.reach - E.radius) + "칸", "닿는 거리 " + n(T.melee.melee.reach) + " - 몸 반지름 " + n(E.radius)],
  ["돌진 몹", n(E.radius * 2) + "칸", "몸으로 부딪친다(무기 없음)", "띠의 폭 = 몸 지름"],
  ["사수", n(E.radius * 2) + "칸", "쏘는 자세(투사체는 몸 앞 " + n(E.radius + T.shooter.projectile.radius) + "칸에서 떠난다)", "몸 반지름 + 투사체 반지름"],
  ["침식술사", n(E.radius * 2) + "칸", "시전 자세(닿는 판정 없음)", "-"],
  ["엘리트", n(E.elite.radius * 2) + "칸", "근접 엘리트의 팔·무기 약 " + n(T.melee.melee.reach + (E.elite.radius - E.radius) - E.elite.radius) + "칸", "원래 몹의 모델 × " + n(E.elite.scale)],
  ["용", n(bossR * 2) + "칸", "할퀴기(앞발·목) 약 " + n(pat.claw.reach - bossR) + "칸 / 꼬리 약 " + n(pat.tail.reach - bossR) + "칸 / 불길 " + n(pat.breath.range - bossR) + "칸", "닿는 거리 - 몸 반지름 " + n(bossR)],
]);
add("- 임시 도형의 상자 크기(" + key("enemy.types.*.size") + ", " + key("boss.look") + ")는 판정이 아니다. 모델로 바꿔도 판정은 위의 원과 거리 그대로다");
add("- 지금 겉모습의 용은 꼬리 끝이 몸 가운데에서 약 " + n(Math.round(((B.look.torso[2] / 2 - 0.1) + B.look.tail[2] * (1 + 0.9 + 0.81)) * B.look.scale * 10) / 10) + "칸인데 꼬리의 닿는 거리는 " + n(pat.tail.reach) + "칸이다(모델의 꼬리는 닿는 거리에 맞춘다)");
add();

// ── 6. 2026-11-29에 정한 것 ──
add("## 6. 이동 속도와 3택의 연출 속도 (디렉터가 2026-11-29에 정함)");
add();
add("### 이동 속도");
add();
add("디렉터(2026-11-29): 플레이어의 걷기가 느리다. 이동 속도 퍼크 대신 기본 속도를 올린다. 후보(걷기 7 / 8.5 / 10)를 해 보고 **걷기 " + n(P.speed) + "**로 정했다. 구르기 속도는 걷기의 2배를 유지하고 구르기 시간(" + n(P.rollTime) + "초)과 무적(" + n(P.rollInvuln) +
  "초), 쿨타임은 그대로다. 침식 제단의 이동 속도 버프는 그대로이고, 퍼크·유물에 이동 속도 효과는 넣지 않는다");
add();
// 그전 값(2026-11-29에 바꾸기 전): 무엇이 달라졌는지 견주려고 적어 둡니다
const cands = [{ name: "그전(걷기 7)", speed: 7, rollSpeed: 14 }, { name: "지금(걷기 " + n(P.speed) + ")", speed: P.speed, rollSpeed: P.rollSpeed }];
const buff = (CONFIG.altar.outcomes.find(function (o) { return o.kind === "speed"; }) || { amount: 0 }).amount;
table(["", "걷기(초당)", "구르기 속도(초당)", "구르기 거리", "그 가운데 무적인 거리", "침식 제단의 이동 속도 버프(+" + buff + "%) 중 걷기"], cands.map(function (c) {
  return [c.name, n(c.speed) + "칸", n(c.rollSpeed) + "칸", "**" + n(c.rollSpeed * P.rollTime) + "칸**", n(c.rollSpeed * P.rollInvuln) + "칸", n(c.speed * (1 + buff / 100)) + "칸"];
}));
add("#### 피하는 기준");
add();
add("\"구르기\" = 구르기 한 번의 이동 거리만으로 범위를 벗어나는지. \"걷기\" = 예고를 보고 " + REACT + "초 뒤에 움직이기 시작해 예고가 끝날 때까지 걸은 거리로 벗어나는지. \"구르고 걷기\" = 같은 때에 구르고 남은 예고 시간 동안 이어서 걸은 거리(반응 시간 " + REACT + "초는 어림이다). 무적 시간으로 판정의 순간을 넘기는 것은 그전과 같다(무적 " + n(P.rollInvuln) + "초는 그대로)");
add();
(function () {
  const pr = P.radius;
  const rows = [];
  const row = function (name, need, windup, note) {
    rows.push([name, n(Math.round(need * 100) / 100) + "칸"].concat(cands.map(function (c) {
      const roll = c.rollSpeed * P.rollTime;
      const walk = c.speed * Math.max(0, windup - REACT);
      const both = roll + c.speed * Math.max(0, windup - REACT - P.rollTime);   // 보자마자(반응 뒤) 구르고, 남은 예고 시간 동안 이어서 걸음
      return ok(roll > need) + " / " + ok(walk > need) + " / " + ok(both > need);
    })).concat([note]));
  };
  const touch = bossR + pr;                 // 용에게 바짝 붙은 거리
  const sword = S.attackRange + bossR;      // 검이 겨우 닿는 거리
  const chord = function (d, arc) { return 2 * d * Math.sin(arc / 4); };   // 부채꼴의 한가운데에서 가장자리까지의 직선 거리
  row("용의 할퀴기: 뒤로(바짝 붙은 자리 " + n(touch) + "칸에서)", pat.claw.reach - touch, pat.claw.windup, "닿는 거리 " + n(pat.claw.reach) + "칸 밖으로");
  row("용의 할퀴기: 뒤로(검이 겨우 닿는 " + n(sword) + "칸에서)", pat.claw.reach - sword, pat.claw.windup, "");
  row("용의 할퀴기: 옆으로(정면 한가운데, " + n(sword) + "칸에서)", chord(sword, pat.claw.arc), pat.claw.windup, "부채꼴 " + deg(pat.claw.arc) + "의 가장자리까지");
  row("용의 꼬리: 바깥으로(바짝 붙은 자리에서)", pat.tail.reach + pr - touch, pat.tail.windup, "닿는 거리 " + n(pat.tail.reach) + " + 몸 " + n(pr) + "칸 밖으로");
  row("용의 꼬리: 바깥으로(검이 겨우 닿는 " + n(sword) + "칸에서)", pat.tail.reach + pr - sword, pat.tail.windup, "");
  row("용의 돌진: 옆으로(띠의 한가운데에서)", touch, pat.charge.windup, "몸끼리 닿는 " + n(touch) + "칸 밖으로");
  const backD = pat.backstep.near + pat.backstep.dist;
  row("용의 브레스: 옆으로(백스텝 뒤 " + n(backD) + "칸, 한가운데에서)", chord(backD, pat.breath.arc), pat.breath.windup, "부채꼴 " + deg(pat.breath.arc) + "의 가장자리까지");
  row("용의 브레스: 옆으로(끝자락 " + n(pat.breath.range) + "칸, 한가운데에서)", chord(pat.breath.range, pat.breath.arc), pat.breath.windup, "끝자락에서는 뒤로 물러나는 편이 가깝다");
  row("근접 몹의 휘두르기: 뒤로(예고가 시작되는 " + n(T.melee.melee.start) + "칸에서)", T.melee.melee.reach - T.melee.melee.start, T.melee.melee.windup, "");
  row("돌진 몹: 옆으로(띠의 한가운데에서)", E.radius + pr, T.lunger.lunge.windup, "");
  table(["패턴과 피하는 길", "벗어나야 할 거리"].concat(cands.map(function (c) { return c.name + ": 구르기 / 걷기 / 구르고 걷기"; })).concat(["비고"]), rows);
  // 휩쓸기 브레스: 무적 구르기로 불길을 거슬러 지나갈 수 있는 거리
  const s = pat.breath.sweep;
  const omega = s.sweepAngle / s.fire;
  const through = cands.map(function (c) { return c.name + " " + n(Math.round(c.rollSpeed * P.rollInvuln / (s.arc - omega * P.rollInvuln) * 10) / 10) + "칸"; }).join(" → ");
  add("- **휩쓸기 브레스(2페이즈)**: 불길(" + deg(s.arc) + ")이 초당 " + deg(omega) + "로 돈다. 불길을 거슬러 무적 구르기(" + n(P.rollInvuln) + "초)로 지나갈 수 있는 것은 용의 가운데에서 **" + through + " 안**이다(그보다 멀면 불길의 폭이 넓어 무적이 끝나기 전에 못 빠져나온다)");
  add("- **사수의 투사체**(초당 " + n(T.shooter.projectile.speed) + "칸): 걷기(" + n(P.speed) + ")보다 " + (P.speed > T.shooter.projectile.speed ? "느려서 등지고 걸으면 따라오지 못한다" : "빨라서 옆으로 비켜야 한다(그전과 같다)"));
  add("- **몹과의 거리**: 걷는 속도는 근접 몹 " + n(T.melee.speed) + ", 돌진 몹 " + n(T.lunger.speed) + ", 사수 " + n(T.shooter.speed) + ", 침식술사 " + n(T.eroder.speed) + ", 신속 엘리트(근접) " + n(T.melee.speed * E.eliteTraits.list.swift.speedMult) + ", 용 " + n(T.boss.speed) +
    "칸이다(전부 플레이어보다 느리다). 몹과 용의 속도는 바꾸지 않았다");
  add("- 구르기 거리가 늘어서 퍼크 \"질주 베기\"(구르기 경로의 적에게 피해)가 닿는 길이도 4.2 → " + n(rollDist) + "칸이 됐다");
  add();
})();

// 3택 연출
add("### 퍼크 3택의 연출 속도");
add();
add("디렉터(2026-11-29): 퍼크가 나오는 연출이 조금 느리다. 후보(1 / 0.75 / 0.6배)를 보고 **" + n(CONFIG.ui.perkCard.revealSpeed) + "배**로 정했다(" + key("ui.perkCard.revealSpeed") +
  "). 3택이 뜬 뒤 고를 수 있을 때까지의 모든 연출 시간에 이 배수를 곱한다. 등급 색과 점등의 모양(곡선)은 그대로다. 아래 표의 \"설정값\"은 배수를 곱하기 전의 값이다");
add();
(function () {
  const ui = CONFIG.ui;
  const ig = ui.ignite;
  const tr = ui.perkCard.textReveal;
  const k = ui.perkCard.revealSpeed;
  // ui/ignite.js의 igniteStableAt과 같은 계산: 곡선에서 마지막 밝기가 유지되기 시작하는 때
  let stable = ig.keys[ig.keys.length - 1][0];
  const last = ig.keys[ig.keys.length - 1][1];
  for (let i = ig.keys.length - 1; i >= 0 && ig.keys[i][1] === last; i--) stable = ig.keys[i][0];
  stable *= ig.duration;
  const blocks = 5;
  const body = (blocks - 1) * tr.stagger + tr.block;
  const fullDone = function (index, mythic) { return (mythic ? ui.mythicReveal.igniteAt : index * ig.stagger) + stable + body; };
  const quickDone = function (index) { return index * ig.stagger + tr.quick; };
  const two = function (value) { return n(value) + " → **" + n(value * k) + "초**"; };
  table(["단계", "설정값 → 지금(× " + n(k) + ")", "config 키"], [
    ["(창이 뜨기 전) 구슬을 다 받은 뒤의 틈", n(CONFIG.xp.pickDelay) + "초(배수를 곱하지 않는다)", key("xp.pickDelay") + " (레벨업·엘리트 3택만)"],
    ["창이 뜸", "0초(바로. 서서히 나타나는 연출 없음)", "-"],
    ["카드가 하나씩 켜지기 시작하는 간격", two(ig.stagger) + "(둘째 장), " + two(ig.stagger * 2) + "(셋째 장)", key("ui.ignite.stagger")],
    ["점등(네온이 깜빡이며 켜짐)", "켜지기 시작해 " + two(stable) + "에 빛이 안정된다", key("ui.ignite.duration") + ", " + key("ui.ignite.keys")],
    ["내용이 위에서 아래로 나타남", "블록 " + blocks + "개: " + two(body), key("ui.perkCard.textReveal.stagger") + ", " + key("….block")],
    ["입력을 받기 시작(클릭이 \"고르기\"가 됨)", two(fullDone(2, false)) + "(셋째 장의 내용이 다 보인 때). 그전의 클릭은 연출을 건너뛸 뿐이다", "위의 합"],
    ["신화 등급이 있을 때", two(fullDone(0, true)), key("ui.mythicReveal")],
    ["짧은 연출(한 방에서 둘째 3택부터, 리롤한 뒤)", two(quickDone(2)), key("ui.perkCard.textReveal.quick")],
    ["넓은 시야(카드 4장)", two(fullDone(3, false)), "-"],
    ["(고른 뒤) 고른 카드가 밝아지고 창이 닫힘", n(ui.perkCard.pickTime) + "초(배수를 곱하지 않는다)", key("ui.perkCard.pickTime")],
  ]);
})();

// ── 7. 코드의 동작 ──
add("## 7. 알아 둘 코드의 동작 (고치지 않았다)");
add();
add("시트의 숫자만 보면 놓치기 쉬운 것과, 서로 기준이 다른 것이다. F단계에서는 판정 방식을 바꾸지 않았다");
add();
const notes = [
  "**검사의 공격은 휘두르는 즉시 판정이다.** 예비 동작도 \"공격이 닿는 순간\"도 따로 없다. 애니메이션에 예비 동작을 넣으려면 판정을 늦추는 규칙 변경이 필요하다(지금은 하지 않았다)",
  "**닿는 거리의 기준이 공격마다 다르다.** 용의 할퀴기와 몹의 휘두르기는 플레이어의 몸 가운데가 닿는 거리 안일 때 맞고, 용의 꼬리는 닿는 거리 + 플레이어의 몸 반지름(" + n(P.radius) + "칸) 안일 때 맞는다. 그래서 꼬리는 바닥의 보라 표시(" + n(pat.tail.reach) + "칸)보다 " + n(P.radius) + "칸 밖에 서 있어도 맞는다",
  "**용의 브레스는 보통 두 번 맞지만 세 번 맞을 수도 있다.** 불길 " + n(pat.breath.fire) + "초 동안 서 있으면 맞은 뒤 무적(" + n(P.invulnTime) + "초)이 끝날 때마다 맞는데, 불길의 길이가 무적의 딱 두 배라서 프레임이 맞아떨어지면 불길의 마지막 프레임에 세 번째로 맞는다(흐름 확인에서 한 번 나왔다)",
  "돌진(몹, 용)의 바닥 띠는 몸의 폭이다. 맞는 것은 몸끼리 닿을 때라서, 플레이어의 가운데로 재면 띠보다 " + n(P.radius) + "칸 넓다(눈에 보이는 몸끼리는 맞다)",
  "플레이어의 휘두르기는 적이 1칸 안에 있으면 방향과 관계없이 맞는다(코드의 상수 1.0. `combat.js`). 몹의 휘두르기와 용의 공격도 몸 안에 겹쳐 있으면 방향과 관계없이 맞는다",
  "히트 스톱 0.05초와 베기 궤적이 보이는 시간 0.14초는 `config.js`가 아니라 코드에 적힌 상수다(`combat.js`, `player.js`)",
  "히트 스톱 동안에는 게임 시간이 멈추므로, 맞히고 있을 때의 실제 공격 간격은 " + n(S.attackCooldown) + "초가 아니라 " + n(S.attackCooldown + 0.05) + "초다",
  "구르기의 무적(" + n(P.rollInvuln) + "초)은 구르기 시간(" + n(P.rollTime) + "초)보다 짧다. 구르기의 마지막 " + n((P.rollTime - P.rollInvuln) * FPS) + "프레임은 맞는다",
  laterFloor + "부터 몹의 예고가 " + Math.round((1 - later.windup / used[0].windup) * 100) + "% 짧아진다. 같은 몹의 예비 동작 길이가 구간마다 다르다(5번: 재생 속도로 맞춘다)",
  "엘리트의 \"신속\"은 빈틈을 0.7배로 줄인다. 회수 동작이 그만큼 짧게 끊긴다",
  "몹은 예고와 돌진 중에 맞아도 멈칫하지 않는다. 피격 동작은 쫓는 중과 빈틈에서만 나온다. 용은 언제나 멈칫하지 않는다",
  "사수와 침식술사의 \"다시 쓰기까지\"는 예고를 시작한 때부터 잰다(빈틈이 끝난 때부터가 아니다)",
  "한 방에서 동시에 예고할 수 있는 몹의 수가 정해져 있다(" + used.map(function (tier, i) { return ZONES[i] + " " + tier.maxWindups; }).join(" / ") + "마리). 자리가 없으면 공격할 거리에서 서서 기다린다(대기 자세가 필요하다)",
];
for (const note of notes) add("- " + note);
add();

writeFileSync(OUT, out.join("\n"), "utf8");
console.log("만들었습니다: " + path.relative(ROOT, OUT) + " (" + out.length + "줄)");
