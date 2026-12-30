// AuraGo – Cheat Sheets page logic

let sheetsData = [];
let viewMode = localStorage.getItem('cheatsheets-view-mode') || 'auto'; // 'grid' | 'list' | 'auto'
let expandedCards = new Set(); // Track expanded card IDs
let currentAttachments = []; // Saved attachments for the currently edited sheet
let pendingAttachments = [];  // Staged attachments for an unsaved new sheet
let knowledgePickerSelection = new Set(); // Selected knowledge files in picker
let currentCheatTab = localStorage.getItem('cheatsheets-tab') || 'user'; // 'user' | 'agent'
let cheatsheetSearchQuery = '';

// ── Init ─────────────────────────────────────────────────
/** Fills static [data-pw-icon] placeholders with the shared inline icons. */
function hydratePwIcons(root) {
    (root || document).querySelectorAll('[data-pw-icon]').forEach((el) => {
        el.innerHTML = pwIcon(el.getAttribute('data-pw-icon'));
    });
}

document.addEventListener('DOMContentLoaded', () => {
    hydratePwIcons();
    updateViewToggle();
    loadSheets();
    bindCheatsheetChrome();
});

function bindCheatsheetChrome() {
    document.getElementById('btn-create')?.addEventListener('click', () => openCreate());
    document.getElementById('cheatsheets-search')?.addEventListener('input', () => filterCheatsheets());
    document.getElementById('attachment-upload')?.addEventListener('click', () => document.getElementById('attachment-file-input').click());
    document.querySelectorAll('[data-clear-search]').forEach(button => button.addEventListener('click', () => {
        const search = document.getElementById('cheatsheets-search');
        search.value = '';
        filterCheatsheets();
        search.focus();
    }));
    document.querySelectorAll('#view-toggle [data-view-mode]').forEach((btn) => {
        btn.addEventListener('click', () => setViewMode(btn.dataset.viewMode));
    });
    document.querySelectorAll('[data-cheat-tab]').forEach((btn) => {
        btn.addEventListener('click', () => switchCheatTab(btn.dataset.cheatTab));
    });
}

// ── API ──────────────────────────────────────────────────
async function api(path, options = {}) {
    const resp = await fetch('/api/cheatsheets' + path, {
        headers: { 'Content-Type': 'application/json' },
        ...options
    });
    if (!resp.ok) {
        const err = await resp.json().catch(() => ({ error: resp.statusText }));
        throw new Error(err.error || resp.statusText);
    }
    return resp.json();
}

// ── Load Data ────────────────────────────────────────────
async function loadSheets() {
    try {
        sheetsData = (await api('')) || [];
        setSheetsLoading(false);
        renderSheets();
    } catch (e) {
        setSheetsLoading(false);
        showToast(t('cheatsheets.error') + ': ' + e.message, 'error');
    }
}

function setSheetsLoading(loading) {
    ['user', 'agent'].forEach(function (group) {
        const el = document.getElementById('sheets-loading-' + group);
        if (el) el.classList.toggle('is-hidden', !loading);
    });
}

// ── View Mode Functions ──────────────────────────────────
function getEffectiveViewMode() {
    if (viewMode !== 'auto') return viewMode;
    return sheetsData.length > 8 ? 'list' : 'grid';
}

function setViewMode(mode) {
    viewMode = mode;
    localStorage.setItem('cheatsheets-view-mode', mode);
    renderSheets();
    updateViewToggle();
}

function updateViewToggle() {
    const effective = getEffectiveViewMode();
    document.querySelectorAll('#view-toggle button').forEach(btn => {
        const isActive = (viewMode === 'auto' && btn.dataset.mode === effective) ||
                        (viewMode !== 'auto' && btn.dataset.mode === viewMode);
        btn.classList.toggle('active', isActive);
    });
}

function toggleCardExpand(id) {
    if (expandedCards.has(id)) {
        expandedCards.delete(id);
    } else {
        expandedCards.add(id);
    }
    renderSheets();
}

// ── Tab Switching ────────────────────────────────────────
function switchCheatTab(tab) {
    currentCheatTab = tab;
    localStorage.setItem('cheatsheets-tab', tab);

    document.querySelectorAll('.cheatsheet-tab, .pw-tab').forEach(function (btn) {
        btn.classList.remove('active');
        btn.setAttribute('aria-selected', 'false');
    });
    document.querySelectorAll('.cheatsheet-panel').forEach(function (panel) {
        panel.classList.remove('active');
    });

    const activeTab = document.getElementById('tab-' + tab);
    const activePanel = document.getElementById('panel-' + tab);
    if (activeTab) { activeTab.classList.add('active'); activeTab.setAttribute('aria-selected', 'true'); }
    if (activePanel) { activePanel.classList.add('active'); }
}

// ── Render ───────────────────────────────────────────────
function renderSheets() {
    const mode = getEffectiveViewMode();
    const query = cheatsheetSearchQuery.trim().toLowerCase();
    const matchesQuery = (sheet) => {
        if (!query) return true;
        const haystack = `${sheet.name || ''} ${sheet.content || ''}`.toLowerCase();
        return haystack.includes(query);
    };
    for (const group of ['user', 'agent']) {
        const all = sheetsData.filter(s => (s.created_by === 'agent') === (group === 'agent'));
        const matches = all.filter(matchesQuery);
        renderSheetGroup(group, matches, mode);
        setGroupCount(group, query ? `${matches.length} / ${all.length}` : all.length);
    }
    updateViewToggle();
    switchCheatTab(currentCheatTab);
    bindSheetActionEvents();
}

function filterCheatsheets() {
    const input = document.getElementById('cheatsheets-search');
    cheatsheetSearchQuery = input ? input.value : '';
    renderSheets();
}

function renderSheetGroup(groupKey, sheets, mode) {
    const grid = document.getElementById(`sheets-grid-${groupKey}`);
    const empty = document.getElementById(`sheets-empty-${groupKey}`);
    grid.classList.toggle('list-view', mode === 'list');

    if (!sheets || sheets.length === 0) {
        grid.innerHTML = '';
        const query = cheatsheetSearchQuery.trim();
        const title = empty.querySelector('h3');
        title.textContent = query ? t('common.no_results_for', { query }) : t('cheatsheets.empty_title');
        empty.querySelector('p').classList.toggle('is-hidden', !!query);
        empty.querySelector('[data-clear-search]').classList.toggle('is-hidden', !query);
        empty.classList.remove('is-hidden');
        return;
    }

    empty.classList.add('is-hidden');
    grid.innerHTML = mode === 'list'
        ? sheets.map(s => renderSheetCompact(s)).join('')
        : sheets.map(s => renderSheetGrid(s)).join('');
}

function setGroupCount(groupKey, count) {
    const badge = document.getElementById(`sheets-count-${groupKey}`);
    const header = document.getElementById(`sheets-header-count-${groupKey}`);
    if (badge) badge.textContent = count;
    if (header) header.textContent = count;
}

// Compact List View
function renderSheetCompact(s) {
    const statusLabel = s.active ? t('cheatsheets.active') : t('cheatsheets.inactive');
    const statusIcon = `<span class="pw-badge" data-status="${s.active ? 'ok' : 'idle'}">${esc(statusLabel)}</span>`;
    const creatorIcon = s.created_by === 'agent' ? pwIcon('bot') : '';
    const lockIcon = s.delete_locked ? pwIcon('lock') : '';
    const abstract = s.abstract || (s.content || '').substring(0, 120).replace(/\n/g, ' ');
    const creatorTitle = s.created_by === 'agent'
        ? esc(t('cheatsheets.created_by_agent'))
        : esc(t('cheatsheets.created_by_user'));

    return `
        <div class="card-compact" title="${esc(abstract)}" onclick="if(event.target.closest('.card-actions')) return; openEdit('${escJs(s.id)}')">
            <span class="card-icon">${statusIcon}</span>
            <span class="card-name">${esc(s.name)}</span>
            ${creatorIcon ? `<span class="card-icon" title="${creatorTitle}">${creatorIcon}</span>` : ''}
            ${lockIcon ? `<span class="card-icon" title="${esc(t('cheatsheets.delete_locked'))}">${lockIcon}</span>` : ''}
            <div class="card-actions" onclick="event.stopPropagation()">
                <button class="btn btn-sm btn-secondary" onclick="openEdit('${escJs(s.id)}')" title="${esc(t('cheatsheets.edit'))}" aria-label="${esc(t('cheatsheets.edit'))}">${pwIcon('edit')}</button>
                <button class="btn btn-sm ${s.active ? 'btn-secondary' : 'btn-primary'}" onclick="toggleActive('${escJs(s.id)}', ${!s.active})" title="${s.active ? esc(t('cheatsheets.deactivate')) : esc(t('cheatsheets.activate'))}" aria-label="${s.active ? esc(t('cheatsheets.deactivate')) : esc(t('cheatsheets.activate'))}">${pwIcon(s.active ? 'pause' : 'play')}</button>
                ${s.delete_locked ? '' : `<button class="btn btn-sm btn-danger" data-action="delete-sheet" data-sheet-id="${esc(s.id)}" data-sheet-name="${esc(s.name)}" title="${esc(t('cheatsheets.delete'))}" aria-label="${esc(t('cheatsheets.delete'))}">${pwIcon('trash')}</button>`}
            </div>
        </div>
    `;
}

// Grid View (Expandable)
function renderSheetGrid(s) {
    const isExpanded = expandedCards.has(s.id);
    const statusBadge = s.active
        ? `<span class="badge badge-active">${esc(t('cheatsheets.active'))}</span>`
        : `<span class="badge badge-inactive">${esc(t('cheatsheets.inactive'))}</span>`;
    const creatorBadge = s.created_by === 'agent'
        ? `<span class="badge badge-agent">${pwIcon('bot')} ${esc(t('cheatsheets.group_agent'))}</span>`
        : '';
    const attachBadge = (s.attachment_count > 0)
        ? `<span class="badge badge-attachment">${pwIcon('paperclip')} ${s.attachment_count}</span>`
        : '';
    const lockBadge = s.delete_locked ? `<span class="badge badge-locked">${pwIcon('lock')} ${esc(t('cheatsheets.delete_locked'))}</span>` : '';
    const usageBadge = `<span class="badge badge-usage">${esc(t('cheatsheets.usage_count', { count: s.usage_count || 0 }))}</span>`;
    const abstract = esc(s.abstract || '');
    const preview = esc((s.content || '').substring(0, 150).replace(/\n/g, ' '));
    const updated = s.updated_at ? timeAgo(s.updated_at) : '';
    const expires = s.expires_at ? timeAgo(s.expires_at) : '';

    return `
        <div class="card card-expanded ${isExpanded ? 'expanded' : ''}">
            <div class="card-header" onclick="toggleCardExpand('${escJs(s.id)}')">
                <span class="card-toggle">▶</span>
                <div class="card-header-content">
                    <div class="card-title">${esc(s.name)}</div>
                    ${abstract ? `<div class="card-abstract">${abstract}</div>` : ''}
                    <div class="card-badges">${statusBadge}${creatorBadge}${attachBadge}${usageBadge}${lockBadge}</div>
                </div>
            </div>
            <div class="card-body">
                <div class="card-preview">${preview || '<em>' + esc(t('cheatsheets.no_content')) + '</em>'}</div>
                ${updated ? `<div class="card-meta-line">${pwIcon('clock')} ${updated}</div>` : ''}
                ${expires && s.created_by === 'agent' ? `<div class="card-meta-line">${pwIcon('hourglass')} ${esc(t('cheatsheets.expires_at', { date: expires }))}</div>` : ''}
            </div>
            <div class="card-footer">
                <button class="btn btn-primary btn-sm" onclick="openEdit('${escJs(s.id)}')">${esc(t('cheatsheets.edit'))}</button>
                <button class="btn btn-secondary btn-sm" onclick="toggleActive('${escJs(s.id)}', ${!s.active})">${s.active ? esc(t('cheatsheets.deactivate')) : esc(t('cheatsheets.activate'))}</button>
                ${s.delete_locked ? '' : `<button class="btn btn-danger btn-sm" data-action="delete-sheet" data-sheet-id="${esc(s.id)}" data-sheet-name="${esc(s.name)}">${esc(t('cheatsheets.delete'))}</button>`}
            </div>
        </div>
    `;
}

// ── Create / Edit ────────────────────────────────────────
function openCreate() {
    document.getElementById('sheet-id').value = '';
    document.getElementById('sheet-name').value = '';
    document.getElementById('sheet-content').value = '';
    document.getElementById('sheet-abstract').value = '';
    document.getElementById('sheet-active').checked = true;
    document.getElementById('sheet-delete-locked').checked = false;
    document.getElementById('sheet-metadata-panel').classList.add('is-hidden');
    document.getElementById('modal-title').textContent = t('cheatsheets.create_new');
    currentAttachments = [];
    pendingAttachments = [];
    renderAttachments();
    switchEditorTab('edit');
    openModal('edit-modal');
    document.getElementById('sheet-name').focus();
}

async function openEdit(id) {
    // Fetch full sheet data (includes attachments array)
    let s;
    try {
        s = await api('/' + id);
    } catch (e) {
        showToast(t('cheatsheets.error') + ': ' + e.message, 'error');
        return;
    }
    document.getElementById('sheet-id').value = s.id;
    document.getElementById('sheet-name').value = s.name;
    document.getElementById('sheet-content').value = s.content;
    document.getElementById('sheet-abstract').value = s.abstract || '';
    document.getElementById('sheet-active').checked = s.active;
    document.getElementById('sheet-delete-locked').checked = !!s.delete_locked;
    renderMetadata(s);
    document.getElementById('modal-title').textContent = t('cheatsheets.edit_sheet');
    currentAttachments = s.attachments || [];
    pendingAttachments = [];
    renderAttachments();
    switchEditorTab('edit');
    openModal('edit-modal');
    document.getElementById('sheet-name').focus();
}

async function saveSheet() {
    const id = document.getElementById('sheet-id').value;
    const name = document.getElementById('sheet-name').value.trim();
    const content = document.getElementById('sheet-content').value;
    const abstract = document.getElementById('sheet-abstract').value.trim();
    const active = document.getElementById('sheet-active').checked;
    const delete_locked = document.getElementById('sheet-delete-locked').checked;

    if (!name) {
        document.getElementById('sheet-name').focus();
        showToast(t('cheatsheets.name_required'), 'warning');
        return;
    }

    try {
        let targetId = id;
        if (id) {
            await api('/' + id, {
                method: 'PUT',
                body: JSON.stringify({ name, content, abstract, active, delete_locked })
            });
        } else {
            const created = await api('', {
                method: 'POST',
                body: JSON.stringify({ name, content, abstract, delete_locked })
            });
            targetId = created.id;
        }
        // Upload any staged pending attachments
        for (const p of pendingAttachments) {
            try {
                if (p.source === 'upload') {
                    const blob = new Blob([p.content], { type: 'text/plain' });
                    const file = new File([blob], p.filename, { type: 'text/plain' });
                    const form = new FormData();
                    form.append('file', file);
                    const resp = await fetch(`/api/cheatsheets/${targetId}/attachments`, { method: 'POST', body: form });
                    if (!resp.ok) {
                        const err = await resp.json().catch(() => ({ error: resp.statusText }));
                        showToast(`${p.filename}: ${err.error}`, 'warning');
                    }
                } else {
                    const resp = await fetch(`/api/cheatsheets/${targetId}/attachments`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ source: 'knowledge', filename: p.filename })
                    });
                    if (!resp.ok) {
                        const err = await resp.json().catch(() => ({ error: resp.statusText }));
                        showToast(`${p.filename}: ${err.error}`, 'warning');
                    }
                }
            } catch (e) {
                showToast(`${p.filename}: ${e.message}`, 'warning');
            }
        }
        pendingAttachments = [];
        closeModal('edit-modal');
        showToast(t('cheatsheets.saved'), 'success');
        await loadSheets();
    } catch (e) {
        showToast(t('cheatsheets.error') + ': ' + e.message, 'error');
    }
}

function renderMetadata(s) {
    const panel = document.getElementById('sheet-metadata-panel');
    if (!panel) return;
    panel.classList.remove('is-hidden');
    document.getElementById('sheet-meta-created').textContent = s.created_at ? formatDateTime(s.created_at) : '—';
    document.getElementById('sheet-meta-usage').textContent = t('cheatsheets.usage_count', { count: s.usage_count || 0 });
    document.getElementById('sheet-meta-last-used').textContent = s.last_used_at ? formatDateTime(s.last_used_at) : t('cheatsheets.never_used');
    const expiresRow = document.getElementById('sheet-meta-expires-row');
    if (s.created_by === 'agent' && s.expires_at) {
        expiresRow.classList.remove('is-hidden');
        document.getElementById('sheet-meta-expires').textContent = formatDateTime(s.expires_at);
    } else {
        expiresRow.classList.add('is-hidden');
    }
}

function formatDateTime(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value || '—';
    return date.toLocaleString();
}

// ── Toggle Active ────────────────────────────────────────
async function toggleActive(id, newState) {
    try {
        await api('/' + id, {
            method: 'PUT',
            body: JSON.stringify({ active: newState })
        });
        showToast(t('cheatsheets.saved'), 'success');
        await loadSheets();
    } catch (e) {
        showToast(t('cheatsheets.error') + ': ' + e.message, 'error');
    }
}

// ── Delete ───────────────────────────────────────────────
async function requestDelete(id, name) {
    await showConfirmDialog({
        title: t('cheatsheets.confirm_delete'),
        message: t('cheatsheets.delete_prompt', { name: '"' + name + '"' }),
        danger: true,
        confirmText: t('cheatsheets.delete'),
        cancelText: t('cheatsheets.cancel'),
        onConfirm: async () => {
            try {
                await api('/' + id, { method: 'DELETE' });
            } catch (e) {
                showToast(t('cheatsheets.error') + ': ' + e.message, 'error');
                return false;
            }
            showToast(t('cheatsheets.deleted'), 'success');
            await loadSheets();
            return true;
        }
    });
}

function bindSheetActionEvents() {
    document.querySelectorAll('[data-action="delete-sheet"]').forEach(function (btn) {
        btn.addEventListener('click', function (event) {
            event.preventDefault();
            event.stopPropagation();
            requestDelete(btn.dataset.sheetId || '', btn.dataset.sheetName || '');
        });
    });
}

// ── Editor Preview ───────────────────────────────────────
function switchEditorTab(tab) {
    document.querySelectorAll('.editor-tab').forEach(el =>
        el.classList.toggle('active', el.dataset.editorTab === tab)
    );
    const editor = document.getElementById('sheet-content');
    const preview = document.getElementById('sheet-preview');
    if (tab === 'edit') {
        editor.classList.remove('is-hidden');
        preview.classList.add('is-hidden');
    } else {
        editor.classList.add('is-hidden');
        preview.classList.remove('is-hidden');
        preview.innerHTML = renderMarkdown(editor.value);
    }
}

// Simple markdown renderer (no external deps)
function renderMarkdown(md) {
    if (!md) return '<em>' + esc(t('cheatsheets.no_content')) + '</em>';
    let html = esc(md);
    // Code blocks
    html = html.replace(/```(\w*)\n([\s\S]*?)```/g, '<pre><code>$2</code></pre>');
    // Inline code
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
    // Headers
    html = html.replace(/^### (.+)$/gm, '<h3>$1</h3>');
    html = html.replace(/^## (.+)$/gm, '<h2>$1</h2>');
    html = html.replace(/^# (.+)$/gm, '<h1>$1</h1>');
    // Bold / Italic
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');
    // Blockquote
    html = html.replace(/^&gt; (.+)$/gm, '<blockquote>$1</blockquote>');
    // Unordered lists
    html = html.replace(/^[*-] (.+)$/gm, '<li>$1</li>');
    html = html.replace(/(<li>.*<\/li>\n?)+/g, '<ul>$&</ul>');
    // Ordered lists
    html = html.replace(/^\d+\. (.+)$/gm, '<li>$1</li>');
    // Line breaks
    html = html.replace(/\n\n/g, '</p><p>');
    html = html.replace(/\n/g, '<br>');
    return '<p>' + html + '</p>';
}

// ── Attachments ──────────────────────────────────────────

const MAX_ATTACHMENT_CHARS = 25000;

function renderAttachments() {
    const list = document.getElementById('attachments-list');
    const counter = document.getElementById('attachment-char-counter');
    const savedChars = currentAttachments.reduce((sum, a) => sum + (a.char_count || 0), 0);
    const pendingChars = pendingAttachments.reduce((sum, a) => sum + (a.charCount || 0), 0);
    const totalChars = savedChars + pendingChars;

    counter.textContent = `${totalChars.toLocaleString()} / ${MAX_ATTACHMENT_CHARS.toLocaleString()} ${t('cheatsheets.characters')}`;
    counter.classList.toggle('over-limit', totalChars > MAX_ATTACHMENT_CHARS);

    const allItems = [
        ...currentAttachments.map(a => ({ ...a, isPending: false, displayId: a.id })),
        ...pendingAttachments.map(a => ({ ...a, char_count: a.charCount, isPending: true, displayId: a.localId }))
    ];

    if (allItems.length === 0) {
        list.innerHTML = `<div class="attachments-empty">${esc(t('cheatsheets.no_attachments'))}</div>`;
        return;
    }

    list.innerHTML = allItems.map(a => {
        const sourceIcon = pwIcon(a.isPending ? 'hourglass' : (a.source === 'knowledge' ? 'book' : 'paperclip'));
        return `
            <div class="attachment-item${a.isPending ? ' attachment-pending' : ''}">
                <span class="attachment-icon">${sourceIcon}</span>
                <span class="attachment-name" title="${esc(a.filename)}">${esc(a.filename)}</span>
                <span class="attachment-size">${(a.char_count || a.charCount || 0).toLocaleString()} ${esc(t('cheatsheets.characters'))}</span>
                <button type="button" class="btn btn-sm btn-danger attachment-remove" data-attachment-id="${esc(a.displayId)}" title="${esc(t('cheatsheets.remove_attachment'))}" aria-label="${esc(t('cheatsheets.remove_attachment'))} ${esc(a.filename)}">${pwIcon('x')}</button>
            </div>`;
    }).join('');
    list.querySelectorAll('.attachment-remove').forEach(button => {
        button.addEventListener('click', () => removeAttachment(button.dataset.attachmentId));
    });
}

async function uploadAttachment(input) {
    const file = input.files[0];
    if (!file) return;
    input.value = ''; // reset for re-upload of same file

    const ext = file.name.toLowerCase().split('.').pop();
    if (ext !== 'txt' && ext !== 'md') {
        showToast(t('cheatsheets.invalid_file_type'), 'warning');
        return;
    }

    const csID = document.getElementById('sheet-id').value;
    if (!csID) {
        // No ID yet — buffer locally until the sheet is saved
        try {
            const content = await file.text();
            const charCount = [...content].length;
            const totalChars = currentAttachments.reduce((s, a) => s + (a.char_count || 0), 0)
                             + pendingAttachments.reduce((s, a) => s + (a.charCount || 0), 0);
            if (totalChars + charCount > MAX_ATTACHMENT_CHARS) {
                showToast(t('cheatsheets.char_limit_exceeded') || `Attachment exceeds the ${MAX_ATTACHMENT_CHARS.toLocaleString()} character limit.`, 'warning');
                return;
            }
            pendingAttachments.push({
                localId: 'p-' + Date.now() + '-' + Math.random().toString(36).slice(2),
                filename: file.name,
                source: 'upload',
                content,
                charCount,
                isPending: true
            });
            renderAttachments();
        } catch (e) {
            showToast((t('cheatsheets.error')) + ': ' + e.message, 'error');
        }
        return;
    }

    // Existing sheet — upload immediately
    const form = new FormData();
    form.append('file', file);

    try {
        const resp = await fetch(`/api/cheatsheets/${csID}/attachments`, {
            method: 'POST',
            body: form
        });
        if (!resp.ok) {
            const err = await resp.json().catch(() => ({ error: resp.statusText }));
            throw new Error(err.error || resp.statusText);
        }
        const attachment = await resp.json();
        currentAttachments.push(attachment);
        renderAttachments();
        showToast(t('cheatsheets.attachment_added'), 'success');
    } catch (e) {
        showToast((t('cheatsheets.error')) + ': ' + e.message, 'error');
    }
}

async function removeAttachment(attachmentID) {
    const list = document.getElementById('attachments-list');
    const buttons = Array.from(list.querySelectorAll('.attachment-remove'));
    const index = buttons.findIndex(button => button.dataset.attachmentId === attachmentID);
    const renderAfterRemoval = () => {
        const restore = index >= 0 && document.activeElement === buttons[index];
        renderAttachments();
        if (!restore) return;
        const remaining = list.querySelectorAll('.attachment-remove');
        (remaining[index] || remaining[index - 1] || document.getElementById('attachment-knowledge')).focus();
    };
    // Check if it's a pending (not yet saved) attachment
    const pendingIdx = pendingAttachments.findIndex(a => a.localId === attachmentID);
    if (pendingIdx !== -1) {
        pendingAttachments.splice(pendingIdx, 1);
        renderAfterRemoval();
        return;
    }

    const csID = document.getElementById('sheet-id').value;
    if (!csID) return;

    try {
        const resp = await fetch(`/api/cheatsheets/${csID}/attachments/${attachmentID}`, {
            method: 'DELETE'
        });
        if (!resp.ok) {
            const err = await resp.json().catch(() => ({ error: resp.statusText }));
            throw new Error(err.error || resp.statusText);
        }
        if (document.getElementById('sheet-id').value !== csID) return;
        currentAttachments = currentAttachments.filter(a => String(a.id) !== attachmentID);
        renderAfterRemoval();
        showToast(t('cheatsheets.attachment_removed'), 'success');
    } catch (e) {
        showToast((t('cheatsheets.error')) + ': ' + e.message, 'error');
    }
}

// ── Knowledge Picker ─────────────────────────────────────

async function openKnowledgePicker() {
    knowledgePickerSelection.clear();
    document.getElementById('btn-knowledge-confirm').disabled = true;

    const list = document.getElementById('knowledge-picker-list');
    list.innerHTML = `<div class="knowledge-picker-loading">${esc(t('cheatsheets.loading'))}</div>`;
    openModal('knowledge-picker-modal');

    try {
        const resp = await fetch('/api/knowledge');
        if (!resp.ok) throw new Error(resp.statusText);
        const files = await resp.json();

        // Filter to .txt and .md only
        const textFiles = files.filter(f => {
            const ext = (f.extension || '').toLowerCase();
            return ext === 'txt' || ext === 'md';
        });

        // Exclude already attached (saved and pending) filenames
        const attachedNames = new Set([
            ...currentAttachments.map(a => a.filename),
            ...pendingAttachments.map(a => a.filename)
        ]);
        const alreadyAttached = textFiles.filter(f => attachedNames.has(f.name));
        const available = textFiles.filter(f => !attachedNames.has(f.name));

        if (available.length === 0) {
            const key = textFiles.length ? 'cheatsheets.already_attached' : 'cheatsheets.no_knowledge_files';
            list.innerHTML = `<div class="knowledge-picker-empty">${esc(t(key))}</div>`;
            return;
        }

        list.innerHTML = [
            ...alreadyAttached.map(f => `
            <label class="knowledge-picker-item" aria-disabled="true">
                <input type="checkbox" value="${esc(f.name)}" disabled>
                <span class="knowledge-picker-name">${esc(f.name)}</span>
                <span class="knowledge-picker-attached">${esc(t('cheatsheets.file_already_attached'))}</span>
                <span class="knowledge-picker-size">${formatFileSize(f.size)}</span>
            </label>
        `),
            ...available.map(f => `
            <label class="knowledge-picker-item">
                <input type="checkbox" value="${esc(f.name)}" onchange="toggleKnowledgePick(this)">
                <span class="knowledge-picker-name">${esc(f.name)}</span>
                <span class="knowledge-picker-size">${formatFileSize(f.size)}</span>
            </label>
        `)
        ].join('');
    } catch (e) {
        list.innerHTML = `<div class="knowledge-picker-empty">${esc((t('cheatsheets.error')) + ': ' + e.message)}</div>`;
    }
}

function toggleKnowledgePick(checkbox) {
    if (checkbox.checked) {
        knowledgePickerSelection.add(checkbox.value);
    } else {
        knowledgePickerSelection.delete(checkbox.value);
    }
    document.getElementById('btn-knowledge-confirm').disabled = knowledgePickerSelection.size === 0;
}

async function confirmKnowledgePick() {
    if (knowledgePickerSelection.size === 0) return;

    const csID = document.getElementById('sheet-id').value;
    let added = 0;

    if (!csID) {
        // No ID yet — buffer as pending attachments
        for (const filename of knowledgePickerSelection) {
            try {
                const resp = await fetch(`/api/knowledge/${encodeURIComponent(filename)}?inline=1`);
                if (!resp.ok) {
                    showToast(`${filename}: ${resp.statusText}`, 'warning');
                    continue;
                }
                const content = await resp.text();
                const charCount = [...content].length;
                const totalChars = currentAttachments.reduce((s, a) => s + (a.char_count || 0), 0)
                                 + pendingAttachments.reduce((s, a) => s + (a.charCount || 0), 0);
                if (totalChars + charCount > MAX_ATTACHMENT_CHARS) {
                    showToast(`${filename}: ${t('cheatsheets.char_limit_exceeded')}`, 'warning');
                    continue;
                }
                pendingAttachments.push({
                    localId: 'p-' + Date.now() + '-' + Math.random().toString(36).slice(2),
                    filename,
                    source: 'knowledge',
                    content,
                    charCount,
                    isPending: true
                });
                added++;
            } catch (e) {
                showToast(`${filename}: ${e.message}`, 'error');
            }
        }
        closeModal('knowledge-picker-modal');
        renderAttachments();
        if (added > 0) {
            showToast(t(added === 1 ? 'cheatsheets.attachment_added' : 'cheatsheets.attachments_added', { count: added }), 'success');
        }
        return;
    }

    // Existing sheet — upload immediately
    for (const filename of knowledgePickerSelection) {
        try {
            const resp = await fetch(`/api/cheatsheets/${csID}/attachments`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ source: 'knowledge', filename })
            });
            if (!resp.ok) {
                const err = await resp.json().catch(() => ({ error: resp.statusText }));
                showToast(`${filename}: ${err.error || resp.statusText}`, 'error');
                continue;
            }
            const attachment = await resp.json();
            currentAttachments.push(attachment);
            added++;
        } catch (e) {
            showToast(`${filename}: ${e.message}`, 'error');
        }
    }

    closeModal('knowledge-picker-modal');
    renderAttachments();
    if (added > 0) {
        showToast(t(added === 1 ? 'cheatsheets.attachment_added' : 'cheatsheets.attachments_added', { count: added }), 'success');
    }
}

function formatFileSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}
