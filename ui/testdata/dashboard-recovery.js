async () => {
    const el = id => document.getElementById(id);
    const check = (ok, message) => { if (!ok) throw new Error(message); };
    const reply = (data, status = 200) => ({ ok: status === 200, status, json: async () => data });
    const tick = () => new Promise(resolve => setTimeout(resolve, 0));
    const show = id => document.querySelectorAll('.dash-section').forEach(section => {
        section.hidden = section.id !== 'sec-' + id;
    });
    const notices = [];
    window.showToast = (message, type) => notices.push({ message, type });
    for (const key of ['guardian_level_low', 'guardian_level_medium', 'guardian_level_high',
        'personality_notes_error', 'kg_ip_address', 'kg_operating_system']) {
        check(t('dashboard.' + key) !== 'dashboard.' + key, 'missing translation for ' + key);
    }

    // A forced refresh can fail while a previous answer is still in the section cache.
    const stamp = document.querySelector('[data-section-updated="logs"]');
    const filter = el('log-filter');
    filter.value = 'match';
    stamp.textContent = 'prior';
    window.fetch = async () => reply({}, 503);
    await loadSectionContent('logs', { force: true });
    check(stamp.textContent === 'prior', 'failed refresh changed the timestamp');
    const retryLogs = el('card-logs').querySelector('.dash-error-retry');
    const bounds = retryLogs.getBoundingClientRect();
    check(!filter.getClientRects().length && bounds.width && bounds.left >= 0 && bounds.right <= innerWidth, 'error visibility');
    let logReads = 0;
    window.fetch = async () => { logReads++; return reply({ lines: ['match', 'other'] }); };
    const retrying = CardState.retry('card-logs');
    check(retryLogs.getAttribute('aria-busy') === 'true', 'missing retry feedback');
    await Promise.all([retrying, CardState.retry('card-logs')]);
    check(logReads === 1 && el('log-viewer').textContent === 'match', 'retry must bypass cache exactly once');
    filter.value = 'other';
    filter.dispatchEvent(new Event('input'));
    check(el('log-viewer').textContent === 'other', 'log input lost its listener');

    for (const id of ['audit', 'cronjobs']) {
        show(id === 'audit' ? 'audit' : 'automations');
        const search = el(id + '-search');
        const card = el(id === 'audit' ? 'card-audit-log' : 'card-cronjobs');
        const refresh = el(id + '-refresh');
        search.value = 'needle';
        const requests = [];
        window.fetch = async url => {
            requests.push(url);
            if (requests.length === 1) return reply({}, 503);
            return reply({ entries: [{ summary: 'fresh' }], jobs: [{ id: 'fresh' }], total: 1 });
        };
        refresh.click();
        await tick();
        const retry = card.querySelector('.dash-error-retry');
        check(retry && requests[0].includes('q=needle'), id + ' error with filter');
        check(card.querySelector('.dash-error-desc').textContent === t('dashboard.error_server'), id + ' incorrect HTTP status');
        retry.click();
        await tick();
        check(requests[1] === requests[0], id + ' lost filter on retry: ' + requests.join(', '));
        check(el(id + '-tbody').textContent.includes('fresh'), id + ' lost retry data in state ' + card.dataset.state);
        check(!refresh.disabled && !refresh.hasAttribute('aria-busy') && search.isConnected, id + ' stuck refresh');
        search.value = 'next';
        search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
        check(requests.length === 3 && requests[2].includes('q=next'), id + ' lost search');
        await tick();
    }
    check(auditSourceLabel('future') === 'future' && auditStatusLabel('future') === 'future' &&
        auditTypeLabel('future') === 'future' && cronjobSourceLabel('future') === 'future', 'translation fallback');

    // Keep an append pending while starting a fresh page. The old response ignores the abort on purpose.
    const page = name => reply({ total: 12, entries: Array.from({ length: 10 }, () => ({ mission_name: name })) });
    const more = el('mission-history-more');
    const rows = el('mission-history-tbody');
    window.fetch = async () => reply({}, 503);
    await loadMissionHistory();
    window.fetch = async () => page('first');
    await CardState.retry('card-mission-history');
    check(more.getClientRects().length && rows.rows.length === 10, 'first ten rows must expose More');
    const pending = [];
    window.fetch = url => new Promise(resolve => pending.push({ url, resolve }));
    more.click();
    more.click();
    check(more.disabled && pending.length === 1 && pending[0].url.endsWith('offset=10'), 'duplicate append');
    const reload = loadMissionHistory();
    pending[1].resolve(page('new'));
    await reload;
    pending[0].resolve(page('stale'));
    await tick();
    check(rows.rows.length === 10 && rows.textContent.includes('new') && !more.disabled, 'late append overwrote refresh');
    window.fetch = async () => reply({}, 503);
    await loadMissionHistory(true);
    check(rows.rows.length === 10 && !more.disabled && more.getClientRects().length, 'failed append lost progress');
    window.fetch = async url => {
        check(url.endsWith('offset=10'), 'failed append changed offset');
        return reply({ total: 12, entries: [{ mission_name: '11' }, { mission_name: '12' }] });
    };
    await loadMissionHistory(true);
    check(rows.rows.length === 12 && !more.getClientRects().length, 'last page');

    show('memory');
    const patches = [];
    let releaseSave, releaseRead;
    window.fetch = async (url, opts) => {
        if (url !== '/api/dashboard/notes') return reply({});
        if (opts.method === 'PATCH') {
            patches.push(JSON.parse(opts.body));
            if (patches.length === 1) await new Promise(resolve => { releaseSave = resolve; });
            return reply({ status: 'ok' });
        }
        return reply({ notes: [{ id: 1, title: 'Example', protected: false, keep_forever: false }] });
    };
    await loadSectionMemory({ force: true });
    await tick();
    const flags = () => el('memory-note-protection').querySelectorAll('input');
    const fetchNotes = window.fetch;
    window.fetch = (url, opts) => opts.method === 'PATCH' ? fetchNotes(url, opts) : new Promise(resolve => { releaseRead = resolve; });
    const staleRead = renderManagedNoteProtection();
    flags()[0].click();
    window.fetch = fetchNotes;
    dashboardStream.onmessage({ data: JSON.stringify({ type: 'memory_update', payload: { chat_messages: 81 } }) });
    await renderManagedNoteProtection();
    releaseRead(reply({ notes: [] }));
    await staleRead;
    check(el('memory-kpis').textContent.includes('81') && flags()[0]?.disabled, 'SSE or concurrent read replaced pending flags');
    releaseSave();
    await tick();
    flags()[1].click();
    await tick();
    check(patches.length === 2 && patches[1].protected && patches[1].keep_forever, 'second edit reversed protection');

    show('personality');
    renderCharacterNotes({ narrative_visible: false });
    const toggle = el('character-narrative-toggle');
    for (const fail of [async () => reply({}, 409), async () => { throw new Error('offline'); }]) {
        window.fetch = fail;
        const before = notices.length;
        toggle.click();
        await tick();
        check(!toggle.checked && !toggle.disabled && notices.length === before + 1 &&
            notices.at(-1).message === t('dashboard.personality_notes_error'), 'unconfirmed narrative change');
    }
    window.fetch = async () => reply({ enabled: true, narrative_visible: true });
    toggle.click();
    await tick();
    check(toggle.checked && !toggle.disabled, 'confirmed narrative change');

    show('system');
    window.fetch = async () => reply({}, 503);
    await Promise.all([loadGuardianCard(), loadHelperLLMCard()]);
    for (const id of ['card-guardian', 'card-helper-llm']) {
        check(!el(id).classList.contains('is-hidden') && el(id).querySelector('.dash-error-retry'), id + ' masked a failed read');
    }
    window.fetch = async () => reply({ enabled: false });
    await Promise.all([CardState.retry('card-guardian'), CardState.retry('card-helper-llm')]);
    check(el('card-guardian').classList.contains('is-hidden') &&
        el('helper-llm-status').textContent.includes(t('dashboard.helper_llm_state_disabled')), 'confirmed disabled state');
    window.fetch = async () => reply({ enabled: true, level: 'medium', fail_safe: 'block' });
    await Promise.all([loadGuardianCard(), loadHelperLLMCard()]);
    check(el('guardian-status').textContent.includes(t('dashboard.guardian_level_medium')) &&
        el('helper-llm-status').textContent.includes(t('dashboard.helper_llm_state_enabled')), 'enabled services');
    const gauge = createGauge('cpu-chart', 50);
    CardState.setError('card-system', () => CardState.setLoaded('card-system'));
    await CardState.retry('card-system');
    check(Chart.getChart(el('cpu-chart')) === gauge && gauge.canvas.isConnected, 'gauge detached');
    gauge.destroy();

    show('knowledge');
    localStorage.setItem('aurago.dashboard.kgview.v1', '2d');
    const graph = el('knowledge-graph-visual');
    const nodes = [{ id: 'a', properties: { type: 'A' } }, { id: 'b', properties: { type: 'B' } }];
    const tooltip = buildKnowledgeGraphNodeTooltip({ properties: { ip: '192.0.2.1', os: 'Example' } });
    check(tooltip.includes('IP address') && tooltip.includes('Operating system'), 'translated graph tooltip');
    let releaseSearch, releaseNodes;
    window.fetch = async url => {
        if (url.endsWith('q=old')) return new Promise(resolve => { releaseSearch = resolve; });
        if (url.includes('/search?')) return reply({ nodes: [{ id: 'current' }] });
        if (url.includes('/nodes?')) return new Promise(resolve => { releaseNodes = resolve; });
        if (url.includes('/important?')) return reply(nodes);
        if (url.endsWith('/stats')) return reply({ by_type: { A: 1, B: 1 } });
        return reply([]);
    };
    const old = executeKnowledgeGraphSearch('old');
    await executeKnowledgeGraphSearch('new');
    releaseSearch(reply({ nodes: [{ id: 'stale' }] }));
    await old;
    check(el('knowledge-search-results').textContent.includes('current'), 'late search replaced current results');
    const beforeReload = executeKnowledgeGraphSearch('old');
    KnowledgeGraphState.showAll = true;
    const slow = loadTabKnowledge();
    KnowledgeGraphState.showAll = false;
    await loadTabKnowledge();
    releaseNodes(reply([{ id: 'stale' }]));
    await slow;
    releaseSearch(reply({ nodes: [{ id: 'stale' }] }));
    await beforeReload;
    check(!el('knowledge-search-results').textContent.includes('stale'), 'search overwrote section reload');
    check(KnowledgeGraphState.nodes.length === 2, 'late show-all response');
    el('kg-filter-type').value = 'A';
    applyKnowledgeGraphFilters();
    await loadTabKnowledge();
    check(KnowledgeGraphState.nodes.length === 1 && KnowledgeGraphState.nodes[0].id === 'a', 'filter lost on refresh');
    check(graph._forceGraph && graph._kgVisibilityHandler, '2D renderer missing');
    const goodFetch = window.fetch;
    window.fetch = async () => reply({}, 503);
    await loadTabKnowledge();
    check(!graph._forceGraph && !graph._kgVisibilityHandler && !graph._forceGraphResizeObserver && !graph._kgFitTimer, 'orphan graph resources');
    window.fetch = goodFetch;
    await CardState.retry('card-knowledge-graph-visual');
    el('knowledge-search-input').value = 'new';
    el('knowledge-search-button').click();
    await tick();
    check(graph._forceGraph && el('knowledge-search-results').textContent.includes('current'), 'knowledge retry lost controls');
    destroyKnowledgeGraphVisual(graph);
}
