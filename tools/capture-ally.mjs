// ─────────────────────────────────────────────
// 플레이어 편 색 후보의 비교 화면(게임 코드가 아닙니다. 2026-11-28. D-1단계)
//
//   node tools/capture-ally.mjs [꼬리표]
//     → docs/style/compare/ally_<후보>_<층>_<꼬리표>.png   후보마다 탑의 두 바이옴(1, 11층. 2026-12-04부터. 그전에는 네 바이옴 1, 6, 11, 16층)의 화면
//       docs/style/compare/ally_sheet_<꼬리표>.png          후보(줄) × 바이옴(칸)을 가운데만 잘라 한 장에
//       docs/style/compare/ally_set6_<꼬리표>.png           마법 칼날 세트 6개(칼날 3개 + 관통)일 때의 화면: 몹의 보라 예고가 묻히는지(기본 후보, 네 바이옴)
//
// 같은 장면을 후보 색(CONFIG.colors.allyVariants)마다, 바이옴마다 놓고 찍습니다. 게임을 멈춘 채 겉모습만 놓습니다(allyfx.js의 함수를 그대로 씁니다).
//   캐릭터의 위: 휘두르기를 예고하는 근접 몹(보라 부채꼴)과 그 몹으로 날아가는 마법 칼날 셋(빛 줄기)
//   왼쪽: 몹 셋을 잇는 연쇄 번개 / 오른쪽: 터지기 직전의 균열(금과 범위 고리) / 아래: 질주 베기의 궤적
//   왼쪽 멀리: 투사체를 예고하는 사수(보라 띠) / 오른쪽 위: 예고 중인 침식 칸과 침식된 칸
// 세트 6개 장면은 칼날 아홉 개(세 번 휘두른 것)를 한꺼번에 놓습니다: 실제 게임에서 화면에 같이 떠 있는 칼날은 보통 3 ~ 6개라 그보다 많은 경우입니다
// 후보의 색이나 마법의 겉모습(CONFIG.perkFx)을 고치면 다시 찍습니다
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const TAG = process.argv[2] || "v1";
const PORT = 5196;
const FLOORS = [{ floor: 1, name: "청록(1 ~ 10층)" }, { floor: 11, name: "초록(11 ~ 20층)" }];   // 2026-12-04: 탑의 구간이 넷(5층 단위)에서 둘(10층 단위)로 줄었습니다. 그전의 화면(v1 등)은 네 구간의 것입니다
const CROP = { x: 480, y: 190, w: 960, h: 640 };   // 한 장에 모을 때 잘라 내는 가운데 영역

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
    // 기둥이 장면을 가리지 않는 판의 시드를 고릅니다(기둥의 자리는 판의 시드와 층에서 나옵니다). 네 층 모두에서 장면의 자리(가운데와 그 좌우, 아래)가 비어 있는 첫 시드
    const seed = await page.evaluate(async function (floors) {
      const { game, room } = await import("/src/state.js");
      const { startFloor } = await import("/src/floor.js");
      const spots = [[0, 1.5, 3.2], [4.8, 1.4, 3.6], [-5.2, 0, 3.6], [-1.5, 5.6, 3.0], [2.5, -2, 2.6]];   // [x, z, 비워 둘 반지름]
      for (let s = 1; s <= 400; s++) {
        game.seed = s;
        let clear = true;
        for (const floor of floors) {
          game.paused = false;
          game.floor = floor;
          startFloor("normal");
          if (room.pillars.some(function (q) { return spots.some(function (p) { return Math.hypot(q.x - p[0], q.z - p[1]) < p[2] + q.r; }); })) { clear = false; break; }
        }
        if (clear) return s;
      }
      return game.seed;
    }, FLOORS.map(function (f) { return f.floor; }));
    console.log("판의 시드:", seed);
    const variants = await page.evaluate(async function () {
      const { CONFIG } = await import("/src/config.js");
      return Object.keys(CONFIG.colors.allyVariants).map(function (id) {
        const v = CONFIG.colors.allyVariants[id];
        return { id: id, name: v.name, hex: "#" + v.color.toString(16).padStart(6, "0"), base: id === CONFIG.colors.allyVariant };
      });
    });

    // 장면 하나를 놓습니다. mode: "all"(네 효과 전부) / "set6"(마법 칼날 세트 6개)
    const place = async function (floor, variant, mode) {
      await page.evaluate(async function (arg) {
        const { game, enemies } = await import("/src/state.js");
        const { startFloor } = await import("/src/floor.js");
        const { removeEnemy, spawnMob, poseSignal } = await import("/src/enemy.js");
        const { player } = await import("/src/player.js");
        const { CONFIG } = await import("/src/config.js");
        const { cellAt, erodeCells, warnCells, debugSetWarnAge } = await import("/src/erosion.js");
        const fx = await import("/src/allyfx.js");
        const { clearMagic } = await import("/src/magic.js");
        CONFIG.colors.allyVariant = arg.variant;
        game.paused = false;
        game.floor = arg.floor;
        startFloor("normal");
        while (enemies.length > 0) removeEnemy(enemies[0]);
        // 앞 장면에서 도구가 직접 놓은 칼날, 균열, 궤적을 치웁니다(게임의 magic.js가 모르는 것들이라 clearMagic만으로는 지워지지 않습니다)
        const props = window.__allyProps || (window.__allyProps = { blades: [], rifts: [], trails: [] });
        while (props.blades.length > 0) fx.removeBlade(props.blades.pop(), false);
        while (props.rifts.length > 0) fx.removeRift(props.rifts.pop());
        while (props.trails.length > 0) fx.releaseTrail(props.trails.pop());   // 사라지는 목록으로 넘긴 뒤 아래 clearMagic이 지웁니다
        clearMagic();
        fx.freezeAllyFx(true);
        player.position.set(0, 0, 3);
        player.rotation.y = Math.PI;
        const face = function (e) { e.group.rotation.y = Math.atan2(player.position.x - e.group.position.x, player.position.z - e.group.position.z); };
        const windup = function (e, key) {
          face(e);
          e.state = "windup";
          e.attack = key;
          e.marks[key].visible = true;
          e.marks[key].material.opacity = 0.15 + 0.4 * 0.6;
          poseSignal(e, "windup", 0.9);   // 예고의 몸빛: 침식 균열과 보라 림 라이트(enemylook.js)
          e.body.scale.setScalar(1.18);
        };
        const blade = function (x, z, yaw, trail) {
          const b = fx.createBlade();
          b.position.set(x, CONFIG.perkFx.blade.height, z);
          b.rotation.y = yaw;
          fx.setBladeTrail(b, trail);
          props.blades.push(b);
        };
        const cells = function (points) { return points.map(function (p) { return cellAt(p[0], p[1]); }).filter(function (c) { return c; }); };
        // 공통: 예고하는 근접 몹(캐릭터 위)과 사수(왼쪽 멀리), 침식 칸(오른쪽 위)
        const melee = spawnMob("melee", { x: 0, y: 0, z: 0.4 });
        windup(melee, "melee");
        windup(spawnMob("shooter", { x: -9, y: 0, z: -5 }), "projectile");
        warnCells(cells([[7, -5], [9, -5]]), "tool", Infinity);
        erodeCells(cells([[7, -7], [9, -7]]), "tool", Infinity);
        debugSetWarnAge(0.6);
        if (arg.mode === "all") {
          // 마법 칼날 셋: 캐릭터 뒤쪽에서 떠나 근접 몹으로 가는 중
          blade(-0.9, 2.2, Math.atan2(0.9, -1.8), 1.2);
          blade(0.2, 1.7, Math.atan2(-0.2, -1.3), 1.0);
          blade(1.0, 2.5, Math.atan2(-1.0, -2.1), 0.7);
          // 연쇄 번개: 왼쪽의 몹 셋을 차례로
          const a = spawnMob("lunger", { x: -4.5, y: 0, z: 2.5 });
          const b2 = spawnMob("melee", { x: -6.5, y: 0, z: 0 });
          const c = spawnMob("lunger", { x: -4, y: 0, z: -2.5 });
          for (const e of [a, b2, c]) face(e);
          fx.boltFx([{ x: -4.5, z: 2.5 }, { x: -6.5, z: 0 }, { x: -4, z: -2.5 }]);
          // 균열: 오른쪽. 터지기 직전(진행 0.8)
          face(spawnMob("eroder", { x: 5.5, y: 0, z: 1 }));
          const rift = fx.createRift(4.6, 1.6, 2.5);
          fx.setRiftProgress(rift, 0.8);
          props.rifts.push(rift);
          // 질주 베기의 궤적: 캐릭터의 아래쪽을 가로질러
          const trail = fx.createTrail(-3.5, 5.6);
          fx.moveTrail(trail, 0.6, 5.6);
          props.trails.push(trail);
        } else {
          // 세트 6개: 칼날 셋씩 세 번(아홉 개). 예고 중인 근접 몹 둘과 돌진 몹 하나의 보라 표시 위를 지나갑니다
          windup(spawnMob("melee", { x: -2.6, y: 0, z: 1.0 }), "melee");
          windup(spawnMob("lunger", { x: 3.5, y: 0, z: -2.5 }), "lunge");
          face(spawnMob("eroder", { x: 0, y: 0, z: -6 }));
          const volleys = [[0, 0.4], [-2.6, 1.0], [3.5, -2.5]];
          let n = 0;
          for (const target of volleys) {
            for (let i = 0; i < 3; i++) {
              const sx = player.position.x + (i - 1) * 0.9;
              const sz = player.position.z + 0.6;
              const u = 0.25 + 0.22 * ((n + i) % 3);   // 가는 길의 어디쯤인지
              const x = sx + (target[0] - sx) * u;
              const z = sz + (target[1] - sz) * u;
              blade(x, z, Math.atan2(target[0] - sx, target[1] - sz), 1.2);
            }
            n += 1;
          }
        }
        game.buffs.invuln = 999;
        game.paused = true;
      }, { floor: floor, variant: variant, mode: mode });
      await page.waitForTimeout(700);   // 카메라가 따라와 자리를 잡을 때까지
    };

    const shots = {};   // 후보 id → [{ file, label }]
    for (const variant of variants) {
      shots[variant.id] = [];
      for (const item of FLOORS) {
        await place(item.floor, variant.id, "all");
        const file = "ally_" + variant.id + "_" + item.floor + "_" + TAG + ".png";
        await page.screenshot({ path: path.join(OUT_DIR, file), type: "png" });
        console.log("저장:", path.relative(ROOT, path.join(OUT_DIR, file)));
        shots[variant.id].push({ file: file, label: item.name });
      }
    }
    const base = variants.find(function (v) { return v.base; }) || variants[0];
    const set6 = [];
    for (const item of FLOORS) {
      await place(item.floor, base.id, "set6");
      const file = "ally_set6_" + item.floor + "_" + TAG + ".png";
      await page.screenshot({ path: path.join(OUT_DIR, file), type: "png" });
      console.log("저장:", path.relative(ROOT, path.join(OUT_DIR, file)));
      set6.push({ file: file, label: item.name });
    }

    // 한 장으로 모읍니다(가운데만 잘라서)
    const view = await context.newPage();
    await view.setViewportSize({ width: 2000, height: 100 });
    const cell = function (shot, scale) {
      const data = readFileSync(path.join(OUT_DIR, shot.file)).toString("base64");
      const w = Math.round(CROP.w * scale);
      const h = Math.round(CROP.h * scale);
      return "<div><div style='padding:0 0 4px;font-size:13px;color:#8d97a5'>" + shot.label + "</div>" +
        "<div style='width:" + w + "px;height:" + h + "px;overflow:hidden;position:relative'><img style='position:absolute;left:" + Math.round(-CROP.x * scale) + "px;top:" + Math.round(-CROP.y * scale) +
        "px;width:" + Math.round(1920 * scale) + "px' src='data:image/png;base64," + data + "'></div></div>";
    };
    let html = "<body style='margin:0;padding:16px;background:#0d0f12;color:#e9edf2;font:16px sans-serif'>" +
      "<div style='padding:0 0 10px;font-weight:700'>플레이어 편 색 후보(" + TAG + "): 캐릭터 위 = 마법 칼날 셋과 근접 몹의 보라 예고 · 왼쪽 = 연쇄 번개 · 오른쪽 = 균열 · 아래 = 질주 베기의 궤적 · 왼쪽 멀리 = 사수의 예고 · 오른쪽 위 = 침식 칸</div>";
    for (const variant of variants) {
      html += "<div style='padding:10px 0 6px;font-weight:700'><span style='display:inline-block;width:14px;height:14px;background:" + variant.hex + ";margin-right:8px;vertical-align:-2px'></span>" +
        variant.name + " " + variant.hex + (variant.base ? " (지금의 기본값)" : "") + "</div><div style='display:grid;grid-template-columns:repeat(4, 480px);gap:8px'>";
      for (const shot of shots[variant.id]) html += cell(shot, 0.5);
      html += "</div>";
    }
    await view.setContent(html + "</body>");
    await view.waitForTimeout(400);
    await view.screenshot({ path: path.join(OUT_DIR, "ally_sheet_" + TAG + ".png"), type: "png", fullPage: true });
    console.log("저장:", path.relative(ROOT, path.join(OUT_DIR, "ally_sheet_" + TAG + ".png")));

    html = "<body style='margin:0;padding:16px;background:#0d0f12;color:#e9edf2;font:16px sans-serif'>" +
      "<div style='padding:0 0 10px;font-weight:700'>마법 칼날 세트 6개(" + TAG + " · " + base.name + " " + base.hex + "): 칼날 아홉 개(세 번 휘두른 것)가 예고 중인 근접 몹 둘(보라 부채꼴)과 돌진 몹(보라 띠) 위를 지나갑니다</div>" +
      "<div style='display:grid;grid-template-columns:repeat(2, 960px);gap:10px'>";
    for (const shot of set6) html += cell(shot, 1);
    await view.setContent(html + "</div></body>");
    await view.waitForTimeout(400);
    await view.screenshot({ path: path.join(OUT_DIR, "ally_set6_" + TAG + ".png"), type: "png", fullPage: true });
    console.log("저장:", path.relative(ROOT, path.join(OUT_DIR, "ally_set6_" + TAG + ".png")));

    console.log("페이지 오류 " + errors.length + "건");
    for (const error of errors) console.log("  " + error);
  } finally {
    await browser.close();
    await server.close();
  }
}

main();
