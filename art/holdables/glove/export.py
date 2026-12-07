"""Export the glove: join the rigid parts per material (Glove, Accent), keep the `socket` empty, write
public/models/glove.glb (static, no animations) and read the written file back against the contract.
    bash $SKILL/scripts/bl.sh build/model.blend export.py"""
import os

import bpy

import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(ROOT, "..", "..", "..", "public", "models", "glove.glb"))

meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
groups = {}
for o in meshes:
    mats = {s.material.name for s in o.material_slots if s.material}
    assert len(mats) == 1, (o.name, mats)
    groups.setdefault(mats.pop(), []).append(o)
assert sorted(groups) == ["Accent", "Glove"], sorted(groups)
for mat, objs in groups.items():
    for o in objs:
        bk.apply_modifiers(o)
    ob = bk.join(objs, "glove" if mat == "Glove" else "glove_accent")
    ob.data.name = ob.name
    bk.log("joined %d parts -> %s (%d faces)" % (len(objs), ob.name, len(ob.data.polygons)))
sock = bpy.data.objects["socket"]
assert sock.type == "EMPTY" and sock.parent is None

bk.export_glb(OUT, animations=False)
info = bk.file_info(OUT, quiet=False)
kb = os.path.getsize(OUT) / 1024
g, _ = bk._gltf_json(OUT)
nodes = {n.get("name"): n for n in g.get("nodes", [])}
assert "socket" in nodes, sorted(nodes)
assert "mesh" not in nodes["socket"], "socket must be an empty node"
assert len(info["meshes"]) <= 2, [m["name"] for m in info["meshes"]]
assert info["total_tris"] <= 6000, info["total_tris"]
assert sorted(info["materials"]) == ["Accent", "Glove"], info["materials"]
assert not info["extensions"], ("contract: base colour, metallic, roughness only", info["extensions"])
assert info["images"] == 0, "contract: no image textures"
assert not g.get("animations"), "glove is static"
assert kb < 600, kb
s = nodes["socket"]
bk.log("socket node: translation %s rotation (xyzw) %s" % (s.get("translation", [0, 0, 0]), s.get("rotation", [0, 0, 0, 1])))
bk.log("OK %s: %.1f kB, %d tris, %d meshes %s, materials %s" % (
    os.path.relpath(OUT), kb, info["total_tris"], len(info["meshes"]),
    [(m["name"], m.get("tris")) for m in info["meshes"]], info["materials"]))
