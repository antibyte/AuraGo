    // The output of a run as it comes, and the input to it. One stream is one screen or one reader of a run:
    //   openRunStream(run, { from, cols, rows, onBytes, onRun, onExit, onGap, onPhase }) => stream
    //     from            offset of the first byte that is wanted, 0 for everything the server still has
    //     cols, rows      the size the program was started with, when this window has started it
    //     onBytes(bytes)  the next part, a Uint8Array. It can end in the middle of a character
    //     onGap(count)    so many bytes before the next part are lost: the server keeps the last 2 MB
    //     onRun(run)      it is being stopped, or could not be stopped
    //     onExit(run)     it has ended, and everything it wrote was here
    //     onPhase(phase)  'connecting', 'live', 'waiting', 'asking', 'parked', 'signed-out', 'refused', 'gone' or 'ended'.
    //                     runStreamText(stream) says it in words
    //   stream.send(data)          a text or bytes for the program. False when they did not go out
    //   stream.resize(cols, rows)  the size of the screen. It is sent while the keyboard is in this window
    //   stream.eof()               the end of the input, for a program without a terminal
    //   stream.park()              gives the connection back and keeps the place, for example while the screen is too slow
    //   stream.again()             connects now, also after 'parked', 'signed-out' and 'refused'. Nothing happens on a live one
    //   stream.close()             for good. The run goes on
    // When a connection breaks, run-stream-model.js says what happens. All streams of the page take turns with connecting, and
    // at most 8 are open: the one nobody has used for the longest time is parked.

    const RUN_STREAM = window.CodeStudioRunStreamModel;
    const RUN_STREAMS_MAX = 8;
    const RUN_STREAM_TURN_MS = 5000;     // A server that does not answer holds up the others no longer than that.
    const RUN_INPUT_BYTES = 32 * 1024;   // The server takes 64 KB in one frame.
    const runStreams = [];               // of all windows, the one used last at the end
    const runStreamQueue = [];
    let runStreamTurn = null;

    function openRunStream(run, options = {}) {
        const instance = state;
        const { from = 0, cols = 0, rows = 0 } = options;
        const model = RUN_STREAM.newStream(from);
        const stream = {
            runId: run.id, workspaceId: instance.workspaceId, instance, model, ws: null, timer: 0, closed: false, told: '', pty: run.pty !== false,
            size: cols && rows ? { cols, rows } : null, sentSize: cols && rows ? `${cols}x${rows}` : '', hadFocus: true
        };
        const tell = (name, value) => { if (!stream.closed && isLiveInstance(instance) && options[name]) runWithInstance(instance, () => callExtension(`${name}() of a run`, options[name], undefined, value)); };
        const phase = () => {
            if (stream.told === model.phase) return;
            stream.told = model.phase;
            tell('onPhase', model.phase);
        };
        const drop = () => {
            clearTimeout(stream.timer);
            const at = runStreamQueue.indexOf(stream);
            if (at >= 0) runStreamQueue.splice(at, 1);
            const { ws } = stream;
            stream.ws = null;
            if (ws) {
                ws.onmessage = ws.onclose = null;
                try { ws.close(); } catch (_) { /* It was not open yet. */ }
            }
            endRunStreamTurn(stream);
        };

        // What the model says about an end.
        const follow = answer => {
            if (answer.reconcile) askAboutRun();
            else if (answer.retryIn !== undefined) stream.timer = setTimeout(() => queueRunStream(stream), answer.retryIn);
            phase();
        };
        // Refused without a reason, or the container has gone: the list of runs knows what is true.
        const askAboutRun = async () => {
            await runWithInstance(instance, refreshRuns);
            if (stream.closed || model.phase !== 'asking' || !isLiveInstance(instance) || instance.workspaceId !== stream.workspaceId) return;
            const trouble = runWithInstance(instance, runsTrouble);
            const known = runWithInstance(instance, () => findRun(stream.runId));
            if (trouble && trouble.status === 401) follow(RUN_STREAM.onClose(model, 4401, ''));
            else follow(RUN_STREAM.onAnswer(model, trouble ? 'offline' : !known || known.gone ? 'gone' : RUNS.isActive(known) ? 'active' : 'ended'));
        };

        // Called when it is this one's turn.
        stream.connect = () => {
            model.phase = 'connecting';
            phase();
            if (!canWrite(instance)) { // The server would refuse it without saying why.
                endRunStreamTurn(stream);
                follow(RUN_STREAM.onClose(model, 4403, 'the desktop is read-only'));
                return;
            }
            let ws;
            try {
                ws = new WebSocket(runWithInstance(instance, () => workspaceSocketURL(`${RUNS_PATH}/${encodeURIComponent(stream.runId)}/stream?from=${model.offset}`, instance)));
            } catch (_) {
                endRunStreamTurn(stream);
                follow(RUN_STREAM.onClose(model, 1006, ''));
                return;
            }
            ws.binaryType = 'arraybuffer';
            stream.ws = ws;
            ws.onmessage = event => {
                if (event.data instanceof ArrayBuffer) {
                    const bytes = new Uint8Array(event.data);
                    RUN_STREAM.onFrame(model, bytes.length);
                    tell('onBytes', bytes);
                    return;
                }
                let frame = null;
                try { frame = JSON.parse(event.data); } catch (_) { return; }
                const answer = RUN_STREAM.onFrame(model, frame);
                if (frame.type === 'hello') {
                    endRunStreamTurn(stream);
                    phase();
                    sendRunSize(stream);
                }
                if (answer.gap) tell('onGap', answer.gap);
                const known = runBook(stream.workspaceId).runs.find(other => other.id === stream.runId) || run;
                const now = answer.exit ? { ...known, ...answer.exit } : answer.run;
                if (now) takeRun(stream.workspaceId, now);
                if (answer.run) tell('onRun', answer.run);
                if (answer.exit) tell('onExit', now);
            };
            ws.onclose = event => {
                stream.ws = null;
                stream.sentSize = ''; // Whether the last one has arrived is not known.
                endRunStreamTurn(stream);
                follow(RUN_STREAM.onClose(model, event.code, event.reason));
            };
        };

        const isOpen = () => !!stream.ws && stream.ws.readyState === WebSocket.OPEN && model.phase === 'live' && !model.exited;
        const unregister = registerDisposer(() => stream.close());
        Object.assign(stream, {
            isOpen,
            send(data) {
                if (!isOpen() || !canWrite(instance)) return false;
                const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
                for (let at = 0; at < bytes.length; at += RUN_INPUT_BYTES) stream.ws.send(bytes.slice(at, at + RUN_INPUT_BYTES));
                return true;
            },
            resize(width, height) {
                stream.size = { cols: width, rows: height };
                sendRunSize(stream);
            },
            eof() { if (isOpen() && canWrite(instance)) stream.ws.send('{"type":"eof"}'); },
            park() {
                if (stream.closed || RUN_STREAM.isOver(model)) return;
                drop();
                model.phase = 'parked';
                phase();
            },
            again() {
                if (stream.closed || RUN_STREAM.isOver(model)) return;
                useRunStream(stream);
                if (stream.ws || runStreamQueue.includes(stream)) return;
                clearTimeout(stream.timer);
                RUN_STREAM.again(model);
                queueRunStream(stream);
            },
            close() {
                if (stream.closed) return;
                stream.closed = true;
                unregister();
                drop();
                runStreams.splice(runStreams.indexOf(stream), 1);
            }
        });
        runStreams.push(stream);
        useRunStream(stream);
        queueRunStream(stream);
        return stream;
    }

    /* ---- Taking turns ---- */

    function queueRunStream(stream) {
        if (stream.closed || stream.ws || runStreamQueue.includes(stream)) return;
        runStreamQueue.push(stream);
        nextRunStream();
    }

    function nextRunStream() {
        if (runStreamTurn || !runStreamQueue.length) return;
        const stream = runStreamQueue.shift();
        const turn = runStreamTurn = { stream, timer: setTimeout(() => { if (runStreamTurn === turn) endRunStreamTurn(stream); }, RUN_STREAM_TURN_MS) };
        stream.connect();
    }

    function endRunStreamTurn(stream) {
        if (!runStreamTurn || runStreamTurn.stream !== stream) return;
        clearTimeout(runStreamTurn.timer);
        runStreamTurn = null;
        queueMicrotask(nextRunStream);
    }

    function useRunStream(stream) {
        runStreams.push(...runStreams.splice(runStreams.indexOf(stream), 1));
        const held = runStreams.filter(other => !RUN_STREAM.isOver(other.model) && other.model.phase !== 'parked');
        held.slice(0, Math.max(0, held.length - RUN_STREAMS_MAX)).forEach(other => other.park());
    }

    // The server has answered again. Who was sent away because nobody was signed in, or waits for the next attempt, goes on.
    function runStreamsReturn(workspaceId, allowed = false) {
        runStreams.filter(stream => stream.workspaceId === workspaceId && (['signed-out', 'waiting'].includes(stream.model.phase) || (allowed && stream.model.phase === 'refused'))).forEach(stream => stream.again());
    }

    /* ---- Words ---- */

    // '' while there is nothing to say.
    function runStreamText({ model }) {
        switch (model.phase) {
            case 'waiting': case 'asking': return model.attempt ? tr('codeStudio.runStreamLost', 'The connection was interrupted. Programs go on without it.') : '';
            case 'signed-out': return tr('codeStudio.runStreamSignedOut', 'You are signed out. Programs go on running.');
            case 'gone': return tr('codeStudio.runStreamGone', 'AuraGo no longer has the output of this program.');
            case 'refused': {
                const cause = model.reason ? lspCauseText(lspCloseMeaning(4403, model.reason).cause) : '';
                return cause ? tr('codeStudio.runStreamRefused', 'The output is not shown any further: {{reason}}', { reason: cause.replace(/[^.]$/, '$&.') }) : tr('codeStudio.runStreamNoReason', 'The output cannot be shown at the moment.');
            }
            default: return '';
        }
    }

    /* ---- Size ---- */

    // Two windows can show the same run. The program has one size, that of the window somebody works in.
    function sendRunSize(stream) {
        const { instance, size } = stream;
        if (!size || !stream.pty || !stream.isOpen() || !canWrite(instance) || !document.hasFocus() || !runWithInstance(instance, studioHasFocus)) return;
        const text = `${size.cols}x${size.rows}`;
        if (stream.sentSize === text) return;
        stream.sentSize = text;
        stream.ws.send(JSON.stringify({ type: 'resize', ...size }));
    }

    // The keyboard comes into a window. Another one may have changed the size since it was here last.
    function runFocusMoved(left) {
        runStreams.forEach(stream => {
            const has = !left && isLiveInstance(stream.instance) && runWithInstance(stream.instance, studioHasFocus);
            if (has && !stream.hadFocus) {
                stream.sentSize = '';
                sendRunSize(stream);
            }
            stream.hadFocus = has;
        });
    }

    document.addEventListener('focusin', () => { if (runStreams.length) runFocusMoved(false); });
    window.addEventListener('focus', () => { if (runStreams.length) runFocusMoved(false); });
    window.addEventListener('blur', () => { if (runStreams.length) runFocusMoved(true); });

    on('workspace', (_detail, instance) => runStreams.filter(stream => stream.instance === instance && stream.workspaceId !== instance.workspaceId).forEach(stream => stream.close()));
