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
