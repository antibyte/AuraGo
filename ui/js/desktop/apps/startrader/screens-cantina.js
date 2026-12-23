/* StarTrader cantina screen: a bartender who opens port talk, plus the mission board and the list of active jobs. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    ST.screens = ST.screens || {};

    const BARTENDERS = ['b-ossari-1', 'b-human-1', 'b-myrr-1'];
    const TOPICS = [
        { id: 'greet', key: 'startrader.cantina.talk' },
        { id: 'rumour', key: 'startrader.cantina.rumours' }
    ];
    const PIPS = 5;
    const BUST_W = 280;
    const BUST_H = 320;
    const FACE = 64;

    // ---- pure helpers ----------------------------------------------------------------------------------

    function room(dock) {
        if (dock && (dock.government === 'pirate' || dock.government === 'anarchy' || dock.economy === 'pirate_haven')) {
            return 'cantina-pirate';
        }
        if (dock && ((typeof dock.tech === 'number' && dock.tech <= 3) || dock.economy === 'frontier')) {
            return 'cantina-frontier';
        }
        return 'cantina-core';
    }

    // The staff member of this dock with a face that fits the room. A face swap also draws a name of the new species.
    function bartender(world, dock) {
        const npc = ST.npc.staff(world.seed, dock, 'bartender');
        if (npc && BARTENDERS.indexOf(npc.char) >= 0) return npc;
        const key = String(dock && dock.id);
        const copy = Object.assign({ seed: ST.rng.hash32(key), role: 'bartender', name: '', species: '', temper: ST.species.TEMPERS[0] }, npc || {});
        copy.char = BARTENDERS[ST.rng.hash32(key) % BARTENDERS.length];
        const row = ST.species && ST.species.CHARACTERS && ST.species.CHARACTERS[copy.char];
        if (row && row.species) copy.species = row.species;
        copy.name = ST.names.person(ST.rng.stream(world.seed, 'staff-swap', key, 'bartender'), copy.species);
        return copy;
    }

    // The price of the drink that buys one rumour here; null when unknown.
    function drinkPrice(dock) {
        try {
            const n = ST.dialogueVars.drinkCost(dock);
            return isFinite(n) ? n : null;
        } catch (e) {
            return null;
        }
    }

    // The text params of the abandon question: the collateral that is forfeited and the reputation that is lost.
    function abandonInfo(world, c) {
        const m = c.mission || {};
        const rep = ST.missions.repOf ? ST.missions.repOf(m) : null;
        const faction = m.faction && ST.factions ? ST.factions.get(world.seed, m.faction) : null;
        const collateral = Number(c.view && c.view.collateral) || 0;
        return {
            key: collateral > 0 ? 'startrader.cantina.abandon_body' : 'startrader.cantina.abandon_body_free',
            params: { rep: Math.abs(rep && rep.fail ? rep.fail : 0), faction: faction && faction.name ? faction.name : '', amount: { cr: collateral } }
        };
    }

    function card(world, mission) {
        const view = ST.missions.describe(world, mission);
        let daysLeft = null;
        if (view && typeof view.daysLeft === 'number' && isFinite(view.daysLeft)) {
            daysLeft = view.daysLeft;
        } else if (typeof mission.deadline === 'number') {
            daysLeft = Math.max(0, ST.util.round(mission.deadline - world.day, 1));
        }
        const risk = Number(view && view.risk);
        // The player's trip to the destination system from here with the current ship.
        let trip = null;
        const destSys = view && view.dest && typeof view.dest === 'object' ? view.dest.systemId : null;
        if (destSys && world.loc && ST.missionsGen && ST.missionsGen.tripDays) {
            const factor = ST.missionsGen.tripFactor && mission.state !== 'ready' ? ST.missionsGen.tripFactor(mission.type) : 1;
            const from = 'g' + world.loc.g + '-s' + world.loc.s;
            if (from === destSys) {
                trip = { here: true, jumps: 0, days: 0, late: false };
            } else {
                const r = ST.missionsGen.tripDays(world, from, destSys);
                trip = { here: false, jumps: r.jumps, days: ST.util.round(r.days, 1), late: daysLeft !== null && r.days * factor > daysLeft };
            }
        }
        return {
            trip: trip,
            id: mission.id,
            mission: mission,
            view: view,
            portrait: mission.giver && mission.giver.char,
            reward: mission.reward,
            daysLeft: daysLeft,
            riskPips: ST.util.clamp(isFinite(risk) ? Math.round(risk) : 0, 0, PIPS)
        };
    }

    function byText(a, b) {
        return a < b ? -1 : (a > b ? 1 : 0);
    }

    function cards(world, dock) {
        const list = ST.missions.board(world, dock) || [];
        return list.map(function (m) { return card(world, m); }).sort(function (a, b) {
            return (b.reward - a.reward) || byText(String(a.id), String(b.id));
        });
    }

    function activeCards(world) {
        const list = ST.missions.active(world) || [];
        return list.map(function (m) { return card(world, m); }).sort(function (a, b) {
            if (a.daysLeft === null && b.daysLeft === null) return byText(String(a.id), String(b.id));
            if (a.daysLeft === null) return 1;
            if (b.daysLeft === null) return -1;
            return (a.daysLeft - b.daysLeft) || byText(String(a.id), String(b.id));
        });
    }

    // ---- screen ------------------------------------------------------------------------------------------

    function create(ctx) {
        const el = ctx.el;
        const kit = ctx.kit;
        const t = ctx.t;
        const fill = ctx.fill;
        const ac = new AbortController();
        const sig = ac.signal;
        if (ctx.signal) {
            if (ctx.signal.aborted) ac.abort();
            else ctx.signal.addEventListener('abort', function () { ac.abort(); }, { once: true, signal: sig });
        }

        const state = { tab: 'board', open: new Set(), shown: false, said: 'greet', variant: 0 };
        let bubble = null;
        let painters = [];
        // The observers of the canvases of one build live in the controller of that build and end when it is rebuilt.
        let barAc = null;
        let boardAc = null;

        function fresh(old) {
            if (old) old.abort();
            return new AbortController();
        }

        const roomBox = el('div', { className: 'stt-cantina__room', attrs: { 'aria-hidden': 'true' } });
        const barBox = el('aside', { className: 'stt-cantina__bar' });
        const boardBox = el('section', { className: 'stt-cantina__board' });
        const rootEl = el('section', { className: 'stt-screen stt-g stt-cantina' }, [
            roomBox,
            el('div', { className: 'stt-cantina__shade', attrs: { 'aria-hidden': 'true' } }),
            el('div', { className: 'stt-cantina__layout' }, [barBox, boardBox])
        ]);

        const unsubArt = ctx.art && ctx.art.onChange ? ctx.art.onChange(function () {
            if (state.shown) repaint();
        }) : null;

        function repaint() {
            painters.forEach(function (fn) { fn(); });
        }

        function clear(node) {
            while (node.firstChild) node.removeChild(node.firstChild);
        }

        function setRoom(dock) {
            const id = room(dock);
            const url = ctx.art && ctx.art.url ? ctx.art.url('room-' + id) : null;
            roomBox.dataset.room = id;
            roomBox.style.backgroundImage = url ? 'url("' + url + '")' : '';
        }

        function faceCanvas(charId, px, cls) {
            const cv = ST.screensG.canvas(ctx, px, px, cls);
            function paint() {
                cv.c2d.clearRect(0, 0, px, px);
                if (ctx.portraits && charId) ctx.portraits.draw(cv.c2d, charId, 0, px / 2, px, px * 0.98);
            }
            painters.push(paint);
            paint();
            ST.screensG.observe(cv.el, function () {
                cv.resize(px, px);
                paint();
            }, boardAc.signal);
            return cv.el;
        }

        function goodsCanvas(goodsId, px) {
            const cv = ST.screensG.canvas(ctx, px, px, 'stt-mcard__icon');
            function paint() {
                if (!cv.c2d) return;
                cv.c2d.clearRect(0, 0, px, px);
                let g = null;
                try {
                    g = ST.goods && ST.goods.get ? ST.goods.get(goodsId) : null;
                } catch (e) {
                    g = null;
                }
                if (g && g.icon) ST.screensG.drawIcon(cv.c2d, g.icon, 0, 0, px);
            }
            painters.push(paint);
            paint();
            ST.screensG.observe(cv.el, function () {
                cv.resize(px, px);
                paint();
            }, boardAc.signal);
            return cv.el;
        }

        // ---- bartender ------------------------------------------------------------------------------

        // The bartender's own line for what just happened on this tab (null when the npc module has none).
        function barLine(world, dock, situation) {
            let ref = null;
            try {
                ref = ST.npc.line(bartender(world, dock), situation, { v: state.variant });
            } catch (e) {
                ref = null;
            }
            return ref ? ctx.text(ref) : '';
        }

        function say(world, dock, situation) {
            state.said = situation;
            if (bubble) bubble.textContent = barLine(world, dock, situation);
        }

        function talk(world, dock, topic) {
            let convo = null;
            try {
                // The rumours topic opens the question "buy a drink?": nothing is charged before the player picks it.
                convo = ST.dialogue.portTalk(world, dock, 'bartender', topic.id === 'rumour' ? 'ask' : topic.id);
            } catch (e) {
                convo = null;
            }
            const open = ctx.actions.openOverlay || ctx.actions.overlay;
            state.variant += 1;
            if (!convo || !open) {
                if (topic.id === 'rumour') {
                    say(world, dock, 'no_rumour');
                    return;
                }
                kit.toast(t('startrader.cantina.no_talk'), 'info');
                return;
            }
            say(world, dock, topic.id === 'rumour' ? 'rumour_intro' : 'greet');
            if (ctx.sfx) ctx.sfx.play('hail_chime');
            open.call(ctx.actions, 'comm', { convo: convo, sim: null });
        }

        function renderBar(world, dock) {
            clear(barBox);
            barAc = fresh(barAc);
            const npc = bartender(world, dock);
            const cv = ST.screensG.canvas(ctx, BUST_W, BUST_H, 'stt-cantina__bust');
            function paintBust() {
                cv.c2d.clearRect(0, 0, BUST_W, BUST_H);
                if (ctx.portraits) ctx.portraits.draw(cv.c2d, npc.char, 0, BUST_W / 2, BUST_H, BUST_H * 0.92);
            }
            painters.push(paintBust);
            paintBust();
            ST.screensG.observe(cv.el, function () {
                cv.resize(BUST_W, BUST_H);
                paintBust();
            }, barAc.signal);
            const buttons = TOPICS.map(function (topic) {
                const price = topic.id === 'rumour' ? drinkPrice(dock) : null;
                return kit.button({
                    label: price === null ? t(topic.key) : fill('startrader.cantina.rumours_cost', { cost: { cr: price } }),
                    kind: topic.id === 'greet' ? 'primary' : 'secondary',
                    onClick: function () { talk(world, dock, topic); }
                });
            });
            barBox.appendChild(el('div', { className: 'stt-cantina__stage' }, [
                el('div', { className: 'stt-cantina__spot', attrs: { 'aria-hidden': 'true' } }),
                cv.el,
                el('div', { className: 'stt-cantina__plate' }, [
                    el('strong', { className: 'stt-cantina__name', text: npc.name }),
                    el('span', { className: 'stt-cantina__role', text: t('startrader.cantina.bartender_role') })
                ])
            ]));
            bubble = el('p', { className: 'stt-bubble stt-cantina__bubble', text: barLine(world, dock, state.said) });
            barBox.appendChild(el('div', { className: 'stt-cantina__talk' }, [
                bubble,
                el('p', { className: 'stt-label stt-cantina__idle', text: fill('startrader.cantina.bartender_idle', { name: npc.name }) }),
                el('div', { className: 'stt-cantina__buttons' }, buttons)
            ]));
            // crew table, dice and wanted posters
            const doors = ST.screens.crew && ST.screens.crew.doors ? ST.screens.crew.doors(ctx, world, dock, barAc.signal) : null;
            if (doors) barBox.appendChild(doors);
        }

        // ---- cards -----------------------------------------------------------------------------------

        function riskPips(n) {
            const pips = [];
            for (let i = 0; i < PIPS; i++) {
                pips.push(el('span', { className: ['stt-pip', i < n && 'stt-is-on'] }));
            }
            return el('span', {
                className: 'stt-pips', attrs: { role: 'img', 'aria-label': fill('startrader.cantina.risk_label', { n: n }) }
            }, pips);
        }

        function accept(world, dock, c) {
            const res = ST.missions.accept(world, dock, c.id);
            if (ST.screensG.result(ctx, res, 'startrader.cantina.accepted', { title: ctx.text(c.view.title) }, 'mission_accept', 'missions')) {
                render();
            }
        }

        function abandon(world, c) {
            const title = ctx.text(c.view.title);
            const info = abandonInfo(world, c);
            const ask = kit.confirm({
                titleKey: 'startrader.cantina.abandon',
                message: fill(info.key, Object.assign({ title: title }, info.params)),
                danger: true
            });
            Promise.resolve(ask).then(function (yes) {
                if (!yes || sig.aborted) return;
                const w = ctx.world();
                if (!w) return;
                const res = ST.missions.abandon(w, c.id);
                if (ST.screensG.result(ctx, res, 'startrader.cantina.abandoned', { title: title }, 'click', 'missions')) render();
            });
        }

        function renderCard(world, dock, c, mode) {
            const view = c.view || {};
            const isOpen = state.open.has(c.id);
            const meta = [];
            const destName = view.dest && typeof view.dest === 'object' ? view.dest.name : (typeof view.dest === 'string' ? view.dest : null);
            if (destName) {
                meta.push(el('span', { className: 'stt-mcard__dest', text: fill('startrader.cantina.destination', { name: destName }) }));
            }
            meta.push(c.daysLeft === null
                ? kit.badge(t('startrader.cantina.no_deadline'), 'neutral')
                : kit.badge(fill('startrader.cantina.days_left', { days: { days: c.daysLeft } }),
                    c.daysLeft <= 2 ? 'bad' : (c.daysLeft <= 5 ? 'warn' : 'neutral')));
            if (view.state === 'ready') meta.push(kit.badge(t('startrader.cantina.ready'), 'good'));
            if (c.trip) {
                meta.push(el('span', { className: 'stt-mcard__route stt-num', text: c.trip.here
                    ? t('startrader.cantina.route_here')
                    : fill(routeKey(c.trip), { jumps: c.trip.jumps, days: ctx.fmt.num(c.trip.days, 1) }) }));
                if (c.trip.late) meta.push(kit.badge(t('startrader.cantina.route_late'), 'warn'));
            }

            const stats = [
                el('span', { className: 'stt-mcard__stat' }, [
                    el('span', { className: 'stt-label', text: t('startrader.cantina.risk') }),
                    riskPips(c.riskPips)
                ])
            ];
            if (view.cargo && view.cargo.id) {
                stats.push(el('span', { className: 'stt-mcard__stat' }, [
                    el('span', { className: 'stt-label', text: t('startrader.cantina.cargo') }),
                    el('span', { className: 'stt-mcard__cargo' }, [
                        goodsCanvas(view.cargo.id, 28),
                        el('span', { className: 'stt-num', text: fill('startrader.cantina.cargo_qty', { qty: view.cargo.qty }) })
                    ])
                ]));
            }
            if (view.collateral > 0) {
                stats.push(el('span', { className: 'stt-mcard__stat stt-mcard__stat--collateral', attrs: { title: fill('startrader.mission.ui.collateral', { amount: { cr: view.collateral } }) } }, [
                    el('span', { className: 'stt-label', text: t('startrader.cantina.collateral') }),
                    kit.creditsEl(view.collateral)
                ]));
            }
            stats.push(el('span', { className: 'stt-mcard__stat stt-mcard__stat--reward' }, [
                el('span', { className: 'stt-label', text: t('startrader.cantina.reward') }),
                kit.creditsEl(c.reward)
            ]));

            const actions = [
                kit.button({
                    labelKey: isOpen ? 'startrader.cantina.less' : 'startrader.cantina.details',
                    kind: 'ghost', size: 'sm',
                    onClick: function () {
                        if (state.open.has(c.id)) state.open.delete(c.id); else state.open.add(c.id);
                        renderBoard();
                    }
                })
            ];
            if (mode === 'board') {
                actions.push(kit.button({
                    labelKey: 'startrader.cantina.take', kind: 'primary', size: 'sm', disabled: !!view.lock,
                    onClick: function () { accept(ctx.world(), ctx.dock(), c); }
                }));
            } else {
                actions.push(kit.button({
                    labelKey: 'startrader.cantina.abandon', kind: 'danger', size: 'sm',
                    onClick: function () { abandon(ctx.world(), c); }
                }));
            }

            const body = [
                el('div', { className: 'stt-mcard__top' }, [
                    el('h3', { className: 'stt-mcard__title', text: ctx.text(view.title) }),
                    el('span', { className: 'stt-mcard__meta' }, meta)
                ]),
                el('p', { className: 'stt-mcard__brief', text: ctx.text(view.brief) })
            ];
            if (isOpen) {
                body.push(el('p', { className: 'stt-mcard__objective' }, [
                    el('span', { className: 'stt-label', text: t('startrader.cantina.objective') }),
                    el('span', { text: ctx.text(view.objective) })
                ]));
            }
            if (view.lock) body.push(el('p', { className: 'stt-mcard__lock', text: ctx.text(view.lock) }));
            body.push(el('div', { className: 'stt-mcard__stats' }, stats));

            return el('article', {
                className: ['stt-mcard', mode === 'active' && 'stt-is-active', view.state === 'ready' && 'stt-is-ready'],
                data: { mission: c.id }
            }, [
                el('div', { className: 'stt-mcard__giver' }, [
                    faceCanvas(c.portrait, FACE, 'stt-mcard__face'),
                    el('span', { className: 'stt-mcard__from', text: fill('startrader.cantina.posted_by', { name: c.mission.giver && c.mission.giver.name }) })
                ]),
                el('div', { className: 'stt-mcard__body' }, body),
                el('div', { className: 'stt-mcard__foot' }, actions)
            ]);
        }

        // ---- board -----------------------------------------------------------------------------------

        function setTab(id) {
            if (state.tab === id) return;
            state.tab = id;
            if (ctx.sfx) ctx.sfx.play('tab');
            renderBoard();
        }

        function tabButton(id, text) {
            const on = state.tab === id;
            return el('button', {
                className: ['stt-cantina__tab', on && 'stt-is-selected'],
                attrs: { type: 'button', role: 'tab', 'aria-selected': on ? 'true' : 'false' },
                text: text,
                on: { click: function () { setTab(id); } },
                signal: boardAc.signal
            });
        }

        function renderBoard() {
            const world = ctx.world();
            const dock = ctx.dock();
            // Board painters are rebuilt together with the cards; the bartender painter is kept.
            painters = painters.filter(function (fn) { return fn.keep === true; });
            boardAc = fresh(boardAc);
            clear(boardBox);
            if (!world || !dock) return;
            const offers = cards(world, dock);
            const mine = activeCards(world);
            const max = ST.missions.MAX_ACTIVE || 6;
            const list = state.tab === 'active' ? mine : offers;
            const mode = state.tab === 'active' ? 'active' : 'board';
            const items = list.map(function (c) { return renderCard(world, dock, c, mode); });
            if (!items.length) {
                items.push(el('p', {
                    className: 'stt-empty stt-cantina__empty',
                    text: t(mode === 'board' ? 'startrader.cantina.empty_board' : 'startrader.cantina.empty_active')
                }));
            }
            const head = [el('h2', { className: 'stt-cantina__title', text: t('startrader.cantina.board_title') })];
            if (mode === 'board') {
                head.push(el('span', { className: 'stt-label stt-cantina__refresh', text: fill('startrader.cantina.refresh', { days: { days: refreshDays(world) } }) }));
            }
            boardBox.appendChild(el('header', { className: 'stt-cantina__head' }, head.concat([
                el('div', { className: 'stt-cantina__tabs', attrs: { role: 'tablist' } }, [
                    tabButton('board', fill('startrader.cantina.board', { n: offers.length })),
                    tabButton('active', fill('startrader.cantina.active', { n: mine.length, max: max }))
                ])
            ])));
            boardBox.appendChild(el('div', { className: 'stt-cantina__list stt-scroll' }, items));
        }

        function render() {
            const world = ctx.world();
            const dock = ctx.dock();
            painters = [];
            if (barAc) barAc.abort();
            clear(barBox);
            clear(boardBox);
            if (!world || !dock) return;
            setRoom(dock);
            if (!dock.services || !dock.services.cantina) {
                boardBox.appendChild(el('p', { className: 'stt-empty stt-cantina__closed', text: t('startrader.cantina.closed') }));
                return;
            }
            renderBar(world, dock);
            painters.forEach(function (fn) { fn.keep = true; });
            renderBoard();
        }

        return {
            root: rootEl,
            show: function (params) {
                state.tab = params && params.tab === 'active' ? 'active' : 'board';
                state.shown = true;
                state.said = 'greet';
                render();
            },
            hide: function () {
                state.shown = false;
            },
            refresh: function () {
                if (state.shown) render();
            },
            dispose: function () {
                state.shown = false;
                if (unsubArt) unsubArt();
                painters = [];
                bubble = null;
                if (barAc) barAc.abort();
                if (boardAc) boardAc.abort();
                ac.abort();
            }
        };
    }

    // Whole days until the job boards are drawn anew.
    function refreshDays(world) {
        return ST.missionsGen && ST.missionsGen.nextRefresh ? ST.missionsGen.nextRefresh(world) : 1;
    }

    // The key of the route line of a trip: one jump has its own singular text.
    function routeKey(trip) {
        if (trip && trip.here) return 'startrader.cantina.route_here';
        return trip && trip.jumps === 1 ? 'startrader.cantina.route_one' : 'startrader.cantina.route';
    }

    ST.screens.cantina = {
        routeKey: routeKey,
        refreshDays: refreshDays,
        abandonInfo: abandonInfo,
        drinkPrice: drinkPrice,
        create: create,
        room: room,
        bartender: bartender,
        TOPICS: TOPICS,
        card: card,
        cards: cards,
        activeCards: activeCards
    };
})(typeof window !== 'undefined' ? window : globalThis);
