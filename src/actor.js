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
//   - 이어지는 동작 사이를 짧게 섞습니다(anim.blend초)
//   - 외곽선(outline.js의 addModelOutline)과 림 라이트(rim.js)를 모델의 메시에 붙입니다
// 하지 않는 일: 동작의 길이를 게임의 시간에 맞추려고 재생 속도를 바꾸지 않습니다(달리기의 runRate만 예외. 발 미끄러짐 맞춤용).
//   길이가 맞는지는 쓰는 쪽이 actor.duration("attack")으로 견줘 알리기만 합니다. 판정과 타이밍은 게임의 값이 기준입니다(docs/COMBAT_SPEC.md)
// ─────────────────────────────────────────────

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

  const mixer = new THREE.AnimationMixer(root);
  const actions = {};
  for (const clipName in byName) actions[clipName] = mixer.clipAction(byName[clipName]);
  let current = null;       // 지금 틀고 있는 동작의 이름
  let once = null;          // 한 번만 트는 동작이 돌고 있으면 그 이름(끝날 때까지 play가 끼어들지 않습니다)
  let onceLeft = 0;

  // blendTime: 이 동작으로 들어갈 때 섞는 시간(초). 적지 않으면 anim.blend
  const start = function (clipName, loop, blendTime) {
    const next = actions[clipName];
    const blend = blendTime === undefined ? CONFIG.anim.blend : blendTime;
    next.reset();
    next.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, loop ? Infinity : 1);
    next.clampWhenFinished = !loop;
    next.enabled = true;
    next.play();
    if (current && actions[current] !== next && blend > 0) actions[current].crossFadeTo(next, blend, false);
    else if (current && actions[current] !== next) actions[current].stop();
    current = clipName;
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
    update: function (dt) {
      updateRim();
      if (once) {
        onceLeft -= dt;
        if (onceLeft <= 0) once = null;
      }
      mixer.update(dt);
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
