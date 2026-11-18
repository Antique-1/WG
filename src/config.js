// ─────────────────────────────────────────────
// 설정값: 밸런스는 여기 숫자만 바꾸면 됩니다
// "임시값"이라고 적힌 것은 전체 틀을 먼저 만들기 위해 임의로 정한 숫자입니다
// ─────────────────────────────────────────────
export const CONFIG = {
  // 강조색: 색마다 의미가 하나씩 고정돼 있습니다(docs/ART_DIRECTION.md의 컬러 코딩). 전부 임시값
  // 이 색들은 여기 적힌 의미로만 씁니다. 배경 장식에는 쓰지 않습니다(배경은 아래 env.biomes의 바탕색 계열만 씁니다).
  // 구간(바이옴)이 바뀌어도 이 색과 의미는 그대로입니다
  //
  // 정보색("어떤 종류·등급인가"를 알리는 색)은 강조색 규칙과 별개입니다(디렉터, 2026-11-18).
  // 방 종류 색은 아래 roomType에 모았고, 나머지는 각 항목 옆에 있습니다: 황금 상자 등급 색은 goldChest.grades,
  // 선택지의 등급·계열 색은 base.rarities와 base.families, 캐릭터별 카드 색은 characters. 이 색들은 강조색과 비슷해도 됩니다
  colors: {
    reward: 0xf2b632,          // 금색: 돈, 보상. 환금 조각의 색
    rewardBig: 0xffe08a,       // 큰 환금 조각. 같은 금색 계열에서 더 밝게(그전의 분홍은 의미가 정해지지 않은 색이라 뺐습니다)
    danger: 0x9b5cff,          // 보라: 침식, 위험, 적의 공격 예고(바닥의 예고 표시와 예고 중인 적의 몸빛)
    dangerHot: 0xd9c2ff,       // 적이 실제로 공격하는 순간(돌진 중)의 몸빛. 같은 보라 계열에서 더 밝게
    impact: 0xffffff,          // 흰색: 플레이어의 공격 궤적, 범위 피해, 타격 순간(맞은 적의 번쩍임)
    player: 0xffd84a,          // 캐릭터 옷: 배경에 없는 노랑. 지금은 임시 캡슐의 몸 색입니다(캐릭터마다 다른 색은 선택 화면의 카드에만 남습니다)

    // 장식의 빛: 배경 장식이 내는 빛의 색. 외곽 타일의 빛나는 선(env.edgeGlow)과 방 안 기둥 밑동의 고리에 씁니다.
    //   값을 따로 갖지 않고 지금 바이옴의 조명색(env.biomes의 lightColor)을 가리킵니다. 바이옴이 바뀌면 같이 바뀝니다.
    //   (get: 읽을 때마다 아래 함수가 계산해서 돌려주는 값입니다. 쓰는 쪽은 CONFIG.colors.decorGlow로 다른 색과 똑같이 읽습니다)
    get decorGlow() {
      return CONFIG.env.biomes[CONFIG.env.biome].lightColor;
    },

    // 방 종류 색: 문 위 팻말, 열린 문의 테두리와 문 앞 바닥의 빛, 침식 상점 물체에 씁니다.
    //   황금 방과 침식 상점은 뜻이 같은 강조색을 그대로 씁니다(황금 = 보상의 금색, 침식 = 보라).
    //   일반 전투와 엘리트는 강조색(금, 보라, 흰색, 캐릭터의 노랑)과 겹치지 않는 색입니다. 임시값(Claude 제안)
    roomType: {
      normal: 0x4cc9c0,        // 일반 전투: 청록. 가장 자주 나오는 방이라 차분한 색
      elite: 0xff5a4a,         // 엘리트 전투: 다홍. 더 위험한 방
      gold: 0xf2b632,          // 황금 방: 위 reward와 같은 금색
      timeshop: 0x9b5cff,      // 침식 상점: 위 danger와 같은 보라
    },
  },

  // 침식 타이머: 탑에서는 체력이 없고 이 시간이 곧 목숨입니다.
  // 가만히 있어도 1초에 1초씩 줄고, 맞으면 추가로 깎입니다. 0이 되면 파밍이 끝납니다.
  // 시간을 되돌리는 수단은 없습니다. 주어진 시간을 얼마나 잘 쓰는지가 한 판의 결과를 정합니다
  timer: {
    start: 180,                // 시작 시간(초). 임시값
  },

  // 모든 캐릭터가 같이 쓰는 값. 캐릭터마다 다른 값(공격 거리·각도·간격 등)은 아래 characters에 있습니다
  player: {
    speed: 7,
    radius: 0.5,
    invulnTime: 0.5,           // 맞은 뒤 무적 시간
    // 구르기 (임시값: 직접 플레이해 보고 조정)
    rollSpeed: 14,             // 구르는 동안의 이동 속도 (걷기의 2배)
    rollTime: 0.3,             // 구르기 지속 시간. 거리 = 속도 × 시간 = 약 4.2칸
    rollInvuln: 0.25,          // 구르기 시작부터 무적인 시간 (끝나기 직전 0.05초는 맞을 수 있음)
  },

  // 캐릭터(무기): 판을 시작하기 전에 고릅니다. 공격하는 모양이 서로 다릅니다 (전부 임시값)
  //   attackRange    공격이 닿는 거리(칸)
  //   attackArcDeg   부채꼴 각도(도)
  //   attackCooldown 공격 간격(초)
  //   knockback      때렸을 때 적을 밀어내는 세기. 밀려나는 거리는 약 "세기 ÷ 10"칸입니다(enemy.js에서 빠르게 줄어들기 때문).
  //                  한 대가 셀수록 더 밀도록 "6 × damageMult"에 맞췄습니다(검 0.6칸, 창 0.7칸, 쌍검 0.35칸, 대검 1.2칸).
  //                  쌍검이 검사만큼(0.6칸) 밀면 연타 서너 대 만에 적이 짧은 공격 거리 밖으로 밀려납니다
  //   damageMult     한 대의 피해 배수. 쉬지 않고 때릴 때의 초당 피해가 비슷하도록 "공격 간격 ÷ 0.38"에 맞췄습니다
  //                  (검 12 ÷ 0.38초 ≈ 창 14 ÷ 0.45초 ≈ 쌍검 7 ÷ 0.22초 ≈ 대검 25 ÷ 0.8초 ≈ 초당 31)
  //   rollCooldown   구르기 횟수 하나가 다시 차는 시간(초)
  //   chestHits      황금 상자를 여는 데 필요한 타격 수. 여는 시간이 약 3초로 비슷하도록 맞췄습니다
  //   unlock         해금 조건. 없으면(null) 처음부터 사용 가능
  //                    stat: 한 판의 결과 가운데 무엇을 볼지 (floor 도달 층, dodges 무적 구르기로 피한 횟수,
  //                          bossDamagePct 보스 체력을 깎은 비율 %)
  //                    value: 그 값이 이 숫자 이상이면 해금 / text: 화면에 보여 줄 조건 설명
  characters: {
    sword: {
      name: "검사", desc: "고르게 넓은 베기", color: 0x4fb3ff,
      attackRange: 2.6, attackArcDeg: 90, attackCooldown: 0.38, damageMult: 1, knockback: 6,   // 각도는 108 → 80 → 90 (넓어 보여 줄였다가, 해 보고 디렉터가 90으로 정함)
      rollCooldown: 0.8, chestHits: 8,
      unlock: null,
    },
    spear: {
      name: "창병", desc: "좁고 긴 찌르기", color: 0x6fe0a0,
      attackRange: 4.2, attackArcDeg: 30, attackCooldown: 0.45, damageMult: 1.18, knockback: 7,
      rollCooldown: 0.8, chestHits: 7,
      unlock: { stat: "floor", value: 10, text: "한 판에 10층 도달" },
    },
    dual: {
      name: "쌍검", desc: "짧고 빠른 연타. 구르기 쿨타임이 짧음", color: 0xffb86b,
      attackRange: 1.8, attackArcDeg: 90, attackCooldown: 0.22, damageMult: 0.58, knockback: 3.5,   // 각도는 100 → 80 → 90 (검사와 같은 이유)
      rollCooldown: 0.5, chestHits: 14,
      unlock: { stat: "dodges", value: 30, text: "한 판에 무적 구르기로 30번 회피" },
    },
    great: {
      name: "대검", desc: "느리고 강한 한 방", color: 0xd67bff,
      attackRange: 3.0, attackArcDeg: 150, attackCooldown: 0.8, damageMult: 2.1, knockback: 12,
      rollCooldown: 0.8, chestHits: 4,
      unlock: { stat: "bossDamagePct", value: 50, text: "보스 체력을 50% 이상 깎기" },
    },
  },

  // 무기와 레벨: 탑에서는 오르지 않습니다. 탑은 돈(환금 아이템)만 버는 구간이고,
  // 무기와 레벨은 파밍이 끝난 뒤 기지의 뽑기에서 "무기 강화", "레벨 업" 카드를 골라서만 올립니다
  // (카드는 아래 base.perks 목록의 맨 끝에 있습니다). 매 판 무기 1단계, 레벨 1에서 시작합니다
  //   공격력 = 무기 공격력 × 캐릭터의 피해 배수 × 레벨 보정 × 선택지의 공격력 증가
  //   무기 공격력 = baseDamage × (1 + damagePerStage)^(단계 - 1)
  //   레벨 보정   = 1 + damagePerLevel × (레벨 - 1)
  weapon: {
    baseDamage: 12,            // 1단계 무기의 공격력
    maxStage: 20,              // 무기 단계의 끝
    damagePerStage: 0.10,      // 한 단계마다 공격력이 10%씩 곱해짐 (20단계면 1.1^19 = 약 6.1배). 임시값
  },
  level: {
    damagePerLevel: 0.10,      // 레벨 1마다 공격력 +10% (더해짐. 레벨 11이면 +100%). 상한 없음. 임시값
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
    // 색은 맨 위 colors의 reward(조각)와 rewardBig(큰 조각)를 씁니다
  },

  // 방 종류: 문 2개에 아래 종류 중 하나씩을 가중치에 따라 무작위로 뽑습니다 (가중치는 임시값)
  //   weight가 클수록 자주 나옵니다. 좋은 방(황금 상자)과 엘리트 전투는 낮게 잡았습니다
  //   침식 시간을 회복하는 방은 없습니다. 주어진 시간을 어디에 쓸지가 문 선택입니다
  //   방 종류의 색은 맨 위 colors.roomType에 있습니다
  rooms: {
    kinds: {
      normal:   { label: "일반 전투",   weight: 60 },  // 몹이 죽을 때 환금 조각을 떨어뜨림
      elite:    { label: "엘리트 전투", weight: 16 },  // 엘리트 추가. 시간이 더 들지만 엘리트가 조각을 많이 쏟음
      timeshop: { label: "침식 상점",   weight: 16 },  // 몹 없음. 침식 시간을 내고 물건을 삼
      gold:     { label: "황금 상자",   weight: 8 },   // 몹 없음. 공격해서 여는 상자. 상자는 이 방에서만 나옴
    },
  },

  // 황금 상자: 황금 상자 방에만 있고, 공격해서 엽니다 (전부 임시값)
  //   때릴 때마다 확률로 등급이 한 단계 오르고, 정해진 타격 수만큼 때리면 그때의 등급으로 열립니다.
  //   때리는 동안에도 침식 타이머는 흐릅니다. 그 시간만큼 보상이 큽니다
  //   타격 수는 캐릭터마다 다릅니다(characters의 chestHits). 여는 데 걸리는 시간을 비슷하게 맞추기 위해서입니다
  goldChest: {
    // 등급 4단계. 레어에서 시작합니다
    //   rewardMult: 열렸을 때 받는 값 = 그 층 환금 아이템 값 × 이 배수 (평균 약 5.6배)
    //               낮은 등급은 적게, 높은 등급은 훨씬 많이 줍니다. 한 판에 번 돈이 판마다 크게 달라지게 하려는 것입니다
    //               (디렉터 방향: 편차가 커야 "운 좋은 한 판"이 생긴다. 편차의 대부분이 이 상자에서 나옵니다).
    //               그전 값은 1.5 / 3 / 6 / 15였습니다. 이 배수를 바꾸면 보스 처치율이 같이 움직이므로 boss.hp를 다시 맞춥니다
    //   upChance: 한 번 때릴 때 다음 등급으로 오를 확률. 타격 수가 baseHits일 때의 값이고,
    //             타격 수가 다르면 코드에서 upChance × (baseHits ÷ 타격 수)로 자동 계산합니다
    //             (적게 때리는 캐릭터는 한 번에 오를 확률이 높아서, 끝까지 열었을 때의 기대는 비슷합니다)
    //   pieces: 열릴 때 쏟아지는 조각 수 (보상 값을 이 개수로 나눠서 쏟음. 보이는 양만 다름)
    grades: [
      { name: "레어",     color: 0x4fa3ff, rewardMult: 1,   upChance: 0.25, pieces: 6 },
      { name: "에픽",     color: 0xb06bff, rewardMult: 2.5, upChance: 0.12, pieces: 9 },
      { name: "유니크",   color: 0xffd24a, rewardMult: 8,   upChance: 0.05, pieces: 12 },
      { name: "레전드리", color: 0x5bd66f, rewardMult: 30,  upChance: 0,    pieces: 18 },
    ],
    baseHits: 8,               // upChance의 기준이 되는 타격 수 (검)
    radius: 1.0,               // 상자의 크기(공격이 닿는 판정과 몸이 막히는 범위). 모델을 키우면 같이 키웁니다
    flashTime: 0.35,           // 등급이 오르는 순간 번쩍이는 시간(초)
    openDelay: 0.6,            // 다 때린 뒤 열릴 때까지 기다리는 시간(초). 마지막 한 대에서 등급이 올랐을 때 그것을 볼 시간입니다.
                               // flashTime보다 길어야 번쩍임이 끝나고 새 등급 색이 잠깐 보입니다. 이 동안에도 침식 타이머는 흐릅니다
    openSwell: 0.15,           // 열리기를 기다리는 동안 부풀어 오르는 비율 (0.15 = 열리는 순간 15% 커져 있음)
    tickColor: 0xffffff,       // 상자 위 눈금(남은 타격 수)의 색
    tickUsedColor: 0x3a3f4a,   // 이미 때린 칸의 색
    tickHeight: 2.2,           // 눈금 줄의 높이(바닥에서). 상자 모델(높이 약 1.6칸)보다 높아야 가리지 않습니다
    // 등급을 보여 주는 방법: 바닥 고리의 색. 등급이 오르는 순간에는 잠깐 커지고 등급 색으로 밝아짐
    ringInner: 1.3,            // 바닥 고리의 안쪽 반지름
    ringOuter: 1.55,           // 바닥 고리의 바깥 반지름
    ringOpacity: 0.85,         // 바닥 고리의 진하기
    modelGlow: 0,              // 모델이 평소에 등급 색으로 빛나는 세기. 0 = 평소에는 빛나지 않고 등급은 바닥 고리로만 보여 줌.
                               // 0.18이었을 때는 등급 색이 모델 전체에 덧씌워져 금색이 뿌옇게 보였습니다(특히 파랑·보라 등급).
                               // 승급 순간의 번쩍임(flashGlow)은 이 값과 관계없이 그대로 나옵니다
    boxGlow: 0.35,             // 모델이 없을 때 쓰는 임시 상자 도형이 빛나는 세기
    flashScale: 0.35,          // 등급이 오르는 순간 커지는 비율 (0.35 = 35% 커졌다가 돌아옴)
    flashGlow: 1.4,            // 등급이 오르는 순간 더해지는 빛의 세기
  },

  // 침식 상점: 탑 안에 있는 상점. 돈이 아니라 침식 시간(초)을 내고 삽니다 (전부 임시값. 대충 정해 둔 것)
  //   탑에서는 돈만 벌기 때문에 물건도 전부 돈에 관한 것입니다. 물건마다 한 번 들를 때 한 번씩만 살 수 있습니다
  //   cost: 내는 시간(초)
  //   lootMult: 그 층 환금 아이템 값의 이 배수만큼을 바로 받음
  //   dropMult: 이번 판 동안 몹이 떨어뜨리는 조각의 값에 이 배수를 곱함 (일찍 살수록 이득)
  //   상점 물체의 색은 맨 위 colors.roomType의 timeshop(보라)입니다
  timeShop: {
    items: [
      { id: "loot",      name: "환금 아이템 (값 1.5배)",      cost: 15, lootMult: 1.5 },
      { id: "bigLoot",   name: "환금 아이템 꾸러미 (값 4배)", cost: 30, lootMult: 4 },
      { id: "dropBoost", name: "이번 판 동안 조각의 값 +20%", cost: 20, dropMult: 1.2 },
    ],
  },

  // 기지(쇼핑): 타이머가 끝난 뒤, 환금 아이템을 판 돈으로 캐릭터를 키워 보스전을 준비합니다 (전부 임시값)
  //   들어가면 바로 무작위 선택지 3개가 나옵니다. 하나를 고르면 고정 가격을 쓰고, 다음 3개가 바로 이어서 나옵니다.
  //   돈이 떨어질 때까지 반복합니다
  //   선택지는 "조건(when) × 효과(stat 또는 area)" 부품으로 만듭니다. 계산은 perk.js가 합니다
  base: {
    drawPrice: 80,             // 선택지 하나를 고를 때 쓰는 돈 (고정). 보통 한 판에 8~11번 고르게 맞춘 값
    choices: 3,                // 한 번에 나오는 선택지 수
    lowTime: 20,               // "남은 시간 20초 이하" 조건의 기준(초)
    stackResetTime: 2,         // 누적 효과(연속 베기): 이 시간(초) 동안 못 때리면 초기화
    critMult: 2,               // 치명타가 나면 피해가 이 배수가 됨

    // 선택지 등급 4단계. weight: 뽑힐 가중치(합이 100이라 그대로 퍼센트)
    //   선택지마다 values에 등급별 수치를 [일반, 희귀, 영웅, 전설] 순서로 적습니다
    rarities: [
      { name: "일반", color: "#9aa3ad", weight: 60 },
      { name: "희귀", color: "#4fa3ff", weight: 30 },
      { name: "영웅", color: "#b06bff", weight: 9 },
      { name: "전설", color: "#ff9a3d", weight: 1 },
    ],

    // 계열 4개. 같은 계열의 선택지를 familyBonusCount개 모으면 그 계열의 보너스가 열립니다
    //   개수는 등급과 상관없이 고른 선택지 하나를 1개로 셉니다("항상" 선택지를 두 번 고르면 2개, 교체는 그대로 1개)
    //   bonus: 화면에 보여 줄 설명. 그 뒤의 숫자가 실제 보너스 값입니다
    familyBonusCount: 3,
    families: {
      combo: { name: "연타", color: "#5fd3b3", bonus: "모든 공격이 20% 확률로 한 번 더 들어감", extraHitChance: 0.2 },
      heavy: { name: "강타", color: "#ff7a6b", bonus: "치명타 피해가 2배에서 3배로",           critMult: 3 },
      evade: { name: "회피", color: "#7ab8ff", bonus: "구르기를 두 번까지 모아 둘 수 있음",     rollCharges: 2 },
      grit:  { name: "집념", color: "#d6a45b", bonus: "보스전에서 처음 맞는 한 대는 시간을 잃지 않음", freeHits: 1 },
    },

    // 여러 선택지를 합친 값의 상한. 여기 없는 수치는 상한이 없습니다
    statCaps: {
      haste: 70,               // 공격 간격 감소는 전부 합쳐 70%까지만 적용
      rollHaste: 80,           // 구르기 쿨타임 감소는 80%까지 (구르기를 끊임없이 쓰는 것을 막는 임시 상한)
      guard: 80,               // 맞을 때 잃는 시간 감소는 80%까지 (맞아도 시간을 안 잃게 되는 것을 막는 임시 상한)
      bossSlow: 80,            // 보스 둔화는 80%까지 (보스가 완전히 멈추는 것을 막는 임시 상한)
      weapon: 19,              // 무기는 1단계에서 시작해 19단계까지 더 오름 (= 20단계). weapon.maxStage - 1과 같아야 함
    },

    // 선택지 목록. 새 선택지는 여기에 한 줄 추가하면 됩니다
    //   id      코드에서 구분하는 이름(겹치면 안 됨)
    //   family  계열: combo(연타), heavy(강타), evade(회피), grit(집념). 강화 카드는 계열이 없습니다(null)
    //   when    조건
    //             always     항상                      (여러 번 고를 수 있고 합산됨)
    //             onHit      적중할 때마다 누적         (stacks: 최대 누적 횟수)
    //             third      세 번째 공격마다
    //             afterRoll  구르기 직후 첫 공격        (duration이 있으면 "구르기 직후 N초간")
    //             onDodge    무적 구르기로 피했을 때    (duration: 지속 시간)
    //             lowTime    남은 시간이 lowTime초 이하일 때
    //             bossGap    보스가 빈틈 상태일 때
    //             onHurt     맞았을 때                  (duration: 지속 시간)
    //           always가 아닌 선택지는 하나만 가집니다. 더 높은 등급일 때만 다시 뜨고, 고르면 교체됩니다
    //   효과    stat: 조건이 맞는 동안 바뀌는 수치 이름 (아래)  또는  area: 범위 피해의 반지름(칸)
    //             haste      공격 간격 감소(%)          power      공격력 증가(%). 범위 피해에도 반영됨
    //             damage     그 공격의 피해 증가(%)      crit       치명타 확률(%)
    //             rollHaste  구르기 쿨타임 감소(%)      bossTime   보스전 시간 증가(초)
    //             arc        부채꼴 각도 증가(도)        range      공격 거리 증가(칸)
    //             moveSpeed  이동 속도 증가(%)          guard      맞을 때 잃는 시간 감소(%)
    //             bossSlow   보스가 느려지는 정도(%)     slow       공격 간격 증가(%). 대가로 붙는 수치
    //             weapon     무기 단계 증가              level      레벨 증가
    //   also    효과에 덧붙는 대가. { stat, value }: 고를 때마다 그 수치가 value만큼 더해집니다(등급과 무관)
    //   weight  뽑기에 나올 가중치. 적지 않으면 1 (3이면 다른 선택지보다 세 배 자주 나옴)
    //   "항상" 선택지는 합친 값이 statCaps의 상한에 닿으면 더 나오지 않습니다(골라도 소용없으므로)
    //   values  등급별 수치 [일반, 희귀, 영웅, 전설]. area 선택지는 "공격력의 몇 %"
    //   text    설명. {v} 자리에 등급별 수치가 들어갑니다. 조건 문구는 자동으로 앞에 붙습니다
    perks: [
      // ── 연타 ──
      { id: "quickHands",  family: "combo", name: "빠른 손",      when: "always",    stat: "haste",     values: [6, 10, 15, 30],     text: "공격 간격 -{v}%" },
      { id: "chainCut",    family: "combo", name: "연속 베기",    when: "onHit",     stat: "damage",    values: [2, 3, 5, 10],       text: "피해 +{v}% 누적 (최대 10번, 맞거나 2초간 못 때리면 초기화)", stacks: 10 },
      { id: "shockwave",   family: "combo", name: "충격파",       when: "third",     area: 3,           values: [40, 65, 100, 200],  text: "주변 3칸에 공격력의 {v}% 범위 피해" },
      { id: "wideCut",     family: "combo", name: "넓은 베기",    when: "always",    stat: "arc",       values: [15, 25, 40, 80],    text: "부채꼴 +{v}도" },
      { id: "flurry",      family: "combo", name: "몰아치기",     when: "bossGap",   stat: "haste",     values: [12, 20, 30, 50],    text: "공격 간격 -{v}%" },
      { id: "quicken",     family: "combo", name: "가속",         when: "lowTime",   stat: "haste",     values: [10, 16, 25, 45],    text: "공격 간격 -{v}%" },
      // ── 강타 ──
      { id: "sharpen",     family: "heavy", name: "날 세우기",    when: "always",    stat: "power",     values: [8, 13, 20, 40],     text: "공격력 +{v}%" },
      { id: "vitalSpot",   family: "heavy", name: "급소",         when: "always",    stat: "crit",      values: [6, 10, 15, 30],     text: "치명타 확률 +{v}%" },
      { id: "thirdStrike", family: "heavy", name: "세 번째 일격", when: "third",     stat: "damage",    values: [60, 100, 150, 300], text: "그 공격의 피해 +{v}%" },
      { id: "longBlade",   family: "heavy", name: "긴 날",        when: "always",    stat: "range",     values: [0.3, 0.5, 0.8, 1.5], text: "공격 거리 +{v}칸" },
      { id: "heavyBlow",   family: "heavy", name: "무거운 일격",  when: "always",    stat: "damage",    values: [40, 55, 75, 130],   text: "피해 +{v}%, 대신 공격 간격 +25%", also: { stat: "slow", value: 25 } },
      { id: "exploit",     family: "heavy", name: "빈틈 노리기",  when: "bossGap",   stat: "damage",    values: [20, 32, 50, 100],   text: "피해 +{v}%" },
      // ── 회피 ──
      { id: "nimble",      family: "evade", name: "날랜 몸",      when: "always",    stat: "rollHaste", values: [10, 16, 25, 50],    text: "구르기 쿨타임 -{v}%" },
      { id: "rollCounter", family: "evade", name: "구르기 반격",  when: "afterRoll", stat: "damage",    values: [80, 130, 200, 400], text: "피해 +{v}%" },
      { id: "closeCall",   family: "evade", name: "아슬아슬",     when: "onDodge",   stat: "power",     values: [20, 32, 50, 100],   text: "공격력 +{v}%", duration: 3 },
      { id: "lightFoot",   family: "evade", name: "가벼운 발",    when: "always",    stat: "moveSpeed", values: [6, 10, 15, 30],     text: "이동 속도 +{v}%" },
      { id: "momentum",    family: "evade", name: "기세",         when: "afterRoll", stat: "haste",     values: [15, 24, 35, 60],    text: "공격 간격 -{v}%", duration: 2 },
      { id: "afterimage",  family: "evade", name: "잔영",         when: "onDodge",   area: 3,           values: [100, 160, 250, 500], text: "주변 3칸에 공격력의 {v}% 범위 피해" },
      // ── 집념 ──
      { id: "leeway",      family: "grit",  name: "여유",         when: "always",    stat: "bossTime",  values: [5, 8, 12, 25],      text: "보스전 시간 +{v}초" },
      { id: "lastStand",   family: "grit",  name: "배수진",       when: "lowTime",   stat: "power",     values: [25, 40, 60, 120],   text: "공격력 +{v}%" },
      { id: "rage",        family: "grit",  name: "분노",         when: "onHurt",    stat: "power",     values: [20, 32, 50, 100],   text: "공격력 +{v}%", duration: 5 },
      { id: "callus",      family: "grit",  name: "굳은살",       when: "always",    stat: "guard",     values: [10, 16, 25, 50],    text: "맞을 때 잃는 시간 -{v}%" },
      { id: "pressure",    family: "grit",  name: "압박",         when: "lowTime",   stat: "bossSlow",  values: [15, 25, 35, 60],    text: "보스가 {v}% 느려짐" },
      { id: "endure",      family: "grit",  name: "버티기",       when: "onHurt",    stat: "bossSlow",  values: [20, 30, 45, 70],    text: "보스가 {v}% 느려짐", duration: 3 },
      // ── 강화 (계열 없음. 계열 개수에 들어가지 않습니다) ──
      { id: "weaponUp",    family: null,    name: "무기 강화",    when: "always",    stat: "weapon",    values: [1, 2, 3, 5],        text: "무기 +{v}단계", weight: 3 },
      { id: "levelUp",     family: null,    name: "레벨 업",      when: "always",    stat: "level",     values: [1, 2, 3, 5],        text: "레벨 +{v}", weight: 3 },
    ],
  },

  // 보스전: 제한 시간 안에 보스를 잡아야 합니다. 맞으면 시간이 깎입니다 (전부 임시값)
  //   보스 체력 ÷ 제한 시간 = 필요한 초당 피해량. 파밍이 부족하면 시간 안에 못 잡게 하는 숫자입니다
  boss: {
    time: 60,                  // 기본 제한 시간(초). 기지 선택지 "여유"로 늘릴 수 있음
    hp: 10000,                 // npm run sim으로 맞춘 값: 잘하는 플레이어의 처치율이 약 20% (황금 상자 보상을 가파르게 하면서 9000 → 10000)
    hitPenalty: 6,             // 보스에게 한 대 맞으면 깎이는 시간(초)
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
    //         stunMult 맞았을 때 멈칫하는 시간의 비율(없으면 1). 0이면 맞아도 멈칫하지 않음
    //         drops 죽을 때 떨어뜨리는 환금 조각 수 [최소, 최대]. 없으면 떨어뜨리지 않음
    types: {
      // 근접 몹(기본형): 바짝 붙어서 플레이어처럼 앞쪽 부채꼴을 휘두름
      melee: {
        color: 0xc8524a,       // 붉은색
        size: [1, 1.3, 1],     // 몸통 상자의 가로, 높이, 세로
        speed: 4.5,
        recover: 0.6,          // 0.7 → 0.6: 공격 속도를 조금만 올림(디렉터 요청). 붙어서 한 번 공격하는 주기가 1.0초 → 0.9초
        hpMult: 1,
        drops: [1, 1],
        melee: { start: 1.45, windup: 0.3, reach: 1.9, arc: Math.PI * 0.6 },
      },
      // 돌진 몹: 멀리서 방향을 정한 뒤 직선으로 돌진
      lunger: {
        color: 0x7ed46a,       // 초록색. 보라(0x8f5bd6)였으나 보라는 "위험·공격 예고"의 색이라 몸이 보라면 예고의 몸빛이 안 보입니다. 임시값
        size: [0.9, 1.1, 1.3],
        speed: 3.2,
        recover: 0.6,          // 0.7 → 0.6: 근접 몹과 같이 조금만 올림. 예고 + 돌진 + 빈틈 = 1.6초 → 1.4초
        hpMult: 1,
        drops: [1, 1],
        // start는 플레이어 공격이 닿는 거리(약 3.15)보다 훨씬 멀어서, 예고 중인 돌진 몹을 때리려면
        // 돌진 경로 안으로 들어가야 합니다. 돌진 거리(speed × time = 약 6.8칸)는 start보다 길어야 닿습니다
        // windup은 0.5 → 0.4 (디렉터 지정). 보고 구를 수 있는 시간이 그만큼 짧아집니다
        lunge: { start: 5.0, windup: 0.4, speed: 17, time: 0.4 },
      },
      // 엘리트(미니 보스): 엘리트 방에 한 마리 추가로 나오는 크고 튼튼한 적. 두 공격을 다 씀 (임시값)
      elite: {
        color: 0xb03a5a,       // 진한 다홍색. 주황(0xe8a23a)이었으나 보상의 금색과 거의 같아서 바꿨습니다. 근접 몹과는 크기로 구분됩니다. 임시값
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
        // 보스는 맞아도 멈칫하지 않습니다. 멈칫하게 두면 공격 간격이 멈칫 시간(hitStun)보다 짧아졌을 때
        // 보스가 계속 멈춰 있어서 한 대도 못 때리게 됩니다(쌍검에 공격 간격 감소를 모으면 일어남)
        stunMult: 0,
        melee: { start: 2.8, windup: 0.45, reach: 3.8, arc: Math.PI * 0.8 },
        lunge: { start: 9, windup: 0.6, speed: 20, time: 0.5 },
      },
    },
  },

  // 3D 모델: public/models/ 폴더에 있는 .glb 파일을 한 줄씩 등록합니다. 불러오는 것은 models.js가 합니다.
  // 파일이 없으면 그 물체는 임시 도형으로 나옵니다(게임은 멈추지 않습니다)
  //   file         public/models/ 안의 파일 이름 (대소문자까지 같아야 합니다)
  //   scale        크기 배수. 모델마다 만든 크기가 달라서 게임의 칸 단위에 맞춥니다
  //   rotationY    세워 둔 채로 돌리는 각도(도). 앞면이 카메라를 향하게 맞춥니다
  //   envIntensity 금속 표면에 주변이 비치는 세기. 높이면 금속이 밝고 반짝입니다
  models: {
    // 황금 상자: 원래 크기는 가로 0.98, 높이 0.87, 깊이 0.71칸. 1.8배면 가로 약 1.8칸, 높이 약 1.6칸
    // (1.35배에서 디렉터 요청으로 키움. 크기를 바꾸면 goldChest의 radius, tickHeight, ringInner·ringOuter도 같이 맞춥니다)
    // envIntensity는 1.0이면 밝게 떠 보여서 0.4로 낮췄습니다(디렉터: 더 진하게). 0이면 어둡고 탁합니다
    goldChest: { file: "GoldChest.glb", scale: 1.8, rotationY: 0, envIntensity: 0.4 },
    // 바닥 타일 모델은 여기에 등록한 뒤, 아래 env.floor.tiles의 model에 그 이름을 적습니다. 예: floorBase: { file: "FloorTile_Base.glb", scale: 1, rotationY: 0, envIntensity: 0 }
    // (타일은 조명을 받지 않는 재질로 바꿔 그리므로 envIntensity는 쓰이지 않습니다. 0으로 둡니다)
  },

  // 방 크기(가로 W, 세로 H)와 기둥 개수. 방이 화면보다 커서 카메라가 플레이어를 따라갑니다
  // 방 크기는 바닥 타일 한 칸(env.tileSize)의 배수로 맞춰집니다(타일이 잘리지 않게). 보스 방(boss.roomW, roomH)도 같습니다
  room: { minW: 24, maxW: 36, minH: 18, maxH: 24, minPillars: 2, maxPillars: 7 },

  // 카메라: 보는 각도와 위치는 그대로이고, 화면에 옮기는 방식(투영)만 고릅니다
  //   projection  "orthographic" 직교: 멀리 있어도 크기가 같게 보입니다(쿼터뷰 게임의 평평한 느낌)
  //               "perspective"  원근: 멀리 있는 것이 작게 보입니다(2026-11-18 전까지 쓰던 방식)
  //   viewHeight  직교일 때 화면 세로에 들어오는 길이(칸). 줄이면 확대, 늘리면 축소. 임시값
  //               (24는 원근 카메라가 플레이어 근처를 보여 주던 크기와 거의 같습니다)
  //   fov         원근일 때의 시야각(도)
  camera: { projection: "orthographic", viewHeight: 24, fov: 45 },

  // ─────────────────────────────────────────────
  // 방 환경 아트: 바닥 타일, 테두리, 가운데 문양, 블룸, 비네트. 그리는 것은 roomart.js와 postfx.js입니다
  // 방의 겉모습에 관한 값은 전부 이 객체 하나에 있습니다 (색과 수치는 전부 임시값)
  //
  // 구역(바깥 → 안): 화면 밖(허공의 색) → 벽 → 바닥 타일. 벽은 걸을 수 있는 범위의 가장자리에 서 있습니다
  // (2026-11-18 오전에는 벽 대신 빛나는 테두리 타일을 두른 "허공에 뜬 판"이었고, 같은 날 벽으로 바꿨습니다)
  // ─────────────────────────────────────────────
  env: {
    // 바이옴(구간) 정의: 구간마다 달라지는 것을 한 묶음으로 둡니다(docs/ART_DIRECTION.md).
    // 배경은 한 계열의 색만 쓰고, 강조색(맨 위 colors)은 배경에 쓰지 않습니다
    //   void        화면 밖(허공)
    //   floor       바닥색. 화면에 이 색 그대로 나옵니다(조명을 받지 않는 재질)
    //   wall        벽색. 벽과 기둥
    //   trim        빛나지 않는 장식 선: 문틀, 가운데 문양.
    //               바탕색과 같은 계열에서 조금 밝은 색으로 둡니다(강조색보다 눈에 띄면 안 됩니다)
    //   lightColor  조명색. 이 구간의 광원(화로 등)이 내는 빛의 색이고, 환경광에도 약하게 섞여 화면의 색조를 하나로 묶습니다.
    //               그 바이옴의 주조색을 따라갑니다. 바이옴마다의 색은 디렉터가 정하고, 그때 여기에 맞춰 넣습니다
    //               장식의 빛(colors.decorGlow: 외곽 타일의 빛나는 선, 방 안 기둥의 고리)도 이 색입니다.
    //               강조색(금, 보라, 흰색)과 겹치지 않고 그보다 어둡게 보여야 합니다
    //   fog         안개색. 정의만 해 두었고 아직 화면에 쓰지 않습니다(안개를 넣을 때 씁니다)
    //   lights      이 구간이 쓰는 광원 종류의 목록. 종류별 설정은 아래 lightTypes에 있습니다
    //   edgePattern 외곽 장식 띠의 무늬. 무늬는 이미지 파일이 아니라 코드로 그리므로(patterns.js) 바이옴마다 다른 것을 쓸 수 있습니다
    // 구간이 바뀌면 이 묶음만 바꿉니다. 바이옴을 늘리려면 biomes에 한 줄 추가하고 biome에 그 이름을 적습니다
    // (아트 방향의 예: 석조 지하(남색) → 이끼 낀 폐허(청록) → 용암이 비치는 심층(적갈색) → 침식된 최상층(보라).
    //  지금은 첫 구간만 있고, 층에 따라 바꾸는 기능은 아직 없습니다)
    biome: "stone",
    biomes: {
      // 석조 지하(남색). trim과 lightColor는 임시값. lightColor는 그전의 colors.decorGlow 값을 그대로 옮긴 것입니다
      stone: {
        void: 0x0e1220, floor: 0x1e2540, wall: 0x2a3358, trim: 0x55679f,
        lightColor: 0xcf5f2a,    // 주황(시험. 그전에는 밝은 파랑 0x5f78c8). 보상의 금색(0xf2b632)보다 붉고 어둡게 잡았습니다
        fog: 0x0e1220,           // 화면 밖과 같은 색
        lights: ["brazier"],     // 화로
        edgePattern: "meander",  // 외곽 장식 띠의 무늬 이름(patterns.js에 그리는 함수가 있습니다).
                                 //   "meander" 뇌문(직각으로 꺾이며 되풀이되는 번개무늬) / "diamond" 마름모와 점이 번갈아 나옴
      },
    },

    // 바이옴 조명: 조명색을 화면 전체에 묻히는 방법 (전부 임시값)
    //   광원과 빛 번짐은 벽 쪽에만 둡니다. 밝기는 강조색(금, 보라, 흰색)보다 낮게 둡니다
    lighting: {
      ambientTint: 0.15,       // 환경광(장면 전체를 고르게 비추는 빛)에 조명색을 섞는 비율. 0이면 섞지 않음.
                               // 조명을 받는 물체(캐릭터, 몹, 상자, 방 안 기둥)의 색조만 달라집니다(바닥과 벽은 조명을 받지 않는 재질)
      maxPointLights: 2,       // 진짜로 주변을 비추는 광원(포인트 라이트)의 최대 개수. 비싼 계산이라 플레이어와 가까운 광원에만 쓰고,
                               // 나머지 광원의 빛은 바닥과 벽에 그려 넣은 빛 번짐으로만 나타냅니다
    },

    // 광원 종류별 설정. 바이옴의 lights에 이름이 적힌 종류만 그 구간에 놓입니다
    lightTypes: {
      // 화로: 뒤쪽 벽에 걸립니다. 문마다 양옆에 하나씩(문이 없는 보스 방에는 벽의 좌우에 하나씩)
      brazier: {
        height: 2.5,           // 화로가 걸리는 높이(칸). 캐릭터 키(약 1.9)보다 높아서 캐릭터를 가리지 않습니다
        size: 1.35,            // 화로의 크기 배수(1 = 그릇의 지름 약 0.7칸)
        doorGap: 1.1,          // 문틀 바깥쪽에서 화로까지의 거리(칸)
        flameGlow: 0.9,        // 불꽃의 밝기 = 조명색 × 이 값
        flicker: 0.12,         // 밝기가 흔들리는 폭(0.12 = ±12%). 불꽃, 빛 번짐, 포인트 라이트가 같이 흔들립니다
        flickerSpeed: 1,       // 흔들리는 빠르기(1 = 기본)
        floorRadius: 2.6,      // 화로 아래 바닥에 번지는 빛의 반지름(칸)
        floorGlow: 0.3,        // 바닥에 번지는 빛의 세기(0 끔)
        wallRadius: 1.7,       // 화로 둘레 벽에 번지는 빛의 반지름(칸)
        wallGlow: 0.3,         // 벽에 번지는 빛의 세기(0 끔)
        pointIntensity: 2.5,   // 포인트 라이트의 세기. 화로 근처의 캐릭터와 몹에 조명색이 묻는 정도
        pointRange: 7,         // 포인트 라이트가 닿는 거리(칸). 방 가운데까지는 닿지 않게 둡니다
      },
    },

    tileSize: 2,               // 타일 한 칸의 한 변(칸). 타일 모델은 이 크기에 맞게 만들거나 models의 scale로 맞춥니다

    // 바닥 타일: 칸마다 아래 목록에서 가중치에 따라 하나를 뽑고, 90도 단위로 무작위로 돌려 놓습니다.
    // 배치는 방 시드로 정해지므로 같은 시드의 방은 언제나 같은 배치가 나옵니다
    floor: {
      // 바닥의 색은 위 바이옴의 floor입니다(남색 0x1e2540의 명도는 약 0.25)
      valueJitter: 0.015,      // 타일마다 명도가 이만큼 무작위로 달라짐(±, 명도 0 ~ 1 기준). 바닥이 한 장처럼 보이지 않게 하는 값. 0이면 끔
      matchValue: true,        // 모델 타일을 바이옴의 바닥 색으로 물들이고 평균 밝기를 맞출지. false면 모델의 그림을 만든 그대로 보여 줍니다
      centerZone: 0.5,         // 중앙 전투 구역의 크기(방의 절반 크기에 대한 비율). 이 안에는 기본 타일만 놓입니다.
                               // 그 밖에서는 바깥으로 갈수록 변형 타일이 자주 나옵니다
      // 타일 목록
      //   id      구분하는 이름. 모델이 없을 때 그리는 임시 무늬의 이름이기도 합니다(base, crack, inset, studs)
      //   model   models에 등록한 타일 모델의 이름. null이면 임시 무늬 타일로 나옵니다
      //   weight  가중치. 변형 타일(variant: true)의 가중치 합 ÷ 전체 합 = 방 전체에서 변형 타일이 차지하는 비율
      //           (지금은 기본 75 : 변형 25. 중앙에는 변형이 없으므로 그만큼 외곽에 몰립니다)
      //   variant 변형 타일인지. false인 것이 기본 타일입니다(여러 개면 그 안에서 가중치로 뽑습니다)
      tiles: [
        { id: "base",  model: null, weight: 75, variant: false },
        { id: "crack", model: null, weight: 10, variant: true },    // 금 간 타일
        { id: "inset", model: null, weight: 8,  variant: true },    // 안쪽에 네모 홈이 파인 타일
        { id: "studs", model: null, weight: 7,  variant: true },    // 작은 징이 박힌 타일
      ],
    },

    // 벽: 걸을 수 있는 범위의 가장자리에 세웁니다. 보이는 모습일 뿐이고 충돌은 벽과 관계없이 그 범위의 가장자리에서 막힙니다
    //   뒤쪽 벽과 좌우 벽은 높게, 앞쪽(카메라 쪽) 벽은 시야를 가리지 않게 낮은 턱으로 둡니다(컷어웨이)
    //   면의 밝기는 두 단계입니다: 윗면은 밝게, 옆면은 한 단계 어둡게. 색은 바이옴의 wall 색에서 나옵니다
    //   벽의 안쪽 면은 일직선이고 걸을 수 있는 범위의 가장자리에 딱 붙습니다(벽을 따라 선 기둥은 2026-11-18에 없앴습니다:
    //   두꺼운 벽 윗면과 합쳐져 ㄴ자로 꺾인 것처럼 보였습니다)
    wall: {
      height: 4.75,            // 뒤쪽·좌우 벽의 높이(칸). 캐릭터 키(약 1.9칸)의 2.5배
      thickness: 0.5,          // 벽의 두께(칸). 뒤쪽·좌우 벽과 앞쪽 턱이 같이 씁니다. 위에서 볼 때 윗면이 이 폭의 가는 띠로 보입니다
                               // (처음에는 1.2였고, 너무 두꺼워 보여서 줄였습니다)
      sideLean: 1.0,           // 좌우 벽의 안쪽 면이 위로 갈수록 바깥으로 기우는 길이(칸). 화면에서 좌우 벽면이 이 폭의 띠로 보입니다.
                               // 직교 카메라는 똑바로 선 좌우 벽면을 옆에서 보게 되어 화면에 안 나오므로 넣은 눈속임입니다. 0이면 수직
      frontHeight: 0.5,        // 앞쪽 벽(턱)의 높이. 캐릭터의 무릎 높이
      topShade: 1.35,          // 윗면의 밝기 = wall 색 × 이 값
      sideShade: 1.0,          // 옆면의 밝기 = wall 색 × 이 값 (윗면보다 한 단계 어둡게)
      baseShade: 0.75,         // 벽 밑 바닥(문 밑으로 조금 보이는 곳)의 색 = 바닥 색 × 이 값
      shadowWidth: 0.5,        // 접지 그림자(벽과 바닥이 만나는 선의 어두운 띠)의 폭(칸). 벽을 따라 끊기지 않는 가는 띠 하나입니다
      shadowStrength: 0.65,    // 접지 그림자의 진하기(0 끔 ~ 1 검정). 벽 바로 앞이 가장 어둡고 안쪽으로 갈수록 사라집니다
    },

    // 문: 뒤쪽 벽에 뚫린 자리에 섭니다. 문틀은 벽보다 높습니다(아트 방향: 문은 캐릭터의 3배 이상 높이)
    door: {
      width: 2.6,              // 문짝의 너비(칸)
      frameWidth: 0.55,        // 문틀(양쪽 기둥과 윗틀)의 굵기
      frameHeight: 5.9,        // 바닥에서 문틀 꼭대기까지의 높이. 벽(4.75)보다 높고 캐릭터 키의 약 3.1배
      // 닫힌 문: 빛나지 않는 어두운 문짝 두 장
      closedShade: 0.62,       // 문짝의 색 = wall 색 × 이 값
      // 열린 문: 문짝이 사라지고 어두운 통로가 보입니다. 열렸다는 것은 밝기가 아니라 색으로 알립니다
      insideTopShade: 0.2,     // 통로 안쪽 위쪽의 색 = 바닥 색 × 이 값 (거의 검정)
      insideBottomShade: 0.85, // 통로 안쪽 아래쪽의 색 = 바닥 색 × 이 값. 아래로 갈수록 조금 밝아져 안쪽으로 깊어 보입니다
      glow: 0.75,              // 문틀 안쪽 가장자리의 발광 테두리의 밝기 = 방 종류 색 × 이 값. 강조색(보상, 공격 예고)보다 낮게 둡니다
      glowWidth: 0.13,         // 발광 테두리의 굵기(칸)
      floorGlow: 0.3,          // 문 앞 바닥에 번지는 빛의 세기(0 끔). 문 바로 앞이 가장 밝고 멀어질수록 사라집니다
      floorGlowTiles: 1,       // 바닥의 빛이 번지는 거리(타일 칸 수)
    },

    // 가운데 문양(엠블럼): 방 중앙 바닥에 붙이는 그림. 방 종류마다 그림이 다르고 색은 바이옴의 trim으로 입힙니다
    // (아트 방향의 "바닥 가운데는 비운다"는 소품과 디테일을 두지 않는다는 뜻이고, 이 문양은 그대로 둡니다: 디렉터, 2026-11-18)
    //   textures  방 종류별 그림 파일(public/textures/ 안의 이름). null이면 코드로 그린 임시 문양이 나옵니다
    //             그림은 "투명 배경 + 흰색 문양" PNG로 만듭니다(흰 부분이 trim 색이 됩니다)
    emblem: {
      size: 9,                 // 문양의 한 변(칸)
      bossSize: 13,            // 보스 방의 문양 크기
      opacity: 0.38,           // 진하기. 적의 공격 예고(바닥의 부채꼴·띠)보다 눈에 띄지 않게 낮게 둡니다
      textures: { normal: null, elite: null, gold: null, timeshop: null, boss: null },
    },

    // 방 안의 기둥(몸으로 막히는 장애물): 바이옴의 wall 색 툰 재질 + 밑동에 trim 색 고리(장애물 위치를 알리는 표시)
    pillar: {
      brightness: 1.4,         // 기둥 색 = wall 색 × 이 값. 기둥은 조명을 받는 재질이라 그대로 넣으면 화면에서 더 어둡게 나오고
                               // 바닥과 구분이 안 됩니다. 밝은 면이 wall 색보다 조금 밝게 보이도록 올려 둔 값입니다. 임시값
      height: 2.4,
      ringWidth: 0.1,          // 밑동 고리의 너비(기둥 반지름에 대한 비율)
      ringGlow: 0.7,           // 밑동 고리가 빛나는 세기. 1이면 colors.decorGlow(바이옴의 조명색) 그대로
    },

    // 외곽 타일의 빛(외곽 장식 띠): 방 가장자리의 타일 줄을 따라 도는 굵은 장식 띠. 유지하는 요소입니다(docs/ART_DIRECTION.md).
    //   띠의 구성: 안쪽과 바깥쪽에 가는 선 두 줄, 그 사이에 되풀이되는 무늬(바이옴의 edgePattern. 지금은 뇌문). 네 귀퉁이에는 사각 장식.
    //   무늬와 두 줄의 선만 colors.decorGlow(지금 바이옴의 조명색)로 빛나고, 띠의 바탕은 바닥보다 조금 어두운 단색입니다.
    //   강조색보다 어둡게, 벽 아랫부분에 빛이 살짝 번지는 정도로 둡니다. 문 앞에서도 끊기지 않고 이어집니다
    //   (2026-11-18: 오전에는 방 바깥의 테두리 타일 → 벽을 세우며 빠짐 → 가는 선으로 되살림 → 굵은 장식 띠로 바꿈)
    edgeGlow: {
      width: 1.0,              // 띠의 폭(칸). 타일 반 칸
      offset: 0.45,            // 벽에서 띠의 바깥 가장자리까지의 거리(칸). 그 사이로 벽 밑의 접지 그림자가 보입니다
      period: 1.0,             // 무늬 한 마디의 기준 길이(칸). 무늬마다 정해진 배수가 곱해집니다(뇌문은 1.5배 = 1.5칸).
                               // 변의 길이에 맞춰 조금 늘거나 줄어 무늬가 잘리지 않습니다
      baseShade: 0.8,          // 띠의 바탕색 = 바닥 색 × 이 값 (바닥보다 조금 어둡게)
      glow: 0.7,               // 무늬와 선의 밝기 = decorGlow 색 × 이 값. 0이면 외곽 타일의 빛을 전부 끕니다(띠도 그리지 않습니다)
      spill: 0.14,             // 띠 둘레 바닥에 번지는 빛의 세기(0 끔)
      spillReach: 0.9,         // 바닥의 빛이 띠의 가운데에서 방 안쪽으로 번지는 거리(칸). 벽 쪽으로는 벽까지 번집니다
      wallGlow: 0.2,           // 벽 아랫부분에 번지는 빛의 세기(0 끔). 바닥과 만나는 곳이 가장 밝고 위로 갈수록 사라집니다
      wallGlowHeight: 0.9,     // 벽에서 빛이 번지는 높이(칸)
    },

    shadowOpacity: 0.4,        // 바닥에 지는 그림자의 진하기 (바닥이 조명을 받지 않는 재질이라 그림자만 따로 그립니다)

    // 블룸: 빛나는 물체 둘레에 번지는 빛. "빛나는 물체"로 지정된 것에만 걸립니다.
    // 지금은 외곽 타일의 빛나는 선, 열린 문의 테두리, 방 안 기둥의 고리, 화로의 불꽃입니다
    bloom: {
      strength: 0.3,           // 세기. 0이면 끔. 장식이 보상보다 눈에 띄지 않게 0.55에서 낮췄습니다
      radius: 0.45,            // 번지는 넓이(0 ~ 1)
    },

    // 비네트: 화면 가장자리를 어둡게 눌러 시선을 가운데로 모으는 효과
    vignette: {
      strength: 0.5,           // 가장 어두운 곳(화면 구석)이 어두워지는 정도(0 끔 ~ 1 완전히 검정)
      start: 0.45,             // 어두워지기 시작하는 지점(0 화면 중앙 ~ 1 화면 구석)
      end: 1.0,                // 가장 어두워지는 지점
    },
  },
};
