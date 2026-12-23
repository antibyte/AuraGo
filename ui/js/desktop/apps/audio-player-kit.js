(function (rootScope) {
    'use strict';

    // Shared helpers of the music player: icons, formatting, stored settings,
    // colours sampled from a cover, generated covers and timed lyrics.

    const AUDIO_EXTENSIONS = new Set(['mp3', 'm4a', 'mp4', 'aac', 'flac', 'wav', 'ogg', 'oga', 'opus', 'aiff', 'aif', 'weba', 'wma', 'amr', 'mid', 'midi', 'm4b']);
    const PREF_KEY = 'aurago.audio-player.prefs.v1';
    const line = (d, width) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${width || 1.7}" stroke-linecap="round" stroke-linejoin="round"/>`;
    const solid = d => `<path d="${d}" fill="currentColor" stroke="none"/>`;

    const ICONS = Object.freeze({
        play: solid('M8 5.2c0-.8.9-1.3 1.6-.9l10 6.8c.6.4.6 1.3 0 1.7l-10 6.8c-.7.5-1.6 0-1.6-.8z'),
        pause: '<rect x="6.6" y="4.8" width="3.9" height="14.4" rx="1.2" fill="currentColor"/><rect x="13.5" y="4.8" width="3.9" height="14.4" rx="1.2" fill="currentColor"/>',
        prev: solid('M6.2 5.6c0-.5.4-.9.9-.9h.6c.5 0 .9.4.9.9v12.8c0 .5-.4.9-.9.9h-.6c-.5 0-.9-.4-.9-.9zM18.9 5.4v13.2c0 .7-.8 1.1-1.4.7l-8-6.6c-.4-.4-.4-1 0-1.4l8-6.6c.6-.4 1.4 0 1.4.7z'),
        next: solid('M17.8 5.6c0-.5-.4-.9-.9-.9h-.6c-.5 0-.9.4-.9.9v12.8c0 .5.4.9.9.9h.6c.5 0 .9-.4.9-.9zM5.1 5.4v13.2c0 .7.8 1.1 1.4.7l8-6.6c.4-.4.4-1 0-1.4l-8-6.6c-.6-.4-1.4 0-1.4.7z'),
        shuffle: line('M3.5 7h3.2l9.6 10H21M3.5 17h3.2l2.8-3M14.8 9.6l2.7-2.6H21M18 4l3 3-3 3M18 14l3 3-3 3'),
        repeat: line('M4 11.5V10a4 4 0 0 1 4-4h12M17 3l3 3-3 3M20 12.5V14a4 4 0 0 1-4 4H4M7 21l-3-3 3-3'),
        repeatOne: line('M4 11.5V10a4 4 0 0 1 4-4h12M17 3l3 3-3 3M20 12.5V14a4 4 0 0 1-4 4H4M7 21l-3-3 3-3') + line('M11 10.6l1.6-1v5', 1.5),
        volume: line('M4 9.5h3.2l4.6-3.7v12.4l-4.6-3.7H4zM15 9.2a4 4 0 0 1 0 5.6M17.6 6.6a7.6 7.6 0 0 1 0 10.8'),
        mute: line('M4 9.5h3.2l4.6-3.7v12.4l-4.6-3.7H4zM16 9.8l4.6 4.4M20.6 9.8 16 14.2'),
        music: line('M9 17.6V6.6l10-2v10.6') + '<circle cx="6.8" cy="17.6" r="2.3" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="16.8" cy="15.4" r="2.3" fill="none" stroke="currentColor" stroke-width="1.7"/>',
        disc: '<circle cx="12" cy="12" r="8.4" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="2.3" fill="none" stroke="currentColor" stroke-width="1.7"/>',
        artist: '<circle cx="12" cy="8.3" r="3.8" fill="none" stroke="currentColor" stroke-width="1.7"/>' + line('M4.8 19.6c.7-3.6 3.5-5.6 7.2-5.6s6.5 2 7.2 5.6'),
        folder: line('M3.6 7.6A1.6 1.6 0 0 1 5.2 6h3.7l2 2.3h7.9a1.6 1.6 0 0 1 1.6 1.6v7.5a1.6 1.6 0 0 1-1.6 1.6H5.2a1.6 1.6 0 0 1-1.6-1.6z'),
        heart: line('M12 19.6S4.2 15 4.2 9.5A4 4 0 0 1 12 8a4 4 0 0 1 7.8 1.5C19.8 15 12 19.6 12 19.6z'),
        heartFull: solid('M12 20.2S3.5 15.2 3.5 9.4A4.7 4.7 0 0 1 12 6.9a4.7 4.7 0 0 1 8.5 2.5C20.5 15.2 12 20.2 12 20.2z'),
        history: line('M4.6 12a7.5 7.5 0 1 0 2.3-5.4L4.5 8.8M4.5 4.8v4h4M12 8v4.3l2.9 1.7'),
        playlist: line('M4 6.5h11M4 11h11M4 15.5h6') + solid('M14.5 13.2v6.6c0 .5.5.8 1 .5l5-3.3c.4-.3.4-.8 0-1l-5-3.3c-.5-.3-1 0-1 .5z'),
        queue: line('M4 6.5h16M4 11.5h16M4 16.5h9'),
        lyrics: line('M5 5.2h14a1.3 1.3 0 0 1 1.3 1.3v8.8a1.3 1.3 0 0 1-1.3 1.3h-6.6L8 20v-3.4H5a1.3 1.3 0 0 1-1.3-1.3V6.5A1.3 1.3 0 0 1 5 5.2zM7.5 9.3h9M7.5 12.7h5.5'),
        sound: line('M6 4v16M12 4v16M18 4v16') + '<circle cx="6" cy="9" r="2.3" fill="currentColor"/><circle cx="12" cy="15" r="2.3" fill="currentColor"/><circle cx="18" cy="10" r="2.3" fill="currentColor"/>',
        visuals: solid('M12 2.8l1.9 6.1c.2.6.6 1 1.2 1.2l6.1 1.9-6.1 1.9c-.6.2-1 .6-1.2 1.2L12 21.2l-1.9-6.1c-.2-.6-.6-1-1.2-1.2L2.8 12l6.1-1.9c.6-.2 1-.6 1.2-1.2z'),
        expand: line('M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5'),
        shrink: line('M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5'),
        search: '<circle cx="10.8" cy="10.8" r="6.3" fill="none" stroke="currentColor" stroke-width="1.7"/>' + line('M15.6 15.6L20 20'),
        plus: line('M12 5v14M5 12h14'),
        more: '<circle cx="5.5" cy="12" r="1.7" fill="currentColor"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/><circle cx="18.5" cy="12" r="1.7" fill="currentColor"/>',
        close: line('M6.5 6.5l11 11M17.5 6.5l-11 11'),
        back: line('M14.5 5.5L8 12l6.5 6.5'),
        forward: line('M9.5 5.5L16 12l-6.5 6.5'),
        down: line('M5.5 9L12 15.5 18.5 9'),
        refresh: line('M20 12a8 8 0 1 1-2.6-5.9M20 4v4.4h-4.4'),
        moon: line('M19.5 14.2A7.8 7.8 0 0 1 9.8 4.5a7.8 7.8 0 1 0 9.7 9.7z'),
        loop: line('M4 12a4 4 0 0 1 4-4h8a4 4 0 0 1 0 8H8a4 4 0 0 1-4-4zM9 6.5L7.5 8 9 9.5'),
        power: line('M12 3.5v7.2M7.2 6.2a7 7 0 1 0 9.6 0', 1.8),
        reset: line('M4.5 11.5A7.5 7.5 0 1 1 7.2 17M4.5 6.5v5h5'),
        save: line('M5 4.5h11l3.5 3.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5.5a1 1 0 0 1 1-1zM8 4.5V9h6V4.5M8 19.5V14h8v5.5', 1.6),
        trash: line('M5 7h14M9.5 7V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2M8 7l.7 11.6a1.4 1.4 0 0 0 1.4 1.4h3.8a1.4 1.4 0 0 0 1.4-1.4L16 7'),
        grip: '<circle cx="9" cy="6.5" r="1.4" fill="currentColor"/><circle cx="15" cy="6.5" r="1.4" fill="currentColor"/><circle cx="9" cy="12" r="1.4" fill="currentColor"/><circle cx="15" cy="12" r="1.4" fill="currentColor"/><circle cx="9" cy="17.5" r="1.4" fill="currentColor"/><circle cx="15" cy="17.5" r="1.4" fill="currentColor"/>',
        edit: line('M5 19l.9-3.7L16 5.2a1.5 1.5 0 0 1 2.1 0l.7.7a1.5 1.5 0 0 1 0 2.1L8.7 18.1z'),
        clock: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.7"/>' + line('M12 7.5V12l3 2')
    });

    function icon(name, className) {
        return `<svg class="${className || 'vd-player-glyph'}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name] || ''}</svg>`;
    }

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    // ---- names, times, addresses -------------------------------------------

    function extensionOf(name) {
        const match = /\.([a-z0-9]+)$/i.exec(String(name || ''));
        return match ? match[1].toLowerCase() : '';
    }

    function isAudioName(name) {
        return AUDIO_EXTENSIONS.has(extensionOf(name));
    }

    function baseName(path) {
        const parts = String(path || '').split('/');
        return parts[parts.length - 1] || '';
    }

    function folderOf(path) {
        const parts = String(path || '').split('/');
        parts.pop();
        return parts.join('/');
    }

    function stripExtension(name) {
        return String(name || '').replace(/\.[^.]+$/, '');
    }

    function formatTime(seconds) {
        const total = Math.max(0, Math.floor(Number(seconds) || 0));
        const hours = Math.floor(total / 3600);
        const minutes = Math.floor((total % 3600) / 60);
        const pad = value => String(value).padStart(2, '0');
        return hours > 0 ? `${hours}:${pad(minutes)}:${pad(total % 60)}` : `${minutes}:${pad(total % 60)}`;
    }

    function formatSpeed(speed) {
        return String(Math.round(speed * 100) / 100) + '×';
    }

    // "03 - Industry.mp3" is track 3, "Industry"; a plain name stays as it is.
    function nameParts(name) {
        const plain = stripExtension(name);
        const match = /^(\d{1,3})(?:\s*[-._)]\s*|\s+)(\S.*)$/.exec(plain);
        return match ? { track: Number(match[1]), title: match[2] } : { track: 0, title: plain };
    }

    function isSameOrigin(url) {
        try {
            const resolved = new URL(String(url || ''), rootScope.location.origin);
            return resolved.protocol === 'blob:' || resolved.protocol === 'data:' || resolved.origin === rootScope.location.origin;
        } catch (_) {
            return false;
        }
    }

    // ---- stored settings ----------------------------------------------------

    function loadPrefs() {
        try {
            return JSON.parse(rootScope.localStorage.getItem(PREF_KEY)) || {};
        } catch (_) {
            return {};
        }
    }

    function savePrefs(prefs) {
        try {
            rootScope.localStorage.setItem(PREF_KEY, JSON.stringify(prefs));
        } catch (_) { /* storage disabled */ }
    }

    // ---- colour -------------------------------------------------------------

    function toHsl(r, g, b) {
        r /= 255; g /= 255; b /= 255;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const l = (max + min) / 2;
        const d = max - min;
        if (!d) return [0, 0, l];
        const s = d / (1 - Math.abs(2 * l - 1));
        const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
        return [h * 60, s, l];
    }

    function fromHsl(h, s, l) {
        const a = s * Math.min(l, 1 - l);
        const channel = n => {
            const k = (n + ((h % 360) + 360) % 360 / 30) % 12;
            return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
        };
        return [channel(0), channel(8), channel(4)];
    }

    function luminance(rgb) {
        const [r, g, b] = rgb.map(value => {
            const c = value / 255;
            return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }

    // Shifts a colour until text and lines drawn with it stay readable.
    function readable(rgb, onDark) {
        let [h, s, l] = toHsl(rgb[0], rgb[1], rgb[2]);
        s = Math.min(s, 0.92);
        for (let i = 0; i < 40; i++) {
            const out = fromHsl(h, s, l);
            const lum = luminance(out);
            // 4.5:1 against near black or near white panels.
            if (onDark ? (lum + 0.05) / 0.071 >= 4.5 : 0.93 / (lum + 0.05) >= 4.5) return out;
            l = clamp(l + (onDark ? 0.02 : -0.02), 0.05, 0.95);
        }
        return fromHsl(h, s, l);
    }

    // Five colours that light a scene like the picture does: strong hues first,
    // each clearly different from the ones before it.
    function paletteFrom(pixels) {
        const bins = Array.from({ length: 36 }, () => ({ weight: 0, h: 0, s: 0, l: 0, x: 0, y: 0 }));
        let total = 0;
        let colourful = 0;
        for (let i = 0; i < pixels.length; i += 4) {
            if (pixels[i + 3] < 128) continue;
            const [h, s, l] = toHsl(pixels[i], pixels[i + 1], pixels[i + 2]);
            total += 1;
            const chroma = s * (1 - Math.abs(2 * l - 1));
            if (chroma < 0.08) continue;
            const weight = chroma * chroma * (0.4 + l);
            const bin = bins[Math.min(35, Math.floor(h / 10))];
            bin.weight += weight;
            bin.x += Math.cos(h * Math.PI / 180) * weight;
            bin.y += Math.sin(h * Math.PI / 180) * weight;
            bin.s += s * weight;
            bin.l += l * weight;
            colourful += 1;
        }
        const ranked = bins.filter(bin => bin.weight > 0)
            .map(bin => ({ weight: bin.weight, h: (Math.atan2(bin.y, bin.x) * 180 / Math.PI + 360) % 360, s: bin.s / bin.weight, l: bin.l / bin.weight }))
            .sort((a, b) => b.weight - a.weight);
        const picked = [];
        const apart = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
        for (const gap of [48, 28, 14]) {
            for (const bin of ranked) {
                if (picked.length >= 5) break;
                if (bin.weight < ranked[0].weight * 0.012) continue;
                if (picked.every(other => apart(other.h, bin.h) >= gap)) picked.push(bin);
            }
        }
        const grey = !picked.length || colourful < total * 0.03;
        if (grey) {
            const base = picked.length ? picked[0].h : 214;
            return [[base, 0.30, 0.74], [base + 14, 0.42, 0.60], [base - 22, 0.36, 0.52], [base + 172, 0.42, 0.66], [base + 34, 0.30, 0.70]].map(c => fromHsl(c[0], c[1], c[2]));
        }
        // A picture of one colour gets its neighbours and one counterpoint.
        const shifts = [26, -34, 168, 52, -62];
        for (let i = 0; picked.length < 5; i++) picked.push({ h: picked[0].h + shifts[i], s: picked[0].s * 0.92, l: picked[0].l });
        return picked.map(c => fromHsl(c.h, clamp(c.s * 1.12, 0.45, 0.95), clamp(c.l, 0.46, 0.68)));
    }

    function paletteOf(source) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 56;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(source, 0, 0, 56, 56);
        return paletteFrom(ctx.getImageData(0, 0, 56, 56).data);
    }

    // ---- generated covers -----------------------------------------------------

    function hash(text) {
        let h = 2166136261;
        const value = String(text || '');
        for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 16777619);
        return h >>> 0;
    }

    function randomFrom(seed) {
        let s = seed >>> 0;
        return () => {
            s = (s + 0x6D2B79F5) >>> 0;
            let t = Math.imul(s ^ (s >>> 15), 1 | s);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    // The same music always gets the same picture.
    function drawArt(canvas, seedText, size) {
        const px = size || 512;
        canvas.width = canvas.height = px;
        const ctx = canvas.getContext('2d');
        const rnd = randomFrom(hash(seedText));
        const hue = rnd() * 360;
        const spread = 34 + rnd() * 60;
        const colour = (i, l, a) => `hsla(${(hue + spread * i).toFixed(1)}, ${72 + rnd() * 16}%, ${l}%, ${a})`;
        const ground = ctx.createLinearGradient(0, 0, px * (0.3 + rnd() * 0.7), px);
        ground.addColorStop(0, colour(0, 20, 1));
        ground.addColorStop(1, colour(2, 9, 1));
        ctx.fillStyle = ground;
        ctx.fillRect(0, 0, px, px);
        for (let i = 0; i < 5; i++) {
            const x = rnd() * px;
            const y = rnd() * px;
            const r = px * (0.35 + rnd() * 0.5);
            const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
            glow.addColorStop(0, colour(i % 4, 58, 0.62));
            glow.addColorStop(1, colour(i % 4, 40, 0));
            ctx.fillStyle = glow;
            ctx.fillRect(0, 0, px, px);
        }
        ctx.lineCap = 'round';
        const kind = hash(seedText + '#') % 4;
        if (kind === 0) {
            // Grooves around a sun.
            const cx = px * (0.32 + rnd() * 0.36);
            const cy = px * (0.36 + rnd() * 0.3);
            for (let r = px * 0.05; r < px * 0.95; r += px * 0.021) {
                ctx.lineWidth = px * (0.002 + 0.006 * rnd());
                ctx.strokeStyle = colour(1 + r / px, 74, 0.10 + 0.4 * rnd() * (1 - r / px));
                ctx.beginPath();
                const from = rnd() * 6.28;
                ctx.arc(cx, cy, r, from, from + 1.6 + rnd() * 4.4);
                ctx.stroke();
            }
            ctx.fillStyle = colour(1, 82, 0.95);
            ctx.beginPath(); ctx.arc(cx, cy, px * 0.045, 0, 6.29); ctx.fill();
        } else if (kind === 1) {
            // Mountain ranges of a sound.
            for (let row = 0; row < 16; row++) {
                const y = px * (0.30 + row * 0.045);
                const phase = rnd() * 9;
                ctx.beginPath();
                ctx.moveTo(0, px);
                for (let x = 0; x <= 64; x++) {
                    const u = x / 64;
                    const bell = Math.exp(-Math.pow((u - 0.5) * 3.1, 2));
                    const wave = Math.abs(Math.sin(u * 17 + phase) * 0.6 + Math.sin(u * 41 + phase * 2.3) * 0.4);
                    ctx.lineTo(u * px, y - bell * wave * px * 0.17);
                }
                ctx.lineTo(px, px);
                ctx.closePath();
                ctx.fillStyle = colour(row / 9, 13, 0.92);
                ctx.fill();
                ctx.lineWidth = px * 0.004;
                ctx.strokeStyle = colour(row / 7, 74, 0.85);
                ctx.stroke();
            }
        } else if (kind === 2) {
            // Overlapping discs of coloured glass.
            ctx.globalCompositeOperation = 'screen';
            for (let i = 0; i < 6; i++) {
                const x = px * (0.2 + rnd() * 0.6);
                const y = px * (0.2 + rnd() * 0.6);
                const r = px * (0.12 + rnd() * 0.26);
                const fill = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
                fill.addColorStop(0, colour(i % 3, 62, 0.75));
                fill.addColorStop(1, colour(i % 3 + 1, 34, 0.05));
                ctx.fillStyle = fill;
                ctx.beginPath(); ctx.arc(x, y, r, 0, 6.29); ctx.fill();
            }
            ctx.globalCompositeOperation = 'source-over';
        } else {
            // A fan of light.
            const cx = px * (rnd() < 0.5 ? 0.06 : 0.94);
            const count = 34;
            for (let i = 0; i < count; i++) {
                const a = -Math.PI / 2 + (i / count - 0.5) * 2.9;
                const far = px * 1.5;
                const beam = ctx.createLinearGradient(cx, px * 1.02, cx + Math.cos(a) * far, px + Math.sin(a) * far);
                beam.addColorStop(0, colour(i / 12, 74, 0.85 * rnd()));
                beam.addColorStop(1, colour(i / 12, 50, 0));
                ctx.strokeStyle = beam;
                ctx.lineWidth = px * (0.004 + rnd() * 0.022);
                ctx.beginPath(); ctx.moveTo(cx, px * 1.02); ctx.lineTo(cx + Math.cos(a) * far, px + Math.sin(a) * far); ctx.stroke();
            }
        }
        const shade = ctx.createLinearGradient(0, px * 0.5, 0, px);
        shade.addColorStop(0, 'rgba(0,0,0,0)');
        shade.addColorStop(1, 'rgba(0,0,0,.38)');
        ctx.fillStyle = shade;
        ctx.fillRect(0, 0, px, px);
        return canvas;
    }

    // ---- lyrics -----------------------------------------------------------------

    // LRC text to timed lines. Text without time marks stays plain.
    function parseLyrics(text) {
        const lines = [];
        const plain = [];
        let offset = 0;
        String(text || '').replace(/\r\n?/g, '\n').split('\n').forEach(raw => {
            const info = /^\s*\[(ar|al|ti|au|by|length|re|ve|offset|#)\s*:\s*(.*?)\]\s*$/i.exec(raw);
            if (info) {
                if (info[1].toLowerCase() === 'offset') offset = (Number(info[2]) || 0) / 1000;
                return;
            }
            const marks = [];
            const rest = raw.replace(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g, (_, minutes, seconds) => {
                marks.push(Number(minutes) * 60 + Number(seconds.replace(':', '.')));
                return '';
            }).replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, '').trim();
            if (marks.length) marks.forEach(time => lines.push({ time: Math.max(0, time - offset), text: rest }));
            else plain.push(raw.trim());
        });
        if (lines.length) return { synced: true, lines: lines.sort((a, b) => a.time - b.time) };
        while (plain.length && !plain[0]) plain.shift();
        while (plain.length && !plain[plain.length - 1]) plain.pop();
        return { synced: false, lines: plain.map(entry => ({ time: -1, text: entry })) };
    }

    // Index of the line that is sung at "time", or -1 before the first one.
    function lyricIndex(lines, time) {
        let low = 0;
        let high = lines.length - 1;
        let found = -1;
        while (low <= high) {
            const mid = (low + high) >> 1;
            if (lines[mid].time <= time) { found = mid; low = mid + 1; } else high = mid - 1;
        }
        return found;
    }

    const api = Object.freeze({
        ICONS, icon, clamp, extensionOf, isAudioName, baseName, folderOf, stripExtension, nameParts, formatTime, formatSpeed, isSameOrigin,
        loadPrefs, savePrefs, toHsl, fromHsl, luminance, readable, paletteFrom, paletteOf, hash, drawArt, parseLyrics, lyricIndex
    });
    rootScope.AudioPlayerKit = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
