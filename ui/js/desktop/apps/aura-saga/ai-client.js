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
