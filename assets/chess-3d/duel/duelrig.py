"""Pose solver for the chess duels.

A clip is authored as a handful of channels (hips, spine, feet, hands, weapon) in metres or figure units; this module
turns them into local joint rotations with analytic IK and reports how far every contact misses.

Figure space: x = the figure's left, y = up, z = forward. Duel space (metres): x = the attacker's left, y = up,
z = f, the axis attacker -> victim, origin = centre of the victim's square. The victim looks along -f.
"""
import json
import math
import os

import numpy as np

REST = json.load(open('rest.json'))                  # written by rest_dump.py, in the work directory
FPS = int(os.environ.get('DUEL_FPS', '30'))          # 60 for the final bake
SIDES = ('Left', 'Right')
EXPORT = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
          'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand',
          'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'LeftToeBase', 'RightUpLeg', 'RightLeg', 'RightFoot', 'RightToeBase']


# ---------------------------------------------------------------- small maths
def nrm(v):
    v = np.asarray(v, float)
    n = np.linalg.norm(v)
    return v / n if n > 1e-9 else np.array([0.0, 0.0, 1.0])


def rx(d):
    c, s = math.cos(math.radians(d)), math.sin(math.radians(d))
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def ry(d):
    c, s = math.cos(math.radians(d)), math.sin(math.radians(d))
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def rz(d):
    c, s = math.cos(math.radians(d)), math.sin(math.radians(d))
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


def eul(yaw, pitch, roll):
    """yaw > 0 turns to the left, pitch > 0 bends forward, roll > 0 leans to the figure's right."""
    return ry(yaw) @ rx(pitch) @ rz(roll)


def q2m(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def m2q(m):
    t = np.trace(m)
    if t > 0:
        s = math.sqrt(t + 1) * 2
        q = [(m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, s / 4]
    else:
        i = int(np.argmax(np.diag(m)))
        j, k = (i + 1) % 3, (i + 2) % 3
        s = math.sqrt(max(1e-12, 1 + m[i, i] - m[j, j] - m[k, k])) * 2
        q = [0, 0, 0, (m[k, j] - m[j, k]) / s]
        q[i], q[j], q[k] = s / 4, (m[j, i] + m[i, j]) / s, (m[k, i] + m[i, k]) / s
    q = np.array(q)
    return q / np.linalg.norm(q)


def cols(x, y, z):
    return np.array([x, y, z]).T


def smooth(u):
    u = min(1.0, max(0.0, u))
    return u * u * (3 - 2 * u)


# ---------------------------------------------------------------- channels
EASE = {
    'lin': lambda u: u,
    'in': lambda u: u ** 2.2,
    'hit': lambda u: u ** 3.4,
    'out': lambda u: 1 - (1 - u) ** 2.4,
    'snap': lambda u: 1 - (1 - u) ** 4,
    'io': smooth,
    'hold': lambda u: 0.0 if u < 1 else 1.0,
}


def chan(keys, times):
    """Keys (t, value[, ease]) sampled at `times`. Without an ease: monotone cubic (no overshoot, soft holds)."""
    keys = sorted(keys, key=lambda k: k[0])
    t = np.array([k[0] for k in keys], float)
    v = np.array([np.atleast_1d(np.asarray(k[1], float)) for k in keys])
    ease = [k[2] if len(k) > 2 else None for k in keys]
    n, dim = v.shape
    out = np.zeros((len(times), dim))
    if n == 1:
        out[:] = v[0]
        return out
    h = np.diff(t)
    d = (v[1:] - v[:-1]) / h[:, None]
    m = np.zeros_like(v)
    for i in range(1, n - 1):
        for c in range(dim):
            a, b = d[i - 1, c], d[i, c]
            if a * b > 0 and not ease[i] and not ease[i + 1]:
                w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
                m[i, c] = (w1 + w2) / (w1 / a + w2 / b)
    for k, x in enumerate(times):
        if x <= t[0]:
            out[k] = v[0]
            continue
        if x >= t[-1]:
            out[k] = v[-1]
            continue
        i = int(np.searchsorted(t, x, 'right') - 1)
        u = (x - t[i]) / h[i]
        if ease[i + 1]:
            out[k] = v[i] + (v[i + 1] - v[i]) * EASE[ease[i + 1]](u)
        else:
            u2, u3 = u * u, u * u * u
            out[k] = (2 * u3 - 3 * u2 + 1) * v[i] + (u3 - 2 * u2 + u) * h[i] * m[i] + (-2 * u3 + 3 * u2) * v[i + 1] + (u3 - u2) * h[i] * m[i + 1]
    return out


def spring(a, freq, damp, fps=FPS, start=None):
    """Follow-through: a damped spring chases the channel (freq in Hz, damp 1 = no overshoot)."""
    w = 2 * math.pi * freq
    x = np.array(a[0] if start is None else start, float)
    vel = np.zeros_like(x)
    out = np.zeros_like(a)
    sub = 8
    dt = 1 / fps / sub
    for i in range(len(a)):
        for s in range(sub):
            goal = a[i] if i == 0 else a[i - 1] + (a[i] - a[i - 1]) * (s + 1) / sub
            vel += (w * w * (goal - x) - 2 * damp * w * vel) * dt
            x = x + vel * dt
        out[i] = x
    return out


def tremble(times, keys, freq, seed=1):
    """Smooth noise whose amplitude follows the channel `keys`; one column per component."""
    amp = chan(keys, times)
    rng = np.random.RandomState(seed)
    out = np.zeros_like(amp)
    for c in range(amp.shape[1]):
        ph, fr = rng.uniform(0, 6.28, 4), freq * rng.uniform(0.6, 1.5, 4)
        out[:, c] = sum(np.sin(2 * math.pi * f * times + p) for f, p in zip(fr, ph)) / 2.2
    return out * amp


# ---------------------------------------------------------------- the figure
class Rig:
    def __init__(self, figure):
        d = REST[figure]
        self.name = figure
        self.j = d['joints']
        self.scale = d['above'][0][3][0]
        self.origin = np.array(d['above'][0][1], float)
        self.order = []
        todo = [n for n, v in self.j.items() if v['parent'] not in self.j]
        while todo:
            n = todo.pop(0)
            self.order.append(n)
            todo += [c for c, v in self.j.items() if v['parent'] == n]
        self.G0, self.P0, self.r0 = {}, {}, {}
        for n in self.order:
            v = self.j[n]
            r, t = q2m(v['r']), np.array(v['t'], float)
            self.r0[n] = r
            p = v['parent']
            if p in self.G0:
                self.G0[n] = self.G0[p] @ r
                self.P0[n] = self.P0[p] + self.G0[p] @ t
            else:
                self.G0[n], self.P0[n] = r, t
        self.root = self.order[0]
        g = GRIP.get(figure, GRIP['*'])
        self.grip = g
        self.len = {s: (np.linalg.norm(self.P0[s + 'ForeArm'] - self.P0[s + 'Arm']),
                        np.linalg.norm(self.P0[s + 'Hand'] - self.P0[s + 'ForeArm']),
                        np.linalg.norm(self.P0[s + 'Leg'] - self.P0[s + 'UpLeg']),
                        np.linalg.norm(self.P0[s + 'Foot'] - self.P0[s + 'Leg'])) for s in SIDES}


# distance wrist -> middle of the gripped shaft along the hand, and below the hand's middle plane (figure units)
GRIP = {'*': dict(y=0.058, z=-0.017)}


class Placed:
    """A rig standing in duel space. side = +1 attacker (looks along +f), -1 victim (looks along -f)."""

    def __init__(self, rig, side, stand):
        self.rig, self.side, self.stand = rig, side, stand
        self.flip = np.diag([side, 1, side]).astype(float)

    def world(self, p):
        r = self.rig
        return self.flip @ (r.origin + r.scale * np.asarray(p, float)) + np.array([0, 0, self.stand])

    def local(self, w):
        r = self.rig
        return (self.flip @ (np.asarray(w, float) - np.array([0, 0, self.stand])) - r.origin) / r.scale

    def dirw(self, d):
        return self.flip @ np.asarray(d, float)

    def dirl(self, d):
        return self.flip @ np.asarray(d, float)


SPINE_SHARE = {'Spine': 0.28, 'Spine1': 0.34, 'Spine2': 0.38}


def swing_twist_y(m):
    q = m2q(m)
    a = math.degrees(2 * math.atan2(q[1], q[3]))
    return (a + 180) % 360 - 180


def follow(last, u, v, step):
    """v, perpendicular to u, but at most `step` degrees away from last frame's direction carried along with u."""
    u0, q = last
    c = float(u0 @ u)
    if c < -0.98:
        return v
    q = q - (u0 + u) * (float(u @ q) / (1 + c))
    q = nrm(q - (q @ u) * u)
    ang = math.degrees(math.atan2(float(np.cross(q, v) @ u), float(q @ v)))
    if abs(ang) <= step:
        return v
    ang = math.radians(math.copysign(step, ang))
    return q * math.cos(ang) + np.cross(u, q) * math.sin(ang)


class Solver:
    """solve(pose) -> joint orientations G and positions P in figure units, relative to the figure's own stand."""

    def __init__(self, placed):
        self.pl, self.rig = placed, placed.rig
        self.err = {}
        self.swivel, self.passes = {}, 6
        self.elbow, self.fore, self.hand = {}, {}, {}  # last frame's elbow direction (chest frame), forearm twist, fingers around the shaft

    def solve(self, pose, weapon=None):
        rig, P0, G0 = self.rig, self.rig.P0, self.rig.G0
        R, P, G = {rig.root: np.eye(3)}, {rig.root: P0[rig.root].copy()}, {rig.root: G0[rig.root]}
        self.err = {}

        def put(n, delta):
            p = rig.j[n]['parent']
            R[n] = delta
            P[n] = P[p] + R[p] @ (P0[n] - P0[p])
            G[n] = delta @ G0[n]

        Rh = eul(*pose['hips_r'])
        put('Hips', Rh)
        P['Hips'] = P0['Hips'] + np.asarray(pose['hips'], float)
        cur = Rh
        sy, sp, sr = pose['spine']
        for n, share in SPINE_SHARE.items():
            cur = cur @ eul(sy * share, sp * share, sr * share)
            put(n, cur)
        chest = R['Spine2']
        self._head(pose, chest, put, P)
        for s in SIDES:
            self._leg(s, pose, R, P, G, put)
        for s in SIDES:
            self._arm(s, pose, chest, R, P, G, put, weapon)
        return R, P, G

    # -- head
    def _head(self, pose, chest, put, P):
        extra = eul(*pose.get('head', (0, 0, 0)))
        w = float(np.atleast_1d(pose.get('look_w', 0))[0])
        rel = np.eye(3)
        yaw = pitch = 0.0
        if w > 1e-3 and pose.get('look') is not None:
            eye = self.rig.P0['Head'] - self.rig.P0['Spine2']
            here = P['Spine2'] + chest @ eye
            d = chest.T @ nrm(np.asarray(pose['look'], float) - here)
            yaw = max(-70.0, min(70.0, math.degrees(math.atan2(d[0], max(1e-6, d[2])) if d[2] > 0 else math.copysign(math.pi / 2, d[0]))))
            pitch = max(-50.0, min(45.0, math.degrees(-math.asin(max(-1, min(1, d[1]))))))
        rel = eul(yaw * w * 0.42, pitch * w * 0.42, 0)
        neck = chest @ rel @ eul(*(0.4 * np.asarray(pose.get('head', (0, 0, 0)), float)))
        put('Neck', neck)
        put('Head', neck @ eul(yaw * w * 0.58, pitch * w * 0.58, 0) @ eul(*(0.6 * np.asarray(pose.get('head', (0, 0, 0)), float))))

    # -- legs: the ball of the foot is placed, the heel follows from the pitch
    def _leg(self, s, pose, R, P, G, put):
        rig, P0 = self.rig, self.rig.P0
        up, lo, ft, toe = s + 'UpLeg', s + 'Leg', s + 'Foot', s + 'ToeBase'
        c = pose['foot' + s[0]]          # x, y, z of the ball relative to rest, yaw, pitch (heel up), toe pitch
        Rf = ry(c[3]) @ rx(c[4])
        ball = P0[toe] + np.array(c[:3], float)
        ankle = ball + Rf @ (P0[ft] - P0[toe])
        put(up, R['Hips'])
        hip = P[up]
        l1, l2 = rig.len[s][2], rig.len[s][3]
        D = ankle - hip
        full = np.linalg.norm(D)
        d = min(full, (l1 + l2) * 0.9985)
        self.err['leg' + s[0]] = full - d
        u = D / full
        knee = np.asarray(pose.get('knee' + s[0], (0, 0, 0)), float)   # yaw of the knee, free pole offset
        fwd = nrm(0.55 * (R['Hips'] @ np.array([0, 0, 1.0])) + 0.45 * (ry(c[3]) @ np.array([0, 0, 1.0])) @ np.eye(3)
                  + np.array([0, 1e-4, 0]))
        if abs(R['Hips'][1, 2]) > 0.55 or c[4] > 60:                   # lying or kneeling: the pelvis decides alone
            fwd = R['Hips'] @ np.array([0, 0, 1.0])
        fwd = nrm(fwd + knee)
        v = nrm(fwd - (fwd @ u) * u)
        a = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
        h = math.sqrt(max(0.0, l1 * l1 - a * a))
        K = hip + u * a + v * h
        A = hip + u * d
        hinge = nrm(np.cross(v, u))
        y1, y2 = nrm(K - hip), nrm(A - K)
        for n, y, at in ((up, y1, hip), (lo, y2, K)):
            G[n] = cols(hinge, y, np.cross(hinge, y))
            R[n] = G[n] @ rig.G0[n].T
            P[n] = at
        R[ft] = Rf
        G[ft] = Rf @ rig.G0[ft]
        P[ft] = A
        tp = c[5] if len(c) > 5 else 0.0
        Rt = ry(c[3]) @ rx(min(c[4], 0) + tp) if c[4] < 60 else Rf @ rx(tp)
        R[toe] = Rt
        G[toe] = Rt @ rig.G0[toe]
        P[toe] = A + Rf @ (P0[toe] - P0[ft])

    # -- arms: either the hand holds the weapon or it reaches a free target
    def _arm(self, s, pose, chest, R, P, G, put, weapon):
        rig, P0 = self.rig, self.rig.P0
        k = s[0]
        sg = 1.0 if s == 'Left' else -1.0          # +x side of the body
        sh, ar, fo, ha = s + 'Shoulder', s + 'Arm', s + 'ForeArm', s + 'Hand'
        l1, l2 = rig.len[s][0], rig.len[s][1]
        free = pose['hand' + k]                    # target relative to the shoulder in the chest frame (figure units)
        hold = float(np.atleast_1d(pose.get('hold' + k, 0))[0]) if weapon is not None else 0.0
        pole_c = np.asarray(pose.get('pole' + k, (0.55 * sg, -0.75, -0.45)), float)
        wrist_e = np.asarray(pose.get('wrist' + k, (0, 0, 0)), float)
        put(sh, chest)
        base = P[sh] + chest @ (P0[ar] - P0[sh])
        world_free = pose.get('reach' + k)         # absolute target in figure space, blended by the 4th component
        target = base + chest @ np.asarray(free[:3], float)
        if world_free is not None and world_free[3] > 1e-3:
            target = target + (np.asarray(world_free[:3], float) - target) * world_free[3]
        if hold < 0.5:
            target = np.array([target[0], max(target[1], 0.022), target[2]])
        Gh = None
        swivel = self.swivel.get(k, 0.0)
        if hold > 0.5:
            swivel = self._best_swivel(k, lambda d: self._arm_once(s, pose, chest, R, P, put, weapon, target, base, hold, pole_c, wrist_e, d)[-1])
        elif abs(swivel) > 0.1:
            swivel *= 0.85
        self.swivel[k] = swivel
        A, E, Wc, Ga, F0, Gh, y2, tw = self._arm_once(s, pose, chest, R, P, put, weapon, target, base, hold, pole_c, wrist_e, swivel, True)
        G[ar], P[ar] = Ga, A
        R[ar] = Ga @ rig.G0[ar].T
        ft = 0.5 * tw                                                   # the forearm carries half the twist, never jumping
        if k in self.fore:
            step = 11 * 60 / FPS
            ft = self.fore[k] + max(-step, min(step, ft - self.fore[k]))
        self.fore[k] = ft
        G[fo] = F0 @ ry(ft)
        P[fo] = E
        R[fo] = G[fo] @ rig.G0[fo].T
        G[ha], P[ha] = Gh, Wc
        R[ha] = Gh @ rig.G0[ha].T
        self.err['twist' + k] = tw
        self.err['bend' + k] = math.degrees(math.acos(max(-1, min(1, float(y2 @ Gh[:, 1])))))

    def _best_swivel(self, k, twist):
        """Turns the elbow around the shoulder-hand line until the wrist is no longer wrung."""
        last = self.swivel.get(k)
        self.passes = 2
        if abs(last or 0.0) < 1.5 and abs(twist(0.0)) < 55:
            self.passes = 6
            return (last or 0.0) * 0.7
        best, cost = 0.0, 1e9
        for d in range(-120, 121, 20):
            tw = twist(float(d))
            c = max(0.0, abs(tw) - 55) ** 2 + 0.16 * d * d + (0.0 if last is None else 0.9 * (d - last) ** 2)
            if c < cost:
                best, cost = float(d), c
        self.passes = 6
        if last is not None:
            best = last + (best - last) * 0.30
        return best

    def _arm_once(self, s, pose, chest, R, P, put, weapon, target, base, hold, pole_c, wrist_e, swivel, final=False):
        rig, P0 = self.rig, self.rig.P0
        k = s[0]
        sg = 1.0 if s == 'Left' else -1.0
        sh, ar, fo, ha = s + 'Shoulder', s + 'Arm', s + 'ForeArm', s + 'Hand'
        l1, l2 = rig.len[s][0], rig.len[s][1]
        Gh = None
        for it in range(self.passes):
            W = target
            if hold > 1e-3:
                W = target + (weapon['wrist'][s] - target) * hold if Gh is not None or 'wrist' in weapon and s in weapon['wrist'] else target
            v = chest.T @ nrm(W - base)
            lift = max(-0.35, min(1.0, v[1])) * (26 if v[1] > 0 else 8)
            fore = v[2] * 16
            S = ry(-sg * fore) @ rz(sg * lift)
            put(sh, chest @ S)
            put(ar, R[sh])
            A = P[ar]
            D = W - A
            full = np.linalg.norm(D)
            d = max(abs(l1 - l2) + 0.02, min(full, (l1 + l2) * 0.997))
            self.err['arm' + k] = full - d if full > d else 0.0
            self.err['near' + k] = max(0.0, 0.13 - full)                   # hand on top of its own shoulder
            u = D / max(full, 1e-6)
            q = chest @ pole_c
            pv = nrm(q - (q @ u) * u)
            if swivel:
                sr, cr = math.sin(math.radians(swivel)), math.cos(math.radians(swivel))
                pv = pv * cr + np.cross(u, pv) * sr
            if final and k in self.elbow:                                  # the elbow swings round at a human speed
                pv = follow([chest @ d for d in self.elbow[k]], u, pv, 9 * 60 / FPS)
            a = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
            h = math.sqrt(max(0.0, l1 * l1 - a * a))
            low = 0.020 - (A + u * a)[1]                                   # the elbow stays above the board
            if pv[1] * h < low and h > 1e-4:
                top = math.sqrt(max(1e-6, 1 - u[1] * u[1]))
                e1 = (np.array([0, 1.0, 0]) - u[1] * u) / top
                e2 = np.cross(u, e1)
                c1 = max(-1.0, min(1.0, low / h / top))
                pv = c1 * e1 + math.copysign(math.sqrt(1 - c1 * c1), float(pv @ e2)) * e2
            E = A + u * a + pv * h
            Wc = A + u * d
            hinge = nrm(np.cross(pv, u))
            zc = hinge if s == 'Right' else -hinge
            y1, y2 = nrm(E - A), nrm(Wc - E)
            Ga = cols(np.cross(y1, zc), y1, zc)
            F0 = cols(np.cross(y2, zc), y2, zc)
            Gfree = F0 @ ry(wrist_e[0]) @ rx(wrist_e[1]) @ rz(wrist_e[2])
            if hold > 1e-3:
                Gg, wrist = self._grip(s, weapon, y2)
                weapon['wrist'][s] = wrist
                Gh = Gg if hold > 0.999 else q2m(slerp(m2q(Gfree), m2q(Gg), smooth(hold)))
            else:
                Gh = Gfree
                break
        if final:
            self.elbow[k] = [chest.T @ u, chest.T @ pv]
            if hold > 1e-3:
                self.hand[k] = self.around
            else:
                self.hand.pop(k, None)
        return A, E, Wc, Ga, F0, Gh, y2, swing_twist_y(F0.T @ Gh)

    def _grip(self, s, weapon, fore):
        """Hand orientation that holds the shaft: the shaft lies across the palm, the fingers follow the forearm."""
        g = self.rig.grip
        a = weapon['axis'] * weapon.get('thumb', {}).get(s, 1.0)      # towards the thumb
        e = fore - (fore @ a) * a
        lean = max(-0.38, min(0.38, float(fore @ a)))
        bias = weapon.get('palm', {}).get(s)
        e = nrm(e)
        if bias is not None:                                          # optional: where the fingers should point
            b = bias[:3] - (bias[:3] @ a) * a
            if np.linalg.norm(b) > 1e-3:
                e = nrm(e * (1 - bias[3]) + nrm(b) * bias[3])
        if s[0] in self.hand:
            e = follow(self.hand[s[0]], a, e, 8 * 60 / FPS)
        self.around = [a, e]
        y = nrm(e + lean * a)
        x = -a if s == 'Right' else a
        x = nrm(x - (x @ y) * y)
        z = np.cross(x, y)
        m = cols(x, y, z)
        return m, weapon['point'][s] - m @ np.array([0, g['y'], g['z']])


def slerp(a, b, t):
    d = float(a @ b)
    if d < 0:
        b, d = -b, -d
    if d > 0.9995:
        q = a + (b - a) * t
        return q / np.linalg.norm(q)
    th = math.acos(d)
    return (math.sin((1 - t) * th) * a + math.sin(t * th) * b) / math.sin(th)


# ---------------------------------------------------------------- one authored clip
class Clip:
    """Collects channels, solves every frame, keeps world positions for the partner and the preview."""

    DEFAULT = {
        'hips': (0, 0, 0), 'hips_r': (0, 0, 0), 'spine': (0, 0, 0), 'head': (0, 0, 0), 'look_w': 0,
        'footL': (0, 0, 0, 0, 0, 0), 'footR': (0, 0, 0, 0, 0, 0), 'kneeL': (0, 0, 0), 'kneeR': (0, 0, 0),
        'handL': (0.07, -0.27, 0.05), 'handR': (-0.07, -0.27, 0.05),
        'poleL': (0.55, -0.35, -0.75), 'poleR': (-0.55, -0.35, -0.75),
        'wristL': (0, 0, 0), 'wristR': (0, 0, 0), 'holdL': 0, 'holdR': 0,
    }

    def __init__(self, figure, side, stand, length):
        self.rig = Rig(figure)
        # the figure the channels are written for; other figures get them scaled to their own legs and arms
        self.ref = Rig('white-' + figure.split('-')[1] if side > 0 else 'black-pawn')
        self.pl = Placed(self.rig, side, stand)
        self.n = int(round(length * FPS)) + 1
        self.t = np.arange(self.n) / FPS
        self.ch = {}
        self.travel = np.zeros(self.n)             # metres from the stand along f
        self.weapon = None
        self.extra = {}

    def set(self, **kw):
        for name, keys in kw.items():
            self.ch[name] = keys if isinstance(keys, np.ndarray) else chan(keys if isinstance(keys, list) else [(0, keys)], self.t)
        return self

    def add(self, name, arr):
        base = self.ch.get(name)
        if base is None:
            base = chan([(0, self.DEFAULT.get(name, np.zeros(arr.shape[1])))], self.t)
        self.ch[name] = base + arr
        return self

    def get(self, name):
        return self.ch.get(name)

    def spring(self, name, freq, damp, t0=0.0):
        a = self.ch[name]
        i = int(t0 * FPS)
        s = spring(a[i:], freq, damp)
        self.ch[name] = np.concatenate([a[:i], s])
        return self

    def fit(self, pose):
        own, ref = self.rig, self.ref
        if own.name == ref.name:
            return
        r = own.P0['Hips'][1] / ref.P0['Hips'][1]
        h = r * np.asarray(pose['hips'], float)
        low = min(0.100, ref.P0['Hips'][1] + float(pose['hips'][1]))       # a lying body is as thick as it is
        h[1] = max(h[1], low - own.P0['Hips'][1])
        pose['hips'] = h
        ra = sum(own.len['Left'][:2]) / sum(ref.len['Left'][:2])
        for k, s in (('L', 'Left'), ('R', 'Right')):
            c = np.array(pose['foot' + k], float)
            b, o = ref.P0[s + 'ToeBase'], own.P0[s + 'ToeBase']
            c[0], c[1], c[2] = r * (b[0] + c[0]) - o[0], r * c[1], r * (b[2] + c[2]) - o[2]
            pose['foot' + k] = c
            pose['hand' + k] = np.asarray(pose['hand' + k], float) * ra

    FLOOR = {'LeftLeg': 0.032, 'RightLeg': 0.032, 'Hips': 0.080, 'Spine2': 0.055, 'LeftFoot': 0.02, 'RightFoot': 0.02}

    def solve(self):
        sol = Solver(self.pl)
        self.frames, self.errs = [], []
        for i in range(self.n):
            pose = {k: v for k, v in self.DEFAULT.items()}
            for k, v in self.ch.items():
                if not k.startswith('w_'):
                    pose[k] = v[i]
            if 'look_world' in self.ch:
                pose['look'] = self.pl.local(self.ch['look_world'][i])
            for k in 'LR':
                rw = self.ch.get('reach_world' + k)
                if rw is not None:
                    pose['reach' + k] = np.append(self.pl.local(rw[i][:3]), rw[i][3])
            w = self.weapon_at(i) if self.weapon else None
            self.fit(pose)
            state = dict(sol.swivel), dict(sol.elbow), dict(sol.fore), dict(sol.hand)
            for _ in range(4):
                sol.swivel, sol.elbow, sol.fore, sol.hand = (dict(d) for d in state)
                R, P, G = sol.solve(pose, w)
                need = max(lim - P[j][1] for j, lim in self.FLOOR.items())
                if need < 0.0015:
                    break
                h = np.array(pose['hips'], float)                          # nobody sinks into the board
                h[1] += need * 1.05
                pose['hips'] = h
            self.frames.append(dict(P=P, G=G, w=w))
            self.errs.append(dict(sol.err))
        return self

    # weapon: channels w_pos (metres, duel space: the right hand's grip), w_dir (towards the tip), w_edge, w_left (offset)
    def weapon_at(self, i):
        c, pl, s = self.ch, self.pl, self.rig.scale
        ax = nrm(c['w_dir'][i])
        pos = c['w_pos'][i]
        ed = c['w_edge'][i] if 'w_edge' in c else np.array([1.0, 0, 0])
        x = ed - (ed @ ax) * ax
        x = nrm(x) if np.linalg.norm(x) > 1e-4 else nrm(np.cross(ax, [0.3, 0.2, 1.0]))
        m = cols(x, ax, np.cross(x, ax))
        gl = float(c['w_left'][i][0]) if 'w_left' in c else 0.02
        gr = float(c['w_right'][i][0]) if 'w_right' in c else 0.0
        o = pl.local(pos)
        a = pl.dirl(ax)
        w = dict(axis=a, point={'Left': o + a * gl / s, 'Right': o + a * gr / s}, thumb=self.weapon.get('thumb', {}), palm={},
                 world_pos=pos, world_m=m)
        for k, side in (('L', 'Left'), ('R', 'Right')):
            if 'w_palm' + k in c:
                b = c['w_palm' + k][i]
                w['palm'][side] = np.append(pl.dirl(b[:3]), b[3])
        w['wrist'] = {k: v - 0.05 * pl.dirl([0, 0, 1.0]) * 0 for k, v in w['point'].items()}
        return w

    def world(self, i, joint):
        return self.pl.world(self.frames[i]['P'][joint])

    def report(self):
        out = {}
        for i, e in enumerate(self.errs):
            for k, v in e.items():
                lim = {'nea': 0.005, 'arm': 0.012, 'leg': 0.012, 'twi': 135, 'ben': 78}[k[:3]]
                if (abs(v) if k[:3] in ('twi',) else v) > lim:
                    o = out.setdefault(k, [])
                    o.append((round(self.t[i], 2), round(float(v), 3)))
        txt = []
        for k, v in out.items():
            worst = max(v, key=lambda p: abs(p[1]))
            txt.append(f'{k}: {len(v)}f {v[0][0]}..{v[-1][0]} worst {worst[1]}@{worst[0]}')
        low = {}
        floor = {'Head': 0.055, 'LeftHand': 0.012, 'RightHand': 0.012, 'LeftForeArm': 0.018, 'RightForeArm': 0.018, 'LeftLeg': 0.03,
                 'RightLeg': 0.03, 'Spine2': 0.055, 'Hips': 0.06, 'LeftFoot': 0.02, 'RightFoot': 0.02}
        for i, f in enumerate(self.frames):
            for j, lim in floor.items():
                d = lim - f['P'][j][1]
                if d > 0.004 and d > low.get(j, (0, 0))[0]:
                    low[j] = (round(float(d), 3), round(self.t[i], 2))
        pops = {}
        for j in ('LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'LeftHand', 'RightHand', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg'):
            p = self.rig.j[j]['parent']
            last = None
            for i, f in enumerate(self.frames):
                m = f['G'][p].T @ f['G'][j]
                if last is not None:
                    d = math.degrees(math.acos(max(-1, min(1, (np.trace(last.T @ m) - 1) / 2)))) * FPS / 60
                    if d > 24 and d > pops.get(j, (0, 0))[0]:
                        pops[j] = (round(d), round(self.t[i], 2))
                last = m
        if pops:
            txt.append('POP deg/frame: ' + ', '.join(f'{k} {v[0]}@{v[1]}' for k, v in pops.items()))
        if low:
            txt.append('below ground: ' + ', '.join(f'{k} {v[0]}@{v[1]}' for k, v in low.items()))
        return '; '.join(txt) or 'clean'

    # ---- export: local quaternions, Hips position, weapon local to the right hand (figure units)
    def bake(self):
        rig = self.rig
        Q = np.zeros((self.n, len(EXPORT), 4))
        H = np.zeros((self.n, 3))
        WQ, WP = np.zeros((self.n, 4)), np.zeros((self.n, 3))
        rootG, rootP = rig.G0[rig.root], rig.P0[rig.root]
        for i, f in enumerate(self.frames):
            G, P = f['G'], f['P']
            for c, n in enumerate(EXPORT):
                p = rig.j[n]['parent']
                Q[i, c] = m2q((rootG if p == rig.root else G[p]).T @ G[n])
            hp = P['Hips'].copy()
            hp[2] -= self.travel[i] / rig.scale * self.pl.side * self.pl.side
            H[i] = rootG.T @ (hp - rootP)
            if f['w']:
                Gh, Ph = G['RightHand'], P['RightHand']
                wm = self.pl.flip @ f['w']['world_m']
                WQ[i] = m2q(Gh.T @ wm)
                WP[i] = Gh.T @ (self.pl.local(f['w']['world_pos']) - Ph)
        for arr in (Q, WQ[:, None, :]):
            for c in range(arr.shape[1]):
                for i in range(1, self.n):
                    if arr[i, c] @ arr[i - 1, c] < 0:
                        arr[i, c] *= -1
        return dict(quat=Q, hips=H, wq=WQ if self.weapon else None, wp=WP if self.weapon else None)


def pin(a, v, j1, j2, mix, t0, t1, fade=.08, weapon_share=1.0, offset=0.0):
    """Keeps the wound (between j1 and j2 of the victim) on the weapon axis from t0 to t1.

    weapon_share moves the weapon (and the attacker's hands with it), the rest moves the victim's hips."""
    for _ in range(3):
        sw, sh = np.zeros((a.n, 3)), np.zeros((v.n, 3))
        for i in range(v.n):
            w = np.clip((v.t[i] - t0) / fade + 1, 0, 1) * np.clip((t1 - v.t[i]) / fade + 1, 0, 1)
            if w <= 0:
                continue
            w = w * w * (3 - 2 * w)
            f = v.frames[i]
            p = v.pl.world(f['P'][j1] * (1 - mix) + f['P'][j2] * mix + f['G'][j1] @ np.array([0, 0, offset]))
            g = a.frames[i]['w']
            o, d = g['world_pos'], g['world_m'][:, 1]
            miss = p - (o + d * ((p - o) @ d))
            sw[i] = miss * w * weapon_share
            sh[i] = v.pl.dirl(-miss) / v.rig.scale * w * (1 - weapon_share)
        a.ch['w_pos'] = a.ch['w_pos'] + sw
        v.ch['hips'] = v.ch['hips'] + sh
        if v.weapon:
            v.ch['w_pos'] = a.ch['w_pos']
        a.solve()
        v.solve()


def settle(a, lock=(), rounds=5, near=0.17):
    """Keeps the hands on the weapon and the weapon off the shoulders: within reach, never on top of a joint.

    The weapon gives way, except in the time spans `lock` (blade in the victim), where the body does."""
    m = np.zeros(a.n)
    for t0, t1 in lock:
        m = np.maximum(m, np.array([smooth((t - t0) / .08 + 1) * smooth((t1 - t) / .08 + 1) for t in a.t]))
    n = int(round(.05 * FPS))
    win = np.hanning(2 * n + 3)[1:-1]
    win /= win.sum()
    for _ in range(rounds):
        a.solve()
        need = np.zeros((a.n, 3))
        for i, f in enumerate(a.frames):
            fwd = f['G']['Spine2'] @ a.rig.G0['Spine2'].T @ np.array([0, 0, 1.0])
            for k, s in (('L', 'Left'), ('R', 'Right')):
                h = a.ch.get('hold' + k)
                if h is None or h[i][0] < .5:
                    continue
                D = f['w']['wrist'][s] - f['P'][s + 'Arm']
                full = np.linalg.norm(D)
                top = sum(a.rig.len[s][:2]) * .985
                if full > top:
                    need[i] -= D / full * (full - top)
                elif full < near:
                    need[i] += nrm(D / max(full, 1e-6) + .8 * fwd) * (near - full)
        if np.abs(need).max() < .004:
            break
        need = np.stack([np.convolve(np.pad(need[:, c], (n, n), 'edge'), win, 'valid') for c in range(3)], 1) * 1.15
        a.ch['w_pos'] = a.ch['w_pos'] + (need @ a.pl.flip.T) * a.rig.scale * (1 - m)[:, None]
        a.ch['hips'] = a.ch['hips'] - need * m[:, None] * a.ref.P0['Hips'][1] / a.rig.P0['Hips'][1]
    a.solve()


# ---------------------------------------------------------------- authoring helpers
def foot(rig, s, x, z, yaw=0, pitch=0, y=0.0, toe=0):
    """Channel value for a foot whose ball stands at (x, z) of figure space, y above the ground pose."""
    b = rig.P0[('Left' if s == 'L' else 'Right') + 'ToeBase']
    return (x - b[0], y, z - b[2], yaw, pitch, toe)


def leg_rel(rig, s, hips, hips_r, rel, yaw=0, pitch=0):
    """Ball of the foot given in the pelvis frame (for flying, hanging and lying bodies)."""
    b = rig.P0[('Left' if s == 'L' else 'Right') + 'ToeBase']
    p = rig.P0['Hips'] + np.asarray(hips, float) + eul(*hips_r) @ np.asarray(rel, float) - b
    return (p[0], p[1], p[2], yaw, pitch, 0)


def turned(yaw, x, z, about=(0, 0)):
    """(x, z) of a body frame that is turned by yaw and stands at `about`."""
    v = ry(yaw) @ np.array([x, 0, z])
    return about[0] + v[0], about[1] + v[2]
