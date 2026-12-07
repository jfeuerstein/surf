"""Loot case: every part, the rig (body, lid, latch_L, latch_R), checks and the sheet. Saves build/model.blend.
    bash $SKILL/scripts/bl.sh build.py
Front faces +Y (contract: Blender +Y = three.js forward). Rest pose: closed, latches closed.
Parts stay separate objects here (one per parts.json entry) so the assembly check can measure them;
export.py joins them per material."""
import json, math, os
import bmesh
import bpy
import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
DOC = json.load(open(os.path.join(ROOT, "parts.json")))
SPEC = {p["name"]: p for p in DOC["parts"]}
CM, MM = bk.CM, bk.MM

HINGE = (0.0, -15.3, 11.0)          # lid hinge axis (cm), runs along x
LATCH_X, LATCH_HY, LATCH_HZ = 14.0, 16.2, 8.0   # latch hinge (cm)
KEYHOLE = (0.0, 15.3, 14.6)          # front face of the lock bezel, keyhole centre (cm)

MATS = {}


def mat(name):
    if name in MATS:
        return MATS[name]
    s = next(p for p in DOC["parts"] if p["material_name"] == name)
    if name == "Glow":
        m = bk.material(name, s["color"], "emissive", roughness=0.4, variation=0, emission=1.0)
    elif name == "Latch":
        m = bk.material(name, s["color"], "brushed_metal", roughness=0.3, variation=0)
    elif name == "Trim":
        m = bk.material(name, s["color"], "rubber", roughness=0.8, variation=0)
    else:
        m = bk.material(name, s["color"], "matte_plastic", roughness=0.45, variation=0)
    MATS[name] = m
    return m


def done(ob, part):
    """Finish a part: apply modifiers, shading, material from parts.json."""
    bk.apply_modifiers(ob)
    bk.assign(ob, mat(SPEC[part]["material_name"]))
    return ob


def rr(name, w, d, r, z0, h, seg=6, x=0.0, y=0.0):
    """Rounded-rect prism, cm in: w x d footprint, corner r, from z0 up h."""
    return bk.extrude_outline(name, bk.rounded_rect(w * CM, d * CM, r * CM, seg), h * CM, plane="XY",
                              base=(x * CM, y * CM, z0 * CM))


def rbox(name, w, d, rc, z0, h, rt=0.0, rb=0.0, seg_c=6, seg_t=3, seg_b=1):
    """Rounded box from stacked rounded-rect rings (cm): footprint w x d, corner radius rc, from z0 up h,
    top edge radius rt, bottom edge radius rb. Clean quads, so a big rounded edge shades smoothly."""
    rings = [(rb * (1 - math.sin(math.radians(90 * i / seg_b))), z0 + rb * (1 - math.cos(math.radians(90 * i / seg_b))))
             for i in range(seg_b + 1)] if rb > 0 else [(0.0, z0)]
    rings += [(rt * (1 - math.cos(math.radians(90 * i / seg_t))), z0 + h - rt + rt * math.sin(math.radians(90 * i / seg_t)))
              for i in range(seg_t + 1)] if rt > 0 else [(0.0, z0 + h)]
    bm = bmesh.new()
    loops = []
    for inset, z in rings:
        pts = bk.rounded_rect((w - 2 * inset) * CM, (d - 2 * inset) * CM, max(rc - inset, 0.05) * CM, seg_c)
        loops.append([bm.verts.new((x, y, z * CM)) for x, y in pts])
    n = len(loops[0])
    for a, b in zip(loops, loops[1:]):
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bm.faces.new(list(reversed(loops[0])))
    bm.faces.new(loops[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = bk.new_object(name, bm)
    bk.smooth(ob, 40)
    bk.flat_faces(ob)
    return ob


def ring(name, outer, inner, z0, h, seg=6):
    """Rounded-rect ring: outer/inner = (w, d, r) cm."""
    ob = rr(name, *outer, z0, h, seg)
    cut = rr(name + "_cut", *inner, z0 - 1, h + 2, seg)
    bk.boolean(ob, cut)
    return ob


def prism(name, pts_cm, depth_cm, axis="Z", offset_cm=0.0):
    """Extrude a 2D outline (cm) keeping absolute coordinates. axis Z: (x, y) grown up from offset;
    axis Y: (x, z) grown along +y from offset; axis X: (y, z) grown along +x from offset."""
    def P(a, b, c):
        return {"Z": (a, b, c), "Y": (a, c, b), "X": (c, a, b)}[axis]
    bm = bmesh.new()
    vs = [bm.verts.new([v * CM for v in P(a, b, offset_cm)]) for a, b in pts_cm]
    f = bm.faces.new(vs)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=[v * CM for v in P(0, 0, depth_cm)],
                        verts=[g for g in r["geom"] if isinstance(g, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bk.new_object(name, bm)


_N = [0]


def uniq(name):
    _N[0] += 1
    return "%s_%03d" % (name, _N[0])


def box(name, size, base, bevel=None, seg=1):
    ob = bk.box(uniq(name), tuple(s * CM for s in size), tuple(b * CM for b in base))
    if bevel:
        bk.bevel(ob, bevel * CM, segments=seg)
        bk.apply_modifiers(ob)
    return ob


def cyl_x(name, r, length, cx, cy, cz, seg=16):
    ob = bk.cylinder(uniq(name), r * CM, length * CM, base=(cx * CM, cy * CM, (cz - r) * CM), segments=seg, axis="X")
    return ob


def merge(objs, name):
    ob = bk.join(objs)
    ob.name = name
    ob.data.name = name
    return ob


def catmull(pts, n=5):
    P = [pts[0]] + list(pts) + [pts[-1]]
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for k in range(n):
            t = k / n
            out.append(tuple(0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t
                                    + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t ** 3) for j in range(2)))
    out.append(P[-2])
    return out


WAVE = [(1.00, 0.00), (0.86, 0.06), (0.74, 0.18), (0.68, 0.34), (0.70, 0.50), (0.79, 0.58), (0.88, 0.56),
        (0.95, 0.46), (1.00, 0.58), (0.94, 0.72), (0.80, 0.80), (0.60, 0.80), (0.44, 0.72), (0.33, 0.56),
        (0.24, 0.38), (0.13, 0.26), (0.02, 0.20), (0.00, 0.10), (0.00, 0.00)]
WAVE_H = 0.80


def wave_outline(n=4):
    """Breaking-wave crest in a unit box (u right, v up), curl to the right, flat bottom edge."""
    return catmull(WAVE, n)


# ---------------------------------------------------------------------------------------------- body
def bumper():
    ob = rr("bumper", 44.8, 29.8, 3.9, 0, 1.4)
    bk.bevel(ob, 0.4 * CM, segments=2)
    return done(ob, "bumper")


def body_shell():
    ob = rr("body_shell", 44, 29, 3.5, 0.6, 10.3)
    bk.bevel(ob, 0.5 * CM, segments=2)
    bk.apply_modifiers(ob)
    bk.boolean(ob, rr("cav", 40, 25, 2.5, 6.0, 6.0))
    bk.bevel_edges(ob, lambda p, e: abs(p.z - 0.109) < 1e-4 and e.calc_face_angle(0) > 0.3 and abs(p.x) < 0.2005 and abs(p.y) < 0.1255, 0.2 * CM, 1)
    return done(ob, "body_shell")


def rim(name, z0):
    ob = ring(name, (45, 30, 4.0), (41.6, 26.6, 2.8), z0, 1.6, seg=5)
    bk.bevel(ob, 0.4 * CM, segments=2)
    return done(ob, name)


def body_ribs():
    parts = []
    for sy in (-1, 1):
        for x in (-18.5, -9.5, 9.5, 18.5):
            parts.append(box("rib", (1.4, 0.8, 7.8), (x, sy * 14.7, 1.6), 0.2))
    for sx in (-1, 1):
        for y in (-7, 7):
            parts.append(box("rib", (0.8, 1.4, 7.8), (sx * 22.2, y, 1.6), 0.2))
    return done(merge(parts, "body_ribs"), "body_ribs")


def gasket():
    ob = ring("gasket", (44.6, 29.6, 3.8), (42, 27, 2.5), 10.7, 0.6)
    return done(ob, "gasket")


def latch_mounts():
    ob = merge([box("lm", (4.4, 2.0, 1.4), (s * LATCH_X, 15.3, 6.2), 0.2) for s in (-1, 1)], "latch_mounts")
    return done(ob, "latch_mounts")


def handle_lugs():
    ob = merge([box("hl", (1.8, 2.0, 2.6), (s * 6.6, 15.3, 6.8), 0.25) for s in (-1, 1)], "handle_lugs")
    return done(ob, "handle_lugs")


def handle():
    def arc(cx, cz, r, a0, a1, n=4):
        return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cz + r * math.sin(math.radians(a0 + (a1 - a0) * i / n)))
                for i in range(n + 1)]
    pts = [(-7.3, 9.0)] + arc(-6.3, 4.4, 1.0, 180, 270) + arc(6.3, 4.4, 1.0, 270, 360) + [(7.3, 9.0), (5.9, 9.0)]
    pts += arc(5.4, 5.9, 0.5, 0, -90) + arc(-5.4, 5.9, 0.5, 270, 180) + [(-5.9, 9.0)]
    ob = prism("handle", pts, 1.4, axis="Y", offset_cm=15.2)
    bk.bevel(ob, 0.3 * CM, segments=2)
    return done(ob, "handle")


def hinge_body():
    ob = merge([cyl_x("hb", 0.75, 3.0, s * 13, HINGE[1], HINGE[2]) for s in (-1, 1)], "hinge_body")
    return done(ob, "hinge_body")


def glow_bed():
    ob = rr("glow_bed", 39.6, 24.6, 2.3, 6.0, 1.4)
    bk.bevel(ob, 0.3 * CM, segments=2)
    return done(ob, "glow_bed")


# ---------------------------------------------------------------------------------------------- lid
def lid_shell():
    ob = rbox("lid_shell", 44, 29, 3.5, 11.1, 6.4, rt=1.4, rb=0.3, seg_c=6, seg_t=3, seg_b=1)
    bk.boolean(ob, rr("recess", 16, 9, 1.5, 17.0, 1.0))
    bk.bevel_edges(ob, lambda p, e: abs(p.z - 0.175) < 1e-4 and e.calc_face_angle(0) > 0.3 and abs(p.x) < 0.081 and abs(p.y) < 0.046, 0.15 * CM, 1)
    bk.boolean(ob, rr("cav", 40, 25, 2.5, 10.5, 5.0))
    return done(ob, "lid_shell")


def lid_ribs():
    parts = [box("lr", (34, 1.6, 0.7), (0, s * 9.5, 17.3), 0.25, 2) for s in (-1, 1)]
    parts += [box("lr", (1.4, 0.8, 3.4), (x, 14.7, 12.6), 0.2) for x in (-18.5, -9.5, 9.5, 18.5)]
    return done(merge(parts, "lid_ribs"), "lid_ribs")


def emblem_plate():
    ob = rr("emblem_plate", 15.2, 8.2, 1.3, 16.9, 0.4)
    bk.bevel(ob, 0.1 * CM, segments=1)
    return done(ob, "emblem_plate")


def emblem():
    W, H = 6.4, 5.0
    k = H / WAVE_H
    # seen from the front (viewer at +y looking down at the lid): screen right = -x, screen up = -y
    pts = [(-(u - 0.5) * W * 0.98, -(v - WAVE_H / 2) * k) for u, v in wave_outline()]
    ob = prism("emblem", pts, 0.25, axis="Z", offset_cm=17.2)
    return done(ob, "emblem")


def catches():
    ob = merge([box("ct", (4.0, 1.2, 1.0), (s * LATCH_X, 14.9, 13.6), 0.15) for s in (-1, 1)], "catches")
    return done(ob, "catches")


def lock():
    ob = bk.cylinder("lock", 1.7 * CM, 1.0 * CM, base=(0, 14.8 * CM, 12.9 * CM), segments=24, axis="Y")
    bk.bevel(ob, 0.15 * CM, segments=2)
    bk.apply_modifiers(ob)
    slot = bk.extrude_outline("slot", bk.pill(2.5 * CM, 0.55 * CM, 4), 1.0 * CM, plane="XY",
                              base=(0, (15.3 - 0.6) * CM, 0))
    slot.rotation_euler = (0, math.radians(90), math.radians(90))   # pill along z, cut 0.6 deep from the front face
    slot.location = (0, 14.7 * CM, (KEYHOLE[2] - 0.3) * CM)
    bk.apply_transforms(slot)
    bk.boolean(ob, slot)
    return done(ob, "lock")


def hinge_lid():
    ob = merge([cyl_x("hk", 0.75, 3.0, x, HINGE[1], HINGE[2]) for x in (-16, -10, 10, 16)], "hinge_lid")
    return done(ob, "hinge_lid")


def glow_lid():
    ob = rr("glow_lid", 39.6, 24.6, 2.3, 14.7, 0.8)
    bk.bevel(ob, 0.2 * CM, segments=1)
    return done(ob, "glow_lid")


# ---------------------------------------------------------------------------------------------- latches
def latch(name, side):
    x = side * LATCH_X
    plate = bk.extrude_outline(name, bk.rounded_rect(5.4 * CM, 7.2 * CM, (1.0 * CM, 1.0 * CM, 0.4 * CM, 0.4 * CM), 4),
                               0.8 * CM, plane="XZ", base=(x * CM, LATCH_HY * CM, LATCH_HZ * CM))
    bk.bevel(plate, 0.2 * CM, segments=2)
    bk.apply_modifiers(plate)
    knuckle = cyl_x("kn", 0.55, 5.0, x, LATCH_HY, LATCH_HZ)
    hook = box("hook", (5.4, 1.1, 0.7), (x, 15.45, 14.6), 0.15)
    spine = box("spine", (1.4, 0.3, 4.6), (x, 16.7, 9.6), 0.1)
    return done(merge([plate, knuckle, hook, spine], name), name)


def rig(parts):
    arm_data = bpy.data.armatures.new("case_rig")
    arm = bpy.data.objects.new("case_rig", arm_data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones
    body = eb.new("body"); body.head, body.tail = (0, 0, 0), (0, 0, 9 * CM)
    lid = eb.new("lid"); lid.head = [v * CM for v in HINGE]; lid.tail = (0, HINGE[1] * CM, (HINGE[2] + 5) * CM); lid.parent = body
    for n, s in (("latch_L", -1), ("latch_R", 1)):
        b = eb.new(n)
        b.head = (s * LATCH_X * CM, LATCH_HY * CM, LATCH_HZ * CM)
        b.tail = (s * LATCH_X * CM, LATCH_HY * CM, (LATCH_HZ + 4) * CM)
        b.parent = body
    for b in eb:
        b.roll = 0
    bpy.ops.object.mode_set(mode="OBJECT")
    for name, ob in parts.items():
        bk.attach_rigid(ob, arm, SPEC[name]["bone"])
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"
    return arm


BUILDERS = [("bumper", bumper), ("body_shell", body_shell), ("body_rim", lambda: rim("body_rim", 9.4)),
            ("body_ribs", body_ribs), ("gasket", gasket), ("latch_mounts", latch_mounts), ("handle_lugs", handle_lugs),
            ("handle", handle), ("hinge_body", hinge_body), ("glow_bed", glow_bed),
            ("lid_rim", lambda: rim("lid_rim", 11.0)), ("lid_shell", lid_shell), ("lid_ribs", lid_ribs),
            ("emblem_plate", emblem_plate), ("emblem", emblem), ("catches", catches), ("lock", lock),
            ("hinge_lid", hinge_lid), ("glow_lid", glow_lid),
            ("latch_L", lambda: latch("latch_L", -1)), ("latch_R", lambda: latch("latch_R", 1))]

if __name__ == "__main__":
    bk.reset()
    parts = {}
    for name, fn in BUILDERS:
        parts[name] = fn()
    rig(parts)
    bk.report()
    bk.check_assembly(DOC, path=os.path.join(ROOT, "build", "assembly.json"))
    # front is +y: the "back" view looks at the front; the perspective view is from the front-right, above
    bk.render_views(os.path.join(ROOT, "build", "case"), views=("back", "right", "top", (0.9, 1.0, 0.7)), label="case")
    bk.save_blend(os.path.join(ROOT, "build", "model.blend"))
