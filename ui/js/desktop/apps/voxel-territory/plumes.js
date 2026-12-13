import * as T from 'three';
export function wisps(mesh, layer, clock) {
    mesh.setColorAt(0, new T.Color(0xffffff));
    mesh.geometry = new T.PlaneGeometry(layer < 3 ? 2.36 : 1.75, layer < 3 ? 2.21 : 1.82);
    mesh.material.dispose();
    mesh.material = new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        defines: { LAYER: layer },
        uniforms: { clock },
        vertexShader: `
    varying vec2 v; varying vec3 hue; varying float seed;
    void main(){
       v=uv;
       seed=fract(float(gl_InstanceID)*.618)*61.;
       #ifdef USE_INSTANCING_COLOR
       hue=instanceColor.rgb;
       #else
       hue=vec3(.5);
       #endif
       vec4 pos=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
       pos.xy+=position.xy*vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz));
       gl_Position=projectionMatrix*pos;
    }
   `,
        fragmentShader: `
    varying vec2 v; varying vec3 hue; varying float seed;
    uniform float clock;
    float hash(vec2 p){vec3 a=fract(vec3(p.xyx)*.1031);a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
    float noise(vec2 p){vec2 b=floor(p),u=fract(p);u=u*u*(3.-2.*u);return mix(mix(hash(b),hash(b+vec2(1.,0.)),u.x),mix(hash(b+vec2(0.,1.)),hash(b+1.),u.x),u.y);}
    void main(){
       vec2 p=v-.5;
       float d=dot(p,p);if(d>.25)discard;
       vec2 q=floor(p*78.)/78.*4.2+seed-vec2(clock*.14,clock*.75);
       float n=noise(q)*.486+noise(q*2.35)*.28+noise(q*5.7)*.154+noise(q*14.31)*.08;
       float shape=1.-smoothstep(.049,.247,d);
       float body=smoothstep(.22,.96,n+.26-.9*d)*shape;
       #if LAYER==1
         vec4 result=vec4((hue+vec3(.143,.086,.04))*(.46+1.04*n),.35*body);
       #elif LAYER==2
         vec4 result=vec4((hue*.56+vec3(.073,.064,.057))*(.21+n*n*2.8+v.y*.38),body*.58);
       #elif LAYER==3
         vec4 result=vec4(mix(vec3(.38,.063,.01),vec3(3.21,1.04,.155),n*n*1.35),body*.65);
       #else
         vec4 result=vec4(mix(vec3(1.84,.37,.036),vec3(4.5,2.54,.927),n*shape)*(.58+.62*hue.r),body*.66);
       #endif
       gl_FragColor=result;
       #include <colorspace_fragment>
    }
   `,
    });
}
