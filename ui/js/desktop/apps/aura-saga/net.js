/* AuraSaga net: every network read: versioned same-origin paths with validated parts, size caps and timeouts. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const BASE = '/3d/aura-saga/v1/';
    const LANG_BASE = '/lang/aura-saga/';
    const LOCALES = Object.freeze(['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh']);
    const VERSION_RE = /^[A-Za-z0-9._-]{1,40}$/;
    const NAME_RE = /^[a-z0-9_-]{1,64}$/;
    const WEBP_RE = /^[a-z0-9_-]{1,64}\.webp$/;
    const SAFE_PATH_RE = /^\/[A-Za-z0-9._\/-]*$/;
    const MAX_IMAGE_SIDE = 4096;
    const DEFAULTS = { maxChars: 1048576, jsonMs: 8000, imageMs: 15000 };

    function version() {
        const v = root.BUILD_VERSION;
        return typeof v === 'string' && VERSION_RE.test(v) ? v : 'dev';
    }

    function isStoryId(id) {
        return !!(SG.util && SG.util.isId(id));
    }

    // A same-origin absolute path (one leading slash, no dot segments, no query), else ''.
    function cleanPath(path) {
        if (typeof path !== 'string' || path.length > 300 || !SAFE_PATH_RE.test(path)) return '';
        if (path.indexOf('//') !== -1 || path.indexOf('..') !== -1) return '';
        return path;
    }

    // Adds ?v=<version>. A value that already carries a query is returned unchanged when it has a v parameter.
    function url(path) {
        if (typeof path !== 'string') return '';
        const cut = path.indexOf('?');
        const base = cleanPath(cut === -1 ? path : path.slice(0, cut));
        if (!base) return '';
        if (cut !== -1) {
            const query = path.slice(cut + 1);
            return /^v=[A-Za-z0-9._-]{1,40}$/.test(query) ? base + '?' + query : '';
        }
        return base + '?v=' + version();
    }

    function locale(code) {
        return typeof code === 'string' && LOCALES.indexOf(code) !== -1 ? code : '';
    }

    function packFile(file) {
        const name = typeof file === 'string' && file.slice(-5) === '.json' ? file.slice(0, -5) : file;
        return typeof name === 'string' && NAME_RE.test(name) ? name + '.json' : '';
    }

    function artFile(file) {
        if (typeof file !== 'string') return '';
        if (file === 'atlas' || file === 'atlas.json') return 'atlas.json';
        if (WEBP_RE.test(file)) return file;
        return NAME_RE.test(file) ? file + '.webp' : '';
    }

    const paths = {
        shelf: function () {
            return url(BASE + 'shelf.json');
        },
        pack: function (story, file) {
            const f = packFile(file);
            return isStoryId(story) && f ? url(BASE + story + '/' + f) : '';
        },
        uiTable: function (code) {
            const l = locale(code);
            return l ? url(LANG_BASE + l + '.json') : '';
        },
        storyTable: function (story, code) {
            const l = locale(code);
            return isStoryId(story) && l ? url(LANG_BASE + story + '/' + l + '.json') : '';
        },
        art: function (story, file) {
            const f = artFile(file);
            return isStoryId(story) && f ? url(BASE + story + '/art/' + f) : '';
        }
    };

    function positive(value, fallback) {
        return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
    }

    // Runs `start(settle)` under a timeout and an optional abort signal. The promise resolves once and never rejects.
    // `cleanup` is called after the result is known (stop a request that is still running).
    function guarded(opts, timeoutMs, start, cleanup) {
        return new Promise(function (resolve) {
            let finished = false;
            let cancelTimer = function () {};
            let offAbort = function () {};
            const finish = function (result) {
                if (finished) return;
                finished = true;
                cancelTimer();
                offAbort();
                try {
                    cleanup(result);
                } catch (err) { /* nothing to clean */ }
                resolve(result);
            };
            try {
                const signal = opts && opts.signal;
                if (signal && signal.aborted) {
                    finish({ ok: false, value: null, status: 0, error: 'abort' });
                    return;
                }
                cancelTimer = SG.kit.clock.after(timeoutMs, function () {
                    finish({ ok: false, value: null, status: 0, error: 'timeout' });
                });
                if (signal && typeof signal.addEventListener === 'function') {
                    const onAbort = function () { finish({ ok: false, value: null, status: 0, error: 'abort' }); };
                    signal.addEventListener('abort', onAbort);
                    offAbort = function () { signal.removeEventListener('abort', onAbort); };
                }
                start(finish);
            } catch (err) {
                finish({ ok: false, value: null, status: 0, error: 'network' });
            }
        });
    }

    function fail(error, status) {
        return { ok: false, value: null, status: status || 0, error: error };
    }

    function json(target, opts) {
        const o = opts || {};
        const maxChars = positive(o.maxChars, DEFAULTS.maxChars);
        const timeoutMs = positive(o.timeoutMs, DEFAULTS.jsonMs);
        const href = typeof target === 'string' ? url(target) : '';
        if (!href) return Promise.resolve(fail('path'));
        let controller = null;
        return guarded(o, timeoutMs, function (finish) {
            if (typeof AbortController === 'function') controller = new AbortController();
            fetch(href, {
                method: 'GET',
                credentials: 'same-origin',
                headers: { Accept: 'application/json' },
                signal: controller ? controller.signal : undefined
            }).then(function (res) {
                const status = res && typeof res.status === 'number' ? res.status : 0;
                if (status < 200 || status > 299) {
                    finish(fail('http', status));
                    return null;
                }
                const length = res.headers && typeof res.headers.get === 'function' ? Number(res.headers.get('content-length')) : NaN;
                if (Number.isFinite(length) && length > maxChars * 4) {
                    finish(fail('size', status));
                    return null;
                }
                return res.text().then(function (text) {
                    if (typeof text !== 'string' || text.length > maxChars) {
                        finish(fail('size', status));
                        return;
                    }
                    let value;
                    try {
                        value = JSON.parse(text);
                    } catch (err) {
                        finish(fail('json', status));
                        return;
                    }
                    finish({ ok: true, value: value, status: status, error: '' });
                });
            }).catch(function () {
                finish(fail('network'));
            });
        }, function () {
            if (controller) controller.abort();
        });
    }

    function image(target, opts) {
        const o = opts || {};
        const timeoutMs = positive(o.timeoutMs, DEFAULTS.imageMs);
        const href = typeof target === 'string' ? url(target) : '';
        if (!href) return Promise.resolve({ ok: false, value: null, error: 'path' });
        let img = null;
        return guarded(o, timeoutMs, function (finish) {
            img = new Image();
            img.onload = function () {
                const w = img.naturalWidth || img.width || 0;
                const h = img.naturalHeight || img.height || 0;
                if (w > MAX_IMAGE_SIDE || h > MAX_IMAGE_SIDE) finish(fail('size'));
                else finish({ ok: true, value: img, status: 200, error: '' });
            };
            img.onerror = function () { finish(fail('network')); };
            img.src = href;
        }, function (result) {
            if (!img) return;
            img.onload = null;
            img.onerror = null;
            if (!result.ok) img.src = '';
        }).then(function (r) {
            return { ok: r.ok, value: r.value, error: r.error };
        });
    }

    SG.net = { url: url, paths: paths, json: json, image: image };
})(typeof window !== 'undefined' ? window : globalThis);
