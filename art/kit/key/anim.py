"""Clip `turn` on the key object: 0.5 s, 90 degrees clockwise about the blade axis (+Y, seen from behind
the bow), with a small counter-turn first and an overshoot that settles. Saves build/anim.blend.
    bash $SKILL/scripts/bl.sh build/model.blend anim.py -- [strip]
The key has no bones (contract: one mesh), so the clip animates the mesh node itself; its origin is the
blade tip on the blade axis, so the turn pivots in place."""
import math, os, sys
import bpy
import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
key = bpy.data.objects["key"]
s = bpy.context.scene
s.render.fps = 30

ad = key.animation_data or key.animation_data_create()
old = bpy.data.actions.get("turn")
if old:
    bpy.data.actions.remove(old)
act = bpy.data.actions.new("turn")
act.use_fake_user = True
ad.action = act
if hasattr(ad, "action_slot") and ad.action_slot is None:
    slots = list(getattr(ad, "action_suitable_slots", []))
    if slots:
        ad.action_slot = slots[0]
for f, deg in ((1, 0), (3, -7), (5, -7), (10, 97), (13, 87.5), (16, 90)):
    bk.key(key, f, rotation=(0, math.radians(deg), 0))
s.frame_start, s.frame_end = 1, 16
print("turn:", act.frame_range[:], "keys", [(round(k.co[0]), round(math.degrees(k.co[1]), 1))
                                            for fc in bk.fcurves(key) if fc.array_index == 1 for k in fc.keyframe_points])
bk.save_blend(os.path.join(ROOT, "build", "anim.blend"))
if "strip" in sys.argv:
    bk.filmstrip(os.path.join(ROOT, "build", "turn_strip.png"), frames=[1, 3, 5, 7, 9, 10, 13, 16], size=300,
                 view=(0.35, -1.0, 0.35), samples=8, label="turn")
