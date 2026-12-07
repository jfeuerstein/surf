"""Key: wave-crest bow, collar, toothed blade. Parts built separately for the check and the sheet, then
joined into the one mesh `key` (materials Key, Accent) with its origin at the blade tip. Saves build/model.blend.
    bash $SKILL/scripts/bl.sh build.py
Blade along +Y, tip at the origin, flat in YZ, teeth down."""
import json, math, os
import bmesh
import bpy
import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
DOC = json.load(open(os.path.join(ROOT, "parts.json")))
SPEC = {p["name"]: p for p in DOC["parts"]}
CM = bk.CM
MATS = {}


def mat(part):
    name = SPEC[part]["material_name"]
    if name not in MATS:
        s = SPEC[part]
        if name == "Key":
            MATS[name] = bk.material(name, s["color"], "polished_metal", roughness=0.22, variation=0)
        else:
            MATS[name] = bk.material(name, s["color"], "matte_plastic", roughness=0.35, variation=0)
    return MATS[name]


def prism_x(name, pts_cm, thick_cm):
    """Outline (y, z) in cm, extruded along x, centred on x = 0, absolute coordinates."""
    bm = bmesh.new()
    vs = [bm.verts.new((-thick_cm / 2 * CM, a * CM, b * CM)) for a, b in pts_cm]
    f = bm.faces.new(vs)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=(thick_cm * CM, 0, 0), verts=[g for g in r["geom"] if isinstance(g, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bk.new_object(name, bm)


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


# the same breaking-wave crest as the case emblem (unit box 1 x 0.8, curl to +u)
WAVE = [(1.00, 0.00), (0.86, 0.06), (0.74, 0.18), (0.68, 0.34), (0.70, 0.50), (0.79, 0.58), (0.88, 0.56),
        (0.95, 0.46), (1.00, 0.58), (0.94, 0.72), (0.80, 0.80), (0.60, 0.80), (0.44, 0.72), (0.33, 0.56),
        (0.24, 0.38), (0.13, 0.26), (0.02, 0.20), (0.00, 0.10), (0.00, 0.00)]
WAVE_H = 0.80


def blade():
    pts = [(0, 0.35), (-0.45, 0.8), (-6.9, 0.8), (-6.9, -0.8), (-4.45, -0.8), (-4.2, -1.45), (-3.4, -1.45),
           (-3.15, -0.95), (-2.95, -1.38), (-2.35, -1.38), (-2.1, -0.95), (-1.9, -1.45), (-1.3, -1.45),
           (-1.1, -0.8), (-0.45, -0.8), (0, -0.35)]
    ob = prism_x("blade", pts, 0.45)
    bk.bevel(ob, 0.05 * CM, segments=1)
    bk.apply_modifiers(ob)
    bk.assign(ob, mat("blade"))
    return ob


def groove():
    ob = bk.box("groove", (0.53 * CM, 5.0 * CM, 0.4 * CM), (0, -3.7 * CM, 0.05 * CM))
    bk.bevel(ob, 0.04 * CM, segments=1)
    bk.apply_modifiers(ob)
    bk.assign(ob, mat("groove"))
    return ob


def collar():
    pts = [(-7.05 * CM + u, -0.2 * CM + v) for u, v in bk.rounded_rect(0.9 * CM, 3.8 * CM, 0.3 * CM, 3)]
    ob = prism_x("collar", [(u / CM, v / CM) for u, v in pts], 1.1)
    bk.bevel(ob, 0.12 * CM, segments=2)
    bk.apply_modifiers(ob)
    bk.assign(ob, mat("collar"))
    return ob


def bow():
    W, H = 6.2, 5.6
    y0, z0 = -13.1, -2.0
    pts = [(y0 + u * W, z0 + v * H / WAVE_H) for u, v in catmull(WAVE, 4)]
    ob = prism_x("bow", pts, 0.8)
    bk.bevel(ob, 0.12 * CM, segments=2)
    bk.apply_modifiers(ob)
    bk.assign(ob, mat("bow"))
    return ob


def gem():
    ob = bk.cylinder("gem", 0.55 * CM, 1.0 * CM, base=(0, -11.6 * CM, -1.25 * CM), segments=16, axis="X")
    bk.bevel(ob, 0.08 * CM, segments=1)
    bk.apply_modifiers(ob)
    bk.assign(ob, mat("gem"))
    return ob


if __name__ == "__main__":
    bk.reset()
    parts = {"blade": blade(), "groove": groove(), "collar": collar(), "bow": bow(), "gem": gem()}
    bk.report()
    bk.check_assembly(DOC, ground=False, path=os.path.join(ROOT, "build", "assembly.json"))
    views = ("right", "top", "back", (1.0, 0.7, 0.5))
    bk.render_views(os.path.join(ROOT, "build", "parts"), views=views, label="key parts")
    key = bk.join([parts["blade"], parts["groove"], parts["collar"], parts["bow"], parts["gem"]])
    key.name = key.data.name = "key"
    bk.apply_transforms(key, location=True)   # origin stays at the blade tip (0, 0, 0)
    key.modifiers.clear()
    bk.report()
    bk.save_blend(os.path.join(ROOT, "build", "model.blend"))
