    // The network of the local container. Allowing it in the settings is only the first step: a container that runs keeps what it
    // was started with, because taking it away would end the programs in it. So it gets its network when the user lets it be replaced.
    //
    //   networkIsOff()           the container of this window has no network
    //   networkIsAllowed()       and the settings allow it by now
    //   networkWay(goOn)         { id, label, icon, run } of the step that comes next. goOn: what the user wanted the network for;
    //                            it follows once the network is there
    //   networkNote()            a sentence about it, '' when the settings do not allow it

    const CODE_NETWORK_SETTING = 'virtual_desktop.code_studio.allow_network';
    const containerNetwork = { asked: false, looks: false, wish: null }; // One for all windows, because there is one local workspace.

    function networkIsOff() { return !workspaceIsRemote() && !!state.containerInfo && state.containerInfo.network === 'none'; }

    function networkIsAllowed() { return networkIsOff() && state.containerInfo.start_needed === 'network'; }

    function networkNote() { return networkIsAllowed() ? tr('codeStudio.networkNotYet', 'Network access is allowed now. The container gets it when it is replaced.') : ''; }

    function networkWay(goOn = () => {}) {
        if (networkIsAllowed()) return { id: 'replace', label: tr('codeStudio.containerReplaceAsk', 'Replace…'), icon: 'container', run: () => { takeNetwork(goOn); } };
        return {
            id: 'settings', label: tr('codeStudio.missingSettings', 'Open settings'), icon: 'external', run: () => {
                openConfigPage('virtual_desktop', CODE_NETWORK_SETTING);
                containerNetwork.wish = { ask: requestsOf(), goOn };
            }
        };
    }

    // Whoever comes back to the page may have been in the settings, from here or by a way of their own.
    function watchNetwork() {
        const instance = state;
        const look = bindInstance(instance, lookForNetwork);
        window.addEventListener('focus', look);
        document.addEventListener('visibilitychange', look);
        registerDisposer(() => {
            window.removeEventListener('focus', look);
            document.removeEventListener('visibilitychange', look);
            if (containerNetwork.wish && containerNetwork.wish.ask.window === instance) containerNetwork.wish = null;
        });
    }

    // Only whoever was sent to the settings from here is asked at once. As long as nothing has changed there, the next return looks again.
    async function lookForNetwork() {
        const box = containerNetwork;
        if (box.looks || document.hidden || !(networkIsOff() || box.wish)) return;
        box.looks = true;
        await readContainerStatus().catch(() => {});
        box.looks = false;
        const { wish } = box;
        if (wish && !wish.ask.here()) box.wish = null;
        else if (wish) runWithInstance(wish.ask.window, () => {
            if (networkIsOff() && !networkIsAllowed()) return;
            box.wish = null;
            if (networkIsAllowed()) takeNetwork(wish.goOn);
            else wish.goOn();
        });
    }

    // Until the user agrees and the server has begun, the container is as good as before, so nothing here says that it is away.
    async function takeNetwork(goOn) {
        const instance = state;
        const ask = requestsOf(instance);
        if (containerNetwork.asked || containerStart.promise || !canWrite()) return;
        containerNetwork.asked = true;
        try {
            if (!await askReplaceQuestion(networkNote())) return;
            const answer = await sendRequest('/api/code-studio/start', { method: 'POST', body: JSON.stringify({ replace: true }) }, WS_MODEL.LOCAL_ID);
            await startContainer({ again: true, job: answer && answer.start }).then(() => {
                if (ask.here()) runWithInstance(instance, goOn);
            }, () => {}); // The window says it.
        } catch (err) {
            if (!ask.here()) return;
            runWithInstance(instance, () => {
                const code = GIT_MODEL.errorCode(err);
                showNotice({ text: tr('codeStudio.containerReplaceNeeded', 'The container has to be replaced'), detail: code === 'desktop_scope_required' ? tr('codeStudio.containerAskAdmin', 'Only an administrator of AuraGo may do that.') : errorText(err), tone: 'warning', stays: true });
            });
        } finally {
            containerNetwork.asked = false;
        }
    }
