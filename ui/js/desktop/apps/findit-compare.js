(function () {
    'use strict';

    const M = window.FindItModel, esc = M.esc, list = M.asArray;
    const maxItems = 4;
    function create(c) {
        const { state, tr, sprite, icon, dialogOptions, apiQuery, draw, categoryName, ctx, noteText } = c;
        const chosen = new Map();
        const unit = item => tr('unit_' + item.unit, item.unit);
        const missing = value => value == null || value === '';
        const valueText = value => typeof value === 'boolean' ? (value ? tr('yes') : tr('no')) : String(value);

        function control(item) {
            const active = chosen.has(item.id);
            const full = !active && chosen.size >= maxItems;
            const label = full ? tr('compare_limit') : active ? tr('compare_remove') : tr('compare_add');
            return `<button type="button" class="fi-mark fi-compare-mark" data-compare="${esc(item.id)}" aria-pressed="${active}" aria-label="${esc(label + ' · ' + item.name)}" title="${esc(label)}" ${full || item.archived ? 'disabled' : ''}>${icon('compare', 16)}</button>`;
        }
        function toggle(id) {
            if (!chosen.delete(id)) {
                const item = state.selected?.id === id ? state.selected : state.rows.find(row => row.id === id);
                if (!item || item.archived || chosen.size >= maxItems) return;
                chosen.set(id, item.name);
            }
            draw();
        }
        function bar() {
            if (!chosen.size) return '';
            const names = [...chosen].map(([id, name]) => `<button type="button" data-compare="${esc(id)}" aria-label="${esc(tr('compare_remove') + ' · ' + name)}" title="${esc(name)}"><span>${esc(name)}</span>${icon('close', 13)}</button>`).join('');
            return `<section class="fi-compare-bar" aria-label="${esc(tr('comparison'))}"><strong aria-live="polite">${chosen.size} / ${maxItems}</strong><div class="fi-compare-names">${names}</div>
                <button type="button" class="fi-icon-button" data-action="compare-clear" title="${esc(tr('compare_clear'))}" aria-label="${esc(tr('compare_clear'))}">${icon('close', 16)}</button>
                <button type="button" class="fi-primary" data-action="compare-open" ${chosen.size < 2 ? 'disabled' : ''}>${icon('compare', 16)}${esc(tr('compare_open'))}</button></section>`;
        }

        function comparison(items, templates) {
            const groups = [];
            function group(label) { groups.push({ label, rows: [] }); }
            function row(label, read, format = value => esc(valueText(value))) {
                const values = items.map(read);
                if (values.every(missing)) return;
                const keys = values.map(value => missing(value) ? null : JSON.stringify(value));
                const different = keys.some(key => key !== keys[0]);
                const cells = values.map((value, i) => `<td>${missing(value) ? `<span class="fi-unknown" title="${esc(tr('value_unknown'))}">${esc(tr('value_unknown'))}</span>` : format(value, items[i])}</td>`).join('');
                groups.at(-1).rows.push(`<tr class="${different ? 'is-different' : 'is-same'}"><th scope="row">${esc(label)}</th>${cells}</tr>`);
            }
            group(tr('part_details'));
            row(tr('manufacturer'), item => item.manufacturer);
            row(tr('part_number'), item => item.part_number);
            row(tr('category'), item => item.category, id => esc(categoryName(ctx, id)));
            row(tr('template'), item => item.template_id, id => {
                const template = templates.get(id);
                return esc(template?.built_in ? tr('template_' + id, template.name) : template?.name || id);
            });
            row(tr('package_housing'), item => M.packageLabel(item, state.catalog, tr));
            row(tr('pin_count'), item => item.pin_count || null);
            row(tr('pitch'), item => item.pitch_mm, value => esc(value) + ' mm');
            row(tr('dimensions'), item => {
                const values = [item.length_mm, item.width_mm, item.height_mm];
                return values.every(missing) ? null : values;
            }, values => values.map(value => missing(value) ? '—' : esc(value)).join(' × ') + ' mm');
            row(tr('size_system'), item => item.size_system);

            group(tr('technical_filters'));
            const fields = new Map();
            for (const item of items) {
                const template = templates.get(item.template_id);
                const definitions = new Map(list(template?.fields).map(field => [field.key, field]));
                const values = item.properties || {};
                for (const key of new Set([...definitions.keys(), ...Object.keys(values)])) {
                    if (!Object.hasOwn(values, key) || missing(values[key])) continue;
                    const field = definitions.get(key);
                    // Free-form templates can reuse keys for unrelated properties.
                    const signature = JSON.stringify([template?.built_in && field ? '' : item.template_id, key, field?.type, field?.unit, field?.options]);
                    const label = template?.built_in ? tr('field_' + key, field?.label || key) : (field?.label || key) + ' · ' + (template?.name || item.template_id);
                    if (!fields.has(signature)) fields.set(signature, { label, field, values: new Map() });
                    fields.get(signature).values.set(item.id, values[key]);
                }
            }
            for (const { label, field, values } of fields.values()) {
                const suffix = field?.unit ? ' (' + tr('unit_' + field.unit.toLowerCase().replace(/[^a-z0-9]+/g, '_'), field.unit) + ')' : '';
                row(label + suffix, item => values.get(item.id), value => esc(field?.type === 'enum'
                    ? tr('enum_' + String(value).toLowerCase().replace(/[^a-z0-9]+/g, '_'), String(value)) : valueText(value)));
            }
            group(tr('inventory'));
            for (const key of ['on_hand', 'reserved', 'available', 'minimum_stock']) {
                row(tr(key), item => {
                    const value = key === 'minimum_stock' ? item.minimum_stock : item.availability?.[key];
                    return missing(value) ? null : [M.normalizeQuantity(value), item.unit];
                }, ([value], item) => esc(M.fmtQuantity(value) + ' ' + unit(item)));
            }
            row(tr('locations'), item => list(item.stock_locations).map(loc => list(loc.path).join(' › ')).sort(),
                paths => paths.map(esc).join('<br>') || '—');
            row(tr('datasheets'), item => list(item.datasheet_urls).slice().sort(), urls => urls.map(url => {
                if (!/^https?:\/\//i.test(url)) return esc(url);
                return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url)}</a>`;
            }).join('<br>') || '—');
            const head = items.map(item => `<th scope="col">${sprite(item, true)}<span>${esc(item.name)}</span></th>`).join('');
            const body = groups.filter(group => group.rows.length).map(group => `<tbody><tr class="fi-compare-group"><th scope="rowgroup" colspan="${items.length+1}">${esc(group.label)}</th></tr>${group.rows.join('')}</tbody>`).join('');
            return `<label class="fi-diff-toggle"><input type="checkbox" data-differences>${esc(tr('compare_differences'))}</label>
                <div class="fi-compare-scroll" tabindex="0"><table aria-label="${esc(tr('comparison'))}"><thead><tr><th scope="col">${esc(tr('part'))}</th>${head}</tr></thead>${body}</table>
                <p class="fi-no-diffs">${esc(tr('compare_equal'))}</p></div>`;
        }

        async function open() {
            if (chosen.size < 2) return;
            const dialog = window.FindItDialogs.openInfo(dialogOptions({ kicker: 'app_label', title: 'comparison', html: `<p role="status">${esc(tr('loading_parts'))}</p>` }));
            dialog.element.classList.add('fi-compare-dialog');
            const body = dialog.element.querySelector('.fi-dialog-body');
            const current = () => !state.disposed && dialog.element.isConnected;
            try {
                const items = await Promise.all([...chosen.keys()].map(async id => {
                    const result = await apiQuery({ operation: 'get', entity: 'items', id });
                    const item = result?.item || result;
                    if (item?.id !== id || item.archived) throw Object.assign(new Error(), { code: 'not_found' });
                    return item;
                }));
                if (!current()) return;
                const templates = new Map(list(state.catalog?.templates).map(template => [template.id, template]));
                const missingIds = new Set(items.map(item => item.template_id).filter(id => id && !templates.has(id)));
                await Promise.all([...missingIds].map(async id => {
                    const result = await apiQuery({ operation: 'get', entity: 'templates', id });
                    templates.set(id, result?.template || result);
                }));
                if (!current()) return;
                body.innerHTML = comparison(items, templates);
                body.querySelector('[data-differences]').addEventListener('change', event => body.classList.toggle('fi-differences', event.target.checked));
            } catch (error) {
                if (current()) body.textContent = noteText(ctx, error);
            }
        }
        return { control, toggle, bar, open, clear() { chosen.clear(); draw(); } };
    }
    window.FindItCompare = { create };
})();
