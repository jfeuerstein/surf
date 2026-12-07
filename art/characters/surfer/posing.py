"""Pose solver for the surfer rig: forward kinematics with rotations written about world axes, plus
two-bone IK for the legs (feet stay planted unless told otherwise) and optionally for an arm.

solve(skel, pose) returns, per bone, the 4x4 matrix G that carries the rest pose to the posed one
(armature space, metres): a vertex weighted to bone b moves by G[b]. From G:
    pose-bone basis = M_b^-1 @ G_parent^-1 @ G_b @ M_b      (M = bone.matrix_local)
and for baking a new rest pose, the new bone matrix is G_b @ M_b.

Pose dict (all optional; angles in degrees, distances in cm):
    root:   (x, y, z) move of everything, feet included
    hips_t: (x, y, z) move of the pelvis; the legs bend to keep the feet where they are
    rot:    {bone: (rx, ry, rz)} applied about the bone head, X then Y then Z, axes are the world axes
            of the rest pose carried along by the parent (rx > 0 tips +z toward +y ... right-handed)
    feet:   {"L": 4x4} where the foot goes (rest-space matrix applied to the rest foot), default planted
    poles:  {"L": (x, y, z)} direction the knee points, default the rest knee direction turned with the hips
    pole_add: {"L": (x, y, z)} added to that direction (blends smoothly from zero: knees out in a tuck)
    arm_ik: {"R": {"wrist": (x, y, z) cm, "pole": (x, y, z), "thumb": (x, y, z), "knuckle": (x, y, z)}}
"""
import math
from mathutils import Matrix, Vector

CM = 0.01


def R3(rx=0.0, ry=0.0, rz=0.0):
    return (Matrix.Rotation(math.radians(rz), 3, "Z") @ Matrix.Rotation(math.radians(ry), 3, "Y")
            @ Matrix.Rotation(math.radians(rx), 3, "X"))


def about(p, r3):
    return Matrix.Translation(p) @ r3.to_4x4() @ Matrix.Translation(-p)


def frame_rot(u0, n0, u1, n1):
    """Rotation taking direction u0 to u1 and the plane (u0, n0) onto (u1, n1)."""
    def F(u, n):
        u = u.normalized()
        n = (n - u * n.dot(u))
        n.normalize()
        return Matrix((u, n, u.cross(n))).transposed()
    return F(u1, n1) @ F(u0, n0).transposed()


class Skel:
    def __init__(self, arm):
        self.head, self.tail, self.mat, self.parent = {}, {}, {}, {}
        for b in arm.data.bones:
            self.head[b.name] = b.head_local.copy()
            self.tail[b.name] = b.tail_local.copy()
            self.mat[b.name] = b.matrix_local.copy()
            self.parent[b.name] = b.parent.name if b.parent else None
        self.names = [b.name for b in arm.data.bones]


def _two_bone(h, k, a, h1, a1, pole, rest_hint):
    """Upper/lower bone matrices so that the chain h-k-a (rest) runs from h1 to a1 (posed), bending
    toward `pole`. Returns (G_upper, G_lower, reached_end, clamp_cm)."""
    L1, L2 = (k - h).length, (a - k).length
    d = a1 - h1
    dist = d.length
    hi = (L1 + L2) * 0.9995
    lo = abs(L1 - L2) + 1e-4
    clamp = 0.0
    if dist > hi:
        clamp, dist = dist - hi, hi
    dist = max(dist, lo)
    dn = d.normalized()
    ah = (a - h).normalized()
    n0 = (k - h) - ah * (k - h).dot(ah)
    if n0.length < 1e-6:
        n0 = rest_hint - ah * rest_hint.dot(ah)
    n0.normalize()
    p = Vector(pole) if pole is not None else n0
    p = p - dn * p.dot(dn)
    p.normalize()
    x = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist)
    y = math.sqrt(max(L1 * L1 - x * x, 0.0))
    k1 = h1 + dn * x + p * y
    a1c = h1 + dn * dist
    Ru = frame_rot(k - h, n0, k1 - h1, p)
    Rl = frame_rot(a - k, n0, a1c - k1, p)
    Gu = Matrix.Translation(h1) @ Ru.to_4x4() @ Matrix.Translation(-h)
    Gl = Matrix.Translation(k1) @ Rl.to_4x4() @ Matrix.Translation(-k)
    return Gu, Gl, a1c, clamp * 100


def rest_knee_dir(sk, s):
    h, k, a = sk.head["thigh_" + s], sk.head["shin_" + s], sk.head["foot_" + s]
    ah = (a - h).normalized()
    n0 = (k - h) - ah * (k - h).dot(ah)
    return n0.normalized() if n0.length > 1e-6 else Vector((1, 0, 0))


def solve(sk, pose, warn=None):
    rot = pose.get("rot", {})
    G = {}

    def fk(b, parent_g):
        return parent_g @ about(sk.head[b], R3(*rot.get(b, (0, 0, 0))))

    G["root"] = Matrix.Translation(Vector(pose.get("root", (0, 0, 0))) * CM) @ about(sk.head["root"], R3(*rot.get("root", (0, 0, 0))))
    G["hips"] = G["root"] @ Matrix.Translation(Vector(pose.get("hips_t", (0, 0, 0))) * CM) @ about(sk.head["hips"], R3(*rot.get("hips", (0, 0, 0))))
    for b in ("spine", "chest", "neck", "head"):
        G[b] = fk(b, G[sk.parent[b]])
    for s in "LR":
        ua, fa, hd = "upperarm_" + s, "forearm_" + s, "hand_" + s
        ik = pose.get("arm_ik", {}).get(s)
        if ik:
            h, k, a = sk.head[ua], sk.head[fa], sk.head[hd]
            h1 = G["chest"] @ h
            a1 = Vector(ik["wrist"]) * CM
            Gu, Gl, a1c, clamp = _two_bone(h, k, a, h1, a1, ik.get("pole"), Vector((0, 0, -1)))
            if clamp > 0.05 and warn is not None:
                warn.append("arm %s short of its target by %.2f cm" % (s, clamp))
            G[ua], G[fa] = Gu, Gl
            k0 = (sk.tail[hd] - sk.head[hd]).normalized()
            t0 = ik["thumb_rest"]
            Rh = frame_rot(k0, t0, Vector(ik["knuckle"]), Vector(ik["thumb"]))
            G[hd] = Matrix.Translation(a1c) @ Rh.to_4x4() @ Matrix.Translation(-a)
        else:
            G[ua] = fk(ua, G["chest"])
            G[fa] = fk(fa, G[ua])
            G[hd] = fk(hd, G[fa])
        th, sh, ft = "thigh_" + s, "shin_" + s, "foot_" + s
        Gf = G["root"] @ pose.get("feet", {}).get(s, Matrix.Identity(4))
        h, k, a = sk.head[th], sk.head[sh], sk.head[ft]
        h1 = G["hips"] @ h
        a1 = Gf @ a
        poles = pose.get("poles", {})
        pole = Vector(poles[s]) if s in poles else G["hips"].to_3x3() @ rest_knee_dir(sk, s)
        if s in pose.get("pole_add", {}):
            pole = pole.normalized() + Vector(pose["pole_add"][s])
        Gt, Gs, a1c, clamp = _two_bone(h, k, a, h1, a1, pole, Vector((1, 0, 0)))
        if clamp > 0.05 and warn is not None:
            warn.append("leg %s short of the foot by %.2f cm" % (s, clamp))
        G[th], G[sh] = Gt, Gs
        G[ft] = Matrix.Translation(a1c - a1) @ Gf
    for b in sk.names:  # anything else (socket_R) follows its parent
        if b not in G:
            G[b] = G[sk.parent[b]]
    return G


def basis(sk, G, b):
    """Pose-bone matrix_basis for bone b from the solved G."""
    M = sk.mat[b]
    p = sk.parent[b]
    rel = (G[p].inverted() @ G[b]) if p else G[b]
    return M.inverted() @ rel @ M
