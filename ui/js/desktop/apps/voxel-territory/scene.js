import * as T from 'three';
import { fixtureDamage } from './lamp-damage.js';
import { fixtureGrid } from './fixture-grid.js';
import { screenEffects, screenGL } from './screen.js';
import { breath } from './marksmanship.js';
import { sites, random, clamp, arena } from './maps.js';
import { makeWorld, floorAt, clear } from './world.js';
import { mountedWeapon } from './heavy-mg-view.js';
import { exposure } from './precipitation.js';
import { edgeView } from './edge-pose.js';
import { cameraPulse } from './concussion.js';
import { stepView, viewHit } from './hit-reaction.js';
import { cameraFrame, retiredUnits } from './retention.js';
import { fallMotion } from './fall.js';
import { crawls, crawlCycle } from './crawl-pace.js';
import { ease } from './motion.js';
import { excavation } from './excavation.js';
import { inscriptions } from './inscriptions.js';
import { Batch, town, machinery, masonry } from './scenery.js';
import { sootField } from './soot.js';
import { undergroundView } from './underground.js';
import { highGround } from './landview.js';
import { muzzleEffects } from './muzzle.js';
import { woundEffects } from './wounds.js';
import { armory } from './units.js';
import { bodyContacts } from './body-contact.js';
import { uniformInstances } from './webgl-units.js';
import { graphicsControl, ULTRA, AUTO } from './graphics.js';
import { lightField } from './lighting.js';
import { cutBounce } from './radiance.js';
import { conflagration } from './fires.js';
import { lens, softwareRenderer, supportsUltra } from './postprocess.js';
import { gpuLight, nativeRenderer } from './webgpu.js';
import { fieldStores, handTools } from './equipment.js';
import { flameStreams } from './flame-stream.js';
import { turbulenceTexture } from './smoke.js';
import { flyover } from './flyover.js';
import { flock } from './birds.js';
import { wildlife } from './wildlife.js';
import { vapour } from './vapour.js';
import { moods, printShade, printLight } from './mood.js';
import { newsreelCamera } from './newsreel.js';
import { stagedSquad } from './film-squad.js';

// Light of the ray-traced level per map: sun or moon radiance (irradiance / pi),
// the tangent of its angular radius (wider than the real disc, so that shadow
// edges soften visibly), then sky and fog scales, exposure bias in stops and
// saturation. In map order: harbour night, salt noon, dusk, rain, foundry night,
// snowed summit, frost pass.
const ultraLight = [
    // Night maps: a silver moon against warm lamps, with deep but readable
    // shade. light replaces the colour of the sun. It is bluer than the moon,
    // as the eye sees it: sandstone has to turn silver, too.
    { sun: 0.95, light: [0.34, 0.7, 1.5], size: 0.012, sky: 1.3, fog: 0.62, exposure: -0.3, saturation: 1.1 },
    { sun: 3.4, size: 0.009, sky: 1.05, fog: 0.5, exposure: -0.1, saturation: 1.06 },
    { sun: 3.1, size: 0.013, sky: 1.0, fog: 0.62, exposure: 0, saturation: 1.05 },
    { sun: 0.7, size: 0.04, sky: 1.0, fog: 0.85, exposure: 0, saturation: 0.98 },
    { sun: 0.9, light: [0.38, 0.71, 1.42], size: 0.012, sky: 1.3, fog: 0.65, exposure: -0.3, saturation: 1.1 },
    { sun: 2.4, size: 0.011, sky: 0.95, fog: 0.62, exposure: -0.2, saturation: 1.02 },
    { sun: 2.6, size: 0.011, sky: 0.95, fog: 0.62, exposure: -0.2, saturation: 1.02 },
];
function disposeTree(root) {
    const list = new Set();
    root.traverse((n) => {
        if (n.geometry) list.add(n.geometry);
        if (n.material) list.add(n.material);
        if (n.material?.map) list.add(n.material.map);
        if (n.shadow) list.add(n.shadow);
        if (n.isInstancedMesh) list.add(n);
    });
    for (const entry of list) entry.dispose();
    root.clear();
}
function skyDome(s, scene, ultra) {
    const mood = moods[sites.indexOf(s)];
    const uniforms = {
        top: { value: new T.Color(mood.zenith) },
        air: { value: new T.Vector4(mood.clouds, mood.veil, mood.mist, mood.halo) },
        lightDir: { value: new T.Vector3(0.79, 0.42, -0.33).normalize() },
        base: { value: new T.Color(s.fog) },
        night: { value: +(s.mood === 'night' || s.mood === 'ember') },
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
        void main(){pt=position;gl_Position=(projectionMatrix*modelViewMatrix*vec4(position,1.)).xyww;}`,
            fragmentShader: `varying vec3 pt;uniform vec3 top,base,lightDir;uniform vec4 air;uniform float night,time;
        // floor() keeps the compiler from folding the +1 of a neighbour into the
        // product. The rounding differs then and the clouds show square seams.
        float hash(vec2 p){return fract(sin(dot(floor(p+.5),vec2(17.13,71.77)))*4134.27);}
        float n(vec2 p){vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
        void main(){
          // The same clouds, sun and stars as heavens() in gpu-common.js, with
          // fewer octaves. Keep both skies alike when one of them changes.
          vec3 ray=normalize(pt);float up=max(0.,ray.y);
          vec3 clear=mix(top,base,exp(-3.4*up));
          vec2 uv=ray.xz/(up+.19)*2.1+vec2(time*.014,0.),turned=vec2(uv.x-uv.y,uv.x+uv.y);
          float mass=n(uv)*.68+.32*n(uv*3.1);
          float a=max(0.,dot(ray,lightDir));
          vec3 sun=mix(vec3(1.,.8,.55),vec3(.5,.62,.78),night);
          float detail=.17*(n(turned*6.5+time*.008)-.5);
          #ifdef VT_ULTRA
          detail+=.075*(n(uv*28.)-.5);
          vec2 toward=lightDir.xz/(max(0.,lightDir.y)+.19)*2.1-ray.xz/(up+.19)*2.1;
          vec2 nearer=uv+toward*(.17/max(.2,length(toward)));
          float lit=clamp(.5+2.4*(mass-n(nearer)*.68-.32*n(nearer*3.1))+1.3*detail,0.,1.);
          #else
          float lit=.62;
          #endif
          float density=mass+detail-air.x;
          float cloud=smoothstep(.38,.68,density)*smoothstep(.015,.22,up),core=smoothstep(.5,.92,density);
          float heavy=clamp(-4.5*air.x,0.,1.)*(1.-night);
          vec3 crown=mix(base*mix(.66,.58,heavy)+sun*air.w*(.16+.26*pow(a,6.)),clear*1.35+sun*(.03+.12*pow(a,6.)),night);
          vec3 belly=mix(mix(top,base,.56)*mix(.74,.55,heavy),clear*.62,night);
          vec3 col=clear;
          #ifdef VT_ULTRA
          vec2 high=ray.xz/(up+.42);
          vec2 drawn=vec2(high.x*.8+high.y*.6,high.y*.8-high.x*.6)*vec2(1.7,7.5)+vec2(time*.006,0.);
          float strand=n(drawn+2.3*n(drawn.yx*.21))*.64+.36*n(drawn*vec2(2.2,2.7)+7.);
          col=mix(col,mix(base,crown,.5),smoothstep(.4,.92,strand)*air.y*smoothstep(.04,.32,up)*mix(.55,.16,night));
          #endif
          col+=night*step(.998,hash(floor(ray.xz/(ray.y+.09)*180.)))*smoothstep(.03,.3,up)*.63;
          float disc=smoothstep(.9993,.99967,a)*max(0.,1.-1.3*heavy);
          col+=sun*mix(1.,.34,night)*(pow(a,8.)*.2*air.w+pow(a,75.)*.5*air.w)+disc*mix(sun*4.3*air.w,vec3(.86,.9,.88),night);
          col=mix(col,mix(crown,belly,clamp(core*.62+(1.-lit)*.62-.14,0.,1.)),cloud*mix(.86,.74,night));
          col=mix(base,col,smoothstep(.15*air.z,max(.01,air.z),up));
          #ifdef VT_ULTRA
          col*=mix(1.46,.92,night);
          #endif
          gl_FragColor=vec4(col,1.);
          #include <colorspace_fragment>
        }`,
        }),
    );
    // On the far plane and after the solid town: only open pixels pay for clouds.
    sky.renderOrder = 1;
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
    let count = positions.length;
    return () => {
        if (count === positions.length) return;
        count = positions.length;
        const attr = geometry.getAttribute('position');
        attr.array.set(positions.flat());
        attr.needsUpdate = true;
        geometry.setDrawRange(0, count);
    };
}
export function atmosphere(w, scene, post, inView) {
    const s = w.site,
        rnd = random(w.index + 132),
        rain = s.mood === 'rain',
        snow = s.mood === 'snow',
        ember = s.mood === 'ember';
    const count = rain ? 2200 : snow ? 1500 : ember ? 580 : 290;
    const seeds = new Float32Array(count * 3);
    for (let i = 0; i < seeds.length; i += 3) {
        seeds[i] = rnd() * 50;
        seeds[i + 1] = rnd() * 21;
        seeds[i + 2] = rnd() * 50;
    }
    const points = new Float32Array(seeds.length * (rain ? 2 : 1));
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(points, 3).setUsage(T.DynamicDrawUsage));
    const weather = rain
        ? new T.LineSegments(
              geo,
              new T.LineBasicMaterial({
                  color: 0xb6cfdd,
                  transparent: true,
                  opacity: 0.195,
                  depthWrite: false,
              }),
          )
        : new T.Points(
              geo,
              new T.PointsMaterial({
                  color: ember ? 0xff9842 : snow ? 0xf9fcff : 0xf9d9a1,
                  size: snow ? 0.068 : 0.036,
                  transparent: true,
                  opacity: snow ? 0.84 : 0.56,
                  depthWrite: false,
              }),
          );
    let lastTime, lastCut;
    const view = new T.Matrix4(), projection = new T.Matrix4();
    weather.frustumCulled = false;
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
            new T.BoxGeometry(1, 0.013, 0.068),
            new T.MeshBasicMaterial({ color: 0xb7e5e0, transparent: true, opacity: 0.21, depthWrite: false }),
            420,
        );
        const temp = new T.Object3D();
        // The ray-traced level has moving waves in the water itself.
        ripples.userData.painted = true;
        for (let i = 0; i < 420; i++) {
            temp.position.set(rnd() * 122 - 61, 0, s.water + rnd() * 24);
            temp.scale.x = 0.16 + rnd() * 1.48;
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
        weather.visible = !reduced && camera.position.y >= 0;
        // Wrap around the observer, but keep the wind and drops fixed in world space.
        if (weather.visible && (lastTime !== time || lastCut !== w.cuts.length ||
            !view.equals(camera.matrixWorldInverse) || !projection.equals(camera.projectionMatrix))) {
            lastTime = time;
            view.copy(camera.matrixWorldInverse);
            projection.copy(camera.projectionMatrix);
            lastCut = w.cuts.length;
            let next = 0;
            // Wrap the whole weather field once. Each seed can cross at most one edge.
            const dx = (rain ? 3 : 1.3) * time;
            const dy = (rain ? -23 : snow ? -2.8 : ember ? 1.6 : -0.32) * time;
            const left = camera.position.x - 25, near = camera.position.z - 25;
            const x0 = dx - 50 * Math.floor((dx - left) / 50);
            const y0 = dy - 21 * Math.floor(dy / 21);
            const z0 = 50 * Math.ceil(near / 50);
            for (let i = 0; i < seeds.length; i += 3) {
                let x = seeds[i] + x0, y = seeds[i + 1] + y0, z = seeds[i + 2] + z0;
                if (x >= left + 50) x -= 50;
                if (y >= 21) y -= 21;
                if (z >= near + 50) z -= 50;
                // Include the far end of each rain streak before testing roof cover.
                if (!inView(x, y, z, rain ? 0.48 : 0)) continue;
                if ((rain || snow) && y < w.exposure.ceiling(x, z)) continue;
                points[next++] = x;
                points[next++] = y;
                points[next++] = z;
                if (rain) {
                    const len = 0.21 + (0.28 * (i % 13)) / 13;
                    points[next++] = x - (len * 3) / 23;
                    points[next++] = y + len;
                    points[next++] = z;
                }
            }
            geo.setDrawRange(0, next / 3);
            const position = geo.attributes.position;
            position.clearUpdateRanges();
            if (next) {
                position.addUpdateRange(0, next);
                position.needsUpdate = true;
            }
        }
        for (const [i, n] of water.entries()) {
            n.position.y =
                -0.52 +
                0.013 * i +
                (reduced ? 0 : Math.sin(time * 0.9) * 0.055) -
                (w.index === 1 && stage === 2 ? 1.15 : 0);
            if (i) n.position.x = reduced ? 0 : Math.sin(time) * 0.85;
            else if (post) post.uniforms.tide.value = n.position.y;
        }
        for (const e of events)
            if (
                e.type === 'shot' &&
                e.surface &&
                e.cut !== 'cracked' &&
                e.cut !== 'shattered' &&
                Number.isFinite(e.tx) &&
                !reduced
            ) {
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
export function createView(canvas, kit, posters, native = null, newspapers = null) {
    let output = canvas, renderer, gpu, graphics, mat, rebuildView = false;
    let post = null, history, instances;
    const filters = screenEffects(mode => screenGL(renderer, mode));
    function webgl(error) {
        if (error) {
            console.warn('Voxel Territory switching to WebGL 2', error.message);
            // A canvas cannot switch context types. Retain the original
            // pointer-lock target and put its replacement below the HUD.
            output = canvas.cloneNode(false);
            output.removeAttribute('tabindex');
            output.removeAttribute('aria-label');
            output.dataset.fallback = 'webgl2';
            output.style.pointerEvents = 'none';
            output.setAttribute('aria-hidden', 'true');
            canvas.after(output);
            output.addEventListener('webglcontextlost', event => {
                event.preventDefault();
                canvas.dispatchEvent(new Event('webglcontextlost'));
            });
            if (gpu) gpu.dispose();
            else native?.destroy();
            gpu = null;
            post?.dispose();
            post = null;
            rebuildView = true;
        }
        renderer = new T.WebGLRenderer({ canvas: output, antialias: true, powerPreference: 'high-performance' });
        graphics = graphicsControl(supportsUltra(renderer), softwareRenderer(renderer));
        renderer.autoClear = false;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = T.PCFShadowMap;
    }
    if (native) {
        try {
            gpu = nativeRenderer(canvas, native);
            graphics = graphicsControl(true);
        } catch (error) { webgl(error); }
    } else webgl();
    const camera = new T.PerspectiveCamera(70, 1, 0.04, 250),
        hud = new T.PerspectiveCamera(48, 1, 0.03, 10);
    const flight = newsreelCamera();
    const fixtures = fixtureGrid();
    const overlay = new T.Scene(),
        tools = handTools(overlay),
        flashes = muzzleEffects(overlay),
        rig = armory(kit),
        unitRoot = new T.Group(),
        wounds = woundEffects(unitRoot);
    const fill = new T.HemisphereLight(0xfff6df, 0x8295a6, 2.1);
    overlay.add(fill);
    const key = new T.DirectionalLight(0xffdea6, 2.45);
    key.position.set(3, 5, 4);
    overlay.add(key);
    const rim = new T.DirectionalLight(0x9fe0ff, 2.5);
    const rimBase = new T.Vector3(-2, 3, -4), inverseLook = new T.Quaternion();
    rim.position.copy(rimBase);
    overlay.add(rim);
    const lamp = new T.PointLight(0xffaf4f, 0, 2);
    overlay.add(lamp);
    lamp.position.set(0.23, 0.05, -0.8);
    const pulse = cameraPulse();
    let impactShake = 0,
        lightFlash = 0;
    let scene,
        world,
        weather,
        birds,
        animals,
        air,
        fires,
        sky,
        stage,
        stores, gunView, streams,
        planes,
        land,
        underground,
        soot,
        arms,
        units = [],
        last = 0,
        sun;
    const floor = (x, z, y) => floorAt(world, x, z, y);
    const bodies = bodyContacts(floor);
    const frame = cameraFrame(), retired = retiredUnits(unitRoot, frame.contains);
    const room = (x, z, y) => clear(world, x, z, y, 0.28, 0.55);
    const extras = new T.Group(), cast = stagedSquad(extras, rig, floor, room);
    function load(index, ultra, reset) {
        if (!rebuildView && !reset && world?.index === index && !!post === ultra) return;
        rebuildView = false;
        if (reset || world?.index !== index) {
            retired.clear();
            for (const model of units) if (model) model.corpse = false;
            history = { inView: frame.contains };
        }
        if (scene) {
            scene.remove(unitRoot, flashes.world, extras);
            disposeTree(scene);
        }
        if (ultra) post ??= gpu ? gpuLight() : lens(renderer);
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
            ? [0.016, 0.0105, 0.014, 0.021, 0.016, 0.018, 0.012]
            : [0.019, 0.014, 0.017, 0.024, 0.021, 0.022, 0.016];
        scene.fog = new T.FogExp2(site.fog, density[index]);
        scene.userData.density = density[index];
        scene.userData.ultra = ultraLight[index];
        sky = skyDome(site, scene, ultra);
        world.exposure = exposure(world);
        mat = masonry(ultra, index, world.exposure.texture);
        if (post?.uniforms.coverMap) post.uniforms.coverMap.value = world.exposure.texture;
        const light = new T.MeshBasicMaterial({ vertexColors: true });
        if (ultra) light.color.setRGB(2.55, 2.38, 1.9);
        world.carving = excavation(world, Batch, scene, mat);
        const sources = (world.openings = []);
        soot = sootField(world, mat, history);
        const lights = town(world, scene, mat, light, field, sources);
        world.prints = inscriptions(world, scene, posters, soot.coat, newspapers);
        fires = conflagration(scene, world, sources, ultra);
        const noise = turbulenceTexture();
        land = highGround(world, scene, mat, light, lights, field, history, noise);
        if (field) {
            sky.material.uniforms.lightDir.value.copy(field.bake(index, mat, post.uniforms));
            post.uniforms.wet.value = [0.68, 0, 0, 1, 0.41, 0, 0.16][index];
            post.uniforms.quay.value = site.water || 1000;
            post.uniforms.shade?.value.fromArray(printShade(moods[index]));
            post.uniforms.light?.value.fromArray(printLight(moods[index]));
        }
        world.refreshLights = glows(lights, scene);
        stage = machinery(world, scene, mat, light);
        stores = fieldStores(scene, index, history, world);
        gunView = mountedWeapon(scene, world);
        streams = flameStreams(scene, noise, ultra);
        planes = flyover(scene);
        weather = atmosphere(world, scene, post, frame.contains);
        birds = flock(world, scene);
        animals = wildlife(world, scene, frame.contains);
        air = vapour(world, scene, frame.contains);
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
        const strength = ultra ? [1.18, 3.85, 4.75, 2.54, 1.18, 3.85, 3.35][index] : night ? 1.25 : 2.16;
        sun = new T.DirectionalLight(night ? 0xbedaff : ultra && index === 1 ? 0xffdda2 : site.sun, strength);
        sun.castShadow = true;
        sun.shadow.mapSize.setScalar(ultra ? 3072 : 2048);
        Object.assign(sun.shadow.camera, { left: -38, right: 38, bottom: -38, top: 38, near: 0.5, far: 170 });
        sun.shadow.radius = ultra ? 2.3 : 1;
        sun.shadow.bias = ultra ? -0.00015 : -0.00032;
        sun.shadow.normalBias = ultra ? 0.019 : 0.034;
        sun.shadow.camera.updateProjectionMatrix();
        scene.add(sun, sun.target, unitRoot, flashes.world, extras);
        world.fixtureGrid = fixtures;
        underground = world.tunnel && undergroundView(world, scene, mat, light, Batch, soot.texture);
        world.lights = lights;
        world.damageFixtures = fixtureDamage(world, history, post?.uniforms.bounce.value);
    }
    function resize(quality, ratio) {
        const w = Math.max(2, canvas.clientWidth),
            h = Math.max(2, canvas.clientHeight);
        if (output.width !== Math.floor(w * ratio) || output.height !== Math.floor(h * ratio) ||
            camera.aspect !== w / h) {
            if (gpu) {
                output.width = Math.floor(w * ratio);
                output.height = Math.floor(h * ratio);
            } else {
                renderer.setPixelRatio(ratio);
                renderer.setSize(w, h, false);
            }
            camera.aspect = hud.aspect = w / h;
            camera.updateProjectionMatrix();
            hud.updateProjectionMatrix();
        }
        if (!gpu) renderer.shadowMap.enabled = quality !== 0;
    }
    function display(old, team, role, variation, first = false) {
        if (old && old.team === team && old.role === role && old.variation === variation) return old;
        if (old) overlay.remove(old.root);
        const actor = rig.soldier(team, role, variation, first);
        overlay.add(actor.root);
        return actor;
    }
    const contacts = [];
    const chest = new T.Vector3();
    function patient(s, a) {
        if (a.work?.patient == null) return;
        const b = s.actors[a.work.patient];
        if (!b || b.hp || b.down <= s.time) return;
        const model = units[b.id];
        if (b.id !== s.player && model?.root.visible)
            return model.body.localToWorld(chest.set(0, 0.32, 0));
        // A first-person casualty has no visible third-person rig.
        return chest.set(b.x, b.y + 0.28, b.z);
    }
    function footfall(a, m) {
        if (m?.contactSide) contacts.push({ type: 'foot', side: m.contactSide, id: a.id, x: a.x, y: a.y, z: a.z });
    }
    function draw(s, options, clock, events, menu, zoom = false) {
        const started = gpu && performance.now();
        contacts.length = 0;
        const dt = clamp(clock - last, 0, 0.1);
        last = clock;
        const { level, scale, rays, tier } = graphics.frame(
            options.quality,
            clock,
            canvas.clientWidth,
            canvas.clientHeight,
            window.devicePixelRatio,
            menu || !!s.aerial,
            gpu?.frameMillis(),
            options.raytracing && gpu?.traceable(),
        );
        const automatic = options.quality === AUTO && !rays;
        resize(level, scale);
        const reset =
            (world?.session !== s.session && (world?.session != null || s.session != null)) ||
            ((history?.brokenBulbs?.size || history?.brokenRadios?.size) && (menu || s.time < history.sootTime)) ||
            (world?.cuts.length > 0 && (menu || s.cuts?.length < world.cuts.length)) ||
            (world?.broken.length > 0 && (menu || s.broken?.length < world.broken.length)) ||
            (!menu && world?.leg !== undefined && s.leg !== world.leg);
        // Keep the town and its cuts across automatic quality changes.
        const rich = level === ULTRA || (!!gpu && level === 2);
        const reuse = automatic && world?.index === s.index && !reset && !rebuildView && !!post;
        load(s.index, rich || reuse, reset);
        world.leg = s.leg;
        world.session = s.session;
        // Longer sight lines in the aerial shots. The match can reuse this scene.
        scene.fog.density = scene.userData.density * (menu ? 0.78 : 1);
        const edited = !menu && s.cuts?.length > world.cuts.length;
        if (edited) {
            world.prints(s.cuts, world.cuts.length);
            if (post) cutBounce(post.uniforms.bounce.value, s.cuts, world.cuts.length, world);
            world.carving.sync(s.cuts, options.reduced ? [] : events);
            world.exposure.sync();
        }
        if (!menu) {
            world.damageFixtures(events, edited, contacts);
            if (contacts.length) events = events.concat(contacts);
        }
        const barrel = gunView(s, menu, options.reduced);
        let nozzle;
        const free = !menu && !!s.camera;
        const climbing = !menu && !free && s.actors[s.player].climbing;
        if (climbing) zoom = false;
        const binoculars = !menu && !free && !climbing && s.actors[s.player].slot === 7;
        const scoped = !menu && !free && !s.actors[s.player].mounted && zoom && s.actors[s.player].role === 4 && s.actors[s.player].slot === 3;
        camera.fov = menu && s.camera ? s.camera.fov : menu || s.aerial
            ? 55
            : scoped
              ? options.fov * 0.255
              : binoculars
                ? options.fov * 0.34
                : zoom
                  ? options.fov * 0.62
                  : options.fov;
        if (menu && s.training && camera.aspect < 1.3) {
            // Preserve the horizontal staging of two-person demonstrations.
            const half = camera.fov * Math.PI / 360;
            camera.fov = Math.min(93, Math.atan(Math.tan(half) * 1.3 / camera.aspect) * 360 / Math.PI);
        }
        camera.updateProjectionMatrix();
        const reduced = options.reduced;
        const shake = pulse(s, events, reduced || menu || free || s.aerial);
        flashes.begin(s, events, menu || reduced, barrel);
        extras.visible = menu && !!s.camera && (s.training || (s.shot > 0 && s.shot < 4));
        if (extras.visible) cast(s, world, clock, reduced);
        if (menu) {
            retired.clear();
            for (const model of units) if (model) model.corpse = false;
            impactShake = lightFlash = lamp.intensity = 0;
            if (post) rim.color.setHex(0xa8d7fc);
            if (s.camera) {
                const { x, y, z, tx, ty, tz } = s.camera;
                camera.position.set(x, y, z);
                camera.lookAt(tx, ty, tz);
            } else flight(camera, s.index, dt, reduced, canvas.clientWidth);
            frame.update(camera);
            tools(null);
            if (arms) arms.root.visible = false;
            unitRoot.visible = false;
        } else {
            unitRoot.visible = true;
            // A new match may reuse the scene with half the roster.
            while (units.length > s.actors.length) {
                const old = units.pop();
                if (old) unitRoot.remove(old.root);
            }
            const p = s.camera ?? flashes.present(s.actors[s.player]);
            if (free) {
                camera.position.set(p.x, p.y, p.z);
                camera.rotation.set(p.pitch, -p.yaw - Math.PI / 2, 0, 'YXZ');
                if (arms) arms.root.visible = false;
                tools(null);
                impactShake = lightFlash = lamp.intensity = 0;
                if (post) rim.color.setHex(0xa8d7fc);
            } else {
                arms = display(arms, p.hp && p.disguise > s.time ? 1 - p.team : p.team, p.role, p.appearance ?? 0, true);
                // Only a spectator follows the medic's gaze. Never steer a player's camera.
                const watching = s.watching >= 0;
                const gait = arms.update(p, s.time, zoom, floor, room, reduced, world, events,
                    watching ? patient(s, p) : undefined);
                footfall(p, gait);
                const walking = !reduced && !zoom && !climbing && !p.mounted && p.hp && !p.fall?.launch;
                const stride = walking && gait.move > 0 ? stepView(gait) : null;
                const bob = walking ? gait.bob * (0.009 + 0.009 * gait.run) * (1 - gait.air) - 0.032 * gait.land : 0;
                const fall = p.hp && !p.fall?.launch ? null : fallMotion(p, s.time, floor);
                const launch = p.hp && p.fall?.launch;
                const lift = launch?.stance && s.time >= launch.riseAt
                    ? ease((s.time - launch.riseAt) / launch.riseTime, 0.04, 0.92) : 0;
                const descent = fall ? (0.4 * fall.buckle + 0.6 * fall.land) * (1 - lift) : 0;
                let eyeHeight = T.MathUtils.lerp(p.height * 0.9, 0.43, descent);
                if (!fall && gait.aid) eyeHeight = T.MathUtils.lerp(eyeHeight, Math.min(eyeHeight, 0.96), gait.aid);
                let tilt = fall && !reduced ? fall.side * (0.22 * descent + 0.05 * fall.bounce) : 0;
                const crawl = p.fall?.crawl;
                if (crawl && !reduced && s.time < crawl.end) {
                    const load = ease(Math.min(s.time, crawl.stop) - crawl.start, 0, crawls[crawl.style].brace) *
                        (1 - ease(s.time, crawl.stop, crawl.end));
                    const phase = 2 * Math.PI * crawlCycle(crawl, s.time);
                    eyeHeight += load * (0.22 + 0.018 * Math.cos(phase * 2));
                    tilt = T.MathUtils.lerp(tilt, 0.031 * Math.sin(phase), load);
                }
                camera.position.set(
                    p.x,
                    (fall?.y ?? p.y) + eyeHeight + (fall && !reduced ? 0.04 * fall.bounce : bob),
                    p.z,
                );
                const side = p.lean + (stride?.side ?? 0);
                camera.position.x -= Math.sin(p.yaw) * side;
                camera.position.z += Math.cos(p.yaw) * side;
                lightFlash = reduced ? 0 : lightFlash * Math.exp(-dt * 5.4);
                impactShake *= Math.exp(-dt * 9.1);
                if (!reduced && p.hp)
                    for (const e of events) {
                        if (e.type === 'blast') {
                            const d = Math.hypot(p.x - e.x, p.z - e.z, p.y - e.y);
                            if (post)
                                lightFlash = Math.max(
                                    lightFlash,
                                    (e.code === 'support' ? 3.4 * Math.max(0, 1 - d / 60) : 1.95 * Math.max(0, 1 - d / 13)) *
                                        Math.exp(-Math.max(0, s.time - e.time) * 4.2),
                                );
                            if (!shake) impactShake = Math.max(impactShake, 0.035 * Math.max(0, 1 - d / (e.radius * 3.1)));
                        }
                        if (e.type === 'settle') {
                            const d = Math.hypot(p.x - e.x, p.z - e.z, p.y - e.y);
                            const force = e.whole ? 0.035 : e.code === 'timber' ? 0.007 : 0.016;
                            impactShake = Math.max(impactShake, force * Math.max(0, 1 - d / 19));
                        }
                        if (e.type === 'land' && e.id === p.id)
                            impactShake = Math.max(impactShake, Math.min(0.032, e.loss * 0.001));
                    }
                const dip = !reduced && p.fall?.ledge ? edgeView(camera.position, p, s.time) : 0;
                const recoil = reduced ? 0 : impactShake * Math.sin(s.time * 68);
                const pitch = gait.aid ? T.MathUtils.lerp(p.pitch, Math.atan2(gait.py - camera.position.y,
                    Math.hypot(gait.px - p.x, gait.pz - p.z)), gait.aid) : p.pitch;
                const sway = scoped && p.hp && !fall ? breath(p, s.time) : null;
                const jolt = reduced || fall || p.bullet?.at < s.viewSince ? null : viewHit(p, s.time);
                tilt += stride?.roll ?? 0;
                camera.rotation.set(
                    (pitch + (sway?.pitch ?? 0) + (stride?.pitch ?? 0)) * (1 - dip) - dip + recoil + (shake?.pitch ?? 0) + (jolt?.pitch ?? 0),
                    -(gait.aid ? gait.facing : p.yaw) - (sway?.yaw ?? 0) - Math.PI / 2 + (shake?.yaw ?? 0) + (jolt?.yaw ?? 0),
                    reduced ? 0 : tilt - p.lean * 0.32 + recoil * 0.57 + (shake?.roll ?? 0) + (jolt?.roll ?? 0),
                    'YXZ',
                );
                const held = tools(climbing || fall || p.mounted ? null : p, s.time, bob, reduced);
                if (p.jet) nozzle = held;
                arms.root.visible = !fall && !held && !!p.hp && !binoculars && !scoped;
                // World-space grips follow the scene FOV, including during zoom.
                const ratio = p.mounted || climbing
                    ? Math.tan(hud.fov * Math.PI / 360) / Math.tan(camera.fov * Math.PI / 360) : 1;
                arms.root.scale.set(ratio, ratio, 1);
                lamp.position.set(0.23, 0.05, -0.8);
                lamp.intensity = p.jet ? Math.max(lightFlash, reduced ? 0.58 : 0.74 + 0.08 * Math.sin(s.time * 37)) : lightFlash;
                if (p.mounted) flashes.draw(p, barrel, camera);
                else flashes.draw(p, held || arms.prop, camera, lamp, scoped);
                if (post) rim.color.setHex(lightFlash > 0.08 ? 0xffba70 : 0xa8d7fc);
            }
            frame.update(camera);
            if (s.time < history.sootTime) {
                retired.clear();
                for (const model of units) if (model) model.corpse = false;
            }
            retired.update(world);
            // Pose casualties first so the medic can follow the chest in this frame.
            for (const actor of bodies.order(s.actors)) {
                if (actor.hidden) {
                    const old = units[actor.id];
                    if (old) old.root.visible = old.corpse = false;
                    continue;
                }
                const a = flashes.present(actor);
                retired.release(units, a, world);
                if (a.id === s.player && a.hp && !a.fall?.launch) {
                    if (units[a.id]) units[a.id].root.visible = false;
                    continue;
                }
                let model = units[a.id];
                const masked = a.hp && a.disguise > s.time;
                const uniform = masked ? 1 - a.team : a.team;
                const outfit = masked ? (a.coverRole ?? a.role) : a.role;
                const variation = a.appearance ?? 0;
                if (!model || model.role !== outfit || model.team !== uniform || model.variation !== variation) {
                    if (model) unitRoot.remove(model.root);
                    units[a.id] = model = rig.soldier(uniform, outfit, variation);
                    unitRoot.add(model.root);
                }
                // The observer can lean into a neighbour or enter a model in
                // free flight even between two valid simulation samples.
                const eye = camera.position;
                const inside = eye.y > a.y - 0.09 && eye.y < a.y + a.height + 0.17 &&
                    (eye.x - a.x) ** 2 + (eye.z - a.z) ** 2 < 0.36 ** 2;
                const fallen = !!a.fall?.launch || (!a.hp && (!!a.fall || a.down > s.time));
                model.root.visible = a.id !== s.player && !inside && (a.hp > 0 || fallen);
                model.corpse = !a.hp && fallen;
                model.life = a.life;
                // A hidden casualty still supports others during a camera switch.
                if (model.root.visible || fallen) {
                    footfall(a, model.update(a, s.time, false, floor, room, reduced, world, events, patient(s, a), bodies));
                    if (a.mounted) model.prop.visible = false;
                    if (model.root.visible) flashes.draw(a, a.mounted ? barrel : model.prop, camera);
                }
            }
        }
        wounds.draw(menu ? null : s, units, events, reduced);
        flashes.finish();
        streams(menu ? null : s, reduced, camera, hud, nozzle, units);
        const t = menu ? clock : s.time;
        const eye = camera.position;
        sky.position.copy(eye);
        sky.material.uniforms.time.value = reduced ? 0 : t;
        if (post) post.uniforms.wind.value = reduced ? 0 : t;
        sun.position.copy(eye);
        if (post) sun.position.addScaledVector(post.uniforms.dir.value, 59);
        else sun.position.add(new T.Vector3(36, 48, -17));
        // Keep direct shadows aligned with the baked light direction on rooftops.
        sun.target.position.set(eye.x, post ? eye.y : 0, eye.z);
        underground?.(eye, t, reduced);
        fixtures.update(world, !!post, reduced ? 0 : t, renderer);
        world.open = s.stage >= 2 || arena(s.mode);
        world.smoke = menu ? [] : s.smoke;
        world.refreshLights();
        land(s, t, events, menu, reduced, camera);
        soot(events, menu || t < (history.sootTime ?? 0), 1.2);
        history.sootTime = t;
        world.debris = menu ? [] : s.debris;
        fires(t, eye, menu, reduced);
        stores(s, t);
        planes(menu ? null : s, t, reduced);
        stage(s, t, reduced);
        weather(t, dt, camera, events, reduced, s.stage);
        birds(t, reduced, camera.position.y >= 0);
        animals(menu ? null : s, t, camera, menu ? [] : events, reduced);
        air(menu ? null : s, t, camera, reduced, rays);
        if (gpu) {
            try {
                gpu.draw(scene, camera, overlay, hud, sun, lamp, mat, world, soot.texture, post?.uniforms,
                    reduced ? 0 : t, level, scale, started, options, automatic, rays, tier);
            } catch (error) {
                webgl(error);
            }
            return contacts;
        }
        filters.begin(options);
        instances ??= uniformInstances(unitRoot);
        try {
            instances.prepare();
            if (post && level === ULTRA) post.draw(scene, camera);
            else {
                renderer.clear();
                renderer.render(scene, camera);
            }
        } finally {
            instances.restore();
        }
        renderer.clearDepth();
        // Match the camera-relative rim of the WebGPU hand pass.
        rim.position.subVectors(sun.position, sun.target.position).normalize()
            .applyQuaternion(inverseLook.copy(camera.quaternion).invert()).multiplyScalar(2).add(rimBase);
        renderer.render(overlay, hud);
        filters.finish();
        return contacts;
    }
    function project(x, y, z) {
        const v = new T.Vector3(x, y, z).project(camera);
        return v.z < 1 && v.z > 0 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 ? [(v.x + 1) * 0.5, (1 - v.y) * 0.5] : null;
    }
    function dispose() {
        retired.clear();
        scene?.remove(unitRoot, extras);
        cast.dispose(disposeTree);
        extras.clear();
        instances?.dispose();
        filters.dispose();
        wounds.dispose();
        unitRoot.clear();
        if (scene) disposeTree(scene);
        rig.dispose();
        fixtures.texture.dispose();
        disposeTree(overlay);
        post?.dispose();
        gpu?.dispose();
        renderer?.dispose();
        renderer?.forceContextLoss();
        if (output !== canvas) output.remove();
    }
    return {
        draw, project, dispose, world: () => world,
        eye() {
            const { x, y, z } = camera.position;
            return { x, y, z, yaw: -camera.rotation.y - Math.PI / 2, pitch: camera.rotation.x };
        },
        ready: () => !gpu || gpu.ready(),
        frameRate: () => graphics.frameRate(),
        suspend() { graphics.suspend(); gpu?.reset(); },
        graphics: () => ({ ...graphics.status(), ...(gpu?.status() ?? { backend: 'WebGL 2', rayAvailable: false }) }),
    };
}
