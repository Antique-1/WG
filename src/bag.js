import { CONFIG } from "./config.js";
import { hexToCss } from "./utils.js";
import { coinById } from "./coins.js";

// ─────────────────────────────────────────────
// 가방 위젯(디렉터, 2026-11-20): 칸이 격자로 놓인 가방 그림. 환금 아이템을 종류마다 고정 칸 하나에 개수로 보여 줍니다.
// 여러 화면에서 같은 것을 쓰려고 만든 부품입니다. 지금은 파밍 HUD의 오른쪽 아래(lootbag.js)에서 쓰고,
// 로비의 결산 연출(tally.js)이 하나 더 만들어 씁니다(2026-11-23. 크기는 CSS의 transform으로 키웁니다).
// 이 파일은 "그리는 법"만 압니다. 게임 상태는 읽지 않고, 쓰는 쪽이 setCount로 개수를 알려 줍니다.
//
// 겹치는 순서(아래에서 위로): 가방 배경 → 칸 테두리 → 아이콘 → 개수 숫자 → 획득 반짝임
//   가방 배경은 9-슬라이스입니다: 그림을 가로세로 세 칸씩 아홉 조각으로 나눠서, 네 귀퉁이는 그대로 두고 변과 가운데만 늘립니다.
//   그래서 칸 수(CONFIG.hud.bagCols, bagRows)를 바꿔도 귀퉁이의 모양이 찌그러지지 않습니다(CSS의 border-image)
// 그림 파일이 없으면(null) 코드로 그린 임시 도형이 나옵니다. 스타일은 index.html의 .bag 묶음
// ─────────────────────────────────────────────

const cfg = CONFIG.hud.bag;

// 가방의 배경: 그림 파일(CONFIG.hud.bag.image)이 없으면 UI 키트의 패널(가는 선 두 줄의 직각 9-슬라이스. src/ui/tokens.js의 panelImage)을 씁니다.
// 그 그림은 CSS 변수 --ui-panel-image에 들어 있어서 바이옴이 바뀌면 가방의 색도 따라 바뀝니다
const PANEL_SLICE = 32;

// 임시 아이콘(24 × 24). 이름은 CONFIG.hud.bagItems의 icon에 적습니다. c는 채우는 색
// (지금 환금 재화 동 / 은 / 금은 셋 다 coin을 쓰고 색으로 구분합니다. 나머지 모양은 다른 종류가 생기면 쓰려고 남겨 둔 것입니다)
const ICONS = {
  // 마름모(탑에 떨어지는 재화가 팔면체라 위에서 본 모양)
  gem: function (c) {
    return "<polygon points='12,3 20,12 12,21 4,12' fill='" + c + "'/><polygon points='12,3 15.5,12 12,21 8.5,12' fill='#fff' fill-opacity='0.3'/>";
  },
  // 큰 조각: 더 크고 면이 많은 마름모
  bigGem: function (c) {
    return "<polygon points='12,1 23,12 12,23 1,12' fill='" + c + "'/><polygon points='12,1 16.5,12 12,23 7.5,12' fill='#fff' fill-opacity='0.35'/>" +
      "<polygon points='1,12 23,12 12,23' fill='#000' fill-opacity='0.14'/>";
  },
  // 동전: 환금 재화(동 / 은 / 금)
  coin: function (c) {
    return "<circle cx='12' cy='12' r='9.5' fill='" + c + "'/><circle cx='12' cy='12' r='6' fill='none' stroke='#000' stroke-opacity='0.28' stroke-width='1.6'/>";
  },
  // 무기 강화석의 후보 셋(직각으로만 그립니다. CONFIG.stone.looks의 icon)
  // A. 숫돌: 가로로 긴 직사각형 + 비스듬한 홈 두 줄
  stoneBlock: function (c) {
    return "<rect x='2' y='7' width='20' height='10' fill='" + c + "'/><rect x='2' y='14' width='20' height='3' fill='#000' fill-opacity='0.22'/>" +
      "<polygon points='7,7 9.5,7 6.5,14 4,14' fill='#fff' fill-opacity='0.4'/><polygon points='12,7 14.5,7 11.5,14 9,14' fill='#fff' fill-opacity='0.4'/>";
  },
  // B. 모루: 위가 넓고 아래가 좁은 두 단
  stoneAnvil: function (c) {
    return "<rect x='2' y='5' width='20' height='7' fill='" + c + "'/><rect x='7' y='12' width='10' height='5' fill='" + c + "'/><rect x='4' y='17' width='16' height='3' fill='" + c + "'/>" +
      "<rect x='7' y='12' width='10' height='5' fill='#000' fill-opacity='0.22'/><rect x='2' y='5' width='20' height='2' fill='#fff' fill-opacity='0.35'/>";
  },
  // C. 기둥: 세로로 긴 직사각형 + 밝은 옆줄
  stonePillar: function (c) {
    return "<rect x='8' y='2' width='8' height='20' fill='" + c + "'/><rect x='8' y='2' width='3' height='20' fill='#fff' fill-opacity='0.35'/>" +
      "<rect x='8' y='18' width='8' height='4' fill='#000' fill-opacity='0.22'/>";
  },
  // 제단의 보상: 불꽃
  flame: function (c) {
    return "<path d='M12 2 C16 8 19.5 11 19.5 15 a7.5 7.5 0 0 1 -15 0 C4.5 11 8 8 12 2Z' fill='" + c + "'/>" +
      "<path d='M12 10 C14 13 15.5 14.5 15.5 16.5 a3.5 3.5 0 0 1 -7 0 C8.5 14.5 10 13 12 10Z' fill='#fff' fill-opacity='0.35'/>";
  },
};

// 종류 하나의 아이콘(HTML 글). 가방의 칸과 날아가는 아이콘(lootbag.js)이 같은 것을 씁니다.
// 색: 환금 재화면(id가 CONFIG.loot.coins에 있으면) 그 재화의 색, 아니면 item.color에 적힌 CONFIG.colors의 색 이름, 그것도 없으면 보상의 금색
//     무기 강화석(id "stone")은 모양과 색을 CONFIG.stone의 지금 겉모습(look)에서 가져옵니다. lookName을 주면 그 후보의 것(견줘 보는 용도)
export function bagIconHtml(item, lookName) {
  if (item.image) return '<img src="' + item.image + '" alt="">';
  if (item.id === "stone") {
    const look = CONFIG.stone.looks[lookName || CONFIG.stone.look];
    return '<svg viewBox="0 0 24 24">' + (ICONS[look.icon] || ICONS.stoneBlock)(hexToCss(look.color)) + "</svg>";
  }
  const draw = ICONS[item.icon] || ICONS.gem;
  const coin = coinById(item.id);
  const color = coin ? coin.color : CONFIG.colors[item.color] || CONFIG.colors.reward;
  return '<svg viewBox="0 0 24 24">' + draw(hexToCss(color)) + "</svg>";
}

// 가방 하나를 만들어 parent 안에 넣습니다.
//   options.scale  크기 배수(기본 1 = CONFIG.hud.bag의 크기 그대로)
//   options.cols, rows, items  칸 수와 종류 목록(기본은 CONFIG.hud의 bagCols, bagRows, bagItems)
// 돌려주는 것
//   element          가방의 HTML 요소
//   has(id)          그 종류의 칸이 있는지(종류가 칸보다 많으면 뒤의 종류는 칸이 없습니다)
//   setCount(id, n)  그 종류의 개수를 n으로 보여 줍니다(0이면 숫자 없이 아이콘을 어둡고 흐리게)
//   arrive(id)       그 칸에 무언가 도착한 순간의 연출(칸이 금색으로 짧게 빛나고 숫자가 커졌다 돌아옴)
//   slotCenter(id)   그 칸의 한가운데(화면의 픽셀 좌표 { x, y }). 날아가는 아이콘의 도착점
//   slotSize(id)     그 칸의 화면에서의 한 변(픽셀)
//   punchIcon(id, 배수, 초)  그 칸의 아이콘이 커졌다 돌아옴(결산 연출)
export function createBag(parent, options) {
  const opt = options || {};
  const scale = opt.scale || 1;
  const cols = opt.cols || CONFIG.hud.bagCols;
  const rows = opt.rows || CONFIG.hud.bagRows;
  const items = opt.items || CONFIG.hud.bagItems;

  const element = document.createElement("div");
  element.className = "bag";
  const size = function (ratio) { return ratio * scale * 100 + "vh"; };
  element.style.setProperty("--bagCell", size(cfg.cell));
  element.style.setProperty("--bagGap", size(cfg.gap));
  element.style.setProperty("--bagPad", size(cfg.padding));
  element.style.setProperty("--bagBorder", size(cfg.border));
  element.style.setProperty("--bagCount", size(cfg.countSize));
  // 9-슬라이스: 그림의 가장자리 slice픽셀을 테두리로 쓰고(귀퉁이는 그대로), 가운데(fill)는 늘려서 채웁니다
  element.style.borderImage = cfg.image
    ? 'url("' + cfg.image + '") ' + cfg.imageSlice + " fill / " + size(cfg.border) + " stretch"
    : "var(--ui-panel-image) " + PANEL_SLICE + " fill / " + size(cfg.border) + " stretch";

  const grid = document.createElement("div");
  grid.className = "bagGrid";
  grid.style.gridTemplateColumns = "repeat(" + cols + ", var(--bagCell))";
  element.appendChild(grid);

  const slots = {};   // 종류 id → { root, count, glow, shown }
  for (let i = 0; i < cols * rows; i++) {
    const item = items[i];   // 종류가 칸보다 적으면 남는 칸은 빈칸(undefined)
    const root = document.createElement("div");
    root.className = "bagSlot" + (item ? " none" : " blank");   // blank: 들어갈 종류가 없는 빈 칸(네모 안의 네모)
    const frame = document.createElement("div");
    frame.className = "bagSlotFrame";
    if (cfg.slotImage) {
      frame.style.backgroundImage = 'url("' + cfg.slotImage + '")';
      frame.style.border = "none";
    }
    root.appendChild(frame);
    if (item) {
      const icon = document.createElement("div");
      icon.className = "bagIcon";
      icon.innerHTML = bagIconHtml(item);
      const count = document.createElement("div");
      count.className = "bagCount";
      const glow = document.createElement("div");
      glow.className = "bagGlow";
      root.appendChild(icon);
      root.appendChild(count);
      root.appendChild(glow);
      slots[item.id] = { root: root, icon: icon, count: count, glow: glow, shown: 0 };
    }
    grid.appendChild(root);
  }
  parent.appendChild(element);

  return {
    element: element,
    has: function (id) { return !!slots[id]; },
    setCount: function (id, n) {
      const slot = slots[id];
      if (!slot || slot.shown === n) return;   // 바뀔 때만 화면을 건드립니다
      slot.shown = n;
      slot.count.textContent = n > 0 ? String(n) : "";
      slot.root.classList.toggle("none", n <= 0);
    },
    arrive: function (id) {
      const slot = slots[id];
      if (!slot) return;
      slot.glow.animate([{ opacity: 0.9 }, { opacity: 0 }], { duration: cfg.glowTime * 1000, easing: "ease-out" });
      slot.count.animate(
        [{ transform: "scale(1)" }, { transform: "scale(" + cfg.punchScale + ")" }, { transform: "scale(1)" }],
        { duration: cfg.punchTime * 1000, easing: "ease-out" }
      );
    },
    // 그 칸의 아이콘이 커졌다 돌아옵니다(결산 연출에서 팔리는 칸. tally.js)
    punchIcon: function (id, scale, seconds) {
      const slot = slots[id];
      if (!slot) return;
      slot.icon.animate([{ transform: "scale(1)" }, { transform: "scale(" + scale + ")" }, { transform: "scale(1)" }], { duration: seconds * 1000, easing: "ease-out" });
    },
    // 그 칸의 화면에서의 한 변(픽셀. 가방을 키워 놓았으면 커진 크기)
    slotSize: function (id) {
      const slot = slots[id];
      return slot ? slot.root.getBoundingClientRect().width : 0;
    },
    slotCenter: function (id) {
      const slot = slots[id];
      if (!slot) return null;
      const r = slot.root.getBoundingClientRect();
      return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
    },
  };
}
