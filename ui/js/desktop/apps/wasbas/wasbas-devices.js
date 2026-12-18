/* WasBas parent device shell (AI and media plan 1, §4.4). The sandboxed runner never gets a MediaStream, a device
   list or a permission API. This module owns microphone and camera capture in the parent page:
   - Toolbar buttons (data-mic / data-cam: off, pending, on). Only a trusted click turns a device on or off.
   - A consent bar (.wb-consent, role="alertdialog") when the running program asks (wb:device-request). Allow and Deny
     are trusted clicks; Escape means Deny; at most one bar per device kind.
   - Microphone: one session feeds the level meter (every 40 ms, for MicLevel) and, when the program imports wb_mic.*,
     a 16 kHz mono PCM pump (wb:mic blocks of 1600 samples).
   - Camera: a hidden muted video element and a pump of at most one frame in flight (wb:cam with a sequence number,
     released only by the matching ack(seq)). A frame is never resent.
   - Flow control: wb:mic and wb:levels share one sequence; the runner acks the highest one it handled
     (wb:mic-ack, ackStream(seq)). Beyond LEVEL_WINDOW unacked messages levels are dropped, beyond MIC_WINDOW blocks
     are dropped, so the memory in flight is bounded. When the runner acks nothing for STALL_MS while a device has
     traffic waiting, that capture stops and the state becomes 'off' (a new request shows the bar again).
   - A device the user turned off, or denied, answers later requests of the same run with 'denied' and no bar.
   Publishes WasBasIDE.createDevices({host, t, micButton, camButton, native, send(msg, transfer), levels(levels, seq),
   onMicError, onCamError, focus, stopping(), now(), hostReach}) → {enable(imports), request(msg), release(kind), ack(seq),
   ackStream(seq), watchdog(), reset(), dispose()}.
   send() posts parent → runner messages (wb:device, wb:mic, wb:cam) and adds the run id. */
(function () {
    'use strict';

    const IDE = window.WasBasIDE = window.WasBasIDE || {};
    const KINDS = ['mic', 'cam'];
    const PCM_RATE = 16000;
    const PCM_BLOCK = 1600;
    const CAM_MIN_GAP_MS = 33;
    const METER_MS = 40;
    const WATCH_MS = 1000;
    const STALL_MS = 5000; // no ack from the runner for this long while traffic waits: stop that capture
    const LEVEL_WINDOW = 32; // unacked wb:mic / wb:levels messages after which levels are dropped
    const MIC_WINDOW = 80; // ... and after which PCM blocks are dropped (about 2 s of audio, 0.5 MB)

    // SEND_ROWS lists the imports that can carry data out of the browser tab. With one of them in the program the
    // consent bar adds a line saying so. It is the single list for the IDE, the installed player and exports.
    //  - every wb_net row (HTTP request and body, WebSocket): any wb_net import counts, see sendsOut();
    //  - wb_host rows whose arguments leave the tab for the server or a service, as text, bytes or documents:
    //    the agent, decisions, server action, HTTPS service, service socket send, channel send and broadcast, the
    //    server-side file writes, database inserts and updates, and the DOCX, XLSX and PDF writers.
    //  Left out: wb_host rows that only read, list, open, close, delete or ask for state (file_read, file_list,
    //  db_select, db_query, file_delete, db_delete, host_* and server_user), service_socket_open, receive and close,
    //  channel_open, receive and close. wb_ai (on-device models), wb_speech (local voices), wb_io (the program's own
    //  store) and wb_data stay inside the tab.
    const SEND_ROWS = new Set(['agent_ask', 'decide', 'server_call', 'service_request', 'service_socket_send',
        'channel_send', 'channel_broadcast', 'file_write', 'file_append', 'file_write_bytes', 'db_insert', 'db_update',
        'docx_create', 'xlsx_create', 'pdf_create'].map(name => 'wb_host.' + name));
    // hostReach: the wb_host rows can work in this host (an export without a server backend has none).
    function sendsOut(list, hostReach) {
        return list.some(name => name.startsWith('wb_net.') || (hostReach && SEND_ROWS.has(name)));
    }

    // makeResampler turns blocks of mono input at `rate` into 16 kHz output with linear interpolation. It is
    // continuous across blocks: prev is the last input sample, t the fractional read position in [0, 1).
    function makeResampler(rate, emit) {
        const step = rate / PCM_RATE;
        let prev = 0, t = 0, block = new Float32Array(PCM_BLOCK), fill = 0;
        return function push(x) {
            if (!x.length) return;
            const arr = new Float32Array(x.length + 1);
            arr[0] = prev;
            arr.set(x, 1);
            let p = t;
            while (p < x.length) {
                const j = Math.floor(p), f = p - j;
                block[fill++] = arr[j] + (arr[j + 1] - arr[j]) * f;
                if (fill === PCM_BLOCK) {
                    emit(block);
                    block = new Float32Array(PCM_BLOCK);
                    fill = 0;
                }
                p += step;
            }
            t = p - x.length;
            prev = x[x.length - 1];
        };
    }

    // fitBox scales a video of vw by vh down into w by h, keeping the aspect ratio.
    function fitBox(vw, vh, w, h) {
        const k = Math.min(1, w / vw, h / vh);
        return { width: Math.max(1, Math.round(vw * k)), height: Math.max(1, Math.round(vh * k)) };
    }

    function createDevices(opts) {
        const { host, t, send } = opts;
        const native = !!opts.native;
        const dev = {};
        for (const kind of KINDS) {
            dev[kind] = {
                kind, button: kind === 'mic' ? opts.micButton : opts.camButton, state: 'off', session: null,
                denied: false, bar: null, wanted: false, box: { width: 640, height: 480 }
            };
        }
        let pump = false; // the program imports wb_mic.*
        let sends = false; // the program holds a row that can send data out: the bar says so
        const hostReach = opts.hostReach !== false;
        let camSeq = 0;
        let camPending = null; // {seq, at} of the camera frame awaiting ack(seq), or null
        let streamSeq = 0; // last sequence number given to a wb:mic or wb:levels message
        let streamAcked = 0; // highest sequence number the runner acked
        let streamProgress = 0; // time of the last ack, or of the first message after the queue was empty
        let watchTimer = 0;
        let disposed = false;
        const clock = typeof opts.now === 'function' ? opts.now : () => performance.now();
        const isStopping = () => typeof opts.stopping === 'function' && !!opts.stopping();
        const outstanding = () => streamSeq - streamAcked;

        function report(kind, err) {
            const fn = kind === 'mic' ? opts.onMicError : opts.onCamError;
            if (typeof fn === 'function') fn(err);
        }
        function post(kind, state) { send({ type: 'wb:device', kind, state }); }
        function setState(d, value) {
            d.state = value;
            syncWatch();
            const b = d.button;
            if (!b) return;
            b.dataset[d.kind] = value;
            b.setAttribute('aria-pressed', String(value === 'on'));
            b.title = t('wasbas.toolbar.' + d.kind + '_' + value);
            b.setAttribute('aria-label', b.title);
        }
        // syncWatch runs the watchdog timer only while a device is on.
        function syncWatch() {
            const any = KINDS.some(kind => dev[kind].state === 'on');
            if (any && !watchTimer) watchTimer = setInterval(watchdog, WATCH_MS);
            else if (!any && watchTimer) {
                clearInterval(watchTimer);
                watchTimer = 0;
            }
        }
        function watchdog() {
            const now = clock();
            const m = dev.mic, c = dev.cam;
            if (m.state === 'on' && m.session && outstanding() > 0 && now - streamProgress > STALL_MS) stopAndTell(m);
            if (c.state === 'on' && c.session && camPending && now - camPending.at > STALL_MS) stopAndTell(c);
        }
        // sendLevels gives the level message a sequence number; levels are dropped when the runner is behind.
        function sendLevels(levels) {
            if (typeof opts.levels !== 'function') return;
            if (levels !== null && outstanding() >= LEVEL_WINDOW) return;
            if (outstanding() === 0) streamProgress = clock();
            opts.levels(levels, ++streamSeq);
        }
        function showButton(d, shown) { if (d.button) d.button.hidden = !shown; }

        // teardown stops capture and returns the device to off. Nothing is sent.
        function teardown(d) {
            const s = d.session;
            d.session = null;
            if (s) {
                s.dead = true;
                clearInterval(s.timer);
                if (s.proc) s.proc.onaudioprocess = null;
                for (const node of [s.proc, s.gain, s.source]) if (node) try { node.disconnect(); } catch (_) { /* gone */ }
                if (s.stream) for (const track of s.stream.getTracks()) track.stop();
                if (s.ctx) s.ctx.close().catch(() => {});
                if (s.video) {
                    s.video.srcObject = null;
                    s.video.remove();
                }
            }
            if (d.kind === 'cam') camPending = null;
            setState(d, 'off');
            if (d.kind === 'mic') sendLevels(null);
        }

        // ---- Microphone ----------------------------------------------------------------------------------------
        function watchMic(d, s, meter) {
            meter.fftSize = 1024;
            meter.smoothingTimeConstant = 0.55;
            meter.maxDecibels = -12;
            meter.minDecibels = -78;
            const wave = new Float32Array(meter.fftSize);
            const bins = new Uint8Array(meter.frequencyBinCount);
            s.timer = setInterval(() => {
                if (d.session !== s) return;
                const b = d.button;
                if (document.hidden || (b && !b.isConnected)) return stopAndTell(d);
                meter.getFloatTimeDomainData(wave);
                meter.getByteFrequencyData(bins);
                let energy = 0;
                for (const x of wave) energy += x * x;
                const levels = [Math.min(255, Math.round(255 * Math.sqrt(energy / wave.length))), 0, 0, 0];
                for (let i = 1; i < bins.length; i++) {
                    const hz = i * s.ctx.sampleRate / meter.fftSize;
                    const band = hz < 250 ? 1 : hz < 2500 ? 2 : 3;
                    levels[band] = Math.max(levels[band], bins[i]);
                }
                sendLevels(levels.map(v => v / 255));
            }, METER_MS);
        }
        function attachPump(d, s) {
            if (s.proc || !s.ctx || !s.source) return;
            const channels = Math.max(1, s.source.channelCount || 1);
            const proc = s.ctx.createScriptProcessor(4096, channels, 1);
            const gain = s.ctx.createGain();
            gain.gain.value = 0; // never monitor the microphone on the speakers
            const push = makeResampler(s.ctx.sampleRate, block => {
                if (d.session !== s || outstanding() >= MIC_WINDOW) return; // a runner that is behind loses audio, not memory
                if (outstanding() === 0) streamProgress = clock();
                send({ type: 'wb:mic', samples: block, seq: ++streamSeq }, [block.buffer]);
            });
            proc.onaudioprocess = event => {
                if (d.session !== s || !pump) return;
                const input = event.inputBuffer, n = input.length, chans = input.numberOfChannels;
                const mono = new Float32Array(n);
                for (let c = 0; c < chans; c++) {
                    const data = input.getChannelData(c);
                    for (let i = 0; i < n; i++) mono[i] += data[i];
                }
                if (chans > 1) for (let i = 0; i < n; i++) mono[i] /= chans;
                push(mono);
            };
            s.source.connect(proc);
            proc.connect(gain);
            gain.connect(s.ctx.destination);
            s.proc = proc;
            s.gain = gain;
        }
        async function openMic(d, s) {
            s.ctx = new AudioContext();
            await s.ctx.resume();
            if (d.session !== s) return false;
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            if (d.session !== s) {
                for (const track of stream.getTracks()) track.stop();
                return false;
            }
            s.stream = stream;
            for (const track of stream.getTracks()) track.addEventListener('ended', () => { if (d.session === s) stopAndTell(d); });
            const meter = s.ctx.createAnalyser();
            s.source = s.ctx.createMediaStreamSource(stream);
            s.source.connect(meter); // levels only; the analyser has no output
            watchMic(d, s, meter);
            if (pump) attachPump(d, s);
            return true;
        }

        // ---- Camera --------------------------------------------------------------------------------------------
        function schedule(d, s) {
            if (d.session !== s || s.dead) return;
            const v = s.video;
            const next = () => frame(d, s);
            if (typeof v.requestVideoFrameCallback === 'function') v.requestVideoFrameCallback(next);
            else requestAnimationFrame(next);
        }
        function frame(d, s) {
            if (d.session !== s || s.dead) return;
            const v = s.video, now = performance.now();
            // At most one frame is in flight and it is never resent: only its ack, or the watchdog, ends the wait.
            if (!camPending && now - s.last >= CAM_MIN_GAP_MS && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
                s.last = now;
                const seq = ++camSeq;
                camPending = { seq, at: clock() };
                const clear = () => { if (camPending && camPending.seq === seq) camPending = null; };
                const box = fitBox(v.videoWidth, v.videoHeight, d.box.width, d.box.height);
                createImageBitmap(v, { resizeWidth: box.width, resizeHeight: box.height, resizeQuality: 'low' }).then(bmp => {
                    if (d.session !== s || s.dead) {
                        bmp.close();
                        clear();
                        return;
                    }
                    try {
                        send({ type: 'wb:cam', frame: bmp, width: box.width, height: box.height, seq }, [bmp]);
                    } catch (_) {
                        bmp.close();
                        clear();
                    }
                }, clear);
            }
            schedule(d, s);
        }
        async function openCam(d, s) {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: { width: { ideal: d.box.width }, height: { ideal: d.box.height } }
            });
            if (d.session !== s) {
                for (const track of stream.getTracks()) track.stop();
                return false;
            }
            s.stream = stream;
            for (const track of stream.getTracks()) track.addEventListener('ended', () => { if (d.session === s) stopAndTell(d); });
            const v = document.createElement('video');
            v.className = 'wb-cam-video';
            v.muted = true;
            v.playsInline = true;
            v.setAttribute('playsinline', '');
            v.setAttribute('aria-hidden', 'true');
            v.srcObject = stream;
            s.video = v;
            s.last = 0;
            host.appendChild(v);
            await v.play();
            if (d.session !== s) return false;
            schedule(d, s);
            return true;
        }

        // ---- Start, stop, answers ------------------------------------------------------------------------------
        function stopAndTell(d) {
            if (!d.session) return;
            teardown(d);
            post(d.kind, 'off');
        }
        async function start(d, origin) {
            const s = { origin, dead: false };
            d.session = s;
            setState(d, 'pending');
            try {
                const ok = d.kind === 'mic' ? await openMic(d, s) : await openCam(d, s);
                if (!ok || d.session !== s) return;
                d.denied = false;
                if (d.kind === 'mic') streamProgress = clock();
                setState(d, 'on');
                post(d.kind, 'on');
            } catch (err) {
                if (d.session !== s) return;
                teardown(d);
                const denied = !!err && err.name === 'NotAllowedError';
                if (denied) d.denied = true;
                post(d.kind, denied ? 'denied' : 'unavailable');
                report(d.kind, err);
            }
        }
        function toggle(d, event) {
            if (!event.isTrusted || (d.button && d.button.hidden) || document.hidden) return;
            if (d.state === 'pending') {
                const fromRequest = d.session && d.session.origin === 'request';
                teardown(d);
                if (fromRequest) {
                    d.denied = true;
                    post(d.kind, 'denied');
                } else post(d.kind, 'off');
                return;
            }
            if (d.state === 'on') {
                teardown(d);
                d.denied = true; // G19: the user's off switch is final for this run
                post(d.kind, 'off');
                return;
            }
            closeBar(d);
            start(d, 'toolbar');
        }

        // ---- Consent bar ---------------------------------------------------------------------------------------
        function closeBar(d) {
            if (!d.bar) return;
            d.bar.remove();
            d.bar = null;
        }
        function answer(d, allow) {
            closeBar(d);
            if (allow) start(d, 'request');
            else {
                d.denied = true;
                post(d.kind, 'denied');
            }
            if (typeof opts.focus === 'function') opts.focus();
        }
        function showBar(d) {
            const bar = document.createElement('div');
            bar.className = 'wb-consent';
            bar.dataset.kind = d.kind;
            bar.setAttribute('role', 'alertdialog');
            const text = document.createElement('p');
            text.className = 'wb-consent-text';
            text.id = 'wb-consent-' + d.kind + '-text';
            text.textContent = t('wasbas.consent.' + d.kind);
            bar.setAttribute('aria-labelledby', text.id);
            const allow = document.createElement('button');
            allow.type = 'button';
            allow.className = 'wb-btn wb-consent-btn';
            allow.dataset.act = 'allow';
            allow.textContent = t('wasbas.consent.allow');
            const deny = document.createElement('button');
            deny.type = 'button';
            deny.className = 'wb-btn wb-consent-btn';
            deny.dataset.act = 'deny';
            deny.textContent = t('wasbas.consent.deny');
            bar.append(text);
            if (sends) {
                const note = document.createElement('p');
                note.className = 'wb-consent-send';
                note.id = text.id + '-send';
                note.textContent = t('wasbas.consent.send');
                bar.setAttribute('aria-describedby', note.id);
                bar.append(note);
            }
            bar.append(allow, deny);
            bar.addEventListener('click', event => {
                if (!event.isTrusted || d.bar !== bar) return;
                const act = event.target instanceof Element ? event.target.closest('[data-act]') : null;
                if (!act || !bar.contains(act)) return;
                answer(d, act.dataset.act === 'allow');
            });
            bar.addEventListener('keydown', event => {
                if (event.key !== 'Escape' || !event.isTrusted || d.bar !== bar) return;
                event.preventDefault();
                event.stopPropagation();
                answer(d, false);
            });
            d.bar = bar;
            host.appendChild(bar);
            // The declining button takes the focus: a key press meant for a program the user was typing in must
            // not grant a device.
            deny.focus();
        }

        // ---- Public API ----------------------------------------------------------------------------------------
        function enable(imports) {
            const list = Array.isArray(imports) ? imports.map(String) : [];
            const micWanted = list.some(name => name.startsWith('wb_mic.') || name === 'wb_snd.mic_level');
            const camWanted = list.some(name => name.startsWith('wb_cam.'));
            pump = list.some(name => name.startsWith('wb_mic.'));
            sends = sendsOut(list, hostReach);
            dev.mic.wanted = micWanted;
            dev.cam.wanted = camWanted;
            showButton(dev.mic, micWanted);
            showButton(dev.cam, camWanted);
            const m = dev.mic.session;
            if (pump && m && m.stream && !m.proc) attachPump(dev.mic, m);
        }
        function request(msg) {
            if (disposed || !msg || !KINDS.includes(msg.kind)) return;
            const d = dev[msg.kind];
            if (isStopping()) return post(d.kind, 'denied'); // the run is ending: no bar, no capture
            if (d.kind === 'cam' && Number.isInteger(msg.width) && Number.isInteger(msg.height)) {
                d.box = { width: msg.width, height: msg.height };
            }
            if (!window.isSecureContext || !navigator.mediaDevices || (d.kind === 'cam' && native)) {
                return post(d.kind, 'unavailable');
            }
            if (d.state === 'on') return post(d.kind, 'on');
            if (d.denied) return post(d.kind, 'denied');
            if (d.bar || d.state === 'pending') return; // the pending answer follows by itself
            showBar(d);
        }
        function release(kind) {
            const d = dev[kind];
            if (!d) return;
            closeBar(d);
            if (d.session) teardown(d);
            post(kind, 'off');
        }
        // ack(seq) releases the camera frame with that sequence number; any other ack is ignored.
        function ack(seq) {
            if (camPending && Number.isInteger(seq) && seq === camPending.seq) camPending = null;
        }
        // ackStream(seq) credits every wb:mic / wb:levels message up to seq; an ack that is old or ahead is ignored.
        function ackStream(seq) {
            if (!Number.isInteger(seq) || seq <= streamAcked || seq > streamSeq) return;
            streamAcked = seq;
            streamProgress = clock();
        }
        function reset() {
            for (const kind of KINDS) {
                const d = dev[kind];
                closeBar(d);
                teardown(d);
                d.denied = false;
                d.wanted = false;
                showButton(d, false);
            }
            pump = false;
            camSeq = streamSeq = streamAcked = 0;
            camPending = null;
        }
        function stopAll() {
            for (const kind of KINDS) if (dev[kind].session) stopAndTell(dev[kind]);
        }
        const clicks = {};
        for (const kind of KINDS) {
            const d = dev[kind];
            showButton(d, false);
            setState(d, 'off');
            if (d.button) {
                clicks[kind] = event => toggle(d, event);
                d.button.addEventListener('click', clicks[kind]);
            }
        }
        function hidden() { if (document.hidden) stopAll(); }
        window.addEventListener('pagehide', stopAll);
        document.addEventListener('visibilitychange', hidden);
        function dispose() {
            reset();
            disposed = true;
            for (const kind of KINDS) if (clicks[kind]) dev[kind].button.removeEventListener('click', clicks[kind]);
            window.removeEventListener('pagehide', stopAll);
            document.removeEventListener('visibilitychange', hidden);
            if (watchTimer) clearInterval(watchTimer);
            watchTimer = 0;
        }
        return { enable, request, release, ack, ackStream, watchdog, reset, dispose };
    }

    IDE.createDevices = createDevices;
    IDE.devicesUtil = { makeResampler, fitBox };
})();
