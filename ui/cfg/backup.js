// cfg/backup.js — Backup & Restore section module

// Maps the old tone classes onto the shared result line states.
function backupSetStatus(el, tone, text) {
    if (!el) return;
    const state = { 'is-success': 'success', 'is-danger': 'error', 'is-warning': 'warning', 'is-muted': 'pending' }[tone] || 'pending';
    cfgActionResult.show(el, state, text);
}

function backupSetVaultHintState(hint, hasPassword) {
    if (!hint) return;
    hint.classList.toggle('is-success', hasPassword);
    hint.classList.toggle('is-warning', !hasPassword);
    hint.textContent = hasPassword
        ? t('config.backup.vault_included_hint')
        : t('config.backup.no_password_warning');
}

// Reasons for left-out files, in the order they are listed. Unknown ones get a neutral text.
const BACKUP_SKIP_REASONS = ['too_large', 'total_limit', 'too_many_files', 'no_space', 'secret_no_password', 'unreadable',
    'changed_while_reading', 'link', 'mount', 'name_not_supported', 'project_unavailable', 'type_conflict', 'collision', 'database_unreadable'];
const BACKUP_MAX_NAMES = 5;

function backupFormatSize(bytes) {
    const units = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte'];
    let value = Math.max(0, Number(bytes) || 0);
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024;
        unit++;
    }
    return new Intl.NumberFormat(document.documentElement.lang || undefined,
        { style: 'unit', unit: units[unit], maximumFractionDigits: value < 10 ? 1 : 0 }).format(value);
}

function backupElement(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = String(text);
    return el;
}

// A list of server names, cut after five entries. total may exceed the names sent.
function backupNameList(names, total) {
    const list = backupElement('ul', 'backup-name-list');
    const shown = names.slice(0, BACKUP_MAX_NAMES);
    shown.forEach(name => list.appendChild(backupElement('li', '', name)));
    const rest = Math.max(total || 0, names.length) - shown.length;
    if (shown.length && rest > 0) list.appendChild(backupElement('li', 'backup-name-more', t('config.backup.and_more', { count: rest })));
    return list;
}

function backupSkippedTotal(data) {
    const counts = data && data.skipped_counts;
    const total = counts ? Object.values(counts).reduce((sum, n) => sum + (Number(n) || 0), 0) : 0;
    return total || (data && Array.isArray(data.skipped) ? data.skipped.length : 0);
}

// One line per reason with its count and some file names; null when nothing is missing.
function backupSkippedList(data) {
    const items = data && Array.isArray(data.skipped) ? data.skipped : [];
    const counts = Object.assign({}, data && data.skipped_counts);
    if (!Object.keys(counts).length) items.forEach(item => { counts[item.reason] = (counts[item.reason] || 0) + 1; });
    const rank = reason => (BACKUP_SKIP_REASONS.indexOf(reason) + 1) || BACKUP_SKIP_REASONS.length + 1;
    const reasons = Object.keys(counts).filter(reason => counts[reason] > 0).sort((a, b) => rank(a) - rank(b));
    if (!reasons.length) return null;
    const list = backupElement('ul', 'backup-import-warnings backup-skipped');
    reasons.forEach(reason => {
        const key = BACKUP_SKIP_REASONS.includes(reason) ? reason : 'other';
        const li = backupElement('li', '', t('config.backup.left_out_' + key, { count: counts[reason] }));
        const names = items.filter(item => item.reason === reason && item.path).map(item => String(item.path));
        if (names.length) li.appendChild(backupNameList(names, counts[reason]));
        list.appendChild(li);
    });
    return list;
}

// Desktop numbers of a staged (preview) or applied restore.
function backupDesktopBlock(desktop, preview) {
    const block = backupElement('div', 'backup-desktop-result');
    const line = text => block.appendChild(backupElement('div', 'backup-desktop-line', text));
    const labelled = (text, names) => {
        line(text);
        block.appendChild(backupNameList(names.map(String), names.length));
    };
    if (desktop.new !== undefined) {
        line(t('config.backup.desktop_summary', { new: desktop.new || 0, replaced: desktop.replaced || 0, unchanged: desktop.unchanged || 0 }));
    }
    if (preview && desktop.projects > 0) line(t('config.backup.desktop_projects', { count: desktop.projects }));
    if (desktop.projects_replaced > 0) line(t('config.backup.desktop_projects_replaced', { count: desktop.projects_replaced }));
    if (desktop.moved_aside > 0) line(t('config.backup.desktop_moved_aside', { count: desktop.moved_aside }));
    if (preview && desktop.replaced > 0) line(t('config.backup.desktop_keep_note'));
    const skipped = backupSkippedList(desktop);
    if (skipped) {
        line(t('config.backup.desktop_skipped'));
        block.appendChild(skipped);
    }
    const unknown = Array.isArray(desktop.unknown_projects) ? desktop.unknown_projects : [];
    if (unknown.length) labelled(t('config.backup.desktop_unknown_projects'), unknown);
    const kept = Array.isArray(desktop.kept_paths) ? desktop.kept_paths : [];
    if (kept.length) labelled(t('config.backup.desktop_kept'), kept);
    return block;
}

// The size line stays hidden when the server cannot tell (older version, no desktop folder, error).
async function backupLoadEstimate() {
    const line = document.getElementById('backup-desktop-size');
    if (!line) return;
    try {
        const resp = await fetch('/api/backup/estimate');
        if (!resp.ok) return;
        const data = await resp.json();
        if (!data || data.available !== true || !line.isConnected) return;
        const size = backupFormatSize(data.bytes);
        if (data.truncated) line.textContent = t('config.backup.desktop_size_partial', { size: size });
        else if (data.fits_bytes < data.bytes) line.textContent = t('config.backup.desktop_size_over', { total: size, size: backupFormatSize(data.fits_bytes) });
        else line.textContent = t('config.backup.desktop_size', { size: size, files: Number(data.files) || 0 });
        line.classList.remove('is-hidden');
    } catch (_) { /* the estimate is optional */ }
}

async function backupFetchReport(id) {
    if (!id) return null;
    try {
        const resp = await fetch('/api/backup/report?id=' + encodeURIComponent(id));
        return resp.ok ? await resp.json() : null;
    } catch (_) {
        return null;
    }
}

// Below the create button: what is missing, or one quiet line about what is left out on purpose.
function backupRenderCreateReport(body) {
    const box = document.getElementById('backup-create-report');
    if (!box) return;
    box.replaceChildren();
    const report = body.report || {};
    if (body.missing > 0) {
        const warning = backupElement('div', 'backup-import-success-box is-warning');
        warning.appendChild(backupElement('div', 'backup-import-success-title', t('config.backup.left_out_title')));
        warning.appendChild(backupElement('div', 'backup-import-success-message', t('config.backup.downloaded') + ' ' + body.filename));
        const list = backupSkippedList(report);
        if (list) warning.appendChild(list);
        box.appendChild(warning);
    }
    const omitted = Object.values(report.omitted || {}).reduce((sum, n) => sum + (Number(n) || 0), 0);
    if (omitted > 0) box.appendChild(backupElement('div', 'backup-omitted-note', t('config.backup.omitted_note', { count: omitted })));
    box.classList.toggle('is-hidden', !box.childNodes.length);
}

function renderBackupSection(section) {
    let html = '<div class="cfg-section active">';
    html += '<div class="section-header">' + section.label + '</div>';
    html += '<div class="section-desc">' + section.desc + '</div>';
    html += '<div id="backup-restore-status" class="backup-restore-status is-hidden"></div>';

    html += `
    <!-- Tabs -->
    <div class="wh-tabs backup-tabs">
        <button class="wh-tab active" id="backup-tab-create" onclick="backupShowTab('create')">
            ${t('config.backup.tab_create')}
        </button>
        <button class="wh-tab" id="backup-tab-import" onclick="backupShowTab('import')">
            ${t('config.backup.tab_import')}
        </button>
    </div>

    <!-- Create panel -->
    <div class="wh-panel active backup-panel" id="backup-panel-create">

        <div class="bck-card">
            <div class="bck-card-header">
                <span class="bck-card-icon">${cfgIcon('save')}</span>
                <span class="bck-card-title">${t('config.backup.card_create_title')}</span>
            </div>
            <div class="bck-card-body">
                <div class="backup-note-card">
                    <div class="backup-note-text">
                        ${t('config.backup.create_desc')}
                    </div>
                </div>

                <div class="backup-options-list">
                    <div class="field-group backup-field-group">
                        <div class="field-label" id="backup-opt-desktop-label">${t('config.backup.include_desktop')}</div>
                        <div class="toggle-wrap"><div class="toggle on" id="backup-opt-desktop" role="switch" aria-checked="true" aria-labelledby="backup-opt-desktop-label" aria-describedby="backup-opt-desktop-help" onclick="backupToggleOption(this)"></div></div>
                        <div class="field-help" id="backup-opt-desktop-help">${t('config.backup.include_desktop_help')}<span class="backup-desktop-size is-hidden" id="backup-desktop-size"></span></div>
                    </div>
                    <div class="field-group backup-field-group">
                        <div class="field-label" id="backup-opt-vectordb-label">${t('config.backup.include_vectordb')}</div>
                        <div class="toggle-wrap"><div class="toggle" id="backup-opt-vectordb" role="switch" aria-labelledby="backup-opt-vectordb-label" aria-describedby="backup-opt-vectordb-help" onclick="backupToggleOption(this)"></div></div>
                        <div class="field-help" id="backup-opt-vectordb-help">${t('config.backup.include_vectordb_help')}</div>
                    </div>
                    <div class="field-group backup-field-group">
                        <div class="field-label" id="backup-opt-workdir-label">${t('config.backup.include_workdir')}</div>
                        <div class="toggle-wrap"><div class="toggle" id="backup-opt-workdir" role="switch" aria-labelledby="backup-opt-workdir-label" aria-describedby="backup-opt-workdir-help" onclick="backupToggleOption(this)"></div></div>
                        <div class="field-help" id="backup-opt-workdir-help">${t('config.backup.include_workdir_help')}</div>
                    </div>
                </div>
            </div>
        </div>

        <div class="bck-card">
            <div class="bck-card-header">
                <span class="bck-card-icon">${cfgIcon('lock')}</span>
                <span class="bck-card-title">${t('config.backup.card_encryption_title')}</span>
            </div>
            <div class="bck-card-body">
                <div class="field-group backup-field-group">
                    <div class="field-label">${t('config.backup.password_label')}</div>
                    <div class="field-help backup-field-hint">${t('config.backup.password_hint')}</div>
                    <div class="password-wrap">
                        <input type="password" id="backup-password" class="field-input" placeholder="${t('config.backup.encryption_placeholder')}" autocomplete="new-password" oninput="backupUpdateVaultHint()">
                        <button type="button" class="password-toggle" onclick="togglePassword(this)" title="${escapeAttr(t('config.backup.toggle_visibility'))}">${EYE_OPEN_SVG}</button>
                    </div>
                    <div id="backup-vault-hint" class="backup-vault-hint is-warning">${t('config.backup.no_password_warning')}</div>
                </div>
            </div>
        </div>

        <div class="backup-actions-row">
            <button class="btn-save backup-primary-btn" onclick="backupCreate()" id="backup-create-btn">
                ${t('config.backup.create_download')}
            </button>
            ${cfgActionResult.html('backup-create-status', 'backup-status-text')}
        </div>
        <div id="backup-create-report" class="backup-create-report is-hidden"></div>
    </div>

    <!-- Import panel -->
    <div class="wh-panel backup-panel" id="backup-panel-import">

        <div class="bck-card">
            <div class="bck-card-header">
                <span class="bck-card-icon">${cfgIcon('download')}</span>
                <span class="bck-card-title">${t('config.backup.card_import_title')}</span>
            </div>
            <div class="bck-card-body">
                <div class="backup-warning-box">
                    ${t('config.backup.import_warning')}
                </div>

                <div class="field-group backup-field-group-file">
                    <div class="field-label">${t('config.backup.select_file')}</div>
                    <div class="field-help backup-field-hint">${t('config.backup.select_file_help')}</div>
                    <input type="file" id="backup-import-file" accept=".ago" class="field-input backup-file-input">
                </div>

                <div class="field-group backup-field-group">
                    <div class="field-label">${t('config.backup.import_password_label')}</div>
                    <div class="field-help backup-field-hint">${t('config.backup.import_password_help')}</div>
                    <div class="password-wrap">
                        <input type="password" id="backup-import-password" class="field-input" placeholder="${t('config.backup.decryption_placeholder')}" autocomplete="off">
                        <button type="button" class="password-toggle" onclick="togglePassword(this)" title="${escapeAttr(t('config.backup.toggle_visibility'))}">${EYE_OPEN_SVG}</button>
                    </div>
                </div>
            </div>
        </div>

        <div class="backup-actions-row">
            <button class="btn-save backup-import-btn" onclick="backupImport()" id="backup-import-btn">
                ${t('config.backup.import_button')}
            </button>
            ${cfgActionResult.html('backup-import-status', 'backup-status-text')}
        </div>

        <div id="backup-import-result" class="backup-import-result is-hidden"></div>
    </div>`;

    html += '</div>';
    document.getElementById('content').innerHTML = html;
    syncToggleA11y(document.getElementById('backup-opt-desktop'));
    backupLoadEstimate();
    backupLoadRestoreStatus();
}

// The archive options are not part of the config draft: flip the switch without marking the config dirty.
function backupToggleOption(el) {
    el.classList.toggle('on');
    syncToggleA11y(el);
}

function backupUpdateVaultHint() {
    const pw = document.getElementById('backup-password');
    const hint = document.getElementById('backup-vault-hint');
    if (!pw || !hint) return;
    backupSetVaultHintState(hint, Boolean(pw.value));
}

function backupShowTab(tab) {
    ['create', 'import'].forEach(tabId => {
        document.getElementById('backup-tab-' + tabId).classList.toggle('active', tabId === tab);
        document.getElementById('backup-panel-' + tabId).classList.toggle('active', tabId === tab);
    });
}

function backupCreate() {
    const btn = document.getElementById('backup-create-btn');

    const payload = {
        password: document.getElementById('backup-password').value || '',
        include_desktop: document.getElementById('backup-opt-desktop').classList.contains('on'),
        include_vectordb: document.getElementById('backup-opt-vectordb').classList.contains('on'),
        include_workdir: document.getElementById('backup-opt-workdir').classList.contains('on'),
    };

    document.getElementById('backup-create-report').classList.add('is-hidden');

    // The archive is a binary download: run() saves it and hands the result line a small body.
    return cfgActionResult(btn, async () => {
        const resp = await fetch('/api/backup/create', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        if (!resp.ok) return resp;
        const disposition = resp.headers.get('Content-Disposition') || '';
        const fnMatch = disposition.match(/filename="([^"]+)"/);
        const filename = fnMatch ? fnMatch[1] : 'backup.ago';
        const blob = await resp.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        const missing = Number(resp.headers.get('X-AuraGo-Backup-Skipped')) || 0;
        const report = await backupFetchReport(resp.headers.get('X-AuraGo-Backup-Report'));
        return { ok: true, status: missing > 0 ? 'partial' : 'ok', filename: filename, missing: missing, report: report };
    }, {
        target: 'backup-create-status',
        pending: t('config.backup.creating'),
        success: outcome => t('config.backup.downloaded') + ' ' + (outcome.body && outcome.body.filename ? outcome.body.filename : ''),
        warning: outcome => t('config.backup.created_partial', { count: outcome.body.missing }),
        failure: t('config.common.error'),
        reasonText: backupImportReason,
        onSuccess: outcome => backupRenderCreateReport(outcome.body || {})
    });
}

// Readable reason for a failed create or import. body is the parsed JSON (null for a
// non-JSON answer such as a proxy error page); ctx carries the HTTP status.
function backupImportReason(body, ctx) {
    const status = ctx && ctx.httpStatus;
    // A good answer needs no reason behind the result line.
    if (body && typeof body === 'object' && !body.error && (body.ok === true || (status && status < 400))) return String(body.message || '');
    if (body && typeof body === 'object' && (body.error || body.message)) {
        if (body.error === 'backup_busy') return t('config.backup.error_busy');
        if (body.error === 'backup_no_space') {
            return body.needed_bytes > 0
                ? t('config.backup.error_no_space', { size: backupFormatSize(body.needed_bytes) })
                : t('config.backup.error_no_space_unknown');
        }
        if (body.error === 'desktop_index_invalid') return t('config.backup.error_desktop_index');
        if (body.error === 'desktop_format_unsupported') return t('config.backup.error_desktop_format');
        if (body.error === 'import_network') return t('config.backup.error_import_network');
        if (body.error === 'password_required') return t('config.backup.password_required');
        if (body.error === 'decryption_failed') return t('config.backup.decryption_failed');
        if (body.error === 'flow_key_pairing_required') return t('config.backup.flow_key_pairing_required');
        return String(body.error || body.message);
    }
    return status ? t('config.backup.error_http', { status: status }) : t('config.backup.unknown_error');
}

function backupRestartButton() {
    const restart = document.createElement('button');
    restart.type = 'button';
    restart.className = 'btn-save backup-restart-btn';
    restart.innerHTML = cfgIcon('refresh') + '<span>' + escapeHtml(t('config.backup.restart_now')) + '</span>';
    restart.addEventListener('click', () => restartAuraGo());
    return restart;
}

// Human-readable list of the security-relevant changes of a staged restore.
// Every server value goes in via textContent.
function backupSecurityChangesList(changes) {
    const list = document.createElement('ul');
    list.className = 'backup-import-warnings backup-security-changes';
    const add = text => {
        const li = document.createElement('li');
        li.textContent = text;
        list.appendChild(li);
        return li;
    };
    if (!changes || typeof changes !== 'object') return list;
    if (changes.auth_disabled) add(t('config.backup.sc_auth_disabled'));
    if (changes.host_changed) add(t('config.backup.sc_host_changed', { from: changes.host_from || '-', to: changes.host_to || '-' }));
    if (changes.password_hash_changed) add(t('config.backup.sc_password_hash'));
    if (changes.totp_disabled) add(t('config.backup.sc_totp_disabled'));
    if (changes.totp_secret_changed) add(t('config.backup.sc_totp_secret'));
    if (changes.webauthn_changed) add(t('config.backup.sc_webauthn'));
    if (changes.require_origin_disabled) add(t('config.backup.sc_require_origin'));
    if (changes.new_token_count > 0) {
        const li = add(t('config.backup.sc_tokens', { new: changes.new_token_count, total: changes.token_count || changes.new_token_count }));
        const tokens = Array.isArray(changes.new_tokens) ? changes.new_tokens : [];
        if (tokens.length) {
            const sub = document.createElement('ul');
            tokens.forEach(tok => {
                const item = document.createElement('li');
                item.textContent = String(tok.name || tok.id || '') + ' [' + (Array.isArray(tok.scopes) ? tok.scopes.join(', ') : '') + ']';
                sub.appendChild(item);
            });
            li.appendChild(sub);
        }
    }
    (Array.isArray(changes.files) ? changes.files : []).forEach(fc => {
        const li = add(t('config.backup.sc_files_' + fc.category, { new: fc.new || 0, changed: fc.changed || 0 }));
        const examples = Array.isArray(fc.examples) ? fc.examples : [];
        if (examples.length) {
            const sub = document.createElement('ul');
            examples.forEach(name => {
                const item = document.createElement('li');
                item.textContent = String(name);
                sub.appendChild(item);
            });
            li.appendChild(sub);
        }
    });
    return list;
}

// Result box of a staged restore; every server text goes in via textContent.
function backupRenderImportResult(result, data, state) {
    result.replaceChildren();
    result.classList.remove('is-hidden');
    const partial = state === 'warning';
    const box = document.createElement('div');
    box.className = 'backup-import-success-box' + (partial ? ' is-warning' : '');
    const title = document.createElement('div');
    title.className = 'backup-import-success-title';
    title.textContent = partial ? t('config.backup.import_partial') : t('config.backup.import_staged');
    box.appendChild(title);
    const pending = document.createElement('div');
    pending.className = 'backup-import-success-message';
    pending.textContent = data.awaiting_confirmation === true
        ? t('config.backup.security_changes_intro')
        : t('config.backup.restore_pending_note');
    box.appendChild(pending);
    if (data.awaiting_confirmation === true && data.security_changes) {
        box.appendChild(backupSecurityChangesList(data.security_changes));
    }
    if (data.desktop) box.appendChild(backupDesktopBlock(data.desktop, true));
    if (data.message) {
        const msg = document.createElement('div');
        msg.className = 'backup-import-success-message';
        msg.textContent = String(data.message);
        box.appendChild(msg);
    }
    const warnings = Array.isArray(data.warnings) ? data.warnings.filter(Boolean) : [];
    if (Array.isArray(data.warning_codes) && data.warning_codes.includes('flow_keys_skipped')) {
        warnings.push(t('config.backup.flow_keys_skipped'));
    }
    if (Array.isArray(data.warning_codes) && data.warning_codes.includes('desktop_files_missing')) {
        warnings.push(t('config.backup.desktop_files_missing'));
    }
    if (warnings.length) {
        const list = document.createElement('ul');
        list.className = 'backup-import-warnings';
        warnings.forEach(w => {
            const li = document.createElement('li');
            li.textContent = String(w);
            list.appendChild(li);
        });
        box.appendChild(list);
    }
    if (data.restart_required === true) box.appendChild(backupRestartButton());
    result.appendChild(box);
}

async function backupImport() {
    const btn = document.getElementById('backup-import-btn');
    const status = document.getElementById('backup-import-status');
    const result = document.getElementById('backup-import-result');
    const fileInput = document.getElementById('backup-import-file');

    if (!fileInput.files || !fileInput.files[0]) {
        backupSetStatus(status, 'is-warning', t('config.backup.select_file_warning'));
        return { skipped: 'no-file' };
    }

    if (!(await showConfirm(t('config.backup.confirm_import_title'), t('config.backup.confirm_import_message', { name: fileInput.files[0].name })))) return { skipped: 'cancelled' };

    result.classList.add('is-hidden');

    const fd = new FormData();
    fd.append('file', fileInput.files[0]);
    fd.append('password', document.getElementById('backup-import-password').value || '');

    // A server that refuses early (another backup is running) can also just drop the upload.
    const send = () => fetch('/api/backup/import', { method: 'POST', body: fd }).catch(() => ({ ok: false, error: 'import_network' }));
    return cfgActionResult(btn, send, {
        target: 'backup-import-status',
        pending: t('config.backup.importing'),
        success: t('config.backup.import_staged'),
        warning: t('config.backup.import_partial'),
        failure: t('config.common.error'),
        reasonText: backupImportReason,
        interpret: o => {
            const data = o.body || {};
            const incomplete = backupSkippedTotal(data.desktop) > 0 ||
                (Array.isArray(data.warning_codes) && data.warning_codes.includes('desktop_files_missing'));
            return o.state === 'success' && incomplete ? { state: 'warning', reason: '' } : null;
        },
        onSuccess: outcome => {
            backupRenderImportResult(result, outcome.body || {}, outcome.state);
            backupLoadRestoreStatus();
        }
    });
}

// Pending / last restore outcome. A server without the endpoint (404) shows nothing.
async function backupLoadRestoreStatus(note) {
    const box = document.getElementById('backup-restore-status');
    if (!box) return null;
    let data = null;
    try {
        const resp = await fetch('/api/backup/restore-status');
        if (!resp.ok) return null;
        data = await resp.json();
    } catch (_) {
        return null;
    }
    if (!data || typeof data !== 'object' || !box.isConnected) return null;
    box.replaceChildren();
    const fmt = value => {
        const d = new Date(value);
        return isNaN(d.getTime()) ? String(value || '') : d.toLocaleString();
    };
    // mode: false = text only, true = restart + discard, 'confirm' = confirm + discard
    const addLine = (state, text, mode) => {
        const line = document.createElement('div');
        line.className = 'backup-restore-status-line';
        const span = document.createElement('span');
        cfgActionResult.show(span, state, text);
        line.appendChild(span);
        if (mode === 'confirm') {
            const confirmBtn = document.createElement('button');
            confirmBtn.type = 'button';
            confirmBtn.id = 'backup-confirm-btn';
            confirmBtn.className = 'btn-save backup-restart-btn';
            confirmBtn.textContent = t('config.backup.confirm_restore');
            confirmBtn.addEventListener('click', () => backupConfirmPending(confirmBtn, data.id));
            line.appendChild(confirmBtn);
        }
        if (mode) {
            if (mode !== 'confirm') line.appendChild(backupRestartButton());
            const discard = document.createElement('button');
            discard.type = 'button';
            discard.id = 'backup-discard-btn';
            discard.className = 'btn-save backup-restart-btn';
            discard.textContent = t('config.backup.discard_pending');
            discard.addEventListener('click', () => backupDiscardPending(discard));
            line.appendChild(discard);
        }
        box.appendChild(line);
    };
    if (data.pending) {
        const awaiting = data.awaiting_confirmation === true;
        addLine('warning', t('config.backup.restore_pending_since', { time: fmt(data.pending_created_at) }), awaiting ? 'confirm' : true);
        if (awaiting) {
            const intro = document.createElement('div');
            intro.className = 'backup-security-intro';
            intro.textContent = t('config.backup.security_changes_title') + ' ' + t('config.backup.security_changes_intro');
            box.appendChild(intro);
            box.appendChild(backupSecurityChangesList(data.security_changes));
        }
    }
    const last = data.last;
    const RECENT_MS = 7 * 24 * 3600 * 1000;
    if (last && typeof last === 'object') {
        const when = new Date(last.applied_at).getTime();
        if (!isNaN(when) && Date.now() - when <= RECENT_MS) {
            const kind = last.status === 'applied' ? 'applied' : (last.status === 'rolled_back' ? 'rolled_back' : 'failed');
            const state = kind === 'applied' ? 'success' : (kind === 'rolled_back' ? 'warning' : 'error');
            let text = t('config.backup.last_restore_' + kind, { time: fmt(last.applied_at) });
            if (last.message) text += ' ' + String(last.message);
            addLine(state, text, false);
            if (last.desktop) {
                const block = backupDesktopBlock(last.desktop, false);
                block.classList.add('backup-desktop-status');
                box.appendChild(block);
            }
        }
    }
    if (note && note.text) addLine(note.state, note.text, false);
    box.classList.toggle('is-hidden', !box.childNodes.length);
    return data;
}

// Drops a restore that is staged for the next start. Older servers (404/405) answer
// without the endpoint; that is reported, not thrown.
async function backupDiscardPending(btn) {
    if (!(await showConfirm(t('config.backup.discard_confirm_title'), t('config.backup.discard_confirm_message')))) return { skipped: 'cancelled' };
    let note = null;
    const outcome = await cfgActionResult(btn, () => fetch('/api/backup/restore-status', { method: 'DELETE' }), {
        pending: t('config.backup.discarding'),
        success: t('config.backup.discard_done'),
        warning: t('config.backup.discard_nothing'),
        failure: t('config.common.error'),
        interpret: o => {
            if (o.httpStatus === 404 || o.httpStatus === 405) return { state: 'error', reason: t('config.backup.discard_unsupported') };
            if (o.state === 'success' && o.body && o.body.discarded === false) return { state: 'warning', reason: '' };
            return null;
        },
        reasonText: backupImportReason
    });
    if (outcome && outcome.state === 'success') note = { state: 'success', text: t('config.backup.discard_done') };
    else if (outcome && outcome.state === 'warning') note = { state: 'warning', text: t('config.backup.discard_nothing') };
    else if (outcome && outcome.state === 'error') note = { state: 'error', text: outcome.reason || t('config.common.error') };
    await backupLoadRestoreStatus(note);
    return outcome;
}

// Confirms the security changes of the staged restore; the restart button
// appears afterwards. Older servers (404/405) are reported, not thrown.
async function backupConfirmPending(btn, id) {
    if (!(await showConfirm(t('config.backup.confirm_dialog_title'), t('config.backup.confirm_dialog_message')))) return { skipped: 'cancelled' };
    const outcome = await cfgActionResult(btn, () => fetch('/api/backup/restore-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'confirm', id: id })
    }), {
        pending: t('config.backup.confirming'),
        success: t('config.backup.confirm_done'),
        failure: t('config.common.error'),
        reasonText: backupImportReason
    });
    let note = null;
    if (outcome && outcome.state === 'error') note = { state: 'error', text: t('config.common.error') + ' ' + (outcome.reason || '') };
    await backupLoadRestoreStatus(note);
    return outcome;
}
