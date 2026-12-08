"""Export the animated Tide Yo for three.js and prove the written file.

    bash "$SKILL/scripts/bl.sh" build/anim.blend export.py

Joins the parts per material (Handle, Blade, Hardware, Accent: one mesh each, every vertex 100 % on its
bone, one Armature modifier), puts every clip on its own NLA track named after the clip, writes
public/models/holdables/tide_yo.glb, then reads the file back and asserts clips (draw, idle, inspect,
inspect_rare), at most 4 meshes, the triangle budget, the material names and the file size (holdkit), and
that in every sampled frame of every clip the string's tip (its node transform applied to its rest tip,
scale track included) lands on the yo-yo node's origin, i.e. the string ends at the axle in three.js too.
Do not save the .blend afterwards (the export flattens materials).
"""
import os
import sys

import bpy
import numpy as np
from mathutils import Quaternion, Vector

import blkit as bk

ROOT = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(ROOT))
import holdkit as hk  # noqa: E402

OUT = os.path.normpath(os.path.join(ROOT, "..", "..", "..", "public", "models", "holdables", "tide_yo.glb"))
L0 = 0.088


def string_tracks_yoyo(path):
    g, buf = bk._gltf_json(path)
    acc, views, nodes = g["accessors"], g["bufferViews"], g["nodes"]

    def read(i):
        A = acc[i]
        n = {"SCALAR": 1, "VEC3": 3, "VEC4": 4}[A["type"]]
        bv = views[A["bufferView"]]
        off = bv.get("byteOffset", 0) + A.get("byteOffset", 0)
        return np.frombuffer(buf, dtype="<f4", count=A["count"] * n, offset=off).reshape(A["count"], n)

    idx = {n.get("name"): i for i, n in enumerate(nodes)}
    s, y = idx["string"], idx["yoyo"]
    par = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}
    assert par[s] == par[y] == idx["grip"], "string and yoyo must both be children of grip"
    rest = {k: {"translation": nodes[k].get("translation", [0, 0, 0]), "rotation": nodes[k].get("rotation", [0, 0, 0, 1]),
                "scale": nodes[k].get("scale", [1, 1, 1])} for k in (s, y)}
    worst = {}
    for a in g["animations"]:
        tr = {}
        for ch in a["channels"]:
            if ch["target"]["node"] in (s, y):
                smp = a["samplers"][ch["sampler"]]
                mode = smp.get("interpolation", "LINEAR")
                assert mode in ("LINEAR", "STEP"), smp
                tr[(ch["target"]["node"], ch["target"]["path"])] = (read(smp["input"])[:, 0], read(smp["output"]), mode)
        times = sorted({float(t) for v in tr.values() for t in v[0]})

        def at(node, path, t):
            if (node, path) not in tr:
                return np.array(rest[node][path], dtype=float)
            ts, vs, mode = tr[(node, path)]
            if mode == "STEP":
                return vs[int(np.clip(np.searchsorted(ts, t, side="right") - 1, 0, len(ts) - 1))].astype(float)
            if path == "rotation":                       # nlerp is enough at sample times and between close keys
                k = int(np.clip(np.searchsorted(ts, t) - 1, 0, len(ts) - 2)) if len(ts) > 1 else 0
                if len(ts) == 1 or t <= ts[0]:
                    return vs[0].astype(float)
                if t >= ts[-1]:
                    return vs[-1].astype(float)
                u = (t - ts[k]) / (ts[k + 1] - ts[k])
                q0, q1 = vs[k].astype(float), vs[k + 1].astype(float)
                if np.dot(q0, q1) < 0:
                    q1 = -q1
                q = q0 + (q1 - q0) * u
                return q / np.linalg.norm(q)
            return np.array([np.interp(t, ts, vs[:, i]) for i in range(vs.shape[1])])

        err = 0.0
        for t in times:
            T, (qx, qy, qz, qw), S = at(s, "translation", t), at(s, "rotation", t), at(s, "scale", t)
            tip = Vector(T) + Quaternion((qw, qx, qy, qz)) @ Vector((0.0, L0 * S[1], 0.0))
            err = max(err, (tip - Vector(at(y, "translation", t))).length)
        worst[a["name"]] = round(err * 1000, 4)
    bk.log("string tip to yo-yo origin in the file, worst per clip (mm):", worst)
    assert all(v < 0.05 for v in worst.values()), worst
    return worst


arm = bpy.data.objects["tide_yo_rig"]
hk.join_by_material(arm, "tide_yo")
hk.export(arm, OUT, bones=["grip", "string", "yoyo"])
string_tracks_yoyo(OUT)
