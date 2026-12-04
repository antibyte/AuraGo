/* Runenpfad tower UI: the daily climb card (world map, tower tab), the daily result card and the badge page (chronicle tab).
 * Builds DOM with createElement/textContent only. The logic lives in tower.js (RunenpfadTower, DOM-free); this file only shows it.
 * Options: { t, fill, el?, host, formatTime?, profile(), onStartDaily(ymd), onAgain(), onBack(), now?() }.
 * `showResult(res)` expects the recordDaily result plus `floors` (cleared, 0..5) and `time` (seconds). */
(function (root) {
    'use strict';

    const GUARD_MS = 350; // the key that ended the run must not act on the card
    const TIPS = { Enter: 'again', NumpadEnter: 'again', Space: 'again', KeyJ: 'again', KeyR: 'again', Escape: 'back' };

    // Local calendar day as YYYYMMDD. This is the only Date use of the tower and it stays in the UI.
    function ymdOf(date) {
        const d = date || new Date();
        return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
    }

    function create(o) {
        const t = o.t;
        const fill = o.fill;
        const host = o.host;
        const el = typeof o.el === 'function' ? o.el : function (tag, className, text) {
            const node = root.document.createElement(tag);
            if (className) node.className = className;
            if (text !== undefined) node.textContent = text;
            return node;
        };
        const clock = function () { return root.performance && typeof root.performance.now === 'function' ? root.performance.now() : 0; };
        const fmt = typeof o.formatTime === 'function' ? o.formatTime : function (s) {
            const n = Math.max(0, Math.floor(Number(s) || 0));
            return Math.floor(n / 60) + ':' + (n % 60 < 10 ? '0' : '') + (n % 60);
        };
        const today = function () { return ymdOf(typeof o.now === 'function' ? o.now() : null); };
        const tower = function () { return root.RunenpfadTower || null; };
        const dailyFloors = (tower() && tower().DAILY_FLOORS) || 5;

        const card = el('div', 'rp-card rp-daily-result');
        card.hidden = true;
        card.setAttribute('role', 'dialog');
        card.setAttribute('aria-modal', 'false');
        const title = el('h2');
        const lines = el('ul', 'rp-daily-lines');
        const row = el('div', 'rp-row-actions');
        const againBtn = el('button', 'rp-btn rp-btn-primary');
        const backBtn = el('button', 'rp-btn');
        [againBtn, backBtn].forEach(function (b) { b.type = 'button'; });
        againBtn.dataset.rpDailyAgain = '1';
        backBtn.dataset.rpDailyBack = '1';
        row.append(againBtn, backBtn);
        card.append(title, lines, row);
        if (host) host.append(card);
        let shownAt = 0;

        function hideResult() { card.hidden = true; }
        function again() { hideResult(); if (o.onAgain) o.onAgain(); }
        function back() { hideResult(); if (o.onBack) o.onBack(); }
        againBtn.addEventListener('click', again);
        backBtn.addEventListener('click', back);

        function line(text, cls) {
            lines.append(el('li', 'rp-daily-line' + (cls ? ' ' + cls : ''), text));
        }

        function showResult(res) {
            res = res || {};
            title.textContent = t('runenpfad.daily.result_title');
            lines.replaceChildren();
            line(fill('runenpfad.daily.result_floors', { n: (res.floors | 0) + '/' + dailyFloors }));
            line(fill('runenpfad.daily.result_time', { time: fmt(res.time) }));
            if (res.newBest) line(t('runenpfad.daily.new_best'), 'is-best');
            if (res.reward > 0) line(fill('runenpfad.daily.reward', { coins: res.reward }), 'is-reward');
            if (res.streak > 0) line(fill('runenpfad.daily.streak', { n: res.streak }));
            (res.badges || []).forEach(function (id) { line(fill('runenpfad.badge.earned_toast', { name: t('runenpfad.badge.' + id) }), 'is-badge'); });
            againBtn.textContent = t('runenpfad.daily.again');
            backBtn.textContent = t('runenpfad.daily.back');
            card.hidden = false;
            shownAt = clock();
            againBtn.focus({ preventScroll: true });
        }

        function isOpen() { return !card.hidden; }

        // End of a daily floor: after the last floor, or after a defeat, the climb is recorded and the result card opens.
        // `run` = { ymd, time } already includes this floor. Returns true when the result card opened.
        function endFloor(sim, won, run) {
            const T = tower();
            if ((won && sim.endlessFloor < dailyFloors) || !T || typeof T.recordDaily !== 'function') return false;
            const floors = won ? sim.endlessFloor : Math.max(0, sim.endlessFloor - 1);
            const time = Math.min(86400, Math.round(run.time));
            const res = T.recordDaily(sim.profile, run.ymd, floors, time); // the sim profile is the source of truth during a run
            if (o.onRecorded) o.onRecorded();
            showResult(Object.assign({ floors: floors, time: time }, res));
            return true;
        }

        // While the result card is open it takes every key except Tab; Enter, Space, J or R run again, Esc goes back.
        function handleKey(ev) {
            if (card.hidden || ev.code === 'Tab') return false;
            ev.preventDefault();
            const act = TIPS[ev.code];
            if (!act || ev.repeat || clock() - shownAt < GUARD_MS) return true;
            (act === 'again' ? againBtn : backBtn).click();
            return true;
        }

        // The daily climb on the tower tab: today's best, the streak, the two modifiers of the day and the start button.
        function renderDailyCard(container, opts) {
            const T = tower();
            if (!T || typeof T.validYmd !== 'function') return;
            const profile = o.profile();
            const ymd = today();
            const box = el('div', 'rp-shop-item rp-daily');
            box.append(el('div', 'rp-shop-title', t('runenpfad.daily.title')), el('p', 'rp-shop-desc', t('runenpfad.daily.desc')));
            const mods = T.floorModsFor ? T.floorModsFor({ mode: 'endless', endlessFloor: 1, daily: ymd }) : [];
            if (mods.length) {
                const tags = el('div', 'rp-tags rp-daily-mods');
                mods.forEach(function (m) {
                    const tag = el('span', 'rp-tag rp-tag-mod', t(m.nameKey));
                    tag.title = t(m.descKey);
                    tags.append(tag);
                });
                box.append(tags);
            }
            const best = profile.dailyBest || { f: 0, t: 0 };
            if (profile.dailyDate === ymd && best.f > 0) box.append(el('p', 'rp-daily-best', fill('runenpfad.daily.best', { floors: best.f, time: fmt(best.t) })));
            if (profile.dailyStreak > 0) box.append(el('p', 'rp-daily-streak', fill('runenpfad.daily.streak', { n: profile.dailyStreak })));
            if (profile.dailyLast === ymd) box.append(el('p', 'rp-daily-cleared', t('runenpfad.daily.cleared')));
            const start = el('button', 'rp-btn-primary', t('runenpfad.daily.start'));
            start.type = 'button';
            start.dataset.rpDailyStart = String(ymd);
            start.disabled = !!(opts && opts.locked) || !T.validYmd(ymd);
            start.addEventListener('click', function () { if (o.onStartDaily) o.onStartDaily(ymd); });
            box.append(start);
            container.append(box);
        }

        // The badge page below the chronicle: name, the condition, and the coin reward once earned.
        function renderBadges(container) {
            const T = tower();
            if (!T || typeof T.badgeState !== 'function') return;
            const list = T.badgeState(o.profile()) || [];
            const earned = list.filter(function (b) { return b.earned; }).length;
            const box = el('div', 'rp-journal rp-badges');
            const headRow = el('div', 'rp-journal-head');
            headRow.append(el('h3', 'rp-journal-title', t('runenpfad.badge.page_title')), el('span', 'rp-journal-count rp-num', fill('runenpfad.badge.count', { n: earned, total: list.length })));
            box.append(headRow);
            list.forEach(function (b, i) {
                const r = el('div', 'rp-chron-row rp-badge-row' + (b.earned ? ' is-seen' : ''));
                r.dataset.rpBadge = b.id;
                const text = el('span', 'rp-badge-text');
                text.append(el('strong', 'rp-chron-title', t(b.nameKey || 'runenpfad.badge.' + b.id)), el('span', 'rp-badge-desc', t(b.descKey || 'runenpfad.badge.' + b.id + '_desc')));
                r.append(el('span', 'rp-chron-no', String(i + 1)), text, el('span', 'rp-badge-state rp-num' + (b.earned ? ' is-earned' : ''), b.earned ? fill('runenpfad.badge.reward', { coins: b.coins }) : t('runenpfad.badge.locked')));
                box.append(r);
            });
            container.append(box);
        }

        return { renderDailyCard: renderDailyCard, renderBadges: renderBadges, showResult: showResult, endFloor: endFloor, dailyFloors: dailyFloors, hideResult: hideResult, isOpen: isOpen, handleKey: handleKey, card: card, todayYmd: today };
    }

    root.RunenpfadTowerUi = { create: create, ymdOf: ymdOf };
})(typeof window !== 'undefined' ? window : globalThis);
