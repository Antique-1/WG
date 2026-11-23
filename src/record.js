import { CONFIG } from "./config.js";

// ─────────────────────────────────────────────
// 기록: 브라우저의 localStorage에 저장합니다.
// localStorage는 브라우저가 사이트마다 주는 작은 저장 공간으로, 창을 닫아도 남아 있습니다.
// 글자만 저장할 수 있어서 객체는 JSON 글자로 바꿔서 넣고(JSON.stringify), 꺼낼 때 되돌립니다(JSON.parse)
//
// 저장하는 것 (캐릭터가 강해지는 것은 없습니다. 판 사이에 이어지는 성장은 두지 않습니다)
//   characters  캐릭터별 기록. { sword: { runs 판 수, clears 보스 처치 수, bestFloor 최고 층, bestBossDamagePct 보스에게 준 최대 피해,
//               returns 귀환한 판 수(= 보스에 도전한 판 수), eroded 파밍 중에 시계가 0이 되어 보스에 도전하지 못한 판 수,
//               lastRun 마지막 판 { boss 보스 도전 기록("win" 처치 / "fail" 실패 / "none" 도전 못 함), floor 도달 층, returned 귀환했는지,
//               returnFloor 귀환한 층, returnTime 귀환할 때 남은 시간(초) = 보스전을 시작한 시간 } }, ... }
//   unlocked    캐릭터별 해금 여부. { sword: true, spear: false, ... }
//   selected    마지막으로 고른 캐릭터 (다음에 켰을 때 기본으로 가리킴)
// ─────────────────────────────────────────────
const KEY = "tower-test-records-v2";   // 저장 형식이 바뀌면 이름을 바꿔서 옛 기록과 섞이지 않게 합니다

function emptyCharacterRecord() {
  return { runs: 0, clears: 0, bestFloor: 0, bestBossDamagePct: 0, returns: 0, eroded: 0, lastRun: null };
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

  const records = { characters: {}, unlocked: {}, selected: null };
  for (const id in CONFIG.characters) {
    records.characters[id] = Object.assign(emptyCharacterRecord(), savedChars[id]);
    // 해금 조건이 없는 캐릭터는 처음부터 쓸 수 있습니다.
    // 개발 서버에서는 CONFIG.devUnlocked의 캐릭터도 해금된 것으로 봅니다(시험용. import.meta.env.DEV는 npm run dev일 때만 true)
    const devUnlock = import.meta.env.DEV && CONFIG.devUnlocked.indexOf(id) !== -1;
    records.unlocked[id] = !CONFIG.characters[id].unlock || savedUnlocked[id] === true || devUnlock;
  }
  // 마지막으로 고른 캐릭터. 없거나 잠겨 있으면 쓸 수 있는 첫 캐릭터
  const selectedOk = saved && records.unlocked[saved.selected];
  records.selected = selectedOk ? saved.selected : Object.keys(CONFIG.characters).find(function (id) { return records.unlocked[id]; });
  return records;
}

function store(records) {
  try {
    localStorage.setItem(KEY, JSON.stringify(records));
  } catch (err) {
    // 저장에 실패해도 게임은 계속되게 합니다
  }
}

// 고른 캐릭터를 기억해 둡니다
export function saveSelected(id) {
  const records = loadRecords();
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
  // 귀환 기록(2026-11-23 시계 통합): 귀환한 판 수, 침식된 판 수(파밍 중에 시계가 0. 보스 도전 못 함),
  // 그리고 마지막 판이 어느 층에서 시간을 얼마나 남기고 돌아왔는지(그 남은 시간이 곧 보스전을 시작한 시간입니다)
  if (result.returned) mine.returns += 1;
  if (result.outcome === "eroded") mine.eroded += 1;
  mine.lastRun = {
    boss: result.outcome === "eroded" ? "none" : result.win ? "win" : "fail",
    floor: result.floor, returned: result.returned === true,
    returnFloor: result.returnFloor, returnTime: result.returnTime,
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
