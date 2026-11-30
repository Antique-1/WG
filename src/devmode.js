import { CONFIG } from "./config.js";
import { game } from "./state.js";
import { skipTower, jumpToFloor } from "./run.js";
import { refreshShop } from "./shop.js";
import { refreshRelicStand, repaintLobby } from "./lobby.js";
import { repaintRoom } from "./room.js";
import { preloadStoneFrames, setStoneFrame, stoneFrameIndex, stoneFrameName } from "./ui/perkcard.js";
import { setHitView, hitViewOn } from "./hitview.js";
import { setPerfView, perfViewOn } from "./perf.js";
import { setEnvNeon, envNeonOn, setBossLook, bossLookName } from "./neon.js";
import { addXp } from "./progress.js";
import { availableRelics, takeRelic, perkById, startRelics, setStartRelic, relicById } from "./perk.js";
import { showToast } from "./toast.js";
import { player, setPlayerModel, playerModelOn, setCharacterModel, characterModelOn, playerModelName } from "./player.js";
import { spawnMob, spawnElite } from "./enemy.js";
import { pickCells, warnCells, releaseOwner } from "./erosion.js";
import { forceBossPattern, setBossHalf, fillBossErosion } from "./boss.js";

// ─────────────────────────────────────────────
// 개발자 모드(디렉터, 2026-11-23): 정비소와 보스전, 탑의 뒤쪽 층을 빨리 시험하려고 넣은 확인용 패널
//
// 오른쪽 위의 "개발자 모드" 버튼이나 ` 키(숫자 1의 왼쪽)로 패널을 엽니다. 패널에서 할 수 있는 것
//   탑 건너뛰기    시작 로비나 탑 안에서 누르면 바로 정비소로 갑니다(run.js의 skipTower. 상인과 대문이 열린 상태. 가진 퍼크와 남은 시간은 그대로)
//   층 이동        탑 안에서 적은 층의 일반 전투 방으로 바로 갑니다(run.js의 jumpToFloor. 2026-11-24: 20층 근처와 넷째 구간을 빨리 확인하려고).
//                  20을 적으면 마지막 층이라 그 방을 끝내면 정비소로 가는 문이 열립니다
//   남은 시간      숫자를 적으면 시계가 그 값으로 바뀝니다(상인 창이 열려 있으면 창도 바로 따라갑니다. 정비소의 상인은 시간으로 삽니다).
//                  확인용입니다: 게임에는 시간을 늘리는 수단이 없습니다
//   경험치 더하기  탑 안에서 적은 만큼의 경험치를 더합니다(2026-11-27). 오른 레벨의 3택은 그 방을 끝낼 때 뜹니다
//   유물 주기      가지지 않은 유물을 차례로 하나씩 줍니다(2026-11-27. B-2단계. 탑, 정비소, 보스전 어디서나)
//   퍼크 주기 / 등급 바꾸기  고른 퍼크를 고른 등급으로 줍니다(2026-11-28. D-1단계. 새 퍼크가 목록의 앞에 있습니다).
//                  하나만 가지는 퍼크는 그 등급으로 바뀌고(이미 가졌으면 등급만 바뀜), "항상" 퍼크는 그 등급으로 하나 더해집니다.
//                  세트 진행도도 같이 오릅니다(마법 칼날의 칼날 수를 볼 때: 연타 퍼크를 3개, 6개까지 줍니다)
//   펫 수 바꾸기   그림자 펫의 수를 0 → 1 → 2 → 3 → 0으로 차례로 바꿉니다(2026-11-28. D-2단계). 가진 퍼크를 고쳐서 맞춥니다:
//                  1마리 = 그림자 펫(없으면 일반 등급으로 줌), 2 · 3마리 = 무리를 한 번 · 두 번, 0마리 = 그림자 펫과 무리를 뺌.
//                  소환 계열의 다른 퍼크(맹공, 연계, 대신 맞기, 표식)는 위의 "퍼크 주기"로 줍니다(소환 퍼크가 목록의 맨 앞)
//   플레이어 편 색 후보 색(CONFIG.colors.allyVariants)을 차례로 바꿉니다. 그 뒤에 나오는 마법 칼날, 번개, 균열, 궤적부터 새 색입니다
//                  (돈과 리롤권 칸은 2026-11-27에 재화·돈·리롤권과 같이 없앴습니다)
//   성능 표시      초당 프레임, 한 프레임의 그리기 호출 수, 삼각형 수를 오른쪽 위에 적습니다(2026-11-29. G-1단계. perf.js)
//   시험 모델      캐릭터 자리에 시험용 막대 인형(뼈대 있는 모델, 동작 idle·attack, 팔레트 텍스처, 손 뼈에 붙인 검)을 넣거나 도형으로 되돌립니다.
//                  모델을 받아 게임에 넣는 길(models.js, actor.js)이 동작하는지 보는 확인용입니다. 켜면 그 모델의 숫자(삼각형, 뼈, 재질, 동작의 길이)가 알림과 콘솔에 나옵니다
//   환경 네온      탑의 방(네 구간 전부)의 벽 윗선에 늘 켜진 네온관을 끄고 켭니다(neon.js. 기본은 켜짐: 디렉터, 2026-11-29)
//   보스 방 후보   보스 방의 여러 색 조합을 지금 모습 → A → B → C로 차례로 바꿉니다(neon.js. 그레이박스)
//   (캐릭터 색 후보 / 적 색 후보의 버튼은 디렉터가 고른 뒤 2026-11-29에 없앴습니다)
//   먹 그림자      "먹 그림자: 캐릭터 / 적 / 환경"은 그 묶음의 진하기를 끔 → 60 → 80 → 100%로 차례로 바꾸고, "먹 색"은 검정 ↔ 바이옴을 바꿉니다(2026-11-30. G-3단계. ink.js).
//                  "먹 빛 방향"은 경계를 내는 빛의 방향 후보(해 그대로 / 낮은 해 / 옆 / 뒤)를 차례로 바꿉니다(해 그대로면 화면에 보이는 면이 거의 다 밝은 쪽이라 견줘 보라고 붙였습니다).
//                  환경의 값과 먹 색은 방을 그릴 때 정해지므로 누르면 지금 방(로비 맵이면 로비)의 겉모습을 다시 그립니다. **디렉터가 고른 뒤에는 버튼과 후보 목록(ink.steps)을 지웁니다**
//   몹 소환        탑 안에서 고른 종류의 몹 한 마리를 놓습니다(2026-11-27. C-1단계. enemy.js의 spawnMob. 플레이어에게서 떨어진 빈 곳에)
//   엘리트 소환    고른 종류를 키우고 고른 특성(신속, 침식 흔적)을 붙인 엘리트 한 마리(enemy.js의 spawnElite)
//   칸 침식 켜기   켜 두는 동안 CONFIG.erosion.devEvery초마다 캐릭터 둘레의 칸을 침식시킵니다(침식술사의 반경·칸 수·남는 시간과 같음).
//                  끄면 그 칸들이 꺼집니다. 침식 칸의 겉모습과 시간 손실을 혼자 확인할 때 씁니다
//   용(보스전에서만. 2026-11-27. C-2단계): 패턴 실행(고른 패턴을 지금 바로. 거리와 연속 방지를 무시), 보스 체력 50%로(2페이즈로 넘어감),
//                  침식 즉시 최대(바닥의 40%까지 예고 없이 바로 침식. boss.js의 forceBossPattern, setBossHalf, fillBossErosion)
//   석판 질감      퍼크 카드의 석판 틀의 그림을 지금 → 약하게 → 중간 → 강하게 → 큰 붓으로 차례로 바꿉니다(2026-11-30. 디렉터가 만든 후보 넷. ui/perkcard.js의 setStoneFrame).
//                  틀의 그림만 바뀌고(금, 깨진 자국, 홈, 네온, 안쪽 판, 글자는 그대로) 카드가 떠 있는 동안에도 바로 바뀝니다. 새로고침하면 "지금"으로 돌아갑니다.
//                  **디렉터가 고른 뒤에는 버튼과 후보 목록(ui.perkCard.stoneCandidates), 후보 그림을 지웁니다**
// 패널은 게임을 멈추지 않습니다. 패널 안의 키 입력과 클릭은 게임에 전해지지 않습니다(숫자를 적다가 캐릭터가 공격하거나 구르지 않게)
// 켜고 끄는 값은 CONFIG.devMode. 꺼져 있으면 버튼도 키도 없습니다. 과제 제출 전에 끕니다
// 값을 직접 바꾸는 확인용 기능이라 기록(record.js)에는 손대지 않습니다. 다만 이렇게 깬 판도 기록에는 남으니 제출용 기록을 남길 때는 쓰지 않습니다
// ─────────────────────────────────────────────

const toggleEl = document.getElementById("devToggle");
const panelEl = document.getElementById("devPanel");
const skipEl = document.getElementById("devSkip");
const floorEl = document.getElementById("devFloor");
const jumpEl = document.getElementById("devJump");

// 패널에서 바꿀 수 있는 값들: 입력 칸의 id → game의 항목
const FIELDS = [
  { input: document.getElementById("devTime"), key: "time", min: 1 },
];
const xpEl = document.getElementById("devXp");
const xpAddEl = document.getElementById("devXpAdd");
const relicEl = document.getElementById("devRelic");
const relicGroupEl = document.getElementById("devRelicGroup");
const startRelicEl = document.getElementById("devStartRelic");
const perkEl = document.getElementById("devPerk");
const perkGradeEl = document.getElementById("devPerkGrade");
const perkGiveEl = document.getElementById("devPerkGive");
const allyEl = document.getElementById("devAlly");
const petsEl = document.getElementById("devPets");
const hitViewEl = document.getElementById("devHitView");
const perfEl = document.getElementById("devPerf");
const modelEl = document.getElementById("devModel");
const charModelEl = document.getElementById("devCharModel");
const neonEl = document.getElementById("devNeon");
const bossLookEl = document.getElementById("devBossLook");
// 먹 그림자의 버튼: 묶음마다 하나 + 먹 색
const INK_BUTTONS = [
  { el: document.getElementById("devInkAlly"), group: "ally", name: "캐릭터" },
  { el: document.getElementById("devInkEnemy"), group: "enemy", name: "적" },
  { el: document.getElementById("devInkEnv"), group: "env", name: "환경" },
];
const inkColorEl = document.getElementById("devInkColor");
const inkLightEl = document.getElementById("devInkLight");
const stoneEl = document.getElementById("devStone");
const mobKindEl = document.getElementById("devMobKind");
const mobEl = document.getElementById("devMob");
const eliteEl = document.getElementById("devElite");
const swiftEl = document.getElementById("devTraitSwift");
const trailEl = document.getElementById("devTraitTrail");
const erosionEl = document.getElementById("devErosion");
const bossPatternEl = document.getElementById("devBossPattern");
const bossForceEl = document.getElementById("devBossForce");
const bossHalfEl = document.getElementById("devBossHalf");
const bossErosionEl = document.getElementById("devBossErosion");
const DEV_OWNER = "dev";   // 개발자 모드가 만든 침식 칸의 주인(끌 때 이 이름으로 꺼집니다)
let erosionOn = false;
let erosionTimer = null;

let open = false;

function setOpen(next) {
  open = next;
  panelEl.classList.toggle("show", open);
  toggleEl.classList.toggle("on", open);
  if (open) sync();
  else if (document.activeElement && panelEl.contains(document.activeElement)) document.activeElement.blur();
}

// 패널의 글을 지금 게임의 값에 맞춥니다(적고 있는 칸은 건드리지 않습니다)
function sync() {
  for (const field of FIELDS) {
    if (document.activeElement === field.input) continue;
    const text = String(Math.floor(game[field.key]));
    if (field.input.value !== text) field.input.value = text;
  }
  // 건너뛸 수 있는 때: 시작 로비, 탑 안
  const inTower = game.phase === "farming";
  const canSkip = inTower || (game.phase === "lobby" && game.lobbyStage === "start");
  skipEl.disabled = !canSkip;
  skipEl.textContent = canSkip ? "탑 건너뛰기 → 정비소" : game.phase === "lobby" ? "탑 건너뛰기 (이미 정비소)" : "탑 건너뛰기 (지금은 못 씀)";
  // 층 이동은 탑 안에서만. 적고 있지 않을 때는 칸에 지금 층을 보여 줍니다
  floorEl.max = String(CONFIG.run.maxFloor);
  if (document.activeElement !== floorEl) floorEl.value = String(game.floor);
  jumpEl.disabled = !inTower;
  jumpEl.textContent = inTower ? "그 층으로 이동 (1 ~ " + CONFIG.run.maxFloor + ")" : "층 이동 (탑 안에서만)";
  xpAddEl.disabled = !inTower;
  xpAddEl.textContent = inTower ? "경험치 더하기 (지금 Lv " + game.level + ")" : "경험치 더하기 (탑 안에서만)";
  const relicsLeft = availableRelics(relicGroupEl.value).length;
  relicEl.disabled = relicsLeft === 0 || game.phase === "result";
  relicEl.textContent = relicsLeft > 0 ? "유물 주기 (이 묶음에 남은 " + relicsLeft + "개)" : "유물 주기 (이 묶음은 전부 가짐)";
  const startRelic = game.startRelic ? relicById(game.startRelic) : null;
  startRelicEl.disabled = game.phase === "result";
  startRelicEl.textContent = "시작 유물 바꾸기 (지금 " + (startRelic ? startRelic.name : "없음") + ")";
  allyEl.textContent = "플레이어 편 색: " + CONFIG.colors.allyVariants[CONFIG.colors.allyVariant].name + " (눌러서 다음)";
  petsEl.textContent = "펫 수 바꾸기 (지금 " + devPetCount() + "마리)";
  hitViewEl.textContent = "판정 보기: " + (hitViewOn() ? "켜짐" : "꺼짐");
  perfEl.textContent = "성능 표시: " + (perfViewOn() ? "켜짐" : "꺼짐");
  modelEl.textContent = "시험 모델(막대 인형): " + (playerModelOn() ? "켜짐" : "꺼짐");
  charModelEl.textContent = "캐릭터 모델: " + (characterModelOn() ? "켜짐" : "꺼짐(도형)");
  neonEl.textContent = "환경 네온(탑의 벽 윗선): " + (envNeonOn() ? "켜짐" : "꺼짐");
  bossLookEl.textContent = "보스 방 후보: " + bossLookName() + " (눌러서 다음)";
  for (const button of INK_BUTTONS) button.el.textContent = "먹 그림자: " + button.name + " " + inkLabel(CONFIG.ink.amount[button.group]) + " (눌러서 다음)";
  inkColorEl.textContent = "먹 색: " + (CONFIG.ink.color === "biome" ? "바이옴" : "검정") + " (눌러서 바꿈)";
  inkLightEl.textContent = "먹 빛 방향: " + CONFIG.ink.lights[CONFIG.ink.light].name + " (눌러서 다음)";
  stoneEl.textContent = "석판 질감: " + stoneFrameName() + " (눌러서 다음)";
  mobEl.disabled = !inTower;
  eliteEl.disabled = !inTower;
  erosionEl.textContent = erosionOn ? "칸 침식 끄기" : "칸 침식 켜기";
  const inBoss = game.phase === "boss";
  bossForceEl.disabled = !inBoss;
  bossHalfEl.disabled = !inBoss || game.bossPhase >= 2;
  bossErosionEl.disabled = !inBoss;
}

// 먹 그림자의 진하기를 글로("끔" / "60%")
function inkLabel(amount) {
  return amount > 0 ? Math.round(amount * 100) + "%" : "끔";
}

// 방을 그릴 때 정해지는 색(환경의 옆면, 바닥의 그림자)이 바뀌었을 때: 지금 있는 곳의 겉모습만 다시 그립니다
function repaintPlace() {
  if (game.phase === "lobby") repaintLobby();
  else repaintRoom();
}

// 칸 침식 켜기: 침식술사가 하는 것처럼 캐릭터 둘레의 칸을 예고 → 침식시킵니다(탑과 보스전에서, 게임이 멈춰 있지 않을 때만)
function devErode() {
  if (game.paused || (game.phase !== "farming" && game.phase !== "boss")) return;
  const er = CONFIG.enemy.types.eroder.erode;
  const count = er.cells[0] + Math.floor(Math.random() * (er.cells[1] - er.cells[0] + 1));
  warnCells(pickCells(player.position.x, player.position.z, er.radius, count), DEV_OWNER, er.life);
}

// 지금 가진 퍼크로 정해지는 펫의 수(대신 맞아 잠깐 사라진 것과 관계없이)
function devPetCount() {
  if (!game.perks.shadowPet) return 0;
  return Math.min(CONFIG.pet.max, 1 + (game.perks.pack ? game.perks.pack.picks : 0));
}

// 개발자 모드를 켭니다(main.js가 게임을 켤 때 한 번 부릅니다). CONFIG.devMode가 꺼져 있으면 아무것도 하지 않습니다
export function initDevMode() {
  if (!CONFIG.devMode) return;
  toggleEl.classList.add("show");
  // 버튼을 누른 뒤에는 버튼에서 손을 뗍니다(blur): 버튼이 키 입력을 쥐고 있으면 아래의 "게임에 전하지 않기"에 걸려 이동과 E 키가 듣지 않습니다(2026-11-27에 고침)
  toggleEl.addEventListener("click", function () {
    setOpen(!open);
    toggleEl.blur();
  });
  window.addEventListener("keydown", function (e) {
    if (e.code === "Backquote" && !e.repeat) setOpen(!open);
  });

  // 패널과 버튼 안의 입력은 게임에 전하지 않습니다(input.js와 main.js는 window에서 듣습니다)
  for (const el of [panelEl, toggleEl]) {
    for (const type of ["keydown", "keyup", "mousedown", "mouseup"]) {
      el.addEventListener(type, function (e) {
        if (type === "keydown" && e.code === "Backquote") return;   // 패널을 닫는 키는 통과
        e.stopPropagation();
      });
    }
  }

  for (const field of FIELDS) {
    field.input.addEventListener("input", function () {
      const value = Math.max(field.min || 0, Math.floor(Number(field.input.value) || 0));
      game[field.key] = value;
      refreshShop();   // 상인 창이 열려 있으면 남은 시간, 고를 수 있는 횟수를 다시 그립니다
    });
  }

  skipEl.addEventListener("click", function () {
    if (skipTower()) showToast("개발자 모드: 탑을 건너뜁니다");
    sync();
  });

  // 경험치 더하기: 탑 안에서만. 레벨이 오르면 그 방을 끝낼 때 오른 만큼 3택이 뜹니다(floor.js)
  xpAddEl.addEventListener("click", function () {
    if (game.phase !== "farming") return;
    const amount = Math.max(1, Math.floor(Number(xpEl.value) || 0));
    const before = game.level;
    addXp(amount, null, null);
    showToast("개발자 모드: 경험치 +" + amount + (game.level > before ? " (Lv " + before + " → " + game.level + ")" : ""));
    sync();
  });

  // 유물 주기(묶음별로. 2026-11-29): 고른 묶음에서 가지지 않은 것 가운데 목록의 첫 번째를 줍니다(HUD의 유물 줄로 날아갑니다).
  // 시작 묶음의 유물을 이렇게 주면 "가진 유물"이 될 뿐입니다: 시작할 때만 하는 일(퍼크를 줌, 전체 시간을 줄임)은 아래의 "시작 유물 바꾸기"가 합니다
  for (const key in CONFIG.relics.groups) {
    const option = document.createElement("option");
    option.value = key;
    option.textContent = CONFIG.relics.groups[key];
    relicGroupEl.appendChild(option);
  }
  relicGroupEl.value = "climb";
  relicGroupEl.addEventListener("change", function () {
    sync();
    relicGroupEl.blur();
  });
  relicEl.addEventListener("click", function () {
    const left = availableRelics(relicGroupEl.value);
    if (left.length === 0) return;
    takeRelic(left[0].id, null, "dev");
    showToast("개발자 모드: 유물 " + left[0].name);
    refreshShop();
    sync();
    relicEl.blur();
  });

  // 시작 유물 바꾸기: 없음 → 시작 유물을 차례로 → 없음. 시작 로비에서는 진열대에서 고른 것과 똑같습니다(퍼크, 전체 시간까지).
  // 탑이나 정비소에서는 유물만 바뀝니다(그전 유물이 준 퍼크와 시계는 그대로. perk.js의 setStartRelic)
  startRelicEl.addEventListener("click", function () {
    const list = startRelics();
    let index = list.findIndex(function (r) { return r.id === game.startRelic; });
    let next = null;
    for (let step = 0; step < list.length; step++) {
      index += 1;
      if (index >= list.length) break;                // 끝까지 갔으면 "없음"
      if (!game.relics[list[index].id]) { next = list[index]; break; }   // 등반 중에 이미 얻은 것은 건너뜁니다
    }
    setStartRelic(next ? next.id : null, null);
    showToast("개발자 모드: 시작 유물 " + (next ? next.name : "없음"));
    refreshRelicStand();
    refreshShop();
    sync();
    startRelicEl.blur();
  });

  // 퍼크 주기 / 등급 바꾸기: 목록은 소환 계열을 맨 앞에, 그다음 눈에 보이는 퍼크(effect가 있는 것), 나머지를 뒤에
  const rank = function (p) { return p.family === "summon" ? 0 : p.effect ? 1 : 2; };
  const perkOrder = CONFIG.base.perks.slice().sort(function (a, b) { return rank(a) - rank(b); });
  for (const perk of perkOrder) {
    const option = document.createElement("option");
    option.value = perk.id;
    option.textContent = CONFIG.base.families[perk.family].name + " · " + perk.name;
    perkEl.appendChild(option);
  }
  CONFIG.grades.forEach(function (grade, index) {
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = grade.name;
    perkGradeEl.appendChild(option);
  });
  perkGiveEl.addEventListener("click", function () {
    const perk = perkById(perkEl.value);
    const rarity = Number(perkGradeEl.value);
    if (!perk || game.phase === "result") return;
    const owned = game.perks[perk.id];
    if (owned && perk.when !== "always") {
      // 하나만 가지는 퍼크: 등급만 바꿉니다(내릴 수도 있습니다. 게임에서는 높은 등급으로만 바뀝니다)
      owned.each = [rarity];
      owned.rarity = rarity;
      owned.total = perk.values[rarity];
    } else if (owned) {
      owned.each.push(rarity);
      owned.picks += 1;
      owned.total += perk.values[rarity];
      owned.rarity = Math.max(owned.rarity, rarity);
    } else {
      game.perks[perk.id] = { rarity: rarity, total: perk.values[rarity], picks: 1, each: [rarity] };
    }
    showToast("개발자 모드: " + perk.name + " [" + CONFIG.grades[rarity].name + "]");
    refreshShop();
    perkGiveEl.blur();
  });
  // 펫 수 바꾸기: 0 → 1 → 2 → 3 → 0. 가진 퍼크(그림자 펫, 무리)를 고쳐서 맞춥니다. 등급은 이미 가진 것이 있으면 그대로, 없으면 일반
  petsEl.addEventListener("click", function () {
    if (game.phase === "result") return;
    const next = (devPetCount() + 1) % (CONFIG.pet.max + 1);
    const give = function (id, picks) {
      const perk = perkById(id);
      const rarity = game.perks[id] ? game.perks[id].rarity : 0;
      if (picks <= 0) { delete game.perks[id]; return; }
      const each = [];
      for (let i = 0; i < picks; i++) each.push(rarity);
      game.perks[id] = { rarity: rarity, total: perk.values[rarity] * picks, picks: picks, each: each };
    };
    give("shadowPet", next > 0 ? 1 : 0);
    give("pack", next - 1);
    showToast("개발자 모드: 펫 " + next + "마리");
    refreshShop();
    petsEl.blur();
    sync();
  });
  // 판정 보기(F단계. 2026-11-29. hitview.js): 몸 반지름(원)과 공격 범위(부채꼴, 띠)를 무채색 선으로 그립니다. 다시 누르면 끕니다
  hitViewEl.addEventListener("click", function () {
    setHitView(!hitViewOn());
    showToast("개발자 모드: 판정 보기 " + (hitViewOn() ? "켜짐" : "꺼짐"));
    hitViewEl.blur();
    sync();
  });
  // (이동 속도 후보와 3택 연출 속도의 버튼은 디렉터가 값을 고른 뒤 없앴습니다. 2026-11-29: 걷기 8 · 구르기 16, 연출 0.75배. config.js)
  // 플레이어 편 색: 후보를 차례로
  allyEl.addEventListener("click", function () {
    const ids = Object.keys(CONFIG.colors.allyVariants);
    CONFIG.colors.allyVariant = ids[(ids.indexOf(CONFIG.colors.allyVariant) + 1) % ids.length];
    showToast("개발자 모드: 플레이어 편 색 " + CONFIG.colors.allyVariants[CONFIG.colors.allyVariant].name);
    allyEl.blur();
    sync();
  });

  // 몹 종류 목록: CONFIG.enemy.types에서 보스를 뺀 것(이름은 종류의 name)
  for (const kind in CONFIG.enemy.types) {
    if (kind === "boss") continue;
    const option = document.createElement("option");
    option.value = kind;
    option.textContent = CONFIG.enemy.types[kind].name || kind;
    mobKindEl.appendChild(option);
  }
  mobEl.addEventListener("click", function () {
    if (game.phase !== "farming") return;
    spawnMob(mobKindEl.value);
    showToast("개발자 모드: " + CONFIG.enemy.types[mobKindEl.value].name + " 소환");
    mobEl.blur();
  });
  eliteEl.addEventListener("click", function () {
    if (game.phase !== "farming") return;
    const traits = [];
    if (swiftEl.checked) traits.push("swift");
    if (trailEl.checked) traits.push("trail");
    spawnElite(mobKindEl.value, traits);
    showToast("개발자 모드: 엘리트 " + CONFIG.enemy.types[mobKindEl.value].name + (traits.length > 0 ? " · " + traits.map(function (id) { return CONFIG.enemy.eliteTraits.list[id].name; }).join(" · ") : ""));
    eliteEl.blur();
  });
  erosionEl.addEventListener("click", function () {
    erosionOn = !erosionOn;
    if (erosionOn) {
      devErode();
      erosionTimer = setInterval(devErode, CONFIG.erosion.devEvery * 1000);
    } else {
      clearInterval(erosionTimer);
      releaseOwner(DEV_OWNER);
    }
    erosionEl.blur();
    sync();
  });

  // G-1단계의 확인용 넷: 성능 표시, 시험 모델, 환경 네온, 보스 방 후보
  perfEl.addEventListener("click", function () {
    setPerfView(!perfViewOn());
    perfEl.blur();
    sync();
  });
  modelEl.addEventListener("click", function () {
    const result = setPlayerModel(!playerModelOn());
    showToast("개발자 모드: 시험 모델 " + (playerModelOn() ? "켜짐" : result.ok ? "꺼짐" : "못 켬 · " + result.message));
    if (playerModelOn()) console.info("시험 모델: " + result.message);
    modelEl.blur();
    sync();
  });
  // 캐릭터 모델(G-2단계. 2026-11-29): 모델이 있는 캐릭터(지금은 검사)를 모델 대신 도형으로 봅니다. 기본은 켜짐(모델). 견줘 보는 용도입니다
  charModelEl.addEventListener("click", function () {
    setCharacterModel(!characterModelOn());
    const name = playerModelName();
    showToast("개발자 모드: 캐릭터 모델 " + (characterModelOn() ? "켜짐" + (name ? "" : "(이 캐릭터는 모델이 없어 도형입니다)") : "꺼짐(도형)"));
    charModelEl.blur();
    sync();
  });
  // (모델 기울기의 버튼은 디렉터가 12도를 고른 뒤 없앴습니다: G-2b에서 지웠다가 G-2c에서 되살렸고, 같은 날 디렉터가 다시 지우게 했습니다. 달리기 재생의 버튼도 1배를 고른 뒤 없앴습니다)
  neonEl.addEventListener("click", function () {
    setEnvNeon(!envNeonOn());
    showToast("개발자 모드: 환경 네온 " + (envNeonOn() ? "켜짐(탑의 방의 벽 윗선)" : "꺼짐"));
    neonEl.blur();
    sync();
  });
  // 먹 그림자(G-3단계. 2026-11-30): 묶음마다 진하기를 후보(ink.steps)의 다음 값으로. 캐릭터와 적은 바로 바뀌고, 환경은 방을 다시 그립니다
  for (const button of INK_BUTTONS) {
    button.el.addEventListener("click", function () {
      const steps = CONFIG.ink.steps;
      let at = 0;
      for (let i = 0; i < steps.length; i++) if (Math.abs(steps[i] - CONFIG.ink.amount[button.group]) < Math.abs(steps[at] - CONFIG.ink.amount[button.group])) at = i;
      CONFIG.ink.amount[button.group] = steps[(at + 1) % steps.length];
      if (button.group === "env") repaintPlace();
      showToast("개발자 모드: 먹 그림자 · " + button.name + " " + inkLabel(CONFIG.ink.amount[button.group]));
      button.el.blur();
      sync();
    });
  }
  inkColorEl.addEventListener("click", function () {
    CONFIG.ink.color = CONFIG.ink.color === "biome" ? "black" : "biome";
    repaintPlace();
    showToast("개발자 모드: 먹 색 · " + (CONFIG.ink.color === "biome" ? "바이옴(검정에 그 장소의 조명색을 조금)" : "검정"));
    inkColorEl.blur();
    sync();
  });
  // 먹 빛 방향: 경계를 내는 빛의 방향 후보를 차례로(0 = 해 그대로 = 지시대로의 기본값). 조명을 받는 것에만 듣고 바로 바뀝니다
  inkLightEl.addEventListener("click", function () {
    CONFIG.ink.light = (CONFIG.ink.light + 1) % CONFIG.ink.lights.length;
    showToast("개발자 모드: 먹 빛 방향 · " + CONFIG.ink.lights[CONFIG.ink.light].name);
    inkLightEl.blur();
    sync();
  });
  // 석판 질감(2026-11-30): 퍼크 카드의 틀 그림을 후보의 다음 것으로. 후보 그림은 개발자 모드가 켜질 때 미리 불러 둡니다(바꾸는 순간에 틀이 비지 않게)
  preloadStoneFrames();
  stoneEl.addEventListener("click", function () {
    preloadStoneFrames().then(function () {
      const ok = setStoneFrame(stoneFrameIndex() + 1);
      showToast(ok ? "개발자 모드: 석판 질감 · " + stoneFrameName() : "개발자 모드: 석판 질감의 그림을 불러오지 못했습니다");
      sync();
    });
    stoneEl.blur();
  });
  bossLookEl.addEventListener("click", function () {
    setBossLook();
    showToast("개발자 모드: 보스 방 후보 · " + bossLookName());
    bossLookEl.blur();
    sync();
  });


  // 용(보스전에서만)
  bossForceEl.addEventListener("click", function () {
    if (game.phase === "boss" && forceBossPattern(bossPatternEl.value)) showToast("개발자 모드: 용의 패턴 " + bossPatternEl.options[bossPatternEl.selectedIndex].text);
    bossForceEl.blur();
  });
  bossHalfEl.addEventListener("click", function () {
    if (game.phase === "boss" && setBossHalf()) showToast("개발자 모드: 보스 체력 50%");
    bossHalfEl.blur();
    sync();
  });
  bossErosionEl.addEventListener("click", function () {
    if (game.phase !== "boss") return;
    const added = fillBossErosion();
    showToast("개발자 모드: 침식 칸 " + added + "칸 더함(바닥의 " + Math.round(CONFIG.boss.erosion.maxRatio * 100) + "%까지)");
    bossErosionEl.blur();
  });

  jumpEl.addEventListener("click", function () {
    const floor = Math.floor(Number(floorEl.value) || 0);
    floorEl.blur();   // 칸에서 손을 떼야 다음 맞춤(sync)이 지금 층을 다시 보여 줍니다
    if (jumpToFloor(floor)) showToast("개발자 모드: " + game.floor + "층으로 이동");
    sync();
  });

  // 게임에서 값이 바뀌면(시간이 흐르거나 층과 레벨이 오르면) 패널도 따라가게 가끔 맞춥니다. 매 프레임일 필요는 없습니다
  setInterval(function () { if (open) sync(); }, 250);
}
