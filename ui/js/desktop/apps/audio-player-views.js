(function (rootScope) {
    'use strict';

    // The library side of the music player: songs, albums, artists, folders,
    // playlists, history and search. "p" is the player (audio-player.js); it
    // owns the queue and the engine, the views only show and ask.

    const ROW = 54;
    const FOLDER_ICON = 'folder';
    const SORTS = Object.freeze(['folder', 'title', 'artist', 'album', 'newest', 'length']);
    const PARENT = Object.freeze({ album: 'albums', artist: 'artists' });

    // ---- one song as a row, shared with the queue ---------------------------------

    function songRow(p, options) {
        const { icon, kit } = p;
        const grip = options && options.grip;
        const slim = options && options.slim;
        return {
            build(row) {
                row.innerHTML = `
  ${grip ? `<span class="vd-player-grip" data-grip aria-hidden="true">${icon('grip')}</span>` : `<span class="vd-player-mark" aria-hidden="true"><span class="vd-player-number"></span><span class="vd-player-bars"><i></i><i></i><i></i></span></span>`}
  <span class="vd-player-thumb"><img alt="" draggable="false">${grip ? '<span class="vd-player-bars" aria-hidden="true"><i></i><i></i><i></i></span>' : ''}</span>
  <span class="vd-player-name"><span class="vd-player-track-name"></span><span class="vd-player-track-meta"></span></span>
  ${slim ? '' : '<span class="vd-player-album"></span>'}
  <button type="button" class="vd-player-heart" data-action="heart" tabindex="-1"></button>
  <span class="vd-player-length"></span>
  <button type="button" class="vd-player-more" data-action="more" tabindex="-1" aria-label="${p.esc(p.tr('more'))}">${icon('more')}</button>`;
                row.parts = {
                    number: row.querySelector('.vd-player-number'), image: row.querySelector('img'), name: row.querySelector('.vd-player-track-name'),
                    meta: row.querySelector('.vd-player-track-meta'), album: row.querySelector('.vd-player-album'),
                    heart: row.querySelector('.vd-player-heart'), length: row.querySelector('.vd-player-length')
                };
            },
            paint(row, item, index) {
                const track = item.path ? item : item.track; // a song carries its track number in .track
                const parts = row.parts;
                if (parts.number) parts.number.textContent = String(options && options.numbers && track.track ? track.track : index + 1);
                parts.name.textContent = track.title;
                parts.meta.textContent = slim && track.album && !grip ? [track.artist, track.album].filter(Boolean).join(' · ') : track.artist || (track.tagged ? '' : kit.extensionOf(track.name).toUpperCase());
                if (parts.album) parts.album.textContent = track.album || '';
                parts.length.textContent = track.duration ? kit.formatTime(track.duration) : '';
                const loved = p.lib.isFavourite(track);
                if (parts.loved !== loved) {
                    parts.loved = loved;
                    parts.heart.innerHTML = icon(loved ? 'heartFull' : 'heart');
                    parts.heart.classList.toggle('is-on', loved);
                    parts.heart.setAttribute('aria-label', p.tr(loved ? 'unlike' : 'like'));
                }
                p.cover(parts.image, track);
            }
        };
    }

    function create(p, host) {
        const { lib, kit, icon, esc, tr } = p;
        const state = { view: { name: 'songs' }, list: null, tracks: [], scroll: new Map(), observer: null, closed: false, cards: new Map(), filled: '' };

        host.innerHTML = '<div class="vd-player-page vd-scroll" data-page></div>';
        const page = host.querySelector('[data-page]');

        const idOf = view => view.name + ':' + (view.key || '');

        // ---- parts of a page

        function summary(tracks) {
            const total = tracks.reduce((sum, track) => sum + (track.duration || 0), 0);
            const known = tracks.length && tracks.every(track => track.duration);
            return tr('queue_count', { count: tracks.length }) + (known ? ' · ' + kit.formatTime(total) : '');
        }

        function head(options) {
            const buttons = options.tracks && options.tracks.length ? `
      <button type="button" class="vd-player-primary" data-do="play">${icon('play')}<span>${esc(tr('play_all'))}</span></button>
      <button type="button" class="vd-player-button" data-do="shuffle">${icon('shuffle')}<span>${esc(tr('shuffle'))}</span></button>` : '';
            return `<header class="vd-player-head${options.art ? ' has-art' : ''}">
  ${options.back ? `<button type="button" class="vd-player-icon vd-player-back" data-do="back" aria-label="${esc(tr('back'))}" title="${esc(tr('back'))}">${icon('back')}</button>` : ''}
  ${options.art ? `<span class="vd-player-hero-art${options.round ? ' is-round' : ''}"><img alt="" data-hero draggable="false"></span>` : ''}
  <div class="vd-player-head-text">
    <h2>${esc(options.title)}</h2>
    <p data-summary>${options.sub || ''}</p>
    <div class="vd-player-head-actions">${buttons}${options.extra || ''}</div>
  </div>
</header>`;
        }

        function emptyState(kind) {
            const library = kind === 'library';
            const symbol = { favourites: 'heart', recent: 'history', playlist: 'playlist', search: 'search' }[kind] || 'music';
            return `<div class="vd-player-empty" data-empty>
  <span class="vd-player-empty-art">${icon(symbol)}</span>
  <h3>${esc(tr(library ? 'empty_library' : kind === 'search' ? 'empty_search' : 'empty_list'))}</h3>
  <p>${esc(tr(library ? 'empty_library_hint' : kind === 'search' ? 'empty_search_hint' : 'empty_list_hint'))}</p>
  ${library && p.canImport ? `<button type="button" class="vd-player-primary" data-do="import">${icon('plus')}<span>${esc(tr('add_music'))}</span></button>` : ''}
</div>`;
        }

        function songs(container, tracks, options) {
            const opts = options || {};
            const row = songRow(p, { numbers: opts.numbers });
            if (state.list) state.list.close();
            state.tracks = tracks;
            state.list = rootScope.AudioPlayerList.create({
                host: container, scroller: page, rowHeight: ROW, label: opts.label || tr('songs'), build: row.build, paint: row.paint,
                onPlay: index => p.playList(state.tracks, index),
                onAction(name, index, element) {
                    const track = state.tracks[index];
                    if (name === 'heart') p.toggleFavourite(track);
                    else { const box = element.getBoundingClientRect(); menuAt(index, box.left, box.bottom + 4); }
                },
                onMenu: menuAt,
                onMove: opts.onMove, onRemove: opts.onRemove
            });
            function menuAt(index, x, y) {
                const track = state.tracks[index];
                const extra = opts.onRemove ? [{ id: 'remove', label: tr('remove'), icon: 'trash', action: () => opts.onRemove(index) }] : [];
                p.menu(x, y, p.songMenu(track, { extra, from: state.view.name }));
            }
            state.list.setItems(tracks);
            markCurrent();
        }

        function markCurrent() {
            if (!state.list) return;
            const track = p.currentTrack();
            state.list.setCurrent(track ? state.tracks.indexOf(track) : -1);
        }

        // Cards keep their element between refreshes, so covers never flash.
        function cards(container, items, describe, open) {
            const seen = new Set();
            items.forEach((item, position) => {
                const info = describe(item);
                seen.add(info.key);
                let card = state.cards.get(info.key);
                if (!card) {
                    card = document.createElement('div');
                    card.className = 'vd-player-card' + (info.round ? ' is-round' : '');
                    card.innerHTML = `<button type="button" class="vd-player-card-open"><span class="vd-player-card-art"><img alt="" draggable="false" loading="lazy"></span><span class="vd-player-card-title"></span><span class="vd-player-card-sub"></span></button>
<button type="button" class="vd-player-card-play">${icon('play')}</button>`;
                    card.parts = { image: card.querySelector('img'), title: card.querySelector('.vd-player-card-title'), sub: card.querySelector('.vd-player-card-sub'), play: card.querySelector('.vd-player-card-play') };
                    card.querySelector('.vd-player-card-open').addEventListener('click', () => open(card.item));
                    card.parts.play.addEventListener('click', () => p.playList(card.info.tracks, 0));
                    card.addEventListener('contextmenu', event => {
                        event.preventDefault();
                        event.stopPropagation();
                        p.menu(event.clientX, event.clientY, p.groupMenu(card.info.tracks, card.info.title));
                    });
                    state.cards.set(info.key, card);
                    watch(card);
                }
                card.item = item;
                card.info = info;
                if (card.parts.title.textContent !== info.title) card.parts.title.textContent = info.title;
                if (card.parts.sub.textContent !== info.sub) card.parts.sub.textContent = info.sub;
                card.parts.play.setAttribute('aria-label', tr('play') + ': ' + info.title);
                if (card.shown) p.cover(card.parts.image, info.tracks[0]);
                if (container.children[position] !== card) container.insertBefore(card, container.children[position] || null);
            });
            state.cards.forEach((card, key) => { if (!seen.has(key)) { state.observer.unobserve(card); card.remove(); state.cards.delete(key); } });
        }

        function watch(card) {
            if (!state.observer) {
                state.observer = new IntersectionObserver(entries => entries.forEach(entry => {
                    if (!entry.isIntersecting || entry.target.shown) return;
                    entry.target.shown = true;
                    p.cover(entry.target.parts.image, entry.target.info.tracks[0]);
                }), { root: page, rootMargin: '320px' });
            }
            state.observer.observe(card);
        }

        const albumCard = album => ({
            key: album.key, title: album.title, sub: [album.mixed ? tr('various_artists') : album.artist, album.year].filter(Boolean).join(' · ') || tr('queue_count', { count: album.tracks.length }), tracks: album.tracks
        });

        // ---- pages. Each returns the parts that change with new data.

        const pages = {
            songs() {
                const tracks = sorted(lib.tracks);
                return {
                    tracks, empty: 'library',
                    html: () => head({
                        title: tr('songs'), sub: summary(tracks), tracks,
                        extra: `<label class="vd-player-sort"><span>${esc(tr('sort'))}</span><select data-sort>${SORTS.map(sort => `<option value="${sort}"${sort === p.prefs.sort ? ' selected' : ''}>${esc(tr('sort_' + sort))}</option>`).join('')}</select></label>`
                    }) + '<div data-list></div>'
                };
            },
            albums() {
                const albums = lib.albums();
                return {
                    empty: 'library', count: albums.length, tracks: null,
                    html: () => head({ title: tr('albums'), sub: String(albums.length) }) + '<div class="vd-player-grid" data-cards></div>',
                    fill: root => cards(root.querySelector('[data-cards]'), albums, albumCard, album => p.show({ name: 'album', key: album.key }))
                };
            },
            artists() {
                const artists = lib.artists();
                return {
                    empty: 'library', count: artists.length, tracks: null,
                    html: () => head({ title: tr('artists'), sub: String(artists.length) }) + '<div class="vd-player-grid" data-cards></div>',
                    fill: root => cards(root.querySelector('[data-cards]'), artists, artist => ({
                        key: artist.key, title: artist.name || tr('unknown_artist'), sub: tr('queue_count', { count: artist.tracks.length }), tracks: artist.tracks, round: true
                    }), artist => p.show({ name: 'artist', key: artist.key }))
                };
            },
            album(view) {
                const album = lib.albums().find(entry => entry.key === view.key);
                if (!album) return { gone: true };
                const artist = album.mixed ? tr('various_artists') : album.artist || tr('unknown_artist');
                return {
                    tracks: album.tracks, art: album.tracks[0], numbers: true,
                    html: () => head({ title: album.title, sub: [artist, album.year].filter(Boolean).map(esc).join(' · ') + '<br>' + summary(album.tracks), tracks: album.tracks, art: true, back: true, extra: moreButton() }) + '<div data-list></div>',
                    menu: () => p.groupMenu(album.tracks, album.title)
                };
            },
            artist(view) {
                const artist = lib.artists().find(entry => entry.key === view.key);
                if (!artist) return { gone: true };
                const albums = lib.albums(artist.tracks);
                const tracks = albums.flatMap(album => album.tracks);
                return {
                    tracks, art: tracks[0],
                    html: () => head({ title: artist.name || tr('unknown_artist'), sub: summary(tracks), tracks, art: true, round: true, back: true, extra: moreButton() })
                        + (albums.length > 1 ? `<h3 class="vd-player-section">${esc(tr('albums'))}</h3><div class="vd-player-grid" data-cards></div><h3 class="vd-player-section">${esc(tr('songs'))}</h3>` : '') + '<div data-list></div>',
                    fill: root => { const grid = root.querySelector('[data-cards]'); if (grid) cards(grid, albums, albumCard, album => p.show({ name: 'album', key: album.key })); },
                    menu: () => p.groupMenu(tracks, artist.name)
                };
            },
            folders(view) {
                const path = view.key || lib.ROOT;
                const inside = lib.tracks.filter(track => track.folder === path || track.folder.startsWith(path + '/'));
                const tracks = inside.filter(track => track.folder === path);
                const folders = new Map();
                inside.forEach(track => {
                    if (track.folder === path) return;
                    const name = track.folder.slice(path.length + 1).split('/')[0];
                    folders.set(name, (folders.get(name) || 0) + 1);
                });
                const names = [...folders.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
                const steps = path.split('/');
                const crumbs = steps.map((step, i) => `<button type="button" data-folder="${esc(steps.slice(0, i + 1).join('/'))}"${i === steps.length - 1 ? ' aria-current="page"' : ''}>${esc(step)}</button>`).join('<span aria-hidden="true">/</span>');
                return {
                    tracks, whole: inside, empty: 'library', count: inside.length,
                    html: () => head({ title: steps[steps.length - 1], sub: `<span class="vd-player-crumbs">${crumbs}</span>`, tracks: inside })
                        + `<div class="vd-player-folders">${names.map(name => `<button type="button" class="vd-player-folder" data-folder="${esc(path + '/' + name)}">${icon(FOLDER_ICON)}<span>${esc(name)}</span><small>${folders.get(name)}</small></button>`).join('')}</div><div data-list></div>`
                };
            },
            favourites() {
                const tracks = lib.favourites();
                return {
                    tracks, empty: 'favourites',
                    html: () => head({ title: tr('favourites'), sub: summary(tracks), tracks }) + '<div data-list></div>',
                    onRemove: index => p.toggleFavourite(tracks[index])
                };
            },
            history(view) {
                const kind = view.key === 'top' ? 'top' : 'recent';
                const tracks = lib.history(kind, 200);
                return {
                    tracks, empty: 'recent',
                    html: () => head({
                        title: tr('history'), sub: summary(tracks), tracks,
                        extra: `<span class="vd-player-segments" role="group">${['recent', 'top'].map(id => `<button type="button" data-history="${id}" aria-pressed="${id === kind}">${esc(tr('history_' + id))}</button>`).join('')}</span>`
                    }) + '<div data-list></div>'
                };
            },
            playlist(view) {
                const list = lib.playlists.find(entry => entry.path === view.key);
                if (!list) return { gone: true };
                const tracks = lib.tracksOf(list);
                // Entries whose file is missing right now are kept at the end.
                const save = next => p.guard(lib.setPlaylist(list, paths => next.map(track => track.path).concat(paths.filter(path => !lib.byPath(path)))));
                return {
                    tracks, empty: 'playlist', art: tracks[0],
                    html: () => head({ title: list.name, sub: summary(tracks), tracks, art: tracks.length > 0, extra: moreButton() }) + '<div data-list></div>',
                    onMove: p.readonly ? null : (from, to) => { const next = tracks.slice(); next.splice(to, 0, next.splice(from, 1)[0]); save(next); },
                    onRemove: p.readonly ? null : index => save(tracks.filter((_, i) => i !== index)),
                    menu: () => p.groupMenu(tracks, list.name).concat(p.readonly ? [] : [
                        { separator: true },
                        { id: 'rename', label: tr('rename'), icon: 'edit', action: () => p.renamePlaylist(list) },
                        { id: 'delete', label: tr('delete_playlist'), icon: 'trash', danger: true, action: () => p.deletePlaylist(list) }
                    ])
                };
            },
            search(view) {
                const tracks = lib.search(view.key);
                const words = lib.fold(view.key).split(/\s+/).filter(Boolean);
                const matches = text => words.every(word => lib.fold(text).includes(word));
                const albums = words.length ? lib.albums().filter(album => matches(album.title + ' ' + (album.artist || ''))).slice(0, 6) : [];
                return {
                    tracks, empty: 'search',
                    html: () => head({ title: tr('search_results', { query: view.key }), sub: summary(tracks), tracks })
                        + (albums.length ? `<div class="vd-player-grid is-short" data-cards></div>` : '') + '<div data-list></div>',
                    fill: root => { const grid = root.querySelector('[data-cards]'); if (grid) cards(grid, albums, albumCard, album => p.show({ name: 'album', key: album.key })); }
                };
            }
        };

        function moreButton() {
            return `<button type="button" class="vd-player-icon" data-do="menu" aria-label="${esc(tr('more'))}" title="${esc(tr('more'))}">${icon('more')}</button>`;
        }

        function sorted(tracks) {
            const sort = p.prefs.sort;
            if (sort === 'folder' || !SORTS.includes(sort)) return tracks;
            const text = field => (a, b) => (a[field] ? 0 : 1) - (b[field] ? 0 : 1) || String(a[field]).localeCompare(String(b[field]), undefined, { numeric: true, sensitivity: 'base' });
            const order = {
                title: text('title'),
                artist: (a, b) => text('artist')(a, b) || text('album')(a, b) || a.track - b.track,
                album: (a, b) => text('album')(a, b) || a.disc - b.disc || a.track - b.track,
                newest: (a, b) => String(b.modified).localeCompare(String(a.modified)),
                length: (a, b) => b.duration - a.duration
            }[sort];
            return tracks.slice().sort(order);
        }

        // ---- drawing

        let shown = null;
        function draw(keep) {
            if (state.closed || host.hidden) { state.stale = true; return; }
            state.stale = false;
            const view = state.view;
            const id = idOf(view);
            const model = pages[view.name](view);
            if (model.gone) { p.show({ name: PARENT[view.name] || 'songs' }); return; }
            const count = model.count === undefined ? (model.tracks || []).length : model.count;
            const loading = !lib.scanned;
            const shape = id + '|' + (loading ? 'loading' : count ? 'full' : 'empty') + '|' + (view.name === 'folders' || view.name === 'search' ? count : '');
            if (!keep || shape !== state.filled) {
                if (state.list) { state.list.close(); state.list = null; }
                state.cards.forEach(card => state.observer.unobserve(card));
                state.cards.clear();
                page.innerHTML = loading ? `<div class="vd-player-loading" role="status">${esc(tr('loading'))}</div>`
                    : count ? model.html() : (model.empty === 'library' && !lib.tracks.length ? emptyState('library') : model.html() + emptyState(model.empty || 'list'));
                state.filled = shape;
                shown = model;
                const list = page.querySelector('[data-list]');
                if (list && model.tracks && model.tracks.length) songs(list, model.tracks, { numbers: model.numbers, onMove: model.onMove, onRemove: model.onRemove, label: page.querySelector('h2').textContent });
                else state.tracks = model.tracks || [];
                page.scrollTop = keep ? page.scrollTop : state.scroll.get(id) || 0;
            } else {
                shown = model;
                const sub = page.querySelector('[data-summary]');
                if (sub && model.tracks && view.name !== 'album' && view.name !== 'folders') sub.textContent = summary(model.tracks);
                if (state.list && model.tracks) {
                    const same = model.tracks.length === state.tracks.length && model.tracks.every((track, i) => track === state.tracks[i]);
                    state.tracks = model.tracks;
                    if (same) state.list.refresh(); else state.list.setItems(model.tracks);
                    markCurrent();
                }
            }
            if (model.fill && count && !loading) model.fill(page);
            const hero = page.querySelector('[data-hero]');
            if (hero && model.art) p.cover(hero, model.art);
        }

        page.addEventListener('click', event => {
            const button = event.target.closest('button');
            if (!button || !page.contains(button)) return;
            const action = button.dataset.do;
            const all = shown && (shown.whole || shown.tracks);
            if (button.dataset.folder) p.show({ name: 'folders', key: button.dataset.folder });
            else if (button.dataset.history) p.show({ name: 'history', key: button.dataset.history });
            else if (action === 'play') p.playList(all, 0);
            else if (action === 'shuffle') p.playList(all, -1);
            else if (action === 'import') p.addMusic();
            else if (action === 'back') p.show({ name: PARENT[state.view.name] || 'songs' });
            else if (action === 'menu') { const box = button.getBoundingClientRect(); p.menu(box.left, box.bottom + 6, shown.menu()); }
        });
        page.addEventListener('change', event => {
            if (!event.target.matches('[data-sort]')) return;
            p.prefs.sort = event.target.value;
            p.savePrefs();
            page.scrollTop = 0;
            draw(true);
        });

        return {
            get view() { return state.view; },
            show(view) {
                state.scroll.set(idOf(state.view), page.scrollTop);
                const same = idOf(view) === idOf(state.view) && state.filled && !state.stale;
                state.view = view;
                draw(same);
            },
            refresh() { draw(true); },
            repaint() { if (state.list) state.list.refresh(); },
            markCurrent,
            focusList() { if (state.list) state.list.focus(); },
            close() {
                state.closed = true;
                if (state.list) state.list.close();
                if (state.observer) state.observer.disconnect();
            }
        };
    }

    rootScope.AudioPlayerViews = Object.freeze({ create, songRow, SORTS });
})(window);
