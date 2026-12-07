"""Surfer clips, baked one key per frame from posing.solve (feet stay planted through two-bone IK).
    bash $SKILL/scripts/bl.sh build/model.blend anim.py -- [strip] [clip ...]
Rest pose = the riding stance, so every pose here is a change from the stance. Angles in degrees about
the world axes of the stance (ry > 0 leans toward the toes / +x, rx > 0 tips toward the tail / -y and
lifts the left arm, rz > 0 turns toward the nose / +y), distances in cm. Saves build/anim.blend."""
import math, os, sys
import bpy
from mathutils import Vector
import blkit as bk
import posing

ROOT = os.path.dirname(os.path.abspath(__file__))
FPS = 30
arm = bpy.data.objects["surfer_rig"]
SK = posing.Skel(arm)
LOC_BONES = ("root", "hips")


def smooth(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    """Blend two pose dicts (numbers, tuples, Vectors and nested dicts); a missing entry counts as zero."""
    if a is None and b is None:
        return None
    if isinstance(a, dict) or isinstance(b, dict):
        a, b = a or {}, b or {}
        return {k: mix(a.get(k), b.get(k), t) for k in set(a) | set(b)}
    if a is None:
        a = tuple(0.0 for _ in b)
    if b is None:
        b = tuple(0.0 for _ in a)
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def scale(p, k):
    return mix({}, p, k)


# ------------------------------------------------------------------------------------------- key poses
TOE = {"hips_t": (9, 0, -9), "rot": {
    "hips": (0, 15, 0), "spine": (0, 6, 0), "chest": (0, 4, -4), "neck": (0, -8, 0), "head": (0, -10, 0),
    "upperarm_L": (-22, -38, 0), "forearm_L": (0, 12, 0), "hand_L": (0, -10, 0),
    "upperarm_R": (-16, 22, 0), "forearm_R": (0, 12, 0)}}
HEEL = {"hips_t": (-10, 0, -12), "rot": {
    "hips": (0, -10, 0), "spine": (0, 12, 0), "chest": (0, 8, 4), "neck": (0, -6, 0), "head": (0, -4, 0),
    "upperarm_L": (-12, -42, 0), "forearm_L": (0, -8, 0),
    "upperarm_R": (12, -32, 0), "forearm_R": (0, -8, 0)}}
TUCK = {"hips_t": (-3, 0, -19), "pole_add": {"L": (0, 0.5, 0), "R": (0, -0.5, 0)}, "rot": {
    "hips": (0, 24, 0), "spine": (0, 12, 0), "chest": (0, 8, 0), "neck": (0, -16, 0), "head": (0, -16, 0),
    "upperarm_L": (-40, -32, 0), "forearm_L": (0, -48, 0),
    "upperarm_R": (38, -32, 0), "forearm_R": (0, -48, 0)}}
AIR = {"hips_t": (0, 0, -6), "rot": {
    "hips": (0, 2, 0), "spine": (0, -3, 0), "chest": (0, -3, -5), "neck": (0, 2, 3), "head": (0, 0, 2),
    "upperarm_L": (22, 6, 0), "forearm_L": (0, 22, 0),
    "upperarm_R": (-28, 6, 0), "forearm_R": (0, 20, 0)}}
SQUASH = {"hips_t": (2, 0, -15), "pole_add": {"L": (0, 0.4, 0), "R": (0, -0.4, 0)}, "rot": {
    "hips": (0, 14, 0), "spine": (0, 8, 0), "chest": (0, 4, 0), "neck": (0, -10, 0), "head": (0, -8, 0),
    "upperarm_L": (-14, -10, 0), "forearm_L": (0, -12, 0),
    "upperarm_R": (14, -10, 0), "forearm_R": (0, -12, 0)}}


def ride(f):
    p = 2 * math.pi * (f - 1) / 60.0
    s, s2 = math.sin, lambda x: math.sin(2 * x)
    return {"hips_t": (0.6 * s(p), 0.8 * s(p + 0.5), -1.4 * (0.5 - 0.5 * math.cos(2 * p))), "rot": {
        "hips": (0, 1.0 * s(p), 0), "spine": (1.0 * s(p + 0.3), 0, 0),
        "chest": (-0.8 * s(p + 0.3), 0.8 * s2(p), 1.5 * s(p)),
        "head": (-0.5 * s(p + 0.3), -0.8 * s2(p), -1.2 * s(p)),
        "upperarm_L": (3 * s(p + 0.8), 2 * s(p), 0), "forearm_L": (0, -3 * s2(p + 0.5), 0),
        "upperarm_R": (-3 * s(p + 1.1), 2 * s(p + 0.4), 0), "forearm_R": (0, 3 * s2(p + 1.0), 0)}}


def hold(target, reach):
    return lambda f: scale(target, smooth((f - 1) / float(reach - 1)))


def land(f):
    if f <= 5:
        t = (f - 1) / 4.0
        return mix(AIR, SQUASH, 1 - (1 - t) ** 2)          # fast compression, eases into the bottom
    return mix(SQUASH, {}, smooth((f - 5) / 8.0))          # recover to the stance by frame 13


# inspect_hold: the right wrist travels by IK to a point in front of the chest, thumb up
def chest_axes():
    M = SK.mat["chest"]
    return SK.head["chest"], M.col[0].to_3d().normalized(), M.col[1].to_3d().normalized(), M.col[2].to_3d().normalized()


def inspect_targets():
    c, left, up, fwd = chest_axes()
    sh, el, wr = SK.head["upperarm_R"], SK.head["forearm_R"], SK.head["hand_R"]
    sw = (wr - sh).normalized()
    pole0 = (el - sh) - sw * (el - sh).dot(sw)
    knuckle0 = (SK.tail["hand_R"] - SK.head["hand_R"]).normalized()
    thumb0 = (SK.tail["socket_R"] - SK.head["socket_R"]).normalized()
    wrist1 = c + up * 0.19 + fwd * 0.28 - left * 0.05
    knuckle1 = (fwd * 0.55 + left * 0.75 + up * 0.25).normalized()
    thumb1 = (up * 0.95 - fwd * 0.3).normalized()
    pole1 = (-up * 0.8 - left * 0.6).normalized()
    return dict(wrist0=wr, wrist1=wrist1, pole0=pole0.normalized(), pole1=pole1, k0=knuckle0, k1=knuckle1,
                t0=thumb0, t1=thumb1)


INSPECT_BODY = {"rot": {"chest": (0, 4, -6), "neck": (0, 6, -14), "head": (0, 8, -22),
                        "upperarm_L": (-6, 0, 0)}}


def inspect_hold(f):
    T = INSPECT
    t = smooth((f - 1) / 18.0)
    p = scale(INSPECT_BODY, t)
    lerp = lambda a, b: a.lerp(b, t)
    p["arm_ik"] = {"R": {"wrist": tuple(lerp(T["wrist0"], T["wrist1"]) / posing.CM),
                         "pole": lerp(T["pole0"], T["pole1"]).normalized(),
                         "knuckle": lerp(T["k0"], T["k1"]).normalized(),
                         "thumb": lerp(T["t0"], T["t1"]).normalized(),
                         "thumb_rest": T["t0"]}}
    return p


INSPECT = inspect_targets()
CLIPS = {  # name: (last frame, pose function)
    "ride": (61, ride),
    "carve_toe": (31, hold(TOE, 21)),
    "carve_heel": (31, hold(HEEL, 21)),
    "tuck": (21, hold(TUCK, 13)),
    "air": (21, hold(AIR, 13)),
    "land": (13, land),
    "inspect_hold": (31, inspect_hold),
}
STRIP_VIEW = {"ride": (1, -0.8, 0.35), "carve_toe": (0, -1, 0.12), "carve_heel": (0, -1, 0.12), "tuck": (0, -1, 0.12),
              "air": (1, -0.25, 0.2), "land": (0, -1, 0.12), "inspect_hold": (1, -0.7, 0.45)}


# ------------------------------------------------------------------------------------------- baking
def bake(name, last, fn):
    ad = arm.animation_data or arm.animation_data_create()
    old = bpy.data.actions.get(name)
    if old:
        bpy.data.actions.remove(old)
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    ad.action = act
    prev = {}
    worst = []
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
    for f in range(1, last + 1):
        warn = []
        G = posing.solve(SK, fn(f), warn)
        worst += warn
        for pb in arm.pose.bones:
            loc, q, _ = posing.basis(SK, G, pb.name).decompose()
            if pb.name in prev and prev[pb.name].dot(q) < 0:
                q.negate()
            prev[pb.name] = q.copy()
            pb.rotation_quaternion = q
            pb.keyframe_insert("rotation_quaternion", frame=f)
            if pb.name in LOC_BONES:
                pb.location = loc
                pb.keyframe_insert("location", frame=f)
    for fc in bk.fcurves(act):
        for kp in fc.keyframe_points:
            kp.interpolation = "LINEAR"
    if worst:
        bk.log("WARNING %s: %s" % (name, sorted(set(worst))[:3]))
    return act


def verify(name, last, fn):
    """Compare Blender's evaluated pose with the solver at a few frames; feet must not move."""
    bk.set_clip(name, arm, quiet=True)
    err, foot = 0.0, 0.0
    for f in sorted({1, (last + 1) // 2, last}):
        bpy.context.scene.frame_set(f)
        G = posing.solve(SK, fn(f))
        for pb in arm.pose.bones:
            want = G[pb.name] @ SK.mat[pb.name]
            err = max(err, max(abs(x - y) for ra, rb in zip(pb.matrix, want) for x, y in zip(ra, rb)))
            if pb.name.startswith("foot"):
                foot = max(foot, (pb.matrix.translation - SK.mat[pb.name].translation).length,
                           (pb.tail - SK.tail[pb.name]).length)
    bk.log("clip %-13s frames 1-%d  solver vs Blender %.3f mm  foot drift %.3f mm" % (name, last, err * 1000, foot * 1000))
    assert err < 1e-4 and foot < 1e-4


PAIRS = [(a + s, b) for s in "LR" for a in ("hand_", "forearm_") for b in
         ("thigh_L", "thigh_R", "shin_L", "shin_R", "hips", "spine", "chest", "head")] + \
        [("thigh_L", "thigh_R"), ("shin_L", "shin_R"), ("shin_L", "thigh_R"), ("shin_R", "thigh_L"),
         ("upperarm_L", "head"), ("upperarm_R", "head"), ("chest", "thigh_L"), ("chest", "thigh_R"),
         ("spine", "thigh_L"), ("spine", "thigh_R")]


def collisions(frames):
    """Which body regions pass through each other at the given (clip, frame) poses."""
    from mathutils.bvhtree import BVHTree
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    hits = {}
    for clip, f in frames:
        bk.set_clip(clip, arm, quiet=True)
        bpy.context.scene.frame_set(f)
        deps = bpy.context.evaluated_depsgraph_get()
        parts = {}
        for o in meshes:
            names = {g.index: g.name for g in o.vertex_groups}
            vg = [names[v.groups[0].group] for v in o.data.vertices]
            me = o.evaluated_get(deps).to_mesh()
            co = [o.matrix_world @ v.co for v in me.vertices]
            for poly in me.polygons:
                b = vg[poly.vertices[0]]
                parts.setdefault(b, []).append([co[i] for i in poly.vertices])
            o.evaluated_get(deps).to_mesh_clear()
        trees = {}
        for b, polys in parts.items():
            verts, faces = [], []
            for pl in polys:
                faces.append(list(range(len(verts), len(verts) + len(pl))))
                verts += pl
            trees[b] = BVHTree.FromPolygons(verts, faces)
        bad = [a + "/" + b for a, b in PAIRS if a in trees and b in trees and trees[a].overlap(trees[b])]
        hits[(clip, f)] = bad
        if bad:
            bk.log("collide %-13s f%-3d %s" % (clip, f, ", ".join(bad)))
    bk.log("collide: %d of %d frames with limbs through each other or the body" % (sum(1 for v in hits.values() if v), len(hits)))
    return hits


if __name__ == "__main__":
    s = bpy.context.scene
    s.render.fps, s.render.fps_base = FPS, 1.0
    args = bk.args()
    todo = [a for a in args if a in CLIPS] or list(CLIPS)
    for name in CLIPS:
        last, fn = CLIPS[name]
        bake(name, last, fn)
    for name in CLIPS:
        verify(name, *CLIPS[name])
    print("clips:", [(c["name"], c["frame_start"], c["frame_end"], c["seconds"]) for c in bk.clips()])
    arm.animation_data.action = None
    bk.save_blend(os.path.join(ROOT, "build", "anim.blend"))
    if "collide" in args:
        collisions([(n, f) for n, (last, _) in CLIPS.items() for f in range(1, last + 1)])
    if "poses" in args:
        bk.pose_sheet(os.path.join(ROOT, "build", "poses.png"),
                      [("rest", None), ("carve_toe", 31), ("carve_heel", 31), ("tuck", 21), ("air", 21),
                       ("inspect_hold", 31)], view=(1, -0.8, 0.35), size=360, samples=12, cols=3)
    if "strip" in args:
        for name in todo:
            bk.set_clip(name, arm, quiet=True)
            last = CLIPS[name][0]
            frames = sorted({round(1 + (last - 1) * i / 5) for i in range(6)})
            bk.filmstrip(os.path.join(ROOT, "build", "strip_%s.png" % name), frames=frames, size=260, samples=8,
                         view=STRIP_VIEW[name], label=name, cols=6)
