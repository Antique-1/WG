// ─────────────────────────────────────────────
// 설정값: 밸런스는 여기 숫자만 바꾸면 됩니다
// "임시값"이라고 적힌 것은 전체 틀을 먼저 만들기 위해 임의로 정한 숫자입니다
// ─────────────────────────────────────────────
export const CONFIG = {
  // 침식 타이머: 탑에서는 체력이 없고 이 시간이 곧 목숨입니다.
  // 가만히 있어도 1초에 1초씩 줄고, 맞으면 추가로 깎입니다. 0이 되면 파밍이 끝납니다.
  // 시간을 되돌리는 수단은 없습니다. 주어진 시간을 얼마나 잘 쓰는지가 한 판의 결과를 정합니다
  timer: {
    start: 180,                // 시작 시간(초). 임시값
  },

  player: {
    speed: 7,
    radius: 0.5,
    attackRange: 2.6,          // 공격이 닿는 거리
    attackArc: Math.PI * 0.6,  // 부채꼴 각도 (108도)
    attackCooldown: 0.38,
    chestHits: 8,              // 황금 상자를 여는 데 필요한 타격 수 (8 × 0.38초 = 약 3초)
    invulnTime: 0.5,           // 맞은 뒤 무적 시간
    knockback: 6,              // 때렸을 때 적을 밀어내는 세기
    // 구르기 (임시값: 직접 플레이해 보고 조정)
    rollSpeed: 14,             // 구르는 동안의 이동 속도 (걷기의 2배)
    rollTime: 0.3,             // 구르기 지속 시간. 거리 = 속도 × 시간 = 약 4.2칸
    rollInvuln: 0.25,          // 구르기 시작부터 무적인 시간 (끝나기 직전 0.05초는 맞을 수 있음)
    rollCooldown: 0.8,         // 구르기를 시작한 순간부터 다음 구르기까지 걸리는 시간
  },

  // 레벨과 무기는 탑에서는 오르지 않습니다. 탑은 돈(환금 아이템)만 버는 구간이고,
  // 레벨과 무기는 파밍이 끝난 뒤 기지에서만 올립니다. 기지에서 어떻게 올리는지는 아직 만들지 않았습니다
  // (무기를 약 20단계로 바꾸는 작업과 함께 넣을 예정). 그래서 지금은 한 판 내내 레벨 1, 처음 무기입니다
  level: {
    damagePerLevel: 0.06,      // 레벨 1마다 공격력 +6% (임시값)
  },

  // 장비(무기): 공격력 = 무기 공격력 × 레벨 보정 × 쇼핑 보정
  equipment: {
    baseDamage: 12,            // 맨 처음 들고 있는 무기의 공격력
    // 등급 5단계. 이름과 색은 임시이고, 약 20단계 구조로 바꿀 예정입니다
    grades: [
      { name: "일반", color: "#9aa3ad" },
      { name: "고급", color: "#5bd66f" },
      { name: "희귀", color: "#4fa3ff" },
      { name: "영웅", color: "#b06bff" },
      { name: "전설", color: "#ff9a3d" },
    ],
  },

  // 환금 아이템: 탑에서는 쓸 수 없고, 쇼핑 단계에서 돈이 됩니다 (전부 임시값)
  loot: {
    baseValue: 20,             // 1층에서 얻는 환금 아이템 한 개의 값. 층마다 몬스터 성장률만큼 커짐
    variance: 0.2,             // 값이 ±20% 범위에서 무작위로 흔들림
  },

  // 환금 조각: 몹이 죽을 때 떨어뜨리는 보상 (전부 임시값)
  //   조각은 튀어나와 잠깐 흩어졌다가 플레이어에게 자동으로 빨려 들어옵니다. 걸어가서 줍지 않습니다
  //   몹 종류마다 몇 개를 떨어뜨리는지는 아래 enemy.types의 drops에 있습니다
  drop: {
    valueRatio: 1 / 3,         // 조각 하나의 값 = 그 층 환금 아이템 값의 1/3
    bigChance: 0.05,           // 조각이 큰 조각으로 나올 확률 (5%)
    bigMult: 5,                // 큰 조각은 값이 5배
    // 아래는 움직임과 겉모습
    scatterTime: 0.3,          // 튀어나와 흩어지는 시간(초). 이 시간이 지나면 플레이어에게 빨려 옴
    scatterSpeed: 7,           // 튀어나오는 속도의 최댓값 (조각마다 이 값의 절반 ~ 이 값 사이에서 무작위)
    hopHeight: 0.8,            // 흩어지는 동안 떠오르는 높이
    pullSpeed: 12,             // 빨려 오기 시작할 때의 속도
    pullAccel: 60,             // 1초마다 빨라지는 정도. 플레이어가 도망쳐도 따라잡게 하는 값
    pickupDist: 0.6,           // 플레이어와 이 거리 안이면 주운 것으로 봄
    height: 0.5,               // 조각이 떠 있는 높이
    size: 0.3,                 // 조각 크기
    bigScale: 1.8,             // 큰 조각은 이만큼 더 크게 보임
    spinSpeed: 6,              // 제자리에서 도는 속도
    color: 0xffd24a,           // 금색
    bigColor: 0xff7ad9,        // 큰 조각은 분홍색
  },

  // 방 종류: 문 2개에 아래 종류 중 하나씩을 가중치에 따라 무작위로 뽑습니다 (가중치는 임시값)
  //   weight가 클수록 자주 나옵니다. 좋은 방(황금 상자)과 엘리트 전투는 낮게 잡았습니다
  //   침식 시간을 회복하는 방은 없습니다. 주어진 시간을 어디에 쓸지가 문 선택입니다
  rooms: {
    kinds: {
      normal:   { label: "일반 전투",   color: 0x9aa3ad, weight: 60 },  // 몹이 죽을 때 환금 조각을 떨어뜨림
      elite:    { label: "엘리트 전투", color: 0xff5a4a, weight: 16 },  // 엘리트 추가. 시간이 더 들지만 엘리트가 조각을 많이 쏟음
      timeshop: { label: "침식 상점",   color: 0x4fd1c5, weight: 16 },  // 몹 없음. 침식 시간을 내고 물건을 삼
      gold:     { label: "황금 상자",   color: 0xffd24a, weight: 8 },   // 몹 없음. 공격해서 여는 상자. 상자는 이 방에서만 나옴
    },
  },

  // 황금 상자: 황금 상자 방에만 있고, 공격해서 엽니다 (전부 임시값)
  //   때릴 때마다 확률로 등급이 한 단계 오르고, 정해진 타격 수만큼 때리면 그때의 등급으로 열립니다.
  //   때리는 동안에도 침식 타이머는 흐릅니다. 그 시간만큼 보상이 큽니다
  //   타격 수는 캐릭터마다 다릅니다(CONFIG.player.chestHits). 여는 데 걸리는 시간을 비슷하게 맞추기 위해서입니다
  goldChest: {
    // 등급 4단계. 레어에서 시작합니다
    //   rewardMult: 열렸을 때 받는 값 = 그 층 환금 아이템 값 × 이 배수
    //   upChance: 한 번 때릴 때 다음 등급으로 오를 확률. 타격 수가 baseHits일 때의 값이고,
    //             타격 수가 다르면 코드에서 upChance × (baseHits ÷ 타격 수)로 자동 계산합니다
    //             (적게 때리는 캐릭터는 한 번에 오를 확률이 높아서, 끝까지 열었을 때의 기대는 비슷합니다)
    //   pieces: 열릴 때 쏟아지는 조각 수 (보상 값을 이 개수로 나눠서 쏟음. 보이는 양만 다름)
    grades: [
      { name: "레어",     color: 0x4fa3ff, rewardMult: 3,  upChance: 0.25, pieces: 6 },
      { name: "에픽",     color: 0xb06bff, rewardMult: 6,  upChance: 0.12, pieces: 9 },
      { name: "유니크",   color: 0xffd24a, rewardMult: 12, upChance: 0.05, pieces: 12 },
      { name: "레전드리", color: 0x5bd66f, rewardMult: 30, upChance: 0,    pieces: 18 },
    ],
    baseHits: 8,               // upChance의 기준이 되는 타격 수 (검)
    radius: 0.8,               // 상자의 크기(공격이 닿는 판정과 몸이 막히는 범위)
    flashTime: 0.35,           // 등급이 오르는 순간 번쩍이는 시간(초)
    tickColor: 0xffffff,       // 상자 위 눈금(남은 타격 수)의 색
    tickUsedColor: 0x3a3f4a,   // 이미 때린 칸의 색
  },

  // 침식 상점: 탑 안에 있는 상점. 돈이 아니라 침식 시간(초)을 내고 삽니다 (전부 임시값. 대충 정해 둔 것)
  //   탑에서는 돈만 벌기 때문에 물건도 전부 돈에 관한 것입니다. 물건마다 한 번 들를 때 한 번씩만 살 수 있습니다
  //   cost: 내는 시간(초)
  //   lootMult: 그 층 환금 아이템 값의 이 배수만큼을 바로 받음
  //   dropMult: 이번 판 동안 몹이 떨어뜨리는 조각의 값에 이 배수를 곱함 (일찍 살수록 이득)
  timeShop: {
    color: 0x4fd1c5,
    items: [
      { id: "loot",      name: "환금 아이템 (값 2배)",        cost: 15, lootMult: 2 },
      { id: "bigLoot",   name: "환금 아이템 꾸러미 (값 5배)", cost: 30, lootMult: 5 },
      { id: "dropBoost", name: "이번 판 동안 조각의 값 +20%", cost: 20, dropMult: 1.2 },
    ],
  },

  // 쇼핑: 타이머가 끝난 뒤, 환금 아이템을 판 돈으로 보스전을 준비합니다 (전부 임시값)
  //   id는 state.js의 game.bonus 안의 이름과 같아야 합니다
  //   add는 더하는 값, mul은 곱하는 값. 같은 물건을 살 때마다 가격이 priceGrowth배가 됩니다
  shop: {
    priceGrowth: 1.4,
    items: [
      { id: "bossTime",       name: "보스전 시간 +10초",       price: 30, add: 10 },
      { id: "damageMult",     name: "공격력 +10%",             price: 40, mul: 1.1 },
      { id: "hitPenaltyMult", name: "맞을 때 잃는 시간 -10%",  price: 30, mul: 0.9 },
    ],
  },

  // 보스전: 제한 시간 안에 보스를 잡아야 합니다. 맞으면 시간이 깎입니다 (전부 임시값)
  //   보스 체력 ÷ 제한 시간 = 필요한 초당 피해량. 파밍이 부족하면 시간 안에 못 잡게 하는 숫자입니다
  boss: {
    time: 60,                  // 기본 제한 시간(초). 쇼핑으로 늘릴 수 있음
    hp: 4000,
    hitPenalty: 8,             // 보스에게 한 대 맞으면 깎이는 시간(초)
    roomW: 30,
    roomH: 22,
  },

  enemy: {
    baseHp: 30,
    baseHitPenalty: 5,         // 1층의 적에게 한 대 맞으면 깎이는 시간(초). 임시값
    growth: 1.1,               // 몬스터 성장률: 층마다 체력과 맞았을 때 깎이는 시간이 곱해지는 비율
    radius: 0.55,              // 기본 몸 크기(충돌 반지름). 종류에 radius가 있으면 그 값을 씀
    hitStun: 0.15,             // 맞았을 때 멈칫하는 시간
    armorKnockback: 0.15,      // 예고·돌진 중에 맞으면 넉백을 이 비율만큼만 받음 (슈퍼아머)
    baseCount: 3,              // 1층의 적 수. 2층마다 1마리씩 늘어남
    maxCount: 9,               // 적 수의 상한
    spawnSafeDist: 8,          // 플레이어 시작 지점에서 이 거리 안에는 적을 놓지 않음
    spawnCandidates: 3,        // 적 하나를 놓을 때 뽑아 보는 후보 위치 수 (많을수록 고르게 퍼짐)
    lungerRatio: 0.4,          // 방의 적 중 돌진 몹의 비율 (임시값). 3마리면 1마리, 9마리면 4마리

    // 적 종류별 설정. 위의 값은 모든 종류가 같이 쓰고, 종류마다 다른 값만 여기에 둡니다.
    // 공격 방식은 melee(앞쪽 부채꼴 휘두르기)와 lunge(직선 돌진) 두 가지이고,
    // 종류마다 가진 공격만 적습니다. 둘 다 가진 종류는 가까우면 휘두르고 멀면 돌진합니다.
    //   melee: start 이 거리 안이면 예고 시작 / windup 예고 시간 / reach 닿는 거리 / arc 부채꼴 각도
    //   lunge: start 이 거리 안이면 예고 시작 / windup 예고 시간 / speed 돌진 속도 / time 돌진 시간
    //   공통: speed 이동 속도 / recover 공격 후 빈틈 / hpMult 체력 배수
    //         knockbackMult 넉백을 받는 비율(없으면 1)
    //         drops 죽을 때 떨어뜨리는 환금 조각 수 [최소, 최대]. 없으면 떨어뜨리지 않음
    types: {
      // 근접 몹(기본형): 바짝 붙어서 플레이어처럼 앞쪽 부채꼴을 휘두름
      melee: {
        color: 0xc8524a,       // 붉은색
        size: [1, 1.3, 1],     // 몸통 상자의 가로, 높이, 세로
        speed: 4.5,
        recover: 0.7,
        hpMult: 1,
        drops: [1, 1],
        melee: { start: 1.45, windup: 0.3, reach: 1.9, arc: Math.PI * 0.6 },
      },
      // 돌진 몹: 멀리서 방향을 정한 뒤 직선으로 돌진
      lunger: {
        color: 0x8f5bd6,       // 보라색
        size: [0.9, 1.1, 1.3],
        speed: 3.2,
        recover: 0.7,
        hpMult: 1,
        drops: [1, 1],
        // start는 플레이어 공격이 닿는 거리(약 3.15)보다 훨씬 멀어서, 예고 중인 돌진 몹을 때리려면
        // 돌진 경로 안으로 들어가야 합니다. 돌진 거리(speed × time = 약 6.8칸)는 start보다 길어야 닿습니다
        lunge: { start: 5.0, windup: 0.5, speed: 17, time: 0.4 },
      },
      // 엘리트(미니 보스): 엘리트 방에 한 마리 추가로 나오는 크고 튼튼한 적. 두 공격을 다 씀 (임시값)
      elite: {
        color: 0xe8a23a,       // 주황색
        size: [1.6, 2.0, 1.6],
        radius: 0.9,
        speed: 3.8,
        recover: 0.6,
        hpMult: 6,
        drops: [6, 8],         // 일반 몹 6~8마리 분량을 한꺼번에 쏟음
        knockbackMult: 0.4,
        melee: { start: 2.0, windup: 0.4, reach: 2.8, arc: Math.PI * 0.7 },
        lunge: { start: 6.5, windup: 0.55, speed: 18, time: 0.45 },
      },
      // 보스: 체력은 CONFIG.boss.hp를 씁니다(층에 따라 변하지 않음). 두 공격을 다 씀 (임시값)
      boss: {
        color: 0x7a1f2e,       // 검붉은색
        size: [2.6, 3.2, 2.6],
        radius: 1.4,
        speed: 3.4,
        recover: 0.6,
        hpMult: 1,
        knockbackMult: 0.1,
        melee: { start: 2.8, windup: 0.45, reach: 3.8, arc: Math.PI * 0.8 },
        lunge: { start: 9, windup: 0.6, speed: 20, time: 0.5 },
      },
    },
  },

  // 방 크기(가로 W, 세로 H)와 기둥 개수. 방이 화면보다 커서 카메라가 플레이어를 따라갑니다
  room: { minW: 24, maxW: 36, minH: 18, maxH: 24, minPillars: 2, maxPillars: 7 },
};
