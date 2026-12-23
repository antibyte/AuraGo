// Shared by the two lazy players. Public URLs always use TeeVee's original path.
// A cable lease never enters desktop session history or the public IPTV proxy.
(function () {
    'use strict';
    if (window.FritzTV) return;
    const root = '/api/desktop/fritz-deluxe/';
    const favoritesKey = 'aurago.teevee.favorites.v2';
    const listeners = new Set();
    const needsConversion = new Set();
    const releasing = new Map();
    let pending = null;
    async function request(path, body, signal) {
        const response = await fetch(root + path, { signal, cache: 'no-store', credentials: 'same-origin',
            ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'unavailable');
        return data;
    }
    function entries(data) {
        return (data.channels || []).map(c => ({
            id: 'dvbc:' + c.id, favoriteKey: 'dvbc:' + c.id, channelID: c.id, cable: true, name: c.name,
            country: '', language: '', categories: ['dvbc'], categoryNames: ['FRITZ!Box'], logo: '',
            resolutionBucket: /\bHD\b/i.test(c.name) ? 'hd' : 'sd', quality: '', label: '', url: ''
        }));
    }
    async function acquire(entry, convert, signal) {
        const channel = entry.channelID;
        // Let the previous player release the tuner before retrying this station.
        if (releasing.has(channel)) await releasing.get(channel);
        const transcode = !!convert || needsConversion.has(channel);
        const lease = await request('tv/sessions', { channel, convert: transcode }, signal);
        let owners = 1;
        return {
            url: lease.url,
            retain() { owners++; return this; },
            retryWithConversion() {
                // Never replace a shared tuner during a handoff or retry a transcode.
                if (owners !== 1 || transcode || lease.converted) return false;
                needsConversion.add(channel);
                return true;
            },
            release() {
                if (--owners !== 0) return;
                const done = fetch(root + 'tv/sessions/' + lease.id, { method: 'DELETE', keepalive: true })
                    .catch(() => {}).finally(() => { if (releasing.get(channel) === done) releasing.delete(channel); });
                releasing.set(channel, done);
            }
        };
    }
    function favorites() {
        try {
            const saved = JSON.parse(localStorage.getItem(favoritesKey) || '[]');
            return Array.isArray(saved) ? saved : [];
        } catch (_) { return []; }
    }
    function toggle(entry) {
        const list = favorites();
        const key = entry.favoriteKey;
        const next = list.includes(key) ? list.filter(k => k !== key) : [key, ...list].slice(0, 80);
        localStorage.setItem(favoritesKey, JSON.stringify(next));
        changed();
    }
    function changed() { for (const callback of listeners) callback(); }
    function watch(callback) { listeners.add(callback); return () => listeners.delete(callback); }
    function offer(entry, lease, complete) {
        if (pending) pending.cancel();
        const timer = setTimeout(() => { if (pending?.entry === entry) pending.cancel(); }, 15000);
        pending = { entry, lease: lease?.retain(), complete,
            cancel() { clearTimeout(timer); this.lease?.release(); pending = null; complete(false); },
            claim() { clearTimeout(timer); pending = null; return this; } };
    }
    function take() { return pending?.claim(); }
    function remember(entry) {
        try {
            localStorage.setItem('aurago.fritz.last',entry.name);
            const key = 'aurago.teevee.recent.v1';
            const previous = JSON.parse(localStorage.getItem(key) || '[]');
            localStorage.setItem(key,JSON.stringify([entry.id,...previous.filter(x=>x!==entry.id)].slice(0,30)));
        } catch (_) {}
    }
    window.FritzTV = { request, entries, acquire, watch, changed, favorites, toggle, offer, take, remember };
})();
