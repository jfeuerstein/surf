"""Clips on the doubloon rig: draw (0.6 s), idle (2 s loop), inspect (3.2 s knuckle roll), inspect_rare
(2.5 s thumb flip). Saves build/anim.blend.
    bash $SKILL/scripts/bl.sh build/model.blend anim.py -- [strip]

Both bones point +z with roll 0, so in each bone's local frame: rx turns about world x (the coin flips end
over end; positive brings its top toward the camera), ry turns about the vertical (the coin's own vertical
axis: 180 shows the compass back), rz rolls it in its own plane (positive = counter-clockwise seen from the
camera); lx is sideways (+x), ly up, lz toward the camera. All coin motion is on `coin` (head at the coin
centre); `grip` only adds wrist motion."""
import math
import os
import sys

import bpy

import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(ROOT))
import holdkit as hk  # noqa: E402

arm = bpy.data.objects["doubloon_rig"]


def draw():
    """Flips up from below the fingers: a half flip end over end with a spin, overshoots, drops into the
    pinch with a little dip and settles upright."""
    L = 19
    hk.new_clip(arm, "draw", L)
    hk.chans(arm, "grip",
             rx=[(1, 12), (5, 16), (10, -4), (14, 1), (19, 0)],
             ry=[(1, -15), (6, -12), (11, 3), (15, -1), (19, 0)],
             ly=[(1, -1.0), (5, -1.3), (10, 0.3), (14, -0.05), (19, 0)])
    hk.chans(arm, "coin",
             ly=[(1, -6.0), (4, -6.4), (9, 1.1), (12, -0.35), (15, 0.12), (19, 0)],
             lz=[(1, 1.5), (4, 1.6), (10, -0.2), (14, 0.05), (19, 0)],
             rx=[(1, -180), (4, -192), (10, 8), (13, -4), (16, 1.5), (19, 0)],
             ry=[(1, -110), (4, -118), (10, 6), (13, -2.5), (16, 0.8), (19, 0)],
             rz=[(1, 20), (4, 24), (10, -4), (14, 1), (19, 0)])
    hk.finish_clip(arm, L)


def idle():
    """Held up between thumb and finger: a slow yaw that rolls the light across the faces, a slight tilt
    and rock, the wrist breathing. Seamless 2 s loop; frame 1 is the rest pose."""
    L = 61
    hk.new_clip(arm, "idle", L)
    w = 2 * math.pi / 60
    fr = list(range(1, L + 1, 5))

    def wave(a, ph=0.0, k=1):
        return [(f, a * (math.sin(k * w * (f - 1) + ph) - math.sin(ph))) for f in fr]
    hk.chans(arm, "coin", ry=wave(7.0), rz=wave(2.2, 1.2), rx=wave(1.5, 0.0, 2))
    hk.chans(arm, "grip", rx=wave(1.0, 0.5), ly=[(f, 0.05 * (1 - math.cos(2 * w * (f - 1)))) for f in fr])
    hk.finish_clip(arm, L, cyclic=True)


def inspect():
    """Knuckle roll: lifts out of the pinch, walks 6.6 cm to the left in four hops (each a half turn about
    its vertical axis while it arcs up and over, a beat on every knuckle), shows off, walks back the other
    way in four quicker hops and drops into the pinch."""
    L = 97
    hk.new_clip(arm, "inspect", L)
    step, rise, base = 1.65, 1.3, 0.6
    lx, ly, ry, rz = [(1, 0), (8, 0)], [(1, 0), (5, 0.75), (8, base)], [(1, 0), (8, 0)], [(1, 0), (5, -4), (8, 0)]
    for k in range(4):                                   # out: toward -x, ry 0 -> 720
        s = 8 + 9 * k
        lx += [(s + 7, -step * (k + 1)), (s + 9, -step * (k + 1))]
        ly += [(s + 3.5, base + rise), (s + 7, base - 0.12), (s + 8.5, base)]
        ry += [(s + 7, 180 * (k + 1)), (s + 9, 180 * (k + 1))]
        rz += [(s + 3.5, 7), (s + 7, -2.5), (s + 9, 0)]
    ry = ry[:-1] + [(47, 728), (51, 717), (56, 720)]      # the pause: settle and show
    lx.append((56, -4 * step))
    ly.append((56, base))
    rz.append((56, 0))
    for k in range(4):                                   # back: toward +x, ry 720 -> 0, 8 frames a hop
        s = 56 + 8 * k
        lx += [(s + 6, -step * (3 - k)), (s + 8, -step * (3 - k))]
        ly += [(s + 3, base + rise * 0.85), (s + 6, base - 0.12), (s + 7.5, base)]
        ry += [(s + 6, 720 - 180 * (k + 1)), (s + 8, 720 - 180 * (k + 1))]
        rz += [(s + 3, -7), (s + 6, 2.5), (s + 8, 0)]
    ly = ly[:-1] + [(88, base), (92, -0.3), (94.5, 0.1), (97, 0)]
    hk.chans(arm, "coin", lx=lx, ly=ly, ry=ry, rz=rz,
             rx=[(1, 0), (44, 0), (50, -9), (56, 0), (97, 0)])
    hk.chans(arm, "grip",
             rx=[(1, 0), (8, 6), (88, 6), (93, -1.5), (97, 0)],
             rz=[(1, 0), (8, -3), (44, -6), (56, -6), (88, -2), (94, 0.8), (97, 0)],
             ly=[(1, 0), (8, 0.3), (88, 0.3), (93, -0.25), (97, 0)])
    hk.finish_clip(arm, L)


def inspect_rare():
    """The big flip: the thumb cocks the coin, flicks it 23.5 cm straight up spinning end over end (five
    turns, constant speed), it falls back and is caught with a dip, then a slow turn to catch the light."""
    L = 76
    hk.new_clip(arm, "inspect_rare", L)
    up, apex, down = 9, 22, 35
    h0, H = -0.4, 23.5
    ly = [(1, 0), (6, -0.6), (up, h0)]
    for f in range(up + 2, down, 2):
        if f < apex:
            ly.append((f, H - (H - h0) * ((apex - f) / (apex - up)) ** 2))
        elif f > apex:
            ly.append((f, H - H * ((f - apex) / (down - apex)) ** 2))
    ly += [(apex, H), (down, 0.0), (38, -1.0), (42, 0.35), (46, -0.1), (50, 0), (76, 0)]
    ly.sort()
    hk.chans(arm, "coin", ly=ly,
             rx=[(1, 0), (6, -14), (up, -10), (down, 1790), (37, 1803), (40, 1797), (44, 1800), (76, 1800)],
             ry=[(1, 0), (up, 0), (apex, 25), (down, 0), (50, 0), (58, 12), (67, -2), (76, 0)],
             rz=[(1, 0), (up, 0), (apex, -10), (down, 0), (38, 2), (43, 0), (76, 0)])
    hk.set_interp(arm, "coin", {up}, "LINEAR", channel="rx")             # constant spin in the air
    hk.chans(arm, "grip",
             rx=[(1, 0), (6, 5), (up, -6), (13, -2), (20, 0), (down, 0), (37, -5), (41, 2), (46, 0), (76, 0)],
             ly=[(1, 0), (6, -0.5), (up, 0.6), (14, 0), (down, 0), (37, -0.8), (41, 0.2), (45, 0), (76, 0)])
    hk.finish_clip(arm, L)


if __name__ == "__main__":
    idle(); inspect(); inspect_rare(); draw()
    print("clips:", [(c["name"], c["frame_start"], c["frame_end"], c["seconds"]) for c in bk.clips()])
    bk.save_blend(os.path.join(ROOT, "build", "anim.blend"))
    if "strip" in sys.argv:
        hk.strips(arm, ROOT, ["draw", "idle", "inspect", "inspect_rare"], view="front", count=10,
                  views={"inspect": (0.45, -1.0, 0.3), "idle": (0.45, -1.0, 0.3)},
                  counts={"idle": 5, "inspect": 15, "inspect_rare": 15})
