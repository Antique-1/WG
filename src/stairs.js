import * as THREE from "three";
import { CONFIG } from "./config.js";
import { inkSide } from "./ink.js";
import { markGlow } from "./postfx.js";

// ─────────────────────────────────────────────
// 내려가는 계단의 겉모습(2026-11-23). 앞쪽 낮은 턱의 가운데를 튼 자리에 놓습니다.
// 두 곳이 같은 모양을 씁니다: 로비의 탑 입구(lobby.js)와 탑의 방의 귀환 계단(room.js).
// 처음에는 로비에만 있던 것을(lobby.js의 buildTowerGate) 귀환 계단을 넣으면서 이 파일로 꺼냈습니다.
//
// 위에서 봐도 "아래로 내려간다"가 읽히게 단이 내려갈수록 어둡습니다.
// 열린 모습과 닫힌 모습을 둘 다 만들어 돌려주고, 쓰는 쪽이 골라 보여 줍니다(문의 makeDoorLook과 같은 방식)
//   열림: 계단 맨 아래의 빛나는 면 + 난간 안쪽 가장자리의 빛나는 선(계단 너머의 장소에서 올라오는 빛)
//   닫힘: 계단 위를 덮은 어두운 덮개 두 장(가운데에 가는 틈)
// 이 파일은 겉모습만 만듭니다. 쓸 수 있는지, 팻말, 점등은 쓰는 쪽이 맡습니다
// ─────────────────────────────────────────────

// 색 hex를 factor배 밝게(1보다 작으면 어둡게) 한 색. 화면에 보이는 밝기 기준으로 곱합니다(room.js, lobby.js와 같은 방법)
function shade(hex, factor) {
  const c = new THREE.Color(hex).convertLinearToSRGB();
  return new THREE.Color().setRGB(Math.min(1, c.r * factor), Math.min(1, c.g * factor), Math.min(1, c.b * factor), THREE.SRGBColorSpace);
}

// 한 가지 색의 평평한 네모(조명을 받지 않는 재질)
function flat(w, h, color) {
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: color, side: THREE.DoubleSide }));
}

// 계단 하나의 겉모습을 만듭니다.
//   options.x          계단의 가로 가운데
//   options.z0         계단이 시작되는 선(걸을 수 있는 범위의 앞쪽 끝). 계단은 여기서 +z(화면 아래쪽)로 내려갑니다
//   options.w          트인 폭 / steps 단의 수 / stepDepth 단 하나의 깊이 / stepDrop 단 하나가 내려가는 높이
//   options.palette    색을 가져올 바이옴 토큰({ floor, wall })
//   options.light      빛의 색(THREE.Color. 밝기까지 곱한 색)
//   options.stepShades 단마다의 색 = floor 색 × 이 값들(내려갈수록 어둡게)
// 돌려주는 값: { base 계단의 몸(단, 양옆의 벽, 난간), open 열린 모습, closed 닫힌 모습, glows 열릴 때 점등하는 물체들, run 계단 전체의 깊이 }
export function makeStairsLook(options) {
  const wall = CONFIG.env.wall;
  const t = options.palette;
  const x = options.x || 0;
  const z0 = options.z0;
  const half = options.w / 2;
  const run = options.steps * options.stepDepth;       // 계단 전체의 깊이
  const bottom = -options.steps * options.stepDrop;    // 맨 아래 단의 높이

  // 몸: 단마다 디딤판(위를 보는 면)과 챌판(단과 단 사이의 세운 면. 카메라 쪽을 봅니다)
  const base = new THREE.Group();
  for (let i = 1; i <= options.steps; i++) {
    const k = options.stepShades[Math.min(i - 1, options.stepShades.length - 1)];
    const tread = flat(options.w, options.stepDepth, shade(t.floor, k));
    tread.rotation.x = -Math.PI / 2;
    tread.position.set(x, -i * options.stepDrop, z0 + (i - 0.5) * options.stepDepth);
    base.add(tread);
    const riser = flat(options.w, options.stepDrop, inkSide(shade(t.floor, k * 0.7)));   // 세운 면은 먹색 쪽으로(먹 그림자의 환경 진하기. ink.js)
    riser.position.set(x, -(i - 0.5) * options.stepDrop, z0 + (i - 1) * options.stepDepth);
    base.add(riser);
  }
  // 계단 양옆의 벽(바닥 아래로 파인 면)과 난간(앞쪽 턱과 같은 높이의 낮은 벽)
  for (const sx of [-1, 1]) {
    const cheek = flat(run, -bottom, inkSide(shade(t.wall, wall.sideShade * 0.75)));
    cheek.rotation.y = Math.PI / 2;
    cheek.position.set(x + sx * half, bottom / 2, z0 + run / 2);
    base.add(cheek);
    const side = function () { return new THREE.MeshBasicMaterial({ color: inkSide(shade(t.wall, wall.sideShade)) }); };
    // 상자의 여섯 면: 오른쪽, 왼쪽, 위, 아래, 앞, 뒤. 윗면만 밝습니다
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.4, wall.frontHeight, run - wall.thickness), [
      side(), side(), new THREE.MeshBasicMaterial({ color: shade(t.wall, wall.topShade) }), side(), side(), side(),
    ]);
    rail.position.set(x + sx * (half + 0.2), wall.frontHeight / 2, z0 + wall.thickness + (run - wall.thickness) / 2);
    base.add(rail);
  }

  // 열림: 계단 맨 아래의 빛나는 면과 난간 안쪽 가장자리의 선. 빛 번짐(블룸)이 걸립니다
  const open = new THREE.Group();
  const end = flat(options.w, options.stepDrop * 1.5, options.light.clone());
  end.position.set(x, bottom + options.stepDrop * 0.75, z0 + run);
  markGlow(end);
  open.add(end);
  for (const sx of [-1, 1]) {
    const line = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, run), new THREE.MeshBasicMaterial({ color: options.light.clone() }));
    line.position.set(x + sx * (half - 0.04), 0.02, z0 + run / 2);
    markGlow(line);
    open.add(line);
  }

  // 닫힘: 계단 위를 덮은 어두운 덮개 두 장(가운데에 가는 틈). 닫힌 문짝과 같은 어두운 돌색입니다
  const closed = new THREE.Group();
  const lidColor = shade(t.wall, CONFIG.env.door.closedShade);
  for (const sx of [-1, 1]) {
    const lid = flat(half - 0.04, run, lidColor);
    lid.rotation.x = -Math.PI / 2;
    lid.position.set(x + sx * (half + 0.04) / 2, 0.01, z0 + run / 2);
    closed.add(lid);
  }
  const seam = flat(0.08, run, shade(t.wall, CONFIG.env.door.closedShade * 0.5));
  seam.rotation.x = -Math.PI / 2;
  seam.position.set(x, 0.008, z0 + run / 2);
  closed.add(seam);

  return { base: base, open: open, closed: closed, glows: open.children.slice(), run: run };
}
