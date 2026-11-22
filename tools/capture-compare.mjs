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
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const NAME = process.argv[2] || "compare";
const TAG = process.argv[3] || "after";
const WITH_EDGE = process.argv[4] === "edge";
const PORT = 5196;
const EDGE_VALUES = [0.4, 0.6, 0.8];
const EDGE_BIOMES = ["green", "blue"];
const SEED = 2;                              // 장면의 시드(방 34 × 24칸, 기둥 2개)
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
      const { openDoors, repaintRoom } = await import("/src/room.js");
      const { toggleReadability } = await import("/src/debugview.js");
      window.__reseed(args.seed);
      startRun("sword");
      room.doors.forEach(function (door, index) { door.kind = args.kinds[index]; });
      repaintRoom();   // 문의 겉모습을 정한 종류의 색으로 다시 그립니다
      const seed = args.seed;
      const kinds = room.doors.map(function (door) { return door.kind; });
      clearEnemies();
      openDoors();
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
      player.position.set(-5, 0, -room.halfH + 7.5);
      player.rotation.y = 0;
      mouse.ndc.set(0, 0);
      document.getElementById("hud").style.visibility = "hidden";
      return { seed: seed, doors: kinds, roomW: room.halfW * 2, roomH: room.halfH * 2, pillars: room.pillars.length, biomes: CONFIG.env.biomeOrder.slice() };
    }, { seed: SEED, kinds: DOOR_KINDS });
    console.log("장면:", JSON.stringify(info));

    const setBiome = async function (name, edge) {
      await page.evaluate(async function (args) {
        const { CONFIG } = await import("/src/config.js");
        const { repaintRoom } = await import("/src/room.js");
        CONFIG.env.biome = args.name;
        if (args.edge !== null) CONFIG.env.lighting.edgeSaturation = args.edge;
        repaintRoom();
      }, { name: name, edge: edge === undefined ? null : edge });
      await page.waitForTimeout(1500);
    };
    const shoot = async function (file) {
      await page.screenshot({ path: path.join(OUT_DIR, file), type: "png" });
      console.log("저장:", path.relative(ROOT, path.join(OUT_DIR, file)));
    };

    for (const biome of info.biomes) {
      await setBiome(biome);
      await shoot(NAME + "_" + biome + "_" + TAG + ".png");
    }
    if (WITH_EDGE) {
      for (const biome of EDGE_BIOMES) {
        for (const value of EDGE_VALUES) {
          await setBiome(biome, value);
          await shoot(NAME + "_edge_" + biome + "_" + value.toFixed(1) + ".png");
        }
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
