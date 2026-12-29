/* StarTrader screens-guide: the starter help in the dock hub (welcome card, coach bar, highlight ring, tab tips). */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    ST.screens = ST.screens || {};

    const POLL_MS = 150;
    const PORTRAIT = 'o-synth-1';
    const PICTO = 88;
    const RING_PAD = 4;
    const STEP_IDS = ['buy', 'plan', 'land', 'sell'];
    // the four loop steps of the welcome card (full keys, so the locale parity test can see them)
    const WELCOME_STEPS = ['startrader.guide.welcome.step1', 'startrader.guide.welcome.step2', 'startrader.guide.welcome.step3', 'startrader.guide.welcome.step4'];
    const AMBER = '#ffc861';
    const ORANGE = '#e0662d';
    const TEAL = '#3fb6a8';
    const CREAM = '#efe2c2';
    const DARK = '#1b1626';

    function safe(fn, fallback) {
        try {
            const v = fn();
            return v === undefined ? fallback : v;
        } catch (e) {
            return fallback;
        }
    }

    // a button that was clicked gives its focus back, so Space or Enter cannot press it again
    function drop(b) {
        if (b && typeof b.blur === 'function') b.blur();
    }

    // ---- small pictures for the four steps (drawn, no assets) ----

    function drawPicto(canvas, kind) {
        const c = canvas.getContext ? canvas.getContext('2d') : null;
        if (!c) return;
        c.clearRect(0, 0, PICTO, PICTO);
        c.lineWidth = 4;
        c.lineJoin = 'round';
        c.lineCap = 'round';
        c.strokeStyle = CREAM;
        if (kind === 'buy') {
            c.fillStyle = 'rgba(255, 200, 97, .18)';
            c.beginPath();
            c.rect(20, 34, 48, 40);
            c.fill();
            c.stroke();
            c.beginPath();
            c.moveTo(20, 50);
            c.lineTo(68, 50);
            c.moveTo(44, 34);
            c.lineTo(44, 74);
            c.stroke();
            c.strokeStyle = TEAL;
            c.beginPath();
            c.moveTo(44, 6);
            c.lineTo(44, 26);
            c.moveTo(35, 18);
            c.lineTo(44, 27);
            c.lineTo(53, 18);
            c.stroke();
        } else if (kind === 'plan') {
            c.strokeStyle = CREAM;
            c.setLineDash([2, 9]);
            c.beginPath();
            c.moveTo(16, 68);
            c.lineTo(38, 42);
            c.lineTo(62, 28);
            c.stroke();
            c.setLineDash([]);
            c.fillStyle = CREAM;
            [[16, 68], [38, 42]].forEach(function (p) {
                c.beginPath();
                c.arc(p[0], p[1], 6, 0, Math.PI * 2);
                c.fill();
            });
            c.strokeStyle = AMBER;
            c.beginPath();
            c.arc(66, 26, 12, 0, Math.PI * 2);
            c.stroke();
            c.fillStyle = AMBER;
            c.beginPath();
            c.arc(66, 26, 4, 0, Math.PI * 2);
            c.fill();
        } else if (kind === 'launch') {
            c.fillStyle = ORANGE;
            c.beginPath();
            c.moveTo(36, 62);
            c.lineTo(44, 82);
            c.lineTo(52, 62);
            c.closePath();
            c.fill();
            c.fillStyle = AMBER;
            c.strokeStyle = DARK;
            c.beginPath();
            c.moveTo(44, 6);
            c.lineTo(62, 62);
            c.lineTo(44, 52);
            c.lineTo(26, 62);
            c.closePath();
            c.fill();
            c.stroke();
            c.fillStyle = DARK;
            c.beginPath();
            c.arc(44, 30, 5, 0, Math.PI * 2);
            c.fill();
        } else {
            c.strokeStyle = DARK;
            for (let i = 0; i < 3; i++) {
                const y = 64 - i * 13;
                c.fillStyle = i === 2 ? AMBER : '#e2a43f';
                c.beginPath();
                c.ellipse(44, y, 24, 9, 0, 0, Math.PI * 2);
                c.fill();
                c.stroke();
            }
            c.strokeStyle = TEAL;
            c.beginPath();
            c.moveTo(70, 26);
            c.lineTo(70, 6);
            c.moveTo(62, 14);
            c.lineTo(70, 5);
            c.lineTo(78, 14);
            c.stroke();
        }
    }

    // ---- the screen part ----

    function create(o) {
        const ctx = o.ctx;
        const kit = o.kit || ctx.kit;
        const el = ctx.el;
        const t = ctx.t;
        const fill = ctx.fill;
        const rootEl = o.rootEl;
        const content = o.content;
        const foot = o.foot;

        let cur = null;
        let curSig = '';
        let overlayKey = '';
        let tipTab = '';
        let pickedId = '';
        let touched = false;
        let stepKey = '';
        let ringKey = '';
        let acc = 0;
        let unsubArt = null;
        let portraitOk = false;

        const world = () => ctx.world();
        const commit = function () {
            if (ctx.actions && typeof ctx.actions.commit === 'function') ctx.actions.commit('guide');
            else update();
        };

        // ---- portrait ----

        function newPortrait(px) {
            const canvas = el('canvas', { className: 'stt-guide-portrait', attrs: { width: px * 2, height: px * 2, 'aria-hidden': 'true' } });
            return canvas;
        }

        function paintPortrait(canvas) {
            const c2d = canvas.getContext ? canvas.getContext('2d') : null;
            if (!c2d || !ST.portraits || typeof ST.portraits.draw !== 'function') return false;
            c2d.clearRect(0, 0, canvas.width, canvas.height);
            return safe(() => ST.portraits.draw(c2d, PORTRAIT, 0, canvas.width / 2, canvas.height - 1, canvas.height - 2), false) === true;
        }

        const coachPortrait = newPortrait(56);
        const bigPortraits = [];

        function paintPortraits() {
            const a = paintPortrait(coachPortrait);
            let ok = a;
            bigPortraits.forEach(function (c) { if (c.isConnected !== false) ok = paintPortrait(c) && ok; });
            portraitOk = ok;
        }

        if (ctx.art && typeof ctx.art.onChange === 'function') unsubArt = ctx.art.onChange(function () { portraitOk = false; paintPortraits(); });

        // ---- coach bar ----

        const tagNode = el('span', { className: 'stt-guide-coach__tag', text: t('startrader.guide.tag') });
        const dotsNode = el('span', { className: 'stt-guide-coach__dots', attrs: { 'aria-hidden': 'true' } },
            STEP_IDS.map(function (id) { return el('i', { className: 'stt-guide-coach__dot', data: { step: id } }); }));
        const progNode = el('span', { className: 'stt-guide-coach__prog' });
        const textNode = el('p', { className: 'stt-guide-coach__text', attrs: { role: 'status' } });
        const showBtn = kit.button({ kind: 'primary', size: 'sm', labelKey: 'startrader.guide.show', onClick: function () { onShow(); drop(showBtn); } });
        const hideBtn = kit.button({ kind: 'ghost', size: 'sm', labelKey: 'startrader.guide.hide', onClick: function () { onHide(); drop(hideBtn); } });
        const offBtn = kit.button({ kind: 'ghost', size: 'sm', labelKey: 'startrader.guide.off', onClick: function () { onOff(); drop(offBtn); } });
        const okBtn = kit.button({ kind: 'secondary', size: 'sm', labelKey: 'startrader.guide.ok', onClick: function () { onOk(); drop(okBtn); } });
        [showBtn, hideBtn, offBtn, okBtn].forEach(function (b) { b.classList.add('stt-guide-coach__btn'); });
        const coach = el('section', { className: 'stt-guide-coach', attrs: { 'aria-label': t('startrader.guide.tag') } }, el('div', { className: 'stt-guide-coach__in' }, [
            coachPortrait,
            el('div', { className: 'stt-guide-coach__body' }, [
                el('div', { className: 'stt-guide-coach__head' }, [tagNode, dotsNode, progNode]),
                textNode
            ]),
            el('div', { className: 'stt-guide-coach__acts' }, [showBtn, hideBtn, offBtn, okBtn])
        ]));
        coach.hidden = true;

        function onShow() {
            const a = cur && cur.action;
            if (!a) return;
            if (a.planner) {
                const button = findTarget({ kind: 'planner' });
                if (button) button.click();
                return;
            }
            const commodity = a.params && a.params.commodity ? a.params.commodity : '';
            if (commodity) {
                pickedId = commodity;
                touched = false;
            }
            ctx.actions.tab(a.tab, commodity ? { commodity: commodity } : undefined);
        }

        function onHide() {
            const w = world();
            if (w && cur && ST.guide.hideStep(w, cur.sub)) commit();
        }

        function onOff() {
            const w = world();
            if (w && ST.guide.off(w)) commit();
        }

        function onOk() {
            const w = world();
            if (w && tipTab && ST.guide.markTab(w, tipTab)) commit();
        }

        function textOf(v) {
            const p = Object.assign({}, v.params);
            if (p.goodKey) p.good = t(p.goodKey);
            return fill(v.textKey, p);
        }

        function paintCoach(v, tip) {
            coach.dataset.sub = tip ? 'tip' : v.sub;
            tagNode.hidden = false;
            dotsNode.hidden = !!tip;
            progNode.hidden = !!tip;
            if (tip) {
                textNode.textContent = t('startrader.guide.tab.' + tip);
            } else {
                textNode.textContent = textOf(v);
                const idx = v.index;
                dotsNode.querySelectorAll('.stt-guide-coach__dot').forEach(function (d, i) {
                    d.classList.toggle('stt-is-done', i + 1 < idx);
                    d.classList.toggle('stt-is-now', i + 1 === idx);
                });
                progNode.textContent = fill('startrader.guide.progress', { n: idx, total: v.total });
            }
            showBtn.hidden = !!tip || !v.action;
            hideBtn.hidden = !!tip;
            offBtn.hidden = !!tip;
            okBtn.hidden = !tip;
            coach.hidden = false;
        }

        // ---- overlay cards (welcome, well done) ----

        const overlay = el('div', { className: 'stt-guide-overlay' });
        overlay.hidden = true;

        function buildWelcome(w) {
            bigPortraits.length = 0;
            const portrait = newPortrait(60);
            bigPortraits.push(portrait);
            const steps = STEP_IDS.map(function (id, i) {
                const pic = el('canvas', { className: 'stt-guide-step__pic', attrs: { width: PICTO, height: PICTO, 'aria-hidden': 'true' } });
                drawPicto(pic, ['buy', 'plan', 'launch', 'sell'][i]);
                return el('li', { className: 'stt-guide-step' }, [
                    pic,
                    el('span', { className: 'stt-guide-step__n', text: String(i + 1), attrs: { 'aria-hidden': 'true' } }),
                    el('span', { className: 'stt-guide-step__text', text: t(WELCOME_STEPS[i]) })
                ]);
            });
            const go = kit.button({ kind: 'primary', size: 'lg', labelKey: 'startrader.guide.welcome.go', hotkey: '↵', onClick: function () { onGo(true); drop(go); } });
            const skip = kit.button({ kind: 'ghost', size: 'md', labelKey: 'startrader.guide.welcome.skip', onClick: function () { onGo(false); drop(skip); } });
            const review = kit.button({ kind: 'secondary', size: 'md', labelKey: 'startrader.deals.planner', onClick: function () {
                onGo(true);
                const button = findTarget({ kind: 'planner' });
                if (button) button.click();
            } });
            const name = w && w.player ? w.player.name : '';
            overlay.replaceChildren(el('section', { className: 'stt-guide-card stt-guide-card--welcome', attrs: { role: 'region', 'aria-label': t('startrader.guide.welcome.title') } }, [
                el('div', { className: 'stt-guide-card__stripe', attrs: { 'aria-hidden': 'true' } }),
                el('div', { className: 'stt-guide-card__top' }, [
                    portrait,
                    el('div', { className: 'stt-guide-card__intro' }, [
                        el('span', { className: 'stt-guide-card__tag', text: t('startrader.guide.tag') }),
                        el('h2', { className: 'stt-guide-card__title', text: t('startrader.guide.welcome.title') }),
                        el('p', { className: 'stt-guide-card__lead', text: fill('startrader.guide.welcome.intro', { name: name }) })
                    ])
                ]),
                el('ol', { className: 'stt-guide-steps' }, steps),
                el('p', { className: 'stt-guide-card__money', text: fill('startrader.guide.welcome.money', { money: { cr: w && w.player ? w.player.credits : 0 } }) }),
                el('div', { className: 'stt-guide-card__acts' }, [go, findTarget({ kind: 'planner' }) ? review : null, skip])
            ]));
            paintPortraits();
        }

        function buildDone(w) {
            bigPortraits.length = 0;
            const portrait = newPortrait(60);
            bigPortraits.push(portrait);
            const profit = ST.guide && ST.guide.profitSince ? ST.guide.profitSince(w) : (w && w.player && w.player.stats ? w.player.stats.profit : 0);
            const close = kit.button({ kind: 'primary', size: 'lg', labelKey: 'startrader.guide.done.close', onClick: function () { onFinish(); drop(close); } });
            const rows = ['jobs', 'life', 'fuel', 'upgrades'].map(function (k) {
                return el('li', { className: 'stt-guide-done__item', text: t('startrader.guide.done.' + k) });
            });
            overlay.replaceChildren(el('section', { className: 'stt-guide-card stt-guide-card--done', attrs: { role: 'region', 'aria-label': t('startrader.guide.tag') } }, [
                el('div', { className: 'stt-guide-card__stripe', attrs: { 'aria-hidden': 'true' } }),
                el('div', { className: 'stt-guide-card__top' }, [
                    portrait,
                    el('div', { className: 'stt-guide-card__intro' }, [
                        el('span', { className: 'stt-guide-card__tag', text: t('startrader.guide.tag') }),
                        el('h2', { className: 'stt-guide-card__title', text: fill('startrader.guide.done.title', { money: { cr: profit } }) }),
                        el('p', { className: 'stt-guide-card__lead', text: t('startrader.guide.done.text') })
                    ])
                ]),
                el('ul', { className: 'stt-guide-done' }, rows),
                el('p', { className: 'stt-guide-card__note', text: t('startrader.guide.done.restart') }),
                el('div', { className: 'stt-guide-card__acts' }, [close])
            ]));
            paintPortraits();
        }

        function onGo(hintsOn) {
            const w = world();
            if (w && ST.guide.dismissWelcome(w, hintsOn)) commit();
        }

        function onFinish() {
            const w = world();
            if (w && ST.guide.finish(w)) commit();
        }

        // ---- the highlight ring ----

        const ring = el('div', { className: 'stt-guide-ring', attrs: { 'aria-hidden': 'true' } });
        ring.hidden = true;

        function findTarget(target) {
            if (!target) return null;
            if (target.kind === 'tab') {
                const idx = ST.screens.hub && ST.screens.hub.TABS ? ST.screens.hub.TABS.indexOf(target.tab) : -1;
                const tabs = o.tabHost.querySelectorAll('[role="tab"]');
                return idx >= 0 ? tabs[idx] || null : null;
            }
            if (target.kind === 'launch') return foot.querySelector('.stt-hub__launch');
            if (target.kind === 'fly') return foot.querySelector('.stt-hub__hop');
            if (target.kind === 'planner') {
                const button = o.tab() === 'market' && content.querySelector('.stt-deals__title');
                return button && button.dataset.guide === 'true' ? button : null;
            }
            if (target.kind === 'good') {
                const goods = content.querySelectorAll('.stt-good');
                for (let i = 0; i < goods.length; i++) if (goods[i].dataset.id === target.id) return goods[i];
                return null;
            }
            if (target.kind === 'buy' || target.kind === 'sell') {
                const want = target.kind === 'buy' ? 'B' : 'S';
                const btns = content.querySelectorAll('.stt-market__trade-act .stt-btn');
                for (let i = 0; i < btns.length; i++) {
                    const k = btns[i].querySelector('.stt-hotkey');
                    if (k && k.textContent === want) return btns[i];
                }
                return null;
            }
            if (target.kind === 'deal') return content.querySelector('.stt-deal');
            if (target.kind === 'setCourse') return content.querySelector('.stt-map__actions .stt-btn--primary:not([disabled])');
            return null;
        }

        function hideRing() {
            if (!ring.hidden) ring.hidden = true;
        }

        function placeRing() {
            const v = cur;
            if (!v || v.mode !== 'step' || !v.target || coach.dataset.sub === 'tip') {
                hideRing();
                return;
            }
            const node = findTarget(v.target);
            if (!node) {
                hideRing();
                return;
            }
            // once per sub-step and target: bring a target in the tab content into view
            const key = v.sub + '|' + (v.target.id || v.target.tab || v.target.kind);
            if (key !== ringKey) {
                ringKey = key;
                if (content.contains(node) && typeof node.scrollIntoView === 'function') safe(() => node.scrollIntoView({ block: 'nearest' }), null);
            }
            const rr = rootEl.getBoundingClientRect();
            const tr = node.getBoundingClientRect();
            if (!(tr.width > 0) || !(tr.height > 0) || !(rr.width > 0)) {
                hideRing();
                return;
            }
            if (content.contains(node)) {
                const cr = content.getBoundingClientRect();
                if (tr.bottom < cr.top + 4 || tr.top > cr.bottom - 4 || tr.right < cr.left || tr.left > cr.right) {
                    hideRing();
                    return;
                }
            }
            // the screen can be zoomed (text size): positions are in the units of the root, not of the viewport
            const k = rootEl.clientWidth > 0 ? rootEl.clientWidth / rr.width : 1;
            ring.style.left = Math.round((tr.left - rr.left) * k - RING_PAD) + 'px';
            ring.style.top = Math.round((tr.top - rr.top) * k - RING_PAD) + 'px';
            ring.style.width = Math.round(tr.width * k + RING_PAD * 2) + 'px';
            ring.style.height = Math.round(tr.height * k + RING_PAD * 2) + 'px';
            ring.hidden = false;
        }

        // ---- the view ----

        function domSelected() {
            const n = content.querySelector('.stt-good.stt-is-selected');
            return n && n.dataset ? n.dataset.id || '' : '';
        }

        function uiState() {
            const sel = domSelected();
            if (touched) {
                pickedId = sel;
                touched = false;
            }
            return {
                tab: o.tab(), dockId: ctx.dock() ? ctx.dock().id : '', selected: sel && sel === pickedId ? sel : '',
                planner: !!findTarget({ kind: 'planner' }),
                mapReady: !!content.querySelector('.stt-map__actions .stt-btn--primary:not([disabled])'),
                hasCourse: !!(ctx.actions && typeof ctx.actions.course === 'function' && safe(() => ctx.actions.course(), null))
            };
        }

        // a pick in the goods list (click or keys) counts as the player's own choice
        content.addEventListener('click', function (ev) {
            if (ev.target && ev.target.closest && ev.target.closest('.stt-good')) touched = true;
        }, { capture: true, signal: ctx.signal });
        content.addEventListener('keydown', function (ev) {
            if (ev.target && ev.target.closest && ev.target.closest('.stt-good')) touched = true;
        }, { capture: true, signal: ctx.signal });

        function showOverlay(kind, w) {
            if (overlayKey !== kind) {
                overlayKey = kind;
                if (kind === 'welcome') buildWelcome(w); else buildDone(w);
            } else if (!portraitOk) {
                paintPortraits();
            }
            overlay.hidden = false;
        }

        function update() {
            const w = world();
            if (!w || !ST.guide || typeof ST.guide.view !== 'function') {
                cur = null;
                coach.hidden = true;
                overlay.hidden = true;
                hideRing();
                return;
            }
            const f = w.flags || {};
            if (typeof f.guide !== 'number') {
                // an old save: nothing of the starter help shows
                if (cur) {
                    cur = null;
                    curSig = '';
                    coach.hidden = true;
                    overlay.hidden = true;
                    overlayKey = '';
                    hideRing();
                }
                return;
            }
            const ui = uiState();
            const v = ST.guide.view(w, ui);
            const tip = v.tabTip && (v.mode === 'step' || v.mode === 'hidden' || v.mode === 'done') ? v.tabTip : '';
            const sig = [v.mode, v.sub, tip, JSON.stringify(v.params), JSON.stringify(v.target), v.action ? 1 : 0, t('startrader.guide.tag')].join('|');
            if (v.step !== stepKey) {
                stepKey = v.step || '';
                pickedId = '';
                touched = false;
            }
            cur = v;
            tipTab = tip;
            if (sig === curSig) return;
            curSig = sig;
            if (v.mode === 'welcome' || v.mode === 'welldone') {
                coach.hidden = true;
                showOverlay(v.mode === 'welcome' ? 'welcome' : 'done', w);
            } else {
                overlay.hidden = true;
                overlayKey = '';
                if (v.mode === 'step' || tip) paintCoach(v, tip);
                else coach.hidden = true;
            }
            if (!portraitOk && !coach.hidden) paintPortraits();
            placeRing();
        }

        function coachVisible() {
            // the welcome and well-done cards say it all as well: the footer chip stays quiet under them
            if (!overlay.hidden && !!cur) return true;
            return !coach.hidden && !!cur && cur.mode === 'step' && coach.dataset.sub !== 'tip';
        }

        function unhide() {
            const w = world();
            if (w && ST.guide && ST.guide.unhide(w)) update();
        }

        // the tab changed by the player: the welcome card is done, and a tab tip that was shown counts as seen
        function tabChanged(id, prev) {
            const w = world();
            if (!w || !ST.guide) return;
            const seen = tipTab && tipTab === prev && ST.guide.markTab(w, prev);
            if (ST.guide.dismissWelcome(w, true) || seen) commit();
            curSig = '';
            update();
        }

        function key(ev) {
            if (cur && cur.mode === 'welcome' && !overlay.hidden && ev.key === 'Enter') {
                onGo(true);
                return true;
            }
            return false;
        }

        function frame(dt) {
            acc += Number(dt) > 0 ? Number(dt) * 1000 : 0;
            if (acc < POLL_MS) return;
            acc = 0;
            update();
            placeRing();
        }

        function hide() {
            hideRing();
        }

        function dispose() {
            if (unsubArt) unsubArt();
            unsubArt = null;
            [coach, overlay, ring].forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
        }

        return {
            coach: coach, overlay: overlay, ring: ring, update: update, coachVisible: coachVisible, unhide: unhide, key: key,
            frame: frame, tabChanged: tabChanged, hide: hide, dispose: dispose, view: () => cur
        };
    }

    ST.screens.guide = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
