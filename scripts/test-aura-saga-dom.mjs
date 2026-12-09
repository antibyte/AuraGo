// AuraSaga dom suite: kit.js and net.js against the fake browser of aura-saga-dom-kit.mjs.
import assert from 'node:assert/strict';
import { loadCore, check, summary } from './aura-saga-test-kit.mjs';
import { loadApp } from './aura-saga-dom-kit.mjs';

const j = (v) => JSON.parse(JSON.stringify(v));

await check('kit.el sets class and text only; attr allow-list', () => {
    // loading kit and net needs no document: the core sandbox has none
    const bare = loadCore(['kit', 'net']);
    assert.equal(typeof bare.kit.el, 'function');
    assert.equal(typeof bare.net.json, 'function');

    const { SG, env } = loadApp(['kit']);
    const { kit } = SG;
    const node = kit.el('div', 'sg-a sg-b', '<b>x</b>');
    assert.equal(node.className, 'sg-a sg-b');
    assert.equal(node.textContent, '<b>x</b>');
    assert.equal(node.children.length, 0);
    assert.equal(kit.el('div', 'sg-ok "bad" x<y').className, 'sg-ok');
    assert.equal(kit.el('script', 'sg-x').tagName, 'DIV');
    assert.equal(kit.el('button', 'sg-btn', 0).textContent, '0');
    assert.equal(kit.el('span').className, '');

    for (const [name, value] of [['aria-label', 'Karte'], ['data-sg-id', 'bank'], ['data-sg-kind', 'thing'], ['role', 'img'],
        ['tabindex', 0], ['maxlength', 200], ['placeholder', '...'], ['lang', 'de'], ['dir', 'ltr'], ['width', 10]]) {
        assert.equal(kit.attr(node, name, value), true, name);
        assert.equal(node.getAttribute(name), String(value), name);
    }
    for (const name of ['onclick', 'style', 'id', 'href', 'src', 'srcdoc', 'data-x', 'aria-', 'data-sg-', 'formaction']) {
        assert.equal(kit.attr(node, name, 'x'), false, name);
        assert.equal(node.getAttribute(name), null, name);
    }
    kit.attr(node, 'disabled', true);
    assert.equal(node.getAttribute('disabled'), '');
    kit.attr(node, 'disabled', false);
    assert.equal(node.hasAttribute('disabled'), false);
    kit.attr(node, 'aria-hidden', true);
    assert.equal(node.getAttribute('aria-hidden'), 'true');
    kit.attr(node, 'aria-hidden', null);
    assert.equal(node.hasAttribute('aria-hidden'), false);
    assert.equal(kit.attr(node, 'data-sg-id', 'x'.repeat(900)), true);
    assert.equal(node.getAttribute('data-sg-id').length, 400);

    node.appendChild(kit.el('span'));
    kit.clear(node);
    assert.equal(node.childNodes.length, 0);
    const c = kit.canvas(100.7, 50);
    assert.equal(c.tagName, 'CANVAS');
    assert.deepEqual([c.width, c.height], [100, 50]);
    assert.deepEqual([kit.canvas(99999, -3).width, kit.canvas(99999, -3).height], [4096, 1]);

    // listeners: removed by off and by the signal
    const ctl = new AbortController();
    let hits = 0;
    const off = kit.on(node, 'click', () => { hits += 1; }, ctl.signal);
    env.fire(node, 'click');
    off();
    env.fire(node, 'click');
    assert.equal(hits, 1);
    kit.on(node, 'input', () => { hits += 10; }, ctl.signal);
    ctl.abort();
    env.fire(node, 'input');
    assert.equal(hits, 1);
    assert.equal(kit.on(node, 'input', () => { hits += 10; }, ctl.signal)(), undefined);
    env.fire(node, 'input');
    assert.equal(hits, 1);
});

await check('fake clock drives after and frame', async () => {
    const { SG, env } = loadApp(['kit']);
    const { kit } = SG;
    const log = [];
    kit.clock.after(100, () => log.push('a'));
    const cancel = kit.clock.after(50, () => log.push('b'));
    kit.clock.after(0, () => log.push('z'));
    cancel();
    env.advance(99);
    assert.deepEqual(log, ['z']);
    env.advance(1);
    assert.deepEqual(log, ['z', 'a']);

    // frames: vsync every 16.67 ms; the callback gets a growing, fractional timestamp on the scale of clock.now()
    const stamps = [];
    const loop = () => kit.clock.frame((ts) => { stamps.push(ts); if (stamps.length < 4) loop(); });
    const t0 = kit.clock.now();
    loop();
    assert.equal(env.pendingFrames(), 1);
    env.advance(10);
    assert.equal(stamps.length, 0);
    env.frames(5);
    assert.equal(stamps.length, 4);
    assert.ok(stamps[1] - stamps[0] > 16 && stamps[1] - stamps[0] < 17.5);
    assert.ok(stamps[0] > t0);
    assert.equal(env.pendingFrames(), 0);
    const stop = kit.clock.frame(() => log.push('never'));
    stop();
    env.frames(2);
    assert.ok(!log.includes('never'));
    assert.equal(env.frameRequests, 5);

    // now() is wall time with the origin of the fake clock; random is seeded
    assert.ok(Math.abs(kit.clock.now() - t0 - (env.now() - 100)) < 1e-3);
    const a = kit.random();
    assert.ok(a >= 0 && a < 1);
    assert.notEqual(kit.random(), a);
    assert.equal(loadApp(['kit']).SG.kit.random(), a);

    // motion: setting wins, 'system' follows the media query, and changes are reported
    assert.equal(kit.reduced({ motion: 'reduced' }), true);
    assert.equal(kit.reduced({ motion: 'full' }), false);
    assert.equal(kit.reduced({ motion: 'system' }), false);
    // the desktop's animations switch counts as reduced motion while the setting is 'system'
    env.document.body.dataset.animations = 'false';
    assert.equal(kit.reduced({ motion: 'system' }), true);
    assert.equal(kit.reduced({ motion: 'full' }), false);
    assert.equal(kit.reduced({ motion: 'reduced' }), true);
    delete env.document.body.dataset.animations;
    assert.equal(kit.reduced({ motion: 'system' }), false);
    // kit.date never throws: an out-of-range timestamp gives an empty string
    for (const bad of [1e20, -1e20, 8.64e15 + 1, NaN, Infinity, '5', null]) assert.equal(kit.date(bad), '', String(bad));
    assert.notEqual(kit.date(1785000000000), '');
    const seen = [];
    const ctl = new AbortController();
    kit.onMotion((r) => seen.push(r), ctl.signal);
    env.setMedia('prefers-reduced-motion: reduce', true);
    assert.equal(kit.reduced({ motion: 'system' }), true);
    assert.equal(kit.reduced({ motion: 'full' }), false);
    ctl.abort();
    env.setMedia('prefers-reduced-motion: reduce', false);
    assert.deepEqual(seen, [true]);

    // activity: reported at the start, on a shell change (poll) and on visibilitychange; stop ends it
    const root = env.mount('sg-app');
    const states = [];
    const stopWatch = kit.watchActive(env.shell, root, (on) => states.push(on));
    assert.deepEqual(states, [true]);
    env.setActive(false);
    env.advance(399);
    assert.deepEqual(states, [true]);
    env.advance(1);
    assert.deepEqual(states, [true, false]);
    env.setActive(true);
    env.setHidden(true);
    assert.deepEqual(states, [true, false]);
    env.setHidden(false);
    assert.deepEqual(states, [true, false, true]);
    env.hideWindow(root, true);
    env.advance(400);
    assert.deepEqual(states, [true, false, true, false]);
    stopWatch();
    env.hideWindow(root, false);
    env.advance(2000);
    assert.equal(states.length, 4);
    assert.equal(env.pendingTimers(), 0);

    // size observer
    const sizes = [];
    const stopSize = kit.observeSize(root, (w, h) => sizes.push([w, h]));
    env.advance(0);
    assert.deepEqual(sizes, [[1280, 800]]);
    env.resize(root, 900, 500);
    assert.deepEqual(sizes[1], [900, 500]);
    stopSize();
    env.resize(root, 100, 100);
    assert.equal(sizes.length, 2);

    assert.equal(typeof kit.date(1800000000000, 'de'), 'string');
    assert.ok(kit.date(1800000000000, 'de').length > 5);
    assert.equal(kit.date(NaN, 'de'), '');
    assert.equal(kit.root.document, env.document);
    await env.settle();
});

await check('net caps size, maps errors, never throws', async () => {
    const { SG, env } = loadApp(['kit', 'net'], { buildVersion: '1.2.3' });
    const { net } = SG;
    const get = async (url, opts, ms = 0) => {
        const p = net.json(url, opts);
        if (ms) env.advance(ms);
        await env.settle();
        return p;
    };

    env.json('/3d/aura-saga/v1/shelf.json', { v: 1, stories: [] });
    let r = await get(net.paths.shelf());
    assert.deepEqual(j(r), { ok: true, value: { v: 1, stories: [] }, status: 200, error: '' });
    const call = env.fetches[env.fetches.length - 1];
    assert.equal(call.url, '/3d/aura-saga/v1/shelf.json?v=1.2.3');
    assert.equal(call.opts.credentials, 'same-origin');

    env.route('/big.json', { text: JSON.stringify({ pad: 'x'.repeat(200) }) });
    r = await get(net.url('/big.json'), { maxChars: 100 });
    assert.deepEqual([r.ok, r.error], [false, 'size']);
    env.route('/header.json', { text: '{}', headers: { 'Content-Length': '999999999' } });
    r = await get(net.url('/header.json'));
    assert.deepEqual([r.ok, r.error], [false, 'size']);
    r = await get(net.url('/big.json'), { maxChars: 1000 });
    assert.equal(r.ok, true);

    r = await get(net.url('/missing.json'));
    assert.deepEqual([r.ok, r.error, r.status], [false, 'http', 404]);
    env.route('/busy.json', { status: 409, text: '{}' });
    const before = env.fetches.length;
    r = await get(net.url('/busy.json'));
    assert.deepEqual([r.ok, r.error, r.status], [false, 'http', 409]);
    assert.equal(env.fetches.length - before, 1);
    env.route('/bad.json', { text: '{"a":' });
    r = await get(net.url('/bad.json'));
    assert.deepEqual([r.ok, r.error], [false, 'json']);
    env.route('/down.json', { reject: 'offline' });
    r = await get(net.url('/down.json'));
    assert.deepEqual([r.ok, r.error], [false, 'network']);
    env.route('/slow.json', { hang: true });
    r = await get(net.url('/slow.json'), {}, 8000);
    assert.deepEqual([r.ok, r.error], [false, 'timeout']);
    const pending = (p) => {
        const s = { done: false };
        p.then(() => { s.done = true; });
        return s;
    };
    env.route('/slow2.json', { hang: true });
    let p = net.json(net.url('/slow2.json'), { timeoutMs: 500 });
    let s = pending(p);
    env.advance(499);
    await env.settle();
    assert.equal(s.done, false);
    env.advance(1);
    r = await p;
    assert.deepEqual([r.ok, r.error], [false, 'timeout']);

    const ctl = new AbortController();
    p = net.json(net.url('/slow2.json'), { signal: ctl.signal });
    await env.settle();
    ctl.abort();
    r = await p;
    assert.deepEqual([r.ok, r.error], [false, 'abort']);
    const count = env.fetches.length;
    r = await net.json(net.url('/slow2.json'), { signal: ctl.signal });
    assert.deepEqual([r.ok, r.error], [false, 'abort']);
    for (const bad of ['', null, undefined, 42, {}, 'https://evil.test/x.json', '//evil.test/x.json', 'x.json', '/a/../b.json', '/a b.json', '/x.json?w=1']) {
        r = await net.json(bad);
        assert.deepEqual([r.ok, r.error, r.value], [false, 'path', null], String(bad));
    }
    assert.equal(env.fetches.length, count);

    env.sandbox.fetch = () => { throw new Error('boom'); };
    r = await net.json(net.url('/x.json'));
    assert.deepEqual([r.ok, r.error], [false, 'network']);
    env.sandbox.fetch = () => Promise.resolve(null);
    r = await net.json(net.url('/x.json'));
    assert.equal(r.ok, false);
    env.sandbox.fetch = () => Promise.reject(new Error('boom'));
    r = await net.json(net.url('/x.json'));
    assert.deepEqual([r.ok, r.error], [false, 'network']);
    env.sandbox.fetch = (u, o) => env.globals.fetch(u, o);

    // images: size limit 4096, timeout 15 s, errors and bad paths without a request
    const art = (file) => net.paths.art('probe', file);
    const loadImage = async (url, opts) => {
        const q = net.image(url, opts);
        await env.settle();
        return q;
    };
    env.images.set('/3d/aura-saga/v1/probe/art/a.webp', { w: 1600, h: 900 });
    env.images.set('/3d/aura-saga/v1/probe/art/wide.webp', { w: 5000, h: 100 });
    env.images.set('/3d/aura-saga/v1/probe/art/slow.webp', { hang: true });
    r = await loadImage(art('a'));
    assert.deepEqual(Object.keys(r).sort(), ['error', 'ok', 'value']);
    assert.equal(r.ok, true);
    assert.equal(r.value.naturalWidth, 1600);
    assert.equal(env.images.requests[0], '/3d/aura-saga/v1/probe/art/a.webp?v=1.2.3');
    r = await loadImage(art('wide'));
    assert.deepEqual([r.ok, r.error, r.value], [false, 'size', null]);
    r = await loadImage(art('nothing'));
    assert.deepEqual([r.ok, r.error], [false, 'network']);
    p = net.image(art('slow'));
    s = pending(p);
    env.advance(14999);
    await env.settle();
    assert.equal(s.done, false);
    env.advance(1);
    r = await p;
    assert.deepEqual([r.ok, r.error], [false, 'timeout']);
    const requested = env.images.requests.length;
    for (const bad of ['', null, 'https://evil.test/a.webp', '//evil.test/a.webp', '/a/../b.webp']) {
        r = await net.image(bad);
        assert.deepEqual([r.ok, r.error], [false, 'path'], String(bad));
    }
    assert.equal(env.images.requests.length, requested);
    assert.equal(env.pendingTimers(), 0);
});

await check('net builds versioned same-origin paths only; bad ids give path error', () => {
    const { net } = loadApp(['kit', 'net']).SG;
    const { paths } = net;
    assert.equal(paths.shelf(), '/3d/aura-saga/v1/shelf.json?v=dev');
    assert.equal(paths.pack('probe', 'story'), '/3d/aura-saga/v1/probe/story.json?v=dev');
    assert.equal(paths.pack('probe', 'story.json'), paths.pack('probe', 'story'));
    assert.equal(paths.uiTable('de'), '/lang/aura-saga/de.json?v=dev');
    assert.equal(paths.storyTable('probe', 'de'), '/3d/aura-saga/v1/probe/text/de.json?v=dev');
    assert.equal(paths.art('probe', 'cover'), '/3d/aura-saga/v1/probe/art/cover.webp?v=dev');
    assert.equal(paths.art('probe', 'sheet_1.webp'), '/3d/aura-saga/v1/probe/art/sheet_1.webp?v=dev');
    assert.equal(paths.art('probe', 'atlas'), '/3d/aura-saga/v1/probe/art/atlas.json?v=dev');
    for (const code of ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh']) {
        assert.notEqual(paths.uiTable(code), '', code);
    }

    // every invalid part gives '' (json() then answers with the error path and sends no request)
    for (const story of ['', '../x', 'Probe', 'a/b', 'probe/..', 'a-b', 'a'.repeat(41), null, undefined, 7, {}]) {
        assert.equal(paths.pack(story, 'story'), '', String(story));
        assert.equal(paths.storyTable(story, 'de'), '', String(story));
        assert.equal(paths.art(story, 'cover'), '', String(story));
    }
    for (const file of ['', '../story', 'story/x', 'Story', 'story.json.bak', 'a b', null, 5]) assert.equal(paths.pack('probe', file), '', String(file));
    for (const file of ['', '../x', 'a/b', 'A', 'x.png', 'x.webp.exe', '.webp', 'a'.repeat(65), null, 5]) assert.equal(paths.art('probe', file), '', String(file));
    for (const code of ['', 'xx', 'DE', 'de-DE', '../de', 'de.json', 'e', null, 5]) {
        assert.equal(paths.uiTable(code), '', String(code));
        assert.equal(paths.storyTable('probe', code), '', String(code));
    }

    // url() keeps same-origin absolute paths, nothing else
    assert.equal(net.url('/x.json'), '/x.json?v=dev');
    assert.equal(net.url('/x.json?v=abc'), '/x.json?v=abc');
    for (const bad of ['https://a.test/x', '//a.test/x', 'x.json', '/a/../b', '/a\\b', '/a b', '/x.json?evil=1', '/x.json?v=a&w=1', '', null, 5]) {
        assert.equal(net.url(bad), '', String(bad));
    }

    // version: BUILD_VERSION when it matches the pattern, else dev. The real server hands out the id of its asset set
    // as build version (uiBuildVersion in internal/server/server_routes_ui.go), 64 hex characters, and answers 409 to
    // every other value of v: a limit below 64 characters makes every request of the app fail there.
    const setId = 'bc6862422c748f5df3e423fa035c99a461bd6805b2888fb9e82920b8b623303e';
    const longest = 'v'.repeat(128);
    for (const [value, want] of [['1.2.3', '1.2.3'], ['rc-2_x', 'rc-2_x'], [setId, setId], [longest, longest], ['a b', 'dev'], ['<x>', 'dev'], ['v'.repeat(129), 'dev'], ['', 'dev'], [12, 'dev']]) {
        const app = loadApp(['kit', 'net'], { buildVersion: value });
        assert.equal(app.SG.net.paths.shelf(), '/3d/aura-saga/v1/shelf.json?v=' + want, String(value));
        assert.equal(app.SG.net.paths.uiTable('de'), '/lang/aura-saga/de.json?v=' + want, String(value));
    }
    // a path that already carries its version keeps it under the same rule
    assert.equal(net.url('/x.json?v=' + setId), '/x.json?v=' + setId);
    assert.equal(net.url('/x.json?v=' + 'v'.repeat(129)), '');
});

await check('net.paths.api, send and speech: paths, bodies, codes, audio, timeouts', async () => {
    const { SG, env } = loadApp(['kit', 'net'], { buildVersion: '1.2.3' });
    const { net } = SG;
    const api = net.paths.api;
    assert.equal(api('ai/window'), '/api/desktop/aura-saga/ai/window');
    assert.equal(api('meta', { locale: 'de' }), '/api/desktop/aura-saga/meta?locale=de');
    assert.equal(api('meta'), '/api/desktop/aura-saga/meta');
    for (const [name, query] of [['nope'], ['../x'], [''], [null], ['meta', { locale: 'xx' }], ['meta', { locale: 'de', a: 1 }], ['ai/talk', { locale: 'de' }], ['meta', 'de']]) {
        assert.equal(api(name, query), '', String(name) + JSON.stringify(query));
    }
    const run = async (p, ms) => {
        if (ms) env.advance(ms);
        await env.settle();
        return p;
    };
    const W = api('ai/window');

    env.json(W, { id: 'a1', paragraphs: ['x'] });
    let r = await run(net.send(W, { story: 'probe', n: 1 }));
    assert.deepEqual(j(r), { ok: true, value: { id: 'a1', paragraphs: ['x'] }, status: 200, error: '', code: '' });
    let call = env.requests('/api/desktop/aura-saga/ai/window')[0];
    assert.deepEqual([call.url, call.method, call.opts.credentials], [W, 'POST', 'same-origin']);
    assert.equal(call.headers['content-type'], 'application/json');
    assert.deepEqual(call.json, { story: 'probe', n: 1 });

    env.route(api('ai/model'), { json: { choice: {} } });
    r = await run(net.send(api('ai/model'), { provider: '', model: '' }, { method: 'PUT' }));
    assert.equal(env.fetches[env.fetches.length - 1].method, 'PUT');
    r = await run(net.send(api('ai/model'), null, { method: 'GET' }));
    call = env.fetches[env.fetches.length - 1];
    assert.deepEqual([call.method, call.body, 'content-type' in call.headers], ['GET', undefined, false]);
    for (const method of ['DELETE', 'post', 'PATCH']) {
        const n = env.fetches.length;
        r = await run(net.send(W, {}, { method }));
        assert.deepEqual([r.ok, r.error, env.fetches.length], [false, 'path', n], method);
    }

    for (const [status, code] of [[429, 'budget'], [403, 'ai_off'], [413, 'too_large'], [502, 'invalid']]) {
        env.route(W, { status, code });
        r = await run(net.send(W, {}));
        assert.deepEqual([r.ok, r.status, r.error, r.code, r.value], [false, status, 'http', code, null]);
    }
    env.route(W, { status: 500, text: 'not json' });
    r = await run(net.send(W, {}));
    assert.deepEqual([r.ok, r.status, r.code], [false, 500, '']);
    env.route(W, { status: 400, json: { error: 'x', code: 'Bad Code!' } });
    r = await run(net.send(W, {}));
    assert.equal(r.code, '', 'a code outside the pattern is dropped');
    env.route(W, { status: 204 });
    r = await run(net.send(W, {}));
    assert.deepEqual([r.ok, r.value, r.status], [true, null, 204]);
    env.route(W, { text: '{"a":' });
    r = await run(net.send(W, {}));
    assert.deepEqual([r.ok, r.error], [false, 'json']);
    env.route(W, { text: JSON.stringify({ pad: 'x'.repeat(200) }) });
    r = await run(net.send(W, {}, { maxChars: 100 }));
    assert.deepEqual([r.ok, r.error], [false, 'size']);
    env.route(W, { reject: 'offline' });
    r = await run(net.send(W, {}));
    assert.deepEqual([r.ok, r.error, r.code], [false, 'network', '']);
    env.route(W, { hang: true });
    r = await run(net.send(W, {}, { timeoutMs: 500 }), 500);
    assert.deepEqual([r.ok, r.error, r.code], [false, 'timeout', '']);
    const ctl = new AbortController();
    const p = net.send(W, {}, { signal: ctl.signal });
    await env.settle();
    ctl.abort();
    r = await p;
    assert.deepEqual([r.ok, r.error], [false, 'abort']);

    // speech
    const N = api('narrate');
    env.route(N, { bytes: [1, 2, 3, 4], headers: { 'Content-Type': 'audio/mpeg', 'X-Saga-Parts': '3', 'X-Saga-Cached': '1' } });
    r = await run(net.speech(N, { part: 0 }));
    assert.equal(r.ok, true);
    assert.deepEqual([r.parts, r.cached, r.status, r.error, r.code], [3, true, 200, '', '']);
    assert.deepEqual(Array.from(new Uint8Array(r.value)), [1, 2, 3, 4]);
    assert.equal(env.fetches[env.fetches.length - 1].headers.accept.indexOf('audio/') >= 0, true);
    env.route(N, { bytes: [9], headers: { 'content-type': 'audio/wav', 'X-Saga-Parts': '1' } });
    r = await run(net.speech(N, {}));
    assert.deepEqual([r.ok, r.parts, r.cached], [true, 1, false]);
    env.route(N, { status: 204, headers: { 'X-Saga-Parts': '0' } });
    r = await run(net.speech(N, {}));
    assert.deepEqual(j(r), { ok: true, value: null, parts: 0, cached: false, status: 204, error: '', code: '' });
    env.route(N, { bytes: [1], headers: { 'Content-Type': 'text/html' } });
    r = await run(net.speech(N, {}));
    assert.deepEqual([r.ok, r.error, r.value], [false, 'type', null]);
    env.route(N, { bytes: [1], headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(8 * 1024 * 1024 + 1) } });
    r = await run(net.speech(N, {}));
    assert.deepEqual([r.ok, r.error], [false, 'size']);
    env.route(N, { status: 422, code: 'language' });
    r = await run(net.speech(N, {}));
    assert.deepEqual([r.ok, r.status, r.code, r.parts, r.value], [false, 422, 'language', 0, null]);
    env.route(N, { hang: true });
    r = await run(net.speech(N, {}, { timeoutMs: 800 }), 800);
    assert.deepEqual([r.ok, r.error, r.parts], [false, 'timeout', 0]);
    r = await run(net.speech(N, {}, { method: 'GET' }));
    assert.equal(r.error, 'path', 'speech is never a GET');
    r = await run(net.speech('https://evil.test/x', {}));
    assert.equal(r.error, 'path');
});

await check('net.paths.audio and net.bytes: names, caps, OggS, timeout, abort', async () => {
    const { SG, env } = loadApp(['kit', 'net'], { buildVersion: '1.2.3' });
    const { net } = SG;
    assert.equal(net.paths.audio('probe', 'audio/thema.ogg'), '/3d/aura-saga/v1/probe/audio/thema.ogg?v=1.2.3');
    assert.equal(net.paths.audio('probe', 'audio/a_b-1.ogg'), '/3d/aura-saga/v1/probe/audio/a_b-1.ogg?v=1.2.3');
    for (const file of ['', 'thema.ogg', 'audio/thema.mp3', 'audio/../x.ogg', 'audio/A.ogg', 'audio/.ogg', 'audio/a/b.ogg', '/audio/a.ogg',
        'audio/' + 'a'.repeat(65) + '.ogg', null, 5]) assert.equal(net.paths.audio('probe', file), '', String(file));
    for (const story of ['', 'Bad', '../x', null]) assert.equal(net.paths.audio(story, 'audio/thema.ogg'), '', String(story));

    const run = async (p, ms) => {
        if (ms) env.advance(ms);
        await env.settle();
        return p;
    };
    const P = '/3d/aura-saga/v1/probe/audio/thema.ogg';
    const U = net.paths.audio('probe', 'audio/thema.ogg');
    const OGG = [0x4f, 0x67, 0x67, 0x53, 1, 2, 3];
    env.route(P, { bytes: OGG, headers: { 'Content-Type': 'text/plain' } });
    let r = await run(net.bytes(U));
    assert.deepEqual([r.ok, r.status, r.error], [true, 200, '']);
    assert.deepEqual(Array.from(new Uint8Array(r.value)), OGG, 'the content type is not checked');
    const call = env.fetches[env.fetches.length - 1];
    assert.deepEqual([call.url, call.method, call.opts.credentials], [U, 'GET', 'same-origin']);
    r = await run(net.bytes(P));
    assert.equal(r.ok, true, 'a bare path gets the version');

    env.route(P, { bytes: [0x52, 0x49, 0x46, 0x46, 1] });
    r = await run(net.bytes(U));
    assert.deepEqual([r.ok, r.error, r.value], [false, 'type', null]);
    env.route(P, { bytes: [0x4f, 0x67, 0x67] });
    r = await run(net.bytes(U));
    assert.equal(r.error, 'type', 'shorter than the magic');
    env.route(P, { status: 404 });
    r = await run(net.bytes(U));
    assert.deepEqual([r.ok, r.error, r.status], [false, 'http', 404]);
    env.route(P, { bytes: OGG, headers: { 'Content-Length': String(6 * 1024 * 1024 + 1) } });
    r = await run(net.bytes(U));
    assert.equal(r.error, 'size', 'cap by header');
    env.route(P, { bytes: OGG.concat(new Array(6 * 1024 * 1024).fill(0)) });
    r = await run(net.bytes(U));
    assert.equal(r.error, 'size', 'cap by buffer');
    env.route(P, { reject: 'down' });
    r = await run(net.bytes(U));
    assert.equal(r.error, 'network');
    env.route(P, { hang: true });
    let p = net.bytes(U);
    env.advance(19999);
    await env.settle();
    env.advance(1);
    r = await p;
    assert.equal(r.error, 'timeout', 'default timeout 20 s');
    p = net.bytes(U, { timeoutMs: 500 });
    r = await run(p, 500);
    assert.equal(r.error, 'timeout');
    const ctl = new AbortController();
    p = net.bytes(U, { signal: ctl.signal });
    await env.settle();
    ctl.abort();
    r = await p;
    assert.deepEqual([r.ok, r.error], [false, 'abort']);
    const before = env.fetches.length;
    for (const bad of ['', null, 'https://evil.test/a.ogg', '//evil.test/a.ogg', '/a/../b.ogg']) {
        r = await net.bytes(bad);
        assert.deepEqual([r.ok, r.error], [false, 'path'], String(bad));
    }
    assert.equal(env.fetches.length, before);
    assert.equal(env.pendingTimers(), 0);
});

summary();
