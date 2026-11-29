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
// 서기 ↔ 달리기를 섞는 도중에 검 끝이 한 프레임에 2.4칸 튀었습니다).
// 막는 법: **뼈마다 기준 회전을 하나 정하고, 섞을 때 "가까운 쪽"을 고르지 않고 언제나 "기준과 같은 쪽"의 값으로 섞습니다.**
//   회전 하나는 +와 - 두 값(사원수)으로 적을 수 있고, 어느 값으로 섞느냐에 따라 도는 길이 달라집니다. 기준과 같은 쪽으로 고정하면 길이 프레임마다 같습니다.
//   기준은 그 뼈가 모든 동작에서 취하는 회전들에서 "가장 멀리 떨어지지 않는" 것으로 고릅니다(pickReferences): 어떤 자세도 기준의 반대편 경계(기준에서 180도) 가까이에
//   오지 않아야 쪽이 뒤바뀌지 않기 때문입니다. 서기를 기준으로 삼으면 달리기의 손목이 바로 그 경계에 놓여서 안 됩니다(서기와 달리기의 가운데쯤이 기준이 됩니다).
// 해 본 것: (1) 가까운 쪽 고르기를 그냥 없애기 → 값의 부호가 동작의 이음매(되풀이의 끝 → 처음)에서 바뀌면 튐. (2) 애매할 때만 앞의 선택을 유지 → 달리기의 빠르기에 따라 남음
// 섞는 부품은 three.js의 안쪽 것(동작마다의 _propertyBindings와 그 _mixBufferRegion)을 바꿔 끼웁니다. 그 부품이 없으면(판이 바뀌면) 아무것도 하지 않고 그전처럼 섞습니다
const references = new WeakMap();   // 동작들의 배열 → { 뼈 이름: [x, y, z, w] }

// 뼈마다의 기준 회전을 고릅니다(모델마다 한 번). 후보: 그 뼈의 모든 키, 그리고 동작끼리의 가운데(평균의 합과 차).
// 점수 = 모든 키와 기준 사이의 |내적| 가운데 가장 작은 값(클수록 어떤 자세도 경계에 가깝지 않음)
function pickReferences(clipList) {
  if (references.has(clipList)) return references.get(clipList);
  const keysOf = {};    // 뼈 이름 → 키들
  const meansOf = {};   // 뼈 이름 → 동작마다의 평균(부호를 맞춘 뒤)
  for (const clip of clipList) {
    for (const track of clip.tracks) {
      if (track.ValueTypeName !== "quaternion") continue;
      const bone = track.name.replace(/\.quaternion$/, "");
      const v = track.values;
      const list = keysOf[bone] || (keysOf[bone] = []);
      const mean = [0, 0, 0, 0];
      for (let i = 0; i < v.length; i += 4) {
        const q = [v[i], v[i + 1], v[i + 2], v[i + 3]];
        list.push(q);
        const s = q[0] * v[0] + q[1] * v[1] + q[2] * v[2] + q[3] * v[3] < 0 ? -1 : 1;   // 그 동작의 첫 키와 같은 쪽으로 모아 평균
        mean[0] += q[0] * s; mean[1] += q[1] * s; mean[2] += q[2] * s; mean[3] += q[3] * s;
      }
      (meansOf[bone] || (meansOf[bone] = [])).push(mean);
    }
  }
  const unit = function (q) { const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / n, q[1] / n, q[2] / n, q[3] / n]; };
  const out = {};
  for (const bone in keysOf) {
    const keys = keysOf[bone];
    const candidates = keys.slice();
    const means = meansOf[bone].map(unit);
    for (let a = 0; a < means.length; a++) {
      candidates.push(means[a]);
      for (let b = a + 1; b < means.length; b++) {
        candidates.push(unit([means[a][0] + means[b][0], means[a][1] + means[b][1], means[a][2] + means[b][2], means[a][3] + means[b][3]]));
        candidates.push(unit([means[a][0] - means[b][0], means[a][1] - means[b][1], means[a][2] - means[b][2], means[a][3] - means[b][3]]));
      }
    }
    let best = candidates[0], bestScore = -1;
    for (const c of candidates) {
      let score = 1;
      for (const k of keys) {
        const d = Math.abs(c[0] * k[0] + c[1] * k[1] + c[2] * k[2] + c[3] * k[3]);
        if (d < score) score = d;
        if (score <= bestScore) break;
      }
      if (score > bestScore) { bestScore = score; best = c; }
    }
    out[bone] = { q: best, score: bestScore };
  }
  references.set(clipList, out);
  return out;
}

// 사원수 둘을 섞는 함수를 만듭니다(뼈 하나의 부품마다 하나). ref: 그 뼈의 기준 회전.
// buffer의 dst 자리에 src 자리의 값을 t만큼 섞습니다(three.js의 PropertyMixer가 부르는 꼴 그대로). 두 값을 기준과 같은 쪽으로 맞춘 뒤 그대로 섞습니다
function makeSteadyMix(ref) {
  return function (buffer, dst, src, t) {
    const a = buffer[dst] * ref[0] + buffer[dst + 1] * ref[1] + buffer[dst + 2] * ref[2] + buffer[dst + 3] * ref[3] < 0 ? -1 : 1;
    const b = buffer[src] * ref[0] + buffer[src + 1] * ref[1] + buffer[src + 2] * ref[2] + buffer[src + 3] * ref[3] < 0 ? -1 : 1;
    const s = (1 - t) * a, k = t * b;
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

  const refs = pickReferences(clipList);   // 뼈마다의 기준 회전(위의 설명. 모델마다 한 번)
  const mixer = new THREE.AnimationMixer(root);
  const actions = {};
  for (const clipName in byName) {
    actions[clipName] = mixer.clipAction(byName[clipName]);
    // 회전을 섞는 부품을 "뒤집지 않는" 것으로 바꿔 끼웁니다(같은 뼈의 부품은 동작들이 같이 씁니다)
    for (const binding of actions[clipName]._propertyBindings || []) {
      if (!binding || binding.valueSize !== 4 || typeof binding._mixBufferRegion !== "function" || binding.steady) continue;
      const bone = binding.binding && binding.binding.parsedPath ? binding.binding.parsedPath.nodeName : null;
      if (!bone || !refs[bone]) continue;
      binding._mixBufferRegion = makeSteadyMix(refs[bone].q);
      binding.steady = true;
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
    // 도구용: 섞을 때의 기준 회전이 가장 아슬아슬한 뼈들([{ bone, score }]. score = 그 뼈의 모든 자세와 기준 사이의 |내적| 가운데 가장 작은 값. 0에 가까우면 섞을 때 쪽이 뒤바뀔 수 있습니다)
    mixScores: function () {
      return Object.keys(refs).map(function (bone) { return { bone: bone, score: Math.round(refs[bone].score * 100) / 100 }; }).sort(function (a, b) { return a.score - b.score; }).slice(0, 5);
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
