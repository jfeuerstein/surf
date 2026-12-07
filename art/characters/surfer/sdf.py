"""Signed distance functions for the surfer's body, evaluated with numpy on many points at once.

The body is a smooth union of simple solids (ellipsoids, round cones, rounded boxes, capsules). Every
solid is written in the NEUTRAL build pose (parts.json joints, centimetres) and belongs to one bone.
To evaluate it in the riding stance, the query points are carried back into the neutral pose through
that bone's inverse stance matrix, so the union is posed exactly like the skeleton (a knee solid bends
with the shin, a calf follows the shin, and so on)."""
import numpy as np


def _len(v):
    return np.sqrt((v * v).sum(axis=1))


def smin(a, b, k):
    """Polynomial smooth minimum: a fillet of about k cm where two solids meet."""
    if k <= 0:
        return np.minimum(a, b)
    h = np.clip(k - np.abs(a - b), 0.0, None) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


def ellipsoid(q, c, r):
    """Approximate distance to an axis-aligned ellipsoid (iq's bound, exact on the surface)."""
    r = np.asarray(r, float)
    p = (q - np.asarray(c, float)) / r
    k0 = _len(p)
    k1 = _len(p / r)
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)


def round_cone(q, a, b, ra, rb):
    """Sphere of radius ra at a swept into a sphere of radius rb at b (tapered capsule)."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    ba = b - a
    l2 = ba.dot(ba)
    rr = ra - rb
    a2 = l2 - rr * rr
    il2 = 1.0 / l2
    pa = q - a
    y = pa @ ba
    z = y - l2
    xv = pa * l2 - np.outer(y, ba)
    x2 = (xv * xv).sum(axis=1)
    y2 = y * y * l2
    z2 = z * z * l2
    k = np.sign(rr) * rr * rr * x2
    d_top = np.sqrt(x2 + z2) * il2 - rb
    d_bot = np.sqrt(x2 + y2) * il2 - ra
    d_mid = (np.sqrt(np.maximum(x2 * a2 * il2, 0.0)) + y * rr) * il2 - ra
    return np.where(np.sign(z) * a2 * z2 > k, d_top, np.where(np.sign(y) * a2 * y2 < k, d_bot, d_mid))


def round_box(q, c, axes, half, r):
    """Box with rounded edges. axes = three unit vectors (rows) of its local frame, half = half sizes."""
    R = np.asarray(axes, float)
    p = (q - np.asarray(c, float)) @ R.T
    d = np.abs(p) - (np.asarray(half, float) - r)
    out = _len(np.maximum(d, 0.0))
    ins = np.minimum(d.max(axis=1), 0.0)
    return out + ins - r


def squash(q, c, axis, s):
    """Scale space along `axis` (unit vector) about c by 1/s: a solid evaluated on the result is s times
    as thick along that axis (distances become approximate, fine for a surface we project onto)."""
    axis = np.asarray(axis, float)
    c = np.asarray(c, float)
    p = q - c
    t = p @ axis
    return c + p + np.outer(t * (1.0 / s - 1.0), axis)


class Solid:
    """One primitive: bone, kind, parameters (neutral cm), blend radius k with what came before."""

    def __init__(self, bone, kind, k=3.0, sq=None, **p):
        self.bone, self.kind, self.k, self.sq, self.p = bone, kind, k, sq, p

    def dist(self, q):
        if self.sq:
            c, axis, s = self.sq
            q = squash(q, c, axis, s)
        p = self.p
        if self.kind == "ellipsoid":
            return ellipsoid(q, p["c"], p["r"])
        if self.kind == "cone":
            return round_cone(q, p["a"], p["b"], p["ra"], p["rb"])
        if self.kind == "box":
            return round_box(q, p["c"], p["axes"], p["half"], p["r"])
        raise ValueError(self.kind)


class Field:
    """The whole body: an ordered list of Solids combined with smooth minimums, plus an optional
    floor (everything below z = 0 in the stance is cut off, rounded by floor_k)."""

    def __init__(self, solids, ginv, floor_k=0.8, groups=None):
        self.solids = solids
        self.ginv = ginv          # bone -> (R 3x3, t 3) carrying stance cm to neutral cm
        self.floor_k = floor_k
        self.groups = groups      # optional list of lists of solid indices combined first (with their k), then unioned

    def local(self, P, bone, cache):
        if bone not in cache:
            R, t = self.ginv[bone]
            cache[bone] = P @ R.T + t
        return cache[bone]

    def __call__(self, P, which=False):
        cache = {}
        d = None
        idx = None
        for i, s in enumerate(self.solids):
            di = s.dist(self.local(P, s.bone, cache))
            if d is None:
                d, idx = di, np.zeros(len(P), int)
            else:
                idx = np.where(di < d, i, idx)
                d = smin(d, di, s.k)
        if self.floor_k is not None:
            d = smax(d, -P[:, 2], self.floor_k)
        return (d, idx) if which else d

    def grad(self, P, h=0.02):
        g = np.zeros_like(P)
        for i in range(3):
            e = np.zeros(3)
            e[i] = h
            g[:, i] = (self(P + e) - self(P - e)) / (2 * h)
        return g

    def project(self, P, iters=6):
        for _ in range(iters):
            d = self(P)
            g = self.grad(P)
            P = P - (d / np.maximum((g * g).sum(axis=1), 1e-9))[:, None] * g
        return P

    def relax(self, P, ei, ej, rounds=8, lam=0.5, keep=None):
        """Even out the vertex spacing along the surface: move each vertex toward the mean of its
        neighbours, tangentially only, then project back onto the surface."""
        n = len(P)
        cnt = np.zeros(n)
        np.add.at(cnt, ei, 1.0)
        for _ in range(rounds):
            avg = np.zeros_like(P)
            np.add.at(avg, ei, P[ej])
            avg /= np.maximum(cnt, 1.0)[:, None]
            g = self.grad(P)
            nrm = g / np.maximum(_len(g), 1e-9)[:, None]
            dl = avg - P
            dl -= (dl * nrm).sum(axis=1)[:, None] * nrm
            if keep is not None:
                dl[keep] = 0.0
            P = self.project(P + lam * dl, 3)
        return P


def face_normals(P, faces):
    """Area normals of polygons given as index lists (fan triangulation)."""
    n = np.zeros((len(faces), 3))
    for k, f in enumerate(faces):
        a = P[f[0]]
        for i in range(1, len(f) - 1):
            n[k] += np.cross(P[f[i]] - a, P[f[i + 1]] - a)
    return n


def folded(F, P, faces, thresh=0.3):
    """Faces whose normal points away from the surface normal at their centre (fold-overs)."""
    n = face_normals(P, faces)
    n /= np.maximum(_len(n), 1e-9)[:, None]
    c = np.array([P[f].mean(axis=0) for f in faces])
    g = F.grad(c)
    g /= np.maximum(_len(g), 1e-9)[:, None]
    return np.nonzero((n * g).sum(axis=1) < thresh)[0]


def unfold(F, P, faces, ei, ej, rounds=12, rings=2):
    """Smooth (full Laplacian) around folded faces and project back, until none are left."""
    nb = [[] for _ in range(len(P))]
    for i, j in zip(ei, ej):
        nb[i].append(j)
    bad = folded(F, P, faces)
    for _ in range(rounds):
        if not len(bad):
            break
        vs = set(i for k in bad for i in faces[k])
        for _ in range(rings):
            vs |= set(j for i in list(vs) for j in nb[i])
        vs = np.array(sorted(vs))
        for _ in range(4):
            avg = np.array([P[nb[i]].mean(axis=0) for i in vs])
            P[vs] = F.project(P[vs] * 0.4 + avg * 0.6, 3)
        bad = folded(F, P, faces)
    return P, len(bad)
