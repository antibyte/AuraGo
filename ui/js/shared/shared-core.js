/**
 * AuraGo - Shared JavaScript
 * Common functionality for all pages
 */

// ═══════════════════════════════════════════════════════════════
// I18N (INTERNATIONALIZATION)
// ═══════════════════════════════════════════════════════════════

/**
 * Translate a key using the page's I18N dictionary.
 * Pages expose translations through js/shared/template-data.js before loading shared.js.
 * Supports {{placeholder}} interpolation. Values are inserted literally.
 * @param {string} k - The translation key
 * @param {Object} [p] - Optional placeholder map
 * @returns {string}
 */
function t(k, p) {
    const dict = typeof I18N !== 'undefined' ? I18N : null;
    let s = (dict && dict[k]) || k;
    // A replacer function inserts the value literally; a replacement string would expand $&, $1 and $$.
    if (p) Object.entries(p).forEach(([a, b]) => {
        s = s.replaceAll('{{' + a + '}}', () => b);
        s = s.replaceAll('{' + a + '}', () => b);
    });
    return s;
}

/**
 * Translate a key, returning the supplied fallback when the key is not present in I18N.
 * Use this in templates where rendering the raw key path would leak implementation details.
 * @param {string} k - The translation key
 * @param {string} fallback - Value to return when the key is missing
 * @param {Object} [p] - Optional placeholder map
 * @returns {string}
 */
function tOr(k, fallback, p) {
    const dict = typeof I18N !== 'undefined' ? I18N : null;
    if (!dict || !Object.prototype.hasOwnProperty.call(dict, k)) {
        return typeof fallback === 'string' ? fallback : (fallback == null ? k : String(fallback));
    }
    let s = dict[k];
    if (p) Object.entries(p).forEach(([a, b]) => {
        s = s.replaceAll('{{' + a + '}}', () => b);
        s = s.replaceAll('{' + a + '}', () => b);
    });
    return s;
}

// ═══════════════════════════════════════════════════════════════
// MODAL DIALOGS (replaces alert/confirm)
// ═══════════════════════════════════════════════════════════════

let _sharedModalOverlay = null;
let _sharedModalQueue = Promise.resolve();
let _sharedDialogOpener = null;

// Per-overlay lifecycle hooks: { onClose(reason), canClose(reason), noScroll }.
// Set by openModal(id, {onClose}) and by the shared dialog; cleared on close.
const _modalHooks = new WeakMap();
let _modalLastPointerDown = null;
if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('mousedown', (e) => { _modalLastPointerDown = e.target; }, true);
    document.addEventListener('click', () => { _modalLastPointerDown = null; });
}

function _isBackdropClick(e, overlay) {
    return e.target === overlay && (_modalLastPointerDown === null || _modalLastPointerDown === overlay);
}

function _ensureSharedModal() {
    if (_sharedModalOverlay && _sharedModalOverlay.isConnected) return _sharedModalOverlay;
    _sharedModalOverlay = null;

    // Reuse a page-provided overlay (chat's index.html) when it has the full control set.
    const pageOverlay = document.getElementById('modal-overlay');
    if (pageOverlay && pageOverlay.querySelector('#modal-confirm')) {
        _sharedModalOverlay = pageOverlay;
        return _sharedModalOverlay;
    }

    const closeLabel = esc(t('common.close'));
    const modalHTML = `
        <div id="shared-modal-overlay" class="modal-overlay pw-confirm-overlay" role="dialog" aria-modal="true" aria-labelledby="shared-modal-title" aria-describedby="shared-modal-message">
            <div class="modal modal--sm pw-confirm">
                <div class="modal-header">
                    <h2 id="shared-modal-title" class="modal-title"></h2>
                    <button type="button" class="modal-close" data-confirm-close aria-label="${closeLabel}">&times;</button>
                </div>
                <p id="shared-modal-message" class="modal-body"></p>
                <div data-confirm-extra></div>
                <div class="modal-actions">
                    <button type="button" id="shared-modal-cancel" class="btn btn-secondary modal-btn cancel"></button>
                    <button type="button" id="shared-modal-confirm" class="btn btn-primary modal-btn confirm"></button>
                </div>
            </div>
        </div>
    `;
    document.body.insertAdjacentHTML('beforeend', modalHTML);
    _sharedModalOverlay = document.getElementById('shared-modal-overlay');
    return _sharedModalOverlay;
}

/**
 * Show a modal dialog (Promise-based, replaces alert/confirm)
 * @param {string} title - Modal title
 * @param {string} message - Modal message
 * @param {boolean} isConfirm - If true, shows cancel button
 * @param {Object} options - Optional { confirmText, cancelText, danger, requireText, ... }
 * @returns {Promise<boolean>} - Resolves with true (confirmed) or false (cancelled)
 */
function showModal(title, message, isConfirm = false, options = {}) {
    const opts = options || {};
    return _queueSharedDialog(Object.assign({}, opts, {
        title, message, alert: !isConfirm
    })).then(r => r.confirmed);
}

/**
 * Show a rich confirmation dialog.
 * @param {Object} spec - { title, message, detail, danger, confirmText, cancelText,
 *   requireText, requireTextHint, checkbox:{label, checked, hint},
 *   onConfirm: async ({checked}) => boolean|void }
 * @returns {Promise<{confirmed:boolean, checked:boolean}>}
 */
function showConfirmDialog(spec) {
    return _queueSharedDialog(Object.assign({}, spec || {}, { alert: false }));
}

function _queueSharedDialog(spec) {
    // A dialog opened from another dialog (queued) restores focus to the original opener.
    const active = document.activeElement;
    const inDialog = !!(active && active.closest && active.closest('#shared-modal-overlay, #modal-overlay'));
    const opener = inDialog ? _sharedDialogOpener : active;
    _sharedDialogOpener = opener;
    const result = _sharedModalQueue.then(() => _showSharedDialog(spec, opener));
    _sharedModalQueue = result.catch(() => false);
    return result;
}

function _showSharedDialog(spec, opener) {
    return new Promise((resolve) => {
        const overlay = _ensureSharedModal();
        const isShared = overlay.id === 'shared-modal-overlay';
        const pick = (shared, chat) => overlay.querySelector('#' + (isShared ? shared : chat));
        const titleEl = pick('shared-modal-title', 'modal-title');
        const msgEl = pick('shared-modal-message', 'modal-message');
        const confirmBtn = pick('shared-modal-confirm', 'modal-confirm');
        const cancelBtn = pick('shared-modal-cancel', 'modal-cancel');
        const closeBtn = overlay.querySelector('[data-confirm-close]');
        const isAlert = !!spec.alert;
        const danger = !!spec.danger || !!spec.requireText;
        const requireText = spec.requireText ? String(spec.requireText).trim() : '';

        if (titleEl) titleEl.textContent = spec.title == null ? '' : spec.title;
        if (msgEl) msgEl.textContent = spec.message == null ? '' : spec.message;
        if (confirmBtn) {
            confirmBtn.textContent = spec.confirmText || t('common.btn_ok');
            confirmBtn.disabled = false;
            confirmBtn.removeAttribute('aria-busy');
            confirmBtn.classList.toggle('btn-danger', danger);
            if (isShared) confirmBtn.classList.toggle('btn-primary', !danger);
        }
        if (cancelBtn) {
            cancelBtn.disabled = false;
            cancelBtn.textContent = spec.cancelText || t('common.btn_cancel');
            cancelBtn.style.display = isAlert ? 'none' : (isShared ? '' : 'inline-block');
        }

        // Extra content (detail, type-to-confirm input, checkbox) lives in removable nodes.
        const added = [];
        let extra = overlay.querySelector('[data-confirm-extra]');
        if (!extra) {
            extra = document.createElement('div');
            extra.setAttribute('data-confirm-extra', '');
            extra.dataset.confirmInjected = '1';
            const actions = overlay.querySelector('.modal-actions');
            if (actions && actions.parentNode) actions.parentNode.insertBefore(extra, actions);
            else overlay.firstElementChild && overlay.firstElementChild.appendChild(extra);
        }
        extra.textContent = '';
        if (spec.detail) {
            const d = document.createElement('p');
            d.className = 'pw-confirm-detail';
            d.textContent = spec.detail;
            extra.appendChild(d);
        }
        let textInput = null;
        if (requireText) {
            const wrap = document.createElement('div');
            wrap.className = 'pw-confirm-field';
            const lab = document.createElement('label');
            lab.setAttribute('for', 'shared-modal-input');
            lab.textContent = spec.requireTextHint || t('common.confirm_type_hint', { text: requireText });
            textInput = document.createElement('input');
            textInput.type = 'text';
            textInput.id = 'shared-modal-input';
            textInput.className = 'form-control';
            textInput.autocomplete = 'off';
            textInput.spellcheck = false;
            textInput.placeholder = t('common.confirm_type_label');
            wrap.appendChild(lab);
            wrap.appendChild(textInput);
            extra.appendChild(wrap);
        }
        let checkEl = null;
        if (spec.checkbox && spec.checkbox.label) {
            const lab = document.createElement('label');
            lab.className = 'pw-confirm-check';
            checkEl = document.createElement('input');
            checkEl.type = 'checkbox';
            checkEl.id = 'shared-modal-check';
            checkEl.checked = !!spec.checkbox.checked;
            const txt = document.createElement('span');
            txt.textContent = spec.checkbox.label;
            lab.appendChild(checkEl);
            lab.appendChild(txt);
            extra.appendChild(lab);
            if (spec.checkbox.hint) {
                const h = document.createElement('p');
                h.className = 'pw-confirm-hint';
                h.textContent = spec.checkbox.hint;
                extra.appendChild(h);
            }
        }
        extra.hidden = !extra.childNodes.length;
        added.push(extra);

        const syncConfirmEnabled = () => {
            if (!confirmBtn || busy) return;
            confirmBtn.disabled = !!textInput && textInput.value.trim() !== requireText;
        };
        let busy = false;
        let settled = false;
        let pending = null;
        syncConfirmEnabled();

        overlay.style.display = 'flex';
        overlay.classList.add('active');
        overlay.classList.remove('open');

        // Safe default: dangerous prompts start on Cancel, type-to-confirm on the input.
        let initialFocus = confirmBtn;
        if (textInput) initialFocus = textInput;
        else if (danger && cancelBtn && !isAlert) initialFocus = cancelBtn;

        const trigger = opener && opener.isConnected ? opener : document.activeElement;

        function cleanupDom() {
            window.removeEventListener('keydown', onKey, true);
            overlay.removeEventListener('click', onOverlayClick);
            if (confirmBtn) {
                confirmBtn.removeEventListener('click', onConfirmClick);
                confirmBtn.removeAttribute('aria-busy');
                confirmBtn.disabled = false;
                confirmBtn.classList.remove('btn-danger');
                if (isShared) confirmBtn.classList.add('btn-primary');
            }
            if (cancelBtn) { cancelBtn.removeEventListener('click', onCancelClick); cancelBtn.disabled = false; }
            if (closeBtn) closeBtn.removeEventListener('click', onCancelClick);
            if (textInput) textInput.removeEventListener('input', syncConfirmEnabled);
            added.forEach(n => {
                if (n.dataset && n.dataset.confirmInjected) n.remove();
                else { n.textContent = ''; n.hidden = true; }
            });
        }

        function finish(reason) {
            if (settled) return;
            settled = true;
            overlay.style.display = 'none';
            overlay.classList.remove('active', 'open');
            cleanupDom();
            resolve(pending || { confirmed: false, checked: false });
        }

        _modalHooks.set(overlay, {
            noScroll: true,
            canClose: () => !busy,
            onClose: finish
        });

        function onCancelClick() { _closeOverlay(overlay, 'cancel'); }
        function onOverlayClick(e) { if (_isBackdropClick(e, overlay)) _closeOverlay(overlay, 'backdrop'); }
        async function onConfirmClick() {
            if (busy || !confirmBtn || confirmBtn.disabled) return;
            const checked = checkEl ? checkEl.checked : false;
            if (typeof spec.onConfirm === 'function') {
                busy = true;
                confirmBtn.disabled = true;
                confirmBtn.setAttribute('aria-busy', 'true');
                if (cancelBtn) cancelBtn.disabled = true;
                let ok = true;
                try {
                    ok = await spec.onConfirm({ checked });
                } catch (err) {
                    console.error('[AuraGo] confirm action failed:', err);
                    ok = false;
                }
                busy = false;
                if (settled) return;
                if (ok === false) {
                    confirmBtn.removeAttribute('aria-busy');
                    if (cancelBtn) cancelBtn.disabled = false;
                    syncConfirmEnabled();
                    try { confirmBtn.focus(); } catch (_) { /* noop */ }
                    return;
                }
            }
            pending = { confirmed: true, checked };
            _closeOverlay(overlay, 'confirm');
        }
        function onKey(e) {
            if (!overlay.classList.contains('active')) return;
            if (e.key === 'Escape') {
                // Handled here so page-level Escape listeners do not also react.
                e.preventDefault();
                e.stopPropagation();
                _closeOverlay(overlay, 'esc');
                return;
            }
            if (e.key !== 'Enter' || e.isComposing) return;
            const active = document.activeElement;
            if (active && active !== document.body && active !== overlay) {
                if (active === textInput) {
                    if (confirmBtn && !confirmBtn.disabled) { e.preventDefault(); onConfirmClick(); }
                    return;
                }
                // Buttons, links, checkboxes and textareas keep their native Enter behaviour.
                if (active.matches('button, a[href], input, select, textarea, [contenteditable="true"], [role="button"]')) return;
            }
            // No control focused: Enter confirms only for plain (non-dangerous) prompts.
            if (danger || textInput || checkEl) return;
            if (confirmBtn && !confirmBtn.disabled) { e.preventDefault(); onConfirmClick(); }
        }

        if (confirmBtn) confirmBtn.addEventListener('click', onConfirmClick);
        if (cancelBtn) cancelBtn.addEventListener('click', onCancelClick);
        if (closeBtn) closeBtn.addEventListener('click', onCancelClick);
        if (textInput) textInput.addEventListener('input', syncConfirmEnabled);
        overlay.addEventListener('click', onOverlayClick);
        window.addEventListener('keydown', onKey, true);

        // Engage controller (ARIA, focus trap, inert background, restore).
        _modalCtl.open(overlay, { initialFocus, trigger });
    });
}

/**
 * Show confirmation dialog (replaces confirm())
 *   showConfirm(message)
 *   showConfirm(title, message)
 *   showConfirm(title, message, {danger, confirmText, cancelText, requireText})
 * @returns {Promise<boolean>}
 */
function showConfirm(title, message, options) {
    if (arguments.length === 1) {
        message = title;
        title = t('common.confirm_title');
    } else if (arguments.length === 2 && message && typeof message === 'object') {
        options = message;
        message = title;
        title = t('common.confirm_title');
    }
    const opts = options || {};
    return showModal(title, message, true, Object.assign({
        confirmText: t('common.btn_yes'),
        cancelText: t('common.btn_no')
    }, opts));
}

/**
 * Show alert dialog (replaces alert())
 *   showAlert(message) | showAlert(title, message)
 * @returns {Promise<boolean>}
 */
function showAlert(title, message) {
    if (arguments.length === 1) {
        message = title;
        title = t('common.alert_title');
    }
    return showModal(title, message, false, { confirmText: t('common.btn_ok') });
}

function ensureHeadAsset(tagName, attrs) {
    const selectorParts = [tagName];
    if (attrs.rel) selectorParts.push(`[rel="${attrs.rel}"]`);
    if (attrs.href) selectorParts.push(`[href="${attrs.href}"]`);
    if (attrs.name) selectorParts.push(`[name="${attrs.name}"]`);
    if (attrs.sizes) selectorParts.push(`[sizes="${attrs.sizes}"]`);
    const selector = selectorParts.join('');
    if (document.head.querySelector(selector)) return;

    const el = document.createElement(tagName);
    Object.entries(attrs).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
            el.setAttribute(key, value);
        }
    });
    document.head.appendChild(el);
}

function ensureBrandIcons() {
    ensureHeadAsset('link', {
        rel: 'apple-touch-icon',
        sizes: '180x180',
        href: '/apple-touch-icon.png'
    });
    ensureHeadAsset('link', {
        rel: 'icon',
        type: 'image/png',
        sizes: '96x96',
        href: '/favicon-96x96.png'
    });
    ensureHeadAsset('link', {
        rel: 'icon',
        type: 'image/svg+xml',
        href: '/favicon.svg'
    });
    ensureHeadAsset('link', {
        rel: 'shortcut icon',
        href: '/favicon.ico'
    });
    ensureHeadAsset('link', {
        rel: 'manifest',
        href: '/site.webmanifest'
    });
    ensureHeadAsset('meta', {
        name: 'apple-mobile-web-app-title',
        content: 'AuraGo'
    });
    ensureHeadAsset('meta', {
        name: 'apple-mobile-web-app-capable',
        content: 'yes'
    });
    ensureHeadAsset('meta', {
        name: 'mobile-web-app-capable',
        content: 'yes'
    });
    ensureHeadAsset('meta', {
        name: 'theme-color',
        content: '#111827'
    });
}

function _applySharedPageTitle(dict) {
    const root = document.documentElement;
    if (!root || !dict) return;

    const exactKey = root.getAttribute('data-i18n-page-title');
    const sectionKey = root.getAttribute('data-i18n-page-section');
    if (exactKey) {
        const translated = dict[exactKey];
        if (translated) document.title = translated;
        return;
    }
    if (sectionKey) {
        const translated = dict[sectionKey];
        if (translated) document.title = `AuraGo – ${translated}`;
    }
}

/**
 * Apply translations to all elements with data-i18n attributes.
 * Supports data-i18n-attr to set a specific attribute instead of textContent.
 * Only updates if a translation exists (does not overwrite with the raw key).
 */
function _applySharedI18nBase() {
    const dict = typeof I18N !== 'undefined' ? I18N : null;
    if (!dict) return; // I18N not loaded yet — skip
    _applySharedPageTitle(dict);
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        const translated = dict[key];
        if (!translated) return; // no translation → keep existing text
        const attr = el.getAttribute('data-i18n-attr');
        if (attr) {
            el.setAttribute(attr, translated);
        } else {
            el.textContent = translated;
        }
    });
    document.querySelectorAll('[data-i18n-html]').forEach(el => {
        const translated = dict[el.getAttribute('data-i18n-html')];
        if (translated) renderI18nMultilineText(el, translated);
    });
    // Also handle data-i18n-placeholder, data-i18n-title, data-i18n-aria-label.
    // Keep data-i18n-ph as a temporary compatibility alias during refactors.
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
        const v = dict[el.getAttribute('data-i18n-placeholder')];
        if (v) el.placeholder = v;
    });
    document.querySelectorAll('[data-i18n-ph]').forEach(el => {
        const v = dict[el.getAttribute('data-i18n-ph')];
        if (v) el.placeholder = v;
    });
    document.querySelectorAll('[data-i18n-title]').forEach(el => {
        const v = dict[el.getAttribute('data-i18n-title')];
        if (v) el.title = v;
    });
    document.querySelectorAll('[data-i18n-aria-label]').forEach(el => {
        const v = dict[el.getAttribute('data-i18n-aria-label')];
        if (v) el.setAttribute('aria-label', v);
    });
}

function renderI18nMultilineText(el, text) {
    el.replaceChildren();
    String(text).split('\n').forEach((part, index) => {
        if (index > 0) el.appendChild(document.createElement('br'));
        el.appendChild(document.createTextNode(part));
    });
}

function applyI18n() {
    _applySharedI18nBase();
}

window._auragoApplySharedI18n = _applySharedI18nBase;

// ═══════════════════════════════════════════════════════════════
// RADIAL NAVIGATION MENU INJECTION
// ═══════════════════════════════════════════════════════════════

/**
 * Inject the radial navigation menu HTML into the page.
 * Place a <div id="radialMenuAnchor"></div> where the menu should appear.
 * Automatically detects the current page and marks it as active.
 */
function injectRadialMenu() {
    const anchor = document.getElementById('radialMenuAnchor');
    if (!anchor) return;

    // Detect current page from URL
    const path = window.location.pathname;
    const allPages = [
        { href: '/', icon: '💬', key: 'common.nav_chat' },
        { href: '/dashboard', icon: '📊', key: 'common.nav_dashboard' },
        { href: '/desktop', icon: '▣', key: 'common.nav_desktop' },
        { href: '/plans', icon: '🗺️', key: 'common.nav_plans' },
        { href: '/missions', icon: '🚀', key: 'common.nav_missions' },
        { href: '/cheatsheets', icon: '📋', key: 'common.nav_cheatsheets' },
        { href: '/media', icon: '📁', key: 'common.nav_media' },
        { href: '/knowledge', icon: '📚', key: 'common.nav_knowledge' },
        { href: '/containers', icon: '🐳', key: 'common.nav_containers' },
        { href: '/skills', icon: '🧩', key: 'common.nav_skills' },
        { href: '/truenas', icon: '🖥️', key: 'common.nav_truenas' },
        { href: '/config', icon: '⚙️', key: 'common.nav_config' },
        { href: '/invasion', icon: '🥚', key: 'common.nav_invasion' },
    ];
    const hiddenRadialPages = new Set(['/plans', '/truenas']);
    const pages = allPages.filter((page) => !hiddenRadialPages.has(page.href));

    const totalItems = pages.length + 1;
    const renderItem = (p, index) => {
        const active = (p.href === '/' && path === '/') ||
            (p.href !== '/' && path.startsWith(p.href)) ? ' active' : '';
        const itemIndex = index + 1;
        const openDelay = (itemIndex * 0.03).toFixed(2);
        const closeDelay = ((totalItems - itemIndex + 1) * 0.03).toFixed(2);
        return `<a href="${p.href}" class="radial-item${active}" style="--radial-index:${itemIndex};--radial-open-delay:${openDelay}s;--radial-close-delay:${closeDelay}s"><span class="radial-item-label" data-i18n="${p.key}">${t(p.key)}</span><span class="radial-item-icon">${p.icon}</span></a>`;
    };
    const items = pages.map((p, index) => renderItem(p, index)).join('\n            ');
    const logoutIndex = totalItems;
    const logoutOpenDelay = (logoutIndex * 0.03).toFixed(2);
    const logoutCloseDelay = (0.03).toFixed(2);

    anchor.innerHTML = `
    <nav class="radial-menu" id="radialMenu">
        <button class="radial-trigger" id="radialTrigger" type="button" aria-expanded="false" aria-controls="radialItems" aria-label="${t('common.nav_aria_label')}">
            <div class="radial-icon"><span></span><span></span><span></span></div>
        </button>
        <div class="radial-items" id="radialItems" inert>
            ${items}
            <button id="radialLogout" type="button" class="radial-item radial-item-button is-hidden" data-logout-action="true" style="--radial-index:${logoutIndex};--radial-open-delay:${logoutOpenDelay}s;--radial-close-delay:${logoutCloseDelay}s"><span class="radial-item-label" data-i18n="common.nav_logout">${t('common.nav_logout')}</span><span class="radial-item-icon">🔓</span></button>
        </div>
    </nav>
    <div class="radial-backdrop" id="radialBackdrop"></div>`;

    // Re-initialize radial menu events for the new DOM elements
    const trigger = document.getElementById('radialTrigger');
    if (trigger) trigger.dataset.initialized = '';
    initRadialMenu();

    // A menu injected again after initShared (Desktop, Plans) needs its own
    // Logout binding (initLogoutLinks never binds twice) and, once checkAuth
    // has seen auth enabled, a visible Logout item.
    initLogoutLinks();
    if (window._auragoAuthEnabled === true) {
        const radialLogout = document.getElementById('radialLogout');
        if (radialLogout) radialLogout.classList.remove('is-hidden');
    }
}

// ═══════════════════════════════════════════════════════════════
// RADIAL MENU
// ═══════════════════════════════════════════════════════════════

/**
 * Initialize the radial navigation menu
 */
function initRadialMenu() {
    const menu = document.getElementById('radialMenu');
    const trigger = document.getElementById('radialTrigger');
    const backdrop = document.getElementById('radialBackdrop');

    if (!menu || !trigger) {
        return;
    }

    // Prevent double initialization
    if (trigger.dataset.initialized === 'true') {
        return;
    }
    trigger.dataset.initialized = 'true';

    // Desktop also closes the menu directly when another surface takes over.
    const items = menu.querySelector('.radial-items');
    const syncNavigation = () => {
        const open = menu.classList.contains('open');
        trigger.setAttribute('aria-expanded', String(open));
        if (!items) return;
        if (!open && items.contains(document.activeElement)) trigger.focus({ preventScroll: true });
        items.inert = !open;
    };
    syncNavigation();
    new MutationObserver(syncNavigation).observe(menu, { attributes: true, attributeFilter: ['class'] });

    function openMenu() {
        menu.classList.add('open');
        syncNavigation();
        if (backdrop) backdrop.classList.add('open');
    }

    function closeMenu() {
        menu.classList.remove('open');
        syncNavigation();
        if (backdrop) backdrop.classList.remove('open');
    }

    trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        if (menu.classList.contains('open')) {
            closeMenu();
        } else {
            openMenu();
        }
    });

    if (backdrop) {
        backdrop.addEventListener('click', closeMenu);
    }

    // Close on Escape key
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && menu.classList.contains('open')) {
            closeMenu();
        }
    });

    // Close when clicking outside
    document.addEventListener('click', (e) => {
        if (menu.classList.contains('open') && !menu.contains(e.target)) {
            closeMenu();
        }
    });
}

// ═══════════════════════════════════════════════════════════════
// AUTHENTICATION
// ═══════════════════════════════════════════════════════════════

window.AuraAuth = window.AuraAuth || {};

(function () {
    'use strict';

    var authRedirectInProgress = false;
    var originalFetch = typeof window.fetch === 'function' ? window.fetch.bind(window) : null;
    var sessionAuthenticated = null;
    var sessionTimer = null;
    var renewal = null;
    var nextActivityAt = 0;

    async function verifySessionExpiry() {
        sessionTimer = null;
        // A renewal already in flight must settle before checking its cookie.
        if (renewal) await renewal;
        if (window._logoutInProgress) return;
        await checkAuth();
        // Retry transport failures, but never turn a timer into user activity.
        if (!sessionTimer && sessionAuthenticated && !authRedirectInProgress) {
            sessionTimer = setTimeout(verifySessionExpiry, 30000);
        }
    }

    function observeSessionStatus(data) {
        if (window._logoutInProgress || isLoginOrSetupPage()) return;
        clearTimeout(sessionTimer);
        sessionTimer = null;
        if (!data) {
            if (sessionAuthenticated !== false) sessionTimer = setTimeout(verifySessionExpiry, 30000);
            return;
        }
        sessionAuthenticated = !!(data.enabled && data.authenticated);
        if (sessionAuthenticated && Number.isFinite(data.expires_in_seconds)) {
            // Recheck the shared cookie: another tab may have renewed it.
            sessionTimer = setTimeout(verifySessionExpiry,
                Math.min(2147483647, Math.max(1000, data.expires_in_seconds * 1000)));
        }
    }

    function recordSessionActivity(event) {
        if (!event.isTrusted || document.visibilityState === 'hidden' || !sessionAuthenticated ||
            window._logoutInProgress || authRedirectInProgress || renewal || Date.now() < nextActivityAt) return;
        nextActivityAt = Date.now() + 30000;
        var controller = new AbortController();
        var timeout = setTimeout(function () { controller.abort(); }, 8000);
        renewal = originalFetch('/api/auth/activity', {
            method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: controller.signal
        }).then(function (resp) {
            handleFetchAuthResponse('/api/auth/activity', resp);
            return resp.ok ? resp.json() : null;
        }).then(function (data) {
            if (data) observeSessionStatus(data);
        }).catch(function () {
            nextActivityAt = Date.now() + 5000;
        }).finally(function () {
            clearTimeout(timeout);
            renewal = null;
        });
    }

    function currentPathWithQuery() {
        return (window.location.pathname || '/') + (window.location.search || '');
    }

    function isLoginOrSetupPage() {
        var path = window.location.pathname || '';
        return path.indexOf('/login') !== -1 || path.indexOf('/setup') !== -1;
    }

    function loginURL() {
        return '/auth/login?redirect=' + encodeURIComponent(currentPathWithQuery());
    }

    function redirectToLogin() {
        if (authRedirectInProgress || isLoginOrSetupPage()) return;
        authRedirectInProgress = true;
        document.dispatchEvent(new CustomEvent('aurago:auth-ended'));
        window.location.replace(loginURL());
    }

    function requestPath(input) {
        try {
            var raw = typeof input === 'string' ? input : (input && input.url) || '';
            if (!raw) return '';
            var url = new URL(raw, window.location.origin);
            if (url.origin !== window.location.origin) return '';
            return url.pathname;
        } catch (_) {
            return '';
        }
    }

    function shouldMonitorFetch(input) {
        var path = requestPath(input);
        if (!path) return false;
        if (path.indexOf('/auth/') === 0) return false;
        if (path === '/api/auth/status') return false;
        return true;
    }

    function handleFetchAuthResponse(input, resp) {
        if (!resp || !shouldMonitorFetch(input)) return;
        if (resp.status === 401) {
            redirectToLogin();
            return;
        }
        if (resp.redirected && resp.url) {
            try {
                var redirected = new URL(resp.url, window.location.origin);
                if (redirected.origin === window.location.origin && redirected.pathname.indexOf('/auth/login') === 0) {
                    redirectToLogin();
                }
            } catch (_) { }
        }
    }

    window.AuraAuth.redirectToLogin = redirectToLogin;
    window.AuraAuth.loginURL = loginURL;
    window.AuraAuth.nativeFetch = originalFetch;
    window.AuraAuth.handleFetchAuthResponse = handleFetchAuthResponse;
    window.AuraAuth.observeSessionStatus = observeSessionStatus;
    window.AuraAuth.stopSessionActivity = function () {
        sessionAuthenticated = false;
        clearTimeout(sessionTimer);
        sessionTimer = null;
        // Logout clears the cookie after any earlier Set-Cookie has arrived.
        return renewal;
    };

    if (!window._auragoAuthAwareFetchInstalled && originalFetch) {
        window._auragoAuthAwareFetchInstalled = true;
        window.fetch = function auragoAuthAwareFetch(input, init) {
            return originalFetch(input, init).then(function (resp) {
                try { handleFetchAuthResponse(input, resp); } catch (_) { }
                return resp;
            });
        };
        if (!isLoginOrSetupPage()) {
            ['pointerdown', 'pointermove', 'keydown', 'input', 'wheel'].forEach(function (type) {
                window.addEventListener(type, recordSessionActivity, { capture: true, passive: true });
            });
            document.addEventListener('visibilitychange', function () {
                if (document.visibilityState !== 'hidden' && sessionAuthenticated) {
                    clearTimeout(sessionTimer);
                    verifySessionExpiry();
                }
            });
        }
    }
}());

/**
 * Check auth status and show logout button if enabled
 */
async function checkAuth() {
    try {
        const resp = await fetch('/api/auth/status', { credentials: 'same-origin', cache: 'no-store' });
        if (resp.ok) {
            const data = await resp.json();
            window.AuraAuth.observeSessionStatus(data);
            // injectRadialMenu reveals Logout in a menu injected after this check.
            window._auragoAuthEnabled = !!data.enabled;
            document.dispatchEvent(new CustomEvent('aurago:auth-status', { detail: { enabled: !!data.enabled, authenticated: data.authenticated === true } }));
            if (data.enabled) {
                if (data.authenticated === false) {
                    window.AuraAuth.redirectToLogin();
                    return;
                }
                // Show radial logout
                const radialLogout = document.getElementById('radialLogout');
                if (radialLogout) {
                    radialLogout.classList.remove('is-hidden');
                }
                // Show header logout if exists
                const headerLogout = document.getElementById('logout-btn');
                if (headerLogout) {
                    headerLogout.classList.remove('is-hidden');
                }
            }
        } else {
            window.AuraAuth.observeSessionStatus(null);
        }
    } catch (e) {
        // A transient startup failure must not disable activity renewal forever.
        window.AuraAuth.observeSessionStatus(null);
    }
}

function initLogoutLinks() {
    document.querySelectorAll('[data-logout-action="true"]').forEach(link => {
        if (link.dataset.logoutBound === 'true') return;
        link.dataset.logoutBound = 'true';
        const handler = function (e) {
            e.preventDefault();
            e.stopPropagation();
            performLogout();
        };
        link.addEventListener('click', handler);
        link.addEventListener('pointerup', handler);
        link.addEventListener('touchend', handler, { passive: false });
    });
}

async function performLogout() {
    if (window.AuraDesktopSessionActions?.requestLogout) {
        return window.AuraDesktopSessionActions.requestLogout();
    }
    return performAuthenticatedLogout();
}

async function performAuthenticatedLogout() {
    if (window._logoutInProgress) return;
    window._logoutInProgress = true;
    document.dispatchEvent(new CustomEvent('aurago:auth-ended'));
    await window.AuraAuth.stopSessionActivity();

    const menu = document.getElementById('radialMenu');
    const backdrop = document.getElementById('radialBackdrop');
    if (menu) menu.classList.remove('open');
    if (backdrop) backdrop.classList.remove('open');

    const fallbackURL = '/auth/logout?ts=' + Date.now();
    const postFallback = () => {
        const form = document.createElement('form');
        form.method = 'POST';
        form.action = fallbackURL;
        document.body.appendChild(form);
        form.submit();
    };
    const apiLogoutURL = '/api/auth/logout?ts=' + Date.now();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const fallbackTimer = setTimeout(() => {
        if (controller) controller.abort();
        postFallback();
    }, 1800);

    try {
        const resp = await fetch(apiLogoutURL, {
            method: 'POST',
            credentials: 'same-origin',
            cache: 'no-store',
            signal: controller ? controller.signal : undefined,
            headers: {
                'X-Requested-With': 'XMLHttpRequest',
                'Accept': 'application/json'
            }
        });
        if (resp.ok) {
            clearTimeout(fallbackTimer);
            const data = await resp.json().catch(() => ({}));
            const redirect = data.redirect || '/auth/login';
            // Validate redirect: only allow relative paths starting with /
            const allowed = redirect === '/auth/login' || (/^\/[a-zA-Z0-9._~!$&'()*+,;=:@-]*$/).test(redirect);
            window.location.replace(allowed ? redirect : '/auth/login');
            return true;
        }
    } catch (_) {
        // Fallback below
    }

    clearTimeout(fallbackTimer);
    postFallback();
    return true;
}

// ═══════════════════════════════════════════════════════════════
// TOAST NOTIFICATIONS
// ═══════════════════════════════════════════════════════════════

/**
 * Show a toast notification
 * @param {string} message - The message to display
 * @param {string} type - 'success', 'error', or 'warning'
 * @param {number} [duration] - Duration in milliseconds (default: 3000, errors 6000)
 */
function showToast(message, type = 'success', duration) {
    if (type === 'warn') type = 'warning';
    if (!Number.isFinite(duration)) duration = type === 'error' ? 6000 : 3000;
    // Remove existing toast
    const existing = document.getElementById('toast');
    if (existing) {
        existing.remove();
    }

    const toast = document.createElement('div');
    toast.id = 'toast';
    toast.className = `toast ${type}`;
    toast.textContent = message;
    // P2-17: Announce toasts to screen readers. Errors/warnings are
    // assertive (interrupt) so the user is informed about failures
    // immediately; success/info are polite (queued) so they do not
    // disrupt the current speech.
    const isAssertive = type === 'error' || type === 'warning';
    toast.setAttribute('role', isAssertive ? 'alert' : 'status');
    toast.setAttribute('aria-live', isAssertive ? 'assertive' : 'polite');
    toast.setAttribute('aria-atomic', 'true');
    document.body.appendChild(toast);

    // Trigger animation
    requestAnimationFrame(() => {
        toast.classList.add('show');
    });

    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 400);
    }, duration);
}

// ═══════════════════════════════════════════════════════════════
// MODAL UTILITIES
// ═══════════════════════════════════════════════════════════════

/**
 * Internal modal controller that adds accessibility primitives to all
 * modal overlays without breaking existing call sites:
 *  - role="dialog", aria-modal="true", aria-labelledby (best effort)
 *  - Initial focus on the first focusable element (or the title)
 *  - Focus trap (Tab / Shift+Tab cycle inside the topmost modal)
 *  - Focus restore to the trigger element on close
 *  - inert on background siblings (with aria-hidden fallback)
 *  - Modal stack so only the topmost dialog reacts to Escape / focus
 *
 * Public API surface remains `openModal(id)`, `closeModal(id)`,
 * `showModal(...)`. Existing inline-onclick callers keep working.
 */
const _modalCtl = (function () {
    const FOCUSABLE = [
        'a[href]', 'button:not([disabled])', 'input:not([disabled]):not([type="hidden"])',
        'select:not([disabled])', 'textarea:not([disabled])',
        '[tabindex]:not([tabindex="-1"])', '[contenteditable="true"]'
    ].join(',');

    const supportsInert = typeof HTMLElement !== 'undefined' && 'inert' in HTMLElement.prototype;
    const stack = []; // entries: { modal, trigger, hidden: Element[], selfRestore?: Function }

    function focusables(root) {
        if (!root) return [];
        const list = root.querySelectorAll(FOCUSABLE);
        return Array.prototype.filter.call(list, el => {
            if (el.disabled || el.getAttribute('aria-hidden') === 'true') return false;
            // Visible-ish check: skip elements with display:none / visibility:hidden.
            if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return false;
            return true;
        });
    }

    function setBackgroundInert(modal) {
        const hidden = [];
        const siblings = [];
        for (let branch = modal; branch && branch !== document.body; branch = branch.parentElement) {
            if (branch.parentElement) siblings.push(...Array.from(branch.parentElement.children).filter(node => node !== branch));
        }
        siblings.forEach(node => {
            if (node === modal) return;
            // Skip elements that already are modals managed by us further up
            // the stack (their entries already touched them).
            if (supportsInert) {
                if (!node.inert) {
                    node.inert = true;
                    hidden.push({ node, restore: () => { node.inert = false; } });
                }
            } else {
                const prev = node.getAttribute('aria-hidden');
                node.setAttribute('aria-hidden', 'true');
                hidden.push({ node, restore: () => {
                    if (prev === null) node.removeAttribute('aria-hidden');
                    else node.setAttribute('aria-hidden', prev);
                } });
            }
        });
        return hidden;
    }

    function liftModalFromBackgroundInert(modal) {
        if (!modal) return null;
        if (supportsInert) {
            const wasInert = !!modal.inert;
            if (wasInert) modal.inert = false;
            return () => { modal.inert = wasInert; };
        }

        const prevAriaHidden = modal.getAttribute('aria-hidden');
        if (prevAriaHidden === 'true') modal.removeAttribute('aria-hidden');
        return () => {
            if (prevAriaHidden === null) modal.removeAttribute('aria-hidden');
            else modal.setAttribute('aria-hidden', prevAriaHidden);
        };
    }

    function ensureDialogAria(modal) {
        if (!modal.getAttribute('role')) modal.setAttribute('role', 'dialog');
        if (!modal.getAttribute('aria-modal')) modal.setAttribute('aria-modal', 'true');
        if (!modal.getAttribute('aria-labelledby')) {
            // Try to discover a heading inside the modal as the label.
            const titleEl = modal.querySelector(
                '.modal-title, .modal-header h1, .modal-header h2, .modal-header h3, h1, h2, h3'
            );
            if (titleEl) {
                if (!titleEl.id) titleEl.id = 'modal-title-' + Math.random().toString(36).slice(2, 9);
                modal.setAttribute('aria-labelledby', titleEl.id);
            }
        }
    }

    function pickInitialFocus(modal, explicit) {
        if (explicit) {
            const el = typeof explicit === 'string'
                ? modal.querySelector(explicit) : explicit;
            if (el && typeof el.focus === 'function') return el;
        }
        const list = focusables(modal);
        if (list.length) return list[0];
        // Fall back to the title (programmatic focus only).
        const title = modal.querySelector('.modal-title, [aria-labelledby], h1, h2, h3');
        if (title) {
            if (!title.hasAttribute('tabindex')) title.setAttribute('tabindex', '-1');
            return title;
        }
        return modal;
    }

    function onKeydown(e) {
        if (!stack.length) return;
        const top = stack[stack.length - 1];
        if (!top || !top.modal.contains(document.activeElement) && e.key !== 'Tab') {
            // If focus has escaped the modal, pull it back on Tab.
        }
        if (e.key === 'Tab') {
            const list = focusables(top.modal);
            if (!list.length) {
                e.preventDefault();
                top.modal.focus();
                return;
            }
            const first = list[0];
            const last = list[list.length - 1];
            const active = document.activeElement;
            if (e.shiftKey) {
                if (active === first || !top.modal.contains(active)) {
                    e.preventDefault();
                    last.focus();
                }
            } else {
                if (active === last || !top.modal.contains(active)) {
                    e.preventDefault();
                    first.focus();
                }
            }
        }
    }

    function open(modal, options) {
        if (!modal) return null;
        options = options || {};
        // Additive options: aria:false skips ensureDialogAria, background:'keep' leaves
        // the rest of the page interactive (no inert), keepFocus:true leaves focus alone
        // when it is already inside the modal. Defaults keep the original behaviour.
        if (options.aria !== false) ensureDialogAria(modal);
        const trigger = options.trigger || document.activeElement;
        const selfRestore = liftModalFromBackgroundInert(modal);
        const hidden = options.background === 'keep' ? [] : setBackgroundInert(modal);
        const entry = { modal, trigger, hidden, selfRestore };
        stack.push(entry);
        if (stack.length === 1) {
            document.addEventListener('keydown', onKeydown, true);
        }
        // Focus next tick so the modal has rendered.
        setTimeout(() => {
            if (options.keepFocus && modal.contains(document.activeElement)) return;
            const target = pickInitialFocus(modal, options.initialFocus);
            if (target && typeof target.focus === 'function') {
                try { target.focus({ preventScroll: false }); } catch (_) { target.focus(); }
            }
        }, 0);
        return entry;
    }

    function close(modal) {
        if (!modal) return;
        // Find the topmost matching entry (handles double-close gracefully).
        let idx = -1;
        for (let i = stack.length - 1; i >= 0; i--) {
            if (stack[i].modal === modal) { idx = i; break; }
        }
        if (idx < 0) return;
        const entry = stack.splice(idx, 1)[0];
        entry.hidden.forEach(h => { try { h.restore(); } catch (_) { /* noop */ } });
        if (entry.selfRestore) {
            try { entry.selfRestore(); } catch (_) { /* noop */ }
        }
        if (!stack.length) {
            document.removeEventListener('keydown', onKeydown, true);
        }
        // Restore focus to the trigger if it is still in the document.
        const trig = entry.trigger;
        if (trig && document.contains(trig) && typeof trig.focus === 'function') {
            try { trig.focus({ preventScroll: true }); } catch (_) { trig.focus(); }
        }
    }

    function isOpen(modal) { return stack.some(e => e.modal === modal); }
    // Stale entries (pages that hide a modal via classList) are ignored.
    function showing() {
        return stack.filter(e => e.modal.isConnected &&
            (e.modal.classList.contains('active') || e.modal.classList.contains('open')));
    }
    // Overlays that hold the page scroll lock; a shared confirm (noScroll) never does.
    function depth() {
        return showing().filter(e => { const h = _modalHooks.get(e.modal); return !(h && h.noScroll); }).length;
    }
    function top() { const l = showing(); return l.length ? l[l.length - 1].modal : null; }

    return { open, close, focusables, isOpen, depth, top };
})();

// Shared with js/precision/workspace.js (a classic-script const is not a window property).
window.AuraModalController = _modalCtl;

// A legacy end event must not replace the richer verdict for the same tool run.
window.shouldShowAgentToolStatus = (() => {
    const outcomes = new WeakMap();
    const finalStates = new Set(['succeeded', 'sanitized', 'failed', 'blocked', 'cancelled', 'unknown', 'deferred', 'needs_setup']);
    return (owner, data) => {
        if (!owner) return true;
        const event = data.event || data.type;
        const payload = data.payload || data;
        const name = String(payload.tool_name || payload.toolName || data.detail || data.message || '').trim();
        let known = outcomes.get(owner);
        if (!known) { known = new Set(); outcomes.set(owner, known); }
        if (event === 'tool_start' || event === 'agent_action' && payload.state === 'started') known.delete(name);
        if (event === 'agent_action' && finalStates.has(payload.state)) known.add(name);
        return event !== 'tool_end' || !known.has(name);
    };
})();

// Both chat surfaces keep questions retryable until the server accepts the answer or stop.
window.bindAgentQuestionDialog = function (overlay, sessionId, questionId, endpoint, errorText) {
    let pending = false;
    const error = overlay.querySelector('[data-question-error]');
    const cancel = overlay.querySelector('[data-question-cancel]');
    const close = () => { _modalCtl.close(overlay); overlay.remove(); };
    const send = async (stopping, selectedValue, freeText) => {
        if (pending) return;
        pending = true;
        error.textContent = '';
        overlay.querySelectorAll('button, input').forEach(el => { el.disabled = true; });
        try {
            const response = await fetch(stopping ? '/api/admin/stop' : endpoint, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ session_id: sessionId, question_id: questionId, selected_value: selectedValue || '', free_text: freeText || '' })
            });
            const body = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(body.error || body.message || ('HTTP ' + response.status));
            if (body.status !== (stopping ? 'success' : 'ok')) throw new Error(body.message || errorText);
            close();
        } catch (err) {
            error.textContent = errorText + (err.message === errorText ? '' : ': ' + (err.message || String(err)));
            overlay.querySelectorAll('button, input').forEach(el => { el.disabled = false; });
            cancel.focus();
        } finally { pending = false; }
    };
    cancel.addEventListener('click', () => send(true));
    overlay.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        event.preventDefault(); event.stopPropagation();
        send(true);
    });
    overlay.classList.add('active');
    _modalCtl.open(overlay);
    overlay._closeQuestion = close;
    return { close, submit: (value, text) => send(false, value, text) };
};

/**
 * Close an overlay through the single shared path: controller teardown, class
 * reset, scroll restore, onClose hook and a bubbling "modal:close" event.
 * Returns false when the overlay vetoed the close (e.g. a busy confirm).
 */
function _closeOverlay(modal, reason) {
    if (!modal) return false;
    const hook = _modalHooks.get(modal);
    if (hook && typeof hook.canClose === 'function' && hook.canClose(reason) === false) return false;
    _modalHooks.delete(modal);
    _modalCtl.close(modal);
    modal.classList.remove('active');
    modal.classList.remove('open');
    if (!(hook && hook.noScroll) && _modalCtl.depth() === 0) {
        document.body.style.overflow = '';
    }
    if (hook && typeof hook.onClose === 'function') {
        try { hook.onClose(reason); } catch (e) { console.error('[AuraGo] modal onClose failed:', e); }
    }
    try {
        modal.dispatchEvent(new CustomEvent('modal:close', { bubbles: true, detail: { reason } }));
    } catch (_) { /* noop */ }
    return true;
}

/**
 * Open a modal by ID
 * Supports both legacy 'open' class and new 'active' class
 * @param {string} id - The modal overlay ID
 * @param {Object} [options] - { initialFocus: selector|Element, onClose(reason), canClose(reason) -> false vetoes }
 */
function openModal(id, options) {
    const modal = document.getElementById(id);
    if (modal) {
        const opts = options && typeof options === 'object' ? options : {};
        modal.classList.add('active');
        modal.classList.add('open');
        document.body.style.overflow = 'hidden';
        if (typeof opts.onClose === 'function' || typeof opts.canClose === 'function') {
            _modalHooks.set(modal, { onClose: opts.onClose, canClose: opts.canClose });
        }
        // Overlays inserted after initModals ran (dialogs built on demand) get the same backdrop close.
        if (window._modalsInitialized && modal.classList.contains('modal-overlay')) _bindBackdropClose(modal);
        if (_modalCtl.isOpen(modal)) _modalCtl.close(modal); // drop a stale entry, then re-engage
        _modalCtl.open(modal, { initialFocus: opts.initialFocus });
    }
}

/**
 * Close a modal by ID
 * Supports both legacy 'open' class and new 'active' class
 * @param {string} id - The modal overlay ID
 * @param {string} [reason='api'] - Passed to onClose ('esc', 'backdrop', 'api', ...)
 */
function closeModal(id, reason) {
    const modal = document.getElementById(id);
    if (modal) {
        _closeOverlay(modal, typeof reason === 'string' ? reason : 'api');
    }
}

// ═══════════════════════════════════════════════════════════════
// TOGGLE SWITCH UTILITIES
// ═══════════════════════════════════════════════════════════════

/**
 * Initialize toggle switches with checkbox input
 * For use with: <label class="toggle"><input type="checkbox"><span class="slider"></span></label>
 */
function initToggles() {
    document.querySelectorAll('.toggle input[type="checkbox"]').forEach(checkbox => {
        // Ensure the toggle reflects the checkbox state visually
        checkbox.addEventListener('change', function() {
            // The CSS handles the visual state via :checked + .slider
            // This listener is for any additional JS logic
            const event = new CustomEvent('toggleChange', {
                detail: { checked: this.checked, toggle: this.closest('.toggle') }
            });
            this.closest('.toggle').dispatchEvent(event);
        });
    });
}

/**
 * Get the checked state of a toggle
 * @param {string|Element} toggle - The toggle element or its ID
 * @returns {boolean}
 */
function getToggleState(toggle) {
    const el = typeof toggle === 'string' ? document.getElementById(toggle) : toggle;
    if (!el) return false;
    const checkbox = el.querySelector('input[type="checkbox"]');
    return checkbox ? checkbox.checked : el.classList.contains('on');
}

/**
 * Set the checked state of a toggle
 * @param {string|Element} toggle - The toggle element or its ID
 * @param {boolean} checked
 */
function setToggleState(toggle, checked) {
    const el = typeof toggle === 'string' ? document.getElementById(toggle) : toggle;
    if (!el) return;
    const checkbox = el.querySelector('input[type="checkbox"]');
    if (checkbox) {
        checkbox.checked = checked;
        checkbox.dispatchEvent(new Event('change'));
    } else {
        el.classList.toggle('on', checked);
    }
}

/**
 * Initialize modal close on backdrop click and Escape key
 */
const _backdropBound = new WeakSet();
function _bindBackdropClose(overlay) {
    if (!overlay || _backdropBound.has(overlay)) return;
    _backdropBound.add(overlay);
    overlay.addEventListener('click', (e) => {
        if (_isBackdropClick(e, overlay)) {
            _closeOverlay(overlay, 'backdrop');
        }
    });
}

function initModals() {
    if (window._modalsInitialized) return;
    window._modalsInitialized = true;

    document.querySelectorAll('.modal-overlay').forEach(_bindBackdropClose);

    document.addEventListener('keydown', (e) => {
        if (e.defaultPrevented) return;
        if (e.key === 'Escape') {
            // Close the topmost modal: the controller's stack top when it is
            // still showing, otherwise the last active overlay in the document.
            let topmost = _modalCtl.top();
            if (!topmost) {
                const modals = document.querySelectorAll('.modal-overlay.active, .modal-overlay.open');
                topmost = modals.length ? modals[modals.length - 1] : null;
            }
            if (topmost) _closeOverlay(topmost, 'esc');
        }
    });
}

// ═══════════════════════════════════════════════════════════════
// UTILITY FUNCTIONS
// ═══════════════════════════════════════════════════════════════

/**
 * Escape HTML special characters
 * @param {string} text
 * @returns {string}
 */
function esc(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

/**
 * Escape text for safe attribute usage
 * @param {string} text
 * @returns {string}
 */
function escAttr(text) {
    return esc(text).replace(/'/g, '&#39;').replace(/"/g, '&quot;');
}

/**
 * Escape text for safe usage in JavaScript string literals (e.g., onclick handlers)
 * @param {string} text
 * @returns {string}
 */
function escJs(text) {
    if (!text) return '';
    return String(text)
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/"/g, '\\"')
        .replace(/</g, '\\x3c')
        .replace(/>/g, '\\x3e');
}

/**
 * Format a date relative to now
 * @param {string|Date} date
 * @returns {string}
 */
function timeAgo(date) {
    const now = new Date();
    const then = new Date(date);
    const seconds = Math.floor((now - then) / 1000);

    if (seconds < 60) return t('common.time_ago_just_now');
    if (seconds < 3600) return t('common.time_ago_minutes', {n: Math.floor(seconds / 60)}) || (Math.floor(seconds / 60) + 'm ago');
    if (seconds < 86400) return t('common.time_ago_hours', {n: Math.floor(seconds / 3600)}) || (Math.floor(seconds / 3600) + 'h ago');
    return t('common.time_ago_days', {n: Math.floor(seconds / 86400)}) || (Math.floor(seconds / 86400) + 'd ago');
}

function fromLocalDateTime(localStr) {
    if (!localStr) return '';
    const d = new Date(localStr);
    if (isNaN(d.getTime())) return '';
    return d.toISOString();
}

function dateTimeLocalValue(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

/**
 * Debounce a function
 * @param {Function} fn
 * @param {number} delay
 * @returns {Function}
 */
function debounce(fn, delay) {
    let timeout;
    return (...args) => {
        clearTimeout(timeout);
        timeout = setTimeout(() => fn(...args), delay);
    };
}

/**
 * Copy text to clipboard
 * @param {string} text
 * @returns {Promise<boolean>}
 */
async function copyToClipboard(text) {
    try {
        await navigator.clipboard.writeText(text);
        showToast(t('common.clipboard_copied'), 'success');
        return true;
    } catch (err) {
        showToast(t('common.clipboard_failed'), 'error');
        return false;
    }
}

// ═══════════════════════════════════════════════════════════════
// API HELPERS
// ═══════════════════════════════════════════════════════════════

/**
 * Make an API request with error handling
 * @param {string} url
 * @param {Object} options
 * @returns {Promise<any>}
 */
async function api(url, options = {}) {
    const defaults = {
        headers: {
            'Content-Type': 'application/json',
        },
    };

    const config = { ...defaults, ...options };
    if (options.body && typeof options.body === 'object') {
        config.body = JSON.stringify(options.body);
    }

    const resp = await fetch(url, config);
    if (!resp.ok) {
        const err = await resp.json().catch(() => ({ error: resp.statusText }));
        throw new Error(err.error || resp.statusText);
    }
    return resp.json();
}

// ═══════════════════════════════════════════════════════════════
// INITIALIZATION
// ═══════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════
// UI LANGUAGE SWITCHER
// ═══════════════════════════════════════════════════════════════

/**
 * Inject the UI language switcher widget
 */
function shouldShowLanguageSwitcher() {
    const path = window.location.pathname || '';
    return !!document.querySelector('[data-ui-lang-slot]') || path.includes('/config') || path.includes('/login');
}

function injectLanguageSwitcher() {
    if (!shouldShowLanguageSwitcher()) return;
    // Pages using partials/app-header.html carry a slot: the menu is built into it.
    // Without a slot the floating widget is used (login) and an existing one is kept.
    const slot = document.querySelector('[data-ui-lang-slot]');
    if (slot) {
        if (slot.dataset.bound === 'true') return;
    } else if (document.getElementById('ui-lang-switcher')) {
        return;
    }

    const langs = [
        { code: 'en', label: 'English', flag: '🇬🇧' },
        { code: 'de', label: 'Deutsch', flag: '🇩🇪' },
        { code: 'fr', label: 'Français', flag: '🇫🇷' },
        { code: 'es', label: 'Español', flag: '🇪🇸' },
        { code: 'zh', label: '中文', flag: '🇨🇳' },
        { code: 'ja', label: '日本語', flag: '🇯🇵' },
        { code: 'nl', label: 'Nederlands', flag: '🇳🇱' },
        { code: 'pt', label: 'Português', flag: '🇵🇹' },
        { code: 'pl', label: 'Polski', flag: '🇵🇱' },
        { code: 'cs', label: 'Čeština', flag: '🇨🇿' },
        { code: 'it', label: 'Italiano', flag: '🇮🇹' },
        { code: 'sv', label: 'Svenska', flag: '🇸🇪' },
        { code: 'no', label: 'Norsk', flag: '🇳🇴' },
        { code: 'da', label: 'Dansk', flag: '🇩🇰' },
        { code: 'el', label: 'Ελληνικά', flag: '🇬🇷' },
        { code: 'hi', label: 'हिन्दी', flag: '🇮🇳' },
    ];

    const loginPreview = (window.location.pathname || '').includes('/login');
    const currentLangCode = document.documentElement.lang || 'en';
    const currentLang = langs.find(l => l.code === currentLangCode) || langs[0];

    const container = slot || document.createElement('div');
    if (!slot) {
        container.id = 'ui-lang-switcher';
        container.className = 'ui-lang-switcher';
    }

    const menuMarkup = `
        <div class="ui-lang-menu" id="ui-lang-menu" role="menu">
            ${langs.map(l => `
                <button role="menuitem" class="ui-lang-option ${l.code === currentLangCode ? 'active' : ''}" data-lang="${l.code}">
                    <span class="ui-lang-flag">${l.flag}</span>
                    <span class="ui-lang-label">${l.label}</span>
                </button>
            `).join('')}
        </div>
    `;

    if (slot) {
        slot.dataset.bound = 'true';
        slot.insertAdjacentHTML('beforeend', menuMarkup);
    } else {
        container.innerHTML = `
        <button class="ui-lang-btn" id="ui-lang-btn" title="Change UI Language">
            <span class="ui-lang-flag">${currentLang.flag}</span>
        </button>` + menuMarkup;
        document.body.appendChild(container);
    }

    const btn = document.getElementById('ui-lang-btn');
    const menu = document.getElementById('ui-lang-menu');

    function setMenuOpen(open) {
        menu.classList.toggle('open', open);
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        setMenuOpen(!menu.classList.contains('open'));
    });

    document.addEventListener('click', (e) => {
        if (slot && slot.contains(e.target)) return;
        setMenuOpen(false);
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && menu.classList.contains('open')) {
            setMenuOpen(false);
            btn.focus();
        }
    });

    async function previewLoginLanguage(lang) {
        const resp = await fetch('/api/i18n?lang=' + encodeURIComponent(lang));
        if (!resp.ok) throw new Error('Language preview failed');
        const payload = await resp.json();
        if (!payload.data || typeof payload.data !== 'object') throw new Error('Invalid language preview');
        window.I18N = payload.data;
        document.documentElement.lang = lang;
        const selected = langs.find(item => item.code === lang);
        const flag = btn.querySelector('.ui-lang-flag');
        if (selected && flag) flag.textContent = selected.flag;
        const code = btn.querySelector('.ui-lang-code');
        if (code) code.textContent = lang;
        menu.querySelectorAll('.ui-lang-option').forEach(item => item.classList.toggle('active', item.dataset.lang === lang));
        window._auragoApplySharedI18n();
        window.dispatchEvent(new Event('aurago:language-changed'));
        try { sessionStorage.setItem('aurago.login.language', lang); } catch (_) { /* session storage is optional */ }
    }

    if (loginPreview) {
        try {
            const saved = sessionStorage.getItem('aurago.login.language');
            if (saved && langs.some(item => item.code === saved) && saved !== currentLangCode) {
                previewLoginLanguage(saved).catch(err => console.warn('Failed to restore login language preview:', err));
            }
        } catch (_) { /* session storage is optional */ }
    }

    menu.addEventListener('click', async (e) => {
        const option = e.target.closest('.ui-lang-option');
        if (!option) return;

        const lang = option.dataset.lang;
        if (lang === document.documentElement.lang) return;

        try {
            if (loginPreview) {
                await previewLoginLanguage(lang);
                return;
            }
            const resp = await fetch('/api/ui-language', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ language: lang })
            });
            if (resp.ok) {
                window.location.reload();
            } else {
                const err = await resp.text();
                showToast((t('common.language_update_failed')) + ': ' + err, 'error');
            }
        } catch (err) {
            console.error('Failed to update UI language:', err);
            showToast(t('common.server_connection_failed'), 'error');
        }
    });
}

/**
 * Initialize Progressive Web App (PWA) and Push Notifications.
 * Registers the service worker and wires up push subscription helpers,
 * but does NOT prompt the user — that must be triggered by a user gesture
 * (e.g. the bell button in the chat UI).
 */
function serviceWorkerURL() {
    var version = window.AURAGO_BUILD_VERSION || window.BUILD_VERSION || '';
    if (!version) {
        var sharedCoreScript = document.querySelector('script[src*="/js/shared/shared-core.js"]');
        if (sharedCoreScript) {
            try {
                var scriptURL = new URL(sharedCoreScript.src || sharedCoreScript.getAttribute('src'), window.location.href);
                version = scriptURL.searchParams.get('v') || '';
            } catch (_) { }
        }
    }
    if (!version || version === 'dev') return '/sw.js';
    return '/sw.js?v=' + encodeURIComponent(version);
}

async function initPWA() {
    // 1. Ensure the manifest and favicon set is present for all pages.
    ensureBrandIcons();

    // Always expose getPushStatus so UI can query it immediately
    window.getPushStatus = function () {
        if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
            return { available: false, permission: 'default', reason: 'not-supported' };
        }
        if (!window._swRegistration) {
            return { available: false, permission: 'default', reason: 'sw-failed' };
        }
        const permission = Notification.permission; // 'granted' | 'denied' | 'default'
        return { available: true, permission };
    };

    if (!('serviceWorker' in navigator)) {
        window._pushStatus = { available: false, reason: 'not-supported' };
        return;
    }

    // 2. Register Service Worker even when PushManager is unavailable, so
    // installable caching still works on browsers without Web Push.
    let registration;
    const swURL = serviceWorkerURL();
    try {
        registration = await navigator.serviceWorker.register(swURL, { updateViaCache: 'none' });
        console.log('[PWA] Service Worker registered, scope:', registration.scope);
    } catch (firstError) {
        // A TLS proxy restart or brief network transition can make the initial
        // script fetch fail while the already-loaded page remains usable.
        await new Promise(resolve => setTimeout(resolve, 1500));
        try {
            registration = await navigator.serviceWorker.register(swURL, { updateViaCache: 'none' });
            console.log('[PWA] Service Worker registered after retry, scope:', registration.scope);
        } catch (err) {
            console.error('[PWA] Service Worker registration failed:', err, 'initial error:', firstError);
            window._pushStatus = { available: false, reason: 'sw-failed' };
            return;
        }
    }

    window._swRegistration = registration;

    if (!('PushManager' in window) || typeof Notification === 'undefined') {
        window._pushStatus = { available: false, reason: 'not-supported' };
        window.dispatchEvent(new CustomEvent('pwa-ready'));
        return;
    }

    // 3. Expose push status and opt-in helpers on window for use by the chat UI

    window.requestPushPermission = async function () {
        if (Notification.permission === 'denied') {
            return { success: false, reason: 'denied' };
        }

        let permission = Notification.permission;
        if (permission === 'default') {
            permission = await Notification.requestPermission();
        }

        if (permission !== 'granted') {
            return { success: false, reason: 'denied' };
        }

        return _subscribePush(registration);
    };

    window.revokePushPermission = async function () {
        try {
            const sub = await registration.pushManager.getSubscription();
            if (sub) {
                await fetch('/api/push/unsubscribe', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ endpoint: sub.endpoint })
                });
                await sub.unsubscribe();
                console.log('[PWA] Push subscription removed.');
            }
            return { success: true };
        } catch (err) {
            console.warn('[PWA] Failed to unsubscribe:', err);
            return { success: false };
        }
    };

    // 4. Auto-subscribe silently if permission was already granted
    if (Notification.permission === 'granted') {
        _subscribePush(registration).catch(err =>
            console.warn('[PWA] Silent re-subscribe failed:', err)
        );
    }

    // 5. Signal that PWA is ready (button UI can now update)
    window.dispatchEvent(new CustomEvent('pwa-ready'));
}

/** Internal: subscribe to push and POST subscription to server. */
async function _subscribePush(registration) {
    try {
        const resp = await fetch('/api/push/vapid-pubkey');
        if (!resp.ok) throw new Error('vapid-pubkey fetch failed: ' + resp.status);
        const { public_key } = await resp.json();
        if (!public_key) throw new Error('no public key returned');

        const subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(public_key)
        });

        const postResp = await fetch('/api/push/subscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(subscription)
        });
        if (!postResp.ok) throw new Error('subscribe POST failed: ' + postResp.status);

        console.log('[PWA] Push subscription saved.');
        return { success: true };
    } catch (err) {
        console.warn('[PWA] Push subscription failed:', err);
        return { success: false, reason: err.message };
    }
}

// Utility function to convert VAPID Key
function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding).replace(/\-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
        outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
}

// ═══════════════════════════════════════════════════════════════
// PAGE LIFECYCLE DISPOSER
// Register callbacks before shared singletons initialize. BFCache page hides
// preserve registrations; final navigations dispose them exactly once.
// ═══════════════════════════════════════════════════════════════
window.AuraDisposer = (function () {
    'use strict';
    var disposers = [];
    var installed = false;
    var disposed = false;

    function run() {
        if (disposed) return;
        disposed = true;
        var fns = disposers.slice();
        disposers = [];
        fns.forEach(function (fn) {
            try { fn(); } catch (e) { console.warn('[AuraDisposer] dispose error:', e); }
        });
    }

    function install() {
        if (installed) return;
        installed = true;
        window.addEventListener('pagehide', function (event) {
            if (event.persisted) return;
            run();
        });
        window.addEventListener('beforeunload', run);
    }

    return {
        add: function (fn) {
            if (typeof fn !== 'function') return function () {};
            install();
            disposers.push(fn);
            return function () {
                var i = disposers.indexOf(fn);
                if (i >= 0) disposers.splice(i, 1);
            };
        }
    };
}());

function checkAssetSetAfterResume() {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    var expected = window.AURAGO_BUILD_VERSION || window.BUILD_VERSION || '';
    if (!expected || expected === 'dev') return;
    var storageKey = 'aurago-asset-reload';
    try {
        var last = sessionStorage.getItem(storageKey);
        if (last && (Date.now() - Number(last)) < 15000) return;
    } catch (_) { }
    fetch('/api/ready', { credentials: 'same-origin', cache: 'no-store' }).then(function (r) {
        var current = r.headers.get('X-AuraGo-Asset-Set');
        if (!current || current === expected) return;
        try { sessionStorage.setItem(storageKey, String(Date.now())); } catch (_) { }
        window.location.reload();
    }).catch(function () { });
}

window.addEventListener('pageshow', checkAssetSetAfterResume);
document.addEventListener('visibilitychange', checkAssetSetAfterResume);

// ═══════════════════════════════════════════════════════════════
// AURA SSE — Shared single EventSource connection
// All pages share one /events connection. Register typed-event
// handlers with AuraSSE.on(type, fn) and legacy {event,detail}
// handlers with AuraSSE.onLegacy(fn). Auto-reconnects on error.
// Special internal types: '_open', '_error'
// ═══════════════════════════════════════════════════════════════
window.AuraSSE = (function () {
    'use strict';
    var _typed = {};
    var _legacy = [];
    var _es = null;
    var _retryTimer = null;
    var _connected = false;
    var _sessionId = 'default';
    try { _sessionId = localStorage.getItem('aurago-session-id') || 'default'; } catch (_) { }

    function _normalizedSessionId(value) {
        var normalized = String(value || '').trim();
        return normalized && normalized.length <= 120 ? normalized : 'default';
    }

    _sessionId = _normalizedSessionId(_sessionId);

    function _dispatch(e) {
        var data;
        try { data = JSON.parse(e.data); } catch (_) { return; }
        if (typeof data.type === 'string') {
            var handlers = _typed[data.type];
            if (handlers) {
                handlers.slice().forEach(function (fn) {
                    try { fn(data.payload, data); } catch (_) { }
                });
            }
        } else if (typeof data.event === 'string') {
            _legacy.slice().forEach(function (fn) {
                try { fn(e); } catch (_) { }
            });
        }
    }

    function _fireInternal(type, arg) {
        var handlers = _typed[type];
        if (handlers) handlers.slice().forEach(function (fn) { try { fn(arg); } catch (_) { } });
    }

    var _retryAttempt = 0;

    function _nextReconnectDelay() {
        var base = Math.min(30000, 1000 * Math.pow(2, Math.min(_retryAttempt, 5)));
        var jitter = Math.floor(Math.random() * 750);
        _retryAttempt += 1;
        return base + jitter;
    }

    function _connect() {
        var path = window.location.pathname;
        if (path.indexOf('/login') !== -1 || path.indexOf('/setup') !== -1) return;
        if (_es) { _es.close(); _es = null; }
        var eventsURL = '/events?session_id=' + encodeURIComponent(_sessionId);
        _es = new EventSource(eventsURL, { withCredentials: true });
        _es.onopen = function () {
            _connected = true;
            _retryAttempt = 0;
            if (_retryTimer) { clearTimeout(_retryTimer); _retryTimer = null; }
            _fireInternal('_open');
        };
        _es.onerror = function () {
            _connected = false;
            _fireInternal('_error', _es ? _es.readyState : -1);
            if (!_retryTimer) {
                var delay = _nextReconnectDelay();
                _retryTimer = setTimeout(function () {
                    _retryTimer = null;
                    _connect();
                }, delay);
            }
        };
        _es.onmessage = _dispatch;
    }

    function _setSession(sessionId) {
        var normalized = _normalizedSessionId(sessionId);
        if (normalized === _sessionId) return;
        _sessionId = normalized;
        if (_es || _connected) _connect();
    }

    var _authCheckInProgress = false;
    function _redirectToLogin() {
        if (window.AuraAuth && typeof window.AuraAuth.redirectToLogin === 'function') {
            window.AuraAuth.redirectToLogin();
        }
    }
    function _checkAuthAfterSSEError() {
        if (_authCheckInProgress) return;
        _authCheckInProgress = true;
        fetch('/api/auth/status', { credentials: 'same-origin', cache: 'no-store' }).then(function (r) {
            if (r.status === 401) {
                _redirectToLogin();
                return null;
            }
            if (!r.ok) return null;
            return r.json().catch(function () { return null; });
        }).then(function (data) {
            if (data && data.enabled && data.authenticated === false) {
                _redirectToLogin();
            }
        }).catch(function () {}).then(function () {
            _authCheckInProgress = false;
        });
    }
    if (!_typed['_error']) _typed['_error'] = [];
    _typed['_error'].push(function () {
        _checkAuthAfterSSEError();
    });

    var _backgrounded = typeof document !== 'undefined' && document.visibilityState === 'hidden';

    function _isStandalonePWA() {
        try {
            if (window.navigator && window.navigator.standalone === true) return true;
            if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
        } catch (_) { }
        return false;
    }

    function _suspend() {
        _backgrounded = true;
        if (_retryTimer) { clearTimeout(_retryTimer); _retryTimer = null; }
        if (_es) { _es.close(); _es = null; }
        _connected = false;
    }

    function _resume(event) {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
            _backgrounded = true;
            return;
        }
        var persisted = !!(event && event.persisted);
        var cameOnline = !!(event && event.type === 'online');
        var lifecycleResume = !!(event && event.type === 'resume');
        var becameVisible = _backgrounded;
        _backgrounded = false;
        if (!persisted && !cameOnline && !lifecycleResume && !becameVisible) return;
        var force = persisted || lifecycleResume || (_isStandalonePWA() && becameVisible);
        if (!force && _es && _es.readyState === EventSource.OPEN) return;
        _retryAttempt = 0;
        if (_retryTimer) { clearTimeout(_retryTimer); _retryTimer = null; }
        _connect();
    }

    if (typeof document !== 'undefined' && document.addEventListener) {
        document.addEventListener('visibilitychange', _resume);
        document.addEventListener('freeze', _suspend);
        document.addEventListener('resume', _resume);
    }
    if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('pageshow', _resume);
        window.addEventListener('online', _resume);
    }

    if (window.AuraDisposer) {
        window.AuraDisposer.add(function () {
            if (typeof document !== 'undefined' && document.removeEventListener) {
                document.removeEventListener('visibilitychange', _resume);
                document.removeEventListener('freeze', _suspend);
                document.removeEventListener('resume', _resume);
            }
            if (typeof window !== 'undefined' && window.removeEventListener) {
                window.removeEventListener('pageshow', _resume);
                window.removeEventListener('online', _resume);
            }
            _suspend();
        });
    }

    return {
        connect: _connect,
        resume: _resume,
        setSession: _setSession,
        isConnected: function () { return _connected; },
        on: function (type, fn) {
            if (!_typed[type]) _typed[type] = [];
            _typed[type].push(fn);
        },
        off: function (type, fn) {
            if (!_typed[type]) return;
            _typed[type] = _typed[type].filter(function (f) { return f !== fn; });
        },
        onLegacy: function (fn) { _legacy.push(fn); },
        offLegacy: function (fn) {
            var i = _legacy.indexOf(fn);
            if (i >= 0) _legacy.splice(i, 1);
        }
    };
}());

// ═══════════════════════════════════════════════════════════════
// TAILSCALE LOGIN WATCHER
// Polls /api/tsnet/status and shows a persistent top banner when
// the tsnet node needs interactive authentication.
// ═══════════════════════════════════════════════════════════════

(function () {
    let _tsnetBannerUrl = null;
    let _tsnetPollTimer = null;

    function _tsnetBannerId() { return 'tsnet-login-banner'; }

    function _tsnetShowBanner(loginUrl) {
        if (document.getElementById(_tsnetBannerId())) {
            // Update link if URL changed
            const a = document.querySelector('#' + _tsnetBannerId() + ' a');
            if (a) a.href = loginUrl;
            return;
        }
        const banner = document.createElement('div');
        banner.id = _tsnetBannerId();
        banner.className = 'tsnet-login-banner';
        const label = t('config.tailscale.tsnet_needs_login') !== 'config.tailscale.tsnet_needs_login'
            ? '🔐 ' + t('config.tailscale.tsnet_needs_login')
            : '🔐 Tailscale: Authentication required — open the link to connect to your Tailscale network';
        const linkText = t('shared.tsnet.login_banner_link') !== 'shared.tsnet.login_banner_link'
            ? t('shared.tsnet.login_banner_link')
            : 'Open login link';
        const labelEl = document.createElement('span');
        labelEl.textContent = label;
        const linkEl = document.createElement('a');
        // Validate loginUrl: only allow https:// URLs
        const allowed = loginUrl && loginUrl.startsWith('https://') && /^https:\/\/[a-zA-Z0-9._~:/?#\[\]@!$&'()*+,;=-]+$/.test(loginUrl);
        linkEl.href = allowed ? loginUrl : '#';
        linkEl.target = '_blank';
        linkEl.rel = 'noopener noreferrer';
        linkEl.className = 'tsnet-login-banner-link';
        linkEl.textContent = linkText;
        const closeEl = document.createElement('button');
        closeEl.type = 'button';
        closeEl.className = 'tsnet-login-banner-close';
        closeEl.title = 'Dismiss';
        closeEl.textContent = '✕';
        closeEl.addEventListener('click', () => {
            document.getElementById(_tsnetBannerId())?.remove();
            window._tsnetBannerDismissed = true;
        });
        banner.appendChild(labelEl);
        banner.appendChild(linkEl);
        banner.appendChild(closeEl);
        document.body.insertBefore(banner, document.body.firstChild);
        // Push body down so banner doesn't overlap content
        document.body.style.paddingTop = 'calc(' + (document.body.style.paddingTop || '0px') + ' + 38px)';
    }

    function _tsnetHideBanner() {
        const el = document.getElementById(_tsnetBannerId());
        if (el) {
            el.remove();
            document.body.style.paddingTop = '';
        }
    }

    async function _tsnetPoll() {
        // Skip on login and setup pages — no auth yet
        const path = window.location.pathname;
        if (path.includes('/login') || path.includes('/setup')) return;

        try {
            const resp = await fetch('/api/tsnet/status', { signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(8000) : undefined });
            if (!resp.ok) return; // server not ready / not authenticated yet
            const data = await resp.json();
            if (data.login_url) {
                if (!window._tsnetBannerDismissed || data.login_url !== _tsnetBannerUrl) {
                    window._tsnetBannerDismissed = false;
                    _tsnetBannerUrl = data.login_url;
                    _tsnetShowBanner(data.login_url);
                }
                // While waiting for auth, poll more frequently so the banner
                // disappears promptly after the user completes authentication.
                if (_tsnetPollTimer) {
                    clearInterval(_tsnetPollTimer);
                    _tsnetPollTimer = setInterval(_tsnetPoll, 10000);
                }
            } else if (data.starting) {
                // Node is starting but no login_url yet — check again soon.
                if (_tsnetPollTimer) {
                    clearInterval(_tsnetPollTimer);
                    _tsnetPollTimer = setInterval(_tsnetPoll, 5000);
                }
            } else {
                _tsnetBannerUrl = null;
                window._tsnetBannerDismissed = false;
                _tsnetHideBanner();
                // Back to normal slow polling once authenticated / stopped.
                if (_tsnetPollTimer) {
                    clearInterval(_tsnetPollTimer);
                    _tsnetPollTimer = setInterval(_tsnetPoll, 60000);
                }
            }
        } catch (_) {
            // Silently ignore network errors (server may be offline)
        }
    }

    window.initTsnetLoginWatcher = function () {
        // Register SSE handler for real-time tsnet status pushes (no more polling).
        window.AuraSSE.on('tsnet_status', function (payload) {
            if (!payload) return;
            if (payload.login_url) {
                if (!window._tsnetBannerDismissed || payload.login_url !== _tsnetBannerUrl) {
                    window._tsnetBannerDismissed = false;
                    _tsnetBannerUrl = payload.login_url;
                    _tsnetShowBanner(payload.login_url);
                }
            } else {
                _tsnetBannerUrl = null;
                window._tsnetBannerDismissed = false;
                _tsnetHideBanner();
            }
        });
        // Do one immediate check so the banner appears right away on page load
        // without waiting for the first SSE push (~10s server interval).
        setTimeout(function () {
            var path = window.location.pathname;
            if (path.indexOf('/login') !== -1 || path.indexOf('/setup') !== -1) return;
            fetch('/api/tsnet/status', { signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(5000) : undefined })
                .then(function (r) { return r.ok ? r.json() : null; })
                .then(function (data) {
                    if (!data || !data.login_url) return;
                    if (!window._tsnetBannerDismissed) {
                        _tsnetBannerUrl = data.login_url;
                        _tsnetShowBanner(data.login_url);
                    }
                })
                .catch(function () { });
        }, 1000);
    };}());

/**
 * Initialize all shared functionality
 */
function initShared() {
    console.log('[AuraGo] Initializing shared components...');

    try { ensureBrandIcons(); } catch (e) { console.error('[AuraGo] ensureBrandIcons failed:', e); }
    if (typeof initTheme === 'function') { try { initTheme(); } catch (e) { console.error('[AuraGo] initTheme failed:', e); } }
    if (typeof ensure8BitChatThemeOption === 'function') { try { ensure8BitChatThemeOption(); } catch (e) { console.error('[AuraGo] ensure8BitChatThemeOption failed:', e); } }
    try { injectRadialMenu(); } catch (e) { console.error('[AuraGo] injectRadialMenu failed:', e); }
    try { initRadialMenu(); } catch (e) { console.error('[AuraGo] initRadialMenu failed:', e); }
    try { initHeaderTouchActivation(); } catch (e) { console.error('[AuraGo] initHeaderTouchActivation failed:', e); }
    try { initLogoutLinks(); } catch (e) { console.error('[AuraGo] initLogoutLinks failed:', e); }
    try { initModals(); } catch (e) { console.error('[AuraGo] initModals failed:', e); }
    try { initToggles(); } catch (e) { console.error('[AuraGo] initToggles failed:', e); }
    if (typeof initThemeToggle === 'function') { try { initThemeToggle(); } catch (e) { console.error('[AuraGo] initThemeToggle failed:', e); } }
    try { initTablistKeyboard(); } catch (e) { console.error('[AuraGo] initTablistKeyboard failed:', e); }
    try { window._auragoApplySharedI18n(); } catch (e) { console.error('[AuraGo] applyI18n failed:', e); }
    try { injectLanguageSwitcher(); } catch (e) { console.error('[AuraGo] injectLanguageSwitcher failed:', e); }
    try { checkAuth(); } catch (e) { console.error('[AuraGo] checkAuth failed:', e); }
    // The setup page runs under the password lockdown; the service worker would only add failing requests there.
    if (!(document.body && document.body.dataset && document.body.dataset.entryPage === 'setup')) {
        try { initPWA(); } catch (e) { console.error('[AuraGo] initPWA failed:', e); }
    }
    try { window.AuraSSE.connect(); } catch (e) { console.error('[AuraGo] AuraSSE.connect failed:', e); }
    try { initTsnetLoginWatcher(); } catch (e) { console.error('[AuraGo] initTsnetLoginWatcher failed:', e); }

    console.log('[AuraGo] Shared components initialized');
}

function initHeaderTouchActivation() {
    const controls = document.querySelectorAll('.app-header button, .app-header a, .cfg-header button, .cfg-header a');
    const tapSlop = 14;

    controls.forEach((control) => {
        if (!control || control.dataset.headerTouchBound === 'true') return;
        control.dataset.headerTouchBound = 'true';

        let startX = 0;
        let startY = 0;
        let startScroll = 0;
        let touchMoved = false;
        let trackingTouch = false;
        let lastSyntheticClick = 0;
        let suppressTrustedClickUntil = 0;
        let allowProgrammaticClick = false;

        function isUsable() {
            return !control.disabled && control.getAttribute('aria-disabled') !== 'true';
        }

        function headerScrollPosition() {
            const scroller = document.getElementById('chat-box');
            return (window.scrollY || 0)
                + (document.documentElement ? document.documentElement.scrollTop || 0 : 0)
                + (document.body ? document.body.scrollTop || 0 : 0)
                + (scroller ? scroller.scrollTop || 0 : 0);
        }

        function rememberStart(clientX, clientY) {
            trackingTouch = true;
            touchMoved = false;
            startX = clientX;
            startY = clientY;
            startScroll = headerScrollPosition();
        }

        function markMove(clientX, clientY) {
            if (!trackingTouch) return;
            if (
                Math.abs(clientX - startX) > tapSlop ||
                Math.abs(clientY - startY) > tapSlop ||
                Math.abs(headerScrollPosition() - startScroll) > 2
            ) {
                touchMoved = true;
                suppressTrustedClickUntil = Date.now() + 500;
            }
        }

        function activateFromTouch(event, clientX, clientY) {
            if (!isUsable()) return;
            markMove(clientX, clientY);
            const moved = touchMoved || Math.abs(headerScrollPosition() - startScroll) > 2;
            trackingTouch = false;
            if (moved) {
                suppressTrustedClickUntil = Date.now() + 500;
                return;
            }

            const now = Date.now();
            if (now - lastSyntheticClick < 350) return;
            lastSyntheticClick = now;
            suppressTrustedClickUntil = now + 450;

            event.preventDefault();
            event.stopPropagation();
            window.setTimeout(() => {
                allowProgrammaticClick = true;
                try {
                    control.click();
                } finally {
                    window.setTimeout(() => { allowProgrammaticClick = false; }, 0);
                }
            }, 0);
        }

        control.addEventListener('click', (event) => {
            if (allowProgrammaticClick) return;
            if (event.isTrusted && Date.now() < suppressTrustedClickUntil) {
                event.preventDefault();
                event.stopImmediatePropagation();
            }
        }, true);

        if (window.PointerEvent) {
            control.addEventListener('pointerdown', (event) => {
                if (event.pointerType === 'mouse') return;
                rememberStart(event.clientX, event.clientY);
            }, { passive: true });
            control.addEventListener('pointermove', (event) => {
                if (event.pointerType === 'mouse') return;
                markMove(event.clientX, event.clientY);
            }, { passive: true });
            control.addEventListener('pointerup', (event) => {
                if (event.pointerType === 'mouse') return;
                activateFromTouch(event, event.clientX, event.clientY);
            });
            control.addEventListener('pointercancel', () => {
                trackingTouch = false;
                touchMoved = true;
                suppressTrustedClickUntil = Date.now() + 500;
            }, { passive: true });
        } else {
            control.addEventListener('touchstart', (event) => {
                const touch = event.changedTouches && event.changedTouches[0];
                if (!touch) return;
                rememberStart(touch.clientX, touch.clientY);
            }, { passive: true });
            control.addEventListener('touchmove', (event) => {
                const touch = event.changedTouches && event.changedTouches[0];
                if (!touch) return;
                markMove(touch.clientX, touch.clientY);
            }, { passive: true });
            control.addEventListener('touchend', (event) => {
                const touch = event.changedTouches && event.changedTouches[0];
                if (!touch) return;
                activateFromTouch(event, touch.clientX, touch.clientY);
            }, { passive: false });
            control.addEventListener('touchcancel', () => {
                trackingTouch = false;
                touchMoved = true;
                suppressTrustedClickUntil = Date.now() + 500;
            }, { passive: true });
        }
    });
}

/**
 * P2-16: ARIA-compliant keyboard navigation for [role="tablist"]
 * containers. Implements the WAI-ARIA roving-tabindex pattern: only the
 * currently selected tab is in the document tab order; ArrowLeft/Right
 * move focus between tabs, Home/End jump to first/last. Click activation
 * is preserved by the existing onclick handlers (switchTab / switchKCTab
 * / switchCheatTab); this helper just keeps tabindex + aria-selected in
 * sync after any activation path. */
function initTablistKeyboard() {
    if (window._tablistKeyboardInit) return;
    window._tablistKeyboardInit = true;

    function tabsOf(tablist) {
        return Array.prototype.filter.call(
            tablist.querySelectorAll('[role="tab"]'),
            t => !t.disabled && t.offsetParent !== null
        );
    }

    function selectTab(tablist, target, focus) {
        if (!target) return;
        const tabs = tabsOf(tablist);
        tabs.forEach(t => {
            const sel = t === target;
            t.setAttribute('aria-selected', sel ? 'true' : 'false');
            t.setAttribute('tabindex', sel ? '0' : '-1');
        });
        if (focus) {
            try { target.focus({ preventScroll: false }); } catch (_) { target.focus(); }
        }
    }

    function bind(tablist) {
        if (tablist._tablistKbdBound) return;
        tablist._tablistKbdBound = true;
        let pendingSelection;

        tablist.addEventListener('keydown', (e) => {
            const tabs = tabsOf(tablist);
            if (!tabs.length) return;
            const current = document.activeElement;
            const idx = tabs.indexOf(current);
            if (idx < 0) return;
            let next = -1;
            switch (e.key) {
                case 'ArrowLeft':
                case 'ArrowUp':
                    next = (idx - 1 + tabs.length) % tabs.length;
                    break;
                case 'ArrowRight':
                case 'ArrowDown':
                    next = (idx + 1) % tabs.length;
                    break;
                case 'Home':
                    next = 0;
                    break;
                case 'End':
                    next = tabs.length - 1;
                    break;
                default:
                    return;
            }
            e.preventDefault();
            const target = tabs[next];
            // Activate the tab so panels switch (matches Apple/Material
            // automatic-activation pattern that most users expect).
            try { target.click(); } catch (_) { /* noop */ }
            selectTab(tablist, target, true);
        });

        // Keep tabindex in sync after click activation.
        tablist.addEventListener('click', (e) => {
            const tab = e.target.closest('[role="tab"]');
            if (!tab || !tablist.contains(tab)) return;
            // Defer so any onclick="switchTab(...)" handlers run first.
            clearTimeout(pendingSelection);
            pendingSelection = setTimeout(() => selectTab(tablist, tab, false), 0);
        });

        // Initial sync: respect whichever tab is marked aria-selected="true",
        // fall back to the first.
        const tabs = tabsOf(tablist);
        const initial = tabs.find(t => t.getAttribute('aria-selected') === 'true') || tabs[0];
        selectTab(tablist, initial, false);
    }

    document.querySelectorAll('[role="tablist"]').forEach(bind);
}

// ── Config-page shared utilities ─────────────────────

function setHidden(el, hidden) {
    if (!el) return;
    el.classList.toggle('is-hidden', hidden);
}

const CFG_MASKED_SECRET = '••••••••';

function cfgIsMaskedSecret(value) {
    return value === CFG_MASKED_SECRET;
}

function cfgSecretValue(value) {
    return cfgIsMaskedSecret(value) ? '' : (value || '');
}

function cfgSecretPlaceholder(value, defaultPlaceholder = CFG_MASKED_SECRET) {
    return cfgIsMaskedSecret(value) ? t('config.providers.key_placeholder_existing') : defaultPlaceholder;
}

function cfgMarkSecretStored(input, configPath) {
    if (input) {
        input.value = '';
        input.placeholder = t('config.providers.key_placeholder_existing');
    }
    if (!configPath) return;
    const paths = Array.isArray(configPath) ? configPath : [configPath];
    paths.forEach(path => {
        if (path) setNestedValue(configData, path, CFG_MASKED_SECRET);
    });
}

async function vaultSave(key, value, statusEl) {
    const resp = await fetch('/api/vault/secrets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, value })
    });
    const res = await resp.json();
    if (res.status === 'ok' || res.success) {
        showToast('✓ ' + t('config.common.saved'), 'success');
        if (statusEl) { statusEl.textContent = ''; }
        return true;
    } else {
        const msg = res.message || t('config.common.error');
        showToast(msg, 'error');
        if (statusEl) {
            statusEl.style.color = 'var(--danger)';
            statusEl.textContent = '✗ ' + msg;
        }
        return false;
    }
}

async function cfgFetch(url, options = {}) {
    const resp = await fetch(url, options);
    if (!resp.ok) {
        const text = await resp.text();
        let msg;
        try { msg = JSON.parse(text).message; } catch(_) { msg = text.slice(0, 200); }
        throw new Error(msg || 'HTTP ' + resp.status);
    }
    return resp.json();
}

// ═══════════════════════════════════════════════════════════════
// DOM DIFF HELPERS
// Reuse existing DOM nodes instead of replacing innerHTML on every update.
// ═══════════════════════════════════════════════════════════════
window.AuraDiff = (function () {
    'use strict';

    /**
     * Render a list of items into a container, reusing existing keyed nodes.
     * @param {HTMLElement} container
     * @param {Array} items
     * @param {Object} options
     * @param {Function} options.keyFn - returns a unique string key per item
     * @param {Function} options.renderFn - returns a new HTMLElement for an item
     * @param {Function} [options.shouldUpdate] - returns true if an existing keyed element should be re-rendered
     */
    function render(container, items, options) {
        if (!container) return;
        var keyFn = options.keyFn;
        var renderFn = options.renderFn;
        var shouldUpdate = options.shouldUpdate;
        var oldMap = new Map();
        Array.prototype.forEach.call(container.children, function (el) {
            var k = el.dataset.diffKey;
            if (k) oldMap.set(k, el);
        });

        var newKeys = new Set();
        var prevEl = null;
        items.forEach(function (item) {
            var key = String(keyFn(item));
            newKeys.add(key);
            var el = oldMap.get(key);
            if (!el) {
                el = renderFn(item);
                if (el) el.dataset.diffKey = key;
            } else if (shouldUpdate && shouldUpdate(item, el)) {
                var newEl = renderFn(item);
                if (newEl) {
                    newEl.dataset.diffKey = key;
                    el.replaceWith(newEl);
                    el = newEl;
                }
            }
            if (!el) return;
            if (prevEl && prevEl.nextElementSibling !== el) {
                prevEl.after(el);
            } else if (!prevEl && container.firstElementChild !== el) {
                container.prepend(el);
            }
            prevEl = el;
        });

        oldMap.forEach(function (el, key) {
            if (!newKeys.has(key)) el.remove();
        });
    }

    return { render: render };
}());

// Auto-initialize on DOM ready - simple and reliable approach
function scheduleInit() {
    if (document.readyState === 'loading') {
        // DOM not ready yet, wait for it
        document.addEventListener('DOMContentLoaded', initShared);
    } else {
        // DOM is ready, run immediately
        initShared();
    }
}

// Content-free router metadata is shared by config previews and both chat UIs.
window.AuraLLMRouteLabel = function (route) {
    const tr = key => t('common.llm_router.' + key);
    const areas = ['general', 'easy', 'normal', 'complex', 'coding', 'research', 'creativity', 'security', 'writing'];
    const sources = ['rules', 'cache', 'helper', 'decisions', 'default'];
    const area = areas.includes(route?.area) ? tr('area_' + route.area) : tr('default');
    const source = sources.includes(route?.source) ? tr('source_' + route.source) : tr('source_default');
    const model = route?.actual_model || route?.model || '';
    const provider = route?.actual_provider || route?.provider || '';
    const reasons = ['decisions_unavailable', 'decisions_timeout', 'decisions_uncertain', 'decisions_invalid', 'decisions_changed', 'decisions_limited', 'decisions_busy', 'decisions_cooldown', 'helper_cooldown', 'helper_limited', 'classification_budget'];
    const fallback = !['selected', 'unassigned', 'same_as_default'].includes(route?.reason) ? ' · ' + tr(reasons.includes(route?.reason) ? route.reason : 'fallback') : '';
    const toolStatus = route?.tool_calling_unavailable ? ' · ' + tr('tool_calling_unavailable') : '';
    return area + ' · ' + provider + ' / ' + model + ' · ' + source + fallback + toolStatus;
};

window.AuraLLMRouteBadge = function (container, route) {
    if (!container || !route?.turn_id) return;
    let badge = Array.from(container.querySelectorAll('[data-route-turn]')).find(el => el.dataset.routeTurn === route.turn_id);
    if (!badge) {
        badge = document.createElement('small');
        badge.dataset.routeTurn = route.turn_id;
        badge.className = 'llm-route-badge';
        badge.setAttribute('role', 'status');
        container.appendChild(badge);
    }
    badge.textContent = window.AuraLLMRouteLabel(route);
};

// Ensure we only initialize once
if (!window._auragoSharedInitialized) {
    window._auragoSharedInitialized = true;
    scheduleInit();
}
