    // A turn of Aura and a reset never meet: she would find half of the files as they were, and count the others as changed by her.
    // Both can happen in another window, another tab or on another device. Who works is in aura-elsewhere.js; the tabs of this
    // browser tell each other about a reset, and what neither of them can know the server refuses.
    //
    //   beginReset(id)         files of a workspace are being reset from now on; returns the end of it
    //   resetsIn(id)           whether that is so, in any window or tab
    //   resetsOver(id)         resolves when it is not
    //   auraInTheWay()         null | why nothing can be reset now, in words

    const RESETS_NAME = 'aurago.codeStudio.resets';
    const RESET_BEAT_MS = 2000;
    const RESET_LOST_MS = 7000;           // A tab that was closed in the middle of it does not say so.
    const resets = new Map();             // token -> { workspaceId, until: 0 for one of this page }
    let resetChannel = null;
    let resetTokens = 0;

    function resetsIn(workspaceId) { return Array.from(resets.values()).some(reset => reset.workspaceId === workspaceId && (!reset.until || reset.until > Date.now())); }

    function resetsOver(workspaceId) {
        return new Promise(resolve => {
            const look = () => (resetsIn(workspaceId) ? setTimeout(look, 200) : resolve());
            look();
        });
    }

    function tellReset(message) { if (resetChannel) try { resetChannel.postMessage(message); } catch (_) { /* closed with the page */ } }

    function beginReset(workspaceId) {
        const token = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${++resetTokens}`;
        const tell = over => tellReset({ token, workspaceId, over });
        resets.set(token, { workspaceId, until: 0 });
        tell(false);
        const beat = setInterval(tell, RESET_BEAT_MS, false);
        drawAuraWork(workspaceId);
        return () => {
            clearInterval(beat);
            resets.delete(token);
            tell(true);
            drawAuraWork(workspaceId);
        };
    }

    function hearReset({ data }) {
        const { token, workspaceId, over } = data && typeof data === 'object' ? data : {};
        if (typeof token !== 'string' || typeof workspaceId !== 'string') return;
        const known = resets.get(token);
        if (known) clearTimeout(known.timer);
        resets.delete(token);
        const end = () => {
            resets.delete(token);
            drawAuraWork(workspaceId);
        };
        if (!over) resets.set(token, { workspaceId, until: Date.now() + RESET_LOST_MS, timer: setTimeout(end, RESET_LOST_MS + 50) });
        if (!!known === !!over) drawAuraWork(workspaceId);
    }

    on('workspace', () => {
        if (resetChannel || typeof BroadcastChannel !== 'function') return;
        resetChannel = new BroadcastChannel(RESETS_NAME);
        resetChannel.onmessage = hearReset;
    });

    /* ---- What a reset waits for ---- */

    // All cards of this window, for what is around them.
    function drawCheckpoints() { checkpointStore().entries.forEach(entryChanged); }

    // Whichever conversation it is, and whoever has begun it. Two resets at a time would write the same files.
    function auraInTheWay() {
        return auraAtWork(state.workspaceId) ? tr('codeStudio.auraStillWorks', 'Aura is still working.')
            : resetsIn(state.workspaceId) ? tr('codeStudio.resetOthers', 'Other files are being reset.') : null;
    }

    // The server knows of turns that this page has not heard of: refused is what it has answered then.
    const AURA_IN_THE_WAY = ['checkpoint_running', 'agent_working'];

    // Says what is in the way, and how to end it.
    function tellAuraBusy(refused = null) {
        const working = auraAtWork(state.workspaceId);
        if (!working && !refused && resetsIn(state.workspaceId)) {
            flashStatus(auraInTheWay());
            return;
        }
        const stop = () => {
            const now = auraAtWork(state.workspaceId);
            if (now && now.instance) runWithInstance(now.instance, () => stopAura());
            else if (now) stopAuraSession(now.session);
        };
        if (!working && refused) {
            showNotice({ text: tr('codeStudio.resetNothing', 'Nothing was reset'), detail: errorText(refused) });
            return;
        }
        const { instance, session } = working || {};
        const where = session ? tr('codeStudio.resetWaitsPage', 'She works in another tab or on another device. Nothing can be reset until she is done.') : tr('codeStudio.resetWaits', 'Nothing can be reset until she is done.');
        const asked = instance ? instance.aura.running.stopping : session && auraStopState(session) === 'asked';
        showNotice({
            text: tr('codeStudio.auraStillWorks', 'Aura is still working.'), detail: asked ? tr('codeStudio.resetStopping', 'She is being stopped. After that you can reset.') : where,
            actions: working && !asked ? [{ id: 'stop', label: tr('codeStudio.stop', 'Stop'), icon: 'stop', run: stop }] : []
        });
    }

    /* ---- Names ---- */

    // What a file is called where there is little room. Its folder comes along when the name alone could mean another file.
    function checkpointName(path, all = []) {
        const folder = CHECKPOINT_MODEL.folderFor(searchResultLabel(path), all.flatMap(item => [item.path || item, item.from]).filter(Boolean).map(path => searchResultLabel(path)));
        return folder ? `${folder}/${baseName(path)}` : baseName(path);
    }

    function checkpointNames(items, all = items, most = 3) {
        const names = signNames(items.slice(0, most).map(item => checkpointName(item.path || item, all)));
        return items.length > most ? tr('codeStudio.namesAndMore', '{{names}} and {{count}} more', { names, count: formatNumber(items.length - most) }) : names;
    }
