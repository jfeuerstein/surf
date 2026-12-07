"""headland: a long low cliff mass for distant silhouettes, ~400 m along x, ~120 m deep, ~80 m tall. Sea cliffs
all round (wave-cut notch, two ledges, battered faces), a top of a few big facets rising from a low tip at -x
(~22 m) to an 80 m crest at +x, horizontal strata cut cleanly (bisect), Cap on the top with triangular drips over
the cliff edge, Foam collar, a small detached stack and boulders off the tip.
Origin: base centre on sea level.     bash $SKILL/scripts/bl.sh parts/headland.py [-- nosheet]"""
import math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import shapes as S

NAME = "headland"
N = 22
RIDGE = [(-205, 18), (-160, 30), (-112, 45), (-72, 41), (-22, 61), (40, 80), (92, 71), (132, 75), (205, 55)]


def ridge(x):
    for (x0, h0), (x1, h1) in zip(RIDGE, RIDGE[1:]):
        if x <= x1:
            t = max(0.0, min(1.0, (x - x0) / (x1 - x0)))
            return h0 + (h1 - h0) * t
    return RIDGE[-1][1]


def build(seed=66):
    rng = random.Random(seed)
    base = []
    for i in range(N):
        a = math.tau * (i + rng.uniform(-0.2, 0.2)) / N
        c, s = math.cos(a), math.sin(a)
        x = 200 * math.copysign(abs(c) ** 0.55, c) * rng.uniform(0.95, 1.03)
        w = 30 + 30 * (x + 200) / 400
        y = w * math.copysign(abs(s) ** 0.6, s) * rng.uniform(0.86, 1.08) + 9 * math.sin(x / 38 + 1.3)
        if s < 0 and -70 < x < -10:          # a bay on the -y side
            y += 16 * math.cos((x + 40) / 30 * math.pi / 2)
        base.append((x, y))
    base = S.ccw(base)
    nrm = S.outward(base)
    h = [ridge(x) + rng.uniform(-3, 3) for x, _ in base]

    wid = [0.35 + 1.3 * (0.5 + 0.5 * math.sin(x / 31 + 0.7 * math.cos(y / 17))) for x, y in base]   # ledge width

    narrow = [min(1.0, (30 + 30 * (x + 200) / 400) / 52.0) for x, _ in base]   # insets shrink where it is narrow

    def ring(d, z_fn, jz=0.6, jxy=1.2, vary=False):
        out = []
        for i, ((x, y), (nx, ny)) in enumerate(zip(base, nrm)):
            dd = (d * (wid[i] if vary else 1) + rng.uniform(-jxy, jxy)) * (narrow[i] if d > 0 else 1)
            out.append((x - nx * dd, y - ny * dd, z_fn(i) + rng.uniform(-jz, jz)))
        return out
    gully = [rng.choice((0.55, 1.0, 1.6)) for _ in base]                   # spurs and gullies at the cliff top
    # (inset, target z, z jitter, xy jitter, varied width); heights kept increasing per vertex below the top
    spec = [(4.5, 13.0, 0.6, 1.2, True), (9.0, 13.8, 0.6, 1.2, True), (10.0, 18.5, 0.6, 1.2, True),
            (8.0, 19.4, 0.6, 1.2, True), (12.0, 34.0, 1.0, 2.5, True), (17.0, 34.8, 0.6, 1.2, True)]
    rings = [ring(-2.5, lambda i: -5.0, 0, 0.5), ring(0.0, lambda i: 0.0, 0.0, 0.3), ring(2.6, lambda i: 1.6, 0.3),
             ring(2.2, lambda i: 3.2, 0.4)]
    for k, (d, z, jz, jxy, vary) in enumerate(spec):
        margin = (len(spec) - k) * 1.2 + 1.0
        r = ring(d, lambda i: min(z, h[i] - margin), jz, jxy, vary)
        prev = rings[-1]
        rings.append([(x, y, max(zz, pz + 0.25)) for (x, y, zz), (_, _, pz) in zip(r, prev)])
    top = ring(19.0, lambda i: h[i], 1.2, 3.0, True)
    rings.append([(x - nx * 12 * (g - 1) * k, y - ny * 12 * (g - 1) * k, z)
                  for (x, y, z), (nx, ny), g, k in zip(top, nrm, gully, narrow)])
    rings.append(ring(36.0, lambda i: h[i] + 7.0 + rng.uniform(-2, 3), 1.5, 6.0))
    land = S.loft(rings, ["Rock"] * (len(rings) - 1), caps=("Rock", "Cap"), tri=True)

    def pick(c, n, band, cur):
        if (n.z > 0.62 and c.z > ridge(c.x) - 12.0) or (c.z > ridge(c.x) - 1.0 and n.z > 0.3):
            return "Cap"
        if c.z > ridge(c.x) - 5.5 and n.z > -0.2 and rng.random() < 0.5:
            return "Cap"
        if n.z < -0.4 and c.z > 2.0:
            return "RockDark"
        return band
    S.strata(land, [2.8, 13.6, 19.0, 34.6, 40.0, 56.0, 61.0],
             ["RockDark", "Rock", "RockDark", "Rock", "RockDark", "Rock", "RockDark", "Rock"], tilt=(0.01, 0.003), pick=pick)

    so = S.Outline(rng, 8, 8.0, 7.0, wobble=(0.1, 0.08), jit=0.1)
    sx, sy = -216.0, 18.0
    L = lambda z, s, m, jz=0.3: (z, s, sx + 0.04 * max(z, 0), sy, 0.09, jz, m)
    stack, srings = S.column(so, [L(-5.0, 1.08, "Rock", 0), L(0.0, 1.0, "RockDark", 0.05), L(1.2, 0.85, "RockDark"),
                                  L(2.6, 0.9, "RockDark"), L(3.2, 1.0, "Rock"), L(13.0, 0.88, "Rock"),
                                  L(13.6, 0.76, "RockDark"), L(18.4, 0.72, "RockDark"), L(19.0, 0.78, ("Cap", "Rock")),
                                  L(23.0, 0.68, "Cap", 0.8)], apex=(sx + 1.6, sy - 1.0, 27.0, "Cap"), twist=0.12)
    parts = [land, stack,
             S.foam([p[:2] for p in rings[2]], rng, width=7.0, z_top=2.2, z_out=0.15, z_bot=-2.5, embed=1.5),
             S.foam([p[:2] for p in srings[2]], rng, width=3.4, z_top=1.4, sub=2)]
    for c, sz in (((-206.0, -16.0, 0.5), (4.0, 3.4, 3.0)), ((-226.0, 2.0, 0.4), (3.0, 2.6, 2.2)),
                  ((150.0, -66.0, 0.5), (4.5, 3.6, 3.2))):
        parts.append(S.boulder(c, sz, rng, "RockDark", sink=0.8))
    return S.assemble(NAME, parts)


if __name__ == "__main__":
    S.run(build, NAME)
