"""Rampline boards: board_classic, board_pin, board_fish. One mesh each, materials Deck/Rail/Bottom/Fin.

    bash $SKILL/scripts/bl.sh build.py

Every board is built in flat space from its 2D half outline (parts.json): the outline loop is offset into
8 rail rings (deck edge -> rail apex -> bottom edge), the deck and the bottom are filled with a quad grid
(discrete Coons patch, all quads), fins are thin foil slabs embedded 4 mm into the bottom. UV0 is set on
the flat geometry (deck: top-down planar projection normalised to the Deck faces' bounding box,
u 0..1 nose-to-tail, v 0..1 from the -x rail to the +x rail), then every vertex is bent along the rocker
curve (thickness stays perpendicular to the deck). Origin = deck top centre, nose +Y.

Writes build/model.blend, build/<board>/sheet.png, build/uv_check.png, build/overview.png.
"""
import json
import math
import os

import bmesh
import bpy
import numpy as np

import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
DOC = json.load(open(os.path.join(ROOT, "parts.json")))
CM = bk.CM

K, M = 8, 34                       # deck grid: K edges across (nose/tail side), M edges along each rail side
UP, LO = 4, 3                      # rail profile segments: deck edge -> apex, apex -> bottom edge
RINGS = UP + LO + 1
T_MID, T_NOSE, T_TAIL = 4.5 * CM, 2.1 * CM, 2.4 * CM
CONCAVE = 0.7 * CM
D_TOP, D_BOT, APEX = 0.42, 0.12, 0.42   # deck-edge inset, bottom-edge inset, apex height: x local thickness
FIN_T, FIN_EMBED = 0.8 * CM, 0.4 * CM
MATS = ["Deck", "Rail", "Bottom", "Fin"]
ROUGH = {"Deck": 0.5, "Rail": 0.35, "Bottom": 0.4, "Fin": 0.3}
FIN_SHAPE = [(0.0, 0.0), (0.03, 0.12), (0.13, 0.34), (0.32, 0.62), (0.57, 0.85), (0.82, 0.98), (0.97, 1.0),
             (1.04, 0.93), (0.97, 0.72), (0.89, 0.47), (0.90, 0.22), (1.0, 0.0)]   # (along/base, depth/depth)


# ------------------------------------------------------------------------------------------------ curves
def cr_segment(p0, p1, p2, p3, n, alpha=0.5):
    """n points of the centripetal Catmull-Rom segment p1 -> p2 (p2 excluded)."""
    p0, p1, p2, p3 = (np.asarray(p, float) for p in (p0, p1, p2, p3))
    tj = lambda ti, a, b: ti + max(float(np.linalg.norm(b - a)), 1e-9) ** alpha
    t0 = 0.0
    t1 = tj(t0, p0, p1)
    t2 = tj(t1, p1, p2)
    t3 = tj(t2, p2, p3)
    t = np.linspace(t1, t2, n, endpoint=False)[:, None]
    a1 = (t1 - t) / (t1 - t0) * p0 + (t - t0) / (t1 - t0) * p1
    a2 = (t2 - t) / (t2 - t1) * p1 + (t - t1) / (t2 - t1) * p2
    a3 = (t3 - t) / (t3 - t2) * p2 + (t - t2) / (t3 - t2) * p3
    b1 = (t2 - t) / (t2 - t0) * a1 + (t - t0) / (t2 - t0) * a2
    b2 = (t3 - t) / (t3 - t1) * a2 + (t - t1) / (t3 - t1) * a3
    return (t2 - t) / (t2 - t1) * b1 + (t - t1) / (t2 - t1) * b2


def half_outline(ctrl, per=400):
    """Dense right half (x >= 0) from the nose tip to the tail centre, through the control points of a
    closed, mirror-symmetric outline (so the tip and tail centre get tangents along x)."""
    H = [np.array(p, float) for p in ctrl]
    loop = H + [np.array((-p[0], p[1])) for p in reversed(H[1:-1])]
    n = len(loop)
    pts = [cr_segment(loop[(i - 1) % n], loop[i], loop[i + 1], loop[(i + 2) % n], per) for i in range(len(H) - 1)]
    D = np.concatenate(pts + [H[-1][None, :]])
    D[0, 0] = D[-1, 0] = 0.0
    return D


def open_curve(ctrl, per=200):
    P = [np.array(p, float) for p in ctrl]
    P = [2 * P[0] - P[1]] + P + [2 * P[-1] - P[-2]]
    pts = [cr_segment(P[i - 1], P[i], P[i + 1], P[i + 2], per) for i in range(1, len(P) - 2)]
    return np.concatenate(pts + [P[-2][None, :]])


def arclen(P):
    return np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])


def resample(P, T, w, n):
    """n segments along the polyline P with spacing inversely proportional to the weight w."""
    seg = np.linalg.norm(np.diff(P, axis=0), axis=1)
    c = np.concatenate([[0.0], np.cumsum(seg * (w[1:] + w[:-1]) / 2)])
    s = np.linspace(0, c[-1], n + 1)
    out = np.column_stack([np.interp(s, c, P[:, 0]), np.interp(s, c, P[:, 1])])
    tan = np.column_stack([np.interp(s, c, T[:, 0]), np.interp(s, c, T[:, 1])])
    return out, tan / np.linalg.norm(tan, axis=1)[:, None]


def thick(y, Lh):
    t = np.clip(np.abs(y) / Lh, 0, 1)
    end = np.where(y > 0, T_NOSE, T_TAIL)
    return end + (T_MID - end) * (1 - t ** 2.4)


# ------------------------------------------------------------------------------------------------ board
class Mesh:
    def __init__(self):
        self.v, self.f, self.mat, self.uv, self.sharp, self.flat = [], [], [], [], [], []

    def add(self, co):
        self.v.append(tuple(float(c) for c in co))
        return len(self.v) - 1

    def face(self, idx, mat, uvs):
        self.f.append(tuple(idx))
        self.mat.append(MATS.index(mat))
        self.uv.append(list(uvs))


def outline(spec, L):
    """Right half of the flat outline in metres (nose tip -> tail centre), resampled to K/2 + M + K/2
    segments with the grid corners at the given control points, plus unit tangents (clockwise loop)."""
    D = half_outline(spec["outline_half_cm"])
    W = spec["size_cm"][0] * CM
    sx = (W / 2) / D[:, 0].max()
    y0, y1 = D[:, 1].min(), D[:, 1].max()
    sy, yc = L / (y1 - y0), (y0 + y1) / 2
    f = lambda P: np.column_stack([P[:, 0] * sx, (P[:, 1] - yc) * sy])
    D = f(D)
    corners = [f(np.array([spec["grid_corners_cm"][k]], float))[0] for k in ("nose", "tail")]
    ic = [int(np.argmin(np.linalg.norm(D - c, axis=1))) for c in corners]
    T = np.gradient(D, axis=0)
    T /= np.linalg.norm(T, axis=1)[:, None]
    T[0], T[-1] = (1, 0), (-1, 0)
    ang = np.unwrap(np.arctan2(T[:, 1], T[:, 0]))
    ds = np.maximum(np.gradient(arclen(D)), 1e-9)
    # convex curvature only (the loop runs clockwise, so convex turns decrease the tangent angle): corners
    # and tips get dense samples, the concave swallow apex stays a crisp notch
    kappa = np.convolve(np.maximum(-np.gradient(ang), 0) / ds, np.ones(25) / 25, mode="same")
    rock = 1.2 * (np.abs(D[:, 1]) / (L / 2)) ** 3
    pieces = [(0, ic[0], K // 2, 0.45), (ic[0], ic[1], M, 0.15), (ic[1], len(D) - 1, K // 2, 0.45)]
    R, RT = [], []
    for a, b, n, c in pieces:   # the short end pieces (4 segments) lean harder on curvature
        w = 1 + c * kappa + rock
        p, t = resample(D[a:b + 1], T[a:b + 1], w[a:b + 1], n)
        R.append(p if not R else p[1:])
        RT.append(t if not RT else t[1:])
    R, RT = np.concatenate(R), np.concatenate(RT)
    R[0, 0] = R[-1, 0] = 0.0
    RT[0], RT[-1] = (1, 0), (-1, 0)
    return R, RT, D, ic


def grid_map(h):
    """Loop index of every boundary node (j, i) of the (M+1) x (K+1) grid. The loop runs clockwise seen
    from above: R[0] (nose tip) .. R[h] (tail centre) down the +x side, then up the -x side."""
    Ri = lambda a: a
    Li = lambda a: (2 * h - a) % (2 * h)
    k2 = K // 2
    B = {}
    for i in range(K + 1):
        B[(0, i)] = Li(k2 - i) if i < k2 else Ri(i - k2)
        B[(M, i)] = Li(k2 + M + i) if i < k2 else Ri(h - (i - k2))
    for j in range(M + 1):
        B[(j, 0)] = Li(k2 + j)
        B[(j, K)] = Ri(k2 + j)
    return B


def coons(loop, B):
    """Interior grid points (discrete Coons patch) for a loop of 2D points."""
    C0 = np.array([loop[B[(0, i)]] for i in range(K + 1)])
    C1 = np.array([loop[B[(M, i)]] for i in range(K + 1)])
    D0 = np.array([loop[B[(j, 0)]] for j in range(M + 1)])
    D1 = np.array([loop[B[(j, K)]] for j in range(M + 1)])
    u = (arclen(C0) / arclen(C0)[-1] + arclen(C1) / arclen(C1)[-1]) / 2
    v = (arclen(D0) / arclen(D0)[-1] + arclen(D1) / arclen(D1)[-1]) / 2
    G = {}
    for j in range(1, M):
        for i in range(1, K):
            a, b = u[i], v[j]
            G[(j, i)] = ((1 - b) * C0[i] + b * C1[i] + (1 - a) * D0[j] + a * D1[j]
                         - ((1 - a) * (1 - b) * C0[0] + a * (1 - b) * C0[K] + (1 - a) * b * C1[0] + a * b * C1[K]))
    return G


def bender(L, nose, tail):
    """Rocker: flat (x, y, z) -> bent, by walking the deck centre line along a curve whose height grows
    with (|y| / half length)^3 (nose and tail lift in metres) and offsetting z along its normal."""
    Lh = L / 2
    s = np.linspace(-Lh - 0.2, Lh + 0.2, 8001)
    hp = np.where(s > 0, 3 * nose * s ** 2 / Lh ** 3, -3 * tail * s ** 2 / Lh ** 3)
    a = np.arctan(hp)
    mid = len(s) // 2

    def integ(f):
        c = np.concatenate([[0.0], np.cumsum((f[1:] + f[:-1]) / 2 * np.diff(s))])
        return c - c[mid]

    yc, zc = integ(np.cos(a)), integ(np.sin(a))

    def bend(V):
        V = np.asarray(V, float)
        aa, yy, zz = (np.interp(V[:, 1], s, q) for q in (a, yc, zc))
        return np.column_stack([V[:, 0], yy - V[:, 2] * np.sin(aa), zz + V[:, 2] * np.cos(aa)])
    return bend


def fin(m, spec_fin, side, R_dense, ic_tail, Lh, uvf):
    """One fin into Mesh m (flat space). side: 0 centre, +1 / -1 right / left of a mirrored pair."""
    base, depth = spec_fin["base_cm"] * CM, spec_fin["depth_cm"] * CM
    y_lead = -Lh + spec_fin["trailing_edge_from_tail_cm"] * CM + base
    if side:
        side_pts = R_dense[:ic_tail + 1]                       # monotonic part of the rail line
        ymid = y_lead - base / 2
        hw = float(np.interp(ymid, side_pts[::-1, 1], side_pts[::-1, 0]))
        x0 = side * (hw - spec_fin["rail_inset_cm"] * CM)
    else:
        x0 = 0.0
    cant = math.radians(spec_fin.get("cant_deg", 0)) * (side or 0)
    toe = math.radians(spec_fin.get("toe_deg", 0)) * (side or 0)
    cur = open_curve([(a * base, b * depth) for a, b in FIN_SHAPE])
    s = arclen(cur)
    pts = np.column_stack([np.interp(np.linspace(0, s[-1], 17), s, cur[:, 0]),
                           np.interp(np.linspace(0, s[-1], 17), s, cur[:, 1])])
    pts[0, 1] = pts[-1, 1] = 0.0
    loop = np.concatenate([pts, [(pts[-1, 0], -FIN_EMBED), (pts[0, 0], -FIN_EMBED)]])
    n = len(loop)
    area = 0.5 * np.sum(loop[:, 0] * np.roll(loop[:, 1], -1) - np.roll(loop[:, 0], -1) * loop[:, 1])
    tan = np.roll(loop, -1, axis=0) - np.roll(loop, 1, axis=0)
    tan /= np.linalg.norm(tan, axis=1)[:, None]
    nout = np.column_stack([tan[:, 1], -tan[:, 0]]) * (1 if area > 0 else -1)
    edge = min(0.45 * CM, 0.06 * depth)
    inset = loop - edge * nout
    dvec = np.array([math.sin(cant), 0.0, -math.cos(cant)])    # down the fin, canted outward
    nvec = np.array([math.cos(cant), 0.0, math.sin(cant)])     # fin's lateral normal
    yc = y_lead - base / 2

    def place(p, lat):
        y = y_lead - p[0]
        q = np.array([x0, y, -float(thick(np.array([y]), Lh)[0])]) + p[1] * dvec + lat * nvec
        dx, dy = q[0] - x0, q[1] - yc                           # toe-in: leading edge toward the stringer
        q[0] = x0 + dx * math.cos(toe) - dy * math.sin(toe)
        q[1] = yc + dx * math.sin(toe) + dy * math.cos(toe)
        return q

    E = [m.add(place(p, 0.0)) for p in loop]
    A = [m.add(place(p, FIN_T / 2)) for p in inset]
    Bv = [m.add(place(p, -FIN_T / 2)) for p in inset]
    uv = lambda i, P: uvf(m.v[i], P[1] / depth)
    for q in range(n):
        r = (q + 1) % n
        m.face((E[q], E[r], A[r], A[q]), "Fin", [uv(E[q], loop[q]), uv(E[r], loop[r]), uv(A[r], inset[r]), uv(A[q], inset[q])])
        m.face((E[q], Bv[q], Bv[r], E[r]), "Fin", [uv(E[q], loop[q]), uv(Bv[q], inset[q]), uv(Bv[r], inset[r]), uv(E[r], loop[r])])
        m.sharp += [(A[q], A[r]), (Bv[q], Bv[r])]
    m.face(A, "Fin", [uv(A[q], inset[q]) for q in range(n)])
    m.face(Bv[::-1], "Fin", [uv(Bv[q], inset[q]) for q in reversed(range(n))])


def build_flat(spec, L):
    """The whole board in flat space: returns (Mesh, info)."""
    Lh = L / 2
    R, RT, D, ic = outline(spec, L)
    h = len(R) - 1
    assert h == K + M, (h, K + M)
    loop = np.concatenate([R, (R[1:-1] * (-1, 1))[::-1]])
    tang = np.concatenate([RT, (RT[1:-1] * (1, -1))[::-1]])
    nout = np.column_stack([-tang[:, 1], tang[:, 0]])
    N = len(loop)
    Tq = thick(loop[:, 1], Lh)
    rings_xy = []
    for r in range(RINGS):
        if r <= UP:
            phi = math.pi / 2 * r / UP
            o = D_TOP * Tq * (1 - math.sin(phi))
        else:
            phi = math.pi / 2 + math.pi / 2 * (r - UP) / LO
            o = D_BOT * Tq * (1 - math.sin(phi))
        rings_xy.append((r, phi, loop - o[:, None] * nout))
    deck_xy, bot_xy = rings_xy[0][2], rings_xy[-1][2]
    HW = np.abs(deck_xy[:, 0]).max()
    concave = lambda x: CONCAVE * (x / HW) ** 2
    zt = concave(deck_xy[:, 0])
    zb = -thick(bot_xy[:, 1], Lh)
    za = zb + APEX * (zt - zb)
    # deck UV frame = bounding box of the Deck faces (the deck-edge ring)
    xmin, xmax = deck_xy[:, 0].min(), deck_xy[:, 0].max()
    ymin, ymax = deck_xy[:, 1].min(), deck_xy[:, 1].max()
    U = lambda p: (ymax - p[1]) / (ymax - ymin)
    V = lambda p: (p[0] - xmin) / (xmax - xmin)
    m = Mesh()
    ring_idx = []
    for r, phi, xy in rings_xy:
        z = za + ((zt - za) if r <= UP else (za - zb)) * math.cos(phi)
        ring_idx.append([m.add((xy[q, 0], xy[q, 1], z[q])) for q in range(N)])
    B = grid_map(h)
    # deck (top) and bottom grids
    for name, ring, zf, flip in (("Deck", ring_idx[0], lambda p: concave(p[0]), False),
                                 ("Bottom", ring_idx[-1], lambda p: -thick(np.array([p[1]]), Lh)[0], True)):
        xy = rings_xy[0][2] if name == "Deck" else rings_xy[-1][2]
        G = {k: ring[q] for k, q in B.items()}
        for k, p in coons(xy, B).items():
            G[k] = m.add((p[0], p[1], zf(p)))
        for j in range(M):
            for i in range(K):
                f = [G[(j, i)], G[(j, i + 1)], G[(j + 1, i + 1)], G[(j + 1, i)]]
                if flip:
                    f = f[::-1]
                m.face(f, name, [(U(m.v[x]), V(m.v[x])) for x in f])
    # rail band
    for r in range(RINGS - 1):
        for q in range(N):
            a, b = ring_idx[r], ring_idx[r + 1]
            f = [a[q], a[(q + 1) % N], b[(q + 1) % N], b[q]]
            m.face(f, "Rail", [(U(m.v[f[0]]), r / (RINGS - 1)), (U(m.v[f[1]]), r / (RINGS - 1)),
                               (U(m.v[f[2]]), (r + 1) / (RINGS - 1)), (U(m.v[f[3]]), (r + 1) / (RINGS - 1))])
    # fins
    uvf = lambda co, vv: (U(co), vv)
    for sf in spec["fins"]:
        for side in ((1, -1) if sf.get("mirrored") else (0,)):
            fin(m, sf, side, D, ic[1], Lh, uvf)
    # self-checks in flat space
    bad_rings = 0
    for r, phi, xy in rings_xy:
        d_ring = np.roll(xy, -1, axis=0) - xy
        d_out = np.roll(loop, -1, axis=0) - loop
        bad_rings += int(np.sum(np.einsum("ij,ij->i", d_ring, d_out) <= 0))
    info = dict(deck_bbox=(xmin, xmax, ymin, ymax), HW=HW, bad_ring_segments=bad_rings, loop=loop, N=N)
    return m, info


def to_object(name, m, bend):
    V = bend(np.array(m.v))
    bm = bmesh.new()
    vs = [bm.verts.new(tuple(p)) for p in V]
    bm.verts.ensure_lookup_table()
    uvl = bm.loops.layers.uv.new("UVMap")
    for f, mi, uvs in zip(m.f, m.mat, m.uv):
        face = bm.faces.new([vs[i] for i in f])
        face.material_index = mi
        face.smooth = True
        for loop, uv in zip(face.loops, uvs):
            loop[uvl].uv = uv
    bm.edges.ensure_lookup_table()
    for a, b in m.sharp:
        e = bm.edges.get((vs[a], vs[b]))
        if e:
            e.smooth = False
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = bk.new_object(name, bm)
    for mn in MATS:
        ob.data.materials.append(bpy.data.materials[mn])
    return ob


def build_board(spec):
    L_target = spec["size_cm"][1] * CM
    L, got = L_target, None
    for _ in range(6):                       # the bend shortens the board: solve for the flat length
        if got is not None:
            L *= L_target / got
        m, info = build_flat(spec, L)
        bend = bender(L, spec["rocker_cm"]["nose"] * CM, spec["rocker_cm"]["tail"] * CM)
        V = bend(np.array(m.v))
        got = V[:, 1].max() - V[:, 1].min()
        if abs(got - L_target) < 1e-5:
            break
    ob = to_object(spec["name"], m, bend)
    yshift = (V[:, 1].max() + V[:, 1].min()) / 2  # centre the bent board's length on the origin
    ob.data.transform(__import__("mathutils").Matrix.Translation((0, -yshift, 0)))
    ob.data.update()
    info["L_flat"] = L
    info["yshift"] = yshift
    return ob, info


# ------------------------------------------------------------------------------------------------ checks
def measure(ob, spec, info):
    me = ob.data
    co = np.array([v.co[:] for v in me.vertices])
    fin_v = sorted({v for p in me.polygons if p.material_index == 3 for v in p.vertices})
    body_v = sorted(set(range(len(co))) - set(fin_v))
    b = co[body_v]
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    uvl = me.uv_layers["UVMap"].data
    deck = [p for p in me.polygons if p.material_index == 0]
    duv = np.array([uvl[li].uv[:] for p in deck for li in p.loop_indices])
    # UV distortion: UV area / 3D area per deck face, relative spread (0 = perfectly uniform)
    ratios = []
    for p in deck:
        uv = np.array([uvl[li].uv[:] for li in p.loop_indices])
        a_uv = 0.5 * abs(np.sum(uv[:, 0] * np.roll(uv[:, 1], -1) - np.roll(uv[:, 0], -1) * uv[:, 1]))
        ratios.append(a_uv / p.area)
    ratios = np.array(ratios)
    up = np.array([p.normal.z for p in deck])
    bpy.context.view_layer.update()
    hit = ob.ray_cast((0, 0, 0.5), (0, 0, -1))
    hit_b = ob.ray_cast((0, 0, -0.5), (0, 0, 1))
    tail_z = b[b[:, 1] < b[:, 1].min() + 0.01][:, 2].max()
    res = dict(
        tris=tris,
        size_cm=[round(float(x) * 100, 2) for x in co.max(0) - co.min(0)],
        body_cm=[round(float(x) * 100, 2) for x in b.max(0) - b.min(0)],
        body_bottom_z_cm=round(float(b[:, 2].min()) * 100, 2),
        lowest_z_cm=round(float(co[:, 2].min()) * 100, 2),
        deck_top_at_origin_cm=round(hit[1].z * 100, 3) if hit[0] else None,
        thickness_at_origin_cm=round((hit[1].z - hit_b[1].z) * 100, 2) if hit[0] and hit_b[0] else None,
        nose_lift_cm=round(float(b[:, 2].max()) * 100, 2),
        tail_deck_z_cm=round(float(tail_z) * 100, 2),
        faces={mn: sum(1 for p in me.polygons if p.material_index == i) for i, mn in enumerate(MATS)},
        deck_uv_u=[round(float(duv[:, 0].min()), 4), round(float(duv[:, 0].max()), 4)],
        deck_uv_v=[round(float(duv[:, 1].min()), 4), round(float(duv[:, 1].max()), 4)],
        deck_uv_area_spread=round(float(ratios.std() / ratios.mean()), 4),
        deck_uv_area_minmax=[round(float(ratios.min() / ratios.mean()), 3), round(float(ratios.max() / ratios.mean()), 3)],
        deck_faces_min_normal_z=round(float(up.min()), 3),
        deck_span_cm=[round((info["deck_bbox"][3] - info["deck_bbox"][2]) * 100, 2),
                      round((info["deck_bbox"][1] - info["deck_bbox"][0]) * 100, 2)],
        bad_ring_segments=info["bad_ring_segments"],
        L_flat_cm=round(info["L_flat"] * 100, 2),
    )
    print("CHECK", spec["name"], json.dumps(res))
    W, L = spec["size_cm"][0], spec["size_cm"][1]
    assert abs(res["body_cm"][0] - W) < 0.3 and abs(res["body_cm"][1] - L) < 0.3, res["body_cm"]
    assert tris <= DOC["max_tris"], tris
    assert res["deck_uv_u"][0] >= -1e-4 and res["deck_uv_u"][1] <= 1 + 1e-4, res["deck_uv_u"]
    assert res["deck_uv_v"][0] >= -1e-4 and res["deck_uv_v"][1] <= 1 + 1e-4, res["deck_uv_v"]
    assert res["deck_faces_min_normal_z"] > 0.5, "a deck face points down"
    assert res["bad_ring_segments"] == 0, "rail ring folds over"
    assert abs(res["deck_top_at_origin_cm"]) < 0.05, res["deck_top_at_origin_cm"]
    return res


# ------------------------------------------------------------------------------------------------ renders
def uv_check_material():
    mat = bpy.data.materials.get("_uvcheck") or bpy.data.materials.new("_uvcheck")
    nt = mat.node_tree
    nt.nodes.clear()
    N = nt.nodes.new
    out = N("ShaderNodeOutputMaterial")
    tc = N("ShaderNodeTexCoord")
    mp = N("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (14.0, 4.0, 1.0)    # ~10 cm squares on a 140 x 38 cm deck
    ck = N("ShaderNodeTexChecker")
    ck.inputs["Scale"].default_value = 1.0
    ck.inputs["Color1"].default_value = (1, 1, 1, 1)
    ck.inputs["Color2"].default_value = (0.45, 0.45, 0.45, 1)
    sep = N("ShaderNodeSeparateXYZ")
    comb = N("ShaderNodeCombineXYZ")
    comb.inputs["Z"].default_value = 0.15
    mul = N("ShaderNodeVectorMath")
    mul.operation = "MULTIPLY"
    wf = N("ShaderNodeWireframe")
    wf.use_pixel_size = True
    wf.inputs["Size"].default_value = 1.0
    mix = N("ShaderNodeMix")
    mix.data_type = "RGBA"
    em = N("ShaderNodeEmission")
    L = nt.links.new
    L(tc.outputs["UV"], mp.inputs["Vector"])
    L(mp.outputs["Vector"], ck.inputs["Vector"])
    L(tc.outputs["UV"], sep.inputs["Vector"])
    L(sep.outputs["X"], comb.inputs["X"])      # red grows nose -> tail (u)
    L(sep.outputs["Y"], comb.inputs["Y"])      # green grows across (v)
    L(comb.outputs["Vector"], mul.inputs[0])
    L(ck.outputs["Color"], mul.inputs[1])
    s = {x.identifier: x for x in list(mix.inputs) + list(mix.outputs)}
    L(wf.outputs["Fac"], s["Factor_Float"])
    L(mul.outputs["Vector"], s["A_Color"])
    s["B_Color"].default_value = (0, 0, 0, 1)
    L(s["Result_Color"], em.inputs["Color"])
    L(em.outputs["Emission"], out.inputs["Surface"])
    return mat


def side_by_side(boards, on=True):
    xs = [-0.5, 0.0, 0.5] if on else [0, 0, 0]
    for ob, x in zip(boards, xs):
        ob.location = (x, 0, 0)
    bpy.context.view_layer.update()


def render_uv_check(boards, path):
    deck = bpy.data.materials["Deck"]
    chk = uv_check_material()
    for ob in boards:
        ob.data.materials[0] = chk
    side_by_side(boards)
    s = bpy.context.scene
    keep_world = s.world
    s.world = bpy.data.worlds.new("_uvw")
    bk.world("#b0b0b0", 1.0)
    try:
        bk.setup_render("CYCLES", (640, 640), samples=12, look="Standard")
        bk.camera("top", boards, ortho=True, margin=1.06, name="_uvcam")
        bk.render(path, label="UV0 on Deck: red = u (0 nose -> 1 tail), green = v (0 at -x rail -> 1 at +x rail)")
    finally:
        for ob in boards:
            ob.data.materials[0] = deck
        side_by_side(boards, False)
        bk.remove_named("_uvcam")
        tmp = s.world
        s.world = keep_world
        bpy.data.worlds.remove(tmp)


def render_overview(boards, path):
    side_by_side(boards)
    try:
        bk.render_views(os.path.dirname(path), views=((0.75, -1.0, 0.75),), objs=boards, size=640, samples=16,
                        sheet_name=None, prefix="overview_", label="classic / pin / fish")
    finally:
        side_by_side(boards, False)


# ------------------------------------------------------------------------------------------------ main
if __name__ == "__main__":
    bk.reset()
    for mn in MATS:
        bk.material(mn, DOC["materials"][mn]["color"], "matte_plastic", roughness=ROUGH[mn], variation=0)
    boards, results = [], {}
    for spec in DOC["parts"]:
        ob, info = build_board(spec)
        boards.append(ob)
        results[spec["name"]] = measure(ob, spec, info)
    bk.report()
    with open(os.path.join(ROOT, "build", "checks.json"), "w") as fh:
        json.dump(results, fh, indent=1)
    bk.save_blend(os.path.join(ROOT, "build", "model.blend"))
    if "--no-render" not in bk.args():
        render_uv_check(boards, os.path.join(ROOT, "build", "uv_check.png"))
        if "--uv-only" not in bk.args():
            for ob in boards:
                bk.render_views(os.path.join(ROOT, "build", ob.name),
                                views=("right", "top", "bottom", "three_quarter", (0.8, -1.0, -0.55), "front"),
                                objs=[ob], size=640, samples=16, label=ob.name)
            render_overview(boards, os.path.join(ROOT, "build", "overview.png"))
    bk.save_blend(os.path.join(ROOT, "build", "model.blend"))
