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
//   - 상체와 하체를 따로 틀 수 있습니다(모델의 설정에 split이 있을 때. G-2c단계): 이동하며 공격하면 상체는 공격, 하체는 달리기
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

// ── 상체와 하체로 나눈 동작(2026-11-29. G-2c단계) ──
// split: 모델의 설정(CONFIG.models의 split) = { prefix 뼈 이름의 앞머리, lower: [하체의 뼈 이름들] }. 적지 않은 모델은 null(나누지 않습니다).
// 동작마다 뼈 이름으로 트랙을 걸러 "하체만"과 "상체만(나머지 전부)"의 동작을 만듭니다. 길이는 원래 동작과 같습니다. 모델마다 한 번만 만듭니다.
// 뼈 이름: 파일에서는 "mixamorig:Hips" 꼴인데 three.js가 불러오며 콜론을 뺍니다("mixamorigHips"). 설정에는 앞머리와 이름을 따로 적습니다.
// 설정에 적은 하체의 뼈가 파일에 하나도 없으면 나누지 않고(온몸으로 틉니다) 콘솔에 알립니다
const splitCache = new WeakMap();

function splitClips(clipList, split) {
  if (!split || !split.lower || clipList.length === 0) return null;
  if (splitCache.has(clipList)) return splitCache.get(clipList);
  const lowerBones = {};
  for (const bone of split.lower) lowerBones[(split.prefix || "") + bone] = false;
  const out = { upper: {}, lower: {} };
  for (const clip of clipList) {
    const upperTracks = [], lowerTracks = [];
    for (const track of clip.tracks) {
      const bone = track.name.slice(0, track.name.indexOf("."));
      if (bone in lowerBones) { lowerBones[bone] = true; lowerTracks.push(track); }
      else upperTracks.push(track);
    }
    out.upper[clip.name] = new THREE.AnimationClip(clip.name + "@upper", clip.duration, upperTracks);
    out.lower[clip.name] = new THREE.AnimationClip(clip.name + "@lower", clip.duration, lowerTracks);
  }
  const found = Object.keys(lowerBones).filter(function (bone) { return lowerBones[bone]; });
  const absent = Object.keys(lowerBones).filter(function (bone) { return !lowerBones[bone]; });
  let result = out;
  if (found.length === 0) {
    console.warn("상체와 하체를 나누려 했는데 설정의 하체 뼈가 동작에 하나도 없습니다(" + absent.slice(0, 3).join(", ") + " …). 온몸으로 틉니다.");
    result = null;
  } else if (absent.length > 0) {
    console.warn("설정의 하체 뼈 가운데 동작에 없는 것: " + absent.join(", "));
  }
  splitCache.set(clipList, result);
  return result;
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

  // ── 허리 비틀기(디렉터, 2026-11-29): 상체만 세로축으로 돌립니다 ──
  // 이동하며 공격하면 다리(모델 전체)는 이동 방향을 보고 상체만 조준 방향을 봐야 합니다. 쓰는 쪽이 setTwist(각도)로 "상체가 다리보다 얼마나 더 돌아야 하는지"를 주면,
  // 동작을 적용한 뒤에 모델의 설정(split.twist)에 적힌 허리 뼈들을 그 각도를 똑같이 나눈 만큼씩 모델의 세로축으로 더 돌립니다(그 위의 뼈는 전부 따라 돕니다).
  // 주의: 동작의 값이 앞 프레임과 같으면 three.js가 뼈에 값을 다시 쓰지 않습니다(끝자세로 머무는 동안, 히트 스톱). 그때 뼈에는 우리가 비틀어 쓴 값이 남아 있으므로
  // 그대로 또 비틀면 프레임마다 더 돌아갑니다. 그래서 뼈마다 "비틀기 전의 값"(base)과 "우리가 쓴 값"(written)을 기억해 두고,
  // 뼈의 값이 우리가 쓴 값 그대로면 base에서 다시 계산하고, 달라졌으면(동작이 새 값을 썼으면) 그것을 새 base로 삼습니다
  const twistBones = [];
  if (info.split && info.split.twist) {
    for (const boneName of info.split.twist) {
      const bone = root.getObjectByName((info.split.prefix || "") + boneName);
      if (bone) twistBones.push({ bone: bone, base: new THREE.Quaternion(), written: new THREE.Quaternion(), has: false });
    }
  }
  let twistAngle = 0;
  const twistUp = new THREE.Vector3(0, 1, 0);
  const twistQ = new THREE.Quaternion();
  const twistParent = new THREE.Quaternion();
  const twistLocal = new THREE.Quaternion();
  function applyTwist() {
    if (twistBones.length === 0) return;
    const part = twistAngle / twistBones.length;
    for (const item of twistBones) {
      const q = item.bone.quaternion;
      if (!item.has || !q.equals(item.written)) item.base.copy(q);
      item.has = true;
      if (part !== 0) {
        // 이 뼈의 부모가 모델 기준으로 어느 쪽을 보는지(뼈에서 모델의 뿌리까지 거슬러 올라가며 곱합니다. 아래의 허리 뼈를 이미 비틀었으면 그것까지 들어갑니다)
        twistParent.identity();
        for (let node = item.bone.parent; node && node !== root; node = node.parent) twistParent.premultiply(node.quaternion);
        // 모델의 세로축으로 도는 회전을 부모 기준의 회전으로 옮깁니다: 부모⁻¹ × 비틀기 × 부모
        twistQ.setFromAxisAngle(twistUp, part);
        twistLocal.copy(twistParent).invert().multiply(twistQ).multiply(twistParent);
        q.copy(twistLocal).multiply(item.base);
      } else {
        q.copy(item.base);
      }
      item.written.copy(q);
    }
  }

  // ── 층(2026-11-29. G-2c단계): 상체와 하체를 따로 틉니다 ──
  // 모델의 설정에 split(하체의 뼈 이름들)이 있으면 동작마다 "상체만"·"하체만"의 동작을 따로 만들어(splitClips) 두 층으로 틉니다.
  // 보통은 두 층이 같은 동작을 같은 박자로 틀어 온몸 동작과 똑같이 보입니다. 이동하며 공격하거나 달리다 맞을 때만 층이 갈립니다:
  //   상체 = 공격(또는 맞음), 하체 = 달리기(공격 전부터 달리던 박자 그대로).
  // split이 없는 모델(시험 인형, 나중의 다른 모델)은 층이 하나("all")이고 그전처럼 온몸으로 틉니다.
  // 층마다 제 동작들과 제 무게를 가집니다(층 안에서 무게의 합은 언제나 1. 한 뼈는 한 층에만 속하므로 층끼리는 섞이지 않습니다)
  const parts = splitClips(clipList, info.split);
  const layerNames = parts ? ["upper", "lower"] : ["all"];
  const layers = {};
  for (const layerName of layerNames) {
    const layer = { actions: {}, mix: {}, current: null, fadeTime: 0, fadeAt: 0 };
    for (const clipName in byName) {
      const clip = parts ? parts[layerName][clipName] : byName[clipName];
      const action = mixer.clipAction(clip);
      layer.actions[clipName] = action;
      layer.mix[clipName] = { w: 0, from: 0, to: 0 };   // w 지금 무게 / from 섞기를 시작할 때의 무게 / to 섞기가 끝났을 때의 무게
      // 회전을 섞는 부품을 "뒤집지 않는" 것으로 바꿔 끼웁니다(같은 뼈의 부품은 동작들이 같이 씁니다)
      for (const binding of action._propertyBindings || []) {
        if (!binding || binding.valueSize !== 4 || typeof binding._mixBufferRegion !== "function" || binding.steady) continue;
        const bone = binding.binding && binding.binding.parsedPath ? binding.binding.parsedPath.nodeName : null;
        if (!bone || !refs[bone]) continue;
        binding._mixBufferRegion = makeSteadyMix(refs[bone].q);
        binding.steady = true;
      }
    }
    layers[layerName] = layer;
  }
  const main = layers[layerNames[0]];   // 동작의 이름을 대표하는 층(상체, 또는 하나뿐인 층)
  const lower = parts ? layers.lower : null;
  const has = function (clipName) { return !!byName[clipName]; };
  let once = null;          // 한 번만 트는 동작이 돌고 있으면 그 이름(끝날 때까지 play가 끼어들지 않습니다)
  let onceLeft = 0;

  // ── 섞기(2026-11-29. G-2b단계에서 고침) ──
  // 동작마다의 무게를 이 파일이 직접 셉니다. 그전에는 three.js의 crossFadeTo에 맡겼는데, 그 함수는 "사라지는 쪽의 무게를 언제나 1에서" 시작합니다.
  // 그래서 섞는 도중(예: 공격 → 서기로 0.2만큼 넘어간 때)에 다른 동작이 끼어들면 서기의 무게가 0.2에서 1로 튀어 자세가 한 프레임에 크게 움직였습니다
  // (G-2단계의 기록: 144fps에서 연타할 때 검 끝이 한 프레임에 1.7칸). 지금은 끼어든 순간의 무게에서 그대로 이어 갑니다.
  // 무게의 합은 언제나 1입니다(합이 1보다 작으면 three.js가 모자란 만큼을 뼈대의 처음 자세로 채워 몸이 일그러집니다)
  const applyWeights = function (layer, k) {
    for (const clipName in layer.mix) {
      const m = layer.mix[clipName];
      m.w = m.from + (m.to - m.from) * k;
      const action = layer.actions[clipName];
      action.setEffectiveWeight(m.w);
      // 다 사라진 동작은 멈춥니다(무게 0으로 계속 돌게 두지 않습니다)
      if (k >= 1 && m.w <= 0 && clipName !== layer.current && (action.isRunning() || action.paused)) action.stop();
    }
  };
  const stepWeights = function (dt) {
    for (const layerName of layerNames) {
      const layer = layers[layerName];
      if (layer.fadeTime <= 0) continue;
      layer.fadeAt += dt;
      const k = Math.min(1, layer.fadeAt / layer.fadeTime);
      applyWeights(layer, k);
      if (k >= 1) layer.fadeTime = 0;
    }
  };

  // 층 layer에서 동작 clipName을 틉니다. loop: 되풀이할지 / blendTime: 들어갈 때 섞는 시간(초. 적지 않으면 anim.blend)
  //   at: 처음이 아니라 이 시각(초)에서 시작합니다(다른 층의 같은 동작과 박자를 맞출 때)
  const start = function (layer, clipName, loop, blendTime, at) {
    const next = layer.actions[clipName];
    // 처음 트는 동작은 섞을 앞 동작이 없으므로 바로 무게 1로 시작합니다
    const blend = layer.current === null ? 0 : (blendTime === undefined ? CONFIG.anim.blend : blendTime);
    // 되풀이하는 동작이 아직 사라지는 중(무게가 남음)에 다시 불리면 처음부터 틀지 않고 돌던 자리에서 이어 갑니다.
    // 처음으로 되감으면 그 동작의 자세가 남은 무게만큼 한 프레임에 튑니다(달리기 → 서기 → 곧바로 다시 달리기)
    const resume = loop && layer.mix[clipName].w > 0 && next.isRunning();
    if (!resume) {
      next.reset();
      if (at !== undefined) next.time = Math.max(0, Math.min(at, byName[clipName].duration));
    }
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    next.clampWhenFinished = !loop;
    next.enabled = true;
    next.play();
    layer.current = clipName;
    for (const name in layer.mix) {
      layer.mix[name].from = layer.mix[name].w;        // 끼어든 순간의 무게에서 이어 갑니다
      layer.mix[name].to = name === clipName ? 1 : 0;
    }
    layer.fadeAt = 0;
    layer.fadeTime = blend;
    applyWeights(layer, blend <= 0 ? 1 : 0);
  };
  // 다른 층에서 같은 동작이 돌고 있으면 그 시각(박자를 맞추려고). 없으면 undefined
  const timeElsewhere = function (layer, clipName) {
    for (const layerName of layerNames) {
      const other = layers[layerName];
      if (other !== layer && other.current === clipName && other.actions[clipName].isRunning()) return other.actions[clipName].time;
    }
    return undefined;
  };

  const actor = {
    root: root,
    name: name,
    missing: missing,
    materials: materials,
    meshes: meshes,
    layered: !!parts,   // 상체와 하체를 따로 틀 수 있는 모델인지
    has: has,
    duration: function (clipName) { return byName[clipName] ? byName[clipName].duration : 0; },
    // 되풀이하는 동작으로 바꿉니다(이미 그 동작이면 빠르기만 맞춥니다). 없는 동작이면 idle. 한 번만 트는 동작이 도는 중이면 그것이 끝난 뒤에 바뀝니다.
    // 모든 층을 그 동작으로 맞춥니다(이미 그 동작인 층은 그대로 이어 갑니다: 이동하며 공격한 뒤의 하체의 달리기)
    play: function (clipName, rate) {
      const target = has(clipName) ? clipName : "idle";
      if (!has(target)) return;
      if (once) return;
      for (const layerName of layerNames) {
        const layer = layers[layerName];
        if (layer.current !== target) start(layer, target, true, undefined, timeElsewhere(layer, target));
        layer.actions[target].timeScale = rate === undefined ? 1 : rate;
      }
    },
    // 한 번만 트는 동작(공격, 구르기, 맞음)을 처음부터 틉니다. 만든 빠르기 그대로입니다. 없는 동작이면 아무것도 하지 않습니다
    //   options.blend  이 동작으로 들어갈 때 섞는 시간(초. 적지 않으면 anim.blend). 공격은 판정이 누르는 즉시 나므로 짧게 줍니다(길면 검이 늦게 지나갑니다)
    //   options.hold   동작이 끝난 뒤 마지막 자세로 머무는 시간(초. 적지 않으면 0). 그동안에는 play가 끼어들지 않습니다(이어지는 공격이 서기를 거치지 않게)
    //   options.legs   하체가 계속 틀 되풀이 동작의 이름(이동하며 공격할 때의 "run"). 적으면 상체만 이 동작을 틀고 하체는 그 동작을 이어 갑니다
    //                  (층이 하나뿐인 모델이면 무시하고 온몸으로 틉니다). 도는 동안에는 setLegs로 바꿀 수 있습니다
    playOnce: function (clipName, options) {
      if (!has(clipName)) return false;
      const blend = options && options.blend;
      start(main, clipName, false, blend);
      main.actions[clipName].timeScale = 1;
      once = clipName;
      onceLeft = byName[clipName].duration + ((options && options.hold) || 0);
      if (lower) {
        const legs = options && options.legs && has(options.legs) ? options.legs : null;
        if (legs) {
          if (lower.current !== legs) start(lower, legs, true, undefined, timeElsewhere(lower, legs));
        } else {
          start(lower, clipName, false, blend);
          lower.actions[clipName].timeScale = 1;
        }
      }
      return true;
    },
    // 한 번짜리 동작이 도는 동안 하체가 무엇을 틀지 바꿉니다(매 프레임 불러도 됩니다: 바뀔 때만 일합니다).
    //   legs  되풀이 동작의 이름("run") = 하체는 그 동작 / null = 하체도 상체와 같은 한 번짜리 동작(상체가 지금 도는 자리에서 이어서)
    //   rate  그 되풀이 동작의 빠르기
    // 하체만 anim.blend로 섞습니다. 상체의 동작은 끊기지도 처음으로 돌아가지도 않습니다
    setLegs: function (legs, rate) {
      if (!lower || !once) return;
      const target = legs && has(legs) ? legs : once;
      if (lower.current !== target) {
        if (target === once) start(lower, target, false, undefined, main.actions[once].time);
        else start(lower, target, true, undefined, timeElsewhere(lower, target));
      }
      if (target !== once) lower.actions[target].timeScale = rate === undefined ? 1 : rate;
      else lower.actions[target].timeScale = 1;
    },
    playing: function () { return main.current; },
    // 하체가 틀고 있는 동작의 이름(층이 하나뿐인 모델은 playing과 같습니다)
    legsPlaying: function () { return lower ? lower.current : main.current; },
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
      applyTwist();   // 동작을 적용한 뒤에 허리를 비틉니다(위의 설명)
    },
    // 상체를 다리보다 angle(라디안. + = 위에서 볼 때 반시계)만큼 더 돌립니다. 다음 update부터 보입니다. 허리 뼈가 설정에 없는 모델은 아무 일도 없습니다
    setTwist: function (angle) { twistAngle = angle; },
    twists: twistBones.length > 0,   // 허리를 비틀 수 있는 모델인지
    // 도구용: 섞을 때의 기준 회전이 가장 아슬아슬한 뼈들([{ bone, score }]. score = 그 뼈의 모든 자세와 기준 사이의 |내적| 가운데 가장 작은 값. 0에 가까우면 섞을 때 쪽이 뒤바뀔 수 있습니다)
    mixScores: function () {
      return Object.keys(refs).map(function (bone) { return { bone: bone, score: Math.round(refs[bone].score * 100) / 100 }; }).sort(function (a, b) { return a.score - b.score; }).slice(0, 5);
    },
    // 도구용: 동작마다의 지금 무게({ 이름: 0 ~ 1 }. 0인 것은 뺍니다). 층이 둘이면 하체의 것은 "legs:이름"으로 같이 적습니다
    weights: function () {
      const out = {};
      for (const clipName in main.mix) if (main.mix[clipName].w > 0) out[clipName] = Math.round(main.mix[clipName].w * 1000) / 1000;
      if (lower) for (const clipName in lower.mix) if (lower.mix[clipName].w > 0) out["legs:" + clipName] = Math.round(lower.mix[clipName].w * 1000) / 1000;
      return out;
    },
    // 도구용: 층 layerName("upper" / "lower" / "all")에서 동작 clipName이 지금 도는 시각(초). 돌고 있지 않으면 -1
    timeOf: function (layerName, clipName) {
      const layer = layers[layerName] || main;
      return layer.actions[clipName] && layer.actions[clipName].isRunning() ? layer.actions[clipName].time : -1;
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
