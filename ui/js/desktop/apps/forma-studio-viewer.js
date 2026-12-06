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

    function mount(host, options) {
        const abort = new AbortController();
        const vectors = { perspective: [1, 0.75, 1.15], front: [0, 0, 1], side: [1, 0, 0], top: [0, 1, 0] };
        let renderer, camera, perspective, orthographic, scene, controls, grid, model, bounds, observer;
        let frame = 0, currentView = 'perspective', ready = false, size = 1, orthographicSpan = 1;
        let gridVisible = true, wireframe = false;

        function invalidate() {
            if (!ready || frame) return;
            frame = requestAnimationFrame(() => {
                frame = 0;
                if (!host.clientWidth || !host.clientHeight) return;
                try {
                    renderer.render(scene, camera);
                    options.onReady();
                } catch {
                    fail();
                }
            });
        }

        function resize() {
            const width = Math.max(1, host.clientWidth), height = Math.max(1, host.clientHeight);
            renderer.setSize(width, height, false);
            perspective.aspect = width / height;
            perspective.updateProjectionMatrix();
            const heightSpan = orthographicSpan / Math.min(1, width / height);
            orthographic.left = -heightSpan * width / height / 2;
            orthographic.right = -orthographic.left;
            orthographic.top = heightSpan / 2;
            orthographic.bottom = -orthographic.top;
            orthographic.updateProjectionMatrix();
            invalidate();
        }

        function showView(view) {
            currentView = view;
            if (!bounds) return;
            const T = window.THREE;
            const center = bounds.getCenter(new T.Vector3());
            camera = view === 'perspective' ? perspective : orthographic;
            camera.zoom = 1;
            camera.up.set(0, view === 'top' ? 0 : 1, view === 'top' ? -1 : 0);
            const radius = bounds.getBoundingSphere(new T.Sphere()).radius || 0.001;
            const halfVFov = Math.PI * perspective.fov / 360;
            const halfHFov = Math.atan(Math.tan(halfVFov) * Math.max(perspective.aspect, 0.05));
            const distance = radius * 1.12 / Math.sin(Math.min(halfVFov, halfHFov));
            camera.position.copy(center).addScaledVector(new T.Vector3(...vectors[view]).normalize(), distance);
            camera.near = Math.max(radius * 0.001, 0.000001);
            camera.far = Math.max(distance + radius * 100, camera.near * 1000);
            camera.lookAt(center);
            for (const target of [perspective, orthographic]) {
                target.near = camera.near;
                target.far = camera.far;
            }
            // OrbitControls caches the up vector per instance.
            controls?.dispose();
            controls = new T.OrbitControls(camera, renderer.domElement);
            controls.target.copy(center);
            controls.enableRotate = view === 'perspective';
            controls.minDistance = radius * 0.1;
            controls.maxDistance = Math.max(radius * 60, distance * 3);
            controls.minZoom = 0.1;
            controls.maxZoom = 20;
            controls.update();
            controls.addEventListener('change', invalidate);
            resize();
        }

        function setWireframe(value) {
            wireframe = value;
            model?.traverse(object => {
                if (!object.isMesh) return;
                for (const material of [].concat(object.material)) material.wireframe = value;
            });
            invalidate();
        }

        function setGrid(value) {
            gridVisible = value;
            if (grid) grid.visible = value;
            invalidate();
        }

        function dispose() {
            if (abort.signal.aborted) return;
            ready = false;
            abort.abort();
            cancelAnimationFrame(frame);
            observer?.disconnect();
            controls?.dispose();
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

        async function start() {
            const T = window.THREE;
            if (!T?.GLTFLoader || !T.OrbitControls) throw new Error('Three.js runtime unavailable');
            renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
            renderer.domElement.setAttribute('aria-label', options.label);
            renderer.domElement.addEventListener('contextmenu', event => event.preventDefault(), { signal: abort.signal });
            renderer.domElement.addEventListener('webglcontextlost', fail, { signal: abort.signal });
            const response = await fetch(options.url, { cache: 'no-store', signal: abort.signal });
            if (!response.ok) throw new Error('Preview asset unavailable');
            const bytes = await response.arrayBuffer();
            if (abort.signal.aborted) return;
            const gltf = await new T.GLTFLoader().parseAsync(bytes, '');
            if (abort.signal.aborted) {
                disposeModel(gltf.scene);
                return;
            }
            model = gltf.scene;
            scene = new T.Scene();
            scene.add(model, new T.HemisphereLight(0xe5f2ff, 0x484456, 2.7));
            const key = new T.DirectionalLight(0xfff0d7, 2.4);
            key.position.set(1, 3, 2);
            scene.add(key);
            bounds = new T.Box3().setFromObject(model);
            if (bounds.isEmpty()) throw new Error('Empty model bounds');
            const center = bounds.getCenter(new T.Vector3());
            const dimensions = bounds.getSize(new T.Vector3());
            size = Math.max(dimensions.x, dimensions.y, dimensions.z, 0.001);
            orthographicSpan = bounds.getBoundingSphere(new T.Sphere()).radius * 2.3;
            grid = new T.GridHelper(size * 3, 18, 0x759cae, 0x536779);
            grid.position.set(center.x, bounds.min.y - size * 0.006, center.z);
            grid.material.transparent = true;
            grid.material.opacity = 0.64;
            scene.add(grid);
            perspective = new T.PerspectiveCamera(42, 1, 0.001, 100);
            orthographic = new T.OrthographicCamera(-1, 1, 1, -1, 0.001, 100);
            host.append(renderer.domElement);
            resize();
            ready = true;
            showView(currentView);
            setGrid(gridVisible);
            setWireframe(wireframe);
            observer = new ResizeObserver(resize);
            observer.observe(host);
        }

        start().catch(fail);
        return { showView, setWireframe, setGrid, dispose };
    }

    window.FormaStudioViewer = { mount };
})();
