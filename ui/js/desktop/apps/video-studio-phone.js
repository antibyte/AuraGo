(function () {
    'use strict';

    // Phones (up to 650 px): the bar at the bottom opens the panels of the desktop as sheets over the timeline, so that the
    // picture stays in sight. "More" holds everything that has no room elsewhere. The last part is for fingers in every
    // width: a swipe scrolls the timeline, a tap chooses, a long press opens the menu or picks a clip up, two fingers zoom.
    // s.sheet names the open sheet: media, titles, effects, stickers, transitions, ai (the library), clip (the inspector),
    // more, or '' for none.
    const P = window.VideoStudioParts = window.VideoStudioParts || {};
    const PHONE = 650, LOW = 420;
    // Each library sheet is a tab of the library.
    const TABS = { media: 'media', titles: 'text', effects: 'effects', stickers: 'stickers', transitions: 'transitions', ai: 'ai' };
    const BAR = [['media', 'media', 'media', 'Media'], ['titles', 'titles', 'titlesTab', 'Titles'], ['effects', 'effects', 'effectsTab', 'Effects'], ['clip', 'gear', 'clipSection', 'Clip'], ['more', 'more', 'more', 'More']];
    const NAMES = { clip: ['clipSection', 'Clip'], more: ['more', 'More'], media: ['media', 'Media'], titles: ['titlesTab', 'Titles'], effects: ['effectsTab', 'Effects'], stickers: ['stickersTab', 'Stickers'], transitions: ['transitionsTab', 'Transitions'], ai: ['aiTab', 'AI'] };
    const EASE = 'cubic-bezier(.22, .8, .24, 1)', CLOSE_WAY = 70, CLOSE_SPEED = .5;

    const states = new WeakMap();
    // A phone on its side is as wide as a small window, but very low.
    const isPhone = s => !!s.app && (s.app.clientWidth <= PHONE || s.app.clientHeight <= LOW);
    const tr = (s, key, english) => P.tr(s, key, english);
    const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
    const still = () => !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // more: the element of the "More" sheet. leaving: ends the sheet that slides away. page: the inspector shows the project
    // instead of a clip. drag: a finger holds the sheet. press, pinch: see the last part.
    function stateOf(s) {
        let st = states.get(s);
        if (!st) { st = { more: null, leaving: null, page: false, drag: null, watch: null, chosen: false, press: null, pinch: null, grab: false, menuEvent: null, swallow: 0, tap: null }; states.set(s, st); }
        return st;
    }

    // ---- The bar ----
    function barMarkup(s, label) {
        return BAR.map(([id, icon, key, english]) => `<button type="button" data-sheet="${id}"${id === 'clip' ? ' data-sheet-button="clip"' : ''} aria-haspopup="dialog" aria-expanded="false">${P.icon(icon, 22)}<span>${label(key, english)}</span></button>`).join('');
    }
    // The button that stands for the open sheet: what "More" opened belongs to "More".
    function current(s) {
        if (!s.sheet) return '';
        if (s.sheet === 'clip') return stateOf(s).page ? 'more' : 'clip';
        if (!TABS[s.sheet]) return s.sheet;
        return ['media', 'titles', 'effects'].find(id => TABS[id] === s.libraryTab) || 'more';
    }
    const barButton = (s, id) => s.q(`[data-phone-bar] [data-sheet="${id}"]`);
    function chosen(s) { return !!s.project && (!!s.selectedClipId && !!P.T().clipFor(s.project, s.selectedClipId) || !!s.selectedAssetId && s.project.assets.some(item => item.id === s.selectedAssetId)); }
    function syncBar(s) {
        const now = isPhone(s) ? current(s) : '', st = stateOf(s), any = chosen(s), clip = barButton(s, 'clip');
        BAR.forEach(([id]) => { const button = barButton(s, id); if (button) button.setAttribute('aria-expanded', String(id === now)); });
        if (clip) {
            clip.disabled = !any && now !== 'clip';
            // The first clip that is chosen shows where its settings are.
            if (any && !st.chosen && !s.sheet && isPhone(s) && clip.animate && !still()) clip.firstElementChild.animate([{ transform: 'none' }, { transform: 'scale(1.28)' }, { transform: 'none' }], { duration: 360, easing: 'ease-out' });
        }
        st.chosen = any;
    }

    // ---- Sheets ----
    function sheetElement(s, id) { return id === 'more' ? stateOf(s).more : s.q(id === 'clip' ? '.vs-inspector' : '.vs-library'); }
    function show(s, id) {
        s.app.classList.toggle('vs-sheet-library', !!TABS[id]);
        s.app.classList.toggle('vs-sheet-inspector', id === 'clip');
    }
    // While it is a sheet, a panel is a dialog with a name, and it can take the focus itself.
    function role(el, name) {
        if (!el) return;
        if (name) {
            if (el._vsName == null) el._vsName = el.getAttribute('aria-label') || '';
            el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', name); el.tabIndex = -1;
        } else if (el._vsName != null) {
            el.removeAttribute('role'); el.removeAttribute('tabindex'); el.setAttribute('aria-label', el._vsName); el._vsName = null;
        }
    }
    // A sheet that still slides away is gone at once.
    function settle(s) {
        const st = stateOf(s), leaving = st.leaving;
        st.leaving = null;
        if (leaving) leaving();
    }
    // From below the bar, or from where a finger let go of it.
    function slideIn(el, from) {
        if (!el || still() || !el.animate) return;
        el.animate([{ transform: `translateY(${from == null ? el.offsetHeight : from}px)` }, { transform: 'none' }], { duration: from == null ? 280 : 180, easing: EASE });
    }
    function openSheet(s, wanted) {
        const st = stateOf(s), id = wanted === 'more' || wanted === 'clip' || TABS[wanted] ? wanted : 'media', before = s.sheet;
        if (!isPhone(s) || s.workspace !== 'edit' || !s.project) return false;
        if (P.closeMenu) P.closeMenu(s, false);
        if (P.closeMarkerPopover) P.closeMarkerPopover(s, false);
        if (P.closePopovers) P.closePopovers(s, null, false);
        settle(s);
        if (id !== 'clip') st.page = false;
        if (before && sheetElement(s, before) !== sheetElement(s, id)) role(sheetElement(s, before), '');
        if (before === 'more' && id !== 'more') dropMore(s);
        s.sheet = id;
        if (TABS[id] && s.libraryTab !== TABS[id] && P.setTab) P.setTab(s, TABS[id]);
        if (id === 'more' && !st.more) buildMore(s);
        show(s, id);
        const el = sheetElement(s, id);
        role(el, tr(s, ...NAMES[id]));
        P.syncPanels(s);
        syncInert(s);
        syncBar(s);
        // The panel was not laid out while it was closed: its pictures are drawn now.
        if (before !== id) P.fit(s);
        if (!before || (before === 'more') !== (id === 'more')) slideIn(el);
        if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
        // A command opens the library first and chooses its tab right after.
        queueMicrotask(() => {
            if (s.disposed || !TABS[s.sheet]) return;
            s.sheet = Object.keys(TABS).find(name => TABS[name] === s.libraryTab) || 'media';
            role(sheetElement(s, s.sheet), tr(s, ...NAMES[s.sheet]));
            syncBar(s);
        });
        return true;
    }
    // focus: gives the focus back to the button in the bar. animate: slides away, from where a finger let go of it.
    function closeSheet(s, { focus = true, animate = true, from = 0 } = {}) {
        const st = stateOf(s), was = s.sheet, back = current(s);
        if (!was) return false;
        const el = sheetElement(s, was), had = !!el && el.contains(document.activeElement);
        settle(s);
        s.sheet = '';
        st.page = false; st.drag = null;
        role(el, '');
        P.syncPanels(s);
        syncInert(s);
        syncBar(s);
        const gone = () => { el.style.transform = ''; el.inert = false; if (was === 'more') dropMore(s); if (!s.sheet) show(s, ''); };
        if (el && animate && isPhone(s) && !s.wsBusy && !still() && el.animate && el.offsetHeight) {
            const way = el.offsetHeight, run = el.animate([{ transform: `translateY(${from}px)` }, { transform: `translateY(${way}px)` }], { duration: Math.max(90, 200 * (1 - from / way)), easing: 'cubic-bezier(.4, 0, .9, .6)', fill: 'forwards' });
            el.inert = true;
            st.leaving = () => { run.onfinish = null; run.cancel(); gone(); };
            run.onfinish = () => settle(s);
        } else if (el) gone();
        const button = barButton(s, back);
        if (focus && button && !button.disabled && button.getClientRects().length) button.focus({ preventScroll: true });
        else if (focus || had) s.app.focus({ preventScroll: true });
        return true;
    }
    function syncInert(s) {
        P.syncInert(s);
        const bar = s.q('[data-phone-bar]');
        if (bar && s.sheet === 'more') bar.inert = true;
    }

    // ---- "More" ----
    const command = id => { let hit = null; (P.commands || []).forEach(item => { if (item.id === id) hit = item; }); return hit; };
    const can = (s, id) => { const item = command(id); return !!item && (!item.enabled || item.enabled(s) === true); };
    const mailButton = s => { const button = s.q('[data-email-export]'); return button && !button.disabled ? button : null; };
    // go: another sheet. cmd: a command of the command search. run: something else. stay: the sheet stays open.
    const TILES = [
        { go: 'stickers', icon: 'stickers', label: ['stickersTab', 'Stickers'] },
        { go: 'transitions', icon: 'transitions', label: ['transitionsTab', 'Transitions'] },
        { go: 'ai', icon: 'ai', label: ['aiTab', 'AI'], has: s => { const tab = s.q('[data-tab="ai"]'); return !!tab && !tab.hidden; } },
        { id: 'marks', icon: 'marker', label: ['markersList', 'Markers'], run: s => openPage(s) },
        { cmd: 'ws-plan', icon: 'plan', label: ['plan.modePlan', 'Plan'], has: s => { const tab = s.q('[data-plan-switch]'); return !!window.VideoStudioPlan && !!tab && !tab.hidden; } },
        { cmd: 'open-colour', icon: 'colour', label: ['cmdWsColour', 'Color'] },
        { cmd: 'project-all', icon: 'folder', label: ['projects', 'Projects'] },
        { id: 'find', icon: 'search', label: ['cmdSearch', 'Search commands'], run: s => { if (P.palette) P.palette.open(s); } },
        { cmd: 'fullscreen', icon: 'fullscreen', label: ['fullscreenShort', 'Full screen'], has: s => { const mat = s.q('.vs-preview-mat'); return !!mat && !!mat.requestFullscreen; } },
        { cmd: 'scopes', icon: 'scopes', label: ['scopes', 'Scopes'], has: s => !!P.setScopesOpen && s.app.clientWidth <= PHONE, lit: s => !!s.scopes && s.scopes.open },
        { cmd: 'export-frame', icon: 'frameOut', label: ['frameShort', 'Save frame'] },
        { cmd: 'project-settings', icon: 'gear', label: ['settingsShort', 'Settings'] }
    ];
    const guide = (name, key, english) => ({ cmd: 'guide-' + name, icon: 'guides', label: [key, english], stay: true, on: s => !!(s.view.guides || {})[name] });
    const SECTIONS = [
        { rows: [
            { cmd: 'snap', icon: 'snap', label: ['snap', 'Snap'], stay: true, on: s => s.snap !== false },
            { cmd: 'magnetic', icon: 'magnetic', label: ['cmdMagnetic', 'Magnetic: close gaps'], stay: true, on: s => !!s.magnetic },
            { cmd: 'linked', icon: 'link', label: ['linkedTip', 'Select picture and sound together'], stay: true, on: s => s.view.linked !== false },
            { cmd: 'monitor-mute', icon: 'speaker', label: ['playbackSound', 'Playback sound'], stay: true, on: s => !s.muted }
        ] },
        { title: ['viewInPicture', 'In the picture'], rows: [guide('safe', 'guideSafe', 'Safe area'), guide('title', 'guideTitle', 'Title area'), guide('centre', 'guideCentre', 'Center lines')] },
        { title: ['exportRange', 'Range'], rows: [
            { cmd: 'mark-in', icon: 'markIn', label: ['cmdMarkIn', 'Set the in point'] },
            { cmd: 'mark-out', icon: 'markOut', label: ['cmdMarkOut', 'Set the out point'] },
            { cmd: 'clear-inout', icon: 'close', label: ['clearInOut', 'Clear in and out'] },
            { cmd: 'range-render', icon: 'rangeRender', label: ['rangeRender', 'Render range exactly'] }
        ] },
        { title: ['preview', 'Preview'], rows: [
            { id: 'monitor', icon: 'view', label: ['monitor', 'Monitor'], modes: true },
            { id: 'quality', icon: 'sliders', label: ['previewQuality', 'Preview quality'], select: '[data-preview-quality]' }
        ] },
        { title: ['project', 'Project'], rows: [
            { id: 'format', icon: 'crop', label: ['projectFormat', 'Format of the project'], select: '[data-canvas]' },
            { cmd: 'save', icon: 'save', label: ['save', 'Save'], stay: true, note: s => { const word = s.q('[data-save-state] .vs-save-word'); return word ? word.textContent : ''; } },
            { id: 'jobs', icon: 'clock', label: ['backgroundJobs', 'Background jobs'], has: s => { const button = s.q('[data-action="jobs"]'); return !!button && !button.hidden; }, run: s => P.togglePopover(s, 'jobs') },
            { id: 'mail', icon: 'mail', label: ['mailExport', 'Send export by e-mail'], has: s => !!mailButton(s), run: s => mailButton(s).click() }
        ] }
    ];
    const entries = () => TILES.concat(...SECTIONS.map(section => section.rows));
    const keyOf = item => item.go || item.cmd || item.id;
    function rowMarkup(s, item) {
        const esc = value => P.esc(s, value), name = esc(tr(s, ...item.label)), id = keyOf(item), lead = P.icon(item.icon, 20);
        if (item.select) {
            const from = s.q(item.select);
            return `<label class="vs-more-row">${lead}<span>${name}</span><select data-more-select="${id}" aria-label="${name}">${from ? from.innerHTML : ''}</select></label>`;
        }
        if (item.modes) {
            const mode = (value, key, english) => `<button type="button" data-more-mode="${value}">${esc(tr(s, key, english))}</button>`;
            return `<div class="vs-more-row">${lead}<span>${name}</span><div class="vs-segmented" role="group" aria-label="${name}">${mode('source', 'sourceMonitor', 'Source')}${mode('timeline', 'programMonitor', 'Program')}</div></div>`;
        }
        return `<button type="button" class="vs-more-row" data-more="${id}"${item.on ? ' role="switch" aria-checked="false"' : ''}>${lead}<span>${name}</span>${item.note ? '<small></small>' : ''}${item.on ? P.icon('check', 18) : ''}</button>`;
    }
    function buildMore(s) {
        const st = stateOf(s), esc = value => P.esc(s, value), has = item => !item.has || item.has(s), el = document.createElement('div');
        el.className = 'vs-more-sheet';
        el.innerHTML = `<div class="vs-more-head"><strong>${esc(tr(s, 'more', 'More'))}</strong><button type="button" class="vs-icon-button" data-action="close-sheet" aria-label="${esc(tr(s, 'close', 'Close'))}">${P.icon('close', 20)}</button></div><div class="vs-more-body"><div class="vs-more-grid">`
            + TILES.filter(has).map(item => `<button type="button" data-more="${keyOf(item)}">${P.icon(item.icon, 22)}<span>${esc(tr(s, ...item.label))}</span></button>`).join('') + '</div>'
            + SECTIONS.map(section => `<section>${section.title ? `<h3>${esc(tr(s, ...section.title))}</h3>` : ''}${section.rows.filter(has).map(item => rowMarkup(s, item)).join('')}</section>`).join('') + '</div>';
        P.layerOf(s).append(el);
        st.more = el;
        syncMore(s);
        const chip = s.q('[data-save-state]');
        if (chip && window.MutationObserver) { st.watch = new MutationObserver(() => syncMore(s)); st.watch.observe(chip, { childList: true }); }
    }
    function dropMore(s) {
        const st = stateOf(s);
        if (st.watch) st.watch.disconnect();
        if (st.more) st.more.remove();
        st.watch = null; st.more = null;
    }
    // States change in place, so that the list keeps its scroll position and the focus.
    function syncMore(s) {
        const el = stateOf(s).more;
        if (!el || !s.project) return;
        entries().forEach(item => {
            const id = keyOf(item), button = el.querySelector(`[data-more="${id}"]`), select = el.querySelector(`[data-more-select="${id}"]`);
            if (button) {
                button.disabled = !!item.cmd && !can(s, item.cmd);
                if (item.lit) button.setAttribute('aria-pressed', String(item.lit(s)));
                if (item.on) button.setAttribute('aria-checked', String(item.on(s)));
                if (item.note) button.querySelector('small').textContent = item.note(s);
            }
            if (select) { const from = s.q(item.select); if (from) { select.value = from.value; select.disabled = from.disabled; } }
        });
        el.querySelectorAll('[data-more-mode]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.moreMode === (s.stageMode === 'source' ? 'source' : 'timeline'))));
    }
    // The page of the project: its markers, the range and the facts. It shows while nothing is chosen.
    function openPage(s) {
        s.selectedAssetId = '';
        P.setSelection(s, [], '');
        P.renderTimeline(s);
        P.renderInspector(s);
        stateOf(s).page = true;
        openSheet(s, 'clip');
    }
    function runMore(s, id) {
        const item = entries().find(entry => keyOf(entry) === id);
        if (!item) return;
        if (item.go) { openSheet(s, item.go); return; }
        const run = () => { if (item.run) item.run(s); else if (can(s, item.cmd)) command(item.cmd).run(s); };
        if (item.stay) { run(); syncMore(s); return; }
        if (item.id !== 'marks') closeSheet(s, { focus: false });
        run();
    }

    // ---- Clicks and keys ----
    function onClick(s, event) {
        const target = event.target, tab = target.closest('[data-phone-bar] [data-sheet]');
        if (tab) {
            if (tab.disabled) return true;
            // "More" stays lit while one of its sheets is open; a press on it goes back to the list.
            if (current(s) === tab.dataset.sheet && (s.sheet === 'more' || tab.dataset.sheet !== 'more')) closeSheet(s);
            else openSheet(s, tab.dataset.sheet);
            return true;
        }
        const more = target.closest('[data-more]');
        if (more) { if (!more.disabled) runMore(s, more.dataset.more); return true; }
        const mode = target.closest('[data-more-mode]');
        if (mode) { closeSheet(s, { focus: false }); P.setStageMode(s, mode.dataset.moreMode); return true; }
        if (s.sheet && isPhone(s) && target.closest('[data-action="close-sheet"], [data-action="close-inspector"]')) { closeSheet(s); return true; }
        return false;
    }
    function onChange(s, event) {
        const select = event.target.closest('[data-more-select]');
        if (!select) return false;
        const item = entries().find(entry => keyOf(entry) === select.dataset.moreSelect), from = item && s.q(item.select);
        if (from && !from.disabled) { from.value = select.value; from.dispatchEvent(new Event('change', { bubbles: true })); }
        syncMore(s);
        return true;
    }
    // Escape closes the sheet, unless something above it, or a field in it, has the key.
    function onKeyFirst(s, event) {
        if (event.key !== 'Escape' || !s.sheet || !isPhone(s)) return false;
        const target = event.target;
        if (s.q('[data-modal-host] .vs-modal, [data-conflict-host] .vs-modal') || s.palette || s.menu || s.markerPop && s.markerPop.el.isConnected || s.cropMode || s.maskMode) return false;
        if (Object.values(P.POPOVERS || {}).some(([, selector]) => { const pop = s.q(selector); return pop && !pop.hidden; })) return false;
        if (s.transitionPickerOpen && target.closest('[data-inspector]') || target.closest('.vs-value-input, .is-editing') || target.matches('input[type="search"]') && target.value) return false;
        closeSheet(s);
        event.preventDefault();
        event.stopPropagation();
        return true;
    }

    // ---- Moving a sheet with the finger: by its head, or by its content when that stands at the top ----
    const HEADS = '.vs-sheet-head, .vs-panel-head, .vs-insp-head, .vs-more-head', FIELDS = 'textarea, select, input, [role="slider"], .vs-wheel, .vs-dial, .vs-position-grid, .vs-fx-grip';
    function dragStart(s, y, time) {
        const el = sheetElement(s, s.sheet);
        el.getAnimations().forEach(run => run.cancel());
        stateOf(s).drag = { el, y, way: 0, points: [[time, y]] };
    }
    function dragMove(s, y, time) {
        const drag = stateOf(s).drag;
        if (!drag) return;
        drag.way = Math.max(0, y - drag.y);
        drag.points.push([time, y]);
        if (drag.points.length > 6) drag.points.shift();
        drag.el.style.transform = drag.way ? `translateY(${drag.way}px)` : '';
    }
    function dragEnd(s, time, cancelled) {
        const st = stateOf(s), drag = st.drag;
        st.drag = null;
        if (!drag) return;
        const recent = drag.points.filter(point => time - point[0] < 120), first = recent[0], last = recent[recent.length - 1];
        const speed = recent.length > 1 && last[0] > first[0] ? (last[1] - first[1]) / (last[0] - first[0]) : 0;
        if (!cancelled && s.sheet && (drag.way > CLOSE_WAY && speed > -.2 || drag.way > 16 && speed > CLOSE_SPEED)) { closeSheet(s, { from: drag.way }); return; }
        drag.el.style.transform = '';
        if (drag.way) slideIn(drag.el, drag.way);
    }
    // Touch events that hold back the scrolling are listened for at the window: Chrome only waits for listeners on the layer
    // that lies on top, and a theme may draw its glass above the app.
    function onTouch(s, type, fn, options) {
        (s.app.closest('.vd-window') || s.app).addEventListener(type, event => { if (s.app.contains(event.target)) fn(event); }, Object.assign({ signal: s.abort.signal }, options));
    }
    function wireDrag(s, signal) {
        const app = s.app, inSheet = target => { const el = s.sheet && isPhone(s) ? sheetElement(s, s.sheet) : null; return el && el.contains(target) ? el : null; };
        let pointer = 0, pull = null;
        app.addEventListener('pointerdown', event => {
            const head = event.target.closest(HEADS);
            if (pointer || event.button !== 0 || !head || !inSheet(head) || event.target.closest('button, input, select, a')) return;
            pointer = event.pointerId;
            dragStart(s, event.clientY, event.timeStamp);
            try { head.setPointerCapture(pointer); } catch (_) { /* synthetic pointer */ }
        }, { signal });
        app.addEventListener('pointermove', event => { if (pointer && event.pointerId === pointer) dragMove(s, event.clientY, event.timeStamp); }, { signal });
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type => app.addEventListener(type, event => {
            if (!pointer || event.pointerId !== pointer) return;
            pointer = 0;
            dragEnd(s, event.timeStamp, type === 'pointercancel');
        }, { signal }));
        onTouch(s, 'touchstart', event => {
            pull = null;
            const target = event.target, el = event.touches.length === 1 && !pointer ? inSheet(target) : null;
            if (!el || target.closest(HEADS + ', ' + FIELDS)) return;
            for (let at = target; at && at !== el; at = at.parentElement) if (at.scrollTop > 0) return;
            pull = { x: event.touches[0].clientX, y: event.touches[0].clientY, live: false };
        }, { passive: true });
        onTouch(s, 'touchmove', event => {
            if (!pull || event.touches.length !== 1) return;
            const touch = event.touches[0], x = touch.clientX - pull.x, y = touch.clientY - pull.y;
            if (!pull.live) {
                if (Math.hypot(x, y) < 3) return;
                if (y <= Math.abs(x) || !event.cancelable || !s.sheet || s.menu || s.fieldGesture) { pull = null; return; }
                pull.live = true;
                dragStart(s, touch.clientY, event.timeStamp);
            }
            event.preventDefault();
            dragMove(s, touch.clientY, event.timeStamp);
        }, { passive: false });
        ['touchend', 'touchcancel'].forEach(type => onTouch(s, type, event => { const live = pull && pull.live; pull = null; if (live) dragEnd(s, event.timeStamp, type === 'touchcancel'); }));
    }

    // ---- The keyboard of the phone: the field that is typed in keeps the room there is ----
    const TYPING = 'textarea, input:not([type="range"], [type="checkbox"], [type="radio"], [type="color"], [type="file"], [type="button"]), [contenteditable="true"]';
    function syncTyping(s) {
        const active = document.activeElement, on = isPhone(s) && s.app.clientHeight < 440 && !!active && s.app.contains(active) && active.matches(TYPING);
        if (s.app.classList.contains('vs-phone-typing') === on) return;
        s.app.classList.toggle('vs-phone-typing', on);
        if (on) requestAnimationFrame(() => { if (active.isConnected && document.activeElement === active) active.scrollIntoView({ block: 'nearest' }); });
    }

    // ---- Fingers ----
    // A finger on the timeline scrolls it, as everywhere on a phone. What a mouse does with a press, a finger does with a tap
    // (choose, seek, open), with the handles of the chosen clip (trim) and after a long press (menu, or move).
    const HOLD = 450, SLOP = 9, TWICE = 380;
    // What follows the finger from the first pixel on: a slow, small turn is not a long press.
    const FINE = '[role="slider"], input[type="range"], .vs-wheel, .vs-dial, .vs-jog, .vs-position-grid, .vs-transform, .vs-crop-rect, .vs-mask-shape, .vs-split-line, .vs-export-film, .vs-kf-diamond, .vs-ramp-point';
    let replaying = false;
    // The timeline asks what a press of a finger is: 'taken' = not a gesture of the timeline, 'ruler' = a flag that must not
    // hide the ruler, '' = as with a mouse.
    function touchDown(s, event) {
        const hit = event.target;
        if (event.pointerType !== 'touch' || replaying) return '';
        if (hit.closest('[data-marker-id]')) return 'ruler';
        if (hit.closest('[data-ruler], [data-range-edge]') || s.tool === 'trim' && hit.closest('[data-clip-id]')) return '';
        return 'taken';
    }
    // The end of the chosen clip under the finger: a little inside of the clip, more outside, so that a short clip can be moved.
    function edgeAt(s, x, y) {
        const clip = s.selectedClipId && !s.readonly && (s.tool || 'select') === 'select' ? s.q(`[data-timeline] [data-clip-id="${CSS.escape(s.selectedClipId)}"]`) : null, box = clip && clip.getBoundingClientRect();
        if (!box || y < box.top - 2 || y > box.bottom + 2) return null;
        const inside = Math.min(14, box.width * .3), reach = (away, side) => (away <= 26 && away >= -inside ? { side, away: Math.abs(away) } : null);
        const near = [reach(box.left - x, 'start'), reach(x - box.right, 'end')].filter(Boolean).sort((a, b) => a.away - b.away)[0];
        return near ? clip.querySelector(`[data-trim="${near.side}"]`) : null;
    }
    // The mark of a transition is small: a tap close to it means it.
    function cutAt(s, x, y) {
        const near = Array.from(s.app.querySelectorAll('[data-timeline] [data-transition]')).map(el => { const box = el.getBoundingClientRect(); return { el, away: Math.hypot(x - box.left - box.width / 2, y - box.top - box.height / 2) }; }).sort((a, b) => a.away - b.away)[0];
        return near && near.away <= 18 ? near.el : null;
    }
    // Gives the timeline the press that the finger began with, now as the start of a gesture.
    function replay(el, press) {
        replaying = true;
        try { el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: press.id, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX: press.x, clientY: press.y })); } finally { replaying = false; }
    }
    // Ends a gesture of the timeline that the first finger started; what it changed is put back.
    function stopGesture(id) { window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: id, pointerType: 'touch' })); }
    function wireTouch(s, signal) {
        const app = s.app, st = stateOf(s), on = (type, fn) => app.addEventListener(type, fn, { signal, capture: true });
        const drop = () => { const press = st.press; st.press = null; if (!press) return; clearTimeout(press.timer); if (press.dragged) press.dragged.setAttribute('draggable', 'true'); };
        const hold = press => {
            const target = press.target.isConnected ? press.target : document.elementFromPoint(press.x, press.y);
            if (st.press !== press || !target || !app.contains(target)) return;
            press.held = true;
            if (press.fine || press.target.closest('[data-marker-id]')) stopGesture(press.id);
            st.menuEvent = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, view: window, clientX: press.x, clientY: press.y, button: 2 });
            press.taken = !target.dispatchEvent(st.menuEvent);
            st.menuEvent = null;
            if (press.taken && navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(12);
        };
        // The finger moves on after a long press: the clip (or the flag) goes with it.
        const lift = press => {
            const marker = press.target.closest('[data-marker-id]'), clip = press.target.closest('[data-clip-id]');
            const now = marker ? s.q(`[data-timeline] [data-marker-id="${CSS.escape(marker.dataset.markerId)}"]`) : clip && s.q(`[data-timeline] [data-clip-id="${CSS.escape(clip.dataset.clipId)}"] > .vs-clip-face`);
            press.lifted = true;
            if (!now || s.readonly || s.tool === 'blade') return;
            if (P.closeMenu) P.closeMenu(s, false);
            replay(now, press);
        };
        on('pointerdown', event => {
            if (event.pointerType !== 'touch' || replaying) return;
            drop();
            st.swallow = 0; st.grab = false;
            if (!event.isPrimary || event.target.closest(TYPING + ', select')) return;
            const dragged = event.target.closest('[draggable="true"]'), press = { id: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp, target: event.target, dragged, fine: !!event.target.closest(FINE), edge: event.target.closest('.vs-timeline-scroll') && !event.target.closest('[data-ruler], .vs-track-label') ? edgeAt(s, event.clientX, event.clientY) : null, held: false, taken: false, lifted: false };
            // The browser's own drag would take the finger away.
            if (dragged) dragged.setAttribute('draggable', 'false');
            // When the page was busy, movements still wait for the next frame: they count before the time does.
            press.timer = window.setTimeout(() => requestAnimationFrame(() => window.setTimeout(() => { if (st.press === press && !signal.aborted) hold(press); }, 0)), HOLD);
            st.press = press;
        });
        on('pointermove', event => {
            const press = st.press, x = press ? event.clientX - press.x : 0, y = press ? event.clientY - press.y : 0;
            if (!press || press.id !== event.pointerId || Math.hypot(x, y) < (press.edge ? 3 : press.fine ? 1 : SLOP)) return;
            if (press.edge && !press.held && Math.abs(x) > Math.abs(y)) {
                drop();
                st.grab = true;
                if (press.edge.isConnected) replay(press.edge, press);
                return;
            }
            if (!press.held) drop(); else if (press.taken && !press.lifted) lift(press);
        });
        // A finger belongs to what it touched first. When the timeline takes it over, that is not the end of the gesture.
        on('lostpointercapture', event => { const body = s.q('[data-timeline]'); if (body && event.target !== body && body.contains(event.target) && body.hasPointerCapture(event.pointerId)) event.stopPropagation(); });
        on('pointercancel', event => { if (st.press && st.press.id === event.pointerId) drop(); });
        on('pointerup', event => {
            const press = st.press;
            if (!press || press.id !== event.pointerId) return;
            drop();
            if (press.held) { if (press.taken) st.swallow = event.timeStamp + 300; return; }
            const marker = press.target.closest('[data-marker-id]'), clip = press.target.closest('[data-timeline] [data-clip-id]');
            if (marker) { P.jumpToMarker(s, marker.dataset.markerId); return; }
            const cut = clip && (s.tool || 'select') === 'select' ? cutAt(s, press.x, press.y) : null;
            if (cut) { replay(cut, press); if (isPhone(s)) window.setTimeout(() => { if (!s.disposed && s.selectedClipId) openSheet(s, 'clip'); }, 0); return; }
            // Two taps on a title open its text.
            const id = clip ? clip.dataset.clipId : '', twice = id && st.tap && st.tap.id === id && event.timeStamp - st.tap.at < TWICE;
            st.tap = { id, at: event.timeStamp };
            if (twice && clip.classList.contains('vs-clip-text') && !s.readonly && (s.tool || 'select') === 'select') { st.tap = null; window.setTimeout(() => { if (!s.disposed && s.selectedClipId === id && !s.sheet) P.TL.openText(s); }, 0); }
        });
        on('click', event => { if (st.swallow && event.timeStamp < st.swallow) { event.preventDefault(); event.stopImmediatePropagation(); } st.swallow = 0; });
        // Some browsers send their own event for a long press, others none: the one from here counts. Text fields keep theirs.
        on('contextmenu', event => {
            if (event === st.menuEvent || !(event.pointerType === 'touch' || st.press) || event.target.closest(TYPING)) return;
            event.preventDefault();
            event.stopImmediatePropagation();
        });
        app.addEventListener('contextmenu', event => { if (event === st.menuEvent && !event.defaultPrevented) event.stopPropagation(); }, { signal });

        // Two fingers: the time between them follows their distance and their middle.
        const spread = touches => ({ gap: Math.max(24, Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY)), x: (touches[0].clientX + touches[1].clientX) / 2, y: (touches[0].clientY + touches[1].clientY) / 2 });
        onTouch(s, 'touchstart', event => {
            const scroll = event.touches.length === 2 ? event.target.closest('.vs-timeline-scroll') : null;
            st.pinch = scroll && scroll.contains(event.touches[0].target) ? Object.assign(spread(event.touches), { scroll }) : null;
            if (!st.pinch) return;
            if (st.press) stopGesture(st.press.id); else stopGesture(event.touches[0].identifier);
            drop();
            if (event.cancelable) event.preventDefault();
        }, { capture: true, passive: false });
        onTouch(s, 'touchmove', event => {
            if ((st.grab || st.press && st.press.taken) && event.cancelable) event.preventDefault();
            if (!st.pinch || event.touches.length !== 2) return;
            if (event.cancelable) event.preventDefault();
            const { scroll, gap, x } = st.pinch, next = spread(event.touches);
            Object.assign(st.pinch, next);
            if (next.x !== x) scroll.scrollLeft -= next.x - x;
            if (Math.abs(next.gap - gap) > .25) scroll.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, ctrlKey: true, clientX: next.x, clientY: next.y, deltaY: -Math.log(next.gap / gap) / .0016 }));
        }, { capture: true, passive: false });
        ['touchend', 'touchcancel'].forEach(type => onTouch(s, type, event => { if (event.touches.length < 2) st.pinch = null; }));
        signal.addEventListener('abort', drop, { once: true });
    }

    // A slider under a finger that only wants to scroll keeps its value: the browser would move it at the first touch. It
    // follows the finger from where it stands once the finger goes sideways, and a tap still sets it.
    function wireSliders(s, signal) {
        const app = s.app, st = stateOf(s), on = (type, fn) => app.addEventListener(type, fn, { signal, capture: true });
        let slide = null;
        const send = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
        const set = (el, value) => { if (el.value === String(value)) return; const before = el.value; el.value = value; if (el.value !== before) { slide.sent = true; send(el, 'input'); } };
        on('pointerdown', event => {
            if (event.pointerType !== 'touch') { slide = null; return; }
            if (!event.isPrimary) return;
            const el = event.target.closest('input[type="range"]');
            slide = el && !el.disabled ? { el, id: event.pointerId, start: el.value, wanted: el.value, x: event.clientX, y: event.clientY, live: false, off: false, sent: false, done: false } : null;
        });
        // What the browser makes of the finger is only noted, for the tap.
        ['input', 'change'].forEach(type => on(type, event => {
            if (!slide || !event.isTrusted || event.target !== slide.el) return;
            event.stopImmediatePropagation();
            if (!slide.live && !slide.done && type === 'input') slide.wanted = slide.el.value;
            if (!slide.done) slide.el.value = slide.now == null ? slide.start : slide.now;
        }));
        onTouch(s, 'touchmove', event => {
            if (!slide || slide.off || slide.done || event.touches.length !== 1) return;
            const { el } = slide, touch = event.touches[0], x = touch.clientX - slide.x, y = touch.clientY - slide.y;
            if (!slide.live) {
                if (Math.hypot(x, y) < 4) return;
                if (Math.abs(y) > Math.abs(x) || !event.cancelable || st.press && st.press.held) { slide.off = true; return; }
                slide.live = true;
                slide.x = touch.clientX;
            }
            event.preventDefault();
            const low = Number(el.min || 0), high = Number(el.max || 100), way = Math.max(40, el.offsetWidth - 16);
            set(el, clamp(Number(slide.start) + (touch.clientX - slide.x) / way * (high - low), low, high));
            slide.now = el.value;
        }, { passive: false });
        const end = (event, cancelled) => {
            const now = slide;
            if (!now || now.done || event.pointerId !== now.id) return;
            const held = st.press && st.press.held || st.swallow || s.menu;
            if (!cancelled && !now.live && !now.off && !held) { set(now.el, now.wanted); now.now = now.el.value; }
            now.done = true;
            if (now.sent) send(now.el, 'change');
            window.setTimeout(() => { if (slide === now) slide = null; }, 60);
        };
        on('pointerup', event => end(event, false));
        on('pointercancel', event => end(event, true));
    }

    function mount(s) {
        const signal = s.abort.signal;
        wireDrag(s, signal);
        wireSliders(s, signal);
        wireTouch(s, signal);
        // A press beside "More" closes it. Menus, dialogs and the command search above it do not count as beside.
        window.addEventListener('pointerdown', event => {
            if (s.sheet !== 'more' || !s.app.contains(event.target) || event.target.closest('.vs-more-sheet, .vs-context-menu, .vs-modal-backdrop, .vs-palette')) return;
            closeSheet(s, { focus: false });
        }, { signal, capture: true });
        ['focusin', 'focusout'].forEach(type => s.app.addEventListener(type, () => requestAnimationFrame(() => { if (!s.disposed) syncTyping(s); }), { signal }));
        signal.addEventListener('abort', () => dropMore(s), { once: true });
        syncBar(s);
    }
    // The wheels of the colour workspace lie below everything; on a phone they stand between the looks and the scopes, so that
    // all of it scrolls in one piece under the picture.
    function placeDeck(s) {
        const deck = s.q('[data-deck]'), scopes = s.q('[data-scope-panel]'), workspace = s.q('.vs-workspace'), phone = isPhone(s);
        if (!deck || !scopes || !workspace || workspace.contains(deck) === phone) return;
        if (phone) scopes.before(deck); else workspace.after(deck);
        if (s.workspace === 'colour' && s.project && P.regions.scopePanel) P.regions.scopePanel.render(s);
    }
    function onLayout(s) {
        placeDeck(s);
        if (!isPhone(s)) { if (s.sheet) closeSheet(s, { focus: false, animate: false }); syncTyping(s); syncBar(s); return; }
        // A window that got narrower with the drawer open: the drawer becomes the sheet of the clip.
        if (s.app.classList.contains('vs-show-inspector')) {
            const inspector = s.q('.vs-inspector');
            s.app.classList.remove('vs-show-inspector');
            inspector.removeAttribute('role'); inspector.removeAttribute('aria-modal');
            if (s.sheet || !openSheet(s, 'clip')) P.syncInert(s);
        }
        syncTyping(s);
        syncBar(s);
    }
    function onSelection(s) {
        const st = stateOf(s), any = chosen(s);
        if (s.sheet === 'clip' && any) st.page = false;
        if (s.sheet === 'clip' && !any && !st.page) closeSheet(s, { focus: false });
        syncBar(s);
    }

    (P.regions = P.regions || {}).phone = { ws: 'edit', markup: barMarkup, mount, render: s => { syncBar(s); syncMore(s); } };
    (P.onClick = P.onClick || []).unshift(onClick);
    (P.onChange = P.onChange || []).push(onChange);
    (P.onKeyFirst = P.onKeyFirst || []).push(onKeyFirst);
    (P.onLayout = P.onLayout || []).push(onLayout);
    (P.onSelection = P.onSelection || []).push(onSelection);
    (P.onJobs = P.onJobs || []).push(syncMore);
    Object.assign(P, { isPhone, openSheet, closeSheet, touchDown });
})();
