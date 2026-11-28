// ─────────────────────────────────────────────
// 캐릭터와 적의 기준색 후보: 화면과 밝기 측정(게임 코드가 아닙니다. 2026-11-29. G-1 추가)
//
//   node tools/capture-bodycolors.mjs [꼬리표]   → docs/style/compare/bodycolor_<장소>_<후보>_<꼬리표>.png
//
// 장소 다섯(하늘색 1층, 청록 6층, 초록 11층, 황록 16층, 보스 방)에서 후보 넷(지금 모습, A, B, C. 캐릭터와 적을 같은 글자끼리 짝지음)을 찍습니다.
//   탑의 장면: 캐릭터, 휘두르기를 예고하는 근접 몹, 돌진을 예고하는 돌진 몹, 서 있는 사수와 침식술사, 서 있는 엘리트, 침식된 칸, 구슬, 민트의 고리
//   보스 방의 장면: 캐릭터, 할퀴기를 예고하는 용, 침식된 칸, 민트의 고리
// 탑의 화면은 가로 타일 14칸으로 조금 당겨 찍습니다(게임은 20칸). 보스 방은 게임의 확대 그대로입니다.
// 그리고 잽니다(같은 장면을 "그것이 없을 때"와 "있을 때" 두 번 그려 달라진 픽셀의 상대 휘도. tools/capture-g1.mjs와 같은 방법):
//   캐릭터의 몸 / 흰 궤적(타격) / 적의 평소 몸 / 예고(지금: 몸 전체의 빛, 후보: 균열) / 공격하는 순간 / 바닥
// 후보의 값(colors.bodyLooks)을 고치면 다시 돌립니다
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const TAG = process.argv[2] || "v1";
const PORT = 5196;
const PLACES = [["blue", 1], ["teal", 6], ["green", 11], ["lime", 16], ["boss", 0]];
const LOOKS = ["now", "A", "B", "C"];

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
    await page.goto("http://localhost:" + PORT + "/", { waitUntil: "networkidle" });
    await page.waitForTimeout(800);
    await page.addStyleTag({ content: "#devToggle, #devPanel { display: none !important; }" });
    await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { game } = await import("/src/state.js");
      const { startRun } = await import("/src/run.js");
      const { debugPetsOff } = await import("/src/pet.js");
      const { changeViewTiles } = await import("/src/scene.js");
      const { freezeAllyFx } = await import("/src/allyfx.js");
      CONFIG.rooms.eliteRelicChance = 0;
      debugPetsOff(true);
      freezeAllyFx(true);
      game.seed = 20261129;
      startRun("sword");
      await new Promise(function (r) { setTimeout(r, 1600); });
      CONFIG.camera.follow.viewTilesAcross = 14;
      changeViewTiles(0);
    });

    // 장면을 놓습니다(게임을 멈춘 채). 보스 방은 용이 할퀴기를 예고할 때까지 돌리다가 멈춥니다
    const setScene = function (place) {
      return page.evaluate(async function (args) {
        const { CONFIG } = await import("/src/config.js");
        const { game, enemies, room } = await import("/src/state.js");
        const { startFloor } = await import("/src/floor.js");
        const { startBoss } = await import("/src/run.js");
        const { removeEnemy, spawnMob, spawnElite } = await import("/src/enemy.js");
        const { forceBossPattern } = await import("/src/boss.js");
        const { player } = await import("/src/player.js");
        const { clearErosion, pickCells, erodeCells } = await import("/src/erosion.js");
        const { makeDropDummy } = await import("/src/drop.js");
        const { scene } = await import("/src/scene.js");
        const { repaintRoom } = await import("/src/room.js");
        const { ringFx, clearAllyFx } = await import("/src/allyfx.js");
        const { cycleBodyLook } = await import("/src/bodylook.js");
        const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
        cycleBodyLook("player", 0);
        cycleBodyLook("enemy", 0);
        for (const orb of window.__orbs || []) scene.remove(orb);
        window.__orbs = [];
        clearAllyFx();
        game.paused = false;
        game.buffs.invuln = 9999;
        game.time = 9999;
        if (args.floor > 0) {
          game.floor = args.floor;
          startFloor("normal");
          while (enemies.length > 0) removeEnemy(enemies[0]);
          clearErosion();
          room.pillars.length = 0;
          player.position.set(0, 0, 2);
          player.rotation.y = Math.PI;
          const windup = function (e, attack) {
            const dx = player.position.x - e.group.position.x, dz = player.position.z - e.group.position.z, dist = Math.hypot(dx, dz);
            e.group.rotation.y = Math.atan2(dx, dz);
            e.state = "windup"; e.attack = attack;
            e.lungeDir.set(dx / dist, 0, dz / dist);
            e.marks[attack].visible = true;
            e.marks[attack].material.opacity = 0.39;
            e.mat.emissive.set(CONFIG.colors.danger);
            e.mat.emissiveIntensity = 0.9;
            e.body.scale.setScalar(1.18);
          };
          const melee = spawnMob("melee", { x: -1.4, y: 0, z: 0.9 });
          const lunger = spawnMob("lunger", { x: 4.6, y: 0, z: -2.6 });
          const shooter = spawnMob("shooter", { x: -6.4, y: 0, z: -3.2 });
          const eroder = spawnMob("eroder", { x: 6.6, y: 0, z: 2.2 });
          const elite = spawnElite("melee", ["swift"], { x: -6.2, y: 0, z: 3.2 });
          for (const e of [shooter, eroder, elite]) e.group.rotation.y = Math.atan2(player.position.x - e.group.position.x, player.position.z - e.group.position.z);
          windup(melee, "melee");
          windup(lunger, "lunge");
          erodeCells(pickCells(3.2, 5.2, 2.6, 5), "dev", null);
          ["small", "big"].forEach(function (id, i) {
            const orb = makeDropDummy(id);
            orb.position.set(-2.6 - i * 1.3, 0.5, 5.2);
            scene.add(orb);
            window.__orbs.push(orb);
          });
          window.__actors = { windup: melee, idle: shooter };
          game.paused = true;
        } else {
          startBoss();
          await wait(2600);
          // 용은 몸이 커서 게임의 확대(가로 20타일)로 찍습니다
          const { changeViewTiles } = await import("/src/scene.js");
          CONFIG.camera.follow.viewTilesAcross = 20;
          changeViewTiles(0);
          game.paused = false;
          game.buffs.invuln = 9999;
          const boss = enemies.find(function (e) { return e.kind === "boss"; });
          boss.group.position.set(0, 0, -4);
          boss.group.rotation.y = 0;
          boss.state = "chase"; boss.thinkLeft = 999; boss.lastPattern = null;
          player.position.set(2.6, 0, 3.2);
          player.rotation.y = Math.PI;
          forceBossPattern("claw");
          for (let i = 0; i < 300 && boss.state !== "windup"; i++) await wait(20);
          await wait(160);
          game.paused = true;
          erodeCells(pickCells(-6, 3, 3, 7), "dev", null);
          window.__actors = { windup: boss, idle: boss };
        }
        ringFx(player.position.x + 2.1, player.position.z + 0.3, 0.8, 99);   // 플레이어 편 민트의 고리(얼려 두어 사라지지 않습니다)
        return { place: args.name, biome: CONFIG.env.biome, enemies: enemies.length };
      }, { name: place[0], floor: place[1] });
    };

    // 후보를 바꾸고 잽니다
    const measure = function (look) {
      return page.evaluate(async function (index) {
        const { CONFIG } = await import("/src/config.js");
        const { renderer } = await import("/src/scene.js");
        const { renderFrame } = await import("/src/postfx.js");
        const { playerBodyParts, updateSwingEffect } = await import("/src/player.js");
        const { attack } = await import("/src/combat.js");
        const { cycleBodyLook, updateBodyLook } = await import("/src/bodylook.js");
        cycleBodyLook("player", index);
        cycleBodyLook("enemy", index);
        updateBodyLook();
        const canvas = window.__canvas || (window.__canvas = document.createElement("canvas"));
        canvas.width = renderer.domElement.width;
        canvas.height = renderer.domElement.height;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        const lin = new Float32Array(256);
        for (let i = 0; i < 256; i++) { const c = i / 255; lin[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
        const grab = function () {
          updateBodyLook();
          renderFrame();
          ctx.drawImage(renderer.domElement, 0, 0);
          const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          const lum = new Float32Array(canvas.width * canvas.height);
          for (let i = 0; i < lum.length; i++) lum[i] = 0.2126 * lin[data[i * 4]] + 0.7152 * lin[data[i * 4 + 1]] + 0.0722 * lin[data[i * 4 + 2]];
          return lum;
        };
        const r3 = function (v) { return Math.round(v * 1000) / 1000; };
        const diff = function (before, after) {
          const list = [];
          for (let i = 0; i < after.length; i++) if (Math.abs(after[i] - before[i]) > 0.01) list.push(after[i]);
          list.sort(function (a, b) { return a - b; });
          const pick = function (q) { return list.length ? list[Math.min(list.length - 1, Math.floor(list.length * q))] : 0; };
          return { area: Math.round(list.length / after.length * 100000) / 1000, median: r3(pick(0.5)), p90: r3(pick(0.9)), max: r3(pick(1)) };
        };
        const out = {};
        const parts = playerBodyParts();
        // 캐릭터의 몸
        parts.body.visible = false; parts.nose.visible = false;
        const noPlayer = grab();
        parts.body.visible = true; parts.nose.visible = true;
        const base = grab();
        out.player = diff(noPlayer, base);
        const sorted = Array.from(base).sort(function (a, b) { return a - b; });
        out.floor = r3(sorted[Math.floor(sorted.length / 2)]);
        // 적의 평소 몸과 예고. 예고의 신호를 껐다 켭니다(지금 모습: 몸 전체의 빛 / 후보: 균열)
        const a = window.__actors;
        const mats = function (e) { return e.bodyMats || [e.mat]; };
        const signal = function (e, color, power) {
          if (e.bodyLook) e.bodyLook.signal = power > 0 ? { color: color, power: power } : null;
          else for (const m of mats(e)) { m.emissive.set(color); m.emissiveIntensity = power; }
        };
        const keep = a.windup.bodyLook && a.windup.bodyLook.signal ? a.windup.bodyLook.signal : { color: a.windup.mat.emissive.getHex(), power: a.windup.mat.emissiveIntensity };
        signal(a.windup, CONFIG.colors.danger, 0);
        const calm = grab();
        a.idle.group.visible = false;
        const noIdle = grab();
        a.idle.group.visible = true;
        out.enemyBody = diff(noIdle, calm);
        signal(a.windup, CONFIG.colors.danger, 0.9);
        out.windup = diff(calm, grab());
        signal(a.windup, CONFIG.colors.dangerHot, 1);
        out.strike = diff(calm, grab());
        signal(a.windup, keep.color || CONFIG.colors.danger, keep.power || 0.9);
        // 흰 궤적(타격): 후보와 관계없지만 같은 화면에서 견주려고 잽니다
        const still = grab();
        attack();
        updateSwingEffect(0);
        out.swing = diff(still, grab());
        updateSwingEffect(1);
        grab();
        return out;
      }, look);
    };

    console.log("장소 | 후보 | 캐릭터의 몸(중앙 / 상위 10% / 최대) | 흰 궤적(중앙 / 상위 10%) | 적의 평소 몸(중앙 / 상위 10%) | 예고(중앙 / 상위 10% / 최대 / 화면 비율 %) | 공격하는 순간(상위 10% / 최대) | 화면의 중앙값");
    for (const place of PLACES) {
      const info = await setScene(place);
      await page.waitForTimeout(700);
      for (let look = 0; look < LOOKS.length; look++) {
        const m = await measure(look);
        await page.waitForTimeout(350);
        const file = "bodycolor_" + place[0] + "_" + LOOKS[look] + "_" + TAG + ".png";
        await page.screenshot({ path: path.join(OUT_DIR, file), type: "png" });
        console.log([info.biome, LOOKS[look], m.player.median + " / " + m.player.p90 + " / " + m.player.max, m.swing.median + " / " + m.swing.p90,
          m.enemyBody.median + " / " + m.enemyBody.p90, m.windup.median + " / " + m.windup.p90 + " / " + m.windup.max + " / " + m.windup.area, m.strike.p90 + " / " + m.strike.max, m.floor].join(" | "));
      }
    }
    console.log("페이지 오류 " + errors.length + "건");
    for (const error of errors) console.log("  " + error);
  } finally {
    await browser.close();
    await server.close();
  }
}

main();
