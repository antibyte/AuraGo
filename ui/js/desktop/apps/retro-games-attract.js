// Retro Games attract monitor: one machine at the top of the hall that shows a
// game, moves on by itself and starts it on a click. Game text only reaches the
// DOM through textContent and attributes.
(function () {
    'use strict';

    const ROTATE_MS = 8000;
    const SWITCH_MS = 180;

    function create({ t, sfx, onPlay }) {
        const V = window.RetroGamesViews;
        const el = V.el;
        let games = [];
        let index = 0;
        let paused = false;
        let disposed = false;
        let rotateTimer = 0;
        let switchTimer = 0;

        const kicker = el('span', { className: 'rg-attract-kicker', text: t('desktop.retro_games_attract_title') });
        const title = el('span', { className: 'rg-attract-title' });
        const meta = el('span', { className: 'rg-attract-meta' });
        const cta = el('span', { className: 'rg-attract-cta', 'aria-hidden': 'true', text: '▶ ' + t('desktop.retro_games_play') });
        let tubeSlot = el('span', { className: 'rg-attract-tubeslot' });
        const playButton = el('button', { type: 'button', className: 'rg-attract-play' }, [
            tubeSlot,
            el('span', { className: 'rg-attract-text' }, [kicker, title, meta, cta])
        ]);
        const nextButton = el('button', {
            type: 'button',
            className: 'rg-attract-next',
            text: '▸▸',
            'aria-label': t('desktop.retro_games_attract_next'),
            title: t('desktop.retro_games_attract_next'),
            hidden: true
        });
        const root = el('div', { className: 'rg-attract', hidden: true }, [playButton, nextButton]);

        function current() {
            return games[index] || null;
        }

        function render() {
            const game = current();
            if (!game) return;
            root.dataset.platform = game.platform || '';
            const tube = V.thumbnail(game);
            tube.classList.add('rg-attract-tube');
            // The slot is replaced by the tube, so the play button keeps its place in the DOM.
            tubeSlot.replaceWith(tube);
            tubeSlot = tube;
            title.textContent = game.title || '';
            title.setAttribute('title', game.title || '');
            const line = V.metaLine(t, game);
            meta.textContent = game.creator ? game.creator + ' · ' + line : line;
            playButton.setAttribute('aria-label', t('desktop.retro_games_play_title', { title: game.title }));
        }

        function canRotate() {
            if (paused || document.hidden || games.length < 2) return false;
            // Live state, not sticky flags: a hidden root fires no pointerleave/focusout.
            try {
                if (root.matches(':hover') || root.contains(document.activeElement)) return false;
            } catch (_) { /* no :hover support: treat as not hovered */ }
            try {
                if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
            } catch (_) { /* no media queries: treat as allowed */ }
            return !root.closest('.desktop-body[data-animations="false"]');
        }

        function arm() {
            window.clearTimeout(rotateTimer);
            rotateTimer = 0;
            if (disposed || games.length < 2) return;
            rotateTimer = window.setTimeout(() => {
                rotateTimer = 0;
                if (disposed) return;
                if (canRotate()) advance();
                else arm();
            }, ROTATE_MS);
        }

        function advance() {
            index = (index + 1) % games.length;
            render();
            root.classList.add('is-switching');
            window.clearTimeout(switchTimer);
            switchTimer = window.setTimeout(() => {
                switchTimer = 0;
                root.classList.remove('is-switching');
            }, SWITCH_MS);
            arm();
        }

        function sameList(next) {
            return next.length === games.length && next.every((g, i) => g.identifier === games[i].identifier);
        }

        function setGames(list) {
            if (disposed) return;
            const next = Array.isArray(list) ? list.slice() : [];
            if (next.length && sameList(next)) {
                games = next;
                render();
                return;
            }
            const shown = current();
            const keep = shown && next.length ? next.findIndex(g => g.identifier === shown.identifier) : -1;
            games = next;
            if (!games.length) {
                window.clearTimeout(rotateTimer);
                window.clearTimeout(switchTimer);
                rotateTimer = 0;
                switchTimer = 0;
                root.classList.remove('is-switching');
                root.hidden = true;
                nextButton.hidden = true;
                return;
            }
            root.hidden = false;
            nextButton.hidden = games.length < 2;
            if (keep >= 0) {
                // The game on the tube is still listed: no flash, rotation goes on from its place.
                index = keep;
                render();
                arm();
                return;
            }
            index = Math.floor(Math.random() * games.length);
            render();
            arm();
        }

        function setPaused(on) {
            paused = !!on;
            if (!paused) arm();
        }

        // Pointer or focus leaving restarts the timer chain; canRotate() reads the live state.
        const onLeave = () => arm();
        root.addEventListener('pointerleave', onLeave);
        root.addEventListener('focusout', onLeave);

        playButton.addEventListener('click', () => {
            const game = current();
            if (game && typeof onPlay === 'function') onPlay(game);
        });
        nextButton.addEventListener('click', () => {
            if (games.length < 2) return;
            if (sfx && typeof sfx.play === 'function') sfx.play('blip');
            advance();
        });

        function dispose() {
            disposed = true;
            window.clearTimeout(rotateTimer);
            window.clearTimeout(switchTimer);
            rotateTimer = 0;
            switchTimer = 0;
            root.removeEventListener('pointerleave', onLeave);
            root.removeEventListener('focusout', onLeave);
            root.remove();
        }

        return { root, setGames, setPaused, dispose };
    }

    window.RetroGamesAttract = { create };
})();
