// ─────────────────────────────────────────────
// VFX의 화면과 측정(게임 코드가 아닙니다. 2026-12-10)
//
//   node tools/capture-vfx.mjs <꼬리표>          스타일 "지금"의 화면과 측정(아래)
//   node tools/capture-vfx.mjs <꼬리표> neon     스타일 비교(2026-12-10): "지금 / 형광 시안 / 형광 라임 / 형광 핑크"를 같은 장면에서
//
// neon: 탑 3층(청록 바닥)과 13층(초록 바닥)에서 연출마다 스타일을 바꿔 가며 찍어 docs/style/compare/vfx_neon_<teal | green>_<꼬리표>.jpg 두 장에 모읍니다
//   (타격색이 듣는 베기 궤적·타격 섬광·구르기 잔상·전투 장면은 넷, 나머지는 지금 / 형광 둘. 알갱이의 흩어짐은 난수의 시드를 맞춰 스타일끼리 같습니다).
//   터미널: 스타일마다의 밝기(적의 예고와 견줌), 그리기 호출(없을 때 / 지금 / 형광: 상한까지 떠 있을 때), 프레임 시간(끔 / 지금 / 형광, CPU 그대로와 4배 느리게)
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
const MODE = process.argv[3] || "";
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
    vfx.setVfxStyle("now", false);   // 아래의 화면과 측정은 스타일 "지금"의 것입니다(기본값은 형광. 스타일 비교는 neon 모드)
    document.getElementById("hud").style.visibility = "hidden";
    window.__t = {
      until, run, CONFIG, game, enemies, vfx, enemy, player, updatePlayer, combat, camera, renderer, renderFrame, paintEnemy, wait,
      // 캐릭터의 화면 자리(픽셀)
      spot: function () { const v = player.position.clone().setY(0.9).project(camera); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; },
      front: function (d) { return { x: player.position.x + Math.sin(player.rotation.y) * d, y: 0, z: player.position.z + Math.cos(player.rotation.y) * d }; },
    };
  });

  if (MODE === "neon") await neonMode(page, context);
  else {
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
  }
} finally {
  await browser.close();
  await server.close();
}
// ─────────────────────────────────────────────
// 스타일 비교(neon 모드. 2026-12-10): "지금 / 형광 시안 / 형광 라임 / 형광 핑크"를 같은 장면에서
// ─────────────────────────────────────────────
async function neonMode(page, context) {
  const STYLES = [
    { id: "now", label: "지금", style: "now", hit: "cyan" },
    { id: "cyan", label: "형광 시안", style: "neon", hit: "cyan" },
    { id: "lime", label: "형광 라임", style: "neon", hit: "lime" },
    { id: "pink", label: "형광 핑크", style: "neon", hit: "pink" },
  ];
  // 타격색이 듣지 않는 연출(파편, 레벨업, 퍼크, 피격)은 둘만 찍습니다
  const PAIR = [STYLES[0], { id: "neon", label: "형광", style: "neon", hit: "cyan" }];
  const BIOMES = [{ floor: 3, id: "teal", name: "청록 바닥(1 ~ 10층)" }, { floor: 13, id: "green", name: "초록 바닥(11 ~ 20층)" }];
  const run = function (fn, arg) { return page.evaluate(fn, arg); };

  // 페이지에 도구 함수들을 더 심습니다
  await run(async function () {
    const t = window.__t;
    const pl = await import("/src/player.js");
    t.actorMeshes = function () { const a = pl.playerActor(); return a ? a.meshes : null; };
    t.setStyle = function (s) { t.vfx.setVfxStyle(s.style, false); t.vfx.setVfxHitColor(s.hit, false); t.vfx.stepVfx(0); };
    // 난수의 시드를 맞춰 부릅니다(알갱이의 흩어짐이 스타일끼리 같게). vfx.js의 함수만 감쌉니다:
    // three.js가 물체의 고유 번호를 Math.random으로 만들어서, 물체를 만드는 코드를 감싸면 번호가 겹칩니다
    t.seeded = function (seed, fn) {
      const real = Math.random;
      let v = seed >>> 0;
      Math.random = function () { v = (v * 1664525 + 1013904223) >>> 0; return v / 4294967296; };
      try { fn(); } finally { Math.random = real; }
    };
    t.home = function () { t.player.position.set(0, 0, 2); t.game.roll = 0; t.game.invuln = 0; t.game.rollCd = 0; t.game.rollCharges = 1; };
    // 화면의 밝기(상대 휘도)를 재는 도구: 같은 장면을 그것이 없을 때와 있을 때 두 번 그려 달라진 픽셀만 봅니다
    const canvas = document.createElement("canvas");
    canvas.width = t.renderer.domElement.width; canvas.height = t.renderer.domElement.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const lin = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const c = i / 255; lin[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
    t.grab = function () {
      t.renderFrame();
      ctx.drawImage(t.renderer.domElement, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const lum = new Float32Array(canvas.width * canvas.height);
      for (let i = 0; i < lum.length; i++) lum[i] = 0.2126 * lin[data[i * 4]] + 0.7152 * lin[data[i * 4 + 1]] + 0.0722 * lin[data[i * 4 + 2]];
      return lum;
    };
    t.diff = function (before, after) {
      const list = [];
      for (let i = 0; i < after.length; i++) if (Math.abs(after[i] - before[i]) > 0.01) list.push(after[i]);
      list.sort(function (a, b) { return a - b; });
      const pick = function (q) { return list.length ? list[Math.min(list.length - 1, Math.floor(list.length * q))] : 0; };
      const mean = list.reduce(function (s, v) { return s + v; }, 0) / Math.max(1, list.length);
      const round = function (v) { return Math.round(v * 1000) / 1000; };
      return { area: Math.round(list.length / after.length * 100000) / 1000, mean: round(mean), p90: round(pick(0.9)), max: round(pick(1)) };
    };
  });

  // 그 층으로 가서 몹을 치우고, 문이 열리고 빛이 자리 잡은 뒤에 멈춥니다. 마우스를 캐릭터의 오른쪽에 두어 오른쪽을 보게 합니다
  const settle = async function () {
    await run(function () { const t = window.__t; t.home(); t.game.paused = false; t.vfx.freezeVfx(false); });
    for (let i = 0; i < 4; i++) {   // 카메라가 마우스 쪽으로 화면을 밀어서 몇 번 다시 맞춥니다
      const spot = await run(function () { return window.__t.spot(); });
      await page.mouse.move(Math.min(1900, spot.x + 320), spot.y);
      await page.waitForTimeout(260);
    }
    await run(function () { const t = window.__t; t.home(); t.game.paused = true; t.vfx.freezeVfx(true); t.vfx.clearVfx(); t.vfx.stepVfx(1); t.updatePlayer(0); });
    await page.waitForTimeout(120);
  };
  const goFloor = async function (floor) {
    const info = await run(async function (floor) {
      const t = window.__t;
      t.vfx.freezeVfx(false); t.game.paused = false;
      t.enemy.clearEnemies();
      if (t.game.floor !== floor) {
        t.run.jumpToFloor(floor);
        await t.until(function () { return t.game.floor === floor && !t.game.paused; }, 8000);
        await t.wait(600);
        t.enemy.clearEnemies();
      }
      t.home();
      await t.wait(2400);
      return { floor: t.game.floor, biome: t.CONFIG.env.biome };
    }, floor);
    await settle();
    return info;
  };

  for (const biome of BIOMES) {
    const info = await goFloor(biome.floor);
    console.log("── " + biome.name + ": 탑 " + info.floor + "층, 바이옴 " + info.biome + " ──");
    const shots = [];
    const shoot = async function (label, kind) {
      const spot = await run(function () { return window.__t.spot(); });
      let clip;
      if (kind === "full") clip = { x: 0, y: 0, width: 1920, height: 1080 };
      else {
        const w = kind === "wide" ? 992 : CW, h = kind === "wide" ? 640 : CH;   // wide = 전투 장면(같은 비율로 넓게)
        clip = { x: Math.max(0, Math.min(1920 - w, Math.round(spot.x - w * 0.4))), y: Math.max(0, Math.min(1080 - h, Math.round(spot.y - h * 0.6))), width: w, height: h };
      }
      const buffer = await page.screenshot({ clip: clip });
      shots.push({ label: label, data: buffer.toString("base64"), full: kind === "full" });
    };
    const each = async function (styles, label, scene, kind) {
      for (const style of styles) {
        await run(function (s) { window.__t.setStyle(s); window.__t.vfx.stepVfx(1); }, style);
        await scene(style);
        await shoot(label + " · " + style.label, kind);
      }
    };

    // 1. 베기 궤적
    await each(STYLES, "베기 궤적 0.03초", async function () {
      await run(function () { const t = window.__t; t.enemy.clearEnemies(); t.vfx.slashFx(t.player, 2.6, 100 * Math.PI / 180); t.vfx.stepVfx(0.03); });
    });
    // 2. 타격 섬광과 불티(+ 맞은 적의 흰 번쩍임: 그전부터 있던 것이고 스타일과 관계없습니다)
    await each(STYLES, "타격 섬광 0.035초", async function () {
      await run(function () {
        const t = window.__t;
        t.enemy.clearEnemies();
        const mob = t.enemy.spawnMob("melee", t.front(1.7));
        const p = t.player.position;
        t.vfx.slashFx(t.player, 2.6, 100 * Math.PI / 180);
        t.seeded(11, function () { t.vfx.hitFx(mob.group.position.x, mob.group.position.z, p.x, p.z, mob.radius, false); });
        t.paintEnemy(mob, true, "none", 1);
        t.vfx.stepVfx(0.035);
      });
    });
    // 3. 구르기 잔상: 실제로 굴립니다(오른쪽으로)
    await each(STYLES, "구르기 잔상", async function () {
      await settle();   // 앞 칸에서 굴러간 자리에서 처음 자리로(구르기의 쿨다운도 비웁니다)
      await run(function () { const t = window.__t; t.enemy.clearEnemies(); t.vfx.clearVfx(); t.vfx.freezeVfx(false); t.game.paused = false; });
      await page.keyboard.down("KeyD");
      await page.waitForTimeout(120);
      await page.keyboard.press("Space");
      await page.waitForTimeout(230);
      await run(function () { const t = window.__t; t.vfx.freezeVfx(true); t.game.paused = true; });
      await page.keyboard.up("KeyD");
    });
    await settle();
    // 4. 전투 장면(넓게): 예고 중인 몹(보라) 옆에서 베기 + 타격 + 처치 파편이 같이 떠 있을 때
    await each(STYLES, "전투 장면(예고 중인 몹 + 베기 · 타격 · 파편)", async function () {
      await run(function () {
        const t = window.__t;
        t.enemy.clearEnemies();
        const p = t.player.position;
        const mob = t.enemy.spawnMob("melee", t.front(1.7));
        const warn = t.enemy.spawnMob("melee", { x: p.x + 1.2, y: 0, z: p.z - 3.4 });
        warn.group.rotation.y = Math.atan2(p.x - warn.group.position.x, p.z - warn.group.position.z);
        warn.state = "windup"; warn.attack = "melee";
        warn.marks.melee.visible = true;
        warn.marks.melee.material.opacity = 0.15 + 0.4 * 0.6;
        t.enemy.poseSignal(warn, "windup", 0.9);
        const f = t.front(3.3);
        t.seeded(21, function () { t.vfx.debrisFx(f.x, f.z + 1.3, t.CONFIG.colors.enemyBody, t.CONFIG.vfx.debris.count, 0.5, 1.4); });
        t.vfx.stepVfx(0.09);
        t.vfx.slashFx(t.player, 2.6, 100 * Math.PI / 180);
        t.seeded(11, function () { t.vfx.hitFx(mob.group.position.x, mob.group.position.z, p.x, p.z, mob.radius, true); });
        t.paintEnemy(mob, true, "none", 1);
        t.vfx.stepVfx(0.035);
      });
    }, "wide");
    await run(function () { window.__t.enemy.clearEnemies(); });
    // 5. 처치 파편 / 6. 레벨업
    await each(PAIR, "처치 파편 0.12초", async function () {
      await run(function () { const t = window.__t; const f = t.front(2.2); t.seeded(31, function () { t.vfx.debrisFx(f.x, f.z, t.CONFIG.colors.enemyBody, t.CONFIG.vfx.debris.count, 0.5, 1.4); }); t.vfx.stepVfx(0.12); });
    });
    await each(PAIR, "레벨업 0.18초", async function () {
      await run(function () { const t = window.__t; t.seeded(41, function () { t.vfx.levelUpFx(); }); t.vfx.stepVfx(0.18); });
    });
    // 7. 퍼크 획득(등급의 색)
    for (const pair of [[1, "레어"], [2, "전설"], [3, "신화"], [0, "일반"]]) {
      await each(PAIR, "퍼크 획득: " + pair[1], async function () {
        await run(function (rarity) { const t = window.__t; t.seeded(51, function () { t.vfx.perkFx(rarity); }); t.vfx.stepVfx(0.38); }, pair[0]);
      });
    }
    // 3. 피격: 몸의 번쩍임과 화면 가장자리의 비네트
    for (const style of PAIR) {
      await run(function (s) { const t = window.__t; t.setStyle(s); t.vfx.hurtFx(); t.updatePlayer(0); t.vfx.stepVfx(0.001); }, style);
      await shoot("피격: 몸의 번쩍임(맞은 순간) · " + style.label);
    }
    for (const style of PAIR) {
      await run(function (s) { const t = window.__t; t.setStyle(s); t.vfx.hurtFx(); t.updatePlayer(0); t.vfx.stepVfx(0.001); }, style);
      await shoot("피격: 비네트(화면 전체) · " + style.label, "full");
    }
    await run(function () { const t = window.__t; t.vfx.stepVfx(0.6); t.updatePlayer(0); t.vfx.clearVfx(); });

    // ── 밝기: 스타일마다, 적의 예고와 견줍니다
    const lum = await run(function (styles) {
      const t = window.__t;
      const out = { rows: [] };
      t.vfx.clearVfx(); t.enemy.clearEnemies(); t.vfx.stepVfx(1);
      const mob = t.enemy.spawnMob("melee", t.front(3));
      const plain = t.grab();
      mob.state = "windup"; mob.attack = "melee";
      mob.marks.melee.visible = true;
      mob.marks.melee.material.opacity = 0.15 + 0.4 * 0.6;
      t.enemy.poseSignal(mob, "windup", 0.9);
      out.warn = t.diff(plain, t.grab());
      t.enemy.clearEnemies();
      const base = t.grab();
      const p = t.player.position, f = t.front(1.7);
      const cases = [
        ["베기 궤적(0.03초)", function () { t.vfx.slashFx(t.player, 2.6, 100 * Math.PI / 180); t.vfx.stepVfx(0.03); }],
        ["타격 섬광(0.035초)", function () { t.seeded(11, function () { t.vfx.hitFx(f.x, f.z, p.x, p.z, 0.5, false); }); t.vfx.stepVfx(0.035); }],
        ["타격 섬광: 치명타", function () { t.seeded(11, function () { t.vfx.hitFx(f.x, f.z, p.x, p.z, 0.5, true); }); t.vfx.stepVfx(0.035); }],
        ["처치 파편(0.12초)", function () { t.seeded(31, function () { t.vfx.debrisFx(f.x, f.z, t.CONFIG.colors.enemyBody, t.CONFIG.vfx.debris.count, 0.5, 1.4); }); t.vfx.stepVfx(0.12); }],
        ["레벨업의 빛 기둥(0.18초)", function () { t.seeded(41, function () { t.vfx.levelUpFx(); }); t.vfx.stepVfx(0.18); }],
        ["퍼크 획득: 전설(0.38초)", function () { t.seeded(51, function () { t.vfx.perkFx(2); }); t.vfx.stepVfx(0.38); }],
      ];
      for (const c of cases) {
        const row = { name: c[0], by: {} };
        for (const s of styles) {
          t.setStyle(s); t.vfx.stepVfx(1);
          c[1]();
          row.by[s.id] = t.diff(base, t.grab());
          t.vfx.clearVfx(); t.vfx.stepVfx(0);
        }
        out.rows.push(row);
      }
      return out;
    }, STYLES);
    console.log("  밝기(달라진 픽셀의 상대 휘도: 넓이 % / 평균 / 상위 10% / 최대)");
    const fmt = function (d) { return (String(d.area).padStart(5) + "% " + d.mean.toFixed(3) + " " + d.p90.toFixed(3) + " " + d.max.toFixed(3)).padEnd(28); };
    console.log("    " + "적의 예고(바닥의 부채꼴 + 몸빛)".padEnd(24) + fmt(lum.warn));
    console.log("    " + "".padEnd(24) + STYLES.map(function (s) { return s.label.padEnd(28); }).join(""));
    for (const row of lum.rows) console.log("    " + row.name.padEnd(24) + STYLES.map(function (s) { return fmt(row.by[s.id]); }).join(""));

    // ── 한 장에 모으기
    const sheet = await context.newPage();
    const html = "<body style='margin:0;background:#0b0d11;font:600 15px sans-serif;color:#dfe6ee'><div id='g' style='display:grid;grid-template-columns:repeat(4," + CW + "px);gap:10px;padding:10px'>" +
      "<div style='grid-column:1 / -1;font-size:20px;padding:4px 2px'>VFX 스타일 비교 · " + biome.name + " · 탑 " + info.floor + "층</div>" +
      shots.map(function (s) { return "<div><div style='padding:4px 2px 6px'>" + s.label + "</div><img src='data:image/png;base64," + s.data + "' style='width:" + CW + "px;height:" + (s.full ? Math.round(CW * 1080 / 1920) : CH) + "px;display:block'></div>"; }).join("") + "</div></body>";
    await sheet.setContent(html);
    await sheet.waitForTimeout(400);
    const box = await sheet.evaluate(function () { const r = document.getElementById("g").getBoundingClientRect(); return { w: Math.ceil(r.width), h: Math.ceil(r.height) }; });
    await sheet.setViewportSize({ width: box.w, height: Math.min(box.h, 4000) });
    // 칸이 서른둘이라 PNG로는 한 장에 6MB가 넘습니다: JPEG로 저장합니다(저장소의 크기)
    const file = "vfx_neon_" + biome.id + "_" + TAG + ".jpg";
    await sheet.screenshot({ path: path.join(OUT_DIR, file), fullPage: true, type: "jpeg", quality: 90 });
    await sheet.close();
    console.log("  화면: docs/style/compare/" + file + " (" + shots.length + "칸)");
  }

  // ── 성능: 그리기 호출과 프레임 시간(끔 / 지금 / 형광). 마지막 층(초록)의 빈 방에서
  const device = await run(function () {
    const gl = window.__t.renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });
  console.log("── 성능(그리는 장치: " + device + ") ──");
  const PERF = [{ id: "off", label: "끔", style: "off", hit: "cyan" }, STYLES[0], STYLES[1]];
  // (1) 그리기 호출: 알갱이와 파편이 상한까지, 초승달·빛 기둥·잔상 셋이 같이 떠 있을 때의 한 프레임(본 그림 + 그림자 + 빛 번짐용 그림을 다 더한 수)
  const calls = await run(function (styles) {
    const t = window.__t;
    const out = {};
    const p = t.player.position, f = t.front(1.7);
    for (const s of styles) {
      t.setStyle(s); t.vfx.stepVfx(1);
      for (let i = 0; i < 80; i++) t.vfx.hitFx(f.x + i * 0.01, f.z, p.x, p.z, 0.5, true);
      for (let i = 0; i < 30; i++) t.vfx.debrisFx(f.x, f.z, 0x4a4458, 14, 0.5, 1.4);
      t.vfx.slashFx(t.player, 2.6, 1.7);
      t.vfx.levelUpFx();
      const meshes = t.actorMeshes();
      if (meshes) for (let i = 0; i < 3; i++) t.vfx.ghostFx(meshes);
      t.vfx.stepVfx(0.02);
      t.renderer.info.reset();
      t.renderFrame();
      const info = t.vfx.vfxInfo();
      // 한 프레임을 그리는 시간: 그려 달라고 한 뒤 그래픽 카드가 다 그릴 때까지 기다린 시간의 평균(40번)
      const gl = t.renderer.getContext();
      const t0 = performance.now();
      for (let i = 0; i < 40; i++) { t.renderFrame(); gl.finish(); }
      const ms = (performance.now() - t0) / 40;
      out[s.id] = { calls: t.renderer.info.render.calls, triangles: t.renderer.info.render.triangles, sparks: info.sparks, debris: info.debris, ghosts: info.ghosts, glow: info.glow, ms: Math.round(ms * 100) / 100 };
      t.renderer.info.reset();
      t.vfx.clearVfx(); t.vfx.stepVfx(0);
    }
    return out;
  }, PERF);
  for (const s of PERF) {
    const c = calls[s.id];
    console.log("  " + s.label.padEnd(8) + " 떠 있는 것: 알갱이 " + c.sparks + " · 파편 " + c.debris + " · 잔상 " + c.ghosts + " · 빛 번짐에 넣음 " + (s.style === "off" ? "-" : c.glow ? "예" : "아니오") + " · 한 프레임을 그리는 시간 " + c.ms + "ms");
  }
  // 그리기 호출만 따로(한 프레임)
  const one = await run(function (styles) {
    const t = window.__t;
    const out = {};
    const p = t.player.position, f = t.front(1.7);
    for (const s of styles) {
      t.setStyle(s); t.vfx.stepVfx(1);
      for (let i = 0; i < 80; i++) t.vfx.hitFx(f.x + i * 0.01, f.z, p.x, p.z, 0.5, true);
      for (let i = 0; i < 30; i++) t.vfx.debrisFx(f.x, f.z, 0x4a4458, 14, 0.5, 1.4);
      t.vfx.slashFx(t.player, 2.6, 1.7);
      t.vfx.levelUpFx();
      const meshes = t.actorMeshes();
      if (meshes) for (let i = 0; i < 3; i++) t.vfx.ghostFx(meshes);
      t.vfx.stepVfx(0.02);
      t.renderer.info.reset();
      t.renderFrame();
      out[s.id] = { calls: t.renderer.info.render.calls, triangles: t.renderer.info.render.triangles };
      t.vfx.clearVfx(); t.vfx.stepVfx(0);
    }
    return out;
  }, PERF);
  console.log("  한 프레임의 그리기 호출 / 삼각형: " + PERF.map(function (s) { return s.label + " " + one[s.id].calls + " / " + one[s.id].triangles; }).join("  ·  "));

  // (2) 실제로 돌리며: 프레임마다 타격 섬광 여섯(치명타)과 파편을 쏟아 상한에 붙여 두고 3초 동안의 프레임 간격을 잽니다
  const client = await context.newCDPSession(page);
  for (const rate of [1, 4]) {
    await client.send("Emulation.setCPUThrottlingRate", { rate: rate });
    await page.waitForTimeout(300);
    const line = [];
    for (const s of PERF) {
      const r = await run(function (s) {
        const t = window.__t;
        t.setStyle(s);
        t.vfx.freezeVfx(false);
        const p = t.player.position, f = t.front(1.7);
        const meshes = t.actorMeshes();
        return new Promise(function (resolve) {
          const gaps = [];
          let last = performance.now(), n = 0;
          const start = last;
          const tick = function (now) {
            gaps.push(now - last); last = now; n += 1;
            for (let i = 0; i < 6; i++) t.vfx.hitFx(f.x + Math.random(), f.z + Math.random() - 0.5, p.x, p.z, 0.5, true);
            t.vfx.debrisFx(f.x, f.z, 0x4a4458, 8, 0.5, 1.4);
            if (n % 8 === 0) t.vfx.slashFx(t.player, 2.6, 1.7);
            if (n % 5 === 0 && meshes) t.vfx.ghostFx(meshes);
            if (n % 30 === 0) { t.vfx.levelUpFx(); t.vfx.perkFx(2); }
            if (now - start < 3000) requestAnimationFrame(tick);
            else {
              const list = gaps.slice(10).sort(function (a, b) { return a - b; });
              const mean = list.reduce(function (a, b) { return a + b; }, 0) / list.length;
              t.vfx.freezeVfx(true); t.vfx.clearVfx(); t.vfx.stepVfx(0);
              resolve({ fps: Math.round(1000 / mean * 10) / 10, mean: Math.round(mean * 100) / 100, p95: Math.round(list[Math.floor(list.length * 0.95)] * 100) / 100, worst: Math.round(list[list.length - 1] * 100) / 100 });
            }
          };
          requestAnimationFrame(tick);
        });
      }, s);
      line.push(s.label + " " + r.fps + "fps(평균 " + r.mean + "ms · 95% " + r.p95 + "ms · 가장 긴 " + r.worst + "ms)");
    }
    console.log("  CPU " + (rate === 1 ? "그대로   " : "4배 느리게") + ": " + line.join("  ·  "));
  }
  await client.send("Emulation.setCPUThrottlingRate", { rate: 1 });
}

if (errors.length) { console.log("페이지 오류 " + errors.length + "건:"); for (const e of errors.slice(0, 8)) console.log("  " + e); }
process.exit(errors.length ? 1 : 0);
