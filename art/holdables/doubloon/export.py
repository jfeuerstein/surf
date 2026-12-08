"""Export the animated doubloon for three.js and prove the written file.

    bash "$SKILL/scripts/bl.sh" build/anim.blend export.py

Joins the parts per material (Handle, Blade, Hardware, Accent: one mesh each, every vertex 100 % on its
bone, one Armature modifier), puts every clip on its own NLA track named after the clip, writes
public/models/holdables/doubloon.glb, then reads the file back and asserts clips (draw, idle, inspect,
inspect_rare), at most 4 meshes, the triangle budget, the material names and the file size.
Do not save the .blend afterwards (the export flattens materials).
"""
import os
import sys

import bpy

import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(ROOT))
import holdkit as hk  # noqa: E402

OUT = os.path.join(ROOT, "..", "..", "..", "public", "models", "holdables", "doubloon.glb")

arm = bpy.data.objects["doubloon_rig"]
hk.join_by_material(arm, "doubloon")
info = hk.export(arm, os.path.normpath(OUT), bones=["grip", "coin"])
lo, hi = bk.bounds([o for o in bpy.context.scene.objects if o.type == "MESH"])
print("rest bounds cm: x %.2f..%.2f  y %.2f..%.2f  z %.2f..%.2f" % (lo.x * 100, hi.x * 100, lo.y * 100, hi.y * 100, lo.z * 100, hi.z * 100))
