// ─────────────────────────────────────────────
// G-5단계 해의 방향과 그림자 길이: 비교 화면과 측정(게임 코드가 아닙니다. 2026-12-02)
//
//   node tools/capture-sun.mjs [꼬리표]   → docs/style/compare/sun_dir_<꼬리표>.png, sun_check_<꼬리표>.png, sun_side_<꼬리표>.png
//
// sun_dir    방향 셋(지금 약 53도 / 비스듬히 뒤 25도 / 똑바로 뒤 0도) × 그림자 길이 넷(지금 0.556 / 0.8 / 1.0 / 1.2배) = 12칸.
//            초록 구간의 같은 방, 같은 자리에 플레이어·몹(근접, 사수)·황금 상자(모형)·화로 기둥이 함께 보이게 가로 타일 8칸으로 당긴 화면입니다(envmat_pillar와 같은 방식)
// sun_check  지금 / 똑바로 뒤·1.2배(가장 많이 달라지는 조합)를 게임의 확대로: 탑의 방(화면 가장자리에 몹을 세워 그림자가 잘리는지), 보스 방(용), 정비소, 시작 로비
// sun_side   "똑바로 뒤"에서 해와 직각인 면(기둥의 좌우 옆면): 기둥이 화면 가장자리에 오게 서서 크게 자른 화면(지금 / 25도 / 0도)
// 재는 것
//   칸마다  캐릭터의 그림자 가운데 몸에 가려지는 비율(몸을 "보이지 않지만 그림자는 드리우는" 상태로 그려 그림자 전체를 찾고, 그 가운데 몸이 덮는 픽셀을 셉니다),
//           캐릭터와 몹(근접)의 몸에서 먹 그림자가 덮는 픽셀의 비율(먹 그림자를 껐을 때보다 휘도가 25% 넘게 낮은 픽셀)
//   그림자가 그려지는 범위: 해의 설정마다 그림자용 카메라가 바닥에서 덮는 범위(해 쪽 / 반대쪽 / 좌우)와 화면에 보이는 바닥의 범위, 해 쪽 끝이 앞쪽 범위(near)에 잘리는 거리
//   화면 가장자리에 세운 몹들의 그림자가 있는지(픽셀 수), 용의 그림자의 픽셀 수
//   해와 직각인 면의 깜빡임: 기둥의 몸통이 덮는 픽셀의 휘도가 프레임 사이에 얼마나 달라지는지(지금과 0도를 견줍니다)
//   그리기 호출 수와 삼각형 수(같은 장면에서 설정마다)
// **CONFIG.sun이나 scene.js의 해를 고치면 다시 돌립니다**(지금 판은 v1)
// (2026-12-04: 그림자가 그려지는 범위를 "조명 주변 ±18칸"에서 "화면에 보이는 바닥을 덮는 네모"로 고쳤습니다. 이 도구의 "범위" 계산(coverage)은 그전의 ±half 네모를 기준으로 한 것이라
//  지금은 어림값입니다: 범위와 "화면 안의 몹에 그림자가 없는지"는 tools/capture-sundr.mjs가 잽니다. "오른쪽 아래" 후보와 두 방식의 비교도 그 도구입니다)
// ─────────────────────────────────────────────
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "docs", "style", "compare");
const TAG = process.argv[2] || "v1";
const PORT = 5199;
const SEED = 20261122;

function seedRandom(seed) {
  let a = seed >>> 0;
  Math.random = function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  window.__reseed = function (value) { a = value >>> 0; };
}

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
    page.on("console", function (message) {
      const url = message.location().url || "";
      if (message.type() === "error" && !url.endsWith("/favicon.ico")) errors.push(message.text() + " @ " + url);
    });
    await page.addInitScript(seedRandom, SEED);
    await page.goto("http://localhost:" + PORT + "/", { waitUntil: "networkidle" });
    await page.waitForTimeout(1200);
    await page.addStyleTag({ content: "#devToggle, #devPanel, #hud { display: none !important; }" });
    const file = function (name) { return path.join(OUT_DIR, "sun_" + name + "_" + TAG + ".png"); };

    const sheet = async function (name, shots, cols, title, width) {
      const pageB = await context.newPage();
      const cells = shots.map(function (s) {
        return "<figure><img src=\"data:image/png;base64," + s.buffer.toString("base64") + "\"><figcaption>" + s.label + "</figcaption></figure>";
      }).join("");
      await pageB.setContent("<style>body{margin:0;display:inline-block;background:#0d0f14;color:#e9edf2;font:15px sans-serif;padding:14px}h1{font-size:17px;margin:0 0 10px}" +
        ".g{display:grid;grid-template-columns:repeat(" + cols + ",auto);gap:8px;width:max-content}figure{margin:0}img{display:block;width:" + width + "px}figcaption{padding:4px 0 6px;max-width:" + width + "px}</style>" +
        "<h1>" + title + "</h1><div class=g>" + cells + "</div>");
      const box = await pageB.locator("body").boundingBox();
      await pageB.setViewportSize({ width: Math.ceil(box.width), height: Math.ceil(box.height) });
      await pageB.locator("body").screenshot({ path: file(name), type: "png" });
      await pageB.close();
      console.log("저장:", path.relative(ROOT, file(name)));
    };

    const setup = await page.evaluate(async function (args) {
      const { CONFIG } = await import("/src/config.js");
      const { game, enemies, room } = await import("/src/state.js");
      const { startRun, startBoss, skipTower } = await import("/src/run.js");
      const { clearEnemies, spawnMob, poseSignal } = await import("/src/enemy.js");
      const { player, playerActor, playerBodyParts, updatePlayer } = await import("/src/player.js");
      const { mouse, keys } = await import("/src/input.js");
      const { setDoorKinds, collide, buildRoom } = await import("/src/room.js");
      const { openLobby, unsealMainGate } = await import("/src/lobby.js");
      const { clearErosion } = await import("/src/erosion.js");
      const { makeChestDummy } = await import("/src/chest.js");
      const sceneModule = await import("/src/scene.js");
      const { renderFrame } = await import("/src/postfx.js");
      const { updateRim } = await import("/src/rim.js");
      const { updateInk } = await import("/src/ink.js");
      const { debugPetsOff } = await import("/src/pet.js");
      const { pillarKit } = await import("/src/envlook.js");
      const { perfStats, perfFrameStart, perfFrameEnd } = await import("/src/perf.js");
      const V3 = player.position.constructor;
      const scene = sceneModule.scene;
      const renderer = sceneModule.renderer;
      const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
      const T = window.__sun = { props: [], mobs: {}, edge: [] };
      CONFIG.rooms.eliteRelicChance = 0;
      debugPetsOff(true);
      for (let i = 0; i < 100 && !pillarKit(); i++) await wait(50);
      const now = { angle: CONFIG.sun.angle, shadow: CONFIG.sun.shadow };

      T.face = function (nx, ny) {
        for (const code in keys) keys[code] = false;
        mouse.ndc.set(nx, ny);
        for (let i = 0; i < 30; i++) updatePlayer(1 / 60);
        mouse.ndc.set(0, 0);
      };
      // 해의 설정(적지 않으면 지금 값)
      T.sun = function (angle, shadow) {
        CONFIG.sun.angle = angle === null || angle === undefined ? now.angle : angle;
        CONFIG.sun.shadow = shadow === null || shadow === undefined ? now.shadow : shadow;
        sceneModule.followTarget(player.position, 0, 0, mouse.ndc);   // 해를 바로 옮깁니다(게임에서는 다음 프레임에 옮겨집니다)
        return sceneModule.sunInfo();
      };
      const followBase = { edgeTiles: CONFIG.camera.follow.edgeTiles, lookAhead: CONFIG.camera.follow.lookAhead };
      T.zoom = function (tiles, close) {
        const follow = CONFIG.camera.follow;
        follow.viewTilesRange = [2, 40];
        follow.viewTilesAcross = tiles;
        follow.edgeTiles = close ? 8 : followBase.edgeTiles;
        follow.lookAhead = close ? 0 : followBase.lookAhead;
        sceneModule.changeViewTiles(0);
      };
      T.stand = function (x, z) { player.position.set(x, 0, z); T.face(0, -0.6); };
      T.screenAt = function (x, y, z) {
        const v = new V3(x, y, z).project(sceneModule.camera);
        return { x: (v.x * 0.5 + 0.5) * window.innerWidth, y: (-v.y * 0.5 + 0.5) * window.innerHeight };
      };

      // 탑의 방(초록 구간. 가로 17타일, 기둥 셋 이상인 첫 방). 기둥 하나의 옆에 캐릭터, 몹 둘, 황금 상자(모형)를 놓습니다
      T.tower = async function () {
        window.__reseed(args.seed);
        startRun("sword");
        clearEnemies();
        game.paused = true;
        await wait(1700);
        game.buffs.invuln = 0; game.invuln = 0; game.time = 9999;
        const t = CONFIG.env.tileSize;
        let seed = 0;
        for (seed = 1; seed < 400; seed++) {
          buildRoom({ kind: "normal", seed: seed });
          if (Math.round(room.halfW * 2 / t) === 17 && room.pillars.length >= 3) break;
        }
        setDoorKinds(["elite", "normal"]);
        CONFIG.env.biome = "green";
        const { repaintRoom } = await import("/src/room.js");
        repaintRoom();
        // 방 한가운데와 가장 가까운 기둥
        const pillar = room.pillars.slice().sort(function (a, b) { return Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z); })[0];
        const side = pillar.x > 0 ? -1 : 1;   // 방 가운데 쪽
        T.pillar = pillar;
        T.side = side;
        T.home = { x: pillar.x + side * 2.6, z: pillar.z + 0.6 };
        player.position.set(T.home.x, 0, T.home.z);
        T.face(0, -0.6);
        const put = function (dx, dz) { const v = new V3(pillar.x + side * dx, 0, pillar.z + dz); collide(v, 0.6); return v; };
        const look = function (e) { e.group.rotation.y = Math.atan2(player.position.x - e.group.position.x, player.position.z - e.group.position.z); poseSignal(e, "none", 0); };
        T.mobs.melee = spawnMob("melee", put(4.9, -0.9));
        T.mobs.shooter = spawnMob("shooter", put(1.2, 2.6));
        look(T.mobs.melee); look(T.mobs.shooter);
        const chest = makeChestDummy();
        const at = put(4.4, 2.2);
        chest.object.position.set(at.x, 0, at.z);
        scene.add(chest.object);
        T.props.push(chest.object);
        return { seed: seed, halfW: room.halfW, halfH: room.halfH, pillars: room.pillars.length, pillar: { x: pillar.x, z: pillar.z, size: pillar.size }, side: side, home: T.home };
      };
      // 화면 가장자리에 몹을 세웁니다(그림자가 잘리는지 보려고). 캐릭터 기준의 자리들
      T.edgeMobs = function (spots) {
        for (const e of T.edge) e.group.visible = false;
        T.edge = [];
        for (const s of spots) {
          const v = new V3(player.position.x + s[0], 0, player.position.z + s[1]);
          v.x = Math.max(-room.halfW + 1, Math.min(room.halfW - 1, v.x));
          v.z = Math.max(-room.halfH + 1, Math.min(room.halfH - 1, v.z));
          collide(v, 0.6);
          const e = spawnMob("melee", v);
          poseSignal(e, "none", 0);
          e.label = s[2];
          T.edge.push(e);
        }
      };

      // ── 측정 ──
      const canvas = document.createElement("canvas");
      const lin = new Float32Array(256);
      for (let i = 0; i < 256; i++) { const c = i / 255; lin[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
      const grab = function () {
        updateRim();
        updateInk();
        renderFrame();
        canvas.width = renderer.domElement.width;
        canvas.height = renderer.domElement.height;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(renderer.domElement, 0, 0);
        return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      };
      const lumAt = function (data, i) { return 0.2126 * lin[data[i * 4]] + 0.7152 * lin[data[i * 4 + 1]] + 0.0722 * lin[data[i * 4 + 2]]; };

      // 몸의 재질들을 "보이지 않지만 그림자는 드리우는" 상태로(색과 깊이를 쓰지 않습니다. 그림자용 그림에는 그대로 들어갑니다)
      const ghost = function (mats, on) { for (const m of mats) { m.colorWrite = !on; m.depthWrite = !on; } };
      // holder(캐릭터나 적의 그룹) 아래에서 mats에 없는 재질을 쓰는 메시(외곽선, 균열, 꼬리표)를 숨기거나 되돌립니다
      const extras = function (holder, mats, hide) {
        holder.traverse(function (child) {
          if (!child.isMesh && !child.isSprite) return;
          if (mats.indexOf(child.material) >= 0) return;
          if (hide) { child.userData.sunKeep = child.visible; child.visible = false; }
          else if (child.userData.sunKeep !== undefined) { child.visible = child.userData.sunKeep; delete child.userData.sunKeep; }
        });
      };
      // 그 몸의 그림자: 전체 픽셀 수, 그 가운데 몸이 덮는 픽셀의 비율, 보이는 그림자의 픽셀 수
      const shadowStats = function (mats, holder) {
        const shown = grab();                    // 그대로
        const paintKeep = mats.map(function (m) { return { color: m.color.clone(), emissive: m.emissive.clone(), intensity: m.emissiveIntensity }; });
        for (const m of mats) { m.color.set(0x000000); m.emissive.set(0xff00ff); m.emissiveIntensity = 1; }
        const paint = grab();                    // 몸을 한 색으로: 몸이 덮는 픽셀
        mats.forEach(function (m, i) { m.color.copy(paintKeep[i].color); m.emissive.copy(paintKeep[i].emissive); m.emissiveIntensity = paintKeep[i].intensity; });
        ghost(mats, true); extras(holder, mats, true);
        const cast = grab();                     // 몸은 안 보이고 그림자만
        ghost(mats, false); extras(holder, mats, false);
        holder.visible = false;
        const bare = grab();                     // 몸도 그림자도 없음
        holder.visible = true;
        let full = 0, covered = 0;
        for (let i = 0; i < bare.length / 4; i++) {
          const f = lumAt(bare, i), c = lumAt(cast, i);
          if (!(f - c > 0.003 && c < f * 0.75)) continue;   // 그림자가 진 픽셀
          full += 1;
          if (paint[i * 4] > 200 && paint[i * 4 + 2] > 200 && paint[i * 4 + 1] < 120) covered += 1;
        }
        grab();
        return { full: full, visible: full - covered, hidden: full > 0 ? Math.round(covered / full * 100) : 0 };
      };
      // 그 몸에서 먹 그림자가 덮는 픽셀의 비율(먹 그림자를 껐을 때보다 휘도가 25% 넘게 낮은 픽셀)과, 그 픽셀이 몸의 위쪽 절반에 있는 비율
      const inkStats = function (mats) {
        const paintKeep = mats.map(function (m) { return { color: m.color.clone(), emissive: m.emissive.clone(), intensity: m.emissiveIntensity }; });
        for (const m of mats) { m.color.set(0x000000); m.emissive.set(0xff00ff); m.emissiveIntensity = 1; }
        const paint = grab();
        mats.forEach(function (m, i) { m.color.copy(paintKeep[i].color); m.emissive.copy(paintKeep[i].emissive); m.emissiveIntensity = paintKeep[i].intensity; });
        const on = grab();
        CONFIG.ink.enabled = false;
        const off = grab();
        CONFIG.ink.enabled = true;
        const w = renderer.domElement.width;
        let body = 0, inked = 0, minY = 1e9, maxY = -1;
        const rows = [];
        for (let i = 0; i < paint.length / 4; i++) {
          if (!(paint[i * 4] > 200 && paint[i * 4 + 2] > 200 && paint[i * 4 + 1] < 120)) continue;
          body += 1;
          const y = Math.floor(i / w);
          minY = Math.min(minY, y); maxY = Math.max(maxY, y);
          if (lumAt(on, i) < lumAt(off, i) * 0.75) { inked += 1; rows.push(y); }
        }
        const mid = (minY + maxY) / 2;
        let top = 0;
        for (const y of rows) if (y < mid) top += 1;
        grab();
        return { body: body, inked: body > 0 ? Math.round(inked / body * 1000) / 10 : 0, top: inked > 0 ? Math.round(top / inked * 100) : 0 };
      };
      const playerMats = function () { const actor = playerActor(); return actor ? actor.materials : [playerBodyParts().body.material]; };
      T.cell = function () {
        const out = { shadow: shadowStats(playerMats(), player), ink: inkStats(playerMats()) };
        const e = T.mobs.melee;
        out.mobShadow = shadowStats(e.bodyMats || [e.mat], e.group);
        out.mobInk = inkStats(e.bodyMats || [e.mat]);
        return out;
      };
      T.edgeShadows = function () {
        return T.edge.map(function (e) {
          const s = shadowStats(e.bodyMats || [e.mat], e.group);
          const at = T.screenAt(e.group.position.x, 0, e.group.position.z);
          return { label: e.label, x: Math.round(e.group.position.x - player.position.x), z: Math.round(e.group.position.z - player.position.z), screen: [Math.round(at.x), Math.round(at.y)], full: s.full };
        });
      };
      T.bossShadow = function () {
        const boss = enemies.find(function (e) { return e.kind === "boss"; });
        if (!boss) return null;
        const mats = [];
        boss.group.traverse(function (child) { if (child.isMesh && child.castShadow && mats.indexOf(child.material) < 0) mats.push(child.material); });
        return shadowStats(mats, boss.group);
      };
      // 그림자가 그려지는 범위(바닥에서. 캐릭터 기준)와 화면에 보이는 바닥의 범위
      T.coverage = function () {
        const info = sceneModule.sunInfo();
        const dir = new V3().fromArray(info.direction);
        const flat = Math.hypot(dir.x, dir.z);
        const elev = Math.atan2(dir.y, flat);
        const dist = new V3().fromArray(info.offset).length();
        // 해 쪽으로 d칸 떨어진 바닥의 점: 그림자용 카메라의 위아래 범위 = d × sin(높이각), 해에서의 깊이 = 거리 − d × cos(높이각)
        const along = info.half / Math.sin(elev);                                   // 해 쪽·반대쪽으로 덮는 거리
        const nearCut = (dist - info.near) / Math.cos(elev);                        // 해 쪽으로 이보다 먼 바닥은 앞쪽 범위(near)보다 해에 가깝습니다
        // 화면의 네 귀퉁이가 보는 바닥의 점(캐릭터 기준)
        const cam = sceneModule.camera;
        const near = new V3(), far = new V3();
        const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (c) {
          near.set(c[0], c[1], -1).unproject(cam); far.set(c[0], c[1], 1).unproject(cam);
          const d = far.sub(near); const t0 = -near.y / d.y;
          return [near.x + d.x * t0 - player.position.x, near.z + d.z * t0 - player.position.z];
        });
        // 그 점들이 그림자의 범위 안인지: 해의 방위각을 축으로 한 좌표로 바꿉니다(u = 해 쪽, v = 그 옆)
        const ux = dir.x / flat, uz = dir.z / flat;
        let worst = 0, out = 0;
        for (const c of corners) {
          const u = c[0] * ux + c[1] * uz, v = -c[0] * uz + c[1] * ux;
          const over = Math.max(Math.abs(u) - Math.min(along, nearCut), Math.abs(v) - info.half);
          if (over > 0) out += 1;
          worst = Math.max(worst, over);
        }
        const r1 = function (v) { return Math.round(v * 10) / 10; };
        return { elev: r1(elev * 180 / Math.PI), along: r1(along), side: info.half, nearCut: r1(nearCut), cornersOut: out, worst: r1(worst), corners: corners.map(function (c) { return [r1(c[0]), r1(c[1])]; }) };
      };
      // 해와 직각인 면이 카메라가 움직일 때 깜빡이는지: 캐릭터를 조금씩 옮겨 카메라와 해가 따라가게 하면서(게임의 followTarget 그대로)
      // 기둥의 몸통 블록의 옆면(캐릭터 쪽을 보는 면. 몸통 블록의 한 변은 기둥의 크기 × 1.66) 위의 점들을 화면으로 옮겨 휘도를 읽습니다.
      // 프레임마다의 평균을 모아 가장 작은 값 · 가장 큰 값 · 그 차이(평균에 대한 %)를 돌려줍니다. 면 안에서의 흩어짐(얼룩)은 한 프레임에서의 가장 큰 값 ÷ 가장 작은 값
      T.sideFace = function (frames) {
        const p = T.pillar;
        const faceX = p.x + T.side * 0.83 * p.size;
        const keep = player.position.clone();
        const w = renderer.domElement.width, h = renderer.domElement.height;
        const means = [];
        let spread = 0;
        for (let f = 0; f < frames; f++) {
          player.position.x = keep.x + Math.sin(f / frames * Math.PI * 2) * 0.6;
          player.position.z = keep.z + Math.cos(f / frames * Math.PI * 2) * 0.4;
          for (let k = 0; k < 6; k++) sceneModule.followTarget(player.position, 0, 1 / 60, mouse.ndc);
          const data = grab();
          const values = [];
          for (const y of [1.3, 1.45, 1.6, 1.75]) {
            for (const dz of [-0.55, -0.3, 0, 0.3, 0.55]) {
              const at = T.screenAt(faceX, y, p.z + dz * p.size);
              const px = Math.round(at.x), py = Math.round(at.y);
              if (px < 0 || py < 0 || px >= w || py >= h) continue;
              values.push(lumAt(data, py * w + px));
            }
          }
          if (values.length === 0) continue;
          means.push(values.reduce(function (a, b) { return a + b; }, 0) / values.length);
          spread = Math.max(spread, Math.max.apply(null, values) / Math.max(1e-5, Math.min.apply(null, values)));
        }
        player.position.copy(keep);
        for (let k = 0; k < 30; k++) sceneModule.followTarget(player.position, 0, 1 / 60, mouse.ndc);
        const lo = Math.min.apply(null, means), hi = Math.max.apply(null, means);
        const mean = means.reduce(function (a, b) { return a + b; }, 0) / means.length;
        return { frames: means.length, mean: Math.round(mean * 10000) / 10000, lo: Math.round(lo * 10000) / 10000, hi: Math.round(hi * 10000) / 10000, swing: Math.round((hi - lo) / Math.max(1e-5, mean) * 1000) / 10, spread: Math.round(spread * 100) / 100 };
      };
      // 캐릭터에게서 옆으로 멀리 떨어진 몹의 그림자가 어디서부터 그려지지 않는지: 캐릭터를 방의 왼쪽에 세우고 오른쪽으로 dist칸마다 몹을 세워 그림자의 픽셀 수를 셉니다
      T.farMobs = function (dists) {
        for (const e of T.edge) e.group.visible = false;
        T.edge = [];
        for (const d of dists) {
          const v = new V3(player.position.x + d, 0, player.position.z + 0.5);
          if (Math.abs(v.x) > room.halfW - 0.8) continue;
          collide(v, 0.6);
          const e = spawnMob("melee", v);
          poseSignal(e, "none", 0);
          e.label = "옆으로 " + d + "칸";
          T.edge.push(e);
        }
      };
      // 그리기 호출 수와 삼각형 수(한 프레임)
      T.draws = function () {
        perfFrameStart();
        renderFrame();
        perfFrameEnd();
        const s = perfStats();
        return { calls: s.calls, triangles: s.triangles };
      };
      T.boss = async function () {
        for (const prop of T.props) scene.remove(prop);
        T.props = [];
        clearEnemies(); clearErosion();
        window.__reseed(args.seed);
        game.character = "sword";
        game.paused = false;
        startBoss();
        await wait(2800);
        const boss = enemies.find(function (e) { return e.kind === "boss"; });
        boss.group.position.set(0, 0, -3);
        boss.group.rotation.y = 0.5;
        boss.state = "chase"; boss.thinkLeft = 999;
        game.paused = true;
        game.buffs.invuln = 0; game.invuln = 0;
        player.position.set(7, 0, 4);
        T.face(-0.4, 0.5);
        mouse.ndc.set(0, 0);
      };
      T.lobby = async function (stage) {
        clearEnemies(); clearErosion();
        game.phase = "lobby";
        game.lobbyStage = stage;
        game.gateUnsealed = false;
        game.paused = true;
        openLobby({ onExit: function () {} });
        if (stage === "after") unsealMainGate(true);
        player.position.set(0, 0, 2);
        T.face(0, -0.6);
        await wait(300);
      };
      return { now: now, steps: { angle: CONFIG.sun.angleSteps, shadow: CONFIG.sun.shadowSteps }, sun: sceneModule.sunInfo() };
    }, { seed: SEED });

    const E = function (fn, arg) { return page.evaluate(fn, arg); };
    console.log("지금 해: 방향 " + setup.now.angle + "도 · 그림자 길이 " + setup.now.shadow + " → 자리 " + JSON.stringify(setup.sun.offset) + " (그전의 자리 [8,18,6]과 " + (JSON.stringify(setup.sun.offset) === "[8,18,6]" ? "똑같음" : "다름!") + ")");
    console.log("그림자용 카메라: 좌우·위아래 ±" + setup.sun.half + "칸 · 앞뒤 " + setup.sun.near + " ~ " + setup.sun.far + "칸 · 그림 " + setup.sun.mapSize + "픽셀 · bias " + setup.sun.bias + " · normalBias " + setup.sun.normalBias);
    const ANGLES = [{ v: setup.steps.angle[0], name: "지금(약 53도)" }, { v: setup.steps.angle[1], name: "비스듬히 뒤(25도)" }, { v: setup.steps.angle[2], name: "똑바로 뒤(0도)" }];
    const LENGTHS = [{ v: setup.steps.shadow[0], name: "0.556배(지금)" }, { v: setup.steps.shadow[1], name: "0.8배" }, { v: setup.steps.shadow[2], name: "1.0배" }, { v: setup.steps.shadow[3], name: "1.2배" }];
    const setSun = async function (angle, shadow) { const r = await E(function (a) { return window.__sun.sun(a[0], a[1]); }, [angle, shadow]); await page.waitForTimeout(350); return r; };

    const info = await E(function () { return window.__sun.tower(); });
    console.log("방(시드 " + info.seed + "): " + info.halfW * 2 + " × " + info.halfH * 2 + "칸 · 기둥 " + info.pillars + "개 · 가까이 볼 기둥 (" + info.pillar.x.toFixed(1) + ", " + info.pillar.z.toFixed(1) + ") 크기 " + info.pillar.size.toFixed(2));

    // ── 12칸: 가로 타일 8칸으로 당긴 화면 ──
    await E(function () { window.__sun.zoom(8, true); });
    await page.waitForTimeout(1300);
    const center = await E(function () { const T = window.__sun; return T.screenAt(T.pillar.x + T.side * 2.3, 1.0, T.pillar.z + 0.6); });
    const clip = { x: Math.round(Math.max(0, Math.min(1920 - 1160, center.x - 580))), y: Math.round(Math.max(0, Math.min(1080 - 820, center.y - 410))), width: 1160, height: 820 };
    const cells = [];
    const rows = [];
    for (const a of ANGLES) {
      for (const l of LENGTHS) {
        await setSun(a.v, l.v);
        cells.push({ buffer: await page.screenshot({ type: "png", clip: clip }), label: "해 방향 " + a.name + " · 그림자 길이 " + l.name });
        const m = await E(function () { return window.__sun.cell(); });
        const d = await E(function () { return window.__sun.draws(); });
        rows.push({ a: a.name, l: l.name, m: m, d: d });
      }
    }
    await sheet("dir", cells, 4, "해의 방향(줄) × 그림자 길이(칸) · 초록 구간, 같은 방·같은 자리, 가로 타일 8칸으로 당김(캐릭터의 키 1.9칸). 왼쪽 위가 지금", 760);

    // 해와 직각인 면의 깜빡임: 기둥의 몸통(이 화면)과, 기둥이 화면 가장자리에 오게 서서 옆면이 보이는 화면
    const sideRows = [];
    const sideShots = [];
    await E(function () { const T = window.__sun; T.zoom(8, true); T.stand(T.pillar.x + T.side * 6.6, T.pillar.z + 1.2); });
    await page.waitForTimeout(1300);
    const sideAt = await E(function () { const T = window.__sun; return T.screenAt(T.pillar.x, 1.5, T.pillar.z); });
    const sideClip = { x: Math.round(Math.max(0, Math.min(1920 - 520, sideAt.x - 260))), y: Math.round(Math.max(0, Math.min(1080 - 620, sideAt.y - 330))), width: 520, height: 620 };
    for (const a of ANGLES) {
      await setSun(a.v, setup.steps.shadow[2]);
      sideShots.push({ buffer: await page.screenshot({ type: "png", clip: sideClip }), label: "해 방향 " + a.name + " · 그림자 길이 1.0배" });
      sideRows.push({ a: a.name, s: await E(function () { return window.__sun.sideFace(36); }) });
    }
    await sheet("side", sideShots, 3, "기둥의 좌우 옆면(해와 직각인 면): 기둥이 화면 가장자리에 오게 서서 크게 자름 · 가로 타일 8칸", 620);
    await E(function () { const T = window.__sun; T.stand(T.home.x, T.home.z); });

    // ── 게임의 확대: 탑(가장자리의 몹), 보스 방, 정비소, 시작 로비 ──
    const CHECK = [{ a: null, l: null, name: "지금(약 53도 · 0.556배)" }, { a: 0, l: 1.2, name: "똑바로 뒤(0도) · 1.2배" }];
    const checkShots = [];
    await E(function () { const T = window.__sun; T.zoom(20, false); T.stand(0, 0); });
    await page.waitForTimeout(1100);
    await E(function () { window.__sun.edgeMobs([[-18, 0, "왼쪽 끝"], [18, 0, "오른쪽 끝"], [0, -9, "위쪽 끝"], [0, 8, "아래쪽 끝"], [-17, -8, "왼쪽 위"], [17, -8, "오른쪽 위"], [-17, 7, "왼쪽 아래"], [17, 7, "오른쪽 아래"], [-10, 3, "안쪽 왼쪽"], [9, -4, "안쪽 오른쪽"]]); });
    const coverRows = [];
    const edgeRows = [];
    for (const a of ANGLES) {
      for (const l of LENGTHS) {
        await setSun(a.v, l.v);
        coverRows.push({ a: a.name, l: l.name, c: await E(function () { return window.__sun.coverage(); }) });
        if ((a === ANGLES[0] && l === LENGTHS[0]) || l === LENGTHS[3]) edgeRows.push({ a: a.name, l: l.name, e: await E(function () { return window.__sun.edgeShadows(); }) });
      }
    }
    for (const c of CHECK) {
      await setSun(c.a, c.l);
      checkShots.push({ buffer: await page.screenshot({ type: "png" }), label: "탑의 방(화면 가장자리에 몹) · " + c.name });
    }
    // 캐릭터에게서 옆으로 멀리 떨어진 몹: 그림자가 어디서부터 사라지는지(캐릭터를 방의 왼쪽 끝에)
    const farRows = [];
    await E(function () { const T = window.__sun; T.stand(-15.5, 2); });
    await page.waitForTimeout(1100);
    await E(function () { window.__sun.farMobs([10, 14, 17, 19, 21, 23, 26, 29, 31]); });
    for (const a of ANGLES) {
      for (const l of [LENGTHS[0], LENGTHS[3]]) {
        await setSun(a.v, l.v);
        farRows.push({ a: a.name, l: l.name, e: await E(function () { return window.__sun.edgeShadows(); }) });
      }
    }
    await setSun(0, 1.2);
    const farShot = await page.screenshot({ type: "png" });
    await setSun(null, null);
    checkShots.push({ buffer: await page.screenshot({ type: "png" }), label: "캐릭터가 방의 왼쪽 끝 · 오른쪽으로 10 ~ 31칸의 몹 · 지금" });
    checkShots.push({ buffer: farShot, label: "캐릭터가 방의 왼쪽 끝 · 오른쪽으로 10 ~ 31칸의 몹 · 똑바로 뒤(0도) · 1.2배" });
    const bossRows = [];
    await E(function () { return window.__sun.boss(); });
    await page.waitForTimeout(1200);
    for (const c of CHECK) {
      await setSun(c.a, c.l);
      checkShots.push({ buffer: await page.screenshot({ type: "png" }), label: "보스 방(용) · " + c.name });
      bossRows.push({ name: c.name, s: await E(function () { return window.__sun.bossShadow(); }), c: await E(function () { return window.__sun.coverage(); }) });
    }
    for (const stage of [{ id: "after", name: "정비소" }, { id: "start", name: "시작 로비" }]) {
      await E(function (id) { return window.__sun.lobby(id); }, stage.id);
      await page.waitForTimeout(900);
      for (const c of CHECK) {
        await setSun(c.a, c.l);
        checkShots.push({ buffer: await page.screenshot({ type: "png" }), label: stage.name + " · " + c.name });
      }
    }
    await setSun(null, null);
    await sheet("check", checkShots, 2, "해를 옮겼을 때 깨지는 곳이 있는지: 지금 / 똑바로 뒤 · 1.2배(가장 많이 달라지는 조합) · 게임의 확대", 1280);

    // ── 숫자 ──
    console.log("\n칸마다: 캐릭터의 그림자(전체 픽셀 · 그 가운데 몸에 가려지는 비율 · 보이는 픽셀) | 캐릭터의 몸에서 먹 그림자가 덮는 비율(그 가운데 몸의 위쪽 절반에 있는 비율) | 몹(근접)의 그림자 | 몹의 몸의 먹 그림자 | 그리기 호출 · 삼각형");
    for (const row of rows) {
      const m = row.m;
      console.log([row.a, row.l, m.shadow.full + " · " + m.shadow.hidden + "% · " + m.shadow.visible, m.ink.inked + "% (위쪽 " + m.ink.top + "%)",
        m.mobShadow.full + " · " + m.mobShadow.hidden + "% · " + m.mobShadow.visible, m.mobInk.inked + "% (위쪽 " + m.mobInk.top + "%)", row.d.calls + " · " + row.d.triangles].join(" | "));
    }
    console.log("\n그림자가 그려지는 범위(바닥에서. 캐릭터 기준. 칸): 해의 높이각 · 해 쪽과 반대쪽으로 덮는 거리 · 좌우로 덮는 거리 · 해 쪽에서 앞쪽 범위에 잘리는 거리 · 화면의 네 귀퉁이 가운데 범위 밖인 수(가장 많이 벗어난 거리)");
    for (const row of coverRows) {
      const c = row.c;
      console.log([row.a, row.l, c.elev + "도", "±" + c.along, "±" + c.side, c.nearCut, c.cornersOut + "곳 (" + c.worst + "칸)"].join(" | "));
    }
    console.log("  화면의 네 귀퉁이가 보는 바닥(캐릭터 기준 x, z): " + JSON.stringify(coverRows[0].c.corners));
    console.log("\n화면 가장자리에 세운 몹의 그림자(픽셀 수. 0이면 그림자가 그려지지 않은 것). 자리는 캐릭터 기준(x, z)");
    for (const row of edgeRows) console.log("  " + row.a + " · " + row.l + ": " + row.e.map(function (e) { return e.label + "(" + e.x + ", " + e.z + ") " + e.full; }).join(" / "));
    console.log("\n캐릭터에게서 옆(오른쪽)으로 떨어진 몹의 그림자(픽셀 수. 0 = 그려지지 않음. 화면에 보이는 몹만 뜻이 있습니다: 괄호는 화면의 가로 자리)");
    for (const row of farRows) console.log("  " + row.a + " · " + row.l + ": " + row.e.map(function (e) { return e.x + "칸(" + e.screen[0] + ") " + e.full; }).join(" / "));
    console.log("\n용의 그림자(보스 방. 캐릭터는 용에서 약 10칸): 전체 픽셀 · 몸에 가려지는 비율 | 그림자의 범위");
    for (const row of bossRows) console.log("  " + row.name + ": " + (row.s ? row.s.full + " · " + row.s.hidden + "%" : "-") + " | 해 쪽 ±" + row.c.along + " · 좌우 ±" + row.c.side + " · 귀퉁이 밖 " + row.c.cornersOut + "곳");
    console.log("\n기둥의 옆면(캐릭터 쪽을 보는 면. 해가 0도일 때 해와 직각)의 휘도: 카메라가 움직이는 36프레임 동안의 평균 · 가장 작은 값 ~ 가장 큰 값 · 흔들림(평균에 대한 %) · 한 프레임 안에서의 가장 큰 값 ÷ 가장 작은 값(얼룩)");
    for (const row of sideRows) console.log("  " + row.a + " · 그림자 길이 1.0배: " + row.s.mean + " · " + row.s.lo + " ~ " + row.s.hi + " · " + row.s.swing + "% · " + row.s.spread + " (프레임 " + row.s.frames + ")");
    console.log("\n페이지 오류 " + errors.length + "건");
    for (const error of errors) console.log("  " + error);
  } finally {
    await browser.close();
    await server.close();
  }
}

main();
