"""Export the kit (scenery + course pieces) for three.js and prove the written file.
    bash $SKILL/scripts/bl.sh build/model.blend export.py        (model.blend comes from assemble.py)
Twelve mesh nodes named exactly as the contract, every node at the origin (no translation/rotation/scale),
only the kit's material names. No UVs (no textures in the kit), normals smoothed by angle as built.
Normals are then stored as normalized int8 (KHR_mesh_quantization, which three.js's GLTFLoader decodes
natively): a third less vertex data, positions untouched (float32), no node transforms needed.
Writes public/models/kit.glb, reads it back and asserts names, materials (kit-wide and per piece), origins
(from the accessor bounds, glTF axes: +Y up), the triangle budget and the file size."""
import json
import os
import struct
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shapes as S
import blkit as bk

OUT = os.path.abspath(os.path.join(S.SCENERY, "..", "..", "..", "public", "models", "kit.glb"))
SPECS = {p["name"]: p for root in (S.SCENERY, S.COURSE) for p in json.load(open(os.path.join(root, "parts.json")))["parts"]}
SCENERY = [n for n in json.load(open(os.path.join(S.SCENERY, "parts.json")))["parts"]]
NAMES = list(SPECS)
MAX_TRIS = 25000
MAX_BYTES = 500 * 1024

objs = [bpy.data.objects[n] for n in NAMES]
for o in objs:
    assert o.type == "MESH" and o.location.length < 1e-9 and o.parent is None and not o.modifiers, o.name
    for s in o.material_slots:
        assert s.material and s.material.name in S.ALLOWED, (o.name, s.material and s.material.name)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bk.flatten_materials(objs)
bk.select(objs)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
                          export_animations=False, export_texcoords=False, export_normals=True, export_tangents=False,
                          export_vertex_color="NONE", export_materials="EXPORT", export_image_format="NONE")



def quantize_normals(path):
    """Rewrite every NORMAL accessor as normalized BYTE VEC3 (byteStride 4, as the spec requires) and compact
    the binary chunk. Adds KHR_mesh_quantization to extensionsUsed and extensionsRequired."""
    data = open(path, "rb").read()
    magic, _, _ = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67
    jl, _ = struct.unpack_from("<II", data, 12)
    js = json.loads(data[20:20 + jl])
    bl, _ = struct.unpack_from("<II", data, 20 + jl)
    blob = data[28 + jl:28 + jl + bl]
    views, accs = js["bufferViews"], js["accessors"]
    normals = {p["attributes"]["NORMAL"] for m in js["meshes"] for p in m["primitives"] if "NORMAL" in p["attributes"]}
    content = {}
    for i, v in enumerate(views):
        content[i] = blob[v.get("byteOffset", 0):v.get("byteOffset", 0) + v["byteLength"]]
    for ai in sorted(normals):
        a = accs[ai]
        assert a["componentType"] == 5126 and a["type"] == "VEC3", a
        v = views[a["bufferView"]]
        stride = v.get("byteStride", 12)
        raw = np.frombuffer(content[a["bufferView"]], np.uint8)
        f = np.ndarray((a["count"], 3), np.float32, raw.tobytes(), a.get("byteOffset", 0), (stride, 4))
        f = f / np.maximum(np.linalg.norm(f, axis=1, keepdims=True), 1e-12)
        q = np.zeros((a["count"], 4), np.int8)
        q[:, :3] = np.clip(np.round(f * 127.0), -127, 127).astype(np.int8)
        views.append({"buffer": 0, "byteLength": q.nbytes, "byteStride": 4, "target": 34962})
        content[len(views) - 1] = q.tobytes()
        a.update(bufferView=len(views) - 1, componentType=5120, normalized=True)
        a.pop("byteOffset", None)
        a.pop("min", None)
        a.pop("max", None)
    used = sorted({a["bufferView"] for a in accs if "bufferView" in a} | {im["bufferView"] for im in js.get("images", []) if "bufferView" in im})
    remap, out = {}, bytearray()
    new_views = []
    for old in used:
        while len(out) % 4:
            out.append(0)
        v = dict(views[old])
        v["byteOffset"] = len(out)
        v["byteLength"] = len(content[old])
        out += content[old]
        remap[old] = len(new_views)
        new_views.append(v)
    while len(out) % 4:
        out.append(0)
    for a in accs:
        if "bufferView" in a:
            a["bufferView"] = remap[a["bufferView"]]
    for im in js.get("images", []):
        if "bufferView" in im:
            im["bufferView"] = remap[im["bufferView"]]
    js["bufferViews"] = new_views
    js["buffers"] = [{"byteLength": len(out)}]
    for k in ("extensionsUsed", "extensionsRequired"):
        js[k] = sorted(set(js.get(k, [])) | {"KHR_mesh_quantization"})
    jb = json.dumps(js, separators=(",", ":")).encode()
    jb += b" " * (-len(jb) % 4)
    total = 12 + 8 + len(jb) + 8 + len(out)
    with open(path, "wb") as fh:
        fh.write(struct.pack("<III", 0x46546C67, 2, total))
        fh.write(struct.pack("<II", len(jb), 0x4E4F534A) + jb)
        fh.write(struct.pack("<II", len(out), 0x004E4942) + bytes(out))
    return len(normals)


before = os.path.getsize(OUT)
nq = quantize_normals(OUT)
print("normals quantized: %d accessors, %.1f kB -> %.1f kB" % (nq, before / 1024, os.path.getsize(OUT) / 1024))

# ---------------------------------------------------------------------------------------------- read it back
size = os.path.getsize(OUT)
info = bk.file_info(OUT, quiet=False)
names = sorted(m["name"] for m in info["meshes"])
assert names == sorted(NAMES), ("meshes", names)
assert set(info["materials"]) <= set(S.ALLOWED), ("materials", info["materials"])
assert not info["clips"], info["clips"]
assert info["total_tris"] < MAX_TRIS, ("tris", info["total_tris"])
assert size < MAX_BYTES, ("bytes", size)

g, _ = bk._gltf_json(OUT)
acc = g["accessors"]
mats = [m["name"] for m in g["materials"]]
assert not g.get("images") and not g.get("textures"), "no textures in the kit"
assert "KHR_mesh_quantization" in g.get("extensionsRequired", []), "int8 normals need the extension declared"
seen = set()
print("\n  %-13s %6s  %-26s %-16s %s" % ("piece", "tris", "size x y z (m, glTF Y up)", "y range", "materials"))
for n in g["nodes"]:
    if "mesh" not in n:
        continue
    name = n["name"]
    seen.add(name)
    assert not any(abs(v) > 1e-6 for v in n.get("translation", [0, 0, 0])) and "rotation" not in n and "scale" not in n, n
    prims = g["meshes"][n["mesh"]]["primitives"]
    for p in prims:
        assert "TEXCOORD_0" not in p["attributes"] and "NORMAL" in p["attributes"], (name, list(p["attributes"]))
        na = acc[p["attributes"]["NORMAL"]]
        assert na["componentType"] == 5120 and na.get("normalized") and g["bufferViews"][na["bufferView"]]["byteStride"] == 4, na
    lo = np.min([acc[p["attributes"]["POSITION"]]["min"] for p in prims], axis=0)
    hi = np.max([acc[p["attributes"]["POSITION"]]["max"] for p in prims], axis=0)
    used = sorted({mats[p["material"]] for p in prims})
    spec = SPECS[name]
    assert used == sorted(spec["materials"]), (name, used, spec["materials"])
    tris = next(m["tris"] for m in info["meshes"] if m["name"] == name)
    print("  %-13s %6d  %-26s %6.2f..%-7.2f %s" % (name, tris, " x ".join("%.1f" % v for v in hi - lo), lo[1], hi[1], used))
    c = (lo + hi) / 2
    if name in ("start_pad",):
        assert abs(lo[1] + 2.7) < 0.15 and abs(lo[0] + 3) < 1e-3 and abs(hi[0] - 3) < 1e-3, "top-centre origin, 6 m deck"
    elif name == "gate_ring":
        assert np.allclose(lo, -hi, atol=0.05), "ring centre origin (the 5-sided rope is 2 cm off-symmetric)"
        assert abs((hi[0] - lo[0]) - 7.6) < 0.1 and hi[2] - lo[2] < 1.0, "7 m lifebuoy (7.6 m with rope), ring axis = Y"
    elif name == "finish_arch":
        assert abs(lo[1]) < 1e-3 and abs(c[0]) < 0.05, "base centre origin"
    else:                                              # scenery: base centre on sea level
        assert lo[1] < 0 < hi[1] and lo[1] > -5.5, (name, "origin on sea level, a little rock/foam below")
        assert abs(c[0]) < 0.12 * (hi[0] - lo[0]) and abs(c[2]) < 0.12 * (hi[2] - lo[2]) + 0.5, (name, "base centre", c)
assert seen == set(NAMES), seen ^ set(NAMES)
print("\nKIT OK: %d meshes, %d tris (< %d), %.1f kB (< %d kB), materials %s" % (
    len(info["meshes"]), info["total_tris"], MAX_TRIS, size / 1024, MAX_BYTES // 1024, sorted(info["materials"])))
