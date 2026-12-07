"""Shared helpers for the Rampline holdables (art/holdables/<name>): rig, keys, re-origin, join per
material, NLA tracks per clip, export and file assertions. Used by build.py / anim.py / export.py:

    sys.path.insert(0, os.path.dirname(ROOT)); import holdkit as hk

Contract (docs/ASSETS.md, "Holdables"): origin at the grip bone head, rest pose open, a `grip` root bone
plus one bone per moving part, materials Handle / Blade / Hardware / Accent, clips draw / idle /
inspect / inspect_rare at 30 fps starting at frame 1, 15k tris, 4 meshes, GLB under 600 kB.
"""
import math
import os

import bmesh
import bpy
from mathutils import Matrix, Vector

import blkit as bk

FPS = 30
CLIPS = ["draw", "idle", "inspect", "inspect_rare"]
MATERIALS = ("Handle", "Blade", "Hardware", "Accent")
CLIP_SECONDS = {"draw": (0.6, 0.6), "idle": (2.0, 2.0), "inspect": (2.5, 3.5), "inspect_rare": (2.0, 3.0)}


# ------------------------------------------------------------------------------------------------ rig
def make_rig(name, bones):
    """Armature at the world origin. bones: [(name, head_m, tail_m, parent_or_None), ...], roll 0.
    Pose bones get XYZ euler rotation."""
    bk.remove_named(name)
    data = bpy.data.armatures.new(name)
    arm = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(arm)
    bk.select([arm], arm)
    bpy.ops.object.mode_set(mode="EDIT")
    eb = data.edit_bones
    for bname, head, tail, par in bones:
        b = eb.new(bname)
        b.head, b.tail, b.roll = Vector(head), Vector(tail), 0.0
        if par:
            b.parent = eb[par]
    bpy.ops.object.mode_set(mode="OBJECT")
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"
    return arm


def bind(parts, arm, bone_of, smooth_angle=35):
    """Apply modifiers, smooth-shade, and bind every part rigidly (100 % weight) to its bone."""
    for name, ob in parts.items():
        bk.apply_modifiers(ob)
        bk.smooth(ob, smooth_angle)
        bk.flat_faces(ob)
        bk.apply_modifiers(ob)
        bk.attach_rigid(ob, arm, bone_of[name])


def bound_meshes(arm):
    return [o for o in bpy.context.scene.objects if o.type == "MESH"
            and any(m.type == "ARMATURE" and m.object == arm for m in o.modifiers)]


def reorigin(arm, bone="grip"):
    """Move meshes and bones (rest pose) so the head of `bone` sits at the world origin: the contract's
    origin is where the hand grips. Clips are bone-relative, so they are unaffected."""
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    off = arm.matrix_world @ arm.data.bones[bone].head_local
    assert all(abs(a - b) < 1e-6 for r1, r2 in zip(arm.matrix_world, Matrix.Identity(4)) for a, b in zip(r1, r2)), \
        "armature must sit at the world origin with no rotation or scale"
    if off.length < 1e-7:
        return off
    T = Matrix.Translation(-off)
    for o in bound_meshes(arm):
        o.data.transform(T @ o.matrix_world)
        o.matrix_parent_inverse = Matrix.Identity(4)
        o.matrix_basis = Matrix.Identity(4)
        o.data.update()
    bk.select([arm], arm)
    bpy.ops.object.mode_set(mode="EDIT")
    for eb in arm.data.edit_bones:
        eb.head -= off
        eb.tail -= off
    bpy.ops.object.mode_set(mode="OBJECT")
    arm.data.pose_position = "POSE"
    bpy.context.view_layer.update()
    bk.log("re-origin: moved %.2f %.2f %.2f cm so bone %s heads the origin" % (-off.x * 100, -off.y * 100, -off.z * 100, bone))
    return off


# ------------------------------------------------------------------------------------------------ shapes
# Front-view convention: outlines are (x, z) in cm as seen from the front (camera at -y), thickness on y.
CM = bk.CM


def circle(r, c=(0.0, 0.0), n=48, a0=0.0, a1=None):
    """Points (cm) on a circle or an arc from angle a0 to a1 (radians, CCW in the x-z front view)."""
    full = a1 is None
    a1 = a0 + 2 * math.pi if full else a1
    m = n if full else n + 1
    return [(c[0] + r * math.cos(a0 + (a1 - a0) * i / n), c[1] + r * math.sin(a0 + (a1 - a0) * i / n)) for i in range(m)]


def plate(name, outline_cm, depth_cm, y_cm=0.0):
    """Flat solid from a front-view outline [(x, z) cm] placed at its true coordinates, `depth_cm` thick
    along y and centred on y_cm."""
    xs = [p[0] for p in outline_cm]
    zs = [p[1] for p in outline_cm]
    cu, vmin = (min(xs) + max(xs)) / 2, min(zs)
    return bk.extrude_outline(name, [(x * CM, z * CM) for x, z in outline_cm], depth_cm * CM, plane="XZ",
                              base=(cu * CM, y_cm * CM, vmin * CM))


def disc_y(name, r_cm, depth_cm, centre_cm, segments=48):
    """Cylinder along y, centred on centre_cm (x, y, z)."""
    return plate(name, circle(r_cm, (centre_cm[0], centre_cm[2]), segments), depth_cm, centre_cm[1])


def lathe_y(name, profile, centre_cm, steps=48):
    """Solid of revolution about the line parallel to y through centre_cm (x, y, z). profile: a closed
    loop [(r, dy), ...] in cm with r > 0 (a tube cross-section; dy is along y from the centre)."""
    cx, cy, cz = centre_cm
    bm = bmesh.new()
    rings = []
    for i in range(steps):
        a = 2 * math.pi * i / steps
        rings.append([bm.verts.new(((cx + r * math.cos(a)) * CM, (cy + dy) * CM, (cz + r * math.sin(a)) * CM))
                      for r, dy in profile])
    n = len(profile)
    for i in range(steps):
        A, B = rings[i], rings[(i + 1) % steps]
        for j in range(n):
            k = (j + 1) % n
            bm.faces.new((A[j], A[k], B[k], B[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = bk.new_object(name, bm)
    bk.smooth(ob, 35)
    return ob


def torus(name, R_cm, r_cm, centre_cm, axis="X", seg=40, seg_r=10):
    """Torus of major radius R and wire radius r (cm) around `axis` through centre_cm."""
    bm = bmesh.new()
    rings = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        ring = []
        for j in range(seg_r):
            b = 2 * math.pi * j / seg_r
            u, w = (R_cm + r_cm * math.cos(b)) * math.cos(a), (R_cm + r_cm * math.cos(b)) * math.sin(a)
            v = r_cm * math.sin(b)
            p = {"X": (v, u, w), "Y": (u, v, w), "Z": (u, w, v)}[axis]
            ring.append(bm.verts.new(((centre_cm[0] + p[0]) * CM, (centre_cm[1] + p[1]) * CM, (centre_cm[2] + p[2]) * CM)))
        rings.append(ring)
    for i in range(seg):
        A, B = rings[i], rings[(i + 1) % seg]
        for j in range(seg_r):
            k = (j + 1) % seg_r
            bm.faces.new((A[j], A[k], B[k], B[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = bk.new_object(name, bm)
    bk.smooth(ob, 180)
    return ob


def spline(points, n=8, closed=False):
    """Catmull-Rom curve through points [(x, z)] cm, n samples per segment; open curves keep both ends."""
    P = list(points)
    m = len(P)
    out = []
    segs = m if closed else m - 1
    for i in range(segs):
        p0 = P[(i - 1) % m] if (closed or i > 0) else P[0]
        p1, p2 = P[i % m], P[(i + 1) % m]
        p3 = P[(i + 2) % m] if (closed or i + 2 < m) else P[-1]
        for j in range(n):
            t = j / n
            t2, t3 = t * t, t * t * t
            out.append(tuple(0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2
                                    + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3) for k in range(2)))
    if not closed:
        out.append(tuple(P[-1]))
    return out


def star(cx, cz, n=6, ro=0.13, ri=0.07):
    """Six-point star recess outline (cm) centred on (cx, cz)."""
    return [(cx + (ro if i % 2 == 0 else ri) * math.cos(math.pi * i / n), cz + (ro if i % 2 == 0 else ri) * math.sin(math.pi * i / n))
            for i in range(2 * n)]


def offset_outline(spine, widths, left_extra=None, right_extra=None, cap_end=True, cap_n=10):
    """Outline (cm) of a band along a spine polyline [(x, z)] with full widths [w]. left/right_extra(i)
    adds to the half width on each side (negative = a scallop). The start is closed straight, the end
    with a round cap. Left = the side to the left of the direction of travel."""
    L, Rt = [], []
    n = len(spine)
    for i, (x, z) in enumerate(spine):
        a, b = spine[max(i - 1, 0)], spine[min(i + 1, n - 1)]
        tx, tz = b[0] - a[0], b[1] - a[1]
        ln = math.hypot(tx, tz) or 1.0
        nx, nz = -tz / ln, tx / ln
        hl = widths[i] / 2 + (left_extra(i) if left_extra else 0.0)
        hr = widths[i] / 2 + (right_extra(i) if right_extra else 0.0)
        L.append((x + nx * hl, z + nz * hl))
        Rt.append((x - nx * hr, z - nz * hr))
    cap = []
    if cap_end:
        x, z = spine[-1]
        a = spine[-2]
        ang = math.atan2(z - a[1], x - a[0])
        r = widths[-1] / 2
        cap = [(x + r * math.cos(ang + math.pi / 2 - math.pi * i / cap_n), z + r * math.sin(ang + math.pi / 2 - math.pi * i / cap_n))
               for i in range(1, cap_n)]
    return L + cap + Rt[::-1]


# ------------------------------------------------------------------------------------------------ clips
def new_clip(arm, name, last_frame):
    """Fresh action `name` as the armature's active action, pose cleared, scene range 1..last_frame."""
    ad = arm.animation_data or arm.animation_data_create()
    old = bpy.data.actions.get(name)
    if old:
        bpy.data.actions.remove(old)
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    ad.action = act
    for pb in arm.pose.bones:
        pb.location, pb.rotation_euler, pb.scale = (0, 0, 0), (0, 0, 0), (1, 1, 1)
    s = bpy.context.scene
    s.render.fps, s.frame_start, s.frame_end = FPS, 1, last_frame
    return act


def key(arm, bone, f, rot=None, loc=None):
    """Key one pose bone at frame f. rot: (x, y, z) degrees in the bone's local euler; loc: (x, y, z) cm
    in the bone's local frame (y runs along the bone). Both channels are always keyed so every key is
    explicit; missing values hold the bone's current pose."""
    pb = arm.pose.bones[bone]
    if rot is not None:
        pb.rotation_euler = [math.radians(a) for a in rot]
    if loc is not None:
        pb.location = [v * bk.CM for v in loc]
    pb.keyframe_insert("rotation_euler", frame=f)
    pb.keyframe_insert("location", frame=f)


def track(arm, bone, keys):
    """keys: [(frame, rot_deg_xyz_or_None, loc_cm_xyz_or_None), ...] in frame order."""
    for f, r, l in keys:
        key(arm, bone, f, rot=r, loc=l)


def chan(arm, bone, path, keys):
    """Key one channel of a pose bone. path: 'rx' 'ry' 'rz' (degrees, the bone's local euler) or 'lx' 'ly'
    'lz' (cm, the bone's local frame; y runs along the bone). keys: [(frame, value), ...]."""
    pb = arm.pose.bones[bone]
    prop = "rotation_euler" if path[0] == "r" else "location"
    i = "xyz".index(path[1])
    conv = math.radians if prop == "rotation_euler" else (lambda v: v * bk.CM)
    for f, v in keys:
        vec = getattr(pb, prop)
        vec[i] = conv(v)
        pb.keyframe_insert(prop, index=i, frame=f)


def chans(arm, bone, **paths):
    """chans(arm, 'body', rz=[(1, 0), (10, -30)], ly=[...])."""
    for path, keys in paths.items():
        chan(arm, bone, path, keys)


def delayed(keys, d, k=1.0, last=None, end=0.0):
    """A follower channel: the keys shifted by d frames and scaled by k (secondary motion), cut at `last`
    and pinned to `end` there."""
    out = [(f + d, v * k) for f, v in keys if last is None or f + d < last]
    if not out or out[0][0] > 1:
        out.insert(0, (1, keys[0][1] * k))
    if last is not None:
        out.append((last, end))
    return out


def finish_clip(arm, last, cyclic=False):
    """Every bone keyed on every channel at frame 1 and `last` (so each clip spans exactly 1..last),
    auto-clamped handles (overshoot only where it is keyed), and for loops a Cycles modifier so the
    handles at the loop point are smooth."""
    for pb in arm.pose.bones:
        for prop in ("rotation_euler", "location"):
            for i in range(3):
                path = 'pose.bones["%s"].%s' % (pb.name, prop)
                fc = next((c for c in bk.fcurves(arm) if c.data_path == path and c.array_index == i), None)
                if fc is None:
                    pb.keyframe_insert(prop, index=i, frame=1)
                    pb.keyframe_insert(prop, index=i, frame=last)
                    continue
                frames = {int(round(kp.co.x)) for kp in fc.keyframe_points}
                for f in (1, last):
                    if f not in frames:
                        fc.keyframe_points.insert(f, fc.evaluate(f))
    for fc in bk.fcurves(arm):
        for kp in fc.keyframe_points:
            kp.handle_left_type = kp.handle_right_type = "AUTO_CLAMPED"
        if cyclic and not any(m.type == "CYCLES" for m in fc.modifiers):
            fc.modifiers.new("CYCLES")
        fc.update()
    act = arm.animation_data.action
    act.use_frame_range, act.frame_start, act.frame_end = True, 1, last   # manual range: the exported span
    act.use_cyclic = cyclic
    a, b = act.frame_range
    assert (round(a), round(b)) == (1, last), (a, b, last)


def clamp_handles(arm, act=None):
    """Auto-clamped Bezier handles on every key: no unwanted overshoot between explicit keys (overshoot
    is keyed on purpose, as its own key)."""
    for fc in bk.fcurves(act or arm):
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"
            kp.handle_left_type = kp.handle_right_type = "AUTO_CLAMPED"
        fc.update()


def set_interp(arm, bone, frames, interp="LINEAR", channel=None):
    """Give the keys of `bone` at these frames another interpolation (LINEAR for a constant-speed spin).
    channel: limit to one channel ('rz', 'ly', ...)."""
    path = 'pose.bones["%s"]' % bone
    want = None
    if channel:
        want = (path + (".rotation_euler" if channel[0] == "r" else ".location"), "xyz".index(channel[1]))
    for fc in bk.fcurves(arm):
        if fc.data_path.startswith(path) and (want is None or (fc.data_path, fc.array_index) == want):
            for kp in fc.keyframe_points:
                if int(round(kp.co.x)) in frames:
                    kp.interpolation = interp
            fc.update()


def strips(arm, root, clips, view="front", count=10, size=256, samples=8, cols=5, views=None, counts=None):
    """One small Cycles filmstrip per clip, fixed camera framing the whole clip. Returns paths."""
    out = []
    for clip in clips:
        bk.set_clip(clip, arm, quiet=True)
        s = bpy.context.scene
        n = min((counts or {}).get(clip, count), s.frame_end - s.frame_start + 1)
        p = os.path.join(root, "build", "%s_strip.png" % clip)
        bk.filmstrip(p, count=n, size=size, view=(views or {}).get(clip, view), samples=samples, label=clip,
                     cols=min(cols, n))
        out.append(p)
    return out


# ------------------------------------------------------------------------------------------------ export
def push_nla(arm, clips):
    """One muted NLA track per clip, named after it, so the glTF exporter writes one animation each."""
    ad = arm.animation_data or arm.animation_data_create()
    for t in list(ad.nla_tracks):
        ad.nla_tracks.remove(t)
    for name in clips:
        act = bpy.data.actions[name]
        tr = ad.nla_tracks.new()
        tr.name = name
        st = tr.strips.new(name, int(act.frame_range[0]), act)
        if hasattr(st, "action_slot") and st.action_slot is None and len(act.slots):
            st.action_slot = act.slots[0]
        tr.mute = True
    ad.action = None


def join_by_material(arm, prefix):
    """Join the bound meshes per material (contract: one mesh per material). Vertex groups survive the
    join, so every vertex keeps 100 % weight on its own bone; the joined mesh keeps one Armature
    modifier. Asserts both. Returns {material: object}."""
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()
    groups = {}
    for o in bound_meshes(arm):
        mats = {s.material.name for s in o.material_slots if s.material}
        assert len(mats) == 1, (o.name, mats)
        groups.setdefault(mats.pop(), []).append(o)
    out = {}
    for mat, objs in sorted(groups.items()):
        assert mat in MATERIALS, "material %r is not a contract name %s" % (mat, MATERIALS)
        name = "%s_%s" % (prefix, mat.lower())
        objs.sort(key=lambda o: o.name)
        ob = bk.join(objs, name) if len(objs) > 1 else objs[0]
        ob.name = name
        ob.data.name = name
        arms = [m for m in ob.modifiers if m.type == "ARMATURE"]
        for m in arms[1:]:
            ob.modifiers.remove(m)
        assert len([m for m in ob.modifiers if m.type == "ARMATURE"]) == 1
        assert len(ob.material_slots) == 1, (name, [s.material for s in ob.material_slots])
        gname = {g.index: g.name for g in ob.vertex_groups}
        bad = 0
        for v in ob.data.vertices:
            ws = [(gname[g.group], g.weight) for g in v.groups if g.weight > 0]
            if len(ws) != 1 or abs(ws[0][1] - 1.0) > 1e-6 or ws[0][0] not in arm.data.bones:
                bad += 1
        assert bad == 0, "%s: %d vertices not 100%% on one bone" % (name, bad)
        out[mat] = ob
        bk.log("joined %-24s %2d parts, %5d tris, bones %s" % (name, len(objs), bk.tri_count([ob]),
                                                               sorted(g.name for g in ob.vertex_groups)))
    return out


def clip_motion(path):
    """Per clip in the written file: the largest change of any rotation (degrees) and translation (cm)
    channel over the clip. A clip whose channels are all constant is an empty animation."""
    import numpy as np
    g, buf = bk._gltf_json(path)
    acc, views = g["accessors"], g["bufferViews"]

    def read(i):
        A = acc[i]
        n = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[A["type"]]
        bv = views[A["bufferView"]]
        off = bv.get("byteOffset", 0) + A.get("byteOffset", 0)
        return np.frombuffer(buf, dtype="<f4", count=A["count"] * n, offset=off).reshape(A["count"], n)

    out = {}
    for a in g.get("animations", []):
        rot = loc = 0.0
        for ch in a["channels"]:
            v = read(a["samplers"][ch["sampler"]]["output"])
            if ch["target"]["path"] == "rotation":
                d = np.clip(np.abs(v @ v[0]), 0, 1)
                rot = max(rot, float(np.degrees(2 * np.arccos(d)).max()))
            elif ch["target"]["path"] == "translation":
                loc = max(loc, float(np.linalg.norm(v - v[0], axis=1).max() * 100))
        out[a["name"]] = (round(rot, 1), round(loc, 2))
    return out


def export(arm, path, clips=CLIPS, max_tris=15000, max_meshes=4, max_kb=600, bones=None, materials=MATERIALS):
    """Push clips to NLA, export the GLB, read the written file back and assert the contract."""
    push_nla(arm, clips)
    # POSE, not REST: the exporter samples every clip by evaluating the pose, and an armature left in
    # REST position writes constant identity channels (an empty animation that still passes a name check).
    arm.data.pose_position = "POSE"
    for pb in arm.pose.bones:
        pb.location, pb.rotation_euler, pb.scale = (0, 0, 0), (0, 0, 0), (1, 1, 1)
    bpy.context.scene.frame_set(1)
    bk.export_glb(path)
    info = bk.file_info(path, quiet=False)
    kb = os.path.getsize(path) / 1024
    names = sorted(c["name"] for c in info["clips"])
    assert names == sorted(clips), names
    for c in info["clips"]:
        lo, hi = CLIP_SECONDS.get(c["name"], (0, 1e9))
        assert lo - 0.02 <= c["seconds"] <= hi + 0.02, (c["name"], c["seconds"])
        assert abs(c["start_s"] - 1.0 / FPS) < 1e-3, ("clip must start at frame 1", c)
    assert info["total_tris"] <= max_tris, info["total_tris"]
    assert len(info["meshes"]) <= max_meshes, [m["name"] for m in info["meshes"]]
    assert kb < max_kb, kb
    assert sorted(info["materials"]) == sorted(materials), info["materials"]
    assert not info["extensions"], ("contract: base colour, metallic, roughness only", info["extensions"])
    assert info["images"] == 0, "contract: no image textures"
    if bones is not None:
        assert sorted(info["bones"]) == sorted(bones), info["bones"]
    motion = clip_motion(path)
    bk.log("clip motion in file (max rotation deg, max translation cm):", motion)
    for name in clips:
        assert motion[name][0] > 1.0 or motion[name][1] > 0.1, ("clip %s does not move in the file" % name, motion[name])
    bk.log("OK %s: %.1f kB, %d tris, %d meshes, bones %s, clips %s" % (
        os.path.relpath(path), kb, info["total_tris"], len(info["meshes"]), info["bones"],
        ", ".join("%s %.3f s" % (c["name"], c["seconds"]) for c in info["clips"])))
    return info
