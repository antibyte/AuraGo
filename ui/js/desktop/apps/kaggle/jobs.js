// Jobs: the human title of a job and the one job row used by the jobs page, the start page and the tray.
// Rows are patched in place, never rebuilt, so focus and an open details area survive live updates.
(function () {
    'use strict';

    const CANCELLABLE = ['queued', 'running', 'remote_running'];
    const SWEEPING = ['queued', 'running', 'remote_running', 'cancel_requested'];
    const NOTEBOOK_REF = /^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+$/;

    function kind(job) {
        const operation = String(job.operation || '');
        if (operation.startsWith('download')) return 'download';
        if (operation.includes('upload')) return 'upload';
        if (operation === 'save_kernel') return job.subject && job.subject.run ? 'run' : 'save';
        if (operation.includes('submission') || operation.startsWith('submit')) return 'submission';
        if (operation.includes('cancel')) return 'cancel';
        if (operation.startsWith('batch_schedule') || (job.subject && job.subject.run)) return 'run';
        const verb = operation.split('_')[0];
        return ['create', 'update', 'delete', 'publish'].includes(verb) ? verb : 'other';
    }

    function title(job, kit) {
        const subject = job.subject || {};
        const parts = String(subject.ref || '').split('/');
        const slug = parts.length > 1 ? parts[1] : parts[0];
        const name = kit.titles.get(subject.ref) || slug || subject.title || subject.file || kit.t(job.domain || 'jobs');
        const texts = {
            download: () => kit.t('job_download', name),
            upload: () => kit.t('job_upload', name),
            run: () => kit.t('job_run', name),
            save: () => kit.t('job_save', name),
            submission: () => kit.t('job_submission', name),
            cancel: () => kit.t('job_cancel', name),
            create: () => kit.t('job_create', name),
            update: () => kit.t('job_update', name),
            delete: () => kit.t('job_delete', name),
            publish: () => kit.t('job_publish', name),
            other: () => name
        };
        return texts[kind(job)]();
    }

    // Tone, icon and the state in words.
    function face(job, kit) {
        const type = kind(job);
        const icon = type === 'download' ? 'down' : type === 'upload' ? 'upload' : type === 'delete' ? 'trash' : 'cloud';
        const busy = type === 'download' ? kit.t('job_state_loading') : type === 'upload' ? kit.t('job_state_uploading') : kit.t('state_running');
        const faces = {
            queued: ['info', icon, kit.t('state_queued')],
            running: ['info', icon, busy],
            remote_running: ['info', icon, kit.t('state_running')],
            cancel_requested: ['warn', icon, kit.t('state_cancel_requested')],
            completed: ['ok', 'check', kit.t('job_state_done')],
            failed: ['bad', 'warn', kit.t('job_state_failed')],
            unknown: ['warn', 'warn', kit.t('job_state_unknown')],
            resolved_unknown: ['muted', 'check', kit.t('job_state_cleared')],
            cancelled: ['muted', 'close', kit.t('state_cancelled')]
        };
        const [tone, symbol, word] = faces[job.status] || ['muted', icon, job.status];
        return { tone, symbol, word };
    }

    // The Kaggle page a job works on, '' when the reference does not name one.
    function siteOf(job, kit) {
        const ref = String(job.subject?.ref || '');
        if (job.domain === 'models') return kit.site('models', ref.split('/').slice(0, 2).join('/'));
        return kit.site(job.domain, ref);
    }

    // What a failed or unclear job means for the user, with a way out. The original text stays in the details.
    function explain(job, kit) {
        if (job.status === 'unknown') return { text: kit.t('explain_unknown') };
        if (job.status !== 'failed' || !job.error) return { text: '' };
        const error = String(job.error);
        const ref = String(job.subject?.ref || '');
        const link = (key, href) => (href ? { key, href } : undefined);
        const site = siteOf(job, kit);
        const rulesPage = job.domain === 'competitions' && /^[a-zA-Z0-9_-]+$/.test(ref) ? 'https://www.kaggle.com/competitions/' + ref + '/rules' : '';
        const cases = [
            [/phone/i, 'explain_phone', link('open_account', 'https://www.kaggle.com/settings')],
            [/accept.*rules|rules.*accept/i, 'explain_rules', link('open_rules', rulesPage)],
            [/quota|rate limit|\b429\b/i, 'explain_quota'],
            [/credentials|\b401\b|token is missing/i, 'explain_credentials', link('open_settings', '/config#kaggle')],
            [/transfer limit/i, 'explain_limit', link('open_settings', '/config#kaggle')],
            [/\b404\b|not found|no longer exists/i, 'explain_not_found', link('open_on_kaggle', site)],
            // Kaggle answers 403 for unaccepted rules and for missing access alike.
            [/denied|\b403\b|permission/i, rulesPage ? 'explain_access_competition' : 'explain_access', link(rulesPage ? 'open_rules' : 'open_on_kaggle', rulesPage || site)],
            [/could not be reached/i, 'explain_offline']
        ];
        const found = cases.find(entry => entry[0].test(error));
        if (!found) return { text: error };
        return { text: kit.t(found[1]), action: found[2] };
    }

    function summary(job, kit) {
        if (job.error && (job.status === 'failed' || job.status === 'unknown')) return explain(job, kit).text;
        const type = kind(job);
        const active = kit.hub.isActive(job);
        const parts = [];
        const version = job.result && job.result.versionNumber;
        if (version && (type === 'run' || type === 'save')) parts.push(kit.t('version_n', version));
        if (job.progress > 0) parts.push(active ? kit.t('job_transferred', kit.bytes(job.progress)) : kit.bytes(job.progress));
        const since = kit.time(job.created);
        if (active && job.status !== 'queued' && since !== null) parts.push(kit.t('job_since', kit.duration(Date.now() - since)));
        else parts.push(kit.ago(active ? job.created : job.updated || job.created, 'short'));
        const text = parts.filter(Boolean).join(', ');
        return text.charAt(0).toLocaleUpperCase(kit.lang) + text.slice(1);
    }

    function cancelReason(job, kit) {
        if (job.status !== 'remote_running') return '';
        if (!kit.status.configured) return kit.t('credentials_missing');
        return kit.status.access?.network ? '' : kit.t('allow_internet') + ': ' + kit.t('disabled');
    }

    // A remote run without a session id can only be stopped on Kaggle itself.
    const cancelOnSite = job => job.domain === 'notebooks' && job.status === 'remote_running' && !job.result?.kernelSessionId;

    async function cancel(job, kit) {
        await kit.refreshStatus();
        const reason = cancelReason(job, kit);
        if (reason) throw new Error(reason);
        await kit.api('/jobs/' + encodeURIComponent(job.id) + '/cancel', { method: 'POST', body: {} });
        await kit.hub.load();
    }

    function clearUp(job, kit) {
        const check = kit.h('input', { type: 'checkbox' });
        let button = null;
        const body = [
            kit.h('p', { text: kit.t('resolve_unknown_help') }),
            kit.h('p', { class: 'kg-dialog-detail', text: [job.account, title(job, kit), job.id].filter(Boolean).join(' · ') }),
            kit.h('label', { class: 'kg-check' }, check, kit.h('span', { text: kit.t('resolve_unknown_confirm') }))
        ];
        const result = kit.dialog({
            title: kit.t('resolve_unknown'),
            body,
            submit: {
                key: 'resolve_unknown',
                reason: kit.t('resolve_unknown_confirm'),
                run: async () => {
                    await kit.api('/jobs/' + encodeURIComponent(job.id) + '/resolve-unknown', { method: 'POST', body: { confirmed_inactive: true } });
                    await kit.hub.load();
                    return true;
                }
            }
        });
        button = kit.root.querySelector('dialog.kg-dialog[open] [data-action="dialog_submit"]');
        check.addEventListener('change', () => kit.block(button, check.checked ? '' : kit.t('resolve_unknown_confirm')));
        return result;
    }

    function outputRoute(job, kit) {
        const version = job.result && job.result.versionNumber;
        const ref = kit.ref(job.result);
        if (job.operation !== 'save_kernel' || job.status !== 'completed' || !version || !NOTEBOOK_REF.test(ref)) return null;
        return { page: 'item', domain: 'notebooks', ref, tab: 'output', version };
    }

    // Downloads change nothing on Kaggle. Only these two can be rebuilt from the job's subject without guessing.
    function retryBody(job) {
        const subject = job.subject || {};
        if (job.status !== 'failed' || job.domain !== 'competitions' || !['download_data_files', 'download_leaderboard'].includes(job.operation)) return null;
        if (!subject.ref || !subject.project_id) return null;
        return { parameters: { competitionName: subject.ref }, extra: { project_id: subject.project_id, ...(subject.file ? { file: subject.file } : {}) } };
    }

    // The item page of the job's subject.
    function itemRoute(job) {
        const parts = String(job.subject?.ref || '').split('/');
        if (parts.some(part => !/^[a-zA-Z0-9_.-]+$/.test(part))) return null;
        if (job.domain === 'competitions' && parts.length === 1) return { page: 'item', domain: 'competitions', ref: parts[0] };
        if (!['datasets', 'models', 'notebooks'].includes(job.domain) || parts.length < 2) return null;
        // A deleted resource has no page any more.
        if (kind(job) === 'delete' && job.status === 'completed') return null;
        return { page: 'item', domain: job.domain, ref: parts[0] + '/' + parts[1] };
    }

    function actionSet(job, kit) {
        const list = [];
        if (cancelOnSite(job)) list.push('site');
        else if (CANCELLABLE.includes(job.status)) list.push('cancel');
        if (outputRoute(job, kit)) list.push('output');
        if (kind(job) === 'download' && job.status === 'completed' && job.subject?.project_id) list.push('project');
        if (retryBody(job)) list.push('retry');
        if (job.status === 'unknown' && kit.status.can_resolve_unknown) list.push('resolve');
        if (job.status === 'failed' && explain(job, kit).action) list.push('help');
        return list;
    }

    function actionButton(name, row, kit) {
        if (name === 'site') {
            const ref = kit.ref(row.kgJob.result);
            const href = NOTEBOOK_REF.test(ref) ? 'https://www.kaggle.com/code/' + ref : 'https://www.kaggle.com/code';
            return kit.link({ key: 'cancel_on_site', title: kit.t('cancel_on_site_hint'), href, icon: 'out', action: 'cancel_on_site' });
        }
        if (name === 'help') {
            const action = explain(row.kgJob, kit).action;
            return kit.link({ key: action.key, href: action.href, icon: 'out', action: 'job_help' });
        }
        if (name === 'project') return kit.button({ key: 'open_project', icon: 'projects', size: 'small', action: 'open_project', onClick: () => kit.go({ page: 'projects', project: row.kgJob.subject.project_id }) });
        if (name === 'retry') return kit.button({ key: 'retry', icon: 'refresh', size: 'small', action: 'retry_job', onClick: async () => {
            const body = retryBody(row.kgJob);
            await kit.op(row.kgJob.domain, row.kgJob.operation, body.parameters, body.extra);
            kit.toast(kit.t('job_created'), { tone: 'ok' });
        } });
        if (name === 'output') return kit.button({ key: 'open_output', icon: 'file', size: 'small', action: 'open_output', onClick: () => kit.go(outputRoute(row.kgJob, kit)) });
        if (name === 'resolve') return kit.button({ key: 'resolve_unknown', size: 'small', action: 'resolve_unknown', onClick: () => clearUp(row.kgJob, kit) });
        return kit.button({ key: 'cancel', size: 'small', variant: 'danger', action: 'cancel_job', onClick: () => cancel(row.kgJob, kit) });
    }

    function technical(job, kit) {
        const facts = [['operation', job.domain + '.' + job.operation], ['job_id', job.id], ['job_account', job.account], ['created', kit.date(job.created)]];
        return [
            kit.h('dl', { class: 'kg-facts-list' }, facts.filter(([, value]) => value).map(([key, value]) => [kit.h('dt', { text: kit.t(key) }), kit.h('dd', { text: value })])),
            job.error ? kit.h('p', { class: 'kg-job-error', text: job.error }) : null,
            job.result ? kit.h('pre', { class: 'kg-raw', text: JSON.stringify(job.result, null, 2) }) : null
        ].filter(Boolean);
    }

    function patchFull(row, job, kit) {
        const actions = row.querySelector('.kg-job-actions');
        const names = actionSet(job, kit);
        if (actions.dataset.set !== names.join(' ')) {
            const focused = actions.contains(document.activeElement);
            const toggle = actions.querySelector('[data-action="job_details"]');
            for (const child of [...actions.children]) if (child !== toggle) child.remove();
            actions.prepend(...names.map(name => actionButton(name, row, kit)));
            actions.dataset.set = names.join(' ');
            if (focused) toggle.focus({ preventScroll: true });
        }
        const stop = actions.querySelector('[data-action="cancel_job"]');
        if (stop) kit.block(stop, cancelReason(job, kit));
        const again = actions.querySelector('[data-action="retry_job"]');
        if (again) kit.block(again, kit.can('download', job.operation));
        const area = row.querySelector('.kg-job-tech');
        if (!area.hidden) area.querySelector('.kg-job-data').replaceChildren(...technical(job, kit));
    }

    function patch(row, job) {
        const kit = row.kgKit;
        const look = face(job, kit);
        row.kgJob = job;
        const set = (element, text) => { if (element.textContent !== text) element.textContent = text; };
        row.dataset.status = job.status;
        row.dataset.tone = look.tone;
        const tile = row.querySelector('.kg-job-ico');
        if (tile.dataset.icon !== look.symbol) {
            tile.dataset.icon = look.symbol;
            tile.replaceChildren(kit.icon(look.symbol));
        }
        const heading = row.querySelector('.kg-job-title');
        set(heading.firstElementChild || heading, title(job, kit));
        heading.title = title(job, kit);
        set(row.querySelector('.kg-state'), look.word);
        set(row.querySelector('.kg-job-sub'), summary(job, kit));
        row.querySelector('.kg-meter').hidden = !SWEEPING.includes(job.status);
        if (!row.hasAttribute('data-compact')) patchFull(row, job, kit);
        return row;
    }

    function row(job, kit, { compact } = {}) {
        const h = kit.h;
        const element = h('div', { class: 'kg-job', data: { job: job.id }, 'data-compact': compact ? true : null },
            h('span', { class: 'kg-job-ico' }),
            h('b', { class: 'kg-job-title' }),
            h('span', { class: 'kg-state' }),
            h('small', { class: 'kg-job-sub' }),
            h('div', { class: 'kg-meter is-running', 'aria-hidden': 'true' }, h('i')));
        element.kgKit = kit;
        if (!compact) {
            const route = itemRoute(job);
            if (route) element.querySelector('.kg-job-title').append(h('button', { type: 'button', class: 'kg-job-open', data: { action: 'open_item' }, on: { click: () => kit.go(route) } }));
            const area = h('div', { class: 'kg-job-tech', hidden: true },
                h('div', { class: 'kg-job-data' }),
                kit.button({ key: 'copy_details', icon: 'copy', size: 'small', variant: 'quiet', action: 'copy_job', onClick: event => kit.copy(JSON.stringify(element.kgJob, null, 2), event.currentTarget) }));
            const toggle = kit.button({ key: 'details', size: 'small', variant: 'quiet', action: 'job_details', onClick: () => {
                area.hidden = !area.hidden;
                toggle.setAttribute('aria-expanded', String(!area.hidden));
                if (!area.hidden) area.querySelector('.kg-job-data').replaceChildren(...technical(element.kgJob, kit));
            } });
            toggle.setAttribute('aria-expanded', 'false');
            element.append(h('div', { class: 'kg-job-actions' }, toggle), area);
        }
        return patch(element, job);
    }

    window.KaggleJobs = { title, row, patch, kind, explain };
})();
