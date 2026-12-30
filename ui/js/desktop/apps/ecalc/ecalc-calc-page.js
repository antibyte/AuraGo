/* ECalc calculator page (layout C): the schematic with the input fields placed on it, the typeset formula with its live
   line, the nearest E-series values, the derived quantities, warnings, the collapsible explanation with its source and
   the actions (favorite, copy results, reset). A field is an input (the user's value), computed (success tint), in
   error (danger tint with a message) and, for inputs, lockable. Typing parses after a short pause; a text that does not
   parse changes nothing. The state that decides which variables are inputs lives in ECalcCore.solve (see there);
   this file only draws it and feeds the typed texts into it. The `units` list of a variable narrows its unit dropdown,
   the fields in the `ignore` list of a selected choice option are dimmed and left out of the copied results, a
   `finder: combine` calculator lists the standard-value combinations of its target (five per group) and a calculator
   with a `chart` draws the curve under its formula (ECalcChart). launchState() builds the state a pre-fill opens with.
   With the `header` option the page is the compact finder header of a table page: no title row of its own, no schematic,
   formula, chart, combiner, E-series block or explanation, the choices the table fixes are pinned and hidden, and every
   solve is reported through header.onResult. unitChoices() and copyText() are shared with the table page.
   Publishes window.ECalcCalcPage = { create, launchState, unitFor, unitChoices, copyText }. */
(function () {
    'use strict';

    const core = window.ECalcCore, Typeset = window.ECalcTypeset, Symbols = window.ECalcSymbols;
    const S = core.solve, esc = Typeset.escape;
    const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
    const TYPING_PAUSE_MS = 60;
    const FORMULA_COLUMN = 324; // the formula column of the split layout plus its gap
    const STAGE_INSET = 26; // padding and border of the stage around the drawing
    const NARROW_BELOW = 760; // under this width the action buttons show their icon only
    const COMBO_LIMIT = 5; // series and parallel combinations listed by the standard-value combiner
    const COMBO_PAUSE_MS = 120; // the search runs after a pause: the finest series needs a few hundred milliseconds
    const TICK_DIGITS = 3; // significant digits of the chart ticks

    // The unit choices of a field: every choice of its dimension, narrowed by the `units` list of the variable when it
    // has one. "" in the list admits the automatic prefix and the fixed prefixes of the base symbol; every other entry
    // is an explicit unit of the dimension.
    function unitChoices(v, units) {
        const all = units.options(v.dim), allowed = Array.isArray(v.units) && v.units.length ? v.units : null;
        if (!allowed) return all;
        const list = all.filter(option => (option.kind === 'explicit' ? allowed.includes(option.id) : allowed.includes('')));
        return list.length ? list : all;
    }

    // The display unit of every variable of a calculator as a function of the variable id: the stored choice when this
    // catalog still offers it ('auto' is the automatic prefix), else the default unit of the variable (else the first
    // unit its list offers).
    function unitFor(calc, store, units) {
        const varById = new Map(calc.vars.map(v => [v.id, v]));
        return id => {
            const v = varById.get(id);
            if (!v) return '';
            const stored = store.unitOf(calc.id, id), choice = stored === 'auto' ? '' : stored, offered = unitChoices(v, units);
            if (stored !== undefined && offered.some(option => option.id === choice)) return choice;
            if (v.unit) return v.unit;
            return offered.some(option => option.id === '') || !offered.length ? '' : offered[0].id;
        };
    }

    // The state a launch payload ({values: {var: raw text}, choices: {choice: option}}) opens a page with: the defaults,
    // then the given options, then the given values entered one after the other exactly as if they were typed (so the
    // recency follows the given order, the inputs that are not given keep their defaults, nothing is locked). Unknown
    // variables, choices and options, variables that cannot be inputs and texts that do not read as a value of their
    // variable are skipped. A launched text is read like the agent tool reads it (Catalog.Check in Go): a bare number is
    // in the catalog unit of its variable, whatever display unit the user picked there last; the field shows it in that
    // unit. The returned state lists the variables it took in `launched`, so that the caller resets their stored display
    // unit to the catalog default (the state is saved with store.saveCalc, which keeps the other members only).
    function launchState(calc, payload, units, unitOf) {
        const given = payload && typeof payload === 'object' ? payload : {};
        const plain = object => (object && typeof object === 'object' && !Array.isArray(object) ? object : {});
        const launched = [];
        const catalogUnit = name => { const v = calc.vars.find(entry => entry.id === name); return v && v.unit ? v.unit : ''; };
        const unitIn = name => (launched.includes(name) ? catalogUnit(name) : unitOf(name));
        let state = S.defaultState(calc, units, unitOf);
        const wanted = plain(given.choices);
        for (const choice of calc.choices || []) {
            if (has(wanted, choice.id) && typeof wanted[choice.id] === 'string' && choice.options.some(option => option.id === wanted[choice.id])) state.choices[choice.id] = wanted[choice.id];
        }
        for (const [name, raw] of Object.entries(plain(given.values))) {
            const v = calc.vars.find(entry => entry.id === name);
            if (!v || v.input === false || typeof raw !== 'string') continue;
            try {
                if (v.list) units.parseList(raw, v.dim, catalogUnit(name)); else units.parse(raw, v.dim, catalogUnit(name));
            } catch (error) {
                continue;
            }
            launched.push(name);
            const shown = S.solve(calc, S.readInputs(calc, state, units, unitIn).values, state.choices, units).values;
            state = S.applyEdit(calc, state, name, raw, units, unitIn, shown);
        }
        return Object.assign(state, { launched });
    }

    // Puts text on the clipboard; without the asynchronous clipboard API (or when it refuses) a hidden textarea does it.
    function copyText(text) {
        const fallback = () => {
            const area = document.createElement('textarea');
            area.value = text;
            area.setAttribute('readonly', '');
            area.style.position = 'fixed';
            area.style.opacity = '0';
            document.body.appendChild(area);
            area.select();
            try { document.execCommand('copy'); } catch (error) { /* nothing more to try */ }
            area.remove();
        };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(fallback);
        else fallback();
    }

    // options: {item, units, store, t, icon, uid, decimalComma, schematics, onFavorite, header}. `item` is the calculator
    // (`calc` is the older name and still read). `header` = {choices: {choice id: option id}, onResult(result)} makes the
    // page the finder header of a table page (see the file comment); result is the {values, errors, ...} of ECalcCore.solve.
    function create(options) {
        const { units, store, t, icon, uid } = options;
        const calc = options.item || options.calc;
        const header = options.header && typeof options.header === 'object' ? options.header : null;
        // A calculator whose only inputs are its choices (dof 0): every variable is a read-only result, so no field can be locked.
        const choicesOnly = calc.dof === 0 && !calc.vars.some(v => v.input !== false);
        const varById = new Map(calc.vars.map(v => [v.id, v]));
        const derivedById = new Map(calc.derived.map(item => [item.id, item]));
        const spec = !header && calc.schematic && options.schematics && options.schematics[calc.schematic] ? options.schematics[calc.schematic] : null;
        const anchors = new Map();
        if (spec) for (const anchor of spec.anchors || []) if (varById.has(anchor.var)) anchors.set(anchor.var, anchor);
        const formulas = header ? [] : calc.formula.map(line => core.expr.parseFormula(line));
        // The choices a header fixes: only an existing choice with an existing option counts. They are applied to every
        // state of the page (stored, default, reset) and their controls are not drawn.
        const fixed = {};
        if (header) {
            for (const choice of calc.choices || []) {
                const wanted = header.choices && header.choices[choice.id];
                if (choice.options.some(option => option.id === wanted)) fixed[choice.id] = wanted;
            }
        }
        const pinned = next => (header ? Object.assign({}, next, { choices: Object.assign({}, next.choices, fixed) }) : next);

        const unitOf = unitFor(calc, store, units);
        // A radix field (hex, bin, oct) takes letters, so it must not ask the phone for a decimal pad.
        const isRadix = v => v.dim === 'integer' || !!units.dim(v.dim).integer;
        const comboVar = !header && calc.finder === 'combine' ? calc.vars.find(v => v.dim === 'resistance' && !v.list) || null : null;
        const chart = !header && calc.chart && typeof calc.chart === 'object' ? calc.chart : null;
        const sig = () => store.prefs().sig;
        const comma = text => (options.decimalComma ? text.replace(/(\d)\.(\d)/g, '$1,$2') : text);
        // A unit that cannot show a finite value (dBV for a negative voltage) gives way to the automatic prefix.
        const formatted = (entry, x, unitId) => units.format(x, entry.dim, unitId, sig()) || units.format(x, entry.dim, '', sig());
        // Lists keep the decimal point (the comma separates their items), single values follow the language.
        const display = (entry, value, unitId) => (Array.isArray(value)
            ? value.map(x => formatted(entry, x, unitId).replace(/\s+/g, '')).join(', ')
            : comma(formatted(entry, value, unitId)));
        const finite = value => (Array.isArray(value) ? value.length > 0 && value.every(Number.isFinite) : Number.isFinite(value));

        let state = pinned(S.restoreState(calc, store.calcState(calc.id), units, unitOf));
        let result = null, parseErrors = {}, typing = {};
        const timers = new Map(), fields = new Map();
        let copyTimer = 0, comboTimer = 0, comboKey = '', combos = { series: '', list: [] };
        const hasInvalidDraft = () => Object.values(typing).some(code => code === 'parse' || code === 'radix-range') || Object.keys(parseErrors).length > 0;

        // The variables the selected options of the choices do not use (the `ignore` lists of those options).
        function ignoredIds() {
            const out = new Set();
            for (const choice of calc.choices || []) {
                const option = choice.options.find(entry => entry.id === state.choices[choice.id]);
                if (option) for (const id of option.ignore || []) out.add(id);
            }
            return out;
        }

        function errorText(code, v) {
            switch (code) {
                case 'parse': {
                    const selected = units.dim(v.dim).unitById.get(unitOf(v.id));
                    if (selected?.radix) {
                        const examples = ({ 2: '0b1010, 1010', 8: '0o377, 377', 10: '12_345, 9007199254740991', 16: '0x1F_FFFF, DEAD_BEEF' })[selected.radix];
                        return t('desktop.ecalc_error_radix', { examples });
                    }
                    return t('desktop.ecalc_error_parse');
                }
                case 'radix-range': return t('desktop.ecalc_error_radix_range', { max: String(Number.MAX_SAFE_INTEGER) });
                case 'nonfinite': return t('desktop.ecalc_error_nonfinite');
                case 'range': return t('desktop.ecalc_error_range');
                case 'undetermined': return t('desktop.ecalc_error_undetermined');
                case 'locked': return t('desktop.ecalc_error_locked');
                default: return '';
            }
        }
        const persist = () => store.saveCalc(calc.id, state);

        // ---- markup --------------------------------------------------------------------------------------------

        function fieldMarkup(v) {
            const id = uid + '-' + v.id;
            const choices = unitChoices(v, units);
            let unit = '';
            if (choices.length > 1) {
                unit = '<span class="ec-unit-wrap"><select class="ec-unit" aria-label="' + esc(t('desktop.ecalc_dim_' + v.dim)) + '" title="' + esc(t('desktop.ecalc_dim_' + v.dim)) + '">'
                    + choices.map(option => '<option value="' + esc(option.id) + '">' + esc(option.kind === 'auto' ? t('desktop.ecalc_unit_auto') : option.label) + '</option>').join('') + '</select></span>';
            } else {
                const symbol = choices.length === 1 && choices[0].kind === 'explicit' ? choices[0].label : units.dim(v.dim).symbol;
                if (symbol) unit = '<span class="ec-unit-static">' + esc(symbol) + '</span>';
            }
            return '<div class="ec-field" role="group" data-var="' + esc(v.id) + '" data-state="input" data-dim="' + esc(v.dim) + '"' + (v.list ? ' data-list="true"' : '') + ' aria-labelledby="' + id + '-label">'
                + '<div class="ec-field-head"><label class="ec-field-label" id="' + id + '-label" for="' + id + '" title="' + esc(v.name || '') + '">' + Typeset.labelHTML(v.label || v.id) + '</label>'
                + (choicesOnly ? '' : '<button type="button" class="ec-lock" aria-pressed="false" data-action="lock">' + icon('lock') + '</button>') + '</div>'
                + '<div class="ec-field-row"><input class="ec-input" id="' + id + '" type="text" inputmode="' + (isRadix(v) ? 'text' : 'decimal') + '" maxlength="' + units.maxLength(!!v.list) + '" autocomplete="off" spellcheck="false" autocapitalize="off" aria-describedby="' + id + '-msg">' + unit + '</div>'
                + '<div class="ec-field-msg" id="' + id + '-msg" aria-live="polite"></div></div>';
        }

        const choiceMarkup = choice => '<fieldset class="ec-choice" data-choice="' + esc(choice.id) + '"><legend>' + esc(choice.name) + '</legend><div class="ec-seg">'
            + choice.options.map(option => '<label><input type="radio" name="' + uid + '-' + esc(choice.id) + '" value="' + esc(option.id) + '"><span>' + esc(option.name) + '</span></label>').join('') + '</div></fieldset>';

        const docMarkup = String(calc.doc || '').split(/\n{2,}/).filter(part => part.trim()).map(part => '<p>' + esc(part.trim()) + '</p>').join('');
        const favoriteLabel = () => (store.isFavorite(calc.id) ? t('desktop.ecalc_favorite_remove') : t('desktop.ecalc_favorite_add'));

        const el = document.createElement('article');
        el.className = 'ec-page';
        // A header is not a page of its own: data-calc stays with the real calculator pages (the shell and the tests find them by it).
        if (header) el.dataset.finder = calc.id; else el.dataset.calc = calc.id;
        el.dataset.layout = 'stack';
        el.dataset.chips = spec ? 'listed' : 'none';
        el.dataset.resultsStale = 'false';
        el.setAttribute('aria-labelledby', uid + '-title');
        const shownChoices = (calc.choices || []).filter(choice => !has(fixed, choice.id));
        const resetButton = '<button type="button" class="ec-btn" data-action="reset" title="' + esc(t('desktop.ecalc_reset')) + '" aria-label="' + esc(t('desktop.ecalc_reset')) + '">' + icon('reset') + '<span class="ec-btn-label">' + esc(t('desktop.ecalc_reset')) + '</span></button>';
        el.innerHTML = (header
            ? '<header class="ec-page-head"><h3 class="ec-title ec-finder-title" id="' + uid + '-title">' + esc(calc.name) + '</h3><div class="ec-actions">' + resetButton + '</div></header>'
            : '<header class="ec-page-head"><h2 class="ec-title" id="' + uid + '-title">' + esc(calc.name) + '</h2><div class="ec-actions">'
            + '<button type="button" class="ec-btn" data-action="favorite" aria-pressed="false">' + icon('star') + '<span class="ec-btn-label" data-label="favorite"></span></button>'
            + '<button type="button" class="ec-btn" data-action="copy" title="' + esc(t('desktop.ecalc_copy_results')) + '" aria-label="' + esc(t('desktop.ecalc_copy_results')) + '">' + icon('copy') + '<span class="ec-btn-label" data-label="copy">' + esc(t('desktop.ecalc_copy_results')) + '</span></button>'
            + resetButton + '</div></header>')
            + '<div class="ec-result-stale" data-result-stale role="status" aria-live="polite" hidden>' + esc(t('desktop.ecalc_result_stale')) + '</div>'
            + (shownChoices.length ? '<div class="ec-choices">' + shownChoices.map(choiceMarkup).join('') + '</div>' : '')
            + '<div class="ec-main"' + (formulas.length || chart ? '' : ' data-solo="true"') + '><section class="ec-stage" aria-label="' + esc(t('desktop.ecalc_inputs')) + '">'
            + (spec ? '<div class="ec-sch-wrap" style="--ec-w:' + spec.w + ';--ec-ar:' + spec.w + '/' + spec.h + '"><div class="ec-sch-art"></div><div class="ec-chips"></div></div>' : '')
            + '<div class="ec-fields"></div></section>'
            + (formulas.length || chart ? '<section class="ec-math-card"><div class="ec-formulas">' + formulas.map((_, index) => '<div class="ec-formula" data-line="' + index + '"><div class="ec-math" data-math="formula"></div><div class="ec-math ec-live" data-math="live"></div></div>').join('') + '</div>'
                + (chart ? '<div class="ec-chart" data-block="chart" hidden><h3>' + esc(t('desktop.ecalc_chart')) + '</h3><div class="ec-chart-art"></div></div>' : '') + '</section>' : '') + '</div>'
            + (comboVar ? '<section class="ec-block ec-combos" data-block="combos" hidden><h3 data-label="combos"></h3><div class="ec-combo-wrap"></div></section>' : '')
            + '<div class="ec-below">' + (header ? '' : '<section class="ec-block" data-block="eseries"><h3 data-label="eseries"></h3><ul class="ec-rows" data-rows="eseries"></ul></section>')
            + '<section class="ec-block" data-block="derived"><h3>' + esc(t('desktop.ecalc_derived')) + '</h3><ul class="ec-rows" data-rows="derived"></ul></section></div>'
            + '<ul class="ec-warnings" aria-label="' + esc(t('desktop.ecalc_warnings')) + '"></ul>'
            + (header ? '' : '<details class="ec-doc"><summary>' + esc(t('desktop.ecalc_explanation')) + '</summary><div class="ec-doc-body">' + docMarkup + '<p class="ec-source"><strong>' + esc(t('desktop.ecalc_source')) + ':</strong> ' + esc(calc.source || '') + '</p></div></details>');

        const chipsEl = el.querySelector('.ec-chips'), fieldsEl = el.querySelector('.ec-fields'), artEl = el.querySelector('.ec-sch-art');
        const chartBlock = el.querySelector('[data-block="chart"]'), chartArt = el.querySelector('.ec-chart-art');
        const combosBlock = el.querySelector('[data-block="combos"]'), combosWrap = el.querySelector('.ec-combo-wrap');
        const eseriesBlock = el.querySelector('[data-block="eseries"]');
        for (const v of calc.vars) {
            const holder = document.createElement('div');
            holder.innerHTML = fieldMarkup(v);
            const root = holder.firstElementChild, anchor = anchors.get(v.id);
            if (anchor && chipsEl) {
                root.dataset.side = anchor.side || 'right';
                root.style.setProperty('--ax', String(Math.round(anchor.x / spec.w * 10000) / 100));
                root.style.setProperty('--ay', String(Math.round(anchor.y / spec.h * 10000) / 100));
                chipsEl.appendChild(root);
            } else {
                fieldsEl.appendChild(root);
            }
            const refs = { v, root, input: root.querySelector('.ec-input'), select: root.querySelector('.ec-unit'), lock: root.querySelector('.ec-lock'), msg: root.querySelector('.ec-field-msg') };
            if (refs.select) refs.select.value = unitOf(v.id);
            fields.set(v.id, refs);
        }
        if (fieldsEl && !fieldsEl.children.length) fieldsEl.remove();
        if (spec && !chipsEl.children.length) chipsEl.remove();
        function drawSchematic() {
            if (spec && artEl) artEl.innerHTML = Symbols.svg(spec, { standard: store.prefs().symbols, label: calc.name });
        }
        drawSchematic();

        // ---- painting ------------------------------------------------------------------------------------------

        function compute() {
            const read = S.readInputs(calc, state, units, unitOf);
            parseErrors = read.errors;
            result = S.solve(calc, read.values, state.choices, units);
        }

        function paintField(refs, keep) {
            const v = refs.v, isInput = has(state.inputs, v.id) && v.input !== false, locked = state.locked.includes(v.id);
            const value = result.values[v.id];
            // The verdict of the solver (computed, undetermined, out of range) does not apply to a field that the selected
            // option does not use; only a text the user typed that cannot be read still says so.
            const unused = ignoredIds().has(v.id);
            const code = typing[v.id] || parseErrors[v.id] || (unused ? '' : result.errors[v.id]) || '';
            const stale = hasInvalidDraft();
            refs.root.dataset.state = code === 'undetermined' ? 'pending' : code ? 'error' : stale && !isInput && finite(value) ? 'stale' : isInput || unused ? 'input' : 'computed';
            refs.root.dataset.unused = unused ? 'true' : 'false';
            if (unused) refs.root.title = t('desktop.ecalc_unused_field'); else refs.root.removeAttribute('title');
            refs.root.dataset.locked = locked ? 'true' : 'false';
            if (refs.lock) {
                refs.lock.hidden = !isInput;
                refs.lock.setAttribute('aria-pressed', locked ? 'true' : 'false');
                const lockLabel = locked ? t('desktop.ecalc_unlock') : t('desktop.ecalc_lock');
                refs.lock.setAttribute('aria-label', lockLabel);
                refs.lock.title = lockLabel;
            }
            refs.input.readOnly = v.input === false;
            refs.input.setAttribute('aria-invalid', code && code !== 'undetermined' ? 'true' : 'false');
            refs.msg.textContent = errorText(code, v);
            const focused = refs.input.ownerDocument.activeElement === refs.input;
            if (focused && keep) return;
            let text;
            if (typing[v.id] === 'parse' || typing[v.id] === 'radix-range') text = refs.input.value;
            else if (focused) text = isInput ? state.inputs[v.id] : finite(value) ? display(v, value, unitOf(v.id)) : '';
            else if (isInput && !parseErrors[v.id]) text = display(v, value, unitOf(v.id));
            else if (isInput) text = state.inputs[v.id];
            else text = finite(value) ? display(v, value, unitOf(v.id)) : '';
            if (refs.input.value !== text) refs.input.value = text;
        }

        const labelOf = name => {
            const entry = varById.get(name) || derivedById.get(name);
            return entry ? entry.label || name : '';
        };
        function typesetContext(live) {
            const consts = S.choiceConsts(calc, state.choices);
            const ctx = { labelOf, constOf: name => (has(consts, name) ? comma(units.fmtSig(consts[name], 4)) : undefined) };
            if (live) {
                ctx.valueOf = name => {
                    const entry = varById.get(name) || derivedById.get(name);
                    const value = entry && result ? result.values[name] : NaN;
                    if (!entry || !finite(value)) return null;
                    const text = display(entry, value, derivedById.has(name) ? entry.unit || '' : unitOf(name));
                    return { html: esc(text), prec: text.startsWith('-') ? 2 : /\s/.test(text) ? 3 : 6 };
                };
            }
            return ctx;
        }
        function paintFormulas(withFormula) {
            const lines = el.querySelectorAll('.ec-formula');
            formulas.forEach((ast, index) => {
                if (withFormula) lines[index].querySelector('[data-math="formula"]').innerHTML = Typeset.formulaHTML(ast, typesetContext(false));
                lines[index].querySelector('[data-math="live"]').innerHTML = Typeset.liveHTML(ast, typesetContext(true));
            });
        }

        function percent(dev) {
            const size = Math.abs(dev);
            if (size < 0.05) return comma('0.0 %');
            return comma((dev > 0 ? '+' : '−') + (size < 10 ? size.toFixed(1) : size.toFixed(0)) + ' %');
        }
        function paintResults() {
            const series = store.prefs().eseries;
            const unused = ignoredIds();
            // A header has no E-series block.
            const eRows = !eseriesBlock ? '' : calc.vars.filter(v => v.eseries && !unused.has(v.id)).map(v => {
                const value = result.values[v.id], near = Number.isFinite(value) && value > 0 && !Array.isArray(value) ? core.eseries.nearest(series, value) : null;
                if (!near) return '';
                const tone = Math.abs(near.dev) < 1 ? 'ok' : Math.abs(near.dev) >= 5 ? 'warn' : 'mid';
                return '<li><span class="ec-row-name">' + Typeset.labelHTML(v.label || v.id) + '</span><span class="ec-row-val">' + esc(display(v, near.value, unitOf(v.id))) + '</span><span class="ec-row-dev" data-tone="' + tone + '">' + esc(percent(near.dev)) + '</span></li>';
            }).join('');
            if (eseriesBlock) {
                eseriesBlock.hidden = !eRows;
                el.querySelector('[data-rows="eseries"]').innerHTML = eRows;
                el.querySelector('[data-label="eseries"]').textContent = t('desktop.ecalc_eseries_nearest', { series });
            }
            const dRows = calc.derived.map(item => {
                const value = result.values[item.id];
                return '<li><span class="ec-row-name" title="' + esc(item.name || '') + '">' + Typeset.labelHTML(item.label || item.id) + '</span><span class="ec-row-val">'
                    + (finite(value) ? esc(display(item, value, item.unit || '')) : '–') + '</span></li>';
            }).join('');
            el.querySelector('[data-block="derived"]').hidden = !dRows;
            el.querySelector('[data-rows="derived"]').innerHTML = dRows;
            el.querySelector('.ec-warnings').innerHTML = result.warnings.map(index => '<li>' + icon('warning') + '<span>' + esc(calc.checks[index].warn) + '</span></li>').join('');
        }

        // The standard-value combinations of the target of a `finder: combine` calculator for the E series of the settings:
        // the nearest single value, then the best series and the best parallel pairs, each with its deviation. Finding them
        // takes up to a few hundred milliseconds in the finest series, so the search waits for a pause in the typing and is
        // not repeated while series and target stay the same (a change of the digits only draws the texts again). A pending
        // search is dropped on every call: the key it was started for may be stale by now (E24 -> E48 -> E24, or typing a
        // digit and deleting it) and would draw the wrong table over the shown one; only a key that differs from the shown
        // one starts a search.
        function paintCombos() {
            if (!combosBlock) return;
            clearTimeout(comboTimer);
            const series = store.prefs().eseries, target = result.values[comboVar.id], key = series + '|' + target;
            if (!(Number.isFinite(target) && target > 0)) {
                comboKey = '';
                combos = { series, list: [] };
            } else if (key !== comboKey) {
                comboTimer = setTimeout(() => {
                    comboKey = key;
                    let list = [];
                    try { list = typeof core.eseries.combine === 'function' ? core.eseries.combine(series, target, COMBO_LIMIT) || [] : []; } catch (error) { list = []; }
                    combos = { series, list };
                    drawCombos();
                }, COMBO_PAUSE_MS);
                return;
            }
            drawCombos();
        }
        function drawCombos() {
            const { series, list } = combos;
            combosBlock.hidden = !list.length;
            if (!list.length) return;
            const show = x => esc(display(comboVar, x, ''));
            const rowOf = combo => {
                const size = Math.abs(combo.devPct), tone = size < 1 ? 'ok' : size >= 5 ? 'warn' : 'mid';
                const parts = combo.kind === 'single' ? '–' : show(combo.r1) + (combo.kind === 'series' ? ' + ' : ' ∥ ') + show(combo.r2);
                return '<tr><th scope="row" class="ec-combo-parts">' + parts + '</th><td class="ec-row-val">' + show(combo.value) + '</td><td class="ec-row-dev" data-tone="' + tone + '">' + esc(percent(combo.devPct)) + '</td></tr>';
            };
            const groups = [['single', 'desktop.ecalc_combo_single'], ['series', 'desktop.ecalc_combo_series'], ['parallel', 'desktop.ecalc_combo_parallel']];
            const body = groups.map(([kind, key]) => {
                const rows = list.filter(combo => combo.kind === kind);
                return rows.length ? '<tbody data-kind="' + kind + '"><tr class="ec-combo-group"><th scope="rowgroup" colspan="3">' + esc(t(key)) + '</th></tr>' + rows.map(rowOf).join('') + '</tbody>' : '';
            }).join('');
            const title = t('desktop.ecalc_combos', { series });
            combosBlock.querySelector('[data-label="combos"]').textContent = title;
            combosWrap.innerHTML = '<table class="ec-combo-table"><thead><tr><th scope="col" class="ec-sr">' + esc(title) + '</th><th scope="col">' + esc(t('desktop.ecalc_combo_value')) + '</th><th scope="col">' + esc(t('desktop.ecalc_combo_deviation')) + '</th></tr></thead>' + body + '</table>';
        }

        // The chart of y over x from 0 to `to`, every other quantity held at the value on the page. It exists only while x,
        // the end of the range and everything y needs besides x are known. Returns {spec, sample} for ECalcChart.svg, or null.
        function chartData() {
            if (!chart || !window.ECalcChart) return null;
            const xv = varById.get(chart.x), yv = varById.get(chart.y) || derivedById.get(chart.y);
            if (!xv || !yv || xv.list || yv.list) return null;
            const consts = S.choiceConsts(calc, state.choices), env = Object.assign({}, consts), known = new Set(Object.keys(consts));
            for (const [name, value] of Object.entries(result.values)) {
                if (finite(value)) { env[name] = value; known.add(name); }
            }
            const rule = calc.rules.find(entry => entry.target === chart.y), alts = rule ? rule.alts : derivedById.has(chart.y) ? derivedById.get(chart.y).alts : [];
            if (!alts.some(alt => core.expr.deps(core.expr.parseCached(alt)).every(name => name === chart.x || known.has(name)))) return null;
            let to;
            try {
                const ast = core.expr.parseCached(chart.to);
                if (!core.expr.deps(ast).every(name => known.has(name))) return null;
                to = core.expr.evaluate(ast, env);
            } catch (error) {
                return null;
            }
            if (!(to > 0) || !Number.isFinite(to)) return null;
            const base = {};
            for (const v of calc.vars) if (v.id !== chart.x && v.id !== chart.y && finite(result.values[v.id])) base[v.id] = result.values[v.id];
            const sample = x => S.solve(calc, Object.assign({}, base, { [chart.x]: x }), state.choices, units).values[chart.y];
            const digits = Math.min(sig(), TICK_DIGITS);
            const tick = (entry, unitId) => value => comma(units.format(value, entry.dim, unitId, digits) || units.format(value, entry.dim, '', digits));
            const plainLabel = entry => String(entry.label || entry.id).replace('_', '');
            const x = result.values[chart.x], y = result.values[chart.y];
            return {
                sample,
                spec: {
                    xMax: to, samples: chart.samples, label: t('desktop.ecalc_chart') + ': ' + plainLabel(yv) + '(' + plainLabel(xv) + ')',
                    xLabel: xv.label || xv.id, yLabel: yv.label || yv.id,
                    fmtX: tick(xv, unitOf(chart.x)), fmtY: tick(yv, varById.has(chart.y) ? unitOf(chart.y) : yv.unit || ''),
                    point: Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null
                }
            };
        }
        function paintChart() {
            if (!chartBlock) return;
            const data = hasInvalidDraft() ? null : chartData(), markup = data ? window.ECalcChart.svg(data.spec, data.sample) : '';
            chartBlock.hidden = !markup;
            chartArt.innerHTML = markup;
        }

        function paintChoices() {
            for (const choice of calc.choices || []) {
                for (const radio of el.querySelectorAll('[data-choice="' + choice.id + '"] input')) radio.checked = radio.value === state.choices[choice.id];
            }
        }
        function paintActions() {
            const favorite = store.isFavorite(calc.id), button = el.querySelector('[data-action="favorite"]');
            if (!button) return;
            button.setAttribute('aria-pressed', favorite ? 'true' : 'false');
            button.querySelector('[data-label]').textContent = favoriteLabel();
            button.title = favoriteLabel();
            button.setAttribute('aria-label', favoriteLabel());
        }

        function paint(editing) {
            compute();
            const stale = hasInvalidDraft();
            el.dataset.resultsStale = String(stale);
            el.querySelector('[data-result-stale]').hidden = !stale;
            const copy = el.querySelector('[data-action="copy"]');
            if (copy) copy.disabled = stale;
            for (const refs of fields.values()) paintField(refs, refs.v.id === editing);
            paintFormulas(false);
            paintResults();
            paintCombos();
            paintChart();
            if (header && typeof header.onResult === 'function') header.onResult(result);
        }

        // ---- events --------------------------------------------------------------------------------------------

        function readText(v, text, unitId) {
            return v.list ? units.parseList(text, v.dim, unitId) : units.parse(text, v.dim, unitId);
        }
        function commitText(refs) {
            const v = refs.v, text = refs.input.value;
            clearTimeout(timers.get(v.id));
            timers.delete(v.id);
            try {
                readText(v, text, unitOf(v.id));
            } catch (error) {
                typing[v.id] = error.kind === 'radix-range' ? 'radix-range' : 'parse';
                paint(v.id);
                return;
            }
            delete typing[v.id];
            if (has(state.inputs, v.id) && state.inputs[v.id] === text) { paint(v.id); return; }
            const next = S.applyEdit(calc, state, v.id, text, units, unitOf, result.values);
            // A locked field stays an input: when it would have to give way the edit is refused and says so.
            if (next === state) { typing[v.id] = 'locked'; paint(v.id); return; }
            state = next;
            persist();
            paint(v.id);
        }

        el.addEventListener('input', event => {
            const refs = event.target.classList.contains('ec-input') ? fields.get(event.target.closest('.ec-field').dataset.var) : null;
            if (!refs || refs.v.input === false) return;
            clearTimeout(timers.get(refs.v.id));
            timers.set(refs.v.id, setTimeout(() => commitText(refs), TYPING_PAUSE_MS));
        });
        el.addEventListener('focusin', event => {
            if (!event.target.classList.contains('ec-input')) return;
            const refs = fields.get(event.target.closest('.ec-field').dataset.var);
            if (has(state.inputs, refs.v.id) && !typing[refs.v.id]) refs.input.value = state.inputs[refs.v.id];
            refs.input.select();
        });
        el.addEventListener('focusout', event => {
            if (!event.target.classList.contains('ec-input')) return;
            const refs = fields.get(event.target.closest('.ec-field').dataset.var);
            if (timers.has(refs.v.id)) commitText(refs);
            const issue = typing[refs.v.id];
            if (issue && (!isRadix(refs.v) || issue === 'locked')) {
                delete typing[refs.v.id];
                paint();
            } else {
                paintField(refs, false);
            }
        });
        el.addEventListener('keydown', event => {
            if (event.key === 'Enter' && event.target.classList.contains('ec-input')) event.target.blur();
        });
        el.addEventListener('change', event => {
            const target = event.target;
            if (target.classList.contains('ec-unit')) {
                const refs = fields.get(target.closest('.ec-field').dataset.var), v = refs.v;
                let exact = null;
                if (has(state.inputs, v.id)) {
                    try { exact = readText(v, state.inputs[v.id], unitOf(v.id)); } catch (error) { exact = null; }
                }
                if (exact !== null) {
                    const text = S.exactText(v, exact, units, () => target.value);
                    state = Object.assign({}, state, { inputs: Object.assign({}, state.inputs, { [v.id]: text }) });
                    persist();
                }
                // setUnit commits the pending input and its new unit in the same storage write.
                store.setUnit(calc.id, v.id, target.value || 'auto');
                delete typing[v.id];
                paint();
            } else if (target.type === 'radio' && target.closest('.ec-choice')) {
                const id = target.closest('.ec-choice').dataset.choice;
                state = Object.assign({}, state, { choices: Object.assign({}, state.choices, { [id]: target.value }) });
                persist();
                paintFormulas(true);
                paint();
            }
        });

        function plainText() {
            const lines = [calc.name], unused = ignoredIds();
            for (const v of calc.vars) {
                if (unused.has(v.id)) continue;
                const value = result.values[v.id];
                if (finite(value)) lines.push((v.label || v.id) + ' = ' + display(v, value, unitOf(v.id)));
            }
            for (const item of calc.derived) {
                const value = result.values[item.id];
                if (finite(value)) lines.push((item.label || item.id) + ' = ' + display(item, value, item.unit || ''));
            }
            return lines.join('\n');
        }
        el.addEventListener('click', event => {
            const button = event.target.closest('[data-action]');
            if (!button || !el.contains(button)) return;
            const action = button.dataset.action;
            if (action === 'lock') {
                state = S.toggleLock(state, button.closest('.ec-field').dataset.var);
                persist();
                paint();
            } else if (action === 'favorite') {
                store.toggleFavorite(calc.id);
                paintActions();
                if (options.onFavorite) options.onFavorite(calc.id);
            } else if (action === 'reset') {
                state = pinned(S.defaultState(calc, units, unitOf));
                typing = {};
                persist();
                paintChoices();
                paintFormulas(true);
                paint();
            } else if (action === 'copy') {
                copyText(plainText());
                const label = button.querySelector('[data-label]');
                button.dataset.done = 'true';
                label.textContent = t('desktop.ecalc_copied');
                button.title = t('desktop.ecalc_copied');
                clearTimeout(copyTimer);
                copyTimer = setTimeout(() => {
                    delete button.dataset.done;
                    label.textContent = t('desktop.ecalc_copy_results');
                    button.title = t('desktop.ecalc_copy_results');
                }, 1600);
            }
        });

        // The split layout needs room for the formula next to the stage; the fields sit on the schematic only when the
        // stage is at least as wide as the drawing (so the chips never crowd), otherwise they are listed under it. The
        // shell calls this whenever the page host changes its size (a page must not observe itself: its own layout
        // changes its height).
        function layout() {
            const width = el.clientWidth;
            if (!width) return;
            const need = spec ? spec.w * Symbols.GRID + STAGE_INSET : 0;
            el.dataset.layout = (spec ? width >= need + FORMULA_COLUMN : width >= NARROW_BELOW) ? 'split' : 'stack';
            el.dataset.narrow = width < NARROW_BELOW ? 'true' : 'false';
            if (spec) el.dataset.chips = width >= need ? 'anchored' : 'listed';
        }

        paintChoices();
        paintActions();
        paintFormulas(true);
        paint();

        return {
            el,
            layout,
            // The settings changed (digits, E-series, symbol standard): draw everything again.
            refresh() {
                drawSchematic();
                paintActions();
                paintFormulas(true);
                paint();
            },
            focusFirst() {
                const first = [...fields.values()].find(refs => has(state.inputs, refs.v.id));
                if (first) first.input.focus();
            },
            dispose() {
                for (const timer of timers.values()) clearTimeout(timer);
                timers.clear();
                clearTimeout(copyTimer);
                clearTimeout(comboTimer);
                store.flush();
            }
        };
    }

    window.ECalcCalcPage = { create, launchState, unitFor, unitChoices, copyText };
})();
