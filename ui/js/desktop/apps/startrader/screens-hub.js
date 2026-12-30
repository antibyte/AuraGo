/* StarTrader screens-hub: the dock frame (port backdrop, world header, tab bar, footer with Launch) that hosts the tab screens. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    ST.screens = ST.screens || {};

    const TABS = ['market', 'shipyard', 'outfitter', 'cantina', 'admin', 'map', 'status'];
    const LAW_TONE = { clean: 'good', offender: 'warn', wanted: 'bad', fugitive: 'bad' };
    const BACKDROP_KINDS = ['terran', 'ocean', 'desert', 'jungle', 'ice', 'tundra', 'lava', 'barren', 'toxic', 'gasgiant', 'city', 'station', 'asteroid'];
    const DOT_COUNT = 5;
    const LOW_CONTENT = 540;
    const TIGHT_CONTENT = 470;
    const PRESS_MAX_MS = 6000;
    const MID_HUB = 760;
    // Launching with the hull below this share asks first.
    const LAUNCH_HULL_MIN = 0.5;

    function available(dock) {
        const s = dock && dock.services ? dock.services : {};
        return {
            market: true, shipyard: (s.shipyard || 0) > 0, outfitter: !!dock, cantina: !!s.cantina, admin: !!s.admin, map: true, status: true
        };
    }

    // The text key that says why a tab is closed at this port.
    function closedKey(id) {
        return 'startrader.hub.noTab.' + id;
    }

    // The tab a first step points at (the footer hint opens it).
    const STEP_TAB = { buy: 'market', plan: 'map', land: 'map', sell: 'market' };

    function openStep(world) {
        const steps = safe(() => ST.player.firstSteps(world), []);
        return steps.find((x) => !x.done) || null;
    }

    function securityDots(level) {
        const n = Math.max(0, Math.min(DOT_COUNT, Math.round(Number(level) || 0)));
        const out = [];
        for (let i = 0; i < DOT_COUNT; i++) out.push(i < n);
        return out;
    }

    function tabParams(id, params) {
        // the map opens on the galaxy, or where the caller points (a system of a wanted poster)
        if (id === 'map') return Object.assign({ mode: 'galaxy' }, params, { from: 'hub', tab: true, sim: null });
        if (id === 'status') return { from: 'hub', section: params && params.section ? params.section : 'ship', sim: null };
        return params || {};
    }

    function safe(fn, fallback) {
        try {
            const v = fn();
            return v === undefined ? fallback : v;
        } catch (e) {
            return fallback;
        }
    }

    // A station is shown with its top picture from the model pack (ST.propArt picks the model of the dock).
    function stationThumb(el, d, px) {
        const art = ST.propArt;
        if (d.body && d.body.kind !== 'station') return null;
        if (!art || typeof art.stationProp !== 'function' || typeof art.draw !== 'function') return null;
        const side = px * 2;
        const canvas = el('canvas', { className: 'stt-hub__thumb-art', attrs: { width: side, height: side, 'aria-hidden': 'true' } });
        const c2d = canvas.getContext ? canvas.getContext('2d') : null;
        if (!c2d) return null;
        const body = d.body && d.body.dock ? d.body : { kind: 'station', dock: d.dock };
        const drawn = safe(() => art.draw(c2d, art.stationProp(body), side / 2, side / 2, { length: side * 0.84 }), false);
        return drawn === true ? canvas : null;
    }

    function create(ctx) {
        const el = ctx.el;
        const kit = ctx.kit;
        const t = ctx.t;
        const fill = ctx.fill;
        const fmt = ctx.fmt;

        let tabId = 'market';
        let avail = available(null);
        let activeScreen = null;
        let tabsWidget = null;
        let compact = false;
        let unsubArt = null;
        let unsubProp = null;
        let thumbKey = '';
        let thumbNode = null;
        let backdropKind = '';
        let shown = false;
        let footer = null;
        let lastWorld = null;
        let lastDockId = '';
        let emblemNode = null;
        let emblemKey = '';
        let tabsKey = '';
        let guideUi = null;
        let starting = false;
        let coachShown = false;

        const img = el('img', { className: 'stt-backdrop__img', attrs: { alt: '', decoding: 'async' } });
        img.hidden = true;
        img.addEventListener('load', () => { img.hidden = false; }, { signal: ctx.signal });
        const backdrop = el('div', { className: 'stt-backdrop stt-hub__backdrop' }, [img]);
        const head = el('header', { className: 'stt-hub__head' });
        const band = el('div', { className: 'stt-stripe stt-hub__band', attrs: { 'aria-hidden': 'true' } });
        const tabHost = el('nav', { className: 'stt-hub__tabs' });
        const content = el('main', { className: 'stt-hub__content stt-scroll' });
        const foot = el('footer', { className: 'stt-hub__foot' });
        const rootEl = el('section', { className: ['stt-screen', 'stt-hub'], data: { tab: tabId } }, [backdrop, head, band, tabHost, content, foot]);
        // the starter help (coach bar under the tabs, welcome card over the tab area, highlight ring); optional
        if (ST.screens.guide && typeof ST.screens.guide.create === 'function') {
            guideUi = safe(() => ST.screens.guide.create({ ctx: ctx, kit: kit, rootEl: rootEl, content: content, tabHost: tabHost, foot: foot, tab: () => tabId }), null);
            if (guideUi) {
                rootEl.insertBefore(guideUi.coach, content);
                rootEl.appendChild(guideUi.overlay);
                rootEl.appendChild(guideUi.ring);
            }
        }

        // a fade at the lower edge of the tab content shows that there is more below, only while there is
        function updateMore() {
            // a low tab area (a window about 640 px high): the market gives up its minimum height and slims the trade card
            if (content.clientHeight > 0) rootEl.classList.toggle('stt-is-low', content.clientHeight < LOW_CONTENT);
            if (content.clientHeight > 0) rootEl.classList.toggle('stt-is-tight', content.clientHeight < TIGHT_CONTENT);
            // a window of a real desktop (about 700 px high or less): the head gets slimmer, the tab area keeps its room
            if (rootEl.clientHeight > 0) rootEl.classList.toggle('stt-is-mid', rootEl.clientHeight < MID_HUB);
            rootEl.classList.toggle('stt-is-more', content.scrollHeight - content.scrollTop - content.clientHeight > 12);
        }
        content.addEventListener('scroll', updateMore, { passive: true, signal: ctx.signal });
        if (typeof ResizeObserver === 'function') {
            const ro = new ResizeObserver(updateMore);
            ro.observe(content);
            ro.observe(rootEl);
            Array.prototype.forEach.call(content.children, (c) => ro.observe(c));
            ctx.signal.addEventListener('abort', () => ro.disconnect(), { once: true });
            if (typeof MutationObserver === 'function') {
                const mo = new MutationObserver(() => {
                    Array.prototype.forEach.call(content.children, (c) => ro.observe(c));
                    updateMore();
                });
                mo.observe(content, { childList: true });
                ctx.signal.addEventListener('abort', () => mo.disconnect(), { once: true });
            }
        }

        // ---- a press under the content ----

        let pressed = false;
        let pressedAt = 0;
        let refreshWaiting = false;
        let releaseTimer = 0;

        const clock = () => (root.performance && typeof root.performance.now === 'function' ? root.performance.now() : 0);

        // a press that never reports its release (the window lost the pointer) stops holding refreshes back after a few seconds
        function pressActive() {
            return pressed && clock() - pressedAt < PRESS_MAX_MS;
        }

        function pressEnd() {
            if (!pressed) return;
            pressed = false;
            if (!refreshWaiting || releaseTimer) return;
            // after the click event of this release
            releaseTimer = root.setTimeout(() => {
                releaseTimer = 0;
                if (shown && refreshWaiting) refresh();
            }, 0);
        }

        content.addEventListener('pointerdown', (ev) => {
            if (ev.button !== undefined && ev.button !== 0) return;
            pressed = true;
            pressedAt = clock();
        }, { capture: true, signal: ctx.signal });
        const pressDoc = root.document || null;
        if (pressDoc && typeof pressDoc.addEventListener === 'function') {
            pressDoc.addEventListener('pointerup', pressEnd, { capture: true, signal: ctx.signal });
            pressDoc.addEventListener('pointercancel', pressEnd, { capture: true, signal: ctx.signal });
        }
        if (typeof root.addEventListener === 'function') root.addEventListener('blur', pressEnd, { signal: ctx.signal });

        // ---- header ----

        function dockData() {
            const world = ctx.world();
            const dock = world ? ctx.dock() : null;
            if (!world || !dock) return null;
            const body = safe(() => ST.galaxy.body(world.seed, dock.id), null);
            const ownerKey = dock.clan || safe(() => ST.diplomacy.ownerKey(world.seed, ST.world.diplo(world), world.loc.s), null);
            const faction = ownerKey ? safe(() => ST.factions.get(world.seed, ownerKey), null) : null;
            const security = safe(() => ST.diplomacy.security(world.seed, ST.world.diplo(world), world.loc.s), 0);
            return { world: world, dock: dock, body: body, ownerKey: ownerKey, faction: faction, security: security };
        }

        function setBackdrop(kind) {
            backdrop.dataset.kind = kind;
            if (unsubArt) {
                unsubArt();
                unsubArt = null;
            }
            const url = ctx.art && ctx.art.url ? safe(() => ctx.art.url('port-' + kind), null) : null;
            if (url) {
                if (img.getAttribute('src') !== url) {
                    img.hidden = true;
                    img.setAttribute('src', url);
                }
                return;
            }
            img.hidden = true;
            if (ctx.art && ctx.art.onChange) {
                unsubArt = ctx.art.onChange(() => {
                    if (shown && backdropKind) setBackdrop(backdropKind);
                });
            }
        }

        function thumb(d) {
            const px = compact ? 56 : 96;
            const key = d.dock.id + ':' + px;
            if (key !== thumbKey || !thumbNode) {
                thumbKey = key;
                thumbNode = stationThumb(el, d, px) || (d.body && ctx.planetArt && ctx.planetArt.thumb ? safe(() => ctx.planetArt.thumb(d.body, px), null) : null);
                if (thumbNode && thumbNode.classList) thumbNode.classList.add('stt-hub__thumb-art');
            }
            return el('div', { className: 'stt-hub__thumb', data: { kind: d.body ? d.body.kind : d.dock.kind } }, thumbNode);
        }

        function statsLine(d) {
            const dock = d.dock;
            const kind = d.body ? d.body.kind : dock.kind;
            // the tech level says what it means in a tooltip
            const techNode = el('span', { className: 'stt-hub__tech', text: fill('startrader.hub.tech', { n: dock.tech }) });
            kit.tooltip(techNode, { key: 'startrader.hub.techTip', params: {} });
            const parts = [
                t('startrader.body.' + kind), techNode, t('startrader.gov.' + dock.government),
                t('startrader.economy.' + dock.economy), fmt.pop(dock.pop)
            ];
            const dots = securityDots(d.security).map((on) => el('i', { className: ['stt-hub__dot', on && 'stt-is-on'] }));
            const secLevel = Math.max(0, Math.min(5, Math.round(d.security)));
            const secLabel = t('startrader.security.' + secLevel);
            const row = el('p', { className: 'stt-hub__stats' });
            parts.forEach((p, i) => {
                if (i) row.appendChild(el('span', { className: 'stt-hub__sep', text: '·', attrs: { 'aria-hidden': 'true' } }));
                row.appendChild(typeof p === 'string' ? el('span', { text: p }) : p);
            });
            row.appendChild(el('span', { className: 'stt-hub__sep', text: '·', attrs: { 'aria-hidden': 'true' } }));
            row.appendChild(el('span', { className: 'stt-hub__secline', attrs: { title: secLabel } }, [
                el('span', { className: 'stt-hub__dots', attrs: { role: 'img', 'aria-label': secLabel } }, dots),
                el('span', { className: 'stt-hub__seclabel', text: fill('startrader.hub.security', { n: secLevel, max: DOT_COUNT }) })
            ]));
            return row;
        }

        // "At war with X" (+N more) when the port's owner fights; null in peace or without an owner.
        function warBadge(d) {
            const m = /^g(\d+)-f(\d+)$/.exec(d.ownerKey || '');
            if (!m) return null;
            const state = safe(() => ST.world.diplo(d.world, Number(m[1])), null);
            const enemies = state ? safe(() => ST.diplomacy.enemiesOf(state, Number(m[2])), []) : [];
            if (!enemies || !enemies.length) return null;
            const first = safe(() => ST.factions.get(d.world.seed, 'g' + m[1] + '-f' + enemies[0]), null);
            const name = first && first.name ? first.name : 'g' + m[1] + '-f' + enemies[0];
            const label = enemies.length > 1
                ? fill('startrader.hub.at_war_more', { faction: name, n: enemies.length - 1 })
                : fill('startrader.hub.at_war', { faction: name });
            const node = kit.badge(label, 'bad');
            node.classList.add('stt-hub__war');
            node.title = label;
            return node;
        }

        function factionBlock(d) {
            const block = el('div', { className: 'stt-hub__faction' });
            const f = d.faction;
            const ekey = f ? [f.emblem, f.short, f.colors ? f.colors.a : '', f.colors ? f.colors.b : ''].join('|') : '';
            if (!emblemNode || ekey !== emblemKey) {
                emblemKey = ekey;
                emblemNode = kit.emblem(f, 48);
            }
            block.appendChild(emblemNode);
            const info = el('div', { className: 'stt-hub__faction-text' });
            info.appendChild(el('span', { className: 'stt-hub__faction-name', text: d.faction ? d.faction.name : t('startrader.hub.unclaimed') }));
            const badges = el('span', { className: 'stt-hub__badges' });
            const law = safe(() => ST.law.status(d.world, d.ownerKey), null);
            const state = law && law.state ? law.state : 'clean';
            badges.appendChild(kit.badge(t('startrader.law.status.' + state), LAW_TONE[state] || 'neutral'));
            const rep = safe(() => ST.player.rep(d.world, d.ownerKey), 0);
            badges.appendChild(kit.badge(fill('startrader.hub.rep', { n: fmt.signed(rep) }), rep > 0 ? 'good' : (rep < 0 ? 'bad' : 'neutral')));
            const war = warBadge(d);
            if (war) badges.appendChild(war);
            info.appendChild(badges);
            block.appendChild(info);
            return block;
        }

        // One failing part of the head must not blank the rest: it is left out and reported.
        function part(build, name) {
            try {
                return build();
            } catch (e) {
                if (root.console) root.console.warn('[StarTrader] hub part ' + name + ' failed: ' + (e && e.message));
                return null;
            }
        }

        const J = 'startrader.hub.janus.';
        function radio(d) {
            const stage = ST.janus.chapter(d.world);
            const label = d.world.flags.janusTrial === true ? '◷ 5' :
                { call: 'SOS', run: '1 / 3', record: '3 / 3', open: '✓', sold: '✓' }[stage];
            const button = el('button', {
                className: 'stt-janus', data: { stage }, attrs: { type: 'button', 'aria-haspopup': 'dialog' },
                on: { click: openRadio }
            }, [
                el('img', { attrs: { src: ST.propArt.wheelURL(), alt: '' } }),
                el('span', { text: t(J + 'title') }), el('strong', { text: label })
            ]);
            return button;
        }

        function openRadio() {
            const d = dockData();
            if (!shown || !d) return;
            const w = d.world, stage = ST.janus.chapter(w);
            const active = stage === 'run', offer = stage === 'call', record = stage === 'record';
            const image = offer ? 'event-distress' : active ? 'event-anomaly' : record ? 'event-derelict' :
                stage === 'open' ? 'event-convoy' : 'event-police';
            const art = ctx.art && ctx.art.url && ctx.art.url(image);
            const old = typeof w.flags.janusDock === 'string' ? safe(() => ST.galaxy.dock(w.seed, w.flags.janusDock), null) : d.dock;
            const params = { place: old ? old.name : d.dock.name, pay: ST.janus.outcome(w, stage).pay };
            const body = el('div', { className: 'stt-broadcast' }, [
                el('div', { className: 'stt-broadcast__image' }, [
                    art ? el('img', { attrs: { src: art, alt: '' } }) : null,
                    el('img', { className: 'stt-broadcast__ring', attrs: { src: ST.propArt.wheelURL(), alt: '' } })
                ]),
                el('p', { text: fill(J + stage, params) })
            ]);
            const actions = [{ value: null, labelKey: 'startrader.ui.close', kind: 'ghost' }];
            const line = (text) => body.appendChild(el('p', { className: 'stt-broadcast__terms', text }));
            const option = (id, value, primary) => actions.push({ labelKey: J + id, value, kind: primary ? 'primary' : 'secondary' });
            if (offer || active) {
                if (offer) body.appendChild(el('p', { text: t(J + 'run') }));
                line(fill(J + 'bonus', { cr: fmt.credits(ST.janus.BONUS) }));
                if (offer) {
                    if (ST.janus.coolant(w) && !w.flags.janusCool) option('cool', 'cool');
                    option('accept', 'run', true);
                } else {
                    option('pause', 'pause');
                    actions.push({ labelKey: 'startrader.hub.launch', value: 'launch', kind: 'primary' });
                }
            } else if (record) {
                ['open', 'sold'].forEach((choice) => {
                    const r = ST.janus.outcome(w, choice);
                    const rep = d.ownerKey ? ' · ' + fill('startrader.hub.rep', { n: fmt.signed(r.rep) }) : '';
                    line(t(J + (choice === 'open' ? 'share' : 'sell')) + ' · ' + fmt.credits(r.pay) + rep);
                });
                option('sell', 'sold');
                option('share', 'open', true);
            } else {
                const best = Number.isFinite(w.flags.janusBest) ? w.flags.janusBest.toFixed(2) + ' s' : '—';
                line(fill(J + 'course', { best }));
                if (w.flags.janusTrial === true) option('pause', 'pause');
                option('race', 'trial', true);
            }
            kit.modal({ titleKey: J + 'title', body, actions }).then((choice) => {
                if (!choice || !shown || w !== ctx.world() || w.loc.dock !== d.dock.id || ST.janus.chapter(w) !== stage) return;
                if (choice === 'launch') { launchShip(); return; }
                if (!ST.janus.decide(w, choice)) return;
                ctx.actions.commit('janus');
                if (choice === 'trial') launchShip();
                else if (choice === 'open' || choice === 'sold') openRadio();
                else if (choice !== 'pause') ctx.actions.toast({ key: J + 'run', params: {} }, 'info');
            });
        }

        function renderHead() {
            const d = dockData();
            head.replaceChildren();
            if (!d) return;
            const sys = safe(() => ST.world.system(d.world), null);
            const gal = safe(() => ST.world.galaxy(d.world), null);
            const place = [sys ? sys.name : '', gal ? gal.name : ''].filter(Boolean).join(' · ');
            const stardate = t('startrader.hub.stardate');
            // the stardate is explained by a tooltip and an accessible label
            const where = el('p', { className: 'stt-hub__where' }, [
                place ? el('span', { text: place }) : null,
                place ? el('span', { className: 'stt-hub__sep', text: '·', attrs: { 'aria-hidden': 'true' } }) : null,
                el('span', { className: 'stt-hub__date', text: fmt.date(d.world.day), attrs: { title: stardate, 'aria-label': stardate + ' ' + fmt.date(d.world.day) } })
            ]);
            const id = el('div', { className: 'stt-hub__id' }, [
                el('h1', { className: 'stt-h1 stt-hub__name', text: d.dock.name }),
                part(() => statsLine(d), 'stats'), where
            ]);
            head.appendChild(part(() => thumb(d), 'thumb') || el('div', { className: 'stt-hub__thumb' }));
            head.appendChild(id);
            if (ST.janus && ST.propArt && ST.propArt.wheelURL && kit.modal) head.appendChild(radio(d));
            head.appendChild(part(() => factionBlock(d), 'faction') || el('div', { className: 'stt-hub__faction' }));
            if (d.dock.kind !== backdropKind) {
                backdropKind = d.dock.kind;
                setBackdrop(backdropKind);
            }
            rootEl.dataset.kind = d.dock.kind;
            if (BACKDROP_KINDS.indexOf(d.dock.kind) < 0) rootEl.dataset.kind = 'station';
        }

        // ---- tabs ----

        function buildTabs() {
            const key = (compact ? 'c' : 'f') + TABS.map((id) => (avail[id] ? '1' : '0')).join('');
            if (tabsWidget && key === tabsKey) {
                tabsWidget.set(tabId);
                return;
            }
            tabsKey = key;
            const items = TABS.map((id, i) => ({
                id: id, labelKey: (compact ? 'startrader.hub.tabShort.' : 'startrader.hub.tab.') + id, hotkey: String(i + 1), disabled: !avail[id]
            }));
            tabsWidget = kit.tabs({
                items: items, value: tabId, onChange: (id) => ctx.actions.tab(id), onBlocked: (id) => closedToast(id)
            });
            const buttons = tabsWidget.root.querySelectorAll('[role="tab"]');
            TABS.forEach((id, i) => {
                if (!avail[id] && buttons[i]) kit.tooltip(buttons[i], { key: closedKey(id), params: {} });
            });
            tabHost.replaceChildren(tabsWidget.root);
        }

        function closedToast(id) {
            if (ctx.sfx && typeof ctx.sfx.play === 'function') safe(() => ctx.sfx.play('error'), null);
            kit.toast({ key: closedKey(id), params: {} }, 'warn');
        }

        function switchTab(id, params) {
            const want = avail[id] ? id : 'market';
            const next = ctx.screen(want);
            const prevTab = tabId;
            if (guideUi && !starting && want !== prevTab) safe(() => guideUi.tabChanged(want, prevTab), null);
            if (activeScreen && activeScreen !== next) {
                try {
                    activeScreen.hide();
                } catch (e) { /* a broken tab must not block the switch */ }
            }
            if (next.root.parentNode !== content) content.replaceChildren(next.root);
            tabId = want;
            rootEl.dataset.tab = want;
            if (tabsWidget) tabsWidget.set(want);
            activeScreen = next;
            try {
                next.show(tabParams(want, params));
            } catch (e) {
                if (root.console) root.console.warn('[StarTrader] tab ' + want + ' failed: ' + (e && e.message));
            }
            content.scrollTop = 0;
        }

        // ---- footer ----

        function buildFooter() {
            const credits = el('div', { className: 'stt-hub__credits' });
            const cargoBar = kit.bar({ value: 0, max: 1, tone: 'cargo', showText: true });
            const fuelBar = kit.bar({ value: 0, max: 1, tone: 'fuel', showText: true, format: (v, m) => fmt.num(v, 1) + '/' + fmt.num(m, 1) });
            const hullBar = kit.bar({
                value: 0, max: 1, tone: 'hull', showText: true,
                format: (v, m) => fill('startrader.fmt.pct', { n: fmt.num(m > 0 ? Math.round(100 * v / m) : 0) })
            });
            const hullMeter = el('div', { className: 'stt-hub__meter stt-hub__meter--hull' }, [el('span', { className: 'stt-label', text: t('startrader.hub.hull') }), hullBar.root]);
            const cargo = el('div', { className: 'stt-hub__meter' }, [el('span', { className: 'stt-label', text: t('startrader.hub.cargo') }), cargoBar.root]);
            const fuel = el('div', { className: 'stt-hub__meter' }, [el('span', { className: 'stt-label', text: t('startrader.hub.fuel') }), fuelBar.root]);
            const tickerText = el('span', { className: 'stt-hub__ticker-text' });
            const ticker = el('button', {
                className: 'stt-hub__ticker', attrs: { type: 'button' }, signal: ctx.signal,
                on: { click: () => ctx.actions.tab('status', { section: 'news' }) }
            }, [el('span', { className: 'stt-label', text: t('startrader.hub.news') }), tickerText]);
            const hop = el('button', {
                className: 'stt-hub__hop', attrs: { type: 'button' }, signal: ctx.signal,
                on: { click: () => launchShip(true) }
            });
            const hintText = el('span', { className: 'stt-hub__hint-text' });
            const hint = el('button', {
                className: 'stt-hub__hint', attrs: { type: 'button' }, signal: ctx.signal,
                on: { click: () => { if (guideUi && hint.dataset.tab !== 'admin') guideUi.unhide(); if (hint.dataset.tab) ctx.actions.tab(hint.dataset.tab, hint.dataset.tab === 'status' ? { section: 'ship' } : undefined); } }
            }, [hintText]);
            hint.hidden = true;
            const launch = kit.button({
                kind: 'primary', size: 'lg', labelKey: 'startrader.hub.launch', hotkey: 'L', onClick: () => launchShip()
            });
            launch.classList.add('stt-hub__launch');
            foot.replaceChildren(credits, cargo, fuel, hullMeter, ticker, hop, hint, launch);
            footer = { launch: launch, credits: credits, cargoBar: cargoBar, fuelBar: fuelBar, hullBar: hullBar, tickerText: tickerText, ticker: ticker, hop: hop, hint: hint, hintText: hintText };
        }

        function hopText(world) {
            const dest = ST.course && ST.course.destination && ST.course.destination(world);
            if (dest) return fill('startrader.route.fly', { name: dest.name });
            const hop = ctx.actions.nextHop();
            if (!hop) return '';
            if (hop.kind === 'gate') {
                const g = safe(() => ST.galaxy.universe(world.seed).galaxies[hop.toG], null);
                return fill('startrader.hub.nextGate', { galaxy: g ? g.name : '' });
            }
            const sys = safe(() => ST.galaxy.system(world.seed, world.loc.g, hop.s), null);
            return fill('startrader.hub.nextHop', { system: sys ? sys.name : '' });
        }

        function updateFooter() {
            const world = ctx.world();
            if (!world || !footer) return;
            footer.credits.replaceChildren(kit.creditsEl(world.player.credits));
            const stats = safe(() => ST.ships.stats(world.player.ship), null);
            footer.cargoBar.set(safe(() => ST.ships.cargoUsed(world.player, world), 0), stats ? stats.cargo : 0);
            footer.fuelBar.set(world.player.ship.fuel || 0, stats ? stats.fuel : 0);
            footer.hullBar.set(hullNow(world, stats), stats ? stats.hp : 0);
            const news = world.news && world.news[0] ? world.news[0] : null;
            footer.tickerText.textContent = news ? ctx.text(news.text) : t('startrader.hub.noNews');
            footer.ticker.disabled = false;
            const hop = hopText(world);
            footer.hop.textContent = hop;
            footer.hop.title = footer.hop.textContent;
            footer.hop.hidden = !hop;
            updateHint(world, !!hop);
        }

        function hullNow(world, stats) {
            const hp = Number(world.player.ship.hp);
            return Number.isFinite(hp) ? Math.max(0, hp) : (stats ? stats.hp : 0);
        }

        // Launching: with the hull below half the captain is asked first (what the repair costs), then the ship starts and the
        // result of the last trip is cleared. The core launch (ctx.actions.launch) is unchanged.
        let launchAsking = false;
        function launchShip(follow, beforeLaunch) {
            const world = ctx.world();
            const go = () => {
                if (beforeLaunch && !beforeLaunch()) return false;
                if (world) safe(() => ST.player.clearTrip(world), null);
                if (world && ST.guide && typeof ST.guide.onLaunch === 'function') safe(() => ST.guide.onLaunch(world), null);
                return ctx.actions.launch(follow === true);
            };
            const stats = world ? safe(() => ST.ships.stats(world.player.ship), null) : null;
            if (!world || !stats || !(stats.hp > 0) || hullNow(world, stats) / stats.hp >= LAUNCH_HULL_MIN) return go();
            if (launchAsking) return false;
            launchAsking = true;
            const pct = Math.floor(100 * hullNow(world, stats) / stats.hp);
            const dock = ctx.dock();
            const prices = dock ? safe(() => ST.player.prices(world, dock), null) : null;
            const cost = prices && Number.isFinite(prices.repair) ? prices.repair : safe(() => ST.ships.repairCost(world.player.ship), 0);
            kit.confirm({
                titleKey: 'startrader.hub.launchHullTitle', okKey: 'startrader.hub.launch', cancelKey: 'startrader.ui.cancel',
                message: { key: 'startrader.hub.launchHull', params: { pct: pct, cost: { cr: cost } } }
            }).then((ok) => {
                launchAsking = false;
                if (ok && shown && ctx.world() === world) go();
            }, () => { launchAsking = false; });
            return true;
        }

        // the tabs start the ship the same way as the button and the key
        ctx.hubLaunch = launchShip;

        // Without a course the slot of the next hop teaches the next step, or points at the star map.
        function updateHint(world, hasHop) {
            const hint = footer.hint;
            let text = '';
            let tab = '';
            const course = safe(() => ctx.actions.course(), null);
            // unpaid bounty claims are money, not a tip: they come first, and stay with the tips switched off
            const claims = avail.admin ? safe(() => ST.law.payableClaims(world, ctx.dock()), 0) : 0;
            // a set course always has the slot: its hop text, or nothing when it ends here
            if (claims > 0) {
                text = fill('startrader.hub.claimsWaiting', { amount: { cr: claims } });
                tab = 'admin';
            } else if (!hasHop && !course) {
                const tipsOff = !!(world.flags && world.flags.tipsOff);
                const step = tipsOff ? null : openStep(world);
                // the coach bar says the next step itself: the chip stays quiet while it shows
                if (tipsOff || (guideUi && guideUi.coachVisible())) {
                    text = '';
                } else if (step) {
                    text = fill('startrader.hub.nextStep', { step: t('startrader.hub.step.' + step.id) });
                    tab = STEP_TAB[step.id];
                } else {
                    text = t('startrader.hub.noCourse');
                    tab = 'map';
                }
            }
            footer.hintText.textContent = text;
            hint.title = text;
            hint.dataset.tab = tab;
            hint.hidden = !text;
        }

        // ---- screen ----

        function renderAll() {
            part(renderHead, 'head');
            if (guideUi) part(() => { guideUi.update(); coachShown = guideUi.coachVisible(); }, 'guide');
            part(updateFooter, 'footer');
        }

        // the footer chip stays quiet while the coach bar shows: it follows the coach bar when that changes between refreshes
        function syncChip() {
            const now = guideUi.coachVisible();
            if (now === coachShown) return;
            coachShown = now;
            if (shown) part(updateFooter, 'footer');
        }

        function show(params) {
            const p = params || {};
            const d = dockData();
            if (shown && d && footer && lastWorld === d.world && lastDockId === d.dock.id) {
                const wanted = p.tab && TABS.indexOf(p.tab) >= 0 ? p.tab : tabId;
                switchTab(wanted, p.params);
                return;
            }
            shown = true;
            if (d && ST.guide && typeof ST.guide.begin === 'function') safe(() => ST.guide.begin(d.world, ctx.settings), null);
            if (!unsubProp && ST.propArt && typeof ST.propArt.onChange === 'function') {
                unsubProp = ST.propArt.onChange(() => {
                    if (!shown) return;
                    thumbKey = '';
                    renderHead();
                });
            }
            compact = !!rootEl.closest('.stt-w-compact');
            lastWorld = d ? d.world : null;
            lastDockId = d ? d.dock.id : '';
            avail = available(d ? d.dock : null);
            backdropKind = '';
            thumbKey = '';
            const requested = p.tab && TABS.indexOf(p.tab) >= 0 ? p.tab : tabId;
            tabId = avail[requested] ? requested : 'market';
            if (!footer) buildFooter();
            buildTabs();
            if (d) {
                starting = true;
                try {
                    switchTab(tabId, p.params);
                } finally {
                    starting = false;
                }
            } else {
                content.replaceChildren(el('p', { className: 'stt-empty', text: t('startrader.hub.closed') }));
            }
            renderAll();
        }

        function hide() {
            if (guideUi) safe(() => guideUi.hide(), null);
            shown = false;
            pressed = false;
            refreshWaiting = false;
            if (releaseTimer) {
                root.clearTimeout(releaseTimer);
                releaseTimer = 0;
            }
            if (unsubProp) {
                unsubProp();
                unsubProp = null;
            }
            if (unsubArt) {
                unsubArt();
                unsubArt = null;
            }
            if (activeScreen) {
                try {
                    activeScreen.hide();
                } catch (e) { /* ignore a failing tab while leaving */ }
            }
            activeScreen = null;
        }

        // A refresh while a mouse button is held inside the tab content waits for the release (and the click that follows it): a
        // screen that rebuilds its controls would otherwise take away the node the press began on.
        function refresh() {
            if (!shown) return;
            renderAll();
            if (pressActive()) {
                refreshWaiting = true;
                return;
            }
            refreshWaiting = false;
            if (activeScreen) activeScreen.refresh();
        }

        function key(ev) {
            if (guideUi && guideUi.key(ev)) return true;
            if (activeScreen && typeof activeScreen.key === 'function' && activeScreen.key(ev)) return true;
            const n = /^[1-7]$/.test(ev.key) ? Number(ev.key) - 1 : -1;
            if (n >= 0) {
                if (avail[TABS[n]]) ctx.actions.tab(TABS[n]);
                else closedToast(TABS[n]);
                return true;
            }
            if (ev.key === 'l' || ev.key === 'L') {
                launchShip();
                return true;
            }
            // Enter with nothing in focus goes to the launch button; the next one presses it. So a second Enter after the landing never starts the ship.
            const at = rootEl.ownerDocument.activeElement;
            if (ev.key === 'Enter' && !ev.repeat && footer && !(at && at !== rootEl && rootEl.contains(at))) {
                footer.launch.focus();
                return true;
            }
            return false;
        }

        function resize(w, h) {
            const next = w < 820;
            if (next !== compact) {
                compact = next;
                thumbKey = '';
                if (shown) {
                    buildTabs();
                    renderHead();
                }
            }
            if (activeScreen && typeof activeScreen.resize === 'function') activeScreen.resize(w, h);
        }

        function frame(dt) {
            if (activeScreen && typeof activeScreen.frame === 'function') activeScreen.frame(dt);
            if (guideUi) safe(() => { guideUi.frame(dt); syncChip(); }, null);
        }

        function dispose() {
            hide();
            if (guideUi) safe(() => guideUi.dispose(), null);
            rootEl.remove();
        }

        return { root: rootEl, show: show, hide: hide, refresh: refresh, key: key, resize: resize, frame: frame, dispose: dispose, current: () => tabId };
    }

    ST.screens.hub = { create: create, TABS: TABS, available: available, closedKey: closedKey, securityDots: securityDots, stationThumb: stationThumb };
})(typeof window !== 'undefined' ? window : globalThis);
