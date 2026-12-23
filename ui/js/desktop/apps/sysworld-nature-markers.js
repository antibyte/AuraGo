// The marks on the city: a line of light with a low veil round the chosen district, the same but fainter under the
// pointer, the ripple of a new selection and one lantern on a mast on each landmark's highest point that shines in
// the district's state colour. Plan space (the island mapping places them).
import * as THREE from 'three';
import { LAND_MV, standPoint, unmapPoint } from './sysworld-land.js';

const STATE = { error: 0xff7868, running: 0x75f4d1, stale: 0x9aa4ad, idle: 0xffc372 };
const NEUTRAL = 0xbfe9e4;

const RING_VERTEX = LAND_MV + 'varying vec2 vP;void main(){vP=position.xy;gl_Position=projectionMatrix*landMv(vec4(position,1.0));}';
// a narrow light that travels round the mark; no pow, whose result for a base a hair below zero is undefined
const RUNNER = 'float runner(float x){float s=0.5+0.5*sin(x);s*=s*s;return s*s;}';
// d: metres outside the line; a slow light runs round it
const RING_FRAGMENT = RUNNER + `uniform vec3 color;uniform float time,strength,radius;varying vec2 vP;
void main(){
  float d=(length(vP)-1.0)*radius,a=atan(vP.y,vP.x);
  float line=1.0-smoothstep(0.09,0.2,abs(d)),glow=d<0.0?exp(d*0.95):exp(-d*2.6);
  float run=runner(a*2.0-time*0.8);
  gl_FragColor=vec4(color*(1.15+0.9*run*line),strength*max(line,glow*(0.34+0.22*run)));
}`;
const VEIL_VERTEX = LAND_MV + 'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*landMv(vec4(position,1.0));}';
const VEIL_FRAGMENT = RUNNER + `uniform vec3 color;uniform float time,strength;varying vec3 vP;
void main(){
  float a=atan(vP.z,vP.x),up=clamp(vP.y,0.0,1.0);
  float folds=0.6+0.25*sin(a*23.0+time*0.5)+0.15*sin(a*51.0-time*0.8),run=runner(a*2.0+time*0.8);
  float tall=max(0.0,1.0-up/(0.55+0.45*folds));
  gl_FragColor=vec4(color,strength*0.42*tall*tall*(folds+0.8*run));
}`;
const RIPPLE_FRAGMENT = 'uniform vec3 color;uniform float alpha;varying vec2 vP;void main(){float r=length(vP);gl_FragColor=vec4(color*1.25,alpha*smoothstep(0.9,0.99,r)*(1.0-smoothstep(0.99,1.0,r)));}';
// The soft shine round a lantern: its size in metres, turned into pixels by the height of the picture.
const SHINE_VERTEX = LAND_MV + `uniform float pixels,time;attribute vec3 shine;varying vec3 vShine;
void main(){vShine=shine*(0.9+0.1*sin(time*1.1+position.x));vec4 mv=landMv(vec4(position,1.0));gl_Position=projectionMatrix*mv;gl_PointSize=clamp(4.6*pixels*projectionMatrix[1][1]/max(1.0,-mv.z),6.0,220.0);}`;
const SHINE_FRAGMENT = 'varying vec3 vShine;void main(){float r=length(gl_PointCoord-0.5)*2.0,f=max(0.0,1.0-r);gl_FragColor=vec4(vShine*(f*f*f*0.55),1.0);}';
const VEIL = 5;   // metres
// Where each landmark carries its lantern (its highest point, in the model's own metres) and how large it is there.
const CROWNS = {
  agent: [0, 116, 0, 1.9], infra: [-2.03, 24.2, -4, 1.2], integrations: [8.9, 44.4, -6.1, 1.4], missions: [14.3, 27.5, -9.4, 1.2],
  memory: [0, 21.9, 3.9, 1.1], graph: [0, 33, 0, 1.4], operations: [0, 28.4, 0, 1.2],
};
const MAST = 1.5;   // metres, for a lantern of size 1

/** The plan point whose place on the island is the landmark's crown (the building stands on its own spot of ground). */
function crownOf(d) {
  const [x, y, z, size] = CROWNS[d.id] || [0, d.height, 0, 1];
  return { point: unmapPoint(standPoint(d.x + x, y, d.z + z, d.x, d.z, new THREE.Vector3())), size };
}

export function createMarkers(parent, districts) {
  const geometries = [], materials = [];
  const own = (geometry, material) => { geometries.push(geometry); materials.push(material); };
  const time = { value: 0 }, state = {};
  const ringGeometry = new THREE.RingGeometry(.84, 1.08, 160, 1), rippleGeometry = new THREE.RingGeometry(.9, 1, 96);
  const veilGeometry = new THREE.CylinderGeometry(1, 1, 1, 160, 4, true).translate(0, .5, 0);
  geometries.push(ringGeometry, rippleGeometry, veilGeometry);
  const shader = (uniforms, fragmentShader, more = {}) => {
    const material = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, uniforms, vertexShader: RING_VERTEX, fragmentShader, ...more });
    materials.push(material);
    return material;
  };
  function ring(strength) {
    const uniforms = { color: { value: new THREE.Color(NEUTRAL) }, time, strength: { value: strength }, radius: { value: 1 } };
    const line = new THREE.Mesh(ringGeometry, shader(uniforms, RING_FRAGMENT));
    const veil = new THREE.Mesh(veilGeometry, shader(uniforms, VEIL_FRAGMENT, { vertexShader: VEIL_VERTEX, blending: THREE.AdditiveBlending }));
    line.rotation.x = -Math.PI / 2;
    const mark = new THREE.Group();
    mark.add(line, veil);
    mark.visible = false;
    parent.add(mark);
    return {
      mark, uniforms,
      place(d, y) {
        const radius = d.radius * 1.3;
        mark.position.set(d.x, y, d.z); line.scale.setScalar(radius); veil.scale.set(radius, VEIL, radius);
        uniforms.radius.value = radius;
      },
    };
  }
  const selection = ring(.95), hover = ring(.4);
  const ripple = new THREE.Mesh(rippleGeometry, shader({ color: { value: new THREE.Color(NEUTRAL) }, alpha: { value: 0 } }, RIPPLE_FRAGMENT));
  ripple.rotation.x = -Math.PI / 2; ripple.visible = false; parent.add(ripple);

  // a lantern: the glowing glass, a bronze cap, a foot and its mast; the origin is the middle of the glass
  const glass = new THREE.SphereGeometry(.34, 16, 12), cap = new THREE.ConeGeometry(.42, .3, 12), foot = new THREE.CylinderGeometry(.1, .2, .22, 10);
  cap.translate(0, .42, 0);
  foot.translate(0, -.42, 0);
  const mast = new THREE.CylinderGeometry(.045, .09, MAST, 8).translate(0, -.5 - MAST / 2, 0);
  const glow = new THREE.MeshBasicMaterial({ color: 0xffffff }), bronze = new THREE.MeshStandardMaterial({ color: 0x8a6a3a, metalness: .85, roughness: .38 });
  const lanterns = new THREE.InstancedMesh(glass, glow, districts.length);
  const caps = new THREE.InstancedMesh(cap, bronze, districts.length), feet = new THREE.InstancedMesh(foot, bronze, districts.length);
  const masts = new THREE.InstancedMesh(mast, bronze, districts.length), bodies = [lanterns, caps, feet, masts];
  own(glass, glow); own(cap, bronze); geometries.push(foot, mast);
  const matrix = new THREE.Matrix4(), colour = new THREE.Color();
  // a halo of the same colour does the glowing, so the glass itself never burns out to white
  const halo = new THREE.BufferGeometry(), spots = new Float32Array(districts.length * 3), shines = new Float32Array(districts.length * 3);
  halo.setAttribute('position', new THREE.BufferAttribute(spots, 3)); halo.setAttribute('shine', new THREE.BufferAttribute(shines, 3));
  const pixels = { value: 400 }, size = new THREE.Vector2();
  const halos = new THREE.Points(halo, shader({ pixels, time }, SHINE_FRAGMENT, { vertexShader: SHINE_VERTEX, blending: THREE.AdditiveBlending }));
  halos.frustumCulled = false; halos.renderOrder = 2;
  halos.onBeforeRender = renderer => { pixels.value = renderer.getDrawingBufferSize(size).y / 2; };
  geometries.push(halo);
  const shine = (i, hex) => { lanterns.setColorAt(i, colour.setHex(hex).multiplyScalar(1.15)); colour.setHex(hex).toArray(shines, i * 3); };
  districts.forEach((d, i) => {
    const { point, size } = crownOf(d);
    point.y += (MAST + .4) * size;
    matrix.makeScale(size, size, size).setPosition(point);
    for (const mesh of bodies) mesh.setMatrixAt(i, matrix);
    point.toArray(spots, i * 3);
    shine(i, STATE.stale);
  });
  parent.add(...bodies, halos);

  let rippleTime = 2, chosen = null, hovered = null;
  const colourOf = id => STATE[state[id]] ?? NEUTRAL;
  return {
    setStates(next) {
      Object.assign(state, next);
      districts.forEach((d, i) => shine(i, STATE[state[d.id]] ?? STATE.stale));
      lanterns.instanceColor.needsUpdate = halo.attributes.shine.needsUpdate = true;
      selection.uniforms.color.value.setHex(colourOf(chosen));
    },
    select(id, animate) {
      const d = districts.find(v => v.id === id);
      if (!d) return;
      chosen = id;
      selection.place(d, .55); selection.mark.visible = true;
      if (hover.mark.visible && hovered === id) hover.mark.visible = false;
      selection.uniforms.color.value.setHex(colourOf(id));
      // the ripple marks the change of selection without touching the camera
      ripple.position.set(d.x, .62, d.z); ripple.scale.setScalar(d.radius * 1.3 * .35);
      ripple.material.uniforms.color.value.setHex(colourOf(id));
      ripple.material.uniforms.alpha.value = 0; rippleTime = 0; ripple.visible = animate;
    },
    hover(id) {
      hovered = id;
      const d = districts.find(v => v.id === id);
      hover.mark.visible = !!d && id !== chosen;
      if (d) { hover.place(d, .56); hover.uniforms.color.value.setHex(colourOf(id)); }
    },
    update(dt, animated) {
      if (!animated) return;
      time.value += Math.min(.1, Math.max(0, dt));
      if (rippleTime < 1.4) {
        rippleTime += dt;
        const p = Math.min(1, rippleTime / 1.4), d = districts.find(v => v.id === chosen);
        if (d) { ripple.scale.setScalar(d.radius * 1.3 * (.35 + p * 1.05)); ripple.material.uniforms.alpha.value = (1 - p) * .55; }
        if (p >= 1) ripple.visible = false;
      }
    },
    dispose() {
      for (const mesh of [selection.mark, hover.mark, ripple, ...bodies, halos]) mesh.removeFromParent();
      for (const mesh of bodies) mesh.dispose();
      for (const item of geometries) item.dispose();
      for (const item of new Set(materials)) item.dispose();
    },
  };
}
