import { game } from "./state.js";

// ─────────────────────────────────────────────
// 판 기록(확인용, 디렉터 2026-11-18): 탑을 오르는 동안 방마다 걸린 시간, 맞아서 잃은 시간, 얻은 경험치와 고른 퍼크(2026-11-27)를 모아 두었다가,
// 탑이 끝나면(20층을 끝내 정비소로 가거나, 탑에서 시계가 0) 브라우저 콘솔(F12 → Console)에 표로 찍습니다. 난이도 곡선과 방 하나에 드는 시간을 확인하는 데 씁니다.
// 시간은 게임 안의 시간입니다(퍼크를 고르는 동안, 침식 제단 창, 히트 스톱 동안은 흐르지 않습니다)
// ─────────────────────────────────────────────

const rows = [];        // 방마다 한 줄
let current = null;     // 지금 방의 줄
let clock = 0;          // 이번 판에 탑에서 흐른 시간(초)
let endNote = "";       // 탑이 어떻게 끝났는지(끝낸 층과 남은 시간, 또는 침식된 층). 표를 찍을 때 같이 찍습니다

// 새 판을 시작할 때
export function resetRunLog() {
  rows.length = 0;
  current = null;
  clock = 0;
  endNote = "";
}

// 탑이 끝났을 때(run.js): 마지막 층을 끝내 정비소로 갔는지, 그때의 층과 남은 시간을 적어 둡니다.
// 시계가 하나라서 탑을 끝냈을 때 남은 시간이 곧 보스전을 시작하는 시간입니다
//   end { cleared 탑을 끝냈는지(false면 탑에서 시계가 0), floor, timeLeft }
export function noteTowerEnd(end) {
  endNote = end.cleared
    ? "탑 완료: " + end.floor + "층을 끝내고 남은 시간 " + end.timeLeft + "초(보스전은 이 시간에서 시작)"
    : "침식됨: " + end.floor + "층에서 시계가 0(판 실패)";
}

// 매 프레임 호출(게임이 진행 중일 때만): 탑에서 흐른 시간을 셉니다
export function tickRunLog(dt) {
  if (game.phase === "farming") clock += dt;
}

// 새 방에 들어왔을 때. tier는 그 방의 위험도 단계
export function startRoomLog(floor, kind, tier) {
  if (current) current.stay = clock - current.start;
  current = { floor: floor, kind: kind, tier: tier, start: clock, clear: null, stay: null, lost: 0, hits: 0, eroded: 0, xp: 0, levelUps: 0, elitePick: false };
  rows.push(current);
}

// 방을 클리어했을 때(문이 열린 순간)
export function markRoomCleared() {
  if (current && current.clear === null) current.clear = clock - current.start;
}

// 경험치를 얻었을 때(progress.js의 addXp. 탑 안에서만 셉니다)
export function noteRoomXp(value) {
  if (game.phase !== "farming" || !current) return;
  current.xp += value;
}

// 방을 끝내고 퍼크 3택을 하나 골랐을 때(floor.js). kind: "level"(레벨업) / "elite"(엘리트 보상)
export function noteRoomPick(kind) {
  if (!current) return;
  if (kind === "elite") current.elitePick = true;
  else current.levelUps += 1;
}

// 맞아서 시간을 잃었을 때(탑 안에서만 셉니다)
export function addHitLoss(seconds) {
  if (game.phase !== "farming" || !current) return;
  current.lost += seconds;
  current.hits += 1;
}

// 침식된 바닥 칸 위에 있어서 시간을 잃었을 때(erosion.js. 매 프레임 조금씩. 탑 안에서만 셉니다). 맞은 횟수에는 세지 않습니다(피격이 아니라 지형)
export function addErosionLoss(seconds) {
  if (game.phase !== "farming" || !current) return;
  current.eroded += seconds;
}

const ROOM_NAMES = { normal: "일반 전투", elite: "엘리트 전투", gold: "황금 상자", altar: "침식 제단" };

// 탑이 끝났을 때: 콘솔에 표로 찍고 기록을 닫습니다. 방 하나에 든 시간의 평균도 같이 찍습니다(전투 방만. 구조 변경 뒤의 밸런스를 볼 때 씁니다)
export function printRunLog() {
  if (current) current.stay = clock - current.start;
  const round = function (v) { return v === null ? "-" : Math.round(v * 10) / 10; };
  const table = rows.map(function (r) {
    return {
      "층": r.floor,
      "방": ROOM_NAMES[r.kind] || r.kind,
      "위험도 단계": r.tier,
      "클리어까지(초)": r.clear === null ? "못 깸" : round(r.clear),
      "방에 머문 시간(초)": round(r.stay),
      "맞은 횟수": r.hits,
      "맞아서 잃은 시간(초)": round(r.lost),
      "침식 칸에서 잃은 시간(초)": round(r.eroded),
      "얻은 경험치": r.xp,
      "레벨업 3택": r.levelUps,
      "엘리트 3택": r.elitePick ? 1 : 0,
    };
  });
  let lost = 0;
  let eroded = 0;
  let levelUps = 0;
  let elitePicks = 0;
  for (const r of rows) {
    lost += r.lost;
    eroded += r.eroded;
    levelUps += r.levelUps;
    if (r.elitePick) elitePicks += 1;
  }
  const fights = rows.filter(function (r) { return (r.kind === "normal" || r.kind === "elite") && r.clear !== null; });
  let fightTime = 0;
  for (const r of fights) fightTime += r.clear;
  console.log("[판 기록] 탑 " + round(clock) + "초 · 방 " + rows.length + "개 · 맞아서 잃은 시간 합계 " + round(lost) + "초 · 침식 칸에서 잃은 시간 합계 " + round(eroded) + "초" +
    (fights.length > 0 ? " · 전투 방 " + fights.length + "개의 클리어 시간 평균 " + round(fightTime / fights.length) + "초" : ""));
  console.log("[판 기록] 레벨 " + game.level + " · 얻은 경험치 " + game.xpTotal + " · 레벨업 3택 " + levelUps + "번 · 엘리트 3택 " + elitePicks + "번");
  if (endNote) console.log("[판 기록] " + endNote);
  console.table(table);
  current = null;
}
