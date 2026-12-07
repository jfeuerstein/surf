"""rock_arch: natural sea arch, ~60 m wide, ~35 m tall, ~15 m deep, standing in the XZ plane (the opening
looks along y). A blocky front-view outline (flat-ish top, square shoulders, irregular arch underside)
lofted through five depth slices that are inset and jittered, so the arch has cliff faces with strata across
them. ~34 m clear at the water, ~24 m clear under the crown. Strata cut cleanly (bisect), RockDark under the
span, Cap on the top. Origin: base centre on sea level.     bash $SKILL/scripts/bl.sh parts/rock_arch.py [-- nosheet]"""
import math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import shapes as S

NAME = "rock_arch"
WL = 0.8
# front outline (x, z), counter-clockwise seen from -y... ordered: left outer edge up, top, right outer edge
# down, right inner edge up, arch underside, left inner edge down. "w" marks the waterline vertices.
OUTLINE = [(-31.5, -3.0), (-31.6, WL, "w_lo"), (-31.0, 6.0), (-29.6, 13.0), (-30.2, 20.0), (-28.6, 26.5),
           (-25.4, 31.0), (-20.0, 33.4), (-12.0, 34.4), (-4.0, 35.0), (4.0, 34.2), (11.0, 33.8), (17.0, 32.2),
           (22.4, 29.4), (25.2, 24.6), (26.2, 18.0), (27.6, 10.5), (27.8, 4.0), (29.0, WL, "w_ro"), (29.4, -3.0),
           (16.4, -3.0), (16.6, WL, "w_ri"), (16.4, 5.0), (15.6, 10.5), (14.2, 15.2), (12.0, 19.0), (9.2, 21.8),
           (5.0, 23.8), (0.6, 24.6), (-4.6, 24.0), (-9.2, 22.6), (-12.8, 19.6), (-14.8, 15.0), (-15.8, 9.5),
           (-16.2, 4.0), (-16.0, WL, "w_li"), (-15.8, -3.0)]
SLICES = [(-7.6, 3.0), (-4.6, 0.0), (4.2, 0.2), (7.4, 3.2)]      # (y, inset m)


def build(seed=44):
    rng = random.Random(seed)
    pts = [(p[0], p[1]) for p in OUTLINE]
    tags = [p[2] if len(p) > 2 else None for p in OUTLINE]
    nrm = S.outward(S.ccw(pts))
    if S.ccw(pts) is not pts:                  # outward() was computed on the reversed list
        nrm = list(reversed(nrm))
    rings = []
    for y, d in SLICES:
        ring = []
        for (x, z), (nx, nz), t in zip(pts, nrm, tags):
            dd = d + rng.uniform(-0.5, 0.5)
            if z <= -3.0 + 1e-6:
                ring.append((x - nx * dd, y + rng.uniform(-0.4, 0.4), -3.0))
            elif t:
                ring.append((x - nx * dd, y + rng.uniform(-0.4, 0.4), WL))
            else:
                ring.append((x - nx * dd + rng.uniform(-0.9, 0.9), y + rng.uniform(-1.4, 1.4), z - nz * dd + rng.uniform(-0.8, 0.8)))
        rings.append(ring)
    arch = S.loft(rings, ["Rock"] * (len(rings) - 1), caps=("Rock", "Rock"), tri=True)

    def pick(c, n, band, cur):
        if n.z > 0.5 and c.z > 26.0:
            return "Cap"
        if n.z < -0.35 and c.z > 3.0:
            return "RockDark"
        return band
    S.strata(arch, [2.6, 9.0, 12.0, 19.5, 22.4, 31.0],
             ["RockDark", "Rock", "RockDark", "Rock", "RockDark", "Rock", "Cap"], tilt=(0.025, 0.0), pick=pick)

    def leg(a, b):
        ia, ib = tags.index(a), tags.index(b)
        return [r[ia][:2] for r in rings] + [r[ib][:2] for r in reversed(rings)]
    parts = [arch,
             S.foam(leg("w_lo", "w_li"), rng, width=3.0, z_top=1.4, sub=2),
             S.foam(leg("w_ri", "w_ro"), rng, width=2.8, z_top=1.3, sub=2)]
    for c, sz in (((-15.0, -10.5, 0.3), (2.6, 2.2, 2.0)), ((-1.0, 3.0, 0.2), (2.0, 1.8, 1.4)),
                  ((13.0, -9.5, 0.3), (2.3, 2.0, 1.7)), ((30.0, 5.0, 0.3), (1.8, 1.6, 1.3))):
        parts.append(S.boulder(c, sz, rng, "RockDark", sink=0.5))
    return S.assemble(NAME, parts)


if __name__ == "__main__":
    S.run(build, NAME)
