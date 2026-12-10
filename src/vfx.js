// ─────────────────────────────────────────────
// VFX(2026-12-10): 타격감과 보상의 연출. 전부 겉모습이고 판정·타이밍·수치를 바꾸지 않습니다.
//
// 색 규칙(디렉터): 흰색 = 타격 / 보라 = 위험·침식 / 금색 = 보상. **어떤 VFX도 적의 공격 예고보다 밝거나 눈에 띄면 안 됩니다**:
//   빛 번짐(블룸)을 걸지 않고, 짧게 뜨고, 밝기를 낮게 둡니다(값은 CONFIG.vfx). 그림자를 드리우지 않습니다
//
//   베기 궤적    slashFx      휘두른(판정이 난) 프레임에 흰 초승달이 휘두른 쪽으로 번지며 0.12초에 사라짐(끝으로 갈수록 옅게)
//   타격 섬광    hitFx        맞은 자리에 작은 흰 섬광 + 흰 불티 몇 개(맞은 적의 흰 번쩍임은 그전부터 enemy.js에 있습니다)
//   피격         hurtFx       캐릭터의 몸이 짧게 붉게(player.js가 hurtLevel()을 읽어 칠함) + 화면 가장자리의 아주 약한 붉은 비네트(#hurtVignette)
//   구르기 잔상  ghostFx      구르는 동안 캐릭터의 그 순간의 모습을 몇 개 남기고 빠르게 지움
//   처치 파편    debrisFx     적의 몸 색의 작은 조각이 튀어 떨어졌다가 작아지며 사라짐
//   레벨업       levelUpFx    캐릭터 자리에 금색 빛 기둥이 0.6초 올라감 + 금색 알갱이
//   퍼크 획득    perkFx       캐릭터 둘레에 그 등급의 색의 반짝임
//
// 만드는 방법: 알갱이는 미리 만들어 둔 자리(오브젝트 풀)를 돌려 씁니다. 빛나는 알갱이 전부가 도형 하나(InstancedMesh. 그리기 호출 1번),
//   파편 전부가 도형 하나입니다. 떠 있는 수의 상한(maxSparks, maxDebris)을 넘으면 새 것을 만들지 않습니다(프레임이 떨어지지 않게).
//   빛나는 알갱이는 색을 더하는 방식(additive)이라 사라질 때 투명도 대신 색을 어둡게 합니다(알갱이마다 다른 밝기를 색 하나로)
// 켜고 끄기: CONFIG.vfx.on. 끄면 새로 만들지 않고, 베기 궤적은 그전의 흰 부채꼴로 돌아갑니다(player.js)
//
// **스타일 둘(디렉터, 2026-12-10. 개발자 모드의 "VFX: 꺼짐 / 지금 / 형광". CONFIG.vfx.style)**:
//   "now"  = 위의 규칙 그대로(흰색 = 타격, 빛 번짐 없음, 예고보다 밝지 않게)
//   "neon" = 형광. 같은 일곱 연출을 같은 시간·크기·개수로 그리되 겉모습만 다릅니다(값은 CONFIG.vfx.neon이 덮어씁니다: look()):
//            타격의 색 = 타격색 후보(시안 / 라임 / 핑크. "흰색 = 타격"을 쓰지 않음), 피격 = 형광 빨강, 파편과 퍼크 = 원래 색의 색상은 그대로 채도·밝기만 올림(vivid()),
//            레벨업 = 형광 노랑에 가까운 금색. 전부 색을 더하는 방식(가산 블렌딩: 겹치면 더 밝아짐. 파편만은 몸의 조각이라 불투명한 채로)이고
//            **빛 번짐(블룸)에 넣습니다**(postfx.js의 setGlow. "예고보다 밝지 않게"를 쓰지 않음). 스타일을 바꾸는 곳은 applyLook() 하나입니다
//   고른 스타일과 타격색은 기억합니다(record.js의 settings.vfxStyle · vfxHitColor)
// 의존: config.js, scene.js, postfx.js, record.js(전투 파일 어디서나 불러 쓸 수 있게. player.js보다 앞)
// ─────────────────────────────────────────────
import * as THREE from "three";
import { CONFIG } from "./config.js";
import { scene, camera } from "./scene.js";
import { setGlow } from "./postfx.js";
import { loadSettings, saveSetting } from "./record.js";

const cfg = CONFIG.vfx;

// 저장해 둔 스타일과 타격색(없으면 설정의 기본값)
(function () {
  const saved = loadSettings();
  if (saved.vfxStyle === "off") cfg.on = false;
  else if (saved.vfxStyle === "now" || saved.vfxStyle === "neon") { cfg.on = true; cfg.style = saved.vfxStyle; }
  if (saved.vfxHitColor && cfg.neon.hitColors[saved.vfxHitColor]) cfg.neon.hitColor = saved.vfxHitColor;
})();

export function vfxOn() { return cfg.on === true; }
// 켜고 끄기만(스타일은 그대로. 도구용: 기억하지 않습니다)
export function setVfx(on) { cfg.on = on === true; if (!cfg.on) clearVfx(); }

// ── 스타일 ──

const STYLES = [{ id: "off", name: "꺼짐" }, { id: "now", name: "지금" }, { id: "neon", name: "형광" }];
function neon() { return cfg.style === "neon"; }
// 지금 스타일의 값: 형광이면 CONFIG.vfx.neon의 같은 이름의 값이 덮어씁니다(적지 않은 값 = 시간·크기·개수는 그대로)
function look(name) {
  const over = neon() ? cfg.neon[name] : null;
  return over ? Object.assign({}, cfg[name], over) : cfg[name];
}
// 타격의 색: 지금 = 흰색 / 형광 = 고른 타격색
function hitColor() { return neon() ? cfg.neon.hitColors[cfg.neon.hitColor].color : CONFIG.colors.impact; }

// 색상(H)은 그대로 두고 채도와 밝기만 올린 색(화면에 보이는 색 = sRGB 기준의 HSL). lightness는 그 값으로, minLightness는 그 값 이상으로.
// grayBelow보다 채도가 낮은 색(일반 등급의 회색)은 색상이 뜻이 없어서 채도를 올리지 않고 grayLightness까지 밝히기만 합니다
const hsl = { h: 0, s: 0, l: 0 };
const vividColor = new THREE.Color();
function vivid(color, v) {
  vividColor.set(color).getHSL(hsl, THREE.SRGBColorSpace);
  if (v.grayBelow !== undefined && hsl.s < v.grayBelow) return vividColor.setHSL(hsl.h, hsl.s, Math.max(hsl.l, v.grayLightness), THREE.SRGBColorSpace);
  const light = v.lightness !== undefined ? v.lightness : Math.max(hsl.l, v.minLightness || 0);
  return vividColor.setHSL(hsl.h, v.saturation, light, THREE.SRGBColorSpace);
}

export function vfxStyle() { return cfg.on ? cfg.style : "off"; }
export function vfxStyleName() { const id = vfxStyle(); return STYLES.find(function (s) { return s.id === id; }).name; }
// 스타일을 바꿉니다("off" / "now" / "neon"). remember = 기억할지(개발자 모드의 버튼만 기억합니다. 도구는 기억하지 않습니다)
export function setVfxStyle(id, remember) {
  if (!STYLES.some(function (s) { return s.id === id; })) return;
  clearVfx();
  cfg.on = id !== "off";
  if (cfg.on) cfg.style = id;
  applyLook();
  if (remember) saveSetting("vfxStyle", id);
}
export function nextVfxStyle() {
  const at = STYLES.findIndex(function (s) { return s.id === vfxStyle(); });
  setVfxStyle(STYLES[(at + 1) % STYLES.length].id, true);
  return vfxStyleName();
}
// 형광의 타격색(후보의 이름: CONFIG.vfx.neon.hitColors)
export function vfxHitColorId() { return cfg.neon.hitColor; }
export function vfxHitColorName() { return cfg.neon.hitColors[cfg.neon.hitColor].name; }
export function setVfxHitColor(id, remember) {
  if (!cfg.neon.hitColors[id]) return;
  clearVfx();
  cfg.neon.hitColor = id;
  applyLook();
  if (remember) saveSetting("vfxHitColor", id);
}
export function nextVfxHitColor() {
  const ids = Object.keys(cfg.neon.hitColors);
  setVfxHitColor(ids[(ids.indexOf(cfg.neon.hitColor) + 1) % ids.length], true);
  return vfxHitColorName();
}

// 도구용: 일어난 횟수와 지금 떠 있는 수
export const vfxLog = { slash: 0, hit: 0, hurt: 0, ghost: 0, debris: 0, levelUp: 0, perk: 0, dropped: 0 };

const rand = function (a, b) { return a + Math.random() * (b - a); };

// ── 빛나는 알갱이(섬광, 불티, 반짝임) ──

// 알갱이의 그림: 부드러운 점 + 가는 십자 빛줄기(작게 쓰면 반짝이는 점, 크게 쓰면 타격의 섬광으로 읽힙니다)
function makeGlintTexture() {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size; canvas.height = size;
  const g = canvas.getContext("2d");
  const half = size / 2;
  const dot = g.createRadialGradient(half, half, 0, half, half, half * 0.55);
  dot.addColorStop(0, "rgba(255,255,255,1)");
  dot.addColorStop(0.35, "rgba(255,255,255,0.55)");
  dot.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = dot;
  g.fillRect(0, 0, size, size);
  g.globalCompositeOperation = "lighter";
  for (const turn of [0, Math.PI / 2]) {
    g.save();
    g.translate(half, half);
    g.rotate(turn);
    const ray = g.createLinearGradient(-half, 0, half, 0);
    ray.addColorStop(0, "rgba(255,255,255,0)");
    ray.addColorStop(0.5, "rgba(255,255,255,0.9)");
    ray.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = ray;
    g.fillRect(-half, -1.5, size, 3);
    g.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const sparkMat = new THREE.MeshBasicMaterial({
  map: makeGlintTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false, fog: false,
});
const sparkMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), sparkMat, cfg.maxSparks);
sparkMesh.frustumCulled = false;
sparkMesh.renderOrder = 6;
sparkMesh.count = 0;
sparkMesh.setColorAt(0, new THREE.Color(0, 0, 0));   // 알갱이마다의 색 칸을 만들어 둡니다
scene.add(sparkMesh);
const sparks = [];   // { x, y, z, vx, vy, vz, gravity, drag, size, grow, life, age, r, g, b, level }

const tmpColor = new THREE.Color();
function addSpark(p) {
  if (!cfg.on) return;
  if (sparks.length >= cfg.maxSparks) { vfxLog.dropped += 1; return; }
  tmpColor.set(p.color);
  sparks.push({
    x: p.x, y: p.y, z: p.z, vx: p.vx || 0, vy: p.vy || 0, vz: p.vz || 0, gravity: p.gravity || 0, drag: p.drag || 0,
    size: p.size, grow: p.grow || 0, life: p.life, age: -(p.delay || 0), r: tmpColor.r, g: tmpColor.g, b: tmpColor.b, level: p.level,
  });
}

// ── 파편(적의 몸 색의 작은 조각) ──

const debrisMat = new THREE.MeshBasicMaterial({ toneMapped: false });
const debrisMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), debrisMat, cfg.maxDebris);
debrisMesh.frustumCulled = false;
debrisMesh.count = 0;
debrisMesh.setColorAt(0, new THREE.Color(0, 0, 0));
scene.add(debrisMesh);
const debris = [];   // { x, y, z, vx, vy, vz, size, age, spinX, spinY, rx, ry, r, g, b, rest }

// ── 베기 궤적 ──

const SLASH_SEGMENTS = 26;
const slashMat = new THREE.MeshBasicMaterial({ color: CONFIG.colors.impact, vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });
const slashMesh = new THREE.Mesh(new THREE.BufferGeometry(), slashMat);
slashMesh.visible = false;
slashMesh.frustumCulled = false;
slashMesh.renderOrder = 4;
let slash = { age: 1, range: 0, arc: 0, flip: false, since: 99 };

// 초승달: 휘두르는 쪽의 끝(앞머리)이 두껍고 밝고, 꼬리로 갈수록 가늘고 옅습니다. 캐릭터의 정면 = +z, 오른쪽 = -x
function buildSlash(range, arc) {
  const c = cfg.slash;
  const position = new Float32Array((SLASH_SEGMENTS + 1) * 2 * 3);
  const color = new Float32Array((SLASH_SEGMENTS + 1) * 2 * 4);
  const index = [];
  for (let i = 0; i <= SLASH_SEGMENTS; i++) {
    const t = i / SLASH_SEGMENTS;                 // 0 = 꼬리(휘두르기 시작한 쪽) → 1 = 앞머리
    const a = (t - 0.5) * arc;
    const inner = range * (1 - c.width * (0.25 + 0.75 * t));
    position.set([Math.sin(a) * range, 0, Math.cos(a) * range, Math.sin(a) * inner, 0, Math.cos(a) * inner], i * 6);
    color.set([1, 1, 1, 0, 1, 1, 1, 0], i * 8);
    if (i < SLASH_SEGMENTS) { const k = i * 2; index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  slashMesh.geometry.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(color, 4));
  geometry.setIndex(index);
  slashMesh.geometry = geometry;
  slash.range = range;
  slash.arc = arc;
}

// 휘두른 순간(판정이 난 프레임)에 부릅니다. parent = 캐릭터의 그룹(조준 방향으로 돌아 있습니다)
export function slashFx(parent, range, arc) {
  if (!cfg.on) return;
  if (range !== slash.range || arc !== slash.arc) buildSlash(range, arc);
  if (slashMesh.parent !== parent) parent.add(slashMesh);
  slash.flip = slash.since > cfg.slash.comboReset ? false : !slash.flip;   // 번갈아 베기: 오른쪽 → 왼쪽, 다음은 왼쪽 → 오른쪽
  slash.since = 0;
  slash.age = 0;
  slashMesh.scale.x = slash.flip ? -1 : 1;
  slashMesh.position.y = cfg.slash.y;
  slashMesh.visible = true;
  paintSlash();
  vfxLog.slash += 1;
}

function paintSlash() {
  const c = look("slash");
  const p = Math.min(1, slash.age / c.time);
  const head = Math.min(1, p / c.sweep);            // 앞머리가 끝까지 번지는 데 걸리는 몫
  const fade = (1 - p) * c.opacity;
  const color = slashMesh.geometry.getAttribute("color");
  for (let i = 0; i <= SLASH_SEGMENTS; i++) {
    const t = i / SLASH_SEGMENTS;
    const behind = head - t;                        // 앞머리에서 얼마나 뒤인지(음수 = 아직 안 번진 곳)
    const alpha = behind < 0 ? 0 : Math.max(0, 1 - behind * c.tail) * fade;
    color.setW(i * 2, alpha);                       // 바깥쪽 끝이 가장 진하고
    color.setW(i * 2 + 1, alpha * c.innerFade);     // 안쪽은 옅게
  }
  color.needsUpdate = true;
}

// ── 타격 섬광 ──

// (x, z) = 맞은 것의 자리, (fromX, fromZ) = 때린 쪽의 자리. 섬광은 맞은 것의 몸에서 때린 쪽으로 조금 나온 자리에 뜹니다
export function hitFx(x, z, fromX, fromZ, radius, crit) {
  if (!cfg.on) return;
  const c = look("hit");
  const tint = hitColor();
  const dx = fromX - x, dz = fromZ - z;
  const d = Math.hypot(dx, dz) || 1;
  const px = x + dx / d * Math.min(radius, d) * 0.7, pz = z + dz / d * Math.min(radius, d) * 0.7;
  const scale = crit ? c.critScale : 1;
  addSpark({ x: px, y: c.height, z: pz, size: c.flashSize * scale * 0.5, grow: c.flashSize * scale * 0.5 / c.flashTime, life: c.flashTime, color: tint, level: c.flashLevel });
  for (let i = 0; i < c.sparks; i++) {
    // 불티: 때린 쪽의 반대(맞은 것의 뒤쪽)로 부채처럼
    const a = Math.atan2(-dx, -dz) + rand(-1.1, 1.1);
    const speed = rand(c.sparkSpeed[0], c.sparkSpeed[1]) * scale;
    addSpark({ x: px, y: c.height, z: pz, vx: Math.sin(a) * speed, vy: rand(0.5, 3), vz: Math.cos(a) * speed, drag: 6, size: c.sparkSize * scale, grow: -c.sparkSize * scale / c.sparkTime * 0.6, life: c.sparkTime, color: tint, level: c.sparkLevel });
  }
  vfxLog.hit += 1;
}

// ── 피격 ──

let hurtAge = 99;
const vignetteEl = typeof document !== "undefined" ? document.getElementById("hurtVignette") : null;

// 플레이어가 맞아서 시간을 잃은 순간
export function hurtFx() {
  if (!cfg.on) return;
  hurtAge = 0;
  vfxLog.hurt += 1;
}
// 몸의 붉은 번쩍임의 세기(0 ~ 1). player.js가 매 프레임 읽어 몸의 재질에 칠합니다
export function hurtLevel() {
  return cfg.on && hurtAge < cfg.hurt.time ? 1 - hurtAge / cfg.hurt.time : 0;
}
// 그 번쩍임의 색과 세기(스타일에 따라 다릅니다. player.js가 같이 읽습니다)
export function hurtColor() { return look("hurt").color; }
export function hurtGlow() { return look("hurt").glow; }
// 몸의 바탕색을 그 색 쪽으로 물들이는 정도(0 ~ 1. 지금 = 0: 빛만 더합니다 / 형광 = 바탕색까지 물들여 흐려지지 않게)
export function hurtTint() { return look("hurt").tint || 0; }

// ── 구르기 잔상 ──

// 잔상 하나 = 그 순간의 캐릭터의 메시들을 그 자세 그대로 세워 둔 것. 뼈대 있는 메시는 뼈의 행렬을 그 순간의 값으로 복사해 얼려 둡니다
// (도형은 원래 것을 같이 쓰고, 뼈의 계산은 그래픽 카드가 하므로 만드는 데 드는 시간이 거의 없습니다)
const ghosts = [];   // { parts: [{ mesh, source, frozen }], material, age, live }
let ghostKey = "";

function buildGhosts(sources) {
  for (const ghost of ghosts) {
    for (const part of ghost.parts) { scene.remove(part.mesh); if (part.frozen) part.frozen.dispose(); }
    ghost.material.dispose();
  }
  ghosts.length = 0;
  for (let n = 0; n < cfg.ghost.count; n++) {
    const material = new THREE.MeshBasicMaterial({ color: cfg.ghost.color, transparent: true, opacity: 0, toneMapped: false, fog: false });
    const parts = [];
    for (const source of sources) {
      let mesh, frozen = null;
      if (source.isSkinnedMesh) {
        frozen = new THREE.Skeleton(source.skeleton.bones, source.skeleton.boneInverses);
        frozen.update = function () {};   // 얼려 둔 자세: 뼈가 움직여도 따라가지 않습니다
        mesh = new THREE.SkinnedMesh(source.geometry, material);
        mesh.bind(frozen, source.bindMatrix);
      } else {
        mesh = new THREE.Mesh(source.geometry, material);
      }
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.renderOrder = 3;
      scene.add(mesh);
      parts.push({ mesh: mesh, source: source, frozen: frozen });
    }
    ghosts.push({ parts: parts, material: material, age: 0, live: false });
  }
  applyLook();   // 새로 만든 잔상에 지금 스타일의 색·블렌딩·빛 번짐을
}

// 캐릭터의 지금 모습을 잔상으로 남깁니다. sources = 캐릭터의 몸을 이루는 메시들(외곽선의 껍데기는 빼고)
export function ghostFx(sources) {
  if (!cfg.on || !sources || sources.length === 0) return;
  const key = sources.map(function (m) { return m.uuid; }).join(",");
  if (key !== ghostKey) { buildGhosts(sources); ghostKey = key; }
  // 쉬고 있는 자리, 없으면 가장 오래된 자리
  let ghost = ghosts.find(function (g) { return !g.live; });
  if (!ghost) ghost = ghosts.reduce(function (a, b) { return a.age > b.age ? a : b; });
  for (const part of ghost.parts) {
    part.source.updateWorldMatrix(true, false);
    part.mesh.matrix.copy(part.source.matrixWorld);
    part.mesh.matrixWorld.copy(part.source.matrixWorld);
    part.mesh.matrixWorldNeedsUpdate = true;
    if (part.frozen) {
      // 뼈의 행렬 묶음은 처음 그려질 때 그림(boneTexture)의 크기에 맞춰 더 길게 다시 만들어집니다: 두 묶음의 길이가 다를 수 있어 짧은 쪽만큼만 옮깁니다
      const from = part.source.skeleton.boneMatrices, to = part.frozen.boneMatrices;
      to.set(from.length > to.length ? from.subarray(0, to.length) : from);
      if (part.frozen.boneTexture) part.frozen.boneTexture.needsUpdate = true;
    }
    part.mesh.visible = true;
  }
  ghost.age = 0;
  ghost.live = true;
  vfxLog.ghost += 1;
}

// ── 처치 파편 ──

// 적이 죽은 자리에서 그 몸 색의 조각이 튑니다. count = 조각 수, radius = 적의 몸 반지름, height = 적의 키
export function debrisFx(x, z, color, count, radius, height) {
  if (!cfg.on) return;
  const c = look("debris");
  // 지금 = 몸 색을 밝게만 / 형광 = 몸 색의 색상은 그대로 채도와 밝기를 크게
  if (neon()) tmpColor.copy(vivid(color, c));
  else tmpColor.set(color).multiplyScalar(c.tint);
  for (let i = 0; i < count; i++) {
    if (debris.length >= cfg.maxDebris) { vfxLog.dropped += 1; break; }
    const a = Math.random() * Math.PI * 2;
    const speed = rand(c.speed[0], c.speed[1]);
    const shade = rand(0.8, 1.15);
    debris.push({
      x: x + Math.sin(a) * radius * 0.4, y: rand(0.3, Math.max(0.5, height * 0.8)), z: z + Math.cos(a) * radius * 0.4,
      vx: Math.sin(a) * speed, vy: rand(c.up[0], c.up[1]), vz: Math.cos(a) * speed,
      size: rand(c.size[0], c.size[1]) * (radius > 1 ? 1.6 : 1), age: 0, rest: 0,
      rx: Math.random() * 6, ry: Math.random() * 6, spinX: rand(-12, 12), spinY: rand(-12, 12),
      r: tmpColor.r * shade, g: tmpColor.g * shade, b: tmpColor.b * shade,
    });
  }
  vfxLog.debris += 1;
}

// ── 레벨업의 빛 기둥 ──

// 기둥: 아래가 밝고 위로 갈수록 사라지는 열린 원통(색을 더하는 방식). 하나를 돌려 씁니다
const pillarGeometry = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true);
pillarGeometry.translate(0, 0.5, 0);
(function () {
  const pos = pillarGeometry.getAttribute("position");
  const color = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) { const k = Math.pow(1 - pos.getY(i), 1.5); color.set([k, k, k], i * 3); }
  pillarGeometry.setAttribute("color", new THREE.BufferAttribute(color, 3));
})();
const pillarMat = new THREE.MeshBasicMaterial({ color: CONFIG.colors.reward, vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false, toneMapped: false, fog: false });
const pillarMesh = new THREE.Mesh(pillarGeometry, pillarMat);
pillarMesh.visible = false;
pillarMesh.frustumCulled = false;
pillarMesh.renderOrder = 5;
scene.add(pillarMesh);
let pillarAge = 99;

let focus = { x: 0, y: 0, z: 0 };   // 캐릭터의 자리(updateVfx가 매 프레임 받습니다)

// 레벨이 오른 순간(경험치 막대의 레벨 숫자가 켜질 때): 캐릭터 자리에 금색 빛 기둥 + 올라가는 금색 알갱이
export function levelUpFx() {
  if (!cfg.on) return;
  const c = look("levelUp");
  const gold = c.color !== undefined ? c.color : CONFIG.colors.reward;
  pillarAge = 0;
  pillarMesh.visible = true;
  for (let i = 0; i < c.motes; i++) {
    const a = Math.random() * Math.PI * 2, r = rand(0.2, c.radius);
    addSpark({ x: focus.x + Math.sin(a) * r, y: rand(0.1, 0.8), z: focus.z + Math.cos(a) * r, vy: rand(3, 7), size: rand(0.1, 0.2), life: rand(0.4, c.time), delay: rand(0, 0.2), color: gold, level: c.moteLevel });
  }
  vfxLog.levelUp += 1;
}

// ── 퍼크 획득 ──

// 퍼크를 고른 순간: 캐릭터 둘레에 그 등급의 색의 반짝임이 올라갑니다. rarity = 등급 번호(0 일반 ~ 3 신화)
export function perkFx(rarity) {
  if (!cfg.on) return;
  const c = look("perk");
  const grade = CONFIG.grades[rarity] || CONFIG.grades[0];
  const tint = neon() ? vivid(grade.color, c).getHex() : grade.color;   // 형광: 등급색의 색상은 그대로 채도·밝기만
  for (let i = 0; i < c.count; i++) {
    const a = (i / c.count) * Math.PI * 2 + rand(-0.2, 0.2), r = c.radius * rand(0.75, 1.1);
    addSpark({ x: focus.x + Math.sin(a) * r, y: rand(0.2, 1.4), z: focus.z + Math.cos(a) * r, vx: Math.sin(a) * 0.6, vy: rand(c.rise * 0.5, c.rise), vz: Math.cos(a) * 0.6, drag: 1.5, size: rand(c.size * 0.7, c.size * 1.4), life: rand(c.time * 0.5, c.time), delay: rand(0, 0.25), color: tint, level: c.level });
  }
  vfxLog.perk += 1;
}

// ── 매 프레임 ──

const tmpMatrix = new THREE.Matrix4();
const tmpPos = new THREE.Vector3();
const tmpScale = new THREE.Vector3();
const tmpQuat = new THREE.Quaternion();
const tmpEuler = new THREE.Euler();

// rawDt = 실제로 흐른 시간(히트 스톱 중에도 섬광이 떠 있게). position = 캐릭터의 자리
export function updateVfx(rawDt, position) {
  if (position) focus = position;
  advance(frozen ? 0 : Math.min(rawDt, 0.05));
}

// 도구용: 시간을 멈추고(freezeVfx) 정한 만큼만 흘립니다(stepVfx). 한 순간을 찍을 때 씁니다
let frozen = false;
export function freezeVfx(on) { frozen = on === true; }
export function stepVfx(dt) { advance(dt); }

function advance(dt) {

  // 베기 궤적
  slash.since += dt;
  if (slashMesh.visible) {
    slash.age += dt;
    if (slash.age >= cfg.slash.time) slashMesh.visible = false;
    else paintSlash();
  }

  // 빛나는 알갱이: 언제나 카메라를 마주 봅니다
  let n = 0;
  for (let i = 0; i < sparks.length; i++) {
    const s = sparks[i];
    s.age += dt;
    if (s.age >= s.life) continue;
    sparks[n++] = s;
  }
  sparks.length = n;
  let shown = 0;
  for (const s of sparks) {
    if (s.age < 0) continue;   // 아직 나타나기 전
    const k = Math.max(0, 1 - s.drag * dt);
    s.vx *= k; s.vz *= k; s.vy = s.vy * k - s.gravity * dt;
    s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
    const left = 1 - s.age / s.life;
    const size = Math.max(0.001, s.size + s.grow * s.age);
    tmpMatrix.compose(tmpPos.set(s.x, s.y, s.z), camera.quaternion, tmpScale.set(size, size, size));
    sparkMesh.setMatrixAt(shown, tmpMatrix);
    const level = s.level * left;
    sparkMesh.setColorAt(shown, tmpColor.setRGB(s.r * level, s.g * level, s.b * level));
    shown += 1;
  }
  sparkMesh.count = shown;
  if (shown > 0) { sparkMesh.instanceMatrix.needsUpdate = true; sparkMesh.instanceColor.needsUpdate = true; }

  // 파편: 튀어 올랐다 떨어져 바닥에 멈추고, 끝에 작아지며 사라집니다
  const d = cfg.debris;
  n = 0;
  for (let i = 0; i < debris.length; i++) {
    const p = debris[i];
    p.age += dt;
    if (p.age >= d.life) continue;
    debris[n++] = p;
  }
  debris.length = n;
  for (let i = 0; i < debris.length; i++) {
    const p = debris[i];
    if (p.rest === 0) {
      p.vy -= d.gravity * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.rx += p.spinX * dt; p.ry += p.spinY * dt;
      if (p.y <= p.size * 0.5) {
        p.y = p.size * 0.5;
        if (p.vy < -3) { p.vy = -p.vy * 0.3; p.vx *= 0.5; p.vz *= 0.5; }   // 한 번 튑니다
        else p.rest = 1;
      }
    }
    const left = d.life - p.age;
    const size = p.size * (left < d.fade ? left / d.fade : 1);
    tmpMatrix.compose(tmpPos.set(p.x, p.y, p.z), tmpQuat.setFromEuler(tmpEuler.set(p.rx, p.ry, 0)), tmpScale.set(size, size, size));
    debrisMesh.setMatrixAt(i, tmpMatrix);
    debrisMesh.setColorAt(i, tmpColor.setRGB(p.r, p.g, p.b));
  }
  debrisMesh.count = debris.length;
  if (debris.length > 0) { debrisMesh.instanceMatrix.needsUpdate = true; debrisMesh.instanceColor.needsUpdate = true; }

  // 잔상
  for (const ghost of ghosts) {
    if (!ghost.live) continue;
    ghost.age += dt;
    const left = 1 - ghost.age / cfg.ghost.life;
    if (left <= 0) {
      ghost.live = false;
      for (const part of ghost.parts) part.mesh.visible = false;
    } else {
      ghost.material.opacity = look("ghost").opacity * left;
    }
  }

  // 레벨업의 빛 기둥: 캐릭터를 따라가며 위로 자라고 사라집니다
  if (pillarMesh.visible) {
    const c = look("levelUp");
    pillarAge += dt;
    const p = pillarAge / c.time;
    if (p >= 1) pillarMesh.visible = false;
    else {
      const rise = 1 - Math.pow(1 - p, 3);   // 빠르게 솟고 천천히 멈춤
      pillarMesh.position.set(focus.x, 0.05, focus.z);
      pillarMesh.scale.set(c.radius * (1 - 0.35 * p), c.height * rise, c.radius * (1 - 0.35 * p));
      pillarMat.opacity = c.opacity * Math.min(1, p / 0.12) * (1 - p);
    }
  }

  // 피격: 화면 가장자리의 붉은 비네트
  hurtAge += dt;
  if (vignetteEl) {
    const h = look("hurt");
    const v = cfg.on && hurtAge < h.vignetteTime ? h.vignette * (1 - hurtAge / h.vignetteTime) : 0;
    if (vignetteEl.dataset.v !== String(v)) { vignetteEl.style.opacity = v; vignetteEl.dataset.v = String(v); }
  }
}

// 스타일(과 타격색)에 따라 달라지는 재질의 색, 겹치는 방식, 빛 번짐을 한꺼번에 맞춥니다(시작할 때, 스타일·타격색을 바꿀 때, 잔상을 새로 만들 때)
function applyLook() {
  const n = neon();
  const glow = n && cfg.neon.bloom === true;
  const tint = hitColor();
  for (const mesh of [sparkMesh, debrisMesh, slashMesh, pillarMesh]) setGlow(mesh, glow);
  slashMat.color.set(tint);
  slashMat.blending = n ? THREE.AdditiveBlending : THREE.NormalBlending;
  pillarMat.color.set(n ? cfg.neon.levelUp.color : CONFIG.colors.reward);
  for (const ghost of ghosts) {
    ghost.material.color.set(n ? tint : cfg.ghost.color);
    ghost.material.blending = n ? THREE.AdditiveBlending : THREE.NormalBlending;
    for (const part of ghost.parts) setGlow(part.mesh, glow);
  }
  if (vignetteEl) vignetteEl.style.background = "radial-gradient(ellipse at center, transparent 58%, #" + new THREE.Color(look("hurt").color).getHexString() + " 128%)";
}
applyLook();

// 떠 있는 것을 전부 치웁니다(VFX를 끌 때)
export function clearVfx() {
  sparks.length = 0;
  debris.length = 0;
  sparkMesh.count = 0;
  debrisMesh.count = 0;
  slashMesh.visible = false;
  pillarMesh.visible = false;
  hurtAge = 99;
  for (const ghost of ghosts) { ghost.live = false; for (const part of ghost.parts) part.mesh.visible = false; }
}

// 도구용
export function vfxInfo() {
  return {
    on: cfg.on, style: vfxStyle(), hitColor: cfg.neon.hitColor, glow: sparkMesh.layers.isEnabled(1), sparks: sparks.length, debris: debris.length, ghosts: ghosts.filter(function (g) { return g.live; }).length,
    slash: slashMesh.visible, slashFlip: slash.flip, pillar: pillarMesh.visible, hurt: hurtLevel(),
    vignette: vignetteEl ? Number(vignetteEl.style.opacity || 0) : 0, maxSparks: cfg.maxSparks, maxDebris: cfg.maxDebris,
  };
}
