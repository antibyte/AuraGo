import json, sys, numpy as np
from duelrig import EXPORT, FPS
def save(path, a, v, weapon, grip_a='Left,Right', grip_v='', stand=0.0):
    A, V = a.bake(), v.bake()
    meta = dict(a=a.rig.name, v=v.rig.name, weapon=weapon, fps=FPS, grip_a=grip_a, grip_v=grip_v)
    np.savez_compressed(path, joints=np.array(EXPORT), a_quat=A['quat'], a_hips=A['hips'], v_quat=V['quat'], v_hips=V['hips'], travel=stand + a.travel,
                        wq=A['wq'] if A['wq'] is not None else np.zeros((1, 4)), wp=A['wp'] if A['wp'] is not None else np.zeros((1, 3)), meta=json.dumps(meta))
def sheet(tmp, out, cols, times):
    from PIL import Image, ImageDraw
    import glob
    f = sorted(glob.glob(tmp + '/*.png')); im = [Image.open(x).convert('RGB') for x in f]; w, h = im[0].size
    s = Image.new('RGB', (cols * w, -(-len(im) // cols) * h)); d = ImageDraw.Draw(s)
    for n, i in enumerate(im):
        s.paste(i, (n % cols * w, n // cols * h)); d.text((n % cols * w + 6, n // cols * h + 5), f'{times[n]:.2f}', fill=(255, 230, 120))
    s.save(out)
