// The icon picker uses the shell import seam; its previews use the same RGB565 pixels as firmware.
(function () {
    'use strict';
    const P = window.CYDCreatorParts = window.CYDCreatorParts || {};
    const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
    const SIZES = [24, 32, 48, 64];

    function bytes(asset) { return asset.w * asset.h * (asset.encoding === 'a8' ? 1 : asset.alpha ? 3 : 2); }
    function origin(asset) {
        const m = /^1\/(playful|modern|comic|sober)\/(color|mono)\/([a-z_]+)\/(24|32|48|64)\/\d\.png$/.exec((asset || {}).icon || '');
        return m ? { style: m[1], tone: m[2], motif: m[3], size: Number(m[4]) } : null;
    }
    // cqmin tracks the fitted square even while resizing a rectangular widget.
    // Round at source resolution, exactly as the firmware generator does.
    function frameTransform(icon, size, offsets) {
        const m = offsets && /^1\/([a-z]+\/[a-z]+\/[a-z_]+)\/(24|32|48|64)\/([1-5])\.png$/.exec(icon || '');
        if (!m || Number(m[2]) !== size || !offsets[m[1]]) return '';
        const shift = offsets[m[1]][Number(m[3]) - 1];
        const units = v => Math.sign(v) * Math.round(Math.abs(v) * size / 256) * 100 / size;
        return 'translate(' + units(shift[0]) + 'cqmin, ' + units(shift[1]) + 'cqmin)';
    }
    function node(asset, props, assetUrl, color, options = {}) {
        const { lazy, assets, iconOffsets, previewKey } = options;
        const h = P.render.h;
        const p = props || {};
        const motion = ['pulse', 'bob', 'rotate', 'frames'].includes(p.icon_motion) ? p.icon_motion : 'pulse';
        const hasFrames = Array.isArray(p.icon_frames) && p.icon_frames.length === 6 && p.icon_frames.every(id => ID.test(id));
        const animate = !!p.icon_animate && (motion !== 'frames' || hasFrames);
        const frames = animate && motion === 'frames' ? p.icon_frames : [asset.id];
        const mono = asset.encoding === 'a8';
        const tint = /^#[0-9a-fA-F]{6}$/.test(p.icon_tint || '') ? p.icon_tint : color;
        const side = value => Math.max(1, Math.min(2048, Math.round(Number(value)) || 1));
        const style = { width: side(asset.w) + 'px', height: side(asset.h) + 'px', color: tint || 'currentColor' };
        return h('span', { class: 'cydc-icon-art' + (animate ? ' is-animated motion-' + motion : ''), style, 'aria-hidden': 'true' }, frames.map((id, index) => {
            if (!ID.test(id)) return null;
            const src = assetUrl(id);
            // CSS string escaping also covers a versioned URL with quotes or backslashes.
            const url = 'url("' + String(src).replace(/["\\\n\r]/g, c => '\\' + c.charCodeAt(0).toString(16) + ' ') + '")';
            const frameStyle = { '--cc-frame': index, '--cc-delay': (index / 6 - 1) + 's' };
            const source = previewKey ? previewKey + index + '.png' : (assets && assets.find(a => a.id === id) || asset).icon;
            const transform = frameTransform(source, asset.w, iconOffsets);
            if (transform) frameStyle.transform = transform;
            return mono ? h('span', { class: 'cydc-icon-frame', 'data-cc-mask': lazy ? url : null, style: Object.assign(frameStyle, { 'mask-image': lazy ? 'none' : url, '-webkit-mask-image': lazy ? 'none' : url, background: 'currentColor' }) }) :
                h('img', { class: 'cydc-icon-frame', style: frameStyle, src, alt: '', loading: 'lazy', draggable: 'false' });
        }));
    }

    async function open(d, widgetId, owner, overrides) {
        if (d.readonly() || !d.inst.iconCatalog || !d.inst.importIcon) return;
        const { h, dom, swap } = P.render;
        const iconText = (key, fallback, args) => d.t.or('cyd_creator.icons.' + key, fallback, args);
        const current = () => { const f = P.model.findWidget(d.project(), widgetId); return f && f.widget; };
        const w = current();
        if (!w) return;
        const key = w.type === 'button' ? 'icon_asset' : 'asset';
        const old = (d.project().assets || []).find(a => a.id === (w.props || {})[key]);
        const selection = Object.assign({ style: 'modern', tone: 'color', motif: 'home', size: Math.max(d.screenSize().w, d.screenSize().h) >= 800 ? 48 : 32 }, origin({ icon: (w.props || {}).icon_origin }) || origin(old) || {});
        selection.animated = !!(w.props || {}).icon_animate;
        Object.assign(selection, overrides || {});
        let catalog, category = '', query = '', disposed = false, pending = false, scrolled = false, observer;
        const body = dom(h('div', { class: 'cydc-icon-picker' }, iconText('loading', 'Loading icons…')));
        const dialog = P.dialog.open(d.inst.root, {
            owner, title: iconText('title', 'Icon library'), body, className: 'cydc-icon-dialog cydc-dialog--wide',
            actions: [{ id: 'cancel', label: iconText('cancel', 'Cancel') }, { id: 'insert', label: iconText('insert', 'Use icon'), kind: 'primary' }],
            async onAction(action) {
                if (action !== 'insert') { dialog.close(); return; }
                if (!catalog || pending || d.readonly() || !current()) return;
                pending = true; dialog.setBusy(true); dialog.setError('');
                const chosen = Object.assign({}, selection);
                try {
                    const result = await d.inst.importIcon(chosen);
                    if (disposed || d.disposed || !current()) return;
                    if (d.readonly()) throw new Error(iconText('locked', 'The project is now read-only.'));
                    const set = { props: { [key]: result.asset.id, icon_animate: chosen.animated, icon_motion: result.motion,
                        icon_origin: '1/' + [chosen.style, chosen.tone, chosen.motif, chosen.size, '0.png'].join('/'),
                        icon_frames: result.frames.length === 6 ? result.frames : null } };
                    d.commands.transact('icon', (draft, apply) => {
                        if (!Array.isArray(draft.assets)) draft.assets = [];
                        for (const a of result.assets) if (!draft.assets.some(old => old.id === a.id)) draft.assets.push(P.util.deepClone(a));
                        apply([{ op: 'update_widget', id: widgetId, set }]);
                    });
                    d.announce(iconText('inserted', 'Icon inserted')); dialog.close();
                } catch (err) {
                    if (!disposed) dialog.setError(err && err.code === 'CYD_ASSET_TOO_LARGE' ? iconText('budget_error', 'Not enough image memory. Choose a smaller size or a still image.') : P.errors.message(d.t, err));
                } finally { pending = false; if (!disposed) dialog.setBusy(false); }
            }
        });
        dialog.promise.then(() => { disposed = true; if (observer) observer.disconnect(); });
        const firstFocus = document.activeElement;
        const name = id => iconText('motif.' + id, id);
        const path = (id, frame) => {
            const url = '/img/cyd-icons/' + [selection.style, selection.tone, id, selection.size, frame + '.png'].join('/');
            return window.AuraLazyAssets && typeof window.AuraLazyAssets.versionedURL === 'function' ? window.AuraLazyAssets.versionedURL(url) : url;
        };
        const preview = (motif, active) => {
            const a = { id: motif.id, w: selection.size, h: selection.size, encoding: selection.tone === 'mono' ? 'a8' : '' };
            const frames = Array.from({ length: 6 }, (_, i) => 'f_' + i);
            const motion = selection.style === 'sober' && motif.motion !== 'frames' ? 'pulse' : motif.motion;
            const previewKey = '1/' + [selection.style, selection.tone, motif.id, selection.size].join('/') + '/';
            return node(a, { icon_animate: active && selection.animated, icon_motion: motion, icon_frames: frames },
                id => path(motif.id, id.startsWith('f_') ? Number(id.slice(2)) : 0), (d.theme().tokens || {}).text,
                { lazy: !active, previewKey, iconOffsets: d.inst.caps.icon_offsets });
        };
        function render() {
            if (disposed || !catalog) return;
            if (observer) observer.disconnect();
            const motif = catalog.motifs.find(m => m.id === selection.motif) || catalog.motifs[0];
            const sizeBytes = selection.size ** 2 * (selection.tone === 'mono' ? 1 : 3) * (selection.animated && motif.motion === 'frames' ? 6 : 1);
            const used = (d.project().assets || []).reduce((n, a) => n + bytes(a), 0);
            const budget = Number((d.board() || {}).flash_mb) >= 8 ? 4 * 1024 * 1024 : 256 * 1024;
            // Re-rendering keeps the grid where the user scrolled it.
            const oldGrid = typeof body.querySelector === 'function' ? body.querySelector('.cydc-icon-grid') : null;
            const at = oldGrid ? oldGrid.scrollTop : 0;
            const select = (label, key, values, value, change) => h('label', { class: 'cydc-field' }, label, h('select', {
                'data-cc-focus': 'icons:' + key, 'data-cc-icon-filter': key, value,
                on: { change(e) { change(e.target.value); render(); } }
            }, values.map(([v, text]) => h('option', { value: v, selected: String(v) === String(value) }, text))));
            const categories = Array.from(new Set(catalog.motifs.map(m => m.category)));
            const matches = m => category === 'frames' ? m.motion === 'frames' : !category || m.category === category;
            const visible = catalog.motifs.filter(m => matches(m) && (name(m.id) + ' ' + m.id).toLocaleLowerCase().includes(query.toLocaleLowerCase()));
            swap(body, h('div', {},
                h('div', { class: 'cydc-icon-filters' },
                    h('label', { class: 'cydc-field cydc-icon-search' }, iconText('search', 'Search icons'),
                        h('span', { class: 'cydc-search' }, P.render.icon('search'), h('input', { type: 'search', value: query, autofocus: true, 'data-cc-focus': 'icons:search', on: { input(e) { query = e.target.value; render(); } } }))),
                    select(iconText('style', 'Style'), 'style', catalog.styles.map(s => [s, iconText('style_' + s, s)]), selection.style, v => { selection.style = v; }),
                    select(iconText('tone', 'Colour'), 'tone', catalog.tones.map(s => [s, iconText('tone_' + s, s)]), selection.tone, v => { selection.tone = v; }),
                    select(iconText('animation', 'Animation'), 'animated', [['false', iconText('still', 'Still image')], ['true', iconText('animated', 'Animated')]], String(selection.animated), v => { selection.animated = v === 'true'; }),
                    select(iconText('size', 'Source resolution'), 'size', SIZES.map(s => [s, s + ' px']), selection.size, v => { selection.size = Number(v); }),
                    select(iconText('category', 'Category'), 'category', [
                        ['', iconText('all', 'All')], ['frames', iconText('frame_sequences', 'Frame sequences')],
                        ...categories.map(c => [c, iconText('category_' + c, c)])
                    ], category, v => { category = v; })),
                // The grid first (it is what one browses), the chosen icon beside it (below when narrow).
                h('div', { class: 'cydc-icon-main' },
                h('div', { class: 'cydc-icon-grid', 'aria-label': iconText('title', 'Icon library') }, visible.map(m => h('button', {
                    type: 'button', class: 'cydc-icon-choice', 'aria-pressed': m.id === selection.motif ? 'true' : 'false', 'data-cc-icon': m.id, 'data-cc-focus': 'icon:' + m.id,
                    on: {
                        click() { selection.motif = m.id; render(); },
                        dblclick() {
                            if (pending || d.readonly()) return;
                            selection.motif = m.id;
                            render();
                            const btn = dialog && dialog.el && typeof dialog.el.querySelector === 'function' ? dialog.el.querySelector('[data-cc-dialog-action="insert"]') : null;
                            if (btn && !btn.disabled) btn.click();
                        }
                    }
                }, h('span', { class: 'cydc-icon-plate' }, preview(m, false)), h('span', {}, name(m.id)))),
                    visible.length ? null : h('p', { role: 'status' }, iconText('empty', 'No matching icons'))),
                h('div', { class: 'cydc-icon-detail' },
                    h('div', { class: 'cydc-icon-samples' }, h('span', { class: 'cydc-icon-sample is-light' }, preview(motif, true)), h('span', { class: 'cydc-icon-sample is-dark' }, preview(motif, true))),
                    h('div', { class: 'cydc-icon-facts' }, h('strong', {}, name(motif.id)), h('p', {}, iconText('pixels', '{size} × {size} device pixels · RGB565 / A8', { size: selection.size })),
                        h('p', {}, iconText('memory', '{icon} KiB · project {used} / {budget} KiB', { icon: P.format.number(sizeBytes / 1024, 2), used: P.format.number(used / 1024, 1), budget: budget / 1024 })),
                        h('small', {}, iconText('memory_hint', 'Shared images count once. The final size is checked on import. Resize images using their canvas handles.')))))));
            const grid = typeof body.querySelector === 'function' ? body.querySelector('.cydc-icon-grid') : null;
            if (grid && at) grid.scrollTop = at;
            if (!scrolled) {
                scrolled = true;
                const hit = typeof body.querySelector === 'function' ? body.querySelector('.cydc-icon-choice[aria-pressed="true"]') : null;
                if (hit && typeof hit.scrollIntoView === 'function') hit.scrollIntoView({ block: 'nearest' });
            }
            const loadMask = el => { el.style.maskImage = el.dataset.ccMask; el.style.webkitMaskImage = el.dataset.ccMask; };
            if (window.IntersectionObserver) observer = new IntersectionObserver(entries => {
                for (const entry of entries) if (entry.isIntersecting) { loadMask(entry.target); observer.unobserve(entry.target); }
            }, { root: body.querySelector('.cydc-icon-grid'), rootMargin: '64px' });
            for (const el of body.querySelectorAll('[data-cc-mask]')) {
                if (observer) observer.observe(el); else loadMask(el);
            }
        }
        try {
            catalog = await d.inst.iconCatalog();
            render();
            // The dialog opened without the search field and focused a button: hand the focus on, unless the user moved it.
            const search = !disposed && document.activeElement === firstFocus && typeof body.querySelector === 'function' ? body.querySelector('[data-cc-focus="icons:search"]') : null;
            if (search) search.focus({ preventScroll: true });
        }
        catch (err) { if (!disposed) { dialog.setError(P.errors.message(d.t, err)); body.replaceChildren(); } }
    }
    P.iconLibrary = { open, node, bytes, origin };
})();
