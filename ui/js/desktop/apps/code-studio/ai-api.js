    // The way to the AI routes, and what the window knows about them.
    //
    //   aiRequest(kind, body, { signal, repo })   the answer of a route, see AI_ROUTES. Nothing is sent, and the promise is
    //                                             rejected with the code of the server, when the desktop is read-only or the
    //                                             text holds credentials. An abort rejects with an AbortError.
    //   aiState(feature)                          { available, reason, action, provider, model, trouble }: can it work now?
    //   aiErrorInfo(error, feature, ways)         { code, text, action, silent, hard, retryAt }: what to say, what to offer
    //   aiSkippedText(skipped)                    one line about files that did not go along, or ''
    //   beginAIWork({ kind, label, stop, show, quiet })   { done() }: it stands in the status bar and can be stopped there
    //
    // The event "ai" ({ kind: 'work' | 'state' | 'providers' }) says that one of them has another answer now.

    const AI_MODEL = window.CodeStudioAIModel;
    const SENSITIVE_MODEL = window.CodeStudioSensitiveModel;
    // The routes, and whether they work in a repository.
    const AI_ROUTES = {
        'complete': { model: 'aiSuggestModel' }, 'edit': { model: 'aiEditModel' },
        'commit-message': { model: 'aiEditModel', git: true }, 'review': { model: 'aiEditModel', git: true }, 'pull-request': { model: 'aiEditModel', git: true }
    };
    const AI_DEADLINE_MS = 290000; // The server gives up before that.

    /* ---- Requests ---- */

    function aiError(code, status) { return Object.assign(new Error(code), { code, status, body: { code } }); }

    // Text of this file that no model may see.
    function holdsCredentials(path, text) { return SENSITIVE_MODEL.isSensitivePath(path) || SENSITIVE_MODEL.showsPrivateKey(text); }

    // The server refuses the same. Here it costs nothing, and the text never leaves the computer.
    function aiRefusal(kind, body) {
        if (!canWrite()) return aiError('desktop_readonly', 403);
        const texts = kind === 'complete' ? [String(body.prefix || '') + (body.suffix || '')]
            : kind === 'edit' ? [String(body.before || '') + (body.selection || '') + (body.after || ''), body.selection, body.instruction, (body.diagnostics || []).map(({ message }) => message).join('\n')] : [];
        return ['', ...texts].some(text => holdsCredentials(body.path, text)) ? aiError('ai_secret_file', 422) : null;
    }

    async function aiRequest(kind, body, { signal, repo } = {}) {
        const target = state;
        const route = AI_ROUTES[kind];
        if (!route) throw new TypeError(`there is no AI route "${kind}"`);
        const refusal = aiRefusal(kind, body);
        if (refusal) throw refusal;
        const provider = editorSettings()[route.model];
        const sent = { ...body, ...(provider && { provider_id: provider }) };
        if (body.related) sent.related = body.related.filter(({ path, text }) => !holdsCredentials(path, text));
        const place = route.git ? repo === undefined ? target.gitRepository : repo : '';

        const control = new AbortController();
        const stop = () => control.abort();
        let late = false;
        const timer = setTimeout(() => {
            late = true;
            stop();
        }, AI_DEADLINE_MS);
        if (signal && signal.aborted) stop();
        else if (signal) signal.addEventListener('abort', stop, { once: true });
        target.aiRequests.add(stop);
        try {
            const answer = await requestsOf(target)(() => api(`/api/code-studio/ai/${kind}${place ? '?repo=' + encodeURIComponent(place) : ''}`, {
                method: 'POST', body: JSON.stringify(sent), signal: control.signal
            }));
            if (!AI_MODEL.isAnswer(kind, answer)) throw aiError('answer_unreadable', 502);
            noteAITrouble(target, null);
            return answer;
        } catch (err) {
            const error = late ? aiError('ai_timeout', 504) : err;
            noteAITrouble(target, error);
            throw error;
        } finally {
            clearTimeout(timer);
            if (signal) signal.removeEventListener('abort', stop);
            target.aiRequests.delete(stop);
        }
    }

    // Everything belongs to the window and to its workspace: when one of them goes, nothing keeps running and costs money.
    function stopAIRequests(instance) {
        Array.from(instance.aiRequests).forEach(stop => stop());
    }

    on('workspace', (_detail, instance) => {
        stopAIRequests(instance);
        instance.aiTrouble = null;
    });

    /* ---- Can it work? ---- */

    // What made the last request fail and would make the next one fail as well: no provider, no budget, a key that is not
    // accepted. An answer takes it away again, and so does clearAITrouble() behind a button "Try again".
    function noteAITrouble(instance, error) {
        if (!isLiveInstance(instance)) return;
        const trouble = error && AI_MODEL.errorInfo(error).hard ? error : null;
        if (error && !trouble) return;
        if (instance.aiTrouble === trouble) return;
        instance.aiTrouble = trouble;
        runWithInstance(instance, () => emit('ai', { kind: 'state' }));
        // Whether there is a model and a budget is in the status of the server, which the start page and the settings show.
        if (trouble) refreshAIState(instance);
    }

    function clearAITrouble() {
        state.aiTrouble = null;
        emit('ai', { kind: 'state' });
        refreshAIState(state);
    }

    function refreshAIState(instance) {
        readContainerStatus().then(() => {
            if (isLiveInstance(instance)) runWithInstance(instance, () => emit('ai', { kind: 'state' }));
        }, () => {});
    }

    // feature: 'agent', 'ask', or one of AI_ROUTES. The assistant of the desktop can be switched off without them.
    //   reason    why it cannot work, or ''; action the way out of it, or null
    //   provider, model   of the next request. The name is complete once loadAuraProviders() has read the list.
    //   trouble   what the last request failed with, as aiErrorInfo() tells it, or null. It may be over by now.
    function aiState(feature = 'edit') {
        const outage = auraOutageOf(feature);
        const ai = state.containerInfo && state.containerInfo.ai || {};
        const chosen = AI_ROUTES[feature] ? editorSettings()[AI_ROUTES[feature].model] : null;
        const known = chosen && (auraProviders().providers || []).find(provider => provider.id === chosen);
        return {
            available: !outage, reason: outage ? outage.text : '', action: outage ? aiAction(outage.action) : null,
            provider: chosen || ai.provider || '', model: chosen ? (known ? known.model || auraProviderText(known) : chosen) : (AI_ROUTES[feature] ? ai.model : ai.agent_model || ai.model) || '',
            trouble: state.aiTrouble ? aiErrorInfo(state.aiTrouble, '', { again: clearAITrouble }) : null
        };
    }

    /* ---- What went wrong ---- */

    // field: the setting to look at there, as the configuration names it.
    // All in one tab. It goes to the setting without loading again, so what is changed there and not saved yet stays. And each
    // page of AuraGo keeps a connection open, of which a browser allows six where the address begins with http.
    function openConfigPage(section, field = '') {
        const page = window.open(`/config#${section}${field ? '?' + field : ''}`, 'aurago-settings');
        if (page) page.focus();
    }

    // The button for one of the ways in ai-model.js, or null when nobody here can go it. ways: { [id]: run | { label, run } }.
    function aiAction(id, ways = {}) {
        const runOf = way => (way && way.run) || way;
        const settingsAt = field => [tr('codeStudio.aiDesktopSettings', 'Open the settings'), 'external', () => openConfigPage('virtual_desktop', field)];
        const known = {
            'again': [tr('codeStudio.tryAgain', 'Try again'), 'refresh'],
            'resend': [tr('codeStudio.auraAgain', 'Send again'), 'send', runOf(ways.again)],
            'send-anyway': [tr('codeStudio.aiSendAnyway', 'Send anyway'), 'send'],
            'ask': [tr('codeStudio.aiAskInstead', 'Ask in the panel'), 'ask'],
            'sign-in': [tr('codeStudio.signIn', 'Sign in'), 'user', () => openSignInPage()],
            'provider': [tr('codeStudio.aiSetUpProvider', 'Set up a provider'), 'external', () => openConfigPage('providers')],
            'provider-check': [tr('codeStudio.aiCheckProvider', 'Check the provider'), 'external', () => openConfigPage('providers')],
            'budget': [tr('codeStudio.aiSeeBudget', 'See the budget'), 'external', () => openConfigPage('budget')],
            'desktop-settings': settingsAt('virtual_desktop.enabled'),
            'desktop-readonly': settingsAt('virtual_desktop.readonly'),
            'desktop-agent': settingsAt('virtual_desktop.allow_agent_control'),
            'reconnect': workspaceIsRemote() ? [tr('codeStudio.workspaceReconnect', 'Reconnect'), 'refresh', () => workspaceReconnect()]
                : [tr('codeStudio.tryAgain', 'Try again'), 'refresh', runOf(ways.again)],
            'stage-all': [tr('codeStudio.aiStageAll', 'Stage everything'), 'plus'],
            'show-changes': [tr('codeStudio.aiShowChanges', 'Show the changes'), 'git'],
            'choose-base': [tr('codeStudio.aiChooseBase', 'Choose a branch'), 'git'],
            'new-branch': [tr('codeStudio.gitCreateBranchShort', 'Create branch'), 'branch-new', () => runCommand('git-new-branch')],
            'open-file': [tr('codeStudio.gitOpenFile', 'Open file'), 'file']
        }[id];
        if (!known) return null;
        const [label, icon, standard] = known;
        const run = runOf(ways[id]) || standard;
        return run ? { id, icon, label: ways[id] && ways[id].label || label, run } : null;
    }

    // text is a sentence, action fits into the actions of showNotice(). ways: what the caller can do, most of all
    // { again: () => ... }; without it there is no button for that.
    function aiErrorInfo(error, feature = '', ways = {}) {
        const info = AI_MODEL.errorInfo(error, feature);
        const { name, message, status, body, retryAfter } = error || {};
        return { ...info, text: errorText({ name, message, status, body, retryAfter, code: info.code }), action: aiAction(info.action, ways) };
    }

    const AI_SKIP_NAMES = 3;

    // skipped: [{ path, reason, partial }] of an answer.
    function aiSkippedText(skipped) {
        const list = Array.isArray(skipped) ? skipped.filter(item => item && item.path) : [];
        if (!list.length) return '';
        const reason = item => ({
            secret: tr('codeStudio.aiSkipSecret', 'login data'), ignored: tr('codeStudio.aiSkipIgnored', 'ignored by Git'), unchecked: tr('codeStudio.aiSkipUnchecked', 'not checked by Git yet'),
            generated: tr('codeStudio.aiSkipGenerated', 'generated'), binary: tr('codeStudio.aiSkipBinary', 'not text'), conflict: tr('codeStudio.aiSkipConflict', 'in conflict'),
            too_large: item.partial ? tr('codeStudio.aiSkipPartly', 'only the beginning') : tr('codeStudio.aiSkipLarge', 'too large')
        }[item.reason]);
        const names = list.slice(0, AI_SKIP_NAMES).map(item => (reason(item) ? `${signName(baseName(item.path))} (${reason(item)})` : baseName(item.path)));
        const files = signNames(names);
        return list.length > AI_SKIP_NAMES ? tr('codeStudio.aiSkippedMore', 'Not sent along: {{files}} and {{count}} more', { files, count: list.length - AI_SKIP_NAMES })
            : tr('codeStudio.aiSkipped', 'Not sent along: {{files}}', { files });
    }
