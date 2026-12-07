"""Fin folder holdable: a flipper folding knife whose blade is a raked surf fin. Builds every part at its
parts.json position, rigs it (grip -> blade on the pivot), checks the assembly, renders the sheet and a
closed-pose check, saves build/model.blend.
    bash $SKILL/scripts/bl.sh build.py
Parts are built and checked with the handle centre at z 0; the grip bone head sits 1.0 lower (the middle of
the slim grip zone) and everything is shifted so it is the exported origin. Rest pose = open."""
import json
import math
import os
import sys

import bpy

import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(ROOT))
import holdkit as hk  # noqa: E402

DOC = json.load(open(os.path.join(ROOT, "parts.json")))
SPEC = {p["name"]: p for p in DOC["parts"]}
ROUGH = {"Blade": 0.22, "Accent": 0.28, "Handle": 0.62, "Hardware": 0.25}
PZ = 4.6          # pivot height (build frame: handle centre at z 0)
GRIP_Z = -1.0     # grip bone head: the centre of the slim grip zone, index finger just under the flipper tab
T_BLADE = 0.3


def mat(name):
    s = SPEC[name]
    return bk.material(s["material_name"], s["color"], s["material"], roughness=ROUGH[s["material_name"]], variation=0.03)


def tab_arc():
    c, r = (1.8 * math.cos(math.radians(210)), 1.8 * math.sin(math.radians(210))), 0.3
    return [(c[0] + r * math.cos(math.radians(a)), c[1] + r * math.sin(math.radians(a))) for a in (-95, -125, -155, -185, -212)]


# blade outline control points, blade-local (pivot at 0, 0; open = pointing +z), clockwise from the tip.
# A raked surf fin standing on a straight base line (z 1.3, just clear of the handle head when open):
# 2.35 root chord, convex leading edge (spine, +x) and concave trailing edge (cutting edge, -x) sweeping
# back to the tip; under the base, shoulders step in to the round tang, the choil and the flipper tab.
SPINE = [(-1.22, 7.5), (-0.95, 7.3), (-0.4, 6.7), (0.2, 5.75), (0.7, 4.5), (1.0, 3.2), (1.15, 2.1), (1.2, 1.55)]
BASE_R = [(1.17, 1.32), (0.95, 1.3), (0.73, 1.27), (0.66, 1.0)]
TANG = [(0.95 * math.cos(math.radians(a)), 0.95 * math.sin(math.radians(a))) for a in (40, 15, -15, -40, -65, -90, -110, -128)]
TAB = [(-1.0, -0.95), (-1.33, -1.1)] + tab_arc() + [(-1.42, -0.3), (-1.12, -0.02)]
CHOIL = [(-0.9, 0.45), (-0.68, 1.0), (-0.75, 1.27), (-0.98, 1.3), (-1.2, 1.32)]
TRAIL = [(-1.18, 1.6), (-1.0, 2.3), (-0.82, 3.4), (-0.85, 4.5), (-1.0, 5.6), (-1.15, 6.5), (-1.25, 7.1)]
N_SEG = 6


def blade_outline():
    ctrl = SPINE + BASE_R + TANG + TAB + CHOIL + TRAIL
    pts = hk.spline(ctrl, N_SEG, closed=True)
    k0 = len(SPINE + BASE_R + TANG + TAB + CHOIL)            # first trailing-edge control point
    edge = pts[k0 * N_SEG:(k0 + len(TRAIL) - 1) * N_SEG + 1]  # samples along the cutting edge
    return pts, edge


def blade():
    pts, edge = blade_outline()
    ob = hk.plate("blade", [(x, z + PZ) for x, z in pts], T_BLADE)
    bk.boolean(ob, hk.disc_y("thumb_hole", 0.33, 1.0, (0.1, 0, PZ + 2.6), 28))
    mids = [((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + PZ) for a, b in zip(edge, edge[1:])]

    def on_edge(p, e):
        if abs(abs(p.y) - T_BLADE / 2 * bk.CM) > 1e-6 or abs(e.verts[0].co.y - e.verts[1].co.y) > 1e-7:
            return False
        x, z = p.x / bk.CM, p.z / bk.CM
        return min((x - mx) ** 2 + (z - mz) ** 2 for mx, mz in mids) < 1e-6
    bk.bevel_edges(ob, on_edge, 1.0 * bk.MM, segments=1)    # the edge grind, both faces
    bk.bevel(ob, 0.35 * bk.MM, segments=2)
    bk.assign(ob, mat("blade"))
    return ob


def handle_outline():
    """Curved slim handle: a r 1.25 head on the pivot, the grip zone 1.7-1.9 wide, the butt kicked 0.5 toward
    +x so the closed fin (raked tip on +x when folded) stays inside."""
    top = hk.circle(1.25, (0, PZ), 24, math.radians(-10), math.radians(190))
    left = hk.spline([top[-1], (-1.25, 3.9), (-1.18, 3.0), (-1.1, 2.2), (-0.93, 1.0), (-0.74, 0.0), (-0.52, -1.2),
                      (-0.38, -2.4), (-0.35, -3.6), (-0.35, -4.55)], 6)[1:-1]
    butt = hk.circle(0.85, (0.5, -4.55), 16, math.pi, 2 * math.pi)
    right = hk.spline([(1.35, -4.55), (1.38, -3.4), (1.32, -2.3), (1.12, -1.0), (1.0, 0.2), (1.02, 1.3), (1.12, 2.4),
                       (1.2, 3.6), top[0]], 6)[1:-1]
    return top + left + butt + right


def scale(name, side):
    ob = hk.plate(name, handle_outline(), 0.35, side * 0.375)
    bk.bevel(ob, 0.8 * bk.MM, segments=2)
    bk.apply_modifiers(ob)
    for i, (x, z) in enumerate(((0.45, -3.3), (0.3, -2.0), (0.15, -0.7))):   # slanted wave grooves, 0.08 deep
        cut = bk.box("%s_groove%d" % (name, i), (3.4 * bk.CM, 0.16 * bk.CM, 0.16 * bk.CM), (x * bk.CM, side * 0.55 * bk.CM, (z - 0.08) * bk.CM))
        cut.rotation_euler = (0, math.radians(-24), 0)
        bk.boolean(ob, cut)
    bk.assign(ob, mat(name))
    return ob


def discs(name, r, depth, y, z, bevel_mm, seg=40):
    parts = []
    for side in (-1, 1):
        d = hk.disc_y("%s_%d" % (name, side), r, depth, (0, side * y, z), seg)
        bk.bevel(d, bevel_mm * bk.MM, segments=2)
        bk.apply_modifiers(d)
        parts.append(d)
    ob = bk.join(parts, name)
    bk.assign(ob, mat(name))
    return ob


def screws():
    heads = []
    for side in (-1, 1):
        h = hk.disc_y("pivot_screw_%d" % side, 0.4, 0.1, (0, side * 0.64, PZ), 32)
        bk.bevel(h, 0.3 * bk.MM, segments=2)
        bk.apply_modifiers(h)
        bk.boolean(h, hk.plate("recess", hk.star(0, PZ, ro=0.16, ri=0.09), 0.1, side * 0.69))
        heads.append(h)
        b = hk.disc_y("butt_screw_%d" % side, 0.26, 0.08, (0.5, side * 0.59, -4.55), 24)
        bk.bevel(b, 0.25 * bk.MM, segments=2)
        bk.apply_modifiers(b)
        bk.boolean(b, hk.plate("recess", hk.star(0.5, -4.55, ro=0.1, ri=0.055), 0.08, side * 0.63))
        heads.append(b)
    ob = bk.join(heads, "screws")
    bk.assign(ob, mat("screws"))
    return ob


def spacer():
    outline = [(u / bk.CM + 0.5, v / bk.CM - 4.55) for u, v in bk.pill(1.3 * bk.CM, 0.9 * bk.CM)]
    ob = hk.plate("spacer", outline, 0.4)
    bk.bevel(ob, 0.3 * bk.MM, segments=2)
    bk.assign(ob, mat("spacer"))
    return ob


def rig(parts):
    C = bk.CM
    arm = hk.make_rig("fin_folder_rig", [
        ("grip", (0, 0, GRIP_Z * C), (0, 0, (GRIP_Z + 1.5) * C), None),
        ("blade", (0, 0, PZ * C), (0, 0, (PZ + 1.5) * C), "grip"),
    ])
    hk.bind(parts, arm, {n: SPEC[n]["bone"] for n in parts})
    return arm


if __name__ == "__main__":
    bk.reset()
    pts, _ = blade_outline()
    print("blade outline extent (blade-local cm): x %.3f..%.3f  z %.3f..%.3f" % (
        min(p[0] for p in pts), max(p[0] for p in pts), min(p[1] for p in pts), max(p[1] for p in pts)))
    parts = {"blade": blade(), "scale_front": scale("scale_front", -1), "scale_back": scale("scale_back", 1),
             "washers": discs("washers", 0.62, 0.05, 0.175, PZ, 0.1), "collars": discs("collars", 0.55, 0.04, 0.57, PZ, 0.1),
             "spacer": spacer(), "screws": screws()}
    arm = rig(parts)
    bk.report()
    bk.check_assembly(DOC, ground=False)
    bk.render_views(os.path.join(ROOT, "build", "fin_folder"), label="fin_folder")
    # closed check: blade turned 180 about the pivot must sit inside the handle, tab out of the top
    arm.pose.bones["blade"].rotation_euler = (0, 0, math.pi)
    bpy.context.view_layer.update()
    bk.render_views(os.path.join(ROOT, "build", "fin_folder_closed"), views=("front", "three_quarter"), label="closed")
    arm.pose.bones["blade"].rotation_euler = (0, 0, 0)
    bpy.context.view_layer.update()
    hk.reorigin(arm, "grip")                                  # contract: origin = grip bone head
    bk.save_blend(os.path.join(ROOT, "build", "model.blend"))
