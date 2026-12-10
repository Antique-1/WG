// ─────────────────────────────────────────────
// 소리의 조절(2026-12-10): 화면 오른쪽 위의 스피커 버튼과 그 아래의 음량 판, 음소거 키(M).
//
// 게임에 설정 창이나 일시 정지 창이 없어서 화면 구석의 작은 버튼으로 둡니다. 버튼을 누르면 판이 열립니다:
// 배경음과 효과음의 음량(따로), 음소거. 값을 바꾸는 일과 기억하는 일은 sound.js가 합니다(이 파일은 화면만)
// 요소는 index.html의 #soundBox(전체 화면 창과 검은 막보다 뒤에 있어서 창이 열려 있어도 눌립니다)
// ─────────────────────────────────────────────
import { CONFIG } from "./config.js";
import { soundVolume, setBgmVolume, setSfxVolume, toggleMuted, playSound } from "./sound.js";

const boxEl = document.getElementById("soundBox");
const btnEl = document.getElementById("soundBtn");
const bgmEl = document.getElementById("soundBgm");
const sfxEl = document.getElementById("soundSfx");
const muteEl = document.getElementById("soundMute");

// 스피커 그림: 몸통 + 소리의 물결 둘(음소거면 물결 대신 빗금). 선의 색은 놓인 자리의 글자색
const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true">'
  + '<path d="M3 9h4l5-4v14l-5-4H3z" fill="currentColor" stroke="none"/>'
  + '<path class="wave" d="M15.5 9.5a4 4 0 0 1 0 5M18 7a7.5 7.5 0 0 1 0 10"/>'
  + '<path class="slash" d="M15.5 9.5l5 5M20.5 9.5l-5 5"/></svg>';

function refresh() {
  const v = soundVolume();
  boxEl.classList.toggle("muted", v.muted);
  bgmEl.value = Math.round(v.bgm * 100);
  sfxEl.value = Math.round(v.sfx * 100);
  muteEl.textContent = (v.muted ? "소리 켜기" : "음소거") + " [M]";
  btnEl.title = v.muted ? "소리 꺼짐 [M]" : "소리 [M]";
}

function setOpen(open) {
  boxEl.classList.toggle("open", open);
}

export function soundPanelOpen() {
  return boxEl.classList.contains("open");
}

// main.js가 게임을 시작할 때 한 번 부릅니다
export function initSoundUi() {
  const cfg = CONFIG.sound;
  const hud = document.getElementById("hud");
  hud.style.setProperty("--soundBtn", cfg.button.size * 100 + "vh");
  hud.style.setProperty("--soundPanel", cfg.button.panelW * 100 + "vh");
  boxEl.classList.toggle("dev", CONFIG.dev === true);   // 개발 스위치가 켜져 있으면 오른쪽 위의 디버그 표시를 피해 왼쪽으로
  btnEl.innerHTML = ICON;
  refresh();

  // 버튼과 판 안의 마우스는 게임에 전하지 않습니다(누를 때마다 캐릭터가 공격하지 않게. input.js는 window에서 듣습니다)
  for (const type of ["mousedown", "mouseup"]) {
    boxEl.addEventListener(type, function (e) { e.stopPropagation(); });
  }
  // 판 밖을 누르면 닫습니다
  window.addEventListener("mousedown", function () { setOpen(false); });

  // 누른 뒤에는 손을 뗍니다(blur): 버튼이 키 입력을 쥐고 있으면 스페이스(구르기)가 버튼을 또 누릅니다
  btnEl.addEventListener("click", function () {
    setOpen(!soundPanelOpen());
    btnEl.blur();
  });
  bgmEl.addEventListener("input", function () { setBgmVolume(Number(bgmEl.value) / 100); });
  sfxEl.addEventListener("input", function () { setSfxVolume(Number(sfxEl.value) / 100); });
  bgmEl.addEventListener("change", function () { bgmEl.blur(); });
  sfxEl.addEventListener("change", function () {
    sfxEl.blur();
    playSound(CONFIG.sound.hitSound);   // 바꾼 크기를 바로 들어 봅니다(타격 소리)
  });
  muteEl.addEventListener("click", function () {
    toggleMuted();
    refresh();
    muteEl.blur();
  });

  // 음소거 키(글을 적는 칸에서는 받지 않습니다: 개발자 모드의 입력 칸)
  window.addEventListener("keydown", function (e) {
    if (e.code !== cfg.muteKey || e.repeat) return;
    const tag = document.activeElement ? document.activeElement.tagName : "";
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
    toggleMuted();
    refresh();
  });
}
