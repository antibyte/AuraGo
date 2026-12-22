(function () {
    'use strict';
    // The library drawer: instruments and patterns with categories, tags, search, favourites and drag to the
    // arrangement. Package F moved the code here from synth-studio.js; package S owns it.
    const STORE = 'aura:synth-studio:library';
    const STAR = '<svg class="ss-ico" width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="m10 2.8 2.2 4.6 5 .7-3.6 3.5.9 5-4.500-2.4-4.500 2.4.9-5L2.8 8.1l5-.7z"/></svg>';

    function create(app) {
        const { root, find, tr, esc, icon, signal, model: M, presets: P } = app;
        let category = 'all', mode = 'instruments', activeTag = '';
        const prefs = { favourites: [], recent: [] };
        try {
            const stored = JSON.parse(localStorage.getItem(STORE) || '{}');
            if (stored && typeof stored === 'object') {
                if (Array.isArray(stored.favourites)) prefs.favourites = stored.favourites;
                if (Array.isArray(stored.recent)) prefs.recent = stored.recent;
            }
        } catch (_) {}
        const savePrefs = () => { try { localStorage.setItem(STORE, JSON.stringify(prefs)); } catch (_) {} };

        const drawer = find('[data-library]');
        const tab = (value, key) => '<button type="button" data-library-mode="' + value + '" aria-pressed="' + (value === mode) + '">' + esc(tr(key)) + '</button>';
        drawer.innerHTML = '<div class="ss-library-head"><div class="ss-library-tabs ss-seg">' + tab('instruments', 'instruments') + tab('patterns', 'patterns') + '</div>' +
            '<button type="button" class="ss-key is-icon is-small ss-library-close" data-action="library" aria-label="' + esc(tr('close_editor')) + '" title="' + esc(tr('close_editor')) + '">' + icon('close', 14) + '</button></div>' +
            '<label class="ss-field ss-library-search">' + icon('search', 14) + '<input class="ss-search" data-search type="search" inputmode="search" enterkeyhint="search" placeholder="' + esc(tr('search')) + '" aria-label="' + esc(tr('search')) + '"></label>' +
            '<div class="ss-categories" data-categories></div>' +
            '<div class="ss-library-tags" data-library-tags></div>' +
            '<div class="ss-library-list" data-library-list></div>';

        function render() {
            const rail = app.libraryCategories();
            find('[data-categories]').innerHTML = rail.map(c => '<button type="button" class="ss-chip" data-category="' + esc(c.id) + '" aria-pressed="' + (c.id === category) + '">' + esc(c.name) + '</button>').join('');
            const query = find('[data-search]').value.toLowerCase(), patterns = mode === 'patterns';
            const base = patterns ? M.patterns : [...P.presets, ...P.gm.map(p => ({ ...p, category: 'gm' })), { id: 'gm-drums', name: tr('gm_drums'), category: 'gm' }, ...(M.SPEECH_CHIPS || []).map(chip => ({ id: 'speech-' + chip, name: tr('rs_track_label', { chip: tr('rs_chip_' + chip) }), category: 'speech', tags: [] }))];
            const items = base.map(x => patterns ? { ...x, name: app.patternName(x), tags: [] } : { ...x, tags: Array.isArray(x.tags) ? x.tags : [] })
                .filter(x => category === 'favourites' ? prefs.favourites.includes(x.id) : category === 'recent' ? prefs.recent.includes(x.id) : category === 'all' || x.category === category)
                .filter(x => !query || x.name.toLowerCase().includes(query) || x.tags.some(t => t.includes(query)))
                .filter(x => !activeTag || x.tags.includes(activeTag));
            const vocabulary = !patterns && Array.isArray(P.tags) ? P.tags : [];
            find('[data-library-tags]').innerHTML = vocabulary.map(t => '<button type="button" class="ss-chip" data-tag="' + esc(t) + '" aria-pressed="' + String(activeTag === t) + '">' + esc(tr('tag_' + t)) + '</button>').join('');
            const active = app.track();
            const canAssign = instId => !!active && !app.isAudioTrack(active) && !app.isSpeechTrack(active) && !String(instId).startsWith('speech-') && (app.isDrumTrack(active) === app.isDrumInstrumentId(instId));
            const rowKey = (classes, hook, text, symbol, extra = '') => '<button type="button" class="ss-key is-icon is-small ' + classes + '" ' + hook + ' aria-label="' + esc(text) + '" title="' + esc(text) + '"' + extra + '>' + symbol + '</button>';

            find('[data-library-list]').innerHTML = items.map(x => {
                const favourite = prefs.favourites.includes(x.id);
                const chips = x.tags.slice(0, 2).map(t => '<em class="ss-tag" data-tag="' + esc(t) + '">' + esc(tr('tag_' + t)) + '</em>').join('');
                const editPatch = !patterns && x.category === 'user' ? rowKey('ss-edit', 'data-edit-patch="' + esc(x.id) + '"', tr('designer_edit'), icon('pencil', 14)) : '';
                const applyBtn = !patterns && canAssign(x.id) ? rowKey('ss-apply-inst', 'data-apply-instrument="' + esc(x.id) + '"', tr('apply_to_track') + ': ' + x.name, icon('check', 14)) : '';
                return '<div class="ss-library-item ' + (x.id === app.instrument() ? 'is-selected' : '') + '" draggable="' + !app.readonly() + '" data-library-id="' + esc(x.id) + '" data-library-type="' + (patterns ? 'pattern' : 'instrument') + '">' +
                    (String(x.id).startsWith('speech-') ? '<span class="ss-rs-lib-icon" aria-hidden="true">' + icon('speech', 14) + '</span>' : rowKey('ss-preview', 'data-preview="' + esc(x.id) + '"', tr('preview') + ' ' + x.name, icon('play', 14))) +
                    '<button type="button" class="ss-library-name" data-choose="' + esc(x.id) + '"><span data-truncate title="' + esc(x.name) + '">' + esc(x.name) + '</span><small>' + (patterns ? esc(tr('pattern')) : chips) + '</small></button>' +
                    (patterns ? '' : rowKey('ss-favourite', 'data-favourite="' + esc(x.id) + '" aria-pressed="' + String(favourite) + '"', tr('lib_favourites'), STAR)) +
                    editPatch + applyBtn + rowKey('ss-insert', 'data-insert="' + esc(x.id) + '"', tr('add'), icon('plus', 14)) + '</div>';
            }).join('') || '<p class="ss-muted">' + esc(category === 'user' && !patterns ? tr('designer_empty') : tr('no_results')) + '</p>';
            root.querySelectorAll('[data-insert],[data-apply-instrument]').forEach(el => el.disabled = app.blocked());
            drawer.querySelectorAll('[data-library-mode]').forEach(el => el.setAttribute('aria-pressed', String(el.dataset.libraryMode === mode)));
        }

        function markRecent(id) {
            prefs.recent = [id, ...prefs.recent.filter(x => x !== id)].slice(0, 12);
            savePrefs();
        }

        root.addEventListener('click', e => {
            const target = e.target.closest('button'); if (!target) return;
            const data = target.dataset;
            if (data.editPatch) app.design(data.editPatch);
            else if (data.favourite) { const at = prefs.favourites.indexOf(data.favourite); if (at >= 0) prefs.favourites.splice(at, 1); else prefs.favourites.unshift(data.favourite); savePrefs(); render(); }
            else if (data.tag) { activeTag = activeTag === data.tag ? '' : data.tag; render(); }
            else if (data.applyInstrument) app.applyInstrument(data.applyInstrument);
            else if (data.choose) { app.setInstrument(data.choose); render(); }
            else if (data.category) { category = data.category; activeTag = ''; render(); }
            else if (data.libraryMode) { mode = data.libraryMode; activeTag = ''; render(); }
            else if (data.insert) { app.setInstrument(data.insert); app.insert({ type: mode === 'patterns' ? 'pattern' : 'instrument', id: data.insert }, '', app.cursor()); render(); }
            else if (data.preview) {
                const pattern = mode === 'patterns' && M.patterns.find(p => p.id === data.preview);
                if (pattern) {
                    const p = M.create('Preview'), t = M.addTrack(p, pattern.instrument.startsWith('drum-') ? 'drums-kit' : pattern.instrument);
                    t.clips.push(M.cloneClip(pattern.clip, 0));
                    app.previewProject(p);
                } else {
                    markRecent(data.preview);
                    app.audition(P.get(data.preview)?.drumNote || 60, data.preview);
                }
            }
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

    window.SynthStudioLibrary = { create };
})();
