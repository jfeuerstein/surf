"""Clips on the flip comb rig: draw (0.6 s), inspect (3 s), inspect_rare (2.5 s), idle (2 s loop). Saves build/anim.blend.
    bash $SKILL/scripts/bl.sh build/model.blend anim.py -- [strip]
Angles: phi = comb about the pivot (0 open, 180 closed), psi = bite handle relative to the comb.
Closed is comb 180 and bite 180 (bite folds back onto the safe handle); draw starts at -180/-180 so it
opens in the same direction as inspect and lands exactly on the rest pose (0/0)."""
import math, os, sys
import bpy
import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
FPS = 30
arm = bpy.data.objects["flip_comb_rig"]
PB = arm.pose.bones
CM = bk.CM


def pivot_axis():
    """The pose-bone local axis that turns the comb in its own plane (world Y), found by probing."""
    pb = PB["blade"]
    for i in range(3):
        pb.rotation_euler = (0, 0, 0); r = [0, 0, 0]; r[i] = math.pi / 2; pb.rotation_euler = r
        bpy.context.view_layer.update()
        tail = arm.matrix_world @ pb.tail
        pb.rotation_euler = (0, 0, 0)
        if abs(tail.y) < 1e-6 and abs(tail.x) > 0.01:
            return i
    raise RuntimeError("no in-plane axis")


AX = pivot_axis()
bpy.context.view_layer.update()


def rot(bone, axis, deg):
    r = [0.0, 0.0, 0.0]; r[axis] = math.radians(deg); return r


def new_clip(name, frames):
    ad = arm.animation_data or arm.animation_data_create()
    act = bpy.data.actions.get(name)
    if act:
        bpy.data.actions.remove(act)
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    ad.action = act
    for pb in PB:
        pb.location, pb.rotation_euler = (0, 0, 0), (0, 0, 0)
    bpy.context.scene.frame_start, bpy.context.scene.frame_end = 1, frames
    return act


def k(bone, f, phi=None, loc=None, rx=None, ry=None):
    """Key one bone. phi: in-plane angle; rx/ry: grip tilt toward camera / twirl about the long axis."""
    pb = PB[bone]
    if phi is not None:
        pb.rotation_euler = rot(bone, AX, phi)
    if rx is not None or ry is not None:
        r = list(pb.rotation_euler)
        if rx is not None: r[0] = math.radians(rx)
        if ry is not None: r[1] = math.radians(ry)
        pb.rotation_euler = r
    if loc is not None:
        pb.location = (0, loc * CM, 0)   # bone-local y = up the handle
    pb.keyframe_insert("rotation_euler", frame=f)
    pb.keyframe_insert("location", frame=f)


def inspect():
    new_clip("inspect", 91)
    g = lambda f, rx=0, ry=0, loc=0: k("grip", f, rx=rx, ry=ry, loc=loc)
    g(1); g(6, rx=-12, loc=0.5); g(26, rx=-12, ry=-15, loc=0.5); g(48, rx=-10, ry=0, loc=0.5)
    g(60, rx=-10, ry=180, loc=1.5); g(72, rx=-10, ry=360, loc=0.5); g(91, rx=0, ry=360, loc=0)
    for f, a in ((1, 0), (8, 0), (20, 180), (28, 180), (40, 360), (91, 360)):
        k("blade", f, phi=a)
    for f, a in ((1, 0), (11, 0), (23, 180), (31, 180), (43, 360), (45, 366), (48, 360), (91, 360)):
        k("bite", f, phi=a)


def inspect_rare():
    new_clip("inspect_rare", 76)
    g = lambda f, rx=0, loc=0: k("grip", f, rx=rx, loc=loc)
    g(1); g(8, rx=-8, loc=-1.0); g(14, rx=-20, loc=0); g(34, rx=-380, loc=9); g(54, rx=-728, loc=0); g(58, rx=-720, loc=-0.6); g(76, rx=-720, loc=0)
    for f, a in ((1, 0), (14, 0), (50, 360), (76, 360)):
        k("blade", f, phi=a)
    for f, a in ((1, 0), (18, 0), (54, 360), (57, 364), (60, 360), (76, 360)):
        k("bite", f, phi=a)


def idle():
    new_clip("idle", 61)
    for f, rx, loc in ((1, 0, 0), (31, -3, 0.15), (61, 0, 0)):
        k("grip", f, rx=rx, loc=loc)
    for f in (1, 61):
        k("blade", f, phi=0); k("bite", f, phi=0)


def draw():
    """0.6 s: comes up closed and cocked back, the comb and bite handle swing up together, the bite handle
    whips over onto the safe handle, the wrist snaps forward past and settles."""
    new_clip("draw", 19)
    g = lambda f, rx=0, ry=0, loc=0: k("grip", f, rx=rx, ry=ry, loc=loc)
    g(1, rx=22, ry=-35, loc=-1.2); g(4, rx=30, ry=-30, loc=-1.6)            # anticipation: cock back
    g(9, rx=4, ry=-8, loc=0.2); g(13, rx=-6, ry=3, loc=0.35)               # snap forward, past rest
    g(16, rx=2, ry=-1, loc=-0.05); g(19, rx=0, ry=0, loc=0)                # settle
    for f, a in ((1, -180), (4, -180), (9, 0), (10, 7), (13, -2), (16, 0), (19, 0)):
        k("blade", f, phi=a)
    for f, a in ((1, -180), (8, -180), (13, 0), (14, 6), (16, -2), (18, 0), (19, 0)):
        k("bite", f, phi=a)


if __name__ == "__main__":
    print("pivot axis index:", AX)
    s = bpy.context.scene
    s.render.fps = FPS
    idle(); inspect_rare(); inspect(); draw()
    print("clips:", [(c["name"], c["frame_start"], c["frame_end"], c["seconds"]) for c in bk.clips(arm)])
    bk.save_blend(os.path.join(ROOT, "build", "anim.blend"))
    if "strip" in sys.argv:
        for clip, n in (("draw", 10), ("idle", 4), ("inspect", 12), ("inspect_rare", 10)):
            bk.set_clip(clip, arm, quiet=True)
            bk.filmstrip(os.path.join(ROOT, "build", clip + "_strip.png"), count=n, size=256, view="front", samples=8, label=clip, cols=5 if n > 4 else n)
