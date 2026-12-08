"""Tide Yo holdable: a premium organic-shape metal yo-yo on its string. Builds every part at its parts.json
position, rigs it (grip -> string, grip -> yoyo), checks the assembly, renders the sheet, saves
build/model.blend.
    bash $SKILL/scripts/bl.sh build.py
Origin = the slipknot at the string's finger end = grip bone head. Rest pose = held: the string hangs
straight down the glove's grip channel and the yo-yo (axle along y, faces toward -y / +y) hangs 8.8 below,
just under the fist. The string lengthens by the string bone's local y scale; the yo-yo bone (a sibling,
same rest frame) translates down the same line, so the string always ends at the axle."""
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(ROOT))
import holdkit as hk  # noqa: E402

DOC = json.load(open(os.path.join(ROOT, "parts.json")))
SPEC = {p["name"]: p for p in DOC["parts"]}
ROUGH = {"Blade": 0.2, "Accent": 0.75, "Handle": 0.38, "Hardware": 0.22}
CM = bk.CM

L0 = 8.8              # string length in the held pose: knot (origin) to axle
YC = (0.0, 0.0, -L0)  # yo-yo centre
R_RIM = 2.8
R_CAP = 2.28
N_CREST = 5           # wave crests per face
TWIST = 0.45          # crest swirl across the ring, in crest periods (outer end trails the spin)


def mat(name):
    s = SPEC[name]
    return bk.material(s["material_name"], s["color"], s["material"], roughness=ROUGH[s["material_name"]], variation=0.03)


def mirror_y(ob):
    """Mirror a mesh object through the x-z plane (the yo-yo's mid plane) and fix the normals."""
    me = ob.data
    for v in me.vertices:
        v.co.y = -v.co.y
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    me.update()
    return ob


# ------------------------------------------------------------------------------------------------ body
def half_profile():
    """Closed (r, dy) loop of the +y body half, cm: gap wall with the pad recess, the organic flare of the
    catch zone, the thick rounded weight rim, the face lip and the cup socket the face cap sits in."""
    flare = hk.spline([(1.25, 0.22), (1.6, 0.29), (2.0, 0.49), (2.35, 0.77), (2.6, 0.97), (2.72, 1.07)], 2)
    rim = [(2.785, 1.17), (2.8, 1.3)]
    lip = [(2.8, 1.72), (2.785, 1.9), (2.72, 2.04), (2.6, 2.145), (2.46, 2.2), (2.36, 2.19), (2.31, 2.13)]
    return ([(0.17, 0.22), (0.72, 0.22), (0.72, 0.375), (1.12, 0.375), (1.12, 0.22)] + flare + rim + lip
            + [(2.30, 2.05), (2.30, 1.45), (0.17, 1.45)])


def half(name, side):
    ob = hk.lathe_y(name, half_profile(), (YC[0], YC[1], YC[2]), steps=56)
    if side < 0:
        mirror_y(ob)
    bk.smooth(ob, 35)
    bk.assign(ob, mat(name))
    return ob


# ------------------------------------------------------------------------------------------------ face cap
CAP_RINGS = [  # (r, base dy) of the top surface: domed hub, rounded shoulder, dish floor, cup wall
    (0.0, 2.0), (0.3, 1.985), (0.55, 1.95), (0.64, 1.905), (0.74, 1.775), (0.84, 1.66),
    (0.96, 1.6), (1.12, 1.602), (1.30, 1.609), (1.48, 1.622), (1.64, 1.638), (1.76, 1.652), (1.86, 1.665),
    (1.98, 1.72), (2.12, 1.86), (2.22, 1.99), (2.28, 2.06)]
RING0, RING1 = 0.96, 1.86
U_SAMPLES = [0.0, 0.035, 0.07, 0.1, 0.15, 0.22, 0.30, 0.39, 0.48, 0.57, 0.66, 0.75, 0.84, 0.92]
CREST_H = 0.24


def smoothstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def crest(u):
    """Height 0..1 across one crest period: a steep breaking face (u 0 to 0.1, leading in the spin
    direction) up to a sharp lip, then a long back easing down into the trough."""
    if u <= 0.1:
        return u / 0.1
    return (1 - (u - 0.1) / 0.9) ** 2.2


def ring_window(r):
    return smoothstep(RING0, 1.1, r) * (1 - smoothstep(1.72, RING1, r))


def cap(name, side):
    """Face cap: a solid disc whose top is a polar grid. The grid is sheared along the swirl so the crest
    lips and troughs run along grid lines (crisp, no stair-stepping)."""
    bm = bmesh.new()
    cx, cz = YC[0], YC[2]
    period = 2 * math.pi / N_CREST

    def P(r, a, dy):
        return bm.verts.new(((cx + r * math.cos(a)) * CM, dy * CM, (cz + r * math.sin(a)) * CM))

    na = N_CREST * len(U_SAMPLES)
    centre = P(0.0, 0.0, CAP_RINGS[0][1])
    rings = []
    for r, base in CAP_RINGS[1:]:
        t = min(1.0, max(0.0, (r - RING0) / (RING1 - RING0)))
        ring = []
        for j in range(na):
            p, k = divmod(j, len(U_SAMPLES))
            u = U_SAMPLES[k]
            a = period * (p + u + TWIST * t)
            ring.append(P(r, a, base + CREST_H * ring_window(r) * crest(u)))
        rings.append(ring)
    bottom = [P(R_CAP, period * (j // len(U_SAMPLES) + U_SAMPLES[j % len(U_SAMPLES)] + TWIST), 1.45) for j in range(na)]
    for j in range(na):
        bm.faces.new((centre, rings[0][j], rings[0][(j + 1) % na]))
    for A, B in zip(rings, rings[1:]):
        for j in range(na):
            k = (j + 1) % na
            bm.faces.new((A[j], B[j], B[k], A[k]))
    O = rings[-1]
    for j in range(na):
        k = (j + 1) % na
        bm.faces.new((O[j], bottom[j], bottom[k], O[k]))
    bm.faces.new(bottom[::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = bk.new_object(name, bm)
    if side < 0:
        mirror_y(ob)
    bk.smooth(ob, 35)
    bk.assign(ob, mat(name))
    return ob


# ------------------------------------------------------------------------------------------------ hardware
def bearing():
    prof = [(0.17, -0.2), (0.31, -0.2), (0.33, -0.16), (0.485, -0.16), (0.505, -0.2), (0.615, -0.2), (0.635, -0.18),
            (0.635, 0.18), (0.615, 0.2), (0.505, 0.2), (0.485, 0.16), (0.33, 0.16), (0.31, 0.2), (0.17, 0.2)]
    ob = hk.lathe_y("bearing", prof, YC, steps=32)
    bk.assign(ob, mat("bearing"))
    return ob


def axle():
    ob = hk.disc_y("axle", 0.15, 2.88, YC, 16)
    bk.smooth(ob, 35)
    bk.assign(ob, mat("axle"))
    return ob


def pads():
    prof = [(0.74, 0.225), (1.10, 0.225), (1.10, 0.375), (0.74, 0.375)]
    rings = []
    for side in (1, -1):
        o = hk.lathe_y("pads_%d" % side, prof, YC, steps=40)
        if side < 0:
            mirror_y(o)
        rings.append(o)
    ob = bk.join(rings, "pads")
    bk.assign(ob, mat("pads"))
    return ob


def hexagon(cx, cz, r):
    return [(cx + r * math.cos(math.pi / 6 + i * math.pi / 3), cz + r * math.sin(math.pi / 6 + i * math.pi / 3)) for i in range(6)]


def screws():
    heads = []
    for side in (1, -1):
        h = hk.disc_y("screw_%d" % side, 0.28, 0.12, (YC[0], side * 2.045, YC[2]), 24)
        bk.bevel(h, 0.25 * bk.MM, segments=2)
        bk.apply_modifiers(h)
        bk.boolean(h, hk.plate("hex_cut", hexagon(YC[0], YC[2], 0.125), 0.12, side * 2.105))
        heads.append(h)
    ob = bk.join(heads, "screws")
    bk.smooth(ob, 35)
    bk.flat_faces(ob)
    bk.assign(ob, mat("screws"))
    return ob


# ------------------------------------------------------------------------------------------------ string
def tube(name, path_cm, r_cm, sides=8, closed=True, normal_axis=(0, 1, 0)):
    """Tube of wire radius r along a path [(x, y, z)] cm lying in a plane with normal `normal_axis`."""
    bm = bmesh.new()
    n = len(path_cm)
    P = [Vector(p) for p in path_cm]
    N = Vector(normal_axis)
    rings = []
    for i in range(n):
        a = P[(i - 1) % n] if (closed or i > 0) else P[i]
        b = P[(i + 1) % n] if (closed or i < n - 1) else P[i]
        t = (b - a).normalized()
        side = t.cross(N).normalized()
        ring = []
        for k in range(sides):
            ang = 2 * math.pi * k / sides
            q = P[i] + (side * math.cos(ang) + N * math.sin(ang)) * r_cm
            ring.append(bm.verts.new(q * CM))
        rings.append(ring)
    segs = n if closed else n - 1
    for i in range(segs):
        A, B = rings[i], rings[(i + 1) % n]
        for k in range(sides):
            m = (k + 1) % sides
            bm.faces.new((A[k], A[m], B[m], B[k]))
    if not closed:
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bk.new_object(name, bm)


def string():
    ob = bk.cylinder("string", 0.1 * CM, L0 * CM, base=(0, 0, -L0 * CM), segments=8)
    bk.smooth(ob, 60)
    bk.assign(ob, mat("string"))
    return ob


def knot():
    """Slipknot: two wraps round the top of the string and a teardrop finger loop in the x-z plane."""
    wraps = [hk.torus("wrap_%d" % i, 0.18, 0.075, (0, 0, z), "Z", 16, 6) for i, z in enumerate((0.0, 0.13))]
    loop_pts = hk.spline([(0.0, 0.16), (0.30, 0.42), (0.58, 0.85), (0.56, 1.22), (0.30, 1.43), (0.0, 1.47),
                          (-0.30, 1.43), (-0.56, 1.22), (-0.58, 0.85), (-0.30, 0.42)], 3, closed=True)
    loop = tube("loop", [(x, 0.0, z) for x, z in loop_pts], 0.08, 6)
    bk.smooth(loop, 60)
    ob = bk.join(wraps + [loop], "knot")
    bk.assign(ob, mat("knot"))
    return ob


# ------------------------------------------------------------------------------------------------ rig
def rig(parts):
    arm = hk.make_rig("tide_yo_rig", [
        ("grip", (0, 0, 0), (0, 0, 1.5 * CM), None),
        ("string", (0, 0, 0), (0, 0, -L0 * CM), "grip"),
        ("yoyo", (0, 0, -L0 * CM), (0, 0, (-L0 - 2.0) * CM), "grip"),
    ])
    arm.pose.bones["yoyo"].rotation_mode = "ZYX"   # spin about its own axle first, then any tilt
    for name, ob in parts.items():                 # shading is set per part above; no weighted normals on lathes
        bk.apply_modifiers(ob)
        bk.attach_rigid(ob, arm, SPEC[name]["bone"])
    return arm


def check_frames(arm):
    """The anim math assumes string and yoyo share one rest frame: x = world x, y = down, z = world +y."""
    for b in ("string", "yoyo"):
        m = arm.data.bones[b].matrix_local.to_3x3()
        cols = [tuple(round(m[r][c], 4) for r in range(3)) for c in range(3)]
        print("bone %-6s local x %s  y %s  z %s" % (b, *cols))
        assert cols == [(1, 0, 0), (0, 0, -1), (0, 1, 0)], cols


if __name__ == "__main__":
    bk.reset()
    parts = {"half_back": half("half_back", 1), "half_front": half("half_front", -1),
             "cap_back": cap("cap_back", 1), "cap_front": cap("cap_front", -1),
             "bearing": bearing(), "axle": axle(), "pads": pads(), "screws": screws(),
             "string": string(), "knot": knot()}
    arm = rig(parts)
    check_frames(arm)
    bk.report()
    bk.check_assembly(DOC, ground=False)
    bk.render_views(os.path.join(ROOT, "build", "tide_yo"), label="tide_yo")
    hk.reorigin(arm, "grip")                                  # contract: origin = grip bone head (already there)
    bk.save_blend(os.path.join(ROOT, "build", "model.blend"))
