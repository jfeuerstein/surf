"""Proof sheet of the exported rider, rendered from public/models/surfer.glb itself (not the scene).
    bash $SKILL/scripts/bl.sh sheet.py
Writes build/sheet_v2/ (front = facing the rider, side = from the board's tail side, three_quarter, back)."""
import os
import bpy
import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
GLB = os.path.abspath(os.path.join(ROOT, "..", "..", "..", "public", "models", "surfer.glb"))

bk.reset()
objs = bk.import_file(GLB)
arm = bk.armatures()[0]
if arm.animation_data:
    arm.animation_data.action = None
bk.rest_pose(True)
bk.report(limit=4)
views = {"front": (1, 0, 0.08), "side": (0, -1, 0.08), "three_quarter": (1, -0.9, 0.4), "back": (-1, -0.45, 0.35)}
paths = []
for name, v in views.items():
    p = bk.render_views(os.path.join(ROOT, "build", "sheet_v2"), views=[v], size=640, samples=24, prefix=name + "_",
                        label="surfer v2 rest  " + name, sheet_name=None)
    paths.append(next(iter(p.values())))
bk.sheet(paths, os.path.join(ROOT, "build", "sheet_v2", "sheet.png"), cols=4)

# one filmstrip per clip, played from the file
STRIPS = {"ride": ([1, 9, 16, 24, 31, 39, 46, 54], (1, -0.8, 0.35)),
          "carve_toe": ([1, 7, 13, 19, 25, 31], (0.35, -1, 0.15)),
          "carve_heel": ([1, 7, 13, 19, 25, 31], (0.35, -1, 0.15)),
          "tuck": ([1, 5, 9, 13, 17, 21], (0.35, -1, 0.15)),
          "air": ([1, 5, 9, 13, 17, 21], (1, -0.5, 0.25)),
          "land": ([1, 2, 4, 6, 8, 10, 13], (0.35, -1, 0.15)),
          "inspect_hold": ([1, 5, 9, 13, 19, 25, 31], (1, -0.7, 0.45))}
bk.rest_pose(False)
for name, (frames, view) in STRIPS.items():
    bk.filmstrip(os.path.join(ROOT, "build", "strip_%s.png" % name), clip=name, arm=arm, frames=frames, view=view,
                 size=260, samples=10, label=name, cols=len(frames))
