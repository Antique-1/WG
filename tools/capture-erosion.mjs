// ─────────────────────────────────────────────
// 바닥 칸 침식의 가독성 화면(게임 코드가 아닙니다. 2026-11-27. C-1단계)
//
//   node tools/capture-erosion.mjs [꼬리표]   → docs/style/compare/erosion_<바이옴>_<꼬리표>.png, erosion_sheet_<꼬리표>.png, erosion_crop_<꼬리표>.png
//
// 탑의 두 바이옴(1, 11층. 2026-12-04부터. 그전에는 네 바이옴 1, 6, 11, 16층)의 바닥 위에 같은 장면을 놓고 찍습니다. 침식 칸이 바닥 위에서 보이는지, 공격 예고와 헷갈리지 않는지 견주는 용도입니다.
//   캐릭터 왼쪽 위: 예고 중인 칸 셋(예고가 60% 지난 순간. 테두리가 켜진 박자)
//   캐릭터 오른쪽 위: 침식된 칸 셋
//   캐릭터 바로 위: 휘두르기를 예고하는 근접 몹(보라 부채꼴) / 왼쪽 멀리: 투사체를 예고하는 사수(보라 띠) / 오른쪽 멀리: 침식술사
// 게임을 멈춘 채 찍으므로(game.paused) 몹의 예고 표시는 도구가 직접 켭니다. 칸의 침식은 게임의 함수(erosion.js)를 그대로 씁니다.
// 침식 칸의 겉모습(CONFIG.erosion.look)이나 몹의 색을 고치면 다시 찍습니다
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const TAG = process.argv[2] || "v1";
const PORT = 5198;
const FLOORS = [{ floor: 1, name: "청록(1 ~ 10층)" }, { floor: 11, name: "초록(11 ~ 20층)" }];   // 2026-12-04: 탑의 구간이 넷(5층 단위)에서 둘(10층 단위)로 줄었습니다. 그전의 화면(v1 등)은 네 구간의 것입니다
const CROP = { x: 560, y: 260, w: 800, h: 560 };   // 한 장에 모을 때 잘라 내는 가운데 영역(칸과 예고가 모인 곳)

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
    // 시작 로비를 건너뛰고 탑 1층에서 시작합니다
    await page.evaluate(async function () {
      const { startRun } = await import("/src/run.js");
      startRun("sword");
    });
    await page.waitForTimeout(1500);

    const shots = [];
    for (const item of FLOORS) {
      await page.evaluate(async function (floor) {
        const { game, enemies } = await import("/src/state.js");
        const { startFloor } = await import("/src/floor.js");
        const { removeEnemy, spawnMob, poseSignal } = await import("/src/enemy.js");
        const { player } = await import("/src/player.js");
        const { CONFIG } = await import("/src/config.js");
        const { cellAt, erodeCells, warnCells, debugSetWarnAge } = await import("/src/erosion.js");
        game.paused = false;
        game.floor = floor;
        startFloor("normal");
        while (enemies.length > 0) removeEnemy(enemies[0]);
        player.position.set(0, 0, 3);
        player.rotation.y = Math.PI;   // 위(몹 쪽)를 봅니다
        const cellsAt = function (points) { return points.map(function (p) { return cellAt(p[0], p[1]); }).filter(function (c) { return c; }); };
        warnCells(cellsAt([[-7, 1], [-5, 1], [-7, -1]]), "tool", Infinity);
        erodeCells(cellsAt([[5, 1], [7, 1], [7, -1]]), "tool", Infinity);
        debugSetWarnAge(0.6);
        // 몹: 예고 중인 근접 몹(부채꼴), 예고 중인 사수(띠), 서 있는 침식술사
        const face = function (e) {
          const dx = player.position.x - e.group.position.x;
          const dz = player.position.z - e.group.position.z;
          e.group.rotation.y = Math.atan2(dx, dz);
        };
        const windup = function (e, key) {
          face(e);
          e.state = "windup";
          e.attack = key;
          e.marks[key].visible = true;
          e.marks[key].material.opacity = 0.15 + 0.4 * 0.6;
          poseSignal(e, "windup", 0.9);   // 예고의 몸빛: 침식 균열과 보라 림 라이트(enemylook.js)
          e.body.scale.setScalar(1.18);
        };
        windup(spawnMob("melee", { x: 0, y: 0, z: 0.2 }), "melee");
        windup(spawnMob("shooter", { x: -6, y: 0, z: -6 }), "projectile");
        face(spawnMob("eroder", { x: 7, y: 0, z: -6 }));
        game.buffs.invuln = 999;
        game.paused = true;
      }, item.floor);
      await page.waitForTimeout(700);   // 카메라가 따라와 자리를 잡을 때까지
      const info = await page.evaluate(async function () {
        const { CONFIG } = await import("/src/config.js");
        const b = CONFIG.env.biomes[CONFIG.env.biome];
        const hex = function (v) { return "#" + v.toString(16).padStart(6, "0"); };
        return CONFIG.env.biome + " · 바닥 " + hex(b.floor) + " · 빛 받은 바닥 " + hex(b.litColor);
      });
      const file = "erosion_" + item.floor + "_" + TAG + ".png";
      await page.screenshot({ path: path.join(OUT_DIR, file), type: "png" });
      console.log("저장:", path.relative(ROOT, path.join(OUT_DIR, file)));
      shots.push({ file: file, label: item.name + " · " + info });
    }

    // 넷을 두 칸씩 한 장으로, 그리고 가운데만 잘라서 한 장으로
    const view = await context.newPage();
    await view.setViewportSize({ width: 1960, height: 100 });
    const sheet = async function (name, cropped) {
      const width = cropped ? CROP.w : 960;
      let html = "<body style='margin:0;padding:16px;background:#0d0f12;color:#e9edf2;font:16px sans-serif'>" +
        "<div style='padding:0 0 10px;font-weight:700'>침식 칸 가독성(" + TAG + "): 왼쪽 위 = 예고 중인 칸 셋 · 오른쪽 위 = 침식된 칸 셋 · 캐릭터 위 = 근접 몹의 휘두르기 예고 · 왼쪽 멀리 = 사수의 투사체 예고 · 오른쪽 멀리 = 침식술사</div>" +
        "<div style='display:grid;grid-template-columns:" + width + "px " + width + "px;gap:12px'>";
      for (const shot of shots) {
        const data = readFileSync(path.join(OUT_DIR, shot.file)).toString("base64");
        const img = cropped
          ? "<div style='width:" + CROP.w + "px;height:" + CROP.h + "px;overflow:hidden;position:relative'><img style='position:absolute;left:" + -CROP.x + "px;top:" + -CROP.y + "px' src='data:image/png;base64," + data + "'></div>"
          : "<img style='width:100%;display:block' src='data:image/png;base64," + data + "'>";
        html += "<div><div style='padding:0 0 6px;font-weight:700'>" + shot.label + "</div>" + img + "</div>";
      }
      await view.setContent(html + "</div></body>");
      await view.waitForTimeout(300);
      const file = name + "_" + TAG + ".png";
      await view.screenshot({ path: path.join(OUT_DIR, file), type: "png", fullPage: true });
      console.log("저장:", path.relative(ROOT, path.join(OUT_DIR, file)));
    };
    await sheet("erosion_sheet", false);
    await sheet("erosion_crop", true);
    console.log("페이지 오류 " + errors.length + "건");
    for (const error of errors) console.log("  " + error);
  } finally {
    await browser.close();
    await server.close();
  }
}

main();
