"""Surfer clips, baked one key per frame from posing.solve (feet stay planted through two-bone IK).
    bash $SKILL/scripts/bl.sh build/model.blend anim.py -- [strip] [clip ...]
Rest pose = the riding stance, so every pose here is a change from the stance. The game plays every
clip but `land` on a loop and blends them by weight, so the held clips (carve_toe, carve_heel, tuck,
air) are seamless loops of their pose with a little life in it, not ramps from the stance. Angles in degrees about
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


# ------------------------------------------------------------------------------------------- easing
def ease_out_back(t, s=1.4):
    """0 -> 1 with a small overshoot (about 6 % at s = 1.4), for poses that land with weight."""
    t = min(max(t, 0.0), 1.0) - 1.0
    return 1.0 + (s + 1.0) * t ** 3 + s * t ** 2


def spline(keys, f):
    """Pose at frame f from [(frame, pose), ...]: Catmull-Rom through the key poses (smooth in and out,
    keeps overshoots that the keys themselves contain)."""
    if f <= keys[0][0]:
        return keys[0][1]
    if f >= keys[-1][0]:
        return keys[-1][1]
    i = max(k for k in range(len(keys) - 1) if keys[k][0] <= f)
    f0, p1 = keys[i]
    f1, p2 = keys[i + 1]
    p0 = keys[i - 1][1] if i > 0 else p1
    p3 = keys[i + 2][1] if i + 2 < len(keys) else p2
    t = (f - f0) / float(f1 - f0)
    t2, t3 = t * t, t * t * t
    w0 = -0.5 * t3 + t2 - 0.5 * t
    w1 = 1.5 * t3 - 2.5 * t2 + 1.0
    w2 = -1.5 * t3 + 2.0 * t2 + 0.5 * t
    w3 = 0.5 * t3 - 0.5 * t2
    return add(add(scale(p0, w0), scale(p1, w1)), add(scale(p2, w2), scale(p3, w3)))


def add(a, b):
    return mix(a, b, 1.0) if False else _add(a, b)


def _add(a, b):
    if a is None:
        return b
    if b is None:
        return a
    if isinstance(a, dict) or isinstance(b, dict):
        a, b = a or {}, b or {}
        return {k: _add(a.get(k), b.get(k)) for k in set(a) | set(b)}
    return tuple(x + y for x, y in zip(a, b))


def wave(f, n, period, phase=0.0):
    """sin of the loop phase: n cycles per `period` frames, seamless when the clip is `period` long."""
    return math.sin(2 * math.pi * n * (f - 1) / float(period) + phase)


# ------------------------------------------------------------------------------------------- key poses
# Leading arm = left (toward the nose, +y), trailing arm = right (toward the tail). For the left arm
# rx > 0 raises it and rz < 0 swings it forward (toward the toes); for the right arm rx < 0 raises it
# and rz > 0 swings it forward. Elbows: forearm ry < 0 bends, > 0 straightens.
TOE = {"hips_t": (14, 2, -14), "rot": {
    "hips": (3, 17, 6), "spine": (0, 8, 2), "chest": (-3, 6, -8), "neck": (0, -10, 6), "head": (0, -13, 8),
    "upperarm_L": (-18, -6, -26), "forearm_L": (0, 14, 0), "hand_L": (0, -10, 0),
    "upperarm_R": (-26, 10, -24), "forearm_R": (0, 16, 0), "hand_R": (0, 8, 0)}}
HEEL = {"hips_t": (-14, 0, -16), "pole_add": {"L": (0, 0.25, 0), "R": (0, -0.25, 0)}, "rot": {
    "hips": (-2, -10, 0), "spine": (0, 15, 0), "chest": (2, 10, 6), "neck": (0, -8, 4), "head": (0, -6, 8),
    "upperarm_L": (-6, -4, -34), "forearm_L": (0, 4, 0),
    "upperarm_R": (30, -10, -16), "forearm_R": (0, 18, 0), "hand_R": (0, 10, 0)}}
TUCK = {"hips_t": (-2, 0, -23), "pole_add": {"L": (0, 0.55, 0), "R": (0, -0.55, 0)}, "rot": {
    "hips": (0, 27, 0), "spine": (0, 14, 0), "chest": (0, 9, 0), "neck": (0, -19, 0), "head": (0, -19, 0),
    "upperarm_L": (-40, -10, -50), "forearm_L": (0, -62, 0),
    "upperarm_R": (30, -10, 56), "forearm_R": (0, -62, 0)}}
AIR = {"hips_t": (0, 0, 3), "pole_add": {"L": (0, 0.2, 0), "R": (0, -0.2, 0)}, "rot": {
    "hips": (0, 4, 0), "spine": (0, -4, 0), "chest": (0, -5, -4), "neck": (0, 4, 2), "head": (0, 2, 3),
    "upperarm_L": (24, 4, -6), "forearm_L": (0, 28, 0), "hand_L": (0, 10, 0),
    "upperarm_R": (-30, 4, 6), "forearm_R": (0, 26, 0), "hand_R": (0, 10, 0)}}
SQUASH = {"hips_t": (3, 0, -21), "pole_add": {"L": (0, 0.45, 0), "R": (0, -0.45, 0)}, "rot": {
    "hips": (0, 18, 0), "spine": (0, 11, 0), "chest": (0, 6, 0), "neck": (0, -12, 0), "head": (0, -10, 0),
    "upperarm_L": (-26, -12, -10), "forearm_L": (0, -18, 0),
    "upperarm_R": (26, -12, 10), "forearm_R": (0, -18, 0)}}
REBOUND = {"hips_t": (-1, 0, 2.5), "rot": {
    "hips": (0, -2, 0), "spine": (0, -2, 0), "chest": (0, -2, 0), "neck": (0, 2, 0),
    "upperarm_L": (8, 0, 0), "forearm_L": (0, 6, 0), "upperarm_R": (-8, 0, 0), "forearm_R": (0, 6, 0)}}


def ride(f):
    """2 s loop: weight rocks nose to tail once, knees pump twice, a slow breath, arms counter the hips
    and trail them a little (follow-through), the head stays level."""
    p = 2 * math.pi * (f - 1) / 60.0
    s, c = math.sin, math.cos
    shift = s(p)                              # +1: weight toward the nose foot
    bob = 0.5 - 0.5 * c(2 * p + 0.6)          # 0..1, two knee pumps per loop
    br = s(p + 1.2)                           # breath
    return {"hips_t": (1.0 * s(p + 1.0), 3.4 * shift, -2.8 * bob), "rot": {
        "hips": (-2.8 * shift, 2.0 * bob, 2.5 * shift), "spine": (1.2 * shift, 1.5 * br, 0),
        "chest": (2.0 * shift, -1.8 * br + 1.4 * bob, -3.0 * s(p - 0.4)),
        "neck": (-1.0 * shift, 1.0 * br, 1.5 * s(p - 0.4)),
        "head": (0.8 * s(p - 0.5), -1.4 * bob, 1.2 * s(p - 0.5)),
        "upperarm_L": (-8 * s(p - 0.5), 2.5 * s(p), -4 * s(p - 0.9)), "forearm_L": (0, 7 * s(p - 1.2), 0),
        "hand_L": (0, 5 * s(p - 1.6), 0),
        "upperarm_R": (-8 * s(p - 0.5), 2.5 * s(p + 0.3), -4 * s(p - 0.9)), "forearm_R": (0, -7 * s(p - 1.2), 0),
        "hand_R": (0, -5 * s(p - 1.6), 0)}}


def hold_loop(pose, period, life):
    """A held pose as a seamless loop (the game blends these by weight and loops them, so they must not
    restart from the stance): the pose plus `life(f)`, a small motion that is periodic in `period`."""
    return lambda f: add(pose, life(f))


def toe_life(f):
    w, w2 = wave(f, 1, 30), wave(f, 1, 30, 1.3)
    return {"hips_t": (0.8 * w, 0, -1.2 * w2), "rot": {"chest": (0, 1.2 * w2, 1.5 * w), "head": (0, 0, -1.5 * w),
            "upperarm_L": (2.5 * w, 0, 2 * w2), "upperarm_R": (-3.5 * w2, 0, -2.5 * w), "forearm_R": (0, 3 * w, 0)}}


def heel_life(f):
    w, w2 = wave(f, 1, 30), wave(f, 1, 30, 1.3)
    return {"hips_t": (-0.8 * w, 0, -1.2 * w2), "rot": {"chest": (0, -1.2 * w2, 1.5 * w), "head": (0, 0, 1.2 * w),
            "upperarm_L": (2.5 * w2, 0, -2 * w), "upperarm_R": (3 * w, 0, 2 * w2), "forearm_R": (0, 3 * w2, 0)}}


def tuck_life(f):
    w = wave(f, 1, 20)
    return {"hips_t": (0, 0, -0.8 * w), "rot": {"chest": (0, 1.0 * w, 0), "head": (0, -1.0 * w, 0)}}


def air_life(f):
    w, w2 = wave(f, 1, 20), wave(f, 1, 20, 1.6)
    return {"hips_t": (0, 0, 0.6 * w2), "rot": {"chest": (0, -1.2 * w, 1.5 * w2),
            "upperarm_L": (4 * w, 0, 2 * w2), "forearm_L": (0, 3 * w2, 0),
            "upperarm_R": (-4 * w, 0, -2 * w2), "forearm_R": (0, 3 * w2, 0)}}


def land(f):
    """0.4 s, played once on touchdown: from the air pose into a deep squash by frame 4, a rebound just
    above the stance at frame 8, settled at 13."""
    keys = [(1, AIR), (4, SQUASH), (6, scale(SQUASH, 0.55)), (8, REBOUND), (10, scale(REBOUND, -0.25)), (13, {})]
    return spline(keys, f)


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
    wrist1 = c + up * 0.17 + fwd * 0.30 - left * 0.03
    knuckle1 = (fwd * 0.55 + left * 0.75 + up * 0.25).normalized()
    thumb1 = (up * 0.95 - fwd * 0.3).normalized()
    pole1 = (-up * 0.8 - left * 0.6).normalized()
    return dict(wrist0=wr, wrist1=wrist1, pole0=pole0.normalized(), pole1=pole1, k0=knuckle0, k1=knuckle1,
                t0=thumb0, t1=thumb1, up=up, left=left, fwd=fwd)


# chest turns toward the hand, the head turns and tips down to look at it, the free arm drops a little
INSPECT_BODY = {"hips_t": (1, 0, -2), "rot": {"spine": (0, 2, -4), "chest": (2, 5, -10), "neck": (0, 10, -14),
                "head": (0, 14, -24), "upperarm_L": (-14, 0, -6), "forearm_L": (0, -10, 0)}}


def inspect_hold(f):
    """1 s: the hand comes up in front of the chest by 0.6 s with a little overshoot, then holds while
    the wrist turns the object slowly and the head follows it."""
    T = INSPECT
    t = ease_out_back((f - 1) / 18.0, 1.2)
    h = max(0.0, (f - 19) / 12.0)
    turn = math.sin(math.pi * h) * 0.12              # the wrist rolls the object toward the face and back
    p = scale(INSPECT_BODY, t)
    p = add(p, {"rot": {"head": (0, 2 * math.sin(math.pi * h), -3 * math.sin(math.pi * h))}})
    lerp = lambda a, b: a.lerp(b, t)
    k = lerp(T["k0"], T["k1"]).normalized()
    th = (lerp(T["t0"], T["t1"]) - T["left"] * turn).normalized()
    p["arm_ik"] = {"R": {"wrist": tuple(lerp(T["wrist0"], T["wrist1"]) / posing.CM),
                         "pole": lerp(T["pole0"], T["pole1"]).normalized(),
                         "knuckle": k, "thumb": th, "thumb_rest": T["t0"]}}
    return p


INSPECT = inspect_targets()
CLIPS = {  # name: (last frame, pose function); frame 1 is t = 0 in the game
    "ride": (61, ride),
    "carve_toe": (31, hold_loop(TOE, 30, toe_life)),
    "carve_heel": (31, hold_loop(HEEL, 30, heel_life)),
    "tuck": (21, hold_loop(TUCK, 20, tuck_life)),
    "air": (21, hold_loop(AIR, 20, air_life)),
    "land": (13, land),
    "inspect_hold": (31, inspect_hold),
}
STRIP_FRAMES = {"ride": [1, 9, 16, 24, 31, 39, 46, 54], "land": [1, 2, 4, 6, 8, 10, 13],
                "inspect_hold": [1, 5, 9, 13, 19, 25, 31]}
LOOPS = ("ride", "carve_toe", "carve_heel", "tuck", "air")      # first frame == last frame
STRIP_VIEW = {"ride": (1, -0.8, 0.35), "carve_toe": (0.35, -1, 0.15), "carve_heel": (0.35, -1, 0.15),
              "tuck": (0.35, -1, 0.15), "air": (1, -0.5, 0.25), "land": (0.35, -1, 0.15),
              "inspect_hold": (1, -0.7, 0.45)}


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
    seam = 0.0
    if name in LOOPS:
        Ga, Gb = posing.solve(SK, fn(1)), posing.solve(SK, fn(last))
        seam = max(abs(x - y) for b in Ga for ra, rb in zip(Ga[b], Gb[b]) for x, y in zip(ra, rb))
    bk.log("clip %-13s frames 1-%d  solver vs Blender %.3f mm  foot drift %.3f mm  loop seam %.4f"
           % (name, last, err * 1000, foot * 1000, seam))
    assert err < 1e-4 and foot < 1e-4 and seam < 1e-6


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
            vg = [names[max(v.groups, key=lambda g: g.weight).group] if len(v.groups) else "" for v in o.data.vertices]
            me = o.evaluated_get(deps).to_mesh()
            co = [o.matrix_world @ v.co for v in me.vertices]
            for poly in me.polygons:
                if o.data.materials and o.data.materials[poly.material_index].name in ("Helmet", "Visor"):
                    b = "head"
                else:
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
        poses = [("rest", None), ("carve_toe", 1), ("carve_heel", 1), ("tuck", 1), ("air", 1), ("land", 4),
                 ("inspect_hold", 31), ("ride", 16), ("ride", 46)]
        for tag, view in (("34", (1, -0.8, 0.35)), ("side", (0.15, -1, 0.1)), ("back", (-1, -0.45, 0.4))):
            bk.pose_sheet(os.path.join(ROOT, "build", "poses_%s.png" % tag), poses, view=view, size=300,
                          samples=10, cols=3)
    if "strip" in args:
        for name in todo:
            bk.set_clip(name, arm, quiet=True)
            last = CLIPS[name][0]
            frames = STRIP_FRAMES.get(name) or sorted({round(1 + (last - 1) * i / 5) for i in range(6)})
            bk.filmstrip(os.path.join(ROOT, "build", "strip_%s.png" % name), frames=frames, size=260, samples=8,
                         view=STRIP_VIEW[name], label=name, cols=min(len(frames), 8))
