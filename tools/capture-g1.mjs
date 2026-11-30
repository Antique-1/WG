// ─────────────────────────────────────────────
// G-1단계의 화면과 측정(게임 코드가 아닙니다. 2026-11-29)
//
//   node tools/capture-g1.mjs [rig | neon | boss | all] [꼬리표]   → docs/style/compare/g1_*_<꼬리표>.png
//
//   rig   시험용 막대 인형이 검사 자리에서 idle·attack을 트는 화면(가까이 당겨서. 외곽선과 림 라이트 포함), 판정 보기와 겹친 화면
//   neon  탑의 하늘색 구간의 방: 네온을 켜기 전·후의 화면, 그리고 밝기의 차례를 잽니다
//         재는 방법: 같은 장면을 "그것이 없을 때"와 "있을 때" 두 번 그려서, 달라진 픽셀만 모아 그 픽셀들의 상대 휘도(0 검정 ~ 1 흰색)를 셉니다.
//         네온, 적의 예고(바닥의 보라와 몸빛), 적이 실제로 공격하는 순간의 몸빛, 보상(금 구슬), 플레이어의 타격(흰 궤적), 점등(열린 문)을 같은 방법으로 재어 견줍니다
//   boss  보스 방의 후보(지금 모습, A, B, C)마다 2페이즈의 침식이 최대로 깔린 화면 둘(뒤쪽 벽 앞 / 앞 왼쪽 구석)
// 값을 고치면(env.neon, env.bossLooks, rim, 시험 인형) 다시 돌립니다
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const WHAT = process.argv[2] || "all";
const TAG = process.argv[3] || "v1";
const PORT = 5198;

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
    page.on("console", function (msg) { if (/모델|동작|팔레트/.test(msg.text())) console.log("  [콘솔 " + msg.type() + "] " + msg.text()); });
    await page.goto("http://localhost:" + PORT + "/", { waitUntil: "networkidle" });
    await page.waitForTimeout(800);
    const shoot = async function (name, clip) {
      const file = "g1_" + name + "_" + TAG + ".png";
      await page.screenshot({ path: path.join(OUT_DIR, file), type: "png", clip: clip });
      console.log("저장:", path.relative(ROOT, path.join(OUT_DIR, file)));
    };
    await page.addStyleTag({ content: "#devToggle, #devPanel { display: none !important; }" });   // 화면에 개발자 모드의 버튼이 찍히지 않게

    // 탑 1층(하늘색)의 빈 방을 만들고 멈춥니다. 문은 닫힌 채입니다
    const blueRoom = function (viewTiles) {
      return page.evaluate(async function (tiles) {
        const { CONFIG } = await import("/src/config.js");
        const { game, enemies, room } = await import("/src/state.js");
        const { startRun } = await import("/src/run.js");
        const { removeEnemy, poseSignal } = await import("/src/enemy.js");
        const { player } = await import("/src/player.js");
        const { changeViewTiles } = await import("/src/scene.js");
        const { repaintRoom } = await import("/src/room.js");
        const { debugPetsOff } = await import("/src/pet.js");
        const { setHitView } = await import("/src/hitview.js");
        CONFIG.rooms.eliteRelicChance = 0;
        debugPetsOff(true);
        setHitView(false);
        game.seed = 20261129;
        startRun("sword");
        await new Promise(function (r) { setTimeout(r, 1600); });   // 장소를 옮기는 연출이 끝날 때까지
        while (enemies.length > 0) removeEnemy(enemies[0]);
        game.paused = true;
        game.buffs.invuln = 999;
        CONFIG.camera.follow.viewTilesAcross = tiles;
        changeViewTiles(0);
        repaintRoom();
        player.position.set(0, 0, -room.halfH + 7.5);
        player.rotation.y = 0;
        return { halfW: room.halfW, halfH: room.halfH, doors: room.doors.map(function (d) { return d.x; }), biome: CONFIG.env.biome };
      }, viewTiles);
    };

    // ── 시험 모델 ──
    if (WHAT === "rig" || WHAT === "all") {
      console.log("방:", JSON.stringify(await blueRoom(8)));
      await page.waitForTimeout(500);
      const on = await page.evaluate(async function () {
        const { setPlayerModel, player, playerModelClip } = await import("/src/player.js");
        const { modelInfo } = await import("/src/models.js");
        const { game, room } = await import("/src/state.js");
        player.position.set(0, 0, 2);
        player.rotation.y = 0.5;   // 조금 돌려 세워 옆모습과 검이 같이 보이게
        const result = setPlayerModel(true);
        game.paused = false;       // 동작이 흐르게(몹이 없는 방입니다)
        return { result: result, info: modelInfo("testRig"), clip: playerModelClip(), pillars: room.pillars.length };
      });
      console.log("시험 모델:", JSON.stringify(on));
      await page.waitForTimeout(700);
      const state = function () {
        return page.evaluate(async function () {
          const { playerModelClip, player } = await import("/src/player.js");
          let outlines = 0, skinned = 0, bones = 0, rim = 0;
          player.traverse(function (o) {
            if (o.userData.isOutline) outlines += 1;
            if (o.isSkinnedMesh) skinned += 1;
            if (o.isBone) bones += 1;
            if (o.isMesh && o.material.customProgramCacheKey && o.material.customProgramCacheKey().split("|").indexOf("rim") >= 0) rim += 1;
          });
          return { clip: playerModelClip(), outlines: outlines, skinnedMeshes: skinned, bones: bones, rimMaterials: rim };
        });
      };
      console.log("서기:", JSON.stringify(await state()));
      await page.evaluate(async function () { const { game } = await import("/src/state.js"); game.paused = true; });
      await page.waitForTimeout(250);
      await shoot("rig_idle");
      // 공격: 휘두른 뒤 0.1초(동작의 3프레임쯤)에 멈춥니다
      const swing = await page.evaluate(async function () {
        const { game } = await import("/src/state.js");
        const { attack } = await import("/src/combat.js");
        const { playerModelClip } = await import("/src/player.js");
        const { setHitView } = await import("/src/hitview.js");
        const { CONFIG } = await import("/src/config.js");
        CONFIG.hitView.hold = 999;
        setHitView(true);
        game.paused = false;
        game.hitStop = 0;
        attack();
        const clip0 = playerModelClip();
        await new Promise(function (r) { setTimeout(r, 100); });
        game.paused = true;
        return { clipAtSwing: clip0, clipNow: playerModelClip() };
      });
      console.log("공격:", JSON.stringify(swing));
      await page.waitForTimeout(250);
      await shoot("rig_attack_hitview");
      await page.evaluate(async function () { const { setHitView } = await import("/src/hitview.js"); setHitView(false); });
      await page.waitForTimeout(200);
      await shoot("rig_attack");
      // 공격이 끝난 뒤에는 서기로 돌아오는지, 걸으면 무엇을 트는지(시험 인형에는 run이 없어 idle)
      const after = await page.evaluate(async function () {
        const { game } = await import("/src/state.js");
        const { playerModelClip, setPlayerModel, playerModelOn } = await import("/src/player.js");
        game.paused = false;
        await new Promise(function (r) { setTimeout(r, 700); });
        const back = playerModelClip();
        game.paused = true;
        setPlayerModel(false);
        return { afterAttack: back, off: !playerModelOn() };
      });
      console.log("공격 뒤:", JSON.stringify(after));
      // 게임의 기본 확대(가로 20타일)에서의 크기: 모델과 도형을 나란히 견줄 화면
      await page.evaluate(async function () {
        const { CONFIG } = await import("/src/config.js");
        const { changeViewTiles } = await import("/src/scene.js");
        const { repaintRoom } = await import("/src/room.js");
        const { setPlayerModel } = await import("/src/player.js");
        CONFIG.camera.follow.viewTilesAcross = 20;
        changeViewTiles(0);
        repaintRoom();
        setPlayerModel(true);
      });
      await page.waitForTimeout(400);
      await shoot("rig_gamezoom");
      await page.evaluate(async function () { const { setPlayerModel } = await import("/src/player.js"); setPlayerModel(false); });
    }

    // ── 환경 네온 ──
    if (WHAT === "neon" || WHAT === "all") {
      console.log("방:", JSON.stringify(await blueRoom(20)));
      await page.waitForTimeout(500);
      await shoot("neon_blue_off");
      await page.evaluate(async function () { const { setEnvNeon } = await import("/src/neon.js"); setEnvNeon(true); });
      await page.waitForTimeout(300);
      await shoot("neon_blue_on");

      const report = await page.evaluate(async function () {
        const { CONFIG } = await import("/src/config.js");
        const { game, enemies, room } = await import("/src/state.js");
        const { renderer } = await import("/src/scene.js");
        const { renderFrame } = await import("/src/postfx.js");
        const { setEnvNeon, updateNeon, neonInfo } = await import("/src/neon.js");
        const { spawnMob, removeEnemy, poseSignal } = await import("/src/enemy.js");
        const { makeDropDummy } = await import("/src/drop.js");
        const { scene } = await import("/src/scene.js");
        const { attack } = await import("/src/combat.js");
        const { updateSwingEffect, player } = await import("/src/player.js");
        const { openDoors } = await import("/src/room.js");
        const { updateLights } = await import("/src/lighting.js");
        const canvas = document.createElement("canvas");
        canvas.width = renderer.domElement.width;
        canvas.height = renderer.domElement.height;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        // 지금 장면을 한 번 그려 픽셀마다의 상대 휘도를 돌려줍니다
        const lin = new Float32Array(256);
        for (let i = 0; i < 256; i++) { const c = i / 255; lin[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
        const grab = function () {
          renderFrame();
          ctx.drawImage(renderer.domElement, 0, 0);
          const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          const lum = new Float32Array(canvas.width * canvas.height);
          for (let i = 0; i < lum.length; i++) lum[i] = 0.2126 * lin[data[i * 4]] + 0.7152 * lin[data[i * 4 + 1]] + 0.0722 * lin[data[i * 4 + 2]];
          return lum;
        };
        // before와 after에서 달라진 픽셀(휘도가 0.01 넘게 달라진 곳)의 after 휘도를 모아 셉니다
        const diff = function (before, after) {
          const list = [];
          for (let i = 0; i < after.length; i++) if (Math.abs(after[i] - before[i]) > 0.01) list.push(after[i]);
          list.sort(function (a, b) { return a - b; });
          const pick = function (q) { return list.length ? list[Math.min(list.length - 1, Math.floor(list.length * q))] : 0; };
          const mean = list.reduce(function (s, v) { return s + v; }, 0) / Math.max(1, list.length);
          const round = function (v) { return Math.round(v * 1000) / 1000; };
          return { area: Math.round(list.length / after.length * 100000) / 1000, mean: round(mean), median: round(pick(0.5)), p90: round(pick(0.9)), max: round(pick(1)) };
        };
        const out = {};
        // 화로의 불빛이 흔들리지 않게 시간을 멈춘 채 잽니다(게임은 이미 멈춰 있고, 흔들림은 한 프레임 안에서는 같습니다)
        setEnvNeon(false); updateNeon();
        const base = grab();
        const sorted = Array.from(base).sort(function (a, b) { return a - b; });
        out["바닥과 벽(화면 전체. 네온을 켜기 전)"] = { area: 100, mean: Math.round(sorted.reduce(function (s, v) { return s + v; }, 0) / sorted.length * 1000) / 1000,
          median: Math.round(sorted[Math.floor(sorted.length / 2)] * 1000) / 1000, p90: Math.round(sorted[Math.floor(sorted.length * 0.9)] * 1000) / 1000, max: Math.round(sorted[sorted.length - 1] * 1000) / 1000 };
        setEnvNeon(true); updateNeon();
        const withNeon = grab();
        out["환경 네온(벽 윗선 + 문틀 + 띠의 홈)"] = diff(base, withNeon);
        out.neon = neonInfo();

        // 견줄 신호들: 네온을 켠 장면 위에 하나씩 놓고 잽니다
        const at = { x: player.position.x + 3.5, y: 0, z: player.position.z + 2.5 };
        const mob = spawnMob("melee", at);
        mob.group.rotation.y = Math.PI;
        const plain = grab();
        mob.state = "windup"; mob.attack = "melee";
        mob.marks.melee.visible = true;
        mob.marks.melee.material.opacity = 0.15 + 0.4 * 0.6;
        poseSignal(mob, "windup", 0.9);   // 예고의 몸빛: 침식 균열과 보라 림 라이트(enemylook.js)
        out["적의 예고(바닥의 보라 부채꼴 + 몸빛. 근접 몹)"] = diff(plain, grab());
        mob.marks.melee.visible = false;
        poseSignal(mob, "strike", 1);   // 예고의 몸빛: 침식 균열과 보라 림 라이트(enemylook.js)
        out["적이 공격하는 순간의 몸빛(밝은 보라)"] = diff(plain, grab());
        removeEnemy(mob);

        const empty = grab();
        const orbs = [];
        ["small", "mid", "big"].forEach(function (id, i) {
          const orb = makeDropDummy(id);
          orb.position.set(player.position.x - 3 - i * 1.4, 0.5, player.position.z + 2.5);
          scene.add(orb);
          orbs.push(orb);
        });
        out["보상(경험치 구슬 셋. 금)"] = diff(empty, grab());
        for (const orb of orbs) scene.remove(orb);

        const still = grab();
        attack();
        updateSwingEffect(0);
        out["플레이어의 타격(흰 궤적. 막 휘두른 순간)"] = diff(still, grab());
        updateSwingEffect(1);

        const closed = grab();
        openDoors(true);
        updateLights(0, player.position);
        out["점등(열린 문의 테두리와 문 앞 빛, 화로. 다 켜진 뒤)"] = diff(closed, grab());
        return out;
      });
      for (const key in report) console.log("  " + key + ": " + JSON.stringify(report[key]));
      await page.waitForTimeout(300);
      // 신호들과 같이 놓인 화면: 예고 중인 근접 몹, 구슬, 열린 문
      await page.evaluate(async function () {
        const { CONFIG } = await import("/src/config.js");
        const { spawnMob, poseSignal } = await import("/src/enemy.js");
        const { makeDropDummy } = await import("/src/drop.js");
        const { scene } = await import("/src/scene.js");
        const { player } = await import("/src/player.js");
        const mob = spawnMob("melee", { x: player.position.x + 3.5, y: 0, z: player.position.z + 2.5 });
        mob.group.rotation.y = Math.PI;
        mob.state = "windup"; mob.attack = "melee";
        mob.marks.melee.visible = true;
        mob.marks.melee.material.opacity = 0.39;
        poseSignal(mob, "windup", 0.9);   // 예고의 몸빛: 침식 균열과 보라 림 라이트(enemylook.js)
        ["small", "mid", "big"].forEach(function (id, i) {
          const orb = makeDropDummy(id);
          orb.position.set(player.position.x - 3 - i * 1.4, 0.5, player.position.z + 2.5);
          scene.add(orb);
          window.__g1orbs = (window.__g1orbs || []).concat([orb]);
        });
      });
      await page.waitForTimeout(300);
      await shoot("neon_blue_on_signals");
      await page.evaluate(async function () {
        const { setEnvNeon } = await import("/src/neon.js");
        const { scene } = await import("/src/scene.js");
        setEnvNeon(false);
        for (const orb of window.__g1orbs || []) scene.remove(orb);
      });
      await page.waitForTimeout(300);
      await shoot("neon_blue_off_signals");
    }

    // ── 보스 방의 후보 ──
    if (WHAT === "boss" || WHAT === "all") {
      await page.evaluate(async function () {
        const { CONFIG } = await import("/src/config.js");
        const { game } = await import("/src/state.js");
        const { startRun, startBoss } = await import("/src/run.js");
        const { debugPetsOff } = await import("/src/pet.js");
        const { changeViewTiles } = await import("/src/scene.js");
        CONFIG.camera.follow.viewTilesAcross = 20;
        changeViewTiles(0);
        debugPetsOff(true);
        game.paused = false;
        if (game.phase !== "farming") startRun("sword");
        await new Promise(function (r) { setTimeout(r, 1500); });
        game.paused = false;
        startBoss();
      });
      await page.waitForTimeout(2600);
      const setup = await page.evaluate(async function () {
        const { game, enemies, room } = await import("/src/state.js");
        const { setBossHalf, fillBossErosion } = await import("/src/boss.js");
        const { erodedRatio } = await import("/src/erosion.js");
        const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
        game.paused = false;
        game.time = 900;
        game.buffs.invuln = 999;
        setBossHalf();
        await wait(2600);   // 포효가 끝나 2페이즈가 될 때까지
        fillBossErosion();
        await wait(400);
        const boss = enemies.find(function (e) { return e.kind === "boss"; });
        await wait(1800);   // 포효의 빛이 가라앉을 때까지
        boss.group.position.set(9, 0, -4);   // 화면 한가운데를 가리지 않게 옆으로
        boss.group.rotation.y = 0;
        game.paused = true;
        return { phase: game.bossPhase, eroded: Math.round(erodedRatio() * 100), halfW: room.halfW, halfH: room.halfH };
      });
      console.log("보스 방:", JSON.stringify(setup));
      const views = [["back", 0, -12], ["corner", -16, 10]];
      for (let look = 0; look <= 3; look++) {
        const name = await page.evaluate(async function (index) {
          const { setBossLook, bossLookName } = await import("/src/neon.js");
          setBossLook(index);
          return bossLookName();
        }, look);
        for (const view of views) {
          await page.evaluate(async function (v) {
            const { player } = await import("/src/player.js");
            player.position.set(v[1], 0, v[2]);
            player.rotation.y = Math.PI;
          }, view);
          await page.waitForTimeout(900);   // 카메라가 따라와 멈출 때까지
          await shoot("boss_look" + look + "_" + view[0]);
        }
        console.log("  후보 " + look + ": " + name);
      }
      await page.evaluate(async function () { const { setBossLook } = await import("/src/neon.js"); setBossLook(0); });
    }
    console.log("페이지 오류 " + errors.length + "건");
    for (const error of errors) console.log("  " + error);
  } finally {
    await browser.close();
    await server.close();
  }
}

main();
