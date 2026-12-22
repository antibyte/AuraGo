// EasyDrag step inspector: a non-modal pane on the right of .ed-body (input · parameters ·
// output as tabs so it fits 360px). No backdrop, focus trap, or outside click to close.
(function () {
    'use strict';

    const ED = window.EasyDrag = window.EasyDrag || {};
    function sortedNodes(model) {
        return model.doc.nodes.slice().sort((a, b) => a.position.x - b.position.x || a.position.y - b.position.y);
    }

    const previewText = ED.mapping.previewText;

    // Is the inspector opening because of a key? Read from the event being handled: :focus-visible
    // cannot tell (the canvas focuses its cards by script after a click, which counts as visible).
    function openedByKey() {
        const e = window.event;
        return !!e && (e.type === 'keydown' || (e.type === 'click' && e.detail === 0));
    }

    function open(ed, nodeId, opts) {
        const core = ED.core;
        const { t, esc } = ed;
        // Another step must not open on top of a field the model refused. The typed text stays.
        if (ed.detail && typeof ed.detail.flushPendingEdits === 'function' && ed.detail.flushPendingEdits() === false) return ed.detail;
        close(ed);
        const bag = core.bag();
        let node = ed.model.node(nodeId);
        if (!node) return null;
        let info = ed.model.info(node.type);
        let narrowTab = opts && ['input', 'output'].includes(opts.column) ? opts.column : 'params';
        let sourceId = 'last';
        let form = null;
        const pendingFormEdits = new Set();
        let mapping = null;
        let transformDialog = null;
        let lastField = null;
        // What the columns show: run events re-render the output only for a new step object of
        // this node (step_started and step_finished replace it; output.step()), the input and
        // the form previews only for new run data.
        let shownData = null;
        const el = ED.core.el(ED.inspectorLayout.markup(ed));
        const host = ed.root.querySelector('.ed-body') || ed.root;
        host.appendChild(el);
        const dialog = el.querySelector('.ed-detail');
        const labelInput = el.querySelector('.ed-detail-label');
        const output = ED.output.mount(ed, el.querySelector('[data-col="output"]'));
        const settingsPane = ED.inspectorSettings.create(ed, el, { node: () => node, commitKey: () => commitKey() });
        const frame = ED.inspectorLayout.create(ed, el, {
            node: () => node,
            renderSection: id => { if (id === 'note') renderNote(); else { settingsPane.render(); settingsPane.renderConnections(); } }
        });

        function upstreamList() {
            const ids = ed.model.upstream(node.id);
            return sortedNodes(ed.model).filter(n => ids.has(n.id)).map(n => {
                const i = ed.model.info(n.type);
                return { key: n.key, label: n.label || (i && i.label) || n.type, icon: i ? i.icon : 'tool', cat: core.catOf(i), fields: ed.model.fieldsOf(n), nodeId: n.id };
            });
        }

        // runData is the data the input column offers: in the run view that run's own data
        // (runs.applyRunView), never the editor's last run.
        function runData() { return (ed.runView ? ed.runView.data : ed.lastRunData) || null; }

        function currentStep() { return (ed.run && ed.run.steps && ed.run.steps.get(node.id)) || null; }

        function sources() {
            const list = [];
            const data = runData();
            if (data) list.push({ id: 'last', label: data.label, roots: data.roots });
            list.push({ id: 'schema', label: t('easydrag.ui.input_schema'), roots: {} });
            if (!list.some(s => s.id === sourceId)) sourceId = list[0].id;
            return list;
        }

        function roots() {
            const s = sources().find(x => x.id === sourceId);
            return s ? s.roots : {};
        }

        function renderHead() {
            info = ed.model.info(node.type);
            el.querySelector('.ed-detail-tile').innerHTML = core.icon(info ? info.icon : 'tool');
            el.querySelector('.ed-detail-tile').dataset.cat = core.catOf(info);
            if (document.activeElement !== labelInput) labelInput.value = node.label || ''; if (labelInput.edLimit) labelInput.edLimit.update();
            labelInput.disabled = !!(ed.readonly || ed.runView);
            labelInput.title = node.label || ''; // a long name is cut with an ellipsis
            labelInput.placeholder = info ? info.label : node.type; // a step without its own name
            // A step that still carries its type's label names only its key (the label above says the type).
            const typeLine = el.querySelector('.ed-detail-type');
            typeLine.innerHTML = info && (!node.label || node.label === info.label)
                ? '<span class="ed-code">' + esc(node.key) + '</span>'
                : esc((info ? info.label : node.type) + ' · ' + node.key);
            typeLine.title = typeLine.textContent;
            frame.head(info, node, info && info.description && !(ED.blockFields && ED.blockFields.handles(node.type)) ? info.description : '');
            const step = currentStep();
            el.querySelector('.ed-detail-status').innerHTML = step ? ED.status.label(t, ED.status.ofStep(step, !!ed.run && ed.run.mode === 'simulation')) : '';
            // One run at a time: "test this step" waits until the active run ended.
            const busy = !!(ed.run && !ed.run.view && !ed.run.stale && ED.runs && !ED.runs.isFinal(ed.run.status));
            el.querySelector('[data-ed-detail-test]').disabled = !!(ed.readonly || ed.runView || (info && info.trigger) || busy);
            el.querySelector('[data-ed-detail-test]').hidden = !!ed.isBlock;
            el.querySelector('[data-ed-detail-test]').title = info && info.trigger ? t('easydrag.ui.detail_test_trigger_hint') : t('easydrag.ui.detail_test');
            const list = sortedNodes(ed.model);
            const idx = list.findIndex(n => n.id === node.id);
            el.querySelector('[data-ed-nav="-1"]').disabled = idx <= 0;
            el.querySelector('[data-ed-nav="1"]').disabled = idx >= list.length - 1;
            renderMarks();
        }

        function renderMarks() {
            frame.marks({ inputs: upstreamList().length, step: currentStep(), simulation: !!(ed.run && ed.run.mode === 'simulation') });
            frame.summaries();
        }

        function renderInput() {
            const host = el.querySelector('[data-col="input"]');
            shownData = runData();
            // The run view is read-only: its input tree gets a read-only ed (rows are neither
            // draggable nor clickable inserts) and no insert callback.
            const locked = !!ed.runView;
            const env = {
                ed: locked && !ed.readonly ? Object.assign(Object.create(ed), { readonly: true }) : ed, sources: sources(), sourceId, upstream: upstreamList(),
                onSource: id => { sourceId = id; if (form) form.refresh(node, roots()); },
                onTransform: locked ? null : source => {
                    if (closed || ed.readonly || ed.runView || transformDialog) return;
                    const target = mappingTargets().find(param => param.name === lastField);
                    if (!form || !target) { const select = el.querySelector('[data-ed-mapping-target]'); if (select) select.focus(); core.say(ed, t('easydrag.ui.mapping_choose_target')); return; }
                    if (flushPendingEdits() === false) return;
                    const model = ed.model, version = model.version, id = node.id, capturedNode = node, capturedForm = form, field = lastField, original = JSON.stringify(form.value ? form.value(field) : node.params[field]);
                    const current = () => !closed && !ed.readonly && !ed.runView && ed.model === model && model.version === version && node === capturedNode && model.node(id) === capturedNode && JSON.stringify(capturedForm.value ? capturedForm.value(field) : capturedNode.params[field]) === original && form === capturedForm && lastField === field && mappingTargets().some(param => param.name === field);
                    transformDialog = ED.transform.open(ed, Object.assign({}, source, { targetLabel: target.label || field, isCurrent: current, apply: expression => {
                        if (!current() || flushPendingEdits() === false || !current()) return false;
                        model.endCoalescing();
                        try { capturedForm.insert(field, expression); } finally { model.endCoalescing(); }
                        narrowTab = 'params'; applyNarrow();
                        requestAnimationFrame(() => { if (!closed && node.id === id && form === capturedForm) capturedForm.focus(field); });
                        return true;
                    } }));
                    if (transformDialog) { const owned = transformDialog; owned.done.then(() => { if (transformDialog === owned) transformDialog = null; }); }
                },
                onInsert: locked ? () => {} : ref => {
                    if (closed) return;
                    if (!form || !mappingTargets().some(p => p.name === lastField)) {
                        const target = el.querySelector('[data-ed-mapping-target]');
                        if (target) target.focus();
                        core.say(ed, t('easydrag.ui.mapping_choose_target'));
                        return;
                    }
                    form.insert(lastField, ref);
                    narrowTab = 'params';
                    applyNarrow();
                }
            };
            if (!mapping) {
                host.appendChild(core.el('<label class="ed-mapping-target">' + esc(t('easydrag.ui.mapping_target')) + '<select class="ed-input" data-ed-mapping-target></select></label>'));
                mapping = ED.mapping.create(env); host.appendChild(mapping.el);
            }
            else mapping.refresh(env);
            renderMappingTarget();
        }

        function mappingTargets() {
            if (form && form.mappingTargets) return form.mappingTargets();
            return ((info && info.params) || []).filter(p => p.templatable && ED.forms.visible(p, node.params));
        }

        function renderMappingTarget() {
            const select = el.querySelector('[data-ed-mapping-target]');
            if (!select) return;
            const targets = mappingTargets();
            if (!targets.some(p => p.name === lastField)) lastField = null;
            const markup = '<option value="">' + esc(t('easydrag.ui.mapping_choose_target')) + '</option>' + targets.map(p => '<option value="' + esc(p.name) + '">' + esc(p.label || p.name) + '</option>').join('');
            if (select.innerHTML !== markup) select.innerHTML = markup;
            select.value = lastField || '';
            select.disabled = !!(ed.readonly || ed.runView || !targets.length);
        }

        function renderParams() {
            const host = el.querySelector('[data-pane="params"]');
            host.innerHTML = '';
            if (!info) {
                host.innerHTML = '<p class="ed-form-empty">' + esc(t('easydrag.ui.badge_unknown')) + '</p>';
                return;
            }
            const avail = info.availability || {};
            if (avail.state && avail.state !== 'available') {
                const detail = avail.code ? core.tr(t, 'easydrag.availability.' + avail.code, avail.reason || t('easydrag.ui.setup_hint')) : (avail.reason || t('easydrag.ui.setup_hint'));
                host.appendChild(core.el('<div class="ed-callout ed-callout--warn">' + core.icon('settings') + '<div><strong>' + esc(t('easydrag.ui.badge_needs_setup')) + '</strong><p>' + esc(detail) + '</p>' +
                    '<a class="ed-link" href="/config#' + esc(avail.config_section || 'tools') + '" target="_blank" rel="noopener">' + esc(t('easydrag.ui.setup_open')) + '</a></div></div>'));
            }
            const boundId = node.id;
            form = ED.forms.render({
                ed, node, info, upstream: upstreamList(), roots: roots(), issues: ed.issues,
                // id is the step the field was built for. A late blur must not write the step shown next.
                onChange: (name, value, id) => {
                    const target = id || boundId;
                    const apply = () => { if (ed.model.node(target)) ed.model.setParam(target, name, value); };
                    if (pendingFormEdits.has(name) && ed.sessionActionCommit) {
                        ed.sessionActionCommit(apply);
                        pendingFormEdits.delete(name);
                    } else apply();
                }
            });
            form.el.addEventListener('input', event => {
                const field = event.target.closest('[data-param]');
                if (field?.dataset.param) pendingFormEdits.add(field.dataset.param);
                ed.sessionActionEdit?.();
            });
            host.appendChild(form.el);
            renderMappingTarget();
            if (opts && opts.param) { const p = opts.param; opts = null; requestAnimationFrame(() => form.focus(p)); }
        }

        // A typed note is saved 400 ms after the last key, or at once when the view moves to
        // another node or closes (flushNote).
        let pendingNote = null;
        const saveNote = core.debounce(() => flushNote(), 400);

        function flushNote() {
            saveNote.cancel();
            if (!pendingNote) return;
            const { id, value } = pendingNote;
            // Keep the text when the step is already gone so the caller can refuse the switch.
            if (!ed.model.node(id)) return;
            pendingNote = null;
            const commit = () => ed.model.setSettings(id, { notes: value || undefined });
            if (ed.sessionActionCommit) ed.sessionActionCommit(commit); else commit();
        }

        // commitKey writes the key field. A refused key stays on screen and flushPendingEdits
        // returns false; nothing puts the previous key back into the input.
        function commitKey() {
            const keyInput = el.querySelector('[data-pane="settings"] input.ed-code');
            if (!keyInput || keyInput.disabled) return true;
            // The settings pane is not rebuilt on another tab. Its input still names the step
            // it was drawn for, and a hidden field from that step must not write the step shown now.
            const id = keyInput.dataset.edNode;
            if (id !== node.id) return true;
            const current = ed.model.node(id);
            if (!current) return false;
            const err = keyInput.closest('.ed-field').querySelector('.ed-error');
            if (keyInput.value.trim() === current.key) {
                keyInput.dataset.edInvalid = '';
                keyInput.dataset.edDirty = '';
                if (err) { err.hidden = true; err.textContent = ''; }
                return true;
            }
            const commit = () => ed.model.setKey(id, keyInput.value.trim());
            const res = keyInput.dataset.edDirty === '1' && ed.sessionActionCommit
                ? ed.sessionActionCommit(commit)
                : commit();
            if (!res.ok) {
                keyInput.dataset.edInvalid = '1';
                keyInput.dataset.edDirty = '1';
                if (err) {
                    err.hidden = false;
                    err.textContent = core.tr(t, 'easydrag.ui.key_' + res.reason, t('easydrag.ui.key_invalid'));
                }
                return false;
            }
            keyInput.dataset.edInvalid = '';
            keyInput.dataset.edDirty = '';
            if (err) { err.hidden = true; err.textContent = ''; }
            return true;
        }

        // flushPendingEdits writes a buffered field and the debounced note before save, test,
        // publish, switch, run view or leave. False means the text is still in the inputs.
        function flushPendingEdits() {
            let ok = true;
            flushNote();
            if (pendingNote) ok = false;
            if (form && typeof form.flush === 'function') {
                if (form.flush() === false) ok = false;
                else pendingFormEdits.clear();
            }
            if (!commitKey()) { ok = false; revealSetting('key'); }
            return ok;
        }

        // revealSetting opens "Einstellungen" at the control a problem or a refused value belongs to.
        function revealSetting(name) {
            if (closed) return;
            narrowTab = 'params';
            applyNarrow();
            frame.reveal('settings');
            requestAnimationFrame(() => {
                if (closed) return;
                const target = el.querySelector(name === 'on_error' ? '[data-ed-on-error] [aria-checked="true"]' : '[data-pane="settings"] input.ed-code');
                if (!target) return;
                if (target.scrollIntoView) target.scrollIntoView({ block: 'center' });
                target.focus({ preventScroll: true });
            });
        }

        function hasPendingEdits() {
            const current = ed.model.node(node.id);
            if (!current) return !!pendingNote && pendingNote.id === node.id;
            const settings = current.settings || {};
            const noteInput = el.querySelector('[data-pane="note"] textarea');
            const note = pendingNote && pendingNote.id === node.id ? pendingNote.value : noteInput?.value;
            if (note != null && note !== String(settings.notes || '')) return true;
            const keyInput = el.querySelector('[data-pane="settings"] input.ed-code');
            if (keyInput && keyInput.dataset.edNode === node.id && keyInput.dataset.edDirty === '1' && keyInput.value.trim() !== current.key) return true;
            if (labelInput && labelInput.value !== (current.label || '')) return true;
            return pendingFormEdits.size > 0;
        }

        function renderNote() {
            const host = el.querySelector('[data-pane="note"]');
            const ro = !!(ed.readonly || ed.runView);
            if (host.querySelector('textarea') && document.activeElement === host.querySelector('textarea')) return;
            const id = node.id;
            host.innerHTML = '<textarea class="ed-input ed-note" rows="10" aria-label="' + esc(t('easydrag.ui.detail_note')) + '" placeholder="' + esc(t('easydrag.ui.note_placeholder')) + '"' + (ro ? ' disabled' : '') + '>' + esc((node.settings || {}).notes || '') + '</textarea>';
            host.querySelector('textarea').addEventListener('input', (event) => { pendingNote = { id, value: event.target.value }; ed.sessionActionEdit?.(); saveNote(); });
        }

        function renderOutput() { output.show({ node, step: currentStep() }); }

        function applyNarrow() { frame.applyNarrow(narrowTab); }

        bag.listen(window, 'resize', () => { applyNarrow(); });
        bag.listen(document, 'fullscreenchange', () => { applyNarrow(); });

        function renderAll() {
            renderHead();
            renderInput();
            renderParams();
            frame.applySections();
            renderOutput();
            applyNarrow();
        }

        function go(delta) {
            const list = sortedNodes(ed.model);
            const idx = list.findIndex(n => n.id === node.id);
            const next = list[idx + delta];
            if (!next) return;
            if (flushPendingEdits() === false) return;
            if (transformDialog) { transformDialog.close(); transformDialog = null; }
            node = next;
            lastField = null;
            mapping = null;
            el.querySelector('[data-col="input"]').innerHTML = '';
            // A closed section keeps nothing of the step before (its fields would count as pending edits).
            ['settings', 'note'].filter(id => !frame.isOpen(id)).forEach(id => { el.querySelector('[data-pane="' + id + '"]').innerHTML = ''; });
            ed.selection.clear();
            ed.selection.add(node.id);
            ed.bus.emit('selection', ed.selection);
            renderAll();
        }

        // force closes even when a field is invalid (the step was deleted). Otherwise the
        // typed text stays and the inspector stays open.
        function closeSelf(force) {
            if (!force && flushPendingEdits() === false) return;
            close(ed);
        }

        // stepGroup moves to the next tab or radio of a group and selects it.
        function stepGroup(group, item, delta) {
            const items = Array.from(group.querySelectorAll('[role="tab"], [role="radio"]')).filter(b => !b.disabled);
            const next = items[(items.indexOf(item) + delta + items.length) % items.length];
            if (next && next !== item) { next.focus(); next.click(); }
        }

        bag.listen(el, 'focusin', (event) => {
            const field = event.target.closest && event.target.closest('.ed-field[data-param]');
            if (field && mappingTargets().some(p => p.name === field.dataset.param)) { lastField = field.dataset.param; renderMappingTarget(); }
        });
        bag.listen(el, 'change', event => {
            if (event.target.matches('[data-ed-mapping-target]')) lastField = event.target.value || null;
        });
        bag.listen(el, 'dragover', (event) => {
            if (!event.target.closest('[data-ed-narrow="params"]') || !event.dataTransfer ||
                !Array.from(event.dataTransfer.types).includes('application/x-easydrag-ref')) return;
            event.preventDefault();
            narrowTab = 'params';
            applyNarrow();
        });
        bag.listen(el, 'click', (event) => {
            const nav = event.target.closest('[data-ed-nav]');
            if (nav) { go(Number(nav.dataset.edNav)); return; }
            if (event.target.closest('[data-ed-detail-back]') || event.target.closest('[data-ed-detail-close]')) { closeSelf(); return; }
            const size = event.target.closest('[data-ed-detail-size]');
            // the desktop closes context menus on a document click; the opening click must not reach it
            if (size) { event.stopPropagation(); ed.bus.emit('panel-size-menu', { kind: 'inspector', anchor: size }); return; }
            if (event.target.closest('[data-ed-detail-test]')) { ed.bus.emit('node-test', { nodeId: node.id }); return; }
            if (event.target.closest('[data-ed-detail-wide]')) { frame.setWide(!frame.isWide()); return; }
            // Quick add opens over the canvas, so a wire of this step is edited in the normal view.
            if (event.target.closest('[data-ed-conn-insert]')) frame.setWide(false);
            if (settingsPane.click(event)) return;
            const p = event.target.closest('[data-ed-pane]');
            if (p) { frame.toggle(p.dataset.edPane); return; }
            const nt = event.target.closest('[data-ed-narrow]');
            if (nt) { narrowTab = nt.dataset.edNarrow; applyNarrow(); return; }
        });
        bag.listen(el, 'keydown', (event) => {
            // Tab leaves normally; Escape closes from chrome, never from an active field.
            if (event.defaultPrevented || event.isComposing || core.isEditable(event.target)) return;
            if (event.key === 'F2' && !labelInput.disabled) { event.preventDefault(); labelInput.focus(); labelInput.select(); return; }
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                // Escape leaves the large view first, the next one closes the inspector.
                if (frame.isWide()) frame.setWide(false); else closeSelf();
                return;
            }
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            // A section head opens with Enter or Space; the arrows on it do not walk to another step.
            if (event.target.closest('.ed-disclosure-head')) return;
            const delta = event.key === 'ArrowRight' ? 1 : -1;
            // In a tab or radio group the arrows move within the group, not to another node.
            const item = event.target.closest('[role="tab"], [role="radio"]');
            const group = item && item.closest('[role="tablist"], [role="radiogroup"]');
            if (group) { event.preventDefault(); stepGroup(group, item, delta); return; }
            if (event.target.closest('.ed-tree')) return;
            event.preventDefault();
            go(delta);
        });
        bag.listen(labelInput, 'input', () => ed.model.setLabel(node.id, labelInput.value)); bag.add(ED.kit.limit(labelInput, { max: 80, counter: false, count: value => Array.from(value).length, t }).detach);
        bag.add(ed.bus.on('model', change => {
            const current = ed.model.node(node.id);
            if (!current) { closeSelf(true); return; }
            node = current;
            renderHead();
            if (form && (change.nodes.includes(node.id) || change.kind !== 'change')) form.refresh(node, roots(), ed.issues);
            renderMappingTarget();
            if (frame.isOpen('settings') && change.nodes.includes(node.id) && !el.querySelector('[data-pane="settings"]').contains(document.activeElement)) settingsPane.render();
            // A wire added or removed, also one that touches no step (an undo of a disconnect), or a
            // neighbour renamed: the connections list follows whatever the settings pane does.
            if (frame.isOpen('settings')) settingsPane.renderConnections();
        }));
        // refreshData shows new run data in the input tree and the form previews.
        function refreshData() {
            if (runData() === shownData) return;
            if (mapping) renderInput();
            if (form) form.refresh(node, roots(), ed.issues);
        }
        bag.add(ed.bus.on('run', () => {
            renderHead();
            if (currentStep() !== output.step()) renderOutput();
            refreshData();
        }));
        bag.add(ed.bus.on('last-run', refreshData));
        bag.add(ed.bus.on('schema', () => { if (mapping) renderInput(); renderMappingTarget(); }));
        bag.add(ed.bus.on('issues', () => { if (form) form.refresh(node, roots(), ed.issues); renderMarks(); }));
        const narrowFrame = core.frame(applyNarrow);
        const ro = new ResizeObserver(() => narrowFrame.request());
        ro.observe(ed.root);
        ro.observe(el);
        bag.add(() => { ro.disconnect(); narrowFrame.cancel(); });

        // ed.detail exists before the first render, so a render that throws still closes cleanly.
        let closed = false;
        ed.detail = {
            nodeId: () => node.id,
            // flushNote writes a note still waiting for its 400 ms into the draft (editor.leave()).
            flushNote: () => flushNote(),
            // Editor calls this before save, test, publish, switch, run view and leave.
            flushPendingEdits: () => flushPendingEdits(),
            hasPendingEdits,
            close: () => {
                if (closed) return;
                closed = true;
                if (transformDialog) { transformDialog.close(); transformDialog = null; }
                output.dispose();
                frame.dispose();
                try { flushPendingEdits(); } catch (err) { console.error('EasyDrag inspector flush failed', err); }
                bag.dispose();
                ed.root.classList.remove('is-inspector');
                el.remove(); // a panel in the body's row: an invisible one kept its width and left an empty strip beside the next inspector
                ed.detail = null;
                ed.bus.emit('detail-closed', node.id);
            }
        };
        // A problem that names a setting opens "Einstellungen" there; any other parameter is a field.
        const asked = String((opts && opts.param) || '');
        const setting = asked.startsWith('settings:') ? asked.slice(9) : asked === 'on_error' && !((info && info.params) || []).some(p => p.name === asked) ? asked : '';
        if (setting) opts = Object.assign({}, opts, { param: undefined });
        try {
            renderAll();
            if (setting) revealSetting(setting);
            ed.bus.emit('detail-opened', el);
        } catch (err) {
            console.error('EasyDrag detail view failed', err);
            ed.detail.close();
            return null;
        }
        // The inspector itself takes the focus (it is named after the step): nothing is edited by
        // accident, the arrows walk the steps, Escape closes, Tab enters the head and F2 the name.
        // Its hairline shows for keyboard users only, never after a double click.
        // The step shown is the selected one, however the inspector was opened (Enter, the problem list, a result row).
        // A multi selection that holds the step stays as it is.
        if (!ed.selection.has(node.id)) { ed.selection.clear(); ed.selection.add(node.id); ed.bus.emit('selection', ed.selection); }
        if (!setting && !(opts && opts.param)) { dialog.classList.toggle('is-kbd', openedByKey()); dialog.focus({ preventScroll: true }); }
        requestAnimationFrame(() => el.classList.add('is-open'));
        return ed.detail;
    }

    function close(ed) { if (ed.detail) ed.detail.close(); }

    ED.detail = { open, close, jsonTree: ED.output.jsonTree, safeFileUrl: ED.output.safeFileUrl, previewText, recordValueMarkup: ED.output.recordValueMarkup };
})();
