"""Export the three boards to public/models/boards.glb and prove the written file.

    bash $SKILL/scripts/bl.sh build/model.blend export.py

Reads the GLB back (header and binary buffers, no import) and asserts: exactly the meshes board_classic,
board_pin, board_fish at the origin with no node transform; each with the four primitives Deck, Rail,
Bottom, Fin; <= 3000 triangles each; plain materials (no extensions, no images); file < 600 kB; and the
Deck primitive's TEXCOORD_0 spans u 0..1 from the nose (-Z in glTF) to the tail and v 0..1 rail to rail.
Then re-imports the file into an empty scene and checks names, sizes and materials there too.
"""
import json
import os

import bpy
import numpy as np

import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
DOC = json.load(open(os.path.join(ROOT, "parts.json")))
OUT = os.path.abspath(os.path.join(ROOT, "..", "..", "public", "models", "boards.glb"))
NAMES = [p["name"] for p in DOC["parts"]]
MATS = ["Deck", "Rail", "Bottom", "Fin"]
BUDGET = DOC["max_tris"]

boards = [bpy.data.objects[n] for n in NAMES]
for ob in boards:
    assert tuple(ob.location) == (0, 0, 0) and tuple(ob.scale) == (1, 1, 1), ob.name
    assert [s.material.name for s in ob.material_slots] == MATS, ob.name
bk.export_glb(OUT, objs=boards, animations=False)

# ---------------------------------------------------------------- the file itself
info = bk.file_info(OUT, quiet=False)
g, buf = bk._gltf_json(OUT)
CT = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def read(ai):
    a = g["accessors"][ai]
    bv = g["bufferViews"][a["bufferView"]]
    n, c, dt = a["count"], NC[a["type"]], CT[a["componentType"]]
    off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    stride = bv.get("byteStride", 0) or c * np.dtype(dt).itemsize
    raw = np.frombuffer(buf, np.uint8, count=(n - 1) * stride + c * np.dtype(dt).itemsize, offset=off)
    rows = np.lib.stride_tricks.as_strided(raw, shape=(n, c * np.dtype(dt).itemsize), strides=(stride, 1))
    return np.ascontiguousarray(rows).view(dt).reshape(n, c)


size_kb = os.path.getsize(OUT) / 1024
assert sorted(m["name"] for m in info["meshes"]) == sorted(NAMES), info["meshes"]
assert sorted(info["materials"]) == sorted(MATS), info["materials"]
assert not info["extensions"] and info["images"] == 0, (info["extensions"], info["images"])
assert size_kb < 600, size_kb
for m in g["materials"]:
    pbr = m.get("pbrMetallicRoughness", {})
    print("  material %-7s base %s metallic %s roughness %s" % (
        m["name"], [round(c, 3) for c in pbr.get("baseColorFactor", [1, 1, 1, 1])],
        pbr.get("metallicFactor", 1), pbr.get("roughnessFactor", 1)))

report = {}
for node in g["nodes"]:
    if "mesh" not in node:
        continue
    name = node["name"]
    assert not any(k in node for k in ("translation", "rotation", "scale", "matrix")), (name, node)
    mesh = g["meshes"][node["mesh"]]
    prims = {g["materials"][p["material"]]["name"]: p for p in mesh["primitives"]}
    assert sorted(prims) == sorted(MATS), (name, sorted(prims))
    tris = sum(g["accessors"][p["indices"]]["count"] // 3 for p in mesh["primitives"])
    assert tris <= BUDGET, (name, tris)
    lo = np.min([g["accessors"][p["attributes"]["POSITION"]]["min"] for p in mesh["primitives"]], axis=0)
    hi = np.max([g["accessors"][p["attributes"]["POSITION"]]["max"] for p in mesh["primitives"]], axis=0)
    # glTF is +Y up: Blender (x, y, z) -> (x, z, -y). Nose (+Y in Blender) is -Z here.
    body = [p for k, p in prims.items() if k != "Fin"]
    blo = np.min([g["accessors"][p["attributes"]["POSITION"]]["min"] for p in body], axis=0)
    bhi = np.max([g["accessors"][p["attributes"]["POSITION"]]["max"] for p in body], axis=0)
    d = prims["Deck"]
    P, UV = read(d["attributes"]["POSITION"]), read(d["attributes"]["TEXCOORD_0"])
    zr, xr = (P[:, 2] - P[:, 2].min()) / np.ptp(P[:, 2]), (P[:, 0] - P[:, 0].min()) / np.ptp(P[:, 0])
    u_err = float(np.abs(UV[:, 0] - zr).max())             # u should be exactly nose(-Z) -> tail(+Z)
    v_pos, v_neg = float(np.abs(UV[:, 1] - xr).max()), float(np.abs(UV[:, 1] - (1 - xr)).max())
    v_dir = "+X" if v_pos < v_neg else "-X"               # the rail where v = 1
    # the deck must be the top: its normals point up (+Y in glTF)
    Nd = read(d["attributes"]["NORMAL"])
    r = dict(
        tris=tris,
        size_cm=dict(width_x=round(float(hi[0] - lo[0]) * 100, 2), length=round(float(hi[2] - lo[2]) * 100, 2),
                     height_with_fins=round(float(hi[1] - lo[1]) * 100, 2),
                     body_height=round(float(bhi[1] - blo[1]) * 100, 2)),
        nose_z=round(float(lo[2]) * 100, 2), tail_z=round(float(hi[2]) * 100, 2),
        top_y=round(float(hi[1]) * 100, 2), lowest_y=round(float(lo[1]) * 100, 2),
        deck_uv_u=[round(float(UV[:, 0].min()), 4), round(float(UV[:, 0].max()), 4)],
        deck_uv_v=[round(float(UV[:, 1].min()), 4), round(float(UV[:, 1].max()), 4)],
        deck_u_vs_length_maxerr=round(u_err, 5),
        deck_v_vs_width_maxerr=round(min(v_pos, v_neg), 5), deck_v1_rail=v_dir,
        deck_min_normal_y=round(float(Nd[:, 1].min()), 3),
        prim_tris={k: g["accessors"][p["indices"]]["count"] // 3 for k, p in prims.items()},
    )
    report[name] = r
    print("FILE", name, json.dumps(r))
    assert r["deck_uv_u"][0] > -1e-3 and r["deck_uv_u"][1] < 1 + 1e-3 and r["deck_uv_u"][1] - r["deck_uv_u"][0] > 0.999
    assert r["deck_uv_v"][0] > -1e-3 and r["deck_uv_v"][1] < 1 + 1e-3 and r["deck_uv_v"][1] - r["deck_uv_v"][0] > 0.999
    assert u_err < 0.01, ("u is not a planar nose->tail projection", u_err)
    assert min(v_pos, v_neg) < 0.01, ("v is not a planar rail->rail projection", v_pos, v_neg)
    assert r["deck_min_normal_y"] > 0.5, "a deck vertex normal points down"
    assert abs(r["size_cm"]["length"] - [p for p in DOC["parts"] if p["name"] == name][0]["size_cm"][1]) < 0.5

# ---------------------------------------------------------------- re-import into an empty scene
bk.reset()
objs = bk.import_file(OUT)
got = {}
for o in [o for o in objs if o.type == "MESH"]:
    got[o.name] = (bk.size_cm([o]), bk.tri_count([o]), [s.material.name for s in o.material_slots])
    print("  re-import %-14s size %s cm  %d tris  materials %s" % (o.name, *got[o.name]))
assert sorted(got) == sorted(NAMES), sorted(got)
for n, (sz, tris, mats) in got.items():
    assert sorted(mats) == sorted(MATS), (n, mats)
    assert tris <= BUDGET, (n, tris)
with open(os.path.join(ROOT, "build", "export_check.json"), "w") as fh:
    json.dump(dict(file=OUT, kb=round(size_kb, 1), boards=report), fh, indent=1)
print("OK %s  %.1f kB  %s" % (OUT, size_kb, ", ".join("%s %d tris" % (n, report[n]["tris"]) for n in NAMES)))
