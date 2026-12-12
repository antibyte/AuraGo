// Pixel's filter inspector. Recipes contain only bounded, typed settings, never
// image data. The live steps belong to the filter session of one window.
(function () {
    'use strict';
    const Pixel = window.AuraPixelApp;
    const STORAGE_KEY = 'aurago.pixel.filter-recipes.v1';
    const MAX_RECIPES = 16, MAX_CHARS = 256 * 1024;
    const looks = [
        { key: 'pixel.look_cinema', steps: [
            ['split-tone', { shadow: '#126889', highlight: '#ffac50', amount: 40 }],
            ['high-contrast', { contrast: 18 }], ['vignette', { amount: 24 }]
        ] },
        { key: 'pixel.look_sunset', steps: [
            ['warm', { warmth: 32, saturation: 8 }], ['halation', { threshold: 148, intensity: 70 }],
            ['fade', { lift: 12, desaturate: 8, brightness: 4 }]
        ] },
        { key: 'pixel.look_silver', steps: [
            ['monochrome', { contrast: 22 }], ['clarity', { amount: 28, radius: 12 }],
            ['grain', { amount: 16, size: 1.2 }]
        ] }
    ];
    const paths = {
        up: 'm6 15 6-6 6 6', down: 'm6 9 6 6 6-6',
        remove: 'M6 6l12 12M18 6 6 18', add: 'M5 12h14M12 5v14',
        back: 'M20 12H4m7-7-7 7 7 7',
        compare: 'M12 2v20M9 5H3v14h6m6 0h6V5h-6M17 8v8',
        reset: 'M4 10a8 8 0 1 1 1 7M4 4v6h6',
        save: 'M6 4h12v17l-6-4-6 4zM9 10h6m-3-3v6',
        eye: 'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
        off: 'M3 3l18 18M9 5q7-2 13 7l-3 3M5 8l-3 4q6 9 14 6'
    };
    const icon = name => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
    const copy = value => JSON.parse(JSON.stringify(value));
    const between = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
    const unit = v => between(v, 0, 1);
    const isColor = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

    function validParam(p, v) {
        switch (p.type) {
            case 'range': return between(v, p.min, p.max);
            case 'angle': return between(v, 0, 360);
            case 'seed': return Number.isInteger(v) && between(v, 0, 4294967295);
            case 'select': case 'segmented': return p.options.some(o => o.value === v);
            case 'bool': return typeof v === 'boolean';
            case 'color': return isColor(v);
            case 'point': return v && unit(v.x) && unit(v.y);
            case 'gradient': return Array.isArray(v) && v.length >= 2 && v.length <= 64 &&
                v.every(s => s && unit(s.pos) && isColor(s.color));
            case 'custom': return p.factory === 'curves' && v && ['rgb', 'r', 'g', 'b'].every(k =>
                Array.isArray(v[k]) && v[k].length >= 2 && v[k].length <= 256 &&
                v[k].every(pt => Array.isArray(pt) && pt.length === 2 && pt.every(n => between(n, 0, 255))));
            default: return false;
        }
    }

    function validRecipe(item) {
        const fx = window.AuraPixelLib.fx;
        return item && typeof item.name === 'string' && item.name.trim() && item.name.length <= 40 &&
            Array.isArray(item.steps) && item.steps.length > 0 && item.steps.length <= fx.maxSteps &&
            item.steps.every(step => {
                const def = step && Pixel.FILTERS.find(f => f.id === step.id);
                return def && typeof step.enabled === 'boolean' && between(step.strength, 0, 100) &&
                    fx.fadeModes.includes(step.blend) && step.params && typeof step.params === 'object' &&
                    !Array.isArray(step.params) && Object.keys(step.params).length === def.params.length &&
                    def.params.every(p => Object.hasOwn(step.params, p.key) && validParam(p, step.params[p.key]));
            });
    }

    function readRecipes() {
        const raw = localStorage.getItem(STORAGE_KEY) || '[]';
        if (raw.length > MAX_CHARS) throw new Error('Recipe storage limit');
        const items = JSON.parse(raw);
        if (!Array.isArray(items) || items.length > MAX_RECIPES || !items.every(validRecipe)) throw new Error('Invalid recipe data');
        return items;
    }

    Pixel.createFilterStack = function createFilterStack(r, hooks) {
        let root = null, picking = '', saved = [];
        const t = key => r.esc(r.t(key));
        const get = selector => root && root.querySelector(selector);
        const button = (action, glyph, key, extra = '') =>
            `<button type="button" class="pixel-stack-icon" data-stack="${action}" title="${t(key)}" aria-label="${t(key)}" ${extra}>${icon(glyph)}</button>`;
        const max = () => window.AuraPixelLib.fx.maxSteps;
        const fail = key => r.notify({ type: 'error', message: r.t(key) });
        const builtIn = index => looks[index].steps.map(([id, values]) => ({
            id, params: Object.assign(r.defaultParams(r.filterDef(id).params), values),
            strength: 100, blend: 'normal', enabled: true
        }));

        function build() {
            return `<div class="pixel-stack" data-stack-root>
                <div class="pixel-stack-home" data-stack-home>
                    <strong>${t('pixel.fx_recipes')}</strong>
                    <div class="pixel-stack-line" data-stack-library hidden>
                        <select class="pixel-select" data-stack-saved hidden aria-label="${t('pixel.fx_saved')}"></select>
                        <button class="pixel-btn" type="button" data-stack="open" disabled>${t('pixel.open')}</button>
                        ${button('drop', 'remove', 'pixel.fx_delete_recipe')}</div>
                    <div class="pixel-stack-line" data-stack-confirm hidden>
                        <button class="pixel-btn" type="button" data-stack="confirm">${t('pixel.fx_delete_recipe')}</button>
                        <button class="pixel-btn" type="button" data-stack="keep">${t('pixel.cancel')}</button>
                    </div>
                    <div class="pixel-stack-looks">${looks.map((look, i) =>
                        `<button class="pixel-filter-card" data-stack-look="${i}" type="button"><canvas class="pixel-filter-thumb" width="96" height="64" aria-hidden="true"></canvas><span class="pixel-filter-name">${t(look.key)}</span></button>`
                    ).join('')}</div>
                </div>
                <div class="pixel-stack-line" data-stack-return hidden>
                    <button class="pixel-btn" type="button" data-stack="back">${icon('back')} ${t('pixel.fx_stack')}</button>
                    <strong data-stack-prompt></strong>
                </div>
                <div data-stack-editor hidden>
                    <div class="pixel-stack-line">
                        <strong>${t('pixel.fx_stack')}</strong>
                        <span class="pixel-stack-count" data-stack-count></span>
                        <button class="pixel-btn" type="button" data-stack="add" title="${t('pixel.fx_add')}" aria-label="${t('pixel.fx_add')}">${icon('add')}<span>${t('pixel.fx_add')}</span></button>
                        ${button('save', 'save', 'pixel.fx_save_recipe')}
                    </div>
                    <div class="pixel-stack-line" data-stack-form hidden>
                        <input type="text" class="pixel-fx-search" data-stack-name maxlength="40" placeholder="${t('pixel.fx_recipe_name')}" aria-label="${t('pixel.fx_recipe_name')}">
                        <button class="pixel-btn" type="button" data-stack="store">${t('pixel.save')}</button>
                        ${button('close', 'remove', 'pixel.cancel')}
                    </div>
                    <ol class="pixel-stack-list" data-stack-list></ol>
                </div>
            </div>`;
        }

        function refreshSaved() {
            const select = get('[data-stack-saved]');
            if (!select) return;
            try { saved = readRecipes(); } catch (_) { saved = []; }
            select.hidden = !saved.length;
            get('[data-stack-library]').hidden = !saved.length;
            get('[data-stack="open"]').disabled = true;
            select.innerHTML = `<option value="">${t('pixel.fx_saved')}</option>` +
                saved.map((item, i) => `<option value="${i}">${r.esc(item.name)}</option>`).join('');
            get('[data-stack="drop"]').hidden = true;
            get('[data-stack-confirm]').hidden = true;
        }

        function storeRecipe(remove) {
            const input = get('[data-stack-name]'), name = input.value.trim();
            try {
                // Re-read on write so another Pixel window's saves are preserved.
                const items = readRecipes();
                if (remove) {
                    const chosen = saved[Number(get('[data-stack-saved]').value)];
                    const idx = items.findIndex(item => JSON.stringify(item) === JSON.stringify(chosen));
                    if (idx < 0) { refreshSaved(); return; }
                    items.splice(idx, 1);
                } else {
                    if (!name) { input.focus(); return; }
                    if (items.some(item => item.name === name)) { input.select(); return fail('pixel.fx_duplicate_recipe'); }
                    if (items.length >= MAX_RECIPES) return fail('pixel.fx_recipe_limit');
                    const item = { name, steps: hooks.current().steps };
                    if (!validRecipe(item)) return fail('pixel.fx_recipe_error');
                    items.push(item);
                }
                const value = JSON.stringify(items);
                if (value.length > MAX_CHARS) return fail('pixel.fx_recipe_error');
                localStorage.setItem(STORAGE_KEY, value);
            } catch (_) { return fail('pixel.fx_recipe_error'); }
            refreshSaved();
            if (!remove) {
                get('[data-stack-form]').hidden = true;
                input.value = '';
                r.notify({ type: 'success', message: r.t('pixel.fx_recipe_saved') });
            }
        }

        function show(s, mode = '') {
            if (!get('[data-stack-home]')) return;
            picking = mode;
            get('[data-stack-home]').hidden = !!s;
            get('[data-stack-return]').hidden = !mode;
            get('[data-stack-editor]').hidden = !s || !!mode;
            get('[data-stack-gallery]').hidden = !!s && !mode;
            get('[data-filter-detail]').hidden = !s || !!mode;
            get('[data-stack-footer]').hidden = !s || !!mode;
            if (mode) {
                get('[data-stack-prompt]').textContent = r.t(mode === 'add' ? 'pixel.fx_add' : 'pixel.fx_replace');
                get('[data-filter-search]').focus({ preventScroll: true });
                r.refreshFilterThumbnails();
            }
            const dock = root.closest('.pixel-dock-body');
            if (dock) dock.scrollTop = 0;
        }

        function render(s) {
            if (!get('[data-stack-list]')) return;
            show(s);
            if (!s) {
                get('[data-stack-form]').hidden = true;
                get('[data-stack-name]').value = '';
                refreshSaved();
                return;
            }
            get('[data-stack-count]').textContent = s.steps.length + ' / ' + max();
            get('[data-stack="add"]').disabled = s.steps.length >= max();
            const list = get('[data-stack-list]');
            list.innerHTML = s.steps.map((step, i) => {
                const def = r.filterDef(step.id), label = r.esc(r.t(def.labelKey, def.fallback));
                return `<li class="pixel-stack-row" data-stack-index="${i}" data-enabled="${step.enabled}" data-current="${i === s.index}">
                    ${button('toggle', step.enabled ? 'eye' : 'off', 'pixel.toggle_visibility', `aria-pressed="${step.enabled}"`)}
                    <button class="pixel-stack-label" type="button" data-stack="edit" aria-pressed="${i === s.index}" title="${label}">
                        <span>${label}</span><small data-stack-strength>${step.strength}%</small>
                    </button>
                    ${button('up', 'up', 'pixel.fx_earlier', i === 0 ? 'disabled' : '')}
                    ${button('down', 'down', 'pixel.fx_later', i === s.steps.length - 1 ? 'disabled' : '')}
                    ${button('remove', 'remove', 'pixel.fx_remove')}
                </li>`;
            }).join('');
            const row = list.children[s.index];
            if (row) list.scrollTop = Math.max(0, row.offsetTop + row.offsetHeight - list.clientHeight);
            sync(s);
        }

        function sync(s) {
            if (!s || !get('[data-stack-list]')) return;
            const value = get('[data-current="true"] [data-stack-strength]');
            if (value) value.textContent = s.steps[s.index].strength + '%';
            const apply = get('[data-action="apply-filter"]');
            apply.disabled = !!s.applying || !s.steps.some(step => step.enabled && step.strength > 0);
            apply.textContent = r.t(s.steps.length > 1 ? 'pixel.fx_apply_stack' : 'pixel.apply_filter');
        }

        function change(s, action, i) {
            const steps = s.steps, current = steps[s.index];
            if (!steps[i]) return;
            if (action === 'toggle') steps[i].enabled = !steps[i].enabled;
            else if (action === 'remove') {
                steps.splice(i, 1);
                if (!steps.length) { r.resetFilterPreview(); return; }
            } else if (action === 'up' || action === 'down') {
                const to = action === 'up' ? i - 1 : i + 1;
                if (!steps[to]) return;
                [steps[i], steps[to]] = [steps[to], steps[i]];
                i = to;
            } else if (action !== 'edit') return;
            const index = action === 'edit' ? i : steps.includes(current) ? steps.indexOf(current) : Math.min(i, steps.length - 1);
            hooks.activate(s, index, action !== 'edit');
            const focus = get(`[data-stack-index="${i}"] [data-stack="${action}"]:not(:disabled)`) ||
                get('[data-current="true"] [data-stack="edit"]');
            if (focus) focus.focus({ preventScroll: true });
        }

        function mount(el) {
            root = el;
            refreshSaved();
            const select = get('[data-stack-saved]');
            if (!select) return;
            select.addEventListener('change', () => {
                const chosen = select.value !== '';
                get('[data-stack="drop"]').hidden = !chosen;
                get('[data-stack-confirm]').hidden = true;
                get('[data-stack="open"]').disabled = !chosen;
            });
            get('[data-stack-name]').addEventListener('keydown', e => {
                if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); storeRecipe(false); }
                if (e.key === 'Escape') { e.stopPropagation(); get('[data-stack-form]').hidden = true; }
            });
            root.addEventListener('click', e => {
                const look = e.target.closest('[data-stack-look]');
                if (look) { hooks.open(builtIn(Number(look.dataset.stackLook))); return; }
                const btn = e.target.closest('[data-stack]');
                if (!btn || btn.disabled) return;
                const action = btn.dataset.stack, s = hooks.current();
                if (action === 'open') { hooks.open(copy(saved[Number(select.value)].steps)); return; }
                if (action === 'drop' || action === 'keep') { get('[data-stack-confirm]').hidden = action !== 'drop'; return; }
                if (action === 'confirm') { storeRecipe(true); return; }
                if (!s || s.applying) return;
                if (action === 'add' || action === 'replace') { show(s, action); return; }
                if (action === 'back') { show(s); return; }
                if (action === 'save' || action === 'close') {
                    const form = get('[data-stack-form]');
                    form.hidden = action === 'close' || !form.hidden;
                    if (!form.hidden) get('[data-stack-name]').focus();
                    return;
                }
                if (action === 'store') { storeRecipe(false); return; }
                const row = btn.closest('[data-stack-index]');
                if (row) change(s, action, Number(row.dataset.stackIndex));
            });
        }

        return { build, icon, mount, render, sync, refreshSaved, builtIn, picking: () => picking };
    };
})();
