import * as THREE from "three";
import { followTarget, cycleCamera, changeViewTiles } from "./scene.js";
import { renderFrame } from "./postfx.js";
import { cycleTileStep } from "./roomart.js";
import { cycleBiome, repaintRoom, updateEnvLook } from "./room.js";
import { showToast } from "./toast.js";
import { toggleReadability, updateDebugView } from "./debugview.js";
import { refreshHudLayout } from "./hudlayout.js";
import { updateClock } from "./clock.js";
import { updateXpBar } from "./xpbar.js";
import { updateRelicBar } from "./relicbar.js";
import { preloadRelicImages } from "./ui/icons.js";
import { updateEdgeArrows } from "./edgearrows.js";
import { updatePlayerGlow } from "./playerglow.js";
import { tickRunLog } from "./runlog.js";
import { updateDamageText } from "./damagetext.js";
import { mouse } from "./input.js";
import { updatePerkList } from "./perklist.js";
import { updateLights } from "./lighting.js";
import { game } from "./state.js";
import { CONFIG } from "./config.js";
import { applyFonts, loadFonts } from "./ui/fonts.js";
import { applyUiStyle } from "./ui/uistyle.js";
import { updateHud } from "./hud.js";
import { updateTimer } from "./timer.js";
import { updatePerks } from "./perk.js";
import { player, tryRoll, updatePlayer, wantsAttack, updateSwingEffect } from "./player.js";
import { updateEnemies, cycleDangerTier, getDangerTier } from "./enemy.js";
import { updateDrops } from "./drop.js";
import { updateErosion } from "./erosion.js";
import { updateBoss } from "./boss.js";
import { updateChest, chestClockRate } from "./chest.js";
import { attack, resolveDodgeAreas, updateAreaFx } from "./combat.js";
import { updateMagic } from "./magic.js";
import { updatePets } from "./pet.js";
import { updateAllyFx } from "./allyfx.js";
import { updateFloor } from "./floor.js";
import { updateLobby, interactLobby, repaintLobby } from "./lobby.js";
import { newRun, updateRun, updateTransition } from "./run.js";
import { initDevMode } from "./devmode.js";
import { updateGuide, toggleGuide } from "./guide.js";
import { updateHitView } from "./hitview.js";
import { updateNeon } from "./neon.js";
import { updateStatues } from "./statues.js";
import { updateRim } from "./rim.js";
import { updateInk } from "./ink.js";
import { perfFrameStart, perfFrameEnd } from "./perf.js";
import { updateIgnite } from "./ui/ignite.js";
import { initSound, updateSound } from "./sound.js";
import { initSoundUi } from "./soundui.js";
import { updateVfx } from "./vfx.js";

// ─────────────────────────────────────────────
// 시작점: 각 기능 파일을 불러와서 매 프레임 순서대로 실행합니다.
// 게임의 실행 흐름을 보려면 이 파일의 frame()부터 읽으면 됩니다
//
// 파일 구성 (아래로 갈수록 위 파일들을 가져다 씁니다)
//   config.js   밸런스 숫자
//   utils.js    작은 도구 함수
//   scene.js    렌더러·카메라·조명
//   postfx.js   후처리 (블룸, 비네트). 한 프레임을 화면에 그리는 renderFrame
//   models.js   3D 모델(.glb) 불러오기 (뼈대, 여러 동작, 공용 팔레트 그림, 예산 세기)
//   rim.js      림 라이트 (모델의 가장자리에 바이옴 조명색의 빛)
//   actor.js    뼈대 있는 모델의 동작을 게임 상태에 잇는 틀 (동작 이름 규칙, 섞기, 외곽선과 림 라이트 붙이기)
//   envlook.js  환경 재질 (바닥·벽 텍스처와 기둥 모델을 쓸지, 그 그림과 부품. roomart.js와 lighting.js가 같이 씁니다)
//   lighting.js 바이옴 광원 (화로, 빛 번짐, 포인트 라이트, 환경광 색조, 기둥의 불꽃)
//   state.js    게임 상태 데이터 (game, room, enemies)
//   toast.js    알림 문구 띄우기
//   timer.js    침식 타이머 (시간 감소, 0이 되면 알림)
//   xp.js       경험치와 레벨의 계산 (구슬 굴리기, 총량을 구슬로 바꾸기, 레벨 곡선)
//   runlog.js   확인용 판 기록 (방마다의 시간, 얻은 경험치, 고른 퍼크)
//   perk.js     퍼크 (조건 × 효과 계산, 뽑기)
//   progress.js 캐릭터의 지금 수치(공격력, 공격 간격 등), 경험치 얻기
//   reward.js   방 종류 뽑기
//   hud.js      화면 글자 표시, 결과 화면
//   hudlayout.js HUD 요소의 자리와 크기, 영역(시계 자리 = 화살표 금지 구역, 경험치 막대 자리), 디버그 선
//   clock.js    위쪽 가운데의 원형 시계(침식 타이머, 층수, 맞았을 때의 연출)
//   xpbar.js    오른쪽 아래의 경험치 막대(레벨 숫자, 주운 구슬이 막대로 날아가는 연출, 레벨업 점등, 가림 페이드)
//   relicbar.js 오른쪽 아래의 유물 줄(가진 유물의 아이콘, 설명, 얻었을 때 날아와 점등)
//   perklist.js 왼쪽 아래의 퍼크 목록(계열별 세트 진행도, 아이콘 설명). 로비, 탑, 보스전 어디서나 보입니다
//   tempart.js  임시 그림 (타일 무늬, 가운데 문양. 모델·그림 파일이 없을 때 대신 씀)
//   patterns.js 코드로 그리는 무늬 (방 가장자리 장식 띠의 마름모·점 무늬와 귀퉁이 사각 장식)
//   roomart.js  방 환경 아트 (바닥 타일, 테두리, 번지는 빛, 문양, 기둥)
//   stairs.js   내려가는 계단의 겉모습(로비 아래쪽의 닫힌 계단)
//   room.js     방 생성, 문, 벽·기둥 충돌
//   input.js    키보드·마우스 상태
//   player.js   플레이어 이동·조준·구르기·피격
//   enemy.js    적 생성과 행동
//   drop.js     경험치 구슬 (몹이 죽으면 튀어나와 플레이어에게 빨려 옴)
//   chest.js    방 가운데의 황금 상자(공격해서 엶)·침식 상점 물체
//   allyfx.js   플레이어 편 마법의 겉모습 (마법 칼날, 번개의 줄, 균열, 질주 베기의 궤적. 색은 colors.ally)
//   combat.js   플레이어 공격 판정 (적, 황금 상자), 퍼크 효과의 피해 계산, 처형
//   magic.js    눈에 보이는 퍼크의 전투 (마법 칼날, 연쇄 번개, 균열, 질주 베기)
//   pet.js      그림자 펫 (소환 계열. 따라다니고, 가까운 적을 때리고, 대신 맞음)
//   altar.js    침식 제단 창 (침식 시간을 한 번 바치고 무작위 보상)
//   perkpick.js 퍼크 3택 창 (카드 3장 가운데 하나. 탑의 레벨업·엘리트 3택과 정비소의 상인이 같이 씁니다)
//   floor.js    층 시작·방의 할 일·구슬 받기·퍼크 3택·다음 층
//   shop.js     정비소의 상점 창 (시간으로 삽니다: 퍼크 뽑기, 가진 퍼크의 등급 올리기·교체·버리기, 유물)
//   record.js   기록과 캐릭터 해금 저장 (localStorage)
//   character.js 캐릭터 교체 창
//   lobby.js    로비 맵 (걸어 다니는 공간. 시작 로비: 캐릭터 교체, 안내판 / 정비소: 상인, 허수아비. 위쪽의 대문으로 드나듭니다)
//   run.js      한 판의 흐름 (시작 로비 → 탑 1 ~ 20층 → 정비소 → 보스 → 결과)
//   neon.js     환경 네온(기본으로 켜짐. 탑의 방의 벽 윗선)과 보스 방의 여러 색 조합(개발자 모드에서만)
//   enemylook.js 적의 몸빛 (어두운 몸, 예고할 때 켜지는 침식 균열과 보라 림 라이트. enemy.js와 boss.js가 씁니다)
//   rim.js      림 라이트 (캐릭터와 적의 몸 가장자리의 빛)
//   perf.js     성능 표시 (fps, 그리기 호출 수, 삼각형 수. 개발자 모드)
// ─────────────────────────────────────────────

// 게임이 흘러가는 중인지(싸우는 동안). 로비·정비소·결과 화면, 그리고 창(퍼크 3택, 침식 제단)이 열려 있는 동안에는 멈춰 있습니다.
// 시계도 이 동안에만 흐릅니다(아래 frame의 updateTimer). 그래서 퍼크를 고르는 동안에는 시계가 멈춥니다.
// 방의 할 일을 끝내고 구슬이 들어오기를 기다리는 동안(game.settling)에도 시계는 멈춥니다(게임은 흘러갑니다. floor.js)
function isPlaying() {
  return (game.phase === "farming" || game.phase === "boss") && !game.paused;
}

// 한 번 누를 때 한 번만 실행되는 동작 (누르고 있는 동안 계속되는 이동은 input.js가 처리)
window.addEventListener("keydown", function (e) {
  if (e.code === "KeyR" && game.phase === "result") newRun();
  // 조작 안내 끄고 켜기(시작 로비에서만. guide.js). F1은 브라우저의 도움말 키라서 기본 동작을 언제나 막습니다(게임 도중에 도움말 탭이 뜨지 않게)
  if (e.code === CONFIG.hud.guide.key) {
    e.preventDefault();
    if (!e.repeat) toggleGuide();
  }
  // 로비: E 키로 가까이 있는 시설을 엽니다(창이 열려 있는 동안에는 받지 않습니다)
  if (e.code === "KeyE" && !e.repeat && game.phase === "lobby" && !game.paused) interactLobby();
  // ── 아래의 디버그 키(T, B, C, P, F, [ ], H, G)는 개발 스위치(CONFIG.dev)가 켜져 있을 때만 듣습니다(디렉터, 2026-12-10. 첫 배포):
  //    배포판에서는 주소에 ?dev를 붙였을 때만. 꺼져 있으면 눌러도 아무 일이 없습니다. 개발자 모드의 ` 키는 devmode.js가 같은 스위치로 막습니다
  const debugKeys = CONFIG.dev === true;
  // 디버그: T 키로 타일별 조명의 "타일 단위로 끊어지는 정도"(tileStep)를 차례로 바꿔 봅니다
  if (debugKeys && e.code === "KeyT" && !e.repeat && isPlaying()) showToast("타일 끊어짐(tileStep): " + cycleTileStep());
  // 디버그: B 키로 바이옴(구간의 색 묶음)을 차례로 바꿔 지금 방을 그 색으로 다시 그립니다
  if (debugKeys && e.code === "KeyB" && !e.repeat && isPlaying()) showToast("바이옴: " + cycleBiome());
  // 디버그: 카메라를 바꿔 봅니다. C 눕힌 각도, P 투영 방식(직교/원근), F 화면에 담는 방식(캐릭터를 따라감/방에 맞춤).
  // 빛무리와 팻말처럼 카메라에 맞춰 놓는 것들이 있어서 방의 겉모습을 다시 그립니다
  const cameraKeys = { KeyC: "angle", KeyP: "projection", KeyF: "framing" };
  if (debugKeys && cameraKeys[e.code] && !e.repeat && isPlaying()) {
    const label = cycleCamera(cameraKeys[e.code]);
    repaintRoom();
    showToast("카메라: " + label);
  }
  // 디버그: [ 키와 ] 키로 확대(화면의 가로에 보이는 타일의 수)를 1칸씩 줄이고 늘립니다. 누르고 있으면 계속 바뀝니다.
  // 지금 값은 화면 오른쪽 위에 나옵니다(debugview.js)
  const zoomKeys = { BracketLeft: -1, BracketRight: 1 };
  if (debugKeys && zoomKeys[e.code] && isPlaying()) {
    changeViewTiles(zoomKeys[e.code]);
    repaintRoom();
  }
  // 디버그: H 키로 몹의 위험도 단계를 자동(층에 따라) → 0 → 1 → 2 → 자동 차례로 바꿉니다. 방에 있는 몹에게도 바로 적용됩니다
  if (debugKeys && e.code === "KeyH" && !e.repeat && isPlaying()) {
    const fixed = cycleDangerTier();
    showToast("위험도 단계: " + (fixed === null ? "자동(지금 " + getDangerTier() + "단계)" : fixed + "단계로 고정"));
  }
  // 디버그: G 키로 가독성 확인용 물체(몹 종류별 하나씩, 경험치 구슬, 황금 상자, 공격 범위 표시)를 가장 밝은 타일에 놓거나 치웁니다
  if (debugKeys && e.code === "KeyG" && !e.repeat && isPlaying()) {
    showToast(toggleReadability() ? "가독성 확인용 물체를 놓았습니다 (G: 치우기)" : "가독성 확인용 물체를 치웠습니다");
  }
  if (e.code === "Space") {
    e.preventDefault();          // 스페이스로 페이지가 스크롤되는 것을 막음
    // 누르고 있어도 한 번만 구르도록, 자동 반복 입력은 무시. 로비에서도 구를 수 있습니다(창이 열려 있을 때는 빼고)
    if (!e.repeat && (isPlaying() || (game.phase === "lobby" && !game.paused))) tryRoll();
  }
});

const clock = new THREE.Clock();

function frame() {
  requestAnimationFrame(frame);
  const rawDt = Math.min(clock.getDelta(), 0.05);

  // 히트 스톱: 타격 순간 게임 시간만 잠깐 멈춤 (침식 타이머도 같이 멈춥니다)
  let dt = rawDt;
  if (game.hitStop > 0) {
    game.hitStop -= rawDt;
    dt = 0;
  }

  if (isPlaying() && dt > 0) {
    updatePerks(dt);
    updatePlayer(dt);
    if (wantsAttack()) attack();
    updateEnemies(dt);
    updateBoss(dt);        // 보스전의 용: 패턴(할퀴기, 브레스, 돌진), 2페이즈와 바닥 칸 침식(boss.js)
    updateErosion(dt);     // 바닥 칸 침식: 칸의 예고 → 침식 → 사라짐, 침식된 칸 위에 있으면 초당 시간을 잃음(erosion.js)
    updateMagic(dt);       // 눈에 보이는 퍼크: 마법 칼날이 날아가 맞고, 균열이 터지고, 구르기 경로의 적을 벱니다(magic.js)
    updatePets(dt);        // 그림자 펫: 따라다니고, 가까운 적을 때리고, 대신 맞아 사라집니다(pet.js)
    resolveDodgeAreas();   // 이번 프레임에 무적으로 피한 자리가 있으면 그 자리의 범위 피해(잔영)
    updateDrops(dt);
    // 아래 세 줄은 도중에 단계가 바뀔 수 있습니다(예: 맞아서 시계가 0이 되면 판 실패, 마지막 층의 문에 닿으면 정비소로).
    // 각 함수가 자기 단계가 아니면 아무것도 하지 않으므로 순서대로 불러도 안전합니다
    if (game.phase === "farming") updateFloor(dt);
    updateRun();
    // 방의 할 일을 끝내고 구슬이 들어오기를 기다리는 동안(game.settling)에는 시계를 멈춥니다: 구슬이 들어오는 연출 때문에 시간을 잃지 않게(floor.js)
    if (!game.settling) {
      game.clockRate = chestClockRate();   // 금고 열쇠: 황금 상자가 서 있는 동안 절반 속도(보통은 1)
      updateTimer(dt);
      tickRunLog(dt);   // 확인용 판 기록의 시간
    }
  } else if (game.phase === "ending") {
    // 판 실패(시계 0)의 연출: 세계가 점점 느려지다 멈춥니다(게임 속도 = game.timeScale. run.js의 updateTransition이 줄입니다).
    // 탑에서든 보스 방에서든 같습니다. 시계는 이 단계에서 흐르지 않고(timer.js), 공격과 층 진행은 하지 않습니다
    const slow = dt * game.timeScale;
    if (slow > 0) {
      updatePlayer(slow);
      updateEnemies(slow);
      updateBoss(slow);
      updateErosion(slow);   // 칸의 연출만 이어집니다(이 단계에서는 시계가 줄지 않습니다)
      updateMagic(slow);     // 날아가던 칼날과 균열도 같이 느려지며 끝납니다
      updatePets(slow);
      updateDrops(slow);
    }
  } else if (game.phase === "lobby") {
    // 로비 맵(시작 로비, 정비소): 타이머, 몹, 피격은 없고 걷기·공격·구르기는 탑과 같습니다(정비소에서는 허수아비를 때려 볼 수 있습니다).
    // 창이 열려 있거나 장소를 옮기는 중(game.paused)에는 캐릭터가 멈춥니다
    if (!game.paused && dt > 0) {
      updatePerks(dt);
      updatePlayer(dt);
      if (wantsAttack()) attack();
      updateMagic(dt);   // 정비소의 허수아비에게도 마법 칼날과 균열이 듣습니다
      updatePets(dt);    // 펫은 로비 맵에서 따라다니기만 합니다(허수아비를 때리지 않습니다)
    }
    updateLobby(game.paused ? 0 : dt);
  } else if (game.phase === "result") {
    // 결과 화면: 용을 잡은 순간 바로 이 단계가 되므로, 용의 침식 칸이 깜빡이며 꺼지는 연출(erosion.js의 releaseOwner)을 여기서 끝까지 흘립니다.
    // 이것이 없으면 칸이 켜진 채 결과 화면 뒤에 남았습니다(2026-11-28의 전체 점검에서 찾음). 이 단계에서는 시간이 줄지 않습니다(timer.js의 loseTime)
    updateErosion(dt);
  }
  updateTransition(rawDt);   // 장소를 옮길 때의 연출(어두워짐 → 장소 바꿈 → 밝아짐. 판 실패는 그 앞에 느려짐)

  // 연출은 히트 스톱 중에도 계속 흘러가야 하므로 실제 시간(rawDt)으로 갱신
  updateIgnite(rawDt);   // 점등의 시계(문, 화로, 황금 상자가 이 시계로 깜빡입니다. 그것들을 갱신하기 전에 올립니다)
  updateSwingEffect(rawDt);
  updateChest(rawDt);
  updateAreaFx(rawDt);
  updateVfx(rawDt, player.position);   // VFX: 베기 궤적, 타격 섬광, 잔상, 파편, 빛 기둥(히트 스톱 중에도 흐르게 실제 시간으로)
  updateAllyFx(rawDt);   // 플레이어 편 마법의 사라지는 빛(번개의 줄, 터진 균열, 궤적)
  updateDebugView();   // 디버그용 물체는 방이 바뀌면 치웁니다
  updateHitView(rawDt);   // 개발자 모드의 "판정 보기": 몸 반지름과 공격 범위를 선으로(꺼져 있으면 아무것도 하지 않습니다)
  updateEnvLook();        // 환경 재질: 개발자 모드가 값을 바꿨거나 기둥 모델이 막 불러졌으면 방의 겉모습을 다시 그립니다(달라졌을 때만)
  updateNeon();           // 환경 네온(탑의 방)과 개발자 모드의 보스 방 후보: 방이나 설정이 바뀌었을 때만
  updateStatues();        // 방 바깥의 배경 석상(탑의 방, 보스 방): 방이나 설정이 바뀌었을 때만. 모델은 처음 필요할 때 받습니다 다시 놓습니다
  updateRim();            // 림 라이트의 색을 지금 바이옴의 조명색으로(캐릭터의 몸과 모델. 적의 몸은 enemylook.js가 제 색을 정합니다)
  updateInk();            // 먹 그림자의 색과 진하기를 지금 설정과 바이옴에 맞춥니다(조명을 받는 재질. 환경의 옆면은 방을 그릴 때 정해집니다)
  updatePlayerGlow();   // 캐릭터 둘레의 은은한 빛을 캐릭터 자리로 옮깁니다
  updateLights(rawDt, player.position);   // 화로의 불빛 흔들림. 진짜 광원 2개는 플레이어와 가까운 화로에 붙입니다
  game.shake = Math.max(0, game.shake - rawDt * 2.5);
  // 카메라: 캐릭터를 부드럽게 따라가고, 마우스가 가리키는 쪽으로 화면을 조금 밀어 줍니다
  followTarget(player.position, game.shake, rawDt, mouse.ndc);
  refreshHudLayout();        // HUD의 영역을 다시 잽니다(시계 자리 = 화살표 금지 구역, 경험치 막대 자리). 아래 줄들이 그 값을 씁니다
  updateEdgeArrows();        // 화면 밖의 몹과 열린 문의 방향 화살표(카메라가 자리를 잡은 뒤에 계산합니다)
  updateDamageText(rawDt);   // 데미지 숫자(히트 스톱 중에도 떠오르게 실제 시간으로)

  updateHud(rawDt);
  updateClock(rawDt);        // 위쪽 가운데의 원형 시계(침식 타이머)
  updateXpBar(rawDt, player.position);     // 오른쪽 아래의 경험치 막대: 주운 구슬이 날아가는 연출, 레벨업 점등, 캐릭터나 몹이 뒤에 오면 흐리게
  updateRelicBar(rawDt);                   // 오른쪽 아래의 유물 줄: 가진 유물의 아이콘, 얻었을 때 날아와 점등
  updatePerkList(rawDt, player.position);  // 왼쪽 아래: 퍼크 목록(로비, 탑, 보스전 어디서나)
  updateSound(rawDt);                      // 소리: 배경음을 지금 장소의 곡으로(크로스페이드), 시간 경고
  updateGuide(rawDt, player.position);     // 시작 로비의 조작 안내(시작 자리 옆에 떠 있는 판. 캐릭터가 뒤에 오면 흐려짐)
  perfFrameStart();   // 이 프레임의 그리기 호출 수와 삼각형 수를 0부터 셉니다(perf.js)
  renderFrame();   // 장면을 그리고 블룸·비네트를 입혀 화면에 내보냅니다(postfx.js)
  perfFrameEnd();
}

// 글꼴(2026-12-10): 변수에 글꼴의 차례를 넣고, 본문 글꼴이 올 때까지 잠깐(CONFIG.ui.fonts.waitMs까지) 기다렸다가 시작합니다.
//   기다리는 이유는 캔버스에 그리는 꼬리표입니다(그린 뒤에는 글꼴이 바뀌지 않습니다). 그 시간 안에 못 받으면 그대로 시작하고,
//   나중에 글꼴이 왔을 때 아직 로비 맵이면 로비의 겉모습을 한 번 다시 그립니다(꼬리표가 새 글꼴로)
applyFonts();
applyUiStyle();   // UI 스타일(시스템 / 석판): body의 클래스, 시계 모양, 창 재질을 한꺼번에(ui/uistyle.js)
loadFonts(function () {
  if (game.phase === "lobby" && !game.paused) repaintLobby();
}).then(function () {
  newRun();   // 시작 로비에서 시작합니다. 위쪽의 대문으로 나가면 탑 1층입니다
  initDevMode();   // 개발자 모드(CONFIG.devMode가 켜져 있을 때만 버튼과 패널이 생깁니다)
  initSound();     // 소리: 첫 키 입력이나 클릭을 기다렸다가 켭니다(그때 효과음을 받습니다. 처음 불러오기에는 받지 않습니다)
  initSoundUi();   // 오른쪽 위의 스피커 버튼과 음량 판, 음소거 키 M
  preloadRelicImages();   // 유물 그림 15장(약 0.16MB)을 뒤에서 받아 둡니다(게임의 시작을 기다리게 하지 않습니다. ui/icons.js)
  frame();
});
