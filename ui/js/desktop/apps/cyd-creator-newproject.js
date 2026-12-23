// CYD Creator new-project dialog (P.newProject): name, board (with its verified/community badge),
// theme, orientation and device language, plus the description when the agent builds the app. Beside
// the form a live preview shows the chosen board, theme and orientation as the device it will be.
// Opened by the start screen (cyd-creator-home.js).
(function () {
    'use strict';

    const P = window.CYDCreatorParts = window.CYDCreatorParts || {};
    const ORIENTATIONS = ['landscape', 'portrait', 'landscape_flipped', 'portrait_flipped'];
    const NAME_MAX = 64;
    const DESCRIPTION_MAX = 4000;

    function languageName(code) {
        try {
            const name = new Intl.DisplayNames([code], { type: 'language' }).of(code);
            return name ? name.charAt(0).toUpperCase() + name.slice(1) : code;
        } catch (_) {
            return code;
        }
    }

    function boardSize(board) {
        const d = board.display || {};
        return d.width && d.height ? d.width + '×' + d.height : '';
    }

    // themeName: the theme.* strings belong to plan 4b; until they exist the id reads "Dark sun".
    function themeName(t, id) {
        const words = String(id || '').split('_');
        words[0] = words[0].charAt(0).toUpperCase() + words[0].slice(1);
        return t.or('cyd_creator.theme.' + id, words.join(' '));
    }

    // screenSize is the device's screen in the chosen orientation (320×240 without geometry).
    function screenSize(board, orientation) {
        if (P.geometry && typeof P.geometry.screenSize === 'function') return P.geometry.screenSize(board, orientation);
        const d = (board && board.display) || {};
        return { w: d.width || 320, h: d.height || 240 };
    }

    const nextFrame = fn => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : fn());

    function radioValue(group) {
        return (group.querySelector('input:checked') || {}).value || '';
    }

    // open(inst, {mode: 'agent'|'designer', owner, refresh, disposed}) returns the dialog's promise.
    // refresh and disposed serve the start screen: a create that ends after the dialog was dismissed
    // only shows up in the list.
    function open(inst, spec) {
        const { el } = P.util;
        const t = inst.t;
        const o = spec || {};
        const mode = o.mode;
        const caps = inst.caps || {};
        const boards = (caps.boards || []).slice().sort((x, y) => (x.status === 'verified' ? 0 : 1) - (y.status === 'verified' ? 0 : 1) || String(x.label).localeCompare(String(y.label)));
        const themes = caps.themes || [];
        const languages = (caps.languages && caps.languages.length ? caps.languages : ['en']).slice();
        const uiLang = String(t.lang() || 'en').slice(0, 2);

        const field = (labelKey, control, helpKey) => el('label', { class: 'cydc-form-field' },
            el('span', { class: 'cydc-form-label', text: t(labelKey) }), control,
            helpKey ? el('span', { class: 'cydc-form-help', text: t(helpKey) }) : null);

        const nameInput = el('input', { class: 'cydc-input', type: 'text', maxlength: String(NAME_MAX), autofocus: true, dataset: { ccField: 'name' } });
        const descInput = el('textarea', { class: 'cydc-input', rows: '4', maxlength: String(DESCRIPTION_MAX), placeholder: t('cyd_creator.home.description_placeholder'), dataset: { ccField: 'description' } });

        const boardGroup = el('div', { class: 'cydc-board-list', role: 'radiogroup', 'aria-label': t('cyd_creator.home.board') }, boards.map((board, index) => {
            const radio = el('input', { type: 'radio', name: inst.domId('board'), value: board.id, checked: index === 0, dataset: { ccBoard: board.id } });
            return el('label', { class: 'cydc-board-option' }, radio,
                el('span', { class: 'cydc-board-text' },
                    el('span', { class: 'cydc-board-label', text: board.label }),
                    el('span', { class: 'cydc-board-sub' },
                        el('span', { class: 'cydc-board-meta', text: [String(board.chip || '').toUpperCase(), boardSize(board), board.display && board.display.driver].filter(Boolean).join(' · ') }),
                        el('span', { class: 'cydc-tag', dataset: { tone: board.status === 'verified' ? 'ok' : '' }, title: t.or('cyd_creator.home.board_hint_' + board.status, ''), text: t.or('cyd_creator.board.status_' + board.status, board.status) }))));
        }));

        const swatches = [];
        const themeGroup = el('div', { class: 'cydc-theme-list', role: 'radiogroup', 'aria-label': t('cyd_creator.home.theme') }, themes.map((theme, index) => {
            const radio = el('input', { type: 'radio', name: inst.domId('theme'), value: theme.id, checked: index === 0, dataset: { ccTheme: theme.id } });
            const shot = el('span', { class: 'cydc-theme-shot', 'aria-hidden': 'true' });
            swatches.push({ theme, shot });
            return el('label', { class: 'cydc-theme-option' }, radio, shot,
                el('span', { class: 'cydc-theme-name', text: themeName(t, theme.id) }),
                el('span', { class: 'cydc-theme-tick', 'aria-hidden': 'true' }, P.ui.icon('check')));
        }));

        // The select is the source of truth; the four segments show it and set it.
        const orientationSelect = el('select', { class: 'cydc-select cydc-np-source', hidden: true, dataset: { ccField: 'orientation' } },
            ORIENTATIONS.map(value => el('option', { value, text: t('cyd_creator.orientation.' + value) })));
        const segments = P.ui.segmented({
            label: t('cyd_creator.home.orientation'), value: 'landscape',
            options: ORIENTATIONS.map(value => ({ value, title: t('cyd_creator.orientation.' + value) })),
            onChange(value) {
                orientationSelect.value = value;
                update();
            }
        });
        segments.el.classList.add('cydc-orient');
        Array.from(segments.el.childNodes || []).forEach((node, i) => node.appendChild(el('span', { class: 'cydc-orient-glyph', 'aria-hidden': 'true', dataset: { o: ORIENTATIONS[i] } })));
        const orientationHelp = el('p', { class: 'cydc-form-help' });
        const orientationField = el('div', { class: 'cydc-form-field cydc-np-orient' },
            el('span', { class: 'cydc-form-label', text: t('cyd_creator.home.orientation') }), segments.el, orientationSelect, orientationHelp);

        const languageSelect = el('select', { class: 'cydc-select', dataset: { ccField: 'language' } },
            languages.map(code => el('option', { value: code, selected: code === uiLang, text: languageName(code) })));

        const stage = el('div', { class: 'cydc-np-stage', 'aria-hidden': 'true' });
        const factBoard = el('span', { class: 'cydc-np-name' });
        const factSize = el('span', { class: 'cydc-np-size' });
        const factTheme = el('span', { class: 'cydc-np-extra' });
        const preview = el('aside', { class: 'cydc-np-preview' }, stage, el('div', { class: 'cydc-np-facts' }, factBoard, factSize, factTheme));

        const currentBoard = () => boards.find(x => x.id === radioValue(boardGroup));

        // A panel with a fixed native orientation cannot turn by 90 degrees.
        function syncOrientation() {
            const display = (currentBoard() || {}).display || {};
            const native = display.driver === 'NV3041A' ? (display.native_orientation || 'landscape') : '';
            const opts = Array.from(orientationSelect.children);
            opts.forEach(opt => {
                opt.disabled = !!native && opt.value.startsWith('portrait') !== (native === 'portrait');
                segments.setDisabled(opt.value, opt.disabled);
            });
            const current = opts.find(opt => opt.value === orientationSelect.value);
            if (native && (!current || current.disabled)) orientationSelect.value = native;
            orientationHelp.dataset.fixed = native ? 'true' : 'false';
        }

        // update redraws the preview and the theme swatches for the chosen board and orientation.
        function update() {
            const board = currentBoard();
            const orientation = orientationSelect.value || 'landscape';
            const themeId = radioValue(themeGroup);
            const size = screenSize(board, orientation);
            const pcb = P.thumbs.pcbOf(board && board.id);
            const flipped = orientation.endsWith('_flipped') ? 'true' : 'false';
            const name = t('cyd_creator.orientation.' + orientation);
            segments.set(orientation);
            orientationHelp.textContent = orientationHelp.dataset.fixed === 'true' ? name + '. ' + t('cyd_creator.home.orientation_fixed') : name;
            factBoard.textContent = board ? board.label : '';
            factSize.textContent = size.w + ' × ' + size.h + ' · ' + name;
            factTheme.textContent = themeId ? themeName(t, themeId) : '';
            const draw = (host, theme) => {
                const mini = P.thumbs.device({ size, pcb });
                mini.el.dataset.flipped = flipped;
                host.replaceChildren(mini.el);
                return () => P.thumbs.paint(mini.canvas, { theme, size, screen: null });
            };
            const jobs = swatches.map(s => draw(s.shot, s.theme));
            jobs.push(draw(stage, themes.find(x => x.id === themeId)));
            nextFrame(() => jobs.forEach(job => job()));
        }

        boardGroup.addEventListener('change', () => { syncOrientation(); update(); });
        themeGroup.addEventListener('change', update);
        orientationSelect.addEventListener('change', update);
        syncOrientation();

        const descField = mode === 'agent' ? field('cyd_creator.home.description', descInput, 'cyd_creator.home.description_help') : null;
        if (descField && window.AuraDictation) descInput.insertAdjacentElement('afterend', el('div', { class: 'cydc-dictate-row' }, window.AuraDictation.createButton({ target: '[data-cc-field="description"]', scope: '.cydc-form-field' })));
        const body = el('div', { class: 'cydc-np' },
            el('div', { class: 'cydc-np-form' },
                field('cyd_creator.home.name', nameInput),
                descField,
                el('fieldset', { class: 'cydc-form-group' }, el('legend', { text: t('cyd_creator.home.board') }), boardGroup,
                    el('p', { class: 'cydc-form-help', text: t('cyd_creator.home.board_help') })),
                el('fieldset', { class: 'cydc-form-group' }, el('legend', { text: t('cyd_creator.home.theme') }), themeGroup),
                el('div', { class: 'cydc-form-row' }, orientationField, field('cyd_creator.home.language', languageSelect, 'cyd_creator.home.language_help'))),
            preview);

        const d = P.dialog.open(inst.root, {
            title: t(mode === 'agent' ? 'cyd_creator.home.dialog_agent_title' : 'cyd_creator.home.dialog_designer_title'),
            className: 'cydc-dialog--wide',
            body,
            actions: [{ id: 'cancel', label: t('cyd_creator.app.cancel') }, { id: 'create', label: t(mode === 'agent' ? 'cyd_creator.home.create_agent' : 'cyd_creator.home.create'), kind: 'primary' }],
            owner: o.owner,
            async onAction(id, dialog) {
                if (id !== 'create') { dialog.close(null); return; }
                const name = nameInput.value.trim();
                const description = descInput.value.trim();
                const board = radioValue(boardGroup);
                const theme = radioValue(themeGroup);
                if (!name) { dialog.setError(t('cyd_creator.home.name_required')); nameInput.focus(); return; }
                if (mode === 'agent' && !description) { dialog.setError(t('cyd_creator.home.description_required')); descInput.focus(); return; }
                if (!board || !theme) { dialog.setError(t('cyd_creator.home.board_required')); return; }
                dialog.setError('');
                dialog.setBusy(true);
                // Escape or the backdrop may close the dialog while the create runs: the new project
                // then only shows up in the list (nothing opens, no agent job starts) and a failure
                // becomes a notification.
                try {
                    const project = await inst.api.createProject({ name, board, theme, language: languageSelect.value, timezone: P.home.posixTimezone(P.home.browserZone()) });
                    if (dialog.closed) { if (!o.disposed()) o.refresh(); return; }
                    dialog.close(project);
                    await inst.openProject(project.id, { orientation: orientationSelect.value, prompt: mode === 'agent' ? description : '' });
                } catch (err) {
                    if (dialog.closed) { inst.notify('error', P.errors.message(t, err)); return; }
                    dialog.setBusy(false);
                    dialog.setError(P.errors.message(t, err));
                }
            }
        });
        // The first painting needs the canvases in the document.
        update();
        nameInput.addEventListener('input', () => d.setError(''));
        descInput.addEventListener('input', () => d.setError(''));
        nameInput.addEventListener('keydown', event => {
            if (event.key === 'Enter' && !event.isComposing) {
                event.preventDefault();
                const createBtn = d.el.querySelector('[data-cc-dialog-action="create"]');
                if (createBtn && !createBtn.disabled) createBtn.click();
            }
        });
        return d.promise;
    }

    P.newProject = { open, themeName };
})();
