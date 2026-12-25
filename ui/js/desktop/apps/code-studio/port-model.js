/* The ports of the programs in a workspace, without asking for them or drawing them.
     localAddress(url) -> { port, path } of an address that means the workspace itself, or null */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioPorts = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    function localAddress(text) {
        let url;
        try { url = new URL(text); } catch (_) { return null; }
        if (!/^https?:$/.test(url.protocol) || !/^(?:localhost|(?:[^.]+\.)*localhost|127(?:\.\d+){3}|0\.0\.0\.0|\[::1?\])$/.test(url.hostname)) return null;
        return { port: Number(url.port) || (url.protocol === 'https:' ? 443 : 80), path: url.pathname + url.search + url.hash };
    }

    return { localAddress };
});
