// ─────────────────────────────────────────────
// 소리(2026-12-10): 효과음과 배경음, 음량과 음소거.
//
// 다른 파일은 playSound("이름") 한 줄로 효과음을 내고(이름은 CONFIG.sound.sfx의 것 = 파일 이름), 배경음은 이 파일이 game.phase를 보고 스스로 바꿉니다.
//
// 브라우저는 사용자가 한 번 누르기 전에는 소리를 틀지 못하게 합니다(자동 재생 제한). 그래서:
//   - 첫 키 입력이나 클릭에서 소리를 켭니다(unlock). 그때 효과음 파일들을 받아 미리 풀어 두고(디코딩), 지금 장소의 배경음을 틉니다
//   - 그전에는 playSound가 아무 일도 하지 않습니다
//   → 처음 불러오기(화면이 뜨기까지)에는 소리 파일을 하나도 받지 않습니다
//
// 효과음 = Web Audio: 풀어 둔 소리(AudioBuffer)를 누르는 즉시 틉니다. 같은 소리가 한꺼번에 겹치면 커지므로 같은 이름은 maxSame개까지만 같이 납니다.
//   자주 나는 소리(CONFIG.sound.jitter)는 틀 때마다 음높이(재생 빠르기)를 ±pitch만큼 흔듭니다(같은 소리가 되풀이되는 느낌을 줄이려고)
// 배경음 = <audio> 요소: 긴 파일(90초)을 통째로 풀어 메모리에 올리지 않고 받으면서 틉니다. 그 장소에 처음 들어갈 때 요소를 만들고(그때 받기 시작),
//   곡이 바뀌면 crossfade초 동안 앞 곡을 줄이고 새 곡을 키웁니다. 같은 곡이면 끊지 않습니다(시작 로비 ↔ 정비소)
//
// 음량: 배경음과 효과음을 따로(0 ~ 1), 전체 음소거. 기록과 같은 저장 항목의 settings에 기억합니다(record.js). 화면 오른쪽 위의 스피커 버튼과 M 키
// 의존: config.js, state.js, record.js만(어느 파일에서나 불러 쓸 수 있게)
// ─────────────────────────────────────────────
import { CONFIG } from "./config.js";
import { game } from "./state.js";
import { loadSettings, saveSetting } from "./record.js";

const cfg = CONFIG.sound;

let ctx = null;            // AudioContext(첫 입력에서 만듭니다)
let sfxGain = null;        // 효과음 전체의 음량
let unlocked = false;      // 첫 입력을 받았는지
const buffers = {};        // 효과음 이름 → 풀어 둔 소리
const voices = {};         // 효과음 이름 → 지금 나고 있는 수
const tracks = {};         // 배경음 이름 → { audio, level 지금의 크기 0 ~ 1 }
let wantTrack = null;      // 지금 나야 하는 배경음
let swingFlip = false;     // 휘두르기 소리 둘을 번갈아
let timeWarned = false;    // 이번 판에 시간 경고를 냈는지
let lastTime = Infinity;
let ownPlayed = false;     // 이번 클릭에서 제 소리(사기, 퍼크 고르기)가 났는지: 났으면 버튼 소리를 겹쳐 내지 않습니다

// 음량 설정(저장된 값이 없으면 기본값)
const saved = loadSettings();
const volume = {
  bgm: typeof saved.bgmVolume === "number" ? saved.bgmVolume : cfg.bgmVolume,
  sfx: typeof saved.sfxVolume === "number" ? saved.sfxVolume : cfg.sfxVolume,
  muted: saved.muted === true,
};

// 도구와 개발자 모드용: 일어난 일을 셉니다(소리가 꺼져 있어도 "틀라고 했다"는 남습니다)
export const soundLog = { asked: {}, played: {}, skipped: {}, bgm: [] };

function url(folder, name) {
  return import.meta.env.BASE_URL + cfg.folder + folder + "/" + name + ".mp3";
}

// ── 켜기(첫 입력) ──

function unlock() {
  if (unlocked) return;
  unlocked = true;
  window.removeEventListener("keydown", unlock, true);
  window.removeEventListener("pointerdown", unlock, true);
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return;   // Web Audio가 없는 브라우저: 효과음 없이 배경음만
  ctx = new Ctor();
  sfxGain = ctx.createGain();
  sfxGain.connect(ctx.destination);
  applyVolume();
  // 효과음을 받아 풉니다(27개 약 0.6MB). 못 받은 것은 그 소리만 나지 않습니다
  for (const name of cfg.sfx) {
    fetch(url("sfx", name))
      .then(function (res) { if (!res.ok) throw new Error(String(res.status)); return res.arrayBuffer(); })
      .then(function (data) { return ctx.decodeAudioData(data); })
      .then(function (buffer) { buffers[name] = buffer; })
      .catch(function (error) { console.warn("효과음을 불러오지 못했습니다: " + name + " (" + error.message + ")"); });
  }
}

// ── 효과음 ──

// 효과음 하나를 냅니다. options: { volume 이 소리만의 배수, rate 재생 빠르기 }
export function playSound(name, options) {
  soundLog.asked[name] = (soundLog.asked[name] || 0) + 1;
  if (cfg.clickOwn.indexOf(name) !== -1) ownPlayed = true;
  const buffer = buffers[name];
  if (!ctx || !buffer || volume.muted) return;
  if (game.phase === "result" && cfg.resultOnly.indexOf(name) === -1 && name !== "ui_click") return;   // 결과 화면에서는 세계의 소리를 내지 않습니다
  if ((voices[name] || 0) >= cfg.maxSame) {   // 같은 소리가 너무 많이 겹치면 더 내지 않습니다(볼륨이 튀지 않게)
    soundLog.skipped[name] = (soundLog.skipped[name] || 0) + 1;
    return;
  }
  if (ctx.state === "suspended") ctx.resume();
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  let rate = options && options.rate ? options.rate : 1;
  if (cfg.jitter.indexOf(name) !== -1) rate *= 1 + (Math.random() * 2 - 1) * cfg.pitch;
  source.playbackRate.value = rate;
  const gain = ctx.createGain();
  gain.gain.value = (cfg.gains[name] || 1) * (options && options.volume ? options.volume : 1);
  source.connect(gain);
  gain.connect(sfxGain);
  voices[name] = (voices[name] || 0) + 1;
  source.onended = function () { voices[name] -= 1; };
  source.start();
  soundLog.played[name] = (soundLog.played[name] || 0) + 1;
}

// 휘두르기: 소리 둘을 번갈아 냅니다
export function playSwing() {
  swingFlip = !swingFlip;
  playSound(swingFlip ? "swing1" : "swing2");
}

// ── 배경음 ──

// 지금 단계의 곡. 판이 끝나는 연출과 결과 화면에서는 치던 곡을 그대로(작게) 둡니다
function trackFor(phase) {
  if (phase === "lobby") return cfg.bgm.lobby;
  if (phase === "farming") return cfg.bgm.tower;
  if (phase === "boss") return cfg.bgm.boss;
  return wantTrack;
}

function ensureTrack(name) {
  if (tracks[name]) return tracks[name];
  const audio = new Audio(url("bgm", name));   // 이때 받기 시작합니다(그 장소에 처음 들어갈 때)
  audio.loop = true;
  audio.preload = "auto";
  audio.volume = 0;
  tracks[name] = { audio: audio, level: 0, started: false };
  soundLog.bgm.push(name);
  return tracks[name];
}

function bgmTarget() {
  if (volume.muted) return 0;
  const duck = game.phase === "ending" || game.phase === "result" ? cfg.resultDuck : 1;
  return volume.bgm * duck;
}

// 매 프레임(rawDt: 실제로 흐른 시간): 배경음을 지금 장소의 곡으로 맞추고(크로스페이드), 시간 경고를 냅니다
export function updateSound(rawDt) {
  // 시간 경고: 남은 시간이 처음으로 warnTime 아래로 내려갈 때 한 번(판이 새로 시작해 시간이 다시 차면 다시 셉니다)
  if (game.time > cfg.warnTime) timeWarned = false;
  else if (!timeWarned && lastTime > cfg.warnTime && game.phase !== "result" && game.phase !== "ending") {
    timeWarned = true;
    playSound("time_warning");
  }
  lastTime = game.time;

  if (!unlocked) return;
  if (game.phase !== previewPhase) previewing = null;   // 장소가 바뀌면 들어 보던 곡을 놓고 그 장소의 곡으로
  wantTrack = previewing || trackFor(game.phase);
  if (wantTrack) {
    const t = ensureTrack(wantTrack);
    if (!t.started) {
      t.started = true;
      const p = t.audio.play();
      if (p && p.catch) p.catch(function () { t.started = false; });   // 아직 틀 수 없으면 다음 프레임에 다시
    }
  }
  const step = rawDt / cfg.crossfade;
  const target = bgmTarget();
  for (const name in tracks) {
    const t = tracks[name];
    const goal = name === wantTrack ? 1 : 0;
    t.level = goal > t.level ? Math.min(goal, t.level + step) : Math.max(goal, t.level - step);
    t.audio.volume = Math.max(0, Math.min(1, t.level * target));
    // 다 줄어든 곡은 멈춥니다(처음으로 되감습니다: 다시 들어가면 처음부터)
    if (t.level === 0 && name !== wantTrack && t.started) {
      t.audio.pause();
      t.audio.currentTime = 0;
      t.started = false;
    }
  }
}

// ── 음량 ──

function applyVolume() {
  if (sfxGain) sfxGain.gain.value = volume.muted ? 0 : volume.sfx;
}

export function soundVolume() {
  return { bgm: volume.bgm, sfx: volume.sfx, muted: volume.muted };
}
export function setBgmVolume(value) {
  volume.bgm = Math.max(0, Math.min(1, value));
  saveSetting("bgmVolume", volume.bgm);
}
export function setSfxVolume(value) {
  volume.sfx = Math.max(0, Math.min(1, value));
  applyVolume();
  saveSetting("sfxVolume", volume.sfx);
}
export function setMuted(muted) {
  volume.muted = muted === true;
  applyVolume();
  saveSetting("muted", volume.muted);
}
export function toggleMuted() {
  setMuted(!volume.muted);
  return volume.muted;
}

// ── 개발자 모드와 도구용 ──

// 배경음 하나를 지금 장소와 관계없이 들어 봅니다(다시 부르거나 null을 주면 장소의 곡으로 돌아갑니다). 장소가 바뀌면 그 장소의 곡으로 바뀝니다
export function previewBgm(name) {
  previewing = !name || previewing === name ? null : name;   // 같은 곡을 다시 누르면 그 장소의 곡으로 돌아갑니다
  previewPhase = game.phase;
}
let previewing = null;
let previewPhase = null;
export function soundInfo() {
  return {
    unlocked: unlocked, preview: previewing, context: ctx ? ctx.state : "none", loaded: Object.keys(buffers).length, total: cfg.sfx.length,
    track: wantTrack, tracks: Object.keys(tracks).map(function (name) { return { name: name, level: +tracks[name].level.toFixed(2), volume: +tracks[name].audio.volume.toFixed(3), paused: tracks[name].audio.paused }; }),
    volume: soundVolume(), voices: Object.assign({}, voices),
  };
}

// ── 시작 ──

// 소리를 켤 준비를 합니다(main.js가 게임을 시작한 뒤에 한 번): 첫 키 입력이나 클릭을 기다리고, 버튼을 누르는 소리를 겁니다
export function initSound() {
  window.addEventListener("keydown", unlock, true);
  window.addEventListener("pointerdown", unlock, true);
  // 버튼을 누르는 소리: 화면의 버튼과 눌리는 칸. 제 소리가 따로 나는 것(cfg.clickSkip: 사는 버튼, 퍼크 카드)은 뺍니다
  document.addEventListener("click", function (e) {
    const target = e.target && e.target.closest ? e.target.closest(cfg.clickOn) : null;
    if (!target || target.matches(cfg.clickOff)) return;
    ownPlayed = false;
    setTimeout(function () { if (!ownPlayed) playSound("ui_click"); }, 0);
  }, true);
}
