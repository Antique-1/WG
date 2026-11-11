import * as THREE from "three";
import { renderer, scene, camera, followTarget } from "./scene.js";
import { game } from "./state.js";
import { updateHud } from "./hud.js";
import { updateTimer } from "./timer.js";
import { player, tryRoll, updatePlayer, wantsAttack, updateSwingEffect } from "./player.js";
import { updateEnemies } from "./enemy.js";
import { attack } from "./combat.js";
import { startFloor, restart, updateFloor } from "./floor.js";

// ─────────────────────────────────────────────
// 시작점: 각 기능 파일을 불러와서 매 프레임 순서대로 실행합니다.
// 게임의 실행 흐름을 보려면 이 파일의 frame()부터 읽으면 됩니다
//
// 파일 구성 (아래로 갈수록 위 파일들을 가져다 씁니다)
//   config.js  밸런스 숫자
//   utils.js   작은 도구 함수
//   scene.js   렌더러·카메라·조명
//   state.js   게임 상태 데이터 (game, room, enemies)
//   hud.js     화면 글자 표시
//   timer.js   침식 타이머 (시간 감소, 0이 되면 종료)
//   room.js    방 생성, 문, 벽·기둥 충돌
//   input.js   키보드·마우스 상태
//   player.js  플레이어 이동·조준·구르기·피격
//   enemy.js   적 생성과 행동
//   combat.js  플레이어 공격 판정
//   floor.js   층 시작·클리어·재시작
// ─────────────────────────────────────────────

// 한 번 누를 때 한 번만 실행되는 동작 (누르고 있는 동안 계속되는 이동은 input.js가 처리)
window.addEventListener("keydown", function (e) {
  if (e.code === "KeyR" && game.ended) restart();
  if (e.code === "Space") {
    e.preventDefault();          // 스페이스로 페이지가 스크롤되는 것을 막음
    if (!e.repeat) tryRoll();    // 누르고 있어도 한 번만 구르도록, 자동 반복 입력은 무시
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

  if (!game.ended && dt > 0) {
    updatePlayer(dt);
    if (wantsAttack()) attack();
    updateEnemies(dt);
    updateFloor();
    updateTimer(dt);
  }

  // 연출은 히트 스톱 중에도 계속 흘러가야 하므로 실제 시간(rawDt)으로 갱신
  updateSwingEffect(rawDt);
  game.shake = Math.max(0, game.shake - rawDt * 2.5);
  followTarget(player.position, game.shake);

  updateHud();
  renderer.render(scene, camera);
}

startFloor();
frame();
