import * as THREE from "three";
import { CONFIG } from "./config.js";
import { scene } from "./scene.js";
import { game } from "./state.js";
import { player } from "./player.js";

// ─────────────────────────────────────────────
// 캐릭터 둘레의 은은한 빛(디렉터, 2026-11-18). 두 부분으로 되어 있고 값은 CONFIG.playerGlow에 있습니다
//   바닥의 빛   캐릭터를 따라다니는 둥근 빛 그림 한 장. 색을 더하는 재질이라 어두운 바닥에서는 느껴지고 밝은 바닥에서는 거의 안 보입니다.
//               캐릭터 바로 아래는 비워 둔 고리 모양이고(빛은 발밑의 그림자 바깥에서 시작합니다), 바깥으로 갈수록 부드럽게 사라집니다.
//               그림자 받이보다 먼저 그려서 캐릭터와 기둥의 그림자가 이 빛 위에도 그대로 집니다
//   몹에 닿는 빛 약한 포인트 라이트 하나. 캐릭터 머리 바로 위에 두어서 가까이 있는 몹(과 기둥, 상자)의 윗면이 살짝 밝아집니다.
//               카메라가 위에서 내려다보므로 윗면이 빛을 받아야 화면에 보입니다. 캐릭터 자신의 머리도 같은 만큼 밝아집니다
// 색은 바이옴과 관계없이 고정입니다. 바닥 타일의 조명(타일별 조명)은 건드리지 않습니다: 타일 위에 빛 그림을 얹을 뿐입니다
// ─────────────────────────────────────────────

const TEXTURE_SIZE = 256;
const Y_GLOW = 0.014;   // 가운데 문양(0.012)보다 위, 그림자 받이(0.02)보다 아래

// 고리 모양의 밝기 그림: 가운데(캐릭터 발밑)는 0, inner에서 시작해 조금 바깥에서 가장 밝고, 가장자리(1)에서 0이 됩니다.
// inner: 빛이 시작하는 자리(반경에 대한 비율)
function makeRingTexture(inner) {
  const canvas = document.createElement("canvas");
  canvas.width = TEXTURE_SIZE;
  canvas.height = TEXTURE_SIZE;
  const ctx = canvas.getContext("2d");
  const image = ctx.createImageData(TEXTURE_SIZE, TEXTURE_SIZE);
  const smooth = function (a, b, x) {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const peak = inner + (1 - inner) * 0.22;   // 가장 밝은 자리
  const half = TEXTURE_SIZE / 2;
  for (let y = 0; y < TEXTURE_SIZE; y++) {
    for (let x = 0; x < TEXTURE_SIZE; x++) {
      const t = Math.hypot(x + 0.5 - half, y + 0.5 - half) / half;
      const out = 1 - smooth(peak, 1, t);
      const v = Math.round(255 * smooth(inner, peak, t) * out * out);   // 바깥쪽은 제곱으로 더 길고 부드럽게 사라지게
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
const radius = cfg.radiusTiles * CONFIG.env.tileSize;

const glowMaterial = new THREE.MeshBasicMaterial({
  map: makeRingTexture(Math.min(0.9, cfg.innerRadius / radius)),
  blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false,
  polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
});
const glow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), glowMaterial);
glow.renderOrder = -1.5;   // 바닥의 다른 빛과 문양 뒤, 그림자 받이(-1) 앞
glow.visible = false;
scene.add(glow);

// 몹에 닿는 빛. 광원의 개수가 바뀌면 조명을 받는 재질을 전부 다시 준비해야 하므로(화면이 잠깐 멈춥니다)
// 처음부터 장면에 넣어 두고 세기만 바꿉니다. decay 0: 닿는 거리 안에서는 거의 고르게 비추고 끝에서 부드럽게 사라집니다
const light = new THREE.PointLight(cfg.color, 0, 1, 0);
scene.add(light);

// 매 프레임 호출: 빛을 캐릭터 자리로 옮깁니다. 싸우는 중이 아니면 끕니다. 값은 매번 CONFIG에서 읽어서 고치면 바로 반영됩니다
export function updatePlayerGlow() {
  const on = (game.phase === "farming" || game.phase === "boss") && player.visible;
  glow.visible = on && cfg.strength > 0;
  light.intensity = on ? cfg.mobLight : 0;
  if (!on) return;
  const r = cfg.radiusTiles * CONFIG.env.tileSize;
  glow.position.set(player.position.x, Y_GLOW, player.position.z);
  glow.scale.set(r, 1, r);
  glowMaterial.color.set(cfg.color).multiplyScalar(cfg.strength);
  light.color.set(cfg.color);
  light.distance = cfg.mobLightTiles * CONFIG.env.tileSize;
  light.position.set(player.position.x, cfg.lightHeight, player.position.z);
}
