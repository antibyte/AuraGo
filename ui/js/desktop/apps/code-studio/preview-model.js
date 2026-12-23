/* Code Studio HTML preview helpers: previewable files, workspace-relative addresses, preview URLs, device sizes,
   reasons of a failed load and the message shape of the sandboxed preview. Pure functions without DOM access.
   The same file runs inside the code-studio bundle (window.CodeStudioPreviewModel) and under node
   (preview-model.test.cjs). */
(function (root, factory) {
    'use strict';
    var api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioPreviewModel = api;
})(typeof window !== 'undefined' ? window : null, function () {
    'use strict';

    var WORKSPACE_ROOT = '/workspace';
    var PREVIEWABLE = { html: true, htm: true, svg: true };
    // A large screen fills the stage from edge to edge, the others stand in it with a rim.
    var VIEWPORTS = {
        mobile: { width: 375, height: 812, minScale: 0.25 },
        tablet: { width: 768, height: 1024, minScale: 0.25 },
        desktop: { width: 1280, height: 800, minScale: 0.15, fill: true }
    };
    var MESSAGE_KINDS = { console: true, error: true, rejection: true, resource: true, location: true, reloaded: true, expired: true };
    var ERROR_KINDS = { console: true, error: true, rejection: true, resource: true };
    var MAX_TEXT = 4000;
    var MAX_ENTRIES = 200;
    var REFRESH_MARGIN_MS = 10 * 60 * 1000;

    function own(map, key) {
        return Object.prototype.hasOwnProperty.call(map, key);
    }

    function extensionOf(path) {
        var name = String(path == null ? '' : path).split('?')[0].split('#')[0].split('/').pop();
        var dot = name.lastIndexOf('.');
        return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
    }

    function isPreviewablePath(path) {
        return own(PREVIEWABLE, extensionOf(path));
    }

    function relativePath(vpath) {
        var value = String(vpath == null ? '' : vpath);
        if (value === WORKSPACE_ROOT) return '';
        if (value.indexOf(WORKSPACE_ROOT + '/') === 0) return value.slice(WORKSPACE_ROOT.length + 1);
        return null;
    }

    function safeDecode(segment) {
        try { return decodeURIComponent(segment); } catch (_) { return null; }
    }

    // An address typed into the preview toolbar or reported by live.js: a workspace-relative path with an optional
    // ?query and #hash. Returns { path, directory, suffix } or null when it is empty, names another origin or scheme,
    // or contains a ".." segment (also percent-encoded).
    function parseAddress(input) {
        var raw = String(input == null ? '' : input).trim();
        if (!raw || raw.indexOf('\\') >= 0 || raw.indexOf('//') === 0 || /^[a-z][a-z0-9+.-]*:/i.test(raw)) return null;
        var cut = raw.search(/[?#]/);
        var pathPart = cut >= 0 ? raw.slice(0, cut) : raw;
        var suffix = cut >= 0 ? raw.slice(cut) : '';
        if (pathPart === WORKSPACE_ROOT || pathPart.indexOf(WORKSPACE_ROOT + '/') === 0) pathPart = pathPart.slice(WORKSPACE_ROOT.length);
        var directory = pathPart === '' || pathPart.charAt(pathPart.length - 1) === '/';
        var parts = [];
        var segments = pathPart.split('/');
        for (var i = 0; i < segments.length; i++) {
            var segment = safeDecode(segments[i]);
            if (segment === null || segment.indexOf('/') >= 0 || segment.indexOf('\\') >= 0 || segment.indexOf('\0') >= 0) return null;
            if (segment === '' || segment === '.') continue;
            if (segment === '..') return null;
            parts.push(segment);
        }
        return { path: WORKSPACE_ROOT + (parts.length ? '/' + parts.join('/') : ''), directory: directory || parts.length === 0, suffix: suffix };
    }

    function addressText(vpath, directory, suffix) {
        var rel = relativePath(vpath) || '';
        return rel + (directory && rel ? '/' : '') + String(suffix || '');
    }

    function encodePath(rel) {
        return rel ? rel.split('/').map(encodeURIComponent).join('/') : '';
    }

    function buildUrl(base, vpath, directory, suffix) {
        var rel = relativePath(vpath) || '';
        return String(base || '') + encodePath(rel) + (directory && rel ? '/' : '') + String(suffix || '');
    }

    function deviceScale(viewport, stageWidth, stageHeight, inset) {
        var size = own(VIEWPORTS, viewport) ? VIEWPORTS[viewport] : null;
        if (!size) return 1;
        if (size.fill) return Math.min(1, Math.max(size.minScale, stageWidth / size.width)) || 1;
        var pad = inset == null ? 24 : inset;
        var scale = Math.min(1, (stageWidth - 2 * pad) / size.width, (stageHeight - 2 * pad) / size.height);
        if (!Number.isFinite(scale)) return 1;
        return Math.max(size.minScale, Math.round(scale * 100) / 100);
    }

    // The size of the page in its own pixels, and how much smaller it is shown. Null: the page is as large as the stage.
    function deviceSize(viewport, stageWidth, stageHeight, inset) {
        var size = own(VIEWPORTS, viewport) ? VIEWPORTS[viewport] : null;
        if (!size) return null;
        var scale = deviceScale(viewport, stageWidth, stageHeight, inset);
        var height = size.fill ? Math.max(1, Math.round(stageHeight / scale)) : size.height;
        return { width: size.width, height: height, scale: scale, fill: !!size.fill };
    }

    // Why a page is not there: from the status of the page (or of the request for its address) and the code of the server.
    function failureKind(status, code) {
        if (status === 401 || status === 403) return 'signed-out';
        if (status === 404) return code === 'workspace_not_found' ? 'workspace' : 'missing';
        if (status === 413) return 'too-large';
        if (/^(ssh_|sftp_|unknown_host_key|host_key_mismatch)/.test(String(code || ''))) return 'disconnected';
        return status ? 'unreadable' : 'offline';
    }

    function normalizeMessage(data) {
        if (!data || typeof data !== 'object' || data.auragoPreview !== 1) return null;
        if (typeof data.kind !== 'string' || !own(MESSAGE_KINDS, data.kind)) return null;
        if (data.text !== undefined && typeof data.text !== 'string') return null;
        return { kind: data.kind, text: (data.text || '').slice(0, MAX_TEXT) };
    }

    function isErrorKind(kind) {
        return own(ERROR_KINDS, String(kind));
    }

    // The same message again, for example from every frame of an animation, only counts up.
    function pushEntry(list, entry, max) {
        var next = Array.isArray(list) ? list.slice() : [];
        var last = next[next.length - 1];
        if (last && last.kind === entry.kind && last.text === entry.text) {
            next[next.length - 1] = Object.assign({}, last, { at: entry.at, count: (last.count || 1) + 1 });
            return next;
        }
        next.push(entry);
        var limit = max || MAX_ENTRIES;
        return next.length > limit ? next.slice(next.length - limit) : next;
    }

    function tokenNeedsRefresh(expiresAt, now) {
        var expires = Date.parse(String(expiresAt || ''));
        return !Number.isFinite(expires) || expires - now < REFRESH_MARGIN_MS;
    }

    return {
        WORKSPACE_ROOT: WORKSPACE_ROOT,
        VIEWPORTS: VIEWPORTS,
        isPreviewablePath: isPreviewablePath,
        relativePath: relativePath,
        parseAddress: parseAddress,
        addressText: addressText,
        buildUrl: buildUrl,
        deviceSize: deviceSize,
        failureKind: failureKind,
        deviceScale: deviceScale,
        normalizeMessage: normalizeMessage,
        isErrorKind: isErrorKind,
        pushEntry: pushEntry,
        tokenNeedsRefresh: tokenNeedsRefresh
    };
});
