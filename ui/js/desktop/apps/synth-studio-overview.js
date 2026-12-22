(function () {
    'use strict';
    // The Arrange view's chrome around the editor: snap, zoom and quick sound in the ruler row, and the song
    // overview under the tracks (the whole song at once, with a frame for what is visible).
    const BAR = 1920, EDGE = 8;

    function create(app) {
        const { find, tr, esc, icon, signal } = app;
        const view = app.arrange(), zoom = view.zoom();

        const tools = find('[data-ruler-tools]');
        tools.innerHTML = '<label class="ss-snap" title="' + esc(tr('snap')) + '">' + icon('snap', 14) +
            '<select class="ss-field" data-snap aria-label="' + esc(tr('snap')) + '"><option value="480">1/4</option><option value="240">1/8</option><option value="120" selected>1/16</option><option value="60">1/32</option></select></label>' +
            '<button type="button" class="ss-key is-small is-icon" data-arrange-more aria-expanded="false" title="' + esc(tr('more_tools')) + '" aria-label="' + esc(tr('more_tools')) + '">' + icon('more', 16) + '</button>' +
            '<div class="ss-arrange-more">' +
            '<label class="ss-zoom" title="' + esc(tr('zoom') + ' · ' + tr('zoom_hint')) + '">' + icon('zoom-in', 16) + '<span><input type="range" data-zoom data-ss-kind="hfader" min="' + zoom.min + '" max="' + zoom.max + '" step="1" value="' + zoom.value + '" aria-label="' + esc(tr('zoom')) + '"></span></label>' +
            '<button type="button" class="ss-key is-small is-icon ss-quick-strip-toggle" data-action="quickStrip" aria-pressed="false" title="' + esc(tr('quick_strip')) + '" aria-label="' + esc(tr('quick_strip')) + '">' + icon('sound', 14) + '</button>' +
            '</div>';

        const strip = find('[data-overview]');
        strip.innerHTML = '<span class="ss-overview-label ss-eng" id="ss-overview-label">' + esc(tr('overview')) + '</span>' +
            '<div class="ss-overview-track" role="scrollbar" tabindex="0" aria-orientation="horizontal" aria-labelledby="ss-overview-label" aria-valuemin="0" aria-valuenow="0" title="' + esc(tr('overview_hint')) + '">' +
            '<svg preserveAspectRatio="none" aria-hidden="true"></svg><i class="ss-overview-frame" aria-hidden="true"></i><i class="ss-overview-head" aria-hidden="true"></i></div>';
        const track = strip.querySelector('.ss-overview-track'), svg = track.querySelector('svg'), frame = track.querySelector('.ss-overview-frame'), head = track.querySelector('.ss-overview-head');

        let drawn = null, total = BAR * 8, width = 0, written = '', headAt = -1, drag = null, queued = 0;

        function songEnd(project) {
            let end = BAR * 8;
            for (const t of project.tracks) for (const c of t.clips) end = Math.max(end, c.start + c.length);
            if (project.loop.enabled) end = Math.max(end, project.loop.end);
            return Math.ceil(end / BAR) * BAR;
        }

        function draw(project) {
            drawn = project;
            const rows = Math.max(1, project.tracks.length), solo = project.tracks.some(t => t.solo);
            total = songEnd(project);
            let shapes = project.loop.enabled ? '<rect class="ss-overview-loop" x="' + project.loop.start + '" y="0" width="' + (project.loop.end - project.loop.start) + '" height="' + rows + '"/>' : '';
            project.tracks.forEach((t, i) => {
                const faded = t.mute || (solo && !t.solo) ? ' opacity=".3"' : '';
                for (const c of t.clips) shapes += '<rect x="' + c.start + '" y="' + (i + 0.12) + '" width="' + Math.max(1, c.length - 60) + '" height="0.76" style="fill:' + app.trackColor(i) + '"' + faded + '/>';
            });
            svg.setAttribute('viewBox', '0 0 ' + total + ' ' + rows);
            svg.innerHTML = shapes;
            strip.hidden = !project.tracks.length;
            written = '';
            headAt = -1;
        }

        // Frame and playhead; runs on every frame while playing, so it only writes what changed.
        function place() {
            const project = app.project();
            if (project !== drawn) draw(project);
            const v = view.viewport(), span = Math.max(total, v.end);
            const left = Math.max(0, v.start / span * 100), size = Math.min(100 - left, (v.end - v.start) / span * 100);
            const key = left.toFixed(2) + '/' + size.toFixed(2);
            if (key !== written) {
                written = key;
                svg.style.width = total / span * 100 + '%';
                frame.style.left = left + '%';
                frame.style.width = size + '%';
                track.setAttribute('aria-valuemax', String(Math.ceil(span / BAR)));
                track.setAttribute('aria-valuenow', String(Math.floor(v.start / BAR)));
                track.setAttribute('aria-valuetext', tr('bar') + ' ' + (Math.floor(v.start / BAR) + 1) + '–' + Math.ceil(v.end / BAR));
            }
            const x = Math.round(Math.min(1, v.tick / span) * width);
            if (x !== headAt) { headAt = x; head.style.transform = 'translateX(' + x + 'px)'; }
        }

        function syncZoom() {
            const input = tools.querySelector('[data-zoom]'), value = String(view.zoom().value);
            if (!input || input.value === value) return;
            input.value = value;
            app.upgrade(tools);
        }
        view.onView(() => { place(); syncZoom(); });

        const tickAt = clientX => {
            const box = track.getBoundingClientRect();
            return Math.max(0, Math.min(1, (clientX - box.left) / box.width)) * Math.max(total, view.viewport().end);
        };

        // Inside the frame: move it. On an edge: zoom. Beside it: jump there, then move.
        track.addEventListener('pointerdown', e => {
            if (e.button !== 0) return;
            e.preventDefault(); e.stopPropagation();
            track.focus({ preventScroll: true });
            try { track.setPointerCapture(e.pointerId); } catch (_) { /* synthetic pointer ids */ }
            const box = frame.getBoundingClientRect(), v = view.viewport(), at = tickAt(e.clientX);
            if (Math.abs(e.clientX - box.left) <= EDGE) drag = { kind: 'start', fixed: v.end };
            else if (Math.abs(e.clientX - box.right) <= EDGE) drag = { kind: 'end', fixed: v.start };
            else {
                const inside = e.clientX > box.left && e.clientX < box.right;
                drag = { kind: 'move', offset: inside ? at - v.start : (v.end - v.start) / 2 };
                if (!inside) view.scrollToTick(at - drag.offset);
            }
            track.classList.add('is-dragging');
        }, { signal });

        track.addEventListener('pointermove', e => {
            if (!drag) {
                const box = frame.getBoundingClientRect();
                track.classList.toggle('is-edge', Math.abs(e.clientX - box.left) <= EDGE || Math.abs(e.clientX - box.right) <= EDGE);
                return;
            }
            const x = e.clientX;
            cancelAnimationFrame(queued);
            queued = requestAnimationFrame(() => {
                if (!drag || signal.aborted) return;
                const at = tickAt(x);
                if (drag.kind === 'move') view.scrollToTick(at - drag.offset);
                else if (drag.kind === 'start') view.setView(Math.min(at, drag.fixed - BAR), drag.fixed);
                else view.setView(drag.fixed, Math.max(at, drag.fixed + BAR));
            });
        }, { signal });
        const drop = () => { drag = null; track.classList.remove('is-dragging'); };
        track.addEventListener('pointerup', drop, { signal });
        track.addEventListener('pointercancel', drop, { signal });

        track.addEventListener('keydown', e => {
            const v = view.viewport(), page = v.end - v.start;
            const moves = { ArrowLeft: v.start - BAR, ArrowRight: v.start + BAR, PageUp: v.start - page, PageDown: v.start + page, Home: 0, End: total - page };
            if (e.key in moves) view.scrollToTick(Math.max(0, Math.min(total - BAR, moves[e.key])));
            else if (e.key === '+' || e.key === '-') view.setZoom(view.zoom().value * (e.key === '+' ? 1.25 : 0.8));
            else return;
            e.preventDefault(); e.stopPropagation();
        }, { signal });

        if (typeof ResizeObserver === 'function') {
            const sizes = new ResizeObserver(entries => { width = entries[entries.length - 1].contentRect.width; headAt = -1; if (width) place(); });
            sizes.observe(track);
            signal.addEventListener('abort', () => sizes.disconnect(), { once: true });
        }

        tools.addEventListener('change', e => { if (e.target.hasAttribute('data-snap')) app.setSnap(Number(e.target.value)); }, { signal });
        tools.addEventListener('input', e => { if (e.target.hasAttribute('data-zoom')) view.setZoom(Number(e.target.value)); }, { signal });
        const more = tools.querySelector('[data-arrange-more]'), extra = tools.querySelector('.ss-arrange-more');
        const closeMore = () => { extra.classList.remove('is-open'); more.setAttribute('aria-expanded', 'false'); };
        more.addEventListener('click', () => {
            const open = !extra.classList.contains('is-open');
            extra.classList.toggle('is-open', open);
            more.setAttribute('aria-expanded', String(open));
        }, { signal });
        document.addEventListener('pointerdown', e => { if (!tools.contains(e.target)) closeMore(); }, { signal });
        tools.addEventListener('keydown', e => { if (e.key === 'Escape' && extra.classList.contains('is-open')) { closeMore(); more.focus(); e.stopPropagation(); e.preventDefault(); } }, { signal });

        return {
            render() { drawn = null; place(); syncZoom(); },
            dispose() { cancelAnimationFrame(queued); tools.replaceChildren(); strip.replaceChildren(); }
        };
    }
    window.SynthStudioOverview = { create };
})();
