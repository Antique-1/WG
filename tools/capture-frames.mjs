// ─────────────────────────────────────────────
// 스타일 프레임 캡처 (게임 코드가 아닙니다)
//
// 지금 맵을 "고정된 조건"으로 띄워 바이옴마다 한 장씩 찍어 docs/style/frames/에 저장합니다.
// 이 그림들이 아트 판단의 기준 화면(스타일 프레임)입니다(docs/ART_DIRECTION.md의 "기준 화면").
//
//   npm run frames            → frame_<바이옴>_v1.png, frame_<바이옴>_v1_actors.png
//   npm run frames -- v2      → 판 번호를 바꿔서 새로 찍습니다(이미 있는 판은 덮어쓰지 않게 번호를 올려 씁니다)
//   npm run frames -- v1 lobby            → 로비만 찍습니다(바이옴의 기준 화면은 건드리지 않습니다): frame_lobby_v1.png, frame_lobby_v1_after.png
//   npm run frames -- v1 boss             → 보스 방만 찍습니다: frame_boss_v1.png(맵만), _windup(공격 예고), _gap(빈틈)
//   npm run frames -- v1 lobby patterns   → 로비의 외곽 띠 무늬를 바꿔 가며 견줄 화면도 찍습니다(docs/style/compare/lobby_pattern_<무늬>.png)
//   로비(2026-11-22): 바이옴을 다 찍은 뒤에 로비도 찍습니다. frame_lobby_<판>.png = 판 시작 전(탑 입구 열림, 보스 문 봉인),
//   frame_lobby_<판>_after.png = 파밍 후(탑 입구 닫힘, 보스 문 열림, 캐릭터 거치대 잠김).
//   로비가 화면보다 커서 상태마다 _bossgate(보스 문 앞), _towergate(탑 입구 앞) 두 장을 더 찍습니다
//
// 고정하는 것(같은 코드라면 언제 찍어도 같은 장면이 나오게)
//   창 크기 1920 × 1080, 화면 배율(deviceScaleFactor) 1
//   난수: Math.random을 시드 난수로 바꿔 판의 시드(= 방의 크기, 기둥의 자리, 타일 배치)를 고정. 문 뒤의 방 종류는 SCENE.doorKinds로 직접 정합니다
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
const LOBBY_ONLY = process.argv.includes("lobby");        // 로비만 찍기
const BOSS_ONLY = process.argv.includes("boss");          // 보스 방만 찍기
const SKIP_TOWER = LOBBY_ONLY || BOSS_ONLY;              // 탑의 바이옴 기준 화면은 건드리지 않습니다
const PATTERNS = process.argv.includes("patterns");      // 로비의 띠 무늬 비교도 찍기
const COMPARE_DIR = path.join(ROOT, "docs", "style", "compare");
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
  doorKinds: ["elite", "normal"],   // 문 뒤의 방 종류를 직접 정합니다(난수에 맡기지 않습니다).
                              // Three.js가 물체를 만들 때마다 고유 번호를 Math.random으로 만들기 때문에, 게임이 로비에서 미리 만들어 둔 것이
                              // 하나만 달라져도 그 뒤에 뽑히는 문의 종류가 달라집니다(2026-11-22에 로비 아트를 넣으면서 실제로 달라졌습니다)
  lobbyPlayer: { x: 0, z: 2 },   // 로비에서 캐릭터를 세우는 자리(방의 좌표. 홀의 가운데쯤: 위의 보스 문과 아래의 탑 입구가 같이 보이는 자리)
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
      const { roomInfo } = await import("/src/reward.js");
      const { makeLabel, repaintRoom } = await import("/src/room.js");
      const { hexToCss } = await import("/src/utils.js");
      window.__reseed(scene.seed);   // 여기서부터의 난수 순서가 언제나 같게
      startRun(scene.character);
      clearEnemies();
      game.paused = true;            // 게임을 멈춥니다(연출과 카메라는 계속 돕니다). 문이 닫힌 채로 남습니다.
                                     // 몹을 치운 바로 그 자리에서 멈춰야 합니다(사이에 한 프레임이라도 돌면 방이 클리어되어 문이 열립니다)
      // 문의 종류와 팻말을 정해 둔 것으로 맞춥니다
      room.doors.forEach(function (door, index) {
        door.kind = scene.doorKinds[index] || door.kind;
        const kindInfo = roomInfo(door.kind);
        const label = makeLabel(kindInfo.label, hexToCss(kindInfo.color));
        label.position.copy(door.label.position);
        label.scale.copy(door.label.scale);
        door.label.parent.add(label);
        door.label.removeFromParent();
        door.label = label;
      });
      repaintRoom();   // 문의 겉모습을 정한 종류의 색으로 다시 그립니다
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
    for (const biome of SKIP_TOWER ? [] : info.biomes) {
      await setBiome(biome);
      await shoot("frame_" + biome + "_" + VERSION + ".png");
    }

    // 2) 가독성 확인용 모형 + 열린 문
    if (!SKIP_TOWER) await page.evaluate(async function () {
      const { openDoors } = await import("/src/room.js");
      const { toggleReadability } = await import("/src/debugview.js");
      openDoors();
      toggleReadability();
    });
    for (const biome of SKIP_TOWER ? [] : info.biomes) {
      await setBiome(biome);
      await shoot("frame_" + biome + "_" + VERSION + "_actors.png");
    }
    if (!SKIP_TOWER) await page.evaluate(async function () {
      const { toggleReadability } = await import("/src/debugview.js");
      toggleReadability();   // 모형을 치웁니다(로비에는 놓지 않습니다)
    });

    // 3) 보스 방(2026-11-22: 보스 전용 팔레트 = 자홍). 실제 보스전을 열어 찍습니다
    //   frame_boss_<판>.png         맵만(HUD를 숨기고 보스를 치운 것. 캐릭터 하나만)
    //   frame_boss_<판>_windup.png  보스가 공격을 예고하는 순간(보라색 예고 + 보스 체력 막대)
    //   frame_boss_<판>_gap.png     보스가 빈틈인 순간(흰 네모 테두리) + 견줘 볼 보라색 예고 모형 하나
    if (!LOBBY_ONLY) {
      await page.evaluate(async function (scene) {
        const { game } = await import("/src/state.js");
        const { startBoss } = await import("/src/run.js");
        const { player } = await import("/src/player.js");
        const { mouse } = await import("/src/input.js");
        window.__reseed(scene.seed);
        game.character = scene.character;
        startBoss();
        game.time = 60;
        mouse.ndc.set(0, 0);
        document.getElementById("hud").style.visibility = "visible";
        player.rotation.y = 0;
      }, SCENE);
      // 보스가 다가와 공격할 때까지 기다렸다가, 조건이 맞는 프레임에 게임을 멈춥니다(페이지 안에서 매 프레임 봅니다)
      const pauseWhen = async function (what) {
        await page.evaluate(function (kind) {
          return new Promise(function (resolve) {
            import("/src/state.js").then(function (m) {
              m.game.paused = false;
              const started = performance.now();
              const look = function () {
                const boss = m.enemies[0];
                const hit = boss && (kind === "gap" ? boss.gap === true : boss.state === "windup" && boss.timer / boss.windupTotal < 0.4);
                if (hit || performance.now() - started > 20000) {
                  m.game.paused = true;
                  resolve(hit);
                  return;
                }
                requestAnimationFrame(look);
              };
              look();
            });
          });
        }, what);
        await page.waitForTimeout(250);
      };
      await pauseWhen("windup");
      await shoot("frame_boss_" + VERSION + "_windup.png");
      await pauseWhen("gap");
      // 빈틈인 장면에 보라색 공격 예고 모형 하나를 캐릭터 옆에 놓습니다(자홍 바닥 위에서 보라가 어떻게 보이는지 같이 보려고)
      await page.evaluate(async function () {
        const { scene } = await import("/src/scene.js");
        const { player } = await import("/src/player.js");
        const { makeDangerMarkDummy } = await import("/src/enemy.js");
        const mark = makeDangerMarkDummy();
        mark.position.set(player.position.x + 5, mark.position.y, player.position.z + 1);
        scene.add(mark);
        window.__bossMark = mark;
      });
      await page.waitForTimeout(200);
      await shoot("frame_boss_" + VERSION + "_gap.png");
      // 맵만: 보스와 모형을 치우고 HUD를 숨깁니다
      await page.evaluate(async function (scene) {
        const sceneModule = await import("/src/scene.js");
        const { clearEnemies } = await import("/src/enemy.js");
        const { player } = await import("/src/player.js");
        const { game, room } = await import("/src/state.js");
        if (window.__bossMark) sceneModule.scene.remove(window.__bossMark);
        clearEnemies();
        game.paused = true;
        player.position.set(scene.player.x, 0, room.halfH - 8);
        player.rotation.y = 0;
        document.getElementById("hud").style.visibility = "hidden";
      }, SCENE);
      await page.waitForTimeout(SCENE.settle);
      await shoot("frame_boss_" + VERSION + ".png");
    }

    // 4) 로비: 판 시작 전과 파밍 후. 실제 로비를 그대로 엽니다(lobby.js의 openLobby). 캐릭터는 정해진 자리에 세웁니다
    const setLobby = async function (stage, pattern) {
      await page.evaluate(async function (args) {
        const { CONFIG } = await import("/src/config.js");
        const { game } = await import("/src/state.js");
        const { clearEnemies } = await import("/src/enemy.js");
        const { openLobby } = await import("/src/lobby.js");
        const { player } = await import("/src/player.js");
        const { mouse } = await import("/src/input.js");
        clearEnemies();
        if (args.pattern) CONFIG.env.biomes[CONFIG.lobby.biome].edgePattern = args.pattern;
        game.phase = "lobby";
        game.lobbyStage = args.stage;
        game.exchanged = false;
        game.paused = true;
        openLobby({ onExit: function () {} });
        player.position.set(args.at.x, 0, args.at.z);
        player.rotation.y = 0;
        mouse.ndc.set(0, 0);
        document.getElementById("hud").style.visibility = "hidden";
      }, { stage: stage, pattern: pattern || null, at: SCENE.lobbyPlayer });
      await page.waitForTimeout(SCENE.settle);
    };
    // 로비는 화면보다 커서(2026-11-22 세로 축 배치) 상태마다 세 장을 찍습니다: 홀의 가운데 / 보스 문 앞(통로) / 탑 입구 앞
    const moveTo = async function (x, z) {
      await page.evaluate(async function (at) {
        const { player } = await import("/src/player.js");
        player.position.set(at.x, 0, at.z);
        player.rotation.y = 0;
      }, { x: x, z: z });
      await page.waitForTimeout(SCENE.settle);
    };
    for (const stage of BOSS_ONLY ? [] : ["start", "after"]) {
      const tail = stage === "after" ? "_after" : "";
      await setLobby(stage);
      await shoot("frame_lobby_" + VERSION + tail + ".png");
      const spots = await page.evaluate(async function () {
        const { lobbySpots } = await import("/src/lobby.js");
        return lobbySpots();
      });
      await moveTo(spots.bossGate.x, spots.bossGate.z + 2.5);
      await shoot("frame_lobby_" + VERSION + tail + "_bossgate.png");
      await moveTo(spots.towerGate.x, spots.towerGate.z - 1.5);
      await shoot("frame_lobby_" + VERSION + tail + "_towergate.png");
    }
    if (PATTERNS && !BOSS_ONLY) {
      mkdirSync(COMPARE_DIR, { recursive: true });
      for (const pattern of ["meander", "diamond"]) {
        await setLobby("start", pattern);
        const file = path.join(COMPARE_DIR, "lobby_pattern_" + pattern + ".png");
        await page.screenshot({ path: file, type: "png" });
        console.log("저장:", path.relative(ROOT, file));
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
