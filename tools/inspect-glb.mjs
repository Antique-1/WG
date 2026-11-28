// ─────────────────────────────────────────────
// 모델 파일(.glb) 하나를 열어 수용 기준의 숫자를 찍습니다(게임 코드가 아닙니다. 2026-11-29. G-1단계)
//
//   npm run inspect -- public/models/test_rig.glb [player | mob | boss | prop]
//
// 찍는 것: 삼각형 수, 뼈 수, 재질 수, 텍스처 수, 메시(물체)의 목록, 동작(clip)마다의 이름과 길이(초, 30fps 프레임).
// 둘째 값(역할)을 주면 예산(src/config.js의 modelBudget)과 동작 이름 규칙(anim.clips)에 맞는지도 적습니다.
// 게임을 켜지 않고 파일만 읽습니다. 게임 안에서는 개발자 모드의 "시험 모델"을 켤 때 같은 내용이 콘솔에 나옵니다(models.js의 modelInfo)
// ─────────────────────────────────────────────
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { CONFIG } = await import(pathToFileURL(path.join(ROOT, "src", "config.js")).href);

const file = process.argv[2];
const role = process.argv[3] || null;
if (!file) {
  console.log("쓰는 법: npm run inspect -- <파일.glb> [player | mob | boss | prop]");
  process.exit(1);
}

// glb = 12바이트 머리 + 덩어리들(JSON, 그다음 이진 자료). JSON 덩어리만 읽으면 숫자는 다 나옵니다
const data = readFileSync(path.resolve(file));
if (data.readUInt32LE(0) !== 0x46546c67) {
  console.log("glb 파일이 아닙니다: " + file);
  process.exit(1);
}
const jsonLength = data.readUInt32LE(12);
const gltf = JSON.parse(data.subarray(20, 20 + jsonLength).toString("utf8"));

const accessors = gltf.accessors || [];
let triangles = 0;
const meshLines = [];
for (const node of gltf.nodes || []) {
  if (node.mesh === undefined) continue;
  const mesh = gltf.meshes[node.mesh];
  let count = 0;
  for (const prim of mesh.primitives) {
    const n = prim.indices !== undefined ? accessors[prim.indices].count : accessors[prim.attributes.POSITION].count;
    count += n / 3;
  }
  triangles += count;
  meshLines.push("  " + (node.name || mesh.name || "(이름 없음)") + ": 삼각형 " + count + (node.skin !== undefined ? " · 뼈대에 묶임" : " · 뼈대 없음(뼈에 붙였거나 혼자 선 물체)"));
}
const bones = (gltf.skins || []).reduce(function (sum, skin) { return sum + skin.joints.length; }, 0);
const materials = (gltf.materials || []).length;
const textures = (gltf.images || []).length;
const extraMaps = (gltf.materials || []).filter(function (m) {
  return m.normalTexture || m.occlusionTexture || m.emissiveTexture || (m.pbrMetallicRoughness && m.pbrMetallicRoughness.metallicRoughnessTexture);
}).length;
const clips = (gltf.animations || []).map(function (anim) {
  let length = 0;
  for (const sampler of anim.samplers) length = Math.max(length, accessors[sampler.input].max[0]);
  return { name: anim.name, seconds: length };
});

console.log(path.basename(file) + " (" + (data.length / 1024).toFixed(1) + "KB)");
console.log("삼각형 " + triangles + " · 뼈 " + bones + " · 재질 " + materials + " · 텍스처 " + textures + (extraMaps ? " · 기본색 말고 다른 그림을 쓰는 재질 " + extraMaps : ""));
for (const line of meshLines) console.log(line);
console.log("동작 " + clips.length + "개: " + (clips.map(function (c) { return c.name + " " + c.seconds.toFixed(3) + "초(" + (c.seconds * 30).toFixed(1) + "프레임)"; }).join(", ") || "없음"));

if (role) {
  const budget = CONFIG.modelBudget;
  const limit = budget.triangles[role];
  const want = CONFIG.anim.clips[role] || [];
  const names = clips.map(function (c) { return c.name; });
  const missing = want.filter(function (n) { return names.indexOf(n) === -1; });
  const verdict = function (ok) { return ok ? "맞음" : "넘음"; };
  console.log("\n수용 기준(" + role + ")");
  console.log("  삼각형 " + triangles + " / " + limit + ": " + verdict(triangles <= limit));
  console.log("  뼈 " + bones + " / " + budget.bones + ": " + verdict(bones <= budget.bones));
  console.log("  재질 " + materials + " / " + budget.materials + ": " + verdict(materials <= budget.materials));
  console.log("  텍스처 " + textures + " / " + budget.textures + "(팔레트 한 장)" + (extraMaps ? " · 노멀 맵 같은 다른 그림이 있습니다: 빼야 합니다" : "") + ": " + verdict(textures <= budget.textures && extraMaps === 0));
  console.log("  동작 이름(" + want.join(", ") + "): " + (missing.length === 0 ? "다 있음" : "없는 것 " + missing.join(", ")));
  if (role === "player") {
    const attack = clips.find(function (c) { return c.name === "attack"; });
    const interval = CONFIG.characters.sword.attackCooldown;
    if (attack) console.log("  attack의 길이 " + attack.seconds.toFixed(3) + "초 · 검사의 공격 간격 " + interval + "초: 차이 " + Math.abs(attack.seconds - interval).toFixed(3) + "초(" + (Math.abs(attack.seconds - interval) <= CONFIG.anim.lengthTolerance ? "맞음" : "다름: Blender에서 맞춥니다") + ")");
  }
}
