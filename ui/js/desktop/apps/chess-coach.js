/* AuraGo chess - the coach.
 *
 * Owns the two features that sit beside a normal game: the computer vs
 * computer mode (the engine plays both sides, with a pause and a short breath
 * between the moves) and the cheat button (a full strength search for the best
 * next move, drawn on the board and written into the info panel).
 *
 * Like chess-table.js it is a companion of chess.js: it never touches the game
 * itself and drives the app through the small window.ChessCoachApi bridge.
 */
(function () {
    'use strict';

    const WATCH_MODE = 'watch';
    /* A move is only played once the board has finished the last one: the
       living figures walk, fight and fall for seconds, and a move that arrives
       mid-walk would be set without its animation. SETTLE_MS gives the board a
       moment to pick the move up, RETRY_MS is how often the coach looks at it,
       MAX_RETRIES (15 s) keeps a stuck board from stalling the game, and
       PAUSE_MS is the breath between two moves. */
    const SETTLE_MS = 150;
    const RETRY_MS = 120;
    const MAX_RETRIES = 125;
    const PAUSE_MS = 1000;
    const RESUME_DELAY_MS = 200;
    const CHEAT_STRENGTH = 20;
    const CHEAT_DEPTH = 16;
    const CHEAT_TIMEOUT_MS = 20000;

    const sessions = new WeakMap();

    function session(state) {
        let entry = sessions.get(state);
        if (!entry) {
            entry = { timer: null, paused: false, busy: false, token: 0, hintToken: 0, phase: 'settle', retries: 0 };
            sessions.set(state, entry);
        }
        return entry;
    }

    function api() { return window.ChessCoachApi || null; }

    function t(state, key) { return state.ctx.t(key); }

    function isWatch(state) { return !!state && state.mode === WATCH_MODE; }

    function isPaused(state) { return !!state && session(state).paused; }

    function isPlayersTurn(state) {
        return !!state.game && state.game.turn() === (state.playerColor === 'black' ? 'b' : 'w');
    }

    function clearTimer(state) {
        const entry = session(state);
        if (entry.timer) {
            window.clearTimeout(entry.timer);
            entry.timer = null;
        }
    }

    /* Both sides are engines here, so after every move the next one is due -
       unless the game is over, the user paused, or a review is open. */
    function schedule(state, delayMs) {
        clearTimer(state);
        if (!isWatch(state) || state.disposed || state.gameOver || state.reviewActive) return;
        const entry = session(state);
        if (entry.paused) return;
        entry.phase = 'settle';
        entry.retries = 0;
        entry.timer = window.setTimeout(() => step(state), delayMs == null ? SETTLE_MS : delayMs);
    }

    /* settle: wait until the board stands still (a walking figure owns the
       board, and a second move would cut its animation short). pause: take the
       breath. Then the engine moves. */
    function step(state) {
        const entry = session(state);
        entry.timer = null;
        const bridge = api();
        if (!bridge || state.disposed || state.gameOver || entry.paused || state.reviewActive) return;
        if (entry.phase === 'settle') {
            const busy = bridge.boardBusy ? bridge.boardBusy(state) : false;
            if (busy && entry.retries < MAX_RETRIES) {
                entry.retries += 1;
                entry.timer = window.setTimeout(() => step(state), RETRY_MS);
                return;
            }
            entry.phase = 'pause';
            entry.timer = window.setTimeout(() => step(state), PAUSE_MS);
            return;
        }
        entry.phase = 'settle';
        entry.retries = 0;
        bridge.engineMove(state);
    }

    function afterMove(state) {
        if (isWatch(state)) schedule(state);
    }

    /* The hint is the modest sibling of the cheat: the player's own strength,
       clamped, so it nudges without solving the position. It keeps its own
       token, and it never starts while a cheat search owns the engine slot. */
    function drawHintMarkers(state) {
        const board = state.board;
        const markers = state.vendor && state.vendor.MARKER_TYPE;
        if (!state.hintMove || !board || !markers) return;
        try {
            board.removeMarkers(markers.frame);
            board.addMarker(markers.frame, String(state.hintMove).slice(0, 2));
            board.addMarker(markers.frame, String(state.hintMove).slice(2, 4));
        } catch (e) {}
    }

    async function requestHint(state) {
        const bridge = api();
        if (!state || !state.game || state.busy || state.gameOver || state.reviewActive || !bridge) return;
        if (state.mode !== 'local' && !isPlayersTurn(state)) return;
        const entry = session(state);
        if (entry.busy) return;
        const token = ++entry.hintToken;
        const text = state.refs && state.refs.hintText;
        if (text) text.textContent = t(state, 'desktop.chess_hint_thinking');
        bridge.setStatus(state, t(state, 'desktop.chess_hint_thinking'));
        state.commentary?.onAction('hint');
        try {
            let uci;
            if (state.engine) {
                uci = await state.engine.findMove({
                    fen: state.game.fen(),
                    legalMoves: bridge.legalMovesUCI(state),
                    strength: Math.max(4, Math.min(10, state.strength))
                });
            } else {
                const moves = state.game.moves({ verbose: true });
                if (!moves.length) throw new Error('no moves');
                uci = moves[0].from + moves[0].to + (moves[0].promotion || '');
            }
            if (state.disposed || token !== entry.hintToken) return;
            state.hintMove = uci;
            drawHintMarkers(state);
            bridge.sync3d(state);
            const moveText = t(state, 'desktop.chess_hint') + ': ' + String(uci || '').toUpperCase();
            if (text) text.textContent = moveText;
            bridge.setStatus(state, moveText);
        } catch (err) {
            if (state.disposed || token !== entry.hintToken) return;
            const failed = t(state, 'desktop.chess_hint_failed');
            if (text) text.textContent = failed;
            bridge.setStatus(state, failed);
        }
    }

    function setCheatText(state, text) {
        const el = state.refs && state.refs.cheatText;
        if (el) el.textContent = text;
    }

    /* The cheat suggestion is a solid gold frame, the hint keeps its marching
       accent brackets, so both can be told apart at a glance. */
    function drawCheatMarkers(state) {
        const board = state.board;
        const markers = state.vendor && state.vendor.MARKER_TYPE;
        if (!board || !markers) return;
        try {
            board.removeMarkers(markers.framePrimary);
            if (state.cheatMove) {
                board.addMarker(markers.framePrimary, String(state.cheatMove).slice(0, 2));
                board.addMarker(markers.framePrimary, String(state.cheatMove).slice(2, 4));
            }
        } catch (e) {}
    }

    function clearCheat(state) {
        if (!state) return;
        state.cheatMove = null;
        state.cheatScore = null;
        drawCheatMarkers(state);
        setCheatText(state, t(state, 'desktop.chess_cheat_none'));
    }

    function onMoveApplied(state) { clearCheat(state); }

    /* Stepping back or reviewing a move holds the show until the user resumes,
       and drops a hint that was computed for the position that just went away. */
    function onRewind(state) {
        session(state).hintToken++;
        hold(state);
        clearCheat(state);
    }

    function sanFor(state, uci) {
        const moves = state.game.moves({ verbose: true });
        const hit = moves.find(move => move.from + move.to + (move.promotion || '') === uci);
        return hit ? hit.san : String(uci || '').toUpperCase();
    }

    /* The engine scores from the point of view of the side to move; the board
       and the material bar show white's view. */
    function scoreText(state, score) {
        if (!score) return '';
        const sign = state.game.turn() === 'w' ? 1 : -1;
        if (typeof score.mate === 'number' && score.mate) {
            const whiteMates = score.mate * sign > 0;
            return t(state, 'desktop.chess_cheat_mate').replace('{n}', String(Math.abs(score.mate)))
                + ' · ' + t(state, whiteMates ? 'desktop.chess_color_white' : 'desktop.chess_color_black');
        }
        if (typeof score.cp !== 'number') return '';
        const pawns = (score.cp * sign) / 100;
        return (pawns > 0 ? '+' : '') + pawns.toFixed(2);
    }

    function describe(state) {
        const san = sanFor(state, state.cheatMove);
        const score = scoreText(state, state.cheatScore);
        return score ? san + ' (' + score + ')' : san;
    }

    /* The cheat button only makes sense when a human may still act: on the
       player's turn, in local play, or while the engines are paused. */
    function canCheat(state) {
        if (!state || !state.game || state.busy || state.gameOver || state.reviewActive) return false;
        if (isWatch(state)) return isPaused(state);
        if (state.mode === 'local') return true;
        return isPlayersTurn(state);
    }

    function requestCheat(state) {
        const entry = session(state);
        const bridge = api();
        if (!state || entry.busy || !canCheat(state) || !bridge) return;
        const token = ++entry.token;
        entry.busy = true;
        clearCheat(state);
        const thinking = t(state, 'desktop.chess_cheat_thinking');
        setCheatText(state, thinking);
        bridge.setStatus(state, thinking);
        syncControls(state);

        const fail = () => {
            if (state.disposed || token !== entry.token) return;
            entry.busy = false;
            const message = t(state, 'desktop.chess_cheat_failed');
            setCheatText(state, message);
            bridge.setStatus(state, message);
            syncControls(state);
        };

        if (!state.engine || typeof state.engine.analyse !== 'function') {
            fail();
            return;
        }
        Promise.resolve(state.engine.analyse({
            fen: state.game.fen(),
            legalMoves: bridge.legalMovesUCI(state),
            strength: CHEAT_STRENGTH,
            depth: CHEAT_DEPTH,
            timeoutMs: CHEAT_TIMEOUT_MS
        })).then(result => {
            if (state.disposed || token !== entry.token) return;
            entry.busy = false;
            state.cheatMove = result && result.move ? result.move : null;
            state.cheatScore = (result && result.score) || null;
            if (!state.cheatMove) {
                fail();
                return;
            }
            drawCheatMarkers(state);
            const text = describe(state);
            setCheatText(state, text);
            bridge.setStatus(state, t(state, 'desktop.chess_cheat_best').replace('{move}', text));
            bridge.sync3d(state);
            syncControls(state);
        }, fail);
    }

    function setPaused(state, paused, quiet) {
        const entry = session(state);
        const next = !!paused;
        if (next === entry.paused) return;
        entry.paused = next;
        if (next) {
            clearTimer(state);
        } else {
            const bridge = api();
            if (bridge) bridge.clearReview(state);
            schedule(state, RESUME_DELAY_MS);
        }
        syncControls(state);
        const bridge = api();
        if (!quiet && bridge) bridge.updateAll(state);
    }

    function togglePause(state) { setPaused(state, !isPaused(state), false); }

    /* Review and undo call this quietly: they refresh the app themselves. */
    function hold(state) {
        if (isWatch(state)) setPaused(state, true, true);
    }

    function reset(state) {
        const entry = session(state);
        clearTimer(state);
        entry.paused = false;
        entry.busy = false;
        entry.token++;
        entry.hintToken++;
        entry.phase = 'settle';
        entry.retries = 0;
        clearCheat(state);
    }

    function syncControls(state) {
        const refs = state && state.refs;
        if (!refs) return;
        const entry = session(state);
        const watch = isWatch(state);
        if (refs.watchToggle) {
            const label = t(state, entry.paused ? 'desktop.chess_watch_resume' : 'desktop.chess_watch_pause');
            refs.watchToggle.hidden = !watch;
            refs.watchToggle.disabled = !state.game || !!state.gameOver;
            refs.watchToggle.classList.toggle('is-active', !!entry.paused);
            refs.watchToggle.setAttribute('aria-pressed', entry.paused ? 'true' : 'false');
            refs.watchToggle.setAttribute('title', label);
            refs.watchToggle.setAttribute('aria-label', label);
            /* The button carries two icon spans ahead of the label, so the label needs its own hook. */
            const span = refs.watchToggle.querySelector('[data-watch-label]');
            if (span) span.textContent = label;
        }
        if (refs.cheat) refs.cheat.disabled = entry.busy || !canCheat(state);
    }

    function dispose(state) {
        const entry = session(state);
        clearTimer(state);
        entry.token++;
        entry.hintToken++;
        entry.busy = false;
        sessions.delete(state);
    }

    window.ChessCoach = {
        isWatch: isWatch,
        isPaused: isPaused,
        canCheat: canCheat,
        requestCheat: requestCheat,
        requestHint: requestHint,
        drawHintMarkers: drawHintMarkers,
        togglePause: togglePause,
        hold: hold,
        reset: reset,
        afterMove: afterMove,
        onMoveApplied: onMoveApplied,
        onRewind: onRewind,
        syncControls: syncControls,
        dispose: dispose
    };
})();
