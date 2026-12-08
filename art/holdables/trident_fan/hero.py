"""3/4 hero render of the exported trident fan GLB with a gold-ish metallic Blade and a dark Handle, to
judge desirability. Writes build/trident_fan/hero.png (640 px).
    bash $SKILL/scripts/bl.sh hero.py -- [glb_or_blend] [out.png] [view x,y,z] [size]
Default input: public/models/holdables/trident_fan.glb."""
import os

import bpy
from mathutils import Vector

import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
argv = bk.args()
src = argv[0] if argv else os.path.normpath(os.path.join(ROOT, "..", "..", "..", "public", "models", "holdables", "trident_fan.glb"))
out = argv[1] if len(argv) > 1 else os.path.join(ROOT, "build", "trident_fan", "hero.png")
view = tuple(float(v) for v in argv[2].split(",")) if len(argv) > 2 else (0.75, -1.0, 0.35)
size = int(argv[3]) if len(argv) > 3 else 640

if src.endswith(".blend"):
    bk.open_blend(src)
else:
    bk.reset()
    bk.import_file(src)
bk.rest_pose(True)
bpy.context.view_layer.update()


def principled(name):
    m = bpy.data.materials.get(name)
    return next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED") if m else None


for name, col, metal, rough in (("Blade", "#e2b75a", 1.0, 0.18), ("Handle", "#1b1d22", 0.0, 0.5)):
    b = principled(name)
    if b is None:
        continue
    for link in list(b.inputs["Base Color"].links) + list(b.inputs["Roughness"].links):
        b.id_data.links.remove(link)
    b.inputs["Base Color"].default_value = bk.rgba(col)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough

objs = bk.geometry()
bk.studio(objs, key=1.6, background="#2a2c31")
bk.setup_render("CYCLES", size, samples=48, look="AgX")
try:
    bpy.context.scene.view_settings.look = "AgX - Medium High Contrast"
except TypeError:
    pass
cam = bk.camera(view, objs, lens=70, margin=1.08)
bk.render(out)
print("hero", out)
