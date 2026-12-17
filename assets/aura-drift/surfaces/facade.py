import numpy as np,json
from PIL import Image
exec(open('tex.py').read().split('# name: size')[0])
def mask(a):
    L=a@[.2126,.7152,.0722]; m=np.clip((L-.10)/.12,0,1); return G(m,1.2)
for n,box,size in (('office',None,(1024,1024)),('deco',None,(1024,1024)),('shops',(0,0,2048,1010),(2048,1024))):
    im=Image.open(f'tex/src/{n}.png').convert('RGB'); im=im.crop(box) if box else im
    a=lin(np.asarray(im,np.float32)/255); print(n,im.size,'seam %.2f %.2f'%(seamerr(a,1),seamerr(a,0)))
    im=im.resize(size,Image.LANCZOS); a=np.asarray(im,np.float32)/255; m=mask(lin(a))
    save(a,f'facade-{n}.webp',84); save(a*m[...,None],f'facade-{n}-e.webp',80)
    print([(O/f'facade-{n}{s}.webp').stat().st_size//1024 for s in('','-e')])
# linear means for normalising
J={}
for f in sorted(O.glob('*.webp')):
    if f.stem.endswith(('-n','-e')): continue
    a=lin(np.asarray(Image.open(f).convert('RGB'),np.float32)/255); J[f.stem]=[round(float(v),4) for v in a.mean((0,1))]
json.dump(J,open('tex/means.json','w'),indent=1); print(J)
