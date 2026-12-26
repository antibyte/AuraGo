/* Stopping and going on: the part of dap-state.js that knows which thread the user looks at. Each function gets its `work`
   and its tools and changes nothing else.
     isHalted(session, thread) -> bool     can this thread be looked at and stepped?
     hasProgram(session) -> bool           the first session of js-debug has none of its own
     canPause(program, session) -> bool
     resume, pause, step, select           what the user does
     stopped, continued, thread, invalidated     what the adapter says
     wentOn, pauseAnswered, looked         answers to what is asked here
     useThreads, useStack                  answers that somebody else may have asked for
     settle(work, tools)                   after every event: the focus is where something can be seen, and its frames are asked for

   A session has `stops`, one for each thread that has reported a stop: { thread, order, reason, description, text, hits, all }.
   reason 'condition' is one of this page: the condition of the breakpoint cannot be evaluated, and text says why.
   thread is undefined when the adapter has not named it; 0 is a thread of js-debug. order counts the stops of all sessions.
   program.stop is the stop in the focus, with its first frame once that is known.

   The rules for the focus: { session, thread, frame }
     - It never leaves a thread that stands still because something else stops.
     - It waits for a thread that takes a step, even when another process stands still.
     - Otherwise it goes to the next stop, or to the oldest one that is left.

   Going on counts at once, before the adapter answers. If it refuses, the stops come back. A step that comes while the last one
   is still under way is remembered once and for a second, and taken when its line has been shown. */
(function (root, factory) {
    'use strict';
    const api = factory(root && root.CodeStudioDAPAdapters, root && root.CodeStudioDAPBreakpoints, root && root.CodeStudioDAPItems);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDAPStops = api;
})(typeof window !== 'undefined' ? window : null, (ADAPTERS, POINTS, ITEMS) => {
    'use strict';

    const NOBODY = { session: null, thread: null, frame: null };
    const FRAMES = 20;
    const ORDER_WAIT = 10000;
    const PRESS_LASTS = 1000;
    const STEPS = { over: 'next', into: 'stepIn', out: 'stepOut' };
    // Where the user wants to see the code he knows, and not what of the language it happens to be in.
    const OWN_CODE_FIRST = ['exception', 'pause'];

    const isLive = session => session.state === 'live' || session.state === 'launching';
    const isHalted = (session, thread) => session.stops.some(stop => stop.all || stop.thread === thread);
    const focused = work => work.p.sessions.find(session => session.id === work.p.focus.session) || null;
    const knownThread = session => {
        const [first] = Object.values(session.threads);
        return first ? first.id : ADAPTERS.adapterInfo(session.adapter).firstThread;
    };
    const hasProgram = session => !!session.parent || !ADAPTERS.adapterInfo(session.adapter).children;

    function canPause(program, session) {
        return session.state === 'live' && !session.stops.length && hasProgram(session) && !program.sessions.some(other => other.stops.length);
    }

    // What is known about the frames is old. The same one is chosen again when they are there.
    function lookAgain(p) {
        if (p.focus.frame) {
            p.frameIndex = p.focus.frame.index;
            p.focus = { ...p.focus, frame: null };
        }
        p.viewed = '';
    }

    /* ---- Going on ---- */

    function go(work, tools, socket, command, thread, step = '') {
        const session = tools.sessionOf(work, socket);
        const id = ++work.p.orders;
        const { frame } = work.p.focus;
        tools.change(work, socket, { stops: [], stepping: step, going: { id, stops: session.stops, index: frame ? frame.index : 0 } });
        tools.raise(work, socket, 'run');
        tools.request(work, socket, { owner: { does: 'go', id }, command, arguments: { threadId: thread }, wait: ORDER_WAIT });
        work.p.press = null;
        work.changes.add('threads');
    }

    function wentOn(work, tools, socket, { owner, command, arguments: asked, outcome, body, message }) {
        const session = tools.sessionOf(work, socket);
        // Something has happened since, for example the next stop. Then this answer says nothing about now.
        if (!session.going || session.going.id !== owner.id) return;
        const { stops, index } = session.going;
        if (outcome === 'refused') {
            tools.change(work, socket, { stops, stepping: '', going: null });
            tools.raise(work, socket, 'run');
            if (work.p.focus.session === session.id) Object.assign(work.p, { viewed: '', frameIndex: index });
            work.changes.add('threads');
            tools.say(work, ITEMS.refusalOf(message).text);
            return;
        }
        const others = outcome === 'ok' && command === 'continue' && body && body.allThreadsContinued === false ? stops.filter(stop => stop.thread !== asked.threadId) : [];
        tools.change(work, socket, { stops: others, going: null });
    }

    function resume(work, tools) {
        const { focus } = work.p;
        work.p.sessions.filter(session => isLive(session) && session.stops.length).forEach(session => {
            const own = session.id === focus.session && focus.thread !== undefined && isHalted(session, focus.thread) ? focus.thread : session.stops[0].thread;
            go(work, tools, session.socket, 'continue', own === undefined ? knownThread(session) : own);
        });
    }

    function step(work, tools, kind) {
        const session = focused(work);
        const { thread } = work.p.focus;
        if (!session || !isLive(session) || !Object.hasOwn(STEPS, kind) || thread === undefined) return;
        const halted = isHalted(session, thread);
        if (halted && !work.p.looking) go(work, tools, session.socket, STEPS[kind], thread, kind);
        else if (halted || session.stepping) work.p.press = { kind, until: work.now + PRESS_LASTS };
    }

    function pause(work, tools) {
        work.p.sessions.filter(session => canPause(work.p, session)).forEach(({ socket }) => {
            work.p.pausing = true;
            tools.request(work, socket, { owner: { does: 'pause' }, command: 'pause', arguments: { threadId: knownThread(tools.sessionOf(work, socket)) }, wait: ORDER_WAIT });
        });
    }

    // js-debug can say yes and not stop. Then the program goes on, and the user can ask again.
    function pauseAnswered(work, tools, socket, { outcome, message }) {
        if (outcome !== 'refused' || !work.p.pausing) return;
        work.p.pausing = false;
        tools.say(work, ITEMS.refusalOf(message).text);
    }

    /* ---- Stopping ---- */

    function stopped(work, tools, session, body) {
        if (!isLive(session)) return; // Delve reports one more after `disconnect`.
        const { p } = work;
        const { socket } = session;
        const thread = body.threadId === null ? undefined : body.threadId;
        const looker = focused(work);
        const stays = !!looker && (isHalted(looker, p.focus.thread) || (looker !== session && !!looker.stepping));
        // Numbers of frames and values are good until something runs. If it ran unseen, for example during an evaluation, they are old.
        const ran = !session.stops.length || session.stops.some(stop => stop.thread === thread);
        // The program is fine then: it stands at a breakpoint whose condition nobody can evaluate.
        const failed = ADAPTERS.failedCondition(p.adapter, body);
        const hits = POINTS.ownIds(session.points, body.hitBreakpointIds);
        const stop = {
            thread, order: ++p.stops, reason: failed ? 'condition' : String(body.reason || ''), description: failed ? '' : String(body.description || ''), text: failed || String(body.text || ''),
            hits, all: !!body.allThreadsStopped
        };
        const { points } = failed ? POINTS.conditionFailed(session.points, { condition: '', text: failed, isBroken: false }) : { points: POINTS.reached(session.points, hits) };
        if (points !== session.points) work.changes.add('breakpoints');
        tools.change(work, socket, { points, stops: [...session.stops.filter(other => other.thread !== thread), stop], going: null, stepping: '' });
        if (ran) tools.raise(work, socket, 'run');
        if (!stays) Object.assign(p, { focus: { session: session.id, thread, frame: null }, frameIndex: 0 });
        else if (ran && looker === session) lookAgain(p);
        p.pausing = false;
        if (stop.reason !== 'step') p.press = null;
        if (p.stopAt) {
            p.stopAt = null;
            tools.tellBreakpoints(work);
        }
        work.changes.add('threads');
    }

    // With a count js-debug says this at every pass, thousands of times. Then there is nothing to do.
    function continued(work, tools, session, body) {
        if (!session.stops.length && !session.going) return;
        const stops = body.allThreadsContinued === false ? session.stops.filter(stop => stop.thread !== body.threadId) : [];
        const less = stops.length !== session.stops.length;
        tools.change(work, session.socket, { stops, going: null });
        if (!less) return;
        tools.raise(work, session.socket, 'run');
        if (work.p.focus.session === session.id) lookAgain(work.p);
        work.changes.add('threads');
    }

    function thread(work, tools, session, { reason, threadId: id }) {
        if (id === undefined || id === null) return;
        const threads = { ...session.threads };
        if (reason === 'exited') delete threads[id];
        else threads[id] = threads[id] || { id, name: '' };
        const gone = reason === 'exited' && work.p.focus.session === session.id && work.p.focus.thread === id;
        tools.change(work, session.socket, {
            threads, stops: reason === 'exited' ? session.stops.filter(stop => stop.thread !== id) : session.stops, stepping: gone ? '' : session.stepping
        });
        work.changes.add('threads');
    }

    function invalidated(work, tools, session, { areas }) {
        if (!isLive(session)) return;
        const only = Array.isArray(areas) && areas.length && areas.every(area => area === 'variables');
        tools.raise(work, session.socket, only ? 'values' : 'stack');
        if (!only && work.p.focus.session === session.id) lookAgain(work.p);
        work.changes.add('values');
    }

    /* ---- Looking ---- */

    function useThreads(work, tools, socket, body) {
        const session = tools.sessionOf(work, socket);
        const list = Array.isArray(body && body.threads) ? body.threads : [];
        const threads = Object.fromEntries(list.map(({ id, name }) => [id, { id, name: String(name || '') }]));
        if (JSON.stringify(threads) !== JSON.stringify(session.threads)) work.changes.add('threads');
        // Delve does not say who has been paused. It marks the one it looks at.
        const unnamed = session.stops.find(stop => stop.thread === undefined);
        const current = list.find(({ name }) => String(name).startsWith('* ')) || list[0];
        const stops = unnamed && current ? session.stops.map(stop => (stop === unnamed ? { ...stop, thread: current.id } : stop)) : session.stops;
        tools.change(work, socket, { threads, stops });
        const { focus } = work.p;
        if (stops !== session.stops && focus.session === session.id && focus.thread === undefined) work.p.focus = { ...focus, thread: current.id };
    }

    // The first answer about the frames of the thread in the focus decides which one is chosen, whoever has asked.
    function useStack(work, tools, socket, { arguments: asked, body }) {
        const { p } = work;
        const session = tools.sessionOf(work, socket);
        if (p.focus.frame || p.focus.session !== session.id || p.focus.thread !== asked.threadId || asked.startFrame || !isHalted(session, asked.threadId)) return;
        const { frames } = ITEMS.itemsOf('stackTrace', asked, body, session);
        if (!frames.length) return;
        const stop = stopOf(session, p.focus.thread);
        const own = stop.thread !== p.focus.thread || OWN_CODE_FIRST.includes(stop.reason) ? ADAPTERS.ownFrame(body.stackFrames) : -1;
        p.focus = { ...p.focus, frame: frames[Math.min(p.frameIndex, frames.length - 1)] };
        if (own > 0 && !p.frameIndex) p.focus = { ...p.focus, frame: frames[own] };
        p.frameIndex = 0;
        p.stop = { ...stop, session: session.id, frame: frames[0] };
        const { press } = p;
        p.looking = false;
        p.press = null;
        if (press && press.until >= work.now) step(work, tools, press.kind);
    }

    function looked(work, tools, socket, { owner, command, outcome }) {
        if (work.p.viewed !== owner.key || (command === 'threads' && outcome === 'ok')) return;
        work.p.looking = false;
        if (outcome !== 'ok') work.p.press = null;
    }

    function select(work, tools, { session: id, thread: wanted, frame }) {
        const { p } = work;
        const session = p.sessions.find(other => other.id === (frame ? frame.session : id === undefined ? p.focus.session : id));
        const next = frame ? frame.thread : wanted;
        if (!session || !isLive(session) || next === undefined || next === null || !isHalted(session, next)) return;
        if (frame) {
            if (ITEMS.isCurrent(frame.at, session)) p.focus = { session: session.id, thread: next, frame };
        } else if (p.focus.session !== session.id || p.focus.thread !== next) {
            p.focus = { session: session.id, thread: next, frame: null };
            p.frameIndex = 0;
        }
        p.press = null;
    }

    const stopOf = (session, wanted) => session.stops.find(stop => stop.thread === wanted) || session.stops.find(stop => stop.all);

    function settle(work, tools) {
        const { p } = work;
        let session = focused(work);
        if (!(session && isHalted(session, p.focus.thread)) && !(session && session.stepping)) {
            const [oldest] = p.sessions.flatMap(other => other.stops.map(stop => ({ other, stop }))).sort((a, b) => a.stop.order - b.stop.order);
            if (oldest) {
                session = oldest.other;
                p.focus = { session: session.id, thread: oldest.stop.thread, frame: null };
            } else if (!session) {
                if (p.focus !== NOBODY) p.focus = NOBODY;
            }
        }
        const stop = session && isHalted(session, p.focus.thread) ? stopOf(session, p.focus.thread) : null;
        if (!stop) {
            if (p.focus.frame) p.focus = { ...p.focus, frame: null };
            Object.assign(p, { stop: null, viewed: '', looking: false, frameIndex: 0 });
            return;
        }
        if (!p.stop || p.stop.order !== stop.order || p.stop.thread !== stop.thread) p.stop = { ...stop, session: session.id, frame: null };
        const key = `${session.socket} ${stop.order} ${p.focus.thread}`;
        if (p.viewed === key) return;
        Object.assign(p, { viewed: key, looking: true });
        const asked = p.focus.thread === undefined ? { command: 'threads' } : { command: 'stackTrace', arguments: { threadId: p.focus.thread, startFrame: 0, levels: FRAMES } };
        tools.request(work, session.socket, { owner: { does: 'look', key }, ...asked, level: 'stack', urgency: 0, wait: ORDER_WAIT });
    }

    return { NOBODY, isHalted, hasProgram, canPause, resume, pause, pauseAnswered, step, select, stopped, continued, thread, invalidated, useThreads, useStack, looked, wentOn, settle };
});
