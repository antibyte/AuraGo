// Mesh workshop for the two sculpted skins. Sweep profiles and ellipsoids are baked
// once per rigid part, independent of how many windows are on the desktop.
(function () {
    'use strict';

    const vertexShader = `
        attribute vec2 finish;
        varying vec3 vNormal, vPoint;
        varying vec2 vFinish;
        void main() {
            vNormal = normalMatrix * normal;
            vFinish = finish;
            vPoint = (modelViewMatrix * vec4(position, 1.)).xyz;
            gl_Position = projectionMatrix * vec4(vPoint, 1.);
        }`;

    // Analytical studio boxes in reflection space. Colour values are display-referred.
    const fragmentShader = `
        varying vec3 vNormal, vPoint;
        varying vec2 vFinish;
        uniform float lightX, charge;
        float stripe(float d,float w,float blur) { return 1.-smoothstep(w,w+blur,abs(d)); }
        float hash(vec2 p) {
            vec3 q = fract(vec3(p.xyx)*.1031);
            q += dot(q,q.yzx+33.33);
            return fract((q.x+q.y)*q.z);
        }
        vec3 studio(vec3 r) {
            float y = r.y + r.x * .21 + .12 * r.z;
            float x = r.x + .26*r.y;
            vec3 env = mix(vec3(.018,.034,.083),vec3(.39,.52,.76),smoothstep(.0,.92,y));
            env += vec3(.39,.51,.68)*smoothstep(.0,.8,-y);
            env += vec3(.95,.97,1.)*stripe(y-.52,.075,.025);
            env += vec3(.86,.95,1.)*stripe(y-.22,.012,.014);
            env += vec3(.62,.85,1.)*stripe(y+.62,.022,.028);
            env *= 1.-.78*stripe(x-.22,.18,.04);
            env += vec3(1.,.75,.51)*stripe(x-.6,.04,.055);
            env += vec3(.84,.9,1.)*stripe(x+.63,.073,.021);
            env += vec3(.18,.67,.95)*stripe(x+.84,.05,.085);
            env += vec3(.55,.28,.97)*stripe(y+.24,.03,.19);
            return env;
        }
        float spec(vec3 r,vec3 p,float e) { return pow(max(0.,dot(r,normalize(p))),e); }
        void main() {
            vec3 n=normalize(vNormal);
            if(!gl_FrontFacing)n=-n;
            vec3 eye=normalize(-vPoint);
            vec3 r=reflect(-eye,n);
            float rim=pow(1.-clamp(dot(n,eye),0.,1.),2.5);
            r=normalize(r+vec3(.13*lightX,0.,0.));
            float f=vFinish.x, ao=vFinish.y;
            vec3 col;
            if(f < 2.5) {
                vec3 reflection=studio(r);
                col=reflection*.84 + .076 + rim*.36;
                if(f>.5) {
                    // A second, dispersive lobe from the opposite bevel of the optical glass.
                    vec3 a=refract(-eye,n,.68);
                    vec3 b=reflect(a,normalize(vec3(-n.xy,n.z)));
                    vec3 tint=mix(vec3(.09,.86,1.),vec3(.52,.26,1.),smoothstep(-.8,.65,n.x+n.y*.21));
                    vec3 inner=vec3(studio(b+vec3(.054,0.,0.)).r,studio(b).g,studio(b-vec3(.054,0.,0.)).b);
                    col=tint*(.12+.76*inner)+reflection*(.21+.4*rim)+tint*.44*rim;
                    col+=vec3(.13,.6,1.)*spec(b,vec3(-.2,.12,1.),10.)*(.6+charge);
                    if(f>1.5)col=mix(vec3(.15,.83,1.),vec3(.95,.94,1.),.48+.38*charge+.13*n.y);
                }
            } else {
                vec3 key=normalize(vec3(-.55+lightX*.2,.78,.62));
                float a=max(0.,dot(n,key)), b=max(0.,dot(n,normalize(vec3(.9,.35,.1))));
                vec3 flesh=f<3.5?vec3(.74,.674,.53):f<4.5?vec3(.26,.253,.225):vec3(.063,.075,.072);
                col=vec3(.018,.023,.022)+flesh*(.2+.67*a+.22*b);
                col+=vec3(.78,.89,.82)*(spec(r,key,23.)*.45+spec(r,key,105.)*.38);
                col+=vec3(.38,.72,.7)*spec(r,vec3(.85,.12,.52),18.)*.56;
                col+=vec3(.89,.73,.47)*spec(r,vec3(-.75,-.38,.67),34.)*.22;
                col+=vec3(.58,.68,.61)*rim*(.25+.54*max(n.y,0.));
                if(f>5.5)col=vec3(.19,.85,.77)*(.67+charge*.46)+vec3(.61,.44,.31)*max(0.,n.y);
                col*=mix(.45,1.,smoothstep(-2.,.4,vPoint.z+16.));
                col+=.048*(hash(gl_FragCoord.xy)-.5);
            }
            gl_FragColor=vec4(clamp(col*ao,0.,1.),1.);
        }`;

    function workshop(T) {
        const material = new T.ShaderMaterial({
            uniforms: { lightX: { value: 0 }, charge: { value: 0 } },
            vertexShader, fragmentShader, side: T.DoubleSide
        });
        const owned = [];
        const v = (x, y, z) => new T.Vector3(x, y, z);
        function part(build) {
            const pos = [], norm = [], finish = [], index = [];
            function add(geometry, surface, shade) {
                const offset = pos.length / 3;
                const p = geometry.attributes.position.array;
                const n = geometry.attributes.normal.array;
                for (let i = 0; i < p.length; i += 3) {
                    pos.push(p[i], p[i + 1], p[i + 2]);
                    norm.push(n[i], n[i + 1], n[i + 2]);
                    finish.push(surface, shade);
                }
                if (geometry.index) {
                    for (const id of geometry.index.array) index.push(offset + id);
                } else {
                    for (let i = 0; i < p.length / 3; i++) index.push(offset + i);
                }
                geometry.dispose();
            }
            function oval(s, xyz, size, angle = 0, shade = 1, segments = 20) {
                const g = new T.SphereGeometry(1, segments, Math.ceil(segments * .65));
                g.scale(...size).rotateZ(angle).translate(...xyz);
                add(g, s, shade);
            }
            function hoop(s, xyz, radius, thickness, tilt = [0, 0, 0], shade = 1, steps = 80) {
                const g = new T.TorusGeometry(radius, thickness, 12, steps);
                g.rotateX(tilt[0]).rotateY(tilt[1]).rotateZ(tilt[2]).translate(...xyz);
                add(g, s, shade);
            }
            function sweep(s, points, radius, shade = 1, steps = 32, sides = 9, closed = false) {
                const curve = new T.CatmullRomCurve3(points.map(p => v(...p)), closed);
                const g = new T.TubeGeometry(curve, steps, 1, sides, closed);
                const p = g.attributes.position;
                for (let i = 0; i <= steps; i++) {
                    const t = i / steps;
                    const r = typeof radius === 'function' ? radius(t) : radius;
                    const c = curve.getPointAt(t);
                    for (let j = 0; j <= sides; j++) {
                        const id = i * (sides + 1) + j;
                        p.setXYZ(id, c.x + (p.getX(id)-c.x)*r, c.y + (p.getY(id)-c.y)*r, c.z + (p.getZ(id)-c.z)*r);
                    }
                }
                // A changing radius alters the normals, particularly on fluted cables.
                if (typeof radius === 'function') {
                    g.computeVertexNormals();
                    const normals = g.attributes.normal;
                    const a = new T.Vector3(), b = new T.Vector3();
                    for (let i = 0; i <= steps; i++) {
                        const first = i * (sides + 1), last = first + sides;
                        a.fromBufferAttribute(normals, first).add(b.fromBufferAttribute(normals, last)).normalize();
                        normals.setXYZ(first, a.x, a.y, a.z);
                        normals.setXYZ(last, a.x, a.y, a.z);
                    }
                }
                add(g, s, shade);
            }
            build({ oval, hoop, sweep, add, T });
            const geometry = new T.BufferGeometry();
            geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
            geometry.setAttribute('normal', new T.Float32BufferAttribute(norm, 3));
            geometry.setAttribute('finish', new T.Float32BufferAttribute(finish, 2));
            geometry.setIndex(index);
            owned.push(geometry);
            return new T.Mesh(geometry, material);
        }
        return {
            part, group: () => new T.Group(), uniforms: material.uniforms,
            dispose() { owned.forEach(g => g.dispose()); material.dispose(); }
        };
    }

    window.AuraSculptureModel = { workshop };
})();
