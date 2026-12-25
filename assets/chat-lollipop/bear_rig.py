"""Skeleton, skin weights and the thickness/occlusion bake of the gummy bear.

Every bone points up (+Z) without roll, so all joints have an identity rest rotation in the GLB:
the runtime rotates them about the model axes (X right-to-left of the viewer, Y up, Z front).
"""
import math
import random

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import bear_sdf as sdf

PARENTS = [("root", None), ("hips", "root"), ("chest", "hips"), ("head", "chest"),
           ("ear_l", "head"), ("ear_r", "head"), ("arm_l", "chest"), ("paw_l", "arm_l"),
           ("arm_r", "chest"), ("paw_r", "arm_r"), ("leg_l", "hips"), ("foot_l", "leg_l"),
           ("leg_r", "hips"), ("foot_r", "leg_r")]
NAMES = [n for n, _ in PARENTS]


def joint_position(name):
    if name == "root":
        return (0.0, 0.0, 0.0)
    if name.endswith("_r"):
        x, y, z = sdf.JOINTS[name[:-2] + "_l"]
        return (-x, y, z)
    return sdf.JOINTS[name]


def armature(collection):
    data = bpy.data.armatures.new("gummy_bear")
    rig = bpy.data.objects.new("gummy_bear", data)
    collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode="EDIT")
    for name, parent in PARENTS:
        bone = data.edit_bones.new(name)
        head = Vector(joint_position(name))
        bone.head = head
        bone.tail = head + Vector((0, 0, 0.06))
        bone.roll = 0.0
        if parent:
            bone.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    return rig


def turn(axis, degrees):
    c, s = math.cos(math.radians(degrees)), math.sin(math.radians(degrees))
    i, j = {"X": (1, 2), "Y": (2, 0), "Z": (0, 1)}[axis]
    m = np.eye(3)
    m[i, i] = m[j, j] = c
    m[i, j], m[j, i] = -s, s
    return m


def relax(verts, a, b, deg, start, free, limit, pivot, poses, stiffness, rounds=600):
    """Choose the limb share of every free vertex so that the skin stretches as little as possible.

    Minimises the strain of all edges over the given limb rotations (compression counts more than
    stretch, because it makes folds) plus the roughness of the weight field.
    """
    share = np.clip(start, 0, limit)
    half = a < b
    ea, eb = a[half], b[half]
    rest = verts[ea] - verts[eb]
    length = np.linalg.norm(rest, axis=1)
    arm = verts - pivot
    moved = [arm @ r.T - arm for r in poses]
    m, v = np.zeros_like(share), np.zeros_like(share)
    n = len(verts)
    for it in range(1, rounds + 1):
        grad = np.zeros(n)
        for delta in moved:
            pos = verts + share[:, None] * delta
            edge = pos[ea] - pos[eb]
            now = np.linalg.norm(edge, axis=1)
            strain = now / length - 1.0
            pull = 2 * strain * np.where(strain < 0, 3.0, 1.0) / length / np.maximum(now, 1e-9)
            f = edge * pull[:, None]
            grad += np.bincount(ea, weights=np.einsum("ij,ij->i", f, delta[ea]), minlength=n)
            grad -= np.bincount(eb, weights=np.einsum("ij,ij->i", f, delta[eb]), minlength=n)
        grad /= len(poses)
        lap = share - np.bincount(a, weights=share[b], minlength=n) / deg[:, 0]
        lap2 = lap - np.bincount(a, weights=lap[b], minlength=n) / deg[:, 0]
        grad += stiffness * lap2 + stiffness * 0.15 * lap
        grad[~free] = 0
        m = 0.9 * m + 0.1 * grad
        v = 0.99 * v + 0.01 * grad * grad
        step = 0.012 * (1 - 0.8 * it / rounds)
        share = np.where(free, np.clip(share - step * m / (np.sqrt(v) + 1e-8), 0, limit), share)
    return share


def relax_limbs(verts, a, b, deg, w, col):
    S = sdf.smooth
    q = verts.copy()
    q[:, 0] = np.abs(q[:, 0])
    z = verts[:, 2]
    d_torso, d_arm, d_leg = sdf.torso(q), sdf.arm(q), sdf.leg(q)
    ab = sdf.ARM_B - sdf.ARM_A
    along = ((q - sdf.ARM_A) @ ab) / (ab @ ab)
    head = w[:, col["head"]] + w[:, col["ear_l"]] + w[:, col["ear_r"]]
    limit = np.clip(1.0 - head, 0, 1)
    shares = {}
    for side, sign, mask in (("l", 1.0, verts[:, 0] > 0), ("r", -1.0, verts[:, 0] < 0)):
        pivot = np.array(joint_position("arm_" + side))
        fixed_one = mask & (d_arm < d_torso - 0.01) & (along > 0.62)
        outside = ~mask | (d_arm > 0.15) | (np.abs(verts[:, 0]) < 0.05)
        start = w[:, col["arm_" + side]] + w[:, col["paw_" + side]]
        start = np.where(fixed_one, limit, np.where(outside, 0.0, start))
        poses = [turn("Y", -sign * 105), turn("X", -22) @ turn("Y", -sign * 92), turn("X", -105), turn("X", -148),
                 turn("X", 40), turn("Y", sign * 20)]
        # the arm only drags the skin close to itself: no cape down to the hips
        near = limit * np.where(d_arm < d_torso + 0.006, 1.0, S(0.125, 0.020, d_arm) * S(0.33, 0.43, z))
        start = np.minimum(start, near)
        shares["arm_" + side] = relax(verts, a, b, deg, start, ~fixed_one & ~outside, near, pivot, poses, 0.9)

        pivot = np.array(joint_position("leg_" + side))
        fixed_one = mask & (z < 0.115) & (d_leg < d_torso + 0.02)
        outside = ~mask | (d_leg > 0.14) | (z > 0.43) | (np.abs(verts[:, 0]) < 0.004)
        start = w[:, col["leg_" + side]] + w[:, col["foot_" + side]]
        start = np.where(fixed_one, 1.0, np.where(outside, 0.0, start))
        poses = [turn("X", -93), turn("Z", sign * 9) @ turn("X", -93), turn("X", 35), turn("X", -40)]
        shares["leg_" + side] = relax(verts, a, b, deg, start, ~fixed_one & ~outside, limit, pivot, poses, 0.9)

    paw = S(0.45, 0.92, along)
    foot = S(0.180, 0.068, z)
    chest = S(0.285, 0.460, z)
    total = sum(shares.values())
    over = np.maximum(total / np.maximum(limit, 1e-9), 1.0)
    for name in shares:
        shares[name] = np.where(limit > 1e-9, shares[name] / over, 0.0)
    out = np.zeros_like(w)
    for n in ("head", "ear_l", "ear_r"):
        out[:, col[n]] = w[:, col[n]]
    for side in ("l", "r"):
        out[:, col["arm_" + side]] = shares["arm_" + side] * (1 - paw)
        out[:, col["paw_" + side]] = shares["arm_" + side] * paw
        out[:, col["leg_" + side]] = shares["leg_" + side] * (1 - foot)
        out[:, col["foot_" + side]] = shares["leg_" + side] * foot
    trunk = np.clip(limit - sum(shares.values()), 0, 1)
    out[:, col["chest"]] = trunk * chest
    out[:, col["hips"]] = trunk * (1 - chest)
    # soften the paw and foot borders once more
    for _ in range(3):
        avg = np.zeros_like(out)
        np.add.at(avg, a, out[b])
        out = 0.5 * out + 0.5 * avg / deg
    return out


def weights(verts, tris):
    q = verts.copy()
    q[:, 0] = np.abs(q[:, 0])
    x, y, z = verts[:, 0], verts[:, 1], verts[:, 2]
    S = sdf.smooth
    d_torso, d_arm, d_leg = sdf.torso(q), sdf.arm(q), sdf.leg(q)

    head = S(0.535, 0.660, z)
    ear_dist = np.linalg.norm(q - np.array((0.168, 0.006, 0.916)), axis=1)
    ear = S(0.122, 0.070, ear_dist) * S(0.84, 0.885, z)
    armness = S(-0.040, 0.048, d_torso - d_arm) * S(0.10, 0.19, q[:, 0])
    legness = S(-0.050, 0.070, d_torso - d_leg) * S(0.37, 0.19, z)
    chest = S(0.285, 0.460, z)
    ab = sdf.ARM_B - sdf.ARM_A
    along = ((q - sdf.ARM_A) @ ab) / (ab @ ab)
    paw = S(0.45, 0.92, along)
    foot = S(0.180, 0.068, z)

    w = np.zeros((len(verts), len(NAMES)))
    col = {n: i for i, n in enumerate(NAMES)}
    body = 1.0 - head
    arm_total = body * armness
    leg_total = body * (1 - armness) * legness
    trunk = body - arm_total - leg_total
    w[:, col["head"]] = head * (1 - ear)
    w[:, col["chest"]] = trunk * chest
    w[:, col["hips"]] = trunk * (1 - chest)
    for side, mask in (("l", x >= 0), ("r", x <= 0)):
        share = np.where(x == 0, 0.5, 1.0) * mask
        w[:, col["ear_" + side]] = head * ear * share
        w[:, col["arm_" + side]] = arm_total * (1 - paw) * share
        w[:, col["paw_" + side]] = arm_total * paw * share
        w[:, col["leg_" + side]] = leg_total * (1 - foot) * share
        w[:, col["foot_" + side]] = leg_total * foot * share

    e = np.concatenate((tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]))
    a, b = e[:, 0], e[:, 1]
    deg = np.bincount(a, minlength=len(verts))[:, None]
    for _ in range(30):
        avg = np.zeros_like(w)
        np.add.at(avg, a, w[b])
        w = 0.35 * w + 0.65 * avg / deg

    w = relax_limbs(verts, a, b, deg, w, col)

    # the face parts are rigid on the head joint, so the skin below them has to be as well
    face = S(0.590, 0.645, z) * S(-0.03, -0.10, y)
    face = np.maximum(face, S(0.68, 0.74, z) * S(0.88, 0.83, z))
    only_head = np.zeros_like(w)
    only_head[:, col["head"]] = 1
    w = w * (1 - face[:, None]) + only_head * face[:, None]

    # at most four joints per vertex
    order = np.argsort(w, axis=1)
    np.put_along_axis(w, order[:, :-4], 0.0, axis=1)
    w[w < 0.004] = 0.0
    return w / w.sum(1)[:, None]


def skin(obj, rig, w):
    for j, name in enumerate(NAMES):
        group = obj.vertex_groups.new(name=name)
        for i in np.nonzero(w[:, j])[0]:
            group.add([int(i)], float(w[i, j]), "REPLACE")
    obj.parent = rig
    mod = obj.modifiers.new("skin", "ARMATURE")
    mod.object = rig


def hemisphere(count, max_angle, seed):
    rng = random.Random(seed)
    out = []
    lo = math.cos(max_angle)
    golden = math.pi * (3 - math.sqrt(5))
    for i in range(count):
        c = 1 - (1 - lo) * (i + 0.5) / count
        s = math.sqrt(1 - c * c)
        a = i * golden + rng.random() * 0.2
        out.append((s * math.cos(a), s * math.sin(a), c))
    return out


def bake(verts, tris, normals):
    """R: thickness along inward rays, G: ambient occlusion, B: pads, inner ears and belly panel."""
    tree = BVHTree.FromPolygons([tuple(v) for v in verts], [tuple(int(i) for i in t) for t in tris])
    inward = hemisphere(40, math.radians(55), 1)
    outward = hemisphere(64, math.radians(80), 2)
    thick = np.zeros(len(verts))
    occ = np.zeros(len(verts))
    for i, (p, n) in enumerate(zip(verts, normals)):
        nv = Vector(n)
        rot = Vector((0, 0, 1)).rotation_difference(nv)
        back = Vector((0, 0, 1)).rotation_difference(-nv)
        start = Vector(p) - nv * 0.0015
        dist = []
        for d in inward:
            hit = tree.ray_cast(start, back @ Vector(d), 1.0)
            dist.append(hit[3] if hit[0] is not None else 0.0)
        dist.sort()
        thick[i] = sum(dist[4:-6]) / len(dist[4:-6])
        start = Vector(p) + nv * 0.0015
        total = 0.0
        for d in outward:
            direction = rot @ Vector(d)
            hit = tree.ray_cast(start, direction, 0.22)
            if hit[0] is not None:
                total += 1.0 - hit[3] / 0.22 * 0.6
            # the ground below the feet closes the light as well
            elif direction.z < -0.05 and p[2] < 0.14 and -(start.z) / direction.z < 0.14:
                total += 0.7
        occ[i] = 1.0 - total / len(outward)

    e = np.concatenate((tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]))
    a, b = e[:, 0], e[:, 1]
    deg = np.bincount(a, minlength=len(verts))
    for field, rounds in ((thick, 6), (occ, 2)):
        for _ in range(rounds):
            avg = np.bincount(a, weights=field[b], minlength=len(verts)) / deg
            field[:] = 0.4 * field + 0.6 * avg
    belly = (np.abs(verts[:, 0]) < 0.08) & (verts[:, 1] < -0.1) & (np.abs(verts[:, 2] - 0.37) < 0.08)
    full = float(np.percentile(thick[belly], 80))
    r = np.clip(thick / full, 0, 1)
    g = np.clip(occ, 0, 1)
    blue = sdf.pad_fields(verts)[0]
    return np.stack((r, g, blue, np.ones(len(verts))), 1), full
