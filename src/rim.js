import * as THREE from "three";
import { CONFIG } from "./config.js";

// ─────────────────────────────────────────────
// 림 라이트(디렉터, 2026-11-29. G-1단계): 캐릭터와 몹의 모델을 어두운 배경에서 떼어 내는 가장자리의 빛
//
// 규칙: 캐릭터와 몹에는 네온을 쓰지 않습니다. 배경과의 분리는 "지금 바이옴의 조명색으로 빛나는 가장자리"로 합니다(Hades에서 가져오는 것).
// 걸리는 곳(2026-11-29. 디렉터가 기준색을 고른 뒤): 캐릭터의 몸(player.js), 몹·엘리트·용의 몸(enemylook.js), 모델(actor.js).
// 적의 몸은 재질마다 제 색을 갖습니다: 평소에는 바이옴의 조명색, **공격을 예고하는 동안과 공격하는 순간에는 보라**(디렉터, 2026-11-29. setRim).
// (처음(G-1단계)에는 시험 인형에만 걸었습니다: 그때는 화면을 바꾸지 않으려고)
//
// 방법: 재질의 셰이더에 몇 줄을 덧붙입니다. 면이 카메라를 비스듬히 볼수록(가장자리일수록) 조명색을 더합니다(프레넬).
// 화면의 위쪽을 향한 면에 더 몰아 주어(rim.topBias) 뒤쪽 위에서 비추는 빛처럼 보이게 합니다.
// **법선은 면의 것이 아니라 "같은 자리의 꼭짓점끼리 평균한 법선"(outline.js의 outlineNormal)을 씁니다.**
//   이 게임의 모델은 각진 로우폴리라 면 하나의 법선이 전부 같습니다. 면의 법선으로 계산하면 면이 통째로 한 밝기가 되어 "가장자리"가 생기지 않습니다
//   (처음에 그렇게 만들었다가 시험 인형에서 림이 보이지 않아 바꿨습니다). 평균한 법선은 모서리로 갈수록 바깥으로 기울어서 면의 가장자리가 밝아집니다.
//   그래서 림을 거는 메시의 도형에는 outlineNormal이 있어야 합니다(actor.js가 ensureOutlineNormals로 먼저 만듭니다)
// 뼈가 메시를 움직인 뒤의 법선으로 계산하므로 뼈대 있는 메시에서도 그대로 맞습니다. 조명을 받는 재질(MeshStandardMaterial)에만 씁니다.
// 색과 세기는 모든 재질이 같은 값을 같이 봅니다(아래 uniforms). updateRim()이 지금 바이옴의 조명색으로 맞춥니다
// ─────────────────────────────────────────────

const uniforms = {
  rimColor: { value: new THREE.Color() },
  rimStrength: { value: 0 },
  rimPower: { value: 2 },
  rimTopBias: { value: 0 },
};
// 재질마다의 제 값(applyRim의 own). 재질의 userData에 두지 않는 이유: 재질을 복사할 때 userData가 글로 옮겨져 색 객체가 깨집니다
const rimOwn = new WeakMap();

// ── 셰이더에 덧붙이기(2026-11-30. G-3단계: 림 라이트와 먹 그림자(ink.js)가 한 재질에 같이 걸립니다) ──
// 재질의 onBeforeCompile은 하나뿐이라, 덧붙일 것들을 재질마다 목록으로 들고 차례로 부릅니다(나중에 건 것이 먼저 건 것을 지우지 않게).
//   key    이 덧붙임의 이름. 같은 이름으로 다시 걸면 바꿔 끼웁니다. three.js가 "같은 셰이더인지"를 가릴 때도 씁니다(customProgramCacheKey)
//   patch  function (shader): shader.uniforms, vertexShader, fragmentShader를 고칩니다. **다른 덧붙임이 먼저 지나갔어도 되게** 끼워 넣을 자리의 글을 지우지 않고 덧붙이기만 합니다
const patches = new WeakMap();
export function addShaderPatch(material, key, patch) {
  let list = patches.get(material);
  if (!list) {
    list = [];
    patches.set(material, list);
    material.onBeforeCompile = function (shader) { for (const each of list) each.patch(shader); };
    material.customProgramCacheKey = function () { return list.map(function (each) { return each.key; }).join("|"); };
  }
  const at = list.findIndex(function (each) { return each.key.split(":")[0] === key.split(":")[0]; });
  if (at >= 0) list[at] = { key: key, patch: patch };
  else list.push({ key: key, patch: patch });
  material.needsUpdate = true;
}

// 꼭짓점 셰이더가 "평균한 법선"(outlineNormal)을 카메라 기준으로 바꿔 vRimNormal로 넘기게 합니다. 림 라이트와 먹 그림자가 같이 씁니다(이미 넣었으면 그대로)
//   (뼈가 있으면 뼈를 따라 돌린 뒤. skinMatrix는 바로 앞의 뼈대 계산이 만들어 둔 값입니다)
export function useSmoothNormal(shader) {
  if (shader.vertexShader.indexOf("vRimNormal") >= 0) return;
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nattribute vec3 outlineNormal;\nvarying vec3 vRimNormal;")
    .replace(
      "#include <defaultnormal_vertex>",
      "#include <defaultnormal_vertex>\n" +
        "vec3 rimObjectNormal = outlineNormal;\n" +
        "#ifdef USE_SKINNING\n" +
        "rimObjectNormal = vec4(skinMatrix * vec4(rimObjectNormal, 0.0)).xyz;\n" +
        "#endif\n" +
        "vRimNormal = normalize(normalMatrix * rimObjectNormal);"
    );
  shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vRimNormal;");
}

// material에 림 라이트를 겁니다(재질을 복사한 뒤에 부릅니다: 복사는 이 덧붙임을 옮기지 않습니다)
//   own을 켜면 그 재질만의 색·세기·몰림을 갖습니다(setRim으로 바꿉니다). 적의 몸이 씁니다(2026-11-29. 디렉터: 예고하는 동안 림 라이트를 보라로).
//   끄면(기본) 모든 재질이 같이 보는 값(지금 바이옴의 조명색. updateRim)을 씁니다
export function applyRim(material, own) {
  if (!material.isMeshStandardMaterial) return;
  const mine = own ? { rimColor: { value: new THREE.Color() }, rimStrength: { value: 0 }, rimPower: { value: 2 }, rimTopBias: { value: 0 } } : null;
  rimOwn.set(material, mine);
  addShaderPatch(material, "rim", function (shader) {
    shader.uniforms.rimColor = mine ? mine.rimColor : uniforms.rimColor;
    shader.uniforms.rimStrength = mine ? mine.rimStrength : uniforms.rimStrength;
    shader.uniforms.rimPower = mine ? mine.rimPower : uniforms.rimPower;
    shader.uniforms.rimTopBias = mine ? mine.rimTopBias : uniforms.rimTopBias;
    // 꼭짓점 쪽: 평균한 법선을 카메라 기준으로 바꿔 넘깁니다(위의 useSmoothNormal)
    useSmoothNormal(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 rimColor;\nuniform float rimStrength;\nuniform float rimPower;\nuniform float rimTopBias;")
      .replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\n" +
          // rimNormal: 카메라 기준의 평균한 법선(y가 화면의 위쪽), vViewPosition: 그 점에서 카메라로 가는 방향
          "vec3 rimNormal = normalize(vRimNormal);\n" +
          "float rimEdge = pow(1.0 - saturate(dot(rimNormal, normalize(vViewPosition))), rimPower);\n" +
          "rimEdge *= mix(1.0, saturate(rimNormal.y * 0.5 + 0.5), rimTopBias);\n" +
          "totalEmissiveRadiance += rimColor * rimStrength * rimEdge;"
      );
  });
}

// 색과 세기를 지금 바이옴과 설정에 맞춥니다. 모델을 움직이는 쪽(actor.js)이 매 프레임 부릅니다(바이옴이 바뀌면 바로 따라갑니다)
export function updateRim() {
  const cfg = CONFIG.rim;
  uniforms.rimColor.value.set(CONFIG.colors.decorGlow);   // 지금 바이옴의 조명색
  uniforms.rimStrength.value = cfg.strength;
  uniforms.rimPower.value = cfg.power;
  uniforms.rimTopBias.value = cfg.topBias;
}

// own으로 건 재질의 림 라이트를 바꿉니다(색 hex, 세기, 몰림, 위쪽 치우침). 적의 몸이 매 프레임 부릅니다(enemylook.js): 평소 = 바이옴의 조명색, 예고·공격 = 보라
export function setRim(material, color, strength, power, topBias) {
  const mine = rimOwn.get(material);
  if (!mine) return;
  mine.rimColor.value.set(color);
  mine.rimStrength.value = strength;
  mine.rimPower.value = power;
  mine.rimTopBias.value = topBias;
}

// 도구용: own으로 건 재질의 지금 림 라이트({ color hex, strength, power }. own이 아니면 null)
export function rimOf(material) {
  const mine = rimOwn.get(material);
  return mine ? { color: mine.rimColor.value.getHex(), strength: mine.rimStrength.value, power: mine.rimPower.value, topBias: mine.rimTopBias.value } : null;
}
