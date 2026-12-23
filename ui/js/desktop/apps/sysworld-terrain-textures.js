import * as THREE from 'three';
// Material sets of the island as two texture arrays, shared by terrain, paving and walls.
//   color:  sRGB colour (cavity shade folded in), alpha = height 0..1 (linear)
//   detail: R normal x, G normal y (OpenGL, +Y up = towards v = 0), B roughness, A ambient occlusion
// Only colour and height are downloaded; the rest is derived on the GPU into array render targets.

// name, tile width in metres, relief as a share of the tile, base roughness
const SETS = [
  ['limestone', 4.5, .055, .86], ['limestone2', 3.2, .060, .84], ['sand', 2.4, .012, .92], ['meadow', 2.0, .030, .82],
  ['soil', 2.0, .026, .95], ['seabed', 6.0, .020, .90], ['paving', 4.0, .006, .52], ['ashlar', 3.0, .022, .82],
  ['plaster', 2.0, .003, .88], ['travertine', 2.0, .005, .48], ['bark', 1.0, .090, .92], ['palmbark', .8, .085, .93],
  // the model kit's own sets (sysworld-materials.js), written by textures_kit.py
  ['teak', 1.2, .0015, .42], ['bronze', 1.0, .0012, .30], ['linen', .5, .004, .86],
];
export const TERRAIN_SETS = 6;   // limestone .. seabed are needed for the first picture, the rest follows
export const LAYERS = Object.freeze(Object.fromEntries(SETS.map((s, i) => [s[0], i])));
export const TILE_METRES = Object.freeze(Object.fromEntries(SETS.map(s => [s[0], s[1]])));

const VERTEX = `precision highp float;in vec3 position;void main(){gl_Position=vec4(position.xy,0.0,1.0);}`;
const FRAGMENT = `precision highp float;
uniform sampler2D uColor,uHeight;uniform float uSize,uLod,uRelief,uRough;uniform int uPass;out vec4 outColor;
float h(vec2 uv){return textureLod(uHeight,uv,uLod).r;}
void main(){
  vec2 uv=gl_FragCoord.xy/uSize;float e=1.0/uSize,c=h(uv);
  float ao=1.0-max(textureLod(uHeight,uv,uLod+2.0).r-c,0.0)*1.1-max(textureLod(uHeight,uv,uLod+4.0).r-c,0.0)*0.9
    -max(textureLod(uHeight,uv,uLod+5.6).r-c,0.0)*0.5;
  ao=clamp(ao,0.25,1.0);
  vec3 col=textureLod(uColor,uv,uLod).rgb;
  if(uPass==0){outColor=vec4(col*(0.8+0.2*ao),c);return;}
  float tl=h(uv+vec2(-e,-e)),t=h(uv+vec2(0.0,-e)),tr=h(uv+vec2(e,-e)),l=h(uv+vec2(-e,0.0)),r=h(uv+vec2(e,0.0)),
    bl=h(uv+vec2(-e,e)),b=h(uv+vec2(0.0,e)),br=h(uv+vec2(e,e));
  float dx=(3.0*(tr-tl)+10.0*(r-l)+3.0*(br-bl))/32.0,dy=(3.0*(bl-tl)+10.0*(b-t)+3.0*(br-tr))/32.0;
  vec3 n=normalize(vec3(-dx*uRelief*uSize,dy*uRelief*uSize,1.0));
  const vec3 LUMA=vec3(0.2126,0.7152,0.0722);
  float mean=dot(textureLod(uColor,vec2(0.5),16.0).rgb,LUMA);
  float rough=clamp(uRough+(mean-dot(col,LUMA))*0.3+(0.5-c)*0.12,0.25,1.0);
  outColor=vec4(n.xy*0.5+0.5,rough,ao);
}`;

function arrayTarget(size, srgb, anisotropy) {
  const target = new THREE.WebGLArrayRenderTarget(size, size, SETS.length, {
    depthBuffer: false, generateMipmaps: true, anisotropy,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
    colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace,
  });
  return target;
}

async function picture(load, url, srgb) {
  const blob = await load(url, 'blob');
  const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const texture = new THREE.Texture(bitmap);
  texture.flipY = false;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (!srgb) { texture.format = THREE.RedFormat; texture.internalFormat = 'R8'; }
  texture.needsUpdate = true;
  return texture;
}

// One object for the life of the world: terrain, paving, walls and kit bind its `uniforms`, so a change of quality
// (use()) swaps the arrays under all of them at once. Terrain and city must never keep a texture of their own.
export async function createMaterialSets({ renderer, load, quality = 'high' }) {
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const material = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader: FRAGMENT, depthTest: false, depthWrite: false,
    uniforms: { uColor: { value: null }, uHeight: { value: null }, uSize: { value: 1 }, uLod: { value: 0 }, uRelief: { value: 0 }, uRough: { value: 0 }, uPass: { value: 0 } },
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const quad = new THREE.Mesh(geometry, material);
  quad.frustumCulled = false;
  const uniforms = { swColor: { value: null }, swDetail: { value: null } };
  const sizeOf = q => (q === 'low' ? 512 : 1024);
  let disposed = false, arrays = createArrays(quality);

  function createArrays(q) {
    const size = sizeOf(q), anisotropy = Math.min(q === 'low' ? 2 : 8, renderer.capabilities.getMaxAnisotropy());
    const color = arrayTarget(size, true, anisotropy), detail = arrayTarget(size, false, anisotropy);
    renderer.initRenderTarget(color);
    renderer.initRenderTarget(detail);
    return { size, color, detail, dispose() { color.dispose(); detail.dispose(); } };
  }

  async function fill({ size, color, detail }, from, to) {
    const files = await Promise.all(SETS.slice(from, to).map(([name]) => Promise.all([
      picture(load, `island/tex/${name}-c.webp`, true), picture(load, `island/tex/${name}-h.webp`, false)])));
    if (!disposed) {
      const previous = renderer.getRenderTarget(), auto = renderer.autoClear;
      renderer.autoClear = false;
      files.forEach(([c, h], i) => {
        const set = SETS[from + i], u = material.uniforms;
        u.uColor.value = c; u.uHeight.value = h; u.uRelief.value = set[2]; u.uRough.value = set[3];
        u.uSize.value = size; u.uLod.value = Math.log2(1024 / size);
        for (const [pass, target] of [[0, color], [1, detail]]) {
          u.uPass.value = pass;
          // The mip chain of an array covers all layers, so it is built once, after the last one.
          target.texture.generateMipmaps = i === files.length - 1;
          renderer.setRenderTarget(target, from + i);
          renderer.render(quad, camera);
        }
      });
      renderer.setRenderTarget(previous);
      renderer.autoClear = auto;
    }
    for (const pair of files) for (const texture of pair) { texture.image.close(); texture.dispose(); }
  }

  function bind(next) {
    arrays = next;
    uniforms.swColor.value = next.color.texture;
    uniforms.swDetail.value = next.detail.texture;
  }

  await fill(arrays, 0, TERRAIN_SETS);
  bind(arrays);
  const ready = fill(arrays, TERRAIN_SETS, SETS.length).catch(error => { console.warn('sysworld terrain: late material sets failed', error); });

  return {
    uniforms, layerIndex: LAYERS, tileMetres: TILE_METRES, ready,
    get size() { return arrays.size; },
    get bytes() { return Math.round(arrays.size * arrays.size * 4 * 4 / 3) * SETS.length * 2; },
    // The arrays for another quality; calls must not overlap (nature runs one change at a time).
    async use(q) {
      await ready;
      if (disposed || sizeOf(q) === arrays.size) return;
      const old = arrays, next = createArrays(q);
      try { await fill(next, 0, SETS.length); } catch (error) { next.dispose(); throw error; }
      if (disposed) { next.dispose(); return; }
      bind(next);
      old.dispose();
    },
    dispose() { disposed = true; arrays.dispose(); material.dispose(); geometry.dispose(); },
  };
}

// Tileable noise for the shaders: R and G smooth value noise (4 octaves), B distance to the nearest cell point,
// A a random value per cell. One texture tile holds 16 cells across.
export function createNoiseTexture(seed = 0x51a7) {
  const n = 256, data = new Uint8Array(n * n * 4);
  let s = seed >>> 0;
  const rand = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  for (let channel = 0; channel < 2; channel++) {
    const sum = new Float32Array(n * n);
    for (let cells = 8, amp = .5; cells <= 64; cells *= 2, amp *= .55) {
      const grid = Float32Array.from({ length: cells * cells }, rand);
      for (let y = 0; y < n; y++) {
        const fy = y * cells / n, y0 = fy | 0, v = fy - y0, sv = v * v * (3 - 2 * v), y1 = (y0 + 1) % cells;
        for (let x = 0; x < n; x++) {
          const fx = x * cells / n, x0 = fx | 0, u = fx - x0, su = u * u * (3 - 2 * u), x1 = (x0 + 1) % cells;
          const a = grid[y0 * cells + x0] + (grid[y0 * cells + x1] - grid[y0 * cells + x0]) * su;
          const b = grid[y1 * cells + x0] + (grid[y1 * cells + x1] - grid[y1 * cells + x0]) * su;
          sum[y * n + x] += (a + (b - a) * sv - .5) * amp;
        }
      }
    }
    let low = 1, high = -1;
    for (const v of sum) { low = Math.min(low, v); high = Math.max(high, v); }
    for (let i = 0; i < n * n; i++) data[i * 4 + channel] = Math.round((sum[i] - low) / (high - low) * 255);
  }
  const cells = 16, points = Array.from({ length: cells * cells }, () => [rand(), rand(), rand()]);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const px = x * cells / n, py = y * cells / n, cx = px | 0, cy = py | 0;
    let best = 9, id = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const p = points[((cy + j + cells) % cells) * cells + (cx + i + cells) % cells];
      const d = Math.hypot(cx + i + p[0] - px, cy + j + p[1] - py);
      if (d < best) { best = d; id = p[2]; }
    }
    data[(y * n + x) * 4 + 2] = Math.min(255, Math.round(best * 255));
    data[(y * n + x) * 4 + 3] = Math.round(id * 255);
  }
  const texture = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
