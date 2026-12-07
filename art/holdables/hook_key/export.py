"""Export the animated hook key for three.js and prove the written file.

    bash "$SKILL/scripts/bl.sh" build/anim.blend export.py

Joins the parts per material (Handle, Blade, Hardware, Accent: one mesh each, every vertex 100 % on its
bone, one Armature modifier), puts every clip on its own NLA track named after the clip, writes
public/models/holdables/hook_key.glb, then reads the file back and asserts clips (draw, idle, inspect,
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

OUT = os.path.join(ROOT, "..", "..", "..", "public", "models", "holdables", "hook_key.glb")

arm = bpy.data.objects["hook_key_rig"]
hk.join_by_material(arm, "hook_key")
hk.export(arm, os.path.normpath(OUT), bones=["grip", "body", "keyring", "charm"])
