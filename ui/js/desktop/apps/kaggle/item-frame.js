// KaggleItem: the frame every item page shares. A cover banner with title, byline, facts and actions, tabs whose
// content loads on first opening, the two-column layout and the fact list beside the text.
//
//   frame(kit, { kind, seed, title, byline, overlay, facts, actions, menu, tabs, active, state, onTab })
//     tabs: [{ id, key | label, count, skeleton, load(container) }]. load runs once when the tab is first opened and may
//     be async; a rejection shows a failure with retry. panel(id) is the container load() writes into.
//   columns(kit, main, side)   side moves above the main text in narrow windows
//   side(kit, title, rows)     rows: [label, value] or { label, text }; rows without a value are left out
(function () {
    'use strict';

    let sequence = 0;

    function frame(kit, { kind, seed, title, byline, overlay, facts, actions, menu, tabs = [], active, state, onTab } = {}) {
        const h = kit.h;
        const heading = h('h1', { text: title || '' });
        const by = h('div', { class: 'kg-item-by' });
        const factRow = h('div', { class: 'kg-facts kg-item-facts' });
        const actionRow = h('div', { class: 'kg-actions kg-item-actions' });
        const head = h('header', { class: 'kg-item-head' },
            h('div', { class: 'kg-item-cover' }, kit.cover(kind, seed, { at: [0.76, 0.42] }), overlay),
            h('div', { class: 'kg-item-bar' },
                h('div', { class: 'kg-item-titles' }, heading, by, factRow),
                actionRow));
        const root = h('div', { class: 'kg-item', data: { kind } }, head);
        const more = menu ? kit.button({ icon: 'more', title: kit.t('nb_more_actions'), variant: 'quiet', action: 'item_menu', onClick: () => { kit.menu(more, menu()); } }) : null;
        const entries = new Map();
        const prefix = 'kg-panel-' + (++sequence);
        let list = null;
        let current = '';

        function setByline(value) {
            by.replaceChildren(...[value].filter(Boolean));
            by.hidden = !value;
        }

        function setFacts(next) {
            factRow.replaceChildren(...window.KaggleCards.facts(kit, next));
            factRow.hidden = !factRow.children.length;
        }

        function setActions(nodes) {
            actionRow.replaceChildren(...[].concat(nodes || [], more).filter(Boolean));
            actionRow.hidden = !actionRow.children.length;
        }

        function container() {
            return h('div', { class: 'kg-panel-body' });
        }

        // Every run writes into a container of its own, so that a late answer of an older run stays invisible.
        function run(entry) {
            entry.loaded = true;
            const body = container();
            entry.body = body;
            body.hidden = true;
            const wait = kit.skeleton(entry.tab.skeleton || 'text', entry.tab.skeletonCount || 5);
            entry.holder.replaceChildren(wait, body);
            entry.holder.setAttribute('aria-busy', 'true');
            const done = () => {
                if (entry.body !== body) return;
                wait.remove();
                body.hidden = false;
                entry.holder.removeAttribute('aria-busy');
            };
            const fail = error => {
                if (entry.body !== body || kit.disposed || (error && error.name === 'AbortError')) return;
                entry.holder.removeAttribute('aria-busy');
                entry.holder.replaceChildren(kit.failure(error, () => {
                    // The retry button is gone after this, so the focus moves to the tab that stays.
                    list.querySelector('[aria-selected="true"]').focus({ preventScroll: true });
                    run(entry);
                }));
            };
            let result;
            try {
                result = entry.tab.load(body);
            } catch (error) {
                fail(error);
                return;
            }
            if (result && typeof result.then === 'function') result.then(done, fail);
            else done();
        }

        function show(id) {
            const entry = entries.get(id);
            if (!entry) return false;
            current = id;
            list.select(id);
            for (const [other, value] of entries) value.holder.hidden = other !== id;
            if (!entry.loaded) run(entry);
            return true;
        }

        function select(id) {
            if (id === current || !show(id)) return;
            if (state) state.tab = id;
            if (onTab) onTab(id);
        }

        if (tabs.length) {
            list = kit.tabs(tabs.map(tab => ({ id: tab.id, key: tab.key, label: tab.label, count: tab.count, panel: prefix + '-' + tab.id })), tabs[0].id, select);
            root.append(list);
            for (const tab of tabs) {
                const button = list.querySelector('[data-tab="' + tab.id + '"]');
                const body = container();
                const holder = h('div', { class: 'kg-panel', role: 'tabpanel', id: prefix + '-' + tab.id, 'aria-labelledby': button.id, data: { panel: tab.id } }, body);
                holder.hidden = true;
                entries.set(tab.id, { tab, holder, body, loaded: false });
                root.append(holder);
            }
        }

        setByline(byline);
        setFacts(facts);
        setActions(actions);
        const wanted = [active, state && state.tab, tabs[0] && tabs[0].id].find(id => entries.has(id));
        if (wanted) show(wanted);

        return {
            root,
            setTitle(text) {
                heading.textContent = text;
                kit.setTitle(text);
            },
            setByline,
            setFacts,
            setActions,
            setTabCount(id, count) {
                const button = list && list.querySelector('[data-tab="' + id + '"]');
                if (!button) return;
                let badge = button.querySelector('.kg-tab-count');
                if (count === undefined || count === null || count === '') {
                    if (badge) badge.remove();
                    return;
                }
                if (!badge) {
                    badge = h('span', { class: 'kg-tab-count' });
                    button.append(badge);
                }
                badge.textContent = kit.count(count);
            },
            select,
            panel: id => (entries.get(id) ? entries.get(id).body : null),
            reload(id) {
                const entry = entries.get(id);
                if (!entry) return;
                entry.loaded = false;
                if (id === current) run(entry);
            }
        };
    }

    function columns(kit, main, side) {
        return kit.h('div', { class: 'kg-cols' },
            kit.h('div', { class: 'kg-cols-main' }, main),
            kit.h('aside', { class: 'kg-cols-side' }, side));
    }

    function side(kit, title, rows) {
        const h = kit.h;
        const items = (rows || []).map(row => (Array.isArray(row) ? { label: row[0], text: row[1] } : row))
            .filter(row => row && row.text !== undefined && row.text !== null && row.text !== '')
            .map(row => h('div', { class: 'kg-side-row' }, h('dt', { text: row.label }), h('dd', {}, row.text)));
        if (!items.length) return null;
        return h('div', { class: 'kg-side' }, title ? h('h2', { text: title }) : null, h('dl', {}, items));
    }

    window.KaggleItem = { frame, columns, side };
})();
