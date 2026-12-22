(function () {
    'use strict';
    // The library drawer: instruments and patterns with categories, tags, search, favourites and drag to the
    // arrangement. Package F moved the code here from synth-studio.js; package S owns it.
    const STORE = 'aura:synth-studio:library';
    const STAR = '<svg class="ss-ico" width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="m10 2.8 2.2 4.6 5 .7-3.6 3.5.9 5-4.500-2.4-4.500 2.4.9-5L2.8 8.1l5-.7z"/></svg>';

    // Favourites and recently used sounds, shared by the drawer and the preset browser of the Sound view.
    const state = { favourites: [], recent: [] };
    let loaded = false;
    function load() {
        if (loaded) return;
        loaded = true;
        try {
            const stored = JSON.parse(localStorage.getItem(STORE) || '{}');
            if (stored && typeof stored === 'object') {
                if (Array.isArray(stored.favourites)) state.favourites = stored.favourites;
                if (Array.isArray(stored.recent)) state.recent = stored.recent;
            }
        } catch (_) { /* private mode */ }
    }
    const save = () => { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (_) { /* private mode */ } };
    const prefs = {
        has(id) { load(); return state.favourites.includes(id); },
        toggle(id) {
            load();
            const at = state.favourites.indexOf(id);
            if (at >= 0) state.favourites.splice(at, 1); else state.favourites.unshift(id);
            save();
        },
        recent(id) { load(); return state.recent.includes(id); },
        use(id) { load(); state.recent = [id, ...state.recent.filter(x => x !== id)].slice(0, 12); save(); }
    };

    const CATEGORY_ICONS = { all: 'library', recent: 'reset', user: 'sparkle', drums: 'drums', bass: 'bass', leads: 'lead', pads: 'pad', keys: 'piano', speech: 'speech', gm: 'brass' };

    function create(app) {
        const { root, find, tr, esc, icon, signal, model: M, presets: P } = app;
        let category = 'all', mode = 'instruments', activeTag = '';
        const drawer = find('[data-library]');
        const tab = (value, key) => '<button type="button" data-library-mode="' + value + '" aria-pressed="' + (value === mode) + '">' + esc(tr(key)) + '</button>';
        drawer.innerHTML = '<div class="ss-library-head"><div class="ss-library-tabs ss-seg">' + tab('instruments', 'instruments') + tab('patterns', 'patterns') + '</div>' +
            '<button type="button" class="ss-key is-icon is-small ss-library-close" data-action="library" aria-label="' + esc(tr('close_editor')) + '" title="' + esc(tr('close_editor')) + '">' + icon('close', 14) + '</button></div>' +
            '<label class="ss-field ss-library-search">' + icon('search', 14) + '<input class="ss-search" data-search type="search" inputmode="search" enterkeyhint="search" placeholder="' + esc(tr('search')) + '" aria-label="' + esc(tr('search')) + '"></label>' +
            '<div class="ss-categories" data-categories></div>' +
            '<div class="ss-library-tags" data-library-tags></div>' +
            '<div class="ss-library-list" data-library-list></div>';

        // Everything of the current mode, before search, category and tag.
        const catalog = patterns => patterns ? M.patterns.map(x => ({ ...x, name: app.patternName(x), tags: [] }))
            : [...P.presets, ...P.gm.map(p => ({ ...p, category: 'gm' })), { id: 'gm-drums', name: tr('gm_drums'), category: 'gm' }, ...(M.SPEECH_CHIPS || []).map(chip => ({ id: 'speech-' + chip, name: tr('rs_track_label', { chip: tr('rs_chip_' + chip) }), category: 'speech' }))]
                .map(x => ({ ...x, tags: Array.isArray(x.tags) ? x.tags : [] }));
        const inCategory = (x, id) => id === 'favourites' ? prefs.has(x.id) : id === 'recent' ? prefs.recent(x.id) : id === 'all' || x.category === id;
        const categoryIcon = id => id === 'favourites' ? STAR : icon(CATEGORY_ICONS[id] || 'library', 14);
        const typeName = (x, patterns) => {
            if (patterns) return tr('pattern');
            if (x.category === 'gm') return 'GM';
            return app.libraryCategories().find(c => c.id === x.category)?.name || '';
        };
        let written = '';

        function render() {
            const query = find('[data-search]').value.toLowerCase(), patterns = mode === 'patterns', all = catalog(patterns);
            const rail = app.libraryCategories().map(c => ({ ...c, count: all.filter(x => inCategory(x, c.id)).length }))
                .filter(c => !patterns || c.count || c.id === category || c.id === 'all');
            find('[data-categories]').innerHTML = rail.map(c => '<button type="button" class="ss-lib-cat" data-category="' + esc(c.id) + '" aria-pressed="' + (c.id === category) + '" title="' + esc(c.name) + '">' + categoryIcon(c.id) + '<span data-truncate title="' + esc(c.name) + '">' + esc(c.name) + '</span><em class="ss-val">' + c.count + '</em></button>').join('');
            const items = all.filter(x => inCategory(x, category))
                .filter(x => !query || x.name.toLowerCase().includes(query) || x.tags.some(t => t.includes(query)))
                .filter(x => !activeTag || x.tags.includes(activeTag));
            const vocabulary = !patterns && Array.isArray(P.tags) ? P.tags : [];
            find('[data-library-tags]').innerHTML = vocabulary.map(t => '<button type="button" class="ss-chip" data-tag="' + esc(t) + '" aria-pressed="' + String(activeTag === t) + '">' + esc(tr('tag_' + t)) + '</button>').join('');
            const active = app.track();
            const canAssign = instId => !!active && !app.isAudioTrack(active) && !app.isSpeechTrack(active) && !String(instId).startsWith('speech-') && (app.isDrumTrack(active) === app.isDrumInstrumentId(instId));
            const rowKey = (classes, hook, text, symbol, extra = '') => '<button type="button" class="ss-lib-act ' + classes + '" ' + hook + ' aria-label="' + esc(text) + '" title="' + esc(text) + '"' + extra + '>' + symbol + '</button>';

            const html = items.map(x => {
                const favourite = prefs.has(x.id);
                const chips = x.tags.slice(0, 2).map(t => '<em class="ss-tag" data-tag="' + esc(t) + '">' + esc(tr('tag_' + t)) + '</em>').join('');
                const editPatch = !patterns && x.category === 'user' ? rowKey('ss-edit', 'data-edit-patch="' + esc(x.id) + '"', tr('designer_edit') + ': ' + x.name, icon('pencil', 14)) : '';
                const applyBtn = !patterns && canAssign(x.id) ? rowKey('ss-apply-inst', 'data-apply-instrument="' + esc(x.id) + '"', tr('apply_to_track') + ': ' + x.name, icon('check', 14)) : '';
                const speech = String(x.id).startsWith('speech-');
                const symbol = patterns ? (String(x.instrument || '').startsWith('drum') ? 'drums' : 'arrange') : CATEGORY_ICONS[x.category] || 'sound';
                return '<div class="ss-library-item ' + (x.id === app.instrument() ? 'is-selected' : '') + '" draggable="' + !app.readonly() + '" data-library-id="' + esc(x.id) + '" data-library-type="' + (patterns ? 'pattern' : 'instrument') + '">' +
                    (speech ? '<span class="ss-lib-kind ss-rs-lib-icon" aria-hidden="true">' + icon('speech', 16) + '</span>'
                        : rowKey('ss-lib-kind ss-preview', 'data-preview="' + esc(x.id) + '"', tr('preview') + ' ' + x.name, icon(symbol, 16) + icon('play', 16))) +
                    '<button type="button" class="ss-library-name" data-choose="' + esc(x.id) + '"><span data-truncate title="' + esc(x.name) + '">' + esc(x.name) + '</span><small><b>' + esc(typeName(x, patterns)) + '</b>' + chips + '</small></button>' +
                    (patterns ? '' : rowKey('ss-favourite', 'data-favourite="' + esc(x.id) + '" aria-pressed="' + String(favourite) + '"', tr('lib_favourites') + ': ' + x.name, STAR)) +
                    editPatch + applyBtn + rowKey('ss-insert', 'data-insert="' + esc(x.id) + '"', tr('add') + ': ' + x.name, icon('plus', 14)) + '</div>';
            }).join('') || '<div class="ss-empty">' + icon('search', 24) + '<p>' + esc(category === 'user' && !patterns ? tr('designer_empty') : tr('no_results')) + '</p></div>';
            const list = find('[data-library-list]');
            if (html !== written || !list.firstChild) { written = html; list.innerHTML = html; }
            root.querySelectorAll('[data-insert],[data-apply-instrument]').forEach(el => el.disabled = app.blocked());
            drawer.querySelectorAll('[data-library-mode]').forEach(el => el.setAttribute('aria-pressed', String(el.dataset.libraryMode === mode)));
        }

        // Plays a pattern on its own instrument, or an instrument with one note.
        function preview(id) {
            const pattern = mode === 'patterns' && M.patterns.find(p => p.id === id);
            if (pattern) {
                const p = M.create('Preview'), t = M.addTrack(p, pattern.instrument.startsWith('drum-') ? 'drums-kit' : pattern.instrument);
                t.clips.push(M.cloneClip(pattern.clip, 0));
                app.previewProject(p);
            } else {
                markRecent(id);
                app.audition(P.get(id)?.drumNote || 60, id);
            }
        }
        function insert(id) {
            app.setInstrument(id);
            app.insert({ type: mode === 'patterns' ? 'pattern' : 'instrument', id }, '', app.cursor());
            render();
        }

        const markRecent = id => prefs.use(id);

        root.addEventListener('click', e => {
            const target = e.target.closest('button'); if (!target) return;
            const data = target.dataset;
            if (data.editPatch) app.design(data.editPatch);
            else if (data.favourite) { prefs.toggle(data.favourite); render(); app.sound?.render(); }
            else if (data.tag) { activeTag = activeTag === data.tag ? '' : data.tag; render(); }
            else if (data.applyInstrument) app.applyInstrument(data.applyInstrument);
            else if (data.choose) { if (mode === 'patterns') preview(data.choose); else { app.setInstrument(data.choose); preview(data.choose); render(); } }
            else if (data.category) { category = data.category; activeTag = ''; render(); }
            else if (data.libraryMode) { mode = data.libraryMode; activeTag = ''; render(); }
            else if (data.insert) insert(data.insert);
            else if (data.preview) preview(data.preview);
        }, { signal });
        drawer.addEventListener('dblclick', e => {
            const item = e.target.closest('.ss-library-name')?.closest('[data-library-id]');
            if (item && !app.blocked()) insert(item.dataset.libraryId);
        }, { signal });
        drawer.addEventListener('input', e => { if (e.target.hasAttribute('data-search')) render(); }, { signal });
        root.addEventListener('dragstart', e => {
            const item = e.target.closest('[data-library-id]');
            if (!item || app.blocked()) { e.preventDefault(); return; }
            e.dataTransfer.setData('application/x-aurago-synth', JSON.stringify({ type: item.dataset.libraryType, id: item.dataset.libraryId }));
            e.dataTransfer.effectAllowed = 'copy';
        }, { signal });
        drawer.addEventListener('keydown', e => {
            if (e.key !== 'Escape') return;
            e.preventDefault(); e.stopPropagation();
            app.openLibrary(false);
        }, { signal });

        return {
            render,
            markRecent,
            focus() { find('[data-search]').focus({ preventScroll: true }); },
            dispose() { drawer.textContent = ''; }
        };
    }

    // What "+ Track" offers: one playable sound of every kind, each on a track of its own.
    const STARTERS = [['drums', 'drums-kit', 'drums'], ['bass', 'bass-sub', 'bass'], ['leads', 'lead-supersaw', 'lead'], ['pads', 'pad-warm', 'pad'], ['keys', 'key-electric-piano', 'piano'], ['gm', 'gm-0', 'piano'], ['speech', 'speech-al2', 'speech']];
    function trackMenu(app, button) {
        const { tr, esc, icon, presets: P } = app, names = app.libraryCategories();
        const soundName = id => id === 'drums-kit' ? 'Synth Studio Kit' : id.startsWith('speech-') ? tr('rs_chip_' + id.slice(7)) : P.get(id)?.name || '';
        // A project holds one drum rack.
        const taken = kind => kind === 'drums' && app.project().tracks.some(app.isDrumTrack);
        const items = STARTERS.map(([kind, id, symbol]) => '<button type="button" role="menuitem" data-new-track="' + id + '"' + (taken(kind) ? ' disabled' : '') + '>' + icon(symbol, 16) + '<span>' + esc(names.find(c => c.id === kind)?.name || kind) + '</span><small>' + esc(taken(kind) ? 'max. 1' : soundName(id)) + '</small></button>');
        window.SynthStudioShell.popup(button, items.join(''), { label: tr('add_track'), className: 'ss-track-menu', signal: app.signal, pick: item => app.insert({ type: 'instrument', id: item.dataset.newTrack }, '', 0) });
    }

    window.SynthStudioLibrary = { trackMenu, create, prefs, STAR };
})();
