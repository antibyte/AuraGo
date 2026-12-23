/* StarTrader screens-status: the captain's overview (ship, cargo, missions, news, log, ranks), docked or in space. Pure at load time. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    ST.screens = ST.screens || {};

    const SECTIONS = ['ship', 'cargo', 'missions', 'news', 'log', 'ranks'];
    const SLOTS = ['primary', 'secondary', 'turret', 'utility'];
    // Credits marks on the charter bar.
    const MILESTONES = [1000000, 5000000, 15000000, 25000000];
    const TYCOON_MILESTONES = [25000000, 50000000, 75000000];
    const CAREER = ['profit', 'trades', 'jumps', 'kills', 'piracy', 'bounties', 'missions', 'days', 'distance'];
    const TIP_KEYS = {
        buy: 'startrader.status.goals_tip_buy', plan: 'startrader.status.goals_tip_plan',
        land: 'startrader.status.goals_tip_land', sell: 'startrader.status.goals_tip_sell'
    };
    const NEWS_PAGE = 20;
    const LOG_PAGE = 30;

    function G() {
        return ST.screensG;
    }

    // ---- pure model -------------------------------------------------------------------------------

    function manifest(world, dock) {
        const cargo = world.player.cargo || {};
        const cats = ST.goods.CATEGORIES || [];
        const rows = [];
        Object.keys(cargo).forEach(function (id) {
            const e = cargo[id];
            if (!e || !(e.qty > 0)) return;
            let legality = null;
            if (dock) {
                const l = ST.economy.legality(world, dock, id);
                legality = typeof l === 'string' ? l : (l && l.state) || null;
            }
            const known = ST.economy.bestKnown(world, id, 'sell') || [];
            const top = known[0] || null;
            let hot = 0;
            if (typeof e.hot === 'number') hot = Math.max(0, Math.floor(e.hot));
            else if (e.hot) hot = e.qty;
            rows.push({
                id: id, qty: e.qty, avg: Math.round((e.cost || 0) / e.qty), hot: hot, legality: legality,
                best: top ? { dockId: top.dockId, price: top.price, day: top.day } : null
            });
        });
        function catIndex(id) {
            const good = ST.goods.get(id);
            const i = good ? cats.indexOf(good.cat) : -1;
            return i < 0 ? cats.length : i;
        }
        rows.sort(function (a, b) {
            return catIndex(a.id) - catIndex(b.id) || (a.id < b.id ? -1 : (a.id > b.id ? 1 : 0));
        });
        return rows;
    }

    function visitedCounts(world) {
        let systems = 0;
        let galaxies = 0;
        const known = world.known || {};
        Object.keys(known).forEach(function (gk) {
            const n = known[gk] && known[gk].visited ? known[gk].visited.length : 0;
            systems += n;
            if (n > 0) galaxies++;
        });
        return { systems: systems, galaxies: galaxies };
    }

    // ---- screen -----------------------------------------------------------------------------------

    function create(ctx) {
        const g = G();
        const ac = g.scope(ctx);
        const signal = ac.signal;
        const b = g.builder(ctx, signal);
        const h = b.h;
        const state = {
            shown: false, section: 'ship', sim: null, from: 'hub', newsN: NEWS_PAGE, newsOnlyHere: true, logN: LOG_PAGE,
            paints: [], fits: [], busy: false
        };

        const tabBtns = {};
        const tabRow = h('div', { className: 'stt-status-tabs', attrs: { role: 'tablist' } }, SECTIONS.map(function (id, i) {
            tabBtns[id] = h('button', {
                className: 'stt-status-tab', attrs: { type: 'button', role: 'tab' },
                on: { click: function () { g.play(ctx, 'ui.tab'); setSection(id); } }
            }, [h('span', { className: 'stt-status-tabkey', text: String(i + 1) }), h('span', { text: ctx.t('startrader.status.section_' + id) })]);
            return tabBtns[id];
        }));
        const closeBtn = b.btn({ labelKey: 'startrader.status.close', size: 'sm', onClick: function () { close(); } });
        const head = h('header', { className: 'stt-status-head' }, [
            h('h2', { className: 'stt-status-title', text: ctx.t('startrader.status.title') }), tabRow, closeBtn
        ]);
        const body = h('div', { className: 'stt-status-body stt-g-scroll' });
        const rootEl = h('section', { className: 'stt-screen stt-g stt-status' }, [h('div', { className: 'stt-g-scrim' }), h('div', { className: 'stt-status-stage' }, [head, body])]);

        // -- helpers
        function fixed(w, hh, cls) {
            const c = g.canvas(ctx, w, hh, cls);
            c.el.style.width = w + 'px';
            c.el.style.height = hh + 'px';
            return c;
        }

        function addPaint(c, fn) {
            state.paints.push({ c: c, fn: fn });
        }

        function paintAll() {
            state.paints.forEach(function (p) {
                if (!p.c.c2d) return;
                p.c.c2d.clearRect(0, 0, p.c.w, p.c.h);
                try {
                    p.fn(p.c);
                } catch (e) {
                    // missing art leaves an empty frame
                }
            });
        }

        function fitCanvases() {
            state.fits.forEach(function (f) {
                const r = f.box.getBoundingClientRect();
                if (r.width > 0 && r.height > 0) f.c.resize(r.width, r.height);
            });
        }

        const repaint = g.scheduler(function () {
            if (!state.shown) return;
            fitCanvases();
            paintAll();
        }, signal);

        function iconNode(ref, px) {
            const c = fixed(px, px, 'stt-g-icon');
            addPaint(c, function (cc) { g.drawIcon(cc.c2d, ref, 0, 0, cc.w); });
            return c.el;
        }

        function name(key) {
            return ctx.t(key);
        }

        function dateText(day) {
            return ctx.fmt.date(day);
        }

        function note(key) {
            return h('p', { className: 'stt-g-empty', text: ctx.t(key) });
        }

        function kv(labelKey, value, cls) {
            return h('div', { className: 'stt-status-kv' }, [
                h('span', { className: 'stt-status-kv__k', text: ctx.t(labelKey) }),
                h('span', { className: ['stt-status-kv__v', cls || null], text: value })
            ]);
        }

        function meter(label, frac, text, cls) {
            const fill = h('div', { className: ['stt-g-bar__fill', cls || null] });
            fill.style.width = Math.round(Math.max(0, Math.min(1, frac)) * 1000) / 10 + '%';
            return h('div', { className: 'stt-g-spec' }, [
                h('span', { className: 'stt-g-spec__label', text: label }),
                h('div', { className: 'stt-g-bar' }, [fill]),
                h('span', { className: 'stt-g-spec__val', text: text }),
                h('span', { className: 'stt-g-spec__delta' })
            ]);
        }

        // The realised gain of the sales since the last launch (nothing before the first sale of a trip).
        function tripRow(world) {
            const gain = ST.player.tripGain(world);
            if (gain === 0) return null;
            return h('div', { className: ['stt-status-kv', 'stt-status-trip', gain > 0 ? 'stt-ok' : 'stt-warn'], attrs: { 'data-trip': String(gain) } }, [
                h('span', { className: 'stt-status-kv__k', text: ctx.t('startrader.status.trip') }),
                h('span', { className: 'stt-status-kv__v', text: ctx.fill('startrader.fmt.credits', { n: ctx.fmt.signed(gain) }) })
            ]);
        }

        // the captain's goals: the first steps, the tips switch, the long goal and the charter conditions
        function goalsCard(world) {
            const mark = function (ok) { return String.fromCodePoint(ok ? 0x2713 : 0x25cb); };
            const steps = ST.player.firstSteps(world);
            const tipsOff = !!(world.flags && world.flags.tipsOff);
            const tipBtn = h('button', {
                className: 'stt-status-tipbtn', attrs: { type: 'button', 'aria-pressed': tipsOff ? 'true' : 'false' },
                text: ctx.t('startrader.status.goals_hide'),
                on: {
                    click: function () {
                        if (tipsOff) delete world.flags.tipsOff; else world.flags.tipsOff = true;
                        if (ctx.actions && typeof ctx.actions.commit === 'function') ctx.actions.commit('tips'); else render();
                    }
                }
            });
            tipBtn.classList.toggle('stt-on', tipsOff);
            // "Restart help": the ship's computer comes back, on any save
            const resetBtn = ST.guide && typeof ST.guide.reset === 'function' ? h('button', {
                className: 'stt-status-tipbtn', attrs: { type: 'button', 'data-guide-reset': '1' }, text: ctx.t('startrader.guide.reset'),
                on: {
                    click: function () {
                        ST.guide.reset(world);
                        if (ctx.kit && typeof ctx.kit.toast === 'function') ctx.kit.toast({ key: 'startrader.guide.resetDone', params: {} }, 'info');
                        if (ctx.actions && typeof ctx.actions.commit === 'function') ctx.actions.commit('guide'); else render();
                    }
                }
            }) : null;
            const stepRows = steps.map(function (st) {
                return h('li', { className: ['stt-status-step', st.done ? 'stt-done' : null], attrs: { 'data-step': st.id } }, [
                    h('span', { className: 'stt-status-step__mark', text: mark(st.done), attrs: { 'aria-hidden': 'true' } }),
                    h('span', { className: 'stt-status-step__text' }, [
                        h('span', { text: ctx.t('startrader.hub.step.' + st.id) }),
                        st.done || tipsOff ? null : h('span', { className: 'stt-status-step__tip', text: ctx.t(TIP_KEYS[st.id]) })
                    ])
                ]);
            });
            // the long goal: the charter, after the victory the tycoon net worth
            const gl = ST.player.goal(world);
            const tycoon = gl.id === 'tycoon';
            const goal = tycoon ? gl.target : ST.player.K.CHARTER;
            const credits = tycoon ? gl.value : (world.player.credits || 0);
            const fillBar = h('div', { className: 'stt-g-bar__fill' });
            fillBar.style.width = Math.round(Math.max(0, Math.min(1, credits / goal)) * 1000) / 10 + '%';
            // milestones on the bar (the amounts at or above the goal would sit on its end and are left out)
            const ticks = (tycoon ? TYCOON_MILESTONES : MILESTONES).filter(function (m) { return m < goal; }).map(function (m) {
                const tick = h('i', {
                    className: ['stt-g-bar__tick', credits >= m ? 'stt-on' : null],
                    attrs: { 'data-milestone': String(m), title: ctx.fmt.creditsShort(m), 'aria-hidden': 'true' }
                });
                tick.style.left = Math.round(m / goal * 1000) / 10 + '%';
                return tick;
            });
            const shipValue = ST.ships.value(world.player.ship) || 0;
            const dock = ST.player.charterDock(world);
            const checks = dock && !tycoon ? ST.player.charterChecks(world, dock) : [];
            const conds = checks.map(function (c) {
                const label = c.key === 'no_credits'
                    ? ctx.fill('startrader.admin.cond_no_credits', { cr: { cr: goal } })
                    : ctx.t('startrader.admin.cond_' + c.key);
                return h('li', { className: ['stt-status-step', c.ok ? 'stt-done' : null], attrs: { 'data-cond': c.key } }, [
                    h('span', { className: 'stt-status-step__mark', text: mark(c.ok), attrs: { 'aria-hidden': 'true' } }),
                    h('span', { className: 'stt-status-step__text', text: label })
                ]);
            });
            const wonDay = world.flags && typeof world.flags.victory === 'number' ? world.flags.victory : null;
            const charterDone = wonDay === null ? null : h('p', {
                className: 'stt-status-goal__val stt-status-goal__done', attrs: { 'data-goal-done': 'charter' },
                text: ctx.fill('startrader.status.goals_charter_done', { date: dateText(wonDay) })
            });
            const tycoonDone = tycoon && gl.reached ? h('p', {
                className: 'stt-status-goal__val stt-status-goal__done', attrs: { 'data-goal-done': 'tycoon' },
                text: ctx.fill('startrader.status.goals_tycoon_done', { date: dateText(gl.day) })
            }) : null;
            return h('div', { className: 'stt-g-panel stt-status-card stt-status-goals', attrs: { 'data-goal': gl.id } }, [
                h('div', { className: 'stt-status-goals__head' }, [h('h3', { className: 'stt-status-sub', text: ctx.t('startrader.status.goals_title') }), tipBtn, resetBtn]),
                h('div', { className: 'stt-status-goals__cols' }, [
                    h('ul', { className: 'stt-status-steps' }, stepRows),
                    h('div', { className: 'stt-status-goal' }, [
                        h('p', { className: 'stt-status-goal__name', text: ctx.fill(tycoon ? 'startrader.status.goals_tycoon' : 'startrader.status.goals_charter', { cr: { cr: goal } }) }),
                        h('div', { className: 'stt-g-bar', attrs: { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(goal), 'aria-valuenow': String(credits) } }, [fillBar].concat(ticks)),
                        h('p', { className: 'stt-status-goal__val', text: ctx.fill('startrader.status.of', { cur: ctx.fmt.num(credits), max: ctx.fmt.num(goal) }) }),
                        tycoon ? null : h('p', { className: 'stt-status-goal__val stt-status-goal__total', text: ctx.fill('startrader.status.goals_total', { cr: { cr: credits + shipValue } }) }),
                        h('ul', { className: 'stt-status-steps' }, conds),
                        charterDone,
                        tycoonDone
                    ])
                ])
            ]);
        }

        // the berths: who flies along; in port with the way to part with someone
        const people = ST.screensLife ? ST.screensLife.faces(ctx) : null;
        function berthsCard(world) {
            return people && ST.crew && ST.screens.crew && ST.screens.crew.card ? ST.screens.crew.card(ctx, world, { people: people, docked: !state.sim && !!ctx.dock() }) : null;
        }

        // -- sections
        function renderShip(world) {
            const ship = world.player.ship;
            const stats = ST.ships.stats(ship);
            let ent = null;
            if (state.sim && ST.sim && typeof ST.sim.player === 'function') {
                try {
                    ent = ST.sim.player(state.sim);
                } catch (e) {
                    ent = null;
                }
            }
            const hullName = ctx.t(ST.hulls.nameKey(ship.hull));

            const heroC = g.canvas(ctx, 320, 220, 'stt-status-herocanvas');
            const heroBox = h('div', { className: 'stt-status-herobox' }, [heroC.el]);
            state.fits.push({ box: heroBox, c: heroC });
            addPaint(heroC, function (c) {
                g.shipDraw(ctx, c.c2d, ship.hull, 'hero', ST.screens.shipyard.previewLivery(world, ship.hull), c.w / 2, c.h / 2, c.w * 0.86, c.h * 0.86);
            });
            const ins = Number(world.player.insurance) || 0;
            const insured = ins > 0 && ins >= world.day;
            const plate = h('div', { className: 'stt-status-plate' }, [
                h('h3', { className: 'stt-status-shipname', text: ship.name || hullName }),
                h('span', { className: 'stt-status-hullname', text: hullName })
            ]);
            const left = h('div', { className: 'stt-status-shipleft' }, [
                h('div', { className: 'stt-status-hero' }, [heroBox, plate]),
                h('div', { className: 'stt-status-facts' }, [
                    kv('startrader.status.ship_value', ctx.fmt.credits(ST.ships.value(ship))),
                    tripRow(world),
                    h('div', { className: ['stt-status-kv', insured ? 'stt-ok' : 'stt-warn'] }, [
                        h('span', { className: 'stt-status-kv__k', text: ctx.t('startrader.status.insurance') }),
                        h('span', { className: 'stt-status-kv__v', text: insured ? ctx.fill('startrader.status.insured', { date: dateText(ins) }) : ctx.t('startrader.status.uninsured') })
                    ])
                ])
            ]);

            const list = g.specs(stats, null);
            const texts = {};
            const hpNow = ent ? ent.hp : ship.hp;
            const hpMax = ent ? ent.maxHp : stats.hp;
            list.forEach(function (sp) {
                if (sp.stat === 'hp') {
                    sp.value = hpNow;
                    sp.frac = hpMax > 0 ? Math.max(0, Math.min(1, hpNow / hpMax)) : 0;
                    texts.hp = ctx.fill('startrader.status.of', { cur: ctx.fmt.num(Math.floor(hpNow)), max: ctx.fmt.num(Math.round(hpMax)) });
                } else if (sp.stat === 'fuel') {
                    sp.value = ship.fuel;
                    sp.frac = stats.fuel > 0 ? Math.max(0, Math.min(1, ship.fuel / stats.fuel)) : 0;
                    texts.fuel = ctx.fill('startrader.status.of', { cur: ctx.fmt.num(ST.util.round(ship.fuel, 1), 1), max: ctx.fmt.num(ST.util.round(stats.fuel, 1), 1) });
                } else if (sp.stat === 'shield') {
                    const sNow = ent ? ent.shield : stats.shield;
                    const sMax = ent ? ent.maxShield : stats.shield;
                    sp.value = sNow;
                    sp.frac = sMax > 0 ? Math.max(0, Math.min(1, sNow / sMax)) : 0;
                    texts.shield = ctx.fill('startrader.status.of', { cur: ctx.fmt.num(Math.floor(sNow)), max: ctx.fmt.num(Math.round(sMax)) });
                }
            });
            const bars = g.specBars(ctx, b);
            bars.update(list, { ref: null, texts: texts, delta: false });
            const barBox = h('div', { className: 'stt-status-bars' }, [bars.root]);
            // docked, the shields and the energy are full: they come from the ship's own stats
            const enNow = ent ? ent.energy : stats.energy;
            const enMax = ent ? ent.maxEnergy : stats.energy;
            if (enMax > 0) {
                barBox.appendChild(meter(ctx.t('startrader.stat.energy'), enNow / enMax,
                    ctx.fill('startrader.status.of', { cur: ctx.fmt.num(Math.floor(enNow)), max: ctx.fmt.num(Math.round(enMax)) }), 'stt-energy'));
            }

            const fitRows = [];
            const hull = ST.hulls.get(ship.hull);
            SLOTS.forEach(function (slot) {
                for (let i = 0; i < (hull.slots[slot] || 0); i++) {
                    const id = ship.fit && ship.fit[slot] ? ship.fit[slot][i] || null : null;
                    const eq = id ? ST.equipment.get(id) : null;
                    const cap = eq && eq.weapon && eq.weapon.ammo > 0 ? (stats.ammoCap && stats.ammoCap[id]) || ST.screens.outfitter.ammoCap(ship, id) : 0;
                    const kids = [
                        iconNode(eq ? eq.icon : null, 28),
                        h('span', { className: 'stt-status-fit__text' }, [
                            h('span', { className: 'stt-status-fit__slot', text: ctx.fill('startrader.outfit.slot_' + slot, { n: i + 1 }) }),
                            h('span', { className: 'stt-status-fit__item', text: id ? name(ST.equipment.nameKey(id)) : ctx.t('startrader.outfit.empty') })
                        ])
                    ];
                    if (cap > 0) kids.push(h('span', { className: 'stt-status-fit__ammo', text: ctx.fill('startrader.outfit.ammo_count', { n: (ship.ammo && ship.ammo[id]) || 0, cap: cap }) }));
                    fitRows.push(h('div', { className: ['stt-status-fit', id ? null : 'stt-empty-slot'] }, kids));
                }
            });
            const fitBox = h('div', { className: 'stt-status-fits' }, fitRows);
            const right = h('div', { className: 'stt-status-shipright' }, [
                h('div', { className: 'stt-g-panel stt-status-card' }, [barBox]),
                h('div', { className: 'stt-g-panel stt-status-card' }, [h('h3', { className: 'stt-status-sub', text: ctx.t('startrader.status.fittings') }), fitBox]),
                berthsCard(world)
            ]);
            body.appendChild(h('div', { className: 'stt-status-shipwrap' }, [goalsCard(world), h('div', { className: 'stt-status-ship' }, [left, right])]));
        }

        function ageLabel(day) {
            const days = g.ageDays(ctx.world(), day);
            return days < 1 ? ctx.t('startrader.status.today') : ctx.fill('startrader.status.age', { days: days });
        }

        function renderCargo(world) {
            const dock = ctx.dock();
            const rows = manifest(world, dock);
            const stats = ST.ships.stats(world.player.ship);
            const used = ST.ships.cargoUsed(world.player, world);
            const free = ST.ships.cargoFree(world.player, world);
            const frag = [];
            if (!rows.length) {
                frag.push(note('startrader.status.cargo_empty'));
            } else {
                const cols = [ctx.t('startrader.status.col_good'), ctx.t('startrader.status.col_qty'), ctx.t('startrader.status.avg_cost')];
                if (dock) cols.push(ctx.t('startrader.status.here'));
                cols.push(ctx.t('startrader.status.best_sell'));
                frag.push(h('div', { className: ['stt-status-crow', 'stt-status-chead', dock ? null : 'stt-nohere'] }, cols.map(function (c) {
                    return h('span', { text: c });
                })));
                rows.forEach(function (r) {
                    const good = ST.goods.get(r.id);
                    const cells = [
                        h('span', { className: 'stt-status-cgood' }, [iconNode(good ? good.icon : null, 36), h('span', { className: 'stt-status-cname', text: name(ST.goods.nameKey(r.id)) })]),
                        h('span', { className: 'stt-status-cqty', text: ctx.fmt.num(r.qty) }),
                        h('span', { className: 'stt-status-cavg', text: ctx.fmt.credits(r.avg) })
                    ];
                    if (dock) {
                        cells.push(h('span', { className: 'stt-status-chere' }, r.legality
                            ? [h('span', { className: ['stt-status-legal', 'stt-lg-' + r.legality], text: ctx.t('startrader.status.legality_' + r.legality) })] : []));
                    }
                    let bestText = ctx.t('startrader.status.no_best');
                    if (r.best) {
                        const where = ST.galaxy.dock(world.seed, r.best.dockId);
                        bestText = ctx.fill('startrader.status.best_line', {
                            dock: where ? where.name : r.best.dockId, price: ctx.fmt.credits(r.best.price), age: ageLabel(r.best.day)
                        });
                    }
                    const tail = [h('span', { className: 'stt-status-cbest', text: bestText })];
                    if (r.hot > 0) tail.push(h('span', { className: 'stt-status-hot', text: ctx.fill('startrader.status.hot', { n: r.hot }) }));
                    cells.push(h('span', { className: 'stt-status-ctail' }, tail));
                    frag.push(h('div', { className: ['stt-status-crow', dock ? null : 'stt-nohere'] }, cells));
                });
            }
            const fillBar = h('div', { className: 'stt-g-bar__fill' });
            fillBar.style.width = (stats.cargo > 0 ? Math.min(100, Math.round(used / stats.cargo * 1000) / 10) : 0) + '%';
            frag.push(h('div', { className: 'stt-status-cfoot' }, [
                h('div', { className: 'stt-g-bar' }, [fillBar]),
                h('span', { className: 'stt-status-cused', text: ctx.fill('startrader.status.cargo_used', { used: ctx.fmt.num(used), cap: ctx.fmt.num(stats.cargo), free: ctx.fmt.num(Math.max(0, free)) }) })
            ]));
            body.appendChild(h('div', { className: 'stt-status-cargo' }, frag));
        }

        function textOf(ref) {
            if (ref === null || ref === undefined) return '';
            return typeof ref === 'string' ? ref : ctx.text(ref);
        }

        function renderMissions(world) {
            const cantina = ST.screens.cantina;
            const cards = cantina && typeof cantina.activeCards === 'function' ? cantina.activeCards(world) : [];
            if (!cards.length) {
                body.appendChild(note('startrader.status.no_missions'));
                return;
            }
            const docked = !!ctx.dock();
            const list = h('div', { className: 'stt-status-missions' });
            cards.forEach(function (card) {
                const view = card.view || {};
                const portrait = fixed(64, 64, 'stt-status-portrait');
                addPaint(portrait, function (c) {
                    if (ctx.portraits && typeof ctx.portraits.draw === 'function') ctx.portraits.draw(c.c2d, card.portrait, 0, c.w / 2, c.h - 2, c.h * 0.96);
                });
                const title = textOf(view.title);
                const meta = [];
                const dest = view.dest ? (typeof view.dest === 'string' ? view.dest : (view.dest.name || textOf(view.dest))) : '';
                if (dest) meta.push(h('span', { className: 'stt-status-mdest', text: dest }));
                if (card.daysLeft !== null && card.daysLeft !== undefined) {
                    meta.push(h('span', { className: 'stt-status-mdays', text: ctx.fill('startrader.status.days_left', { days: ctx.fmt.num(card.daysLeft, Number.isInteger(card.daysLeft) ? 0 : 1) }) }));
                }
                const pips = [];
                for (let i = 0; i < 5; i++) pips.push(h('i', { className: ['stt-status-pip', i < card.riskPips ? 'stt-on' : null] }));
                meta.push(h('span', { className: 'stt-status-risk', attrs: { title: ctx.t('startrader.status.risk') } }, pips));
                if (view.cargo && view.cargo.id) {
                    meta.push(h('span', { className: 'stt-status-mcargo', text: ctx.fill('startrader.status.mission_cargo', { n: view.cargo.qty, good: name(ST.goods.nameKey(view.cargo.id)) }) }));
                }
                const tail = [h('span', { className: 'stt-status-mreward', text: ctx.fmt.credits(card.reward) })];
                if (docked) {
                    tail.push(b.btn({ labelKey: 'startrader.status.abandon', size: 'sm', kind: 'danger', onClick: function () { abandon(card, title); } }));
                }
                list.appendChild(h('article', { className: 'stt-g-panel stt-status-mission' }, [
                    portrait.el,
                    h('div', { className: 'stt-status-mtext' }, [
                        h('h3', { className: 'stt-status-mtitle', text: title }),
                        h('p', { className: 'stt-status-mbrief', text: textOf(view.brief) }),
                        h('p', { className: 'stt-status-mobj', text: textOf(view.objective) }),
                        h('div', { className: 'stt-status-mmeta' }, meta)
                    ]),
                    h('div', { className: 'stt-status-mside' }, tail)
                ]));
            });
            body.appendChild(list);
        }

        function abandon(card, title) {
            if (state.busy) return;
            state.busy = true;
            // the cost, as missions.js applies it when a job fails: the collateral is forfeited, the issuer's reputation falls
            const cost = ST.player.abandonCost(ctx.world(), card.mission);
            const bodyKey = cost.collateral > 0 ? 'startrader.status.abandon_body_collateral' : 'startrader.status.abandon_body';
            const bodyText = ctx.fill(bodyKey, { title: title, amount: { cr: cost.collateral }, rep: cost.rep, faction: { faction: cost.faction } });
            g.confirm(ctx, 'startrader.status.abandon', bodyText, { danger: true }).then(function (ok) {
                state.busy = false;
                if (!ok || !state.shown || signal.aborted) return;
                const w = ctx.world();
                if (!w) return;
                const res = ST.missions.abandon(w, card.id);
                if (g.result(ctx, res, 'startrader.status.abandoned', { title: title }, 'ui.click', 'missions')) render();
            });
        }

        function renderNews(world) {
            const all = Array.isArray(world.news) ? world.news : [];
            const items = state.newsOnlyHere ? all.filter(function (n) { return n.g === world.loc.g; }) : all;
            const chip = b.btn({
                labelKey: 'startrader.status.news_galaxy', size: 'sm', className: state.newsOnlyHere ? 'stt-sel' : null,
                onClick: function () { state.newsOnlyHere = !state.newsOnlyHere; state.newsN = NEWS_PAGE; render(); }
            });
            chip.setAttribute('aria-pressed', state.newsOnlyHere ? 'true' : 'false');
            const frag = [h('div', { className: 'stt-status-filter' }, [chip])];
            if (!items.length) frag.push(note('startrader.status.news_empty'));
            items.slice(0, state.newsN).forEach(function (n) {
                let pic;
                if (n.art) {
                    const c = fixed(96, 54, 'stt-status-newsart');
                    addPaint(c, function (cc) { (ctx.art || ST.art).draw(cc.c2d, 'event-' + n.art, 0, 0, 0, 96, 54, { fit: 'cover' }); });
                    pic = c.el;
                } else {
                    pic = h('span', { className: 'stt-status-newsnone' });
                }
                frag.push(h('article', { className: 'stt-g-panel stt-status-news' }, [
                    pic,
                    h('div', { className: 'stt-status-newstext' }, [
                        h('span', { className: 'stt-status-date', text: dateText(n.day) }),
                        h('p', { className: 'stt-status-newsline', text: ctx.text(n.text) })
                    ])
                ]));
            });
            if (items.length > state.newsN) {
                frag.push(b.btn({ labelKey: 'startrader.status.more', size: 'sm', onClick: function () { state.newsN += NEWS_PAGE; render(); } }));
            }
            body.appendChild(h('div', { className: 'stt-status-newslist' }, frag));
        }

        function renderLog(world) {
            const items = Array.isArray(world.log) ? world.log : [];
            const frag = [];
            if (!items.length) frag.push(note('startrader.status.log_empty'));
            items.slice(0, state.logN).forEach(function (e) {
                frag.push(h('div', { className: 'stt-status-logrow' }, [
                    h('span', { className: 'stt-status-date', text: dateText(e.day) }),
                    h('span', { className: 'stt-status-logtext', text: ctx.text(e.text) })
                ]));
            });
            if (items.length > state.logN) frag.push(b.btn({ labelKey: 'startrader.status.more', size: 'sm', onClick: function () { state.logN += LOG_PAGE; render(); } }));
            body.appendChild(h('div', { className: 'stt-status-loglist' }, frag));
        }

        function rankCard(titleKey, rank, credits, extra) {
            const fill = h('div', { className: 'stt-g-bar__fill' });
            fill.style.width = Math.round(Math.max(0, Math.min(1, rank.progress || 0)) * 1000) / 10 + '%';
            const next = rank.next === null || rank.next === undefined
                ? ctx.t('startrader.status.rank_max')
                : ctx.fill('startrader.status.rank_next', { n: credits ? ctx.fmt.credits(rank.next) : ctx.fmt.num(rank.next) });
            return h('article', { className: 'stt-g-panel stt-status-rank' }, [
                h('span', { className: 'stt-status-ranklabel', text: ctx.t(titleKey) }),
                h('strong', { className: 'stt-status-rankname', text: ctx.t(rank.key) }),
                h('div', { className: 'stt-g-bar' }, [fill]),
                h('span', { className: 'stt-status-ranknext', text: next }),
                extra ? h('span', { className: 'stt-status-ranknext stt-status-bonus', text: extra }) : null
            ]);
        }

        // The non-zero effects of the notoriety n, as { good, bad } lists (numbers match the sim, dialogue, law, economy and loan rules).
        // Pirates, bluff, traders and police change a chance, so they are percentage points; numbers use the locale formatter.
        function notorietyEffects(n) {
            const f = function (key, v) { return ctx.fill(key, { n: ctx.fmt.num(v, Number.isInteger(v) ? 0 : 1) }); };
            const out = { good: [], bad: [] };
            if (n <= 0) return out;
            out.good.push(f('startrader.status.noto_fx_pirates', Math.round(n / 2)));
            out.good.push(f('startrader.status.noto_fx_toll', Math.round(n / 3)));
            out.good.push(f('startrader.status.noto_fx_bluff', Math.round(0.4 * n)));
            out.good.push(f('startrader.status.noto_fx_traders', Math.round(n / 2)));
            // hotSaleFactor adds 0.08 * n / 100 to the back-room factor HOT_BACK, so the price rises by 0.08 * n / HOT_BACK percent
            const hotBack = ST.economy && ST.economy.K && ST.economy.K.HOT_BACK > 0 ? ST.economy.K.HOT_BACK : 0.9;
            const fence = Math.round(0.08 * n / hotBack);
            if (fence > 0) out.good.push(f('startrader.status.noto_fx_fence', fence));
            out.bad.push(f('startrader.status.noto_fx_police', Math.round(0.4 * n)));
            out.bad.push(f('startrader.status.noto_fx_hunters', Math.round((1 + n / 50) * 10) / 10));
            if (n >= 50) out.bad.push(ctx.t('startrader.status.noto_fx_hunters_offender'));
            if (Math.round(n / 2) > 0) out.bad.push(f('startrader.status.noto_fx_loans', Math.round(n / 2)));
            return out;
        }

        function effectGroups(n) {
            const fx = notorietyEffects(n);
            const nodes = [];
            [['good', 'startrader.status.noto_adv'], ['bad', 'startrader.status.noto_dis']].forEach(function (g) {
                if (!fx[g[0]].length) return;
                nodes.push(h('span', { className: 'stt-status-fxhead stt-status-fxhead--' + g[0], text: ctx.t(g[1]) }));
                nodes.push(h('ul', { className: 'stt-status-effects stt-status-effects--' + g[0] }, fx[g[0]].map(function (t) { return h('li', { text: t }); })));
            });
            return nodes;
        }

        function bountyNote() {
            const bonus = ST.law && typeof ST.law.bountyBonus === 'function' ? Number(ST.law.bountyBonus(ctx.world())) || 0 : 0;
            return bonus > 0 ? ctx.fill('startrader.status.bounty_bonus', { n: ctx.fmt.num(bonus) }) : null;
        }

        function renderRanks(world) {
            const r = ST.player.ranks(world);
            const player = world.player;
            const notoriety = Math.max(0, Math.min(100, Number(r.notoriety) || 0));
            const nfill = h('div', { className: 'stt-g-bar__fill stt-danger' });
            nfill.style.width = notoriety + '%';
            const cards = h('div', { className: 'stt-status-ranks' }, [
                rankCard('startrader.status.rank_trade', r.trade, true),
                rankCard('startrader.status.rank_combat', r.combat, false, bountyNote()),
                h('article', { className: 'stt-g-panel stt-status-rank' }, [
                    h('span', { className: 'stt-status-ranklabel', text: ctx.t('startrader.status.notoriety') }),
                    h('strong', { className: 'stt-status-rankname', text: ctx.fmt.num(notoriety) }),
                    h('div', { className: 'stt-g-bar' }, [nfill]),
                    h('span', { className: 'stt-status-ranknext', text: ctx.t(notoriety >= 80 ? 'startrader.status.noto_tier_3' : notoriety >= 50 ? 'startrader.status.noto_tier_2' : notoriety >= 20 ? 'startrader.status.noto_tier_1' : 'startrader.status.noto_tier_0') }),
                    h('span', { className: 'stt-status-ranknext', text: ctx.t('startrader.status.notoriety_note') }),
                    h('div', { className: 'stt-status-fxbox' }, effectGroups(notoriety))
                ])
            ]);
            const counts = visitedCounts(world);
            const cells = [h('div', { className: 'stt-status-stat stt-status-worth' }, [
                h('span', { className: 'stt-status-stat__k', text: ctx.t('startrader.status.net_worth') }),
                h('strong', { className: 'stt-status-stat__v', text: ctx.fmt.credits(ST.player.netWorth(world)) })
            ])];
            CAREER.forEach(function (k) {
                const v = Number((player.stats || {})[k]) || 0;
                cells.push(h('div', { className: 'stt-status-stat' }, [
                    h('span', { className: 'stt-status-stat__k', text: ctx.t('startrader.status.stat_' + k) }),
                    h('strong', { className: 'stt-status-stat__v', text: k === 'profit' ? ctx.fmt.credits(v) : ctx.fmt.num(v) })
                ]));
            });
            ['systems', 'galaxies'].forEach(function (k) {
                cells.push(h('div', { className: 'stt-status-stat' }, [
                    h('span', { className: 'stt-status-stat__k', text: ctx.t('startrader.status.stat_' + k) }),
                    h('strong', { className: 'stt-status-stat__v', text: ctx.fmt.num(counts[k]) })
                ]));
            });
            body.appendChild(h('div', { className: 'stt-status-rankspage' }, [cards, h('div', { className: 'stt-status-career' }, cells)]));
        }

        // -- render
        function render() {
            const world = ctx.world();
            state.paints = [];
            state.fits = [];
            if (people) people.clear();
            body.replaceChildren();
            SECTIONS.forEach(function (id) {
                const on = id === state.section;
                tabBtns[id].classList.toggle('stt-sel', on);
                tabBtns[id].setAttribute('aria-selected', on ? 'true' : 'false');
            });
            rootEl.dataset.section = state.section;
            if (!world || !world.player) {
                body.appendChild(note('startrader.status.no_game'));
                return;
            }
            try {
                if (state.section === 'ship') renderShip(world);
                else if (state.section === 'cargo') renderCargo(world);
                else if (state.section === 'missions') renderMissions(world);
                else if (state.section === 'news') renderNews(world);
                else if (state.section === 'log') renderLog(world);
                else renderRanks(world);
            } catch (e) {
                body.replaceChildren(note('startrader.reason.generic'));
                if (root.console && root.console.error) root.console.error('startrader status', e);
            }
            fitCanvases();
            paintAll();
            repaint();
            markMore();
        }

        function setSection(id) {
            if (SECTIONS.indexOf(id) < 0) return;
            state.section = id;
            body.scrollTop = 0;
            render();
        }

        function close() {
            if (ctx.actions && typeof ctx.actions.back === 'function') ctx.actions.back();
        }

        // a fade at the lower edge says that the page goes on below, until its end is reached
        function markMore() {
            body.classList.toggle('stt-is-more', body.scrollHeight - body.clientHeight - body.scrollTop > 4);
        }
        body.addEventListener('scroll', markMore, { passive: true, signal: signal });
        g.observe(body, function () { markMore(); repaint(); }, signal);
        const unsubs = [];
        [ctx.art, ctx.shipArt, ctx.portraits].forEach(function (mod) {
            try {
                if (mod && typeof mod.onChange === 'function') unsubs.push(mod.onChange(repaint));
            } catch (e) {
                // lazy art is optional
            }
        });

        // -- screen interface
        function show(params) {
            const p = params || {};
            state.shown = true;
            state.sim = p.sim || null;
            state.from = p.from || 'hub';
            rootEl.classList.toggle('stt-is-hosted', state.from === 'hub');
            state.section = SECTIONS.indexOf(p.section) >= 0 ? p.section : 'ship';
            state.newsN = NEWS_PAGE;
            state.logN = LOG_PAGE;
            render();
        }

        function hide() {
            state.shown = false;
        }

        function refresh() {
            if (!state.shown) return;
            const top = body.scrollTop;
            render();
            body.scrollTop = top;
        }

        function dispose() {
            hide();
            if (people) people.clear();
            unsubs.forEach(function (fn) { if (typeof fn === 'function') fn(); });
            unsubs.length = 0;
            ac.abort();
        }

        function key(ev) {
            if (!state.shown || ev.ctrlKey || ev.metaKey || ev.altKey) return false;
            const k = ev.key;
            if (k === 'Escape' || k === 'i' || k === 'I') {
                close();
                return true;
            }
            // docked, the digits belong to the hub's tabs (they are printed there); the sections use the arrow keys
            if (state.from === 'hub') {
                if (k === 'ArrowLeft' || k === 'ArrowRight') {
                    const at = SECTIONS.indexOf(state.section) + (k === 'ArrowRight' ? 1 : -1);
                    g.play(ctx, 'ui.tab');
                    setSection(SECTIONS[(at + SECTIONS.length) % SECTIONS.length]);
                    return true;
                }
                return false;
            }
            const n = Number(k);
            if (n >= 1 && n <= SECTIONS.length && k.length === 1) {
                g.play(ctx, 'ui.tab');
                setSection(SECTIONS[n - 1]);
                return true;
            }
            return false;
        }

        return { root: rootEl, show: show, hide: hide, refresh: refresh, dispose: dispose, key: key };
    }

    ST.screens.status = { create: create, manifest: manifest, SECTIONS: SECTIONS };
})(typeof window !== 'undefined' ? window : globalThis);
