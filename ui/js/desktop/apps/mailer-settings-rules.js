// Mailer settings, page "rules": each rule as a sentence, the editor for all its conditions and
// actions, and the preview that has to precede applying a rule to existing mail.
(function () {
    'use strict';

    const FIELDS = ['from', 'to', 'subject', 'body', 'has_attachments'];
    const OPERATORS = ['contains', 'equals', 'starts_with'];
    const KINDS = ['read', 'unread', 'star', 'unstar', 'move', 'archive', 'trash', 'junk', 'label_add', 'label_remove', 'snooze'];
    const KIND_TEXT = { read: 'mark_read', unread: 'mark_unread', mark_read: 'mark_read', mark_unread: 'mark_unread', star: 'star', unstar: 'unstar', move: 'move', archive: 'archive', trash: 'trash', junk: 'junk', label_add: 'add_label', label_remove: 'remove_label', snooze: 'snooze' };
    const ACTION_SENTENCE = { read: 'set_act_read', mark_read: 'set_act_read', unread: 'set_act_unread', mark_unread: 'set_act_unread', star: 'set_act_star', unstar: 'set_act_unstar', move: 'set_act_move', archive: 'set_act_archive', trash: 'set_act_trash', junk: 'set_act_junk', label_add: 'set_act_label_add', label_remove: 'set_act_label_remove', snooze: 'set_act_snooze' };
    const LABEL_KINDS = ['label_add', 'label_remove'];
    const NEEDS_FOLDER = ['move', ...LABEL_KINDS];
    const PREVIEW_LIMIT = 25;

    function create(inst, kit) {
        const { esc, t, icon, showError, setStatus, refreshCurrent, localDateTime, reloadState } = kit;
        const origins = new WeakMap();
        let editing = null, pending = 0, chain = Promise.resolve(), matches = new Map(), busy = false;

        const off = () => kit.readonly() ? 'disabled' : '';
        const items = () => inst.records.items || [];
        const folders = () => inst.state.folders || [];

        /* ---- the sentence -------------------------------------------------- */

        const chip = (text, action) => `<b class="${action ? 'is-action' : ''}" title="${esc(text)}">${esc(text)}</b>`;
        // Square brackets in a translation mark the words that get their own box.
        const boxed = text => esc(text).replace(/\[([^\]]*)\]/g, (_, word) => `<b>${word}</b>`);

        function folderName(action) {
            if (LABEL_KINDS.includes(action.kind)) {
                const label = folders().find(folder => folder.provider_id === action.label || folder.id === action.label);
                return label?.name || action.label || t('set_unknown_folder');
            }
            return folders().find(folder => folder.id === action.destination_folder_id)?.name || t('set_unknown_folder');
        }

        function conditionHTML(condition) {
            const field = String(condition.field || '').toLowerCase(), operator = String(condition.operator || '').toLowerCase();
            if (field === 'has_attachments') return boxed(t(String(condition.value).toLowerCase() === 'false' ? 'set_if_attach_no' : 'set_if_attach_yes'));
            const subject = FIELDS.includes(field) ? boxed(t('set_sf_' + field)) : chip(condition.field);
            const frame = OPERATORS.includes(operator) ? t('set_if_' + operator, { field: '%F%', value: '%V%' }) : `%F% ${operator} %V%`;
            return esc(frame).replace('%F%', () => subject).replace('%V%', () => chip(condition.value || '…'));
        }

        function actionHTML(action) {
            const key = ACTION_SENTENCE[action.kind];
            if (!key) return chip(t('set_act_other', { kind: action.kind }), true);
            const time = action.snooze_until ? window.MailerViews.formatDate(action.snooze_until, inst.state.timezone) : '';
            return chip(t(key, { folder: folderName(action), label: folderName(action), time: time || '…' }), true);
        }

        function sentence(rule) {
            const and = ` ${esc(t('set_and'))} `;
            return esc(t('set_rule_sentence', { conditions: '%C%', actions: '%A%' }))
                .replace('%C%', () => (rule.conditions || []).map(conditionHTML).join(and))
                .replace('%A%', () => (rule.actions || []).map(actionHTML).join(and));
        }

        /* ---- list ---------------------------------------------------------- */

        function card(rule) {
            const id = esc(rule.id);
            const scope = !rule.enabled ? t('set_rule_off') : rule.account_id ? t('set_rule_for', { account: kit.accountName(rule.account_id) }) : t('set_rule_for_all');
            return `<article class="vd-mailer-set-box vd-mailer-rule-card${rule.enabled ? '' : ' is-off'}" data-rule-card="${id}" aria-label="${esc(rule.name)}">
                <p class="vd-mailer-rule-text">${sentence(rule)}</p>
                <div class="vd-mailer-rule-side">
                    <button type="button" class="vd-mailer-icon-button" data-edit-record="${id}" aria-label="${esc(t('set_rule_edit_named', { name: rule.name }))}">${icon('compose', 18)}</button>
                    <button type="button" class="vd-mailer-icon-button" data-do="rule-more" data-rule="${id}" aria-haspopup="menu" aria-label="${esc(t('set_more_for', { name: rule.name }))}">${icon('more', 18)}</button>
                    ${kit.toggle(`data-rule-enabled="${id}"`, rule.enabled, t('set_rule_active_named', { name: rule.name }))}
                </div>
                <small>${esc(rule.name)} · ${esc(scope)}</small>
            </article>`;
        }

        function paint() {
            const body = kit.page('rules', {
                title: t('rules'), lead: t('set_rules_lead'),
                action: `<button type="button" class="vd-mailer-button vd-mailer-primary" data-create-record="rule" ${off()}>${icon('plus', 16)}<span>${esc(t('new_rule'))}</span></button>`
            });
            if (!items().length) {
                kit.patch(body, [{ key: 'empty', html: `<div class="vd-mailer-set-empty">${icon('rule', 32)}<p>${esc(t('set_no_rules'))}</p></div>` }]);
                return;
            }
            kit.patch(body, items().map(rule => ({ key: 'rule:' + rule.id, html: card(rule) })));
        }

        // The switch moves at once; saves of one page go out one after another to keep revisions right.
        function toggle(ruleId, enabled) {
            if (inst.state.readonly) return Promise.resolve();
            const list = items();
            const at = list.findIndex(rule => rule.id === ruleId);
            if (at < 0) return Promise.resolve();
            const before = !!list[at].enabled;
            list[at] = Object.assign({}, list[at], { enabled });
            paint();
            pending++;
            chain = chain.then(async () => {
                const rule = items().find(item => item.id === ruleId);
                try {
                    const saved = await inst.api.saveRule(Object.assign({}, rule, { enabled }));
                    const index = items().findIndex(item => item.id === ruleId);
                    if (saved?.id && index >= 0) items()[index] = saved;
                    setStatus(inst, t('saved'));
                } catch (error) {
                    const index = items().findIndex(item => item.id === ruleId);
                    if (index >= 0) items()[index] = Object.assign({}, items()[index], { enabled: before });
                    showError(inst, error);
                    if (kit.content()?.dataset.page === 'rules') {
                        kit.forget(kit.content().querySelector(`[data-key="rule:${window.MailerViews.cssEscape(ruleId)}"]`));
                        paint();
                    }
                } finally {
                    if (--pending === 0 && !inst.disposed) await reloadState(inst).catch(error => showError(inst, error));
                }
            });
            return chain;
        }

        /* ---- editor -------------------------------------------------------- */

        // The same word as in the sentence: "Absender", not the header name "Von".
        function fieldLabel(name) {
            if (name === 'has_attachments') return t(name);
            const word = t('set_sf_' + name).match(/\[([^\]]*)\]/)?.[1] || name;
            return word.charAt(0).toLocaleUpperCase() + word.slice(1);
        }

        const withCurrent = (options, value, label) => value === undefined || value === '' || options.some(([key]) => key === value) ? options : [...options, [value, label || value]];
        const remove = label => `<button type="button" class="vd-mailer-icon-button" data-do="remove-row" aria-label="${esc(label)}" ${off()}>${icon('close', 16)}</button>`;

        function conditionRow(condition) {
            const field = condition.field || 'subject', operator = condition.operator || 'contains';
            const row = document.createElement('div');
            row.className = 'vd-mailer-rule-row is-condition';
            row.innerHTML = `${kit.select('field', withCurrent(FIELDS.map(name => [name, fieldLabel(name)]), field), field, `aria-label="${esc(t('set_field'))}" ${off()}`)}
                ${kit.select('operator', withCurrent(OPERATORS.map(name => [name, t(name)]), operator), operator, `aria-label="${esc(t('set_operator'))}" ${off()}`)}
                <div class="vd-mailer-field" data-field="value"><input name="condition_value" data-condition-text value="${esc(field === 'has_attachments' ? '' : condition.value || '')}" maxlength="2000" autocomplete="off" aria-label="${esc(t('set_value'))}" ${off()}>
                    ${kit.select('condition_boolean', [['true', t('yes')], ['false', t('no')]], String(condition.value ?? 'true').toLowerCase() === 'false' ? 'false' : 'true', `data-condition-boolean aria-label="${esc(t('set_value'))}" ${off()}`)}
                    <small class="vd-mailer-field-error" role="alert" hidden></small></div>
                ${remove(t('set_remove_condition'))}`;
            syncCondition(row);
            return row;
        }

        function syncCondition(row) {
            const attachment = row.querySelector('[name=field]').value === 'has_attachments';
            row.querySelector('[data-condition-text]').hidden = attachment;
            row.querySelector('[data-condition-boolean]').hidden = !attachment;
            const operator = row.querySelector('[name=operator]');
            for (const option of operator.options) option.disabled = attachment && option.value !== 'equals';
            if (attachment) operator.value = 'equals';
        }

        const labelFolder = (action, accountId) => folders().find(folder => folder.kind === 'label' && (!accountId || folder.account_id === accountId)
            && (folder.provider_id === action.label || folder.id === action.label));
        const snoozeLocal = value => {
            const date = value ? new Date(value) : null;
            return date && date.getFullYear() > 2000 ? localDateTime(date) : '';
        };

        function actionRow(action) {
            const kind = action.kind || 'read';
            const row = document.createElement('div');
            row.className = 'vd-mailer-rule-row is-action';
            const known = KINDS.map(name => [name, t(KIND_TEXT[name])]);
            row.innerHTML = `${kit.select('action', withCurrent(known, kind, KIND_TEXT[kind] ? t(KIND_TEXT[kind]) : t('set_act_other', { kind })), kind, `aria-label="${esc(t('set_action'))}" ${off()}`)}
                <div class="vd-mailer-field" data-field="target"><span class="vd-mailer-selectbox"><select name="destination_folder_id" aria-label="${esc(t('choose_folder'))}" ${off()}></select>${icon('chevronDown', 14)}</span>
                    <input name="snooze_until" type="datetime-local" value="${snoozeLocal(action.snooze_until)}" aria-label="${esc(t('snooze_until'))}" ${off()}>
                    <small class="vd-mailer-field-error" role="alert" hidden></small></div>
                ${remove(t('set_remove_action'))}`;
            return row;
        }

        // Which folders fit depends on the action and on the account of the rule.
        function syncAction(row, form, action) {
            const kind = row.querySelector('[name=action]').value;
            const accountId = form.elements.account_id.value;
            const select = row.querySelector('[name=destination_folder_id]');
            const labels = LABEL_KINDS.includes(kind);
            let selected = select.value;
            if (action) {
                selected = action.destination_folder_id || '';
                if (LABEL_KINDS.includes(action.kind) && action.label) selected = labelFolder(action, accountId)?.id || 'label:' + action.label;
            }
            const fitting = folders().filter(folder => (!accountId || folder.account_id === accountId) && (labels ? folder.kind === 'label' : folder.kind !== 'label'));
            const options = [['', t('choose_folder')], ...fitting.map(folder => [folder.id, accountId ? folder.name : `${folder.name} (${kit.accountName(folder.account_id)})`])];
            if (action && selected && !options.some(([key]) => key === selected)) {
                options.push([selected, selected.startsWith('label:') ? selected.slice(6) : folders().find(folder => folder.id === selected)?.name || t('set_unknown_folder')]);
            }
            select.replaceChildren(...options.map(([key, label]) => new Option(label, key)));
            select.value = options.some(([key]) => key === selected) ? selected : '';
            select.hidden = !NEEDS_FOLDER.includes(kind);
            row.querySelector('[name=snooze_until]').hidden = kind !== 'snooze';
            row.querySelector('[data-field="target"]').hidden = !NEEDS_FOLDER.includes(kind) && kind !== 'snooze';
        }

        // An untouched row gives back the stored object itself, so saving changes nothing by accident.
        function readCondition(row) {
            const original = origins.get(row);
            const field = row.querySelector('[name=field]').value, operator = row.querySelector('[name=operator]').value;
            const value = field === 'has_attachments' ? row.querySelector('[data-condition-boolean]').value : row.querySelector('[data-condition-text]').value;
            const stored = field === 'has_attachments' ? String(original?.value).toLowerCase() : String(original?.value);
            if (original && original.field === field && original.operator === operator && stored === value) return original;
            return { field, operator, value };
        }

        function readAction(row) {
            const original = origins.get(row);
            const kind = row.querySelector('[name=action]').value;
            const target = row.querySelector('[name=destination_folder_id]').value;
            const when = row.querySelector('[name=snooze_until]').value;
            const folder = folders().find(item => item.id === target);
            const label = LABEL_KINDS.includes(kind) ? (folder ? folder.provider_id || folder.id : target.replace(/^label:/, '')) : '';
            if (original && original.kind === kind) {
                const same = kind === 'move' ? target === (original.destination_folder_id || '')
                    : LABEL_KINDS.includes(kind) ? label === (original.label || '') || folder?.id === original.label
                    : kind === 'snooze' ? when === snoozeLocal(original.snooze_until) : true;
                if (same) return original;
            }
            const action = { kind };
            if (kind === 'move') action.destination_folder_id = target;
            if (label) action.label = label;
            if (kind === 'snooze' && when) action.snooze_until = new Date(when).toISOString();
            return action;
        }

        const formNode = () => kit.content()?.querySelector('[data-record-form]') || null;
        const rows = (form, kind) => [...form.querySelectorAll(`.vd-mailer-rule-row.is-${kind}`)];

        function activeRecordForm() {
            const form = formNode();
            if (!form || !editing) return null;
            const record = Object.assign({}, editing, {
                name: form.elements.name.value,
                conditions: rows(form, 'condition').map(readCondition),
                actions: rows(form, 'action').map(readAction)
            });
            const accountId = form.elements.account_id.value;
            if (accountId || 'account_id' in editing) record.account_id = accountId;
            return record;
        }

        function addRow(form, kind, value) {
            const row = kind === 'condition' ? conditionRow(value || {}) : actionRow(value || {});
            if (value && value[kind === 'condition' ? 'field' : 'kind']) origins.set(row, value);
            form.querySelector(`[data-rows="${kind}"]`).append(row);
            if (kind === 'action') syncAction(row, form, value || {});
            return row;
        }

        function syncRows(form) {
            for (const kind of ['condition', 'action']) {
                const list = rows(form, kind);
                list.forEach(row => { row.querySelector('[data-do="remove-row"]').disabled = kit.readonly() || list.length < 2; });
                form.querySelector(`[data-do="add-${kind}"]`).disabled = kit.readonly() || list.length >= 20;
            }
        }

        function paintSentence(form) {
            form.querySelector('[data-rule-sentence]').innerHTML = sentence(activeRecordForm());
        }

        function invalidateRulePreview() {
            const form = formNode();
            if (!form) return;
            delete form.dataset.previewRevision;
            delete form.dataset.previewSignature;
            delete form.dataset.previewMessages;
            const apply = form.querySelector('[data-rule-apply]');
            apply.disabled = true;
            apply.querySelector('span').textContent = t('apply_to_selection');
            form.querySelector('[data-rule-preview-result]').textContent = '';
        }

        function prefilled(prefill) {
            const given = typeof prefill === 'string' ? { sender: prefill } : prefill;
            const sender = (String(given.sender || '').match(/<([^>]+)>/)?.[1] || String(given.sender || '')).trim();
            return {
                name: t('set_rule_from', { sender }).slice(0, 120), enabled: true, account_id: given.account_id || '',
                conditions: [{ field: 'from', operator: 'contains', value: sender }], actions: [{ kind: given.action || 'trash' }]
            };
        }

        async function edit(rule, prefill) {
            if (!await kit.discard()) return;
            if (!rule && inst.state.readonly) return;
            if (inst.records.kind !== 'rule') inst.records = { kind: 'rule', items: [] };
            const source = rule || (prefill ? prefilled(prefill) : {
                name: '', enabled: true, account_id: '',
                conditions: [{ field: 'from', operator: 'contains', value: '' }], actions: [{ kind: 'move' }]
            });
            editing = source;
            inst.records.editing = source;
            const body = kit.page('edit-rule', { title: t(rule ? 'rule_editor' : 'new_rule'), back: 'form-back' });
            const holder = document.createElement('div');
            holder.dataset.key = 'form';
            const fieldset = (kind, legend, add) => `<fieldset class="vd-mailer-set-box vd-mailer-rule-group"><legend>${esc(legend)}</legend><div data-rows="${kind}"></div>
                <button type="button" class="vd-mailer-button vd-mailer-add-row" data-do="add-${kind}" ${off()}>${icon('plus', 16)}<span>${esc(add)}</span></button></fieldset>`;
            holder.innerHTML = `<form class="vd-mailer-set-form" data-record-form novalidate aria-label="${esc(t('rule_editor'))}">
                <p class="vd-mailer-set-box vd-mailer-rule-text is-live" data-rule-sentence aria-live="polite"></p>
                <div class="vd-mailer-field-row">
                    ${kit.field(t('rule_name'), `<input name="name" value="${esc(source.name)}" maxlength="120" autocomplete="off" ${off()}>`, { name: 'name' })}
                    ${kit.field(t('account'), kit.select('account_id', kit.accountOptions(), source.account_id || '', rule || kit.readonly() ? 'disabled' : ''), { name: 'account_id', hint: rule ? t('set_account_fixed') : '' })}
                </div>
                ${fieldset('condition', t('set_when_all'), t('set_add_condition'))}
                ${fieldset('action', t('set_then'), t('set_add_action'))}
                <div class="vd-mailer-rule-preview" data-rule-preview-result role="status" aria-live="polite"></div>
                <p class="vd-mailer-form-error" role="alert" hidden></p>
                <div class="vd-mailer-form-actions">
                    ${rule ? `<button type="button" class="vd-mailer-button is-danger" data-delete-record="${esc(rule.id)}" ${off()}>${icon('trash', 16)}<span>${esc(t('delete'))}</span></button>` : ''}
                    <span></span>
                    <button type="button" class="vd-mailer-button" data-cancel-account-form>${esc(t('cancel'))}</button>
                    <button type="button" class="vd-mailer-button" data-rule-preview ${off()}>${icon('eye', 16)}<span>${esc(t('set_preview'))}</span></button>
                    <button type="button" class="vd-mailer-button" data-rule-apply disabled><span>${esc(t('apply_to_selection'))}</span></button>
                    <button type="submit" class="vd-mailer-button vd-mailer-primary" data-save-record ${off()}>${esc(t('save'))}</button>
                </div></form>`;
            body.replaceChildren(holder);
            const form = holder.firstElementChild;
            (source.conditions?.length ? source.conditions : [{}]).forEach(condition => addRow(form, 'condition', condition));
            (source.actions?.length ? source.actions : [{}]).forEach(action => addRow(form, 'action', action));
            syncRows(form);
            paintSentence(form);
            kit.watchForm(form, !!prefill && !rule);
            kit.content().scrollTop = 0;
            (rule ? kit.content().querySelector('.vd-mailer-set-back') : form.elements.name).focus({ preventScroll: true });
            if (!rule && !form.elements.name.getClientRects().length) kit.content().focus();
        }

        function change(control) {
            if (control.matches('[data-rule-enabled]')) { toggle(control.dataset.ruleEnabled, control.checked); return; }
            const form = control.closest('[data-record-form]');
            if (!form) return;
            const row = control.closest('.vd-mailer-rule-row');
            if (control.name === 'field') syncCondition(row);
            if (control.name === 'action') syncAction(row, form);
            if (control.name === 'account_id') rows(form, 'action').forEach(item => syncAction(item, form));
            // A folder belongs to one account: picking it names that account for a new rule.
            if (control.name === 'destination_folder_id' && !form.elements.account_id.value && !form.elements.account_id.disabled) {
                const folder = folders().find(item => item.id === control.value);
                if (folder) {
                    form.elements.account_id.value = folder.account_id;
                    rows(form, 'action').forEach(item => syncAction(item, form));
                }
            }
            clearRowError(control);
            invalidateRulePreview();
            paintSentence(form);
        }

        function clearRowError(control) {
            const box = control.closest('.vd-mailer-rule-row .vd-mailer-field');
            if (!box) return;
            box.querySelector('.vd-mailer-field-error').hidden = true;
            box.querySelectorAll('[aria-invalid]').forEach(node => node.removeAttribute('aria-invalid'));
        }

        function input(control) {
            const form = control.closest('[data-record-form]');
            if (!form) return;
            clearRowError(control);
            invalidateRulePreview();
            paintSentence(form);
        }

        function rowError(row, control, message) {
            const note = row.querySelector('.vd-mailer-field-error');
            note.textContent = message;
            note.hidden = false;
            control.setAttribute('aria-invalid', 'true');
            return control;
        }

        function validate(form) {
            const wrong = [];
            const name = kit.fieldError(form, 'name', form.elements.name.value.trim() ? '' : t('set_err_required'));
            if (!form.elements.name.value.trim()) wrong.push(name);
            for (const row of rows(form, 'condition')) {
                const condition = readCondition(row);
                if (condition === origins.get(row)) continue;
                if (condition.field !== 'has_attachments' && !condition.value.trim()) wrong.push(rowError(row, row.querySelector('[data-condition-text]'), t('set_err_required')));
            }
            for (const row of rows(form, 'action')) {
                const action = readAction(row);
                if (NEEDS_FOLDER.includes(action.kind) && !(action.destination_folder_id || action.label)) {
                    wrong.push(rowError(row, row.querySelector('[name=destination_folder_id]'), t('set_err_folder')));
                }
                // The server refuses every past time, also a stored one.
                if (action.kind === 'snooze' && !(new Date(action.snooze_until || 0).getTime() > Date.now())) {
                    wrong.push(rowError(row, row.querySelector('[name=snooze_until]'), t('snooze_future_required')));
                }
            }
            wrong[0]?.focus();
            return !wrong.length;
        }

        function failed(message) {
            const note = formNode()?.querySelector('.vd-mailer-form-error');
            if (!note) return;
            note.textContent = message;
            note.hidden = !message;
            if (message) note.scrollIntoView({ block: 'nearest' });
        }

        async function save() {
            const form = formNode();
            if (inst.state.readonly || busy || !form || !validate(form)) return;
            busy = true;
            failed('');
            try {
                const record = activeRecordForm();
                const saved = await inst.api.saveRule(record);
                kit.watchForm(null);
                setStatus(inst, t('saved'));
                await kit.refreshRecords(saved?.id || record.id);
            } catch (error) {
                failed(t(error?.body?.error === 'conflict' ? 'set_err_changed' : 'set_err_save'));
            } finally { busy = false; }
        }

        /* ---- preview and apply --------------------------------------------- */

        const ruleReviewSignature = rule => JSON.stringify(rule);

        // The selected mails, else the first ones of the list behind the sheet.
        function sourceThreads() {
            const selected = Array.from(inst.selected || []);
            return selected.length ? { ids: selected, selected: true } : { ids: (inst.threads || []).slice(0, PREVIEW_LIMIT).map(thread => thread.id), selected: false };
        }

        async function selectedMessages(threadIDs) {
            const details = await Promise.all(threadIDs.map(threadID => inst.api.thread(threadID)));
            const messages = new Map();
            for (const thread of details) for (const message of thread.messages || []) if (message.id) messages.set(String(message.id), message);
            return messages;
        }

        async function previewRule() {
            const form = formNode();
            if (!form || busy || !validate(form)) return;
            const result = form.querySelector('[data-rule-preview-result]');
            busy = true;
            failed('');
            invalidateRulePreview();
            try {
                const source = sourceThreads();
                if (!source.ids.length) { result.textContent = t('select_messages_for_rule'); return; }
                result.textContent = t('loading');
                const messages = await selectedMessages(source.ids);
                const messageIds = [...messages.keys()].slice(0, 500);
                if (!messageIds.length) { result.textContent = t('select_messages_for_rule'); return; }
                const rule = activeRecordForm();
                const preview = await inst.api.previewRule(rule, messageIds);
                if (formNode() !== form) return;
                if (Number(preview.revision || 0) !== Number(rule.revision || 0)) throw new Error('rule_revision_changed');
                const list = Array.isArray(preview.items) ? preview.items : [];
                const hits = list.filter(item => item.matches).map(item => String(item.message_id));
                const count = Number.isFinite(Number(preview.match_count)) ? Number(preview.match_count) : hits.length;
                matches = new Map(hits.map(id => [id, messages.get(id)]));
                form.dataset.previewRevision = String(preview.revision || 0);
                form.dataset.previewSignature = ruleReviewSignature(rule);
                form.dataset.previewMessages = JSON.stringify(source.ids.slice().sort());
                const shown = [...matches.values()].filter(Boolean).slice(0, 6);
                result.innerHTML = `<p><b>${esc(t('rule_preview_count', { count }))}</b> <span>${esc(source.selected ? t('set_checked_selected', { count: messageIds.length }) : t('set_checked_listed', { count: messageIds.length }))}</span></p>
                    ${shown.length ? `<ul>${shown.map(message => `<li><b>${esc(window.MailerViews.displayName(message.from))}</b><span>${esc(message.subject || t('no_subject'))}</span></li>`).join('')}</ul>` : ''}`;
                const apply = form.querySelector('[data-rule-apply]');
                apply.disabled = !hits.length || inst.state.readonly;
                if (hits.length) apply.querySelector('span').textContent = t('set_apply_count', { count: hits.length });
                result.scrollIntoView({ block: 'nearest' });
            } catch (error) {
                result.textContent = '';
                failed(t('set_err_preview'));
                showError(inst, error);
            } finally { busy = false; }
        }

        async function applyRule() {
            const form = formNode();
            if (!form || busy || inst.state.readonly) return;
            busy = true;
            try {
                const rule = activeRecordForm();
                const source = sourceThreads();
                const ids = [...matches.keys()];
                const revision = Number(form.dataset.previewRevision);
                if (!ids.length || !Number.isInteger(revision) || revision !== Number(rule.revision || 0) || form.dataset.previewSignature !== ruleReviewSignature(rule) || form.dataset.previewMessages !== JSON.stringify(source.ids.slice().sort())) {
                    invalidateRulePreview();
                    form.querySelector('[data-rule-preview-result]').textContent = t('set_preview_again');
                    return;
                }
                // Previews never persist; the previewed rule is saved here, on the explicit apply action.
                const saved = await inst.api.saveRule(rule);
                kit.watchForm(null);
                await inst.api.applyRule(saved.id, ids, Number(saved.revision));
                setStatus(inst, t('rule_applied'));
                await kit.refreshRecords(saved.id);
                await refreshCurrent(inst, true);
            } catch (error) {
                failed(t('set_err_save'));
                showError(inst, error);
            } finally { busy = false; }
        }

        /* ---- events -------------------------------------------------------- */

        function ruleMenu(control) {
            const id = control.dataset.rule;
            inst.layer.menu(control, [
                { id: 'edit', label: t('edit'), mailerIcon: 'compose', icon: 'compose', action: () => edit(items().find(rule => rule.id === id)) },
                { id: 'delete', label: t('delete'), mailerIcon: 'trash', icon: 'trash', danger: true, disabled: kit.readonly(), hook: `data-delete-record="${esc(id)}"`, action: () => kit.deleteRecord(id) }
            ], { label: control.getAttribute('aria-label') });
        }

        function click(event) {
            const hit = selector => event.target.closest(selector);
            let node;
            if (hit('[data-create-record]')) { edit(null); return true; }
            if ((node = hit('[data-edit-record]'))) { edit(items().find(rule => String(rule.id) === node.dataset.editRecord)); return true; }
            if ((node = hit('[data-do="rule-more"]'))) { ruleMenu(node); return true; }
            if (hit('[data-rule-preview]')) { previewRule(); return true; }
            if (hit('[data-rule-apply]')) { applyRule(); return true; }
            const form = hit('[data-record-form]');
            if (!form) return false;
            if ((node = hit('[data-do="add-condition"], [data-do="add-action"]'))) {
                const kind = node.dataset.do === 'add-condition' ? 'condition' : 'action';
                const row = addRow(form, kind, kind === 'condition' ? { field: '', operator: '', value: '' } : { kind: '' });
                syncRows(form);
                invalidateRulePreview();
                paintSentence(form);
                row.querySelector('select').focus();
                return true;
            }
            if ((node = hit('[data-do="remove-row"]'))) {
                const row = node.closest('.vd-mailer-rule-row');
                const next = row.previousElementSibling || row.nextElementSibling;
                row.remove();
                syncRows(form);
                invalidateRulePreview();
                paintSentence(form);
                next?.querySelector('select')?.focus();
                return true;
            }
            return false;
        }

        return { paint, edit, save, toggle, preview: previewRule, apply: applyRule, record: activeRecordForm, sentence, click, change, input };
    }

    window.MailerSettingsRules = { create };
})();
