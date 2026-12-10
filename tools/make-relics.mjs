// 유물 그림을 게임용으로 줄입니다(게임 코드가 아닙니다. 디렉터, 2026-12-10)
//
//   npm run relics            → art/relics/<유물 id>.png(1024 × 1024. 디렉터의 손그림 원본)를 줄여 public/ui/relics/<유물 id>.webp(256 × 256)로 씁니다
//   npm run relics -- check   → 쓰지 않고 확인만: 유물마다 원본과 결과가 있는지(없으면 종료 코드 1)
//
// 유물의 목록은 src/config.js의 relics.list에서 읽습니다(유물을 더하면 원본을 art/relics/에 같은 id로 넣고 다시 돌립니다).
// 크기·품질·폴더는 CONFIG.relics.art. 원본은 고치지 않습니다(읽기만). art/relics/ 안의 다른 폴더(realistic 등)는 보지 않습니다.
// 줄이는 것은 크롬의 캔버스에 맡깁니다(tools/bake-stone.mjs와 같은 방법): 절반씩 줄여서(1024 → 512 → 256) 가는 선이 계단지지 않게 합니다.
// 원본이 정사각형이 아니거나 설정의 원본 크기와 다르면 알리고 그대로 줄입니다(긴 변에 맞춰 가운데에).
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { CONFIG } from "../src/config.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const CHECK = process.argv.includes("check");
const art = CONFIG.relics.art;
const srcDir = path.join(ROOT, art.source);
const outDir = path.join(ROOT, "public", art.folder);
const relics = CONFIG.relics.list;

const missing = relics.filter(function (r) { return !existsSync(path.join(srcDir, r.id + ".png")); });
if (missing.length > 0) {
  console.error("원본이 없는 유물: " + missing.map(function (r) { return r.id + "(" + r.name + ")"; }).join(", ") + " → " + art.source + "<id>.png로 넣어 주세요");
  process.exit(1);
}
// 유물의 목록에 없는 원본(이름이 틀렸을 수 있습니다)
const extra = readdirSync(srcDir).filter(function (f) { return f.endsWith(".png") && !relics.some(function (r) { return r.id + ".png" === f; }); });
if (extra.length > 0) console.log("유물의 목록에 없는 원본(쓰지 않습니다): " + extra.join(", "));

if (CHECK) {
  const lost = relics.filter(function (r) { return !existsSync(path.join(outDir, r.id + art.ext)); });
  if (lost.length > 0) {
    console.error("게임용 그림이 없는 유물: " + lost.map(function (r) { return r.id; }).join(", ") + " → npm run relics");
    process.exit(1);
  }
  console.log("유물 그림 " + relics.length + "장: 원본과 게임용 그림이 전부 있습니다");
  process.exit(0);
}

mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
let total = 0, totalSrc = 0;
try {
  const page = await (await browser.newContext()).newPage();
  for (const relic of relics) {
    const src = readFileSync(path.join(srcDir, relic.id + ".png"));
    const result = await page.evaluate(async function (arg) {
      const image = new Image();
      image.src = "data:image/png;base64," + arg.base64;
      await image.decode();
      const w = image.naturalWidth, h = image.naturalHeight;
      // 절반씩 줄입니다(한 번에 4분의 1로 줄이면 가는 선이 거칠어집니다)
      let canvas = document.createElement("canvas");
      let side = Math.max(w, h);
      canvas.width = side; canvas.height = side;
      canvas.getContext("2d").drawImage(image, (side - w) / 2, (side - h) / 2);
      while (side > arg.size) {
        const next = Math.max(arg.size, Math.round(side / 2));
        const smaller = document.createElement("canvas");
        smaller.width = next; smaller.height = next;
        const ctx = smaller.getContext("2d");
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(canvas, 0, 0, side, side, 0, 0, next, next);
        canvas = smaller;
        side = next;
      }
      // 투명한 화소가 있는지(바탕이 투명한 그림인지)
      const data = canvas.getContext("2d").getImageData(0, 0, side, side).data;
      let clear = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] < 250) clear += 1;
      return { base64: canvas.toDataURL("image/webp", arg.quality).split(",")[1], w: w, h: h, clear: clear / (side * side) };
    }, { base64: src.toString("base64"), size: art.size, quality: art.quality });
    const out = Buffer.from(result.base64, "base64");
    writeFileSync(path.join(outDir, relic.id + art.ext), out);
    total += out.length;
    totalSrc += src.length;
    const odd = result.w !== art.sourceSize || result.h !== art.sourceSize ? " · 원본이 " + result.w + " × " + result.h + "입니다(기준 " + art.sourceSize + ")" : "";
    console.log(relic.id.padEnd(12) + " " + relic.name.padEnd(8) + " " + (src.length / 1024).toFixed(0).padStart(5) + "KB → " + (out.length / 1024).toFixed(1).padStart(5) + "KB · 투명한 화소 " +
      Math.round(result.clear * 100) + "%" + odd);
  }
  await page.close();
} finally {
  await browser.close();
}
console.log("유물 그림 " + relics.length + "장을 " + path.relative(ROOT, outDir) + "에 썼습니다(" + art.size + " × " + art.size + " WebP · 품질 " + art.quality + "): 원본 " +
  (totalSrc / 1048576).toFixed(1) + "MB → " + (total / 1024).toFixed(0) + "KB");
