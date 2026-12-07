"""Shared code for the Rampline kit (public/models/kit.glb): scenery pieces (art/kit/scenery/parts/*.py) and
course pieces (art/kit/course/parts/*.py).

Art direction: a 1960s surf-film poster you can ride. Faceted low-poly, chunky irregular silhouettes, flat
facets with normals smoothed by angle (35 deg), no textures. Every face carries one of a few NAMED materials
that the game recolours per world; the colours set here are previews only.

Every piece is ONE mesh object whose origin is the world origin, using only the ALLOWED material names.
A part script calls run(build, name, root): build the piece in an empty scene, print its numbers against
<root>/parts.json, save <root>/build/<name>.blend and render <root>/build/<name>/sheet.png.

    bash $SKILL/scripts/bl.sh parts/sea_stack_a.py [-- nosheet]
"""
import importlib.util
import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

import blkit as bk

SCENERY = os.path.dirname(os.path.abspath(__file__))
COURSE = os.path.join(os.path.dirname(SCENERY), "course")
SMOOTH = 35.0
TAU = math.tau
ALLOWED = ("Rock", "RockDark", "Cap", "Foam", "Paint", "Trim", "Wood", "Metal", "Glow", "Banner")
PREVIEW = {k: v.split()[0] for k, v in json.load(open(os.path.join(SCENERY, "parts.json")))["materials"].items()}
MAT = {}
_N = [0]


def make_mats():
    """The ten kit materials (flat colours; Glow emissive). Preview colours from scenery/parts.json."""
    look = {"Rock": (0.92, 0.0), "RockDark": (0.92, 0.0), "Cap": (0.85, 0.0), "Foam": (0.7, 0.0),
            "Paint": (0.55, 0.0), "Trim": (0.5, 0.0), "Wood": (0.85, 0.0), "Metal": (0.45, 0.35),
            "Glow": (0.4, 0.0), "Banner": (0.8, 0.0)}
    for n in ALLOWED:
        r, m = look[n]
        if n == "Glow":
            MAT[n] = bk.material(n, PREVIEW[n], "emissive", roughness=r, variation=0, emission=2.0)
        else:
            MAT[n] = bk.material(n, PREVIEW[n], "flat", roughness=r, metallic=m, variation=0)
    return MAT


def uniq(n="part"):
    _N[0] += 1
    return "_%s_%04d" % (n, _N[0])


# ---------------------------------------------------------------------------------------------- mesh building
class MB:
    """A bmesh whose faces are added with a material name."""

    def __init__(self):
        self.bm = bmesh.new()
        self.used = []

    def idx(self, m):
        assert m in ALLOWED, m
        if m not in self.used:
            self.used.append(m)
        return self.used.index(m)

    def verts(self, pts):
        return [self.bm.verts.new(p) for p in pts]

    def face(self, vs, m):
        f = self.bm.faces.new(vs)
        f.material_index = self.idx(m)
        return f

    def obj(self, tri=False, name=None):
        bm = self.bm
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if tri:
            bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method="BEAUTY", ngon_method="BEAUTY")
        ob = bk.new_object(name or uniq("mb"), bm)
        for m in self.used:
            ob.data.materials.append(MAT[m])
        return ob


def loft(rings, band_mats, caps=(None, None), tri=True, closed=False):
    """rings: bottom to top, each a list of (x, y, z) with equal counts, or a single point (an apex).
    band_mats[i]: material of the band between ring i and i + 1, or a list with one material per face; a
    (upper, lower) tuple splits each quad into a downward-pointing upper triangle and a lower one (a zigzag
    edge, e.g. Cap dripping into Rock).
    caps: (bottom, top) material or None. closed: the last ring joins back to the first (a torus-like sweep)."""
    mb = MB()
    V = [mb.verts(r) for r in rings]
    n = max(len(r) for r in rings)
    nb = len(rings) if closed else len(rings) - 1
    for b in range(nb):
        A, B = V[b], V[(b + 1) % len(V)]
        bm_ = band_mats[b]
        for i in range(n):
            m = bm_ if isinstance(bm_, (str, tuple)) else bm_[i]
            if len(A) == 1:
                mb.face((A[0], B[(i + 1) % n], B[i]), m)
            elif len(B) == 1:
                mb.face((A[i], A[(i + 1) % n], B[0]), m)
            elif isinstance(m, tuple):
                a0, a1, b1, b0 = A[i], A[(i + 1) % n], B[(i + 1) % n], B[i]
                if i % 2:
                    mb.face((b0, a1, b1), m[0])
                    mb.face((a0, a1, b0), m[1])
                else:
                    mb.face((b0, a0, b1), m[0])
                    mb.face((a0, a1, b1), m[1])
            else:
                mb.face((A[i], A[(i + 1) % n], B[(i + 1) % n], B[i]), m)
    if caps[0] and len(V[0]) > 2:
        mb.face(list(reversed(V[0])), caps[0])
    if caps[1] and len(V[-1]) > 2:
        mb.face(V[-1], caps[1])
    return mb.obj(tri=tri)


def ngon(r, z, n=8, rot=0.0, cx=0.0, cy=0.0):
    return [(cx + r * math.cos(rot + TAU * i / n), cy + r * math.sin(rot + TAU * i / n), z) for i in range(n)]


def lathe(profile, segs, rot=0.0, tri=False, cx=0.0, cy=0.0):
    """Spin a profile about the vertical axis through (cx, cy). profile: [(r, z, mat)], bottom to top; mat is
    the material from this point to the next (ignored on the last). r = 0 makes an apex."""
    rings = [[(cx, cy, z)] if r == 0 else ngon(r, z, segs, rot, cx, cy) for r, z, _ in profile]
    return loft(rings, [m for _, _, m in profile[:-1]], tri=tri)


def prism(pts, depth, mat, axis="Y", offset=0.0):
    """2D outline (metres) extruded keeping absolute coordinates. axis Y: (x, z) from y = offset by depth;
    axis Z: (x, y) from z = offset; axis X: (y, z) from x = offset."""
    def P(a, b, c):
        return (a, c, b) if axis == "Y" else (a, b, c) if axis == "Z" else (c, a, b)
    mb = MB()
    f = mb.face(mb.verts([P(a, b, offset) for a, b in pts]), mat)
    r = bmesh.ops.extrude_face_region(mb.bm, geom=[f])
    bmesh.ops.translate(mb.bm, vec=P(0, 0, depth), verts=[g for g in r["geom"] if isinstance(g, bmesh.types.BMVert)])
    return mb.obj()


def box(size, base, mat, rot_z=0.0):
    """Box (x, y, z) m resting on `base` (its bottom centre), optionally turned about z."""
    ob = bk.box(uniq("box"), size, (0, 0, 0))
    bk.assign(ob, MAT[mat])
    bk.apply_transforms(ob, location=True)
    M = Matrix.Translation(base) @ Matrix.Rotation(rot_z, 4, "Z")
    return transform(ob, M)


def beam(a, b, w, h, mat, up=(0, 0, 1)):
    """Square-ish beam w x h from point a to point b (a box along the segment)."""
    a, b = Vector(a), Vector(b)
    d = b - a
    t = d.normalized()
    u = Vector(up)
    if abs(t.dot(u)) > 0.95:
        u = Vector((1, 0, 0)) if abs(t.x) < 0.9 else Vector((0, 1, 0))
    s = t.cross(u).normalized()
    u = s.cross(t).normalized()
    ring = lambda p: [tuple(p + s * sx * w / 2 + u * sz * h / 2) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    return loft([ring(a), ring(b)], [mat], caps=(mat, mat), tri=False)


def leg(a, b, w, d, mat):
    """Post from point a to point b with horizontal end faces (w x d section), so a leaning post still stands
    flat on z = a.z and meets b.z exactly."""
    ring = lambda p: [(p[0] + sx * w / 2, p[1] + sy * d / 2, p[2]) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    return loft([ring(a), ring(b)], [mat], caps=(mat, mat), tri=False)


def transform(ob, mat4):
    bk.apply_transforms(ob, location=True)
    ob.data.transform(mat4)
    if mat4.determinant() < 0:
        ob.data.flip_normals()
    ob.data.update()
    return ob


def assemble(name, objs):
    """Join into one mesh named `name`, node at the world origin, normals smoothed by angle."""
    ob = bk.join(objs)
    ob.name = ob.data.name = name
    bk.apply_transforms(ob, location=True)
    ob.modifiers.clear()
    bk.smooth(ob, SMOOTH)
    return ob


# ---------------------------------------------------------------------------------------------- rock tools
class Outline:
    """Irregular closed cross-section: n vertices at jittered angles with a low-frequency radius wobble,
    shared by every ring of a column so it keeps one character from bottom to top."""

    def __init__(self, rng, n, rx, ry=None, wobble=(0.10, 0.07), jit=0.06, rot=None, angles=None):
        ry = rx if ry is None else ry
        rot = rng.uniform(0, TAU) if rot is None else rot
        ph = [rng.uniform(0, TAU) for _ in range(2)]
        self.rng = rng
        self.ang = list(angles) if angles else [rot + TAU * (i + rng.uniform(-0.28, 0.28)) / n for i in range(n)]
        self.n = n = len(self.ang)
        self.xy = []
        for a in self.ang:
            w = 1 + wobble[0] * math.sin(2 * a + ph[0]) + wobble[1] * math.sin(3 * a + ph[1]) + rng.uniform(-jit, jit)
            self.xy.append((rx * w * math.cos(a), ry * w * math.sin(a)))

    def ring(self, z, s=1.0, dx=0.0, dy=0.0, jxy=0.0, jz=0.0, tilt=(0.0, 0.0), push=None, twist=0.0):
        """One ring at height z, scaled by s about the column axis, shifted by (dx, dy). jxy: radial jitter
        (fraction), jz: height jitter (m), tilt: strata dip (dz per m of x, y), push(i, angle) -> extra scale,
        twist: turn the section by this many radians."""
        rng = self.rng
        out = []
        c, sn = math.cos(twist), math.sin(twist)
        for i, (x0, y0) in enumerate(self.xy):
            x, y = x0 * c - y0 * sn, x0 * sn + y0 * c
            k = s * (1 + rng.uniform(-jxy, jxy))
            if push:
                k *= push(i, self.ang[i])
            px, py = dx + x * k, dy + y * k
            out.append((px, py, z + tilt[0] * px + tilt[1] * py + rng.uniform(-jz, jz)))
        return out


def column(outline, levels, apex=None, tri=True, tilt=(0.0, 0.0), twist=0.0, push=None):
    """A rock column lofted through rings. levels: [(z, scale, dx, dy, jxy, jz, mat)] bottom to top, mat being
    the material of the band from this ring up to the next (a str, an (upper, lower) zigzag tuple, or a
    callable(i) -> material per face). twist: each ring turns by up to this many radians (twisted facets).
    apex: (x, y, z, mat_of_top_fan) closes the top with a fan; otherwise a flat cap in the last band's mat.
    Returns (object, rings)."""
    rings, mats = [], []
    rng = outline.rng
    for z, s, dx, dy, jxy, jz, m in levels:
        rings.append(outline.ring(z, s, dx, dy, jxy, jz, tilt, push, rng.uniform(-twist, twist)))
        mats.append([m(i) for i in range(outline.n)] if callable(m) else m)
    if apex:
        rings.append([apex[:3]])
        mats[-1] = apex[3]
        ob = loft(rings, mats[:len(rings) - 1], caps=("Rock", None), tri=tri)
    else:
        top = mats[-1] if isinstance(mats[-1], str) else mats[-1][0] if isinstance(mats[-1], tuple) else "Rock"
        ob = loft(rings, mats[:-1], caps=("Rock", top), tri=tri)
    return ob, rings


def slot(ob, name):
    """Material slot index for `name` on `ob`, adding the material if missing."""
    for i, s in enumerate(ob.material_slots):
        if s.material and s.material.name == name:
            return i
    ob.data.materials.append(MAT[name])
    return len(ob.material_slots) - 1


def strata(ob, levels, mats, tilt=(0.0, 0.0), pick=None, cut=True):
    """Horizontal strata bands: cut the mesh cleanly at each level (a plane dipping by `tilt`) and colour each
    band. levels ascending; band i (below levels[i], above levels[i-1]) gets mats[i] (len(mats) = len(levels) + 1).
    pick(centre, normal, band_mat) may return another material per face (Cap on top, shadow below, ...)."""
    nrm = Vector((-tilt[0], -tilt[1], 1.0)).normalized()
    names = [s.material.name for s in ob.material_slots]
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    if cut:
        for z in levels:
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-4,
                                   plane_co=(0, 0, z), plane_no=nrm)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4], quad_method="BEAUTY",
                          ngon_method="BEAUTY")
    want = []
    for f in bm.faces:
        c = f.calc_center_median()
        h = c.dot(nrm) / nrm.z
        band = sum(1 for z in levels if h > z)
        m = mats[band]
        if pick:
            m = pick(c, f.normal, m, names[f.material_index] if f.material_index < len(names) else None) or m
        want.append(m)
    bm.to_mesh(ob.data)
    bm.free()
    for p, m in zip(ob.data.polygons, want):
        p.material_index = slot(ob, m)
    ob.data.update()
    return ob


def outward(pts):
    """Per-vertex outward normals of a closed 2D polygon (counter-clockwise seen from above)."""
    n = len(pts)
    out = []
    for i in range(n):
        ns = []
        for a, b in ((pts[i - 1], pts[i]), (pts[i], pts[(i + 1) % n])):
            dx, dy = b[0] - a[0], b[1] - a[1]
            L = math.hypot(dx, dy) or 1.0
            ns.append((dy / L, -dx / L))
        nx, ny = ns[0][0] + ns[1][0], ns[0][1] + ns[1][1]
        L = math.hypot(nx, ny) or 1.0
        out.append((nx / L, ny / L))
    return out


def ccw(pts):
    area = sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts)))
    return pts if area > 0 else list(reversed(pts))


def foam(pts, rng, width=2.4, z_top=0.9, z_out=0.1, z_bot=-1.2, embed=0.6, scallop=0.3, sub=1):
    """White collar where rock meets the sea. pts: the rock's waterline outline [(x, y)] (any winding); the
    collar's inner edge sinks `embed` m into the rock at z_top, its outer lip lies `width` m out (scalloped)
    just above the sea, and it reaches below the sea so waves never show a gap. sub: subdivide each edge."""
    pts = ccw([(p[0], p[1]) for p in pts])
    if sub > 1:
        dense = []
        for i, a in enumerate(pts):
            b = pts[(i + 1) % len(pts)]
            for k in range(sub):
                t = k / sub
                dense.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
        pts = dense
    N = outward(pts)
    w = [width * (1 + (scallop if i % 2 else -scallop * 0.6) * rng.uniform(0.5, 1.0)) for i in range(len(pts))]
    zc = [z_top * rng.uniform(0.45, 0.75) for _ in pts]

    def ring(d, z):
        return [(p[0] + n[0] * d(i), p[1] + n[1] * d(i), z(i)) for i, (p, n) in enumerate(zip(pts, N))]
    rings = [ring(lambda i: -embed * 1.6, lambda i: z_bot),
             ring(lambda i: w[i] * 0.8, lambda i: -0.5),
             ring(lambda i: w[i], lambda i: z_out),
             ring(lambda i: w[i] * 0.42, lambda i: zc[i]),
             ring(lambda i: -embed, lambda i: z_top)]
    return loft(rings, ["Foam"] * 5, closed=True, tri=True)


def boulder(center, size, rng, mat="Rock", npts=14, top_mat=None, sink=0.0):
    """Chunky faceted boulder: the convex hull of random points on an ellipsoid of half-extents `size`.
    top_mat colours the upward faces. sink lowers it into the sea by that many metres."""
    sx, sy, sz = size
    mb = MB()
    vs = []
    for k in range(npts):
        u, v = rng.uniform(-1, 1), rng.uniform(0, TAU)
        r = math.sqrt(1 - u * u)
        j = rng.uniform(0.82, 1.05)
        vs.append(mb.bm.verts.new((center[0] + sx * r * math.cos(v) * j, center[1] + sy * r * math.sin(v) * j,
                                   center[2] - sink + sz * u * j)))
    res = bmesh.ops.convex_hull(mb.bm, input=vs)
    bmesh.ops.delete(mb.bm, geom=list({g for g in res["geom_interior"] + res["geom_unused"] if isinstance(g, bmesh.types.BMVert)}),
                     context="VERTS")
    i0 = mb.idx(mat)
    it = mb.idx(top_mat) if top_mat else i0
    bmesh.ops.recalc_face_normals(mb.bm, faces=mb.bm.faces)
    for f in mb.bm.faces:
        f.material_index = it if (top_mat and f.normal.z > 0.75) else i0
    return mb.obj(tri=True)


def hull(points, mat="Rock"):
    """Convex hull of the given points as a faceted solid."""
    mb = MB()
    vs = [mb.bm.verts.new(p) for p in points]
    res = bmesh.ops.convex_hull(mb.bm, input=vs)
    bmesh.ops.delete(mb.bm, geom=list({g for g in res["geom_interior"] + res["geom_unused"] if isinstance(g, bmesh.types.BMVert)}),
                     context="VERTS")
    i0 = mb.idx(mat)
    for f in mb.bm.faces:
        f.material_index = i0
    return mb.obj(tri=True)


def frames(path, closed=False):
    """Parallel-transport frames (tangent, normal, binormal) along a polyline."""
    P = [Vector(p) for p in path]
    n = len(P)
    T = []
    for i in range(n):
        if closed:
            t = P[(i + 1) % n] - P[i - 1]
        else:
            t = P[min(i + 1, n - 1)] - P[max(i - 1, 0)]
        T.append(t.normalized())
    ref = Vector((0, 0, 1)) if abs(T[0].z) < 0.9 else Vector((1, 0, 0))
    N = [(ref - T[0] * ref.dot(T[0])).normalized()]
    for i in range(1, n):
        v = N[-1] - T[i] * N[-1].dot(T[i])
        N.append(v.normalized())
    B = [T[i].cross(N[i]).normalized() for i in range(n)]
    return P, T, N, B


def tube(path, radii, sides=6, mats="Metal", caps=True, closed=False, rot=0.0, scale_xy=None, tri=False):
    """Sweep an n-gon along a polyline. radii: one number or one per point (0 at an end makes a point).
    mats: one material or one per segment. scale_xy: (a, b) squash of the section (normal, binormal)."""
    P, T, N, B = frames(path, closed)
    if not isinstance(radii, (list, tuple)):
        radii = [radii] * len(P)
    a_, b_ = scale_xy or (1.0, 1.0)
    rings = []
    for p, n, b, r in zip(P, N, B, radii):
        if r <= 0:
            rings.append([tuple(p)])
        else:
            rings.append([tuple(p + n * (r * a_ * math.cos(rot + TAU * k / sides)) + b * (r * b_ * math.sin(rot + TAU * k / sides)))
                          for k in range(sides)])
    nb = len(rings) if closed else len(rings) - 1
    bmats = [mats] * nb if isinstance(mats, str) else list(mats)
    cap = mats if isinstance(mats, str) else mats[0]
    return loft(rings, bmats, caps=(cap, bmats[-1]) if (caps and not closed) else (None, None), closed=closed, tri=tri)


def blob(center, radii, mat, u=8, v=6, rng=None, jit=0.0, rot_z=0.0):
    """Faceted ellipsoid (UV sphere u x v) with optional vertex jitter: lobes, bulbs, floats."""
    mb = MB()
    bmesh.ops.create_uvsphere(mb.bm, u_segments=u, v_segments=v, radius=1.0)
    i0 = mb.idx(mat)
    for f in mb.bm.faces:
        f.material_index = i0
    for vt in mb.bm.verts:
        x, y, z = vt.co
        k = 1 + (rng.uniform(-jit, jit) if rng and jit else 0.0)
        vt.co = Vector((x * radii[0] * k, y * radii[1] * k, z * radii[2] * k))
    M = Matrix.Translation(center) @ Matrix.Rotation(rot_z, 4, "Z")
    bmesh.ops.transform(mb.bm, matrix=M, verts=mb.bm.verts)
    return mb.obj(tri=True)


# ---------------------------------------------------------------------------------------------- run + checks
def load_spec(root, name):
    doc = json.load(open(os.path.join(root, "parts.json")))
    return next(p for p in doc["parts"] if p["name"] == name)


def measure(ob):
    lo, hi = bk.bounds([ob])
    return lo, hi, (hi - lo) * 100, Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z)) * 100


def check_piece(ob, spec):
    """Print the piece's numbers against its spec; return a list of issues."""
    issues = []
    lo, hi, size, pos = measure(ob)
    tris = bk.tri_count([ob])
    mats = sorted({s.material.name for s in ob.material_slots if s.material})
    used = sorted({ob.material_slots[p.material_index].material.name for p in ob.data.polygons})
    tol = spec.get("tol_cm", 10)
    for k, (a, b) in enumerate(zip(size, spec["size_cm"])):
        if abs(a - b) > tol:
            issues.append("%s size %s %.0f cm, spec %.0f" % (spec["name"], "xyz"[k], a, b))
    for k, (a, b) in enumerate(zip(pos, spec["position_cm"])):
        if abs(a - b) > tol:
            issues.append("%s position %s %.0f cm, spec %.0f" % (spec["name"], "xyz"[k], a, b))
    if set(used) != set(spec["materials"]):
        issues.append("%s materials %s, spec %s" % (spec["name"], used, sorted(spec["materials"])))
    if set(mats) - set(ALLOWED):
        issues.append("%s has materials outside the kit: %s" % (spec["name"], sorted(set(mats) - set(ALLOWED))))
    if tris > spec["tris"] * 1.3:
        issues.append("%s %d tris, target ~%d" % (spec["name"], tris, spec["tris"]))
    print("PIECE %-13s %5d tris (target ~%d)  size %.1f x %.1f x %.1f m  z %.1f..%.1f  mats %s" % (
        spec["name"], tris, spec["tris"], size.x / 100, size.y / 100, size.z / 100, lo.z, hi.z, used))
    print("PIECE %-13s %s" % (spec["name"], "OK" if not issues else "ISSUES: " + "; ".join(issues)))
    return issues


def sheet(ob, root, name):
    return bk.render_views(os.path.join(root, "build", name), objs=[ob], label=name, size=640)


def run(build, name, root=SCENERY):
    """Entry point of a part script."""
    bk.reset()
    make_mats()
    ob = build()
    assert ob.name == name, ob.name
    check_piece(ob, load_spec(root, name))
    bk.save_blend(os.path.join(root, "build", name + ".blend"))
    if "nosheet" not in bk.args():
        sheet(ob, root, name)
    return ob


def load_part(path):
    """Import a part script as a module (for assemble.py)."""
    name = "part_" + os.path.splitext(os.path.basename(path))[0]
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod
