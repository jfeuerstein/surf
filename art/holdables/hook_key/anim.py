"""Clips on the hook key rig: draw (0.6 s), idle (2 s loop), inspect (3 s), inspect_rare (2.5 s).
Saves build/anim.blend.
    bash $SKILL/scripts/bl.sh build/model.blend anim.py -- [strip]

Every bone points +z with roll 0, so in each bone's local frame: rx tilts about world x (negative brings
the hanging hook toward the camera), ry turns about the vertical (world z), rz turns in the front-view
plane about the ring axis (positive = counter-clockwise seen from the camera); ly is up, lz toward the camera.
body rz = the spin around the finger; keyring/charm rz = in-plane pendulum, rx = out-of-plane swing,
ry = twist. The keyring and charm are secondary motion: they lag the body and whip past at every stop."""
import math
import os
import sys

import bpy

import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(ROOT))
import holdkit as hk  # noqa: E402

arm = bpy.data.objects["hook_key_rig"]


def draw():
    """Spins in from below: cocked back, a whip spin of just over a turn, caught, keyring flicks and settles."""
    L = 19
    hk.new_clip(arm, "draw", L)
    hk.chans(arm, "grip",
             rx=[(1, 18), (4, 24), (10, -4), (13, -5), (16, 1.5), (19, 0)],
             ry=[(1, -25), (4, -30), (10, 4), (13, 2), (16, -0.5), (19, 0)],
             ly=[(1, -1.2), (4, -1.6), (10, 0.3), (13, 0.2), (16, -0.05), (19, 0)])
    hk.chans(arm, "body", rz=[(1, -360), (4, -385), (7, -290), (9, -140), (11, -5), (12, 10), (14, -4), (16, 1.5), (18, 0), (19, 0)])
    ring = [(1, 0), (4, 12), (7, -35), (10, -20), (12, 55), (14, -25), (16, 12), (17.5, -4), (19, 0)]
    hk.chans(arm, "keyring", rz=ring, ry=[(1, 0), (8, -15), (12, 20), (15, -8), (19, 0)])
    hk.chans(arm, "charm", rz=hk.delayed(ring, 1.5, 1.2, L), ry=[(1, 0), (9, 18), (13, -22), (16, 9), (19, 0)])
    hk.finish_clip(arm, L)


def idle():
    """Hangs from the finger and sways like a pendulum; ring and charm trail it. Seamless 2 s loop."""
    L = 61
    hk.new_clip(arm, "idle", L)
    w = 2 * math.pi / 60
    fr = list(range(1, L + 1, 5))
    hk.chans(arm, "body", rz=[(f, 3.0 * math.sin(w * (f - 1))) for f in fr])
    hk.chans(arm, "keyring", rz=[(f, -2.5 * math.sin(w * (f - 1) - 0.8)) for f in fr])
    hk.chans(arm, "charm", rz=[(f, -3.0 * math.sin(w * (f - 1) - 1.6)) for f in fr])
    hk.chans(arm, "grip", rx=[(f, 1.2 * math.sin(w * (f - 1) + 0.5) - 1.2 * math.sin(0.5)) for f in fr],
             ly=[(f, 0.06 * (1 - math.cos(2 * w * (f - 1)))) for f in fr])
    hk.finish_clip(arm, L, cyclic=True)


def inspect():
    """Present, wind back, one fast spin round the finger, catch with an overshoot, keyring whips; then roll
    it over to show the back, hold, roll on round to the front, settle."""
    L = 91
    hk.new_clip(arm, "inspect", L)
    hk.chans(arm, "grip",
             rx=[(1, 0), (10, -10), (82, -10), (89, 0.8), (91, 0)],
             ly=[(1, 0), (10, 0.6), (15, 0.4), (30, 0.7), (32, 0.45), (82, 0.6), (89, -0.05), (91, 0)],
             lz=[(1, 0), (10, 0.5), (82, 0.5), (90, 0), (91, 0)],
             ry=[(1, 0), (48, 0), (57, 176), (59, 186), (62, 180), (68, 180), (77, 356), (79, 364), (82, 360), (91, 360)])
    hk.chans(arm, "body", rz=[(1, 0), (10, 0), (15, -35), (18, 15), (22, 140), (26, 270), (29, 350), (31, 368),
                              (34, 356), (37, 362), (40, 360), (91, 360)])
    ring = [(1, 0), (10, 2), (15, 18), (19, -30), (26, -22), (29, -10), (32, 50), (35, -28), (38, 15), (41, -7), (44, 3),
            (47, 0), (55, -6), (61, 10), (65, -5), (69, 1), (77, -6), (81, 10), (85, -4), (88, 1), (91, 0)]
    twist = [(1, 0), (47, 0), (54, -25), (60, 30), (64, -12), (68, 5), (72, -20), (80, 28), (84, -10), (88, 3), (91, 0)]
    swing = [(1, 0), (47, 0), (55, 12), (61, -18), (65, 7), (75, 12), (81, -16), (85, 6), (91, 0)]
    hk.chans(arm, "keyring", rz=ring, ry=twist, rx=swing)
    hk.chans(arm, "charm", rz=hk.delayed(ring, 2, 1.3, L), ry=hk.delayed(twist, 2, 1.2, L), rx=hk.delayed(swing, 2, 1.3, L))
    hk.finish_clip(arm, L)


def inspect_rare():
    """Dip, wind back, a double spin, catch; then a toss off the finger with an end-over-end flip, caught on
    the finger with a squash, keyring and charm thrash and settle."""
    L = 76
    hk.new_clip(arm, "inspect_rare", L)
    hk.chans(arm, "grip",
             rx=[(1, 0), (6, 6), (12, -6), (30, -6), (31, -4), (38, -190), (45, -362), (48, -357), (52, -361), (56, -360), (76, -360)],
             ly=[(1, 0), (6, -0.8), (12, 0.3), (30, 0.3), (31, -0.6), (34, 8), (38, 13), (42, 8), (45, -1.0), (48, 0.4), (52, -0.1), (56, 0), (76, 0)],
             lz=[(1, 0), (31, 0), (38, 1.5), (45, 0), (76, 0)])
    hk.chans(arm, "body", rz=[(1, 0), (6, -40), (9, -10), (13, 110), (18, 300), (23, 490), (27, 640), (30, 715), (32, 724),
                              (34, 717), (37, 721), (40, 720), (45, 720), (47, 728), (50, 716), (53, 722), (57, 720), (76, 720)])
    ring = [(1, 0), (6, 20), (10, -35), (16, -25), (24, -22), (29, -12), (32, 55), (35, -30), (38, 12), (42, -4),
            (45, 0), (47, 30), (50, -18), (54, 8), (58, -3), (62, 0), (76, 0)]
    swing = [(1, 0), (31, 0), (35, 35), (41, -25), (45, 40), (48, -30), (52, 15), (56, -6), (61, 2), (66, 0), (76, 0)]
    twist = [(1, 0), (31, 0), (36, 20), (42, -15), (46, 25), (50, -12), (55, 5), (60, 0), (76, 0)]
    hk.chans(arm, "keyring", rz=ring, rx=swing, ry=twist)
    hk.chans(arm, "charm", rz=hk.delayed(ring, 2, 1.3, L), rx=hk.delayed(swing, 2, 1.3, L), ry=hk.delayed(twist, 2, 1.2, L))
    hk.finish_clip(arm, L)


if __name__ == "__main__":
    idle(); inspect(); inspect_rare(); draw()
    print("clips:", [(c["name"], c["frame_start"], c["frame_end"], c["seconds"]) for c in bk.clips()])
    bk.save_blend(os.path.join(ROOT, "build", "anim.blend"))
    if "strip" in sys.argv:
        hk.strips(arm, ROOT, ["draw", "idle", "inspect", "inspect_rare"], view="front", count=10,
                  views={"inspect_rare": (0.55, -1.0, 0.25)}, counts={"idle": 5, "inspect": 15, "inspect_rare": 15})
