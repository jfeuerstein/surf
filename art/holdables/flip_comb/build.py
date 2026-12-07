"""Flip comb holdable: every part, the pivot rig, checks and the sheet. Saves build/model.blend.
    bash $SKILL/scripts/bl.sh build.py
Rest pose is open (comb up). The rig: grip (held) -> blade (pivot) -> bite (pivot).
Parts are checked against parts.json with the handle bottoms on z = 0, then everything is shifted so the
grip bone head is the origin (contract), and saved."""
import json, math, os, sys
import bpy
import blkit as bk

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import holdkit as hk  # noqa: E402

ROOT = os.path.dirname(os.path.abspath(__file__))
DOC = json.load(open(os.path.join(ROOT, "parts.json")))
SPEC = {p["name"]: p for p in DOC["parts"]}
CM = bk.CM
PZ = 12.4  # pivot height, cm


def mat(name):
    s = SPEC[name]
    rough = {"Handle": 0.28, "Blade": 0.14, "Accent": 0.18, "Hardware": 0.22}[s["material_name"]]
    return bk.material(s["material_name"], s["color"], s["material"], roughness=rough)


def handle_outline():
    L, r, n = 13.0, 0.75, 48
    hw = lambda z: 0.75 - 0.07 * math.sin(math.pi * (z - r) / (L - 2 * r))
    pts = [(hw(r + (L - 2 * r) * i / n), r + (L - 2 * r) * i / n) for i in range(n + 1)]
    pts += [(r * math.cos(math.pi * i / 24), L - r + r * math.sin(math.pi * i / 24)) for i in range(1, 24)]
    pts += [(-hw(r + (L - 2 * r) * i / n), r + (L - 2 * r) * i / n) for i in range(n, -1, -1)]
    pts += [(r * math.cos(math.pi + math.pi * i / 24), r + r * math.sin(math.pi + math.pi * i / 24)) for i in range(1, 24)]
    return [(x * CM, z * CM) for x, z in pts]


def vpill(w, l, seg=12):
    """Vertical pill outline (cm in, metres out), centred on 0."""
    r, h = w / 2, l / 2 - w / 2
    pts = [(r * math.cos(math.pi * i / seg), h + r * math.sin(math.pi * i / seg)) for i in range(seg + 1)]
    pts += [(r * math.cos(math.pi + math.pi * i / seg), -h + r * math.sin(math.pi + math.pi * i / seg)) for i in range(seg + 1)]
    return [(x * CM, z * CM) for x, z in pts]


def handle(name):
    s = SPEC[name]
    y = s["position_cm"][1]
    ob = bk.extrude_outline(name, handle_outline(), 0.36 * CM, plane="XZ", base=(0, y * CM, 0))
    for zc in (4.2, 8.5):
        cut = bk.extrude_outline(name + "_slot", vpill(0.46, 3.4), 0.8 * CM, plane="XZ", base=(0, y * CM, (zc - 1.7) * CM))
        bk.boolean(ob, cut)
    bk.bevel(ob, 0.45 * bk.MM, segments=2)
    bk.assign(ob, mat(name))
    return ob


def comb_outline():
    R, tip, root = 0.85, 0.85, -0.22
    P = [(R * math.cos(math.pi + math.pi * i / 32), R * math.sin(math.pi + math.pi * i / 32)) for i in range(33)]
    g0, pitch, gt, gr = 1.3, 0.30, 0.13, 0.08
    while g0 + pitch <= 9.35:
        P += [(tip - 0.03, g0), (root, g0 + (gt - gr) / 2), (root, g0 + (gt + gr) / 2), (tip - 0.03, g0 + gt),
              (tip, g0 + gt + 0.04), (tip, g0 + pitch - 0.04)]
        g0 += pitch
    P.append((tip, 9.6))
    for i in range(1, 13):  # curved tip toward the spine
        t = i / 12
        P.append(((1 - t) ** 2 * tip + 2 * (1 - t) * t * 0.55 + t * t * -0.5, (1 - t) ** 2 * 9.6 + 2 * (1 - t) * t * 10.12 + t * t * 10.1))
    for i in range(1, 9):  # rounded spine corner
        a = math.pi / 2 + (math.pi / 2) * i / 8
        P.append((-0.5 + 0.35 * math.cos(a), 9.75 + 0.35 * math.sin(a)))
    return [(x * CM, z * CM) for x, z in P]


def comb():
    s = SPEC["comb"]
    ob = bk.extrude_outline("comb", comb_outline(), 0.24 * CM, plane="XZ", base=(0, 0, s["position_cm"][2] * CM))
    bk.bevel(ob, 0.22 * bk.MM, segments=2)
    bk.assign(ob, mat("comb"))
    return ob


def disc_y(name, r, t, y, z, seg=48):
    ob = bk.cylinder(name, r * CM, t * CM, base=(0, 0, 0), axis="Y")
    bk.apply_transforms(ob)
    bk.origin_to_base(ob)
    ob.location = (0, y * CM, (z - r) * CM)
    return ob


def star(n=6, ro=0.13, ri=0.07):
    return [((ro if i % 2 == 0 else ri) * math.cos(math.pi * i / n) * CM, (ro if i % 2 == 0 else ri) * math.sin(math.pi * i / n) * CM) for i in range(2 * n)]


def screw(name, side):
    ob = disc_y(name, 0.33, 0.14, side * 0.59, PZ)
    bk.bevel(ob, 0.35 * bk.MM, segments=2)
    bk.apply_modifiers(ob)
    cut = bk.extrude_outline(name + "_recess", star(), 0.12 * CM, plane="XZ", base=(0, side * 0.66 * CM, (PZ - 0.13) * CM))
    bk.boolean(ob, cut)
    bk.assign(ob, mat(name))
    return ob


def latch():
    s = SPEC["latch"]
    ob = bk.extrude_outline("latch", bk.rounded_rect(1.2 * CM, 0.34 * CM, 0.15 * CM), 0.12 * CM, plane="XZ", base=(0, 0.58 * CM, 0.35 * CM))
    bk.bevel(ob, 0.25 * bk.MM, segments=2)
    bk.assign(ob, mat("latch"))
    return ob


def rig(parts):
    arm_data = bpy.data.armatures.new("flip_comb_rig")
    arm = bpy.data.objects.new("flip_comb_rig", arm_data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm_data.edit_bones
    grip = eb.new("grip"); grip.head, grip.tail = (0, 0, 6.5 * CM), (0, 0, 8.5 * CM)
    blade = eb.new("blade"); blade.head, blade.tail = (0, 0, PZ * CM), (0, 0, (PZ + 2) * CM); blade.parent = grip
    bite = eb.new("bite"); bite.head, bite.tail = (0, 0, PZ * CM), (0, 0, (PZ + 1.5) * CM); bite.parent = blade
    for b in (grip, blade, bite):
        b.roll = 0
    bpy.ops.object.mode_set(mode="OBJECT")
    bones = {"handle_safe": "grip", "washer_safe": "grip", "screw_safe": "grip", "spacer": "grip",
             "comb": "blade", "washer_bite": "blade",
             "handle_bite": "bite", "screw_bite": "bite", "latch": "bite"}
    for name, ob in parts.items():
        bk.apply_modifiers(ob)
        bk.smooth(ob, 35)
        bk.flat_faces(ob)
        bk.apply_modifiers(ob)
        bk.attach_rigid(ob, arm, bones[name])
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"
    return arm


if __name__ == "__main__":
    bk.reset()
    parts = {"handle_safe": handle("handle_safe"), "handle_bite": handle("handle_bite"), "comb": comb()}
    for n, side in (("washer_safe", -1), ("washer_bite", 1)):
        w = disc_y(n, 0.55, 0.04, side * 0.14, PZ); bk.bevel(w, 0.1 * bk.MM); bk.assign(w, mat(n)); parts[n] = w
    parts["screw_safe"], parts["screw_bite"] = screw("screw_safe", -1), screw("screw_bite", 1)
    sp = disc_y("spacer", 0.22, 0.32, 0, 0.7); bk.bevel(sp, 0.3 * bk.MM); bk.assign(sp, mat("spacer")); parts["spacer"] = sp
    parts["latch"] = latch()
    arm = rig(parts)
    bk.report()
    bk.check_assembly(DOC)
    bk.render_views(os.path.join(ROOT, "build", "flip_comb"), label="flip_comb")
    hk.reorigin(arm, "grip")  # contract: origin = grip bone head
    bk.save_blend(os.path.join(ROOT, "build", "model.blend"))
