# ─────────────────────────────────────────────
# 시험용 막대 인형을 만듭니다(게임 코드가 아닙니다. 2026-11-29. G-1단계)
#
#   npm run testrig
#   (= blender --background --python tools/blender/make_test_rig.py -- public/models/test_rig.glb public/textures/palette.png tools/blender/palette_cells.json)
#
# 게임 쪽의 모델 파이프라인(뼈대 있는 메시, 한 파일의 여러 동작, 팔레트 텍스처, 손 뼈에 붙인 무기)이 동작하는지 보려는 확인용입니다.
# 진짜 검사 모델이 아닙니다. 개발자 모드의 "시험 모델"로 켜고 끕니다.
#
# 진짜 모델이 지켜야 할 것을 이 인형이 그대로 지킵니다(docs/ART_DIRECTION.md의 "G. 아트 기준"):
#   - 원점은 발밑 가운데, 키 1.9칸(1칸 = Blender의 1m), 얼굴은 -Y(게임에서는 +Z = 캐릭터의 앞)
#   - 재질 하나, 텍스처는 팔레트 한 장. 면의 UV는 팔레트 칸의 한가운데 한 점
#   - 무기는 몸과 다른 물체이고 오른손 뼈(hand.R)에 붙입니다
#   - 동작의 이름: idle, attack (이 인형은 둘뿐. 진짜 캐릭터는 idle, run, attack, roll, hit)
#   - 30fps. attack은 11프레임(0.367초): 검사의 공격 간격 0.38초(11.4프레임)에 가장 가까운 정수 프레임.
#     검사의 공격은 누르는 즉시 판정이라(docs/COMBAT_SPEC.md) 0프레임이 이미 "검이 닿은 자세"입니다
# ─────────────────────────────────────────────
import bpy
import json
import math
import sys

argv = sys.argv[sys.argv.index("--") + 1:]
OUT, PALETTE, CELLS = argv[0], argv[1], argv[2]

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30

with open(CELLS, encoding="utf-8") as f:
    palette = json.load(f)
GRID = palette["grid"]


def cell_uv(source):
    """설정의 이름(from)으로 팔레트의 칸을 찾아 그 한가운데의 UV를 돌려줍니다(Blender의 UV: 왼쪽 아래가 0, 0)."""
    for cell in palette["cells"]:
        if cell["from"] == source:
            return ((cell["col"] + 0.5) / GRID, 1 - (cell["row"] + 0.5) / GRID)
    raise SystemExit("팔레트에 없는 색: " + source)


UV_BODY = cell_uv("colors.player")              # 몸: 캐릭터의 임시 노랑(밝은 면)
UV_LIMB = cell_uv("colors.player × 0.7")        # 팔다리: 같은 색의 어두운 면
UV_BLADE = cell_uv("player.js의 코 / HUD --ink")  # 검: 중립 회백(팔레트에 쇠의 색이 아직 없습니다)

# ── 뼈대 ──
arm_data = bpy.data.armatures.new("rig")
arm = bpy.data.objects.new("rig", arm_data)
scene.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
arm.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")

# 이름: (머리 쪽 점, 꼬리 쪽 점, 부모). 왼쪽이 +X, 앞이 -Y, 위가 +Z
BONES = [
    ("hips", (0, 0, 0.95), (0, 0, 1.10), None),
    ("spine", (0, 0, 1.10), (0, 0, 1.42), "hips"),
    ("head", (0, 0, 1.42), (0, 0, 1.90), "spine"),
]
for side, sx in ((".L", 1), (".R", -1)):
    BONES += [
        ("upper_arm" + side, (0.33 * sx, 0, 1.38), (0.33 * sx, 0, 1.08), "spine"),
        ("forearm" + side, (0.33 * sx, 0, 1.08), (0.33 * sx, 0, 0.80), "upper_arm" + side),
        ("hand" + side, (0.33 * sx, 0, 0.80), (0.33 * sx, 0, 0.68), "forearm" + side),
        ("thigh" + side, (0.13 * sx, 0, 0.95), (0.13 * sx, 0, 0.52), "hips"),
        ("shin" + side, (0.13 * sx, 0, 0.52), (0.13 * sx, 0, 0.10), "thigh" + side),
        ("foot" + side, (0.13 * sx, 0, 0.10), (0.13 * sx, -0.18, 0.02), "shin" + side),
    ]
for name, head, tail, parent in BONES:
    bone = arm_data.edit_bones.new(name)
    bone.head = head
    bone.tail = tail
    bone.roll = 0
    if parent:
        bone.parent = arm_data.edit_bones[parent]
bpy.ops.object.mode_set(mode="OBJECT")

# ── 몸: 뼈마다 상자 하나. 한 메시로 모으고 꼭짓점마다 뼈 하나에 무게 1(딱딱한 인형) ──
# (가운데 x, y, z), (가로, 깊이, 높이), 뼈, UV
PARTS = [
    ((0, 0, 1.66), (0.56, 0.52, 0.50), "head", UV_BODY),      # 큰 머리(2 ~ 3등신)
    ((0, 0, 1.26), (0.50, 0.32, 0.32), "spine", UV_BODY),
    ((0, 0, 1.03), (0.44, 0.30, 0.16), "hips", UV_LIMB),
]
for sx in (1, -1):
    s = ".L" if sx > 0 else ".R"
    PARTS += [
        ((0.33 * sx, 0, 1.23), (0.15, 0.15, 0.30), "upper_arm" + s, UV_LIMB),
        ((0.33 * sx, 0, 0.94), (0.14, 0.14, 0.28), "forearm" + s, UV_LIMB),
        ((0.33 * sx, 0, 0.74), (0.16, 0.16, 0.13), "hand" + s, UV_BODY),
        ((0.13 * sx, 0, 0.735), (0.18, 0.18, 0.43), "thigh" + s, UV_LIMB),
        ((0.13 * sx, 0, 0.31), (0.16, 0.16, 0.42), "shin" + s, UV_LIMB),
        ((0.13 * sx, -0.07, 0.05), (0.18, 0.32, 0.10), "foot" + s, UV_BODY),
    ]

# 상자의 여섯 면(바깥에서 볼 때 반시계 방향)
BOX_FACES = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]


def box_mesh(name, parts):
    verts, faces, face_uv, vert_bone = [], [], [], []
    for (cx, cy, cz), (w, d, h), bone, uv in parts:
        base = len(verts)
        for dx in (-1, 1):
            for dy in (-1, 1):
                for dz in (-1, 1):
                    verts.append((cx + dx * w / 2, cy + dy * d / 2, cz + dz * h / 2))
                    vert_bone.append(bone)
        for face in BOX_FACES:
            faces.append(tuple(base + i for i in face))
            face_uv.append(uv)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    layer = mesh.uv_layers.new(name="UVMap")
    for poly in mesh.polygons:
        for loop in poly.loop_indices:
            layer.data[loop].uv = face_uv[poly.index]
    return mesh, vert_bone


# 재질 하나: 팔레트 그림을 기본색으로. 금속 아님, 거칠기 0.5(게임의 캐릭터 재질과 같은 값)
image = bpy.data.images.load(PALETTE)
material = bpy.data.materials.new("palette")
material.use_nodes = True
nodes = material.node_tree.nodes
bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
tex = nodes.new("ShaderNodeTexImage")
tex.image = image
tex.interpolation = "Closest"
material.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
bsdf.inputs["Metallic"].default_value = 0
bsdf.inputs["Roughness"].default_value = 0.5

body_mesh, body_bones = box_mesh("body", PARTS)
body_mesh.materials.append(material)
body = bpy.data.objects.new("body", body_mesh)
scene.collection.objects.link(body)
for name, _, _, _ in BONES:
    body.vertex_groups.new(name=name)
for index, bone in enumerate(body_bones):
    body.vertex_groups[bone].add([index], 1.0, "REPLACE")
body.parent = arm
modifier = body.modifiers.new("Armature", "ARMATURE")
modifier.object = arm

# ── 검: 몸과 다른 물체. 오른손 뼈에 붙입니다(손과 무기가 한 메시로 녹아 붙으면 안 됩니다) ──
# 길이 2.1칸 = 공격 거리 2.6 - 몸 반지름 0.5(docs/COMBAT_SPEC.md의 모델 크기 기준). 서 있는 자세에서 손에서 앞(-Y)으로 뻗습니다
HAND = (-0.33, 0, 0.74)
sword_mesh, _ = box_mesh("sword", [
    ((HAND[0], -1.05 - 0.10, HAND[2]), (0.10, 2.10, 0.05), "", UV_BLADE),   # 날
    ((HAND[0], -0.10, HAND[2]), (0.34, 0.06, 0.08), "", UV_LIMB),           # 코등이
])
sword_mesh.materials.append(material)
sword = bpy.data.objects.new("sword", sword_mesh)
scene.collection.objects.link(sword)
bpy.context.view_layer.update()
world = sword.matrix_world.copy()
sword.parent = arm
sword.parent_type = "BONE"
sword.parent_bone = "hand.R"
bpy.context.view_layer.update()
sword.matrix_world = world   # 붙인 뒤에도 만든 자리에 그대로 있게(뼈 기준의 자리로 다시 계산됩니다)

# ── 동작 ──
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="POSE")
pose = arm.pose.bones
for bone in pose:
    bone.rotation_mode = "XYZ"
arm.animation_data_create()


from mathutils import Euler, Matrix, Vector


def key(frame, turns, drop=0.0):
    """frame에 자세 하나를 적습니다.
    turns: 뼈 이름 → (x, y, z)도. 뼈의 축이 아니라 몸 기준의 축으로 돌립니다(부모를 따라간 자리에서 그 뼈의 뿌리를 중심으로):
           x = 좌우 축(-면 아래로 내린 팔다리가 앞으로 올라갑니다), y = 앞뒤 축, z = 세로 축(-면 오른쪽으로 몸을 틉니다)
    drop:  엉덩이를 내리는 높이(칸). 없는 뼈는 부모를 따라가기만 합니다."""
    for bone in pose:   # 부모가 먼저 오게 만들었습니다(BONES의 차례)
        rest = bone.bone.matrix_local
        base = bone.parent.matrix @ bone.parent.bone.matrix_local.inverted() @ rest if bone.parent else rest.copy()
        head = base.to_translation()
        if bone.name == "hips":
            head = head + Vector((0, 0, -drop))
            base = Matrix.Translation(Vector((0, 0, -drop))) @ base
        x, y, z = turns.get(bone.name, (0, 0, 0))
        turn = Euler((math.radians(x), math.radians(y), math.radians(z)), "XYZ").to_matrix().to_4x4()
        bone.matrix = Matrix.Translation(head) @ turn @ Matrix.Translation(-head) @ base
        bpy.context.view_layer.update()
    for bone in pose:
        bone.keyframe_insert("rotation_euler", frame=frame)
        bone.keyframe_insert("location", frame=frame)


def new_action(name):
    action = bpy.data.actions.new(name)
    arm.animation_data.action = action
    # Blender 4.4부터 동작은 "칸(slot)"을 통해 물체에 이어집니다. 없으면 하나 만들어 잇습니다
    if hasattr(action, "slots") and len(action.slots) == 0:
        slot = action.slots.new(id_type="OBJECT", name=arm.name)
        arm.animation_data.action_slot = slot
    return action


# 서기(1초. 처음과 끝이 같아 되풀이됩니다): 숨 쉬듯 몸이 조금 내려갔다 올라오고 팔이 살짝 벌어집니다
REST = {"upper_arm.L": (0, -6, 0), "upper_arm.R": (0, 6, 0)}
BREATH = {"upper_arm.L": (0, -10, 0), "upper_arm.R": (0, 10, 0), "spine": (-3, 0, 0), "head": (3, 0, 0)}
idle = new_action("idle")
key(0, REST)
key(15, BREATH, 0.03)
key(30, REST)

# 공격(11프레임 = 0.367초): 오른쪽에서 왼쪽으로 가로 베기. 자세 넷
#   0  닿은 자세: 팔을 앞으로 뻗고(손목을 되돌려 검이 앞을 보게) 몸은 오른쪽으로 틀어진 채. 검사의 공격은 누르는 즉시 판정이라 0프레임이 이미 벤 자세입니다
#   3  다 휘두름: 몸이 왼쪽까지 돌아갑니다(검이 부채꼴을 쓸고 지나간 끝)
#   7  거두는 중 → 11 서기
attack = new_action("attack")
key(0, {"spine": (-6, 0, -34), "upper_arm.R": (-84, 0, 0), "hand.R": (84, 0, 0), "upper_arm.L": (24, -14, 0), "thigh.L": (-18, 0, 0), "thigh.R": (14, 0, 0)}, 0.05)
key(3, {"spine": (-8, 0, 36), "upper_arm.R": (-88, 0, 0), "hand.R": (88, 0, 0), "upper_arm.L": (30, -18, 0), "thigh.L": (-22, 0, 0), "thigh.R": (16, 0, 0)}, 0.07)
key(7, {"spine": (-4, 0, 16), "upper_arm.R": (-44, 0, 0), "hand.R": (44, 0, 0), "upper_arm.L": (12, -10, 0), "thigh.L": (-8, 0, 0), "thigh.R": (6, 0, 0)}, 0.03)
key(11, REST)
bpy.ops.object.mode_set(mode="OBJECT")

# 동작마다 NLA 트랙 하나에 올립니다: 내보낼 때 트랙 하나가 동작(clip) 하나가 되고 트랙의 이름이 동작의 이름이 됩니다
arm.animation_data.action = None
for action in (idle, attack):
    track = arm.animation_data.nla_tracks.new()
    track.name = action.name
    strip = track.strips.new(action.name, 0, action)
    strip.name = action.name
    if hasattr(strip, "action_slot") and strip.action_slot is None and len(action.slots) > 0:
        strip.action_slot = action.slots[0]

scene.frame_start = 0
scene.frame_end = 30
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    export_yup=True,
    export_animations=True,
    export_animation_mode="NLA_TRACKS",
    export_force_sampling=True,
    export_skins=True,
    export_apply=False,
)
print("만들었습니다:", OUT)
