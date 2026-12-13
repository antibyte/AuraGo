/* Two watch-only theatres sharing playback, subtitles, camera and the run store. */
(function (BY) {
    'use strict';
    const { el, clear, plain, clock } = BY.core;
    function control(text, click, extra) {
        const b = el('button', 'by-btn ' + (extra || ''), text);
        b.type = 'button';
        b.addEventListener('click', click);
        return b;
    }
    function pressed(b, on) {
        b.setAttribute('aria-pressed', String(on));
        b.classList.toggle('is-selected', on);
    }
    function render(session, kind) {
        const { ctx, T } = session;
        let meta = session.meta;
        const isVillage = kind === 'oracle';
        const title = T.pick('desktop.beyond_home_', kind + '_title');
        const label = (id, vars) => T.pick('desktop.beyond_scene_', id, vars);
        const roles = ['head', 'paws', 'feet'];
        const node = el('section', 'by-episode by-ep-' + kind);
        const bar = el('div', 'by-toolbar');
        const stage = el('div', 'by-stage');
        const screen = el('div', 'by-screen');
        const canvas = el('canvas', 'by-film');
        canvas.setAttribute('aria-label', title);
        const rail = el('aside', 'by-rail');
        const name = el('h2', 'by-ep-title', title);
        const lead = el('div', 'by-ep-lead');
        const facts = el('div', 'by-ep-facts');
        const result = el('div', 'by-finale');
        const transcript = el('div', 'by-subtitles');
        transcript.setAttribute('role', 'log');
        const notice = el('div', 'by-run-status');
        notice.setAttribute('role', 'status');
        const caption = el('div', 'by-caption');
        caption.hidden = true;
        const curtain = el('div', 'by-wait', T.t('desktop.beyond_loading'));
        const camera = BY.cinema.create(canvas, kind);
        const sound = BY.sceneSound.create();
        const dialog = el('dialog', 'by-paper');
        let cast,
            scene,
            store,
            run = '',
            busy = false,
            loading = true,
            closed = false,
            artReady = false;
        let inside = false,
            auto = !BY.core.reducedMotion(),
            speech = false,
            speed = 1,
            active = false;
        let queue = [],
            running = false,
            token = 0,
            abort,
            playing,
            interrupt,
            voiceLevel = 0.85,
            lastSeq = 0;
        let mission = 'restaurant',
            ambiance = 0.38,
            effects = 0.7,
            used = false,
            stopping = false,
            fade;
        const launch = control(
            T.t('desktop.beyond_start'),
            () => (active || running ? stop() : start()),
            'by-btn-primary by-ep-start'
        );
        const missionPick = el('select', 'by-select by-mission');
        missionPick.setAttribute('aria-label', title);
        BY.incognitoStage.missions.forEach((id) => missionPick.add(new Option(label(id), id)));
        missionPick.addEventListener('change', () => {
            mission = missionPick.value;
            reset();
            preview();
            sound.setEnabled(false);
        });
        const castBtn = control(T.t('desktop.beyond_stuhkreis_reshuffle'), draw, 'by-reshuffle');
        const coat = control(
            label('inside'),
            function () {
                inside = !inside;
                pressed(coat, inside);
                camera.inside(inside);
                sound.cue('rustle');
            },
            'by-btn-ghost by-open-coat'
        );
        pressed(coat, false);
        const follow = control(
            label('director'),
            function () {
                auto = !auto;
                pressed(follow, auto);
                camera.auto(auto);
            },
            'by-btn-ghost by-director'
        );
        pressed(follow, auto);
        canvas.addEventListener('manualcamera', () => {
            auto = false;
            pressed(follow, false);
        });
        const minus = control('−', () => camera.zoom(1 / 1.25));
        const plus = control('+', () => camera.zoom(1.25));
        minus.setAttribute('aria-label', T.t('desktop.beyond_zoom_out'));
        plus.setAttribute('aria-label', T.t('desktop.beyond_zoom_in'));
        const overview = control('1:1', camera.overview);
        const tempo = control(
            '1×',
            () => {
                speed = speed === 4 ? 1 : speed * 2;
                tempo.textContent = speed + '×';
                camera.tempo(speed);
            },
            'by-ep-speed'
        );
        tempo.setAttribute('aria-label', T.t('desktop.beyond_tempo'));
        const book = control(label('chronicle'), chronicle, 'by-book');
        const fresh = control(label('new'), confirmNew, 'by-new');
        const read = control(
            T.t('desktop.beyond_stuhkreis_read_aloud'),
            () => {
                speech = !speech;
                pressed(read, speech);
                if (!speech) silence();
            },
            'by-btn-ghost by-ep-voice'
        );
        pressed(read, false);
        read.hidden = !meta.read_aloud;
        const mix = el('details', 'by-mix');
        mix.append(el('summary', '', label('sound')));
        function slider(id, value, fn) {
            const row = el('label', '', label(id));
            const input = el('input');
            input.type = 'range';
            input.min = '0';
            input.max = '1';
            input.step = '.05';
            input.value = String(value);
            input.addEventListener('input', () => {
                fn(Number(input.value));
                sound.setLevels(ambiance, effects);
            });
            row.append(input);
            mix.append(row);
        }
        slider('ambient', ambiance, (n) => (ambiance = n));
        slider('effects', effects, (n) => (effects = n));
        if (meta.read_aloud)
            slider('voice', voiceLevel, (n) => {
                voiceLevel = n;
                if (playing) playing.volume = n;
            });
        sound.setLevels(ambiance, effects);
        bar.append(launch);
        if (isVillage) bar.append(book, fresh);
        else bar.append(missionPick, castBtn, coat);
        bar.append(tempo, minus, overview, plus, follow, read, notice);
        screen.append(canvas, caption, curtain);
        rail.append(name, lead, facts, result, transcript, mix);
        stage.append(screen, rail);
        node.append(bar, stage, dialog);

        function sync() {
            launch.textContent = T.t(active || running ? 'desktop.beyond_stop' : 'desktop.beyond_start');
            launch.disabled =
                busy ||
                stopping ||
                (!active &&
                    !running &&
                    (!artReady || loading || !meta.available || meta.readonly || !(isVillage ? scene : cast)));
            castBtn.disabled = busy || active || loading || running || meta.readonly || meta.reason === 'disabled';
            missionPick.disabled = busy || active || running;
            fresh.disabled =
                busy || active || running || loading || !scene || meta.readonly || meta.reason === 'disabled';
            book.disabled = busy;
            curtain.hidden = artReady && !!scene;
            if (!notice.textContent && !active && !running) {
                if (meta.readonly) notice.textContent = T.t('desktop.beyond_readonly_hint');
                else if (!meta.available) notice.textContent = T.pick('desktop.beyond_unavailable_', meta.reason);
            }
        }
        function report(r) {
            const reason = T.pick('desktop.beyond_unavailable_', r.code);
            if (reason) {
                notice.textContent = reason;
                return;
            }
            notice.textContent =
                r.code === 'village_busy'
                    ? T.t('desktop.beyond_error_busy')
                    : r.code === 'village_changed'
                      ? label('changed')
                      : r.code === 'village_unavailable'
                        ? label('save')
                        : session.errorText(r);
        }
        function day(n) {
            return T.t('desktop.beyond_robinson_day', { day: n });
        }
        function tale(g) {
            return T.pick('desktop.beyond_story_', g.story, { pet: BY.oracleStage.pets[g.animal] });
        }
        function pet(g) {
            const pic = el('div', 'by-paper-pet');
            pic.style.backgroundPosition =
                ((g.animal % 4) * 100) / 3 + '% ' + (Math.floor(g.animal / 4) * 100) / 3 + '%';
            return pic;
        }
        function addFact(id, value, meter) {
            const row = el('div', 'by-ep-stat');
            row.append(el('span', '', label(id)), el('strong', '', value));
            if (meter !== undefined) {
                const m = el('progress');
                m.max = 100;
                m.value = meter;
                m.setAttribute('aria-label', label(id));
                row.append(m);
            }
            facts.append(row);
            return row;
        }
        function show(s, instant) {
            scene = s;
            camera.set(s, instant);
            clear(facts);
            if (isVillage) {
                const g = s.goal;
                lead.replaceChildren(pet(g), document.createTextNode(tale(g)));
                addFact('time', day(g.day) + ' · ' + clock((7 + s.turn) * 60));
                addFact('wonders', s.left + ' / 7', (s.left * 100) / 7);
                addFact('reputation', s.village.reputation + '%', s.village.reputation);
                if (s.effect) addFact('wonder', T.pick('desktop.beyond_fx_', s.effect));
                if (!instant && s.effect && s.effect !== 'wait')
                    sound.cue(
                        {
                            knock: 'knock',
                            bell: 'bell',
                            rain: 'rain',
                            unlock: 'door',
                            jam: 'door',
                            lure: 'bird',
                            wind: 'rustle',
                            drop: 'clink'
                        }[s.effect] || 'magic'
                    );
            } else {
                lead.textContent = label(mission) + ' · ' + (s.progress || 0) + ' / 5';
                if (cast)
                    cast.seats.forEach((seat, i) => {
                        const row = addFact(roles[i], seat.name);
                        const face = el('i');
                        face.style.backgroundPosition = i * 50 + '% 0';
                        row.classList.add('by-ep-actor');
                        row.dataset.seat = roles[i];
                        row.prepend(face);
                    });
                for (const id of ['suspicion', 'balance', 'trust']) addFact(id, s[id] + '%', s[id]);
                if (!instant) {
                    const cue = { trip: 'stumble', fall: 'reveal', step: 'step', panic: 'rustle', bow: 'applause' }[
                        s.pose
                    ];
                    sound.cue(
                        cue || (s.signals?.includes('tap') ? 'knock' : mission === 'restaurant' ? 'clink' : 'rustle')
                    );
                }
            }
        }
        function preview() {
            show({ mission, round: 0, progress: 0, balance: 90, suspicion: 0, trust: 62, pose: 'idle' }, true);
        }
        async function draw() {
            loading = true;
            sync();
            const r = await BY.net.scene(ctx, 'incognito/cast', {});
            if (closed) return;
            loading = false;
            if (r.ok) {
                reset();
                cast = r.value;
                used = false;
                preview();
            } else report(r);
            sync();
            return r.ok;
        }
        async function village() {
            loading = true;
            sync();
            const r = await BY.net.scene(ctx, 'oracle/village');
            if (closed) return;
            loading = false;
            if (r.ok) show(r.value, true);
            else {
                report(r);
                curtain.textContent = notice.textContent;
            }
            sync();
        }
        function paper(heading) {
            clear(dialog);
            dialog.append(
                control('×', () => dialog.close(), 'by-paper-x'),
                el('h2', '', heading)
            );
            dialog.firstChild.setAttribute('aria-label', T.t('desktop.beyond_back'));
            dialog.showModal();
        }
        async function chronicle() {
            paper(label('chronicle'));
            const wait = el('p', '', T.t('desktop.beyond_loading'));
            dialog.append(wait);
            const r = await BY.net.scene(ctx, 'oracle/chronicle');
            if (closed || !dialog.contains(wait)) return;
            if (!r.ok) {
                wait.textContent = session.errorText(r);
                return;
            }
            const entries = r.value.entries || [];
            if (!entries.length) {
                wait.textContent = label('empty');
                return;
            }
            wait.remove();
            for (const g of entries.slice().reverse()) {
                const item = el('article', 'by-paper-story');
                item.append(
                    pet(g),
                    el('small', '', day(g.day) + ' · ' + label(g.won ? 'fulfilled' : 'missed')),
                    el('h3', '', tale(g)),
                    el(
                        'p',
                        '',
                        label('wonders') +
                            ' ' +
                            g.used +
                            ' · ' +
                            label('damage') +
                            ' ' +
                            g.damage +
                            ' · ' +
                            label('repairs') +
                            ' ' +
                            g.repairs
                    )
                );
                dialog.append(item);
            }
        }
        function confirmNew() {
            paper(label('new'));
            dialog.append(
                el('p', '', label('confirm')),
                control(T.t('desktop.beyond_back'), () => dialog.close()),
                control(
                    label('new'),
                    async function () {
                        dialog.close();
                        busy = true;
                        sync();
                        const r = await BY.net.scene(ctx, 'oracle/new', {
                            revision: scene.village.revision,
                            confirm: true
                        });
                        if (closed) return;
                        busy = false;
                        if (r.ok) {
                            reset();
                            camera.overview();
                            show(r.value, true);
                        } else {
                            report(r);
                            await village();
                        }
                        sync();
                    },
                    'by-btn-primary by-reset-confirm'
                )
            );
        }
        function silence() {
            if (abort) abort.abort();
            if (playing) playing.pause();
            if (interrupt) interrupt();
            sound.duck(false);
            camera.speak('');
        }
        function reset() {
            clearTimeout(fade);
            sound.setEnabled(false);
            token++;
            queue = [];
            running = false;
            lastSeq = 0;
            stopping = false;
            silence();
            clear(result);
            clear(transcript);
            caption.hidden = true;
            notice.textContent = '';
            if (store) store.close();
            store = null;
            run = '';
        }
        function speaker(line) {
            const seat = roles.indexOf(line.speaker);
            if (seat >= 0) return cast?.seats[seat]?.name || label(roles[seat]);
            if (line.speaker === 'oracle') return label('oracle');
            if (line.speaker === 'host') return label('host');
            return plain(line.speaker);
        }
        function subtitle(line) {
            const row = el('p', 'by-ep-line');
            for (const actor of facts.querySelectorAll('.by-ep-actor')) {
                actor.classList.toggle('is-speaking', actor.dataset.seat === line.speaker);
            }
            row.append(el('b', '', speaker(line) + ' '), document.createTextNode(plain(line.text)));
            const pinned = transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight < 35;
            transcript.append(row);
            if (pinned) transcript.scrollTop = transcript.scrollHeight;
            caption.replaceChildren(row.cloneNode(true));
            caption.hidden = false;
        }
        async function voice(seq, who, epoch) {
            const gate = new AbortController();
            abort = gate;
            let url, player;
            const timer = setTimeout(() => gate.abort(), 60000);
            try {
                const blob = await BY.net.speech(run, seq, gate.signal);
                if (epoch !== token || gate.signal.aborted || !speech) return;
                url = URL.createObjectURL(blob);
                player = new Audio(url);
                playing = player;
                player.volume = voiceLevel;
                sound.duck(true);
                camera.speak(who);
                await new Promise((resolve, reject) => {
                    interrupt = resolve;
                    player.onended = resolve;
                    player.onerror = reject;
                    gate.signal.addEventListener('abort', resolve, { once: true });
                    player.play().catch(reject);
                });
            } catch (err) {
                if (epoch === token && speech) notice.textContent = T.t('desktop.beyond_stuhkreis_speech_error');
            } finally {
                clearTimeout(timer);
                if (player) player.pause();
                if (url) URL.revokeObjectURL(url);
                if (gate === abort) {
                    abort = null;
                    playing = null;
                    interrupt = null;
                    sound.duck(false);
                    camera.speak('');
                }
            }
        }
        function finale() {
            clear(result);
            const won = isVillage ? scene.goal.won : scene.outcome === 'won';
            const head = isVillage ? (won ? 'fulfilled' : 'missed') : scene.outcome;
            result.append(el('strong', '', label(head)));
            if (isVillage) {
                result.append(
                    el(
                        'p',
                        '',
                        label('damage') + ' ' + scene.goal.damage + ' · ' + label('repairs') + ' ' + scene.goal.repairs
                    )
                );
            } else {
                result.append(
                    el('p', '', label('best') + ' · ' + cast.seats[scene.best].name),
                    el('p', '', label('mishap') + ' #' + scene.mishap + ' · ' + label('narrow') + ' #' + scene.narrow)
                );
            }
            sound.cue(won ? 'success' : 'failure');
            fade = setTimeout(() => sound.setEnabled(false), 2600);
            caption.hidden = true;
        }
        async function pump() {
            if (running || closed || stopping) return;
            running = true;
            sync();
            const epoch = token;
            while (queue.length && token === epoch) {
                const ev = queue.shift(),
                    d = ev.data;
                if (ev.type === 'frame') {
                    show(d, false);
                    await new Promise((resolve) => setTimeout(resolve, (isVillage ? 920 : 560) / speed));
                } else if (ev.type === 'dialogue') {
                    subtitle(d);
                    if (speech) await voice(ev.seq, d.speaker, epoch);
                    else {
                        camera.speak(d.speaker);
                        await new Promise((resolve) =>
                            setTimeout(resolve, Math.min(3800, 1000 + plain(d.text).length * 27) / speed)
                        );
                        if (epoch === token) camera.speak('');
                    }
                } else if (ev.type === 'finale') {
                    finale();
                }
            }
            if (epoch === token) {
                running = false;
                sync();
            }
        }
        const handlers = {
            onRebuild: function (snapshot, events) {
                if (!snapshot?.scene) return;
                token++;
                queue = [];
                running = false;
                silence();
                caption.hidden = true;
                show(snapshot.scene, true);
                clear(transcript);
                for (const ev of events) if (ev.type === 'dialogue') subtitle(ev.data);
                lastSeq = events.at(-1)?.seq || 0;
            },
            onEvent: function (ev) {
                if (ev.seq <= lastSeq || stopping) return;
                lastSeq = ev.seq;
                if (ev.type === 'frame' || ev.type === 'dialogue') {
                    queue.push(ev);
                    pump();
                }
                if (ev.type === 'thinking') notice.textContent = T.t('desktop.beyond_status_running') + ' …';
            },
            onStatus: function (status, reason) {
                active = !!store?.isActive();
                notice.textContent =
                    reason === 'village_unavailable'
                        ? label('save')
                        : reason === 'village_changed'
                          ? label('changed')
                          : T.pick('desktop.beyond_reason_', reason) || T.pick('desktop.beyond_status_', status);
                if (status === 'finished' && !stopping) {
                    queue.push({ type: 'finale' });
                    pump();
                }
                if (status === 'failed' || status === 'stopped' || (!active && stopping)) {
                    token++;
                    queue = [];
                    running = false;
                    silence();
                    sound.setEnabled(false);
                    caption.hidden = true;
                    if (isVillage) village();
                }
                if (!active) {
                    stopping = false;
                    session.refreshMeta().then(() => {
                        if (!closed) {
                            meta = session.meta;
                            sync();
                        }
                    });
                }
                sync();
            },
            onError: function (code) {
                token++;
                queue = [];
                running = false;
                active = false;
                stopping = false;
                caption.hidden = true;
                report({ code, status: 0 });
                silence();
                sound.setEnabled(false);
                if (run) BY.net.stop(ctx, run);
                if (isVillage) village();
                sync();
            }
        };
        async function start() {
            if (busy || active || running) return;
            busy = true;
            reset();
            sync();
            if (!isVillage && used && !(await draw())) {
                busy = false;
                sync();
                return;
            }
            if (closed) return;
            sound.setEnabled(true);
            sound.start(isVillage ? 'village' : mission);
            if (!isVillage) preview();
            const body = isVillage ? { revision: scene.village.revision } : { cast_id: cast.cast_id, mission };
            body.locale = T.locale();
            const r = await BY.net.scene(ctx, kind + '/start', body);
            busy = false;
            if (closed) {
                if (r.ok) BY.net.stop(ctx, r.value.run_id);
                return;
            }
            if (!r.ok) {
                sound.setEnabled(false);
                report(r);
                if (r.code === 'unknown_cast') await draw();
                if (r.code === 'village_changed') await village();
                sync();
                return;
            }
            used = !isVillage;
            run = r.value.run_id;
            store = BY.store.create(ctx, handlers);
            store.attach(run);
            sync();
        }
        function stop() {
            clearTimeout(fade);
            token++;
            queue = [];
            running = false;
            silence();
            sound.setEnabled(false);
            caption.hidden = true;
            if (store?.isActive() && !stopping) {
                stopping = true;
                store.stop().then((r) => {
                    if (!closed && !r.ok) {
                        stopping = false;
                        report(r);
                        sync();
                    }
                });
            } else if (!closed && !active && isVillage) village();
            sync();
        }
        camera.ready
            .then(() => {
                if (!closed) {
                    artReady = true;
                    sync();
                }
            })
            .catch(() => {
                if (!closed) curtain.textContent = T.t('desktop.beyond_error_network');
            });
        if (isVillage) village();
        else {
            preview();
            if (!meta.readonly && meta.reason !== 'disabled') draw();
            else loading = false;
        }
        sync();
        return {
            node,
            stop,
            dispose: function () {
                closed = true;
                stop();
                store?.close();
                camera.dispose();
                sound.dispose();
                dialog.close();
            }
        };
    }
    BY.episode = { render };
})(window.Beyond);
