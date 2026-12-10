import { CONFIG } from "./config.js";

// ─────────────────────────────────────────────
// 기록: 브라우저의 localStorage에 저장합니다.
// localStorage는 브라우저가 사이트마다 주는 작은 저장 공간으로, 창을 닫아도 남아 있습니다.
// 글자만 저장할 수 있어서 객체는 JSON 글자로 바꿔서 넣고(JSON.stringify), 꺼낼 때 되돌립니다(JSON.parse)
//
// 저장하는 것 (캐릭터가 강해지는 것은 없습니다. 판 사이에 이어지는 성장은 두지 않습니다)
//   characters  캐릭터별 기록. { sword: { runs 판 수, clears 보스 처치 수, bestFloor 최고 층, bestBossDamagePct 보스에게 준 최대 피해,
//               eroded 탑에서 시계가 0이 되어 실패한 판 수, bossFails 보스 방에서 시계가 0이 되어 실패한 판 수,
//               bestTimeLeft 보스를 잡았을 때 남은 시간의 최고값(초), bestLevel 한 판에 오른 최고 레벨(2026-11-27),
//               lastRun 마지막 판 { win 클리어 여부, floor 도달한 층, timeLeft 끝났을 때 남은 시간(초), failedIn 실패한 곳("tower" / "boss" / null),
//                                  level 레벨, perkPicks 고른 퍼크 수(레벨업 + 엘리트 + 상인),
//                                  startRelic 고른 시작 유물의 id(없으면 null), relicFrom 유물마다 얻은 곳 { id: "start" / "elite" / "altar" / "shop" },
//                                  relics 가진 유물의 id들, spent 정비소에서 쓴 시간 { draw, upgrade, swap, reroll, relic }(초),
//                                  bossStartTime 보스전을 시작할 때의 시간(초. 보스 방에 못 갔으면 null) } }, ... }
//   unlocked    캐릭터별 해금 여부. { sword: true, spear: false, ... }
//   selected    마지막으로 고른 캐릭터 (다음에 켰을 때 기본으로 가리킴)
// 저장하지 않는 것: locked(배포판의 캐릭터 잠금. 2026-12-10). 모델이 없는 캐릭터는 배포판에서 "준비 중"으로 잠깁니다(CONFIG.characterLock).
//   해금(unlocked)과 따로 둡니다: 해금은 플레이로 얻어 저장하는 것이고, 잠금은 그때그때 설정과 개발 스위치(CONFIG.dev)로 정해집니다.
//   쓸 수 있는 캐릭터 = 해금됨 + 잠기지 않음(usable)
// 2026-11-24(구조 변경): 귀환 계단이 없어져서 귀환 기록(returns, lastRun의 boss / returned / returnFloor / returnTime)을 뺐습니다.
//   저장 이름(KEY)은 그대로 두었습니다: 옛 기록에 남아 있는 그 항목들은 읽지 않을 뿐이고, 판 수와 최고 기록은 이어집니다
// 2026-11-27(B-1단계): 재화와 돈을 없애고 경험치와 레벨을 넣으면서 레벨(bestLevel, lastRun.level)과 고른 퍼크 수(lastRun.perkPicks)를 더했습니다.
//   돈에 관한 항목은 원래 저장하지 않았습니다(판이 끝나면 사라지는 값이라). 옛 기록에는 새 항목이 없어서 0으로 읽힙니다
// ─────────────────────────────────────────────
const KEY = "tower-test-records-v2";   // 저장 형식이 바뀌면 이름을 바꿔서 옛 기록과 섞이지 않게 합니다

function emptyCharacterRecord() {
  return { runs: 0, clears: 0, bestFloor: 0, bestBossDamagePct: 0, eroded: 0, bossFails: 0, bestTimeLeft: 0, bestLevel: 0, lastRun: null };
}

// 저장된 기록을 읽습니다. 저장된 것이 없거나 일부가 빠져 있어도 빈 값으로 채워서 온전한 모양으로 돌려줍니다
export function loadRecords() {
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(KEY));
  } catch (err) {
    // 저장소를 쓸 수 없거나(사생활 보호 모드 등) 내용이 깨져 있으면 빈 기록으로 시작합니다
  }
  const savedChars = (saved && saved.characters) || {};
  const savedUnlocked = (saved && saved.unlocked) || {};

  const records = { characters: {}, unlocked: {}, locked: {}, selected: null, settings: Object.assign({}, saved && saved.settings) };
  for (const id in CONFIG.characters) {
    records.characters[id] = Object.assign(emptyCharacterRecord(), savedChars[id]);
    // CONFIG.unlockAllCharacters가 켜져 있으면 조건 없이 전부 쓸 수 있습니다(디렉터, 2026-11-24). 아래의 해금 조건 코드는 그대로 두었습니다(끄면 다시 조건대로).
    // 해금 조건이 없는 캐릭터는 처음부터 쓸 수 있습니다.
    // 개발 서버에서는 CONFIG.devUnlocked의 캐릭터도 해금된 것으로 봅니다(시험용. import.meta.env.DEV는 npm run dev일 때만 true)
    const devUnlock = import.meta.env.DEV && CONFIG.devUnlocked.indexOf(id) !== -1;
    records.unlocked[id] = CONFIG.unlockAllCharacters === true || !CONFIG.characters[id].unlock || savedUnlocked[id] === true || devUnlock;
    // 배포판의 잠금(디렉터, 2026-12-10): 모델이 없는 캐릭터는 고를 수 없습니다. 개발 스위치가 켜져 있으면(개발 서버, 주소의 ?dev) 잠그지 않습니다
    records.locked[id] = CONFIG.characterLock.modelOnly === true && CONFIG.dev !== true && !CONFIG.characters[id].model;
  }
  // 마지막으로 고른 캐릭터. 없거나 쓸 수 없으면(해금 전, 배포판에서 잠김) 쓸 수 있는 첫 캐릭터(검사)
  const selectedOk = saved && usable(records, saved.selected);
  records.selected = selectedOk ? saved.selected : Object.keys(CONFIG.characters).find(function (id) { return usable(records, id); });
  return records;
}

// 그 캐릭터를 지금 고를 수 있는지: 해금됐고 잠기지 않았을 때(캐릭터 교체 창, 로비의 거치대, 판을 시작할 때의 캐릭터가 같이 봅니다)
export function usable(records, id) {
  return records.unlocked[id] === true && records.locked[id] !== true;
}

function store(records) {
  try {
    // locked는 저장하지 않습니다(설정과 개발 스위치로 그때그때 정해지는 값)
    localStorage.setItem(KEY, JSON.stringify({ characters: records.characters, unlocked: records.unlocked, selected: records.selected, settings: records.settings }));
  } catch (err) {
    // 저장에 실패해도 게임은 계속되게 합니다
  }
}

// 설정(2026-12-10): 기록과 같은 저장 항목 안의 settings에 둡니다. 지금은 하나: showGuide = 스위치 "조작 및 팁 표시"(guide.js. 저장된 값이 없으면 켜짐)
export function loadSettings() {
  return loadRecords().settings;
}
export function saveSetting(name, value) {
  const records = loadRecords();
  records.settings[name] = value;
  store(records);
}

// 고른 캐릭터를 기억해 둡니다
export function saveSelected(id) {
  const records = loadRecords();
  if (!usable(records, id)) return;   // 쓸 수 없는 캐릭터는 고른 것으로 남기지 않습니다
  records.selected = id;
  store(records);
}

// 한 판의 결과를 기록에 반영합니다. 이번 판으로 해금 조건을 채운 캐릭터가 있으면 해금합니다.
// 돌려주는 값: { records 반영된 전체 기록, unlockedNow 이번에 새로 해금된 캐릭터 id 목록 }
export function saveRun(result) {
  const records = loadRecords();

  // 이번에 플레이한 캐릭터의 기록
  const mine = records.characters[result.character];
  mine.runs += 1;
  if (result.win) mine.clears += 1;
  mine.bestFloor = Math.max(mine.bestFloor, result.floor);
  mine.bestBossDamagePct = Math.max(mine.bestBossDamagePct, result.bossDamagePct);
  mine.bestLevel = Math.max(mine.bestLevel, result.level || 0);
  // 실패한 판: 탑에서 침식된 판과 보스 방에서 침식된 판을 따로 셉니다. 보스를 잡은 판은 남은 시간의 최고값을 남깁니다
  if (!result.win && result.failedIn === "tower") mine.eroded += 1;
  if (!result.win && result.failedIn === "boss") mine.bossFails += 1;
  if (result.win) mine.bestTimeLeft = Math.max(mine.bestTimeLeft, Math.floor(result.timeLeft));
  // 마지막 판: 클리어 여부, 도달한 층, 끝났을 때 남은 시간(디렉터, 2026-11-24), 레벨과 고른 퍼크 수(2026-11-27)
  mine.lastRun = {
    win: result.win === true, floor: result.floor, timeLeft: Math.floor(result.timeLeft), failedIn: result.failedIn || null,
    level: result.level || 0, perkPicks: result.perkPicks || 0,
    // 유물, 정비소에서 쓴 시간, 보스전을 시작할 때의 시간(2026-11-27. B-2단계)
    startRelic: result.startRelic || null, relicFrom: result.relicFrom || {},   // 시작 유물, 유물마다 얻은 곳(2026-11-29. D-3단계)
    relics: result.relics || [], spent: result.spent || null, bossStartTime: result.bossStartTime === undefined ? null : result.bossStartTime,
    // 보스전(2026-11-27. C-2단계): 도달한 페이즈, 준 피해 비율, 침식 칸에서 잃은 시간
    bossPhase: result.bossPhase || 0, bossDamagePct: result.bossDamagePct || 0, bossErosionLoss: result.bossErosionLoss || 0,
    // 시간 퍼크(2026-11-28. D-1단계): 시간 연소로 쓴 시간, 시간 동결로 시계가 멈춘 시간
    burnSpent: result.burnSpent || 0, frozenTime: result.frozenTime || 0, petBlocks: result.petBlocks || 0,
  };

  // 해금 확인. 조건은 { stat, value }이고, 결과의 그 항목이 value 이상이면 해금입니다.
  // 예: { stat: "floor", value: 10 } → 이번 판에 10층 이상 도달했으면 해금
  const unlockedNow = [];
  for (const id in CONFIG.characters) {
    const unlock = CONFIG.characters[id].unlock;
    if (!unlock || records.unlocked[id]) continue;
    if (result[unlock.stat] >= unlock.value) {
      records.unlocked[id] = true;
      unlockedNow.push(id);
    }
  }

  store(records);
  return { records: records, unlockedNow: unlockedNow };
}
