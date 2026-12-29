/* AuraSaga flow-play: the turn runner: input to engine to events to sticky to steps, interludes, endings and autosave. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const IDLE_HINT_MS = 45000;
    const MODES = ['explore', 'talk', 'beat', 'window', 'ending'];
    const FAIL_KEYS = { quota: 'saga.ui.save.quota' };
    const HINTS = { explore: 'input.hint', talk: 'input.hint_talk', beat: 'input.hint_choice', window: 'input.hint_choice', ending: 'input.hint_ending' };

    function own(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function create(session) {
        const kit = SG.kit;
        const logCore = SG.logCore;
        let pack = null;
        let lang = null;
        let T = null;
        let state = null;
        let sticky = null;
        let offerSet = null;
        let view = null;           // interlude view while a window is on screen
        let winRef = null;         // { id, instance } of that window, saved with the log
        let pageItems = [];        // ids and labels of the page that is open
        let beatImage = null;
        let sceneShown = false;
        let lastId = null;
        let pendingSave = null;
        let ended = false;
        let started = false;
        let disposed = false;
        let saveWarned = false;
        let idleCancel = null;
        let playEl = null;
        let stage = null;
        let queue = null;
        let log = null;
        let hud = null;
        let actions = null;
        let input = null;
        let panels = null;
        let page = null;
        let autosaver = null;
        const flowInput = SG.flowInput.create(session, {
            alive: alive, mode: mode, ctx: ctx, cps: cps, sfx: sfx, offersById: offersById,
            runCommand: runCommand, chooseOption: chooseOption, beginTurn: beginTurn, openMenu: function (p) { session.flow.openMenu(p); },
            pack: function () { return pack; }, state: function () { return state; }, lang: function () { return lang; }, view: function () { return view; },
            lastId: function () { return lastId; }, queue: function () { return queue; }, log: function () { return log; }, logCore: function () { return logCore; },
            input: function () { return input; }, actions: function () { return actions; }, panels: function () { return panels; }
        });
        const flowAi = SG.flowAi.create(session, { pack: function () { return pack; }, state: function () { return state; }, locale: function () { return lang ? lang.locale : ''; }, mode: mode });

        function ctx() {
            return { pack: pack, state: state, lang: lang };
        }

        function cps() {
            const table = SG.pacing.CPS;
            const speed = session.settings && session.settings.textSpeed;
            return own(table, speed) ? table[speed] : table.normal;
        }

        function sfx(id) {
            if (session.audio) session.audio.sfx(id);
        }

        function plainOf(key) {
            const segs = T.segments(key, state);
            return segs.length ? SG.text.plain(segs) : T.p(key);
        }

        // Segments of a text key for the DOM views (glyph for an unknown word); a plain string when the key has none.
        function richOf(key) {
            const segs = T.segments(key, state);
            return segs.length ? segs : T.p(key);
        }

        function phaseName() {
            const key = SG.pack.textKey(pack, 'phase', SG.state.phaseId(pack, state), 'name');
            return SG.words.has(lang, pack, key) ? T.name('phase', SG.state.phaseId(pack, state)) : '';
        }

        function placeLabel(talkWith) {
            hud.place(T.name('place', state.place), talkWith ? T.p('talk.with', { name: T.name('person', talkWith) }) : phaseName());
        }

        function sceneDesc() {
            return SG.scene.describe(pack, state, sticky, { beatImage: beatImage });
        }

        function mode() {
            if (!started) return 'explore';
            if (state.ending && (ended || !queue.busy())) return 'ending';
            if (view) return 'window';
            if (state.beat) return 'beat';
            return state.talk ? 'talk' : 'explore';
        }

        function setMode() {
            const m = mode();
            kit.attr(session.root, 'data-sg-mode', m);
            input.hint(T.p(m === 'talk' && flowInput.canTalk() ? 'input.hint_talk_free' : HINTS[m]));
            return m;
        }

        function offersById() {
            const map = Object.create(null);
            const add = function (o) { if (o && !own(map, o.id)) map[o.id] = o; };
            [offerSet.look, offerSet.leave].forEach(add);
            offerSet.exits.concat(offerSet.storyVerbs, offerSet.topics, offerSet.choices).forEach(add);
            [].concat(offerSet.things, offerSet.people, offerSet.items).forEach(function (e) { e.verbs.forEach(add); });
            offerSet.slots.forEach(function (g) { g.items.forEach(function (i) { add(i.offer); }); });
            return map;
        }

        function renderUi(withHud) {
            offerSet = SG.offers.build(ctx());
            actions.render(offerSet, { ctx: ctx() });
            input.complete(actions.names());
            if (withHud) hud.render(pack, state, lang);
            panels.render(pack, state, offerSet, lang);
            placeLabel(state.talk ? state.talk.person : null);
            setMode();
        }

        function titleOf() {
            const place = T.name('place', state.place);
            const ids = Object.keys(pack.story.meters).filter(function (id) { return pack.story.meters[id].hud !== 'hidden'; });
            if (!ids.length) return T.p('save.title_place', { place: place });
            const v = state.meters[ids[0]];
            return T.p('save.title', { place: place, meter: T.name('meter', ids[0]), value: typeof v === 'number' ? v : 0 });
        }

        function snapshotForSave() {
            return {
                pack: pack, state: state,
                meta: { at: kit.clock.now(), title: titleOf(), log: logCore.forSave(log.entries(), sticky, winRef) }
            };
        }

        function onSaved(res) {
            if (res && res.skipped) return;
            hud.mark('save', !(res && res.ok));
            session.saveStatus = res && res.ok ? 'saved' : 'failed';
            if ((res && res.ok) || saveWarned) return;
            saveWarned = true;
            log.add(logCore.ui(own(FAIL_KEYS, res && res.reason) ? FAIL_KEYS[res.reason] : 'saga.ui.save.failed'), state);
        }

        function autosave(kind) {
            if (!started || disposed || ended || state.ending) return;
            autosaver.request(snapshotForSave, kind === 'now' || kind === 'forced' ? kind : 'delayed');
        }

        function save(slot) {
            if (!started || disposed) return { ok: false, reason: 'slot' };
            const snap = snapshotForSave();
            const res = SG.save.write(session.store, pack, slot, state, snap.meta);
            if (res.ok) session.saveStatus = 'saved';
            return res;
        }

        function pageItemsOf(list) {
            return list.map(function (o) {
                return { id: o.id, label: o.label, costText: o.costText || '', whyText: o.whyText || '', enabled: o.enabled !== false };
            });
        }

        function showPage(items, kind) {
            pageItems = items;
            page.choices(items, { kind: kind });
            sfx('page');
        }

        function refuseLine(step) {
            const isUi = typeof step.key === 'string' && step.key.indexOf('saga.ui.') === 0;
            const key = !isUi && SG.words.has(lang, pack, step.key) ? step.key : flowInput.variantKey('saga.ui.refuse.' + step.why);
            const entry = isUi || key !== step.key ? logCore.ui(key) : logCore.text(key, null, 'refuse');
            const h = log.type(entry, { cps: cps(), state: state });
            sfx('refuse');
            actions.pulse(own({ target: 1, unknown: 1, closed: 1, cost: 1, full: 1 }, step.why) ? step.why : 'unknown');
            return h;
        }

        function showEnding(id, isNew) {
            const text = SG.pacing.ending(pack, lang, id);
            ended = true;
            flowAi.cancel();
            flowInput.cancel();
            session.narrator.read(text.lineKeys.map(function (k) { return { key: k }; }), state);
            session.audio.music.play(SG.scene.musicOf(pack, { music: 'end' }));
            sfx('ending');
            page.ending({
                art: stage.showEnding(id),
                title: richOf(text.titleKey), lines: text.lineKeys.map(richOf), isNew: isNew,
                found: SG.prefs.found(session.progress, pack.id).length, total: pack.story.endings.length
            });
            setMode();
        }

        function endingStep(step) {
            const noted = SG.prefs.noteEnding(session.progress, pack.id, step.id, kit.clock.now());
            session.progress = SG.save.writeProgress(session.store, noted.progress).progress;
            autosaver.cancel();
            SG.save.remove(session.store, pack.id, 'auto');
            showEnding(step.id, noted.isNew);
        }

        // The answer of the AI (or null: the hand-written fallback) opens the view; a handle is returned while the answer is awaited.
        function windowStep(step, instant) {
            return flowAi.take(step.id, step.instance, function (ai) {
                if (disposed) return;
                view = SG.interlude.open(pack, state, step.id, step.instance, ai);
                if (!view) {
                    applyOption(SG.interlude.empty(), step.id, null);
                    return;
                }
                winRef = { id: step.id, instance: step.instance };
                queue.push(flowAi.viewSteps(view).concat([{ s: 'windowPage', wait: 'input' }]));
                setMode();
            }, instant);
        }

        function markStep(step) {
            let entry = null;
            if (step.t === 'item') {
                entry = logCore.mark('item', step.op, step.id);
                sfx(step.op === 'give' ? 'take' : 'drop');
            } else if (step.t === 'learn') {
                entry = logCore.mark('learn', step.set, step.id);
                sfx('learn');
                panels.flash('words');
                log.refreshWords(state);
            } else if (step.t === 'slot') {
                entry = logCore.mark('slot', step.slot, step.op, step.id);
                sfx(step.op === 'put' ? 'slot_put' : 'slot_remove');
            } else if (step.t === 'record') {
                entry = logCore.mark('record', step.entry, step.variant);
                sfx('quill');
                panels.flash('records');
            } else if (step.t === 'journal') {
                entry = logCore.mark('journal', step.key);
                sfx('pen');
                panels.flash('journal');
            }
            if (entry) log.add(entry, state);
        }

        function exec(step, opts) {
            const instant = !!(opts && opts.instant);
            switch (step.s) {
                case 'say': {
                    const typed = typeof step.text === 'string';
                    const entry = typed ? logCore.ai([step.text], step.speaker, step.cls) : logCore.text(step.key, step.speaker, step.cls);
                    const h = log.type(entry, { cps: instant ? 0 : cps(), state: state });
                    return instant ? h : session.narrator.wrap(h, typed ? { ai: step.ai, n: step.n } : { key: step.key }, state);
                }
                case 'refuse':
                    return refuseLine(step);
                case 'heading': {
                    log.add(logCore.heading(step.place, step.variant), state);
                    const scene = sceneDesc();
                    const fade = instant || !sceneShown ? 0 : step.fadeMs;
                    sceneShown = true;
                    placeLabel(null);
                    session.audio.ambience.set(scene.ambience, pack);
                    sfx('step');
                    const p = stage.show(scene, { fadeMs: fade });
                    return fade > 0 ? SG.flowQueue.fadeHandle(p, fade, input.lock) : null;
                }
                case 'hud': {
                    hud.meter(step.meter, step.from, step.to, step.pay);
                    stage.setMeter(step.meter, step.to);
                    const def = own(pack.story.meters, step.meter) ? pack.story.meters[step.meter] : null;
                    if (def && def.hud !== 'hidden') sfx(step.to < step.from ? 'meter_down' : 'meter_up');
                    return null;
                }
                case 'mark': markStep(step); return null;
                case 'cue':
                    sticky = SG.scene.cue(pack, sticky, step);
                    if (step.kind === 'sfx') sfx(step.id);
                    else if (step.kind === 'music') session.audio.music.play(SG.scene.musicOf(pack, sticky));
                    else stage.update(sceneDesc());
                    return null;
                case 'card': {
                    const isUi = step.key.indexOf('saga.ui.') === 0;
                    stage.card(isUi ? T.p(step.key) : plainOf(step.key), step.ms);
                    placeLabel(state.talk ? state.talk.person : null);
                    sfx('phase');
                    return null;
                }
                case 'stageImage':
                    if (step.image !== beatImage) {
                        beatImage = step.image;
                        stage.update(sceneDesc());
                    }
                    return null;
                case 'talk':
                    sfx(step.on ? 'talk_on' : 'talk_off');
                    placeLabel(step.on ? step.person : null);
                    return null;
                case 'choices': {
                    offerSet = SG.offers.build(ctx());
                    const byId = offersById();
                    showPage(pageItemsOf(step.options.map(function (o) {
                        const offer = own(byId, o.id) ? byId[o.id] : null;
                        return { id: o.id, label: o.label, costText: offer ? offer.costText : '', whyText: offer ? offer.whyText : '', enabled: o.enabled };
                    })), 'beat');
                    setMode();
                    return null;
                }
                case 'window': return windowStep(step, instant);
                case 'windowPage':
                    if (view) {
                        if (view.continueOnly) {
                            pageItems = [{ id: 'continue', label: '' }];
                            page.cont();
                        } else {
                            showPage(view.options.map(function (o) { return { id: 'choose:' + o.id, label: o.label, enabled: true }; }), 'window');
                        }
                        sfx('window');
                        railOff();
                        setMode();
                    }
                    return null;
                case 'ending': endingStep(step); return null;
                case 'render':
                    stage.update(sceneDesc());
                    renderUi(step.hud !== false);
                    return null;
                default:
                    return null;
            }
        }

        function plan(events, command, prevChapter) {
            const steps = SG.pacing.plan(pack, lang, events, { command: command, reduced: kit.reduced(session.settings), prevChapter: prevChapter });
            const out = [];
            if (beatImage !== null) out.push({ s: 'stageImage', wait: 'none', image: null });
            let last = -1;
            steps.forEach(function (s, i) { if (s.wait === 'input' && s.s !== 'topics') last = i; });
            steps.forEach(function (s, i) {
                if (i === last) out.push({ s: 'render', wait: 'none', hud: true });
                out.push(s);
                if (s.s === 'heading') out.push({ s: 'render', wait: 'none', hud: false });
            });
            if (last < 0) out.push({ s: 'render', wait: 'none', hud: true });
            return out;
        }

        // `lead` (optional) is a list of steps that play before the planned ones: the typed reply of a free-talk answer.
        function beginTurn(res, command, forced, lead) {
            const before = state;
            const accepted = res.state !== before;
            state = res.state;
            if (before.talk && (!state.talk || before.talk.person !== state.talk.person)) flowInput.resetTalk();
            const steps = (Array.isArray(lead) ? lead : []).concat(plan(res.events, command, SG.state.chapterId(pack, before)));
            if (accepted) {
                const heading = steps.some(function (s) { return s.s === 'heading'; });
                pendingSave = forced || heading ? 'forced' : 'delayed';
            }
            queue.push(steps);
        }

        function armIdle() {
            if (idleCancel) idleCancel();
            idleCancel = kit.clock.after(IDLE_HINT_MS, function () {
                idleCancel = null;
                if (started && !disposed && mode() === 'explore' && !queue.busy()) actions.pulse('hint');
            });
        }

        // Chips, compass and verbs are dimmed while a page or window waits for a pick.
        function railOff() {
            actions.render(Object.assign({}, offerSet, { mode: 'beat' }), { ctx: ctx() });
        }

        function alive() { return started && !disposed && !ended && !queue.paused(); }

        function canAct() { return alive() && !view; }

        // After a flush the offer set is the current one: a page that opened meanwhile, or an offer that is gone, drops the click.
        function flushed(id) {
            if (!queue.busy()) return true;
            queue.flush();
            const m = mode();
            const ok = (m === 'explore' || m === 'talk') && own(offersById(), id);
            if (!ok) {
                input.clear();
                actions.cancel();
            }
            return ok;
        }

        function runCommand(id, echo) {
            if (!canAct() || !flushed(id)) return;
            const list = SG.commands.list(pack, state);
            const command = SG.commands.find(list, id);
            const res = SG.engine.apply(pack, state, id);
            // The autosave keeps the state before an ending turn: the window may close before the ending is recorded.
            if (res.state.ending && !state.ending) autosaver.request(snapshotForSave, 'now');
            page.hide();
            input.clear();
            actions.cancel();
            session.narrator.stop();
            if (echo !== null) log.add(logCore.command(echo), state);
            if (res.state !== state && command && command.verb !== 'choose') lastId = id;
            armIdle();
            beginTurn(res, command, command && command.verb === 'choose');
            return res.events;
        }

        function runOffer(offer) {
            flowInput.cancel();
            if (!canAct() || !offer || offer.enabled === false || input.writing() || !flushed(offer.id)) return;
            page.hide();
            input.write(offer.sentence).onDone(function () { if (!disposed) runCommand(offer.id, offer.sentence); });
        }

        function applyOption(choice, windowId, echo) {
            const res = SG.engine.applyOption(pack, state, windowId, choice);
            if (res.state.ending && !state.ending) autosaver.request(snapshotForSave, 'now');
            view = null;
            winRef = null;
            page.hide();
            if (echo) log.add(logCore.command(echo), state);
            sfx('pick');
            beginTurn(res, null, true);
        }

        function chooseOption(optionId) {
            if (!view) return;
            const opt = view.options.filter(function (o) { return o.id === optionId; })[0] || null;
            applyOption(SG.interlude.choice(view, optionId), view.window, opt ? (typeof opt.label.text === 'string' ? opt.label.text : T.p(opt.label.key)) : null);
        }

        function pick(index) {
            if (!started || disposed || queue.paused()) return;
            if (ended) {
                if (index === 0) session.flow.openStory(pack.id, 'new');
                else session.flow.toShelf();
                return;
            }
            const item = pageItems[index];
            if (!item) return;
            if (view) {
                if (item.id === 'continue') chooseOption(null);
                else chooseOption(item.id.slice('choose:'.length));
            } else if (state.beat) {
                runCommand(item.id, typeof item.label === 'string' ? item.label : T.p(item.label.key));
            }
        }

        function skip() {
            return queue.skip() || log.skip();
        }

        // Called for keys inside the play screen (the menu and other screens are the flow's).
        function key(ev) {
            if (!started || disposed) return false;
            const k = ev.key;
            const m = mode();
            const text = input.value().trim();
            if (k === 'Control' && queue.busy()) {
                queue.flush();
                return false;
            }
            if (k === 'Escape' && panels.closeDrawer()) return true;
            if (m === 'ending') {
                if (k === 'Escape') session.flow.toShelf();
                else if (k === 'Enter' || k === ' ') page.pickFocused();
                else return false;
                return true;
            }
            if (k === 'Escape') {
                flowInput.cancel();
                input.cancelPending();
                if (actions.pending()) actions.cancel();
                else if (m === 'talk' && offerSet.leave && offerSet.leave.enabled !== false) runOffer(offerSet.leave);
                else session.flow.openMenu('main');
                return true;
            }
            if (k === 'PageUp' || k === 'PageDown') {
                log.scrollPage(k === 'PageUp' ? -1 : 1);
                return true;
            }
            if (text) return false;
            if (k === 'Enter' || k === ' ') {
                if (queue.busy() || log.typing()) return skip() || k === 'Enter';
                if (page.isOpen() && k === 'Enter') return page.pickFocused();
                return false;
            }
            if (k === 'Tab' && !ev.shiftKey) return actions.focusFirst();
            if ((k === 'ArrowUp' || k === 'ArrowDown') && page.isOpen()) {
                page.move(k === 'ArrowUp' ? -1 : 1);
                return true;
            }
            return false;
        }

        function onHit(hit, button) {
            if (!offerSet || mode() !== 'explore') return;
            let entity = null; let exit = null;
            if (hit && hit.kind === 'exit') exit = offerSet.exits.filter(function (o) { return o.dir === hit.id; })[0] || null;
            else if (hit) entity = (hit.kind === 'person' ? offerSet.people : offerSet.things).filter(function (e) { return e.id === hit.id; })[0] || null;
            if (button === -1) {
                actions.hint(entity);
                stage.hover(entity ? entity.name : (exit ? exit.toName : null));
            } else if (button === 0) {
                runOffer(exit || SG.offers.primary(entity));
            }
        }

        function buildDom() {
            playEl = kit.el('div', 'sg-screen sg-play');
            const main = kit.el('div', 'sg-main');
            const rail = kit.el('aside', 'sg-rail');
            playEl.appendChild(main);
            playEl.appendChild(rail);
            session.root.appendChild(playEl);
            return { main: main, rail: rail };
        }

        // Unknown words are drawn from the story's glyph sheets (glyphs_<set>) when it ships them; the words already
        // on screen are painted again once a sheet has arrived.
        function loadGlyphArt(art) {
            if (!SG.stagePaint) return;
            SG.stagePaint.setGlyphSource({ art: art, pack: pack });
            Object.keys(pack.story.sets || {}).forEach(function (setId) {
                art.sheet('glyphs_' + setId).then(function (ok) {
                    if (ok && !disposed && playEl) SG.stagePaint.repaintGlyphs(playEl, session.look);
                });
            });
        }

        function buildWidgets(host, assets) {
            const art = SG.art.create(pack.id, assets || {}, session.signal);
            session.stage = stage = SG.stage.create(host.main, session, art);
            stage.setPack(pack);
            log = SG.uiLog.create(host.main, session);
            hud = SG.uiHud.create(host.rail, session, { menu: function () { session.flow.openMenu('main'); } });
            actions = SG.uiActions.create({ chips: host.main, rail: host.rail }, session, {
                run: runOffer,
                pend: function (verb, res) { input.pending(verb && res ? res.sentence : null); },
                pick: function () { sfx('pick'); },
                blocked: function () { sfx('refuse'); }
            });
            input = SG.uiInput.create(host.main, session, { submit: flowInput.submit, key: function (ev) { return session.flow.inputKey(ev); }, canFocus: function () { return session.flow.canFocus(); } });
            panels = SG.uiPanels.create(host.rail, session, { run: runOffer });
            page = SG.uiPage.create(stage.el, session, { pick: pick, type: function () { input.focus(); } });
            stage.onHit(onHit);
            loadGlyphArt(art);
            queue = SG.flowQueue.create(session, { exec: exec });
            queue.onIdle(function () {
                log.refreshWords(state);
                if (pendingSave && !ended) autosave(pendingSave);
                pendingSave = null;
                if (!queue.busy() && mode() !== 'ending' && !(page.isOpen())) input.focus();
                armIdle();
                flowAi.idle();
            });
            autosaver = SG.save.autosaver(session.store, { onResult: onSaved });
        }

        function feedMeters() {
            Object.keys(state.meters).forEach(function (id) { stage.setMeter(id, state.meters[id]); });
        }

        function resumeFrom(loaded) {
            state = loaded.state;
            sticky = loaded.sticky;
            feedMeters();
            log.restore(loaded.entries, state);
            renderUi(true);
            sceneShown = true;
            const scene = sceneDesc();
            stage.show(scene, { fadeMs: 0 });
            session.audio.ambience.set(scene.ambience, pack);
            session.audio.music.play(SG.scene.musicOf(pack, sticky));
            log.add(logCore.ui('saga.ui.save.loaded'), state);
            const rec = loaded.win && own(state.windows, loaded.win.id) ? state.windows[loaded.win.id] : null;
            const played = rec && typeof rec.played === 'number' ? rec.played : 0;
            if (state.ending) showEnding(state.ending, false);
            else if (loaded.win && played === loaded.win.instance - 1) {
                view = SG.interlude.open(pack, state, loaded.win.id, loaded.win.instance, null);
                winRef = view ? { id: loaded.win.id, instance: loaded.win.instance } : null;
                if (view) queue.push([{ s: 'windowPage', wait: 'input' }]);
            } else if (state.beat) {
                showPage(pageItemsOf(offerSet.choices), 'beat');
            }
            setMode();
        }

        const play = {
            el: null,
            // opts: { seed, resume: result of save.read or null, assets: { art, atlas } }
            start: function (packArg, langArg, opts) {
                const o = opts || {};
                pack = packArg;
                lang = langArg;
                session.pack = pack;
                session.look = SG.scene.look(pack);
                session.T = T = SG.i18n.make({ chrome: session.chrome, lang: lang, pack: pack });
                const host = buildDom();
                play.el = playEl;
                buildWidgets(host, o.assets);
                session.audio.music.setStory(pack);
                flowAi.begin();
                session.narrator.begin(pack, lang.locale, lang.tables);
                hud.mark('nosave', !session.store.available);
                sticky = SG.scene.emptySticky();
                started = true;
                const noted = SG.prefs.noteStart(session.progress, pack.id, kit.clock.now());
                session.progress = SG.save.writeProgress(session.store, noted).progress;
                if (o.resume && o.resume.ok) {
                    resumeFrom(o.resume);
                } else {
                    const begun = SG.engine.start(pack, typeof o.seed === 'string' ? o.seed : 'seed');
                    state = begun.state;
                    feedMeters();
                    hud.render(pack, state, lang);
                    pendingSave = 'forced';
                    queue.push(plan(begun.events, null, null));
                }
                if (!page.isOpen()) input.focus();
                armIdle();
            },
            submit: flowInput.submit,
            run: runOffer,
            pick: pick,
            key: key,
            mode: mode,
            offers: function () { return offerSet; },
            save: save,
            autosave: autosave,
            pause: function () {
                if (!started || disposed) return;
                queue.pause();
                input.cancelPending();
                flowInput.cancel();
                session.narrator.stop();
                if (idleCancel) idleCancel();
                idleCancel = null;
            },
            resume: function () {
                if (!started || disposed) return;
                queue.resume();
                armIdle();
                if (!page.isOpen()) input.focus();
            },
            relayout: function () { if (started && !disposed) panels.refresh(); },
            busy: function () { return started && queue.busy(); },
            snapshot: function () {
                return {
                    mode: mode(), storyId: pack ? pack.id : null, placeId: state ? state.place : null, turns: state ? state.turns : 0, queueBusy: started ? queue.busy() : false,
                    meterIds: pack ? Object.keys(pack.story.meters).filter(function (id) { return pack.story.meters[id].hud !== 'hidden'; }) : []
                };
            },
            dispose: function () {
                if (disposed) return;
                if (started && !ended) autosave('now');
                disposed = true;
                flowAi.dispose();
                flowInput.dispose();
                session.narrator.stop();
                if (idleCancel) idleCancel();
                if (started) {
                    autosaver.cancel();
                    queue.dispose();
                    session.audio.ambience.set(null, pack);
                    session.audio.music.stop(300);
                    [page, panels, input, actions, hud, log].forEach(function (w) { if (w) w.dispose(); });
                    if (stage) stage.dispose();
                }
                session.stage = null;
                if (SG.stagePaint) SG.stagePaint.setGlyphSource(null);
                if (playEl && playEl.parentNode) playEl.parentNode.removeChild(playEl);
            }
        };
        return play;
    }

    SG.flowPlay = { create: create, MODES: MODES };
})(typeof window !== 'undefined' ? window : globalThis);
