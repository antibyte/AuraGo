// EasyDrag run drawer: the list of a flow's runs (filter, search, paging, compare; a running row opens its
// run, and the header's Stop stops it there) and the read-only run view of a stored run, which parks a live run until the view ends.
// One of the four run parts that create() in easydrag-runs.js installs on its run core; it loads
// before easydrag-runs.js.
(function () {
    'use strict';

    const ED = window.EasyDrag = window.EasyDrag || {};

    // installDrawer installs the drawer part on the run core rc and returns its functions, which
    // create() puts on rc. Shared state is read and written as rc.<name>; functions of the other
    // parts are called through rc when they run, after every part is installed.
    function installDrawer(rc) {
        const { ed, core, t, esc, isFinal, isActive } = rc;
        const closeStream = (...args) => rc.closeStream(...args);
        const runData = (...args) => rc.runData(...args);
        const setRun = (...args) => rc.setRun(...args);
        const attach = (...args) => rc.attach(...args);
        const watchParked = (...args) => rc.watchParked(...args);

        function triggerLabel(r) {
            const n = ed.model.node(r.trigger_node);
            return n ? (n.label || (ed.model.info(n.type) || {}).label || n.type) : t('easydrag.ui.trigger_removed');
        }

        // A row is the trigger's tile, its name, and under it how the run went and when.
        function runRow(r) {
            const node = ed.model.node(r.trigger_node);
            const info = node && ed.model.info(node.type);
            const row = '<button type="button" class="ed-run-row ed-list-row" data-ed-run="' + esc(r.id) + '">' +
                '<span class="ed-tile is-trigger"' + (info ? ' data-cat="' + esc(core.catOf(info)) + '"' : '') + '>' + core.icon(info ? info.icon : 'bolt') + '</span>' +
                '<span class="ed-run-main"><span class="ed-run-name">' + esc(triggerLabel(r)) + '</span>' +
                '<span class="ed-run-meta">' + ED.status.label(t, ED.durable.value(r), ED.durable.label(t, r)) +
                '<span class="ed-muted" title="' + esc(core.fmt.dateTime(r.started_at)) + '"> · ' + esc(ED.format.date(r.started_at, 'short')) + '</span></span></span>' +
                '<span class="ed-run-side"><span class="ed-chip' + (r.mode === 'test' ? ' ed-chip--muted' : '') + '">' + (r.durable ? core.icon('repeat') + '<span class="ed-sr-only">' + esc(t('easydrag.ui.durable_title')) + ' · </span>' : '') + esc(r.mode === 'test' ? t('easydrag.ui.run_mode_test') : t('easydrag.ui.run_mode_live')) + '</span>' +
                (r.duration_ms ? '<span class="ed-run-time ed-muted">' + esc(core.fmt.duration(r.duration_ms)) + '</span>' : '') + '</span></button>';
            // A run that has not ended opens like any other: the header's Stop stops it in the review, also on a read-only desktop.
            return row;
        }

        // markShown names the row of the stored run that the canvas shows.
        function markShown() {
            if (!rc.drawer) return;
            const shown = ed.runView ? String(ed.runView.run.id) : null;
            rc.drawer.querySelectorAll('[data-ed-run]').forEach(row => {
                if (row.dataset.edRun === shown) row.setAttribute('aria-current', 'true'); else row.removeAttribute('aria-current');
            });
        }

        function matchingRuns() {
            return Array.from(rc.listedRuns.values()).filter(r => !rc.runsQuery || [r.id, r.status, ED.durable.label(t, r), triggerLabel(r), core.fmt.dateTime(r.started_at), ED.format.date(r.started_at, 'short'), r.revision].join(' ').toLocaleLowerCase().includes(rc.runsQuery));
        }

        function drawRuns() {
            if (!rc.drawer) return;
            const list = rc.drawer.querySelector('.ed-runs-list');
            const rows = matchingRuns();
            list.innerHTML = rows.length ? rows.map(runRow).join('') : '<p class="ed-hint">' + esc(t('easydrag.ui.runs_empty')) + '</p>';
            markShown();
            const more = rc.drawer.querySelector('[data-ed-runs-more]');
            more.hidden = !rc.runsMore;
            more.disabled = rc.runsLoading;
            const compare = rc.drawer.querySelector('[data-ed-runs-compare]');
            if (compare) compare.disabled = !ED.compare || rows.filter(r => isFinal(r.status)).length < 2;
        }

        // loadRuns fills the drawer; only the answer to the latest request (filter) is shown. A
        // refresh keeps the rows until its answer. Focus in the list stays in the drawer: on the
        // same run's row while it is listed.
        async function loadRuns(refresh, append) {
            if (!rc.drawer) return;
            // Keep an inspected history prefix stable; explicit Refresh starts a new list.
            if (refresh && rc.runsOffset > 50) return;
            if (append && (rc.runsLoading || !rc.runsMore)) return;
            const mine = ++rc.runsSeq;
            const list = rc.drawer.querySelector('.ed-runs-list');
            const params = { limit: 50, offset: append ? rc.runsOffset : undefined };
            if (rc.drawerFilter === 'errors') params.status = 'error';
            if (rc.drawerFilter === 'tests') params.mode = 'test';
            if (rc.drawerFilter === 'live') params.mode = 'live';
            rc.runsLoading = true;
            rc.drawer.querySelector('[data-ed-runs-more]').disabled = true;
            rc.drawer.querySelector('[data-ed-runs-error]').hidden = true;
            if (!refresh && !append) list.innerHTML = '<p class="ed-hint">' + esc(t('easydrag.ui.loading')) + '</p>';
            try {
                const response = await ed.api.runs(ed.flow.id, params);
                const runs = response.runs || [];
                if (mine !== rc.runsSeq || !rc.drawer) return;
                if (!append) rc.listedRuns = new Map();
                runs.forEach(r => { if (!append || !rc.listedRuns.has(r.id)) rc.listedRuns.set(r.id, r); });
                rc.runsOffset = Number.isInteger(response.next_offset) ? response.next_offset : (params.offset || 0) + runs.length;
                rc.runsMore = typeof response.has_more === 'boolean' ? response.has_more : runs.length === 50;
            } catch (err) {
                if (mine !== rc.runsSeq || !rc.drawer) return;
                if (!append && !refresh) { rc.listedRuns = new Map(); rc.runsOffset = 0; rc.runsMore = false; }
                const error = rc.drawer.querySelector('[data-ed-runs-error]');
                error.textContent = core.errorText(t, err); error.hidden = false;
            }
            if (mine !== rc.runsSeq || !rc.drawer) return;
            rc.runsLoading = false;
            const active = document.activeElement;
            const inList = !!(active && list.contains(active));
            const focusRun = inList ? (active.dataset.edRun || '') : null;
            drawRuns();
            if (focusRun === null) return;
            // The run's row when it is still listed, else the filter.
            const target = Array.from(list.querySelectorAll('[data-ed-run]')).find(b => b.dataset.edRun === focusRun) || rc.drawer.querySelector('[data-ed-runs-filter][aria-checked="true"]');
            if (target) target.focus();
        }

        // The drawer takes focus when it opens and gives it back to its opener when it closes.
        function toggleDrawer(force) {
            const open = force === undefined ? !rc.drawer : force;
            if (!open) {
                if (!rc.drawer) return;
                const hadFocus = rc.drawer.contains(document.activeElement);
                rc.drawer.remove();
                rc.drawer = null;
                ++rc.runsSeq; rc.runsLoading = false; rc.runsOffset = 0;
                ed.root.classList.remove('has-drawer');
                if (hadFocus && rc.drawerOpener && typeof rc.drawerOpener.focus === 'function') rc.drawerOpener.focus();
                rc.drawerOpener = null;
                return;
            }
            if (rc.drawer) return;
            rc.drawerOpener = document.activeElement;
            rc.drawer = core.el('<aside class="ed-drawer" aria-label="' + esc(t('easydrag.ui.runs_title')) + '"><header class="ed-drawer-head"><h3>' + esc(t('easydrag.ui.runs_title')) + '</h3>' +
                '<span class="ed-drawer-tools"><button type="button" class="ed-icon-btn" data-ed-runs-compare title="' + esc(t('easydrag.ui.compare_runs')) + '" aria-label="' + esc(t('easydrag.ui.compare_runs')) + '" disabled>' + core.icon('compare') + '</button><button type="button" class="ed-icon-btn" data-ed-runs-refresh title="' + esc(t('easydrag.ui.runs_refresh')) + '" aria-label="' + esc(t('easydrag.ui.runs_refresh')) + '">' + core.icon('refresh') + '</button><button type="button" class="ed-icon-btn" data-ed-drawer-close aria-label="' + esc(t('easydrag.ui.close')) + '">' + core.icon('x') + '</button></span></header>' +
                '<div class="ed-seg ed-seg--small" role="radiogroup" aria-label="' + esc(t('easydrag.ui.runs_filter_label')) + '">' + ['all', 'errors', 'tests', 'live'].map(f => '<button type="button" role="radio" aria-checked="' + (f === rc.drawerFilter) + '" data-ed-runs-filter="' + f + '">' + esc(t('easydrag.ui.runs_filter_' + f)) + '</button>').join('') + '</div>' +
                '<div class="ed-search">' + core.icon('search') + '<input type="search" data-ed-runs-search aria-label="' + esc(t('easydrag.ui.runs_search')) + '" placeholder="' + esc(t('easydrag.ui.runs_search')) + '"></div>' +
                '<p class="ed-error" data-ed-runs-error role="alert" hidden></p><div class="ed-runs-list"></div><button type="button" class="ed-btn ed-runs-pager" data-ed-runs-more hidden>' + esc(t('easydrag.ui.runs_load_more')) + '</button></aside>');
            (ed.root.querySelector('.ed-body') || ed.root).appendChild(rc.drawer);
            ed.root.classList.add('has-drawer');
            rc.drawer.addEventListener('click', (event) => {
                if (event.target.closest('[data-ed-drawer-close]')) { toggleDrawer(false); return; }
                if (event.target.closest('[data-ed-runs-more]')) { loadRuns(false, true); return; }
                if (event.target.closest('[data-ed-runs-refresh]')) { loadRuns(false); return; }
                if (event.target.closest('[data-ed-runs-compare]')) { if (ED.compare) ED.compare.open(ed, matchingRuns()); return; }
                const f = event.target.closest('[data-ed-runs-filter]');
                if (f) {
                    rc.drawerFilter = f.dataset.edRunsFilter;
                    rc.drawer.querySelectorAll('[data-ed-runs-filter]').forEach(b => b.setAttribute('aria-checked', String(b === f)));
                    loadRuns();
                    return;
                }
                const row = event.target.closest('[data-ed-run]');
                if (row) openRunView(row.dataset.edRun);
            });
            rc.drawer.querySelector('[data-ed-runs-search]').value = rc.runsQuery;
            rc.drawer.querySelector('[data-ed-runs-search]').addEventListener('input', event => { rc.runsQuery = event.target.value.trim().toLocaleLowerCase(); drawRuns(); });
            loadRuns();
            const first = rc.drawer.querySelector('[data-ed-runs-filter][aria-checked="true"]') || rc.drawer.querySelector('button');
            if (first) first.focus();
        }

        // Ignore duplicate opens and retain only the latest requested view.
        async function openRunView(runId, gateId) {
            if (rc.disposed || rc.viewing === runId) return;
            if (ed.runView && ed.runView.run.id !== runId && ED.approvals) ED.approvals.closeRunReview(ed);
            rc.viewing = runId;
            const mine = ++rc.viewSeq;
            try {
                const detail = await ed.api.run(runId, true);
                if (rc.disposed || mine !== rc.viewSeq) return;
                if (detail.run && detail.run.error_code === 'FLOW_START_FAILED') {
                    // A run that never started has no flow version to show (S0c review A); say why it failed.
                    ed.ctx.notify({ title: t('easydrag.ui.runs_title'), message: core.stepErrorText(t, detail.run), type: 'error' });
                    return;
                }
                if (!detail.doc) {
                    ED.childHistory.missing(ed, detail);
                    return;
                }
                ed.enterRunView(detail);
                if (gateId && ED.approvals && ed.runView && ed.runView.run.id === runId)
                    ED.approvals.openRunReview(ed, gateId, { runId, flowId: ed.flow.id, revision: ed.runView.run.revision });
            } catch (err) {
                if (!rc.disposed && mine === rc.viewSeq) ed.ctx.notify({ title: t('easydrag.ui.runs_title'), message: core.errorText(t, err), type: 'error' });
            } finally {
                if (rc.viewing === runId) rc.viewing = null;
            }
        }

        function stepsFrom(steps, record, durableStatus, statusError) {
            const map = new Map();
            (steps || []).forEach(s => map.set(s.node_id, s));
            const observed = ED.durable ? ED.durable.status(record, durableStatus) : null;
            return { id: record.id, status: record.status, mode: record.mode, steps: map, changes: [], record, durableStatus: observed, durableKnown: !!observed, durableStatusError: statusError === 'storage_unavailable', durableUnknown: statusError === 'storage_unavailable', durableStopping: rc.durableStopping.has(record.id) };
        }

        // Keep an active run parked until clearRun restores its stream.
        function applyRunView(detail) {
            if (ed.run && !ed.run.view && !isFinal(ed.run.status) && !ed.run.stale) { rc.parked = { id: ed.run.id, mode: ed.run.mode, onlyNode: ed.run.onlyNode, record: ed.run.record }; watchParked(); }
            closeStream();
            const shown = stepsFrom(detail.steps, detail.run, detail.durable_status, detail.durable_status_error);
            shown.view = true;
            shown.finished = true;
            if (ed.runView) {
                ed.runView.data = runData(detail.run, detail.steps || []);
                // A run a stop step ended shows "stopped" (S0c A2, W1a A); renderBanner reads it for the status word and the tooltip.
                const stopped = ED.testing && ED.testing.stoppedBy(detail, ed.model);
                ed.runView.stopped = stopped ? { label: stopped.label } : null;
            }
            setRun(shown);
        }

        function clearRun() {
            closeStream();
            const back = rc.parked;
            rc.parked = null;
            clearTimeout(rc.parkTimer);
            if (back && !rc.disposed) { attach(back.id, { mode: back.mode, onlyNode: back.onlyNode }); return; }
            setRun(null);
        }

        return { triggerLabel, runRow, matchingRuns, drawRuns, markShown, loadRuns, toggleDrawer, openRunView, stepsFrom, applyRunView, clearRun };
    }

    (ED.runParts = ED.runParts || {}).drawer = installDrawer;
})();
