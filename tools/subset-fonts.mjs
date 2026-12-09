// ─────────────────────────────────────────────
// 글꼴 서브셋(게임 코드가 아닙니다. 2026-12-10. 남은 일 6번)
//
//   npm run fonts            → 게임의 글에서 쓰는 글자만 추려 public/fonts/*.woff2를 다시 만듭니다
//   npm run fonts -- check   → 다시 만들지 않고, 지금 게임의 글자가 추려 둔 목록에 다 들어 있는지만 봅니다(빠진 글자가 있으면 종료 코드 1)
//
// 왜: 한글 글꼴은 한 벌이 1.5 ~ 6.7MB입니다. 게임이 쓰는 글자(지금 약 620자)만 남기면 한 벌이 70 ~ 130KB입니다.
// **게임에 새 글(퍼크 이름, 안내 글)을 넣으면 다시 돌립니다**: 추린 목록에 없는 글자는 시스템 글꼴로 나와서 그 글자만 모양이 다릅니다.
//   흐름 확인(npm run lobbyshots)이 `check`를 같이 돌려서 빠진 글자가 있으면 알려 줍니다.
//
// 글자를 찾는 방법: 소스가 아니라 **배포용으로 빌드한 결과**(index.html, 묶인 JS, 묶인 CSS)를 읽습니다.
//   소스에는 한국어 주석이 많아서 그대로 읽으면 쓰지 않는 글자가 두 배쯤 들어갑니다. 빌드는 주석을 지우므로 화면에 나올 수 있는 글만 남습니다.
//   빌드는 파일로 쓰지 않고 메모리에서만 합니다(dist/를 건드리지 않습니다). 거기에 ASCII 전부(영문, 숫자, 기호)와 EXTRA를 더합니다.
//
// 원본과 라이선스: art/fonts/ (디렉터의 결정: 넷 모두 SIL OFL 1.1. 이 도구가 돌 때마다 라이선스 파일과 글꼴 안의 라이선스 글을 확인합니다)
// 결과: public/fonts/wg-*.woff2 + 라이선스 파일(글꼴 옆에 같이) + README.txt + glyphs.json(추린 글자의 목록)
//       src/ui/fonts.css(@font-face. **자동으로 만듭니다: 직접 고치지 않습니다**)
//
// **이름을 바꾸는 이유(OFL의 "Reserved Font Name")**: 프리텐다드와 나눔명조는 라이선스에 예약한 이름이 있습니다.
//   글자를 추린 파일은 "수정본"이고, 수정본은 예약한 이름을 글꼴의 이름으로 쓸 수 없습니다.
//   그래서 그 둘은 글꼴 파일 안의 이름(name 테이블)을 바꿔 적습니다(저작권과 라이선스의 글은 그대로 둡니다). 파일 이름과 CSS의 이름도 "WG …"입니다.
//   어느 파일이 어느 글꼴에서 나왔는지는 public/fonts/README.txt에 적습니다(출처를 밝히는 것은 허용됩니다).
// ─────────────────────────────────────────────
import { build } from "vite";
import subsetFont from "subset-font";
import fontverter from "fontverter";
import * as fontkit from "fontkit";
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC_DIR = path.join(ROOT, "art", "fonts");
const OUT_DIR = path.join(ROOT, "public", "fonts");
const CSS_FILE = path.join(ROOT, "src", "ui", "fonts.css");
const LIST_FILE = path.join(OUT_DIR, "glyphs.json");
const CHECK = process.argv.includes("check");

// 빌드한 글에 없어도 언제나 넣는 글자(게임이 만들어 붙이는 기호. 지금은 빌드한 글에 다 들어 있지만 빠져도 남게 적어 둡니다)
const EXTRA = "·×→…—";

// 글꼴마다: 원본, 라이선스 파일, 결과 파일, CSS에서 부르는 이름(family), 굵기
//   axes: 가변 글꼴의 굵기 축을 어떻게 남길지(숫자 = 그 굵기 하나로 고정 / { min, max } = 그 범위만)
//   weight: @font-face에 적는 굵기의 범위. 굵기가 하나뿐인 제목 글꼴도 "100 900"으로 적습니다:
//     그래야 CSS가 800이나 900을 달라고 해도 브라우저가 글자를 억지로 굵게 덧칠하지 않고 그 글꼴의 제 굵기로 그립니다
//   reserved: 라이선스가 예약한 이름들(있으면 파일 안의 이름을 family로 바꿔 적습니다)
const FONTS = [
  { id: "body", label: "본문: Pretendard 1.3.9(굵기 400 ~ 900을 한 파일에)", source: "PretendardVariable.ttf", license: "OFL-Pretendard.txt",
    file: "wg-body.woff2", family: "WG Body", axes: { wght: { min: 400, max: 900 } }, weight: "400 900", reserved: ["Pretendard"] },
  { id: "hahmlet", label: "제목 후보: 함렛(Hahmlet) 굵기 700", source: "Hahmlet[wght].ttf", license: "OFL-Hahmlet.txt",
    file: "wg-title-hahmlet.woff2", family: "WG Title Hahmlet", axes: { wght: 700 }, weight: "100 900", reserved: [] },
  { id: "songmyung", label: "제목 후보: 송명(Song Myung) Regular", source: "SongMyung-Regular.ttf", license: "OFL-SongMyung.txt",
    file: "wg-title-songmyung.woff2", family: "WG Title SongMyung", axes: null, weight: "100 900", reserved: [] },
  { id: "nanum", label: "제목 후보: 나눔명조 ExtraBold", source: "NanumMyeongjo-ExtraBold.ttf", license: "OFL-NanumMyeongjo.txt",
    file: "wg-title-nm.woff2", family: "WG Title NM", axes: null, weight: "100 900", reserved: ["NanumMyeongjo", "Nanum Myeongjo", "Nanum", "나눔명조", "나눔"] },
];

const kb = function (n) { return (n / 1024).toFixed(0) + "KB"; };

// ── 1) 게임의 글자 모으기 ─────────────────────────
async function collectChars() {
  const result = await build({ root: ROOT, logLevel: "silent", build: { write: false } });
  const outputs = (Array.isArray(result) ? result : [result]).flatMap(function (r) { return r.output; });
  const set = new Set();
  for (const item of outputs) {
    let text = "";
    if (item.type === "chunk") text = item.code;
    else if (/\.(html|css|js|svg)$/.test(item.fileName)) text = typeof item.source === "string" ? item.source : Buffer.from(item.source).toString("utf8");
    // 묶는 도구가 글자를 \uXXXX로 바꿔 적었을 수도 있어서 풀어서도 넣습니다
    text = text.replace(/\\u([0-9a-fA-F]{4})/g, function (m, hex) { return String.fromCharCode(parseInt(hex, 16)); });
    for (const ch of text) set.add(ch);
  }
  for (let code = 0x20; code < 0x7f; code++) set.add(String.fromCharCode(code));
  for (const ch of EXTRA) set.add(ch);
  set.add(" ");   // index.html의 &nbsp;
  return [...set].filter(function (ch) {
    const code = ch.codePointAt(0);
    return code >= 0x20 && !(code >= 0x7f && code < 0xa0) && code !== 0xfeff;
  }).sort(function (a, b) { return a.codePointAt(0) - b.codePointAt(0); });
}

// ── 2) 글꼴 파일(sfnt)의 이름 바꿔 적기 ─────────────
// sfnt = 머리(12바이트) + 테이블 목록(16바이트씩) + 테이블들. name 테이블만 새로 만들어 끼우고 나머지는 그대로 다시 묶습니다
function readSfnt(buf) {
  const count = buf.readUInt16BE(4);
  const tables = [];
  for (let i = 0; i < count; i++) {
    const at = 12 + i * 16;
    const offset = buf.readUInt32BE(at + 8), length = buf.readUInt32BE(at + 12);
    tables.push({ tag: buf.toString("latin1", at, at + 4), data: Buffer.from(buf.subarray(offset, offset + length)) });
  }
  return { version: buf.readUInt32BE(0), tables: tables };
}

function checksum(data) {
  const padded = data.length % 4 === 0 ? data : Buffer.concat([data, Buffer.alloc(4 - (data.length % 4))]);
  let sum = 0;
  for (let i = 0; i < padded.length; i += 4) sum = (sum + padded.readUInt32BE(i)) >>> 0;
  return sum;
}

function writeSfnt(font) {
  const tables = font.tables.slice().sort(function (a, b) { return a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0; });
  const head = tables.find(function (t) { return t.tag === "head"; });
  if (head) head.data.writeUInt32BE(0, 8);   // 파일 전체의 합을 맞추는 칸: 비워 놓고 계산한 뒤 채웁니다
  const count = tables.length;
  const entrySelector = Math.floor(Math.log2(count));
  const searchRange = Math.pow(2, entrySelector) * 16;
  const header = Buffer.alloc(12 + count * 16);
  header.writeUInt32BE(font.version, 0);
  header.writeUInt16BE(count, 4);
  header.writeUInt16BE(searchRange, 6);
  header.writeUInt16BE(entrySelector, 8);
  header.writeUInt16BE(count * 16 - searchRange, 10);
  let offset = header.length;
  const parts = [header];
  tables.forEach(function (table, i) {
    const at = 12 + i * 16;
    header.write(table.tag, at, 4, "latin1");
    header.writeUInt32BE(checksum(table.data), at + 4);
    header.writeUInt32BE(offset, at + 8);
    header.writeUInt32BE(table.data.length, at + 12);
    const padded = (table.data.length + 3) & ~3;
    parts.push(table.data);
    if (padded > table.data.length) parts.push(Buffer.alloc(padded - table.data.length));
    offset += padded;
  });
  const out = Buffer.concat(parts);
  if (head) {
    const headAt = out.readUInt32BE(12 + tables.indexOf(head) * 16 + 8);
    out.writeUInt32BE((0xb1b0afba - checksum(out)) >>> 0, headAt + 8);
  }
  return out;
}

// name 테이블의 기록들: { platform, encoding, language, id, text }. 윈도우(3)와 유니코드(0) 기록만 읽습니다(UTF-16)
function readNames(data) {
  const count = data.readUInt16BE(2), strings = data.readUInt16BE(4);
  const names = [];
  for (let i = 0; i < count; i++) {
    const at = 6 + i * 12;
    const platform = data.readUInt16BE(at);
    if (platform !== 3 && platform !== 0) continue;   // 옛 맥(1)의 기록은 버립니다: 지금의 브라우저와 운영체제는 읽지 않습니다
    const length = data.readUInt16BE(at + 8), offset = data.readUInt16BE(at + 10);
    const raw = Buffer.from(data.subarray(strings + offset, strings + offset + length));
    names.push({ platform: platform, encoding: data.readUInt16BE(at + 2), language: data.readUInt16BE(at + 4), id: data.readUInt16BE(at + 6), text: raw.swap16().toString("utf16le") });
  }
  return names;
}

function writeNames(names) {
  const sorted = names.slice().sort(function (a, b) { return a.platform - b.platform || a.encoding - b.encoding || a.language - b.language || a.id - b.id; });
  const head = Buffer.alloc(6 + sorted.length * 12);
  head.writeUInt16BE(0, 0);
  head.writeUInt16BE(sorted.length, 2);
  head.writeUInt16BE(head.length, 4);
  const strings = [];
  let offset = 0;
  sorted.forEach(function (name, i) {
    const raw = Buffer.from(name.text, "utf16le").swap16();
    const at = 6 + i * 12;
    head.writeUInt16BE(name.platform, at);
    head.writeUInt16BE(name.encoding, at + 2);
    head.writeUInt16BE(name.language, at + 4);
    head.writeUInt16BE(name.id, at + 6);
    head.writeUInt16BE(raw.length, at + 8);
    head.writeUInt16BE(offset, at + 10);
    strings.push(raw);
    offset += raw.length;
  });
  return Buffer.concat([head].concat(strings));
}

// 그대로 두는 이름 기록: 0 저작권, 7 상표, 8 ~ 12 만든 곳·디자이너·설명·주소, 13 라이선스의 글, 14 라이선스의 주소
const KEEP_NAME_IDS = [0, 7, 8, 9, 10, 11, 12, 13, 14];
function hasReserved(text, reserved) {
  const lower = text.toLowerCase();
  return reserved.some(function (word) { return lower.includes(word.toLowerCase()); });
}

function renameFont(sfnt, family, reserved) {
  const font = readSfnt(sfnt);
  const table = font.tables.find(function (t) { return t.tag === "name"; });
  const compact = family.replace(/\s+/g, "");
  const names = readNames(table.data).map(function (name) {
    if (KEEP_NAME_IDS.includes(name.id)) return name;
    let text = name.text;
    if (name.id === 1 || name.id === 16 || name.id === 21) text = family;                    // 글꼴 가족의 이름
    else if (name.id === 4 || name.id === 18) text = family;                                   // 전체 이름
    else if (name.id === 6 || name.id === 20 || name.id === 25) text = compact;                // 포스트스크립트 이름
    else if (name.id === 3) text = compact + ";subset";                                        // 고유 이름
    else if (hasReserved(text, reserved)) text = compact;                                      // 그 밖에 예약한 이름이 든 기록(가변 글꼴의 인스턴스 이름 등)
    return Object.assign({}, name, { text: text });
  });
  table.data = writeNames(names);
  const out = writeSfnt(font);
  // 확인: 바꿔 적은 뒤에 예약한 이름이 남은 기록이 없어야 합니다(저작권·라이선스의 글은 빼고)
  const left = readNames(readSfnt(out).tables.find(function (t) { return t.tag === "name"; }).data)
    .filter(function (name) { return !KEEP_NAME_IDS.includes(name.id) && hasReserved(name.text, reserved); });
  if (left.length > 0) throw new Error("예약한 이름이 남았습니다: " + left.map(function (n) { return n.id + "=" + n.text; }).join(", "));
  return out;
}

// ── 3) 라이선스 확인 ──────────────────────────────
function checkLicense(font) {
  const file = path.join(SRC_DIR, font.license);
  if (!existsSync(file)) throw new Error("라이선스 파일이 없습니다: " + font.license);
  const text = readFileSync(file, "utf8");
  if (!/SIL Open Font License/i.test(text) || !/Version 1\.1/i.test(text)) throw new Error(font.license + ": SIL OFL 1.1이 아닙니다. 넣지 않고 멈춥니다");
  const opened = fontkit.openSync(path.join(SRC_DIR, font.source));
  const inFont = String((opened.name && opened.name.records && opened.name.records.license && opened.name.records.license.en) || "");
  const inFontOfl = /Open Font License/i.test(inFont);
  const declared = /Reserved Font Name/i.test(text.split("-----")[0]);   // 맨 위의 저작권 줄에 예약한 이름이 있는지(라이선스 본문의 낱말은 빼고)
  if (declared && font.reserved.length === 0) throw new Error(font.license + ": 예약한 이름(Reserved Font Name)이 있는데 바꿔 적을 이름을 정하지 않았습니다");
  return { opened: opened, inFontOfl: inFontOfl, declared: declared, copyright: text.split(/\r?\n/)[0] };
}

// ── 실행 ────────────────────────────────────────
const chars = await collectChars();
const text = chars.join("");
const hangul = chars.filter(function (ch) { return ch >= "가" && ch <= "힣"; });
console.log("게임의 글자: " + chars.length + "자(한글 음절 " + hangul.length + "자)");

if (CHECK) {
  if (!existsSync(LIST_FILE)) { console.log("추려 둔 목록이 없습니다(" + path.relative(ROOT, LIST_FILE) + "). npm run fonts를 먼저 돌립니다"); process.exit(1); }
  const list = JSON.parse(readFileSync(LIST_FILE, "utf8"));
  const have = new Set(list.chars);
  const missing = chars.filter(function (ch) { return !have.has(ch); });
  for (const font of FONTS) if (!existsSync(path.join(OUT_DIR, font.file))) { console.log("글꼴 파일이 없습니다: " + font.file); process.exit(1); }
  if (missing.length > 0) {
    console.log("글꼴 서브셋에 없는 글자 " + missing.length + "자: " + missing.join(" ") + "  → npm run fonts를 다시 돌립니다");
    process.exit(1);
  }
  console.log("글꼴 서브셋 확인: 게임의 글자가 전부 들어 있습니다(추려 둔 글자 " + list.chars.length + "자)");
  process.exit(0);
}

mkdirSync(OUT_DIR, { recursive: true });
const faces = [];
const readme = [
  "이 폴더의 글꼴(wg-*.woff2)은 아래 글꼴에서 게임이 쓰는 글자만 추린 수정본입니다(tools/subset-fonts.mjs).",
  "넷 모두 SIL Open Font License 1.1이고 라이선스 파일이 같이 있습니다.",
  "예약한 이름(Reserved Font Name)이 있는 글꼴은 수정본이라서 파일 안의 글꼴 이름을 바꿔 적었습니다.",
  "",
];
for (const font of FONTS) {
  const license = checkLicense(font);
  const source = readFileSync(path.join(SRC_DIR, font.source));
  const missing = chars.filter(function (ch) { return ch !== " " && !license.opened.hasGlyphForCodePoint(ch.codePointAt(0)); });
  // preserveNameIds: 서브셋 도구는 이름 기록을 0 ~ 6만 남깁니다. 상표·만든 곳·라이선스의 글과 주소(7 ~ 14)도 파일에 남게 합니다
  let sfnt = Buffer.from(await subsetFont(source, text, Object.assign({ targetFormat: "sfnt", preserveNameIds: KEEP_NAME_IDS }, font.axes ? { variationAxes: font.axes } : {})));
  if (font.reserved.length > 0) sfnt = renameFont(sfnt, font.family, font.reserved);
  const woff2 = Buffer.from(await fontverter.convert(sfnt, "woff2"));
  writeFileSync(path.join(OUT_DIR, font.file), woff2);
  copyFileSync(path.join(SRC_DIR, font.license), path.join(OUT_DIR, font.license));
  faces.push({ font: font });
  console.log("  " + font.file + "  " + kb(source.length) + " → " + kb(woff2.length) + "  · " + font.label);
  console.log("      라이선스: " + font.license + " = SIL OFL 1.1 · 글꼴 안의 라이선스 글 " + (license.inFontOfl ? "OFL" : "(적혀 있지 않음)") +
    " · 예약한 이름 " + (license.declared ? "있음 → 파일 안의 이름을 \"" + font.family + "\"로" : "없음"));
  console.log("      이 글꼴에 없는 글자 " + missing.length + "자" + (missing.length > 0 ? ": " + missing.join(" ") + "  (시스템 글꼴로 나옵니다)" : ""));
  readme.push(font.file + "  ←  " + font.label.replace(/^[^:]*: /, "") + "  (" + font.license + ")");
  readme.push("    " + license.copyright);
}
writeFileSync(path.join(OUT_DIR, "README.txt"), readme.join("\n") + "\n");
writeFileSync(LIST_FILE, JSON.stringify({ note: "tools/subset-fonts.mjs가 만듭니다. 글꼴 서브셋에 넣은 글자의 목록", count: chars.length, chars: text }, null, 1) + "\n");

// @font-face: 주소는 "/fonts/…"로 적습니다(CSS 안의 주소는 Vite가 빌드할 때 base를 붙여 줍니다).
//   index.html의 <link rel="preload">(본문 글꼴과 지금의 제목 글꼴을 미리 받기)와 주소가 글자 하나까지 같아야 합니다: 다르면 두 번 받습니다
const css = ["/* 자동으로 만든 파일입니다(tools/subset-fonts.mjs. npm run fonts). 직접 고치지 않습니다."
  + "\n   글꼴이 늦게 와도 글이 비지 않게 font-display: swap(올 때까지 시스템 글꼴로 보입니다) */"];
for (const face of faces) {
  css.push("@font-face {\n  font-family: \"" + face.font.family + "\";\n  src: url(\"/fonts/" + face.font.file + "\") format(\"woff2\");\n"
    + "  font-weight: " + face.font.weight + ";\n  font-style: normal;\n  font-display: swap;\n}");
}
writeFileSync(CSS_FILE, css.join("\n") + "\n");
console.log("만든 것: " + path.relative(ROOT, OUT_DIR) + " · " + path.relative(ROOT, CSS_FILE));
