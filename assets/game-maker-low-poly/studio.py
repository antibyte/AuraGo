"""Bright neutral product studio shared by render.py and review.py (Blender, MIT).

Models are built from the exported GLB (the same node, skin and clip semantics
the game runtime applies), lit with soft sun lights and rendered on a
transparent film with a shadow catcher; the backdrop is composited afterwards.
"""
from math import atan2
from pathlib import Path
import tempfile
import bpy
import numpy as np
from mathutils import Vector
from gltf_read import GLB

BACKDROP_TOP = (.945, .937, .922)      # display-space warm light grey
BACKDROP_BOTTOM = (.795, .778, .752)
# The studio lights add to the glow; scale it so previews keep the light's hue.
EMISSION_DISPLAY = .6


def to_blender(points):
    """glTF (+Y up, +Z forward) to Blender (+Z up, -Y forward)."""
    return np.stack((points[:, 0], -points[:, 2], points[:, 1]), axis=1)


def reset(size, samples=16, noise=.05):
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    bpy.ops.outliner.orphans_purge(do_recursive=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    cycles = scene.cycles
    # Small images spend more time compiling GPU kernels than tracing.
    cycles.device = 'CPU'
    cycles.samples, cycles.use_denoising, cycles.max_bounces = samples, True, 3
    cycles.use_adaptive_sampling = True
    cycles.adaptive_threshold = noise
    cycles.denoising_prefilter = cycles.denoising_quality = 'FAST'
    scene.render.use_persistent_data = True
    scene.render.film_transparent = True
    scene.render.resolution_x = scene.render.resolution_y = size
    scene.render.resolution_percentage = 100
    settings = scene.render.image_settings
    settings.file_format, settings.color_mode, settings.compression = 'PNG', 'RGBA', 15
    view = scene.view_settings
    view.view_transform = 'Khronos PBR Neutral'
    view.look, view.exposure, view.gamma = 'None', 0, 1
    if not scene.world:
        scene.world = bpy.data.worlds.new('Studio')
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes.get('Background')
    background.inputs['Color'].default_value = (.86, .87, .89, 1)
    background.inputs['Strength'].default_value = .62
    # Sun lights are independent of model size: a cup and a ship look alike.
    # The rig turns with the camera (see frame), so every side is judged in the
    # same light.
    rig = bpy.data.objects.new('Lights', None)
    scene.collection.objects.link(rig)
    for name, direction, energy, angle, tint in (
            ('Key', (-.55, -.65, .75), 2.5, .55, (1, .955, .9)),
            ('Fill', (.9, -.3, .25), .75, 1.6, (.93, .95, 1)),
            ('Rim', (.25, .85, .6), 1.7, .3, (1, .98, .95))):
        light = bpy.data.lights.new(name, 'SUN')
        light.energy, light.angle, light.color = energy, angle, tint
        obj = bpy.data.objects.new(name, light)
        scene.collection.objects.link(obj)
        obj.rotation_euler = Vector(direction).to_track_quat('Z', 'Y').to_euler()
        obj.parent = rig
    camera = bpy.data.cameras.new('Camera')
    camera.type = 'ORTHO'
    scene.camera = bpy.data.objects.new('Camera', camera)
    scene.collection.objects.link(scene.camera)
    return scene


def material(description):
    name = description.get('name', 'surface')
    mat = bpy.data.materials.new('studio.' + name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    bsdf = nodes.get('Principled BSDF')
    pbr = description.get('pbrMetallicRoughness', {})
    bsdf.inputs['Metallic'].default_value = pbr.get('metallicFactor', 1)
    bsdf.inputs['Roughness'].default_value = pbr.get('roughnessFactor', 1)
    vertex = nodes.new('ShaderNodeVertexColor')
    vertex.layer_name = 'Color'
    mat.node_tree.links.new(vertex.outputs['Color'], bsdf.inputs['Base Color'])
    emission = description.get('emissiveFactor')
    if emission and any(emission):
        strength = description.get('extensions', {}).get('KHR_materials_emissive_strength', {})
        bsdf.inputs['Emission Color'].default_value = (*emission, 1)
        bsdf.inputs['Emission Strength'].default_value = strength.get('emissiveStrength', 1) * EMISSION_DISPLAY
    return mat


class Model:
    """One exported GLB as Blender meshes, re-posable through GLB clips."""

    def __init__(self, path):
        self.glb = GLB(path)
        self.materials = [material(m) for m in self.glb.doc.get('materials', [{}])]
        self.objects = []
        self.points = None
        self.pose()

    def pose(self, values=None):
        self.glb.pose(values)
        self.remove()
        points = []
        for primitive in self.glb.primitives(attributes_too=True):
            vertices = to_blender(primitive['positions'])
            mesh = bpy.data.meshes.new(primitive['node'])
            mesh.from_pydata(vertices, [], primitive['triangles'].tolist())
            mesh.materials.append(self.materials[primitive['material']])
            colors = mesh.color_attributes.new(name='Color', type='FLOAT_COLOR', domain='POINT')
            rgb = primitive.get('colors', np.ones((len(vertices), 3)))
            colors.data.foreach_set('color', np.c_[rgb, np.ones(len(rgb))].ravel())
            if 'normals' in primitive:
                mesh.polygons.foreach_set('use_smooth', np.ones(len(mesh.polygons), bool))
                mesh.normals_split_custom_set_from_vertices(to_blender(primitive['normals']).tolist())
            obj = bpy.data.objects.new(primitive['node'], mesh)
            bpy.context.scene.collection.objects.link(obj)
            self.objects.append(obj)
            # Parts scaled to nothing (hidden damage overlays) must not widen the frame.
            used = vertices[np.unique(primitive['triangles'])]
            if np.ptp(used, axis=0).max() > 1e-6:
                points.append(used)
        self.points = np.concatenate(points)

    def remove(self):
        for obj in self.objects:
            mesh = obj.data
            bpy.data.objects.remove(obj, do_unlink=True)
            bpy.data.meshes.remove(mesh)
        self.objects = []

    def hide(self, hidden):
        for obj in self.objects:
            obj.hide_render = hidden


def ground(points):
    """Invisible plane that only receives the soft contact shadow."""
    old = bpy.data.objects.get('Ground')
    if old:
        bpy.data.objects.remove(old, do_unlink=True)
    low, high = points.min(0), points.max(0)
    extent = float((high - low).max())
    half = extent * 40
    z = float(low[2]) - .0008 * extent
    mesh = bpy.data.meshes.new('Ground')
    mesh.from_pydata([(-half, -half, z), (half, -half, z), (half, half, z), (-half, half, z)], [], [(0, 1, 2, 3)])
    obj = bpy.data.objects.new('Ground', mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.is_shadow_catcher = True
    obj.visible_diffuse = obj.visible_glossy = False


def frame(points, direction, margin=1.12):
    """Aim the orthographic camera along ``direction`` (model to camera).

    Frames the projected silhouette and returns the ortho scale in metres.
    """
    camera = bpy.context.scene.camera
    direction = Vector(direction).normalized()
    bpy.data.objects['Lights'].rotation_euler.z = atan2(direction.x, -direction.y) - atan2(1.45, 2.3)
    rotation = (-direction).to_track_quat('-Z', 'Y').to_matrix()
    local = points @ np.array(rotation)       # camera axes are the matrix columns
    low, high = local.min(0), local.max(0)
    extent = float((points.max(0) - points.min(0)).max())
    centre = (low + high) / 2
    centre[2] = high[2] + extent * 3
    camera.location = rotation @ Vector(centre.tolist())
    camera.rotation_euler = rotation.to_euler()
    camera.data.ortho_scale = max(float(max(high[:2] - low[:2])) * margin, 1e-3)
    camera.data.clip_start = extent * .01
    camera.data.clip_end = extent * 20
    return camera.data.ortho_scale


def backdrop(height, width):
    ramp = np.linspace(0, 1, height)[::-1, None, None]   # row 0 is the top
    ramp = ramp * ramp * (3 - 2 * ramp)
    top, bottom = np.array(BACKDROP_TOP), np.array(BACKDROP_BOTTOM)
    return np.broadcast_to(bottom + (top - bottom) * ramp, (height, width, 3)).astype(np.float32).copy()


def shoot():
    """Render the scene and return a top-down float RGB array over the backdrop."""
    scene = bpy.context.scene
    with tempfile.TemporaryDirectory() as folder:
        path = str(Path(folder) / 'tile.png')
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        image = bpy.data.images.load(path)
        width, height = image.size
        pixels = np.empty(width * height * 4, np.float32)
        image.pixels.foreach_get(pixels)
        bpy.data.images.remove(image)
    pixels = pixels.reshape(height, width, 4)[::-1]
    alpha = pixels[:, :, 3:]
    return pixels[:, :, :3] * alpha + backdrop(height, width) * (1 - alpha)


def save(array, path, quality=88):
    """Write a top-down RGB array as PNG or WEBP (no further colour management)."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    height, width = array.shape[:2]
    image = bpy.data.images.new('out', width, height, alpha=False)
    image.pixels.foreach_set(np.dstack((array[::-1], np.ones((height, width)))).astype(np.float32).ravel())
    scene = bpy.context.scene
    settings = scene.render.image_settings
    previous = (settings.file_format, settings.color_mode, settings.quality)
    settings.file_format = 'WEBP' if path.suffix == '.webp' else 'PNG'
    settings.color_mode, settings.quality = 'RGB', quality
    view = scene.view_settings.view_transform
    scene.view_settings.view_transform = 'Standard'
    image.filepath_raw = str(path)
    image.file_format = settings.file_format
    image.save(quality=quality)
    scene.view_settings.view_transform = view
    settings.file_format, settings.color_mode, settings.quality = previous
    bpy.data.images.remove(image)


# 5x7 labels for review sheets (Blender ships no 2D text drawing without a GPU).
FONT = dict(zip('abcdefghijklmnopqrstuvwxyz0123456789-_.:/ ', (
    '0e 11 11 1f 11 11 11', '1e 11 1e 11 11 11 1e', '0e 11 10 10 10 11 0e', '1e 11 11 11 11 11 1e',
    '1f 10 1e 10 10 10 1f', '1f 10 1e 10 10 10 10', '0e 11 10 17 11 11 0f', '11 11 1f 11 11 11 11',
    '0e 04 04 04 04 04 0e', '07 02 02 02 02 12 0c', '11 12 14 18 14 12 11', '10 10 10 10 10 10 1f',
    '11 1b 15 15 11 11 11', '11 19 15 13 11 11 11', '0e 11 11 11 11 11 0e', '1e 11 11 1e 10 10 10',
    '0e 11 11 11 15 12 0d', '1e 11 11 1e 14 12 11', '0f 10 10 0e 01 01 1e', '1f 04 04 04 04 04 04',
    '11 11 11 11 11 11 0e', '11 11 11 11 11 0a 04', '11 11 11 15 15 1b 11', '11 11 0a 04 0a 11 11',
    '11 11 0a 04 04 04 04', '1f 01 02 04 08 10 1f',
    '0e 11 13 15 19 11 0e', '04 0c 04 04 04 04 0e', '0e 11 01 06 08 10 1f', '1f 02 04 02 01 11 0e',
    '02 06 0a 12 1f 02 02', '1f 10 1e 01 01 11 0e', '06 08 10 1e 11 11 0e', '1f 01 02 04 08 08 08',
    '0e 11 11 0e 11 11 0e', '0e 11 11 0f 01 02 0c',
    '00 00 00 1f 00 00 00', '00 00 00 00 00 00 1f', '00 00 00 00 00 0c 0c', '00 0c 0c 00 0c 0c 00',
    '01 01 02 04 08 10 10', '00 00 00 00 00 00 00')))


def text(array, x, y, label, scale=2, ink=(.16, .15, .14)):
    for char in label.lower():
        rows = [int(v, 16) for v in FONT.get(char, FONT[' ']).split()]
        glyph = np.array([[row >> (4 - i) & 1 for i in range(5)] for row in rows], bool)
        glyph = glyph.repeat(scale, 0).repeat(scale, 1)
        height, width = glyph.shape
        if x + width > array.shape[1] or y + height > array.shape[0]:
            break
        # A pale plate keeps labels readable over dark models.
        if y >= 3:
            plate = array[y - 3:y + height + 3, x - 2:x + width + 2]
            plate[:] = plate * .45 + .53
        array[y:y + height, x:x + width][glyph] = ink
        x += 6 * scale
