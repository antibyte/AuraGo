import * as THREE from 'three';
// The mountain islands on the horizon (assets/system-world/island/far.py). World space; the haze comes from the fog.

const PARS = `
varying vec3 vFarPos;varying vec2 vFarGrid;
uniform sampler2D swFarMap,swNoise;uniform vec4 swFarCell;uniform vec3 swFarAtlas;
vec3 swFarN;float swFarAO,swFarRough;vec3 swFarColor(){
  vec3 p=vFarPos;
  vec2 q=(vFarGrid*(swFarAtlas.z-1.0)+0.5)/swFarAtlas.z;
  vec2 uv=vec2((swFarCell.x+q.x)/swFarAtlas.x,(swFarCell.y+q.y)/swFarAtlas.y/4.0);
  float step_=0.25;
  float nx=texture(swFarMap,uv).r*2.0-1.0,nz=texture(swFarMap,uv+vec2(0.0,step_)).r*2.0-1.0,m=texture(swFarMap,uv+vec2(0.0,2.0*step_)).r,w_=texture(swFarMap,uv+vec2(0.0,3.0*step_)).r;
  float wood=smoothstep(0.35,0.65,w_),ao=m;
  vec3 N=normalize(vec3(nx,sqrt(max(1.0-nx*nx-nz*nz,0.05)),nz));
  // Break-up below the resolution of the maps: crowns, scree and rock ribs.
  vec4 a=texture(swNoise,p.xz*0.0031),b=texture(swNoise,p.xz*0.0113+p.y*0.004),c=texture(swNoise,vec2(p.x+p.z,p.y*3.1)*0.0042);
  vec4 bx=texture(swNoise,p.xz*0.0113+p.y*0.004+vec2(0.008,0.0)),bz=texture(swNoise,p.xz*0.0113+p.y*0.004+vec2(0.0,0.008));
  N=normalize(N+vec3(b.r-bx.r,0.0,b.r-bz.r)*(wood>0.5?3.2:1.7)+vec3(c.g-0.5,0.0,c.r-0.5)*(1.0-wood)*0.25);
  wood*=smoothstep(0.30,0.52,b.g+(a.r-0.5)*0.5+0.12);
  // Maquis climbs wherever a slope holds soil.
  wood=max(wood,smoothstep(0.20,0.46,N.y+(a.g-0.5)*0.5+(b.g-0.5)*0.25)*smoothstep(8.0,24.0,p.y)*smoothstep(360.0,200.0,p.y+(a.r-0.5)*160.0)*0.92);
  vec3 rock=mix(vec3(0.23,0.18,0.12),vec3(0.38,0.30,0.19),a.g);
  rock*=mix(1.06,0.86,smoothstep(0.35,0.7,c.r))*(0.75+0.5*b.r);
  rock=mix(rock,vec3(0.34,0.19,0.09),smoothstep(0.62,0.82,a.r)*0.5);
  vec3 scrub=mix(vec3(0.075,0.105,0.040),vec3(0.17,0.16,0.060),smoothstep(0.45,0.7,a.r+(b.g-0.5)*0.4));
  vec3 forest=mix(vec3(0.018,0.042,0.018),vec3(0.052,0.095,0.030),b.r)*(0.75+0.5*a.g);
  vec3 open=mix(rock,scrub,smoothstep(0.55,0.85,N.y+(b.g-0.5)*0.5)*smoothstep(p.y,20.0,330.0)*0.85+smoothstep(0.5,0.72,a.g)*0.35);
  vec3 col=mix(open,forest,wood);
  // Pale rock and coves at the waterline, a dark wet line under it.
  float line=p.y+(b.r-0.5)*9.0;
  col=mix(col,vec3(0.52,0.43,0.28)*(0.75+0.5*c.g),smoothstep(9.0,3.0,line)*(0.45+0.45*smoothstep(0.4,0.6,a.r)));
  col*=mix(0.35,1.0,smoothstep(0.4,3.0,p.y+(b.g-0.5)*1.5));
  swFarN=N;swFarAO=ao;swFarRough=0.95;
  return col;
}`;

export async function createFarIslands({ load, noise }) {
  const meta = await load('island/far.json', 'json');
  const [bin, blob] = await Promise.all([load('island/far.bin', 'arrayBuffer'), load('island/far.webp', 'blob')]);
  const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const map = new THREE.Texture(bitmap);
  map.flipY = false;
  map.format = THREE.RedFormat;
  map.internalFormat = 'R8';
  map.anisotropy = 4;
  map.needsUpdate = true;
  const group = new THREE.Group();
  group.name = 'sysworld-far-islands';
  let triangles = 0, bytes = 0;
  const atlas = new THREE.Vector3(meta.cols, meta.rows, meta.cellPx);
  const materials = [], geometries = [];

  for (const island of meta.islands) {
    const raw = new Int16Array(bin, island.vertexOffset, island.vertices * 3);
    const position = new Float32Array(island.vertices * 3), grid = new Float32Array(island.vertices * 2);
    const step = island.size / (island.grid - 1);
    for (let i = 0; i < island.vertices; i++) {
      position[i * 3] = raw[i * 3] * step - island.size / 2 + island.centre[0];
      position[i * 3 + 1] = raw[i * 3 + 1] / 10;
      position[i * 3 + 2] = raw[i * 3 + 2] * step - island.size / 2 + island.centre[1];
      grid[i * 2] = raw[i * 3] / (island.grid - 1);
      grid[i * 2 + 1] = raw[i * 3 + 2] / (island.grid - 1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('farGrid', new THREE.BufferAttribute(grid, 2));
    geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(bin, island.indexOffset, island.indices).slice(), 1));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    material.name = 'sysworld-far-island';
    material.defines = { ...material.defines, SW_WORLD: '' };
    material.userData.world = true;
    const uniforms = { swFarMap: { value: map }, swNoise: { value: noise }, swFarCell: { value: new THREE.Vector4(island.cell[0], island.cell[1], 0, 0) }, swFarAtlas: { value: atlas } };
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 farGrid;varying vec3 vFarPos;varying vec2 vFarGrid;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFarPos=position;vFarGrid=farGrid;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + PARS)
        .replace('#include <map_fragment>', 'diffuseColor.rgb=swFarColor();')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=swFarRough;')
        .replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(swFarN,0.0)).xyz);')
        .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=swFarAO;reflectedLight.indirectSpecular*=swFarAO*0.3;reflectedLight.directDiffuse*=mix(1.0,swFarAO,0.4);');
    };
    material.customProgramCacheKey = () => 'sysworld-far-island';
    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData.world = true;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    materials.push(material);
    geometries.push(geometry);
    triangles += island.indices / 3;
    bytes += position.byteLength * 2 + grid.byteLength + island.indices * 2;
  }

  return {
    group,
    stats: () => ({ triangles, bufferBytes: bytes, textureBytes: Math.round(bitmap.width * bitmap.height * 4 / 3) }),
    dispose() {
      geometries.forEach(g => g.dispose());
      materials.forEach(m => m.dispose());
      map.dispose();
      bitmap.close();
    },
  };
}
