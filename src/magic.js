import { CONFIG } from "./config.js";
import { game, room, enemies } from "./state.js";
import { bladeLoadout, ownedEffect } from "./perk.js";
import { player } from "./player.js";
import { onSwing, strike } from "./combat.js";
import { playSound } from "./sound.js";
import {
  createBlade, setBladeTrail, removeBlade, boltFx, createRift, setRiftProgress, burstRift, removeRift,
  createTrail, moveTrail, releaseTrail, clearAllyFx,
} from "./allyfx.js";

// ─────────────────────────────────────────────
// 눈에 보이는 퍼크의 전투(디렉터, 2026-11-28. D-1단계): 마법 칼날, 연쇄 번개, 균열, 질주 베기.
// 그전의 퍼크는 거의 수치였습니다(공격 간격 -6% 같은 것). 고르면 내 캐릭터가 어떻게 되는지가 그려지지 않아 "고를 때의 고민"이 약했습니다.
// 이 파일의 퍼크는 고르는 순간부터 화면에 보입니다.
//
//   마법 칼날(연타의 간판)  휘두를 때마다 칼날이 캐릭터 둘레에 나타나 가장 가까운 적에게 날아갑니다. 연타 세트 3개면 2개, 6개면 3개 + 관통
//   연쇄 번개(연타)         휘두르기가 맞으면 확률로, 맞은 적에게서 가까운 적 2명에게 차례로 튑니다(튈 적이 없으면 맞은 적에게 한 번 떨어집니다)
//   균열(강타)              치명타가 난 자리에 균열이 생기고 잠시 뒤 터집니다
//   질주 베기(회피)         구르는 동안 지나간 자리의 적에게 피해를 줍니다
// (처형, 시간 연소, 시간 동결, 흘리기는 다른 파일에 있습니다: combat.js, perk.js, timer.js, player.js와 enemy.js)
//
// 피해는 전부 combat.js의 strike로 줍니다: 휘두르기와 같은 계산(공격력 × 그 적에 대한 피해 증가 × 치명타)이고 처형도 같이 듣습니다.
// 탑의 몹, 엘리트, 용, 허수아비에게 똑같이 발동합니다.
// 이 효과들의 적중과 치명타는 다른 효과를 다시 부르지 않습니다(칼날이 맞아도 번개가 튀지 않고, 균열의 치명타가 새 균열을 만들지 않습니다): 끝없이 이어지지 않게.
// 휘둘렀다는 사실은 combat.js가 onSwing으로 등록한 함수(아래 onPlayerSwing)를 불러 알립니다. 겉모습은 allyfx.js, 값은 CONFIG.perkFx와 base.perks
// ─────────────────────────────────────────────

const cfg = CONFIG.perkFx;

const blades = [];   // 떠 있거나 날아가는 칼날 { look, target, wait, ox, oz, dirX, dirZ, flown, percent, pierce, hit(이미 맞힌 적들), launched }
const rifts = [];    // 터지기를 기다리는 균열 { look, x, z, left, total, radius, percent }
const dash = { active: false, hit: new Set(), trail: null };   // 지금 구르기의 질주 베기
let roomKey = "";    // 지금 방을 가리키는 글. 달라지면 방이 바뀐 것이라 남은 마법을 치웁니다
let roomPillars = null;   // 지금 방의 기둥 목록(방을 만들 때마다 새 배열입니다. 같은 층을 다시 만들어도 알아채게)

// 확인 도구와 개발자가 보는 셈(이번 판에 일어난 횟수). 게임은 쓰지 않습니다
export const magicLog = { blades: 0, bladeHits: 0, pierceHits: 0, bolts: 0, boltHits: 0, rifts: 0, riftHits: 0, dashHits: 0 };

function alive(e) {
  return e.hp > 0 && enemies.indexOf(e) !== -1;
}

// (x, z)에서 가까운 순서로, range칸 안의 살아 있는 적들. skip에 든 적은 뺍니다
function nearest(x, z, range, skip) {
  const list = [];
  for (const e of enemies) {
    if (e.hp <= 0 || (skip && skip.indexOf(e) !== -1)) continue;
    const d = Math.hypot(e.group.position.x - x, e.group.position.z - z) - e.radius;   // 몸의 가장자리까지의 거리(큰 적도 공평하게)
    if (d <= range) list.push({ enemy: e, d: d });
  }
  list.sort(function (a, b) { return a.d - b.d; });
  return list.map(function (item) { return item.enemy; });
}

// ── 휘둘렀을 때(combat.js가 부릅니다) ──

function onPlayerSwing(info) {
  // 마법 칼날: 사거리 안에 적이 있을 때만 나옵니다. 칼날이 여럿이면 가까운 적부터 하나씩 나눠 노립니다(적이 모자라면 가까운 적에게 다시)
  const loadout = bladeLoadout();
  if (loadout) {
    const b = cfg.blade;
    const targets = nearest(player.position.x, player.position.z, b.range, null);
    if (targets.length > 0) {
      for (let i = 0; i < loadout.count; i++) {
        // 캐릭터의 뒤쪽 반원에 고르게: 가운데가 바로 뒤, 양옆으로 spread씩
        const angle = player.rotation.y + Math.PI + (i - (loadout.count - 1) / 2) * b.spread;
        const look = createBlade();
        blades.push({
          look: look, target: targets[i % targets.length], wait: b.hover + i * b.stagger,
          ox: Math.sin(angle) * b.orbit, oz: Math.cos(angle) * b.orbit,
          dirX: Math.sin(player.rotation.y), dirZ: Math.cos(player.rotation.y),
          flown: 0, percent: loadout.percent, pierce: loadout.pierce, hit: new Set(), launched: false,
        });
        magicLog.blades += 1;
      }
      playSound("magic_blade");
    }
  }

  if (info.hits.length === 0) return;
  const first = info.hits[0];   // 가장 가까이에서 맞은 적(번개와 균열의 출발점)

  // 연쇄 번개: 휘두르기 한 번에 한 번 굴립니다. 맞은 적 → 가까운 적 → 그다음 가까운 적.
  // 튈 적이 하나도 없으면 맞은 적에게 한 번 떨어집니다(디렉터, 2026-11-28: 용과 1 대 1일 때도 듣게. 그 적이 이번 휘두르기에 죽었으면 아무 일도 없습니다)
  const lightning = ownedEffect("lightning");
  if (lightning && Math.random() * 100 < lightning.perk.chance) {
    const points = [{ x: first.x, z: first.z }];
    const used = [first.enemy];
    let from = points[0];
    for (let n = 0; n < lightning.perk.targets; n++) {
      const next = nearest(from.x, from.z, cfg.lightning.jump, used)[0];
      if (!next) break;
      from = { x: next.group.position.x, z: next.group.position.z };
      points.push(from);
      used.push(next);
      strike(next, lightning.value);
      magicLog.boltHits += 1;
    }
    if (points.length === 1 && alive(first.enemy)) {
      strike(first.enemy, lightning.value);
      magicLog.boltHits += 1;
      // 줄은 화면의 위쪽(-z)에서 그 적에게 내려옵니다
      points.unshift({ x: first.x + (Math.random() - 0.5) * 1.2, z: first.z - cfg.lightning.fall });
    }
    if (points.length > 1) {
      boltFx(points);
      magicLog.bolts += 1;
      // (효과음 자리) 번개가 튈 때
    }
  }

  // 균열: 치명타가 난 휘두르기에 맞은 적의 자리에. 잠시 뒤 터집니다(updateMagic)
  const rift = ownedEffect("rift");
  if (rift && info.crit) {
    rifts.push({
      look: createRift(first.x, first.z, rift.perk.radius), x: first.x, z: first.z,
      left: rift.perk.delay, total: rift.perk.delay, radius: rift.perk.radius, percent: rift.value,
    });
    magicLog.rifts += 1;
    // (효과음 자리) 균열이 생길 때
  }
}
onSwing(onPlayerSwing);

// ── 매 프레임 ──

function updateBlades(dt) {
  const b = cfg.blade;
  for (let i = blades.length - 1; i >= 0; i--) {
    const blade = blades[i];
    const pos = blade.look.position;
    if (!blade.launched) {
      // 떠 있는 동안: 캐릭터를 따라다니며 노리는 적 쪽을 봅니다
      pos.set(player.position.x + blade.ox, b.height, player.position.z + blade.oz);
      aim(blade);
      blade.look.rotation.y = Math.atan2(blade.dirX, blade.dirZ);
      blade.wait -= dt;
      if (blade.wait > 0) continue;
      blade.launched = true;
      // 떠 있는 동안 노리던 적이 죽었으면 지금 가장 가까운 적으로 바꿉니다
      if (!alive(blade.target)) blade.target = nearest(pos.x, pos.z, b.range, null)[0] || null;
      aim(blade);
    }

    // 날아가는 동안: 노리는 적이 살아 있고 아직 아무도 맞히지 않았으면 그 적을 따라가고, 아니면 가던 방향으로 곧게 갑니다
    if (blade.hit.size === 0 && blade.target && alive(blade.target)) aim(blade);
    const step = b.speed * dt;
    pos.x += blade.dirX * step;
    pos.z += blade.dirZ * step;
    blade.flown += step;
    blade.look.rotation.y = Math.atan2(blade.dirX, blade.dirZ);
    setBladeTrail(blade.look, Math.min(1.4, blade.flown));

    // 맞았는지: 칼날이 닿은 적(이미 맞힌 적은 빼고)
    let gone = false;
    for (const e of enemies.slice()) {
      if (e.hp <= 0 || blade.hit.has(e)) continue;
      if (Math.hypot(e.group.position.x - pos.x, e.group.position.z - pos.z) > e.radius + b.hitRadius) continue;
      if (blade.hit.size > 0) magicLog.pierceHits += 1;
      blade.hit.add(e);
      strike(e, blade.percent);
      magicLog.bladeHits += 1;
      // (효과음 자리) 마법 칼날이 맞았을 때
      if (!blade.pierce) {
        gone = true;
        break;
      }
    }
    // 관통하지 않는 칼날은 맞으면 사라지고, 어느 칼날이든 정해진 거리를 날면 사라집니다(방의 벽은 따지지 않습니다: 그 전에 거리가 다합니다)
    if (gone || blade.flown >= b.travel) {
      removeBlade(blade.look, gone);
      blades.splice(i, 1);
    }
  }
}

// 칼날의 방향을 노리는 적 쪽으로(적이 없거나 겹쳐 있으면 그대로)
function aim(blade) {
  if (!blade.target) return;
  const pos = blade.look.position;
  const dx = blade.target.group.position.x - pos.x;
  const dz = blade.target.group.position.z - pos.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.001) return;
  blade.dirX = dx / d;
  blade.dirZ = dz / d;
}

function updateRifts(dt) {
  for (let i = rifts.length - 1; i >= 0; i--) {
    const rift = rifts[i];
    rift.left -= dt;
    if (rift.left > 0) {
      setRiftProgress(rift.look, 1 - rift.left / rift.total);
      continue;
    }
    for (const e of enemies.slice()) {
      if (e.hp <= 0) continue;
      if (Math.hypot(e.group.position.x - rift.x, e.group.position.z - rift.z) > rift.radius + e.radius) continue;
      strike(e, rift.percent);
      magicLog.riftHits += 1;
    }
    burstRift(rift.look);
    // (효과음 자리) 균열이 터질 때
    rifts.splice(i, 1);
  }
}

// 질주 베기: 구르기가 시작되면 궤적을 놓고, 구르는 동안 몸이 지나간 자리의 적을 한 번씩 벱니다
function updateDash() {
  const rolling = game.roll > 0;
  if (rolling && !dash.active) {
    if (!ownedEffect("dash")) return;
    dash.active = true;
    dash.hit.clear();
    dash.trail = createTrail(player.position.x, player.position.z);
  }
  if (!dash.active) return;
  if (!rolling) {
    releaseTrail(dash.trail);
    dash.trail = null;
    dash.active = false;
    return;
  }
  moveTrail(dash.trail, player.position.x, player.position.z);
  const owned = ownedEffect("dash");
  if (!owned) return;
  for (const e of enemies.slice()) {
    if (e.hp <= 0 || dash.hit.has(e)) continue;
    if (Math.hypot(e.group.position.x - player.position.x, e.group.position.z - player.position.z) > e.radius + cfg.dash.width / 2) continue;
    dash.hit.add(e);
    strike(e, owned.value);
    magicLog.dashHits += 1;
    // (효과음 자리) 질주 베기가 맞았을 때
  }
}

// 남아 있는 마법을 전부 치웁니다(방이 바뀔 때. 앞 방의 균열이 새 방에서 터지지 않게)
export function clearMagic() {
  while (blades.length > 0) removeBlade(blades.pop().look, false);
  while (rifts.length > 0) removeRift(rifts.pop().look);
  if (dash.trail) releaseTrail(dash.trail);
  dash.trail = null;
  dash.active = false;
  clearAllyFx();
}

// 매 프레임 호출(main.js. 싸우는 동안과 로비 맵에서): 칼날을 날리고, 균열을 터뜨리고, 구르기 경로의 적을 벱니다
export function updateMagic(dt) {
  // 방이 바뀌었으면(다음 층, 정비소, 보스 방, 새 판) 앞 방의 것을 치웁니다. 이 파일만 알면 되게 여기서 알아챕니다
  const key = game.phase + ":" + game.lobbyStage + ":" + game.floor + ":" + room.seed;
  if (key !== roomKey || room.pillars !== roomPillars) {
    roomKey = key;
    roomPillars = room.pillars;
    clearMagic();
  }
  updateBlades(dt);
  updateRifts(dt);
  updateDash();
}

// 도구용: 지금 떠 있거나 날아가는 칼날과 기다리는 균열의 수
export function magicCounts() {
  return { blades: blades.length, rifts: rifts.length, dashing: dash.active };
}
