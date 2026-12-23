/* StarTrader screens-crew: the crew table of the cantina. Who looks for work today stands in front of the bar with the promised number,
   next to it the berths of the own ship with level, progress, wage and mood. The rules live in ST.crew. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    ST.screens = ST.screens || {};

    const KEY = 'startrader.crew.';
    const ROLE_ICON = { gunner: 'fight', engineer: 'hull', navigator: 'map', broker: 'cr', scout: 'lead', medic: 'check' };
    const PIPS = 3;
    const NEWS_MS = 9000;

    // The room picture of a dock: the same one the cantina shows behind its counter.
    function roomArt(ctx) {
        const dock = ctx.dock ? ctx.dock() : null;
        const room = ST.screens.cantina && typeof ST.screens.cantina.room === 'function' ? ST.screens.cantina.room(dock) : 'cantina';
        return 'room-' + room;
    }

    // The share of the way from this level to the next one, by the days aboard.
    function progress(m) {
        const L = ST.crew.LEVELS;
        if (!m.next) return 1;
        const lo = L[m.level - 1];
        const hi = L[m.level];
        return Math.max(0, Math.min(1, (m.days - lo) / (hi - lo)));
    }

    // Level as diamonds, progress as a bar and the sentence about the next level. Used here and by the status screen.
    function levelRow(ctx, m) {
        const el = ctx.el;
        const pips = [];
        for (let i = 0; i < PIPS; i++) pips.push(el('i', { className: ['stt-crew__pip', i < m.level ? 'stt-is-on' : null] }));
        return el('div', { className: 'stt-crew__level' }, [
            el('span', { className: 'stt-crew__pips', attrs: { 'aria-hidden': 'true' } }, pips),
            el('span', { className: 'stt-crew__step', text: ctx.text(m.levelText) })
        ]);
    }

    // brief: only the days (for a ship with many berths); the whole sentence stays as the tooltip.
    function nextRow(ctx, m, brief) {
        const el = ctx.el;
        const pct = Math.round(progress(m) * 100);
        const full = m.next ? ctx.text(m.next.text) : ctx.t(KEY + 'level_max');
        return el('div', { className: 'stt-crew__next', attrs: { title: brief ? full : null } }, [
            el('div', { className: 'stt-crew__bar', attrs: { 'aria-hidden': 'true' } }, el('i', { style: { width: pct + '%' } })),
            el('p', { text: ST.screensLife.tight(brief && m.next ? ctx.fill(KEY + 'ui.soon', { n: m.next.days, level: m.next.level }) : full) })
        ]);
    }

    // One member in the berth. o: { face(char, px, mood) -> node, brief, fresh, onDismiss } (no button without onDismiss).
    function bunk(ctx, m, o) {
        const el = ctx.el;
        const L = ST.screensLife;
        const owes = m.missed > 0;
        const out = o.onDismiss ? ctx.kit.button({ labelKey: KEY + 'dismiss', kind: 'ghost', size: 'sm', onClick: function () { o.onDismiss(m); } }) : null;
        if (out) out.setAttribute('aria-label', ctx.t(KEY + 'dismiss') + ': ' + m.name);
        return el('article', { className: ['stt-bunk', owes ? 'stt-is-owed' : null, o.fresh ? 'stt-is-new' : null], data: { member: m.id } }, [
            el('div', { className: 'stt-bunk__face', attrs: { 'aria-hidden': 'true' } }, [o.face(m.char, 66, owes ? 'annoyed' : (o.fresh ? 'pleased' : 'neutral'))]),
            el('div', { className: 'stt-bunk__who' }, [el('h4', { text: ctx.text(m.roleText) }), el('p', { text: m.name }), levelRow(ctx, m)]),
            L.strongNumber(ctx, 'stt-bunk__effect', ctx.text(m.effect)),
            owes ? el('p', { className: 'stt-bunk__line', text: ctx.fill(KEY + 'ui.quote', { line: m.line }) }) : nextRow(ctx, m, o.brief),
            el('div', { className: 'stt-bunk__foot' }, [
                el('span', { className: 'stt-bunk__wage', text: owes ? ctx.fill(KEY + 'owed', { cr: { cr: m.owed } }) : ctx.text(m.wageText) }), out
            ])
        ]);
    }

    // Asks once and lets the member go: the result of the core, or null when the captain changed his mind.
    function letGo(ctx, m) {
        return Promise.resolve(ctx.kit.confirm({
            titleKey: KEY + 'dismiss', okKey: KEY + 'dismiss', cancelKey: 'startrader.ui.cancel', message: { key: KEY + 'dismiss_ask', params: { name: m.name } }
        })).then(function (yes) {
            const w = ctx.world();
            if (!yes || !w) return null;
            const r = ST.crew.dismiss(w, m.id);
            if (r.ok) ST.screensG.play(ctx, 'click');
            return r;
        });
    }

    // The berths as one card for the ship overview. o: { people: ST.screensLife.faces, docked: may part with someone here }.
    function card(ctx, world, o) {
        const el = ctx.el;
        const list = ST.crew.list(world);
        const part = !o.docked ? null : function (m) {
            letGo(ctx, m).then(function (r) {
                if (!r) return;
                ST.screensG.toast(ctx, ctx.text(r.text), r.ok ? 'info' : 'warn');
                if (r.ok) ctx.actions.changed('crew');
            });
        };
        const face = function (char, px, mood) { return o.people.add(char, px, 'head', mood, '').root; };
        return el('div', { className: 'stt-g-panel stt-berths' }, [
            el('div', { className: 'stt-berths__head' }, [
                el('h3', { text: ctx.t(KEY + 'title') }), el('span', { text: ctx.fill(KEY + 'berths', { used: list.length, max: ST.crew.berths(world.player.ship.hull) }) })
            ]),
            list.length ? el('div', { className: 'stt-berths__list' }, list.map(function (m) { return bunk(ctx, m, { brief: true, onDismiss: part, face: face }); }))
                : el('p', { className: 'stt-berths__none', text: ctx.t(KEY + 'empty_aboard') })
        ]);
    }

    // The three doors of the cantina: crew table, dice table, wanted posters. Each one a small picture with its name and what is up today.
    function doors(ctx, world, dock, signal) {
        const el = ctx.el;
        const L = ST.screensLife;
        const people = L.faces(ctx);
        signal.addEventListener('abort', people.clear, { once: true });
        const door = function (name, label, note, art) {
            return el('button', {
                className: 'stt-door', attrs: { type: 'button', 'aria-label': label + '. ' + note }, data: { entry: name }, signal: signal,
                on: { click: function () { ST.screensG.play(ctx, 'click'); ctx.actions.openOverlay(name); } }
            }, [
                el('span', { className: 'stt-door__art stt-door__art--' + name, attrs: { 'aria-hidden': 'true' } }, art),
                el('strong', { text: label }), el('span', { className: 'stt-door__note', text: note })
            ]);
        };
        const list = ST.crew.candidates(world, dock);
        const felt = ST.screensG.canvas(ctx, 132, 66, 'stt-door__dice');
        if (felt.c2d) ST.screens.dice.still(felt.c2d, 132, 66);
        const posters = ST.legends.posters(world);
        const prey = posters.find(function (p) { return p.hunted; });
        const wall = posters.slice().sort(function (a, b) { return (b.hunted ? 9 : b.state % 3) - (a.hunted ? 9 : a.state % 3); }).slice(0, 2).reverse();
        return el('nav', { className: 'stt-doors' }, [
            door('crew', ctx.t(KEY + 'open'), list.length ? ctx.fill(KEY + 'ui.door', { n: list.length }) : ctx.t(KEY + 'ui.door_none'),
                list.length ? list.slice(0, 2).map(function (c) { return people.add(c.char, 70, 'bust', 'neutral', '').root; }) : [L.glyph(ctx, 'crew', 44, 'dim')]),
            door('dice', ctx.t('startrader.dice.open'), ctx.fill('startrader.dice.left', { n: ST.dice.limits(world, dock.id).left }), [felt.el]),
            door('legends', ctx.t('startrader.legend.ui.title'), prey ? ctx.fill('startrader.legend.ui.door', { name: prey.name }) : (posters.length ? ctx.fill('startrader.legend.ui.door_n', { n: posters.filter(function (p) { return p.state < 3; }).length }) : ctx.t('startrader.legend.ui.door_empty')),
                (wall.length ? wall : [null]).map(function (p) { return ST.screens.legends.mini(ctx, p, 46, signal); }))
        ]);
    }

    function create(ctx) {
        const G = ST.screensG;
        const L = ST.screensLife;
        const el = ctx.el;
        const t = ctx.t;
        const st = { shown: false, tall: true, fresh: null, busy: false };

        const until = el('p', { className: 'stt-crew__until' });
        const money = el('p', { className: 'stt-crew__money' });
        const seekers = el('div', { className: 'stt-crew__seekers' });
        const news = el('p', { className: 'stt-crew__news', attrs: { 'aria-live': 'polite' } });
        const berths = el('p', { className: 'stt-crew__count' });
        const bunks = el('div', { className: 'stt-crew__bunks stt-scroll' });
        const pay = el('div', { className: 'stt-crew__pay' });
        const closeBtn = ctx.kit.button({ labelKey: 'startrader.ui.close', kind: 'ghost', size: 'sm', onClick: function () { ctx.actions.closeOverlay(); } });
        const sh = L.shell(ctx, {
            name: 'crew', labelKey: KEY + 'open', onKey: onKey,
            children: el('div', { className: 'stt-crew' }, [
                el('section', { className: 'stt-crew__port' }, [
                    el('div', { className: 'stt-crew__room', attrs: { 'aria-hidden': 'true' } }),
                    el('header', { className: 'stt-crew__head' }, [
                        el('h2', { className: 'stt-life__title', text: t(KEY + 'open') }), until,
                        el('p', { className: 'stt-crew__rule', text: t(KEY + 'rule') })
                    ]),
                    seekers
                ]),
                el('section', { className: 'stt-crew__ship' }, [
                    el('header', { className: 'stt-crew__shiphead' }, [el('h3', { className: 'stt-crew__sub', text: t(KEY + 'aboard') }), closeBtn, berths]),
                    bunks, news, pay, money
                ])
            ])
        });
        const room = L.picture(ctx, 'stt-crew__roompic', sh.signal);
        sh.root.querySelector('.stt-crew__room').appendChild(room.el);
        const people = L.faces(ctx);

        function world() { return ctx.world(); }

        function narrow() { return !!(sh.root.closest && sh.root.closest('.stt-w-narrow')); }

        // ---- who looks for work ----

        function seeker(c, i) {
            const tall = st.tall;
            const face = people.add(c.char, tall ? 262 : 132, tall ? 'bust' : 'head', c.ok ? 'pleased' : 'neutral', '');
            const btn = !c.ok ? null : ctx.kit.button({ labelKey: KEY + 'hire', kind: 'primary', size: tall ? 'md' : 'sm', silent: true, onClick: function () { hire(c); } });
            if (btn) {
                btn.setAttribute('aria-label', t(KEY + 'hire') + ': ' + c.name + ', ' + ctx.text(c.roleText));
                btn.dataset.hire = c.id;
            }
            return el('article', { className: ['stt-hire', c.ok ? null : 'stt-is-closed'], data: { role: c.role }, style: { '--stt-i': i } }, [
                el('div', { className: 'stt-hire__face', attrs: { 'aria-hidden': 'true' } }, [face.root]),
                el('div', { className: 'stt-hire__body' }, [
                    el('div', { className: 'stt-hire__who' }, [
                        el('h3', { className: 'stt-hire__role' }, [L.glyph(ctx, ROLE_ICON[c.role], 20, 'amber'), ctx.text(c.roleText)]),
                        el('p', { className: 'stt-hire__name', text: c.name }), levelRow(ctx, c)
                    ]),
                    L.strongNumber(ctx, 'stt-hire__effect', ctx.text(c.effect)),
                    el('p', { className: 'stt-hire__story', text: ctx.text(c.story), attrs: { title: tall ? null : ctx.text(c.story) } })
                ]),
                el('div', { className: 'stt-hire__deal' }, [
                    el('p', { className: 'stt-hire__price' }, [el('strong', { text: ctx.text(c.wageText) }), el('span', { text: ctx.text(c.feeText) })]),
                    btn || el('p', { className: 'stt-hire__why' }, [L.glyph(ctx, 'lock', 20, 'bad'), el('span', { text: ctx.text(c.text) })])
                ])
            ]);
        }

        function renderSeekers(w, dock) {
            const list = dock ? ST.crew.candidates(w, dock) : [];
            const cantina = !!(dock && dock.services && dock.services.cantina);
            L.clear(seekers);
            st.tall = list.length <= 3 && !narrow();
            seekers.dataset.n = String(list.length);
            seekers.dataset.tall = st.tall ? 'yes' : 'no';
            list.forEach(function (c, i) { seekers.appendChild(seeker(c, i)); });
            if (!list.length) seekers.appendChild(el('p', { className: 'stt-crew__none', text: t(KEY + (cantina ? 'empty_port' : 'closed')) }));
            until.textContent = cantina ? ctx.fill(KEY + 'hiring_until', { n: ST.crew.refreshDays(w) }) : '';
        }

        // ---- the own berths ----

        function renderShip(w) {
            const list = ST.crew.list(w);
            const max = ST.crew.berths(w.player.ship.hull);
            const due = ST.crew.payroll(w);
            L.clear(bunks);
            berths.textContent = ctx.fill(KEY + 'berths', { used: list.length, max: max });
            list.forEach(function (m) {
                bunks.appendChild(bunk(ctx, m, { brief: max > 2 || due.owed > 0, fresh: st.fresh === m.id, onDismiss: dismiss, face: function (char, px, mood) { return people.add(char, px, 'head', mood, '').root; } }));
            });
            for (let i = list.length; i < max; i++) {
                bunks.appendChild(el('div', { className: 'stt-bunk stt-bunk--free' }, [L.glyph(ctx, 'crew', 30, 'dim'), el('p', { text: t(KEY + 'ui.free') })]));
            }
            L.clear(pay);
            pay.dataset.owed = due.owed > 0 ? 'yes' : 'no';
            pay.hidden = !list.length;
            if (list.length) {
                pay.appendChild(el('p', { text: due.owed > 0 ? ctx.fill(KEY + 'owed', { cr: { cr: due.owed } }) : ctx.fill(KEY + 'payroll', { cr: { cr: due.day } }) }));
                if (due.owed > 0) {
                    pay.appendChild(ctx.kit.button({ labelKey: KEY + 'pay_now', kind: 'primary', size: 'sm', disabled: w.player.credits <= 0, silent: true, onClick: settle }));
                    pay.appendChild(el('p', { className: 'stt-crew__warn', text: t(KEY + 'rule_wait') }));
                }
            }
            money.textContent = ctx.fill('startrader.comm.you_have', { credits: { cr: w.player.credits } });
        }

        function render() {
            const w = world();
            if (!w) return;
            const held = sh.active();
            const mark = held && held.dataset ? held.dataset.hire : null;
            const at = bunks.scrollTop;
            people.clear();
            renderSeekers(w, ctx.dock());
            renderShip(w);
            bunks.scrollTop = at;
            // the focus follows its button through the redraw
            if (held && !held.isConnected) L.focus((mark && seekers.querySelector('[data-hire="' + mark + '"]')) || seekers.querySelector('button') || closeBtn);
        }

        // ---- actions ----

        function tell(text, tone) {
            news.textContent = text;
            news.dataset.tone = tone;
            news.classList.toggle('stt-is-on', !!text);
            if (text) sh.clock.later(NEWS_MS, function () { if (news.textContent === text) tell('', ''); });
        }

        function hire(c) {
            const w = world();
            const dock = ctx.dock();
            const r = w && dock ? ST.crew.hire(w, dock.id, c.id) : null;
            if (!r || !r.ok) {
                G.play(ctx, 'error');
                tell(r ? ctx.text(r.text) : t('startrader.reason.generic'), 'bad');
                render();
                return;
            }
            G.play(ctx, 'crew_join');
            st.fresh = r.member.id;
            ctx.actions.changed('crew');
            render();
            tell(ctx.text(r.text), 'good');
            const seat = bunks.querySelector('[data-member="' + r.member.id + '"]');
            if (seat && seat.scrollIntoView) seat.scrollIntoView({ block: 'nearest' });
            st.fresh = null;
        }

        function dismiss(m) {
            if (st.busy) return;
            st.busy = true;
            letGo(ctx, m).then(function (r) {
                st.busy = false;
                if (!r) return;
                if (r.ok) ctx.actions.changed('crew');
                render();
                tell(ctx.text(r.text), r.ok ? 'calm' : 'bad');
            }, function () { st.busy = false; });
        }

        function settle() {
            const r = ST.crew.settle(world());
            G.play(ctx, r.ok ? 'buy' : 'error');
            if (r.ok) ctx.actions.changed('crew');
            render();
            if (r.ok) tell(ctx.fill(KEY + 'done.paid', { cr: { cr: r.paid } }), 'good');
        }

        function onKey(ev) {
            const list = Array.prototype.slice.call(seekers.querySelectorAll('button')).concat(Array.prototype.slice.call(sh.root.querySelectorAll('.stt-crew__ship button')))
                .filter(function (b) { return !b.disabled; });
            return sh.walk(ev, list, 1);
        }

        // ---- screen interface ----

        G.observe(sh.win, function () {
            if (!st.shown) return;
            const n = Number(seekers.dataset.n) || 0;
            if (st.tall !== (n <= 3 && !narrow())) render();
        }, sh.signal);

        function show() {
            sh.remember();
            st.shown = true;
            st.busy = false;
            st.fresh = null;
            tell('', '');
            room.set(roomArt(ctx));
            bunks.scrollTop = 0;
            render();
            L.focus(seekers.querySelector('button') || closeBtn);
        }

        function hide() {
            if (!st.shown) return;
            st.shown = false;
            sh.clock.stop();
            people.clear();
            sh.restore();
        }

        return {
            root: sh.root, show: show, hide: hide, refresh: function () { if (st.shown) render(); }, key: sh.key,
            dispose: function () { hide(); sh.dispose(); }
        };
    }

    ST.screens.crew = { create: create, progress: progress, card: card, doors: doors, roomArt: roomArt };
})(typeof window !== 'undefined' ? window : globalThis);
