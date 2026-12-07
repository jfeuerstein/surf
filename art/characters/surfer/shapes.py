"""Shape builders for the surfer's armour segments. Everything is in centimetres here and written to the
mesh in metres. A segment is a loft of superellipse rings along a local z axis; a Frame places that
local axis in the world (origin, z direction, x hint = the segment's "front")."""
import math
import bmesh
import bpy
from mathutils import Matrix, Vector
import blkit as bk

CM = 0.01


def sec(a, n):
    """Unit superellipse point at angle a (radians); n = 2 is an ellipse, 4 a rounded square."""
    c, s = math.cos(a), math.sin(a)
    e = 2.0 / n
    return math.copysign(abs(c) ** e, c), math.copysign(abs(s) ** e, s)


class Frame:
    """Local frame: origin (cm), local z along `z`, local x = xhint made perpendicular, y = z x x."""

    def __init__(self, origin, z=(0, 0, 1), xhint=(1, 0, 0)):
        self.o = Vector(origin)
        zz = Vector(z).normalized()
        x = Vector(xhint)
        x = (x - zz * x.dot(zz))
        if x.length < 1e-6:
            x = Vector((0, 1, 0)) - zz * zz.y
        x.normalize()
        y = zz.cross(x)
        self.x, self.y, self.z = x, y, zz
        self.m = Matrix((x, y, zz)).transposed()

    def world(self, v):
        return self.o + self.m @ Vector(v)


def between(p0, p1, xhint=(1, 0, 0)):
    p0, p1 = Vector(p0), Vector(p1)
    return Frame(p0, p1 - p0, xhint), (p1 - p0).length


class Loft:
    """Rings (z, rx, ry, cx, cy) in local cm, linearly interpolated along z."""

    def __init__(self, rings, n=2.0, frame=None):
        self.rings = sorted([tuple(r) + (0.0,) * (5 - len(r)) for r in rings])
        self.n = n
        self.frame = frame or Frame((0, 0, 0))

    def at(self, z):
        R = self.rings
        if z <= R[0][0]:
            return R[0]
        for a, b in zip(R, R[1:]):
            if z <= b[0]:
                t = (z - a[0]) / max(b[0] - a[0], 1e-9)
                return tuple(a[i] + (b[i] - a[i]) * t for i in range(5))
        return R[-1]

    def local(self, a_deg, z, d=0.0):
        _, rx, ry, cx, cy = self.at(z)
        c, s = sec(math.radians(a_deg), self.n)
        return Vector((cx + (rx + d) * c, cy + (ry + d) * s, z))

    def point(self, a_deg, z, d=0.0):
        return self.frame.world(self.local(a_deg, z, d))


def rprof(L, r0, r1, e0=1.0, e1=1.0, bulge=(0.0, 0.0), bpow=1.0, shift=(0.0, 0.0), nend=2, nmid=3):
    """Rings of a rounded, tapered pod from z = 0 to L. r0/r1 = (rx, ry) at the bottom/top, e0/e1 the
    edge radius at each end (a radius >= the ring radius gives a dome). bulge is added along the length
    as sin(pi * s**bpow); shift moves the ring centre with the same profile (a calf behind a shin)."""

    def radii(z):
        s = min(max(z / L, 0.0), 1.0)
        b = math.sin(math.pi * s ** bpow) if s > 0 else 0.0
        return (r0[0] + (r1[0] - r0[0]) * s + bulge[0] * b, r0[1] + (r1[1] - r0[1]) * s + bulge[1] * b,
                shift[0] * b, shift[1] * b)

    def ring(z, inset):
        rx, ry, cx, cy = radii(z)
        m = min(rx, ry)
        inset = min(inset, m - 0.06)
        return (z, rx - inset, ry - inset, cx, cy)

    n0, n1 = (nend, nend) if isinstance(nend, int) else nend
    out = []
    for k in range(n0 + 1):  # bottom edge, from the cap outward
        p = math.radians(-90 + 90 * k / n0)
        out.append(ring(e0 * (1 + math.sin(p)), e0 * (1 - math.cos(p))))
    for k in range(1, nmid + 1):
        z = e0 + (L - e0 - e1) * k / (nmid + 1)
        out.append(ring(z, 0.0))
    for k in range(n1 + 1):
        p = math.radians(90 * k / n1)
        out.append(ring(L - e1 + e1 * math.sin(p), e1 * (1 - math.cos(p))))
    clean = []
    for r in out:
        if not clean or r[0] - clean[-1][0] > 1e-4:
            clean.append(r)
    return clean


def _finish(name, bm):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bk.new_object(name, bm)


def solid(name, rings, n=2.0, seg=16, frame=None, a0=0.0):
    """Closed loft: ring quads plus a fan cap at each end."""
    lf = Loft(rings, n, frame)
    bm = bmesh.new()
    vr_all = []
    for (z, rx, ry, cx, cy) in lf.rings:
        vr = []
        for i in range(seg):
            c, s = sec(2 * math.pi * i / seg + math.radians(a0), n)
            vr.append(bm.verts.new(lf.frame.world((cx + rx * c, cy + ry * s, z)) * CM))
        vr_all.append(vr)
    for r0, r1 in zip(vr_all, vr_all[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
    for vr, rg, top in ((vr_all[0], lf.rings[0], False), (vr_all[-1], lf.rings[-1], True)):
        c = bm.verts.new(lf.frame.world((rg[3], rg[4], rg[0])) * CM)
        for i in range(seg):
            j = (i + 1) % seg
            bm.faces.new((vr[i], vr[j], c) if top else (vr[j], vr[i], c))
    return _finish(name, bm), lf


def _cols(n, e):
    """0, e, interior..., 1-e, 1 (edge columns get the rounded falloff)."""
    inner = [e + (1 - 2 * e) * i / n for i in range(n + 1)]
    return [0.0] + inner + [1.0]


def _orient(bm, faces, p, q):
    """Create the faces; flip them all if the first one faces against the direction p -> q."""
    v = faces[0]
    n = (v[1].co - v[0].co).cross(v[-1].co - v[0].co)
    flip = n.dot(q - p) < 0
    for f in faces:
        bm.faces.new(tuple(reversed(f)) if flip else f)


def strip(name, surf, nu=3, ns=4, d_out=0.35, d_in=0.4, edge=0.35, eu=0.1, es=0.06):
    """Raised plate on a surface, open at the back (the back is buried in the part it sits on).
    surf(u, s, d) -> world point in cm for u across, s along (both 0..1) at offset d from the surface.
    The border rows/columns sit at edge * d_out: a soft chamfered rim without a bevel modifier."""
    us, ss = _cols(nu, eu), _cols(ns, es)
    bm = bmesh.new()
    O = [[None] * len(ss) for _ in us]
    for i, u in enumerate(us):
        fu = edge if i in (0, len(us) - 1) else 1.0
        for j, s in enumerate(ss):
            fs = edge if j in (0, len(ss) - 1) else 1.0
            O[i][j] = bm.verts.new(surf(u, s, d_out * fu * fs) * CM)
    nu1, ns1 = len(us) - 1, len(ss) - 1
    border = [(i, 0) for i in range(nu1)] + [(nu1, j) for j in range(ns1)] + \
             [(i, ns1) for i in range(nu1, 0, -1)] + [(0, j) for j in range(ns1, 0, -1)]
    B = {ij: bm.verts.new(surf(us[ij[0]], ss[ij[1]], -d_in) * CM) for ij in border}
    faces = [(O[i][j], O[i + 1][j], O[i + 1][j + 1], O[i][j + 1]) for i in range(nu1) for j in range(ns1)]
    for k in range(len(border)):
        a, b = border[k], border[(k + 1) % len(border)]
        faces.append((O[b[0]][b[1]], O[a[0]][a[1]], B[a], B[b]))
    _orient(bm, faces, surf(us[0], ss[0], -1.0) * CM, surf(us[0], ss[0], 1.0) * CM)
    return bk.new_object(name, bm)


def loft_strip(name, lf, uv, **kw):
    """strip() on a Loft: uv(u, s) -> (angle in degrees, local z)."""
    def surf(u, s, d):
        a, z = uv(u, s)
        return lf.point(a, z, d)
    return strip(name, surf, **kw)


def band(name, lf, z0, z1, d_out=0.3, d_in=0.4, seg=16, edge=0.4, a0=0.0):
    """Ring standing proud of a loft between local z0 and z1, soft top and bottom rims, open inside."""
    e = min(0.35 * (z1 - z0), 0.5)
    rows = [(z0, d_out * edge), (z0 + e, d_out), (z1 - e, d_out), (z1, d_out * edge)]
    bm = bmesh.new()
    O = [[bm.verts.new(lf.point(a0 + 360.0 * i / seg, z, d) * CM) for i in range(seg)] for z, d in rows]
    I = [[bm.verts.new(lf.point(a0 + 360.0 * i / seg, z, -d_in) * CM) for i in range(seg)] for z in (z0, z1)]
    faces = []
    for r0, r1 in zip(O, O[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            faces.append((r0[i], r0[j], r1[j], r1[i]))
    for i in range(seg):
        j = (i + 1) % seg
        faces.append((O[0][j], O[0][i], I[0][i], I[0][j]))
        faces.append((O[-1][i], O[-1][j], I[1][j], I[1][i]))
    _orient(bm, faces, lf.point(a0, z0, -1.0) * CM, lf.point(a0, z0, 1.0) * CM)
    return bk.new_object(name, bm)


def path_strip(name, pts, normals, side, width, nu=2, **kw):
    """strip() along a polyline (world cm) with outward normals and a sideways axis: a crest or rib."""
    acc = [0.0]
    for a, b in zip(pts, pts[1:]):
        acc.append(acc[-1] + (b - a).length)
    tot = acc[-1]

    def at(s):
        t = s * tot
        for k in range(len(pts) - 1):
            if t <= acc[k + 1] or k == len(pts) - 2:
                f = (t - acc[k]) / max(acc[k + 1] - acc[k], 1e-9)
                p = pts[k].lerp(pts[k + 1], f)
                nrm = normals[k].lerp(normals[k + 1], f).normalized()
                return p, nrm
        return pts[-1], normals[-1]

    def surf(u, s, d):
        p, nrm = at(s)
        return p + side * ((u - 0.5) * width) + nrm * d
    return strip(name, surf, nu=nu, ns=kw.pop("ns", len(pts) + 2), **kw)


def mirror_y(ob, name):
    """Mirrored copy across the y = 0 plane (right side from left side)."""
    me = ob.data.copy()
    me.transform(Matrix.Scale(-1, 4, (0, 1, 0)))
    me.flip_normals()
    bk.remove_named(name)
    me.name = name
    o2 = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o2)
    return o2
