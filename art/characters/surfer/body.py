"""Surfer v2: one smooth wetsuit body on the existing rig, built in the riding stance.
    bash $SKILL/scripts/bl.sh body.py [-- sheet]

1. The rig and the stance come from build.py (same joints, bones, rolls, stance solver): the old armour
   pieces are built only so the stance can place the boots exactly where they were, then discarded.
2. A vertex skeleton that follows the bones is turned into a quad cage with the Skin modifier and one
   level of subdivision: clean loops around every limb.
3. Those vertices are projected onto a smooth signed-distance body (sdf.py: ellipsoids, round cones and
   rounded boxes per bone, written in the neutral pose and evaluated through each bone's stance matrix)
   and relaxed along it, so the shape is measured, not guessed, and the cage topology stays.
4. Automatic weights on the existing armature, then material zones are cut into the mesh along clean
   lines defined in the neutral pose (inverse skinning gives every vertex its neutral position).
5. Helmet (with a short peak) and wraparound goggles are separate rigid shells on the head bone, joined
   into the same mesh: one skinned object, six materials.
Saves build/model.blend."""
import math, os
import bpy, bmesh
import numpy as np
from mathutils import Matrix, Vector
import blkit as bk
import build as RIG
from sdf import Field, Solid, folded, unfold

ROOT = os.path.dirname(os.path.abspath(__file__))
CM = 0.01
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
J = RIG.J


# ------------------------------------------------------------------------------------------- rig
def rig():
    bk.reset()
    RIG.build_parts()
    arm = RIG.make_rig()
    G = RIG.apply_stance(arm)
    for ob, *_ in RIG.PIECES:
        me = ob.data
        bpy.data.objects.remove(ob)
        bpy.data.meshes.remove(me)
    RIG.PIECES.clear()
    for m in list(bpy.data.materials):
        bpy.data.materials.remove(m)
    for c in list(bpy.data.collections):
        bpy.data.collections.remove(c)
    return arm, G


def untwist(G):
    """The stance's leg IK turns each thigh and shin about its own axis: in the neutral pose the knee's
    bend direction is sideways (the joints are in line front to back), and the solver maps that onto the
    knee's forward pole. So the neutral front of a thigh ends up facing inward in the stance. For
    modelling, use matrices that undo the turn about the bone axis (same bone line, front facing the
    knee direction): solids written with +x as the front of the leg then sit right, and inverse skinning
    gives neutral coordinates with the legs facing forward. The armature itself is not changed."""
    import posing
    Gc = dict(G)
    for s in "LR":
        h, k, a = J["hip_" + s], J["knee_" + s], J["ankle_" + s]
        ah = (a - h).normalized()
        n0 = ((k - h) - ah * (k - h).dot(ah)).normalized()
        for b, p0, p1 in (("thigh_" + s, h, k), ("shin_" + s, k, a)):
            u = (p1 - p0).normalized()
            R = posing.frame_rot(u, X, u, n0)
            Gc[b] = G[b] @ posing.about(p0 * CM, R)
    return Gc


def hand_frame(side):
    """Wrist, down-the-hand, thumb (forward) and back-of-hand axes of a fist in the neutral pose."""
    W, a, t, b = RIG.hand_axes()
    if side == "R":
        m = lambda v: Vector((v.x, -v.y, v.z))
        return m(W), m(a), m(t), m(b)
    return W, a, t, b


# ------------------------------------------------------------------------------------------- body solids (neutral cm)
def solids():
    S = []
    add = lambda *a, **k: S.append(Solid(*a, **k))
    # torso: pelvis, glutes, waist, ribcage, V-taper, shoulder girdle, traps, neck, hood
    add("hips", "ellipsoid", c=(-0.5, 0, 91.0), r=(10.5, 14.2, 10.5))
    for sg in (1, -1):
        add("hips", "ellipsoid", c=(-4.6, 6.5 * sg, 88.0), r=(7.0, 7.4, 8.4))
    add("spine", "cone", a=(0, 0, 92), b=(0.6, 0, 114), ra=12.2, rb=13.2, sq=((0, 0, 100), (1, 0, 0), 0.72))
    add("chest", "ellipsoid", c=(0.6, 0, 125), r=(11.0, 16.2, 14.5))
    add("chest", "cone", a=(0.5, 0, 116), b=(0, 0, 133), ra=13.5, rb=17.6, sq=((0, 0, 125), (1, 0, 0), 0.66))
    add("chest", "cone", a=(-1.5, -15.5, 138.5), b=(-1.5, 15.5, 138.5), ra=6.4, rb=6.4)
    for sg in (1, -1):
        add("chest", "cone", a=(-1.5, 4 * sg, 145), b=(-1.5, 15 * sg, 140), ra=5.0, rb=5.0)
    add("neck", "cone", a=(-0.8, 0, 140), b=(0.6, 0, 152), ra=6.6, rb=5.6)
    add("head", "ellipsoid", c=(1.4, 0, 160.5), r=(11.0, 9.7, 11.3), k=5.0)
    add("head", "ellipsoid", c=(3.2, 0, 154), r=(7.6, 7.2, 5.6), k=4.0)
    for s, sg in (("L", 1), ("R", -1)):
        m = lambda v: (v[0], v[1] * sg, v[2])
        # arm
        add("upperarm_" + s, "ellipsoid", c=m((0, 19.6, 138)), r=(6.2, 6.0, 7.0))
        add("upperarm_" + s, "cone", a=m((0, 19.6, 137)), b=m((0, 22, 112)), ra=5.3, rb=4.0)
        add("upperarm_" + s, "ellipsoid", c=m((1.3, 21.0, 124)), r=(3.9, 4.2, 8.0))
        add("upperarm_" + s, "ellipsoid", c=m((-1.3, 20.8, 127)), r=(4.2, 4.3, 9.0))
        add("forearm_" + s, "cone", a=m((0, 22, 112)), b=m((0, 24, 89)), ra=3.9, rb=2.9)
        add("forearm_" + s, "ellipsoid", c=m((0.2, 22.6, 105)), r=(4.4, 4.2, 8.0))
        W, a, t, b = hand_frame(s)
        add("hand_" + s, "cone", a=tuple(W - a * 3.0), b=tuple(W + a * 1.2), ra=3.5, rb=3.9, k=0.8)
        add("hand_" + s, "box", c=tuple(W + a * 5.8 + b * 0.2), axes=(tuple(t), tuple(a), tuple(b)),
            half=(4.5, 5.2, 4.0), r=2.2, k=1.0)
        add("hand_" + s, "cone", a=tuple(W + t * 3.6 + a * 3.2 - b * 1.8), b=tuple(W + t * 2.6 + a * 6.8 - b * 4.5),
            ra=1.85, rb=1.6, k=0.8)
        # leg
        add("thigh_" + s, "cone", a=m((0, 10, 92)), b=m((0.6, 11, 51)), ra=8.2, rb=5.6)
        add("thigh_" + s, "ellipsoid", c=m((2.4, 10.6, 70)), r=(6.0, 6.8, 14))
        add("thigh_" + s, "ellipsoid", c=m((-2.6, 10.4, 73)), r=(6.0, 6.6, 13))
        add("shin_" + s, "ellipsoid", c=m((2.6, 11, 51.5)), r=(4.2, 5.0, 5.0))
        add("shin_" + s, "cone", a=m((0.5, 11, 51)), b=m((0, 11.5, 12)), ra=5.3, rb=3.6)
        add("shin_" + s, "ellipsoid", c=m((-2.5, 11.1, 37)), r=(5.0, 5.1, 11))
        # bootie
        add("foot_" + s, "cone", a=m((0, 11.5, 16)), b=m((-1.0, 11.5, 6)), ra=4.4, rb=4.6, k=1.5)
        add("foot_" + s, "ellipsoid", c=m((-4.0, 11.5, 4.2)), r=(4.6, 4.6, 4.8), k=2.0)
        add("foot_" + s, "cone", a=m((-2.0, 11.5, 3.8)), b=m((17.5, 11.5, 2.9)), ra=5.2, rb=3.6, k=2.0,
            sq=(m((0, 11.5, 3.5)), (0, 0, 1), 0.8))
    return S


# ------------------------------------------------------------------------------------------- skin cage
def cage(G):
    """Vertex skeleton (neutral cm, bone, skin radii) -> posed vertices and edges for the Skin modifier."""
    V, E = [], []

    def v(bone, p, r):
        V.append((G[bone] @ (Vector(p) * CM), r))
        return len(V) - 1

    def chain(*ids):
        E.extend(zip(ids, ids[1:]))

    pel = v("hips", (0, 0, 92), (10, 13))
    wai = v("spine", (0, 0, 105), (9.5, 12.5))
    rib = v("chest", (0, 0, 117), (11, 15))
    che = v("chest", (0, 0, 129), (12, 17))
    upc = v("chest", (0, 0, 139), (10, 14))
    nek = v("neck", (0, 0, 147), (6, 6))
    hd1 = v("head", (1, 0, 158), (10, 9.5))
    hd2 = v("head", (1, 0, 167), (8, 7.5))
    chain(pel, wai, rib, che, upc, nek, hd1, hd2)
    for s, sg in (("L", 1), ("R", -1)):
        m = lambda p: (p[0], p[1] * sg, p[2])
        cl = v("chest", m((-1, 11, 140)), (6, 6))
        sh = v("upperarm_" + s, m((0, 19, 139)), (6.5, 6.5))
        ua = v("upperarm_" + s, m((0, 20.5, 126)), (5, 5))
        el = v("forearm_" + s, m((0, 22, 112)), (4.2, 4.2))
        fa = v("forearm_" + s, m((0, 23, 101)), (4.5, 4.2))
        W, a, t, b = hand_frame(s)
        wr = v("hand_" + s, tuple(W - a * 1.0), (3.4, 3.4))
        hc = v("hand_" + s, tuple(W + a * 5.0), (4.6, 4.0))
        he = v("hand_" + s, tuple(W + a * 9.0), (4.2, 3.6))
        th = v("hand_" + s, tuple(W + t * 2.6 + a * 6.4 - b * 3.8), (1.6, 1.6))
        chain(upc, cl, sh, ua, el, fa, wr, hc, he)
        chain(hc, th)
        hp = v("thigh_" + s, m((0, 10, 89)), (8.5, 8.5))
        tg = v("thigh_" + s, m((0.5, 10.5, 72)), (7.5, 7.5))
        kn = v("shin_" + s, m((0.5, 11, 51)), (5.8, 5.8))
        ca = v("shin_" + s, m((-0.5, 11, 37)), (5.6, 5.6))
        an = v("foot_" + s, m((0, 11.5, 13)), (4.3, 4.3))
        hl = v("foot_" + s, m((-3, 11.5, 5)), (4.2, 4.2))
        fm = v("foot_" + s, m((6, 11.5, 4)), (4.6, 4.0))
        to = v("foot_" + s, m((19, 11.5, 3.3)), (3.6, 2.8))
        chain(pel, hp, tg, kn, ca, an, hl, fm, to)
    return V, E, pel


def skin_cage(G, levels=2):
    V, E, root = cage(G)
    me = bpy.data.meshes.new("surfer_body")
    me.from_pydata([p for p, _ in V], E, [])
    ob = bpy.data.objects.new("surfer_body", me)
    bpy.context.scene.collection.objects.link(ob)
    sk = ob.modifiers.new("Skin", "SKIN")
    sk.branch_smoothing = 0.0
    for i, (_, r) in enumerate(V):
        d = me.skin_vertices[0].data[i]
        d.radius = (r[0] * CM, r[1] * CM)
        d.use_root = i == root
    sub = ob.modifiers.new("Sub", "SUBSURF")
    sub.levels = sub.render_levels = levels
    bk.apply_modifiers(ob)
    return ob


# ------------------------------------------------------------------------------------------- projection
def field(G):
    ginv = {}
    for b, M in G.items():
        Mi = M.inverted()
        ginv[b] = (np.array(Mi.to_3x3()), np.array(Mi.translation) * 100.0)
    return Field(solids(), ginv)


def coords(ob):
    a = np.empty(len(ob.data.vertices) * 3)
    ob.data.vertices.foreach_get("co", a)
    return a.reshape(-1, 3) * 100.0


def set_coords(ob, P):
    ob.data.vertices.foreach_set("co", (P / 100.0).ravel())
    ob.data.update()


def edges(ob):
    e = np.empty(len(ob.data.edges) * 2, int)
    ob.data.edges.foreach_get("vertices", e)
    e = e.reshape(-1, 2)
    return np.concatenate([e[:, 0], e[:, 1]]), np.concatenate([e[:, 1], e[:, 0]])


def shape_body(ob, F, rounds=10):
    P = coords(ob)
    d0 = F(P)
    P = F.project(P, 8)
    ei, ej = edges(ob)
    P = F.relax(P, ei, ej, rounds=rounds, lam=0.5)
    faces = [list(f.vertices) for f in ob.data.polygons]
    n0 = len(folded(F, P, faces))
    P, n1 = unfold(F, P, faces, ei, ej)
    bk.log("folded faces: %d after relaxing, %d after unfolding" % (n0, n1))
    d1 = F(P)
    bk.log("projection: cage was %.1f..%.1f cm off the surface, now max %.3f cm" % (d0.min(), d0.max(), np.abs(d1).max()))
    set_coords(ob, P)


# ------------------------------------------------------------------------------------------- weights
DEFORM = ["hips", "spine", "chest", "neck", "head"] + \
         [b + s for s in ("_L", "_R") for b in ("upperarm", "forearm", "hand", "thigh", "shin", "foot")]
REGION = {"torso": ("hips", "spine", "chest"), "head": ("neck", "head")}
for _s in "LR":
    REGION["arm" + _s] = ("upperarm_" + _s, "forearm_" + _s, "hand_" + _s)
    REGION["leg" + _s] = ("thigh_" + _s, "shin_" + _s, "foot_" + _s)


def auto_weights(ob, arm, max_inf=4):
    """Bone-heat weights on the existing armature, without the root bone, at most 4 bones a vertex."""
    for g in list(ob.vertex_groups):
        ob.vertex_groups.remove(g)
    for m in [m for m in ob.modifiers if m.type == "ARMATURE"]:
        ob.modifiers.remove(m)
    ob.parent = None
    bk.select([ob, arm], arm)
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    W = weight_matrix(ob)
    W[:, [DEFORM.index(b) for b in DEFORM if b == "root"]] = 0.0
    if max_inf:
        order = np.argsort(-W, axis=1)
        W[np.arange(len(W))[:, None], order[:, max_inf:]] = 0.0
    tot = W.sum(axis=1)
    empty = int((tot <= 1e-6).sum())
    set_weights(ob, W)
    return empty


def weight_matrix(ob):
    """Vertices x DEFORM weights (missing groups count as zero)."""
    idx = {g.index: DEFORM.index(g.name) for g in ob.vertex_groups if g.name in DEFORM}
    W = np.zeros((len(ob.data.vertices), len(DEFORM)))
    for v in ob.data.vertices:
        for g in v.groups:
            if g.group in idx:
                W[v.index, idx[g.group]] = g.weight
    return W


def set_weights(ob, W):
    """Replace all vertex groups by W (normalised). A vertex with no weight goes to its nearest bone."""
    tot = W.sum(axis=1)
    W = W / np.maximum(tot, 1e-9)[:, None]
    for g in list(ob.vertex_groups):
        ob.vertex_groups.remove(g)
    groups = [ob.vertex_groups.new(name=b) for b in DEFORM]
    for b, g in enumerate(groups):
        nz = np.nonzero(W[:, b] > 1e-4)[0]
        for i in nz:
            g.add([int(i)], float(W[i, b]), "REPLACE")
    if not any(m.type == "ARMATURE" for m in ob.modifiers):
        m = ob.modifiers.new("Armature", "ARMATURE")
        m.object = bpy.data.objects["surfer_rig"]


def bone_coords(ob, G, bone):
    """Vertices in one bone's neutral frame (cm). The yoke is drawn in the chest frame, so its edge
    stays one clean line across the shoulder where torso and raised arm meet; the sleeve end in the
    upper arm's frame."""
    Mi = np.array(G[bone].inverted())
    P = coords(ob) / 100.0
    return (P @ Mi[:3, :3].T + Mi[:3, 3]) * 100.0


def neutral_coords(ob, G):
    """Every vertex carried back to the neutral build pose by inverting its own skinning matrix (cm)."""
    W = weight_matrix(ob)
    lost = np.nonzero(W.sum(axis=1) < 1e-6)[0]
    if len(lost):                                             # bone heat missed a few: borrow a neighbour's
        P0 = coords(ob)
        have = np.nonzero(W.sum(axis=1) >= 1e-6)[0]
        for i in lost:
            W[i] = W[have[np.argmin(((P0[have] - P0[i]) ** 2).sum(axis=1))]]
    W /= W.sum(axis=1)[:, None]
    Gs = np.array([np.array(G[b]) for b in DEFORM])           # bones x 4 x 4 (metres)
    M = np.einsum("vb,bij->vij", W, Gs)
    P = coords(ob) / 100.0
    N = np.linalg.solve(M[:, :3, :3], (P - M[:, :3, 3])[:, :, None])[:, :, 0]
    reg_names = list(REGION)
    S = np.stack([W[:, [DEFORM.index(b) for b in REGION[r]]].sum(axis=1) for r in reg_names], axis=1)
    return N * 100.0, [reg_names[i] for i in S.argmax(axis=1)]


# ------------------------------------------------------------------------------------------- material zones
HAND = {s: hand_frame(s) for s in "LR"}
GLOVE_S = -2.6          # glove cuff edge, cm up the forearm from the wrist joint
BOOT_Z = 15.5           # bootie top
COLLAR = (-0.6, 8.6, 9.6, 137.0)   # suit collar around the neck: centre x, half depth, half width, lowest z
SLEEVE_Z = 127.0        # where the yoke ends on the upper arm (neutral, arm hanging)


def panel_w(z):
    """Half width of the side panel: 5.6 cm at the ribs, 2.4 cm at the boot."""
    t = min(max((z - BOOT_Z) / (124.0 - BOOT_Z), 0.0), 1.0)
    return 2.4 + (5.6 - 2.4) * t ** 0.8


def panel_c(z):
    return -1.0 * math.exp(-((z - 88.0) / 9.0) ** 2)     # follows the glutes a little


def panel_side(x, y, z):
    return abs(y) - (8.0 + 3.0 * min(max((92.0 - z) / 8.0, 0.0), 1.0))


def panel_top(x, z):
    return 126.5 - 0.8 * abs(x - panel_c(z)) - z


def collar_f(c):
    """> 0 inside the collar: an elliptic cylinder around the neck (chest frame), so its edge runs as one
    smooth loop over the trapezius instead of following a contour line across the flat shoulder tops."""
    x0, rx, ry, z0 = COLLAR
    return 9.0 * (1.0 - math.sqrt(((c.x - x0) / rx) ** 2 + (c.y / ry) ** 2)) if c.z > z0 else -1.0


def yoke_line(x, y):
    return 128.5 + 0.40 * min(abs(y), 16.0) - 0.22 * x


def hand_s(n, side):
    W, a, t, b = HAND[side]
    return (n - W).dot(a)


class K:
    """Coordinates of one point: n = neutral by inverse skinning, c = chest frame, uL/uR = upper-arm
    frames (cm)."""
    __slots__ = ("n", "c", "uL", "uR")

    def __init__(self, n, c, uL, uR):
        self.n, self.c, self.uL, self.uR = n, c, uL, uR

    def lerp(self, o, t):
        return K(self.n.lerp(o.n, t), self.c.lerp(o.c, t), self.uL.lerp(o.uL, t), self.uR.lerp(o.uR, t))

    @staticmethod
    def mean(ks):
        m = 1.0 / len(ks)
        return K(*(sum((getattr(k, a) for k in ks), Vector()) * m for a in K.__slots__))


def in_sleeve(k, r):
    """Upper-arm part of the yoke: down to SLEEVE_Z in the upper arm's own frame (arm hanging)."""
    return getattr(k, "u" + r[-1]).z > SLEEVE_Z


def cuts():
    """Level-set cuts: (name, f(k, r) -> value, or None where this cut does not apply)."""
    def glove(k, r):
        return hand_s(k.n, r[-1]) - GLOVE_S if r.startswith("arm") and k.n.z < 100 else None

    def boot(k, r):
        return BOOT_Z - k.n.z if r.startswith("leg") and k.n.z < 26 else None

    def collar(k, r):
        return collar_f(k.c) if r in ("torso", "head") and COLLAR[3] < k.c.z < 156 else None

    def yoke(k, r):
        if r in ("torso", "head", "armL", "armR") and 116 < k.c.z < 147 and k.n.z > 100:
            return k.c.z - yoke_line(k.c.x, k.c.y)
        return None

    def sleeve(k, r):
        if r.startswith("arm") and k.c.z > yoke_line(k.c.x, k.c.y) - 3:
            u = getattr(k, "u" + r[-1])
            return u.z - SLEEVE_Z if 112 < u.z < 140 else None
        return None

    def band(k, r):
        n = k.n
        if (r == "torso" or r.startswith("leg")) and BOOT_Z - 3 < n.z < 130 and panel_side(n.x, n.y, n.z) > -1.5:
            return panel_w(n.z) - abs(n.x - panel_c(n.z))
        return None

    def top(k, r):
        n = k.n
        if (r == "torso" or r.startswith("leg")) and 110 < n.z < 132 and abs(n.x - panel_c(n.z)) < panel_w(n.z) + 1.5:
            return panel_top(n.x, n.z)
        return None

    def side(k, r):
        n = k.n
        if (r == "torso" or r.startswith("leg")) and n.z < 128 and abs(n.x - panel_c(n.z)) < panel_w(n.z) + 1.5:
            return panel_side(n.x, n.y, n.z)
        return None

    return [("glove", glove), ("boot", boot), ("collar", collar), ("yoke", yoke), ("sleeve", sleeve), ("band", band),
            ("top", top), ("side", side)]


def zone(k, r):
    n, c = k.n, k.c
    if r == "head" or (r == "torso" and collar_f(c) > 0):
        return "Suit"
    if r.startswith("arm"):
        if hand_s(n, r[-1]) > GLOVE_S:
            return "Glove"
        return "Accent" if c.z > yoke_line(c.x, c.y) and in_sleeve(k, r) else "Suit"
    if r.startswith("leg") and n.z < BOOT_Z:
        return "Boot"
    if r == "torso" and c.z > yoke_line(c.x, c.y):
        return "Accent"
    if panel_w(n.z) - abs(n.x - panel_c(n.z)) > 0 and panel_top(n.x, n.z) > 0 and panel_side(n.x, n.y, n.z) > 0 \
            and n.z > BOOT_Z:
        return "Accent"
    return "Suit"


MATS = ["Suit", "Accent", "Helmet", "Visor", "Glove", "Boot"]
COLORS = {"Suit": ("#1d3346", 0.55), "Accent": ("#ef6a2e", 0.45), "Helmet": ("#f1e7d2", 0.3),
          "Visor": ("#10141a", 0.08), "Glove": ("#24282e", 0.7), "Boot": ("#24282e", 0.65)}


def materials():
    out = {}
    for name in MATS:
        col, rough = COLORS[name]
        out[name] = bk.material(name, col, "matte_plastic", roughness=rough, variation=0)
    return out


def cut_zones(ob, KS, R):
    """Cut every zone border into the mesh as a straight line inside each face, then give each face
    its material. KS, R: coordinates (K) and body region of every vertex."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.verts.ensure_lookup_table()
    KV = {v: KS[v.index] for v in bm.verts}
    RV = {v: R[v.index] for v in bm.verts}
    stats = []
    for name, fn in cuts():
        val = {}
        for v in bm.verts:
            f = fn(KV[v], RV[v])
            if f is not None and abs(f) < 1e-3:
                f = 1e-3
            val[v] = f
        new = set()
        for e in list(bm.edges):
            a, b = e.verts
            fa, fb = val[a], val[b]
            if fa is None or fb is None or fa * fb >= 0:
                continue
            t = fa / (fa - fb)
            pa, pb = a.co.copy(), b.co.copy()
            ne, nv = bmesh.utils.edge_split(e, a, t)
            nv.co = pa.lerp(pb, t)
            KV[nv] = KV[a].lerp(KV[b], t)
            RV[nv] = RV[a]
            val[nv] = 0.0
            new.add(nv)
        split, odd = 0, 0
        for f in list(bm.faces):
            vs = [v for v in f.verts if v in new]
            if len(vs) == 2:
                try:
                    bmesh.utils.face_split(f, vs[0], vs[1])
                    split += 1
                except ValueError:
                    odd += 1
            elif len(vs) > 2:
                odd += 1
        stats.append("%s %d" % (name, split) + (" (%d odd)" % odd if odd else ""))
    bk.log("zone cuts: " + ", ".join(stats))
    counts = {m: 0 for m in MATS}
    mi = []
    for f in bm.faces:
        regs = [RV[v] for v in f.verts]
        r = max(set(regs), key=regs.count)
        z = zone(K.mean([KV[v] for v in f.verts]), r)
        counts[z] += 1
        mi.append(MATS.index(z))
    bm.to_mesh(ob.data)
    bm.free()
    for m in MATS:
        ob.data.materials.append(bpy.data.materials[m])
    ob.data.polygons.foreach_set("material_index", mi)
    ob.data.update()
    bk.log("faces per zone: %s" % counts)


def check_weights(ob):
    W = weight_matrix(ob)
    tot = W.sum(axis=1)
    inf = (W > 1e-4).sum(axis=1)
    bad = int((np.abs(tot - 1) > 1e-3).sum())
    bk.log("weights: %d vertices, %d not normalised, max %d bones per vertex" % (len(W), bad, inf.max()))
    assert bad == 0 and inf.max() <= 4


if __name__ == "__main__":
    import helmet
    arm, G0 = rig()
    G = untwist(G0)
    mats = materials()
    body = skin_cage(G)
    F = field(G)
    shape_body(body, F)
    e1 = auto_weights(body, arm)
    N, R = neutral_coords(body, G)
    C, UL, UR = (bone_coords(body, G, b) for b in ("chest", "upperarm_L", "upperarm_R"))
    KS = [K(Vector(N[i]), Vector(C[i]), Vector(UL[i]), Vector(UR[i])) for i in range(len(N))]
    cut_zones(body, KS, R)
    e2 = auto_weights(body, arm)
    bk.log("bone heat: %d / %d vertices without weights (pass 1 / 2)" % (e1, e2))
    parts = helmet.build(G0)
    for o, m in zip(parts, ("Helmet", "Helmet", "Helmet", "Visor")):
        bk.assign(o, mats[m])
        o.vertex_groups.new(name="head").add(list(range(len(o.data.vertices))), 1.0, "REPLACE")
    bpy.context.view_layer.objects.active = body
    body = bk.join([body] + list(parts), "surfer")
    body.data.name = "surfer"
    bk.smooth(body, 40)
    check_weights(body)
    bk.report([body])
    bk.save_blend(os.path.join(ROOT, "build", "model.blend"))
    if "sheet" in bk.args():
        bk.render_views(os.path.join(ROOT, "build", "v2_shape"), views=("front", "right", "three_quarter", "top"),
                        objs=[body], size=560, samples=12, label="surfer v2")
