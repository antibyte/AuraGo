// EasyDrag result panel ("Was passiert ist"): docked under the canvas. Its head says how the run went,
// the left column lists the steps in run order with their time bars, the right column shows what the
// chosen step got and delivered through the shared output view (easydrag-output.js). It opens by itself
// only after a failed test (and for a blocked durable run); the dock's result button opens it otherwise.
(function () {
    'use strict';
    const ED = window.EasyDrag = window.EasyDrag || {};
    const DEFAULT_H = 260;
    const MIN_H = 150;
    // Up to this editor width the list and the step take turns (the stylesheet uses the same number).
    const PHONE = 560;
    const SHARE = 0.45;
    const PHONE_SHARE = 0.6;
    // Pulled up by hand it may take more, as long as the dock and a row of cards stay.
    const HAND_SHARE = 0.7;
    const CANVAS_MIN = 190;

    // Only completed live events can offer navigation. Project the known
    // identifiers into a local app request. Never open a URL from event data.
    function appTarget(record) {
        if (!record || record.mode !== 'live' || record.trigger_type !== 'app_event') return null;
        const data = record.trigger_data || {};
        const valid = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
        switch (data.event) {
            case 'stock_low': case 'stock_recovered':
                return valid(data.item_id) ? ['findit', 'FindIt', { item_id: data.item_id }] : null;
            case 'storymaker_ready': case 'storymaker_failed':
                return valid(data.project_id) ? ['storymaker', 'Storymaker', { projectId: data.project_id }] : null;
            case 'tubewatch_new_video': case 'tubewatch_summary_ready':
                return valid(data.video_id) ? ['tubewatch', 'TubeWatch', { video_id: data.video_id }] : null;
            case 'edition_ready': case 'delivery_failed':
                return valid(data.edition_id) ? ['newspaper', 'Newspaper', { edition_id: data.edition_id }] : null;
            case 'infra_down': case 'infra_recovered':
                return valid(data.node_id) ? ['infra', 'Infra', { node_id: data.node_id }] : null;
            default: return null;
        }
    }

    const time = iso => { const ms = Date.parse(iso || ''); return Number.isFinite(ms) ? ms : null; };
    // A step without a start time sorts behind the ones that have one.
    const begun = step => { const ms = time(step.started_at); return ms === null ? Number.MAX_SAFE_INTEGER : ms; };

    // timeline places each step on the run's time axis: {left, width} in percent, width at least 2.
    function timeline(run, steps) {
        const starts = steps.map(s => time(s.started_at)).filter(v => v !== null);
        const record = run.record || {};
        const begin = time(record.started_at) !== null ? Math.min(time(record.started_at), ...starts) : (starts.length ? Math.min(...starts) : null);
        let total = Number(run.duration || record.duration_ms) || 0;
        if (!total && begin !== null) total = Math.max(0, ...steps.map(s => (time(s.started_at) === null ? 0 : time(s.started_at) - begin) + (s.duration_ms || 0)));
        return step => {
            if (!total || (!step.duration_ms && step.status !== 'running')) return null;
            const offset = begin === null || time(step.started_at) === null ? 0 : time(step.started_at) - begin;
            const width = Math.max(2, Math.min(100, 100 * (step.duration_ms || 0) / total));
            return { left: Math.max(0, Math.min(100 - width, 100 * offset / total)), width };
        };
    }

    // create docks the panel of one editor under its canvas. options: {height, save(height)} keeps the
    // dragged height (easydrag-workspace.js owns the stored preferences).
    function create(ed, canvas, options) {
        const core = ED.core, bag = core.bag(), { t, esc } = ed;
        const opts = options || {};
        const root = ed.root;
        const el = ED.kit.disclosure({ className: 'ed-run-results', body: '<div class="ed-run-results-body"><ol class="ed-run-timeline"></ol>' +
            '<div class="ed-results-detail"><div class="ed-results-notes"></div>' +
            '<div class="ed-results-bar"><div class="ed-seg ed-seg--small" role="radiogroup" aria-label="' + esc(t('easydrag.ui.results_show')) + '">' +
            '<button type="button" role="radio" data-ed-results-side="input">' + esc(t('easydrag.ui.detail_input')) + '</button>' +
            '<button type="button" role="radio" data-ed-results-side="output">' + esc(t('easydrag.ui.detail_output')) + '</button></div>' +
            '<select class="ed-input ed-results-source" aria-label="' + esc(t('easydrag.ui.results_source')) + '" hidden></select>' +
            '<button type="button" class="ed-btn ed-btn--ghost ed-btn--small ed-results-open" data-ed-results-open><span>' + esc(t('easydrag.ui.results_open_step')) + '</span>' + core.icon('chevron-right') + '</button></div>' +
            '<p class="ed-results-from ed-muted" hidden></p><div class="ed-results-view"></div><div class="ed-results-after"></div></div></div>' });
        el.setAttribute('hidden', '');
        el.setAttribute('role', 'region');
        el.setAttribute('aria-label', t('easydrag.ui.run_diagnosis'));
        const head = el.querySelector('.ed-disclosure-head');
        const disc = core.el('<span class="ed-results-disc" aria-hidden="true"></span>');
        head.insertBefore(disc, el.querySelector('.ed-disclosure-title'));
        const close = core.el('<button type="button" class="ed-icon-btn ed-results-close" data-ed-results-close aria-label="' + esc(t('easydrag.ui.close')) + '" title="' + esc(t('easydrag.ui.close')) + '">' + core.icon('x') + '</button>');
        const grip = core.el('<div class="ed-panel-resize ed-panel-resize--results" role="separator" tabindex="0" aria-orientation="horizontal" aria-label="' + esc(t('easydrag.ui.results_resize')) + '"></div>');
        el.appendChild(close);
        el.appendChild(grip);
        // On a phone the chosen step takes the panel's head: the way back, its tile, name and duration.
        const stepHead = core.el('<div class="ed-results-stephead"><button type="button" class="ed-icon-btn ed-results-back" data-ed-results-back aria-label="' + esc(t('easydrag.ui.inspector_back')) + '" title="' + esc(t('easydrag.ui.inspector_back')) + '">' + core.icon('arrow-left') + '</button>' +
            '<span class="ed-results-stepmark"></span></div>');
        el.insertBefore(stepHead, head);
        const stepMark = stepHead.querySelector('.ed-results-stepmark');
        const backButton = stepHead.querySelector('[data-ed-results-back]');
        const body = el.querySelector('.ed-run-results-body');
        const list = el.querySelector('.ed-run-timeline');
        const detail = el.querySelector('.ed-results-detail');
        const notes = el.querySelector('.ed-results-notes');
        const after = el.querySelector('.ed-results-after');
        const fromLine = el.querySelector('.ed-results-from');
        const bar = el.querySelector('.ed-results-bar');
        const sourceSelect = el.querySelector('.ed-results-source');
        const openButton = el.querySelector('[data-ed-results-open]');
        const viewHost = el.querySelector('.ed-results-view');
        const view = ED.output.mount(ed, viewHost);
        const dock = root.querySelector('.ed-dock');
        if (dock && typeof root.insertBefore === 'function') root.insertBefore(el, dock); else root.appendChild(el);

        let height = Number.isFinite(opts.height) ? opts.height : DEFAULT_H;
        let byHand = Number.isFinite(opts.height);
        let signature = '', painted = null, paintedId = '', durablePhaseKnown = false, durableTouched = false;
        let shown = null, current = null, side = null, source = null, rows = [], stored = null;

        const isOpen = () => !el.hidden && ED.kit.isOpen(el);
        const hand = () => (canvas.hand ? canvas.hand() : 0);
        let wasOpen = false, handAtOpen = 0;
        const resultButton = () => root.querySelector('[data-ed-cmd="result"]');
        const nodeOf = id => ed.model.node(id);
        const stepOf = id => (shown && shown.steps.get(id)) || null;
        const nameOf = (id, step) => {
            const n = nodeOf(id);
            return n ? n.label || (ed.model.info(n.type) || {}).label || n.type : (step && (step.node_key || step.node_id)) || id;
        };
        const simulated = () => !!shown && shown.mode === 'simulation';

        // runOf is the run the panel tells about: the editor's own, else the flow's last one as it was
        // read when the editor opened (ed.lastDetail; the cards stay clean then).
        function runOf() {
            if (ed.run) return ed.run;
            const last = ed.lastDetail;
            if (!last || !last.run || !ED.runs.isFinal(last.run.status)) return null;
            if (!stored || stored.from !== last) {
                stored = { from: last, id: last.run.id, status: last.run.status, mode: last.run.mode, record: last.run,
                    steps: new Map((last.steps || []).map(step => [step.node_id, step])) };
            }
            return stored;
        }

        // The steps in run order, then the ones the run did not reach.
        function orderedRows(run) {
            const ran = Array.from(run.steps.values()).filter(step => step.status !== 'pending')
                .sort((a, b) => begun(a) - begun(b));
            const out = ran.map(step => ({ id: step.node_id, step }));
            if (!run.onlyNode) {
                const seen = new Set(out.map(row => row.id));
                ed.model.doc.nodes.forEach(n => {
                    const info = ed.model.info(n.type);
                    if (seen.has(n.id) || (info && info.trigger) || (n.settings && n.settings.disabled)) return;
                    out.push({ id: n.id, step: null });
                });
            }
            return out;
        }

        function tileMarkup(id) {
            const n = nodeOf(id), info = n && ed.model.info(n.type);
            return '<span class="ed-tile"' + (info ? ' data-cat="' + esc(core.catOf(info)) + '"' : '') + (info && info.trigger ? ' data-trigger' : '') + '>' + core.icon(info ? info.icon : 'tool') + '</span>';
        }

        function paintStepHead() {
            const step = current && stepOf(current);
            const html = current ? tileMarkup(current) + '<span class="ed-results-name">' + esc(nameOf(current, step)) + '</span>' +
                (step && step.duration_ms ? '<span class="ed-results-time ed-muted">' + esc(core.fmt.duration(step.duration_ms)) + '</span>' : '') : '';
            if (stepMark.innerHTML !== html) stepMark.innerHTML = html;
        }

        function rowMarkup(row, place) {
            const step = row.step;
            const value = step ? ED.status.ofStep(step, simulated()) : ED.status.of('pending', 'step');
            const word = step ? ED.status.word(t, value) : t('easydrag.ui.results_not_reached');
            const muted = !step || step.status === 'skipped';
            const at = step && !muted ? place(step) : null;
            const took = step && step.duration_ms ? core.fmt.duration(step.duration_ms) : String.fromCodePoint(0x2013);
            const name = nameOf(row.id, step);
            return '<li><button type="button" class="ed-results-row' + (muted ? ' is-muted' : '') + '" data-ed-result-node="' + esc(row.id) + '" tabindex="-1" title="' + esc(name + ' · ' + word) + '">' +
                ED.status.disc(value, 14, { t, hidden: true }) +
                tileMarkup(row.id) +
                '<span class="ed-results-name">' + esc(name) + '</span><span class="ed-sr-only">' + esc(word) + '</span>' +
                '<span class="ed-results-track" aria-hidden="true">' + (at ? '<span data-tone="' + (value === 'failed' ? 'error' : value === 'running' ? 'run' : '') + '" style="left:' + at.left.toFixed(2) + '%;width:' + at.width.toFixed(2) + '%"></span>' : '') + '</span>' +
                '<span class="ed-results-time ed-muted">' + esc(took) + '</span></button></li>';
        }

        function markRows() {
            list.querySelectorAll('[data-ed-result-node]').forEach(button => {
                const on = button.dataset.edResultNode === current;
                button.setAttribute('aria-current', on ? 'true' : 'false');
                button.tabIndex = on ? 0 : -1;
                if (on && isOpen() && typeof button.scrollIntoView === 'function' && button.offsetParent) {
                    const b = button.getBoundingClientRect(), l = list.getBoundingClientRect();
                    if (b.top < l.top) list.scrollTop -= l.top - b.top;
                    else if (b.bottom > l.bottom) list.scrollTop += b.bottom - l.bottom;
                }
            });
        }

        // The step shown first: the failed one, else the last that delivered something to read, else the last.
        function firstChoice() {
            const failed = rows.find(row => row.step && row.step.status === 'error');
            if (failed) return failed.id;
            const ran = rows.filter(row => row.step);
            for (let i = ran.length - 1; i >= 0; i--) {
                const n = nodeOf(ran[i].id);
                if (n && ran[i].step.status === 'success' && ED.detail.previewText(ran[i].step.output, ed.model.fieldsOf(n))) return ran[i].id;
            }
            const last = ran[ran.length - 1] || rows[0];
            return last ? last.id : null;
        }

        // The steps that fed the chosen one: its wires whose source delivered in this run.
        function sourcesOf(id) {
            const seen = new Set();
            return ed.model.incoming(id).map(edge => edge.source).filter(from => {
                const step = stepOf(from.node);
                if (!step || step.status === 'skipped' || seen.has(from.node) || !nodeOf(from.node)) return false;
                if (Array.isArray(step.ports) && !step.ports.includes(from.port)) return false;
                seen.add(from.node);
                return true;
            }).map(from => from.node);
        }

        // repairFor is the one thing that mends a failed step: the settings page of an unavailable tool,
        // else the step's own parameters.
        function repairFor(node) {
            const info = node && ed.model.info(node.type);
            if (!info) return '';
            const avail = info.availability || {};
            if (avail.state && avail.state !== 'available') {
                return '<a class="ed-link" href="/config#' + esc(avail.config_section || 'tools') + '" target="_blank" rel="noopener">' + esc(t('easydrag.ui.setup_open')) + '</a>';
            }
            return ed.runView ? '' : '<button type="button" class="ed-btn ed-btn--small" data-ed-results-repair>' + core.icon('settings') + '<span>' + esc(t('easydrag.ui.results_repair')) + '</span></button>';
        }

        function backToList() {
            el.classList.remove('is-step');
            list.querySelector('[aria-current="true"]')?.focus({ preventScroll: true });
        }

        function notesMarkup(run) {
            const step = current && stepOf(current), record = run.record || {};
            const anyFailed = rows.some(row => row.step && row.step.status === 'error');
            const target = !simulated() && ed.ctx && ed.ctx.openApp && appTarget(run.record);
            let html = '';
            if (step && step.status === 'error') {
                html += '<section class="ed-run-diagnosis ed-callout ed-callout--error">' + core.icon('alert') + '<div><strong>' + esc(nameOf(current, step)) + '</strong><p>' + esc(core.stepErrorText(t, step)) + '</p>' + repairFor(nodeOf(current)) + '</div></section>';
            }
            if (ED.durable && ED.durable.has(run)) html += ED.durable.markup(ed, run);
            if (target) html += '<button type="button" class="ed-btn ed-btn--small" data-ed-event-app>' + esc(target[1]) + ' ↗</button>';
            if (!anyFailed && record.error_code) html += '<p class="ed-hint">' + esc(core.stepErrorText(t, record)) + '</p>';
            if (simulated()) html += '<p class="ed-hint">' + esc(t(ed.isBlock ? 'easydrag.ui.block_simulation_hint' : 'easydrag.ui.simulation_hint')) + '</p>';
            if (simulated() && ed.isBlock && run.status === 'success') html += ED.blocks.outputMarkup(ed, run.outputs);
            if (simulated() && record.assertions && record.assertions.length) {
                html += '<h4>' + esc(t('easydrag.ui.scenario_assertions')) + '</h4><ul class="ed-assertion-results">' + record.assertions.map(assertion => '<li><strong>' + esc(nameOf(assertion.node_id, assertion)) + ' · ' + esc(t(assertion.passed ? 'easydrag.ui.scenario_assertion_passed' : 'easydrag.ui.scenario_assertion_failed')) + '</strong>' + (assertion.code ? '<p>' + esc(core.tr(t, 'easydrag.ui.assertion_' + assertion.code, assertion.code)) + '</p>' : '') + '</li>').join('') + '</ul>';
            }
            return html;
        }

        // What a failed live run had already done stays readable under the data of any step.
        function effectsMarkup() {
            if (simulated() || !rows.some(row => row.step && row.step.status === 'error')) return '';
            const done = rows.filter(row => row.step && row.step.status === 'success').map(row => nameOf(row.id, row.step));
            return '<p class="ed-hint">' + esc(t('easydrag.ui.run_completed_effects')) + ': ' + esc(done.join(' · ') || String.fromCodePoint(0x2013)) + '</p>';
        }

        function paintDetail() {
            const run = shown;
            if (!run) return;
            const html = notesMarkup(run);
            if (notes.innerHTML !== html) notes.innerHTML = html;
            paintStepHead();
            // One way to the step: where the error box carries it, the bar's button steps aside.
            openButton.hidden = html.includes('data-ed-results-repair');
            const effects = effectsMarkup();
            if (after.innerHTML !== effects) after.innerHTML = effects;
            const node = current && nodeOf(current), step = current && stepOf(current);
            const sources = node ? sourcesOf(current) : [];
            const hasOutput = !!(step && step.status !== 'skipped' && (step.status !== 'error' || step.output));
            // The person's choice of side stays while it has something to show.
            let chosen = side || (step && step.status === 'error' ? 'input' : 'output');
            if (chosen === 'input' && !sources.length) chosen = 'output';
            if (chosen === 'output' && !hasOutput && sources.length) chosen = 'input';
            el.querySelectorAll('[data-ed-results-side]').forEach(button => {
                const value = button.dataset.edResultsSide;
                button.setAttribute('aria-checked', String(value === chosen));
                button.disabled = value === 'input' ? !sources.length : !hasOutput;
            });
            if (!sources.includes(source)) source = sources[0] || null;
            sourceSelect.hidden = !(chosen === 'input' && sources.length > 1);
            if (!sourceSelect.hidden) {
                const options = sources.map(id => '<option value="' + esc(id) + '">' + esc(nameOf(id, stepOf(id))) + '</option>').join('');
                if (sourceSelect.innerHTML !== options) sourceSelect.innerHTML = options;
                sourceSelect.value = source;
            }
            // A step deleted after its run keeps its row, so its data stays readable too.
            bar.hidden = !node && !step;
            openButton.hidden = openButton.hidden || !node;
            const from = chosen === 'input' ? source : current;
            // What came in belongs to the step before: one quiet line names it and counts it, without that
            // step's state or duration. With several sources the select already names it.
            const input = chosen === 'input' && !!source;
            const fed = input ? stepOf(source) : null;
            const parts = [];
            if (input && sources.length === 1) parts.push(t('easydrag.ui.results_from', { step: nameOf(source, fed) }));
            if (fed && Number.isFinite(fed.item_count)) parts.push(ED.format.plural(t, 'easydrag.ui.run_items', fed.item_count));
            if (fed && fed.output_truncated) parts.push(t('easydrag.ui.output_truncated'));
            fromLine.hidden = !parts.length;
            const caption = parts.join(' · ');
            if (fromLine.textContent !== caption) fromLine.textContent = caption;
            detail.classList.toggle('is-input', input);
            const fromNode = from && (nodeOf(from) || (stepOf(from) && { id: from, type: '', params: {} }));
            // A failed step that delivered nothing has its callout above; the view would only repeat it.
            const silent = !fromNode || (chosen === 'output' && !hasOutput && !!step);
            viewHost.hidden = silent;
            if (silent) return;
            const delivered = stepOf(from);
            // The source's own settings are not what came in: the input side shows its data only.
            view.show({ node: fromNode, step: input && delivered ? Object.assign({}, delivered, { params: undefined }) : delivered, simulation: simulated() });
        }

        function select(id, focusOnCanvas) {
            if (!rows.some(row => row.id === id)) return;
            if (id !== current) { current = id; side = null; source = null; }
            markRows();
            paintDetail();
            if (focusOnCanvas && nodeOf(id)) ed.bus.emit('focus-node', id);
        }

        function paintHead(run, durable) {
            const sim = run.mode === 'simulation';
            const record = run.record || {};
            const value = ED.testing.statusOf(ed, run);
            const mark = ED.status.disc(value, 16, { t, hidden: true });
            if (disc.dataset.mark !== mark) { disc.dataset.mark = mark; disc.innerHTML = mark; }
            const word = ED.testing.statusLabel(t, ed, run);
            ED.kit.setTitle(el, durable && !ED.runs.isFinal(run.status) ? t('easydrag.ui.durable_title') + ' · ' + word : word);
            const ms = run.duration || record.duration_ms;
            const ran = rows.filter(row => row.step && row.step.status !== 'skipped').length;
            ED.kit.setCount(el, [sim ? t('easydrag.ui.simulation_title') : '', ms ? core.fmt.duration(ms) : '',
                ED.format.plural(t, 'easydrag.ui.results_steps', ran)].filter(Boolean).join(' · '));
            const stopped = ED.testing.stoppedBy({ run: { status: record.status || run.status }, steps: Array.from(run.steps.values()) }, ed.model);
            head.title = stopped ? t('easydrag.ui.run_stopped_by', { step: stopped.label }) : '';
        }

        function setOpen(open) {
            ED.kit.setOpen(el, open);
            layout();
        }

        function render() {
            const run = runOf();
            const durable = !!(run && ED.durable && ED.durable.has(run));
            if (!run || (!ED.runs.isFinal(run.status) && !durable)) {
                el.hidden = true; shown = null; signature = ''; paintedId = ''; painted = null;
                layout();
                return;
            }
            const final = ED.runs.isFinal(run.status);
            const phase = durable ? JSON.stringify(ED.durable.info(run)) + '|' + !!run.durableUnknown + '|' + !!run.durableStopping : '';
            const names = ed.model.doc.nodes.map(n => n.id + '=' + (n.label || n.type)).join(',');
            const key = [run.id, run.mode, run.status, run.record && run.record.finished_at, phase,
                Array.from(run.steps.values()).map(step => step.node_id + ':' + step.status).join(','), names].join('|');
            if (key === signature && run === painted) return;
            signature = key;
            painted = run;
            shown = run;
            el.hidden = false;
            rows = orderedRows(run);
            const fresh = run.id !== paintedId;
            if (fresh) {
                paintedId = run.id; current = null; side = null; source = null;
                durablePhaseKnown = false; durableTouched = false;
                el.classList.remove('is-step');
                // A failed test opens the panel by itself; a live run, a success and a stored run wait to be asked.
                ED.kit.setOpen(el, run === ed.run && run.status === 'error' && run.mode !== 'live');
            }
            // A blocked checkpoint explains itself, also when its run has ended: it is why the run still has a Stop.
            const status = durable ? ED.durable.info(run) : null;
            const blocked = status?.state === 'blocked';
            if (durable && (!final || blocked)) {
                if (!durableTouched && !durablePhaseKnown) {
                    ED.kit.setOpen(el, blocked);
                    el.classList.toggle('is-step', blocked);
                }
                if (status) durablePhaseKnown = true;
            }
            if (!rows.some(row => row.id === current)) current = firstChoice();
            paintHead(run, durable);
            const place = timeline(run, rows.map(row => row.step).filter(Boolean));
            const focused = list.contains(document.activeElement);
            const scroll = list.scrollTop || 0;
            list.innerHTML = rows.map(row => rowMarkup(row, place)).join('');
            list.scrollTop = scroll;
            markRows();
            if (focused) list.querySelector('[aria-current="true"]')?.focus({ preventScroll: true });
            paintDetail();
            layout();
        }

        // layout sizes the docked panel and tells the dock how much of the editor's foot it takes.
        function bounds() {
            const space = (root.querySelector('.ed-body')?.offsetHeight || 0) + (el.offsetHeight || 0);
            const narrow = (root.offsetWidth || 0) <= PHONE;
            const own = space ? Math.max(MIN_H, Math.round(space * (narrow ? PHONE_SHARE : SHARE))) : DEFAULT_H;
            const max = narrow || !space ? own : Math.max(own, Math.round(Math.min(space * HAND_SHARE, space - CANVAS_MIN)));
            return { min: Math.min(MIN_H, max), max, own };
        }

        function layout() {
            let used = 0;
            if (isOpen()) {
                const limit = bounds();
                // On a phone the panel takes its whole share: list and step take turns in it.
                const wanted = (root.offsetWidth || 0) <= PHONE && (root.offsetWidth || 0) > 0 ? limit.max : byHand ? height : Math.min(height, limit.own);
                const px = Math.round(Math.max(limit.min, Math.min(limit.max, wanted)));
                if (el.style.height !== px + 'px') el.style.height = px + 'px';
                grip.setAttribute('aria-valuemin', String(limit.min));
                grip.setAttribute('aria-valuemax', String(limit.max));
                grip.setAttribute('aria-valuenow', String(px));
                used = px;
            }
            // How often the person had moved the canvas when the panel opened (see held).
            if (used && !wasOpen) handAtOpen = hand();
            wasOpen = used > 0;
            if (!used) root.classList.remove('is-panel-pick');
            root.style.setProperty?.('--ed-results-used', used + 'px');
            root.classList.toggle('has-results', used > 0);
        }

        // shut closes the panel; with focus it hands the focus back to the dock's result button.
        function shut(focus) {
            setOpen(false);
            if (focus) resultButton()?.focus({ preventScroll: true });
        }

        function resize(value) {
            const limit = bounds();
            height = Math.round(Math.max(limit.min, Math.min(limit.max, value)));
            byHand = true;
            layout();
        }

        bag.listen(el, 'click', event => {
            if (event.target.closest('.ed-disclosure-head')) {
                durableTouched = true;
                // the kit toggled it already: the head is a title bar that closes
                if (!ED.kit.isOpen(el)) shut(true); else layout();
                return;
            }
            if (event.target.closest('[data-ed-results-close]')) { durableTouched = true; shut(true); return; }
            if (event.target.closest('[data-ed-durable-check]')) { ed.bus.emit('refresh-durable-run'); return; }
            if (event.target.closest('[data-ed-event-app]')) {
                const target = appTarget(shown && shown.record);
                if (target && ed.ctx && ed.ctx.openApp) ed.ctx.openApp(target[0], target[2]);
                return;
            }
            if (event.target.closest('[data-ed-results-open]')) { if (current) ed.bus.emit('open-detail', { nodeId: current, column: 'output' }); return; }
            if (event.target.closest('[data-ed-results-repair]')) { if (current) ed.bus.emit('open-detail', { nodeId: current, column: 'params' }); return; }
            const chosen = event.target.closest('[data-ed-results-side]');
            if (chosen) { if (!chosen.disabled) { side = chosen.dataset.edResultsSide; paintDetail(); } return; }
            if (event.target.closest('[data-ed-results-back]')) { backToList(); return; }
            const row = event.target.closest('[data-ed-result-node]');
            if (!row) return;
            el.classList.add('is-step');
            // A pick from the list marks the card only: on a phone its tools and error text stay shut.
            root.classList.add('is-panel-pick');
            select(row.dataset.edResultNode, true);
            if (backButton.offsetParent) backButton.focus({ preventScroll: true });
        });
        if (canvas.el && canvas.el.addEventListener) bag.listen(canvas.el, 'pointerdown', () => root.classList.remove('is-panel-pick'), true);
        bag.listen(sourceSelect, 'change', () => { source = sourceSelect.value; paintDetail(); });
        bag.listen(el, 'keydown', event => {
            if (event.defaultPrevented || event.isComposing) return;
            // The run view's Escape stays first: it leaves the stored run.
            if (event.key === 'Escape') {
                if (ed.runView) return;
                event.preventDefault(); event.stopPropagation();
                // On a phone the step lies over the list: Escape uncovers the list first.
                if (el.classList.contains('is-step') && backButton.offsetParent) backToList(); else shut(true);
                return;
            }
            const row = event.target.closest && event.target.closest('[data-ed-result-node]');
            if (row) {
                const at = rows.findIndex(item => item.id === row.dataset.edResultNode);
                const next = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, End: rows.length - 1 }[event.key];
                if (next === undefined) return;
                event.preventDefault(); event.stopPropagation();
                const item = rows[Math.max(0, Math.min(rows.length - 1, next))];
                select(item.id, true);
                list.querySelector('[aria-current="true"]')?.focus({ preventScroll: true });
                return;
            }
            const radio = event.target.closest && event.target.closest('[data-ed-results-side]');
            if (radio && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
                event.preventDefault(); event.stopPropagation();
                const other = el.querySelector('[data-ed-results-side="' + (radio.dataset.edResultsSide === 'input' ? 'output' : 'input') + '"]');
                if (other && !other.disabled) { other.focus(); other.click(); }
            }
        });

        let drag = null;
        const finish = () => {
            if (!drag) return;
            drag = null;
            root.classList.remove('is-resizing-panel');
            if (opts.save) opts.save(height);
        };
        bag.listen(grip, 'pointerdown', event => {
            if (event.button !== 0) return;
            event.preventDefault();
            grip.focus({ preventScroll: true });
            drag = { id: event.pointerId, y: event.clientY, height: el.offsetHeight };
            if (grip.setPointerCapture) grip.setPointerCapture(event.pointerId);
            root.classList.add('is-resizing-panel');
        });
        bag.listen(grip, 'pointermove', event => { if (drag && drag.id === event.pointerId) resize(drag.height + drag.y - event.clientY); });
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(name => bag.listen(grip, name, finish));
        bag.listen(grip, 'keydown', event => {
            if (event.isComposing || !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault(); event.stopPropagation();
            const limit = bounds(), step = event.shiftKey ? 48 : 16;
            resize(event.key === 'Home' ? limit.min : event.key === 'End' ? limit.max : el.offsetHeight + (event.key === 'ArrowUp' ? step : -step));
            if (opts.save) opts.save(height);
        });

        const frame = core.frame(layout);
        if (typeof ResizeObserver === 'function') {
            const sizes = new ResizeObserver(() => frame.request());
            [root, el].forEach(node => sizes.observe(node));
            bag.add(() => sizes.disconnect());
        }
        bag.add(ed.bus.on('run', render));
        bag.add(ed.bus.on('last-run', render));
        bag.add(ed.bus.on('model', () => { if (shown) render(); }));
        // A card chosen on the canvas chooses its row.
        bag.add(ed.bus.on('selection', selection => {
            if (!shown || selection.size !== 1) return;
            const id = selection.values().next().value;
            if (id !== current) select(id, false);
        }));
        // The canvas keeps this step in view when the panel takes room (easydrag-canvas.js, ensureSelected).
        ed.focusStep = () => (isOpen() ? current : null);
        ed.results = {
            isOpen,
            close: shut,
            // held: the person moved the canvas since the panel opened, so it stays where they put it.
            held: () => hand() !== handAtOpen
        };
        render();

        return {
            el,
            dispose() {
                frame.cancel(); view.dispose(); bag.dispose(); el.remove();
                ed.focusStep = null; ed.results = null;
                root.style.setProperty?.('--ed-results-used', '0px');
            }
        };
    }

    ED.results = { create, appTarget, timeline };
})();
