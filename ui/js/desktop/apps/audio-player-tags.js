(function (rootScope) {
    'use strict';

    // Reads titles, covers, lyrics and technical data straight from audio files:
    // ID3 (MP3, AAC, WAV, AIFF), FLAC, Ogg Vorbis, Opus and MP4. A file is read
    // in small ranges and only where the data is, so a library scan never
    // downloads whole songs.

    const CHUNK = 32768;
    const MAX_PICTURE = 8 * 1024 * 1024;
    const MAX_TAG = 12 * 1024 * 1024;
    const TEXT_FRAMES = {
        TIT2: 'title', TPE1: 'artist', TPE2: 'albumArtist', TALB: 'album', TYER: 'year', TDRC: 'year', TCON: 'genre', TRCK: 'track', TPOS: 'disc', TCOM: 'composer',
        TT2: 'title', TP1: 'artist', TP2: 'albumArtist', TAL: 'album', TYE: 'year', TCO: 'genre', TRK: 'track', TPA: 'disc', TCM: 'composer'
    };
    const COMMENT_FIELDS = {
        TITLE: 'title', ARTIST: 'artist', ALBUMARTIST: 'albumArtist', 'ALBUM ARTIST': 'albumArtist', ALBUM: 'album', DATE: 'year', YEAR: 'year', GENRE: 'genre',
        TRACKNUMBER: 'track', DISCNUMBER: 'disc', COMPOSER: 'composer', LYRICS: 'lyrics', UNSYNCEDLYRICS: 'lyrics', SYNCEDLYRICS: 'lyrics'
    };
    const COPY = String.fromCharCode(0xa9);
    const ATOMS = {
        [COPY + 'nam']: 'title', [COPY + 'ART']: 'artist', aART: 'albumArtist', [COPY + 'alb']: 'album', [COPY + 'day']: 'year',
        [COPY + 'gen']: 'genre', [COPY + 'wrt']: 'composer', [COPY + 'lyr']: 'lyrics'
    };
    const INFO_CHUNKS = { INAM: 'title', IART: 'artist', IPRD: 'album', ICRD: 'year', IGNR: 'genre' };
    const GENRES = 'Blues,Classic Rock,Country,Dance,Disco,Funk,Grunge,Hip-Hop,Jazz,Metal,New Age,Oldies,Other,Pop,R&B,Rap,Reggae,Rock,Techno,Industrial,Alternative,Ska,Death Metal,Pranks,Soundtrack,Euro-Techno,Ambient,Trip-Hop,Vocal,Jazz+Funk,Fusion,Trance,Classical,Instrumental,Acid,House,Game,Sound Clip,Gospel,Noise,Alternative Rock,Bass,Soul,Punk,Space,Meditative,Instrumental Pop,Instrumental Rock,Ethnic,Gothic,Darkwave,Techno-Industrial,Electronic,Pop-Folk,Eurodance,Dream,Southern Rock,Comedy,Cult,Gangsta,Top 40,Christian Rap,Pop/Funk,Jungle,Native US,Cabaret,New Wave,Psychedelic,Rave,Showtunes,Trailer,Lo-Fi,Tribal,Acid Punk,Acid Jazz,Polka,Retro,Musical,Rock & Roll,Hard Rock'.split(',');

    // ---- bytes ----------------------------------------------------------------

    const u16 = (b, i) => (b[i] << 8) | b[i + 1];
    const u24 = (b, i) => (b[i] << 16) | (b[i + 1] << 8) | b[i + 2];
    const u32 = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
    const l32 = (b, i) => ((b[i + 3] << 24) | (b[i + 2] << 16) | (b[i + 1] << 8) | b[i]) >>> 0;
    const safe = (b, i) => ((b[i] & 0x7f) << 21) | ((b[i + 1] & 0x7f) << 14) | ((b[i + 2] & 0x7f) << 7) | (b[i + 3] & 0x7f);

    function latin1(bytes, start, length) {
        let out = '';
        for (let i = start; i < start + length && i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
        return out;
    }

    function decode(label, bytes) {
        try {
            return new TextDecoder(label).decode(bytes);
        } catch (_) {
            return '';
        }
    }

    function decodeText(bytes, encoding) {
        if (!bytes || !bytes.length) return '';
        if (encoding === 1 && bytes[0] === 0xfe && bytes[1] === 0xff) return decode('utf-16be', bytes.subarray(2));
        if (encoding === 1) return decode('utf-16le', bytes[0] === 0xff && bytes[1] === 0xfe ? bytes.subarray(2) : bytes);
        if (encoding === 2) return decode('utf-16be', bytes);
        return decode(encoding === 3 ? 'utf-8' : 'windows-1252', bytes);
    }

    function clean(text) {
        return String(text || '').split('\0').map(part => part.trim()).filter(Boolean).join(' / ');
    }

    // Skips one text of a frame and returns the offset behind its terminator.
    function afterText(bytes, offset, encoding) {
        const wide = encoding === 1 || encoding === 2;
        for (let i = offset; i < bytes.length; i += wide ? 2 : 1) {
            if (bytes[i] === 0 && (!wide || bytes[i + 1] === 0)) return i + (wide ? 2 : 1);
        }
        return bytes.length;
    }

    function removeUnsync(bytes) {
        const out = new Uint8Array(bytes.length);
        let length = 0;
        for (let i = 0; i < bytes.length; i++) {
            out[length++] = bytes[i];
            if (bytes[i] === 0xff && bytes[i + 1] === 0) i++;
        }
        return out.subarray(0, length);
    }

    function gainOf(text) {
        const value = parseFloat(String(text || '').replace(',', '.'));
        return Number.isFinite(value) && Math.abs(value) < 40 ? value : null;
    }

    // ---- readers ----------------------------------------------------------------

    function bytesReader(bytes) {
        return { size: bytes.length, get: async (offset, length) => bytes.subarray(offset, Math.min(bytes.length, offset + length)) };
    }

    // Serves any byte span of a file and keeps the parts it has seen.
    function urlReader(url, signal) {
        const chunks = new Map();
        const reader = { size: 0, whole: null, get };
        async function request(from, to) {
            const response = await fetch(url, { credentials: 'same-origin', signal, headers: { Range: 'bytes=' + from + '-' + (to - 1) } });
            if (response.status === 416) return;
            if (!response.ok) throw new Error('http_' + response.status);
            const bytes = new Uint8Array(await response.arrayBuffer());
            if (response.status !== 206) {
                reader.whole = bytes;
                reader.size = bytes.length;
                return;
            }
            const total = /\/\s*(\d+)\s*$/.exec(response.headers.get('content-range') || '');
            reader.size = total ? Number(total[1]) : Math.max(reader.size, from + bytes.length);
            for (let at = 0; at < bytes.length; at += CHUNK) chunks.set((from + at) / CHUNK, bytes.subarray(at, at + CHUNK));
        }
        async function get(offset, length) {
            if (reader.size) length = Math.min(length, reader.size - offset);
            if (length <= 0) return new Uint8Array(0);
            if (!reader.whole) {
                const first = Math.floor(offset / CHUNK);
                const last = Math.floor((offset + length - 1) / CHUNK);
                let from = -1;
                for (let i = first; i <= last + 1; i++) {
                    const missing = i <= last && !chunks.has(i);
                    if (missing && from < 0) from = i;
                    if (!missing && from >= 0) {
                        await request(from * CHUNK, i * CHUNK);
                        from = -1;
                        if (reader.whole) break;
                    }
                }
            }
            if (reader.whole) return reader.whole.subarray(offset, offset + length);
            const out = new Uint8Array(Math.max(0, Math.min(length, (reader.size || Infinity) - offset)));
            let done = 0;
            while (done < out.length) {
                const at = offset + done;
                const chunk = chunks.get(Math.floor(at / CHUNK));
                const part = chunk && chunk.subarray(at % CHUNK, Math.min(CHUNK, at % CHUNK + out.length - done));
                if (!part || !part.length) return out.subarray(0, done);
                out.set(part, done);
                done += part.length;
            }
            return out;
        }
        return reader;
    }

    // ---- result -------------------------------------------------------------------

    function emptyResult() {
        return { tags: {}, picture: null, info: {}, gain: null, lyrics: '' };
    }

    function put(result, field, value) {
        const text = field === 'lyrics' ? String(value || '').replace(/\0/g, '').trim() : clean(value);
        if (!text) return;
        if (field === 'lyrics') {
            // Timed lyrics win over plain ones.
            if (!result.lyrics || (/\[\d+:\d/.test(text) && !/\[\d+:\d/.test(result.lyrics))) result.lyrics = text;
        } else if (!result.tags[field]) result.tags[field] = text;
    }

    function putPicture(result, mime, bytes, type) {
        if (!bytes || bytes.length < 32) return;
        // Type 3 is the front cover; any other picture is only a stand-in.
        if (result.picture && !(type === 3 && result.picture.type !== 3)) return;
        const kind = bytes[0] === 0x89 && bytes[1] === 0x50 ? 'image/png' : bytes[0] === 0xff && bytes[1] === 0xd8 ? 'image/jpeg' : latin1(bytes, 8, 4) === 'WEBP' ? 'image/webp' : latin1(bytes, 0, 3) === 'GIF' ? 'image/gif' : '';
        if (!kind && !/^image\/(png|jpe?g|webp|gif|bmp)$/i.test(mime || '')) return;
        result.picture = { mime: kind || mime.toLowerCase(), bytes: bytes.slice(), type };
    }

    // Numbers, years and old genre codes in one common form.
    function finish(result) {
        const tags = result.tags;
        const number = value => Number((/\d+/.exec(value || '') || [0])[0]) || 0;
        if (tags.track) tags.track = number(tags.track);
        if (tags.disc) tags.disc = number(tags.disc);
        if (tags.year) tags.year = (/\d{4}/.exec(tags.year) || [''])[0];
        if (tags.genre) {
            tags.genre = tags.genre.replace(/^\((\d+)\)\s*/, (_, id) => (GENRES[id] || '') + ' ').trim();
            if (/^\d+$/.test(tags.genre)) tags.genre = GENRES[Number(tags.genre)] || '';
        }
        return result;
    }

    // ---- ID3 ------------------------------------------------------------------------

    function readFrame(result, id, data) {
        if (!data.length) return;
        const encoding = data[0];
        if (TEXT_FRAMES[id]) return put(result, TEXT_FRAMES[id], decodeText(data.subarray(1), encoding));
        if (id === 'TXXX' || id === 'TXX') {
            const at = afterText(data, 1, encoding);
            const name = clean(decodeText(data.subarray(1, at), encoding)).toUpperCase();
            const value = clean(decodeText(data.subarray(at), encoding));
            if (name === 'REPLAYGAIN_TRACK_GAIN') result.gain = gainOf(value);
            else if (name === 'LYRICS' || name === 'UNSYNCEDLYRICS') put(result, 'lyrics', value);
        } else if (id === 'APIC' || id === 'PIC') {
            let at = 4;
            let mime = '';
            if (id === 'APIC') {
                at = afterText(data, 1, 0);
                mime = latin1(data, 1, at - 2).trim();
                if (mime && mime.indexOf('/') < 0) mime = 'image/' + mime;
            }
            const type = data[at];
            putPicture(result, mime, data.subarray(afterText(data, at + 1, encoding)), type);
        } else if (id === 'USLT' || id === 'ULT') {
            put(result, 'lyrics', decodeText(data.subarray(afterText(data, 4, encoding)), encoding));
        } else if (id === 'SYLT' && data[4] === 2) {
            // Milliseconds behind every line.
            const lines = [];
            let at = afterText(data, 6, encoding);
            while (at < data.length) {
                const end = afterText(data, at, encoding);
                if (end + 4 > data.length) break;
                const ms = u32(data, end);
                const text = clean(decodeText(data.subarray(at, end), encoding));
                lines.push(`[${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(2).padStart(5, '0')}]${text}`);
                at = end + 4;
            }
            put(result, 'lyrics', lines.join('\n'));
        }
    }

    // Returns the offset behind the tag, or 0 when there is none.
    async function readID3v2(reader, start, result, want) {
        const head = await reader.get(start, 10);
        if (head.length < 10 || latin1(head, 0, 3) !== 'ID3' || head[3] < 2 || head[3] > 4) return 0;
        const version = head[3];
        const end = start + 10 + safe(head, 6);
        const behind = end + (head[5] & 0x10 ? 10 : 0);
        let source = reader;
        let offset = start + 10;
        let stop = end;
        if (head[5] & 0x80 && version < 4) {
            source = bytesReader(removeUnsync(await reader.get(offset, Math.min(MAX_TAG, end - offset))));
            offset = 0;
            stop = source.size;
        }
        if (head[5] & 0x40) {
            const size = await source.get(offset, 4);
            offset += version === 4 ? safe(size, 0) : 4 + u32(size, 0);
        }
        const width = version === 2 ? 6 : 10;
        while (offset + width < stop) {
            const frame = await source.get(offset, width);
            const id = latin1(frame, 0, version === 2 ? 3 : 4);
            if (!/^[A-Z][A-Z0-9]{2,3}$/.test(id)) break;
            const size = version === 2 ? u24(frame, 3) : version === 4 ? safe(frame, 4) : u32(frame, 4);
            const flags = version === 2 ? 0 : u16(frame, 8);
            let at = offset + width;
            offset = at + size;
            const picture = id === 'APIC' || id === 'PIC';
            const known = TEXT_FRAMES[id] || id === 'TXXX' || id === 'TXX' || (want.lyrics && (id === 'USLT' || id === 'ULT' || id === 'SYLT'));
            if (!size || (picture ? !want.picture || size > MAX_PICTURE : !known || size > 2 * 1024 * 1024)) continue;
            // Compressed and encrypted frames stay closed.
            if (flags & (version === 4 ? 0x000c : 0x00c0)) continue;
            const extra = version === 4 && flags & 0x0001 ? 4 : 0;
            let data = await source.get(at + extra, Math.min(size - extra, stop - at - extra));
            if (version === 4 && flags & 0x0002) data = removeUnsync(data);
            readFrame(result, id, data);
        }
        return behind;
    }

    function parseID3v1(bytes, result) {
        if (bytes.length < 128 || latin1(bytes, bytes.length - 128, 3) !== 'TAG') return;
        const at = bytes.length - 128;
        [['title', 3, 30], ['artist', 33, 30], ['album', 63, 30], ['year', 93, 4]].forEach(([field, from, length]) => put(result, field, latin1(bytes, at + from, length)));
        if (!bytes[at + 125] && bytes[at + 126]) put(result, 'track', String(bytes[at + 126]));
    }

    const RATES_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
    const RATES_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];

    async function readMpeg(reader, start, result) {
        const head = await reader.get(start, 4096);
        for (let i = 0; i + 4 < head.length; i++) {
            if (head[i] !== 0xff || (head[i + 1] & 0xe0) !== 0xe0) continue;
            const version = (head[i + 1] >> 3) & 3;
            const layer = (head[i + 1] >> 1) & 3;
            const rate = (head[i + 2] >> 2) & 3;
            if (version === 1 || rate === 3 || (head[i + 2] >> 4) === 15) continue;
            const info = result.info;
            if (layer === 0) {
                info.codec = 'AAC';
                info.sampleRate = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000][(head[i + 2] >> 2) & 15] || 0;
                return;
            }
            info.codec = 'MP3';
            info.sampleRate = [44100, 48000, 32000][rate] / (version === 3 ? 1 : version === 2 ? 2 : 4);
            info.channels = head[i + 3] >> 6 === 3 ? 1 : 2;
            if (layer !== 1) return;
            // Variable bit rates carry a frame count in the first frame.
            const samples = version === 3 ? 1152 : 576;
            const at = i + 4 + (version === 3 ? (info.channels === 1 ? 17 : 32) : (info.channels === 1 ? 9 : 17));
            const mark = latin1(head, at, 4);
            if ((mark === 'Xing' || mark === 'Info') && head[at + 7] & 1) info.duration = u32(head, at + 8) * samples / info.sampleRate;
            else {
                const kbit = (version === 3 ? RATES_V1 : RATES_V2)[head[i + 2] >> 4];
                if (kbit) info.duration = (reader.size - start) * 8 / (kbit * 1000);
            }
            return;
        }
    }

    // ---- Vorbis comments, FLAC, Ogg --------------------------------------------------

    function readPictureBlock(result, b) {
        const type = u32(b, 0);
        const mimeLength = u32(b, 4);
        let at = 8 + mimeLength;
        at += 4 + u32(b, at) + 16;
        putPicture(result, latin1(b, 8, mimeLength), b.subarray(at + 4, at + 4 + u32(b, at)), type);
    }

    function readComments(result, b, start, want) {
        let at = start + 4 + l32(b, start);
        const count = l32(b, at);
        at += 4;
        for (let i = 0; i < count && at + 4 <= b.length; i++) {
            const length = l32(b, at);
            const entry = b.subarray(at + 4, at + 4 + length);
            at += 4 + length;
            const cut = entry.indexOf(61);
            if (cut < 1) continue;
            const name = latin1(entry, 0, cut).toUpperCase();
            const value = entry.subarray(cut + 1);
            if (COMMENT_FIELDS[name]) {
                if (COMMENT_FIELDS[name] !== 'lyrics' || want.lyrics) put(result, COMMENT_FIELDS[name], decode('utf-8', value));
            } else if (name === 'REPLAYGAIN_TRACK_GAIN') result.gain = gainOf(latin1(value, 0, value.length));
            else if (name === 'R128_TRACK_GAIN') result.gain = Number(latin1(value, 0, value.length)) / 256 + 5;
            else if (name === 'METADATA_BLOCK_PICTURE' && want.picture && value.length < MAX_PICTURE * 1.4) {
                try {
                    const raw = atob(latin1(value, 0, value.length));
                    readPictureBlock(result, Uint8Array.from(raw, c => c.charCodeAt(0)));
                } catch (_) { /* damaged picture */ }
            }
        }
    }

    async function readFlac(reader, start, result, want) {
        let offset = start + 4;
        for (let i = 0; i < 64; i++) {
            const head = await reader.get(offset, 4);
            if (head.length < 4) return;
            const type = head[0] & 0x7f;
            const size = u24(head, 1);
            offset += 4;
            if (type === 0) {
                const b = await reader.get(offset, 34);
                result.info.sampleRate = u24(b, 10) >> 4;
                result.info.channels = ((b[12] >> 1) & 7) + 1;
                result.info.bits = (((b[12] & 1) << 4) | (b[13] >> 4)) + 1;
                const samples = (b[13] & 15) * 4294967296 + u32(b, 14);
                if (samples && result.info.sampleRate) result.info.duration = samples / result.info.sampleRate;
            } else if (type === 4 && size < MAX_TAG) readComments(result, await reader.get(offset, size), 0, want);
            else if (type === 6 && want.picture && size < MAX_PICTURE) readPictureBlock(result, await reader.get(offset, size));
            if (head[0] & 0x80) return;
            offset += size;
        }
    }

    async function readOgg(reader, result, want) {
        // The second packet holds the comments; it may span many pages.
        const parts = [];
        let offset = 0;
        let packet = 0;
        let size = 0;
        while (size < MAX_TAG) {
            const head = await reader.get(offset, 282);
            if (head.length < 28 || latin1(head, 0, 4) !== 'OggS') break;
            const segments = head[26];
            let at = offset + 27 + segments;
            let run = 0;
            for (let i = 0; i < segments; i++) {
                run += head[27 + i];
                if (head[27 + i] === 255 && i < segments - 1) continue;
                if (packet === 0 && head[27 + i] < 255) {
                    const id = await reader.get(at, run);
                    if (latin1(id, 0, 8) === 'OpusHead') { result.info.codec = 'Opus'; result.info.channels = id[9]; result.info.sampleRate = 48000; }
                    else if (latin1(id, 1, 6) === 'vorbis') { result.info.codec = 'Vorbis'; result.info.channels = id[11]; result.info.sampleRate = l32(id, 12); }
                    else if (latin1(id, 1, 4) === 'FLAC') result.info.codec = 'FLAC';
                } else if (packet === 1) {
                    parts.push(await reader.get(at, run));
                    size += run;
                }
                at += run;
                run = 0;
                if (head[27 + i] < 255) packet += 1;
                if (packet > 1) break;
            }
            if (packet > 1) break;
            offset = at;
        }
        const b = new Uint8Array(size);
        let at = 0;
        parts.forEach(part => { b.set(part, at); at += part.length; });
        if (latin1(b, 0, 8) === 'OpusTags') readComments(result, b, 8, want);
        else if (latin1(b, 1, 6) === 'vorbis') readComments(result, b, 7, want);
        else if ((b[0] & 0x7f) === 4) readComments(result, b, 4, want);
        // The last page knows how many samples were written.
        const from = Math.max(0, reader.size - 65307);
        const tail = await reader.get(from, reader.size - from);
        for (let i = tail.length - 27; i >= 0; i--) {
            if (tail[i] !== 0x4f || latin1(tail, i, 4) !== 'OggS') continue;
            const samples = l32(tail, i + 6) + l32(tail, i + 10) * 4294967296;
            if (result.info.sampleRate && samples < 1e13) result.info.duration = samples / result.info.sampleRate;
            break;
        }
    }

    // ---- MP4 --------------------------------------------------------------------------

    async function eachAtom(reader, start, end, visit) {
        let offset = start;
        for (let i = 0; i < 4096 && offset + 8 <= end; i++) {
            const head = await reader.get(offset, 16);
            if (head.length < 8) return;
            let size = u32(head, 0);
            let width = 8;
            if (size === 1) { size = u32(head, 8) * 4294967296 + u32(head, 12); width = 16; }
            if (size === 0) size = end - offset;
            if (size < width) return;
            if (await visit(latin1(head, 4, 4), offset + width, Math.min(end, offset + size)) === false) return;
            offset += size;
        }
    }

    async function readMp4(reader, result, want) {
        const data = async (start, end) => {
            let found = null;
            await eachAtom(reader, start, end, async (name, from, to) => {
                if (name !== 'data' || to - from > MAX_PICTURE) return true;
                found = (await reader.get(from + 8, to - from - 8));
                return false;
            });
            return found;
        };
        const item = async (name, from, to) => {
            if (ATOMS[name]) {
                if (name.slice(1) === 'lyr' && !want.lyrics) return;
                put(result, ATOMS[name], decode('utf-8', await data(from, to) || new Uint8Array(0)));
            } else if (name === 'trkn' || name === 'disk') {
                const b = await data(from, to);
                if (b && b.length >= 4) put(result, name === 'trkn' ? 'track' : 'disc', String(u16(b, 2) || ''));
            } else if (name === 'covr' && want.picture) putPicture(result, 'image/jpeg', await data(from, to), 3);
            else if (name === '----') {
                let label = '';
                await eachAtom(reader, from, to, async (part, a, b) => {
                    if (part === 'name') label = decode('utf-8', await reader.get(a + 4, b - a - 4)).toUpperCase();
                    if (part === 'data' && label === 'REPLAYGAIN_TRACK_GAIN') result.gain = gainOf(decode('utf-8', await reader.get(a + 8, b - a - 8)));
                    if (part === 'data' && label === 'LYRICS' && want.lyrics) put(result, 'lyrics', decode('utf-8', await reader.get(a + 8, b - a - 8)));
                });
            }
        };
        const walk = async (start, end, path) => eachAtom(reader, start, end, async (name, from, to) => {
            if (path === '' && name === 'moov') { await walk(from, to, 'moov'); return false; }
            if (path === 'moov' && name === 'mvhd') {
                const b = await reader.get(from, 32);
                const long = b[0] === 1;
                const scale = u32(b, long ? 20 : 12);
                const length = long ? u32(b, 24) * 4294967296 + u32(b, 28) : u32(b, 16);
                if (scale && length) result.info.duration = length / scale;
            }
            if ((path === 'moov' && (name === 'udta' || name === 'trak')) || (path === 'trak' && name === 'mdia') || (path === 'mdia' && name === 'minf') || (path === 'minf' && name === 'stbl')) await walk(from, to, name);
            if (path === 'stbl' && name === 'stsd') {
                const b = await reader.get(from + 8, 36);
                const kind = latin1(b, 4, 4);
                if (kind === 'mp4a' || kind === 'alac') {
                    result.info.codec = kind === 'alac' ? 'ALAC' : 'AAC';
                    result.info.channels = u16(b, 24);
                    if (kind === 'alac') result.info.bits = u16(b, 26);
                    result.info.sampleRate = u16(b, 32);
                }
            }
            if (path === 'udta' && name === 'meta') await walk(from + 4, to, 'meta');
            if (path === 'meta' && name === 'ilst') await eachAtom(reader, from, to, async (entry, a, b) => { await item(entry, a, b); });
            return true;
        });
        await walk(0, reader.size, '');
    }

    // ---- RIFF and AIFF --------------------------------------------------------------------

    async function readChunks(reader, result, want, little) {
        let offset = 12;
        let bytesPerSecond = 0;
        for (let i = 0; i < 64 && offset + 8 <= reader.size; i++) {
            const head = await reader.get(offset, 12);
            const id = latin1(head, 0, 4);
            const size = little ? l32(head, 4) : u32(head, 4);
            const at = offset + 8;
            if (id === 'fmt ') {
                const b = await reader.get(at, 16);
                result.info.channels = b[2];
                result.info.sampleRate = l32(b, 4);
                bytesPerSecond = l32(b, 8);
                result.info.bits = b[14];
            } else if (id === 'data' && bytesPerSecond) result.info.duration = size / bytesPerSecond;
            else if (id === 'COMM') {
                const b = await reader.get(at, 18);
                result.info.channels = u16(b, 0);
                result.info.bits = u16(b, 6);
                // 80-bit float; sample rates are whole numbers below 2^32.
                result.info.sampleRate = u32(b, 10) >>> (16414 - (u16(b, 8) & 0x7fff));
                if (result.info.sampleRate) result.info.duration = u32(b, 2) / result.info.sampleRate;
            } else if (id.toUpperCase() === 'ID3 ') await readID3v2(reader, at, result, want);
            else if (id === 'LIST' && latin1(head, 8, 4) === 'INFO' && size < MAX_TAG) {
                const b = await reader.get(at + 4, size - 4);
                for (let p = 0; p + 8 <= b.length;) {
                    const length = l32(b, p + 4);
                    const field = INFO_CHUNKS[latin1(b, p, 4)];
                    if (field) put(result, field, decode('utf-8', b.subarray(p + 8, p + 8 + length)));
                    p += 8 + length + (length & 1);
                }
            }
            offset = at + size + (size & 1);
        }
    }

    // ---- entry ------------------------------------------------------------------------------

    async function parse(reader, options) {
        const want = Object.assign({ picture: true, lyrics: true }, options);
        const result = emptyResult();
        const head = await reader.get(0, 12);
        if (head.length < 12) return finish(result);
        const kind = latin1(head, 0, 4);
        if (kind === 'OggS') await readOgg(reader, result, want);
        else if (latin1(head, 4, 4) === 'ftyp') await readMp4(reader, result, want);
        else if (kind === 'RIFF') { result.info.codec = 'WAV'; await readChunks(reader, result, want, true); }
        else if (kind === 'FORM') { result.info.codec = 'AIFF'; await readChunks(reader, result, want, false); }
        else {
            const start = await readID3v2(reader, 0, result, want);
            if (latin1(await reader.get(start, 4), 0, 4) === 'fLaC') {
                result.info.codec = 'FLAC';
                await readFlac(reader, start, result, want);
            } else {
                await readMpeg(reader, start, result);
                if (!result.tags.title && reader.size > 128) parseID3v1(await reader.get(reader.size - 128, 128), result);
            }
        }
        return finish(result);
    }

    // Reads one file. options: { signal, picture, lyrics }. Returns null when
    // the file cannot be read; a file without tags still reports its format.
    async function read(url, options) {
        if (!url) return null;
        const opts = options || {};
        const reader = urlReader(url, opts.signal);
        try {
            const result = await parse(reader, { picture: opts.picture !== false, lyrics: opts.lyrics !== false });
            result.size = reader.size;
            return result;
        } catch (_) {
            return null;
        }
    }

    const api = Object.freeze({ read, parse, bytesReader, readID3v2, parseID3v1 });
    rootScope.AudioPlayerTags = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
