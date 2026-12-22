// EasyDrag parameter forms: generated from NodeTypeInfo.params, with "fixed / from data"
// switches, dynamic options, visibility rules, inline issues and the live preview.
(function () {
    'use strict';

    const ED = window.EasyDrag = window.EasyDrag || {};

    function isTemplate(value) { return typeof value === 'string' && value.indexOf('{{') >= 0; }

    function visible(param, params) {
        const rule = param.visible_if;
        if (!rule) return true;
        const value = params[rule.param];
        return (rule.equals || []).map(String).includes(String(value == null ? '' : value));
    }

    // PLAINTEXT_VALUES lists generic tool params whose values can hold credentials (header
    // maps, LDAP attribute maps) but are saved in the flow as plain text: generic tools have
    // no secret picker, and the catalog drops only params named like credentials. The
    // catalog drops netlify and vercel env_value with their set_env operation today; they
    // stay listed so the hint is there if that operation comes back.
    const PLAINTEXT_VALUES = {
        'tool.manage_outgoing_webhooks': ['headers'],
        'tool.ldap': ['entry_attributes', 'changes'],
        'tool.netlify': ['env_value'],
        'tool.vercel': ['env_value']
    };

    function plaintextValue(type, name) {
        return Object.prototype.hasOwnProperty.call(PLAINTEXT_VALUES, type) && PLAINTEXT_VALUES[type].includes(name);
    }

    // GROUP_KINDS have no single input a <label for> could point at: the label names the
    // control's group through aria-labelledby.
    const GROUP_KINDS = new Set(['bool', 'segmented', 'multiselect', 'keyvalue', 'condition_group', 'cases', 'fields', 'tags', 'decision_questions', 'decision_images']);

    const REF_TYPE = 'application/x-easydrag-ref';

    // TPL_ERRORS names the codes of template errors (easydrag-template.js tplError) for the
    // preview; their {name} and {text} come from err.params. The engine's English message is
    // never shown: an error without a known code reads as the generic error.
    const TPL_ERRORS = {
        TPL_UNCLOSED: 'easydrag.ui.tpl_error_unclosed',
        TPL_UNEXPECTED: 'easydrag.ui.tpl_error_unexpected',
        TPL_EXPECTED_NAME: 'easydrag.ui.tpl_error_expected_name',
        TPL_BAD_INDEX: 'easydrag.ui.tpl_error_bad_index',
        TPL_UNKNOWN_FILTER: 'easydrag.ui.tpl_error_unknown_filter',
        TPL_EXPECTED_VALUE: 'easydrag.ui.tpl_error_expected_value',
        TPL_FILTER_ARGS: 'easydrag.ui.tpl_error_filter_args',
        TPL_WRONG_VALUE: 'easydrag.ui.tpl_error_wrong_value',
        TPL_TOO_LARGE: 'easydrag.ui.tpl_error_too_large'
    };

    function templateErrorText(t, err) {
        const code = err && typeof err.code === 'string' ? err.code : '';
        if (!Object.prototype.hasOwnProperty.call(TPL_ERRORS, code)) return t('easydrag.ui.error_generic');
        return t(TPL_ERRORS[code], Object.assign({}, err.params));
    }

    // carriesRef reports a drag from the input tree (other drops keep the browser's handling).
    function carriesRef(event) {
        return !!event.dataTransfer && Array.from(event.dataTransfer.types || []).includes(REF_TYPE);
    }

    // render builds the form for one node. env:
    //   ed, node, info, upstream [{key, label, cat, fields: [{name, type}]}] (model.fieldsOf),
    //   roots {key: output}, issues [Issue]
    //   onChange(name, value), openFileDialog?
    // Returns {el, focus(param), insert(param, ref), refresh(node, roots), dispose()}.
    function render(env) {
        if (ED.blockFields && ED.blockFields.handles(env.node.type)) return ED.blockFields.render(env);
        const core = ED.core;
        const F = ED.fields;
        const { t, esc } = env.ed;
        const readonly = !!(env.ed.readonly || env.ed.runView);
        const el = core.el('<div class="ed-form"></div>');
        const controls = new Map();
        const optionCache = new Map();
        const forced = new Set();
        let node = env.node;
        let contentSignature = JSON.stringify([node.params, node.settings, node.key]);
        let roots = env.roots || {};
        // The secret pickers of this form share one list request (dropped after a save).
        const secretCache = {};
        // lastTpl is the template field focused last: an insert from the input tree goes there
        // when it belongs to the param (the condition row being edited, not the first one).
        let lastTpl = null;
        let committingField = false;

        function fieldEnv(name) {
            const nodeId = node.id;
            return {
                t, esc, readonly, root: env.ed.root, api: env.ed.api, secretCache, notify: n => env.ed.ctx.notify(n),
                nodeId,
                // Read on use: refresh() brings new run data while a field keeps its env.
                get upstream() { return env.upstream; },
                get roots() { return roots; },
                openFileDialog: env.openFileDialog,
                parseJSON: ((env.info && env.info.params) || []).find(param => param.name === name)?.parseJSON,
                change: value => {
                    const field = lastTpl && lastTpl.closest('[data-param]');
                    committingField = !!(field && field.dataset.param === name && el.contains(lastTpl));
                    try { env.onChange(name, value, nodeId); }
                    finally { committingField = false; }
                }
            };
        }

        function previewFor(name) {
            const box = el.querySelector('.ed-field[data-param="' + CSS.escape(name) + '"] .ed-field-preview');
            if (!box) return;
            const value = node.params[name];
            if (!isTemplate(value) && !(value && typeof value === 'object')) { box.hidden = true; return; }
            box.hidden = false;
            box.title = '';
            if (!Object.keys(roots).length) { box.textContent = t('easydrag.ui.preview_no_data'); box.className = 'ed-field-preview is-muted'; return; }
            try {
                const param = ((env.info && env.info.params) || []).find(item => item.name === name);
                const result = param && param.literal && Array.isArray(value) ? value : ED.template.evaluate(value, roots);
                const shown = typeof result === 'string' ? (result.length > 140 ? result.slice(0, 139) + '…' : result) : '';
                box.className = 'ed-field-preview';
                const kind = ED.template.describe(result, t, core.fmt.number);
                box.innerHTML = '<span class="ed-preview-label">' + esc(t('easydrag.ui.preview_result')) + '</span> ' +
                    '<span class="ed-preview-text">' + esc(shown || kind) + '</span>';
                box.title = shown ? kind + '\n' + shown : kind; // the line cuts a long value; the tooltip has it whole
            } catch (err) {
                box.className = 'ed-field-preview is-error';
                box.textContent = t('easydrag.ui.preview_failed', { reason: templateErrorText(t, err) });
            }
        }

        // loadOptions fills a select (or the datalist of a combo box) with the param's dynamic
        // options. Only an answer is cached: after a failed request the next build asks again.
        async function loadOptions(param, select, value) {
            delete select.dataset.error;
            const key = env.info.type + '|' + param.name;
            let answer = optionCache.get(key);
            if (!answer) {
                select.disabled = true;
                try {
                    const res = await env.ed.api.options(env.info.type, param.name);
                    answer = { options: res && Array.isArray(res.options) ? res.options : [], truncated: !!(res && res.truncated) };
                    optionCache.set(key, answer);
                } catch (err) {
                    answer = { options: [], truncated: false };
                    select.dataset.error = core.errorText(t, err);
                }
                select.disabled = readonly;
            }
            const options = answer.options;
            const list = select.tagName === 'DATALIST' ? select : null;
            if (list) {
                list.innerHTML = options.map(o => '<option value="' + esc(o.value) + '">' + esc(o.label + (o.hint ? ' · ' + o.hint : '')) + '</option>').join('');
                // Home Assistant entities are cut at 2000 (the only list the server cuts); the
                // combo box still takes any entity id typed in.
                const wrap = list.parentNode;
                if (answer.truncated && wrap && !wrap.querySelector('.ed-options-truncated')) {
                    wrap.appendChild(core.el('<p class="ed-hint ed-options-truncated">' + esc(t('easydrag.ui.options_truncated')) + '</p>'));
                }
                return;
            }
            const present = options.some(o => String(o.value) === String(value == null ? '' : value));
            // An empty model means the default route; the server's list names it, so no second empty entry.
            const none = param.options_source === 'ai_models' ? t('easydrag.option.ai_model_default') : t('easydrag.ui.option_none');
            select.innerHTML = (param.required || options.some(o => String(o.value) === '') ? '' : '<option value="">' + esc(none) + '</option>') +
                options.map(o => '<option value="' + esc(o.value) + '"' + (String(o.value) === String(value == null ? '' : value) ? ' selected' : '') + '>' + esc(o.label) + '</option>').join('') +
                (!present && value ? '<option value="' + esc(value) + '" selected>' + esc(value) + '</option>' : '');
        }

        function templated(param, value) { return isTemplate(value) || forced.has(param.name); }

        // controlFor builds the control of a param; labelId is the id of its label, which names
        // template fields (their view is what gets focus).
        function controlFor(param, value, id, labelId) {
            const fenv = fieldEnv(param.name);
            const set = v => fenv.change(v);
            const asTemplate = param.templatable && templated(param, value);
            const tpl = extra => F.templateField(fenv, param.kind === 'json' && forced.has(param.name) && !isTemplate(value) ? '' : value, Object.assign({ id, labelledBy: labelId }, extra)).el;
            switch (param.kind) {
                case 'textarea':
                    return tpl({ multiline: true });
                case 'text':
                case 'cron':
                    if (param.literal) return plainInput(param, value, id, set);
                    return asTemplate || param.kind === 'text' ? tpl() : plainInput(param, value, id, set);
                case 'number':
                    return templated(param, value) ? tpl() : numberInput(param, value, id, set);
                case 'bool':
                    return templated(param, value) ? tpl() : F.toggle(fenv, value === undefined ? param.default : value, set, param.label);
                case 'segmented':
                    return F.segmented(fenv, param.options || [], value === undefined ? param.default : value, set);
                case 'select':
                    if (templated(param, value)) return tpl();
                    return selectControl(param, value, id, set);
                case 'multiselect':
                    return multiSelect(param, value, set);
                case 'file':
                    return F.fileField(fenv, value, set, id, { labelledBy: labelId });
                case 'json':
					if (asTemplate) return tpl({ multiline: true });
                    return F.jsonEditor(fenv, value, set, id);
                case 'keyvalue':
                    return F.keyValue(fenv, value, set);
                case 'secret_ref':
                    return F.secretRef(fenv, value, set, id);
                case 'condition_group':
                    return F.conditionGroup(fenv, value, set);
                case 'cases':
                    return F.cases(fenv, value, set);
                case 'datetime':
                    return templated(param, value) ? tpl() : F.dateTime(fenv, value, set, id);
                case 'fields':
                    return F.fieldList(fenv, param, value, set);
                case 'decision_questions':
                    return F.decisionQuestions(Object.assign({ node }, fenv), value, set);
                case 'decision_images':
                    return F.decisionImages(fenv, value, set);
                case 'tags':
                    return F.tags(fenv, value, set);
                default:
                    return tpl();
            }
        }

        function plainInput(param, value, id, set) {
            const input = core.el('<input class="ed-input' + (param.kind === 'cron' ? ' ed-code' : '') + '" id="' + esc(id) + '" value="' + esc(value == null ? '' : value) + '"' + (readonly ? ' disabled' : '') + ' spellcheck="false">');
            let committed = input.value;
            const commit = () => {
                if (input.disabled || input.edComposing) return !input.edComposing;
                if (input.value !== committed) { committed = input.value; set(input.value); }
                return true;
            };
            input.addEventListener('change', () => { commit(); });
            input.edCommit = commit;
            return input;
        }

        function numberInput(param, value, id, set) {
            const bounds = (name, attr) => typeof param[name] === 'number' && isFinite(param[name]) ? ' ' + attr + '="' + esc(param[name]) + '"' : '';
            const input = core.el('<input type="number" inputmode="decimal" class="ed-input" id="' + esc(id) + '" value="' + esc(value == null ? '' : value) + '"' + bounds('min', 'min') + bounds('max', 'max') + bounds('step', 'step') + (readonly ? ' disabled' : '') + '>');
            let committed = input.value;
            const commit = () => {
                if (input.disabled) return true;
                if (input.edComposing) return false;
                const raw = input.value;
                // "1e" reports value "" and badInput. That is not a cleared field.
                if (input.validity && input.validity.badInput) return false;
                const n = raw === '' ? undefined : Number(raw);
                const low = input.min === '' ? null : Number(input.min);
                const high = input.max === '' ? null : Number(input.max);
                if (raw !== '' && (!Number.isFinite(n) || (input.validity && input.validity.valid === false) || (low !== null && n < low) || (high !== null && n > high))) return false;
                if (raw !== committed) { committed = raw; set(n); }
                return true;
            };
            input.addEventListener('change', () => { commit(); });
            input.edCommit = commit;
            return input;
        }

        function selectControl(param, value, id, set) {
            if (param.options_source) {
                const free = param.options_source === 'ha_entities';
                if (free) {
                    const wrap = core.el('<div class="ed-combo"><input class="ed-input" id="' + esc(id) + '" list="' + esc(id) + '-list" value="' + esc(value == null ? '' : value) + '"' + (readonly ? ' disabled' : '') + ' spellcheck="false"><datalist id="' + esc(id) + '-list"></datalist></div>');
                    wrap.querySelector('input').addEventListener('change', (event) => set(event.target.value || undefined));
                    loadOptions(param, wrap.querySelector('datalist'), value);
                    return wrap;
                }
                const select = core.el('<select class="ed-input" id="' + esc(id) + '"' + (readonly ? ' disabled' : '') + '></select>');
                select.addEventListener('change', () => set(select.value === '' ? undefined : select.value));
                loadOptions(param, select, value);
                return select;
            }
            return ED.fields.selectBox(fieldEnv(param.name), (param.required ? [] : [{ value: '', label: t('easydrag.ui.option_none') }]).concat(param.options || []),
                value === undefined ? (param.default == null ? '' : param.default) : value, v => set(v === '' ? undefined : v), id);
        }

        function multiSelect(param, value, set) {
            const chosen = new Set(Array.isArray(value) ? value.map(String) : []);
            const wrap = core.el('<div class="ed-chips" role="group">' + (param.options || []).map(o =>
                '<button type="button" class="ed-chip-toggle" aria-pressed="' + chosen.has(String(o.value)) + '" data-value="' + esc(o.value) + '"' + (readonly ? ' disabled' : '') + '>' + esc(o.label) + '</button>').join('') + '</div>');
            wrap.addEventListener('click', (event) => {
                const b = event.target.closest('button');
                if (!b) return;
                if (chosen.has(b.dataset.value)) chosen.delete(b.dataset.value); else chosen.add(b.dataset.value);
                b.setAttribute('aria-pressed', String(chosen.has(b.dataset.value)));
                set((param.options || []).map(o => String(o.value)).filter(v => chosen.has(v)));
            });
            return wrap;
        }

        // rawIssue is the latest check's issue of a param (or one of its parts).
        function rawIssue(name) {
            return (env.issues || []).find(is => is.node_id === node.id && is.param && (is.param === name || is.param.startsWith(name + '[') || is.param.startsWith(name + '.')));
        }

        // issueFor returns the issue shown at a param. "Required" goes as soon as the param has a value:
        // the server's next check says the same, a moment later.
        function issueFor(name) {
            const issue = rawIssue(name);
            if (issue && issue.code === 'PARAM_REQUIRED' && issue.param === name && filled(node.params[name])) return null;
            return issue;
        }

        function filled(value) { return !(value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length)); }

        // a11yTargets lists what takes focus for a param's control: the element with the field id and a
        // template field's view. A group control (radios, lists, switches) stands for itself.
        function a11yTargets(entry) {
            if (GROUP_KINDS.has(entry.param.kind)) return [entry.control];
            const inner = Array.from(entry.control.querySelectorAll('.ed-tpl-view, [id]')).filter(n => n.id === entry.id || n.classList.contains('ed-tpl-view'));
            const list = (entry.control.id === entry.id ? [entry.control] : []).concat(inner);
            return list.length ? list : [entry.control];
        }

        // markField links a param's control to its state (U5): aria-required for a required param (not on
        // a plain group, which has no such state) and, while an issue shows, aria-invalid plus
        // aria-describedby pointing at the issue text. A description another part set (the JSON error)
        // is left alone.
        function markField(entry, issue) {
            if (!entry) return;
            const issueId = entry.id + '-issue';
            a11yTargets(entry).forEach(n => {
                if (entry.param.required && n.getAttribute('role') !== 'group') n.setAttribute('aria-required', 'true');
                if (issue) {
                    n.setAttribute('aria-invalid', 'true');
                    n.setAttribute('aria-describedby', issueId);
                } else if (n.getAttribute('aria-describedby') === issueId) {
                    n.removeAttribute('aria-invalid');
                    n.removeAttribute('aria-describedby');
                }
            });
        }

        // syncIssues brings the issue markers of the shown fields up to date without a rebuild,
        // which would take the focus from the field being edited.
        function syncIssues() {
            controls.forEach(entry => {
                const { field, param } = entry;
                const issue = issueFor(param.name);
                field.classList.toggle('has-issue', !!issue);
                let box = Array.from(field.children).find(child => child.classList.contains('ed-field-issue'));
                if (!issue) { if (box) box.remove(); markField(entry, null); return; }
                if (!box) {
                    box = core.el('<div class="ed-field-issue" id="' + esc(entry.id + '-issue') + '">' + core.icon('alert') + '<span></span></div>');
                    field.appendChild(box);
                }
                box.querySelector('span').textContent = core.issueText(t, issue);
                if (env.ed.credentialsMove) env.ed.credentialsMove.decorate(box, issue, node);
                markField(entry, issue);
            });
        }

        function build() {
            el.innerHTML = '';
            controls.clear();
            const params = (env.info && env.info.params) || [];
            if (!params.length) {
                el.innerHTML = '<p class="ed-form-empty">' + esc(t('easydrag.ui.form_no_params')) + '</p>';
                return;
            }
            params.forEach(param => {
                if (!visible(param, node.params)) return;
                const id = 'ed-p-' + env.ed.windowId + '-' + node.id + '-' + param.name;
                const labelId = id + '-label';
                const grouped = GROUP_KINDS.has(param.kind);
                const value = node.params[param.name];
                const issue = issueFor(param.name);
                const canToggle = param.templatable && !['text', 'textarea', 'condition_group', 'cases', 'fields', 'keyvalue', 'file', 'decision_questions', 'decision_images'].includes(param.kind) && !readonly;
                const field = core.el('<div class="ed-field' + (param.required ? ' is-required' : '') + (issue ? ' has-issue' : '') + '" data-param="' + esc(param.name) + '" data-kind="' + esc(param.kind) + '">' +
                    '<div class="ed-field-head"><label id="' + esc(labelId) + '"' + (grouped ? '' : ' for="' + esc(id) + '"') + '>' + esc(param.label) + (param.required ? '<span class="ed-required" aria-hidden="true">*</span>' : '') + '</label>' +
                    (param.sensitive_sink ? '<span class="ed-sink" tabindex="0" role="note" aria-label="' + esc(t('easydrag.ui.field_sink_hint')) + '" title="' + esc(t('easydrag.ui.field_sink_hint')) + '">' + core.icon('shield') + '</span>' : '') +
                    (canToggle ? '<button type="button" class="ed-mode" data-ed-mode="' + esc(param.name) + '" aria-pressed="' + templated(param, value) + '" title="' + esc(t('easydrag.ui.mode_hint')) + '">' +
                        esc(templated(param, value) ? t('easydrag.ui.mode_data') : t('easydrag.ui.mode_fixed')) + '</button>' : '') +
                    (param.help ? '<span class="ed-help" tabindex="0" role="note" aria-label="' + esc(param.help) + '" title="' + esc(param.help) + '">' + core.icon('info') + '</span>' : '') +
                    '</div><div class="ed-field-control"></div>' +
                    (plaintextValue(env.info.type, param.name) ? '<p class="ed-hint ed-field-plaintext">' + esc(t('easydrag.ui.hint_plaintext_value')) + '</p>' : '') +
                    '<div class="ed-field-preview" hidden></div>' +
                    (issue ? '<div class="ed-field-issue" id="' + esc(id) + '-issue">' + core.icon('alert') + '<span>' + esc(core.issueText(t, issue)) + '</span></div>' : '') + '</div>');
                const control = controlFor(param, value, id, labelId);
                if (issue && env.ed.credentialsMove) env.ed.credentialsMove.decorate(field.querySelector('.ed-field-issue'), issue, node);
                if (grouped) {
                    if (control.getAttribute('role') === null) control.setAttribute('role', 'group');
                    control.setAttribute('aria-labelledby', labelId);
                }
                field.querySelector('.ed-field-control').appendChild(control);
                if (param.sensitive_sink) field.classList.add('is-sink');
                const entry = { field, control, param, id };
                controls.set(param.name, entry);
                markField(entry, issue);
                el.appendChild(field);
                previewFor(param.name);
            });
            if (env.onRendered) env.onRendered();
        }

        el.addEventListener('compositionstart', (event) => { if (event.target) event.target.edComposing = true; });
        el.addEventListener('compositionend', (event) => { if (event.target) event.target.edComposing = false; });
        el.addEventListener('click', (event) => {
            const mode = event.target.closest('[data-ed-mode]');
            if (!mode) return;
            if (readonly || env.ed.readonly || env.ed.runView || Array.from(el.querySelectorAll('input,textarea,select')).some(input => input.edComposing) || flush() === false) return;
            const name = mode.dataset.edMode;
            const value = node.params[name];
            if (isTemplate(value) || forced.has(name)) {
                forced.delete(name);
                if (isTemplate(value)) env.onChange(name, undefined);
                build();
                const next = el.querySelector('[data-ed-mode="' + CSS.escape(name) + '"]'); if (next) next.focus();
                return;
            }
            forced.add(name);
            build();
            requestAnimationFrame(() => {
                const entry = controls.get(name);
                const view = entry && entry.field.querySelector('.ed-tpl-view');
                if (view) view.click();
            });
        });

        // Typing into a required param removes its "required" marker at once, before the value is
        // committed and checked again.
        el.addEventListener('input', (event) => {
            const field = event.target.closest && event.target.closest('.ed-field[data-param]');
            if (!field || !controls.has(field.dataset.param) || !String(event.target.value || '').trim()) return;
            const issue = rawIssue(field.dataset.param);
            if (!issue || issue.code !== 'PARAM_REQUIRED' || issue.param !== field.dataset.param) return;
            field.classList.remove('has-issue');
            const box = Array.from(field.children).find(child => child.classList.contains('ed-field-issue'));
            if (box) box.remove();
            markField(controls.get(field.dataset.param), null);
        });

        el.addEventListener('focusin', (event) => {
            const tpl = event.target.closest('.ed-tpl');
            if (tpl) lastTpl = tpl;
        });

        // Drop targets for fields dragged from the input tree.
        el.addEventListener('dragover', (event) => {
            const target = event.target.closest('.ed-field');
            if (!target || readonly || !carriesRef(event)) return;
            event.preventDefault();
            el.querySelectorAll('.is-drop').forEach(n => n.classList.remove('is-drop'));
            target.classList.add('is-drop');
        });
        el.addEventListener('dragleave', (event) => {
            const target = event.target.closest('.ed-field');
            if (target && !target.contains(event.relatedTarget)) target.classList.remove('is-drop');
        });
        el.addEventListener('drop', (event) => {
            const target = event.target.closest('.ed-field');
            // Plain text dropped into a field being edited keeps the browser's handling.
            if (!target || !carriesRef(event)) return;
            event.preventDefault();
            target.classList.remove('is-drop');
            // The tree's dragend may never come (its row was redrawn during the drag).
            if (env.ed.root) env.ed.root.classList.remove('is-mapping');
            const ref = event.dataTransfer.getData(REF_TYPE);
            if (!ref || readonly) return;
            // A param with several template fields (condition rows, key/value pairs, field
            // lists) takes the drop in the field under the pointer; insert picks the first one.
            const tpl = event.target.closest('.ed-tpl');
            if (tpl && tpl.edTemplate && target.contains(tpl)) tpl.edTemplate.insert(ref);
            else insert(target.dataset.param, ref);
        });

        // insert adds {{ref}} to a parameter (switching it to "from data" when needed): into its
        // template field focused last, else its first one. A read-only form (read-only flow or
        // run view) changes nothing.
        function insert(name, ref) {
            const entry = controls.get(name);
            if (!entry || readonly) return;
            const tpl = lastTpl && lastTpl.edTemplate && entry.field.contains(lastTpl) ? lastTpl : entry.field.querySelector('.ed-tpl');
            if (tpl && tpl.edTemplate) { tpl.edTemplate.insert(ref); return; }
            const value = node.params[name];
            const kind = entry.param.kind;
            if (['text', 'textarea', 'file'].includes(kind) || isTemplate(value)) {
                const current = typeof value === 'string' ? value : '';
                const sep = current && kind === 'textarea' ? ' ' : '';
                env.onChange(name, current.replace(/\{\{\}\}$/, '') + sep + '{{' + ref + '}}');
            } else if (entry.param.templatable) {
                env.onChange(name, '{{' + ref + '}}');
            }
        }

        // flush commits open template edits and pending plain, number and JSON controls.
        // Invalid JSON or a number outside its range stays in the control and returns false.
        function flush() {
            let ok = true;
            el.querySelectorAll('.ed-tpl').forEach(tpl => {
                if (tpl.edTemplate && tpl.edTemplate.flush && tpl.edTemplate.flush() === false) ok = false;
            });
            el.querySelectorAll('input, textarea, select').forEach(input => {
                if (input.closest('.ed-tpl') || input.disabled) return;
                if (typeof input.edCommit === 'function') {
                    if (input.edCommit() === false) ok = false;
                    return;
                }
                // Nested editors (decision option id, label, score) commit on change only.
                if (input !== document.activeElement) return;
                if (input.edComposing) { ok = false; return; }
                const validity = input.validity;
                if (validity && (validity.badInput || validity.valid === false)) { ok = false; return; }
                input.dispatchEvent(new Event('change', { bubbles: true }));
            });
            return ok;
        }

        build();

        return {
            el,
            insert,
            flush,
            // refresh re-renders after the node changed outside the form (undo, other window).
            refresh(nextNode, nextRoots, issues) {
                const visibleBefore = Array.from(controls.keys()).join(',');
                const nextSignature = JSON.stringify([nextNode.params, nextNode.settings, nextNode.key]);
                const nodeChanged = contentSignature !== nextSignature;
                contentSignature = nextSignature;
                const decisionModeChanged = env.info && env.info.type === 'ai.decision' &&
                    node.params && nextNode && nextNode.params && node.params.mode !== nextNode.params.mode;
                node = nextNode;
                if (nextRoots) roots = nextRoots;
                if (issues) env.issues = issues;
                const visibleAfter = ((env.info && env.info.params) || []).filter(p => visible(p, node.params)).map(p => p.name).join(',');
                // A field's own blur commit must retain its buffer and reference-insertion caret.
                const focused = committingField || el.contains(document.activeElement);
                if (visibleBefore !== visibleAfter || decisionModeChanged || (!focused && nodeChanged)) build();
                else {
                    // Retry failed option reads in place; validation refreshes must not detach controls.
                    controls.forEach((entry, name) => {
                        const param = ((env.info && env.info.params) || []).find(item => item.name === name);
                        const select = param && param.options_source && entry.field.querySelector('select, datalist');
                        if (select && select.dataset.error) loadOptions(param, select, node.params[name]);
                    });
                    controls.forEach((_, name) => previewFor(name));
                    syncIssues();
                }
            },
            focus(name) {
                const entry = controls.get(name);
                if (!entry) return;
                entry.field.scrollIntoView({ block: 'center', behavior: (ED.delight && !ED.delight.allow('scroll')) || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
                entry.field.classList.add('is-flash');
                setTimeout(() => entry.field.classList.remove('is-flash'), 1200);
                const target = entry.field.querySelector('.ed-tpl-view, input, select, textarea, button');
                if (target) target.focus({ preventScroll: true });
            },
            dispose() { el.remove(); }
        };
    }

    ED.forms = { render, visible, isTemplate };
})();
