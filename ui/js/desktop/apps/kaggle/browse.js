// Browse page of the six domains: search, sort, filter chips and a result list that grows with "Load more".
// Everything the user sees is kept in route.state, so that Back shows it again without a request.
(function () {
    'use strict';

    const DEBOUNCE = 350;
    const SKELETONS = 6;

    const chip = (id, key, value) => ({ id, key, value });
    const named = (id, label, value) => ({ id, label, value });

    // Parameter names and values are those of internal/kaggle/contracts.json (statusFilter is a free string there;
    // its values are the ones of the official Kaggle client).
    const DOMAINS = {
        datasets: {
            operation: 'list_datasets', result: 'datasets', search: 'search', card: 'dataset', relevance: 'DATASET_SORT_BY_RELEVANCE',
            sorts: [['hot', 'DATASET_SORT_BY_HOTTEST'], ['votes', 'DATASET_SORT_BY_VOTES'], ['updated', 'DATASET_SORT_BY_UPDATED'], ['downloads', 'DATASET_SORT_BY_DOWNLOAD_COUNT']],
            filters: [
                { field: 'group', chips: [chip('mine', 'br_mine', 'DATASET_SELECTION_GROUP_MY'), chip('bookmarked', 'br_bookmarked', 'DATASET_SELECTION_GROUP_BOOKMARKED'), chip('featured', 'br_featured', 'DATASET_SELECTION_GROUP_FEATURED')] },
                { field: 'fileType', chips: [named('csv', 'CSV', 'DATASET_FILE_TYPE_GROUP_CSV'), named('json', 'JSON', 'DATASET_FILE_TYPE_GROUP_JSON'), named('sqlite', 'SQLite', 'DATASET_FILE_TYPE_GROUP_SQLITE'), named('parquet', 'Parquet', 'DATASET_FILE_TYPE_GROUP_PARQUET'), named('bigquery', 'BigQuery', 'DATASET_FILE_TYPE_GROUP_BIG_QUERY')] }
            ]
        },
        models: {
            operation: 'list_models', result: 'models', search: 'search', card: 'model',
            sorts: [['hot', 'LIST_MODELS_ORDER_BY_HOTNESS'], ['downloads', 'LIST_MODELS_ORDER_BY_DOWNLOAD_COUNT'], ['votes', 'LIST_MODELS_ORDER_BY_VOTE_COUNT'], ['newest', 'LIST_MODELS_ORDER_BY_PUBLISH_TIME']],
            // "@me" stands for the account of the user, asked from Kaggle when the chip is used.
            filters: [{ field: 'owner', chips: [chip('mine', 'br_mine', '@me')] }]
        },
        notebooks: {
            operation: 'list_kernels', result: 'kernels', search: 'search', card: 'notebook',
            sorts: [['hot', 'HOTNESS'], ['votes', 'VOTE_COUNT'], ['run', 'DATE_RUN'], ['comments', 'COMMENT_COUNT']],
            filters: [
                { field: 'group', chips: [chip('mine', 'br_mine', 'PROFILE'), chip('upvoted', 'br_upvoted', 'UPVOTED')] },
                { field: 'language', chips: [named('python', 'Python', 'python'), named('r', 'R', 'r')] }
            ]
        },
        competitions: {
            operation: 'list_competitions', result: 'competitions', search: 'search', card: 'competition',
            sorts: [['grouped', 'COMPETITION_SORT_BY_GROUPED'], ['deadline', 'COMPETITION_SORT_BY_EARLIEST_DEADLINE'], ['prize', 'COMPETITION_SORT_BY_PRIZE'], ['newest', 'COMPETITION_SORT_BY_RECENTLY_CREATED']],
            filters: [
                { field: 'group', chips: [chip('entered', 'br_entered', 'COMPETITION_LIST_TAB_ENTERED')] },
                { field: 'category', chips: [chip('featured', 'br_featured', 'HOST_SEGMENT_FEATURED'), chip('getting_started', 'br_getting_started', 'HOST_SEGMENT_GETTING_STARTED'), chip('playground', 'br_playground', 'HOST_SEGMENT_PLAYGROUND'), chip('research', 'br_research', 'HOST_SEGMENT_RESEARCH'), chip('community', 'br_community', 'HOST_SEGMENT_COMMUNITY')] }
            ]
        },
        benchmarks: {
            operation: 'list_benchmark_tasks', result: 'tasks', search: 'regexFilter', card: 'benchmark',
            sorts: [],
            filters: [{ field: 'statusFilter', chips: [chip('completed', 'br_state_completed', 'completed'), chip('running', 'br_state_running', 'running'), chip('queued', 'br_state_queued', 'queued'), chip('errored', 'br_state_errored', 'errored')] }]
        },
        forums: {
            operation: 'list_topics', result: 'topics', search: 'searchQuery', card: 'topic', rows: true,
            sorts: [['hot', 'TOPIC_LIST_SORT_BY_HOT'], ['top', 'TOPIC_LIST_SORT_BY_TOP'], ['new', 'TOPIC_LIST_SORT_BY_NEW'], ['active', 'TOPIC_LIST_SORT_BY_ACTIVE']],
            filters: [{ field: 'category', chips: [
                chip('general', 'br_cat_forums', 'TOPIC_LIST_CATEGORY_FORUMS'), chip('competitions', 'competitions', 'TOPIC_LIST_CATEGORY_COMPETITIONS'),
                chip('datasets', 'datasets', 'TOPIC_LIST_CATEGORY_DATASETS'), chip('models', 'models', 'TOPIC_LIST_CATEGORY_MODELS'),
                chip('benchmarks', 'benchmarks', 'TOPIC_LIST_CATEGORY_BENCHMARKS'), chip('writeups', 'br_cat_writeups', 'TOPIC_LIST_CATEGORY_COMPETITION_WRITE_UPS')
            ] }]
        }
    };

    const escapeRegex = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    function unknown(host, kit) {
        host.append(kit.empty({ icon: 'info', title: kit.t('it_not_found'), text: kit.t('it_not_found_text'), action: { key: 'home', icon: 'home', action: 'go_home', onClick: () => { kit.go({ page: 'home' }); } } }));
        return {};
    }

    function mount(host, route, kit) {
        const h = kit.h;
        const domain = route.domain;
        const config = DOMAINS[domain];
        if (!config) return unknown(host, kit);
        // A link may preset chips and sort: filters = { field: value, sortBy: value }.
        const preset = route.filters || {};
        const state = route.state || (route.state = {
            query: route.query || '',
            sort: (config.sorts.find(([, value]) => value === preset.sortBy) || [null])[0],
            filters: Object.fromEntries(config.filters.filter(group => preset[group.field]).map(group => [group.field, preset[group.field]])),
            items: null,
            next: '',
            total: null
        });
        let disposed = false;
        let request = 0;
        let timer = null;
        let gate = null;

        const page = h('div', { class: 'kg-browse', data: { domain } });
        host.append(page);

        // ---- controls ---------------------------------------------------------------------------------------------------
        const input = h('input', { type: 'search', placeholder: kit.t('br_search_' + domain), 'aria-label': kit.t('br_search_' + domain), 'aria-keyshortcuts': '/', autocomplete: 'off', spellcheck: 'false' });
        input.value = state.query;
        const find = h('label', { class: 'kg-find' }, kit.icon('search'), input, h('kbd', { class: 'kg-kbd', 'aria-hidden': 'true', text: '/' }));
        const sorts = h('div', { class: 'kg-segments kg-sorts', role: 'group', 'aria-label': kit.t('br_sort') });
        const revealSort = kit.strip(sorts, '[aria-pressed="true"]');
        const chips = h('div', { class: 'kg-chips', role: 'group', 'aria-label': kit.t('br_filter') });
        const count = h('span', { class: 'kg-count' });
        const notice = h('div', { class: 'kg-slim-slot' });
        const results = h('div', { class: 'kg-results' });
        const more = h('div', { class: 'kg-more' });

        function sortValue() {
            const picked = config.sorts.find(([name]) => name === state.sort);
            if (picked) return { name: picked[0], value: picked[1] };
            if (config.relevance && state.query) return { name: 'relevance', value: config.relevance };
            const [name, value] = config.sorts[0] || [];
            return { name, value };
        }

        function paintSorts() {
            if (!config.sorts.length) return;
            const names = config.sorts.map(([name]) => name);
            // Relevance only means something while there is a text to be relevant to.
            if (config.relevance && state.query) names.unshift('relevance');
            const active = sortValue().name;
            const held = sorts.contains(document.activeElement) ? document.activeElement.dataset.sort : '';
            if (sorts.dataset.names !== names.join(' ')) {
                sorts.dataset.names = names.join(' ');
                sorts.replaceChildren(...names.map(name => h('button', { type: 'button', data: { sort: name }, text: kit.t('br_sort_' + name), on: { click: () => pickSort(name) } })));
                if (held) sorts.querySelector('[data-sort="' + held + '"]')?.focus({ preventScroll: true });
            }
            for (const button of sorts.children) button.setAttribute('aria-pressed', String(button.dataset.sort === active));
            revealSort();
        }

        function pickSort(name) {
            if (sortValue().name === name) return;
            state.sort = name === 'relevance' ? null : name;
            paintSorts();
            load();
        }

        function paintChips() {
            for (const button of chips.querySelectorAll('.kg-chip')) {
                const { field, value } = button.dataset;
                button.setAttribute('aria-pressed', String(field ? state.filters[field] === value : !Object.keys(state.filters).length));
            }
        }

        // One chip per field; choosing the chosen one again releases it, "All" releases every field.
        function pickChip(field, value) {
            if (!field) state.filters = {};
            else if (state.filters[field] === value) delete state.filters[field];
            else state.filters[field] = value;
            paintChips();
            load();
        }

        function chipButton(label, field, value, id) {
            return h('button', { type: 'button', class: 'kg-chip', data: { chip: id, field, value }, text: label, on: { click: () => pickChip(field, value) } });
        }

        function buildChips() {
            chips.replaceChildren(chipButton(kit.t('all'), '', '', 'all'));
            config.filters.forEach((group, index) => {
                if (index) chips.append(h('span', { class: 'kg-chip-gap', 'aria-hidden': 'true' }));
                for (const entry of group.chips) chips.append(chipButton(entry.label || kit.t(entry.key), group.field, entry.value, entry.id));
            });
            paintChips();
        }

        function search() {
            clearTimeout(timer);
            const text = input.value.trim();
            if (text === state.query && state.items) return;
            state.query = text;
            route.query = text;
            paintSorts();
            load();
        }

        input.addEventListener('input', () => {
            clearTimeout(timer);
            if (input.value.trim() !== state.query) timer = setTimeout(search, DEBOUNCE);
        });
        input.addEventListener('keydown', event => {
            if (event.key === 'Enter') {
                event.preventDefault();
                search();
            } else if (event.key === 'Escape' && input.value) {
                event.preventDefault();
                input.value = '';
                search();
            }
        });

        // ---- requests -----------------------------------------------------------------------------------------------------
        async function account() {
            if (!kit.account) {
                const answer = await kit.api('/test', { method: 'POST', body: {} });
                kit.account = answer.account;
            }
            return kit.account;
        }

        async function parameters(token) {
            const values = { ...state.filters };
            if (values.owner === '@me') values.owner = await account();
            if (config.sorts.length) values.sortBy = sortValue().value;
            if (state.query) values[config.search] = config.search === 'regexFilter' ? escapeRegex(state.query) : state.query;
            if (token) values.pageToken = token;
            return values;
        }

        const key = item => (config.card === 'topic' ? String(item.id) : kit.ref(item));
        const card = item => window.KaggleCards[config.card](item, kit, { summary: true });

        async function load({ append } = {}) {
            const turn = ++request;
            const token = append ? state.next : '';
            clearTimeout(timer);
            notice.replaceChildren();
            if (!append) {
                // What is on screen stays while the next answer is on its way.
                results.classList.toggle('is-stale', !!state.items?.length);
                // The page token belongs to the old search; after a failed refresh it must not continue the new one.
                state.next = '';
                more.hidden = true;
                if (!state.items?.length) skeleton();
            }
            results.setAttribute('aria-busy', 'true');
            try {
                const data = await kit.op(domain, config.operation, await parameters(token));
                if (disposed || turn !== request) return;
                receive(data, append);
                kit.announce(state.total ? kit.t('br_results_n', kit.number(state.total)) : state.items.length ? kit.t('br_shown_n', kit.number(state.items.length)) : kit.t('br_nothing'));
            } catch (error) {
                if (disposed || turn !== request || error.name === 'AbortError') return;
                failed(error, append);
            } finally {
                if (!disposed && turn === request) {
                    results.removeAttribute('aria-busy');
                    results.classList.remove('is-stale');
                    paintMore();
                }
            }
        }

        function receive(data, append) {
            const rows = data?.[config.result] || data?.items || [];
            const total = Number(data?.totalResults ?? data?.totalCount);
            state.total = total > 0 ? total : null;
            state.next = data?.nextPageToken || data?.pageToken || '';
            if (!append) {
                state.items = rows;
                paintItems();
                return;
            }
            const known = new Set(state.items.map(key));
            const added = rows.filter(row => !known.has(key(row)));
            state.items = state.items.concat(added);
            appendItems(added);
        }

        function failed(error, append) {
            const retry = () => load({ append });
            if (!state.items?.length) {
                count.textContent = '';
                results.replaceChildren(kit.failure(error, retry));
                return;
            }
            // The older results stay usable; a line above them says what went wrong.
            notice.replaceChildren(h('div', { class: 'kg-slim', role: 'alert' },
                kit.icon('warn'),
                h('span', { text: kit.t('br_refresh_failed') + ' ' + error.message }),
                kit.button({ key: 'retry', icon: 'refresh', size: 'small', action: 'retry', onClick: () => { retry(); } })));
        }

        // ---- results -----------------------------------------------------------------------------------------------------
        function skeleton() {
            count.textContent = '';
            results.replaceChildren(kit.skeleton(config.rows ? 'row' : 'card', SKELETONS));
        }

        function paintCount() {
            count.textContent = state.total ? kit.t('br_results_n', kit.number(state.total)) : '';
        }

        function paintItems() {
            paintCount();
            if (!state.items.length) {
                const narrowed = !!(state.query || Object.keys(state.filters).length);
                results.replaceChildren(kit.empty({
                    icon: domain,
                    title: kit.t(narrowed ? 'br_nothing' : 'br_empty'),
                    text: kit.t(narrowed ? 'br_nothing_text' : 'br_empty_text'),
                    action: narrowed ? { key: 'br_reset', icon: 'close', action: 'reset', onClick: () => { reset(); } } : null
                }));
                return;
            }
            results.replaceChildren(h('div', { class: config.rows ? 'kg-feed is-topics' : 'kg-grid is-browse' }, state.items.map(card)));
        }

        function appendItems(added) {
            paintCount();
            const list = results.querySelector('.kg-grid, .kg-feed');
            const nodes = added.map(card);
            list.append(...nodes);
            // Without a further page the button goes away: the focus moves to the first new result.
            if (!state.next && more.contains(document.activeElement)) nodes[0]?.querySelector('.kg-card-open')?.focus({ preventScroll: true });
        }

        function paintMore() {
            const show = !!(state.next && state.items?.length);
            more.hidden = !show;
            if (!show) more.replaceChildren();
            else if (!more.firstChild) more.append(kit.button({ key: 'br_load_more', icon: 'chevron_down', action: 'load_more', onClick: () => load({ append: true }) }));
        }

        function reset() {
            state.filters = {};
            state.query = route.query = input.value = '';
            paintChips();
            paintSorts();
            input.focus();
            load();
        }

        // ---- page ------------------------------------------------------------------------------------------------------------
        const reason = () => kit.can('read', config.operation);
        const gateOf = () => [reason(), !!kit.status.read_only].join(' ');

        const head = () => h('header', { class: 'kg-browse-head' },
            h('h1', { text: kit.t(domain) }),
            h('p', { text: kit.t('br_line_' + domain) }));

        function setup() {
            const off = !kit.status.enabled;
            const missing = !off && !kit.status.configured;
            return h('section', { class: 'kg-setup', data: { setup: off ? 'disabled' : 'nocreds' } },
                kit.cover(domain, 'setup-' + domain, { at: [0.78, 0.42] }),
                h('div', { class: 'kg-setup-main' },
                    h('span', { class: 'kg-setup-icon' }, kit.icon(off ? 'power' : 'key')),
                    h('h2', { text: kit.t(off ? 'setup_disabled_title' : missing ? 'setup_credentials_title' : 'br_blocked_title') }),
                    h('p', { text: off ? kit.t('setup_disabled_text') : missing ? kit.t('br_credentials_text') : reason() }),
                    h('div', { class: 'kg-actions' },
                        kit.link({ key: 'open_settings', href: '/config#kaggle', icon: 'settings', variant: 'primary', action: 'open_settings' }),
                        kit.button({ key: 'check_again', icon: 'refresh', action: 'check_again', onClick: () => kit.refreshStatus() }))));
        }

        function readOnlyNote() {
            return h('div', { class: 'kg-note' },
                h('span', { class: 'kg-note-icon' }, kit.icon('lock')),
                h('div', {}, h('b', { text: kit.t('readonly_title') }), h('p', { text: kit.t('readonly_text') })),
                kit.link({ key: 'open_settings', href: '/config#kaggle', icon: 'settings', variant: 'quiet', action: 'open_settings' }));
        }

        function draw() {
            gate = gateOf();
            request++;
            if (reason()) {
                page.replaceChildren(head(), setup());
                return;
            }
            buildChips();
            paintSorts();
            page.replaceChildren(...[
                head(),
                kit.status.read_only ? readOnlyNote() : null,
                h('div', { class: 'kg-findbar' }, find, config.sorts.length ? sorts : null),
                h('div', { class: 'kg-filterbar' }, chips, count),
                notice,
                results,
                more
            ].filter(Boolean));
            if (state.items) {
                paintItems();
                paintMore();
            } else load();
        }

        async function start() {
            if (kit.status.enabled === undefined) {
                page.replaceChildren(head(), kit.skeleton('card', SKELETONS));
                try {
                    await kit.refreshStatus();
                } catch (error) {
                    if (disposed || error.name === 'AbortError') return;
                    page.replaceChildren(head(), kit.failure(error, start));
                    return;
                }
                if (disposed) return;
            }
            draw();
        }

        // Settings are changed in another tab: follow them when the page becomes usable or stops being so.
        const off = kit.hub.on('status', () => {
            if (gate !== null && gate !== gateOf()) draw();
        });
        start();

        return {
            search() {
                if (!input.isConnected) return false;
                input.focus();
                input.select();
                return true;
            },
            dispose() {
                disposed = true;
                clearTimeout(timer);
                off();
            }
        };
    }

    window.KagglePages = window.KagglePages || {};
    window.KagglePages.browse = { mount };
})();
