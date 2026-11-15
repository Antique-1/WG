# 탑 등반 로그라이크 (tower-test)

Three.js로 만드는 브라우저 3D 액션 로그라이크. 대학 "바이브 코딩" 과제(제작 기간 4주)이며,
결과물뿐 아니라 **만드는 과정도 제출**해야 한다. 개발자는 1인이고 Three.js와 게임 개발은 처음이다.

## 게임 한 줄 요약

캐릭터를 고른다 → 무한 탑을 침식 타이머가 끝날 때까지 올라가며 파밍(환금 아이템만 모은다) → 타이머가 끝나면 환금 아이템을 돈으로 바꿔 기지에서 뽑기(선택지, 무기 강화, 레벨 업) → 보스에 1회 도전 → 기록을 남긴다.
체력은 없고 남은 시간이 목숨이다(맞으면 시간이 깎인다). 돈은 탑 안에서는 쓰지 않고 쇼핑 단계에서만 쓴다.
2026-11-16에 방향을 바꿨다: 핵심은 **탑에서 번 돈으로 기지(쇼핑 단계)에서 캐릭터를 키우는 것**이고, 탑은 돈을 버는 구간으로 단순하게 둔다(탑에는 돈에 관련된 요소만 두고, 장비와 레벨은 기지에서만 올린다). 설계 원칙은 단순명료함이다. 바뀐 내용은 `docs/ROADMAP.md`의 "기획 변경 반영" 1~6단계로 전부 구현했고, 수치는 임시다.
여러 번 도전해서 **운 좋은 한 판으로 보스를 깨는 성취감**이 목표다.

## 문서

작업 전에 관련 문서를 먼저 읽을 것.

- `docs/GAME_DESIGN.md`: 게임 기획. "확정"과 "미정"이 나뉘어 있다
- `docs/ROADMAP.md`: 단계별 작업 목록과 현재 진행 상태
- `docs/DEVLOG.md`: 작업 기록 (과제 제출용 과정 자료)
- `docs/SHOP_DATA.md`: 상점 데이터 시트. 기지 뽑기(선택지, 등급, 계열 보너스, 무기·레벨)와 침식 상점의 숫자를 표로 모은 것. **`npm run sheet`로 `src/config.js`에서 자동으로 만든다.** 표를 직접 고치지 말고 `config.js`를 고친 뒤 다시 만든다(맨 아래 메모 칸은 지워지지 않는다)
- `docs/DEV_NOTE.md`: 특정 시점의 구현 상태를 한 문서로 정리한 노트(기획 수정안을 만들 때 참고용). 맨 위에 기준 날짜와 커밋이 적혀 있다

## 실행

```
npm run dev      # 개발 서버 (저장하면 자동 새로고침)
npm run build    # 배포용 빌드, 오류 확인용으로도 사용
npm run sheet    # docs/SHOP_DATA.md(상점 데이터 시트)를 config.js에서 다시 만든다
npm run sim      # 밸런스 시뮬레이터. 지금 config.js 숫자로 수천 판을 어림 계산해 번 돈, 고른 횟수, 보스 처치율을 보여 준다
```

## 기술 구성

- Vite + Three.js(npm 패키지), 순수 JavaScript(ES 모듈). 프레임워크와 TypeScript는 쓰지 않는다
- 물리 엔진 없음. 충돌은 원(캐릭터·기둥)과 사각형(방 벽)으로 직접 계산한다
- UI는 `index.html`의 HTML/CSS를 3D 화면 위에 겹쳐서 표시한다
- 서버 없음. 기록 저장은 브라우저 localStorage를 쓸 예정

## 코드 구조 (현재)

- `index.html`: HUD(층, 침식 타이머, 성장 정보, 안내 문구, 보스 체력), 쇼핑·결과 화면의 마크업과 스타일
- `src/` 아래에 용도별 모듈로 나뉘어 있다. 아래 순서대로 뒤 파일이 앞 파일을 가져다 쓴다(서로 물고 물리는 import는 만들지 않는다)
  - `config.js`: 밸런스 숫자(`CONFIG`). 적 종류별 값은 `CONFIG.enemy.types`, 캐릭터별 값은 `CONFIG.characters`에 종류마다 한 항목씩 둔다
  - `utils.js`: 난수, 가중치 뽑기(`pickWeighted`), 메모리 해제 같은 작은 도구 함수
  - `scene.js`: 렌더러, 카메라, 조명, 카메라 따라가기(`followTarget`)
  - `state.js`: 여러 파일이 같이 쓰는 데이터(`game`, `room`, `enemies`). 함수는 두지 않는다(처음 상태로 되돌리는 `resetGame`만 예외). 지금 단계는 `game.phase`(select/farming/shop/boss/result), 이번 판의 캐릭터는 `game.character`. 기지에서 뽑아 가진 선택지는 `game.perks`
  - `toast.js`: 알림 문구를 상태에 적는다(그리는 것은 `hud.js`)
  - `timer.js`: 침식 타이머. 시간을 줄이는 길은 `loseTime` 하나이고, 0이 되면 `onTimeUp`으로 등록된 함수를 부른다
  - `perk.js`: 기지 선택지. "조건 × 효과"를 계산한다. 다른 파일은 `getStat("haste")`처럼 수치를 묻고, 일어난 일(`onRoll`, `onHurt` 등)을 알리기만 한다. 선택지 목록은 `CONFIG.base.perks`에 한 줄씩
  - `progress.js`: 캐릭터의 지금 수치(`getWeaponStage`, `getLevel`, `getDamage`, `getAttackInterval`, `getAttackRange`, `getMoveSpeed`, `getRollCooldown` 등)와 환금 아이템(`addLoot`, `lootValueAt`). 기본값에 선택지 효과를 곱해 그때그때 계산한다
  - `reward.js`: 문에 걸 방 종류 뽑기(`rollDoorKind`)
  - `hud.js`: HTML 요소의 글자와 표시 여부 변경, 결과 화면. `updateHud`는 메인 루프가 매 프레임 호출한다
  - `room.js`: 방 생성, 문과 방 종류 팻말, 벽·기둥 충돌(`collide`)
  - `input.js`: 키보드·마우스의 현재 상태
  - `player.js`: 플레이어 겉모습, 이동, 조준, 구르기, 맞았을 때의 처리(`hitPlayer`)
  - `enemy.js`: 적 생성·제거, 상태에 따른 행동. 공격 방식은 휘두르기(melee)와 돌진(lunge)
  - `drop.js`: 환금 조각. 몹이 죽으면 튀어나와 흩어졌다가 플레이어에게 빨려 들어온다(`spawnDrops`, `updateDrops`)
  - `chest.js`: 방 가운데에 놓이는 물체. 황금 상자(공격해서 연다: `hitChest`)와 침식 상점(닿으면 열린다)
  - `combat.js`: 플레이어 공격 판정(`attack`)과 범위 피해. 적과 황금 상자가 맞는다. 적이 죽으면 조각을 떨어뜨린다
  - `timeshop.js`: 침식 상점 창. 침식 시간으로 산다. 열려 있는 동안 `game.paused`로 게임이 멈춘다
  - `floor.js`: 층 시작, 방 종류별 흐름(클리어 → 문 이동)
  - `shop.js`: 판이 끝난 뒤의 기지(쇼핑) 화면. 들어가면 선택지 3개가 바로 나오고, 하나를 고르면 돈을 쓰고 다음 3개가 이어서 나온다(뽑기 규칙은 `perk.js`)
  - `record.js`: 캐릭터별 기록과 캐릭터 해금 저장(localStorage). 해금 조건 확인도 여기서 한다(`saveRun`)
  - `character.js`: 캐릭터 선택 화면
  - `run.js`: 한 판의 흐름. 단계 전환(캐릭터 선택 → 파밍 → 기지 → 보스 → 결과)은 전부 여기서 한다
  - `main.js`: 시작점. 한 번 누르는 키 동작과 메인 루프(`frame`)
- `tools/make-sheet.mjs`: 상점 데이터 시트를 만드는 스크립트(게임 코드가 아니다)
- `tools/simulate.mjs`: 밸런스 시뮬레이터(게임 코드가 아니다). 뽑기 규칙은 `perk.js`를 그대로 쓰고, 전투는 `combat.js`의 계산식을 평균값으로 옮긴 것이다. **`combat.js`나 `progress.js`의 피해 계산을 바꾸면 이 파일의 `expectedFight`도 같이 고친다.** 플레이어 실력은 `SKILLS`의 가정값이다

새 기능은 맞는 파일에 넣고, 맞는 파일이 없으면 새 모듈을 먼저 제안할 것.

## 작업 규칙

- **밸런스 숫자는 전부 `CONFIG`에 둔다.** 코드 중간에 숫자를 직접 쓰지 않는다
- 상점에 관한 숫자(`CONFIG.base`, `weapon`, `level`, `timeShop` 등)를 바꾸면 `npm run sheet`로 `docs/SHOP_DATA.md`를 다시 만든다
- 밸런스 숫자를 바꿀 때는 `npm run sim`으로 바꾸기 전과 후를 견줘 본다
- 주석과 화면 문구는 한국어로 쓴다. 초보자가 읽고 이해할 수 있게 "왜 이렇게 하는지"를 주석으로 남긴다
- 키 입력은 `e.code`(예: `KeyW`)를 쓴다. 한글 입력 상태에서도 동작해야 한다
- 한 번에 한 단계만 구현한다. `docs/ROADMAP.md`의 순서를 따르고, 요청받지 않은 단계는 미리 만들지 않는다
- 기획 문서에 "미정"으로 적힌 항목은 임의로 정하지 말고 먼저 물어볼 것
- 그래픽은 아직 캡슐·상자 같은 임시 도형이다. 모델·이미지 에셋은 로드맵 뒤쪽 단계에서 넣는다
- 작업을 마치면 `npm run build`로 오류가 없는지 확인한다

## 과정 기록 (과제 요구사항)

- 의미 있는 작업 단위마다 Git 커밋을 남긴다. 메시지는 한국어로, 무엇을 왜 했는지 적는다
- 커밋한 뒤에는 바로 `git push`로 GitHub(`origin`, https://github.com/Antique-1/WG)에 올린다. 백업을 겸한다
- 단계가 끝나거나 방향이 바뀌면 `docs/DEVLOG.md`에 항목을 추가한다(한 일, 막힌 점과 해결 방법, 다음 할 일)
- 단계가 끝나면 `docs/ROADMAP.md`의 체크 표시를 갱신한다
- 기획이 바뀌면 `docs/GAME_DESIGN.md`를 같이 고친다. 문서와 코드가 어긋나지 않게 한다
