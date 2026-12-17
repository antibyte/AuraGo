import numpy as np,json
from PIL import Image
from scipy.ndimage import distance_transform_edt as E,label,binary_dilation
def cells(f):
    im=np.asarray(Image.open(f'tex/src/{f}.png').convert('RGBA'),np.uint8); n=im.shape[0]//2
    for j in(0,1):
        for i in(0,1):
            c=im[j*n:j*n+n,i*n:i*n+n].copy(); c[...,3][c[...,3]<10]=0
            # bits of a neighbour cell: keep only components that do not merely touch the border
            m=binary_dilation(c[...,3]>40,iterations=4); L,k=label(m); big=np.bincount(L.ravel())[1:].argmax()+1; c[...,3][(L!=big)]=0
            a=c[...,3]>40; y,x=np.where(a); yield c[y.min():y.max()+1,x.min():x.max()+1]
def bleed(a):
    al=a[...,3]>200; idx=E(~al,return_distances=False,return_indices=True); o=a.copy(); o[...,:3]=np.where(al[...,None],a[...,:3],a[idx[0],idx[1],:3]); return o
def pack(items,cols,S,bottom,pad=10):
    rows=-(-len(items)//cols); A=np.zeros((rows*S,cols*S,4),np.uint8); J=[]
    for k,(n,c) in enumerate(items):
        h,w=c.shape[:2]; s=min((S-2*pad)/w,(S-(pad if bottom else 2*pad))/h); W,H=round(w*s),round(h*s)
        pm=c.astype(np.float32)/255; pm[...,:3]*=pm[...,3:]
        r=np.dstack([np.asarray(Image.fromarray(pm[...,q]).resize((W,H),Image.LANCZOS)) for q in range(4)]); r[...,:3]/=np.maximum(r[...,3:],1e-3)
        r=(np.clip(r,0,1)*255).astype(np.uint8); X=(k%cols)*S+(S-W)//2; Y=(k//cols)*S+(S-H if bottom else (S-H)//2); A[Y:Y+H,X:X+W]=r
        J.append(dict(name=n,x=X,y=Y,w=W,h=H,aspect=round(w/h,3)))
    return bleed(A),J
P=[*cells('plants-a'),*cells('plants-b')]; N=['meadow','seedheads','daisies','gentian','fern','blueberry','golden','shrub']
D=str(pathlib.Path(__file__).resolve().parents[3] / 'ui/3d/aura-drift/surfaces-v1') + '/'  # output folder, resolved from this file
a,J=pack(list(zip(N,P)),4,512,True); Image.fromarray(a).save(D+'plants.webp',quality=86,method=6,exact=True)
b,K=pack(list(zip(['spruce','spruce_snow','broadleaf','autumn'],cells('branches'))),2,512,False); Image.fromarray(b).save(D+'branches.webp',quality=86,method=6,exact=True)
M=json.load(open(D+'manifest.json')); M['atlases']={'plants':{'map':'plants.webp','width':2048,'height':1024,'cells':J},'branches':{'map':'branches.webp','width':1024,'height':1024,'cells':K}}
open(D+'manifest.json','w',newline='\n').write(json.dumps(M,indent=2)+'\n')
bg=Image.new('RGBA',(2048,2048),(60,80,110,255)); bg.alpha_composite(Image.fromarray(a)); bg.alpha_composite(Image.fromarray(b),(0,1024)); bg.convert('RGB').resize((1024,1024)).save('tex/atlas.jpg')
