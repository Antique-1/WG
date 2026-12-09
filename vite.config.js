import { defineConfig } from "vite";

// ─────────────────────────────────────────────
// Vite 설정(2026-12-10. 첫 배포)
// base: 게임이 올라가는 주소의 앞부분. GitHub Pages의 주소가 https://antique-1.github.io/WG/ 라서 배포용 빌드는 "/WG/"입니다.
//   npm run build     "/WG/"로 빌드합니다(dist/ 안의 모든 경로가 /WG/로 시작)
//   npm run preview   빌드한 dist/를 http://localhost:4173/WG/ 에서 띄웁니다(배포한 것과 같은 주소 모양으로 확인)
//   npm run dev       그전처럼 "/"(http://localhost:5173/). tools/의 캡처 도구들도 이쪽입니다
// 코드에서 public/의 파일을 가리킬 때는 "/textures/…"처럼 쓰지 않고 import.meta.env.BASE_URL을 앞에 붙입니다(models.js, envlook.js, roomart.js).
// CSS의 url("/ui/…")과 index.html의 경로는 Vite가 빌드할 때 base를 붙여 줍니다.
// 저장소의 이름이 바뀌면 아래의 "/WG/"만 고칩니다(환경 변수 DEPLOY_BASE로도 바꿀 수 있습니다)
// ─────────────────────────────────────────────
const DEPLOY_BASE = process.env.DEPLOY_BASE || "/WG/";

export default defineConfig(function ({ command, isPreview }) {
  return {
    base: command === "build" || isPreview ? DEPLOY_BASE : "/",
  };
});
