import * as THREE from 'three';
import { STUDIO_LIMIT } from './sysworld-studios.js';

// Interior-mapped window panes for the kit v3 buildings. Decorative, never telemetry.
// Every `city.window` quad carries room coordinates in TEXCOORD_0: u is one unit per bay, left
// to right seen from outside, +16 per facade; v is one unit per storey, 0 at the first upper
// floor, -1 for the ground-floor lobby, +20 per tier. glTF stores V flipped, so rows are 1 - v.
// One shared MeshStandardMaterial (glossy glass that still reflects the environment) adds, per
// room cell, a ray-cast box room behind the glass as emissive light: walls, floor, a ceiling
// light, desks and screens. At close range the occupied bays open onto modelled offices.
// The frame comes from the actual pane axes. Guard every division before the HDR bloom pass.
export const WINDOW_MATERIAL = 'city.window';
const LEVELS = {low: 0, medium: 1, high: 2, ultra: 2};
export const windowLevel = tier => LEVELS[tier] ?? 2;
const clamp01 = v => (v > 0 ? (v < 1 ? v : 1) : 0);
const smoothstep = (x, a, b) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// Same inputs and dusk curve as the pane lighting in sysworld-surfaces.js (day amount and evening
// from sysworld-exploration.js daylight): about 12 % of rooms lit by day, 60 % in the evening and
// 50 % at night; overcast days light a few more. Lobbies are lit from dusk to dawn.
export function windowLighting(day, evening, overcast = 0) {
  const d = clamp01(day), dusk = smoothstep(1 - d, .1, .9);
  return {
    share: Math.min(.9, .12 + .38 * dusk + .1 * clamp01(evening) * dusk + .08 * clamp01(overcast)),
    ambient: .012 + .1 * d,
    lobby: dusk,
    glow: .6 + .9 * dusk,
  };
}

// Room wall tones (phase 6): linear albedo and the cumulative share of rooms (the last entry ends at 1). Warm white,
// cool grey-blue, sage, terracotta, teal and charcoal, so large facades read as rooms, not as rows of pale boxes.
export const WINDOW_TONES = Object.freeze([
  Object.freeze({ upTo: .28, color: Object.freeze([.62, .56, .48]) }),
  Object.freeze({ upTo: .5, color: Object.freeze([.40, .48, .55]) }),
  Object.freeze({ upTo: .64, color: Object.freeze([.42, .50, .40]) }),
  Object.freeze({ upTo: .76, color: Object.freeze([.55, .38, .30]) }),
  Object.freeze({ upTo: .88, color: Object.freeze([.22, .36, .38]) }),
  Object.freeze({ upTo: 1, color: Object.freeze([.26, .25, .27]) }),
]);
const glslFloat = v => (Number.isInteger(v) ? v.toFixed(1) : String(v));
const TONE_GLSL = 'vec3 winTone(float h){return ' + WINDOW_TONES.slice(0, -1).map(t => 'h<' + glslFloat(t.upTo) + '?vec3(' + t.color.map(glslFloat).join(',') + '):').join('')
  + 'vec3(' + WINDOW_TONES.at(-1).color.map(glslFloat).join(',') + ');}';

// The interior mapping looks into the rooms from the eye in the space of vWinPos. On the island (sysworld-land-view.js)
// that is the plan space, so the camera ray is turned and scaled back into it.
const EYE = `
vWinEye=cameraPosition;
#ifdef SW_PLACED
{vec3 ray=swAt-cameraPosition;vec2 d=landDerivative(swPlan.xz);float s=length(d);
vec2 h=swMul(vec2(d.x,-d.y)/s,ray.xz)/s;vWinEye=vWinPos-vec3(h.x,ray.y/s,h.y);}
#endif`;
export const WINDOW_SHADER = {
  vertexPars: 'attribute vec3 winAxU;attribute vec3 winAxV;varying vec3 vWinPos;varying vec3 vWinNrm;varying vec2 vWinRoom;varying float vWinSeed;varying vec3 vWinAxU;varying vec3 vWinAxV;varying vec3 vWinEye;',
  vertexMain: `
#ifdef USE_INSTANCING
mat4 winObject=modelMatrix*instanceMatrix;
#else
mat4 winObject=modelMatrix;
#endif
vWinPos=(winObject*vec4(transformed,1.0)).xyz;
vWinNrm=mat3(winObject)*objectNormal;
vWinAxU=mat3(winObject)*winAxU;vWinAxV=mat3(winObject)*winAxV;
// glTF stores V flipped: rows count upwards from the first upper floor again.
vWinRoom=vec2(uv.x,1.0-uv.y);
// One seed per placed building from its world translation, so instanced towers differ.
vec3 winKey=fract(floor(winObject[3].xyz*4.0)*0.1031);
winKey+=dot(winKey,winKey.zyx+31.32);
vWinSeed=fract((winKey.x+winKey.y)*winKey.z);`,
  fragmentPars: `varying vec3 vWinEye;uniform int winCount;uniform vec3 winPorts[${STUDIO_LIMIT}];
uniform float winTime;uniform vec4 winState;uniform vec3 winSky;
varying vec3 vWinPos;varying vec3 vWinNrm;varying vec2 vWinRoom;varying float vWinSeed;varying vec3 vWinAxU;varying vec3 vWinAxV;
float winHash(vec2 p){vec3 q=fract(vec3(p.xyx)*0.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
// Box coverage with a smooth edge about one pixel wide (aa = pixel footprint in the same units).
float winBox(vec2 p,vec2 lo,vec2 hi,vec2 aa){vec2 s=smoothstep(lo-aa,lo+aa,p)*(1.0-smoothstep(hi-aa,hi+aa,p));return s.x*s.y;}
// Light on a room surface: lamp light falls off a little with depth, daylight a lot (to 12 % at the back).
vec3 winLightAt(vec3 lamp,vec3 fill,float z){return min(lamp*(1.0-0.3*z)+fill*(0.12+0.88*(1.0-z)*(1.0-z)),vec3(1.2));}
${TONE_GLSL}`,
  fragmentMain: `
// Room cell, per-room hashes and the light state (rooms re-roll their light every 20-60 s).
vec2 winCell=floor(vWinRoom),winF=vWinRoom-winCell;
vec2 winAa=max(fwidth(vWinRoom),vec2(1e-4));
vec3 winN=vWinNrm/max(length(vWinNrm),1e-6);
vec3 winV=vWinPos-vWinEye;winV/=max(length(winV),1e-4);
float winFres=pow(clamp(1.0-abs(dot(winV,winN)),0.0,1.0),5.0);
vec2 winKey=winCell+vWinSeed*vec2(71.3,113.9);
float winH0=winHash(winKey),winH1=winHash(winKey*1.31+3.7),winH2=winHash(winKey*0.71+9.1);
float winLobby=step(winCell.y,-0.5);
#if WIN_LEVEL>0
float winEpoch=floor(winTime/(20.0+40.0*winH0)+winH0);
#else
float winEpoch=0.0;
#endif
float winOn=max(step(winHash(winKey+winEpoch*vec2(3.1,1.7)+vec2(5.3,2.9)),winState.x),winLobby*step(0.5,winState.z));
float winH3=winHash(winKey*1.73+5.9);
vec3 winWall=winTone(winH3);
vec3 winLamp=mix(vec3(1.0,0.8,0.56),vec3(0.8,0.9,1.0),step(0.72,winH1))*mix(vec3(1.0),vec3(1.0,0.92,0.78),winLobby);
// Daylight from the unlit ambient fills every room, strongest at the glass.
float winDusk=clamp((winState.w-0.6)*1.1111,0.0,1.0);
float winDay=clamp((winState.y-0.012)*10.0,0.0,1.0);
vec3 winLampL=winLamp*(mix(0.08,0.7,winDusk)*winOn);
vec3 winFill=vec3(0.94,1.0,1.06)*(0.012+0.2*winDay);
vec2 winS=vec2(WIN_BAY,WIN_STOREY);
vec3 winRoomCol;
#if WIN_LEVEL>0
// Tangent frame and metres per room from exact per-pane data: adopt() stores, per vertex, the object-space vector of one room
// unit along u and along v (from positions and uvs); the vertex shader carries them to world space, so panes of any width and
// any object scale are right at every distance, with no screen-space derivative. A degenerate vector falls back to the analytic
// frame (horizontal tangent, rows upwards) and the default room.
vec3 winPu=vWinAxU,winPv=vWinAxV;
float winLu=length(winPu),winLv=length(winPv);
float winOk=step(0.25,winLu)*step(winLu,40.0)*step(0.25,winLv)*step(winLv,40.0);
vec3 winC=cross(vec3(0.0,1.0,0.0),winN);
vec3 winT=mix(winC/max(length(winC),1e-4),winPu/max(winLu,1e-4),winOk);
vec3 winB=mix(vec3(0.0,1.0,0.0),winPv/max(winLv,1e-4),winOk);
winS=mix(winS,vec2(winLu,winLv),winOk);
// A room is opened only after all three batches (shell, resident and glazing) are installed.
// Keep the sill and mullions. The room meshes and the rest of the city share the depth buffer.
if(winCount>0 && dot(vWinPos-vWinEye,vWinPos-vWinEye)<1764.0 && winLobby<.5){
  vec3 center=vWinPos+winPu*(.5-winF.x)+winPv*(.5-winF.y);
  for(int i=0;i<${STUDIO_LIMIT};i++){
    if(i>=winCount)break;
    vec3 dp=center-winPorts[i];
    if(dot(dp,dp)<.0025 && min(winF.x,1.-winF.x)*winS.x>.045 && winF.y>.092 && winF.y<.933)discard;
  }
}
// View ray into a box room one cell wide, one storey high and WIN_DEPTH deep.
vec3 winD=vec3(dot(winV,winT),dot(winV,winB),max(-dot(winV,winN),0.02));
vec3 winSize=vec3(winS,WIN_DEPTH),winP=vec3(winF*winS,0.0);
vec3 winT3=abs(step(0.0,winD)*winSize-winP)/max(abs(winD),vec3(1e-4));
float winHit=min(min(winT3.x,winT3.y),winT3.z);
vec3 winQ=clamp((winP+winD*winHit)/winSize,0.0,1.0);
float winBack=step(winT3.z,min(winT3.x,winT3.y));
float winSide=(1.0-winBack)*step(winT3.x,winT3.y);
float winFlr=(1.0-winBack-winSide)*step(winD.y,0.0);
float winCeil=1.0-winBack-winSide-winFlr;
vec3 winAlb=winWall*(winBack+0.72*winSide+0.9*winCeil)+vec3(0.22,0.2,0.21)*winFlr;
vec2 winAq=min(max(fwidth(winQ.xz),vec2(1e-3)),vec2(0.2));
float winPanel=winCeil*winBox(winQ.xz,vec2(0.28,0.3),vec2(0.72,0.62),winAq*0.6);
winRoomCol=winAlb*winLightAt(winLampL,winFill,winQ.z)+winPanel*winLamp*winOn*mix(0.5,1.2,winDusk);
// Indirect light fades in the corners. The distant offices have a recessed rear
// display, wood dado, desk and a ceiling cove. No billboard figures at any range.
float winEdge=min(min(winQ.x,1.0-winQ.x),min(winQ.y,1.0-winQ.y));
float winWash=winBack*(.55+.45*smoothstep(.0,.25,winEdge))+(1.0-winBack)*(.72+.28*winQ.y);
winRoomCol*=winWash;
float winTrim=smoothstep(.012,.036,abs(winQ.y-.32));
winRoomCol*=mix(vec3(.39,.24,.14),vec3(1.),smoothstep(.26,.34,winQ.y)*winTrim);
float winCove=winBox(winQ.xy,vec2(.045,.86),vec2(.955,.93),min(winAa,vec2(.15)));
float winMonitor=winBox(winQ.xy,vec2(.19,.42),vec2(.75,.72),min(winAa,vec2(.15)));
vec2 winSoft=min(winAa,vec2(.15));
float winDesk=winBox(winQ.xy,vec2(.12,.0),vec2(.86,.35),winSoft);
float winShelf=winBox(winQ.xy,vec2(.085,.35),vec2(.895,.377),winSoft);
float winBooks=winMonitor*step(.43,winH2);
float winSpine=floor(winQ.x*22.);
vec2 winPage=fract(vec2(winQ.x*22.,(winQ.y-.42)*10.));
float winVolume=winHash(vec2(winSpine,winH2+floor((winQ.y-.42)*10.)));
vec3 winBinding=mix(vec3(.055,.36,.45),vec3(.77,.21,.062),winVolume);
float winRow=smoothstep(.04,.21,winPage.x)*smoothstep(.0,.09,winPage.y)*(1.-smoothstep(.7+.24*winVolume,1.,winPage.y));
float winLabel=step(.16,winPage.x)*step(winPage.x,.8)*step(abs(winPage.y-.63),.045);
winBinding+=vec3(.72,.53,.27)*winLabel*(1.-smoothstep(.006,.026,winSoft.y));
winRoomCol*=1.0-.58*winDesk*winBack;
winRoomCol=mix(winRoomCol,winBinding*(.25+.75*winRow)*winLightAt(winLampL,winFill,1.),winBooks*winBack);
float winDivider=1.-smoothstep(.026,.066,abs(winPage.y-.045));
winRoomCol+=winBooks*winBack*winDivider*vec3(.28,.155,.069)*(.14+.72*winOn);
winRoomCol+=winShelf*winBack*vec3(.41,.21,.08)*(.21+.7*winOn);
winRoomCol+=winBack*(winOn+.09*winDay)*(winCove*winLamp*.53+
    winMonitor*step(winH2,.43)*vec3(.06,.32,.49)*(.86+.14*sin(winTime*1.3+winH2*40.0)));
// Blinds in about one room in five, drawn on the glass; slats fade out when they get sub-pixel.
float winBlindTop=0.7-0.6*fract(winH2*41.0);
float winBlind=step(fract(winH1*23.0),0.2)*smoothstep(winBlindTop-winAa.y,winBlindTop+winAa.y,winF.y);
// Slats: anti-aliased triangle wave; they fade to their average colour below about two pixels.
float winSlatPx=winAa.y*WIN_STOREY*12.0;
float winSlatW=smoothstep(0.5-min(winSlatPx,0.5),0.5+min(winSlatPx,0.5),abs(fract(winF.y*WIN_STOREY*12.0)-0.5)*2.0);
float winSlat=mix(0.8+0.2*winSlatW,0.9,smoothstep(0.12,0.25,winSlatPx));
winRoomCol=mix(winRoomCol,vec3(0.55,0.5,0.42)*winSlat*winLightAt(winLampL,winFill,0.0)*0.8,winBlind);
#else
// Low tier: a flat lit or unlit cell, brighter under the ceiling; no parallax, no motion.
winRoomCol=winWall*winLightAt(winLampL,winFill,0.4)*0.8+winLamp*winOn*mix(0.1,0.2,winDusk)*smoothstep(0.35,1.0,winF.y);
#endif
winRoomCol=min(winRoomCol,vec3(WIN_CAP));
winRoomCol*=1.0-winFres;
// A faint frame (mullions on the cell's vertical edges, a spandrel at its foot) so the lowest LOD,
// which has no fins or slabs, still reads as a facade.
vec2 winM=vec2(0.06,0.3)/winS;
float winFrame=max(1.0-smoothstep(winM.x-winAa.x,winM.x+winAa.x,min(winF.x,1.0-winF.x)),1.0-smoothstep(winM.y-winAa.y,winM.y+winAa.y,winF.y));
// Blue hour and warm sunset bands in the curtain wall, with a coherent
// reflection direction across all the floors of a single facade.
vec3 winRef=reflect(winV,winN);
float winBand=smoothstep(-.28,.25,winRef.y);
float winLight=clamp((winState.y-.012)*10.,0.,1.);
// Vary the reflected sky with the backing and angle of each pane. Preserve
// the warm interiors and dark mullions in full sunlight.
vec3 winGlass=mix(vec3(.019,.052,.147),vec3(.015,.133,.132),smoothstep(.23,.61,winH3));
winGlass=mix(winGlass,vec3(.126,.082,.046),smoothstep(.79,.88,winH3));
float winCoat=mix(.22,1.,smoothstep(.15,.83,winH1));
vec3 winSheen=mix(vec3(.007,.021,.039),winGlass,winBand)*(.23+.77*winLight)*winCoat;
winSheen+=winSky*(.023+.35*winFres)*(.57+.43*winBand);
winSheen+=vec3(.38,.16,.07)*winState.z*winState.x*.23*exp(-abs(winRef.y)*6.);
vec3 winGlow=(max(winRoomCol,vec3(0.0))+winSheen)*(.62+.38*winH1)*(1.0-winFrame);
winGlow=min(winGlow,vec3(mix(1.35,.35,winLight)));
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.035,0.042,0.05),winFrame);`,
  roughness: '\nroughnessFactor=mix(roughnessFactor,0.55,winFrame);',
  emissive: '\ntotalEmissiveRadiance+=winGlow;',
  // At noon the direct sun and the environment can add up on a single pane.
  // Compress only bright reflections after lighting, preserving hue, shadow
  // detail and the full night-time range of the lamps.
  daylight: `
float winPeak=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
float winOver=max(0.,winPeak-.16);
float winSoftPeak=.16+winOver/(1.+winOver*6.);
outgoingLight*=mix(1.,min(1.,winSoftPeak/max(winPeak,.001)),winLight);
`,
};

// Own environment intensity for the glass (the scene environment texture is handed over with setEnvironment): by day the
// reflection no longer outshines the rooms behind it, at night the glass keeps a faint sheen.
export const WINDOW_ENV = Object.freeze({ day: .12, night: .08 });

// Exact room axes of a pane geometry: for every vertex of a window triangle the object-space vector of one room unit along u
// (uv.x) and along v (rows upwards, 1 - uv.y), solved from the triangle's positions and uvs and stored as the attributes winAxU
// and winAxV (the geometry owner disposes them). Done once per geometry; returns whether anything was added.
export function addPaneAxes(geometry, windowSlot = () => true) {
  const pos = geometry?.getAttribute?.('position'), uv = geometry?.getAttribute?.('uv');
  if (!pos || !uv || geometry.getAttribute('winAxU')) return false;
  const index = geometry.index, n = pos.count, axU = new Float32Array(n * 3), axV = new Float32Array(n * 3);
  const groups = geometry.groups.length ? geometry.groups : [{ start: 0, count: index ? index.count : n, materialIndex: 0 }];
  const vertex = i => (index ? index.getX(i) : i);
  const p = [0, 0, 0].map(() => [0, 0, 0]);
  for (const g of groups) {
    if (!windowSlot(g.materialIndex)) continue;
    for (let i = g.start; i + 2 < g.start + g.count; i += 3) {
      const j = [vertex(i), vertex(i + 1), vertex(i + 2)];
      for (let k = 0; k < 3; k++) { p[k][0] = pos.getX(j[k]); p[k][1] = pos.getY(j[k]); p[k][2] = pos.getZ(j[k]); }
      const du1 = uv.getX(j[1]) - uv.getX(j[0]), dv1 = uv.getY(j[0]) - uv.getY(j[1]);   // v rows count upwards: v = 1 - uv.y
      const du2 = uv.getX(j[2]) - uv.getX(j[0]), dv2 = uv.getY(j[0]) - uv.getY(j[2]);
      const det = du1 * dv2 - du2 * dv1;
      if (!(Math.abs(det) > 1e-12)) continue;
      for (let c = 0; c < 3; c++) {
        const e1 = p[1][c] - p[0][c], e2 = p[2][c] - p[0][c];
        const u = (e1 * dv2 - e2 * dv1) / det, v = (e2 * du1 - e1 * du2) / det;
        for (const k of j) { axU[k * 3 + c] = u; axV[k * 3 + c] = v; }
      }
    }
  }
  geometry.setAttribute('winAxU', new THREE.BufferAttribute(axU, 3));
  geometry.setAttribute('winAxV', new THREE.BufferAttribute(axV, 3));
  return true;
}

export function createWindows() {
  const uniforms = {
    winTime: {value: 0},
    winState: {value: new THREE.Vector4(.12, .112, 0, .6)},   // lit share, unlit ambient, lobby, lit glow
    winSky: {value: new THREE.Color(0x08121e)},
    winCount: {value: 0},
    winPorts: {value: Array.from({length: STUDIO_LIMIT}, () => new THREE.Vector3())},
  };
  let level = 2, tier = 'high', reduced = false, meshes = 0, disposed = false;
  const material = new THREE.MeshStandardMaterial({
    name: WINDOW_MATERIAL, color: new THREE.Color(.018, .032, .045), roughness: .08, metalness: 0, vertexColors: true,
  });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    const head = `#define WIN_LEVEL ${level}\n#define WIN_DEPTH 3.0\n#define WIN_BAY 1.9\n#define WIN_STOREY 3.05\n#define WIN_CAP 1.1\n`;
    shader.vertexShader = head + shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + WINDOW_SHADER.vertexPars)
      .replace('#include <begin_vertex>', '#include <begin_vertex>' + WINDOW_SHADER.vertexMain)
      .replace('#include <project_vertex>', '#include <project_vertex>' + EYE);
    shader.fragmentShader = head + shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + WINDOW_SHADER.fragmentPars)
      .replace('#include <color_fragment>', '#include <color_fragment>' + WINDOW_SHADER.fragmentMain)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>' + WINDOW_SHADER.roughness)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>' + WINDOW_SHADER.emissive)
      .replace('#include <opaque_fragment>', WINDOW_SHADER.daylight + '#include <opaque_fragment>');
  };
  material.customProgramCacheKey = () => 'sw-windows|' + level;
  return {
    material, uniforms,
    owns: m => m === material,
    // Swaps every city.window slot of a mesh for the shared material and disposes the loaded one.
    adopt(mesh) {
      if (!mesh?.isMesh || disposed) return false;
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      let hit = false;
      const next = list.map(m => {
        if (m === material || m?.name !== WINDOW_MATERIAL) return m;
        hit = true; m.dispose(); return material;
      });
      if (!hit) return false;
      addPaneAxes(mesh.geometry, i => list[i]?.name === WINDOW_MATERIAL || list[i] === material);
      mesh.material = Array.isArray(mesh.material) ? next : next[0];
      meshes++;
      return true;
    },
    setLighting(day, evening, overcast = 0, sky = null) {
      const l = windowLighting(day, evening, overcast);
      uniforms.winState.value.set(l.share, l.ambient, l.lobby, l.glow);
      if (sky) uniforms.winSky.value.copy(sky);
      material.envMapIntensity = WINDOW_ENV.night + (WINDOW_ENV.day - WINDOW_ENV.night) * clamp01(day);
    },
    // The same PMREM texture the scene uses; null leaves the glass on the scene environment.
    setEnvironment(texture) {
      const next = texture || null;
      if (material.envMap === next) return;
      material.envMap = next; material.needsUpdate = true;
    },
    setTier(value) {
      tier = value;
      const next = windowLevel(value);
      if (next !== level) { level = next; material.needsUpdate = true; }
    },
    setReducedMotion(value) { reduced = !!value; },
    // The studios and the room lights share the same pausable clock.
    update(dt, animated) {
      if (!animated || reduced || disposed) return;
      uniforms.winTime.value = (uniforms.winTime.value + Math.min(.1, Math.max(0, dt || 0))) % 7200;
    },
    stats: () => ({
      level, tier, reduced, meshes, offices: uniforms.winCount.value,
      share: +uniforms.winState.value.x.toFixed(2), lobby: +uniforms.winState.value.z.toFixed(2),
      glow: +uniforms.winState.value.w.toFixed(2), time: +uniforms.winTime.value.toFixed(1),
    }),
    dispose() { disposed = true; uniforms.winCount.value = 0; material.dispose(); },
  };
}
