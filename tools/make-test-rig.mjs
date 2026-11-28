// ─────────────────────────────────────────────
// 시험용 막대 인형(public/models/test_rig.glb)을 Blender로 만듭니다(게임 코드가 아닙니다. 2026-11-29. G-1단계)
//
//   npm run testrig
//
// Blender를 화면 없이 띄워(blender --background --python) tools/blender/make_test_rig.py를 돌립니다.
// Blender는 환경 변수 BLENDER에 적힌 경로, 없으면 "C:\Program Files\Blender Foundation" 아래의 가장 높은 판에서 찾습니다.
// 못 찾으면 만들지 않고 알립니다. 팔레트(npm run palette)가 먼저 있어야 합니다
// ─────────────────────────────────────────────
import { existsSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function findBlender() {
  if (process.env.BLENDER && existsSync(process.env.BLENDER)) return process.env.BLENDER;
  const base = "C:\\Program Files\\Blender Foundation";
  if (!existsSync(base)) return null;
  const versions = readdirSync(base).filter(function (name) { return existsSync(path.join(base, name, "blender.exe")); });
  versions.sort(function (a, b) { return parseFloat(b.replace(/[^0-9.]/g, "")) - parseFloat(a.replace(/[^0-9.]/g, "")); });
  return versions.length > 0 ? path.join(base, versions[0], "blender.exe") : null;
}

const blender = findBlender();
if (!blender) {
  console.log("Blender를 찾지 못했습니다. 환경 변수 BLENDER에 blender.exe의 경로를 적어 주세요. 시험 인형은 만들지 않았습니다.");
  process.exit(1);
}
const palette = path.join(ROOT, "public", "textures", "palette.png");
const cells = path.join(ROOT, "tools", "blender", "palette_cells.json");
if (!existsSync(palette) || !existsSync(cells)) {
  console.log("팔레트가 없습니다. 먼저 npm run palette를 돌려 주세요.");
  process.exit(1);
}
const out = path.join(ROOT, "public", "models", "test_rig.glb");
console.log("Blender: " + blender);
const result = spawnSync(blender, ["--background", "--python", path.join(ROOT, "tools", "blender", "make_test_rig.py"), "--", out, palette, cells], { encoding: "utf8" });
const text = (result.stdout || "") + (result.stderr || "");
// Blender의 긴 출력에서 오류와 마지막 줄만 보여 줍니다
const lines = text.split(/\r?\n/).filter(function (line) { return /Error|Traceback|File "|만들었습니다|팔레트에 없는/.test(line); });
for (const line of lines) console.log(line);
if (result.status !== 0 || !existsSync(out)) {
  console.log("만들지 못했습니다(종료 코드 " + result.status + "). 전체 출력의 끝:");
  console.log(text.split(/\r?\n/).slice(-25).join("\n"));
  process.exit(1);
}
