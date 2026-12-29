(function () {
    'use strict';
    let generation = 0;
    let controller = null;
    let timer = null;
    let active = null;
    let posting = false;
    let loading = false;
    let targetsReady = false;
    const targetInventories = new WeakMap();
    const el = id => document.getElementById('selftest-' + id);
    const text = (id, value) => { const node = el(id); if (node) node.textContent = value; };
    const tr = key => t('dashboard.selftest_' + key);
    function stopPolling() { clearTimeout(timer); timer = null; }
    async function request(path, options = {}) {
        const response = await fetch('/api/self-tests' + path, { credentials: 'same-origin', signal: controller && controller.signal, ...options });
        if (!response.ok) throw new Error(String(response.status));
        return response.json();
    }
    function controls() {
        if (el('start')) el('start').disabled = loading || posting || !!(active && active.status === 'running') || selectedTargetUnavailable();
        if (el('stop')) el('stop').disabled = !(active && active.status === 'running');
        el('history').disabled = loading || posting || active?.status === 'running';
    }
    function selectedTargetUnavailable() {
        const select = el('target');
        if (!targetsReady || !select || select.selectedIndex === -1) return true;
        const option = [...select.options].find(item => item.value === select.value);
        return !option || option.disabled;
    }
    function targetLabel(name) {
        if (typeof name !== 'string' || !name.startsWith('integration:')) return name;
        const key = 'config.section.' + name.slice('integration:'.length).replace(/-/g, '_') + '.label';
        const label = typeof window.t === 'function' ? window.t(key) : key;
        return typeof label === 'string' && label && label !== key ? label : name;
    }
    function targetOptionLabel(item) {
        const label = targetLabel(item.name);
        if (item.kind === 'native') return label + ' (' + tr('target_kind_tool') + ')';
        if (item.kind === 'integration') return label + ' (' + tr('target_kind_integration') + ')';
        return label;
    }
    function targetUnavailableReason(item) {
        const keys = {
            missing_node_secret: 'evomap_node_secret_missing',
            agent_skill_manager_unavailable: 'agent_skill_manager_unavailable',
            denied: 'target_permission_denied',
            needs_setup: 'target_setup_unavailable'
        };
        if (item.status === 'admin_only') {
            return tr(item.kind === 'integration' ? 'target_probe_unavailable' : 'target_admin_only');
        }
        const key = Object.prototype.hasOwnProperty.call(keys, item.status) ? keys[item.status] : 'target_setup_unavailable';
        return tr(key);
    }
    function updateTargets(inventory) {
        const select = el('target');
        const enabled = [...new Map((inventory || []).filter(item => item && item.enabled && typeof item.name === 'string' && item.name)
            .map(item => [item.name, item])).values()].sort((a, b) => a.name.localeCompare(b.name));
        const locale = document.documentElement?.lang || '';
        const signature = JSON.stringify([locale, enabled.map(item => [item.name, item.kind, item.callable === false, item.status])]);
        if (targetInventories.get(select) === signature) return;
        const previous = select.value;
        const unavailable = [];
        select.replaceChildren(new Option(tr('all'), ''));
        for (const item of enabled) {
            const blocked = item.callable === false;
            const option = new Option(targetOptionLabel(item) + (blocked ? ' — ' + tr('target_unavailable') : ''), item.name);
            option.disabled = blocked;
            select.add(option);
            if (blocked) unavailable.push(item);
        }
        // Losing a selected target must never expand a request to all capabilities.
        if (previous && !enabled.some(item => item.name === previous)) {
            const missing = new Option(targetLabel(previous) + ' — ' + tr('target_unavailable'), previous);
            missing.disabled = true;
            select.add(missing);
        }
        select.value = previous;
        el('prerequisite-list').replaceChildren(...unavailable.map(item => {
            const row = document.createElement('li');
            row.textContent = targetOptionLabel(item) + ': ' + targetUnavailableReason(item);
            return row;
        }));
        const hasUnavailable = unavailable.length > 0;
        el('prerequisites-hint').hidden = !hasUnavailable;
        if (hasUnavailable) select.setAttribute('aria-describedby', 'selftest-prerequisites-hint');
        else select.removeAttribute('aria-describedby');
        el('prerequisites').hidden = !hasUnavailable;
        if (hasUnavailable) {
            const summary = tr('prerequisites_summary') + ' (' + new Intl.NumberFormat(locale || undefined).format(unavailable.length) + ')';
            if (el('prerequisites-summary').textContent !== summary) text('prerequisites-summary', summary);
        }
        targetInventories.set(select, signature);
    }
    function historyOption(run) {
        const name = run.request?.targets?.map(targetLabel).join(', ') || tr('all');
        return new Option(new Date(run.started).toLocaleString(document.documentElement?.lang || undefined) + ' · ' + name, run.id);
    }
    function caseGroup(verdict) {
        if (verdict === 'PENDING' || verdict === 'RUNNING') return 'open';
        if (verdict === 'PASS') return 'passed';
        if (verdict === 'FAIL') return 'errors';
        if (verdict === 'NOT_COVERED') return 'uncovered';
        if (verdict?.startsWith('BLOCKED_')) return 'blocked';
        if (verdict?.startsWith('SKIPPED_')) return 'skipped';
        return 'unconfirmed';
    }
    function show(run) {
        active = run;
        const summary = run.summary || {};
        const cases = run.cases || [];
        const targets = run.request?.targets || [];
        const counts = { passed: 0, errors: 0, blocked: 0, skipped: 0, uncovered: 0, unconfirmed: 0, open: 0 };
        for (const item of cases) counts[caseGroup(item.verdict)]++;
        const history = el('history');
        if (![...history.options].some(o => o.value === run.id)) history.add(historyOption(run));
        history.value = run.id;
        el('reports').hidden = history.options.length < 2;
        const progress = el('progress');
        progress.hidden = !cases.length;
        progress.max = cases.length || 1;
        progress.value = cases.length - counts.open;
        text('status', tr('status_' + (run.status === 'storage_error' ? 'error' : run.status)));
        text('summary', [
            targets.map(targetLabel).join(', ') || tr('all'),
            tr('progress') + ' ' + progress.value + ' / ' + cases.length,
            tr('tool') + ' ' + (summary.executed_tools || 0) + ' / ' + (summary.enabled_tools || 0),
            tr('connections') + ' ' + (summary.executed_integrations || 0) + ' / ' + (summary.enabled_integrations || 0),
            tr('tokens') + ' ' + (summary.tokens || 0)
        ].join(' · '));
        text('counts', Object.entries(counts).map(([key, count]) => tr(key) + ' ' + count).join(' · '));
        const table = el('rows');
        if (table) {
            table.replaceChildren();
            const rank = item => {
                const other = targets.length && !targets.includes(item.tool);
                if (other) return 4;
                if (item.verdict === 'RUNNING') return 0;
                if (item.verdict === 'FAIL') return 1;
                return ['skipped', 'uncovered', 'open'].includes(caseGroup(item.verdict)) ? 3 : 2;
            };
            for (const item of [...cases].sort((a, b) => rank(a) - rank(b))) {
                const row = document.createElement('tr');
                for (const value of [item.template_id, targetLabel(item.tool), item.verdict, item.code || item.cleanup]) {
                    const cell = document.createElement('td'); cell.textContent = value || ''; row.appendChild(cell);
                }
                table.appendChild(row);
            }
        }
        for (const [id, file] of [['report', 'report.md'], ['results', 'results.json']]) {
            const link = el(id);
            if (link) { link.hidden = !/^[a-f0-9]{32}$/.test(run.id || ''); if (!link.hidden) link.href = '/api/self-tests/' + run.id + '/' + file; }
        }
        controls();
    }
    function poll(epoch) {
        stopPolling();
        const section = document.getElementById('sec-tools');
        if (!active || active.status !== 'running' || document.hidden || !section || section.hidden) return;
        const id = active.id;
        timer = setTimeout(async () => {
            if (document.hidden || section.hidden || epoch !== generation) return;
            try {
                const run = await request('/' + id);
                if (epoch !== generation || !active || active.id !== id) return;
                show(run); poll(epoch);
            } catch (error) { if (epoch === generation && error.name !== 'AbortError') text('status', tr('failed')); }
        }, 2000);
    }
    async function load(selectedID) {
        if (posting) return;
        if (!el('status')) return;
        const epoch = ++generation;
        if (controller) controller.abort();
        controller = new AbortController(); stopPolling();
        targetsReady = false; loading = true; controls();
        text('status', tr('loading'));
        try {
            const [catalog, history] = await Promise.allSettled([request('/catalog'), request('')]);
            if (epoch !== generation) return;
            const inventory = catalog.value?.inventory;
            if (Array.isArray(inventory)) {
                updateTargets(inventory);
                targetsReady = true;
            }
            el('catalog-error').hidden = targetsReady;
            el('target').disabled = !targetsReady;
            if (!Array.isArray(history.value?.runs)) {
                el('history').value = active?.id || '';
                text('status', tr('history_failed'));
                poll(epoch);
                return;
            }
            const runs = history.value.runs;
            const run = runs.find(item => item.status === 'running') || runs.find(item => item.id === selectedID) || runs[0];
            const full = run && await request('/' + run.id);
            if (epoch !== generation) return;
            el('history').replaceChildren(...runs.map(historyOption));
            if (full) { show(full); poll(epoch); }
            else {
                active = null;
                text('status', tr('empty'));
                for (const key of ['summary', 'counts']) text(key, '');
                for (const key of ['reports', 'progress', 'report', 'results']) el(key).hidden = true;
                el('rows').replaceChildren();
            }
        } catch (error) {
            if (epoch !== generation || error.name === 'AbortError') return;
            el('history').value = active?.id || '';
            text('status', tr('failed'));
            poll(epoch);
        } finally {
            if (epoch === generation) { loading = false; controls(); }
        }
    }
    async function start() {
        if (loading || posting || active?.status === 'running' || selectedTargetUnavailable()) return;
        posting = true; controls(); stopPolling();
        const epoch = generation;
        const target = el('target').value;
        try {
            const body = { profile: el('profile').value, targets: target ? [target] : [] };
            if (body.profile === 'targeted') { body.bindings = JSON.parse(el('bindings').value); if (!Array.isArray(body.bindings) || !body.bindings.length) throw new Error('bindings'); }
            const run = await request('', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
            if (epoch !== generation) return;
            show(run); poll(epoch);
        } catch (error) { if (epoch === generation && error.name !== 'AbortError') text('status', tr('failed')); }
        finally { posting = false; controls(); }
    }
    async function cancel() {
        if (!active) return;
        const id = active.id; const epoch = generation;
        try { await request('/' + id + '/cancel', { method: 'POST' }); if (epoch === generation) { text('status', tr('status_cancelled')); await load(); } }
        catch (error) { if (epoch === generation && error.name !== 'AbortError') text('status', tr('failed')); }
    }
    document.addEventListener('click', event => {
        const button = event.target && event.target.closest && event.target.closest('[data-selftest-action]'); if (!button) return;
        const actions = { start, stop: cancel, refresh: load }; const action = actions[button.dataset.selftestAction]; if (action) void action();
    });
    document.addEventListener('change', event => {
        if (event.target.id === 'selftest-profile') el('bindings-panel').hidden = event.target.value !== 'targeted';
        if (event.target.id === 'selftest-target') controls();
        if (event.target.id === 'selftest-history') void load(event.target.value);
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden) stopPolling(); else poll(generation); });
    window.addEventListener('pagehide', () => { ++generation; loading = false; controls(); stopPolling(); if (controller) controller.abort(); });
    window.AuraSelfTests = Object.freeze({ load });
})();
