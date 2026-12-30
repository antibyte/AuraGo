// Retro Games: archive.org arcade browser and cabinet player for the desktop.
(function () {
    'use strict';

    const instances = new Map();
    const BASE = '/api/desktop/retro-games';
    const DETAILS_BASE = 'https://archive.org/details/';
    const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
    const POLL_MS = 1500;
    const POLL_RETRY_MS = 5000;
    const DISABLED_POLL_MS = 30000;
    const MAX_STATUS_FAILURES = 5;
    const SEARCH_DELAY_MS = 250;
    const PAGE_SIZE = 60;
    const NOTICE_MS = 6000;
    const NAV_KEYS = { hall: 'nav_hall_of_fame', all: 'nav_all', recent: 'nav_recent', favorites: 'nav_favorites', broken: 'nav_broken' };
    const EMPTY_KEYS = { all: 'empty_results', hall: 'empty_hall', recent: 'empty_recent', favorites: 'empty_favorites', broken: 'empty_broken' };
    // Refusals of a library change that deserve their own message.
    const ERROR_NOTICES = {
        library_full: 'desktop.retro_games_library_full',
        desktop_readonly: 'desktop.retro_games_readonly'
    };
    const TOGGLES = {
        favorite: { path: '/favorites/', apply: setFavoriteState, view: 'favorites' },
        broken: { path: '/broken/', apply: setBrokenState, view: 'broken' }
    };

    function render(host, windowId, context) {
        dispose(windowId);
        const ctx = context || {};
        const v = window.RetroGamesViews;
        const t = (key, params) => (typeof ctx.t === 'function' ? ctx.t(key, params) : key);
        const ui = v.shell(t);
        host.textContent = '';
        host.appendChild(ui.root);
        const st = {
            host, windowId, ctx, t, v, ui,
            sfx: null,
            attract: null,
            controller: new AbortController(),
            disposed: false,
            disabled: false,
            view: 'hall',
            platform: '',
            system: '',
            sort: 'relevance',
            decade: '',
            query: '',
            items: [],
            total: 0,
            listSeq: 0,
            loadingMore: false,
            openSeq: 0,
            librarySeq: 0,
            libraryLoad: null,
            hall: [],
            status: null,
            wasSyncing: false,
            statusFailures: 0,
            systemsKey: '',
            bannerKey: '',
            library: { favorites: [], recent: [], broken: [] },
            favorites: new Set(),
            broken: new Set(),
            pending: new Map(),
            pollTimer: 0,
            searchTimer: 0,
            noticeTimer: 0,
            player: null,
            current: null,
            retryPending: false
        };
        instances.set(windowId, st);
        st.sfx = window.RetroGamesSfx.create();
        // The spotlight machine sits at the top of the scroll area, above the grid.
        st.attract = window.RetroGamesAttract.create({ t, sfx: st.sfx, onPlay: game => playGame(st, game) });
        ui.scroll.insertBefore(st.attract.root, ui.scroll.firstChild);
        ui.root.dataset.view = st.view;
        renderSfxButton(st);
        wire(st);
        // First paint is already the Hall of Fame: active sign, title, skeleton
        // cabinets, no sort and no "broken" item, while library and status load.
        // showView renders the same state again once the library is there.
        st.ui.title.textContent = t('desktop.retro_games_' + NAV_KEYS[st.view]);
        st.ui.sort.hidden = true;
        st.ui.loading.hidden = false;
        renderNavCounts(st);
        const game = typeof ctx.game === 'string' && ID_PATTERN.test(ctx.game) ? ctx.game : '';
        loadLibrary(st).then(() => {
            if (st.disposed) return;
            refreshStatus(st);
            showView(st, 'hall');
            if (game) openGameById(st, game);
        });
    }

    function request(st, path, options) {
        if (typeof st.ctx.api !== 'function') return Promise.reject(new Error('Desktop API unavailable'));
        return st.ctx.api(BASE + path, Object.assign({ signal: st.controller.signal }, options || {}));
    }

    function isAbort(err) {
        return !!err && err.name === 'AbortError';
    }

    function errorCode(err) {
        return (err && err.body && err.body.code) || '';
    }

    function handleError(st, err, key) {
        if (st.disposed || isAbort(err)) return;
        const code = errorCode(err);
        if (code === 'disabled') {
            showDisabled(st);
            return;
        }
        notice(st, ERROR_NOTICES[code] || key || 'desktop.retro_games_load_failed');
    }

    // Every notice is an error or a refusal, so it always comes with the deny buzz.
    function notice(st, key, params) {
        st.sfx.play('deny');
        clearTimeout(st.noticeTimer);
        st.ui.notice.textContent = st.t(key, params);
        st.ui.notice.hidden = false;
        st.noticeTimer = setTimeout(() => {
            if (!st.disposed) st.ui.notice.hidden = true;
        }, NOTICE_MS);
    }

    function showDisabled(st) {
        st.disabled = true;
        st.retryPending = false;
        clearTimeout(st.pollTimer);
        clearTimeout(st.noticeTimer);
        stopPlayer(st);
        st.attract.setGames([]);
        st.attract.setPaused(false);
        st.ui.root.classList.add('is-disabled');
        st.ui.side.setAttribute('inert', '');
        st.ui.head.setAttribute('inert', '');
        st.ui.stage.hidden = true;
        st.ui.browse.hidden = false;
        st.ui.grid.textContent = '';
        st.ui.count.textContent = '';
        st.ui.more.hidden = true;
        st.ui.banner.hidden = true;
        st.ui.notice.hidden = true;
        st.ui.loading.hidden = true;
        st.ui.progressbar.hidden = true;
        st.ui.retry.hidden = true;
        st.ui.indexUpdate.disabled = true;
        st.ui.indexUpdate.removeAttribute('aria-busy');
        st.ui.empty.textContent = st.t('desktop.retro_games_disabled');
        st.ui.empty.hidden = false;
        delete st.ui.empty.dataset.kind;
        setListBusy(st, false);
        pollDisabled(st);
    }

    // While Retro Games is switched off the window keeps one slow, passive
    // status poll (it never starts a sync) so it can come back by itself once
    // the setting is on again. It shares st.pollTimer with the normal status
    // poll, so there is only ever one timer, and dispose clears it.
    function pollDisabled(st) {
        clearTimeout(st.pollTimer);
        if (st.disposed || !st.disabled) return;
        st.pollTimer = setTimeout(() => checkReenabled(st), DISABLED_POLL_MS);
    }

    function checkReenabled(st) {
        if (st.disposed || !st.disabled) return;
        request(st, '/status?passive=1').then(status => {
            if (st.disposed || !st.disabled) return;
            if (status && status.enabled) reenable(st);
            else pollDisabled(st);
        }).catch(err => {
            // Still off (503) or a transient failure: keep waiting quietly.
            if (!st.disposed && !isAbort(err)) pollDisabled(st);
        });
    }

    // Same path as the first open: library, status and the current list.
    function reenable(st) {
        st.disabled = false;
        st.status = null;
        st.wasSyncing = false;
        st.statusFailures = 0;
        st.bannerKey = '';
        st.ui.root.classList.remove('is-disabled');
        st.ui.side.removeAttribute('inert');
        st.ui.head.removeAttribute('inert');
        st.ui.empty.hidden = true;
        st.ui.retry.hidden = true;
        loadLibrary(st).then(() => {
            if (st.disposed || st.disabled) return;
            refreshStatus(st);
            showView(st, st.view);
        });
    }

    function wire(st) {
        const { ui } = st;
        const opts = { signal: st.controller.signal };
        ui.nav.addEventListener('click', event => {
            const item = event.target.closest('.rg-nav-item');
            if (!item) return;
            if (item.dataset.view !== st.view) st.sfx.play('tab');
            showView(st, item.dataset.view);
        }, opts);
        // DesktopSounds announces no settings change, so re-check when the user comes back to the window.
        ui.root.addEventListener('pointerenter', () => renderSfxButton(st), opts);
        ui.root.addEventListener('focusin', () => renderSfxButton(st), opts);
        ui.sfx.addEventListener('click', () => {
            st.sfx.setMuted(!st.sfx.muted());
            renderSfxButton(st);
            if (!st.sfx.muted()) st.sfx.play('coin');
        }, opts);
        ui.platforms.addEventListener('click', event => {
            const chip = event.target.closest('.rg-chip');
            if (!chip) return;
            st.sfx.play('blip');
            st.platform = chip.dataset.platform || '';
            st.system = '';
            renderFilters(st);
            reloadList(st);
        }, opts);
        ui.systems.addEventListener('click', event => {
            const chip = event.target.closest('.rg-chip');
            if (!chip) return;
            st.sfx.play('blip');
            st.system = chip.dataset.system || '';
            st.v.markPressed(ui.systems, 'system', st.system);
            reloadList(st);
        }, opts);
        ui.search.addEventListener('input', () => {
            clearTimeout(st.searchTimer);
            st.searchTimer = setTimeout(() => applySearch(st), SEARCH_DELAY_MS);
        }, opts);
        ui.search.addEventListener('keydown', event => {
            if (event.key === 'Escape') {
                if (!ui.search.value) return;
                event.preventDefault();
                ui.search.value = '';
                clearTimeout(st.searchTimer);
                applySearch(st);
                return;
            }
            if (event.key !== 'Enter') return;
            event.preventDefault();
            clearTimeout(st.searchTimer);
            applySearch(st);
        }, opts);
        ui.sort.addEventListener('change', () => {
            st.sfx.play('blip');
            st.sort = ui.sort.value;
            reloadList(st);
        }, opts);
        ui.decade.addEventListener('change', () => {
            st.sfx.play('blip');
            st.decade = ui.decade.value;
            reloadList(st);
        }, opts);
        ui.more.addEventListener('click', () => loadMore(st), opts);
        ui.retry.addEventListener('click', () => reloadList(st), opts);
        ui.indexUpdate.addEventListener('click', () => startSync(st), opts);
        ui.banner.addEventListener('click', event => {
            if (event.target.closest('[data-action="retry"]')) startSync(st);
        }, opts);
        ui.grid.addEventListener('click', event => {
            const card = event.target.closest('.rg-card');
            if (!card) return;
            const game = findGame(st, card.dataset.id);
            if (!game) return;
            if (event.target.closest('.rg-card-fav')) toggleFavorite(st, game);
            else if (event.target.closest('.rg-card-play')) playGame(st, game);
        }, opts);
        ui.grid.addEventListener('keydown', event => onGridKey(st, event), opts);
        ui.grid.addEventListener('contextmenu', event => onGridContextMenu(st, event), opts);
    }

    function applySearch(st) {
        const query = st.ui.search.value.trim();
        if (query === st.query && st.view === 'all') return;
        st.query = query;
        if (query && st.view !== 'all') {
            showView(st, 'all');
            return;
        }
        reloadList(st);
    }

    function showView(st, view) {
        st.view = NAV_KEYS[view] ? view : 'hall';
        // The view colour (neon of the nav sign, section title, tube line) hangs on the root.
        st.ui.root.dataset.view = st.view;
        st.ui.title.textContent = st.t('desktop.retro_games_' + NAV_KEYS[st.view]);
        st.ui.sort.hidden = st.view !== 'all';
        renderSfxButton(st);
        renderNavCounts(st);
        reloadList(st);
    }

    // The toggle names what a click does and only exists while the desktop sounds are on:
    // with them off there is nothing for it to switch.
    function renderSfxButton(st) {
        const button = st.ui.sfx;
        const hidden = !st.sfx.available();
        if (button.hidden !== hidden) button.hidden = hidden;
        const muted = st.sfx.muted();
        const label = st.t(muted ? 'desktop.retro_games_sfx_on' : 'desktop.retro_games_sfx_off');
        if (button.getAttribute('aria-label') !== label) button.setAttribute('aria-label', label);
        if (button.title !== label) button.title = label;
        if (button.classList.contains('is-off') !== muted) button.classList.toggle('is-off', muted);
    }

    // The sign shows the size of the index as an LED counter, six digits wide.
    function renderReadout(st) {
        const total = st.status ? Number(st.status.total_games) || 0 : 0;
        const readout = st.ui.readout;
        if (total > 0) readout.textContent = st.t(total === 1 ? 'desktop.retro_games_results_count_one' : 'desktop.retro_games_results_count', { count: String(total).padStart(6, '0') });
        else readout.textContent = '';
        readout.hidden = total <= 0;
    }

    function renderNavCounts(st) {
        const counts = { favorites: st.library.favorites.length, recent: st.library.recent.length, broken: st.library.broken.length };
        for (const item of st.ui.nav.querySelectorAll('.rg-nav-item')) {
            const view = item.dataset.view;
            const n = counts[view] || 0;
            item.querySelector('.rg-nav-count').textContent = n ? st.v.formatNumber(n) : '';
            if (view === 'broken') item.hidden = !n && st.view !== 'broken';
            if (view === st.view) item.setAttribute('aria-current', 'page');
            else item.removeAttribute('aria-current');
        }
    }

    function renderFilters(st) {
        const { ui, v } = st;
        v.markPressed(ui.platforms, 'platform', st.platform);
        const systems = (st.status && st.status.systems) || [];
        const showSystems = st.platform === 'console' && systems.length > 0;
        ui.systems.hidden = !showSystems;
        if (!showSystems) return;
        // Status polls repeat every 1.5 s while syncing: rebuild the chips
        // only when the list itself changed, otherwise keyboard focus is lost.
        const key = JSON.stringify(systems.map(entry => [entry.name, entry.count]));
        if (key !== st.systemsKey) {
            st.systemsKey = key;
            v.systemChips(st.t, ui.systems, systems, st.system);
        } else {
            v.markPressed(ui.systems, 'system', st.system);
        }
    }

    function filterLocal(st, games) {
        const decade = Number(st.decade) || 0;
        return games.filter(game => (!st.platform || game.platform === st.platform)
            && (!st.system || game.system === st.system)
            && (!decade || (game.year >= decade && game.year <= decade + 9)));
    }

    function setListBusy(st, busy) {
        st.ui.root.classList.toggle('is-loading', busy);
        st.ui.grid.setAttribute('aria-busy', busy ? 'true' : 'false');
        st.ui.progressbar.hidden = !busy;
        if (!busy) st.ui.loading.hidden = true;
    }

    // The message of an empty All view before the index exists is the index
    // state, not "no search results".
    function emptyText(st) {
        if (st.view === 'all' && !st.query && !st.platform && !st.system && !st.decade
            && st.status && !st.status.total_games) {
            return st.t(st.status.syncing ? 'desktop.retro_games_index_updating' : 'desktop.retro_games_index_empty');
        }
        return st.t('desktop.retro_games_' + EMPTY_KEYS[st.view]);
    }

    function reloadList(st) {
        if (st.disabled) return;
        const seq = ++st.listSeq;
        const hadItems = st.items.length > 0;
        // In the hall the monitor keeps its games until the new list arrives (showItems/listFailed settle it).
        if (st.view !== 'hall') st.attract.setGames([]);
        st.retryPending = st.ui.retry === document.activeElement;
        st.items = [];
        st.total = 0;
        st.loadingMore = false;
        st.ui.more.hidden = true;
        st.ui.more.disabled = false;
        st.ui.more.removeAttribute('aria-busy');
        st.ui.retry.hidden = true;
        st.ui.empty.hidden = true;
        st.ui.loading.hidden = hadItems;
        if (!hadItems) st.ui.grid.textContent = '';
        setListBusy(st, true);
        if (!hadItems) st.ui.progressbar.hidden = true;
        if (st.view === 'all') {
            fetchSearch(st, seq, 0);
            return;
        }
        if (st.view === 'hall') {
            const qs = st.platform ? '?platform=' + encodeURIComponent(st.platform) : '';
            request(st, '/hall-of-fame' + qs).then(body => {
                if (st.disposed || st.disabled || seq !== st.listSeq) return;
                st.hall = body.games || [];
                showItems(st, filterLocal(st, st.hall), false);
            }).catch(err => {
                if (seq === st.listSeq) listFailed(st, err, false);
            });
            return;
        }
        showItems(st, filterLocal(st, st.library[st.view] || []), false);
    }

    function listFailed(st, err, append) {
        if (st.disposed || isAbort(err)) return;
        if (errorCode(err) === 'disabled') {
            showDisabled(st);
            return;
        }
        notice(st, 'desktop.retro_games_load_failed');
        setListBusy(st, false);
        if (append) return;
        st.attract.setGames([]);
        st.items = [];
        st.total = 0;
        st.ui.grid.textContent = '';
        st.ui.count.textContent = '';
        st.ui.more.hidden = true;
        st.ui.empty.textContent = st.t('desktop.retro_games_load_failed');
        st.ui.empty.hidden = false;
        st.ui.empty.dataset.kind = 'failed';
        st.ui.retry.hidden = false;
        if (st.retryPending) {
            st.retryPending = false;
            st.ui.retry.focus();
        }
    }

    function fetchSearch(st, seq, offset) {
        const params = new URLSearchParams();
        if (st.query) params.set('q', st.query);
        if (st.platform) params.set('platform', st.platform);
        if (st.system) params.set('system', st.system);
        if (st.decade) params.set('decade', st.decade);
        params.set('sort', st.sort);
        params.set('offset', String(offset));
        params.set('limit', String(PAGE_SIZE));
        return request(st, '/search?' + params.toString()).then(body => {
            if (st.disposed || st.disabled || seq !== st.listSeq) return;
            st.total = Number(body.total) || 0;
            showItems(st, body.games || [], offset > 0);
        }).catch(err => {
            if (seq === st.listSeq) listFailed(st, err, offset > 0);
        });
    }

    function loadMore(st) {
        if (st.disposed || st.loadingMore || st.view !== 'all' || st.items.length >= st.total) return;
        const seq = st.listSeq;
        st.loadingMore = true;
        st.ui.more.disabled = true;
        st.ui.more.setAttribute('aria-busy', 'true');
        fetchSearch(st, seq, st.items.length).finally(() => {
            if (st.disposed || seq !== st.listSeq) return;
            st.loadingMore = false;
            st.ui.more.disabled = false;
            st.ui.more.removeAttribute('aria-busy');
        });
    }

    function showItems(st, games, append) {
        const { ui, t, v } = st;
        const restoreRetryFocus = !append && st.retryPending;
        st.retryPending = false;
        if (!append) {
            ui.grid.textContent = '';
            st.items = [];
        }
        const fragment = document.createDocumentFragment();
        for (const game of games) {
            if (!game || !ID_PATTERN.test(game.identifier || '')) continue;
            st.items.push(game);
            fragment.appendChild(v.card(t, game, {
                favorite: st.favorites.has(game.identifier),
                broken: st.broken.has(game.identifier),
                unavailable: game.available === false
            }));
        }
        ui.grid.appendChild(fragment);
        // Only the Hall of Fame has a spotlight; an empty list hides it again.
        if (!append) st.attract.setGames(st.view === 'hall' ? st.items.slice() : []);
        setListBusy(st, false);
        ui.retry.hidden = true;
        const total = st.view === 'all' ? st.total : st.items.length;
        ui.count.textContent = t(total === 1 ? 'desktop.retro_games_results_count_one' : 'desktop.retro_games_results_count', { count: v.formatNumber(total) });
        ui.more.hidden = !(st.view === 'all' && st.items.length < st.total);
        ui.empty.hidden = st.items.length > 0;
        if (!st.items.length) {
            ui.empty.dataset.kind = 'items';
            ui.empty.textContent = emptyText(st);
        } else {
            delete ui.empty.dataset.kind;
        }
        if (restoreRetryFocus) {
            const first = ui.grid.querySelector('.rg-card-play');
            (first || ui.search).focus();
        }
    }

    function findGame(st, id) {
        for (const list of [st.items, st.hall, st.library.favorites, st.library.recent, st.library.broken]) {
            const hit = list.find(game => game.identifier === id);
            if (hit) return hit;
        }
        return null;
    }

    // Resolves once the newest library response has been applied. A response
    // that is already stale hands back the newer load so callers that refresh
    // a list afterwards never read an outdated library.
    function loadLibrary(st) {
        const seq = ++st.librarySeq;
        const load = request(st, '/library').then(lib => {
            if (st.disposed) return;
            if (seq !== st.librarySeq) return st.libraryLoad;
            st.library = { favorites: lib.favorites || [], recent: lib.recent || [], broken: lib.broken || [] };
            st.favorites = new Set(st.library.favorites.map(entry => entry.identifier));
            st.broken = new Set(st.library.broken.map(entry => entry.identifier));
            // Toggles still in flight keep their optimistic state.
            for (const entry of st.pending.values()) {
                const set = entry.kind === 'favorite' ? st.favorites : st.broken;
                if (entry.want) set.add(entry.id);
                else set.delete(entry.id);
            }
            renderNavCounts(st);
            syncButtons(st);
        }).catch(err => handleError(st, err));
        st.libraryLoad = load;
        return load;
    }

    function syncButtons(st) {
        for (const card of st.ui.grid.querySelectorAll('.rg-card')) {
            const id = card.dataset.id;
            st.v.setFavoriteButton(st.t, card.querySelector('.rg-card-fav'), st.favorites.has(id));
            card.classList.toggle('is-broken', st.broken.has(id));
        }
        if (st.player && st.current) {
            st.player.setFavorite(st.favorites.has(st.current.identifier));
            st.player.setBroken(st.broken.has(st.current.identifier));
        }
    }

    function refreshStatus(st) {
        // Never touch the timer while disabled: it then belongs to pollDisabled.
        if (st.disposed || st.disabled) return;
        clearTimeout(st.pollTimer);
        request(st, '/status').then(status => {
            if (st.disposed || st.disabled) return;
            if (!status.enabled) {
                showDisabled(st);
                return;
            }
            st.statusFailures = 0;
            const finished = st.wasSyncing && !status.syncing;
            st.status = status;
            st.wasSyncing = !!status.syncing;
            renderStatus(st);
            if (finished && st.view === 'all') reloadList(st);
            if (status.syncing) st.pollTimer = setTimeout(() => refreshStatus(st), POLL_MS);
        }).catch(err => statusFailed(st, err));
    }

    // A sync keeps running on the server when one poll fails, so retry a few
    // times before giving up. Outside a sync a failed poll just reports once.
    function statusFailed(st, err) {
        if (st.disposed || isAbort(err)) return;
        if (errorCode(err) === 'disabled') {
            showDisabled(st);
            return;
        }
        if (st.disabled) return;
        st.statusFailures += 1;
        if (st.wasSyncing && st.statusFailures < MAX_STATUS_FAILURES) {
            st.pollTimer = setTimeout(() => refreshStatus(st), POLL_RETRY_MS);
            return;
        }
        st.statusFailures = 0;
        st.ui.indexUpdate.disabled = false;
        st.ui.indexUpdate.removeAttribute('aria-busy');
        notice(st, 'desktop.retro_games_load_failed');
    }

    function renderStatus(st) {
        const { ui, t, v, status } = st;
        const platforms = status.platforms || [];
        const counts = {};
        let latest = 0;
        for (const p of platforms) {
            counts[p.key] = p.count || 0;
            if ((p.last_success_at || 0) > latest) latest = p.last_success_at;
        }
        for (const chip of ui.platforms.querySelectorAll('.rg-chip')) {
            const key = chip.dataset.platform;
            const n = key ? counts[key] : status.total_games;
            chip.querySelector('.rg-chip-count').textContent = n ? v.formatNumber(n) : '';
        }
        if (status.total_games > 0) {
            ui.indexText.textContent = t(Number(status.total_games) === 1 ? 'desktop.retro_games_index_status_one' : 'desktop.retro_games_index_status', { count: v.formatNumber(status.total_games), date: v.formatDate(latest) });
        } else {
            ui.indexText.textContent = status.syncing ? t('desktop.retro_games_index_updating') : t('desktop.retro_games_index_empty');
        }
        renderReadout(st);
        ui.indexUpdate.disabled = !!status.syncing;
        if (status.syncing) ui.indexUpdate.setAttribute('aria-busy', 'true');
        else ui.indexUpdate.removeAttribute('aria-busy');
        if (ui.empty.dataset.kind === 'items' && !ui.empty.hidden && !st.items.length) {
            ui.empty.textContent = emptyText(st);
        }
        renderFilters(st);
        renderBanner(st, platforms, latest);
    }

    // Describes the banner as plain data so renderBanner can skip the DOM
    // update when a poll brings nothing new.
    function bannerModel(st, platforms, latest) {
        const { t, v, status } = st;
        if (status.syncing && !status.total_games) {
            const index = platforms.findIndex(p => p.state === 'running');
            const progress = index >= 0
                ? t('desktop.retro_games_sync_progress', { platform: v.platformLabel(t, platforms[index].key), done: index + 1, total: platforms.length })
                : t('desktop.retro_games_index_updating');
            return {
                kind: 'sync',
                parts: [
                    { tag: 'strong', text: t('desktop.retro_games_sync_first_title') },
                    { tag: 'span', text: t('desktop.retro_games_sync_first_body') },
                    { tag: 'span', className: 'rg-progress', text: progress }
                ]
            };
        }
        if (status.syncing) {
            return { kind: 'info', parts: [{ tag: 'span', text: t('desktop.retro_games_index_updating') }] };
        }
        const failed = platforms.some(p => p.state === 'failed') || (!status.total_games && platforms.some(p => p.last_error));
        if (failed) {
            return {
                kind: 'error',
                parts: [
                    { tag: 'span', text: latest ? t('desktop.retro_games_sync_failed', { date: v.formatDate(latest) }) : t('desktop.retro_games_sync_failed_never') },
                    { tag: 'button', className: 'rg-banner-action', retry: true, text: t('desktop.retro_games_retry') }
                ]
            };
        }
        return null;
    }

    function renderBanner(st, platforms, latest) {
        const { ui, v } = st;
        const model = bannerModel(st, platforms, latest);
        const key = JSON.stringify(model);
        if (key === st.bannerKey) return;
        st.bannerKey = key;
        ui.banner.textContent = '';
        if (!model) {
            ui.banner.hidden = true;
            return;
        }
        ui.banner.dataset.kind = model.kind;
        for (const part of model.parts) {
            const attrs = { className: part.className, text: part.text };
            if (part.retry) {
                attrs.type = 'button';
                attrs['data-action'] = 'retry';
            }
            ui.banner.appendChild(v.el(part.tag, attrs));
        }
        ui.banner.hidden = false;
    }

    function startSync(st) {
        if (st.disposed || st.disabled) return;
        st.ui.indexUpdate.disabled = true;
        st.ui.indexUpdate.setAttribute('aria-busy', 'true');
        request(st, '/sync', { method: 'POST' }).then(() => refreshStatus(st)).catch(err => {
            if (!st.disposed) {
                st.ui.indexUpdate.disabled = false;
                st.ui.indexUpdate.removeAttribute('aria-busy');
            }
            if (errorCode(err) === 'sync_running') {
                refreshStatus(st);
                return;
            }
            handleError(st, err, 'desktop.retro_games_action_failed');
        });
    }

    function openExternal(id) {
        window.open(DETAILS_BASE + encodeURIComponent(id), '_blank', 'noopener,noreferrer');
    }

    function playGame(st, game) {
        if (st.disposed || !game || !ID_PATTERN.test(game.identifier || '') || !window.RetroGamesPlayer || st.disabled) return;
        st.openSeq += 1;
        stopPlayer(st);
        st.sfx.play('coin');
        st.attract.setPaused(true);
        st.current = game;
        st.ui.browse.hidden = true;
        st.ui.stage.hidden = false;
        st.player = window.RetroGamesPlayer.mount(st.ui.stage, game, {
            t: st.t,
            sfx: st.sfx,
            favorite: st.favorites.has(game.identifier),
            broken: st.broken.has(game.identifier),
            onBack: () => backToArcade(st),
            onFavorite: () => toggleFavorite(st, game),
            onBroken: () => toggleBroken(st, game),
            onMarkBroken: () => markBroken(st, game),
            onExternal: () => openExternal(game.identifier)
        });
        request(st, '/plays/' + encodeURIComponent(game.identifier), { method: 'POST' })
            .then(() => loadLibrary(st))
            .catch(err => {
                // A read-only desktop does not record plays; the game still runs
                // and that is no reason to interrupt it with a notice.
                if (errorCode(err) === 'desktop_readonly') return;
                handleError(st, err, 'desktop.retro_games_action_failed');
            });
    }

    function stopPlayer(st) {
        if (!st.player) return;
        st.player.destroy();
        st.player = null;
        st.current = null;
    }

    function backToArcade(st) {
        if (st.disposed) return;
        st.openSeq += 1;
        const id = st.current && st.current.identifier;
        stopPlayer(st);
        st.sfx.play('back');
        st.attract.setPaused(false);
        st.ui.stage.hidden = true;
        st.ui.browse.hidden = false;
        renderSfxButton(st);
        // Library views change while playing; a direct start can also leave the grid empty.
        if (st.view === 'recent' || st.view === 'favorites' || st.view === 'broken' || !st.items.length) reloadList(st);
        const card = id ? Array.from(st.ui.grid.querySelectorAll('.rg-card')).find(node => node.dataset.id === id) : null;
        const target = card ? card.querySelector('.rg-card-play') : st.ui.search;
        if (target) target.focus();
    }

    function openGameById(st, id) {
        if (st.disposed || !ID_PATTERN.test(id)) return;
        // A newer play, open or Back invalidates this lookup while it is in flight.
        const token = ++st.openSeq;
        const known = findGame(st, id);
        if (known) {
            playGame(st, known);
            return;
        }
        request(st, '/games/' + encodeURIComponent(id)).then(body => {
            if (st.disposed || token !== st.openSeq) return;
            if (body && body.game) playGame(st, body.game);
        }).catch(err => {
            if (st.disposed || isAbort(err) || token !== st.openSeq) return;
            if (!st.player) {
                st.attract.setPaused(false);
                st.ui.stage.hidden = true;
                st.ui.browse.hidden = false;
                if (!st.items.length) showView(st, st.view);
            }
            const code = errorCode(err);
            if (code === 'game_not_found' || code === 'invalid_identifier') notice(st, 'desktop.retro_games_unknown_game');
            else handleError(st, err);
        });
    }

    function setFavoriteState(st, id, on) {
        if (on) st.favorites.add(id);
        else st.favorites.delete(id);
        syncButtons(st);
    }

    function setBrokenState(st, id, on) {
        if (on) st.broken.add(id);
        else st.broken.delete(id);
        syncButtons(st);
    }

    // The UI flips immediately; the request runs per game and kind, one at a
    // time. Clicks that arrive while a request is in flight only record the
    // latest wanted state, which is sent afterwards if it still differs from
    // what the server confirmed.
    function toggle(st, kind, game) {
        if (st.disposed || !game) return;
        const cfg = TOGGLES[kind];
        const id = game.identifier;
        const key = kind + ':' + id;
        const want = !(kind === 'favorite' ? st.favorites : st.broken).has(id);
        cfg.apply(st, id, want);
        const running = st.pending.get(key);
        if (running) {
            running.want = want;
            return;
        }
        const entry = { kind, id, key, want, sent: want, confirmed: !want };
        st.pending.set(key, entry);
        sendToggle(st, entry);
    }

    function sendToggle(st, entry) {
        const cfg = TOGGLES[entry.kind];
        entry.sent = entry.want;
        request(st, cfg.path + encodeURIComponent(entry.id), { method: entry.sent ? 'PUT' : 'DELETE' }).then(() => {
            if (st.disposed) return undefined;
            entry.confirmed = entry.sent;
            if (entry.want !== entry.confirmed) {
                sendToggle(st, entry);
                return undefined;
            }
            st.pending.delete(entry.key);
            return refreshAfterToggle(st, cfg);
        }).catch(err => {
            if (st.disposed || isAbort(err)) return;
            st.pending.delete(entry.key);
            cfg.apply(st, entry.id, entry.confirmed);
            handleError(st, err, 'desktop.retro_games_action_failed');
            // Show what the server really holds (a refused change may mean the
            // list differs from what this window believed).
            if (!st.disabled) refreshAfterToggle(st, cfg);
        });
    }

    function refreshAfterToggle(st, cfg) {
        return loadLibrary(st).then(() => {
            if (!st.disposed && st.view === cfg.view && !st.player) reloadList(st);
        });
    }

    function toggleFavorite(st, game) {
        if (!st.disposed && game) st.sfx.play(st.favorites.has(game.identifier) ? 'fav_off' : 'fav_on');
        toggle(st, 'favorite', game);
    }

    function toggleBroken(st, game) {
        toggle(st, 'broken', game);
    }

    function markBroken(st, game) {
        if (!st.disposed && !st.broken.has(game.identifier)) toggle(st, 'broken', game);
    }

    function onGridKey(st, event) {
        const buttons = Array.from(st.ui.grid.querySelectorAll('.rg-card-play'));
        const index = buttons.indexOf(document.activeElement);
        if (index < 0) return;
        if (event.key === 'f' || event.key === 'F') {
            if (event.ctrlKey || event.metaKey || event.altKey) return;
            event.preventDefault();
            const game = findGame(st, buttons[index].closest('.rg-card').dataset.id);
            if (game) toggleFavorite(st, game);
            return;
        }
        let next = null;
        if (event.key === 'Home') next = buttons[0];
        else if (event.key === 'End') next = buttons[buttons.length - 1];
        else {
            const columns = Math.max(1, getComputedStyle(st.ui.grid).gridTemplateColumns.split(' ').filter(Boolean).length);
            const delta = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns }[event.key];
            if (!delta) return;
            next = buttons[Math.min(buttons.length - 1, Math.max(0, index + delta))];
        }
        if (!next || next === document.activeElement) return;
        event.preventDefault();
        next.focus();
        next.closest('.rg-card').scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }

    function onGridContextMenu(st, event) {
        const card = event.target.closest('.rg-card');
        if (!card || typeof st.ctx.showContextMenu !== 'function') return;
        const game = findGame(st, card.dataset.id);
        if (!game) return;
        event.preventDefault();
        const t = st.t;
        const id = game.identifier;
        st.ctx.showContextMenu(event.clientX, event.clientY, [
            { id: 'play', label: t('desktop.retro_games_play'), action: () => playGame(st, game) },
            { id: 'favorite', label: st.favorites.has(id) ? t('desktop.retro_games_favorite_remove') : t('desktop.retro_games_favorite_add'), action: () => toggleFavorite(st, game) },
            { id: 'broken', label: st.broken.has(id) ? t('desktop.retro_games_unmark_broken') : t('desktop.retro_games_mark_broken'), action: () => toggleBroken(st, game) },
            { type: 'separator' },
            { id: 'archive', label: t('desktop.retro_games_open_archive'), action: () => openExternal(id) }
        ]);
    }

    function open(windowId, context) {
        const st = instances.get(windowId);
        if (!st || st.disposed || !context || typeof context.game !== 'string' || !ID_PATTERN.test(context.game)) return;
        openGameById(st, context.game);
    }

    function dispose(windowId) {
        const st = instances.get(windowId);
        if (!st) return;
        st.disposed = true;
        clearTimeout(st.pollTimer);
        clearTimeout(st.searchTimer);
        clearTimeout(st.noticeTimer);
        st.controller.abort();
        stopPlayer(st);
        st.attract.dispose();
        st.sfx.dispose();
        instances.delete(windowId);
    }

    window.RetroGamesApp = { render, dispose, open };
})();
