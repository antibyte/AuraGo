/* The Seventh Echo. Board states are integers. No real-time timers, stage RNG or renderer dependencies. */
(function (root) {
    'use strict';

    // Cell numbers run left to right from zero. The two travellers share a board and can pass each other.
    const trials = [
        { kind: 'lights', n: 3, initial: [0, 4, 8] },
        { kind: 'beam', n: 4, source: 8, target: 15, stars: [6, 11], mirrors: [9, 5, 7, 1, 13], initial: 12 },
        { kind: 'twins', n: 5, walls: [6, 8, 11, 13, 16], goals: [0, 17] },
        { kind: 'lights', n: 4, initial: [0, 2, 5, 7, 9, 10, 12] },
        { kind: 'beam', n: 5, source: 20, target: 11, stars: [23, 9, 1, 16, 13, 7],
            mirrors: [24, 4, 0, 15, 18, 8, 6, 12], initial: 170 },
        { kind: 'twins', n: 6, walls: [1, 8, 10, 12, 16, 20, 23, 27, 32, 34], goals: [11, 35] }
    ];
    const directions = ['right', 'down', 'left', 'up'];
    const size = trials.length;
    const STAY = size + 1;
    const FREE = size + 2;

    function progress(sim) {
        const s = sim.profile.npcFlags?.['echo.path'];
        return s > 0 && s <= FREE ? s : 0;
    }

    function mastered(sim, index) {
        return index < Math.min(size, progress(sim)) && !!(sim.profile.npcFlags?.['echo.stars'] & (1 << index));
    }

    function near(sim) {
        return !!(sim && sim.mode === 'campaign' && sim.levelId && sim.state === 'playing' &&
            !sim.interior && !sim.encounter && Math.abs(sim.player.x - sim.stage.spawn.x - 56) <= 120 &&
            Math.abs(sim.player.y - sim.stage.spawn.y) < 70);
    }

    function neighbour(n, cell, dir) {
        const next = cell + [1, n, -1, -n][dir];
        return next < 0 || next >= n * n || Math.abs(next % n - cell % n) > 1 ? -1 : next;
    }

    function cross(n, cell) {
        let mask = 1 << cell;
        for (let d = 0; d < 4; d++) {
            const at = neighbour(n, cell, d);
            if (at >= 0) mask |= 1 << at;
        }
        return mask;
    }

    function trace(def, state) {
        const path = [];
        const seen = new Set();
        let dir = 0;
        let cell = def.source;
        while (cell >= 0 && !seen.has(4 * cell + dir)) {
            seen.add(4 * cell + dir);
            path.push(cell);
            if (cell === def.target) break;
            const i = def.mirrors.indexOf(cell);
            if (i >= 0) dir ^= state & (1 << i) ? 3 : 1;
            cell = neighbour(def.n, cell, dir);
        }
        return { path, won: cell === def.target && def.stars.every(k => path.includes(k)) };
    }

    function twins(state) { return [state & 63, state >> 6]; }

    function move(def, state, action) {
        if (def.kind === 'lights') return state ^ cross(def.n, action);
        if (def.kind === 'beam') return state ^ (1 << def.mirrors.indexOf(action));
        const [sun, moon] = twins(state);
        function walk(cell, dir) {
            const next = neighbour(def.n, cell, dir);
            return next < 0 || def.walls.includes(next) ? cell : next;
        }
        return walk(sun, action) + 64 * walk(moon, action ^ 2);
    }

    function solved(def, state) {
        if (def.kind === 'lights') return state === (1 << def.n ** 2) - 1;
        if (def.kind === 'beam') return trace(def, state).won;
        return state === def.goals[0] + 64 * def.goals[1];
    }

    // Only the first row is a free choice. Every later press is forced by the dark light above it.
    function chase(def, state) {
        const n = def.n;
        let best = null;
        for (let first = 0; first < 1 << n; first++) {
            let bits = state;
            const path = [];
            for (let cell = 0; cell < n * n; cell++) {
                if (cell < n ? first & (1 << cell) : !(bits & (1 << (cell - n)))) {
                    bits ^= cross(n, cell);
                    path.push(cell);
                }
            }
            if (solved(def, bits) && (!best || path.length < best.length)) best = path;
        }
        return best;
    }

    // Breadth first from the current position, including after a detour. At most 1296 twin positions.
    function solve(board) {
        const { def, state, actions } = board;
        if (def.kind === 'lights') return chase(def, state);
        const queue = [{ value: state, path: [] }];
        const seen = new Set([state]);
        for (const { value, path } of queue) {
            if (solved(def, value)) return path;
            for (const action of actions) {
                const next = move(def, value, action);
                if (seen.has(next)) continue;
                seen.add(next);
                queue.push({ value: next, path: path.concat(action) });
            }
        }
        return null;
    }

    function create(index) {
        const def = trials[index];
        const n = def.n;
        const state = def.kind === 'lights' ? def.initial.reduce((v, k) => move(def, v, k), (1 << n ** 2) - 1) :
            def.kind === 'twins' ? n * (n - 1) + 64 * (n - 1) : def.initial;
        const actions = def.mirrors || Array.from({ length: def.walls ? 4 : n * n }, (_, i) => i);
        const board = { def, index, state, actions, history: [], steps: 0, won: false };
        board.par = solve(board).length;
        return board;
    }

    function play(board, action) {
        if (board.won || !board.actions.includes(action)) return false;
        const next = move(board.def, board.state, action);
        if (next === board.state) return false;
        if (board.history.length >= 128) board.history.shift();
        board.history.push(board.state);
        board.state = next;
        board.steps++;
        board.won = solved(board.def, next);
        return true;
    }

    function undo(board) {
        if (board.won || !board.history.length) return;
        board.state = board.history.pop();
        board.steps--;
    }

    function claim(sim, board) {
        const current = progress(sim);
        const npc = root.RunenpfadNpcs;
        if (!board.won || !near(sim) || board.index > current) return false;
        if (board.index === current) {
            if (!npc.setFlag(sim, 'echo.path', current + 1)) return false;
            npc.addCoins(sim, 12);
        }
        if (board.steps <= board.par && !mastered(sim, board.index)) {
            npc.setFlag(sim, 'echo.stars', (npc.getFlag(sim, 'echo.stars') & 63) | (1 << board.index));
        }
        return true;
    }

    function choose(sim, ending) {
        return near(sim) && progress(sim) === size && (ending === STAY || ending === FREE) &&
            root.RunenpfadNpcs.setFlag(sim, 'echo.path', ending);
    }

    // Called only on the first activation of a checkpoint. Do not change daily or tower balance.
    function checkpoint(sim, cp) {
        if (sim.mode !== 'campaign' || !sim.levelId) return;
        const ending = progress(sim);
        if (ending === STAY) sim.player.hp = Math.min(sim.player.maxHp, sim.player.hp + 1);
        else if (ending === FREE) root.RunenpfadNpcs.addCoins(sim, 5);
        else return;
        root.RunenpfadPhysics.pushEvent(sim, 'echo_gift', { x: cp.x, y: cp.y, kind: ending === STAY ? 'heart' : 'gold' });
    }

    // One chase per stage visit. Use the same clock as the level so menus and encounters cost no time.
    const BONUS = 250;
    function race(sim) {
        if (sim.mode !== 'campaign' || !sim.levelId || sim.state !== 'playing') return;
        const cp = sim.stage.checkpoints[0];
        if (!cp) return;
        const start = sim.stage.spawn.x + 180;
        if (!sim.echoRace) {
            if (sim.player.x < start || cp.activated || !progress(sim) || cp.x <= start) return;
            const duration = 3 + (cp.x - start) / 145;
            sim.echoRace = { start, duration, deadline: sim.elapsed + duration, finished: false };
            root.RunenpfadPhysics.pushEvent(sim, 'echo_race', { x: start, y: cp.y });
        }
        const r = sim.echoRace;
        if (r.finished || (!cp.activated && sim.elapsed < r.deadline)) return;
        r.finished = true;
        r.end = sim.elapsed;
        r.won = cp.activated && sim.elapsed <= r.deadline;
        if (r.won) {
            sim.stageScore += BONUS;
            root.RunenpfadPhysics.pushEvent(sim, 'echo_win', { x: cp.x, y: cp.y - 36 });
        }
    }

    root.RunenpfadEcho = { trials, directions, STAY, FREE, BONUS, near, progress, mastered, create, trace, twins, solve, play, undo, claim, choose, checkpoint, race };
})(typeof window !== 'undefined' ? window : globalThis);
