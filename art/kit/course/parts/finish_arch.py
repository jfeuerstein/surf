"""finish_arch: finish over a 10 m wide landing, origin at the base centre (landing level), the rider passes
along +y. Two lifeguard towers at x = +-6.4 m (10.1 m clear between their inner posts at the ground): four
splayed Wood posts with X braces to a Wood platform at 5 m, Paint railing, a Paint cabin with a Metal window
band and a Trim gable roof (~8.5 m), a short Trim pennant on each roof, a steep Wood ladder down the back (+y).
Between the cabins a Banner 10.5 m x 1.8 m, sagging a little and rippling, with a two-row chequered strip
(Banner / Paint) along its bottom.     bash $SKILL/scripts/bl.sh parts/finish_arch.py [-- nosheet]"""
import math, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "scenery"))
import shapes as S
from mathutils import Matrix

NAME = "finish_arch"
TX = 6.4             # tower centre |x|
PZ = 5.0             # platform height
CAB = 2.3            # cabin size
BZ0, BZ1 = 6.0, 7.8  # banner bottom / top


def tower(sx):
    cx = sx * TX
    P = []
    lo, hi = 1.35, 1.1
    corners = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    for ux, uy in corners:
        P.append(S.leg((cx + ux * lo, uy * lo, 0.0), (cx + ux * hi, uy * hi, PZ), 0.24, 0.24, "Wood"))
    for k in range(4):                                     # X braces on each side
        (ax, ay), (bx, by) = corners[k], corners[(k + 1) % 4]
        f = lambda u, z: lo + (hi - lo) * z / PZ
        for z0, z1 in ((0.5, 4.6),):
            P.append(S.beam((cx + ax * f(ax, z0), ay * f(ay, z0), z0), (cx + bx * f(bx, z1), by * f(by, z1), z1), 0.13, 0.13, "Wood"))
            P.append(S.beam((cx + bx * f(bx, z0), by * f(by, z0), z0), (cx + ax * f(ax, z1), ay * f(ay, z1), z1), 0.13, 0.13, "Wood"))
    P.append(S.box((3.0, 3.0, 0.25), (cx, 0, PZ), "Wood"))  # platform
    top = PZ + 0.25
    for ux, uy in corners:                                 # railing posts + rails (Paint)
        P.append(S.box((0.14, 0.14, 1.0), (cx + ux * 1.42, uy * 1.42, top), "Paint"))
    for uy in (-1, 1):
        P.append(S.box((2.98, 0.12, 0.12), (cx, uy * 1.42, top + 0.9), "Paint"))
    P.append(S.box((0.12, 2.98, 0.12), (cx + sx * 1.42, 0, top + 0.9), "Paint"))
    P.append(S.box((CAB, CAB, 2.3), (cx, 0, top), "Paint"))               # cabin
    for y in (-CAB / 2, CAB / 2):                                         # window band front and back
        P.append(S.box((CAB - 0.5, 0.06, 0.75), (cx, y, top + 1.05), "Metal"))
    P.append(S.box((0.06, CAB - 0.5, 0.75), (cx + sx * CAB / 2, 0, top + 1.05), "Metal"))
    rz = top + 2.3
    roof = S.prism([(-1.55, 0.0), (1.55, 0.0), (0.0, 0.95)], CAB + 0.7, "Trim", axis="Y", offset=-(CAB + 0.7) / 2)
    P.append(S.transform(roof, Matrix.Translation((cx, 0, rz))))
    # pennant on the roof ridge, flying outward
    P.append(S.box((0.07, 0.07, 1.0), (cx, CAB / 2 - 0.1, rz + 0.85), "Metal"))
    sl = []
    for k in range(4):
        t = k / 3
        x = cx + sx * (0.04 + 0.9 * t)
        h = 0.5 * (1 - t) + 0.04 * t
        y = CAB / 2 - 0.1 + 0.06 * math.sin(t * math.pi)
        sl.append([(x, y - 0.02, rz + 1.6 - h / 2), (x, y + 0.02, rz + 1.6 - h / 2), (x, y + 0.02, rz + 1.6 + h / 2),
                   (x, y - 0.02, rz + 1.6 + h / 2)])
    P.append(S.loft(sl, ["Trim"] * 3, caps=("Trim", "Trim"), tri=False))
    # ladder down the back (+y)
    for ux in (-0.42, 0.42):
        P.append(S.leg((cx + ux, 3.1, 0.0), (cx + ux, 1.5, PZ + 0.2), 0.1, 0.16, "Wood"))
    for k in range(1, 10):
        t = k / 10
        y, z = 1.5 + 1.6 * t, (PZ + 0.2) * (1 - t)
        P.append(S.box((0.84, 0.09, 0.07), (cx, y, z - 0.035), "Wood"))
    return P


def banner():
    """Solid strip along x: section points (front bottom -> front top, back top -> back bottom)."""
    x0, x1 = -(TX - CAB / 2) - 0.05, (TX - CAB / 2) + 0.05
    cols = 30
    rows = [BZ0, BZ0 + 0.36, BZ0 + 0.72, BZ1]               # two chequer rows, then the field
    th = 0.06
    rings, mats = [], []
    for c in range(cols + 1):
        t = c / cols
        x = x0 + (x1 - x0) * t
        sag = math.sin(math.pi * t)
        wy = 0.12 * math.sin(t * math.pi * 3.0)
        zs = [z - 0.28 * sag * (1 - (z - BZ0) / (BZ1 - BZ0) * 0.55) for z in rows]
        rings.append([(x, wy - th, z) for z in zs] + [(x, wy + th, z) for z in reversed(zs)])
    for c in range(cols):
        chk = lambda r: "Paint" if (c + r) % 2 else "Banner"
        mats.append([chk(0), chk(1), "Banner", "Banner", "Banner", chk(1), chk(0), "Banner"])
    return S.loft(rings, mats, caps=("Banner", "Banner"), tri=False)


def build():
    P = tower(-1) + tower(1) + [banner()]
    return S.assemble(NAME, P)


if __name__ == "__main__":
    S.run(build, NAME, root=S.COURSE)
