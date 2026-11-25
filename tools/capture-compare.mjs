// ─────────────────────────────────────────────
// 전/후 비교 화면 찍기 (게임 코드가 아닙니다)
//
// 맵의 색이나 조명을 고치기 전과 후를 같은 장면으로 찍어 docs/style/compare/에 저장합니다.
// 장면: 탑의 방 하나(시드 고정). 문 둘을 "일반 전투"와 "엘리트 전투"로 정해 놓고 문을 열고,
//       가독성 확인용 모형(몹, 재화, 황금 상자, 보라색 공격 예고. 게임의 G 키)을 놓습니다. 바이옴마다 한 장씩 찍습니다.
//
//   node tools/capture-compare.mjs <이름> <꼬리표>            → <이름>_<바이옴>_<꼬리표>.png (바이옴마다)
//   node tools/capture-compare.mjs <이름> <꼬리표> edge       → 그 뒤에 외곽 띠 무늬의 채도(env.lighting.edgeSaturation)를
//                                                               0.4 / 0.6 / 0.8로 바꿔 가며 초록과 하늘색을 더 찍습니다
//   node tools/capture-compare.mjs <이름> <꼬리표> base       → 그 뒤에 외곽 띠 바탕의 반응(env.edgeGlow.baseResponse)을
//                                                               0 / 0.5 / 0.8 / 1.0으로 바꿔 가며 하늘색을 더 찍습니다
//   node tools/capture-compare.mjs <이름> <꼬리표> sheet      → 그 뒤에 찍은 바이옴들을 한 장에 나란히 모읍니다(<이름>_sheet_<꼬리표>.png)
//   node tools/capture-compare.mjs <이름> <꼬리표> palette=<파일.json>
//                                                             → config.js에 넣지 않은 후보 팔레트도 같이 찍습니다(sheet에도 들어갑니다).
//                                                               파일의 꼴: { "후보 이름": { "base": "lime", "label": "설명", "floor": "#373d25", … } }
//                                                               base의 바이옴을 복사한 뒤 적힌 색만 바꿉니다
//   only=green,lime 처럼 적으면 탑의 바이옴 가운데 그것만 찍습니다(후보 팔레트와 둘만 견줄 때)
//   crop=1000,0,860,700 처럼 적으면(sheet와 같이) 그 영역만 제 크기로 자른 장도 만듭니다(<이름>_sheet_<꼬리표>_crop.png)
//   뒤에 seed=12 x=5 처럼 적으면 장면의 시드와 캐릭터를 세우는 가로 자리를 바꿉니다(적지 않으면 시드 2, 가로 -5)
//   예: node tools/capture-compare.mjs audit before   (고치기 전)  →  고친 뒤  node tools/capture-compare.mjs audit after edge
//
// 방법과 고정하는 조건은 tools/capture-frames.mjs와 같습니다(1920 × 1080, 화면 배율 1, 기본 카메라, 시드 난수, 게임 멈춤, HUD 숨김).
// 전과 후가 같은 방이어야 합니다(방의 크기와 기둥 수를 출력하니 두 번의 출력이 같은지 봅니다).
// 문의 종류를 시드에 맡기지 않고 직접 정하는 이유: 문의 종류는 방을 그린 뒤에 Math.random으로 뽑는데, Three.js가 물체를 만들 때마다
// 고유 번호를 Math.random으로 만들어서, 방에 물체가 하나만 늘어도(예: 화로의 심지) 뽑히는 종류가 달라집니다.
// 방의 크기와 기둥의 자리는 판의 시드(다시 시드를 넣은 직후의 첫 난수)에서 나오므로 물체 수와 관계없이 같습니다
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const NAME = process.argv[2] || "compare";
const TAG = process.argv[3] || "after";
const EXTRA = process.argv.slice(4);
const WITH_EDGE = EXTRA.indexOf("edge") >= 0;
const WITH_BASE = EXTRA.indexOf("base") >= 0;
const WITH_SHEET = EXTRA.indexOf("sheet") >= 0;
// 후보 팔레트 파일("palette=경로"). 없으면 빈 묶음
const PALETTE_ARG = EXTRA.find(function (arg) { return arg.indexOf("palette=") === 0; });
const CANDIDATES = PALETTE_ARG ? JSON.parse(readFileSync(path.resolve(PALETTE_ARG.slice("palette=".length)), "utf8")) : {};
// "only=green,lime": 탑의 바이옴 가운데 적은 것만 찍습니다(없으면 biomeOrder 전부)
const ONLY_ARG = EXTRA.find(function (arg) { return arg.indexOf("only=") === 0; });
const ONLY = ONLY_ARG ? ONLY_ARG.slice("only=".length).split(",") : [];
const BIOME_NAMES = { blue: "하늘색", teal: "청록", green: "초록", lime: "황록(넷째 구간)", boss: "보스 방" };   // 한 장에 모을 때 붙이는 이름
// "crop=x,y,가로,세로": sheet를 만들 때 그 영역만 제 크기로 자른 장도 같이 만듭니다
const CROP_ARG = EXTRA.find(function (arg) { return arg.indexOf("crop=") === 0; });
const CROP = CROP_ARG ? CROP_ARG.slice("crop=".length).split(",").map(Number) : [];
// "seed=12" 같은 꼴의 값을 읽습니다. 없으면 fallback
function option(name, fallback) {
  const found = EXTRA.find(function (arg) { return arg.indexOf(name + "=") === 0; });
  return found ? Number(found.slice(name.length + 1)) : fallback;
}
const PORT = 5196;
const EDGE_VALUES = [0.4, 0.6, 0.8];
const EDGE_BIOMES = ["green", "blue"];
const SEED = option("seed", 2);              // 장면의 시드(2 = 방 34 × 24칸, 기둥 2개 / 12 = 방 32 × 22칸, 기둥 4개: 뒤쪽 띠와 앞쪽 띠 가까이에 기둥이 하나씩)
const PLAYER_X = option("x", -5);            // 캐릭터를 세우는 가로 자리(카메라가 이 자리를 따라갑니다)
const BASE_VALUES = [0, 0.5, 0.8, 1.0];      // 외곽 띠 바탕의 반응 비교용 값
const DOOR_KINDS = ["normal", "elite"];      // 문의 종류(왼쪽, 오른쪽)

// 페이지가 열리기 전에 넣는 코드: Math.random을 시드 난수(mulberry32)로 바꿉니다
function seedRandom(seed) {
  let a = seed >>> 0;
  const next = function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  Math.random = next;
  window.__reseed = function (value) { a = value >>> 0; };
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const server = await createServer({ root: ROOT, logLevel: "error", server: { port: PORT, strictPort: true } });
  await server.listen();
  const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] });
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on("pageerror", function (error) { errors.push(String(error)); });
    page.on("console", function (message) {
      const url = message.location().url || "";
      if (url.endsWith("/favicon.ico")) return;
      if (message.type() === "error") errors.push(message.text() + " @ " + url);
    });
    await page.addInitScript(seedRandom, 1);
    await page.goto("http://localhost:" + PORT + "/", { waitUntil: "networkidle" });

    // 정해진 시드의 방에서 문의 종류를 맞추고 장면을 만듭니다
    const info = await page.evaluate(async function (args) {
      const { CONFIG } = await import("/src/config.js");
      const { game, room } = await import("/src/state.js");
      const { startRun } = await import("/src/run.js");
      const { clearEnemies } = await import("/src/enemy.js");
      const { player } = await import("/src/player.js");
      const { mouse } = await import("/src/input.js");
      const { openDoors, setDoorKinds } = await import("/src/room.js");
      const { toggleReadability } = await import("/src/debugview.js");
      window.__reseed(args.seed);
      startRun("sword");
      setDoorKinds(args.kinds);   // 문의 색과 팻말까지 정한 종류로 바꿉니다(room.js)
      const seed = args.seed;
      const kinds = room.doors.map(function (door) { return door.kind; });
      clearEnemies();
      openDoors(true);   // 점등 연출 없이 바로 다 켜진 상태로
      toggleReadability();
      // 가독성 확인용 모형의 공격 예고는 화면 밖에 놓일 수 있어서, 문과 같이 보이는 자리에 보라색 공격 예고를 하나 더 놓습니다
      const { makeDangerMarkDummy } = await import("/src/enemy.js");
      const { scene } = await import("/src/scene.js");
      const mark = makeDangerMarkDummy();
      mark.position.x = -10;
      mark.position.z = -room.halfH + 9;
      scene.add(mark);
      game.paused = true;
      // 뒤쪽 벽의 문부터 앞쪽까지 담기는 자리(기준 화면과 같은 방법: 뒤쪽 벽에서 7.5칸 앞)
      player.position.set(args.x, 0, -room.halfH + 7.5);
      player.rotation.y = 0;
      mouse.ndc.set(0, 0);
      document.getElementById("hud").style.visibility = "hidden";
      return { seed: seed, doors: kinds, roomW: room.halfW * 2, roomH: room.halfH * 2, pillars: room.pillars.length, biomes: CONFIG.env.biomeOrder.slice() };
    }, { seed: SEED, kinds: DOOR_KINDS, x: PLAYER_X });
    console.log("장면:", JSON.stringify(info));

    // 바이옴을 바꾸고 방을 다시 그립니다. change에 { edge } 또는 { base }를 주면 그 설정값도 같이 바꿉니다
    const setBiome = async function (name, change) {
      await page.evaluate(async function (args) {
        const { CONFIG } = await import("/src/config.js");
        const { repaintRoom } = await import("/src/room.js");
        CONFIG.env.biome = args.name;
        if (args.change.edge !== undefined) CONFIG.env.lighting.edgeSaturation = args.change.edge;
        if (args.change.base !== undefined) CONFIG.env.edgeGlow.baseResponse = args.change.base;
        repaintRoom();
      }, { name: name, change: change || {} });
      await page.waitForTimeout(1500);
    };
    const shoot = async function (file) {
      await page.screenshot({ path: path.join(OUT_DIR, file), type: "png" });
      console.log("저장:", path.relative(ROOT, path.join(OUT_DIR, file)));
    };

    // 후보 팔레트를 바이옴 목록에 넣습니다(이 페이지 안에서만. config.js는 그대로입니다)
    const labels = await page.evaluate(async function (candidates) {
      const { CONFIG } = await import("/src/config.js");
      const hex = function (value) { return "#" + value.toString(16).padStart(6, "0"); };
      const out = {};
      for (const name of Object.keys(candidates)) {
        const item = candidates[name];
        const biome = Object.assign({}, CONFIG.env.biomes[item.base]);
        for (const key of Object.keys(item)) {
          if (key === "base" || key === "label") continue;
          biome[key] = parseInt(item[key].replace("#", ""), 16);
        }
        CONFIG.env.biomes[name] = biome;
        out[name] = item.label || name;
      }
      // 한 장에 모을 때 붙일 글: 바이옴의 이름과 조명색, 바닥색
      for (const name of CONFIG.env.biomeOrder.concat(Object.keys(candidates))) {
        const biome = CONFIG.env.biomes[name];
        out[name] = (out[name] || name) + " · 조명색 " + hex(biome.lightColor) + " · 바닥 " + hex(biome.floor) + " · 빛 받은 바닥 " + hex(biome.litColor);
      }
      return out;
    }, CANDIDATES);

    const shots = [];
    const towerBiomes = ONLY.length > 0 ? ONLY : info.biomes;
    for (const biome of towerBiomes.concat(Object.keys(CANDIDATES))) {
      await setBiome(biome);
      const file = NAME + "_" + biome + "_" + TAG + ".png";
      await shoot(file);
      shots.push({ file: file, label: (BIOME_NAMES[biome] ? BIOME_NAMES[biome] + " " : "") + labels[biome] });
    }
    // 찍은 것들을 두 칸씩 나란히 놓아 한 장으로 저장합니다
    if (WITH_SHEET) {
      const view = await context.newPage();
      await view.setViewportSize({ width: 1960, height: 100 });   // 높이는 내용만큼만(fullPage로 찍습니다)
      let html = "<body style='margin:0;padding:16px;background:#0d0f12;color:#e9edf2;font:17px sans-serif'><div style='display:grid;grid-template-columns:1fr 1fr;gap:12px'>";
      for (const shot of shots) {
        const data = readFileSync(path.join(OUT_DIR, shot.file)).toString("base64");
        html += "<div><div style='padding:0 0 6px;font-weight:700'>" + shot.label + "</div><img style='width:100%;display:block' src='data:image/png;base64," + data + "'></div>";
      }
      await view.setContent(html + "</div></body>");
      await view.waitForTimeout(300);
      const sheetFile = NAME + "_sheet_" + TAG + ".png";
      await view.screenshot({ path: path.join(OUT_DIR, sheetFile), type: "png", fullPage: true });
      console.log("저장:", path.relative(ROOT, path.join(OUT_DIR, sheetFile)));
      // "crop=1000,0,860,700"을 주면 그 영역만 제 크기로 잘라 나란히 놓은 장도 저장합니다(재화, 몹, 문처럼 작은 것을 견줄 때)
      if (CROP.length === 4) {
        await view.setViewportSize({ width: CROP[2] * 2 + 44, height: 100 });
        let cropHtml = "<body style='margin:0;padding:16px;background:#0d0f12;color:#e9edf2;font:15px sans-serif'><div style='display:grid;grid-template-columns:" + CROP[2] + "px " + CROP[2] + "px;gap:12px'>";
        for (const shot of shots) {
          const data = readFileSync(path.join(OUT_DIR, shot.file)).toString("base64");
          cropHtml += "<div><div style='padding:0 0 6px;font-weight:700'>" + shot.label + "</div><div style='width:" + CROP[2] + "px;height:" + CROP[3] + "px;overflow:hidden;position:relative'>" +
            "<img style='position:absolute;left:" + (-CROP[0]) + "px;top:" + (-CROP[1]) + "px' src='data:image/png;base64," + data + "'></div></div>";
        }
        await view.setContent(cropHtml + "</div></body>");
        await view.waitForTimeout(300);
        const cropFile = NAME + "_sheet_" + TAG + "_crop.png";
        await view.screenshot({ path: path.join(OUT_DIR, cropFile), type: "png", fullPage: true });
        console.log("저장:", path.relative(ROOT, path.join(OUT_DIR, cropFile)));
      }
      await view.close();
    }
    if (WITH_EDGE) {
      for (const biome of EDGE_BIOMES) {
        for (const value of EDGE_VALUES) {
          await setBiome(biome, { edge: value });
          await shoot(NAME + "_edge_" + biome + "_" + value.toFixed(1) + ".png");
        }
      }
    }
    if (WITH_BASE) {
      for (const value of BASE_VALUES) {
        await setBiome("blue", { base: value });
        await shoot(NAME + "_base_blue_" + value.toFixed(1) + ".png");
      }
    }
  } finally {
    await browser.close();
    await server.close();
  }
  if (errors.length > 0) {
    console.log("페이지 오류 " + errors.length + "건:");
    for (const error of errors) console.log("  " + error);
    process.exitCode = 1;
  } else {
    console.log("페이지 오류 0건");
  }
}

main();
