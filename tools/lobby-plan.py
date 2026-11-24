# 로비 배치도(게임 코드가 아닙니다): 위에서 내려다본 배치를 칸 수와 함께 그려 docs/lobby/lobby_plan.png로 저장합니다.
# 숫자는 src/config.js의 lobby에서 읽습니다(노드로 한 번 불러 JSON으로 받습니다). 배치를 바꾼 뒤에 다시 돌립니다
#   python tools/lobby-plan.py
import json, os, subprocess, sys
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
code = "import('./src/config.js').then(m => console.log(JSON.stringify({ lobby: m.CONFIG.lobby, door: m.CONFIG.env.door, wall: m.CONFIG.env.wall })))"
data = json.loads(subprocess.run(["node", "-e", code], cwd=ROOT, capture_output=True, text=True, encoding="utf-8").stdout)
lobby = data["lobby"]

S = 26                                   # 한 칸의 픽셀 수
hall_w, hall_h = lobby["size"]["w"], lobby["size"]["h"]
neck_w, neck_d = lobby["corridor"]["w"], lobby["corridor"]["d"]
half_w = hall_w / 2
half_h = (hall_h + neck_d) / 2
hall_top = -half_h + neck_d
hall_z = (hall_top + half_h) / 2
gate = lobby["gates"]["stairs"]   # 아래쪽의 닫힌 계단(장식. 그전의 탑 입구)
boss = lobby["gates"]["main"]     # 대문(그전의 보스 문)
run = gate["steps"] * gate["stepDepth"]
MX, MT, MB = 170, 110, 150               # 여백
W = int(hall_w * S + MX * 2)
H = int((hall_h + neck_d) * S + MT + MB)
img = Image.new("RGB", (W, H), (24, 18, 18))
d = ImageDraw.Draw(img)
def font(size):
    for name in ["malgunbd.ttf", "malgun.ttf"]:
        path = os.path.join(os.environ.get("WINDIR", "C:/Windows"), "Fonts", name)
        if os.path.exists(path): return ImageFont.truetype(path, size)
    return ImageFont.load_default()
F, FS, FB = font(17), font(14), font(22)
def px(x, z): return (MX + (x + half_w) * S, MT + (z + half_h) * S)
def rect(x0, z0, x1, z1, fill=None, outline=None, width=2):
    a, b = px(x0, z0), px(x1, z1)
    d.rectangle([a[0], a[1], b[0], b[1]], fill=fill, outline=outline, width=width)
def text(x, z, s, f=F, fill=(236, 222, 200), anchor="mm"):
    d.text(px(x, z), s, font=f, fill=fill, anchor=anchor)

FLOOR, WALL, LINE, LIGHT, DIM = (90, 65, 53), (48, 34, 31), (154, 123, 103), (211, 164, 123), (150, 130, 118)
# 바닥: 홀과 통로
rect(-half_w, hall_top, half_w, half_h, fill=FLOOR)
rect(-neck_w / 2, -half_h, neck_w / 2, hall_top, fill=FLOOR)
# 타일의 줄눈(2칸마다)
for i in range(int(hall_w / 2) + 1):
    x = -half_w + i * 2
    z0 = -half_h if abs(x) <= neck_w / 2 else hall_top
    d.line([px(x, z0), px(x, half_h)], fill=(74, 53, 44), width=1)
for i in range(int((hall_h + neck_d) / 2) + 1):
    z = -half_h + i * 2
    x0 = neck_w / 2 if z < hall_top else half_w
    d.line([px(-x0, z), px(x0, z)], fill=(74, 53, 44), width=1)
# 통로 양옆의 벽 덩어리
rect(-half_w, -half_h, -neck_w / 2, hall_top, fill=WALL, outline=LINE)
rect(neck_w / 2, -half_h, half_w, hall_top, fill=WALL, outline=LINE)
text((-half_w - neck_w / 2) / 2, (-half_h + hall_top) / 2, "벽", f=F, fill=DIM)
text((half_w + neck_w / 2) / 2, (-half_h + hall_top) / 2, "벽", f=F, fill=DIM)
# 바깥 테두리
d.line([px(-half_w, hall_top), px(-half_w, half_h), px(half_w, half_h), px(half_w, hall_top)], fill=LINE, width=3)
d.line([px(-neck_w / 2, hall_top), px(-neck_w / 2, -half_h), px(neck_w / 2, -half_h), px(neck_w / 2, hall_top)], fill=LINE, width=3)
# 구획 띠
dz = hall_z + lobby["divider"]["z"]
d.line([px(-half_w + 0.6, dz), px(half_w - 0.6, dz)], fill=LINE, width=5)
text(half_w - 4.2, dz - 0.6, "구획 띠", f=FS, fill=DIM)
# 보스 문
rect(-boss["width"] / 2, -half_h - 0.6, boss["width"] / 2, -half_h, fill=(229, 72, 77))
text(0, -half_h - 1.5, "대문 (폭 %g칸, 높이 %g칸. 시작 로비: 탑 1층으로 / 정비소: 보스로)" % (boss["width"], boss["frameHeight"]), f=FB)
text(0, -half_h + 1.0, "화로 ●          ● 화로", f=FS, fill=LIGHT)
# 탑 입구
rect(-gate["w"] / 2, half_h, gate["w"] / 2, half_h + run, fill=(112, 196, 255))
for i in range(1, gate["steps"]):
    z = half_h + i * gate["stepDepth"]
    d.line([px(-gate["w"] / 2, z), px(gate["w"] / 2, z)], fill=(40, 70, 100), width=2)
text(0, half_h + run + 1.0, "닫힌 계단 (장식. %d단, 폭 %g칸)" % (gate["steps"], gate["w"]), f=FB)
# 시설
for key, f in lobby["facilities"].items():
    z = hall_z + f["z"]
    rect(f["x"] - f["w"] / 2, z - f["d"] / 2, f["x"] + f["w"] / 2, z + f["d"] / 2, fill=(131, 94, 77), outline=LIGHT)
    text(f["x"], z - f["d"] / 2 - 0.75, f["name"], f=FB)
    text(f["x"], z + f["d"] / 2 + 0.7, "%g × %g칸" % (f["w"], f["d"]), f=FS, fill=DIM)
dm = lobby["dummy"]
z = hall_z + dm["z"]
rect(dm["x"] - 0.45, z - 0.45, dm["x"] + 0.45, z + 0.45, fill=(138, 144, 153), outline=(255, 255, 255))
text(dm["x"], z - 1.2, "허수아비", f=FB)
text(dm["x"], z + 1.15, "보스 판정", f=FS, fill=DIM)
# 나타나는 자리
for stage, label in [("start", "시작 로비에서 나타나는 자리"), ("after", "정비소에서 나타나는 자리")]:
    sp = lobby["spawn"][stage]
    c = px(sp["x"], hall_z + sp["z"])
    d.ellipse([c[0] - 7, c[1] - 7, c[0] + 7, c[1] + 7], fill=(255, 216, 77))
    d.text((c[0] + 14, c[1]), label, font=FS, fill=(255, 216, 77), anchor="lm")
# 치수선
def dim_h(x0, x1, z, label, off=-18):
    a, b = px(x0, z), px(x1, z)
    y = a[1] + off
    d.line([(a[0], y), (b[0], y)], fill=(236, 222, 200), width=1)
    for xx in (a[0], b[0]): d.line([(xx, y - 6), (xx, y + 6)], fill=(236, 222, 200), width=1)
    d.text(((a[0] + b[0]) / 2, y - 12), label, font=F, fill=(236, 222, 200), anchor="mm")
def dim_v(z0, z1, x, label, off=-22, anchor="rm"):
    a, b = px(x, z0), px(x, z1)
    xx = a[0] + off
    d.line([(xx, a[1]), (xx, b[1])], fill=(236, 222, 200), width=1)
    for yy in (a[1], b[1]): d.line([(xx - 6, yy), (xx + 6, yy)], fill=(236, 222, 200), width=1)
    d.text((xx + (-10 if anchor == "rm" else 10), (a[1] + b[1]) / 2), label, font=F, fill=(236, 222, 200), anchor=anchor)
dim_h(-half_w, half_w, half_h, "홀 가로 %g칸" % hall_w, off=int(run * S) + 78)
dim_v(hall_top, half_h, -half_w, "홀 세로 %g칸" % hall_h)
dim_v(-half_h, hall_top, -half_w, "통로 깊이 %g칸" % neck_d)
dim_h(-neck_w / 2, neck_w / 2, hall_top, "통로 폭 %g칸" % neck_w, off=24 + 22)
left = [f for f in lobby["facilities"].values() if f["x"] < 0]
right = [f for f in lobby["facilities"].values() if f["x"] > 0]
aisle0 = max(f["x"] + f["w"] / 2 for f in left)
aisle1 = min(f["x"] - f["w"] / 2 for f in right)
dim_h(aisle0, aisle1, half_h - 2.0, "좌우 시설 사이 %g칸" % (aisle1 - aisle0), off=0)
dim_v(hall_top, dz, half_w, "위 줄 %g칸" % (dz - hall_top), off=24, anchor="lm")
dim_v(dz, half_h, half_w, "아래 줄 %g칸" % (half_h - dz), off=24, anchor="lm")
d.text((W / 2, 26), "로비 맵 배치도 (위 = 대문, 아래 = 닫힌 계단. 상인과 허수아비는 정비소에만. 눈금 한 칸 = 타일 한 장 = 2칸)", font=FB, fill=(241, 226, 200), anchor="mm")
out = os.path.join(ROOT, "docs", "lobby", "lobby_plan.png")
img.save(out)
print("저장:", os.path.relpath(out, ROOT))
