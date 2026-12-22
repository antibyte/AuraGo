import {LAND_MV} from './sysworld-land.js';
import * as THREE from 'three';
import { SURFACES } from './sysworld-furnishing.js';

// Ground accents are placed from the same metres, headings and scale as the
// street kit. One transparent draw for every footprint, with no new lights.
const SIZES = {
  'tree-round': [2.4, 2.4, 1], 'tree-column': [2.4, 2.4, 1],
  'street-bench': [2.85, 1.53, 2], 'flower-bed': [4.1, 2.12, 3],
  'litter-bin': [1, 1, 0], bollard: [.69, .69, 0], 'street-lamp': [1.32, 1.32, 4],
  planter: [4.3, 2.17, 3], 'cafe-set': [2.65, 2.65, 0], kiosk: [4.2, 3.25, 3],
};
const STAMP_VERTEX = LAND_MV + `
varying vec2 vP;
varying float vKind, vFade;
void main(){
  vec4 mv=landMv(instanceMatrix*vec4(position,1.));
  vP=uv*2.-1.;
  vKind=instanceColor.r;
  vFade=1.-smoothstep(30.,54.,length(mv.xyz));
  gl_Position=projectionMatrix*mv;
}`;
const STAMP_FRAGMENT = `
varying vec2 vP;
varying float vKind, vFade;
uniform float day;
void main(){
  vec2 p=abs(vP);
  float r=length(p);
  float width=clamp(fwidth(r),.001,.09);
  float ring=1.-smoothstep(.007,.012+width,abs(r-.454));
  float shade=.56*(1.-smoothstep(.13,1.,r));
  vec3 c=vec3(.001,.002,.006);
  if(vKind>3.5){
    float marker=ring*step(.045,min(p.x,p.y));
    c+=marker*vec3(1.,.51,.13)*(.64-.38*day);
    shade+=marker*.38;
  }else if(vKind>2.5){
    shade=.58*(1.-smoothstep(.54,.94,max(p.x*.92,p.y)));
  }else if(vKind>1.5){
    float leg=length(vec2((p.x-.596)*1.87,max(0.,p.y-.33)));
    shade=.31*(1.-smoothstep(.38,1.,length(p)))+.53*(1.-smoothstep(.05,.4,leg));
  }else if(vKind>.5){
    // Patinated collars with copper rings and four countersunk studs.
    float stud=1.-smoothstep(.016,.023+width,length(p-vec2(.39)));
    float metal=ring+.75*(1.-smoothstep(.005,.009+width,abs(r-.266)))+stud;
    float grille=1.-smoothstep(.006,.012+width,abs(fract(r*22.)-.5)*.11);
    shade+=.24*grille*smoothstep(.22,.27,r)*(1.-smoothstep(.47,.54,r));
    c+=vec3(.47,.245,.083)*metal*(.33+.67*day);
    shade+=metal*.56;
  }
  gl_FragColor=vec4(c,clamp(shade,0.,.92)*vFade);
}`;

// Small, folded blades and buttercups. Reuse one clump around every park tree
// and rotate them deterministically so the flower heads never form a grid.
function makeGroundcover() {
  const positions = [], colours = [];
  function face(a, b, c, base, tip) {
    positions.push(...a, ...b, ...c);
    colours.push(...base, ...tip, ...tip);
  }
  const green = [.026, .112, .046], pollen = [1, .52, .064];
  for (let i = 0; i < 13; i++) {
    const a = i * 2.4, x = Math.cos(a), z = Math.sin(a), h = .07 + .012 * (i * 3 % 9);
    const tip = [x*.14, h, z*.14], spine = [x*.045, h*.71, z*.045];
    const bright = [.17 + .026*(i%4), .39 + .036*(i%5), .072];
    face([x*.03-z*.022, 0, z*.03+x*.022], tip, spine, green, bright);
    face([x*.03+z*.022, 0, z*.03-x*.022], spine, tip, green, [.1, .27, .036]);
    if (i % 5) continue;
    for (let j = 0; j < 5; j++) {
      const b = j*Math.PI*.4, dx = Math.cos(b)*.029, dz = Math.sin(b)*.029;
      face(tip, [tip[0]+dx-dz*.53, h+.014, tip[2]+dz+dx*.53],
        [tip[0]+dx+dz*.53, h+.014, tip[2]+dz-dx*.53], pollen, i ? [1, .84, .51] : pollen);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  return geo;
}

export function createStreetscape(placements, day) {
  const plane = new THREE.PlaneGeometry(1, 1, 4, 4).rotateX(-Math.PI/2);
  const material = new THREE.ShaderMaterial({ uniforms: { day }, vertexShader: STAMP_VERTEX, fragmentShader: STAMP_FRAGMENT,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const spots = placements.filter(p => SIZES[p.asset]);
  const stamps = new THREE.InstancedMesh(plane, material, spots.length);
  const tufts = [];
  stamps.name = 'street-contact';
  stamps.userData.fixed = stamps.userData.near = true;
  stamps.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(spots.length*3), 3);
  const matrix = new THREE.Matrix4(), scale = new THREE.Vector3();
  spots.forEach(({ asset, x, z, angle, scale: size }, i) => {
    const [w, d, kind] = SIZES[asset];
    const plot = SURFACES.find(s => x>=s.x0 && x<=s.x1 && z>=s.z0 && z<=s.z1);
    const tree = kind === 1, lawn = plot?.kind === 'lawn';
    const y = plot ? .02 : tree ? .012*size[1] : 0;
    matrix.makeRotationY(angle).scale(scale.set(w*size[0], 1, d*size[2])).setPosition(x, y+.004, z);
    stamps.setMatrixAt(i, matrix);
    stamps.instanceColor.setX(i, tree && lawn ? 0 : kind);
    if (tree && lawn) for (let j = 0; j < 9; j++) {
      const a = angle+j*2.4, r = .41+.075*(j%5);
      tufts.push([x+r*Math.cos(a), z+r*Math.sin(a), a, .79+.14*(j%4)]);
    }
  });
  const plants = new THREE.InstancedMesh(makeGroundcover(), new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide, vertexColors: true, color: 0xffffff,
  }), tufts.length);
  plants.name = 'park-buttercups';
  plants.userData.fixed = plants.userData.near = true;
  tufts.forEach(([x, z, a, s], i) => plants.setMatrixAt(i, matrix.makeRotationY(a).scale(scale.setScalar(s)).setPosition(x, .02, z)));
  return [stamps, plants];
}
