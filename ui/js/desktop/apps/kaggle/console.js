// Page "console": every Kaggle operation with a form built from its JSON schema, the answer and the last calls.
// The catalog carries no list of required fields, so REQUIRED names the path fields Kaggle cannot do without.
(function () {
    'use strict';

    const DOMAINS = ['datasets', 'models', 'notebooks', 'competitions', 'benchmarks', 'forums'];
    const DATASET = 'ownerSlug datasetSlug';
    const MODEL = 'ownerSlug modelSlug';
    const VARIATION = 'ownerSlug modelSlug framework instanceSlug';
    const KERNEL = 'userName kernelSlug';
    const COMPETITION = 'competitionName';
    const REQUIRED = {
        get_dataset: DATASET, list_dataset_files: DATASET, get_dataset_metadata: DATASET, update_dataset_metadata: DATASET + ' settings',
        download_dataset: DATASET, create_dataset_version: DATASET + ' body', create_dataset: 'slug title', get_dataset_status: DATASET,
        get_dataset_files_summary: DATASET, delete_dataset: DATASET,
        create_model: 'slug title', create_model_instance: MODEL + ' body', create_model_instance_version: VARIATION + ' body',
        delete_model: MODEL, delete_model_instance: VARIATION, delete_model_instance_version: VARIATION + ' versionNumber', get_model: MODEL,
        get_model_instance: VARIATION, download_model_instance_version: VARIATION + ' versionNumber', list_model_instances: MODEL,
        list_model_instance_versions: VARIATION, list_model_instance_version_files: VARIATION + ' versionNumber', update_model: MODEL,
        update_model_instance: VARIATION,
        list_kernel_files: KERNEL, get_kernel: KERNEL, save_kernel: 'text', list_kernel_session_output: KERNEL, get_kernel_session_status: KERNEL,
        download_kernel_output: 'ownerSlug kernelSlug filePath versionNumber', download_kernel_output_zip: 'kernelSessionId', delete_kernel: KERNEL,
        cancel_kernel_session: 'kernelSessionId',
        list_submissions: COMPETITION, list_team_public_submissions: 'teamId', list_data_files: COMPETITION, get_leaderboard: COMPETITION,
        download_leaderboard: COMPETITION, create_submission: COMPETITION + ' blobFileTokens', create_code_submission: COMPETITION + ' kernelOwner kernelSlug',
        get_submission: 'ref', download_submission: 'submissionId', get_submission_limits: COMPETITION, start_submission_upload: COMPETITION,
        download_data_files: COMPETITION, download_data_file: COMPETITION + ' fileName', get_competition: COMPETITION,
        get_competition_data_files_summary: COMPETITION, list_competition_pages: COMPETITION, list_competition_topics: COMPETITION,
        list_topic_messages: COMPETITION + ' topicId',
        create_benchmark_task: 'slug', batch_schedule_benchmark_task_runs: 'taskSlugs', get_benchmark_task: 'slug', list_benchmark_task_runs: 'taskSlug',
        download_benchmark_task_run_output: 'runId', get_benchmark_task_run_logs: 'runId', publish_benchmark_task: 'slug',
        update_benchmark_task: 'slug', update_benchmark_task_version: 'slug', get_benchmark_leaderboard: 'ownerSlug benchmarkSlug',
        get_topic: 'id', list_comments: 'topicId', list_dataset_topics: DATASET, list_model_topics: MODEL,
        list_benchmark_topics: 'ownerSlug benchmarkSlug', list_kernel_topics: 'ownerSlug kernelSlug'
    };
    // The server fills these from the project file of an upload.
    const FILLED_BY_SERVER = ['fileName', 'contentLength', 'lastModifiedEpochSeconds'];
    const LONG_TEXT = ['text', 'description', 'submissionDescription', 'overview', 'usage'];
    const GRANT_WORDS = { read: 'reads', create: 'creates', update: 'changes', delete: 'deletes', execute: 'runs', download: 'downloads', submit: 'submits', cancel: 'cancels', publish: 'publishes' };
    const SEND_WORDS = { read: 'send_read', create: 'send_create', update: 'send_update', delete: 'send_delete', execute: 'send_execute', download: 'send_download', submit: 'send_submit', cancel: 'send_cancel', publish: 'send_publish' };
    const HISTORY = 10;
    const TREE_NODES = 1500;
    const TREE_ITEMS = 100;
    const TABLE_ROWS = 100;
    const TABLE_COLUMNS = 6;
    const LIST_WRAPPER_FIELDS = 5;

    const isUpload = operation => operation.operation.includes('upload');
    const needsProject = operation => operation.grant === 'download' || isUpload(operation);
    const keyOf = operation => operation.domain + '/' + operation.operation;

    function mount(host, route, kit) {
        const h = kit.h;
        const state = route.state || (route.state = { values: {}, search: '' });
        const history = kit.consoleHistory || (kit.consoleHistory = []);
        const offs = [];
        let catalog = null;
        let projects = [];
        let selected = null;
        let form = null;
        let disposed = false;
        let sizeWatch = null;
        let sequence = 0;
        host.classList.add('kg-work', 'kg-console-page');

        if (!state.operation && route.operation) {
            state.domain = route.domain;
            state.operation = route.operation;
            state.values[route.domain + '/' + route.operation] = draftOf(route.parameters || {});
            state.step = 'form';
        }

        const search = h('input', { type: 'search', placeholder: kit.t('search_operations'), 'aria-label': kit.t('search_operations') });
        const groups = h('div', { class: 'kg-op-groups' });
        const listPane = h('nav', { class: 'kg-op-list', 'aria-label': kit.t('operation') }, h('div', { class: 'kg-filter-field' }, kit.icon('search'), search), groups);
        const detail = h('div', { class: 'kg-op-detail' });
        const layout = h('div', { class: 'kg-console', data: { step: state.step || 'list' } }, listPane, detail);
        host.append(h('header', { class: 'kg-head' }, h('div', { class: 'kg-head-title' }, h('h1', { text: kit.t('api_console') }), h('p', { text: kit.t('console_lead') }))), layout);

        // A form value as the fields hold it: text for inputs, JSON for objects.
        function draftOf(parameters) {
            const draft = {};
            for (const [key, value] of Object.entries(parameters)) {
                if (Array.isArray(value) && value.every(entry => typeof entry !== 'object')) draft[key] = value.join('\n');
                else draft[key] = typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value);
            }
            return draft;
        }

        const resolve = schema => (schema?.$ref ? catalog.definitions[schema.$ref.split('/').pop()] || {} : schema || {});

        // ---- operation list --------------------------------------------------------------------------------------------
        function paintList() {
            const needle = state.search.trim().toLowerCase().replace(/\s+/g, '_');
            const nodes = [];
            for (const domain of DOMAINS) {
                const matches = catalog.operations.filter(entry => entry.domain === domain && (!needle || entry.operation.includes(needle) || domain.includes(needle) || kit.t(domain).toLowerCase().includes(needle)));
                if (!matches.length) continue;
                nodes.push(h('div', { class: 'kg-op-group', data: { group: domain } },
                    h('h2', {}, kit.icon(domain), h('span', { text: kit.t(domain) }), h('span', { class: 'kg-op-count', text: kit.number(matches.length) })),
                    matches.map(entry => h('button', {
                        type: 'button', class: 'kg-op', data: { operation: entry.operation, grant: entry.grant },
                        'aria-current': selected === entry ? 'true' : 'false',
                        on: { click: () => choose(entry, true) }
                    }, h('span', { class: 'kg-op-name', title: entry.operation, text: entry.operation }), h('span', { class: 'kg-op-grant', text: kit.t('grant_' + GRANT_WORDS[entry.grant]) })))));
            }
            groups.replaceChildren(...(nodes.length ? nodes : [kit.empty({ icon: 'search', title: kit.t('no_operations') })]));
        }

        search.value = state.search;
        search.addEventListener('input', () => {
            state.search = search.value;
            paintList();
        });
        listPane.addEventListener('keydown', event => {
            const items = [...groups.querySelectorAll('.kg-op')];
            const index = items.indexOf(document.activeElement);
            if (event.key === 'Escape' && search.value) {
                event.preventDefault();
                search.value = state.search = '';
                paintList();
                search.focus();
                return;
            }
            const moves = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: items.length - 1 };
            if (!(event.key in moves) || index < 0 && (event.target !== search || event.key !== 'ArrowDown')) return;
            event.preventDefault();
            if (moves[event.key] < 0) search.focus();
            else items[Math.min(moves[event.key], items.length - 1)]?.focus();
        });

        function choose(entry, focus) {
            selected = entry;
            state.domain = entry.domain;
            state.operation = entry.operation;
            state.step = layout.dataset.step = 'form';
            state.answer = state.answerFor === keyOf(entry) ? state.answer : null;
            for (const button of groups.querySelectorAll('.kg-op')) button.setAttribute('aria-current', String(button.dataset.operation === entry.operation && button.closest('[data-group]').dataset.group === entry.domain));
            drawDetail();
            // On a narrow window the form replaces the list: the focus goes with it.
            if (focus && !listPane.getClientRects().length) detail.querySelector('[data-action="back_to_list"]').focus();
        }

        // ---- form -----------------------------------------------------------------------------------------------------
        function skeletonOf(schema, depth) {
            const resolved = resolve(schema);
            if (resolved.type === 'array') return depth > 2 ? [] : [skeletonOf(resolved.items, depth + 1)];
            if (resolved.type === 'object') {
                if (depth > 2) return {};
                return Object.fromEntries(Object.entries(resolved.properties || {}).slice(0, 8).map(([key, child]) => [key, skeletonOf(child, depth + 1)]));
            }
            return resolved.type === 'boolean' ? false : resolved.type === 'string' ? '' : 0;
        }

        // Names and types as the server checks them, so that a mistake shows at its field.
        function check(schema, value, path, depth) {
            const resolved = resolve(schema);
            if (depth > 12 || value === null) return '';
            const wrong = () => kit.t('wrong_type', path, resolved.type);
            if (resolved.type === 'object') {
                if (typeof value !== 'object' || Array.isArray(value)) return wrong();
                for (const [key, child] of Object.entries(value)) {
                    if (!resolved.properties?.[key]) return kit.t('unknown_field', path + '.' + key);
                    const problem = check(resolved.properties[key], child, path + '.' + key, depth + 1);
                    if (problem) return problem;
                }
                return '';
            }
            if (resolved.type === 'array') {
                if (!Array.isArray(value)) return wrong();
                return value.map((entry, index) => check(resolved.items, entry, path + '[' + index + ']', depth + 1)).find(Boolean) || '';
            }
            if (resolved.enum && !resolved.enum.includes(value)) return wrong();
            if (resolved.type === 'integer') return Number.isSafeInteger(value) ? '' : wrong();
            return typeof value === (resolved.type === 'number' ? 'number' : resolved.type) ? '' : wrong();
        }

        function control(name, schema) {
            const resolved = resolve(schema);
            const option = (value, text) => h('option', { value, text });
            if (resolved.const !== undefined) return h('input', { type: 'text', name, readonly: true, value: String(resolved.const) });
            if (resolved.enum) return h('select', { name }, option('', kit.t('default')), resolved.enum.map(value => option(value, value)));
            if (resolved.type === 'boolean') return h('select', { name }, option('', kit.t('default')), option('true', kit.t('yes')), option('false', kit.t('no')));
            if (resolved.type === 'integer' || resolved.type === 'number') return h('input', { type: 'number', name, step: resolved.type === 'integer' ? '1' : 'any', inputmode: resolved.type === 'integer' ? 'numeric' : 'decimal' });
            if (resolved.type === 'object' || resolved.type === 'array') {
                const scalar = resolved.type === 'array' && ['string', 'integer'].includes(resolve(resolved.items).type);
                const rows = scalar ? '3' : '5';
                return h('textarea', { name, rows, spellcheck: 'false', class: scalar ? null : 'is-code', placeholder: scalar ? '' : JSON.stringify(skeletonOf(resolved, 0), null, 2) });
            }
            if (LONG_TEXT.includes(name)) return h('textarea', { name, rows: '4', class: name === 'text' ? 'is-code' : null });
            return h('input', { type: 'text', name, autocomplete: 'off', spellcheck: 'false' });
        }

        // Returns { name, field, wide, read } where read() gives undefined for an untouched field and throws on bad input.
        function buildField(name, schema, required, draft) {
            const resolved = resolve(schema);
            const input = control(name, schema);
            const items = resolved.type === 'array' ? resolve(resolved.items) : null;
            const scalar = items && ['string', 'integer'].includes(items.type);
            const structured = resolved.type === 'object' || resolved.type === 'array' && !scalar;
            const hint = scalar ? kit.t('one_per_line') : structured ? kit.t('json_fields', Object.keys(resolve(items || resolved).properties || {}).join(', ')) : null;
            const field = kit.field({ label: name, control: input, required, hint });
            if (draft[name] !== undefined) input.value = draft[name];
            const fail = message => {
                field.setError(message);
                throw Object.assign(new Error(message), { field: input });
            };
            const read = () => {
                const raw = input.value;
                field.setError('');
                if (!raw.trim()) {
                    if (required) fail(kit.t('required'));
                    return undefined;
                }
                if (resolved.type === 'boolean') return raw === 'true';
                if (resolved.type === 'integer' || resolved.type === 'number') {
                    const number = Number(raw);
                    if (check(resolved, number, name, 0)) fail(kit.t('whole_number'));
                    return number;
                }
                if (scalar) {
                    const lines = raw.split('\n').map(line => line.trim()).filter(Boolean);
                    const values = items.type === 'integer' ? lines.map(Number) : lines;
                    if (check(resolved, values, name, 0)) fail(kit.t('whole_number'));
                    return values;
                }
                if (structured) {
                    let value;
                    try { value = JSON.parse(raw); } catch (_) { fail(kit.t('invalid_json')); }
                    const problem = check(resolved, value, name, 0);
                    if (problem) fail(problem);
                    return value;
                }
                return raw;
            };
            const wide = structured || scalar || LONG_TEXT.includes(name);
            return { name, input, wide, element: field, read };
        }

        function buildForm(operation) {
            const draft = state.values[keyOf(operation)] || (state.values[keyOf(operation)] = {});
            const required = (REQUIRED[operation.operation] || '').split(' ').filter(Boolean);
            const properties = resolve(operation.schema).properties || {};
            const names = Object.keys(properties).filter(name => !isUpload(operation) || !FILLED_BY_SERVER.includes(name));
            names.sort((a, b) => Number(required.includes(b)) - Number(required.includes(a)));
            const fields = names.map(name => buildField(name, properties[name], required.includes(name), draft));

            const transfer = [];
            if (needsProject(operation)) {
                const select = h('select', { name: 'project_id' }, h('option', { value: '', text: kit.t('choose_project') }), projects.map(project => h('option', { value: project.id, text: project.title })));
                const projectField = kit.field({ label: kit.t('project'), control: select, required: true, hint: projects.length ? null : kit.t('no_projects') });
                const fileInput = h('input', { type: 'text', name: 'file', autocomplete: 'off', spellcheck: 'false' });
                const fileField = kit.field({ label: kit.t(isUpload(operation) ? 'source_file' : 'target_file'), control: fileInput, required: isUpload(operation), hint: isUpload(operation) ? null : kit.t('target_file_hint') });
                select.value = draft.project_id || '';
                fileInput.value = draft.file || '';
                for (const [name, input, element, mandatory] of [['project_id', select, projectField, true], ['file', fileInput, fileField, isUpload(operation)]]) {
                    transfer.push({ name, input, element, read: () => {
                        element.setError('');
                        if (input.value.trim()) return input.value.trim();
                        if (!mandatory) return undefined;
                        element.setError(kit.t('required'));
                        throw Object.assign(new Error(kit.t('required')), { field: input });
                    } });
                }
            }

            const main = fields.filter(entry => required.includes(entry.name));
            const optional = fields.filter(entry => !required.includes(entry.name));
            const grid = list => h('div', { class: 'kg-form-grid' }, list.map(entry => {
                entry.element.classList.toggle('is-wide', !!entry.wide);
                return entry.element;
            }));
            const nodes = [];
            if (transfer.length || main.length) nodes.push(grid([...transfer, ...main]));
            if (optional.length) {
                const filled = optional.some(entry => draft[entry.name]);
                const open = state.open?.[keyOf(operation)] ?? (filled || !main.length && optional.length <= 6);
                const details = h('details', { class: 'kg-optional', open: open ? true : null }, h('summary', {}, kit.icon('chev'), kit.t('optional_fields', optional.length)), grid(optional));
                details.addEventListener('toggle', () => { (state.open || (state.open = {}))[keyOf(operation)] = details.open; });
                nodes.push(details);
            }
            if (!nodes.length) nodes.push(h('p', { class: 'kg-muted', text: kit.t('no_parameters') }));

            const all = [...transfer, ...fields];
            return {
                nodes,
                // The request body without its id; throws with .field on the first invalid entry.
                request() {
                    const body = { domain: operation.domain, operation: operation.operation, parameters: {} };
                    let problem = null;
                    for (const entry of all) {
                        try {
                            const value = entry.read();
                            if (value === undefined) continue;
                            if (transfer.includes(entry)) body[entry.name] = value;
                            else body.parameters[entry.name] = value;
                        } catch (error) {
                            problem = problem || error;
                        }
                    }
                    if (problem) throw problem;
                    return body;
                },
                preview() {
                    const body = { domain: operation.domain, operation: operation.operation, parameters: {} };
                    for (const entry of all) {
                        const raw = entry.input.value;
                        if (!raw.trim()) continue;
                        let value = raw;
                        try { value = entry.read(); } catch (_) {}
                        entry.element.setError('');
                        if (transfer.includes(entry)) body[entry.name] = value;
                        else body.parameters[entry.name] = value;
                    }
                    return body;
                },
                remember() {
                    for (const entry of all) {
                        if (entry.input.value) draft[entry.input.name] = entry.input.value;
                        else delete draft[entry.input.name];
                    }
                }
            };
        }

        // ---- detail ---------------------------------------------------------------------------------------------------
        function drawDetail() {
            const back = kit.button({ key: 'all_operations', icon: 'back', variant: 'quiet', size: 'small', action: 'back_to_list', onClick: () => {
                state.step = layout.dataset.step = 'list';
                (groups.querySelector('.kg-op[aria-current="true"]') || search).focus();
            } });
            if (!selected) {
                detail.replaceChildren(kit.empty({ icon: 'api', title: kit.t('pick_operation'), text: kit.t('pick_operation_text') }), historyView());
                return;
            }
            const operation = selected;
            form = buildForm(operation);
            const reason = kit.can(operation.grant, operation.operation);
            const blocked = reason ? h('div', { class: 'kg-note', data: { note: 'blocked' } },
                h('span', { class: 'kg-note-icon' }, kit.icon('lock')),
                h('div', {}, h('b', { text: kit.t('operation_blocked') }), h('p', { text: reason })),
                kit.link({ key: 'open_settings', href: '/config#kaggle', icon: 'settings', variant: 'quiet', action: 'open_settings' })) : null;
            const send = kit.button({
                key: isUpload(operation) ? 'send_upload' : SEND_WORDS[operation.grant], type: 'submit', action: 'send',
                variant: operation.grant === 'delete' ? 'danger' : 'primary', icon: { delete: 'trash', read: 'play', download: 'down' }[operation.grant] || 'cloud', reason
            });
            const code = h('pre', { class: 'kg-raw' });
            const request = h('details', { class: 'kg-request' }, h('summary', {}, kit.icon('chev'), kit.t('request_preview')), code,
                kit.button({ key: 'copy_request', icon: 'copy', size: 'small', variant: 'quiet', action: 'copy_request', onClick: event => kit.copy(code.textContent, event.currentTarget) }));
            const refresh = () => {
                form.remember();
                if (request.open) code.textContent = JSON.stringify(form.preview(), null, 2);
            };
            request.addEventListener('toggle', refresh);
            const answer = h('div', { class: 'kg-answer', 'aria-live': 'polite' });
            const formElement = h('form', { class: 'kg-panel-card', novalidate: true, on: { input: refresh, change: refresh, submit: event => {
                event.preventDefault();
                if (!send.disabled) submit(operation, send, answer);
            } } }, form.nodes, h('div', { class: 'kg-form-foot' }, send, request));
            detail.replaceChildren(
                back,
                h('div', { class: 'kg-op-head' }, h('h2', { text: operation.operation }),
                    h('span', { class: 'kg-op-grant', data: { grant: operation.grant }, text: kit.t('grant_' + GRANT_WORDS[operation.grant]) }),
                    h('span', { class: 'kg-muted', text: kit.t(operation.domain) })),
                ...[blocked, formElement, answer, historyView()].filter(Boolean));
            if (state.answer) drawAnswer(answer, state.answer);
        }

        const targetOf = body => {
            const p = body.parameters;
            const slug = p.slug && typeof p.slug === 'object' ? [p.slug.ownerSlug, p.slug.taskSlug] : [p.ownerSlug || p.userName, p.datasetSlug || p.modelSlug || p.kernelSlug || p.benchmarkSlug || p.slug, p.instanceSlug, p.versionNumber];
            return slug.filter(Boolean).join('/') || p.competitionName || String(p.kernelSessionId || body.operation);
        };

        // Destructive and publishing calls name their target before they go out.
        async function confirmed(operation, body) {
            const p = body.parameters;
            const publishes = p.isPrivate === false || p.isPublic === true || operation.grant === 'publish';
            const removes = operation.grant === 'delete' || p.body?.deleteOldVersions === true;
            if (!removes && !publishes && operation.grant !== 'submit') return true;
            const kind = removes ? 'delete' : publishes ? 'publish' : 'submit';
            return kit.confirm({
                title: kit.t('confirm_' + kind + '_title'),
                text: kit.t('confirm_' + kind + '_text', targetOf(body)),
                detail: keyOf(operation),
                key: isUpload(operation) ? 'send_upload' : SEND_WORDS[operation.grant],
                danger: removes
            });
        }

        async function submit(operation, button, answer) {
            if (button.getAttribute('aria-busy') === 'true') return;
            let body;
            try {
                body = form.request();
            } catch (error) {
                const field = error.field;
                if (!field) throw error;
                const fold = field.closest('details');
                if (fold) fold.open = true;
                field.focus();
                return;
            }
            const ticket = ++sequence;
            button.setAttribute('aria-busy', 'true');
            try {
                await kit.refreshStatus();
                const reason = kit.can(operation.grant, operation.operation);
                if (reason) throw new Error(reason);
                if (!await confirmed(operation, body) || disposed) return;
                answer.replaceChildren(kit.skeleton('text', 5));
                const started = performance.now();
                let result;
                try {
                    const data = await kit.op(body.domain, body.operation, body.parameters, { ...(body.project_id ? { project_id: body.project_id } : {}), ...(body.file ? { file: body.file } : {}) });
                    result = operation.grant === 'read' ? { status: 200, data } : { status: 200, job: data.job };
                } catch (error) {
                    if (error.name === 'AbortError') return;
                    result = { status: error.status || 0, error: error.message };
                }
                result.ms = Math.round(performance.now() - started);
                history.unshift({ key: keyOf(operation), values: { ...state.values[keyOf(operation)] }, status: result.status, ms: result.ms, at: Date.now() });
                history.length = Math.min(history.length, HISTORY);
                if (disposed || ticket !== sequence || selected !== operation) return;
                state.answer = result;
                state.answerFor = keyOf(operation);
                drawAnswer(answer, result);
                detail.querySelector('.kg-history')?.replaceWith(historyView());
                answer.scrollIntoView({ block: 'nearest' });
            } catch (error) {
                if (!disposed) {
                    answer.replaceChildren();
                    kit.fail(error, button);
                }
            } finally {
                button.removeAttribute('aria-busy');
            }
        }

        // ---- answer ----------------------------------------------------------------------------------------------------
        function tree(value, name, depth, budget) {
            budget.left--;
            const label = name === null ? null : h('span', { class: 'kg-json-key', text: name + ': ' });
            if (value === null || typeof value !== 'object') {
                const type = value === null ? 'null' : typeof value;
                return h('div', { class: 'kg-json-line' }, label, h('span', { class: 'kg-json-' + type, text: JSON.stringify(value) }));
            }
            const list = Array.isArray(value);
            const entries = list ? value.map((entry, index) => [index, entry]) : Object.entries(value);
            if (!entries.length) return h('div', { class: 'kg-json-line' }, label, list ? '[]' : '{}');
            const summary = h('summary', {}, label, h('span', { class: 'kg-json-size', text: (list ? '[ ' : '{ ') + entries.length + (list ? ' ]' : ' }') }));
            const branch = h('details', { class: 'kg-json-branch', open: depth < 2 ? true : null }, summary);
            let shown = 0;
            for (const [key, entry] of entries) {
                if (shown >= TREE_ITEMS || budget.left <= 0) break;
                branch.append(tree(entry, key, depth + 1, budget));
                shown++;
            }
            if (shown < entries.length) branch.append(h('div', { class: 'kg-json-line kg-muted', text: kit.t('more_in_copy', entries.length - shown) }));
            return branch;
        }

        function listOf(data) {
            // A list answer is an array, or an array wrapped with a few paging values. A single record that only happens
            // to carry an array (the tags of a dataset) stays a JSON tree.
            const fields = Object.values(data || {});
            const wrapped = fields.length <= LIST_WRAPPER_FIELDS ? fields.find(value => Array.isArray(value) && value.length) : null;
            const rows = Array.isArray(data) ? data : wrapped;
            if (!rows?.length || rows.some(row => !row || typeof row !== 'object' || Array.isArray(row))) return null;
            const columns = [...new Set(rows.slice(0, 10).flatMap(row => Object.keys(row).filter(key => row[key] !== null && typeof row[key] !== 'object')))].slice(0, TABLE_COLUMNS);
            return columns.length ? { rows, columns } : null;
        }

        function tableOf({ rows, columns }) {
            const numeric = columns.map(column => rows.slice(0, 20).every(row => row[column] === undefined || typeof row[column] === 'number'));
            const cell = (tag, value, index) => h(tag, { class: numeric[index] ? 'is-number' : null, title: value === undefined ? null : String(value), text: value === undefined ? '' : String(value) });
            return h('div', { class: 'kg-scroll-x kg-answer-box', tabindex: '0' }, h('table', { class: 'kg-table is-compact' },
                h('thead', {}, h('tr', {}, columns.map((column, index) => cell('th', column, index)))),
                h('tbody', {}, rows.slice(0, TABLE_ROWS).map(row => h('tr', {}, columns.map((column, index) => cell('td', row[column], index)))))));
        }

        function drawAnswer(target, result) {
            const ok = !result.error;
            const text = ok ? JSON.stringify(result.job || result.data || {}, null, 2) : result.error;
            const head = h('div', { class: 'kg-answer-head' },
                h('h3', { text: kit.t('answer') }),
                h('span', { class: 'kg-answer-status', data: { tone: ok ? 'ok' : 'bad' } }, kit.icon(ok ? 'check' : 'warn'), result.status ? 'HTTP ' + result.status : kit.t('no_answer')),
                h('span', { class: 'kg-muted', text: [kit.t('duration_ms', kit.number(result.ms)), ok ? kit.bytes(new Blob([text]).size) : ''].filter(Boolean).join(' · ') }));
            const copy = kit.button({ key: 'copy_json', icon: 'copy', size: 'small', variant: 'quiet', action: 'copy_answer', onClick: event => kit.copy(text, event.currentTarget) });
            head.append(copy);
            if (!ok) {
                target.replaceChildren(h('section', { class: 'kg-panel-card', data: { answer: 'error' } }, head, h('p', { class: 'kg-job-error', text: result.error })));
                return;
            }
            if (result.job) {
                target.replaceChildren(h('section', { class: 'kg-panel-card', data: { answer: 'job' } }, head,
                    h('p', { text: kit.t('job_started') }),
                    h('div', { class: 'kg-actions' }, kit.button({ key: 'open_jobs', icon: 'jobs', action: 'open_jobs', onClick: () => { kit.go({ page: 'jobs' }); } })),
                    h('pre', { class: 'kg-raw', text })));
                return;
            }
            const list = listOf(result.data);
            const json = h('div', { class: 'kg-json kg-answer-box', tabindex: '0' }, tree(result.data ?? {}, null, 0, { left: TREE_NODES }));
            const table = list ? tableOf(list) : null;
            const body = h('div', {}, table || json);
            if (table) {
                const views = h('div', { class: 'kg-seg', role: 'group', 'aria-label': kit.t('answer') }, ['table', 'json'].map(view => h('button', {
                    type: 'button', 'aria-pressed': String(view === 'table'), data: { view }, text: view === 'table' ? kit.t('table') : 'JSON',
                    on: { click: () => {
                        for (const button of views.children) button.setAttribute('aria-pressed', String(button.dataset.view === view));
                        body.replaceChildren(view === 'table' ? table : json);
                    } }
                })));
                head.insertBefore(views, copy);
            }
            target.replaceChildren(h('section', { class: 'kg-panel-card', data: { answer: 'data' } }, head, body));
        }

        function historyView() {
            const items = history.map(entry => {
                const operation = catalog.operations.find(item => keyOf(item) === entry.key);
                return h('li', {}, h('button', { type: 'button', data: { action: 'history' }, on: { click: () => {
                    state.values[entry.key] = { ...entry.values };
                    state.answer = null;
                    choose(operation, false);
                    detail.querySelector('[data-action="send"]').focus();
                } } },
                kit.icon(entry.status === 200 ? 'check' : 'warn'),
                h('span', { class: 'kg-op-name', text: entry.key }),
                h('span', { class: 'kg-muted', text: [entry.status ? String(entry.status) : kit.t('no_answer'), kit.t('duration_ms', kit.number(entry.ms)), kit.ago(entry.at)].join(' · ') })));
            });
            return h('section', { class: 'kg-history', hidden: !items.length }, h('h3', { text: kit.t('recent_calls') }), h('ul', {}, items));
        }

        // ---- loading ----------------------------------------------------------------------------------------------------
        async function load() {
            groups.replaceChildren(kit.skeleton('text', 12));
            detail.replaceChildren(kit.skeleton('row', 3));
            try {
                const [next] = await Promise.all([
                    kit.catalog(),
                    kit.status.enabled === undefined ? kit.refreshStatus() : null,
                    kit.projects().then(list => { projects = list; }, () => { projects = []; })
                ]);
                if (disposed) return;
                catalog = next;
                selected = catalog.operations.find(entry => entry.domain === state.domain && entry.operation === state.operation) || null;
                if (!selected) state.step = layout.dataset.step = 'list';
                paintList();
                drawDetail();
                layout.dataset.ready = 'true';
                groups.querySelector('.kg-op[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
            } catch (error) {
                if (disposed || error.name === 'AbortError') return;
                groups.replaceChildren();
                detail.replaceChildren(kit.failure(error, load));
                layout.dataset.step = 'form';
            }
        }

        // The list keeps the height of the window beside a long form.
        const scroller = host.parentElement;
        sizeWatch = new ResizeObserver(() => host.style.setProperty('--kg-scroll-h', scroller.clientHeight + 'px'));
        sizeWatch.observe(scroller);
        // A changed grant shows at once on the open operation.
        let grants = '';
        offs.push(kit.hub.on('status', status => {
            const next = JSON.stringify([status.enabled, status.configured, status.read_only, status.policy, status.access]);
            if (grants && next !== grants && selected) drawDetail();
            grants = next;
        }));
        load();

        return {
            search() {
                search.focus();
                search.select();
                return !!search.getClientRects().length;
            },
            dispose() {
                disposed = true;
                sizeWatch.disconnect();
                offs.forEach(off => off());
            }
        };
    }

    window.KagglePages = window.KagglePages || {};
    window.KagglePages.console = { mount };
})();
