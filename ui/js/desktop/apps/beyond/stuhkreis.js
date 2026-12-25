/* Stuhlkreis uses the original discussion feed. Only the presentation is local. */
(function (root) {
    'use strict';
    const BY = root.Beyond;
    const { el, plain, asArray, isObj, clear, reducedMotion } = BY.core;
    const CHARS_PER_SECOND = 30;
    const READ_ALOUD_KEY = 'aurago.beyond.readAloud';

    function readAloudPreference() {
        try {
            return root.localStorage.getItem(READ_ALOUD_KEY) !== 'off';
        } catch (_) {
            return true;
        }
    }

    // Only the queue owns the audio and blob. A late response from an old
    // run cannot change the camera, play a line, or unduck the next voice.
    function readAloudQueue(onLine, onProgress, onError) {
        const pending = [];
        const playback = BY.cinema.playback();
        let current = null,
            player = null,
            volume = 0.85;

        async function playNext() {
            if (current || !pending.length) return;
            const item = pending.shift();
            const controller = new AbortController();
            current = controller;
            let audio, url;
            try {
                onLine(item.line);
                const blob = await BY.net.speech(item.id, item.seq, controller.signal);
                if (controller.signal.aborted) return;
                url = root.URL.createObjectURL(blob);
                player = audio = new root.Audio(url);
                audio.volume = volume;
                audio.ontimeupdate = () => {
                    if (current === controller && audio.duration > 0)
                        onProgress(item.line, audio.currentTime / audio.duration);
                };
                await playback.voice(audio, controller.signal);
            } catch (_) {
                if (!controller.signal.aborted) {
                    pending.length = 0;
                    onError();
                }
            } finally {
                if (audio) {
                    audio.ontimeupdate = audio.onended = audio.onerror = null;
                    audio.pause();
                    audio.removeAttribute('src');
                }
                if (url) root.URL.revokeObjectURL(url);
                if (current === controller) {
                    current = player = null;
                    if (pending.length) playNext();
                    else onLine(null);
                }
            }
        }

        return {
            pause: playback.pause,
            enqueue(id, seq, line) {
                pending.push({ id, seq, line });
                playNext();
            },
            volume(value) {
                volume = value;
                if (player) player.volume = value;
            },
            clear() {
                pending.length = 0;
                if (!current) return;
                current.abort();
                current = player = null;
                onLine(null);
            }
        };
    }

    // Break at words where possible, with a code-point fallback for long words
    // and languages without spaces. The rail always keeps the complete text.
    function subtitles(chars) {
        const pages = [];
        for (let start = 0; start < chars.length; ) {
            let end = Math.min(start + 70, chars.length);
            if (end < chars.length) {
                const space = chars.lastIndexOf(' ', end);
                if (space > start + 35) end = space + 1;
            }
            pages.push({ text: chars.slice(start, end).join('').trim(), end });
            start = end;
        }
        return pages;
    }

    function render(session) {
        const { T, ctx } = session;
        const { control, pressed } = BY.cinema;
        let meta = session.meta || {};
        const topics = asArray(meta.topics).filter(isObj);
        const limits = meta.limits || {};
        const st = {
            cast: null,
            runId: '',
            store: null,
            status: 'idle',
            reason: '',
            turns: 0,
            thinking: -1,
            tempo: 1,
            busy: false,
            disposed: false,
            raf: 0,
            queue: [],
            typing: null,
            note: '',
            summarizing: false,
            readAloud: readAloudPreference(),
            speechError: false,
            speechPaused: false,
            paused: false,
            narration: null,
            instant: null
        };
        const title = T.t('desktop.beyond_home_stuhkreis_title');
        const node = el('section', 'by-episode by-stuhkreis');
        const toolbar = el('div', 'by-toolbar');
        const stage = el('div', 'by-stage');
        const screen = el('div', 'by-screen');
        const canvas = el('canvas', 'by-film');
        canvas.setAttribute('aria-label', title);
        const curtain = el('div', 'by-wait', T.t('desktop.beyond_loading'));
        const caption = el('div', 'by-caption');
        caption.setAttribute('aria-hidden', 'true');
        const captionName = el('b');
        const captionText = el('span');
        caption.append(captionName, captionText);
        caption.hidden = true;
        const rail = el('aside', 'by-rail');
        const heading = el('h2', 'by-ep-title', title);
        const question = el('div', 'by-ep-lead');
        const seats = el('div', 'by-seats');
        const seatNodes = [];
        const chat = el('div', 'by-chat');
        chat.setAttribute('role', 'log');
        chat.tabIndex = 0;
        const chatLog = el('div', 'by-chat-log');
        const thinking = el('p', 'by-thinking');
        const note = el('p', 'by-hint');
        note.setAttribute('role', 'status');
        const status = el('span', 'by-run-status');
        status.setAttribute('role', 'status');
        const turnsLabel = el('span', 'by-turns');
        const footer = el('div', 'by-studio-status');
        const camera = BY.cinema.create(canvas, 'stuhkreis');
        const sound = BY.sceneSound.create();
        const speech = readAloudQueue(
            function (line) {
                if (st.disposed) return;
                // A short WAV can finish before the typewriter. Do not cut back
                // to a line that has already been heard.
                if (st.narration && st.readAloud && !st.speechPaused && !st.speechError) {
                    st.narration.spoken = true;
                    if (st.typing === st.narration) {
                        root.cancelAnimationFrame(st.raf);
                        st.typing.body.textContent = st.typing.chars.join('');
                        st.typing = null;
                        nextTyping();
                    }
                }
                st.narration = line;
                sound.duck(!!line);
                sync();
            },
            showCaption,
            function () {
                st.speechError = true;
            }
        );
        const { minus, overview, plus, follow, mix } = BY.cinema.controls(
            canvas,
            camera,
            sound,
            T,
            meta.read_aloud ? speech.volume : null
        );

        const topic = el('select', 'by-select by-topic');
        topic.setAttribute('aria-label', T.t('desktop.beyond_stuhkreis_topic'));
        const random = control(
            T.t('desktop.beyond_stuhkreis_topic_random'),
            function () {
                const usable = topics.filter((t) => t.text && String(t.id) !== topic.value);
                if (!usable.length) return;
                topic.value = String(usable[Math.floor(Math.random() * usable.length)].id);
                sync();
            },
            'by-topic-random'
        );
        const startStop = control(
            T.t('desktop.beyond_start'),
            function () {
                if (active() || st.narration || st.typing) stop();
                else start();
            },
            'by-btn-primary by-ep-start'
        );
        const reshuffle = control(T.t('desktop.beyond_stuhkreis_reshuffle'), () => drawCast(), 'by-reshuffle');
        const readAloud = control(
            T.t('desktop.beyond_stuhkreis_read_aloud'),
            function () {
                st.readAloud = st.speechError || !st.readAloud;
                st.speechError = false;
                try {
                    root.localStorage.setItem(READ_ALOUD_KEY, st.readAloud ? 'on' : 'off');
                } catch (_) {}
                if (!st.readAloud) speech.clear();
                sync();
            },
            'by-btn-ghost by-read-aloud'
        );
        const tempo = el('div', 'by-tempo');
        tempo.setAttribute('role', 'group');
        tempo.setAttribute('aria-label', T.t('desktop.beyond_tempo'));
        const tempoButtons = BY.TEMPOS.map(function (value) {
            const b = control(
                value + '×',
                function () {
                    st.tempo = value;
                    camera.tempo(value);
                    sync();
                },
                'by-btn-ghost'
            );
            b.dataset.tempo = String(value);
            tempo.appendChild(b);
            return b;
        });

        topics.forEach(function (t) {
            const option = el('option');
            option.value = String(t.id);
            const level = T.t('desktop.beyond_stuhkreis_level', { level: t.level });
            const category = T.pick('desktop.beyond_topic_cat_', t.category);
            const text = plain(t.text, 160);
            option.textContent = [level, category, text].filter(Boolean).join(' · ');
            if (text === '') option.disabled = true;
            topic.appendChild(option);
        });
        topic.addEventListener('change', sync);
        toolbar.append(startStop, topic, random, reshuffle, tempo);
        const desk = el('div', 'by-studio-desk');
        const zoom = el('div', 'by-studio-zoom');
        zoom.append(minus, overview, plus);
        desk.append(zoom, follow);
        if (meta.read_aloud === true) desk.append(readAloud);
        desk.append(mix);
        const projection = el('div', 'by-projection');
        screen.append(canvas, caption, curtain);
        projection.append(screen, desk);
        footer.append(turnsLabel, status);
        chat.append(chatLog, thinking);
        rail.append(heading, question, seats, chat, footer);
        stage.append(projection, rail);
        node.append(toolbar, stage, note);

        function buildSeats() {
            clear(seats);
            seatNodes.length = 0;
            const list = asArray(st.cast?.seats);
            list.forEach(function (seat, i) {
                const box = control('', () => camera.focus(BY.stuhkreisStage.focus(i)), 'by-seat');
                box.dataset.seat = String(i);
                const frame = el('span', 'by-seat-frame');
                if (seat.poster) {
                    const img = el('img', 'by-seat-poster');
                    img.src = seat.poster;
                    img.alt = '';
                    img.decoding = 'async';
                    img.addEventListener('error', () => img.remove());
                    frame.appendChild(img);
                }
                const label = el('span', 'by-seat-caption');
                const name = el('span', 'by-seat-name', plain(seat.name, 40));
                const mood = el('span', 'by-seat-mood');
                box.title = T.t('desktop.beyond_stuhkreis_focus', { name: name.textContent });
                box.setAttribute('aria-label', box.title);
                label.append(name, mood);
                box.append(frame, label);
                seats.appendChild(box);
                seatNodes.push({ box, name, mood });
            });
        }

        function lineFor(data, summary) {
            const chars = Array.from(plain(data.text));
            const to = seatNodes.findIndex((s) => s.name.textContent === data.addressed);
            return {
                seat: Number(data.seat),
                name: plain(data.name, 40),
                mood: data.mood,
                to,
                summary,
                chars,
                pages: subtitles(chars),
                shown: 0
            };
        }

        function showCaption(line, progress) {
            if (st.disposed) return;
            const page = line.pages.find((p) => p.end > progress * line.chars.length) || line.pages.at(-1);
            if (!page) return;
            if (captionText.textContent !== page.text) captionText.textContent = page.text;
            if (captionName.textContent !== line.name) captionName.textContent = line.name;
            caption.hidden = false;
        }

        // Speech can be several polls behind the server. Prefer the actual voice,
        // then the current typewriter line, then the pending speaker.
        let shot;
        function syncSeats() {
            const line = st.narration || st.typing || st.instant;
            const seat = line ? line.seat : st.thinking;
            const partner = line?.to ?? -1;
            seatNodes.forEach(function (s, i) {
                s.box.classList.toggle('is-active', i === seat);
                s.box.classList.toggle('is-addressed', i === partner);
            });
            if (!shot || shot.seats !== st.cast?.seats || shot.seat !== seat || shot.line !== line) {
                const castChanged = shot?.seats !== st.cast?.seats;
                shot = {
                    seats: st.cast?.seats || [],
                    seat,
                    to: partner,
                    line,
                    thinking: !line && seat >= 0,
                    mood: line?.mood,
                    summary: line ? line.summary : st.summarizing
                };
                camera.set(shot, castChanged);
                screen.dataset.seat = String(seat);
                screen.dataset.phase = line ? 'speaking' : seat >= 0 ? 'thinking' : 'overview';
                if (line && line !== st.instant) showCaption(line, 0);
                else caption.hidden = true;
            }
            if (st.status === 'finished' && !line && !st.queue.length && !st.speechPaused) sound.finish();
        }

        // Keep the transcript pinned only while the reader is at the newest turn.
        let followLog = true;
        chat.addEventListener('scroll', () => {
            followLog = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 28;
        });

        function scrollChat() {
            if (followLog) chat.scrollTop = chat.scrollHeight;
        }

        function addTurn(data, instant, summary = false) {
            const line = lineFor(data, summary);
            const { seat, name, chars } = line;
            const box = el('article', summary ? 'by-msg by-summary' : 'by-msg');
            box.dataset.seat = String(seat);
            const head = el('header', 'by-msg-head');
            if (summary) head.appendChild(el('span', 'by-summary-label', T.t('desktop.beyond_stuhkreis_summary')));
            else head.appendChild(el('span', 'by-turn-number', String(st.turns).padStart(2, '0')));
            head.appendChild(el('span', 'by-msg-name', name));
            const moodText = T.pick('desktop.beyond_mood_', data.mood);
            if (moodText) head.appendChild(el('span', 'by-msg-mood', moodText));
            const addressed = plain(data.addressed, 40);
            if (addressed)
                head.appendChild(
                    el('span', 'by-msg-to', T.t('desktop.beyond_stuhkreis_addressed', { name: addressed }))
                );
            const body = el('p', 'by-msg-text');
            box.append(head, body);
            chatLog.appendChild(box);
            if (seatNodes[seat] && moodText) seatNodes[seat].mood.textContent = moodText;
            if (instant || reducedMotion()) {
                body.textContent = chars.join('');
            } else {
                line.body = body;
                st.queue.push(line);
            }
            scrollChat();
            return line;
        }

        function typeStep(now) {
            st.raf = 0;
            const item = st.typing;
            if (!item) return;
            item.shown = Math.min(
                item.chars.length,
                item.shown + (Math.max(0, now - item.last) * CHARS_PER_SECOND * st.tempo) / 1000
            );
            item.last = now;
            const count = Math.floor(item.shown);
            if (count !== item.count) {
                item.count = count;
                item.body.textContent = item.chars.slice(0, count).join('');
                if (!st.narration) showCaption(item, count / item.chars.length);
                scrollChat();
            }
            if (count < item.chars.length) {
                st.raf = root.requestAnimationFrame(typeStep);
                return;
            }
            st.typing = null;
            nextTyping();
            sync();
        }

        function nextTyping() {
            if (st.typing) return;
            while (st.queue[0]?.spoken) {
                const item = st.queue.shift();
                item.body.textContent = item.chars.join('');
            }
            if (!st.queue.length) return;
            st.typing = st.queue.shift();
            st.typing.last = root.performance.now();
            if (!st.paused) st.raf = root.requestAnimationFrame(typeStep);
        }

        function flushTyping() {
            if (st.raf) root.cancelAnimationFrame(st.raf);
            st.raf = 0;
            if (st.typing) st.typing.body.textContent = st.typing.chars.join('');
            st.typing = null;
            st.queue.forEach((item) => {
                item.body.textContent = item.chars.join('');
            });
            st.queue = [];
        }

        function rebuild(snapshot) {
            flushTyping();
            st.instant = null;
            clear(chatLog);
            st.turns = 0;
            seatNodes.forEach((s) => {
                s.mood.textContent = '';
            });
            asArray(snapshot?.turns).forEach(function (turn) {
                if (!isObj(turn)) return;
                st.turns++;
                addTurn(turn, true);
            });
            if (isObj(snapshot?.summary)) addTurn(snapshot.summary, true, true);
            st.thinking = -1;
            st.summarizing = false;
        }

        function active() {
            return !!st.store?.isActive();
        }

        function sync() {
            const chosen = topics.find((t) => String(t.id) === topic.value);
            const hasText = !!chosen && typeof chosen.text === 'string' && chosen.text !== '';
            const running = active() || !!st.narration || !!st.typing;
            st.store?.playback(!!st.narration || !!st.typing);
            const canStart = st.cast && hasText && !st.busy && meta.available !== false && meta.readonly !== true;
            startStop.textContent = T.t(running ? 'desktop.beyond_stop' : 'desktop.beyond_start');
            startStop.disabled = st.status === 'stopping' || (!running && !canStart);
            reshuffle.disabled = running || st.busy || meta.readonly;
            random.disabled = topic.disabled = running || st.busy || !topics.length;
            question.textContent = st.runTopic || plain(chosen?.text, 160);
            pressed(readAloud, st.readAloud && !st.speechError);
            tempoButtons.forEach((b) => pressed(b, Number(b.dataset.tempo) === st.tempo));
            const statusKey = st.paused ? 'paused' : st.status === 'finished' && running ? 'running' : st.status;
            const statusText = T.pick('desktop.beyond_status_', statusKey);
            const reasonText = BY.store.TERMINAL[statusKey] ? T.pick('desktop.beyond_reason_', st.reason) : '';
            status.textContent = [statusText, reasonText].filter(Boolean).join(' · ');
            thinking.textContent =
                st.thinking >= 0 && seatNodes[st.thinking]
                    ? T.t(
                          st.summarizing ? 'desktop.beyond_stuhkreis_summarizing' : 'desktop.beyond_stuhkreis_thinking',
                          { name: seatNodes[st.thinking].name.textContent }
                      )
                    : '';
            note.textContent = st.note || (st.speechError ? T.t('desktop.beyond_stuhkreis_speech_error') : '') ||
                (!running ? session.unavailable() : '');
            turnsLabel.textContent =
                st.turns > 0 && typeof limits.max_turns === 'number'
                    ? T.t('desktop.beyond_stuhkreis_turns', { count: st.turns, max: limits.max_turns })
                    : '';
            node.classList.toggle('has-run', !!st.runId);
            syncSeats();
            scrollChat();
        }

        function silence() {
            st.speechPaused = true;
            st.instant = null;
            speech.clear();
            flushTyping();
            sound.setEnabled(false);
            st.thinking = -1;
        }

        async function drawCast() {
            silence();
            st.busy = true;
            st.note = '';
            sync();
            const res = await BY.net.cast(ctx);
            st.busy = false;
            if (st.disposed) return false;
            if (!res.ok || !Array.isArray(res.value?.seats) || res.value.seats.length !== 4) {
                st.note = session.errorText(res);
                sync();
                return false;
            }
            st.cast = res.value;
            st.runId = '';
            st.runTopic = '';
            st.status = 'idle';
            st.reason = '';
            st.speechError = false;
            followLog = true;
            buildSeats();
            rebuild();
            sync();
            return true;
        }

        async function start() {
            if (!st.cast || active() || st.busy) return;
            // Each cast is single use. A second Start needs another draw.
            if (st.runId && !(await drawCast())) return;
            st.busy = true;
            st.note = '';
            sync();
            sound.start('stuhkreis');
            sound.setEnabled(true);
            const res = await BY.net.startStuhkreis(ctx, {
                cast_id: String(st.cast.cast_id || st.cast.ID || ''),
                topic_id: topic.value,
                locale: T.locale()
            });
            st.busy = false;
            if (st.disposed) {
                if (res.ok && res.value?.run_id) BY.net.stop(ctx, res.value.run_id);
                return;
            }
            if (!res.ok || typeof res.value?.run_id !== 'string') {
                sound.setEnabled(false);
                if (res.code === 'unknown_cast') {
                    if (await drawCast()) st.note = T.t('desktop.beyond_cast_expired');
                } else st.note = session.errorText(res);
                sync();
                return;
            }
            st.runId = res.value.run_id;
            st.runTopic = question.textContent;
            st.speechPaused = false;
            st.speechError = false;
            followLog = true;
            rebuild();
            sound.cue('bell');
            st.store?.close();
            st.store = BY.store.create(session, handlers);
            st.store.attach(st.runId);
        }

        async function stop() {
            silence();
            sync();
            if (!active()) return;
            const res = await st.store.stop();
            if (st.disposed || res.ok) return;
            st.note = session.errorText(res);
            sync();
        }

        function receive(ev, rebuilt) {
            const data = isObj(ev.data) ? ev.data : {};
            if (ev.type === 'thinking') {
                st.instant = null;
                st.thinking = Number(data.seat);
                st.summarizing = data.summary === true;
            } else if (ev.type === 'turn' || ev.type === 'summary') {
                const summary = ev.type === 'summary';
                st.thinking = -1;
                st.summarizing = false;
                let line;
                if (rebuilt) {
                    line = lineFor(data, summary);
                } else {
                    if (!summary) st.turns++;
                    line = addTurn(data, st.speechPaused, summary);
                    nextTyping();
                }
                if (summary && !st.speechPaused) sound.cue('rustle');
                if (meta.read_aloud && st.readAloud && !st.speechPaused && !st.speechError) {
                    speech.enqueue(st.runId, ev.seq, line);
                } else if (reducedMotion() && !st.speechPaused) {
                    st.instant = line;
                }
            }
        }

        const handlers = {
            onPause(paused) {
                st.paused = paused;
                camera.pause(paused);
                speech.pause(paused);
                sound.setEnabled(!paused && !st.speechPaused);
                if (paused) {
                    root.cancelAnimationFrame(st.raf);
                    st.raf = 0;
                } else if (st.typing) {
                    st.typing.last = root.performance.now();
                    st.raf = root.requestAnimationFrame(typeStep);
                }
                sync();
            },
            onEvent(ev) {
                receive(ev, false);
                sync();
            },
            onStatus(status, reason) {
                st.status = status;
                st.reason = reason;
                if (BY.store.TERMINAL[status]) {
                    st.thinking = -1;
                    st.instant = null;
                    session.refreshMeta().then(() => {
                        if (!st.disposed) {
                            meta = session.meta;
                            sync();
                        }
                    });
                }
                if (status === 'stopped' || status === 'failed') silence();
                sync();
            },
            onRebuild(snapshot, events) {
                // The snapshot includes every line. Only newly accepted events
                // affect the narration and the speaker currently thinking.
                if (!st.cast && snapshot?.cast?.seats) {
                    st.cast = snapshot.cast;
                    topic.value = String(snapshot.topic?.id || '');
                    st.runTopic = plain(snapshot.topic?.text, 160);
                    buildSeats();
                }
                rebuild(snapshot);
                if (!st.paused) asArray(events).forEach((ev) => receive(ev, true));
                sync();
            },
            onError(res) {
                silence();
                st.status = 'failed';
                st.reason = '';
                st.note = session.errorText(res);
                sync();
            }
        };

        // A missing scene must not take the transcript or controls with it.
        camera.ready
            .then(function () {
                if (!st.disposed) curtain.hidden = true;
            })
            .catch(function () {
                if (st.disposed) return;
                curtain.textContent = T.t('desktop.beyond_error_network');
                screen.classList.add('is-unavailable');
                for (const b of [minus, overview, plus, follow]) b.disabled = true;
            });
        if (session.bookmark) {
            st.runId = session.bookmark.id;
            sound.setEnabled(false);
            sound.start('stuhkreis');
            st.store = BY.store.create(session, handlers);
            st.store.attach(st.runId, session.bookmark);
        } else if (meta.readonly) sync();
        else drawCast();

        return {
            node,
            stop,
            dispose() {
                st.disposed = true;
                silence();
                sound.dispose();
                camera.dispose();
                st.store?.close();
            }
        };
    }

    BY.stuhkreis = { render };
})(window);
