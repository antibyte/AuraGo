import assert from 'node:assert/strict';
import { applyCut } from '../ui/js/desktop/apps/voxel-territory/erosion.js';
import { actorViews, createMatch, move, step } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { predict } from '../ui/js/desktop/apps/voxel-territory/online-state.js';
import { encodeActors, posePacket, readPose, sample } from '../ui/js/desktop/apps/voxel-territory/online-wire.js';
import { floorAt } from '../ui/js/desktop/apps/voxel-territory/world.js';

const STEP = 1 / 120;

function partialWalkwayEdge() {
    const g = createMatch({ index: 0 }), w = g.world, deck = w.decks[1], board = deck.walkway;
    const edge = 22.5, top = board.y + board.h;
    applyCut(w, [board.x0 - 1, board.y, board.z0 - 1, edge, top + 0.01, board.z1 + 1, board.serial, 2]);
    const p = g.actors[g.player];
    Object.assign(p, { x: edge - 0.15, z: deck.z, y: top, vy: -3, apex: top, height: 1.75, hp: 120,
        human: true, fall: null, rungs: null, climbing: false });
    assert.equal(floorAt(w, p.x, p.z, p.y, false, 0.34), top, 'boots still overlap the surviving walkway');
    move(g, p, 0, 0, STEP);
    assert.equal(p.y, top, 'landing did not catch the surviving walkway edge');
    assert.equal(p.vy, 0);
}

function upperLayerWalkway() {
    const g = createMatch({ index: 0 }), w = g.world, deck = w.decks[1], board = deck.walkway;
    const edge = 22.5, top = board.y + board.h, remnant = top - 0.12;
    applyCut(w, [edge - 0.8, remnant, board.z0 - 1, edge + 0.8, top + 0.01, board.z1 + 1, board.serial, 2]);
    const p = g.actors[g.player];
    Object.assign(p, { x: edge, z: deck.z, y: top, vy: -3, apex: top, height: 1.75, hp: 120,
        human: true, fall: null, rungs: null, climbing: false });
    assert.equal(floorAt(w, p.x, p.z, p.y, false, 0.34), remnant, 'lower walkway layer is not a landing');
    move(g, p, 0, 0, STEP);
    assert.equal(p.y, remnant);
    assert.equal(p.vy, 0);
}

function jumpToPartialHouseFloor() {
    const setup = () => {
        const g = createMatch({ index: 0 }), w = g.world;
        const slab = w.frames[10].parts.find(b => b.kind === 'landing' && Math.abs(b.y + b.h - 3.2) < 0.01 && b.x < 36);
        const top = slab.y + slab.h, remnant = top - 0.12;
        applyCut(w, [30.5, remnant, slab.z0 - 1, 36.5, top + 0.01, slab.z1 + 1, slab.serial, 2]);
        return { g, w, top, remnant };
    };

    const { g, w, top, remnant } = setup(), p = g.actors[g.player];
    Object.assign(p, { x: 27.3, z: 10.5, y: top, vy: 0, apex: top, height: 1.75, hp: 120, energy: 1,
        fall: null, rungs: null, climbing: false });
    const keys = { up: true, sprint: true };
    for (let i = 0; i < 120; i++) {
        keys.jump = i === 0;
        step(g, keys);
    }
    assert.ok(p.x > 33, 'player did not pass through the Hafenfeuer window');
    assert.equal(p.y, remnant, 'offline jump fell through the surviving lower floor layer');

    const online = setup(), view = online.g.actors[online.g.player];
    Object.assign(view, { x: 27.3, z: 10.5, y: online.top, vy: 0, apex: online.top, height: 1.75, hp: 120,
        energy: 1, fall: null, rungs: null, climbing: false });
    const views = actorViews(online.g), player = online.g.player;
    const wire = readPose(posePacket(1, 1, 1, 1 << player, encodeActors(views)), new Map(), 1, views.length);
    const state = { ...views[player], ...wire.rows[player] };
    assert.equal(state.human, true, 'real pose metadata must retain local-player collision rules');
    const rows = Array.from({ length: 60 }, (_, i) => sample(i + 1, { up: true, sprint: true, jump: i === 0 }));
    const predicted = predict(online.w, state, rows);
    assert.ok(predicted.x > 33, 'online prediction did not pass through the Hafenfeuer window');
    assert.equal(predicted.y, online.remnant, 'online jump fell through the surviving lower floor layer');
}

export function checkLandings() {
    partialWalkwayEdge();
    upperLayerWalkway();
    jumpToPartialHouseFloor();
}
