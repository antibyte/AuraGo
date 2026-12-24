// Shared by Fritz Deluxe and TeeVee. HLS uses XHR, unlike native video.
(function () {
    'use strict';

    const proxyPath = '/api/desktop/teevee/stream';
    const { clean } = window.AuraDesktopMediaHelpers;

    function upstreamURL(url) {
        let raw = clean(url);
        for (let i = 0; i < 8; i++) {
            let parsed;
            try { parsed = new URL(raw, location.href); } catch (_) { break; }
            if (parsed.origin !== location.origin || parsed.pathname !== proxyPath) break;
            const inner = parsed.searchParams.get('url');
            if (!inner) break;
            raw = inner;
        }
        return raw;
    }

    function isHLSURL(url) {
        const raw = upstreamURL(url);
        return /\.m3u8(?:[?#].*)?$/i.test(raw) || /\/hls(?:\/|\?|$)/i.test(raw);
    }

    function canProxy(url) {
        try {
            const parsed = new URL(upstreamURL(url), location.href);
            return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && parsed.origin !== location.origin;
        } catch (_) { return false; }
    }

    function streamPlaybackURL(url, forceProxy = false) {
        const raw = upstreamURL(url);
        const mixedContent = location.protocol === 'https:' && /^http:/i.test(raw);
        if (canProxy(raw) && (forceProxy || mixedContent || isHLSURL(raw))) {
            return proxyPath + '?url=' + encodeURIComponent(new URL(raw, location.href).href);
        }
        return raw;
    }

    function describesVideo(track) {
        return /(?:^|,)\s*public\.accessibility\.describes-video\s*(?:,|$)/i.test(track.characteristics || track.attrs?.CHARACTERISTICS || '') ||
            /\b(AD|Audiodeskription|Audio[- ]?Description|Hörfilm|described video)\b/i.test(track.name || '');
    }

    function createHls() {
        const hls = new window.Hls({
            enableWorker: true,
            lowLatencyMode: true,
            backBufferLength: 60,
            // The server rewrites public playlists. Also cover external keys and
            // segments from a local manifest without wrapping same-origin URLs.
            xhrSetup(xhr, url) {
                if (new URL(url, location.href).origin === location.origin) return;
                if (canProxy(url)) xhr.open('GET', streamPlaybackURL(url, true), true);
            }
        });
        const updated = window.Hls.Events?.AUDIO_TRACKS_UPDATED;
        if (updated) hls.on(updated, (_event, { audioTracks }) => {
            // Hls.js emits this before it commits to the group's default.
            if (audioTracks.length < 2) return;
            const initial = audioTracks.find(track => track.default) || audioTracks[0];
            if (!describesVideo(initial)) return;
            const ordinary = audioTracks.filter(track => !describesVideo(track));
            const main = ordinary.find(track => initial.lang && track.lang === initial.lang) ||
                ordinary.find(track => track.default) || ordinary[0];
            if (main) hls.audioTrack = audioTracks.indexOf(main);
        });
        return hls;
    }

    window.AuraTeeVeePlayback = { isHLSURL, streamPlaybackURL, canProxy, createHls };
})();
