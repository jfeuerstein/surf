"""Surfer v1 (armour segments, superseded by body.py) and the source of the rig for both versions:
joints, bones, rolls, socket_R and the stance solve. body.py imports this module for make_rig() and
apply_stance(); running this file still builds the old armour rider, into build/armour.blend.
    bash $SKILL/scripts/bl.sh build.py [-- neutral]
Builds the parts in a neutral standing pose (where parts.json measures them), checks them, poses the
stance with posing.solve, bakes it into meshes and bones, binds every segment 100 % to its bone, joins
per material and saves build/armour.blend. 'neutral' also renders the neutral-pose sheet."""
import json, math, os
import bpy
from mathutils import Matrix, Vector
import blkit as bk
import posing
from shapes import Frame, Loft, band, between, loft_strip, mirror_y, path_strip, rprof, solid

ROOT = os.path.dirname(os.path.abspath(__file__))
DOC = json.load(open(os.path.join(ROOT, "parts.json")))
SPEC = {p["name"]: p for p in DOC["parts"]}
J = {k: Vector(v) for k, v in DOC["joints_cm"].items() if isinstance(v, list)}
for k in list(J):
    if k.endswith("_L"):
        J[k[:-2] + "_R"] = Vector((J[k].x, -J[k].y, J[k].z))
CM = 0.01
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))

MATS = {}
PIECES = []  # (object, part, bone, material)


def mats():
    # base colour + roughness only (docs/ASSETS.md): no clearcoat or sheen kinds, so the GLB needs no extensions
    look = {"Suit": ("matte_plastic", 0.42), "Accent": ("matte_plastic", 0.4), "Helmet": ("matte_plastic", 0.2),
            "Visor": ("matte_plastic", 0.06), "Glove": ("rubber", 0.78), "Boot": ("matte_plastic", 0.5)}
    for name, (col, _) in DOC["materials"].items():
        kind, rough = look[name]
        MATS[name] = bk.material(name, col, kind, roughness=rough, variation=0)


def add(ob, part, bone, mat, angle=50):
    bk.smooth(ob, angle)
    bk.assign(ob, MATS[mat])
    col = bpy.data.collections.get(part) or bpy.data.collections.new(part)
    if col.name not in bpy.context.scene.collection.children:
        bpy.context.scene.collection.children.link(col)
    for c in list(ob.users_collection):
        c.objects.unlink(ob)
    col.objects.link(ob)
    PIECES.append((ob, part, bone, mat))
    return ob


def ball(name, centre, r, seg=12):
    ob, _ = solid(name, rprof(2 * r, (r, r), (r, r), e0=r, e1=r, nend=3, nmid=0), seg=seg,
                  frame=Frame(Vector(centre) - Z * r, Z))
    return ob


# ------------------------------------------------------------------------------------------- centre parts
HELMET = [(149.0, 10.6, 9.8, 1.4), (150.2, 11.8, 10.6, 1.2), (152.6, 12.9, 11.3, 0.9), (156.0, 13.4, 11.75, 0.7),
          (160.0, 13.6, 11.9, 0.5), (164.0, 13.3, 11.7, 0.3), (167.5, 12.4, 11.0, 0.1), (170.5, 10.6, 9.5, 0.0),
          (172.6, 7.8, 7.0, 0.0), (173.6, 4.6, 4.2, 0.0), (173.97, 1.4, 1.3, 0.0)]


def helmet():
    shell, lf = solid("helmet_shell", HELMET, n=2.15, seg=28)
    add(shell, "helmet", "head", "Helmet")

    def visor_uv(u, s):
        a = -66 + 132 * u
        z0 = 155.0 + 2.6 * (abs(a) / 66) ** 1.5
        z1 = 167.6 - 1.6 * (a / 66) ** 2
        return a, z0 + s * (z1 - z0)
    add(loft_strip("helmet_visor", lf, visor_uv, nu=12, ns=3, d_out=0.55, d_in=0.5, edge=0.45, eu=0.05, es=0.1),
        "helmet", "head", "Visor", angle=40)
    add(loft_strip("helmet_vent", lf, lambda u, s: (-22 + 44 * u, 150.7 + 1.8 * s), nu=6, ns=1, d_out=0.32, d_in=0.45),
        "helmet", "head", "Visor", angle=40)
    # crest: along the front/top/back meridian, from just above the visor to the back of the head
    pts, nrm = [], []
    front = [r for r in lf.rings if r[0] >= 166.0]
    back = [r for r in reversed(lf.rings) if r[0] >= 156.0]
    prof = [(r[3] + r[1], r[0]) for r in front] + [(0.0, 174.0)] + [(r[3] - r[1], r[0]) for r in back]
    for x, z in prof:
        pts.append(Vector((x, 0, z)))
    for i in range(len(pts)):
        a, b = pts[max(i - 1, 0)], pts[min(i + 1, len(pts) - 1)]
        t = (b - a).normalized()
        nrm.append(Vector((t.z, 0, -t.x)))
    add(path_strip("helmet_crest", pts, nrm, Y, 3.2, nu=2, d_out=0.9, d_in=0.5, edge=0.4, eu=0.12, es=0.03),
        "helmet", "head", "Accent", angle=40)
    for sg, tag in ((1, "L"), (-1, "R")):
        pod, _ = solid("helmet_ear_" + tag, rprof(2.0, (3.8, 3.8), (3.6, 3.6), e0=0.3, e1=0.7, nend=(1, 2), nmid=0), seg=16,
                       frame=Frame((-0.5, sg * 11.0, 160.5), Y * sg))
        add(pod, "helmet", "head", "Helmet")
        cap, _ = solid("helmet_earcap_" + tag, rprof(0.7, (2.2, 2.2), (2.0, 2.0), e0=0.1, e1=0.3, nend=1, nmid=0), seg=12,
                       frame=Frame((-0.5, sg * 12.6, 160.5), Y * sg))
        add(cap, "helmet", "head", "Accent")


def neck():
    ob, _ = solid("neck_flex", rprof(10.0, (5.4, 5.8), (5.2, 5.6), e0=0.8, e1=0.8, nend=1, nmid=1), seg=12, frame=Frame((0, 0, 143)))
    add(ob, "neck", "neck", "Glove")


CHEST = [(120.5, 9.0, 13.6, 0.4), (121.6, 10.0, 14.7, 0.4), (126.0, 10.9, 16.1, 0.6), (132.0, 11.5, 17.4, 0.8),
         (138.0, 11.4, 18.0, 0.6), (142.0, 10.6, 17.2, 0.3), (145.0, 9.4, 14.8, 0.0), (146.9, 7.8, 11.0, -0.3),
         (147.7, 6.2, 8.0, -0.4)]


def chest():
    shell, lf = solid("chest_shell", CHEST, n=2.6, seg=24)
    add(shell, "chest", "chest", "Suit")
    for sg, tag in ((1, "L"), (-1, "R")):
        uv = lambda u, s, sg=sg: (sg * (38 * (1 - s) + 2) + (u - 0.5) * 11, 143.0 - 15.0 * s)
        add(loft_strip("chest_chevron_" + tag, lf, uv, nu=2, ns=5, d_out=0.32, d_in=0.45), "chest", "chest", "Accent", angle=40)
    col, _ = solid("chest_collar", rprof(3.4, (7.8, 8.8), (7.0, 8.0), e0=1.0, e1=1.4, nmid=0), n=2.2, seg=20,
                   frame=Frame((-0.4, 0, 145.4)))
    add(col, "chest", "chest", "Accent")
    pack, plf = solid("chest_backunit", rprof(17.0, (2.4, 7.4), (2.2, 6.6), e0=1.4, e1=1.6, nmid=1), n=4.0, seg=16,
                      frame=Frame((-10.9, 0, 124.5)))
    add(pack, "chest", "chest", "Suit")
    add(loft_strip("chest_backstripe", plf, lambda u, s: (180 + (u - 0.5) * 14, 3.0 + 11.0 * s), nu=2, ns=3,
                   d_out=0.3, d_in=0.4), "chest", "chest", "Accent", angle=40)


def abdomen():
    core, _ = solid("abdomen_core", rprof(23.0, (8.0, 12.0), (8.2, 12.4), e0=1.5, e1=1.5, nend=1, nmid=1), n=2.4, seg=16,
                    frame=Frame((-0.3, 0, 101.0)))
    add(core, "abdomen", "spine", "Glove")
    b1, _ = solid("abdomen_band1", rprof(6.6, (9.3, 13.7), (9.6, 14.0), e0=1.2, e1=1.2, nmid=0), n=2.6, seg=20,
                  frame=Frame((0.2, 0, 105.0)))
    add(b1, "abdomen", "spine", "Suit")
    b2, _ = solid("abdomen_band2", rprof(7.4, (9.8, 14.2), (10.2, 14.6), e0=1.2, e1=1.2, nmid=0), n=2.6, seg=20,
                  frame=Frame((0.3, 0, 112.2)))
    add(b2, "abdomen", "spine", "Suit")


PELVIS = [(84.5, 6.0, 9.0, 0.3), (85.8, 8.0, 12.6, 0.3), (88.5, 9.4, 15.0, 0.3), (93.5, 10.0, 16.2, 0.3),
          (98.5, 9.8, 15.6, 0.3), (102.6, 9.5, 14.9, 0.3), (104.0, 8.4, 13.4, 0.3)]


def pelvis():
    shell, lf = solid("pelvis_shell", PELVIS, n=2.5, seg=20)
    add(shell, "pelvis", "hips", "Suit")
    add(band("pelvis_belt", lf, 99.2, 102.4, d_out=0.4, d_in=0.4, seg=20), "pelvis", "hips", "Accent", angle=40)


# ------------------------------------------------------------------------------------------- left limbs
def upperarm():
    S, E = J["shoulder_L"], J["elbow_L"]
    fr, L = between(S, E)
    u = fr.z
    add(ball("upperarm_L_ball", S, 4.6, seg=10), "upperarm_L", "upperarm_L", "Glove")
    pod, plf = solid("upperarm_L_pod", rprof(24.5, (4.5, 4.7), (3.9, 4.0), e0=1.6, e1=1.6, bulge=(0.35, 0.35), nend=(1, 2), nmid=2),
                     n=2.2, seg=14, frame=Frame(S + u * 2.0, u))
    add(pod, "upperarm_L", "upperarm_L", "Suit")
    pa, palf = solid("upperarm_L_pauldron", rprof(14.3, (6.2, 6.6), (5.6, 5.9), e0=5.4, e1=0.9, nend=(3, 2), nmid=1),
                     n=2.3, seg=14, frame=Frame(S - u * 4.8 + Y * 0.8, u))
    add(pa, "upperarm_L", "upperarm_L", "Suit")
    add(band("upperarm_L_rim", palf, 10.6, 12.6, d_out=0.3, d_in=0.4, seg=14), "upperarm_L", "upperarm_L", "Accent", angle=40)
    add(loft_strip("upperarm_L_stripe", plf, lambda uu, s: (-90 + (uu - 0.5) * 22, 9.0 + 13.0 * s), nu=2, ns=4,
                   d_out=0.32, d_in=0.4), "upperarm_L", "upperarm_L", "Accent", angle=40)


def forearm():
    E, W = J["elbow_L"], J["wrist_L"]
    fr, L = between(E, W)
    u = fr.z
    add(ball("forearm_L_ball", E, 4.0, seg=10), "forearm_L", "forearm_L", "Glove")
    cap, _ = solid("forearm_L_elbowcap", rprof(6.4, (1.5, 3.0), (1.3, 2.7), e0=1.2, e1=1.2, nmid=0), n=3.0, seg=12,
                   frame=Frame(E - X * 3.3 - u * 3.0, u))
    add(cap, "forearm_L", "forearm_L", "Accent")
    br, blf = solid("forearm_L_bracer", rprof(20.2, (4.0, 4.3), (3.1, 3.3), e0=1.4, e1=1.2, bulge=(0.5, 0.5), bpow=0.6, nmid=2),
                    n=2.2, seg=14, frame=Frame(E + u * 2.4, u))
    add(br, "forearm_L", "forearm_L", "Suit")
    add(band("forearm_L_band", blf, 15.8, 17.8, d_out=0.3, d_in=0.4, seg=14), "forearm_L", "forearm_L", "Accent", angle=40)
    fl, _ = solid("forearm_L_wrist", rprof(5.5, (2.7, 3.0), (2.6, 2.9), e0=0.6, e1=0.6, nend=1, nmid=0), seg=10,
                  frame=Frame(E + u * 21.0, u))
    add(fl, "forearm_L", "forearm_L", "Glove")


def hand_axes(side=1):
    W, Hn = J["wrist_L"], J["hand_end_L"]
    a = (Hn - W).normalized()
    t = X.copy()
    b = t.cross(a)
    return W, a, t, b


def glove():
    W, a, t, b = hand_axes()
    P = lambda tt, aa, bb: W + t * tt + a * aa + b * bb
    cuff, _ = solid("glove_L_cuff", rprof(4.4, (3.9, 3.4), (4.2, 3.7), e0=0.7, e1=0.9, nmid=0), n=2.4, seg=12,
                    frame=Frame(P(0, -2.0, 0), a, t))
    add(cuff, "glove_L", "hand_L", "Glove")
    body, _ = solid("glove_L_back", rprof(6.0, (4.0, 2.4), (4.1, 2.5), e0=1.2, e1=1.2, nend=(1, 2), nmid=0), n=3.0, seg=12,
                    frame=Frame(P(0, 1.6, 0.5), a, t))
    add(body, "glove_L", "hand_L", "Glove")
    roll, _ = solid("glove_L_fingers", rprof(8.4, (2.3, 3.3), (2.3, 3.3), e0=1.1, e1=1.1, nmid=1), n=2.4, seg=12,
                    frame=Frame(P(-4.2, 7.6, -0.9), t, a))
    add(roll, "glove_L", "hand_L", "Glove")
    kn, _ = solid("glove_L_knuckle", rprof(7.6, (1.7, 0.6), (1.7, 0.6), e0=0.45, e1=0.45, nmid=0), n=3.0, seg=12,
                  frame=Frame(P(-3.8, 6.4, 3.2), t, a))
    add(kn, "glove_L", "hand_L", "Accent")
    fr, L = between(P(3.6, 2.6, -1.2), P(0.8, 6.9, -4.4), b)
    th, _ = solid("glove_L_thumb", rprof(L, (1.3, 1.3), (1.2, 1.2), e0=1.25, e1=1.15, nend=2, nmid=1), seg=8, frame=fr)
    add(th, "glove_L", "hand_L", "Glove")


def socket_point():
    """Palm centre and axes of the RIGHT fist in the neutral pose (mirror of the left hand)."""
    W, a, t, b = hand_axes()
    p = W + a * 6.6 + b * (-1.6)
    m = lambda v: Vector((v.x, -v.y, v.z))
    return m(p), m(t), m(b)  # position, thumb direction, back-of-hand direction


def thigh():
    H, K = J["hip_L"], J["knee_L"]
    fr, L = between(H, K)
    u = fr.z
    pod, lf = solid("thigh_L_pod", rprof(34.5, (7.6, 7.4), (5.4, 5.2), e0=2.0, e1=1.8, bulge=(0.6, 0.6), bpow=0.8, nend=(1, 2), nmid=3),
                    n=2.3, seg=14, frame=Frame(H + u * 3.0, u))
    add(pod, "thigh_L", "thigh_L", "Suit")
    add(loft_strip("thigh_L_plate", lf, lambda uu, s: (-36 + 72 * uu, 9.0 + 20.0 * s), nu=4, ns=4, d_out=0.45, d_in=0.5),
        "thigh_L", "thigh_L", "Suit", angle=40)
    add(loft_strip("thigh_L_stripe", lf, lambda uu, s: (-90 + (uu - 0.5) * 18, 3.5 + 27.0 * s), nu=2, ns=5, d_out=0.34, d_in=0.4),
        "thigh_L", "thigh_L", "Accent", angle=40)


def shin():
    K, A = J["knee_L"], J["ankle_L"]
    fr, L = between(K, A)
    u = fr.z
    add(ball("shin_L_ball", K, 5.3, seg=12), "shin_L", "shin_L", "Glove")
    pad, _ = solid("shin_L_kneepad", rprof(11.6, (2.1, 4.6), (1.9, 4.2), e0=1.5, e1=1.5, nmid=1), n=2.8, seg=14,
                   frame=Frame(K + X * 4.4 - u * 6.0, u))
    add(pad, "shin_L", "shin_L", "Accent")
    pod, lf = solid("shin_L_pod", rprof(32.0, (5.3, 5.0), (4.0, 3.8), e0=1.6, e1=1.6, bulge=(0.5, 0.3), bpow=0.7,
                                        shift=(-0.5, 0.0), nend=(2, 1), nmid=3), n=2.3, seg=14, frame=Frame(K + u * 3.5, u))
    add(pod, "shin_L", "shin_L", "Suit")
    add(loft_strip("shin_L_guard", lf, lambda uu, s: (-40 + 80 * uu, 6.0 + 21.0 * s), nu=4, ns=4, d_out=0.42, d_in=0.5),
        "shin_L", "shin_L", "Suit", angle=40)
    add(loft_strip("shin_L_stripe", lf, lambda uu, s: ((uu - 0.5) * 10, 8.0 + 17.0 * s), nu=1, ns=3, d_out=0.78, d_in=0.2),
        "shin_L", "shin_L", "Accent", angle=40)


BOOT = [(0.0, 3.4, 3.2, 5.8), (0.6, 4.6, 4.4, 5.8), (2.0, 5.6, 5.1, 5.8), (7.5, 5.9, 5.3, 6.0), (12.0, 5.0, 5.4, 5.1),
        (17.0, 3.9, 5.2, 4.0), (22.0, 3.1, 4.8, 3.2), (25.6, 2.6, 4.0, 2.8), (27.6, 1.9, 2.7, 2.6), (28.3, 0.9, 1.3, 2.6)]
SOLE = [(0.0, 0.7, 4.4, 1.1), (0.5, 1.0, 5.3, 1.1), (1.5, 1.1, 5.7, 1.1), (14.0, 1.1, 5.6, 1.1), (24.0, 1.1, 5.2, 1.2),
        (27.4, 1.0, 4.3, 1.5), (28.4, 0.8, 3.2, 1.9), (28.8, 0.5, 2.0, 2.1)]


def boot():
    A = J["ankle_L"]
    body, lf = solid("boot_L_shell", BOOT, n=3.0, seg=16, frame=Frame((-7.8, A.y, 0), X, Z))
    add(body, "boot_L", "foot_L", "Boot")
    sole, _ = solid("boot_L_sole", SOLE, n=4.0, seg=16, frame=Frame((-8.0, A.y, 0), X, Z))
    add(sole, "boot_L", "foot_L", "Boot")
    cuff, clf = solid("boot_L_cuff", rprof(9.5, (5.0, 4.8), (4.7, 4.6), e0=1.0, e1=1.1, nend=(1, 2), nmid=1), n=2.4, seg=14,
                      frame=Frame((-1.0, A.y, 7.0)))
    add(cuff, "boot_L", "foot_L", "Boot")
    add(band("boot_L_cuffband", clf, 6.2, 7.9, d_out=0.3, d_in=0.4, seg=14), "boot_L", "foot_L", "Accent", angle=40)
    add(loft_strip("boot_L_strap", lf, lambda uu, s: (-112 + 224 * uu, 10.0 + 3.2 * s), nu=7, ns=1, d_out=0.35, d_in=0.5, eu=0.03, es=0.15),
        "boot_L", "foot_L", "Accent", angle=40)


def mirror_left():
    for ob, part, bone, mat in list(PIECES):
        if part.endswith("_L"):
            o2 = mirror_y(ob, ob.name.replace("_L", "_R", 1))
            add(o2, part[:-2] + "_R", bone[:-2] + "_R", mat)


# ------------------------------------------------------------------------------------------- rig
BONES = [("root", "root", None, None), ("hips", "pelvis", "spine", "root"), ("spine", "spine", "chest", "hips"),
         ("chest", "chest", "neck", "spine"), ("neck", "neck", "head", "chest"), ("head", "head", "head_top", "neck")]
for s in "LR":
    BONES += [("upperarm_" + s, "shoulder_" + s, "elbow_" + s, "chest"), ("forearm_" + s, "elbow_" + s, "wrist_" + s, "upperarm_" + s),
              ("hand_" + s, "wrist_" + s, "hand_end_" + s, "forearm_" + s), ("thigh_" + s, "hip_" + s, "knee_" + s, "hips"),
              ("shin_" + s, "knee_" + s, "ankle_" + s, "thigh_" + s), ("foot_" + s, "ankle_" + s, "toe_" + s, "shin_" + s)]


def make_rig():
    ad = bpy.data.armatures.new("surfer_rig")
    arm = bpy.data.objects.new("surfer_rig", ad)
    bpy.context.scene.collection.objects.link(arm)
    bk.select([arm], arm)
    bpy.ops.object.mode_set(mode="EDIT")
    eb = ad.edit_bones
    for name, h, t, parent in BONES:
        b = eb.new(name)
        b.head = J[h] * CM
        b.tail = (J[t] if t else J[h] + Vector((0, 0, 15))) * CM
        b.align_roll(Z if name.startswith("foot") else X)
        if parent:
            b.parent = eb[parent]
    p, thumb, back = socket_point()
    sb = eb.new("socket_R")
    sb.head, sb.tail = p * CM, (p + thumb * 4.0) * CM
    sb.align_roll(back)
    sb.parent = eb["hand_R"]
    for b in eb:
        b.use_connect = False
        b.use_deform = b.name != "socket_R"
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm


def stance_pose(sk):
    """Neutral -> riding stance. Feet are placed so the boot centres sit at (0, +-25) cm."""
    feet = {}
    for s, sg, yaw in (("L", 1, 14.0), ("R", -1, 2.0)):
        A = J["ankle_" + s]
        rz = Matrix.Rotation(math.radians(yaw), 3, "Z")
        pts = [rz @ (ob.matrix_world @ v.co / CM - A) for ob, part, _, _ in PIECES if part == "boot_" + s
               for v in ob.data.vertices]              # the yawed boot around its ankle, cm
        c_off = Vector([(min(p[i] for p in pts) + max(p[i] for p in pts)) / 2 for i in range(2)] + [0.0])
        target = Vector((0, sg * 25.0, A.z)) - c_off   # world-axis bbox centre of each boot lands on (0, +-25)
        feet[s] = (Matrix.Translation(target * CM) @ rz.to_4x4() @ Matrix.Translation(-A * CM))
    return {
        "hips_t": (-4.0, 0.0, -14.0),
        "rot": {"hips": (0, 10, 8), "spine": (0, 6, 0), "chest": (0, 4, 10), "neck": (0, -5, 8), "head": (0, -9, 9),
                "upperarm_L": (66, -12, 0), "forearm_L": (0, -34, 0),
                "upperarm_R": (-60, -8, 0), "forearm_R": (0, -30, 0)},
        "feet": feet,
        "poles": {"L": (1.0, -0.25, 0.0), "R": (1.0, 0.35, 0.0)},
    }


def apply_stance(arm):
    sk = posing.Skel(arm)
    warn = []
    G = posing.solve(sk, stance_pose(sk), warn)
    for w in warn:
        bk.log("WARNING stance: " + w)
    for ob, part, bone, mat in PIECES:
        ob.data.transform(G[bone])
        ob.data.update()
    bk.select([arm], arm)
    bpy.ops.object.mode_set(mode="EDIT")
    for b in arm.data.edit_bones:
        L = b.length
        b.matrix = G[b.name] @ sk.mat[b.name]
        b.length = L
    bpy.ops.object.mode_set(mode="OBJECT")
    return G


def bind_and_join(arm):
    by_mat = {}
    for ob, part, bone, mat in PIECES:
        bk.attach_rigid(ob, arm, bone)
        by_mat.setdefault(mat, []).append(ob)
    out = []
    for mat in ("Suit", "Accent", "Helmet", "Visor", "Glove", "Boot"):
        objs = by_mat[mat]
        for o in objs:  # into the scene collection, out of the per-part collections
            for c in list(o.users_collection):
                c.objects.unlink(o)
            bpy.context.scene.collection.objects.link(o)
        j = bk.join(objs, "surfer_" + mat.lower())
        j.data.name = "surfer_" + mat.lower()
        mods = [m for m in j.modifiers if m.type == "ARMATURE"]
        for m in mods[1:]:
            j.modifiers.remove(m)
        assert mods and mods[0].object == arm
        out.append(j)
    for c in list(bpy.data.collections):
        if not c.all_objects:
            bpy.data.collections.remove(c)
    return out


def check_weights(meshes, arm):
    bad = 0
    for o in meshes:
        names = {g.index: g.name for g in o.vertex_groups}
        for v in o.data.vertices:
            ws = [g for g in v.groups if g.weight > 0]
            if len(ws) != 1 or abs(ws[0].weight - 1.0) > 1e-6 or names[ws[0].group] not in arm.data.bones:
                bad += 1
    bk.log("weights: %d vertices not 100 %% on one bone" % bad)
    assert bad == 0


def build_parts():
    mats()
    helmet(); neck(); chest(); abdomen(); pelvis()
    upperarm(); forearm(); glove(); thigh(); shin(); boot()
    mirror_left()


if __name__ == "__main__":
    bk.reset()
    build_parts()
    bk.log("pieces: %d, tris %d" % (len(PIECES), bk.tri_count([p[0] for p in PIECES])))
    res = bk.check_assembly(DOC, path=os.path.join(ROOT, "build", "assembly.json"))
    if "neutral" in bk.args():
        bk.render_views(os.path.join(ROOT, "build", "neutral"), views=("front", "right", "three_quarter"), size=480,
                        samples=12, label="neutral")
    arm = make_rig()
    apply_stance(arm)
    meshes = bind_and_join(arm)
    check_weights(meshes, arm)
    lo, hi = bk.bounds(meshes)
    bk.log("stance: overall %s cm, lowest z %.2f cm" % ([round((hi[i] - lo[i]) * 100, 1) for i in range(3)], lo.z * 100))
    bk.report(limit=12)
    bk.report_rig(arm)
    bk.save_blend(os.path.join(ROOT, "build", "armour.blend"))
    if "sheet" in bk.args():
        bk.render_views(os.path.join(ROOT, "build", "surfer_v1"), size=640, samples=16, label="surfer v1")
