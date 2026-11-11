// ─────────────────────────────────────────────
// 기록: 브라우저의 localStorage에 저장합니다.
// localStorage는 브라우저가 사이트마다 주는 작은 저장 공간으로, 창을 닫아도 남아 있습니다.
// 글자만 저장할 수 있어서 객체는 JSON 글자로 바꿔서 넣고(JSON.stringify), 꺼낼 때 되돌립니다(JSON.parse)
// ─────────────────────────────────────────────
const KEY = "tower-test-records";

function emptyRecords() {
  return { runs: 0, clears: 0, bestFloor: 0, bestBossDamagePct: 0 };
}

export function loadRecords() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    // 저장된 것이 없거나 형식이 달라도 빠진 값은 0으로 채워서 돌려줍니다
    return Object.assign(emptyRecords(), saved);
  } catch (err) {
    // 저장소를 쓸 수 없거나(사생활 보호 모드 등) 내용이 깨져 있으면 빈 기록으로 시작합니다
    return emptyRecords();
  }
}

// 한 판의 결과를 기록에 반영하고, 반영된 기록을 돌려줍니다
export function saveRun(result) {
  const records = loadRecords();
  records.runs += 1;
  if (result.win) records.clears += 1;
  records.bestFloor = Math.max(records.bestFloor, result.floor);
  records.bestBossDamagePct = Math.max(records.bestBossDamagePct, result.bossDamagePct);
  try {
    localStorage.setItem(KEY, JSON.stringify(records));
  } catch (err) {
    // 저장에 실패해도 게임은 계속되게 합니다
  }
  return records;
}
