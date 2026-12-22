"""Review images are rendered from exported GLBs, never substituted author meshes.

    blender -b --factory-startup --python render_review.py -- [--only a,b] [--out draft] [--size 512]
"""
import importlib.util, sys
from pathlib import Path
sys.dont_write_bytecode=True
HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('poly_render',HERE.parent/'game-maker-low-poly/render.py')
renderer=importlib.util.module_from_spec(spec);spec.loader.exec_module(renderer)
renderer.arguments(HERE.parents[1]/'internal/gamemaker/asset_packs/aurago-pirates-3d',compact=True)
