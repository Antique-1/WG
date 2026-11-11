import { CONFIG } from "./config.js";

// ─────────────────────────────────────────────
// 게임 상태: 여러 파일이 함께 읽고 쓰는 데이터
// 데이터만 두고 동작(함수)은 각 기능 파일에 둡니다.
// 이렇게 하면 "지금 게임이 어떤 상태인지"를 이 파일 하나에서 볼 수 있습니다
// ─────────────────────────────────────────────
export const game = {
  floor: 1,
  time: CONFIG.timer.start,  // 침식 타이머의 남은 시간(초). 0이 되면 파밍 종료
  ended: false,     // 타이머가 다 돼서 파밍이 끝났는지
  cleared: false,   // 현재 방의 적을 다 잡았는지
  attackCd: 0,
  invuln: 0,
  hitStop: 0,       // 타격 순간 잠깐 멈추는 시간
  shake: 0,         // 화면 흔들림 세기
  swing: 0,         // 공격 궤적 표시 시간
  roll: 0,          // 구르기 남은 시간 (0보다 크면 구르는 중)
  rollInvuln: 0,    // 구르기 무적 남은 시간
  rollCd: 0,        // 다음 구르기까지 남은 시간
  rollDirX: 0,      // 구르는 방향 (구르기 시작할 때 정해지고 도중에 바뀌지 않음)
  rollDirZ: 0,
};

// 현재 방의 크기와 충돌용 정보 (room.js의 buildRoom이 채웁니다)
export const room = { halfW: 10, halfH: 7, pillars: [], doors: [] };

// 현재 방에 살아 있는 적 목록 (enemy.js가 넣고 뺍니다)
export const enemies = [];
