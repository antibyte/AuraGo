/* Where a dragged tab of Code Studio lands: its place in the strip, the zones over the editor, and which tab stands in which
   half afterwards. No DOM access and no texts. Runs in the code-studio bundle (window.CodeStudioTabDropModel) and under node
   (tab-drop-model.test.cjs).

   The layout has one or two halves. panes: { mode, focus, primary, secondary, active, before }, where primary is left or
   above, active the tab with the keyboard and before the one that was used before it. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioTabDropModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const ZONES = ['whole', 'right', 'down', 'primary', 'secondary'];
    const EDGE = 1 / 3; // how much of the editor means "beside" or "below"
    const STRIP = 1 / 5; // with two halves, where the edge only turns them from side by side to one above the other

    /* ---- In the strip ---- */

    // rects: the tabs from left to right. Pinned tabs stay in front. to is the place in front of which the tab lands, the
    // number of tabs means the end; moves is false where it already is.
    function placeInStrip(rects, x, { from, pinned, pinnedCount }) {
        const over = rects.findIndex(rect => x < rect.right);
        let to = over < 0 ? rects.length : over + (x > (rects[over].left + rects[over].right) / 2 ? 1 : 0);
        to = pinned ? Math.min(to, pinnedCount) : Math.max(to, pinnedCount);
        return { to, moves: to !== from && to !== from + 1 };
    }

    /* ---- Over the editor ---- */

    // The halves after the tab was dropped on the zone, or null when nothing would change or it cannot be done.
    // alone(tab): it needs the whole editor. twice(tab): both halves can show it.
    function panesAfter(now, tab, zone, { alone = () => false, twice = () => true } = {}) {
        const { mode, focus, active, before } = now;
        const result = (nextMode, primary, secondary) => ({ mode: nextMode, primary, secondary, focus: secondary === tab ? 'secondary' : 'primary' });
        if (zone === 'whole') return mode || tab === active ? null : { mode: null };
        if (alone(tab) || (!mode && active && alone(active))) return null;
        if (zone === 'right' || zone === 'down') {
            if (mode === zone) return null; // Its halves are zones themselves.
            const stays = mode ? (now.primary !== tab ? now.primary : now.secondary) : active;
            const other = stays && stays !== tab ? stays : before && before !== tab && !alone(before) ? before : null;
            if (!other && !twice(tab)) return null;
            return { ...result(zone, other || tab, tab), focus: 'secondary' };
        }
        if (!mode || (zone !== 'primary' && zone !== 'secondary')) return null;
        const beside = zone === 'primary' ? 'secondary' : 'primary';
        if (now[zone] === tab) return null;
        // A tab that stands in the other half changes places with this one.
        const other = now[beside] === tab ? now[zone] : now[beside];
        return { mode, [zone]: tab, [beside]: other, focus: zone, swaps: now[beside] === tab };
    }

    // The zones that would change something. narrow: the halves can only stand one above the other.
    function offeredZones(now, tab, { narrow = false, ...rules } = {}) {
        return ZONES.filter(zone => !(narrow && (zone === 'right' || (zone === 'down' && now.mode))) && panesAfter(now, tab, zone, rules));
    }

    // area: { width, height, panes: { primary, secondary } }, all measured from its own corner. panes only with two halves.
    function zoneAt({ width, height, panes }, x, y, offered) {
        if (x < 0 || y < 0 || x > width || y > height) return '';
        const reach = panes ? STRIP : EDGE;
        const edges = [['right', (width - x) / width], ['down', (height - y) / height]]
            .filter(([zone, far]) => far < reach && offered.includes(zone)).sort((a, b) => a[1] - b[1]);
        if (edges.length) return edges[0][0];
        const zone = !panes ? 'whole' : distance(panes.primary, x, y) <= distance(panes.secondary, x, y) ? 'primary' : 'secondary';
        return offered.includes(zone) ? zone : '';
    }

    const distance = ({ left, top, width, height }, x, y) => Math.hypot(Math.max(left - x, 0, x - left - width), Math.max(top - y, 0, y - top - height));

    // What the tab will cover, and where the sign of the zone stands before the pointer comes: in the middle of the part that
    // belongs to this zone alone. So no sign stands on the edge of what another zone covers.
    function zoneBox({ width, height, panes }, zone, offered = ZONES) {
        const box = zone === 'right' ? { left: width / 2, top: 0, width: width / 2, height }
            : zone === 'down' ? { left: 0, top: height / 2, width, height: height / 2 }
                : zone === 'whole' ? { left: 0, top: 0, width, height } : { ...panes[zone] };
        const reach = panes ? STRIP : EDGE;
        const inner = { x: width * (offered.includes('right') ? 1 - reach : 1) / 2, y: height * (offered.includes('down') ? 1 - reach : 1) / 2 };
        const beside = !!panes && panes.primary.top === panes.secondary.top;
        const sign = panes && zone !== 'right' && zone !== 'down' ? (beside ? { x: box.left + box.width / 2, y: inner.y } : { x: inner.x, y: box.top + box.height / 2 })
            : zone === 'right' ? { x: width * (1 - reach / 2), y: panes ? height / 4 : inner.y }
                : zone === 'down' ? { x: panes ? width / 4 : inner.x, y: height * (1 - reach / 2) } : inner;
        return { box, sign };
    }

    return { ZONES, placeInStrip, panesAfter, offeredZones, zoneAt, zoneBox };
});
