// ─────────────────────────────────────────────
// 설명 풍선(2026-11-27. B-2단계에서 perklist.js의 것을 꺼냈습니다): 아이콘에 마우스를 올렸을 때 그 위에 뜨는 작은 설명.
// 왼쪽 아래의 퍼크 목록(perklist.js)과 오른쪽 아래의 유물 줄(relicbar.js), 상점 창(shop.js)이 같이 씁니다.
// 요소는 index.html의 #perkTip 하나이고(스타일도 거기에), 한 번에 하나만 뜹니다
// ─────────────────────────────────────────────
const tipEl = document.getElementById("perkTip");

// target 요소의 위쪽에 html을 띄웁니다(화면 밖으로 나가지 않게 놓습니다)
export function showTip(target, html) {
  tipEl.innerHTML = html;
  tipEl.style.display = "block";
  const r = target.getBoundingClientRect();
  const t = tipEl.getBoundingClientRect();
  const x = Math.max(4, Math.min(window.innerWidth - t.width - 4, r.left));
  const y = Math.max(4, r.top - t.height - 6);
  tipEl.style.transform = "translate(" + x + "px, " + y + "px)";
}

export function hideTip() {
  tipEl.style.display = "none";
}
