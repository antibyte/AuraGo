// District pins in the world: a state dot on a hairline stem; the chip opens when near, focused or hovered.
// Pins never cover each other or a panel; panel rectangles come from a ResizeObserver, never read per frame.
(function () {
    'use strict';
    const NS = window.SysWorld = window.SysWorld || {};
    const PIN_NEAR = 190, FAR_SIZE = [20, 34];
    const TOP = { l: -1e9, r: 1e9, t: -1e9, b: 0 };
    const overlaps = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;

    NS.createPins = function (inst, pinButton) {
        const root = inst.root, { el } = NS.hudKit;
        const labels = el('div', 'sw-labels'); root.append(labels);
        const pins = {}, values = {};
        for (const [id, key] of NS.districts) {
            const p = pinButton(id, inst.L(key)); p.className = 'sw-pin'; p.dataset.district = id; p.dataset.pin = 'off';
            values[id] = el('small', 'sw-pin-value'); p.firstChild.append(values[id]);
            p.addEventListener('click', () => inst.select(id)); labels.append(p); pins[id] = p;
        }
        const nearSize = new Map(), at = new Map(), depth = new Map();
        return {
            labels, pins, values,
            size(node, w, h) { if (node.dataset.pin === 'near') nearSize.set(node, [w, h]); },
            project(city, panels, bounds, focus, hovered) {
                const items = NS.districts.map(([id]) => ({ id, p: pins[id], point: city.project(id) }));
                const rank = item => item.id === focus ? 0 : item.id === hovered ? 1 : item.p.dataset.state === 'error' ? 2 : item.p.dataset.state === 'running' ? 3 : 4;
                // Shown pins keep their place against slightly nearer rivals, so orbiting does not flicker.
                const reach = item => (item.point?.distance ?? 1e9) - (item.p.dataset.pin === 'off' ? 0 : 40);
                items.sort((a, b) => rank(a) - rank(b) || reach(a) - reach(b));
                const placed = [];
                for (const item of items) {
                    const { p, point } = item; let pin = 'off', shift = 0;
                    if (point?.visible) {
                        // A near pin that does not fit as a chip still shows as a dot.
                        const tries = rank(item) < 2 || point.distance < PIN_NEAR ? ['near', 'far'] : ['far'];
                        for (const kind of tries) {
                            const [w, h] = kind === 'near' ? nearSize.get(p) || [128, 66] : FAR_SIZE;
                            const box = { l: point.x - w / 2 - 4, r: point.x + w / 2 + 4, t: point.y - h - 4, b: point.y + 4 };
                            // A pin cut by a panel's lower edge (or the top of the view) slides down its building by up to 90 px.
                            shift = 0;
                            for (const o of [TOP, ...panels]) if (overlaps(o, box) && o.b - box.t <= 90) shift = Math.max(shift, o.b + 2 - box.t);
                            box.t += shift; box.b += shift;
                            if (box.l >= 0 && box.t >= 0 && box.r <= bounds.width && box.b <= bounds.height && !placed.some(o => overlaps(o, box)) && !panels.some(o => overlaps(o, box))) {
                                placed.push(box); pin = kind; break;
                            }
                        }
                    }
                    if (p.dataset.pin !== pin) p.dataset.pin = pin;
                    if (pin === 'off') continue;
                    const fade = Math.round(Math.max(.55, Math.min(1, 1 - (point.distance - 130) / 420)) * 20) / 20;
                    if (depth.get(p) !== fade) { depth.set(p, fade); p.style.setProperty('--sw-depth', String(fade)); }
                    const x = Math.round(point.x * 2) / 2, y = Math.round((point.y + shift) * 2) / 2, was = at.get(p);
                    if (!was || was[0] !== x || was[1] !== y) { at.set(p, [x, y]); p.style.transform = 'translate(' + x + 'px,' + y + 'px) translate(-50%,-100%)'; }
                }
            },
        };
    };
})();
