"""Builds everything of the Giger theme from the sources in this folder.

usage: python assets/giger-dock/build.py [step...] [--blender PATH] [--work DIR] [--out DIR] [--draft]
steps, in this order (default: all): models hall live kit pack
  models  signed distances -> polygons for glider, hall parts and window parts
  hall    light pictures of the hall and its mirror image, one per lamp group (the long step)
  live    the glider for the browser: fewer polygons, light and contact shadow per point
  kit     pictures of window frame, title hulls, buttons, taskbar and capsule
  pack    everything above -> ui/img/themes/giger-dock
--draft renders small and noisy, only to see whether the chain runs. Use it with its own --work and --out."""
import argparse, os, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
GLIDER = ('shell', 'lens', 'belly', 'light', 'cabin')
SOLID = ('horn', 'vert', 'pod', 'egg', 'cuff')
KIT = 'frame,frame-active,panel,bar,title,keys,pod,pod-active,bead,bead-hot,bead-close,cowl-up,cowl-low,craft,craft-hot'
LAMPS = 'sunL,sunR,key,fill,amber'


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('steps', nargs='*'); ap.add_argument('--blender', default=os.environ.get('BLENDER', 'blender'))
    ap.add_argument('--work', type=Path, default=ROOT / 'disposable/_giger-dock'); ap.add_argument('--out', type=Path, default=ROOT / 'ui/img/themes/giger-dock')
    ap.add_argument('--draft', action='store_true'); a = ap.parse_args(); order = ['models', 'hall', 'live', 'kit', 'pack']
    if set(a.steps) - set(order):
        ap.error('unknown step: ' + ', '.join(sorted(set(a.steps) - set(order))))
    work, out = a.work.resolve(), a.out.resolve(); pics, live, kit = work / 'pictures', work / 'live', work / 'kit'
    for d in (pics, live, kit, out / 'ui'):
        d.mkdir(parents=True, exist_ok=True)
    env = dict(os.environ, DOCK_WORK=work.as_posix())

    def run(*cmd):
        print('>', ' '.join(map(str, cmd[-6:])), flush=True); r = subprocess.run([str(c) for c in cmd], env=env, cwd=work, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors='replace')
        if r.returncode or 'Traceback' in r.stdout:                 # Blender reports a failed script with exit code 0
            sys.exit(r.stdout[-4000:])

    py = lambda name, *args: run(sys.executable, HERE / 'art' / f'{name}.py', *args)
    blender = lambda name, *args: run(a.blender, '-b', '--factory-startup', '-P', HERE / 'art' / f'{name}.py', '--', *args)
    size = lambda px, spp, res: (px // 8, 4, 120) if a.draft else (px, spp, res)
    for step in [s for s in order if s in (a.steps or order)]:
        print(step, flush=True)
        if step == 'models':
            py('panels', work); py('parts', work); py('craft', 'volume', work, .05 if a.draft else .018); py('kit', work)
            pairs = [f'craft-{n}.npz,m-{n}.npz' for n in GLIDER] + [f'part-{n}.npz,m-{n}.npz' for n in SOLID] + [f'{f.name},{f.name.replace("kit-", "km-", 1)}' for f in sorted(work.glob('kit-*.npz'))]
            blender('mesh', 0, *pairs); py('craft', 'finish', work)
        elif step == 'hall':
            blender('render', 'hall', 'wide', pics, *size(3072, 48, 760)); blender('render', 'hall', 'wide', pics, *size(1536, 16, 420), 'bone')
            blender('render', 'hall', 'tall', pics, *size(1296, 48, 560), LAMPS + ',depth,normal,mask,bone')
            blender('render', 'mirror', 'wide', pics, *size(1536, 32, 360), LAMPS + ',depth'); blender('render', 'mirror', 'tall', pics, *size(800, 32, 360), LAMPS + ',depth')
            blender('render', 'env', 'wide', pics, *size(1024, 64, 420), LAMPS)
        elif step == 'live':
            blender('craft_live', 'thin', work, live); py('craft', 'finish', live); blender('craft_live', 'bake', live); blender('ao', live)
        elif step == 'kit':
            blender('kit_render', kit, KIT, 2 if a.draft else 40)
        elif step == 'pack':
            py('pack', pics, live, out); py('kit_pack', kit, out / 'ui')
    print('done')


if __name__ == '__main__':
    main()
