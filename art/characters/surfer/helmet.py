"""Surf helmet (rounded shell with a short peak) and wraparound goggles for the v2 surfer.
Everything is written in the neutral pose around the hood ellipsoid of sdf solids (cm), then carried
into the stance by the head bone's matrix. Both are rigid on the head bone."""
import math
import bmesh
from mathutils import Matrix, Vector
import blkit as bk
from shapes import strip

CM = 0.01
HOOD_C = Vector((1.4, 0.0, 160.5))   # must match the head ellipsoid in body.solids()
HOOD_R = Vector((11.0, 9.7, 11.3))
SHELL_C = Vector((1.2, 0.0, 160.6))
SHELL_R = Vector((12.4, 11.0, 13.4))
SHELL_T = 1.0                         # shell thickness
RIM_FRONT, RIM_SIDE, RIM_BACK = 165.0, 156.4, 157.0


def smoothstep(a, b, x):
    t = min(max((x - a) / (b - a), 0.0), 1.0)
    return t * t * (3 - 2 * t)


def rim_z(th):
    """Height of the helmet's lower edge at azimuth th (degrees, 0 = front): flat over the brow, down
    over the ears, a little up at the nape."""
    a = abs((th + 180) % 360 - 180)
    front = 1.0 - smoothstep(38, 96, a)
    back = smoothstep(115, 175, a)
    return RIM_SIDE + (RIM_FRONT - RIM_SIDE) * front + (RIM_BACK - RIM_SIDE) * back


def ell_point(c, r, th, z, d=0.0):
    """Point of the ellipsoid (c, r) at azimuth th (deg) and height z, pushed d cm along its normal."""
    k = math.sqrt(max(1.0 - ((z - c.z) / r.z) ** 2, 1e-6))
    a = math.radians(th)
    p = Vector((c.x + r.x * k * math.cos(a), c.y + r.y * k * math.sin(a), z))
    n = Vector(((p.x - c.x) / r.x ** 2, (p.y - c.y) / r.y ** 2, (p.z - c.z) / r.z ** 2)).normalized()
    return p + n * d, n


def ell_elev(c, r, th, phi, d=0.0):
    """Ellipsoid point by azimuth and elevation (deg) of the parametric sphere."""
    a, e = math.radians(th), math.radians(phi)
    p = Vector((c.x + r.x * math.cos(e) * math.cos(a), c.y + r.y * math.cos(e) * math.sin(a), c.z + r.z * math.sin(e)))
    n = Vector(((p.x - c.x) / r.x ** 2, (p.y - c.y) / r.y ** 2, (p.z - c.z) / r.z ** 2)).normalized()
    return p + n * d


def shell(name, M, seg=32, rows=7):
    """Closed helmet shell: outer dome from the rim to the crown, a rounded lip, a shallower inner dome."""
    bm = bmesh.new()
    rin = SHELL_R - Vector((SHELL_T,) * 3)

    def phi_of(th, c, r, z):
        return math.degrees(math.asin(max(min((z - c.z) / r.z, 1.0), -1.0)))

    def ring(c, r, frac, dz=0.0):
        out = []
        for i in range(seg):
            th = 360.0 * i / seg
            p0 = phi_of(th, c, r, rim_z(th) + dz)
            ph = p0 + (88.0 - p0) * frac
            out.append(bm.verts.new(M @ (ell_elev(c, r, th, ph) * CM)))
        return out

    # outer rows: dense near the rim (soft lip), sparser on the dome
    fr = [0.0, 0.04] + [0.04 + 0.96 * (k / (rows - 1)) ** 1.15 for k in range(1, rows)]
    outer = [ring(SHELL_C, SHELL_R, f, dz=0.0) for f in fr]
    lip = []  # the rim: halfway between outer and inner, a little below both
    for i in range(seg):
        th = 360.0 * i / seg
        a = outer[0][i].co
        z = rim_z(th) - 0.35
        po, _ = ell_point(SHELL_C, SHELL_R - Vector((SHELL_T * 0.5,) * 3), th, z)
        lip.append(bm.verts.new(M @ (po * CM)))
    inner = [ring(SHELL_C, rin, f, dz=0.0) for f in (0.0, 0.25, 0.6)]
    top_o = bm.verts.new(M @ (Vector((SHELL_C.x, SHELL_C.y, SHELL_C.z + SHELL_R.z)) * CM))
    top_i = bm.verts.new(M @ (Vector((SHELL_C.x, SHELL_C.y, SHELL_C.z + rin.z * 0.97)) * CM))
    faces = []

    def bridge(r0, r1):
        for i in range(seg):
            j = (i + 1) % seg
            faces.append((r0[i], r0[j], r1[j], r1[i]))

    for r0, r1 in zip(outer, outer[1:]):
        bridge(r0, r1)
    for i in range(seg):
        j = (i + 1) % seg
        faces.append((outer[-1][i], outer[-1][j], top_o))
    bridge(lip, outer[0])
    bridge(inner[0], lip)
    for r0, r1 in zip(inner, inner[1:]):
        bridge(r1, r0)
    for i in range(seg):
        j = (i + 1) % seg
        faces.append((inner[-1][j], inner[-1][i], top_i))
    for f in faces:
        bm.faces.new(f)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bk.new_object(name, bm)


def peak(name, M, half_deg=50, nu=10, length=6.0, droop=8, thick=0.9):
    """Short brim over the brow: root on the shell just above the rim, tip pushed out and down."""
    def surf(u, s, d):
        th = -half_deg + 2 * half_deg * u
        z = rim_z(th) + 0.4
        root, n = ell_point(SHELL_C, SHELL_R, th, z, -0.6)
        out = Vector((n.x, n.y, 0.0)).normalized()
        L = length * (1.0 - (abs(th) / (half_deg + 2)) ** 2.2) ** 0.5
        dirn = (out * math.cos(math.radians(droop)) - Vector((0, 0, math.sin(math.radians(droop))))).normalized()
        up = dirn.cross(Vector((-out.y, out.x, 0.0))).normalized()  # normal of the brim plate
        if up.z < 0:
            up = -up
        p = root + dirn * ((L + 0.6) * s)
        return M @ ((p + up * d) * (1.0 / 1.0))

    # strip() wants cm in and multiplies by CM itself, so hand it neutral cm and transform after
    ob = strip(name, lambda u, s, d: surf(u, s, d), nu=nu, ns=3, d_out=thick * 0.5, d_in=thick * 0.5, edge=0.5,
               eu=0.06, es=0.12)
    return ob


def goggles(name, frame=False, half_deg=82, nu=16):
    """Wraparound lens across the eyes, proud of the hood, its ends tucked under the helmet's sides.
    frame=True: the slightly larger rim behind the lens (it gives the dark lens an edge that reads)."""
    m = 0.75 if frame else 0.0
    hd = half_deg + (5.0 if frame else 0.0)

    def surf(u, s, d):
        th = -hd + 2 * hd * u
        a = abs(th) / hd
        z0 = 156.5 + 1.6 * a ** 1.5 - m
        z1 = 163.6 - 1.2 * a ** 2 + m
        p, _ = ell_point(HOOD_C, HOOD_R, th, z0 + (z1 - z0) * s, 0.5 + d)
        return p
    return strip(name, surf, nu=nu, ns=3, d_out=0.45 if frame else 0.8, d_in=0.9, edge=0.45, eu=0.03, es=0.12)


def place(ob, M):
    """Carry a mesh built in neutral cm (strip() already scaled it to metres) by the head matrix."""
    ob.data.transform(M)
    ob.data.update()
    return ob


def build(G):
    M = G["head"]
    sh = shell("surfer_helmet", M)
    pk = peak("surfer_peak", Matrix.Identity(4))
    place(pk, M)
    gf = place(goggles("surfer_goggle_frame", frame=True), M)
    gg = place(goggles("surfer_goggles"), M)
    return sh, pk, gf, gg
