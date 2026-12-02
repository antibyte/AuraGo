/* StarTrader flow-space-loading: the card shown while the flight view loads, the wait for the 3D models and the paint yield. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const MODELS_WAIT_MS = 8000;

    // env: { guard, wantedKind } of flow-space. Returns what flow-space calls around entering space and switching the view.
    function create(S, env) {
        const C = ST.flow;

        // While the view loads the hub is gone and the stage is not ready: after a short moment a card says what is going on.
        let loadingNode = null;
        let loadingTimer = 0;
        let loadingUnsub = null;

        function hideLoading() {
            if (loadingTimer) {
                root.clearTimeout(loadingTimer);
                S.timers.delete(loadingTimer);
                loadingTimer = 0;
            }
            if (loadingUnsub) {
                env.guard(loadingUnsub, 'art');
                loadingUnsub = null;
            }
            if (loadingNode && loadingNode.parentNode) loadingNode.parentNode.removeChild(loadingNode);
            loadingNode = null;
            S.cardUp = false;
            S.updateDataset();
        }

        // The painting behind the card: the title art, dimmed by the backdrop's scrim. The card never waits for it; the picture
        // fades in as soon as the atlas has it, and without art the gradient of the backdrop stays.
        function loadingBackdrop() {
            const img = S.kit.el('img', { className: 'stt-backdrop__img', attrs: { alt: '', draggable: 'false', decoding: 'async' }, style: { opacity: '0.55' } });
            img.hidden = true;
            const sync = () => {
                const u = ST.art && typeof ST.art.url === 'function' ? env.guard(() => ST.art.url('key-launch') || ST.art.url('key-title'), 'art') : null;
                if (!u) return;
                if (img.getAttribute('src') !== u) img.setAttribute('src', u);
                img.hidden = false;
            };
            img.addEventListener('error', () => { img.hidden = true; }, { signal: S.ctx.signal });
            if (ST.art && typeof ST.art.onChange === 'function') loadingUnsub = env.guard(() => ST.art.onChange(sync), 'art') || null;
            sync();
            return S.kit.el('div', { className: 'stt-backdrop', data: { kind: 'station' } }, img);
        }

        // immediate: the work that follows blocks the page for a while (a cold 3D view), so the card is built now and the
        // caller lets the browser paint it before it starts; otherwise it appears after LOADING_CARD_MS.
        function showLoading(immediate) {
            hideLoading();
            const build = () => {
                if (!S.loading || S.disposed || S.state !== 'space') return;
                const panel = S.kit.panel({ tone: 'dark', title: S.ctx.texts.t('startrader.flow.launching'), children: [S.kit.el('p', { className: 'stt-label', text: S.ctx.texts.t('startrader.flow.launchingHint') }), S.kit.el('div', { className: ['stt-bar', 'stt-bar--lg', 'stt-loadbar'], attrs: { 'aria-hidden': 'true' } }, S.kit.el('div', { className: 'stt-bar__fill' }))] });
                loadingNode = S.kit.el('section', { className: ['stt-screen', 'stt-overlay', 'stt-screen--loading'], attrs: { role: 'status' } }, [loadingBackdrop(), panel.root]);
                S.ctx.layers.screen.appendChild(loadingNode);
                S.cardUp = true;
                S.updateDataset();
            };
            if (immediate) {
                build();
                return;
            }
            loadingTimer = root.setTimeout(() => {
                S.timers.delete(loadingTimer);
                loadingTimer = 0;
                build();
            }, C.LOADING_CARD_MS);
            S.timers.add(loadingTimer);
        }

        // Resolves after the browser had a chance to paint (next frame, then a task), or after a short fallback when no
        // frame comes (a hidden window).
        function paintYield() {
            return new Promise((resolve) => {
                let fin = false;
                const ids = [];
                const done = () => {
                    if (fin) return;
                    fin = true;
                    ids.forEach((id) => { root.clearTimeout(id); S.timers.delete(id); });
                    resolve();
                };
                const later = (fn, ms) => {
                    const id = root.setTimeout(() => { S.timers.delete(id); fn(); }, ms);
                    ids.push(id);
                    S.timers.add(id);
                };
                later(done, 150);
                if (typeof root.requestAnimationFrame === 'function') root.requestAnimationFrame(() => later(done, 0));
            });
        }

        function coldView() {
            return env.wantedKind() === '3d' && !S.no3d && (!S.view || S.view.kind !== '3d');
        }

        // The 3D view loads its models after setSystem: the card stays up until nothing visible is a stand-in box any more.
        // A view without pending() (the 2D view) is ready at once; after MODELS_WAIT_MS the game goes on regardless.
        function waitModels(view) {
            if (!view || typeof view.pending !== 'function') return Promise.resolve();
            const left = () => {
                try {
                    const n = view.pending();
                    return typeof n === 'number' && n > 0;
                } catch (e) {
                    return false;
                }
            };
            if (!left()) return Promise.resolve();
            // The view keeps rendering (paused) behind the card so that models arriving late are swapped in.
            S.modelWait = true;
            return new Promise((resolve) => {
                const startAt = S.now();
                const poll = () => {
                    S.timers.delete(timer);
                    if (S.disposed || S.view !== view || !left() || S.now() - startAt >= MODELS_WAIT_MS) {
                        S.modelWait = false;
                        resolve();
                        return;
                    }
                    timer = root.setTimeout(poll, 100);
                    S.timers.add(timer);
                };
                let timer = root.setTimeout(poll, 100);
                S.timers.add(timer);
            });
        }

        function dispose() {
            hideLoading();
        }

        return { show: showLoading, hide: hideLoading, waitModels: waitModels, paintYield: paintYield, coldView: coldView, dispose: dispose };
    }

    ST.flowSpaceLoading = { create: create, MODELS_WAIT_MS: MODELS_WAIT_MS };
})(typeof window !== 'undefined' ? window : globalThis);
