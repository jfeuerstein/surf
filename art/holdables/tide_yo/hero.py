"""Hero still of the exported GLB (what the game loads): gold-ish metallic Blade, dark Handle, studio light,
three-quarter view on the yo-yo with the string rising out of frame. Writes build/tide_yo/hero.png.
    bash $SKILL/scripts/bl.sh hero.py
"""
import os

import bpy
from mathutils import Vector

import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
GLB = os.path.normpath(os.path.join(ROOT, "..", "..", "..", "public", "models", "holdables", "tide_yo.glb"))

bk.reset()
new = bk.import_file(GLB)
bk.rest_pose(True)
meshes = [o for o in new if o.type == "MESH"]
look = {"Blade": ("#e0ad4c", 1.0, 0.16), "Handle": ("#15181d", 0.9, 0.34)}
for o in meshes:
    for s in o.material_slots:
        m = s.material
        if m and m.name in look:
            col, met, rough = look[m.name]
            b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
            b.inputs["Base Color"].default_value = bk.rgba(col)
            b.inputs["Metallic"].default_value = met
            b.inputs["Roughness"].default_value = rough
body = [o for o in meshes if not o.name.endswith("accent")]
lo, hi = bk.bounds(body)
c = (lo + hi) / 2
r = (hi - lo).length / 2
bk.studio(body, key=1.1, background="#1b1d22")
bk.setup_render("CYCLES", 640, samples=96, quality="draft")
box = (lo - Vector((0.004, 0.004, 0.004)), hi + Vector((0.004, 0.004, 0.012)))
bk.camera((0.62, -1.0, 0.32), body, lens=85, margin=1.08, box=box)
bk.render(os.path.join(ROOT, "build", "tide_yo", "hero.png"))
