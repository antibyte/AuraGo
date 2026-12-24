    // What the settings say about Aura: the language model she works with, and what she gets to see. The models come from the
    // providers of AuraGo; their keys are kept there and are neither shown nor asked for here.
    // The model is the one of the chat of the desktop ("agent.provider" of the desktop settings), because Aura is the same
    // assistant everywhere.

    const AURA_PROVIDER_SETTING = 'agent.provider';
    const AURA_PROVIDER_PAGE = '/config#providers';

    // Why Aura cannot be asked now, or ''. An older server does not tell about its model; then only the desktop counts.
    function auraOutage() {
        if (!canWrite()) return tr('codeStudio.auraReadOnly', 'The desktop is read-only. Aura is off here.');
        const ai = state.containerInfo && state.containerInfo.ai;
        if (!ai) return '';
        if (ai.agent_enabled === false) return tr('codeStudio.auraOff', 'The assistant of the desktop is switched off in the settings of AuraGo.');
        if (ai.budget_blocked === true) return tr('codeStudio.auraBudget', 'The budget for language models is used up.');
        return ai.available === false ? tr('codeStudio.auraNoModel', 'AuraGo has no language model yet. Add one to the providers in its settings.') : '';
    }

    function auraProviderText(provider) {
        const name = provider.name || provider.id;
        return provider.model && provider.model !== name ? `${name} (${provider.model})` : name;
    }

    function auraSettingRows() {
        const label = tr('codeStudio.settingsAuraModel', 'Language model of Aura');
        const model = state.auraModel || (state.auraModel = { providers: null, value: '', trouble: '', saving: false }); // Known from last time until it is read again.
        const standard = tr('codeStudio.settingsAuraStandard', 'Same as the main chat');
        let select;
        const row = {
            id: 'auraModel', label, shared: true, words: ['LLM', 'AI', 'KI', 'provider', 'model'],
            hint: tr('codeStudio.settingsAuraModelHint', 'It applies to the assistant on the whole desktop. The list comes from the providers of AuraGo.'),
            control() {
                select = document.createElement('select');
                select.className = 'cs-field';
                select.dataset.setting = 'auraModel';
                setAttribute(select, 'aria-label', label);
                select.addEventListener('change', bind(() => save(select.value)));
                read();
                return select;
            },
            update() {
                const { providers, value, trouble, saving } = model;
                const list = [{ id: '', text: providers ? standard : trouble || tr('codeStudio.loading', 'Loading\u2026') }, ...(providers || []).map(provider => ({ id: provider.id, text: auraProviderText(provider) }))];
                // A provider that was deleted is still what the desktop has stored.
                if (providers && value && !list.some(option => option.id === value)) list.push({ id: value, text: tr('codeStudio.settingsAuraGone', '{{name}} (no longer there)', { name: value }) });
                const drawn = JSON.stringify(list);
                if (select.dataset.drawn !== drawn) {
                    select.dataset.drawn = drawn;
                    select.replaceChildren(...list.map(option => new Option(option.text, option.id)));
                }
                select.value = value;
                const reason = trouble || (canWrite() ? '' : tr('codeStudio.readOnlyReason', 'The desktop is read-only.'));
                select.disabled = !providers || saving || !!reason;
                setAttribute(select, 'title', reason || null);
            },
            isStandard: () => !model.providers || !model.value || select.disabled, standardText: () => standard, reset: () => save('')
        };
        const target = state;
        const draw = () => { if (isLiveInstance(target)) runWithInstance(target, refreshSettingsPage); };

        async function read() {
            try {
                const [list, desktop] = await Promise.all([api('/api/desktop/integrations/providers'), api('/api/desktop/settings')]);
                const all = Array.isArray(list) ? list : (list && list.providers) || [];
                model.providers = all.filter(provider => provider && provider.id && (!provider.usage || provider.usage === 'general'));
                model.value = String(desktop.settings && desktop.settings[AURA_PROVIDER_SETTING] || '');
                model.trouble = '';
            } catch (err) {
                model.trouble = err.status === 401 || err.status === 403 ? tr('codeStudio.settingsAuraForbidden', 'Only an administrator can change this')
                    : tr('codeStudio.settingsAuraFailed', 'The list could not be loaded');
            }
            draw();
        }

        async function save(id) {
            const before = model.value;
            model.value = id;
            model.saving = true;
            draw();
            try {
                await api('/api/desktop/settings', { method: 'PUT', body: JSON.stringify({ settings: { [AURA_PROVIDER_SETTING]: id } }) });
            } catch (err) {
                model.value = before;
                if (isLiveInstance(target)) runWithInstance(target, () => showOperationError(err));
            }
            model.saving = false;
            draw();
            if (select.isConnected && document.activeElement === document.body) select.focus({ preventScroll: true });
        }
        return [row];
    }

    // The honest part: what keeps a file away from Aura, and what does not.
    function auraSettingsText() {
        const element = document.createElement('div');
        element.className = 'cs-settings-notes';
        element.innerHTML = `<p class="cs-settings-outage" data-cs-tone="warning"></p>
            <a class="cs-btn is-ghost" href="${AURA_PROVIDER_PAGE}" target="_blank" rel="noopener">${csIcon('external', 14)}<span>${esc(tr('codeStudio.settingsProviders', 'Manage the providers in AuraGo'))}</span></a>
            <div class="cs-card"><div class="cs-card-head">${csIcon('eye-off', 15)}<span>${esc(tr('codeStudio.auraSees', 'What Aura gets to see'))}</span></div>
                <ul><li>${esc(tr('codeStudio.auraSeesFile', 'The open file and your selection go along with a message. The chip above the field leaves the file out.'))}</li>
                <li>${esc(tr('codeStudio.auraSeesSecrets', 'Files with credentials, such as .env or private keys, are not given to her by the file tools.'))}</li>
                <li>${esc(tr('codeStudio.auraSeesShell', 'A shell command that she runs can still print them. Keep what she must never see outside of the workspace.'))}</li></ul></div>`;
        return {
            element,
            update(query, whole) {
                const outage = element.firstElementChild;
                setText(outage, auraOutage());
                outage.hidden = !outage.textContent;
                const text = PALETTE_MODEL.fold(element.textContent);
                const hit = whole || !query || PALETTE_MODEL.fold(query).split(/\s+/).every(word => text.includes(word));
                element.hidden = !hit;
                return hit ? 1 : 0;
            }
        };
    }
