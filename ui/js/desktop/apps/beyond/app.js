/* Beyond app: the desktop entry, one session per window, the header and the three views. DOM. */
(function (root) {
    'use strict';
    const BY = root.Beyond = root.Beyond || {};
    const core = BY.core;
    const el = core.el;
    const sessions = Object.create(null);

    function own(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function button(className, label, onClick) {
        const b = el('button', className, label);
        b.type = 'button';
        b.addEventListener('click', onClick);
        return b;
    }

    // A failed request as a fixed sentence; nothing of the server's message is shown.
    function errorText(T, res) {
        const status = res && typeof res.status === 'number' ? res.status : 0;
        const code = res && typeof res.code === 'string' ? res.code : '';
        if (status === 0) return T.t('desktop.beyond_error_network');
        if (code === 'busy' || status === 429) return T.t('desktop.beyond_error_busy');
        if (status === 401 || status === 403) return T.t('desktop.beyond_error_forbidden');
        if (status === 400 || status === 413 || status === 422) return T.t('desktop.beyond_error_request');
        return T.t('desktop.beyond_error_unknown');
    }

    // ---- Robinson ---------------------------------------------------------------
    function renderRobinson(session) {
        const T = session.T;
        const ctx = session.ctx;
        const meta = session.meta || {};
        const st = {
            runId: '', store: null, world: null, queue: null, status: 'idle', reason: '', busy: false,
            disposed: false, raf: 0, tempo: 1, note: '', seed: ''
        };

        const node = el('div', 'by-robinson');
        const toolbar = el('div', 'by-toolbar');
        const persona = el('select', 'by-select');
        persona.setAttribute('aria-label', T.t('desktop.beyond_robinson_persona'));
        const startStop = button('by-btn by-btn-primary', T.t('desktop.beyond_start'), function () {
            if (active()) stop(); else start();
        });
        const newIsland = button('by-btn', T.t('desktop.beyond_robinson_new_island'), start);
        const tempo = el('div', 'by-tempo');
        tempo.setAttribute('role', 'group');
        tempo.setAttribute('aria-label', T.t('desktop.beyond_tempo'));
        const tempoButtons = BY.TEMPOS.map(function (value) {
            const b = button('by-btn by-btn-ghost', value + '×', function () {
                st.tempo = value;
                if (st.queue) st.queue.setTempo(value);
                sync();
            });
            b.dataset.tempo = String(value);
            tempo.appendChild(b);
            return b;
        });
        const seedLabel = el('span', 'by-seed');
        const status = el('span', 'by-run-status');
        status.setAttribute('role', 'status');
        toolbar.appendChild(persona);
        toolbar.appendChild(startStop);
        toolbar.appendChild(tempo);
        toolbar.appendChild(newIsland);
        toolbar.appendChild(seedLabel);
        toolbar.appendChild(status);
        node.appendChild(toolbar);

        const main = el('div', 'by-robin-main');
        const stage = el('div', 'by-robin-stage');
        const hud = BY.robinsonLog.createHud(session);
        const wrap = el('div', 'by-canvas-wrap');
        const canvas = el('canvas', 'by-canvas');
        wrap.appendChild(canvas);
        const caption = el('div', 'by-caption');
        wrap.appendChild(caption);
        const idle = el('p', 'by-hint by-idle', T.t('desktop.beyond_robinson_idle'));
        wrap.appendChild(idle);
        stage.appendChild(hud.node);
        stage.appendChild(wrap);
        main.appendChild(stage);
        const log = BY.robinsonLog.createLog(session);
        main.appendChild(log.node);
        node.appendChild(main);
        const note = el('p', 'by-hint');
        node.appendChild(note);

        const renderer = BY.robinsonRender.create(canvas);
        log.setTools(meta.tools);
        const none = el('option', '', T.t('desktop.beyond_robinson_persona_random'));
        none.value = '';
        persona.appendChild(none);
        core.asArray(meta.personas).forEach(function (p) {
            if (!core.isObj(p) || typeof p.id !== 'string') return;
            const option = el('option', '', core.plain(p.name, 40));
            option.value = p.id;
            persona.appendChild(option);
        });

        function active() {
            return !!(st.store && st.store.isActive());
        }

        function visible() {
            const doc = root.document;
            if (doc && doc.visibilityState === 'hidden') return false;
            return typeof ctx.isActive !== 'function' || ctx.isActive();
        }

        function frame(now) {
            st.raf = 0;
            if (st.disposed || !st.world || !st.queue) return;
            if (visible()) {
                st.queue.update(now);
                renderer.draw(now, st.queue.anim);
                hud.update(st.world);
                const tool = st.queue.tool();
                caption.textContent = tool ? T.pick('desktop.beyond_tool_', tool) : (active() ? T.t('desktop.beyond_robinson_waiting') : '');
            }
            st.raf = root.requestAnimationFrame(frame);
        }

        function startLoop() {
            if (!st.raf && st.world) st.raf = root.requestAnimationFrame(frame);
        }

        function sync() {
            const canStart = !active() && !st.busy && meta.available !== false && meta.readonly !== true;
            startStop.textContent = active() ? T.t('desktop.beyond_stop') : T.t('desktop.beyond_start');
            startStop.disabled = active() ? false : !canStart;
            newIsland.disabled = !canStart;
            persona.disabled = active();
            tempoButtons.forEach(function (b) {
                const on = Number(b.dataset.tempo) === st.tempo;
                b.classList.toggle('is-selected', on);
                b.setAttribute('aria-pressed', on ? 'true' : 'false');
            });
            const statusText = T.pick('desktop.beyond_status_', st.status);
            // Robinson counts steps where the Stuhkreis counts turns: its own reason wins, the shared one is the fallback.
            const reasonText = st.status === 'finished' || st.status === 'failed' || st.status === 'stopped'
                ? (T.pick('desktop.beyond_robinson_reason_', st.reason) || T.pick('desktop.beyond_reason_', st.reason)) : '';
            status.textContent = [statusText, reasonText].filter(Boolean).join(' · ');
            seedLabel.textContent = st.seed === '' ? '' : T.t('desktop.beyond_robinson_seed') + ': ' + st.seed;
            note.textContent = st.note;
            idle.hidden = !!st.world;
            // The HUD belongs to an island: without one it would show start values that are not there.
            hud.node.hidden = !st.world;
        }

        function resetView() {
            st.world = null;
            st.queue = null;
            st.seed = '';
            renderer.setWorld(null);
            log.rebuild([]);
            caption.textContent = '';
        }

        function buildWorld(snapshot) {
            st.world = BY.robinsonWorld.create(snapshot);
            st.queue = BY.robinsonAnim.create(st.world);
            st.queue.setTempo(st.tempo);
            st.seed = String(snapshot && snapshot.seed !== undefined ? snapshot.seed : st.world.seed);
            renderer.setWorld(st.world);
            log.setPlaces(st.world.places);
            hud.update(st.world);
            startLoop();
        }

        const handlers = {
            onEvent: function (ev) {
                const data = core.isObj(ev.data) ? ev.data : {};
                log.addEvent(ev);
                if (ev.type === 'snapshot' && data.seed !== undefined) st.seed = String(data.seed);
                if (ev.type === 'action' && st.world && st.queue) st.queue.push(ev);
            },
            onStatus: function (status2, reason) {
                st.status = status2;
                st.reason = reason;
                sync();
            },
            onRebuild: function (snapshot, events) {
                // The snapshot is the island and already contains these events: the log is rebuilt without animation.
                st.world = null;
                st.queue = null;
                log.rebuild(events);
                if (core.isObj(snapshot)) buildWorld(snapshot);
                sync();
            },
            onError: function (code) {
                st.status = 'failed';
                st.reason = '';
                st.note = errorText(T, { status: 0, code: code });
                sync();
            }
        };

        function start() {
            if (active() || st.busy) return;
            st.busy = true;
            st.note = '';
            sync();
            const body = { locale: T.locale() };
            if (persona.value) body.persona = persona.value;
            BY.net.startRobinson(ctx, body).then(function (res) {
                st.busy = false;
                if (st.disposed) return;
                if (!res.ok || !core.isObj(res.value) || typeof res.value.run_id !== 'string') {
                    st.note = session.errorText(res);
                    sync();
                    return;
                }
                resetView();
                st.runId = res.value.run_id;
                st.status = 'starting';
                st.reason = '';
                st.store = BY.store.create(ctx, handlers);
                st.store.attach(st.runId);
                sync();
            });
        }

        function stop() {
            if (!st.store) return;
            st.store.stop().then(function (res) {
                if (st.disposed || res.ok) return;
                st.note = session.errorText(res);
                sync();
            });
        }

        let observer = null;
        if (typeof root.ResizeObserver === 'function') {
            observer = new root.ResizeObserver(function () {
                renderer.resize();
            });
            observer.observe(wrap);
        }
        const onVisibility = function () {
            if (visible()) startLoop();
        };
        if (root.document && typeof root.document.addEventListener === 'function') {
            root.document.addEventListener('visibilitychange', onVisibility);
        }
        sync();

        return {
            node: node,
            stop: stop,
            dispose: function () {
                st.disposed = true;
                if (st.raf) root.cancelAnimationFrame(st.raf);
                st.raf = 0;
                if (observer) observer.disconnect();
                if (root.document && typeof root.document.removeEventListener === 'function') {
                    root.document.removeEventListener('visibilitychange', onVisibility);
                }
                if (st.store) {
                    const running = st.store.isActive();
                    const id = st.runId;
                    st.store.close();
                    if (running && id) BY.net.stop(ctx, id);
                }
            }
        };
    }

    // ---- session ----------------------------------------------------------------
    function dispose(windowId) {
        const key = String(windowId);
        if (!own(sessions, key)) return;
        const session = sessions[key];
        delete sessions[key];
        session.disposed = true;
        if (session.view) {
            try {
                session.view.dispose();
            } catch (err) {
                // A view that fails to clean up must not keep the window open.
            }
            session.view = null;
        }
        if (session.root.parentNode) session.root.parentNode.removeChild(session.root);
    }

    function render(host, windowId, shell) {
        const key = String(windowId);
        dispose(key);
        core.clear(host);
        const ctx = shell || {};
        const T = BY.i18n.make(ctx);
        const rootEl = el('div', 'by-app');
        rootEl.dataset.view = 'boot';
        host.appendChild(rootEl);
        const header = el('header', 'by-header');
        const back = button('by-btn by-btn-ghost', T.t('desktop.beyond_back'), function () {
            session.go('home');
        });
        const title = el('div', 'by-title', T.t('desktop.beyond_title'));
        header.appendChild(back);
        header.appendChild(title);
        const body = el('div', 'by-body');
        rootEl.appendChild(header);
        rootEl.appendChild(body);

        const session = {
            windowId: key, ctx: ctx, T: T, root: rootEl, meta: null, models: null, view: null, viewName: '', disposed: false,
            errorText: function (res) {
                return errorText(T, res);
            },
            refreshMeta: function () {
                return BY.net.meta(ctx, T.locale()).then(function (res) {
                    if (session.disposed) return res;
                    if (res.ok && core.isObj(res.value)) session.meta = res.value;
                    else if (!session.meta) session.meta = { available: false, reason: '', topics: [], personas: [], tools: [], limits: {} };
                    // The view shows the facts of the meta it was rendered with; a new one has to reach it.
                    if (session.view && typeof session.view.refresh === 'function') session.view.refresh();
                    return res;
                });
            },
            go: function (name) {
                if (session.disposed) return;
                if (session.view) {
                    try {
                        session.view.dispose();
                    } catch (err) {
                        // Switching views must always work.
                    }
                    session.view = null;
                }
                core.clear(body);
                session.viewName = name;
                rootEl.dataset.view = name;
                back.hidden = name === 'home';
                if (name === 'stuhkreis') session.view = BY.stuhkreis.render(session);
                else if (name === 'robinson') session.view = renderRobinson(session);
                else session.view = BY.home.render(session);
                body.appendChild(session.view.node);
            }
        };
        sessions[key] = session;

        // Closing the window stops a running experiment, so that no costs run on unattended.
        if (typeof ctx.setWindowBeforeClose === 'function') {
            ctx.setWindowBeforeClose(key, function () {
                if (session.view && typeof session.view.stop === 'function') session.view.stop();
                return true;
            });
        }
        body.appendChild(el('p', 'by-hint', T.t('desktop.beyond_loading')));
        BY.art.load();
        session.refreshMeta().then(function () {
            if (session.disposed) return;
            session.go('home');
        });
    }

    root.BeyondApp = { render: render, dispose: dispose };
})(typeof window !== 'undefined' ? window : globalThis);
