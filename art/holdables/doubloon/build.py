"""Doubloon holdable: a big chunky treasure coin (5.6 x 0.55 cm) with a reeded edge, raised lips, a red
enamel band set with polished beads, a woodblock wave over a low sun on the front and a compass rose with a
set stone on the back. Builds every part at its parts.json position, rigs it (grip -> coin), checks the
assembly, renders the sheet, saves build/model.blend.
    bash $SKILL/scripts/bl.sh build.py
Parts are built with the coin centre at the origin; the grip bone head (the glove's grip-channel centre,
3.85 under the coin's lower rim, which sits cradled between thumb tip and index finger) is then shifted to
the origin (contract). Rest pose = held upright, faces toward -y (wave) and +y (compass)."""
import json
import math
import os
import sys

import bmesh
import bpy

import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(ROOT))
sys.path.insert(0, ROOT)
import holdkit as hk  # noqa: E402
import emblem as E  # noqa: E402

DOC = json.load(open(os.path.join(ROOT, "parts.json")))
SPEC = {p["name"]: p for p in DOC["parts"]}
ROUGH = {"Blade": 0.24, "Accent": 0.22, "Handle": 0.38, "Hardware": 0.16}
CM = bk.CM
GRIP = (0.89, 0.0, -6.65)  # grip bone head in the build frame (coin centre at the origin)

FIELD = 0.20            # |y| of the coin faces
ENAMEL = 0.225
LIP = 0.275
R_CORE, R_OUT, REED_DEPTH, REEDS = 2.40, 2.80, 0.025, 120
ART = 1.06              # emblem.py draws inside r 1.80; the field here is r 1.92 (border ring 1.92-2.02)
R_BORDER = (1.92, 2.02)
R_BEADS, N_BEADS, BEAD_R = 2.19, 24, 0.085
ROUND = ("beads",)      # parts shaded fully smooth (the rest: smooth by 35 degrees plus flat faces)
# relief wall profiles: (inset from the outline, height above the field), base embedded in the field
RELIEF = [(0.0, -0.015), (0.012, 0.045), (0.035, 0.07)]
RELIEF_SEA = [(0.0, -0.015), (0.012, 0.04), (0.032, 0.06)]
RELIEF_SUN = [(0.0, -0.015), (0.010, 0.033), (0.022, 0.05)]


def mat(name):
    s = SPEC[name]
    return bk.material(s["material_name"], s["color"], s["material"], roughness=ROUGH[s["material_name"]], variation=0.03)


def orient(bm, faces, want_y):
    """Make a consistently wound group of faces face +y (want_y > 0) or -y, judged on the first face."""
    f = faces[-1]
    f.normal_update()
    if f.normal.y * want_y < 0:
        bmesh.ops.reverse_faces(bm, faces=faces)


def relief(name, shapes, profile, side):
    """Raised artwork on a face: every shape becomes rings (outline inset per profile row, lifted off the
    field) joined by wall quads and capped on top. side -1 = front (-y), +1 = back. Open at the bottom,
    which sits 0.15 mm inside the field."""
    bm = bmesh.new()
    for s in shapes:
        rings = [[bm.verts.new((x * ART * CM, side * (FIELD + h) * CM, z * ART * CM)) for x, z in s.outline(d / ART)]
                 for d, h in profile]
        n = len(rings[0])
        faces = []
        for A, B in zip(rings, rings[1:]):
            for j in range(n):
                k = (j + 1) % n
                faces.append(bm.faces.new((A[j], A[k], B[k], B[j])))
        top = rings[-1]
        for f in s.cap_faces():
            faces.append(bm.faces.new([top[i] for i in f]))
        orient(bm, faces, side)
    return bk.new_object(name, bm)


def lathe(name, profile, steps, side=0, angles=None, rmod=None):
    """Surface of revolution about the coin axis (y). profile: open list of (r, y) cm; angles: one angle
    per step (radians, default even); rmod(step, j) -> radius change for profile point j at that step
    (the reeding). Winding: the face normal is (profile direction) x (direction of increasing angle), so a
    profile that walks outward on the front (-y) face, or inward on the back (+y) face, faces outward."""
    bm = bmesh.new()
    angles = angles or [2 * math.pi * i / steps for i in range(steps)]
    rings = []
    for i, a in enumerate(angles):
        ring = []
        for j, (r, y) in enumerate(profile):
            rr = r + (rmod(i, j) if rmod else 0.0)
            ring.append(bm.verts.new((rr * math.cos(a) * CM, y * CM, rr * math.sin(a) * CM)))
        rings.append(ring)
    n = len(profile)
    for i in range(len(rings)):
        A, B = rings[i], rings[(i + 1) % len(rings)]
        for j in range(n - 1):
            bm.faces.new((A[j], A[j + 1], B[j + 1], B[j]))
    return bk.new_object(name, bm)


def core():
    ob = hk.disc_y("core", R_CORE, 2 * FIELD, (0, 0, 0), 96)
    bk.assign(ob, mat("core"))
    return ob


def rim():
    """Both lips and the reeded edge in one lathe: 120 reeds (1.47 mm pitch), a sharp ridge and a V groove
    0.25 mm deep each (two flat facets per reed that catch the light as fine lines). Only the two edge
    points carry the reeding, so the reeds run out into the chamfers."""
    prof = [(2.36, -ENAMEL), (2.41, -0.262), (2.46, -LIP), (2.70, -LIP), (R_OUT, -0.215),
            (R_OUT, 0.215), (2.70, LIP), (2.46, LIP), (2.41, 0.262), (2.36, ENAMEL)]
    fr = (0.0, 0.5)
    pitch = 2 * math.pi / REEDS
    angles = [pitch * (k + f) for k in range(REEDS) for f in fr]

    def rmod(i, j):
        return -REED_DEPTH if (j in (4, 5) and i % 2 == 1) else 0.0
    ob = lathe("rim", prof, len(angles), angles=angles, rmod=rmod)
    bk.assign(ob, mat("rim"))
    return ob


def rings_both(name, prof_front, steps):
    """The same ring on both faces (profile given for the front, mirrored to the back)."""
    a = lathe(name + "_f", prof_front, steps)
    b = lathe(name + "_b", [(r, -y) for r, y in prof_front][::-1], steps)
    ob = bk.join([a, b], name)
    return ob


def border():
    a, c = R_BORDER
    ob = rings_both("border", [(a, -0.185), (a + 0.018, -0.24), (c - 0.018, -0.24), (c, -0.185)], 72)
    bk.assign(ob, mat("border"))
    return ob


def enamel():
    ob = rings_both("enamel", [(R_BORDER[1] - 0.015, -ENAMEL), (2.37, -ENAMEL)], 96)
    bk.assign(ob, mat("enamel"))
    return ob


def dome(bm, cx, cz, side, base_y, r=0.075, h=0.05, seg=8):
    """Low faceted dome standing on y = side * base_y (cm), axis along y."""
    def ring(rr, y):
        return [bm.verts.new(((cx + rr * math.cos(2 * math.pi * k / seg)) * CM, side * y * CM,
                              (cz + rr * math.sin(2 * math.pi * k / seg)) * CM)) for k in range(seg)]
    r0 = ring(r, base_y - 0.01)
    r1 = ring(r * 0.78, base_y + h * 0.7)
    pole = bm.verts.new((cx * CM, side * (base_y + h) * CM, cz * CM))
    faces = []
    for k in range(seg):
        m = (k + 1) % seg
        faces.append(bm.faces.new((r0[k], r0[m], r1[m], r1[k])))
        faces.append(bm.faces.new((r1[k], r1[m], pole)))
    orient(bm, faces, side)


def beads():
    bm = bmesh.new()
    for side in (-1, 1):
        for k in range(N_BEADS):
            a = math.pi / 2 + 2 * math.pi * k / N_BEADS
            dome(bm, R_BEADS * math.cos(a), R_BEADS * math.sin(a), side, ENAMEL, r=BEAD_R, h=LIP - ENAMEL)
    ob = bk.new_object("beads", bm)
    bk.assign(ob, mat("beads"))
    return ob


def front():
    F = E.all_front()
    out = {}
    for name, prof in (("wave", RELIEF), ("sun", RELIEF_SUN), ("sun_disc", RELIEF_SUN), ("sea", RELIEF_SEA)):
        ob = relief(name, F[name], prof, -1)
        bk.assign(ob, mat(name))
        out[name] = ob
    return out


def rose():
    """Eight two-tone points: each is two facets meeting on a ridge that rises toward the centre; the
    facet on the left of the point (seen from its tip) is light (Blade), the other dark (Handle), like a
    drawn compass rose. Over a thin ring. Returns (light part with the ring, dark part)."""
    bms = {"light": bmesh.new(), "dark": bmesh.new()}
    base = -0.015
    for tip, cl, cr, card in E.rose_points():
        hc, ht, he = (0.095, 0.012, 0.004) if card else (0.07, 0.01, 0.004)
        sc = lambda p: (p[0] * ART, p[1] * ART)
        C, TIP, CL, CR = (0.0, 0.0), sc(tip), sc(cl), sc(cr)
        for key, tri in (("light", [(C, hc), (CL, he), (TIP, ht)]), ("dark", [(C, hc), (TIP, ht), (CR, he)])):
            bm = bms[key]
            T = [bm.verts.new((p[0] * CM, (FIELD + h) * CM, p[1] * CM)) for p, h in tri]
            B = [bm.verts.new((p[0] * CM, (FIELD + base) * CM, p[1] * CM)) for p, h in tri]
            faces = [bm.faces.new(T)]
            for j in range(3):
                k = (j + 1) % 3
                faces.append(bm.faces.new((B[j], B[k], T[k], T[j])))
            orient(bm, faces[::-1], 1)          # judged on the facet
    light = bk.new_object("rose_points", bms["light"])
    dark = bk.new_object("rose_dark", bms["dark"])
    r0, r1 = E.ROSE_RING[0] * ART, E.ROSE_RING[1] * ART
    ring = lathe("rose_ring", [(r1, FIELD - 0.015), (r1 - 0.012, FIELD + 0.04), (r0 + 0.012, FIELD + 0.04), (r0, FIELD - 0.015)], 72)
    ob = bk.join([light, ring], "rose")
    bk.assign(ob, mat("rose"))
    bk.assign(dark, mat("rose_dark"))
    return ob, dark


def bezel():
    prof = [(0.31, FIELD - 0.01), (0.31, 0.255), (0.29, LIP), (0.215, LIP), (0.20, 0.258), (0.20, FIELD - 0.01)]
    ob = lathe("bezel", prof, 32)
    bk.assign(ob, mat("bezel"))
    return ob


def stone():
    bm = bmesh.new()
    seg = 16
    prof = [(0.205, 0.235), (0.195, 0.265), (0.165, 0.284), (0.11, 0.296)]
    rings = [[bm.verts.new((r * math.cos(2 * math.pi * k / seg + 0.13) * CM, y * CM, r * math.sin(2 * math.pi * k / seg + 0.13) * CM))
              for k in range(seg)] for r, y in prof]
    pole = bm.verts.new((0, 0.300 * CM, 0))
    faces = []
    for A, B in zip(rings, rings[1:]):
        for k in range(seg):
            m = (k + 1) % seg
            faces.append(bm.faces.new((A[k], A[m], B[m], B[k])))
    for k in range(seg):
        faces.append(bm.faces.new((rings[-1][k], rings[-1][(k + 1) % seg], pole)))
    orient(bm, faces, 1)
    ob = bk.new_object("stone", bm)
    bk.assign(ob, mat("stone"))
    return ob


def rig(parts):
    arm = hk.make_rig("doubloon_rig", [
        ("grip", (GRIP[0] * CM, 0, GRIP[2] * CM), (GRIP[0] * CM, 0, (GRIP[2] + 1.5) * CM), None),
        ("coin", (0, 0, 0), (0, 0, 1.5 * CM), "grip"),
    ])
    soft = {n: parts[n] for n in ROUND if n in parts}
    hk.bind({n: o for n, o in parts.items() if n not in soft}, arm, {n: SPEC[n]["bone"] for n in parts})
    for n, ob in soft.items():           # small domes: fully smooth, no weighted normals (no split vertices)
        bk.apply_modifiers(ob)
        bk.smooth(ob, 180)
        bk.attach_rigid(ob, arm, SPEC[n]["bone"])
    return arm


def normals_out(ob, centre_y=None):
    """Count faces whose normal points toward the coin centre plane where it should not (sanity check for
    the hand-wound solids): for every face, the normal should agree with the face centre's offset from
    the coin's mid plane on y for the face-parallel caps."""
    bad = 0
    for p in ob.data.polygons:
        if abs(p.normal.y) > 0.9 and p.center.y * p.normal.y < 0:
            bad += 1
    return bad


if __name__ == "__main__":
    bk.reset()
    parts = {"core": core(), "rim": rim(), "border": border(), "enamel": enamel(), "beads": beads()}
    parts.update(front())
    light, dark = rose()
    parts.update({"rose": light, "rose_dark": dark, "bezel": bezel(), "stone": stone()})
    for n, o in parts.items():
        b = normals_out(o)
        if b:
            bk.log("WARNING %s: %d y-facing faces point inward" % (n, b))
    arm = rig(parts)
    bk.report()
    bk.check_assembly(DOC, ground=False)
    bk.render_views(os.path.join(ROOT, "build", "doubloon"), views=("front", "back", "right", "three_quarter"), label="doubloon")
    hk.reorigin(arm, "grip")                                  # contract: origin = grip bone head
    bk.save_blend(os.path.join(ROOT, "build", "model.blend"))
