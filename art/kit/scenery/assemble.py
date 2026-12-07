"""Assemble the whole kit (scenery + course pieces) from the part scripts, check every piece against its
parts.json, save build/model.blend (the input of export.py), then render the lineup:
build/lineup.png (two true-scale panels: the scenery with the headland behind, and the course pieces with
the buoy; 1.75 m human figures for scale) and build/overview.png (a three-quarter view of every piece).
    bash $SKILL/scripts/bl.sh assemble.py [-- sheets]     (sheets: also re-render every piece's sheet into
                                                            build/<piece>/sheet.png, course pieces included)"""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shapes as S
import blkit as bk

SCENERY = ["sea_stack_a", "sea_stack_b", "sea_stack_c", "rock_arch", "lighthouse", "headland", "coral_spire",
           "basalt_stack", "buoy"]
COURSE = ["start_pad", "gate_ring", "finish_arch"]
MAX_TRIS = 25000
BUILD = os.path.join(S.SCENERY, "build")


def build_all():
    pieces, issues = {}, []
    for name in SCENERY + COURSE:
        root = S.SCENERY if name in SCENERY else S.COURSE
        mod = S.load_part(os.path.join(root, "parts", name + ".py"))
        ob = mod.build()
        assert ob.name == name, ob.name
        issues += S.check_piece(ob, S.load_spec(root, name))
        pieces[name] = ob
    total = bk.tri_count(list(pieces.values()))
    print("KIT %d pieces, %d tris (budget %d)" % (len(pieces), total, MAX_TRIS))
    if total >= MAX_TRIS:
        issues.append("kit %d tris >= %d" % (total, MAX_TRIS))
    return pieces, issues


# ---------------------------------------------------------------------------------------------- staging (not exported)
def stage(ob):
    ob["bk_stage"] = True
    return ob


def stage_mat(name, color, rough=0.8):
    return bk.material(name, color, "flat", roughness=rough, variation=0)


def human(at, mat):
    """1.75 m figure for scale (stage object)."""
    x, y, z = at
    parts = [bk.box("_h1", (0.14, 0.16, 0.85), (x - 0.11, y, z)), bk.box("_h2", (0.14, 0.16, 0.85), (x + 0.11, y, z)),
             bk.box("_h3", (0.44, 0.24, 0.62), (x, y, z + 0.85)),
             bk.box("_h4", (0.1, 0.12, 0.62), (x - 0.28, y, z + 0.86)), bk.box("_h5", (0.1, 0.12, 0.62), (x + 0.28, y, z + 0.86)),
             bk.sphere("_h6", 0.12, (x, y, z + 1.51), segments=12, rings=8)]
    ob = bk.join(parts)
    ob.name = "_human"
    bk.assign(ob, mat)
    return stage(ob)


def label(text, at, size, mat):
    cu = bpy.data.curves.new("_lbl_" + text, "FONT")
    cu.body = text
    cu.size = size
    cu.align_x = "CENTER"
    ob = bpy.data.objects.new("_lbl_" + text, cu)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = at
    ob.rotation_euler = (math.radians(80), 0, 0)
    ob.data.materials.append(mat)
    return stage(ob)


def sea(size, mat, at=(0, 0, 0)):
    ob = bk.box("_sea", (size, size, 0.02), (at[0], at[1], -0.03))
    bk.assign(ob, mat)
    return stage(ob)


def row(names, pieces, gap, y=0.0):
    x = 0.0
    out = []
    for n in names:
        ob = pieces[n]
        ob.hide_render = False                      # bounds() skips hidden objects
        ob.location = (0, 0, 0)
        bpy.context.view_layer.update()
        lo, hi = bk.bounds([ob])
        ob.location = (x - lo.x, y, ob.location.z)
        out.append((n, x + (hi.x - lo.x) / 2, lo, hi))
        x += (hi.x - lo.x) + gap
    return out, x - gap


def lineup(pieces):
    bk.world("#d4e9ea", 0.9)
    bk.sun(3.2, elevation=38, azimuth=-35)
    sea_m, ink, fig = stage_mat("_Sea", "#2f8c9a", 0.4), stage_mat("_Ink", "#1d2a33"), stage_mat("_Fig", "#111111")
    size = (1600, 620)
    bk.setup_render(size=size)
    for o in pieces.values():
        o.hide_render = True
    shots = []

    # panel 1: scenery at true scale, headland behind
    big = [n for n in SCENERY if n not in ("headland",)]
    placed, width = row(big, pieces, 14.0)
    for n, cx, lo, hi in placed:
        pieces[n].hide_render = False
        label(n, (pieces[n].location.x + (lo.x + hi.x) / 2, lo.y - 8.0, 0.3), 4.5, ink)
    hl = pieces["headland"]
    hl.location = (width / 2, 260.0, 0.0)
    hl.hide_render = False
    label("headland (behind)", (width / 2, 190.0, 1.0), 9.0, ink)
    bx = pieces["buoy"].location.x
    tmp = [sea(2400, sea_m, (width / 2, 100, 0)), human((bx + 3.2, -1.0, 0.0), fig)]
    vis = [pieces[n] for n in big] + [hl]
    bk.camera((0.1, -1.0, 0.32), vis, lens=40, margin=1.02)
    p1 = os.path.join(BUILD, "lineup_scenery.png")
    bk.render(p1, label="scenery kit, true scale (labels below; human 1.75 m beside the buoy)", size=size)
    shots.append(p1)
    for o in vis:
        o.hide_render = True
    bk.delete([o for o in bpy.context.scene.objects if o.get("bk_stage")])

    # panel 2: course pieces + buoy, true scale, with figures
    small = ["start_pad", "gate_ring", "finish_arch", "buoy"]
    placed, width = row(small, pieces, 4.0)
    lifts = {"start_pad": 2.7, "gate_ring": 3.9, "finish_arch": 0.0, "buoy": 0.0}
    for n, cx, lo, hi in placed:
        ob = pieces[n]
        ob.location.z = lifts[n]
        ob.hide_render = False
        label(n, (ob.location.x + (lo.x + hi.x) / 2, min(lo.y, -2.0) - 2.0, 0.1), 0.8, ink)
    pad = pieces["start_pad"]
    arch = pieces["finish_arch"]
    tmp = [sea(400, sea_m, (width / 2, 0, 0)), human((pad.location.x + 0.6, 0.5, 2.7), fig),
           human((arch.location.x - 0.5, -1.0, 0.0), fig), human((pieces["buoy"].location.x + 2.0, -0.5, 0.0), fig)]
    vis = [pieces[n] for n in small]
    bk.camera((0.22, -1.0, 0.3), vis, lens=45, margin=1.06)
    p2 = os.path.join(BUILD, "lineup_course.png")
    bk.render(p2, label="course pieces + buoy, true scale (figures 1.75 m; pad and ring lifted to the sea for the photo)",
              size=size)
    shots.append(p2)
    bk.delete([o for o in bpy.context.scene.objects if o.get("bk_stage")])
    for o in pieces.values():
        o.hide_render = False
        o.location = (0, 0, 0)
    out = bk.sheet(shots, os.path.join(BUILD, "lineup.png"), cols=1, cell=size)
    print("LINEUP", out)


def sheets(pieces):
    paths = []
    for n, ob in pieces.items():
        r = S.sheet(ob, S.SCENERY, n)
        paths.append(r["three_quarter"])
    print("OVERVIEW", bk.sheet(paths, os.path.join(BUILD, "overview.png"), cols=4, cell=(384, 384)))


if __name__ == "__main__":
    bk.reset()
    S.make_mats()
    pieces, issues = build_all()
    print("KIT ISSUES:", issues or "none")
    bk.save_blend(os.path.join(BUILD, "model.blend"))
    if "sheets" in bk.args():
        sheets(pieces)
    lineup(pieces)
