// Start page: search over the artwork, quota gauges, recent notebooks, running jobs, own competitions and
// popular datasets. Every section loads on its own and keeps its result in route.state, so that Back
// shows the same page without a new request.
(function () {
    'use strict';

    const SCOPES = ['datasets', 'models', 'notebooks', 'competitions'];
    const GIB = 1073741824;
    const RECENT_PROJECTS = 5;
    const RECENT_NOTEBOOKS = 3;
    const RUNNING_ROWS = 4;
    const TICK = 30000;

    // The first lines of the first code cell; leading imports give way when the cell goes on.
    function previewLines(notebook) {
        const cell = (notebook?.cells || []).find(entry => entry.cell_type === 'code' && String([].concat(entry.source || []).join('')).trim());
        if (!cell) return '';
        const lines = [].concat(cell.source).join('').split('\n').filter(line => line.trim());
        const body = lines.findIndex(line => !/^\s*(#|import\s|from\s\S+\simport\s)/.test(line));
        return lines.slice(body > 0 ? body : 0).slice(0, 3).join('\n');
    }

    const mode = status => (!status.enabled ? 'disabled' : !status.configured ? 'nocreds' : status.read_only ? 'readonly' : 'ready');

    function mount(host, route, kit) {
        const h = kit.h;
        const state = route.state || (route.state = { scope: 'datasets' });
        const offs = [];
        let disposed = false;
        let searchInput = null;
        let tick = null;
        let widthWatch = null;
        host.classList.add('kg-home');

        function head(titleKey, link) {
            return h('div', { class: 'kg-sec-head' },
                h('h2', { text: kit.t(titleKey) }),
                link ? h('button', { type: 'button', class: 'kg-link', data: { action: link.action }, text: kit.t(link.key), on: { click: () => kit.go(link.route) } }) : null);
        }

        function section(titleKey, link, name) {
            const body = h('div', { class: 'kg-sec-body' });
            const element = h('section', { class: 'kg-sec', data: { section: name } }, head(titleKey, link), body);
            return { element, body };
        }

        // Load once, remember the answer for Back, and keep failures inside their own section.
        async function load(key, target, skeleton, fetcher, render) {
            if (state[key] !== undefined) {
                render(state[key]);
                return;
            }
            target.replaceChildren(skeleton());
            target.setAttribute('aria-busy', 'true');
            try {
                const value = await fetcher();
                if (disposed) return;
                state[key] = value;
                render(value);
            } catch (error) {
                if (disposed || error.name === 'AbortError') return;
                target.replaceChildren(kit.failure(error, () => load(key, target, skeleton, fetcher, render)));
            } finally {
                target.removeAttribute('aria-busy');
            }
        }

        // ---- hero and gauges -----------------------------------------------------------------------------------------
        function hero() {
            searchInput = h('input', { type: 'search', placeholder: kit.t('home_search'), 'aria-label': kit.t('home_search'), 'aria-keyshortcuts': '/' });
            searchInput.value = state.query || '';
            searchInput.addEventListener('input', () => { state.query = searchInput.value; });
            searchInput.addEventListener('keydown', event => {
                if (event.key === 'Escape' && searchInput.value) {
                    event.preventDefault();
                    searchInput.value = state.query = '';
                }
            });
            const scopes = h('div', { class: 'kg-scopes', role: 'group', 'aria-label': kit.t('search_scope') }, SCOPES.map(scope => h('button', {
                type: 'button', class: 'kg-scope', 'aria-pressed': String(state.scope === scope), data: { scope },
                on: { click: event => {
                    state.scope = scope;
                    for (const chip of scopes.children) chip.setAttribute('aria-pressed', String(chip === event.currentTarget));
                } }
            }, kit.icon(scope), kit.t(scope))));
            const form = h('form', { class: 'kg-hero-search', role: 'search', on: { submit: event => {
                event.preventDefault();
                kit.go({ page: 'browse', domain: state.scope, query: searchInput.value.trim() });
            } } }, kit.icon('search'), searchInput, kit.button({ key: 'search', icon: 'search', variant: 'primary', type: 'submit', action: 'hero_search' }));
            // A phone-wide window has no room for the long prompt.
            widthWatch?.disconnect();
            widthWatch = new ResizeObserver(() => { searchInput.placeholder = kit.t(kit.root.clientWidth < 560 ? 'search_on_kaggle' : 'home_search'); });
            widthWatch.observe(kit.root);
            const gauges = h('div', { class: 'kg-gauges' });
            const day = Math.floor(Date.now() / 86400000);
            const element = h('section', { class: 'kg-hero' },
                kit.cover('competitions', 'hero-' + day, { at: [0.8, 0.34] }),
                h('div', { class: 'kg-hero-main' }, h('h1', { text: kit.t('home_question') }), form, scopes),
                gauges);
            loadGauges(gauges);
            return element;
        }

        function gauge(value, text, tone, caption, sub) {
            const share = Math.max(0, Math.min(1, value));
            return h('div', { class: 'kg-gauge', role: 'img', 'aria-label': caption + ': ' + text + ' ' + sub },
                kit.ring({ value: share, tone, label: text, size: 68 }),
                h('b', { text: caption }),
                h('small', { text: sub }));
        }

        function quotaGauge(quota, tone, caption) {
            const total = kit.seconds(quota?.totalTimeAllowed);
            const used = kit.seconds(quota?.timeUsed);
            if (!total || used === null) return null;
            const left = Math.max(0, total - used - (kit.seconds(quota.timeReserved) || 0));
            const hours = value => kit.number(value / 3600, { maximumFractionDigits: 1 });
            return gauge(left / total, hours(left), tone, kit.t(caption), kit.t('free_of', hours(total)));
        }

        function storageGauge() {
            const used = Number(kit.status.storage_bytes);
            const max = Number(kit.status.max_storage_bytes);
            if (!max || !Number.isFinite(used)) return null;
            const size = value => kit.number(value / GIB, { maximumFractionDigits: 1 });
            return gauge(used / max, size(used), '#ffcf70', kit.t('storage_used'), kit.t('out_of', size(max)));
        }

        function refreshNote(value) {
            const stamp = kit.time(value);
            if (stamp === null || stamp < Date.now()) return null;
            const near = stamp - Date.now() < 7 * 86400000;
            const day = new Intl.DateTimeFormat(kit.lang, near ? { weekday: 'long' } : { day: 'numeric', month: 'long' }).format(stamp);
            return h('p', { class: 'kg-gauge-note', text: kit.t(near ? 'quota_reset_weekday' : 'quota_reset_date', day) });
        }

        async function loadGauges(target) {
            const storage = storageGauge();
            const show = (quotas, note) => {
                const notebooks = quotas?.notebooks || {};
                const list = [quotaGauge(notebooks.gpuQuota, '#4cc9f0', 'gpu_hours'), quotaGauge(notebooks.tpuQuota, '#6fe0bf', 'tpu_hours'), storage].filter(Boolean);
                target.hidden = !list.length && !note;
                target.style.setProperty('--kg-gauge-count', String(Math.max(1, list.length)));
                target.replaceChildren(...list, ...[note || refreshNote(notebooks.quotaRefreshTime)].filter(Boolean));
            };
            if (state.quotas !== undefined) {
                show(state.quotas);
                return;
            }
            target.replaceChildren(kit.skeleton('gauge', 3));
            const failed = () => {
                const retry = h('button', { type: 'button', class: 'kg-gauge-retry', data: { action: 'retry' }, text: kit.t('quota_failed'), on: { click: () => loadGauges(target) } });
                show(null, h('p', { class: 'kg-gauge-note' }, retry));
            };
            try {
                const quotas = await kit.api('/quotas');
                if (disposed) return;
                if (quotas.notebooks?.error) {
                    failed();
                    return;
                }
                state.quotas = quotas;
                show(quotas);
            } catch (error) {
                if (!disposed && error.name !== 'AbortError') failed();
            }
        }

        // ---- first-run states ------------------------------------------------------------------------------------------
        function setup(current) {
            const settings = kit.link({ key: 'open_settings', href: '/config#kaggle', icon: 'settings', variant: 'primary', action: 'open_settings' });
            const again = kit.button({ key: 'check_again', icon: 'refresh', action: 'check_again', onClick: async () => {
                await kit.refreshStatus();
                if (!disposed && mode(kit.status) === current) kit.toast(kit.t(current === 'disabled' ? 'setup_disabled_title' : 'setup_credentials_title'));
            } });
            return h('section', { class: 'kg-setup', data: { setup: current } },
                kit.cover('competitions', 'setup-' + current, { at: [0.78, 0.42] }),
                h('div', { class: 'kg-setup-main' },
                    h('span', { class: 'kg-setup-icon' }, kit.icon(current === 'disabled' ? 'power' : 'key')),
                    h('h1', { text: kit.t(current === 'disabled' ? 'setup_disabled_title' : 'setup_credentials_title') }),
                    h('p', { text: kit.t(current === 'disabled' ? 'setup_disabled_text' : 'setup_credentials_text') }),
                    h('div', { class: 'kg-actions' }, settings, again)));
        }

        function readOnlyNote() {
            return h('div', { class: 'kg-note' },
                h('span', { class: 'kg-note-icon' }, kit.icon('lock')),
                h('div', {}, h('b', { text: kit.t('readonly_title') }), h('p', { text: kit.t('readonly_text') })),
                kit.link({ key: 'open_settings', href: '/config#kaggle', icon: 'settings', variant: 'quiet', action: 'open_settings' }));
        }

        // ---- continue working ---------------------------------------------------------------------------------------
        async function recentNotebooks() {
            const projects = await kit.projects(true);
            const newest = [...projects].sort((a, b) => String(b.created || '').localeCompare(String(a.created || ''))).slice(0, RECENT_PROJECTS);
            const answers = await Promise.allSettled(newest.map(project => kit.api('/projects/' + encodeURIComponent(project.id) + '/files')));
            if (answers.length && answers.every(answer => answer.status === 'rejected')) throw answers[0].reason;
            const notebooks = answers.flatMap((answer, index) => (answer.status === 'fulfilled' ? answer.value : [])
                .filter(file => file.name.toLowerCase().endsWith('.ipynb'))
                .map(file => ({ project: newest[index], name: file.name, modified: file.modified })));
            notebooks.sort((a, b) => String(b.modified || '').localeCompare(String(a.modified || '')));
            const top = notebooks.slice(0, RECENT_NOTEBOOKS);
            if (top.length) {
                try {
                    const first = await kit.api('/projects/' + encodeURIComponent(top[0].project.id) + '/notebooks/' + encodeURIComponent(top[0].name));
                    top[0].code = previewLines(first.content);
                } catch (error) {
                    if (error.name === 'AbortError') throw error;
                }
            }
            return { projects: projects.length, notebooks: top };
        }

        function notebookCard(entry, lead) {
            const name = entry.name.replace(/\.ipynb$/i, '');
            const openNotebook = () => kit.go({ page: 'notebook', project: entry.project.id, file: entry.name });
            const ago = kit.ago(entry.modified);
            const by = [entry.project.title, ago ? (lead ? kit.t('changed_ago', ago) : ago) : ''].filter(Boolean).join(', ');
            return h('article', { class: 'kg-card' + (lead ? ' is-lead' : ''), data: { ref: entry.project.id + '/' + entry.name } },
                h('div', { class: 'kg-cover' }, kit.cover('notebooks', name)),
                h('div', { class: 'kg-card-body' },
                    h('h3', {}, h('button', { type: 'button', class: 'kg-card-open', title: entry.name, data: { action: 'open_notebook' }, text: name, on: { click: openNotebook } })),
                    h('span', { class: 'kg-by', text: by }),
                    lead && entry.code ? h('pre', { class: 'kg-code' }, kit.code(entry.code)) : null,
                    lead ? h('div', { class: 'kg-card-actions' },
                        kit.button({ key: 'open', icon: 'play', variant: 'primary', action: 'continue_notebook', onClick: openNotebook }),
                        kit.button({ key: 'project_files', variant: 'quiet', action: 'project_files', onClick: () => kit.go({ page: 'projects', project: entry.project.id }) })) : null));
        }

        function firstProject() {
            return h('div', { class: 'kg-lead' },
                h('div', { class: 'kg-lead-art' }, kit.cover('notebooks', 'first-project')),
                h('div', { class: 'kg-lead-main' },
                    h('h3', { text: kit.t('first_project_title') }),
                    h('p', { text: kit.t('first_project_text') }),
                    kit.button({ key: 'new_project', icon: 'plus', variant: 'primary', action: 'new_project', reason: kit.can('write'), onClick: () => { window.KagglePages.projects.create(kit); } })));
        }

        function showNotebooks(target, value) {
            if (!value.projects) {
                target.replaceChildren(firstProject());
                return;
            }
            if (!value.notebooks.length) {
                target.replaceChildren(kit.empty({ icon: 'notebooks', title: kit.t('no_notebooks_title'), text: kit.t('no_notebooks_text'), action: { key: 'open_projects', icon: 'projects', action: 'open_projects', onClick: () => kit.go({ page: 'projects' }) } }));
                return;
            }
            target.replaceChildren(h('div', { class: 'kg-cont', data: { count: String(value.notebooks.length) } }, value.notebooks.map((entry, index) => notebookCard(entry, index === 0))));
        }

        // ---- running now ----------------------------------------------------------------------------------------------
        function running(target, split) {
            const rows = new Map();
            const feed = h('div', { class: 'kg-feed' });
            const show = () => {
                if (disposed || !kit.hub.loaded) return;
                const all = kit.hub.jobs();
                const busy = all.filter(job => kit.hub.isActive(job));
                const done = all.filter(job => !kit.hub.isActive(job)).sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || '')));
                const list = busy.concat(done).slice(0, RUNNING_ROWS);
                split.dataset.jobs = String(list.length);
                if (!list.length) {
                    rows.clear();
                    feed.replaceChildren();
                    target.replaceChildren(kit.empty({ icon: 'jobs', title: kit.t('idle_title'), text: kit.t('idle_text') }));
                    return;
                }
                if (feed.parentNode !== target) target.replaceChildren(feed);
                for (const [id, row] of rows) {
                    if (list.some(job => job.id === id)) continue;
                    row.remove();
                    rows.delete(id);
                }
                list.forEach((job, index) => {
                    let row = rows.get(job.id);
                    if (row) window.KaggleJobs.patch(row, job);
                    else {
                        row = window.KaggleJobs.row(job, kit, { compact: true });
                        rows.set(job.id, row);
                    }
                    // Only move a row when its place changed: an untouched element keeps focus and animation.
                    if (feed.children[index] !== row) feed.insertBefore(row, feed.children[index] || null);
                });
            };
            const fetchJobs = () => {
                target.replaceChildren(kit.skeleton('row', 3));
                kit.hub.load().catch(error => {
                    if (!disposed && error.name !== 'AbortError') target.replaceChildren(kit.failure(error, fetchJobs));
                });
            };
            offs.push(kit.hub.on('jobs', show));
            tick = setInterval(show, TICK);
            if (kit.hub.loaded) show();
            else fetchJobs();
        }

        // ---- page ------------------------------------------------------------------------------------------------------
        const lead = h('div', { class: 'kg-home-lead' }, h('div', { class: 'kg-hero is-loading' }));
        host.append(lead);

        async function start() {
            try {
                await kit.refreshStatus();
            } catch (error) {
                if (disposed || error.name === 'AbortError') return;
                const failure = kit.failure(error, () => kit.go({ page: 'home' }, { replace: true }));
                lead.replaceChildren(h('section', { class: 'kg-setup is-offline' },
                    kit.cover('competitions', 'offline', { at: [0.8, 0.4] }),
                    h('div', { class: 'kg-setup-main' }, failure)));
                return;
            }
            if (disposed) return;
            const current = mode(kit.status);
            const remote = current === 'ready' || current === 'readonly';
            if (remote) lead.replaceChildren(...[hero(), current === 'readonly' ? readOnlyNote() : null].filter(Boolean));
            else lead.replaceChildren(setup(current));

            const continued = section('continue_working', { key: 'all_projects', action: 'all_projects', route: { page: 'projects' } }, 'continue');
            const feed = section('running_now', { key: 'all_jobs', action: 'all_jobs', route: { page: 'jobs' } }, 'running');
            const split = h('div', { class: 'kg-split' }, continued.element, feed.element);
            host.append(split);
            load('notebooks', continued.body, () => kit.skeleton('card', 2), recentNotebooks, value => {
                split.dataset.projects = String(value.projects);
                showNotebooks(continued.body, value);
            });
            running(feed.body, split);
            if (!remote) return;
            // Lists bring product names along: running jobs take them over.
            const retitle = () => { if (kit.hub.loaded) kit.hub.emit('jobs', kit.hub.jobs()); };

            const competitions = section('your_competitions', { key: 'view_all', action: 'all_competitions', route: { page: 'browse', domain: 'competitions' } }, 'competitions');
            const popular = section('popular_now', { key: 'browse_datasets', action: 'all_datasets', route: { page: 'browse', domain: 'datasets' } }, 'popular');
            host.append(competitions.element, popular.element);
            load('competitions', competitions.body, () => kit.skeleton('card', 3), async () => {
                const data = await kit.op('competitions', 'list_competitions', { group: 'COMPETITION_LIST_TAB_ENTERED' });
                const due = item => kit.time(item.deadline) ?? Infinity;
                const open = item => due(item) > Date.now();
                return (data?.competitions || []).sort((a, b) => Number(open(b)) - Number(open(a)) || due(a) - due(b)).slice(0, 3);
            }, list => {
                competitions.body.replaceChildren(list.length
                    ? h('div', { class: 'kg-comps' }, list.map(item => window.KaggleCards.competition(item, kit)))
                    : kit.empty({ icon: 'competitions', title: kit.t('no_competitions_title'), text: kit.t('no_competitions_text'), action: { key: 'find_competitions', icon: 'search', action: 'find_competitions', onClick: () => kit.go({ page: 'browse', domain: 'competitions' }) } }));
                retitle();
            });
            load('popular', popular.body, () => kit.skeleton('card', 4), async () => {
                const data = await kit.op('datasets', 'list_datasets', { sortBy: 'DATASET_SORT_BY_HOTTEST' });
                return (data?.datasets || []).slice(0, 4);
            }, list => {
                popular.body.replaceChildren(list.length
                    ? h('div', { class: 'kg-grid is-four' }, list.map(item => window.KaggleCards.dataset(item, kit)))
                    : kit.empty({ icon: 'datasets', title: kit.t('empty') }));
                retitle();
            });
        }
        start();

        return {
            // The hero field is this page's search; without it the shell uses the top bar.
            search() {
                if (!searchInput || !searchInput.isConnected) return false;
                searchInput.focus();
                searchInput.select();
                return true;
            },
            dispose() {
                disposed = true;
                widthWatch?.disconnect();
                clearInterval(tick);
                offs.forEach(off => off());
            }
        };
    }

    window.KagglePages = window.KagglePages || {};
    window.KagglePages.home = { mount };
})();
