// Item page of a benchmark task: what it is, its runs per model, the discussion of a benchmark, and starting
// runs on chosen models (one job per model, as the server admits them).
(function () {
    'use strict';

    const RUN_PAGE = 50;
    const MODEL_PAGE = 100;
    const SKIP_POLICIES = [
        ['missing_or_errored', 'BENCHMARK_ENQUEUE_SKIP_POLICY_MISSING_OR_ERRORED'],
        ['missing', 'BENCHMARK_ENQUEUE_SKIP_POLICY_MISSING_ONLY'],
        ['all', 'BENCHMARK_ENQUEUE_SKIP_POLICY_ALL']
    ];
    // Kaggle's state words arrive with or without an enum prefix; the ending is what counts.
    const STATES = [
        [/(COMPLETED|SUCCEEDED)$/i, 'ok', 'run_completed'],
        [/(ERRORED|FAILED|ERROR)$/i, 'bad', 'run_errored'],
        [/(CANCELLED|CANCELED)$/i, 'muted', 'state_cancelled'],
        [/(QUEUED|PENDING)$/i, 'info', 'state_queued'],
        [/RUNNING$/i, 'info', 'state_running'],
        [/CREATING$/i, 'info', 'run_creating']
    ];

    const slugText = value => (typeof value === 'string' ? value : value?.slug || value?.versionSlug || value?.modelSlug || '');
    const modelSlug = model => slugText(model.versionSlug || model.modelVersionSlug || model.version || model.slug);

    function parseRef(route, kit) {
        const [ownerSlug, taskSlug] = kit.ref(route.ref).split('/');
        const slug = { ownerSlug, taskSlug };
        const version = Number(route.item?.slug?.versionNumber);
        if (version) slug.versionNumber = version;
        return slug;
    }

    // A benchmark (not a single task) has a discussion; its page address has no "tasks" segment.
    const isBenchmark = item => /\/benchmarks\/(?!tasks\/)[\w-]+\/[\w-]+$/.test(String(item?.url || ''));

    function mount(host, route, kit) {
        const h = kit.h;
        const reference = kit.ref(route.ref);
        const state = route.state || (route.state = {});
        const slug = parseRef(route, kit);
        const offs = [];
        let disposed = false;
        let frame = null;
        let talk = null;
        if (!state.task && route.item?.slug) state.task = route.item;

        const info = () => state.task || {};

        function stateOf(value) {
            const text = String(value || '');
            const match = STATES.find(([pattern]) => pattern.test(text));
            return match ? [match[1], kit.t(match[2])] : ['muted', text];
        }
        const stateNode = value => {
            const [tone, word] = stateOf(value);
            return word ? h('span', { class: 'kg-state', data: { tone }, text: word }) : null;
        };

        // ---- head -------------------------------------------------------------------------------------------------------
        const pageUrl = () => window.KaggleTalk.siteUrl(info().url);
        const runReason = () => kit.can('execute', 'batch_schedule_benchmark_task_runs');
        let actionKey = '';

        function facts() {
            const task = info();
            return [
                { icon: 'team', label: kit.t('bm_owner'), text: slug.ownerSlug },
                { label: kit.t('version'), text: task.slug?.versionNumber ? kit.t('version_n', task.slug.versionNumber) : '' },
                { icon: 'time', label: kit.t('created'), text: kit.ago(task.createTime) },
                { icon: 'lock', label: kit.t('nb_visibility'), text: task.isPublic === false ? kit.t('private') : '' }
            ].filter(fact => fact.text);
        }

        function actions() {
            const run = kit.button({ key: 'run_on_models', icon: 'play', variant: 'primary', action: 'run_on_models', reason: runReason(), onClick: () => { runDialog().catch(error => kit.fail(error)); } });
            const url = pageUrl();
            return [run, url ? kit.link({ key: 'open_on_kaggle', href: url, icon: 'out', variant: 'plain', action: 'open_on_kaggle' }) : null];
        }

        function paintHead() {
            if (disposed || !frame) return;
            frame.setByline(info().description || '');
            frame.setFacts(facts());
            const key = JSON.stringify([runReason(), pageUrl()]);
            if (key === actionKey) return;
            actionKey = key;
            frame.setActions(actions());
        }

        async function fetchTask() {
            const answer = await kit.op('benchmarks', 'get_benchmark_task', { slug, includeDefinition: false });
            state.task = { ...state.task, ...(answer?.task || answer) };
            state.complete = true;
        }

        // ---- about ------------------------------------------------------------------------------------------------------
        function prose(title, value) {
            const text = [].concat(value || []).map(entry => (typeof entry === 'string' ? entry : entry?.text || entry?.citation || '')).filter(Boolean).join('\n\n');
            if (!text) return null;
            return h('section', {}, h('h2', { text: title }), kit.markdown(text, { base: 'https://www.kaggle.com' }));
        }

        async function loadAbout(panel) {
            if (!state.complete) {
                await fetchTask();
                if (disposed) return;
                paintHead();
            }
            const task = info();
            const main = h('div', { class: 'kg-stack kg-page-text' }, [
                prose(kit.t('description'), task.description),
                prose(kit.t('citations'), task.citations || task.citation),
                prose(kit.t('provenance'), task.provenance)
            ].filter(Boolean));
            if (!main.children.length) main.append(kit.empty({ icon: 'benchmarks', title: kit.t('about_empty') }));
            const tags = (task.tags || []).map(tag => tag.name || tag).filter(Boolean);
            const side = h('div', { class: 'kg-side-stack' }, [
                window.KaggleItem.side(kit, '', [
                    [kit.t('status'), stateNode(task.creationState)],
                    [kit.t('version'), task.slug?.versionNumber ? kit.number(task.slug.versionNumber) : ''],
                    [kit.t('bm_owner'), slug.ownerSlug],
                    [kit.t('created'), kit.date(task.createTime)],
                    [kit.t('nb_visibility'), task.isPublic === undefined ? '' : kit.t(task.isPublic ? 'public' : 'private')]
                ]),
                tags.length ? h('ul', { class: 'kg-taglist', 'aria-label': kit.t('tags') }, tags.map(tag => h('li', { text: tag }))) : null
            ].filter(Boolean));
            panel.replaceChildren(window.KaggleItem.columns(kit, main, side));
        }

        // ---- runs -------------------------------------------------------------------------------------------------------
        async function fetchRuns(token) {
            const parameters = { taskSlug: slug, pageSize: RUN_PAGE };
            if (token) parameters.pageToken = token;
            const data = await kit.op('benchmarks', 'list_benchmark_task_runs', parameters);
            return { rows: data?.runs || data?.items || [], next: data?.nextPageToken || data?.pageToken || '' };
        }

        // As far as the answer carries it: a number, a verdict, or how many checks passed.
        function resultText(run) {
            const results = [].concat(run.result || run.results || []);
            for (const result of results) {
                const number = result?.numericResult?.value;
                if (number !== undefined) return kit.number(number);
                const verdict = result?.booleanResult?.value ?? result?.booleanResult;
                if (typeof verdict === 'boolean') return kit.t(verdict ? 'run_passed' : 'run_not_passed');
            }
            const checks = run.assertions || [];
            if (!checks.length) return '';
            const verdicts = checks.map(check => check.passed).filter(value => typeof value === 'boolean');
            return verdicts.length ? kit.t('run_checks_passed', kit.number(verdicts.filter(Boolean).length), kit.number(verdicts.length)) : kit.t('run_checks', kit.number(checks.length));
        }

        function durationText(run) {
            const start = kit.time(run.startTime);
            if (start === null) return '';
            const end = kit.time(run.endTime);
            if (end !== null) return kit.duration(end - start);
            return /RUNNING$/i.test(String(run.state)) ? kit.t('job_since', kit.duration(Date.now() - start)) : '';
        }

        function runRow(run) {
            const model = slugText(run.modelVersionSlug);
            const file = (operation, parameters, suffix, label) => window.KaggleTransfers.download(kit, {
                domain: 'benchmarks', operation, parameters, fileName: slug.taskSlug + '-' + (model || run.id) + suffix, title: label + ': ' + model
            });
            const cell = (label, className, content) => h('td', { class: className, data: { label } }, content);
            const action = (key, icon, operation, parameters, suffix) => kit.button({
                icon, title: kit.t(key) + ': ' + model, variant: 'quiet', action: key, reason: kit.can('download', operation),
                onClick: () => { file(operation, parameters, suffix, kit.t(key)).catch(error => kit.fail(error)); }
            });
            const waiting = /(QUEUED|PENDING|CREATING)$/i.test(String(run.state));
            const done = /(COMPLETED|SUCCEEDED|ERRORED|FAILED|ERROR)$/i.test(String(run.state));
            return h('tr', { data: { run: String(run.id) } },
                h('th', { scope: 'row', class: 'kg-cell-file' }, h('b', { text: model }), run.errorMessage ? h('small', { class: 'kg-cell-error', text: run.errorMessage }) : null),
                cell(kit.t('status'), 'kg-cell-state', stateNode(run.state)),
                cell(kit.t('duration'), 'kg-cell-when', durationText(run)),
                cell(kit.t('result'), 'kg-cell-score', resultText(run)),
                h('td', { class: 'kg-cell-action' },
                    waiting ? null : action('run_log', 'file', 'get_benchmark_task_run_logs', { runId: Number(run.id) }, '.log'),
                    done ? action('run_output', 'down', 'download_benchmark_task_run_output', { runId: Number(run.id), includeSource: false }, '-output.zip') : null));
        }

        function paintRuns(panel) {
            const rows = state.runs.rows;
            const refresh = kit.button({ key: 'refresh', icon: 'refresh', action: 'refresh_runs', onClick: () => {
                state.runs = null;
                frame.reload('runs');
            } });
            const count = h('p', { class: 'kg-muted', text: kit.t('runs_n', kit.number(rows.length)) });
            if (!rows.length) {
                panel.replaceChildren(h('div', { class: 'kg-stack' }, h('div', { class: 'kg-toolbar' }, count, refresh),
                    kit.empty({ icon: 'benchmarks', title: kit.t('runs_empty'), text: kit.t('runs_empty_text') })));
                return;
            }
            const column = (key, className) => h('th', { scope: 'col', class: className, text: kit.t(key) });
            const more = state.runs.next ? kit.button({ key: 'load_more', action: 'load_more', onClick: async () => {
                const answer = await fetchRuns(state.runs.next);
                if (disposed) return;
                state.runs = { rows: state.runs.rows.concat(answer.rows), next: answer.next };
                paintRuns(panel);
            } }) : null;
            panel.replaceChildren(h('div', { class: 'kg-stack' },
                h('div', { class: 'kg-toolbar' }, count, refresh),
                h('table', { class: 'kg-table is-runs' },
                    h('thead', {}, h('tr', {}, column('model'), column('status'), column('duration', 'kg-cell-when'), column('result', 'kg-cell-score'),
                        h('th', { scope: 'col' }, h('span', { class: 'kg-sr-only', text: kit.t('verb_download') })))),
                    h('tbody', {}, rows.map(runRow))),
                h('div', { class: 'kg-more' }, more)));
        }

        async function loadRuns(panel) {
            if (!state.runs) {
                const runs = await fetchRuns('');
                if (disposed) return;
                state.runs = runs;
            }
            paintRuns(panel);
        }

        function loadDiscussion(panel) {
            talk?.dispose();
            talk = window.KaggleTalk.list(kit, { domain: 'benchmarks', ref: reference, state: state.talk || (state.talk = {}) });
            panel.replaceChildren(talk);
        }

        // ---- run on models ----------------------------------------------------------------------------------------------
        function quotaText(quota) {
            const money = value => kit.number(value, { style: 'currency', currency: 'USD' });
            const day = Number.isFinite(Number(quota?.dailyQuotaUsd)) && Number.isFinite(Number(quota?.dailyQuotaUsedUsd));
            return day ? kit.t('run_quota_day', money(quota.dailyQuotaUsedUsd), money(quota.dailyQuotaUsd)) : '';
        }

        async function runDialog() {
            const chosen = new Set();
            const scheduled = new Set();
            let button = null;
            let models = [];

            const search = h('input', { type: 'search', placeholder: kit.t('run_search_models'), 'aria-label': kit.t('run_search_models') });
            const list = h('div', { class: 'kg-choices', role: 'group', 'aria-label': kit.t('models') });
            const count = h('p', { class: 'kg-field-hint', role: 'status' });
            const quota = h('p', { class: 'kg-limits' });
            const policy = h('select', { data: { field: 'skip' } }, SKIP_POLICIES.map(([key, value]) => h('option', { value, text: kit.t('run_skip_' + key) })));
            const check = h('input', { type: 'checkbox', data: { field: 'confirm' } });

            const missing = () => runReason() || (!chosen.size ? kit.t('run_choose_model') : check.checked ? '' : kit.t('run_confirm_first'));
            function validate() {
                count.textContent = kit.t('run_chosen', kit.number(chosen.size));
                if (button) kit.block(button, missing());
            }

            function paintModels() {
                const query = search.value.trim().toLowerCase();
                const rows = models.filter(model => (model.name + ' ' + model.slug).toLowerCase().includes(query));
                list.replaceChildren(...rows.map(model => {
                    const box = h('input', { type: 'checkbox', value: model.slug });
                    box.checked = chosen.has(model.slug);
                    box.disabled = scheduled.has(model.slug);
                    box.addEventListener('change', () => {
                        if (box.checked) chosen.add(model.slug);
                        else chosen.delete(model.slug);
                        validate();
                    });
                    return h('label', { class: 'kg-check' }, box, h('span', {}, model.name, model.name === model.slug ? null : h('small', { text: model.slug })));
                }));
                if (!rows.length) list.append(h('p', { class: 'kg-muted', text: kit.t(models.length ? 'run_no_model_match' : 'run_no_models') }));
            }

            async function loadModels() {
                list.replaceChildren(kit.skeleton('text', 4));
                try {
                    const data = await kit.op('benchmarks', 'list_benchmark_models', { pageSize: MODEL_PAGE });
                    models = (data?.benchmarkModels || data?.items || []).map(model => ({ slug: modelSlug(model), name: model.displayName || model.name || modelSlug(model) })).filter(model => model.slug);
                    paintModels();
                } catch (error) {
                    if (error.name !== 'AbortError') list.replaceChildren(kit.failure(error, loadModels));
                }
            }

            async function loadQuota() {
                try {
                    quota.textContent = quotaText(await kit.op('benchmarks', 'get_benchmark_task_quota', {}));
                } catch (error) {
                    if (error.name !== 'AbortError') quota.textContent = kit.t('run_quota_failed');
                }
            }

            // One request per model; a failure stops, and what was already started is not sent again.
            async function send() {
                if (missing()) throw new Error(missing());
                const total = chosen.size;
                for (const model of [...chosen]) {
                    try {
                        await kit.op('benchmarks', 'batch_schedule_benchmark_task_runs', { taskSlugs: [slug], modelVersionSlugs: [model], skipPolicy: policy.value });
                    } catch (error) {
                        check.checked = false;
                        paintModels();
                        validate();
                        const done = total - chosen.size;
                        throw new Error(done ? kit.t('run_partly', kit.number(done), kit.number(total), model, error.message) : error.message);
                    }
                    chosen.delete(model);
                    scheduled.add(model);
                }
                return total;
            }

            const result = kit.dialog({
                title: kit.t('run_on_models'),
                body: [
                    quota,
                    h('label', { class: 'kg-omni kg-find-small' }, kit.icon('search'), search),
                    list, count,
                    kit.field({ label: kit.t('run_skip'), control: policy }),
                    h('label', { class: 'kg-check' }, check, h('span', { text: kit.t('run_confirm') }))
                ],
                submit: { key: 'run_start', icon: 'play', action: 'run_start', run: send }
            });
            button = kit.root.querySelector('dialog.kg-dialog[open] [data-action="run_start"]');
            search.addEventListener('input', paintModels);
            search.addEventListener('keydown', event => { if (event.key === 'Enter') event.preventDefault(); });
            check.addEventListener('change', validate);
            validate();
            loadModels();
            loadQuota();
            const total = await result;
            if (!total || disposed) return;
            kit.toast(kit.t('run_scheduled', kit.number(total)), { tone: 'ok', action: { label: kit.t('submit_open_jobs'), run: () => kit.go({ page: 'jobs' }) } });
        }

        // ---- page -------------------------------------------------------------------------------------------------------
        const tabs = [
            { id: 'about', key: 'tab_about', load: loadAbout },
            { id: 'runs', key: 'tab_runs', load: loadRuns, skeleton: 'row' },
            isBenchmark(route.item) ? { id: 'discussion', key: 'tab_discussion', load: loadDiscussion, skeleton: 'row' } : null
        ].filter(Boolean);

        const title = route.title || window.KaggleCards.taskTitle(slug.taskSlug, kit);
        kit.titles.set(reference, title);
        frame = window.KaggleItem.frame(kit, {
            kind: 'benchmarks',
            seed: reference,
            title,
            menu: () => [
                pageUrl() ? { key: 'open_on_kaggle', icon: 'out', href: pageUrl(), action: 'open_on_kaggle' } : null,
                { key: 'copy', icon: 'copy', action: 'copy_ref', run: () => kit.copy(reference) }
            ],
            tabs,
            active: route.tab,
            state,
            onTab: id => { route.tab = id; }
        });
        frame.root.classList.add('kg-benchmark');
        host.append(frame.root);
        frame.setTitle(title);
        paintHead();
        offs.push(kit.hub.on('status', paintHead));

        return {
            dispose() {
                disposed = true;
                offs.forEach(off => off());
                talk?.dispose();
            },
            search: () => (talk?.getClientRects().length ? talk.focusSearch() : false)
        };
    }

    window.KaggleItemPages = window.KaggleItemPages || {};
    window.KaggleItemPages.benchmarks = { mount };
})();
