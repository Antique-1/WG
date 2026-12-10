import { CONFIG } from "./config.js";

// ─────────────────────────────────────────────
// 게임 상태: 여러 파일이 함께 읽고 쓰는 데이터
// 데이터만 두고 동작(함수)은 각 기능 파일에 둡니다(예외: 처음 상태를 만들고 되돌리는 함수들).
// 이렇게 하면 "지금 게임이 어떤 상태인지"를 이 파일 하나에서 볼 수 있습니다
// ─────────────────────────────────────────────

// 퍼크의 조건 상태(perk.js가 읽고 씁니다). 판을 시작할 때와 보스전을 시작할 때 이 처음 상태로 되돌립니다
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
    // 지금 어느 단계인지(run.js가 바꿉니다. 디렉터, 2026-11-24의 구조):
    //   "lobby"(시작 로비) → "farming"(탑 1 ~ 20층) → "lobby"(정비소) → "boss"(보스전) → "result"(결과)
    //   "ending"은 시계가 0이 되어 판이 실패했을 때의 짧은 연출(느려짐 → 어두워짐)입니다. 탑에서든 보스 방에서든 거칩니다
    //   (단계의 이름 "farming"은 그전 구조의 "파밍"에서 온 것입니다. 지금은 "탑을 오르는 중"을 뜻합니다)
    phase: "lobby",
    lobbyStage: "start", // 로비 맵이 판의 어느 쪽인지: "start"(시작 로비. 캐릭터 교체, 대문 → 탑 1층) / "after"(정비소. 탑 20층 뒤. 상인, 허수아비, 대문 → 보스)
    gateUnsealed: false, // 정비소의 대문의 봉인이 풀렸는지(lobby.js. 정비소에 막 들어섰을 때는 봉인된 모습이고 조금 뒤에 깜빡이며 열립니다)
    settling: false,    // 방의 할 일은 끝났고 떨어진 경험치 구슬이 다 들어오기를 기다리는 중인지(floor.js). 그동안 시계가 멈춥니다(메인 루프). 조작은 됩니다
    picking: false,     // 탑에서 방을 끝내고 퍼크 3택 창(엘리트 보상, 레벨업)이 떠 있는 동안 true(floor.js가 적습니다). 그동안 game.paused라 시계와 조작이 멈춥니다
    failedIn: null,     // 판이 실패했을 때 시계가 0이 된 곳: "tower" / "boss". 아직 실패하지 않았으면 null(run.js)
    timeScale: 1,       // "ending" 동안의 게임 속도(1 → 0). 다른 단계에서는 쓰지 않습니다
    inTransition: false, // 장소를 옮기는 연출(어두워짐 → 밝아짐)이 도는 중인지. run.js가 적고, 정비소의 대문(lobby.js)이 화면이 다 밝아지기를 기다릴 때 읽습니다
    character: "sword", // 이번 판의 캐릭터 (CONFIG.characters의 이름). 판을 시작할 때 run.js가 고른 것으로 바꿉니다
    floor: 1,
    seed: Math.floor(Math.random() * 4294967296),   // 이번 판의 시드(정수). 층 번호와 섞어 방마다의 시드를 만듭니다(room.js)
    dodges: 0,         // 이번 판에 무적 구르기로 공격을 피한 횟수 (캐릭터 해금 조건에 씀)

    // 침식 타이머
    // 시계는 판에 하나입니다: 탑의 방과 보스 방에서 흐르고, 로비·정비소·퍼크를 고르는 동안·장소를 옮기는 연출 동안에는 멈춥니다
    time: CONFIG.run.totalTime,     // 남은 시간(초). 탑에서든 보스 방에서든 0이 되면 판 실패("침식됨")
    freeze: 0,          // 퍼크 "시간 동결"로 시계가 멈춰 있을 남은 시간(초. perk.js의 onKill이 더하고 timer.js의 updateTimer가 씁니다. 2026-11-28)
    frozenTime: 0,      // 이번 판에 시계가 멈춰 있던 시간의 합(초. 결과 화면)
    burnSpent: 0,       // 퍼크 "시간 연소"로 쓴 시간의 합(초. timer.js의 burnTime이 더함. 결과 화면)
    burnSwings: 0,      // 시간 연소가 타는 동안 휘두른 횟수(쌍검은 2번에 한 번 시간을 씁니다. combat.js)
    // 그림자 펫(2026-11-28. D-2단계. pet.js가 맞춥니다)
    petsActive: 0,      // 지금 나와 있는 펫의 수("대신 맞기"로 빠져 있는 펫은 빼고)
    petBlockSeq: 0,     // 펫이 대신 맞을 때마다 오르는 번호(player.js의 hitPlayer가 올리고, pet.js가 보고 그 펫을 치웁니다)
    petBlocks: 0,       // 이번 판에 펫이 대신 맞은 횟수의 합(결과 화면)
    timeMax: CONFIG.run.totalTime,  // 시계의 고리가 가득 찬 때의 시간(판 내내 같습니다)

    // 현재 방
    paused: false,      // 창이 열려 있는 동안 true(탑의 퍼크 3택 창과 침식 제단 창, 로비의 상인·캐릭터 교체·안내판 창). 게임과 타이머, 캐릭터가 멈춥니다
    cleared: false,     // 현재 방의 할 일을 끝냈는지(전투 방 = 몹 전부, 상자 방 = 상자를 엶, 제단 방 = 창을 닫음). 문은 구슬을 다 받고 3택까지 끝난 뒤에 열립니다
    roomKind: "normal", // 현재 방의 종류: "normal", "elite", "altar", "gold"
    zone: 0,            // 현재 방의 구간 번호(0부터. 바이옴 번호 = 층 ÷ env.floorsPerBiome). 몹의 구성표(enemy.mix)와 엘리트의 특성 수가 이 번호를 봅니다(2026-12-04)
    dangerTier: 0,      // 현재 방의 위험도 단계: 그 구간의 단계(enemy.danger.zoneTiers. 2026-12-04부터 구간 번호와 다릅니다: 1 ~ 10층 0, 11 ~ 20층 2). 방에 들어갈 때 정해집니다(floor.js)
    eliteDown: false,   // 현재 방의 엘리트를 잡았는지(알림을 한 번만 띄우려고. 층 건너뛰기는 2026-11-27에 없앴습니다)
    toasts: [],         // 지금 떠 있는 알림 글들(오래된 것이 앞. 2026-12-04: 두 줄까지 쌓입니다). { id, text, time 남은 시간 }. toast.js가 넣고 hud.js가 시간을 줄이며 그립니다
    toast: "",          // 가장 최근에 띄운 알림 글(도구가 읽습니다. 화면은 toasts를 그립니다)

    // 경험치와 레벨(디렉터, 2026-11-27. 계산은 xp.js, 더하는 것은 progress.js의 addXp). 판 안에서만 갑니다. 레벨은 능력치를 올리지 않습니다
    level: 1,           // 지금 레벨(1부터)
    xp: 0,              // 지금 레벨에서 쌓인 경험치(다음 레벨까지는 xp.js의 xpToNext(level))
    xpTotal: 0,         // 이번 판에 얻은 경험치의 합
    levelPaid: 1,       // 퍼크 3택을 이미 준 레벨. level - levelPaid = 아직 3택을 받지 않은 레벨업 수(HUD의 "+N". 방을 끝낼 때 그만큼 3택이 뜹니다. floor.js)
    xpPickups: [],      // 방금 주운 구슬들의 알림 { kind 구슬 id, value, x, y, z }. progress.js의 addXp가 적고, xpbar.js가 읽어서 날아가는 연출을 만든 뒤 비웁니다
    bossErosionLoss: 0, // 보스전에서 침식된 바닥 칸 위에 있어서 잃은 시간(초. erosion.js가 더함. 결과 화면과 기록. 2026-11-27. C-2단계)
    bossPhase: 0,       // 보스전에서 도달한 페이즈(0 = 보스 방에 못 감, 1, 2. boss.js가 적음)
    onErosion: false,   // 플레이어가 지금 침식된 바닥 칸 위에 있는지(erosion.js가 매 프레임 적음). 시계(clock.js)가 그동안 고리를 보라로 맥동시킵니다
    hitLossSeq: 0,      // 맞아서 시간을 잃은 횟수. 값이 바뀌면 시계(clock.js)가 피격 연출을 냅니다(player.js의 hitPlayer가 올림)
    hitLossAmount: 0,   // 그때 잃은 시간(초)
    combatRoomsSinceChest: 0,   // 마지막 상자 방 뒤로 클리어한 일반 전투 방 수(상자 방 출현 확률표에 씀. reward.js)
    chestRoll: null,    // 지금 방(일반 전투)의 문을 만들 때 굴린 상자 방 굴림 { since, chance, roll, success }. 클리어할 때 콘솔에 찍습니다
    towerClear: null,   // 탑을 끝냈을 때의 기록 { floor 그때의 층, timeLeft 그때 남은 시간(초) = 보스전을 시작하는 시간 }. 아직 탑 안이면 null(run.js)

    // 캐릭터의 강함은 퍼크 하나로만 정해집니다(레벨, 무기 단계, 무기 강화석은 2026-11-24에 없앴습니다). 계산은 progress.js가 아래 perks에서 합니다

    // (재화, 돈, 리롤권은 2026-11-27에 없앴습니다. 화폐는 시계에 남은 시간 하나입니다)
    perks: {},          // 가진 퍼크(레벨업 3택, 엘리트 3택, 정비소의 상인에게서 얻은 것). 예: { sharpen: { rarity: 1, total: 21, picks: 2, each: [0, 1] } }
                        //   rarity 가장 높은 등급 / total 수치의 합 / picks 고른 횟수 / each 고른 것마다의 등급(정비소에서 하나씩 올리고 버립니다. perk.js)
    perkPicks: 0,       // 이번 판에 퍼크를 고른 횟수 전체(레벨업 + 엘리트 + 상인. 결과 화면과 기록)
    levelPicks: 0,      // 그 가운데 레벨업 3택으로 고른 횟수
    elitePicks: 0,      // 그 가운데 엘리트 3택으로 고른 횟수
    shopPicks: 0,       // 그 가운데 정비소의 상인에게서 시간으로 산 횟수
    perkState: initialPerkState(),

    // 보스전
    bossHpRatio: 1,     // 보스의 남은 체력 비율 (1 = 가득)
    bossStartTime: null, // 보스전을 시작했을 때 시계에 남아 있던 시간(초). 정비소에서 쓰고 남은 시간입니다. 아직 보스 방에 가지 않았으면 null(run.js)

    // 유물(디렉터, 2026-11-27. B-2단계. 계산은 perk.js): 패시브 장비. 칸 제한이 없고 같은 유물은 하나만 가집니다. 판 안에서만 갑니다
    relics: {},         // 가진 유물 { 유물 id: true }. 얻은 차례대로 들어 있습니다
    relicPickups: [],   // 방금 얻은 유물들의 알림 { id, from 얻은 자리 }. perk.js의 takeRelic이 적고, relicbar.js가 읽어서 날아오는 연출을 만든 뒤 비웁니다
    shopRelics: null,   // 정비소의 상점에 진열된 유물 [id, id, null(산 칸), …]. 상점을 처음 열 때 정합니다(shop.js). 아직 열지 않았으면 null
    shopShelf: null,    // 진열을 정했을 때의 유물 [id, id, …]. 산 칸도 지우지 않습니다: 산 박스가 "샀습니다"와 함께 그 유물의 그림으로 남습니다(2026-12-10. shop.js)
    // 유물의 규칙(디렉터, 2026-11-29. D-3단계)
    startRelic: null,   // 시작 로비에서 고른 시작 유물의 id(고르지 않았으면 null. perk.js의 setStartRelic)
    relicFrom: {},      // 유물마다 얻은 곳 { 유물 id: "start" / "elite" / "altar" / "shop" / "dev" }(결과 화면과 기록)
    freeRerollsUsed: 0, // 정비소에서 쓴 무료 리롤의 수(유물 "무료 재추첨")
    scaleUsed: 0,       // 용의 비늘 조각이 막은 횟수
    xpCarry: 0,         // 경험치 배수(갈증, 굶주린 탑)를 곱하고 남은 소수(다음 구슬에 얹습니다. 경험치는 언제나 정수입니다)
    clockRate: 1,       // 지금 시계가 흐르는 빠르기(1 = 보통. 금고 열쇠: 황금 상자가 서 있는 동안 0.5). 메인 루프가 매 프레임 적고 timer.js와 clock.js가 읽습니다

    // 정비소에서 쓴 시간(초. shop.js가 적습니다. 결과 화면과 기록): 뽑기 / 등급 올리기 / 교체 / 리롤 / 유물
    spent: { draw: 0, upgrade: 0, swap: 0, reroll: 0, relic: 0 },

    // 침식 제단에서 받은 버프의 남은 시간(초). 탑 안에서만 갑니다(run.js가 탑을 나갈 때 지웁니다)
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
//   doors  문 목록 [{ x, z, kind, look, label }]. kind는 문 뒤의 방 종류이고, 탑의 마지막 층의 문 하나는 "exit"(정비소로)입니다
export const room = { halfW: 10, halfH: 7, pillars: [], doors: [], seed: 0 };

// 현재 방에 살아 있는 적 목록 (enemy.js가 넣고 뺍니다)
export const enemies = [];
