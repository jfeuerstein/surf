"""lighthouse: a rock base (~24 m wide, 12 m, Foam collar) carrying a Paint plinth, a tapered round tower
(28 m, r 3.0 -> 2.1 m) in Paint with three Trim bands, a corbelled gallery deck with a Metal railing ring, an
octagonal lantern room (Glow glass, Metal mullions), a Trim dome with a Metal finial, and a small keeper's
cottage (Paint walls, Trim roof) beside it. Origin: base centre on sea level.
    bash $SKILL/scripts/bl.sh parts/lighthouse.py [-- nosheet]"""
import math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import shapes as S

NAME = "lighthouse"
ZIG = ("Cap", "Rock")
TX, TY = -2.2, 0.6           # tower axis
Z0, Z1 = 12.8, 40.8          # tower foot and top (28 m)
R0, R1 = 3.0, 2.1
SEG = 16


def r_at(z):
    return R0 + (R1 - R0) * (z - Z0) / (Z1 - Z0)


def build(seed=55):
    rng = random.Random(seed)
    o = S.Outline(rng, 10, 12.0, 10.4, wobble=(0.08, 0.08), jit=0.08)
    L = lambda z, s, m, j=0.08, jz=0.25: (z, s, 0.0, 0.0, j, jz, m)
    rock, rings = S.column(o, [L(-3.0, 1.08, "Rock"), L(0.0, 1.0, "RockDark", jz=0.05), L(1.0, 0.86, "RockDark"),
                               L(2.2, 0.90, "RockDark"), L(2.8, 1.0, "Rock"), L(6.0, 0.90, "Rock", j=0.1),
                               L(6.4, 0.80, "RockDark"), L(8.2, 0.78, "RockDark"), L(8.6, 0.84, ZIG, jz=0.4),
                               L(11.0, 0.72, "Cap", jz=0.3), L(12.0, 0.68, "Cap", j=0.03, jz=0.05)],
                         tilt=(0.02, 0.01), twist=0.1)
    P = [rock, S.foam([p[:2] for p in rings[2]], rng, width=3.0, z_top=1.3, sub=2)]

    # plinth + tower (Trim bands)
    P.append(S.lathe([(4.1, 11.4, "Paint"), (4.1, 12.3, "Paint"), (3.7, 13.1, "Paint"), (0, 13.1, None)], 8,
                     rot=math.pi / 8, cx=TX, cy=TY))
    bands = [Z0, 16.4, 20.0, 24.4, 28.0, 32.4, 36.0, Z1]
    mats = ["Paint", "Trim", "Paint", "Trim", "Paint", "Trim", "Paint"]
    prof = [(0, Z0 - 0.4, "Paint"), (r_at(Z0), Z0 - 0.4, "Paint")]
    prof += [(r_at(z), z, mats[i] if i < len(mats) else "Paint") for i, z in enumerate(bands)]
    prof[-1] = (r_at(Z1), Z1, "Paint")
    prof += [(R1 + 0.9, Z1 + 1.0, "Paint"), (R1 + 1.0, Z1 + 1.35, "Paint"), (0, Z1 + 1.35, None)]   # corbel + deck
    P.append(S.lathe(prof, SEG, cx=TX, cy=TY))
    deck = Z1 + 1.35
    # railing: 8 posts and a top rail ring
    for k in range(8):
        a = math.tau * (k + 0.5) / 8
        P.append(S.box((0.22, 0.22, 1.15), (TX + 2.92 * math.cos(a), TY + 2.92 * math.sin(a), deck), "Metal", rot_z=a))
    ring_path = [(TX + 2.92 * math.cos(math.tau * k / 16), TY + 2.92 * math.sin(math.tau * k / 16), deck + 1.1)
                 for k in range(16)]
    P.append(S.tube(ring_path, 0.13, sides=4, mats="Metal", closed=True))
    mid_path = [(x, y, deck + 0.55) for x, y, _ in ring_path]
    P.append(S.tube(mid_path, 0.06, sides=4, mats="Metal", closed=True))
    # lantern room
    P.append(S.lathe([(1.95, deck, "Metal"), (1.95, deck + 0.7, "Glow"), (1.95, deck + 3.5, "Metal"),
                      (2.05, deck + 3.8, "Metal"), (0, deck + 3.8, None)], 8, rot=math.pi / 8, cx=TX, cy=TY))
    for k in range(8):
        a = math.tau * k / 8 + math.pi / 8
        P.append(S.box((0.16, 0.16, 2.9), (TX + 1.96 * math.cos(a), TY + 1.96 * math.sin(a), deck + 0.65), "Metal", rot_z=a))
    top = deck + 3.8
    P.append(S.lathe([(2.15, top, "Trim"), (1.95, top + 0.7, "Trim"), (1.35, top + 1.4, "Trim"), (0.5, top + 1.85, "Trim"),
                      (0, top + 1.95, None)], SEG, cx=TX, cy=TY))
    P.append(S.blob((TX, TY, top + 2.2), (0.34, 0.34, 0.34), "Metal", u=8, v=5))
    P.append(S.box((0.1, 0.1, 1.0), (TX, TY, top + 2.4), "Metal"))
    # door and windows on the tower (Metal), facing -y and round the side
    for z, a, w, h in ((Z0, -math.pi / 2, 1.3, 2.3), (19.0, -math.pi / 2 + 0.5, 0.7, 1.1), (26.0, -math.pi / 2 - 0.6, 0.7, 1.1),
                       (34.0, -math.pi / 2 + 0.3, 0.7, 1.1)):
        rr = r_at(z + h / 2) - 0.12
        P.append(S.box((w, 0.4, h), (TX + rr * math.cos(a), TY + rr * math.sin(a), z), "Metal", rot_z=a + math.pi / 2))
    # keeper's cottage on the rock top, beside the tower
    cx, cy, rot = 4.4, -0.8, 0.25
    P.append(S.box((4.6, 3.6, 2.7), (cx, cy, 11.6), "Paint", rot_z=rot))
    roof = S.prism([(-2.6, 0.0), (2.6, 0.0), (0.0, 1.7)], 4.2, "Trim", axis="Y", offset=-2.1)
    P.append(S.transform(roof, S.Matrix.Translation((cx, cy, 14.3)) @ S.Matrix.Rotation(rot, 4, "Z") @
                         S.Matrix.Rotation(math.pi / 2, 4, "Z")))
    for dx in (-1.1, 1.1):
        P.append(S.box((0.7, 0.3, 0.9), (cx + dx * math.cos(rot) + 1.8 * math.sin(rot), cy + dx * math.sin(rot) - 1.8 * math.cos(rot), 12.7),
                       "Metal", rot_z=rot))
    for c, sz in (((12.5, -5.0, 0.3), (2.4, 2.0, 1.8)), ((-10.0, -8.5, 0.2), (2.0, 1.7, 1.4)), ((-4.0, 12.0, 0.3), (2.2, 1.8, 1.6))):
        P.append(S.boulder(c, sz, rng, "RockDark", sink=0.5))
    return S.assemble(NAME, P)


if __name__ == "__main__":
    S.run(build, NAME)
