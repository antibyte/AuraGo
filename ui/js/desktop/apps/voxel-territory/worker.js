import { createMatch, step, snapshot, giveOrder } from './match.js';
let game,
    paused = true,
    last = 0,
    remainder = 0,
    keys = {},
    tap = false,
    lastForward = -1,
    cutOffset = 0,
    outstanding = 0;
self.onmessage = ({ data }) => {
    if (data.kind === 'start') {
        game = createMatch(data.options);
        paused = true;
        remainder = 0;
        keys = {};
        cutOffset = 0;
        outstanding = 1;
        postMessage(snapshot(game));
    } else if (data.kind === 'received') {
        outstanding = Math.max(0, outstanding - 1);
    } else if (data.kind === 'pause') {
        paused = data.paused;
        last = performance.now();
        keys = {};
        tap = false;
        lastForward = -1;
    } else if (!game || game.botsOnly) {
        // Observers may start or pause but never act for any roster slot.
        return;
    } else if (game.mode === 'panzerfaust' && (data.kind === 'role' || data.kind === 'slot')) {
        return;
    } else if (data.kind === 'role') {
        game.role = data.role;
        game.baseSpawn = !!data.baseSpawn;
    } else if (data.kind === 'slot' && !paused) keys.slot = data.slot;
    else if (data.kind === 'order') giveOrder(game, data.code, data.x, data.z);
    else if (data.kind === 'input' && !paused) {
        // A complete key press can land between worker callbacks.
        if (data.action === 'use' && data.down && !keys.use) keys.usePressed = true;
        if (data.action === 'shoot' && data.down) tap = true;
        if (data.action === 'up' && data.down) {
            if (keys.duck && game.time - lastForward < 0.28) keys.prone = true;
            lastForward = game.time;
        }
        if (data.down || !['jump', 'prone', 'toggleDuck', 'skill', 'reload'].includes(data.action)) keys[data.action] = data.down;
    } else if (data.kind === 'look' && !paused) {
        keys.lookX = (keys.lookX || 0) + data.dx;
        keys.lookY = (keys.lookY || 0) + data.dy;
    }
};
setInterval(() => {
    if (!game || paused || game.winner !== -1) return;
    const now = performance.now();
    remainder += Math.min(120, now - last) * 0.12;
    last = now;
    if (remainder < 1) return;
    while (remainder >= 1) {
        const held = keys.shoot;
        if (tap) keys.shoot = true;
        const leg = game.leg;
        step(game, keys);
        if (game.leg !== leg) {
            cutOffset = 0;
            keys = {};
            tap = false;
            remainder = 0;
            break;
        }
        keys.shoot = game.actors[game.player].hp ? held : false;
        tap = false;
        remainder--;
    }
    // Do not fill the UI thread's queue with stale 32-player poses while
    // it compiles a shader or rebuilds a damaged block. Cuts and events
    // stay in the simulation until the next complete snapshot.
    if (outstanding && game.winner === -1 && game.events.length < 80) return;
    outstanding++;
    postMessage(snapshot(game, cutOffset));
    cutOffset = game.world.cuts.length;
}, 1000 / 60);
