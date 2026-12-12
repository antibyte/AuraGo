// One WebGL stage per desktop. The start lens and the focused title ornament
// are rendered into a small viewport before the wallpaper and copied locally.
// Their canvases inherit clipping, transforms, stacking and hit testing from the shell.
(function () {
    'use strict';
    const vendor = '/js/vendor/desktop-themes/orbit-runtime.js';
    const models = new Map();
    const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

    function backdrop(T, ivory) {
        const shader = new T.ShaderMaterial({
            uniforms: { aspect: { value: 1 }, shift: { value: 0 }, ivory: { value: ivory } },
            vertexShader: `varying vec2 coord;
                void main() { coord=position.xy;gl_Position=vec4(coord,.999,1.); }`,
            fragmentShader: `
                varying vec2 coord;
                uniform float aspect, shift;
                uniform bool ivory;
                float noise(vec2 p) {
                    vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);
                    return fract((q.x+q.y)*q.z);
                }
                void main() {
                    vec2 p=vec2(coord.x*aspect-shift,coord.y);
                    float radius=length(p);
                    float halo=exp(-2.2*radius*radius);
                    vec3 c;
                    if(ivory) {
                        c=vec3(.014,.019,.019)+vec3(.39,.425,.353)*halo;
                        c+=vec3(.09,.108,.096)*smoothstep(-.4,.95,p.y)*exp(-abs(p.x)*1.3);
                        c+=.015*cos(atan(p.y-.2,p.x)*102.)*halo;
                    } else {
                        c=mix(vec3(.015,.031,.083),vec3(.13,.21,.38),(1.-smoothstep(-.88,.76,p.y))*halo);
                        c+=vec3(.103,.49,.79)*exp(-2.46*dot(p+vec2(.52,-.26),p+vec2(.52,-.26)));
                        c+=vec3(.43,.23,.7)*exp(-2.6*dot(p-vec2(.5,.19),p-vec2(.5,.19)));
                        float h=p.y+.74;
                        c+=vec3(.37,.54,.79)*exp(-abs(32.*h)-p.x*p.x*1.6);
                        c+=vec3(.163,.19,.47)*exp(-abs(8.*h)-p.x*p.x*.32);
                        c*=1.-.96*exp(-h*h*180.-p.x*p.x*3.3);
                        c+=vec3(.31,.77,.94)*exp(-abs(h+.09)*56.-p.x*p.x*1.24);
                        c+=.085*exp(-900.*abs(radius-1.11));
                    }
                    c+=(noise(gl_FragCoord.xy)-.5)*.021;
                    gl_FragColor=vec4(c,1.);
                }`,
            depthWrite: false, depthTest: false
        });
        const plane = new T.Mesh(new T.PlaneGeometry(2, 2), shader);
        plane.frustumCulled = false;
        plane.renderOrder = -1;
        return plane;
    }

    // The live scene and offline poster renders use the same camera and geometry.
    function stage(T, id, wallpaper, canvas) {
        const build = models.get(id);
        if (!build) throw new Error('Unknown sculpture');
        const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
        renderer.autoClear = false;
        renderer.setClearColor(0, 0);
        const kit = window.AuraSculptureModel.workshop(T);
        const camera = new T.OrthographicCamera(-1,1,1,-1,.1,80);
        camera.position.z = 16;
        const views = {};
        const ivory = id === 'giger';
        const background = wallpaper ? backdrop(T, ivory) : null;
        let model;
        try {
            model = build(kit, wallpaper);
            // The same turned bezel surrounds each native window control.
            model.rim = kit.part(({hoop,oval}) => {
                hoop(ivory ? 4 : 0,[0,0,0],.918,.116,[0,0,0],.91,60);
                hoop(ivory ? 3 : 1,[0,0,.095],.814,.046,[0,0,0],1,60);
                if (ivory) for(let i=0;i<24;i++) {
                    const a = Math.PI*i/12;
                    oval(3,[.94*Math.cos(a),.94*Math.sin(a),.08],[.10,.047,.045],a,.92,9);
                }
            });
            for (const key of ['world','badge','frieze','rim']) {
                views[key] = new T.Scene();
                views[key].add(model[key]);
            }
            if (background) views.world.add(background);
        } catch (error) {
            dispose();
            throw error;
        }
        let triangles = 0;
        function draw(key, w, h) {
            const aspect = w / h;
            // Frame the mask between its shoulder pipes. Keep their open ends
            // beyond the top and bottom even on extra-tall portrait displays.
            const limit = key === 'frieze' ? Math.max(1.05, 5 / aspect) : key !== 'world' ? 1.09 :
                ivory ? clamp(1.66/aspect, 3.12, 3.58) : Math.max(3.52, 3.25/aspect);
            const shift = key === 'world' ? Math.min(.25 * aspect, Math.max(0, aspect - 1.06)) : 0;
            camera.left = -limit*(aspect+shift);
            camera.right = limit*(aspect-shift);
            camera.top = limit;
            camera.bottom = -limit;
            camera.updateProjectionMatrix();
            if (background) {
                background.material.uniforms.aspect.value = aspect;
                background.material.uniforms.shift.value = shift;
            }
            renderer.setScissorTest(true);
            renderer.setScissor(0,0,w,h);
            renderer.setViewport(0,0,w,h);
            renderer.clear();
            renderer.render(views[key], camera);
            triangles += renderer.info.render.triangles;
        }
        function dispose() {
            kit.dispose();
            if (background) { background.geometry.dispose(); background.material.dispose(); }
            renderer.dispose();
            renderer.forceContextLoss();
        }
        return {
            size(w,h) { renderer.setSize(w,h,false); },
            pose(x,y,pulse) {
                triangles = 0;
                model.pose(x,y,pulse);
                model.rim.rotation.set(-.085*y,.11*x,.16*pulse);
                kit.uniforms.lightX.value = x;
                kit.uniforms.charge.value = pulse;
            },
            draw, dispose,
            triangles() { return triangles; }
        };
    }

    function live(id, {signal, options}) {
        const full = options.wallpaper === id;
        const gl = document.createElement('canvas');
        gl.className = 'vd-sculpt-scene';
        gl.setAttribute('aria-hidden','true');
        const listeners = new AbortController();
        const local = listeners.signal;
        let engine, observer, pending = 0, paused = document.hidden, closed = false, fault = '';
        let last = 0, frames = 0, x = 0, y = 0, tx = 0, ty = 0, pulse = 0, resize = true;
        const slots = new Map();

        function dispose() {
            if (closed) return;
            closed = true;
            listeners.abort();
            observer?.disconnect();
            cancelAnimationFrame(pending);
            pending = 0;
            slots.forEach(({canvas}) => canvas.remove());
            slots.clear();
            gl.remove();
            engine?.dispose();
            engine = null;
        }
        function fallback(reason) {
            fault = String(reason?.message || reason).slice(0, 150);
            dispose();
        }
        function request() {
            if (!pending && !paused && !closed && engine) pending = requestAnimationFrame(frame);
        }
        function mount(key, parent, w, h, view = key) {
            const previous = slots.get(key);
            if (previous?.canvas.parentElement === parent && parent) return;
            previous?.canvas.remove();
            slots.delete(key);
            if (!parent) return;
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            canvas.className = 'vd-sculpt-' + view;
            canvas.setAttribute('aria-hidden','true');
            const ctx = canvas.getContext('2d');
            if (!ctx) return;
            parent.appendChild(canvas);
            slots.set(key,{canvas,ctx,view});
        }
        function sync() {
            if (!engine || closed) return;
            mount('badge', document.getElementById('vd-start-button'), 132,132);
            mount('frieze', document.querySelector('.vd-window.active:not(.no-titlebar, [data-space-hidden]) > .vd-window-titlebar > .vd-window-title-group'), 480,96);
            const actions = document.querySelector('.vd-window.active:not(.no-titlebar, [data-space-hidden]) > .vd-window-titlebar > .vd-window-actions');
            for (const action of ['minimize','maximize','close']) {
                mount(action, actions?.querySelector('.vd-window-button[data-action="'+action+'"]'), 84,84,'rim');
            }
            request();
        }
        function paint(now) {
            if (resize) {
                const scale = Math.min(1.35, window.devicePixelRatio || 1, Math.sqrt(2380000 / Math.max(1, innerWidth*innerHeight)));
                engine.size(full ? Math.max(480,Math.round(innerWidth*scale)) : 480,
                    full ? Math.max(132,Math.round(innerHeight*scale)) : 132);
                resize = false;
            }
            const dt = last ? Math.min(70,now-last) : 33;
            last = now;
            const lerp = 1-Math.exp(-dt/105);
            x += (tx-x)*lerp;
            y += (ty-y)*lerp;
            engine.pose(x,y,pulse);
            // Draw the three identical bezels just once, including when a control changes.
            for (const key of ['badge','frieze','rim']) {
                let drawn = false;
                for (const {canvas,ctx,view} of slots.values()) {
                    if (view !== key) continue;
                    const w = canvas.width, h = canvas.height;
                    if (!drawn) engine.draw(key,w,h);
                    drawn = true;
                    ctx.clearRect(0,0,w,h);
                    ctx.drawImage(gl,0,gl.height-h,w,h,0,0,w,h);
                }
            }
            if (full) {
                engine.draw('world',gl.width,gl.height);
                if (!gl.isConnected) document.body.insertBefore(gl,document.getElementById('main-content'));
            }
            frames++;
            pulse *= Math.exp(-dt/235);
            if (Math.abs(x-tx)+Math.abs(y-ty)>.005 || pulse>.008) request();
        }
        function frame(now) {
            pending = 0;
            if (closed || paused) return;
            if (last && now-last < 31) { request(); return; }
            try { paint(now); } catch (e) { fallback(e); }
        }
        function activate() {
            if (closed || signal.aborted) return;
            import(new URL(vendor, window.location.href).href).then(({THREE}) => {
                if (closed || signal.aborted) return;
                engine = stage(THREE,id,full,gl);
                observer = new MutationObserver(sync);
                for (const key of ['vd-window-layer','vd-start-button']) {
                    const el = document.getElementById(key);
                    if (el) observer.observe(el,{childList:true});
                }
                sync();
            }).catch(fallback);
        }
        const on = (el,event,handler) => el.addEventListener(event,handler,{passive:true,signal:local});
        on(gl,'webglcontextlost',()=>fallback('context lost'));
        on(window,'resize',()=>{ resize = true; request(); });
        on(window,'pointermove',e=>{
            if (e.pointerType === 'touch' || paused) return;
            tx = clamp(e.clientX/innerWidth*2-1,-1,1);
            ty = clamp(1-e.clientY/innerHeight*2,-1,1);
            request();
        });
        on(window,'aurago:desktop-window',e=>{
            const detail = e.detail;
            if (!detail || detail.phase === 'move' || detail.phase === 'resize') return;
            if (!detail.silent && ['open','restore','snap','maximize','minimize'].includes(detail.phase)) pulse = 1;
            sync();
        });
        on(window,'aurago:desktop-windows-refresh',sync);
        on(document,'pointerover',e=>{
            if (e.target.closest?.('#vd-start-button') && !e.relatedTarget?.closest?.('#vd-start-button')) {
                pulse=.92;
                request();
            }
        });
        activate();
        return {
            pause() { paused=true; cancelAnimationFrame(pending); pending=0; },
            resume() { paused=false; request(); },
            stop: dispose,
            inspect: () => ({rendererReady:!!engine && frames>0, wallpaper:full, frames, triangles:engine?.triangles()||0,
                slots:[...slots.keys()], rafPending:!!pending, fallback:fault})
        };
    }
    function start(id, args) {
        const forced = window.matchMedia('(forced-colors: active)');
        let current;
        function sync() {
            current?.stop();
            current = forced.matches ? null : live(id,args);
        }
        sync();
        forced.addEventListener('change',sync,{signal:args.signal});
        return {
            stop: () => current?.stop(),
            pause: () => current?.pause(),
            resume: () => current?.resume(),
            inspect: () => current?.inspect() || {rendererReady:false,forcedColors:true}
        };
    }
    function register(id, build) {
        models.set(id, build);
        window.AuraDesktopThemeFx.register(id, { start: args => start(id, args) });
    }
    window.AuraSculpture = { register, stage };
})();
