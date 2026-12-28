// cfg/rules.js — task rule editor

let rulesState = {
    rules: [],
    selected: null,
    current: null,
    loadSequence: 0,
    selectionSequence: 0,
    candidates: {
        tools: [],
        workflows: []
    }
};

function rulesText(key, fallback, vars) {
    const value = t(key, vars || {});
    return value === key ? fallback : value;
}

function rulesEscape(value) {
    if (typeof esc === 'function') return esc(value == null ? '' : String(value));
    return String(value == null ? '' : value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function rulesToCSV(values) {
    return Array.isArray(values) ? values.join(', ') : '';
}

function rulesFromCSV(value) {
    return String(value || '')
        .split(',')
        .map(v => v.trim())
        .filter(Boolean);
}

function rulesWorkflowFallbackCandidates() {
    return [
        'homepage', 'website', 'landing_page', 'web_design', 'build', 'preview', 'deploy',
        'cronjobs', 'missions', 'heartbeat', 'remote_execution', 'containers', 'docker',
        'ansible', 'proxmox', 'truenas', 'tailscale', 'cloudflare_tunnel', 'email', 'agentmail',
        'webhooks', 'research', 'browser', 'scraper', 'secrets', 'security', 'audit',
        'media', 'image_generation', 'video_generation', 'tts', 'smart_home',
        'home_assistant', 'mcp', 'skills', 'co_agents', 'sql', 's3', 'webdav',
        'google_workspace', 'onedrive', 'paperless', 'notes', 'memory',
        'document_creation', 'virtual_desktop'
    ].map(id => ({ id, label: id.replace(/_/g, ' ') }));
}

function rulesNormalizeCandidates(values) {
    return (Array.isArray(values) ? values : [])
        .map(item => {
            if (typeof item === 'string') return { id: item, label: item };
            const id = String(item && item.id || '').trim();
            if (!id) return null;
            return {
                id,
                label: String(item.label || id),
                description: String(item.description || '')
            };
        })
        .filter(Boolean)
        .sort((a, b) => a.id.localeCompare(b.id));
}

function rulesCandidateOptions(kind) {
    const candidates = rulesNormalizeCandidates(rulesState.candidates && rulesState.candidates[kind]);
    const placeholder = kind === 'tools'
        ? rulesText('config.rules.select_tool', 'Select tool...')
        : rulesText('config.rules.select_workflow', 'Select workflow...');
    return `<option value="">${rulesEscape(placeholder)}</option>` + candidates.map(candidate => {
        const label = candidate.description
            ? `${candidate.id} — ${candidate.description}`
            : `${candidate.id} — ${candidate.label}`;
        return `<option value="${rulesEscape(candidate.id)}">${rulesEscape(label)}</option>`;
    }).join('');
}

function rulesRenderTargetField(kind, label, help, values, placeholder) {
    const inputID = kind === 'tools' ? 'rules-tools-input' : 'rules-workflows-input';
    const selectID = kind === 'tools' ? 'rules-tools-select' : 'rules-workflows-select';
    const pickerLabel = kind === 'tools' ? rulesText('config.rules.select_tool', 'Select tool...') : rulesText('config.rules.select_workflow', 'Select workflow...');
    return `
        <div class="field-group rules-target-field">
            <span class="field-label">${label}</span>
            <div class="field-help">${help}</div>
            <input id="${inputID}" class="field-input" value="${rulesEscape(rulesToCSV(values))}" placeholder="${rulesEscape(placeholder)}">
            <div class="rules-target-picker">
                <select id="${selectID}" class="field-input" aria-label="${rulesEscape(pickerLabel)}">${rulesCandidateOptions(kind)}</select>
                <button type="button" class="wh-btn wh-btn-sm" onclick="rulesAddTarget('${kind}')">${rulesText('config.rules.add_target', 'Add')}</button>
            </div>
        </div>`;
}

function rulesAddTarget(kind) {
    const input = document.getElementById(kind === 'tools' ? 'rules-tools-input' : 'rules-workflows-input');
    const select = document.getElementById(kind === 'tools' ? 'rules-tools-select' : 'rules-workflows-select');
    if (!input || !select || !select.value) return;
    const values = rulesFromCSV(input.value);
    if (!values.includes(select.value)) {
        values.push(select.value);
        input.value = rulesToCSV(values);
    }
    select.value = '';
}

async function renderRulesSection(section) {
    const content = document.getElementById('content');
    content.innerHTML = `
    <div class="cfg-section active">
        <div class="section-header">${rulesEscape(section.label)}</div>
        <div class="section-desc">${rulesEscape(section.desc)}</div>
        <div id="rules-body" class="rules-body"></div>
    </div>`;
    cfgListState('rules-body', { state: 'loading', title: rulesText('config.rules.loading', 'Loading rules...') });
    await rulesLoad();
}

async function rulesLoad(selectID, expectedSelectionSequence = rulesState.selectionSequence) {
    const selectionAtLoad = rulesState.selectionSequence;
    const requestedSelectionStillCurrent = expectedSelectionSequence === selectionAtLoad;
    const loadSequence = ++rulesState.loadSequence;
    const loadSelectionSequence = ++rulesState.selectionSequence;
    const body = document.getElementById('rules-body');
    try {
        const resp = await fetch('/api/config/rules', { credentials: 'same-origin' });
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        const data = await resp.json();
        if (loadSequence !== rulesState.loadSequence || !body || !body.isConnected) return;
        // A post-save/restore reload must not revive its requested ID after a newer selection or edit.
        const selectionChanged = loadSelectionSequence !== rulesState.selectionSequence;
        const preserveCurrentSelection = !requestedSelectionStillCurrent || selectionChanged;
        const currentEditor = document.getElementById('rules-editor');
        const preserveDraft = preserveCurrentSelection && currentEditor && rulesState.current?.rule?.id === rulesState.selected
            ? rulesCollectPayload()
            : null;
        rulesState.rules = data.rules || [];
        const candidates = data.candidates || {};
        rulesState.candidates = {
            tools: rulesNormalizeCandidates(candidates.tools),
            workflows: rulesNormalizeCandidates(candidates.workflows).length
                ? rulesNormalizeCandidates(candidates.workflows)
                : rulesWorkflowFallbackCandidates()
        };
        const preferredID = preserveCurrentSelection ? rulesState.selected : (selectID || rulesState.selected);
        rulesState.selected = rulesState.rules.some(rule => rule.id === preferredID)
            ? preferredID
            : ((rulesState.rules[0] && rulesState.rules[0].id) || null);
        const keepCurrentEditor = preserveDraft && preserveDraft.id === rulesState.selected;
        rulesRenderBody(data.enabled !== false, !!keepCurrentEditor);
        if (keepCurrentEditor) {
            const { design, ...ruleDraft } = preserveDraft;
            rulesState.current = {
                ...rulesState.current,
                rule: { ...rulesState.current.rule, ...ruleDraft },
                design
            };
            rulesRefreshSelectedCard();
            return;
        }
        if (rulesState.selected) {
            await rulesSelect(rulesState.selected);
        }
    } catch (e) {
        if (loadSequence === rulesState.loadSequence && loadSelectionSequence === rulesState.selectionSequence && body && body.isConnected) {
            const target = requestedSelectionStillCurrent ? body : (document.getElementById('rules-list') || body);
            cfgListState(target, { state: 'error', title: rulesText('config.rules.load_failed', 'Failed to load rules'), text: e.message, retry: () => rulesLoad(selectID, loadSelectionSequence) });
        }
    }
}

function rulesRenderCards() {
    return rulesState.rules.map(rule => {
        const selected = rule.id === rulesState.selected ? ' rules-card-selected' : '';
        const selectedState = rule.id === rulesState.selected ? 'true' : 'false';
        const disabled = rule.enabled !== false ? '' : ' rules-card-disabled';
        const origin = rule.built_in ? rulesText('config.rules.built_in', 'Built-in') : rulesText('config.rules.custom', 'Custom');
        const enabledLabel = rule.enabled !== false ? rulesText('config.rules.active', 'Active') : rulesText('config.rules.inactive', 'Inactive');
        const enabledStatus = rule.enabled !== false ? 'ok' : 'idle';
        const tags = []
            .concat((rule.tools || []).map(v => `tool:${v}`))
            .concat((rule.workflows || []).map(v => `flow:${v}`))
            .concat((rule.keywords || []).slice(0, 4).map(v => `key:${v}`));
        return `
            <button type="button" class="rules-card${selected}${disabled}" data-rule-id="${rulesEscape(rule.id)}" aria-pressed="${selectedState}" aria-controls="rules-editor" onclick="rulesSelect(${cfgJsArg(rule.id)})">
                ${cfgBadge(enabledStatus, enabledLabel)}
                <span class="rules-card-main">
                    <span class="rules-card-title">${rulesEscape(rule.title || rule.id)}</span>
                    <span class="rules-card-id">${rulesEscape(rule.id)} · ${origin}</span>
                </span>
                <span class="rules-card-tags">${tags.map(v => `<span>${rulesEscape(v)}</span>`).join('')}</span>
            </button>`;
    }).join('');
}

function rulesRenderBody(enabled, preserveEditor = false) {
    const body = document.getElementById('rules-body');
    if (!body) return;
    const totalRules = rulesState.rules.length;
    const activeRules = rulesState.rules.filter(rule => rule.enabled !== false).length;
    const customRules = rulesState.rules.filter(rule => !rule.built_in).length;
    const systemStateLabel = enabled ? rulesText('config.rules.enabled', 'Enabled') : rulesText('config.rules.disabled', 'Disabled');
    const systemStateStatus = enabled ? 'ok' : 'warn';
    const ruleCards = rulesRenderCards();

    if (preserveEditor && document.getElementById('rules-editor')) {
        const focusedCardID = document.activeElement?.closest('#rules-list .rules-card')?.dataset.ruleId || '';
        const list = document.getElementById('rules-list');
        const listScrollTop = list?.scrollTop || 0;
        const summaryTitle = body.querySelector('.rules-summary-title');
        if (summaryTitle) summaryTitle.innerHTML = `<span class="rules-status-dot ${enabled ? 'rules-status-dot-on' : 'rules-status-dot-off'}"></span>${rulesText('config.rules.system_status', 'Rules system')}${cfgBadge(systemStateStatus, systemStateLabel)}`;
        const summaryDesc = body.querySelector('.rules-summary-desc');
        if (summaryDesc) summaryDesc.textContent = enabled ? rulesText('config.rules.enabled_hint', 'Automatic task-rule injection is enabled.') : rulesText('config.rules.disabled_hint', 'Automatic task-rule injection is disabled in config.yaml.');
        const metrics = body.querySelector('.rules-summary-metrics');
        if (metrics) metrics.innerHTML = `${cfgBadge('idle', rulesText('config.rules.total', 'Total') + ': ' + totalRules)}${cfgBadge('idle', rulesText('config.rules.active', 'Active') + ': ' + activeRules)}${cfgBadge('idle', rulesText('config.rules.custom', 'Custom') + ': ' + customRules)}`;
        const listHeader = body.querySelector('.rules-list-header');
        if (listHeader) listHeader.innerHTML = `<span>${rulesText('config.rules.rule_list', 'Rule library')}</span>${cfgBadge('idle', String(totalRules))}`;
        if (list) {
            list.innerHTML = ruleCards;
            list.scrollTop = listScrollTop;
            if (focusedCardID) Array.from(list.querySelectorAll('.rules-card')).find(card => card.dataset.ruleId === focusedCardID)?.focus({ preventScroll: true });
            if (!ruleCards) cfgListState(list, { state: 'empty', title: rulesText('config.rules.empty', 'No rules yet.') });
        }
        return;
    }

    body.innerHTML = `
    <div class="rules-shell">
        <div class="rules-summary-card">
            <div class="rules-summary-copy">
                <div class="rules-summary-title">
                    <span class="rules-status-dot ${enabled ? 'rules-status-dot-on' : 'rules-status-dot-off'}"></span>
                    ${rulesText('config.rules.system_status', 'Rules system')}
                    ${cfgBadge(systemStateStatus, systemStateLabel)}
                </div>
                <div class="rules-summary-desc">${enabled ? rulesText('config.rules.enabled_hint', 'Automatic task-rule injection is enabled.') : rulesText('config.rules.disabled_hint', 'Automatic task-rule injection is disabled in config.yaml.')}</div>
            </div>
            <div class="rules-summary-actions">
                <div class="rules-summary-metrics">
                    ${cfgBadge('idle', rulesText('config.rules.total', 'Total') + ': ' + totalRules)}
                    ${cfgBadge('idle', rulesText('config.rules.active', 'Active') + ': ' + activeRules)}
                    ${cfgBadge('idle', rulesText('config.rules.custom', 'Custom') + ': ' + customRules)}
                </div>
                <button type="button" class="wh-btn wh-btn-primary wh-btn-sm" onclick="rulesNew()">${cfgIcon('plus')} ${rulesText('config.rules.new_rule', 'New rule')}</button>
            </div>
        </div>
        <div class="rules-layout">
            <div class="rules-list-panel">
                <div class="rules-list-header">
                    <span>${rulesText('config.rules.rule_list', 'Rule library')}</span>
                    ${cfgBadge('idle', String(totalRules))}
                </div>
                <div class="rules-list" id="rules-list">${ruleCards}</div>
            </div>
            <div class="rules-editor" id="rules-editor">
                <div class="field-help">${rulesText('config.rules.select_hint', 'Select a rule or create a new one.')}</div>
            </div>
        </div>
    </div>`;
    if (!ruleCards) cfgListState('rules-list', { state: 'empty', title: rulesText('config.rules.empty', 'No rules yet.') });
}

async function rulesSelect(id) {
    const selectionSequence = ++rulesState.selectionSequence;
    rulesState.selected = id;
    rulesRefreshSelectedCard();
    const editor = document.getElementById('rules-editor');
    if (!editor) return;
    cfgListState(editor, { state: 'loading', title: rulesText('config.rules.loading', 'Loading rules...') });
    try {
        const resp = await fetch('/api/config/rules/' + encodeURIComponent(id), { credentials: 'same-origin' });
        if (!resp.ok) throw new Error('HTTP ' + resp.status);
        const data = await resp.json();
        const currentEditor = document.getElementById('rules-editor');
        if (selectionSequence !== rulesState.selectionSequence || rulesState.selected !== id || !rulesState.rules.some(rule => rule.id === id) || !currentEditor) return;
        rulesState.current = {
            rule: data.rule || {},
            design: data.design || ''
        };
        rulesRenderEditor(false);
        rulesRefreshSelectedCard();
    } catch (e) {
        const currentEditor = document.getElementById('rules-editor');
        if (selectionSequence === rulesState.selectionSequence && rulesState.selected === id && rulesState.rules.some(rule => rule.id === id) && currentEditor) {
            cfgListState(currentEditor, { state: 'error', title: rulesText('config.rules.load_failed', 'Failed to load rules'), text: e.message, retry: () => rulesSelect(id) });
        }
    }
}

function rulesNew() {
    rulesState.loadSequence++;
    rulesState.selectionSequence++;
    rulesState.selected = null;
    rulesState.current = {
        rule: {
            id: '',
            title: '',
            enabled: true,
            priority: 50,
            tools: [],
            workflows: [],
            keywords: [],
            body: ''
        },
        design: ''
    };
    rulesRenderEditor(true);
    rulesRefreshSelectedCard();
}

function rulesRenderEditor(isNew) {
    const editor = document.getElementById('rules-editor');
    if (!editor || !rulesState.current) return;
    editor.dataset.ruleId = rulesState.selected || '';
    const rule = rulesState.current.rule || {};
    const designOpen = rule.id === 'homepage' || isNew || rulesState.current.design;
    const origin = rule.built_in ? rulesText('config.rules.built_in', 'Built-in') : rulesText('config.rules.custom', 'Custom');
    const state = rule.enabled !== false ? rulesText('config.rules.active', 'Active') : rulesText('config.rules.inactive', 'Inactive');
    editor.innerHTML = `
    <div class="rules-editor-head">
        <div>
            <div class="rules-editor-kicker">${isNew ? rulesText('config.rules.custom', 'Custom') : rulesEscape(origin)} · ${rulesEscape(state)}</div>
            <div class="rules-editor-title">${isNew ? rulesText('config.rules.new_rule', 'New rule') : rulesEscape(rule.title || rule.id)}</div>
            <div class="field-help">${rulesText('config.rules.editor_hint', 'Rules are Markdown guardrails injected before matching tasks begin.')}</div>
        </div>
        <div class="rules-actions">
            <button type="button" class="wh-btn wh-btn-primary wh-btn-sm" id="rules-save-btn" onclick="rulesSave()">${cfgIcon('save')} ${rulesText('config.rules.save', 'Save')}</button>
            ${!isNew ? `<button type="button" class="wh-btn wh-btn-sm" id="rules-restore-btn" onclick="rulesRestore()">${cfgIcon('refresh')} ${rulesText('config.rules.restore', 'Restore')}</button>` : ''}
            ${!isNew ? cfgDeleteButton({ label: rulesText('config.rules.delete', 'Delete'), attrs: { id: 'rules-remove-btn', onclick: 'rulesDelete()' } }) : ''}
        </div>
    </div>
    <div class="rules-field-panel">
        <div class="rules-grid rules-grid-meta">
            <label class="field-group">
                <span class="field-label">${rulesText('config.rules.rule_id', 'Rule ID')}</span>
                <div class="field-help">${rulesText('config.rules.rule_id_help', 'Short unique name of the rule, for example homepage. It cannot be changed after creation.')}</div>
                <input id="rules-id-input" class="field-input" value="${rulesEscape(rule.id || '')}" ${isNew ? '' : 'disabled'} placeholder="homepage">
            </label>
            <label class="field-group">
                <span class="field-label">${rulesText('config.rules.rule_title', 'Title')}</span>
                <div class="field-help">${rulesText('config.rules.rule_title_help', 'Readable name shown in the rule library.')}</div>
                <input id="rules-title-input" class="field-input" value="${rulesEscape(rule.title || '')}">
            </label>
            <label class="field-group rules-priority-field">
                <span class="field-label">${rulesText('config.rules.priority', 'Priority')}</span>
                <div class="field-help">${rulesText('config.rules.priority_help', 'When several rules match, higher numbers are injected first. Default 50.')}</div>
                <input id="rules-priority-input" class="field-input" type="number" step="1" value="${Number.isFinite(rule.priority) ? rule.priority : 50}">
            </label>
            <div class="field-group rules-toggle-field">
                <span class="field-label" id="rules-enabled-label">${rulesText('config.rules.enabled', 'Enabled')}</span>
                <div class="toggle-wrap"><div class="toggle${rule.enabled !== false ? ' on' : ''}" id="rules-enabled-input" aria-labelledby="rules-enabled-label" onclick="rulesToggleEnabled(this)"></div><span class="toggle-label">${rule.enabled !== false ? t('config.toggle.active') : t('config.toggle.inactive')}</span></div>
                <div class="field-help">${rulesText('config.rules.enabled_help', 'Switched-off rules are never injected into tasks.')}</div>
            </div>
        </div>
    </div>
    <div class="rules-field-panel">
        <div class="rules-panel-title">${rulesText('config.rules.targeting', 'Matching targets')}</div>
        <div class="rules-grid rules-grid-targeting">
            ${rulesRenderTargetField('tools', rulesText('config.rules.tools', 'Tools'), rulesText('config.rules.tools_help', 'Tool names that activate this rule, separated by commas. Pick a tool below to add it.'), rule.tools, 'homepage, shell')}
            ${rulesRenderTargetField('workflows', rulesText('config.rules.workflows', 'Workflows'), rulesText('config.rules.workflows_help', 'Workflow names that activate this rule, separated by commas. Pick a workflow below to add it.'), rule.workflows, 'homepage, website')}
            <label class="field-group">
                <span class="field-label">${rulesText('config.rules.keywords', 'Keywords')}</span>
                <div class="field-help">${rulesText('config.rules.keywords_help', 'Words in the task text that activate this rule, separated by commas.')}</div>
                <input id="rules-keywords-input" class="field-input" value="${rulesEscape(rulesToCSV(rule.keywords))}" placeholder="homepage, redesign">
            </label>
        </div>
    </div>
    <label class="rules-field-panel rules-markdown-panel">
        <span class="rules-panel-title">${rulesText('config.rules.markdown_editor', 'Markdown editor')}</span>
        <span class="field-label">${rulesText('config.rules.body_title', 'Rule Markdown')}</span>
        <div class="field-help">${rulesText('config.rules.body_help', 'The guardrail text in Markdown. It is injected before a matching task begins.')}</div>
        <textarea id="rules-rule-input" class="field-input rules-textarea" rows="14">${rulesEscape(rule.body || '')}</textarea>
    </label>
    <details class="rules-design-panel" ${designOpen ? 'open' : ''}>
        <summary>${rulesText('config.rules.design_title', 'Homepage DESIGN.md')}</summary>
        <div class="field-help" id="rules-design-help">${rulesText('config.rules.design_hint', 'For homepage rules, this design system is injected after task rules. Project DESIGN.md files may add local design context.')}</div>
        <textarea id="rules-design-input" class="field-input rules-textarea rules-design-textarea" rows="12" aria-label="${rulesEscape(rulesText('config.rules.design_title', 'Homepage DESIGN.md'))}" aria-describedby="rules-design-help">${rulesEscape(rulesState.current.design || '')}</textarea>
    </details>
    ${cfgActionResult.html('rules-status', 'field-help rules-status')}`;
    if (editor.dataset.rulesDraftTracking !== 'true') {
        const markDraftEdit = event => {
            if (event.target instanceof Element && event.target.closest('.rules-editor') === editor && editor.dataset.ruleId === (rulesState.selected || '')) {
                rulesState.selectionSequence++;
            }
        };
        editor.addEventListener('input', markDraftEdit);
        editor.addEventListener('change', markDraftEdit);
        editor.dataset.rulesDraftTracking = 'true';
    }
}

function rulesCollectPayload() {
    const id = (document.getElementById('rules-id-input')?.value || '').trim();
    return {
        id,
        title: document.getElementById('rules-title-input')?.value || id,
        enabled: !!document.getElementById('rules-enabled-input')?.classList.contains('on'),
        priority: parseInt(document.getElementById('rules-priority-input')?.value || '0', 10) || 0,
        tools: rulesFromCSV(document.getElementById('rules-tools-input')?.value || ''),
        workflows: rulesFromCSV(document.getElementById('rules-workflows-input')?.value || ''),
        keywords: rulesFromCSV(document.getElementById('rules-keywords-input')?.value || ''),
        body: document.getElementById('rules-rule-input')?.value || '',
        design: document.getElementById('rules-design-input')?.value || ''
    };
}

// The rule editor is not part of the config draft, so its switch only flips itself (no dirty mark).
function rulesToggleEnabled(el) {
    const editor = el.closest('.rules-editor');
    if (editor && editor.dataset.ruleId === (rulesState.selected || '')) rulesState.selectionSequence++;
    const on = el.classList.toggle('on');
    if (el.nextElementSibling?.classList.contains('toggle-label')) el.nextElementSibling.textContent = on ? t('config.toggle.active') : t('config.toggle.inactive');
    if (typeof syncToggleA11y === 'function') syncToggleA11y(el);
}

// Actions may retain the editor or select another rule; write feedback to the current status line
// and fall back to a toast when no editor is present (e.g. after deleting the last rule).
function rulesShowDone(message) {
    if (!cfgActionResult.show('rules-status', 'success', message) && typeof showToast === 'function') showToast(message, 'success');
}

function rulesSave() {
    const status = document.getElementById('rules-status');
    const payload = rulesCollectPayload();
    const actionSelectionSequence = rulesState.selectionSequence;
    const isNew = !rulesState.selected;
    if (!payload.id) {
        cfgActionResult.show(status, 'error', rulesText('config.rules.id_required', 'Rule ID is required.'));
        return Promise.resolve({ skipped: 'invalid' });
    }
    const url = isNew ? '/api/config/rules' : '/api/config/rules/' + encodeURIComponent(payload.id);
    return cfgActionResult(document.getElementById('rules-save-btn'), () => fetch(url, {
        method: isNew ? 'POST' : 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    }), {
        target: 'rules-status',
        success: rulesText('config.rules.saved', 'Rule saved'),
        failure: rulesText('config.rules.save_failed', 'Failed to save rule'),
        onSuccess: async () => {
            if (rulesState.selectionSequence === actionSelectionSequence) rulesState.selected = payload.id;
            await rulesLoad(payload.id, actionSelectionSequence);
            rulesShowDone(rulesText('config.rules.saved', 'Rule saved'));
        }
    });
}

async function rulesDelete() {
    const id = rulesState.selected;
    if (!id) return { skipped: 'none' };
    const { confirmed } = await showConfirmDialog({ title: rulesText('config.rules.confirm_delete_title', 'Delete rule'), message: rulesText('config.rules.confirm_delete', 'Delete this rule override?', { id }), danger: true, confirmText: rulesText('config.rules.delete', 'Delete') });
    if (!confirmed) return { skipped: 'cancelled' };
    rulesState.selectionSequence++;
    const actionSelectionSequence = rulesState.selectionSequence;
    return cfgActionResult(document.getElementById('rules-remove-btn'), () => fetch('/api/config/rules/' + encodeURIComponent(id), {
        method: 'DELETE',
        credentials: 'same-origin'
    }), {
        target: 'rules-status',
        success: rulesText('config.rules.deleted', 'Rule deleted'),
        failure: rulesText('config.rules.delete_failed', 'Failed to delete rule'),
        onSuccess: async () => {
            if (rulesState.selectionSequence === actionSelectionSequence) rulesState.selected = null;
            await rulesLoad(undefined, actionSelectionSequence);
            rulesShowDone(rulesText('config.rules.deleted', 'Rule deleted'));
        }
    });
}

async function rulesRestore() {
    const id = rulesState.selected;
    if (!id) return { skipped: 'none' };
    if (!(await showConfirm(rulesText('config.rules.confirm_restore_title', 'Restore rule'), rulesText('config.rules.confirm_restore', 'Restore the built-in version of this rule?', { id })))) return { skipped: 'cancelled' };
    rulesState.selectionSequence++;
    const actionSelectionSequence = rulesState.selectionSequence;
    return cfgActionResult(document.getElementById('rules-restore-btn'), () => fetch('/api/config/rules/' + encodeURIComponent(id) + '/restore', {
        method: 'POST',
        credentials: 'same-origin'
    }), {
        target: 'rules-status',
        success: rulesText('config.rules.restored', 'Rule restored'),
        failure: rulesText('config.rules.restore_failed', 'Failed to restore rule'),
        onSuccess: async () => {
            await rulesLoad(id, actionSelectionSequence);
            rulesShowDone(rulesText('config.rules.restored', 'Rule restored'));
        }
    });
}

function rulesRefreshSelectedCard() {
    document.querySelectorAll('.rules-card').forEach(card => {
        const selected = card.dataset.ruleId === rulesState.selected;
        card.classList.toggle('rules-card-selected', selected);
        card.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
}
