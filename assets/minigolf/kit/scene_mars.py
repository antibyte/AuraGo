"""Mars base probe scene (MIT License): a floating mesa of rust-red dust in a butterscotch sky.

The Mars world has no liquid at all, so the diorama is a floating basalt chunk (the same shape the dressed
courses use) hanging in the thin Martian air. The sun is a small white disc in a dusty sky, so the key light is
hard and the fill comes from the salmon haze; the small moon Phobos hangs in the background.

``build`` makes the probe scene (the diorama, the lane, the props and the light), ``lighting`` is the world
light the menu previews reuse and ``space``/``place_sky`` are the backdrop of the void world.
"""

import math
import random

from mathutils import Vector, noise

from . import colors, lane as lane_mod, materials, palette, props_mars, shapes, stage
from .compose import Composer, cup_dip, fbm, lane_bed
from .island import Layer, Outline, build_island, smoothstep
from .palette import mix

WORLD = "mars"
CAMERA = dict(target=(0.9, 0.6, 0.2), distance=16.0, azimuth=-24.0, elevation=37.0, shift=(0.0, 0.0))
BAKE = dict(samples_bake=160, distance=1.5, tint=(0.22, 0.13, 0.09), gamma=1.0)
KEY_SUN = (-58.0, 28.0)
CRATERS = [(-3.6, -1.6, 1.5, 0.22, 0.10), (-1.9, 3.3, 0.95, 0.15, 0.07), (-4.7, 1.5, 0.7, 0.11, 0.05),
           (4.6, -3.2, 0.8, 0.12, 0.06), (2.1, 4.7, 0.55, 0.09, 0.05)]


def crater_shape(x, y):
    """Height offset and a (rim, floor) weight pair from the crater list."""
    dz, rim_w, floor_w = 0.0, 0.0, 0.0
    for cx, cy, r, depth, rim in CRATERS:
        d = math.hypot(x - cx, y - cy)
        if d < r * 1.5:
            bowl = (1.0 - (d / r) ** 2) if d < r else 0.0
            dz -= depth * max(0.0, bowl)
            k = math.exp(-(((d - r) / (0.2 * r + 0.08)) ** 2))
            dz += rim * k
            rim_w = max(rim_w, k)
            floor_w = max(floor_w, smoothstep(r - d, 0.0, r * 0.5) if d < r else 0.0)
    return dz, rim_w, floor_w


def build(sc, quick=False):
    comp = Composer(WORLD, seed=41)
    pal = palette.get(WORLD)
    rng = random.Random(17)
    off = Vector((rng.uniform(-40, 40), rng.uniform(-40, 40), 0.0))
    lane = lane_mod.Lane(length=7.0, amp=0.62, origin=(0.0, 0.0), cup_t=0.86, ball_t=0.10, sign=-1.0)
    comp.lane = lane
    outline = Outline(center=(0.9, 0.9), half=(6.0, 4.9), power=2.6, wobble=0.07, seed=8)
    comp.outline = outline

    def surface(x, y, edge):
        z = 0.05 * fbm(x, y, 0.4, off) + 0.02 * fbm(x, y, 1.2, off * 1.3)
        dz, _, _ = crater_shape(x, y)
        z += dz
        z *= smoothstep(edge, 0.1, 1.1) if edge < 1.1 else 1.0
        z -= 0.06 * (1.0 - smoothstep(edge, 0.0, 0.32))
        z = lane_bed(lane, x, y, z)
        return cup_dip(lane, x, y, z)

    comp.ground = lambda x, y: surface(x, y, -outline.contains_signed(x, y))
    dust_d, dust, dust_l = pal.c("dust_dark"), pal.c("dust"), pal.c("dust_light")
    rock, rock_d, deep = pal.c("rock"), pal.c("rock_dark"), pal.c("rock_deep")

    def ground_color(x, y, z, edge):
        n = fbm(x, y, 0.9, off * 0.7)
        c = mix(dust, dust_l, min(1.0, max(0.0, 0.5 + 0.9 * n)))
        c = mix(c, dust_d, 0.45 * smoothstep(fbm(x, y, 0.4, off * 2.0), 0.1, 0.5))
        c = mix(c, pal.c("sand_light"), 0.5 * smoothstep(fbm(x, y, 1.3, off * 2.9), 0.2, 0.55))   # wind-blown sand sheets
        _, rim_w, floor_w = crater_shape(x, y)
        c = mix(c, dust_l, 0.55 * rim_w)                                                          # the crater rims are scoured pale
        c = mix(c, deep, 0.5 * floor_w)                                                           # the bowls keep the dark fines
        d, _ = lane.nearest(x, y)
        c = mix(c, dust_d, 0.3 * (1.0 - smoothstep(d, 1.0, 2.2)))                                 # trodden dust along the lane
        return mix(c, rock_d, (1.0 - smoothstep(edge, 0.05, 0.8)) * 0.5)                          # exposed rock at the rim

    layers = [
        Layer(-0.30, mix(dust, dust_l, 0.4), dust_d, off=0.06, bulge=0.05, noise_amp=0.02, steps=3),
        Layer(-0.78, pal.c("rock_light"), rock, off=0.03, bulge=0.03, noise_amp=0.025, steps=3, ledge=0.03,
              speck=(pal.c("sand_light"), 0.4)),
        Layer(-1.5, rock, rock_d, off=0.06, bulge=0.04, noise_amp=0.04, steps=3, ledge=0.05, scale=0.92,
              speck=(dust_l, 0.35)),
        Layer(-2.4, rock_d, deep, off=0.0, bulge=0.04, noise_amp=0.06, steps=2, scale=0.55),
        Layer(-3.1, deep, pal.c("black"), off=0.0, bulge=0.03, noise_amp=0.08, steps=2, scale=0.3),
    ]
    nx, ny = (52, 44) if quick else (84, 70)
    island, _ = build_island(outline, nx, ny, surface, ground_color, layers, -100.0, seed=6, tip=-4.2)
    island.data.materials.append(materials.get("matte"))
    comp.add(island)
    comp.island_obj = island

    lane_obj = lane_mod.build_lane(WORLD, "stone", lane, seed=7, flag=("amber", "amber"), collar=("signal", "signal"),
                                   tee=("felt", "felt_light"), collar_mat="emissive", flag_mat="satin", glow=2.0)
    comp.add(lane_obj)
    comp.add(lane_mod.build_ball(WORLD, lane, stripe="amber"))

    place_props(comp, pal, lane)
    space(sc, comp, pal)
    lighting(sc, pal)
    c = CAMERA
    cam = stage.add_camera(sc, c["target"], c["distance"], c["azimuth"], c["elevation"], shift=c["shift"])
    place_sky(comp, cam)
    return comp


def place_props(comp, pal, lane):
    rng = random.Random(53)
    P = props_mars.PROPS
    taken = [(lane.pos(t).x, lane.pos(t).y, 1.3) for t in [i / 16 for i in range(17)]]

    def free(x, y, r):
        return all((x - tx) ** 2 + (y - ty) ** 2 >= (r + tr) ** 2 for tx, ty, tr in taken)

    def put(key, obj, x, y, r=0.5, **kw):
        comp.place(obj, x, y, **kw)
        comp.record(key, obj)
        taken.append((x, y, r))
        return obj

    # hero ------------------------------------------------------------------
    put("lander", P["lander"](seed=3), 3.7, 1.7, 2.6, yaw=-18.0, sink=0.08)
    # the base around it --------------------------------------------------------
    put("dome", P["dome"](seed=4), -3.4, 2.6, 1.7, yaw=26.0, sink=0.05)
    put("dish", P["dish"](seed=5), -3.0, -2.8, 1.4, yaw=22.0, sink=0.03)
    put("mast", P["mast"](seed=6), 4.6, 2.9, 1.0, yaw=0.0, sink=0.03)
    put("rtg", P["rtg"](seed=7), 2.2, -3.1, 0.6, yaw=34.0, sink=0.02)
    put("container", P["container"](seed=8), 4.9, -0.6, 0.8, yaw=-8.0, sink=0.02)
    # the natural half ------------------------------------------------------------
    put("rockarch", P["rockarch"](seed=9), -4.4, 0.4, 1.2, yaw=-40.0, sink=0.03)
    put("crater", P["crater"](seed=10), 1.4, 3.7, 1.5, yaw=15.0, sink=0.02)
    put("boulder", P["boulder"](seed=11), -1.6, -2.6, 0.9, yaw=120.0, sink=0.06)
    put("boulder", P["boulder"](seed=12), 5.3, 1.6, 0.7, yaw=60.0, sink=0.05)
    put("geode", P["geode"](seed=13), -0.5, 4.1, 0.5, yaw=0.0, sink=0.03)
    # the wayfinding props ----------------------------------------------------------
    put("sign", P["sign"](seed=14), 1.5, -1.5, 0.45, yaw=-24.0, sink=0.02)
    put("marker", P["marker"](seed=15), -2.4, -0.9, 0.3, yaw=12.0, sink=0.02)
    put("post", P["post"](seed=16), 3.2, 0.4, 0.25, yaw=0.0, sink=0.02)
    put("flag", P["flag"](seed=17), 0.9, 2.6, 0.25, yaw=8.0, sink=0.02)
    # scatter ------------------------------------------------------------------------
    for i in range(10):
        for _ in range(40):
            x, y = rng.uniform(-5.2, 6.6), rng.uniform(-4.0, 5.4)
            if comp.outline.contains_signed(x, y) < -0.6 and free(x, y, 0.4):
                put("pebble", P["pebble"](seed=30 + i), x, y, 0.4, yaw=rng.uniform(0, 360), sink=0.02)
                break


def space(sc, comp, pal):
    """The backdrop of the void world: the small moon Phobos behind the floating base."""
    phobos = shapes.ico_sphere("phobos", 1.0, 3)
    for vertex in phobos.data.vertices:
        vertex.co *= 1.0 + 0.18 * noise.noise(vertex.co * 2.4 + Vector((4.0, 1.0, 2.0)))
    cols = []
    for vertex in phobos.data.vertices:
        k = 0.55 + 0.45 * noise.noise(vertex.co * 1.7 + Vector((9.0, 2.0, 5.0)))
        base = mix(pal.c("rock_dark"), pal.c("rock_light"), min(1.0, max(0.0, k)))
        cols.append((base[0] * 0.9, base[1] * 0.85, base[2] * 0.82, 1.0))
    colors.paint_values(phobos, cols, ao=0.0)
    phobos.data.materials.append(materials.get("matte"))
    comp.add(phobos, "hidden", backdrop=True)
    comp.phobos = phobos


def place_sky(comp, cam):
    """Place Phobos in camera space so it hangs in the frame of every shot."""
    quat = cam.rotation_euler.to_quaternion()
    fwd, up, right = quat @ Vector((0, 0, -1)), quat @ Vector((0, 1, 0)), quat @ Vector((1, 0, 0))
    phobos = comp.phobos
    phobos.location = cam.location + fwd * 150.0 + up * 30.0 + right * -52.0
    phobos.scale = (7.0, 6.2, 5.6)


def lighting(sc, pal):
    """A small white sun in the dusty Martian sky: a hard warm key, a cold fill from the haze."""
    stage.add_sun(sc, "kit-key", KEY_SUN[0], KEY_SUN[1], 4.2, (1.0, 0.93, 0.82), angle_deg=1.6)
    stage.add_sun(sc, "kit-rim", 152.0, 20.0, 1.5, (0.86, 0.52, 0.34), angle_deg=5.0)       # the dust glowing in the sun
    stage.add_sun(sc, "kit-fill", -20.0, 54.0, 0.9, (0.52, 0.56, 0.66), angle_deg=45.0)     # the thin cold sky above
    stage.set_sky(sc, [(-0.4, (0.52, 0.30, 0.20, 1)), (0.05, (0.44, 0.26, 0.18, 1)),
                       (0.45, (0.26, 0.17, 0.14, 1)), (1.0, (0.10, 0.08, 0.08, 1))], 0.9)
