/* Beyond Stuhkreis: four drawn personalities discuss one topic; the user only watches. DOM. */
(function (root) {
    'use strict';
    const BY = root.Beyond = root.Beyond || {};
    const core = BY.core;
    const el = core.el;
    const CHARS_PER_SECOND = 30;
    const READ_ALOUD_KEY = 'aurago.beyond.readAloud';

    function readAloudPreference() {
        try { return root.localStorage.getItem(READ_ALOUD_KEY) !== 'off'; } catch (_) { return true; }
    }

    function readAloudQueue(onError) {
        const pending = [];
        let current = null;

        async function playNext() {
            if (current || !pending.length) return;
            const item = pending.shift();
            const controller = new AbortController();
            current = controller;
            let audio;
            let url;
            try {
                const blob = await BY.net.speech(item.id, item.seq, controller.signal);
                if (controller.signal.aborted) return;
                url = root.URL.createObjectURL(blob);
                audio = new root.Audio(url);
                await new Promise(function (resolve, reject) {
                    controller.signal.addEventListener('abort', resolve, { once: true });
                    audio.onended = resolve;
                    audio.onerror = reject;
                    audio.play().catch(reject);
                });
            } catch (_) {
                if (!controller.signal.aborted) {
                    pending.length = 0;
                    onError();
                }
            } finally {
                if (audio) {
                    audio.onended = null;
                    audio.onerror = null;
                    audio.pause();
                    audio.removeAttribute('src');
                }
                if (url) root.URL.revokeObjectURL(url);
                current = null;
                playNext();
            }
        }

        return {
            enqueue: function (id, seq) {
                pending.push({ id: id, seq: seq });
                playNext();
            },
            clear: function () {
                pending.length = 0;
                if (current) current.abort();
            }
        };
    }

    function button(className, label, onClick) {
        const b = el('button', className, label);
        b.type = 'button';
        b.addEventListener('click', onClick);
        return b;
    }

    function render(session) {
        const T = session.T;
        const ctx = session.ctx;
        const meta = session.meta || {};
        const topics = core.asArray(meta.topics);
        const limits = core.isObj(meta.limits) ? meta.limits : {};
        const st = {
            cast: null, runId: '', store: null, status: 'idle', reason: '', turns: 0, thinking: -1, speaker: -1,
            tempo: 1, busy: false, disposed: false, raf: 0, queue: [], typing: null, note: '', summarizing: false,
            readAloud: readAloudPreference(), speechError: false, speechPaused: false
        };
        const speech = readAloudQueue(function () {
            st.speechError = true;
            sync();
        });

        const node = el('div', 'by-stuhkreis');
        const toolbar = el('div', 'by-toolbar');
        const topic = el('select', 'by-select by-topic');
        topic.setAttribute('aria-label', T.t('desktop.beyond_stuhkreis_topic'));
        const random = button('by-btn', T.t('desktop.beyond_stuhkreis_topic_random'), function () {
            const usable = topics.filter(function (t) {
                return core.isObj(t) && typeof t.text === 'string' && t.text !== '';
            });
            if (!usable.length) return;
            const pick = usable[Math.floor(Math.random() * usable.length)];
            topic.value = String(pick.id);
            sync();
        });
        const startStop = button('by-btn by-btn-primary', T.t('desktop.beyond_start'), function () {
            if (st.store && st.store.isActive()) stop(); else start();
        });
        const reshuffle = button('by-btn', T.t('desktop.beyond_stuhkreis_reshuffle'), drawCast);
        const readAloud = button('by-btn by-btn-ghost by-read-aloud', T.t('desktop.beyond_stuhkreis_read_aloud'), function () {
            st.readAloud = st.speechError || !st.readAloud;
            st.speechError = false;
            try { root.localStorage.setItem(READ_ALOUD_KEY, st.readAloud ? 'on' : 'off'); } catch (_) {}
            if (!st.readAloud) speech.clear();
            sync();
        });
        const tempo = el('div', 'by-tempo');
        tempo.setAttribute('role', 'group');
        tempo.setAttribute('aria-label', T.t('desktop.beyond_tempo'));
        const tempoButtons = BY.TEMPOS.map(function (value) {
            const b = button('by-btn by-btn-ghost', value + '×', function () {
                st.tempo = value;
                sync();
            });
            b.dataset.tempo = String(value);
            tempo.appendChild(b);
            return b;
        });
        const status = el('span', 'by-run-status');
        status.setAttribute('role', 'status');
        const turnsLabel = el('span', 'by-turns');
        toolbar.appendChild(topic);
        toolbar.appendChild(random);
        toolbar.appendChild(startStop);
        toolbar.appendChild(tempo);
        toolbar.appendChild(reshuffle);
        if (meta.read_aloud === true) toolbar.appendChild(readAloud);
        toolbar.appendChild(status);
        toolbar.appendChild(turnsLabel);
        node.appendChild(toolbar);

        const seats = el('div', 'by-seats');
        node.appendChild(seats);
        const chat = el('div', 'by-chat');
        chat.setAttribute('aria-live', 'polite');
        const chatLog = el('div', 'by-chat-log');
        const thinking = el('p', 'by-thinking');
        chat.appendChild(chatLog);
        chat.appendChild(thinking);
        node.appendChild(chat);
        const note = el('p', 'by-hint');
        node.appendChild(note);

        // ---- seats -------------------------------------------------------------
        const seatNodes = [];
        function buildSeats() {
            core.clear(seats);
            seatNodes.length = 0;
            const list = st.cast && core.asArray(st.cast.seats) ? st.cast.seats : [];
            for (let i = 0; i < 4; i++) {
                const seat = list[i];
                const box = el('figure', 'by-seat');
                box.dataset.seat = String(i);
                const frame = el('div', 'by-seat-frame');
                if (seat && typeof seat.poster === 'string' && seat.poster !== '') {
                    const img = el('img', 'by-seat-poster');
                    img.src = seat.poster;
                    img.alt = '';
                    img.decoding = 'async';
                    img.addEventListener('error', function () {
                        img.remove();
                    });
                    frame.appendChild(img);
                }
                box.appendChild(frame);
                const caption = el('figcaption', 'by-seat-caption');
                const name = el('span', 'by-seat-name', seat ? core.plain(seat.name, 40) : '');
                const mood = el('span', 'by-seat-mood');
                caption.appendChild(name);
                caption.appendChild(mood);
                box.appendChild(caption);
                seats.appendChild(box);
                seatNodes.push({ box: box, name: name, mood: mood });
            }
        }

        function syncSeats() {
            for (let i = 0; i < seatNodes.length; i++) {
                const active = i === st.thinking || i === st.speaker;
                seatNodes[i].box.classList.toggle('is-active', active);
            }
        }

        // ---- chat --------------------------------------------------------------
        function scrollChat() {
            chat.scrollTop = chat.scrollHeight;
        }

        function addTurn(data, instant, summary) {
            const seat = Number(data.seat);
            const box = el('article', summary ? 'by-msg by-summary' : 'by-msg');
            box.dataset.seat = String(seat);
            const head = el('header', 'by-msg-head');
            if (summary) head.appendChild(el('span', 'by-summary-label', T.t('desktop.beyond_stuhkreis_summary')));
            const name = core.plain(data.name, 40);
            head.appendChild(el('span', 'by-msg-name', name));
            const moodText = T.pick('desktop.beyond_mood_', data.mood);
            if (moodText) head.appendChild(el('span', 'by-msg-mood', moodText));
            const addressed = core.plain(data.addressed, 40);
            if (addressed) head.appendChild(el('span', 'by-msg-to', T.t('desktop.beyond_stuhkreis_addressed', { name: addressed })));
            box.appendChild(head);
            const body = el('p', 'by-msg-text');
            box.appendChild(body);
            chatLog.appendChild(box);
            if (seat >= 0 && seat < seatNodes.length && moodText) seatNodes[seat].mood.textContent = moodText;
            const text = core.plain(data.text);
            const item = { body: body, chars: Array.from(text), shown: 0, seat: seat };
            if (instant || core.reducedMotion()) {
                body.textContent = text;
                item.shown = item.chars.length;
            } else {
                st.queue.push(item);
            }
            scrollChat();
        }

        function typeStep(now) {
            st.raf = 0;
            const item = st.typing;
            if (!item) return;
            const dt = Math.max(0, (now - item.last) / 1000);
            item.last = now;
            item.shown = Math.min(item.chars.length, item.shown + Math.max(1, Math.floor(dt * CHARS_PER_SECOND * st.tempo)));
            item.body.textContent = item.chars.slice(0, item.shown).join('');
            if (item.shown < item.chars.length) {
                st.raf = root.requestAnimationFrame(typeStep);
                return;
            }
            st.typing = null;
            st.speaker = -1;
            syncSeats();
            nextTyping();
        }

        function nextTyping() {
            if (st.typing || !st.queue.length) return;
            st.typing = st.queue.shift();
            st.typing.last = root.performance.now();
            st.speaker = st.typing.seat;
            syncSeats();
            st.raf = root.requestAnimationFrame(typeStep);
        }

        function flushTyping() {
            if (st.raf) root.cancelAnimationFrame(st.raf);
            st.raf = 0;
            st.queue.forEach(function (item) {
                item.body.textContent = item.chars.join('');
            });
            st.queue = [];
            if (st.typing) st.typing.body.textContent = st.typing.chars.join('');
            st.typing = null;
            st.speaker = -1;
            syncSeats();
        }

        function rebuild(snapshot) {
            flushTyping();
            core.clear(chatLog);
            st.turns = 0;
            seatNodes.forEach(function (s) {
                s.mood.textContent = '';
            });
            core.asArray(snapshot && snapshot.turns).forEach(function (turn) {
                if (!core.isObj(turn)) return;
                st.turns++;
                addTurn(turn, true);
            });
            if (snapshot && core.isObj(snapshot.summary)) addTurn(snapshot.summary, true, true);
            st.thinking = -1;
            st.summarizing = false;
            syncSeats();
        }

        function queueSpeech(ev) {
            if (meta.read_aloud === true && st.readAloud && !st.speechPaused && !st.speechError) {
                speech.enqueue(st.runId, ev.seq);
            }
        }

        // ---- controls ----------------------------------------------------------
        function active() {
            return !!(st.store && st.store.isActive());
        }

        function sync() {
            const chosen = topics.find(function (t) {
                return core.isObj(t) && String(t.id) === topic.value;
            });
            const hasText = !!chosen && typeof chosen.text === 'string' && chosen.text !== '';
            const canStart = !!st.cast && hasText && !active() && !st.busy && meta.available !== false && meta.readonly !== true;
            startStop.textContent = active() ? T.t('desktop.beyond_stop') : T.t('desktop.beyond_start');
            startStop.disabled = active() ? false : !canStart;
            reshuffle.disabled = active() || st.busy;
            random.disabled = active() || !topics.length;
            topic.disabled = active() || !topics.length;
            const speaking = st.readAloud && !st.speechError;
            readAloud.classList.toggle('is-selected', speaking);
            readAloud.setAttribute('aria-pressed', String(speaking));
            tempoButtons.forEach(function (b) {
                b.classList.toggle('is-selected', Number(b.dataset.tempo) === st.tempo);
                b.setAttribute('aria-pressed', Number(b.dataset.tempo) === st.tempo ? 'true' : 'false');
            });
            const statusText = T.pick('desktop.beyond_status_', st.status);
            const reasonText = st.status === 'finished' || st.status === 'failed' || st.status === 'stopped'
                ? T.pick('desktop.beyond_reason_', st.reason) : '';
            status.textContent = [statusText, reasonText].filter(Boolean).join(' · ');
            thinking.textContent = st.thinking >= 0 && seatNodes[st.thinking]
                ? T.t(st.summarizing ? 'desktop.beyond_stuhkreis_summarizing' : 'desktop.beyond_stuhkreis_thinking', { name: seatNodes[st.thinking].name.textContent }) : '';
            note.textContent = st.note || (st.speechError ? T.t('desktop.beyond_stuhkreis_speech_error') : '');
            turnsLabel.textContent = st.turns > 0 && typeof limits.max_turns === 'number'
                ? T.t('desktop.beyond_stuhkreis_turns', { count: st.turns, max: limits.max_turns }) : '';
        }

        function drawCast() {
            speech.clear();
            st.busy = true;
            st.note = '';
            sync();
            BY.net.cast(ctx).then(function (res) {
                st.busy = false;
                if (st.disposed) return;
                if (!res.ok || !core.isObj(res.value) || !Array.isArray(res.value.seats)) {
                    st.note = session.errorText(res);
                    sync();
                    return;
                }
                st.cast = res.value;
                st.turns = 0;
                st.thinking = -1;
                flushTyping();
                core.clear(chatLog);
                buildSeats();
                syncSeats();
                sync();
            });
        }

        function start() {
            if (!st.cast || active()) return;
            speech.clear();
            st.busy = true;
            st.note = '';
            sync();
            BY.net.startStuhkreis(ctx, {
                cast_id: String(st.cast.cast_id || st.cast.ID || ''),
                topic_id: topic.value,
                locale: T.locale()
            }).then(function (res) {
                st.busy = false;
                if (st.disposed) return;
                if (!res.ok || !core.isObj(res.value) || typeof res.value.run_id !== 'string') {
                    st.note = session.errorText(res);
                    sync();
                    return;
                }
                st.runId = res.value.run_id;
                st.turns = 0;
                st.thinking = -1;
                st.summarizing = false;
                st.speechPaused = false;
                st.speechError = false;
                flushTyping();
                core.clear(chatLog);
                st.store = BY.store.create(ctx, handlers);
                st.store.attach(st.runId);
                sync();
            });
        }

        function stop() {
            if (!st.store) return;
            st.speechPaused = true;
            speech.clear();
            st.store.stop().then(function (res) {
                if (st.disposed || res.ok) return;
                st.note = session.errorText(res);
                sync();
            });
        }

        const handlers = {
            onEvent: function (ev) {
                const data = core.isObj(ev.data) ? ev.data : {};
                if (ev.type === 'thinking') {
                    st.thinking = Number(data.seat);
                    st.summarizing = data.summary === true;
                    syncSeats();
                    sync();
                } else if (ev.type === 'turn' || ev.type === 'summary') {
                    st.thinking = -1;
                    st.summarizing = false;
                    if (ev.type === 'turn') st.turns++;
                    addTurn(data, false, ev.type === 'summary');
                    queueSpeech(ev);
                    syncSeats();
                    nextTyping();
                    sync();
                }
            },
            onStatus: function (status, reason) {
                st.status = status;
                st.reason = reason;
                if (status === 'finished' || status === 'failed' || status === 'stopped') st.thinking = -1;
                if (status === 'stopped') speech.clear();
                syncSeats();
                sync();
            },
            onRebuild: function (snapshot, events) {
                // Render the snapshot once. The store supplies only new events for speech and the active seat.
                rebuild(snapshot);
                core.asArray(events).forEach(function (ev) {
                    const data = core.isObj(ev.data) ? ev.data : {};
                    if (ev.type === 'thinking') {
                        st.thinking = Number(data.seat);
                        st.summarizing = data.summary === true;
                    } else if (ev.type === 'turn' || ev.type === 'summary') {
                        st.thinking = -1;
                        st.summarizing = false;
                        queueSpeech(ev);
                    }
                });
                syncSeats();
                sync();
            },
            onError: function (code) {
                speech.clear();
                st.status = 'failed';
                st.reason = '';
                st.note = session.errorText({ status: 0, code: code });
                sync();
            }
        };

        // ---- start -------------------------------------------------------------
        topics.forEach(function (t) {
            if (!core.isObj(t)) return;
            const option = el('option');
            option.value = String(t.id);
            const level = T.t('desktop.beyond_stuhkreis_level', { level: t.level });
            const category = T.pick('desktop.beyond_topic_cat_', t.category);
            const text = core.plain(t.text, 160);
            option.textContent = [level, category, text].filter(Boolean).join(' · ');
            if (text === '') option.disabled = true;
            topic.appendChild(option);
        });
        buildSeats();
        sync();
        drawCast();

        return {
            node: node,
            stop: stop,
            dispose: function () {
                st.disposed = true;
                speech.clear();
                flushTyping();
                if (st.store) {
                    const running = st.store.isActive();
                    const id = st.runId;
                    st.store.close();
                    if (running && id) BY.net.stop(ctx, id);
                }
            }
        };
    }

    BY.stuhkreis = { render: render };
})(typeof window !== 'undefined' ? window : globalThis);
