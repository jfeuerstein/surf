"""First-person right-hand glove in a relaxed grip: segmented rigid parts (palm, three capsules per finger,
thumb, cuff, accent band and back plate) and an empty `socket` at the palm centre. Static (no rig).
Saves build/model.blend and renders build/glove/sheet.png.
    bash $SKILL/scripts/bl.sh build.py
Fingers are placed by walking each segment along the tangent to a circle around the grip channel, so no
segment can enter the channel; the script measures that from the vertices."""
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector

import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(ROOT))
import holdkit as hk  # noqa: E402

DOC = json.load(open(os.path.join(ROOT, "parts.json")))
SPEC = {p["name"]: p for p in DOC["parts"]}
F = DOC["fingers"]
RC = DOC["channel"]["radius"]
SLACK = DOC["channel"]["slack"]
CM = bk.CM


def mats():
    return {"Glove": bk.material("Glove", "#2b2f36", "rubber", roughness=0.8, variation=0.03),
            "Accent": bk.material("Accent", "#e8742a", "matte_plastic", roughness=0.5, variation=0.03)}


def capsule(name, p0, p1, r0, r1, seg=12):
    """Tapered capsule between two points (cm), hemispherical ends centred on the points."""
    p0, p1 = Vector(p0) * CM, Vector(p1) * CM
    r0, r1 = r0 * CM, r1 * CM
    w = (p1 - p0).normalized()
    up = Vector((0, 0, 1)) if abs(w.z) < 0.9 else Vector((1, 0, 0))
    u = w.cross(up).normalized()
    v = w.cross(u)
    bm = bmesh.new()

    def ring(c, r):
        return [bm.verts.new(c + (u * math.cos(2 * math.pi * i / seg) + v * math.sin(2 * math.pi * i / seg)) * r) for i in range(seg)]
    pole0 = bm.verts.new(p0 - w * r0)
    R = [ring(p0 - w * r0 * math.cos(math.radians(t)), r0 * math.sin(math.radians(t))) for t in (35, 65, 90)]
    R += [ring(p1 + w * r1 * math.cos(math.radians(t)), r1 * math.sin(math.radians(t))) for t in (90, 65, 35)]
    pole1 = bm.verts.new(p1 + w * r1)
    for i in range(seg):
        j = (i + 1) % seg
        bm.faces.new((pole0, R[0][j], R[0][i]))
        for k in range(len(R) - 1):
            bm.faces.new((R[k][i], R[k][j], R[k + 1][j], R[k + 1][i]))
        bm.faces.new((R[-1][i], R[-1][j], pole1))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = bk.new_object(name, bm)
    bk.smooth(ob, 180)
    return ob


def walk(start, lengths, R, ccw=True):
    """Joints (top view) of segments that each leave along the tangent from the previous joint to the
    circle of radius R round the channel axis."""
    pts = [Vector(start)]
    for L in lengths:
        P = pts[-1]
        d, phi = P.length, math.atan2(P.y, P.x)
        a = math.acos(min(1.0, R / d))
        t = phi + a if ccw else phi - a
        T = Vector((R * math.cos(t), R * math.sin(t)))
        pts.append(P + (T - P).normalized() * L)
    return pts


def fingers():
    segs = []
    for name in ("index", "middle", "ring", "pinky"):
        f = F[name]
        r = f["radius"]
        joints = walk(f["mcp"], f["lengths"], RC + r + SLACK)
        radii = [r, 0.93 * r, 0.86 * r, 0.8 * r]
        for i in range(3):
            a, b = joints[i], joints[i + 1]
            segs.append(capsule("%s_%d" % (name, i + 1), (a.x, a.y, f["z"]), (b.x, b.y, f["z"]), radii[i], radii[i + 1]))
        print("%-6s joints %s" % (name, [(round(p.x, 2), round(p.y, 2)) for p in joints]))
    t = F["thumb"]
    tr = t["radius"]
    mcp = Vector(t["mcp"])
    top = walk(mcp.xy, t["lengths"], RC + tr[1] + SLACK, ccw=False)
    pts = [Vector(t["cmc"]), mcp, Vector((top[1].x, top[1].y, t["z"][0])), Vector((top[2].x, top[2].y, t["z"][1]))]
    rad = [tr[0], tr[1], tr[2], 0.82 * tr[2]]
    for i in range(3):
        segs.append(capsule("thumb_%d" % (i + 1), pts[i], pts[i + 1], rad[i], rad[i + 1]))
    print("thumb  joints %s" % [tuple(round(c, 2) for c in p) for p in pts])
    return segs


def palm():
    s = SPEC["palm"]
    sx, sy, sz = s["size_cm"]
    x, y, z = s["position_cm"]
    ob = bk.box("palm", (sx * CM, sy * CM, sz * CM), (x * CM, y * CM, z * CM))
    bk.apply_transforms(ob, location=True)
    zc = (z + sz / 2) * CM
    y0, y1 = (y - sy / 2) * CM, (y + sy / 2) * CM
    for v in ob.data.vertices:                      # taper toward the wrist: 8.3 tall at the knuckles, 6.4 at the wrist
        k = 1.0 - (1.0 - 6.4 / 8.3) * (y1 - v.co.y) / (y1 - y0)
        v.co.z = zc + (v.co.z - zc) * k
    ob.data.update()
    bk.bevel(ob, 0.9 * CM, segments=3)
    return ob


def cuff_profile_solid(name, profile, kx, centre):
    ob = hk.lathe_y(name, profile, centre, steps=32)
    cx = centre[0] * CM
    for v in ob.data.vertices:
        v.co.x = cx + (v.co.x - cx) * kx
    ob.data.update()
    return ob


def back_plate():
    s = SPEC["back_plate"]
    t, w, h = s["size_cm"]
    x, y, z = s["position_cm"]
    outline = bk.rounded_rect(w * CM, h * CM, 1.2 * CM, 8)
    bm = bmesh.new()
    zc = (z + h / 2) * CM
    face = bm.faces.new([bm.verts.new(((x - t / 2) * CM, y * CM + u, zc + vv)) for u, vv in outline])
    ext = bmesh.ops.extrude_face_region(bm, geom=[face])
    bmesh.ops.translate(bm, vec=(t * CM, 0, 0), verts=[g for g in ext["geom"] if isinstance(g, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = bk.new_object("back_plate", bm)
    bk.bevel(ob, 0.6 * bk.MM, segments=2)
    return ob


def socket():
    bk.remove_named("socket")
    e = bpy.data.objects.new("socket", None)
    bpy.context.scene.collection.objects.link(e)
    e.empty_display_type, e.empty_display_size = "ARROWS", 0.03
    e.rotation_euler = (0, 0, math.radians(-90))
    return e


def channel_clearance(objs, z_lo=-4.2, z_hi=5.9):
    """Smallest distance (cm) from the channel axis (z) of any glove vertex at fist height."""
    deps = bpy.context.evaluated_depsgraph_get()
    best = 1e9
    for o in objs:
        ev = o.evaluated_get(deps)
        me = ev.to_mesh()
        co = np.empty(len(me.vertices) * 3, np.float64)
        me.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3) @ np.array(o.matrix_world.to_3x3()).T + np.array(o.matrix_world.to_translation())
        ev.to_mesh_clear()
        m = (co[:, 2] > z_lo * CM) & (co[:, 2] < z_hi * CM)
        if m.any():
            best = min(best, float(np.hypot(co[m, 0], co[m, 1]).min() / CM))
    return best


if __name__ == "__main__":
    bk.reset()
    M = mats()
    segs = fingers()
    p = palm()
    cuff = cuff_profile_solid("cuff", [(3.25, 0.0), (3.45, -2.0), (3.6, -4.2), (3.3, -4.2), (3.05, -3.5), (0.05, -3.4), (0.05, 0.0)],
                              0.62, (2.6, -5.4, 0.15))
    band = cuff_profile_solid("cuff_band", [(3.5, -3.45), (3.72, -3.5), (3.76, -3.85), (3.72, -4.22), (3.5, -4.25)], 0.62, (2.6, -5.4, 0.15))
    plate = back_plate()
    for o in segs + [p, cuff]:
        bk.assign(o, M["Glove"])
    for o in (band, plate):
        bk.assign(o, M["Accent"])
    for o in segs + [p, cuff, band, plate]:
        bk.apply_modifiers(o)
    sock = socket()
    clear = channel_clearance(segs + [p, cuff])
    print("grip channel clearance: %.3f cm from the axis (needs >= %.2f)" % (clear, RC - 0.02))
    assert clear >= RC - 0.02, clear
    bk.report()
    bk.check_assembly(DOC, ground=False)
    bk.render_views(os.path.join(ROOT, "build", "glove"), label="glove")
    bk.save_blend(os.path.join(ROOT, "build", "model.blend"))
