// ─────────────────────────────────────────────
// 문이 열리는 순간의 프레임 시간을 잽니다 (게임 코드가 아닙니다)
//
//   node tools/measure-doors.mjs [꼬리표]
//
// 방을 여러 개 만들어 문을 열어 보고(room.js의 openDoors) 방마다 아래를 잽니다
//   call      openDoors()를 부르는 데 걸린 시간(ms). 문이 열리는 프레임에 얹히는 계산의 양입니다
//   first     문을 연 직후 첫 프레임의 길이(ms)
//   worst     그 뒤 2초 동안 가장 긴 프레임(ms)과 그것이 문을 연 뒤 몇 초에 나왔는지
//   usual     그 2초 동안의 보통 프레임 길이(중간값)
// 화면 없는 크롬은 그림을 CPU로 그려서 프레임 자체는 실제 게임보다 깁니다. 그래서 절대값이 아니라 "보통 프레임보다 얼마나 더 길어지는가"와
// call(그림과 관계없는 계산 시간)을 봅니다. 문 열림의 처리(점등, 방의 겉모습 다시 그리기)를 고칠 때 고치기 전과 후에 돌려 견줍니다
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 5197;
const TAG = process.argv[2] || "";
const ROOMS = 8;

const server = await createServer({ root: ROOT, logLevel: "error", server: { port: PORT, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] });
const errors = [];
try {
  const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })).newPage();
  page.on("pageerror", function (error) { errors.push(String(error)); });
  await page.goto("http://localhost:" + PORT + "/", { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  await page.evaluate(async function () {
    const { startRun } = await import("/src/run.js");
    startRun("sword");
  });
  const rows = [];
  for (let i = 0; i < ROOMS; i++) {
    const row = await page.evaluate(async function (index) {
      const { game } = await import("/src/state.js");
      const { startFloor } = await import("/src/floor.js");
      const { clearEnemies } = await import("/src/enemy.js");
      const room = await import("/src/room.js");
      game.floor = 1 + index * 4;   // 층을 건너뛰며 바이옴과 방의 크기를 바꿔 봅니다
      game.time = 999;
      startFloor("normal");
      clearEnemies();
      game.cleared = true;          // floor.js가 문을 또 열지 않게(여기서 직접 엽니다)
      await new Promise(function (done) { setTimeout(done, 500); });
      // 문을 열고, 그 뒤 2초 동안의 프레임 길이를 모읍니다
      const frames = [];
      let last = 0;
      let opened = 0;
      let call = 0;
      await new Promise(function (done) {
        function tick(now) {
          if (!opened) {
            const t0 = performance.now();
            room.openDoors();
            call = performance.now() - t0;
            opened = now;
            last = now;
          } else {
            frames.push({ at: now - opened, ms: now - last });
            last = now;
          }
          if (opened && now - opened > 2000) done();
          else requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      });
      const sorted = frames.map(function (f) { return f.ms; }).sort(function (a, b) { return a - b; });
      let worst = frames[0];
      for (const f of frames) if (f.ms > worst.ms) worst = f;
      return { doors: room ? (await import("/src/state.js")).room.doors.length : 0, call: call, first: frames[0].ms, worst: worst.ms, worstAt: worst.at / 1000, usual: sorted[Math.floor(sorted.length / 2)] };
    }, i);
    rows.push(row);
  }
  const median = function (key) {
    const sorted = rows.map(function (r) { return r[key]; }).sort(function (a, b) { return a - b; });
    return sorted[Math.floor(sorted.length / 2)];
  };
  console.log("문 열림의 프레임 시간" + (TAG ? " (" + TAG + ")" : "") + " · 방 " + ROOMS + "개");
  console.log("  방   문  call(ms)  first(ms)  worst(ms)  worst 시각(초)  usual(ms)");
  rows.forEach(function (r, i) {
    console.log("  " + String(i + 1).padStart(2) + "   " + r.doors + "   " + r.call.toFixed(1).padStart(7) + "  " + r.first.toFixed(1).padStart(8) + "  " + r.worst.toFixed(1).padStart(8) + "  " + r.worstAt.toFixed(2).padStart(10) + "      " + r.usual.toFixed(1).padStart(6));
  });
  console.log("  중간값: call " + median("call").toFixed(1) + "ms · first " + median("first").toFixed(1) + "ms · worst " + median("worst").toFixed(1) + "ms · usual " + median("usual").toFixed(1) + "ms");
} finally {
  await browser.close();
  await server.close();
}
console.log(errors.length ? "페이지 오류 " + errors.length + "건: " + errors.join(" | ") : "페이지 오류 0건");
