/* ECalc pinout page: the title with favorite and "Copy pinout", the short description, the variant selector (an item with
   `variants`), the view toggle (plug / socket, only for a shape that has two views, with the fixed caption "looking at the
   mating face"), the drawing of ECalcPinoutDraw, the legend of the pin types in use, the detail panel of the selected pin
   (aria-live="polite") and the pin table: number, name, function, type chip, wire swatch (the column is hidden when no pin of
   the variant has a wire) and notes. The table stands beside the drawing when the page is wide and under it when it is narrow.
   A pin is found from both sides: hovering a contact or a row highlights both, a click selects (the row of the selected pin is
   scrolled into view inside the table area, never the page). A hovered contact shows its details in the panel; a hovered row
   does not, because its cells say the same and the height of the panel would move the rows under the pointer. The drawing is pointer-only (role="img", aria-hidden pins); the
   keyboard path is the button in the first cell of every row. The filter box matches number, name, function, type name, wire
   name and notes, dims the other contacts and hides the other rows. The variant and the view are remembered per item
   (store.saveCalc(item.id, {choices: {variant, view}})).
   The key data ("Kenndaten", section.ec-pin-specs, between the drawing with its table and the notes) shows the `specs` of the
   item, or of the shown variant (the list is already the effective one: no merging here): one table per non-empty section
   (info, limit, char) with the parameter (symbol and name), the value and the condition (the column is left out when no spec of
   the section has one). A value is composed by specValue(): a text, a plain limit ("45 V"), one bound of a characteristic with
   its prefix ("max. 800"), "min ... max" and "(typ. x)"; numbers go through options.units.format(v, dim, unit, 9) (the digits
   of a transcribed table cell) with the decimal comma of the table pages.
   options: {item, units, store, t, icon, uid, decimalComma, onFavorite, pinTypes, wires} (the options object of every page creator,
   see ecalc-shell.js; pinTypes and wires are `pin_types` and `wires` of the catalog); returns {el, layout, refresh, focusFilter,
   dispose}. Publishes window.ECalcPinoutPage = { create, specValue, specGroups, SPEC_SIG }. */
(function () {
    'use strict';

    const Typeset = window.ECalcTypeset, esc = Typeset.escape;
    const NARROW_BELOW = 820; // under this width the table stands under the drawing and the buttons show their icon only
    // The drawing is shown between these scales of its natural size (1 unit = 1 px): a small connector is enlarged, a dense one is
    // shrunk to the width of its host but never below MIN_SCALE, below that it scrolls inside its own area (the page never does).
    const MIN_SCALE = 0.72, MAX_SCALE = 1.6, TALL = 640;
    const COPIED_MS = 1600;
    const oneLine = text => String(text == null ? '' : text).replace(/[\t\r\n]+/g, ' ');
    const SPEC_SIG = 9; // the digits of a transcribed table cell (TRANSCRIBED_SIG of ecalc-table-page.js): the shortest decimal prints
    const SPEC_SECTIONS = ['info', 'limit', 'char'];
    const isNumber = value => typeof value === 'number' && Number.isFinite(value);

    // "min ... max" of two formatted numbers: the unit that both end with is written once ("-55 ... 150 \u00b0C").
    function spanText(low, high) {
        const split = text => { const at = text.indexOf(' '); return at < 0 ? [text, ''] : [text.slice(0, at), text.slice(at + 1)]; };
        const [lowNumber, lowUnit] = split(low), [highNumber, highUnit] = split(high);
        return lowUnit === highUnit ? lowNumber + ' \u2026 ' + highNumber + (highUnit ? ' ' + highUnit : '') : low + ' \u2026 ' + high;
    }
    // The tables of the key data: the non-empty sections in the order info, limit, char, each with its rows (spec and value text)
    // and whether it has a condition column (only when some spec of the section has a condition).
    function specGroups(list, format, t) {
        return SPEC_SECTIONS.map(section => {
            const rows = list.filter(spec => spec && spec.section === section);
            return { section, conditions: rows.some(spec => spec.cond), rows: rows.map(spec => ({ spec, value: specValue(spec, format, t) })) };
        }).filter(group => group.rows.length);
    }
    // The value cell of one spec. format(number, spec) -> text (units and decimal comma); t gives min., typ. and max.
    function specValue(spec, format, t) {
        if (spec.text !== null && spec.text !== undefined && spec.text !== '') return String(spec.text);
        const lo = isNumber(spec.min) ? format(spec.min, spec) : '', ty = isNumber(spec.typ) ? format(spec.typ, spec) : '', hi = isNumber(spec.max) ? format(spec.max, spec) : '';
        if (lo && hi) return spanText(lo, hi) + (ty ? ' (' + t('desktop.ecalc_spec_typ') + ' ' + ty + ')' : '');
        const given = [[t('desktop.ecalc_spec_min'), lo], [t('desktop.ecalc_spec_typ'), ty], [t('desktop.ecalc_spec_max'), hi]].filter(entry => entry[1]);
        if (given.length === 1 && spec.section === 'limit') return given[0][1];
        return given.map(entry => entry[0] + ' ' + entry[1]).join(', ');
    }

    function create(options) {
        const { item, store, t, icon, uid } = options;
        const Draw = window.ECalcPinoutDraw;
        const shape = item.shape || {};
        const typeInfo = new Map((options.pinTypes || []).map(type => [type.id, type]));
        const wireInfo = new Map((options.wires || []).map(wire => [wire.id, wire]));
        const typeName = id => (typeInfo.get(id) || {}).name || id;
        const wireName = id => (wireInfo.get(id) || {}).name || id;
        const variants = Array.isArray(item.variants) ? item.variants : [];
        const units = options.units;
        const comma = text => (options.decimalComma ? text.replace(/(\d)\.(\d)/g, '$1,$2') : text);
        const twoViews = !!item.views && (shape.type === 'rows' || shape.type === 'circular');
        const saved = (store.calcState(item.id) || {}).choices || {};
        const st = {
            variant: variants.some(v => v.id === saved.variant) ? saved.variant : (variants[0] ? variants[0].id : ''),
            view: twoViews && (saved.view === 'plug' || saved.view === 'socket') ? saved.view : (shape.drawn === 'socket' ? 'socket' : 'plug'),
            selected: '', hover: '', peek: '', query: ''
        };
        let copyTimer = 0;
        const pinsNow = () => {
            if (!variants.length) return Array.isArray(item.pins) ? item.pins : [];
            return (variants.find(v => v.id === st.variant) || variants[0]).pins || [];
        };
        const specsNow = () => {
            const own = variants.length ? (variants.find(v => v.id === st.variant) || variants[0]) : item;
            const list = Array.isArray(own.specs) ? own.specs : (Array.isArray(item.specs) ? item.specs : []);
            return list.filter(spec => spec && SPEC_SECTIONS.includes(spec.section));
        };
        const specNumber = (value, spec) => {
            if (!units) return comma(String(value));
            const text = units.format(value, spec.dim, spec.unit || '', SPEC_SIG) || units.format(value, spec.dim, '', SPEC_SIG) || String(value);
            return comma(text);
        };
        const specTitle = section => (section === 'info' ? t('desktop.ecalc_spec_info') : section === 'limit' ? t('desktop.ecalc_spec_limits') : t('desktop.ecalc_spec_chars'));
        const favoriteLabel = () => (store.isFavorite(item.id) ? t('desktop.ecalc_favorite_remove') : t('desktop.ecalc_favorite_add'));
        const paragraphs = text => String(text || '').split(/\n{2,}/).filter(part => part.trim()).map(part => '<p>' + esc(part.trim()) + '</p>').join('');
        const swatch = (type) => {
            const info = typeInfo.get(type) || {};
            return '<svg class="ec-pin-swatch" data-type="' + esc(type) + '" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><rect x="1" y="1" width="10" height="10" rx="2.5" fill="' + esc(Draw.safeColor(info.hex) || '#9e9e9e') + '"/></svg>';
        };
        const wireSwatch = id => {
            const info = wireInfo.get(id) || {}, base = Draw.safeColor(info.hex), stripe = Draw.safeColor(info.stripe);
            if (!base) return '';
            return '<svg class="ec-wire-swatch" data-wire="' + esc(id) + '" viewBox="0 0 24 10" aria-hidden="true" focusable="false"><rect class="ec-wire-base" x="1" y="1" width="22" height="8" rx="3" fill="' + base + '"/>'
                + (stripe ? '<rect class="ec-wire-stripe" x="1" y="4" width="22" height="2.4" fill="' + stripe + '"/>' : '') + '</svg>';
        };

        // ---- markup --------------------------------------------------------------------------------------------
        const el = document.createElement('article');
        el.className = 'ec-page ec-pinout-page';
        el.dataset.pinout = item.id;
        el.dataset.narrow = 'false';
        el.tabIndex = -1;
        el.setAttribute('aria-labelledby', uid + '-title');
        const choice = (name, legend, entries, current, extra) => '<fieldset class="ec-choice" data-choice="' + name + '"><legend>' + esc(legend) + '</legend><div class="ec-seg">'
            + entries.map(entry => '<label><input type="radio" name="' + uid + '-' + name + '" value="' + esc(entry.value) + '"' + (entry.value === current ? ' checked' : '') + '><span>' + esc(entry.label) + '</span></label>').join('') + '</div>' + (extra || '') + '</fieldset>';
        const controls = (variants.length ? choice('variant', t('desktop.ecalc_pin_variant'), variants.map(v => ({ value: v.id, label: v.name })), st.variant) : '')
            + (twoViews ? choice('view', t('desktop.ecalc_pin_view'), [{ value: 'plug', label: item.views.plug }, { value: 'socket', label: item.views.socket }], st.view, '<span class="ec-pin-face">' + esc(t('desktop.ecalc_pin_face')) + '</span>') : '');
        el.innerHTML = '<header class="ec-page-head"><h2 class="ec-title" id="' + uid + '-title">' + esc(item.name) + '</h2><div class="ec-actions">'
            + '<button type="button" class="ec-btn" data-action="favorite" aria-pressed="false">' + icon('star') + '<span class="ec-btn-label" data-label="favorite"></span></button>'
            + '<button type="button" class="ec-btn" data-action="copy" title="' + esc(t('desktop.ecalc_pin_copy')) + '" aria-label="' + esc(t('desktop.ecalc_pin_copy')) + '">' + icon('copy') + '<span class="ec-btn-label" data-label="copy">' + esc(t('desktop.ecalc_pin_copy')) + '</span></button></div></header>'
            + (item.doc ? '<div class="ec-pin-doc">' + paragraphs(item.doc) + '</div>' : '')
            + (controls ? '<div class="ec-pin-controls">' + controls + '</div>' : '')
            + '<div class="ec-pin-main"><section class="ec-stage ec-pin-stage"><div class="ec-pin-art-host"></div><ul class="ec-pin-legend" aria-label="' + esc(t('desktop.ecalc_pin_legend')) + '"></ul>'
            + '<div class="ec-pin-detail" aria-live="polite"></div></section>'
            + '<section class="ec-table-wrap ec-pin-tablewrap"><div class="ec-table-bar"><label class="ec-filter">' + icon('search')
            + '<input class="ec-filter-input" type="search" autocomplete="off" spellcheck="false" maxlength="64" placeholder="' + esc(t('desktop.ecalc_pin_filter')) + '" aria-label="' + esc(t('desktop.ecalc_pin_filter')) + '"><kbd class="ec-kbd">/</kbd></label>'
            + '<span class="ec-table-count" role="status" aria-live="polite"></span></div>'
            + '<div class="ec-table-scroll ec-pin-scroll" role="region" tabindex="0" aria-label="' + esc(item.name) + '"><table class="ec-table ec-pin-table"><caption class="ec-sr">' + esc(item.name) + '</caption><thead></thead><tbody></tbody></table></div></section></div>'
            + '<section class="ec-pin-specs" aria-labelledby="' + uid + '-specs" hidden><h3 id="' + uid + '-specs">' + esc(t('desktop.ecalc_spec_title')) + '</h3><p class="ec-pin-specs-note">' + esc(t('desktop.ecalc_spec_note')) + '</p><div class="ec-pin-specs-body"></div></section>'
            + (item.notes ? '<section class="ec-table-notes ec-pin-notes"><h3>' + esc(t('desktop.ecalc_table_notes')) + '</h3>' + paragraphs(item.notes) + '</section>' : '')
            + '<p class="ec-source"><strong>' + esc(t('desktop.ecalc_source')) + ':</strong> ' + esc(item.source || '') + '</p>';

        const hostEl = el.querySelector('.ec-pin-art-host'), legendEl = el.querySelector('.ec-pin-legend'), detailEl = el.querySelector('.ec-pin-detail');
        const filterEl = el.querySelector('.ec-filter-input'), countEl = el.querySelector('.ec-table-count');
        const specsEl = el.querySelector('.ec-pin-specs'), specsBody = el.querySelector('.ec-pin-specs-body');
        const scrollEl = el.querySelector('.ec-pin-scroll'), headEl = el.querySelector('thead'), bodyEl = el.querySelector('tbody');

        // ---- filter, rows ---------------------------------------------------------------------------------------
        const hasWire = () => pinsNow().some(pin => pin.wire);
        const haystack = pin => [pin.number, pin.name, pin.function, typeName(pin.type), pin.wire ? wireName(pin.wire) : '', pin.notes].join('\n').toLowerCase();
        const visiblePins = () => {
            const needle = st.query.trim().toLowerCase();
            return pinsNow().filter(pin => !needle || haystack(pin).includes(needle));
        };

        function renderTable() {
            const wires = hasWire();
            el.dataset.hasWire = wires ? 'true' : 'false';
            headEl.innerHTML = '<tr><th scope="col">' + esc(t('desktop.ecalc_pin_number')) + '</th><th scope="col">' + esc(t('desktop.ecalc_pin_name')) + '</th><th scope="col">' + esc(t('desktop.ecalc_pin_function')) + '</th>'
                + '<th scope="col">' + esc(t('desktop.ecalc_pin_type')) + '</th>' + (wires ? '<th scope="col">' + esc(t('desktop.ecalc_pin_wire')) + '</th>' : '') + '<th scope="col">' + esc(t('desktop.ecalc_pin_notes')) + '</th></tr>';
            const shown = visiblePins();
            bodyEl.innerHTML = shown.length ? shown.map(pin => '<tr data-pin="' + esc(pin.number) + '" data-type="' + esc(pin.type) + '"><th scope="row"><button type="button" class="ec-pin-rowbtn" aria-pressed="false" aria-label="' + esc(t('desktop.ecalc_pin_select', { number: pin.number })) + '">' + esc(pin.number) + '</button></th>'
                + '<td class="ec-pin-cell-name">' + esc(pin.name) + '</td><td>' + esc(pin.function) + '</td>'
                + '<td><span class="ec-pin-chip" data-type="' + esc(pin.type) + '">' + swatch(pin.type) + '<span>' + esc(typeName(pin.type)) + '</span></span></td>'
                + (wires ? '<td>' + (pin.wire ? '<span class="ec-pin-wire">' + wireSwatch(pin.wire) + '<span>' + esc(wireName(pin.wire)) + '</span></span>' : '') + '</td>' : '')
                + '<td class="ec-pin-cell-notes">' + esc(pin.notes || '') + '</td></tr>').join('')
                : '<tr class="ec-table-empty"><td colspan="' + (wires ? 6 : 5) + '">' + esc(t('desktop.ecalc_pin_no_match')) + '</td></tr>';
            const total = pinsNow().length;
            countEl.textContent = st.query.trim() ? t('desktop.ecalc_pin_rows_filtered', { shown: shown.length, total }) : t('desktop.ecalc_pin_rows', { total });
        }

        function renderSpecs() {
            const list = specsNow();
            specsEl.hidden = !list.length;
            specsBody.innerHTML = specGroups(list, specNumber, t).map(({ section, conditions, rows }) => {
                const head = '<tr><th scope="col">' + esc(t('desktop.ecalc_spec_param')) + '</th><th scope="col">' + esc(t('desktop.ecalc_spec_value')) + '</th>' + (conditions ? '<th scope="col">' + esc(t('desktop.ecalc_spec_cond')) + '</th>' : '') + '</tr>';
                const syms = rows.some(({ spec }) => spec.symbol);
                const wide = rows.some(({ spec }) => spec.symbol && spec.symbol.length >= 11);
                const body = rows.map(({ spec, value }) => '<tr data-param="' + esc(spec.param) + '"><th scope="row">' + (syms ? '<span class="ec-spec-pname"><span class="ec-spec-sym">' + (spec.symbol ? Typeset.labelHTML(spec.symbol) : '') + '</span> <span class="ec-spec-name">' + esc(spec.name) + '</span></span>' : '<span class="ec-spec-name">' + esc(spec.name) + '</span>') + '</th>'
                    + '<td class="ec-spec-value' + (spec.text ? ' ec-spec-text' : '') + '">' + esc(value) + '</td>' + (conditions ? '<td class="ec-spec-cond">' + esc(spec.cond || '') + '</td>' : '') + '</tr>').join('');
                return '<div class="ec-pin-spec-block" data-section="' + section + '"><div class="ec-pin-spec-scroll" role="region" tabindex="0" aria-label="' + esc(specTitle(section)) + '"><table class="ec-table ec-pin-spec-table" data-conditions="' + (conditions ? 'true' : 'false') + '" data-symbols="' + (syms ? (wide ? 'wide' : 'true') : 'false') + '"><caption class="ec-pin-spec-cap">' + esc(specTitle(section)) + '</caption><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div></div>';
            }).join('');
        }

        function renderLegend() {
            const used = [...new Set(pinsNow().map(pin => pin.type))];
            const order = (options.pinTypes || []).map(type => type.id);
            used.sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
            legendEl.innerHTML = used.map(type => '<li class="ec-pin-legend-item" data-type="' + esc(type) + '">' + swatch(type) + '<span>' + esc(typeName(type)) + '</span></li>').join('');
        }

        function renderDrawing() {
            const pins = pinsNow();
            const view = Draw.layout(shape, pins, { view: st.view });
            const types = {}, wires = {};
            for (const [id, info] of typeInfo) types[id] = { hex: info.hex, ink: info.ink };
            for (const [id, info] of wireInfo) wires[id] = { hex: info.hex, stripe: info.stripe };
            hostEl.innerHTML = Draw.svg({ layout: view, types, wires, uid, label: t('desktop.ecalc_pin_drawing', { name: item.name, count: pins.length }) });
            fitDrawing();
            paintFilter();
            paintMarks();
        }
        function fitDrawing() {
            const art = hostEl.querySelector('svg.ec-pin-art');
            if (!art || !hostEl.clientWidth) return;
            const box = art.viewBox.baseVal, scale = Math.max(MIN_SCALE, Math.min((hostEl.clientWidth - 8) / box.width, MAX_SCALE, Math.max(1, TALL / box.height)));
            art.setAttribute('width', String(Math.round(box.width * scale)));
            art.setAttribute('height', String(Math.round(box.height * scale)));
        }

        function renderDetail() {
            const pins = pinsNow();
            const pin = (st.peek && pins.find(entry => entry.number === st.peek)) || pins.find(entry => entry.number === st.selected);
            if (!pin) { detailEl.innerHTML = '<p class="ec-pin-hint">' + esc(t('desktop.ecalc_pin_pick')) + '</p>'; return; }
            detailEl.innerHTML = '<div class="ec-pin-detail-head" data-type="' + esc(pin.type) + '"><span class="ec-pin-detail-num">' + esc(pin.number) + '</span><strong class="ec-pin-detail-name">' + esc(pin.name) + '</strong></div>'
                + '<dl class="ec-pin-detail-rows"><dt>' + esc(t('desktop.ecalc_pin_function')) + '</dt><dd>' + esc(pin.function) + '</dd>'
                + '<dt>' + esc(t('desktop.ecalc_pin_type')) + '</dt><dd><span class="ec-pin-chip" data-type="' + esc(pin.type) + '">' + swatch(pin.type) + '<span>' + esc(typeName(pin.type)) + '</span></span></dd>'
                + (pin.wire ? '<dt>' + esc(t('desktop.ecalc_pin_wire')) + '</dt><dd><span class="ec-pin-wire">' + wireSwatch(pin.wire) + '<span>' + esc(wireName(pin.wire)) + '</span></span></dd>' : '')
                + (pin.notes ? '<dt>' + esc(t('desktop.ecalc_pin_notes')) + '</dt><dd>' + esc(pin.notes) + '</dd>' : '') + '</dl>';
        }

        // ---- highlight ------------------------------------------------------------------------------------------
        const pinGroups = () => el.querySelectorAll('g.ec-pin');
        function paintMarks() {
            for (const group of pinGroups()) {
                const number = group.getAttribute('data-pin');
                group.dataset.selected = number === st.selected ? 'true' : 'false';
                group.dataset.hover = number === st.hover ? 'true' : 'false';
            }
            for (const row of bodyEl.querySelectorAll('tr[data-pin]')) {
                const number = row.dataset.pin;
                row.dataset.selected = number === st.selected ? 'true' : 'false';
                row.dataset.hover = number === st.hover ? 'true' : 'false';
                row.querySelector('.ec-pin-rowbtn').setAttribute('aria-pressed', number === st.selected ? 'true' : 'false');
            }
        }
        function paintFilter() {
            const needle = st.query.trim().toLowerCase();
            const hit = new Set(visiblePins().map(pin => pin.number));
            for (const group of pinGroups()) group.dataset.dim = needle && !hit.has(group.getAttribute('data-pin')) ? 'true' : 'false';
        }
        // Puts the row in the middle of the table area when it is not visible there; only the area scrolls.
        function revealRow(row) {
            const area = scrollEl.getBoundingClientRect();
            if (!area.height || scrollEl.scrollHeight <= scrollEl.clientHeight) return;
            const head = headEl.getBoundingClientRect().height, box = row.getBoundingClientRect();
            if (box.top >= area.top + head && box.bottom <= area.bottom) return;
            scrollEl.scrollTop += (box.top - area.top) - Math.max(head, (area.height - box.height) / 2);
        }
        function select(number) {
            st.selected = st.selected === number ? '' : number;
            paintMarks();
            renderDetail();
            const row = st.selected ? bodyEl.querySelector('tr[data-pin="' + CSS.escape(st.selected) + '"]') : null;
            if (row) revealRow(row);
        }
        function hover(number) {
            if (st.hover === number) return;
            st.hover = number;
            paintMarks();
        }
        function peek(number) {
            if (st.peek === number) return;
            st.peek = number;
            renderDetail();
        }

        // ---- copy ------------------------------------------------------------------------------------------------
        function plainText() {
            const wires = hasWire();
            const head = [t('desktop.ecalc_pin_number'), t('desktop.ecalc_pin_name'), t('desktop.ecalc_pin_function'), t('desktop.ecalc_pin_type')].concat(wires ? [t('desktop.ecalc_pin_wire')] : [], [t('desktop.ecalc_pin_notes')]);
            const rows = visiblePins().map(pin => [pin.number, pin.name, pin.function, typeName(pin.type)].concat(wires ? [pin.wire ? wireName(pin.wire) : ''] : [], [pin.notes || '']));
            const text = [head].concat(rows).map(row => row.map(oneLine).join('\t')).join('\n');
            const specs = specsNow();
            if (!specs.length) return text;
            const blocks = specGroups(specs, specNumber, t).map(({ section, rows }) => specTitle(section) + '\n'
                + rows.map(({ spec, value }) => [[spec.symbol, spec.name].filter(Boolean).join(' '), value, spec.cond || ''].map(oneLine).join('\t').replace(/\t+$/, '')).join('\n'));
            return text + '\n\n' + t('desktop.ecalc_spec_title') + '\n' + blocks.join('\n\n');
        }

        function paintActions() {
            const button = el.querySelector('[data-action="favorite"]'), on = store.isFavorite(item.id);
            button.setAttribute('aria-pressed', on ? 'true' : 'false');
            button.querySelector('[data-label]').textContent = favoriteLabel();
            button.title = favoriteLabel();
            button.setAttribute('aria-label', favoriteLabel());
        }
        function persist() { store.saveCalc(item.id, { choices: { variant: st.variant, view: st.view } }); }
        function renderAll() {
            renderLegend();
            renderTable();
            renderSpecs();
            renderDrawing();
            if (st.selected && !pinsNow().some(pin => pin.number === st.selected)) st.selected = '';
            paintMarks();
            renderDetail();
        }

        // ---- events ----------------------------------------------------------------------------------------------
        el.addEventListener('pointerover', event => {
            const target = event.target.closest ? event.target.closest('g.ec-pin, tr[data-pin]') : null;
            const number = target && el.contains(target) ? (target.getAttribute('data-pin') || '') : '';
            hover(number);
            peek(number && target.matches('g.ec-pin') ? number : '');
        });
        el.addEventListener('pointerleave', () => {
            hover('');
            peek('');
        });
        el.addEventListener('change', event => {
            const input = event.target;
            if (!input || input.type !== 'radio') return;
            if (input.name === uid + '-variant') st.variant = input.value;
            else if (input.name === uid + '-view') st.view = input.value;
            else return;
            persist();
            if (input.name === uid + '-variant') renderAll(); else renderDrawing();
        });
        filterEl.addEventListener('input', () => {
            st.query = filterEl.value;
            renderTable();
            paintFilter();
            paintMarks();
        });
        filterEl.addEventListener('keydown', event => {
            if (event.key === 'Escape' && filterEl.value) {
                event.preventDefault();
                event.stopPropagation();
                filterEl.value = '';
                st.query = '';
                renderTable();
                paintFilter();
                paintMarks();
            }
        });
        el.addEventListener('click', event => {
            const pinTarget = event.target.closest('g.ec-pin, tr[data-pin]');
            if (pinTarget && el.contains(pinTarget)) { select(pinTarget.getAttribute('data-pin')); return; }
            const button = event.target.closest('[data-action]');
            if (!button || !el.contains(button)) return;
            if (button.dataset.action === 'favorite') {
                store.toggleFavorite(item.id);
                paintActions();
                if (options.onFavorite) options.onFavorite(item.id);
            } else if (button.dataset.action === 'copy') {
                window.ECalcCalcPage.copyText(plainText());
                const label = button.querySelector('[data-label]');
                button.dataset.done = 'true';
                label.textContent = t('desktop.ecalc_copied');
                button.title = t('desktop.ecalc_copied');
                clearTimeout(copyTimer);
                copyTimer = setTimeout(() => {
                    delete button.dataset.done;
                    label.textContent = t('desktop.ecalc_pin_copy');
                    button.title = t('desktop.ecalc_pin_copy');
                }, COPIED_MS);
            }
        });

        renderAll();
        paintActions();

        return {
            el,
            // The shell calls this whenever the page host changes its size and once the page is attached.
            layout() {
                const width = el.clientWidth;
                if (!width) return;
                el.dataset.narrow = width < NARROW_BELOW ? 'true' : 'false';
                fitDrawing();
            },
            refresh() { paintActions(); },
            focusFilter() {
                filterEl.focus();
                filterEl.select();
            },
            dispose() {
                clearTimeout(copyTimer);
                store.flush();
            }
        };
    }

    window.ECalcPinoutPage = { create, specValue, specGroups, SPEC_SIG };
})();
