/* StarTrader admin office: legal standing, reputation, bank, insurance, bounties, marque, gate pass and charter. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    ST.screens = ST.screens || {};

    const OFFICIALS = ['o-human-1', 'o-chitari-1', 'o-synth-1'];
    const LOANS = [1000, 5000, 20000];
    const REPAY_STEP = 1000;
    const INSOLVENT_DAYS = 90;
    const FACE_W = 132;
    const FACE_H = 150;
    const STATE_TONE = { clean: 'good', offender: 'warn', wanted: 'bad', fugitive: 'bad' };
    const SHADY_GOV = { anarchy: true, pirate: true };

    // ---- pure model ------------------------------------------------------------------------------------

    function byKey(a, b) {
        return a < b ? -1 : (a > b ? 1 : 0);
    }

    function insuranceUntil(player) {
        const ins = player.insurance;
        if (typeof ins === 'number') return ins;
        return ins && typeof ins.until === 'number' ? ins.until : 0;
    }

    // The staff member of this dock with a face that fits the room. A face swap also draws a name of the new species.
    function official(world, dock) {
        const npc = ST.npc.staff(world.seed, dock, 'official');
        if (npc && OFFICIALS.indexOf(npc.char) >= 0) return npc;
        const key = String(dock && dock.id);
        const copy = Object.assign({ seed: ST.rng.hash32(key), role: 'official', name: '', species: '', temper: ST.species.TEMPERS[0] }, npc || {});
        copy.char = OFFICIALS[ST.rng.hash32(key) % OFFICIALS.length];
        const row = ST.species && ST.species.CHARACTERS && ST.species.CHARACTERS[copy.char];
        if (row && row.species) copy.species = row.species;
        copy.name = ST.names.person(ST.rng.stream(world.seed, 'staff-swap', key, 'official'), copy.species);
        return copy;
    }

    function legalRows(world, owner) {
        const seed = world.seed;
        const player = world.player;
        const keys = {};
        ST.factions.list(seed, world.loc.g).forEach(function (f) { keys[f.key] = true; });
        Object.keys(player.legal || {}).forEach(function (k) { keys[k] = true; });
        if (owner) keys[owner.key] = true;
        const rows = [];
        Object.keys(keys).sort(byKey).forEach(function (key) {
            const faction = ST.factions.get(seed, key);
            if (!faction) return;
            const isOwner = !!owner && key === owner.key;
            const s = ST.law.status(world, key);
            if (s.state === 'clean' && !isOwner) return;
            rows.push({
                faction: faction, state: s.state, fine: s.fine | 0, bounty: s.bounty | 0,
                payable: isOwner && s.fine > 0
            });
        });
        rows.sort(function (a, b) {
            const ao = owner && a.faction.key === owner.key ? 0 : 1;
            const bo = owner && b.faction.key === owner.key ? 0 : 1;
            return (ao - bo) || byKey(a.faction.key, b.faction.key);
        });
        return rows;
    }

    function repRows(world) {
        const seed = world.seed;
        const player = world.player;
        const local = {};
        const rows = [];
        ST.factions.list(seed, world.loc.g).forEach(function (f) {
            local[f.key] = true;
            const value = ST.player.rep(world, f.key);
            rows.push({ faction: f, value: value, band: ST.screensG.repBand(value), elsewhere: false, tier: f.kind === 'major' ? ST.player.repTier(world, f.key) : -1 });
        });
        const far = [];
        Object.keys(player.rep || {}).forEach(function (key) {
            if (local[key]) return;
            const value = ST.player.rep(world, key);
            if (Math.abs(value) < 1) return;
            const f = ST.factions.get(seed, key);
            if (f) far.push({ faction: f, value: value, band: ST.screensG.repBand(value), elsewhere: true, tier: f.kind === 'major' ? ST.player.repTier(world, f.key) : -1 });
        });
        const order = function (a, b) { return (b.value - a.value) || byKey(a.faction.key, b.faction.key); };
        return rows.sort(order).concat(far.sort(order));
    }

    function marqueRows(world, dock, owner) {
        if (!owner || owner.kind !== 'major') return [];
        const seed = world.seed;
        const g = world.loc.g;
        const diplo = ST.world.diplo(world);
        const rows = [];
        (ST.diplomacy.enemiesOf(diplo, owner.index) || []).forEach(function (e) {
            if (!ST.diplomacy.atWar(diplo, owner.index, e)) return;
            const vsKey = 'g' + g + '-f' + e;
            const vs = ST.factions.get(seed, vsKey);
            if (!vs) return;
            const q = ST.law.marqueQuote(world, dock, vsKey) || { ok: false, price: 0, reason: null };
            rows.push({
                vs: vs, vsKey: vsKey, price: q.price | 0, ok: !!q.ok, reason: q.reason || null,
                held: !!ST.law.hasMarque(world, owner.key, vsKey)
            });
        });
        return rows;
    }

    // What moves the daily rate the most: the factor names of the quote, strongest first (at most three).
    function rateDrivers(quote) {
        return Object.keys(quote.factors).map(function (k) { return { k: k, d: Math.abs(quote.factors[k] - 1) }; })
            .filter(function (x) { return x.d >= 0.03; })
            .sort(function (a, b) { return b.d - a.d || byKey(a.k, b.k); })
            .slice(0, 3).map(function (x) { return x.k; });
    }

    function bankModel(world, dock, ownerKey, prices) {
        const player = world.player;
        const debt = player.debt | 0;
        const quote = ST.player.loanQuote(world, ownerKey);
        const lenderKey = debt > 0 ? ST.player.debtLender(world) : null;
        const lender = lenderKey ? ST.factions.get(world.seed, lenderKey) : null;
        const rateNow = debt > 0 ? ST.player.loanRate(world) : null;
        const blockedFrom = world.flags && typeof world.flags.insolvent === 'number' ? world.flags.insolvent + INSOLVENT_DAYS : 0;
        const insolvency = debt > 0 && typeof ST.player.insolvencyQuote === 'function' ? ST.player.insolvencyQuote(world, dock) : null;
        return {
            arrears: debt > 0 && rateNow === 0, ceiling: typeof ST.player.debtCeiling === 'function' ? ST.player.debtCeiling(world) : 0,
            noLoansUntil: world.day < blockedFrom ? blockedFrom : null, insolvency: insolvency,
            debt: debt, loanLimit: ST.player.loanLimit(world), credits: player.credits | 0,
            interest: prices.interest, rateHere: quote.rate, rateNow: rateNow, lender: lender ? lender.name : null,
            drivers: rateDrivers(quote), moves: debt > 0 && lenderKey !== ownerKey,
            cheaper: debt > 0 && quote.rate < rateNow
        };
    }

    function ownerKeyOf(world, dock) {
        const k = (dock && dock.clan) || ST.diplomacy.ownerKey(world.seed, ST.world.diplo(world), world.loc.s);
        return k || null;
    }

    function model(world, dock) {
        const seed = world.seed;
        const player = world.player;
        const priced = ST.player.prices(world, dock);
        const prices = priced || { interest: 0, insurance: 0, gatePass: 0, charter: 0 };
        const ownerKey = ownerKeyOf(world, dock);
        const owner = ownerKey ? ST.factions.get(seed, ownerKey) : null;
        const until = insuranceUntil(player);
        const active = until > 0 && until >= world.day;
        const forgeKey = owner ? owner.key : null;
        const quote = ST.law.forgeQuote ? (ST.law.forgeQuote(world, dock, forgeKey) || {}) : {};
        const claims = ST.law.payableClaims ? ST.law.payableClaims(world, dock) : 0;
        return {
            owner: owner,
            official: official(world, dock),
            shady: !!dock && (!!SHADY_GOV[dock.government] || !!(dock.services && dock.services.blackMarket)),
            refused: !!owner && ST.law.status(world, owner.key).state === 'fugitive',
            legal: legalRows(world, owner),
            rep: repRows(world),
            bank: bankModel(world, dock, ownerKey, prices),
            insurance: { active: active, until: active ? until : null, price: prices.insurance },
            marque: marqueRows(world, dock, owner),
            gate: {
                owned: !!(player.passes && player.passes.gate),
                price: dock && typeof ST.player.gatePassPrice === 'function' ? ST.player.gatePassPrice(world, dock) : prices.gatePass,
                base: prices.gatePass
            },
            charter: { price: prices.charter, affordable: !!priced && (player.credits | 0) >= prices.charter, checks: dock ? ST.player.charterChecks(world, ST.player.charterDock(world) || dock) : [] },
            prices: prices,
            forgeKey: forgeKey,
            forge: { available: !!quote.available, cost: quote.cost | 0 },
            claims: claims
        };
    }

    // ---- screen ------------------------------------------------------------------------------------------

    function create(ctx) {
        const el = ctx.el;
        const kit = ctx.kit;
        const t = ctx.t;
        const fill = ctx.fill;
        const G = function () { return ST.screensG; };
        const ac = new AbortController();
        const sig = ac.signal;
        if (ctx.signal) {
            if (ctx.signal.aborted) ac.abort();
            else ctx.signal.addEventListener('abort', function () { ac.abort(); }, { once: true, signal: sig });
        }

        const state = { shown: false, repay: 0, said: 'greet', variant: 0 };
        let painters = [];
        // the observers of the canvases of one build end when the screen is rebuilt
        let buildAc = null;

        const roomBox = el('div', { className: 'stt-admin__room', attrs: { 'aria-hidden': 'true' } });
        const headBox = el('header', { className: 'stt-admin__head' });
        const gridBox = el('div', { className: 'stt-admin__grid stt-scroll' });
        const rootEl = el('section', { className: 'stt-screen stt-g stt-admin' }, [
            roomBox,
            el('div', { className: 'stt-admin__shade', attrs: { 'aria-hidden': 'true' } }),
            el('div', { className: 'stt-admin__layout' }, [headBox, gridBox])
        ]);

        const unsubArt = ctx.art && ctx.art.onChange ? ctx.art.onChange(function () {
            if (state.shown) painters.forEach(function (fn) { fn(); });
        }) : null;

        function clear(node) {
            while (node.firstChild) node.removeChild(node.firstChild);
        }

        function credits(n) {
            return ctx.fmt.credits(n);
        }

        // says: the official's reaction { ok, fail } as ST.npc.STAFF_SITUATIONS.official ids.
        function done(res, okKey, okParams, sfx, tag, says) {
            const ok = G().result(ctx, res, okKey, okParams, sfx, tag);
            const next = says ? (ok ? says.ok : says.fail) : null;
            if (next) {
                state.said = next;
                state.variant += 1;
            }
            if (ok || next) render();
        }

        function officialLine(m, world) {
            let situation = state.said;
            if (situation === 'greet' && m.owner) {
                const st = ST.law.status(world, m.owner.key).state;
                if (st === 'wanted' || st === 'fugitive') situation = 'wanted';
            }
            let ref = null;
            try {
                ref = ST.npc.line(m.official, situation, { v: state.variant });
            } catch (e) {
                ref = null;
            }
            return ref ? ctx.text(ref) : '';
        }

        // ---- building blocks ------------------------------------------------------------------------

        function card(cls, titleKey, children) {
            const p = kit.panel({ titleKey: titleKey, className: 'stt-adm stt-adm--' + cls });
            children.forEach(function (c) { if (c) p.body.appendChild(c); });
            return p.root;
        }

        function emblem(faction, px) {
            const cv = G().canvas(ctx, px, px, 'stt-emblem');
            function paint() {
                if (!cv.c2d) return;
                cv.c2d.clearRect(0, 0, px, px);
                G().drawEmblem(cv.c2d, faction, 0, 0, px);
            }
            painters.push(paint);
            paint();
            G().observe(cv.el, function () {
                cv.resize(px, px);
                paint();
            }, buildAc.signal);
            return cv.el;
        }

        function kv(labelKey, value) {
            return el('div', { className: 'stt-adm__kv' }, [
                el('span', { className: 'stt-label', text: t(labelKey) }),
                typeof value === 'string' ? el('span', { className: 'stt-num', text: value }) : value
            ]);
        }

        function note(text, cls) {
            return el('p', { className: ['stt-adm__note', cls], text: text });
        }

        function bare(n) {
            return n > 0 ? credits(n) : '—';
        }

        // ---- header -----------------------------------------------------------------------------------

        function talkOfficial(world, dock) {
            let convo = null;
            try {
                convo = ST.dialogue.portTalk(world, dock, 'official', 'greet');
            } catch (e) {
                convo = null;
            }
            const open = ctx.actions.openOverlay || ctx.actions.overlay;
            if (!convo || !open) {
                kit.toast(t('startrader.admin.no_talk'), 'info');
                return;
            }
            state.said = 'greet';
            state.variant += 1;
            render();
            if (ctx.sfx) ctx.sfx.play('hail_chime');
            open.call(ctx.actions, 'comm', { convo: convo, sim: null });
        }

        function renderHead(m, world, dock) {
            clear(headBox);
            const cv = G().canvas(ctx, FACE_W, FACE_H, 'stt-admin__bust');
            function paint() {
                cv.c2d.clearRect(0, 0, FACE_W, FACE_H);
                if (ctx.portraits) ctx.portraits.draw(cv.c2d, m.official.char, 0, FACE_W / 2, FACE_H, FACE_H * 0.96);
            }
            painters.push(paint);
            paint();
            G().observe(cv.el, function () {
                cv.resize(FACE_W, FACE_H);
                paint();
            }, buildAc.signal);
            const title = m.owner
                ? fill('startrader.admin.title', { faction: m.owner.name })
                : t('startrader.admin.title_free');
            headBox.appendChild(el('div', { className: 'stt-admin__face' }, [cv.el]));
            headBox.appendChild(el('div', { className: 'stt-admin__who' }, [
                el('span', { className: 'stt-label', text: t('startrader.admin.office') }),
                el('h2', { className: 'stt-admin__title', text: title }),
                el('span', { className: 'stt-admin__official', text: fill('startrader.admin.official', { name: m.official.name }) }),
                el('p', { className: 'stt-bubble stt-admin__speech', text: officialLine(m, world) })
            ]));
            if (m.owner) headBox.appendChild(el('div', { className: 'stt-admin__crest' }, [emblem(m.owner, 56)]));
            headBox.appendChild(el('div', { className: 'stt-admin__headact' }, [
                kit.button({ labelKey: 'startrader.admin.talk', kind: 'secondary', onClick: function () { talkOfficial(world, dock); } })
            ]));
        }

        // ---- sections ---------------------------------------------------------------------------------

        function legalCard(m, world, dock) {
            const rows = [el('div', { className: 'stt-lrow stt-lrow--head' }, [
                el('span', { className: 'stt-label', text: t('startrader.admin.faction') }),
                el('span', { className: 'stt-label', text: t('startrader.admin.status') }),
                el('span', { className: 'stt-label stt-lrow__num', text: t('startrader.admin.fine') }),
                el('span', { className: 'stt-label stt-lrow__num', text: t('startrader.admin.bounty') }),
                el('span')
            ])];
            m.legal.forEach(function (r) {
                const isOwner = !!m.owner && r.faction.key === m.owner.key;
                let act;
                if (r.payable) {
                    act = kit.button({
                        labelKey: 'startrader.admin.pay', kind: 'primary', size: 'sm',
                        onClick: function () {
                            const res = ST.law.payFine(ctx.world(), r.faction.key);
                            done(res, 'startrader.admin.fine_paid', { amount: { cr: res.paid | 0 }, faction: r.faction.name }, 'buy', 'legal', { ok: 'fine_paid' });
                        }
                    });
                } else {
                    act = el('span', { className: 'stt-adm__dim', text: r.state === 'clean' ? '' : t('startrader.admin.pay_elsewhere') });
                }
                rows.push(el('div', { className: ['stt-lrow', isOwner && 'stt-is-owner'], data: { faction: r.faction.key } }, [
                    el('span', { className: 'stt-lrow__who' }, [
                        emblem(r.faction, 30),
                        el('span', { className: 'stt-lrow__name' }, [
                            el('strong', { text: r.faction.name }),
                            isOwner ? el('span', { className: 'stt-adm__tag', text: t('startrader.admin.local') }) : null,
                            r.faction.kind === 'clan' ? el('span', { className: 'stt-adm__tag', text: t('startrader.admin.clan') }) : null
                        ])
                    ]),
                    kit.badge(t('startrader.law.status.' + r.state), STATE_TONE[r.state] || 'neutral'),
                    el('span', { className: 'stt-num stt-lrow__num', text: bare(r.fine) }),
                    el('span', { className: 'stt-num stt-lrow__num', text: bare(r.bounty) }),
                    act
                ]));
            });
            if (!m.legal.length) rows.push(el('p', { className: 'stt-empty', text: t('startrader.admin.no_records') }));

            const owner = m.owner ? m.owner.key : null;
            const ownerState = owner ? ST.law.status(world, owner).state : 'clean';
            const tools = [];
            if (m.shady || ownerState === 'offender' || ownerState === 'wanted') {
                tools.push(el('div', { className: 'stt-adm__tool' }, [
                    kit.button({
                        labelKey: 'startrader.admin.bribe', kind: 'secondary', size: 'sm', disabled: m.refused,
                        onClick: function () { bribe(ctx.world(), ctx.dock()); }
                    }),
                    note(t('startrader.admin.bribe_note'), 'stt-adm__dim')
                ]));
            }
            if (m.shady) {
                tools.push(el('div', { className: 'stt-adm__tool' }, [
                    kit.button({
                        labelKey: 'startrader.admin.forge', kind: 'secondary', size: 'sm',
                        disabled: m.refused || !m.forge.available,
                        onClick: function () { forge(ctx.world(), ctx.dock()); }
                    }),
                    el('span', { className: 'stt-adm__price' }, [m.forge.available ? kit.creditsEl(m.forge.cost) : null]),
                    note(m.forgeKey && m.forge.available
                        ? fill('startrader.admin.forge_for', { faction: (ST.factions.get(world.seed, m.forgeKey) || {}).name || '' })
                        : t('startrader.admin.forge_none'), 'stt-adm__dim')
                ]));
            }
            const tail = tools.length ? el('div', { className: 'stt-adm__tools' }, tools) : null;
            return card('legal', 'startrader.admin.legal', [el('div', { className: 'stt-adm__rows stt-scroll' }, rows), tail]);
        }

        function bribe(world, dock) {
            const res = ST.law.bribe(world, dock) || {};
            G().result(ctx, res, 'startrader.admin.bribed', { cost: { cr: res.cost | 0 } }, 'buy', 'admin');
            render();
        }

        function forge(world, dock) {
            const owner = ownerKeyOf(world, dock);
            const res = ST.law.forge(world, dock, owner);
            if (res.ok) {
                if (ctx.sfx) ctx.sfx.play('buy');
                kit.toast(res.text ? ctx.text(res.text) : t('startrader.admin.forged'), 'good');
                ctx.actions.changed('admin');
                render();
            } else {
                G().result(ctx, res, '', {}, 'error', 'admin');
            }
        }

        // Major factions: the standing tier reached and what the next one unlocks (tiers at ST.player.K.REP_TIERS).
        function tierLine(r) {
            if (!(r.tier >= 0)) return null;
            const parts = [];
            if (r.tier >= 1) parts.push(t('startrader.admin.tier_' + r.tier));
            parts.push(r.tier < 3 ? t('startrader.admin.unlock_' + (r.tier + 1)) : t('startrader.admin.tier_max'));
            return el('span', { className: 'stt-rrow__tier', attrs: { 'data-tier': String(r.tier) }, text: parts.join(' \u00b7 ') });
        }

        function repCard(m) {
            const rows = [];
            let divided = false;
            m.rep.forEach(function (r) {
                if (r.elsewhere && !divided) {
                    divided = true;
                    rows.push(el('div', { className: 'stt-adm__divider' }, [
                        el('span', { className: 'stt-label', text: t('startrader.admin.other_galaxies') })
                    ]));
                }
                const pct = Math.min(50, Math.abs(r.value) / 2);
                rows.push(el('div', { className: 'stt-rrow', data: { band: r.band } }, [
                    emblem(r.faction, 28),
                    el('span', { className: 'stt-rrow__name' }, [
                        el('strong', { text: r.faction.name }),
                        r.faction.kind === 'clan' ? el('span', { className: 'stt-adm__tag', text: t('startrader.admin.clan') }) : null,
                        tierLine(r)
                    ]),
                    el('span', { className: 'stt-rrow__bar', attrs: { role: 'meter', 'aria-valuemin': -100, 'aria-valuemax': 100, 'aria-valuenow': Math.round(r.value) } }, [
                        el('span', {
                            className: ['stt-rrow__fill', r.value < 0 && 'stt-is-neg'],
                            style: r.value < 0 ? { right: '50%', width: pct + '%' } : { left: '50%', width: pct + '%' }
                        })
                    ]),
                    el('span', { className: 'stt-num stt-rrow__val', text: ctx.fmt.signed(Math.round(r.value)) }),
                    el('span', { className: 'stt-rrow__band', text: t('startrader.admin.band_' + r.band) })
                ]));
            });
            if (!rows.length) rows.push(el('p', { className: 'stt-empty', text: t('startrader.admin.no_records') }));
            return card('rep', 'startrader.admin.rep', [el('div', { className: 'stt-adm__rows stt-scroll' }, rows)]);
        }

        function pct(v) { return ctx.fmt.num(v, 2); }

        function doLoan(n) {
            const res = ST.player.loan(ctx.world(), n);
            done(res, 'startrader.admin.loaned', { amount: { cr: n } }, 'buy', 'admin', { ok: 'loan_ok', fail: 'loan_refused' });
        }

        // Borrowing moves the whole debt here; at a dearer bank than the current lender that is asked first.
        function borrow(n, b) {
            if (!(b.debt > 0 && b.moves && b.rateNow !== null && b.rateHere > b.rateNow)) {
                doLoan(n);
                return;
            }
            const sig = buildAc.signal;
            G().confirm(ctx, 'startrader.admin.loan_move_title', fill('startrader.admin.loan_move_confirm', {
                debt: { cr: b.debt }, old: pct(b.rateNow), pct: pct(b.rateHere)
            })).then(function (yes) {
                if (yes && !sig.aborted) doLoan(n);
            });
        }

        function bankCard(m) {
            const b = m.bank;
            const loans = LOANS.map(function (n) {
                return kit.button({
                    label: credits(n), kind: 'secondary', size: 'sm', disabled: n > b.loanLimit,
                    onClick: function () { borrow(n, b); }
                });
            });
            const cap = Math.min(b.debt, b.credits);
            const repayRow = [];
            if (cap > 0) {
                state.repay = Math.max(1, Math.min(cap, state.repay > 0 ? state.repay : REPAY_STEP));
                const stepper = kit.stepper({
                    value: state.repay, min: 1, max: cap, step: REPAY_STEP, bigStep: REPAY_STEP * 5,
                    onChange: function (v) { state.repay = v; }
                });
                repayRow.push(stepper.root);
                repayRow.push(kit.button({
                    labelKey: 'startrader.admin.repay', kind: 'primary', size: 'sm',
                    onClick: function () { repay(stepper.get()); }
                }));
                repayRow.push(kit.button({
                    labelKey: 'startrader.admin.repay_all', kind: 'secondary', size: 'sm',
                    onClick: function () { repay(cap); }
                }));
            } else {
                repayRow.push(note(t(b.debt > 0 ? 'startrader.admin.repay_broke' : 'startrader.admin.debt_free'), 'stt-adm__dim'));
            }
            return card('bank', 'startrader.admin.bank', [
                el('div', { className: 'stt-adm__stats' }, [
                    kv('startrader.admin.debt', credits(b.debt)),
                    kv('startrader.admin.loan_limit', credits(b.loanLimit)),
                    b.debt > 0 && b.rateNow !== null ? kv('startrader.admin.rate_now', fill('startrader.admin.interest', { pct: pct(b.rateNow) })) : null,
                    b.debt > 0 && b.lender ? kv('startrader.admin.lender', b.lender) : null,
                    kv('startrader.admin.rate_here', fill('startrader.admin.interest', { pct: pct(b.rateHere) }))
                ].filter(Boolean)),
                b.drivers.length ? note(fill('startrader.admin.rate_drivers', { list: b.drivers.map(function (k) { return t('startrader.admin.rate_drv_' + k); }).join(', ') }), 'stt-adm__dim') : null,
                b.moves ? note(t('startrader.admin.rate_moves'), 'stt-adm__dim') : null,
                b.arrears ? note(fill('startrader.admin.arrears', { cr: { cr: b.ceiling } }), 'stt-adm__warn') : null,
                b.noLoansUntil !== null ? note(fill('startrader.admin.credit_block', { date: { day: b.noLoansUntil } }), 'stt-adm__warn') : null,
                b.cheaper ? kit.button({
                    labelKey: 'startrader.admin.refinance', kind: 'secondary', size: 'sm',
                    onClick: function () {
                        const res = ST.player.refinance(ctx.world(), ctx.world().loc.dock);
                        done(res, 'startrader.admin.refinanced', { pct: pct(res && res.rate !== undefined ? res.rate : b.rateHere) }, 'buy', 'admin');
                    }
                }) : null,
                el('div', { className: 'stt-adm__label' }, [el('span', { className: 'stt-label', text: t('startrader.admin.loan') })]),
                el('div', { className: 'stt-adm__btnrow' }, loans),
                el('div', { className: 'stt-adm__label' }, [el('span', { className: 'stt-label', text: t('startrader.admin.repay') })]),
                el('div', { className: 'stt-adm__btnrow stt-adm__btnrow--repay' }, repayRow)
            ].concat(insolvencyRow(b)));
        }

        // Insolvency: only while in debt; a refusal keeps the button clickable and says why.
        function insolvencyRow(b) {
            const q = b.insolvency;
            if (!q) return [];
            const rows = [
                el('div', { className: 'stt-adm__label' }, [el('span', { className: 'stt-label', text: t('startrader.admin.insolvency') })]),
                kit.button({
                    labelKey: 'startrader.admin.insolvency_do', kind: 'danger', size: 'sm',
                    onClick: function () { declareInsolvency(); }
                })
            ];
            rows.push(note(q.ok ? t('startrader.admin.insolvency_note') : G().reasonText(ctx, q.reason), 'stt-adm__dim'));
            return rows;
        }

        function declareInsolvency() {
            const world = ctx.world(), dock = ctx.dock();
            const q = ST.player.insolvencyQuote(world, dock);
            if (!q || !q.ok) {
                kit.toast(G().reasonText(ctx, q ? q.reason : null), 'warn');
                return;
            }
            const lender = q.lender ? ST.factions.get(world.seed, q.lender) : null;
            const sig = buildAc.signal;
            G().confirm(ctx, 'startrader.admin.insolvency_title', fill('startrader.admin.insolvency_confirm', {
                debt: { cr: q.debt }, credits: { cr: world.player.credits | 0 },
                lender: lender ? lender.name : t('startrader.admin.insolvency_lender_none')
            }), { danger: true, okKey: 'startrader.admin.insolvency_do' }).then(function (yes) {
                if (!yes || sig.aborted) return;
                const res = ST.player.declareInsolvency(ctx.world(), ctx.dock());
                done(res, 'startrader.admin.insolvency_done', { debt: { cr: (res && res.debt) | 0 } }, 'buy', 'admin');
            });
        }

        function repay(n) {
            const res = ST.player.repay(ctx.world(), n);
            done(res, 'startrader.admin.repaid', { amount: { cr: (res && res.paid) | 0 } }, 'buy', 'admin');
        }

        function bountyCard(m) {
            const has = m.claims > 0;
            return card('bounty', 'startrader.admin.bounty', [
                el('p', { className: 'stt-adm__big' }, [has ? kit.creditsEl(m.claims) : el('span', { className: 'stt-adm__dim', text: '—' })]),
                note(t(has ? 'startrader.admin.claims_waiting' : 'startrader.admin.claims_none'), 'stt-adm__dim'),
                kit.button({
                    labelKey: 'startrader.admin.claim', kind: 'primary', size: 'sm',
                    onClick: function () {
                        const res = ST.law.claimBounties(ctx.world(), ctx.dock());
                        if (res && res.ok && !(res.paid > 0)) {
                            kit.toast(t('startrader.admin.no_claims'), 'info');
                            return;
                        }
                        done(res, 'startrader.admin.claimed', { count: res.count | 0, amount: { cr: res.paid | 0 } }, 'buy', 'admin');
                    }
                })
            ]);
        }

        // The posters of the legends hang here too; their bounty is paid with the other claims above.
        function wantedCard(world) {
            const wall = ST.legends && ST.screens.legends && ST.screens.legends.mini ? ST.screens.legends : null;
            if (!wall) return null;
            const list = ST.legends.posters(world);
            const open = kit.button({ labelKey: 'startrader.legend.ui.open', kind: 'primary', size: 'sm', onClick: function () { ctx.actions.openOverlay('legends'); } });
            open.dataset.entry = 'legends';
            return card('wanted', 'startrader.legend.ui.title', [
                list.length ? el('div', { className: 'stt-adm__posters', attrs: { 'aria-hidden': 'true' } }, list.map(function (p) { return wall.mini(ctx, p, 92, buildAc.signal); })) : null,
                note(list.length ? fill('startrader.legend.ui.count', { n: list.filter(function (p) { return p.state === 3; }).length, max: ST.legends.LIST.length }) : t('startrader.legend.ui.free_first'), 'stt-adm__dim'),
                open
            ]);
        }

        function marqueCard(m) {
            const rows = m.marque.map(function (r) {
                return el('div', { className: 'stt-mq', data: { vs: r.vsKey } }, [
                    emblem(r.vs, 30),
                    el('span', { className: 'stt-mq__what' }, [
                        el('strong', { text: fill('startrader.admin.marque_vs', { faction: r.vs.name }) }),
                        r.held
                            ? el('span', { className: 'stt-adm__tag', text: t('startrader.admin.marque_held') })
                            : (!r.ok && r.reason ? el('span', { className: 'stt-adm__dim', text: ctx.text(r.reason) }) : null)
                    ]),
                    kit.creditsEl(r.price),
                    kit.button({
                        labelKey: 'startrader.admin.buy', kind: 'primary', size: 'sm', disabled: !(r.ok && !r.held),
                        onClick: function () {
                            const res = ST.law.buyMarque(ctx.world(), ctx.dock(), r.vsKey);
                            done(res, 'startrader.admin.marque_bought', { faction: r.vs.name }, 'buy', 'admin');
                        }
                    })
                ]);
            });
            if (!rows.length) rows.push(el('p', { className: 'stt-empty', text: t('startrader.admin.no_war') }));
            return card('marque', 'startrader.admin.marque', [
                note(t('startrader.admin.marque_note'), 'stt-adm__dim'),
                el('div', { className: 'stt-adm__rows stt-scroll' }, rows)
            ]);
        }

        function insuranceCard(m) {
            const ins = m.insurance;
            return card('insurance', 'startrader.admin.insure', [
                el('p', { className: 'stt-adm__big' }, [
                    ins.active
                        ? el('span', { className: 'stt-adm__ok', text: fill('startrader.admin.insured_until', { date: { day: ins.until } }) })
                        : kit.creditsEl(ins.price)
                ]),
                note(t('startrader.admin.insure_note'), 'stt-adm__dim'),
                kit.button({
                    labelKey: 'startrader.admin.insure', kind: 'primary', size: 'sm', disabled: ins.active,
                    onClick: function () {
                        // locked, it stays clickable and says why a policy would not help
                        const block = ST.player.insureBlock(ctx.world());
                        if (block) {
                            kit.toast(G().reasonText(ctx, block), 'warn');
                            return;
                        }
                        const res = ST.player.insure(ctx.world(), ctx.dock());
                        done(res, 'startrader.admin.insured', { amount: { cr: (res && res.paid) | 0 } }, 'buy', 'admin');
                    }
                })
            ]);
        }

        function gateCard(m) {
            const g = m.gate;
            return card('gate', 'startrader.admin.gate', [
                el('p', { className: 'stt-adm__big' }, [
                    g.owned ? el('span', { className: 'stt-adm__ok', text: t('startrader.admin.gate_owned') }) : kit.creditsEl(g.price)
                ]),
                note(t('startrader.admin.gate_note'), 'stt-adm__dim'),
                !g.owned && g.price < g.base ? note(t('startrader.admin.gate_discount'), 'stt-adm__ok') : null,
                kit.button({
                    labelKey: 'startrader.admin.buy', kind: 'primary', size: 'sm', disabled: g.owned,
                    onClick: function () {
                        const res = ST.player.buyGatePass(ctx.world(), ctx.dock());
                        done(res, 'startrader.admin.gate_bought', {}, 'buy', 'admin');
                    }
                })
            ]);
        }

        function buyCharter(checks) {
            const unmet = (checks || []).find(function (x) { return !x.ok; });
            if (unmet) {
                G().play(ctx, 'ui.error');
                kit.toast(G().reasonText(ctx, unmet.key), 'warn');
                return;
            }
            const priced = ST.player.prices(ctx.world(), ctx.dock());
            if (!priced) {
                kit.toast(t('startrader.reason.generic'), 'warn');
                return;
            }
            const price = priced.charter;
            Promise.resolve(kit.confirm({
                titleKey: 'startrader.admin.charter',
                message: fill('startrader.admin.charter_confirm', { price: { cr: price } })
            })).then(function (yes) {
                if (!yes || sig.aborted) return;
                const world = ctx.world();
                const res = ST.player.buyCharter(world, ctx.dock());
                if (G().result(ctx, res, 'startrader.admin.charter_done', {}, 'level_up', 'charter')) {
                    ctx.actions.victory();
                }
            });
        }

        function charterCard(m) {
            const c = m.charter;
            const open = c.checks.some(function (x) { return !x.ok; });
            const conds = el('ul', { className: 'stt-adm__conds' }, c.checks.map(function (x) {
                const label = x.key === 'no_credits'
                    ? fill('startrader.admin.cond_no_credits', { cr: { cr: c.price } })
                    : t('startrader.admin.cond_' + x.key);
                return el('li', { className: ['stt-adm__cond', x.ok ? 'stt-adm__cond--ok' : null], attrs: { 'data-cond': x.key } }, [
                    el('span', { text: String.fromCodePoint(x.ok ? 0x2713 : 0x25cb), attrs: { 'aria-hidden': 'true' } }),
                    el('span', { text: label })
                ]);
            }));
            const buy = kit.button({
                labelKey: 'startrader.admin.buy', kind: 'primary', size: 'md',
                onClick: function () { buyCharter(c.checks); }
            });
            // locked, it stays clickable and says which condition is open
            buy.classList.toggle('stt-is-disabled', open);
            if (open) buy.setAttribute('aria-disabled', 'true');
            return card('charter', 'startrader.admin.charter', [
                el('p', { className: 'stt-adm__big stt-adm__big--charter' }, [kit.creditsEl(c.price)]),
                note(t('startrader.admin.charter_note'), 'stt-adm__dim'),
                conds,
                buy
            ]);
        }

        // ---- render -----------------------------------------------------------------------------------

        function render() {
            const world = ctx.world();
            const dock = ctx.dock();
            painters = [];
            if (buildAc) buildAc.abort();
            buildAc = new AbortController();
            clear(headBox);
            clear(gridBox);
            if (!world || !dock) return;
            const m = model(world, dock);
            const url = ctx.art && ctx.art.url ? ctx.art.url('room-admin') : null;
            roomBox.style.backgroundImage = url ? 'url("' + url + '")' : '';
            renderHead(m, world, dock);
            const rest = [repCard(m), bankCard(m), bountyCard(m), wantedCard(world), marqueCard(m), insuranceCard(m), gateCard(m), charterCard(m)].filter(Boolean);
            gridBox.appendChild(legalCard(m, world, dock));
            if (m.refused) {
                rest.forEach(function (c) {
                    c.setAttribute('inert', '');
                    c.classList.add('stt-is-disabled');
                });
                gridBox.appendChild(el('p', { className: 'stt-adm__refused', text: t('startrader.admin.refused') }));
            }
            rest.forEach(function (c) { gridBox.appendChild(c); });
        }

        return {
            root: rootEl,
            show: function () {
                state.shown = true;
                state.repay = 0;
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
                if (buildAc) buildAc.abort();
                ac.abort();
            }
        };
    }

    ST.screens.admin = { create: create, model: model };
})(typeof window !== 'undefined' ? window : globalThis);
