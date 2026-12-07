"""Course kit: start_pad, gate_ring, finish_arch, portal_ring, prop_rock, prop_beacon, prop_spire.
One mesh object per piece, every node at the world origin (each piece's own origin as the contract says),
materials Frame, Trim, Glow, Rock, Crystal. Saves build/model.blend, a sheet per piece in
build/<piece>/sheet.png and build/lineup.png.
    bash $SKILL/scripts/bl.sh build.py [-- piece ...]      (arguments: only render these pieces' sheets)
Forward (travel direction) is +Y; rings stand in the XZ plane."""
import json, math, os, random
import bmesh
import bpy
from mathutils import Matrix, Vector
import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
DOC = json.load(open(os.path.join(ROOT, "parts.json")))
SPEC = {p["name"]: p for p in DOC["parts"]}
PIECES = [p["name"] for p in DOC["parts"]]
MAX_TRIS = DOC["max_tris_per_piece"]
COLORS = {k: v.split()[0] for k, v in DOC["materials"].items()}
M = {}
_N = [0]


def make_mats():
    M["Frame"] = bk.material("Frame", COLORS["Frame"], "matte_plastic", roughness=0.45, variation=0)
    M["Trim"] = bk.material("Trim", COLORS["Trim"], "matte_plastic", roughness=0.4, metallic=0.2, variation=0)
    M["Glow"] = bk.material("Glow", COLORS["Glow"], "emissive", roughness=0.4, variation=0, emission=1.0)
    M["Rock"] = bk.material("Rock", COLORS["Rock"], "matte_plastic", roughness=0.95, variation=0)
    M["Crystal"] = bk.material("Crystal", COLORS["Crystal"], "matte_plastic", roughness=0.12, variation=0)


def uniq(n):
    _N[0] += 1
    return "_%s_%04d" % (n, _N[0])


# ---------------------------------------------------------------------------------------------- helpers (metres)
def finish(ob):
    bk.apply_modifiers(ob)
    return ob


def box(size, base, mat, bevel=0.0, seg=1):
    ob = bk.box(uniq("box"), size, base)
    bk.assign(ob, M[mat])
    if bevel:
        bk.bevel(ob, bevel, segments=seg)
    return finish(ob)


def cyl(r, h, base, mat, seg=12, axis="Z"):
    ob = bk.cylinder(uniq("cyl"), r, h, base=base, segments=seg, axis=axis)
    bk.assign(ob, M[mat])
    return ob


def mesh_obj(bm, used, smooth=None, tri=False):
    if tri:
        bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method="BEAUTY", ngon_method="BEAUTY")
    ob = bk.new_object(uniq("mesh"), bm)
    for m in used:
        ob.data.materials.append(M[m])
    if smooth:
        bk.smooth(ob, smooth)
    return ob


def prism(pts, depth, mat, axis="Y", offset=0.0, bevel=0.0, seg=1):
    """2D outline (metres) extruded keeping absolute coordinates. axis Y: (x, z) from y = offset by depth;
    axis Z: (x, y) from z = offset."""
    def P(a, b, c):
        return (a, c, b) if axis == "Y" else (a, b, c)
    bm = bmesh.new()
    f = bm.faces.new([bm.verts.new(P(a, b, offset)) for a, b in pts])
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=P(0, 0, depth), verts=[g for g in r["geom"] if isinstance(g, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = mesh_obj(bm, [mat])
    if bevel:
        bk.bevel(ob, bevel, segments=seg)
    return finish(ob)


def revolve(profile, segs):
    """Closed profile [(r, y, mat)] (mat = the segment to the next point) spun about the Y axis: a ring in XZ."""
    used = []
    for _, _, m in profile:
        if m not in used:
            used.append(m)
    bm = bmesh.new()
    n = len(profile)
    rings = [[bm.verts.new((r * math.cos(2 * math.pi * j / segs), y, r * math.sin(2 * math.pi * j / segs)))
              for r, y, _ in profile] for j in range(segs)]
    for j in range(segs):
        A, B = rings[j], rings[(j + 1) % segs]
        for i in range(n):
            f = bm.faces.new((A[i], A[(i + 1) % n], B[(i + 1) % n], B[i]))
            f.material_index = used.index(profile[i][2])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_obj(bm, used, smooth=35)


def mirror_profile(front):
    """front: [(r, y, mat)] from the inner face centre (y = 0) to the outer face centre (y = 0), y >= 0.
    Returns the closed profile with the back half mirrored."""
    pts = [(r, y) for r, y, _ in front]
    mats = [m for _, _, m in front[:-1]]
    loop = [(r, y, m) for (r, y), m in zip(pts[:-1], mats)]
    loop.append((pts[-1][0], pts[-1][1], mats[-1]))
    for i in range(len(pts) - 2, 0, -1):
        loop.append((pts[i][0], -pts[i][1], mats[i - 1]))
    return loop


def loft(rings, band_mats, caps=(None, None), smooth=None, tri=False):
    """rings: bottom to top, each a list of (x, y, z) with equal counts, or a single point (a tip).
    band_mats[i]: material of band i, or a list with one material per face round the band.
    caps: (bottom, top) material or None for open."""
    used = []

    def idx(m):
        if m not in used:
            used.append(m)
        return used.index(m)
    bm = bmesh.new()
    V = [[bm.verts.new(p) for p in ring] for ring in rings]
    n = max(len(r) for r in rings)
    for b in range(len(rings) - 1):
        A, B = V[b], V[b + 1]
        for i in range(n):
            m = band_mats[b] if isinstance(band_mats[b], str) else band_mats[b][i]
            if len(A) == 1:
                f = bm.faces.new((A[0], B[(i + 1) % n], B[i]))
            elif len(B) == 1:
                f = bm.faces.new((A[i], A[(i + 1) % n], B[0]))
            else:
                f = bm.faces.new((A[i], A[(i + 1) % n], B[(i + 1) % n], B[i]))
            f.material_index = idx(m)
    if caps[0] and len(V[0]) > 2:
        bm.faces.new(list(reversed(V[0]))).material_index = idx(caps[0])
    if caps[1] and len(V[-1]) > 2:
        bm.faces.new(V[-1]).material_index = idx(caps[1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_obj(bm, used, smooth=smooth, tri=tri)


def ngon(r, z, n=8, rot=math.pi / 8, cx=0.0, cy=0.0):
    return [(cx + r * math.cos(rot + 2 * math.pi * i / n), cy + r * math.sin(rot + 2 * math.pi * i / n), z) for i in range(n)]


def transform(ob, mat4):
    bk.apply_transforms(ob, location=True)
    ob.data.transform(mat4)
    ob.data.update()
    return ob


def offset_polyline(pts, d):
    """Offset an open 2D polyline to its right by d (mitred corners)."""
    out = []
    for i, p in enumerate(pts):
        ns = []
        for a, b in ((pts[i - 1], p) if i > 0 else (None, None), (p, pts[i + 1]) if i < len(pts) - 1 else (None, None)):
            if a is None:
                continue
            dx, dy = b[0] - a[0], b[1] - a[1]
            L = math.hypot(dx, dy)
            ns.append((dy / L, -dx / L))
        nx, ny = sum(n[0] for n in ns) / len(ns), sum(n[1] for n in ns) / len(ns)
        k = math.hypot(nx, ny)
        nx, ny = nx / k, ny / k
        cos_half = nx * ns[0][0] + ny * ns[0][1]
        out.append((p[0] + nx * d / cos_half, p[1] + ny * d / cos_half))
    return out


def assemble(name, objs):
    ob = bk.join(objs)
    ob.name = ob.data.name = name
    bk.apply_transforms(ob, location=True)    # node at the world origin: the piece's origin
    ob.modifiers.clear()
    return ob


# ---------------------------------------------------------------------------------------------- pieces
def start_pad():
    P = [box((6.0, 6.0, 0.6), (0, 0, -0.6), "Frame", 0.08, 2),
         box((6.02, 6.02, 0.2), (0, 0, -0.44), "Trim"),
         box((5.4, 0.02, 0.1), (0, 3.0, -0.2), "Glow"),                     # glow line on the open front face
         box((4.8, 4.4, 0.015), (0, -0.3, 0), "Trim"),                     # deck inlay
         box((5.2, 0.3, 0.02), (0, 2.45, 0), "Glow")]                      # start line
    for yc in (-1.6, -0.4, 0.8):                                           # launch chevrons pointing +Y
        pts = [(-1.0, yc - 0.45), (0, yc + 0.45), (1.0, yc - 0.45), (1.0, yc - 0.83), (0, yc + 0.07), (-1.0, yc - 0.83)]
        P.append(prism(pts, 0.025, "Glow", axis="Z", offset=0.0))
    posts = [(sx * 2.85, y) for sx in (-1, 1) for y in (-2.85, -0.95, 0.95, 2.85)] + [(x, -2.85) for x in (-0.95, 0.95)]
    for x, y in posts:
        P.append(box((0.2, 0.2, 1.0), (x, y, 0), "Trim", 0.03))
    for sx in (-1, 1):
        P.append(box((0.24, 5.94, 0.18), (sx * 2.85, 0, 1.0), "Frame", 0.04))
        P.append(box((0.08, 5.7, 0.08), (sx * 2.85, 0, 0.5), "Glow"))
    P.append(box((5.42, 0.24, 0.18), (0, -2.85, 1.0), "Frame", 0.04))   # ends just inside the side rails
    P.append(box((5.7, 0.08, 0.08), (0, -2.85, 0.5), "Glow"))
    return assemble("start_pad", P)


def gate_ring():
    front = [(2.90, 0.00, "Glow"), (2.90, 0.12, "Frame"), (2.90, 0.17, "Frame"), (2.98, 0.25, "Frame"),
             (3.06, 0.25, "Trim"), (3.06, 0.20, "Glow"), (3.34, 0.20, "Trim"), (3.34, 0.25, "Frame"),
             (3.42, 0.25, "Frame"), (3.50, 0.17, "Trim"), (3.50, 0.00, None)]
    P = [revolve(mirror_profile(front), 48)]
    for a in (45, 135, 225, 315):
        R = Matrix.Rotation(-math.radians(a), 4, "Y")
        clamp = box((0.9, 0.7, 0.6), (3.2, 0, -0.3), "Trim", 0.04)
        pad = box((0.04, 0.4, 0.3), (3.66, 0, -0.15), "Glow")
        P += [transform(clamp, R), transform(pad, R)]
    return assemble("gate_ring", P)


def finish_arch():
    outer = [(-6.6, 0), (-6.6, 6.6), (-5.6, 8.0), (5.6, 8.0), (6.6, 6.6), (6.6, 0)]
    inner = [(5.3, 0), (5.3, 6.0), (4.6, 6.8), (-4.6, 6.8), (-5.3, 6.0), (-5.3, 0)]
    P = [prism(outer + inner, 1.0, "Frame", axis="Y", offset=-0.5, bevel=0.1, seg=2)]
    a = offset_polyline(inner, 0.12)
    b = offset_polyline(inner, 0.42)
    a[0], a[-1], b[0], b[-1] = (a[0][0], 0.6), (a[-1][0], 0.6), (b[0][0], 0.6), (b[-1][0], 0.6)
    P.append(prism(a + list(reversed(b)), 1.06, "Glow", axis="Y", offset=-0.53))
    for sx in (-1, 1):
        P.append(box((1.5, 1.5, 0.5), (sx * 6.05, 0, 0), "Trim", 0.05))
        P.append(cyl(0.18, 0.5, (sx * 5.0, 0, 8.0), "Trim"))
        P.append(cyl(0.24, 0.2, (sx * 5.0, 0, 8.5), "Glow"))
    for c in range(16):
        for r in range(2):
            if (c + r) % 2 == 0:
                for y in (0.51, -0.51):
                    P.append(box((0.5, 0.02, 0.3), (-4.0 + 0.25 + 0.5 * c, y, 7.3 + 0.3 * r), "Trim"))
    return assemble("finish_arch", P)


def portal_ring():
    front = [(3.50, 0.00, "Glow"), (3.50, 0.40, "Trim"), (3.62, 0.60, "Trim"), (3.90, 0.60, "Trim"),
             (3.90, 0.48, "Glow"), (4.18, 0.48, "Frame"), (4.18, 0.56, "Frame"), (4.36, 0.56, "Frame"),
             (4.50, 0.40, "Frame"), (4.50, 0.15, "Trim"), (4.50, 0.00, None)]
    P = [revolve(mirror_profile(front), 64)]
    for k in range(8):
        a = math.radians(22.5 + 45 * k)
        d, t = Vector((math.cos(a), 0, math.sin(a))), Vector((-math.sin(a), 0, math.cos(a)))

        def quad(r, w, dy):
            return [tuple(d * r + t * sw * w + Vector((0, sy * dy, 0))) for sw, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        P.append(loft([quad(4.35, 0.34, 0.5), quad(5.05, 0.17, 0.28)], ["Trim"], caps=("Trim", "Trim")))
        P.append(loft([quad(5.0, 0.17, 0.28), quad(5.3, 0.12, 0.22)], ["Glow"], caps=("Glow", "Glow")))
    return assemble("portal_ring", P)


def prop_rock(seed=11):
    rng = random.Random(seed)
    N = 22
    ph = [rng.uniform(0, math.tau) for _ in range(3)]
    ang = [math.tau * i / N + rng.uniform(-0.08, 0.08) for i in range(N)]
    R = [5.7 * (1 + 0.07 * math.sin(2 * a + ph[0]) + 0.05 * math.sin(3 * a + ph[1]) + rng.uniform(-0.04, 0.04))
         for a in ang]
    # (scale of R, z, centre drift x, y, jitter): a round belly that narrows into the main stalactite
    levels = [(1.00, 0.00, 0, 0, 0.0), (1.05, -0.5, 0, 0, 0.15), (0.98, -1.4, 0.1, 0.0, 0.3),
              (0.86, -2.5, 0.2, -0.1, 0.35), (0.66, -3.6, 0.3, -0.2, 0.35), (0.42, -4.7, 0.45, -0.25, 0.3),
              (0.22, -5.9, 0.55, -0.3, 0.2)]
    rings = []
    for li, (s_, z, dx, dy, j) in enumerate(levels):
        lump = [rng.uniform(0.9, 1.08) if li >= 2 else 1.0 for _ in range(N)]
        rings.append([(dx + R[i] * s_ * lump[i] * math.cos(ang[i]) + rng.uniform(-j, j),
                       dy + R[i] * s_ * lump[i] * math.sin(ang[i]) + rng.uniform(-j, j),
                       z + (rng.uniform(-j, j) * 0.8 if z < 0 else 0.0)) for i in range(N)])
    rings.append([(0.75, -0.4, -9.0)])
    P = [loft(list(reversed(rings)), ["Rock"] * len(levels), caps=(None, "Rock"), tri=True)]
    for k in range(5):                                      # smaller stalactites hanging below the belly
        a = math.tau * (k + 0.3) / 5 + rng.uniform(-0.25, 0.25)
        rr_ = rng.uniform(2.4, 3.4)
        cx, cy = rr_ * math.cos(a), rr_ * math.sin(a)
        top_r, depth = rng.uniform(1.0, 1.4), rng.uniform(5.5, 7.5)
        P.append(loft([[(cx * 1.1 + rng.uniform(-0.4, 0.4), cy * 1.1 + rng.uniform(-0.4, 0.4), -depth)],
                       [(x + rng.uniform(-0.1, 0.1), y + rng.uniform(-0.1, 0.1), -2.2) for x, y, _ in
                        ngon(top_r, 0, 6, rng.uniform(0, 1), cx, cy)]], ["Rock"], caps=(None, "Rock"), tri=True))
    for a, z, lean, L, r in ((0.6, -2.4, 105, 3.2, 0.5), (2.6, -3.0, 115, 2.8, 0.42), (4.4, -2.0, 100, 3.0, 0.45)):
        rad = 3.4                                           # crystal shards growing out of the flank
        P.append(crystal((rad * math.cos(a), rad * math.sin(a), z), r, L, lean, math.degrees(a), rng))
    return assemble("prop_rock", P)


def crystal(base, r, L, lean_deg, dir_deg, rng, sides=6):
    """Faceted crystal along +Z from `base`, leaning lean_deg toward the direction dir_deg (degrees from +X)."""
    rot = rng.uniform(0, 1)
    jit = [rng.uniform(0.88, 1.1) for _ in range(sides)]
    ring = lambda s, z: [(s * r * jit[i] * math.cos(rot + math.tau * i / sides), s * r * jit[i] * math.sin(rot + math.tau * i / sides), z)
                         for i in range(sides)]
    tip = [(rng.uniform(-0.08, 0.08) * r, rng.uniform(-0.08, 0.08) * r, L)]
    ob = loft([ring(0.8, -0.8), ring(1.0, 0.74 * L), tip], ["Crystal", "Crystal"], caps=("Crystal", None), tri=True)
    a = math.radians(dir_deg)
    R = Matrix.Rotation(math.radians(lean_deg), 4, Vector((-math.sin(a), math.cos(a), 0)))
    return transform(ob, Matrix.Translation(base) @ R)


def prop_spire(seed=5):
    rng = random.Random(seed)
    N = 12
    ang = [math.tau * i / N + rng.uniform(-0.1, 0.1) for i in range(N)]
    rad = [rng.uniform(0.9, 1.1) for _ in range(N)]
    levels = [(4.6, 0.0, 0.0), (4.2, 0.9, 0.25), (3.0, 2.0, 0.3), (1.7, 2.8, 0.2)]
    rings = [[(r * rad[i] * math.cos(ang[i]) + rng.uniform(-j, j), r * rad[i] * math.sin(ang[i]) + rng.uniform(-j, j),
               z + (rng.uniform(-j, j) if z > 0 else 0.0)) for i in range(N)] for r, z, j in levels]
    P = [loft(rings, ["Rock"] * 3, caps=("Rock", "Rock"), tri=True)]
    # (angle deg, distance from centre, lean deg, radius, length, base z)
    spec = [(0, 0.0, 3, 1.55, 23.6, 1.5), (20, 1.9, 17, 1.0, 14.0, 1.6), (140, 2.1, 22, 0.9, 11.0, 1.4),
            (250, 2.0, 20, 0.85, 12.0, 1.4), (80, 2.6, 33, 0.65, 7.5, 1.0), (195, 2.7, 35, 0.6, 6.5, 1.0),
            (310, 2.9, 40, 0.5, 5.0, 0.8), (110, 3.3, 48, 0.4, 3.6, 0.5)]
    for a, dist, lean, r, L, z in spec:
        ar = math.radians(a)
        c = crystal((dist * math.cos(ar), dist * math.sin(ar), z), r, L, lean, a, rng)
        low = min(v.co.z for v in c.data.vertices)
        if low < 0.02:                                       # a leaning root must not poke through the ground
            c.data.transform(Matrix.Translation((0, 0, 0.02 - low)))
        P.append(c)
    return assemble("prop_spire", P)


def prop_beacon():
    P = [loft([ngon(2.6, 0.0), ngon(3.0, 0.7), ngon(3.0, 1.0), ngon(2.5, 1.7)], ["Trim", "Glow", "Trim"], caps=("Trim", "Trim"))]
    rt = lambda z: 1.35 + (0.7 - 1.35) * (z - 1.7) / (14.8 - 1.7)

    def tower_ring(z):
        c = ngon(rt(z), z)
        out = []
        for k in range(8):
            a, b = Vector(c[k]), Vector(c[(k + 1) % 8])
            out += [tuple(a), tuple(a.lerp(b, 0.38)), tuple(a.lerp(b, 0.62))]
        return out
    mats = ["Glow" if (i % 3 == 1 and (i // 3) % 2 == 0) else "Frame" for i in range(24)]
    P.append(loft([tower_ring(1.6), tower_ring(14.8)], [mats], caps=(None, "Frame")))
    for z in (4.6, 8.4, 12.0):
        r = rt(z + 0.18) + 0.14
        P.append(loft([ngon(r - 0.06, z), ngon(r, z + 0.06), ngon(r, z + 0.3), ngon(r - 0.06, z + 0.36)],
                      ["Trim"] * 3, caps=("Trim", "Trim")))
    P.append(loft([ngon(0.85, 14.55), ngon(1.65, 14.85), ngon(1.65, 15.1)], ["Trim", "Trim"], caps=("Trim", "Trim")))
    P.append(loft([ngon(0.85, 15.1), ngon(0.85, 17.0)], ["Glow"]))
    for a in range(4):
        ar = math.radians(90 * a)
        P.append(box((0.16, 0.16, 1.9), (0.82 * math.cos(ar), 0.82 * math.sin(ar), 15.1), "Frame"))
    P.append(loft([ngon(1.15, 17.0), ngon(1.15, 17.3), ngon(0.12, 18.75)], ["Frame", "Frame"], caps=("Frame", "Frame")))
    P.append(cyl(0.07, 1.3, (0, 0, 18.5), "Trim", seg=8))
    P.append(loft([[(0, 0, 19.6)], ngon(0.2, 19.8, 4, 0), [(0, 0, 20.0)]], ["Glow", "Glow"]))
    return assemble("prop_beacon", P)


BUILD = {"start_pad": start_pad, "gate_ring": gate_ring, "finish_arch": finish_arch, "portal_ring": portal_ring,
         "prop_rock": prop_rock, "prop_beacon": prop_beacon, "prop_spire": prop_spire}

if __name__ == "__main__":
    bk.reset()
    make_mats()
    pieces = {n: BUILD[n]() for n in PIECES}
    bk.report()
    issues = []
    for n, ob in pieces.items():
        p = SPEC[n]
        res = bk.check_assembly({"parts": [p], "tol_cm": p.get("tol_cm", 2)}, ground=False)
        tris = bk.tri_count([ob])
        mats = sorted({s.material.name for s in ob.material_slots})
        print("PIECE %-12s %5d tris  mats %s  %s" % (n, tris, mats, "OK" if res["ok"] else res["issues"]))
        if not res["ok"]:
            issues += res["issues"]
        if tris > MAX_TRIS:
            issues.append("%s: %d tris > %d" % (n, tris, MAX_TRIS))
        if sorted(p["materials"]) != mats:
            issues.append("%s: materials %s, expected %s" % (n, mats, sorted(p["materials"])))
    print("KIT ISSUES:", issues or "none")
    bk.save_blend(os.path.join(ROOT, "build", "model.blend"))
    want = bk.args() or PIECES
    for n in want:
        bk.render_views(os.path.join(ROOT, "build", n), objs=[pieces[n]], label=n)
    if not bk.args():
        x = 0.0                                    # lineup: temporary offsets for one overview image
        for n in PIECES:
            lo, hi = bk.bounds([pieces[n]])
            pieces[n].location.x = x - lo.x
            pieces[n].location.z = -lo.z
            x += (hi.x - lo.x) + 3
        bk.world("#c4ccd2", 0.8)
        bk.sun(3.0, elevation=40, azimuth=-30)
        bk.setup_render(size=(640, 320))
        bk.camera((0.35, -1.0, 0.25), list(pieces.values()), lens=50, margin=1.05)
        bk.render(os.path.join(ROOT, "build", "lineup.png"), label="kit lineup (temporary spacing)", size=(640, 320))
