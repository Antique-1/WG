# 탑 등반 로그라이크 (tower-test)

Three.js로 만든 브라우저 3D 액션 로그라이크. 대학 "바이브 코딩" 과제(제작 기간 4주)입니다.
남은 시간이 목숨입니다: 탑 20층을 오르며 퍼크를 모으고, 정비소에서 시간을 써서 빌드를 다듬고, 남은 시간으로 용과 싸웁니다.

## 플레이

**https://antique-1.github.io/WG/**

- 이동 `W A S D` · 조준 마우스 · 공격 마우스 왼쪽 · 구르기 `Space` · 시설과 문 `E` · 결과 화면에서 다시 시작 `R`
- 주소 끝에 `?dev`를 붙이면(https://antique-1.github.io/WG/?dev) 개발자 모드(오른쪽 위의 버튼, `` ` `` 키), 디버그 키(`B T C P F H G [ ]`), 디버그 표시가 켜지고 모델이 아직 없는 캐릭터 3종(창병, 쌍검, 대검)도 고를 수 있습니다

## 개발

```
npm install
npm run dev        # 개발 서버 http://localhost:5173/ (개발 기능이 켜진 채. 배포판의 모습은 주소 끝에 ?dev=0)
npm run build      # 배포용 빌드 → dist/ (주소의 앞부분 /WG/)
npm run preview    # 빌드한 것을 http://localhost:4173/WG/ 에서 확인
node tools/check-deploy.mjs [주소]   # 배포판을 실제로 플레이해 보는 확인(주소를 주지 않으면 로컬 빌드)
```

`master`에 push하면 GitHub Actions(`.github/workflows/deploy.yml`)가 빌드해서 GitHub Pages에 올립니다.

## 글꼴

본문은 Pretendard, 제목은 명조(Hahmlet / Song Myung / 나눔명조 ExtraBold 가운데 비교 중)이고 넷 모두 SIL Open Font License 1.1입니다.
게임이 쓰는 글자만 추린 서브셋을 `public/fonts/`에 두었고(`npm run fonts`로 다시 만듭니다) 라이선스 파일(`OFL-*.txt`)과 출처(`README.txt`)가 같이 있습니다. 원본은 `art/fonts/`입니다.

## 문서

- `docs/GAME_DESIGN.md` 게임 기획 · `docs/ART_DIRECTION.md` 아트 방향 · `docs/ROADMAP.md` 진행 상태
- `docs/DEVLOG.md` 작업 기록(만드는 과정) · `CLAUDE.md` 코드 구조와 작업 규칙
