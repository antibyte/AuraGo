"""Trim-sheet textures (2048 px) for the galaxy research ship, numpy only.

Strips tile horizontally; rows must match ship_mesh.STRIPS.
"""
import os
import struct
import zlib

import numpy as np

from ship_mesh import STRIPS, TEX

N = int(TEX)


def write_png(path, rgb):
    h, w, c = rgb.shape
    raw = np.empty((h, w * c + 1), np.uint8)
    raw[:, 0] = 0
    raw[:, 1:] = rgb.reshape(h, -1)

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    head = struct.pack(">IIBBBBB", w, h, 8, 2 if c == 3 else 0, 0, 0, 0)
    with open(path, "wb") as fh:
        fh.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", head)
                 + chunk(b"IDAT", zlib.compress(raw.tobytes(), 6)) + chunk(b"IEND", b""))


def noise(rng, h, w, cell_y, cell_x):
    """Value noise in 0..1, periodic horizontally."""
    gy, gx = max(h // cell_y, 1) + 2, max(w // cell_x, 1)
    grid = rng.random((gy, gx))
    ys = np.arange(h) / cell_y
    xs = np.arange(w) * gx / w
    y0 = np.minimum(ys.astype(int), gy - 2)
    x0 = xs.astype(int) % gx
    fy = (ys - y0)[:, None]
    fx = (xs - xs.astype(int))[None, :]
    fy = fy * fy * (3 - 2 * fy)
    fx = fx * fx * (3 - 2 * fx)
    x1 = (x0 + 1) % gx
    a = grid[y0][:, x0] * (1 - fx) + grid[y0][:, x1] * fx
    b = grid[y0 + 1][:, x0] * (1 - fx) + grid[y0 + 1][:, x1] * fx
    return a * (1 - fy) + b * fy


def fbm(rng, h, w, cell, octaves=4):
    out, amp, total = 0, 1.0, 0.0
    for o in range(octaves):
        c = max(cell >> o, 1)
        out = out + noise(rng, h, w, c, c) * amp
        total += amp
        amp *= 0.55
    return out / total


class Sheet:
    def __init__(self):
        self.base = np.zeros((N, N, 3), np.float32)
        self.height = np.zeros((N, N), np.float32)
        self.rough = np.full((N, N), 0.55, np.float32)
        self.metal = np.full((N, N), 0.3, np.float32)
        self.emit = np.zeros((N, N, 3), np.float32)

    def rect(self, x0, y0, x1, y1, color=None, h=None, rough=None, metal=None, emit=None, add_h=None):
        if x1 <= x0 or y1 <= y0:
            return
        cols = np.arange(int(x0), int(x1)) % N
        ys = slice(max(int(y0), 0), min(int(y1), N))
        if color is not None:
            self.base[ys, cols] = np.asarray(color, np.float32) / 255.0
        if h is not None:
            self.height[ys, cols] = h
        if add_h is not None:
            self.height[ys, cols] += add_h
        if rough is not None:
            self.rough[ys, cols] = rough
        if metal is not None:
            self.metal[ys, cols] = metal
        if emit is not None:
            self.emit[ys, cols] = np.asarray(emit, np.float32) / 255.0

    def disc(self, cx, cy, r, color=None, h=None, emit=None, dome=True):
        ri = int(r) + 2
        ys = np.arange(int(cy) - ri, int(cy) + ri)
        xs = np.arange(int(cx) - ri, int(cx) + ri)
        ys = ys[(ys >= 0) & (ys < N)]
        yy, xx = np.meshgrid(ys, xs, indexing="ij")
        d = np.hypot(xx - cx, yy - cy) / r
        m = d < 1
        iy, ix = yy[m], xx[m] % N
        if color is not None:
            self.base[iy, ix] = np.asarray(color, np.float32) / 255.0
        if h is not None:
            self.height[iy, ix] += h * (np.sqrt(1 - d[m] ** 2) if dome else 1.0)
        if emit is not None:
            self.emit[iy, ix] = np.asarray(emit, np.float32) / 255.0


HULL_GREY = np.array((170, 172, 172), np.float32)


def plate_strip(s, rng):
    top, height = STRIPS["plate"]
    panels = []

    def split(x0, y0, x1, y1, depth):
        w, h = x1 - x0, y1 - y0
        small = w <= 300 and h <= 190
        if (w < 130 and h < 110) or (small and rng.random() < 0.55) or depth > 8:
            panels.append((x0, y0, x1, y1))
            return
        if w / 1.5 > h:
            c = x0 + int(w * rng.uniform(0.32, 0.68)) // 8 * 8
            split(x0, y0, c, y1, depth + 1)
            split(c, y0, x1, y1, depth + 1)
        else:
            c = y0 + int(h * rng.uniform(0.32, 0.68)) // 8 * 8
            split(x0, y0, x1, c, depth + 1)
            split(x0, c, x1, y1, depth + 1)

    for k in range(4):
        split(k * 512, top, (k + 1) * 512, top + height, 0)

    for x0, y0, x1, y1 in panels:
        w, h = x1 - x0, y1 - y0
        tone = HULL_GREY * rng.uniform(0.965, 1.035)
        roll = rng.random()
        rough, metal = rng.uniform(0.46, 0.54), 0.38
        accent = False
        if roll < 0.035:
            tone = HULL_GREY * rng.uniform(0.76, 0.84)
        elif roll < 0.043 and w < 220 and h < 140:
            tone = np.array((148, 122, 88), np.float32)
            accent = True
        elif roll < 0.2:
            tone = tone * np.array((1.015, 1.0, 0.97), np.float32)
        s.rect(x0, y0, x1, y1, tone, h=0.35, rough=rough, metal=metal)
        s.rect(x0 + 3, y0 + 3, x1 - 3, y1 - 3, h=0.8)
        s.rect(x0 + 5, y0 + 5, x1 - 5, y1 - 5, h=1.0)
        # seams
        for r in ((x0, y0, x1, y0 + 2), (x0, y0, x0 + 2, y1)):
            s.rect(*r, color=(44, 43, 42), h=-0.6, rough=0.85, metal=0.2)

        kind = rng.random()
        if kind < 0.34 and w > 50 and h > 40:  # rivet rows
            for x in range(x0 + 11, x1 - 8, 13):
                for y in (y0 + 10, y1 - 9):
                    s.disc(x, y, 2.4, color=tone * 0.82, h=0.7)
            if rng.random() < 0.4:
                for y in range(y0 + 23, y1 - 14, 13):
                    s.disc(x0 + 11, y, 2.4, color=tone * 0.82, h=0.7)
                    s.disc(x1 - 9, y, 2.4, color=tone * 0.82, h=0.7)
        elif kind < 0.45 and w > 70 and h > 50 and not accent:  # louvred vent
            vw, vh = min(w - 28, int(rng.uniform(30, 64))), min(h - 24, int(rng.uniform(26, 48)))
            vx = x0 + int(rng.uniform(12, max(13, w - vw - 12)))
            vy = y0 + int(rng.uniform(10, max(11, h - vh - 10)))
            s.rect(vx - 4, vy - 4, vx + vw + 4, vy + vh + 4, tone * 0.75, h=1.25)
            s.rect(vx, vy, vx + vw, vy + vh, (60, 58, 56), h=0.2, metal=0.6)
            for y in range(vy + 2, vy + vh - 3, 8):
                s.rect(vx + 3, y, vx + vw - 3, y + 4, (24, 24, 26), h=-0.7, rough=0.7)
        elif kind < 0.66 and w > 80 and h > 70:  # access hatch
            m = int(rng.uniform(14, 24))
            s.rect(x0 + m, y0 + m, x1 - m, y1 - m, (52, 50, 48), h=-0.2)
            s.rect(x0 + m + 3, y0 + m + 3, x1 - m - 3, y1 - m - 3, tone * 0.93, h=1.15)
            for x, y in ((x0 + m + 9, y0 + m + 9), (x1 - m - 9, y0 + m + 9),
                         (x0 + m + 9, y1 - m - 9), (x1 - m - 9, y1 - m - 9)):
                s.disc(x, y, 3.5, color=(70, 68, 66), h=0.6)
        elif kind < 0.74 and h > 60:  # doubler strip
            y = y0 + int(rng.uniform(0.2, 0.7) * h)
            s.rect(x0 + 6, y, x1 - 6, y + 14, tone * 0.88, h=1.45)
            for x in range(x0 + 14, x1 - 10, 22):
                s.disc(x, y + 7, 2.2, color=tone * 0.7, h=0.6)
        elif kind < 0.8 and w > 110 and h > 60:  # second plate layer
            s.rect(x0 + 16, y0 + 14, x0 + w // 2, y1 - 14, tone * 0.97, h=1.3)

    # weathering over the whole strip
    sl = slice(top, top + height)
    grime = fbm(rng, height, N, 256, 5)
    fine = fbm(rng, height, N, 24, 3)
    streak = noise(rng, height, N, 5, 340) * noise(rng, height, N, 90, 420)
    dirt = np.clip((streak - 0.24) * 2.6, 0, 1)
    shade = (0.9 + 0.19 * grime) * (0.94 + 0.12 * fine) * (1 - 0.24 * dirt)
    s.base[sl] *= shade[..., None].astype(np.float32)
    s.base[sl] *= (1 - np.clip(grime - 0.55, 0, 1)[..., None] * np.array((0.0, 0.12, 0.28))).astype(np.float32)
    s.rough[sl] = np.clip(s.rough[sl] + (grime - 0.5) * 0.3 + dirt * 0.25, 0.18, 0.95)
    # worn, polished edges next to seams
    h = s.height[sl]
    edge = np.clip(np.abs(h - np.roll(h, 4, 1)) + np.abs(h - np.roll(h, -4, 0))
                   + np.abs(h - np.roll(h, -4, 1)) + np.abs(h - np.roll(h, 4, 0)), 0, 1)
    wear = edge * np.clip((fbm(rng, height, N, 48, 4) - 0.46) * 5, 0, 1) * (h > 0.6)
    s.base[sl] = s.base[sl] * (1 - wear[..., None] * 0.6) + (np.array((214, 210, 204)) / 255) * wear[..., None] * 0.6
    s.rough[sl] = s.rough[sl] * (1 - wear) + 0.28 * wear
    s.metal[sl] = s.metal[sl] * (1 - wear) + 0.85 * wear
    s.height[sl] += ((fine - 0.5) * 0.08).astype(np.float32)


def window_colour(rng):
    t = rng.random() ** 0.8
    colour = np.array((255, 233, 196)) * (1 - t) + np.array((255, 166, 74)) * t
    return colour * rng.uniform(0.5, 1.0)


def window(s, rng, x, y, w, h, lit):
    s.rect(x - 4, y - 4, x + w + 4, y + h + 4, (112, 108, 102), h=1.2, rough=0.4, metal=0.7)
    s.rect(x, y, x + w, y + h, (14, 18, 24), h=-0.4, rough=0.08, metal=0.1)
    if not lit:
        return
    colour = window_colour(rng)
    for i in range(h):
        s.rect(x, y + i, x + w, y + i + 1, emit=colour * (1.0 - 0.45 * i / h))
    s.rect(x + 1, y + 1, x + w - 1, y + 4, emit=np.minimum(colour * 1.25, 255))
    if rng.random() < 0.5:  # furniture or blind silhouette
        bw = int(rng.uniform(0.3, 0.7) * w)
        bx = x + int(rng.uniform(0, w - bw))
        s.rect(bx, y + int(h * rng.uniform(0.6, 0.8)), bx + bw, y + h, emit=colour * 0.16)


def window_strips(s, rng):
    for name, count, rows, wide, tall in (("win", 72, (29, 67), 16, 24), ("win2", 96, (27, 64, 101), 12, 18)):
        top, height = STRIPS[name]
        s.rect(0, top, N, top + height, HULL_GREY * 0.8, h=1.0, rough=0.5, metal=0.4)
        pitch = N / count
        for r in rows:
            y0, y1 = top + r - tall // 2 - 6, top + r + tall // 2 + 6
            s.rect(0, y0, N, y1, (48, 46, 46), h=0.2, metal=0.6)
            lit = True
            for i in range(count):
                x = int(i * pitch + (pitch - wide) / 2)
                if i % 12 == 11:  # structural pillar
                    s.rect(x - 2, y0, x + wide + 2, y1, HULL_GREY * 0.74, h=1.4, metal=0.45)
                    continue
                if rng.random() < 0.22:
                    lit = rng.random() < 0.6
                window(s, rng, x, top + r - tall // 2, wide, tall, lit)
        s.rect(0, top, N, top + 3, (60, 58, 56), h=0.0)
        s.rect(0, top + height - 3, N, top + height, (60, 58, 56), h=0.0)


def glazing_strip(s, rng):
    """Ring promenades: three decks of narrow panes."""
    top, height = STRIPS["glaz"]
    s.rect(0, top, N, top + height, (16, 20, 27), h=0.0, rough=0.07, metal=0.15)
    cell = 32
    decks = ((9, 81), (91, 163), (173, 247))
    for y0, y1 in decks:
        lit, colour = True, window_colour(rng)
        a, b = top + y0, top + y1
        for i in range(N // cell):
            if rng.random() < 0.38:
                lit = rng.random() < 0.62
                colour = window_colour(rng)
            x0, x1 = i * cell, (i + 1) * cell
            if not lit:
                if rng.random() < 0.3:
                    s.rect(x0 + 8, a + 9, x1 - 8, a + 12, emit=(42, 70, 92))
                continue
            for y in range(a, b):
                k = (y - a) / (b - a)
                level = 0.72 - 0.5 * min(k * 1.5, 1.0) + (0.14 if k > 0.86 else 0.0)
                s.rect(x0, y, x1, y + 1, emit=colour * level)
            s.rect(x0 + 9, a + 3, x0 + 23, a + 7, emit=np.minimum(colour * 1.5, 255))
            roll = rng.random()
            px = x0 + int(rng.uniform(5, 16))
            if roll < 0.3:
                s.rect(px, b - int(rng.uniform(14, 28)), px + int(rng.uniform(8, 16)), b - 4, emit=colour * 0.1)
            elif roll < 0.4:
                for _ in range(6):
                    s.disc(px + rng.uniform(0, 9), b - rng.uniform(7, 22), rng.uniform(2.5, 5),
                           emit=np.array((64, 70, 40)) * rng.uniform(0.4, 1.1))
            elif roll < 0.55:
                s.rect(px, b - 22, px + 5, b - 4, emit=colour * 0.06)
                s.disc(px + 2.5, b - 26, 3.5, emit=colour * 0.06)
    frame = HULL_GREY * 0.58
    for y, h in ((0, 9), (81, 10), (163, 10), (247, 9)):
        s.rect(0, top + y, N, top + y + h, frame, h=1.3, rough=0.45, metal=0.6, emit=(0, 0, 0))
    for x in range(0, N, cell):
        wide = 8 if x % 128 == 0 else 3
        s.rect(x - wide // 2, top, x + wide - wide // 2, top + height, frame, h=1.3 if wide > 4 else 1.0,
               rough=0.45, metal=0.6, emit=(0, 0, 0))


def mech_strip(s, rng):
    top, height = STRIPS["mech"]
    s.rect(0, top, N, top + height, (48, 47, 49), h=0.0, rough=0.5, metal=0.75)
    # recessed bays with varied equipment
    x = 0
    while x < N:
        w = int(rng.uniform(70, 230))
        w = N - x if N - x - w < 70 else w
        y = top
        while y < top + height:
            h = int(rng.uniform(44, 150))
            h = top + height - y if top + height - y - h < 44 else h
            tone = np.array((62, 60, 60)) * rng.uniform(0.6, 1.5)
            s.rect(x + 3, y + 3, x + w - 3, y + h - 3, tone, h=rng.uniform(0.2, 1.4),
                   rough=rng.uniform(0.35, 0.65))
            kind = rng.integers(0, 5)
            if kind == 0:  # pipe bundle
                py = y + 8
                while py + 14 < y + h:
                    r = int(rng.integers(4, 10))
                    col = tone * rng.uniform(0.9, 1.7)
                    for i in range(-r, r + 1):
                        s.rect(x, py + r + i, x + w, py + r + i + 1, col, h=1.2 + 1.6 * np.sqrt(1 - (i / (r + 0.5)) ** 2))
                    for cx in range(x + 16, x + w - 8, 56):
                        s.rect(cx, py - 1, cx + 7, py + 2 * r + 2, col * 0.7, h=3.0)
                    py += 2 * r + 7
            elif kind == 1:  # grille
                for gx in range(x + 9, x + w - 9, 9):
                    s.rect(gx, y + 9, gx + 4, y + h - 9, (20, 20, 22), h=-0.5)
            elif kind == 2:  # stacked modules
                for gy in range(y + 8, y + h - 20, 24):
                    for gx in range(x + 8, x + w - 30, 38):
                        s.rect(gx, gy, gx + 30, gy + 17, tone * rng.uniform(0.8, 1.6), h=rng.uniform(1.2, 2.4))
                        if rng.random() < 0.05:
                            s.rect(gx + 4, gy + 6, gx + 8, gy + 9, emit=window_colour(rng) * 0.8)
            elif kind == 3:  # flange discs
                r = min(w, h) * 0.34
                s.disc(x + w / 2, y + h / 2, r, color=tone * 1.35, h=1.6, dome=False)
                s.disc(x + w / 2, y + h / 2, r * 0.6, color=tone * 0.6, h=-1.0, dome=False)
                for a in range(8):
                    s.disc(x + w / 2 + r * 0.8 * np.cos(a * 0.785), y + h / 2 + r * 0.8 * np.sin(a * 0.785),
                           3, color=tone * 1.8, h=0.7)
            else:  # armoured cover
                s.rect(x + 9, y + 9, x + w - 9, y + h - 9, tone * 1.7, h=2.0)
                for gx in range(x + 16, x + w - 14, 18):
                    s.disc(gx, y + 15, 2.5, color=tone, h=0.8)
                    s.disc(gx, y + h - 15, 2.5, color=tone, h=0.8)
            y += h
        x += w
    sl = slice(top, top + height)
    s.base[sl] *= (0.75 + 0.5 * fbm(rng, height, N, 128, 4))[..., None].astype(np.float32)


def small_strips(s, rng):
    top, height = STRIPS["clean"]
    s.rect(0, top, N, top + height, HULL_GREY * 1.02, h=1.0, rough=0.48, metal=0.35)
    for x in range(0, N, 96):
        s.rect(x, top, x + 2, top + height, (96, 94, 92), h=0.2)
    sl = slice(top, top + height)
    s.base[sl] *= (0.92 + 0.16 * fbm(rng, height, N, 96, 4))[..., None].astype(np.float32)

    top, height = STRIPS["glow"]
    s.rect(0, top, N, top + height, (44, 46, 54), h=1.0, rough=0.3, metal=0.9)
    ripple = 0.75 + 0.25 * noise(rng, height, N, 64, 14)
    for i in range(height):
        k = i / (height - 1)
        level = k ** 2.2
        s.emit[top + i] = (np.array((40, 130, 255)) / 255 * level)[None, :] * ripple[i][:, None]
    for x in range(0, N, 128):
        s.rect(x, top, x + 5, top + height, (20, 20, 24), h=0.0, emit=(0, 0, 0))

    top, height = STRIPS["metal"]
    s.rect(0, top, N, top + height, (78, 74, 72), h=1.0, rough=0.33, metal=0.9)
    for y, t in ((8, 3), (14, 3), (46, 5), (76, 3), (86, 3)):
        s.rect(0, top + y, N, top + y + t, (30, 29, 30), h=0.0, rough=0.6)
    for x in range(0, N, 128):
        s.rect(x, top, x + 3, top + height, (28, 27, 28), h=0.0)
        for y in (28, 62):
            s.disc(x + 14, top + y, 3.5, color=(110, 104, 98), h=0.8)
    sl = slice(top, top + height)
    heat = noise(rng, height, N, 60, 200)
    s.base[sl] *= (1 + (heat - 0.5)[..., None] * np.array((0.5, 0.2, -0.1))).astype(np.float32)
    s.base[sl] *= (0.8 + 0.4 * fbm(rng, height, N, 40, 4))[..., None].astype(np.float32)

    top, height = STRIPS["paint"]
    s.rect(0, top, N, top + height, (146, 118, 84), h=1.0, rough=0.5, metal=0.25)
    for x in range(0, N, 256):
        s.rect(x, top, x + 3, top + height, (74, 62, 48), h=0.0)
    sl = slice(top, top + height)
    chips = np.clip((fbm(rng, height, N, 20, 4) - 0.6) * 9, 0, 1)[..., None]
    s.base[sl] = (s.base[sl] * (1 - chips) + np.array((132, 130, 126)) / 255 * chips).astype(np.float32)
    s.base[sl] *= (0.8 + 0.36 * fbm(rng, height, N, 100, 4))[..., None].astype(np.float32)

    top, height = STRIPS["radia"]
    s.rect(0, top, N, top + height, (92, 96, 104), h=1.0, rough=0.38, metal=0.7)
    for x in range(0, N, 16):
        s.rect(x, top + 5, x + 6, top + height - 5, (40, 42, 48), h=0.0)
    for x in range(0, N, 256):
        s.rect(x, top, x + 8, top + height, (132, 128, 120), h=2.0)
    sl = slice(top, top + height)
    s.base[sl] *= (0.8 + 0.4 * fbm(rng, height, N, 80, 4))[..., None].astype(np.float32)

    top, height = STRIPS["solar"]
    s.rect(0, top, N, top + height, (150, 146, 136), h=1.0, rough=0.35, metal=0.85)
    for x in range(0, N, 32):
        for y in (3, 33):
            blue = np.array((20, 34, 76)) * rng.uniform(0.75, 1.35)
            s.rect(x + 2, top + y, x + 30, top + y + 28, blue, h=0.7, rough=0.16, metal=0.6)
            s.rect(x + 15, top + y, x + 16, top + y + 28, (96, 104, 130))


def generate(out_dir, seed=7):
    rng = np.random.default_rng(seed)
    s = Sheet()
    plate_strip(s, rng)
    window_strips(s, rng)
    glazing_strip(s, rng)
    mech_strip(s, rng)
    small_strips(s, rng)

    h = s.height
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5
    dy = np.zeros_like(h)
    dy[1:-1] = (h[2:] - h[:-2]) * 0.5
    nx, ny, nz = -dx * 1.5, dy * 1.5, np.ones_like(h)
    length = np.sqrt(nx * nx + ny * ny + nz * nz)
    normal = np.stack((nx / length, ny / length, nz / length), -1) * 0.5 + 0.5

    to8 = lambda a: (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)
    orm = np.stack((np.ones_like(h), s.rough, s.metal), -1)
    paths = {}
    for name, data in (("base", s.base), ("normal", normal), ("orm", orm), ("emissive", s.emit)):
        paths[name] = os.path.join(out_dir, "hull_%s.png" % name)
        write_png(paths[name], to8(data))
    return paths
