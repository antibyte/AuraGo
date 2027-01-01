(function () {
    'use strict';

    // What the dock does to windows: two halves of a pearl hull close over a window that is closed or minimised, and the closed
    // capsule flies off into the hall or into its pod in the taskbar. An opening window arrives in the same capsule.
    // Plain pictures in the effect layer, moved by Web Animations on transform and opacity; nothing runs between two acts.
    // The shell animates the window itself: data-giger-hull selects the timing that fits the capsule (css/desktop-theme-giger.css),
    // and without it, for example while too many capsules are in the air, the window simply fades.

    const BASE = '/img/themes/giger-dock/ui/', LIVE_MAX = 4;
    const COMPACT = '(max-width: 820px) and (hover: none), (max-width: 820px) and (pointer: coarse)';
    // The picture of one half is 500 x 198 units; 18 of them are the play of the S-shaped seam beyond the middle of the hull.
    const SHELL = 198, SEAM = 18, REACH = 180;
    const SHUT = 200, FLY = 340, ARRIVE = 130, PART = 300;
    const px = value => value.toFixed(1) + 'px';

    function create({ layer, noteError }) {
        const running = new Set(), away = new Set(), version = encodeURIComponent(window.BUILD_VERSION || 'dev');
        let live = 0, disposed = false, played = [];
        const address = name => BASE + name + '.webp?v=' + version;
        const pictures = ['cowl-up', 'cowl-low'].map(name => { const picture = new Image(); picture.decoding = 'async'; picture.src = address(name); return picture; });
        const ready = () => pictures.every(picture => picture.complete && picture.naturalWidth > 0);

        function run(node, frames, duration, options) {
            const animation = node.animate(frames, Object.assign({ duration, fill: 'both', easing: 'linear' }, options));
            running.add(animation);
            animation.onfinish = animation.oncancel = () => running.delete(animation);
            return animation;
        }
        // The capsule around a window: its origin is the middle of the window, the seam runs through it.
        function capsule(rect) {
            const wide = rect.width * 1.05 + 44, unit = (rect.height * .54 + 30) / REACH, tall = SHELL * unit, slack = SEAM * unit;
            const box = document.createElement('div'), light = document.createElement('div'), halves = [];
            box.className = 'vd-fx-giger-capsule';
            box.style.cssText = `position:absolute;left:${px(rect.x + rect.width / 2)};top:${px(rect.y + rect.height / 2)};width:0;height:0;pointer-events:none;will-change:transform,opacity;`;
            light.style.cssText = `position:absolute;left:${px(-wide * .47)};top:${px(-slack * 1.9)};width:${px(wide * .94)};height:${px(slack * 3.8)};background:radial-gradient(closest-side,rgba(255,214,140,.95),rgba(255,136,34,.72) 42%,rgba(255,96,16,0));pointer-events:none;`;
            box.appendChild(light);
            for (const name of ['cowl-up', 'cowl-low']) {
                const half = document.createElement('div');
                half.style.cssText = `position:absolute;left:${px(-wide / 2)};top:${px(name === 'cowl-up' ? slack - tall : -slack)};width:${px(wide)};height:${px(tall)};background:url("${address(name)}") 0 0/100% 100% no-repeat;pointer-events:none;will-change:transform,opacity;`;
                box.appendChild(half); halves.push(half);
            }
            layer.appendChild(box); live++;
            return { box, light, halves, open: REACH * unit * .86 };
        }
        function drop(hull) { if (hull.box.isConnected) { hull.box.remove(); live--; } }
        function mark(element, kind, duration) {
            if (!element) return;
            element.dataset.gigerHull = kind;
            window.setTimeout(() => { if (element.dataset.gigerHull === kind) delete element.dataset.gigerHull; }, duration);
        }

        function shut(rect, target, element, kind) {
            const hull = capsule(rect), quick = kind === 'pod', close = quick ? 150 : SHUT, fly = quick ? 210 : FLY;
            const dx = target.x - rect.x - rect.width / 2, dy = target.y - rect.y - rect.height / 2, small = Math.max(.02, target.width / rect.width);
            hull.halves.forEach((half, low) => run(half, [
                { transform: `translate3d(0,${px((low ? 1 : -1) * hull.open)},0)`, opacity: 0, easing: 'cubic-bezier(.5,0,.75,.55)' },
                { opacity: 1, offset: .3 },
                { transform: 'translate3d(0,0,0)', opacity: 1 }
            ], close));
            run(hull.light, [{ opacity: 0 }, { opacity: 0, offset: .25 }, { opacity: 1, offset: .5 }, { opacity: 0 }], close + 130);
            run(hull.box, [
                { transform: 'translate3d(0,0,0) scale(1)', opacity: 1, easing: 'ease-out' },
                { transform: 'translate3d(0,0,0) scale(.965)', opacity: 1, offset: .2, easing: quick ? 'cubic-bezier(.5,0,.7,.5)' : 'cubic-bezier(.45,0,.35,1)' },
                { opacity: 1, offset: .86 },
                { transform: `translate3d(${px(dx)},${px(dy)},0) rotate(${quick ? 0 : dx > 0 ? 9 : -9}deg) scale(${small.toFixed(3)})`, opacity: 0 }
            ], fly, { delay: close }).onfinish = () => drop(hull);
            mark(element, 'shut', close + fly);
        }
        function part(rect, origin, element, kind) {
            const hull = capsule(rect), arrive = kind === 'pod' ? 150 : ARRIVE;
            const dx = origin.x - rect.x - rect.width / 2, dy = origin.y - rect.y - rect.height / 2, small = Math.max(.02, origin.width / rect.width);
            run(hull.box, [{ transform: `translate3d(${px(dx)},${px(dy)},0) scale(${small.toFixed(3)})`, opacity: 0, easing: 'cubic-bezier(.2,.6,.3,1)' }, { opacity: 1, offset: .35 }, { transform: 'translate3d(0,0,0) scale(1)', opacity: 1 }], arrive);
            run(hull.light, [{ opacity: 0 }, { opacity: 1, offset: .18 }, { opacity: 0 }], PART, { delay: arrive });
            hull.halves.forEach((half, low) => {
                run(half, [
                    { transform: 'translate3d(0,0,0)', opacity: 1, easing: 'cubic-bezier(.5,0,.3,1)' },
                    { opacity: 1, offset: .55 },
                    { transform: `translate3d(0,${px((low ? 1 : -1) * hull.open)},0)`, opacity: 0 }
                ], PART, { delay: arrive }).onfinish = () => { if (low) drop(hull); };
            });
            mark(element, 'part', arrive + PART);
        }
        function pod(id) {                                              // the button of the window in the taskbar
            const bar = document.querySelector('.vd-taskbar, .vd-dock'), r = bar && bar.getBoundingClientRect();
            const button = [...document.querySelectorAll('.vd-taskbar [data-window-id], .vd-taskbar [data-id]')].find(node => (node.dataset.windowId || node.dataset.id) === id), b = button && button.getBoundingClientRect();
            return b && b.width ? { x: b.left + b.width / 2, y: b.top + b.height / 2, width: b.width * .7 } : { x: layer.clientWidth / 2, y: r ? r.top + 20 : layer.clientHeight, width: 60 };
        }

        function play(phase, record) {
            const id = String(record.id), rect = record.rect;
            if (disposed || !['open', 'close', 'minimize', 'restore'].includes(phase)) return;
            const back = phase === 'restore' && away.delete(id);        // a window that leaves full size also reports "restore"
            if (phase === 'minimize') away.add(id); else if (phase === 'close') away.delete(id);
            if (phase === 'restore' && !back) return;
            if (live >= LIVE_MAX || !ready() || !rect || !(rect.width > 40 && rect.height > 40) || window.matchMedia(COMPACT).matches) return;
            try {
                const hall = { x: layer.clientWidth * .5, y: layer.clientHeight * .44, width: 26 };
                if (phase === 'close') shut(rect, hall, record.element, 'hall');
                else if (phase === 'minimize') shut(rect, pod(id), record.element, 'pod');
                else if (phase === 'open') part(rect, { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, width: rect.width * .72 }, record.element, 'hall');
                else part(rect, pod(id), record.element, 'pod');
                played.push(phase); played = played.slice(-8);
            } catch (error) { noteError('window act', error); }
        }
        function clear() {
            running.forEach(animation => { animation.onfinish = animation.oncancel = null; animation.cancel(); });
            running.clear();
            layer.querySelectorAll('.vd-fx-giger-capsule').forEach(node => node.remove());
            live = 0;
        }
        return { play, clear, inspect: () => ({ live, loaded: ready(), played: played.slice() }), dispose() { disposed = true; clear(); } };
    }

    window.AuraGigerDockActs = Object.freeze({ create });
}());
