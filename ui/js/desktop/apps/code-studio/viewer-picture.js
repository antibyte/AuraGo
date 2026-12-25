    // Pictures: the stage that zooms and moves one, and the view of a picture file. An SVG is only ever the source of an <img>:
    // there no script of it runs and nothing it names is loaded.
    //
    //   createPictureStage({ label, place, changed })
    //     .element                      the stage; it takes the keyboard
    //     .show(url, size) => Promise   resolves with { width, height } once the picture is there, rejects when it is none;
    //                                   size only for an SVG, whose own idea of its size the browser may not know
    //     .zoom(step), .fit(), .full()  a step in or out, all of it, one pixel for one
    //     .place                        { fit, zoom, x, y }; the same object can be given to the next stage
    //     .grid(name), .size, .now      the squares behind it; the size of the picture; the zoom it has now
    //   changed() is called when the zoom is another one.

    const PICTURE_KEYS = { '+': 1, '=': 1, '-': -1, _: -1 };
    const PICTURE_ROOM = 16; // around a picture that is seen as a whole

    function createPictureStage({ label, place = {}, changed = () => {} }) {
        const stage = document.createElement('div');
        stage.className = 'cs-picture';
        stage.tabIndex = 0;
        stage.dataset.viewFocus = '';
        stage.setAttribute('role', 'group');
        stage.setAttribute('aria-label', label);
        const picture = document.createElement('img');
        picture.alt = label;
        picture.draggable = false;
        picture.hidden = true;
        stage.append(picture);
        if (typeof place.fit !== 'boolean') Object.assign(place, { fit: true, zoom: 1, x: 0, y: 0 });
        const size = { width: 0, height: 0 };
        const fingers = new Map();
        let room = { width: 0, height: 0 };
        let moved = false;

        const draw = () => {
            if (!size.width) return;
            if (place.fit) {
                const all = { width: room.width - 2 * PICTURE_ROOM, height: room.height - 2 * PICTURE_ROOM };
                place.zoom = VIEWER.fitZoom(size, all.width > 40 && all.height > 40 ? all : room);
            }
            const shown = { width: size.width * place.zoom, height: size.height * place.zoom };
            Object.assign(place, VIEWER.settle(place, shown, room));
            picture.style.width = shown.width + 'px';
            picture.style.height = shown.height + 'px';
            picture.style.transform = `translate(${Math.round(place.x)}px, ${Math.round(place.y)}px)`;
            // From three times its size on, single pixels matter more than smooth edges. An SVG has no pixels.
            picture.classList.toggle('has-pixels', place.zoom >= 3 && !size.drawn);
            stage.classList.toggle('is-larger', shown.width > room.width + 1 || shown.height > room.height + 1);
        };
        const zoomTo = (zoom, point = { x: room.width / 2, y: room.height / 2 }) => {
            if (!size.width) return;
            const next = VIEWER.clampZoom(zoom, size);
            Object.assign(place, VIEWER.zoomAt(place, point, place.zoom, next), { zoom: next, fit: false });
            draw();
            changed();
        };
        const moveBy = (x, y) => {
            place.x += x;
            place.y += y;
            draw();
        };
        const fit = () => { place.fit = true; draw(); changed(); };
        const pointOf = event => {
            const box = stage.getBoundingClientRect();
            // The desktop can draw its windows larger or smaller than they are.
            return { x: (event.clientX - box.left) * (stage.offsetWidth / box.width || 1) - stage.clientLeft, y: (event.clientY - box.top) * (stage.offsetHeight / box.height || 1) - stage.clientTop };
        };

        stage.addEventListener('wheel', bind(event => {
            if (event.altKey) return;
            event.preventDefault();
            event.stopPropagation();
            const lines = event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? 400 : 1;
            if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) moveBy(-(event.deltaX || event.deltaY) * lines, 0);
            // Two fingers that spread on a trackpad come as very small turns with Ctrl.
            else zoomTo(VIEWER.wheelZoom(place.zoom, event.deltaY * lines * (event.ctrlKey && Math.abs(event.deltaY) < 50 ? 4 : 1), size), pointOf(event));
        }), { passive: false });
        stage.addEventListener('pointerdown', bind(event => {
            if (event.button !== 0) return;
            stage.setPointerCapture(event.pointerId);
            fingers.set(event.pointerId, pointOf(event));
            moved = false;
        }));
        stage.addEventListener('pointermove', bind(event => {
            const before = fingers.get(event.pointerId);
            if (!before) return;
            const now = pointOf(event);
            const other = [...fingers].find(([id]) => id !== event.pointerId);
            fingers.set(event.pointerId, now);
            if (other) {
                const middle = point => ({ x: (point.x + other[1].x) / 2, y: (point.y + other[1].y) / 2 });
                const wide = point => Math.max(10, Math.hypot(point.x - other[1].x, point.y - other[1].y));
                const [from, to] = [middle(before), middle(now)];
                place.x += to.x - from.x;
                place.y += to.y - from.y;
                moved = true;
                zoomTo(place.zoom * wide(now) / wide(before), to);
                return;
            }
            if (!moved && Math.hypot(now.x - before.x, now.y - before.y) < 1) return;
            moved = true;
            stage.classList.add('is-moving');
            moveBy(now.x - before.x, now.y - before.y);
        }));
        const lift = bind(event => {
            fingers.delete(event.pointerId);
            stage.classList.remove('is-moving');
        });
        stage.addEventListener('pointerup', lift);
        stage.addEventListener('pointercancel', lift);
        // The whole picture and its real size in turn, at the place that is meant.
        stage.addEventListener('dblclick', bind(event => {
            if (place.fit && place.zoom < 1) zoomTo(1, pointOf(event));
            else if (place.fit) zoomTo(place.zoom * 2, pointOf(event));
            else fit();
        }));
        stage.addEventListener('keydown', bind(event => {
            const step = Math.min(120, room.width / 4);
            const arrow = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[event.key];
            if (event.altKey || event.ctrlKey || event.metaKey) return;
            if (arrow) moveBy(...arrow);
            else if (PICTURE_KEYS[event.key]) zoomTo(VIEWER.stepZoom(place.zoom, PICTURE_KEYS[event.key], size));
            else if (event.key === '0') fit();
            else if (event.key === '1') zoomTo(1);
            else return;
            event.preventDefault();
            event.stopPropagation();
        }));

        const observer = new ResizeObserver(() => {
            if (!stage.clientWidth) return;
            const next = { width: stage.clientWidth, height: stage.clientHeight };
            // What was in the middle stays there.
            if (!place.fit && room.width) { place.x += (next.width - room.width) / 2; place.y += (next.height - room.height) / 2; }
            const before = place.zoom;
            room = next;
            draw();
            if (place.zoom !== before) changed();
        });
        observer.observe(stage);

        let request = null;
        return {
            element: stage, place, size,
            get now() { return place.zoom; },
            show(url, known) {
                const mine = request = Symbol();
                return new Promise((resolve, reject) => {
                    // Decoded beside the one on screen, so that a new version takes its place without a gap.
                    const next = new Image();
                    next.onload = () => {
                        if (request !== mine) return resolve(null);
                        Object.assign(size, known && known.width ? { width: known.width, height: known.height } : { width: next.naturalWidth, height: next.naturalHeight }, { drawn: !!known });
                        if (!size.width || !size.height) return reject(new Error('a picture without a size'));
                        picture.src = url;
                        picture.hidden = false;
                        if (!room.width) room = { width: stage.clientWidth, height: stage.clientHeight };
                        draw();
                        changed();
                        resolve(size);
                    };
                    next.onerror = () => (request === mine ? reject(new Error('no picture')) : resolve(null));
                    next.src = url;
                });
            },
            zoom: step => (step ? zoomTo(VIEWER.stepZoom(place.zoom, step, size)) : fit()),
            fit, full: () => zoomTo(1),
            grid: name => { stage.dataset.grid = name; },
            destroy() { request = null; observer.disconnect(); }
        };
    }

    // The buttons for a stage. again() draws them anew after the zoom has changed.
    function pictureTools(stage, again) {
        const percent = formatNumber(stage.now * 100, { maximumFractionDigits: stage.now < 0.1 ? 1 : 0 }) + '\u00a0%';
        const grid = editorSettings().pictureGrid;
        const label = tr('codeStudio.pictureGrid', 'Background of transparent pictures');
        return [
            viewTool('zoom-out', 'zoom-out', tr('codeStudio.zoomOut', 'Zoom Out'), () => stage.zoom(-1), { keys: '\u2212' }),
            viewTool('zoom', '', tr('codeStudio.viewerFull', 'Actual size'), stage.full, { text: percent, keys: '1' }),
            viewTool('zoom-in', 'zoom-in', tr('codeStudio.zoomIn', 'Zoom In'), () => stage.zoom(1), { keys: '+' }),
            viewTool('fit', 'fit', tr('codeStudio.viewerFit', 'Fit to window'), stage.fit, { pressed: stage.place.fit, keys: '0' }),
            viewSeparator(),
            viewTool('grid', 'transparency', label, event => openMenu(event.currentTarget, pictureGrids().map(({ value, label: text }) => ({
                id: value, label: text, checked: value === grid, action: bind(() => { updateEditorSettings({ pictureGrid: value }); again(); })
            })), { label, title: label }))
        ];
    }

    const pictureGrids = () => [
        { value: 'auto', label: tr('codeStudio.pictureGridAuto', 'Squares that suit the theme') }, { value: 'light', label: tr('codeStudio.pictureGridLight', 'Light squares') },
        { value: 'dark', label: tr('codeStudio.pictureGridDark', 'Dark squares') }, { value: 'none', label: tr('codeStudio.pictureGridNone', 'No squares') }
    ];

    function pictureSizeText({ width, height }) {
        const number = value => formatNumber(value, { maximumFractionDigits: 1 });
        return tr('codeStudio.pictureSize', '{{width}} × {{height}} pixels', { width: number(width), height: number(height) });
    }

    // The size an SVG says it has. The browser makes one up for a drawing without, and Firefox shows it not at all.
    async function drawnSize(blob) {
        const text = await blob.slice(0, 65536).text();
        return VIEWER.svgSize(text) || { width: 300, height: 150 };
    }

    registerFileView('picture', {
        async run(view) {
            const { tab } = view;
            const blob = await view.blob();
            if (!blob || !view.alive()) return;
            const drawn = VIEWER.hasSource(tab.path) ? await drawnSize(blob) : null;
            const address = await pictureAddress(blob);
            if (!view.alive()) return address.release();
            view.ends(address.release);
            runWithInstance(view.target, () => {
                const stage = createPictureStage({
                    label: baseName(tab.path), place: view.place,
                    changed: () => runWithInstance(view.target, tools)
                });
                const tools = () => {
                    stage.grid(editorSettings().pictureGrid);
                    view.tools(...pictureTools(stage, tools), ...(drawn ? [viewTool('source', 'code', tr('codeStudio.viewerSource', 'Show source'), () => openAsText(tab.path))] : []), downloadTool(tab));
                };
                view.ends(stage.destroy);
                view.body.className = 'cs-viewer-body is-picture';
                view.body.replaceChildren(stage.element);
                view.focus = () => stage.element.focus({ preventScroll: true });
                view.settings = tools;
                stage.show(address.url, drawn).then(size => {
                    if (!size || !view.alive()) return;
                    runWithInstance(view.target, () => {
                        view.facts(pictureSizeText(size), formatBytes(blob.size));
                        view.zoom = stage.zoom;
                        view.menu = () => [
                            ['fit', tr('codeStudio.viewerFit', 'Fit to window'), 'fit', stage.fit],
                            ['full', tr('codeStudio.viewerFull', 'Actual size'), 'actual-size', stage.full]
                        ];
                    });
                }).catch(() => {
                    if (view.alive()) runWithInstance(view.target, () => {
                        view.facts();
                        view.tools();
                        if (!drawn) return view.broken(tr('codeStudio.pictureBroken', '{{name}} cannot be shown as a picture', { name: baseName(tab.path) }));
                        view.tell({ icon: 'warning', role: 'alert', title: tr('codeStudio.pictureBroken', '{{name}} cannot be shown as a picture', { name: baseName(tab.path) }),
                            hint: tr('codeStudio.pictureSourceBroken', 'The source has a mistake. Every tag of an SVG has to be closed.'), actions: [['source', 'code', tr('codeStudio.viewerSource', 'Show source'), () => openAsText(tab.path)], downloadAction(tab)] });
                    });
                });
            });
        }
    });
