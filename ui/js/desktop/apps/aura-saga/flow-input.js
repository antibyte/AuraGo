/* AuraSaga flow-input: what a typed sentence does: resolve, meta words, candidates, no match, free talk, intent. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    function own(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    const MAX_TURNS = 8;
    const MAX_TURN_CHARS = 1280;
    const MAX_COMMANDS = 48;
    // A talk request that did not come back: the person is silent for a while.
    const PAUSE_CODES = ['timeout', 'provider', 'busy', 'too_large', 'network', 'http'];

    // `parts` gives the play flow's current values as functions (contract section 6.5).
    function create(session, parts) {
        const counters = Object.create(null);
        let disposed = false;
        let current = null;      // the talk or intent request that is out: { dead }
        const turns = [];        // the turns of this conversation: { who: 'you'|'them', text }

        function personaOf(person) {
            const pack = parts.pack();
            const entry = person && own(pack.people, person) ? pack.people[person] : null;
            const persons = pack.ai && pack.ai.persons;
            return entry && typeof entry.ai === 'string' && own(persons, entry.ai) ? persons[entry.ai] : null;
        }

        // Free talk needs the AI and a persona with something the model can name: a topic or a talk bundle.
        function canTalk() {
            const state = parts.state();
            const c = session.aiClient;
            if (!state || !state.talk || !c || !c.usable()) return false;
            const p = personaOf(state.talk.person);
            return !!p && ((Array.isArray(p.topics) && p.topics.length > 0) || (!!p.talkBundles && Object.keys(p.talkBundles).length > 0));
        }

        function cancel() {
            if (!current) return;
            current.dead = true;
            current = null;
            if (parts.input()) parts.input().busy(false);
        }

        function begin() {
            cancel();
            current = { dead: false };
            parts.input().busy(true);
            return current;
        }

        // True when the answer of `job` is still wanted; the busy mark goes off.
        function settle(job) {
            if (disposed || job.dead || job !== current) return false;
            current = null;
            parts.input().busy(false);
            return parts.alive();
        }

        // key, key_2, key_3 ... in turn; the log stores the key that was used.
        function variantKey(base) {
            const list = [base];
            for (let n = 2; n <= 9 && SG.words.has(parts.lang(), parts.pack(), base + '_' + n); n += 1) list.push(base + '_' + n);
            const n = own(counters, base) ? counters[base] : 0;
            counters[base] = n + 1;
            return list[n % list.length];
        }

        function uiLine(base, params, vary) {
            const key = vary ? variantKey(base) : base;
            return parts.log().type(parts.logCore().ui(key, params), { cps: parts.cps(), state: parts.state() });
        }

        function candidates(ids, byId) {
            const list = ids.map(function (id) { return byId[id]; }).filter(Boolean);
            if (list.length < 2) return false;
            uiLine('saga.ui.parse.many', null, false);
            parts.log().candidates(list, function (offer) { parts.runCommand(offer.id, offer.sentence); });
            return true;
        }

        function meta(id) {
            const state = parts.state();
            if (id === 'inventory') {
                const names = state.items.map(function (i) { return session.T.name('item', i); });
                if (names.length) uiLine('saga.ui.meta.carried', { items: names.join(', ') }, false);
                else uiLine('saga.ui.chips.hands_empty', null, false);
                parts.actions().pulse('target');
            } else if (id === 'journal') {
                parts.panels().show('journal');
            } else if (id === 'again') {
                const last = parts.lastId();
                const cmd = last ? SG.commands.find(SG.commands.list(parts.pack(), state), last) : null;
                if (cmd && cmd.enabled) parts.runCommand(cmd.id, SG.sentence.build(parts.ctx(), cmd));
                else uiLine('saga.ui.parse.again_none', null, false);
            } else {
                session.flow.openMenu(id === 'menu' ? 'main' : id);
            }
        }

        function noMatch(res) {
            const m = parts.mode();
            if (res.why === 'long') uiLine('saga.ui.parse.too_long', null, false);
            else if (m === 'talk') uiLine('saga.ui.parse.talk', { name: session.T.name('person', parts.state().talk.person) }, true);
            else if (m === 'beat' || m === 'window') uiLine('saga.ui.parse.choice', null, false);
            else {
                uiLine('saga.ui.parse.none', null, true);
                uiLine('saga.ui.parse.hint', null, false);
            }
            parts.sfx('unknown');
            parts.actions().pulse(m === 'explore' ? 'hint' : 'unknown');
            parts.input().pulse('unknown');
        }

        function talkFailed(person, code) {
            const params = { name: session.T.name('person', person) };
            if (PAUSE_CODES.indexOf(code) >= 0) uiLine('saga.ui.talk.pause', params, true);
            else noMatch({ why: 'parse' });
        }

        function remember(text, reply) {
            if (!reply) return;
            const limit = line => Array.from(line).slice(0, MAX_TURN_CHARS).join('');
            turns.push({ who: 'you', text: limit(text) }, { who: 'them', text: limit(reply) });
            if (turns.length > MAX_TURNS) turns.splice(0, 2);
        }

        function talkAnswer(person, text, r) {
            const state = parts.state();
            if (!state.talk || state.talk.person !== person) return;
            if (!r.ok || !r.value) {
                if (r.code !== 'abort') talkFailed(person, r.code);
                return;
            }
            const v = r.value;
            const cmd = v.topic ? SG.commands.find(SG.commands.list(parts.pack(), state), 'topic:' + v.topic) : null;
            if (cmd && cmd.enabled) {
                // The authored command owns both the answer and its effects.
                const events = parts.runCommand(cmd.id, null) || [];
                if (parts.state().talk) {
                    const reply = events.filter(e => e.t === 'text' && e.speaker === person)
                        .map(e => SG.text.plain(session.T.segments(e.key, parts.state()))).join(' ').trim();
                    remember(text, reply);
                }
                return;
            }
            remember(text, v.reply);
            const res = SG.engine.applyTalk(parts.pack(), state, { bundle: v.bundle || null, end: v.end === true });
            parts.beginTurn(res, null, false, [{
                s: 'say', wait: 'type', text: v.reply, speaker: person, cls: 'speech', ai: v.id, n: 0, words: SG.text.wordCount(v.reply)
            }]);
        }

        function talk(text) {
            const person = parts.state().talk.person;
            const job = begin();
            session.aiClient.talk(parts.pack(), parts.state(), person, text, turns.slice(), parts.lang().locale).then(function (r) {
                if (settle(job)) talkAnswer(person, text, r || { ok: false });
            });
            return true;
        }

        function intent(text) {
            const pack = parts.pack();
            const ctx = parts.ctx();
            const list = SG.commands.list(pack, parts.state()).filter(function (c) { return c.enabled; }).map(function (c) {
                return { id: c.id, text: SG.sentence.build(ctx, c) };
            }).filter(function (c) { return c.text; }).slice(0, MAX_COMMANDS);
            if (!list.length) return false;
            const job = begin();
            session.aiClient.intent(pack, text, list, parts.lang().locale).then(function (r) {
                if (!settle(job) || parts.mode() !== 'explore') return;
                const hit = r && r.ok && r.command ? list.filter(function (c) { return c.id === r.command; })[0] : null;
                if (!hit) {
                    noMatch({ why: 'parse' });
                    return;
                }
                parts.log().add(parts.logCore().ui('saga.ui.parse.meant', { command: hit.text }), parts.state());
                parts.runCommand(hit.id, hit.text);
            });
            return true;
        }

        // The sentence matched nothing: ask the model when it may be asked. False means the P2 lines apply.
        function ask(text) {
            const c = session.aiClient;
            if (!c || !c.usable()) return false;
            const m = parts.mode();
            if (m === 'talk') return canTalk() && talk(text);
            return m === 'explore' && intent(text);
        }

        function submit(text) {
            if (disposed || !parts.alive() || typeof text !== 'string') return;
            cancel();
            if (parts.queue().busy()) {
                parts.queue().flush();
                if (!parts.alive()) return;
            }
            const m = parts.mode();
            const inWindow = m === 'window';
            const pack = parts.pack();
            const state = parts.state();
            const lang = parts.lang();
            const view = parts.view();
            const commands = inWindow ? SG.interlude.commands(view) : SG.commands.list(pack, state);
            const names = inWindow ? SG.interlude.names(view, lang, pack) : SG.commands.names(pack, state, lang.tables);
            const res = SG.sentence.resolve(parts.ctx(), text, commands, names);
            if (res.kind === 'one' && inWindow) {
                parts.chooseOption(res.id.slice('choose:'.length));
                return;
            }
            if (res.kind === 'one') {
                parts.runCommand(res.id, text);
                return;
            }
            parts.log().add(parts.logCore().command(text), state);
            parts.input().clear();
            if (res.kind === 'meta') meta(res.id);
            else if (res.kind === 'many' && !inWindow && candidates(res.ids, parts.offersById())) parts.sfx('unknown');
            else if (!(res.kind === 'none' && res.why === 'parse' && ask(text))) noMatch(res.kind === 'none' ? res : { why: 'parse' });
        }

        return {
            submit: submit,
            uiLine: uiLine,
            variantKey: variantKey,
            canTalk: canTalk,
            cancel: cancel,
            resetTalk: function () { turns.length = 0; },
            pending: function () { return current !== null; },
            dispose: function () {
                cancel();
                disposed = true;
            }
        };
    }

    SG.flowInput = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
