"""The doubloon's relief artwork as plain 2D geometry (no bpy), so it can be designed and checked fast.
Front-view cm with the coin centre at (0, 0): x right, z up. build.py turns every Shape into a solid with
drafted, rounded walls (RELIEF profiles).

A Shape is an outline that can be inset (the same vertex count at every inset, so walls are quad rows)
plus the faces that cap its top. Ribbons (strokes along a spine) cap with a quad strip, convex shapes
with one polygon."""
import math

FIELD_R = 1.80          # inside the border ring: every relief stays within this
HORIZON = -0.62


# ------------------------------------------------------------------------------------------------ curves
def spline(points, n=8, closed=False):
    """Catmull-Rom curve through points [(x, z)], n samples per segment (as holdkit.spline)."""
    P = list(points)
    m = len(P)
    out = []
    segs = m if closed else m - 1
    for i in range(segs):
        p0 = P[(i - 1) % m] if (closed or i > 0) else P[0]
        p1, p2 = P[i % m], P[(i + 1) % m]
        p3 = P[(i + 2) % m] if (closed or i + 2 < m) else P[-1]
        for j in range(n):
            t = j / n
            t2, t3 = t * t, t * t * t
            out.append(tuple(0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2
                                    + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3) for k in range(2)))
    if not closed:
        out.append(tuple(P[-1]))
    return out


def resample(poly, count):
    """`count` points evenly spaced by arc length along an open polyline."""
    d = [0.0]
    for a, b in zip(poly, poly[1:]):
        d.append(d[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    L = d[-1]
    out, j = [], 0
    for i in range(count):
        s = L * i / (count - 1)
        while j < len(d) - 2 and d[j + 1] < s:
            j += 1
        seg = d[j + 1] - d[j] or 1.0
        t = (s - d[j]) / seg
        a, b = poly[j], poly[j + 1]
        out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
    return out


def frames(spine):
    """Unit tangent and left normal at every spine point."""
    T, N = [], []
    n = len(spine)
    for i in range(n):
        a, b = spine[max(i - 1, 0)], spine[min(i + 1, n - 1)]
        tx, tz = b[0] - a[0], b[1] - a[1]
        ln = math.hypot(tx, tz) or 1.0
        T.append((tx / ln, tz / ln))
        N.append((-tz / ln, tx / ln))
    return T, N


def area(poly):
    return 0.5 * sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(poly, poly[1:] + poly[:1]))


# ------------------------------------------------------------------------------------------------ shapes
class Ribbon:
    """A stroke along `spine` between lateral offsets lo[i] < hi[i] (left normal positive), round caps."""

    def __init__(self, spine, lo, hi, capn=6):
        self.spine, self.lo, self.hi, self.capn = spine, lo, hi, capn
        self.T, self.N = frames(spine)

    def outline(self, d=0.0):
        S, T, N, lo, hi, c = self.spine, self.T, self.N, self.lo, self.hi, self.capn
        M = len(S)
        L = [(S[i][0] + N[i][0] * (hi[i] - d), S[i][1] + N[i][1] * (hi[i] - d)) for i in range(M)]
        R = [(S[i][0] + N[i][0] * (lo[i] + d), S[i][1] + N[i][1] * (lo[i] + d)) for i in range(M)]

        def cap(i, sign):
            m = (lo[i] + hi[i]) / 2
            r = max((hi[i] - lo[i]) / 2 - d, 1e-4)
            cx, cz = S[i][0] + N[i][0] * m, S[i][1] + N[i][1] * m
            pts = []
            for k in range(1, c):
                a = math.pi * k / c
                u, w = math.cos(a), math.sin(a) * sign
                pts.append((cx + r * (N[i][0] * u * sign + T[i][0] * w), cz + r * (N[i][1] * u * sign + T[i][1] * w)))
            return pts
        return L + cap(M - 1, 1) + R[::-1] + cap(0, -1)

    def cap_faces(self):
        M, c = len(self.spine), self.capn
        Li = list(range(M))
        E = list(range(M, M + c - 1))
        Ri = list(range(M + c - 1 + M - 1, M + c - 2, -1))      # R[i] index
        Sc = list(range(2 * M + c - 1, 2 * M + 2 * c - 2))
        faces = [(Li[i], Li[i + 1], Ri[i + 1], Ri[i]) for i in range(M - 1)]
        faces.append(tuple([Li[-1]] + E + [Ri[-1]]))
        faces.append(tuple([Ri[0]] + Sc + [Li[0]]))
        return faces


class Convex:
    """A convex polygon; insets by moving every edge inward."""

    def __init__(self, pts):
        self.pts = list(pts) if area(pts) > 0 else list(pts)[::-1]   # CCW

    def outline(self, d=0.0):
        P = self.pts
        n = len(P)
        if d == 0:
            return list(P)
        lines = []
        for i in range(n):
            a, b = P[i], P[(i + 1) % n]
            tx, tz = b[0] - a[0], b[1] - a[1]
            ln = math.hypot(tx, tz)
            nx, nz = -tz / ln, tx / ln                         # inward for CCW
            lines.append(((a[0] + nx * d, a[1] + nz * d), (tx / ln, tz / ln)))
        out = []
        for i in range(n):
            (p, u), (q, v) = lines[i - 1], lines[i]
            den = u[0] * v[1] - u[1] * v[0]
            if abs(den) < 1e-9:
                out.append(q)
                continue
            t = ((q[0] - p[0]) * v[1] - (q[1] - p[1]) * v[0]) / den
            out.append((p[0] + u[0] * t, p[1] + u[1] * t))
        return out

    def cap_faces(self):
        return [tuple(range(len(self.pts)))]


# ------------------------------------------------------------------------------------------------ front
def smooth01(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def lerp_keys(keys, t):
    """Piecewise smooth interpolation of [(t, v), ...]."""
    if t <= keys[0][0]:
        return keys[0][1]
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if t <= t1:
            return v0 + (v1 - v0) * smooth01((t - t0) / (t1 - t0))
    return keys[-1][1]


# spine of the crest, from the foot on the horizon (left) up, over the top and down into the curl (right)
WAVE_CTRL = [(x * 1.06, z * 1.06) for x, z in (
    (-1.12, HORIZON + 0.12), (-1.28, -0.12), (-1.18, 0.45), (-0.82, 0.93), (-0.25, 1.22), (0.38, 1.20), (0.88, 0.92),
    (1.13, 0.47), (1.08, 0.04), (0.82, -0.16), (0.55, -0.06), (0.47, 0.18), (0.60, 0.33), (0.76, 0.26))]


def wave_spine(count=110):
    return resample(spline(WAVE_CTRL, 10), count)


def claws(t, t0=0.27, t1=0.70, n=5, h=0.14):
    """Forward-leaning foam claws on the outer edge of the crest between t0 and t1."""
    if t < t0 or t > t1:
        return 0.0
    u = (t - t0) / (t1 - t0) * n
    f = u - math.floor(u)
    lobe = math.sin(math.pi * f ** 2.4) ** 2                  # rises slowly, drops fast: leans toward the curl
    fade = math.sin(math.pi * (t - t0) / (t1 - t0)) ** 0.5
    return h * lobe * fade


def sub_spine(spine, t0, t1, count):
    n = len(spine) - 1
    a, b = int(round(t0 * n)), int(round(t1 * n))
    return resample(spine[a:b + 1], count)


def wave():
    """Three strips: the crest (outer, full length, claws, ends in the curl), a middle line and an inner
    line that start higher and end earlier, like the cut lines of a woodblock wave."""
    S = wave_spine(110)
    M = len(S)
    ts = [i / (M - 1) for i in range(M)]
    # crest: outer edge at +W/2 (plus claws), inner edge at -W/2; width tapers into the curl
    wk = [(0, 0.30), (0.3, 0.36), (0.55, 0.30), (0.78, 0.22), (0.92, 0.15), (1.0, 0.11)]
    W = [lerp_keys(wk, t) for t in ts]
    crest = Ribbon(S, [-w / 2 for w in W], [w / 2 + claws(t) for w, t in zip(W, ts)], capn=6)
    strips = [crest]
    # middle and inner lines follow the crest on its inner (barrel) side, 0.06 grooves between
    for off, wid, t0, t1, cnt in ((0.145, 0.17, 0.05, 0.74, 66), (0.355, 0.13, 0.13, 0.52, 40)):
        S2 = sub_spine(S, t0, t1, cnt)
        _, N2 = frames(S2)
        ts2 = [t0 + (t1 - t0) * i / (cnt - 1) for i in range(cnt)]
        u2 = [i / (cnt - 1) for i in range(cnt)]
        taper = [lerp_keys([(0, 0.72), (0.2, 1.0), (0.8, 1.0), (1.0, 0.72)], u) for u in u2]
        Wc = [lerp_keys(wk, t) for t in ts2]
        cen = [(S2[i][0] - N2[i][0] * (Wc[i] / 2 + off), S2[i][1] - N2[i][1] * (Wc[i] / 2 + off)) for i in range(cnt)]
        w = [wid * k for k in taper]
        strips.append(Ribbon(cen, [-x / 2 for x in w], [x / 2 for x in w], capn=5))
    return strips


def spray():
    """Three foam drops flung off the crest, up and right of the curl."""
    out = []
    for (x, z, r) in ((1.30, 0.86, 0.075), (1.42, 0.55, 0.06), (1.17, 1.12, 0.055)):
        out.append(Convex([(x + r * math.cos(2 * math.pi * k / 10), z + r * math.sin(2 * math.pi * k / 10)) for k in range(10)]))
    return out


SUN_C = (-0.04, HORIZON)
SUN_R = 0.46


def inside(p, poly):
    x, z = p
    c = False
    for (x1, z1), (x2, z2) in zip(poly, poly[1:] + poly[:1]):
        if (z1 > z) != (z2 > z) and x < x1 + (z - z1) * (x2 - x1) / (z2 - z1):
            c = not c
    return c


def seg_dist(p, a, b):
    vx, vz = b[0] - a[0], b[1] - a[1]
    L2 = vx * vx + vz * vz or 1e-12
    t = max(0.0, min(1.0, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vz) / L2))
    return math.hypot(p[0] - a[0] - vx * t, p[1] - a[1] - vz * t)


def clearance(pts, polys):
    """Smallest distance from any of pts to the polygons (negative when inside one)."""
    best = 1e9
    for poly in polys:
        for p in pts:
            d = min(seg_dist(p, a, b) for a, b in zip(poly, poly[1:] + poly[:1]))
            best = min(best, -d if inside(p, poly) else d)
    return best


def sun(keep_clear=None, gap=0.07):
    """A half disc on the horizon and up to nine tapered rays (alternating long and short), each shortened
    until it keeps `gap` from the outlines in keep_clear (the wave strips), or left out if it cannot."""
    cx, cz = SUN_C
    cz += 0.025
    disc = Convex([(cx + SUN_R * math.cos(math.pi * k / 16), cz + SUN_R * math.sin(math.pi * k / 16)) for k in range(17)])
    rays = []
    for k in range(9):
        a = math.radians(22 + 136 * k / 8)
        r0 = SUN_R + 0.09
        r1 = SUN_R + (0.44 if k % 2 == 0 else 0.30)
        w0, w1 = 0.075, 0.045
        u, n = (math.cos(a), math.sin(a)), (-math.sin(a), math.cos(a))

        def ray(r1):
            p = lambda r, w: (cx + u[0] * r + n[0] * w, cz + u[1] * r + n[1] * w)
            return [p(r0, -w0), p(r1, -w1), p(r1 + 0.03, 0), p(r1, w1), p(r0, w0)]
        def clear(r1):
            return min(clearance(ray(r1), keep_clear), min(clearance(poly, [ray(r1)]) for poly in keep_clear))
        while keep_clear and r1 > r0 + 0.12 and clear(r1) < gap:
            r1 -= 0.01
        if keep_clear and clear(r1) < gap:
            continue                                            # no room under the curl: leave this ray out
        rays.append(Convex(ray(r1)))
    return [disc], rays


def sea():
    """Three wavy swell bands under the horizon, each clipped inside the field circle."""
    out = []
    for j, (z, amp, ph) in enumerate(((HORIZON - 0.19, 0.035, 0.0), (HORIZON - 0.45, 0.04, 1.6), (HORIZON - 0.71, 0.035, 3.0))):
        half = math.sqrt(max(FIELD_R ** 2 - (z - 0.06) ** 2, 0)) - 0.16
        n = 44 - j * 6
        spine = [(-half + 2 * half * i / (n - 1), 0.0) for i in range(n)]
        spine = [(x, z + amp * math.sin(2 * math.pi * x / 0.62 + ph)) for x, _ in spine]
        w = 0.13 - 0.01 * j
        out.append(Ribbon(spine, [-w / 2] * n, [w / 2] * n, capn=5))
    return out


# ------------------------------------------------------------------------------------------------ back
ROSE_RING = (1.08, 1.16)


def rose_points():
    """[(tip, left corner, right corner, ridge height at the centre)] for the eight points (cm), N up."""
    pts = []
    for k in range(8):
        a = math.pi / 2 - k * math.pi / 4
        card = k % 2 == 0
        L, hw, at = (1.50, 0.27, 0.36) if card else (0.98, 0.20, 0.30)
        u, n = (math.cos(a), math.sin(a)), (-math.sin(a), math.cos(a))
        tip = (u[0] * L, u[1] * L)
        cl = (u[0] * at + n[0] * hw, u[1] * at + n[1] * hw)
        cr = (u[0] * at - n[0] * hw, u[1] * at - n[1] * hw)
        pts.append((tip, cl, cr, card))
    return pts


def all_front():
    w = wave()
    disc, rays = sun([r.outline(0) for r in w])
    return {"wave": w + spray(), "sun": rays, "sun_disc": disc, "sea": sea()}
