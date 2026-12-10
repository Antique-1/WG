// ─────────────────────────────────────────────
// UI 스타일 "먹과 붓"의 그림을 굽습니다(게임 코드가 아닙니다. 2026-12-10)
//
//   node tools/bake-ink.mjs   → public/ui/ink/*.webp
//
// 시안(docs/style/ui_mock/ink_mock.html)은 번진 가장자리를 SVG 필터(#rough, #rough2)로 냈습니다. 게임에서는 실시간 필터를 쓰지 않으므로
// 같은 필터를 여기서 한 번만 돌려 그림으로 굽습니다(석판을 굽던 tools/bake-stone.mjs와 같은 방식: 크롬으로 그려서 투명 배경으로 찍습니다).
//   · 붓 자국·붓 선·고리·도장·카드의 테두리 = **흰색 알파 마스크**: 색은 CSS가 입힙니다(mask-image + background). 위험·보상·등급의 색도 같은 그림으로
//   · 먹 판 둘(큰 판, 작은 조각) = 9-슬라이스(border-image)라 색을 구워 넣습니다: CONFIG.ui.ink.panel의 색(임시값)을 바꾸면 다시 굽습니다
// 치수는 시안의 픽셀 그대로이고 2배로 굽습니다(1080p에서 시안(717p)의 1.5배로 커져도 흐려지지 않게)
// ─────────────────────────────────────────────
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { CONFIG } from "../src/config.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "public", "ui", "ink");
mkdirSync(OUT, { recursive: true });
const ink = CONFIG.ui.ink;

// 그림 하나 = { 이름, 가로, 세로, 안의 HTML }. 흰색(#fff)으로 그린 것이 마스크입니다
const W = "#fff";
const SHAPES = [
  // 큰 판(창): 번진 먹 바탕 + 바깥의 옅은 번짐 한 겹. 9-슬라이스의 한 변 80(판의 가장자리는 그 한가운데 40)
  { name: "panel", w: 360, h: 300, html:
    '<i style="position:absolute;inset:24px;background:' + ink.halo + ';filter:url(#rough)"></i>' +
    '<i style="position:absolute;inset:40px;background:' + ink.panel + ';filter:url(#rough)"></i>' },
  // 작은 조각(알림, 퍼크 목록의 줄, 설명 풍선, 장소 문구): 번짐 없이 먹 조각만. 9-슬라이스의 한 변 24(가장자리는 12)
  { name: "chip", w: 240, h: 96, html:
    '<i style="position:absolute;inset:12px 14px;background:' + ink.chip + ';filter:url(#rough3)"></i>' },
  // 붓 선(제목 아래, 알림의 밑줄, 경험치 막대): 양 끝이 가늘어지는 한 획
  { name: "stroke", w: 520, h: 28, html:
    '<i style="position:absolute;left:10px;right:10px;top:9px;height:10px;border-radius:50%;background:' + W + ';filter:url(#rough2)"></i>' },
  // 굵은 막대(보스 체력 막대): 끝이 뭉툭한 붓 선
  { name: "bar", w: 520, h: 40, html:
    '<i style="position:absolute;left:8px;right:8px;top:8px;height:24px;background:' + W + ';filter:url(#rough2)"></i>' },
  // 붓 자국(고른 항목의 뒤): 살짝 기울인 넓은 한 획
  { name: "swash", w: 860, h: 96, html:
    '<i style="position:absolute;left:22px;right:22px;top:16px;bottom:16px;background:' + W + ';filter:url(#rough);transform:rotate(-.7deg)"></i>' },
  // 마른 붓 선(항목 사이의 구분)
  { name: "dry", w: 800, h: 14, html:
    '<i style="position:absolute;left:4px;right:4px;top:6px;height:2px;background:' + W + ';filter:url(#rough2)"></i>' },
  // 번진 원(시계의 고리를 이 모양으로 자릅니다: 바깥 가장자리가 번집니다)
  { name: "disc", w: 200, h: 200, html:
    '<i style="position:absolute;inset:8px;border-radius:50%;background:' + W + ';filter:url(#rough2)"></i>' },
  // 도장(창의 오른쪽 아래. 글자 없음)
  { name: "seal", w: 64, h: 64, html:
    '<i style="position:absolute;inset:12px;border:2.5px solid ' + W + ';transform:rotate(-7deg);filter:url(#rough2)">' +
    '<i style="position:absolute;inset:9px;background:' + W + ';transform:rotate(45deg)"></i></i>' },
  // 퍼크 카드 "먹": 번진 먹 바탕(마스크)과 붓으로 그은 테두리(마스크. 등급색을 입힙니다). 카드 260 × 372 + 둘레 20
  { name: "card", w: 300, h: 412, html:
    '<i style="position:absolute;inset:14px;background:' + W + ';filter:url(#rough)"></i>' },
  { name: "cardedge", w: 300, h: 412, html:
    '<i style="position:absolute;inset:22px;border:6px solid ' + W + ';filter:url(#rough)"></i>' +
    '<i style="position:absolute;left:30px;right:120px;top:20px;height:5px;background:' + W + ';filter:url(#rough2);transform:rotate(-.5deg)"></i>' +
    '<i style="position:absolute;left:110px;right:26px;bottom:19px;height:5px;background:' + W + ';filter:url(#rough2);transform:rotate(-.4deg)"></i>' },
];

const FILTERS =
  '<svg width="0" height="0" style="position:absolute"><defs>' +
  '<filter id="rough" x="-10%" y="-30%" width="120%" height="160%"><feTurbulence type="fractalNoise" baseFrequency="0.03 0.09" numOctaves="3" seed="7"/><feDisplacementMap in="SourceGraphic" scale="16"/></filter>' +
  '<filter id="rough2" x="-10%" y="-60%" width="120%" height="220%"><feTurbulence type="fractalNoise" baseFrequency="0.06 0.3" numOctaves="2" seed="3"/><feDisplacementMap in="SourceGraphic" scale="6"/></filter>' +
  '<filter id="rough3" x="-10%" y="-30%" width="120%" height="160%"><feTurbulence type="fractalNoise" baseFrequency="0.05 0.16" numOctaves="3" seed="11"/><feDisplacementMap in="SourceGraphic" scale="9"/></filter>' +
  "</defs></svg>";

const browser = await chromium.launch({ channel: "chrome", headless: true });
let total = 0;
try {
  const context = await browser.newContext({ viewport: { width: 1000, height: 600 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  for (const shape of SHAPES) {
    await page.setContent('<body style="margin:0;background:transparent">' + FILTERS +
      '<div id="shape" style="position:relative;width:' + shape.w + "px;height:" + shape.h + 'px;overflow:hidden">' + shape.html + "</div></body>");
    await page.waitForTimeout(120);
    const png = await page.locator("#shape").screenshot({ omitBackground: true, type: "png" });
    // WebP로(투명도 유지). 크롬의 캔버스에 맡깁니다
    const webp = await page.evaluate(async function (b64) {
      const image = new Image();
      await new Promise(function (r) { image.onload = r; image.src = "data:image/png;base64," + b64; });
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      canvas.getContext("2d").drawImage(image, 0, 0);
      return canvas.toDataURL("image/webp", 0.9).split(",")[1];
    }, png.toString("base64"));
    const file = path.join(OUT, "ink_" + shape.name + ".webp");
    writeFileSync(file, Buffer.from(webp, "base64"));
    const size = statSync(file).size;
    total += size;
    console.log("  ink_" + shape.name + ".webp  " + (shape.w * 2) + " × " + (shape.h * 2) + "  " + (size / 1024).toFixed(1) + "KB");
  }
} finally {
  await browser.close();
}
console.log("구운 그림 " + SHAPES.length + "장, 합계 " + (total / 1024).toFixed(1) + "KB → " + OUT);
