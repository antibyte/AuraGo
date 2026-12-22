// KaggleSubmit: the submission dialog of a competition. A file goes in two jobs (upload, then submission),
// a notebook version in one. Nothing is ever sent a second time on its own: every request follows a click.
(function () {
    'use strict';

    const FINAL = ['completed', 'failed', 'unknown', 'cancelled', 'resolved_unknown'];
    const SUGGESTED = /\.(csv|zip|parquet)$/i;
    const RULES = /must accept this competition'?s rules/i;
    const POLL = 4000;

    const needsRules = message => RULES.test(String(message || ''));
    const rulesUrl = slug => 'https://www.kaggle.com/competitions/' + encodeURIComponent(slug) + '/rules';

    // A boxed hint with its way out, used by the dialog and by the pages that lead to it.
    function callout(kit, tone, title, text, ...actions) {
        const h = kit.h;
        const row = actions.filter(Boolean);
        return h('div', { class: 'kg-callout', data: { tone } },
            kit.icon(tone === 'bad' || tone === 'warn' ? 'warn' : tone === 'ok' ? 'check' : 'info'),
            h('div', {}, h('b', { text: title }), text ? h('p', { text }) : null, row.length ? h('div', { class: 'kg-actions' }, row) : null));
    }

    // The rules can only be accepted on Kaggle's own page.
    const joinCallout = (kit, slug) => callout(kit, 'warn', kit.t('join_title'), kit.t('join_text'),
        kit.link({ key: 'join_on_kaggle', href: rulesUrl(slug), icon: 'out', action: 'join' }));

    // Resolves with the finished job, or with null when the dialog was closed first.
    function settled(kit, job, signal) {
        return new Promise(resolve => {
            const offs = [];
            let timer = null;
            let done = false;
            const finish = value => {
                if (done) return;
                done = true;
                clearInterval(timer);
                offs.forEach(off => off());
                signal.removeEventListener('abort', stop);
                resolve(value);
            };
            const stop = () => finish(null);
            const look = next => { if (next && next.id === job.id && FINAL.includes(next.status)) finish(next); };
            offs.push(kit.hub.on('job', look));
            offs.push(kit.hub.on('jobs', rows => look(rows.find(row => row.id === job.id))));
            signal.addEventListener('abort', stop);
            // Without the live stream nothing arrives by itself.
            timer = setInterval(() => { if (!kit.hub.live) kit.hub.load().catch(() => {}); }, POLL);
            look(kit.hub.job(job.id) || job);
        });
    }

    // A request whose answer got lost may have reached Kaggle.
    async function send(kit, operation, parameters, extra) {
        try {
            const answer = await kit.op('competitions', operation, parameters, extra);
            return { job: answer.job };
        } catch (error) {
            if (error.name === 'AbortError') throw error;
            return { error, uncertain: !error.unsent && (!error.status || error.status >= 500) };
        }
    }

    function open(kit, options = {}) {
        const h = kit.h;
        const controller = new AbortController();
        const state = {
            slug: options.competition || '',
            item: options.item || null,
            limits: null,
            way: options.notebook ? 'notebook' : 'file',
            kernels: null,
            sent: false,
            locked: false,
            step: ''
        };
        let button = null;
        let loading = 0;
        let kernelLoading = 0;

        const grant = kit.can('submit', 'create_submission');

        // ---- fields ---------------------------------------------------------------------------------------------------
        const competition = state.slug ? null : h('select', { data: { field: 'competition' } });
        const competitionField = competition ? kit.field({ label: kit.t('competition'), control: competition, required: true }) : null;
        const notice = h('div', { class: 'kg-submit-notice' });
        const ways = h('div', { class: 'kg-segments is-wide', role: 'group', 'aria-label': kit.t('submit_way') }, ['file', 'notebook'].map(way => h('button', {
            type: 'button', data: { way }, on: { click: () => chooseWay(way) }
        }, kit.icon(way === 'file' ? 'file' : 'notebooks'), kit.t('submit_way_' + way))));
        const wayHint = h('p', { class: 'kg-field-hint' });

        const project = h('select', { data: { field: 'project' } });
        const file = h('select', { data: { field: 'file' } });
        const projectField = kit.field({ label: kit.t('project'), control: project, required: true });
        const fileField = kit.field({ label: kit.t('file'), control: file, required: true });
        const filePane = h('div', { class: 'kg-submit-pane' }, projectField, fileField);

        const notebook = h('select', { data: { field: 'notebook' } });
        const version = h('input', { type: 'number', min: '1', step: '1', inputmode: 'numeric', data: { field: 'version' } });
        const outputs = h('datalist', { id: 'kg-submit-outputs' });
        const output = h('input', { type: 'text', list: 'kg-submit-outputs', autocomplete: 'off', spellcheck: 'false', data: { field: 'output' } });
        output.value = 'submission.csv';
        const notebookField = kit.field({ label: kit.t('notebook'), control: notebook, required: true });
        const notebookPane = h('div', { class: 'kg-submit-pane' },
            notebookField,
            kit.field({ label: kit.t('version'), control: version, required: true }),
            kit.field({ label: kit.t('submit_output'), control: output, required: true, hint: kit.t('submit_output_hint') }),
            outputs);

        const description = h('textarea', { rows: '2', maxlength: '500', data: { field: 'description' } });
        const limits = h('p', { class: 'kg-limits kg-submit-limits' });
        const check = h('input', { type: 'checkbox', data: { field: 'confirm' } });
        const confirm = h('label', { class: 'kg-check' }, check, h('span', { text: kit.t('submit_confirm') }));
        const form = h('div', { class: 'kg-submit-form' },
            competitionField, ways, wayHint, filePane, notebookPane,
            kit.field({ label: kit.t('description'), control: description }),
            limits, confirm);
        const progress = h('div', { class: 'kg-submit-progress', hidden: true });
        const content = [notice, form, progress];

        // ---- validity -------------------------------------------------------------------------------------------------
        function missing() {
            if (grant) return grant;
            if (state.locked) return kit.t('submit_unknown_short');
            if (!state.slug) return kit.t('submit_choose_competition');
            if (state.item?.userHasEntered === false) return kit.t('join_first');
            if (state.item?.submissionsDisabled) return kit.t('submit_disabled');
            if (state.limits && Number(state.limits.numAllowedNow) === 0) return kit.t('submit_none_left');
            if (state.way === 'file' && !(project.value && file.value)) return kit.t('submit_choose_file');
            if (state.way === 'notebook' && !(notebook.value && Number(version.value) >= 1 && output.value.trim())) return kit.t('submit_choose_notebook');
            return check.checked ? '' : kit.t('submit_confirm_first');
        }
        function validate() {
            if (button) kit.block(button, missing());
        }

        // ---- notices --------------------------------------------------------------------------------------------------
        function paintNotice() {
            const rows = [];
            if (grant) rows.push(callout(kit, 'warn', kit.t('submit_blocked'), grant, kit.link({ key: 'open_settings', href: '/config#kaggle', icon: 'settings', action: 'open_settings' })));
            if (state.item?.userHasEntered === false) rows.push(joinCallout(kit, state.slug));
            notice.replaceChildren(...rows);
        }

        function paintLimits() {
            const allowed = Number(state.limits?.numAllowedNow);
            const used = Number(state.limits?.numToday);
            if (!Number.isFinite(allowed)) {
                limits.textContent = '';
                return;
            }
            const total = Number(state.item?.maxDailySubmissions) || (Number.isFinite(used) ? used + allowed : 0);
            limits.replaceChildren(kit.icon('cloud'), total ? kit.t('submit_left_of', kit.number(allowed), kit.number(total)) : kit.t('submit_left', kit.number(allowed)));
        }

        // ---- ways -----------------------------------------------------------------------------------------------------
        function chooseWay(way) {
            const notebooksOnly = !!state.item?.isKernelsSubmissionsOnly;
            state.way = notebooksOnly ? 'notebook' : way;
            for (const entry of ways.children) {
                entry.setAttribute('aria-pressed', String(entry.dataset.way === state.way));
                const off = notebooksOnly && entry.dataset.way === 'file';
                entry.disabled = off;
                entry.title = off ? kit.t('kernels_only') : '';
            }
            wayHint.textContent = notebooksOnly ? kit.t('kernels_only') : '';
            wayHint.hidden = !notebooksOnly;
            filePane.hidden = state.way !== 'file';
            notebookPane.hidden = state.way !== 'notebook';
            if (state.way === 'notebook' && state.kernels === null) loadKernels();
            validate();
        }

        const option = (value, text) => h('option', { value, text });
        function placeholder(select, key) {
            select.replaceChildren(option('', kit.t(key)));
            select.disabled = true;
        }

        // ---- loading --------------------------------------------------------------------------------------------------
        async function loadFiles() {
            const id = project.value;
            placeholder(file, 'loading');
            validate();
            if (!id) {
                placeholder(file, 'submit_choose_project_first');
                return;
            }
            try {
                const rows = await kit.api('/projects/' + encodeURIComponent(id) + '/files');
                if (controller.signal.aborted || project.value !== id) return;
                const entry = row => option(row.name, row.name + ' (' + kit.bytes(row.size) + ')');
                const first = (rows || []).filter(row => SUGGESTED.test(row.name));
                const rest = (rows || []).filter(row => !SUGGESTED.test(row.name));
                if (!first.length && !rest.length) {
                    placeholder(file, 'no_project_files');
                    return;
                }
                file.replaceChildren(option('', kit.t('submit_choose_file')),
                    ...(first.length ? [h('optgroup', { label: kit.t('submit_suggested') }, first.map(entry))] : []),
                    ...(rest.length ? [h('optgroup', { label: kit.t('submit_other_files') }, rest.map(entry))] : []));
                file.disabled = false;
                if (options.file && id === options.project) file.value = options.file;
                else if (first.length === 1) file.value = first[0].name;
                fileField.setError('');
            } catch (error) {
                if (controller.signal.aborted || error.name === 'AbortError') return;
                placeholder(file, 'load_failed');
                fileField.setError(error.message);
            }
            validate();
        }

        async function loadProjects() {
            placeholder(project, 'loading');
            placeholder(file, 'submit_choose_project_first');
            try {
                const rows = await kit.projects(true);
                if (controller.signal.aborted) return;
                if (!rows.length) {
                    placeholder(project, 'no_projects');
                    return;
                }
                project.replaceChildren(option('', kit.t('submit_choose_project')), ...rows.map(row => option(row.id, row.title)));
                project.disabled = false;
                if (rows.some(row => row.id === options.project)) project.value = options.project;
                else if (rows.length === 1) project.value = rows[0].id;
                if (project.value) await loadFiles();
            } catch (error) {
                if (controller.signal.aborted || error.name === 'AbortError') return;
                placeholder(project, 'load_failed');
                projectField.setError(error.message);
            }
            validate();
        }

        async function loadCompetitions() {
            placeholder(competition, 'loading');
            try {
                const data = await kit.op('competitions', 'list_competitions', { group: 'COMPETITION_LIST_TAB_ENTERED' });
                if (controller.signal.aborted) return;
                const rows = data?.competitions || data?.items || [];
                if (!rows.length) {
                    placeholder(competition, 'submit_no_competitions');
                    return;
                }
                competition.replaceChildren(option('', kit.t('submit_choose_competition')), ...rows.map(row => {
                    const ended = kit.time(row.deadline) !== null && kit.time(row.deadline) < Date.now();
                    return option(kit.ref(row), ended ? row.title + ' (' + kit.t('ended') + ')' : row.title);
                }));
                competition.disabled = false;
                competition.addEventListener('change', () => {
                    state.slug = competition.value;
                    state.item = rows.find(row => kit.ref(row) === state.slug) || null;
                    state.kernels = null;
                    loadCompetition();
                });
            } catch (error) {
                if (controller.signal.aborted || error.name === 'AbortError') return;
                placeholder(competition, 'load_failed');
                competitionField.setError(error.message);
            }
        }

        // Details and limits of the chosen competition. A failure here does not stop the form: Kaggle decides.
        async function loadCompetition() {
            const current = ++loading;
            state.limits = null;
            paintLimits();
            const slug = state.slug;
            if (slug) {
                const asked = [
                    state.item ? Promise.resolve(state.item) : kit.op('competitions', 'get_competition', { competitionName: slug }),
                    kit.op('competitions', 'get_submission_limits', { competitionName: slug })
                ];
                const [item, limit] = await Promise.allSettled(asked);
                if (controller.signal.aborted || current !== loading) return;
                if (item.status === 'fulfilled') state.item = item.value;
                if (limit.status === 'fulfilled') state.limits = limit.value;
                else if (needsRules(limit.reason?.message)) state.item = { ...state.item, userHasEntered: false };
            }
            paintNotice();
            paintLimits();
            chooseWay(state.way);
        }

        async function listKernels(extra) {
            const data = await kit.op('notebooks', 'list_kernels', { group: 'PROFILE', ...extra, pageSize: 50 });
            return data?.kernels || data?.items || [];
        }

        // Notebooks of this competition come first; a notebook outside it can still be chosen.
        async function loadKernels() {
            const current = ++kernelLoading;
            state.kernels = [];
            placeholder(notebook, 'loading');
            if (!state.slug) {
                state.kernels = null;
                placeholder(notebook, 'submit_choose_competition');
                return;
            }
            try {
                const [near, all] = await Promise.all([listKernels({ competition: state.slug }), listKernels({})]);
                if (controller.signal.aborted || current !== kernelLoading) return;
                const seen = new Set(near.map(row => kit.ref(row)));
                const other = all.filter(row => !seen.has(kit.ref(row)));
                state.kernels = near.concat(other);
                const given = kit.ref(options.notebook?.ref || options.notebook || '');
                if (given && !state.kernels.some(row => kit.ref(row) === given)) state.kernels.unshift({ ref: given, title: given });
                if (!state.kernels.length) {
                    placeholder(notebook, 'submit_no_notebooks');
                    return;
                }
                const entry = row => option(kit.ref(row), row.title || kit.ref(row));
                notebook.replaceChildren(option('', kit.t('submit_choose_notebook')), ...state.kernels.map(entry));
                notebook.disabled = false;
                if (given) notebook.value = given;
                else if (near.length) notebook.value = kit.ref(near[0]);
                if (notebook.value) await loadVersion();
            } catch (error) {
                if (controller.signal.aborted || error.name === 'AbortError') return;
                state.kernels = null;
                placeholder(notebook, 'load_failed');
                notebookField.setError(error.message);
            }
            validate();
        }

        async function loadVersion() {
            const ref = notebook.value;
            const [userName, kernelSlug] = ref.split('/');
            version.value = '';
            outputs.replaceChildren();
            validate();
            if (!ref) return;
            const known = state.kernels.find(row => kit.ref(row) === ref);
            const [meta, files] = await Promise.allSettled([
                known?.currentVersionNumber ? Promise.resolve({ metadata: known }) : kit.op('notebooks', 'get_kernel', { userName, kernelSlug }),
                kit.op('notebooks', 'list_kernel_session_output', { userName, kernelSlug })
            ]);
            if (controller.signal.aborted || notebook.value !== ref) return;
            if (meta.status === 'fulfilled') version.value = String(options.notebook?.version || meta.value?.metadata?.currentVersionNumber || '');
            if (files.status === 'fulfilled') {
                const names = (files.value?.files || []).map(row => row.fileName).filter(Boolean);
                outputs.replaceChildren(...names.map(name => h('option', { value: name })));
                const first = names.find(name => SUGGESTED.test(name));
                if (first && !names.includes(output.value)) output.value = first;
            }
            validate();
        }

        // ---- sending --------------------------------------------------------------------------------------------------
        function steps(names) {
            const rows = names.map((key, index) => h('li', { data: { step: key } },
                h('span', { class: 'kg-step-mark', 'aria-hidden': 'true', text: String(index + 1) }),
                h('div', {}, h('b', { text: kit.t('submit_step_' + key) }), h('small'))));
            const list = h('ol', { class: 'kg-submit-steps' }, rows);
            const hint = h('p', { class: 'kg-field-hint' });
            const result = h('div', { role: 'status' });
            progress.replaceChildren(list, hint, result);
            progress.hidden = false;
            form.hidden = true;
            notice.hidden = true;
            nameCancel('close');
            const set = (key, status, text) => {
                const row = list.querySelector('[data-step="' + key + '"]');
                row.dataset.state = status;
                row.querySelector('small').textContent = text;
                if (status === 'run') state.step = key;
                kit.announce(kit.t('submit_step_' + key) + ': ' + text);
            };
            for (const key of names) set(key, 'wait', kit.t('submit_waiting'));
            return { set, hint: text => { hint.textContent = text; }, result };
        }

        // While jobs run, leaving the dialog is closing it: what was sent cannot be taken back.
        function nameCancel(key) {
            button.closest('dialog').querySelector('[data-action="dialog_cancel"] .kg-btn-label').textContent = kit.t(key);
        }

        function reopenForm() {
            state.step = '';
            state.sent = false;
            nameCancel('cancel');
            progress.hidden = true;
            form.hidden = false;
            notice.hidden = false;
            check.checked = false;
        }

        // Turns a finished (or lost) step into what the user reads. Returns true when the step succeeded.
        function judge(view, key, answer, job) {
            if (job && job.status === 'completed') {
                view.set(key, 'done', kit.t('submit_done'));
                return true;
            }
            const unknown = answer.uncertain || job?.status === 'unknown';
            const message = job?.error || answer.error?.message || kit.t('state_cancelled');
            view.set(key, unknown ? 'unknown' : 'fail', unknown ? kit.t('state_unknown') : kit.t('state_failed'));
            view.hint('');
            if (unknown) {
                state.locked = true;
                view.result.replaceChildren(callout(kit, 'warn', kit.t('submit_unknown_' + key), kit.t('submit_unknown_text'),
                    kit.button({ key: 'submit_open_jobs', icon: 'jobs', action: 'open_jobs', onClick: () => {
                        button.closest('dialog').querySelector('[data-action="dialog_cancel"]').click();
                        return kit.go({ page: 'jobs' });
                    } })));
                // The dialog stays open with this state and nothing left to send; the throw keeps it from closing.
                validate();
                button.hidden = true;
                throw Object.assign(new Error(kit.t('submit_unknown_short')), { quiet: true });
            }
            reopenForm();
            if (needsRules(message)) {
                state.item = { ...state.item, userHasEntered: false };
                paintNotice();
            }
            validate();
            // Missing rules are told by the notice, in the user's language and with the way out.
            throw Object.assign(new Error(message), { quiet: needsRules(message) });
        }

        async function finishJob(view, key, answer) {
            // A refused request has no job; judge() throws its reason.
            if (!answer.job) return judge(view, key, answer, null);
            const job = await settled(kit, answer.job, controller.signal);
            if (!job) return null;
            return judge(view, key, answer, job) ? job : null;
        }

        async function submitFile(view) {
            const competitionName = state.slug;
            view.hint(kit.t('submit_close_stops'));
            view.set('upload', 'run', kit.t('submit_uploading', file.value));
            const upload = await send(kit, 'start_submission_upload', { competitionName }, { project_id: project.value, file: file.value });
            if (controller.signal.aborted) return null;
            const uploaded = await finishJob(view, 'upload', upload);
            // Closed between the steps: the upload stays unused, nothing is submitted.
            if (!uploaded || controller.signal.aborted) return null;
            const token = uploaded.result?.upload_ref;
            if (!token) return judge(view, 'upload', { uncertain: true }, null);
            view.hint(kit.t('submit_sending_hint'));
            view.set('send', 'run', kit.t('submit_sending'));
            state.sent = true;
            const created = await send(kit, 'create_submission', { competitionName, blobFileTokens: token, submissionDescription: description.value.trim() });
            return finishJob(view, 'send', created);
        }

        async function submitNotebook(view) {
            const [kernelOwner, kernelSlug] = notebook.value.split('/');
            view.hint(kit.t('submit_sending_hint'));
            view.set('send', 'run', kit.t('submit_sending'));
            state.sent = true;
            const created = await send(kit, 'create_code_submission', {
                competitionName: state.slug,
                kernelOwner,
                kernelSlug,
                kernelVersion: Number(version.value),
                fileName: output.value.trim(),
                submissionDescription: description.value.trim()
            });
            return finishJob(view, 'send', created);
        }

        async function run() {
            const reason = missing();
            if (reason) throw new Error(reason);
            await kit.refreshStatus();
            const refused = kit.can('submit', 'create_submission');
            if (refused) throw new Error(refused);
            const byFile = state.way === 'file';
            const view = steps(byFile ? ['upload', 'send'] : ['send']);
            const job = byFile ? await submitFile(view) : await submitNotebook(view);
            if (!job) return null;
            kit.toast(kit.t('submit_success'), { tone: 'ok' });
            return { submitted: true, competition: state.slug };
        }

        // ---- dialog ---------------------------------------------------------------------------------------------------
        const title = options.title || state.item?.title || kit.titles.get(state.slug);
        const answer = kit.dialog({
            title: title ? kit.t('submit_title', title) : kit.t('submit_result'),
            body: content,
            wide: false,
            submit: { key: 'submit_result', icon: 'cloud', action: 'submit_send', run }
        });
        button = kit.root.querySelector('dialog.kg-dialog[open] [data-action="submit_send"]');
        form.addEventListener('input', validate);
        form.addEventListener('change', validate);
        project.addEventListener('change', loadFiles);
        notebook.addEventListener('change', loadVersion);
        paintNotice();
        chooseWay(state.way);
        loadProjects();
        if (competition) loadCompetitions();
        else loadCompetition();

        return answer.then(value => {
            controller.abort();
            // Closed while the upload ran: say what that means.
            if (!value && state.step === 'upload' && !state.sent && !state.locked && !kit.disposed) kit.toast(kit.t('submit_stopped'), { tone: 'warn' });
            return value;
        });
    }

    window.KaggleSubmit = { open, needsRules, rulesUrl, callout, joinCallout };
})();
