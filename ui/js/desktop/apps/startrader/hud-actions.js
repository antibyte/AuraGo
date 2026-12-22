/* StarTrader hud-actions: the action bar of the flight view with the next step button. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    // ST.hudActions = { create(o) } -> { update(sim, world, frame), dispose() }; flow-space keeps the bar in S.bar. The host is the HUD root.
    // o: { host, el, t, fill, text, fmt, lang, settings(), setSetting(key, value), reduced(), signal, sim(), world(), assist(), onAction(id),
    //      actions, message(ref, tone), sfx }. onAction runs an action of ST.flowLogic.ACTION_MAP on the one path of keys and buttons;
    //      actions is the object of ST.flowSpaceActions.create; assist() says whether the aim assist helps right now.
    // update runs once per drawn frame; sim is null outside the flight, frame.view.overlay and frame.paused say what lies over it.
    void ST;
}(typeof window !== 'undefined' ? window : globalThis));
