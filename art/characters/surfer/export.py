"""Export the surfer for three.js and prove the written file.
    bash "$SKILL/scripts/bl.sh" build/anim.blend export.py
Pipeline: body.py (rig + mesh -> build/model.blend), anim.py (clips -> build/anim.blend), export.py,
then sheet.py (proof renders from the written GLB).
Each clip goes on its own NLA track named after it, so the GLB holds one animation per clip under
exactly that name. Writes public/models/surfer.glb, then reads the file back and asserts clips, bones,
materials, mesh count, triangle budget, file size and the socket_R axis."""
import json, os, struct
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(ROOT, "..", "..", ".."))
OUT = os.path.join(REPO, "public", "models", "surfer.glb")
CLIPS = {"ride": 2.0, "carve_toe": 1.0, "carve_heel": 1.0, "tuck": 0.667, "air": 0.667, "land": 0.4, "inspect_hold": 1.0}
BONES = ["root", "hips", "spine", "chest", "neck", "head"] + \
        [b + s for s in ("_L", "_R") for b in ("upperarm", "forearm", "hand", "thigh", "shin", "foot")] + ["socket_R"]
MATERIALS = ["Suit", "Accent", "Helmet", "Visor", "Glove", "Boot"]

arm = bpy.data.objects["surfer_rig"]
ad = arm.animation_data or arm.animation_data_create()
for t in list(ad.nla_tracks):
    ad.nla_tracks.remove(t)
for name in CLIPS:
    act = bpy.data.actions[name]
    tr = ad.nla_tracks.new()
    tr.name = name
    st = tr.strips.new(name, int(act.frame_range[0]), act)
    if hasattr(st, "action_slot") and st.action_slot is None and len(act.slots):
        st.action_slot = act.slots[0]
    tr.mute = True
ad.action = None
# POSE, not REST: the exporter samples the armature as it is displayed, and in REST every clip came out
# as two keys of the rest pose (v1 shipped like that). The socket axis below reads bone data, so it
# does not need the rest display.
arm.data.pose_position = "POSE"
bpy.context.scene.frame_set(1)
thumb_rest = (arm.data.bones["socket_R"].tail_local - arm.data.bones["socket_R"].head_local).normalized()
palm_rest = arm.data.bones["socket_R"].head_local.copy()

before = bk.tri_count()
bk.export_glb(OUT)

info = bk.file_info(OUT, quiet=False)
kb = os.path.getsize(OUT) / 1024
names = sorted(c["name"] for c in info["clips"])
assert names == sorted(CLIPS), names
for c in info["clips"]:
    assert abs(c["seconds"] - CLIPS[c["name"]]) < 0.02, c
    assert abs(c["start_s"] - 1 / 30) < 1e-3, c          # frame 1, as the other assets in this repo
assert sorted(info["bones"]) == sorted(BONES), sorted(set(BONES) ^ set(info["bones"]))
assert sorted(info["materials"]) == sorted(MATERIALS), info["materials"]
assert len(info["meshes"]) <= 6 and all(m["skinned"] for m in info["meshes"]), info["meshes"]
assert info["total_tris"] <= 14000, info["total_tris"]
assert info["fps"] in (30, 30.0, None), info["fps"]
assert kb < 600, kb


# socket_R as three.js will see it: world matrix of the node at rest, glTF axes (y up)
def gltf_json(path):
    with open(path, "rb") as f:
        f.read(12)
        n, _ = struct.unpack("<II", f.read(8))
        return json.loads(f.read(n))


g = gltf_json(OUT)
nodes = g["nodes"]
parent = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}


def local(n):
    t = Matrix.Translation(n.get("translation", (0, 0, 0)))
    x, y, z, w = n.get("rotation", (0, 0, 0, 1))
    s = n.get("scale", (1, 1, 1))
    return t @ Quaternion((w, x, y, z)).to_matrix().to_4x4() @ Matrix.Diagonal((*s, 1))


def world(i):
    m = local(nodes[i])
    while i in parent:
        i = parent[i]
        m = local(nodes[i]) @ m
    return m


si = next(i for i, n in enumerate(nodes) if n.get("name") == "socket_R")
W = world(si)
to_gltf = lambda v: Vector((v.x, v.z, -v.y))
y_axis = (W.to_3x3() @ Vector((0, 1, 0))).normalized()
want = to_gltf(thumb_rest)
err_deg = y_axis.angle(want) * 57.2958
pos_err = (W.translation - to_gltf(palm_rest)).length * 100
print("socket_R in the file: +Y = (%.3f, %.3f, %.3f), thumb (%.3f, %.3f, %.3f): %.2f deg apart; palm %.2f cm off"
      % (*y_axis, *want, err_deg, pos_err))
assert err_deg < 0.5 and pos_err < 0.1

# every clip must really move: keys on every frame and a visible change somewhere in the rig
def accessor(i):
    a = g["accessors"][i]
    v = g["bufferViews"][a["bufferView"]]
    n = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[a["type"]]
    return np.frombuffer(BIN, np.float32, a["count"] * n, v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, n)


with open(OUT, "rb") as f:
    raw = f.read()
jl = struct.unpack("<I", raw[12:16])[0]
BIN = raw[20 + jl + 8:]
for an in g["animations"]:
    keys, motion = 0, 0.0
    for ch in an["channels"]:
        smp = an["samplers"][ch["sampler"]]
        t, v = accessor(smp["input"]), accessor(smp["output"])
        keys = max(keys, len(t))
        if ch["target"]["path"] == "rotation":     # turn away from the bone's rest rotation
            r0 = np.array(nodes[ch["target"]["node"]].get("rotation", (0, 0, 0, 1)), np.float32)
            motion = max(motion, float(np.degrees(2 * np.arccos(np.clip(np.abs(v @ r0), 0, 1))).max()))
    want = round(CLIPS[an["name"]] * 30) + 1
    print("clip %-13s %3d keys, largest bone turn from rest %.1f deg" % (an["name"], keys, motion))
    assert keys >= want and motion > 3.0, an["name"]
print("clips in file:", [(c["name"], c["seconds"]) for c in info["clips"]])
print("bones in file (%d):" % len(info["bones"]), info["bones"])
print("meshes:", [(m["name"], m["tris"]) for m in info["meshes"]])
print("triangles %d (scene %d), %.1f kB" % (info["total_tris"], before, kb))
