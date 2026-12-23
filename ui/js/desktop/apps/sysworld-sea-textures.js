import * as THREE from 'three';
import { compileMaterials } from './sysworld-compile.js';
// Tileable textures of the sea, rendered once on the GPU: two ripple slope maps (slope and squared slope, so
// mip levels keep the lost roughness) and one pattern map (R coarse foam lace, G fine lace, B noise, A caustics).
const RIPPLES = 96;

const QUAD = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}';
const SLOPES = `precision highp float;varying vec2 vUv;uniform vec4 wave[${RIPPLES}];
void main(){vec2 s=vec2(0.0);for(int i=0;i<${RIPPLES};i++){vec4 w=wave[i];float t=6.28318530718*dot(w.xy,vUv)+w.w;
s+=normalize(w.xy)*w.z*(cos(t)+0.35*cos(2.0*t+w.w));}gl_FragColor=vec4(s,s*s);}`;
const PATTERN = `precision highp float;varying vec2 vUv;
vec2 hash2(vec2 p){p=vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3)));return fract(sin(p)*43758.5453);}
float noise(vec2 p,float n){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
float a=hash2(mod(i,n)).x,b=hash2(mod(i+vec2(1,0),n)).x,c=hash2(mod(i+vec2(0,1),n)).x,d=hash2(mod(i+vec2(1,1),n)).x;
return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);}
float fbm(vec2 uv,float n){return noise(uv*n,n)*.5+noise(uv*n*2.0,n*2.0)*.3+noise(uv*n*4.0,n*4.0)*.2;}
vec2 warp(vec2 uv,float n,float amount){return uv+amount*(vec2(fbm(uv+.17,n),fbm(uv+.61,n))-.5);}
// distance to the nearest cell centre: small round bubbles
float nearest(vec2 uv,float n){vec2 p=uv*n,i=floor(p),f=fract(p);float a=8.0;
for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 o=vec2(x,y);a=min(a,length(o+.1+.8*hash2(mod(i+o,n))-f));}return a;}
// distance to the border between the two nearest cells (0 on the border)
float border(vec2 uv,float n){vec2 p=uv*n,i=floor(p),f=fract(p);float a=8.0,b=8.0;
for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 o=vec2(x,y);vec2 r=o+.1+.8*hash2(mod(i+o,n))-f;float d=length(r);
if(d<a){b=a;a=d;}else if(d<b)b=d;}return b-a;}
void main(){
  vec2 u=vUv;
  // R: ragged foam. Torn ridges of uneven width over clumps, so no regular net shows.
  float width=.14+.5*smoothstep(.3,.75,fbm(u+.31,8.0));
  float ridge=1.0-smoothstep(0.0,width,border(warp(warp(u,5.0,.13),17.0,.035),8.0));
  float ridge2=1.0-smoothstep(0.0,width*.8,border(warp(warp(u,9.0,.08),31.0,.02),17.0));
  float clump=smoothstep(.34,.72,fbm(warp(u,7.0,.1),9.0));
  float coarse=clamp(max(ridge,ridge2*.8)*(.45+.8*clump)+.35*clump*clump+.16*(fbm(u,48.0)-.5),0.0,1.0);
  // G: froth seen close: walls between bubbles of two sizes
  float fine=smoothstep(.12,.62,nearest(warp(u,13.0,.02),29.0))*.6+smoothstep(.15,.6,nearest(warp(u,29.0,.008),67.0))*.4;
  fine=clamp(fine*(.55+.9*fbm(warp(u,11.0,.06),14.0)),0.0,1.0);
  // A: caustic filaments, strongly bent, uneven brightness
  float c1=pow(1.0-smoothstep(0.0,0.6,border(warp(warp(u,4.0,.2),9.0,.07),6.0)),3.0)*(.55+.9*fbm(u+.7,5.0));
  gl_FragColor=vec4(coarse,fine,fbm(warp(u,6.0,.08),6.0),clamp(c1,0.0,1.0));
}`;

function random(seed) {
  let a = seed >>> 0;
  return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

// Integer wave numbers keep the tile seamless; amplitudes fall off so that the slopes stay rich at every scale.
function spectrum(seed, lo, hi) {
  const rnd = random(seed), waves = [];
  let power = 0;
  while (waves.length < RIPPLES) {
    const k = lo * Math.pow(hi / lo, rnd()), spread = (rnd() + rnd() + rnd() - 1.5) * 1.5, angle = -.4 + spread + (rnd() < .18 ? Math.PI : 0);
    const kx = Math.round(Math.cos(angle) * k), ky = Math.round(Math.sin(angle) * k);
    if (!kx && !ky) continue;
    const amp = Math.pow(Math.hypot(kx, ky), -.28) * (.5 + rnd());
    power += amp * amp * .5 * 1.12;
    waves.push(new THREE.Vector4(kx, ky, amp, rnd() * Math.PI * 2));
  }
  for (const w of waves) w.z /= Math.sqrt(power); // unit rms slope; the sea shader scales it
  return waves;
}

const SUN = `precision highp float;varying vec2 vUv;uniform sampler2D field;uniform vec3 sun;uniform float size;
void main(){
  vec2 dir=normalize(sun.xz+vec2(1e-5));float rise=sun.y/max(length(sun.xz),1e-4),light=1.0,t=2.5;
  for(int i=0;i<40;i++){
    vec2 q=vUv+dir*t/size;
    if(q.x<0.0||q.y<0.0||q.x>1.0||q.y>1.0||t*rise>140.0)break;
    float over=(textureLod(field,q,0.0).g-t*rise)/(1.0+t*0.02);
    if(over>-0.6)light=min(light,clamp(0.5-over*0.8,0.0,1.0));
    t*=1.13;
  }
  gl_FragColor=vec4(light);
}`;

// Where the island's own relief lets the sun (or moon) reach the water; redrawn when it moves.
export function createSunShadow(renderer, field) {
  const target = new THREE.WebGLRenderTarget(384, 384, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const material = new THREE.ShaderMaterial({ uniforms: { field: { value: field.texture }, sun: { value: new THREE.Vector3(0, 1, 0) }, size: { value: field.size } }, vertexShader: QUAD, fragmentShader: SUN, depthTest: false, depthWrite: false });
  const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false; scene.add(quad);
  const last = new THREE.Vector3();
  return {
    texture: target.texture, bytes: 384 * 384 * 4,
    set(sun) {
      if (last.dot(sun) > .99995) return;
      last.copy(sun); material.uniforms.sun.value.copy(sun);
      const previous = renderer.getRenderTarget();
      renderer.setRenderTarget(target); renderer.render(scene, camera); renderer.setRenderTarget(previous);
    },
    dispose() { target.dispose(); material.dispose(); quad.geometry.dispose(); },
  };
}

// Compiles the offline shaders of this file ahead; keep the result until createSea() has drawn with them.
export async function prepareSeaTextures(renderer) {
  const made = [[SLOPES, { wave: { value: [] } }], [PATTERN, {}], [SUN, { field: { value: null }, sun: { value: new THREE.Vector3() }, size: { value: 1 } }]]
    .map(([fragmentShader, uniforms], i) => new THREE.ShaderMaterial({ uniforms, vertexShader: QUAD, fragmentShader, depthTest: i === 2, depthWrite: i === 2 }));
  await compileMaterials(renderer, made);
  return { dispose() { for (const material of made) material.dispose(); } };
}

export function createSeaTextures(renderer, quality) {
  const size = quality === 'low' ? 256 : 512, aniso = Math.min(quality === 'low' ? 2 : 8, renderer.capabilities.getMaxAnisotropy());
  const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false; scene.add(quad);
  const previous = renderer.getRenderTarget();
  const targets = [];
  const bake = (fragment, uniforms, type) => {
    const target = new THREE.WebGLRenderTarget(size, size, {
      type, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: aniso,
    });
    quad.material = new THREE.ShaderMaterial({ uniforms, vertexShader: QUAD, fragmentShader: fragment, depthTest: false, depthWrite: false });
    renderer.setRenderTarget(target); renderer.render(scene, camera); quad.material.dispose();
    targets.push(target);
    return target.texture;
  };
  const slopesA = bake(SLOPES, { wave: { value: spectrum(71, 4, 62) } }, THREE.HalfFloatType);
  const slopesB = bake(SLOPES, { wave: { value: spectrum(1913, 3, 40) } }, THREE.HalfFloatType);
  const pattern = bake(PATTERN, {}, THREE.UnsignedByteType);
  renderer.setRenderTarget(previous);
  quad.geometry.dispose();
  return {
    slopesA, slopesB, pattern,
    bytes: Math.round(size * size * (8 + 8 + 4) * 4 / 3),
    dispose() { for (const t of targets) t.dispose(); },
  };
}
