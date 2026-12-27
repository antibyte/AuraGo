/* AuraGo – Knowledge Center JavaScript */
/* global t, showToast, openModal, closeModal, showConfirmDialog */

// ═══════════════════════════════════════════════════════════════
// STATE
// ═══════════════════════════════════════════════════════════════
let allContacts = [];
let allFiles = [];
let allDevices = [];
let allCredentials = [];
let contactSearchTimer = null;
let previewResetTimer = null;
let pendingCredentialCertificateText = '';
let lastFocusedTrigger = null;

const sortState = {
    contacts: { col: 'name', dir: 'asc' },
    files: { col: 'name', dir: 'asc' },
    devices: { col: 'name', dir: 'asc' },
    credentials: { col: 'name', dir: 'asc' },
};

// PDF preview state
let pdfDoc = null;
let pdfCurrentPage = 1;
let pdfScale = 1.2;
// pdf.min.js is an ES-module shim that sets window.pdfjsLib (and its own versioned workerSrc),
// so it is imported lazily at preview time instead of loaded as a classic script.
let pdfLibPromise = null;
function loadPdfLib() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (!pdfLibPromise) {
        pdfLibPromise = import('/js/vendor/pdf.min.js').then(() => window.pdfjsLib).catch(err => {
            pdfLibPromise = null;
            throw err;
        });
    }
    return pdfLibPromise;
}

// ═══════════════════════════════════════════════════════════════
// INIT
// ═══════════════════════════════════════════════════════════════
/** Fills static [data-pw-icon] placeholders with the shared inline icons. */
function hydratePwIcons(root) {
    (root || document).querySelectorAll('[data-pw-icon]').forEach((el) => {
        el.innerHTML = pwIcon(el.getAttribute('data-pw-icon'));
    });
}

document.addEventListener('DOMContentLoaded', () => {
    hydratePwIcons();
    loadContacts();
    loadFiles();
    loadDevices();
    loadCredentials();
    restoreKnowledgeTab();
    initKeyboardNav();
    initSortableHeaders();
    initDropZone();
    bindKnowledgeChrome();
    window.addEventListener('hashchange', onHashChange);
});

function bindKnowledgeChrome() {
    document.querySelectorAll('[data-kc-tab]').forEach((btn) => {
        btn.addEventListener('click', () => switchKCTab(btn.dataset.kcTab));
    });

    const searchHandlers = {
        contacts: debounceContactSearch,
        files: filterFiles,
        devices: filterDevices,
        credentials: filterCredentials,
        appointments: debounceAppointmentSearch,
        todos: debounceTodoSearch,
    };
    document.querySelectorAll('[data-kc-search]').forEach((input) => {
        const handler = searchHandlers[input.dataset.kcSearch];
        if (typeof handler === 'function') {
            input.addEventListener('input', handler);
        }
    });

    const panelActions = {
        'open-contact': openContactModal,
        'open-device': openDeviceModal,
        'open-credential': openCredentialModal,
        'open-appointment': openAppointmentModal,
        'open-todo': openTodoModal,
    };
    document.querySelectorAll('[data-kc-action]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const handler = panelActions[btn.dataset.kcAction];
            if (typeof handler === 'function') handler();
        });
    });
}

// ═══════════════════════════════════════════════════════════════
// TAB SWITCHING & NAVIGATION
// ═══════════════════════════════════════════════════════════════
const validTabs = ['contacts', 'files', 'devices', 'credentials', 'secrets', 'appointments', 'todos'];

function switchKCTab(tab) {
    if (!tab || !validTabs.includes(tab)) return;
    document.querySelectorAll('.kc-tab, .pw-tab').forEach(t => {
        t.classList.remove('active');
        t.setAttribute('aria-selected', 'false');
        t.setAttribute('tabindex', '-1');
    });
    document.querySelectorAll('.kc-panel').forEach(p => p.classList.remove('active'));

    const tabBtn = document.getElementById('tab-' + tab);
    const panel = document.getElementById('panel-' + tab);
    if (!tabBtn || !panel) return;

    tabBtn.classList.add('active');
    tabBtn.setAttribute('aria-selected', 'true');
    tabBtn.setAttribute('tabindex', '0');
    panel.classList.add('active');

    try {
        if (window.location.hash !== '#' + tab) {
            history.replaceState(null, '', '#' + tab);
        }
    } catch (error) {
        console.debug('Failed to set hash:', error);
    }

    if (tab === 'appointments' && typeof loadAppointments === 'function') {
        loadAppointments();
    } else if (tab === 'todos' && typeof loadTodos === 'function') {
        loadTodos();
    } else if (tab === 'secrets') {
        if (!window._secretsModuleLoaded) {
            window._secretsModuleLoaded = true;
            const s = document.createElement('script');
            s.src = '/cfg/secrets.js';
            s.onload = () => {
                if (typeof renderSecretsSection === 'function') {
                    renderSecretsSection({
                        key: 'secrets',
                        icon: 'lock',
                        label: window.t ? window.t('knowledge.tab_secrets') : 'Secrets',
                        container: 'secrets-section-content'
                    });
                }
            };
            document.head.appendChild(s);
        } else if (typeof renderSecretsSection === 'function') {
            renderSecretsSection({
                key: 'secrets',
                icon: 'lock',
                label: window.t ? window.t('knowledge.tab_secrets') : 'Secrets',
                container: 'secrets-section-content'
            });
        }
    }
}
window.switchKCTab = switchKCTab;

function restoreKnowledgeTab() {
    let tab = 'contacts';
    try {
        const hash = window.location.hash.slice(1);
        if (hash && validTabs.includes(hash) && document.getElementById('tab-' + hash) && document.getElementById('panel-' + hash)) {
            tab = hash;
        }
    } catch (error) {
        console.debug('Failed to restore knowledge tab:', error);
    }
    switchKCTab(tab);
}

function onHashChange() {
    const hash = window.location.hash.slice(1);
    if (hash && validTabs.includes(hash)) {
        switchKCTab(hash);
    }
}

// ═══════════════════════════════════════════════════════════════
// KEYBOARD NAVIGATION
// ═══════════════════════════════════════════════════════════════
function initKeyboardNav() {
    document.addEventListener('keydown', (e) => {
        if (e.defaultPrevented) return;
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
        if (e.key >= '1' && e.key <= '7') {
            const idx = parseInt(e.key) - 1;
            if (validTabs[idx]) {
                e.preventDefault();
                switchKCTab(validTabs[idx]);
            }
        }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            const currentTab = document.querySelector('.kc-tab.active');
            if (!currentTab || !currentTab.closest('.kc-tabs')?.contains(document.activeElement)) return;
            e.preventDefault();
            const idx = validTabs.indexOf(currentTab.id.replace('tab-', ''));
            const next = e.key === 'ArrowRight'
                ? (idx + 1) % validTabs.length
                : (idx - 1 + validTabs.length) % validTabs.length;
            switchKCTab(validTabs[next]);
            document.getElementById('tab-' + validTabs[next])?.focus();
        }
    });
}

// ═══════════════════════════════════════════════════════════════
// TAB COUNT UPDATES
// ═══════════════════════════════════════════════════════════════
function updateTabCount(tab, count) {
    const el = document.getElementById('count-' + tab);
    if (el) el.textContent = count;
}

function showKnowledgeEmpty(empty) {
    const tab = empty.id.replace(/-empty$/, '');
    const search = document.getElementById(tab + '-search');
    const filter = document.getElementById(tab + '-filter');
    const selected = filter?.value ? filter.selectedOptions[0]?.textContent : '';
    const query = [search.value.trim(), selected].filter(Boolean).join(' · ');
    const title = empty.querySelector('h3');
    title.textContent = query ? t('common.no_results_for', { query }) : t(title.dataset.i18n);
    empty.querySelectorAll('p, .kc-empty-cta').forEach(el => el.classList.toggle('is-hidden', !!query));
    let clear = empty.querySelector('[data-clear-filter]');
    if (!clear) {
        clear = document.createElement('button');
        clear.type = 'button';
        clear.className = 'btn btn-secondary';
        clear.dataset.clearFilter = tab;
        clear.textContent = t('common.clear_filters');
        clear.addEventListener('click', () => {
            if (filter) filter.value = '';
            search.value = '';
            search.dispatchEvent(new Event('input', { bubbles: true }));
            search.focus();
        });
        empty.appendChild(clear);
    }
    clear.classList.toggle('is-hidden', !query);
    empty.classList.remove('is-hidden');
}

function updateAllTabCounts() {
    updateTabCount('contacts', allContacts.length);
    updateTabCount('files', allFiles.length);
    updateTabCount('devices', allDevices.length);
    updateTabCount('credentials', allCredentials.length);
    updateTabCount('appointments', typeof allAppointments !== 'undefined' ? allAppointments.length : 0);
    updateTabCount('todos', typeof allTodos !== 'undefined' ? allTodos.length : 0);
}

// ═══════════════════════════════════════════════════════════════
// CONTACTS
// ═══════════════════════════════════════════════════════════════

function debounceContactSearch() {
    clearTimeout(contactSearchTimer);
    contactSearchTimer = setTimeout(() => loadContacts(), 300);
}

async function loadContacts() {
    const q = (document.getElementById('contacts-search')?.value || '').trim();
    const url = q ? '/api/contacts?q=' + encodeURIComponent(q) : '/api/contacts';
    showTableSkeleton('contacts-tbody', 5);
    try {
        const response = await fetch(url);
        if (!response.ok) throw new Error(response.statusText);
        const resp = await response.json();
        if (q !== (document.getElementById('contacts-search')?.value || '').trim()) return;
        allContacts = resp || [];
        renderContacts();
        if (!q) updateTabCount('contacts', allContacts.length);
    } catch (e) {
        console.error('Failed to load contacts:', e);
        showToast(t('common.error') + ': ' + e.message, 'error');
    }
}

function renderContacts() {
    const tbody = document.getElementById('contacts-tbody');
    const empty = document.getElementById('contacts-empty');
    const tableWrap = tbody.closest('.kc-table-wrap');

    if (!allContacts.length) {
        tbody.innerHTML = '';
        tableWrap.classList.add('is-hidden');
        showKnowledgeEmpty(empty);
        return;
    }
    tableWrap.classList.remove('is-hidden');
    empty.classList.add('is-hidden');

    const sorted = sortArray(allContacts, sortState.contacts);
    tbody.innerHTML = sorted.map(c => `
        <tr>
            <td class="kc-name">${esc(c.name)}</td>
            <td>${c.email ? '<a href="mailto:' + esc(c.email) + '">' + esc(c.email) + '</a>' : '—'}</td>
            <td>${esc(c.phone || '—')}</td>
            <td>${esc(c.mobile || '—')}</td>
            <td>${esc(c.relationship || '—')}</td>
            <td class="kc-actions">
                <button class="kc-icon-btn" onclick="editContact('${esc(c.id)}')" title="${t('common.btn_edit')}">${svgIcon('edit')}</button>
                <button class="kc-icon-btn kc-icon-btn-danger" onclick="askDeleteContact('${esc(c.id)}', '${esc(c.name)}')" title="${t('common.btn_delete')}">${svgIcon('delete')}</button>
            </td>
        </tr>
    `).join('');
}

function openContactModal(contact) {
    lastFocusedTrigger = document.activeElement;
    const title = document.getElementById('contact-modal-title');

    document.getElementById('contact-id').value = contact ? contact.id : '';
    document.getElementById('contact-name').value = contact ? contact.name : '';
    document.getElementById('contact-email').value = contact ? contact.email : '';
    document.getElementById('contact-phone').value = contact ? contact.phone : '';
    document.getElementById('contact-mobile').value = contact ? contact.mobile : '';
    document.getElementById('contact-address').value = contact ? contact.address : '';
    document.getElementById('contact-relationship').value = contact ? contact.relationship : '';
    document.getElementById('contact-notes').value = contact ? contact.notes : '';

    title.textContent = contact ? t('knowledge.contacts_edit') : t('knowledge.contacts_add');
    openModal('contact-modal');
}

function editContact(id) {
    const c = allContacts.find(x => x.id === id);
    if (c) openContactModal(c);
}

async function saveContact() {
    const id = document.getElementById('contact-id').value;
    const data = {
        name: document.getElementById('contact-name').value.trim(),
        email: document.getElementById('contact-email').value.trim(),
        phone: document.getElementById('contact-phone').value.trim(),
        mobile: document.getElementById('contact-mobile').value.trim(),
        address: document.getElementById('contact-address').value.trim(),
        relationship: document.getElementById('contact-relationship').value.trim(),
        notes: document.getElementById('contact-notes').value.trim(),
    };

    if (!data.name) {
        showToast(t('knowledge.error_name_required'), 'error');
        return;
    }

    try {
        let resp;
        if (id) {
            data.id = id;
            resp = await fetch('/api/contacts/' + encodeURIComponent(id), {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data),
            });
        } else {
            resp = await fetch('/api/contacts', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data),
            });
        }

        if (!resp.ok) {
            const err = await resp.text();
            throw new Error(err);
        }

        closeModal('contact-modal');
        showToast(t('common.success'), 'success');
        loadContacts();
    } catch (e) {
        console.error('Save contact failed:', e);
        showToast(t('common.error') + ': ' + e.message, 'error');
    }
}

function askDeleteContact(id, name) {
    return askDeleteKnowledgeItem('contact', id,
        t('knowledge.delete_confirm_contact').replace('{name}', name), {
            checkbox: {
                label: t('knowledge.contacts_delete_memories'),
                checked: false,
                hint: t('knowledge.contacts_delete_backups')
            }
        });
}

// ═══════════════════════════════════════════════════════════════
// KNOWLEDGE FILES
// ═══════════════════════════════════════════════════════════════

async function loadFiles() {
    showTableSkeleton('files-tbody', 3);
    try {
        const resp = await fetch('/api/knowledge').then(r => r.json());
        allFiles = resp || [];
        renderFiles();
        updateTabCount('files', allFiles.length);
    } catch (e) {
        console.error('Failed to load files:', e);
    }
}

function filterFiles() {
    renderFiles();
}

function renderFiles() {
    const tbody = document.getElementById('files-tbody');
    const empty = document.getElementById('files-empty');
    const tableWrap = tbody.closest('.kc-table-wrap');
    const q = (document.getElementById('files-search')?.value || '').toLowerCase();

    const filtered = q ? allFiles.filter(f => f.name.toLowerCase().includes(q)) : allFiles;

    if (!filtered.length) {
        tbody.innerHTML = '';
        tableWrap.classList.add('is-hidden');
        showKnowledgeEmpty(empty);
        return;
    }
    tableWrap.classList.remove('is-hidden');
    empty.classList.add('is-hidden');

    const sorted = sortArray(filtered, sortState.files);
    tbody.innerHTML = sorted.map(f => {
        const icon = fileIconSvg(f.name);
        const previewName = escAttr(f.name);
        return `
        <tr>
            <td>
                <a class="kc-file-link" href="#" data-file-preview>
                    <span class="kc-file-icon">${icon}</span><span>${esc(f.name)}</span>
                </a>
            </td>
            <td class="kc-size">${formatSize(f.size)}</td>
            <td>${formatDate(f.modified)}</td>
            <td class="kc-actions">
                <button class="kc-icon-btn" data-file-preview title="${t('knowledge.files_preview')}" aria-label="${t('knowledge.files_preview')} ${previewName}">${svgIcon('eye')}</button>
                <a class="kc-icon-btn" href="/api/knowledge/${encodeURIComponent(f.name)}" target="_blank" title="${t('knowledge.files_download')}" aria-label="${t('knowledge.files_download')} ${previewName}">${svgIcon('download')}</a>
                <button class="kc-icon-btn kc-icon-btn-danger" data-file-delete title="${t('common.btn_delete')}" aria-label="${t('common.btn_delete')} ${previewName}">${svgIcon('delete')}</button>
            </td>
        </tr>`;
    }).join('');
    tbody.querySelectorAll('tr').forEach((row, i) => {
        const filename = sorted[i].name;
        row.querySelectorAll('[data-file-preview]').forEach(control => control.addEventListener('click', event => {
            event.preventDefault();
            openFilePreview(filename);
        }));
        row.querySelector('[data-file-delete]').addEventListener('click', () => askDeleteFile(filename));
    });
}

function openFilePreview(name) {
    const title = document.getElementById('file-preview-title');
    const subtitle = document.getElementById('file-preview-subtitle');
    const frame = document.getElementById('file-preview-frame');
    const textEl = document.getElementById('file-preview-text');
    const imgWrap = document.getElementById('file-preview-img-wrap');
    const imgEl = document.getElementById('file-preview-img');
    const fallback = document.getElementById('file-preview-fallback');
    const fallbackTitle = document.getElementById('file-preview-fallback-title');
    const fallbackText = document.getElementById('file-preview-fallback-text');
    const download = document.getElementById('file-preview-download');

    const previewURL = '/api/knowledge-inline/' + encodeURIComponent(name);
    const downloadURL = '/api/knowledge/' + encodeURIComponent(name);
    const ext = (name.split('.').pop() || '').toLowerCase();

    title.textContent = name;
    subtitle.textContent = formatPreviewSubtitle(name);
    download.href = downloadURL;

    // Reset all preview panels
    clearTimeout(previewResetTimer);
    frame.onload = null;
    frame.removeAttribute('sandbox');
    frame.removeAttribute('referrerpolicy');
    frame.src = 'about:blank';
    frame.classList.add('is-hidden');
    textEl.textContent = '';
    textEl.classList.add('is-hidden');
    imgEl.src = '';
    imgWrap.classList.add('is-hidden');
    fallback.classList.add('is-hidden');

    openModal('file-preview-modal', { onClose: resetFilePreview });

    if (isImageFile(ext)) {
        // ── Images: <img> tag is reliable for all image types ──
        imgEl.alt = name;
        imgEl.src = previewURL;
        imgWrap.classList.remove('is-hidden');

    } else if (ext === 'pdf') {
        // ── PDF: pdf.js renders natively without iframe ──
        const pdfWrap = document.getElementById('file-preview-pdf-wrap');
        const canvas = document.getElementById('file-preview-pdf-canvas');
        const controls = document.getElementById('file-preview-pdf-controls');
        const pdfPageInfo = document.getElementById('pdf-page-info');
        pdfDoc = null;
        pdfCurrentPage = 1;
        pdfScale = 1.0;
        pdfWrap.classList.remove('is-hidden');
        controls.classList.remove('is-hidden');
        // Clear any stale canvas size; will be set properly after PDF loads
        canvas.width = 0;
        canvas.height = 0;

        Promise.all([
            fetch(previewURL).then(r => {
                if (!r.ok) throw new Error('HTTP ' + r.status);
                return r.arrayBuffer();
            }),
            loadPdfLib()
        ])
            .then(([data, pdfjs]) => pdfjs.getDocument({ data }).promise)
            .then(doc => {
                pdfDoc = doc;
                pdfPageInfo.textContent = `1 / ${doc.numPages}`;
                document.getElementById('pdf-prev-btn').disabled = doc.numPages <= 1;
                document.getElementById('pdf-next-btn').disabled = doc.numPages <= 1;
                renderPdfPage(1);
            })
            .catch(err => {
                console.error('PDF preview failed:', err);
                pdfWrap.classList.add('is-hidden');
                fallbackTitle.textContent = t('knowledge.files_preview_unavailable_title');
                fallbackText.textContent = t('knowledge.files_preview_render_error');
                fallback.classList.remove('is-hidden');
            });

    } else if (ext === 'html' || ext === 'htm') {
        // HTML is served with X-Frame-Options: DENY, so offer the download fallback instead of iframing it.
        fallbackTitle.textContent = t('knowledge.files_preview_unavailable_title');
        fallbackText.textContent = t('knowledge.files_preview_unavailable_desc');
        fallback.classList.remove('is-hidden');

    } else if (isTextFile(ext)) {
        // ── Text / code: fetch and render in <pre> ──
        // This avoids MIME-type download issues (yaml, md, json, csv, etc.)
        textEl.classList.remove('is-hidden');
        textEl.textContent = t('common.loading');
        const maxBytes = 512 * 1024; // 512 KB display limit
        fetch(previewURL)
            .then(r => {
                if (!r.ok) throw new Error('HTTP ' + r.status);
                return r.text();
            })
            .then(text => {
                textEl.textContent = text.length > maxBytes
                    ? text.slice(0, maxBytes) + '\n\n[… ' + t('knowledge.files_preview_truncated') + ']'
                    : text;
            })
            .catch(err => {
                console.error('Preview fetch failed:', err);
                textEl.classList.add('is-hidden');
                fallbackTitle.textContent = t('knowledge.files_preview_unavailable_title');
                fallbackText.textContent = t('knowledge.files_preview_render_error');
                fallback.classList.remove('is-hidden');
            });

    } else {
        // ── Unknown type: friendly fallback with download button ──
        fallbackTitle.textContent = t('knowledge.files_preview_unavailable_title');
        fallbackText.textContent = t('knowledge.files_preview_unavailable_desc');
        fallback.classList.remove('is-hidden');
    }
}

// ─── PDF rendering helpers ─────────────────────────────────────────────────

function renderPdfPage(pageNum) {
    if (!pdfDoc) return;
    const canvas = document.getElementById('file-preview-pdf-canvas');
    const wrap = document.getElementById('file-preview-pdf-wrap');
    const ctx = canvas.getContext('2d');

    pdfDoc.getPage(pageNum).then(page => {
        // Get original page size at scale 1
        const originalViewport = page.getViewport({ scale: 1 });

        // Calculate scale to fit the PDF within the available container space
        // Account for padding (16px each side) and controls area (~60px)
        const availableWidth = wrap.clientWidth - 32;
        const availableHeight = wrap.clientHeight - 80;

        if (availableWidth > 0 && availableHeight > 0) {
            const scaleByWidth = availableWidth / originalViewport.width;
            const scaleByHeight = availableHeight / originalViewport.height;
            // fitScale is the scale that fits the whole PDF in the container
            const fitScale = Math.min(scaleByWidth, scaleByHeight);
            // Only update pdfScale if it's still at the default (1.0)
            // This preserves user zoom while ensuring initial fit
            if (pdfScale === 1.0) {
                pdfScale = fitScale;
            }
        }

        const viewport = page.getViewport({ scale: pdfScale });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        page.render({ canvasContext: ctx, viewport }).promise;
    });

    document.getElementById('pdf-page-info').textContent = `${pageNum} / ${pdfDoc.numPages}`;
    document.getElementById('pdf-prev-btn').disabled = pageNum <= 1;
    document.getElementById('pdf-next-btn').disabled = pageNum >= pdfDoc.numPages;
}

function pdfPreviewPrev() {
    if (pdfCurrentPage <= 1) return;
    pdfCurrentPage--;
    renderPdfPage(pdfCurrentPage);
}

function pdfPreviewNext() {
    if (!pdfDoc || pdfCurrentPage >= pdfDoc.numPages) return;
    pdfCurrentPage++;
    renderPdfPage(pdfCurrentPage);
}

function pdfPreviewZoomIn() {
    pdfScale = Math.min(pdfScale + 0.3, 4);
    renderPdfPage(pdfCurrentPage);
}

function pdfPreviewZoomOut() {
    pdfScale = Math.max(pdfScale - 0.3, 0.4);
    renderPdfPage(pdfCurrentPage);
}

function closeFilePreview() {
    closeModal('file-preview-modal');
}

// Runs on every close path (X, button, Esc, backdrop) so the iframe never keeps playing.
function resetFilePreview() {
    const frame = document.getElementById('file-preview-frame');
    const textEl = document.getElementById('file-preview-text');
    const imgWrap = document.getElementById('file-preview-img-wrap');
    const imgEl = document.getElementById('file-preview-img');
    const pdfWrap = document.getElementById('file-preview-pdf-wrap');
    const fallback = document.getElementById('file-preview-fallback');

    clearTimeout(previewResetTimer);
    previewResetTimer = null;
    frame.onload = null;
    frame.removeAttribute('sandbox');
    frame.removeAttribute('referrerpolicy');
    frame.src = 'about:blank';
    frame.classList.add('is-hidden');
    textEl.textContent = '';
    textEl.classList.add('is-hidden');
    imgEl.src = '';
    imgWrap.classList.add('is-hidden');
    pdfWrap.classList.add('is-hidden');
    pdfDoc = null;
    fallback.classList.add('is-hidden');
}

async function uploadFiles(input) {
    const files = input.files;
    if (!files || !files.length) return;

    const progressWrap = document.querySelector('.kc-upload-progress') || createUploadProgress();
    const progressFill = progressWrap.querySelector('.kc-upload-progress-fill');
    const progressText = progressWrap.querySelector('.kc-upload-progress-text');
    progressWrap.classList.add('is-active');
    progressFill.style.width = '0%';

    let uploaded = 0;
    const total = files.length;

    for (let i = 0; i < files.length; i++) {
        const form = new FormData();
        form.append('file', files[i]);
        progressText.textContent = t('knowledge.files_uploading') + ` ${files[i].name} (${i + 1}/${total})`;

        try {
            const resp = await fetch('/api/knowledge/upload', {
                method: 'POST',
                body: form,
            });
            if (!resp.ok) {
                const err = await resp.text();
                throw new Error(err);
            }
            uploaded++;
            progressFill.style.width = Math.round((uploaded / total) * 100) + '%';
        } catch (e) {
            console.error('Upload failed:', e);
            showToast(t('common.error') + ': ' + e.message, 'error');
        }
    }

    if (uploaded > 0) {
        showToast(t('knowledge.files_uploaded'), 'success');
        loadFiles();
    }

    setTimeout(() => {
        progressWrap.classList.remove('is-active');
    }, 1500);
    input.value = '';
}

function createUploadProgress() {
    const existing = document.querySelector('.kc-upload-progress');
    if (existing) return existing;
    const div = document.createElement('div');
    div.className = 'kc-upload-progress';
    div.innerHTML = `
        <div class="kc-upload-progress-bar"><div class="kc-upload-progress-fill"></div></div>
        <div class="kc-upload-progress-text"></div>
    `;
    const panelHeader = document.querySelector('#panel-files .kc-panel-header');
    if (panelHeader) panelHeader.after(div);
    return div;
}

// Keep backward-compatible single-file function
async function uploadFile(input) {
    return uploadFiles(input);
}

function askDeleteFile(name) {
    return askDeleteKnowledgeItem('file', name,
        t('knowledge.delete_confirm_file').replace('{name}', name));
}

// ═══════════════════════════════════════════════════════════════
// DEVICES
// ═══════════════════════════════════════════════════════════════

async function loadDevices() {
    showTableSkeleton('devices-tbody', 4);
    try {
        const resp = await fetch('/api/devices');
        if (!resp.ok) throw new Error(await resp.text());
        allDevices = await resp.json() || [];
        renderDevices();
        updateTabCount('devices', allDevices.length);
    } catch (e) {
        console.error('Failed to load devices:', e);
        showToast(t('common.error') + ': ' + e.message, 'error');
    }
}

function filterDevices() {
    renderDevices();
}

function renderDevices() {
    const tbody = document.getElementById('devices-tbody');
    const empty = document.getElementById('devices-empty');
    const tableWrap = tbody.closest('.kc-table-wrap');
    const q = (document.getElementById('devices-search')?.value || '').toLowerCase();

    const filtered = q ? allDevices.filter(d => {
        const hay = [
            d.name,
            d.type,
            d.ip_address,
            getDeviceAccessSearchText(d),
            d.description,
            d.mac_address,
            ...(d.tags || [])
        ].join(' ').toLowerCase();
        return hay.includes(q);
    }) : allDevices;

    if (!filtered.length) {
        tbody.innerHTML = '';
        tableWrap.classList.add('is-hidden');
        showKnowledgeEmpty(empty);
        return;
    }
    tableWrap.classList.remove('is-hidden');
    empty.classList.add('is-hidden');

    const sorted = sortArray(filtered, sortState.devices);
    tbody.innerHTML = sorted.map(d => {
        const tags = (d.tags || []).map(tag =>
            '<span class="kc-tag">' + esc(tag) + '</span>'
        ).join('') || '—';
        const accessLabel = getDeviceAccessLabel(d);
        const ip = d.ip_address || '—';
        const mac = d.mac_address || '—';
        return `
        <tr>
            <td class="kc-name" title="${escAttr(d.name)}">${esc(d.name)}</td>
            <td><span class="kc-type-badge" title="${escAttr(d.type)}">${esc(d.type)}</span></td>
            <td class="kc-mono" title="${escAttr(ip)}">${esc(ip)}</td>
            <td>${d.port || '—'}</td>
            <td class="kc-access" title="${escAttr(accessLabel)}">${esc(accessLabel)}</td>
            <td class="kc-mono kc-size" title="${escAttr(mac)}">${esc(mac)}</td>
            <td class="kc-tags-cell">${tags}</td>
            <td class="kc-actions">
                <button class="kc-icon-btn" onclick="editDevice('${esc(d.id)}')" title="${t('common.btn_edit')}">${svgIcon('edit')}</button>
                <button class="kc-icon-btn kc-icon-btn-danger" onclick="askDeleteDevice('${esc(d.id)}', '${esc(d.name)}')" title="${t('common.btn_delete')}">${svgIcon('delete')}</button>
            </td>
        </tr>`;
    }).join('');
}

function openDeviceModal(device) {
    const title = document.getElementById('device-modal-title');

    document.getElementById('device-id').value = device ? device.id : '';
    document.getElementById('device-name').value = device ? device.name : '';
    const type = document.getElementById('device-type');
    type.querySelector('[data-existing-type]')?.remove();
    const deviceType = device?.type || 'server';
    if (!Array.from(type.options).some(option => option.value === deviceType)) {
        const option = new Option(deviceType, deviceType);
        option.dataset.existingType = '';
        type.add(option);
    }
    type.value = deviceType;
    document.getElementById('device-ip').value = device ? device.ip_address : '';
    document.getElementById('device-port').value = device?.port ?? 22;
    document.getElementById('device-description').value = device ? device.description : '';
    document.getElementById('device-mac').value = device ? device.mac_address : '';
    document.getElementById('device-tags').value = device ? (device.tags || []).join(', ') : '';
    document.getElementById('device-credential').innerHTML = renderDeviceCredentialOptions(device ? (device.credential_id || '') : '');

    title.textContent = device ? t('knowledge.devices_edit') : t('knowledge.devices_add');
    openModal('device-modal');
}

function editDevice(id) {
    const d = allDevices.find(x => x.id === id);
    if (d) openDeviceModal(d);
}

async function saveDevice() {
    const name = document.getElementById('device-name').value.trim();
    if (!name) {
        showToast(t('knowledge.devices_name_required'), 'error');
        return;
    }

    const tagsRaw = document.getElementById('device-tags').value.trim();
    const tags = tagsRaw ? tagsRaw.split(',').map(s => s.trim()).filter(Boolean) : [];
    const id = document.getElementById('device-id').value;
    const port = document.getElementById('device-port').valueAsNumber;

    const data = {
        name: name,
        type: document.getElementById('device-type').value,
        ip_address: document.getElementById('device-ip').value.trim(),
        port: Number.isNaN(port) ? allDevices.find(d => d.id === id)?.port ?? 22 : port,
        credential_id: document.getElementById('device-credential').value || '',
        description: document.getElementById('device-description').value.trim(),
        mac_address: document.getElementById('device-mac').value.trim(),
        tags: tags
    };

    try {
        let resp;
        if (id) {
            resp = await fetch('/api/devices/' + encodeURIComponent(id), {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data),
            });
        } else {
            resp = await fetch('/api/devices', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data),
            });
        }
        if (!resp.ok) {
            const err = await resp.json().catch(() => ({}));
            throw new Error(err.error || 'Request failed');
        }
        closeModal('device-modal');
        showToast(t('common.success'), 'success');
        loadDevices();
    } catch (e) {
        console.error('Save device failed:', e);
        showToast(t('common.error') + ': ' + e.message, 'error');
    }
}

function askDeleteDevice(id, name) {
    return askDeleteKnowledgeItem('device', id,
        t('knowledge.devices_delete_confirm').replace('{name}', name));
}

// ═══════════════════════════════════════════════════════════════
// CREDENTIALS
// ═══════════════════════════════════════════════════════════════

async function loadCredentials() {
    showTableSkeleton('credentials-tbody', 3);
    try {
        const resp = await fetch('/api/credentials');
        if (!resp.ok) throw new Error(await resp.text());
        allCredentials = await resp.json() || [];
        renderCredentials();
        renderDevices();
        updateTabCount('credentials', allCredentials.length);
    } catch (e) {
        console.error('Failed to load credentials:', e);
        showToast(t('common.error') + ': ' + e.message, 'error');
    }
}

function getCredentialById(id) {
    return allCredentials.find(c => c.id === id) || null;
}

function getCredentialOptionLabel(credential) {
    if (!credential) return t('knowledge.devices_access_none');
    const details = [credential.username, credential.host].filter(Boolean).join('@');
    return details ? `${credential.name} - ${details}` : credential.name;
}

function renderDeviceCredentialOptions(selectedId) {
    const options = [
        `<option value="">${esc(t('knowledge.devices_access_placeholder'))}</option>`
    ];
    allCredentials.forEach(credential => {
        const selected = credential.id === selectedId ? ' selected' : '';
        options.push(`<option value="${escAttr(credential.id)}"${selected}>${esc(getCredentialOptionLabel(credential))}</option>`);
    });
    return options.join('');
}

function getDeviceAccessLabel(device) {
    if (!device || !device.credential_id) {
        return t('knowledge.devices_access_none');
    }
    const credential = getCredentialById(device.credential_id);
    if (!credential) {
        return t('knowledge.devices_access_missing');
    }
    return credential.name;
}

function getDeviceAccessSearchText(device) {
    if (!device) return '';
    const credential = getCredentialById(device.credential_id);
    if (!credential) {
        return '';
    }
    return [credential.name, credential.host, credential.username, credential.description].join(' ');
}

function filterCredentials() {
    renderCredentials();
}

function renderCredentials() {
    const tbody = document.getElementById('credentials-tbody');
    const empty = document.getElementById('credentials-empty');
    const tableWrap = tbody.closest('.kc-table-wrap');
    const q = (document.getElementById('credentials-search')?.value || '').toLowerCase();

    const filtered = q ? allCredentials.filter(c => {
        const hay = [c.name, c.type, c.host, c.username, c.description].join(' ').toLowerCase();
        return hay.includes(q);
    }) : allCredentials;

    if (!filtered.length) {
        tbody.innerHTML = '';
        tableWrap.classList.add('is-hidden');
        showKnowledgeEmpty(empty);
        return;
    }
    tableWrap.classList.remove('is-hidden');
    empty.classList.add('is-hidden');

    const sorted = sortArray(filtered, sortState.credentials);
    tbody.innerHTML = sorted.map(c => `
        <tr>
            <td class="kc-name">${esc(c.name)}</td>
            <td><span class="kc-type-badge">${esc((c.type || 'ssh').toUpperCase())}</span></td>
            <td class="kc-mono">${esc(c.host || '—')}</td>
            <td>${esc(c.username || '—')}</td>
            <td>${c.has_password ? '<span class="kc-state-chip kc-state-ok">' + esc(t('knowledge.credentials_state_present')) + '</span>' : '<span class="kc-state-chip">' + esc(t('knowledge.credentials_state_missing')) + '</span>'}</td>
            <td>${c.has_certificate ? '<span class="kc-state-chip kc-state-ok">' + esc(t('knowledge.credentials_state_present')) + '</span>' : '<span class="kc-state-chip">' + esc(t('knowledge.credentials_state_missing')) + '</span>'}</td>
            <td>${c.allow_python ? '<span class="kc-state-chip kc-state-ok">' + pwIcon('check') + '</span>' : '<span class="kc-state-chip">—</span>'}</td>
            <td class="kc-actions">
                <button class="kc-icon-btn" onclick="editCredential('${esc(c.id)}')" title="${t('common.btn_edit')}">${svgIcon('edit')}</button>
                <button class="kc-icon-btn kc-icon-btn-danger" onclick="askDeleteCredential('${esc(c.id)}', '${esc(c.name)}')" title="${t('common.btn_delete')}">${svgIcon('delete')}</button>
            </td>
        </tr>
    `).join('');
}

function openCredentialModal(credential) {
    document.getElementById('credential-modal-title').textContent = credential ? t('knowledge.credentials_edit') : t('knowledge.credentials_add');
    document.getElementById('credential-id').value = credential ? credential.id : '';
    document.getElementById('credential-name').value = credential ? credential.name : '';
    document.getElementById('credential-type').value = credential ? (credential.type || 'ssh') : 'ssh';
    document.getElementById('credential-host').value = credential ? credential.host : '';
    document.getElementById('credential-username').value = credential ? credential.username : '';
    document.getElementById('credential-password').value = '';
    document.getElementById('credential-token').value = '';
    document.getElementById('credential-description').value = credential ? (credential.description || '') : '';
    document.getElementById('credential-certificate-mode').value = credential ? (credential.certificate_mode || 'text') : 'text';
    document.getElementById('credential-certificate-text').value = '';
    document.getElementById('credential-certificate-file').value = '';
    document.getElementById('credential-certificate-file-state').textContent = '';
    document.getElementById('credential-allow-python').checked = credential ? !!credential.allow_python : false;
    document.getElementById('credential-allow-virtual-computers').checked = credential ? !!credential.allow_virtual_computers : false;
    pendingCredentialCertificateText = '';

    document.getElementById('credential-password-state').classList.toggle('is-hidden', !(credential && credential.has_password));
    document.getElementById('credential-certificate-state').classList.toggle('is-hidden', !(credential && credential.has_certificate));
    document.getElementById('credential-token-state').classList.toggle('is-hidden', !(credential && credential.has_token));

    updateCredentialCertificateMode();
    updateCredentialTypeFields();
    openModal('credential-modal');
}

function editCredential(id) {
    const credential = allCredentials.find(x => x.id === id);
    if (credential) openCredentialModal(credential);
}

function updateCredentialCertificateMode() {
    const mode = document.getElementById('credential-certificate-mode').value;
    document.getElementById('credential-certificate-text-group').classList.toggle('is-hidden', mode !== 'text');
    document.getElementById('credential-certificate-file-group').classList.toggle('is-hidden', mode !== 'upload');
}

function updateCredentialTypeFields() {
    const type = document.getElementById('credential-type').value;
    const isSSH = type === 'ssh';
    const isToken = type === 'token';
    // Certificate section: only for SSH
    document.getElementById('credential-certificate-section').classList.toggle('is-hidden', !isSSH);
    // Password group: for SSH and Login, hidden for Token
    document.getElementById('credential-password-group').classList.toggle('is-hidden', isToken);
    // Token group: only for Token type
    document.getElementById('credential-token-group').classList.toggle('is-hidden', !isToken);
    // Host hint: optional for Login and Token types
    document.getElementById('credential-host-hint').classList.toggle('is-hidden', isSSH);
}

async function handleCredentialCertificateUpload(event) {
    const file = event.target.files && event.target.files[0];
    const state = document.getElementById('credential-certificate-file-state');
    pendingCredentialCertificateText = '';
    state.textContent = '';
    if (!file) return;

    try {
        pendingCredentialCertificateText = await file.text();
        state.textContent = t('knowledge.credentials_certificate_loaded').replace('{name}', file.name);
    } catch (e) {
        console.error('Failed to read certificate file:', e);
        state.textContent = t('knowledge.credentials_certificate_load_failed');
        showToast(t('common.error') + ': ' + e.message, 'error');
    }
}

async function saveCredential() {
    const name = document.getElementById('credential-name').value.trim();
    const type = document.getElementById('credential-type').value || 'ssh';
    const host = document.getElementById('credential-host').value.trim();
    const username = document.getElementById('credential-username').value.trim();
    if (!name) {
        showToast(t('knowledge.credentials_name_required'), 'error');
        return;
    }
    if (type === 'ssh' && !host) {
        showToast(t('knowledge.credentials_host_required'), 'error');
        return;
    }
    if (!username) {
        showToast(t('knowledge.credentials_username_required'), 'error');
        return;
    }

    const mode = document.getElementById('credential-certificate-mode').value;
    const data = {
        name,
        type,
        host,
        username,
        description: document.getElementById('credential-description').value.trim(),
        password: document.getElementById('credential-password').value,
        token: document.getElementById('credential-token').value,
        allow_python: document.getElementById('credential-allow-python').checked,
        allow_virtual_computers: !!document.getElementById('credential-allow-virtual-computers')?.checked,
        certificate_mode: mode,
        certificate_text: mode === 'upload'
            ? pendingCredentialCertificateText
            : document.getElementById('credential-certificate-text').value
    };

    const id = document.getElementById('credential-id').value;
    try {
        const resp = await fetch(id ? '/api/credentials/' + encodeURIComponent(id) : '/api/credentials', {
            method: id ? 'PUT' : 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        });
        if (!resp.ok) {
            const err = await resp.json().catch(() => ({}));
            throw new Error(err.error || 'Request failed');
        }
        closeModal('credential-modal');
        showToast(t('common.success'), 'success');
        loadCredentials();
    } catch (e) {
        console.error('Save credential failed:', e);
        showToast(t('common.error') + ': ' + e.message, 'error');
    }
}

function askDeleteCredential(id, name) {
    return askDeleteKnowledgeItem('credential', id,
        t('knowledge.credentials_delete_confirm').replace('{name}', name));
}

// ═══════════════════════════════════════════════════════════════
// DELETE CONFIRM
// ═══════════════════════════════════════════════════════════════

// One shared confirmation for every knowledge delete (danger tier).
// options.checkbox adds the single optional checkbox (contacts: delete memories).
function askDeleteKnowledgeItem(type, id, message, options) {
    const opts = options || {};
    return showConfirmDialog({
        title: t('knowledge.delete_confirm_title'),
        message,
        danger: true,
        confirmText: t('common.btn_delete'),
        cancelText: t('common.btn_cancel'),
        checkbox: opts.checkbox,
        onConfirm: ({ checked }) => performKnowledgeDelete(type, id, !!checked)
    });
}

// Returns true when the item was deleted (the dialog closes), false to keep it open.
async function performKnowledgeDelete(type, id, deleteMemories) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeout = controller ? setTimeout(() => controller.abort(), 15000) : null;
    const signal = controller ? controller.signal : undefined;

    try {
        let resp;
        if (type === 'contact') {
            resp = await fetch('/api/contacts/' + encodeURIComponent(id) + '?delete_memories=' + !!deleteMemories, { method: 'DELETE', signal });
        } else if (type === 'device') {
            resp = await fetch('/api/devices/' + encodeURIComponent(id), { method: 'DELETE', signal });
        } else if (type === 'credential') {
            resp = await fetch('/api/credentials/' + encodeURIComponent(id), { method: 'DELETE', signal });
        } else if (type === 'appointment') {
            resp = await fetch('/api/appointments/' + encodeURIComponent(id), { method: 'DELETE', signal });
        } else if (type === 'todo') {
            resp = await fetch('/api/todos/' + encodeURIComponent(id), { method: 'DELETE', signal });
        } else {
            resp = await fetch('/api/knowledge/' + encodeURIComponent(id), { method: 'DELETE', signal });
        }
        if (!resp.ok) {
            const err = await resp.text();
            throw new Error(err);
        }
        if (type === 'contact') {
            const result = await resp.json();
            const message = t(result.status === 'partial' ? 'knowledge.contacts_delete_partial' : 'knowledge.contacts_delete_report').replace('{deleted}', String(result.deleted_graph_items || 0)).replace('{retained}', String(result.retained_graph_items || 0));
            showToast(message, result.status === 'partial' ? 'error' : 'success');
        } else showToast(t('common.success'), 'success');
        if (type === 'contact') loadContacts();
        else if (type === 'device') loadDevices();
        else if (type === 'credential') loadCredentials();
        else if (type === 'appointment') loadAppointments();
        else if (type === 'todo') loadTodos();
        else loadFiles();
        return true;
    } catch (e) {
        console.error('Delete failed:', e);
        showToast(t('common.error') + ': ' + e.message, 'error');
        return false;
    } finally {
        if (timeout) clearTimeout(timeout);
    }
}

// ═══════════════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════════════

function formatSize(bytes) {
    if (!bytes || bytes === 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    let i = 0;
    let size = bytes;
    while (size >= 1024 && i < units.length - 1) { size /= 1024; i++; }
    return size.toFixed(i === 0 ? 0 : 1) + ' ' + units[i];
}

function formatDate(iso) {
    if (!iso) return '—';
    try {
        const d = new Date(iso);
        return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch { return iso; }
}

// Returns true for plain-text based formats that can be fetched and
// displayed in a <pre> block regardless of MIME type.
function isTextFile(ext) {
    return new Set([
        'txt', 'md', 'json', 'yaml', 'yml', 'csv', 'log', 'xml',
        'py', 'js', 'ts', 'go', 'sh', 'bat', 'ps1', 'sql',
        'ini', 'conf', 'cfg', 'toml', 'env', 'gitignore', 'dockerfile',
        'css', 'scss', 'less', 'rs', 'c', 'cpp', 'h', 'java', 'rb',
    ]).has(ext);
}

// Returns true for image formats the browser can display natively via <img>.
function isImageFile(ext) {
    return new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'ico']).has(ext);
}

function formatPreviewSubtitle(name) {
    const file = allFiles.find(f => f.name === name);
    if (!file) return '';
    return [formatSize(file.size), formatDate(file.modified)].filter(Boolean).join(' • ');
}

function escAttr(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/'/g, '&#39;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

// ═══════════════════════════════════════════════════════════════
// SVG ICONS
// ═══════════════════════════════════════════════════════════════

function svgIcon(name) {
    // Legacy names used by the row markup; everything renders through the shared icon set.
    const alias = { delete: 'trash', preview: 'eye' };
    return pwIcon(alias[name] || name);
}

function fileIconSvg(name) {
    const ext = (name.split('.').pop() || '').toLowerCase();
    const colorMap = {
        md: '#8b5cf6', txt: '#6b7280', json: '#eab308', yaml: '#3b82f6', yml: '#3b82f6',
        csv: '#22c55e', log: '#9ca3af', pdf: '#ef4444', xml: '#f97316', html: '#e11d48', htm: '#e11d48',
        py: '#3b82f6', go: '#06b6d4', js: '#eab308', ts: '#3b82f6', sh: '#6b7280', bat: '#6b7280',
        png: '#8b5cf6', jpg: '#8b5cf6', jpeg: '#8b5cf6', gif: '#8b5cf6', webp: '#8b5cf6', svg: '#8b5cf6',
    };
    const isCode = ['py', 'go', 'js', 'ts', 'sh', 'bat', 'css', 'html'].includes(ext);
    const isImage = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp'].includes(ext);
    const isData = ['json', 'yaml', 'yml', 'csv', 'xml'].includes(ext);
    const color = colorMap[ext] || '#6b7280';

    if (isImage) {
        return `<svg viewBox="0 0 16 16" style="color:${color}"><rect x="1.5" y="2.5" width="13" height="11" rx="2"/><circle cx="5.5" cy="6.5" r="1.5"/><path d="M14.5 10.5l-3.5-3.5L4 14"/></svg>`;
    }
    if (isCode) {
        return `<svg viewBox="0 0 16 16" style="color:${color}"><path d="M5 4L1 8l4 4M11 4l4 4-4 4M9 2l-2 12"/></svg>`;
    }
    if (isData) {
        return `<svg viewBox="0 0 16 16" style="color:${color}"><rect x="2" y="1.5" width="12" height="13" rx="2"/><path d="M5 5h6M5 8h6M5 11h4"/></svg>`;
    }
    if (ext === 'pdf') {
        return `<svg viewBox="0 0 16 16" style="color:${color}"><rect x="2" y="1.5" width="12" height="13" rx="2"/><path d="M5 5h6M5 8h4"/></svg>`;
    }
    return `<svg viewBox="0 0 16 16" style="color:${color}"><rect x="2" y="1.5" width="12" height="13" rx="2"/><path d="M5 5h6M5 8h6M5 11h4"/></svg>`;
}

// ═══════════════════════════════════════════════════════════════
// SORTING
// ═══════════════════════════════════════════════════════════════

function initSortableHeaders() {
    document.querySelectorAll('th[data-sort-col]').forEach(th => {
        th.addEventListener('click', () => {
            const col = th.dataset.sortCol;
            const table = th.closest('table');
            const tbody = table.querySelector('tbody');
            const tabId = getTabIdFromTable(table);
            if (!tabId || !sortState[tabId]) return;

            if (sortState[tabId].col === col) {
                sortState[tabId].dir = sortState[tabId].dir === 'asc' ? 'desc' : 'asc';
            } else {
                sortState[tabId].col = col;
                sortState[tabId].dir = 'asc';
            }

            updateSortIndicators(table, tabId);
            rerenderTab(tabId);
        });
    });
}

function getTabIdFromTable(table) {
    const id = table.id;
    if (id === 'contacts-table') return 'contacts';
    if (id === 'files-table') return 'files';
    if (id === 'devices-table') return 'devices';
    if (id === 'credentials-table') return 'credentials';
    return null;
}

function updateSortIndicators(table, tabId) {
    table.querySelectorAll('th[data-sort-col]').forEach(th => {
        th.classList.remove('kc-sort-active', 'kc-sort-asc', 'kc-sort-desc');
        if (th.dataset.sortCol === sortState[tabId].col) {
            th.classList.add('kc-sort-active', sortState[tabId].dir === 'asc' ? 'kc-sort-asc' : 'kc-sort-desc');
            th.setAttribute('aria-sort', sortState[tabId].dir === 'asc' ? 'ascending' : 'descending');
        } else {
            th.removeAttribute('aria-sort');
        }
    });
}

function sortArray(arr, state) {
    if (!state || !state.col) return arr;
    const sorted = [...arr];
    const dir = state.dir === 'asc' ? 1 : -1;
    sorted.sort((a, b) => {
        let va = a[state.col];
        let vb = b[state.col];
        if (va == null) va = '';
        if (vb == null) vb = '';
        if (typeof va === 'string') va = va.toLowerCase();
        if (typeof vb === 'string') vb = vb.toLowerCase();
        if (va < vb) return -1 * dir;
        if (va > vb) return 1 * dir;
        return 0;
    });
    return sorted;
}

function rerenderTab(tabId) {
    switch (tabId) {
        case 'contacts': renderContacts(); break;
        case 'files': renderFiles(); break;
        case 'devices': renderDevices(); break;
        case 'credentials': renderCredentials(); break;
    }
}

// ═══════════════════════════════════════════════════════════════
// SKELETON LOADING
// ═══════════════════════════════════════════════════════════════

function showTableSkeleton(tbodyId, cols) {
    const tbody = document.getElementById(tbodyId);
    if (!tbody) return;
    const widths = ['60%', '80%', '50%', '70%', '40%', '55%'];
    let html = '';
    for (let i = 0; i < 4; i++) {
        html += '<tr class="kc-skeleton-row">';
        for (let j = 0; j < cols; j++) {
            html += `<td><span class="kc-skeleton-cell" style="width:${widths[(i + j) % widths.length]}"></span></td>`;
        }
        html += '</tr>';
    }
    tbody.innerHTML = html;
}

// ═══════════════════════════════════════════════════════════════
// DRAG AND DROP
// ═══════════════════════════════════════════════════════════════

function initDropZone() {
    const panel = document.getElementById('panel-files');
    const dropZone = document.getElementById('files-drop-zone');
    if (!panel || !dropZone) return;

    let dragCounter = 0;

    panel.addEventListener('dragenter', (e) => {
        e.preventDefault();
        dragCounter++;
        dropZone.classList.add('kc-drop-active');
    });

    panel.addEventListener('dragleave', (e) => {
        e.preventDefault();
        dragCounter--;
        if (dragCounter <= 0) {
            dragCounter = 0;
            dropZone.classList.remove('kc-drop-active');
        }
    });

    panel.addEventListener('dragover', (e) => {
        e.preventDefault();
    });

    panel.addEventListener('drop', (e) => {
        e.preventDefault();
        dragCounter = 0;
        dropZone.classList.remove('kc-drop-active');
        const files = e.dataTransfer?.files;
        if (files && files.length) {
            const input = document.getElementById('file-upload-input');
            if (input) {
                const dt = new DataTransfer();
                for (let i = 0; i < files.length; i++) dt.items.add(files[i]);
                input.files = dt.files;
                uploadFiles(input);
            }
        }
    });
}

// ═══════════════════════════════════════════════════════════════
// FOCUS MANAGEMENT
// ═══════════════════════════════════════════════════════════════

const _origCloseModal = typeof closeModal === 'function' ? closeModal : null;
if (_origCloseModal) {
    window.closeModal = function(...args) {
        _origCloseModal(...args);
        if (lastFocusedTrigger) {
            lastFocusedTrigger.focus();
            lastFocusedTrigger = null;
        }
    };
}
