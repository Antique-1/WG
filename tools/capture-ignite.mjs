// ─────────────────────────────────────────────
// 점등 문법의 연속 사진 (게임 코드가 아닙니다)
//
//   node tools/capture-ignite.mjs   → docs/style/compare/ignite_*.png
//
// "깜빡이며 켜지는 네온"(CONFIG.ui.ignite. src/ui/ignite.js)이 쓰이는 곳마다 0.1초 간격의 장면을 한 장에 모읍니다
//   ignite_door.png          탑의 문이 열릴 때: 문 테두리, 문 앞 빛, 양옆 화로(문 둘은 0.18초 엇갈림). 다 켜진 뒤 바닥의 빛이 다시 그려지는 것까지
//   ignite_bossgate.png      로비 보스 문의 봉인이 풀릴 때(자홍)
//   ignite_chest_place.png   황금 상자가 놓일 때: 첫 등급의 바닥 고리
//   ignite_chest_mythic.png  황금 상자가 신화 등급이 될 때: 맞은 흔들림 0.2초 → 떨림 0.3초 → 점등
//   ignite_set.png           세트 단계를 달성했을 때: 로비 목록의 그 계열 줄의 금색 테두리
// 기다렸다 찍지 않습니다(찍는 데 걸리는 시간 때문에 박자가 밀립니다): 3D는 점등의 시계를 멈추고 0.1초씩 옮겨 가며(freezeIgnite, stepIgnite),
// HUD는 애니메이션을 멈추고 그 시각으로 옮겨 놓고 찍습니다. 점등의 값이나 쓰는 곳을 고친 뒤에 돌립니다
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const PORT = 5198;
mkdirSync(OUT_DIR, { recursive: true });
const server = await createServer({ root: ROOT, logLevel: "error", server: { port: PORT, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] });
const errors = [];
try {
  const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })).newPage();
  page.on("pageerror", function (error) { errors.push(String(error)); });
  await page.goto("http://localhost:" + PORT + "/", { waitUntil: "networkidle" });
  await page.waitForTimeout(500);

  const frames = function () { return page.evaluate(function () { return new Promise(function (done) { requestAnimationFrame(function () { requestAnimationFrame(function () { requestAnimationFrame(done); }); }); }); }); };
  // 찍은 장면들을 한 장에 모아 저장합니다
  const sheet = async function (name, title, shots, width) {
    const view = await page.context().newPage();
    await view.setViewportSize({ width: 1700, height: 100 });
    let html = "<body style='margin:0;padding:16px;background:#0d0f12;color:#e9edf2;font:15px sans-serif'><div style='margin:0 0 12px;font-size:17px;font-weight:700'>" + title + "</div><div style='display:flex;flex-wrap:wrap;gap:8px'>";
    for (const shot of shots) html += "<div style='text-align:center'><img style='width:" + width + "px;display:block' src='data:image/png;base64," + shot.data + "'><div style='padding:4px 0 8px'>" + shot.t.toFixed(1) + "초</div></div>";
    await view.setContent(html + "</div></body>");
    await view.waitForTimeout(200);
    const file = path.join(OUT_DIR, name + ".png");
    await view.screenshot({ path: file, type: "png", fullPage: true });
    await view.close();
    console.log("저장:", path.relative(ROOT, file));
  };
  // 3D: 점등의 시계를 times의 시각으로 옮겨 가며 clip 영역을 찍습니다(시계는 미리 멈춰 두고, 0초에서 시작)
  const stepShots = async function (times, clip) {
    const shots = [];
    let at = 0;
    for (const t of times) {
      await page.evaluate(async function (dt) {
        const { stepIgnite } = await import("/src/ui/ignite.js");
        if (dt > 0) stepIgnite(dt);
      }, t - at);
      at = t;
      await frames();
      shots.push({ t: t, data: (await page.screenshot({ type: "png", clip: clip })).toString("base64") });
    }
    return shots;
  };
  const steps = function (from, to) {
    const list = [];
    for (let i = Math.round(from * 10); i <= Math.round(to * 10); i++) list.push(i / 10);
    return list;
  };
  // 세계의 한 점이 화면의 어디인지
  const screenOf = function (x, y, z) {
    return page.evaluate(async function (p) {
      const { camera } = await import("/src/scene.js");
      const { player } = await import("/src/player.js");
      const v = player.position.clone().set(p.x, p.y, p.z).project(camera);   // (페이지에서는 three를 이름으로 불러올 수 없어서 캐릭터의 좌표 객체를 빌려 씁니다)
      return { x: (v.x + 1) / 2 * window.innerWidth, y: (1 - v.y) / 2 * window.innerHeight };
    }, { x: x, y: y, z: z });
  };
  const clipAround = function (c, w, h) {
    return { x: Math.max(0, Math.min(1920 - w, c.x - w / 2)), y: Math.max(0, Math.min(1080 - h, c.y - h / 2)), width: w, height: h };
  };

  // ── 1) 탑의 문 ──
  const roomInfo = await page.evaluate(async function () {
    const { startRun } = await import("/src/run.js");
    const { game, room } = await import("/src/state.js");
    const { clearEnemies } = await import("/src/enemy.js");
    const { setDoorKinds } = await import("/src/room.js");
    const { player } = await import("/src/player.js");
    const { mouse } = await import("/src/input.js");
    const { freezeIgnite } = await import("/src/ui/ignite.js");
    startRun("sword");
    clearEnemies();
    game.cleared = true;   // 게임이 문을 스스로 열지 않게(여기서 직접 엽니다)
    game.time = 999;
    setDoorKinds(room.doors.length >= 2 ? ["normal", "elite"] : ["elite"]);
    player.position.set(0, 0, -room.halfH + 5);
    mouse.ndc.set(0, 0);
    document.getElementById("hud").style.visibility = "hidden";
    freezeIgnite(true);
    return { halfH: room.halfH, doors: room.doors.map(function (d) { return d.x; }) };
  });
  await page.waitForTimeout(1200);   // 카메라가 자리를 잡을 때까지
  await page.evaluate(async function () {
    const { openDoors } = await import("/src/room.js");
    openDoors();
  });
  let center = await screenOf(0, 2, -roomInfo.halfH);
  await sheet("ignite_door", "문 열림 · 문 둘은 0.18초 엇갈림 · 다 켜진 뒤(1.3초) 바닥의 빛을 다시 그림", await stepShots(steps(0, 1.5), clipAround(center, 1100, 520)), 400);

  // ── 2) 황금 상자 ──
  await page.evaluate(async function () {
    const { game } = await import("/src/state.js");
    const { startFloor } = await import("/src/floor.js");
    const { player } = await import("/src/player.js");
    game.floor = 3;
    startFloor("gold");   // 상자가 놓입니다(점등의 시계가 멈춰 있어서 놓인 순간에 머뭅니다)
    player.position.set(1.6, 0, 2.2);
  });
  await page.waitForTimeout(1200);
  center = await screenOf(0, 0.5, 0);
  await sheet("ignite_chest_place", "황금 상자가 놓일 때 · 첫 등급의 바닥 고리", await stepShots(steps(0, 1.2), clipAround(center, 420, 360)), 220);
  // 신화까지 올립니다: 등급 굴림이 언제나 성공하게 해 두고 세 번 때립니다(맞은 흔들림과 커지는 번쩍임은 실제 시간으로 지나가므로 잠깐 기다립니다)
  await page.evaluate(async function () {
    const { hitChest } = await import("/src/chest.js");
    const { player } = await import("/src/player.js");
    const { stepIgnite } = await import("/src/ui/ignite.js");
    const random = Math.random;
    Math.random = function () { return 0; };
    hitChest(player.position);
    stepIgnite(2);
    hitChest(player.position);
    stepIgnite(2);
    hitChest(player.position);
    Math.random = random;
  });
  await page.waitForTimeout(700);
  await sheet("ignite_chest_mythic", "황금 상자가 신화가 될 때 · 맞은 흔들림 0.2초 → 떨림 0.3초 → 0.5초에 점등", await stepShots([0, 0.2, 0.4].concat(steps(0.5, 1.2)).concat([1.6]), clipAround(center, 420, 360)), 220);

  // ── 3) 로비 보스 문의 봉인 해제 ──
  await page.evaluate(async function () {
    const { game } = await import("/src/state.js");
    const { clearEnemies } = await import("/src/enemy.js");
    const { openLobby, lobbySpots } = await import("/src/lobby.js");
    const { player } = await import("/src/player.js");
    clearEnemies();
    game.phase = "lobby";
    game.lobbyStage = "after";
    game.exchanged = false;      // 방금 들어온 파밍 후 로비: 보스 문이 봉인된 모습으로 시작합니다
    game.lootValue = 0;
    game.lootKinds = {};
    game.stones = 0;
    game.paused = true;          // 봉인이 스스로 풀리지 않게(여기서 직접 풉니다)
    openLobby({ onExit: function () {} });
    const spot = lobbySpots().bossGate;
    player.position.set(spot.x, 0, spot.z + 4);
  });
  await page.waitForTimeout(1500);
  const gateZ = await page.evaluate(async function () { const { room } = await import("/src/state.js"); return -room.halfH; });
  await page.evaluate(async function () {
    const { unsealBossGate } = await import("/src/lobby.js");
    unsealBossGate(false);
  });
  center = await screenOf(0, 3, gateZ);
  await sheet("ignite_bossgate", "로비 보스 문의 봉인이 풀릴 때 · 대문의 테두리와 화로(자홍)", await stepShots(steps(0, 1.3), clipAround(center, 1000, 600)), 400);

  // ── 4) 세트 단계 달성(로비의 목록) ──
  await page.evaluate(async function () {
    const { game } = await import("/src/state.js");
    const { perkById, takePerk } = await import("/src/perk.js");
    document.getElementById("hud").style.visibility = "visible";
    game.paused = false;
    takePerk(perkById("nimble"), 0);
    takePerk(perkById("lightFoot"), 1);
  });
  await page.waitForTimeout(900);
  await page.evaluate(async function () {
    const { perkById, takePerk } = await import("/src/perk.js");
    takePerk(perkById("rollCounter"), 0);   // 회피 계열 3개째: 세트 1단계 달성
  });
  await frames();
  const listBox = await page.locator("#perkList").boundingBox();
  const setShots = [];
  for (const t of steps(0, 1.2)) {
    await page.evaluate(function (ms) {
      for (const animation of document.getAnimations()) {
        const target = animation.effect && animation.effect.target;
        if (!target || !target.closest || !target.closest("#perkList")) continue;
        animation.pause();
        animation.currentTime = ms;
      }
    }, t * 1000);
    setShots.push({ t: t, data: (await page.screenshot({ type: "png", clip: { x: Math.max(0, listBox.x - 10), y: listBox.y - 10, width: listBox.width + 60, height: listBox.height + 20 } })).toString("base64") });
  }
  await sheet("ignite_set", "세트 단계 달성 · 로비 목록의 회피 줄(3개째)의 금색 테두리", setShots, 300);
} finally {
  await browser.close();
  await server.close();
}
console.log(errors.length ? "페이지 오류 " + errors.length + "건: " + errors.join(" | ") : "페이지 오류 0건");
