"""sea_stack_c: squat wide stack (~35 m wide, 25 m tall) with battered sides, a broad tilted Cap top with a
small knoll, and a sea cave on the -y face at the waterline: an arched mouth ~10 m wide and ~8 m tall,
~6 m deep, RockDark inside. Origin: base centre on sea level.
    bash $SKILL/scripts/bl.sh parts/sea_stack_c.py [-- nosheet]"""
import math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import shapes as S

NAME = "sea_stack_c"
ZIG = ("Cap", "Rock")
TILT = (0.06, 0.03)
CAVE = -math.pi / 2          # the cave faces -y
HALF = 0.40                  # half the angle the mouth spans (rad)
K = 9                        # vertices across the mouth


def build(seed=33):
    rng = random.Random(seed)
    ang = [CAVE - HALF + 2 * HALF * k / (K - 1) for k in range(K)]
    for i in range(8):         # the rest of the outline, round the back
        a = CAVE + HALF + (2 * math.pi - 2 * HALF) * (i + 1) / 9 + rng.uniform(-0.12, 0.12)
        ang.append(a)
    o = S.Outline(rng, 0, 17.5, 13.0, wobble=(0.08, 0.09), jit=0.09, angles=ang)
    o.xy[0] = (o.xy[0][0] * 0.97, o.xy[0][1] * 0.97)

    def u(i):                  # -1 .. 1 across the mouth, None outside it
        return (2 * i / (K - 1) - 1) if i < K else None

    def depth(i):              # how far the cave pushes in (fraction of the radius)
        t = u(i)
        return 1.0 if t is None or abs(t) >= 0.999 else 1.0 - 0.48 * math.cos(t * math.pi / 2) ** 0.7

    def arch(i):               # cave roof height at this vertex
        t = u(i)
        return 2.2 if t is None else 2.2 + 6.6 * max(0.0, 1 - t * t) ** 0.6

    def ring(z_fn, s, push=None, jxy=0.06, jz=0.2):
        pts = o.ring(0.0, s, 0, 0, jxy, jz, TILT, push)
        return [(x, y, z + z_fn(i)) for i, (x, y, z) in enumerate(pts)]
    rings = [ring(lambda i: -3.0, 1.08),
             ring(lambda i: 0.0, 1.0, lambda i, a: depth(i), jz=0.05),
             ring(lambda i: 1.0 if u(i) is None else 0.6, 0.86, lambda i, a: depth(i) if u(i) is not None else 1.0),
             ring(lambda i: arch(i), 0.9, lambda i, a: depth(i) if u(i) is not None else 1.0),
             ring(lambda i: arch(i) + (0.9 if u(i) is not None else 0.6), 1.0, jz=0.15),
             ring(lambda i: 7.5 if u(i) is None else arch(i) + 2.0, 0.97, jxy=0.10, jz=0.3),
             ring(lambda i: 11.0, 0.91, jxy=0.10, jz=0.3),
             ring(lambda i: 12.6, 0.86, jxy=0.08, jz=0.1)]
    inside = lambda m: [m] * o.n
    mats = ["Rock", inside("RockDark"), inside("RockDark"), inside("RockDark"), "Rock", "Rock", "Rock"]
    lower = S.loft(rings, mats, caps=("Rock", "Rock"), tri=True)
    up = S.Outline(rng, 9, 17.5, 13.0, wobble=(0.08, 0.09), jit=0.09)
    U = lambda z, s, m, j=0.08, jz=0.3: (z, s, 0.6, 0.4, j, jz, m)
    upper, _ = S.column(up, [U(12.3, 0.76, "RockDark", jz=0.05), U(15.6, 0.74, "RockDark"), U(16.1, 0.84, "Rock"),
                             U(19.5, 0.79, "Rock", j=0.11), U(22.0, 0.73, ZIG, jz=0.8), U(23.6, 0.65, "Cap", jz=0.4)],
                        apex=(1.5, 1.0, 24.6, "Cap"), tilt=TILT, twist=0.06)
    knoll = S.boulder((-6.5, 3.0, 23.6), (5.0, 4.2, 2.6), rng, "Cap", npts=14)
    wl = [(x, y) for x, y, z in rings[2]]
    parts = [lower, upper, knoll, S.foam(wl, rng, width=3.2, z_top=1.3, sub=2)]
    for c, sz in (((19.5, -6.0, 0.3), (2.8, 2.2, 2.0)), ((-17.0, -8.0, 0.2), (2.2, 1.9, 1.6)),
                  ((3.5, -15.8, 0.2), (1.6, 1.4, 1.2)), ((-12.0, 13.0, 0.3), (2.6, 2.0, 1.8))):
        parts.append(S.boulder(c, sz, rng, "RockDark", sink=0.5))
    return S.assemble(NAME, parts)


if __name__ == "__main__":
    S.run(build, NAME)
