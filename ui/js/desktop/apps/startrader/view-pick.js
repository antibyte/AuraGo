/* StarTrader view-pick: clicking and hovering things in both flight views. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    // ST.viewPick = { create(o) } -> { update(sim, world, frame), dispose(), wants(ev), tap(x, y) }; flow-space keeps it in S.pick.
    // o: { host, el, t, fill, text, fmt, lang, settings(), setSetting(key, value), reduced(), signal, sim(), world(), assist(), onAction(id),
    //      actions, message(ref, tone), sfx }. onAction runs an action of ST.flowLogic.ACTION_MAP on the one path of keys and buttons;
    //      actions is the object of ST.flowSpaceActions.create; assist() says whether the aim assist helps right now.
    //      also labelHost (the HUD root), view() (the live view or null) and active() (true while the player can act). The host is the
    //      stage, which outlives a change of view.
    // wants(ev): this pointer event belongs to the picking, not to the trigger (ST.input asks through its option picks).
    // tap(clientX, clientY): a short tap inside the stick zone, handed on by ST.input through its option onTap.
    void ST;
}(typeof window !== 'undefined' ? window : globalThis));
