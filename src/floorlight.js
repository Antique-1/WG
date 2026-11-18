// ─────────────────────────────────────────────
// 타일별 조명 계산: 바닥 타일 한 칸이 방 안의 광원들에서 빛을 얼마나 받는지 구합니다.
// 화면에 그리는 것은 roomart.js가 하고(타일의 색을 칠함), 이 파일은 숫자만 계산합니다.
//
// 진짜 조명 계산이 아니라 "거리만 보는 어림 계산"입니다. 방을 만들 때 한 번만 하므로 프레임마다 드는 비용이 없습니다.
//   타일의 가운데에서 광원까지의 거리가 0이면 그 광원의 세기 그대로, 닿는 거리(range)에서 0이 되도록 줄어듭니다
//   기둥 같은 물체가 빛을 가리는 것(그림자)은 따지지 않습니다
//   여러 광원의 빛은 더합니다(상한과 단계 나누기는 lightLevel이 합니다)
//
// 광원의 꼴 (roomart.js가 만들어 넘깁니다)
//   점광원  { type: "point", x, z, power 세기, range 닿는 거리(칸) }                화로, 기둥 밑동의 고리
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

// 타일 한 칸(가운데가 x, z)이 받는 빛.
//   falloff  거리에 따라 줄어드는 꼴. 1이면 일정하게 줄고, 클수록 광원 가까이에만 몰립니다
// 돌려주는 값: { amount 받은 빛의 합(상한을 씌우기 전), dirX, dirZ 가장 많이 비추는 광원 쪽의 방향(길이 1. 빛이 없으면 0, 0) }
export function tileLight(x, z, sources, falloff) {
  let amount = 0;
  let best = 0;
  let dirX = 0;
  let dirZ = 0;
  for (const source of sources) {
    if (source.power <= 0 || source.range <= 0) continue;
    const to = toSource(x, z, source);
    const distance = Math.hypot(to[0], to[1]);
    if (distance >= source.range) continue;
    const got = source.power * Math.pow(1 - distance / source.range, falloff);
    amount += got;
    if (got > best) {
      best = got;
      // 광원이 타일 한가운데에 있으면(기둥이 선 칸) 방향이 없습니다
      dirX = distance > 0.001 ? to[0] / distance : 0;
      dirZ = distance > 0.001 ? to[1] / distance : 0;
    }
  }
  return { amount: amount, dirX: dirX, dirZ: dirZ };
}

// 받은 빛(amount)을 단계로 나눕니다. 0 = 빛을 받지 않음, 1 ~ steps = 받은 단계.
//   cap    상한. 이보다 많이 받아도 가장 높은 단계입니다
//   floor  이 값보다 적게 받은 타일은 받지 않은 것으로 칩니다(아주 희미한 빛까지 한 단계로 치면 방 전체가 물듭니다)
export function lightLevel(amount, cap, steps, floor) {
  if (amount <= floor || cap <= 0 || steps <= 0) return 0;
  return Math.min(steps, Math.max(1, Math.ceil(Math.min(amount, cap) / cap * steps - 1e-6)));
}
