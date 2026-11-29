import * as THREE from "three";
import { CONFIG } from "./config.js";
import { getModel, modelClips, modelInfo, releaseModel } from "./models.js";
import { addModelOutline, ensureOutlineNormals } from "./outline.js";
import { applyRim, updateRim } from "./rim.js";

// ─────────────────────────────────────────────
// 액터: 뼈대 있는 모델 하나와 그 동작(애니메이션)을 게임 상태에 잇는 틀(2026-11-29. G-1단계)
//
// 쓰는 쪽(지금은 player.js)은 createActor("모델 이름")으로 하나를 받아 제 그룹에 actor.root를 넣고,
// 매 프레임 "지금 어떤 상태인지"만 알립니다: actor.play("run"), 한 번만 트는 동작은 actor.playOnce("attack").
// 이 파일이 하는 일
//   - 동작 이름 규칙 확인: 모델에 있어야 하는 동작(CONFIG.models의 clips, 없으면 역할의 anim.clips)이 하나라도 없으면
//     모델을 쓰지 않고 null을 돌려줍니다(쓰는 쪽은 도형으로 돌아갑니다). 무엇이 없는지는 콘솔에 적습니다
//   - 이어지는 동작 사이를 짧게 섞습니다(anim.blend초). 섞는 무게는 이 파일이 직접 셉니다(아래 mix): 섞는 도중에 다른 동작이 끼어들어도 그 순간의 무게에서 이어 갑니다
//   - 외곽선(outline.js의 addModelOutline)과 림 라이트(rim.js)를 모델의 메시에 붙입니다
// 하지 않는 일: 동작의 길이를 게임의 시간에 맞추려고 재생 속도를 바꾸지 않습니다(달리기의 runRate만 예외. 발 미끄러짐 맞춤용).
//   길이가 맞는지는 쓰는 쪽이 actor.duration("attack")으로 견줘 알리기만 합니다. 판정과 타이밍은 게임의 값이 기준입니다(docs/COMBAT_SPEC.md)
// ─────────────────────────────────────────────

// ── 회전을 섞을 때 튀지 않게(2026-11-29. G-2b단계) ──
// three.js는 두 자세의 회전을 섞을 때 "가까운 쪽 길"로 돕니다. 두 동작에서 한 뼈의 방향이 반 바퀴(180도) 가까이 다르면 어느 쪽이 가까운지가
// 프레임마다 뒤바뀔 수 있고, 그 순간 섞인 자세가 한 프레임에 반대쪽으로 튑니다(검사 모델: 서기와 달리기에서 검을 든 손목이 172 ~ 180도 다릅니다.
// 서기 ↔ 달리기를 섞는 도중에 검 끝이 한 프레임에 2.4칸 튀었습니다). 두 가지로 막습니다:
//   1) alignClips: 동작마다 뼈의 회전 값(사원수)의 부호를 맞춥니다. 같은 회전을 +와 - 두 값으로 적을 수 있는데, 한 동작 안에서는 이웃한 키끼리,
//      동작끼리는 기준(서기의 첫 자세) 쪽으로 맞춰 둡니다. 회전 자체는 달라지지 않습니다(동작은 그대로 재생됩니다)
//   2) steadyMix: 섞을 때 어느 쪽 길로 돌지를 프레임마다 새로 정하지 않습니다. 두 회전이 반 바퀴에 가까워 어느 쪽이 가까운지 애매한 동안(MIX_BAND)에는
//      바로 앞에서 고른 쪽을 그대로 씁니다(처음에는 1)에서 맞춰 둔 값 그대로). 분명히 한쪽이 가까울 때만 그쪽으로 바꿉니다.
//      (가까운 쪽 뒤집기를 아예 없애 보기도 했는데, 그러면 분명히 먼 길인 경우에 몸이 한 프레임에 크게 돌았습니다: 공격 → 구르기 → 공격에서 검 끝 4.1칸)
// 2)는 three.js의 안쪽 부품(동작마다의 _propertyBindings와 그 _mixBufferRegion)을 바꿔 끼우는 것이라, 그 부품이 없으면(판이 바뀌면) 아무것도 하지 않고 그전처럼 섞습니다
const aligned = new WeakSet();

function alignClips(clipList) {
  if (clipList.length === 0 || aligned.has(clipList)) return;
  aligned.add(clipList);
  const reference = {};   // 뼈의 트랙 이름 → 기준 사원수(서기의 첫 키. 서기에 없는 뼈는 처음 나온 동작의 첫 키)
  const ordered = clipList.slice().sort(function (a, b) { return (a.name === "idle" ? 0 : 1) - (b.name === "idle" ? 0 : 1); });
  for (const clip of ordered) {
    for (const track of clip.tracks) {
      if (track.ValueTypeName !== "quaternion") continue;
      const v = track.values;
      // 한 동작 안: 이웃한 키끼리 같은 쪽으로
      for (let i = 4; i < v.length; i += 4) {
        if (v[i] * v[i - 4] + v[i + 1] * v[i - 3] + v[i + 2] * v[i - 2] + v[i + 3] * v[i - 1] < 0) {
          v[i] = -v[i]; v[i + 1] = -v[i + 1]; v[i + 2] = -v[i + 2]; v[i + 3] = -v[i + 3];
        }
      }
      // 동작끼리: 기준 쪽으로(키 전체의 부호를 한꺼번에)
      const ref = reference[track.name];
      if (!ref) {
        reference[track.name] = [v[0], v[1], v[2], v[3]];
        continue;
      }
      let sum = 0;
      for (let i = 0; i < v.length; i += 4) sum += v[i] * ref[0] + v[i + 1] * ref[1] + v[i + 2] * ref[2] + v[i + 3] * ref[3];
      if (sum < 0) for (let i = 0; i < v.length; i++) v[i] = -v[i];
    }
  }
}

// 두 회전의 내적이 이 값보다 0에 가까우면(약 145 ~ 215도 차이) "어느 쪽이 가까운지 애매하다"고 보고 바로 앞에서 고른 쪽을 유지합니다
const MIX_BAND = 0.3;

// 사원수 둘을 섞는 함수를 만듭니다(뼈 하나의 부품마다 하나: 바로 앞에서 고른 쪽을 기억합니다).
// buffer의 dst 자리에 src 자리의 값을 t만큼 섞습니다(three.js의 PropertyMixer가 부르는 꼴 그대로)
function makeSteadyMix() {
  let side = 1;   // 지금 고른 쪽(1 = 값 그대로, -1 = 들어오는 값을 뒤집어서)
  return function (buffer, dst, src, t) {
    const dot = buffer[dst] * buffer[src] + buffer[dst + 1] * buffer[src + 1] + buffer[dst + 2] * buffer[src + 2] + buffer[dst + 3] * buffer[src + 3];
    if (dot < -MIX_BAND) side = -1;
    else if (dot > MIX_BAND) side = 1;
    const s = 1 - t, k = t * side;
    const x = buffer[dst] * s + buffer[src] * k;
    const y = buffer[dst + 1] * s + buffer[src + 1] * k;
    const z = buffer[dst + 2] * s + buffer[src + 2] * k;
    const w = buffer[dst + 3] * s + buffer[src + 3] * k;
    const length = Math.hypot(x, y, z, w) || 1;
    buffer[dst] = x / length; buffer[dst + 1] = y / length; buffer[dst + 2] = z / length; buffer[dst + 3] = w / length;
  };
}

// 모델 name으로 액터를 만듭니다. 아직 못 불렀거나, 있어야 하는 동작이 없으면 null(이유는 reason에 담아 콘솔에도 적습니다).
//   돌려주는 것: { root, name, has(동작), duration(동작), play(동작, 빠르기), playOnce(동작), playing(), update(dt), setVisible(보일지), dispose(), missing: [규칙에는 있는데 이 모델에 없는 동작] }
export function createActor(name) {
  const info = CONFIG.models[name];
  const root = getModel(name);
  if (!root) {
    console.warn("모델 \"" + name + "\"을 아직 불러오지 못했습니다. 도형으로 둡니다.");
    return null;
  }
  const clipList = modelClips(name);
  const byName = {};
  for (const clip of clipList) byName[clip.name] = clip;
  const rule = CONFIG.anim.clips[info.role] || [];
  const required = info.clips || rule;
  const absent = required.filter(function (clipName) { return !byName[clipName]; });
  if (absent.length > 0) {
    console.warn("모델 \"" + name + "\"에 동작이 없거나 이름이 다릅니다: " + absent.join(", ") + " (파일에 든 동작: " + (clipList.map(function (c) { return c.name; }).join(", ") || "없음") + "). 도형으로 돌아갑니다.");
    releaseModel(root);
    return null;
  }
  // 역할의 규칙에는 있는데 이 모델이 면제받은 동작(시험 인형의 run, roll, hit): 그 상태에서는 서기를 틉니다
  const missing = rule.filter(function (clipName) { return !byName[clipName]; });
  if (missing.length > 0) console.info("모델 \"" + name + "\": 동작 " + missing.join(", ") + "이 없어 그 상태에서는 idle을 틉니다.");

  // 외곽선과 림 라이트. 메시를 먼저 모은 뒤에 붙입니다(붙이는 도중에 훑으면 방금 붙인 껍데기까지 훑습니다)
  const meshes = [];
  root.traverse(function (child) { if (child.isMesh) meshes.push(child); });
  const materials = meshes.map(function (mesh) { return mesh.material; });   // 몸의 재질들(외곽선의 껍데기는 빼고). 쓰는 쪽이 몸빛을 바꿀 때 씁니다
  for (const mesh of meshes) {
    ensureOutlineNormals(mesh.geometry);   // 외곽선과 림 라이트가 같이 쓰는 "평균한 법선"
    applyRim(mesh.material);
    addModelOutline(mesh, info.scale);
  }

  alignClips(clipList);   // 회전 값의 부호를 맞춰 둡니다(위의 설명. 모델마다 한 번)
  const mixer = new THREE.AnimationMixer(root);
  const actions = {};
  for (const clipName in byName) {
    actions[clipName] = mixer.clipAction(byName[clipName]);
    // 회전을 섞는 부품을 "뒤집지 않는" 것으로 바꿔 끼웁니다(같은 뼈의 부품은 동작들이 같이 씁니다)
    for (const binding of actions[clipName]._propertyBindings || []) {
      if (binding && binding.valueSize === 4 && typeof binding._mixBufferRegion === "function" && !binding.steady) {
        binding._mixBufferRegion = makeSteadyMix();
        binding.steady = true;
      }
    }
  }
  let current = null;       // 지금 틀고 있는 동작의 이름
  let once = null;          // 한 번만 트는 동작이 돌고 있으면 그 이름(끝날 때까지 play가 끼어들지 않습니다)
  let onceLeft = 0;

  // ── 섞기(2026-11-29. G-2b단계에서 고침) ──
  // 동작마다의 무게를 이 파일이 직접 셉니다: w 지금 무게 / from 섞기를 시작할 때의 무게 / to 섞기가 끝났을 때의 무게(새 동작 1, 나머지 0).
  // 그전에는 three.js의 crossFadeTo에 맡겼는데, 그 함수는 "사라지는 쪽의 무게를 언제나 1에서" 시작합니다.
  // 그래서 섞는 도중(예: 공격 → 서기로 0.2만큼 넘어간 때)에 다른 동작이 끼어들면 서기의 무게가 0.2에서 1로 튀어 자세가 한 프레임에 크게 움직였습니다
  // (G-2단계의 기록: 144fps에서 연타할 때 검 끝이 한 프레임에 1.7칸). 지금은 끼어든 순간의 무게에서 그대로 이어 갑니다.
  // 무게의 합은 언제나 1입니다(합이 1보다 작으면 three.js가 모자란 만큼을 뼈대의 처음 자세로 채워 몸이 일그러집니다)
  const mix = {};
  for (const clipName in actions) mix[clipName] = { w: 0, from: 0, to: 0 };
  let fadeTime = 0;         // 지금 섞기의 전체 시간(0이면 섞는 중이 아님)
  let fadeAt = 0;           // 지금 섞기에서 흐른 시간

  const applyWeights = function (k) {
    for (const clipName in mix) {
      const m = mix[clipName];
      m.w = m.from + (m.to - m.from) * k;
      const action = actions[clipName];
      action.setEffectiveWeight(m.w);
      // 다 사라진 동작은 멈춥니다(무게 0으로 계속 돌게 두지 않습니다)
      if (k >= 1 && m.w <= 0 && clipName !== current && action.isRunning()) action.stop();
    }
  };
  const stepWeights = function (dt) {
    if (fadeTime <= 0) return;
    fadeAt += dt;
    const k = Math.min(1, fadeAt / fadeTime);
    applyWeights(k);
    if (k >= 1) fadeTime = 0;
  };

  // blendTime: 이 동작으로 들어갈 때 섞는 시간(초). 적지 않으면 anim.blend
  const start = function (clipName, loop, blendTime) {
    const next = actions[clipName];
    // 처음 트는 동작은 섞을 앞 동작이 없으므로 바로 무게 1로 시작합니다
    const blend = current === null ? 0 : (blendTime === undefined ? CONFIG.anim.blend : blendTime);
    // 되풀이하는 동작이 아직 사라지는 중(무게가 남음)에 다시 불리면 처음부터 틀지 않고 돌던 자리에서 이어 갑니다.
    // 처음으로 되감으면 그 동작의 자세가 남은 무게만큼 한 프레임에 튑니다(달리기 → 서기 → 곧바로 다시 달리기)
    const resume = loop && mix[clipName].w > 0 && next.isRunning();
    if (!resume) next.reset();
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    next.clampWhenFinished = !loop;
    next.enabled = true;
    next.play();
    current = clipName;
    for (const name in mix) {
      mix[name].from = mix[name].w;        // 끼어든 순간의 무게에서 이어 갑니다
      mix[name].to = name === clipName ? 1 : 0;
    }
    fadeAt = 0;
    fadeTime = blend;
    if (blend <= 0) applyWeights(1);
    else applyWeights(0);
  };

  const actor = {
    root: root,
    name: name,
    missing: missing,
    materials: materials,
    meshes: meshes,
    has: function (clipName) { return !!actions[clipName]; },
    duration: function (clipName) { return byName[clipName] ? byName[clipName].duration : 0; },
    // 되풀이하는 동작으로 바꿉니다(이미 그 동작이면 빠르기만 맞춥니다). 없는 동작이면 idle. 한 번만 트는 동작이 도는 중이면 그것이 끝난 뒤에 바뀝니다
    play: function (clipName, rate) {
      const target = actions[clipName] ? clipName : "idle";
      if (!actions[target]) return;
      if (once) return;
      if (current !== target) start(target, true);
      actions[target].timeScale = rate === undefined ? 1 : rate;
    },
    // 한 번만 트는 동작(공격, 맞음)을 처음부터 틉니다. 만든 빠르기 그대로입니다. 없는 동작이면 아무것도 하지 않습니다
    //   options.blend  이 동작으로 들어갈 때 섞는 시간(초. 적지 않으면 anim.blend). 공격은 0프레임이 베는 자세라 짧게 줍니다
    //   options.hold   동작이 끝난 뒤 마지막 자세로 머무는 시간(초. 적지 않으면 0). 그동안에는 play가 끼어들지 않습니다(이어지는 공격이 서기를 거치지 않게)
    playOnce: function (clipName, options) {
      if (!actions[clipName]) return false;
      start(clipName, false, options && options.blend);
      actions[clipName].timeScale = 1;
      once = clipName;
      onceLeft = byName[clipName].duration + ((options && options.hold) || 0);
      return true;
    },
    playing: function () { return current; },
    // 한 번만 트는 동작이 도는 중이면 그 이름(끝난 뒤 머무는 시간까지), 아니면 null
    busy: function () { return once; },
    update: function (dt) {
      updateRim();
      if (once) {
        onceLeft -= dt;
        if (onceLeft <= 0) once = null;
      }
      stepWeights(dt);
      mixer.update(dt);
    },
    // 도구용: 동작마다의 지금 무게({ 이름: 0 ~ 1 }. 0인 것은 뺍니다)
    weights: function () {
      const out = {};
      for (const clipName in mix) if (mix[clipName].w > 0) out[clipName] = Math.round(mix[clipName].w * 1000) / 1000;
      return out;
    },
    setVisible: function (visible) { root.visible = visible; },
    dispose: function () {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
      if (root.parent) root.parent.remove(root);
      root.traverse(function (child) { if (child.userData.isOutline) child.material.dispose(); });
      releaseModel(root);
    },
  };
  // 수용 기준의 숫자(삼각형, 뼈, 재질, 동작의 길이)를 같이 들려 보냅니다(개발자 모드가 보여 줍니다)
  actor.info = modelInfo(name);
  return actor;
}
