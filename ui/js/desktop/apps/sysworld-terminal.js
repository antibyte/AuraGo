// What runs on a terminal: data, pointer hits and the hidden buttons over the glass.
// NS.createTerminals(inst) -> {open(id, rect), resize(rect), close(), tick(now), dispose()}
// open() is called when the camera rests in front of terminal `id`; rect is the glass in pixels of the canvas host
// {left, top, width, height}. Leaving: inst.city.leaveScreen(). Idle pages: inst.city.setScreenCanvas(id, canvas).
// The stands (sysworld-terminal-stands.js) answer every canvas they get with canvas.swStand
// {near, here {x, z}, berths {id: {x, z}}, isles [{id, x, z}], live() -> {people, trams}}, all in world metres.
(function () {
    'use strict';
    const NS = window.SysWorld = window.SysWorld || {};
    // the page each terminal opens on: what its district is about
    const HOME = Object.freeze({ atrium: 'overview', quay: 'missions', market: 'services', west: 'map', plaza: 'events', light: 'map' });
    const PLACES = [['harbour', 'Harbour'], ['light', 'Lighthouse'], ['palms', 'Palm island'], ['bank', 'Sandbank'], ['ruin', 'Old ruin']];
    const DISTRICT_NAMES = { agent: 'Agent core', infra: 'Infrastructure', integrations: 'Integrations', missions: 'Missions', memory: 'Memory', graph: 'Knowledge graph', operations: 'Operations' };
    const COMPACT_BELOW = 880, REVEAL = 700, DAY = 86400000;

    NS.createTerminals = function (inst) {
        const P = NS.terminalPages, D = NS.terminalData;
        const tr = (key, fallback, vars) => {
            const found = inst.ctx.t(key);
            let out = found && found !== key ? found : fallback;
            if (vars) for (const [name, value] of Object.entries(vars)) out = out.replaceAll('{{' + name + '}}', value);
            return out;
        };
        const locale = () => {
            const lang = String(window.SYSTEM_LANG || document.documentElement.lang || 'en');
            try { return Intl.DateTimeFormat.supportedLocalesOf([lang])[0] || 'en'; } catch (_) { return 'en'; }
        };
        const font = () => getComputedStyle(inst.root).fontFamily;
        const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

        const idle = Object.entries(HOME).map(([id, page]) => ({ id, page, canvas: canvasOf(P.WIDTH / 2, P.HEIGHT / 2), at: 0 }));
        const large = canvasOf(P.WIDTH, P.HEIGHT);
        let snapshot = null, open = null, disposed = false, weather = null, weatherAt = -Infinity, chart = null, berth = 'harbour';
        const idleData = (page, now, stand) => {
            const sources = snapshot?.sources || {}, online = navigator.onLine;
            if (page === 'overview') return D.overview(sources, null, D.HOUR, now, online);
            if (page === 'missions') return D.missions(sources, now, online);
            if (page === 'services') return D.services(sources, online);
            // live events only: the record on the server is fetched while a terminal is open
            if (page === 'events') return { state: 'ready', items: (snapshot?.events || []).map(e => ({ at: e.at, count: 1 })) };
            const live = stand?.live?.();
            return { people: live?.people };
        };
        const paintIdle = (entry, now) => {
            entry.at = now;
            P.draw(entry.canvas.getContext('2d'), { page: entry.page, now, data: idleData(entry.page, now, entry.canvas.swStand), idle: weather },
                { t: tr, locale: locale(), font: font(), idle: true });
            inst.city?.setScreenCanvas(entry.id, entry.canvas);
        };

        // ---- the boat: where it was last moored ------------------------------------------------------------------
        const onVisit = inst.onVisit;
        const trackBoat = value => {
            if (value?.state === 'island' || value?.state === 'mooring') berth = value.id || (value.state === 'mooring' ? 'harbour' : berth);
            onVisit?.(value);
        };
        if (onVisit) inst.onVisit = trackBoat;

        // ---- data of the open terminal ---------------------------------------------------------------------------
        async function getJSON(url) {
            const response = await fetch(url, { credentials: 'same-origin', signal: open.abort.signal });
            if (!response.ok) throw Error('Unavailable');
            const data = await response.json();
            if (!Array.isArray(data)) throw Error('Unavailable');
            return data;
        }
        function pull(name, every, work) {
            const view = open, now = Date.now(), slot = view.remote[name] ||= { data: null, failed: false, asked: 0, busy: false };
            if (slot.busy || now - slot.asked < every) return;
            slot.busy = true; slot.asked = now;
            work(slot).then(
                () => { slot.failed = false; slot.offline = false; slot.at = Date.now(); },
                error => { slot.failed = true; slot.offline = error instanceof TypeError; },
            ).finally(() => { slot.busy = false; if (open === view) view.dirty = true; });
        }
        function fetchFor(page) {
            if (page === 'overview') pull('history', 60000, async slot => { slot.data = await getJSON('/api/desktop/system-world/history'); });
            if (page === 'events') pull('events', 10000, async slot => {
                const since = Date.now() - DAY;
                let after = slot.after || 0, records = slot.data || [];
                // the server answers ascending, 200 at a time
                for (let i = 0; i < 40; i++) {
                    const batch = await getJSON('/api/desktop/system-world/events?since=' + since + '&after=' + after);
                    if (batch.length) { after = batch[batch.length - 1].id; records = records.concat(batch).slice(-1500); }
                    if (batch.length < 200) break;
                }
                slot.after = after; slot.data = records.filter(r => r.at >= since);
            });
        }
        async function loadChart() {
            if (chart?.ready || chart?.busy) return;
            const task = chart = { busy: true, canvases: {} };
            const url = path => window.AuraLazyAssets?.versionedURL(path) || path;
            try {
                const [meta, raw] = await Promise.all([
                    fetch(url('/3d/system-world/island/terrain.json'), { credentials: 'same-origin', signal: inst.load?.signal }).then(r => { if (!r.ok) throw Error('Unavailable'); return r.json(); }),
                    fetch(url('/3d/system-world/island/height.bin'), { credentials: 'same-origin', signal: inst.load?.signal }).then(r => { if (!r.ok) throw Error('Unavailable'); return r.arrayBuffer(); }),
                ]);
                const heights = new Uint16Array(raw);
                if (heights.length !== meta.heightGrid * meta.heightGrid) throw Error('Unavailable');
                Object.assign(task, { meta, heights, ready: true });
            } catch (_) { task.failed = true; }
            task.busy = false;
            if (open) open.dirty = true;
        }
        function chartOf(view) {
            const known = chart.canvases[view];
            if (known) return known;
            const rect = NS.terminalChart.VIEWS[view], canvas = canvasOf(678, Math.round(678 * rect.h / rect.w));
            const pixels = NS.terminalChart.paint(chart.heights, chart.meta, rect, canvas.width, canvas.height);
            canvas.getContext('2d').putImageData(new ImageData(pixels, canvas.width, canvas.height), 0, 0);
            return chart.canvases[view] = canvas;
        }
        const world = (x, z) => { const at = NS.views.toWorld(x, z); return [at.x, at.z]; };
        const trace = (a, b, step = 8) => {
            const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
            return Array.from({ length: n + 1 }, (_, i) => world(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n));
        };
        let plan = null;
        function streets() {
            if (plan) return plan;
            const m = NS.map, x0 = m.xs[0], x1 = m.xs[m.xs.length - 1], z0 = m.zs[0], z1 = m.zs[m.zs.length - 1];
            plan = {
                streets: [...m.xs.map(x => trace([x, z0], [x, z1])), ...m.zs.map(z => trace([x0, z], [x1, z]))],
                tram: m.tram.flatMap((a, i) => trace(a, m.tram[(i + 1) % m.tram.length]).slice(0, -1)),
            };
            return plan;
        }
        function mapData() {
            const stand = open.stand();
            if (chart?.failed) return { state: navigator.onLine ? 'error' : 'offline' };
            if (!chart?.ready || !stand) return { state: 'loading' };
            const view = open.mapView;
            const places = view === 'sea'
                ? PLACES.map(([id, name]) => {
                    const at = id === 'harbour' ? stand.berths.harbour : stand.isles.find(i => i.id === id);
                    return at && { id, name: tr('sysworld.terminal.place_' + id, name), x: at.x, z: at.z };
                }).filter(Boolean)
                : NS.districts.map(([id, key, , x, z]) => { const [wx, wz] = world(x, z); return { id, name: tr(key, DISTRICT_NAMES[id] || id), x: wx, z: wz }; });
            const live = stand.live?.() || {};
            return { state: 'ready', view, viewRect: NS.terminalChart.VIEWS[view], chart: chartOf(view), places, ...streets(), people: live.people, trams: live.trams, boat: stand.berths[berth], here: stand.here };
        }

        function pageData(now) {
            const sources = snapshot?.sources || {}, online = navigator.onLine;
            if (open.page === 'overview') return D.overview(sources, open.remote.history, open.span, now, online);
            if (open.page === 'missions') return D.missions(sources, now, online);
            if (open.page === 'events') return D.events(open.remote.events, open.filter, online);
            if (open.page === 'services') return D.services(sources, online);
            return mapData();
        }

        // ---- drawing the open terminal ---------------------------------------------------------------------------
        // Numbers glide to their new values instead of jumping.
        function ease(data, step) {
            let moving = false;
            for (const key of ['cpu', 'ram', 'disk']) {
                const target = data[key];
                if (target === undefined) continue;
                const from = open.shown[key] ?? (inst.reducedMotion() ? target : 0);
                const next = inst.reducedMotion() || Math.abs(target - from) < .5 ? target : from + (target - from) * step;
                open.shown[key] = data[key] = next;
                if (next !== target) moving = true;
            }
            return moving;
        }
        function render(now) {
            const view = open, still = inst.reducedMotion(), wall = Date.now();
            const step = Math.min(1, Math.max(.02, (now - view.drawn) / 180 || .1));
            view.drawn = now; view.dirty = false;
            const data = pageData(wall);
            const moving = view.page === 'overview' && ease(data, step);
            const reveal = still ? 1 : Math.min(1, (now - view.since) / REVEAL);
            view.regions = P.draw(large.getContext('2d'), { page: view.page, now: wall, data }, {
                t: tr, locale: locale(), font: view.font, compact: view.compact, offset: view.offset, selected: view.selected,
                focus: view.focus, hover: view.hover, reveal, pulse: still ? 0 : .5 + .5 * Math.sin(now / 900), turn: still ? 0 : now / 2200,
            });
            view.moving = moving || reveal < 1;
            view.data = data;
            inst.city?.setScreenCanvas(view.id, large);
            buttons();
        }
        // The hidden buttons: the same places in the same order, rebuilt only when the set changes.
        function buttons() {
            const view = open, real = view.regions.filter(r => !r.pin);
            const signature = real.map(r => r.id).join('|');
            if (signature !== view.signature) {
                const held = view.node.contains(document.activeElement) ? document.activeElement.dataset?.id : null;
                const hadFocus = view.node.contains(document.activeElement);
                view.signature = signature;
                view.node.replaceChildren(...real.map(r => {
                    const b = document.createElement('button');
                    b.type = 'button'; b.className = 'sw-terminal-hit'; b.dataset.id = r.id;
                    return b;
                }));
                if (hadFocus) {
                    const again = [...view.node.children].find(b => b.dataset.id === held);
                    (again || view.node).focus({ preventScroll: true });
                    if (!again) view.focus = null;
                }
            }
            real.forEach((r, i) => {
                const b = view.node.children[i];
                if (b.getAttribute('aria-label') !== r.label) b.setAttribute('aria-label', r.label);
                if (r.on !== undefined) b.setAttribute('aria-pressed', String(r.on));
                const s = b.style;
                s.left = (r.x / P.WIDTH * 100) + '%'; s.top = (r.y / P.HEIGHT * 100) + '%';
                s.width = (r.w / P.WIDTH * 100) + '%'; s.height = (r.h / P.HEIGHT * 100) + '%';
            });
            const sentence = view.data.state && view.data.state !== 'ready' ? view.data.state : '';
            const title = tr('sysworld.terminal.page_' + view.page, view.page);
            const spoken = title + (sentence ? '. ' + NS.terminalKit.sentence(tr, sentence, view.page) : '');
            if (view.spoken !== spoken) { view.spoken = spoken; view.node.setAttribute('aria-label', tr('sysworld.terminal.name', 'Information terminal') + ': ' + spoken); }
        }

        // ---- what the taps do ------------------------------------------------------------------------------------
        function show(page) {
            if (!P.PAGES.includes(page) || page === open.page) return;
            Object.assign(open, { page, offset: 0, selected: null, since: performance.now(), shown: {}, dirty: true });
            prepare();
        }
        function prepare() {
            fetchFor(open.page);
            if (open.page === 'map') void loadChart();
        }
        function scroll(direction) {
            if (open.selected && open.page === 'services') return;
            const per = NS.terminalViews.perPage(open.page, open.compact), total = open.data?.items?.length || 0;
            if (!per) return;
            const next = NS.terminalViews.clampOffset(open.offset + direction * per, per, total);
            if (next !== open.offset) { open.offset = next; open.dirty = true; }
        }
        function leave() {
            inst.city?.leaveScreen();
            inst.city?.canvas?.focus({ preventScroll: true });
        }
        function travel(place) {
            const isle = PLACES.some(p => p[0] === place);
            inst.city?.leaveScreen();
            if (isle) inst.city?.goTo(place); else inst.city?.visit(place);
            inst.city?.canvas?.focus({ preventScroll: true });
        }
        function press(id) {
            const view = open;
            if (!view) return;
            const [kind, ...rest] = id.split(':'), value = rest.join(':');
            if (kind === 'close') { leave(); return; }
            if (kind === 'go') { travel(value); return; }
            if (kind === 'page') show(value);
            else if (kind === 'span') view.span = Number(value) * D.HOUR;
            else if (kind === 'filter') { view.filter = value; view.offset = 0; }
            else if (kind === 'prev' || kind === 'next') scroll(kind === 'prev' ? -1 : 1);
            else if (kind === 'item') { view.selected = value; view.hover = null; }
            else if (id === 'detail:close') { const was = view.selected; view.selected = null; view.focusAfter = 'item:' + was; }
            else if (kind === 'view') { view.mapView = value; view.selected = null; }
            else if (kind === 'sel') {
                const places = view.data?.places || [], at = Math.max(0, places.findIndex(p => p.id === view.selected));
                if (places.length) view.selected = places[(at + (value === 'prev' ? places.length - 1 : 1)) % places.length].id;
            } else if (id === 'retry') {
                NS.data.refresh();
                view.remote = {};
                if (chart?.failed) chart = null;
                prepare();
            }
            render(performance.now());
            if (view.focusAfter) {
                if (view.node.contains(document.activeElement)) [...view.node.children].find(b => b.dataset.id === view.focusAfter)?.focus({ preventScroll: true });
                view.focusAfter = null;
            }
        }
        const hit = event => {
            const box = open.node.getBoundingClientRect();
            const x = (event.clientX - box.left) / box.width * P.WIDTH, y = (event.clientY - box.top) / box.height * P.HEIGHT;
            for (let i = open.regions.length - 1; i >= 0; i--) {
                const r = open.regions[i];
                if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return r;
            }
            return null;
        };
        const listeners = {
            click(event) {
                // a key press on a button has no pointer position; a tap is judged by where it landed
                const id = event.detail === 0 ? event.target.dataset?.id : open.swiped ? null : hit(event)?.id;
                open.swiped = false;
                if (id) press(id);
            },
            pointerdown(event) { open.drag = { x: event.clientX, y: event.clientY }; open.swiped = false; },
            pointerup(event) {
                const from = open.drag;
                open.drag = null;
                if (!from) return;
                const dx = event.clientX - from.x, dy = event.clientY - from.y;
                if (Math.abs(dy) > 36 && Math.abs(dy) > Math.abs(dx) * 1.3) { open.swiped = true; scroll(dy < 0 ? 1 : -1); }
                else if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.3) {
                    open.swiped = true;
                    const at = P.PAGES.indexOf(open.page);
                    show(P.PAGES[(at + (dx < 0 ? 1 : P.PAGES.length - 1)) % P.PAGES.length]);
                }
            },
            pointercancel() { open.drag = null; },
            pointermove(event) {
                const id = event.pointerType === 'touch' ? null : hit(event)?.id || null;
                open.node.style.cursor = id ? 'pointer' : 'default';
                if (id !== open.hover) { open.hover = id; open.dirty = true; }
            },
            pointerleave() { if (open.hover) { open.hover = null; open.dirty = true; } },
            wheel(event) {
                event.preventDefault(); event.stopPropagation();
                open.wheel += event.deltaY * (event.deltaMode ? 30 : 1);
                if (Math.abs(open.wheel) >= 80) { scroll(Math.sign(open.wheel)); open.wheel = 0; }
            },
            focusin(event) {
                const id = event.target.dataset?.id && event.target.matches(':focus-visible') ? event.target.dataset.id : null;
                if (id !== open.focus) { open.focus = id; open.dirty = true; }
            },
            focusout() { if (open?.focus) { open.focus = null; open.dirty = true; } },
            keydown(event) {
                if (event.ctrlKey || event.metaKey || event.altKey) return;
                const list = [...open.node.children], at = list.indexOf(event.target);
                const key = event.key;
                if (key === 'Escape' || event.code === 'KeyE') { if (!event.repeat) { if (key === 'Escape' && open.selected && open.page === 'services') press('detail:close'); else leave(); } }
                else if (key === 'ArrowRight' || key === 'ArrowDown') list[at < 0 ? 0 : (at + 1) % list.length]?.focus({ preventScroll: true, focusVisible: true });
                else if (key === 'ArrowLeft' || key === 'ArrowUp') list[at <= 0 ? list.length - 1 : at - 1]?.focus({ preventScroll: true, focusVisible: true });
                else if (key === 'PageDown') scroll(1);
                else if (key === 'PageUp') scroll(-1);
                else if (key >= '1' && key <= String(P.PAGES.length)) show(P.PAGES[Number(key) - 1]);
                else return;
                event.preventDefault(); event.stopPropagation();
            },
        };

        function place(rect) {
            const host = inst.canvasHost, s = open.node.style;
            s.left = (host.offsetLeft + rect.left) + 'px'; s.top = (host.offsetTop + rect.top) + 'px';
            s.width = rect.width + 'px'; s.height = rect.height + 'px';
            const compact = rect.width < COMPACT_BELOW;
            if (compact !== open.compact) { open.compact = compact; open.offset = 0; open.dirty = true; }
        }
        function close() {
            if (!open) return;
            const view = open;
            open = null;
            view.abort.abort();
            for (const [type, listener] of Object.entries(listeners)) view.node.removeEventListener(type, listener);
            view.node.remove();
            const entry = idle.find(e => e.id === view.id);
            if (entry) paintIdle(entry, Date.now());
        }

        const unsubscribe = NS.data.subscribe(value => { snapshot = value; if (open) open.dirty = true; });
        idle.forEach(entry => paintIdle(entry, Date.now()));
        void document.fonts?.ready.then(() => { if (!disposed) idle.forEach(entry => { entry.at = 0; }); });

        return {
            open(id, rect) {
                const entry = idle.find(e => e.id === id);
                if (disposed || !entry) return;
                close();
                const node = document.createElement('div');
                node.className = 'sw-terminal';
                node.tabIndex = -1;
                node.setAttribute('role', 'group');
                node.setAttribute('data-sw-own-keys', '');
                open = {
                    id, node, page: entry.page, stand: () => entry.canvas.swStand, offset: 0, selected: null, filter: 'all', span: 6 * D.HOUR, mapView: 'sea',
                    regions: [], signature: '', shown: {}, remote: {}, abort: new AbortController(), compact: false, focus: null, hover: null,
                    since: performance.now(), drawn: 0, dirty: true, moving: false, wheel: 0, font: font(), data: {},
                };
                for (const [type, listener] of Object.entries(listeners)) node.addEventListener(type, listener, type === 'wheel' ? { passive: false } : undefined);
                inst.root.append(node);
                place(rect);
                prepare();
                render(performance.now());
                node.focus({ preventScroll: true });
            },
            resize(rect) { if (open) { place(rect); if (open.dirty) render(performance.now()); } },
            close,
            tick(now) {
                if (disposed) return;
                const wall = Date.now();
                if (wall - weatherAt > 8000 && idle.some(e => e.canvas.swStand?.near)) {
                    weatherAt = wall;
                    const found = inst.city?.stats?.().weather;
                    if (found) weather = { time: found.time, weather: found.weather };
                }
                // one quiet page per frame at most, each once a second while someone is near
                const due = idle.find(e => e.id !== open?.id && e.canvas.swStand?.near && wall - e.at >= 1000);
                if (due) paintIdle(due, wall);
                if (!open) return;
                fetchFor(open.page);
                const still = inst.reducedMotion(), since = now - open.drawn;
                const rhythm = still ? 1000 : open.page === 'map' ? 120 : open.data.state === 'loading' ? 50 : 90;
                if (open.dirty || (open.moving && since >= 30) || since >= rhythm) render(now);
            },
            dispose() {
                if (disposed) return;
                close();
                disposed = true;
                unsubscribe?.();
                if (inst.onVisit === trackBoat) inst.onVisit = onVisit;
                for (const entry of idle) entry.canvas.width = 0;
                large.width = 0;
                chart = null;
            },
        };
    };
})();
