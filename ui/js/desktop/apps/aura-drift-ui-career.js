/* Aura Drift - the menu pieces that belong to the career: the chapter map with its stars, the event card
   before a race, the results page (podium, star reveal, laps and sectors) and the gamepad bridge for the
   menus. Pure DOM builders over AD.career; aura-drift-ui.js owns the shell and calls into here.
   Every visible string goes through the translator the shell hands in (k.L). */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const kit = AD.uiKit;
    if (!kit || !AD.career) return;
    const el = kit.el, button = kit.button;
    const C = AD.career;
    const U = AD.uiCareer = {};

    const star = on => {
        const s = el('i', 'agdrift-star' + (on ? ' is-on' : ''));
        s.setAttribute('aria-hidden', 'true');
        return s;
    };
    const starRow = (count, className) => {
        const row = el('span', className || 'agdrift-stars');
        for (let i = 0; i < 3; i++) row.appendChild(star(i < count));
        return row;
    };
    const fill = (text, values) => AD.fmt(text, values);

    /* ---- event facts ------------------------------------------------------ */
    U.trackOf = event => (event.track ? AD.trackById(event.track) : null);
    U.eventName = (k, event) => {
        const track = U.trackOf(event);
        return track ? track.name : k.L('aura_drift.career.all_tracks');
    };
    /* Mode, laps, rivals and the conditions the track brings (night or day, weather). */
    U.chips = function (k, event) {
        const chips = [k.modeName(event.mode)];
        if (event.laps && event.mode === 'quick') chips.push(fill(k.L('aura_drift.career.laps'), { n: event.laps }));
        if (event.rivals) chips.push(fill(k.L('aura_drift.career.rivals'), { n: event.rivals }));
        const track = U.trackOf(event);
        const biome = track && AD.BIOMES && AD.BIOMES[track.biome];
        if (biome) {
            chips.push(k.L(biome.night ? 'aura_drift.career.night' : 'aura_drift.career.day'));
            if (biome.weather) chips.push(k.L('aura_drift.weather.' + biome.weather));
        }
        return chips;
    };
    function picture(event) {
        const track = U.trackOf(event);
        if (track) return AD.uiCards.trackPicture(track, (AD.BIOMES && AD.BIOMES[track.biome]) || { road: '#30343a', accent: '#9fd3ff', ground: '#243b2b' });
        const pic = el('span', 'agdrift-pic is-cup');
        pic.setAttribute('aria-hidden', 'true');
        pic.appendChild(el('span', 'agdrift-cup-count', String(AD.TRACKS.length)));
        return pic;
    }
    const accentOf = event => {
        const track = U.trackOf(event);
        return (track && AD.BIOMES && AD.BIOMES[track.biome] && AD.BIOMES[track.biome].accent) || '#ffb020';
    };

    /* ---- the chapter map -------------------------------------------------- */
    U.createPage = function (k) {
        const node = el('div', 'agdrift-career');
        /* The hero: the event that is next, with the rank and the one big button. */
        const head = el('div', 'agdrift-hero');
        const heroPic = el('div', 'agdrift-hero-pic');
        const heroMain = el('div', 'agdrift-hero-main');
        const rankLine = el('p', 'agdrift-rank-line');
        const rankName = el('span', 'agdrift-rank-name');
        const rankCount = el('span', 'agdrift-rank-count');
        const rankBar = el('span', 'agdrift-rank-bar');
        const rankFill = el('i');
        rankBar.appendChild(rankFill);
        rankLine.append(rankName, rankBar, rankCount);
        const heroKicker = el('p', 'agdrift-kicker');
        const heroTitle = el('h3', 'agdrift-hero-title');
        const heroTrack = el('p', 'agdrift-hero-track');
        const heroGo = button('', 'agdrift-hero-btn', () => { if (heroEvent) { k.sound('confirm'); k.openEvent(heroEvent); } });
        heroMain.append(rankLine, heroKicker, heroTitle, heroTrack, heroGo);
        head.append(heroPic, heroMain);
        let heroEvent = null;
        const chapters = el('div', 'agdrift-chapters');
        chapters.setAttribute('role', 'group');
        chapters.setAttribute('aria-label', k.L('aura_drift.settings.tab_career'));
        const chapterButtons = C.CHAPTERS.map(chapter => {
            const b = button('', 'agdrift-chapter', () => { view = chapter.id; k.sound('move'); refresh(); });
            b.dataset.chapter = String(chapter.id);
            const mark = el('span', 'agdrift-mark');
            mark.setAttribute('aria-hidden', 'true');
            for (let i = 0; i < 3; i++) mark.appendChild(el('i'));
            b.append(mark, el('span', 'agdrift-chapter-no', String(chapter.id)), el('span', 'agdrift-chapter-stars'));
            chapters.appendChild(b);
            return b;
        });
        const chapterHead = el('div', 'agdrift-chapter-head');
        const chapterTitle = el('h3', 'agdrift-chapter-title');
        const chapterDesc = el('p', 'agdrift-chapter-desc');
        chapterHead.append(chapterTitle, chapterDesc);
        const grid = el('div', 'agdrift-events');
        grid.setAttribute('role', 'group');
        node.append(head, chapters, chapterHead, grid);
        const syncChapters = AD.uiCards.roving(chapters, '.agdrift-chapter', true);
        const syncEvents = AD.uiCards.roving(grid, '.agdrift-event', false);

        let view = 0, signature = '';
        function refresh() {
            const state = k.career();
            const rank = C.rank(state);
            if (!view) view = C.resume(state).chapter;
            rankName.textContent = k.L('aura_drift.career.rank.' + rank.id);
            const lo = rank.at, hi = rank.nextAt === null ? C.MAX_STARS : rank.nextAt;
            rankFill.style.width = Math.round(100 * (hi > lo ? Math.min(1, (rank.total - lo) / (hi - lo)) : 1)) + '%';
            rankCount.textContent = rank.total + ' / ' + C.MAX_STARS;
            rankLine.title = fill(k.L('aura_drift.career.stars_of'), { n: rank.total, max: C.MAX_STARS }) + (rank.next
                ? '  ·  ' + fill(k.L('aura_drift.career.next_rank'), { name: k.L('aura_drift.career.rank.' + rank.next), n: rank.nextAt }) : '');
            const resume = C.resume(state);
            if (!heroEvent || heroEvent.id !== resume.id) {
                heroEvent = resume;
                heroPic.replaceChildren(picture(resume));
                heroTitle.textContent = k.modeName(resume.mode);
                heroTrack.textContent = U.eventName(k, resume);
            }
            heroKicker.textContent = fill(k.L('aura_drift.career.chapter'), { n: resume.chapter }) + '  ·  ' + fill(k.L('aura_drift.career.event'), { n: resume.index });
            heroGo.textContent = k.L(state.last ? 'aura_drift.career.continue' : 'aura_drift.career.begin');
            chapterButtons.forEach((b, i) => {
                const chapter = C.CHAPTERS[i];
                const open = C.chapterUnlocked(state, chapter.id), got = C.chapterStars(state, chapter.id);
                b.classList.toggle('is-locked', !open);
                b.setAttribute('aria-pressed', chapter.id === view ? 'true' : 'false');
                b.classList.toggle('is-active', chapter.id === view);
                b.querySelector('.agdrift-chapter-stars').textContent = got + '/' + chapter.events.length * 3;
                b.setAttribute('aria-label', fill(k.L('aura_drift.career.chapter'), { n: chapter.id }) + ', ' + k.L('aura_drift.career.chapter.' + chapter.id + '.name') +
                    ', ' + fill(k.L('aura_drift.career.stars_of'), { n: got, max: chapter.events.length * 3 }) +
                    (open ? '' : ', ' + fill(k.L('aura_drift.career.locked'), { n: chapter.need - C.total(state) })));
                b.querySelectorAll('.agdrift-mark i').forEach((bar, n) => bar.classList.toggle('is-on', got >= (n + 1) * 6));
            });
            const chapter = C.CHAPTERS[view - 1];
            const open = C.chapterUnlocked(state, view);
            chapterTitle.textContent = fill(k.L('aura_drift.career.chapter'), { n: view }) + '  ·  ' + k.L('aura_drift.career.chapter.' + view + '.name');
            chapterDesc.textContent = open
                ? k.L('aura_drift.career.chapter.' + view + '.desc')
                : fill(k.L('aura_drift.career.locked'), { n: chapter.need - C.total(state) });
            chapterDesc.classList.toggle('is-locked', !open);
            const next = C.next(state, state.last);
            const sig = view + '|' + chapter.events.map(id => C.mask(state, id)).join() + '|' + open + '|' + (next && next.id);
            if (sig !== signature) {
                signature = sig;
                grid.replaceChildren(...chapter.events.map(id => eventButton(C.eventById(id), state, open, next)));
            }
            syncChapters();
            syncEvents();
        }

        function eventButton(event, state, open, next) {
            const earned = C.stars(state, event.id);
            const b = el('button', 'agdrift-event' + (next && next.id === event.id ? ' is-next' : '') + (earned === 3 ? ' is-gold' : ''));
            b.type = 'button';
            b.dataset.event = event.id;
            b.style.setProperty('--acc', accentOf(event));
            b.setAttribute('aria-disabled', open ? 'false' : 'true');
            b.classList.toggle('is-locked', !open);
            b.appendChild(picture(event));
            b.appendChild(el('span', 'agdrift-event-no', String(event.index).padStart(2, '0')));
            b.appendChild(el('span', 'agdrift-event-title', k.modeName(event.mode)));
            b.appendChild(el('span', 'agdrift-event-track', U.eventName(k, event)));
            b.appendChild(starRow(earned));
            if (next && next.id === event.id) b.appendChild(el('span', 'agdrift-event-flag', k.L('aura_drift.career.next_up')));
            b.setAttribute('aria-label', k.modeName(event.mode) + ', ' + U.eventName(k, event) + ', ' + fill(k.L('aura_drift.career.stars_of'), { n: earned, max: 3 }));
            b.addEventListener('click', () => { if (open) { k.sound('confirm'); k.openEvent(event); } else k.sound('back'); });
            return b;
        }

        return {
            node: node, refresh: refresh,
            focusEvent(id) {
                const target = grid.querySelector(id ? '[data-event="' + id + '"]' : '.agdrift-event.is-next') || grid.querySelector('.agdrift-event');
                if (target) target.focus({ preventScroll: false });
            },
            showChapterOf(event) { if (event && view !== event.chapter) { view = event.chapter; refresh(); } }
        };
    };

    /* ---- the event card (before the race) --------------------------------- */
    U.createEventCard = function (k) {
        const node = el('div', 'agdrift-panel agdrift-eventcard');
        node.setAttribute('role', 'dialog');
        node.setAttribute('aria-modal', 'true');
        let current = null, back = null;
        node.addEventListener('keydown', e => {
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); api.close(true); return; }
            if (e.key !== 'Tab') return;
            const items = [...node.querySelectorAll('button')];
            const at = items.indexOf(document.activeElement);
            if (!items.length) return;
            e.preventDefault();
            items[(at + (e.shiftKey ? items.length - 1 : 1)) % items.length].focus();
        });
        const api = {
            node: node,
            get event() { return current; },
            open(event) {
                current = event;
                back = document.activeElement;
                const state = k.career();
                const mask = C.mask(state, event.id);
                node.replaceChildren();
                node.style.setProperty('--acc', accentOf(event));
                node.setAttribute('aria-label', k.modeName(event.mode) + ' · ' + U.eventName(k, event));
                const pic = el('div', 'agdrift-ec-pic');
                pic.appendChild(picture(event));
                pic.appendChild(el('span', 'agdrift-ec-no', String(event.index).padStart(2, '0')));
                const main = el('div', 'agdrift-ec-main');
                main.appendChild(el('p', 'agdrift-kicker', fill(k.L('aura_drift.career.chapter'), { n: event.chapter }) + '  ·  ' + k.L('aura_drift.career.chapter.' + event.chapter + '.name')));
                main.appendChild(el('h2', 'agdrift-ec-title', k.modeName(event.mode)));
                main.appendChild(el('p', 'agdrift-ec-track', U.eventName(k, event)));
                const chips = el('div', 'agdrift-chips');
                U.chips(k, event).slice(1).forEach(text => chips.appendChild(el('span', 'agdrift-chip', text)));
                main.appendChild(chips);
                main.appendChild(el('h3', 'agdrift-ec-goals-title', k.L('aura_drift.career.goals')));
                const goals = el('ol', 'agdrift-goals');
                event.goals.forEach((goal, i) => {
                    const on = !!(mask & (1 << i));
                    const li = el('li', 'agdrift-goal' + (on ? ' is-met' : ''));
                    const mark = star(on);
                    const text = el('span', 'agdrift-goal-text', C.goalText(goal, k.L));
                    const sr = el('span', 'agdrift-sr-only', ' ' + k.L(on ? 'aura_drift.career.star_on' : 'aura_drift.career.star_off'));
                    li.append(mark, text, sr);
                    goals.appendChild(li);
                });
                main.appendChild(goals);
                if (event.mode === 'cup') main.appendChild(el('p', 'agdrift-note', k.L('aura_drift.career.cup_note')));
                const actions = el('div', 'agdrift-ec-actions');
                const go = button(k.L('aura_drift.career.start_event'), 'agdrift-primary', () => { k.sound('start'); api.close(false); k.startEvent(event); });
                actions.append(go, button(k.L('aura_drift.career.back'), 'agdrift-secondary', () => api.close(true)));
                main.appendChild(actions);
                node.append(pic, main);
                node.hidden = false;
                window.setTimeout(() => { try { go.focus({ preventScroll: true }); } catch (_) { /* detached */ } }, 20);
            },
            close(restoreFocus) {
                if (node.hidden) return;
                node.hidden = true;
                current = null;
                if (restoreFocus) { k.sound('back'); try { back && back.focus({ preventScroll: true }); } catch (_) { /* gone */ } }
            }
        };
        node.hidden = true;
        return api;
    };

    /* ---- the results ------------------------------------------------------ */
    const clock = AD.formatTime;
    function valueText(goal, v) {
        if (v === null || v === undefined || !isFinite(v)) return '';
        switch (goal.t) {
        case 'finish': case 'pos': case 'won': return '#' + v;
        case 'time': return clock(v).slice(0, 8);
        case 'score': case 'cup': return Math.round(v).toLocaleString(document.documentElement.lang || undefined);
        case 'combo': return 'x' + v;
        case 'survive': return clock(v).slice(0, 5);
        default: return String(Math.round(v));
        }
    }

    /* The classification: one row per car, building up from the last place to the first. */
    function table(k, rows, ranking) {
        const wrap = el('table', 'agdrift-board');
        wrap.appendChild(el('caption', 'agdrift-sr-only', k.L('aura_drift.result.standings')));
        const list = el('tbody');
        const lead = rows[0];
        const timeOf = row => {
            if (row.out) return k.L('aura_drift.result.out');
            if (ranking === 'survival') return row.place === 1 ? k.L('aura_drift.result.winner') : '';
            if (row.time === null) return '';
            return row.place === 1 || lead.time === null ? clock(row.time).slice(0, 8) : '+' + (row.time - lead.time).toFixed(2) + ' s';
        };
        rows.forEach((row, i) => {
            const tr = el('tr', 'agdrift-row-p' + (row.you ? ' is-you' : '') + ' is-p' + row.place);
            tr.style.setProperty('--car', row.colour);
            tr.style.setProperty('--i', String(rows.length - 1 - i));
            const name = el('td', 'agdrift-row-name', row.you ? k.L('aura_drift.career.you') : row.name);
            /* Rivals show their face, the player's row the colour of the own car. */
            const who = el('td', 'agdrift-row-car');
            if (!row.you && row.driverId) who.appendChild(AD.driverBadgeNode(row.driverId, row.place === 1 ? 52 : 38));
            tr.append(el('td', 'agdrift-row-place', String(row.place)), who, name, el('td', 'agdrift-row-time', timeOf(row)));
            list.appendChild(tr);
        });
        wrap.appendChild(list);
        return wrap;
    }

    /* A number that runs up to its value. The text with the final value is what screen readers and
       reduced motion get at once. */
    function counting(node, text, later, delay, reduced) {
        const found = /^([^0-9]*)([0-9][0-9.,:]*)(.*)$/.exec(text);
        if (reduced || !found) { node.textContent = text; return; }
        const digits = found[2];
        node.setAttribute('aria-label', text);
        const zero = digits.replace(/[0-9]/g, '0');
        node.textContent = found[1] + zero + found[3];
        const plain = digits.replace(/[^0-9]/g, '');
        const target = Number(plain);
        const frame = step => {
            const e = 1 - Math.pow(1 - step / 18, 3);
            const now = String(Math.round(target * e)).padStart(plain.length, '0');
            let at = 0;
            const shaped = digits.replace(/[0-9]/g, () => now.charAt(at++));
            /* Times keep their leading zeros, counts lose them. */
            node.textContent = found[1] + (digits.indexOf(':') < 0 ? shaped.replace(/^[0.,]+(?=[0-9])/, '') : shaped) + found[3];
            if (step < 18) later(38, () => frame(step + 1));
            else node.textContent = text;
        };
        later(delay, () => frame(1));
    }

    /* Fills `body` and `buttons`; returns a function that stops the star reveal (timers). */
    U.buildResults = function (k, body, buttons, result, info) {
        const timers = [];
        const later = (ms, fn) => timers.push(window.setTimeout(fn, ms));
        const L = k.L;
        const mode = result.mode || 'quick';
        const tally = result.tally || {};
        const outcome = info.career && !info.career.pending ? info.career : null;
        const event = info.career ? C.eventById(info.career.eventId) : null;
        const modeRules = AD.modeRules(mode);

        body.replaceChildren();
        buttons.replaceChildren();
        const still = k.reduced();

        const hero = el('div', 'agdrift-res-hero');
        hero.appendChild(el('div', 'agdrift-res-kicker', event
            ? fill(L('aura_drift.career.chapter'), { n: event.chapter }) + '  ·  ' + fill(L('aura_drift.career.event'), { n: event.index }) + '  ·  ' + k.modeName(mode)
            : k.modeName(mode) + '  ·  ' + (info.track || '')));
        if (event) hero.appendChild(el('div', 'agdrift-res-track', U.eventName(k, event)));
        const big = el('div', 'agdrift-res-big');
        const medalClass = position => (position === 1 ? 'is-gold' : (position === 2 ? 'is-silver' : (position === 3 ? 'is-bronze' : '')));
        if (mode === 'drift_attack') {
            big.classList.add('is-score');
            big.appendChild(el('span', 'agdrift-res-pos', Math.round(result.score || 0).toLocaleString(document.documentElement.lang || undefined)));
            const medal = result.medal || 'none';
            big.appendChild(el('span', 'agdrift-res-medal is-' + medal, L('aura_drift.medal.' + medal)));
        } else if (mode === 'time_trial') {
            big.classList.add('is-score');
            big.appendChild(el('span', 'agdrift-res-pos', clock(result.time)));
        } else {
            const cls = medalClass(result.position);
            if (cls) big.classList.add(cls);
            big.appendChild(el('span', 'agdrift-res-pos', String(result.position || '-')));
            big.appendChild(el('span', 'agdrift-res-of', '/' + (result.field || info.field || '')));
        }
        hero.appendChild(big);
        const titleText = result.title ? L('aura_drift.title.' + result.title) : '';
        if (titleText) hero.appendChild(el('h2', 'agdrift-res-title', titleText));
        if (info.record) hero.appendChild(el('p', 'agdrift-record', mode === 'drift_attack' && k.labels.newRecordScore ? k.labels.newRecordScore : k.labels.newRecord));
        body.appendChild(hero);
        const bestPart = isFinite(result.bestLap) ? ', ' + k.labels.bestLap + ' ' + clock(result.bestLap).slice(0, 8) : '';
        body.dataset.say = [k.labels.results,
            mode === 'drift_attack' ? Math.round(result.score || 0).toLocaleString(document.documentElement.lang || undefined)
                : mode === 'time_trial' ? clock(result.time).slice(0, 8)
                    : k.labels.position + ' ' + (result.position || '-') + '/' + (result.field || info.field || ''),
            titleText].filter(Boolean).join('. ') + bestPart;

        /* The three goals: each star lights up in turn. */
        if (info.career && event) {
            const box = el('section', 'agdrift-res-goals');
            const head = el('div', 'agdrift-res-goals-head');
            const summary = outcome ? starRow(outcome.stars, 'agdrift-stars is-big') : null;
            head.appendChild(el('h3', 'agdrift-ec-goals-title', L('aura_drift.career.goals')));
            if (summary) head.appendChild(summary);
            box.appendChild(head);
            const list = el('ol', 'agdrift-goals');
            let slot = 0;
            event.goals.forEach((goal, i) => {
                const met = !!info.career.met[i];
                const fresh = outcome ? !!(outcome.gainedMask & (1 << i)) : false;
                const had = outcome ? !!(outcome.prevMask & (1 << i)) : false;
                const li = el('li', 'agdrift-goal' + (met || had ? ' is-met' : '') + (fresh ? ' is-fresh' : ''));
                const mark = star(false);
                const text = el('span', 'agdrift-goal-text', C.goalText(goal, L));
                const value = el('span', 'agdrift-goal-value', valueText(goal, info.career.values[i]));
                const sr = el('span', 'agdrift-sr-only', ' ' + L(met || had ? 'aura_drift.career.star_on' : 'aura_drift.career.star_off'));
                li.append(mark, text, value, sr);
                list.appendChild(li);
                if (fresh) {
                    const delay = 500 + slot++ * 520;
                    li.style.setProperty('--delay', delay + 'ms');
                    if (k.reduced()) mark.classList.add('is-on');
                    else later(delay, () => { mark.classList.add('is-on'); k.sound('confirm'); });
                } else if (met || had) mark.classList.add('is-on');
            });
            box.appendChild(list);
            if (outcome) {
                const note = outcome.gained > 0
                    ? fill(L('aura_drift.career.new_stars'), { n: outcome.gained }) : L('aura_drift.career.no_star');
                box.appendChild(el('p', 'agdrift-res-gain' + (outcome.gained > 0 ? ' is-gain' : ''), note));
                const banners = [];
                if (outcome.chapterUnlocked) banners.push(fill(L('aura_drift.career.chapter_open'), { n: outcome.chapterUnlocked }));
                if (outcome.rankUp) banners.push(fill(L('aura_drift.career.rank_up'), { name: L('aura_drift.career.rank.' + outcome.rank.id) }));
                if (outcome.done) banners.push(L('aura_drift.career.complete'));
                banners.forEach(text => box.appendChild(el('p', 'agdrift-res-banner', text)));
            } else if (event.mode === 'cup') box.appendChild(el('p', 'agdrift-note', L('aura_drift.career.cup_note')));
            body.appendChild(box);
        }

        if (info.standings && info.standings.length > 1) body.appendChild(table(k, info.standings, modeRules.ranking));

        const tiles = [];
        if (mode !== 'drift_attack') tiles.push([k.labels.finish, clock(result.time).slice(0, 8)]);
        if (mode !== 'drift_attack' && result.style) tiles.push([L('aura_drift.result.score'), Math.round(result.score || 0).toLocaleString(document.documentElement.lang || undefined)]);
        if (isFinite(result.bestLap) && modeRules.laps !== 99) tiles.push([k.labels.bestLap, clock(result.bestLap).slice(0, 8)]);
        if (tally.topSpeed > 1) tiles.push([L('aura_drift.result.top_speed'), Math.round(tally.topSpeed * 3.6) + ' km/h']);
        if (result.style) tiles.push([k.labels.bestCombo, 'x' + (result.style.maxMultiplier || 1) + ' · ' + (result.style.drifts || 0) + ' ' + k.labels.combo]);
        if (mode === 'cup' && info.cupTotal !== undefined) tiles.push([L('aura_drift.result.cup_total'), String(info.cupTotal) + (result.points ? '  (+' + result.points + ')' : '')]);
        if (mode === 'elimination' || mode === 'hot_potato') {
            if (result.eliminatedAt !== null && result.eliminatedAt !== undefined) {
                tiles.push([k.line('aura_drift.result.eliminated_at', clock(result.eliminatedAt).slice(0, 8)), '']);
            } else tiles.push([L('aura_drift.result.survived'), '']);
        }
        const grid = el('div', 'agdrift-res-grid');
        tiles.forEach(([label, value], i) => {
            const r = el('div', 'agdrift-tile');
            r.style.setProperty('--i', String(i));
            if (value) {
                const number = el('strong', 'agdrift-tile-value');
                counting(number, value, later, 650 + i * 110, still);
                r.append(number, el('span', 'agdrift-tile-label', label));
            } else r.append(el('strong', 'agdrift-tile-value is-text', label));
            grid.appendChild(r);
        });
        body.appendChild(grid);

        const laps = (info.laps || []).filter(isFinite);
        const sectors = (result.sectors || []).map((s, i) => [i, s]).filter(x => isFinite(x[1]));
        if ((laps.length > 1 || sectors.length) && mode !== 'drift_attack') {
            const best = Math.min.apply(null, laps);
            const times = el('div', 'agdrift-times');
            if (laps.length > 1) {
                const row = el('div', 'agdrift-time-row');
                row.appendChild(el('span', 'agdrift-time-label', L('aura_drift.result.laps')));
                laps.forEach((t, i) => row.appendChild(el('span', 'agdrift-time-chip' + (t === best ? ' is-best' : ''), (i + 1) + '  ' + clock(t).slice(0, 8))));
                times.appendChild(row);
            }
            if (sectors.length) {
                const row = el('div', 'agdrift-time-row');
                row.appendChild(el('span', 'agdrift-time-label', L('aura_drift.result.sectors')));
                sectors.forEach(([i, t]) => row.appendChild(el('span', 'agdrift-time-chip is-sector', 'S' + (i + 1) + '  ' + clock(t).slice(3, 9))));
                times.appendChild(row);
            }
            body.appendChild(times);
        }

        const counts = result.tricks && result.tricks.counts ? result.tricks.counts : {};
        const ids = Object.keys(counts).filter(id => counts[id] > 0).sort((a, b) => counts[b] - counts[a]).slice(0, 6);
        if (ids.length) {
            const chips = el('div', 'agdrift-chips');
            chips.setAttribute('aria-label', L('aura_drift.result.tricks'));
            ids.forEach(id => chips.appendChild(el('span', 'agdrift-chip', L('aura_drift.trick.' + id) + ' ×' + counts[id])));
            body.appendChild(chips);
        }
        const tallyLines = [];
        if (tally.airTime >= 1) tallyLines.push(k.line('aura_drift.result.air_time', Math.round(tally.airTime)));
        if (tally.animalHits > 0) tallyLines.push(k.line('aura_drift.result.animals', tally.animalHits));
        if (tally.smashed > 0) tallyLines.push(k.line('aura_drift.result.smashed', tally.smashed));
        if (tally.spiderHits > 0) tallyLines.push(k.line('aura_drift.result.spider', tally.spiderHits));
        if (tally.zombieHits > 0) tallyLines.push(k.line('aura_drift.result.zombie', tally.zombieHits));
        if (tallyLines.length) {
            const list = el('ul', 'agdrift-tally');
            tallyLines.forEach(text => list.appendChild(el('li', null, text)));
            body.appendChild(list);
        }
        if (info.photo) body.appendChild(info.photo);

        /* Buttons: the event to play next or the retry is the loud one. */
        const retry = label => button(label, 'agdrift-primary', () => { k.sound('confirm'); k.callbacks.onRestart(); });
        const retry2 = label => button(label, 'agdrift-secondary', () => { k.sound('confirm'); k.callbacks.onRestart(); });
        const nextEvent = outcome && outcome.next && outcome.stars > 0 ? C.eventById(outcome.next) : null;
        if (nextEvent) {
            buttons.appendChild(button(L('aura_drift.career.next_event'), 'agdrift-primary', () => { k.sound('confirm'); k.startEvent(nextEvent); }));
            buttons.appendChild(retry2(L('aura_drift.career.retry')));
        } else if (info.hasNext) {
            buttons.appendChild(button(k.labels.nextTrack, 'agdrift-primary', () => { k.sound('confirm'); k.callbacks.onNext(); }));
            buttons.appendChild(retry2(k.labels.restart));
        } else {
            buttons.appendChild(retry(event ? L('aura_drift.career.retry') : k.labels.restart));
        }
        buttons.appendChild(button(k.labels.menu, 'agdrift-secondary', () => { k.sound('back'); k.callbacks.onQuit(); }));
        return () => { timers.forEach(t => window.clearTimeout(t)); timers.length = 0; };
    };

    /* ---- the start and the end of an event, for the shell ------------------- */
    U.eventFacts = function (config, settings, labels, t) {
        const mode = config.mode || 'quick';
        const named = { quick: labels.quickRace, time_trial: labels.timeTrial, cup: labels.cup, daily: labels.daily };
        return { mode: named[mode] || t('aura_drift.mode.' + mode + '.name'), car: AD.carById(config.carId || settings.car).name };
    };
    U.flyinCard = function (facts, race, labels, t) {
        const meta = race.laps > 0 && race.laps < 99 ? [labels.laps + ' ' + race.laps] : [];
        meta.push((race.track.length / 1000).toLocaleString(document.documentElement.lang || undefined, { maximumFractionDigits: 2, minimumFractionDigits: 2 }) + ' km');
        return { kicker: facts.mode + '  \u00b7  ' + facts.car, name: AD.trackName(race.track, t), meta: meta.join('  \u00b7  ') };
    };

    /* The books of a finished race: bests, cup points and career stars. Changes `o.bests`,
       `o.cupScores`, `o.career` and the title of `o.result` and saves what has to be saved. */
    U.settleRace = function (o) {
        const race = o.race, result = o.result, bests = o.bests, readonly = o.readonly;
        const track = race.track, carId = race.cars[0].v.car.id;
        /* Bests: a time-trial lap record (with a complete tape, D5) or a drift-attack score.
           A quick-race tape is never stored: weapons and rescue would desync the ghost. */
        let record = false, newTape = false;
        if (!readonly && race.mode === 'time_trial' && result.tapeComplete === true && !result.dnf) {
            const previous = bests[track.id];
            record = !previous || result.time < previous.time;
            if (record || previous.handling !== AD.GHOST_HANDLING || result.time < previous.ghostTime) {
                const tape = Array.isArray(result.tape) ? AD.encodeTape(result.tape) : result.tape;
                bests[track.id] = { time: record ? result.time : previous.time, carId: record ? carId : previous.carId,
                    handling: AD.GHOST_HANDLING, ghostTime: result.time, ghostCarId: carId, tape };
                newTape = true;
            }
        } else if (!readonly && race.mode === 'drift_attack' && result.score > 0) {
            const previous = bests['drift:' + track.id];
            if (!previous || result.score > previous.score) {
                bests['drift:' + track.id] = { score: Math.round(result.score), carId: carId };
                record = true;
            }
        }
        if (record || newTape) AD.saveBests(bests, readonly);
        if (typeof AD.pickResultTitle === 'function') result.title = AD.pickResultTitle(result, race.cars[0], race);
        /* Cup points accumulate across the cup (six slots, AD.cupPoints per place). */
        let cupTotal;
        if (race.mode === 'cup' && race.standings) {
            race.standings.forEach((car, place) => {
                o.cupScores[car.index] = (o.cupScores[car.index] || 0) + AD.cupPoints(place + 1);
            });
            cupTotal = o.cupScores[0];
        }
        /* Career: a cup counts after its last race, every other event right away. */
        const hasNext = race.mode === 'cup' && o.cupIndex < AD.TRACKS.length - 1;
        let outcome = null;
        if (o.career && o.config && o.config.career) {
            outcome = AD.career.complete(o.career, o.config.career, result, { cupTotal: cupTotal, cupFinal: !hasNext });
            AD.career.save(o.career, readonly);
        }
        return { record: record, cupTotal: cupTotal, hasNext: hasNext, career: outcome };
    };

    /* The first three stand on the podium when the player is one of them, otherwise the player's car
       on the turntable. `frame` is the share of the window the results panel leaves free. */
    U.stageSpec = function (result, info, settings, width) {
        const rows = info.standings;
        const podium = rows && rows.length > 2 && !result.dnf && result.position <= 3
            ? rows.slice(0, 3).map(row => ({ carId: row.carId, place: row.place, livery: row.you ? settings.livery : 0 })) : null;
        /* The width of the results panel, as the style sheet sets it. */
        const rail = width > 1100 ? Math.min(760, Math.max(520, width * 0.46))
            : width > 760 ? Math.min(520, Math.max(420, width * 0.49)) : 0;
        return {
            carId: result.carId || settings.car, livery: settings.livery, biomeId: info.biomeId || 'alpine',
            podium: podium, frame: width > 0 ? (width - rail) / width : 1
        };
    };

    /* The result the debug surface shows on the results page; `spec` overrides any field. */
    U.demoResult = function (carId, spec) {
        return Object.assign({
            mode: 'quick', time: 94.372, bestLap: 46.118, position: 2, field: 6, carId: carId, points: 18,
            score: 18450, medal: 'silver', title: 'air_force', eliminatedAt: null, dnf: false, won: false,
            style: { banked: 18450, pending: 0, maxMultiplier: 4.5, drifts: 12 },
            tricks: { counts: { barrel_roll: 3, flat_spin: 2, cow_vault: 1, drift_pink: 4, slingshot: 2 }, best: 1800 },
            tally: { airTime: 23.4, animalHits: 5, smashed: 7 }
        }, spec || {});
    };

    /* ---- gamepad bridge for the menus ------------------------------------- */
    /* D-pad and left stick move (as arrow keys on the focused element), A presses, B goes back,
       LB and RB switch the tab. Polls only while a menu is up and a pad is connected. */
    U.attachGamepad = function (root, hooks) {
        if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return { stop() {} };
        const held = {};
        let timer = 0;
        const fire = key => {
            if (hooks.used) hooks.used();
            const target = root.contains(document.activeElement) && document.activeElement !== root ? document.activeElement : null;
            if (!target) { hooks.focusFirst(); return; }
            target.dispatchEvent(new KeyboardEvent('keydown', { key: key, bubbles: true, cancelable: true }));
        };
        function poll() {
            if (!hooks.active()) return;
            let pads;
            try { pads = navigator.getGamepads(); } catch (_) { return; }
            const pad = pads && Array.prototype.find.call(pads, p => p && p.connected);
            if (!pad) return;
            const now = Date.now();
            const down = i => !!(pad.buttons[i] && pad.buttons[i].pressed);
            const ax = pad.axes[0] || 0, ay = pad.axes[1] || 0;
            const inputs = {
                ArrowUp: down(12) || ay < -0.6, ArrowDown: down(13) || ay > 0.6,
                ArrowLeft: down(14) || ax < -0.6, ArrowRight: down(15) || ax > 0.6,
                A: down(0), B: down(1), LB: down(4), RB: down(5)
            };
            for (const name of Object.keys(inputs)) {
                const on = inputs[name];
                const since = held[name] || 0;
                if (!on) { held[name] = 0; continue; }
                const arrow = name.startsWith('Arrow');
                if (since && !(arrow && now - since > 380)) continue;
                if (since && arrow) held[name] = now - 250;   /* repeat every 130 ms after the first delay */
                else held[name] = now;
                if (arrow) fire(name);
                else if (name === 'A') { if (hooks.used) hooks.used(); const t = document.activeElement; if (t && root.contains(t) && t.click) t.click(); else hooks.focusFirst(); }
                else if (name === 'B') hooks.back();
                else hooks.tab(name === 'LB' ? -1 : 1);
            }
        }
        timer = window.setInterval(poll, 60);
        return { stop() { window.clearInterval(timer); timer = 0; } };
    };
})();
