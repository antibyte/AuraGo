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
