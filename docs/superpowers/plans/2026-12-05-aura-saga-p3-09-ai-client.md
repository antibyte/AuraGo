### Task 9: AI client: the calls, their validation, availability and the circuit breaker

`ai-client` is the one owner of the calls under `/api/desktop/aura-saga/`. No other module names those paths.

- `net.js` stays the only module that calls `fetch`. It gets `paths.api(name, query)`, `send` (JSON in, JSON out, a code from an error body) and `speech` (JSON in, audio bytes out, with the headers `X-Saga-Parts` and `X-Saga-Cached`). Both refuse a target that is not one of the six API paths.
- `ai-validate.js` gets `intent(payload, n)`: the answer of the intent call is a number from 0 to n.
- `SG.aiClient.create(session)` offers `refresh`, `state`, `usable`, `unavailable`, `reset`, `window`, `talk`, `intent`, `speak`, `models`, `setModel` and `dispose`. Every answer of the server is validated again in the client before a caller sees it. The intent call sends only sentences and maps the answered number back to a command id that never left the client.
- The circuit breaker: three failures in a row (network, timeout, a refused answer, `provider`, `busy`, `too_large`) switch the AI off for three minutes; the game goes on with its written text. Codes that mean "not today" (`ai_off`, `no_model`, `budget`, `daily_limit`) make the AI unavailable without counting. `speak` never touches the breaker.
- The client's timeouts (50 s, 14 s, 10 s) are longer than the server's deadlines, so the server's own code arrives first.

The fake fetch of the test kit learns methods, headers, bodies, error bodies with a code, and byte answers. Contract: sections 6.2 and 6.3.

**Files:**
- Test: `scripts/test-aura-saga-validate.mjs`
- Test: `scripts/test-aura-saga-dom.mjs`
- Test: `scripts/test-aura-saga-ai.mjs` (replaces the stub suite)
- Modify: `scripts/aura-saga-dom-kit.mjs` (the fake fetch)
- Modify: `ui/js/desktop/apps/aura-saga/ai-validate.js`
- Modify: `ui/js/desktop/apps/aura-saga/net.js`
- Modify: `ui/js/desktop/apps/aura-saga/ai-client.js` (replaces the stub)

- [ ] **Step 1: Write the failing check for the intent validator**

Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/scripts/test-aura-saga-validate.mjs b/scripts/test-aura-saga-validate.mjs
--- a/scripts/test-aura-saga-validate.mjs
+++ b/scripts/test-aura-saga-validate.mjs
@@ -176,4 +176,15 @@ await check('V4 script check counts every foreign letter', () => {
     assert.equal(s('Der Fährmann wartet am Steg und sagt zu dem müden Reisenden nur ein einziges Wort: ' + CP(0x3b1), 'de'), true, 'one greek letter in de');
 });
 
+await check('intent choice is an integer from 0 to n', () => {
+    assert.deepEqual(plain(SG.aiValidate.intent({ choice: 2, extra: 1 }, 3)), { ok: true, errors: [], value: { choice: 2 } });
+    assert.equal(SG.aiValidate.intent({ choice: 0 }, 3).value.choice, 0);
+    for (const bad of [{ choice: 4 }, { choice: -1 }, { choice: 1.5 }, { choice: '2' }, { choice: null }, {}, null, 'x']) {
+        const r = plain(SG.aiValidate.intent(bad, 3));
+        assert.equal(r.ok, false, JSON.stringify(bad));
+        assert.equal(r.errors.length, 1);
+    }
+    assert.equal(SG.aiValidate.intent({ choice: 1 }, 0).ok, false, 'no sentences offered');
+});
+
 summary();
```

- [ ] **Step 2: Run the suite and see it fail**

Run: `node scripts/test-aura-saga-validate.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL intent choice is an integer from 0 to n`

- [ ] **Step 3: Add `intent` to the validator**

Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/js/desktop/apps/aura-saga/ai-validate.js b/ui/js/desktop/apps/aura-saga/ai-validate.js
--- a/ui/js/desktop/apps/aura-saga/ai-validate.js
+++ b/ui/js/desktop/apps/aura-saga/ai-validate.js
@@ -231,5 +231,14 @@
         return done(errors, value);
     }
 
-    SG.aiValidate = { window: checkWindow, talk: checkTalk, scriptOk: scriptOk };
+    // The model's choice among n numbered sentences: an integer from 0 (none) to n.
+    function checkIntent(payload, n) {
+        const p = isObj(payload) ? payload : {};
+        const max = Number.isInteger(n) && n > 0 ? n : 0;
+        if (!Number.isInteger(p.choice)) return done(['choice: not an integer'], {});
+        if (p.choice < 0 || p.choice > max) return done(['choice: outside 0 to ' + max], {});
+        return done([], { choice: p.choice });
+    }
+
+    SG.aiValidate = { window: checkWindow, talk: checkTalk, intent: checkIntent, scriptOk: scriptOk };
 })(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 4: Run the suite**

Run: `node scripts/test-aura-saga-validate.mjs`

Expected: exit code 0 and 10 lines that start with `PASS`.

- [ ] **Step 5: Extend the fake fetch and write the failing check for `net`**

The additions to the fake fetch are described in the header comment of the kit. Existing route specs behave as before. Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/scripts/aura-saga-dom-kit.mjs b/scripts/aura-saga-dom-kit.mjs
--- a/scripts/aura-saga-dom-kit.mjs
+++ b/scripts/aura-saga-dom-kit.mjs
@@ -65,7 +65,12 @@
 //   env.route(match, spec)   match: path string without query, RegExp (tested on the full url) or function(url, opts);
 //                            spec: { status = 200, json, text, headers, delay (ms), hang, reject: 'message' } or a function
 //                            (url, opts) returning a spec. An unrouted request answers 404. env.json(path, value, extra)
-//                            is the short form. env.fetches = [{ url, path, opts }] records every call.
+//                            is the short form. env.fetches = [{ url, path, opts, method, headers, body, json }] records every call
+//                            (headers: lower-case names; json: the request body parsed, else undefined); env.requests(path) filters them.
+//                            More spec fields: code ('budget': a JSON error body { error, code }, give it with a status), bytes (an array
+//                            of byte values for arrayBuffer(); the text body is the default), status 204 (empty), hang (never answers;
+//                            a client timeout on the fake clock ends it). A json or code body gets Content-Type application/json unless
+//                            headers say otherwise; headers: { 'Content-Type': 'audio/mpeg', 'X-Saga-Parts': '2', 'X-Saga-Cached': '1' }.
 //   Images: env.images.set(path, { w, h, delay } | { error: true } | { hang: true }); env.images.default (null = error);
 //   env.images.requests = [url]. An Image loads on the fake clock (env.advance / settle).
 //
@@ -948,6 +953,8 @@ export function createEnv(opts = {}) {
     env.fetches = [];
     env.route = (match, spec) => { const r = { match, spec }; routes.push(r); return r; };
     env.json = (p, value, extra) => env.route(p, Object.assign({ json: value }, extra));
+    // Calls recorded for a path (without query): [{ url, path, opts, method, headers (lower-case names), body, json }].
+    env.requests = (p) => env.fetches.filter((f) => f.path === p);
     const pathOf = (url) => String(url).split('?')[0];
     const findRoute = (url, o) => {
         for (let i = routes.length - 1; i >= 0; i -= 1) {
@@ -958,7 +965,11 @@ export function createEnv(opts = {}) {
         return { status: 404, text: '' };
     };
     const fakeFetch = (url, o) => {
-        env.fetches.push({ url: String(url), path: pathOf(url), opts: o });
+        const sent = {};
+        for (const k of Object.keys((o && o.headers) || {})) sent[k.toLowerCase()] = String(o.headers[k]);
+        let parsed;
+        try { parsed = o && typeof o.body === 'string' ? JSON.parse(o.body) : undefined; } catch (err) { parsed = undefined; }
+        env.fetches.push({ url: String(url), path: pathOf(url), opts: o, method: (o && o.method) || 'GET', headers: sent, body: o ? o.body : undefined, json: parsed });
         return new Promise((resolve, reject) => {
             const signal = o && o.signal;
             let settled = false;
@@ -969,15 +980,19 @@ export function createEnv(opts = {}) {
             if (spec.hang) return;
             const answer = () => {
                 if (spec.reject) { done(reject, new TypeError(String(spec.reject))); return; }
-                const body = spec.json !== undefined ? JSON.stringify(spec.json) : (spec.text === undefined ? '' : String(spec.text));
+                const body = spec.json !== undefined ? JSON.stringify(spec.json)
+                    : (spec.code !== undefined ? JSON.stringify({ error: 'failed', code: spec.code }) : (spec.text === undefined ? '' : String(spec.text)));
                 const status = spec.status === undefined ? 200 : spec.status;
                 const headers = Object.assign({}, spec.headers);
                 const lower = {};
                 for (const k of Object.keys(headers)) lower[k.toLowerCase()] = String(headers[k]);
+                if ((spec.json !== undefined || spec.code !== undefined) && !('content-type' in lower)) lower['content-type'] = 'application/json';
+                const bytes = spec.bytes !== undefined ? Uint8Array.from(spec.bytes) : new TextEncoder().encode(body);
                 done(resolve, {
                     status, ok: status >= 200 && status < 300, statusText: '', url: String(url),
                     headers: { get: (k) => (Object.prototype.hasOwnProperty.call(lower, String(k).toLowerCase()) ? lower[String(k).toLowerCase()] : null) },
                     text: () => Promise.resolve(body),
+                    arrayBuffer: () => Promise.resolve(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)),
                     json: () => Promise.resolve().then(() => JSON.parse(body))
                 });
             };
```

```diff
diff --git a/scripts/test-aura-saga-dom.mjs b/scripts/test-aura-saga-dom.mjs
--- a/scripts/test-aura-saga-dom.mjs
+++ b/scripts/test-aura-saga-dom.mjs
@@ -333,4 +333,106 @@ await check('net builds versioned same-origin paths only; bad ids give path erro
     }
 });
 
+await check('net.paths.api, send and speech: paths, bodies, codes, audio, timeouts', async () => {
+    const { SG, env } = loadApp(['kit', 'net'], { buildVersion: '1.2.3' });
+    const { net } = SG;
+    const api = net.paths.api;
+    assert.equal(api('ai/window'), '/api/desktop/aura-saga/ai/window');
+    assert.equal(api('meta', { locale: 'de' }), '/api/desktop/aura-saga/meta?locale=de');
+    assert.equal(api('meta'), '/api/desktop/aura-saga/meta');
+    for (const [name, query] of [['nope'], ['../x'], [''], [null], ['meta', { locale: 'xx' }], ['meta', { locale: 'de', a: 1 }], ['ai/talk', { locale: 'de' }], ['meta', 'de']]) {
+        assert.equal(api(name, query), '', String(name) + JSON.stringify(query));
+    }
+    const run = async (p, ms) => {
+        if (ms) env.advance(ms);
+        await env.settle();
+        return p;
+    };
+    const W = api('ai/window');
+
+    env.json(W, { id: 'a1', paragraphs: ['x'] });
+    let r = await run(net.send(W, { story: 'probe', n: 1 }));
+    assert.deepEqual(j(r), { ok: true, value: { id: 'a1', paragraphs: ['x'] }, status: 200, error: '', code: '' });
+    let call = env.requests('/api/desktop/aura-saga/ai/window')[0];
+    assert.deepEqual([call.url, call.method, call.opts.credentials], [W, 'POST', 'same-origin']);
+    assert.equal(call.headers['content-type'], 'application/json');
+    assert.deepEqual(call.json, { story: 'probe', n: 1 });
+
+    env.route(api('ai/model'), { json: { choice: {} } });
+    r = await run(net.send(api('ai/model'), { provider: '', model: '' }, { method: 'PUT' }));
+    assert.equal(env.fetches[env.fetches.length - 1].method, 'PUT');
+    r = await run(net.send(api('ai/model'), null, { method: 'GET' }));
+    call = env.fetches[env.fetches.length - 1];
+    assert.deepEqual([call.method, call.body, 'content-type' in call.headers], ['GET', undefined, false]);
+    for (const method of ['DELETE', 'post', 'PATCH']) {
+        const n = env.fetches.length;
+        r = await run(net.send(W, {}, { method }));
+        assert.deepEqual([r.ok, r.error, env.fetches.length], [false, 'path', n], method);
+    }
+
+    for (const [status, code] of [[429, 'budget'], [403, 'ai_off'], [413, 'too_large'], [502, 'invalid']]) {
+        env.route(W, { status, code });
+        r = await run(net.send(W, {}));
+        assert.deepEqual([r.ok, r.status, r.error, r.code, r.value], [false, status, 'http', code, null]);
+    }
+    env.route(W, { status: 500, text: 'not json' });
+    r = await run(net.send(W, {}));
+    assert.deepEqual([r.ok, r.status, r.code], [false, 500, '']);
+    env.route(W, { status: 400, json: { error: 'x', code: 'Bad Code!' } });
+    r = await run(net.send(W, {}));
+    assert.equal(r.code, '', 'a code outside the pattern is dropped');
+    env.route(W, { status: 204 });
+    r = await run(net.send(W, {}));
+    assert.deepEqual([r.ok, r.value, r.status], [true, null, 204]);
+    env.route(W, { text: '{"a":' });
+    r = await run(net.send(W, {}));
+    assert.deepEqual([r.ok, r.error], [false, 'json']);
+    env.route(W, { text: JSON.stringify({ pad: 'x'.repeat(200) }) });
+    r = await run(net.send(W, {}, { maxChars: 100 }));
+    assert.deepEqual([r.ok, r.error], [false, 'size']);
+    env.route(W, { reject: 'offline' });
+    r = await run(net.send(W, {}));
+    assert.deepEqual([r.ok, r.error, r.code], [false, 'network', '']);
+    env.route(W, { hang: true });
+    r = await run(net.send(W, {}, { timeoutMs: 500 }), 500);
+    assert.deepEqual([r.ok, r.error, r.code], [false, 'timeout', '']);
+    const ctl = new AbortController();
+    const p = net.send(W, {}, { signal: ctl.signal });
+    await env.settle();
+    ctl.abort();
+    r = await p;
+    assert.deepEqual([r.ok, r.error], [false, 'abort']);
+
+    // speech
+    const N = api('narrate');
+    env.route(N, { bytes: [1, 2, 3, 4], headers: { 'Content-Type': 'audio/mpeg', 'X-Saga-Parts': '3', 'X-Saga-Cached': '1' } });
+    r = await run(net.speech(N, { part: 0 }));
+    assert.equal(r.ok, true);
+    assert.deepEqual([r.parts, r.cached, r.status, r.error, r.code], [3, true, 200, '', '']);
+    assert.deepEqual(Array.from(new Uint8Array(r.value)), [1, 2, 3, 4]);
+    assert.equal(env.fetches[env.fetches.length - 1].headers.accept.indexOf('audio/') >= 0, true);
+    env.route(N, { bytes: [9], headers: { 'content-type': 'audio/wav', 'X-Saga-Parts': '1' } });
+    r = await run(net.speech(N, {}));
+    assert.deepEqual([r.ok, r.parts, r.cached], [true, 1, false]);
+    env.route(N, { status: 204, headers: { 'X-Saga-Parts': '0' } });
+    r = await run(net.speech(N, {}));
+    assert.deepEqual(j(r), { ok: true, value: null, parts: 0, cached: false, status: 204, error: '', code: '' });
+    env.route(N, { bytes: [1], headers: { 'Content-Type': 'text/html' } });
+    r = await run(net.speech(N, {}));
+    assert.deepEqual([r.ok, r.error, r.value], [false, 'type', null]);
+    env.route(N, { bytes: [1], headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(8 * 1024 * 1024 + 1) } });
+    r = await run(net.speech(N, {}));
+    assert.deepEqual([r.ok, r.error], [false, 'size']);
+    env.route(N, { status: 422, code: 'language' });
+    r = await run(net.speech(N, {}));
+    assert.deepEqual([r.ok, r.status, r.code, r.parts, r.value], [false, 422, 'language', 0, null]);
+    env.route(N, { hang: true });
+    r = await run(net.speech(N, {}, { timeoutMs: 800 }), 800);
+    assert.deepEqual([r.ok, r.error, r.parts], [false, 'timeout', 0]);
+    r = await run(net.speech(N, {}, { method: 'GET' }));
+    assert.equal(r.error, 'path', 'speech is never a GET');
+    r = await run(net.speech('https://evil.test/x', {}));
+    assert.equal(r.error, 'path');
+});
+
 summary();
```

- [ ] **Step 6: Run the suite and see it fail**

Run: `node scripts/test-aura-saga-dom.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL net.paths.api, send and speech: paths, bodies, codes, audio, timeouts`

- [ ] **Step 7: Add `paths.api`, `send` and `speech` to `net.js`**

Apply the diff with `git apply` (save the block to a file outside the repository first). If it does not apply because the file has changed since this plan was written, make the same edits by hand.

```diff
diff --git a/ui/js/desktop/apps/aura-saga/net.js b/ui/js/desktop/apps/aura-saga/net.js
--- a/ui/js/desktop/apps/aura-saga/net.js
+++ b/ui/js/desktop/apps/aura-saga/net.js
@@ -58,7 +58,23 @@
         return NAME_RE.test(file) ? file + '.webp' : '';
     }
 
+    const API_BASE = '/api/desktop/aura-saga/';
+    const API_NAMES = Object.freeze(['meta', 'ai/model', 'ai/window', 'ai/talk', 'ai/intent', 'narrate']);
+    const API_RE = /^\/api\/desktop\/aura-saga\/(meta(\?locale=[a-z]{2})?|ai\/model|ai\/window|ai\/talk|ai\/intent|narrate)$/;
+
+    // The server API of the AI and the narrator: a fixed name, no version parameter, a query only for `meta`.
+    function apiPath(name, query) {
+        if (API_NAMES.indexOf(name) === -1) return '';
+        if (query === undefined || query === null) return API_BASE + name;
+        if (name !== 'meta' || typeof query !== 'object') return '';
+        const keys = Object.keys(query);
+        if (keys.length !== 1 || keys[0] !== 'locale') return '';
+        const l = locale(query.locale);
+        return l ? API_BASE + name + '?locale=' + l : '';
+    }
+
     const paths = {
+        api: apiPath,
         shelf: function () {
             return url(BASE + 'shelf.json');
         },
@@ -173,6 +189,129 @@
         });
     }
 
+    const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
+    const MAX_PARTS = 64;
+    const CODE_RE = /^[a-z_]{1,40}$/;
+
+    function headerOf(res, name) {
+        const h = res && res.headers && typeof res.headers.get === 'function' ? res.headers.get(name) : null;
+        return typeof h === 'string' ? h : '';
+    }
+
+    // The `code` of an error body, when the body is JSON that carries one; else ''.
+    function codeOf(text) {
+        try {
+            const v = JSON.parse(text);
+            return v && typeof v.code === 'string' && CODE_RE.test(v.code) ? v.code : '';
+        } catch (err) {
+            return '';
+        }
+    }
+
+    function exchange(target, body, opts, audio) {
+        const o = opts || {};
+        const method = o.method === undefined ? 'POST' : o.method;
+        const maxChars = positive(o.maxChars, DEFAULTS.maxChars);
+        const timeoutMs = positive(o.timeoutMs, DEFAULTS.jsonMs);
+        const base = audio ? { ok: false, value: null, parts: 0, cached: false } : { ok: false, value: null };
+        const bad = function (error, status, code) {
+            return Object.assign({}, base, { status: status || 0, error: error, code: code || '' });
+        };
+        let payload;
+        try {
+            payload = method === 'GET' ? undefined : JSON.stringify(body);
+        } catch (err) {
+            payload = undefined;
+        }
+        const allowed = method === 'POST' || method === 'PUT' || (method === 'GET' && !audio);
+        if (typeof target !== 'string' || !API_RE.test(target) || !allowed || (method !== 'GET' && typeof payload !== 'string')) {
+            return Promise.resolve(bad('path'));
+        }
+        let controller = null;
+        return guarded(o, timeoutMs, function (finish) {
+            if (typeof AbortController === 'function') controller = new AbortController();
+            const headers = { Accept: audio ? 'audio/*, application/json' : 'application/json' };
+            if (payload !== undefined) headers['Content-Type'] = 'application/json';
+            fetch(target, {
+                method: method,
+                credentials: 'same-origin',
+                headers: headers,
+                body: payload,
+                signal: controller ? controller.signal : undefined
+            }).then(function (res) {
+                const status = res && typeof res.status === 'number' ? res.status : 0;
+                if (status === 204) {
+                    finish(Object.assign({}, base, { ok: true, status: status, error: '', code: '' }));
+                    return null;
+                }
+                if (status < 200 || status > 299) {
+                    return res.text().then(function (text) {
+                        finish(bad('http', status, typeof text === 'string' && text.length <= maxChars ? codeOf(text) : ''));
+                    }, function () {
+                        finish(bad('http', status));
+                    });
+                }
+                const length = Number(headerOf(res, 'content-length'));
+                if (audio) {
+                    if (headerOf(res, 'content-type').toLowerCase().indexOf('audio/') !== 0) {
+                        finish(bad('type', status));
+                        return null;
+                    }
+                    if (Number.isFinite(length) && length > MAX_AUDIO_BYTES) {
+                        finish(bad('size', status));
+                        return null;
+                    }
+                    return res.arrayBuffer().then(function (buf) {
+                        if (!buf || typeof buf.byteLength !== 'number' || buf.byteLength > MAX_AUDIO_BYTES) {
+                            finish(bad('size', status));
+                            return;
+                        }
+                        const parts = Number(headerOf(res, 'x-saga-parts'));
+                        finish({
+                            ok: true, value: buf, status: status, error: '', code: '',
+                            parts: Number.isInteger(parts) && parts > 0 && parts <= MAX_PARTS ? parts : 0,
+                            cached: headerOf(res, 'x-saga-cached') === '1'
+                        });
+                    });
+                }
+                if (Number.isFinite(length) && length > maxChars * 4) {
+                    finish(bad('size', status));
+                    return null;
+                }
+                return res.text().then(function (text) {
+                    if (typeof text !== 'string' || text.length > maxChars) {
+                        finish(bad('size', status));
+                        return;
+                    }
+                    let value;
+                    try {
+                        value = JSON.parse(text);
+                    } catch (err) {
+                        finish(bad('json', status));
+                        return;
+                    }
+                    finish({ ok: true, value: value, status: status, error: '', code: '' });
+                });
+            }).catch(function () {
+                finish(bad('network'));
+            });
+        }, function () {
+            if (controller) controller.abort();
+        }).then(function (r) {
+            return Object.assign({}, base, { status: 0, error: '', code: '' }, r);
+        });
+    }
+
+    // JSON call to the server API (POST by default; PUT, or GET without a body). Never rejects.
+    function send(target, body, opts) {
+        return exchange(target, body, opts, false);
+    }
+
+    // The same request for the narrator: expects audio bytes (status 204 means nothing to speak).
+    function speech(target, body, opts) {
+        return exchange(target, body, opts, true);
+    }
+
     function image(target, opts) {
         const o = opts || {};
         const timeoutMs = positive(o.timeoutMs, DEFAULTS.imageMs);
@@ -199,5 +338,5 @@
         });
     }
 
-    SG.net = { url: url, paths: paths, json: json, image: image };
+    SG.net = { url: url, paths: paths, json: json, send: send, speech: speech, image: image };
 })(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 8: Run the suite**

Run: `node scripts/test-aura-saga-dom.mjs`

Expected: exit code 0 and 5 lines that start with `PASS`.

- [ ] **Step 9: Write the failing suite of the AI client**

File: `scripts/test-aura-saga-ai.mjs`

```js
// AuraSaga AI suite: ai-client, flow-input and flow-ai. Parts add their checks; the stubs of later parts only load.
import assert from 'node:assert/strict';
import { check, summary } from './aura-saga-test-kit.mjs';
import { loadApp } from './aura-saga-dom-kit.mjs';

const NEED = ['ai-client', 'flow-input', 'flow-ai'];
const API = '/api/desktop/aura-saga/';
const plain = (v) => JSON.parse(JSON.stringify(v));

await check('the AI modules load and own their namespaces', () => {
    const env = loadApp(NEED, { language: 'en' });
    const SG = env.SG;
    assert.equal(typeof SG.aiClient, 'object');
    assert.equal(typeof SG.flowInput, 'object');
    assert.equal(typeof SG.flowAi, 'object');
});

// ---- ai-client ---------------------------------------------------------------------------------------------------

const FILES = {
    story: {
        v: 1, id: 'valfix', sourceLocale: 'de', start: { place: 'steg' },
        meters: { mut: { min: 0, max: 5, start: 0, hud: 'pips' } },
        chapters: [{ id: 'abend', phases: ['tag'] }],
        endings: ['ende'],
        grades: { nacht: { tint: '#1a2a4a', mode: 'multiply', amount: 0.55, vignette: 0.35 } }
    },
    places: { steg: { image: 'steg', people: ['faehrmann'] } },
    things: {},
    people: { faehrmann: { dialogue: 'faehrmann', ai: 'faehrmann' } },
    dialogue: { faehrmann: { greet: [{ say: 'erst' }], topics: [{ id: 'fahrt', lines: 1 }] } },
    beats: {}, rules: [],
    windows: {
        begegnung: {
            trigger: 'enter', at: ['steg'], images: ['steg'], sprites: ['reiher'],
            bundles: { mut: [{ add: { mut: 1 } }] },
            fallbacks: [{ id: 'a', lines: 1 }, { id: 'b', lines: 1 }]
        }
    },
    ai: {
        tone: 'ruhig', world: [], secrets: [],
        persons: { faehrmann: { persona: 'Ein wortkarger Fährmann.', knows: [], topics: ['fahrt'], talkBundles: { vertrauen: [{ add: { mut: 1 } }] }, fragments: {} } },
        windows: { begegnung: { purpose: 'Erste Begegnung', brief: 'kurz' } }
    }
};

const META = {
    ai: { enabled: true, available: true, reason: '', model: 'main-model', fallback: false, calls_left: 388 },
    narrator: { enabled: true, available: true, reason: '', local: true },
    admin: true, readonly: false
};
const WINDOW = { id: '5f0c1a', paragraphs: ['Der Nebel hebt sich über dem Steg.'], image: 'steg', options: [{ label: 'Mitgehen', bundle: 'mut' }, { label: 'Bleiben' }] };
const TALK = { id: 'ab12', reply: 'Die Fahrt kostet eine Münze.', mood: 'warm', topic: 'fahrt', bundle: 'vertrauen' };
const PLAN = { window: 'begegnung', instance: 1, hash: 'h', key: 'k' };

function setup(settings) {
    const env = loadApp(NEED, { language: 'en' });
    const SG = env.SG;
    const pack = SG.pack.build(plain(FILES));
    const state = SG.engine.start(pack, 'x').state;
    const ctl = new AbortController();
    const session = { settings: Object.assign({ ai: true }, settings), signal: ctl.signal, T: null };
    const client = SG.aiClient.create(session);
    return { env, SG, pack, state, ctl, session, client };
}

const route = (c, name, spec) => c.env.route(API + name, spec);
async function run(c, p, ms) {
    if (ms) c.env.advance(ms);
    await c.env.settle();
    return p;
}
const sent = (c, name) => c.env.requests(API + name);

async function online(c) {
    route(c, 'meta', { json: META });
    await run(c, c.client.refresh('de'));
}

await check('client state: offline before the first answer, then the reasons of meta', async () => {
    const c = setup();
    assert.deepEqual(plain(c.client.state()), {
        ai: { available: false, reason: 'offline', model: '', fallback: false },
        narrator: { available: false, reason: 'offline', local: false }, admin: false, readonly: false
    });
    assert.equal(c.client.usable(), false);
    route(c, 'meta', { json: META });
    const st = await run(c, c.client.refresh('de'));
    assert.deepEqual(plain(st), {
        ai: { available: true, reason: '', model: 'main-model', fallback: false },
        narrator: { available: true, reason: '', local: true }, admin: true, readonly: false
    });
    assert.equal(sent(c, 'meta')[0].url, API + 'meta?locale=de');
    assert.equal(sent(c, 'meta')[0].method, 'GET');
    assert.equal(c.client.usable(), true);
    c.session.settings.ai = false;
    assert.equal(c.client.usable(), false, 'the player\'s switch is read at call time');
    c.session.settings.ai = true;

    route(c, 'meta', { json: { ai: { enabled: true, available: false, reason: 'budget', model: 'm', fallback: true }, narrator: { enabled: false, available: false, reason: 'disabled', local: false }, admin: false, readonly: true } });
    const off = await run(c, c.client.refresh('de'));
    assert.deepEqual(plain(off.ai), { available: false, reason: 'budget', model: 'm', fallback: true });
    assert.deepEqual(plain(off.narrator), { available: false, reason: 'disabled', local: false });
    assert.deepEqual([off.admin, off.readonly], [false, true]);

    route(c, 'meta', { json: { ai: { available: false, reason: 'secret provider text' }, narrator: { available: false, reason: 'x' } } });
    const odd = await run(c, c.client.refresh('de'));
    assert.deepEqual([odd.ai.reason, odd.narrator.reason], ['offline', 'offline'], 'unknown reasons become offline');

    await online(c);
    route(c, 'meta', { status: 500, code: 'provider' });
    const failed = await run(c, c.client.refresh('de'));
    assert.deepEqual([failed.ai.available, failed.ai.reason, failed.narrator.reason, failed.admin], [false, 'offline', 'offline', false]);
    await online(c);
    route(c, 'meta', { reject: 'down' });
    assert.equal((await run(c, c.client.refresh('de'))).ai.reason, 'offline');
    await online(c);
    route(c, 'meta', { hang: true });
    const slow = c.client.refresh('de');
    assert.equal((await run(c, slow, 8000)).ai.reason, 'offline', 'meta times out after 8 s');
});

await check('unavailable() marks until the next refresh, with the reason of the code', async () => {
    const c = setup();
    await online(c);
    for (const [what, code, want] of [['ai', 'ai_off', 'disabled'], ['ai', 'no_model', 'no_model'], ['narrator', 'narrator_off', 'disabled'],
        ['narrator', 'daily_limit', 'daily_limit'], ['narrator', 'language', 'language'], ['narrator', 'not_configured', 'not_configured'], ['ai', 'weird', 'offline']]) {
        await online(c);
        c.client.unavailable(what, code);
        assert.equal(c.client.state()[what].available, false, code);
        assert.equal(c.client.state()[what].reason, want, code);
    }
    await online(c);
    c.client.unavailable('ai', 'budget');
    assert.equal(c.client.usable(), false);
    assert.equal(c.client.state().narrator.available, true, 'the other side stays');
    await online(c);
    assert.equal(c.client.usable(), true, 'a refresh clears it');
});

await check('breaker: three failures open it, paused, new one after 180000 ms, reset(); some codes do not count', async () => {
    const c = setup();
    await online(c);
    route(c, 'ai/window', { status: 502, code: 'provider' });
    const ask = () => run(c, c.client.window(c.pack, c.state, PLAN, 'de'));
    let r = await ask();
    assert.deepEqual([r.ok, r.value, r.code], [false, null, 'provider']);
    await ask();
    assert.equal(c.client.usable(), true, 'two failures keep it closed');
    route(c, 'ai/window', { json: WINDOW });
    assert.equal((await ask()).ok, true);
    route(c, 'ai/window', { status: 502, code: 'invalid' });
    await ask();
    await ask();
    assert.equal(c.client.usable(), true, 'a success closed the count');
    r = await ask();
    assert.equal(r.code, 'invalid');
    assert.equal(c.client.usable(), false);
    assert.deepEqual([c.client.state().ai.available, c.client.state().ai.reason], [false, 'paused']);
    const before = sent(c, 'ai/window').length;
    r = await ask();
    assert.deepEqual([r.ok, r.code, sent(c, 'ai/window').length], [false, 'unavailable', before], 'no request while paused');
    c.env.advance(179999);
    assert.equal(c.client.usable(), false);
    c.env.advance(1);
    assert.equal(c.client.usable(), true, 'a new breaker after 3 minutes');
    assert.equal(c.client.state().ai.reason, '');

    for (let i = 0; i < 3; i += 1) await ask();
    assert.equal(c.client.usable(), false);
    c.client.reset();
    assert.equal(c.client.usable(), true, 'reset() makes a new breaker');
    assert.equal(c.env.pendingTimers(), 0, 'and cancels the cool-down timer');

    // codes that make the AI unavailable, and withheld, do not count
    for (const code of ['budget', 'daily_limit', 'ai_off', 'no_model']) {
        await online(c);
        route(c, 'ai/window', { status: 429, code });
        for (let i = 0; i < 4; i += 1) {
            if (c.client.usable()) await ask();
        }
        const st = c.client.state().ai;
        assert.deepEqual([st.available, st.reason], [false, code === 'ai_off' ? 'disabled' : code], code);
        c.client.reset();
    }
    await online(c);
    route(c, 'ai/window', { status: 422, code: 'withheld' });
    for (let i = 0; i < 4; i += 1) assert.equal((await ask()).code, 'withheld');
    assert.equal(c.client.usable(), true, 'withheld counts for nothing');

    // a network error and a timeout count
    route(c, 'ai/window', { reject: 'down' });
    assert.equal((await ask()).code, 'network');
    route(c, 'ai/window', { hang: true });
    const slow = c.client.window(c.pack, c.state, PLAN, 'de');
    assert.equal((await run(c, slow, 50000)).code, 'timeout');
    route(c, 'ai/window', { status: 429, code: 'busy' });
    await ask();
    assert.equal(c.client.usable(), false, 'busy and timeout and network made three');
});

await check('window and talk pass through SG.aiValidate and refuse a bad answer', async () => {
    const c = setup();
    await online(c);
    route(c, 'ai/window', { json: Object.assign({ extra: 'x' }, WINDOW) });
    let r = await run(c, c.client.window(c.pack, c.state, PLAN, 'de'));
    assert.equal(r.ok, true);
    assert.equal(r.value.id, '5f0c1a');
    assert.deepEqual(plain(r.value.paragraphs), WINDOW.paragraphs);
    assert.equal(r.value.extra, undefined, 'only the validated value is handed on');
    const body = sent(c, 'ai/window')[0].json;
    assert.deepEqual([body.story, body.v, body.locale, body.window, body.instance], ['valfix', 1, 'de', 'begegnung', 1]);
    assert.deepEqual(Object.keys(body).sort(), ['digest', 'instance', 'locale', 'story', 'v', 'window']);
    assert.equal(sent(c, 'ai/window')[0].headers['content-type'], 'application/json');

    route(c, 'ai/window', { json: Object.assign({}, WINDOW, { image: 'nirgends' }) });
    r = await run(c, c.client.window(c.pack, c.state, PLAN, 'de'));
    assert.deepEqual([r.ok, r.value, r.code], [false, null, 'invalid']);
    route(c, 'ai/window', { json: Object.assign({}, WINDOW, { options: [{ label: 'x', bundle: 'fremd' }] }) });
    assert.equal((await run(c, c.client.window(c.pack, c.state, PLAN, 'de'))).ok, false);
    route(c, 'ai/window', { json: 'nonsense' });
    assert.equal((await run(c, c.client.window(c.pack, c.state, PLAN, 'de'))).code, 'invalid');
    assert.equal(c.client.usable(), false, 'three refused answers open the breaker');
    c.client.reset();

    route(c, 'ai/talk', { json: TALK });
    r = await run(c, c.client.talk(c.pack, c.state, 'faehrmann', '  Was kostet\nes?  ', [{ who: 'you', text: 'Hallo' }, { who: 'them', text: 'Moin' }, { who: 'x', text: 'no' }, { who: 'you', text: '' }], 'de'));
    assert.deepEqual([r.ok, r.value.id, r.value.reply, r.value.bundle, r.value.topic], [true, 'ab12', TALK.reply, 'vertrauen', 'fahrt']);
    const tb = sent(c, 'ai/talk')[0].json;
    assert.equal(tb.person, 'faehrmann');
    assert.equal(tb.text, 'Was kostet es?', 'one line, trimmed');
    assert.deepEqual(tb.history, [{ who: 'you', text: 'Hallo' }, { who: 'them', text: 'Moin' }]);
    assert.deepEqual(Object.keys(tb).sort(), ['digest', 'history', 'locale', 'person', 'story', 'text', 'v']);
    const long = Array.from({ length: 12 }, (_, i) => ({ who: i % 2 ? 'them' : 'you', text: 't' + i }));
    await run(c, c.client.talk(c.pack, c.state, 'faehrmann', 'x'.repeat(500), long, 'de'));
    const tb2 = sent(c, 'ai/talk')[1].json;
    assert.deepEqual([tb2.text.length, tb2.history.length, tb2.history[0].text], [300, 8, 't4']);
    route(c, 'ai/talk', { json: Object.assign({}, TALK, { topic: 'unbekannt' }) });
    r = await run(c, c.client.talk(c.pack, c.state, 'faehrmann', 'Hi', [], 'de'));
    assert.deepEqual([r.ok, r.code], [false, 'invalid']);
    const n = sent(c, 'ai/talk').length;
    r = await run(c, c.client.talk(c.pack, c.state, 'faehrmann', '   ', [], 'de'));
    assert.deepEqual([r.ok, r.code, sent(c, 'ai/talk').length], [false, 'invalid_request', n], 'an empty sentence is not sent');
});

await check('the digest sent holds only beat: and topic: seen keys, newest 600', async () => {
    const c = setup();
    await online(c);
    route(c, 'ai/window', { json: WINDOW });
    const st = plain(c.state);
    st.seen = { 'beat:prolog': true, 'topic:faehrmann.fahrt': true, 'window:begegnung': true, 'rule:r1': true, 'fallback:a': true, 'talk:faehrmann.vertrauen': true, 'beat:off': false };
    await run(c, c.client.window(c.pack, st, PLAN, 'de'));
    let d = sent(c, 'ai/window')[0].json.digest;
    assert.deepEqual(d.seen, ['beat:prolog', 'topic:faehrmann.fahrt']);
    assert.equal(d.place, 'steg');
    st.seen = {};
    for (let i = 0; i < 700; i += 1) st.seen['beat:b' + String(i).padStart(4, '0')] = true;
    await run(c, c.client.window(c.pack, st, PLAN, 'de'));
    d = sent(c, 'ai/window')[1].json.digest;
    assert.equal(d.seen.length, 600);
    assert.equal(d.seen[599], 'beat:b0699');
});

await check('intent sends only the texts and maps the number back to the id', async () => {
    const c = setup();
    await online(c);
    const cmds = [{ id: 'go.north', text: 'geh nach Norden' }, { id: 'take.lamp', text: 'nimm die\nLampe' }, { id: 'x', text: '   ' }, { id: 'look', text: 'schau dich um' }];
    route(c, 'ai/intent', { json: { choice: 2 } });
    let r = await run(c, c.client.intent(c.pack, 'ich greife nach dem Licht', cmds, 'de'));
    assert.deepEqual(plain(r), { ok: true, command: 'take.lamp', code: '' });
    const raw = sent(c, 'ai/intent')[0].body;
    const b = sent(c, 'ai/intent')[0].json;
    assert.deepEqual(b.commands, ['geh nach Norden', 'nimm die Lampe', 'schau dich um']);
    assert.deepEqual(Object.keys(b).sort(), ['commands', 'locale', 'story', 'text', 'v']);
    for (const id of ['go.north', 'take.lamp', 'look']) assert.equal(raw.includes(id), false, 'no id travels: ' + id);
    route(c, 'ai/intent', { json: { choice: 3 } });
    assert.equal((await run(c, c.client.intent(c.pack, 'schau', cmds, 'de'))).command, 'look', 'skipped sentences do not shift the numbers');
    route(c, 'ai/intent', { json: { choice: 0 } });
    r = await run(c, c.client.intent(c.pack, 'blabla', cmds, 'de'));
    assert.deepEqual(plain(r), { ok: true, command: null, code: '' });
    route(c, 'ai/intent', { json: { choice: 9 } });
    r = await run(c, c.client.intent(c.pack, 'blabla', cmds, 'de'));
    assert.deepEqual(plain(r), { ok: false, command: null, code: 'invalid' });
    route(c, 'ai/intent', { json: { choice: 'zwei' } });
    assert.equal((await run(c, c.client.intent(c.pack, 'blabla', cmds, 'de'))).ok, false);
    c.client.reset();
    const n = sent(c, 'ai/intent').length;
    r = await run(c, c.client.intent(c.pack, 'x', [], 'de'));
    assert.deepEqual([r.ok, r.code, sent(c, 'ai/intent').length], [false, 'invalid_request', n]);
    const many = Array.from({ length: 60 }, (_, i) => ({ id: 'c' + i, text: 'befehl ' + i }));
    route(c, 'ai/intent', { json: { choice: 48 } });
    r = await run(c, c.client.intent(c.pack, 'viel', many, 'de'));
    assert.deepEqual([r.command, sent(c, 'ai/intent')[n].json.commands.length], ['c47', 48]);
});

await check('speak passes the headers on, needs no AI and leaves the breaker alone', async () => {
    const c = setup();
    route(c, 'meta', { reject: 'down' });
    await run(c, c.client.refresh('de'));
    assert.equal(c.client.usable(), false);
    route(c, 'narrate', { bytes: [7, 8, 9], headers: { 'Content-Type': 'audio/mpeg', 'X-Saga-Parts': '3', 'X-Saga-Cached': '1' } });
    const vars = { meters: { mut: 2 }, records: { buch: 'ehrlich' }, known: ['zeichen.a'], secret: 'no' };
    let r = await run(c, c.client.speak(c.pack, { key: 'saga.valfix.place.steg.desc', vars }, 0, 'de'));
    assert.deepEqual([r.ok, r.parts, r.cached, r.code], [true, 3, true, '']);
    assert.deepEqual(Array.from(new Uint8Array(r.value)), [7, 8, 9]);
    assert.deepEqual(sent(c, 'narrate')[0].json, { story: 'valfix', v: 1, locale: 'de', key: 'saga.valfix.place.steg.desc', part: 0, vars: { meters: { mut: 2 }, records: { buch: 'ehrlich' }, known: ['zeichen.a'] } });
    await run(c, c.client.speak(c.pack, { ai: '5f0c1a', n: 1 }, 2, 'de'));
    assert.deepEqual(sent(c, 'narrate')[1].json, { story: 'valfix', v: 1, locale: 'de', ai: '5f0c1a', n: 1, part: 2 });
    route(c, 'narrate', { status: 204, headers: { 'X-Saga-Parts': '0' } });
    r = await run(c, c.client.speak(c.pack, { key: 'k', vars: {} }, 0, 'de'));
    assert.deepEqual([r.ok, r.value, r.parts], [true, null, 0]);
    for (const [status, code] of [[404, 'unknown_text'], [429, 'daily_limit'], [422, 'language'], [503, 'not_configured'], [502, 'tts_failed'], [403, 'narrator_off']]) {
        route(c, 'narrate', { status, code });
        r = await run(c, c.client.speak(c.pack, { ai: 'gone', n: 0 }, 0, 'de'));
        assert.deepEqual([r.ok, r.code, r.value], [false, code, null]);
    }
    assert.equal(c.client.state().narrator.available, false, 'speak itself does not mark the narrator: the narrator decides');
    await online(c);
    assert.equal(c.client.state().narrator.available, true);
    route(c, 'narrate', { reject: 'down' });
    r = await run(c, c.client.speak(c.pack, { ai: 'x', n: 0 }, 0, 'de'));
    assert.deepEqual([r.ok, r.code], [false, 'network']);
    for (let i = 0; i < 4; i += 1) await run(c, c.client.speak(c.pack, { ai: 'x', n: 0 }, 0, 'de'));
    assert.equal(c.client.usable(), true, 'failed speech never opens the breaker');
    assert.equal(c.client.state().narrator.available, true, 'and does not mark the narrator');
    const n = sent(c, 'narrate').length;
    for (const [ref, part] of [[{}, 0], [{ key: 'a', ai: 'b' }, 0], [{ key: 'a' }, 64], [{ key: 'a' }, -1], [{ key: 'a' }, 1.5], [{ ai: 'a' }, 0], [null, 0]]) {
        r = await run(c, c.client.speak(c.pack, ref, part, 'de'));
        assert.deepEqual([r.ok, r.code], [false, 'invalid_request']);
    }
    assert.equal(sent(c, 'narrate').length, n);
});

await check('models and setModel, with the codes of the server', async () => {
    const c = setup();
    const doc = { choice: { provider: '', model: '' }, default: { provider: 'p', model: 'm' }, fallback: false, providers: [] };
    route(c, 'ai/model', { json: doc });
    let r = await run(c, c.client.models());
    assert.deepEqual(plain(r), { ok: true, value: doc, code: '' });
    assert.equal(sent(c, 'ai/model')[0].method, 'GET');
    r = await run(c, c.client.setModel({ provider: 'openrouter', model: 'x', extra: 1 }));
    assert.equal(sent(c, 'ai/model')[1].method, 'PUT');
    assert.deepEqual(sent(c, 'ai/model')[1].json, { provider: 'openrouter', model: 'x' });
    assert.equal(r.ok, true);
    route(c, 'ai/model', { status: 403, code: 'admin_required' });
    r = await run(c, c.client.models());
    assert.deepEqual(plain(r), { ok: false, value: null, code: 'admin_required' });
    route(c, 'ai/model', { status: 422, code: 'model_unavailable' });
    assert.equal((await run(c, c.client.setModel({ provider: 'gone', model: '' }))).code, 'model_unavailable');
    route(c, 'ai/model', { hang: true });
    assert.equal((await run(c, c.client.models(), 8000)).code, 'timeout');
    for (let i = 0; i < 4; i += 1) {
        route(c, 'ai/model', { status: 502, code: 'provider' });
        await run(c, c.client.models());
    }
    await online(c);
    assert.equal(c.client.usable(), true, 'model calls never open the breaker');
});

await check('dispose aborts what is running; the app closing does too', async () => {
    for (const how of ['dispose', 'signal']) {
        const c = setup();
        await online(c);
        route(c, 'ai/window', { hang: true });
        route(c, 'narrate', { hang: true });
        const a = c.client.window(c.pack, c.state, PLAN, 'de');
        const b = c.client.speak(c.pack, { ai: 'x', n: 0 }, 0, 'de');
        await c.env.settle();
        if (how === 'dispose') c.client.dispose();
        else c.ctl.abort();
        const [ra, rb] = [await a, await b];
        assert.deepEqual([ra.ok, ra.code, rb.ok, rb.code], [false, 'abort', false, 'abort'], how);
        if (how === 'dispose') assert.equal(c.client.usable(), false);
        c.client.dispose();
        c.client.dispose();
        assert.equal(c.env.pendingTimers(), 0, how + ': no timer is left');
    }
    const c = setup();
    await online(c);
    route(c, 'ai/window', { status: 502, code: 'provider' });
    for (let i = 0; i < 3; i += 1) await run(c, c.client.window(c.pack, c.state, PLAN, 'de'));
    assert.equal(c.env.pendingTimers(), 1, 'the cool-down timer');
    c.client.dispose();
    assert.equal(c.env.pendingTimers(), 0, 'dispose cancels it');
});

summary();
```

- [ ] **Step 10: Run it and see it fail**

The module is still the stub of Task 1.

Run: `node scripts/test-aura-saga-ai.mjs`

Expected: FAIL (exit code not 0). The output contains a line like: `FAIL client state: offline before the first answer, then the reasons of meta`

- [ ] **Step 11: Write `ai-client.js`**

File: `ui/js/desktop/apps/aura-saga/ai-client.js`

```js
/* AuraSaga ai-client: the calls to /api/desktop/aura-saga/, client validation, availability, the breaker. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    // Longer than the server's deadlines (45 s, 12 s, 8 s) so that the server's own code arrives first.
    const TIMEOUT = { window: 50000, talk: 14000, intent: 10000, meta: 8000, narrate: 50000, model: 8000 };
    const BREAKER_LIMIT = 3;
    const COOL_DOWN_MS = 180000;
    const MAX_SEEN = 600;
    const MAX_TALK_CHARS = 300;
    const MAX_TURNS = 8;
    const MAX_TURN_CHARS = 1280;
    const MAX_COMMANDS = 48;
    const MAX_COMMAND_CHARS = 120;
    const MAX_PART = 63;
    const MAX_MODEL_CHARS = 200;
    const REASONS = ['disabled', 'no_model', 'budget', 'daily_limit', 'not_configured', 'language', 'offline', 'paused'];
    const COUNTED = ['network', 'timeout', 'too_large', 'invalid', 'provider', 'busy'];
    const SPENT = ['ai_off', 'no_model', 'budget', 'daily_limit'];
    const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
    const SEEN_RE = /^(beat|topic):/;
    const ERROR_CODES = { timeout: 'timeout', abort: 'abort', network: 'network', json: 'invalid', size: 'invalid', type: 'invalid', path: 'invalid_request' };

    function isObj(v) {
        return !!v && typeof v === 'object' && !Array.isArray(v);
    }

    function reasonOf(code) {
        if (code === 'ai_off' || code === 'narrator_off') return 'disabled';
        if (code === 'no_model' || code === 'budget' || code === 'daily_limit' || code === 'not_configured' || code === 'language') return code;
        return 'offline';
    }

    // The code of a failed net result: the server's own, else one made from the transport error.
    function codeOf(r) {
        if (r.code) return r.code;
        if (r.error === 'http') return 'http';
        return Object.prototype.hasOwnProperty.call(ERROR_CODES, r.error) ? ERROR_CODES[r.error] : 'network';
    }

    // One line of at most `max` characters, or ''.
    function oneLine(text, max) {
        if (typeof text !== 'string') return '';
        return Array.from(text.replace(/\s+/g, ' ').trim()).slice(0, max).join('');
    }

    function textOf(v, max) {
        return typeof v === 'string' ? Array.from(v).slice(0, max).join('') : '';
    }

    function offline() {
        return {
            ai: { available: false, reason: 'offline', model: '', fallback: false },
            narrator: { available: false, reason: 'offline', local: false },
            admin: false, readonly: false
        };
    }

    // The part of a `meta` answer that this client uses, cleaned.
    function readMeta(v) {
        const out = offline();
        if (!isObj(v)) return out;
        const ai = isObj(v.ai) ? v.ai : {};
        const nr = isObj(v.narrator) ? v.narrator : {};
        const aiOn = ai.available === true && ai.enabled !== false;
        const nrOn = nr.available === true && nr.enabled !== false;
        out.ai = {
            available: aiOn,
            reason: aiOn ? '' : (REASONS.indexOf(ai.reason) >= 0 ? ai.reason : 'offline'),
            model: textOf(ai.model, MAX_MODEL_CHARS),
            fallback: ai.fallback === true
        };
        out.narrator = {
            available: nrOn,
            reason: nrOn ? '' : (REASONS.indexOf(nr.reason) >= 0 ? nr.reason : 'offline'),
            local: nr.local === true
        };
        out.admin = v.admin === true;
        out.readonly = v.readonly === true;
        return out;
    }

    function create(session) {
        const kit = SG.kit;
        const net = SG.net;
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        let meta = offline();
        let breaker = SG.director.createBreaker(BREAKER_LIMIT);
        let cancelCool = null;
        let disposed = false;
        let refreshSeq = 0;

        if (controller && session && session.signal && typeof session.signal.addEventListener === 'function') {
            if (session.signal.aborted) controller.abort();
            else session.signal.addEventListener('abort', function () { controller.abort(); });
        }

        function opts(timeoutMs) {
            return { timeoutMs: timeoutMs, signal: controller ? controller.signal : undefined };
        }

        function state() {
            const out = {
                ai: Object.assign({}, meta.ai), narrator: Object.assign({}, meta.narrator),
                admin: meta.admin, readonly: meta.readonly
            };
            if (breaker.isOpen()) {
                out.ai.available = false;
                out.ai.reason = 'paused';
            }
            return out;
        }

        function usable() {
            return !disposed && !!(session && session.settings && session.settings.ai) && meta.ai.available && !breaker.isOpen();
        }

        function unavailable(what, code) {
            if (what !== 'ai' && what !== 'narrator') return;
            meta[what] = Object.assign({}, meta[what], { available: false, reason: reasonOf(code) });
        }

        function stopCool() {
            if (cancelCool) cancelCool();
            cancelCool = null;
        }

        function reset() {
            stopCool();
            breaker = SG.director.createBreaker(BREAKER_LIMIT);
        }

        function countFailure() {
            breaker.fail();
            if (breaker.isOpen() && !cancelCool && !disposed) {
                cancelCool = kit.clock.after(COOL_DOWN_MS, function () {
                    cancelCool = null;
                    breaker = SG.director.createBreaker(BREAKER_LIMIT);
                });
            }
        }

        // What a failed AI call does to the availability and to the breaker. `abort` and `withheld` do neither.
        function noteFailure(code, status) {
            if (code === 'abort' || code === 'withheld') return;
            if (SPENT.indexOf(code) >= 0) unavailable('ai', code);
            else if (COUNTED.indexOf(code) >= 0 || (code === 'http' && status >= 500)) countFailure();
            else if (code === 'http') unavailable('ai', code);
        }

        function refresh(locale) {
            refreshSeq += 1;
            const mine = refreshSeq;
            const target = net.paths.api('meta', { locale: locale });
            return net.send(target || net.paths.api('meta'), null, Object.assign({ method: 'GET' }, opts(TIMEOUT.meta))).then(function (r) {
                if (mine === refreshSeq && !disposed) meta = r.ok ? readMeta(r.value) : offline();
                return state();
            });
        }

        function refused(code) {
            return Promise.resolve({ ok: false, value: null, code: code });
        }

        function digestOf(pack, st) {
            const d = SG.state.digest(pack, st);
            d.seen = d.seen.filter(function (k) { return SEEN_RE.test(k); }).slice(-MAX_SEEN);
            return d;
        }

        function head(pack, locale) {
            return { story: pack.id, v: pack.v, locale: locale };
        }

        // Sends `body` to an AI route. `accept(value)` is the validator; it returns { ok, value }.
        function call(name, body, timeoutMs, accept) {
            if (!usable()) return refused('unavailable');
            return net.send(net.paths.api(name), body, opts(timeoutMs)).then(function (r) {
                if (!r.ok) {
                    const code = codeOf(r);
                    noteFailure(code, r.status);
                    return { ok: false, value: null, code: code };
                }
                const checked = accept(r.value);
                if (!checked.ok) {
                    countFailure();
                    return { ok: false, value: null, code: 'invalid' };
                }
                breaker.ok();
                return { ok: true, value: checked.value, code: '' };
            });
        }

        function idOf(raw) {
            return isObj(raw) && typeof raw.id === 'string' && ID_RE.test(raw.id) ? raw.id : '';
        }

        function askWindow(pack, st, plan, locale) {
            const body = head(pack, locale);
            body.window = plan.window;
            body.instance = plan.instance;
            body.digest = digestOf(pack, st);
            return call('ai/window', body, TIMEOUT.window, function (raw) {
                const v = SG.aiValidate.window(pack, plan.window, raw, locale);
                if (!v.ok) return { ok: false };
                v.value.id = idOf(raw);
                return { ok: true, value: v.value };
            });
        }

        function turns(history) {
            const out = [];
            (Array.isArray(history) ? history : []).forEach(function (h) {
                const text = isObj(h) && typeof h.text === 'string' ? textOf(h.text.trim(), MAX_TURN_CHARS) : '';
                if (text && (h.who === 'you' || h.who === 'them')) out.push({ who: h.who, text: text });
            });
            return out.slice(-MAX_TURNS);
        }

        function talk(pack, st, person, text, history, locale) {
            const said = oneLine(text, MAX_TALK_CHARS);
            if (!said) return refused('invalid_request');
            const body = head(pack, locale);
            body.person = person;
            body.text = said;
            body.history = turns(history);
            body.digest = digestOf(pack, st);
            return call('ai/talk', body, TIMEOUT.talk, function (raw) {
                const v = SG.aiValidate.talk(pack, person, raw, locale);
                if (!v.ok) return { ok: false };
                v.value.id = idOf(raw);
                return { ok: true, value: v.value };
            });
        }

        // Only the sentences travel; the answer is a number that maps back to the id kept here.
        function intent(pack, text, commands, locale) {
            const said = oneLine(text, MAX_TALK_CHARS);
            const ids = [];
            const sentences = [];
            (Array.isArray(commands) ? commands : []).forEach(function (c) {
                const s = isObj(c) ? oneLine(c.text, MAX_COMMAND_CHARS) : '';
                if (s && sentences.length < MAX_COMMANDS) {
                    ids.push(c.id);
                    sentences.push(s);
                }
            });
            if (!said || !sentences.length) return Promise.resolve({ ok: false, command: null, code: 'invalid_request' });
            const body = head(pack, locale);
            body.text = said;
            body.commands = sentences;
            return call('ai/intent', body, TIMEOUT.intent, function (raw) {
                const v = SG.aiValidate.intent(raw, sentences.length);
                return v.ok ? { ok: true, value: v.value.choice } : { ok: false };
            }).then(function (r) {
                if (!r.ok) return { ok: false, command: null, code: r.code };
                return { ok: true, command: r.value > 0 ? ids[r.value - 1] : null, code: '' };
            });
        }

        function varsOf(v) {
            const out = {};
            if (!isObj(v)) return out;
            if (isObj(v.meters)) out.meters = v.meters;
            if (isObj(v.records)) out.records = v.records;
            if (Array.isArray(v.known)) out.known = v.known;
            return out;
        }

        // The narrator's call. It works whether or not the AI is usable and never touches the breaker.
        function speak(pack, ref, part, locale) {
            const none = { ok: false, value: null, parts: 0, cached: false, code: 'invalid_request' };
            if (!isObj(ref) || !Number.isInteger(part) || part < 0 || part > MAX_PART) return Promise.resolve(none);
            const body = head(pack, locale);
            if (typeof ref.key === 'string' && ref.ai === undefined) {
                body.key = ref.key;
                body.part = part;
                body.vars = varsOf(ref.vars);
            } else if (typeof ref.ai === 'string' && ref.key === undefined && Number.isInteger(ref.n)) {
                body.ai = ref.ai;
                body.n = ref.n;
                body.part = part;
            } else {
                return Promise.resolve(none);
            }
            return net.speech(net.paths.api('narrate'), body, opts(TIMEOUT.narrate)).then(function (r) {
                if (!r.ok) return { ok: false, value: null, parts: 0, cached: false, code: codeOf(r) };
                return { ok: true, value: r.value, parts: r.parts, cached: r.cached, code: '' };
            });
        }

        function wrapped(r) {
            return r.ok ? { ok: true, value: r.value, code: '' } : { ok: false, value: null, code: codeOf(r) };
        }

        function models() {
            return net.send(net.paths.api('ai/model'), null, Object.assign({ method: 'GET' }, opts(TIMEOUT.model))).then(wrapped);
        }

        function setModel(choice) {
            const c = isObj(choice) ? choice : {};
            const body = { provider: textOf(c.provider, MAX_MODEL_CHARS), model: textOf(c.model, MAX_MODEL_CHARS) };
            return net.send(net.paths.api('ai/model'), body, Object.assign({ method: 'PUT' }, opts(TIMEOUT.model))).then(wrapped);
        }

        function dispose() {
            disposed = true;
            stopCool();
            if (controller) controller.abort();
        }

        return {
            refresh: refresh, state: state, unavailable: unavailable, usable: usable, reset: reset,
            window: askWindow, talk: talk, intent: intent, speak: speak, models: models, setModel: setModel, dispose: dispose
        };
    }

    SG.aiClient = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 12: Run the suite**

Run: `node scripts/test-aura-saga-ai.mjs`

Expected: exit code 0 and 10 lines that start with `PASS`.

- [ ] **Step 13: Run the whole AuraSaga chain and the Go guards**

Run: `npm run test:aura-saga`

Expected: exit code 0 and 316 lines that start with `PASS`.

Run: `go test ./ui -run "(?i)(AuraSaga)" -count=1`

Expected: exit code 0. The output ends with a line that starts with `ok` and names `aurago/ui`.

- [ ] **Step 14: Commit**

Run the graph check of section 0 first. `git diff --cached --name-only` must list only files of this task.

```bash
git add scripts/test-aura-saga-validate.mjs scripts/test-aura-saga-dom.mjs scripts/test-aura-saga-ai.mjs scripts/aura-saga-dom-kit.mjs ui/js/desktop/apps/aura-saga/ai-validate.js ui/js/desktop/apps/aura-saga/net.js ui/js/desktop/apps/aura-saga/ai-client.js
git diff --cached --name-only
git commit -m "feat(aura-saga): AI client with validation and circuit breaker" -m "Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" -- scripts/test-aura-saga-validate.mjs scripts/test-aura-saga-dom.mjs scripts/test-aura-saga-ai.mjs scripts/aura-saga-dom-kit.mjs ui/js/desktop/apps/aura-saga/ai-validate.js ui/js/desktop/apps/aura-saga/net.js ui/js/desktop/apps/aura-saga/ai-client.js
```
