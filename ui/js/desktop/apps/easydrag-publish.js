// EasyDrag publishing: live hints (publish-rule validation of the draft), issues panel,
// publish dialog (problems, effects, untrusted data, change summary) and the active switch.
(function () {
    'use strict';

    const ED = window.EasyDrag = window.EasyDrag || {};
    const EFFECT_ICONS = { sends_message: 'brand-telegram', writes_files: 'file-pencil', controls_devices: 'home', runs_code: 'api', deletes: 'trash', system_change: 'settings' };

    function create(ed) {
        const core = ED.core;
        const { t, esc } = ed;
        const bag = core.bag();
        let popover = null;
        let opener = null;
        let seq = 0;
        let dialogBusy = false;
        const noteViews = new Set();

        // refreshIssues checks the draft (ed.draftModel), never a stored run's document: while the
        // run view shows one it waits, and leaving the run view checks again (exitRunView). An
        // answer that arrives in the run view is dropped too: its markers would land on the run.
        const refreshIssues = core.debounce(async () => {
            if (ed.runView) return;
            const mine = ++seq;
            try {
                const res = await ed.api.validate((ed.draftModel || ed.model).toJSON(), 'publish');
                if (mine !== seq || ed.runView) return;
                ed.issues = res.issues || [];
                ed.bus.emit('issues', ed.issues);
            } catch (err) { /* hints are best effort */ }
        }, 700);

        function nodeLabel(id) {
            const n = ed.model.node(id);
            return n ? (n.label || (ed.model.info(n.type) || {}).label || n.type) : '';
        }

        // stepTile is the tile of a step's row; without a step it is the flow's own, neutral one.
        function stepTile(node) {
            const info = node && ed.model.info(node.type);
            return '<span class="ed-tile' + (info && info.trigger ? ' is-trigger' : '') + '"' + (info ? ' data-cat="' + esc(core.catOf(info)) + '"' : '') + '>' + core.icon(info ? info.icon : 'settings') + '</span>';
        }

        function issuesMarkup(list) {
            const sorted = list.slice().sort((a, b) => (a.severity === 'error' ? 0 : 1) - (b.severity === 'error' ? 0 : 1));
            return '<ul class="ed-issues">' + sorted.map((is, i) =>
                '<li><button type="button" class="ed-issue ed-issue--' + esc(is.severity) + ' ed-list-row" data-ed-issue="' + i + '">' + stepTile(is.node_id ? ed.model.node(is.node_id) : null) +
                '<span class="ed-issue-text">' + (is.node_id ? '<strong>' + esc(nodeLabel(is.node_id)) + '</strong> ' : '') + '<span>' + esc(core.issueText(t, is)) + '</span></span>' +
                '<span class="ed-issue-sev">' + core.icon(is.severity === 'error' ? 'alert' : 'info') + '</span></button></li>').join('') + '</ul>';
        }

        function focusIssue(is) {
            if (!is || !is.node_id) return;
            ed.bus.emit('focus-node', is.node_id);
            // A data name problem names no parameter: its field is the data name in the step's settings.
            const param = /^NODE_KEY_/.test(is.code || '') ? 'settings:key' : is.param ? is.param.split(/[.[]/)[0] : undefined;
            ed.bus.emit('open-detail', { nodeId: is.node_id, param });
        }

        // openIssues shows the issues popover at anchor. Escape closes it and gives focus back to
        // the anchor; a press outside closes it.
        function openIssues(anchor) {
            // The run view's model is a stored run. Its issues belong to the draft, so the list stays shut.
            if (ed.runView) return;
            closeIssues();
            opener = anchor;
            const list = ed.issues || [];
            popover = core.el('<div class="ed-popover ed-issues-popover" role="dialog" aria-label="' + esc(t('easydrag.ui.issues_title')) + '"><header><h3>' + esc(t('easydrag.ui.issues_title')) + '</h3></header>' +
                (list.length ? issuesMarkup(list) : '<p class="ed-hint">' + esc(t('easydrag.ui.issues_none')) + '</p>') + '</div>');
            ed.root.appendChild(popover);
            const host = ed.root.getBoundingClientRect();
            const rect = anchor.getBoundingClientRect();
            popover.style.right = Math.max(8, host.right - rect.right) + 'px';
            popover.style.bottom = Math.max(8, host.bottom - rect.top + 8) + 'px';
            const sorted = list.slice().sort((a, b) => (a.severity === 'error' ? 0 : 1) - (b.severity === 'error' ? 0 : 1));
            popover.addEventListener('click', (event) => {
                const b = event.target.closest('[data-ed-issue]');
                if (!b) return;
                closeIssues();
                focusIssue(sorted[Number(b.dataset.edIssue)]);
            });
            popover.addEventListener('keydown', (event) => {
                if (event.key !== 'Escape') return;
                event.preventDefault();
                event.stopPropagation();
                closeIssues(true);
            });
            const first = popover.querySelector('button');
            if (first) first.focus();
            const mine = popover;
            setTimeout(() => { if (popover === mine) document.addEventListener('pointerdown', outside, true); }, 0);
        }

        function outside(event) { if (popover && !popover.contains(event.target)) closeIssues(); }

        // closeIssues removes the popover; restore gives focus back to its anchor.
        function closeIssues(restore) {
            document.removeEventListener('pointerdown', outside, true);
            if (popover) { popover.remove(); popover = null; }
            if (restore && opener && typeof opener.focus === 'function') opener.focus();
            opener = null;
        }

        // partialText explains a partial publish: the revision is live, but Mission Control or
        // the timers were not updated. An unknown code shows the server's text.
        function partialText(code, serverText) {
            if (code === 'FLOW_MISSION_MISSING') return t('easydrag.ui.error_flow_mission_missing');
            if (!code || code === 'FLOW_PUBLISH_INCOMPLETE') return t('easydrag.ui.error_flow_publish_incomplete');
            return core.tr(t, 'easydrag.ui.error_' + String(code).toLowerCase(), serverText || t('easydrag.ui.error_flow_publish_incomplete'));
        }

        function diffText(diff) {
            if (!diff || diff.first_publish) return t('easydrag.ui.diff_first');
            const parts = [];
            if (diff.added_nodes) parts.push(t('easydrag.ui.diff_added', { count: diff.added_nodes }));
            if (diff.changed_nodes) parts.push(t('easydrag.ui.diff_changed', { count: diff.changed_nodes }));
            if (diff.removed_nodes) parts.push(t('easydrag.ui.diff_removed', { count: diff.removed_nodes }));
            if (diff.changed_edges) parts.push(t('easydrag.ui.diff_edges', { count: diff.changed_edges }));
            return parts.length ? parts.join(' · ') : t('easydrag.ui.diff_none');
        }

        // The server marks a value it does not send with these words.
        const MARKERS = { '[not set]': 'easydrag.ui.value_none', '[null]': 'easydrag.ui.value_none', '[value omitted]': 'easydrag.ui.value_hidden', '[redacted]': 'easydrag.ui.value_hidden' };
        const FIELD_NAMES = {
            label: 'easydrag.ui.publish_field_name', key: 'easydrag.ui.settings_key', type: 'easydrag.ui.publish_field_type', type_version: 'easydrag.ui.publish_field_type',
            settings: 'easydrag.ui.detail_settings', parent: 'easydrag.ui.rail_groups', name: 'easydrag.ui.flow_name', description: 'easydrag.ui.flow_description', kind: 'easydrag.ui.flow_settings'
        };

        function findNode(id) { return ed.model.node(id) || ((ed.flow.live || {}).nodes || []).find(n => n.id === id) || null; }

        // endText names one end of a connection: the step, and the output when it has more than one.
        function endText(ref, out) {
            const node = findNode(ref && ref.node);
            const name = node ? nodeLabel(node.id) || node.label || node.type : t('easydrag.ui.value_none');
            return out && node && ref.port && ref.port !== 'out' && ED.canvas && ED.canvas.portLabel ? name + ' (' + ED.canvas.portLabel(t, node, ref.port) + ')' : name;
        }

        const ON_ERROR = { stop: 'easydrag.ui.on_error_stop', continue: 'easydrag.ui.on_error_continue', port: 'easydrag.ui.on_error_port' };

        // settingsLines reads a step's settings as sentences; the other side says which ones changed.
        function settingsLines(value, other) {
            const read = s => {
                const v = s && typeof s === 'object' ? s : {}, retry = v.retry || {};
                return {
                    settings_disabled: t(v.disabled ? 'easydrag.ui.bool_true' : 'easydrag.ui.bool_false'),
                    settings_on_error: t(ON_ERROR[v.on_error] || ON_ERROR.stop),
                    settings_retries: String(retry.count || 0),
                    settings_retry_delay: String(retry.delay_seconds || 0),
                    settings_timeout: v.timeout_seconds ? String(v.timeout_seconds) : t('easydrag.ui.settings_default'),
                    detail_note: v.notes || t('easydrag.ui.value_none')
                };
            };
            const mine = read(value), theirs = read(other);
            return Object.keys(mine).filter(name => mine[name] !== theirs[name])
                .map(name => '<p><span class="ed-muted">' + esc(t('easydrag.ui.' + name)) + '</span> ' + esc(mine[name]) + '</p>').join('');
        }

        // changeValue renders one side of a change in words. Structured values stay closed: their
        // keys are the machine's.
        function changeValue(item, side, param) {
            const value = item[side];
            const other = item[side === 'before' ? 'after' : 'before'];
            const words = text => '<p>' + esc(text) + '</p>';
            // one plain value in words: a marker, yes or no, or the option's own label
            const plain = v => {
                if (v === null || v === '') return t('easydrag.ui.value_none');
                if (typeof v === 'boolean') return t(v ? 'easydrag.ui.bool_true' : 'easydrag.ui.bool_false');
                if (typeof v === 'string' && MARKERS[v]) return t(MARKERS[v]);
                const option = ((param && param.options) || []).find(o => String(o.value) === String(v));
                return option ? option.label : String(v);
            };
            if (value === undefined || value === null || value === '') return words(t('easydrag.ui.value_none'));
            if (typeof value === 'string' && MARKERS[value]) return words(t(MARKERS[value]));
            if (item.kind.startsWith('edge_') && Array.isArray(value)) return words(endText(value[0], true) + ' → ' + endText(value[1]));
            if (item.field === 'settings' && item.kind === 'node_changed') return settingsLines(value, other) || words(t('easydrag.ui.value_none'));
            if (item.field === 'type') return words((ed.model.info(value) || {}).label || value);
            if (Array.isArray(value) && value.every(v => v === null || typeof v !== 'object')) return words(value.length ? value.map(plain).join(', ') : t('easydrag.ui.value_none'));
            if (typeof value !== 'object') {
                // free text keeps its lines; a choice, a number or yes/no is a word
                return typeof value === 'string' && plain(value) === value ? '<pre>' + esc(value) + '</pre>' : words(plain(value));
            }
            return ED.kit.disclosureMarkup({ title: t('easydrag.ui.publish_value_raw'), body: '<pre>' + esc(JSON.stringify(value, null, 2)) + '</pre>' });
        }

        function diffMarkup(diff) {
            if (!diff || !Array.isArray(diff.details) || !diff.details.length) return '';
            const side = (item, which, title, param) => '<div><strong>' + esc(title) + '</strong>' + changeValue(item, which, param) + '</div>';
            return '<section class="ed-publish-changes"><h3 class="ed-section-title">' + esc(t('easydrag.ui.publish_changes')) + '</h3>' + diff.details.slice(0, 500).map(item => {
                const how = item.kind.endsWith('_added') ? 'added' : item.kind.endsWith('_removed') ? 'removed' : 'changed';
                const edge = item.kind.startsWith('edge_');
                const node = item.node_id ? findNode(item.node_id) : null;
                const info = node && ed.model.info(node.type);
                const param = info && (info.params || []).find(p => item.field === 'params.' + p.name || item.field === p.name);
                const name = edge ? t('easydrag.ui.publish_connection') : item.label || (node && node.label) || (info && info.label) || item.node_key || '';
                const field = param ? param.label || param.name : FIELD_NAMES[item.field] ? t(FIELD_NAMES[item.field]) : String(item.field || '').replace(/^params\./, '');
                const title = [name, field].filter(Boolean).join(' · ') || t('easydrag.ui.flow_settings');
                // An added or removed step needs no values; groups, versions and flow settings have no words for theirs.
                let values = '';
                if (edge) values = changeValue(item, how === 'added' ? 'after' : 'before');
                else if (how === 'changed' && !['parent', 'type_version', 'kind'].includes(item.field) && !(item.kind === 'flow_changed' && item.field === 'settings')) {
                    values = '<div class="ed-publish-values">' + side(item, 'before', t('easydrag.ui.publish_change_before'), param) + side(item, 'after', t('easydrag.ui.publish_change_after'), param) + '</div>';
                }
                return '<article class="ed-publish-change" data-ed-change="' + how + '"><h4>' + (edge ? '<span class="ed-tile">' + core.icon('link') + '</span>' : stepTile(node)) +
                    '<span class="ed-change-title">' + esc(title) + '</span><span class="ed-change-kind">' + esc(t('easydrag.ui.publish_change_' + how)) + '</span></h4>' + values + '</article>';
            }).join('') + (diff.details_truncated ? '<p class="ed-hint">…</p>' : '') + '</section>';
        }

        // settleFocus: a publish makes the header hide Publish while the dialog is open, so the modal gives the focus back to a hidden
        // button. Then Test (else the canvas) takes it, unless the focus is already on a visible control of the editor.
        function settleFocus() {
            const root = ed.root;
            if (!root || root.isConnected === false || typeof root.querySelector !== 'function') return;
            const button = root.querySelector('[data-ed-cmd="publish"]');
            if (!button || !button.hidden) return;
            const active = document.activeElement;
            if (active && active !== document.body && root.contains(active) && !(typeof active.closest === 'function' && active.closest('.ed-modal-backdrop')) && !active.hidden && typeof active.getClientRects === 'function' && active.getClientRects().length) return;
            const target = [root.querySelector('[data-ed-cmd="test"]'), root.querySelector('[data-ed-canvas], .ed-canvas')]
                .find(node => node && !node.hidden && typeof node.getClientRects === 'function' && node.getClientRects().length);
            if (target && typeof target.focus === 'function') target.focus();
        }

        // openDialog opens the publish dialog once: clicks while it loads or is open do nothing.
        async function openDialog() {
            if (ed.readonly || ed.runView || dialogBusy) return undefined;
            dialogBusy = true;
            let dialog;
            try {
                dialog = await showDialog();
            } finally {
                if (!dialog) dialogBusy = false;
            }
            if (dialog) dialog.done.then(() => { dialogBusy = false; settleFocus(); });
            return dialog;
        }

        async function showDialog() {
            if (ed.flushPendingEdits && ed.flushPendingEdits() === false) return;
            if (ed.saver && !(await ed.saver.flush())) {
                ed.ctx.notify({ title: t('easydrag.ui.publish'), message: t('easydrag.ui.publish_unsaved'), type: 'error' });
                return;
            }
            const reviewedModelVersion = ed.model.version;
            const reviewedRevision = ed.saver ? ed.saver.revision : ed.flow.draft_revision;
            let preview;
            try { preview = await ed.api.preview(ed.flow.id); } catch (err) {
                ed.ctx.notify({ title: t('easydrag.ui.publish'), message: core.errorText(t, err), type: 'error' });
                return;
            }
            if (ed.readonly || ed.runView || ed.root.isConnected === false) return;
            // An edit made while the server checked: the draft as it is now is saved and checked again.
            if (ed.model.version !== reviewedModelVersion || (ed.saver ? ed.saver.revision : ed.flow.draft_revision) !== reviewedRevision) return showDialog();
            if ((ed.isBlock || Number.isInteger(preview.draft_revision)) && preview.draft_revision !== reviewedRevision) {
                ed.ctx.notify({ title: t('easydrag.ui.publish'), message: t('easydrag.ui.error_flow_revision_conflict'), type: 'error' });
                return;
            }
            ed.issues = preview.issues || [];
            ed.bus.emit('issues', ed.issues);
            const errors = ed.issues.filter(is => is.severity === 'error');
            const untrusted = ed.issues.filter(is => is.code === 'UNTRUSTED_DATA_TO_SINK');
            const warnings = ed.issues.filter(is => is.severity !== 'error' && is.code !== 'UNTRUSTED_DATA_TO_SINK');
            const enabled = !!ed.flowEnabled;
            let body = '';
            // After a partial publish the dialog says why publishing the same revision again helps
            // (or, for a missing Mission Control entry, what to do instead).
            if (ed.publishIncomplete) {
                body += '<div class="ed-callout ed-callout--warn">' + core.icon('alert') + '<div><strong>' + esc(t('easydrag.ui.publish_partial')) + '</strong><p>' +
                    esc(partialText(ed.publishIncomplete)) + '</p></div></div>';
            }
            if (errors.length) {
                body += '<div class="ed-callout ed-callout--error">' + core.icon('alert') + '<div><strong>' + esc(ED.format.plural(t, 'easydrag.ui.publish_blocked', errors.length)) + '</strong>' + issuesMarkup(errors) + '</div></div>';
            } else {
                body += '<p class="ed-publish-lead">' + esc(t(ed.isBlock ? 'easydrag.ui.block_publish_hint' : 'easydrag.ui.publish_lead')) + '</p>';
            }
            if (ed.isBlock) body += ED.blocks.contractMarkup(ed, preview.contract);
            const fx = preview.effects || [];
            if (fx.length) {
                body += '<h4 class="ed-section-title">' + esc(t('easydrag.ui.publish_effects')) + '</h4><ul class="ed-effects">' + fx.map(e =>
                    '<li>' + core.icon(EFFECT_ICONS[e.effect] || 'bolt') + '<span class="ed-effect-name">' + esc(core.tr(t, 'easydrag.ui.effect_' + e.effect, e.effect)) + '</span><span class="ed-effect-steps">' +
                    (e.node_ids || []).map(id => ed.model.node(id)).filter(Boolean).map(n => ED.kit.stepChip(ed.model.info(n.type), nodeLabel(n.id))).join('') + '</span></li>').join('') + '</ul>';
            }
            if (untrusted.length) {
                body += '<div class="ed-callout ed-callout--warn">' + core.icon('alert') + '<div><strong>' + esc(t('easydrag.ui.publish_untrusted')) + '</strong>' + issuesMarkup(untrusted) + '</div></div>';
            }
            if (warnings.length) body += ED.kit.disclosureMarkup({ title: t('easydrag.ui.publish_warnings', { count: warnings.length }), body: issuesMarkup(warnings) });
            body += '<p class="ed-diff">' + core.icon('history') + '<span>' + esc(diffText(preview.diff)) + '</span></p>';
            body += diffMarkup(preview.diff);
            const evidence = ed.testEvidence;
            const exactTest = evidence && Number.isInteger(preview.draft_revision) && Number(evidence.revision) === preview.draft_revision && !(ed.saver && ed.saver.isDirty());
            body += '<section class="ed-publish-evidence"><h4>' + esc(t('easydrag.ui.publish_tested_revision')) + '</h4><p>' + (exactTest ? esc((evidence.mode === 'simulation' ? t('easydrag.ui.simulation_title') : t('easydrag.ui.real_test')) + ' · ') + ED.status.label(t, ED.status.of(evidence.status, 'run')) : esc(t('easydrag.ui.publish_not_tested'))) + '</p></section>';
            if (!ed.isBlock && !enabled && !errors.length) body += '<label class="ed-check"><input type="checkbox" data-ed-activate' + (ed.flow.live ? '' : ' checked') + '> ' + esc(t('easydrag.ui.publish_activate')) + '</label>';
            const note = !errors.length && ED.metadata ? ED.metadata.publicationNote(ed, preview) : null;
            if (note) body += '<div data-ed-publication-note></div>';
            const dialog = core.modal(ed.root, {
                title: t('easydrag.ui.publish_title'), closeLabel: t('easydrag.ui.close'), className: 'ed-modal--publish', body,
                actions: errors.length
                    ? [{ id: 'close-dialog', label: t('easydrag.ui.close') }]
                    : [{ id: 'cancel', label: t('easydrag.ui.cancel') }, { id: 'publish', label: t('easydrag.ui.publish'), primary: true, icon: 'rocket' }],
                onAction: async (action, d) => {
                    if (action !== 'publish') return true;
                    if (ed.readonly || ed.runView || ed.root.isConnected === false || ed.model.version !== reviewedModelVersion || (ed.saver && (ed.saver.revision !== reviewedRevision || ed.saver.isDirty()))) {
                        ed.ctx.notify({ title: t('easydrag.ui.publish'), message: t('easydrag.ui.publish_unsaved'), type: 'error' });
                        return false;
                    }
                    if (note && !note.flush()) return false;
                    const activate = d.body.querySelector('[data-ed-activate]');
                    return publish(!!(activate && activate.checked), reviewedRevision, note ? note.value() : undefined);
                }
            });
            if (note) { noteViews.add(note); dialog.body.querySelector('[data-ed-publication-note]').appendChild(note.el); dialog.done.then(() => { noteViews.delete(note); note.dispose(); }); }
            dialog.el.addEventListener('click', (event) => {
                const b = event.target.closest('[data-ed-issue]');
                if (!b) return;
                const list = b.closest('.ed-callout--error') ? errors : b.closest('.ed-callout--warn') ? untrusted : warnings;
                const sorted = list.slice().sort((a, c) => (a.severity === 'error' ? 0 : 1) - (c.severity === 'error' ? 0 : 1));
                dialog.close(null);
                focusIssue(sorted[Number(b.dataset.edIssue)]);
            });
            return dialog;
        }

        // publish makes the saved draft live. A partial answer (200 with partial: true) is live too,
        // but Mission Control or the timers were not updated: ed.publishIncomplete keeps its code
        // until a full publish, so the editor keeps offering Publish, and "activate now" waits.
        async function publish(activate, revision, note) {
            try {
                const res = await ed.api.publish(ed.flow.id, revision === undefined ? (ed.saver ? ed.saver.revision : ed.flow.draft_revision) : revision, note);
                ed.flow = res.flow;
                if (res.partial) {
                    ed.publishIncomplete = res.code || 'FLOW_PUBLISH_INCOMPLETE';
                    ed.bus.emit('published', ed.flow);
                    ed.ctx.notify({ title: t('easydrag.ui.publish_partial'), message: partialText(res.code, res.error), type: 'warning' });
                    return true;
                }
                ed.publishIncomplete = '';
                if (activate) await setActive(true, true);
                ed.bus.emit('published', ed.flow);
                core.say(ed, t('easydrag.ui.publish_done', { name: ed.model.doc.name }));
                return true;
            } catch (err) {
                if (core.errorCode(err) === 'FLOW_INVALID') {
                    ed.issues = (err.body && err.body.issues) || [];
                    ed.bus.emit('issues', ed.issues);
                }
                ed.ctx.notify({ title: t('easydrag.ui.publish'), message: core.errorText(t, err), type: 'error' });
                return false;
            }
        }

        async function setActive(on, quiet) {
            if (ed.isBlock) return false;
            try {
                await ed.api.setEnabled(ed.flow.id, on);
                ed.flowEnabled = on;
                ed.bus.emit('enabled', on);
                if (!quiet) core.say(ed, on ? t('easydrag.ui.active_on') : t('easydrag.ui.active_off'));
                return true;
            } catch (err) {
                ed.bus.emit('enabled', ed.flowEnabled);
                if (core.errorCode(err) === 'FLOW_NOT_PUBLISHED') {
                    const ok = await ed.ctx.confirmDialog(t('easydrag.ui.active_needs_publish_title'), t('easydrag.ui.active_needs_publish'));
                    if (ok) openDialog();
                    return false;
                }
                ed.ctx.notify({ title: ed.model.doc.name, message: core.errorText(t, err), type: 'error' });
                return false;
            }
        }

        async function openVersions() {
            if (ed.isBlock) return ED.blocks.versions(ed, { openBlock: ed.openBlock });
            let data;
            try {
                data = await ed.api.versions(ed.flow.id);
            } catch (err) {
                ed.ctx.notify({ title: t('easydrag.ui.versions_title'), message: core.errorText(t, err), type: 'error' });
                return null;
            }
            const versions = (data && data.versions) || [];
            const liveRev = Number(data && data.live_revision) || 0;
            const ro = !!(ed.readonly || ed.runView);
            const markup = () => !versions.length
                ? '<p class="ed-hint">' + esc(t('easydrag.ui.versions_empty')) + '</p>'
                : '<div class="ed-versions-list">' + versions.map(v => {
                    const isLive = Number(v.revision) === liveRev;
                    return '<div class="ed-version-row' + (isLive ? ' is-live' : '') + '">' +
                        '<div class="ed-version-meta"><strong>v' + esc(v.revision) + '</strong>' +
                        (isLive ? ' <span class="ed-chip ed-chip--live">' + esc(t('easydrag.ui.versions_live')) + '</span>' : '') +
                        '<span class="ed-version-date" title="' + esc(core.fmt.dateTime(v.published_at)) + '">' + esc(ED.format.date(v.published_at, 'short')) + '</span>' +
                        '<span class="ed-muted ed-version-size">' + esc(ED.format.plural(t, 'easydrag.ui.group_member_count', Number(v.node_count) || 0) + ' · ' + ED.format.plural(t, 'easydrag.ui.versions_connections', Number(v.edge_count) || 0)) + '</span></div>' +
                        (!ro ? '<button type="button" class="ed-btn ed-btn--small" data-ed-restore-rev="' + esc(v.revision) + '">' +
                            core.icon('history') + '<span>' + esc(t('easydrag.ui.versions_restore')) + '</span></button>' : '') +
                        (ED.metadata ? ED.metadata.noteMarkup(ed, v) : '') +
                        '</div>';
                }).join('') + '</div>';
            const dialog = core.modal(ed.root, {
                title: t('easydrag.ui.versions_title'), closeLabel: t('easydrag.ui.close'), className: 'ed-modal--versions',
                body: markup(),
                actions: [{ id: 'close-dialog', label: t('easydrag.ui.close') }]
            });
            if (ED.metadata) ED.metadata.bindNotes(ed, dialog, versions, () => { dialog.body.innerHTML = markup(); });
            dialog.el.addEventListener('click', async (event) => {
                const b = event.target.closest('[data-ed-restore-rev]');
                if (!b || b.disabled) return;
                const rev = Number(b.dataset.edRestoreRev);
                if (!Number.isInteger(rev) || rev <= 0) return;
                const ok = await ed.ctx.confirmDialog(t('easydrag.ui.versions_title'), t('easydrag.ui.versions_confirm', { revision: rev }));
                if (!ok) return;
                b.disabled = true;
                try {
                    if (ed.flushPendingEdits && ed.flushPendingEdits() === false) { b.disabled = false; return; }
                    // The restore replaces the draft and drops its emergency copy: an invalid, offline
                    // or failed draft that did not save would be lost with it.
                    if (ed.saver && ed.saver.isDirty && ed.saver.isDirty() && !(await ed.saver.flush())) {
                        b.disabled = false;
                        ed.ctx.notify({ title: t('easydrag.ui.versions_title'), message: t('easydrag.ui.versions_unsaved'), type: 'error' });
                        return;
                    }
                    const baseRev = ed.saver ? ed.saver.revision : ed.flow.draft_revision;
                    const res = await ed.api.restoreVersion(ed.flow.id, rev, baseRev);
                    dialog.close('restored');
                    ed.bus.emit('restored', res);
                    core.say(ed, t('easydrag.ui.versions_restored', { revision: rev }));
                } catch (err) {
                    b.disabled = false;
                    ed.ctx.notify({ title: t('easydrag.ui.versions_title'), message: core.errorText(t, err), type: 'error' });
                }
            });
            return dialog;
        }

        // Dispose drops a validation in flight (seq) along with the pending one.
        bag.add(() => { seq++; refreshIssues.cancel(); closeIssues(); noteViews.forEach(note => note.dispose()); noteViews.clear(); });

        return { refreshIssues, openIssues, closeIssues, openDialog, openVersions, publish, setActive, focusIssue, partialText, dispose() { bag.dispose(); } };
    }

    ED.publish = { create };
})();
