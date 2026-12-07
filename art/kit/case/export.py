"""Export the case for three.js and prove the written file.
    bash $SKILL/scripts/bl.sh build/anim.blend export.py
Joins the parts per material (rigid parts keep 100 % weight on their bone, so one skinned mesh per
material: case_shell, case_trim, case_latch, case_glow), puts each clip on its own NLA track named after
the clip, writes public/models/case.glb, reads the file back and asserts names, budget and motion."""
import math, os, struct
import bpy
import numpy as np
import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(os.path.join(ROOT, "..", "..", "..", "public", "models", "case.glb"))
CLIPS = {"idle": 2.0, "unlock": 0.8, "open": 1.0}
BONES = ["body", "latch_L", "latch_R", "lid"]
MESHES = {"Shell": "case_shell", "Trim": "case_trim", "Latch": "case_latch", "Glow": "case_glow"}
MAX_TRIS = 8000

arm = bpy.data.objects["case_rig"]
bk.rest_pose(True)

# ---- join per material
groups = {}
for o in [o for o in bpy.data.objects if o.type == "MESH"]:
    groups.setdefault(o.data.materials[0].name, []).append(o)
for m, objs in groups.items():
    ob = bk.join(objs)
    ob.name = ob.data.name = MESHES[m]
    bk.apply_transforms(ob, location=True)
    arms = [md for md in ob.modifiers if md.type == "ARMATURE"]
    assert len(arms) == 1 and arms[0].object == arm, ob.modifiers[:]
    for v in ob.data.vertices:  # rigid: every vertex exactly one bone at weight 1
        assert len(v.groups) == 1 and abs(v.groups[0].weight - 1) < 1e-6, (ob.name, v.index)

# ---- one NLA track per clip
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
for pb in arm.pose.bones:
    pb.location, pb.rotation_euler = (0, 0, 0), (0, 0, 0)
arm.data.pose_position = "POSE"
bpy.context.scene.frame_set(1)

before = bk.tri_count()
# bk.export_glb plus slide-to-zero: clips start at t = 0 in the file, so idle loops without a held frame
os.makedirs(os.path.dirname(OUT), exist_ok=True)
objs = [o for o in bpy.context.scene.objects if o.type in ("MESH", "ARMATURE")]
bk.flatten_materials(objs)
bk.select(objs)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
                          export_animations=True, export_anim_slide_to_zero=True)

# ---- read the file back
info = bk.file_info(OUT, quiet=False)
names = sorted(c["name"] for c in info["clips"])
assert names == sorted(CLIPS), names
for c in info["clips"]:
    assert abs(c["seconds"] - CLIPS[c["name"]]) < 0.002 and abs(c["start_s"]) < 1e-4, c
assert sorted(m["name"] for m in info["meshes"]) == sorted(MESHES.values()), info["meshes"]
assert all(m["skinned"] for m in info["meshes"]), info["meshes"]
assert info["bones"] == sorted(BONES), info["bones"]
assert sorted(info["materials"]) == sorted(MESHES), info["materials"]
assert info["total_tris"] <= MAX_TRIS, info["total_tris"]
assert os.path.getsize(OUT) < 600 * 1024
assert info["fps"] == 30, info["fps"]

# motion is really in the file: per clip and node, the largest rotation (deg) and travel (cm)
g, buf = bk._gltf_json(OUT)
acc, views, nodes = g["accessors"], g["bufferViews"], g["nodes"]


def read(i):
    a = acc[i]
    bv = views[a["bufferView"]]
    n = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[a["type"]]
    off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    return np.frombuffer(buf, dtype="<f4", count=a["count"] * n, offset=off).reshape(a["count"], n)


motion = {}
for an in g["animations"]:
    for ch in an["channels"]:
        smp = an["samplers"][ch["sampler"]]
        v = read(smp["output"])
        node, path = nodes[ch["target"]["node"]]["name"], ch["target"]["path"]
        if path == "rotation":
            q0 = v[0]
            ang = max(2 * math.degrees(math.acos(min(1.0, abs(float(np.dot(q0, q)))))) for q in v)
            motion[(an["name"], node, "rot_deg")] = round(ang, 1)
        elif path == "translation":
            motion[(an["name"], node, "move_cm")] = round(float(np.abs(v - v[0]).max()) * 100, 2)
for k in sorted(motion):
    print("  motion %-8s %-8s %-8s %s" % (k + (motion[k],)))
assert motion[("open", "lid", "rot_deg")] > 100
assert motion[("unlock", "latch_L", "rot_deg")] > 110 and motion[("unlock", "latch_R", "rot_deg")] > 110
assert 0.5 < motion[("idle", "body", "move_cm")] < 2
print("triangles %d (scene) / %d (file), %.1f kB, clips %s" % (before, info["total_tris"], os.path.getsize(OUT) / 1024,
      [(c["name"], c["seconds"]) for c in info["clips"]]))
