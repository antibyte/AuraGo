    // Files that open in a view instead of the editor: finding out which one, fetching their bytes, and giving everything back
    // when the tab goes. The views are in viewers.js and the parts beside it, the rules in viewer-model.js.
    //
    // A tab with a view is a file tab whose problem is { kind: 'view', view, mime, size, stamp }; 'binary' and 'too-large'
    // have a view too. So it is never saved or searched, and it is restored, split, renamed and closed like every file. The
    // stamp is the version on disk: another one builds the view anew.
    //   tab.asText        the user wants the source of a picture (SVG) in the editor
    //   tab.viewAs        the view somebody chose instead of the usual one, for example the bytes of a picture
    //   tab.viewPlace     zoom and place of a view, also for the next version of the file

    const VIEWER = window.CodeStudioViewerModel;

    /* ---- Which view ---- */

    // The first question of readTabFile(): { problem } or { gone } for a file with a view of its own, null for one that is
    // read as text. The listing of the folder says how large the file is, nothing of it is read.
    async function readViewedFile(target, path, asText) {
        const known = VIEWER.viewOf(path);
        if (!known || asText || (VIEWER.hasSource(path) && opensAsText(target, path))) return null;
        const answer = await runAsyncStep(target, () => apiClient.files(parentPath(path)));
        const entry = answer && Array.isArray(answer.files) && answer.files.find(item => item.path === path);
        // What the listing does not have the server is asked for: it says best why.
        return entry && entry.type === 'file' ? { problem: { kind: 'view', ...known, size: Number(entry.size) || 0, stamp: DOC.fileStamp(entry) } } : null;
    }

    function opensAsText(target, path) {
        const tab = textTabOf(path, target);
        if (tab && !tab.problem) return true; // Its text is on screen already.
        if (tab && tab.asText !== undefined) return tab.asText;
        return target.textWanted === path || editorSettings().svgOpens === 'text';
    }

    // The view of a tab: 'picture', 'audio', 'video', 'pdf', 'bytes' (no text) or 'text' (too long for the editor); '' for a
    // tab with its text, and for one that shows why its file cannot be read.
    function tabView(tab) {
        const { problem } = tab;
        if (!problem) return '';
        const usual = problem.kind === 'view' ? problem.view : { binary: 'bytes', 'too-large': 'text' }[problem.kind] || '';
        return usual && (tab.viewAs || usual);
    }

    // Opens a file in the editor although it has a view, for its source or for a place in it. ready(tab) is called with the text.
    async function openAsText(path, ready) {
        const target = state;
        path = normalizeCodeStudioPath(path);
        if (!VIEWER.hasSource(path)) return openFile(path, true, ready);
        let tab = textTabOf(path);
        if (!tab) {
            target.textWanted = path;
            try { tab = await openFile(path); } finally { target.textWanted = ''; }
            if (tab) tab.asText = true;
        } else {
            if (!tab.asText) {
                tab.asText = true;
                if (tab.problem && !tabIsUnread(tab)) showTabAnew(tab); // A tab with its text keeps it: it may be saved nowhere.
            }
            activateTab(target.openTabs.indexOf(tab));
            if (tabIsUnread(tab)) await readUnreadTab(target, tab);
        }
        if (tab && !tab.problem && ready && isLiveInstance(target) && target.openTabs.includes(tab)) runWithInstance(target, () => { if (activeTab() === tab) ready(tab); });
        return tab;
    }

    // Back from the source to the picture. Text that is saved nowhere has to be saved or given up first, as in closing.js.
    async function openAsPicture(tab) {
        const target = state;
        if (tab.leaving) return;
        tab.leaving = true;
        const ok = await textMayGo(target, () => target.openTabs.filter(item => item === tab)).finally(() => { tab.leaving = false; });
        if (!ok || !isLiveInstance(target) || !target.openTabs.includes(tab) || tab.problem) return;
        runWithInstance(target, () => {
            dropDraft(tab);
            tab.asText = false;
            showTabAnew(tab);
            if (activeTab() !== tab) activateTab(state.openTabs.indexOf(tab));
        });
    }

    // The source of a picture is being changed in a comparison: the tab is the editor of that text from now on. Only its own
    // place on screen is built anew, somebody is typing in the other one.
    function showSourceInPlace(tab, read) {
        const host = tabIsShown(tab) ? tab.hosts.find(element => element.isConnected && !element.closest('.cs-diff')) : null;
        destroyTabView(tab, true);
        tab.asText = true;
        takeReadResult(tab, read);
        tab.revision = (tab.revision || 0) + 1;
        if (host) {
            host.replaceChildren();
            mountTabEditor(host, tab);
        }
        renderTabs();
    }

    // The tab reads its file again, as if it was opened just now.
    function showTabAnew(tab) {
        takeReadResult(tab, { problem: { kind: 'unread' } });
        tab.conflict = tab.saveError = null;
        showReplacedTab(tab);
    }

    /* ---- What belongs to a tab ---- */

    // Something that has to end with the tab, or with the version of the file it shows: a blob URL, a document, a download.
    function keepForTab(tab, release) {
        (tab.releases || (tab.releases = [])).push(release);
    }

    // For destroyTabView(tab, true): the tab closes, or its file is another one now.
    function releaseTab(tab) {
        const releases = tab.releases || [];
        tab.releases = null;
        tab.viewPage = tab.viewTwin = null;
        releases.forEach(release => {
            try { release(); } catch (err) { console.warn('Code Studio: giving back a view failed', err); }
        });
    }

    // The URL of these bytes for as long as the tab shows them.
    function tabBlobURL(tab, blob) {
        const url = URL.createObjectURL(blob);
        keepForTab(tab, () => URL.revokeObjectURL(url));
        return url;
    }

    // The address of a picture for an <img>: { url, release() }. No script of an SVG runs in an <img>, but the browser can open
    // the picture in a tab of its own, by its menu or when somebody drags it there. With a blob: address that tab would belong to
    // AuraGo, and the scripts would run with the login of the user. A data: address belongs to nobody.
    async function pictureAddress(blob) {
        if (blob.type !== 'image/svg+xml') {
            const url = URL.createObjectURL(blob);
            return { url, release: () => URL.revokeObjectURL(url) };
        }
        const url = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
        });
        return { url, release() {} };
    }

    /* ---- Bytes ---- */

    // The answer to a download, with the errors of api(). The route sends the file while it is read, so whoever has enough
    // ends it with the signal, and the rest is never fetched.
    async function downloadAnswer(target, path, signal) {
        const url = workspaceURL('/api/code-studio/download?path=' + encodeURIComponent(path), target);
        const response = await fetch(url, { credentials: 'same-origin', signal });
        if (response.ok) return response;
        const text = await response.text().catch(() => '');
        let body = null;
        try { body = JSON.parse(text); } catch (_) { /* no answer of AuraGo */ }
        throw Object.assign(new Error((body && body.error) || text || response.statusText), { status: response.status, body, code: (body && body.code) || '' });
    }

    // Reads a file, or only its first bytes: { parts, size, complete }. most: how many bytes are wanted, progress(bytes) is
    // called while they come. null when the window shows another workspace by then.
    async function readBytes(target, path, { signal, most = Infinity, progress = () => {} } = {}) {
        const ask = requestsOf(target);
        const stop = new AbortController();
        const quit = () => stop.abort();
        if (signal) signal.addEventListener('abort', quit, { once: true });
        try {
            const response = await ask(() => downloadAnswer(target, path, stop.signal));
            const total = Number(response.headers.get('Content-Length')) || 0;
            const reader = response.body.getReader();
            const parts = [];
            let size = 0;
            for (;;) {
                const { done, value } = await reader.read();
                if (!ask.here()) return null;
                if (done) return { parts, size, total: size, complete: true };
                const room = most - size;
                parts.push(value.length > room ? value.subarray(0, room) : value);
                size += Math.min(value.length, room);
                progress(size);
                if (size >= most) return { parts, size, total: total || size, complete: total === size };
            }
        } catch (err) {
            if (err && err.code === 'workspace_changed') return null;
            throw err;
        } finally {
            quit(); // Ends what is still on its way.
            if (signal) signal.removeEventListener('abort', quit);
        }
    }

    function joinBytes(parts) {
        if (parts.length === 1) return parts[0];
        const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
        let at = 0;
        for (const part of parts) {
            all.set(part, at);
            at += part.length;
        }
        return all;
    }
