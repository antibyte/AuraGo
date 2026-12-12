(function () {
    'use strict';

    function disposeModel(model) {
        const geometries = new Set(), materials = new Set(), textures = new Set();
        model.traverse(object => {
            if (object.geometry) geometries.add(object.geometry);
            if (object.material) {
                for (const material of [].concat(object.material)) materials.add(material);
            }
        });
        for (const material of materials) {
            for (const value of Object.values(material)) {
                if (value?.isTexture) textures.add(value);
            }
            material.dispose();
        }
        for (const texture of textures) {
            texture.source?.data?.close?.();
            texture.dispose();
        }
        for (const geometry of geometries) geometry.dispose();
    }

    // Work in model-relative cells. The wave, reflections and intersections
    // share the plane's perspective, depth test and antialiasing.
    function matrixFloor(T) {
        const material = new T.ShaderMaterial({
            transparent: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true,
            uniforms: { pulse: { value: -1 }, light: { value: false } },
            vertexShader: `
                varying vec2 cell;
                void main() {
                    cell = position.xy * 10.0;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }`,
            fragmentShader: `
                varying vec2 cell;
                uniform float pulse;
                uniform bool light;

                float randomLine(float n) {
                    return fract(sin(n * 78.233 + 2.45) * 4375.854);
                }

                void main() {
                    vec2 pixel = max(fwidth(cell), vec2(0.0001));
                    vec2 node = floor(cell + 0.5);
                    vec2 local = abs(cell - node);
                    vec2 dist = local / pixel;
                    vec2 visible = 1.0 - smoothstep(vec2(0.28), vec2(0.75), pixel);
                    vec2 major = 1.0 - step(vec2(0.1), mod(node, 5.0));
                    vec2 axis = 1.0 - step(vec2(0.1), abs(node));
                    vec2 lines = visible * (1.0 - smoothstep(vec2(0.0), 1.02 + 0.4 * major, dist));
                    vec2 ink = lines * (0.25 + 0.15 * major + 0.17 * axis);
                    float radius = length(cell);
                    float fade = 1.0 - smoothstep(5.5, 25.0, radius);
                    float dotSize = length(dist);
                    float pin = (1.0 - smoothstep(0.5, 1.7, dotSize)) * visible.x * visible.y;
                    float alpha = max(max(ink.x, ink.y), pin * 0.46) * fade;
                    vec3 color = light ? vec3(0.18, 0.39, 0.48) : vec3(0.39, 0.66, 0.74);

                    if (pulse >= 0.0) {
                        // Individual conductors run ahead of the front. A bright tip
                        // leaves a longer teal tail and charges each node it crosses.
                        float front = 27.0 * pulse * (1.4 - 0.4 * pulse);
                        vec2 offset = vec2(randomLine(node.x), randomLine(node.y + 31.0));
                        vec2 age = front - radius + (offset - 0.5) * min(front * 0.55, 5.5);
                        vec2 tip = exp(-age * age * 2.9);
                        vec2 tail = exp(-abs(age) * 0.45) * smoothstep(vec2(-0.45), vec2(0.2), age);
                        vec2 charge = tip + 0.82 * tail;
                        vec2 filament = lines * charge;
                        // Keep adjacent conductors' independent halos continuous.
                        vec2 feather = 1.0 - smoothstep(vec2(0.22), vec2(0.50), local);
                        vec2 bloom = exp(-dist * 0.32) * charge * visible * feather;
                        float spark = max(tip.x, tip.y) * visible.x * visible.y * feather.x * feather.y;
                        float core = max(filament.x, filament.y) + spark * exp(-dotSize * 0.45);
                        float glow = max(bloom.x, bloom.y) + spark * exp(-dotSize * 0.13);
                        float wave = exp(-abs(front - radius) * 0.75);
                        float energy = (core + glow * 0.46 + wave * 0.14)
                            * (1.0 - smoothstep(12.0, 27.0, front)) * (1.0 - smoothstep(18.0, 28.0, radius));
                        vec3 teal = light ? vec3(0.0, 0.51, 0.6) : vec3(0.0, 0.95, 0.86);
                        vec3 bolt = mix(teal, vec3(0.92, 1.0, 1.0), smoothstep(0.45, 1.6, core));
                        color = mix(color, bolt, smoothstep(0.0, 0.28, energy));
                        alpha = min(1.0, alpha + energy);
                    }
                    gl_FragColor = vec4(color, alpha * (gl_FrontFacing ? 1.0 : 0.4));
                }`
        });
        const floor = new T.Mesh(new T.PlaneGeometry(5.6, 5.6), material);
        floor.rotation.x = -Math.PI / 2;
        return floor;
    }

    function mount(host, options) {
        const abort = new AbortController();
        const vectors = { perspective: [1, 0.75, 1.15], front: [0, 0, 1], side: [1, 0, 0], top: [0, 1, 0] };
        let renderer, camera, perspective, orthographic, scene, controls, grid, model, bounds, observer;
        let key, shadow;
        const halfFov = 21 * Math.PI / 180;
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
        const canAnimate = () => !reducedMotion.matches && document.body.dataset.animations !== 'false';
        const pulseDuration = 1550;
        let pending, onRender, settingsObserver, pulseStart, orientation;
        let frame = 0, currentView = 'perspective', ready = false, orthographicSpan = 1;
        let gridVisible = true, wireframe = false;

        function pulseGrid() {
            if (gridVisible && canAnimate()) pulseStart = null;
        }

        function orientGizmo() {
            if (!options.gizmo || orientation?.equals(camera.quaternion)) return;
            orientation = camera.quaternion.clone();
            const inverse = orientation.clone().invert();
            Array.from(options.gizmo.children).forEach((group, index) => {
                const axis = new window.THREE.Vector3().setComponent(index, 1).applyQuaternion(inverse);
                const x = (axis.x * 29).toFixed(2), y = (-axis.y * 29).toFixed(2);
                group.firstElementChild.setAttribute('x2', x);
                group.firstElementChild.setAttribute('y2', y);
                group.lastElementChild.setAttribute('transform', 'translate(' + x + ' ' + y + ')');
                group.setAttribute('opacity', axis.z < -0.05 ? '0.5' : '1');
            });
        }

        function invalidate() {
            if (!ready || frame) return;
            frame = requestAnimationFrame(now => {
                frame = 0;
                if (!host.clientWidth || !host.clientHeight) return;
                try {
                    if (pulseStart === null) pulseStart = now;
                    if (pulseStart !== undefined && (!gridVisible || !canAnimate() || now - pulseStart >= pulseDuration)) {
                        pulseStart = undefined;
                    }
                    const uniforms = grid.material.uniforms;
                    uniforms.pulse.value = pulseStart === undefined ? -1 : (now - pulseStart) / pulseDuration;
                    uniforms.light.value = document.body.dataset.scheme === 'light';
                    orientGizmo();
                    renderer.render(scene, camera);
                    const notify = onRender;
                    onRender = null;
                    notify?.();
                    if (pulseStart !== undefined) invalidate();
                } catch {
                    fail();
                }
            });
        }

        function resize() {
            const width = Math.max(1, host.clientWidth), height = Math.max(1, host.clientHeight);
            renderer.setSize(width, height, false);
            // Reserve room for the floating tools without moving the orbit target.
            const fit = Math.min(width, height - (model ? Math.min(74, height * 0.25) : 0));
            const offset = model ? Math.min(16, 0.05 * height) : 0;
            perspective.fov = 360 / Math.PI * Math.atan(Math.tan(halfFov) * height / fit);
            perspective.setViewOffset(width, height, 0, offset, width, height);
            const heightSpan = orthographicSpan * height / fit;
            orthographic.left = -heightSpan * width / height / 2;
            orthographic.right = -orthographic.left;
            orthographic.top = heightSpan / 2;
            orthographic.bottom = -orthographic.top;
            orthographic.setViewOffset(width, height, 0, offset, width, height);
            invalidate();
        }

        function showView(view, previousBounds) {
            currentView = view;
            if (!bounds) return;
            const T = window.THREE;
            const center = bounds.getCenter(new T.Vector3());
            camera = view === 'perspective' ? perspective : orthographic;
            const radius = bounds.getBoundingSphere(new T.Sphere()).radius || 0.001;
            const distance = radius * 1.12 / Math.sin(halfFov);
            if (previousBounds && controls) {
                const oldCenter = previousBounds.getCenter(new T.Vector3());
                const scale = radius / (previousBounds.getBoundingSphere(new T.Sphere()).radius || 0.001);
                camera.position.sub(oldCenter).multiplyScalar(scale).add(center);
                controls.target.sub(oldCenter).multiplyScalar(scale).add(center);
            } else {
                camera.zoom = 1;
                camera.up.set(0, view === 'top' ? 0 : 1, view === 'top' ? -1 : 0);
                camera.position.copy(center).addScaledVector(new T.Vector3(...vectors[view]).normalize(), distance);
                camera.lookAt(center);
                // OrbitControls caches the up vector per instance.
                controls?.dispose();
                controls = new T.OrbitControls(camera, renderer.domElement);
                controls.target.copy(center);
                controls.enableRotate = view === 'perspective';
                controls.minZoom = 0.1;
                controls.maxZoom = 20;
                controls.addEventListener('change', invalidate);
            }
            for (const target of [perspective, orthographic]) {
                target.near = Math.max(radius * 0.001, 0.000001);
                target.far = Math.max(distance + radius * 100, target.near * 1000);
            }
            controls.minDistance = radius * 0.1;
            controls.maxDistance = Math.max(radius * 60, distance * 3);
            controls.update();
            resize();
        }

        function setWireframe(value) {
            wireframe = value;
            if (shadow) shadow.visible = !!model && !value;
            model?.traverse(object => {
                if (!object.isMesh) return;
                for (const material of [].concat(object.material)) material.wireframe = value;
            });
            invalidate();
        }

        function setGrid(value) {
            const changed = gridVisible !== value;
            gridVisible = value;
            if (!value) pulseStart = undefined;
            else if (changed) pulseGrid();
            if (grid) grid.visible = value;
            invalidate();
        }

        function dispose() {
            if (abort.signal.aborted) return;
            ready = false;
            abort.abort();
            pending?.abort();
            cancelAnimationFrame(frame);
            observer?.disconnect();
            settingsObserver?.disconnect();
            controls?.dispose();
            key?.shadow.dispose();
            if (scene) disposeModel(scene);
            renderer?.dispose();
            renderer?.forceContextLoss();
            renderer?.domElement.remove();
        }

        function fail() {
            if (abort.signal.aborted) return;
            dispose();
            options.onFallback();
        }

        function start(T) {
            renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
            renderer.domElement.addEventListener('contextmenu', event => event.preventDefault(), { signal: abort.signal });
            renderer.domElement.addEventListener('webglcontextlost', fail, { signal: abort.signal });
            scene = new T.Scene();
            scene.add(new T.HemisphereLight(0xe5f2ff, 0x484456, 2.7));
            key = new T.DirectionalLight(0xfff0d7, 2.4);
            key.position.set(1, 3, 2);
            scene.add(key, key.target);
            const rim = new T.DirectionalLight(0xbdeaff, 0.8);
            rim.position.set(-3, 1, -0.5);
            scene.add(rim);
            grid = matrixFloor(T);
            scene.add(grid);
            // Bake one shadow map per model. The light sweep only changes the floor.
            renderer.shadowMap.enabled = true;
            renderer.shadowMap.type = T.PCFShadowMap;
            renderer.shadowMap.autoUpdate = false;
            key.shadow.mapSize.set(1024, 1024);
            key.shadow.radius = 4;
            shadow = new T.Mesh(grid.geometry, new T.ShadowMaterial({ opacity: 0.28, depthWrite: false }));
            shadow.receiveShadow = true;
            shadow.visible = false;
            shadow.renderOrder = -1;
            grid.add(shadow);
            perspective = new T.PerspectiveCamera(42, 1, 0.001, 100);
            orthographic = new T.OrthographicCamera(-1, 1, 1, -1, 0.001, 100);
            host.append(renderer.domElement);
            observer = new ResizeObserver(resize);
            observer.observe(host);
            settingsObserver = new MutationObserver(invalidate);
            settingsObserver.observe(document.body, { attributes: true, attributeFilter: ['data-scheme', 'data-animations'] });
            resize();
        }

        async function loadModel(request, signal) {
            const T = window.THREE;
            if (!T?.GLTFLoader || !T.OrbitControls) throw new Error('Three.js runtime unavailable');
            if (!renderer) start(T);
            if (!request.url) {
                camera = perspective;
                camera.position.set(1.45, 1.05, 1.85);
                camera.lookAt(0, 0.18, 0);
                renderer.domElement.setAttribute('aria-hidden', 'true');
                ready = true;
                pulseGrid();
                invalidate();
                return;
            }
            const response = await fetch(request.url, { cache: 'no-store', signal });
            if (!response.ok) throw new Error('Preview asset unavailable');
            const bytes = await response.arrayBuffer();
            if (signal.aborted) return;
            const gltf = await new T.GLTFLoader().parseAsync(bytes, '');
            if (signal.aborted) {
                disposeModel(gltf.scene);
                return;
            }
            const nextBounds = new T.Box3().setFromObject(gltf.scene);
            if (nextBounds.isEmpty()) {
                disposeModel(gltf.scene);
                throw new Error('Empty model bounds');
            }
            if (model) {
                scene.remove(model);
                disposeModel(model);
            }
            model = gltf.scene;
            scene.add(model);
            const previousBounds = bounds;
            bounds = nextBounds;
            const center = bounds.getCenter(new T.Vector3());
            const dimensions = bounds.getSize(new T.Vector3());
            const size = Math.max(dimensions.x, dimensions.y, dimensions.z, 0.001);
            orthographicSpan = bounds.getBoundingSphere(new T.Sphere()).radius * 2.3;
            grid.scale.setScalar(size);
            grid.position.set(center.x, bounds.min.y - size * 0.006, center.z);
            model.traverse(object => { if (object.isMesh) object.castShadow = true; });
            key.castShadow = true;
            key.target.position.copy(center);
            key.position.set(1, 3, 2).multiplyScalar(size).add(center);
            Object.assign(key.shadow.camera, { left: -size, bottom: -size, right: size, top: size, near: size, far: size * 6 });
            key.shadow.camera.updateProjectionMatrix();
            renderer.shadowMap.needsUpdate = true;
            renderer.domElement.removeAttribute('aria-hidden');
            renderer.domElement.setAttribute('aria-label', request.label);
            ready = true;
            onRender = request.onReady;
            if (request.pulse) pulseGrid();
            showView(currentView, previousBounds);
            setGrid(gridVisible);
            setWireframe(wireframe);
        }

        function replace(request) {
            if (abort.signal.aborted) return false;
            options = request;
            pending?.abort();
            pending = new AbortController();
            const { signal } = pending;
            loadModel(request, signal).catch(() => {
                if (!signal.aborted) request.onFallback();
            });
            return true;
        }

        replace(options);
        return { replace, showView, setWireframe, setGrid, dispose };
    }

    window.FormaStudioViewer = { mount };
})();
