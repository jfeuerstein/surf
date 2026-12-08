"""Clips on the trident fan rig: draw (0.6 s), idle (2 s loop), inspect (3.17 s), inspect_rare (2.67 s).
Saves build/anim.blend.
    bash $SKILL/scripts/bl.sh build/model.blend anim.py -- [strip]

Every bone points +z with roll 0, so in each bone's local frame: rx tilts about world x (positive brings
the tips toward the camera), ry turns about the long axis (180 shows the back face), rz turns in the
front-view plane (positive = counter-clockwise seen from the camera); lx is world x, ly is up, lz toward
the camera. The three tine bones sit on the pivot (4.75 above the grip origin) and only turn rz:
  tine_M: 0 open (up), 180 stowed (it swings up through the -x side when it opens);
  tine_L: 0 open (24 deg left), -24 shut into one blade with tine_M, +51 peacock (75 deg left),
          +96 pinwheel (120 deg), +156 stowed (opens up through the -x side);
  tine_R: the mirror: 0 open, +24 shut, -51 peacock, -96 pinwheel, -156 stowed (opens through +x).
The pinwheel spins the whole tool about the pivot: grip rz = a, with lx = PZ sin a, ly = PZ (1 - cos a)
keyed every frame so the pivot stays put."""
import math
import os
import sys

import bpy

import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(ROOT))
import holdkit as hk  # noqa: E402

arm = bpy.data.objects["trident_fan_rig"]
PZ = 4.75


def draw():
    """Comes up stowed and cocked, the wrist flicks clockwise and the middle tine swings open, the side tines
    follow on the rebound (left, then right a frame later), each overshoots and settles."""
    L = 19
    hk.new_clip(arm, "draw", L)
    hk.chans(arm, "grip",
             rx=[(1, 18), (5, 24), (9, -6), (12, -3), (15, 1.5), (19, 0)],
             ry=[(1, -30), (5, -26), (10, 3), (14, -1), (19, 0)],
             rz=[(1, 0), (5, 9), (8, -10), (11, 5), (14, -1.5), (17, 0.4), (19, 0)],
             ly=[(1, -1.6), (5, -1.9), (9, 0.4), (13, -0.1), (16, 0.05), (19, 0)])
    hk.chans(arm, "tine_M", rz=[(1, 180), (5, 180), (6, 176), (8, 95), (10, -8), (12, 3.5), (14, -1.2), (16, 0.3), (19, 0)])
    hk.chans(arm, "tine_L", rz=[(1, 156), (6, 156), (7, 152), (9, 80), (11, -7), (13, 3), (15, -1), (17, 0.3), (19, 0)])
    hk.chans(arm, "tine_R", rz=[(1, -156), (7, -156), (8, -152), (10, -80), (12, 7), (14, -3), (16, 1), (18, -0.3), (19, 0)])
    hk.finish_clip(arm, L)


def idle():
    """A slow wrist sway; the tines breathe a degree or two out of phase. Seamless 2 s loop; every channel
    starts at 0 (the pose the other clips end on)."""
    L = 61
    hk.new_clip(arm, "idle", L)
    w = 2 * math.pi / 60
    fr = list(range(1, L + 1, 5))

    def wave(a, ph):
        return [(f, a * (math.sin(w * (f - 1) + ph) - math.sin(ph))) for f in fr]
    hk.chans(arm, "grip", rx=wave(1.2, 0.0), rz=wave(-0.8, 0.0),
             ly=[(f, 0.06 * (1 - math.cos(2 * w * (f - 1)))) for f in fr])
    hk.chans(arm, "tine_L", rz=wave(1.6, 0.0))
    hk.chans(arm, "tine_R", rz=wave(-1.6, -0.9))
    hk.chans(arm, "tine_M", rz=wave(0.8, -1.8))
    hk.finish_clip(arm, L, cyclic=True)


def inspect():
    """Present; the side tines sweep shut onto the middle one (one blade); the hand turns it to show the back,
    then on round to the front while the tines fan wide past the trident to a 150 degree peacock fan
    (overshoot, hold a beat), and snap back to the trident pose with a recoil."""
    L = 96
    hk.new_clip(arm, "inspect", L)
    hk.chans(arm, "grip",
             rx=[(1, 0), (12, 8), (46, 8), (60, 5), (66, 4), (82, 5), (86, 6), (89, 1), (92, 2.5), (96, 0)],
             rz=[(1, 0), (12, -7), (46, -7), (58, -2), (66, 0), (82, 0), (86, -2), (89, 3), (92, -1), (96, 0)],
             ry=[(1, 0), (20, 0), (33, 180), (36, 186), (40, 180), (48, 180), (62, 360), (64, 363), (67, 360), (96, 360)],
             ly=[(1, 0), (12, 0.6), (48, 0.6), (64, 1.3), (82, 1.3), (86, 1.4), (89, 0.2), (92, 0.45), (96, 0)],
             lz=[(1, 0), (12, 0.5), (82, 0.5), (92, 0), (96, 0)])
    hk.chans(arm, "tine_L", rz=[(1, 0), (5, 3), (12, -26.5), (15, -23), (18, -24.2), (20, -24), (54, -24), (57, -28.5),
                                (64, 55.5), (67, 49.5), (70, 51.6), (73, 51), (84, 51), (86, 53.5), (89, -5),
                                (91, 2.2), (93, -0.7), (96, 0)])
    hk.chans(arm, "tine_R", rz=[(1, 0), (7, -3), (14, 26.5), (17, 23), (20, 24.2), (22, 24), (55, 24), (58, 28.5),
                                (65, -55.5), (68, -49.5), (71, -51.6), (74, -51), (84, -51), (86, -53.5), (89, 5),
                                (91, -2.2), (93, 0.7), (96, 0)])
    hk.chans(arm, "tine_M", rz=[(1, 0), (13, -1.5), (16, 1), (19, 0), (63, 0), (66, -2), (69, 1.2), (72, 0),
                                (89, 0), (90, 1.5), (92, -0.6), (94, 0), (96, 0)])
    hk.finish_clip(arm, L)


def spin_angle(f):
    """Pinwheel angle (degrees) per frame: a wind-up to -12, ease into 24 deg/frame, two full turns, ease out
    onto 720 at frame 50, then a damped overshoot round the catch."""
    f0, a0, a1, a2, f3 = 12, 20, 42, 50, 60
    if f <= f0:
        return -12.0 * hk_smooth((f - 1) / (f0 - 1))
    vmax = (720 + 12) / ((a0 - f0) / 2 + (a1 - a0) + (a2 - a1) / 2)
    if f <= a0:
        t = f - f0
        return -12 + vmax * t * t / (2 * (a0 - f0))
    base = -12 + vmax * (a0 - f0) / 2
    if f <= a1:
        return base + vmax * (f - a0)
    base += vmax * (a1 - a0)
    if f <= a2:
        t = f - a1
        return base + vmax * (t - t * t / (2 * (a2 - a1)))
    t = f - a2
    return 720 + 9.0 * math.sin(math.pi * t / 5.0) * math.exp(-t / 3.5) if f < f3 else 720.0


def hk_smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def inspect_rare():
    """Pinwheel: the tines spread evenly (120 deg apart) as the hand dips and winds up, the whole fan spins two
    turns about the pivot with a small toss, the tines drag behind as it speeds up and whip ahead at the
    catch, then fold back into the trident pose and settle."""
    L = 81
    hk.new_clip(arm, "inspect_rare", L)
    frames = list(range(1, 61))
    lift = lambda f: 1.4 * math.sin(math.pi * (f - 14) / 36) ** 2 if 14 <= f <= 50 else 0.0
    dip = lambda f: -0.6 * math.sin(math.pi * (f - 1) / 13) if f <= 14 else 0.0
    rz, lx, ly = [], [], []
    for f in frames:
        a = spin_angle(f)
        r = math.radians(a)
        rz.append((f, a))
        lx.append((f, PZ * math.sin(r)))
        ly.append((f, PZ * (1 - math.cos(r)) + lift(f) + dip(f)))
    hk.chans(arm, "grip", rz=rz + [(81, 720)], lx=lx + [(81, 0)],
             ly=ly + [(63, -0.35), (67, 0.12), (71, -0.04), (75, 0), (81, 0)],
             lz=[(1, 0), (12, 0.5), (30, 1.2), (50, 0.5), (60, 0.3), (72, 0), (81, 0)],
             rx=[(1, 0), (12, 6), (50, 6), (58, 9), (66, -2), (72, 0.8), (77, 0), (81, 0)])
    hk.set_interp(arm, "grip", set(frames), "LINEAR", channel="rz")
    hk.set_interp(arm, "grip", set(frames), "LINEAR", channel="lx")
    # spread values plus the drag: behind (clockwise, negative) while the spin speeds up, ahead at the catch
    drag = {1: 0, 12: 0, 15: -10, 19: -14, 24: -6, 40: -5, 46: 4, 51: 15, 54: -7, 57: 4, 60: -1.5, 62: 0}
    spread = {1: 0, 4: -4, 10: 101, 12: 95, 14: 96.5, 16: 96, 62: 96, 64: 99, 70: -5, 73: 2, 76: -0.6, 79: 0, 81: 0}

    def mix(base, d, k=1.0, sign=1, lag=0):
        fs = sorted(set(base) | {f + lag for f in d})
        def interp(tab, f):
            ks = sorted(tab)
            if f <= ks[0]:
                return tab[ks[0]]
            for a, b in zip(ks, ks[1:]):
                if a <= f <= b:
                    return tab[a] + (tab[b] - tab[a]) * (f - a) / (b - a)
            return tab[ks[-1]]
        dd = {f + lag: v for f, v in d.items()}
        return [(f, sign * interp(base, f) + k * interp(dd, f)) for f in fs if 1 <= f <= L]
    hk.chans(arm, "tine_L", rz=mix(spread, drag, 1.0, 1, 0))
    hk.chans(arm, "tine_R", rz=mix(spread, drag, 1.0, -1, 1))
    hk.chans(arm, "tine_M", rz=mix({1: 0, 81: 0}, drag, 0.8, 1, 0))
    hk.finish_clip(arm, L)


if __name__ == "__main__":
    idle(); inspect(); inspect_rare(); draw()
    print("clips:", [(c["name"], c["frame_start"], c["frame_end"], c["seconds"]) for c in bk.clips()])
    bk.save_blend(os.path.join(ROOT, "build", "anim.blend"))
    if "strip" in sys.argv:
        hk.strips(arm, ROOT, ["draw", "idle", "inspect", "inspect_rare"], view="front", count=10,
                  counts={"idle": 5, "inspect": 15, "inspect_rare": 15})
