    const appearanceEndpoint = '/api/desktop/appearance';
    const desktopFonts = new Map();
    const desktopFontFamilies = {
        theme: '', system: 'system-ui, sans-serif', serif: 'Georgia, serif',
        geist: "'Geist', system-ui, sans-serif", geist_mono: "'Geist Mono', monospace"
    };
    const linuxIconAliases = {
        files: 'system-file-manager org.gnome.Nautilus nautilus folder',
        settings: 'preferences-system org.gnome.Settings gnome-control-center',
        icons: 'preferences-desktop-icons preferences-desktop-theme preferences-desktop',
        fonts: 'preferences-desktop-font font-viewer org.gnome.font-viewer',
        browser: 'internet-web-browser web-browser firefox chromium',
        mail: 'internet-mail thunderbird evolution', calendar: 'x-office-calendar office-calendar gnome-calendar',
        editor: 'accessories-text-editor org.gnome.TextEditor gedit', edit: 'accessories-text-editor gedit',
        calculator: 'accessories-calculator gnome-calculator org.gnome.Calculator',
        terminal: 'utilities-terminal org.gnome.Terminal gnome-terminal konsole',
        'terminal-app': 'utilities-terminal gnome-terminal konsole',
        'code-studio': 'vscode code codium', writer: 'libreoffice-writer x-office-document',
        sheets: 'libreoffice-calc x-office-spreadsheet', spreadsheet: 'libreoffice-calc x-office-spreadsheet',
        'software-store': 'system-software-install org.gnome.Software gnome-software',
        'system-info': 'utilities-system-monitor gnome-system-monitor', 'disk-management': 'gnome-disks drive-harddisk',
        'agent-chat': 'internet-chat im-message-new', 'audio-player': 'multimedia-player rhythmbox',
        'music-player': 'audacious music-player', 'video-studio': 'kdenlive openshot',
        'svg-magic': 'inkscape org.inkscape.Inkscape', pixel: 'gimp org.gimp.GIMP',
        gallery: 'org.gnome.Photos gnome-photos eog', viewer: 'eog org.gnome.Loupe',
        teevee: 'vlc multimedia-video-player', zipper: 'file-roller utilities-archiver zip',
        notes: 'accessories-notes org.gnome.Notes tomboy', camera: 'camera-photo cheese',
        'trash-empty': 'user-trash', 'trash-full': 'user-trash-full', home: 'user-home',
        documents: 'folder-documents', pictures: 'folder-pictures', videos: 'folder-videos',
        downloads: 'folder-download', music: 'folder-music', desktop: 'user-desktop',
        text: 'text-x-generic', audio: 'audio-x-generic', video: 'video-x-generic',
        image: 'image-x-generic', pdf: 'application-pdf', archive: 'package-x-generic',
        save: 'document-save', open: 'document-open', copy: 'edit-copy', cut: 'edit-cut',
        paste: 'edit-paste', delete: 'edit-delete', undo: 'edit-undo', redo: 'edit-redo',
        search: 'edit-find system-search', refresh: 'view-refresh', help: 'help-browser',
        close: 'window-close', back: 'go-previous', forward: 'go-next', add: 'list-add'
    };

    function appearanceURL(pack, item) {
        return appearanceEndpoint + '?pack=' + encodeURIComponent(pack) + '&item=' + encodeURIComponent(item);
    }

    function desktopFontFamily(id) {
        return desktopFonts.get(id)?.family || (Object.hasOwn(desktopFontFamilies, id) ? desktopFontFamilies[id] : '');
    }

    let activeDesktopFamily = '', fontRetry = 0;
    function registerDesktopFont(pack) {
        const previous = desktopFonts.get(pack.id);
        if (previous && previous.status !== 'error') return previous;
        if (previous) document.fonts.delete(previous);
        // A failed FontFace cannot be loaded again, even after connectivity returns.
        const url = appearanceURL(pack.id, pack.format) + (previous ? '&retry=' + (++fontRetry) : '');
        const face = new FontFace('Aura_' + pack.id, 'url("' + url + '")', { display: 'swap' });
        document.fonts.add(face);
        desktopFonts.set(pack.id, face);
        return face;
    }

    async function loadDesktopFont(id) {
        const pack = state.bootstrap?.appearance?.packs?.find(p => p.id === id && p.kind === 'font');
        if (!pack || !desktopFonts.has(id)) throw new Error(t('desktop.look_failed'));
        await registerDesktopFont(pack).load();
    }

    function syncDesktopFonts(packs, selected) {
        if (!document.fonts || !window.FontFace) return;
        for (const [id, face] of desktopFonts) {
            if (packs.some(pack => pack.id === id)) continue;
            document.fonts.delete(face);
            desktopFonts.delete(id);
        }
        for (const pack of packs) {
            if (/^font_[a-f0-9]{32}$/.test(pack.id) && (!desktopFonts.has(pack.id) || selected === pack.id)) registerDesktopFont(pack);
        }
        const family = desktopFontFamily(selected);
        if (family === activeDesktopFamily) return;
        activeDesktopFamily = family;
        const style = document.body.style;
        for (const property of ['--vd-font-ui', '--vd-mat-label-font', '--vd-mat-heading-font', 'font-family']) {
            if (family) style.setProperty(property, family);
            else style.removeProperty(property);
        }
    }

    // Freedesktop directory order breaks ties. A matching scale wins before
    // the closest physical pixel size in this theme, then its parents.
    function linuxIconFile(index, key, size) {
        const choices = index.icons[key];
        if (!Array.isArray(choices)) return '';
        const px = size || 42;
        const scale = Math.max(1, Math.round(window.devicePixelRatio || 1));
        let best = '', distance = Infinity;
        for (const choice of choices) {
            const dir = index.dirs[choice.d];
            if (!dir || !/^[0-9]{1,6}\.(svg|png)$/.test(choice.f)) continue;
            if (scale === dir.scale && px >= dir.min && px <= dir.max) return choice.f;
            const delta = Math.max(0, dir.min * dir.scale - px * scale, px * scale - dir.max * dir.scale);
            if (delta < distance) { distance = delta; best = choice.f; }
        }
        return best;
    }

    function linuxIconPath(key, usage, size) {
        if (!state.linuxIcons?.length || typeof key !== 'string' || !key || key.includes(':')) return '';
        const name = key.replaceAll('_', '-');
        const names = name === key ? [name] : [key, name];
        if (Object.hasOwn(linuxIconAliases, name)) names.push(...linuxIconAliases[name].split(' '));
        if (usage === 'folder') names.push('folder-' + name, 'folder');
        for (const layer of state.linuxIcons) {
            for (const candidate of names) {
                const file = linuxIconFile(layer.index, candidate, size);
                if (file) return appearanceURL(layer.id, file);
            }
        }
        return '';
    }

    function iconPackOrder(packs, active) {
        const result = [], seen = new Set();
        const icons = packs.filter(pack => pack.kind === 'icons');
        const find = name => icons.find(pack => [pack.name, pack.theme].some(value => value?.toLowerCase() === name.toLowerCase()));
        function visit(pack) {
            if (!pack || seen.has(pack.id) || seen.size >= 12) return;
            seen.add(pack.id);
            result.push(pack);
            for (const parent of pack.inherits || []) visit(find(parent));
        }
        visit(icons.find(pack => pack.id === active));
        if (result.length) visit(find('hicolor'));
        return result;
    }

    const iconRequests = new Map();
    let activeIconIDs = [], iconRetryTimer, previewIndex;
    async function desktopIconIndex(id) {
        const layer = state.linuxIcons?.find(entry => entry.id === id);
        if (layer) return layer.index;
        if (previewIndex?.id === id && !activeIconIDs.includes(id)) return previewIndex.index;
        if (!iconRequests.has(id)) {
            const request = api(appearanceURL(id, 'index')).then(index => {
                if (!index?.icons || !Array.isArray(index.dirs)) throw new Error(t('desktop.look_failed'));
                if (activeIconIDs.includes(id)) {
                    // A successful picker retry must also repair the active shell.
                    state.linuxIcons = [...state.linuxIcons, { id, index }].sort((a, b) =>
                        activeIconIDs.indexOf(a.id) - activeIconIDs.indexOf(b.id));
                    refreshDesktopThemeIcons();
                } else if (state.bootstrap?.appearance?.packs?.some(pack => pack.id === id)) {
                    previewIndex = { id, index };
                }
                return index;
            }).finally(() => iconRequests.delete(id));
            iconRequests.set(id, request);
        }
        return iconRequests.get(id);
    }

    // Keep successful parents visible. Stop automatic retries after three
    // attempts, and allow a fresh bootstrap or preview to try again.
    function loadActiveIconIndexes(attempt = 0) {
        clearTimeout(iconRetryTimer);
        const ids = activeIconIDs;
        if (state.linuxIcons.length === ids.length) return;
        Promise.allSettled(ids.map(desktopIconIndex)).then(() => {
            if (ids !== activeIconIDs || state.linuxIcons.length === ids.length || attempt >= 3) return;
            clearTimeout(iconRetryTimer);
            iconRetryTimer = setTimeout(() => loadActiveIconIndexes(attempt + 1), 1000 * 4 ** attempt);
        });
    }

    let appearanceSignature = '', installedResources = '', appearanceBoot;
    function syncDesktopAppearance() {
        const library = state.bootstrap?.appearance || {};
        const packs = library.packs || [];
        const selected = settingValue('appearance.font');
        const active = settingValue('appearance.icon_theme');
        const resources = packs.map(p => p.id).join(',');
        const signature = JSON.stringify([selected, active, resources, library.app_icons]);
        const fresh = appearanceBoot !== state.bootstrap;
        if (fresh) {
            appearanceBoot = state.bootstrap;
            window.dispatchEvent(new CustomEvent('aurago:desktop-apps'));
        }
        if (signature === appearanceSignature) {
            if (fresh) {
                loadActiveIconIndexes();
                if (desktopFonts.get(selected)?.status === 'error') syncDesktopFonts(packs, selected);
            }
            return;
        }
        appearanceSignature = signature;
        syncDesktopFonts(packs, selected);
        const ids = iconPackOrder(packs, active).map(pack => pack.id);
        if (state.linuxOrder !== ids.join(',')) {
            activeIconIDs = ids;
            state.linuxOrder = ids.join(',');
            const ready = [...(state.linuxIcons || []), previewIndex];
            state.linuxIcons = ids.map(id => ready.find(layer => layer?.id === id)).filter(Boolean);
            loadActiveIconIndexes();
        }
        if (previewIndex && !packs.some(pack => pack.id === previewIndex.id)) previewIndex = null;
        if (installedResources !== resources) {
            installedResources = resources;
            window.dispatchEvent(new CustomEvent('aurago:desktop-settings', {
                detail: { keys: ['appearance.icon_theme', 'appearance.font'] }
            }));
        }
        window.dispatchEvent(new CustomEvent('aurago:appearance'));
    }

    function appIconOverride(app) {
        const icon = state.bootstrap?.appearance?.app_icons?.[app.id];
        if (typeof icon !== 'string') return '';
        if (/^user-[0-9a-f]{32}\.png$/.test(icon)) return 'logo:' + appearanceURL('app:' + app.id, icon);
        if (/^icons_[0-9a-f]{32}:[0-9]{1,6}\.(png|svg)$/.test(icon)) return 'logo:' + appearanceURL(...icon.split(':'));
        const [theme, key] = icon.split(':');
        return window.AuraDesktopIcons.themes.includes(theme) && /^[a-z0-9_-]+$/.test(key) ? icon : '';
    }

    function isInstalledWasBasApp(app) {
        return app?.runtime === 'wasbas@1' && /^wbapp-[0-9a-f]{32}$/.test(app.id);
    }

    // The shell can paint installed programs before the IDE or player has loaded.
    // Old shortcuts may still carry the icon inferred from program.json.
    function wasBasIconURL(name, png) {
        if (typeof png === 'string' && png.length <= 24576 && /^iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(png)) {
            return 'data:image/png;base64,' + png;
        }
        const title = String(name || '').trim().normalize('NFC').toLowerCase();
        let hash = 2166136261;
        for (const char of title) hash = Math.imul(hash ^ char.codePointAt(0), 16777619);
        let hue = (hash >>> 0) % 360;
        let glyph;
        if (title === 'phasenriss' || title === 'phase rift') {
            hue = 263;
            glyph = '<ellipse cx="32" cy="33" rx="14" ry="25" transform="rotate(36 32 33)" fill="#211058" stroke="#fd96ff" stroke-width="4"/>' +
                '<path d="M8 50 53 10 38 53 29 36Z" fill="#fff"/><path d="M53 10 29 36 16 53 38 35Z" fill="#55edff"/>' +
                '<path d="m15 9 2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" fill="#fff"/>';
        } else if (/^pulse\s*128(?: dashboard)?$/.test(title)) {
            hue = 186;
            glyph = '<path d="M12 17h40M12 47h40M18 10v44M32 10v44M46 10v44" stroke="#bbffff" stroke-opacity=".22" stroke-width="2"/>' +
                '<path d="M7 34h11l7-20 11 36 7-24 5 8h9" fill="none" stroke="#a3ffbd" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>';
        } else {
            // Only letters and digits can enter the SVG. Vary the palette even for identical initials.
            const words = title.toUpperCase().match(/[\p{L}\p{N}]+/gu) || ['W', 'B'];
            const letters = words.slice(0, 2).map(word => Array.from(word)[0]);
            glyph = `<text x="32" y="42" text-anchor="middle" font-family="sans-serif" font-size="${letters.length === 1 ? 36 : 24}" font-weight="bold" fill="#fff">${letters.join('')}</text>` +
                '<path d="M47 46v13l11-6.5Z" fill="#ffe478"/>';
        }
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">` +
            `<defs><linearGradient id="g" x2=".45" y2="1"><stop stop-color="hsl(${hue},85%,55%)"/><stop offset="1" stop-color="hsl(${(hue + 36) % 360},80%,21%)"/></linearGradient></defs>` +
            '<rect x="1" y="1" width="62" height="62" rx="15" fill="url(#g)" stroke="#fff" stroke-opacity=".35" stroke-width="2"/>' +
            '<path d="M6 22V16Q6 6 16 6H48Q57 6 58 16Z" fill="#fff" opacity=".1"/>' + glyph + '</svg>';
        return 'data:image/svg+xml,' + encodeURIComponent(svg);
    }

    function wasBasIconPreview(name, automatic) {
        const app = !automatic && allApps().find(item => isInstalledWasBasApp(item) && item.name.toLowerCase() === name.toLowerCase());
        return wasBasIconURL(name, app?.metadata?.wasbas_icon_png);
    }

    function themedArtworkMarkup(path, key, fallback, className, size, action) {
        const pixels = Math.max(8, Math.min(256, Number(size) || 42));
        return `<span class="${esc(className || '')} vd-theme-icon vd-papirus-icon vd-theme-image-icon${action ? ' vd-mini-themed-icon' : ''}" aria-hidden="true" style="--vd-theme-icon-url:${esc(iconUrlStyle(path))};width:${pixels}px;height:${pixels}px"><img class="vd-theme-image" src="${esc(versionedIconAssetPath(path))}" alt="" draggable="false"><span class="vd-theme-image-fallback" hidden>${esc(String(fallback || key || '?').slice(0, 2).toUpperCase())}</span></span>`;
    }

    function trackedIconMarkup(markup, key, fallback, className, size, usage) {
        // The size is recorded only when there is one: a refresh renders a sizeless icon with the default of its render path, like the first render did.
        const pixels = Number(size) || 0;
        const attributes = ` data-vd-icon-key="${esc(key)}" data-vd-icon-fallback="${esc(fallback || '')}" data-vd-icon-class="${esc(className || '')}"${pixels ? ` data-vd-icon-size="${pixels}"` : ''} data-vd-icon-usage="${esc(usage || 'icon')}"`;
        return markup.replace(/^(<span|<svg)\b/, '$1' + attributes);
    }

    function refreshThemeIconElements(root) {
        (root || document).querySelectorAll('[data-vd-icon-key]').forEach(icon => {
            const data = icon.dataset;
            const template = document.createElement('template');
            template.innerHTML = iconMarkup(data.vdIconKey, data.vdIconFallback, data.vdIconClass, Number(data.vdIconSize) || undefined, data.vdIconUsage);
            const replacement = template.content.firstElementChild;
            if (!replacement) return;
            if (icon.hasAttribute('hidden')) replacement.setAttribute('hidden', '');
            // A node replaced between pointer down and up loses the click: an unchanged icon keeps its node.
            if (!replacement.isEqualNode(icon)) icon.replaceWith(replacement);
        });
    }

    // applyDesktopSettings runs on every settings echo, including each session save after a window click. Icon markup
    // reads only the icon settings, every theme's folder colour, the scheme and the loaded manifests, so icons re-render
    // only when one of those changed.
    let themeIconInputs = null;
    function refreshDesktopThemeIcons() {
        const appearance = desktopIconAppearance();
        const themes = window.AuraDesktopIcons ? window.AuraDesktopIcons.themes : [];
        const manifests = state.iconThemeManifests || {};
        const inputs = [
            JSON.stringify([appearance.settings, appearance.scheme, themes.map(theme => settingValue('appearance.' + theme + '_folder_color'))]),
            state.linuxIcons, JSON.stringify(state.bootstrap?.appearance?.app_icons),
            state.iconManifest, state.miniIconManifest, state.iconThemeManifests, ...themes.map(theme => manifests[theme])
        ];
        if (themeIconInputs && inputs.length === themeIconInputs.length && inputs.every((input, index) => input === themeIconInputs[index])) return false;
        themeIconInputs = inputs;
        refreshThemeIconElements(document);
        return true;
    }

    // Broken assets reveal a readable local fallback; an old theme never survives a refresh.
    document.addEventListener('error', event => {
        const image = event.target;
        if (!image || !image.matches || !image.matches('img.vd-theme-image')) return;
        image.hidden = true;
        if (image.nextElementSibling) image.nextElementSibling.hidden = false;
    }, true);

    let desktopIconAppearanceRevision = 0;
    let desktopIconAppearanceSignature = '';
    function desktopIconAppearance() {
        const settings = {};
        ['appearance.icon_theme', 'appearance.tela_folder_color', 'appearance.fluent_folder_color'].forEach(key => { settings[key] = settingValue(key); });
        return { settings, scheme: document.body.dataset.scheme || 'light', revision: desktopIconAppearanceRevision };
    }
    function broadcastDesktopIconAppearance() {
        const appearance = desktopIconAppearance();
        const signature = JSON.stringify([appearance.settings, appearance.scheme]);
        if (signature === desktopIconAppearanceSignature) return;
        desktopIconAppearanceSignature = signature;
        appearance.revision = ++desktopIconAppearanceRevision;
        for (const client of sdkFrameClients.values()) {
            if (!isCurrentSDKClient(client)) continue;
            try { client.port.postMessage({ type: 'aurago.desktop.appearance', payload: appearance }); }
            catch (_) { revokeSDKFrameClient(client.frame); }
        }
    }
