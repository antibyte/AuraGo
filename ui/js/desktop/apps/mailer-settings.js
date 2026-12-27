// Mailer settings: the sheet with its side list, templates, signatures, appearance and the connection probe.
// Accounts and rules live in mailer-settings-accounts.js and mailer-settings-rules.js.
(function () {
    'use strict';

    const TABS = [['accounts', 'user'], ['templates', 'template'], ['signatures', 'signature'], ['rules', 'rule'], ['appearance', 'look']];
    const FOCUSABLE = 'button:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, a[href]';
    const FOCUS_KEYS = ['data-do', 'data-edit-record', 'data-delete-record', 'data-create-record', 'data-rule-enabled', 'data-account-pref', 'data-account-folder-map', 'data-account-id',
        'data-test-account', 'data-direction', 'data-reauthorize', 'data-connect-source', 'data-disconnect-account', 'data-add-account', 'data-enable-app', 'data-pref', 'data-value', 'name'];

    function create(inst, deps) {
        const { showError, setStatus, reloadState, refreshCurrent, localDateTime, accountSettingsRecord, responseItems } = deps;
        const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
        const t = (key, vars) => deps.t(inst.ctx, key, vars);
        const icon = (name, size) => window.MailerIcons ? window.MailerIcons.icon(name, size) : '';
        const painted = new WeakMap();
        let probeBusy = false, accountParts = null, ruleParts = null;
        let section = null, form = null, returnFocus = null, inertNodes = [], generation = 0, narrowPage = false;

        const root = () => inst.host.querySelector?.('[data-settings]') || null;
        const content = () => root()?.querySelector('[data-settings-content]') || null;
        const isOpen = () => !!root() && !root().hidden;
        const readonly = () => !!inst.state?.readonly;
        const narrow = () => (inst.mailerRoot?.clientWidth || 1000) < 720;

        // Built on first use: create() must not reach other modules.
        const accounts = () => accountParts || (accountParts = window.MailerSettingsAccounts.create(inst, kit));
        const rules = () => ruleParts || (ruleParts = window.MailerSettingsRules.create(inst, kit));

        /* ---- shared pieces for the sub modules --------------------------- */

        // wanted: [{ key, html }]. Unchanged blocks keep their node, so scroll, focus and typed text survive.
        function patch(container, wanted) {
            const old = new Map();
            for (const node of [...container.children]) if (node.dataset.key) old.set(node.dataset.key, node); else node.remove();
            let place = container.firstElementChild;
            for (const { key, html } of wanted) {
                let node = old.get(key);
                old.delete(key);
                if (!node || painted.get(node) !== html) {
                    const holder = document.createElement('template');
                    holder.innerHTML = html.trim();
                    const fresh = holder.content.firstElementChild;
                    fresh.dataset.key = key;
                    painted.set(fresh, html);
                    if (node) {
                        const held = node.contains(document.activeElement);
                        const focus = held ? focusKey(document.activeElement) : '';
                        if (place === node) place = fresh;
                        node.replaceWith(fresh);
                        if (held) ((focus && fresh.querySelector(focus)) || fresh.querySelector(FOCUSABLE) || section).focus({ preventScroll: true });
                    }
                    node = fresh;
                }
                if (node === place) place = place.nextElementSibling;
                else container.insertBefore(node, place);
            }
            old.forEach(node => node.remove());
        }

        const focusKey = node => FOCUS_KEYS.filter(name => node.hasAttribute(name))
            .map(name => `[${name}="${String(node.getAttribute(name)).replace(/["\\]/g, '\\$&')}"]`).join('');
        // Forgets what a block looked like, so the next patch rebuilds it (controls changed by hand).
        const forget = node => { if (node) painted.delete(node); };

        // A form that is left takes its passwords with it.
        const wipe = host => host?.querySelectorAll('input[type=password]').forEach(control => { control.value = ''; });

        // The head of one page. Returns the body below it; a second call for the same page keeps both.
        function page(id, { title, lead = '', action = '', back = 'menu' }) {
            const host = content();
            if (host.dataset.page !== id) {
                host.dataset.page = id;
                wipe(host);
                host.innerHTML = `<header class="vd-mailer-set-head">
                    <button type="button" class="vd-mailer-icon-button vd-mailer-set-back${back === 'menu' ? '' : ' is-always'}" data-do="${back}" aria-label="${esc(t('set_back'))}">${icon('back', 20)}</button>
                    <h2></h2><span data-set-action></span></header>
                    <p class="vd-mailer-set-lead"></p><div class="vd-mailer-set-list"></div>`;
                host.scrollTop = 0;
            }
            host.querySelector('h2').textContent = title;
            const note = host.querySelector('.vd-mailer-set-lead');
            note.textContent = lead;
            note.hidden = !lead;
            const slot = host.querySelector('[data-set-action]');
            if (painted.get(slot) !== action) { slot.innerHTML = action; painted.set(slot, action); }
            return host.querySelector('.vd-mailer-set-list');
        }

        const snapshot = node => JSON.stringify([...node.querySelectorAll('input,select,textarea')]
            .map(control => control.type === 'checkbox' || control.type === 'radio' ? control.checked : control.value));
        // Everything typed into this form counts as unsaved until it is saved or given up.
        function watchForm(node, changed) { form = node ? { node, changed: !!changed, initial: snapshot(node) } : null; }
        const formOpen = () => !!form && form.node.isConnected;
        const dirty = () => formOpen() && (form.changed || snapshot(form.node) !== form.initial);

        async function discard() {
            if (!dirty()) return true;
            if (inst.ctx.confirmDialog && !await inst.ctx.confirmDialog(t('set_discard_title'), t('set_discard_text'))) return false;
            form = null;
            return true;
        }

        // A named select belongs to a form and brings its own chevron; a bare one sits inside a pill.
        function select(name, options, value, attrs = '') {
            const html = `<select ${name ? `name="${name}"` : ''} ${attrs}>${options.map(([key, label]) =>
                `<option value="${esc(key)}" ${String(key) === String(value) ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select>`;
            return name ? `<span class="vd-mailer-selectbox">${html}${icon('chevronDown', 14)}</span>` : html;
        }

        let serial = 0;
        function field(label, control, { name = '', hint = '', className = '' } = {}) {
            const id = name ? `vd-mailer-set-error-${++serial}-${esc(inst.windowId || '')}` : '';
            return `<div class="vd-mailer-field ${className}" ${name ? `data-field="${name}"` : ''}><label><span>${esc(label)}</span>${control}</label>${hint ? `<small class="vd-mailer-field-hint">${esc(hint)}</small>` : ''}${name ? `<small class="vd-mailer-field-error" id="${id}" role="alert" hidden></small>` : ''}</div>`;
        }

        // Writes an error below its field and returns the control; an empty message clears it.
        function fieldError(scope, name, message) {
            const box = scope.querySelector(`[data-field="${name}"]`);
            if (!box) return null;
            const control = box.querySelector('input,select,textarea'), note = box.querySelector('.vd-mailer-field-error');
            note.textContent = message;
            note.hidden = !message;
            control.toggleAttribute('aria-invalid', !!message);
            if (message) { control.setAttribute('aria-describedby', note.id); box.closest('details')?.setAttribute('open', ''); }
            else control.removeAttribute('aria-describedby');
            return control;
        }

        const toggle = (attrs, checked, label) => `<input type="checkbox" role="switch" class="vd-mailer-switch" ${attrs} ${checked ? 'checked' : ''} ${label ? `aria-label="${esc(label)}"` : ''} ${readonly() ? 'disabled' : ''}>`;

        /* ---- shell --------------------------------------------------------- */

        function shell() {
            const id = esc(inst.windowId || '');
            return `<div class="vd-mailer-set-card" role="dialog" aria-modal="true" aria-label="${esc(t('settings'))}" data-view="page">
                <nav class="vd-mailer-set-side"><h3>${esc(t('settings'))}</h3><div role="tablist" aria-orientation="vertical">${TABS.map(([tab, mark]) =>
                    `<button type="button" role="tab" id="vd-mailer-tab-${id}-${tab}" aria-controls="vd-mailer-panel-${id}" data-setting-tab="${tab}">${icon(mark, 18)}<span>${esc(t(tab === 'appearance' ? 'set_appearance' : tab))}</span>${icon('chevronRight', 16)}</button>`).join('')}</div></nav>
                <div class="vd-mailer-set-body" role="tabpanel" id="vd-mailer-panel-${id}" data-settings-content tabindex="-1"></div>
                <button type="button" class="vd-mailer-icon-button vd-mailer-set-close" data-settings-close aria-label="${esc(t('close'))}">${icon('close', 20)}</button>
            </div>`;
        }

        /* ---- fixed rows ---------------------------------------------------- */

        // The head and, in a form, the buttons stay put; their lines show only while something lies under them.
        function edges() {
            const host = content();
            if (!host) return;
            host.toggleAttribute('data-scrolled', host.scrollTop > 1);
            host.toggleAttribute('data-more', host.scrollHeight - host.clientHeight - host.scrollTop > 1);
        }

        // Scrolls a field, with its error, out from behind the fixed rows.
        function reveal(target) {
            const host = content();
            if (!target.isConnected || !host?.contains(target) || target.closest('.vd-mailer-set-head, .vd-mailer-form-actions')) return;
            const head = host.querySelector('.vd-mailer-set-head'), actions = target.closest('form')?.querySelector('.vd-mailer-form-actions');
            const view = host.getBoundingClientRect(), rect = (target.closest('.vd-mailer-field') || target).getBoundingClientRect();
            const top = (head ? head.getBoundingClientRect().bottom : view.top) + 6;
            let bottom = view.bottom - 6;
            if (actions && getComputedStyle(actions).position === 'sticky') bottom = Math.min(bottom, actions.getBoundingClientRect().top - 6);
            if (rect.top < top) host.scrollTop -= top - rect.top;
            else if (rect.bottom > bottom) host.scrollTop += Math.max(0, Math.min(rect.bottom - bottom, rect.top - top));
        }

        function watchEdges(node) {
            // A press keeps the page still, or the button under the pointer would move away before the click.
            let pressed = false;
            node.addEventListener('pointerdown', () => { pressed = true; }, true);
            ['pointerup', 'pointercancel'].forEach(type => node.addEventListener(type, () => { pressed = false; }, true));
            node.addEventListener('focusin', event => { if (!pressed) requestAnimationFrame(() => reveal(event.target)); });
            node.addEventListener('scroll', edges, true);
            const mutations = new MutationObserver(edges), size = new ResizeObserver(edges);
            mutations.observe(node, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'hidden'] });
            size.observe(node);
            inst.cleanups.push(() => { mutations.disconnect(); size.disconnect(); });
        }

        function attach() {
            const node = root();
            if (!node || node === section) return;
            section = node;
            node.tabIndex = -1;
            node.innerHTML = '';
            const own = handler => event => { event.stopPropagation(); handler(event); };
            node.addEventListener('click', own(onClick));
            node.addEventListener('change', own(onChange));
            node.addEventListener('input', own(onInput));
            node.addEventListener('submit', own(event => { event.preventDefault(); submit(event.target); }));
            node.addEventListener('keydown', own(onKey));
            watchEdges(node);
            // Others may hide the sheet; the mailbox behind it must become usable again.
            const visibility = new MutationObserver(() => { if (node.hidden) release(); });
            inst.cleanups.push(() => { generation++; visibility.disconnect(); wipe(node); release(); });
            visibility.observe(node, { attributes: true, attributeFilter: ['hidden'] });
        }

        function hold() {
            release();
            inertNodes = [...section.parentElement.children].filter(node => node !== section && !node.inert
                && !node.matches('[data-mail-layer], .vd-mailer-toasts'));
            inertNodes.forEach(node => { node.inert = true; });
        }
        function release() { inertNodes.forEach(node => { node.inert = false; }); inertNodes = []; }

        async function show(tab, options = {}) {
            attach();
            if (!section) return;
            if (section.hidden) returnFocus = document.activeElement;
            let wanted = options || {}, target = tab;
            if (dirty() && ((target && target !== inst.settingsTab) || wanted.prefill || wanted.add) && !await discard()) { wanted = {}; target = ''; }
            if (target) inst.settingsTab = target;
            if (!TABS.some(([name]) => name === inst.settingsTab)) inst.settingsTab = 'accounts';
            if (!section.firstElementChild) section.innerHTML = shell();
            section.hidden = false;
            hold();
            inst.layer?.close?.();
            narrowPage = !!target || !!wanted.prefill;
            if (!dirty()) { form = null; content().dataset.page = ''; }
            markTab();
            if (!dirty()) await paint();
            if (wanted.prefill && inst.settingsTab === 'rules') rules().edit(null, wanted.prefill);
            if (wanted.add && inst.settingsTab === 'accounts') accounts().paintForm(wanted.add);
            if (!section.hidden && !section.contains(document.activeElement)) {
                const tabButton = section.querySelector(`[data-setting-tab="${inst.settingsTab}"]`);
                (tabButton.getClientRects().length ? tabButton : section).focus({ preventScroll: true });
            }
        }

        function markTab() {
            section.querySelector('.vd-mailer-set-card').dataset.view = narrowPage ? 'page' : 'list';
            section.querySelectorAll('[role="tab"]').forEach(button => {
                const on = button.dataset.settingTab === inst.settingsTab;
                button.setAttribute('aria-selected', String(on));
                button.tabIndex = on ? 0 : -1;
                if (on) content().setAttribute('aria-labelledby', button.id);
            });
        }

        async function close() {
            if (!isOpen()) return true;
            if (!await discard()) return false;
            const node = root();
            node.hidden = true;
            release();
            form = null;
            const host = content();
            if (host) { wipe(host); host.dataset.page = ''; host.innerHTML = ''; }
            const target = returnFocus?.isConnected && returnFocus.getClientRects().length ? returnFocus : inst.mailerRoot;
            returnFocus = null;
            target?.focus({ preventScroll: true });
            return true;
        }

        async function selectTab(tab) {
            if (!await discard()) return;
            form = null;
            inst.settingsTab = tab;
            narrowPage = true;
            content().dataset.page = '';
            markTab();
            await paint();
            if (narrow()) content().focus({ preventScroll: true });
        }

        // Safe to call at any time: an open form is never repainted and a hidden sheet stays hidden.
        async function paint() {
            attach();
            if (!isOpen() || !inst.state) return;
            if (!section.firstElementChild) { section.innerHTML = shell(); markTab(); }
            if (formOpen()) return;
            form = null;
            const tab = inst.settingsTab, turn = ++generation;
            if (tab === 'accounts') { accounts().paint(); return; }
            if (tab === 'appearance') { paintAppearance(); return; }
            const current = () => turn === generation && !inst.disposed && isOpen() && inst.settingsTab === tab && !formOpen();
            if (content().dataset.page !== tab) patch(page(tab, { title: t(tab) }), [{ key: 'wait', html: `<p class="vd-mailer-set-empty">${esc(t('loading'))}</p>` }]);
            try {
                const data = await (tab === 'templates' ? inst.api.templates() : tab === 'signatures' ? inst.api.signatures() : inst.api.rules());
                if (!current()) return;
                const items = responseItems(data, tab);
                inst.records = { kind: tab === 'signatures' ? 'signature' : tab === 'templates' ? 'template' : 'rule', items, editing: null };
                if (tab === 'rules') rules().paint(); else paintRecords();
            } catch (_) {
                if (!current()) return;
                patch(page(tab, { title: t(tab) }), [{ key: 'error', html: `<div class="vd-mailer-set-empty"><p class="vd-mailer-inline-error" role="alert">${esc(t('load_failed'))}</p><button type="button" class="vd-mailer-button" data-do="reload">${esc(t('retry'))}</button></div>` }]);
            }
        }

        // Back from a form to the list of the current tab.
        async function leaveForm() {
            if (!await discard()) return false;
            form = null;
            content().dataset.page = '';
            await paint();
            const next = content().querySelector('[data-create-record], [data-add-account]');
            (next && !next.disabled ? next : content()).focus({ preventScroll: true });
            return true;
        }

        /* ---- templates and signatures ------------------------------------- */

        const accountOptions = () => [['', t('all_accounts')], ...(inst.state.accounts || []).map(account => [account.id, account.name || account.address])];
        const accountName = id => accountOptions().find(([key]) => key === (id || ''))?.[1] || id;

        function recordList() {
            const { kind, items } = inst.records;
            return items.map(item => `<button type="button" class="vd-mailer-record" data-edit-record="${esc(item.id)}">
                <b>${esc(item.name)}</b><small>${esc(kind === 'template' && item.subject ? item.subject : accountName(item.account_id))}</small></button>`).join('');
        }

        function splitView(body) {
            body.innerHTML = `<div class="vd-mailer-split" data-key="split"><div class="vd-mailer-record-list">${recordList()}</div><div class="vd-mailer-record-editor"></div></div>`;
        }

        function paintRecords() {
            const tab = inst.settingsTab, { kind, items } = inst.records;
            const body = page(tab, {
                title: t(tab), lead: t(kind === 'signature' ? 'set_signatures_lead' : 'set_templates_lead'),
                action: `<button type="button" class="vd-mailer-button vd-mailer-primary" data-create-record="${kind}" ${readonly() ? 'disabled' : ''}>${icon('plus', 16)}<span>${esc(t('new_' + kind))}</span></button>`
            });
            if (!items.length) {
                patch(body, [{ key: 'empty', html: `<div class="vd-mailer-set-empty">${icon(kind, 32)}<p>${esc(t(kind === 'signature' ? 'set_no_signatures' : 'set_no_templates'))}</p></div>` }]);
                return;
            }
            splitView(body);
            if (!narrow()) openRecord(items[0]);
        }

        function preview(kind, subject, text) {
            const head = kind === 'signature' ? `<p class="is-sample">${esc(t('set_sample_text'))}</p>` : subject ? `<b>${esc(subject)}</b>` : '';
            const body = text ? `<p>${esc(text)}</p>` : `<p class="is-sample">${esc(t('set_preview_empty'))}</p>`;
            return head + body;
        }

        function openRecord(item) {
            const { kind } = inst.records;
            const record = item || { kind, account_id: inst.accountId || '', name: '', subject: '', text: '', html: '' };
            inst.records.editing = Object.assign({}, record);
            const host = content();
            if (!host.querySelector('.vd-mailer-split')) splitView(host.querySelector('.vd-mailer-set-list'));
            const split = host.querySelector('.vd-mailer-split');
            split.classList.add('has-editor');
            split.querySelectorAll('.vd-mailer-record').forEach(node => {
                if (item && node.dataset.editRecord === String(item.id)) node.setAttribute('aria-current', 'true');
                else node.removeAttribute('aria-current');
            });
            const off = readonly() ? 'disabled' : '';
            const editor = split.querySelector('.vd-mailer-record-editor');
            editor.innerHTML = `<form class="vd-mailer-set-form" data-record-form novalidate aria-label="${esc(t(kind === 'signature' ? 'signature_editor' : 'template_editor'))}">
                <div class="vd-mailer-field-row">
                ${field(t('name'), `<input name="name" value="${esc(record.name)}" maxlength="120" autocomplete="off" ${off}>`, { name: 'name' })}
                ${field(t('account'), select('account_id', accountOptions(), record.account_id || '', item || readonly() ? 'disabled' : ''), { name: 'account_id' })}
                </div>
                ${item ? `<small class="vd-mailer-field-hint">${esc(t('set_account_fixed'))}</small>` : ''}
                ${kind === 'template' ? field(t('subject'), `<input name="subject" value="${esc(record.subject || '')}" maxlength="900" autocomplete="off" ${off}>`, { name: 'subject' }) : ''}
                ${field(t(kind === 'signature' ? 'set_signature_text' : 'message_body'), `<textarea name="text" rows="${kind === 'signature' ? 4 : 7}" ${off}>${esc(record.text || '')}</textarea>`, { name: 'text' })}
                <div class="vd-mailer-preview-box"><h4>${esc(t('set_preview'))}</h4><div data-record-preview>${preview(kind, record.subject, record.text)}</div></div>
                <p class="vd-mailer-form-error" role="alert" hidden></p>
                <div class="vd-mailer-form-actions">
                    ${item ? `<button type="button" class="vd-mailer-button is-danger" data-delete-record="${esc(item.id)}" ${off}>${icon('trash', 16)}<span>${esc(t('delete'))}</span></button>` : ''}
                    <span></span>
                    <button type="button" class="vd-mailer-button" data-cancel-account-form>${esc(t('cancel'))}</button>
                    <button type="submit" class="vd-mailer-button vd-mailer-primary" data-save-record ${off}>${esc(t('save'))}</button>
                </div></form>`;
            watchForm(editor.firstElementChild);
        }

        async function editRecord(recordId) {
            if (inst.records.kind === 'rule') {
                const found = inst.records.items.find(row => String(row.id) === String(recordId));
                if (found) rules().edit(found); else if (!readonly()) rules().edit(null);
                return;
            }
            if (!await discard()) return;
            const item = inst.records.items.find(row => String(row.id) === String(recordId));
            openRecord(item);
            if (!item || narrow()) content().querySelector('[name=name]')?.focus();
        }

        async function saveRecord() {
            if (readonly()) return;
            if (inst.records.kind === 'rule') { await rules().save(); return; }
            const node = content().querySelector('[data-record-form]');
            if (!node) return;
            const editing = inst.records.editing || {}, kind = inst.records.kind;
            const value = name => node.elements[name]?.value ?? '';
            const name = fieldError(node, 'name', value('name').trim() ? '' : t('set_err_required'));
            if (!value('name').trim()) { name.focus(); return; }
            const text = value('text');
            const record = Object.assign({}, editing, { kind, account_id: value('account_id'), name: value('name'), subject: kind === 'template' ? value('subject') : '', text });
            // Formatting that came with the record stays as long as the text does not change.
            if (!editing.id || text !== (editing.text || '')) record.html = `<p>${esc(text).replace(/\n/g, '<br>')}</p>`;
            const button = node.querySelector('[data-save-record]');
            button.disabled = true;
            try {
                const saved = await inst.api.saveTemplate(record);
                form = null;
                setStatus(inst, t('saved'));
                await refreshRecords(saved?.id || editing.id);
            } catch (error) {
                button.disabled = false;
                const note = node.querySelector('.vd-mailer-form-error');
                note.textContent = t(error?.body?.error === 'conflict' ? 'set_err_changed' : 'set_err_save');
                note.hidden = false;
            }
        }

        // Also tells the mailbox, whose composer offers the same records.
        async function refreshRecords(openId) {
            try { await reloadState(inst); } catch (error) { showError(inst, error); }
            if (!isOpen()) return;
            content().dataset.page = '';
            form = null;
            await paint();
            const item = inst.records.items?.find(row => String(row.id) === String(openId));
            if (item && inst.records.kind !== 'rule' && !narrow()) openRecord(item);
            const target = openId ? content().querySelector(`[data-edit-record="${String(openId).replace(/["\\]/g, '\\$&')}"]`) : null;
            (target || content().querySelector('[data-create-record]') || content()).focus({ preventScroll: true });
        }

        async function deleteRecord(recordId) {
            if (readonly()) return;
            const record = inst.records.items.find(item => String(item.id) === String(recordId));
            if (!record || !await inst.ctx.confirmDialog(t('delete'), t('delete_record_confirm'))) return;
            try {
                if (inst.records.kind === 'rule') await inst.api.deleteRule(record);
                else await inst.api.deleteTemplate(record);
                form = null;
                await refreshRecords('');
            } catch (error) { showError(inst, error); }
        }

        /* ---- appearance ---------------------------------------------------- */

        function paintAppearance() {
            const now = inst.prefs || window.MailerWorkflow?.readPrefs?.() || {};
            const body = page('appearance', { title: t('set_appearance'), lead: t('set_appearance_lead') });
            const lines = count => Array.from({ length: count }, () => '<span><i></i><u></u></span>').join('');
            const radio = (key, value, current) => `type="button" role="radio" aria-checked="${value === current}" tabindex="${value === current ? 0 : -1}" data-pref="${key}" data-value="${value}"`;
            const tile = (value, count, label, hint) => `<button ${radio('density', value, now.density || 'comfortable')}>
                <span class="vd-mailer-pick-view is-${value}" aria-hidden="true">${lines(count)}</span><b>${esc(label)}</b><small>${esc(hint)}</small></button>`;
            const row = (key, label, hint, options, current) => ({ key, html: `<div class="vd-mailer-set-line"><div><b>${esc(label)}</b><small>${esc(hint)}</small></div>
                <span class="vd-mailer-segments" role="radiogroup" aria-label="${esc(label)}">${options.map(([value, text]) =>
                    `<button ${radio(key, value, current)}>${esc(text)}</button>`).join('')}</span></div>` });
            patch(body, [
                { key: 'density', html: `<div class="vd-mailer-pick" role="radiogroup" aria-label="${esc(t('set_density'))}">${tile('comfortable', 3, t('density_comfortable'), t('set_comfortable_hint'))}${tile('compact', 6, t('density_compact'), t('set_compact_hint'))}</div>` },
                row('after', t('set_after'), t('set_after_hint'), [['next', t('set_after_next')], ['list', t('set_after_list')]], now.after || 'next'),
                row('markRead', t('set_mark'), t('set_mark_hint'), [['now', t('set_mark_now')], ['3s', t('set_mark_3s')], ['manual', t('set_mark_manual')]], now.markRead || 'now')
            ]);
        }

        function setPref(key, value) {
            if (!inst.prefs) inst.prefs = window.MailerWorkflow.readPrefs();
            window.MailerWorkflow.writePrefs(inst, { [key]: value });
            if (key === 'density') {
                inst.density = value;
                inst.mailerRoot?.setAttribute('data-density', value);
                inst.paint?.invalidate?.('list');
            }
            paintAppearance();
        }

        /* ---- events -------------------------------------------------------- */

        function onClick(event) {
            // A press on the veil closes, like Escape.
            if (event.target === section) { close(); return; }
            const hit = selector => event.target.closest(selector);
            let node;
            if (hit('[data-settings-close]')) { close(); return; }
            if ((node = hit('[data-setting-tab]'))) { selectTab(node.dataset.settingTab); return; }
            if (hit('[data-do="menu"]')) {
                discard().then(ok => {
                    if (!ok) return;
                    narrowPage = false;
                    markTab();
                    section.querySelector(`[data-setting-tab="${inst.settingsTab}"]`)?.focus();
                });
                return;
            }
            if (hit('[data-do="form-back"], [data-cancel-account-form]')) { leaveForm(); return; }
            if (hit('[data-do="reload"]')) { content().dataset.page = ''; paint(); return; }
            if ((node = hit('[data-pref]'))) { setPref(node.dataset.pref, node.dataset.value); return; }
            if (inst.settingsTab === 'accounts') { accounts().click(event); return; }
            if (inst.settingsTab === 'rules' && rules().click(event)) return;
            if ((node = hit('[data-create-record]'))) { editRecord(node.dataset.createRecord); return; }
            if ((node = hit('[data-edit-record]'))) { editRecord(node.dataset.editRecord); return; }
            if ((node = hit('[data-delete-record]'))) deleteRecord(node.dataset.deleteRecord);
        }

        function onChange(event) {
            if (inst.settingsTab === 'accounts') accounts().change(event.target);
            else if (inst.settingsTab === 'rules') rules().change(event.target);
        }

        function onInput(event) {
            const node = event.target, scope = node.closest('form');
            if (!scope) return;
            const box = node.closest('[data-field]');
            if (box && node.hasAttribute('aria-invalid')) fieldError(scope, box.dataset.field, '');
            if (inst.settingsTab === 'accounts') accounts().input(node);
            else if (inst.settingsTab === 'rules') rules().input(node);
            else scope.querySelector('[data-record-preview]').innerHTML = preview(inst.records.kind, scope.elements.subject?.value, scope.elements.text?.value);
        }

        function submit(node) {
            if (node.matches('[data-account-form]')) accounts().saveForm();
            else if (node.matches('[data-record-form]')) saveRecord();
        }

        function onKey(event) {
            if (event.key === 'Escape') {
                event.preventDefault();
                if (inst.layer?.isOpen?.()) { inst.layer.close(); return; }
                // Escape leaves a form first; the editor beside its list belongs to the page itself.
                if (formOpen() && (!form.node.closest('.vd-mailer-split') || narrow())) leaveForm();
                else close();
                return;
            }
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && formOpen()) { event.preventDefault(); submit(form.node); return; }
            const group = event.target.closest('[role="tablist"], [role="radiogroup"]');
            const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Home: 'first', End: 'last' }[event.key];
            if (group && step !== undefined) {
                const items = [...group.querySelectorAll('[role="tab"], [role="radio"]')];
                const at = items.indexOf(event.target);
                const next = items[step === 'first' ? 0 : step === 'last' ? items.length - 1 : (at + step + items.length) % items.length];
                event.preventDefault();
                if (next.dataset.settingTab) {
                    if (narrow()) next.focus();
                    else selectTab(next.dataset.settingTab).then(() => next.focus());
                } else {
                    const again = next.dataset.pref ? `[data-pref="${next.dataset.pref}"][data-value="${next.dataset.value}"]` : `[data-account-type="${next.dataset.accountType}"]`;
                    next.click();
                    section.querySelector(again)?.focus();
                }
                return;
            }
            if (event.key !== 'Tab') return;
            const items = [...section.querySelectorAll(FOCUSABLE)].filter(node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden');
            if (!items.length) return;
            const first = items[0], last = items[items.length - 1];
            if (event.shiftKey && (document.activeElement === first || document.activeElement === section)) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }

        /* ---- state words and the connection probe -------------------------- */

        function reasonText(inst, code) {
            if (!code) return '';
            const keys = {
                account_disabled: 'reason_account_disabled', integration_disabled: 'reason_integration_disabled', disabled: 'reason_account_disabled',
                desktop_access_required: 'reason_desktop_access_required', mail_read_required: 'reason_mail_read_required',
                network_disabled: 'reason_network_disabled', missing_scope: 'reason_missing_scope', auth_required: 'reason_auth_required',
                permission_denied: 'reason_permission_denied', offline: 'reason_offline', sync_failed: 'reason_sync_failed', storage_full: 'reason_storage_full',
                rule_error: 'reason_rule_error', oauth_reauthorization_required: 'reason_auth_required'
            };
            return deps.t(inst.ctx, keys[String(code).toLowerCase()] || 'reason_unknown');
        }

        function setProbeBusy(inst, busy) {
            probeBusy = busy;
            if (inst.disposed) return;
            inst.host.querySelectorAll('[data-test-account]').forEach(button => {
                const account = inst.state.accounts.find(item => item.id === button.dataset.testAccount);
                const capability = button.dataset.direction === 'receive' ? 'read' : 'send';
                button.disabled = busy || inst.state.readonly || !account?.capabilities?.includes(capability);
                button.setAttribute('aria-busy', String(busy));
            });
        }

        async function testAccount(inst, accountId, direction) {
            if (inst.disposed || probeBusy || inst.state.readonly || !['receive', 'send'].includes(direction)) return;
            // The answer also stands next to the button, where the eye is.
            const report = (text, error) => {
                setStatus(inst, text, error);
                accountParts?.result(accountId, text, error);
            };
            setProbeBusy(inst, true);
            report(t(direction === 'receive' ? 'testing_receive' : 'testing_send'));
            try {
                const result = await inst.api.testAccount(accountId, direction);
                if (inst.disposed) return;
                const outcome = result[direction] || result.status;
                const errorCode = outcome === 'error' ? result[direction + '_error'] : '';
                const key = errorCode ? 'test_result_error_detail' : 'test_result_' + String(outcome).toLowerCase();
                report(t(key, { code: String(errorCode || ''), direction: t(direction === 'receive' ? 'test_receive' : 'test_send') }), outcome === 'error');
            } catch (error) {
                if (inst.disposed) return;
                if (error?.status === 429 && error?.body?.code === 'mail_test_busy') report(t('test_busy'), true);
                else { accountParts?.result(accountId, '', false); showError(inst, error); }
            } finally { setProbeBusy(inst, false); }
        }

        const kit = {
            esc, t, icon, patch, forget, page, select, field, fieldError, toggle, watchForm, formOpen, dirty, discard, leaveForm, content, readonly, narrow, isOpen, accountName, accountOptions,
            showError, setStatus, reloadState, refreshCurrent, localDateTime, accountSettingsRecord, responseItems, deleteRecord, refreshRecords,
            reasonText: code => reasonText(inst, code), probing: () => probeBusy, test: (accountId, direction) => testAccount(inst, accountId, direction), repaint: () => paint()
        };

        return {
            bind: () => attach(),
            show,
            paint,
            refresh: paint,
            dirty,
            close,
            reasonText: code => reasonText(inst, code),
            connectSource: sourceId => accounts().connect(sourceId),
            createFolder: accountId => accounts().createFolder(accountId),
            disconnectAccount: accountId => accounts().disconnect(accountId),
            testAccount: (accountId, direction) => testAccount(inst, accountId, direction),
            paintAccountForm: type => accounts().paintForm(type),
            saveAccountForm: () => accounts().saveForm(),
            toggleEnabled: enabled => accounts().toggleEnabled(enabled),
            saveRecord,
            deleteRecord,
            editRecord,
            toggleRule: (ruleId, enabled) => rules().toggle(ruleId, enabled),
            previewRule: () => rules().preview(),
            applyRule: () => rules().apply()
        };
    }

    window.MailerSettings = { create };
})();
