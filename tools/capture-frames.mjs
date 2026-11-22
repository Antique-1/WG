// ─────────────────────────────────────────────
// 스타일 프레임 캡처 (게임 코드가 아닙니다)
//
// 지금 맵을 "고정된 조건"으로 띄워 바이옴마다 한 장씩 찍어 docs/style/frames/에 저장합니다.
// 이 그림들이 아트 판단의 기준 화면(스타일 프레임)입니다(docs/ART_DIRECTION.md의 "기준 화면").
//
//   npm run frames            → frame_<바이옴>_v1.png, frame_<바이옴>_v1_actors.png
//   npm run frames -- v2      → 판 번호를 바꿔서 새로 찍습니다(이미 있는 판은 덮어쓰지 않게 번호를 올려 씁니다)
//
// 고정하는 것(같은 코드라면 언제 찍어도 같은 장면이 나오게)
//   창 크기 1920 × 1080, 화면 배율(deviceScaleFactor) 1
//   난수: Math.random을 시드 난수로 바꿔 판의 시드(= 방의 크기, 기둥의 자리, 타일 배치, 문 뒤의 방 종류)를 고정
//   카메라: 게임의 기본 카메라 그대로(CONFIG.camera). 캐릭터를 정해진 자리에 세우고 마우스를 화면 한가운데에 둔 것으로 봅니다
//   게임: 멈춘 상태(game.paused). 몹은 치우고 문은 닫힌 채로 둡니다
//
// 두 가지를 찍습니다
//   frame_<바이옴>_v1.png         맵만. HUD는 숨기고 캐릭터 하나만 서 있습니다(크기 가늠용)
//   frame_<바이옴>_v1_actors.png  같은 장면에 가독성 확인용 모형(몹, 재화, 황금 상자, 공격 예고. 게임의 G 키)을 놓고 문을 연 것.
//                                 신호색(금, 보라, 흰색)과 정보색이 맵 위에서 어떻게 보이는지 견주는 용도입니다
//
// 방법: Vite 개발 서버를 이 스크립트 안에서 잠깐 띄우고, Playwright로 설치돼 있는 크롬을 화면 없이(헤드리스) 실행해
// 페이지 안에서 게임의 모듈을 직접 불러 상태를 맞춘 뒤 찍습니다. 게임 코드는 고치지 않습니다
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "frames");
const VERSION = process.argv[2] || "v1";
const PORT = 5199;

// 기준 장면의 조건. 바꾸면 다른 장면이 되므로 판 번호(v2 …)를 올려서 찍습니다
const SCENE = {
  width: 1920,
  height: 1080,
  seed: 20261122,        // Math.random을 대신하는 시드 난수의 시드
  character: "sword",
  player: { x: -5, z: -3.5 },   // 캐릭터를 세우는 자리(칸). 카메라는 이 자리를 따라가 멈춥니다.
                              // 뒤쪽 벽의 문틀과 화로부터 앞쪽 턱까지 한 화면에 들어오는 자리로 골랐습니다
  settle: 1500,          // 장면을 맞춘 뒤 찍기 전에 기다리는 시간(밀리초. 카메라가 자리를 잡고 그림 파일이 다 불러지게)
};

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
    const context = await browser.newContext({ viewport: { width: SCENE.width, height: SCENE.height }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on("pageerror", function (error) { errors.push(String(error)); });
    page.on("console", function (message) {
      const url = message.location().url || "";
      if (url.endsWith("/favicon.ico")) return;   // 브라우저가 스스로 찾는 탭 아이콘. 게임에 없는 것이 정상입니다
      if (message.type() === "error") errors.push(message.text() + " @ " + url);
    });
    await page.addInitScript(seedRandom, SCENE.seed);
    await page.goto("http://localhost:" + PORT + "/", { waitUntil: "networkidle" });

    // 판을 시작하고 장면을 고정합니다
    const info = await page.evaluate(async function (scene) {
      const { CONFIG } = await import("/src/config.js");
      const { game, room } = await import("/src/state.js");
      const { startRun } = await import("/src/run.js");
      const { clearEnemies } = await import("/src/enemy.js");
      const { player } = await import("/src/player.js");
      const { mouse } = await import("/src/input.js");
      window.__reseed(scene.seed);   // 여기서부터의 난수 순서가 언제나 같게
      startRun(scene.character);
      clearEnemies();
      game.paused = true;            // 게임을 멈춥니다(연출과 카메라는 계속 돕니다). 문이 닫힌 채로 남습니다
      player.position.set(scene.player.x, 0, scene.player.z);
      player.rotation.y = 0;         // 캐릭터가 보는 방향도 고정합니다(게임이 로비에서 시작하면서, 찍기 전에 마우스 쪽으로 돌아가 있을 수 있습니다)
      mouse.ndc.set(0, 0);
      document.getElementById("hud").style.visibility = "hidden";
      return {
        biomes: CONFIG.env.biomeOrder.slice(), seed: game.seed, roomSeed: room.seed,
        roomW: room.halfW * 2, roomH: room.halfH * 2, pillars: room.pillars.length,
        doors: room.doors.map(function (door) { return door.kind; }),
        webgl: (function () {
          const gl = document.querySelector("canvas").getContext("webgl2");
          const ext = gl && gl.getExtension("WEBGL_debug_renderer_info");
          return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "?";
        })(),
      };
    }, SCENE);
    console.log("장면:", JSON.stringify(info));

    const setBiome = async function (name) {
      await page.evaluate(async function (biome) {
        const { CONFIG } = await import("/src/config.js");
        const { repaintRoom } = await import("/src/room.js");
        CONFIG.env.biome = biome;
        repaintRoom();
      }, name);
      await page.waitForTimeout(SCENE.settle);
    };
    const shoot = async function (file) {
      await page.screenshot({ path: path.join(OUT_DIR, file), type: "png" });
      console.log("저장:", path.relative(ROOT, path.join(OUT_DIR, file)));
    };

    // 1) 맵만
    for (const biome of info.biomes) {
      await setBiome(biome);
      await shoot("frame_" + biome + "_" + VERSION + ".png");
    }

    // 2) 가독성 확인용 모형 + 열린 문
    await page.evaluate(async function () {
      const { openDoors } = await import("/src/room.js");
      const { toggleReadability } = await import("/src/debugview.js");
      openDoors();
      toggleReadability();
    });
    for (const biome of info.biomes) {
      await setBiome(biome);
      await shoot("frame_" + biome + "_" + VERSION + "_actors.png");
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
