// ─────────────────────────────────────────────
// 성능 측정(게임 코드가 아닙니다. 2026-11-29. G-1단계)
//
//   node tools/measure-perf.mjs [headed] [shapes] [old] [sun=<angle>,<shadow>]
//
// 지금 상태의 fps, 그리기 호출 수, 삼각형 수를 장면마다 잽니다(값은 src/perf.js가 세는 것과 같습니다).
// 캐릭터는 검사입니다: 기본은 게임 그대로(검사의 모델 = 고양이. 2026-11-29. G-2단계). shapes를 붙이면 모델을 끄고 도형(캡슐)으로 잽니다(모델을 넣기 전과 견줄 때)
//   1) 몹이 가장 많은 방: 전투 방의 최대 몹 수(enemy.mobsPerRoom의 큰 값 = 5마리), 넷째 구간(네 종류가 다 나옵니다)
//   2) 엘리트 방: 5마리 + 엘리트 1마리(특성 둘)
//   3) 용 2페이즈: 침식 칸이 최대(바닥의 40%)로 깔린 보스 방
// old를 붙이면 환경 재질을 예전 것(임시 무늬 타일, 단색 벽, 원기둥)으로 놓고 잽니다(2026-12-02. G-4단계: 새 것과 견줄 때). 끝에 그래픽 메모리에 올라 있는 그림·도형의 수와 새 환경 재질의 그림 크기를 찍습니다
// 장면마다 게임을 실제로 돌리며(캐릭터는 무적) 5초 동안 프레임 사이의 간격을 모읍니다.
// 그리고 "CPU를 4배 느리게"(크롬의 성능 낮추기) 한 번 더 잽니다. **그래픽 카드는 느리게 할 수 없습니다**: 내장 그래픽의 값은 어림일 뿐입니다.
// 화면 없는 크롬은 그래픽 카드를 못 쓰고 소프트웨어로 그릴 수 있습니다(맨 위에 찍히는 "그리는 장치"로 확인). headed를 붙이면 창을 띄워 진짜 그래픽 카드로 잽니다
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HEADED = process.argv.indexOf("headed") !== -1;
const SHAPES = process.argv.indexOf("shapes") !== -1;   // 검사의 모델을 끄고 도형으로
const SUN = (process.argv.find(function (a) { return a.indexOf("sun=") === 0; }) || "").slice(4).split(",").filter(Boolean).map(Number);   // sun=0,1.2: CONFIG.sun.angle, shadow
const OLD = process.argv.indexOf("old") !== -1;         // 환경 재질을 예전 것으로
const PORT = 5199;

async function main() {
  const server = await createServer({ root: ROOT, logLevel: "error", server: { port: PORT, strictPort: true } });
  await server.listen();
  const browser = await chromium.launch({
    channel: "chrome", headless: !HEADED,
    args: ["--ignore-gpu-blocklist", "--enable-gpu", "--use-angle=d3d11", "--disable-frame-rate-limit", "--disable-gpu-vsync",
      "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"],
  });
  try {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", function (error) { errors.push(String(error)); });
    await page.goto("http://localhost:" + PORT + "/", { waitUntil: "networkidle" });
    await page.waitForTimeout(800);
    const device = await page.evaluate(async function () {
      const { renderer } = await import("/src/scene.js");
      const gl = renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return { renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), pixelRatio: renderer.getPixelRatio(), size: [renderer.domElement.width, renderer.domElement.height] };
    });
    console.log("그리는 장치: " + device.renderer + " · 화면 " + device.size.join(" × ") + " (배율 " + device.pixelRatio + ")" + (HEADED ? " · 창을 띄움" : " · 화면 없는 크롬"));
    const client = await context.newCDPSession(page);
    await page.evaluate(function (shapes) { window.__shapes = shapes; }, SHAPES);
    await page.evaluate(function (sun) { window.__sunArg = sun; }, SUN);
    if (SUN.length === 2) console.log("sun: angle " + SUN[0] + " / shadow " + SUN[1]);
    await page.evaluate(async function (old) {
      const { CONFIG } = await import("/src/config.js");
      const { pillarKit } = await import("/src/envlook.js");
      CONFIG.env.materials.on = !old;
      if (window.__sunArg && window.__sunArg.length === 2) { CONFIG.sun.angle = window.__sunArg[0]; CONFIG.sun.shadow = window.__sunArg[1]; }
      for (let i = 0; i < 100 && !pillarKit(); i++) await new Promise(function (r) { setTimeout(r, 50); });   // 기둥 모델이 불러질 때까지
    }, OLD);
    console.log("캐릭터: 검사 · " + (SHAPES ? "도형(모델 끔)" : "모델(고양이)") + " · 환경 재질: " + (OLD ? "예전 것" : "새 것"));

    // 장면을 놓습니다
    const scenes = {
      "몹이 가장 많은 방(5마리. 16층)": async function () {
        await page.evaluate(async function () {
          const { CONFIG } = await import("/src/config.js");
          const { game, enemies } = await import("/src/state.js");
          const { startRun } = await import("/src/run.js");
          const { startFloor } = await import("/src/floor.js");
          const { removeEnemy, spawnMob } = await import("/src/enemy.js");
          const { debugPetsOff } = await import("/src/pet.js");
          CONFIG.rooms.eliteRelicChance = 0;
          debugPetsOff(true);
          const { setCharacterModel } = await import("/src/player.js");
          game.seed = 20261129;
          startRun("sword");
          setCharacterModel(!window.__shapes);
          await new Promise(function (r) { setTimeout(r, 1600); });
          game.paused = false;
          game.floor = 16;
          startFloor("normal");
          while (enemies.length > 0) removeEnemy(enemies[0]);
          // 방의 최대 몹 수만큼, 네 종류를 다(근접 2, 돌진·사수·침식술사 하나씩 = 16층 5마리 방의 구성)
          const kinds = ["melee", "melee", "lunger", "shooter", "eroder"].slice(0, CONFIG.enemy.mobsPerRoom[1]);
          kinds.forEach(function (kind, i) { spawnMob(kind, { x: -8 + i * 4, y: 0, z: -4 }); });
          game.buffs.invuln = 9999;
          game.time = 9999;
        });
      },
      "엘리트 방(5마리 + 엘리트. 16층)": async function () {
        await page.evaluate(async function () {
          const { CONFIG } = await import("/src/config.js");
          const { game, enemies } = await import("/src/state.js");
          const { startFloor } = await import("/src/floor.js");
          const { removeEnemy, spawnMob, spawnElite } = await import("/src/enemy.js");
          game.paused = false;
          game.floor = 16;
          startFloor("elite");
          while (enemies.length > 0) removeEnemy(enemies[0]);
          ["melee", "melee", "lunger", "shooter", "eroder"].forEach(function (kind, i) { spawnMob(kind, { x: -8 + i * 4, y: 0, z: -4 }); });
          spawnElite("melee", ["swift", "trail"], { x: 0, y: 0, z: -7 });
          game.buffs.invuln = 9999;
          game.time = 9999;
        });
      },
      "빈 방(몹 없음. 16층) · 도형": async function () {
        await page.evaluate(async function () {
          const { game, enemies } = await import("/src/state.js");
          const { startFloor } = await import("/src/floor.js");
          const { removeEnemy, spawnMob } = await import("/src/enemy.js");
          const { setPlayerModel } = await import("/src/player.js");
          game.paused = false;
          game.floor = 16;
          startFloor("normal");
          while (enemies.length > 0) removeEnemy(enemies[0]);
          spawnMob("eroder", { x: 0, y: 0, z: -60 });   // 방이 끝나 문이 열리지 않게 화면 밖에 지킴이 하나(멀어서 아무것도 하지 않습니다)
          enemies[0].group.visible = false;
          const { setCharacterModel } = await import("/src/player.js");
          setPlayerModel(false);
          setCharacterModel(false);
          game.buffs.invuln = 9999;
          game.time = 9999;
        });
      },
      "빈 방(몹 없음. 16층) · 시험 모델": async function () {
        await page.evaluate(async function () {
          const { setPlayerModel } = await import("/src/player.js");
          setPlayerModel(true);
        });
      },
      "빈 방(몹 없음. 16층) · 검사 모델(고양이)": async function () {
        await page.evaluate(async function () {
          const { setPlayerModel, setCharacterModel } = await import("/src/player.js");
          setPlayerModel(false);
          setCharacterModel(true);
        });
      },
      "용 1페이즈(침식 없음)": async function () {
        await page.evaluate(async function () {
          const { game } = await import("/src/state.js");
          const { startBoss } = await import("/src/run.js");
          const { setPlayerModel } = await import("/src/player.js");
          const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
          const { setCharacterModel } = await import("/src/player.js");
          setPlayerModel(false);
          setCharacterModel(!window.__shapes);
          game.paused = false;
          startBoss();
          await wait(2600);
          game.paused = false;
          game.buffs.invuln = 9999;
          game.time = 9999;
        });
      },
      "용 2페이즈(침식 최대)": async function () {
        await page.evaluate(async function () {
          const { game } = await import("/src/state.js");
          const { setBossHalf, fillBossErosion } = await import("/src/boss.js");
          const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
          game.paused = false;
          game.buffs.invuln = 9999;
          game.time = 9999;
          setBossHalf();
          await wait(2600);
          fillBossErosion();
          await wait(500);
        });
      },
    };

    // seconds초 동안 프레임 사이의 간격을 모아 셉니다
    const sample = function (seconds) {
      return page.evaluate(async function (sec) {
        const { perfStats } = await import("/src/perf.js");
        const { game, enemies } = await import("/src/state.js");
        const gaps = [];
        const calls = [];
        const tris = [];
        let last = performance.now();
        const end = last + sec * 1000;
        await new Promise(function (resolve) {
          const tick = function () {
            const now = performance.now();
            gaps.push(now - last);
            last = now;
            const s = perfStats();
            calls.push(s.calls);
            tris.push(s.triangles);
            game.buffs.invuln = 9999;
            if (now < end) requestAnimationFrame(tick);
            else resolve();
          };
          requestAnimationFrame(tick);
        });
        gaps.shift();
        gaps.sort(function (a, b) { return a - b; });
        const mean = gaps.reduce(function (s, v) { return s + v; }, 0) / gaps.length;
        const pick = function (q) { return gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * q))]; };
        const avg = function (list) { return Math.round(list.reduce(function (s, v) { return s + v; }, 0) / list.length); };
        return {
          frames: gaps.length, fps: Math.round(1000 / mean), ms: Math.round(mean * 10) / 10, p95: Math.round(pick(0.95) * 10) / 10, worst: Math.round(pick(1) * 10) / 10,
          calls: avg(calls), callsMax: Math.max.apply(null, calls), triangles: avg(tris), trianglesMax: Math.max.apply(null, tris), enemies: enemies.length, phase: game.phase,
        };
      }, seconds);
    };

    console.log("\n장면 | CPU | fps(평균) | 한 프레임(ms) | 95% | 가장 긴 프레임 | 그리기 호출(평균 / 최대) | 삼각형(평균 / 최대) | 적");
    for (const name in scenes) {
      await scenes[name]();
      await page.waitForTimeout(500);
      for (const rate of [1, 4]) {
        await client.send("Emulation.setCPUThrottlingRate", { rate: rate });
        await page.waitForTimeout(400);
        const r = await sample(5);
        console.log([name, rate === 1 ? "그대로" : "4배 느리게", r.fps, r.ms, r.p95, r.worst, r.calls + " / " + r.callsMax, r.triangles + " / " + r.trianglesMax, r.enemies].join(" | "));
      }
      await client.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    }
    const memory = await page.evaluate(async function () {
      const { renderer } = await import("/src/scene.js");
      const { envTextureInfo } = await import("/src/envlook.js");
      return { info: Object.assign({}, renderer.info.memory), programs: renderer.info.programs.length, env: envTextureInfo() };
    });
    let bytes = 0;
    for (const t of memory.env) bytes += t.bytes;
    console.log("\n그래픽 메모리에 올라 있는 것: 그림 " + memory.info.textures + "장 · 도형 " + memory.info.geometries + "개 · 셰이더 " + memory.programs + "개 · 새 환경 재질의 그림 " + memory.env.length + "장 약 " + (bytes / 1024 / 1024).toFixed(2) + "MB(축소본 포함. 불러 둔 것)");
    console.log("\n페이지 오류 " + errors.length + "건");
    for (const error of errors) console.log("  " + error);
  } finally {
    await browser.close();
    await server.close();
  }
}

main();
