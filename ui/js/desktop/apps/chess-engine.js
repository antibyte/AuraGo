(function () {
    'use strict';

    const DEFAULT_WORKER_URL = '/js/vendor/stockfish/stockfish-19-lite-single.js';

    function createChessEngine(options = {}) {
        const workerUrl = options.workerUrl || DEFAULT_WORKER_URL;
        let worker = null;
        let ready = false;
        let readyWaiters = [];
        let activeSearch = null;
        let disposed = false;

        function postMessage(message) {
            if (worker && !disposed) worker.postMessage(message);
        }

        function resolveReady() {
            ready = true;
            const waiters = readyWaiters.slice();
            readyWaiters = [];
            waiters.forEach(resolve => resolve());
        }

        function chessErr(code, fallback) {
            const err = new Error(fallback);
            err.chessCode = code;
            return err;
        }

        function rejectSearch(error) {
            if (!activeSearch) return;
            const search = activeSearch;
            activeSearch = null;
            window.clearTimeout(search.timeoutId);
            search.reject(error);
        }

        /* Stockfish reports the score from the point of view of the side to move. */
        function parseScore(line) {
            const mate = /\bscore mate (-?\d+)/.exec(line);
            if (mate) return { mate: Number(mate[1]) };
            const cp = /\bscore cp (-?\d+)/.exec(line);
            if (cp) return { cp: Number(cp[1]) };
            return null;
        }

        function handleMessage(event) {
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
                const score = parseScore(line);
                if (score) activeSearch.score = score;
                return;
            }
            if (!line.startsWith('bestmove ')) return;
            const move = line.split(/\s+/)[1] || '';
            const search = activeSearch;
            activeSearch = null;
            window.clearTimeout(search.timeoutId);
            if (!move || move === '(none)') {
                search.reject(chessErr('engine_no_move', 'Stockfish did not return a move.'));
                return;
            }
            search.resolve(move, search.score);
        }

        function ensureWorker() {
            if (disposed) return Promise.reject(new Error('Chess engine disposed.'));
            if (!worker) {
                worker = new Worker(workerUrl);
                worker.addEventListener('message', handleMessage);
                worker.addEventListener('error', event => {
                    rejectSearch(chessErr('engine_worker_failed', 'Stockfish worker failed.'));
                });
                postMessage('uci');
            }
            if (ready) return Promise.resolve();
            return new Promise(resolve => readyWaiters.push(resolve));
        }

        function strengthDepth(strength) {
            const value = Math.max(1, Math.min(20, Number(strength) || 8));
            return Math.max(1, Math.min(14, Math.round(2 + value * 0.55)));
        }

        /* One search at a time: the worker answers them in order, so a new one
           supersedes the running search instead of interleaving with it. */
        function search({ fen, legalMoves, strength, depth, timeoutMs }) {
            const legal = new Set((legalMoves || []).map(move => String(move || '').toLowerCase()));
            return new Promise((resolve, reject) => {
                const timeoutId = window.setTimeout(() => {
                    rejectSearch(chessErr('engine_timeout', 'Stockfish timed out.'));
                }, timeoutMs);
                activeSearch = {
                    timeoutId,
                    score: null,
                    resolve(move, score) {
                        const normalized = String(move || '').toLowerCase();
                        if (legal.size && !legal.has(normalized)) {
                            reject(chessErr('engine_illegal', 'Stockfish returned an illegal move.'));
                            return;
                        }
                        resolve({ move: normalized, score: score || null });
                    },
                    reject
                };
                postMessage('setoption name Skill Level value ' + Math.max(1, Math.min(20, Number(strength) || 8)));
                postMessage('position fen ' + fen);
                postMessage('go depth ' + (depth > 0 ? depth : strengthDepth(strength)));
            });
        }

        async function start(options) {
            if (!options || !options.fen) throw new Error('FEN is required.');
            await ensureWorker();
            if (activeSearch) rejectSearch(new Error('Superseded by a new search.'));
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
            ensureWorker().then(() => postMessage('ucinewgame')).catch(() => {});
        }

        function dispose() {
            disposed = true;
            rejectSearch(new Error('Chess engine disposed.'));
            readyWaiters = [];
            if (worker) {
                try { postMessage('quit'); } catch (e) {}
                worker.terminate();
                worker = null;
            }
        }

        return { findMove, analyse, newGame, dispose };
    }

    window.createChessEngine = createChessEngine;
})();
