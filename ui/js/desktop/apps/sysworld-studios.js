import * as THREE from 'three';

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
const FIGURE_VERTEX = `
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
  vec4 mv=modelViewMatrix*instanceMatrix*vec4(p,1.0);
  vEye=-mv.xyz; vNormal=mat3(modelViewMatrix*instanceMatrix)*n;
  vUv=uv;
  gl_Position=projectionMatrix*mv;
}`;

const FIGURE_FRAGMENT = `
uniform sampler2D enamel;
uniform float daylight;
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
  col+=rim*vec3(.08,.15,.19)+.23*lacquer+vec3(.03,.75,1.09)*led;
  gl_FragColor=vec4(col,1.0);
}`;

const OFFICE_VERTEX = `
varying vec3 vColor, vLocal, vNormal;
varying float vMode, vSeed;
void main(){
  vMode=uv.x;vSeed=instanceColor.r;vLocal=position;vNormal=normal;vColor=color.rgb;
  gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0);
}`;

const OFFICE_FRAGMENT = `
uniform float daylight, clock;
varying vec3 vColor, vLocal, vNormal;
varying float vMode, vSeed;
void main(){
  vec3 lamp=mix(vec3(.42,.79,.97),vec3(1.,.49,.18),step(.51,vSeed));
  vec3 delta=vec3(.0,2.62,-.69)-vLocal;
  float disk=max(dot(normalize(delta),normalize(vNormal)),.0);
  float spot=1.0-smoothstep(.12,.54,length(vLocal.xz+vec2(.0,.68)));
  vec3 col=vColor*(vec3(.13,.22,.35)*(.85+daylight)+lamp*(.27+disk*1.52));
  col*=1.0-.65*spot*step(vLocal.y,.35);
  if(vMode>.5)col=vColor*mix(.97,.84,daylight);
  if(vMode>2.5){
    float scan=sin(floor(vLocal.x*36.)*.47+clock*2.+vSeed*48.);
    float plot=step(vLocal.y,1.71+scan*.24)*step(.2,fract(vLocal.x*36.));
    if(vSeed<.45)plot=step(.73,fract(vLocal.y*15.))*step(vLocal.x,.06+.12*scan);
    col=mix(vColor,lamp,.53)*(.12+.63*plot);
  }
  gl_FragColor=vec4(col,1.);
}`;

// A reflective pane in front of the actual diorama. Edge tint grows at grazing angles.
const GLASS_VERTEX = `
varying float vEdge;
varying vec2 vUv;
void main(){
  vec4 mv=modelViewMatrix*instanceMatrix*vec4(position,1.);
  vec3 n=normalize(mat3(modelViewMatrix*instanceMatrix)*normal);
  vEdge=1.-clamp(dot(n,normalize(-mv.xyz)),0.,1.); vUv=uv;
  gl_Position=projectionMatrix*mv;
}`;
const GLASS_FRAGMENT = `
varying float vEdge; varying vec2 vUv;
uniform float daylight;
void main(){
  float reflection=smoothstep(.51,.56,vUv.y-.26*vUv.x)*(1.-smoothstep(.65,.94,vUv.y-.26*vUv.x));
  gl_FragColor=vec4(.19,.46,.62,.043+.045*daylight+.39*vEdge*vEdge+.052*reflection);
}`;

export function createStudios(scene, windows) {
  const { winTime: clock, winPorts, winCount } = windows.uniforms;
  const daylight = { value: 1 }, materials = [], sets = new Map(), visible = [];
  const frustum = new THREE.Frustum(), clip = new THREE.Matrix4(), delta = new THREE.Vector3(), sphere = new THREE.Sphere();
  const sheet = new THREE.PlaneGeometry(2, 3).translate(0, 1.5, .012);
  const glass = new THREE.ShaderMaterial({ vertexShader: GLASS_VERTEX, fragmentShader: GLASS_FRAGMENT,
    uniforms: { daylight }, transparent: true, depthWrite: false });
  const office = new THREE.ShaderMaterial({ vertexShader: OFFICE_VERTEX, fragmentShader: OFFICE_FRAGMENT,
    uniforms: { daylight, clock }, vertexColors: true });
  materials.push(glass, office);
  let cells = [], dirty = true, tier = 'low';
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
  function update(camera, day) {
    reset();
    if (tier === 'low' || !sets.size) return;
    if (dirty) survey();
    daylight.value = day;
    const medium = tier === 'medium', limit = medium ? 5 : tier === 'ultra' ? STUDIO_LIMIT : 9;
    const reach = medium ? 24 : 38;
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    visible.length = 0;
    for (const cell of cells) {
      delta.subVectors(camera.position, cell.center);
      cell.distance = delta.lengthSq();
      if (cell.distance > reach * reach || delta.dot(cell.normal) < .44 * Math.sqrt(cell.distance)) continue;
      if (frustum.intersectsSphere(sphere.set(cell.center, 2.4))) visible.push(cell);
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
    setTier(value) { tier = value; reset(); },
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
