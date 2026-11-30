import * as THREE from "three";
import { CONFIG } from "./config.js";
import { camera, sunDirection } from "./scene.js";
import { addShaderPatch, useSmoothNormal } from "./rim.js";

// ─────────────────────────────────────────────
// 먹 그림자(디렉터, 2026-11-30. G-3단계): 밝은 면과 거의 검은 그림자, 두 덩어리로 나뉘는 셰이딩
//
// "펜과 잉크" 방식의 첫 번째입니다(외곽선과 림 라이트는 이미 있습니다): 그림자를 단계 없이 검은 덩어리로 채웁니다.
// 규칙
//   면이 해(scene.js의 sun)를 향하면 지금의 색 그대로, 등지면 "먹색" 쪽으로 진하기(ink.amount)만큼 섞습니다. 경계는 단계 없이 딱 나뉩니다
//   (가장자리만 ink.soft만큼 부드럽게: 계단 현상을 막는 정도).
//   나누는 기준은 해의 방향 하나입니다. 네온과 점 조명은 밝은 면의 색을 물들일 뿐 경계의 모양을 바꾸지 않습니다.
//   림 라이트, 발광(용의 눈과 등줄기, 제단, 상자의 등급 빛), 피격의 흰 번쩍임은 먹 그림자 위에 그대로 더해집니다:
//   먹 그림자는 "빛을 받아 나온 색"(확산 + 반사)에만 섞고, 스스로 내는 빛(emissive. 림 라이트도 여기에 더해집니다)은 그 뒤에 더합니다.
//   그래서 그림자 쪽 가장자리에 림 라이트가 걸립니다(원하는 그림).
// 섞는 방법: **화면에 보이는 색(sRGB) 기준으로** 섞습니다. 계산용 색(선형)으로 섞으면 60%를 섞어도 눈에는 3분의 1쯤만 어두워져서 "먹"이 되지 않습니다.
//   진하기 0 = 지금과 같음, 1 = 그림자가 먹색 그대로. 환경의 옆면(inkSide)도 같은 계산이라 같은 숫자가 같은 진하기로 보입니다.
//
// 두 가지 방식으로 겁니다
//   1) 조명을 받는 재질(applyInk): 셰이더에 몇 줄을 덧붙입니다. 묶음(group)마다 진하기가 따로입니다:
//        ally  플레이어의 모델과 도형 캐릭터, 로비의 상인 / enemy  몹, 엘리트, 용 / env  방 안의 기둥, 황금 상자, 침식 제단, 정비소의 허수아비
//   2) 조명을 받지 않는 환경(inkSide): 윗면과 옆면을 두 색으로 직접 그리는 것(벽, 문틀, 앞쪽 턱, 닫힌 문짝, 바닥등의 블록, 로비의 시설 블록, 계단)은
//      만드는 쪽이 옆면의 색을 이 함수에 넣어 먹색 쪽으로 섞은 색을 받습니다. 그린 뒤에는 바뀌지 않으므로 값을 바꾸면 방을 다시 그려야 합니다(개발자 모드가 합니다)
// 걸지 않는 것: 네온과 발광하는 것(구슬, 유물, 불꽃, 바닥등의 빛), 위험 예고 표시, 이펙트, 펫, UI, 퍼크 카드. 바닥의 면과 띠·무늬도 그대로입니다.
// 바닥에 지는 그림자(inkShadow): 캐릭터·몹·상자가 바닥에 드리우는 그림자와 기둥·로비 시설 밑동의 접지 그림자가 환경의 진하기를 따라갑니다.
// 값은 CONFIG.ink. updateInk()를 메인 루프가 매 프레임 부릅니다(색이 지금 바이옴을 따라가고, 개발자 모드에서 바꾼 값이 바로 보이게)
// ─────────────────────────────────────────────

const GROUPS = ["ally", "enemy", "env"];
// 묶음마다 재질들이 같이 보는 값. inkSeen은 "화면에 보이는 색" 그대로의 먹색(셰이더가 그 기준으로 섞습니다)
const shared = {};
for (const name of GROUPS) shared[name] = { inkSeen: { value: new THREE.Vector3() }, inkAmount: { value: 0 }, inkSoft: { value: 0.03 } };
// 모델의 경계를 어느 법선으로 낼지(0 = 면의 법선, 1 = 평균한 법선). 모델의 재질들이 같이 봅니다
const modelSmooth = { value: 0 };
// 경계를 내는 빛의 방향(카메라 기준. 빛이 있는 쪽). 모든 재질이 같이 봅니다. 기본은 해의 방향이고, ink.light에 다른 방향을 적으면 그 방향입니다(아래 lightDirection)
const lightView = { value: new THREE.Vector3(0, 1, 0) };
const lightWorld = new THREE.Vector3();

const scratch = new THREE.Color();
const seen = { r: 0, g: 0, b: 0 };

// 지금의 먹색을 "화면에 보이는 색"(0 ~ 1)으로 seen에 적습니다.
//   black  거의 검정(ink.black)
//   biome  그 검정에 지금 장소의 조명색을 ink.biomeMix만큼 섞은 색(로비와 보스 방에서는 그곳의 색: CONFIG.colors.decorGlow가 지금 팔레트의 조명색입니다)
function readInk() {
  const cfg = CONFIG.ink;
  scratch.set(cfg.black).getRGB(seen, THREE.SRGBColorSpace);
  if (cfg.color === "biome") {
    const light = { r: 0, g: 0, b: 0 };
    scratch.set(CONFIG.colors.decorGlow).getRGB(light, THREE.SRGBColorSpace);
    seen.r += (light.r - seen.r) * cfg.biomeMix;
    seen.g += (light.g - seen.g) * cfg.biomeMix;
    seen.b += (light.b - seen.b) * cfg.biomeMix;
  }
  return seen;
}

// 묶음의 지금 진하기(꺼져 있으면 0)
export function inkAmount(group) {
  const cfg = CONFIG.ink;
  return cfg.enabled ? Math.max(0, Math.min(1, cfg.amount[group] || 0)) : 0;
}

// 지금의 먹색(THREE.Color)
export function inkColor() {
  const c = readInk();
  return new THREE.Color().setRGB(c.r, c.g, c.b, THREE.SRGBColorSpace);
}

// ── 1) 조명을 받는 재질 ──
// material(MeshStandardMaterial이나 MeshToonMaterial)에 먹 그림자를 겁니다. 림 라이트(applyRim)와 같이 걸려도 됩니다(순서 무관).
//   group   "ally" / "enemy" / "env"
//   normal  "face"(기본): 재질이 조명에 쓰는 법선 그대로(상자는 면이 통째로 밝거나 어둡고, 캡슐과 기둥은 매끈한 곡선으로 나뉩니다)
//           "model": 모델용. 면의 법선과 "평균한 법선"(outline.js의 outlineNormal) 가운데 CONFIG.ink.modelNormal이 고른 쪽(도형에 outlineNormal이 있어야 합니다)
const LIT_LINES = [
  ["vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;", "totalDiffuse + totalSpecular"],                                        // MeshStandardMaterial
  ["vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;", "reflectedLight.directDiffuse + reflectedLight.indirectDiffuse"],   // MeshToonMaterial
];
export function applyInk(material, group, normal) {
  if (!material.isMeshStandardMaterial && !material.isMeshToonMaterial) return;
  const mine = shared[group];
  const model = normal === "model";
  addShaderPatch(material, "ink:" + (model ? "model" : "face"), function (shader) {
    shader.uniforms.inkSeen = mine.inkSeen;
    shader.uniforms.inkAmount = mine.inkAmount;
    shader.uniforms.inkSoft = mine.inkSoft;
    shader.uniforms.inkLight = lightView;
    if (model) {
      shader.uniforms.inkSmooth = modelSmooth;
      useSmoothNormal(shader);
    }
    let fragment = shader.fragmentShader.replace(
      "#include <common>",
      "#include <common>\nuniform vec3 inkSeen;\nuniform float inkAmount;\nuniform float inkSoft;\nuniform vec3 inkLight;" + (model ? "\nuniform float inkSmooth;" : "")
    );
    for (const line of LIT_LINES) {
      if (fragment.indexOf(line[0]) < 0) continue;
      fragment = fragment.replace(
        line[0],
        "vec3 inkBody = " + line[1] + ";\n" +
          "{\n" +
          // inkN: 경계를 내는 법선(카메라 기준). inkLight: 빛이 있는 쪽(카메라 기준. 기본은 해)
          (model
            ? "vec3 inkFlat = normal;\n" +
              "vec3 inkRound = normalize(vRimNormal);\n" +
              "#ifdef DOUBLE_SIDED\n" +
              "inkRound *= faceDirection;\n" +
              "#endif\n" +
              "vec3 inkN = normalize(mix(inkFlat, inkRound, inkSmooth));\n"
            : "vec3 inkN = normal;\n") +
          "float inkNL = dot(inkN, inkLight);\n" +
          // 경계의 폭: ink.soft와 화면 한 픽셀 가운데 큰 쪽(멀리서도 계단이 지지 않게)
          "float inkW = max(inkSoft, fwidth(inkNL));\n" +
          "float inkT = inkAmount * (1.0 - smoothstep(-inkW, inkW, inkNL));\n" +
          "if (inkT > 0.0) {\n" +
          // 화면에 보이는 색으로 바꿔 섞고 계산용 색으로 되돌립니다
          "  vec3 inkFrom = sRGBTransferOETF(vec4(max(inkBody, vec3(0.0)), 1.0)).rgb;\n" +
          "  inkBody = sRGBTransferEOTF(vec4(mix(inkFrom, inkSeen, inkT), 1.0)).rgb;\n" +
          "}\n" +
          "}\n" +
          "vec3 outgoingLight = inkBody + totalEmissiveRadiance;"
      );
      break;
    }
    shader.fragmentShader = fragment;
  });
}

// ── 2) 조명을 받지 않는 환경의 옆면 ──
// 옆면의 색 color(THREE.Color)를 먹색 쪽으로 환경의 진하기만큼 섞은 새 색을 돌려줍니다(화면에 보이는 색 기준)
export function inkSide(color) {
  const t = inkAmount("env");
  const out = color.clone();
  if (t <= 0) return out;
  const ink = readInk();
  const from = { r: 0, g: 0, b: 0 };
  color.getRGB(from, THREE.SRGBColorSpace);
  return out.setRGB(from.r + (ink.r - from.r) * t, from.g + (ink.g - from.g) * t, from.b + (ink.b - from.b) * t, THREE.SRGBColorSpace);
}

// ── 바닥에 지는 그림자 ──
// 그림자는 화면에 이미 그려진 바닥 위에 덧칠하므로(계산용 색으로 섞입니다) "화면에 보이는 색으로 t만큼"을 그대로 할 수 없습니다.
// 검정 쪽으로 t만큼 섞는 것은 계산용 색에서 (1 - t)^2.2배와 같으므로, 그만큼을 계산용 색의 비율로 바꿔 씁니다
function linearShare() {
  return 1 - Math.pow(1 - inkAmount("env"), 2.2);
}

// 그림자 받이(roomart.js의 ShadowMaterial)의 값. opacity: 지금의 진하기(env.shadowOpacity) → { opacity, color }
//   진하기 0이면 그전 그대로(검정, 그 진하기), 1이면 그림자가 먹색 그대로
export function inkShadow(opacity) {
  const share = linearShare();
  const next = 1 - (1 - opacity) * (1 - share);
  const color = inkColor().multiplyScalar(next > 0 ? share / next : 0);
  return { opacity: next, color: color };
}

// 접지 그림자(그려 넣은 그림자)의 진하기(0 ~ 1. 1 = 검정)를 환경의 진하기만큼 더 진하게
export function inkContact(strength) {
  return 1 - (1 - strength) * (1 - linearShare());
}

// 경계를 내는 빛의 방향(세계 기준. 빛이 있는 쪽. 길이 1): CONFIG.ink.light가 가리키는 후보의 방향, 그것이 없으면(null) 해의 방향
export function lightDirection() {
  const cfg = CONFIG.ink;
  const pick = cfg.lights[cfg.light];
  if (pick && pick.dir) return lightWorld.set(pick.dir[0], pick.dir[1], pick.dir[2]).normalize();
  return lightWorld.copy(sunDirection);
}

// 색과 진하기를 지금 설정과 바이옴에 맞춥니다. 메인 루프가 매 프레임 부릅니다
export function updateInk() {
  const cfg = CONFIG.ink;
  // 빛의 방향을 지금 카메라 기준으로(카메라는 게임 중에 바뀔 수 있어서 쓸 때마다 읽습니다)
  lightView.value.copy(lightDirection()).transformDirection(camera.matrixWorldInverse);
  const c = readInk();
  for (const name of GROUPS) {
    shared[name].inkSeen.value.set(c.r, c.g, c.b);
    shared[name].inkAmount.value = inkAmount(name);
    shared[name].inkSoft.value = cfg.soft;
  }
  modelSmooth.value = cfg.modelNormal === "smooth" ? 1 : 0;
}
updateInk();

// 도구용: 지금 셰이더가 보는 값
export function inkInfo() {
  const out = { seen: [seen.r, seen.g, seen.b], smooth: modelSmooth.value, light: lightDirection().toArray() };
  for (const name of GROUPS) out[name] = shared[name].inkAmount.value;
  return out;
}
