"""Re-import an exported holdable/glove GLB into an empty scene and prove it: rig report, rest-pose
bounds relative to the origin, and a small filmstrip of one clip played from the file itself.

    bash $SKILL/scripts/bl.sh verify_glb.py -- public/models/holdables/flip_comb.glb draw out.png [view]
"""
import os
import sys

import bpy

import blkit as bk

argv = bk.args()
path, clip, out = argv[0], argv[1], argv[2]
view = argv[3] if len(argv) > 3 else "front"
bk.reset()
bk.import_file(path)
bk.report_rig()
bk.rest_pose(True)
lo, hi = bk.bounds()
print("rest bounds cm: min %s max %s" % ([round(v * 100, 2) for v in lo], [round(v * 100, 2) for v in hi]))
for o in bpy.context.scene.objects:
    if o.type == "EMPTY" and "socket" in o.name:
        print("empty %s at %s cm" % (o.name, [round(v * 100, 2) for v in o.matrix_world.to_translation()]))
bk.rest_pose(False)
if clip != "-":
    bk.set_clip(clip, quiet=True)
    s = bpy.context.scene
    bk.filmstrip(out, count=min(10, s.frame_end - s.frame_start + 1), size=200, view=view, samples=6,
                 label="GLB " + clip, cols=5)
else:
    bk.render_views(os.path.splitext(out)[0], label="GLB " + os.path.basename(path), size=400, samples=8)
