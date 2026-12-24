"""Build and render the candy valley of the Lollipop chat theme.

The valley is rendered once in layers from the place of the chat's camera. The runtime puts every layer on a relief made of its
depth, so the picture keeps its film quality and still has space. Moving things (lollipop discs, chocolate, train, bears, clouds)
are not in the layers.

Run (Blender 5.3):
  blender -b --factory-startup -P build_valley.py -- --work DIR --look [--width 1280] [--samples 48]     one picture of everything
  blender -b --factory-startup -P build_valley.py -- --work DIR --layer all [--samples 200]              the layers with their depth
Then: py -3.13 -I pack_valley.py --work DIR --out ui/3d/chat-lollipop/v1
"""
import argparse
import json
import math
import os
import sys
import time

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402

import valley_look as look  # noqa: E402
import valley_shapes as shape  # noqa: E402

SUN = Vector((-0.52, 0.70, 0.50)).normalized()
ASPECT = 2.4
HEIGHT = 2160
LAYERS = ("hills", "bridge", "ground", "left", "right")
T0 = time.time()
SPAN = 2 * shape.HALF
SPLIT = 16.5             # distance at which the land changes from the layer of the hills to that of the ground

# The big lollipops turn at runtime; here only their sticks. x, distance, height of the centre, radius, lean, stick colours
LOLLIES = [
    dict(name="berry", x=-3.28, y=7.0, z=2.98, r=0.86, lean=0.10, foot=-3.62, stick=("#d3173a", "#fff4ec")),
    dict(name="orange", x=-3.30, y=9.8, z=4.02, r=0.92, lean=0.05, foot=-3.62, stick=("#e0453c", "#fff6ee")),
    dict(name="mint", x=-3.72, y=12.2, z=2.95, r=0.76, lean=-0.03, foot=-3.86, stick=("#d3173a", "#fff4ec")),
    dict(name="grape", x=4.78, y=8.8, z=2.42, r=0.50, lean=-0.10, foot=4.98, stick=("#8b4bc4", "#fff4fb")),
]


def log(*a):
    print("[valley %6.1fs]" % (time.time() - T0), *a, flush=True)


def ground(x, y):
    return float(shape.terrain(np.array([x]), np.array([y]))[0])


class Valley:
    def __init__(self, fine):
        self.rng = np.random.default_rng(20261224)
        self.fine = fine
        L = look
        self.m = dict(
            powder=L.powder(), crystal=L.crystal(), rosy=L.crystal("rosy", (1.0, 0.72, 0.82), 0.24), wall=L.marsh("wall", "#ffc3d3"), marsh=L.marsh("stalk"), cap=L.marsh("cap", "#fff0e8", "#f277a6"), cane=L.striped("cane"),
            choc=L.gloss("choc", "#4a2013", 0.10, wave=0.25), sauce=L.gloss("sauce", "#6b3218", 0.22, coat=0.4), cherry=L.gloss("cherry", "#c30d22", 0.06, 0.10), nougat=L.nougat(),
            biscuit=L.biscuit(), caramel=L.gloss("caramel", "#c77a1e", 0.14, 0.05), moss=L.gloss("moss", "#b7b04e", 0.45, 0.05, coat=0.0), berry_syrup=L.gloss("syrup", "#cf2350", 0.18, 0.08, coat=0.4), whip=L.cream("whip", "#fff8f1", "#fff1e6", 0.25),
            strawberry=L.cream("strawberry", "#f58ba6", "#ffd0d9"), pistachio=L.cream("pistachio", "#a6dcb4", "#d8f2d3"), vanilla=L.cream("vanilla", "#ffe3ad", "#fff4d8"),
            peach=L.cream("peach", "#ffb48c", "#ffe0c8"), blue=L.cream("blueberry", "#b6a3e6", "#e2d6fa"),
            pink=L.fluff("pink", "#f277a2", "#ffd3e0"), mint=L.fluff("mint", "#7fd8bd", "#dcf7ea"), lilac=L.fluff("lilac", "#b78be0", "#ecdcfb"))
        self.jelly = [L.jelly("j-berry", "#dc2442", "#ff4a3c"), L.jelly("j-lemon", "#f7b21c", "#ffb92e"), L.jelly("j-lime", "#7fc06a", "#a8e070"),
                      L.jelly("j-orange", "#f2701f", "#ff8a28"), L.jelly("j-pink", "#ee6b94", "#ff7f92"), L.jelly("j-plum", "#9358bb", "#bd70e8")]
        self.sugared = {"left": [], "right": [], "ground": [], "hills": []}
        self.caps = {}

    # --- single things ----------------------------------------------------------------------------------------------
    def drop(self, layer, x, y, r, flavour, sink=0.0, z=None):
        v, f = shape.gumdrop(self.rng, 128 if r / y > 0.02 else 56)
        z = ground(x, y) if z is None else z
        o = look.mesh("gumdrop", v, f, self.jelly[flavour], layer, at=(x, y, z - sink * r), scale=r, turn=self.rng.random() * 6.28,
                      lean=(self.rng.normal() * 0.10, self.rng.normal() * 0.10))
        if layer in self.sugared:
            self.sugared[layer].append(o)
        return o

    def heap(self, layer, x, y, n, spread, size, flavours=(0, 1, 2, 3, 4), avoid=0.12):
        done = []
        for _ in range(n * 30):
            if len(done) >= n:
                break
            r = size * (0.55 + 0.75 * self.rng.random())
            px, py = x + self.rng.normal() * spread, y + self.rng.normal() * spread * 0.7
            if any(math.hypot(px - a, py - b) < (r + c) * 0.92 for a, b, c in done) or shape.river_distance(np.array([px]), np.array([py]))[0] < r * 0.8 + avoid - 0.1:
                continue
            done.append((px, py, r))
            self.drop(layer, px, py, r, int(self.rng.choice(flavours)), 0.08)

    def toadstool(self, layer, x, y, size, height=1.0, cap=0.72, turn=0.0, z=None):
        (sv, sf), (cv, cf) = shape.mushroom(self.rng, height, cap)
        z = ground(x, y) if z is None else z
        lean = (self.rng.normal() * 0.05, self.rng.normal() * 0.05)
        look.mesh("stalk", sv, sf, self.m["marsh"], layer, at=(x, y, z), scale=size, turn=turn, lean=lean)
        o = look.mesh("cap", cv, cf, self.m["cap"], layer, at=(x, y, z), scale=size, turn=turn, lean=lean)
        self.caps.setdefault(layer, []).append(o)

    def grass(self, layer, x, y, size, n=1, spread=0.2):
        for _ in range(n):
            px, py = x + self.rng.normal() * spread, y + self.rng.normal() * spread
            if shape.river_distance(np.array([px]), np.array([py]))[0] < 0.10:
                continue
            v, f = shape.tuft(self.rng, 22, 1.0)
            look.mesh("tuft", v, f, self.m["moss"], layer, at=(px, py, ground(px, py) - 0.01), scale=size * (0.7 + 0.6 * self.rng.random()))

    def boulder(self, layer, x, y, z, scale, turn=0.0):
        v, f = shape.rock(self.rng, 6 if self.fine else 5)
        look.mesh("rock", v, f, self.m["nougat"], layer, at=(x, y, z), scale=scale, turn=turn, lean=(self.rng.normal() * 0.12, self.rng.normal() * 0.12))

    def stick(self, layer, foot, top, r, colours):
        p, radii = shape.round_ends(np.linspace(foot, top, 40), r)
        v, f, uv = shape.tube(p, radii, 40)
        look.mesh("stick", v, f, look.striped("stick" + colours[0], *colours, turns=0.42 / r * 0.42), layer, uv=uv)

    def lolly(self, layer, x, y, h, r, colours, turn=0.0):
        """Small lollipop that stands still."""
        z = ground(x, y)
        self.stick(layer, (x, y, z - 0.1), (x, y, z + h), r * 0.10, ("#e2476a", "#fff4ec"))
        v, f = shape.ball(5)
        flat = v * np.array([1, 0.2, 1]) / np.maximum(1e-6, (np.abs(v) ** 3).sum(1, keepdims=True) ** (1 / 3)) ** 0.35
        look.mesh("sweet", flat, f, look.swirl("swirl%d" % len(bpy.data.materials), *colours, wind=1.6 + self.rng.random()), layer, at=(x, y, z + h), scale=r, turn=turn)

    def tree(self, layer, x, y, size, kind):
        z = ground(x, y)
        bend = self.rng.normal() * 0.08
        t = np.linspace(0, 1, 14)
        path = np.stack([x + bend * size * np.sin(t * 2.2), np.full(14, y), z - 0.05 + t * size * 0.95], 1)
        v, f, uv = shape.tube(path, size * (0.055 - 0.025 * t), 14)
        look.mesh("trunk", v, f, self.m["caramel"], layer, uv=uv)
        top = path[-1]
        v, f = shape.fluff(self.rng, 7 if self.fine else 6)
        look.mesh("fluff", v, f, self.m[kind], layer, at=top + (0, 0, 0.20 * size), scale=(size * 0.62, size * 0.62, size * 0.54), turn=self.rng.random() * 6.28)

    def sundae(self, x, y, z, r, flavour, top=None, cream=False, cherry=False, sprinkles=False):
        v, f = shape.scoop(self.rng, 7 if self.fine else 6)
        turn = self.rng.random() * 6.28
        o = look.mesh("scoop", v, f, self.m[flavour], "hills", at=(x, y, z), scale=r, turn=turn)
        for i in range(5 if sprinkles else 0):
            look.grains(self.rng, [o], self.jelly[i], "hills", lambda p, n: 60.0 * (n[:, 2] > 0.1), lambda p: np.full(len(p), 0.010 * r), 130, "sprinkle", long=4.0)
        if top:
            sv, sf = shape.sauce(self.rng, v, f)
            look.mesh("sauce", sv, sf, self.m[top], "hills", at=(x, y, z), scale=r, turn=turn)
        if cream:
            cv, cf = shape.whip()
            look.mesh("whip", cv, cf, self.m["whip"], "hills", at=(x, y, z + 0.62 * r), scale=r * 0.86, turn=turn)
        if cherry:
            b, bf = shape.ball(5)
            look.mesh("cherry", b * (1, 1, 0.94), bf, self.m["cherry"], "hills", at=(x, y, z + 1.78 * r), scale=0.21 * r)
            t = np.linspace(0, 1, 20)
            stem = np.stack([0.16 * t ** 2, 0 * t, 0.18 + 0.46 * t], 1) * r + (x, y, z + 1.78 * r)
            sv, sf, _ = shape.tube(stem, 0.014 * r * (1 + 0.6 * t ** 6), 12)
            look.mesh("stem", sv, sf, self.m["caramel"], "hills")

    # --- the parts of the picture -----------------------------------------------------------------------------------
    def hills(self):
        S = self.sundae
        S(17.6, 33, 3.4, 5.6, "strawberry", "sauce", True, True)
        S(12.4, 27.5, 2.6, 3.4, "pistachio", None, sprinkles=True)
        S(20.5, 27, 2.0, 4.2, "vanilla", "berry_syrup")
        S(8.7, 37, 1.9, 3.7, "strawberry", "sauce")
        S(12.6, 47, 3.6, 6.2, "peach", None, True, sprinkles=True)
        S(23, 45, 3.0, 8.0, "blue", "sauce", True)
        S(5.6, 52, 1.0, 3.6, "vanilla", None)
        S(-11.5, 44, 1.6, 4.6, "strawberry", None, True, sprinkles=True)
        S(-17.5, 38, 2.0, 5.0, "blue", None, sprinkles=True)
        S(-22, 47, 2.4, 7.4, "vanilla", "sauce", True, True)
        S(-6.4, 58, 1.2, 4.2, "peach", None)
        S(-28, 36, 1.4, 5.4, "pistachio", "berry_syrup")
        S(30, 38, 1.4, 6.0, "peach", "berry_syrup", True, True)
        for x, y, s, k in ((9.7, 23.5, 1.9, "pink"), (11.2, 24.5, 2.3, "mint"), (15.6, 23.5, 2.2, "pink"), (18.3, 23.2, 2.6, "lilac"), (6.3, 26, 1.6, "lilac"), (21, 22.5, 2.4, "pink"),
                           (-8.6, 24, 1.8, "pink"), (-11, 26, 2.4, "mint"), (-14.5, 24, 2.6, "pink"), (-6.8, 31, 1.6, "lilac"), (-18, 25, 2.8, "lilac")):
            self.tree("hills", x, y, s, k)

    def bridge(self):
        path = shape.spline(shape.TRACK, 260)
        side = np.gradient(path, axis=0)
        side = np.stack([side[:, 1], -side[:, 0], np.zeros(len(path))], 1)
        side /= np.linalg.norm(side, axis=1, keepdims=True)
        # Deck: a slab of nougat between two rims of sugar.
        section = np.array([(-0.56, 0.02), (-0.58, -0.17), (-0.46, -0.29), (0.46, -0.29), (0.58, -0.17), (0.56, 0.02), (0.44, 0.05), (-0.44, 0.05)])
        rows = path[:, None] + side[:, None] * section[None, :, 0:1] + np.array([0, 0, 1.0]) * (section[None, :, 1:2] - 0.10)
        n, k = rows.shape[:2]
        i = np.arange(n * k).reshape(n, k)
        j = np.roll(i, -1, 1)
        deck = np.stack([i[:-1], j[:-1], j[1:], i[1:]], -1).reshape(-1, 4)
        wob = 0.018 * shape.fbm(rows[..., 0] * 6, rows[..., 1] * 6, rows[..., 2] * 6, 3, 3)
        look.mesh("deck", (rows + wob[..., None]).reshape(-1, 3), deck, self.m["biscuit"], "bridge")
        for s in (-1, 1):
            rim = path + side * 0.54 * s + (0, 0, -0.050)
            v, f, _ = shape.tube(rim, 0.082 * (1 + 0.16 * shape.noise(np.arange(n) * 0.5, s, 0, 8)), 16)
            look.mesh("rim", v, f, self.m["cap"], "bridge")
            v, f, _ = shape.tube(path + side * 0.21 * s + (0, 0, -0.024), 0.024, 10)
            look.mesh("rail", v, f, self.m["sauce"], "bridge")
        step = np.linspace(0, n - 1, 92).astype(int)
        for q in step:
            a = path[q] + side[q] * -0.36 + (0, 0, -0.052)
            b = path[q] + side[q] * 0.36 + (0, 0, -0.052)
            v, f, _ = shape.tube(np.linspace(a, b, 4), 0.036, 8)
            look.mesh("tie", v, f, self.m["biscuit"], "bridge")
        for q in np.linspace(4, n - 5, 64).astype(int):       # sugar pearls on the rim that faces the chat
            c = path[q] + side[q] * 0.60 + (0, 0, -0.02) if side[q][1] < 0 else path[q] - side[q] * 0.60 + (0, 0, -0.02)
            v, f = shape.ball(4)
            look.mesh("pearl", v, f, self.jelly[int(q) % 5], "bridge", at=c, scale=0.062)
        # Arches of candy cane under it, in two rows.
        length = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
        end = length[212]
        tops = [int(np.argmin(np.abs(length - s))) for s in np.arange(end, 1.5, -1.80)][::-1]
        for a, b in zip(tops[:-1], tops[1:]):
            for s in (-0.38, 0.38):
                p0, p1 = path[a] + side[a] * s, path[b] + side[b] * s
                mid, half = (p0 + p1) / 2, np.linalg.norm((p1 - p0)[:2]) / 2 - 0.07
                along = (p1 - p0) / np.linalg.norm((p1 - p0)[:2])
                along[2] = 0
                spring = min(p0[2], p1[2]) - 0.42 - half * 0.92
                feet = [ground(*(mid + along * half * e)[:2]) - 0.25 for e in (-1, 1)]
                t = np.linspace(math.pi, 0, 40)
                arc = mid[None] * (1, 1, 0) + along[None] * (half * np.cos(t))[:, None] + np.array([0, 0, 1.0]) * (spring + half * 0.92 * np.sin(t))[:, None]
                legs = [np.linspace((*(mid - along * half)[:2], feet[0]), arc[0], 16)[:-1], np.linspace(arc[-1], (*(mid + along * half)[:2], feet[1]), 16)[1:]]
                pts = np.vstack([legs[0], arc, legs[1]])
                v, f, uv = shape.tube(shape.spline(pts[::3], 130), 0.142, 32)
                look.mesh("arch", v, f, self.m["cane"], "bridge", uv=uv)
                wide = mid[None] * (1, 1, 0) + along[None] * (np.linspace(-1.09, 1.09, 40) * half)[:, None]
                under = spring + half * 0.92 * np.sqrt(np.clip(1 - np.linspace(-1.09, 1.09, 40) ** 2, 0, 1)) - 0.02
                over = np.interp(np.linspace(0, 1, 40), [0, 1], [p0[2], p1[2]]) - 0.33
                rowz = under[None] + (np.maximum(over, under + 0.02) - under)[None] * np.linspace(0, 1, 10)[:, None]
                normal = np.array([along[1], -along[0], 0.0])
                bulge = 0.035 * shape.fbm(wide[None, :, 0] * 3, wide[None, :, 1] * 3, rowz * 3, 3, 5)
                wall = wide[None] + normal[None, None] * (np.sign(s) * -0.02 + bulge)[..., None] + np.array([0, 0, 1.0]) * rowz[..., None]
                i4 = np.arange(400).reshape(10, 40)
                look.mesh("wall", wall.reshape(-1, 3), np.stack([i4[:-1, :-1], i4[:-1, 1:], i4[1:, 1:], i4[1:, :-1]], -1).reshape(-1, 4), self.m["wall"], "bridge")
        # Mouth of the tunnel: a ring of cane in the flank.
        q = 232
        c, d = path[q], np.gradient(path, axis=0)[q]
        turn = math.atan2(d[1], d[0]) - math.pi / 2
        t = np.linspace(-0.25, math.pi + 0.25, 60)
        ring = np.stack([np.cos(t) * 0.86, 0 * t, np.sin(t) * 1.06 + 0.16], 1)
        rot = np.array([[math.cos(turn), -math.sin(turn), 0], [math.sin(turn), math.cos(turn), 0], [0, 0, 1]])
        v, f, uv = shape.tube(ring @ rot.T + c, 0.14, 24)
        look.mesh("portal", v, f, self.m["cane"], "bridge", uv=uv)
        self.tunnel = c, turn

    def lay_ground(self):
        columns, rows = (2000, 1700) if self.fine else (1000, 800)
        v, f = shape.terrain_grid(columns, rows)
        row = v[f[:, 0], 1]
        # Cut the tunnel out of the flank.
        c, turn = self.tunnel
        self.ground = look.mesh("ground", v, f[row < SPLIT], self.m["powder"], "ground")
        self.land = look.mesh("land", v, f[row > SPLIT - 0.4], self.m["powder"], "hills")
        x, y = v[:, 0], v[:, 1]
        dark = look.Graph("dark")
        dark.principled(Base_Color=look.srgb("#3a1a14"), Roughness=0.8)
        t = np.linspace(0, math.pi, 30)
        mouth = np.vstack([np.stack([np.cos(t) * 0.80, 0 * t - 0.02, np.sin(t) * 1.00 + 0.16], 1), [[-0.80, -0.02, -0.24], [0.80, -0.02, -0.24]]])
        rot = np.array([[math.cos(turn), -math.sin(turn), 0], [math.sin(turn), math.cos(turn), 0], [0, 0, 1]])
        look.mesh("mouth", mouth @ rot.T + c, [list(range(30)) + [30, 31]], dark.mat, "bridge")
        # Chocolate: only light and reflections in these pictures, the moving river is drawn at runtime.
        gx, gy = np.meshgrid(np.linspace(0.5, 8.0, 160), np.linspace(2.4, 15.6, 260), indexing="ij")
        i = np.arange(gx.size).reshape(gx.shape)
        quads = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4)
        d = shape.river_distance(gx, gy).reshape(-1)
        quads = quads[(d[quads] < 0.45).any(1)]
        self.river = look.mesh("river", np.stack([gx, gy, np.full(gx.shape, shape.LEVEL)], -1).reshape(-1, 3), quads, self.m["choc"], "river")
        F = shape.FALL
        t = np.linspace(0, 1, 40)
        curve = np.stack([F["y"] + 0.35 - 0.62 * np.sin(t * 1.35) ** 0.8 - 0.10 * t, F["top"] - 0.10 - 2.15 * t ** 1.55], 1)
        u = np.linspace(-1, 1, 60)
        sheet = np.stack([F["x"] + u[None] * F["half"] * (1 + 0.10 * t[:, None]), np.repeat(curve[:, :1], 60, 1), np.repeat(curve[:, 1:], 60, 1)], -1)
        i = np.arange(2400).reshape(40, 60)
        look.mesh("fall", sheet.reshape(-1, 3), np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], -1).reshape(-1, 4), self.m["choc"], "river")
        self.curve = curve

    def middle(self):
        """Rock, trees and sweets on the ground between ten and twenty steps away."""
        side = lambda y: "hills" if y > SPLIT else "ground"
        B, F = self.boulder, shape.FALL
        for x, y, z, s, t in ((F["x"] - 1.32, 14.95, 0.95, (0.62, 0.70, 1.10), 0.3), (F["x"] + 1.34, 15.0, 1.0, (0.60, 0.72, 1.15), 1.2), (F["x"] - 1.75, 14.35, 0.38, (0.70, 0.60, 0.62), 0.8),
                              (F["x"] + 1.75, 14.2, 0.42, (0.75, 0.62, 0.70), 2.1), (F["x"] + 2.6, 14.9, 1.05, (0.9, 0.8, 1.0), 0.2), (F["x"] - 2.35, 15.3, 0.95, (0.8, 0.8, 0.9), 1.9),
                              (F["x"] + 3.9, 14.6, 0.95, (1.0, 0.9, 1.1), 1.1), (F["x"] - 0.45, 15.75, 1.62, (0.34, 0.4, 0.42), 1.0), (F["x"] + 5.4, 15.2, 1.2, (1.2, 0.9, 1.2), 0.6)):
            B("ground", x, y, z, s, t)
        H = self.heap
        H("ground", 3.75, 13.4, 9, 0.50, 0.30)
        H("ground", 7.6, 12.8, 10, 0.55, 0.34)
        H("ground", 1.45, 9.4, 7, 0.32, 0.20)
        H("ground", 1.35, 11.8, 6, 0.40, 0.22)
        H("ground", 6.6, 11.0, 7, 0.45, 0.24)
        H("ground", -2.1, 13.5, 7, 0.60, 0.20)
        H("ground", -5.2, 14.2, 9, 0.80, 0.30)
        H("hills", -1.4, 19.6, 6, 0.80, 0.24)
        H("hills", 1.0, 18.4, 6, 0.60, 0.26)
        for x, y, r, c in ((4.7, 15.75, 0.24, 0), (7.35, 15.7, 0.26, 1), (7.8, 15.9, 0.20, 2), (4.25, 15.9, 0.18, 4), (8.7, 15.6, 0.28, 0), (9.6, 15.8, 0.25, 3)):
            self.drop("ground", x, y, r, c, 0.05)
        for x, y, s, k in ((8.6, 14.0, 1.5, "pink"), (9.9, 13.2, 1.7, "pink"), (2.6, 14.9, 1.25, "pink"), (-6.6, 15.5, 1.5, "pink"), (-7.9, 13.6, 1.7, "lilac"), (0.5, 21.5, 1.3, "pink"), (-3.4, 21.0, 1.4, "mint"),
                           (8.2, 16.3, 1.0, "mint"), (11.3, 14.6, 1.9, "lilac"), (-9.8, 15.2, 1.9, "pink")):
            self.tree(side(y), x, y, s, k)
        P = [("#e8375e", "#ffe9ef"), ("#ff9a2f", "#fff1d6"), ("#45b98c", "#e9fbef"), ("#9a63d8", "#f6eaff"), ("#ff6fa0", "#fff0f4")]
        for x, y, h, r, c in ((-2.55, 15.4, 1.25, 0.42, 4), (-1.75, 16.8, 1.0, 0.34, 1), (-4.6, 17.6, 1.9, 0.60, 0), (-6.2, 19.0, 2.1, 0.66, 2), (-0.6, 23.0, 1.1, 0.40, 0), (7.9, 13.6, 1.35, 0.40, 1),
                              (2.05, 16.2, 1.0, 0.33, 3), (-8.4, 18.2, 2.5, 0.8, 3), (10.6, 14.2, 1.7, 0.5, 4)):
            self.lolly(side(y), x, y, h, r, P[c], self.rng.normal() * 0.35)
        G = self.grass
        for x, y, s, n in ((1.55, 9.8, 0.20, 5), (1.6, 11.6, 0.22, 5), (-2.6, 12.4, 0.24, 6), (6.6, 11.4, 0.26, 6), (3.6, 13.9, 0.26, 5), (8.2, 13.2, 0.30, 7), (-1.6, 15.8, 0.24, 6), (4.4, 15.9, 0.26, 4), (7.5, 15.9, 0.26, 5)):
            G("ground", x, y, s, n, 0.30)

    def left(self):
        T, H, G = self.toadstool, self.heap, self.grass
        T("left", -2.72, 6.25, 0.98, 0.92, 0.76)
        T("left", -3.32, 5.35, 0.44, 1.0, 0.74)
        T("left", -2.02, 5.95, 0.36, 1.05, 0.70)
        T("left", -2.06, 7.35, 0.40, 1.15, 0.70)
        T("left", -4.65, 7.9, 0.80, 1.1, 0.74)
        H("left", -2.95, 4.85, 4, 0.16, 0.20, (0, 3))
        H("left", -2.38, 4.70, 3, 0.10, 0.13, (1, 2, 4))
        H("left", -3.35, 6.3, 4, 0.16, 0.12, (0, 4))
        H("left", -2.25, 6.55, 5, 0.18, 0.085, (0, 4, 1))
        H("left", -4.0, 7.0, 6, 0.34, 0.20, (0, 3, 4))
        H("left", -3.1, 9.2, 9, 0.42, 0.17, (0, 1, 4, 5))
        H("left", -4.6, 10.3, 9, 0.60, 0.26, (0, 4, 3))
        H("left", -5.4, 6.2, 6, 0.40, 0.26, (0, 2, 5))
        for x, y, s, n in ((-2.55, 5.55, 0.15, 7), (-3.05, 5.9, 0.17, 6), (-1.98, 6.4, 0.13, 5), (-3.75, 6.6, 0.22, 7), (-2.6, 8.4, 0.17, 6), (-3.7, 9.0, 0.24, 8), (-2.75, 4.9, 0.12, 5), (-4.7, 6.6, 0.26, 7)):
            G("left", x, y, s, n, 0.17)
        for l in LOLLIES[:3]:
            z = ground(l["foot"], l["y"])
            a, b = np.array((l["foot"], l["y"], z - 0.15)), np.array((l["x"], l["y"], l["z"]))
            self.stick("left", a, a + (b - a) * (1 - 0.90 * l["r"] / np.linalg.norm(b - a)), l["r"] * 0.112, l["stick"])

    def right(self):
        H, G = self.heap, self.grass
        H("right", 1.42, 5.10, 4, 0.17, 0.23, (0, 1))
        H("right", 1.05, 5.65, 3, 0.13, 0.13, (4, 0, 2))
        H("right", 1.35, 6.9, 4, 0.16, 0.15, (0, 4, 1))
        H("right", 4.35, 6.6, 5, 0.26, 0.21, (2, 1, 0))
        H("right", 5.0, 8.4, 6, 0.36, 0.20, (0, 3, 4))
        H("right", 3.95, 9.4, 4, 0.18, 0.15, (0, 1, 5))
        self.toadstool("right", 4.95, 7.55, 0.50, 1.05, 0.72)
        self.toadstool("right", 5.55, 6.9, 0.36, 1.0, 0.70)
        for x, y, s, n in ((1.55, 5.75, 0.13, 6), (1.35, 6.35, 0.13, 6), (4.0, 7.4, 0.15, 6), (4.7, 7.0, 0.19, 7), (4.55, 8.9, 0.18, 6), (1.1, 4.95, 0.11, 5), (5.6, 8.1, 0.24, 8)):
            G("right", x, y, s, n, 0.16)
        l = LOLLIES[3]
        z = ground(l["foot"], l["y"])
        a, b = np.array((l["foot"], l["y"], z - 0.15)), np.array((l["x"], l["y"], l["z"]))
        self.stick("right", a, a + (b - a) * (1 - 0.90 * l["r"] / np.linalg.norm(b - a)), l["r"] * 0.112, l["stick"])

    def sugar(self):
        """Loose grains, denser on top and close to the camera."""
        m, rng, k = self.m["crystal"], self.rng, 1.0 if self.fine else 0.25
        up = lambda n: 0.35 + 0.65 * np.clip(n[:, 2] + 0.35, 0, 1)
        for layer in ("left", "right"):
            if self.sugared[layer]:
                look.grains(rng, self.sugared[layer], m, layer, lambda p, n: k * 26000 * up(n) * np.clip(6.0 / p[:, 1], 0, 1.2) ** 2, lambda p: 0.0027 * np.sqrt(p[:, 1] / 6.0), 700000)
            if self.caps.get(layer):
                near = lambda p: 0.0025 * np.sqrt(p[:, 1] / 6.0)
                look.grains(rng, self.caps[layer], m, layer, lambda p, n: k * 7000 * up(n) * np.clip(6.0 / p[:, 1], 0, 1.2) ** 2, near, 160000)
                look.grains(rng, self.caps[layer], self.m["rosy"], layer, lambda p, n: k * 16000 * np.clip(n[:, 2], 0, 1) * np.clip(6.0 / p[:, 1], 0, 1.2) ** 2, near, 260000)
        if self.sugared["ground"]:
            look.grains(rng, self.sugared["ground"], m, "ground", lambda p, n: k * 2600 * up(n), lambda p: np.full(len(p), 0.0075), 160000)
            look.grains(rng, self.sugared["hills"], m, "hills", lambda p, n: k * 1800 * up(n), lambda p: np.full(len(p), 0.009), 60000)
        def lying(p, n):
            d = shape.river_distance(p[:, 0], p[:, 1])
            patch = shape.smooth(-0.15, 0.45, shape.noise(p[:, 0] * 1.7, p[:, 1] * 1.7, 0.0, 77))
            return k * 7000 * (d > 0.05) * (0.22 + 0.8 * patch) * np.clip(5.5 / p[:, 1], 0, 1.3) ** 3
        look.grains(rng, [self.ground], m, "ground", lying, lambda p: 0.0023 * np.sqrt(p[:, 1] / 5.5), 700000, "lying")

    def build(self):
        self.hills()
        self.bridge()
        self.lay_ground()
        self.middle()
        self.left()
        self.right()
        self.sugar()
        log("built", len(bpy.data.objects), "objects")


def camera(scene, width, height):
    cam = bpy.data.cameras.new("chat")
    cam.sensor_fit = "VERTICAL"
    cam.angle = 2 * math.atan(shape.HALF)
    cam.clip_start, cam.clip_end = 0.5, 400
    o = bpy.data.objects.new("chat", cam)
    scene.collection.objects.link(o)
    o.location, o.rotation_euler = (0, 0, shape.EYE), (math.pi / 2, 0, 0)
    scene.camera = o
    r = scene.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = width, height, 100
    return o


def stand_in_discs(valley):
    """The big discs, only for judging the whole picture."""
    colours = dict(berry=("#d0123c", "#ff9db6"), orange=("#ff8a14", "#ffe0a0"), mint=("#3fae82", "#dff7e6"), grape=("#8a45c8", "#f0d8ff"))
    for l in LOLLIES:
        v, f = shape.ball(6)
        flat = v * np.array([1, 0.17, 1]) / np.maximum(1e-6, (np.abs(v) ** 3).sum(1, keepdims=True) ** (1 / 3)) ** 0.3
        o = look.mesh("disc", flat, f, look.swirl("disc-" + l["name"], *colours[l["name"]], arms=5, wind=2.0), "disc", at=(l["x"], l["y"], l["z"]), scale=l["r"], turn=0.18)
        o.visible_shadow = False


def linear(scene):
    scene.view_settings.view_transform = "Raw"
    scene.view_settings.look = "None"
    scene.render.image_settings.file_format = "OPEN_EXR"
    scene.render.image_settings.color_depth = "16"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.exr_codec = "ZIP"


def bounds(objects, pad=0.02):
    """Window of the layer in the picture, 0 to 1, from the lower left."""
    lo, hi = np.array([9.0, 9.0]), np.array([-9.0, -9.0])
    for o in objects:
        co = np.empty(len(o.data.vertices) * 3, dtype=np.float32)
        o.data.vertices.foreach_get("co", co)
        m = np.array(o.matrix_world)
        p = co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
        p = p[p[:, 1] > 1.0]
        if not len(p):
            continue
        u = np.stack([p[:, 0] / (SPAN * p[:, 1]) / ASPECT + 0.5, (p[:, 2] - shape.EYE) / (SPAN * p[:, 1]) + 0.5], 1)
        u = u[(u[:, 0] > -0.1) & (u[:, 0] < 1.1) & (u[:, 1] > -0.3)]
        if len(u):
            lo, hi = np.minimum(lo, u.min(0)), np.maximum(hi, u.max(0))
    lo, hi = np.clip(lo - (pad / ASPECT, pad), 0, 1), np.clip(hi + (pad / ASPECT, pad), 0, 1)
    return [float(x) for x in (*lo, *hi)]


def depth(scene, objects, window, cells):
    """Distance along the view for a grid over the window, 0 where the layer is empty."""
    names = {o.name for o in objects}
    for o in scene.objects:
        o.hide_viewport = o.name not in names and o.type == "MESH"
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    w, h = cells
    out = np.zeros((h, w), dtype=np.float32)
    eye = Vector((0, 0, shape.EYE))
    for j in range(h):
        v = window[1] + (window[3] - window[1]) * j / (h - 1)
        for i in range(w):
            u = window[0] + (window[2] - window[0]) * i / (w - 1)
            ray = Vector(((u - 0.5) * ASPECT * SPAN, 1.0, (v - 0.5) * SPAN)).normalized()
            hit, at, *_ = scene.ray_cast(graph, eye, ray)
            if hit:
                out[j, i] = at.y
    for o in scene.objects:
        o.hide_viewport = False
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", required=True)
    ap.add_argument("--look", action="store_true")
    ap.add_argument("--layer", choices=(*LAYERS, "all"))
    ap.add_argument("--width", type=int, default=1280)
    ap.add_argument("--samples", type=int, default=48)
    ap.add_argument("--aspect", type=float, default=16 / 9)
    ap.add_argument("--crop", help="x0,y0,x1,y1 of the look picture, from the lower left")
    ap.add_argument("--name", default="look")
    ap.add_argument("--scale", type=float, default=1.0)
    a = ap.parse_args(sys.argv[sys.argv.index("--") + 1:])
    os.makedirs(a.work, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    log("device", look.device(scene, a.samples))
    c = scene.cycles
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transmission_bounces, c.transparent_max_bounces = 10, 5, 4, 8, 8
    c.sample_clamp_indirect = 6.0
    c.use_adaptive_sampling, c.adaptive_threshold = True, 0.012 if a.layer else 0.04
    valley = Valley(fine=bool(a.layer) or a.width > 2000)
    valley.build()
    look.light(scene, SUN)
    bpy.context.view_layer.update()
    r = scene.render
    if a.look:
        camera(scene, a.width, round(a.width / a.aspect))
        stand_in_discs(valley)
        scene.view_settings.view_transform = "Khronos PBR Neutral"
        r.image_settings.file_format = "PNG"
        if a.crop:
            r.use_border = r.use_crop_to_border = True
            r.border_min_x, r.border_min_y, r.border_max_x, r.border_max_y = (float(x) for x in a.crop.split(","))
        r.filepath = os.path.join(a.work, a.name + ".png")
        bpy.ops.render.render(write_still=True)
        log("look", r.filepath)
        return
    height = round(HEIGHT * a.scale)
    camera(scene, round(height * ASPECT), height)
    r.film_transparent = True
    linear(scene)
    for name in LAYERS if a.layer == "all" else (a.layer,):
        layer(scene, valley, name, a.work)


def layer(scene, valley, name, work):
    """Render one layer and measure its depth."""
    r = scene.render
    parts = [o for o in scene.objects if o.type == "MESH"]
    own = [o for o in parts if o["layer"] == name]
    window = bounds(own)
    for o in parts:
        # The river cuts its shore into the ground, the land cuts the feet of the viaduct; all others only give light and shadow.
        cut = (o["layer"] == "river" and name == "ground") or (o in (valley.land, valley.ground) and name == "bridge")
        o.is_holdout, o.visible_camera = cut, cut or o["layer"] == name
    r.use_border = r.use_crop_to_border = True
    r.border_min_x, r.border_min_y, r.border_max_x, r.border_max_y = window
    r.filepath = os.path.join(work, name + ".exr")
    bpy.ops.render.render(write_still=True)
    picture = bpy.data.images.load(r.filepath)
    picture.colorspace_settings.name = "Non-Color"
    pixels = np.empty(len(picture.pixels), dtype=np.float32)
    picture.pixels.foreach_get(pixels)
    np.save(os.path.join(work, name + ".npy"), pixels.reshape(picture.size[1], picture.size[0], 4)[::-1].astype(np.float16))
    log("rendered", name, tuple(picture.size), window)
    bpy.data.images.remove(picture)
    os.remove(r.filepath)
    cells = max(16, round(336 * (window[2] - window[0]))), max(16, round(140 * (window[3] - window[1])))
    np.save(os.path.join(work, name + "-depth.npy"), depth(scene, own, window, cells))
    meta = dict(layer=name, window=window, eye=shape.EYE, half=shape.HALF, aspect=ASPECT, sun=list(SUN),
                track=shape.spline(shape.TRACK, 80).round(4).tolist(), river=shape._RIVER[::4].round(4).tolist(), fall=dict(shape.FALL, curve=valley.curve.round(4).tolist()),
                lollies=[dict(l, stick=None) for l in LOLLIES])
    with open(os.path.join(work, name + ".json"), "w") as f:
        json.dump(meta, f)
    log("done", name, cells)


if __name__ == "__main__":
    main()
