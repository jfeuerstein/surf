"""Hook key holdable: a ring-and-hook keychain spinner. Builds every part at its parts.json position,
rigs it (grip -> body -> keyring -> charm), checks the assembly, renders the sheet, saves build/model.blend.
    bash $SKILL/scripts/bl.sh build.py
Origin = finger ring centre = grip bone head. Rest pose: hanging from the finger, J hook down."""
import json
import math
import os
import sys

import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(ROOT))
import holdkit as hk  # noqa: E402

DOC = json.load(open(os.path.join(ROOT, "parts.json")))
SPEC = {p["name"]: p for p in DOC["parts"]}
ROUGH = {"Blade": 0.3, "Accent": 0.35, "Handle": 0.6, "Hardware": 0.2}

R_RING, R_BORE = 1.9, 1.3
BEND_C, BEND_R = (1.45, -7.6), 1.45
HOLE_C, HOLE_R = (1.45, -9.05), 0.25


def mat(name):
    s = SPEC[name]
    return bk.material(s["material_name"], s["color"], s["material"], roughness=ROUGH[s["material_name"]], variation=0.03)


def smoothstep(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def body_outline():
    """Ring arc over the top, filleted into a 1.5 wide handle, J bend, arm with a round claw tip."""
    # handle spine from the fillet foot down to the bend, then the bend, then the arm
    zf = -2.104                                   # where the r 0.6 fillets meet the handle edges
    spine, widths = [], []
    n_h = 70
    for i in range(n_h):
        z = zf + (BEND_C[1] - zf) * i / n_h
        spine.append((0.0, z)); widths.append(1.5)
    n_b = 36
    for i in range(n_b + 1):
        a = math.pi + math.pi * i / n_b
        spine.append((BEND_C[0] + BEND_R * math.cos(a), BEND_C[1] + BEND_R * math.sin(a)))
        t = i / n_b
        widths.append(1.5 - 0.4 * smoothstep(0, 0.5, t) - 0.3 * smoothstep(0.5, 1.0, t))
    p0, p1, p2 = (2.9, -7.6), (2.95, -6.8), (2.65, -6.1)
    n_a = 14
    for i in range(1, n_a + 1):
        t = i / n_a
        spine.append(((1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0],
                      (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1]))
        widths.append(0.8 - 0.2 * t)

    def scallops(i):                              # right side = the handle's -x edge: three finger scallops
        if i >= n_h:
            return 0.0
        z = spine[i][1]
        for z0 in (-2.4, -4.0, -5.6):
            if z0 - 1.6 <= z <= z0:
                return -0.12 * math.sin(math.pi * (z0 - z) / 1.6) ** 2
        return 0.0

    band = hk.offset_outline(spine, widths, right_extra=scallops, cap_n=12)
    fl = hk.circle(0.6, (1.35, zf), 10, math.radians(122.7), math.pi)[:-1]          # TL -> handle +x edge
    fr = hk.circle(0.6, (-1.35, zf), 10, 0.0, math.radians(57.3))[1:]               # handle -x edge -> TR
    top = hk.circle(R_RING, (0, 0), 72, math.radians(237.3), math.radians(-57.3))[1:-1]  # over the top
    return fl + band + fr + top


def body():
    ob = hk.plate("body", body_outline(), 0.5)
    bk.boolean(ob, hk.disc_y("bore_cut", R_BORE, 1.2, (0, 0, 0), 72))
    bk.boolean(ob, hk.disc_y("hole_cut", HOLE_R, 1.2, (HOLE_C[0], 0, HOLE_C[1]), 24))
    bk.bevel(ob, 0.5 * bk.MM, segments=2)
    bk.assign(ob, mat("body"))
    return ob


def race():
    prof = [(1.08, -0.30), (1.11, -0.33), (1.46, -0.33), (1.5, -0.29), (1.5, -0.25), (1.3, -0.25),
            (1.3, 0.25), (1.5, 0.25), (1.5, 0.29), (1.46, 0.33), (1.11, 0.33), (1.08, 0.30)]
    ob = hk.lathe_y("race", prof, (0, 0, 0), steps=64)
    bk.assign(ob, mat("race"))
    return ob


def rr(w, h, r, cx, cz, seg=8):
    return [(x / bk.CM + cx, z / bk.CM + cz) for x, z in bk.rounded_rect(w * bk.CM, h * bk.CM, r * bk.CM, seg)]


def scale(name, side):
    s = SPEC[name]
    x, y, z = s["position_cm"]
    w, _, h = s["size_cm"]
    ob = hk.plate(name, rr(w, h, 0.45, x, z + h / 2), 0.12, side * 0.31)
    bk.bevel(ob, 0.35 * bk.MM, segments=2)
    bk.assign(ob, mat(name))
    return ob


def screws():
    heads = []
    for side in (-1, 1):
        for z in (-3.2, -6.6):
            h = hk.disc_y("screw_%d" % len(heads), 0.2, 0.07, (0.05, side * 0.405, z), 20)
            bk.bevel(h, 0.25 * bk.MM, segments=2)
            bk.apply_modifiers(h)
            heads.append(h)
    ob = bk.join(heads, "screws")
    bk.assign(ob, mat("screws"))
    return ob


def keyring():
    zc = HOLE_C[1] + HOLE_R - 0.085 - 0.95       # wire rests on the top of the hole
    coils = [hk.torus("coil_%d" % i, 0.95, 0.085, (HOLE_C[0] + dx, 0, zc), "X", 40, 8) for i, dx in enumerate((-0.085, 0.085))]
    ob = bk.join(coils, "keyring")
    bk.assign(ob, mat("keyring"))
    return ob


def charm():
    s = SPEC["charm"]
    x, _, zb = s["position_cm"]
    L = s["size_cm"][2]
    top = zb + L

    def hw(t):
        if t <= 0.4:
            return 0.27 + 0.155 * math.sin(math.pi / 2 * t / 0.4)
        return 0.425 * max(0.0, 1 - ((t - 0.4) / 0.6) ** 1.8) ** 0.8

    n = 30
    left = [(x + hw(i / n), top - L * i / n) for i in range(n)]
    right = [(x - hw(i / n), top - L * i / n) for i in range(n)]
    outline = left + [(x, zb)] + right[::-1]
    ob = hk.plate("charm", outline, 0.16)
    bk.boolean(ob, hk.disc_y("charm_hole", 0.2, 0.6, (x, 0, top - 0.4), 20))
    bk.bevel(ob, 0.4 * bk.MM, segments=2)
    bk.assign(ob, mat("charm"))
    return ob


def rig(parts):
    C = bk.CM
    kz = HOLE_C[1] + HOLE_R - 0.085               # keyring pivot: wire centre at the top of the hole
    cz = kz - 2 * 0.95                            # charm pivot: wire centre at the bottom of the ring
    arm = hk.make_rig("hook_key_rig", [
        ("grip", (0, 0, 0), (0, 0, 1.5 * C), None),
        ("body", (0, 0, 0), (0, 0, 1.5 * C), "grip"),
        ("keyring", (1.45 * C, 0, kz * C), (1.45 * C, 0, (kz + 1.2) * C), "body"),
        ("charm", (1.45 * C, 0, cz * C), (1.45 * C, 0, (cz + 0.9) * C), "keyring"),
    ])
    hk.bind(parts, arm, {n: SPEC[n]["bone"] for n in parts})
    return arm


if __name__ == "__main__":
    bk.reset()
    parts = {"body": body(), "race": race(), "scale_front": scale("scale_front", -1),
             "scale_back": scale("scale_back", 1), "screws": screws(), "keyring": keyring(), "charm": charm()}
    arm = rig(parts)
    bk.report()
    bk.check_assembly(DOC, ground=False)
    bk.render_views(os.path.join(ROOT, "build", "hook_key"), label="hook_key")
    bk.save_blend(os.path.join(ROOT, "build", "model.blend"))
