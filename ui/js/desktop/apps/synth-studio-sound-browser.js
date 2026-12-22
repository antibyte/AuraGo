(function () {
    'use strict';
    // The left column of the Sound view: the track list and, below it, the preset browser. Both share the drawer's
    // favourites (SynthStudioLibrary.prefs). A click loads the sound into the selected track and plays it.
    const TRACK_ICONS = { drums: 'drums', bass: 'bass', leads: 'lead', pads: 'pad', keys: 'piano', user: 'sparkle', gm: 'piano' };
    const CATEGORIES = ['all', 'favourites', 'user', 'bass', 'leads', 'pads', 'keys', 'gm'];
    const DRUM_CATEGORIES = ['all', 'favourites', 'drums'];

    function trackIcon(app, t) {
        if (app.isDrumTrack(t)) return 'drums';
        if (app.isAudioTrack(t)) return 'rb338';
        if (app.isSpeechTrack(t)) return 'speech';
        return TRACK_ICONS[app.presets.get(t.instrument)?.category] || 'sound';
    }

    function create(app) {
        const { tr, esc, icon, signal, model: M, presets: P } = app;
        const prefs = window.SynthStudioLibrary.prefs;
        let host = null, category = 'all', shown = '', inView = '', rows = [], written = {};
        const find = query => host.querySelector(query);
        // Replaces a region only when its markup changes, so focus and scroll stay.
        const write = (name, el, html) => { if (written[name] !== html) { written[name] = html; el.innerHTML = html; } };

        const categoryName = id => id === 'gm' ? 'GM' : id === 'favourites' ? '★' : app.libraryCategories().find(c => c.id === id)?.name || id;
        // What a track can be given: drum tracks take kits and drum sounds, melodic tracks take synths and GM.
        function catalog(t) {
            const speech = (M.SPEECH_CHIPS || []).map(chip => ({ id: 'speech-' + chip, name: tr('rs_chip_' + chip), category: 'speech' }));
            const gm = [...P.gm.map(p => ({ id: p.id, name: p.name, category: 'gm' }))];
            if (t && app.isDrumTrack(t)) return [{ id: 'drums-kit', name: 'Synth Studio Kit', category: 'drums' }, { id: 'gm-drums', name: tr('gm_drums'), category: 'drums' }, ...P.drums];
            if (t && app.isSpeechTrack(t)) return speech;
            const melodic = [...P.presets.filter(p => p.category !== 'drums'), ...gm];
            return t && !app.isAudioTrack(t) ? melodic : [...melodic, ...P.drums];
        }
        const categories = t => !t ? CATEGORIES : app.isDrumTrack(t) ? DRUM_CATEGORIES : app.isSpeechTrack(t) ? [] : app.isAudioTrack(t) ? CATEGORIES.concat('drums') : CATEGORIES;
        const assignable = t => !!t && !app.isAudioTrack(t) && !app.isSpeechTrack(t);

        function mount(target) {
            host = target;
            written = {};
            host.innerHTML = '<section class="ss-plate ss-side-tracks"><header class="ss-plate-head"><h3>' + esc(tr('tracks')) + '</h3><button type="button" class="ss-key is-icon is-mini" data-rail-add title="' + esc(tr('add_track')) + '" aria-label="' + esc(tr('add_track')) + '">' + icon('plus', 14) + '</button></header>' +
                '<div class="ss-sound-rail-list" data-snd-tracks></div></section>' +
                '<section class="ss-plate ss-side-presets"><header class="ss-plate-head"><h3>' + esc(tr('snd_presets')) + '</h3><span class="ss-plate-note ss-val" data-snd-count></span></header>' +
                '<label class="ss-field ss-preset-search">' + icon('search', 14) + '<input type="search" data-preset-search enterkeyhint="search" placeholder="' + esc(tr('search')) + '" aria-label="' + esc(tr('search') + ': ' + tr('snd_presets')) + '"></label>' +
                '<div class="ss-preset-cats" data-preset-cats role="group" aria-label="' + esc(tr('snd_presets')) + '"></div>' +
                '<p class="ss-preset-hint" data-preset-hint hidden></p>' +
                '<div class="ss-preset-list ss-well" data-preset-list></div></section>';
        }

        function renderTracks() {
            const p = app.project(), selected = app.track()?.id || '', off = app.blocked() ? ' disabled' : '';
            const toggle = (hook, t, key, text, on, tone = '') => '<button type="button" class="ss-key is-mini is-icon"' + tone + ' ' + hook + '="' + esc(t.id) + '" aria-pressed="' + on + '" aria-label="' + esc(tr(key) + ': ' + t.name) + '" title="' + esc(tr(key)) + '"' + off + '>' + text + '</button>';
            write('tracks', find('[data-snd-tracks]'), p.tracks.length ? p.tracks.map((t, i) => {
                const instName = app.instLabel(t);
                return '<div class="ss-rail-item' + (t.id === selected ? ' is-selected' : '') + '" style="--ss-track-color:' + app.trackColor(i) + '">' +
                    '<button type="button" class="ss-rail-select" data-rail-track="' + esc(t.id) + '" aria-current="' + (t.id === selected) + '">' + icon(trackIcon(app, t), 16) +
                    '<span><strong data-truncate title="' + esc(t.name) + '">' + esc(t.name) + '</strong><small data-truncate title="' + esc(instName) + '">' + esc(instName) + '</small></span></button>' +
                    '<div class="ss-rail-actions">' + toggle('data-rail-mute', t, 'mute', 'M', !!t.mute, ' data-tone="amber"') + toggle('data-rail-solo', t, 'solo', 'S', !!t.solo) + '</div></div>';
            }).join('') : '<p class="ss-muted">' + esc(tr('inspector_hint')) + '</p>');
            find('[data-rail-add]').disabled = app.blocked();
            // A newly selected track is shown whole.
            const list = find('[data-snd-tracks]'), row = list.querySelector('.is-selected');
            if (selected === inView || !row || !host.offsetParent) return;
            inView = selected;
            const top = row.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
            if (top < list.scrollTop) list.scrollTop = top;
            else if (top + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top + row.offsetHeight - list.clientHeight;
        }

        function renderPresets() {
            const t = app.track(), cats = categories(t);
            if (cats.length && !cats.includes(category)) category = 'all';
            write('cats', find('[data-preset-cats]'), cats.map(id => '<button type="button" class="ss-chip" data-preset-cat="' + id + '" aria-pressed="' + (id === category) + '"' + (id === 'favourites' ? ' aria-label="' + esc(tr('lib_favourites')) + '" title="' + esc(tr('lib_favourites')) + '"' : '') + '>' + esc(categoryName(id)) + '</button>').join(''));
            const query = find('[data-preset-search]').value.trim().toLowerCase();
            rows = catalog(t).filter(x => !cats.length || category === 'all' || (category === 'favourites' ? prefs.has(x.id) : x.category === category))
                .filter(x => !query || x.name.toLowerCase().includes(query) || (x.tags || []).some(tag => tag.includes(query)));
            const active = t?.instrument || '', off = app.blocked() ? ' disabled' : '';
            const action = (hook, label, symbol, extra = '') => '<button type="button" class="ss-preset-act" ' + hook + ' aria-label="' + esc(label) + '" title="' + esc(label) + '"' + extra + '>' + (symbol === 'star' ? window.SynthStudioLibrary.STAR : icon(symbol, 14)) + '</button>';
            write('list', find('[data-preset-list]'), rows.map(x => {
                const on = x.id === active, favourite = prefs.has(x.id);
                return '<div class="ss-preset-item' + (on ? ' is-selected' : '') + (favourite ? ' is-favourite' : '') + '">' +
                    '<button type="button" class="ss-preset-name" data-preset="' + esc(x.id) + '" aria-pressed="' + on + '"><span data-truncate title="' + esc(x.name) + '">' + esc(x.name) + '</span></button>' +
                    (x.category === 'user' ? action('data-preset-edit="' + esc(x.id) + '"', tr('designer_edit') + ': ' + x.name, 'pencil') : '') +
                    (assignable(t) || (t && app.isDrumTrack(t)) ? '' : action('data-preset-add="' + esc(x.id) + '"', tr('add_track') + ': ' + x.name, 'plus', off)) +
                    action('data-preset-fav="' + esc(x.id) + '" aria-pressed="' + favourite + '"', tr('lib_favourites') + ': ' + x.name, 'star') + '</div>';
            }).join('') || '<p class="ss-muted">' + esc(category === 'user' ? tr('designer_empty') : tr('no_results')) + '</p>');
            const count = find('[data-snd-count]');
            if (count.textContent !== String(rows.length)) count.textContent = String(rows.length);
            const hint = find('[data-preset-hint]');
            hint.hidden = !t || !(app.isAudioTrack(t) || app.isSpeechTrack(t));
            if (!hint.hidden && !hint.textContent) hint.textContent = tr('snd_preview_only');
            // A new track or instrument brings its preset into view, once.
            const key = (t?.id || '') + ':' + active;
            if (key !== shown && host.offsetParent) {
                shown = key;
                const list = find('[data-preset-list]'), row = list.querySelector('.is-selected');
                if (row) list.scrollTop = Math.max(0, row.offsetTop - list.clientHeight / 2 + row.clientHeight / 2);
            }
        }

        // Loads a preset into the selected track (or only plays it, where the track takes no instrument).
        function load(id) {
            const t = app.track();
            if (assignable(t) && !app.blocked() && t.instrument !== id) app.applyInstrument(id);
            else app.library.markRecent(id);
            app.audition(P.get(id)?.drumNote || 60, id);
        }

        function handle(target) {
            const data = target.dataset;
            if (data.preset) load(data.preset);
            else if (data.presetCat) { category = data.presetCat; renderPresets(); }
            else if (data.presetFav) { prefs.toggle(data.presetFav); app.library.render(); renderPresets(); }
            else if (data.presetEdit) app.design(data.presetEdit);
            else if (data.presetAdd) app.insert({ type: 'instrument', id: data.presetAdd }, '', app.cursor());
            else return false;
            return true;
        }

        return {
            mount,
            render() { if (host) { renderTracks(); renderPresets(); } },
            handle,
            filter() { renderPresets(); },
            // The previous or next preset of the list as it is filtered now.
            step(direction) {
                if (!rows.length) return;
                const at = rows.findIndex(x => x.id === app.track()?.id || x.id === app.track()?.instrument);
                load(rows[(at + direction + rows.length) % rows.length].id);
            }
        };
    }

    window.SynthStudioSoundBrowser = { create, trackIcon };
})();
