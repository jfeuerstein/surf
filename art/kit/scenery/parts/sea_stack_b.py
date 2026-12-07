"""sea_stack_b: twin pillar joined at the base. A shared base block (~26 x 16 m, 11 m, Cap terrace on top)
with two shafts: the taller (55 m) at -x leaning out, the shorter (35 m) at +x leaning the other way.
Strata bands share their heights across both shafts. Origin: base centre on sea level.
    bash $SKILL/scripts/bl.sh parts/sea_stack_b.py [-- nosheet]"""
import os, random, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import shapes as S

NAME = "sea_stack_b"
ZIG = ("Cap", "Rock")
TILT = (0.05, -0.02)


def shaft(rng, outline, cx, cy, lean_x, top, bands):
    """bands: [(z, scale, material)] from inside the base up; the apex at `top`."""
    lv = []
    for z, s, m in bands:
        f = max(z - 5.0, 0) / (top - 5.0)
        lv.append((z, s, cx + lean_x * f ** 1.3, cy + 0.4 * f, 0.09, 0.25 if z < top - 6 else 0.7, m))
    ob, rings = S.column(outline, lv, apex=(cx + lean_x * 1.05, cy + 0.4, top, "Cap"), tilt=TILT, twist=0.12)
    return ob


def build(seed=21):
    rng = random.Random(seed)
    base_o = S.Outline(rng, 12, 12.5, 8.4, wobble=(0.06, 0.07), jit=0.07, rot=0.0)
    B = lambda z, s, m, j=0.07, jz=0.25: (z, s, 0.0, 0.0, j, jz, m)
    base, brings = S.column(base_o, [B(-3.0, 1.06, "Rock"), B(0.0, 1.0, "RockDark", jz=0.05), B(1.0, 0.88, "RockDark"),
                                     B(2.2, 0.91, "RockDark"), B(2.8, 1.0, "Rock"), B(6.0, 0.95, "Rock", j=0.1),
                                     B(8.0, 0.86, "Cap", jz=0.4)], tilt=TILT, twist=0.04)
    tall = S.Outline(rng, 9, 6.4, 5.8, wobble=(0.10, 0.08), jit=0.08)
    t = shaft(rng, tall, -5.4, 0.2, -3.0, 55.0,
              [(5.0, 1.30, "Rock"), (9.0, 1.18, "Rock"), (12.0, 1.03, "Rock"), (14.0, 0.95, "Rock"),
               (14.4, 0.82, "RockDark"), (17.0, 0.80, "RockDark"), (17.5, 0.91, "Rock"), (21.0, 0.87, "Rock"),
               (25.0, 0.80, "Rock"), (25.4, 0.68, "RockDark"), (28.5, 0.66, "RockDark"), (29.0, 0.76, "Rock"),
               (33.5, 0.71, "Rock"), (38.0, 0.63, "Rock"), (38.4, 0.53, "RockDark"), (41.0, 0.51, "RockDark"),
               (41.5, 0.59, "Rock"), (46.0, 0.55, ZIG), (49.5, 0.50, "Cap"), (53.0, 0.41, "Cap")])
    short = S.Outline(rng, 8, 5.6, 5.0, wobble=(0.12, 0.07), jit=0.09)
    s = shaft(rng, short, 6.4, -0.3, 2.2, 35.0,
              [(5.0, 1.28, "Rock"), (9.0, 1.15, "Rock"), (12.0, 1.0, "Rock"), (14.0, 0.93, "Rock"),
               (14.4, 0.80, "RockDark"), (17.0, 0.78, "RockDark"), (17.5, 0.88, "Rock"), (21.5, 0.83, "Rock"),
               (25.0, 0.76, "Rock"), (25.4, 0.64, "RockDark"), (28.0, 0.62, "RockDark"), (28.5, 0.70, ZIG),
               (31.0, 0.63, "Cap"), (33.5, 0.52, "Cap")])
    parts = [base, t, s, S.foam([p[:2] for p in brings[2]], rng, width=3.0, z_top=1.3, sub=2)]
    for c, sz in (((14.5, -4.0, 0.3), (2.4, 2.0, 1.8)), ((-9.0, -9.0, 0.2), (2.0, 1.7, 1.5)),
                  ((-15.0, 3.5, 0.3), (2.6, 2.1, 1.9)), ((4.0, 9.4, 0.2), (1.7, 1.5, 1.2))):
        parts.append(S.boulder(c, sz, rng, "RockDark", sink=0.5))
    return S.assemble(NAME, parts)


if __name__ == "__main__":
    S.run(build, NAME)
