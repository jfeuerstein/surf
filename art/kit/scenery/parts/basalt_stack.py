"""basalt_stack (Stormfront world): a cluster of hexagonal basalt columns (4.2 m across flats) on a hex grid,
heights falling from a 45 m column to 2 m stumps, tops tilted like broken columns; horizontal RockDark joint
bands shared across the cluster, Cap on the tallest column (with drips), Foam round the waterline.
Origin: base centre on sea level.     bash $SKILL/scripts/bl.sh parts/basalt_stack.py [-- nosheet]"""
import math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import shapes as S

NAME = "basalt_stack"
FLAT = 4.2
RC = FLAT / math.sqrt(3)
BANDS = [(0.0, 2.4), (11.0, 12.4), (22.0, 23.4), (33.0, 34.4)]     # RockDark joints (z from, to)
PEAK = (0, 0)


def hexes(rings):
    out = []
    for q in range(-rings, rings + 1):
        for r in range(max(-rings, -q - rings), min(rings, -q + rings) + 1):
            out.append((q, r))
    return out


def hull2d(pts):
    pts = sorted(set(pts))
    lower, upper = [], []
    for p in pts:
        while len(lower) >= 2 and ((lower[-1][0] - lower[-2][0]) * (p[1] - lower[-2][1]) - (lower[-1][1] - lower[-2][1]) * (p[0] - lower[-2][0])) <= 0:
            lower.pop()
        lower.append(p)
    for p in reversed(pts):
        while len(upper) >= 2 and ((upper[-1][0] - upper[-2][0]) * (p[1] - upper[-2][1]) - (upper[-1][1] - upper[-2][1]) * (p[0] - upper[-2][0])) <= 0:
            upper.pop()
        upper.append(p)
    return lower[:-1] + upper[:-1]


NB = [(0, 1), (-1, 1), (-1, 0), (0, -1), (1, -1), (1, 0)]   # neighbour across side k (normal at 60 + 60k deg)


def build(seed=88):
    rng = random.Random(seed)
    cols = {}
    for q, r in hexes(3):
        d = (abs(q) + abs(r) + abs(q + r)) / 2
        dd = math.hypot(q + r / 2 - 0.3, r * 0.866 + 0.2)
        h = 45.0 - 10.5 * dd + rng.uniform(-4.0, 4.0)
        if (q, r) == PEAK:
            h = 45.0
        if d == 3 and rng.random() < 0.4:
            continue                                # leave gaps in the outer ring
        cols[(q, r)] = max(h, rng.uniform(1.5, 4.5))
    tallest = max(cols, key=lambda k: cols[k])
    tops = {}
    for (q, r), h in cols.items():
        cx, cy = FLAT * (q + r / 2), FLAT * 0.866 * r
        tx, ty = rng.uniform(-0.14, 0.14), rng.uniform(-0.14, 0.14)   # broken, tilted top
        hexpts = [(cx + RC * math.cos(math.radians(30 + 60 * k)), cy + RC * math.sin(math.radians(30 + 60 * k))) for k in range(6)]
        tops[(q, r)] = (hexpts, [(x, y, h + tx * (x - cx) + ty * (y - cy)) for x, y in hexpts])
    mb = S.MB()
    foot = []
    for (q, r), h in cols.items():
        hexpts, top = tops[(q, r)]
        foot += hexpts
        zmin = min(p[2] for p in top) - 0.3
        off = rng.uniform(-1.4, 1.4)
        zs, mats, cur = [-3.0], [], "Rock"
        for a, b in BANDS:
            for z, m in ((a + (off if a > 0 else 0), "RockDark"), (b + off, "Rock")):
                if zs[-1] + 0.3 < z < zmin:
                    mats.append(cur)
                    zs.append(z)
                    cur = m
        is_top = (q, r) == tallest
        if is_top:                                   # Cap drips down the tallest column's sides
            zs.append(h - 3.0)
            mats.append(cur)
            cur = ("Cap", cur)
        mats.append(cur)
        rings = [mb.verts([(x, y, z) for x, y in hexpts]) for z in zs] + [mb.verts(top)]
        for k in range(6):
            n = (q + NB[k][0], r + NB[k][1])
            hide = min(p[2] for p in tops[n][1]) if n in cols else -99.0
            for sgm in range(len(rings) - 1):
                A, B = rings[sgm], rings[sgm + 1]
                if max(v.co.z for v in (B[k], B[(k + 1) % 6])) <= hide:
                    continue                         # against a taller neighbour: never seen
                m = mats[sgm]
                a0, a1, b1, b0 = A[k], A[(k + 1) % 6], B[(k + 1) % 6], B[k]
                if isinstance(m, tuple):
                    mb.face((b0, a0, b1), m[0])
                    mb.face((a0, a1, b1), m[1])
                else:
                    mb.face((a0, a1, b1, b0), m)
        mb.face(rings[-1], "Cap" if is_top else "Rock")
    cluster = mb.obj()
    edge = S.ccw(hull2d([(round(x, 3), round(y, 3)) for x, y in foot]))
    shelf = S.loft([[(x, y, -3.0) for x, y in edge], [(x, y, 0.9) for x, y in edge]], ["RockDark"],
                   caps=(None, "RockDark"), tri=True)
    P = [cluster, shelf, S.foam(edge, rng, width=3.0, z_top=1.3, embed=0.8, sub=2)]
    for c, sz in (((15.5, -6.0, 0.3), (2.2, 1.9, 1.6)), ((-13.0, -9.0, 0.2), (1.8, 1.6, 1.3)), ((-6.0, 15.0, 0.3), (2.4, 2.0, 1.7))):
        P.append(S.boulder(c, sz, rng, "RockDark", sink=0.5))
    return S.assemble(NAME, P)


if __name__ == "__main__":
    S.run(build, NAME)
