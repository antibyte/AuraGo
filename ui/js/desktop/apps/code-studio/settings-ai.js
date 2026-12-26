    // What the settings say about the AI: the language models, what Aura does by herself, and what she gets to see. The models
    // come from the providers of AuraGo; their keys are kept there and are neither shown nor asked for here.
    // Aura has the model of the chat of the desktop ("agent.provider" of the desktop settings), because she is the same
    // assistant everywhere. The models for suggestions and for the editor are settings of this browser; empty means the same.

    const AURA_PROVIDER_SETTING = 'agent.provider';
    const AURA_PROVIDER_PAGE = '/config#providers';
    const AI_SAVE_CHOICES = ['ask', 'always', 'never'];

    // aiSuggestModel and aiEditModel hold the id of a provider or null.
    function normalizeAISettings(value) {
        const provider = id => (typeof id === 'string' && id ? id : null);
        return {
            aiSuggestions: value.aiSuggestions === true,
            aiSuggestModel: provider(value.aiSuggestModel),
            aiEditModel: provider(value.aiEditModel),
            aiSelectionBar: value.aiSelectionBar !== false,
            aiSaveBeforeTurn: AI_SAVE_CHOICES.includes(value.aiSaveBeforeTurn) ? value.aiSaveBeforeTurn : 'ask'
        };
    }

    // Why it cannot work now: { text, action } or null, action as in ai-model.js. feature: 'agent' for a task, 'ask' for a
    // question, or a route of ai-api.js; only a task needs the right to use the desktop. An older server does not tell about
    // its model; then only the desktop counts. The budget is that of the routes: whether the chat still has one, the server says.
    function auraOutageOf(feature) {
        if (!canWrite()) return { text: tr('codeStudio.auraReadOnly', 'The desktop is read-only. Aura is off here.'), action: 'desktop-settings' };
        const ai = state.containerInfo && state.containerInfo.ai;
        if (!ai) return null;
        if (feature === 'agent' && ai.agent_enabled === false) return { text: tr('codeStudio.auraOff', 'The assistant of the desktop is switched off in the settings of AuraGo.'), action: 'desktop-settings' };
        if (ai.budget_blocked === true && AI_ROUTES[feature]) return { text: tr('codeStudio.auraBudget', 'The budget for language models is used up.'), action: 'budget' };
        return ai.available === false ? { text: tr('codeStudio.auraNoModel', 'AuraGo has no language model yet. Add one to the providers in its settings.'), action: 'provider' } : null;
    }

    function auraOutage() { return (auraOutageOf('agent') || { text: '' }).text; }

    /* ---- The providers ---- */

    // What this window knows of them, from last time until it is read again. value is the provider of Aura.
    function auraProviders() {
        return state.auraModel || (state.auraModel = { providers: null, value: '', trouble: '', saving: false });
    }

    async function loadAuraProviders() {
        const target = state;
        const model = auraProviders();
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
        if (isLiveInstance(target)) runWithInstance(target, () => emit('ai', { kind: 'providers' }));
    }

    function auraProviderText(provider) {
        const name = provider.name || provider.id;
        return provider.model && provider.model !== name ? `${name} (${provider.model})` : name;
    }

    // One field for a provider. value() is the id that is chosen, standard what the empty choice is called, outage() why it
    // cannot be changed, busy() whether a change is on its way.
    function providerSelect({ id, label, standard, value, change, outage = () => '', busy = () => false }) {
        let select, hadFocus = false;
        return {
            id, label, isStandard: () => !value() || select.disabled, standardText: () => standard, reset: () => change(''),
            control() {
                select = document.createElement('select');
                select.className = 'cs-field';
                select.dataset.setting = id;
                setAttribute(select, 'aria-label', label);
                select.addEventListener('change', bind(() => change(select.value)));
                return select;
            },
            update() {
                const { providers, trouble } = auraProviders();
                const chosen = value();
                const list = [{ id: '', text: providers ? standard : trouble || tr('codeStudio.loading', 'Loading\u2026') }, ...(providers || []).map(provider => ({ id: provider.id, text: auraProviderText(provider) }))];
                // A provider that was deleted is still what is stored.
                if (providers && chosen && !list.some(option => option.id === chosen)) list.push({ id: chosen, text: tr('codeStudio.settingsAuraGone', '{{name}} (no longer there)', { name: chosen }) });
                const drawn = JSON.stringify(list);
                if (select.dataset.drawn !== drawn) {
                    select.dataset.drawn = drawn;
                    select.replaceChildren(...list.map(option => new Option(option.text, option.id)));
                }
                select.value = providers ? chosen : '';
                const reason = trouble || outage();
                // A field that cannot be used loses the keyboard. After saving it gets it back.
                if (busy() && document.activeElement === select) hadFocus = true;
                select.disabled = !providers || !!reason || busy();
                if (hadFocus && !select.disabled) {
                    hadFocus = false;
                    if (document.activeElement === document.body) select.focus({ preventScroll: true });
                }
                setAttribute(select, 'title', reason || null);
            }
        };
    }

    async function saveAuraProvider(id) {
        const target = state;
        const model = auraProviders();
        const before = model.value;
        const draw = () => { if (isLiveInstance(target)) runWithInstance(target, refreshSettingsPage); };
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
    }

    on('ai', ({ kind }) => { if (kind === 'providers') refreshSettingsPage(); });

    /* ---- The rows ---- */

    function aiSettingRows() {
        const localModel = key => ({ value: () => editorSettings()[key] || '', change: id => updateEditorSettings({ [key]: id || null }) });
        const likeAura = tr('codeStudio.settingsLikeAura', 'Same as Aura');
        const aura = providerSelect({
            id: 'auraModel', label: tr('codeStudio.settingsAuraModel', 'Language model of Aura'), standard: tr('codeStudio.settingsAuraStandard', 'Same as the main chat'),
            value: () => auraProviders().value, change: saveAuraProvider,
            outage: () => (canWrite() ? '' : tr('codeStudio.readOnlyReason', 'The desktop is read-only.')), busy: () => auraProviders().saving
        });
        loadAuraProviders();
        return [
            Object.assign(aura, {
                shared: true, words: ['LLM', 'AI', 'KI', 'provider', 'model'],
                hint: tr('codeStudio.settingsAuraModelHint', 'It applies to the assistant on the whole desktop. The list comes from the providers of AuraGo.')
            }),
            settingRow('aiSaveBeforeTurn', {
                label: tr('codeStudio.settingsAISave', 'Save before Aura starts'), words: ['save', 'unsaved', 'agent', 'speichern', 'ungespeichert'],
                hint: tr('codeStudio.settingsAISaveHint', 'She works with the files on disk and does not see what you have not saved yet.')
            }, choiceSetting([
                { value: 'ask', label: tr('codeStudio.settingsAISaveAsk', 'Ask') }, { value: 'always', label: tr('codeStudio.settingsAISaveAlways', 'Always') },
                { value: 'never', label: tr('codeStudio.settingsAISaveNever', 'Never') }])),
            Object.assign(providerSelect({ id: 'aiEditModel', label: tr('codeStudio.settingsAIEditModel', 'Language model in the editor'), standard: likeAura, ...localModel('aiEditModel') }), {
                words: ['LLM', 'AI', 'KI', 'provider', 'model', 'inline edit', 'commit message', 'review', 'bearbeiten'],
                hint: tr('codeStudio.settingsAIEditModelHint', 'For changes to the selected code, commit messages, reviews and pull requests.')
            }),
            settingRow('aiSelectionBar', {
                label: tr('codeStudio.settingsAIBar', 'Bar at the selection'), words: ['selection', 'toolbar', 'explain', 'fix', 'auswahl', 'leiste', 'erklären', 'beheben'],
                hint: tr('codeStudio.settingsAIBarHint', 'Edit, explain, fix, test and document, right beside the code you have selected.')
            }, switchSetting()),
            settingRow('aiSuggestions', {
                label: tr('codeStudio.settingsAISuggest', 'Suggestions while you type'), words: ['ghost text', 'autocomplete', 'completion', 'copilot', 'vorschläge', 'vervollständigung'],
                hint: tr('codeStudio.settingsAISuggestHint', 'With every pause the code around the cursor goes to the language model. That costs tokens.')
            }, switchSetting()),
            Object.assign(providerSelect({ id: 'aiSuggestModel', label: tr('codeStudio.settingsAISuggestModel', 'Language model for suggestions'), standard: likeAura, ...localModel('aiSuggestModel') }), {
                words: ['LLM', 'AI', 'KI', 'provider', 'model', 'ghost text', 'autocomplete', 'vorschläge'],
                hint: tr('codeStudio.settingsAISuggestModelHint', 'A small, fast one fits best. One that thinks before each answer is too slow here.')
            })
        ];
    }

    // The honest part: what keeps a file away from Aura, and what does not.
    function auraSettingsText() {
        const element = document.createElement('div');
        element.className = 'cs-settings-notes';
        element.innerHTML = `<p class="cs-settings-outage" data-cs-tone="warning"></p>
            <a class="cs-btn is-ghost" href="${AURA_PROVIDER_PAGE}" target="_blank" rel="noopener">${csIcon('external', 14)}<span>${esc(tr('codeStudio.settingsProviders', 'Manage the providers in AuraGo'))}</span></a>
            <div class="cs-card"><div class="cs-card-head">${csIcon('eye-off', 15)}<span>${esc(tr('codeStudio.auraSees', 'What Aura gets to see'))}</span></div>
                <ul><li>${esc(tr('codeStudio.auraSeesFile', 'The open file and your selection go along with a message. On the chip above the field you can leave the file out.'))}</li>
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
