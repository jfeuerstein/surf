"""Export the course kit for three.js and prove the written file.
    bash $SKILL/scripts/bl.sh build/model.blend export.py
Seven mesh nodes named exactly as the contract, every node at the origin (no translation), materials
Frame, Trim, Glow, Rock, Crystal. Writes public/models/kit.glb, reads it back, asserts names, budgets,
materials per piece and each piece's origin (from the accessor bounds, in glTF axes: +Y up)."""
import json, os
import bpy
import numpy as np
import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(os.path.join(ROOT, "..", "..", "..", "public", "models", "kit.glb"))
DOC = json.load(open(os.path.join(ROOT, "parts.json")))
NAMES = [p["name"] for p in DOC["parts"]]
MAX_TRIS = DOC["max_tris_per_piece"]

objs = [bpy.data.objects[n] for n in NAMES]
for o in objs:
    assert o.location.length < 1e-9 and o.parent is None and not o.modifiers, o.name
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bk.flatten_materials(objs)
bk.select(objs)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
                          export_animations=False)

info = bk.file_info(OUT, quiet=False)
assert sorted(m["name"] for m in info["meshes"]) == sorted(NAMES), info["meshes"]
for m in info["meshes"]:
    assert m["tris"] <= MAX_TRIS, m
assert sorted(info["materials"]) == ["Crystal", "Frame", "Glow", "Rock", "Trim"], info["materials"]
assert not info["clips"] and os.path.getsize(OUT) < 600 * 1024

g, _ = bk._gltf_json(OUT)
acc = g["accessors"]
mats = [m["name"] for m in g["materials"]]
for n in g["nodes"]:
    if "mesh" not in n:
        continue
    assert not any(abs(v) > 1e-6 for v in n.get("translation", [0, 0, 0])) and "rotation" not in n and "scale" not in n, n
    prims = g["meshes"][n["mesh"]]["primitives"]
    lo = np.min([acc[p["attributes"]["POSITION"]]["min"] for p in prims], axis=0)
    hi = np.max([acc[p["attributes"]["POSITION"]]["max"] for p in prims], axis=0)
    used = sorted(mats[p["material"]] for p in prims)
    spec = next(p for p in DOC["parts"] if p["name"] == n["name"])
    assert used == sorted(spec["materials"]), (n["name"], used)
    tris = next(m["tris"] for m in info["meshes"] if m["name"] == n["name"])
    print("  %-12s %5d tris  size %-22s  y %.2f..%.2f m  materials %s" % (
        n["name"], tris, str(list(np.round(hi - lo, 2))), lo[1], hi[1], used))
    if n["name"] in ("finish_arch", "prop_beacon", "prop_spire"):
        assert abs(lo[1]) < 1e-3, "base centre origin: lowest point at y = 0"
    if n["name"] == "start_pad":
        assert abs(lo[1] + 0.6) < 1e-3, "top centre origin: 0.6 m slab below y = 0"
    if n["name"] == "prop_rock":
        assert abs(hi[1]) < 1e-3, "top centre origin: flat top at y = 0"
    if n["name"] in ("gate_ring", "portal_ring"):
        assert np.allclose(lo[:2], -hi[:2], atol=1e-3), "ring centre origin"
print("%d meshes, %d tris total, %.1f kB" % (len(info["meshes"]), info["total_tris"], os.path.getsize(OUT) / 1024))
