import * as THREE from "three";

// ─────────────────────────────────────────────
// 설정값: 밸런스는 여기 숫자만 바꾸면 됩니다
// ─────────────────────────────────────────────
const CONFIG = {
  player: {
    maxHp: 100,
    speed: 7,
    radius: 0.5,
    damage: 12,
    attackRange: 2.6,          // 공격이 닿는 거리
    attackArc: Math.PI * 0.6,  // 부채꼴 각도 (108도)
    attackCooldown: 0.38,
    invulnTime: 0.5,           // 맞은 뒤 무적 시간
    knockback: 6,             // 때렸을 때 적을 밀어내는 세기
    // 구르기 (임시값: 직접 플레이해 보고 조정)
    rollSpeed: 14,             // 구르는 동안의 이동 속도 (걷기의 2배)
    rollTime: 0.3,             // 구르기 지속 시간. 거리 = 속도 × 시간 = 약 4.2칸
    rollInvuln: 0.25,          // 구르기 시작부터 무적인 시간 (끝나기 직전 0.05초는 맞을 수 있음)
    rollCooldown: 0.8,         // 구르기를 시작한 순간부터 다음 구르기까지 걸리는 시간
  },
  enemy: {
    baseHp: 30,
    baseDamage: 8,
    growth: 1.1,               // 층마다 체력·공격력이 곱해지는 비율
    speed: 3.2,
    radius: 0.55,
    attackRange: 1.7,
    windup: 0.45,              // 공격 예고 시간 (이 동안 피할 수 있음)
    recover: 0.7,              // 공격 후 빈틈
    hitStun: 0.25,             // 맞았을 때 멈칫하는 시간
    windupKnockback: 0.15,     // 공격 예고 중에 맞으면 넉백을 이 비율만큼만 받음 (슈퍼아머)
    minCount: 8,               // 방마다 나오는 적 수 (최소~최대 사이에서 무작위)
    maxCount: 10,
    aggroRange: 10,            // 플레이어가 이 거리 안에 들어오면 쫓아오기 시작 (임시값)
    spawnSafeDist: 8,          // 플레이어 시작 지점에서 이 거리 안에는 적을 놓지 않음
    spawnCandidates: 12,       // 적 하나를 놓을 때 뽑아 보는 후보 위치 수 (많을수록 고르게 퍼짐)
  },
  // 방 크기(가로 W, 세로 H)와 기둥 개수. 방이 화면보다 커서 카메라가 플레이어를 따라갑니다
  room: { minW: 32, maxW: 48, minH: 24, maxH: 32, minPillars: 3, maxPillars: 10 },
};

// ─────────────────────────────────────────────
// 기본 장면
// ─────────────────────────────────────────────
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x12151b);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 200);
const CAMERA_BASE = new THREE.Vector3(0, 25, 15);
camera.position.copy(CAMERA_BASE);
camera.lookAt(0, 0, 1.5);

scene.add(new THREE.HemisphereLight(0xcfd8ff, 0x20242c, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
// 그림자는 조명 주변 일정 범위(아래 ±18)에만 그려집니다.
// 방이 그보다 크므로 조명도 플레이어를 따라다니게 합니다(메인 루프에서 위치 갱신)
const SUN_OFFSET = new THREE.Vector3(8, 18, 6);
sun.position.copy(SUN_OFFSET);
scene.add(sun.target);   // 조명이 비추는 지점. 장면에 넣어야 위치 변경이 반영됩니다
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -18;
sun.shadow.camera.right = 18;
sun.shadow.camera.top = 18;
sun.shadow.camera.bottom = -18;
scene.add(sun);

window.addEventListener("resize", function () {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ─────────────────────────────────────────────
// 게임 상태
// ─────────────────────────────────────────────
const game = {
  floor: 1,
  hp: CONFIG.player.maxHp,
  dead: false,
  cleared: false,   // 현재 방의 적을 다 잡았는지
  attackCd: 0,
  invuln: 0,
  hitStop: 0,       // 타격 순간 잠깐 멈추는 시간
  shake: 0,         // 화면 흔들림 세기
  swing: 0,         // 공격 궤적 표시 시간
  roll: 0,          // 구르기 남은 시간 (0보다 크면 구르는 중)
  rollInvuln: 0,    // 구르기 무적 남은 시간
  rollCd: 0,        // 다음 구르기까지 남은 시간
  rollDirX: 0,      // 구르는 방향 (구르기 시작할 때 정해지고 도중에 바뀌지 않음)
  rollDirZ: 0,
};

const room = { halfW: 10, halfH: 7, pillars: [], doors: [] };
const enemies = [];

// ─────────────────────────────────────────────
// 유틸
// ─────────────────────────────────────────────
function rand(min, max) { return min + Math.random() * (max - min); }
function randInt(min, max) { return Math.floor(rand(min, max + 1)); }

function disposeObject(obj) {
  obj.traverse(function (child) {
    if (child.geometry) child.geometry.dispose();
    if (child.material) child.material.dispose();
  });
}

// 방 벽과 기둥 밖으로 밀어내는 충돌 처리 (원 기준)
function collide(pos, radius) {
  pos.x = Math.max(-room.halfW + radius, Math.min(room.halfW - radius, pos.x));
  pos.z = Math.max(-room.halfH + radius, Math.min(room.halfH - radius, pos.z));
  for (const p of room.pillars) {
    const dx = pos.x - p.x;
    const dz = pos.z - p.z;
    const dist = Math.hypot(dx, dz);
    const min = radius + p.r;
    if (dist < min && dist > 0.0001) {
      pos.x = p.x + (dx / dist) * min;
      pos.z = p.z + (dz / dist) * min;
    }
  }
}

// ─────────────────────────────────────────────
// 플레이어
// ─────────────────────────────────────────────
const player = new THREE.Group();
scene.add(player);

const playerMat = new THREE.MeshStandardMaterial({ color: 0x4fb3ff, roughness: 0.5 });
const playerBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.5, 0.9, 6, 14), playerMat);
playerBody.position.y = 0.95;
playerBody.castShadow = true;
player.add(playerBody);

// 바라보는 방향 표시
const nose = new THREE.Mesh(
  new THREE.BoxGeometry(0.28, 0.28, 0.55),
  new THREE.MeshStandardMaterial({ color: 0xe9edf2 })
);
nose.position.set(0, 1.15, 0.55);
player.add(nose);

// 공격 궤적 (부채꼴)
const swingMat = new THREE.MeshBasicMaterial({
  color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false,
});
const swingMesh = new THREE.Mesh(
  new THREE.RingGeometry(
    0.7, CONFIG.player.attackRange, 28, 1,
    -Math.PI / 2 - CONFIG.player.attackArc / 2, CONFIG.player.attackArc
  ),
  swingMat
);
swingMesh.rotation.x = -Math.PI / 2;
swingMesh.position.y = 0.15;
player.add(swingMesh);

// ─────────────────────────────────────────────
// 방 생성: 크기와 기둥 배치가 매번 달라집니다
// ─────────────────────────────────────────────
const roomGroup = new THREE.Group();
scene.add(roomGroup);

function buildRoom() {
  disposeObject(roomGroup);
  roomGroup.clear();
  room.pillars = [];
  room.doors = [];

  const w = Math.round(rand(CONFIG.room.minW, CONFIG.room.maxW));
  const h = Math.round(rand(CONFIG.room.minH, CONFIG.room.maxH));
  room.halfW = w / 2;
  room.halfH = h / 2;

  const floorMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({ color: 0x2a303b, roughness: 0.95 })
  );
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.receiveShadow = true;
  roomGroup.add(floorMesh);

  const wallMat = new THREE.MeshStandardMaterial({ color: 0x4a5261, roughness: 0.9 });
  const wallDefs = [
    [w + 1, 0.5, 0, -room.halfH - 0.25],
    [w + 1, 0.5, 0, room.halfH + 0.25],
    [0.5, h, -room.halfW - 0.25, 0],
    [0.5, h, room.halfW + 0.25, 0],
  ];
  for (const d of wallDefs) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(d[0], 2, d[1]), wallMat.clone());
    wall.position.set(d[2], 1, d[3]);
    wall.castShadow = true;
    wall.receiveShadow = true;
    roomGroup.add(wall);
  }

  // 기둥 (문 앞과 시작 지점은 비워 둠)
  const pillarCount = randInt(CONFIG.room.minPillars, CONFIG.room.maxPillars);
  for (let i = 0; i < pillarCount; i++) {
    const r = rand(0.7, 1.1);
    const x = rand(-room.halfW + 3, room.halfW - 3);
    const z = rand(-room.halfH + 3.5, room.halfH - 4.5);
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(r, r, 2.4, 20),
      new THREE.MeshStandardMaterial({ color: 0x596273, roughness: 0.85 })
    );
    pillar.position.set(x, 1.2, z);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    roomGroup.add(pillar);
    room.pillars.push({ x: x, z: z, r: r });
  }

  // 문 2개 (위쪽 벽). type은 나중에 일반/엘리트/특별 방으로 확장할 자리입니다
  const doorXs = [-w / 4, w / 4];
  for (const x of doorXs) {
    const mat = new THREE.MeshStandardMaterial({
      color: 0x3a3f4a, emissive: 0x000000, roughness: 0.6,
    });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.8, 0.5), mat);
    mesh.position.set(x, 1.4, -room.halfH - 0.1);
    roomGroup.add(mesh);
    room.doors.push({ x: x, z: -room.halfH + 0.6, mesh: mesh, mat: mat, type: "normal" });
  }
}

function openDoors() {
  for (const door of room.doors) {
    door.mat.color.set(0x2f7f6c);
    door.mat.emissive.set(0x5fd3b3);
    door.mat.emissiveIntensity = 0.9;
  }
}

// ─────────────────────────────────────────────
// 적
// ─────────────────────────────────────────────
function spawnEnemies() {
  const cfg = CONFIG.enemy;
  const scale = Math.pow(cfg.growth, game.floor - 1);
  const count = randInt(cfg.minCount, cfg.maxCount);

  for (let i = 0; i < count; i++) {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0xc8524a, roughness: 0.6 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1, 1.3, 1), mat);
    body.position.y = 0.65;
    body.castShadow = true;
    group.add(body);

    const barMat = new THREE.SpriteMaterial({ color: 0xe5484d, depthTest: false });
    const bar = new THREE.Sprite(barMat);
    bar.position.y = 2.0;
    bar.scale.set(1.2, 0.13, 1);
    bar.visible = false;
    group.add(bar);

    // 고르게 퍼뜨리기: 후보 위치를 여러 개 뽑아서, 이미 놓인 적들과 가장 멀리 떨어진 후보를 고릅니다.
    // 완전 무작위로 놓으면 한쪽에 뭉치는 일이 잦은데, 이렇게 하면 빈 곳부터 채워집니다.
    let bestGap = -1;
    for (let c = 0; c < cfg.spawnCandidates; c++) {
      tmp.set(
        rand(-room.halfW + 1.5, room.halfW - 1.5), 0,
        rand(-room.halfH + 1.5, room.halfH - 1.5)
      );
      collide(tmp, cfg.radius);
      // 플레이어 시작 지점 근처는 제외
      if (tmp.distanceTo(player.position) < cfg.spawnSafeDist) continue;

      // 이 후보에서 가장 가까운 적까지의 거리 (클수록 빈 곳)
      let gap = Infinity;
      for (const other of enemies) {
        gap = Math.min(gap, tmp.distanceTo(other.group.position));
      }
      if (gap > bestGap) {
        bestGap = gap;
        group.position.copy(tmp);
      }
    }

    scene.add(group);
    const hp = Math.round(cfg.baseHp * scale);
    enemies.push({
      group: group, body: body, mat: mat, bar: bar,
      hp: hp, maxHp: hp,
      damage: Math.round(cfg.baseDamage * scale),
      state: "idle", timer: 0,   // 처음엔 제자리 대기. 플레이어가 가까이 오면 추적 시작
      knock: new THREE.Vector3(),
      flash: 0,
    });
  }
}

function removeEnemy(enemy) {
  scene.remove(enemy.group);
  disposeObject(enemy.group);
  enemies.splice(enemies.indexOf(enemy), 1);
}

function clearEnemies() {
  while (enemies.length > 0) removeEnemy(enemies[0]);
}

const tmp = new THREE.Vector3();

function updateEnemies(dt) {
  const cfg = CONFIG.enemy;

  for (const e of enemies) {
    const pos = e.group.position;

    // 넉백
    pos.addScaledVector(e.knock, dt);
    e.knock.multiplyScalar(Math.max(0, 1 - 10 * dt));

    tmp.subVectors(player.position, pos);
    tmp.y = 0;
    const dist = tmp.length();
    if (dist > 0.0001) tmp.divideScalar(dist);

    if (e.state === "idle") {
      // 대기: 플레이어가 인식 범위에 들어오면 추적 시작. 한번 쫓기 시작하면 다시 대기로 돌아가지 않습니다
      if (dist <= cfg.aggroRange) e.state = "chase";
    } else if (e.state === "chase") {
      e.group.rotation.y = Math.atan2(tmp.x, tmp.z);
      if (dist > cfg.attackRange * 0.85) {
        pos.addScaledVector(tmp, cfg.speed * dt);
      } else {
        e.state = "windup";
        e.timer = cfg.windup;
      }
    } else if (e.state === "windup") {
      e.timer -= dt;
      if (e.timer <= 0) {
        if (dist < cfg.attackRange + 0.2) damagePlayer(e.damage);
        e.state = "recover";
        e.timer = cfg.recover;
      }
    } else if (e.state === "recover") {
      e.timer -= dt;
      if (e.timer <= 0) e.state = "chase";
    }

    // 적끼리 겹치지 않게
    for (const other of enemies) {
      if (other === e) continue;
      const dx = pos.x - other.group.position.x;
      const dz = pos.z - other.group.position.z;
      const d = Math.hypot(dx, dz);
      const min = cfg.radius * 2;
      if (d < min && d > 0.0001) {
        pos.x += (dx / d) * (min - d) * 0.5;
        pos.z += (dz / d) * (min - d) * 0.5;
      }
    }
    collide(pos, cfg.radius);

    // 겉모습: 피격 시 흰색, 공격 예고 시 주황색으로 부풀어 오름
    e.flash = Math.max(0, e.flash - dt);
    if (e.flash > 0) {
      e.mat.emissive.set(0xffffff);
      e.mat.emissiveIntensity = 1;
    } else if (e.state === "windup") {
      e.mat.emissive.set(0xff8a1f);
      e.mat.emissiveIntensity = 0.9;
    } else {
      e.mat.emissiveIntensity = 0;
    }
    const swell = e.state === "windup" ? 1 + 0.3 * (1 - e.timer / cfg.windup) : 1;
    e.body.scale.set(swell, swell, swell);
  }
}

// ─────────────────────────────────────────────
// 전투
// ─────────────────────────────────────────────
function attack() {
  const cfg = CONFIG.player;
  game.attackCd = cfg.attackCooldown;
  game.swing = 0.14;

  const facing = player.rotation.y;
  const fx = Math.sin(facing);
  const fz = Math.cos(facing);
  let hitAny = false;

  for (const e of enemies.slice()) {
    const dx = e.group.position.x - player.position.x;
    const dz = e.group.position.z - player.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > cfg.attackRange + CONFIG.enemy.radius) continue;

    // 바라보는 방향과의 각도 차이 (아주 가까우면 각도 무시)
    const dot = dist > 0.0001 ? (dx * fx + dz * fz) / dist : 1;
    const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
    if (dist > 1.0 && angle > cfg.attackArc / 2) continue;

    hitAny = true;
    e.hp -= cfg.damage;
    e.flash = 0.12;
    e.bar.visible = true;
    e.bar.scale.x = 1.2 * Math.max(0, e.hp / e.maxHp);
    // 슈퍼아머: 공격을 예고 중인 적은 맞아도 공격을 멈추지 않고 거의 밀려나지 않습니다.
    // 이게 없으면 공격 버튼만 누르고 있어도 적이 영원히 공격을 못 합니다.
    // (플레이어 공격 간격이 적의 예고 시간보다 짧아서 매번 끊기기 때문)
    const armored = e.state === "windup";
    const knock = cfg.knockback * (armored ? CONFIG.enemy.windupKnockback : 1);
    if (dist > 0.0001) e.knock.set((dx / dist) * knock, 0, (dz / dist) * knock);

    // 예고 중이 아닐 때만 잠깐 경직
    if (!armored) {
      e.state = "recover";
      e.timer = CONFIG.enemy.hitStun;
    }

    if (e.hp <= 0) removeEnemy(e);
  }

  if (hitAny) {
    game.hitStop = 0.05;
    game.shake = Math.max(game.shake, 0.25);
    updateHud();
  }
}

function damagePlayer(amount) {
  // 피격 직후 무적과 구르기 무적 중에는 피해를 받지 않습니다
  if (game.invuln > 0 || game.rollInvuln > 0 || game.dead) return;
  game.hp = Math.max(0, game.hp - amount);
  game.invuln = CONFIG.player.invulnTime;
  game.shake = Math.max(game.shake, 0.45);
  updateHud();
  if (game.hp <= 0) die();
}

function die() {
  game.dead = true;
  deadFloorEl.textContent = String(game.floor);
  deadEl.classList.add("show");
  messageEl.classList.remove("show");
}

// ─────────────────────────────────────────────
// 층 진행
// ─────────────────────────────────────────────
function startFloor() {
  clearEnemies();
  buildRoom();
  player.position.set(0, 0, room.halfH - 2);
  game.cleared = false;
  messageEl.classList.remove("show");
  spawnEnemies();
  updateHud();
}

function restart() {
  game.floor = 1;
  game.hp = CONFIG.player.maxHp;
  game.dead = false;
  game.invuln = 0;
  game.attackCd = 0;
  // 죽는 순간에 남아 있던 연출·구르기 값이 다음 판으로 넘어가지 않게 초기화
  game.hitStop = 0;
  game.shake = 0;
  game.swing = 0;
  game.roll = 0;
  game.rollInvuln = 0;
  game.rollCd = 0;
  deadEl.classList.remove("show");
  startFloor();
}

function checkDoors() {
  if (!game.cleared) return;
  for (const door of room.doors) {
    const d = Math.hypot(player.position.x - door.x, player.position.z - door.z);
    if (d < 1.4) {
      game.floor += 1;
      startFloor();
      return;
    }
  }
}

// ─────────────────────────────────────────────
// 입력
// ─────────────────────────────────────────────
const keys = {};
let mouseDown = false;
const mouseNdc = new THREE.Vector2(0, -0.5);
const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const aimPoint = new THREE.Vector3();

// e.code를 쓰면 한글 입력 상태에서도 WASD가 동작합니다
window.addEventListener("keydown", function (e) {
  keys[e.code] = true;
  if (e.code === "KeyR" && game.dead) restart();
  if (e.code === "Space") {
    e.preventDefault();          // 스페이스로 페이지가 스크롤되는 것을 막음
    if (!e.repeat) tryRoll();    // 누르고 있어도 한 번만 구르도록, 자동 반복 입력은 무시
  }
});
window.addEventListener("keyup", function (e) { keys[e.code] = false; });
window.addEventListener("blur", function () {
  for (const k in keys) keys[k] = false;
  mouseDown = false;
});
window.addEventListener("mousemove", function (e) {
  mouseNdc.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouseNdc.y = -(e.clientY / window.innerHeight) * 2 + 1;
});
window.addEventListener("mousedown", function (e) { if (e.button === 0) mouseDown = true; });
window.addEventListener("mouseup", function (e) { if (e.button === 0) mouseDown = false; });
window.addEventListener("contextmenu", function (e) { e.preventDefault(); });

// 이동 키 입력을 길이 1짜리 방향으로 돌려줍니다 (입력이 없으면 x, z 모두 0)
function readMoveInput() {
  const mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  const mz = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
  const len = Math.hypot(mx, mz);
  if (len === 0) return { x: 0, z: 0 };
  return { x: mx / len, z: mz / len };
}

// 구르기 시작. 이동 키를 누르고 있으면 그 방향으로, 아니면 바라보는 방향으로 구릅니다
function tryRoll() {
  const cfg = CONFIG.player;
  if (game.dead || game.rollCd > 0) return;

  const move = readMoveInput();
  if (move.x !== 0 || move.z !== 0) {
    game.rollDirX = move.x;
    game.rollDirZ = move.z;
  } else {
    game.rollDirX = Math.sin(player.rotation.y);
    game.rollDirZ = Math.cos(player.rotation.y);
  }
  game.roll = cfg.rollTime;
  game.rollInvuln = cfg.rollInvuln;
  game.rollCd = cfg.rollCooldown;
}

function updatePlayer(dt) {
  const cfg = CONFIG.player;
  const rolling = game.roll > 0;

  if (rolling) {
    // 구르는 동안에는 이동 키를 무시하고 처음 정한 방향으로만 움직입니다
    player.position.x += game.rollDirX * cfg.rollSpeed * dt;
    player.position.z += game.rollDirZ * cfg.rollSpeed * dt;
  } else {
    const move = readMoveInput();
    player.position.x += move.x * cfg.speed * dt;
    player.position.z += move.z * cfg.speed * dt;
  }
  collide(player.position, cfg.radius);

  // 마우스가 가리키는 바닥 지점을 바라봄
  raycaster.setFromCamera(mouseNdc, camera);
  if (raycaster.ray.intersectPlane(groundPlane, aimPoint)) {
    const dx = aimPoint.x - player.position.x;
    const dz = aimPoint.z - player.position.z;
    if (Math.hypot(dx, dz) > 0.2) player.rotation.y = Math.atan2(dx, dz);
  }

  game.attackCd = Math.max(0, game.attackCd - dt);
  game.invuln = Math.max(0, game.invuln - dt);
  game.roll = Math.max(0, game.roll - dt);
  game.rollInvuln = Math.max(0, game.rollInvuln - dt);
  game.rollCd = Math.max(0, game.rollCd - dt);
  // 구르는 중에는 공격할 수 없습니다 (회피와 공격 중 하나를 고르게 하기 위해)
  if (mouseDown && game.attackCd <= 0 && !rolling) attack();

  // 무적 시간 동안 깜빡임
  playerBody.visible = game.invuln <= 0 || Math.floor(game.invuln * 20) % 2 === 0;

  // 구르는 동안 몸을 낮게 눌러서 표시 (임시 도형용 연출, 나중에 애니메이션으로 교체)
  playerBody.scale.y = rolling ? 0.6 : 1;
  playerBody.position.y = rolling ? 0.57 : 0.95;
}

// ─────────────────────────────────────────────
// 화면 정보 (HTML)
// ─────────────────────────────────────────────
const floorNumEl = document.getElementById("floorNum");
const enemyLineEl = document.getElementById("enemyLine");
const hpFillEl = document.getElementById("hpFill");
const hpTextEl = document.getElementById("hpText");
const messageEl = document.getElementById("message");
const deadEl = document.getElementById("dead");
const deadFloorEl = document.getElementById("deadFloor");

function updateHud() {
  floorNumEl.textContent = String(game.floor);
  enemyLineEl.textContent = "남은 적 " + enemies.length;
  hpFillEl.style.width = (game.hp / CONFIG.player.maxHp) * 100 + "%";
  hpTextEl.textContent = "체력 " + game.hp + " / " + CONFIG.player.maxHp;
}

// ─────────────────────────────────────────────
// 메인 루프
// ─────────────────────────────────────────────
const clock = new THREE.Clock();

function frame() {
  requestAnimationFrame(frame);
  const rawDt = Math.min(clock.getDelta(), 0.05);

  // 히트 스톱: 타격 순간 게임 시간만 잠깐 멈춤
  let dt = rawDt;
  if (game.hitStop > 0) {
    game.hitStop -= rawDt;
    dt = 0;
  }

  if (!game.dead && dt > 0) {
    updatePlayer(dt);
    updateEnemies(dt);

    if (!game.cleared && enemies.length === 0) {
      game.cleared = true;
      openDoors();
      messageEl.classList.add("show");
      updateHud();
    }
    checkDoors();
  }

  // 공격 궤적 서서히 사라짐
  game.swing = Math.max(0, game.swing - rawDt);
  swingMat.opacity = (game.swing / 0.14) * 0.55;

  // 카메라는 플레이어를 따라갑니다. 각도는 그대로 두고 위치만 같이 옮기므로
  // 플레이어가 항상 화면의 같은 자리에 보입니다. 여기에 화면 흔들림을 더합니다
  game.shake = Math.max(0, game.shake - rawDt * 2.5);
  camera.position.set(
    player.position.x + CAMERA_BASE.x + (Math.random() - 0.5) * game.shake,
    CAMERA_BASE.y,
    player.position.z + CAMERA_BASE.z + (Math.random() - 0.5) * game.shake
  );

  // 그림자용 조명도 플레이어를 따라감
  sun.position.copy(player.position).add(SUN_OFFSET);
  sun.target.position.copy(player.position);

  renderer.render(scene, camera);
}

startFloor();
frame();
