"""buoy: channel marker, ~4 m above the water. A 12-sided float (r ~1.05 m, Trim / Paint / Trim bands, waterline
at z = 0, Metal counterweight below), a 4-leg Metal cage mast with two rings and a Trim daymark board inside it,
a Glow lamp with a Metal cap on top, and a small Foam ring. Origin: base centre on sea level.
    bash $SKILL/scripts/bl.sh parts/buoy.py [-- nosheet]"""
import math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import shapes as S

NAME = "buoy"


def build(seed=99):
    rng = random.Random(seed)
    P = [S.lathe([(0, -1.25, "Metal"), (0.32, -1.25, "Metal"), (0.32, -0.75, "Metal"), (0.88, -0.62, "Trim"),
                  (1.05, -0.25, "Trim"), (1.05, 0.45, "Paint"), (1.05, 0.85, "Trim"), (1.05, 1.25, "Trim"),
                  (0.95, 1.38, "Paint"), (0.62, 1.48, "Paint"), (0, 1.5, None)], 12, rot=math.pi / 12)]
    # cage mast: four legs leaning in, two rings
    top_z, r_lo, r_hi = 3.45, 0.62, 0.3
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        P.append(S.beam((r_lo * math.cos(a), r_lo * math.sin(a), 1.4), (r_hi * math.cos(a), r_hi * math.sin(a), top_z + 0.05),
                        0.11, 0.11, "Metal"))
    for z in (2.4, top_z):
        r = r_lo + (r_hi - r_lo) * (z - 1.4) / (top_z - 1.4)
        P.append(S.tube([(r * math.cos(math.pi / 4 + k * math.pi / 2), r * math.sin(math.pi / 4 + k * math.pi / 2), z)
                         for k in range(4)], 0.06, sides=4, mats="Metal", closed=True))
    P.append(S.box((0.78, 0.07, 0.9), (0, 0, 2.45), "Trim", rot_z=math.pi / 4))       # daymark board
    P.append(S.lathe([(0.36, top_z, "Metal"), (0.36, top_z + 0.08, "Metal"), (0.2, top_z + 0.08, "Glow"),
                      (0.2, top_z + 0.42, "Metal"), (0.26, top_z + 0.45, "Metal"), (0.08, top_z + 0.56, "Metal"),
                      (0, top_z + 0.58, None)], 8, rot=math.pi / 8))
    ring = [(1.02 * math.cos(math.tau * k / 12), 1.02 * math.sin(math.tau * k / 12)) for k in range(12)]
    P.append(S.foam(ring, rng, width=0.45, z_top=0.25, z_out=0.03, z_bot=-0.3, embed=0.12, scallop=0.15, sub=2))
    return S.assemble(NAME, P)


if __name__ == "__main__":
    S.run(build, NAME)
