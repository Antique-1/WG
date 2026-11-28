import * as THREE from "three";
import { CONFIG } from "./config.js";

// ─────────────────────────────────────────────
// 외곽선: 캐릭터와 몹의 둘레에 어두운 선을 두릅니다. 배경이 어떤 색이든(빛을 받아 밝아진 바닥 위에서도) 윤곽이 또렷하게 보이게 하려는 것입니다.
// 배경 물체(벽, 기둥, 상자 등)에는 넣지 않습니다. 굵기와 색은 CONFIG.outline
//
// 방법(부풀린 껍데기): 같은 도형을 굵기만큼 부풀려서 어두운 단색으로 한 번 더 그리되, 화면에서 "조금 뒤에 있는 것처럼" 깊이를 밀어 둡니다.
// 그러면 원래 물체가 껍데기를 가리고, 물체의 윤곽 바깥으로 삐져나온 테두리만 선처럼 보입니다.
// 화면 전체를 다시 훑는 후처리 방식보다 싸고, 물체마다 넣고 뺄 수 있습니다
//
// (흔히 쓰는 것은 껍데기의 "안쪽 면만" 그리는 방법인데, 이 게임의 카메라는 좌우로 돌지 않아서 상자 모양 몹의 옆면이 정확히 옆을 봅니다.
//  그 방법으로는 옆쪽 윤곽에 선이 생기지 않아서 깊이를 미는 방법을 씁니다)
// ─────────────────────────────────────────────

// 껍데기를 뒤로 미는 거리(칸). 굵기보다 넉넉히 커야 원래 물체가 껍데기를 완전히 가립니다.
// 너무 크면 발밑의 선이 바닥 뒤로 들어가 많이 가려집니다(지금 값으로는 바닥에서 0.15칸쯤까지 가려집니다)
const PUSH_BACK = 0.18;
const worldPosition = new THREE.Vector3();

// mesh에 외곽선을 붙입니다(mesh의 자식으로 넣으므로 같이 움직이고 같이 커집니다).
//   shape  "box" 상자처럼 모서리가 각진 도형: 꼭짓점을 가로·세로·높이 방향으로 굵기만큼씩 밀어냅니다(면이 벌어지지 않습니다)
//          "round" 둥근 도형: 꼭짓점을 면이 향한 방향으로 굵기만큼 밀어냅니다
// 굵기가 0이면 아무것도 하지 않습니다
//   look  색과 굵기를 따로 정할 때 { color, width }(그림자 펫의 민트 테두리. 2026-11-28). 적지 않으면 CONFIG.outline의 어두운 선
export function addOutline(mesh, shape, look) {
  const cfg = look || CONFIG.outline;
  if (cfg.width <= 0) return null;
  const material = new THREE.MeshBasicMaterial({
    color: cfg.color, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: 0,
  });
  material.onBeforeCompile = function (shader) {
    shader.uniforms.outlineWidth = { value: cfg.width };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float outlineWidth;")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n" +
          (shape === "box" ? "transformed += sign(position) * outlineWidth;" : "transformed += normalize(normal) * outlineWidth;")
      );
  };
  // 같은 방식으로 부풀린 재질끼리만 셰이더를 같이 쓰게 하는 이름표
  material.customProgramCacheKey = function () { return "outline-" + shape; };
  const outline = new THREE.Mesh(mesh.geometry, material);
  // 깊이를 미는 양은 그릴 때마다 그때의 카메라에 맞춰 정합니다(카메라가 게임 중에 직교 ↔ 원근으로 바뀔 수 있습니다).
  // 그래픽 카드의 깊이 값은 "가장 작은 눈금(2의 24제곱분의 1)의 몇 배"로 밀 수 있습니다.
  //   직교 카메라: 깊이가 거리에 비례하므로, 밀 거리 ÷ 카메라가 보는 깊이 범위
  //   원근 카메라: 깊이가 거리에 비례하지 않아서(가까울수록 촘촘함) 이 물체가 있는 거리에서의 값으로 바꿔 계산합니다
  outline.onBeforeRender = function (renderer, scene, cam) {
    const push = PUSH_BACK + cfg.width;
    let share;
    if (cam.isOrthographicCamera) {
      share = push / (cam.far - cam.near);
    } else {
      const z = Math.max(cam.near, cam.position.distanceTo(outline.getWorldPosition(worldPosition)));
      share = push * cam.near * cam.far / ((cam.far - cam.near) * z * z);
    }
    material.polygonOffsetUnits = share * 16777216;
  };
  mesh.add(outline);
  return outline;
}
