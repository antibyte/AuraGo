/* AuraSaga app: desktop entry, sessions per window and debug snapshot. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};
    const sessions = Object.create(null);

    function own(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function dispose(windowId) {
        const key = String(windowId);
        if (!own(sessions, key)) return;
        const session = sessions[key];
        delete sessions[key];
        session.disposed = true;
        session.flow.dispose();
        session.audio.dispose();
        session.controller.abort();
        if (session.root.parentNode) session.root.parentNode.removeChild(session.root);
    }

    // One session per window: the store, the settings and the audio belong to the window, not to the story.
    function render(host, windowId, shell) {
        const kit = SG.kit;
        const key = String(windowId);
        dispose(key);
        kit.clear(host);
        const rootEl = kit.el('div', 'sg-app');
        kit.attr(rootEl, 'data-sg-screen', 'boot');
        host.appendChild(rootEl);
        const controller = new AbortController();
        const store = SG.save.open();
        const session = {
            windowId: key, shell: shell, root: rootEl, signal: controller.signal, controller: controller, store: store,
            settings: SG.save.readSettings(store), progress: SG.save.readProgress(store), uiLocale: SG.i18n.pickLocale(shell),
            T: null, chrome: {}, audio: null, stage: null, flow: null, disposed: false, pack: null, look: null, saveStatus: 'none'
        };
        session.audio = SG.audio.create(session);
        session.flow = SG.flow.create(session);
        sessions[key] = session;
        if (shell && typeof shell.setWindowBeforeClose === 'function') {
            shell.setWindowBeforeClose(key, function () {
                session.flow.flushAutosave();
                return true;
            });
        }
        session.flow.boot();
    }

    // The snapshot of one window (the only or the last one when no id is given).
    function snapshot(windowId) {
        const ids = Object.keys(sessions);
        const key = windowId === undefined ? ids[ids.length - 1] : String(windowId);
        return key !== undefined && own(sessions, key) ? sessions[key].flow.snapshot() : null;
    }

    root.AuraSagaApp = { render: render, dispose: dispose, debug: { snapshot: snapshot } };
})(typeof window !== 'undefined' ? window : globalThis);
