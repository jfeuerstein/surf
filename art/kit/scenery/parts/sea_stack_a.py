"""sea_stack_a: tall eroded pillar, ~40 m, ~14 m wide at the waterline, leaning, with a lower shoulder.
Bands bottom to top: wave-cut notch (RockDark), Rock, undercut RockDark, Rock, undercut RockDark, Rock, Cap
(zigzag edge). Origin: base centre on sea level.     bash $SKILL/scripts/bl.sh parts/sea_stack_a.py [-- nosheet]"""
import os, random, sys
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import shapes as S

NAME = "sea_stack_a"
ZIG = ("Cap", "Rock")


def build(seed=7):
    rng = random.Random(seed)
    lean = lambda z: (2.8 * (max(z, 0) / 40) ** 1.4, 1.0 * max(z, 0) / 40)

    def L(z, s, j=0.09, jz=0.25, m="Rock"):
        dx, dy = lean(z)
        return (z, s, dx, dy, j, jz, m)
    main = S.Outline(rng, 9, 7.3, 6.6, wobble=(0.10, 0.08), jit=0.08)
    # one flatter cliff face on the -y side
    flat = lambda i, a: 0.86 if -2.2 < (a % S.TAU) - S.TAU < -1.0 else 1.0
    levels = [L(-3.0, 1.10, m="Rock"), L(0.0, 1.0, jz=0.05, m="RockDark"), L(1.0, 0.82, m="RockDark"),
              L(2.2, 0.86, m="RockDark"), L(2.8, 1.0, m="Rock"), L(5.5, 0.97, m="Rock"), L(8.5, 0.93, j=0.12, m="Rock"),
              L(11.0, 0.88, m="Rock"), L(11.4, 0.76, m="RockDark"), L(13.4, 0.73, m="RockDark"),
              L(13.9, 0.85, m="Rock"), L(17.0, 0.82, j=0.12, m="Rock"), L(21.0, 0.76, m="Rock"),
              L(24.5, 0.67, m="Rock"), L(24.9, 0.55, m="RockDark"), L(29.0, 0.53, m="RockDark"),
              L(29.5, 0.61, m="Rock"), L(32.6, 0.57, jz=0.5, m=ZIG), L(35.4, 0.53, jz=1.0, m="Cap"),
              L(38.6, 0.44, jz=0.3, m="Cap")]
    ax, ay = lean(40.0)
    stack, rings = S.column(main, levels, apex=(ax + 0.6, ay - 0.3, 40.0, "Cap"), tilt=(0.06, 0.02),
                            twist=0.12, push=flat)

    sh = S.Outline(rng, 8, 3.6, 3.0, wobble=(0.12, 0.06), jit=0.1, rot=0.3)
    sx, sy = -5.9, 2.0
    sl = [(-3.0, 1.05, sx, sy, 0.06, 0.0, "Rock"), (0.0, 1.0, sx, sy, 0.06, 0.05, "RockDark"),
          (1.0, 0.82, sx, sy, 0.06, 0.2, "RockDark"), (2.2, 0.86, sx, sy, 0.06, 0.2, "RockDark"),
          (2.8, 1.0, sx - 0.2, sy, 0.08, 0.2, "Rock"), (8.5, 0.86, sx - 0.5, sy, 0.1, 0.3, ZIG),
          (10.6, 0.78, sx - 0.6, sy, 0.08, 0.6, "Cap")]
    shoulder, srings = S.column(sh, sl, apex=(sx - 1.4, sy + 0.4, 12.6, "Cap"), tilt=(0.06, 0.02), twist=0.1)

    parts = [stack, shoulder,
             S.foam([p[:2] for p in rings[2]], rng, width=2.8, z_top=1.3, sub=2),
             S.foam([p[:2] for p in srings[2]], rng, width=2.2, z_top=1.1, sub=2)]
    for c, s in (((7.8, -3.6, 0.4), (2.6, 2.1, 1.9)), ((2.5, -8.2, 0.2), (1.9, 1.6, 1.4)),
                 ((-1.0, 7.8, 0.3), (2.2, 1.8, 1.6)), ((-11.0, -1.0, 0.2), (1.5, 1.3, 1.1))):
        parts.append(S.boulder(c, s, rng, "RockDark", sink=0.5))
    return S.assemble(NAME, parts)


if __name__ == "__main__":
    S.run(build, NAME)
