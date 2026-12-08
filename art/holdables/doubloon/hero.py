"""3/4 hero shot of the exported GLB (not the build scene) with a gold Blade and a dark Handle, to judge
desirability: build/doubloon/hero.png (640 px).
    bash $SKILL/scripts/bl.sh hero.py
"""
import os

import bpy

import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
GLB = os.path.normpath(os.path.join(ROOT, "..", "..", "..", "public", "models", "holdables", "doubloon.glb"))
LOOK = {"Blade": ("#e3b553", 1.0, 0.22), "Handle": ("#2b2622", 0.85, 0.34)}

bk.reset()
objs = bk.import_file(GLB)
bk.rest_pose(True)
meshes = [o for o in objs if o.type == "MESH"]
for m in bpy.data.materials:
    if m.name in LOOK and m.node_tree:
        col, met, rough = LOOK[m.name]
        b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        b.inputs["Base Color"].default_value = bk.rgba(col)
        b.inputs["Metallic"].default_value = met
        b.inputs["Roughness"].default_value = rough
bk.studio(meshes, background="#1d1f24")
bk.world("#8a8f99", 0.35)
bk.setup_render("CYCLES", 640, samples=96, quality="draft")
bk.camera((0.62, -1.0, 0.32), meshes, lens=85, margin=1.18)
bk.render(os.path.join(ROOT, "build", "doubloon", "hero.png"))
