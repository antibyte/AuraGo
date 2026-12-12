"""Blender 5.3. Build the original Janus induction wheel and its oblique tactical sprite.

blender --background --factory-startup --python assets/startrader/build_relay.py
One ring in the XZ plane, clear bore 160, centred on the flight plane.
The GLB faces local +Z after export. Its six materials share one mesh.
"""
from pathlib import Path
from math import cos, sin, pi
import bpy
from mathutils import Vector

OUT = Path(__file__).resolve().parents[2] / "ui/3d/startrader/v1"
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
verts, faces, slots = [], [], []
TAU = pi * 2


def finish(points, quads, mat):
    start = len(verts)
    verts.extend(points)
    for quad in quads:
        faces.append(tuple(start + q for q in quad))
        slots.append(mat)


def band(a, b, r, depth, width, thick, mat, n=1, bevel=0):
    # Chamfer the shoulders of the castings without rounding their panel seams.
    h, k = width / 2, thick / 2
    v = min(h * .8, k * .8, bevel)
    section = [(-h, -k), (h, -k), (h, k), (-h, k)] if not v else [
        (-h+v, -k), (h-v, -k), (h, -k+v), (h, k-v),
        (h-v, k), (-h+v, k), (-h, k-v), (-h, -k+v)]
    m = len(section)
    points, quads = [], []
    for i in range(n + 1):
        t = a + (b-a)*i/n
        points.extend(((r+x)*cos(t), depth+y, (r+x)*sin(t)) for x, y in section)
        if i:
            for j in range(m):
                p = (i-1)*m + j
                q = (i-1)*m + (j+1) % m
                quads.append((p, q, q+m, p+m))
    quads.extend([tuple(reversed(range(m))), tuple(range(n*m, n*m+m))])
    finish(points, quads, mat)


# Twin pressure hulls, a continuous conducting rail and weathered outer armour.
for z in (-4.2, 4.2):
    band(0, TAU, 92, z, 10, 4, 0, 64, 1)
band(0, TAU, 85, 0, 5, 8, 1, 64, 1)
band(0, TAU, 82, 0, 1, 6, 4, 64)
for i in range(32):
    a = TAU*i/32
    band(a-.095, a+.095, 95, 0, 12, 14, 1 if i % 4 else 3, 2, 1.15)
    for side in (-1, 1):
        band(a-.091, a+.091, 93, side*7.3, 4.6, .9, 0, 2)
        band(a-.087, a+.087, 98.4, side*7.6, 2.8, 1.3, 2, 2)
        band(a-.083, a+.083, 88, side*6.4, 2, 3, 3 if i % 4 == 2 else 1, 2)
        band(a-.075, a+.075, 85.6, side*5, 1.4, 2.5, 4, 2)
        for t in (-.052, 0, .052):
            band(a+t-.008, a+t+.008, 93, side*8, 2.6, .7, 5 if i % 4 == 2 else 2)
    if i % 4:
        continue
    # Eight orange radiator saddles, paired outriggers and navigation strobes.
    band(a-.085, a+.085, 101, 0, 21, 21, 0, 2, 1.8)
    band(a-.072, a+.072, 103, 0, 17, 24, 3, 2, 1.5)
    for side in (-1, 1):
        band(a-.048, a+.048, 102, side*12, 10, 2, 2, 2, .5)
        band(a-.04, a+.04, 102, side*13.2, 3, 1, 5, 2)
        band(a-.013, a+.013, 102, side*9, 24, 2.6, 1)
    if i % 8 == 0:
        band(a-.018, a+.018, 122, 0, 26, 4, 0)
        band(a-.009, a+.009, 135, 0, 18, 2, 1)
        band(a-.01, a+.01, 144, 0, 2, 2.5, 5)
        for side in (-1, 1):
            t = a + side*.103
            band(t-.078, t+.078, 122, 0, 15, 2.4, 2, 2)
            band(t-.073, t+.073, 122, 0, 14, 2.7, 0, 2)
            for k in (-.04, 0, .04):
                band(t+k-.002, t+k+.002, 122, 0, 14, 3, 1)

mesh = bpy.data.meshes.new("Janus")
mesh.from_pydata(verts, [], faces)
mesh.update()
obj = bpy.data.objects.new("Janus", mesh)
scene.collection.objects.link(obj)
for name, rgb, glow in (
    ("Carbon", (.022, .037, .072), 0), ("Porcelain", (.8, .70, .52), 0),
    ("Steel", (.19, .27, .38), 0), ("Rescue", (.94, .19, .025), 0),
    ("Ion", (.04, .85, 1.), .68), ("Lamp", (1., .42, .075), 1.55)
):
    mat = bpy.data.materials.new(name)
    if not mat.node_tree:
        mat.use_nodes = True
    p = mat.node_tree.nodes.get("Principled BSDF").inputs
    p["Base Color"].default_value = (*rgb, 1)
    p["Metallic"].default_value = .48 if name in ("Carbon", "Steel") else .18
    p["Roughness"].default_value = .41
    if glow:
        p["Emission Color"].default_value = (*rgb, 1)
        p["Emission Strength"].default_value = glow
    mesh.materials.append(mat)
for poly, material in zip(mesh.polygons, slots):
    poly.material_index = material
bpy.ops.export_scene.gltf(filepath=str(OUT/"relay.glb"), export_format="GLB",
                          export_texcoords=False, export_animations=False, export_yup=True)

scene.world = bpy.data.worlds.new("Fill")
scene.world.color = (.30, .39, .58)
for loc, color, strength in [
    ((-3, -4, 5), (1., .77, .50), 6), ((2, 1, 3), (.25, .65, 1), 4),
    ((5, -2, -2), (.89, .38, .20), 2)
]:
    bpy.ops.object.light_add(type="SUN", location=loc)
    sun = bpy.context.object
    sun.rotation_euler = (-Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    sun.data.energy, sun.data.color, sun.data.angle = strength, color, .18
bpy.ops.object.camera_add(location=(0, -360, 480))
scene.camera = cam = bpy.context.object
cam.rotation_euler = (-cam.location).to_track_quat("-Z", "Y").to_euler()
cam.data.type, cam.data.ortho_scale, cam.data.clip_end = "ORTHO", 300, 1500
scene.render.engine = "CYCLES"
scene.cycles.samples, scene.cycles.use_denoising = 12, True
scene.render.resolution_x = scene.render.resolution_y = 512
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.render.image_settings.file_format = "WEBP"
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.quality = 96
scene.render.filepath = str(OUT/"relay.webp")
bpy.ops.render.render(write_still=True)
print("Janus:", len(mesh.polygons), "faces")
