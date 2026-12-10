import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { CONFIG } from "./config.js";
import { renderer, scene, camera } from "./scene.js";

// ─────────────────────────────────────────────
// 후처리: 장면을 다 그린 뒤 화면 전체에 덧입히는 효과 (블룸, 비네트)
//
// 한 프레임을 그리는 순서 (renderFrame)
//   1) 빛 번짐용 그림: "빛나는 물체"만 제 색으로, 나머지는 전부 검게 칠해서 한 번 그린 뒤 흐리게 번지게 합니다
//   2) 본 그림: 장면을 평소대로 그립니다
//   3) 합치기: 본 그림 위에 1)의 번진 빛을 더하고, 화면 가장자리를 어둡게 누릅니다(비네트)
//   4) 색 변환: 계산용 색을 모니터용 색으로 바꿔 화면에 내보냅니다
//
// 빛나는 물체만 따로 그리는 이유(선택 블룸): 흔한 방식은 "화면에서 일정 밝기 이상인 곳은 전부 번지게" 하는 것인데,
// 그러면 팔레트를 파랑·보라 같은 어두운 색으로 바꿨을 때 테두리의 빛이 사라지고,
// 적이 맞을 때의 흰 번쩍임처럼 의도하지 않은 것까지 번집니다. 지정한 물체만 번지게 하면 색과 관계없이 세기가 일정합니다
//
// 나머지를 숨기지 않고 "검게 칠해서" 그리는 이유: 숨기면 기둥이나 캐릭터 뒤에 있는 빛이 그 물체를 뚫고 번져 보입니다
// ─────────────────────────────────────────────

// 빛나는 물체 표시: 물체에는 "층(layer)" 번호표를 여러 개 붙일 수 있습니다. 1번 층이 붙은 물체만 블룸이 걸립니다
const BLOOM_LAYER = 1;
const bloomLayers = new THREE.Layers();
bloomLayers.set(BLOOM_LAYER);

// obj를 빛나는 물체로 지정합니다(블룸이 걸립니다). 다른 파일에서 빛나게 하고 싶은 물체에 부르면 됩니다
export function markGlow(obj) {
  obj.layers.enable(BLOOM_LAYER);
}
// 켜고 끌 수 있게(2026-12-10. vfx.js: 형광 스타일일 때만 VFX를 빛 번짐에 넣습니다)
export function setGlow(obj, on) {
  if (on) obj.layers.enable(BLOOM_LAYER);
  else obj.layers.disable(BLOOM_LAYER);
}

const size = renderer.getSize(new THREE.Vector2());
const pixelRatio = renderer.getPixelRatio();

// 1) 빛 번짐용
const bloomComposer = new EffectComposer(renderer);
bloomComposer.renderToScreen = false;
const bloomRender = new RenderPass(scene, camera);
bloomComposer.addPass(bloomRender);
// 마지막 값(기준 밝기)이 0인 이유: 이 그림에는 빛나는 물체만 색이 있으므로 밝기로 다시 걸러 낼 필요가 없습니다
const bloomPass = new UnrealBloomPass(size.clone(), CONFIG.env.bloom.strength, CONFIG.env.bloom.radius, 0);
bloomComposer.addPass(bloomPass);

// 2) ~ 4) 본 그림. 후처리를 거치면 렌더러의 계단 현상 제거(antialias)가 적용되지 않아서,
// 그림을 받아 두는 판(렌더 타깃)에 직접 4배 샘플링을 겁니다
const mainTarget = new THREE.WebGLRenderTarget(size.x * pixelRatio, size.y * pixelRatio, {
  type: THREE.HalfFloatType,
  samples: 4,
});
const mainComposer = new EffectComposer(renderer, mainTarget);
const mainRender = new RenderPass(scene, camera);
mainComposer.addPass(mainRender);

// 합치기 + 비네트를 한 번에 하는 화면 전체 셰이더
const finishPass = new ShaderPass(
  new THREE.ShaderMaterial({
    uniforms: {
      baseTexture: { value: null },
      // 블룸 패스 안에서 "번진 빛만" 모아 둔 그림. 블룸 패스의 최종 결과(원본 + 번진 빛)를 쓰면
      // 빛나는 물체가 본 그림에서 한 번, 여기서 또 한 번 더해져 색이 하얗게 날아갑니다
      bloomTexture: { value: bloomPass.renderTargetsHorizontal[0].texture },
      bloomOn: { value: 1 },
      vignetteStrength: { value: 0 },
      vignetteStart: { value: 0 },
      vignetteEnd: { value: 1 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D baseTexture;
      uniform sampler2D bloomTexture;
      uniform float bloomOn;
      uniform float vignetteStrength;
      uniform float vignetteStart;
      uniform float vignetteEnd;
      varying vec2 vUv;
      void main() {
        vec4 base = texture2D(baseTexture, vUv);
        vec3 color = base.rgb + texture2D(bloomTexture, vUv).rgb * bloomOn;
        // 화면 중앙에서의 거리: 중앙 0, 구석 1
        float d = distance(vUv, vec2(0.5)) / 0.7071;
        color *= 1.0 - vignetteStrength * smoothstep(vignetteStart, vignetteEnd, d);
        gl_FragColor = vec4(color, base.a);
      }
    `,
  }),
  "baseTexture"
);
mainComposer.addPass(finishPass);
mainComposer.addPass(new OutputPass());

window.addEventListener("resize", function () {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const ratio = renderer.getPixelRatio();
  bloomComposer.setSize(w, h);
  // 판을 직접 만들어 넘긴 쪽은 화면 배율(pixelRatio)을 스스로 곱하지 않아서 여기서 곱해 줍니다
  mainComposer.setSize(w * ratio, h * ratio);
});

// 빛 번짐용 그림을 그리는 동안만, 빛나지 않는 물체를 검게 바꿔 둡니다
const blackMaterial = new THREE.MeshBasicMaterial({ color: 0x000000 });
const blackBackground = new THREE.Color(0x000000);
const swapped = [];   // [물체, 원래 재질] 쌍
const hidden = [];    // 잠깐 숨긴 물체

function darkenOthers(obj) {
  if (obj.layers.test(bloomLayers)) return;      // 빛나는 물체는 그대로
  if (obj.isMesh) {
    // 반투명한 것(공격 예고, 궤적, 문양 등)은 뒤를 가리지 않으므로 검게 칠하지 않고 숨깁니다
    const material = obj.material;
    const transparent = Array.isArray(material) ? material.some(function (m) { return m.transparent; }) : material.transparent;
    if (transparent) {
      hidden.push(obj);
      obj.visible = false;
    } else {
      swapped.push(obj, material);
      obj.material = blackMaterial;
    }
  } else if (obj.isSprite || obj.isLine || obj.isPoints) {
    hidden.push(obj);
    obj.visible = false;
  }
}

function restoreOthers() {
  for (let i = 0; i < swapped.length; i += 2) swapped[i].material = swapped[i + 1];
  for (const obj of hidden) obj.visible = true;
  swapped.length = 0;
  hidden.length = 0;
}

// 한 프레임을 화면에 그립니다. 메인 루프가 매 프레임 부릅니다
export function renderFrame() {
  const cfg = CONFIG.env;
  // 카메라는 게임 중에 바뀔 수 있습니다(직교 ↔ 원근). 언제나 지금 쓰는 카메라로 그립니다
  bloomRender.camera = camera;
  mainRender.camera = camera;
  const uniforms = finishPass.uniforms;
  uniforms.vignetteStrength.value = cfg.vignette.strength;
  uniforms.vignetteStart.value = cfg.vignette.start;
  uniforms.vignetteEnd.value = cfg.vignette.end;

  const bloomOn = cfg.bloom.strength > 0;
  uniforms.bloomOn.value = bloomOn ? 1 : 0;
  if (bloomOn) {
    bloomPass.strength = cfg.bloom.strength;
    bloomPass.radius = cfg.bloom.radius;
    scene.traverseVisible(darkenOthers);
    // 배경도 검정으로 바꿔 둡니다. 허공의 색(남색)을 그대로 두면 화면 전체가 "빛나는 것"으로 잡혀 뿌옇게 번집니다
    const background = scene.background;
    scene.background = blackBackground;
    renderer.shadowMap.autoUpdate = false;   // 검게 칠한 그림에는 그림자가 필요 없으므로 그림자 계산을 건너뜁니다
    bloomComposer.render();
    renderer.shadowMap.autoUpdate = true;
    scene.background = background;
    restoreOthers();
  }

  mainComposer.render();
}
