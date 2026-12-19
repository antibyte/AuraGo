import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = await readFile(path.join(root, 'ui/js/desktop/apps/chess-engine.js'), 'utf8');
const loadFactory = new Function('window', 'Worker', source + '\nreturn window.createChessEngine;');

function createHarness(options = {}) {
    const instances = [];
    const state = { holdUci: !!options.holdUci };
    class FakeWorker {
        constructor(url) {
            this.url = url;
            this.posted = [];
            this.listeners = { message: [], error: [], messageerror: [] };
            this.terminated = false;
            instances.push(this);
        }
        addEventListener(type, fn) {
            (this.listeners[type] || (this.listeners[type] = [])).push(fn);
        }
        postMessage(message) {
            const text = String(message);
            this.posted.push(text);
            if (text === 'uci' && !state.holdUci) queueMicrotask(() => this.emit('message', 'uciok'));
            if (text === 'isready') queueMicrotask(() => this.emit('message', 'readyok'));
        }
        emit(type, data) {
            const event = type === 'message' ? { data } : { message: 'boom' };
            for (const fn of (this.listeners[type] || []).slice()) fn(event);
        }
        terminate() {
            this.terminated = true;
        }
        matching(prefix) {
            return this.posted.filter(line => line.startsWith(prefix));
        }
    }
    const createChessEngine = loadFactory({ setTimeout, clearTimeout }, FakeWorker);
    const engine = createChessEngine({ workerUrl: '/fake-stockfish.js' });
    return { engine, instances, state };
}

const tick = () => new Promise(resolve => setTimeout(resolve, 0));

async function waitFor(predicate, label, timeoutMs = 1500) {
    const started = Date.now();
    while (!predicate()) {
        if (Date.now() - started > timeoutMs) throw new Error('Timed out waiting for ' + label);
        await new Promise(resolve => setTimeout(resolve, 5));
    }
}

/* Depth follows the strength slider (1..20 -> 3..15) and every search carries
   a time budget below the caller's timeout. Bound scores are ignored. */
{
    const { engine, instances } = createHarness();
    const movePromise = engine.findMove({ fen: 'fen-one', legalMoves: ['E2E4'], strength: 20 });
    await waitFor(() => instances[0]?.matching('go ').length === 1, 'first search');
    const worker = instances[0];
    assert.equal(worker.url, '/fake-stockfish.js');
    assert.deepEqual(worker.posted.slice(0, 2), ['uci', 'isready']);
    assert.equal(worker.matching('go ')[0], 'go depth 15 movetime 5000');
    worker.emit('message', 'bestmove e2e4');
    assert.equal(await movePromise, 'e2e4');

    const analysis = engine.analyse({ fen: 'fen-two', legalMoves: ['e7e5'], strength: 20, depth: 16, timeoutMs: 20000 });
    await waitFor(() => worker.matching('go ').length === 2, 'analysis search');
    assert.equal(worker.matching('go ')[1], 'go depth 16 movetime 12000');
    worker.emit('message', 'info depth 16 score cp 80 lowerbound pv e7e5');
    worker.emit('message', 'info depth 16 score cp 42 pv e7e5');
    worker.emit('message', 'bestmove e7e5');
    assert.deepEqual(await analysis, { move: 'e7e5', score: { cp: 42 } });

    const gentle = engine.findMove({ fen: 'fen-three', legalMoves: ['e2e4'], strength: 8 });
    await waitFor(() => worker.matching('go ').length === 3, 'gentle search');
    assert.equal(worker.matching('go ')[2], 'go depth 7 movetime 5000');
    worker.emit('message', 'bestmove e2e4');
    assert.equal(await gentle, 'e2e4');
    engine.dispose();
}

/* A superseding search must stop the old search and wait for its bestmove;
   the stale move must never be delivered to the new caller, even when it is
   legal in the new position. */
{
    const { engine, instances } = createHarness();
    const first = engine.findMove({ fen: 'fen-a', legalMoves: ['d1e2'], strength: 20 });
    const firstRejected = assert.rejects(first, /Superseded by a new search/);
    await waitFor(() => instances[0]?.matching('go ').length === 1, 'first search');
    const worker = instances[0];

    const second = engine.findMove({ fen: 'fen-b', legalMoves: ['d1e2', 'e2e4'], strength: 8 });
    await waitFor(() => worker.posted.includes('stop'), 'stop of superseded search');
    assert.equal(worker.matching('position fen fen-b').length, 0, 'the new position waits for the stale bestmove');
    await firstRejected;

    worker.emit('message', 'info depth 15 score cp 120 pv d1e2');
    worker.emit('message', 'bestmove d1e2');
    await waitFor(() => worker.matching('position fen fen-b').length === 1, 'second search starts');
    assert.equal(worker.matching('go ').length, 2);
    assert.equal(worker.matching('go ')[1], 'go depth 7 movetime 5000');
    worker.emit('message', 'bestmove e2e4');
    assert.equal(await second, 'e2e4');
    engine.dispose();
}

/* A timeout stops the running search; the next search waits for the late
   bestmove and then runs normally. */
{
    const { engine, instances } = createHarness();
    const slow = engine.findMove({ fen: 'fen-a', legalMoves: ['e2e4'], strength: 8, timeoutMs: 300 });
    const slowRejected = assert.rejects(slow, err => err.chessCode === 'engine_timeout');
    await waitFor(() => instances[0]?.matching('go ').length === 1, 'slow search');
    const worker = instances[0];
    await slowRejected;
    assert.ok(worker.posted.includes('stop'), 'a timeout sends stop');

    const next = engine.findMove({ fen: 'fen-b', legalMoves: ['e2e4'], strength: 8 });
    await tick();
    assert.equal(worker.matching('position fen fen-b').length, 0, 'the next search waits for the stopped one');
    worker.emit('message', 'bestmove e2e4');
    await waitFor(() => worker.matching('position fen fen-b').length === 1, 'next search starts');
    worker.emit('message', 'bestmove e2e4');
    assert.equal(await next, 'e2e4');
    engine.dispose();
}

/* A worker failure rejects pending callers instead of hanging them, and a
   later search respawns the worker. */
{
    const { engine, instances, state } = createHarness({ holdUci: true });
    const starting = engine.findMove({ fen: 'fen-a', legalMoves: ['e2e4'], strength: 8 });
    const startingRejected = assert.rejects(starting, err => err.chessCode === 'engine_worker_failed');
    await waitFor(() => instances.length === 1 && instances[0].posted.includes('uci'), 'worker creation');
    instances[0].emit('error');
    await startingRejected;
    assert.equal(instances[0].terminated, true, 'the failed worker is terminated');

    state.holdUci = false;
    const respawned = engine.findMove({ fen: 'fen-b', legalMoves: ['e2e4'], strength: 8 });
    await waitFor(() => instances.length === 2 && instances[1].matching('go ').length === 1, 'worker respawn');
    instances[1].emit('message', 'bestmove e2e4');
    assert.equal(await respawned, 'e2e4');

    const broken = engine.findMove({ fen: 'fen-c', legalMoves: ['e2e4'], strength: 8 });
    const brokenRejected = assert.rejects(broken, err => err.chessCode === 'engine_worker_failed');
    await waitFor(() => instances[1].matching('go ').length === 2, 'search on live worker');
    instances[1].emit('error');
    await brokenRejected;
    assert.equal(instances[1].terminated, true);
    engine.dispose();
}

/* Starting a new game cancels the old search, resets the engine and keeps
   ordering: stop, ucinewgame, then the next position. */
{
    const { engine, instances } = createHarness();
    const oldGame = engine.findMove({ fen: 'fen-a', legalMoves: ['e2e4'], strength: 8 });
    const oldRejected = assert.rejects(oldGame, /Superseded by a new game/);
    await waitFor(() => instances[0]?.matching('go ').length === 1, 'old game search');
    const worker = instances[0];
    engine.newGame();
    await oldRejected;
    await waitFor(() => worker.posted.includes('ucinewgame'), 'new game reset');
    assert.ok(worker.posted.indexOf('stop') < worker.posted.indexOf('ucinewgame'), 'stop precedes ucinewgame');

    const newGame = engine.findMove({ fen: 'fen-b', legalMoves: ['e2e4'], strength: 8 });
    await tick();
    assert.equal(worker.matching('position fen fen-b').length, 0, 'new game waits for the cancelled search');
    worker.emit('message', 'bestmove e2e4');
    await waitFor(() => worker.matching('position fen fen-b').length === 1, 'new game search starts');
    assert.ok(worker.posted.indexOf('ucinewgame') < worker.posted.indexOf('position fen fen-b'), 'reset precedes the new search');
    worker.emit('message', 'bestmove e2e4');
    assert.equal(await newGame, 'e2e4');
    engine.dispose();
}

/* Disposal settles running searches and shuts the worker down. */
{
    const { engine, instances } = createHarness();
    const running = engine.findMove({ fen: 'fen-a', legalMoves: ['e2e4'], strength: 8 });
    const runningRejected = assert.rejects(running, /Chess engine disposed/);
    await waitFor(() => instances[0]?.matching('go ').length === 1, 'search before dispose');
    engine.dispose();
    await runningRejected;
    assert.ok(instances[0].posted.includes('quit'), 'dispose says quit');
    assert.equal(instances[0].terminated, true);
    await assert.rejects(engine.findMove({ fen: 'fen-b', legalMoves: ['e2e4'] }), /Chess engine disposed/);
}

console.log('chess engine bridge ok: depth/time budgets, supersede, timeout, worker recovery, new game and dispose passed.');
