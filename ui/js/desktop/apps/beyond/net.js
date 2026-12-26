/* Beyond net: JSON through the shell's api() and binary speech through same-origin fetch. DOM-free. */
(function (root) {
    'use strict';
    const BY = root.Beyond = root.Beyond || {};
    const BASE = '/api/desktop/beyond/';

    // One request. The answer is {ok:true, value} or {ok:false, status, code}; nothing throws into a view.
    function request(ctx, method, path, body) {
        const options = { method: method, headers: { Accept: 'application/json' } };
        if (body !== undefined) {
            options.headers['Content-Type'] = 'application/json';
            options.body = JSON.stringify(body);
        }
        let promise;
        try {
            promise = ctx.api(BASE + path, options);
        } catch (err) {
            return Promise.resolve({ ok: false, status: 0, code: '' });
        }
        return Promise.resolve(promise).then(function (value) {
            return { ok: true, status: 200, code: '', value: value };
        }, function (err) {
            const status = err && typeof err.status === 'number' ? err.status : 0;
            const code = err && err.body && typeof err.body.code === 'string' ? err.body.code : '';
            return { ok: false, status: status, code: code };
        });
    }

    BY.net = {
        BASE: BASE,
        scene: function (ctx, path, body) {
            return request(ctx, body === undefined ? 'GET' : 'POST', path, body);
        },
        meta: function (ctx, locale) {
            return request(ctx, 'GET', 'meta?locale=' + encodeURIComponent(locale));
        },
        models: function (ctx) {
            return request(ctx, 'GET', 'model');
        },
        saveModel: function (ctx, provider, model) {
            return request(ctx, 'PUT', 'model', { provider: provider, model: model });
        },
        cast: function (ctx) {
            return request(ctx, 'POST', 'stuhkreis/cast', {});
        },
        startStuhkreis: function (ctx, body) {
            return request(ctx, 'POST', 'stuhkreis/start', body);
        },
        startRobinson: function (ctx, body) {
            return request(ctx, 'POST', 'robinson/start', body);
        },
        run: function (ctx, id, since) {
            return request(ctx, 'GET', 'run/' + encodeURIComponent(id) + '?since=' + String(since));
        },
        stop: function (ctx, id) {
            return request(ctx, 'POST', 'run/' + encodeURIComponent(id) + '/stop', {});
        },
        pause: function (ctx, id, paused) {
            return request(ctx, 'POST', 'run/' + encodeURIComponent(id) + (paused ? '/pause' : '/resume'), {});
        },
        addSteps: function (ctx, id, steps) {
            return request(ctx, 'POST', 'run/' + encodeURIComponent(id) + '/steps', { steps: steps });
        },
        speech: async function (id, seq, signal) {
            const response = await root.fetch(BASE + 'run/' + encodeURIComponent(id) + '/speech/' + String(seq), {
                method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: signal,
                headers: { Accept: 'audio/wav' }
            });
            if (!response.ok || !(response.headers.get('Content-Type') || '').startsWith('audio/wav')) {
                throw new Error('Phonon speech unavailable');
            }
            return response.blob();
        }
    };
})(typeof window !== 'undefined' ? window : globalThis);
