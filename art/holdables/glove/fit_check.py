"""Fit check: attach each exported holdable GLB at the glove's `socket` (identity local transform, the way
the game parents gltf.scene to the socket node) and count triangle overlaps between holdable and glove in
the rest pose. Renders build/fit/<name>.png.
    bash $SKILL/scripts/bl.sh build/model.blend fit_check.py -- flip_comb fin_folder hook_key
"""
import os

import bpy
from mathutils import Matrix
from mathutils.bvhtree import BVHTree

import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
PUB = os.path.normpath(os.path.join(ROOT, "..", "..", "..", "public", "models", "holdables"))
glove = [o for o in bpy.context.scene.objects if o.type == "MESH"]
sock = bpy.data.objects["socket"]
deps = bpy.context.evaluated_depsgraph_get()


def tree(objs):
    deps = bpy.context.evaluated_depsgraph_get()
    verts, polys = [], []
    for o in objs:
        ev = o.evaluated_get(deps)
        me = ev.to_mesh()
        off = len(verts)
        verts += [o.matrix_world @ v.co for v in me.vertices]
        polys += [[off + i for i in p.vertices] for p in me.polygons]
        ev.to_mesh_clear()
    return BVHTree.FromPolygons(verts, polys)


gt = tree(glove)
for name in bk.args():
    new = bk.import_file(os.path.join(PUB, name + ".glb"))
    roots = [o for o in new if o.parent is None]
    for r in roots:
        r.parent = sock
        r.matrix_parent_inverse = Matrix.Identity(4)
        r.matrix_basis = Matrix.Identity(4)
    bk.rest_pose(True)
    bpy.context.view_layer.update()
    meshes = [o for o in new if o.type == "MESH"]
    hits = gt.overlap(tree(meshes))
    print("%-10s %4d overlapping triangle pairs with the glove" % (name, len(hits)))
    bk.render_views(os.path.join(ROOT, "build", "fit"), views=("three_quarter", "top", (-0.8, -1.0, 0.5)),
                    prefix=name + "_", sheet_name="sheet.png", size=400, samples=8, label=name)
    bk.delete(new)
