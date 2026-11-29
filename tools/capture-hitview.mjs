// ─────────────────────────────────────────────
// 판정 보기의 화면(게임 코드가 아닙니다. 2026-11-29. F단계)
//
//   node tools/capture-hitview.mjs [꼬리표]   → docs/style/compare/hitview_<장면>_<꼬리표>.png
//
// 개발자 모드의 "판정 보기"(src/hitview.js)를 켠 채 장면을 놓고 찍습니다. 무채색 선이 몸 반지름(원)과 공격 범위(부채꼴, 띠)입니다.
//   mobs        탑 11층: 휘두르기를 예고하는 근접 몹, 돌진을 예고하는 돌진 몹, 투사체를 예고하는 사수, 서 있는 침식술사, 검사의 휘두르기
//   elite       근접 엘리트(휘두르기 예고)와 돌진 엘리트(돌진 예고): 몸과 범위가 커진 것
//   boss_claw   용의 할퀴기 예고 / boss_charge 돌진 예고 / boss_tail 꼬리가 쓸고 지나가는 순간 / boss_sweep 2페이즈의 휘쓸기 브레스가 도는 순간
// 몹의 예고는 도구가 상태를 직접 맞추고(게임을 멈춘 채), 용은 게임의 패턴을 실제로 돌리다가 그 순간에 멈춥니다.
// 선이 남는 시간(hitView.hold)은 찍는 동안만 길게 둡니다. 판정 보기의 겉모습(CONFIG.hitView)을 고치면 다시 찍습니다
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const TAG = process.argv[2] || "v1";
const PORT = 5197;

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
    await page.waitForTimeout(600);
    const shoot = async function (name) {
      const file = "hitview_" + name + "_" + TAG + ".png";
      await page.screenshot({ path: path.join(OUT_DIR, file), type: "png" });
      console.log("저장:", path.relative(ROOT, path.join(OUT_DIR, file)));
    };
    await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      const { startRun } = await import("/src/run.js");
      const { setHitView } = await import("/src/hitview.js");
      const { debugPetsOff } = await import("/src/pet.js");
      CONFIG.hitView.hold = 999;   // 찍는 동안에는 공격 범위의 선을 지우지 않습니다
      CONFIG.rooms.eliteRelicChance = 0;
      debugPetsOff(true);
      startRun("sword");
      setHitView(true);
    });
    await page.waitForTimeout(1500);

    // 몹을 놓고 예고 상태로 맞춥니다(게임의 예고와 같은 값: 상태, 공격, 방향, 바닥 표시, 몸의 빛)
    const scene = function (list, swing) {
      return page.evaluate(async function (args) {
        const { CONFIG } = await import("/src/config.js");
        const { game, enemies, room } = await import("/src/state.js");
        const { startFloor } = await import("/src/floor.js");
        const { removeEnemy, spawnMob, spawnElite, poseSignal } = await import("/src/enemy.js");
        const { player } = await import("/src/player.js");
        const { attack } = await import("/src/combat.js");
        const { setHitView } = await import("/src/hitview.js");
        setHitView(false);   // 앞 장면의 선을 지우고 다시 켭니다
        setHitView(true);
        game.paused = false;
        game.floor = 11;
        startFloor("normal");
        while (enemies.length > 0) removeEnemy(enemies[0]);
        room.pillars.length = 0;
        player.position.set(0, 0, 3.5);
        player.rotation.y = Math.PI;   // 위(몹 쪽)를 봅니다
        for (const item of args.list) {
          const at = { x: item.x, y: 0, z: item.z };
          const e = item.elite ? spawnElite(item.kind, item.traits || [], at) : spawnMob(item.kind, at);
          const dx = player.position.x - e.group.position.x;
          const dz = player.position.z - e.group.position.z;
          const dist = Math.hypot(dx, dz);
          e.group.rotation.y = Math.atan2(dx, dz);
          if (!item.attack) continue;
          e.state = "windup";
          e.attack = item.attack;
          e.lungeDir.set(dx / dist, 0, dz / dist);
          e.marks[item.attack].visible = true;
          e.marks[item.attack].material.opacity = 0.15 + 0.4 * 0.6;
          poseSignal(e, "windup", 0.9);   // 예고의 몸빛: 침식 균열과 보라 림 라이트(enemylook.js)
          e.body.scale.setScalar(1.18);
        }
        game.buffs.invuln = 999;
        if (args.swing) attack();   // 검사의 휘두르기(닿는 적이 없는 자리라 아무도 맞지 않습니다)
        game.paused = true;
      }, { list: list, swing: swing });
    };
    await scene([
      { kind: "melee", x: -1.2, z: 2.3, attack: "melee" },
      { kind: "lunger", x: 6.5, z: 0.5, attack: "lunge" },
      { kind: "shooter", x: -8, z: -3.5, attack: "projectile" },
      { kind: "eroder", x: 5, z: -6 },
    ], true);
    await page.waitForTimeout(900);
    await shoot("mobs");
    await scene([
      { kind: "melee", elite: true, traits: ["swift"], x: -1.6, z: 1.9, attack: "melee" },
      { kind: "lunger", elite: true, traits: ["trail"], x: 7, z: -1.5, attack: "lunge" },
      { kind: "melee", x: 3.4, z: 5.2 },   // 크기를 견줄 일반 근접 몹
    ], false);
    await page.waitForTimeout(900);
    await shoot("elite");

    // 용: 게임의 패턴을 돌리다가 정한 순간에 멈춥니다
    await page.evaluate(async function () {
      const { game } = await import("/src/state.js");
      const { skipTower, startBoss } = await import("/src/run.js");
      game.paused = false;
      startBoss();
    });
    await page.waitForTimeout(2500);
    const bossShot = function (pattern, opts) {
      return page.evaluate(async function (args) {
        const { game, enemies, room } = await import("/src/state.js");
        const { player } = await import("/src/player.js");
        const { forceBossPattern } = await import("/src/boss.js");
        const { clearErosion } = await import("/src/erosion.js");
        const { setHitView } = await import("/src/hitview.js");
        const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
        const boss = enemies.find(function (x) { return x.kind === "boss"; });
        setHitView(false);
        setHitView(true);
        clearErosion();
        game.paused = false;
        game.time = 900;
        game.buffs.invuln = 999;
        boss.phase = args.phase || 1;
        boss.hp = boss.phase === 2 ? boss.maxHp * 0.4 : boss.maxHp;
        boss.erodeClock = 999;
        boss.group.position.set(0, 0, -4);
        boss.group.rotation.y = 0;   // 아래(+z)를 봅니다
        boss.knock.set(0, 0, 0);
        boss.state = "chase"; boss.gap = false; boss.thinkLeft = 999; boss.lastPattern = null; boss.stunPending = 0;
        player.position.set(args.px, 0, -4 + args.pz);
        forceBossPattern(args.pattern);
        // 정한 상태가 될 때까지(그리고 그 상태에서 조금 더) 기다렸다가 멈춥니다
        for (let i = 0; i < 400; i++) {
          if (boss.state === args.until) break;
          await wait(20);
        }
        await wait(args.extra || 0);
        game.paused = true;
        return { state: boss.state, attack: boss.attack, phase: boss.phase };
      }, Object.assign({ pattern: pattern }, opts));
    };
    console.log("할퀴기:", JSON.stringify(await bossShot("claw", { px: 1.5, pz: 4.2, until: "windup", extra: 150 })));
    await page.waitForTimeout(900);
    await shoot("boss_claw");
    console.log("돌진:", JSON.stringify(await bossShot("charge", { px: -3, pz: 9, until: "windup", extra: 200 })));
    await page.waitForTimeout(900);
    await shoot("boss_charge");
    console.log("꼬리:", JSON.stringify(await bossShot("tail", { px: 2.5, pz: -4, until: "tail", extra: 120 })));
    await page.waitForTimeout(900);
    await shoot("boss_tail");
    console.log("휘쓸기:", JSON.stringify(await bossShot("breath", { px: 0, pz: 8.5, phase: 2, until: "breath", extra: 500 })));
    await page.waitForTimeout(900);
    await shoot("boss_sweep");
    console.log("페이지 오류 " + errors.length + "건");
    for (const error of errors) console.log("  " + error);
  } finally {
    await browser.close();
    await server.close();
  }
}

main();
