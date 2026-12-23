(function () {
    'use strict';

    // The command search (Ctrl+K). Every action of the editor is one entry of P.commands, and any module may add its own:
    //   P.commands.push({ id, label: ['key', 'English'], keys, ws, enabled(s), run(s), words })
    // - keys: 'Ctrl Shift Z'. ws: the workspaces it works in (a name or a list; none = everywhere).
    // - enabled(s): true, or false, or the reason as ['key', 'English'].
    // - words: more words to find it by, in any language. group and icon place it in the list.
    // - quiet: only shown for a search (long families such as transitions). has(s): left out when false.
    // - An id that comes twice counts once: the later entry wins.
    const P = window.VideoStudioParts = window.VideoStudioParts || {};
    const T = () => window.VideoStudioTimeline;
    const Fx = () => window.VideoStudioEffects;
    const tr = (s, key, fallback) => P.tr(s, key, fallback);
    const PREF_RECENT = 'aurago.videoStudio.recentCommands', RECENT = 5;
    const GROUPS = [
        ['play', 'cmdGroupPlay', 'Playback'], ['cut', 'cmdGroupCut', 'Cutting'], ['edit', 'edit', 'Edit'], ['clip', 'clipSection', 'Clip'], ['track', 'addTrack', 'Track'],
        ['marks', 'cmdGroupMarks', 'Markers and range'], ['view', 'mediaView', 'View'], ['insert', 'cmdGroupInsert', 'Insert'], ['library', 'library', 'Library'],
        ['workspace', 'cmdGroupWorkspace', 'Workspaces'], ['project', 'project', 'Project'], ['more', 'cmdGroupMore', 'More']
    ];
    const commands = P.commands = P.commands || [];

    /* ---- finding (no DOM) */
    function foldChar(char) { return char === 'ß' ? 'ss' : char.toLowerCase().normalize('NFD').replace(/\p{M}/gu, ''); }
    function fold(text) { return Array.from(String(text == null ? '' : text)).map(foldChar).join(''); }
    // 3 at the start, 2 at the start of a word, 1 inside, 0.5 when all words are somewhere, 0 not at all.
    function hit(text, query) {
        const where = fold(text), at = where.indexOf(query);
        if (at < 0) return query.includes(' ') && query.split(/\s+/).every(word => where.includes(word)) ? 0.5 : 0;
        return at === 0 ? 3 : /[\s:(„"'/–-]/.test(where[at - 1]) ? 2 : 1;
    }
    // names: { label, english, words, group }. The label in the page's language counts most, then the English name and the
    // other words, then the name of the group.
    function score(names, search) {
        const query = fold(search).trim().replace(/\s+/g, ' ');
        if (!query) return 1;
        const other = Math.max(hit(names.english, query), hit(names.words, query));
        return hit(names.label, query) || other * 0.15 || (hit([names.label, names.english, names.words, names.group].join(' '), query) ? 0.05 : 0);
    }
    // The label with the found part marked, also when an accent or a sharp s changes the length.
    function marked(text, search, esc) {
        const query = fold(search).trim(), chars = Array.from(String(text)), map = [];
        let folded = '';
        chars.forEach((char, i) => { const part = foldChar(char); for (let n = 0; n < part.length; n++) map.push(i); folded += part; });
        const wrap = (from, to) => esc(chars.slice(0, from).join('')) + '<mark>' + esc(chars.slice(from, to).join('')) + '</mark>' + esc(chars.slice(to).join(''));
        const at = query ? folded.indexOf(query) : -1;
        return at < 0 ? esc(text) : wrap(map[at], map[at + query.length - 1] + 1);
    }
    // Sorts entries { names, ... } into groups: the group with the best entry comes first, the order inside a group stays
    // the given one among equals.
    function rank(entries, search) {
        const match = text => entries.map(entry => ({ entry, points: score(entry.names, text) * (entry.quiet ? 0.6 : 1) })).filter(item => item.points > 0), groups = new Map();
        let found = match(search);
        // "ueber" for "über": tried when nothing has these letters.
        if (!found.length && /[aou]e/i.test(search)) found = match(search.replace(/([aou])e/gi, '$1'));
        found.forEach(item => { const name = item.entry.names.group; if (!groups.has(name)) groups.set(name, []); groups.get(name).push(item); });
        return Array.from(groups, ([name, list]) => ({ name, best: Math.max(...list.map(item => item.points)), list: list.sort((a, b) => b.points - a.points).map(item => item.entry) })).sort((a, b) => b.best - a.best);
    }

    /* ---- what can run now */
    function workspaceOf(s) { return s.workspace || (s.planMode ? 'plan' : 'edit'); }
    const WORKSPACES = { edit: ['cmdWsEdit', 'Edit'], plan: ['plan.modePlan', 'Plan'], colour: ['cmdWsColour', 'Colour'], export: ['export', 'Export'], start: ['projects', 'Projects'] };
    // '' when the command can run, otherwise the reason as text.
    function blocked(s, command) {
        const list = command.ws ? [].concat(command.ws) : null;
        if (list && !list.includes(workspaceOf(s))) { const name = WORKSPACES[list[0]] || WORKSPACES.edit; return tr(s, 'cmdOnlyIn', 'Only in {{name}}').split('{{name}}').join(tr(s, name[0], name[1])); }
        const state = command.enabled ? command.enabled(s) : true;
        if (state === false) return tr(s, 'cmdNotNow', 'Not possible right now');
        return Array.isArray(state) ? tr(s, state[0], state[1]) : typeof state === 'string' ? state : '';
    }
    function labelOf(s, command) {
        const label = typeof command.label === 'function' ? command.label(s) : command.label;
        return Array.isArray(label) ? tr(s, label[0], label[1]) : String(label || command.id);
    }
    function englishOf(s, command) { const label = typeof command.label === 'function' ? command.label(s) : command.label; return Array.isArray(label) ? label[1] : ''; }
    function usable(s) {
        const byId = new Map();
        registry(s).concat(commands).forEach(command => byId.set(command.id, command));
        return Array.from(byId.values()).filter(command => !command.has || command.has(s));
    }
    function recent(s) { try { const list = JSON.parse(P.readPref ? P.readPref(PREF_RECENT) || '[]' : '[]'); return Array.isArray(list) ? list.filter(id => typeof id === 'string').slice(0, RECENT) : []; } catch (_) { return []; } }
    function remember(s, id) { if (P.writePref) P.writePref(PREF_RECENT, JSON.stringify([id].concat(recent(s).filter(item => item !== id)).slice(0, RECENT))); }

    /* ---- the window */
    function clipName(s, clip) {
        if (clip.text) return String(clip.text).split('\n')[0];
        const asset = s.project.assets.find(item => item.id === clip.asset_id);
        return asset && P.assetDisplayName ? P.assetDisplayName(s, asset) : '';
    }
    // Markers and clips are results too: they move the playhead there.
    function places(s) {
        if (!s.project || !Array.isArray(s.project.tracks)) return [];
        const time = frame => window.VideoStudioTime.formatTime(frame, s.project), marks = tr(s, 'markersList', 'Markers'), clips = tr(s, 'clips', 'Clips');
        const markers = (s.project.markers || []).map(marker => ({ names: { label: marker.name || tr(s, 'marker', 'Marker'), english: '', words: marker.note || '', group: marks }, icon: 'markerFill', hint: time(marker.frame), run: () => P.jumpToMarker(s, marker.id) }));
        const kinds = { video: 'video', audio: 'wave', overlay: 'overlay' };
        const found = s.project.tracks.flatMap(track => track.clips.map(clip => ({ names: { label: clipName(s, clip), english: '', words: '', group: clips }, icon: clip.text ? 'titles' : kinds[track.kind], hint: time(clip.start), at: clip.start, run: () => {
            if (P.setWorkspace && workspaceOf(s) !== 'edit') P.setWorkspace(s, 'edit');
            P.setSelection(s, P.linkedIds(s, [clip.id], P.unlinked ? P.unlinked(s, false) : false), clip.id);
            P.renderTimeline(s);
            P.seekTo(s, clip.start);
        } })));
        return markers.concat(found.filter(item => item.names.label).sort((a, b) => a.at - b.at));
    }
    function entriesOf(s) {
        const names = new Map(GROUPS.map(([id, key, english]) => [id, [tr(s, key, english), english]]));
        return usable(s).map(command => {
            const group = names.get(command.group) || names.get('more');
            return { command, icon: command.icon, keys: command.keys, quiet: !!command.quiet, order: GROUPS.findIndex(item => item[0] === command.group), why: blocked(s, command), names: { label: labelOf(s, command), english: englishOf(s, command), words: [command.words || '', group[1]].join(' '), group: group[0] } };
        }).sort((a, b) => (a.order < 0 ? 99 : a.order) - (b.order < 0 ? 99 : b.order));
    }
    function close(s, focus) {
        const open = s.palette;
        if (!open) return;
        s.palette = null;
        open.abort.abort();
        open.el.remove();
        s.app.querySelectorAll('[data-action="palette"]').forEach(button => button.setAttribute('aria-expanded', 'false'));
        if (P.syncInert) P.syncInert(s);
        if (focus === false) return;
        const back = open.focus;
        if (back && back.isConnected && back.getClientRects().length && !back.disabled) back.focus({ preventScroll: true });
        else s.app.focus({ preventScroll: true });
    }
    function dialogOpen(s) { return !!s.q('[data-modal-host] .vs-modal, [data-conflict-host] .vs-modal'); }
    function open(s, search) {
        if (s.palette || dialogOpen(s) || s.disposed) return null;
        if (P.closeMenu) P.closeMenu(s, false);
        if (P.closePopovers && s.q('.vs-popover:not([hidden])')) P.closePopovers(s, null, false);
        if (P.closeMarkerPopover) P.closeMarkerPopover(s, false);
        if (P.tips) P.tips.hide(s);
        const active = document.activeElement, esc = value => P.esc(s, value), icon = (name, size) => P.icon(name, size), id = 'vs-palette-' + esc(s.id), title = esc(tr(s, 'cmdSearch', 'Search commands'));
        const el = document.createElement('div'), abort = new AbortController(), signal = abort.signal;
        el.className = 'vs-palette';
        el.setAttribute('role', 'dialog');
        el.setAttribute('aria-modal', 'true');
        el.setAttribute('aria-label', tr(s, 'cmdSearch', 'Search commands'));
        el.innerHTML = `<label class="vs-palette-field">${icon('search', 20)}<input type="text" role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls="${id}" aria-label="${title}" placeholder="${esc(tr(s, 'cmdPlaceholder', 'Find a command, clip or marker'))}" autocomplete="off" spellcheck="false"><kbd>Esc</kbd></label><div class="vs-palette-list" id="${id}" role="listbox" aria-label="${title}"></div>`;
        (P.layerOf ? P.layerOf(s) : s.app).append(el);
        const input = el.querySelector('input'), list = el.querySelector('.vs-palette-list'), entries = entriesOf(s), spots = places(s), last = recent(s);
        let shown = [], at = 0;
        const row = (entry, query) => {
            const n = shown.push(entry) - 1, keys = entry.keys && P.tips ? P.tips.keyNames(s, entry.keys) : [];
            return `<button type="button" role="option" id="${id}-${n}" tabindex="-1" data-n="${n}" aria-selected="false"${entry.why ? ' aria-disabled="true"' : ''}>${entry.icon ? icon(entry.icon, 18) : '<span class="vs-menu-gap"></span>'}<span>${marked(entry.names.label, query, esc)}</span>${entry.why ? `<small>${esc(entry.why)}</small>` : ''}${entry.hint ? `<small class="vs-num">${esc(entry.hint)}</small>` : ''}${keys.length ? `<span class="vs-keys">${keys.map(key => `<kbd>${esc(key)}</kbd>`).join('')}</span>` : ''}</button>`;
        };
        const focus = (n, scroll) => {
            const rows = list.querySelectorAll('[role="option"]');
            at = rows.length ? Math.max(0, Math.min(rows.length - 1, n)) : 0;
            rows.forEach((item, i) => { item.classList.toggle('is-active', i === at); item.setAttribute('aria-selected', String(i === at)); });
            if (rows.length) input.setAttribute('aria-activedescendant', rows[at].id); else input.removeAttribute('aria-activedescendant');
            if (scroll && rows[at]) { if (at === 0) list.scrollTop = 0; else rows[at].scrollIntoView({ block: 'nearest' }); }
        };
        const draw = () => {
            const query = input.value.trim(), byId = new Map(entries.map(entry => [entry.command.id, entry]));
            let groups;
            shown = [];
            list.scrollTop = 0;
            if (query) groups = rank(entries.concat(spots), query).map(group => ({ name: group.name, list: spots.includes(group.list[0]) ? group.list.slice(0, 6) : group.list }));
            else {
                const used = last.map(item => byId.get(item)).filter(Boolean), rest = entries.filter(entry => !used.includes(entry) && !entry.command.quiet);
                groups = (used.length ? [{ name: tr(s, 'cmdRecent', 'Recently used'), list: used }] : []).concat(Array.from(new Set(rest.map(entry => entry.names.group)), name => ({ name, list: rest.filter(entry => entry.names.group === name) })));
            }
            list.innerHTML = groups.map((group, n) => `<div role="group" aria-labelledby="${id}-g${n}" style="--rows:${group.list.length}"><h3 id="${id}-g${n}">${esc(group.name)}</h3>${group.list.map(entry => row(entry, query)).join('')}</div>`).join('')
                || `<p class="vs-palette-empty" role="status"><strong>${esc(tr(s, 'cmdNone', 'No command found'))}</strong><span>${esc(tr(s, 'cmdNoneHint', 'Try another word.'))}</span></p>`;
            // The first entry that can run is the one Enter takes.
            focus(Math.max(0, shown.findIndex(entry => !entry.why)));
        };
        const pick = n => {
            const entry = shown[n];
            if (!entry || entry.why) return;
            if (entry.command) remember(s, entry.command.id);
            close(s, true);
            if (entry.command) entry.command.run(s); else entry.run();
        };
        s.palette = { el, abort, focus: active && active !== document.body && s.app.contains(active) && !active.matches('.vs-value-input') ? active : null, move: by => focus(at + by, true), pick: () => pick(at) };
        s.app.querySelectorAll('[data-action="palette"]').forEach(button => button.setAttribute('aria-expanded', 'true'));
        input.addEventListener('input', event => { event.stopPropagation(); draw(); }, { signal });
        input.addEventListener('change', event => event.stopPropagation(), { signal });
        el.addEventListener('keydown', event => { if (!event.defaultPrevented) paletteKey(s, event); }, { signal });
        list.addEventListener('pointermove', event => { const button = event.target.closest('[role="option"]'); if (button && Number(button.dataset.n) !== at) focus(Number(button.dataset.n)); }, { signal });
        // The search field keeps the focus while the pointer works in the list.
        list.addEventListener('pointerdown', event => event.preventDefault(), { signal });
        list.addEventListener('mousedown', event => event.preventDefault(), { signal });
        list.addEventListener('click', event => { event.stopPropagation(); const button = event.target.closest('[role="option"]'); if (button) pick(Number(button.dataset.n)); }, { signal });
        window.addEventListener('pointerdown', event => { if (!el.contains(event.target)) close(s, true); }, { signal, capture: true });
        if (P.syncInert) P.syncInert(s);
        input.value = search || '';
        draw();
        input.focus({ preventScroll: true });
        return el;
    }
    function paletteKey(s, event) {
        const palette = s.palette, rows = 8;
        if (event.isComposing) return true;
        const step = { ArrowDown: 1, ArrowUp: -1, PageDown: rows, PageUp: -rows }[event.key];
        if (step) palette.move(step);
        else if (event.key === 'Enter') palette.pick();
        else if (event.key === 'Escape') close(s, true);
        else if (event.key !== 'Tab') return true; // the search field takes it
        event.preventDefault();
        event.stopPropagation();
        return true;
    }
    function isPaletteKey(event) { return (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && String(event.key).toLowerCase() === 'k'; }
    function onKey(s, event) {
        if (isPaletteKey(event)) {
            event.preventDefault();
            event.stopPropagation();
            if (s.palette) close(s, true); else open(s);
            return true;
        }
        return s.palette && s.palette.el.contains(event.target) ? paletteKey(s, event) : false;
    }
    function onClick(s, event) {
        const button = event.target.closest && event.target.closest('[data-action="palette"]');
        if (!button) return false;
        if (s.palette) close(s, true); else open(s);
        return true;
    }
    (P.onKeyFirst = P.onKeyFirst || []).push(onKey);
    (P.onClick = P.onClick || []).push(onClick);
    (P.onDispose = P.onDispose || []).push(s => close(s, false));

    /* ---- the commands of the editor */
    // Presses the button of an action. Where a layout has no such button, a hidden one goes the same way, so that read-only
    // and the other checks of the click handler still apply.
    function act(s, action, data) {
        const match = Object.entries(data || {}).map(([name, value]) => `[data-${name}="${value}"]`).join('');
        const real = s.q(`[data-action="${action}"]${match}:not(:disabled)`);
        if (real) { real.click(); return; }
        const button = document.createElement('button');
        button.type = 'button';
        button.hidden = true;
        button.dataset.action = action;
        Object.entries(data || {}).forEach(([name, value]) => { button.dataset[name] = value; });
        s.app.append(button);
        button.click();
        button.remove();
    }
    function choose(s, selector, value) { const select = s.q(selector); if (!select || select.disabled) return; select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })); }
    const READONLY = ['cmdReadonly', 'Read-only'], NO_PROJECT = ['noProject', 'No project'], NO_CLIP = ['cmdNoClip', 'No clip selected'], NOT_CLIP = ['commandNotForClip', 'Not possible for this clip'];
    const project = s => (s.project ? true : NO_PROJECT);
    const write = s => (!s.project ? NO_PROJECT : s.readonly ? READONLY : true);
    const all = (...checks) => s => { for (const check of checks) { const state = check(s); if (state !== true) return state; } return true; };
    const found = s => (s.project && s.selectedClipId ? T().clipFor(s.project, s.selectedClipId) : null);
    const clip = s => (P.selectedIds(s).length ? true : NO_CLIP);
    const single = s => (found(s) ? true : NO_CLIP);
    const caps = (name, reason) => s => (P.clipCapabilities(s)[name] ? true : reason || NOT_CLIP);
    const visual = s => (found(s) && found(s).track.kind !== 'audio' ? true : found(s) ? NOT_CLIP : NO_CLIP);
    const under = s => (P.selectedIds(s).some(id => { const item = T().clipFor(s.project, id); return !!item && s.frame > item.clip.start && s.frame < item.clip.start + item.clip.duration; }) ? true : ['cmdNotUnder', 'Playhead not in the clip']);
    const board = s => (P.clipboardReady(s) ? true : ['cmdNoCopy', 'Nothing copied']);
    const marks = s => ((s.project.markers || []).length ? true : ['cmdNoMarkers', 'No markers']);
    const point = which => s => (P.inOut(s)[which] != null ? true : ['cmdNotSet', 'Not set']);
    const asset = s => (s.project && s.selectedAssetId && s.project.assets.some(item => item.id === s.selectedAssetId) ? true : ['cmdNoMedia', 'No media selected']);
    const source = s => (s.sourceAssetId ? true : ['cmdNoSource', 'No source open']);
    // The track of the selected clip.
    const track = s => found(s) && found(s).track;
    const trackDo = action => s => P.runTrackAction(s, track(s).id, action);
    const room = kind => s => (T().trackCapacity(s.project, kind) ? true : ['cmdTracksFull', 'No more tracks of this kind']);
    // The gap at the playhead: on the track of the selected clip first, then on the others.
    function gap(s) {
        const tracks = (track(s) ? [track(s)] : []).concat(s.project.tracks);
        return tracks.find(item => !item.locked && window.VideoStudioEdit.gapAt(s.project, item.id, s.frame)) || null;
    }
    const toolName = (key, english) => s => { const name = tr(s, key, english); return P.tips ? P.tips.parseTitle(s, name).text : name; };
    const keyframe = code => s => { const item = P.keyframeCommand(s, { altKey: true, code }); if (item) item.run(); };
    const step = frames => s => P.seekTo(s, s.frame + frames(s));
    const second = s => Math.round(P.rateOf(s));
    const withName = (key, english, value) => s => tr(s, key, english) + ': ' + value(s);

    function add(group, list) { list.forEach(([id, icon, label, keys, run, enabled, more]) => commands.push(Object.assign({ id, group, icon, label, keys, run, enabled: enabled || project }, more))); }
    const VIEWER = { ws: ['edit', 'colour', 'export'] }, EDIT = { ws: 'edit' };

    add('play', [
        ['play', 'play', ['shortcutPlay', 'Play / pause'], 'Space', s => P.togglePlay(s), project, { ...VIEWER, words: 'start stop anhalten wiedergabe' }],
        ['step-back', 'frameBack', ['cmdFrameBack', 'Previous frame'], '←', step(() => -1), project, { ...VIEWER, words: 'einzelbild frame zurück' }],
        ['step-forward', 'frameForward', ['cmdFrameNext', 'Next frame'], '→', step(() => 1), project, { ...VIEWER, words: 'einzelbild frame vor' }],
        ['second-back', 'frameBack', ['cmdSecondBack', 'One second back'], 'Shift ←', step(s => -second(s)), project, VIEWER],
        ['second-forward', 'frameForward', ['cmdSecondNext', 'One second forward'], 'Shift →', step(second), project, VIEWER],
        ['seek-start', 'toStart', ['cmdToStart', 'Go to the start'], 'Home', s => P.seekTo(s, 0), project, { ...VIEWER, words: 'beginn begin' }],
        ['seek-end', 'toEnd', ['cmdToEnd', 'Go to the end'], 'End', s => P.seekTo(s, P.projectDuration(s)), project, { ...VIEWER, words: 'schluss' }],
        ['goto-time', 'cursorIn', ['goToTitle', 'Go to timecode'], 'Ctrl G', s => P.openGoTo(s), project, { ...VIEWER, words: 'zeit time springen jump' }],
        ['edit-prev', 'cursorIn', ['cmdEditPrev', 'Previous edit point'], '↑', s => P.stepEditPoint(s, -1), project, { ...VIEWER, words: 'schnittpunkt cut' }],
        ['edit-next', 'cursorIn', ['cmdEditNext', 'Next edit point'], '↓', s => P.stepEditPoint(s, 1), project, { ...VIEWER, words: 'schnittpunkt cut' }],
        ['shuttle-back', 'reverse', ['cmdShuttleBack', 'Play backwards, again: faster'], 'J', s => s.shuttle.press('j'), project, { ...VIEWER, words: 'shuttle jkl' }],
        ['shuttle-stop', 'pause', ['cmdShuttleStop', 'Stop'], 'K', s => { s.shuttle.press('k'); s.shuttle.release('k'); }, project, { ...VIEWER, words: 'shuttle jkl pause' }],
        ['shuttle-forward', 'speed', ['cmdShuttleNext', 'Play forwards, again: faster'], 'L', s => s.shuttle.press('l'), project, { ...VIEWER, words: 'shuttle jkl' }],
        ['loop', 'loop', ['loop', 'Loop'], '', s => P.toggleLoop(s), project, { ...VIEWER, words: 'wiederholen repeat endlos' }],
        ['fullscreen', 'fullscreen', ['fullscreen', 'Full screen preview'], '', s => act(s, 'fullscreen'), project, VIEWER]
    ]);
    add('cut', [
        ['tool-select', 'pointer', toolName('toolSelect', 'Selection tool (V)'), 'V', s => P.setTool(s, 'select'), project, { ...EDIT, words: 'selection tool pfeil' }],
        ['tool-trim', 'trim', toolName('toolTrim', 'Trim tool (T)'), 'T', s => P.setTool(s, 'trim'), write, { ...EDIT, words: 'trim tool kürzen' }],
        ['tool-blade', 'blade', toolName('toolBlade', 'Blade tool (B)'), 'B', s => P.setTool(s, 'blade'), write, { ...EDIT, words: 'blade tool razor klinge schere' }],
        ['split', 'split', ['cmdSplit', 'Split at the playhead'], 'S', s => P.splitSelection(s), all(write, clip, under), { ...EDIT, words: 'schneiden trennen cut' }],
        ['trim-start', 'trim', ['cmdTrimStart', 'Trim the start to the playhead'], 'Q', s => P.trimToPlayhead(s, 'start'), write, { ...EDIT, words: 'ripple kürzen anfang' }],
        ['trim-end', 'trim', ['cmdTrimEnd', 'Trim the end to the playhead'], 'W', s => P.trimToPlayhead(s, 'end'), write, { ...EDIT, words: 'ripple kürzen ende' }],
        ['delete', 'trash', ['delete', 'Delete'], 'Del', s => P.deleteSelection(s, false), all(write, clip), { ...EDIT, words: 'entfernen remove clip' }],
        ['ripple-delete', 'magnetic', ['rippleDelete', 'Ripple delete'], 'Shift Del', s => P.deleteSelection(s, true), all(write, clip), { ...EDIT, words: 'entfernen lücke' }],
        ['delete-gap', 'magnetic', ['rippleDeleteGap', 'Delete gap'], '', s => { const at = gap(s); if (at) P.deleteGap(s, at.id, s.frame); }, all(write, s => (gap(s) ? true : ['commandNoGap', 'No gap at this place'])), { ...EDIT, words: 'schließen close' }],
        ['duplicate', 'duplicate', ['duplicate', 'Duplicate'], 'Ctrl D', s => P.duplicateSelection(s), all(write, clip), { ...EDIT, words: 'verdoppeln clip' }],
        ['nudge-back', 'frameBack', ['cmdNudgeBack', 'Move clip 1 frame left'], 'Alt ←', s => P.nudgeSelection(s, -1), all(write, clip), { ...EDIT, words: 'nudge verschieben' }],
        ['nudge-forward', 'frameForward', ['cmdNudgeNext', 'Move clip 1 frame right'], 'Alt →', s => P.nudgeSelection(s, 1), all(write, clip), { ...EDIT, words: 'nudge verschieben' }],
        ['nudge-back-10', 'frameBack', ['cmdNudgeBack10', 'Move clip 10 frames left'], 'Alt Shift ←', s => P.nudgeSelection(s, -10), all(write, clip), { ...EDIT, words: 'nudge verschieben' }],
        ['nudge-forward-10', 'frameForward', ['cmdNudgeNext10', 'Move clip 10 frames right'], 'Alt Shift →', s => P.nudgeSelection(s, 10), all(write, clip), { ...EDIT, words: 'nudge verschieben' }],
        ['snap', 'snap', ['snap', 'Snap'], 'N', s => act(s, 'snap'), project, { ...EDIT, words: 'snapping magnet fangen' }],
        ['magnetic', 'magnetic', ['cmdMagnetic', 'Magnetic: close gaps'], '', s => P.toggleMagnetic(s), write, { ...EDIT, words: 'magnetisch lücken' }]
    ]);
    add('edit', [
        ['undo', 'undo', ['undo', 'Undo'], 'Ctrl Z', s => act(s, 'undo'), all(write, s => ((s.history || []).length || s.textBefore ? true : ['cmdNothingUndo', 'Nothing to undo'])), { words: 'zurück back', ws: ['edit', 'colour', 'export'] }],
        ['redo', 'redo', ['redo', 'Redo'], 'Ctrl Shift Z', s => act(s, 'redo'), all(write, s => ((s.redo || []).length ? true : ['cmdNothingRedo', 'Nothing to redo'])), { words: 'wiederherstellen', ws: ['edit', 'colour', 'export'] }],
        ['cut', '', ['cut', 'Cut'], 'Ctrl X', s => P.cutSelection(s), all(write, clip), EDIT],
        ['copy', '', ['copyClips', 'Copy'], 'Ctrl C', s => P.copySelection(s), all(project, clip), EDIT],
        ['paste', '', ['paste', 'Paste'], 'Ctrl V', s => P.pasteClipboard(s, 'overwrite'), all(write, board), EDIT],
        ['paste-insert', '', ['pasteInsert', 'Paste insert'], 'Ctrl Shift V', s => P.pasteClipboard(s, 'insert'), all(write, board), EDIT],
        ['paste-attributes', '', ['pasteAttributes', 'Paste attributes…'], 'Ctrl Alt V', s => P.openPasteAttributes(s), all(write, board, clip), { ...EDIT, words: 'eigenschaften effekte look übertragen' }],
        ['select-all', '', ['selectAll', 'Select all'], 'Ctrl A', s => P.selectAll(s), project, { ...EDIT, words: 'markieren clips' }],
        ['deselect', '', ['cmdDeselect', 'Clear the selection'], '', s => { P.setSelection(s, [], ''); P.renderTimeline(s); P.renderInspector(s); }, all(project, clip), { ...EDIT, words: 'deselect abwählen aufheben' }],
        ['select-forward', '', ['selectForward', 'Select forward on track'], '', s => P.selectForward(s, track(s).id, found(s).clip.start), all(project, single), EDIT]
    ]);
    add('clip', [
        ['clip-link', 'link', s => (P.clipCapabilities(s).linked ? ['unlink', 'Unlink'] : ['link', 'Link']), 'Ctrl L', s => P.toggleLink(s), all(write, clip, caps('linkable', ['linkNeedsMore', 'Select two or more clips first.'])), { ...EDIT, words: 'gruppe ton bild verbinden' }],
        ['clip-disable', 'power', s => (found(s) && found(s).clip.disabled ? ['enable', 'Enable'] : ['disable', 'Disable']), 'Shift E', s => P.toggleDisabled(s), all(write, single), { ...EDIT, words: 'stumm ausblenden off' }],
        ['speed', 'speed', ['cmdSpeed', 'Change the speed'], '', s => P.focusSpeed(s), all(write, single, caps('retimable')), { ...EDIT, words: 'zeitlupe zeitraffer slow motion tempo rampe' }],
        ['clip-detach', 'detach', ['detachAudio', 'Detach audio'], '', s => P.detachAudio(s), all(write, single, caps('detachable')), { ...EDIT, words: 'ton trennen sound' }],
        ['clip-reattach', 'detach', ['reattachAudio', 'Reattach audio'], '', s => P.reattachAudio(s), all(write, single, caps('reattachable')), { ...EDIT, words: 'ton sound' }],
        ['clip-reverse', 'reverse', ['reverse', 'Reverse'], '', s => P.clipCommand(s, 'reverse'), all(write, single, caps('reversible')), { ...EDIT, words: 'umkehren backwards' }],
        ['clip-freeze', 'freeze', ['freezeFrame', 'Freeze frame'], '', s => P.clipCommand(s, 'freeze'), all(write, single, under, caps('freezable')), { ...EDIT, words: 'einfrieren still' }],
        ['clip-export-frame', 'frameOut', ['cmdClipFrame', 'Export a frame of the clip as PNG'], '', s => P.clipCommand(s, 'export-frame'), all(write, single, caps('exportable')), { ...EDIT, words: 'screenshot foto' }],
        ['fill-frame', 'fill', ['cmdFillFrame', 'Fit the clip to the whole frame'], '', s => act(s, 'fill-frame'), all(write, visual), { ...EDIT, words: 'einpassen fit position größe vollbild full frame' }],
        ['crop-mode', 'crop', ['cropMode', 'Crop in the preview'], '', s => P.setCropMode(s, !s.cropMode), all(write, visual, under), { ...EDIT, words: 'zuschneiden beschneiden' }],
        ['clip-menu', 'more', ['shortcutMenu', 'Clip menu'], 'Shift F10', s => { const el = s.app.querySelector(`[data-clip-id="${CSS.escape(s.selectedClipId)}"]`), rect = (el || s.app).getBoundingClientRect(), app = s.app.getBoundingClientRect(); P.openClipMenu(s, s.selectedClipId, Math.max(app.left + 8, rect.left + 8), Math.min(app.bottom - 8, rect.bottom)); }, all(project, single), { ...EDIT, quiet: true, words: 'kontextmenü context menu' }],
        ['set-key', 'diamondFilled', ['cmdKeyframe', 'Set or remove keyframes at the playhead'], 'Alt K', keyframe('KeyK'), all(write, visual), { ws: ['edit', 'colour'], words: 'animation' }],
        ['key-prev', 'chevronLeft', ['keyframePrevShort', 'Previous keyframe'], 'Alt ↑', keyframe('ArrowUp'), all(project, visual), { ws: ['edit', 'colour'] }],
        ['key-next', 'chevronRight', ['keyframeNextShort', 'Next keyframe'], 'Alt ↓', keyframe('ArrowDown'), all(project, visual), { ws: ['edit', 'colour'] }],
        ['key-rows', 'diamond', s => (s.view.keyRows ? ['keyRowsHide', 'Hide the keyframes below the clip'] : ['keyRowsShow', 'Show the keyframes below the clip']), '', s => P.toggleKeyRows(s, s.selectedClipId), all(project, visual, s => (P.hasKeyRows(s, s.selectedClipId) ? true : ['commandNotForClip', 'Not possible for this clip'])), { ...EDIT, words: 'animation spuren raute diamond' }]
    ]);
    ['', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'].forEach(color => add('clip', [
        ['label-' + (color || 'none'), 'label', withName('label', 'Label', s => (color ? tr(s, 'color_' + color, color) : tr(s, 'none', 'None'))), '', s => P.setLabel(s, color), all(write, clip), { ...EDIT, quiet: true, words: 'label color colour farbe ' + color }]
    ]));
    add('track', [
        ['track-video', 'addTrack', ['cmdTrackVideo', 'Add a video track'], '', s => P.addTrack(s, 'video'), all(write, room('video')), { ...EDIT, words: 'spur hinzufügen' }],
        ['track-overlay', 'addTrack', ['cmdTrackOverlay', 'Add a title track'], '', s => P.addTrack(s, 'overlay'), all(write, room('overlay')), { ...EDIT, words: 'spur overlay hinzufügen' }],
        ['track-audio', 'addTrack', ['cmdTrackAudio', 'Add an audio track'], '', s => P.addTrack(s, 'audio'), all(write, room('audio')), { ...EDIT, words: 'spur ton hinzufügen' }],
        ['track-above', 'addTrack', ['addTrackAbove', 'Add track above'], '', s => P.addTrackBeside(s, track(s).id, 'above'), all(write, single, s => room(track(s).kind)(s)), { ...EDIT, quiet: true }],
        ['track-below', 'addTrack', ['addTrackBelow', 'Add track below'], '', s => P.addTrackBeside(s, track(s).id, 'below'), all(write, single, s => room(track(s).kind)(s)), { ...EDIT, quiet: true }],
        ['track-mute', 'speakerOff', s => (track(s) && track(s).muted ? ['unmute', 'Unmute track'] : ['mute', 'Mute track']), '', trackDo('mute'), all(write, single, s => (track(s).kind === 'overlay' ? NOT_CLIP : true)), { ...EDIT, words: 'stumm ton' }],
        ['track-solo', 'solo', ['cmdTrackSolo', 'Solo the track'], '', trackDo('solo'), all(project, single, s => (track(s).kind === 'audio' ? true : NOT_CLIP)), { ...EDIT, words: 'nur diese spur hören' }],
        ['track-hide', 'eyeOff', s => (track(s) && track(s).hidden ? ['show', 'Show track'] : ['hide', 'Hide track']), '', trackDo('hide'), all(write, single, s => (track(s).kind === 'audio' ? NOT_CLIP : true)), { ...EDIT, words: 'sichtbar' }],
        ['track-lock', 'lock', s => (track(s) && track(s).locked ? ['unlock', 'Unlock track'] : ['lock', 'Lock track']), '', trackDo('lock'), all(write, single), { ...EDIT, words: 'schützen protect' }],
        ['track-target', 'cursorIn', ['targetTrack', 'Target track'], '', trackDo('target'), all(project, single), { ...EDIT, quiet: true }],
        ['track-rename', 'edit', ['renameTrack', 'Rename track'], '', trackDo('rename'), all(write, single), { ...EDIT, quiet: true, words: 'name' }],
        ['track-delete', 'trash', ['deleteTrack', 'Delete track'], '', trackDo('remove'), all(write, single), { ...EDIT, quiet: true, words: 'entfernen' }]
    ]);
    [['s', 'heightSmall', 'Small'], ['m', 'heightMedium', 'Medium'], ['l', 'heightLarge', 'Large']].forEach(([size, key, english]) => add('track', [
        ['track-height-' + size, 'layers', withName('cmdTrackHeight', 'Track height', s => tr(s, key, english)), '', s => P.setTrackHeight(s, track(s).id, size), all(project, single), { ...EDIT, quiet: true, words: 'track height ' + english }]
    ]));
    add('marks', [
        ['add-marker', 'marker', ['addMarker', 'Add marker'], 'M', s => P.addMarkerAtPlayhead(s), write, { ...VIEWER, words: 'flagge setzen' }],
        ['marker-next', 'chevronRight', ['shortcutMarkerNext', 'Next marker'], 'Shift M', s => P.stepMarker(s, 1), all(project, marks), VIEWER],
        ['marker-prev', 'chevronLeft', ['shortcutMarkerPrev', 'Previous marker'], 'Ctrl Shift M', s => P.stepMarker(s, -1), all(project, marks), VIEWER],
        ['mark-in', 'markIn', ['cmdMarkIn', 'Set the in point'], 'I', s => P.setInOut(s, 'in'), write, { ...VIEWER, words: 'einpunkt eingang' }],
        ['mark-out', 'markOut', ['cmdMarkOut', 'Set the out point'], 'O', s => P.setInOut(s, 'out'), write, { ...VIEWER, words: 'auspunkt ausgang' }],
        ['go-in', '', ['cmdGoIn', 'Go to the in point'], 'Shift I', s => P.goToInOut(s, 'in'), all(project, point('in')), VIEWER],
        ['go-out', '', ['cmdGoOut', 'Go to the out point'], 'Shift O', s => P.goToInOut(s, 'out'), all(project, point('out')), VIEWER],
        ['clear-inout', '', ['clearInOut', 'Clear in and out'], 'Alt X', s => P.clearInOut(s), all(write, s => (P.inOut(s).in != null || P.inOut(s).out != null ? true : ['cmdNotSet', 'Not set'])), { ...VIEWER, words: 'bereich entfernen' }],
        ['range-render', 'rangeRender', ['rangeRender', 'Render range exactly'], '', s => P.startRangeRender(s), all(write, s => (P.inOut(s).in != null && P.inOut(s).out != null ? true : ['cmdNoRange', 'No in and out point'])), { ws: ['edit', 'export'], words: 'vorschau vergleich compare', has: () => !!P.startRangeRender }]
    ]);
    add('view', [
        ['zoom-in', 'plus', ['cmdZoomIn', 'Zoom the timeline in'], '+', s => act(s, 'zoom-in'), project, { ...EDIT, words: 'vergrößern größer' }],
        ['zoom-out', 'minus', ['cmdZoomOut', 'Zoom the timeline out'], '−', s => act(s, 'zoom-out'), project, { ...EDIT, words: 'verkleinern kleiner' }],
        ['zoom-fit', 'fit', ['zoomFit', 'Show whole project'], 'Shift Z', s => act(s, 'zoom-fit'), project, { ...EDIT, words: 'einpassen fit zeitleiste timeline' }],
        ['toggle-library', 'panelLeft', ['cmdLibrary', 'Show or hide the library'], '', s => act(s, 'toggle-library'), project, { ...EDIT, words: 'panel bibliothek leiste' }],
        ['toggle-inspector', 'panelFull', ['cmdInspector', 'Show or hide the inspector'], '', s => act(s, 'toggle-inspector'), project, { ...EDIT, words: 'panel inspektor eigenschaften' }],
        ['inspector-size', 'panelHalf', ['cmdInspectorSize', 'Change the inspector height'], '', s => act(s, 'inspector-size'), project, { ...EDIT, words: 'panel halb', has: s => !!s.q('[data-action="inspector-size"]') }],
        ['safe-guides', 'guides', ['safeGuides', 'Safe areas'], '', s => act(s, 'safe-guides'), project, { ...VIEWER, words: 'hilfslinien guides raster schutzbereich' }],
        ['scopes', 'scopes', ['scopes', 'Scopes'], '', s => P.setScopesOpen(s, !(s.scopes && s.scopes.open)), project, { ws: 'edit', words: 'histogramm waveform vektorskop', has: () => !!P.setScopesOpen }],
        ['export-frame', 'frameOut', ['exportFrame', 'Export frame as PNG'], '', s => act(s, 'export-frame'), write, { ...VIEWER, words: 'screenshot standbild foto', has: () => !!P.exportCompositeFrame }],
        ['shortcuts', 'keyboard', ['shortcuts', 'Keyboard shortcuts'], '?', s => act(s, 'shortcuts'), project, { words: 'tasten hilfe help keys' }]
    ]);
    ['auto', 'full', 'half', 'quarter'].forEach(name => add('view', [
        ['quality-' + name, 'view', withName('previewQuality', 'Preview quality', s => tr(s, 'quality_' + name, name)), '', s => choose(s, '[data-preview-quality]', name), project, { ...VIEWER, quiet: true, words: 'preview quality auflösung ' + name }]
    ]));
    add('insert', [
        ...[['title', 'cmdTitle', 'Add a title'], ['subtitle', 'cmdSubtitle', 'Add a subtitle'], ['lower', 'cmdLower', 'Add a lower third'], ['credits', 'cmdCredits', 'Add credits']]
            .map(([name, key, english]) => ['title-' + name, 'titles', [key, english], '', s => P.addTitle(s, name), write, { ...EDIT, words: 'text schrift titel' }]),
        ['upload', 'upload', ['cmdUpload', 'Upload media…'], '', s => act(s, 'upload'), write, { ws: ['edit', 'plan'], words: 'import datei video musik bild hochladen' }],
        ['browse', 'folder', ['cmdBrowse', 'Choose media from Files…'], '', s => act(s, 'browse'), write, { ws: ['edit', 'plan'], words: 'import desktop datei' }],
        ['open-voiceover', 'mic', ['voiceover.title', 'Create a voiceover'], '', s => act(s, 'open-voiceover'), write, { ...EDIT, words: 'sprache stimme speech tts vorlesen' }],
        ['open-ai', 'ai', ['cmdAI', 'Create a clip with AI…'], '', s => act(s, 'open-ai'), write, { ...EDIT, words: 'ki generieren generate video' }],
        ['source-insert', 'insert', ['cmdSourceInsert', 'Insert the source'], ',', s => P.sourceEdit(s, 'insert'), all(write, source), { ...EDIT, words: 'quellmonitor quelle' }],
        ['source-overwrite', 'overwrite', ['cmdSourceOverwrite', 'Overwrite with the source'], '.', s => P.sourceEdit(s, 'overwrite'), all(write, source), { ...EDIT, words: 'quellmonitor quelle überschreiben' }]
    ]);
    add('library', [
        ...[['media', 'media', 'cmdLibMedia', 'Show media'], ['text', 'titles', 'cmdLibTitles', 'Show titles'], ['stickers', 'stickers', 'cmdLibStickers', 'Show stickers'], ['effects', 'effects', 'cmdLibEffects', 'Show effects'], ['transitions', 'transitions', 'cmdLibTransitions', 'Show transitions'], ['ai', 'ai', 'cmdLibAI', 'Show AI']]
            .map(([name, icon, key, english]) => ['lib-' + name, icon, [key, english], '', s => { if (P.setLibraryOpen) P.setLibraryOpen(s, true); P.setTab(s, name); }, project, { ...EDIT, words: 'bibliothek library', has: s => !!s.q(`.vs-library [data-tab="${name}"]`) }]),
        ['search-media', 'search', ['searchMedia', 'Search media'], '', s => { if (P.setLibraryOpen) P.setLibraryOpen(s, true); P.setTab(s, 'media'); const input = s.q('[data-search]'); if (input) { input.focus(); input.select(); } }, project, { ...EDIT, words: 'finden find' }],
        ['new-folder', 'folderNew', ['newFolder', 'New folder'], '', s => P.openFolderDialog(s, 'create'), write, { ...EDIT, words: 'ordner medien' }],
        ['remove-unused', 'trash', ['removeUnused', 'Remove unused media'], '', s => P.removeUnused(s), write, { ...EDIT, words: 'aufräumen clean' }],
        ['asset-open', 'media', ['openInSource', 'Open in source monitor'], '', s => P.openSource(s, s.selectedAssetId), all(project, asset), { ...EDIT, quiet: true, words: 'medium quelle' }],
        ['asset-rename', 'edit', ['assetRename', 'Rename media'], '', s => P.openRenameAsset(s, s.selectedAssetId), all(write, asset), { ...EDIT, quiet: true }],
        ['asset-move', 'folder', ['moveToFolder', 'Move to folder…'], '', s => P.openMoveDialog(s, [s.selectedAssetId]), all(write, asset), { ...EDIT, quiet: true, words: 'medium' }],
        ['asset-show', 'cursorIn', ['showInTimeline', 'Show in timeline'], '', s => P.showInTimeline(s, s.selectedAssetId), all(project, asset), { ...EDIT, quiet: true, words: 'medium clips' }],
        ['asset-remove', 'trash', ['removeMedia', 'Remove media…'], '', s => P.removeAssets(s, [s.selectedAssetId], false), all(write, asset), { ...EDIT, quiet: true, words: 'löschen delete medium' }]
    ]);
    const goTo = name => s => { if (P.setWorkspace) P.setWorkspace(s, name); else if (name === 'export') act(s, 'export'); else if (window.VideoStudioPlan) window.VideoStudioPlan.setMode(s, name === 'plan'); };
    const not = name => s => (workspaceOf(s) === name ? ['cmdHere', 'Already open'] : true);
    add('workspace', [
        ['ws-plan', 'plan', ['cmdGoPlan', 'Go to Plan'], '', goTo('plan'), all(project, not('plan')), { words: 'storyboard planen agent', has: () => !!window.VideoStudioPlan }],
        ['ws-edit', 'wsEdit', ['cmdGoEdit', 'Go to Edit'], '', goTo('edit'), all(project, not('edit')), { words: 'schnitt timeline zeitleiste' }],
        ['open-colour', 'colour', ['cmdGoColour', 'Go to Colour'], '', goTo('colour'), all(project, not('colour')), { words: 'color grading farbkorrektur', has: () => !!P.setWorkspace }],
        ['export', 'deliver', ['export', 'Export'], '', goTo('export'), all(write, not('export')), { words: 'rendern ausgabe mp4 speichern deliver' }]
    ]);
    add('project', [
        ['save', 'save', ['save', 'Save'], 'Ctrl S', s => act(s, 'save'), write, { words: 'sichern' }],
        ['project-new', 'plus', ['cmdNewProject', 'New project…'], '', s => P.createProjectPrompt(s), s => (s.readonly ? READONLY : true), { words: 'erstellen create' }],
        ['project-all', 'folder', ['allProjects', 'All projects…'], '', s => act(s, 'all-projects'), () => true, { words: 'öffnen open liste' }],
        ['project-settings', 'gear', ['projectSettings', 'Project settings…'], '', s => P.openProjectSettings(s), write, { words: 'bildrate format fps auflösung' }],
        ['project-rename', 'edit', ['renameProjectTitle', 'Rename project'], '', s => act(s, 'rename-project'), write, { words: 'name' }],
        ['project-duplicate', 'duplicate', ['duplicateTitle', 'Duplicate project'], '', s => P.openDuplicateProject(s, s.projectId), write, { words: 'kopieren copy' }],
        ['project-versions', 'history', ['cmdVersions', 'Versions of the project'], '', s => (P.openVersions ? P.openVersions(s) : act(s, 'all-projects')), project, { words: 'backup wiederherstellen restore verlauf' }],
        ['jobs', 'clock', ['backgroundJobs', 'Background jobs'], '', s => act(s, 'jobs'), project, { words: 'aufgaben tasks fortschritt' }]
    ]);
    // Long families are read when the search opens: other modules and the server's registry own them.
    const EFFECT = 'fx:', TRANSITION = 'tx:', STICKER = 'st:';
    function registry(s) {
        const stickers = ((window.AuraStickerLibrary || {}).items || []).map(item => ({ id: STICKER + item.id, group: 'insert', icon: 'stickers', quiet: true, ws: 'edit',
            words: 'sticker aufkleber ' + item.id.replace('-', ' ') + ' ' + s.ctx.t('stickers.category.' + item.category),
            label: withName('sticker', 'Sticker', () => s.ctx.t('stickers.name.' + item.id)), run: () => P.addSticker(s, item.id), enabled: write }));
        if (!Fx()) return stickers;
        const effects = Fx().effects().map(spec => ({ id: EFFECT + spec.id, group: 'clip', icon: 'effects', quiet: true, ws: ['edit', 'colour'], words: 'effect effekt ' + spec.id,
            label: withName('effectAdd', 'Add effect', () => tr(s, spec.label_key, spec.id)), run: () => P.addEffect(s, s.selectedClipId, spec.id),
            enabled: all(write, visual, () => (!spec.available ? ['cmdNoExport', 'The server cannot export it'] : (found(s).clip.effects || []).length >= Fx().LIMITS.effectsPerClip ? ['cmdEffectsFull', 'The clip has 8 effects'] : true)) }));
        const transitions = Fx().transitions().map(spec => ({ id: TRANSITION + spec.id, group: 'clip', icon: 'transitions', quiet: true, ws: 'edit', words: 'transition blende überblendung ' + spec.id,
            label: withName('transition', 'Transition', () => tr(s, spec.label_key, spec.id)), run: () => P.applyTransition(s, spec.id, Math.round(P.rateOf(s) / 2)),
            enabled: all(write, visual, () => (spec.available ? true : ['cmdNoExport', 'The server cannot export it'])) }));
        return stickers.concat(effects, transitions);
    }

    P.palette = { open, close, rank, score, marked, blocked, list: usable };
})();
