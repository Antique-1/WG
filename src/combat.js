import { CONFIG } from "./config.js";
import { randInt } from "./utils.js";
import { game, enemies } from "./state.js";
import { getDamage, gainXp } from "./progress.js";
import { player, SWING_TIME } from "./player.js";
import { removeEnemy } from "./enemy.js";
import { spawnDrops } from "./drop.js";

// ─────────────────────────────────────────────
// 전투: 플레이어의 공격이 어떤 적에게 맞는지 판정하고 결과를 적용합니다
// (플레이어와 적 양쪽을 다 알아야 하는 규칙이라 따로 둡니다)
// ─────────────────────────────────────────────
export function attack() {
  const cfg = CONFIG.player;
  game.attackCd = cfg.attackCooldown;
  game.swing = SWING_TIME;

  const damage = getDamage();   // 무기·레벨·쇼핑 효과가 반영된 지금의 공격력
  const facing = player.rotation.y;
  const fx = Math.sin(facing);
  const fz = Math.cos(facing);
  let hitAny = false;

  // 도중에 죽은 적이 목록에서 빠져도 순회가 꼬이지 않도록 복사본(slice)을 돕니다
  for (const e of enemies.slice()) {
    const dx = e.group.position.x - player.position.x;
    const dz = e.group.position.z - player.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > cfg.attackRange + e.radius) continue;

    // 바라보는 방향과의 각도 차이 (아주 가까우면 각도 무시)
    const dot = dist > 0.0001 ? (dx * fx + dz * fz) / dist : 1;
    const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
    if (dist > 1.0 && angle > cfg.attackArc / 2) continue;

    hitAny = true;
    e.hp -= damage;
    e.flash = 0.12;
    e.bar.visible = true;
    e.bar.scale.x = e.barWidth * Math.max(0, e.hp / e.maxHp);

    // 슈퍼아머: 예고·돌진 중인 적은 맞아도 공격을 멈추지 않고 거의 밀려나지 않습니다.
    // 이게 없으면 공격 버튼만 누르고 있어도 적이 영원히 공격을 못 합니다.
    // (플레이어 공격 간격이 적의 예고 시간보다 짧아서 매번 끊기기 때문)
    const armored = e.state === "windup" || e.state === "lunge";
    // 큰 적(엘리트·보스)은 종류 설정의 knockbackMult만큼만 밀립니다
    const typeMult = e.type.knockbackMult === undefined ? 1 : e.type.knockbackMult;
    const knock = cfg.knockback * typeMult * (armored ? CONFIG.enemy.armorKnockback : 1);
    if (dist > 0.0001) e.knock.set((dx / dist) * knock, 0, (dz / dist) * knock);

    // 슈퍼아머가 아닐 때만 잠깐 경직.
    // 이미 빈틈(recover) 상태였다면 남은 시간과 비교해 긴 쪽을 유지합니다.
    // 그러지 않으면 공격 후의 긴 빈틈이 한 대 맞는 순간 짧은 경직으로 줄어들어 버립니다
    if (!armored) {
      const stun = CONFIG.enemy.hitStun;
      e.timer = e.state === "recover" ? Math.max(e.timer, stun) : stun;
      e.state = "recover";
    }

    if (e.hp <= 0) {
      gainXp(e.type.xp);
      // 죽은 자리에 환금 조각을 떨어뜨립니다. 몇 개인지는 종류 설정의 drops [최소, 최대]에서 뽑습니다
      // (보스처럼 drops가 없는 종류는 떨어뜨리지 않습니다)
      const drops = e.type.drops;
      if (drops) spawnDrops(e.group.position, randInt(drops[0], drops[1]));
      // (효과음 자리) 적이 죽었을 때
      removeEnemy(e);
    }
  }

  if (hitAny) {
    game.hitStop = 0.05;
    game.shake = Math.max(game.shake, 0.25);
  }
}
