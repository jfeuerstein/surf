"""Export the key for three.js and prove the written file.
    bash $SKILL/scripts/bl.sh build/anim.blend export.py
One mesh `key` (materials Key, Accent), origin at the blade tip, clip `turn` on an NLA track of that name.
Writes public/models/key.glb, reads it back and asserts names, budget, origin and the 90 degree turn."""
import math, os
import bpy
import numpy as np
import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(os.path.join(ROOT, "..", "..", "..", "public", "models", "key.glb"))
MAX_TRIS = 2000

key = bpy.data.objects["key"]
ad = key.animation_data
for t in list(ad.nla_tracks):
    ad.nla_tracks.remove(t)
act = bpy.data.actions["turn"]
tr = ad.nla_tracks.new()
tr.name = "turn"
st = tr.strips.new("turn", int(act.frame_range[0]), act)
if hasattr(st, "action_slot") and st.action_slot is None and len(act.slots):
    st.action_slot = act.slots[0]
tr.mute = True
ad.action = None
key.location, key.rotation_euler, key.scale = (0, 0, 0), (0, 0, 0), (1, 1, 1)
bpy.context.scene.frame_set(1)

os.makedirs(os.path.dirname(OUT), exist_ok=True)
bk.flatten_materials([key])
bk.select([key])
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
                          export_animations=True, export_anim_slide_to_zero=True)

info = bk.file_info(OUT, quiet=False)
assert [m["name"] for m in info["meshes"]] == ["key"], info["meshes"]
assert sorted(info["materials"]) == ["Accent", "Key"], info["materials"]
assert [c["name"] for c in info["clips"]] == ["turn"], info["clips"]
c = info["clips"][0]
assert abs(c["seconds"] - 0.5) < 0.002 and abs(c["start_s"]) < 1e-4, c
assert info["total_tris"] <= MAX_TRIS and os.path.getsize(OUT) < 600 * 1024

g, buf = bk._gltf_json(OUT)
acc, views = g["accessors"], g["bufferViews"]


def read(i, n):
    a = acc[i]
    bv = views[a["bufferView"]]
    return np.frombuffer(buf, dtype="<f4", count=a["count"] * n, offset=bv.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, n)


node = next(n for n in g["nodes"] if n.get("name") == "key")
assert not any(abs(v) > 1e-6 for v in node.get("translation", [0, 0, 0])), node
lo = np.min([acc[p["attributes"]["POSITION"]]["min"] for p in g["meshes"][node["mesh"]]["primitives"]], axis=0)
hi = np.max([acc[p["attributes"]["POSITION"]]["max"] for p in g["meshes"][node["mesh"]]["primitives"]], axis=0)
print("glTF bounds (m): min %s max %s" % (np.round(lo, 4), np.round(hi, 4)))
assert abs(lo[2]) < 1e-4, "blade tip should be the most -Z point at z = 0 (three.js forward)"
an = g["animations"][0]
ch = next(ch for ch in an["channels"] if ch["target"]["path"] == "rotation")
q = read(an["samplers"][ch["sampler"]]["output"], 4)
ang = [2 * math.degrees(math.acos(min(1.0, abs(float(np.dot(q[0], x)))))) for x in q]
print("turn: %d samples, end %.1f deg, max %.1f deg, axis of the end rotation %s"
      % (len(q), ang[-1], max(ang), np.round(q[-1][:3] / max(1e-9, np.linalg.norm(q[-1][:3])), 3)))
assert abs(ang[-1] - 90) < 0.5
print("triangles %d, %.1f kB" % (info["total_tris"], os.path.getsize(OUT) / 1024))
