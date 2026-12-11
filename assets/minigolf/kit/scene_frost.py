"""Frost probe scene (MIT License): a snow island in a pale ice sea, cold daylight, lanterns."""

import random

from mathutils import Vector, noise

from . import lane as lane_mod, materials, palette, props_frost, stage
from .compose import Composer, cup_dip, fbm, lane_bed
from .island import Layer, Outline, build_island, build_water, smoothstep
from .palette import mix

WORLD = "frost"
WATER_Z = -1.1
CAMERA = dict(target=(0.3, 0.6, 0.6), distance=15.4, azimuth=-24.0, elevation=37.0, shift=(0.0, 0.0))
BAKE = dict(samples_bake=160, distance=1.5, tint=(0.12, 0.16, 0.24), gamma=1.0)


def build(sc, quick=False):
    comp = Composer(WORLD, seed=31)
    pal = palette.get(WORLD)
    rng = random.Random(13)
    off = Vector((rng.uniform(-40, 40), rng.uniform(-40, 40), 0.0))
    lane = lane_mod.Lane(length=7.0, amp=0.62, origin=(0.0, 0.0))
    comp.lane = lane
    outline = Outline(center=(0.8, 0.5), half=(6.4, 4.9), power=3.0, wobble=0.05, seed=11)
    comp.outline = outline

    def surface(x, y, edge):
        z = 0.07 * fbm(x, y, 0.33, off) + 0.03 * fbm(x, y, 1.0, off * 1.3)
        z *= smoothstep(edge, 0.1, 1.1)
        z -= 0.06 * (1.0 - smoothstep(edge, 0.0, 0.32))
        z = lane_bed(lane, x, y, z)
        return cup_dip(lane, x, y, z)

    comp.ground = lambda x, y: surface(x, y, -outline.contains_signed(x, y))

    snow_d, snow, snow_l = pal.c("snow_dark"), pal.c("snow"), pal.c("snow_light")
    ice, ice_l, ice_d = pal.c("ice"), pal.c("ice_light"), pal.c("ice_deep")

    def ground_color(x, y, z, edge):
        n = fbm(x, y, 0.9, off * 0.7)
        c = mix(snow_d, snow, min(1.0, max(0.0, 0.5 + 0.9 * n)))
        c = mix(c, snow_l, 0.5 * smoothstep(fbm(x, y, 0.5, off * 2.1), 0.1, 0.5))
        patches = smoothstep(fbm(x, y, 0.38, off * 2.9), 0.08, 0.4)
        c = mix(c, mix(ice, ice_l, 0.5 + 0.5 * n), 0.55 * patches)               # polished ice fields
        d, _ = lane.nearest(x, y)
        c = mix(c, snow_d, 0.4 * (1.0 - smoothstep(d, 1.0, 2.0)))                # trodden snow along the lane
        c = mix(c, ice_d, 0.55 * (1.0 - smoothstep(edge, 0.05, 0.8)))            # blue rime at the shore
        return c

    layers = [
        Layer(-0.22, mix(snow, ice_l, 0.25), snow_d, off=0.07, bulge=0.04, noise_amp=0.015, steps=3),
        Layer(-0.6, ice_l, ice, off=0.04, bulge=0.03, noise_amp=0.02, steps=4, ledge=0.04, speck=(snow_l, 0.35)),
        Layer(WATER_Z, ice, ice_d, off=0.2, bulge=0.04, noise_amp=0.04, steps=3, ledge=0.06,
              blocks=(1.1, pal.c("stone_dark"), 0.0)),
        Layer(-1.9, pal.c("stone_dark"), pal.c("black"), off=0.12, bulge=0.0, noise_amp=0.03, steps=2),
    ]
    nx, ny = (56, 48) if quick else (88, 76)
    island, waterline = build_island(outline, nx, ny, surface, ground_color, layers, WATER_Z, seed=9)
    island.data.materials.append(materials.get("matte"))
    comp.add(island)
    comp.island_obj = island

    def ice_color(x, y, offset):
        light, mid, deep, far = ice_l, ice, ice_d, pal.c("snow_light")
        if offset < 0.9:
            c = mix(light, mid, smoothstep(offset, 0.1, 0.9))
        elif offset < 4.0:
            c = mix(mid, deep, smoothstep(offset, 0.9, 4.0))
        else:
            c = mix(deep, far, smoothstep(offset, 4.0, 14.0))
        n = noise.noise(Vector((x * 0.7, y * 0.7, 3.0)) + off)
        c = (c[0] * (1 + 0.06 * n), c[1] * (1 + 0.06 * n), c[2] * (1 + 0.05 * n), 1.0)
        f = (1.0 - smoothstep(offset, 0.03, 0.24)) * (0.65 + 0.35 * noise.noise(Vector((x * 3.0, y * 3.0, 1.0)) + off))
        return mix(c, pal.c("foam"), min(1.0, f))                              # white rime where the ice meets the snow
    offsets = [0.0, 0.07, 0.16, 0.3, 0.5, 0.78, 1.15, 1.6, 2.2, 3.0, 4.0, 5.2, 6.8, 8.8, 11.5, 15, 20, 28, 40, 60]
    sea = build_water(waterline, outline.center, WATER_Z, ice_color, offsets)
    sea.data.materials.append(materials.get("water", bump=0.05))
    comp.add(sea, "pass")

    # lane ------------------------------------------------------------------
    lane_obj = lane_mod.build_lane(WORLD, "stone", lane, seed=7, flag=("lantern", "lantern"),
                                   collar=("gold_dark", "gold_light"), tee=("felt", "felt_light"))
    comp.add(lane_obj)
    comp.add(lane_mod.build_ball(WORLD, lane, stripe="ice"))

    place_props(comp, pal, lane)
    lighting(sc, pal)
    c = CAMERA
    stage.add_camera(sc, c["target"], c["distance"], c["azimuth"], c["elevation"], shift=c["shift"])
    return comp


def place_props(comp, pal, lane):
    rng = random.Random(21)
    taken = [(lane.pos(t).x, lane.pos(t).y, 1.25) for t in [i / 14 for i in range(15)]]
    P = props_frost.PROPS

    def free(x, y, r):
        return all((x - tx) ** 2 + (y - ty) ** 2 >= (r + tr) ** 2 for tx, ty, tr in taken)

    def put(key, obj, x, y, r=0.5, **kw):
        comp.place(obj, x, y, **kw)
        comp.record(key, obj)
        taken.append((x, y, r))
        return obj

    # hero ------------------------------------------------------------------
    put("glacier", P["glacier"](seed=3), 3.7, 1.7, 2.6, yaw=-18.0, sink=0.08)
    # medium props around the lane
    put("pine", P["pine"](seed=2), -3.5, 2.5, 1.1, yaw=30.0, sink=0.05)
    put("pine2", P["pine2"](seed=4), -2.9, -2.5, 0.9, yaw=110.0, sink=0.04)
    put("icearch", P["icearch"](seed=5), -4.5, 0.5, 1.2, yaw=-40.0, sink=0.03)
    put("igloo", P["igloo"](seed=6), -1.5, 4.0, 1.2, yaw=15.0, sink=0.03)
    put("snowman", P["snowman"](seed=7), -1.9, -2.7, 0.55, yaw=20.0, sink=0.02)
    put("lantern", P["lantern"](seed=8), 2.4, -3.2, 0.4, yaw=0.0, sink=0.02)
    put("lantern", P["lantern"](seed=9), 1.6, -2.9, 0.4, yaw=0.0, sink=0.02)
    put("sign", P["sign"](seed=10), 1.5, -1.5, 0.45, yaw=-24.0, sink=0.02)
    put("post", P["post"](seed=11), -1.6, -1.1, 0.2, yaw=0.0, sink=0.02)
    put("snowboulder", P["snowboulder"](seed=12), 1.5, 2.3, 0.8, yaw=120.0, sink=0.03)
    put("frozenrock", P["frozenrock"](seed=13), -4.3, -1.9, 0.7, yaw=60.0, sink=0.03)
    # scatter
    for i in range(4):
        for _ in range(40):
            x, y = rng.uniform(-5.0, 6.2), rng.uniform(-4.0, 4.8)
            if comp.outline.contains_signed(x, y) < -0.7 and free(x, y, 0.6):
                put("snowdrift", P["snowdrift"](seed=20 + i), x, y, 0.7, yaw=rng.uniform(0, 360), sink=0.01)
                break
    for i in range(3):
        for _ in range(40):
            x, y = rng.uniform(-4.8, 5.8), rng.uniform(-3.8, 4.6)
            if comp.outline.contains_signed(x, y) < -1.0 and free(x, y, 0.5):
                put("icecrystal", P["icecrystal"](seed=30 + i), x, y, 0.5, yaw=rng.uniform(0, 360), sink=0.01)
                break
    for i in range(3):
        for _ in range(40):
            x, y = rng.uniform(-5.0, 6.2), rng.uniform(-4.0, 4.8)
            if comp.outline.contains_signed(x, y) < -0.7 and free(x, y, 0.5):
                put("icicle", P["icicle"](seed=40 + i), x, y, 0.5, yaw=rng.uniform(0, 360), sink=0.01)
                break
    for i in range(12):
        for _ in range(40):
            x, y = rng.uniform(-5.0, 6.2), rng.uniform(-4.0, 4.8)
            if comp.outline.contains_signed(x, y) < -0.5 and free(x, y, 0.25):
                put("pebble", P["pebble"](seed=60 + i), x, y, 0.25, yaw=rng.uniform(0, 360), sink=0.02)
                break


def lighting(sc, pal):
    stage.add_sun(sc, "kit-key", -46.0, 36.0, 3.6, (1.0, 0.96, 0.92), angle_deg=3.0)
    stage.add_sun(sc, "kit-rim", 150.0, 18.0, 1.6, (0.62, 0.78, 1.0), angle_deg=6.0)      # the cold sky behind
    stage.set_sky(sc, [(-0.3, (0.42, 0.52, 0.68, 1)), (0.05, (0.34, 0.44, 0.60, 1)), (0.45, (0.18, 0.26, 0.40, 1)),
                       (1.0, (0.08, 0.12, 0.22, 1))], 0.9)
