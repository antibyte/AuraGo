// EasyDrag run dock: the bar at the bottom of the canvas with two fixed slots and the problems button. The first slot is Test
// (and, while a run goes, "Step n of m"); the second holds the last result and, while a run can be stopped, the one Stop in its
// place. Nothing moves when a run starts, stops or ends. The header (easydrag-header.js) paints the buttons; this module owns
// the markup, the progress, the swap inside the second slot and where the dock sits.
(function () {
    'use strict';

    const ED = window.EasyDrag = window.EasyDrag || {};
    // Below this canvas width the control bar and the minimap sit above the dock instead of beside it.
    const GAP = 12; // between the dock and what stands beside it
    const MAP_WIDTH = 192; // the minimap and its margin
    const FINISHED = ['success', 'error'];

    // The determinate ring takes the flask's place while a run goes: the share of steps reached.
    const RING = '<svg class="ed-dock-ring" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">' +
        '<circle class="ed-dock-ring-track" cx="8" cy="8" r="6.5"></circle>' +
        '<circle class="ed-dock-ring-value" cx="8" cy="8" r="6.5" pathLength="100" stroke-dasharray="0 100" transform="rotate(-90 8 8)"></circle></svg>';

    function markup(t, esc) {
        const stop = esc(t(ED.actions.row('flow.stop').label));
        return '<div class="ed-dock" role="group" aria-label="' + esc(t('easydrag.ui.dock_label')) + '">' +
            '<button type="button" class="ed-btn ed-dock-test" data-ed-cmd="test">' + ED.icons.of('test') + RING +
            '<span class="ed-dock-text"><span class="ed-dock-label">' + esc(t(ED.actions.row('flow.test').label)) + '</span><span class="ed-dock-progress" data-ed-progress></span></span></button>' +
            '<span class="ed-stop-slot" data-ed-stop-slot>' +
            '<button type="button" class="ed-btn ed-btn--danger" data-ed-cmd="cancel" aria-label="' + stop + '" hidden>' + ED.icons.of('stop') + '<span>' + stop + '</span></button>' +
            '<button type="button" class="ed-btn ed-btn--ghost ed-dock-result" data-ed-cmd="result"><span class="ed-last-mark" data-ed-last-dot></span>' +
            // The duration wraps out of sight first when the slot is too narrow; the status word stays.
            '<span class="ed-dock-result-line"><span class="ed-dock-result-text" data-ed-last-run></span><span class="ed-dock-result-time" data-ed-last-time></span></span>' +
            '<span class="ed-dock-chev" aria-hidden="true">' + ED.core.icon('chevron-up') + '</span></button>' +
            '</span>' +
            '<button type="button" class="ed-foot-item ed-dock-issues" data-ed-cmd="issues" aria-haspopup="dialog"><span data-ed-issues></span></button>' +
            '</div>';
    }

    // progress counts the steps of the editor's own run: {step, total}. total holds only the steps that can still run, so a
    // branch that was not taken leaves it and a run that ends reads "m of m". The walk starts at the trigger that fired (all
    // enabled triggers until one reported), follows the ports a finished step delivered on, and stays behind disabled and
    // skipped steps. A step test (run.onlyNode) counts that step, its ancestors and the trigger.
    function progress(ed) {
        const run = ed.run;
        if (!run || !run.steps) return null;
        const doc = ed.model.doc;
        const byId = new Map(doc.nodes.map(n => [n.id, n]));
        const off = n => !n || !!(n.settings && n.settings.disabled);
        const skipped = id => { const s = run.steps.get(id); return !!s && s.status === 'skipped'; };
        let starts = doc.nodes.filter(n => { const i = ed.model.info(n.type); return !!(i && i.trigger) && !off(n); });
        const fired = starts.filter(n => { const s = run.steps.get(n.id); return !!s && s.status !== 'skipped' && s.status !== 'pending'; });
        if (fired.length) starts = fired;
        let scope = null;
        if (run.onlyNode && byId.has(run.onlyNode)) {
            scope = new Set([run.onlyNode]);
            for (const stack = [run.onlyNode]; stack.length;) {
                const id = stack.pop();
                doc.edges.forEach(e => { if (e.target.node === id && !scope.has(e.source.node)) { scope.add(e.source.node); stack.push(e.source.node); } });
            }
        }
        const open = (edge, step) => {
            if (!step || !FINISHED.includes(step.status)) return true;
            if (Array.isArray(step.ports)) return step.ports.includes(edge.source.port);
            return step.status === 'success' || edge.source.port === 'error';
        };
        const seen = new Set(starts.filter(n => !scope || scope.has(n.id)).map(n => n.id));
        for (const stack = Array.from(seen); stack.length;) {
            const id = stack.pop(), step = run.steps.get(id);
            doc.edges.forEach(e => {
                const next = e.target.node;
                if (e.source.node !== id || seen.has(next) || off(byId.get(next)) || skipped(next) || (scope && !scope.has(next)) || !open(e, step)) return;
                seen.add(next);
                stack.push(next);
            });
        }
        let step = 0;
        seen.forEach(id => { const s = run.steps.get(id); if (s && s.status !== 'pending') step++; });
        return { step, total: seen.size };
    }

    // create follows one editor's dock. host: {ed, el, canvas, runs}.
    function create(host) {
        const { ed, el, canvas, runs } = host;
        const { t } = ed;
        const core = ED.core, bag = core.bag();
        const dock = el.querySelector('.ed-dock');
        const part = sel => dock.querySelector(sel);
        const slot = part('[data-ed-stop-slot]'), stop = part('[data-ed-cmd="cancel"]'), result = part('[data-ed-cmd="result"]');
        const label = part('[data-ed-progress]'), ring = part('.ed-dock-ring-value');

        // expanded tells on the result button whether the run's result panel is open (the chevron turns with it).
        function expanded() {
            const panel = el.querySelector('.ed-run-results');
            if (!panel || panel.hidden) result.removeAttribute('aria-expanded');
            else {
                const value = String(ED.kit.isOpen(panel));
                if (result.getAttribute('aria-expanded') !== value) result.setAttribute('aria-expanded', value);
            }
        }

        // paintProgress writes "Step n of m" and fills the ring; both are empty while no run goes.
        function paintProgress() {
            const run = ed.run;
            let text = '', share = 0;
            if (runs.isRunning() && run) {
                const p = progress(ed);
                if (p && p.total) share = Math.round(100 * p.step / p.total);
                if (run.status === 'waiting') text = ED.status.word(t, 'waiting');
                else text = p && p.step ? t('easydrag.ui.dock_step_of', { step: p.step, total: p.total }) : ED.status.word(t, 'running');
            }
            if (label.textContent !== text) label.textContent = text;
            const dash = share + ' 100';
            if (ring && ring.getAttribute('stroke-dasharray') !== dash) ring.setAttribute('stroke-dasharray', dash);
        }

        // sync runs after the header painted the Stop: the result gives its place to the Stop and takes it back. A durable run
        // keeps a narrow result button beside the Stop, so its recovery details stay one click away.
        function sync() {
            const stoppable = !stop.hidden;
            const beside = stoppable && !!(ED.durable && ED.durable.has(ed.run));
            const hide = stoppable && !beside;
            if (hide && result === document.activeElement) stop.focus({ preventScroll: true });
            result.hidden = hide;
            slot.classList.toggle('has-result-beside', beside);
            paintProgress();
            expanded();
        }

        // toggleResults opens or closes the run's result panel and moves the focus to its chosen step when it opens. It answers
        // false when the run has no panel (only an older run is known): the caller opens the run list then.
        function toggleResults() {
            const panel = el.querySelector('.ed-run-results');
            if (!panel || panel.hidden) return false;
            const open = !ED.kit.isOpen(panel);
            ED.kit.setOpen(panel, open);
            const row = panel.querySelector('[data-ed-result-node][aria-current="true"]') || panel.querySelector('.ed-disclosure-head');
            if (open && row) row.focus({ preventScroll: true });
            expanded();
            return true;
        }

        // place centres the dock on the free part of the canvas and, where the control bar stands in its way,
        // moves it just far enough to the right for both to share one line (is-tight: not even that fits, the
        // control bar sits above it; is-map-up: the minimap does). In the narrow and inspector layouts it is a row of the editor
        // (position static) and needs no coordinates.
        function place() {
            const node = canvas.el;
            if (typeof getComputedStyle !== 'function' || typeof canvas.visibleArea !== 'function') return;
            const floating = getComputedStyle(dock).position === 'absolute';
            const width = node.offsetWidth || 0;
            const mark = (name, on) => { if (el.classList.contains(name) !== on) el.classList.toggle(name, on); };
            if (!floating || !width) { mark('is-tight', false); mark('is-map-up', false); return; }
            const area = canvas.visibleArea();
            const zoom = node.querySelector('.ed-zoom');
            const beside = zoom && zoom.offsetWidth ? zoom.offsetLeft + zoom.offsetWidth + GAP : 0;
            const half = dock.offsetWidth / 2, end = area.left + area.w - half - 8;
            const tight = beside + half > end;
            const x = Math.max(tight ? half + 8 : beside + half, Math.min(end, area.left + area.w / 2));
            mark('is-tight', tight);
            mark('is-map-up', tight || x + half + GAP + MAP_WIDTH > area.left + area.w);
            el.style.setProperty('--ed-dock-x', Math.round(node.offsetLeft + x) + 'px');
        }

        const frame = core.frame(place);
        if (typeof ResizeObserver === 'function') {
            const sizes = new ResizeObserver(() => frame.request());
            [el, canvas.el, dock].forEach(node => sizes.observe(node));
            bag.add(() => sizes.disconnect());
        }
        if (typeof MutationObserver === 'function') {
            // The run drawer and the step inspector come and go as children of the body; is-inspector sits on the editor.
            const layout = new MutationObserver(() => frame.request());
            const body = el.querySelector('.ed-body');
            if (body) layout.observe(body, { childList: true });
            layout.observe(el, { attributes: true, attributeFilter: ['class'] });
            // The result panel opens by itself after a failed run and closes from its own header.
            const panels = new MutationObserver(expanded);
            panels.observe(el, { subtree: true, attributes: true, attributeFilter: ['aria-expanded', 'hidden'] });
            bag.add(() => { layout.disconnect(); panels.disconnect(); });
        }
        bag.add(ed.bus.on('palette', () => frame.request()));
        frame.request();

        return { sync, toggleResults, place, dispose() { frame.cancel(); bag.dispose(); } };
    }

    ED.dock = { markup, progress, create };
})();
