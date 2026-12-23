// Page "jobs": every job grouped by day, filtered by state and patched in place. Rows come from KaggleJobs.
(function () {
    'use strict';

    const FILTERS = [
        { id: 'all', key: 'all', has: () => true },
        { id: 'running', key: 'filter_running', has: (job, kit) => kit.hub.isActive(job) },
        { id: 'attention', key: 'filter_attention', has: job => job.status === 'failed' || job.status === 'unknown' },
        { id: 'finished', key: 'filter_finished', has: job => ['completed', 'cancelled', 'resolved_unknown'].includes(job.status) }
    ];
    const EMPTY = { all: 'jobs_empty_hint', running: 'jobs_empty_running', attention: 'jobs_empty_attention', finished: 'jobs_empty_finished' };
    const TICK = 30000;
    // The stream needs a moment after opening the page before silence means anything.
    const GRACE = 2500;

    function mount(host, route, kit) {
        const h = kit.h;
        const state = route.state || (route.state = {});
        const offs = [];
        const rows = new Map();
        const groups = new Map();
        let filter = FILTERS.some(entry => entry.id === (state.filter || route.filter)) ? state.filter || route.filter : 'all';
        let disposed = false;
        let failed = false;
        let grace = null;
        host.classList.add('kg-work', 'kg-jobs-page');

        const segments = h('div', { class: 'kg-seg', role: 'group', 'aria-label': kit.t('jobs') }, FILTERS.map(entry => h('button', {
            type: 'button', 'aria-pressed': String(entry.id === filter), data: { filter: entry.id },
            on: { click: () => choose(entry.id) }
        }, h('span', { text: kit.t(entry.key) }), h('span', { class: 'kg-seg-count' }))));
        segments.addEventListener('keydown', event => {
            const buttons = [...segments.children];
            const index = buttons.indexOf(document.activeElement);
            if (index < 0 || event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
            event.preventDefault();
            const next = buttons[(index + (event.key === 'ArrowRight' ? 1 : buttons.length - 1)) % buttons.length];
            next.focus();
            next.click();
        });
        const offline = h('div', { class: 'kg-live-lost', role: 'status', hidden: true }, h('span', { class: 'kg-spin', 'aria-hidden': 'true' }), h('span', { text: kit.t('live_lost') }));
        const list = h('div', { class: 'kg-job-groups' });
        host.append(h('header', { class: 'kg-head' }, h('div', { class: 'kg-head-title' }, h('h1', { text: kit.t('jobs') }), h('p', { text: kit.t('jobs_lead') })), segments), offline, list);

        function choose(id) {
            filter = state.filter = route.filter = id;
            for (const button of segments.children) button.setAttribute('aria-pressed', String(button.dataset.filter === id));
            paint();
        }

        function dayOf(job) {
            const stamp = kit.time(job.created);
            if (stamp === null) return { id: 'none', label: kit.t('jobs') };
            const date = new Date(stamp);
            const midnight = new Date();
            midnight.setHours(0, 0, 0, 0);
            const id = [date.getFullYear(), date.getMonth(), date.getDate()].join('-');
            if (stamp >= midnight.getTime()) return { id, label: kit.t('today') };
            if (stamp >= midnight.getTime() - 86400000) return { id, label: kit.t('yesterday') };
            return { id, label: new Intl.DateTimeFormat(kit.lang, { weekday: 'long', day: 'numeric', month: 'long' }).format(date) };
        }

        function group(entry) {
            let element = groups.get(entry.id);
            if (!element) {
                element = h('section', { class: 'kg-sec', data: { group: entry.id } }, h('div', { class: 'kg-sec-head' }, h('h2')), h('div', { class: 'kg-feed' }));
                groups.set(entry.id, element);
            }
            element.querySelector('h2').textContent = entry.label;
            return element;
        }

        // Puts children in order and leaves those that already are in place untouched.
        function arrange(parent, children) {
            children.forEach((child, index) => {
                if (parent.children[index] !== child) parent.insertBefore(child, parent.children[index] || null);
            });
            while (parent.children.length > children.length) parent.lastElementChild.remove();
        }

        function rowFor(job) {
            let row = rows.get(job.id);
            if (row) window.KaggleJobs.patch(row, job);
            else {
                row = window.KaggleJobs.row(job, kit);
                rows.set(job.id, row);
            }
            return row;
        }

        function emptyView() {
            list.replaceChildren(kit.empty({ icon: filter === 'attention' ? 'check' : 'jobs', title: kit.t(filter === 'attention' ? 'jobs_all_fine' : 'no_jobs'), text: kit.t(EMPTY[filter]) }));
        }

        function paint() {
            if (disposed || failed || !kit.hub.loaded) return;
            const all = kit.hub.jobs();
            for (const button of segments.children) {
                const entry = FILTERS.find(item => item.id === button.dataset.filter);
                const count = all.filter(job => entry.has(job, kit)).length;
                button.lastElementChild.textContent = count ? kit.number(count) : '';
            }
            const shown = all.filter(job => FILTERS.find(item => item.id === filter).has(job, kit));
            const held = list.contains(document.activeElement) ? document.activeElement : null;
            const heldRow = held?.closest('.kg-job');
            const heldIndex = heldRow ? [...list.querySelectorAll('.kg-job')].indexOf(heldRow) : -1;
            const wanted = new Map();
            for (const job of shown) {
                const unclear = filter === 'attention' && job.status === 'unknown';
                const day = unclear ? { id: 'unknown', label: kit.t('clear_first') } : dayOf(job);
                if (!wanted.has(day.id)) wanted.set(day.id, { ...day, jobs: [] });
                wanted.get(day.id).jobs.push(job);
            }
            const ordered = [...wanted.values()].sort((a, b) => Number(b.id === 'unknown') - Number(a.id === 'unknown'));
            if (!shown.length) emptyView();
            else {
                const sections = ordered.map(entry => {
                    const element = group(entry);
                    arrange(element.querySelector('.kg-feed'), entry.jobs.map(rowFor));
                    return element;
                });
                arrange(list, sections);
            }
            for (const [id, row] of rows) {
                if (!shown.some(job => job.id === id)) {
                    row.remove();
                    if (!kit.hub.job(id)) rows.delete(id);
                }
            }
            // Moving a row drops the focus: give it back, or go to the neighbour of a row that left the filter.
            if (!held || document.activeElement === held) return;
            if (held.isConnected) {
                held.focus({ preventScroll: true });
                return;
            }
            const left = [...list.querySelectorAll('.kg-job')];
            const next = left[Math.min(heldIndex, left.length - 1)];
            (next?.querySelector('button, a') || segments.querySelector('[aria-pressed="true"]')).focus({ preventScroll: true });
        }

        async function load() {
            failed = false;
            if (!kit.hub.loaded) list.replaceChildren(kit.skeleton('row', 5));
            try {
                if (kit.status.enabled === undefined) await kit.refreshStatus();
                await kit.hub.load();
                if (!disposed) paint();
            } catch (error) {
                if (disposed || error.name === 'AbortError') return;
                failed = true;
                list.replaceChildren(kit.failure(error, load));
            }
        }

        offs.push(kit.hub.on('jobs', () => {
            failed = false;
            paint();
        }));
        offs.push(kit.hub.on('status', paint));
        offs.push(kit.hub.on('live', live => {
            clearTimeout(grace);
            offline.hidden = live;
        }));
        if (!kit.hub.live) {
            grace = setTimeout(() => { offline.hidden = kit.hub.live || !kit.hub.loaded; }, GRACE);
        }
        const tick = setInterval(paint, TICK);
        paint();
        load();

        return {
            dispose() {
                disposed = true;
                clearTimeout(grace);
                clearInterval(tick);
                offs.forEach(off => off());
            }
        };
    }

    window.KagglePages = window.KagglePages || {};
    window.KagglePages.jobs = { mount };
})();
