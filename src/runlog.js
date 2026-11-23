import { game } from "./state.js";

// ─────────────────────────────────────────────
// 판 기록(확인용, 디렉터 2026-11-18): 탑 파밍 동안 방마다 걸린 시간과 맞아서 잃은 시간을 모아 두었다가,
// 파밍이 끝나면(침식 타이머 0) 브라우저 콘솔(F12 → Console)에 표로 찍습니다. 난이도 곡선을 확인하는 데 씁니다.
// 시간은 게임 안의 시간입니다(일시 정지, 침식 상점 창, 히트 스톱 동안은 흐르지 않습니다)
// ─────────────────────────────────────────────

const rows = [];        // 방마다 한 줄
let current = null;     // 지금 방의 줄
let clock = 0;          // 이번 판의 파밍 시간(초)
let endNote = "";       // 파밍이 어떻게 끝났는지(귀환한 층과 남은 시간. 조기 귀환, 2026-11-23). 표를 찍을 때 같이 찍습니다

// 새 판을 시작할 때
export function resetRunLog() {
  rows.length = 0;
  current = null;
  clock = 0;
  endNote = "";
}

// 파밍이 끝났을 때(run.js의 endFarming): 귀환 계단으로 끝냈는지, 그때의 층과 남은 시간, 보스전으로 이월되는 시간을 적어 둡니다
//   end { returned, floor, timeLeft } / carried 이월되는 시간(초)
export function noteFarmEnd(end, carried) {
  endNote = end.returned
    ? "조기 귀환: " + end.floor + "층에서 남은 시간 " + end.timeLeft + "초 → 보스전으로 이월 " + carried + "초"
    : "타이머 0으로 종료: " + end.floor + "층 · 이월 0초";
}

// 보스전이 시작될 때(run.js의 startBoss): 시작 시간을 콘솔에 찍습니다. total 제한 시간(기본 + 여유 + 이월), carried 그 가운데 이월된 시간
export function noteBossStart(total, carried) {
  console.log("[판 기록] 보스전 시작 시간 " + total + "초 (그 가운데 이월 " + carried + "초)");
}

// 매 프레임 호출(게임이 진행 중일 때만): 파밍 시간을 셉니다
export function tickRunLog(dt) {
  if (game.phase === "farming") clock += dt;
}

// 새 방에 들어왔을 때. tier는 그 방의 위험도 단계
export function startRoomLog(floor, kind, tier) {
  if (current) current.stay = clock - current.start;
  current = { floor: floor, kind: kind, tier: tier, start: clock, clear: null, stay: null, lost: 0, hits: 0 };
  rows.push(current);
}

// 방을 클리어했을 때(문이 열린 순간)
export function markRoomCleared() {
  if (current && current.clear === null) current.clear = clock - current.start;
}

// 맞아서 시간을 잃었을 때(파밍 중에만 셉니다)
export function addHitLoss(seconds) {
  if (game.phase !== "farming" || !current) return;
  current.lost += seconds;
  current.hits += 1;
}

const ROOM_NAMES = { normal: "일반 전투", elite: "엘리트 전투", gold: "황금 상자", altar: "침식 제단" };

// 파밍이 끝났을 때: 콘솔에 표로 찍고 기록을 닫습니다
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
    };
  });
  let lost = 0;
  for (const r of rows) lost += r.lost;
  console.log("[판 기록] 파밍 " + round(clock) + "초 · 방 " + rows.length + "개 · 맞아서 잃은 시간 합계 " + round(lost) + "초");
  if (endNote) console.log("[판 기록] " + endNote);
  console.table(table);
  current = null;
}
