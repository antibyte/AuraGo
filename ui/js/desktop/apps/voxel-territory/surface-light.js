import { BoxGeometry, BufferAttribute } from 'three';
import { applyFixtures } from './fixture-grid.js';
import { Finish, finishHighlights, finishLookup } from './surface-materials.js';

export function bloodGeometry() {
    const cube = new BoxGeometry();
    const tags = new Uint8Array(cube.attributes.position.count).fill(Finish.blood);
    return cube.setAttribute('vtSurface', new BufferAttribute(tags, 1));
}

// Use the same light directions, falloff, shadow mask and wall occlusion as
// Three's diffuse term. The response is local to the object, including when
// the entire rig is drawn through one InstancedMesh.
export const finishVertex = /* glsl */ `
attribute float vtSurface;
flat out vec4 vtFinish;
varying vec3 vtLocal;
` + finishLookup(false) + /* glsl */ `
void vtInitFinish() {
    vtLocal=position-normal*.0002;
    vtFinish=vtProfile(int(vtSurface+.5));
}
`;

export const finishDetail = /* glsl */ `
flat in vec4 vtFinish;
varying vec3 vtLocal;
float vtHash(vec3 p) {
    p=fract(p*.1031); p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
}
float vtNoise(vec2 p) {
    vec2 a=floor(p), u=smoothstep(0.,1.,fract(p));
    return mix(mix(vtHash(vec3(a,3.)),vtHash(vec3(a+vec2(1.,0.),3.)),u.x),
        mix(vtHash(vec3(a+vec2(0.,1.),3.)),vtHash(vec3(a+1.,3.)),u.x),u.y);
}
// x is a pigment multiplier, y a local roughness offset. Fade the
// individual fibres and inclusions before they become subpixel highlights.
vec2 vtRelief(vec3 p, float pattern, float footprint) {
    float fade=1.-smoothstep(.012,.065,footprint);
    if(pattern<=0. || fade<=0.) return vec2(1.,0.);
    float fleck=vtHash(floor(p*32.))-.5;
    float fine=1.-smoothstep(.005,.028,footprint);
    float v;
    if(pattern<=6.) {
        float axis=mod(pattern-1.,3.);
        vec3 q=axis<.5?p:(axis<1.5?p.yzx:p.zxy);
        if(pattern>3.) q*=2.6;
        float cut=dot(q.yz,vec2(1.,.79))+.018*sin(q.y*13.+q.z*24.)+.009*sin(q.x*5.7+q.y*8.)+.003*sin(q.x*13.+q.z*16.);
        float rings=sin(cut*94.+1.2*sin(cut*34.));
        float pores=vtHash(floor(vec3(q.x*3.,cut*98.,q.z*4.)))-.5;
        v=(.096*rings+fine*(.19*pores+.055*fleck))*(pattern>3.?.86:1.);
    } else {
        float chip=vtHash(floor(p*12.))-.5;
        if(pattern==7.) v=.098*sin(49.*p.y+1.23*sin(dot(p.xz,vec2(2.4,3.8))))+.11*chip+.16*fleck*fine;
        else if(pattern==8.) v=.11*chip+fine*(.09*fleck-.19*step(.40,fleck));
        else if(pattern==9.) v=.13*chip+fine*(.26*fleck+.22*step(.36,fleck)-.14*step(fleck,-.32));
        else if(pattern==10.) v=.21*chip+fine*(.16*fleck-.18*step(.38,fleck));
        else if(pattern==11.) v=.08*sin(p.y*109.+chip)+.14*chip+.10*fleck*fine;
        else v=.18*chip+fine*(.17*fleck-.26*step(.42,fleck));
    }
    return vec2(1.,0.)+vec2(1.,-.51)*v*fade;
}
`;

const response = finishDetail + finishHighlights(false) + /* glsl */ `
vec3 vtF0;
float vtSlope;
void vtDirect(const in IncidentLight light, const in vec3 p, const in vec3 n,
    const in vec3 eye, const in vec3 coat, const in LambertMaterial mat, inout ReflectedLight result) {
    RE_Direct_Lambert(light,p,n,eye,coat,mat,result);
    float nl=max(0.,dot(n,light.direction));
    if(vtFinish.z>0. && nl>0.) {
        float nh=saturate(dot(n,normalize(eye+light.direction)));
        float glint=1./(1.+vtSlope*(1.-nh*nh));
        float gain=vtSlope>42.?2.55:1.;
        result.directSpecular+=light.color*RECIPROCAL_PI*vtF0*(gain*nl*glint*glint);
    }
}
#undef RE_Direct
#define RE_Direct vtDirect
`;

const prepare = /* glsl */ `
    vec3 vtSize=fwidth(vtLocal);
    if(vtFinish.z>0.) {
        vec2 relief=vtRelief(vtLocal,vtFinish.w,max(vtSize.x,max(vtSize.y,vtSize.z)));
        diffuseColor.rgb*=relief.x;
        float roughness=clamp(vtFinish.x+relief.y,.2,1.);
        float metal=vtFinish.y;
        vtSlope=4./(roughness*roughness*(.6+roughness));
        vtF0=mix(vec3(.055),.10+.47*sqrt(max(vec3(0.),diffuseColor.rgb)),metal)*vtFinish.z*(1.55-roughness);
        diffuseColor.rgb*=1.-.24*metal;
    }
`;

const reflection = /* glsl */ `
    if(vtFinish.z>0.) {
        vec3 eye=normalize(vViewPosition);
        float grazing=1.-saturate(dot(normal,eye));
        vec3 r=transformDirectionByInverseViewMatrix(reflect(-eye,normal),viewMatrix);
        float height=r.y;
        float band=(height-.32)/(.055+.25*vtFinish.x);
        float horizon=(1.-vtFinish.x)/(1.+band*band);
        vec3 sky=reflectedLight.indirectDiffuse/max(diffuseColor.rgb,vec3(.006));
        vec3 sheen=vtF0*(.075+.36*grazing*grazing+.74*horizon)+vec3(.048)*vtFinish.z*grazing*grazing;
        if(vtFinish.w<0.) {
            vec3 p=cameraPosition-transpose(mat3(viewMatrix))*vViewPosition;
            sheen=.18*sheen+vtFilm(r,p,vtF0);
        }
        // Only the hand pass uses a key and a rim. Pick the rear light
        // independently of Three's sorting order.
        #if NUM_DIR_LIGHTS == 2
        if(vtFinish.y>=.7) {
            vec3 a=directionalLights[0].direction, b=directionalLights[1].direction;
            outgoingLight*=1.-.43*vtFinish.y;
            sheen+=vtF0*vtPolish(r,a.z<b.z?a:b,vtFinish.xyz);
        }
        #endif
        outgoingLight+=reflectedLight.directSpecular+sky*sheen;
    }
`;

export function applyFinish(shader, renderer) {
    applyFixtures(shader, renderer);
    shader.vertexShader = finishVertex + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vtInitFinish();`);
    shader.fragmentShader = shader.fragmentShader
        .replace('#include <lights_lambert_pars_fragment>', '#include <lights_lambert_pars_fragment>\n' + response)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + prepare)
        .replace('#include <opaque_fragment>', reflection + '\n#include <opaque_fragment>');
}
