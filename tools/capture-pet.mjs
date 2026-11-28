// ─────────────────────────────────────────────
// 그림자 펫의 화면(게임 코드가 아닙니다. 2026-11-28. D-2단계)
//
//   node tools/capture-pet.mjs [꼬리표]
//     → docs/style/compare/pet_<장면>_<곳>_<꼬리표>.png   장면 셋 × 곳 다섯(네 바이옴 1, 6, 11, 16층과 보스 방)
//       docs/style/compare/pet_sheet_<꼬리표>.png          전부를 가운데만 잘라 한 장에(줄 = 장면, 칸 = 곳)
//
// 장면(게임을 멈춘 채 놓습니다. 펫은 게임의 펫 그대로이고 자리만 도구가 잡습니다. 빛은 allyfx.js의 함수를 그대로 씁니다)
//   one    펫 한 마리: 캐릭터 뒤를 따라다니는 모습. 앞에는 휘두르기를 예고하는 근접 몹(보라 부채꼴)
//   three  펫 세 마리(소환 세트 3개라 1.5배): 예고 중인 몹을 때리는 순간(움츠린 펫, 빛 줄기), 그 몹 위의 표식,
//          옆에서 터지는 세트 6개의 폭발(고리), 캐릭터 둘레의 대신 맞기(고리)
//   blades 펫 세 마리 + 마법 칼날 세트 6개(칼날 아홉 개): 예고 중인 근접 몹 둘과 돌진 몹의 보라 표시가 보이는지
// 보스 방에서는 몹 대신 할퀴기를 예고하는 용입니다.
// 펫의 겉모습(CONFIG.pet)이나 플레이어 편 색을 고치면 다시 찍습니다
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const TAG = process.argv[2] || "v1";
const PORT = 5194;
const PLACES = [
  { id: "1", floor: 1, name: "하늘색(1 ~ 5층)" }, { id: "6", floor: 6, name: "청록(6 ~ 10층)" },
  { id: "11", floor: 11, name: "초록(11 ~ 15층)" }, { id: "16", floor: 16, name: "황록(16 ~ 20층)" },
  { id: "boss", floor: 0, name: "보스 방(용의 할퀴기 예고)" },
];
const SCENES = [
  { id: "one", name: "펫 한 마리(따라다님)" },
  { id: "three", name: "펫 세 마리 · 공격, 표식, 세트 6개의 폭발, 대신 맞기" },
  { id: "blades", name: "펫 세 마리 + 마법 칼날 세트 6개" },
];
const CROP = { x: 480, y: 170, w: 960, h: 640 };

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
    await page.evaluate(async function () {
      const { startRun } = await import("/src/run.js");
      startRun("sword");
    });
    await page.waitForTimeout(1500);

    // 기둥이 장면을 가리지 않는 판의 시드(capture-ally.mjs와 같은 방법)
    const seed = await page.evaluate(async function (floors) {
      const { game, room } = await import("/src/state.js");
      const { startFloor } = await import("/src/floor.js");
      const spots = [[0, 1.5, 3.4], [4.6, 1, 3.2], [-3.2, 1, 3.0], [0, 5.5, 2.4], [3.5, -2.5, 2.4]];
      let best = 1;
      let bestHits = 99;
      for (let s = 1; s <= 300; s++) {
        game.seed = s;
        let hits = 0;
        for (const floor of floors) {
          game.paused = false;
          game.floor = floor;
          startFloor("normal");
          hits += room.pillars.filter(function (q) { return spots.some(function (p) { return Math.hypot(q.x - p[0], q.z - p[1]) < p[2] + q.r; }); }).length;
        }
        if (hits < bestHits) { bestHits = hits; best = s; }
        if (hits === 0) break;
      }
      game.seed = best;
      return best;
    }, PLACES.filter(function (p) { return p.floor > 0; }).map(function (p) { return p.floor; }));
    console.log("판의 시드:", seed);

    // 장면 하나를 놓습니다
    const place = async function (where, scene) {
      // 1) 방과 퍼크: 게임을 잠깐 흘려 펫이 나오게 합니다
      await page.evaluate(async function (arg) {
        const { game, enemies, room } = await import("/src/state.js");
        const { startFloor } = await import("/src/floor.js");
        const { startBoss } = await import("/src/run.js");
        const { removeEnemy, spawnMob } = await import("/src/enemy.js");
        const { perkById } = await import("/src/perk.js");
        const { player } = await import("/src/player.js");
        const { clearMagic } = await import("/src/magic.js");
        const fx = await import("/src/allyfx.js");
        const props = window.__petProps || (window.__petProps = { blades: [] });
        while (props.blades.length > 0) fx.removeBlade(props.blades.pop(), false);
        clearMagic();
        fx.freezeAllyFx(false);
        game.paused = false;
        game.relics = {};
        game.perks = {};
        const give = function (id, rarity, picks) {
          const perk = perkById(id);
          const each = [];
          for (let i = 0; i < picks; i++) each.push(rarity);
          game.perks[id] = { rarity: rarity, total: perk.values[rarity] * picks, picks: picks, each: each };
        };
        give("shadowPet", 1, 1);
        if (arg.scene !== "one") {
          give("pack", 0, 2);       // 세 마리
          give("petMark", 0, 1);    // 소환 4개 → 세트 3개(크기 1.5배)
          give("petGuard", 0, 1);
        }
        if (arg.where === "boss") {
          if (game.phase !== "boss") startBoss();
          const boss = enemies.find(function (e) { return e.kind === "boss"; });
          // 용은 왼쪽 위, 캐릭터는 오른쪽 아래에: 한가운데에 세우면 용이 화면 위쪽의 시계에 가려집니다
          boss.group.position.set(-5, 0, -3);
          boss.group.rotation.y = Math.atan2(5.5, 5);
          boss.state = "chase"; boss.thinkLeft = 999; boss.gap = false;
        } else {
          game.floor = arg.floor;
          startFloor("normal");
          while (enemies.length > 0) removeEnemy(enemies[0]);
          const still = function (e) { e.type = Object.assign({}, e.type, { speed: 0 }); e.cool.projectile = 999; e.cool.erode = 999; e.hp = 99999; e.maxHp = 99999; return e; };
          window.__petMobs = { main: still(spawnMob("melee", { x: 0, y: 0, z: 0.4 })) };
          if (arg.scene !== "one") {
            window.__petMobs.left = still(spawnMob("melee", { x: -3.0, y: 0, z: 1.2 }));
            window.__petMobs.right = still(spawnMob("lunger", { x: 3.6, y: 0, z: -2.4 }));
          }
        }
        if (arg.where === "boss") player.position.set(0.5, 0, 2);
        else player.position.set(0, 0, 3.2);
        player.rotation.y = Math.PI;
        game.buffs.invuln = 999;
        game.time = 400;
      }, { where: where.id, floor: where.floor, scene: scene.id });
      await page.waitForTimeout(350);

      // 2) 멈추고 자리를 잡습니다: 몹의 예고, 펫의 자리, 빛
      await page.evaluate(async function (arg) {
        const { game, enemies } = await import("/src/state.js");
        const { CONFIG } = await import("/src/config.js");
        const { player } = await import("/src/player.js");
        const { debugPosePets } = await import("/src/pet.js");
        const fx = await import("/src/allyfx.js");
        game.paused = true;
        fx.clearAllyFx();
        fx.freezeAllyFx(true);
        const windup = function (e, key) {
          e.group.rotation.y = Math.atan2(player.position.x - e.group.position.x, player.position.z - e.group.position.z);
          e.state = "windup"; e.attack = key;
          e.marks[key].visible = true;
          e.marks[key].material.opacity = 0.15 + 0.4 * 0.6;
          e.mat.emissive.set(CONFIG.colors.danger);
          e.mat.emissiveIntensity = 0.9;
          e.body.scale.setScalar(1.18);
        };
        let tx = 0, tz = 0.4, tr = 0.5, ty = 0.8;   // 펫이 때리는 대상의 자리와 몸 반지름, 빛 줄기의 높이
        if (arg.where === "boss") {
          const boss = enemies.find(function (e) { return e.kind === "boss"; });
          boss.state = "windup"; boss.attack = "claw";
          boss.bossMarks.claw.visible = true;
          boss.bossMarks.claw.material.opacity = 0.15 + 0.4 * 0.6;
          for (const mat of boss.bodyMats) { mat.emissive.set(CONFIG.colors.danger); mat.emissiveIntensity = 0.7; }
          tx = boss.group.position.x; tz = boss.group.position.z; tr = boss.radius; ty = 1.0;
          if (arg.scene !== "one") boss.markLeft = 3;
        } else {
          const mobs = window.__petMobs;
          windup(mobs.main, "melee");
          if (mobs.left) windup(mobs.left, "melee");
          if (mobs.right) windup(mobs.right, "lunge");
          if (arg.scene !== "one") mobs.main.markLeft = 3;
        }
        // 표식의 표시는 게임이 흐를 때 붙으므로 여기서는 직접 켭니다
        for (const e of enemies) {
          if (!(e.markLeft > 0)) continue;
          if (!e.markIcon) {
            e.markIcon = fx.createMarkIcon(CONFIG.pet.markSize * (1 + e.radius * 0.5), CONFIG.pet.markLine);
            e.markIcon.position.y = e.type.size[1] + CONFIG.pet.markHeight;
            e.group.add(e.markIcon);
          }
          e.markIcon.visible = true;
          e.markIcon.rotation.y = 0.6 - e.group.rotation.y;
        }
        const px = player.position.x, pz = player.position.z;
        // 대상에서 캐릭터 쪽(u)과 그 옆쪽(v). 자리는 이 둘로 잡습니다(용처럼 대상이 비스듬히 있어도 같은 구도가 되게)
        const ul = Math.hypot(px - tx, pz - tz);
        const ux = (px - tx) / ul, uz = (pz - tz) / ul;
        const vx = uz, vz = -ux;
        const at = function (a, b) { return { x: tx + ux * a + vx * b, z: tz + uz * a + vz * b }; };
        const facing = function (p) { return Math.atan2(tx - p.x, tz - p.z); };
        if (arg.scene === "one") {
          debugPosePets([{ x: px + 0.9, z: pz + 1.3, yaw: Math.atan2(tx - px, tz - pz) }]);
        } else {
          // 세 마리: 하나는 움츠려 때리는 순간(대상의 앞), 하나는 물러난 자리, 하나는 다른 쪽에서 달려드는 중
          const d = tr + 0.75;
          const a = at(d * 0.85, -d * 0.55);
          const b = at(d * 0.6 + 0.6, d * 0.9 + 1.0);
          const c = at(0.2, -d - 1.4);
          debugPosePets([
            { x: a.x, z: a.z, yaw: facing(a), squash: 0.72 },
            { x: b.x, z: b.z, yaw: facing(b) },
            { x: c.x, z: c.z, yaw: facing(c) },
          ]);
          if (arg.scene === "three") {
            const s = at(tr * 0.8, -tr * 0.35);
            fx.slashFx(s.x, ty, s.z, facing(a) + 0.9, CONFIG.pet.slash * 1.5, 1);
            const blast = CONFIG.base.families.summon.tiers[1];
            const k = at(-0.6, tr + 3.6);
            fx.ringFx(k.x, k.z, blast.petBlastRadius, 1);                          // 세트 6개의 폭발
            fx.ringFx(px, pz, CONFIG.pet.guardRing, 1);                            // 대신 맞기
          } else {
            // 마법 칼날 세트 6개: 칼날 셋씩 세 번(아홉 개)
            const props = window.__petProps;
            const near = [at(tr * 0.7, 0), at(tr * 0.8, -1.5), at(tr * 0.8, 1.5)];
            const targets = arg.where === "boss" ? near.map(function (p) { return [p.x, p.z]; }) : [[0, 0.4], [-3.0, 1.2], [3.6, -2.4]];
            let n = 0;
            for (const target of targets) {
              for (let i = 0; i < 3; i++) {
                const sx = px + (i - 1) * 0.9;
                const sz = pz + 0.6;
                const u = 0.25 + 0.22 * ((n + i) % 3);
                const b = fx.createBlade();
                b.position.set(sx + (target[0] - sx) * u, CONFIG.perkFx.blade.height, sz + (target[1] - sz) * u);
                b.rotation.y = Math.atan2(target[0] - sx, target[1] - sz);
                fx.setBladeTrail(b, 1.2);
                props.blades.push(b);
              }
              n += 1;
            }
          }
        }
      }, { where: where.id, scene: scene.id });
      await page.waitForTimeout(700);
    };

    const shots = {};
    for (const where of PLACES) {
      for (const scene of SCENES) {
        await place(where, scene);
        const file = "pet_" + scene.id + "_" + where.id + "_" + TAG + ".png";
        await page.screenshot({ path: path.join(OUT_DIR, file), type: "png" });
        console.log("저장:", path.relative(ROOT, path.join(OUT_DIR, file)));
        shots[scene.id + ":" + where.id] = file;
      }
    }

    const view = await context.newPage();
    await view.setViewportSize({ width: 2460, height: 100 });
    const scale = 0.5;
    let html = "<body style='margin:0;padding:16px;background:#0d0f12;color:#e9edf2;font:16px sans-serif'>" +
      "<div style='padding:0 0 10px;font-weight:700'>그림자 펫(" + TAG + "): 몸은 어둡고 눈과 몸 둘레의 선만 민트로 빛납니다. 보라 = 몹과 용의 공격 예고</div>";
    for (const scene of SCENES) {
      html += "<div style='padding:10px 0 6px;font-weight:700'>" + scene.name + "</div><div style='display:grid;grid-template-columns:repeat(" + PLACES.length + ", " + Math.round(CROP.w * scale) + "px);gap:8px'>";
      for (const where of PLACES) {
        const data = readFileSync(path.join(OUT_DIR, shots[scene.id + ":" + where.id])).toString("base64");
        html += "<div><div style='padding:0 0 4px;font-size:13px;color:#8d97a5'>" + where.name + "</div>" +
          "<div style='width:" + Math.round(CROP.w * scale) + "px;height:" + Math.round(CROP.h * scale) + "px;overflow:hidden;position:relative'><img style='position:absolute;left:" + Math.round(-CROP.x * scale) +
          "px;top:" + Math.round(-CROP.y * scale) + "px;width:" + Math.round(1920 * scale) + "px' src='data:image/png;base64," + data + "'></div></div>";
      }
      html += "</div>";
    }
    await view.setContent(html + "</body>");
    await view.waitForTimeout(400);
    await view.screenshot({ path: path.join(OUT_DIR, "pet_sheet_" + TAG + ".png"), type: "png", fullPage: true });
    console.log("저장:", path.relative(ROOT, path.join(OUT_DIR, "pet_sheet_" + TAG + ".png")));
    console.log("페이지 오류 " + errors.length + "건");
    for (const error of errors) console.log("  " + error);
  } finally {
    await browser.close();
    await server.close();
  }
}

main();
