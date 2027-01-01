import * as T from 'three';
import { clamp } from './maps.js';
import { blastCloud, blastCore, intensity } from './heat.js';

// Rasterize the exit faces of a closed volume. Each instance integrates a
// different interval of the eye ray, from back to front. Depth-test those
// intervals against the actual street, even without an HDR depth texture.
const vertexShader = `
    varying vec3 eye, exitPoint, extent;
    varying vec2 projection;
    flat varying float interval;
    void main() {
        mat4 box = modelMatrix * instanceMatrix;
        extent = vec3(box[0].x, box[1].y, box[2].z);
        eye = (cameraPosition - box[3].xyz) / extent;
        exitPoint = position;
        projection = vec2(projectionMatrix[2].z, projectionMatrix[3].z);
        interval = float(gl_InstanceID % INTERVALS);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
    }
`;
const fragmentShader = `
    uniform highp sampler3D field;
    uniform vec3 seed, haze, tint;
    uniform vec2 axis;
    uniform float age, clock, fuel, opacity, flash, fogDensity;
    uniform bool sustained;
    varying vec3 eye, exitPoint, extent;
    varying vec2 projection;
    flat varying float interval;

    // Evaluate radiance and extinction in a fixed, advected 3D noise field.
    // The hot front curls outwards while dense, cooler pockets rise through it.
    vec4 medium(vec3 p) {
        #ifdef DRIFT
            // Stretch the folds along the wind and let the loose upper edge
            // travel faster than the denser layer brushing the street.
            vec3 flow = vec3(axis.x, .17, axis.y) * clock * (.19 + .065 * p.y);
            vec3 q = p * vec3(.54,.44,.69) + seed - flow;
            float roll = texture(field,q).r;
            float eddy = texture(field,q.zxy*1.93 + .65*roll - flow.yzx*.63).r;
            float grain = texture(field,q*3.47 + .48*eddy - flow).r;
            float folds = (roll-.5)*1.3 + (eddy-.5)*.84 + (grain-.5)*.43;
            float r = length(p);
            float wisp = smoothstep(-.19,.44,.66-r+folds-.21*p.y)*(1.-smoothstep(.64,1.,r));
            return vec4(tint*(.70+.48*eddy+.17*p.y), wisp*opacity);
        #else
        float rise = p.y * .5 + .5;
        float speed = sustained ? .68 : .29;
        vec3 drift = clock * vec3(.064, speed, -.046);
        vec3 q = p * (sustained ? vec3(.93,.51,.93) : vec3(.56,.61,.56)) + seed - drift;
        float n = texture(field, q).r;
        vec3 warp = q.zxy * 1.94 + .71 * n - (sustained ? seed.yzx : drift.yzx * .68);
        float curl = texture(field, warp).r;
        float grain = texture(field, warp.yzx * 2.64 + .71 * curl).r;
        float billow = (n-.49)*1.48 + (curl-.5)*.81 + (grain-.5)*.41;
        vec2 lateral = p.xz;
        float mass, heat;
        #ifdef DUST
            float rim = .64 - length(p) + billow*.86;
            float density = smoothstep(-.13,.36,rim)*(1.-smoothstep(.72,1.,length(p)));
            vec3 dust = mix(vec3(.089,.067,.048),vec3(.69,.5,.31),n+.18*p.y);
            dust += vec3(.82,.28,.044)*(1.-smoothstep(0.,.48,age));
            return vec4(dust,density*opacity);
        #endif
        if (sustained) {
            lateral -= vec2(.37,.13) * rise * rise + (vec2(n,curl)-.5)*(.35+rise*.45);
            float radial = length(lateral);
            float flicker = (n-.5)*1.12 + (curl-.5)*1.8 + (grain-.5)*1.41;
            float body = 1.055-1.51*radial-1.52*rise+.058*fuel+flicker*(.79+.98*rise);
            heat = smoothstep(-.07,.97,body)*(1.-smoothstep(.46,.94,rise));
            vec2 peel = lateral - vec2(.24,.09)*smoothstep(.15,.83,p.y);
            float column = .19+.46*rise+.13*fuel-length(peel)+(n-.5)*1.3+(curl-.5)*.84;
            column -= smoothstep(.28,.99,p.y)*(.24+.87*(grain-.5));
            float smoke = smoothstep(.16,.57,rise-.4*heat);
            mass = mix(smoothstep(-.15,.21,body),smoothstep(-.13,.23,column),smoke);
            mass *= (1.-smoothstep(.78,1.,length(p)))*(.54+.5*heat+.48*fuel*smoke);
        } else {
            // A broad rolling cap, a darker stem and uneven outer lobes.
            float crown = smoothstep(.17,.79,age);
            float driftCap = smoothstep(.43,1.2,age)*smoothstep(-.54,.68,p.y);
            lateral -= driftCap*(vec2(.42,.18)*driftCap+.71*(vec2(n,curl)-.5));
            lateral *= 1. + crown * (.28 - .6*rise);
            float r = length(vec3(lateral, p.y - crown*.11));
            // Grow offset, overlapping lobes. Their silhouette and the
            // gaps between them stay fixed in space when the camera orbits.
            lateral = mat2(axis.x,-axis.y,axis.y,axis.x)*lateral;
            vec3 w = vec3(lateral.x, p.y, lateral.y) + (vec3(n,curl,grain)-.5)*.27;
            float open = .69 + .31*smoothstep(.03,.41,age);
            float lobe = ${blastCore} - length(w);
            lobe = max(lobe, .295 - length(w-vec3(.49,.16,-.24)*open));
            lobe = max(lobe, .32 - length(w-vec3(-.43,.04,-.35)*open));
            lobe = max(lobe, .31 - length(w-vec3(-.19,.47,.14)*open));
            lobe = max(lobe, .27 - length(w-vec3(.23,-.04,.46)*open));
            lobe = max(lobe, .23 - length(w-vec3(-.52,-.17,.23)*open));
            lobe = max(lobe, .43*driftCap - length(w-vec3(.18,.37,.09)));
            float edge = 1. - smoothstep(.8,1.,length(p));
            mass = smoothstep(-.052,.178,lobe + .48*billow) * edge;
            float cooling = smoothstep(.02, .87 + .26*fuel, age);
            heat = .97 - r*1.23 + billow*.98 + (grain-.5)*.87 - cooling*1.39;
            heat += .06*fuel - .16*rise + .27*(1.-smoothstep(.04,.18,age));
        }
        if (mass < .002) return vec4(0.);
        float shade = texture(field, q + vec3(.064,.12,-.036)).r;
        float sky = clamp(.15 + .52*rise + .12*p.x + (n-shade)*1.9 + (curl-.5)*.73, 0., 1.);
        vec3 soot = mix(vec3(.021,.017,.018),vec3(.31,.26,.217)+haze*.15,sky*sky);
        soot *= 1. - .64*fuel;
        vec3 glow = mix(vec3(.85,.049,.004),vec3(3.9,.65,.023),smoothstep(.09,.55,heat));
        glow = mix(glow,vec3(6.4,3.55,.93),smoothstep(.49,.91,heat));
        glow += vec3(1.,2.,3.2)*smoothstep(.88,1.25,heat);
        #ifndef HDR
            glow = mix(vec3(1.,.085,.002),vec3(1.6,.48,.012),smoothstep(.04,.53,heat));
            glow = mix(glow,vec3(1.6,1.21,.56),smoothstep(.52,.98,heat));
        #endif
        vec3 color = mix(soot, glow * flash, smoothstep(sustained ? .02 : -.12,.26,heat));
        return vec4(color, mass * opacity * (1.14 + .98*curl));
        #endif
    }

    void main() {
        vec3 ray = normalize(exitPoint-eye);
        vec3 side = cross(eye,ray);
        float chord = 1. - dot(side,side);
        if (chord <= 0.) discard;
        float mid = -dot(eye,ray);
        float nearT = max(0.,mid-sqrt(chord));
        float farT = mid+sqrt(chord);
        if (farT <= nearT) discard;
        float lengthT = (farT-nearT)/float(INTERVALS);
        float start = farT - (interval+1.)*lengthT;
        float viewZ = -(viewMatrix * vec4(ray*extent,0.)).z;
        float depth = viewZ*(start+.5*lengthT);
        gl_FragDepth = .5*(1.-projection.x+projection.y/max(.041,depth));
        float stepT = lengthT / float(SAMPLES);
        float path = stepT * length(ray*extent);
        vec3 color = vec3(0.);
        float transmission = 1.;
        for(int i=0; i<SAMPLES; i++) {
            vec4 value = medium(eye+ray*(start+(float(i)+.5)*stepT));
            float alpha = 1.-exp(-value.a*path);
            color += transmission*alpha*value.rgb;
            transmission *= 1.-alpha;
        }
        if (transmission > .999) discard;
        float fog = depth*fogDensity;
        color = mix(haze, color/(1.-transmission), exp(-fog*fog));
        gl_FragColor = vec4(color,1.-transmission);
        #include <colorspace_fragment>
    }
`;

// All local volumes integrate through the same depth-tested intervals.
// The smoke pass owns the shared turbulence texture for this scene.
export function volumeMaterial(scene, field, ultra, haze, defines) {
    return new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: T.BackSide,
        defines: { ...defines, ...(ultra && { HDR: 1 }) },
        uniforms: {
            field: { value: field },
            haze: { value: haze },
            fogDensity: { value: scene.fog?.density ?? 0.016 },
            seed: { value: new T.Vector3() },
            axis: { value: new T.Vector2() },
            clock: { value: 0 },
            age: { value: 0 },
            fuel: { value: 0 },
            opacity: { value: 1 },
            flash: { value: 1 },
            sustained: { value: false },
        },
        ...(ultra && {
            blending: T.CustomBlending,
            blendSrc: T.SrcAlphaFactor,
            blendDst: T.OneMinusSrcAlphaFactor,
            blendSrcAlpha: T.ZeroFactor,
            blendDstAlpha: T.OneMinusSrcAlphaFactor,
        }),
        vertexShader,
        fragmentShader,
    });
}

export function blastVolumes(scene, world, field, ultra) {
    const cube = new T.BoxGeometry(2, 2, 2);
    const pool = [],
        cloud = {};
    const haze = new T.Color(world.site.fog);
    const intervals = ultra ? 8 : 5;
    const dust = [],
        matrix = new T.Matrix4();
    const puffs = ultra ? 13 : 7;
    const layers = 3;
    function allocate(dustPass = false) {
        const material = volumeMaterial(scene, field, ultra, haze, {
            INTERVALS: dustPass ? layers : intervals,
            SAMPLES: dustPass ? 2 : ultra ? 4 : 3,
            ...(dustPass && { DUST: 1 }),
        });
        const mesh = new T.InstancedMesh(cube, material, dustPass ? puffs * layers : intervals);
        mesh.renderOrder = dustPass ? 5 : 6;
        scene.add(mesh);
        (dustPass ? dust : pool).push(mesh);
        return mesh;
    }
    return (bursts, fires, t, reduced, collapses = []) => {
        let used = 0,
            hazy = 0;
        function grit(e, age, scale) {
            const mesh = dust[hazy++] || allocate(true);
            const u = mesh.material.uniforms;
            mesh.name = 'Dust jets';
            mesh.visible = true;
            mesh.count = puffs * layers;
            mesh.position.set(e.x, e.y, e.z);
            u.seed.value.set(e.x * 0.21, e.z * 0.37, e.time % 17);
            const heavy = e.code === 'support';
            const build = heavy ? 1 - 0.92 * Math.exp(-age * 3.8) : 1;
            u.opacity.value = 1.32 * (1 - age / 1.74) ** 2 * build;
            u.age.value = u.clock.value = age;
            for (let j = 0; j < puffs; j++) {
                const angle = j * 2.4 + e.x + e.z;
                const f = ((j * 17) % 13) / 13;
                // Split the same puff budget between a fast ground surge and
                // slower, rising jets of dirt. Both renderers use these bounds.
                const jet = heavy && j % 3 === 0;
                const surge = heavy && !jet;
                const r = scale * (1.84 + 3.63 * f) * (1 - Math.exp(-age * (surge ? 11 : heavy ? 6 : 5.2)))
                    * (surge ? 1.18 : jet ? 0.87 : 1);
                const arc = jet ? scale * (2.1 + 1.6 * f) * age * (1.74 - age) : 0;
                const h = age * (0.27 + f * 0.79) * (surge ? 0.55 : 1) + 0.1 + arc;
                const radius = scale * (0.31 + Math.sqrt(age) * (1.76 + f * 0.61));
                const extent = radius * (jet ? 1.06 : surge ? 0.36 : j % 3 ? 0.47 : 0.82);
                const lift = e.ceiling === undefined ? h : Math.min(h, e.ceiling - e.y - extent);
                matrix.makeScale(radius, extent, radius * 0.94);
                matrix.setPosition(Math.cos(angle) * r, lift, Math.sin(angle) * r);
                for (let n = 0; n < layers; n++) mesh.setMatrixAt(j * layers + n, matrix);
            }
            mesh.instanceMatrix.needsUpdate = true;
            mesh.computeBoundingSphere();
        }
        function emit(e, sustained) {
            const age = Math.max(0, t - (sustained ? e.born : e.time));
            const fuel = e.code === 'fuel' || !!e.fuel;
            const mesh = pool[used++] || allocate();
            const u = mesh.material.uniforms;
            mesh.name = sustained ? 'Debris fire' : 'Blast volume';
            mesh.visible = true;
            mesh.count = intervals;
            u.seed.value.set(e.x * 0.313, e.z * 0.175, (e.time ?? e.born) % 17);
            const angle = e.x * 17 + e.z * 7 + (e.time ?? e.born);
            u.axis.value.set(Math.cos(angle), Math.sin(angle));
            u.sustained.value = sustained;
            u.age.value = age;
            u.fuel.value = +fuel;
            u.clock.value = reduced ? 0 : sustained ? age : Math.sqrt(age + 0.05);
            u.flash.value = (reduced ? 0.45 : 1) * (sustained ? 0.7 : 1);
            if (sustained) {
                const f = intensity(e, t);
                const r = e.size * (0.55 + 0.45 * f);
                const h = r * (1.38 + Math.min(1, age * 0.68) * 1.25);
                mesh.position.set(e.x, e.y + h * 0.95, e.z);
                mesh.scale.set(2.06 * r, h, 2.06 * r);
                u.opacity.value = 1.95 * f;
            } else {
                blastCloud(e, age, cloud);
                if (!reduced && e.code === 'support') u.flash.value += 1.6 * Math.exp(-age * 4.2);
                if (!reduced && age < 1.74 && e.y < 1.8) grit(e, age, cloud.scale);
                mesh.position.set(cloud.x, cloud.y, cloud.z);
                mesh.scale.set(cloud.width, cloud.height, cloud.width * 0.96);
                u.opacity.value = 1.31 * clamp((3.65 - age) / 2.68, 0, 1) ** 1.8;
            }
        }
        for (const e of bursts) emit(e, false);
        for (const e of collapses) grit(e, Math.max(0, t - e.time), e.scale);
        for (const f of fires) emit(f, true);
        while (hazy < dust.length) {
            dust[hazy].count = 0;
            dust[hazy++].visible = false;
        }
        while (used < pool.length) {
            pool[used].count = 0;
            pool[used++].visible = false;
        }
    };
}
