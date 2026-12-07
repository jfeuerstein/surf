"""gate_ring: checkpoint ring as a giant lifebuoy, standing in the XZ plane (ring axis = Y), origin at the ring
centre. Torus 7.0 m outer diameter, tube 1.0 m radial x 0.9 m deep (slightly flattened faces), 40 x 10
segments; 8 colour segments alternating Paint and Trim (4 Trim bands centred on the diagonals); a Metal
grab-line rope in 4 swags just outside the rim, held by 4 Metal straps wrapped round the tube at the diagonals.
    bash $SKILL/scripts/bl.sh parts/gate_ring.py [-- nosheet]"""
import math, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "scenery"))
import shapes as S

NAME = "gate_ring"
OUTER = 3.5
TU, TV = 0.5, 0.45          # tube half-size: radial, depth (y)
R = OUTER - TU              # tube centre radius
SEG, SIDES = 40, 10


def section(theta, scale=1.0, flat=0.82):
    """Tube cross-section ring at angle theta round the gate (slightly squared off: superellipse)."""
    out = []
    for k in range(SIDES):
        t = math.tau * k / SIDES
        c, s = math.cos(t), math.sin(t)
        u = TU * scale * math.copysign(abs(c) ** flat, c)
        v = TV * scale * math.copysign(abs(s) ** flat, s)
        out.append(((R + u) * math.cos(theta), v, (R + u) * math.sin(theta)))
    return out


def build():
    off = math.tau / 16                                      # Trim bands centred on 45, 135, 225, 315 deg
    rings = [section(off + math.tau * j / SEG) for j in range(SEG)]
    mats = ["Trim" if (j // 5) % 2 == 0 else "Paint" for j in range(SEG)]
    P = [S.loft(rings, mats, closed=True, tri=False)]
    straps = [math.radians(a) for a in (45, 135, 225, 315)]
    for a in straps:                                         # straps wrapped round the tube
        P.append(S.loft([section(a - 0.07, 1.07), section(a + 0.07, 1.07)], ["Metal"], caps=("Metal", "Metal"), tri=False))
    for a in straps:                                         # rope swags between straps, sagging outward
        pts = []
        for k in range(11):
            t = k / 10
            th = a + t * math.pi / 2
            rr = OUTER + 0.06 + 0.16 * math.sin(math.pi * t) ** 0.8
            pts.append((rr * math.cos(th), 0.0, rr * math.sin(th)))
        pts[0] = ((OUTER + 0.02) * math.cos(a), 0.0, (OUTER + 0.02) * math.sin(a))
        pts[-1] = ((OUTER + 0.02) * math.cos(a + math.pi / 2), 0.0, (OUTER + 0.02) * math.sin(a + math.pi / 2))
        P.append(S.tube(pts, 0.075, sides=5, mats="Metal"))
    return S.assemble(NAME, P)


if __name__ == "__main__":
    S.run(build, NAME, root=S.COURSE)
