(function () {
    'use strict';

    function create(inst, deps) {
        const { esc, t, responseItems, accountSettingsRecord, showError, setStatus, reloadState, refreshCurrent, localDateTime } = deps;
        let probeBusy = false, accountParts = null, ruleParts = null;
        // Built on first use: create() must not reach other modules.
        const accounts = () => accountParts || (accountParts = window.MailerSettingsAccounts.create(inst, {
            esc, t, accountSettingsRecord, showError, setStatus, reloadState, reasonText: (_, code) => reasonText(inst, code), probing: () => probeBusy
        }));
        const rules = () => ruleParts || (ruleParts = window.MailerSettingsRules.create(inst, {
            esc, t, showError, setStatus, refreshCurrent, localDateTime, repaint: () => paintSettings(inst)
        }));
        function showSettings(inst) {
            inst.host.querySelector('[data-settings]').hidden = false;
            paintSettings(inst);
        }

        async function paintSettings(inst) {
            const root = inst.host.querySelector('[data-settings]');
            root.hidden = false;
            root.innerHTML = `<header class="vd-mailer-settings-head"><div><p class="vd-mailer-eyebrow">${esc(t(inst.ctx, 'settings'))}</p><h2>${esc(t(inst.ctx, 'manage_mail'))}</h2></div><button type="button" class="vd-mailer-button" data-settings-close aria-label="${esc(t(inst.ctx, 'close'))}">×</button></header>
                <nav class="vd-mailer-settings-tabs" role="tablist">${['accounts', 'templates', 'signatures', 'rules'].map(tab => `<button type="button" role="tab" aria-selected="${inst.settingsTab === tab}" data-setting-tab="${tab}">${esc(t(inst.ctx, tab))}</button>`).join('')}</nav>
                <div class="vd-mailer-settings-content" data-settings-content>${esc(t(inst.ctx, 'loading'))}</div>`;
            const content = root.querySelector('[data-settings-content]');
            try {
                if (inst.settingsTab === 'accounts') { accounts().paint(content); return; }
                if (inst.settingsTab === 'templates' || inst.settingsTab === 'signatures') {
                    const data = await (inst.settingsTab === 'templates' ? inst.api.templates() : inst.api.signatures());
                    if (inst.disposed || root.hidden) return;
                    const items = responseItems(data, inst.settingsTab);
                    inst.records = { kind: inst.settingsTab === 'signatures' ? 'signature' : 'template', items };
                    content.innerHTML = `<div class="vd-mailer-settings-toolbar"><p>${esc(t(inst.ctx, inst.settingsTab + '_hint'))}</p><button type="button" class="vd-mailer-button vd-mailer-primary" data-create-record="${inst.records.kind}" ${inst.state.readonly ? 'disabled' : ''}>${esc(t(inst.ctx, 'new_' + inst.records.kind))}</button></div>${items.map(item => `<article class="vd-mailer-record"><div><b>${esc(item.name)}</b><small>${esc(item.subject || item.account_id || '')}</small></div><div><button type="button" data-edit-record="${esc(item.id)}" ${inst.state.readonly ? 'disabled' : ''}>${esc(t(inst.ctx, 'edit'))}</button><button type="button" data-delete-record="${esc(item.id)}" ${inst.state.readonly ? 'disabled' : ''}>${esc(t(inst.ctx, 'delete'))}</button></div></article>`).join('') || `<p class="vd-mailer-empty-copy">${esc(t(inst.ctx, 'no_records'))}</p>`}`;
                    return;
                }
                const data = await inst.api.rules();
                if (inst.disposed || root.hidden) return;
                const items = responseItems(data, 'rules');
                inst.records = { kind: 'rule', items };
                content.innerHTML = `<div class="vd-mailer-settings-toolbar"><p>${esc(t(inst.ctx, 'rules_hint'))}</p><button type="button" class="vd-mailer-button vd-mailer-primary" data-create-record="rule" ${inst.state.readonly ? 'disabled' : ''}>${esc(t(inst.ctx, 'new_rule'))}</button></div>${items.map(rule => `<article class="vd-mailer-record"><div><b>${esc(rule.name)}</b><small>${esc(t(inst.ctx, rule.enabled ? 'rule_enabled' : 'rule_disabled'))}</small></div><div><label class="vd-mailer-inline-check"><input type="checkbox" data-rule-enabled="${esc(rule.id)}" ${rule.enabled ? 'checked' : ''} ${inst.state.readonly ? 'disabled' : ''}><span>${esc(t(inst.ctx, 'enabled'))}</span></label><button type="button" data-edit-record="${esc(rule.id)}" ${inst.state.readonly ? 'disabled' : ''}>${esc(t(inst.ctx, 'edit'))}</button><button type="button" data-delete-record="${esc(rule.id)}" ${inst.state.readonly ? 'disabled' : ''}>${esc(t(inst.ctx, 'delete'))}</button></div></article>`).join('') || `<p class="vd-mailer-empty-copy">${esc(t(inst.ctx, 'no_records'))}</p>`}`;
            } catch (error) { content.innerHTML = `<p class="vd-mailer-inline-error">${esc(t(inst.ctx, 'load_failed'))}</p>`; }
        }

        function reasonText(inst, code) {
            if (!code) return '';
            const keys = {
                account_disabled: 'reason_account_disabled', integration_disabled: 'reason_integration_disabled', disabled: 'reason_account_disabled',
                desktop_access_required: 'reason_desktop_access_required', mail_read_required: 'reason_mail_read_required',
                network_disabled: 'reason_network_disabled', missing_scope: 'reason_missing_scope', auth_required: 'reason_auth_required',
                permission_denied: 'reason_permission_denied', offline: 'reason_offline', sync_failed: 'reason_sync_failed', storage_full: 'reason_storage_full',
                rule_error: 'reason_rule_error'
            };
            return t(inst.ctx, keys[String(code).toLowerCase()] || 'reason_unknown');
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
            setProbeBusy(inst, true);
            setStatus(inst, t(inst.ctx, direction === 'receive' ? 'testing_receive' : 'testing_send'));
            try {
                const result = await inst.api.testAccount(accountId, direction);
                if (inst.disposed) return;
                const outcome = result[direction] || result.status;
                const errorCode = outcome === 'error' ? result[direction + '_error'] : '';
                const key = errorCode ? 'test_result_error_detail' : 'test_result_' + String(outcome).toLowerCase();
                setStatus(inst, t(inst.ctx, key, { code: String(errorCode || ''), direction: t(inst.ctx, direction === 'receive' ? 'test_receive' : 'test_send') }), outcome === 'error');
            } catch (error) {
                if (inst.disposed) return;
                if (error?.status === 429 && error?.body?.code === 'mail_test_busy') setStatus(inst, t(inst.ctx, 'test_busy'));
                else showError(inst, error);
            } finally { setProbeBusy(inst, false); }
        }

        function editRecord(inst, recordId) {
            const kind = inst.records.kind;
            const item = recordId && typeof recordId === 'object' ? recordId : inst.records.items.find(row => String(row.id) === String(recordId)) || { kind, account_id: inst.accountId, name: '', subject: '', text: '', html: '', conditions: [], actions: [] };
            inst.records.editing = Object.assign({}, item);
            const content = inst.host.querySelector('[data-settings-content]');
            if (kind === 'rule') { rules().edit(item); return; }
            content.innerHTML = `<form class="vd-mailer-record-form" data-record-form><h3>${esc(t(inst.ctx, kind === 'signature' ? 'signature_editor' : 'template_editor'))}</h3><label><span>${esc(t(inst.ctx, 'account'))}</span><select name="account_id"><option value="">${esc(t(inst.ctx, 'all_accounts'))}</option>${inst.state.accounts.map(account => `<option value="${esc(account.id)}" ${item.account_id === account.id ? 'selected' : ''}>${esc(account.name || account.address)}</option>`).join('')}</select></label><label><span>${esc(t(inst.ctx, 'name'))}</span><input name="name" value="${esc(item.name)}" required maxlength="120"></label>${kind === 'template' ? `<label><span>${esc(t(inst.ctx, 'subject'))}</span><input name="subject" value="${esc(item.subject)}" maxlength="998"></label>` : ''}<label><span>${esc(t(inst.ctx, 'message_body'))}</span><textarea name="text" rows="8">${esc(item.text || '')}</textarea></label><div class="vd-mailer-form-actions"><button type="button" class="vd-mailer-button" data-cancel-account-form>${esc(t(inst.ctx, 'cancel'))}</button><button type="button" class="vd-mailer-button vd-mailer-primary" data-save-record>${esc(t(inst.ctx, 'save'))}</button></div></form>`;
        }

        function activeRecordForm(inst) {
            if (inst.records.kind === 'rule') return rules().record();
            const form = inst.host.querySelector('[data-record-form]');
            if (!form) return null;
            const data = new FormData(form);
            const editing = inst.records.editing || {};
            return Object.assign({}, editing, { kind: inst.records.kind, account_id: data.get('account_id'), name: data.get('name'), subject: data.get('subject') || '', text: data.get('text') || '', html: `<p>${esc(data.get('text') || '').replace(/\n/g, '<br>')}</p>` });
        }

        async function saveRecord(inst) {
            if (inst.state.readonly) return;
            try {
                const record = activeRecordForm(inst);
                const result = inst.records.kind === 'rule' ? await inst.api.saveRule(record) : await inst.api.saveTemplate(record);
                setStatus(inst, t(inst.ctx, 'saved'));
                if (inst.records.kind === 'rule') inst.settingsTab = 'rules';
                await paintSettings(inst);
            } catch (error) { showError(inst, error); }
        }

        async function deleteRecord(inst, recordId) {
            if (inst.state.readonly || !await inst.ctx.confirmDialog(t(inst.ctx, 'delete'), t(inst.ctx, 'delete_record_confirm'))) return;
            const record = inst.records.items.find(item => String(item.id) === String(recordId));
            if (!record) return;
            try {
                if (inst.records.kind === 'rule') await inst.api.deleteRule(record);
                else await inst.api.deleteTemplate(record);
                await paintSettings(inst);
            } catch (error) { showError(inst, error); }
        }


        return {
            show: () => showSettings(inst),
            reasonText: code => reasonText(inst, code),
            paint: () => paintSettings(inst),
            connectSource: sourceId => accounts().connect(sourceId),
            createFolder: accountId => accounts().createFolder(accountId),
            disconnectAccount: accountId => accounts().disconnect(accountId),
            testAccount: (accountId, direction) => testAccount(inst, accountId, direction),
            paintAccountForm: type => accounts().paintForm(type),
            saveAccountForm: () => accounts().saveForm(),
            toggleEnabled: enabled => accounts().toggleEnabled(enabled),
            saveRecord: () => saveRecord(inst),
            deleteRecord: recordId => deleteRecord(inst, recordId),
            editRecord: recordId => editRecord(inst, recordId),
            toggleRule: (ruleId, enabled) => rules().toggle(ruleId, enabled),
            previewRule: () => rules().preview(),
            applyRule: () => rules().apply()
        };
    }

    window.MailerSettings = { create };
})();
