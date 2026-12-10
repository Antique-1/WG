// ─────────────────────────────────────────────
// VFX의 화면과 측정(게임 코드가 아닙니다. 2026-12-10)
//
//   node tools/capture-vfx.mjs <꼬리표>
//
// 탑 3층에서 게임을 멈춘 채 VFX를 하나씩 띄우고(vfx.js의 freezeVfx · stepVfx로 한 순간을 잡습니다) 캐릭터 둘레를 찍어
// docs/style/compare/vfx_<꼬리표>.png 한 장에 모읍니다:
//   베기 궤적(1타의 0.03 · 0.07초, 2타, VFX를 껐을 때의 흰 부채꼴) / 타격 섬광 / 치명타 / 피격(몸과 비네트) / 구르기 잔상
//   처치 파편(0.12 · 0.5초) / 레벨업의 빛 기둥 / 퍼크 획득(레어 · 전설 · 신화)
// 터미널:
//   - 밝기: 같은 장면을 그것이 없을 때와 있을 때 두 번 그려 달라진 픽셀의 상대 휘도(넓이, 평균, 상위 10%, 최대)를 적의 예고와 견줍니다
//   - 상한: 알갱이와 파편을 상한보다 훨씬 많이 요청했을 때 떠 있는 수, 그때의 그리기 호출
//   - 켜고 끄기: 끄면 아무것도 생기지 않는지
// VFX의 값(CONFIG.vfx)이나 겉모습을 고치면 다시 돌립니다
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
const CW = 620, CH = 400;   // 한 칸의 크기
mkdirSync(OUT_DIR, { recursive: true });

const server = await createServer({ root: ROOT, logLevel: "error", server: { port: PORT, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] });
const errors = [];
try {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on("pageerror", function (error) { errors.push(String(error)); });
  page.on("console", function (m) { if (m.type() === "error") errors.push(m.text()); });
  await page.goto("http://localhost:" + PORT + "/?dev=0", { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);

  // 준비: 탑 3층, 몹을 치우고, 게임과 VFX의 시간을 멈춥니다. 페이지에 도구 함수들을 심어 둡니다
  await page.evaluate(async function () {
    const { CONFIG } = await import("/src/config.js");
    const { game, enemies } = await import("/src/state.js");
    const run = await import("/src/run.js");
    const vfx = await import("/src/vfx.js");
    const enemy = await import("/src/enemy.js");
    const { player, updatePlayer } = await import("/src/player.js");
    const combat = await import("/src/combat.js");
    const { camera, renderer } = await import("/src/scene.js");
    const { renderFrame } = await import("/src/postfx.js");
    const { paintEnemy } = await import("/src/enemylook.js");
    const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    const until = async function (test, max) { const t0 = performance.now(); while (!test() && performance.now() - t0 < max) await wait(60); };
    CONFIG.rooms.eliteRelicChance = 0;
    run.startRun("sword");
    await until(function () { return game.phase === "farming" && !game.paused; }, 8000);
    run.jumpToFloor(3);
    await until(function () { return game.floor === 3 && !game.paused; }, 8000);
    await wait(600);
    enemy.clearEnemies();
    player.position.set(0, 0, 2);
    player.rotation.y = Math.PI / 2;   // 화면의 오른쪽을 봅니다
    game.invuln = 0;
    await wait(400);
    game.paused = true;
    vfx.freezeVfx(true);
    document.getElementById("hud").style.visibility = "hidden";
    window.__t = {
      CONFIG, game, enemies, vfx, enemy, player, updatePlayer, combat, camera, renderer, renderFrame, paintEnemy, wait,
      // 캐릭터의 화면 자리(픽셀)
      spot: function () { const v = player.position.clone().setY(0.9).project(camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; },
      front: function (d) { return { x: player.position.x + Math.sin(player.rotation.y) * d, y: 0, z: player.position.z + Math.cos(player.rotation.y) * d }; },
    };
  });

  const shots = [];
  const shoot = async function (label, full) {
    const spot = await page.evaluate(function () { return window.__t.spot(); });
    const clip = full ? { x: 0, y: 0, width: 1920, height: 1080 } : { x: Math.max(0, Math.round(spot.x - CW * 0.4)), y: Math.max(0, Math.round(spot.y - CH * 0.6)), width: CW, height: CH };
    const buffer = await page.screenshot({ clip: clip });
    shots.push({ label: label, data: buffer.toString("base64"), full: !!full });
  };
  const run = function (fn, arg) { return page.evaluate(fn, arg); };

  // ── 베기 궤적
  await run(function () { const t = window.__t; t.vfx.clearVfx(); t.combat.attack(); t.vfx.stepVfx(0.03); });
  await shoot("베기 궤적: 1타 0.03초");
  await run(function () { window.__t.vfx.stepVfx(0.04); });
  await shoot("베기 궤적: 1타 0.07초");
  await run(function () { const t = window.__t; t.game.attackCd = 0; t.combat.attack(); t.vfx.stepVfx(0.03); });
  await shoot("베기 궤적: 2타(반대쪽으로) 0.03초");
  await run(function () { const t = window.__t; t.vfx.setVfx(false); t.combat.attack(); window.__hold = setInterval(function () { t.game.swing = 0.1; }, 4); });
  await page.waitForTimeout(80);
  await shoot("VFX를 껐을 때: 그전의 흰 부채꼴");
  await run(function () { const t = window.__t; clearInterval(window.__hold); t.game.swing = 0; t.vfx.setVfx(true); });
  await page.waitForTimeout(80);

  // ── 타격 섬광(보통 / 치명타)
  for (const crit of [false, true]) {
    await run(function (crit) {
      const t = window.__t;
      t.vfx.clearVfx();
      t.enemy.clearEnemies();
      const mob = t.enemy.spawnMob("melee", t.front(1.7));
      const p = t.player.position;
      t.vfx.slashFx(t.player, 2.6, 100 * Math.PI / 180);
      t.vfx.hitFx(mob.group.position.x, mob.group.position.z, p.x, p.z, mob.radius, crit);
      t.paintEnemy(mob, true, "none", 1);   // 맞은 순간의 흰 번쩍임(그전부터 있던 것)
      t.vfx.stepVfx(0.035);
    }, crit);
    await shoot(crit ? "타격 섬광: 치명타" : "타격 섬광 + 맞은 적의 흰 번쩍임 0.035초");
  }

  // ── 피격: 몸의 붉은 번쩍임과 화면 가장자리의 비네트
  await run(function () { const t = window.__t; t.vfx.clearVfx(); t.enemy.clearEnemies(); t.vfx.hurtFx(); t.updatePlayer(0); t.vfx.stepVfx(0.001); });
  await shoot("피격: 몸이 붉게(맞은 순간)");
  await shoot("피격: 화면 가장자리의 비네트(화면 전체)", true);
  await run(function () { const t = window.__t; t.vfx.stepVfx(0.5); t.updatePlayer(0); });

  // ── 구르기 잔상: 실제로 굴립니다(오른쪽으로). 구르는 도중에 멈춥니다
  await run(function () { const t = window.__t; t.vfx.clearVfx(); t.vfx.freezeVfx(false); t.game.paused = false; });
  await page.keyboard.down("KeyD");
  await page.waitForTimeout(120);
  await page.keyboard.press("Space");
  await page.waitForTimeout(230);
  const ghosts = await run(function () { const t = window.__t; t.vfx.freezeVfx(true); t.game.paused = true; return t.vfx.vfxInfo().ghosts; });
  await page.keyboard.up("KeyD");
  await shoot("구르기 잔상(구른 지 약 0.23초. 잔상 " + ghosts + "개)");
  await run(function () { const t = window.__t; t.vfx.stepVfx(0.5); t.game.roll = 0; t.player.position.set(0, 0, 2); t.player.rotation.y = Math.PI / 2; });

  // ── 처치 파편
  await run(function () {
    const t = window.__t;
    t.vfx.clearVfx();
    const mob = t.enemy.spawnMob("melee", t.front(2.2));
    t.combat.damageEnemy(mob, 99999, false);
    t.vfx.stepVfx(0.12);
  });
  await shoot("처치 파편 0.12초");
  await run(function () { window.__t.vfx.stepVfx(0.4); });
  await shoot("처치 파편 0.52초(바닥에 떨어짐)");

  // ── 레벨업의 빛 기둥
  await run(function () { const t = window.__t; t.vfx.clearVfx(); t.vfx.stepVfx(0); t.vfx.levelUpFx(); t.vfx.stepVfx(0.18); });
  await shoot("레벨업: 금색 빛 기둥 0.18초");
  await run(function () { window.__t.vfx.stepVfx(0.22); });
  await shoot("레벨업 0.40초");

  // ── 퍼크 획득: 등급의 색
  for (const pair of [[1, "레어"], [2, "전설"], [3, "신화"]]) {
    await run(function (rarity) { const t = window.__t; t.vfx.clearVfx(); t.vfx.perkFx(rarity); t.vfx.stepVfx(0.38); }, pair[0]);
    await shoot("퍼크 획득: " + pair[1]);
  }

  // ── 밝기: 적의 예고와 견줍니다
  const report = await run(function () {
    const t = window.__t;
    const canvas = document.createElement("canvas");
    canvas.width = t.renderer.domElement.width; canvas.height = t.renderer.domElement.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const lin = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const c = i / 255; lin[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
    const grab = function () {
      t.renderFrame();
      ctx.drawImage(t.renderer.domElement, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const lum = new Float32Array(canvas.width * canvas.height);
      for (let i = 0; i < lum.length; i++) lum[i] = 0.2126 * lin[data[i * 4]] + 0.7152 * lin[data[i * 4 + 1]] + 0.0722 * lin[data[i * 4 + 2]];
      return lum;
    };
    const diff = function (before, after) {
      const list = [];
      for (let i = 0; i < after.length; i++) if (Math.abs(after[i] - before[i]) > 0.01) list.push(after[i]);
      list.sort(function (a, b) { return a - b; });
      const pick = function (q) { return list.length ? list[Math.min(list.length - 1, Math.floor(list.length * q))] : 0; };
      const mean = list.reduce(function (s, v) { return s + v; }, 0) / Math.max(1, list.length);
      const round = function (v) { return Math.round(v * 1000) / 1000; };
      return { area: Math.round(list.length / after.length * 100000) / 1000, mean: round(mean), p90: round(pick(0.9)), max: round(pick(1)) };
    };
    const out = {};
    t.vfx.clearVfx(); t.enemy.clearEnemies(); t.vfx.stepVfx(0);
    // 적의 예고: 근접 몹의 바닥의 보라 부채꼴 + 몸빛
    const mob = t.enemy.spawnMob("melee", t.front(3));
    const plain = grab();
    mob.state = "windup"; mob.attack = "melee";
    mob.marks.melee.visible = true;
    mob.marks.melee.material.opacity = 0.15 + 0.4 * 0.6;
    t.enemy.poseSignal(mob, "windup", 0.9);
    out["적의 예고(근접 몹: 바닥의 보라 부채꼴 + 몸빛)"] = diff(plain, grab());
    t.enemy.poseSignal(mob, "strike", 1);
    mob.marks.melee.visible = false;
    out["적이 공격하는 순간의 몸빛"] = diff(plain, grab());
    t.enemy.clearEnemies();
    let base = grab();
    const measure = function (name, make) { t.vfx.clearVfx(); make(); const d = diff(base, grab()); t.vfx.clearVfx(); t.vfx.stepVfx(0); out[name] = d; };
    measure("베기 궤적(0.03초)", function () { t.vfx.slashFx(t.player, 2.6, 100 * Math.PI / 180); t.vfx.stepVfx(0.03); });
    measure("베기 궤적(0.07초)", function () { t.vfx.slashFx(t.player, 2.6, 100 * Math.PI / 180); t.vfx.stepVfx(0.07); });
    // 그전의 흰 부채꼴(견줄 값): VFX를 끄고 휘두른 직후
    t.vfx.setVfx(false); t.game.attackCd = 0; t.combat.attack(); t.game.swing = 0.11;
    const swingMesh = t.player.children.find(function (c) { return c.isMesh && c.material && c.material.transparent && c.geometry && c.geometry.type === "RingGeometry"; });
    if (swingMesh) { swingMesh.material.opacity = (0.11 / 0.14) * 0.55; out["(견줄 값) 그전의 흰 부채꼴(0.03초)"] = diff(base, grab()); swingMesh.material.opacity = 0; }
    t.game.swing = 0; t.vfx.setVfx(true);
    base = grab();   // 휘두르며 캐릭터의 자세가 달라졌으므로 기준을 다시 잡습니다
    const p = t.player.position, f = t.front(1.7);
    measure("타격 섬광(0.035초)", function () { t.vfx.hitFx(f.x, f.z, p.x, p.z, 0.5, false); t.vfx.stepVfx(0.035); });
    measure("타격 섬광: 치명타", function () { t.vfx.hitFx(f.x, f.z, p.x, p.z, 0.5, true); t.vfx.stepVfx(0.035); });
    measure("처치 파편(0.12초)", function () { t.vfx.debrisFx(f.x, f.z, t.CONFIG.colors.enemyBody, t.CONFIG.vfx.debris.count, 0.5, 1.4); t.vfx.stepVfx(0.12); });
    measure("레벨업의 빛 기둥(0.18초)", function () { t.vfx.levelUpFx(); t.vfx.stepVfx(0.18); });
    measure("퍼크 획득: 전설(0.38초)", function () { t.vfx.perkFx(2); t.vfx.stepVfx(0.38); });
    measure("퍼크 획득: 신화(0.38초)", function () { t.vfx.perkFx(3); t.vfx.stepVfx(0.38); });
    // 피격: 몸의 붉은 번쩍임(비네트는 HTML이라 이 방법으로는 재지 못합니다)
    t.updatePlayer(0);
    base = grab();
    t.vfx.hurtFx(); t.updatePlayer(0);
    out["피격: 몸의 붉은 번쩍임(맞은 순간)"] = diff(base, grab());
    t.vfx.stepVfx(0.5); t.updatePlayer(0);

    // 상한: 한꺼번에 아주 많이
    t.vfx.clearVfx();
    for (let i = 0; i < 80; i++) t.vfx.hitFx(f.x + i * 0.01, f.z, p.x, p.z, 0.5, true);   // 알갱이 400개를 요청
    for (let i = 0; i < 30; i++) t.vfx.debrisFx(f.x, f.z, 0x4a4458, 14, 0.5, 1.4);          // 파편 420개를 요청
    t.vfx.stepVfx(0.02);
    t.renderer.info.reset();
    t.renderFrame();
    const cap = Object.assign({ calls: t.renderer.info.render.calls, dropped: t.vfx.vfxLog.dropped }, t.vfx.vfxInfo());
    t.vfx.clearVfx(); t.vfx.stepVfx(0);
    t.renderer.info.reset();
    t.renderFrame();
    const callsEmpty = t.renderer.info.render.calls;
    // 끄기: 아무것도 생기지 않는지
    t.vfx.setVfx(false);
    t.vfx.hitFx(f.x, f.z, p.x, p.z, 0.5, true); t.vfx.debrisFx(f.x, f.z, 0x4a4458, 14, 0.5, 1.4); t.vfx.levelUpFx(); t.vfx.perkFx(2); t.vfx.hurtFx(); t.vfx.slashFx(t.player, 2.6, 1.7);
    t.vfx.stepVfx(0.02);
    const off = t.vfx.vfxInfo();
    t.vfx.setVfx(true);
    return { lum: out, cap: cap, callsEmpty: callsEmpty, off: off };
  });
  console.log("── 밝기(달라진 픽셀의 상대 휘도. 넓이는 화면에 대한 %) ──");
  for (const name of Object.keys(report.lum)) {
    const d = report.lum[name];
    console.log("  " + name.padEnd(34) + " 넓이 " + String(d.area).padStart(6) + "%  평균 " + d.mean.toFixed(3) + "  상위 10% " + d.p90.toFixed(3) + "  최대 " + d.max.toFixed(3));
  }
  console.log("── 상한 ──");
  console.log("  알갱이 400개 · 파편 420개를 요청 → 떠 있는 알갱이 " + report.cap.sparks + "개(상한 " + report.cap.maxSparks + "), 파편 " + report.cap.debris + "개(상한 " + report.cap.maxDebris + "), 만들지 않은 것 " + report.cap.dropped + "개");
  console.log("  그리기 호출: 아무것도 없을 때 " + report.callsEmpty + " → 상한까지 떠 있을 때 " + report.cap.calls);
  console.log("── 끄기 ──");
  console.log("  VFX를 끄고 전부 불렀을 때: " + JSON.stringify(report.off));

  // ── 한 장에 모으기
  const sheet = await context.newPage();
  const cols = 4;
  const html = "<body style='margin:0;background:#0b0d11;font:600 15px sans-serif;color:#dfe6ee'><div style='display:grid;grid-template-columns:repeat(" + cols + "," + CW + "px);gap:10px;padding:10px'>" +
    shots.map(function (s) { return "<div><div style='padding:4px 2px 6px'>" + s.label + "</div><img src='data:image/png;base64," + s.data + "' style='width:" + CW + "px;height:" + (s.full ? Math.round(CW * 1080 / 1920) : CH) + "px;display:block'></div>"; }).join("") + "</div></body>";
  await sheet.setContent(html);
  await sheet.waitForTimeout(300);
  const box = await sheet.evaluate(function () { const r = document.querySelector("div").getBoundingClientRect(); return { w: Math.ceil(r.width), h: Math.ceil(r.height) }; });
  await sheet.setViewportSize({ width: box.w, height: Math.min(box.h, 4000) });
  await sheet.screenshot({ path: path.join(OUT_DIR, "vfx_" + TAG + ".png"), fullPage: true });
  console.log("화면: docs/style/compare/vfx_" + TAG + ".png (" + shots.length + "칸)");
} finally {
  await browser.close();
  await server.close();
}
if (errors.length) { console.log("페이지 오류 " + errors.length + "건:"); for (const e of errors.slice(0, 8)) console.log("  " + e); }
process.exit(errors.length ? 1 : 0);
