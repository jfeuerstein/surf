"""Clips on the Tide Yo rig: draw (0.6 s), idle (2 s loop), inspect (3.0 s throw-down and sleep),
inspect_rare (2.8 s around-the-world). Saves build/anim.blend.
    bash $SKILL/scripts/bl.sh build/model.blend anim.py -- [strip]

Bone frames (roll 0). grip points +z: rx tilts its top toward the camera, rz turns it counter-clockwise
seen from the camera, ly is up. string and yoyo both point down and share one rest frame (x = world x,
y = down, z = world +y = the axle): string rz swings the string in the front-view plane, positive =
clockwise seen from the camera (the hanging end moves to -x first, the "forward" side in the glove);
string sy (local y scale) lengthens it, 1 = 8.8 cm held, 5.09 = 44.8 cm full. yoyo rz spins it about its
axle (positive = clockwise seen from the camera), rx / ry tilt it (rotation mode ZYX: spin first);
yoyo location is not hand-keyed: follow() keys it on every frame from the string's evaluated rotation and
scale (yoyo loc = R_string (0, 8.8 sy, 0) - (0, 8.8, 0)), so the string always ends exactly at the axle."""
import math
import os
import sys

import bpy
from mathutils import Euler, Vector

import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(ROOT))
import holdkit as hk  # noqa: E402

arm = bpy.data.objects["tide_yo_rig"]
L0 = 8.8                      # held string length (cm), knot to axle
LF = L0 + 36.0                # full string: the throw-down drops the yo-yo 36 cm
SF = LF / L0                  # string scale at full length
SD = (L0 + 12.0) / L0         # draw: a 12 cm drop
CLIPS = ["draw", "idle", "inspect", "inspect_rare"]


def fc_of(bone, prop, i):
    path = 'pose.bones["%s"].%s' % (bone, prop)
    return next((c for c in bk.fcurves(arm) if c.data_path == path and c.array_index == i), None)


def sy(keys):
    """Key the string bone's local y scale: [(frame, scale), ...]."""
    pb = arm.pose.bones["string"]
    for f, v in keys:
        pb.scale[1] = v
        pb.keyframe_insert("scale", index=1, frame=f)


def lerp_keys(keys, f):
    for (f0, v0), (f1, v1) in zip(keys, keys[1:]):
        if f0 <= f <= f1:
            return v0 + (v1 - v0) * (f - f0) / (f1 - f0)
    return keys[0][1] if f < keys[0][0] else keys[-1][1]


def follow(last):
    """Key the yo-yo bone's location on every frame so its head sits exactly on the string's tip: the
    string's evaluated rotation and y scale applied to its rest vector (0, L0, 0) in the shared frame.
    Linear between frames, like the sampled glTF."""
    ev = {}
    for prop, idx in (("rotation_euler", 0), ("rotation_euler", 1), ("rotation_euler", 2), ("scale", 1)):
        fc = fc_of("string", prop, idx)
        ev[(prop, idx)] = (lambda f, fc=fc: fc.evaluate(f)) if fc else (lambda f, d=(1.0 if prop == "scale" else 0.0): d)
    for i in range(3):
        fc = fc_of("yoyo", "location", i)
        if fc:
            while len(fc.keyframe_points):
                fc.keyframe_points.remove(fc.keyframe_points[0])
    pb = arm.pose.bones["yoyo"]
    for f in range(1, last + 1):
        R = Euler([ev[("rotation_euler", i)](f) for i in range(3)], "XYZ").to_matrix()
        tip = R @ Vector((0.0, L0 * ev[("scale", 1)](f), 0.0)) - Vector((0.0, L0, 0.0))
        pb.location = tip * bk.CM
        pb.keyframe_insert("location", frame=f)
    for i in range(3):
        fc = fc_of("yoyo", "location", i)
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"
        fc.update()


def done(last, cyclic=False, linear_spin=()):
    """Finish a clip: string scale keyed at both ends, holdkit's finish (every channel keyed at 1 and last,
    auto-clamped handles, cycles for loops), linear spin segments, then the yo-yo follows the string."""
    fc = fc_of("string", "scale", 1)
    have = {int(round(k.co.x)) for k in fc.keyframe_points} if fc else set()
    for f in (1, last):
        if f not in have:
            sy([(f, fc.evaluate(f) if fc else 1.0)])
    hk.finish_clip(arm, last, cyclic=cyclic)
    if linear_spin:
        hk.set_interp(arm, "yoyo", set(linear_spin), "LINEAR", channel="rz")
    follow(last)


def idle():
    """Held: the string sways a little from the finger, the yo-yo slowly twists and wobbles on it, the
    hand breathes. Seamless 2 s loop; frame 1 is the rest pose (the thumbnail pose)."""
    L = 61
    hk.new_clip(arm, "idle", L)
    w = 2 * math.pi / 60
    fr = list(range(1, L + 1, 5))
    s = lambda f, k=1, ph=0.0: math.sin(k * w * (f - 1) + ph) - math.sin(ph)
    hk.chans(arm, "grip", rx=[(f, 1.0 * s(f)) for f in fr], rz=[(f, -0.5 * s(f, 1, 0.9)) for f in fr],
             ly=[(f, 0.05 * (1 - math.cos(2 * w * (f - 1)))) for f in fr])
    hk.chans(arm, "string", rz=[(f, 1.8 * s(f, 1, -0.6)) for f in fr], rx=[(f, -0.8 * s(f, 1, 0.4)) for f in fr])
    hk.chans(arm, "yoyo", rz=[(f, 7.0 * s(f, 1, -1.2)) for f in fr], rx=[(f, -0.8 * s(f, 1, 0.4) + 1.2 * s(f, 2)) for f in fr],
             ry=[(f, 2.0 * s(f, 1, 0.5)) for f in fr])
    done(L, cyclic=True)


def draw():
    """Comes up into the hand, lets the yo-yo drop 12 cm spinning, a flick and it climbs back, caught."""
    L = 19
    hk.new_clip(arm, "draw", L)
    hk.chans(arm, "grip",
             rx=[(1, 14), (5, 6), (10, -3), (14, 1.2), (19, 0)],
             ry=[(1, -28), (6, -6), (11, 3), (15, -0.8), (19, 0)],
             rz=[(1, 6), (7, -3), (12, 1.5), (19, 0)],
             ly=[(1, -1.8), (5, -0.4), (8, 0.2), (10, 0.7), (12, 0.4), (15, -0.3), (17, 0.06), (19, 0)])
    sy([(1, 1.0), (3, 1.08), (7, SD), (8, SD + 0.035), (9, SD - 0.01), (10, SD - 0.06), (12, 1.75), (14, 1.2),
        (15, 1.06), (16, 0.985), (17, 1.006), (19, 1.0)])
    hk.chans(arm, "string", rz=[(1, -4), (6, 2.5), (10, -2), (14, 1), (19, 0)])
    hk.chans(arm, "yoyo", rz=[(1, 0), (3, 8), (7, 85), (10, 160), (13, 240), (16, 318), (17, 342), (18, 356), (19, 360)],
             rx=[(1, 0), (8, 4), (12, -3), (16, 1.2), (19, 0)])
    done(L)


def inspect():
    """Throw-down: the hand lifts and snaps, the yo-yo shoots 36 cm to the end of the string spinning,
    jolts, sleeps there with a pendulum sway (the hand turns it to three-quarter), a tug and it climbs
    back up the string into the hand."""
    L = 91
    hk.new_clip(arm, "inspect", L)
    hk.chans(arm, "grip",
             ly=[(1, 0), (7, 1.0), (10, -1.4), (14, 0.3), (18, -0.45), (22, 0.1), (26, 0), (54, 0), (56, -0.35),
                 (58, 1.8), (62, 0.5), (67, 0), (76, 0), (78, -0.9), (82, 0.25), (86, -0.06), (91, 0)],
             rx=[(1, 0), (7, -8), (10, 6), (14, -2), (18, 3), (24, 0), (55, 0), (58, -6), (63, 2), (68, 0), (76, 0),
                 (78, 5), (82, -1.5), (87, 0.4), (91, 0)],
             rz=[(1, 0), (7, 3), (11, -2), (16, 0), (27, -1), (47, 0.8), (57, 0), (91, 0)],
             ry=[(1, 0), (16, 0), (30, -14), (52, -14), (64, 0), (91, 0)])
    sy([(1, 1.0), (8, 1.0), (10, 1.22), (12, 1.85), (14, 2.95), (16, 4.35), (17, SF), (18, SF + 0.07), (20, SF - 0.025),
        (22, SF + 0.01), (24, SF), (56, SF), (58, SF - 0.02), (60, 4.75), (63, 3.85), (67, 2.6), (71, 1.65), (74, 1.18),
        (76, 1.0), (77, 0.975), (80, 1.008), (83, 1.0), (91, 1.0)])
    hk.chans(arm, "string", rz=[(1, 0), (17, 0), (27, 3.2), (37, 0.2), (47, -2.6), (56, -0.3), (60, 0.4), (66, 0), (91, 0)])
    hk.chans(arm, "yoyo",
             rz=[(1, 0), (8, -6), (12, 40), (57, 1120), (66, 1291), (76, 1401), (79, 1436), (82, 1441.5), (86, 1439.5), (91, 1440)],
             rx=[(1, 0), (17, 0), (20, 3), (25, -1.5), (32, 1.2), (40, -1), (48, 1), (56, -0.6), (64, 0), (76, 0), (78, 4.5),
                 (82, -1.8), (86, 0.5), (91, 0)],
             ry=[(1, 0), (17, 0), (22, -2), (34, 1.5), (46, -1.2), (56, 0.6), (66, 0), (91, 0)])
    done(L, linear_spin=(12,))


RARE_PHI = [(1, 0), (8, -12), (11, 5), (14, 40), (17, 78), (19, 100), (24, 148), (30, 195), (37, 250), (44, 315),
            (49, 360), (52, 368), (58, 366), (64, 361), (70, 360), (85, 360)]


def inspect_rare():
    """Around-the-world: wind back, fling it forward and out; at full length it loops over the top and
    down behind the hand (the wrist circling just ahead of it), comes round under the hand and climbs
    back into it, caught with a wobble and a little turn to show it off."""
    L = 85
    hk.new_clip(arm, "inspect_rare", L)

    def ss(a, b, x):
        t = min(1.0, max(0.0, (x - a) / (b - a)))
        return t * t * (3 - 2 * t)

    base_ly = [(1, 0), (8, 0.8), (12, -0.6), (18, 0.3), (24, 0), (64, 0), (66, -0.8), (70, 0.25), (75, -0.06), (80, 0), (85, 0)]
    lx, ly = [], []
    for f in list(range(1, L + 1, 2)) + [L]:
        env = ss(12, 20, f) * (1 - ss(44, 54, f))
        phi = math.radians(lerp_keys(RARE_PHI, f))
        lx.append((f, -1.0 * env * math.cos(phi)))
        ly.append((f, lerp_keys(base_ly, f) + 1.0 * env * math.sin(phi)))
    hk.chans(arm, "grip", lx=lx, ly=ly,
             rz=[(1, 0), (8, -14), (12, 12), (18, 4), (26, -3), (34, 2), (42, -1.5), (50, 0), (64, 0), (66, -3), (70, 1.5),
                 (75, 0), (85, 0)],
             rx=[(1, 0), (8, 5), (12, -6), (18, 0), (64, 0), (66, 5), (70, -2), (75, 0.5), (80, 0), (85, 0)],
             ry=[(1, 0), (64, 0), (72, -14), (79, 2), (85, 0)])
    sy([(1, 1.0), (8, 1.0), (11, 1.5), (14, 3.0), (17, 4.5), (19, SF), (21, SF + 0.05), (23, SF), (49, SF), (52, 4.85),
        (55, 3.7), (58, 2.4), (61, 1.45), (63, 1.08), (64, 1.0), (65, 0.975), (68, 1.006), (71, 1.0), (85, 1.0)])
    hk.chans(arm, "string", rz=RARE_PHI)
    hk.chans(arm, "yoyo",
             rz=[(1, 0), (8, -10), (12, 30), (50, 866), (58, 1010), (64, 1070), (67, 1079), (71, 1081), (75, 1080), (85, 1080)],
             rx=[(1, 0), (64, 0), (66, 4.5), (70, -1.8), (74, 0.5), (78, 0), (85, 0)])
    done(L, linear_spin=(12,))


def check():
    """Per clip and frame: the string's tip (pose tail) must sit on the yo-yo bone head; first/last frames
    must match idle frame 1 (the rest pose)."""
    s = bpy.context.scene
    ref = None
    worst = 0.0
    for name in ["idle"] + [c for c in CLIPS if c != "idle"]:
        c = bk.set_clip(name, arm, quiet=True)
        a, b = int(c["frame_start"]), int(c["frame_end"])
        for f in range(a, b + 1):
            s.frame_set(f)
            d = (arm.pose.bones["string"].tail - arm.pose.bones["yoyo"].head).length * 100
            worst = max(worst, d)
        poses = {}
        for f in (a, b):
            s.frame_set(f)
            poses[f] = {pb.name: pb.matrix.copy() for pb in arm.pose.bones}
        if ref is None:
            ref = poses[a]
        for f in ((b,) if name == "draw" else (a, b)):
            dl = max((poses[f][n].translation - ref[n].translation).length * 100 for n in ref)
            dr = max(math.degrees((poses[f][n].to_quaternion().rotation_difference(ref[n].to_quaternion())).angle) for n in ref)
            ds = max(abs(poses[f][n].to_scale()[1] - ref[n].to_scale()[1]) for n in ref)
            print("check %-12s frame %3d vs idle pose: %.4f cm, %.3f deg, scale %.5f" % (name, f, dl, dr, ds))
            assert dl < 0.01 and dr < 0.05 and ds < 1e-4, (name, f, dl, dr, ds)
    print("check: string tip to yo-yo head, worst over every frame of every clip: %.5f cm" % worst)
    assert worst < 1e-3, worst


if __name__ == "__main__":
    idle(); inspect(); inspect_rare(); draw()
    print("clips:", [(c["name"], c["frame_start"], c["frame_end"], c["seconds"]) for c in bk.clips()])
    check()
    bk.save_blend(os.path.join(ROOT, "build", "anim.blend"))
    if "strip" in sys.argv:
        hk.strips(arm, ROOT, CLIPS, view="front", count=10, size=300,
                  counts={"idle": 5, "inspect": 15, "inspect_rare": 15})
