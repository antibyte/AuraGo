/* Code Studio layout model: three docks in three remembered layouts, without DOM access. Every function is pure: it
   returns the given model when nothing changes and a new one otherwise, so callers write
   `instance.layout = MODEL.show(instance.layout, 'left', 'files')` and compare by reference.
   Runs in the code-studio bundle (window.CodeStudioLayoutModel) and under node (layout-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioLayoutModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const VERSION = 2;
    const STATE_KEY = 'aurago.codeStudio.state.v2';
    // Read once for the migration, never written: going back to an older build has to keep its own state.
    const LEGACY_STATE_KEY = 'aurago.codeStudio.state.v1';
    const PREVIEW_PREFS_KEY = 'aurago.codeStudio.preview.v1';

    const DOCKS = ['left', 'right', 'bottom'];
    const LAYOUTS = ['code', 'debug', 'review'];
    // The container queries of the stylesheets use the same two numbers.
    const BREAK_RIGHT = 900;
    const BREAK_SIDES = 640;
    // From this width on, a first start also opens the right dock.
    const RIGHT_OPEN_FROM = 1180;
    const LIMITS = {
        left: { min: 200, max: 520 },
        right: { min: 280, max: 640 },
        bottom: { min: 120, least: 76, maxShare: 0.7 }, // least: its head and two lines, in a very low window
        editor: { min: 320 }
    };
    const FRAME = { rail: 44, gap: 6 };
    // An overlay dock leaves this strip of the editor free, so a press beside it can close it.
    const OVERLAY_REST = 24;
    // It shares the width with nothing, so it is at least this wide where the window has the room.
    const OVERLAY_WIDTH = 320;
    const MODES = { wide: 'wide', overlayRight: 'overlay-right', overlaySides: 'overlay-sides' };

    const DEFAULT_LAYOUTS = {
        code: { left: [true, 'files', 264], right: [true, 'aura', 348], bottom: [true, 'terminal', 214] },
        debug: { left: [true, 'debug', 304], right: [false, 'aura', 348], bottom: [true, 'debug-console', 214] },
        review: { left: [true, 'git', 304], right: [false, 'aura', 348], bottom: [true, 'git-history', 232] }
    };
    const DEFAULT_SECTIONS = { outline: true, timeline: false, 'debug-variables': true, 'debug-watch': true, 'debug-stack': true, 'debug-breakpoints': true };
    const VIEW_ID = /^[A-Za-z][A-Za-z0-9_.:-]{0,63}$/;

    // Version 1 wrote its own defaults into every saved state. These values are therefore no choice of the user.
    const LEGACY_DEFAULTS = { sidebarWidth: 280, terminalHeight: 220, previewWidth: 480, fontSizes: [11, 12] };
    const LEGACY_PANELS = ['problems', 'output', 'terminal'];
    const FONT_SIZE = { min: 10, max: 24 };

    function isObject(value) { return !!value && typeof value === 'object' && !Array.isArray(value); }
    function own(object, key) { return Object.prototype.hasOwnProperty.call(object, key); }
    function finite(value) {
        return (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) && Number.isFinite(Number(value));
    }
    // An impossible range (a very small window) ends at its maximum, so a dock never outgrows the window.
    function clamp(value, min, max) { return Math.round(Math.min(max, Math.max(min, value))); }
    function noDocks() { return { left: false, right: false, bottom: false }; }

    function maxSize(dock, height) {
        if (dock !== 'bottom') return LIMITS[dock].max;
        return finite(height) && Number(height) > 0 ? Math.floor(Number(height) * LIMITS.bottom.maxShare) : Infinity;
    }

    // bounds.editorHeight: what the code needs to be readable. The dock gives way to it, below its usual minimum too.
    function bottomRange(bounds) {
        const { min, least } = LIMITS.bottom;
        const own = maxSize('bottom', bounds.height);
        const beside = Number.isFinite(own) && finite(bounds.editorHeight) ? Number(bounds.height) - Number(bounds.editorHeight) - frameOf(bounds).gap : own;
        const max = Math.max(least, Math.floor(Math.min(own, beside)));
        return { min: Math.min(min, max), max };
    }

    function defaultDock(layout, dock, width) {
        const [open, view, size] = DEFAULT_LAYOUTS[layout][dock];
        const roomy = layout !== 'code' || dock !== 'right' || Number(width) >= RIGHT_OPEN_FROM;
        return { open: open && roomy, view, size };
    }

    function defaultSize(layout, dock) {
        return DEFAULT_LAYOUTS[LAYOUTS.includes(layout) ? layout : 'code'][dock][2];
    }

    function transient() {
        // overlay: docks laid over the editor in a narrow window. revealed: docks opened while the start page hides the rest.
        return { overlay: { left: false, right: false }, scene: '', revealed: noDocks() };
    }

    // width is the first measured width of the app; without one the right dock starts closed.
    function defaults(width) {
        const layouts = {};
        for (const layout of LAYOUTS) {
            layouts[layout] = {};
            for (const dock of DOCKS) layouts[layout][dock] = defaultDock(layout, dock, width);
        }
        return { v: VERSION, layout: 'code', layouts, sections: { ...DEFAULT_SECTIONS }, ...transient() };
    }

    // Accepts anything a browser may have stored. Every damaged field falls back on its own, never the whole model.
    // A view that is not registered stays: resolveView() finds a stand-in and the wish survives.
    function sanitize(raw, width) {
        const model = defaults(width);
        if (!isObject(raw)) return model;
        if (LAYOUTS.includes(raw.layout)) model.layout = raw.layout;
        for (const layout of LAYOUTS) {
            const savedLayout = isObject(raw.layouts) && isObject(raw.layouts[layout]) ? raw.layouts[layout] : {};
            for (const dock of DOCKS) {
                const saved = isObject(savedLayout[dock]) ? savedLayout[dock] : {};
                const target = model.layouts[layout][dock];
                if (typeof saved.open === 'boolean') target.open = saved.open;
                if (typeof saved.view === 'string' && VIEW_ID.test(saved.view)) target.view = saved.view;
                if (finite(saved.size)) target.size = clamp(Number(saved.size), LIMITS[dock].min, dock === 'bottom' ? 4000 : maxSize(dock));
            }
        }
        if (isObject(raw.sections)) {
            for (const [name, open] of Object.entries(raw.sections)) {
                if (VIEW_ID.test(name) && typeof open === 'boolean') model.sections[name] = open;
            }
        }
        return model;
    }

    // What belongs into localStorage: the arrangement without the transient parts.
    function serialize(model) {
        return { v: VERSION, layout: model.layout, layouts: model.layouts, sections: model.sections };
    }

    // Turns a version 1 state into the stored form of version 2: the arrangement plus the fields that keep their
    // meaning (tabs, recent files, split, font size). previewPrefs is the stored preview setting ({ viewport, width }).
    function migrate(v1, previewPrefs, width) {
        const old = isObject(v1) ? v1 : {};
        const model = defaults(width);
        const code = model.layouts.code;
        code.left.open = old.sidebarVisible !== false;
        if (finite(old.sidebarWidth) && Number(old.sidebarWidth) !== LEGACY_DEFAULTS.sidebarWidth) {
            code.left.size = clamp(Number(old.sidebarWidth), LIMITS.left.min, LIMITS.left.max);
        }
        if (old.sidebarView === 'outline') model.sections.outline = true;
        const panel = old.panelVisible === undefined ? old.terminalVisible : old.panelVisible;
        code.bottom.open = panel !== false;
        if (LEGACY_PANELS.includes(old.activePanel)) code.bottom.view = old.activePanel;
        if (finite(old.terminalHeight) && Number(old.terminalHeight) !== LEGACY_DEFAULTS.terminalHeight) {
            code.bottom.size = clamp(Number(old.terminalHeight), LIMITS.bottom.min, 4000);
        }
        const preview = isObject(previewPrefs) ? previewPrefs : {};
        if (finite(preview.width) && Number(preview.width) !== LEGACY_DEFAULTS.previewWidth) {
            code.right.size = clamp(Number(preview.width), LIMITS.right.min, LIMITS.right.max);
        }
        const stored = serialize(model);
        stored.openTabs = Array.isArray(old.openTabs) ? old.openTabs : [];
        stored.activeTabIndex = Number.isInteger(old.activeTabIndex) ? old.activeTabIndex : -1;
        stored.recentFiles = Array.isArray(old.recentFiles) ? old.recentFiles : [];
        stored.split = isObject(old.split) ? old.split : null;
        const fontSize = Number(old.editorFontSize);
        if (finite(old.editorFontSize) && (old.editorZoomExplicit === true || !LEGACY_DEFAULTS.fontSizes.includes(fontSize))) {
            stored.editorFontSize = clamp(fontSize, FONT_SIZE.min, FONT_SIZE.max);
            stored.editorZoomExplicit = true;
        }
        return stored;
    }

    function readJSON(storage, key) {
        try {
            const value = JSON.parse(storage.getItem(key) || 'null');
            return isObject(value) ? value : null;
        } catch (_) {
            return null; // damaged text or storage that is switched off
        }
    }

    // The stored state of this browser: version 2, else a migrated version 1, else null for a first start.
    // sanitize(result, width) turns it into the live model.
    function readState(storage, width) {
        const current = readJSON(storage, STATE_KEY);
        if (current) return current;
        const legacy = readJSON(storage, LEGACY_STATE_KEY);
        const preview = readJSON(storage, PREVIEW_PREFS_KEY);
        return legacy || preview ? migrate(legacy, preview, width) : null;
    }

    // ---- Questions -------------------------------------------------------------------------------------------------

    function mode(width) {
        if (!(Number(width) > 0) || Number(width) >= BREAK_RIGHT) return MODES.wide;
        return Number(width) >= BREAK_SIDES ? MODES.overlayRight : MODES.overlaySides;
    }

    function overlays(windowMode, dock) {
        if (dock === 'right') return windowMode === MODES.overlayRight || windowMode === MODES.overlaySides;
        return dock === 'left' && windowMode === MODES.overlaySides;
    }

    function dockState(model, dock) { return model.layouts[model.layout][dock]; }

    // Is the dock on screen in this window mode? The saved `open` alone does not say it: narrow windows and the start
    // page hide docks without forgetting that the user wants them.
    function isVisible(model, dock, windowMode) {
        if (overlays(windowMode, dock)) return model.overlay[dock];
        return model.scene ? model.revealed[dock] : dockState(model, dock).open;
    }

    // The view a dock shows: the wished one, else the first available one, else null for an empty dock.
    function resolveView(model, dock, availableIds) {
        const available = Array.isArray(availableIds) ? availableIds : [];
        const wished = dockState(model, dock).view;
        return available.includes(wished) ? wished : (available[0] || null);
    }

    // Lowest and highest size of a dock right now: its own limits, and in a measured window also what leaves the editor
    // its minimum. Used by the resizers (aria-valuemin, aria-valuemax) and by setSize().
    function sizeRange(model, dock, bounds = {}) {
        const min = LIMITS[dock].min;
        if (dock === 'bottom') return bottomRange(bounds);
        const own = maxSize(dock);
        if (!(Number(bounds.width) > 0)) return { min, max: own };
        const windowMode = mode(bounds.width);
        const frame = frameOf(bounds);
        if (overlays(windowMode, dock)) {
            return { min, max: Math.min(own, Math.max(0, Math.floor(bounds.width - frame.rail - 2 * frame.gap - OVERLAY_REST))) };
        }
        const other = dock === 'left' ? 'right' : 'left';
        const beside = !overlays(windowMode, other) && isVisible(model, other, windowMode);
        // The same order as in fit(): the right dock gives way to the left one down to its minimum, not the other way round.
        const otherSize = dock === 'left' ? LIMITS.right.min : Math.min(dockState(model, 'left').size, LIMITS.left.max);
        const taken = frame.rail + 2 * frame.gap + LIMITS.editor.min + frame.gap + (beside ? otherSize + frame.gap : 0);
        return { min, max: Math.max(min, Math.min(own, Math.floor(bounds.width - taken))) };
    }

    function frameOf(bounds) {
        return {
            rail: finite(bounds.rail) ? Number(bounds.rail) : FRAME.rail,
            gap: finite(bounds.gap) ? Number(bounds.gap) : FRAME.gap
        };
    }

    // The sizes to draw in a window of this size. A small window shrinks the right dock first, then the left one; the
    // result is never written back, so the sizes return with the space. options: { rail, gap } in px.
    function fit(model, width, height, options = {}) {
        const bounds = { ...options, width: Number(width) || 0, height: Number(height) || 0 };
        const windowMode = mode(bounds.width);
        const frame = frameOf(bounds);
        const result = { mode: windowMode };
        for (const dock of DOCKS) {
            const visible = isVisible(model, dock, windowMode);
            const range = sizeRange(model, dock, bounds);
            const overlay = overlays(windowMode, dock);
            const wished = dockState(model, dock).size;
            result[dock] = {
                visible,
                overlay,
                size: visible ? clamp(overlay ? Math.max(wished, OVERLAY_WIDTH) : wished, range.min, range.max) : 0,
                min: range.min,
                max: range.max
            };
        }
        if (bounds.width > 0) {
            const beside = ['left', 'right'].filter(dock => result[dock].visible && !result[dock].overlay);
            const used = beside.reduce((sum, dock) => sum + result[dock].size + frame.gap, frame.rail + 2 * frame.gap);
            let missing = LIMITS.editor.min - (bounds.width - used);
            for (const dock of ['right', 'left']) {
                if (missing <= 0 || !beside.includes(dock)) continue;
                const give = Math.min(missing, result[dock].size - LIMITS[dock].min);
                result[dock].size -= give;
                missing -= give;
            }
        }
        return result;
    }

    // ---- Changes ---------------------------------------------------------------------------------------------------

    function withDock(model, dock, patch) {
        const current = dockState(model, dock);
        if (Object.keys(patch).every(key => current[key] === patch[key])) return model;
        const layout = { ...model.layouts[model.layout], [dock]: { ...current, ...patch } };
        return { ...model, layouts: { ...model.layouts, [model.layout]: layout } };
    }

    function withFlag(model, group, dock, value, reset) {
        if (model[group][dock] === value && !reset) return model;
        return { ...model, [group]: { ...(reset || model[group]), [dock]: value } };
    }

    function setVisible(model, dock, visible, windowMode) {
        if (overlays(windowMode, dock)) {
            if (model.overlay[dock] === visible) return model;
            // Two docks laid over each other would hide the lower one: opening one closes the other.
            return withFlag(model, 'overlay', dock, visible, visible ? { left: false, right: false } : null);
        }
        if (model.scene) return withFlag(model, 'revealed', dock, visible);
        return withDock(model, dock, { open: visible });
    }

    // Opens a dock with this view. Without a view the dock comes back with the last one. In a narrow window a dock that lies
    // over the others closes when the one that opens is below it: who asks for a view sees it.
    function show(model, dock, view, windowMode) {
        if (!DOCKS.includes(dock)) return model;
        const next = typeof view === 'string' && VIEW_ID.test(view) ? withDock(model, dock, { view }) : model;
        return setVisible(overlays(windowMode, dock) ? next : closeOverlays(next), dock, true, windowMode);
    }

    function hide(model, dock, windowMode) {
        return DOCKS.includes(dock) ? setVisible(model, dock, false, windowMode) : model;
    }

    function toggle(model, dock, windowMode) {
        return DOCKS.includes(dock) ? setVisible(model, dock, !isVisible(model, dock, windowMode), windowMode) : model;
    }

    function closeOverlays(model) {
        return model.overlay.left || model.overlay.right ? { ...model, overlay: { left: false, right: false } } : model;
    }

    // bounds: { width, height, rail, gap, editorHeight } of the app; without them only the fixed limits apply.
    function setSize(model, dock, size, bounds = {}) {
        if (!DOCKS.includes(dock) || !finite(size)) return model;
        const range = sizeRange(model, dock, bounds);
        return withDock(model, dock, { size: clamp(Number(size), range.min, range.max) });
    }

    // A layout is a remembered arrangement. Choosing one also leaves the start page.
    function setLayout(model, layout) {
        if (!LAYOUTS.includes(layout) || (layout === model.layout && !model.scene)) return model;
        return { ...model, layout, ...transient() };
    }

    // 'start' shows the start page with all docks hidden. Leaving it brings the arrangement back; a dock the user opened
    // on the start page stays open.
    function setScene(model, scene) {
        const next = scene === 'start' ? 'start' : '';
        if (next === model.scene) return model;
        let result = model;
        if (!next) {
            for (const dock of DOCKS) if (model.revealed[dock]) result = withDock(result, dock, { open: true });
        }
        return { ...result, scene: next, revealed: noDocks() };
    }

    function setSection(model, name, open) {
        if (!VIEW_ID.test(String(name)) || (own(model.sections, name) && model.sections[name] === !!open)) return model;
        return { ...model, sections: { ...model.sections, [name]: !!open } };
    }

    return {
        VERSION, STATE_KEY, LEGACY_STATE_KEY, PREVIEW_PREFS_KEY, DOCKS, LAYOUTS, BREAK_RIGHT, BREAK_SIDES, RIGHT_OPEN_FROM,
        LIMITS, FRAME, MODES, defaults, defaultSize, sanitize, serialize, migrate, readState, mode, overlays, dockState,
        isVisible, resolveView, sizeRange, fit, show, hide, toggle, closeOverlays, setSize, setLayout, setScene, setSection
    };
});
