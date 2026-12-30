(function (rootScope) {
    'use strict';

    // The music collection: finds the songs, reads their tags in the background,
    // groups them and keeps what the player learned about them. Tags, small
    // covers and waveforms are cached in the browser; playlists are ordinary
    // M3U8 files in the workspace, so any other player can use them.

    const ROOT = 'Music';
    const PLAYLIST_FOLDER = 'Music/Playlists';
    const FAVOURITES = 'Favorites';
    const PAGE = 1000;
    const MAX_FILES = 20000;
    const READERS = 4;
    const DB_NAME = 'aurago-audio-player';
    const DB_VERSION = 1;
    const STORES = ['tags', 'covers', 'analysis', 'stats'];
    const TAG_FORMAT = 2;
    const ANALYSIS_FORMAT = 2;
    const THUMB = 256;
    const DECODE_RATE = 22050;
    const DECODE_SECONDS = 900;
    const DECODE_BYTES = 90 * 1024 * 1024;
    const FOLDER_COVER = /^(cover|folder|front|album|albumart.*)\.(jpe?g|png|webp)$/i;
    const WORKER = '/js/desktop/apps/audio-player-analysis-worker.js';

    // ---- playlists as text ------------------------------------------------------

    function relativePath(fromFolder, path) {
        const from = fromFolder.split('/').filter(Boolean);
        const to = path.split('/').filter(Boolean);
        while (from.length && to.length && from[0] === to[0]) { from.shift(); to.shift(); }
        return from.map(() => '..').concat(to).join('/');
    }

    function resolvePath(fromFolder, entry) {
        if (/^[a-z][a-z0-9+.-]*:/i.test(entry)) return '';
        const parts = entry.startsWith('/') ? [] : fromFolder.split('/').filter(Boolean);
        entry.replace(/\\/g, '/').split('/').forEach(part => {
            if (part === '..') parts.pop();
            else if (part && part !== '.') parts.push(part);
        });
        return parts.join('/');
    }

    function writeM3U(name, tracks) {
        const lines = ['#EXTM3U', '#PLAYLIST:' + name];
        tracks.forEach(track => {
            const label = [track.artist, track.title || track.name].filter(Boolean).join(' - ').replace(/[\r\n]+/g, ' ');
            lines.push(`#EXTINF:${Math.round(track.duration) || -1},${label}`, relativePath(PLAYLIST_FOLDER, track.path));
        });
        return lines.join('\n') + '\n';
    }

    function readM3U(text, folder) {
        const paths = [];
        String(text || '').split(/\r?\n/).forEach(raw => {
            const entry = raw.trim();
            if (!entry || entry.startsWith('#')) return;
            const path = resolvePath(folder, entry);
            if (path) paths.push(path);
        });
        return paths;
    }

    // ---- browser storage ----------------------------------------------------------

    function openStore() {
        let opening = null;
        const open = () => {
            if (!opening) {
                opening = new Promise(resolve => {
                    try {
                        const request = rootScope.indexedDB.open(DB_NAME, DB_VERSION);
                        request.onupgradeneeded = () => STORES.forEach(name => {
                            if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name);
                        });
                        request.onsuccess = () => resolve(request.result);
                        request.onerror = request.onblocked = () => resolve(null);
                    } catch (_) { resolve(null); }
                });
            }
            return opening;
        };
        const run = async (store, mode, work) => {
            const db = await open();
            if (!db) return undefined;
            return new Promise(resolve => {
                try {
                    const transaction = db.transaction(store, mode);
                    const request = work(transaction.objectStore(store));
                    transaction.oncomplete = () => resolve(request && request.result);
                    transaction.onerror = transaction.onabort = () => resolve(undefined);
                } catch (_) { resolve(undefined); }
            });
        };
        return {
            get: (store, key) => run(store, 'readonly', s => s.get(key)),
            put: (store, key, value) => run(store, 'readwrite', s => s.put(value, key)),
            async all(store) {
                const db = await open();
                if (!db) return new Map();
                return new Promise(resolve => {
                    const out = new Map();
                    try {
                        const request = db.transaction(store, 'readonly').objectStore(store).openCursor();
                        request.onsuccess = () => {
                            const cursor = request.result;
                            if (!cursor) return resolve(out);
                            out.set(cursor.key, cursor.value);
                            cursor.continue();
                        };
                        request.onerror = () => resolve(out);
                    } catch (_) { resolve(out); }
                });
            },
            close() { if (opening) opening.then(db => { if (db) db.close(); }); }
        };
    }

    // ---- library --------------------------------------------------------------------

    // options: { api, mediaURL(file), onChange(kind, detail) }
    function create(options) {
        const kit = rootScope.AudioPlayerKit;
        const tagsApi = rootScope.AudioPlayerTags;
        const { api, mediaURL } = options;
        const notify = (kind, detail) => { if (!state.closed) options.onChange(kind, detail); };
        const store = openStore();
        const abort = new AbortController();
        const state = {
            tracks: [], byPath: new Map(), images: new Map(), lyrics: new Map(), playlists: [], favourites: new Set(),
            stats: new Map(), scanned: false, scanning: null, truncated: false, waiting: [], active: 0, pending: 0, closed: false, cached: null
        };
        const covers = new Map(); // cover key -> { url, palette } | Promise
        const art = new Map();

        function trackFrom(file) {
            const known = state.byPath.get(file.path);
            const signature = [file.size || 0, file.modified || ''].join('|');
            if (known && known.signature === signature) return known;
            const parts = kit.nameParts(file.name);
            const folder = kit.folderOf(file.path);
            const track = known || { path: file.path };
            Object.assign(track, {
                name: file.name, folder, url: mediaURL(file) || '', size: file.size || 0, modified: file.modified || '', signature,
                title: parts.title, artist: '', albumArtist: '', album: '', genre: '', year: '', track: parts.track, disc: 0, duration: 0,
                info: {}, gain: null, cover: '', tagged: false, analysis: null
            });
            state.byPath.set(track.path, track);
            return track;
        }

        function applyTags(track, record) {
            const tags = record.tags || {};
            ['title', 'artist', 'albumArtist', 'album', 'genre', 'year', 'track', 'disc'].forEach(field => { if (tags[field]) track[field] = tags[field]; });
            track.info = record.info || {};
            track.gain = Number.isFinite(record.gain) ? record.gain : null;
            track.duration = track.duration || track.info.duration || 0;
            track.cover = record.cover || '';
            track.tagged = true;
        }

        async function listFiles(folder, recursive) {
            const out = [];
            for (let offset = 0; offset < MAX_FILES; offset += PAGE) {
                const params = new URLSearchParams({ path: folder, limit: String(PAGE), offset: String(offset) });
                if (recursive) params.set('recursive', 'true');
                const body = await api('/api/desktop/files?' + params.toString(), { signal: abort.signal });
                const files = (body && body.files) || [];
                out.push(...files);
                if (!body || !body.has_more || !files.length) return out;
            }
            state.truncated = true;
            return out;
        }

        // Turns a listing into songs and remembers covers, lyrics and playlists
        // that lie next to them.
        function take(files) {
            const found = [];
            files.forEach(file => {
                if (!file || file.type !== 'file') return;
                const folder = kit.folderOf(file.path);
                const type = kit.extensionOf(file.name);
                if (kit.isAudioName(file.name)) {
                    const track = trackFrom(file);
                    if (track.url) found.push(track);
                } else if (FOLDER_COVER.test(file.name)) {
                    if (!state.images.has(folder) || /^cover/i.test(file.name)) state.images.set(folder, file);
                } else if (type === 'lrc') state.lyrics.set(kit.stripExtension(file.path).toLowerCase(), file);
            });
            return found;
        }

        async function listFolder(folder) {
            const files = await listFiles(folder, false);
            return take(files).sort(byFolder);
        }

        function byFolder(a, b) {
            return a.folder.localeCompare(b.folder, undefined, { numeric: true, sensitivity: 'base' })
                || (a.disc || 0) - (b.disc || 0) || (a.track || 0) - (b.track || 0)
                || a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
        }

        async function scan({ afterImport = false } = {}) {
            // A listing already in flight can predate the files that just arrived.
            if (afterImport && state.scanning) await state.scanning;
            if (state.closed) return;
            if (state.scanning) return state.scanning;
            state.scanning = (async () => {
                let files = [];
                let failed = false;
                try {
                    files = await listFiles(ROOT, true);
                } catch (_) { failed = !state.closed; }
                if (state.closed) return;
                state.images.clear();
                state.lyrics.clear();
                state.tracks = take(files).sort(byFolder);
                const alive = new Set(state.tracks.map(track => track.path));
                state.byPath.forEach((track, path) => { if (!alive.has(path) && path.startsWith(ROOT + '/')) state.byPath.delete(path); });
                state.playlists = files.filter(file => file && file.type === 'file' && /\.m3u8?$/i.test(file.name))
                    .map(file => ({ path: file.path, name: kit.stripExtension(file.name), paths: null }))
                    .sort((a, b) => a.name.localeCompare(b.name));
                state.scanned = true;
                state.failed = failed;
                notify('tracks');
                await Promise.all([loadStats(), loadPlaylists()]);
                await readAll(state.tracks);
            })().finally(() => { state.scanning = null; });
            return state.scanning;
        }

        // ---- tags in the background

        async function cachedTags() {
            if (!state.cached) state.cached = store.all('tags');
            return state.cached;
        }

        async function readAll(tracks) {
            const cache = await cachedTags();
            let changed = false;
            tracks.forEach(track => {
                if (track.tagged) return;
                const record = cache.get(track.path);
                if (record && record.format === TAG_FORMAT && record.signature === track.signature) { applyTags(track, record); changed = true; }
                else if (!track.queued) { track.queued = true; state.waiting.push(track); }
            });
            state.pending = state.waiting.length + state.active;
            if (changed) notify('tags');
            pump();
        }

        let announce = 0;
        function pump() {
            while (!state.closed && state.active < READERS && state.waiting.length) {
                const track = state.waiting.shift();
                state.active += 1;
                readTrack(track).finally(() => {
                    track.queued = false;
                    state.active -= 1;
                    state.pending = state.waiting.length + state.active;
                    // Lists follow in calm steps instead of once per song.
                    if (!announce) announce = setTimeout(() => { announce = 0; notify('tags'); }, state.pending ? 700 : 60);
                    pump();
                });
            }
        }

        // Songs of one folder usually share one picture, so only the first song
        // of an album is asked for it.
        const folderCovers = new Map();
        async function readTrack(track) {
            if (track.tagged) return track;
            const signature = track.signature;
            const folderImage = state.images.get(track.folder);
            const firstOfFolder = !folderImage && !folderCovers.has(track.folder);
            let settle = null;
            if (firstOfFolder) folderCovers.set(track.folder, new Promise(resolve => { settle = resolve; }));
            const result = await tagsApi.read(track.url, { signal: abort.signal, picture: firstOfFolder, lyrics: false });
            let cover = '';
            let album = '';
            try {
                if (state.closed) return track;
                // Unreadable: the file name stays the title.
                if (!result) { track.tagged = true; return track; }
                album = result.tags.album || '';
                if (firstOfFolder && result.picture) cover = await storeCover(result.picture);
                else if (!firstOfFolder && !folderImage) {
                    const shared = await folderCovers.get(track.folder);
                    if (shared && shared.album === album && (album || shared.cover)) cover = shared.cover;
                    else {
                        const own = await tagsApi.read(track.url, { signal: abort.signal, picture: true, lyrics: false });
                        if (own && own.picture) cover = await storeCover(own.picture);
                    }
                }
            } finally {
                if (settle) settle({ album, cover });
            }
            if (track.signature !== signature) return track;
            const record = { format: TAG_FORMAT, signature, tags: result.tags, info: result.info, gain: result.gain, cover };
            applyTags(track, record);
            store.put('tags', track.path, record);
            return track;
        }

        // Tags of one song right now, ahead of the queue.
        async function prepare(track) {
            if (track.tagged) return track;
            const cache = await cachedTags();
            const record = cache.get(track.path);
            if (record && record.format === TAG_FORMAT && record.signature === track.signature) applyTags(track, record);
            else await readTrack(track);
            return track;
        }

        // ---- covers

        async function shrink(blob, size) {
            const bitmap = await createImageBitmap(blob);
            const side = Math.min(bitmap.width, bitmap.height);
            const edge = Math.min(size, side);
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = edge;
            const ctx = canvas.getContext('2d');
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, edge, edge);
            bitmap.close();
            const palette = kit.paletteOf(canvas);
            const small = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.86));
            return { blob: small, palette };
        }

        async function storeCover(picture) {
            const bytes = picture.bytes;
            let h = 2166136261;
            const step = Math.max(1, Math.floor(bytes.length / 4096));
            for (let i = 0; i < bytes.length; i += step) h = Math.imul(h ^ bytes[i], 16777619);
            const key = bytes.length.toString(36) + '-' + (h >>> 0).toString(36);
            if (covers.has(key)) return key;
            try {
                const known = await store.get('covers', key);
                const record = known || await shrink(new Blob([bytes], { type: picture.mime }), THUMB);
                if (!known) store.put('covers', key, record);
                rememberCover(key, record);
                return key;
            } catch (_) {
                return '';
            }
        }

        function rememberCover(key, record) {
            if (state.closed || !record || !record.blob) return null;
            const entry = { url: URL.createObjectURL(record.blob), palette: record.palette };
            covers.set(key, entry);
            return entry;
        }

        // Small picture of a song: { url, palette }. Songs without any picture
        // get a generated one.
        const hasCover = track => track.tagged || state.images.has(track.folder);

        async function coverOf(track) {
            const image = !track.cover && state.images.get(track.folder);
            const key = track.cover || (image ? 'file:' + image.path + '|' + (image.modified || image.size || '') : '');
            if (key) {
                if (!covers.has(key)) {
                    covers.set(key, (async () => {
                        let record = await store.get('covers', key);
                        if (!record && image) {
                            const response = await fetch(mediaURL(image), { credentials: 'same-origin', signal: abort.signal });
                            if (!response.ok) throw new Error('cover');
                            record = await shrink(await response.blob(), THUMB);
                            store.put('covers', key, record);
                        }
                        return rememberCover(key, record);
                    })().catch(() => null));
                }
                const entry = await covers.get(key);
                if (entry) return entry;
            }
            return generated(track);
        }

        function generated(track) {
            const seed = (track.album || track.folder || '') + '|' + (track.albumArtist || track.artist || '') + (track.album || track.folder !== ROOT ? '' : track.name);
            if (!art.has(seed)) {
                const canvas = kit.drawArt(document.createElement('canvas'), seed, 200);
                art.set(seed, { url: canvas.toDataURL('image/webp', 0.86), palette: kit.paletteOf(canvas), generated: seed });
                if (art.size > 500) art.delete(art.keys().next().value);
            }
            return art.get(seed);
        }

        // Full-size picture for the stage.
        async function largeCover(track) {
            const image = state.images.get(track.folder);
            let source = '';
            let revoke = false;
            if (track.cover) {
                const result = await tagsApi.read(track.url, { signal: abort.signal, picture: true, lyrics: false });
                if (result && result.picture) { source = URL.createObjectURL(new Blob([result.picture.bytes], { type: result.picture.mime })); revoke = true; }
            } else if (image) source = mediaURL(image);
            if (!source) {
                const small = await coverOf(track);
                source = small.generated ? kit.drawArt(document.createElement('canvas'), small.generated, 720).toDataURL('image/webp', 0.9) : small.url;
            }
            const picture = new Image();
            picture.decoding = 'async';
            picture.src = source;
            try {
                await picture.decode();
                return picture;
            } catch (_) {
                return null;
            } finally {
                if (revoke) setTimeout(() => URL.revokeObjectURL(source), 60000);
            }
        }

        // ---- lyrics

        async function lyricsOf(track) {
            const file = state.lyrics.get(kit.stripExtension(track.path).toLowerCase());
            if (file) {
                try {
                    const response = await fetch(mediaURL(file) || '/api/desktop/download?inline=1&path=' + encodeURIComponent(file.path), { credentials: 'same-origin', signal: abort.signal, cache: 'no-cache' });
                    if (response.ok) return { text: await response.text(), source: 'file' };
                } catch (_) { /* fall back to the tag */ }
            }
            const result = await tagsApi.read(track.url, { signal: abort.signal, picture: false, lyrics: true });
            return { text: (result && result.lyrics) || '', source: 'tag' };
        }

        async function saveLyrics(track, text) {
            const path = kit.stripExtension(track.path) + '.lrc';
            await api('/api/desktop/file', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path, content: text }) });
            state.lyrics.set(kit.stripExtension(track.path).toLowerCase(), { path, name: kit.baseName(path), type: 'file', web_path: '', modified: Date.now() });
        }

        // ---- waveform, tempo, loudness

        let worker = null;
        let jobs = 0;
        const replies = new Map();
        function askWorker(channels, rate) {
            if (!worker) {
                worker = new Worker(rootScope.AuraLazyAssets && rootScope.AuraLazyAssets.versionedURL ? rootScope.AuraLazyAssets.versionedURL(WORKER) : WORKER);
                worker.onmessage = event => {
                    const reply = replies.get(event.data.id);
                    replies.delete(event.data.id);
                    if (reply) reply(event.data.result || null);
                };
                worker.onerror = () => { replies.forEach(reply => reply(null)); replies.clear(); };
            }
            return new Promise(resolve => {
                const id = ++jobs;
                replies.set(id, resolve);
                worker.postMessage({ id, channels, rate }, channels.map(samples => samples.buffer));
            });
        }

        const analysing = new Map();
        function analysisOf(track) {
            if (track.analysis) return Promise.resolve(track.analysis);
            if (!analysing.has(track.path)) {
                analysing.set(track.path, analyse(track).catch(() => null).finally(() => analysing.delete(track.path)));
            }
            return analysing.get(track.path);
        }

        let chain = Promise.resolve();
        async function analyse(track) {
            const signature = track.signature;
            const record = await store.get('analysis', track.path);
            if (record && record.format === ANALYSIS_FORMAT && record.signature === signature) return (track.analysis = record.data);
            if (track.size > DECODE_BYTES || track.duration > DECODE_SECONDS) return null;
            // One song at a time: decoded audio is large.
            const work = chain.then(async () => {
                if (state.closed) return null;
                const response = await fetch(track.url, { credentials: 'same-origin', signal: abort.signal });
                if (!response.ok) return null;
                const data = await response.arrayBuffer();
                if (data.byteLength > DECODE_BYTES) return null;
                const decoder = new OfflineAudioContext(1, 1, DECODE_RATE);
                const buffer = await decoder.decodeAudioData(data);
                if (state.closed || buffer.duration > DECODE_SECONDS * 1.2) return null;
                const channels = [];
                for (let c = 0; c < Math.min(2, buffer.numberOfChannels); c++) channels.push(buffer.getChannelData(c).slice());
                return askWorker(channels, buffer.sampleRate);
            });
            chain = work.catch(() => null);
            const result = await work;
            if (result && track.signature === signature) {
                track.analysis = result;
                store.put('analysis', track.path, { format: ANALYSIS_FORMAT, signature, data: result });
            }
            return result;
        }

        // ---- plays

        async function loadStats() {
            if (!state.stats.size) state.stats = await store.all('stats');
        }

        function played(track) {
            const entry = state.stats.get(track.path) || { count: 0, last: 0 };
            const next = { count: entry.count + 1, last: Date.now() };
            state.stats.set(track.path, next);
            store.put('stats', track.path, next);
            notify('stats');
        }

        function history(kind, limit) {
            const known = [];
            state.stats.forEach((entry, path) => { const track = state.byPath.get(path); if (track) known.push({ track, entry }); });
            known.sort((a, b) => (kind === 'top' ? b.entry.count - a.entry.count : 0) || b.entry.last - a.entry.last);
            return known.slice(0, limit || 200).map(item => item.track);
        }

        // ---- playlists

        async function readPlaylist(list) {
            try {
                const response = await fetch('/api/desktop/download?inline=1&path=' + encodeURIComponent(list.path), { credentials: 'same-origin', signal: abort.signal, cache: 'no-cache' });
                if (response.ok) list.paths = readM3U(await response.text(), kit.folderOf(list.path));
                else if (response.status === 404) list.paths = [];
            } catch (_) { /* stays unread, see readable() */ }
        }

        // A playlist that could not be read must never be written back empty.
        async function readable(list) {
            if (!list.paths) await readPlaylist(list);
            if (!list.paths) throw new Error('unreadable playlist');
            return list;
        }

        async function loadPlaylists() {
            await Promise.all(state.playlists.map(readPlaylist));
            const favourites = state.playlists.find(list => list.name === FAVOURITES);
            state.favourites = new Set(favourites && favourites.paths || []);
            notify('playlists');
        }

        const saving = new Map();
        function writePlaylist(list) {
            // Fast changes end up in one file in the right order.
            const before = saving.get(list) || Promise.resolve();
            const job = before.catch(() => {}).then(() => api('/api/desktop/file', {
                method: 'PUT', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: list.path, content: writeM3U(list.name, list.paths.map(path => state.byPath.get(path) || { path, name: kit.baseName(path) })) })
            }));
            saving.set(list, job);
            return job;
        }

        function safeName(name) {
            return String(name || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 80);
        }

        async function createPlaylist(rawName, paths) {
            const name = safeName(rawName);
            if (!name) return null;
            let free = name;
            for (let i = 2; state.playlists.some(list => list.name.toLowerCase() === free.toLowerCase()); i++) free = name + ' ' + i;
            const list = { path: PLAYLIST_FOLDER + '/' + free + '.m3u8', name: free, paths: (paths || []).slice() };
            await writePlaylist(list);
            state.playlists.push(list);
            state.playlists.sort((a, b) => a.name.localeCompare(b.name));
            notify('playlists');
            return list;
        }

        // change: the new list of paths, or a function that makes it from the current one
        async function setPlaylist(list, change) {
            const before = (await readable(list)).paths;
            list.paths = typeof change === 'function' ? change(before.slice()) : change.slice();
            notify('playlists');
            try {
                await writePlaylist(list);
            } catch (error) {
                list.paths = before;
                notify('playlists');
                throw error;
            }
        }

        async function renamePlaylist(list, rawName) {
            const name = safeName(rawName);
            if (!name || name === list.name) return;
            if (state.playlists.some(other => other !== list && other.name.toLowerCase() === name.toLowerCase())) throw new Error('exists');
            const path = kit.folderOf(list.path) + '/' + name + '.' + kit.extensionOf(list.path);
            await api('/api/desktop/file', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ old_path: list.path, new_path: path }) });
            list.path = path;
            list.name = name;
            state.playlists.sort((a, b) => a.name.localeCompare(b.name));
            notify('playlists');
        }

        async function deletePlaylist(list) {
            await api('/api/desktop/file?path=' + encodeURIComponent(list.path), { method: 'DELETE' });
            state.playlists = state.playlists.filter(other => other !== list);
            notify('playlists');
        }

        async function toggleFavourite(track) {
            let list = state.playlists.find(entry => entry.name === FAVOURITES);
            const add = !state.favourites.has(track.path);
            if (add) state.favourites.add(track.path); else state.favourites.delete(track.path);
            notify('favourites', track);
            try {
                if (!list) {
                    list = { path: PLAYLIST_FOLDER + '/' + FAVOURITES + '.m3u8', name: FAVOURITES, paths: [] };
                    state.playlists.push(list);
                }
                const known = (await readable(list)).paths.filter(path => path !== track.path);
                list.paths = add ? known.concat(track.path) : known;
                state.favourites = new Set(list.paths);
                await writePlaylist(list);
            } catch (error) {
                if (add) state.favourites.delete(track.path); else state.favourites.add(track.path);
                if (list.paths) list.paths = [...state.favourites];
                notify('favourites', track);
                throw error;
            }
            return add;
        }

        // ---- groups

        const fold = text => String(text || '').toLocaleLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

        function group(tracks, keyOf, make) {
            const groups = new Map();
            tracks.forEach(track => {
                const key = keyOf(track);
                if (key == null) return;
                if (!groups.has(key)) groups.set(key, Object.assign({ key, tracks: [] }, make(track)));
                groups.get(key).tracks.push(track);
            });
            return [...groups.values()];
        }

        function albums(tracks) {
            const list = group(tracks || state.tracks, track => (track.album ? fold(track.album) + '|' + fold(track.albumArtist || track.folder) : 'folder:' + track.folder), track => ({
                title: track.album || kit.baseName(track.folder), artist: track.albumArtist || track.artist, year: track.year, untagged: !track.album
            }));
            list.forEach(album => {
                album.tracks.sort((a, b) => (a.disc || 0) - (b.disc || 0) || (a.track || 0) - (b.track || 0) || a.name.localeCompare(b.name, undefined, { numeric: true }));
                const artists = new Set(album.tracks.map(track => track.albumArtist || track.artist).filter(Boolean));
                album.mixed = artists.size > 1;
                album.year = album.tracks.reduce((year, track) => track.year || year, album.year);
            });
            return list.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }));
        }

        function artists(tracks) {
            return group(tracks || state.tracks, track => fold(track.albumArtist || track.artist), track => ({ name: track.albumArtist || track.artist }))
                .sort((a, b) => (a.name ? 0 : 1) - (b.name ? 0 : 1) || String(a.name).localeCompare(String(b.name), undefined, { sensitivity: 'base' }));
        }

        function search(text, tracks) {
            const words = fold(text).split(/\s+/).filter(Boolean);
            const list = tracks || state.tracks;
            if (!words.length) return list;
            return list.filter(track => {
                const hay = fold([track.title, track.artist, track.albumArtist, track.album, track.genre, track.year, track.name].join(' '));
                return words.every(word => hay.includes(word));
            });
        }

        // Songs that go well after "track": same artist or genre and a similar
        // tempo come first, everything not heard lately follows.
        function similar(track, exclude, count) {
            const now = Date.now();
            return state.tracks.filter(other => !exclude.has(other.path)).map(other => {
                const plays = state.stats.get(other.path);
                let score = Math.random() * 1.6;
                if (track) {
                    if (other.artist && other.artist === track.artist) score += 0.9;
                    if (other.genre && other.genre === track.genre) score += 1.2;
                    if (other.analysis && track.analysis && track.analysis.bpm) score += 0.6 - Math.min(0.6, Math.abs(other.analysis.bpm - track.analysis.bpm) / 40);
                }
                if (state.favourites.has(other.path)) score += 0.4;
                if (plays) score -= Math.max(0, 1.4 - (now - plays.last) / 86400000);
                return { other, score };
            }).sort((a, b) => b.score - a.score).slice(0, count || 20).map(item => item.other);
        }

        return {
            ROOT, FAVOURITES,
            get tracks() { return state.tracks; },
            get playlists() { return state.playlists.filter(list => list.name !== FAVOURITES); },
            get scanned() { return state.scanned; },
            get failed() { return !!state.failed; },
            get pending() { return state.pending; },
            get truncated() { return state.truncated; },
            byPath: path => state.byPath.get(path) || null,
            isFavourite: track => state.favourites.has(track.path),
            favourites: () => [...state.favourites].map(path => state.byPath.get(path)).filter(Boolean),
            plays: track => state.stats.get(track.path) || null,
            listFolder, scan, prepare, readAll, hasCover, coverOf, largeCover, lyricsOf, saveLyrics, analysisOf, played, history,
            createPlaylist, setPlaylist, renamePlaylist, deletePlaylist, toggleFavourite, albums, artists, search, similar, fold,
            tracksOf: list => (list.paths || []).map(path => state.byPath.get(path)).filter(Boolean),
            close() {
                state.closed = true;
                state.waiting.length = 0;
                clearTimeout(announce);
                abort.abort();
                if (worker) worker.terminate();
                replies.forEach(reply => reply(null));
                covers.forEach(entry => { if (entry && entry.url) URL.revokeObjectURL(entry.url); });
                store.close();
            }
        };
    }

    const api = Object.freeze({ create, writeM3U, readM3U, relativePath, resolvePath });
    rootScope.AudioPlayerLibrary = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
