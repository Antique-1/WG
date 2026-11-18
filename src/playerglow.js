import * as THREE from "three";
import { CONFIG } from "./config.js";
import { scene } from "./scene.js";
import { game } from "./state.js";
import { player } from "./player.js";

// ─────────────────────────────────────────────
// 캐릭터 둘레의 은은한 빛(디렉터, 2026-11-18). 두 부분으로 되어 있고 값은 CONFIG.playerGlow에 있습니다
//   바닥의 빛   캐릭터 주변의 바닥을 "그 자리의 원래 색 그대로" 밝게 합니다. 색을 더하지 않고, 이미 그려진 바닥의 색에 1보다 큰 값을 곱합니다
//               (가운데에서 boost배, 바깥으로 갈수록 1배). 그래서 타일의 선, 균열, 줄눈, 외곽 띠, 가운데 문양이 제 색을 지킨 채 같이 밝아집니다.
//               (처음에는 따뜻한 색을 바닥에 더했는데 탁한 갈색 막처럼 보여서 바꿨습니다. 더하는 빛은 어두운 바닥의 색을 덮어 버립니다)
//               방법: 캐릭터를 따라다니는 둥근 판 한 장을 "화면에 이미 있는 색 × (1 + 판의 색)"으로 섞이게 그립니다(아래 glowMaterial).
//               바닥 재질을 고치지 않고 타일별 조명도 다시 계산하지 않습니다. 그리는 순간에 밝히는 것뿐입니다.
//               그림자 받이보다 먼저 그리므로 캐릭터와 기둥의 그림자는 밝아진 바닥 위에 그대로 집니다(발밑의 그림자가 유지됩니다).
//               공격 예고 같은 바닥 표시는 이 판보다 나중에 그려져서 밝아지지 않습니다
//   몹에 닿는 빛 약한 포인트 라이트 하나. 캐릭터 머리 바로 위에 두어서 가까이 있는 몹(과 기둥, 상자)의 윗면이 살짝 밝아집니다.
//               카메라가 위에서 내려다보므로 윗면이 빛을 받아야 화면에 보입니다. 캐릭터 자신의 머리도 같은 만큼 밝아집니다
// 색은 바이옴과 관계없이 고정입니다
// ─────────────────────────────────────────────

const TEXTURE_SIZE = 256;
const Y_GLOW = 0.014;   // 가운데 문양(0.012)보다 위, 그림자 받이(0.02)보다 아래

// 밝기 그림: 가운데(캐릭터 자리)가 1, 가장자리에서 0. 바깥으로 갈수록 부드럽게 사라집니다
function makeFalloffTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = TEXTURE_SIZE;
  canvas.height = TEXTURE_SIZE;
  const ctx = canvas.getContext("2d");
  const image = ctx.createImageData(TEXTURE_SIZE, TEXTURE_SIZE);
  const half = TEXTURE_SIZE / 2;
  for (let y = 0; y < TEXTURE_SIZE; y++) {
    for (let x = 0; x < TEXTURE_SIZE; x++) {
      const t = Math.min(1, Math.hypot(x + 0.5 - half, y + 0.5 - half) / half);
      const k = 1 - t * t;
      const v = Math.round(255 * k * k);
      const i = (y * TEXTURE_SIZE + x) * 4;
      image.data[i] = v;
      image.data[i + 1] = v;
      image.data[i + 2] = v;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;   // 색이 아니라 밝기 값이므로 그대로 씁니다
  return texture;
}

const cfg = CONFIG.playerGlow;

// 섞는 방식: 결과 = 판의 색 × 화면의 색 + 화면의 색 × 1 = 화면의 색 × (1 + 판의 색).
// 판의 색이 0.35이면 그 자리의 바닥이 1.35배가 되고, 0이면 그대로입니다
const glowMaterial = new THREE.MeshBasicMaterial({
  map: makeFalloffTexture(),
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor,
  transparent: true, depthWrite: false, fog: false,
  polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
});
const glow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), glowMaterial);
glow.renderOrder = -1.5;   // 바닥의 다른 빛과 문양 뒤(그것들도 같이 밝아지게), 그림자 받이(-1) 앞
glow.visible = false;
scene.add(glow);

// 몹에 닿는 빛. 광원의 개수가 바뀌면 조명을 받는 재질을 전부 다시 준비해야 하므로(화면이 잠깐 멈춥니다)
// 처음부터 장면에 넣어 두고 세기만 바꿉니다. decay 0: 닿는 거리 안에서는 거의 고르게 비추고 끝에서 부드럽게 사라집니다
const light = new THREE.PointLight(cfg.color, 0, 1, 0);
scene.add(light);

const warm = new THREE.Color();

// 매 프레임 호출: 빛을 캐릭터 자리로 옮깁니다. 싸우는 중이 아니면 끕니다. 값은 매번 CONFIG에서 읽어서 고치면 바로 반영됩니다
export function updatePlayerGlow() {
  const on = (game.phase === "farming" || game.phase === "boss") && player.visible;
  const extra = Math.max(0, cfg.boost - 1);   // 가운데에서 더 밝아지는 양(1.35배면 0.35)
  glow.visible = on && extra > 0;
  light.intensity = on ? cfg.mobLight : 0;
  if (!on) return;
  const r = cfg.radiusTiles * CONFIG.env.tileSize;
  glow.position.set(player.position.x, Y_GLOW, player.position.z);
  glow.scale.set(r, 1, r);
  // 판의 색 = 더 밝아지는 양 × (흰색에 따뜻한 색을 warmShare만큼 섞은 색). 따뜻한 색은 가장 밝은 성분이 1이 되게 맞춰서
  // 붉은 쪽은 그대로 밝아지고 푸른 쪽만 아주 조금 덜 밝아집니다
  warm.set(cfg.color);
  const top = Math.max(warm.r, warm.g, warm.b, 1e-6);
  const share = Math.max(0, Math.min(1, cfg.warmShare));
  glowMaterial.color.setRGB(
    extra * (1 - share + share * warm.r / top),
    extra * (1 - share + share * warm.g / top),
    extra * (1 - share + share * warm.b / top)
  );
  light.color.set(cfg.color);
  light.distance = cfg.mobLightTiles * CONFIG.env.tileSize;
  light.position.set(player.position.x, cfg.lightHeight, player.position.z);
}
