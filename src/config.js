// ─────────────────────────────────────────────
// 설정값: 밸런스는 여기 숫자만 바꾸면 됩니다
// ─────────────────────────────────────────────
export const CONFIG = {
  player: {
    maxHp: 100,
    speed: 7,
    radius: 0.5,
    damage: 12,
    attackRange: 2.6,          // 공격이 닿는 거리
    attackArc: Math.PI * 0.6,  // 부채꼴 각도 (108도)
    attackCooldown: 0.38,
    invulnTime: 0.5,           // 맞은 뒤 무적 시간
    knockback: 6,              // 때렸을 때 적을 밀어내는 세기
    // 구르기 (임시값: 직접 플레이해 보고 조정)
    rollSpeed: 14,             // 구르는 동안의 이동 속도 (걷기의 2배)
    rollTime: 0.3,             // 구르기 지속 시간. 거리 = 속도 × 시간 = 약 4.2칸
    rollInvuln: 0.25,          // 구르기 시작부터 무적인 시간 (끝나기 직전 0.05초는 맞을 수 있음)
    rollCooldown: 0.8,         // 구르기를 시작한 순간부터 다음 구르기까지 걸리는 시간
  },
  enemy: {
    baseHp: 30,
    baseDamage: 8,
    growth: 1.1,               // 층마다 체력·공격력이 곱해지는 비율
    speed: 3.2,
    radius: 0.55,
    attackRange: 1.7,
    windup: 0.45,              // 공격 예고 시간 (이 동안 피할 수 있음)
    recover: 0.7,              // 공격 후 빈틈
    hitStun: 0.25,             // 맞았을 때 멈칫하는 시간
    windupKnockback: 0.15,     // 공격 예고 중에 맞으면 넉백을 이 비율만큼만 받음 (슈퍼아머)
    baseCount: 3,              // 1층의 적 수. 2층마다 1마리씩 늘어남
    maxCount: 9,               // 적 수의 상한
    spawnSafeDist: 8,          // 플레이어 시작 지점에서 이 거리 안에는 적을 놓지 않음
    spawnCandidates: 3,        // 적 하나를 놓을 때 뽑아 보는 후보 위치 수 (많을수록 고르게 퍼짐)
  },
  // 방 크기(가로 W, 세로 H)와 기둥 개수. 방이 화면보다 커서 카메라가 플레이어를 따라갑니다
  room: { minW: 24, maxW: 36, minH: 18, maxH: 24, minPillars: 2, maxPillars: 7 },
};
