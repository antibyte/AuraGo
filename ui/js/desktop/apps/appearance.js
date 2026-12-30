// Two launchers share the installed library, the catalog and the desktop's
// authenticated file picker. A window owns only its selection and preview.
(function () {
    'use strict';
    const windows = new Map();
    const endpoint = '/api/desktop/appearance';
    const examples = ['folder', 'browser', 'calendar', 'mail', 'camera', 'calculator', 'audio-player', 'settings',
        'terminal-app', 'writer', 'gallery', 'notes'];
    const linuxExamples = ['system-file-manager', 'internet-web-browser', 'x-office-calendar', 'internet-mail',
        'camera-photo', 'accessories-calculator', 'multimedia-player', 'preferences-system', 'utilities-terminal',
        'libreoffice-writer', 'gimp', 'accessories-text-editor'];

    function render(host, windowId, appId, ctx) {
        dispose(windowId);
        const { esc, t, state, iconMarkup, fmtBytes, appName, desktopFontFamily, appearanceURL } = ctx;
        const fonts = ctx.appearance === 'fonts';
        const kind = fonts ? 'font' : 'icons';
        const setting = fonts ? 'appearance.font' : 'appearance.icon_theme';
        const controller = new AbortController();
        const { signal } = controller;
        const active = () => ctx.settingValue(setting);
        const library = () => state.bootstrap?.appearance || {};
        const installed = () => (library().packs || []).filter(pack => pack.kind === kind);
        const apps = () => ctx.userFacingApps().slice().sort((a, b) => appName(a).localeCompare(appName(b)));
        const bundled = fonts ? [
            { id: 'theme', name: t('desktop.look_theme') }, { id: 'geist', name: 'Geist' },
            { id: 'geist_mono', name: 'Geist Mono' }, { id: 'system', name: t('desktop.look_system') },
            { id: 'serif', name: t('desktop.look_serif') }
        ] : window.AuraDesktopIcons.themes.map(id => ({ id, name: t('desktop.settings_icon_theme_' + id) }));
        const choices = () => installed().concat(bundled);
        const theme = id => choices().find(item => item.id === id);
        let section = ctx.targetApp && !fonts ? 'apps' : 'library';
        let selected = active(), target = ctx.targetApp || 'files', picker = selected;
        let filter = '', iconQuery = '', sample = t('desktop.look_sample'), size = 38;
        let busy = false, catalog = null, catalogError = false, generation = 0, visible = 60;
        let installation;
        let icons = [], listedApps = '';
        const appListSignature = items => JSON.stringify(items.map(app => [app.id, app.name, app.icon, app.metadata?.logo_path, app.updated_at]));
        const fontObserver = fonts && window.IntersectionObserver ? new IntersectionObserver(entries => {
            for (const entry of entries) {
                if (!entry.isIntersecting || !entry.target.isConnected || signal.aborted) continue;
                entry.target.style.fontFamily = family(entry.target.dataset.face);
                fontObserver.unobserve(entry.target);
            }
        }) : null;
        signal.addEventListener('abort', () => fontObserver?.disconnect(), { once: true });
        const root = document.createElement('section');
        root.className = 'look-app';
        host.replaceChildren(root);
        const find = selector => root.querySelector(selector);
        const mini = name => iconMarkup(name, '', 'look-mini', 16, 'action');
        const appIcon = (app, px) => iconMarkup(ctx.iconForApp(app), appName(app), 'look-art', px);
        const builtIcon = (id, name, px) => iconMarkup(id + ':' + name, '', 'look-art', px);
        const picture = (src, px) => `<img class="look-art" src="${esc(src)}" alt="" width="${px}" height="${px}" loading="lazy" decoding="async" draggable="false">`;
        const disabled = () => busy || ctx.desktopReadonly() ? ' disabled' : '';
        const family = id => desktopFontFamily(id) || 'var(--look-default-face)';
        const matches = (name, query) => name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
        const options = (items, value) => items.map(p => `<option value="${esc(p.id)}"${value === p.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('');
        const upload = fonts ? t('desktop.look_add_font') : t('desktop.look_add_pack');
        const formats = fonts ? 'TTF · OTF · WOFF · WOFF2' : 'ZIP · TAR · TAR.GZ · TAR.XZ · TAR.BZ2';
        const tab = (id, label) => `<button type="button" data-tab="${id}" aria-pressed="${id === section}">${esc(label)}</button>`;

        root.innerHTML = `<div class="look-bar">
            <nav aria-label="${esc(t(fonts ? 'desktop.app_fonts' : 'desktop.app_icons'))}">
                ${tab('library', t('desktop.look_library'))}
                ${fonts ? '' : tab('apps', t('desktop.look_apps'))}
                ${tab('discover', t('desktop.look_discover'))}
            </nav>
            <button type="button" class="look-add" data-op="import" title="${esc(formats)}">${mini('folder-open')}${esc(upload)}</button>
        </div>
        <div class="look-main"></div>
        <footer class="look-status" role="status" aria-live="polite"></footer>`;

        function status(message, error = false) {
            const bar = find('.look-status');
            bar.classList.toggle('is-error', error);
            bar.textContent = message || (ctx.desktopReadonly() ? t('desktop.look_readonly') :
                section === 'apps' ? t('desktop.look_pick_hint') :
                section === 'discover' ? t('desktop.look_public') : formats + '   ·   ' + fmtBytes((fonts ? 16 : 80) * 1024 * 1024));
        }

        function indicateInstallation(name) {
            installation = new AbortController();
            const bar = find('.look-status');
            bar.classList.remove('is-error');
            bar.innerHTML = `<progress></progress><span>${esc(name)} · ${esc(t('desktop.look_installing'))}</span>
                <time aria-live="off"></time><button type="button" data-op="cancel">${esc(t('desktop.cancel'))}</button>`;
            const started = Date.now();
            const clock = bar.querySelector('time');
            const tick = () => {
                const seconds = Math.floor((Date.now() - started) / 1000);
                clock.textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
            };
            const cancel = () => installation.abort();
            const timer = setInterval(tick, 1000);
            tick();
            signal.addEventListener('abort', cancel, { once: true });
            return () => {
                clearInterval(timer);
                signal.removeEventListener('abort', cancel);
                installation = null;
            };
        }

        function cardName(item) {
            if (section === 'apps') return appName(item);
            return item.name;
        }

        function listIcon(item) {
            if (section === 'apps') return appIcon(item, 30);
            if (fonts && item.kind && fontObserver) return `<span class="look-aa" data-face="${esc(item.id)}" aria-hidden="true">Aa</span>`;
            if (fonts) return `<span class="look-aa" style="font-family:${esc(family(item.id))}" aria-hidden="true">Aa</span>`;
            if (!item.kind) return builtIcon(item.id, 'folder', 34);
            return item.preview ? picture(appearanceURL(item.id, item.preview), 34) : mini('apps');
        }

        function drawList() {
            const items = section === 'apps' ? apps() : choices();
            if (section === 'apps') listedApps = appListSignature(items);
            fontObserver?.disconnect();
            const current = section === 'apps' ? target : selected;
            const list = find('.look-items');
            const scroll = list.scrollTop;
            const shown = items.filter(p => matches(cardName(p) + ' ' + p.id, filter));
            list.innerHTML = shown.map(p => {
                const marked = section === 'apps' ? library().app_icons?.[p.id] : active() === p.id;
                const markLabel = section === 'apps' ? t('desktop.look_custom') : t('desktop.look_active');
                return `<button type="button" data-choose="${esc(p.id)}" aria-pressed="${current === p.id}" title="${esc(cardName(p))}">
                    ${listIcon(p)}<span>${esc(cardName(p))}</span>${marked ? `<b aria-label="${esc(markLabel)}" title="${esc(markLabel)}">✓</b>` : ''}
                </button>`;
            }).join('') || `<p class="look-empty">${esc(t('desktop.look_empty'))}</p>`;
            list.scrollTop = scroll;
            if (fontObserver) list.querySelectorAll('[data-face]').forEach(node => fontObserver.observe(node));
            const mobile = find('[data-jump]');
            mobile.innerHTML = options(items.map(p => ({ id: p.id, name: cardName(p) })), current);
        }

        function sourceLink(item) {
            if (!item || !/^https:\/\/github\.com\/[a-zA-Z0-9._/-]+$/.test(item.source)) return '';
            return `<a href="${esc(item.source)}" rel="noopener noreferrer" target="_blank">${esc(item.license)} ↗</a>`;
        }

        function fontPreview(pack) {
            return `<div class="look-specimen" style="--look-face:${esc(family(pack.id))}">
                <div class="look-display"><span aria-hidden="true">Aa</span>
                    <div class="look-glyphs">ABCDEFGHIJKLMNOPQRSTUVWXYZ<br>abcdefghijklmnopqrstuvwxyz<br>0123456789 &amp; @ % ? ! Ä Ö Ü ß</div>
                </div>
                <textarea data-sample rows="3" maxlength="512" spellcheck="false" aria-label="${esc(t('desktop.look_sample_text'))}" style="font-size:${size}px">${esc(sample)}</textarea>
                <label class="look-size"><span>${esc(t('desktop.look_size'))}</span>
                    <input type="range" min="14" max="86" value="${size}" data-size><output>${size} px</output>
                </label>
            </div>`;
        }

        function drawPreview(pack, index) {
            const well = find('.look-demo');
            if (!well) return;
            if (fonts) {
                well.innerHTML = fontPreview(pack);
                if (pack.kind) ctx.loadDesktopFont(pack.id).catch(() => {
                    if (signal.aborted || !well.isConnected || busy) return;
                    well.innerHTML = `<button type="button" data-op="retry">${esc(t('desktop.look_retry'))}</button>`;
                    status(t('desktop.look_failed'), true);
                });
                return;
            }
            const list = index ? iconChoices(index, pack.id, '', 12, linuxExamples) :
                examples.map(name => ({ name, markup: builtIcon(pack.id, name, 56) }));
            well.innerHTML = `<div class="look-icon-board">${list.map(item =>
                `<span title="${esc(item.name)}">${item.markup || picture(item.src, 56)}</span>`).join('')}</div>`;
        }

        function drawLibrary(pack) {
            const selectedNow = pack.id === active();
            const source = catalog?.find(p => p.id === pack.catalog);
            const info = !pack.kind ? t('desktop.look_builtin') :
                (fonts ? pack.format.toUpperCase() : t('desktop.look_names', { count: pack.count })) + ' · ' + fmtBytes(pack.bytes);
            find('.look-detail').innerHTML = `<div class="look-caption">
                <div><h2>${esc(pack.name)}</h2><p>${esc(info)} ${sourceLink(source)}</p></div>
                ${selectedNow ? `<span class="look-tag">✓ ${esc(t('desktop.look_active'))}</span>` : ''}
            </div>
            <div class="look-demo"><p class="look-empty">${esc(t('desktop.loading'))}</p></div>
            <div class="look-actions">
                ${pack.kind ? `<button type="button" data-op="remove"${disabled()}>${mini('trash')}${esc(t('desktop.remove'))}</button>` : ''}
                <span></span>
                ${fonts ? '' : `<button type="button" data-op="browse">${esc(t('desktop.look_browse'))}</button>`}
                <button type="button" class="look-primary" data-op="apply"${selectedNow ? ' disabled' : disabled()}>${esc(t('desktop.look_apply'))}</button>
            </div>`;
            if (pack.kind !== 'icons') drawPreview(pack);
            else loadIndex(pack.id, index => drawPreview(pack, index));
        }

        // Many Linux aliases can point at one picture. Search every alias,
        // render each image once and only materialize the current page.
        function iconChoices(index, id, query, limit, preferred) {
            const items = [], seen = new Set();
            const keys = Object.keys(index.icons);
            for (const name of preferred ? preferred.concat(keys) : keys) {
                if (!matches(name, query)) continue;
                const file = ctx.linuxIconFile(index, name, 48);
                if (!file || seen.has(file)) continue;
                seen.add(file);
                items.push({ name, key: id + ':' + file, src: appearanceURL(id, file) });
                if (items.length >= limit) break;
            }
            return items;
        }

        async function loadIndex(id, paint) {
            const turn = ++generation;
            try {
                const index = await ctx.desktopIconIndex(id);
                if (signal.aborted || turn !== generation) return;
                paint(index);
            } catch (_) {
                if (signal.aborted || turn !== generation) return;
                const panel = find('.look-demo') || find('.look-grid');
                panel.innerHTML = `<button type="button" data-op="retry">${esc(t('desktop.look_retry'))}</button>`;
                status(t('desktop.look_failed'), true);
            }
        }

        function drawGrid(index) {
            const grid = find('.look-grid');
            const scroll = grid.scrollTop;
            const value = library().app_icons?.[target] || '';
            if (index) {
                icons = iconChoices(index, picker, iconQuery, visible + 1);
            } else {
                const manifest = state.iconThemeManifests[picker];
                icons = Object.keys(manifest?.icons || {}).filter(name => matches(name, iconQuery))
                    .map(name => ({ name, key: picker + ':' + name }));
            }
            grid.innerHTML = icons.slice(0, visible).map((icon, pos) =>
                `<button type="button" data-icon="${pos}" title="${esc(icon.name)}" aria-pressed="${value === icon.key}"${disabled()}>
                    ${icon.src ? picture(icon.src, 38) : builtIcon(picker, icon.name, 38)}
                    <span>${esc(icon.name)}</span>
                </button>`).join('') || `<p class="look-empty">${esc(t('desktop.look_empty'))}</p>`;
            if (icons.length > visible) grid.insertAdjacentHTML('beforeend', `<button type="button" data-op="more">${esc(t('desktop.look_more'))}</button>`);
            grid.scrollTop = scroll;
        }

        function updateGrid() {
            if (theme(picker)?.kind) loadIndex(picker, drawGrid);
            else drawGrid();
        }

        function drawPicker(app) {
            const custom = !!library().app_icons?.[app.id];
            find('.look-detail').innerHTML = `<div class="look-caption">
                ${appIcon(app, 50)}<div><h2>${esc(appName(app))}</h2><p>${esc(custom ? t('desktop.look_custom') : t('desktop.look_automatic'))}</p></div>
                <div class="look-tools">
                    <button type="button" data-op="image"${disabled()}>${mini('image')}${esc(t('desktop.look_image'))}</button>
                    <button type="button" data-op="reset"${custom ? disabled() : ' disabled'}>${esc(t('desktop.look_reset'))}</button>
                </div>
            </div>
            <div class="look-filters">
                <select data-theme aria-label="${esc(t('desktop.settings_icon_theme'))}">${options(choices(), picker)}</select>
                ${searchBox('icons', t('desktop.look_search_icons'), iconQuery)}
            </div>
            <div class="look-grid"><p class="look-empty">${esc(t('desktop.loading'))}</p></div>`;
            updateGrid();
        }

        function searchBox(id, label, value) {
            return `<input type="search" data-filter="${id}" placeholder="${esc(label)}" aria-label="${esc(label)}" value="${esc(value)}" autocomplete="off">`;
        }

        function drawCatalog() {
            const grid = find('.look-catalog');
            if (!catalog) {
                grid.innerHTML = catalogError ? `<button type="button" data-op="retry">${esc(t('desktop.look_retry'))}</button>` :
                    `<p class="look-empty">${esc(t('desktop.loading'))}</p>`;
                return;
            }
            grid.innerHTML = catalog.filter(p => matches(p.name, filter)).map(p => {
                const local = installed().find(item => item.catalog === p.id);
                const src = '/img/desktop-appearance/' + p.id;
                const version = '?v=' + encodeURIComponent(window.BUILD_VERSION || 'dev');
                const ext = ['paper', 'moka'].includes(p.id) ? '.png' : '.svg';
                const artwork = fonts ? `<span style="mask-image:url('${esc(src + '.webp' + version)}')"></span>` :
                    [1, 2, 3, 4, 5].map(i => `<img src="${esc(src + '-' + i + ext + version)}" loading="lazy" alt="">`).join('');
                return `<article>
                    <div class="look-strip">${artwork}</div>
                    <div class="look-source"><div><h3>${esc(p.name)}</h3>
                        <small>${fonts ? 'Google Fonts' : 'GitHub'} · ${esc(fmtBytes(p.bytes))} · ${sourceLink(p)}</small></div>
                        ${local ? `<button type="button" data-show="${esc(local.id)}">✓ ${esc(t('desktop.look_installed'))}</button>` :
                            `<button type="button" data-install="${esc(p.id)}"${disabled()}>${mini('download')}${esc(t('desktop.look_install'))}</button>`}
                    </div>
                </article>`;
            }).join('') || `<p class="look-empty">${esc(t('desktop.look_empty'))}</p>`;
        }

        async function fetchCatalog() {
            catalogError = false;
            try {
                const data = await ctx.api(endpoint, { signal });
                if (signal.aborted) return;
                catalog = data.catalog.filter(p => p.kind === kind && /^[a-z0-9-]+$/.test(p.id));
            } catch (_) {
                if (signal.aborted) return;
                catalogError = true;
            }
            if (section === 'discover') {
                drawCatalog();
                if (catalogError) status(t('desktop.look_failed'), true);
            } else if (section === 'library' && theme(selected)?.catalog) {
                const label = find('.look-caption p');
                if (!label.querySelector('a')) label.insertAdjacentHTML('beforeend', sourceLink(catalog?.find(p => p.id === theme(selected).catalog)));
            }
        }

        function draw() {
            if (signal.aborted) return;
            fontObserver?.disconnect();
            generation++;
            const main = find('.look-main');
            const oldScroll = find('.look-items')?.scrollTop || 0;
            const gridScroll = find('.look-grid')?.scrollTop || 0;
            root.dataset.section = section;
            root.dataset.kind = kind;
            root.querySelectorAll('[data-tab]').forEach(btn => btn.setAttribute('aria-pressed', btn.dataset.tab === section));
            find('[data-op="import"]').disabled = busy || ctx.desktopReadonly();
            if (section === 'discover') {
                main.innerHTML = `<div class="look-discovery">
                    <div class="look-catalog-top"><h2>${esc(t(fonts ? 'desktop.look_online_fonts' : 'desktop.look_online_icons'))}</h2>
                    ${searchBox('catalog', t('desktop.search'), filter)}</div>
                    <div class="look-catalog"></div></div>`;
                drawCatalog();
            } else {
                if (!theme(selected)) selected = active();
                if (!theme(picker)) picker = active();
                const label = section === 'apps' ? t('desktop.look_apps') : t('desktop.look_library');
                main.innerHTML = `<aside class="look-list">
                    ${searchBox('list', t('desktop.search'), filter)}
                    <div class="look-items"></div>
                    <select aria-label="${esc(label)}" data-jump></select>
                </aside><div class="look-detail"></div>`;
                if (section === 'apps') {
                    const list = apps();
                    const app = list.find(a => a.id === target) || list[0];
                    if (!app) return;
                    target = app.id;
                    drawPicker(app);
                    find('.look-grid').scrollTop = gridScroll;
                } else drawLibrary(theme(selected) || bundled[0]);
                drawList();
                find('.look-items').scrollTop = oldScroll;
            }
            status();
        }

        function switchSection(id) {
            filter = '';
            section = id;
            draw();
            find('.look-items [aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
        }

        function selectApp(id) {
            if (busy) return;
            target = id;
            const override = library().app_icons?.[id]?.split(':')[0];
            picker = theme(override) ? override : active();
            iconQuery = '';
            visible = 60;
            switchSection('apps');
        }
        windows.set(windowId, { controller, selectApp });

        function choose(id) {
            if (section === 'apps') target = id;
            else selected = id;
            draw();
        }

        async function imagePNG(file) {
            if (!file.size || file.size > 8 * 1024 * 1024) throw new Error(t('desktop.look_limit'));
            const img = new Image();
            const url = URL.createObjectURL(file);
            try {
                img.src = url;
                await img.decode();
                if (!img.naturalWidth || !img.naturalHeight || img.naturalWidth * img.naturalHeight > 32000000) throw new Error();
                const canvas = document.createElement('canvas');
                canvas.width = canvas.height = 192;
                const ratio = 192 / Math.max(img.naturalWidth, img.naturalHeight);
                const w = img.naturalWidth * ratio, h = img.naturalHeight * ratio;
                canvas.getContext('2d').drawImage(img, (192 - w) / 2, (192 - h) / 2, w, h);
                const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
                if (!blob) throw new Error();
                return blob;
            } catch (_) {
                throw new Error(t('desktop.look_bad_image'));
            } finally {
                URL.revokeObjectURL(url);
            }
        }

        async function pick(image) {
            const accept = image ? '.png,.jpg,.jpeg,.svg,.webp,.ico' : fonts ? '.ttf,.otf,.woff,.woff2' : '.zip,.tar,.gz,.tgz,.xz,.bz2';
            const [file] = await window.AuraDesktopFileDialogs.pickFiles({
                app: appId, title: image ? t('desktop.look_image') : upload, initialPath: 'Downloads', accept, signal
            });
            if (!file || signal.aborted) return;
            if (image) return imagePNG(file);
            if (file.size > (fonts ? 16 : 80) * 1024 * 1024) throw new Error(t('desktop.look_limit'));
            if (fonts) {
                try { await new FontFace('AuraPreview', await file.arrayBuffer()).load(); }
                catch (_) { throw new Error(t('desktop.look_bad_font')); }
            }
            return file;
        }

        function errorText(error, op) {
            const code = error.body?.code;
            if (error.status === 429) return t('desktop.look_busy');
            if (error.status === 403 || code === 'desktop_readonly') return t('desktop.look_readonly');
            if (code === 'appearance_limit') return t('desktop.look_limit');
            if (code === 'appearance_integrity') return t('desktop.look_integrity');
            if (code === 'appearance_download') return t('desktop.look_download_failed');
            if (code === 'appearance_invalid') return t(op === 'image' ? 'desktop.look_bad_image' :
                fonts ? 'desktop.look_bad_font' : 'desktop.look_bad_pack');
            if (!error.status && error instanceof Error && !(error instanceof TypeError)) return error.message;
            return t('desktop.look_failed');
        }

        async function perform(button) {
            if (busy || ctx.desktopReadonly()) return;
            const op = button.dataset.op;
            const pack = theme(selected);
            const app = target;
            const focusAttr = button.hasAttribute('data-icon') ? 'data-icon' : 'data-op';
            const focusValue = button.getAttribute(focusAttr);
            const installing = op === 'import' || button.hasAttribute('data-install');
            busy = true;
            root.setAttribute('aria-busy', 'true');
            root.querySelectorAll('button,select,input').forEach(el => { if (!el.disabled) { el.disabled = true; el.dataset.pending = ''; } });
            let note = '', failed = false, stopProgress;
            try {
                let body, path, method = 'POST';
                if (op === 'apply') {
                    if (pack.kind === 'font') await ctx.loadDesktopFont(pack.id);
                    if (pack.kind === 'icons') await ctx.desktopIconIndex(pack.id);
                    if (signal.aborted) return;
                    await ctx.saveDesktopPreference(setting, pack.id);
                    note = t('desktop.look_applied', { name: pack.name });
                } else {
                    if (op === 'remove') {
                        const ok = await ctx.confirmDialog(t('desktop.remove'), t('desktop.look_confirm', { name: pack.name }), t('desktop.remove'));
                        if (!ok) return;
                        method = 'DELETE';
                        path = '?pack=' + encodeURIComponent(pack.id);
                    } else if (button.hasAttribute('data-install')) {
                        path = '?catalog=' + encodeURIComponent(button.dataset.install);
                    } else if (op === 'import' || op === 'image') {
                        body = await pick(op === 'image');
                        if (!body) return;
                        path = op === 'image' ? '?app_id=' + encodeURIComponent(app) :
                            '?kind=' + kind + '&name=' + encodeURIComponent(body.name);
                    } else if (op === 'reset' || button.hasAttribute('data-icon')) {
                        method = 'PUT';
                        path = '?app_id=' + encodeURIComponent(app);
                        body = JSON.stringify({ icon: op === 'reset' ? '' : icons[Number(button.dataset.icon)].key });
                    } else return;
                    if (signal.aborted) return;
                    if (installing) stopProgress = indicateInstallation(body?.name || catalog?.find(p => p.id === button.dataset.install)?.name || '');
                    else status(t('desktop.loading'));
                    const result = await ctx.api(endpoint + path, { method, body, signal: installation?.signal || signal,
                        headers: { 'Content-Type': method === 'PUT' ? 'application/json' : 'application/octet-stream' } });
                    stopProgress?.();
                    stopProgress = null;
                    status(t('desktop.loading'));
                    await ctx.loadBootstrap({ fresh: true });
                    if (signal.aborted) return;
                    if (installing) {
                        selected = result.id;
                        filter = '';
                        section = 'library';
                        note = t('desktop.look_installed');
                    } else if (op === 'remove') {
                        selected = active();
                        note = t('desktop.look_removed');
                    } else note = t('desktop.look_icon_saved');
                }
            } catch (error) {
                if (error.name === 'AbortError') return;
                failed = true;
                note = errorText(error, op);
            } finally {
                stopProgress?.();
                busy = false;
                if (!signal.aborted) {
                    root.removeAttribute('aria-busy');
                    root.querySelectorAll('[data-pending]').forEach(el => {
                        el.disabled = false;
                        delete el.dataset.pending;
                    });
                    draw();
                    if (focusValue) find('[' + focusAttr + '="' + CSS.escape(focusValue) + '"]')?.focus({ preventScroll: true });
                    if (note) status(note, failed);
                }
            }
        }

        root.addEventListener('click', event => {
            const button = event.target.closest('button');
            if (button?.dataset.op === 'cancel') installation?.abort();
            if (!button || button.disabled || busy) return;
            const { tab, choose: id, show, op } = button.dataset;
            if (tab) switchSection(tab);
            else if (id) {
                choose(id);
                find('[data-choose="' + CSS.escape(id) + '"]')?.focus({ preventScroll: true });
            } else if (show) {
                selected = show;
                switchSection('library');
            } else if (op === 'browse') {
                picker = selected;
                visible = 60;
                iconQuery = '';
                switchSection('apps');
            } else if (op === 'more') {
                visible += 60;
                updateGrid();
            } else if (op === 'retry') {
                if (section === 'discover') fetchCatalog();
                else draw();
            } else perform(button);
        }, { signal });

        root.addEventListener('change', event => {
            const input = event.target;
            if (input.hasAttribute('data-jump')) choose(input.value);
            if (input.hasAttribute('data-theme')) {
                picker = input.value;
                iconQuery = '';
                visible = 60;
                draw();
            }
        }, { signal });
        root.addEventListener('input', event => {
            const input = event.target;
            if (input.dataset.filter === 'icons') {
                iconQuery = input.value;
                visible = 60;
                find('.look-grid').scrollTop = 0;
                updateGrid();
            } else if (input.dataset.filter) {
                filter = input.value;
                if (section === 'discover') drawCatalog();
                else drawList();
            } else if (input.hasAttribute('data-sample')) sample = input.value;
            else if (input.hasAttribute('data-size')) {
                size = Number(input.value);
                find('[data-sample]').style.fontSize = size + 'px';
                find('output').value = size + ' px';
            }
        }, { signal });
        let lastPolicy = ctx.desktopReadonly();
        const sync = event => {
            const readOnly = ctx.desktopReadonly();
            if (event.type === 'aurago:desktop-policy' && lastPolicy === readOnly) return;
            lastPolicy = readOnly;
            if (!busy) draw();
        };
        window.addEventListener('aurago:appearance', sync, { signal });
        window.addEventListener('aurago:desktop-apps', () => {
            if (busy || section !== 'apps') return;
            if (listedApps !== appListSignature(apps())) draw();
        }, { signal });
        document.addEventListener('aurago:desktop-policy', sync, { signal });
        if (section === 'apps') selectApp(target);
        else draw();
        fetchCatalog();
    }

    function dispose(id) {
        windows.get(id)?.controller.abort();
        windows.delete(id);
    }

    window.DesktopAppearanceApp = { render, dispose, selectApp: (id, app) => windows.get(id)?.selectApp(app) };
}());
