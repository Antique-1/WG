import { CONFIG } from "./config.js";

// ─────────────────────────────────────────────
// 게임 상태: 여러 파일이 함께 읽고 쓰는 데이터
// 데이터만 두고 동작(함수)은 각 기능 파일에 둡니다(예외: 처음 상태를 만들고 되돌리는 함수들).
// 이렇게 하면 "지금 게임이 어떤 상태인지"를 이 파일 하나에서 볼 수 있습니다
// ─────────────────────────────────────────────

// 기지 선택지의 조건 상태(perk.js가 읽고 씁니다). 보스전을 시작할 때 이 처음 상태로 되돌립니다
export function initialPerkState() {
  return {
    attackCount: 0,     // 지금까지 공격한 횟수 ("세 번째 공격마다"를 세는 데 씀)
    third: false,       // 지금 판정 중인 공격이 세 번째 공격인지
    rollReady: false,   // 구르기 직후이고 아직 공격하지 않았는지 ("구르기 직후 첫 공격")
    stacks: 0,          // 연속으로 적중한 횟수 (누적 효과)
    stackTimer: 0,      // 이 시간이 0이 되도록 못 때리면 누적이 초기화됨
    buffs: {},          // 시간제 효과의 남은 시간. 예: { rage: 3.2 }
    dodgeSpots: [],     // 무적으로 피한 자리들. 그 자리의 범위 피해(잔영)를 combat.js가 처리하고 비움
    freeHitsUsed: 0,    // 집념 계열 보너스: 시간을 잃지 않고 넘긴 피격 횟수
  };
}

// 한 판을 시작할 때의 상태. 함수로 만들어 두면 다시 시작할 때 같은 값을 새로 얻을 수 있습니다
function initialGame() {
  return {
    // 지금 어느 단계인지(run.js가 바꿉니다):
    //   "lobby"(로비) → "farming"(탑 파밍) → "ending"(파밍이 끝나 로비로 넘어가는 짧은 연출) → "lobby" → "boss"(보스전) → "result"(결과)
    phase: "lobby",
    lobbyStage: "start", // 로비가 판의 어느 쪽인지: "start"(판 시작 전. 캐릭터 교체 가능) / "after"(파밍 후. 상인을 쓰고 보스 문으로 나감)
    exchanged: false,   // 이번 판의 재화를 돈으로 바꿨는지. 파밍 후 로비에 들어설 때 자동으로 바뀝니다(lobby.js). 그 뒤로는 가방이 보이지 않습니다
    timeScale: 1,       // "ending" 동안의 게임 속도(1 → 0). 다른 단계에서는 쓰지 않습니다
    inTransition: false, // 장소를 옮기는 연출(어두워짐 → 밝아짐)이 도는 중인지. run.js가 적고, 결산 연출(tally.js)이 화면이 다 밝아지기를 기다릴 때 읽습니다
    character: "sword", // 이번 판의 캐릭터 (CONFIG.characters의 이름). 판을 시작할 때 run.js가 고른 것으로 바꿉니다
    floor: 1,
    seed: Math.floor(Math.random() * 4294967296),   // 이번 판의 시드(정수). 층 번호와 섞어 방마다의 시드를 만듭니다(room.js)
    dodges: 0,         // 이번 판에 무적 구르기로 공격을 피한 횟수 (캐릭터 해금 조건에 씀)

    // 침식 타이머
    time: CONFIG.timer.start,     // 남은 시간(초). 0이 되면 파밍 또는 보스전이 끝남
    timeMax: CONFIG.timer.start,  // 막대 길이의 기준이 되는 시간

    // 현재 방
    paused: false,      // 창이 열려 있는 동안 true(탑의 침식 제단 창, 로비의 상인·캐릭터 교체·출구 확인 창). 게임과 타이머, 캐릭터가 멈춥니다
    cleared: false,     // 현재 방의 적을 다 잡았는지
    roomKind: "normal", // 현재 방의 종류: "normal", "elite", "altar", "gold"
    dangerTier: 0,      // 현재 방의 위험도 단계(바이옴 번호). 방에 들어갈 때 정해집니다(floor.js)
    eliteDown: false,   // 현재 방의 엘리트를 잡아서 층수 보너스를 받았는지
    toast: "",          // 보상을 받았을 때 잠깐 띄우는 문구
    toastTime: 0,

    // 탑에서 번 것. 탑에서는 돈(환금 아이템)만 법니다
    lootCount: 0,       // 모은 환금 아이템 개수
    lootValue: 0,       // 모은 환금 아이템의 값 합계 (로비에 들어설 때 이만큼의 돈이 됨)
    lootKinds: {},      // 재화별로 모은 개수. 예: { copper: 120, silver: 14, gold: 2 }. 가방(HUD)의 칸에 보여 줍니다(재화는 CONFIG.loot.coins). 돈은 lootValue로 셉니다
    lootPickups: [],    // 방금 주운 것들의 알림 { kind, value, x, y, z }. progress.js의 addLoot가 적고, lootbag.js가 읽어서 날아가는 연출을 만든 뒤 비웁니다
    hitLossSeq: 0,      // 맞아서 시간을 잃은 횟수. 값이 바뀌면 시계(clock.js)가 피격 연출을 냅니다(player.js의 hitPlayer가 올림)
    hitLossAmount: 0,   // 그때 잃은 시간(초)
    combatRoomsSinceChest: 0,   // 마지막 상자 방 뒤로 클리어한 일반 전투 방 수(상자 방 출현 확률표에 씀. reward.js)
    chestRoll: null,    // 지금 방(일반 전투)의 문을 만들 때 굴린 상자 방 굴림 { since, chance, roll, success }. 클리어할 때 콘솔에 찍습니다
    stones: 0,          // 무기 강화석의 수(CONFIG.stone). 파밍에서 줍고 로비의 상인 창에서 쓰거나 팝니다. 자동 환전에서는 팔리지 않고, 새 판에서 0이 됩니다
    stoneStages: 0,     // 강화석을 써서 올린 무기 단계의 합(progress.js의 getWeaponStage가 더합니다)

    // 조기 귀환(2026-11-23. run.js의 endFarming이 파밍을 끝낼 때 적습니다)
    carriedTime: 0,     // 보스전으로 이월되는 시간(초) = 귀환할 때 남은 시간(소수점 버림) × CONFIG.run.carryRatio. 타이머 0으로 끝났으면 0
    farmEnd: null,      // 파밍이 어떻게 끝났는지 { returned 귀환 계단으로 끝냈는지, floor 그때의 층, timeLeft 그때 남은 시간(초. 소수점 버림) }. 아직 안 끝났으면 null
    bossStartTime: 0,   // 보스전이 시작될 때의 제한 시간(초) = 기본 + 여유 퍼크 + 이월. 결과 화면과 기록에 남깁니다
    rerollTickets: 0,   // 리롤권 수. 엘리트를 잡으면 얻고 판이 끝날 때까지 남습니다. 기지에서 선택지 3개를 무료로 다시 뽑는 데 씁니다(shop.js)

    // 캐릭터의 강함(무기 단계, 레벨)은 따로 적어 두지 않습니다.
    // 기지에서 고른 "무기 강화"·"레벨 업" 카드가 아래 perks에 들어 있고, progress.js가 거기서 계산합니다

    // 기지(쇼핑)
    money: 0,
    moneyHidden: 0,     // 결산 연출(tally.js) 동안 화면의 "가진 돈"에 아직 올리지 않은 돈. 화면에는 money - moneyHidden이 보입니다(hud.js). 실제 돈은 money 그대로
    perks: {},          // 기지에서 뽑아 가진 선택지. 예: { sharpen: { rarity: 1, total: 21, picks: 2 } }
                        //   rarity 가장 높은 등급 / total 수치의 합 / picks 고른 횟수
    perkState: initialPerkState(),

    // 보스전
    bossHpRatio: 1,     // 보스의 남은 체력 비율 (1 = 가득)

    // 침식 제단에서 받은 버프의 남은 시간(초). 탑(파밍) 안에서만 갑니다(run.js가 파밍이 끝날 때 지웁니다)
    //   speed 이동 속도 버프의 남은 시간, speedAmount 그 크기(%) / invuln 무적 버프의 남은 시간
    buffs: { speed: 0, speedAmount: 0, invuln: 0 },

    // 전투 연출용 타이머들
    attackCd: 0,
    burstCount: 0,      // 연타(두 대씩 끊어 치기)에서 지금 묶음의 몇 번째 대까지 쳤는지(combat.js)
    sinceAttack: 0,     // 마지막 공격부터 흐른 시간(초). 오래 쉬었으면 다음 공격은 새 묶음의 첫 대부터입니다
    invuln: 0,
    hitStop: 0,         // 타격 순간 잠깐 멈추는 시간
    shake: 0,           // 화면 흔들림 세기
    swing: 0,           // 공격 궤적 표시 시간
    roll: 0,            // 구르기 남은 시간 (0보다 크면 구르는 중)
    rollInvuln: 0,      // 구르기 무적 남은 시간
    rollCharges: 1,     // 지금 쓸 수 있는 구르기 횟수 (보통 최대 1, 회피 계열 보너스가 있으면 2)
    rollCd: 0,          // 구르기 횟수가 하나 다시 찰 때까지 남은 시간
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
//   seed  이 방을 만든 시드. 같은 시드로 다시 만들면 크기, 기둥, 바닥 타일 배치가 같습니다
//   stairs  탑의 방의 귀환 계단(room.js). 없는 방(보스 방, 로비)에서는 null
export const room = { halfW: 10, halfH: 7, pillars: [], doors: [], stairs: null, seed: 0 };

// 현재 방에 살아 있는 적 목록 (enemy.js가 넣고 뺍니다)
export const enemies = [];
