// ─────────────────────────────────────────────
// 소리 확인(게임 코드가 아닙니다. 2026-12-10)
//
//   node tools/check-sound.mjs [꼬리표]
//
// 개발 서버를 띄우고 실제 페이지에서 본다(소리가 "들리는지"는 사람이 듣는다: 이 도구는 받는 때, 틀라고 한 횟수, 음량 값을 본다):
//   - 처음 불러오기에 소리 파일을 하나도 받지 않는지 → 첫 키 입력 뒤에 효과음 28개와 로비의 배경음을 받는지
//   - 장소마다의 배경음(시작 로비 · 정비소 = lobby / 탑 = tower / 보스전 = boss), 곡이 바뀔 때 겹쳐서 바뀌는지, 같은 곡이면 끊기지 않는지
//   - 이벤트마다 소리를 틀라고 했는지(휘두르기의 번갈아, 맞음, 구르기, 처치, 문, 층 입장, 레벨업, 퍼크 고르기, 상자, 용, 죽음 …)
//   - 같은 소리의 동시 재생 상한, 시간 경고는 한 번, 음소거 키 M, 음량 판, 설정의 저장, 개발자 모드의 소리 확인 버튼
// 꼬리표를 주면 스피커 버튼과 음량 판의 화면을 docs/style/compare/sound_<꼬리표>.png로 남긴다
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const TAG = process.argv[2] || "";
const PORT = 5195;

let passed = 0, failed = 0;
function check(ok, text, extra) {
  if (ok) passed += 1; else failed += 1;
  console.log((ok ? "  통과  " : "  실패  ") + text + (extra !== undefined ? "  → " + JSON.stringify(extra) : ""));
}

const server = await createServer({ root: ROOT, logLevel: "error", server: { port: PORT, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--ignore-gpu-blocklist", "--enable-unsafe-swiftshader", "--autoplay-policy=document-user-activation-required"] });
const errors = [];
try {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on("pageerror", function (error) { errors.push(String(error)); });
  page.on("console", function (m) { if (m.type() === "error" || /불러오지 못했습니다/.test(m.text())) errors.push(m.text()); });
  const soundRequests = [];
  page.on("request", function (r) { if (/\/sounds\//.test(r.url())) soundRequests.push(r.url().replace(/^.*\/sounds\//, "")); });
  await page.goto("http://localhost:" + PORT + "/", { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);

  const info = function () { return page.evaluate(async function () { const s = await import("/src/sound.js"); return s.soundInfo(); }); };
  const log = function () { return page.evaluate(async function () { const s = await import("/src/sound.js"); return JSON.parse(JSON.stringify(s.soundLog)); }); };
  const state = function () { return page.evaluate(async function () { const { game } = await import("/src/state.js"); return { phase: game.phase, stage: game.lobbyStage, paused: game.paused, floor: game.floor, time: game.time }; }); };
  const until = async function (test, max) { const t0 = Date.now(); while (Date.now() - t0 < max) { if (await test()) return true; await page.waitForTimeout(100); } return false; };

  console.log("── 파일과 설정 ──");
  const files = await page.evaluate(async function () { const { CONFIG } = await import("/src/config.js"); return { sfx: CONFIG.sound.sfx, bgm: CONFIG.sound.bgm, bgmVolume: CONFIG.sound.bgmVolume, sfxVolume: CONFIG.sound.sfxVolume, maxSame: CONFIG.sound.maxSame }; });
  const onDisk = readdirSync(path.join(ROOT, "public", "sounds", "sfx")).map(function (f) { return f.replace(/\.mp3$/, ""); }).sort();
  const original = readdirSync(path.join(ROOT, "art", "sound", "sfx")).map(function (f) { return f.replace(/\.mp3$/, ""); }).sort();
  check(files.sfx.length === 28 && files.sfx.indexOf("hit_a") !== -1 && files.sfx.indexOf("hit") !== -1 && JSON.stringify(files.sfx.slice().sort()) === JSON.stringify(onDisk) && onDisk.every(function (n) { return original.indexOf(n) !== -1; }), "효과음 28개(타격 소리 hit_a 포함. 그전의 hit도 남아 있음): 설정의 목록 = public/sounds/sfx의 파일, 전부 원본 art/sound/sfx에 있는 파일(원본의 고르지 않은 후보 hit_b · hit_c는 쓰지 않음)", files.sfx.length);
  check(JSON.stringify(files.bgm) === JSON.stringify({ lobby: "lobby", tower: "tower", boss: "boss" }) && files.bgmVolume === 0.35 && files.sfxVolume === 0.7 && files.maxSame === 4, "배경음 셋(lobby / tower / boss), 기본 음량 0.35 · 0.7, 같은 소리의 상한 4");

  console.log("── 처음 불러오기와 켜기 ──");
  let i = await info();
  check(soundRequests.length === 0 && i.unlocked === false && i.loaded === 0, "처음 불러오기: 소리 파일을 하나도 받지 않음(입력 전에는 꺼져 있음)", { requests: soundRequests.length, unlocked: i.unlocked });
  await page.keyboard.press("KeyD");
  await until(async function () { return (await info()).loaded === 28; }, 8000);
  await page.waitForTimeout(1400);
  i = await info();
  const sfxAsked = soundRequests.filter(function (u) { return u.indexOf("sfx/") === 0; }).length;
  const bgmAsked = soundRequests.filter(function (u) { return u.indexOf("bgm/") === 0; });
  check(i.unlocked && i.context === "running" && i.loaded === 28 && sfxAsked === 28, "첫 키 입력 뒤: 소리가 켜지고 효과음 28개를 받아 풀어 둠", { context: i.context, loaded: i.loaded, requests: sfxAsked });
  check(i.track === "lobby" && bgmAsked.length >= 1 && bgmAsked.every(function (u) { return u === "bgm/lobby.mp3"; }), "배경음: 시작 로비 = lobby만 받음(탑과 보스의 곡은 아직 받지 않음)", bgmAsked);
  const lobbyTrack = i.tracks.find(function (t) { return t.name === "lobby"; });
  check(lobbyTrack && lobbyTrack.level === 1 && Math.abs(lobbyTrack.volume - 0.35) < 0.01 && !lobbyTrack.paused, "로비의 곡이 약 1초에 걸쳐 커져 음량 0.35로 재생 중", lobbyTrack);

  console.log("── 이벤트 ──");
  // 탑 1층으로: 층 입장, 배경음이 겹쳐서 바뀜
  await page.evaluate(async function () { const run = await import("/src/run.js"); const { CONFIG } = await import("/src/config.js"); CONFIG.rooms.eliteRelicChance = 0; run.startRun("sword"); });
  await until(async function () { const s = await state(); return s.phase === "farming"; }, 8000);
  await page.waitForTimeout(350);
  i = await info();
  const mid = { lobby: (i.tracks.find(function (t) { return t.name === "lobby"; }) || {}).level, tower: (i.tracks.find(function (t) { return t.name === "tower"; }) || {}).level };
  check(i.track === "tower" && mid.lobby > 0 && mid.lobby < 1 && mid.tower > 0 && mid.tower < 1, "탑에 들어가면 곡이 tower로: 바뀌는 도중에는 두 곡이 겹쳐 남(크로스페이드)", mid);
  await until(async function () { const s = await state(); return s.phase === "farming" && !s.paused; }, 8000);
  await page.waitForTimeout(1300);
  i = await info();
  const after = i.tracks.map(function (t) { return t.name + ":" + t.level + (t.paused ? "(멈춤)" : ""); });
  check(i.tracks.find(function (t) { return t.name === "tower"; }).level === 1 && i.tracks.find(function (t) { return t.name === "lobby"; }).paused, "1초 뒤: tower만 나고 lobby는 멈춤", after);
  let l = await log();
  check(l.asked.floor_enter === 1, "층 입장 소리 1번(탑 1층)", l.asked.floor_enter);

  // 휘두르기(번갈아), 맞음, 처치, 구르기
  const res = await page.evaluate(async function () {
    const { game, enemies } = await import("/src/state.js");
    const { player } = await import("/src/player.js");
    const combat = await import("/src/combat.js");
    const s = await import("/src/sound.js");
    const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    const before = JSON.parse(JSON.stringify(s.soundLog.asked));
    const d = function (name) { return (s.soundLog.asked[name] || 0) - (before[name] || 0); };
    // 빈 휘두르기 두 번
    for (const e of enemies) e.group.position.set(player.position.x + 30, 0, player.position.z);
    combat.attack(); combat.attack();
    const empty = { swing1: d("swing1"), swing2: d("swing2"), hit: d("hit") + d("hit_a") };
    // 몹 하나를 바로 앞에 놓고 때려서 잡기
    const e = enemies[0];
    e.group.position.set(player.position.x + Math.sin(player.rotation.y) * 1.2, 0, player.position.z + Math.cos(player.rotation.y) * 1.2);
    const count = enemies.length;
    let swings = 0;
    while (enemies.length === count && swings < 12) { combat.attack(); swings += 1; }
    const kill = { swings: swings, hits: d("hit_a") + d("hit_heavy"), oldHit: d("hit"), die: d("enemy_die") };
    // 같은 소리를 한 프레임에 10번: 상한
    const p0 = s.soundLog.played.hit || 0, k0 = s.soundLog.skipped.hit || 0;
    for (let n = 0; n < 10; n++) s.playSound("hit");
    const cap = { played: (s.soundLog.played.hit || 0) - p0, skipped: (s.soundLog.skipped.hit || 0) - k0 };
    await wait(600);
    return { empty: empty, kill: kill, cap: cap };
  });
  check(res.empty.swing1 === 1 && res.empty.swing2 === 1 && res.empty.hit === 0, "휘두르기: swing1 → swing2 번갈아, 빗나가면 맞는 소리 없음", res.empty);
  check(res.kill.hits === res.kill.swings && res.kill.die === 1, "몹을 때리면 휘두를 때마다 맞는 소리, 잡으면 처치 소리 1번", res.kill);
  check(res.cap.played <= 4 && res.cap.played + res.cap.skipped === 10, "같은 소리를 한꺼번에 10번 더: 나고 있는 것까지 4개에서 멈추고 나머지는 내지 않음", res.cap);
  const r0 = (await log()).asked.roll || 0;
  await page.keyboard.press("Space");
  await page.waitForTimeout(500);
  l = await log();
  check((l.asked.roll || 0) - r0 === 1, "구르기 소리 1번", (l.asked.roll || 0) - r0);

  // 맞음, 사수의 발사, 방을 끝내면 레벨업 → 퍼크 고르기 → 문
  const res2 = await page.evaluate(async function () {
    const { game, enemies } = await import("/src/state.js");
    const { hitPlayer, player } = await import("/src/player.js");
    const combat = await import("/src/combat.js");
    const { addXp } = await import("/src/progress.js");
    const s = await import("/src/sound.js");
    const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    const until = async function (test, max) { const t0 = performance.now(); while (!test() && performance.now() - t0 < max) await wait(60); };
    const before = JSON.parse(JSON.stringify(s.soundLog.asked));
    const d = function (name) { return (s.soundLog.asked[name] || 0) - (before[name] || 0); };
    game.invuln = 0; game.roll = 0;
    hitPlayer(4, enemies[0]);
    const hurt = d("hurt");
    addXp(60, "small", player.position);
    for (const e of enemies.slice()) combat.damageEnemy(e, 99999, false);
    await until(function () { return game.picking; }, 9000);
    await wait(1600);
    return { hurt: hurt, die: d("enemy_die"), levelup: d("levelup"), picking: game.picking, door: d("door_open") };
  });
  check(res2.hurt === 1, "맞으면 맞는 소리 1번", res2.hurt);
  check(res2.levelup >= 1 && res2.picking === true && res2.door === 0, "레벨이 오르면 레벨업 소리(막대의 레벨 숫자가 켜질 때). 3택이 떠 있는 동안 문 소리는 아직", res2);
  const p0 = (await log()).asked;
  // 레벨이 여러 번 올랐으면 3택이 이어서 뜹니다: 카드의 등장이 끝난 뒤에 눌러야 고르기입니다(그전의 클릭은 건너뛰기 = 버튼 소리)
  const picks0 = await page.evaluate(async function () { const { game } = await import("/src/state.js"); return game.perkPicks; });
  let clicks = 0;
  while ((await state()).paused && clicks < 8) {
    await page.locator("#shop .pc").first().click();
    clicks += 1;
    await page.waitForTimeout(700);
  }
  await page.waitForTimeout(300);
  l = await log();
  const picks = (await page.evaluate(async function () { const { game } = await import("/src/state.js"); return game.perkPicks; })) - picks0;
  const pickSound = { clicks: clicks, picks: picks, perk_pick: (l.asked.perk_pick || 0) - (p0.perk_pick || 0), ui_click: (l.asked.ui_click || 0) - (p0.ui_click || 0) };
  check(picks >= 1 && pickSound.perk_pick === picks && pickSound.ui_click === clicks - picks, "퍼크 카드를 고르면 퍼크 소리(버튼 소리는 겹쳐 내지 않음. 등장을 건너뛰는 클릭만 버튼 소리)", pickSound);
  check((l.asked.door_open || 0) - (p0.door_open || 0) === 1, "다 고르면 문이 열리는 소리 1번", (l.asked.door_open || 0) - (p0.door_open || 0));

  // 시간 경고: 60초 아래로 처음 내려갈 때 한 번
  const warn = await page.evaluate(async function () {
    const { game } = await import("/src/state.js");
    const s = await import("/src/sound.js");
    const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    const w0 = s.soundLog.asked.time_warning || 0;
    game.time = 60.3;
    await wait(900);
    const first = (s.soundLog.asked.time_warning || 0) - w0;
    await wait(700);
    const still = (s.soundLog.asked.time_warning || 0) - w0;
    game.time = 300;
    return { first: first, still: still };
  });
  check(warn.first === 1 && warn.still === 1, "남은 시간이 60초 아래로 내려갈 때 시간 경고 1번(그 뒤로는 다시 나지 않음)", warn);

  // 정비소: 로비의 곡으로. 제단의 구매 소리
  await page.evaluate(async function () { const run = await import("/src/run.js"); run.skipTower(); });
  await until(async function () { const s = await state(); return s.phase === "lobby" && s.stage === "after" && !s.paused; }, 10000);
  await page.waitForTimeout(1300);
  i = await info();
  check(i.track === "lobby" && i.tracks.find(function (t) { return t.name === "lobby"; }).level === 1, "정비소 = lobby", i.tracks.map(function (t) { return t.name + ":" + t.level; }));
  const buy = await page.evaluate(async function () {
    const { game } = await import("/src/state.js");
    const shop = await import("/src/shop.js");
    const s = await import("/src/sound.js");
    const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    game.time = 200;
    const b0 = s.soundLog.asked.altar_buy || 0, c0 = s.soundLog.asked.ui_click || 0;
    shop.openTimeAltar(function () {});
    await wait(300);
    document.querySelector('#store .stBox[data-page="relic"]').click();
    await wait(300);
    const clickAfterMenu = (s.soundLog.asked.ui_click || 0) - c0;
    document.querySelector("#store #stRelic0").click();
    await wait(300);
    const out = { menuClick: clickAfterMenu, buy: (s.soundLog.asked.altar_buy || 0) - b0, click: (s.soundLog.asked.ui_click || 0) - c0 };
    shop.closeShop();
    game.paused = false;
    return out;
  });
  check(buy.menuClick === 1 && buy.buy === 1 && buy.click === 1, "제단: 박스를 누르면 버튼 소리, 유물을 사면 구매 소리(버튼 소리는 겹쳐 내지 않음)", buy);

  // 보스전: 보스의 곡, 등장의 포효, 패턴의 소리, 죽음
  await page.evaluate(async function () { const run = await import("/src/run.js"); const { game } = await import("/src/state.js"); game.time = 200; run.startBoss(); });
  await until(async function () { const s = await state(); return s.phase === "boss" && !s.paused; }, 10000);
  await page.waitForTimeout(1300);
  i = await info();
  l = await log();
  check(i.track === "boss" && i.tracks.find(function (t) { return t.name === "boss"; }).level === 1 && (l.asked.boss_roar || 0) === 1, "보스전 = boss, 용이 나타날 때 포효 1번", { track: i.track, roar: l.asked.boss_roar });
  const pat = await page.evaluate(async function () {
    const { game, enemies } = await import("/src/state.js");
    const { player } = await import("/src/player.js");
    const boss = await import("/src/boss.js");
    const s = await import("/src/sound.js");
    const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    const before = JSON.parse(JSON.stringify(s.soundLog.asked));
    const d = function (name) { return (s.soundLog.asked[name] || 0) - (before[name] || 0); };
    const dragon = enemies[0];
    const out = {};
    for (const name of ["claw", "charge", "breath"]) {
      game.buffs.invuln = 30;
      player.position.set(dragon.group.position.x, 0, dragon.group.position.z + 9);
      boss.forceBossPattern(name);
      await wait(3600);
    }
    out.claw = d("boss_claw"); out.charge = d("boss_charge"); out.breath = d("boss_breath");
    game.buffs.invuln = 0;
    game.time = 0.05;
    await wait(700);
    out.death = d("death");
    return out;
  });
  check(pat.claw >= 2 && pat.charge >= 1 && pat.breath >= 1, "용의 패턴마다 제 소리: 할퀴기(2연타라 2번씩), 돌진, 브레스(사이에 용이 스스로 고른 패턴의 것도 세어짐)", pat);
  check(pat.death === 1, "시계가 0이 되면 죽음 소리 1번", pat.death);
  await until(async function () { return (await state()).phase === "result"; }, 9000);
  i = await info();
  const duck = i.tracks.find(function (t) { return t.name === "boss"; });
  check(duck && Math.abs(duck.volume - 0.35 * 0.5) < 0.02, "결과 화면: 치던 곡을 절반 크기로 줄여 둠", duck);

  console.log("── 음량과 음소거 ──");
  await page.keyboard.press("KeyR");
  await until(async function () { const s = await state(); return s.phase === "lobby" && s.stage === "start"; }, 8000);
  await page.keyboard.press("KeyM");
  await page.waitForTimeout(1200);
  i = await info();
  const mutedTrack = i.tracks.find(function (t) { return t.name === "lobby"; });
  const mutedPlay = await page.evaluate(async function () { const s = await import("/src/sound.js"); const p0 = s.soundLog.played.hit || 0; s.playSound("hit"); return (s.soundLog.played.hit || 0) - p0; });
  const mutedUi = await page.evaluate(function () { return { box: document.getElementById("soundBox").classList.contains("muted"), text: document.getElementById("soundMute").textContent }; });
  check(i.volume.muted === true && mutedTrack.volume === 0 && mutedPlay === 0 && mutedUi.box && mutedUi.text === "소리 켜기 [M]", "M 키: 음소거(배경음 0, 효과음을 내지 않음, 버튼의 그림이 빗금으로)", { volume: mutedTrack.volume, played: mutedPlay, ui: mutedUi });
  await page.keyboard.press("KeyM");
  await page.waitForTimeout(300);
  // 음량 판: 버튼 → 판 → 미끄럼 막대
  await page.locator("#soundBtn").click();
  await page.waitForTimeout(200);
  const panelOpen = await page.evaluate(function () { const r = document.getElementById("soundPanel").getBoundingClientRect(); const b = document.getElementById("soundBtn").getBoundingClientRect(); return { open: r.width > 0, right: Math.round(innerWidth - r.right), top: Math.round(b.top), btn: Math.round(b.width), swing: 0 }; });
  const swingsBefore = (await log()).asked;
  await page.locator("#soundBgm").fill("20");
  await page.locator("#soundSfx").fill("50");
  await page.locator("#soundSfx").dispatchEvent("change");
  await page.waitForTimeout(300);
  i = await info();
  l = await log();
  const noSwing = (l.asked.swing1 || 0) + (l.asked.swing2 || 0) === (swingsBefore.swing1 || 0) + (swingsBefore.swing2 || 0);
  check(panelOpen.open && Math.abs(i.volume.bgm - 0.2) < 0.001 && Math.abs(i.volume.sfx - 0.5) < 0.001 && noSwing, "스피커 버튼 → 음량 판: 배경음 20% · 효과음 50%로 바뀜(버튼과 판을 눌러도 캐릭터가 공격하지 않음)", { panel: panelOpen, volume: i.volume });
  if (TAG) {
    mkdirSync(OUT_DIR, { recursive: true });
    await page.screenshot({ path: path.join(OUT_DIR, "sound_" + TAG + ".png"), clip: { x: 1920 - 700, y: 0, width: 700, height: 340 } });
    console.log("  화면: docs/style/compare/sound_" + TAG + ".png");
  }
  const saved = await page.evaluate(function () { for (let n = 0; n < localStorage.length; n++) { const v = localStorage.getItem(localStorage.key(n)); if (v && v.indexOf("bgmVolume") !== -1) return JSON.parse(v).settings; } return null; });
  check(saved && saved.bgmVolume === 0.2 && saved.sfxVolume === 0.5 && saved.muted === false, "설정을 기억함(기록과 같은 저장 항목의 settings)", saved);
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  i = await info();
  check(Math.abs(i.volume.bgm - 0.2) < 0.001 && Math.abs(i.volume.sfx - 0.5) < 0.001 && i.unlocked === false, "새로고침 뒤에도 그 음량(다시 첫 입력을 기다림)", i.volume);

  console.log("── 개발자 모드의 소리 확인 ──");
  await page.keyboard.press("Backquote");
  await page.waitForTimeout(300);
  const dev = await page.evaluate(async function () {
    const s = await import("/src/sound.js");
    const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    const buttons = Array.from(document.querySelectorAll("#devSounds button"));
    const sfx = buttons.filter(function (b) { return !b.classList.contains("bgm"); });
    const bgm = buttons.filter(function (b) { return b.classList.contains("bgm"); });
    await wait(1500);   // 방금의 키 입력으로 소리가 켜지고 효과음을 받는 동안
    const a0 = s.soundLog.asked.victory || 0;
    sfx.find(function (b) { return b.dataset.sound === "victory"; }).click();
    bgm.find(function (b) { return b.dataset.sound === "boss"; }).click();
    await wait(1400);
    const on = s.soundInfo();
    bgm.find(function (b) { return b.dataset.sound === "boss"; }).click();
    await wait(1400);
    const back = s.soundInfo();
    return { sfx: sfx.length, bgm: bgm.length, victory: (s.soundLog.asked.victory || 0) - a0, preview: on.track, back: back.track };
  });
  check(dev.sfx === 28 && dev.bgm === 3 && dev.victory === 1 && dev.preview === "boss" && dev.back === "lobby", "효과음 버튼 28개와 배경음 버튼 3개: 누르면 그 소리, 배경음은 그 곡으로 바뀌고 다시 누르면 장소의 곡으로", dev);
} finally {
  await browser.close();
  await server.close();
}
console.log("");
if (errors.length) { console.log("페이지 오류:"); for (const e of errors.slice(0, 8)) console.log("  " + e); }
console.log("확인 " + (passed + failed) + "건 중 통과 " + passed + "건, 실패 " + failed + "건 · 페이지 오류 " + errors.length + "건");
process.exit(failed || errors.length ? 1 : 0);
