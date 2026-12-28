import { connect } from './online-connect.js';
import { STEP, clamp } from './maps.js';
import { sample, readPose } from './online-wire.js';
import { landscape, predict, hiddenActor } from './online-state.js';

// A dedicated worker is either local simulation or a network client, never both.
export function onlineMatch(options, post, controls) {
    let welcome, seat, map, link, fields, meta, pose, events, latest;
    let sent = 0, pending = false, delivered = -1, lastSeen = 0, seq = 0, shown = 0;
    let paused = false, closed = false, attempt = 0, connection = 0, lastTime = 0, jitter = 0;
    let epoch = 0, retryAt = 0, timer, lastFrame = 0;
    const bases = new Map(), rows = [];
    const notify = data => post({ kind: 'network', ...data });
    const envelope = m => ({ world: seat.world, serial: seat.serial, life: seat.life, generation: seat.generation, ...m });
    const send = (m, fast) => { if (seat) link?.send(envelope(m), fast); };
    function reset() {
        delivered = -1;
        pose = latest = undefined;
        seq = shown = lastTime = jitter = 0;
        fields = {};
        meta = [];
        events = [];
        rows.length = 0;
        bases.clear();
        controls.release();
    }
    function publish() {
        if (!seat || pending || !pose || fields.player == null || !fields.objective || !map ||
            (pose.tick === delivered && fields.winner === -1) ||
            pose.rows.some((a, i) => a && !meta[i])) return;
        const { tick } = pose;
        const actors = Array.from({ length: 2 * welcome.teamSize }, (_, id) => {
            const p = pose.rows[id];
            return p ? { ...meta[id], ...p, id } : hiddenActor(id, welcome.teamSize);
        });
        if (actors[fields.player].hidden && seat.mode !== 'free') return;
        latest = actors[fields.player];
        const time = tick * STEP;
        const cuts = map.world.cuts.slice(sent);
        pending = true;
        attempt = retryAt = 0;
        lastFrame = performance.now();
        delivered = tick;
        sent += cuts.length;
        post({ ...fields, actors, tick, time, remaining: Math.max(0, welcome.duration - time),
            online: seat.mode, serial: seat.serial, session: connection, delay: clamp(5 + jitter * .18, 5, 11),
            botsOnly: seat.mode !== 'play', pos: seat.pos, cuts, events: events.splice(0) });
    }
    function message(m, pipe) {
        if (closed) return;
        lastSeen = performance.now();
        if (m.k === 'welcome') {
            map = landscape(m);
            welcome = m;
            sent = 0;
            lastFrame = lastSeen;
            seat = null;
            reset();
            connection++;
            notify({ ...m, transport: pipe.type });
            pipe.send({ k: 'ready', world: m.world, checksum: m.checksum });
        } else if (m.k === 'region') {
            map.apply(m);
            pipe.send({ k: 'regionAck', world: m.world, n: m.n });
        } else if (m.k === 'sync') {
            if (m.world !== welcome.world || !map.ready(m.n)) throw Error('sync');
            pipe.send({ k: 'sync', world: m.world, n: m.n });
        } else if (m.k === 'seat') {
            if (seat?.serial !== m.serial) reset();
            seat = m;
            if (seat.mode === 'wait' || (seat.mode === 'team' && seat.look < 0)) attempt = retryAt = 0;
            lastFrame = lastSeen;
            if (paused) pipe.send(envelope({ k: 'focus', quiet: true }));
            notify(m);
        } else if (m.k === 'info' && seat && m.serial === seat.serial) {
            Object.assign(fields, m.changes);
            for (const [id, data, patch] of m.actors) {
                if (patch && !meta[id]) throw Error('sync');
                meta[id] = patch ? { ...meta[id], ...data } : data;
            }
            events.push(...m.events);
            if (events.length > 200) events.splice(0, events.length - 200);
            map.sync(fields);
            // A final result must still arrive if its last datagram was lost.
            if (fields.winner !== -1 && pose && m.tick > pose.tick) pose = { ...pose, tick: m.tick };
            if (pose && (pose.tick !== delivered || m.changes.winner >= 0)) publish();
        } else if (m instanceof Uint8Array && seat) {
            const frame = readPose(m, bases, seat.serial, 2 * welcome.teamSize);
            if (!frame) return;
            // Last team standing keeps sending tick zero until both sides have joined.
            if (frame.tick === 0 && pose?.tick === 0) lastFrame = lastSeen;
            if (frame.tick <= (pose?.tick ?? -1)) return;
            if (lastTime) jitter += (Math.abs(lastSeen - lastTime - (frame.tick - pose.tick) * 1000 / 120) - jitter) * .1;
            lastTime = lastSeen;
            pose = frame;
            while (rows.length && rows[0][0] <= pose.ack) rows.shift();
            if (seat.mode !== 'play' || paused) pipe.send(envelope({ k: 'ack', ack: pose.tick }), true);
            publish();
        } else if (m.k === 'error') finish(m.code);
        else if (['chat', 'saving', 'saved', 'next', 'latency'].includes(m.k)) notify(m);
    }
    function finish(code) {
        if (closed) return;
        closed = true;
        clearTimeout(timer);
        link?.close();
        notify({ k: 'error', code });
    }
    function retry() {
        if (closed) return;
        // Invalidate callbacks before closing. A delayed transport close or
        // a welcome from an old handshake must not displace the new socket.
        epoch++;
        link?.close();
        link = seat = null;
        pending = false;
        reset();
        retryAt ||= Date.now();
        if (Date.now() - retryAt >= 90000) return finish('offline');
        notify({ k: 'retry', attempt: ++attempt });
        timer = setTimeout(open, Math.min(3000, 250 * 2 ** (attempt - 1)));
    }
    async function open() {
        if (closed) return;
        clearTimeout(timer);
        timer = null;
        const id = ++epoch;
        const current = () => !closed && id === epoch;
        try {
            const channel = await connect({ ...options, tcp: options.tcp || attempt % 2 === 0 && attempt > 0 },
                (m, pipe) => { if (current()) message(m, pipe); },
                () => { if (current()) retry(); });
            if (!current()) channel.close();
            else link = channel;
        } catch (e) {
            if (!current()) return;
            if (welcome && !['invalid', 'key', 'replaced', 'version', 'latency'].includes(e.message)) retry();
            else finish(e.message);
        }
    }
    open();
    self.addEventListener('online', () => {
        if (timer && !closed && !link) open();
    });
    setInterval(() => {
        if (closed || !link) return;
        const now = performance.now();
        if (now - lastSeen > 4500) return retry();
        // Keep-alives can still arrive when the datagram lane has stalled.
        if (seat && seat.mode !== 'wait' && (seat.mode !== 'team' || seat.look >= 0) &&
            !pending && (fields.winner ?? -1) === -1 && now - lastFrame > 8000) return retry();
        if (paused || !seat || seat.mode !== 'play' || !pose || fields.winner !== -1) return;
        const keys = controls.sample();
        const row = sample(++seq, keys);
        rows.push(row);
        // Replay unacknowledged movement across a round trip, including jitter.
        // Keep only half a second locally and send the usual two redundant inputs.
        if (rows.length > 30) rows.shift();
        send({ k: 'i', rows: rows.slice(-3), ack: pose.tick, shown }, true);
        if (latest?.hp && !latest.fall) {
            const position = predict(map.world, { ...latest, ...pose.rows[fields.player] }, rows);
            if (position) post({ kind: 'prediction', tick: delivered, serial: seat.serial, position });
        }
    }, 1000 / 60);
    return data => {
        if (data.kind === 'received') {
            pending = false;
            if (pose && delivered !== pose.tick) publish();
        } else if (data.kind === 'leave') {
            link?.send({ k: 'leave' });
            closed = true;
            clearTimeout(timer);
            setTimeout(() => { link?.close(); self.close(); }, 120);
        } else if (data.kind === 'pause') {
            paused = data.paused;
            controls.release();
            rows.length = 0;
            send({ k: 'focus', quiet: paused, through: seq });
        } else if (data.kind === 'next') {
            options.play = !!data.play;
            send({ k: 'next', play: options.play, team: options.team });
        } else if (data.kind === 'watch') send({ k: 'watch', dir: Math.sign(data.dir) });
        else if (seat?.mode === 'play') {
            if (data.kind === 'presented') shown = data.tick;
            else if (data.kind === 'role') {
                options.role = data.role;
                send({ k: 'role', role: data.role, base: data.baseSpawn });
            } else if (data.kind === 'chat') send({ k: 'chat', text: data.text });
            else if (data.kind === 'order') send({ k: 'order', code: data.code, x: data.x, z: data.z });
            else if (!paused && ['look', 'input', 'slot'].includes(data.kind)) controls.apply(data);
        }
    };
}
