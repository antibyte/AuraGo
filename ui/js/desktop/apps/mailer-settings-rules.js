(function () {
    'use strict';

    function create(inst, deps) {
        const { esc, t, showError, setStatus, refreshCurrent, localDateTime } = deps;
        function editRule(inst, item) {
            const content = inst.host.querySelector('[data-settings-content]');
                const condition = item.conditions?.[0] || { field: 'subject', operator: 'contains', value: '' };
                const action = item.actions?.[0] || { kind: 'mark_read', destination_folder_id: '' };
                const selectedFolder = inst.folders.find(folder => String(folder.id) === String(action.destination_folder_id || '') || (action.label && String(folder.provider_id) === String(action.label)));
                content.innerHTML = `<form class="vd-mailer-record-form" data-record-form><h3>${esc(t(inst.ctx, 'rule_editor'))}</h3><label><span>${esc(t(inst.ctx, 'rule_name'))}</span><input name="name" value="${esc(item.name)}" required maxlength="120"></label><label><span>${esc(t(inst.ctx, 'account'))}</span><select name="account_id"><option value="">${esc(t(inst.ctx, 'all_accounts'))}</option>${inst.state.accounts.map(account => `<option value="${esc(account.id)}" ${item.account_id === account.id ? 'selected' : ''}>${esc(account.name || account.address)}</option>`).join('')}</select></label><fieldset><legend>${esc(t(inst.ctx, 'when_message'))}</legend><div class="vd-mailer-form-grid"><select name="field"><option value="from">${esc(t(inst.ctx, 'from'))}</option><option value="to">${esc(t(inst.ctx, 'to'))}</option><option value="subject" selected>${esc(t(inst.ctx, 'subject'))}</option><option value="body">${esc(t(inst.ctx, 'message_body'))}</option><option value="has_attachments">${esc(t(inst.ctx, 'has_attachments'))}</option></select><select name="operator"><option value="contains">${esc(t(inst.ctx, 'contains'))}</option><option value="equals">${esc(t(inst.ctx, 'equals'))}</option><option value="starts_with">${esc(t(inst.ctx, 'starts_with'))}</option></select><input data-condition-text name="condition_value" value="${esc(condition.value)}" required><select data-condition-boolean name="condition_boolean"><option value="true">${esc(t(inst.ctx, 'yes'))}</option><option value="false">${esc(t(inst.ctx, 'no'))}</option></select></div></fieldset><fieldset><legend>${esc(t(inst.ctx, 'then_action'))}</legend><div class="vd-mailer-form-grid"><select name="action"><option value="mark_read">${esc(t(inst.ctx, 'mark_read'))}</option><option value="mark_unread">${esc(t(inst.ctx, 'mark_unread'))}</option><option value="star">${esc(t(inst.ctx, 'star'))}</option><option value="unstar">${esc(t(inst.ctx, 'unstar'))}</option><option value="move">${esc(t(inst.ctx, 'move'))}</option><option value="archive">${esc(t(inst.ctx, 'archive'))}</option><option value="trash">${esc(t(inst.ctx, 'trash'))}</option><option value="label_add">${esc(t(inst.ctx, 'add_label'))}</option><option value="label_remove">${esc(t(inst.ctx, 'remove_label'))}</option><option value="snooze">${esc(t(inst.ctx, 'snooze'))}</option></select><select name="destination_folder_id"><option value="">${esc(t(inst.ctx, 'choose_folder'))}</option>${inst.folders.map(folder => `<option value="${esc(folder.id)}" data-folder-kind="${esc(folder.kind)}" data-provider-id="${esc(folder.provider_id || '')}" data-account-id="${esc(folder.account_id || '')}" ${selectedFolder?.id === folder.id ? 'selected' : ''}>${esc(folder.name)}</option>`).join('')}</select></div><label class="vd-mailer-rule-snooze" data-rule-snooze ${action.kind === 'snooze' ? '' : 'hidden'}><span>${esc(t(inst.ctx, 'snooze_until'))}</span><input name="snooze_until" type="datetime-local" value="${action.snooze_until ? localDateTime(new Date(action.snooze_until)) : ''}"></label></fieldset><div class="vd-mailer-form-actions"><button type="button" class="vd-mailer-button" data-cancel-account-form>${esc(t(inst.ctx, 'cancel'))}</button><button type="button" class="vd-mailer-button" data-rule-preview>${esc(t(inst.ctx, 'preview_rule'))}</button><button type="button" class="vd-mailer-button" data-rule-apply disabled>${esc(t(inst.ctx, 'apply_to_selection'))}</button><button type="button" class="vd-mailer-button vd-mailer-primary" data-save-record>${esc(t(inst.ctx, 'save'))}</button></div><div data-rule-preview-result role="status" aria-live="polite"></div></form>`;
                content.querySelector('[name=field]').value = condition.field || 'subject';
                const syncConditionField = () => {
                    const hasAttachments = content.querySelector('[name=field]').value === 'has_attachments';
                    content.querySelector('[data-condition-text]').hidden = hasAttachments;
                    content.querySelector('[data-condition-text]').required = !hasAttachments;
                    content.querySelector('[data-condition-boolean]').hidden = !hasAttachments;
                    const operator = content.querySelector('[name=operator]');
                    for (const option of operator.options) option.disabled = hasAttachments && option.value !== 'equals';
                    if (hasAttachments) operator.value = 'equals';
                };
                syncConditionField(); content.querySelector('[name=field]').addEventListener('change', syncConditionField);
                content.querySelector('[data-condition-boolean]').value = String(condition.value ?? true);
                content.querySelector('[name=operator]').value = condition.operator || 'contains';
                content.querySelector('[name=action]').value = action.kind;
                const syncRuleAction = () => {
                    const actionKind = content.querySelector('[name=action]').value;
                    content.querySelector('[data-rule-snooze]').hidden = actionKind !== 'snooze';
                    const destination = content.querySelector('[name=destination_folder_id]');
                    const needsFolder = ['move', 'label_add', 'label_remove'].includes(actionKind);
                    const accountID = content.querySelector('[name=account_id]').value;
                    destination.hidden = !needsFolder;
                    destination.disabled = needsFolder && !accountID;
                    destination.title = needsFolder && !accountID ? t(inst.ctx, 'select_account') : '';
                    for (const option of destination.options) {
                        if (!option.value) continue;
                        option.hidden = (['label_add', 'label_remove'].includes(actionKind) && option.dataset.folderKind !== 'label') || (!!accountID && option.dataset.accountId !== accountID);
                    }
                    if (destination.selectedOptions[0]?.hidden) destination.value = '';
                };
                content.querySelector('[name=action]').addEventListener('change', syncRuleAction);
                content.querySelector('[name=account_id]').addEventListener('change', syncRuleAction);
                content.querySelector('[name=destination_folder_id]').addEventListener('change', () => {
                    const selected = content.querySelector('[name=destination_folder_id]').selectedOptions[0];
                    const account = content.querySelector('[name=account_id]');
                    if (selected?.dataset.accountId && !account.value) account.value = selected.dataset.accountId;
                    syncRuleAction();
                });
                content.querySelector('[data-record-form]').addEventListener('input', invalidateRulePreview);
                content.querySelector('[data-record-form]').addEventListener('change', invalidateRulePreview);
                syncRuleAction();
                if (inst.state.readonly) content.querySelectorAll('input,select,textarea,button:not([data-cancel-account-form])').forEach(control => control.disabled = true);
        }

        function activeRecordForm(inst) {
            const form = inst.host.querySelector('[data-record-form]');
            if (!form) return null;
            const data = new FormData(form);
            const editing = inst.records.editing || {};
                const kind = String(data.get('action') || '');
                const folder = inst.folders.find(item => String(item.id) === String(data.get('destination_folder_id') || ''));
                const action = { kind };
                if (kind === 'move') action.destination_folder_id = folder?.id || '';
                if (kind === 'label_add' || kind === 'label_remove') action.label = folder?.provider_id || folder?.id || '';
                if (kind === 'snooze' && data.get('snooze_until')) action.snooze_until = new Date(data.get('snooze_until')).toISOString();
                return Object.assign({}, editing, {
                    name: data.get('name'), account_id: data.get('account_id'),
                    conditions: [{ field: data.get('field'), operator: data.get('operator'), value: data.get('field') === 'has_attachments' ? String(data.get('condition_boolean') === 'true') : data.get('condition_value') }],
                    actions: [action]
                });
        }

        function toggleRule(inst, ruleId, enabled) {
            if (inst.state.readonly) return;
            const rule = inst.records.items.find(item => item.id === ruleId);
            if (!rule) return;
            inst.api.saveRule(Object.assign({}, rule, { enabled })).then(() => deps.repaint()).catch(error => showError(inst, error));
        }

        function ruleReviewSignature(rule) {
            const condition = (rule.conditions || [])[0] || {};
            const action = (rule.actions || [])[0] || {};
            const snooze = action.kind === 'snooze' && action.snooze_until ? new Date(action.snooze_until).toISOString() : '';
            return JSON.stringify({
                id: rule.id || '', revision: Number(rule.revision || 0), account_id: rule.account_id || '', name: rule.name || '',
                condition: { field: condition.field || '', operator: condition.operator || '', value: String(condition.value ?? '') },
                action: { kind: action.kind || '', destination_folder_id: action.kind === 'move' ? action.destination_folder_id || '' : '', label: ['label_add', 'label_remove'].includes(action.kind) ? action.label || '' : '', snooze_until: snooze }
            });
        }

        function invalidateRulePreview(event) {
            const form = event.currentTarget;
            delete form.dataset.previewRevision;
            delete form.dataset.previewSignature;
            delete form.dataset.previewMessages;
            const apply = form.querySelector('[data-rule-apply]');
            if (apply) apply.disabled = true;
        }

        async function selectedMessageIDs(inst, threadIDs) {
            const details = await Promise.all(threadIDs.map(threadID => inst.api.thread(threadID)));
            return Array.from(new Set(details.flatMap(thread => (thread.messages || []).map(message => String(message.id)).filter(Boolean))));
        }

        async function previewRule(inst) {
            const form = inst.host.querySelector('[data-record-form]');
            try {
                const selectedThreads = Array.from(inst.selected);
                const messageIds = await selectedMessageIDs(inst, selectedThreads);
                if (!messageIds.length) { form.querySelector('[data-rule-preview-result]').textContent = t(inst.ctx, 'select_messages_for_rule'); return; }
                const rule = activeRecordForm(inst);
                const preview = await inst.api.previewRule(rule, messageIds);
                if (Number(preview.revision) !== Number(rule.revision || 0)) throw new Error(t(inst.ctx, 'request_failed'));
                const items = Array.isArray(preview.items) ? preview.items : [];
                const count = Number.isFinite(Number(preview.match_count)) ? Number(preview.match_count) : items.filter(item => item.matches).length;
                form.dataset.previewRevision = String(preview.revision);
                form.dataset.previewSignature = ruleReviewSignature(rule);
                form.dataset.previewMessages = JSON.stringify(messageIds.slice().sort());
                form.querySelector('[data-rule-apply]').disabled = false;
                form.querySelector('[data-rule-preview-result]').textContent = t(inst.ctx, 'rule_preview_count', { count });
            } catch (error) { showError(inst, error); }
        }

        async function applyRule(inst) {
            const form = inst.host.querySelector('[data-record-form]');
            const rule = activeRecordForm(inst);
            const threadIDs = Array.from(inst.selected);
            try {
                const ids = await selectedMessageIDs(inst, threadIDs);
                const revision = Number(form?.dataset.previewRevision);
                if (!rule || !ids.length || inst.state.readonly || !Number.isInteger(revision) || revision !== Number(rule.revision || 0) || form.dataset.previewSignature !== ruleReviewSignature(rule) || form.dataset.previewMessages !== JSON.stringify(ids.slice().sort())) {
                    if (form) { invalidateRulePreview({ currentTarget: form }); form.querySelector('[data-rule-preview-result]').textContent = t(inst.ctx, 'preview_rule'); }
                    return;
                }
                // Previews never persist; the previewed rule is saved here, on the explicit apply action.
                const saved = await inst.api.saveRule(rule);
                inst.records.editing = saved;
                await inst.api.applyRule(saved.id, ids, Number(saved.revision));
                setStatus(inst, t(inst.ctx, 'rule_applied'));
                await refreshCurrent(inst, true);
            }
            catch (error) { showError(inst, error); }
        }


        return {
            edit: item => editRule(inst, item),
            record: () => activeRecordForm(inst),
            toggle: (ruleId, enabled) => toggleRule(inst, ruleId, enabled),
            preview: () => previewRule(inst),
            apply: () => applyRule(inst)
        };
    }

    window.MailerSettingsRules = { create };
})();
