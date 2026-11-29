/* StarTrader flow-space-view: what the flight view reports (tier changes, context loss, creation failure) and what the player is told. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    // A lost WebGL context usually comes back within a moment; only a loss that lasts this long switches to the 2D view.
    const LOST_GRACE_MS = 4000;
    const FALLBACK_TEXT = { software: 'startrader.view3d.fallback.software', lost: 'startrader.view3d.fallback.lost' };

    function create(S, hooks) {
        const told = { fail: false, lost: false };
        let lastTier = '';
        let graceId = 0;

        function clearGrace() {
            if (!graceId) return;
            root.clearTimeout(graceId);
            S.timers.delete(graceId);
            graceId = 0;
        }

        function textOf(ref) {
            return S.ctx.texts && S.ctx.texts.t ? S.ctx.texts.t(ref) : ref;
        }

        // Why ST.view3d.create gave nothing: 'software' has its own text, every other failure reads as an error.
        function failureReason() {
            const why = ST.view3d && ST.view3d.lastFailure;
            return why === 'software' ? 'software' : 'error';
        }

        function notice(reason) {
            const kind = reason === 'lost' ? 'lost' : 'fail';
            if (told[kind]) return;
            told[kind] = true;
            S.toast(FALLBACK_TEXT[reason] || 'startrader.view3d.fallback.error', 'warn');
        }

        function onTier(name) {
            if (S.disposed || !name || name === lastTier) return;
            const first = lastTier === '';
            lastTier = name;
            // The tier a fresh view starts with is no news; only a change after that is.
            if (first) return;
            // Only the automatic governor tells the player; a tier picked in the settings needs no message.
            if (S.ctx.settings.quality !== 'auto') return;
            S.toast({ key: 'startrader.view3d.tierChanged', params: { tier: textOf('startrader.view3d.tier.' + name) } }, 'info');
        }

        function onContextLost() {
            if (S.disposed || graceId) return;
            graceId = root.setTimeout(() => {
                S.timers.delete(graceId);
                graceId = 0;
                if (!S.disposed && hooks.fallback) hooks.fallback('lost');
            }, LOST_GRACE_MS);
            S.timers.add(graceId);
        }

        function onContextRestored() {
            if (!graceId || S.disposed) return;
            clearGrace();
            told.lost = false;
            S.toast('startrader.view3d.restored', 'info');
        }

        // The callbacks a view takes in its options. The view's own onFallback is left out: a lost context is judged here.
        function options() {
            return { t: S.ctx.texts.t, onTier: onTier, onContextLost: onContextLost, onContextRestored: onContextRestored };
        }

        // A new view starts again from its own first tier.
        function clear() {
            clearGrace();
            lastTier = '';
        }

        return { options: options, notice: notice, failureReason: failureReason, clear: clear, dispose: clearGrace };
    }

    ST.flowSpaceView = { create: create, LOST_GRACE_MS: LOST_GRACE_MS };
})(typeof window !== 'undefined' ? window : globalThis);
