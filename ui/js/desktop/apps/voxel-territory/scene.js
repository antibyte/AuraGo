import * as T from 'three';
import { sites, random, clamp } from './maps.js';
import { makeWorld, floorAt, clear } from './world.js';
import { fallMotion } from './fall.js';
import { town, machinery, masonry } from './scenery.js';
import { highGround } from './landview.js';
import { armory } from './units.js';
import { graphicsControl, ULTRA } from './graphics.js';
import { lightField } from './lighting.js';
import { lens, softwareRenderer, supportsUltra } from './postprocess.js';
import { fieldStores, handTools } from './equipment.js';

function disposeTree(root) {
    const list = new Set();
    root.traverse((n) => {
        if (n.geometry) list.add(n.geometry);
        if (n.material) list.add(n.material);
        if (n.shadow) list.add(n.shadow);
        if (n.isInstancedMesh) list.add(n);
    });
    for (const entry of list) entry.dispose();
    root.clear();
}
function skyDome(s, scene, ultra) {
    const uniforms = {
        top: { value: new T.Color(s.sky) },
        lightDir: { value: new T.Vector3(0.79, 0.42, -0.33).normalize() },
        base: { value: new T.Color(s.fog) },
        night: { value: +(s.mood === 'night') },
        time: { value: 0 },
    };
    const sky = new T.Mesh(
        new T.SphereGeometry(160, 32, 18),
        new T.ShaderMaterial({
            uniforms,
            defines: ultra ? { VT_ULTRA: 1 } : {},
            side: T.BackSide,
            depthWrite: false,
            vertexShader: `varying vec3 pt;
        void main(){pt=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
            fragmentShader: `varying vec3 pt;uniform vec3 top,base,lightDir;uniform float night,time;
        float hash(vec2 p){return fract(sin(dot(p,vec2(17.13,71.77)))*4134.27);}
        float n(vec2 p){vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
        void main(){
          vec3 ray=normalize(pt);float t=smoothstep(-.04,.68,ray.y);
          vec3 col=mix(base,top,t);vec2 uv=ray.xz/(abs(ray.y)+.08)*1.25+vec2(time*.004,0.);
          float cloud=n(uv)*.6+n(uv*2.7)*.25+n(uv*6.)*.15;
          col=mix(col,base*1.14,smoothstep(.43,.88,cloud)*.68*t);
          float a=max(0.,dot(ray,lightDir));
          #ifdef VT_ULTRA
          col+=mix(vec3(1.,.68,.37),vec3(.76,.88,1.),night)*(pow(a,8.)*.26+pow(a,75.)*.91+smoothstep(.9993,.99967,a)*4.3);
          #else
          col+=mix(vec3(1.,.68,.37),vec3(.76,.88,1.),night)*(pow(a,24.)*.25+smoothstep(.9982,.9986,a)*1.6);
          #endif
          col+=night*step(.998,hash(floor(ray.xz/(ray.y+.09)*180.)))*t*.63;
          #ifdef VT_ULTRA
          col*=mix(1.46,.92,night);
          #endif
          gl_FragColor=vec4(col,1.);
          #include <colorspace_fragment>
        }`,
        }),
    );
    scene.add(sky);
    return sky;
}
function glows(positions, scene) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions.flat(), 3));
    const lights = new T.Points(
        geometry,
        new T.ShaderMaterial({
            transparent: true,
            blending: T.AdditiveBlending,
            depthWrite: false,
            vertexShader: `void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(2100./-p.z,4.,205.);}`,
            fragmentShader: `void main(){float v=max(0.,1.-length(gl_PointCoord-.5)*2.);gl_FragColor=vec4(1.,.55,.18,v*v*.52);}`,
        }),
    );
    scene.add(lights);
}
function atmosphere(w, scene) {
    const s = w.site,
        rnd = random(w.index + 132),
        rain = s.mood === 'rain',
        snow = s.mood === 'snow',
        ember = s.mood === 'ember';
    const count = rain ? 2200 : snow ? 1500 : ember ? 580 : 290;
    const points = new Float32Array(count * 3);
    for (let i = 0; i < points.length; i += 3) {
        points[i] = (rnd() - 0.5) * 50;
        points[i + 1] = rnd() * 21;
        points[i + 2] = (rnd() - 0.5) * 50;
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(points, 3));
    const weather = new T.Points(
        geo,
        new T.PointsMaterial({
            color: ember ? 0xff9842 : snow ? 0xf9fcff : rain ? 0xbdcedd : 0xf9d9a1,
            size: snow ? 0.068 : rain ? 0.044 : 0.036,
            transparent: true,
            opacity: snow ? 0.84 : 0.56,
            depthWrite: false,
        }),
    );
    scene.add(weather);
    const water = [];
    if (s.water) {
        const surface = new T.Mesh(
            new T.PlaneGeometry(125, 40),
            new T.MeshPhongMaterial({ color: w.index === 1 ? 0x658e93 : 0x244755, specular: 0x8db7bc, shininess: 30 }),
        );
        surface.rotation.x = -Math.PI / 2;
        surface.position.set(0, -0.52, s.water + 20);
        scene.add(surface);
        water.push(surface);
        const ripples = new T.InstancedMesh(
            new T.BoxGeometry(1, 0.018, 0.11),
            new T.MeshBasicMaterial({ color: 0xb7e5e0, transparent: true, opacity: 0.35 }),
            420,
        );
        const temp = new T.Object3D();
        for (let i = 0; i < 420; i++) {
            temp.position.set(rnd() * 122 - 61, -0.48, s.water + rnd() * 24);
            temp.scale.x = 0.2 + rnd() * 2.9;
            temp.updateMatrix();
            ripples.setMatrixAt(i, temp.matrix);
        }
        scene.add(ripples);
        water.push(ripples);
    }
    const burst = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial(), 220);
    burst.frustumCulled = false;
    scene.add(burst);
    const sparks = [],
        item = new T.Object3D(),
        color = new T.Color();
    return (time, dt, camera, events, reduced, stage) => {
        weather.visible = !reduced;
        weather.position.set(camera.position.x, 0, camera.position.z);
        for (let i = 0; i < points.length; i += 3) {
            points[i + 1] = (points[i + 1] + 21 + dt * (rain ? -23 : snow ? -2.8 : ember ? 1.6 : -0.32)) % 21;
            points[i] = ((points[i] + 75 + dt * (rain ? 3 : 1.3)) % 50) - 25;
        }
        geo.attributes.position.needsUpdate = true;
        for (const [i, n] of water.entries()) {
            n.position.y = -0.52 + 0.04 * i + Math.sin(time * 0.9) * 0.055 - (w.index === 1 && stage === 2 ? 1.15 : 0);
            if (i) n.position.x = Math.sin(time) * 0.85;
        }
        for (const e of events)
            if (e.type === 'shot' && Number.isFinite(e.tx) && !reduced) {
                for (let k = 0; k < 5 && sparks.length < 220; k++)
                    sparks.push({
                        x: e.tx,
                        y: e.ty,
                        z: e.tz,
                        vx: rnd() * 4 - 2,
                        vy: rnd() * 3,
                        vz: rnd() * 4 - 2,
                        t: 0,
                        hot: rnd() < 0.42,
                    });
            }
        let count = 0;
        for (let i = sparks.length - 1; i >= 0; i--) {
            const v = sparks[i];
            v.t += dt;
            if (v.t > 0.44) {
                sparks.splice(i, 1);
                continue;
            }
            v.x += v.vx * dt;
            v.y += v.vy * dt;
            v.vy -= 11 * dt;
            v.z += v.vz * dt;
            item.position.set(v.x, v.y, v.z);
            item.rotation.set(v.t * 8, 0, v.t * 6);
            item.scale.setScalar(0.058 * (1 - v.t * 1.7));
            item.updateMatrix();
            burst.setMatrixAt(count, item.matrix);
            burst.setColorAt(count++, color.set(v.hot ? 0xffbe55 : 0xb7a388));
        }
        burst.count = count;
        burst.instanceMatrix.needsUpdate = true;
        if (burst.instanceColor) burst.instanceColor.needsUpdate = true;
    };
}
const tours = [
    [-23, 4, 16, -3, 4, 0],
    [17, 10.1, 0, -5, 4.3, 0],
    [11, 10, 6, 33, 9, -14],
    [-27, 5, 11, -7, 4, 22],
    [13, 9, 10, 32, 8, 22],
    [11, 10.1, 0, -13, 4.3, -8],
];
export function createView(canvas, kit) {
    const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    const graphics = graphicsControl(supportsUltra(renderer), softwareRenderer(renderer));
    let post = null,
        history;
    renderer.autoClear = false;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    const camera = new T.PerspectiveCamera(70, 1, 0.04, 250),
        hud = new T.PerspectiveCamera(48, 1, 0.03, 10);
    const overlay = new T.Scene(),
        tools = handTools(overlay),
        rig = armory(kit),
        unitRoot = new T.Group();
    const fill = new T.HemisphereLight(0xfff6df, 0x8295a6, 2.1);
    overlay.add(fill);
    const key = new T.DirectionalLight(0xffdea6, 2.45);
    key.position.set(3, 5, 4);
    overlay.add(key);
    const rim = new T.DirectionalLight(0x9fe0ff, 2.5);
    rim.position.set(-2, 3, -4);
    overlay.add(rim);
    const lamp = new T.PointLight(0xffaf4f, 0, 2);
    overlay.add(lamp);
    lamp.position.set(0.23, 0.05, -0.8);
    let impactShake = 0,
        lightFlash = 0;
    let scene,
        world,
        weather,
        sky,
        stage,
        stores,
        land,
        preview,
        arms,
        units = [],
        last = 0,
        sun,
        spots = [];
    const floor = (x, z, y) => floorAt(world, x, z, y);
    const room = (x, z, y) => clear(world, x, z, y, 0.28, 0.55);
    function load(index, ultra) {
        if (world?.index === index && !!post === ultra) return;
        if (world?.index !== index) history = {};
        if (scene) {
            scene.remove(unitRoot);
            disposeTree(scene);
        }
        if (ultra) post ??= lens(renderer);
        else {
            post?.dispose();
            post = null;
        }
        const field = ultra ? lightField() : null;
        rig.detail(ultra);
        world = makeWorld(index);
        const site = sites[index];
        scene = new T.Scene();
        const density = ultra
            ? [0.016, 0.0105, 0.014, 0.021, 0.016, 0.018]
            : [0.019, 0.014, 0.017, 0.024, 0.021, 0.022];
        scene.fog = new T.FogExp2(site.fog, density[index]);
        sky = skyDome(site, scene, ultra);
        const mat = masonry(ultra),
            light = new T.MeshBasicMaterial({ vertexColors: true });
        if (ultra) light.color.setRGB(2.55, 2.38, 1.9);
        const lights = town(world, scene, mat, light, field);
        land = highGround(world, scene, mat, light, lights, field, history);
        if (field) sky.material.uniforms.lightDir.value.copy(field.bake(index, mat, post.uniforms));
        glows(lights, scene);
        stage = machinery(world, scene, mat, light);
        stores = fieldStores(scene, index);
        weather = atmosphere(world, scene);
        const night = index === 0 || index === 4;
        key.color.setHex(ultra ? (night ? 0xa9d0ff : 0xffe6bf) : 0xffdea6);
        key.intensity = ultra ? (night ? 1.32 : 1.88) : 2.45;
        rim.intensity = ultra ? (night ? 1.26 : 2.28) : 2.5;
        fill.intensity = ultra ? (night ? 1.19 : 1.84) : 2.1;
        lightFlash = lamp.intensity = 0;
        rim.color.setHex(ultra ? 0xa8d7fc : 0x9fe0ff);
        const ambient = ultra
            ? new T.HemisphereLight(night ? 0xb3d2ff : 0xbddeff, night ? 0x796268 : 0xe9bc9c, night ? 1.09 : 1.32)
            : new T.HemisphereLight(night ? 0xaacbfc : 0xfff6e8, night ? 0x71606a : 0xb1a397, night ? 1.06 : 1.75);
        scene.add(ambient);
        const strength = ultra ? [1.18, 3.85, 4.75, 2.54, 1.18, 3.85][index] : night ? 1.25 : 2.16;
        sun = new T.DirectionalLight(night ? 0xbedaff : ultra && index === 1 ? 0xffdda2 : site.sun, strength);
        sun.castShadow = true;
        sun.shadow.mapSize.setScalar(ultra ? 3072 : 2048);
        Object.assign(sun.shadow.camera, { left: -38, right: 38, bottom: -38, top: 38, near: 0.5, far: 170 });
        sun.shadow.radius = ultra ? 2.3 : 1;
        sun.shadow.bias = ultra ? -0.00015 : -0.00032;
        sun.shadow.normalBias = ultra ? 0.019 : 0.034;
        sun.shadow.camera.updateProjectionMatrix();
        scene.add(sun, sun.target, unitRoot);
        spots = Array.from({ length: 4 }, () => {
            const l = ultra
                ? new T.PointLight(0xffaf58, night ? 24 : 9.3, 10, 1.46)
                : new T.PointLight(0xffaf58, night ? 13 : 5.7, 8, 1.5);
            scene.add(l);
            return l;
        });
        world.lights = lights;
    }
    function resize(quality, ratio) {
        const w = Math.max(2, canvas.clientWidth),
            h = Math.max(2, canvas.clientHeight);
        if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
            renderer.setPixelRatio(ratio);
            renderer.setSize(w, h, false);
            camera.aspect = hud.aspect = w / h;
            camera.updateProjectionMatrix();
            hud.updateProjectionMatrix();
        }
        renderer.shadowMap.enabled = quality !== 0;
    }
    function display(old, team, role, variation, first = false) {
        if (old && old.team === team && old.role === role) return old;
        if (old) overlay.remove(old.root);
        const actor = rig.soldier(team, role, variation, first);
        overlay.add(actor.root);
        return actor;
    }
    function draw(s, options, clock, events, menu, zoom = false) {
        const dt = clamp(clock - last, 0, 0.1);
        last = clock;
        const { level, scale } = graphics.frame(
            options.quality,
            clock,
            canvas.clientWidth,
            canvas.clientHeight,
            window.devicePixelRatio,
            menu,
        );
        resize(level, scale);
        load(s.index, level === ULTRA);
        const climbing = !menu && s.actors[s.player].climbing;
        if (climbing) zoom = false;
        const binoculars = !menu && !climbing && s.actors[s.player].slot === 7;
        const scoped = !menu && zoom && s.actors[s.player].role === 4 && s.actors[s.player].slot === 3;
        camera.fov = menu
            ? 66
            : scoped
              ? options.fov * 0.255
              : binoculars
                ? options.fov * 0.34
                : zoom
                  ? options.fov * 0.62
                  : options.fov;
        camera.updateProjectionMatrix();
        const reduced = options.reduced;
        if (menu) {
            impactShake = lightFlash = lamp.intensity = 0;
            if (post) rim.color.setHex(0xa8d7fc);
            let [x, y, z, tx, ty, tz] = tours[s.index];
            camera.position.set(x, y + (reduced ? 0 : Math.sin(clock * 0.39) * 0.07), z);
            camera.lookAt(tx, ty, tz + (reduced ? 0 : Math.sin(clock * 0.19) * 1.8));
            preview = display(preview, s.team, s.role, s.role % 3);
            preview.update(
                { x: 0, y: 0, z: 0, pitch: 0.02, yaw: 0, height: 1.75, pace: 0, speed: 0, hp: 1, reload: 0, shot: -8 },
                clock,
                false,
            );
            const narrow = hud.aspect < 1.23 || canvas.clientWidth < 790;
            const compact = canvas.clientWidth < 1080;
            const size = compact ? 0.83 : 1;
            preview.root.position.set(
                hud.aspect * (compact ? 0.64 : 0.5),
                -0.94 + (reduced ? 0 : 0.006 * Math.sin(clock * 1.6)),
                -2.46,
            );
            preview.root.scale.setScalar(size);
            preview.root.rotation.y = Math.PI - 0.88 + (reduced ? 0 : 0.085 * Math.sin(clock * 0.6));
            preview.root.visible = !narrow;
            tools(null);
            if (arms) arms.root.visible = false;
            unitRoot.visible = false;
        } else {
            unitRoot.visible = true;
            const p = s.actors[s.player];
            const bob = reduced || zoom ? 0 : Math.sin(p.pace * 4.7) * 0.024 * clamp(p.speed / 4, 0, 1);
            const fall = p.hp ? null : fallMotion(p, s.time, floor);
            const descent = fall ? 0.4 * fall.buckle + 0.6 * fall.land : 0;
            const eyeHeight = T.MathUtils.lerp(p.height * 0.9, 0.43, descent);
            const tilt = fall && !reduced ? fall.side * (0.22 * descent + 0.05 * fall.bounce) : 0;
            camera.position.set(p.x, (fall?.y ?? p.y) + eyeHeight + (fall && !reduced ? 0.04 * fall.bounce : bob), p.z);
            camera.position.x -= Math.sin(p.yaw) * p.lean;
            camera.position.z += Math.cos(p.yaw) * p.lean;
            lightFlash = reduced ? 0 : lightFlash * Math.exp(-dt * 5.4);
            impactShake *= Math.exp(-dt * 9.1);
            if (!reduced && p.hp)
                for (const e of events) {
                    if (e.type === 'blast') {
                        const d = Math.hypot(p.x - e.x, p.z - e.z, p.y - e.y);
                        if (post)
                            lightFlash = Math.max(
                                lightFlash,
                                1.95 * Math.exp(-Math.max(0, s.time - e.time) * 4.2) * Math.max(0, 1 - d / 13),
                            );
                        impactShake = Math.max(impactShake, 0.035 * Math.max(0, 1 - d / (e.radius * 3.1)));
                    }
                    if (e.type === 'land' && e.id === p.id)
                        impactShake = Math.max(impactShake, Math.min(0.032, e.loss * 0.001));
                }
            const recoil = reduced ? 0 : impactShake * Math.sin(s.time * 68);
            camera.rotation.set(
                p.pitch + recoil,
                -p.yaw - Math.PI / 2,
                reduced ? 0 : tilt - p.lean * 0.32 + recoil * 0.57,
                'YXZ',
            );
            if (preview) preview.root.visible = false;
            arms = display(arms, p.team, p.role, 0, true);
            arms.root.visible = !tools(climbing ? null : p, s.time, bob) && !!p.hp && !binoculars && !scoped;
            arms.update(p, s.time, zoom);
            lamp.intensity = lightFlash + (s.time - p.shot < 0.055 ? 1.2 : 0);
            if (post) rim.color.setHex(lightFlash > 0.08 ? 0xffba70 : 0xa8d7fc);
            for (const a of s.actors) {
                if (a.id === s.player) {
                    if (units[a.id]) units[a.id].root.visible = false;
                    continue;
                }
                let model = units[a.id];
                const uniform = a.disguise > s.time && a.team !== p.team && a.mark <= s.time ? p.team : a.team;
                if (!model || model.role !== a.role || model.team !== uniform) {
                    if (model) unitRoot.remove(model.root);
                    units[a.id] = model = rig.soldier(uniform, a.role, a.id % 3);
                    unitRoot.add(model.root);
                }
                model.root.visible = a.hp > 0 || a.down > s.time;
                if (model.root.visible) model.update(a, s.time, false, floor, room);
            }
        }
        const t = menu ? clock : s.time;
        const eye = camera.position;
        sky.position.copy(eye);
        sky.material.uniforms.time.value = t;
        sun.position.copy(eye);
        if (post) sun.position.addScaledVector(post.uniforms.dir.value, 59);
        else sun.position.add(new T.Vector3(36, 48, -17));
        sun.target.position.set(eye.x, 0, eye.z);
        const byDist = (v) => (v[0] - eye.x) ** 2 + (v[2] - eye.z) ** 2;
        world.lights.sort((a, b) => byDist(a) - byDist(b));
        spots.forEach((v, i) => v.position.set(...world.lights[i]));
        world.open = s.stage >= 2 || s.mode === 'survival';
        world.smoke = menu ? [] : s.smoke;
        land(s, t, events, menu, reduced);
        stores(s, t);
        stage(s, t);
        weather(t, dt, camera, events, reduced, s.stage);
        if (post) post.draw(scene, camera);
        else {
            renderer.clear();
            renderer.render(scene, camera);
        }
        renderer.clearDepth();
        renderer.render(overlay, hud);
    }
    function project(x, y, z) {
        const v = new T.Vector3(x, y, z).project(camera);
        return v.z < 1 && v.z > 0 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 ? [(v.x + 1) * 0.5, (1 - v.y) * 0.5] : null;
    }
    function dispose() {
        scene?.remove(unitRoot);
        unitRoot.clear();
        if (scene) disposeTree(scene);
        rig.dispose();
        disposeTree(overlay);
        post?.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
    }
    return { draw, project, dispose, world: () => world, suspend: graphics.suspend, graphics: graphics.status };
}
