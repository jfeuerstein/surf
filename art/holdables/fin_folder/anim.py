"""Clips on the fin folder rig: draw (0.6 s), idle (2 s loop), inspect (3.3 s), inspect_rare (2.67 s).
Saves build/anim.blend.
    bash $SKILL/scripts/bl.sh build/model.blend anim.py -- [strip]

Both bones point +z with roll 0: rx tilts about world x (positive brings the blade tip toward the camera),
ry turns about the long axis (180 shows the back face), rz turns in the front-view plane (positive =
counter-clockwise seen from the camera); ly is up, lz toward the camera. blade rz: 0 open, 180 closed
(it closes counter-clockwise, cutting edge first, and opens clockwise when the flipper tab is pressed)."""
import os
import sys

import bpy

import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(ROOT))
import holdkit as hk  # noqa: E402

arm = bpy.data.objects["fin_folder_rig"]


def draw():
    """Comes up closed, wrist cocks, the tab creeps, the fin snaps open past the lock and the knife recoils."""
    L = 19
    hk.new_clip(arm, "draw", L)
    hk.chans(arm, "grip",
             rx=[(1, 15), (5, 22), (9, -6), (12, -3), (15, 1.5), (19, 0)],
             ry=[(1, -30), (5, -26), (10, 3), (14, -1), (19, 0)],
             rz=[(1, 0), (5, 6), (8, -8), (11, 3), (14, -1), (19, 0)],
             ly=[(1, -1.5), (5, -1.8), (9, 0.4), (13, -0.1), (16, 0.05), (19, 0)])
    hk.chans(arm, "blade", rz=[(1, 180), (5, 177), (6, 170), (9, -5), (11, 2.5), (13, -1), (15, 0), (19, 0)])
    hk.finish_clip(arm, L)


def idle():
    """A slow breathing sway of the wrist; the blade stays locked open. Seamless 2 s loop."""
    import math
    L = 61
    hk.new_clip(arm, "idle", L)
    w = 2 * math.pi / 60
    fr = list(range(1, L + 1, 5))
    hk.chans(arm, "grip", rx=[(f, 1.2 * math.sin(w * (f - 1))) for f in fr],
             rz=[(f, -0.8 * math.sin(w * (f - 1))) for f in fr],
             ly=[(f, 0.06 * (1 - math.cos(2 * w * (f - 1)))) for f in fr])
    hk.finish_clip(arm, L, cyclic=True)


def inspect():
    """Present, a slow turn to the back face (overshoot, hold) and on round to the front, then fold the
    fin shut, a beat, and flick it open with a recoil."""
    L = 100
    hk.new_clip(arm, "inspect", L)
    hk.chans(arm, "grip",
             rx=[(1, 0), (12, 8), (69, 8), (80, 12), (88, 12), (92, 16), (95, 4), (100, 0)],
             rz=[(1, 0), (12, -10), (69, -10), (80, -4), (84, -4), (88, 2), (91, -6), (94, 1.5), (97, -0.5), (100, 0)],
             ry=[(1, 0), (12, 0), (36, 180), (39, 186), (43, 180), (48, 180), (64, 360), (66, 364), (69, 360), (100, 360)],
             ly=[(1, 0), (12, 0.6), (84, 0.6), (91, 0.9), (95, -0.1), (100, 0)],
             lz=[(1, 0), (12, 0.6), (84, 0.6), (96, 0), (100, 0)])
    hk.chans(arm, "blade", rz=[(1, 0), (69, 0), (71, -3), (80, 180), (82, 175), (84, 180), (85, 180), (88, 176),
                               (91, -6), (93, 2.5), (95, -1), (97, 0), (100, 0)])
    hk.finish_clip(arm, L)


def inspect_rare():
    """Snap it shut, dip, toss it spinning; the fin flies open in the air and locks, caught open with a
    squash, then a slow wrist turn to show it off."""
    L = 81
    hk.new_clip(arm, "inspect_rare", L)
    spin = [(11, 10), (16, -80), (21, -170), (26, -260), (31, -350), (33, -364), (36, -357), (40, -360), (81, -360)]
    hk.chans(arm, "grip",
             rz=[(1, 0), (11, 10)] + spin[1:],
             ly=[(1, 0), (11, -1.0), (14, 7), (21, 16), (28, 7), (31, -1.4), (34, 0.5), (38, -0.15), (42, 0), (81, 0)],
             ry=[(1, 0), (42, 0), (54, -35), (68, 3), (73, -1), (78, 0), (81, 0)],
             rx=[(1, 0), (42, 0), (54, 10), (68, -2), (75, 0), (81, 0)])
    hk.set_interp(arm, "grip", {11, 16, 21, 26}, "LINEAR", channel="rz")          # constant spin in the air
    hk.chans(arm, "blade", rz=[(1, 0), (9, 180), (10, 176), (11, 180), (15, 180), (20, 60), (22, -6), (24, 2), (26, 0),
                               (31, 0), (32, -4), (34, 1.5), (36, 0), (81, 0)])
    hk.finish_clip(arm, L)


if __name__ == "__main__":
    idle(); inspect(); inspect_rare(); draw()
    print("clips:", [(c["name"], c["frame_start"], c["frame_end"], c["seconds"]) for c in bk.clips()])
    bk.save_blend(os.path.join(ROOT, "build", "anim.blend"))
    if "strip" in sys.argv:
        hk.strips(arm, ROOT, ["draw", "idle", "inspect", "inspect_rare"], view="front", count=10,
                  counts={"idle": 5, "inspect": 15, "inspect_rare": 15})
