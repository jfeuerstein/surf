"""Trident fan holdable: a fan-mechanism pocket tool. A slim grip with a pivot hub at its top carries three
leaf-shaped tines stacked on the pivot (spacer washers between them); open they spread like a trident's
tines, stowed they swing down into the slot between the scales. Builds every part at its parts.json
position, rigs it (grip -> tine_L / tine_M / tine_R on the pivot), checks the assembly and the stowed and
spread poses, renders the sheets, saves build/model.blend.
    bash $SKILL/scripts/bl.sh build.py
Built directly in the exported frame: the grip bone head (centre of the fist zone) is the origin, the
pivot is 4.75 cm above it. Rest pose = open trident."""
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree

import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(ROOT))
import holdkit as hk  # noqa: E402

DOC = json.load(open(os.path.join(ROOT, "parts.json")))
SPEC = {p["name"]: p for p in DOC["parts"]}
ROUGH = {"Blade": 0.2, "Accent": 0.28, "Handle": 0.6, "Hardware": 0.25}
CM, MM = bk.CM, bk.MM

PZ = 4.75                 # pivot height above the grip origin
T = 0.28                  # tine thickness (root, neck, ramp, ridge)
TE = 0.15                 # tine edge thickness on the leaf
LAYER = {"tine_L": -0.32, "tine_M": 0.0, "tine_R": 0.32}
SPLAY = 24.0              # side tines, degrees from vertical
Y_IN, T_SCALE = 0.50, 0.17   # scale inner face (|y|) and thickness
Y_OUT = Y_IN + T_SCALE       # scale outer face
LANYARD = (0.0, -3.3)
STOWED = {"tine_L": 156.0, "tine_M": 180.0, "tine_R": -156.0}

# per tine: pivot-to-tip length, max half width, where it peaks (fraction of the leaf), spine curve
# (degrees, toward the outer side) and where the curve starts, eye position / size, outer side (-1 = -x)
TINES = {
    "tine_M": dict(L=7.6, hw=0.64, um=0.34, curve=8.0, c0=5.0, eye=4.75, ew=0.42, eh=1.25, outer=1, ramp=(0.11, 0.11)),
    "tine_L": dict(L=6.8, hw=0.56, um=0.34, curve=22.0, c0=3.0, eye=4.1, ew=0.36, eh=1.05, outer=-1, ramp=(0.15, 0.03)),
    "tine_R": dict(L=6.8, hw=0.56, um=0.34, curve=22.0, c0=3.0, eye=4.1, ew=0.36, eh=1.05, outer=1, ramp=(0.15, 0.03)),
}
ANGLE = {"tine_L": SPLAY, "tine_M": 0.0, "tine_R": -SPLAY}   # rest direction, CCW from +z seen from the front


def mat(name):
    s = SPEC[name]
    return bk.material(s["material_name"], s["color"], s["material"], roughness=ROUGH[s["material_name"]], variation=0.03)


def smoothstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------------------------------------ tines
NOTCHES = (1.52, 1.63, 1.74, 1.85)   # jimping on the thumb ramp crest (distance from the pivot)
NOTCH_HW, NOTCH_D = 0.035, 0.05


def tine_stations(L):
    ds = [0.15, 0.45, 0.75, 1.0]                                   # inside the root disc and the neck
    ds += [1.2 + 0.95 * i / 7 for i in range(8)]                   # ramp (to 2.15)
    for c in NOTCHES:
        ds += [c - NOTCH_HW, c, c + NOTCH_HW]
    n = int(math.ceil((L - 0.6 - 2.3) / 0.27))
    ds += [2.3 + (L - 0.6 - 2.3) * i / n for i in range(n + 1)]   # the leaf
    ds += [L - 0.6 + 0.6 * (1 - (1 - i / 4) ** 1.5) for i in range(5)]    # denser toward the tip
    out = []
    for d in sorted(ds):
        if d <= L + 1e-9 and (not out or d - out[-1] > 0.012):
            out.append(d)
    if abs(out[-1] - L) > 1e-6:
        out[-1] = L
    return out


def tine_halfwidth(d, s, side):
    """Half width (cm) at distance d from the pivot. side 'out' (the side the spine curves toward) or 'in'."""
    L, hwm, um = s["L"], s["hw"], s["um"]
    ramp = s["ramp"][0 if side == "out" else 1]
    if d < 1.2:
        hw = 0.40 - 0.02 * smoothstep(0.7, 1.1, d)                                  # neck
    elif d < 2.15:
        hw = 0.38 + ramp * math.sin(math.pi * (d - 1.2) / 0.95) ** 0.7             # thumb ramp
        for c in NOTCHES:
            if ramp > 0.1 and abs(d - c) < NOTCH_HW:
                hw -= NOTCH_D * (1 - abs(d - c) / NOTCH_HW)
    elif d < 2.3:
        hw = 0.38
    else:
        u = (d - 2.3) / (L - 2.3)
        if u < um:
            hw = 0.38 + (hwm - 0.38) * math.sin(0.5 * math.pi * u / um) ** 1.1
        else:
            t = (u - um) / (1 - um)
            f = (1 - t ** 2.4) ** 0.85 if side == "out" else (1 - t ** 1.25) ** 1.2
            hw = hwm * max(f, 0.0)
        hw = max(hw, 0.03)
    return hw


def tine_spine(s, ds):
    """Spine points, tangents and normals in the generic tine frame (pivot at 0, pointing +z, outer side -x)."""
    L, cv, c0 = s["L"], math.radians(s["curve"]), s["c0"]
    theta = lambda d: cv * smoothstep(c0, L, d) ** 1.3 if d > c0 else 0.0
    pts, x, z, d, step = {}, 0.0, 0.0, 0.0, 0.005
    targets = sorted(set(ds))
    k = 0
    while k < len(targets):
        while d + step <= targets[k]:
            th = theta(d + step / 2)
            x -= math.sin(th) * step
            z += math.cos(th) * step
            d += step
        rem = targets[k] - d
        th = theta(d + rem / 2)
        px, pz = x - math.sin(th) * rem, z + math.cos(th) * rem
        th = theta(targets[k])
        pts[targets[k]] = ((px, pz), (-math.sin(th), math.cos(th)))
        k += 1
    return pts


def tine_loft(name, s):
    """The lofted tine: per station a six-vertex section (outer edge, ridge, inner edge on both faces).
    Returns the object (generic frame, cm -> m) and the ridge vertex positions."""
    ds = tine_stations(s["L"])
    sp = tine_spine(s, ds)
    bm = bmesh.new()
    rings, ridge = [], []
    for d in ds:
        (px, pz), (tx, tz) = sp[d]
        nx, nz = -tz, tx                                         # left normal = the outer side (-x)
        ho, hi = tine_halfwidth(d, s, "out"), tine_halfwidth(d, s, "in")
        te = T - (T - TE) * smoothstep(2.15, 2.75, d)
        tc = T - 0.10 * smoothstep(s["L"] - 1.6, s["L"], d)
        tc = max(tc, te)
        sec = [(px + nx * ho, -te / 2, pz + nz * ho), (px, -tc / 2, pz), (px - nx * hi, -te / 2, pz - nz * hi),
               (px - nx * hi, te / 2, pz - nz * hi), (px, tc / 2, pz), (px + nx * ho, te / 2, pz + nz * ho)]
        rings.append([bm.verts.new((a * CM, b * CM, c * CM)) for a, b, c in sec])
        ridge += [(px * CM, -tc / 2 * CM, pz * CM), (px * CM, tc / 2 * CM, pz * CM)]
    for A, B in zip(rings, rings[1:]):
        for j in range(6):
            k = (j + 1) % 6
            bm.faces.new((A[j], A[k], B[k], B[j]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bk.new_object(name, bm), ridge, sp


def teardrop(c, t, w, h, n=7):
    """Teardrop outline (cm): round end of width w at c, point h further along the unit tangent t."""
    nx, nz = -t[1], t[0]
    r = w / 2
    ut = h - r
    pts = []
    for i in range(n + 1):                              # round back: from +normal round the back to -normal
        a = math.pi / 2 + math.pi * i / n
        u, v = r * math.cos(a), r * math.sin(a)
        pts.append((c[0] + t[0] * u + nx * v, c[1] + t[1] * u + nz * v))
    for i in range(1, n + 1):                           # -normal side to the point
        sgm = i / n
        u, v = ut * sgm, -r * math.cos(0.5 * math.pi * sgm) ** 1.6
        pts.append((c[0] + t[0] * u + nx * v, c[1] + t[1] * u + nz * v))
    for i in range(n - 1, 0, -1):                       # back along the +normal side
        sgm = i / n
        u, v = ut * sgm, r * math.cos(0.5 * math.pi * sgm) ** 1.6
        pts.append((c[0] + t[0] * u + nx * v, c[1] + t[1] * u + nz * v))
    return pts


def mark_ridge(ob, ridge):
    """Store the ridge edges in a boolean edge attribute 'ridge' (bind() turns it into sharp edges, so the
    two grind faces of the leaf shade as separate facets: the central ridge reads)."""
    kd = KDTree(len(ridge))
    for i, p in enumerate(ridge):
        kd.insert(p, i)
    kd.balance()
    me = ob.data
    on = [kd.find(v.co)[2] < 1e-6 for v in me.vertices]
    att = me.attributes.get("ridge") or me.attributes.new("ridge", "BOOLEAN", "EDGE")
    vals = [on[e.vertices[0]] and on[e.vertices[1]] for e in me.edges]
    att.data.foreach_set("value", vals)
    return sum(vals)


def tine(name):
    s = TINES[name]
    ob, ridge, sp = tine_loft(name, s)
    root = hk.disc_y(name + "_root", 0.72, T, (0, 0, 0), 16)   # always inside the hub
    bk.boolean(ob, root, operation="UNION")
    d = min(sp, key=lambda k: abs(k - s["eye"]))
    (ex, ez), t = sp[d]
    bk.boolean(ob, hk.plate(name + "_eye", teardrop((ex, ez), t, s["ew"], s["eh"]), 1.0))
    bk.bevel(ob, 0.3 * MM, segments=1)
    bk.apply_modifiers(ob)
    flip = s["outer"] > 0                               # generic frame has the outer side on -x
    if flip:
        ob.data.transform(Matrix.Scale(-1, 4, (1, 0, 0)))
        ridge = [(-x, y, z) for x, y, z in ridge]
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bm.to_mesh(ob.data)
        bm.free()
    n = mark_ridge(ob, ridge)
    a = math.radians(ANGLE[name])                       # CCW from the front = rotation about -y
    M = Matrix.Translation((0, LAYER[name] * CM, PZ * CM)) @ Matrix.Rotation(-a, 4, "Y")
    ob.data.transform(M)
    ob.data.update()
    bk.assign(ob, mat(name))
    bk.log("%s: %d ridge edges, %d tris" % (name, n, bk.tri_count([ob])))
    return ob


# ------------------------------------------------------------------------------------------------ handle
SCALLOPS = (3.05, 1.05, -1.0, -2.85)    # finger levels on the -x edge (index, middle, ring, pinky)


def handle_outline():
    hub = hk.circle(1.12, (0, PZ), 18, math.radians(-38), math.radians(218))
    left = hk.spline([hub[-1], (-0.93, 3.6), (-0.99, 2.9), (-1.03, 1.8), (-1.05, 0.5), (-1.06, -0.8), (-1.08, -2.0),
                      (-1.14, -2.75), (-1.24, -3.2), (-1.3, -3.45)], 4)[1:-1]

    def scallop(x, z):
        for z0 in SCALLOPS:
            if abs(z - z0) < 0.78:
                x += 0.13 * math.cos(0.5 * math.pi * (z - z0) / 0.78) ** 2
        return x
    left = [(scallop(x, z), z) for x, z in left]
    butt = [(1.3 * math.cos(a), -3.45 + 0.4 * math.sin(a)) for a in
            [math.pi + math.pi * i / 12 for i in range(13)]]
    right = hk.spline([(1.3, -3.45), (1.22, -3.12), (1.1, -2.65), (1.05, -1.9), (1.09, -0.6), (1.08, 0.6), (1.02, 1.9),
                       (0.95, 2.9), (0.92, 3.55), hub[0]], 3)[1:-1]
    return hub + left + butt + right


INLAY_Z = (-2.2, 2.7)


def inlay_outline(grow=0.0):
    z0, z1 = INLAY_Z[0] - grow, INLAY_Z[1] + grow
    n = 12
    side = []
    for i in range(n + 1):
        s = i / n
        side.append((0.07 + grow + 0.18 * math.sin(math.pi * s) ** 0.75, z0 + (z1 - z0) * s))
    r = 0.07 + grow
    top = [(r * math.cos(a), z1 + r * math.sin(a)) for a in [math.pi * i / 4 for i in range(1, 4)]]
    bot = [(r * math.cos(a), z0 + r * math.sin(a)) for a in [math.pi + math.pi * i / 4 for i in range(1, 4)]]
    return side + top + [(-x, z) for x, z in side[::-1]] + bot


def scale(name, side):
    ob = hk.plate(name, handle_outline(), T_SCALE, side * (Y_IN + T_SCALE / 2))
    bk.bevel(ob, 0.7 * MM, segments=2)
    bk.apply_modifiers(ob)
    bk.boolean(ob, hk.plate(name + "_pocket", inlay_outline(0.015), 0.1, side * (Y_OUT - 0.05 + 0.05)))
    bk.boolean(ob, hk.disc_y(name + "_lanyard", 0.275, 2.0, (LANYARD[0], 0, LANYARD[1]), 32))
    yo = side * Y_OUT * CM
    bk.bevel_edges(ob, lambda p, e: abs(p.y - yo) < 1e-5 and p.z < 3.0 * CM and abs(p.x) < 0.5 * CM, 0.15 * MM, segments=1)
    bk.assign(ob, mat(name))
    return ob


def inlays():
    parts = []
    for side in (-1, 1):
        p = hk.plate("inlay_%d" % side, inlay_outline(), 0.07, side * (Y_OUT - 0.05 + 0.035))
        bk.bevel(p, 0.25 * MM, segments=1)
        bk.apply_modifiers(p)
        parts.append(p)
    ob = bk.join(parts, "inlays")
    bk.assign(ob, mat("inlays"))
    return ob


def discs(name, specs, bevel_mm, seg=32):
    """specs: [(r, depth, y_centre), ...] discs on the pivot axis."""
    parts = []
    for i, (r, depth, y) in enumerate(specs):
        d = hk.disc_y("%s_%d" % (name, i), r, depth, (0, y, PZ), seg)
        bk.bevel(d, bevel_mm * MM, segments=1)
        bk.apply_modifiers(d)
        parts.append(d)
    ob = bk.join(parts, name)
    bk.assign(ob, mat(name))
    return ob


def caps():
    heads = []
    for side in (-1, 1):
        y0 = side * (Y_OUT + 0.05)                                   # collar outer face
        c = hk.disc_y("cap_%d" % side, 0.62, 0.08, (0, y0 + side * 0.04, PZ), 28)
        bk.bevel(c, 0.3 * MM, segments=1)
        bk.apply_modifiers(c)
        b = hk.disc_y("boss_%d" % side, 0.44, 0.05, (0, y0 + side * 0.105, PZ), 28)
        bk.bevel(b, 0.2 * MM, segments=1)
        bk.apply_modifiers(b)
        bk.boolean(c, b, operation="UNION")
        bk.boolean(c, hk.plate("recess", hk.star(0, PZ, ro=0.17, ri=0.095), 0.06, y0 + side * 0.13))
        heads.append(c)
    ob = bk.join(heads, "caps")
    bk.assign(ob, mat("caps"))
    return ob


def screws():
    heads = []
    for side in (-1, 1):
        for z in (3.05, -2.55):
            h = hk.disc_y("screw_%d" % len(heads), 0.15, 0.06, (0, side * (Y_OUT + 0.03), z), 12)
            bk.bevel(h, 0.2 * MM, segments=1)
            bk.apply_modifiers(h)
            bk.boolean(h, hk.plate("recess", hk.star(0, z, ro=0.075, ri=0.042), 0.04, side * (Y_OUT + 0.06)))
            heads.append(h)
    ob = bk.join(heads, "screws")
    bk.assign(ob, mat("screws"))
    return ob


def lanyard_tube():
    yo = Y_OUT + 0.03
    prof = [(0.15, -yo), (0.255, -yo), (0.27, -yo + 0.015), (0.27, -Y_IN), (0.36, -Y_IN),
            (0.36, Y_IN), (0.27, Y_IN), (0.27, yo - 0.015), (0.255, yo), (0.15, yo)]
    ob = hk.lathe_y("lanyard_tube", prof, (LANYARD[0], 0, LANYARD[1]), steps=20)
    bk.assign(ob, mat("lanyard_tube"))
    return ob


# ------------------------------------------------------------------------------------------------ rig
def rig(parts):
    C = CM
    arm = hk.make_rig("trident_fan_rig", [
        ("grip", (0, 0, 0), (0, 0, 1.5 * C), None),
        ("tine_L", (0, 0, PZ * C), (0, 0, (PZ + 2.0) * C), "grip"),
        ("tine_M", (0, 0, PZ * C), (0, 0, (PZ + 2.0) * C), "grip"),
        ("tine_R", (0, 0, PZ * C), (0, 0, (PZ + 2.0) * C), "grip"),
    ])
    bind(parts, arm, {n: SPEC[n]["bone"] for n in parts})
    return arm


def bind(parts, arm, bone_of, smooth_angle=35):
    """hk.bind plus the ridge: after smoothing by angle, edges flagged 'ridge' are made sharp too."""
    for name, ob in parts.items():
        bk.apply_modifiers(ob)
        bk.smooth(ob, smooth_angle)
        me = ob.data
        att = me.attributes.get("ridge")
        if att is not None:
            sharp = me.attributes.get("sharp_edge") or me.attributes.new("sharp_edge", "BOOLEAN", "EDGE")
            r = [False] * len(me.edges)
            s = [False] * len(me.edges)
            att.data.foreach_get("value", r)
            sharp.data.foreach_get("value", s)
            sharp.data.foreach_set("value", [a or b for a, b in zip(r, s)])
            me.attributes.remove(me.attributes["ridge"])
            me.update()
        bk.flat_faces(ob)
        bk.apply_modifiers(ob)
        bk.attach_rigid(ob, arm, bone_of[name])


def pose(arm, rz):
    for b in ("tine_L", "tine_M", "tine_R"):
        arm.pose.bones[b].rotation_euler = (0, 0, math.radians(rz.get(b, 0.0)))
    bpy.context.view_layer.update()


def clash(parts, names_a, names_b, label):
    """Triangle overlaps between two groups of parts in the current (posed) state."""
    deps = bpy.context.evaluated_depsgraph_get()
    hits = []
    for a in names_a:
        ta = bk._tree([parts[a]], deps)[0]
        for b in names_b:
            if a != b and ta.overlap(bk._tree([parts[b]], deps)[0]):
                hits.append((a, b))
    bk.log("clash %-10s %s" % (label, hits or "none"))
    return hits


def min_gap(parts, a, b):
    deps = bpy.context.evaluated_depsgraph_get()
    return bk._gap(bk._tree([parts[a]], deps), bk._tree([parts[b]], deps)) * 100


if __name__ == "__main__":
    bk.reset()
    parts = {n: tine(n) for n in ("tine_L", "tine_M", "tine_R")}
    parts.update({
        "scale_front": scale("scale_front", -1), "scale_back": scale("scale_back", 1), "inlays": inlays(),
        "washers": discs("washers", [(0.6, 0.04, -0.48), (0.55, 0.04, -0.16), (0.55, 0.04, 0.16), (0.6, 0.04, 0.48)], 0.1, 20),
        "collars": discs("collars", [(0.86, 0.05, -(Y_OUT + 0.025)), (0.86, 0.05, Y_OUT + 0.025)], 0.15, 28),
        "caps": caps(), "screws": screws(), "lanyard_tube": lanyard_tube()})
    arm = rig(parts)
    bk.report()
    bk.check_assembly(DOC, ground=False)
    tines = ["tine_L", "tine_M", "tine_R"]
    rest = [n for n in parts if n not in tines and n != "washers"]   # washers touch the tines by design
    clash(parts, tines, rest + tines, "rest")
    out = os.path.join(ROOT, "build")
    bk.render_views(os.path.join(out, "trident_fan"), label="trident_fan")
    # stowed: every tine down in the slot, clear of the scales and the lanyard tube
    pose(arm, STOWED)
    clash(parts, tines, ["scale_front", "scale_back", "lanyard_tube", "inlays", "screws"] + tines, "stowed")
    bk.log("stowed gap tine_M to lanyard tube %.3f cm" % min_gap(parts, "tine_M", "lanyard_tube"))
    bk.render_views(os.path.join(out, "trident_fan_closed"), views=("front", "right", "three_quarter"), label="stowed")
    # shut into one blade, peacock (150 deg), pinwheel (120 deg apart)
    shots = []
    for lab, rz in (("one blade", {"tine_L": -24, "tine_R": 24}), ("peacock", {"tine_L": 51, "tine_R": -51}),
                    ("pinwheel", {"tine_L": 96, "tine_R": -96})):
        pose(arm, rz)
        clash(parts, tines, rest + tines, lab)
        shots.append(bk.render_views(os.path.join(out, "poses"), views=("front",), prefix=lab.replace(" ", "_") + "_",
                                     label=lab, size=400)["front"])
    bk.sheet(shots, os.path.join(out, "poses", "sheet.png"), cols=3)
    pose(arm, {})
    hk.reorigin(arm, "grip")
    bk.save_blend(os.path.join(out, "model.blend"))
