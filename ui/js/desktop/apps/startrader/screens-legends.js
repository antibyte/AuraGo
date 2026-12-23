/* StarTrader screens-legends: the wall with the wanted posters of the six legends. Left the posters, right the file of the chosen one: charge,
   trick, prize, the trail so far and the one next step (hunt, course, map, cantina, reward). The rules live in ST.legends. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    ST.screens = ST.screens || {};

    const KEY = 'startrader.legend.';
    const SPOTS = 6;
    // width / height of the printed paper
    const PAPER = 0.746;
    const TILT = [-1.6, 1.1, -0.7, 1.5, -1.2, 0.8];
    const STEPS = 3;
    const NEWS_MS = 7000;

    // A small poster without a button, for the door in the cantina and the card in the port authority. p: null for an empty sheet.
    function mini(ctx, p, px, signal) {
        const L = ST.screensLife;
        const el = ctx.el;
        const sheet = L.picture(ctx, 'stt-poster__paper', signal);
        sheet.set('poster-paper');
        const people = L.faces(ctx);
        signal.addEventListener('abort', people.clear, { once: true });
        const face = p ? people.add(p.portrait, Math.round(px * 0.7), 'bust', 'neutral', '') : null;
        return el('span', { className: ['stt-poster', 'stt-poster--mini', p && p.state === STEPS ? 'stt-is-done' : null], style: { '--stt-pw': px + 'px', '--stt-tilt': (p ? TILT[p.index - 1] * 2 : 0) + 'deg' } }, [
            sheet.el,
            el('span', { className: 'stt-poster__print' }, [
                el('span', { className: 'stt-poster__wanted', text: ctx.t(KEY + 'ui.wanted') }), el('span', { className: 'stt-poster__face' }, face ? face.root : null)
            ]),
            p && p.state === STEPS ? el('span', { className: 'stt-poster__stamp', text: ctx.t(KEY + 'ui.done') }) : null
        ]);
    }

    function create(ctx) {
        const G = ST.screensG;
        const L = ST.screensLife;
        const el = ctx.el;
        const t = ctx.t;
        const st = { shown: false, id: '', list: [], cols: 3, size: 0 };

        const count = el('p', { className: 'stt-wall__count' });
        const board = el('div', { className: 'stt-wall__board', attrs: { role: 'group', 'aria-label': t(KEY + 'ui.title') } });
        const file = el('div', { className: 'stt-file stt-scroll', attrs: { 'aria-live': 'polite' } });
        const news = el('p', { className: 'stt-file__news', attrs: { role: 'status' } });
        const acts = el('footer', { className: 'stt-file__acts' });
        const closeBtn = ctx.kit.button({ labelKey: 'startrader.ui.close', kind: 'ghost', size: 'sm', onClick: function () { ctx.actions.closeOverlay(); } });
        const sh = L.shell(ctx, {
            name: 'legends', labelKey: KEY + 'ui.title', onKey: onKey,
            children: el('div', { className: 'stt-wall' }, [
                el('section', { className: 'stt-wall__side' }, [
                    el('div', { className: 'stt-wall__room', attrs: { 'aria-hidden': 'true' } }),
                    el('header', { className: 'stt-wall__head' }, [el('h2', { className: 'stt-life__title', text: t(KEY + 'ui.title') }), el('p', { text: t(KEY + 'ui.intro') }), count]),
                    board
                ]),
                el('section', { className: 'stt-wall__file' }, [closeBtn, file, news, acts])
            ])
        });
        const room = L.picture(ctx, 'stt-wall__roompic', sh.signal);
        sh.root.querySelector('.stt-wall__room').appendChild(room.el);
        const people = L.faces(ctx);
        const papers = [];

        function world() { return ctx.world(); }

        function dock() { return ctx.dock ? ctx.dock() : null; }

        function chosen() { return st.list.find(function (p) { return p.id === st.id; }) || null; }

        function has(service) {
            const d = dock();
            return !!(d && d.services && d.services[service]);
        }

        function amount(cr) { return ctx.fill(KEY + 'ui.cr', { cr: { cr: cr } }); }

        // ---- the wall ----

        // The posters fill the wall: as wide as three columns and two rows allow, on a narrow window two or three columns over the whole width.
        function measure() {
            const w = board.clientWidth, h = board.clientHeight;
            const small = !!(sh.root.closest && sh.root.closest('.stt-w-compact'));
            const gap = small ? 12 : 16;
            st.cols = small && w < 480 ? 2 : 3;
            const wide = (w - gap * (st.cols - 1)) / st.cols;
            const size = Math.max(96, Math.floor(small || !(h > 0) ? Math.min(wide, 210) : Math.min(wide, (h - gap - 10) / 2 * PAPER)));
            board.style.setProperty('--stt-pw', size + 'px');
            board.style.setProperty('--stt-cols', String(st.cols));
            return size;
        }

        function paper(i) {
            if (!papers[i]) papers[i] = L.picture(ctx, 'stt-poster__paper', sh.signal);
            papers[i].set('poster-paper');
            return papers[i].el;
        }

        function poster(p, i) {
            const done = p.state === STEPS;
            const mood = done || p.state === 0 ? 'neutral' : 'annoyed';
            const face = people.add(p.portrait, Math.round(st.size * 0.7), 'bust', mood, '');
            return el('button', {
                className: ['stt-poster', done ? 'stt-is-done' : null, p.hunted ? 'stt-is-hunted' : null], data: { legend: p.id, state: p.state },
                attrs: {
                    type: 'button', 'aria-pressed': p.id === st.id ? 'true' : 'false',
                    'aria-label': ctx.text(p.name) + '. ' + (done ? '' : t(KEY + 'ui.reward') + ' ' + amount(p.bounty) + '. ') + t(KEY + 'ui.trail' + p.state) + (p.hunted ? '. ' + t(KEY + 'ui.hunting') : '')
                },
                style: { '--stt-tilt': TILT[i] + 'deg', '--stt-i': i }, signal: sh.signal, on: { click: function () { pick(p.id, true); } }
            }, [
                paper(i),
                el('span', { className: 'stt-poster__print' }, [
                    el('span', { className: 'stt-poster__wanted', text: t(KEY + 'ui.wanted') }),
                    el('span', { className: 'stt-poster__face' }, face.root),
                    el('span', { className: 'stt-poster__name', text: ctx.text(p.name) }),
                    el('span', { className: 'stt-poster__cr', text: done ? '' : amount(p.bounty) })
                ]),
                done ? el('span', { className: 'stt-poster__stamp', text: t(KEY + 'ui.done') }) : (p.state ? el('span', { className: 'stt-poster__note', text: t(KEY + 'ui.step' + p.state) }) : null),
                p.hunted ? el('span', { className: 'stt-poster__flag' }, [L.glyph(ctx, 'fight', 16, 'dark'), t(KEY + 'ui.hunting')]) : null
            ]);
        }

        function renderBoard() {
            const w = world();
            st.list = w ? ST.legends.posters(w) : [];
            if (!chosen()) {
                const first = st.list.find(function (p) { return p.hunted; }) || st.list.filter(function (p) { return p.state < STEPS; }).sort(function (a, b) { return b.state - a.state; })[0] || st.list[0];
                st.id = first ? first.id : '';
            }
            const held = sh.active();
            const mark = held && held.dataset ? held.dataset.legend : '';
            people.clear();
            L.clear(board);
            st.size = measure();
            st.list.forEach(function (p, i) { board.appendChild(poster(p, i)); });
            for (let i = st.list.length; i < SPOTS; i++) {
                board.appendChild(el('p', { className: 'stt-poster stt-poster--free', style: { '--stt-tilt': TILT[i] + 'deg' } }, el('span', { text: i === st.list.length ? t(KEY + (i ? 'ui.free_next' : 'ui.free_first')) : '' })));
            }
            count.textContent = ctx.fill(KEY + 'ui.count', { n: st.list.filter(function (p) { return p.state === STEPS; }).length, max: SPOTS });
            if (mark) L.focus(board.querySelector('[data-legend="' + mark + '"]'));
        }

        // ---- the file ----

        function block(name, title, children) {
            return el('section', { className: 'stt-file__block stt-file__block--' + name }, [el('h4', { text: title })].concat(children));
        }

        function trail(p) {
            const list = [];
            for (let i = 1; i <= STEPS; i++) {
                list.push(el('li', { className: [i <= p.state ? 'stt-is-on' : null, i === p.state + 1 ? 'stt-is-next' : null] }, [
                    el('i', null, i <= p.state ? L.glyph(ctx, 'check', 15, 'dark') : null), el('span', { text: t(KEY + 'ui.step' + i) })
                ]));
            }
            return el('ol', { className: 'stt-file__trail' }, list);
        }

        function act(labelKey, kind, id, fn) {
            const b = ctx.kit.button({ labelKey: labelKey, kind: kind, size: 'md', silent: true, onClick: fn });
            b.dataset.act = id;
            acts.appendChild(b);
        }

        function here(p) {
            const w = world();
            return !!(p.place && w && p.place.g === w.loc.g && p.place.s === w.loc.s);
        }

        // A course that already leads there needs no second button press.
        function onCourse(p) {
            const c = p.place ? ST.course.get(world()) : null;
            if (!c) return false;
            return p.place.g === c.g ? c.toG === null && c.path[c.path.length - 1] === p.place.s : c.toG === p.place.g;
        }

        function renderActs(p) {
            const flying = !!(ctx.sim && ctx.sim());
            const waits = dock() ? ST.law.payableClaims(world(), dock()) : 0;
            if (p.state === STEPS) {
                if (waits > 0) act('startrader.admin.claim', 'primary', 'claim', claim);
                if (!p.prize.fitted && has('outfitter')) act(KEY + 'ui.outfitter', waits > 0 ? 'secondary' : 'primary', 'outfitter', function () { leave('outfitter'); });
                return;
            }
            if (!p.hunted) act(KEY + 'ui.hunt', 'primary', 'hunt', function () { hunt(p.id); });
            else if (flying && p.state === 2 && here(p)) act(KEY + 'ui.lair', 'primary', 'lair', toLair);
            else if (p.place && !here(p) && !onCourse(p)) act('startrader.map.set_course', 'primary', 'course', function () { course(p); });
            else if (has('cantina') && (p.state === 0 || (p.state === 1 && here(p)))) act(KEY + 'ui.cantina', 'primary', 'cantina', function () { leave('cantina'); });
            if (p.place) act(KEY + 'ui.map', 'secondary', 'map', function () { showMap(p); });
            if (p.hunted) act(KEY + 'ui.stop', 'ghost', 'stop', function () { hunt(''); });
        }

        function renderFile() {
            const p = chosen();
            const held = sh.active();
            const mark = held && acts.contains(held) ? held.dataset.act : '';
            L.clear(file);
            L.clear(acts);
            if (!p) {
                file.appendChild(el('p', { className: 'stt-file__none', text: t(KEY + 'ui.closed') }));
            } else {
                const done = p.state === STEPS;
                const waits = done && dock() ? ST.law.payableClaims(world(), dock()) : 0;
                const unpaid = done ? ST.player.unpaidClaims(world()) : 0;
                file.dataset.legend = p.id;
                [
                    el('header', { className: 'stt-file__head' }, [
                        el('p', { className: 'stt-file__title', text: ctx.text(p.title) }), el('h3', { text: ctx.text(p.name) }),
                        el('p', { className: 'stt-file__ship', text: ctx.fill(KEY + 'ui.ship', { ship: p.ship, hull: { key: 'startrader.hull.' + p.hull + '.name', params: {} } }) })
                    ]),
                    el('p', { className: 'stt-file__crime', text: ctx.text(p.crime) }),
                    trail(p),
                    unpaid > 0 ? el('p', { className: 'stt-file__money' }, [L.glyph(ctx, 'cr', 26, 'dark'), el('span', { text: waits > 0 ? ctx.fill(KEY + 'ui.claim_here', { cr: { cr: waits } }) : t(KEY + 'ui.claim_where') })]) : null,
                    done ? null : el('p', { className: 'stt-file__next', text: ctx.text(p.next) }),
                    p.threat ? el('p', { className: 'stt-file__threat', data: { threat: p.threat.id } }, [el('i', { attrs: { 'aria-hidden': 'true' } }), el('span', { text: ctx.text(p.threat.text) })]) : null,
                    done ? null : block('trick', t(KEY + 'ui.trick'), el('p', { text: L.tight(ctx.text(p.trick)) })),
                    block('prize', t(KEY + 'ui.prize'), [
                        el('div', { className: 'stt-file__item' }, [
                            ctx.kit.equipIcon(p.prize.item, 54),
                            el('div', null, [el('strong', { text: t('startrader.equip.' + p.prize.item + '.name') }), el('p', { text: L.tight(ctx.text(p.prize.effect)) })])
                        ]),
                        done ? el('p', { className: 'stt-file__next', text: ctx.text(p.next) }) : null
                    ])
                ].forEach(function (n) { if (n) file.appendChild(n); });
                renderActs(p);
            }
            acts.hidden = !acts.firstChild;
            file.scrollTop = 0;
            if (held && !held.isConnected) L.focus((mark && acts.querySelector('[data-act="' + mark + '"]')) || acts.querySelector('button') || closeBtn);
        }

        // What just happened, right above the buttons: a toast would lie on the posters.
        function tell(text, tone) {
            news.textContent = text = L.tight(text);
            news.dataset.tone = tone || '';
            news.hidden = !text;
            if (text) sh.clock.later(NEWS_MS, function () { if (news.textContent === text) tell(''); });
        }

        function render() {
            if (!st.shown || !world()) return;
            renderBoard();
            renderFile();
        }

        // ---- actions ----

        function pick(id, loud) {
            if (loud) G.play(ctx, 'click');
            if (id === st.id) return;
            st.id = id;
            tell('');
            Array.prototype.forEach.call(board.querySelectorAll('[data-legend]'), function (b) { b.setAttribute('aria-pressed', b.dataset.legend === id ? 'true' : 'false'); });
            renderFile();
            // on a narrow window the file lies under the posters
            if (loud && sh.root.closest('.stt-w-compact') && sh.win.scrollTo) sh.win.scrollTo({ top: file.parentNode.offsetTop - 8, behavior: G.motion(ctx) ? 'smooth' : 'auto' });
        }

        function hunt(id) {
            const r = ST.legends.hunt(world(), id);
            G.play(ctx, r.ok ? (id ? 'mission_accept' : 'click') : 'error');
            if (r.ok) ctx.actions.changed('legends');
            tell('');
            render();
        }

        function leave(tab, params) {
            G.play(ctx, 'click');
            ctx.actions.closeOverlay();
            ctx.actions.tab(tab, params);
        }

        function showMap(p) {
            const at = { mode: 'galaxy', g: p.place.g, s: p.place.s };
            if (ctx.sim && ctx.sim()) {
                G.play(ctx, 'click');
                ctx.actions.closeOverlay();
                ctx.actions.openOverlay('map', at);
            } else leave('map', at);
        }

        // Sets the course to the region or the lair; a legend in another galaxy leads through the gates.
        function course(p) {
            const w = world();
            const far = p.place.g !== w.loc.g;
            const ok = L.safe(function () {
                const way = far ? ST.course.gatePlan(w, w.loc.g, w.loc.s, p.place.g) : ST.routes.plan(ST.galaxy.galaxy(w.seed, w.loc.g), w.loc.s, p.place.s, ST.ships.stats(w.player.ship));
                if (!way || way.ok === false) return false;
                ST.course.set(w, { g: w.loc.g, path: way.path, toG: far ? p.place.g : null });
                return true;
            }, false);
            if (!ok) {
                G.play(ctx, 'error');
                tell(t('startrader.map.no_route'), 'bad');
                return;
            }
            const made = ST.course.counts(w);
            G.play(ctx, 'mission_accept');
            tell(far ? ctx.fill('startrader.map.course_set_gate', { name: ST.galaxy.stub(w.seed, p.place.g).name, hops: made.hops, jumps: made.jumps }) : ctx.fill('startrader.map.course_set', { name: p.place.name, jumps: made.total }), 'good');
            const hop = ctx.sim && ctx.sim() ? ST.course.nextHop(w) : null;
            if (hop) ctx.actions.setNav(hop.kind === 'gate' ? { kind: 'gate' } : { kind: 'jump', id: hop.s, x: 0, y: 0 });
            ctx.actions.changed('course');
            render();
        }

        function toLair() {
            G.play(ctx, 'mission_accept');
            ctx.actions.closeOverlay();
            ctx.actions.setNav({ kind: 'field', id: 'lair' });
        }

        function claim() {
            const r = ST.law.claimBounties(world(), dock());
            G.play(ctx, r.ok ? 'buy' : 'error');
            if (r.ok) ctx.actions.changed('admin');
            render();
            tell(r.ok ? ctx.fill('startrader.admin.claimed', { count: r.count, amount: { cr: r.paid } }) : ctx.text(r.reason), r.ok ? 'good' : 'bad');
        }

        // ---- keys ----

        function onKey(ev) {
            const at = sh.active();
            const posters = Array.prototype.slice.call(board.querySelectorAll('[data-legend]'));
            if (posters.indexOf(at) >= 0) {
                if (!sh.walk(ev, posters, st.cols)) return false;
                const now = sh.active();
                if (now) pick(now.dataset.legend, false);
                return true;
            }
            return sh.walk(ev, Array.prototype.slice.call(acts.querySelectorAll('button')).concat(closeBtn), 1);
        }

        // ---- screen interface ----

        const again = G.scheduler(function () {
            if (st.shown && Math.abs(measure() - st.size) > 3) render();
        }, sh.signal);
        G.observe(sh.win, again, sh.signal);

        function show(params) {
            if (!world()) throw new Error('no world');
            sh.remember();
            st.shown = true;
            st.id = params && params.id ? String(params.id) : '';
            room.set(dock() ? ST.screens.crew.roomArt(ctx) : 'room-cantina');
            tell('');
            sh.root.dataset.fresh = 'yes';
            sh.clock.later(1400, function () { sh.root.dataset.fresh = 'no'; });
            render();
            L.focus(board.querySelector('[aria-pressed="true"]') || closeBtn);
        }

        function hide() {
            if (!st.shown) return;
            st.shown = false;
            sh.clock.stop();
            people.clear();
            sh.restore();
        }

        return {
            root: sh.root, show: show, hide: hide, refresh: render, key: sh.key,
            dispose: function () { hide(); sh.dispose(); }
        };
    }

    ST.screens.legends = { create: create, mini: mini };
})(typeof window !== 'undefined' ? window : globalThis);
