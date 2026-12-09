// ─────────────────────────────────────────────
// 모델 파일(.glb) 안의 그림을 줄입니다(게임 코드가 아닙니다. 2026-12-10. 첫 배포: 황금 상자 모델이 첫 전송의 85%였습니다)
//
//   node tools/slim-glb.mjs <원본.glb> <결과.glb> [한 변의 픽셀 수 = 512] [JPEG 품질 = 88]
//   예: node tools/slim-glb.mjs art/GoldChest_original.glb public/models/GoldChest.glb 512
//
// 하는 일: 파일 안에 든 그림(기본색, 노멀, 거칠기·금속)을 한 변이 그 픽셀 수를 넘지 않게 줄이고 JPEG로 다시 넣습니다.
//   투명한 픽셀이 있는 그림은 PNG로 둡니다(JPEG에는 투명이 없습니다). 이미 그 크기 이하이고 다시 넣은 것이 더 크면 원래 것을 그대로 둡니다.
// 하지 않는 일: **도형(꼭짓점, 삼각형), 재질의 값, 뼈대, 동작은 한 바이트도 바꾸지 않습니다.** 그림을 가리키는 번호도 그대로입니다.
// 그림을 풀고 줄이는 것은 설치돼 있는 크롬의 캔버스에 맡깁니다(playwright-core. 화면 없이). 줄일 때의 보간은 브라우저의 "high"입니다.
// 팔레트 그림을 쓰는 모델(캐릭터)에는 쓰지 않습니다: 팔레트는 "가장 가까운 픽셀"로 읽는 한 칸 한 색의 그림이라 줄이면 색이 섞입니다.
// 원본은 art/에 따로 둡니다(이 도구는 원본을 고치지 않습니다: 원본과 결과가 같은 파일이면 멈춥니다)
// ─────────────────────────────────────────────
import { chromium } from "playwright-core";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const [, , SRC, OUT, SIZE_ARG, QUALITY_ARG] = process.argv;
const SIZE = Number(SIZE_ARG) || 512;
const QUALITY = (Number(QUALITY_ARG) || 88) / 100;
if (!SRC || !OUT) {
  console.log("쓰는 법: node tools/slim-glb.mjs <원본.glb> <결과.glb> [한 변의 픽셀 수 = 512] [JPEG 품질 = 88]");
  process.exit(1);
}
if (path.resolve(SRC) === path.resolve(OUT)) {
  console.log("원본과 결과가 같은 파일입니다. 원본을 art/에 옮겨 두고 결과를 다른 이름으로 주세요.");
  process.exit(1);
}

const kb = function (n) { return (n / 1024).toFixed(0) + "KB"; };
const pad4 = function (n) { return (n + 3) & ~3; };

// GLB: 머리(12바이트) + JSON 덩어리 + BIN 덩어리. 덩어리마다 길이(4) + 종류(4) + 내용
const file = readFileSync(SRC);
if (file.readUInt32LE(0) !== 0x46546c67) throw new Error("GLB 파일이 아닙니다: " + SRC);
const jsonLength = file.readUInt32LE(12);
const json = JSON.parse(file.subarray(20, 20 + jsonLength).toString("utf8"));
const bin = file.subarray(20 + jsonLength + 8, 20 + jsonLength + 8 + file.readUInt32LE(20 + jsonLength));
if (json.buffers.length !== 1) throw new Error("버퍼가 하나인 GLB만 다룹니다(이 파일: " + json.buffers.length + "개)");

// bufferView마다의 내용을 따로 떼어 둡니다(그림의 것만 바꾸고 다시 이어 붙입니다)
const views = json.bufferViews.map(function (view) {
  const start = view.byteOffset || 0;
  return Buffer.from(bin.subarray(start, start + view.byteLength));
});

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage();
  for (const image of json.images || []) {
    if (image.bufferView === undefined) { console.log("  건너뜀(파일 밖의 그림): " + (image.uri || image.name)); continue; }
    const before = views[image.bufferView];
    const result = await page.evaluate(async function (arg) {
      const bytes = Uint8Array.from(atob(arg.base64), function (c) { return c.charCodeAt(0); });
      // 색 공간 변환과 알파 곱하기를 끕니다: 노멀과 거칠기·금속은 색이 아니라 숫자라서 바이트 그대로 다뤄야 합니다
      const bitmap = await createImageBitmap(new Blob([bytes], { type: arg.mime }), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
      const scale = Math.min(1, arg.size / Math.max(bitmap.width, bitmap.height));
      const w = Math.max(1, Math.round(bitmap.width * scale)), h = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      // 크게 줄일 때는 반씩 여러 번 줄입니다(한 번에 줄이면 잔 무늬가 거칠게 남습니다)
      let source = bitmap, sw = bitmap.width, sh = bitmap.height;
      while (sw / 2 > w) {
        const step = document.createElement("canvas");
        step.width = Math.round(sw / 2); step.height = Math.round(sh / 2);
        const sctx = step.getContext("2d");
        sctx.imageSmoothingQuality = "high";
        sctx.drawImage(source, 0, 0, step.width, step.height);
        source = step; sw = step.width; sh = step.height;
      }
      ctx.drawImage(source, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h).data;
      let alpha = false;
      for (let i = 3; i < data.length; i += 4) if (data[i] < 255) { alpha = true; break; }
      const mime = alpha ? "image/png" : "image/jpeg";
      const blob = await new Promise(function (resolve) { canvas.toBlob(resolve, mime, arg.quality); });
      const out = new Uint8Array(await blob.arrayBuffer());
      let text = "";
      for (let i = 0; i < out.length; i += 0x8000) text += String.fromCharCode.apply(null, out.subarray(i, i + 0x8000));
      return { base64: btoa(text), mime: mime, from: bitmap.width + "×" + bitmap.height, to: w + "×" + h, shrunk: scale < 1 };
    }, { base64: before.toString("base64"), mime: image.mimeType, size: SIZE, quality: QUALITY });
    const after = Buffer.from(result.base64, "base64");
    if (!result.shrunk && after.length >= before.length) {
      console.log("  그대로  " + (image.name || "(이름 없음)") + "  " + result.from + " " + kb(before.length));
      continue;
    }
    views[image.bufferView] = after;
    image.mimeType = result.mime;
    console.log("  줄임    " + (image.name || "(이름 없음)") + "  " + result.from + " " + kb(before.length) + " → " + result.to + " " + kb(after.length) + " (" + result.mime + ")");
  }
} finally {
  await browser.close();
}

// 다시 이어 붙입니다: bufferView마다 4바이트 경계에 맞춰 놓고 자리와 길이를 고칩니다
let offset = 0;
const parts = [];
json.bufferViews.forEach(function (view, index) {
  const data = views[index];
  view.byteOffset = offset;
  view.byteLength = data.length;
  parts.push(data);
  const gap = pad4(data.length) - data.length;
  if (gap > 0) parts.push(Buffer.alloc(gap));
  offset += pad4(data.length);
});
const newBin = Buffer.concat(parts);
json.buffers[0].byteLength = newBin.length;

let jsonBytes = Buffer.from(JSON.stringify(json), "utf8");
if (jsonBytes.length % 4 !== 0) jsonBytes = Buffer.concat([jsonBytes, Buffer.alloc(4 - (jsonBytes.length % 4), 0x20)]);   // JSON 덩어리는 빈칸으로 채웁니다
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(12 + 8 + jsonBytes.length + 8 + newBin.length, 8);
const jsonHead = Buffer.alloc(8);
jsonHead.writeUInt32LE(jsonBytes.length, 0);
jsonHead.writeUInt32LE(0x4e4f534a, 4);   // "JSON"
const binHead = Buffer.alloc(8);
binHead.writeUInt32LE(newBin.length, 0);
binHead.writeUInt32LE(0x004e4942, 4);    // "BIN"
const out = Buffer.concat([header, jsonHead, jsonBytes, binHead, newBin]);
writeFileSync(OUT, out);
console.log(SRC + " " + kb(file.length) + " → " + OUT + " " + kb(out.length));
