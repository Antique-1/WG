import { CONFIG } from "./config.js";

// ─────────────────────────────────────────────
// 게임 상태: 여러 파일이 함께 읽고 쓰는 데이터
// 데이터만 두고 동작(함수)은 각 기능 파일에 둡니다(예외: 처음 상태로 되돌리는 resetGame).
// 이렇게 하면 "지금 게임이 어떤 상태인지"를 이 파일 하나에서 볼 수 있습니다
// ─────────────────────────────────────────────

// 한 판을 시작할 때의 상태. 함수로 만들어 두면 다시 시작할 때 같은 값을 새로 얻을 수 있습니다
function initialGame() {
  return {
    // 지금 어느 단계인지: "farming"(탑 파밍) → "shop"(쇼핑) → "boss"(보스전) → "result"(결과)
    phase: "farming",
    floor: 1,

    // 침식 타이머
    time: CONFIG.timer.start,     // 남은 시간(초). 0이 되면 파밍 또는 보스전이 끝남
    timeMax: CONFIG.timer.start,  // 막대 길이의 기준이 되는 시간

    // 현재 방
    paused: false,      // 침식 상점 창이 열려 있는 동안 true (게임과 타이머가 멈춤)
    cleared: false,     // 현재 방의 적을 다 잡았는지
    roomKind: "normal", // 현재 방의 종류: "normal", "elite", "timeshop", "gold"
    doorHint: "",       // 문이 열렸을 때 화면 위에 띄우는 안내 문구
    toast: "",          // 보상을 받았을 때 잠깐 띄우는 문구
    toastTime: 0,

    // 탑에서 번 것. 탑에서는 돈(환금 아이템)만 법니다
    lootCount: 0,       // 모은 환금 아이템 개수
    lootValue: 0,       // 모은 환금 아이템의 값 합계 (쇼핑에서 이만큼의 돈이 됨)
    dropValueMult: 1,   // 몹이 떨어뜨리는 조각의 값에 곱하는 배수 (침식 상점에서 올릴 수 있음)

    // 캐릭터의 강함. 탑에서는 바뀌지 않고, 기지에서만 올립니다(올리는 방법은 아직 만들지 않음)
    level: 1,
    weapon: { grade: 0, damage: CONFIG.equipment.baseDamage },  // grade는 등급 목록에서의 순서(0 = 일반)

    // 쇼핑
    money: 0,
    bought: {},         // 물건별로 몇 번 샀는지. 예: { bossTime: 2 }
    bonus: { bossTime: 0, damageMult: 1, hitPenaltyMult: 1 },  // 쇼핑으로 얻은 효과

    // 보스전
    bossHpRatio: 1,     // 보스의 남은 체력 비율 (1 = 가득)

    // 전투 연출용 타이머들
    attackCd: 0,
    invuln: 0,
    hitStop: 0,         // 타격 순간 잠깐 멈추는 시간
    shake: 0,           // 화면 흔들림 세기
    swing: 0,           // 공격 궤적 표시 시간
    roll: 0,            // 구르기 남은 시간 (0보다 크면 구르는 중)
    rollInvuln: 0,      // 구르기 무적 남은 시간
    rollCd: 0,          // 다음 구르기까지 남은 시간
    rollDirX: 0,        // 구르는 방향 (구르기 시작할 때 정해지고 도중에 바뀌지 않음)
    rollDirZ: 0,
  };
}

export const game = initialGame();

// 새 판을 시작할 때 모든 값을 처음 상태로 되돌립니다.
// game을 새 객체로 바꾸지 않고 내용만 덮어쓰는 이유: 다른 파일들이 이미 이 game을 가져다 쓰고 있어서
export function resetGame() {
  Object.assign(game, initialGame());
}

// 현재 방의 크기와 충돌용 정보 (room.js의 buildRoom이 채웁니다)
export const room = { halfW: 10, halfH: 7, pillars: [], doors: [] };

// 현재 방에 살아 있는 적 목록 (enemy.js가 넣고 뺍니다)
export const enemies = [];
