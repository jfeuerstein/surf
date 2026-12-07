"""coral_spire (Undertow world): a tall branching coral/kelp spire, ~50 m. A rocky mound with a Foam collar,
an 8-sided tapering trunk with alternating Rock/RockDark segments and knobbly faceted lobes, five candelabra
branches curving up and out, and a faceted Glow bulb on every tip (the top one the biggest).
Origin: base centre on sea level.     bash $SKILL/scripts/bl.sh parts/coral_spire.py [-- nosheet]"""
import math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from mathutils import Vector
import shapes as S

NAME = "coral_spire"
TOP = 44.0


def trunk_at(z):
    return Vector((1.4 * math.sin(z / 9.0), 0.9 * math.sin(z / 13.0 + 1.0), z))


def build(seed=77):
    rng = random.Random(seed)
    o = S.Outline(rng, 9, 8.5, 8.0, wobble=(0.1, 0.08), jit=0.1)
    L = lambda z, s, m, jz=0.25: (z, s, 0.0, 0.0, 0.1, jz, m)
    mound, mrings = S.column(o, [L(-3.0, 1.1, "Rock", 0.0), L(0.0, 1.0, "RockDark", 0.05), L(1.0, 0.86, "RockDark"),
                                 L(2.2, 0.9, "Rock"), L(4.6, 0.68, "Rock"), L(6.2, 0.42, "Rock")],
                             apex=(0.3, 0.2, 7.0, "Rock"), twist=0.15)
    P = [mound, S.foam([p[:2] for p in mrings[2]], rng, width=2.6, z_top=1.2, sub=2)]

    # trunk: band edges every few metres, Rock / RockDark alternating
    zs = [3.0, 8.0, 9.4, 14.5, 15.9, 21.0, 22.4, 27.5, 28.9, 34.0, 35.4, 40.0, TOP]
    path = [tuple(trunk_at(z)) for z in zs]
    radii = [3.5 - 2.1 * (z / TOP) for z in zs]
    mats = ["Rock", "RockDark", "Rock", "RockDark", "Rock", "RockDark", "Rock", "RockDark", "Rock", "RockDark", "Rock", "Rock"]
    P.append(S.tube(path, radii, sides=8, mats=mats, rot=0.2, tri=True))
    P.append(S.blob(tuple(trunk_at(TOP) + Vector((0, 0, 2.9))), (3.0, 3.0, 3.6), "Glow", u=10, v=7))

    # knobbly lobes on the trunk
    for z, a, r in ((9.0, 0.4, 2.6), (14.0, 3.0, 2.3), (19.5, 5.0, 2.1), (26.0, 1.8, 1.8), (32.5, 4.0, 1.6), (38.5, 0.9, 1.3)):
        c = trunk_at(z)
        rr = 3.5 - 2.1 * (z / TOP)
        P.append(S.blob((c.x + rr * 0.85 * math.cos(a), c.y + rr * 0.85 * math.sin(a), z), (r, r, r * 1.2), "Rock",
                        u=7, v=5, rng=rng, jit=0.08, rot_z=a))

    def branch(p0, a, reach, rise, r0, rb, mats=("RockDark", "Rock", "Rock", "Rock")):
        out = Vector((math.cos(a), math.sin(a), 0))
        up = Vector((0, 0, 1))
        pts = [p0, p0 + out * reach * 0.35 + up * rise * 0.10, p0 + out * reach * 0.75 + up * rise * 0.32,
               p0 + out * reach * 0.95 + up * rise * 0.62, p0 + out * reach + up * rise]
        P.append(S.tube([tuple(p) for p in pts], [r0, r0 * 0.88, r0 * 0.78, r0 * 0.7, r0 * 0.64], sides=6,
                        mats=list(mats), rot=rng.uniform(0, 1), tri=True))
        P.append(S.blob(tuple(pts[-1] + up * rb * 0.85), (rb, rb, rb * 1.25), "Glow", u=8, v=6, rot_z=a))
        return pts
    # branches: (height, direction, reach, rise, base radius, bulb radius, fork)
    for zb, a, reach, rise, r0, rb, fork in ((11.0, 0.2, 10.5, 14.0, 2.1, 2.3, 1.0), (17.5, 2.3, 9.5, 13.0, 1.9, 2.1, -1.0),
                                             (23.5, 4.3, 8.5, 12.0, 1.7, 2.0, 0.0), (29.5, 1.2, 7.0, 9.5, 1.5, 1.8, 0.0),
                                             (35.0, 3.3, 6.0, 8.0, 1.3, 1.6, 0.0)):
        pts = branch(trunk_at(zb), a, reach, rise, r0, rb)
        if fork:
            branch(pts[2], a + 0.9 * fork, reach * 0.45, rise * 0.55, r0 * 0.62, rb * 0.72, ("Rock",) * 4)
    return S.assemble(NAME, P)


if __name__ == "__main__":
    S.run(build, NAME)
