(function () {
    'use strict';

    // Context menus (role="menu") for timeline clips and lane space. openMenu is shared by later menus
    // (track headers, markers, library items).
    const P = window.VideoStudioParts;
    const E = () => window.VideoStudioEdit;
    const T = (...args) => P.T(...args);
    const esc = (...args) => P.esc(...args);
    const icon = (...args) => P.icon(...args);
    const tr = (...args) => P.tr(...args);

    const EDGE = 8, GAP = 4;

    function closeMenu(s, returnFocus) {
        const menu = s.menu;
        if (!menu) return;
        s.menu = null;
        menu.abort.abort();
        menu.el.remove();
        if (menu.anchor && menu.anchor.hasAttribute('aria-haspopup')) menu.anchor.setAttribute('aria-expanded', 'false');
        if (!returnFocus) return;
        const target = menu.focusTarget ? menu.focusTarget() : null;
        if (target && target.isConnected) target.focus({ preventScroll: true });
        else s.app.focus({ preventScroll: true });
    }
    // Where floating things live: the layer over the editor, or the editor itself while there is none.
    function layerOf(s) { return s.q && s.q('[data-layer]') || s.app; }
    // One menu item. Headings and separators keep their place in the index, so an index names the entry of `items`.
    function itemMarkup(s, item, index, bare) {
        if (item.separator) return '<hr role="separator">';
        if (item.title != null) return `<h3 role="presentation">${esc(s, item.title)}</h3>`;
        if (item.choices) return choicesMarkup(s, item, index);
        const on = checkedOf(item), glyph = on ? 'check' : item.icon;
        const role = item.checked === undefined ? 'menuitem' : item.radio ? 'menuitemradio' : 'menuitemcheckbox';
        const lead = bare ? '' : glyph ? icon(glyph, glyph === 'check' ? 16 : 18) : '<span class="vs-menu-gap"></span>';
        const reason = item.disabled && item.reason ? ` data-tip="${esc(s, item.reason)}"` : '';
        const keys = item.shortcut ? `<small>${esc(s, shortcutText(item.shortcut))}</small>` : '';
        return `<button type="button" role="${role}" data-menu-index="${index}"${item.checked === undefined ? '' : ` aria-checked="${on}"`}${reason} ${item.attrs || ''} ${item.disabled ? 'disabled' : ''}>${lead}<span>${esc(s, item.label)}</span>${keys}</button>`;
    }
    // One row of round choices (the colour labels), each with its name as tooltip.
    function choicesMarkup(s, item, index) {
        const buttons = item.choices.map((choice, at) => `<button type="button" role="menuitemradio" class="${choice.color ? '' : 'is-none'}" data-menu-index="${index}" data-menu-choice="${at}" aria-checked="${checkedOf(choice)}" aria-label="${esc(s, choice.label)}" data-tip="${esc(s, choice.label)}"${choice.color ? ` style="--c:${esc(s, choice.color)}"` : ''} ${item.disabled ? 'disabled' : ''}></button>`).join('');
        return `<div class="vs-menu-choices" role="group" aria-label="${esc(s, item.label)}">${buttons}</div>`;
    }
    function checkedOf(item) { return !!(typeof item.checked === 'function' ? item.checked() : item.checked); }
    // "Ctrl+Shift+V" reads "Ctrl Shift V" in a menu; a lone "+" stays a plus.
    function shortcutText(text) { return String(text).replace(/(\S)\+(?=\S)/g, '$1 '); }
    // A menu opened at the lower left corner of a button hangs on that button; any other point is a pointer position.
    function anchorAt(focusTarget, x, y) {
        const el = focusTarget && focusTarget();
        if (!el || !el.matches || !el.matches('button,[role="button"],summary')) return null;
        const rect = el.getBoundingClientRect();
        return Math.abs(rect.left - x) < 1.5 && Math.abs(rect.bottom - y) < 1.5 ? el : null;
    }
    // Keeps the menu inside the editor: a pointer menu opens to the other side of the pointer at the right edge and moves
    // up at the lower edge, a button menu opens above its button when there is no room below.
    function place(s, el, x, y, anchor, side) {
        const app = s.app.getBoundingClientRect(), width = el.offsetWidth, height = el.offsetHeight;
        const low = app.height - EDGE - height;
        let left = x - app.left, top = y - app.top;
        if (anchor && anchor.isConnected) {
            const rect = anchor.getBoundingClientRect(), above = rect.top - app.top - height - GAP;
            left = side === 'end' ? rect.right - app.left - width : rect.left - app.left;
            top = rect.bottom - app.top + GAP;
            if (top > low && above >= EDGE) top = above;
        } else if (left + width > app.width - EDGE && left - width >= EDGE) left -= width;
        el.style.left = Math.round(Math.max(EDGE, Math.min(left, app.width - EDGE - width))) + 'px';
        el.style.top = Math.round(Math.max(EDGE, Math.min(top, low))) + 'px';
    }
    // items: { label, shortcut, icon, disabled, reason, run, checked, radio, stay, attrs }, { separator: true }, { title } or
    // { label, choices: [{ label, color, checked, run }] } (one row of round buttons).
    // - checked (a value or a function) makes a check item; radio makes it one of a group. stay keeps the menu open after it ran.
    // - reason is the tooltip of a disabled item; attrs is a string of data attributes.
    // x and y are client coordinates; focusTarget() returns the element that gets focus back when the menu closes (default:
    // the editor). options: { anchor, side: 'end' } hangs the menu on a button; a second press of that button closes it.
    function openMenu(s, x, y, items, label, focusTarget, options) {
        const anchor = options && options.anchor || anchorAt(focusTarget, x, y), again = !!anchor && !!s.menu && s.menu.anchor === anchor;
        closeMenu(s, again);
        if (again) return null;
        if (P.tips) P.tips.hide(s);
        const el = document.createElement('div'), bare = !items.some(item => item.icon || item.checked !== undefined);
        el.className = 'vs-context-menu' + (bare ? ' is-bare' : '');
        el.setAttribute('role', 'menu');
        el.setAttribute('aria-label', label);
        el.innerHTML = items.map((item, index) => itemMarkup(s, item, index, bare)).join('');
        layerOf(s).append(el);
        const position = () => place(s, el, x, y, anchor, options && options.side);
        position();
        const abort = new AbortController(), signal = abort.signal;
        s.menu = { el, abort, anchor, focusTarget: focusTarget || (anchor ? () => anchor : null) };
        if (anchor && anchor.hasAttribute('aria-haspopup')) anchor.setAttribute('aria-expanded', 'true');
        const enabled = () => Array.from(el.querySelectorAll('button:not(:disabled)'));
        const focus = button => { if (button) { button.focus({ preventScroll: true }); button.scrollIntoView({ block: 'nearest' }); } };
        // Check items show the new state in place; the others of their group may have changed too.
        const refresh = () => items.forEach((item, index) => {
            const button = item.checked === undefined ? null : el.querySelector(`[data-menu-index="${index}"]`);
            if (!button) return;
            const on = checkedOf(item), lead = button.firstElementChild, next = document.createElement('div');
            button.setAttribute('aria-checked', String(on));
            next.innerHTML = on ? icon('check', 16) : item.icon ? icon(item.icon, 18) : '<span class="vs-menu-gap"></span>';
            lead.replaceWith(next.firstElementChild);
        });
        // A row of choices is entered at the chosen one.
        const entering = button => { const row = button && button.closest('.vs-menu-choices'); return row ? row.querySelector('[aria-checked="true"]:not(:disabled)') || row.querySelector('button:not(:disabled)') : button; };
        let typed = '', typedAt = 0;
        // The first letters find an item; the same letter again goes on to the next one.
        const find = key => {
            const now = Date.now(), list = enabled(), at = list.indexOf(document.activeElement);
            typed = now - typedAt < 700 ? typed + key : key;
            typedAt = now;
            const same = typed.split('').every(char => char === typed[0]), text = same ? typed[0] : typed, first = same ? at + 1 : Math.max(0, at);
            for (let i = 0; i < list.length; i++) {
                const button = list[(first + i) % list.length], name = button.querySelector('span:not(.vs-menu-gap)');
                if (name && plain(name.textContent).startsWith(text)) { focus(button); return; }
            }
        };
        el.addEventListener('click', event => {
            const button = event.target.closest('[data-menu-index]');
            if (!button || button.disabled) return;
            const entry = items[Number(button.dataset.menuIndex)], item = entry.choices ? entry.choices[Number(button.dataset.menuChoice)] : entry;
            if (item.stay) { item.run(); if (s.menu && s.menu.el === el) refresh(); return; }
            closeMenu(s, true);
            item.run();
        }, { signal });
        el.addEventListener('keydown', event => {
            const list = enabled(), index = list.indexOf(document.activeElement), row = index >= 0 ? list[index].closest('.vs-menu-choices') : null;
            const step = by => { let at = index < 0 && by < 0 ? 0 : index; do at = (at + by + list.length) % list.length; while (row && at !== index && row.contains(list[at])); return list[at]; };
            if (event.key === 'ArrowDown') focus(entering(step(1)));
            else if (event.key === 'ArrowUp') focus(entering(step(-1)));
            else if (row && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) { const own = list.filter(button => row.contains(button)), at = own.indexOf(list[index]); focus(own[(at + (event.key === 'ArrowRight' ? 1 : own.length - 1)) % own.length]); }
            else if (event.key === 'Home') focus(list[0]);
            else if (event.key === 'End') focus(list[list.length - 1]);
            else if (event.key === 'Escape' || event.key === 'Tab') closeMenu(s, true);
            else if (event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) find(plain(event.key));
            else return;
            event.preventDefault(); event.stopPropagation();
        }, { signal });
        // The item under the pointer is the current one, so that arrow keys go on from there. The browser also reports a move
        // when the menu appears below a resting pointer: only a real way counts.
        let from = null;
        el.addEventListener('pointermove', event => {
            if (!from) from = [event.clientX, event.clientY];
            if (from !== true) { if (from[0] === event.clientX && from[1] === event.clientY) return; from = true; }
            const button = event.target.closest && event.target.closest('button:not(:disabled)');
            if (!button) return;
            el.classList.add('is-tracking');
            if (document.activeElement !== button) button.focus({ preventScroll: true });
        }, { signal });
        el.addEventListener('contextmenu', event => event.preventDefault(), { signal });
        window.addEventListener('pointerdown', event => {
            if (el.contains(event.target) || (anchor && event.button === 0 && anchor.contains(event.target))) return;
            closeMenu(s, false);
        }, { signal, capture: true });
        window.addEventListener('blur', () => closeMenu(s, false), { signal });
        window.addEventListener('resize', () => closeMenu(s, false), { signal });
        // A caller may add headings after the menu was placed (the effects menu does).
        if (window.ResizeObserver) {
            const observer = new ResizeObserver(position);
            observer.observe(el);
            signal.addEventListener('abort', () => observer.disconnect(), { once: true });
        }
        // A list of alternatives opens at the chosen one, every other menu at its first item.
        const list = enabled(), radio = button => !!button && button.getAttribute('role') === 'menuitemradio';
        focus(radio(list[0]) && list.find(button => radio(button) && button.getAttribute('aria-checked') === 'true') || list[0]);
        // Nothing to choose: the menu itself takes the focus, so that Escape closes it.
        if (!list.length) { el.tabIndex = -1; el.focus({ preventScroll: true }); }
        return el;
    }
    function plain(text) { return String(text).trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, ''); }
    // Everything the clip menu offers has its place in the menu of every clip of that kind; what cannot run now is grey and
    // says why.
    // An unselected clip selects its link group; a clip already in the selection becomes its primary clip, so the
    // clip-specific items (P.clipCapabilities) describe the clip under the pointer.
    function openClipMenu(s, clipId, x, y, options) {
        const found = s.project && T().clipFor(s.project, clipId);
        if (!found) return null;
        if (!P.isSelected(s, clipId)) { P.setSelection(s, P.linkedIds(s, [clipId], P.unlinked ? P.unlinked(s, false) : false), clipId); P.renderTimeline(s); }
        else if (s.selectedClipId !== clipId) { P.setSelection(s, P.selectedIds(s), clipId); P.renderTimeline(s); }
        const ro = !!s.readonly, caps = P.clipCapabilities(s), key = name => tr(s, 'key' + name, name), clip = found.clip;
        const asset = s.project.assets.find(item => item.id === clip.asset_id) || {}, film = found.track.kind === 'video' && asset.kind === 'video' && !clip.text;
        // Split acts on every selected clip under the playhead (as landed in 1a), not only the clicked one.
        const inside = P.selectedIds(s).some(id => { const hit = T().clipFor(s.project, id); return !!hit && s.frame > hit.clip.start && s.frame < hit.clip.start + hit.clip.duration; });
        const atClip = s.frame >= clip.start && s.frame < clip.start + clip.duration;
        const readonly = tr(s, 'readonly', 'Read-only mode prevents editing.'), locked = tr(s, 'trackLocked', 'This track is locked. Unlock it in the timeline to edit.');
        const never = tr(s, 'commandNotForClip', 'Not possible for this clip');
        // can: the item runs; why: the reason when it does not.
        const item = (can, why, spec) => Object.assign({ disabled: ro || !can, reason: ro ? readonly : why }, spec);
        const paste = P.clipboardReady(s), noPaste = tr(s, 'clipboardEmpty', 'Copy clips first.'), hint = found.track.locked ? locked : never;
        const outside = tr(s, 'freezeOutside', 'Move the playhead inside the clip first.');
        const items = [
            item(inside, tr(s, 'splitHint', 'Move the playhead inside the selected clip to split it.'), { label: tr(s, 'cmdSplit', 'Split at the playhead'), shortcut: 'S', icon: 'split', run: () => P.splitSelection(s) }),
            item(true, '', { label: tr(s, 'duplicate', 'Duplicate'), shortcut: key('Ctrl') + '+D', icon: 'duplicate', run: () => P.duplicateSelection(s) }),
            { separator: true },
            item(true, '', { label: tr(s, 'cut', 'Cut'), shortcut: key('Ctrl') + '+X', run: () => P.cutSelection(s) }),
            { label: tr(s, 'copyClips', 'Copy'), shortcut: key('Ctrl') + '+C', run: () => P.copySelection(s) },
            item(paste, noPaste, { label: tr(s, 'paste', 'Paste'), shortcut: key('Ctrl') + '+V', run: () => P.pasteClipboard(s, 'overwrite') }),
            item(paste, noPaste, { label: tr(s, 'pasteInsert', 'Paste insert'), shortcut: key('Ctrl') + '+' + key('Shift') + '+V', run: () => P.pasteClipboard(s, 'insert') }),
            item(paste, noPaste, { label: tr(s, 'pasteAttributes', 'Paste attributes…'), shortcut: key('Ctrl') + '+' + key('Alt') + '+V', run: () => P.openPasteAttributes(s) }),
            { separator: true },
            item(caps.linkable, tr(s, 'linkNeedsMore', 'Select two or more clips first.'), { label: tr(s, caps.linked ? 'unlink' : 'link', caps.linked ? 'Unlink' : 'Link'), shortcut: key('Ctrl') + '+L', icon: caps.linked ? 'unlink' : 'link', run: () => P.toggleLink(s) }),
            ...(film || asset.kind === 'audio' ? [item(caps.retimable, hint, { label: tr(s, 'speed', 'Speed'), icon: 'speed', run: () => P.focusSpeed(s) })] : []),
            ...(caps.reattachable ? [item(true, '', { label: tr(s, 'reattachAudio', 'Reattach audio'), icon: 'detach', run: () => P.reattachAudio(s) })] : []),
            ...(film && !caps.reattachable ? [item(caps.detachable, hint, { label: tr(s, 'detachAudio', 'Detach audio'), icon: 'detach', run: () => P.detachAudio(s) })] : []),
            ...(film ? [
                item(caps.reversible, hint, { label: tr(s, 'reverse', 'Reverse'), icon: 'reverse', run: () => P.clipCommand(s, 'reverse') }),
                item(caps.freezable, found.track.locked ? locked : outside, { label: tr(s, 'freezeFrame', 'Freeze frame'), icon: 'freeze', run: () => P.clipCommand(s, 'freeze') }),
                item(caps.exportable, atClip ? never : outside, { label: tr(s, 'exportFrame', 'Export frame as PNG'), icon: 'frameOut', run: () => P.clipCommand(s, 'export-frame') })
            ] : []),
            ...(P.hasKeyRows && P.hasKeyRows(s, clipId) ? [s.view.keyRows ? { label: tr(s, 'keyRowsHide', 'Hide the keyframes below the clip'), icon: 'diamondFilled', run: () => P.toggleKeyRows(s, clipId) } : { label: tr(s, 'keyRowsShow', 'Show the keyframes below the clip'), icon: 'diamond', run: () => P.toggleKeyRows(s, clipId) }] : []),
            item(true, '', { label: tr(s, clip.disabled ? 'enable' : 'disable', clip.disabled ? 'Enable' : 'Disable'), shortcut: key('Shift') + '+E', icon: 'power', run: () => P.toggleDisabled(s) }),
            { separator: true },
            { label: tr(s, 'label', 'Label'), disabled: ro, choices: [''].concat(P.LABEL_COLORS || []).map(color => ({ label: color ? tr(s, 'color_' + color, color) : tr(s, 'labelNone', 'No label'), color: color ? `var(--vs-label-${color})` : '', checked: (clip.label || '') === color, run: () => P.setLabel(s, color) })) },
            { separator: true },
            { label: tr(s, 'selectForward', 'Select forward on track'), run: () => P.selectForward(s, found.track.id, clip.start) },
            { separator: true },
            item(true, '', { label: tr(s, 'delete', 'Delete'), shortcut: key('Del'), icon: 'trash', run: () => P.deleteSelection(s, false) }),
            item(true, '', { label: tr(s, 'rippleDelete', 'Ripple delete'), shortcut: key('Shift') + '+' + key('Del'), icon: 'magnetic', run: () => P.deleteSelection(s, true) })
        ];
        return openMenu(s, x, y, items, tr(s, 'clipMenu', 'Clip actions'), () => s.q(`[data-timeline] [data-clip-id="${CSS.escape(clipId)}"]`), options);
    }
    function openGapMenu(s, trackId, frame, x, y) {
        if (!s.project) return null;
        const ro = !!s.readonly, gap = E().gapAt(s.project, trackId, frame), paste = P.clipboardReady(s);
        const readonly = tr(s, 'readonly', 'Read-only mode prevents editing.'), ctrl = tr(s, 'keyCtrl', 'Ctrl');
        const items = [
            { label: tr(s, 'rippleDeleteGap', 'Delete gap'), icon: 'magnetic', disabled: ro || !gap, reason: ro ? readonly : tr(s, 'commandNoGap', 'No gap at this place'), run: () => P.deleteGap(s, trackId, frame) },
            { label: tr(s, 'pasteHere', 'Paste here'), disabled: ro || !paste, reason: ro ? readonly : tr(s, 'clipboardEmpty', 'Copy clips first.'), run: () => P.pasteClipboard(s, 'overwrite', frame, trackId) },
            { separator: true },
            { label: tr(s, 'selectForward', 'Select forward on track'), run: () => P.selectForward(s, trackId, frame) },
            { label: tr(s, 'selectAll', 'Select all'), shortcut: ctrl + '+A', run: () => P.selectAll(s) }
        ];
        return openMenu(s, x, y, items, tr(s, 'gapMenu', 'Track actions'), null);
    }

    Object.assign(P, { layerOf, openMenu, closeMenu, openClipMenu, openGapMenu, shortcutText });
})();
