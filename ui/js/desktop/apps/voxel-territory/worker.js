import { createMatch, step, snapshot, giveOrder, resetRanks } from './match.js';
import { onlineMatch } from './online-play.js';
import { simulationClock } from './simulation-clock.js';
import { controlQueue } from './player-input.js';
const clock = simulationClock();
let game, remote,
    paused = true,
    keys = {},
    tap = false,
    lastForward = -1,
    cutOffset = 0,
    published = 0,
    outstanding = false,
    pending = false;
const controls = controlQueue(applyInput);
function releaseInput() {
    controls.clear();
    keys = {};
    tap = false;
    lastForward = -1;
}
self.onmessage = ({ data }) => {
    if (remote) return remote(data);
    if (data.kind === 'online' && !game) {
        remote = onlineMatch(data.options, (m) => postMessage(m), {
            apply: applyInput, release: releaseInput,
            sample() {
                const state = { ...keys, shoot: tap || keys.shoot };
                tap = false;
                for (const k of ['jump', 'prone', 'toggleDuck', 'skill', 'shove', 'reload', 'usePressed']) keys[k] = false;
                keys.slot = keys.lookX = keys.lookY = 0;
                return state;
            },
        });
        return;
    }
    if (data.kind === 'start') {
        game = createMatch(data.options);
        paused = true;
        clock.reset(performance.now());
        releaseInput();
        cutOffset = 0;
        published = 0;
        outstanding = false;
        publish();
    } else if (data.kind === 'received') {
        outstanding = false;
        // A winner or paused rank reset may never get another timer tick.
        if (pending) publish();
    } else if (data.kind === 'pause') {
        paused = data.paused;
        clock.resume(performance.now());
        releaseInput();
    } else if (!game || game.botsOnly) {
        // Observers may start or pause but never act for any roster slot.
        return;
    } else if (data.kind === 'resetRanks' && paused) {
        resetRanks(game);
        publish();
    } else if (data.kind === 'presented') {
        clock.presented(game, data.tick, data.leg);
    } else if (game.mode === 'panzerfaust' && (data.kind === 'role' || data.kind === 'slot')) {
        return;
    } else if (data.kind === 'role') {
        game.role = data.role;
        game.baseSpawn = !!data.baseSpawn;
    } else if (data.kind === 'order') giveOrder(game, data.code, data.x, data.z);
    else if (!paused && (data.kind === 'input' || data.kind === 'look' || data.kind === 'slot')) {
        controls.push(data, performance.timeOrigin + performance.now());
    }
};
function applyInput(data) {
    if (data.kind === 'slot') keys.slot = data.slot;
    else if (data.kind === 'input') {
        // A complete key press can land between worker callbacks.
        if (data.action === 'use' && data.down && !keys.use) keys.usePressed = true;
        if (data.action === 'shoot' && data.down) tap = true;
        if (data.action === 'up' && data.down) {
            const time = game?.time ?? performance.now() / 1000;
            if (keys.duck && time - lastForward < 0.28) keys.prone = true;
            lastForward = time;
        }
        if (data.down || !['jump', 'prone', 'toggleDuck', 'skill', 'reload', 'shove'].includes(data.action)) keys[data.action] = data.down;
    } else if (data.kind === 'look') {
        keys.lookX = (keys.lookX || 0) + data.dx;
        keys.lookY = (keys.lookY || 0) + data.dy;
    }
}
setInterval(() => {
    if (!game || paused || game.winner !== -1) return;
    const now = performance.now();
    // Leave room for one busy step under the 120-event cap. Discard elapsed
    // wall time during backpressure instead of replaying stale controls.
    if (outstanding && game.events.length >= 80) {
        pending = true;
        clock.resume(now);
        return;
    }
    const ticks = clock.due(game, now);
    // An acknowledgement may arrive while the clock is already at its
    // render limit. Flush the pending pose even without another step.
    if (!ticks && published === game.tick) return;
    for (let i = 0; i < ticks; i++) {
        if (!game.botsOnly) controls.advance(performance.timeOrigin + clock.boundary(ticks - 1 - i), performance.timeOrigin + now);
        const held = keys.shoot;
        if (tap) keys.shoot = true;
        const leg = game.leg;
        step(game, keys);
        if (game.leg !== leg) {
            cutOffset = 0;
            releaseInput();
            clock.reset(now);
            break;
        }
        keys.shoot = game.actors[game.player].hp ? held : false;
        tap = false;
        if (game.winner !== -1 || (outstanding && game.events.length >= 80)) break;
    }
    // Do not fill the UI thread's queue with stale 32-player poses while
    // it compiles a shader or rebuilds a damaged block. Cuts and events
    // stay in the simulation until the next complete snapshot.
    publish();
}, 1000 / 60);
function publish() {
    pending = outstanding;
    if (pending) return;
    outstanding = true;
    published = game.tick;
    postMessage(snapshot(game, cutOffset));
    cutOffset = game.world.cuts.length;
}
