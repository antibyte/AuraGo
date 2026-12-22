import * as THREE from 'three';
import { LAND_MV } from './sysworld-land.js';
import { landActive, mapSphere } from './sysworld-land-view.js';

// Each open cell has a real, closed box behind it. The window shader opens only these
// apertures, so failed/late downloads, disjoint panes and tier changes cannot leave holes.
export const STUDIO_LIMIT = 12;
export const CREW = ['concierge', 'engineer', 'archivist'];
// Shoulder x/y/z and neck height in the normalized Blender frame.
const JOINTS = [[.157, .462, -.05, .557], [.164, .44, -.008, .525], [.158, .541, .017, .615]];
const UP = new THREE.Vector3(0, 1, 0);

// Solve the world-space cell centres from the same vertex attributes as city.window.
// Each quad has two triangles. Use UV bounds, not vertex order, after meshopt packing.
export function studioCells(geometry, matrix) {
  const { position, uv, winAxU, winAxV } = geometry.attributes;
  if (!winAxU || !winAxV || !uv) return [];
  const linear = new THREE.Matrix3().setFromMatrix4(matrix);
  const corners = new Set(), rooms = [], index = geometry.index;
  for (let i = 0; i + 2 < (index?.count ?? position.count); i += 3) {
    const ids = [0, 1, 2].map(j => index ? index.getX(i + j) : i + j), k = ids[0];
    const u = new THREE.Vector3().fromBufferAttribute(winAxU, k).applyMatrix3(linear);
    const v = new THREE.Vector3().fromBufferAttribute(winAxV, k).applyMatrix3(linear);
    const w = u.length(), h = v.length();
    if (w < 1.36 || w > 3.2 || h < 2.45 || h > 4.5) continue;
    const us = ids.map(j => Math.round(uv.getX(j))), vs = ids.map(j => Math.round(1 - uv.getY(j)));
    const lo = Math.min(...us), hi = Math.max(...us), floor = Math.min(...vs);
    if (floor < 0 || hi - lo < 3) continue; // real walk-in lobbies and narrow pavilions
    const base = new THREE.Vector3().fromBufferAttribute(position, k).applyMatrix4(matrix)
      .addScaledVector(u, lo - us[0]).addScaledVector(v, floor - vs[0]);
    const key = base.toArray().map(a => Math.round(a * 100)).join(',');
    if (corners.has(key)) continue;
    corners.add(key);
    const normal = new THREE.Vector3().crossVectors(u, v).normalize();
    const right = u.clone().normalize();
    for (let row = floor; row < Math.max(...vs); row++) {
      // Keep the corners free: two perpendicular offices must never share a volume.
      for (let col = lo + 1; col < hi - 1; col++) {
        const signature = Math.round(base.x * 7 + base.z * 11) + 7 * col + 13 * row;
        if (hi - lo > 3 && ((signature + Math.floor(base.y / h)) & 1)) continue;
        const center = base.clone().addScaledVector(u, col - lo + .5).addScaledVector(v, row - floor + .5);
        const frame = new THREE.Matrix4().makeBasis(right, UP, normal).setPosition(center.x, center.y - h * .5, center.z);
        const seed = Math.abs(Math.sin(signature * .732 + base.y * .34));
        const variant = ((col + row * 2 + lo + Math.round(base.x + base.y / h)) % 3 + 3) % 3;
        const room = frame.clone().scale(new THREE.Vector3(w / 2, h / 3, Math.min(1, w / 1.72)));
        const scale = Math.min(1.63, w * .81, h * .58) * (.91 + seed * .09);
        const bot = frame.clone().multiply(new THREE.Matrix4().makeTranslation((seed - .5) * w * .19, h * .104, -Math.min(.71, w * .39)))
          .multiply(new THREE.Matrix4().makeRotationY((seed - .5) * 1.35)).scale(new THREE.Vector3(scale, scale, scale));
        rooms.push({ center, normal, room, bot, seed, variant, distance: 0 });
      }
    }
  }
  return rooms;
}

const ROTATE = `
mat2 spin(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
`;

// RGB is a rigid joint mask from the Blender mesh islands. The articulated helmet
// and shoulders have their own pivots. Feet stay on the floor, including when paused.
const FIGURE_VERTEX = LAND_MV + `
uniform float clock;
uniform vec4 joints;
varying vec2 vUv;
varying vec3 vNormal, vEye;
varying float vSeed;
` + ROTATE + `
void main(){
  vec3 p=position, n=normal;
  vSeed=instanceColor.r;
  float t=clock*(.73+.42*vSeed)+37.0*vSeed;
  float greeting=smoothstep(.35,.68,sin(t*.83));
  float look=.59*sin(t*1.16)*(.5+.5*cos(t*.45));
  if(color.r>.5){
    mat2 nod=spin(.10*sin(t*1.83)-.07*greeting);
    mat2 turn=spin(look);
    p.yz=nod*(p.yz-vec2(joints.w,0.0))+vec2(joints.w,0.0);
    p.xz=turn*p.xz; n.yz=nod*n.yz; n.xz=turn*n.xz;
  }else if(color.g>.5 || color.b>.5){
    float side=color.g>.5?1.0:-1.0;
    float wave=side>0.0?greeting:0.0;
    vec3 joint=vec3(joints.x*side,joints.yz);
    mat2 roll=spin(side*(.10+.08*sin(t*2.7)+wave*(1.55+.28*sin(t*6.0))));
    mat2 lift=spin(-.17-.15*sin(t*1.9+side)-wave*.41);
    p-=joint;p.yz=lift*p.yz;p.xy=roll*p.xy;p+=joint;
    n.yz=lift*n.yz;n.xy=roll*n.xy;
  }
  vec3 plan=(modelMatrix*instanceMatrix*vec4(p,1.0)).xyz;
  vec4 mv=viewMatrix*vec4(landPoint(plan),1.0);
  vEye=-mv.xyz; vNormal=mat3(viewMatrix)*landNormal(normalize(mat3(modelMatrix*instanceMatrix)*n),plan);
  vUv=uv;
  gl_Position=projectionMatrix*mv;
}`;

const FIGURE_FRAGMENT = `
uniform sampler2D enamel;
uniform float daylight, clock;
varying vec2 vUv;
varying vec3 vNormal, vEye;
varying float vSeed;
void main(){
  vec3 n=normalize(vNormal), eye=normalize(vEye);
  vec3 base=texture2D(enamel,vUv).rgb;
  vec3 lamp=normalize(vec3(-.57,.82,.59));
  float key=max(0.0,dot(n,lamp)), rim=pow(clamp(1.0-dot(n,eye),0.0,1.0),2.0);
  float lacquer=pow(clamp(dot(n,normalize(lamp+eye)),0.0,1.0),40.0);
  float led=smoothstep(.04,.39,base.b-base.r)*smoothstep(.085,.29,base.g);
  vec3 tint=mix(vec3(.48,1.,.89),vec3(1.,.6,.38),smoothstep(.18,.79,vSeed));
  vec3 paint=mix(base,base*tint,.64*smoothstep(.12,.48,base.r-base.b));
  vec3 col=paint*(vec3(.28,.35,.47)+vec3(.84,.72,.56)*key+.19*daylight);
  // Cool light from the display behind the shoulders, warm ceiling reflection.
  float shimmer=.95+.05*sin(clock*2.7+vSeed*28.);
  col+=rim*mix(vec3(.035,.14,.21),vec3(.23,.135,.048),smoothstep(.15,.83,n.y));
  col+=.23*lacquer+vec3(.03,.75,1.09)*led*shimmer;
  gl_FragColor=vec4(col,1.0);
}`;

const OFFICE_VERTEX = LAND_MV + `
varying vec3 vColor, vLocal, vNormal;
varying float vMode, vSeed;
void main(){
  vMode=uv.x;vSeed=instanceColor.r;vLocal=position;vNormal=normal;vColor=color.rgb;
  gl_Position=projectionMatrix*landMv(instanceMatrix*vec4(position,1.0));
}`;

const OFFICE_FRAGMENT = `
uniform float daylight, clock;
varying vec3 vColor, vLocal, vNormal;
varying float vMode, vSeed;
// Glowing instruments on the recessed workbench. Keep edges stable across
// oblique views and sub-pixel grid spacing.
vec3 instrument(vec2 p, vec3 tint){
  float px=clamp(fwidth(p.x)+fwidth(p.y),.004,.08);
  vec3 ink=mix(vec3(.13,.96,1.),tint,.36);
  vec3 amber=vec3(1.,.51,.12);
  float t=clock*.75+vSeed*41.;
  vec2 grid=abs(fract(p*vec2(12.,8.))-.5);
  vec3 c=vec3(.006,.026,.057)+.08*ink*(1.-smoothstep(.02,.08,min(grid.x,grid.y)))*(1.-smoothstep(.012,.06,px));
  if(vSeed<.34){
    // Paired travelling traces with illuminated sample points.
    float a=abs(p.y-.52-.19*sin(p.x*11.+t)-.071*sin(p.x*22.-t));
    float b=abs(p.y-.46+.22*cos(p.x*8.-t*.8));
    c+=ink*(1.-smoothstep(.008,.015+px,a))+.74*amber*(1.-smoothstep(.005,.012+px,b));
    c+=.58*ink*(1.-smoothstep(.0,.034+px,length(vec2(fract(p.x*7.)-.5,a)*vec2(.18,1.))));
  }else if(vSeed<.69){
    // A rotating orbital chart with a bright satellite.
    vec2 d=(p-.5)*vec2(1.59,1.);
    float r=length(d);
    vec2 axis=vec2(cos(t),sin(t));
    float arc=abs(fract(r*7.5)-.5);
    c+=ink*(.16+.42*step(0.,dot(axis,d)))*(1.-smoothstep(.03,.06+px*6.,arc))*(1.-smoothstep(.38,.44,r));
    c+=amber*(1.-smoothstep(.014,.042+px,length(d-axis*.334)));
    c+=ink*.26*(1.-smoothstep(.0,.19,r));
  }else{
    float x=floor(p.x*22.),h=.45+.21*sin(x*.61+t)+.22*cos(t*1.7+x*.94);
    float bar=smoothstep(.03,.15,fract(p.x*22.))*(1.-smoothstep(.76,.91,fract(p.x*22.)));
    c+=mix(ink,amber,smoothstep(.48,.84,p.y))*bar*(1.-smoothstep(h-px,h+px,p.y))*.79;
  }
  return c+ink*.24*(1.-smoothstep(.003,.01+px,abs(p.y-.934)))*step(.06,p.x)*step(p.x,.46);
}
void main(){
  vec3 lamp=mix(vec3(.42,.79,.97),vec3(1.,.49,.18),step(.51,vSeed));
  vec3 delta=vec3(.0,2.62,-.69)-vLocal;
  float disk=max(dot(normalize(delta),normalize(vNormal)),.0);
  float spot=1.0-smoothstep(.12,.54,length(vLocal.xz+vec2(.0,.68)));
  vec3 col=vColor*(vec3(.13,.22,.35)*(.85+daylight)+lamp*(.27+disk*1.52));
  float floorMask=step(vLocal.y,.35);
  col*=1.0-.69*spot*floorMask;
  // Satin brass inlay at the base of each workstation.
  float edge=abs(length((vLocal.xz+vec2(.0,.68))*vec2(.84,1.))-.464);
  col+=vec3(.33,.145,.042)*floorMask*(1.-smoothstep(.004,.009+min(.035,fwidth(edge)),edge));
  col+=vec3(.004,.045,.06)*smoothstep(1.1,1.67,vLocal.y)*(1.-smoothstep(1.75,2.36,vLocal.y));
  if(vMode>.5)col=vColor*mix(.97,.84,daylight);
  if(vMode>2.5)col=instrument((vLocal.xy-vec2(-.78,1.446))/vec2(1.06,.668),lamp);
  gl_FragColor=vec4(col,1.);
}`;

// A reflective pane in front of the actual diorama. Edge tint grows at grazing angles.
const GLASS_VERTEX = LAND_MV + `
varying float vEdge;
varying vec2 vUv;
void main(){
  vec3 plan=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
  vec4 mv=viewMatrix*vec4(landPoint(plan),1.0);
  vec3 n=mat3(viewMatrix)*landNormal(normalize(mat3(modelMatrix*instanceMatrix)*normal),plan);
  vEdge=1.-clamp(dot(n,normalize(-mv.xyz)),0.,1.); vUv=uv;
  gl_Position=projectionMatrix*mv;
}`;
const GLASS_FRAGMENT = `
varying float vEdge; varying vec2 vUv;
uniform float daylight;
void main(){
  float slope=vUv.y-.26*vUv.x;
  float reflection=smoothstep(.51,.56,slope)*(1.-smoothstep(.65,.94,slope));
  float glint=1.-smoothstep(.003,.013+min(.018,fwidth(slope)),abs(slope-.493));
  vec2 inset=min(vUv,1.-vUv);
  float rim=1.-smoothstep(.022,.05,inset.x);
  gl_FragColor=vec4(.19,.46,.62,.032+.036*daylight+.39*vEdge*vEdge+.063*reflection+.072*glint+.17*rim);
}`;

export function createStudios(scene, windows) {
  const { winTime: clock, winPorts, winCount } = windows.uniforms;
  const daylight = { value: 1 }, materials = [], sets = new Map(), visible = [];
  const frustum = new THREE.Frustum(), clip = new THREE.Matrix4(), previous = new THREE.Matrix4(), delta = new THREE.Vector3(), sphere = new THREE.Sphere();
  const sheet = new THREE.PlaneGeometry(2, 3).translate(0, 1.5, .012);
  const glass = new THREE.ShaderMaterial({ vertexShader: GLASS_VERTEX, fragmentShader: GLASS_FRAGMENT,
    uniforms: { daylight }, transparent: true, depthWrite: false });
  const office = new THREE.ShaderMaterial({ vertexShader: OFFICE_VERTEX, fragmentShader: OFFICE_FRAGMENT,
    uniforms: { daylight, clock }, vertexColors: true });
  materials.push(glass, office);
  let cells = [], dirty = true, tier = 'low', moved = true;
  function invalidate() { dirty = true; }
  // Also cover standalone buildings added to the scene by the picture survey.
  scene.addEventListener('childadded', invalidate);
  scene.addEventListener('childremoved', invalidate);
  function survey() {
    cells = [];
    const instance = new THREE.Matrix4(), world = new THREE.Matrix4();
    scene.traverse(node => {
      if (!node.isMesh || node.material !== windows.material) return;
      node.updateWorldMatrix(true, false);
      for (let i = 0; i < (node.isInstancedMesh ? node.count : 1); i++) {
        if (node.isInstancedMesh) {
          node.getMatrixAt(i, instance);
          world.multiplyMatrices(node.matrixWorld, instance);
        } else world.copy(node.matrixWorld);
        // Skyline LODs are scenery, beyond the playable city.
        if (world.elements[14] < -110) continue;
        cells.push(...studioCells(node.geometry, world));
      }
    });
    dirty = false;
  }
  function batch(name, geometry, material) {
    const mesh = new THREE.InstancedMesh(geometry, material, STUDIO_LIMIT);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(STUDIO_LIMIT * 3), 3);
    mesh.count = 0;
    scene.add(mesh);
    return mesh;
  }
  function install(level, interior, crew) {
    if (!interior || !crew.some(Boolean) || sets.has(level)) return;
    const figures = crew.map((model, i) => {
      if (!model) return null;
      const joints = { value: new THREE.Vector4(...JOINTS[i]) };
      const figure = new THREE.ShaderMaterial({ vertexShader: FIGURE_VERTEX, fragmentShader: FIGURE_FRAGMENT,
        uniforms: { clock, daylight, joints, enamel: { value: model.map } }, vertexColors: true });
      materials.push(figure);
      return batch('studio-' + CREW[i], model.geometry, figure);
    });
    const shells = batch('studio-office', interior.geometry, office), panes = batch('studio-glass', sheet, glass);
    const fallback = figures.find(Boolean);
    sets.set(level, { all: [shells, panes, ...figures.filter(Boolean)],
      groups: figures.map(mesh => [shells, mesh || fallback, panes]) });
  }
  function reset() {
    winCount.value = 0;
    for (const level of sets.values()) for (const m of level.all) { m.count = 0; m.visible = false; }
  }
  // camera is the plan camera (which rooms are near and face it); view the rendered one (which are in the picture).
  function update(camera, day, view = camera) {
    if (tier === 'low' || !sets.size) return;
    daylight.value = day;
    view.updateMatrixWorld();
    clip.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse);
    // Motion and lighting live in shared uniforms. A stationary viewer can
    // reuse the rooms, apertures and GPU buffers even while the robots wave.
    if (!dirty && !moved && previous.equals(clip)) return;
    if (dirty) survey();
    previous.copy(clip);
    moved = false;
    reset();
    const medium = tier === 'medium', limit = medium ? 5 : tier === 'ultra' ? STUDIO_LIMIT : 9;
    const reach = medium ? 24 : 38;
    frustum.setFromProjectionMatrix(clip);
    visible.length = 0;
    for (const cell of cells) {
      delta.subVectors(camera.position, cell.center);
      cell.distance = delta.lengthSq();
      if (cell.distance > reach * reach || delta.dot(cell.normal) < .44 * Math.sqrt(cell.distance)) continue;
      sphere.set(cell.center, 2.4); if (landActive()) mapSphere(sphere);
      if (frustum.intersectsSphere(sphere)) visible.push(cell);
    }
    visible.sort(byDistance);
    for (let i = 0; i < visible.length && i < limit; i++) {
      const room = visible[i];
      const lod = !medium && room.distance < 10 * 10 ? 0 : room.distance < 19 * 19 ? 1 : 2;
      const level = sets.get(lod) || sets.get(2) || sets.get(1) || sets.get(0);
      const group = level.groups[room.variant];
      winPorts.value[winCount.value++].copy(room.center);
      for (let j = 0; j < group.length; j++) {
        const m = group[j];
        m.setMatrixAt(m.count, j === 1 ? room.bot : room.room);
        m.instanceColor.setXYZ(m.count++, room.seed, 0, 0);
        m.visible = true;
      }
    }
    for (const level of sets.values()) for (const m of level.all) if (m.count) {
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor.needsUpdate = true;
    }
  }
  return {
    install, update, invalidate,
    setTier(value) { tier = value; moved = true; reset(); },
    stats: () => ({ active: winCount.value, cells: cells.length, levels: sets.size }),
    dispose() {
      scene.removeEventListener('childadded', invalidate);
      scene.removeEventListener('childremoved', invalidate);
      reset();
      for (const level of sets.values()) for (const m of level.all) { m.removeFromParent(); m.dispose(); }
      sets.clear();
      sheet.dispose();
      for (const material of materials) material.dispose();
      cells.length = visible.length = 0;
    },
  };
}

function byDistance(a, b) { return a.distance - b.distance; }
