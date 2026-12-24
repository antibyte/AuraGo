    // Appearance of Code Studio: the colour theme of the code, the density, and the tokens of the style sheet for the parts
    // that cannot read CSS variables (the terminal and canvases). The colours themselves are in code-studio-base.css and
    // code-studio-colors.css. The choice belongs to the editor settings and holds for every window of the page.
    const DEFAULT_COLOR_THEME = 'desktop';
    const COLOR_THEMES = [
        { id: 'desktop', label: () => tr('codeStudio.colorsDesktop', 'Standard') },
        { id: 'aura', label: () => tr('codeStudio.colorsAura', 'Aura') },
        { id: 'nordlicht', label: () => tr('codeStudio.colorsNordlicht', 'Northern lights') },
        { id: 'glut', label: () => tr('codeStudio.colorsGlut', 'Embers') },
        { id: 'papier', label: () => tr('codeStudio.colorsPapier', 'Paper') },
        { id: 'moos', label: () => tr('codeStudio.colorsMoos', 'Moss') },
        { id: 'beere', label: () => tr('codeStudio.colorsBeere', 'Berry') },
        { id: 'kontrast', label: () => tr('codeStudio.colorsKontrast', 'High contrast') }
    ];
    const STUDIO_DENSITIES = [
        { id: 'comfortable', label: () => tr('codeStudio.densityComfortable', 'Comfortable') },
        { id: 'compact', label: () => tr('codeStudio.densityCompact', 'Compact') }
    ];
    const STUDIO_THEME_ATTRIBUTES = ['data-theme', 'data-scheme', 'data-fruity-mode', 'data-accent', 'data-cs-colors', 'data-cs-density'];

    const studioThemeWindows = new Set();
    const resolvedStudioColors = new Map();
    const studioHighlightStyles = new WeakMap();
    let studioThemeObserver = null;

    // For normalizeEditorSettings: the settings this file reads, always with valid values.
    function normalizeAppearanceSettings(raw) {
        const value = raw && typeof raw === 'object' ? raw : {};
        return {
            colorTheme: COLOR_THEMES.some(theme => theme.id === value.colorTheme) ? value.colorTheme : DEFAULT_COLOR_THEME,
            density: value.density === 'compact' ? 'compact' : 'comfortable'
        };
    }

    function setBodyAttribute(name, value) {
        const body = document.body;
        if (!body || (body.getAttribute(name) || '') === value) return;
        if (value) body.setAttribute(name, value);
        else body.removeAttribute(name);
        resolvedStudioColors.clear(); // The observer runs later, a caller may read a colour right away.
    }

    // Shows a colour theme and stores it. { preview: true } only shows it: a picker previews the entry under the pointer
    // and calls restoreAppearance() on Escape. Returns the id that is shown now.
    function applyColorTheme(id, options) {
        const { colorTheme } = normalizeAppearanceSettings({ colorTheme: id });
        setBodyAttribute('data-cs-colors', colorTheme === DEFAULT_COLOR_THEME ? '' : colorTheme);
        if (!(options && options.preview)) updateEditorSettings({ colorTheme });
        return colorTheme;
    }

    function applyDensity(id, options) {
        const { density } = normalizeAppearanceSettings({ density: id });
        setBodyAttribute('data-cs-density', density === 'compact' ? density : '');
        if (!(options && options.preview)) updateEditorSettings({ density });
        return density;
    }

    // Shows what the settings say.
    function restoreAppearance() {
        const settings = normalizeAppearanceSettings(editorSettings());
        applyColorTheme(settings.colorTheme, { preview: true });
        applyDensity(settings.density, { preview: true });
    }

    /* ---- Tokens as plain colours ---- */

    // [r, g, b, alpha] with 0..255 channels from a computed colour: rgb(), rgba() or the color(srgb ...) of color-mix().
    function computedColorChannels(value) {
        const match = /^(rgba?|color)\((?:srgb )?([^)]+)\)$/.exec(String(value || '').trim());
        if (!match) return null;
        const numbers = match[2].split(/[\s,/]+/).filter(Boolean).map(part => (part.endsWith('%') ? parseFloat(part) / 100 : part === 'none' ? 0 : Number(part)));
        if (numbers.length < 3 || numbers.some(number => !Number.isFinite(number))) return null;
        const scale = match[1] === 'color' ? 255 : 1;
        return [numbers[0] * scale, numbers[1] * scale, numbers[2] * scale, numbers.length > 3 ? numbers[3] : 1];
    }

    function mixColorChannels(over, share, under) {
        return [0, 1, 2].map(index => over[index] * share + under[index] * (1 - share)).concat(1);
    }

    function hexColor(channels) {
        return '#' + channels.slice(0, 3).map(value => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0')).join('');
    }

    function readStudioColor(name) {
        const root = studioRoot() || document.body;
        const probe = document.createElement('span');
        // An unknown token leaves the colour of the parent; the check tells it from a token of the same colour.
        const known = !!getComputedStyle(root).getPropertyValue(name).trim();
        probe.style.color = `var(${name})`;
        probe.style.transition = 'none';
        probe.hidden = true;
        root.append(probe);
        const channels = known ? computedColorChannels(getComputedStyle(probe).color) : null;
        probe.remove();
        return channels;
    }

    // A token of the style sheet, such as '--cs-line', as #rrggbb. A translucent one is painted over the isle first. ''
    // when the token does not exist. The value is remembered until the theme changes.
    function resolveColor(name) {
        if (!resolvedStudioColors.has(name)) {
            let channels = readStudioColor(name);
            if (channels && channels[3] < 1) channels = mixColorChannels(channels, channels[3], readStudioColor('--cs-isle') || [0, 0, 0, 1]);
            resolvedStudioColors.set(name, channels ? hexColor(channels) : '');
        }
        return resolvedStudioColors.get(name);
    }

    // The theme for xterm. Black is the dark end in a dark scheme and the ink in a light one, white is readable text in
    // both. Programs combine these freely (black on dark red), so the terminal also needs minimumContrastRatio: 4.5.
    function terminalTheme() {
        const light = usesLightEditorTheme();
        const text = resolveColor('--cs-text');
        const bright = hex => {
            const channels = value => [1, 3, 5].map(at => parseInt(value.slice(at, at + 2), 16));
            return hex && text ? hexColor(mixColorChannels(channels(text), 0.25, channels(hex))) : hex;
        };
        const colors = {
            red: resolveColor('--cs-danger'), green: resolveColor('--cs-success'), yellow: resolveColor('--cs-warning'),
            blue: resolveColor('--cs-info'), magenta: light ? '#8b4fc0' : '#c792ea', cyan: resolveColor('--cs-syn-type')
        };
        const theme = {
            background: resolveColor('--cs-isle'), foreground: text,
            cursor: text, cursorAccent: resolveColor('--cs-isle'),
            selectionBackground: resolveColor('--cs-selection-strong'), selectionInactiveBackground: resolveColor('--cs-selection'),
            black: light ? text : resolveColor('--cs-raise-2'), brightBlack: resolveColor('--cs-muted'),
            white: resolveColor('--cs-soft'), brightWhite: text
        };
        Object.entries(colors).forEach(([name, hex]) => {
            theme[name] = hex;
            theme['bright' + name[0].toUpperCase() + name.slice(1)] = bright(hex);
        });
        return Object.fromEntries(Object.entries(theme).filter(([, value]) => value));
    }

    // What is what in the code: the role gives the colour (--cs-syn-<role>). For the editor and for code outside of one, see
    // editor-static.js. A later line wins over an earlier one.
    function studioSyntaxRoles(t) {
        return [
            { role: 'plain', tags: [t.name, t.content, t.variableName, t.propertyName] },
            { role: 'punct', tags: [t.punctuation, t.operator, t.bracket, t.separator] },
            { role: 'keyword', tags: [t.keyword, t.modifier, t.self, t.null, t.operatorKeyword, t.tagName, t.angleBracket] },
            { role: 'function', tags: [t.function(t.variableName), t.function(t.propertyName), t.function(t.definition(t.variableName)),
                t.function(t.definition(t.propertyName)), t.macroName, t.labelName, t.attributeName] },
            { role: 'type', tags: [t.typeName, t.className, t.namespace, t.annotation, t.standard(t.typeName), t.special(t.variableName), t.definition(t.propertyName)] },
            { role: 'string', tags: [t.string, t.special(t.string), t.docString, t.character, t.attributeValue, t.monospace] },
            { role: 'number', tags: [t.literal, t.number, t.bool, t.atom, t.unit, t.color, t.escape, t.regexp, t.constant(t.variableName), t.standard(t.variableName)] },
            { role: 'comment', tags: [t.comment, t.meta, t.documentMeta, t.processingInstruction, t.quote], style: { fontStyle: 'italic' } },
            { role: 'keyword', tags: [t.heading], style: { fontWeight: '600' } }
        ];
    }

    // One highlight style for every scheme and colour theme: it names the variables, so a switch needs no new style. Use it
    // as cm.syntaxHighlighting(studioHighlight(cm)) in an editor.
    function studioHighlight(cm) {
        if (!studioHighlightStyles.has(cm)) {
            const t = cm.tags;
            studioHighlightStyles.set(cm, cm.HighlightStyle.define([
                ...studioSyntaxRoles(t).map(({ role, tags, style }) => ({ tag: tags, color: `var(--cs-syn-${role})`, ...style })),
                { tag: t.strong, fontWeight: '600' },
                { tag: t.emphasis, fontStyle: 'italic' },
                { tag: t.strikethrough, textDecoration: 'line-through' },
                { tag: [t.link, t.url], color: 'var(--cs-info)', textDecoration: 'underline', textUnderlineOffset: '3px' },
                { tag: t.inserted, color: 'var(--cs-success)' },
                { tag: t.deleted, color: 'var(--cs-danger)' },
                { tag: t.changed, color: 'var(--cs-info)' },
                { tag: t.invalid, color: 'var(--cs-danger)' }
            ]));
        }
        return studioHighlightStyles.get(cm);
    }

    /* ---- Following the desktop theme ---- */

    // Call it once per window while it renders. It shows the stored appearance and from then on tells every window with the
    // event 'settings' and { source: 'theme' } when colours or sizes changed. The last window takes the attributes away.
    function watchStudioTheme() {
        const instance = state;
        if (!instance || studioThemeWindows.has(instance) || !document.body) return;
        studioThemeWindows.add(instance);
        restoreAppearance();
        if (!studioThemeObserver && typeof MutationObserver === 'function') {
            studioThemeObserver = new MutationObserver(() => {
                resolvedStudioColors.clear();
                emitToAll('settings', { source: 'theme' });
            });
            studioThemeObserver.observe(document.body, { attributes: true, attributeFilter: STUDIO_THEME_ATTRIBUTES });
        }
        registerDisposer(() => {
            studioThemeWindows.delete(instance);
            if (studioThemeWindows.size) return;
            if (studioThemeObserver) studioThemeObserver.disconnect();
            studioThemeObserver = null;
            setBodyAttribute('data-cs-colors', '');
            setBodyAttribute('data-cs-density', '');
            resolvedStudioColors.clear();
        });
    }
