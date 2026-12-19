(function () {
    'use strict';

    const DEFAULT_WORKER_URL = '/js/vendor/stockfish/stockfish-19-lite-single.js';
    const SUPERSEDED_MESSAGE = 'Superseded by a new search.';
    const STOP_GRACE_MS = 1500;
    const NORMAL_MOVE_CAP_MS = 5000;
    const ANALYSIS_CAP_MS = 12000;

    function createChessEngine(options = {}) {
        const workerUrl = options.workerUrl || DEFAULT_WORKER_URL;
        let worker = null;
        let ready = false;
        let readyWaiters = [];
        let activeSearch = null;
        let pendingSearch = null;
        let disposed = false;

        function postMessage(message) {
            if (worker && !disposed) worker.postMessage(message);
        }

        function resolveReady() {
            ready = true;
            const waiters = readyWaiters.slice();
            readyWaiters = [];
            waiters.forEach(waiter => waiter.resolve());
        }

        function rejectReady(error) {
            const waiters = readyWaiters.slice();
            readyWaiters = [];
            waiters.forEach(waiter => waiter.reject(error));
        }

        function chessErr(code, fallback) {
            const err = new Error(fallback);
            err.chessCode = code;
            return err;
        }

        function clearSearchTimers(search) {
            if (search.timeoutId) {
                window.clearTimeout(search.timeoutId);
                search.timeoutId = null;
            }
            if (search.stopTimer) {
                window.clearTimeout(search.stopTimer);
                search.stopTimer = null;
            }
        }

        function failSearch(search, error) {
            if (!search || search.settled) return;
            search.settled = true;
            clearSearchTimers(search);
            search.reject(error);
        }

        function cancelSearch(search, error) {
            if (!search) return;
            search.cancelled = true;
            failSearch(search, error);
        }

        /* Stockfish answers one search at a time. A superseded or timed-out
           search keeps the engine slot until its bestmove arrives; only then
           may the next `position`/`go` be posted, or the stale bestmove would
           be read as the answer to the new search. */
        function stopActive(error) {
            if (!activeSearch || activeSearch.cancelled) return;
            cancelSearch(activeSearch, error);
            postMessage('stop');
        }

        function dropWorker(error) {
            const old = worker;
            worker = null;
            ready = false;
            const running = activeSearch;
            activeSearch = null;
            if (running) {
                running.cancelled = true;
                failSearch(running, error);
            }
            const queued = pendingSearch;
            pendingSearch = null;
            if (queued) cancelSearch(queued, error);
            rejectReady(error);
            if (old) {
                try { old.terminate(); } catch (e) {}
            }
        }

        /* Stockfish reports the score from the point of view of the side to move. */
        function parseScore(line) {
            const score = /\bscore (cp|mate) (-?\d+)(\s+(?:lowerbound|upperbound))?/.exec(line);
            if (!score || score[3]) return null;
            return score[1] === 'mate' ? { mate: Number(score[2]) } : { cp: Number(score[2]) };
        }

        function pump() {
            if (disposed || activeSearch || !pendingSearch) return;
            const search = pendingSearch;
            pendingSearch = null;
            activeSearch = search;
            postMessage('setoption name Skill Level value ' + Math.max(1, Math.min(20, Number(search.strength) || 8)));
            postMessage('position fen ' + search.fen);
            postMessage('go depth ' + search.depthLimit + (search.movetime ? ' movetime ' + search.movetime : ''));
            search.timeoutId = window.setTimeout(() => onSearchTimeout(search), search.timeoutMs);
        }

        function onSearchTimeout(search) {
            if (activeSearch !== search || search.cancelled) return;
            const timeout = chessErr('engine_timeout', 'Stockfish timed out.');
            cancelSearch(search, timeout);
            postMessage('stop');
            /* A healthy Stockfish answers `stop` with `bestmove` at once. If
               it does not, drop the worker so the next search starts clean
               instead of waiting forever for a bestmove that never comes. */
            search.stopTimer = window.setTimeout(() => {
                if (activeSearch === search) dropWorker(timeout);
            }, STOP_GRACE_MS);
        }

        function handleMessage(source, event) {
            if (source !== worker || disposed) return;
            const line = String(event && event.data != null ? event.data : '').trim();
            if (!line) return;
            if (line === 'uciok') {
                postMessage('isready');
                return;
            }
            if (line === 'readyok') {
                resolveReady();
                return;
            }
            if (!activeSearch) return;
            if (line.startsWith('info ')) {
                if (activeSearch.cancelled) return;
                const score = parseScore(line);
                if (score) activeSearch.score = score;
                return;
            }
            if (!line.startsWith('bestmove ')) return;
            const search = activeSearch;
            activeSearch = null;
            clearSearchTimers(search);
            if (search.cancelled) {
                pump();
                return;
            }
            const move = line.split(/\s+/)[1] || '';
            if (!move || move === '(none)') {
                failSearch(search, chessErr('engine_no_move', 'Stockfish did not return a move.'));
                pump();
                return;
            }
            const normalized = move.toLowerCase();
            if (search.legal.size && !search.legal.has(normalized)) {
                failSearch(search, chessErr('engine_illegal', 'Stockfish returned an illegal move.'));
                pump();
                return;
            }
            search.settled = true;
            const score = search.score;
            search.resolve({ move: normalized, score: score || null });
            pump();
        }

        function ensureWorker() {
            if (disposed) return Promise.reject(new Error('Chess engine disposed.'));
            if (!worker) {
                let created;
                try {
                    created = new Worker(workerUrl);
                } catch (error) {
                    return Promise.reject(chessErr('engine_worker_failed', 'Stockfish worker failed.'));
                }
                worker = created;
                ready = false;
                const workerFailed = () => {
                    if (worker === created) dropWorker(chessErr('engine_worker_failed', 'Stockfish worker failed.'));
                };
                created.addEventListener('message', event => handleMessage(created, event));
                created.addEventListener('error', workerFailed);
                created.addEventListener('messageerror', workerFailed);
                try {
                    created.postMessage('uci');
                } catch (error) {
                    workerFailed();
                    return Promise.reject(chessErr('engine_worker_failed', 'Stockfish worker failed.'));
                }
            }
            if (ready) return Promise.resolve();
            return new Promise((resolve, reject) => readyWaiters.push({ resolve, reject }));
        }

        function strengthDepth(strength) {
            const value = Math.max(1, Math.min(20, Number(strength) || 8));
            return Math.max(1, Math.min(15, Math.round(2 + value * 0.65)));
        }

        /* A depth limit keeps the move quality predictable; the time budget
           guarantees an answer well before the caller's timeout. */
        function movetimeFor(depth, timeoutMs) {
            const timeout = Math.max(250, Number(timeoutMs) || 15000);
            const reserve = Math.max(150, Math.min(1500, timeout * 0.15));
            const cap = depth > 0 ? ANALYSIS_CAP_MS : NORMAL_MOVE_CAP_MS;
            return Math.max(100, Math.min(timeout - reserve, cap));
        }

        /* One search at a time: the worker answers them in order, so a new one
           supersedes the running search instead of interleaving with it. */
        function search({ fen, legalMoves, strength, depth, timeoutMs }) {
            return new Promise((resolve, reject) => {
                const depthLimit = depth > 0 ? depth : strengthDepth(strength);
                const request = {
                    fen,
                    legal: new Set((legalMoves || []).map(move => String(move || '').toLowerCase())),
                    strength,
                    depthLimit,
                    movetime: movetimeFor(depth, timeoutMs),
                    timeoutMs: Math.max(250, Number(timeoutMs) || 15000),
                    score: null,
                    settled: false,
                    cancelled: false,
                    timeoutId: null,
                    stopTimer: null,
                    resolve: value => resolve(value),
                    reject: error => reject(error)
                };
                if (pendingSearch) cancelSearch(pendingSearch, new Error(SUPERSEDED_MESSAGE));
                pendingSearch = request;
                if (activeSearch) stopActive(new Error(SUPERSEDED_MESSAGE));
                else pump();
            });
        }

        async function start(options) {
            if (!options || !options.fen) throw new Error('FEN is required.');
            await ensureWorker();
            if (disposed) throw new Error('Chess engine disposed.');
            return search({
                fen: options.fen,
                legalMoves: options.legalMoves,
                strength: options.strength,
                depth: options.depth,
                timeoutMs: options.timeoutMs
            });
        }

        async function findMove({ fen, legalMoves, strength = 8, timeoutMs = 15000 } = {}) {
            const result = await start({ fen, legalMoves, strength, timeoutMs });
            return result.move;
        }

        /* A deeper, full-strength search that also reports the score of the line. */
        async function analyse({ fen, legalMoves, strength = 20, depth = 0, timeoutMs = 20000 } = {}) {
            return start({ fen, legalMoves, strength, depth, timeoutMs });
        }

        function newGame() {
            if (disposed) return;
            ensureWorker().then(() => {
                if (disposed) return;
                const error = new Error('Superseded by a new game.');
                if (pendingSearch) {
                    const queued = pendingSearch;
                    pendingSearch = null;
                    cancelSearch(queued, error);
                }
                stopActive(error);
                postMessage('ucinewgame');
            }).catch(() => {});
        }

        function dispose() {
            if (disposed) return;
            disposed = true;
            const error = new Error('Chess engine disposed.');
            const running = activeSearch;
            activeSearch = null;
            if (running) {
                running.cancelled = true;
                failSearch(running, error);
            }
            const queued = pendingSearch;
            pendingSearch = null;
            if (queued) cancelSearch(queued, error);
            rejectReady(error);
            const old = worker;
            worker = null;
            ready = false;
            if (old) {
                try { old.postMessage('quit'); } catch (e) {}
                try { old.terminate(); } catch (e) {}
            }
        }

        return { findMove, analyse, newGame, dispose };
    }

    window.createChessEngine = createChessEngine;
})();
