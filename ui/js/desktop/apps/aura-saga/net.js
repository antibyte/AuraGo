/* AuraSaga net: every network read: versioned same-origin paths with validated parts, size caps and timeouts. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const BASE = '/3d/aura-saga/v1/';
    const LANG_BASE = '/lang/aura-saga/';
    const LOCALES = Object.freeze(['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh']);
    // The server's build version is the id of its asset set, 64 hex characters, and it answers 409 to any other v.
    const VERSION_RE = /^[A-Za-z0-9._-]{1,128}$/;
    const NAME_RE = /^[a-z0-9_-]{1,64}$/;
    const WEBP_RE = /^[a-z0-9_-]{1,64}\.webp$/;
    const AUDIO_FILE_RE = /^audio\/[a-z0-9_-]{1,64}\.ogg$/;
    const MAX_SONG_BYTES = 6 * 1024 * 1024;
    const SAFE_PATH_RE = /^\/[A-Za-z0-9._\/-]*$/;
    const MAX_IMAGE_SIDE = 4096;
    const DEFAULTS = { maxChars: 1048576, jsonMs: 8000, imageMs: 15000, bytesMs: 20000 };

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
            return query.slice(0, 2) === 'v=' && VERSION_RE.test(query.slice(2)) ? base + '?' + query : '';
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

    const API_BASE = '/api/desktop/aura-saga/';
    const API_NAMES = Object.freeze(['meta', 'ai/model', 'ai/window', 'ai/talk', 'ai/intent', 'narrate']);
    const API_RE = /^\/api\/desktop\/aura-saga\/(meta(\?locale=[a-z]{2})?|ai\/model|ai\/window|ai\/talk|ai\/intent|narrate)$/;

    // The server API of the AI and the narrator: a fixed name, no version parameter, a query only for `meta`.
    function apiPath(name, query) {
        if (API_NAMES.indexOf(name) === -1) return '';
        if (query === undefined || query === null) return API_BASE + name;
        if (name !== 'meta' || typeof query !== 'object') return '';
        const keys = Object.keys(query);
        if (keys.length !== 1 || keys[0] !== 'locale') return '';
        const l = locale(query.locale);
        return l ? API_BASE + name + '?locale=' + l : '';
    }

    const paths = {
        api: apiPath,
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
            return isStoryId(story) && l ? url(BASE + story + '/text/' + l + '.json') : '';
        },
        art: function (story, file) {
            const f = artFile(file);
            return isStoryId(story) && f ? url(BASE + story + '/art/' + f) : '';
        },
        audio: function (story, file) {
            return isStoryId(story) && typeof file === 'string' && AUDIO_FILE_RE.test(file) ? url(BASE + story + '/' + file) : '';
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

    const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
    const MAX_PARTS = 64;
    const CODE_RE = /^[a-z_]{1,40}$/;

    function headerOf(res, name) {
        const h = res && res.headers && typeof res.headers.get === 'function' ? res.headers.get(name) : null;
        return typeof h === 'string' ? h : '';
    }

    // The `code` of an error body, when the body is JSON that carries one; else ''.
    function codeOf(text) {
        try {
            const v = JSON.parse(text);
            return v && typeof v.code === 'string' && CODE_RE.test(v.code) ? v.code : '';
        } catch (err) {
            return '';
        }
    }

    function exchange(target, body, opts, audio) {
        const o = opts || {};
        const method = o.method === undefined ? 'POST' : o.method;
        const maxChars = positive(o.maxChars, DEFAULTS.maxChars);
        const timeoutMs = positive(o.timeoutMs, DEFAULTS.jsonMs);
        const base = audio ? { ok: false, value: null, parts: 0, cached: false } : { ok: false, value: null };
        const bad = function (error, status, code) {
            return Object.assign({}, base, { status: status || 0, error: error, code: code || '' });
        };
        let payload;
        try {
            payload = method === 'GET' ? undefined : JSON.stringify(body);
        } catch (err) {
            payload = undefined;
        }
        const allowed = method === 'POST' || method === 'PUT' || (method === 'GET' && !audio);
        if (typeof target !== 'string' || !API_RE.test(target) || !allowed || (method !== 'GET' && typeof payload !== 'string')) {
            return Promise.resolve(bad('path'));
        }
        let controller = null;
        return guarded(o, timeoutMs, function (finish) {
            if (typeof AbortController === 'function') controller = new AbortController();
            const headers = { Accept: audio ? 'audio/*, application/json' : 'application/json' };
            if (payload !== undefined) headers['Content-Type'] = 'application/json';
            fetch(target, {
                method: method,
                credentials: 'same-origin',
                headers: headers,
                body: payload,
                signal: controller ? controller.signal : undefined
            }).then(function (res) {
                const status = res && typeof res.status === 'number' ? res.status : 0;
                if (status === 204) {
                    finish(Object.assign({}, base, { ok: true, status: status, error: '', code: '' }));
                    return null;
                }
                if (status < 200 || status > 299) {
                    return res.text().then(function (text) {
                        finish(bad('http', status, typeof text === 'string' && text.length <= maxChars ? codeOf(text) : ''));
                    }, function () {
                        finish(bad('http', status));
                    });
                }
                const length = Number(headerOf(res, 'content-length'));
                if (audio) {
                    if (headerOf(res, 'content-type').toLowerCase().indexOf('audio/') !== 0) {
                        finish(bad('type', status));
                        return null;
                    }
                    if (Number.isFinite(length) && length > MAX_AUDIO_BYTES) {
                        finish(bad('size', status));
                        return null;
                    }
                    return res.arrayBuffer().then(function (buf) {
                        if (!buf || typeof buf.byteLength !== 'number' || buf.byteLength > MAX_AUDIO_BYTES) {
                            finish(bad('size', status));
                            return;
                        }
                        const parts = Number(headerOf(res, 'x-saga-parts'));
                        finish({
                            ok: true, value: buf, status: status, error: '', code: '',
                            parts: Number.isInteger(parts) && parts > 0 && parts <= MAX_PARTS ? parts : 0,
                            cached: headerOf(res, 'x-saga-cached') === '1'
                        });
                    });
                }
                if (Number.isFinite(length) && length > maxChars * 4) {
                    finish(bad('size', status));
                    return null;
                }
                return res.text().then(function (text) {
                    if (typeof text !== 'string' || text.length > maxChars) {
                        finish(bad('size', status));
                        return;
                    }
                    let value;
                    try {
                        value = JSON.parse(text);
                    } catch (err) {
                        finish(bad('json', status));
                        return;
                    }
                    finish({ ok: true, value: value, status: status, error: '', code: '' });
                });
            }).catch(function () {
                finish(bad('network'));
            });
        }, function () {
            if (controller) controller.abort();
        }).then(function (r) {
            return Object.assign({}, base, { status: 0, error: '', code: '' }, r);
        });
    }

    // JSON call to the server API (POST by default; PUT, or GET without a body). Never rejects.
    function send(target, body, opts) {
        return exchange(target, body, opts, false);
    }

    // The same request for the narrator: expects audio bytes (status 204 means nothing to speak).
    function speech(target, body, opts) {
        return exchange(target, body, opts, true);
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

    // Song bytes of a versioned path. The content type is not checked (the asset server's MIME table varies); the
    // file must start with "OggS".
    function bytes(target, opts) {
        const o = opts || {};
        const timeoutMs = positive(o.timeoutMs, DEFAULTS.bytesMs);
        const href = typeof target === 'string' ? url(target) : '';
        if (!href) return Promise.resolve(fail('path'));
        let controller = null;
        return guarded(o, timeoutMs, function (finish) {
            if (typeof AbortController === 'function') controller = new AbortController();
            fetch(href, {
                method: 'GET',
                credentials: 'same-origin',
                signal: controller ? controller.signal : undefined
            }).then(function (res) {
                const status = res && typeof res.status === 'number' ? res.status : 0;
                if (status < 200 || status > 299) {
                    finish(fail('http', status));
                    return null;
                }
                const length = Number(headerOf(res, 'content-length'));
                if (Number.isFinite(length) && length > MAX_SONG_BYTES) {
                    finish(fail('size', status));
                    return null;
                }
                return res.arrayBuffer().then(function (buf) {
                    if (!buf || typeof buf.byteLength !== 'number' || buf.byteLength > MAX_SONG_BYTES) {
                        finish(fail('size', status));
                        return;
                    }
                    const head = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
                    if (head.length < 4 || head[0] !== 0x4f || head[1] !== 0x67 || head[2] !== 0x67 || head[3] !== 0x53) {
                        finish(fail('type', status));
                        return;
                    }
                    finish({ ok: true, value: buf, status: status, error: '' });
                });
            }).catch(function () {
                finish(fail('network'));
            });
        }, function () {
            if (controller) controller.abort();
        });
    }

    SG.net = { url: url, paths: paths, json: json, send: send, speech: speech, image: image, bytes: bytes };
})(typeof window !== 'undefined' ? window : globalThis);
