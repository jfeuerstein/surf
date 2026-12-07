"""Clips on the case rig: idle (2 s loop), unlock (0.8 s), open (1.0 s). Saves build/anim.blend.
    bash $SKILL/scripts/bl.sh build/model.blend anim.py -- [strip]
Every clip keys every bone (so a clip never inherits another clip's pose in three.js).
Angles in degrees about world X: lid + opens (front edge up and back), latch - flips the top forward/down."""
import math, os, sys
import bpy
from mathutils import Vector
import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
FPS = 30
arm = bpy.data.objects["case_rig"]
PB = arm.pose.bones
CM = bk.CM
LATCH_OPEN = -115.0
LID_OPEN = 105.0


def local_axis(bone, world_axis):
    """(index, sign) of the bone-local euler axis that turns about world_axis."""
    m = arm.data.bones[bone].matrix_local.to_3x3().inverted()
    v = m @ Vector(world_axis)
    i = max(range(3), key=lambda k: abs(v[k]))
    assert abs(abs(v[i]) - 1) < 1e-4, (bone, v)
    return i, (1 if v[i] > 0 else -1)


def to_local(bone, world_vec):
    return arm.data.bones[bone].matrix_local.to_3x3().inverted() @ Vector(world_vec)


def new_clip(name, frames):
    ad = arm.animation_data or arm.animation_data_create()
    act = bpy.data.actions.get(name)
    if act:
        bpy.data.actions.remove(act)
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    ad.action = act
    if hasattr(ad, "action_slot") and ad.action_slot is None:
        slots = list(getattr(ad, "action_suitable_slots", []))
        if slots:
            ad.action_slot = slots[0]
    for pb in PB:
        pb.location, pb.rotation_euler = (0, 0, 0), (0, 0, 0)
    bpy.context.scene.frame_start, bpy.context.scene.frame_end = 1, frames
    return act


def k(bone, f, rx=0.0, ry=0.0, z=0.0, interp=None):
    """Key one bone at frame f: rx/ry = degrees about world X/Y, z = cm along world Z (body only)."""
    pb = PB[bone]
    r = [0.0, 0.0, 0.0]
    for deg, ax in ((rx, (1, 0, 0)), (ry, (0, 1, 0))):
        if deg:
            i, sgn = local_axis(bone, ax)
            r[i] += sgn * math.radians(deg)
    pb.rotation_euler = r
    pb.location = to_local(bone, (0, 0, z * CM))
    pb.keyframe_insert("rotation_euler", frame=f)
    pb.keyframe_insert("location", frame=f)


def set_interp(act, mode):
    for fc in bk.fcurves(act):
        for kp in fc.keyframe_points:
            kp.interpolation = mode
        fc.update()


def idle():
    act = new_clip("idle", 61)
    for f in range(1, 62):
        t = (f - 1) / 60.0 * 2 * math.pi
        k("body", f, z=0.45 * (1 - math.cos(t)), rx=0.9 * math.sin(t), ry=0.5 * math.sin(2 * t))
    for b in ("lid", "latch_L", "latch_R"):
        k(b, 1); k(b, 61)
    set_interp(act, "LINEAR")


def unlock():
    new_clip("unlock", 25)
    for f, z, rx in ((1, 0, 0), (5, -0.25, 0), (10, 0.35, -0.8), (15, -0.1, 0.3), (20, 0, 0), (25, 0, 0)):
        k("body", f, z=z, rx=rx)
    for f, a in ((1, 0), (4, 5), (6, 5), (10, -128), (14, -108), (18, -118), (22, -114), (25, LATCH_OPEN)):
        k("latch_L", f, rx=a)
    for f, a in ((1, 0), (6, 5), (8, 5), (12, -128), (16, -109), (20, -117), (25, LATCH_OPEN)):
        k("latch_R", f, rx=a)
    for f, a in ((1, 0), (11, 0), (14, 2.5), (18, 0), (21, 0.7), (25, 0)):
        k("lid", f, rx=a)


def open_():
    new_clip("open", 31)
    for f, z, rx in ((1, 0, 0), (4, -0.4, 0), (8, 0, 0), (16, 0.5, 0), (21, -0.15, 1.5), (26, 0.05, -0.4), (31, 0, 0)):
        k("body", f, z=z, rx=rx)
    for b in ("latch_L", "latch_R"):
        k(b, 1, rx=LATCH_OPEN); k(b, 31, rx=LATCH_OPEN)
    for f, a in ((1, 0), (4, 0), (7, 5), (10, 4), (12, 5), (20, 113), (24, 101), (28, 107), (31, LID_OPEN)):
        k("lid", f, rx=a)


if __name__ == "__main__":
    s = bpy.context.scene
    s.render.fps = FPS
    print("axes: lid", local_axis("lid", (1, 0, 0)), "latch_L", local_axis("latch_L", (1, 0, 0)),
          "body z ->", tuple(round(c, 3) for c in to_local("body", (0, 0, 1))))
    idle(); unlock(); open_()
    print("clips:", [(c["name"], c["frame_start"], c["frame_end"], c["seconds"]) for c in bk.clips(arm)])
    bk.save_blend(os.path.join(ROOT, "build", "anim.blend"))
    if "strip" in sys.argv:
        view = (0.9, 1.0, 0.7)
        for clip, frames in (("unlock", [1, 4, 7, 10, 13, 16, 20, 25]), ("open", [1, 4, 7, 12, 16, 20, 24, 31]),
                             ("idle", [1, 16, 31, 46])):
            bk.set_clip(clip, arm, quiet=True)
            bk.filmstrip(os.path.join(ROOT, "build", clip + "_strip.png"), frames=frames, size=320, view=view,
                         samples=8, label=clip)
