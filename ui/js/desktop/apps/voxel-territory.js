(function () {
    'use strict';
    const windows = new Map();
    const assetURL = (path) =>
        window.AuraLazyAssets?.versionedURL(path) || path + '?v=' + encodeURIComponent(window.BUILD_VERSION || 'dev');
    function dispose(id) {
        const owner = windows.get(id);
        windows.delete(id);
        owner?.abort.abort();
        owner?.game?.dispose();
    }
    async function render(host, id, context) {
        dispose(id);
        const owner = { abort: new AbortController() };
        windows.set(id, owner);
        const current = () => windows.get(id) === owner && host.isConnected;
        host.textContent = context.t('voxel_territory.loading');
        try {
            const runtime = await import(assetURL('/js/vendor/voxel-territory/game.esm.js'));
            if (!current()) return;
            owner.game = await runtime.mountGame(host, { ...context, assetURL, signal: owner.abort.signal });
            if (!current()) owner.game?.dispose();
        } catch (error) {
            if (!current()) return;
            owner.abort.abort();
            const btn = document.createElement('button');
            btn.textContent = context.t('voxel_territory.retry');
            btn.onclick = () => render(host, id, context);
            host.replaceChildren(context.t('voxel_territory.error') + ' ', btn);
            console.error('Voxel Territory', error);
        }
    }
    window.VoxelTerritoryApp = { render, dispose, inspect: (id) => windows.get(id)?.game?.inspect() };
})();
