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

// ── 모델용 외곽선(2026-11-29. G-1단계. 검사 모델(고양이)과 개발자 모드의 시험 모델이 씁니다) ──
// 위의 addOutline은 임시 도형(캡슐, 상자)용이라 모델에는 두 가지가 맞지 않습니다:
//   1) 뼈대 있는 메시: 껍데기가 보통 메시라서 뼈를 따라 움직이지 않고 처음 자세에 그대로 서 있습니다.
//      → 껍데기도 같은 뼈대에 묶습니다(SkinnedMesh + 같은 skeleton). 부풀리는 것은 뼈가 움직이기 전의 자리에서 하므로 그대로 따라갑니다
//   2) 각진 로우폴리: 면마다 법선이 따로라서(모서리의 꼭짓점이 면의 수만큼 겹쳐 있습니다) 법선 방향으로 밀면 모서리에서 껍데기가 벌어집니다.
//      → 같은 자리의 꼭짓점들의 법선을 평균한 "외곽선용 법선"(outlineNormal)을 한 번 계산해 두고 그 방향으로 밉니다
// 깊이를 뒤로 미는 방식과 색·굵기는 위와 같습니다(CONFIG.outline)

// 같은 자리(소수 넷째 자리까지)의 꼭짓점끼리 법선을 평균해 outlineNormal로 붙입니다. 도형은 복사본들이 같이 쓰므로 한 번만 계산합니다
export function ensureOutlineNormals(geometry) {
  if (geometry.attributes.outlineNormal) return;
  if (!geometry.attributes.normal) geometry.computeVertexNormals();
  const position = geometry.attributes.position;
  const normal = geometry.attributes.normal;
  const sums = new Map();
  const keyOf = function (i) {
    return Math.round(position.getX(i) * 10000) + "," + Math.round(position.getY(i) * 10000) + "," + Math.round(position.getZ(i) * 10000);
  };
  for (let i = 0; i < position.count; i++) {
    const key = keyOf(i);
    let sum = sums.get(key);
    if (!sum) { sum = new THREE.Vector3(); sums.set(key, sum); }
    sum.x += normal.getX(i); sum.y += normal.getY(i); sum.z += normal.getZ(i);
  }
  const out = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const sum = sums.get(keyOf(i));
    const length = Math.hypot(sum.x, sum.y, sum.z) || 1;
    out[i * 3] = sum.x / length; out[i * 3 + 1] = sum.y / length; out[i * 3 + 2] = sum.z / length;
  }
  geometry.setAttribute("outlineNormal", new THREE.BufferAttribute(out, 3));
}

// 모델의 메시 하나에 외곽선을 붙입니다. 뼈대에 묶인 메시면 껍데기도 같은 뼈대에 묶습니다.
//   scale  모델을 키운 배율(CONFIG.models의 scale). 굵기가 화면에서 임시 도형의 외곽선과 같아지게 그만큼 나눕니다
//   look   색과 굵기를 따로 정할 때 { color, width }
export function addModelOutline(mesh, scale, look) {
  const cfg = look || CONFIG.outline;
  if (cfg.width <= 0) return null;
  ensureOutlineNormals(mesh.geometry);
  // 모델의 껍데기는 "안쪽 면만" 그립니다(BackSide. 2026-11-29. G-2단계). 임시 도형의 껍데기(위의 addOutline)는 양쪽 면을 다 그리고 깊이를 밀어 가리는데,
  // 그 방법은 면을 비스듬히 볼 때 어긋납니다: 껍데기를 옆으로 굵기만큼 밀면 비스듬한 면에서는 깊이가 그보다 훨씬 많이 달라져서, 밀어 둔 깊이로는 가려지지 않습니다.
  // 검사 모델의 칼날(얇고 넓은 면)이 그랬습니다: 칼날을 비스듬히 보는 방향에서 껍데기의 앞면이 칼날 앞으로 나와 검은 줄무늬가 생겼습니다.
  // 안쪽 면만 그리면 카메라를 향한 껍데기는 아예 그리지 않으므로 그런 일이 없습니다(상자의 옆 윤곽에 선이 안 생기는 문제는 평균한 법선으로 귀퉁이를 비스듬히 밀어서 피합니다)
  const material = new THREE.MeshBasicMaterial({
    color: cfg.color, side: THREE.BackSide,
    polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: 0,
  });
  material.onBeforeCompile = function (shader) {
    shader.uniforms.outlineWidth = { value: cfg.width / (scale || 1) };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float outlineWidth;\nattribute vec3 outlineNormal;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed += outlineNormal * outlineWidth;");
  };
  material.customProgramCacheKey = function () { return "outline-model"; };
  let outline;
  if (mesh.isSkinnedMesh) {
    outline = new THREE.SkinnedMesh(mesh.geometry, material);
    outline.bind(mesh.skeleton, mesh.bindMatrix);
  } else {
    outline = new THREE.Mesh(mesh.geometry, material);
  }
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
  // 뼈대에 묶인 껍데기는 메시의 자식이 아니라 형제로 둡니다(뼈가 메시를 움직이므로 메시 밑에 두면 두 번 움직입니다). 그 밖에는 자식으로
  if (mesh.isSkinnedMesh && mesh.parent) {
    outline.position.copy(mesh.position);
    outline.quaternion.copy(mesh.quaternion);
    outline.scale.copy(mesh.scale);
    mesh.parent.add(outline);
  } else {
    mesh.add(outline);
  }
  outline.userData.isOutline = true;
  return outline;
}
