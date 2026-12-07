"""start_pad: launch platform, a weathered surf-pier deck 6 x 6 m. Origin: TOP centre (deck top at z = 0).
One 0.3 m slab whose top is a zigzag profile of 20 plank facets running across (x) at slightly different heights
and tilts with V-grooves between them (planks as facets, not separate boards); two stringers and four joists
under it, six sawn-off piles to 2.6 m below with cross braces; Paint railing 1.1 m on the back (-y) and both
sides, front (+y) open with a painted start line; a Metal flag pole at the back-left corner with a Trim pennant;
a lifebuoy on the back rail and a longboard leaning in the back-right corner.
    bash $SKILL/scripts/bl.sh parts/start_pad.py [-- nosheet]"""
import math, os, random, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "scenery"))
import shapes as S
from mathutils import Matrix

NAME = "start_pad"
W = 6.0
N_PLANK = 20


def deck(rng):
    """Profile in the YZ plane (zigzag top, flat bottom) extruded along x."""
    pw = W / N_PLANK
    top = []
    for i in range(N_PLANK):
        y0, y1 = -W / 2 + i * pw, -W / 2 + (i + 1) * pw
        h, t = rng.uniform(-0.012, 0.012), rng.uniform(-0.01, 0.01)
        if i == 0:
            top.append((y0, h - t))
        else:
            top.append((y0 + 0.025, h - t))
        top.append((y1 - 0.025, h + t))
        if i < N_PLANK - 1:
            top.append((y1, -0.045))          # groove
        else:
            top.append((y1, h + t))
    prof = [(-W / 2, -0.3)] + top + [(W / 2, -0.3)]
    # profile is (y, z); prism axis X keeps (y, z) and extrudes along x
    return S.prism(prof, W, "Wood", axis="X", offset=-W / 2)


def build(seed=101):
    rng = random.Random(seed)
    P = [deck(rng)]
    for sx in (-2.0, 2.0):                                              # stringers
        P.append(S.box((0.3, 5.9, 0.4), (sx, 0, -0.7), "Wood"))
    for y in (-2.6, -0.9, 0.9, 2.6):                                     # joists
        P.append(S.box((5.9, 0.25, 0.35), (0, y, -0.65), "Wood"))
    for x in (-2.7, 2.7):                                                # piles, sawn off at a slant
        for y in (-2.7, 0.0, 2.7):
            bot = -2.6 + rng.uniform(-0.15, 0.15)
            pile = S.lathe([(0, bot, "Wood"), (0.22, bot, "Wood"), (0.22, -0.3, "Wood"), (0, -0.3, None)], 8,
                           rot=rng.uniform(0, 1), cx=x, cy=y)
            P.append(pile)
        P.append(S.beam((x, -2.7, -0.6), (x, 0.0, -2.3), 0.12, 0.2, "Wood"))
        P.append(S.beam((x, 0.0, -0.6), (x, 2.7, -2.3), 0.12, 0.2, "Wood"))
    # railing: back and both sides
    R = 2.9
    for t in (-R, -R / 2, 0.0, R / 2, R):
        P.append(S.box((0.16, 0.16, 1.1), (t, -R, 0.0), "Paint"))
        if t > -R:
            P.append(S.box((0.16, 0.16, 1.1), (-R, t, 0.0), "Paint"))
            P.append(S.box((0.16, 0.16, 1.1), (R, t, 0.0), "Paint"))
    for z, hh, ww in ((0.98, 0.18, 0.2), (0.5, 0.12, 0.1)):
        P.append(S.box((2 * R + 0.2, ww, hh), (0, -R, z), "Paint"))
        for sx in (-R, R):
            P.append(S.box((ww, 2 * R - 0.08, hh), (sx, 0.04, z), "Paint"))
    P.append(S.box((5.5, 0.3, 0.03), (0, 2.55, -0.005), "Paint"))       # start line
    # flag pole + pennant (pointing +x)
    px, py = -2.62, -2.62
    P.append(S.lathe([(0, 0.0, "Metal"), (0.08, 0.0, "Metal"), (0.06, 5.0, "Metal"), (0, 5.0, None)], 8, cx=px, cy=py))
    P.append(S.blob((px, py, 5.08), (0.12, 0.12, 0.12), "Metal", u=6, v=4))
    sl = []
    for k in range(5):
        t = k / 4
        x = px + 0.04 + 1.9 * t
        h = 0.95 * (1 - t) + 0.06 * t
        y = py + 0.14 * math.sin(t * math.pi * 1.4)
        zc = 4.45 - 0.12 * t
        sl.append([(x, y - 0.025, zc - h / 2), (x, y + 0.025, zc - h / 2), (x, y + 0.025, zc + h / 2), (x, y - 0.025, zc + h / 2)])
    P.append(S.loft(sl, ["Trim"] * 4, caps=("Trim", "Trim"), tri=False))
    # lifebuoy on the inside of the back rail, facing the rider
    segs, sides, Rm, rm = 16, 6, 0.36, 0.1
    rings = []
    for j in range(segs + 1):
        a = math.tau * j / segs
        rings.append([((Rm + rm * math.cos(math.tau * k / sides)) * math.cos(a) + 1.1, -2.72 + rm * math.sin(math.tau * k / sides),
                       (Rm + rm * math.cos(math.tau * k / sides)) * math.sin(a) + 0.62) for k in range(sides)])
    P.append(S.loft(rings[:-1], ["Paint" if (j // 2) % 2 == 0 else "Trim" for j in range(segs)], closed=True, tri=False))
    # longboard leaning in the back-right corner
    board = S.prism(S.bk.pill(2.5, 0.58), 0.08, "Paint", axis="Z", offset=0.0)
    stripe = S.box((2.3, 0.1, 0.02), (0, 0, 0.075), "Trim")
    b = S.bk.join([board, stripe])
    S.transform(b, Matrix.Translation((2.45, -2.55, 1.28)) @ Matrix.Rotation(math.radians(30), 4, "Z") @
                Matrix.Rotation(math.radians(-72), 4, "Y") @ Matrix.Rotation(math.radians(90), 4, "X"))
    P.append(b)
    return S.assemble(NAME, P)


if __name__ == "__main__":
    S.run(build, NAME, root=S.COURSE)
