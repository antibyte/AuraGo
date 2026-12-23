# All mining rocks in one file.  blender -b --factory-startup -P pack.py
import os
import bpy
D = os.environ['STT_WORK'].replace('\\', '/').rstrip('/') + '/'   # raw/<name>.glb in, out/ and spr/ out
bpy.ops.wm.read_factory_settings(use_empty=True)
for n, node in (('ore', 'vein_ore'), ('crystal', 'vein_crystal'), ('gems', 'vein_gems'), ('ice', 'vein_ice'), ('volatile', 'volatile')):
    with bpy.data.libraries.load(D + 'out/' + n + '.blend') as (a, b): b.objects = [node]
    bpy.context.scene.collection.objects.link(b.objects[0])
bpy.ops.export_scene.gltf(filepath=D + 'out/rocks.glb', export_format='GLB', export_image_format='WEBP', export_image_quality=82, export_apply=True, export_animations=False)
print('PACKED', [o.name for o in bpy.context.scene.objects])
