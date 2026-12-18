// Desktop window for a signed installation. Never interpret a workspace file
// as markup or turn a manifest value into a script or iframe URL.
(function () {
    'use strict';

    window.WasBasIDE.playInstalled = function (container, id, { api, esc, t }) {
        const root = document.createElement('section');
        root.className = 'wb-app wb-player';
        const button = key => '<button type="button" class="wb-btn" data-player="' + key + '">' +
            esc(t('wasbas.toolbar.' + key)) + '</button>';
        root.innerHTML = '<div class="wb-stage-bar">' + button('restart') + button('stop') + button('mic') + button('cam') +
            button('fullscreen') + '<span role="status"></span></div><div class="wb-runner-pane"></div>' +
            '<p role="alert" hidden></p>';
        container.replaceChildren(root);
        const control = key => root.querySelector('[data-player="' + key + '"]');
        const status = root.querySelector('[role=status]');
        const notice = root.querySelector('[role=alert]');
        const controller = new AbortController();
        const { signal } = controller;
        let runner, hint;
        function warn(message) {
            clearTimeout(hint);
            notice.hidden = !message;
            notice.textContent = message;
        }
        function play() {
            warn('');
            root.dataset.exit = '';
            runner.run({ profile: 'ide' });
        }
        async function start() {
            control('mic').hidden = control('cam').hidden = true;
            control('stop').disabled = control('restart').disabled = control('fullscreen').disabled = true;
            status.textContent = t('wasbas.run.loading');
            try {
                const { client, revision, root: storage } = await api('/api/wasbas/launch', {
                    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal, body: JSON.stringify({ id })
                });
                if (signal.aborted) return;
                runner = window.WasBasIDE.createRunner({
                    host: root.querySelector('.wb-runner-pane'), api, t, assetRoot: () => storage,
                    installed: { id, revision, client }, micButton: control('mic'), camButton: control('cam'),
                    modelStatus: window.WasBasIDE.createModelStatus(root, root.querySelector('[role=status]'), t),
                    onShortcut: key => key === 'Shift+F5' ? runner.stop() : play(),
                    onStoreError: () => warn(t('wasbas.run.store_failed')),
                    onMicError: () => warn(t('wasbas.run.mic_failed')),
                    onCamError: () => warn(t('wasbas.run.cam_failed')),
                    onAudioBlocked() {
                        if (!notice.hidden) return;
                        warn(t('wasbas.run.audio_blocked'));
                        hint = setTimeout(() => warn(''), 6000);
                    },
                    onStatus(state) {
                        control('stop').disabled = state === 'idle';
                        status.textContent = t('wasbas.run.' + state);
                    },
                    onExit(info) {
                        root.dataset.exit = info.status;
                        const error = info.error || {};
                        const message = info.message || t('wasbas.run.' + info.status, {
                            code: info.exitCode || 0, number: error.number || 0, line: error.line || 0,
                            message: error.message || '', detail: info.detail || ''
                        });
                        if (info.status === 'done' || info.status === 'stopped') status.textContent = message;
                        else warn(message);
                    }
                });
                control('restart').disabled = control('fullscreen').disabled = false;
                control('restart').onclick = play;
                control('stop').onclick = () => runner.stop();
                control('fullscreen').onclick = () => runner.fullscreen();
                play();
            } catch {
                if (signal.aborted) return;
                status.textContent = '';
                warn(t('wasbas.install.launchFailed'));
            }
        }
        start();
        return () => {
            controller.abort();
            clearTimeout(hint);
            runner?.dispose();
        };
    };
})();
