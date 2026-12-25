/* Beyond app: the desktop entry, one session per window, the header and experiment views. DOM. */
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
        if (code === 'unknown_run' || code === 'run_ended') return T.t('desktop.beyond_run_expired');
        if (code === 'daily_limit' || code === 'budget' || code === 'no_model') return T.pick('desktop.beyond_unavailable_', code);
        if (code === 'busy' || status === 429) return T.t('desktop.beyond_error_busy');
        if (status === 401 || status === 403) return T.t('desktop.beyond_error_forbidden');
        if (status === 400 || status === 413 || status === 422) return T.t('desktop.beyond_error_request');
        return T.t('desktop.beyond_error_unknown');
    }

    // ---- Robinson ---------------------------------------------------------------
    const THOUGHT_MS = 5000;
    const THOUGHT_MAX = 160;
    const WHEEL_SCALE = 300;
    // How many steps the button adds to a Robinson run.
    const REFILL_STEPS = 500;

    function renderRobinson(session) {
        const T = session.T;
        const ctx = session.ctx;
        let meta = session.meta || {};
        const st = {
            runId: '', store: null, world: null, queue: null, status: 'idle', reason: '', busy: false,
            disposed: false, raf: 0, tempo: 1, note: '', seed: '', thoughtUntil: 0,
            steps: 0, budget: 0, zoomed: false, lastAgent: null, drainAudio: false, pausedAt: 0, elapsedPause: 0
        };

        const node = el('div', 'by-robinson');
        const sound = BY.sceneSound.create();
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
        const seedLabel = el('span', 'by-seed by-map-seed');
        const status = el('span', 'by-run-status');
        status.setAttribute('role', 'status');
        toolbar.appendChild(persona);
        toolbar.appendChild(startStop);
        toolbar.appendChild(tempo);
        toolbar.appendChild(newIsland);
        toolbar.appendChild(seedLabel);
        toolbar.appendChild(status);
        toolbar.appendChild(BY.cinema.mixer(sound, T));
        node.appendChild(toolbar);

        const main = el('div', 'by-robin-main');
        const stage = el('div', 'by-robin-stage');
        const hud = BY.robinsonLog.createHud(session, { onRefill: refill });
        const wrap = el('div', 'by-canvas-wrap');
        const canvas = el('canvas', 'by-canvas');
        wrap.appendChild(canvas);
        // The thought bubble above the figure and the name of what the pointer is over; both never take a pointer event.
        const thought = el('div', 'by-thought');
        thought.hidden = true;
        wrap.appendChild(thought);
        const tip = el('div', 'by-tip');
        tip.hidden = true;
        wrap.appendChild(tip);
        const caption = el('div', 'by-caption');
        wrap.appendChild(caption);
        const idle = el('p', 'by-hint by-idle', T.t('desktop.beyond_robinson_idle'));
        const cover = el('div', 'by-cover');
        cover.append(el('h2', '', T.t('desktop.beyond_home_robinson_title')), idle);
        wrap.appendChild(cover);
        const camera = el('div', 'by-camera');
        function mapButton(symbol, key, handler) {
            const control = button('by-camera-button', symbol, handler);
            control.title = T.t(key);
            control.setAttribute('aria-label', control.title);
            camera.appendChild(control);
            return control;
        }
        function zoom(factor) {
            renderer.zoomAt(canvas.clientWidth / 2, canvas.clientHeight / 2, factor);
            syncZoom();
        }
        const minus = mapButton('−', 'desktop.beyond_zoom_out', function () { zoom(1 / 1.4); });
        const overview = mapButton('1×', 'desktop.beyond_zoom_reset', resetCamera);
        const plus = mapButton('+', 'desktop.beyond_zoom_in', function () { zoom(1.4); });
        mapButton('◎', 'desktop.beyond_zoom_agent', function () { focusTile(); });
        wrap.appendChild(camera);
        function syncZoom() {
            const level = renderer.state.zoom;
            minus.disabled = level <= BY.robinsonRender.MIN_ZOOM;
            plus.disabled = level >= BY.robinsonRender.MAX_ZOOM;
            overview.textContent = Number(level.toFixed(1)) + '×';
            if (st.pausedAt) startLoop();
        }
        function resetCamera() {
            renderer.resetView();
            syncZoom();
        }
        function focusTile(x, y) {
            st.zoomed = true;
            renderer.setZoom(BY.robinsonRender.MAX_ZOOM);
            renderer.centerOnAgent(x, y);
            syncZoom();
        }
        stage.appendChild(hud.node);
        stage.appendChild(wrap);
        const mapHint = el('p', 'by-hint by-map-hint', T.t('desktop.beyond_robinson_map_hint'));
        stage.appendChild(mapHint);
        main.appendChild(stage);
        const log = BY.robinsonLog.createLog(session, focusTile);
        main.appendChild(log.node);
        node.appendChild(main);
        const note = el('p', 'by-hint');
        note.setAttribute('role', 'status');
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

        // The steps of the run for the HUD: how many it has taken, how many it may take and whether
        // they can be filled up.
        function runInfo() {
            if (!st.runId) return null;
            return {
                steps: st.steps,
                budget: st.budget,
                canRefill: !st.busy && !st.pausedAt && st.status !== 'stopping' && !session.unavailable() &&
                    (active() || (st.status === 'finished' && st.reason === 'limit'))
            };
        }

        // refill asks the server for more steps. A run that ran out of them goes on where it stopped.
        function refill() {
            if (st.busy || !st.runId || !st.store) return;
            if (!(active() || (st.status === 'finished' && st.reason === 'limit'))) return;
            st.busy = true;
            st.note = '';
            sync();
            const id = st.runId;
            BY.net.addSteps(ctx, id, REFILL_STEPS).then(function (res) {
                st.busy = false;
                if (st.disposed) {
                    if (res.ok && res.value?.resumed) BY.net.stop(ctx, id);
                    return;
                }
                if (!res.ok || !core.isObj(res.value)) {
                    st.note = session.errorText(res);
                    sync();
                    return;
                }
                st.budget = Number(res.value.steps) || st.budget;
                st.note = T.t('desktop.beyond_robinson_refill_done');
                // The run went on: the poll starts again.
                if (res.value.resumed === true && st.store) {
                    st.drainAudio = false;
                    sound.start('robinson');
                    st.store.resume();
                }
                sync();
            });
        }

        function visible() {
            const doc = root.document;
            if (doc && doc.visibilityState === 'hidden') return false;
            return typeof ctx.isActive !== 'function' || ctx.isActive();
        }

        function islandEffect(fx) {
            if (!visible()) return;
            if (fx.kind === 'walk') {
                const tile = fx.to;
                const map = BY.robinsonWorld;
                const wet = tile && map.terrainAt(st.world, tile.x, tile.y) <= map.TERRAIN.SHALLOW;
                sound.cue(wet ? 'splash' : 'step');
            } else if (fx.kind === 'forage' || fx.kind === 'pick_up') {
                sound.cue('rustle');
            } else if (fx.kind === 'extinguish') {
                sound.cue('splash');
            } else if (fx.kind === 'dig' || fx.kind === 'craft' || fx.kind === 'fire') {
                sound.cue(fx.kind);
            }
        }

        function updatePanels() {
            st.lastAgent = st.world.agent;
            hud.update(st.world, runInfo());
            log.update(st.world);
        }

        function frame(now) {
            st.raf = 0;
            if (st.disposed || !st.world || !st.queue) return;
            now = (st.pausedAt || now) - st.elapsedPause;
            // The bubble runs out even when the window is in the background.
            if (st.thoughtUntil && now >= st.thoughtUntil) hideThought();
            const showing = visible();
            if (showing) {
                if (!st.pausedAt) st.queue.update(now);
                renderer.draw(now, st.queue.anim);
                if (st.world.agent !== st.lastAgent) updatePanels();
                const tool = st.queue.tool();
                const label = tool ? T.pick('desktop.beyond_tool_', tool) : (active() ? T.t('desktop.beyond_robinson_waiting') : '');
                if (caption.textContent !== label) caption.textContent = label;
                if (st.thoughtUntil) placeThought();
                if (pointer.inside && !pointer.drag) updateTip();
            }
            if (st.drainAudio && (!showing || !st.queue.busy())) {
                sound.stop();
                st.drainAudio = false;
            }
            if (!st.pausedAt) st.raf = root.requestAnimationFrame(frame);
        }

        function startLoop() {
            if (!st.raf && st.world) st.raf = root.requestAnimationFrame(frame);
        }

        function sync() {
            const canStart = !active() && !st.busy && meta.available !== false && meta.readonly !== true;
            startStop.textContent = active() ? T.t('desktop.beyond_stop') : T.t('desktop.beyond_start');
            startStop.disabled = active() ? st.status === 'stopping' : !canStart;
            newIsland.disabled = !canStart;
            newIsland.hidden = !st.world || active();
            persona.disabled = active() || st.busy;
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
            note.textContent = st.note || (!active() ? session.unavailable() : '');
            status.dataset.status = st.status;
            cover.hidden = idle.hidden = !!st.world;
            camera.hidden = mapHint.hidden = !st.world;
            node.classList.toggle('is-idle', !st.world);
            // The HUD belongs to an island: without one it would show start values that are not there.
            hud.node.hidden = !st.world;
            if (st.world) updatePanels();
        }

        function resetView() {
            st.world = null;
            st.queue = null;
            st.seed = '';
            st.zoomed = false;
            st.elapsedPause = st.pausedAt = 0;
            st.steps = 0;
            st.budget = 0;
            renderer.setWorld(null);
            log.rebuild([]);
            log.update(null);
            caption.textContent = '';
            hideThought();
            hideTip();
        }

        // ---- the map: the thought bubble, the tooltip, zoom and pan ----
        const pointer = { x: 0, y: 0, inside: false, drag: null };

        function nowMs() {
            return root.performance && typeof root.performance.now === 'function' ? root.performance.now() : Date.now();
        }

        // The thought in the bubble: model text, cleaned and cut so that the bubble does not cover the island.
        function thoughtText(raw) {
            const full = core.plain(raw);
            if (!full) return '';
            const short = core.plain(raw, THOUGHT_MAX);
            return short === full ? short : short + '…';
        }

        function hideThought() {
            st.thoughtUntil = 0;
            thought.hidden = true;
        }

        // The bubble sits above the head of the figure and follows it; without room above it goes under the feet.
        function placeThought() {
            const anchor = st.queue ? renderer.agentAnchor(st.queue.anim) : null;
            const w = canvas.clientWidth;
            const h = canvas.clientHeight;
            if (!anchor || anchor.x < -6 || anchor.x > w + 6 || anchor.base < -6 || anchor.top > h + 6) {
                // The figure is outside the canvas: there is nothing to point at.
                thought.hidden = true;
                return;
            }
            thought.hidden = false;
            const bw = thought.offsetWidth;
            const bh = thought.offsetHeight;
            const margin = 6;
            const gap = 10;
            let below = false;
            let top = anchor.top - bh - gap;
            if (top < margin) {
                below = true;
                top = anchor.base + gap;
            }
            top = core.clamp(top, margin, Math.max(margin, h - margin - bh));
            const left = core.clamp(anchor.x - bw / 2, margin, Math.max(margin, w - margin - bw));
            thought.style.transform = 'translate(' + Math.round(left) + 'px,' + Math.round(top) + 'px)';
            thought.style.setProperty('--by-tail', Math.round(core.clamp(anchor.x - left, 16, Math.max(16, bw - 16))) + 'px');
            thought.classList.toggle('is-below', below);
        }

        // showThought puts the latest thought over the figure for five seconds.
        function showThought(raw) {
            const text = thoughtText(raw);
            if (!text) return;
            thought.textContent = text;
            st.thoughtUntil = (st.pausedAt || nowMs()) - st.elapsedPause + THOUGHT_MS;
            placeThought();
        }

        function lastThought(events) {
            let text = '';
            core.asArray(events).forEach(function (ev) {
                if (core.isObj(ev) && ev.type === 'thought' && core.isObj(ev.data) && typeof ev.data.text === 'string') text = ev.data.text;
            });
            return text;
        }

        // What a thing on the map is called; '' when the pointer is over nothing.
        function tipText(hit) {
            if (!hit) return '';
            if (hit.kind === 'object') return T.pick('desktop.beyond_obj_', hit.name);
            if (hit.kind === 'structure') return T.pick('desktop.beyond_build_', hit.name);
            if (hit.kind === 'deco') return T.pick('desktop.beyond_deco_', hit.name);
            if (hit.kind === 'fire') return T.t('desktop.beyond_fire_tile');
            if (hit.kind === 'shark') return T.t('desktop.beyond_robinson_shark');
            const persona = st.world && core.isObj(st.world.persona) ? core.plain(st.world.persona.name, 40) : '';
            return persona || T.t('desktop.beyond_robinson_agent');
        }

        function hideTip() {
            tip.hidden = true;
        }

        function updateTip() {
            if (!st.world || !st.queue || !pointer.inside || pointer.drag) {
                hideTip();
                return;
            }
            const text = tipText(renderer.pick(pointer.x, pointer.y, st.queue.anim));
            if (!text) {
                hideTip();
                return;
            }
            if (tip.textContent !== text) tip.textContent = text;
            tip.hidden = false;
            // Next to the pointer, inside the canvas.
            const w = canvas.clientWidth;
            const h = canvas.clientHeight;
            const tw = tip.offsetWidth;
            const th = tip.offsetHeight;
            let x = pointer.x + 14;
            let y = pointer.y + 18;
            if (x + tw > w - 6) x = pointer.x - tw - 14;
            if (y + th > h - 6) y = pointer.y - th - 14;
            x = core.clamp(x, 6, Math.max(6, w - tw - 6));
            y = core.clamp(y, 6, Math.max(6, h - th - 6));
            tip.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
        }

        function localPoint(ev) {
            const box = canvas.getBoundingClientRect();
            return { x: ev.clientX - box.left, y: ev.clientY - box.top };
        }

        // The wheel zooms about the pointer; the page must not scroll under it.
        const onWheel = function (ev) {
            if (!st.world) return;
            ev.preventDefault();
            let dy = Number(ev.deltaY) || 0;
            if (ev.deltaMode === 1) dy *= 16;
            else if (ev.deltaMode === 2) dy *= 400;
            const p = localPoint(ev);
            renderer.zoomAt(p.x, p.y, core.clamp(Math.exp(-dy / WHEEL_SCALE), 0.5, 2));
            syncZoom();
        };

        const onPointerDown = function (ev) {
            if (!st.world || ev.button !== 0 || pointer.drag || camera.contains(ev.target)) return;
            pointer.drag = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
            wrap.classList.add('is-dragging');
            if (typeof wrap.setPointerCapture === 'function') {
                try {
                    wrap.setPointerCapture(ev.pointerId);
                } catch (err) {
                    // The drag works without the capture.
                }
            }
            hideTip();
        };

        const onPointerMove = function (ev) {
            const p = localPoint(ev);
            pointer.x = p.x;
            pointer.y = p.y;
            pointer.inside = !camera.contains(ev.target);
            if (pointer.drag && ev.pointerId === pointer.drag.id) {
                renderer.panBy(ev.clientX - pointer.drag.x, ev.clientY - pointer.drag.y);
                if (st.pausedAt) startLoop();
                pointer.drag.x = ev.clientX;
                pointer.drag.y = ev.clientY;
                return;
            }
            updateTip();
        };

        const onPointerUp = function (ev) {
            if (!pointer.drag || ev.pointerId !== pointer.drag.id) return;
            pointer.drag = null;
            wrap.classList.remove('is-dragging');
            if (typeof wrap.releasePointerCapture === 'function') {
                try {
                    wrap.releasePointerCapture(ev.pointerId);
                } catch (err) {
                    // Nothing to release.
                }
            }
            updateTip();
        };

        const onPointerLeave = function () {
            pointer.inside = false;
            if (!pointer.drag) hideTip();
        };

        const onDoubleClick = function (ev) {
            if (!st.world || camera.contains(ev.target)) return;
            resetCamera();
            updateTip();
        };

        wrap.addEventListener('wheel', onWheel, { passive: false });
        wrap.addEventListener('pointerdown', onPointerDown);
        wrap.addEventListener('pointermove', onPointerMove);
        wrap.addEventListener('pointerup', onPointerUp);
        wrap.addEventListener('pointercancel', onPointerUp);
        wrap.addEventListener('pointerleave', onPointerLeave);
        wrap.addEventListener('dblclick', onDoubleClick);

        function buildWorld(snapshot) {
            st.world = BY.robinsonWorld.create(snapshot);
            st.queue = BY.robinsonAnim.create(st.world, islandEffect);
            st.queue.setTempo(st.tempo);
            st.seed = String(snapshot && snapshot.seed !== undefined ? snapshot.seed : st.world.seed);
            renderer.setWorld(st.world);
            log.setPlaces(st.world.places);
            // The steps of the run travel in the snapshot of the server.
            if (snapshot && Number.isFinite(Number(snapshot.steps))) st.steps = Number(snapshot.steps);
            if (snapshot && Number.isFinite(Number(snapshot.budget))) st.budget = Number(snapshot.budget);
            updatePanels();
            syncZoom();
            startLoop();
        }

        const handlers = {
            onPause: function (paused) {
                if (paused) st.pausedAt = nowMs();
                else {
                    st.elapsedPause += nowMs() - st.pausedAt;
                    st.pausedAt = 0;
                }
                sound.setEnabled(!paused && active());
                startLoop();
            },
            onEvent: function (ev) {
                const data = core.isObj(ev.data) ? ev.data : {};
                log.addEvent(ev);
                if (ev.type === 'snapshot' && data.seed !== undefined) st.seed = String(data.seed);
                if (ev.type === 'thought') showThought(data.text);
                if (ev.type !== 'action') return;
                if (Number.isFinite(Number(data.steps))) st.steps = Number(data.steps);
                if (Number.isFinite(Number(data.budget))) st.budget = Number(data.budget);
                if (st.world && st.queue) st.queue.push(ev);
                // The first step of the agent brings the map to the closest zoom and keeps him in the middle.
                if (!st.zoomed) focusTile();
            },
            onStatus: function (status2, reason) {
                st.status = status2;
                st.reason = reason;
                // A final poll may still have queued the last few animations.
                st.drainAudio = status2 === 'finished' && visible() && !!st.queue?.busy();
                if (BY.store.TERMINAL[status2] && !st.drainAudio) sound.stop();
                if (BY.store.TERMINAL[status2]) {
                    session.refreshMeta().then(() => {
                        if (!st.disposed) {
                            meta = session.meta;
                            sync();
                        }
                    });
                }
                sync();
            },
            onRebuild: function (snapshot, events) {
                // The snapshot is the island and already contains these events: the log is rebuilt without animation.
                st.world = null;
                st.queue = null;
                log.rebuild(events);
                if (core.isObj(snapshot)) buildWorld(snapshot);
                if (st.pausedAt && snapshot?.persona?.id) persona.value = snapshot.persona.id;
                // The island is whole again: its last thought is the one the figure is thinking.
                if (st.world) showThought(lastThought(events));
                sync();
            },
            onError: function (res) {
                sound.stop();
                st.status = 'failed';
                st.reason = '';
                st.note = session.errorText(res);
                sync();
            }
        };

        function start() {
            if (active() || st.busy) return;
            st.drainAudio = false;
            sound.setEnabled(true);
            sound.start('robinson');
            st.busy = true;
            st.note = '';
            sync();
            const body = { locale: T.locale() };
            if (persona.value) body.persona = persona.value;
            BY.net.startRobinson(ctx, body).then(function (res) {
                st.busy = false;
                if (st.disposed) {
                    if (res.ok && res.value?.run_id) BY.net.stop(ctx, res.value.run_id);
                    return;
                }
                if (!res.ok || !core.isObj(res.value) || typeof res.value.run_id !== 'string') {
                    sound.stop();
                    st.note = session.errorText(res);
                    sync();
                    return;
                }
                resetView();
                st.runId = res.value.run_id;
                st.status = 'starting';
                st.reason = '';
                st.store?.close();
                st.store = BY.store.create(session, handlers);
                st.store.attach(st.runId);
                sync();
            });
        }

        function stop() {
            if (!st.store) return;
            sound.stop();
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
                startLoop();
            });
            observer.observe(wrap);
        }
        const onVisibility = function () {
            if (visible()) startLoop();
            else if (st.drainAudio) sound.stop();
        };
        if (root.document && typeof root.document.addEventListener === 'function') {
            root.document.addEventListener('visibilitychange', onVisibility);
        }
        if (session.bookmark) {
            st.runId = session.bookmark.id;
            sound.setEnabled(false);
            sound.start('robinson');
            st.store = BY.store.create(session, handlers);
            st.store.attach(st.runId, session.bookmark);
            BY.art.load().then(() => { if (!st.disposed) startLoop(); });
        }
        sync();

        return {
            node: node,
            stop: stop,
            dispose: function () {
                st.disposed = true;
                sound.dispose();
                if (st.raf) root.cancelAnimationFrame(st.raf);
                st.raf = 0;
                if (observer) observer.disconnect();
                wrap.removeEventListener('wheel', onWheel);
                wrap.removeEventListener('pointerdown', onPointerDown);
                wrap.removeEventListener('pointermove', onPointerMove);
                wrap.removeEventListener('pointerup', onPointerUp);
                wrap.removeEventListener('pointercancel', onPointerUp);
                wrap.removeEventListener('pointerleave', onPointerLeave);
                wrap.removeEventListener('dblclick', onDoubleClick);
                renderer.destroy();
                if (root.document && typeof root.document.removeEventListener === 'function') {
                    root.document.removeEventListener('visibilitychange', onVisibility);
                }
                st.store?.close();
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
        const info = el('span', 'by-connection');
        info.setAttribute('role', 'status');
        const pause = button('by-btn by-pause', '', () => session.run?.toggle());
        pause.hidden = back.hidden = true;
        header.append(back, title, info, pause);
        const body = el('div', 'by-body');
        rootEl.appendChild(header);
        rootEl.appendChild(body);

        const session = {
            windowId: key, ctx: ctx, T: T, root: rootEl, meta: null, view: null, viewName: '', disposed: false,
            metaRequest: 0, metaError: '', run: null, bookmark: null,
            deadline: function (until) {
                const time = new Date(until).toLocaleString(T.locale(), { dateStyle: 'short', timeStyle: 'short' });
                return T.t('desktop.beyond_paused_until', { time });
            },
            updateRun: function (run) {
                if (session.disposed) return;
                session.run = run;
                const s = run?.state;
                pause.hidden = !s || (!s.active && !s.playing) || s.status === 'stopping';
                pause.disabled = !!(s?.pending || s?.restoring);
                const paused = !!s?.paused;
                pause.classList.toggle('is-paused', paused);
                const label = T.t(paused ? 'desktop.beyond_resume' : 'desktop.beyond_pause');
                if (pause.textContent !== label) pause.textContent = label;
                const hint = s?.reconnecting ? T.t('desktop.beyond_reconnecting') : s?.error ||
                    (paused && s.until ? session.deadline(s.until) : '');
                if (info.textContent !== hint) info.textContent = hint;
            },
            errorText: function (res) {
                return errorText(T, res);
            },
            unavailable: function () {
                if (session.meta?.readonly) return T.t('desktop.beyond_readonly_hint');
                return session.metaError || T.pick('desktop.beyond_unavailable_', session.meta?.reason);
            },
            refreshMeta: function () {
                const request = ++session.metaRequest;
                return BY.net.meta(ctx, T.locale()).then(function (res) {
                    if (session.disposed || request !== session.metaRequest) return res;
                    session.metaError = res.ok && core.isObj(res.value) ? '' : session.errorText(res);
                    if (res.ok && core.isObj(res.value)) session.meta = res.value;
                    else if (!session.meta) session.meta = { available: false, reason: '', topics: [], personas: [], tools: [], limits: {} };
                    // The view shows the facts of the meta it was rendered with; a new one has to reach it.
                    if (session.view && typeof session.view.refresh === 'function') session.view.refresh();
                    return res;
                });
            },
            go: function (name, bookmark) {
                if (session.disposed) return;
                const prior = session.viewName;
                if (prior === 'home') session.homeScroll = body.scrollTop;
                if (session.view) {
                    try {
                        session.view.dispose();
                    } catch (err) {
                        // Switching views must always work.
                    }
                    session.view = null;
                }
                core.clear(body);
                body.scrollTop = 0;
                session.updateRun(null);
                session.bookmark = bookmark || null;
                session.viewName = name;
                rootEl.dataset.view = name;
                header.hidden = back.hidden = name === 'home';
                title.textContent = name === 'home' ? T.t('desktop.beyond_title') : T.pick('desktop.beyond_home_', name + '_title');
                if (name === 'stuhkreis') session.view = BY.stuhkreis.render(session);
                else if (name === 'robinson') session.view = renderRobinson(session);
                else if (name === 'incognito' || name === 'oracle') session.view = BY.episode.render(session, name);
                else session.view = BY.home.render(session);
                body.appendChild(session.view.node);
                if (name === 'home' && prior && prior !== 'home') {
                    session.refreshMeta();
                    body.scrollTop = session.homeScroll || 0;
                    const parked = body.querySelector('.by-reopen');
                    const target = parked || body.querySelector('.by-poster-' + prior + ' .by-btn');
                    target?.focus({ preventScroll: true });
                    if (target && !parked) {
                        const rect = target.getBoundingClientRect(), viewport = body.getBoundingClientRect();
                        if (rect.bottom > viewport.bottom) body.scrollTop += rect.bottom - viewport.bottom + 8;
                        else if (rect.top < viewport.top) body.scrollTop += rect.top - viewport.top - 8;
                    } else body.scrollTop = 0;
                } else if (name !== 'home') {
                    back.focus({ preventScroll: true });
                }
            }
        };
        sessions[key] = session;

        // Closing the window stops a running experiment, so that no costs run on unattended.
        if (typeof ctx.setWindowBeforeClose === 'function') {
            ctx.setWindowBeforeClose(key, function () {
                if (session.run?.isActive() && !session.run.state.paused) session.run.stop();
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
