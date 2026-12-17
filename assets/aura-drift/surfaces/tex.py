import numpy as np,pathlib
from PIL import Image
from scipy.ndimage import gaussian_filter as G
from scipy.ndimage import minimum_filter1d
S=pathlib.Path('tex/src');O=pathlib.Path('tex/out');O.mkdir(exist_ok=True)
def lin(x): return np.where(x<=.04045,x/12.92,((x+.055)/1.055)**2.4)
def srgb(x): x=np.clip(x,0,1); return np.where(x<=.0031308,x*12.92,1.055*x**(1/2.4)-.055)
def seamerr(a,ax):  # wrap discontinuity relative to inner neighbour step
    d=np.abs(np.diff(a,axis=ax)).mean(); w=np.abs(np.take(a,0,ax)-np.take(a,-1,ax)).mean(); return w/d
def mincut(err):  # err[L,W] -> path per row
    L,W=err.shape; c=err.copy()
    for i in range(1,L): c[i]+=minimum_filter1d(c[i-1],3,mode='nearest')
    p=np.zeros(L,int); p[-1]=c[-1].argmin()
    for i in range(L-2,-1,-1):
        lo=max(0,p[i+1]-1); p[i]=lo+c[i,lo:p[i+1]+2].argmin()
    return p
def tile(a,ax,W):  # overlap last W onto first W with a minimum error cut
    a=np.moveaxis(a,ax,1); n=a.shape[1]; head=a[:,:W]; tail=a[:,n-W:]
    e=((head-tail)**2).sum(2);  p=mincut(e)
    x=np.arange(W)[None]; m=np.clip((x-p[:,None])/8+.5,0,1)[...,None]   # 0 tail ,1 head
    out=a[:,:n-W].copy(); out[:,:W]=tail*(1-m)+head*m
    return np.moveaxis(out,1,ax)
def wrapG(a,s):
    X=np.fft.rfft2(a,axes=(0,1)); fy=np.fft.fftfreq(a.shape[0])[:,None]; fx=np.fft.rfftfreq(a.shape[1])[None]
    g=np.exp(-2*(np.pi*s)**2*(fx*fx+fy*fy)).astype(np.float32)
    return np.fft.irfft2(X*(g[...,None] if a.ndim==3 else g),s=a.shape[:2],axes=(0,1)).astype(np.float32)
def normal(h,k):
    dx=(np.roll(h,-1,1)-np.roll(h,1,1))*k; dy=(np.roll(h,-1,0)-np.roll(h,1,0))*k
    n=np.stack([-dx,dy,np.ones_like(h)],2); n/=np.linalg.norm(n,axis=2,keepdims=True); return n
def save(x,f,q): Image.fromarray((np.clip(x,0,1)*255+.5).astype(np.uint8)).save(O/f,quality=q,method=6)
# name: size, flatten amount of low frequencies, relief, rough(min,max), invertHeight, overlap
C=dict(grass=(1024,.75,5,.78,1.,0,220),forest=(1024,.75,6,.72,1.,0,220),gravel=(1024,.8,6,.8,.98,0,200),sand=(1024,.7,5,.82,.97,0,260),
 sandstone=(1024,.35,7,.75,.98,0,240),cliff=(1024,.45,7,.7,.98,0,240),snow=(1024,.7,5,.45,.8,0,240),salt=(1024,.6,5,.6,.95,0,0),
 asphalt=(1024,.95,4,.72,.96,0,160),cinder=(1024,.7,6,.65,.98,0,220),paving=(1024,.6,4,.6,.92,0,0))
for n,(sz,fl,rel,r0,r1,_,W) in C.items():
    a=lin(np.asarray(Image.open(S/f'{n}.png').convert('RGB'),np.float32)/255)
    b=(seamerr(a,1),seamerr(a,0))
    if W and max(b)>1.6: a=tile(tile(a,1,W),0,W)
    low=wrapG(a,a.shape[0]/9); mean=a.mean((0,1)); a=a*(1-fl+fl*mean/np.maximum(low,1e-4))
    im=Image.fromarray((srgb(a)*255+.5).astype(np.uint8)).resize((sz,sz),Image.LANCZOS); a8=np.asarray(im,float)/255
    L=(lin(a8)@[.2126,.7152,.0722])**.5
    h=.55*(wrapG(L,.8)-wrapG(L,6))+.9*(wrapG(L,3)-wrapG(L,28))+.8*(wrapG(L,12)-wrapG(L,70)); h/=h.std()*6
    N=normal(h,rel); c=np.clip((h-h.min())/(h.max()-h.min()),0,1)
    ao=np.clip(1+np.minimum(0,h-wrapG(h,10))*2.2,.35,1)
    rough=np.clip(r1-(r1-r0)*np.clip(.5+h*1.6,0,1),0,1)
    if n=='salt': rough=np.clip(r0+(r1-r0)*np.clip(.5+h*2,0,1),0,1)
    save(a8,f'{n}.webp',82)
    # packed map: R,G = normal xy, B = roughness (z is rebuilt in the shader); AO is folded into the albedo lightly
    save(np.dstack([N[...,0]*.5+.5,N[...,1]*.5+.5,rough]),f'{n}-n.webp',88)
    s=np.asarray(Image.open(O/f'{n}.webp'),float); print(flush=True,*[]) or print(n,'seam before %.2f %.2f after %.2f %.2f'%(*b,seamerr(s,1),seamerr(s,0)),'mean',np.round(srgb(mean)*255).astype(int),[(O/f).stat().st_size//1024 for f in (f'{n}.webp',f'{n}-n.webp')])
t=Image.new('RGB',(2304,1740))
for i,n in enumerate(C):
    im=Image.open(O/f'{n}.webp'); x=Image.new('RGB',(2048,2048)); [x.paste(im,(p,q)) for p in(0,1024) for q in(0,1024)]
    t.paste(x.resize((570,570)),((i%4)*576,(i//4)*580))
t.save('tex/tiled.jpg',quality=88)
