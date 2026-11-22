// ─────────────────────────────────────────────
// 타일별 조명 계산: 바닥 위의 한 점이 방 안의 광원들에서 빛을 얼마나 받는지 구합니다.
// 화면에 그리는 것은 roomart.js가 하고(타일의 색을 칠함), 이 파일은 숫자만 계산합니다.
//
// 진짜 조명 계산이 아니라 "거리만 보는 어림 계산"입니다. 방을 만들 때 한 번만 하므로 프레임마다 드는 비용이 없습니다.
//   광원까지의 거리가 0이면 그 광원의 세기 그대로, 닿는 거리(range)에서 0이 되도록 줄어듭니다
//   기둥 같은 물체가 빛을 가리는 것(그림자)은 따지지 않습니다
//   여러 광원의 빛은 더합니다(상한과 단계 나누기는 lightShare가 합니다)
// roomart.js는 이 계산을 타일의 네 모서리(이웃한 타일과 같이 쓰는 점)와 타일의 가운데에서 합니다
//
// 광원의 꼴 (roomart.js가 만들어 넘깁니다)
//   점광원  { type: "point", x, z, power 세기, range 닿는 거리(칸) }                기둥 위의 불꽃, 화로
//           facing: [fx, fz]를 적으면 그 방향으로만 비춥니다(바닥등). 정면이 가장 밝고 옆으로 갈수록 약해지며 뒤쪽은 0입니다.
//           focus는 옆으로 약해지는 꼴입니다(작을수록 넓게 퍼지고, 클수록 정면에 몰립니다)
//   띠 광원 { type: "ring", hw, hh 네모 고리의 가로·세로 절반, power, range }      외곽 띠(방 가장자리를 한 바퀴 도는 선)
// ─────────────────────────────────────────────

// (x, z)에서 광원 source의 가장 가까운 점까지의 벡터 [dx, dz]
function toSource(x, z, source) {
  if (source.type === "point") return [source.x - x, source.z - z];
  // 네모 고리: 고리 위에서 가장 가까운 점을 찾습니다
  const ax = Math.abs(x);
  const az = Math.abs(z);
  const sx = x < 0 ? -1 : 1;
  const sz = z < 0 ? -1 : 1;
  if (ax <= source.hw && az <= source.hh) {
    // 고리 안쪽: 네 변 가운데 가까운 변으로
    if (source.hw - ax <= source.hh - az) return [sx * (source.hw - ax), 0];
    return [0, sz * (source.hh - az)];
  }
  // 고리 바깥쪽: 고리의 범위 안으로 끌어당긴 점이 가장 가까운 점입니다
  return [sx * Math.min(ax, source.hw) - x, sz * Math.min(az, source.hh) - z];
}

// 바닥 위의 점 (x, z)가 받는 빛.
//   falloff  거리에 따라 줄어드는 꼴. 1이면 일정하게 줄고, 클수록 광원 가까이에만 몰립니다
// 돌려주는 값: { amount 받은 빛의 합(상한을 씌우기 전), dirX, dirZ 가장 많이 비추는 광원 쪽의 방향(길이 1. 빛이 없으면 0, 0) }
export function tileLight(x, z, sources, falloff) {
  let amount = 0;
  let best = 0;
  let dirX = 0;
  let dirZ = 0;
  for (const source of sources) {
    // 고르게 깔린 빛(type "ambient"): 자리와 관계없이 power만큼 더합니다. 방향은 없습니다(로비의 기본 밝기. 탑의 방에는 없습니다)
    if (source.type === "ambient") {
      amount += Math.max(0, source.power);
      continue;
    }
    if (source.power <= 0 || source.range <= 0) continue;
    const to = toSource(x, z, source);
    const distance = Math.hypot(to[0], to[1]);
    if (distance >= source.range) continue;
    let got = source.power * Math.pow(1 - distance / source.range, falloff);
    if (source.facing && distance > 0.001) {
      // 광원에서 이 자리로 가는 방향이 광원이 향한 방향과 얼마나 같은지(1 = 정면, 0 = 바로 옆, 음수 = 뒤)
      const front = -(to[0] * source.facing[0] + to[1] * source.facing[1]) / distance;
      if (front <= 0) continue;
      got *= Math.pow(front, source.focus || 1);
    }
    amount += got;
    if (got > best) {
      best = got;
      // 광원이 바로 그 자리에 있으면(기둥이 선 칸의 가운데) 방향이 없습니다
      dirX = distance > 0.001 ? to[0] / distance : 0;
      dirZ = distance > 0.001 ? to[1] / distance : 0;
    }
  }
  return { amount: amount, dirX: dirX, dirZ: dirZ };
}

// 받은 빛(amount)을 0 ~ 1의 비율로 바꿉니다(1 = 상한까지 받음).
//   cap    상한. 이보다 많이 받아도 1입니다
//   steps  단계 수. 0이면 단계로 나누지 않고 부드럽게 이어지는 값 그대로, 8이면 여덟 단계로 끊습니다
export function lightShare(amount, cap, steps) {
  if (amount <= 0 || cap <= 0) return 0;
  const share = Math.min(amount, cap) / cap;
  if (steps > 0) return Math.min(1, Math.ceil(share * steps - 1e-6) / steps);
  return share;
}
