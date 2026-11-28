import * as THREE from "three";
import { CONFIG } from "./config.js";

// ─────────────────────────────────────────────
// 림 라이트(디렉터, 2026-11-29. G-1단계): 캐릭터와 몹의 모델을 어두운 배경에서 떼어 내는 가장자리의 빛
//
// 규칙: 캐릭터와 몹에는 네온을 쓰지 않습니다. 배경과의 분리는 "지금 바이옴의 조명색으로 빛나는 가장자리"로 합니다(Hades에서 가져오는 것).
// **지금은 모델(개발자 모드의 시험 인형)에만 걸립니다.** 임시 도형(캡슐, 상자)에는 걸지 않았습니다: 지금 화면을 바꾸지 않으려는 것이고,
// 진짜 모델을 넣는 단계(G-2, H)에서 모델을 쓰는 쪽(actor.js)이 이 파일의 applyRim을 부릅니다.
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

// material에 림 라이트를 겁니다(재질을 복사한 뒤에 부릅니다: 복사는 이 덧붙임을 옮기지 않습니다)
export function applyRim(material) {
  if (!material.isMeshStandardMaterial) return;
  material.onBeforeCompile = function (shader) {
    shader.uniforms.rimColor = uniforms.rimColor;
    shader.uniforms.rimStrength = uniforms.rimStrength;
    shader.uniforms.rimPower = uniforms.rimPower;
    shader.uniforms.rimTopBias = uniforms.rimTopBias;
    // 꼭짓점 쪽: 평균한 법선을 (뼈가 있으면 뼈를 따라 돌린 뒤) 카메라 기준으로 바꿔 넘깁니다. skinMatrix는 바로 앞의 뼈대 계산이 만들어 둔 값입니다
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
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 rimColor;\nuniform float rimStrength;\nuniform float rimPower;\nuniform float rimTopBias;\nvarying vec3 vRimNormal;")
      .replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\n" +
          // rimNormal: 카메라 기준의 평균한 법선(y가 화면의 위쪽), vViewPosition: 그 점에서 카메라로 가는 방향
          "vec3 rimNormal = normalize(vRimNormal);\n" +
          "float rimEdge = pow(1.0 - saturate(dot(rimNormal, normalize(vViewPosition))), rimPower);\n" +
          "rimEdge *= mix(1.0, saturate(rimNormal.y * 0.5 + 0.5), rimTopBias);\n" +
          "totalEmissiveRadiance += rimColor * rimStrength * rimEdge;"
      );
  };
  material.customProgramCacheKey = function () { return "rim"; };
  material.needsUpdate = true;
}

// 색과 세기를 지금 바이옴과 설정에 맞춥니다. 모델을 움직이는 쪽(actor.js)이 매 프레임 부릅니다(바이옴이 바뀌면 바로 따라갑니다)
export function updateRim() {
  const cfg = CONFIG.rim;
  uniforms.rimColor.value.set(CONFIG.colors.decorGlow);   // 지금 바이옴의 조명색
  uniforms.rimStrength.value = cfg.strength;
  uniforms.rimPower.value = cfg.power;
  uniforms.rimTopBias.value = cfg.topBias;
}

// material에서 림 라이트를 걷어 냅니다(개발자 모드에서 색 후보를 끌 때. 덧붙인 셰이더를 빼고 다시 만들게 합니다)
export function removeRim(material) {
  if (!material.isMeshStandardMaterial) return;
  material.onBeforeCompile = function () {};
  material.customProgramCacheKey = function () { return ""; };
  material.needsUpdate = true;
}
