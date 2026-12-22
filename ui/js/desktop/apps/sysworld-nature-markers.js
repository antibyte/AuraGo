// The marks on the city: the selection and hover rings, the ripple of a new selection and one small lantern above
// each landmark that shines in the district's state colour. Plan space (the island mapping places them).
import * as THREE from 'three';
import { LAND_MV } from './sysworld-land.js';

const STATE = { error: 0xff7868, running: 0x75f4d1, stale: 0x9aa4ad, idle: 0xffc372 };
const NEUTRAL = 0xbfe9e4;

const RING_VERTEX = LAND_MV + 'varying vec2 vP;void main(){vP=position.xy;gl_Position=projectionMatrix*landMv(vec4(position,1.0));}';
const RING_FRAGMENT = 'uniform vec3 color;uniform float time,opacity,dashes;varying vec2 vP;void main(){float a=atan(vP.y,vP.x)/6.2831853;float dash=dashes>0.5?step(0.3,fract(a*dashes-time*0.35)):1.0;gl_FragColor=vec4(color*1.25,opacity*dash*(0.8+0.2*sin(time*2.2)));}';
const RIPPLE_FRAGMENT = 'uniform vec3 color;uniform float alpha;varying vec2 vP;void main(){float a=atan(vP.y,vP.x)/6.2831853;gl_FragColor=vec4(color*1.25,alpha*(0.55+0.45*sin(a*3.0)));}';

export function createMarkers(parent, districts) {
  const geometries = [], materials = [];
  const own = (geometry, material) => { geometries.push(geometry); materials.push(material); };
  const time = { value: 0 }, state = {};
  const ringGeometry = new THREE.RingGeometry(1, 1.045, 96), rippleGeometry = new THREE.RingGeometry(.9, 1, 96);
  geometries.push(ringGeometry, rippleGeometry);
  const shader = (uniforms, fragmentShader) => {
    const material = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms, vertexShader: RING_VERTEX, fragmentShader });
    materials.push(material);
    return material;
  };
  const ring = (opacity, dashes) => new THREE.Mesh(ringGeometry, shader({ color: { value: new THREE.Color(NEUTRAL) }, time, opacity: { value: opacity }, dashes: { value: dashes } }, RING_FRAGMENT));
  const selection = ring(.9, 18), hover = ring(.38, 0);
  const ripple = new THREE.Mesh(rippleGeometry, shader({ color: { value: new THREE.Color(NEUTRAL) }, alpha: { value: 0 } }, RIPPLE_FRAGMENT));
  for (const mesh of [selection, hover, ripple]) { mesh.rotation.x = -Math.PI / 2; mesh.visible = false; parent.add(mesh); }

  // a lantern: the glowing glass, a bronze cap and a finial
  const glass = new THREE.SphereGeometry(.34, 16, 12), cap = new THREE.ConeGeometry(.42, .3, 12), foot = new THREE.CylinderGeometry(.1, .2, .22, 10);
  cap.translate(0, .42, 0);
  foot.translate(0, -.42, 0);
  const glow = new THREE.MeshBasicMaterial({ color: 0xffffff }), bronze = new THREE.MeshStandardMaterial({ color: 0x8a6a3a, metalness: .85, roughness: .38 });
  const lanterns = new THREE.InstancedMesh(glass, glow, districts.length);
  const caps = new THREE.InstancedMesh(cap, bronze, districts.length), feet = new THREE.InstancedMesh(foot, bronze, districts.length);
  own(glass, glow); own(cap, bronze); geometries.push(foot);
  const matrix = new THREE.Matrix4(), colour = new THREE.Color();
  const place = (mesh, i, y) => mesh.setMatrixAt(i, matrix.makeTranslation(districts[i].x, y, districts[i].z));
  // the glass shines a few times brighter than lit stone, so that the post chain lets it bloom softly
  const shine = (i, hex) => lanterns.setColorAt(i, colour.setHex(hex).multiplyScalar(2.6));
  districts.forEach((d, i) => { for (const mesh of [lanterns, caps, feet]) place(mesh, i, d.height + 2); shine(i, STATE.stale); });
  parent.add(lanterns, caps, feet);

  let rippleTime = 2, chosen = null;
  const colourOf = id => STATE[state[id]] ?? NEUTRAL;
  return {
    setStates(next) {
      Object.assign(state, next);
      districts.forEach((d, i) => shine(i, STATE[state[d.id]] ?? STATE.stale));
      lanterns.instanceColor.needsUpdate = true;
      selection.material.uniforms.color.value.setHex(colourOf(chosen));
    },
    select(id, animate) {
      const d = districts.find(v => v.id === id);
      if (!d) return;
      chosen = id;
      selection.position.set(d.x, .55, d.z); selection.scale.setScalar(d.radius * 1.3); selection.visible = true;
      selection.material.uniforms.color.value.setHex(colourOf(id));
      // the ripple marks the change of selection without touching the camera
      ripple.position.set(d.x, .62, d.z); ripple.scale.setScalar(d.radius * 1.3 * .35);
      ripple.material.uniforms.color.value.setHex(colourOf(id));
      ripple.material.uniforms.alpha.value = 0; rippleTime = 0; ripple.visible = animate;
    },
    hover(id) {
      const d = districts.find(v => v.id === id);
      hover.visible = !!d && id !== chosen;
      if (d) { hover.position.set(d.x, .56, d.z); hover.scale.setScalar(d.radius * 1.3); }
    },
    update(dt, elapsed, animated) {
      if (!animated) return;
      time.value += Math.min(.1, Math.max(0, dt));
      if (rippleTime < 1.4) {
        rippleTime += dt;
        const p = Math.min(1, rippleTime / 1.4), d = districts.find(v => v.id === chosen);
        if (d) { ripple.scale.setScalar(d.radius * 1.3 * (.35 + p * 1.05)); ripple.material.uniforms.alpha.value = (1 - p) * .55; }
        if (p >= 1) ripple.visible = false;
      }
      // the lanterns sway a little, so the skyline never looks frozen
      for (let i = 0; i < districts.length; i++) {
        const y = districts[i].height + 2 + Math.sin(elapsed * .9 + i * 1.13) * .14;
        place(lanterns, i, y); place(caps, i, y); place(feet, i, y);
      }
      lanterns.instanceMatrix.needsUpdate = caps.instanceMatrix.needsUpdate = feet.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      for (const mesh of [selection, hover, ripple, lanterns, caps, feet]) mesh.removeFromParent();
      lanterns.dispose(); caps.dispose(); feet.dispose();
      for (const item of geometries) item.dispose();
      for (const item of new Set(materials)) item.dispose();
    },
  };
}
