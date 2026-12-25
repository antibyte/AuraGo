/* Files that are no text to edit: which view shows them, what their first bytes say they are, the rows of the hex view, the
   first part of a long text, and the arithmetic of zooming a picture. Pure functions without DOM access and without texts.
   Runs in the code-studio bundle (window.CodeStudioViewerModel) and under node (viewer-model.test.cjs). */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioViewerModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const MIB = 1024 * 1024;
    const LIMITS = Object.freeze({
        self: 32 * MIB,        // is fetched as soon as its tab opens
        most: 512 * MIB,       // is fetched after a click; above it there is only the download
        bytes: 64 * 1024,      // the hex view reads this much of a file
        text: MIB              // the first part of a long text
    });

    // View and type by the ending. The type goes to the browser with the bytes: a file never says itself what it is run as.
    const TYPES = Object.freeze({
        png: ['picture', 'image/png'], apng: ['picture', 'image/apng'], jpg: ['picture', 'image/jpeg'], jpeg: ['picture', 'image/jpeg'], jfif: ['picture', 'image/jpeg'],
        gif: ['picture', 'image/gif'], webp: ['picture', 'image/webp'], avif: ['picture', 'image/avif'], bmp: ['picture', 'image/bmp'],
        ico: ['picture', 'image/x-icon'], cur: ['picture', 'image/x-icon'], svg: ['picture', 'image/svg+xml'],
        mp3: ['audio', 'audio/mpeg'], wav: ['audio', 'audio/wav'], ogg: ['audio', 'audio/ogg'], oga: ['audio', 'audio/ogg'], opus: ['audio', 'audio/ogg'],
        flac: ['audio', 'audio/flac'], m4a: ['audio', 'audio/mp4'], aac: ['audio', 'audio/aac'], weba: ['audio', 'audio/webm'],
        mp4: ['video', 'video/mp4'], m4v: ['video', 'video/mp4'], webm: ['video', 'video/webm'], ogv: ['video', 'video/ogg'], mov: ['video', 'video/quicktime'],
        pdf: ['pdf', 'application/pdf']
    });

    const BESIDE = Object.freeze({ md: 'markdown', markdown: 'markdown', mdown: 'markdown', mkd: 'markdown', csv: 'table', tsv: 'table', tab: 'table', svg: 'picture' });

    function extensionOf(path) {
        const name = String(path || '').split('/').pop().toLowerCase();
        const at = name.lastIndexOf('.');
        return at > 0 ? name.slice(at + 1) : '';
    }

    // { view, mime } for a file that opens in a view of its own, else null.
    function viewOf(path) {
        const extension = extensionOf(path);
        if (!Object.hasOwn(TYPES, extension)) return null;
        const [view, mime] = TYPES[extension];
        return { view, mime };
    }

    // A picture that is written as text: it has both, the picture and the source.
    function hasSource(path) { return extensionOf(path) === 'svg'; }

    // What can stand beside the text of a file: 'markdown', 'table', 'picture' or ''.
    function besideOf(path) {
        const extension = extensionOf(path);
        return Object.hasOwn(BESIDE, extension) ? BESIDE[extension] : '';
    }

    /* ---- What a file is ---- */

    const ASCII = text => Array.from(text, letter => letter.charCodeAt(0));
    // [name, offset, bytes]. The first one that fits wins.
    const SIGNS = [
        ['png', 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]], ['jpeg', 0, [0xff, 0xd8, 0xff]], ['gif', 0, ASCII('GIF8')], ['pdf', 0, ASCII('%PDF-')],
        ['elf', 0, [0x7f, 0x45, 0x4c, 0x46]], ['wasm', 0, [0x00, 0x61, 0x73, 0x6d]], ['sqlite', 0, ASCII('SQLite format 3')], ['gzip', 0, [0x1f, 0x8b]],
        ['zstd', 0, [0x28, 0xb5, 0x2f, 0xfd]], ['xz', 0, [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00]], ['bzip2', 0, ASCII('BZh')], ['7z', 0, [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]],
        ['rar', 0, ASCII('Rar!')], ['tar', 257, ASCII('ustar')], ['woff', 0, ASCII('wOFF')], ['woff', 0, ASCII('wOF2')], ['font', 0, ASCII('OTTO')], ['font', 0, [0x00, 0x01, 0x00, 0x00, 0x00]],
        ['matroska', 0, [0x1a, 0x45, 0xdf, 0xa3]], ['ogg', 0, ASCII('OggS')], ['flac', 0, ASCII('fLaC')], ['mp3', 0, ASCII('ID3')], ['midi', 0, ASCII('MThd')],
        ['tiff', 0, [0x49, 0x49, 0x2a, 0x00]], ['tiff', 0, [0x4d, 0x4d, 0x00, 0x2a]], ['psd', 0, ASCII('8BPS')], ['bmp', 0, ASCII('BM')], ['glb', 0, ASCII('glTF')],
        ['ico', 0, [0x00, 0x00, 0x01, 0x00]], ['ico', 0, [0x00, 0x00, 0x02, 0x00]], ['pickle', 0, [0x80, 0x04, 0x95]], ['pickle', 0, [0x80, 0x05, 0x95]],
        ['gitindex', 0, ASCII('DIRC')], ['gitpack', 0, ASCII('PACK')], ['npy', 0, [0x93, 0x4e, 0x55, 0x4d, 0x50, 0x59]], ['deb', 0, ASCII('!<arch>\ndebian')], ['archive', 0, ASCII('!<arch>')],
        ['macho', 0, [0xcf, 0xfa, 0xed, 0xfe]], ['macho', 0, [0xce, 0xfa, 0xed, 0xfe]], ['parquet', 0, ASCII('PAR1')], ['mp3', 0, [0xff, 0xfb]], ['mp3', 0, [0xff, 0xf3]]
    ];
    // What a container is by the ending: it says more than "ZIP archive".
    const ZIP_NAMES = { docx: 'word', xlsx: 'sheet', pptx: 'slides', odt: 'word', ods: 'sheet', odp: 'slides', jar: 'java', war: 'java', apk: 'android', epub: 'book', whl: 'python', pt: 'model', npz: 'npy' };
    const NAMED = { pyc: 'pyc', pyo: 'pyc', o: 'object', obj: 'object', a: 'archive', lib: 'archive', bin: '', dat: '', db: '', ttf: 'font', otf: 'font', safetensors: 'model', gguf: 'model', onnx: 'model' };
    const VIEWS = {
        png: 'image/png', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon',
        mp3: 'audio/mpeg', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg', m4a: 'audio/mp4', mp4: 'video/mp4', webm: 'video/webm', pdf: 'application/pdf'
    };

    function startsWith(bytes, offset, sign) {
        return bytes.length >= offset + sign.length && sign.every((value, index) => bytes[offset + index] === value);
    }

    function wordAt(bytes, offset, length = 4) { return String.fromCharCode(...bytes.subarray(offset, offset + length)); }

    function signOf(bytes, path) {
        if (startsWith(bytes, 0, ASCII('RIFF'))) return { 'WEBP': 'webp', 'WAVE': 'wav', 'AVI ': 'avi' }[wordAt(bytes, 8)] || '';
        if (wordAt(bytes, 4) === 'ftyp') {
            const brand = wordAt(bytes, 8);
            return /^avi[fs]$/.test(brand) ? 'avif' : /^(heic|heix|mif1|hevc)$/.test(brand) ? 'heic' : brand === 'M4A ' ? 'm4a' : 'mp4';
        }
        if (startsWith(bytes, 0, ASCII('PK')) && [0x03, 0x05].includes(bytes[2])) return ZIP_NAMES[extensionOf(path)] || 'zip';
        if (startsWith(bytes, 0, ASCII('MZ'))) {
            const at = bytes.length >= 64 ? bytes[60] | bytes[61] << 8 | bytes[62] << 16 : 0;
            if (extensionOf(path) === 'dll') return 'dll';
            return startsWith(bytes, at, [0x50, 0x45, 0, 0]) || !at ? 'exe' : '';
        }
        // A Java class and a program of macOS for several processors begin alike. The second number tells them apart.
        if (startsWith(bytes, 0, [0xca, 0xfe, 0xba, 0xbe])) return (bytes[6] << 8 | bytes[7]) >= 45 ? 'class' : 'macho';
        const found = SIGNS.find(([, offset, sign]) => startsWith(bytes, offset, sign));
        if (found && found[0] === 'matroska') return /webm/.test(wordAt(bytes, 0, Math.min(64, bytes.length))) ? 'webm' : 'matroska';
        return found ? found[0] : '';
    }

    // A text in another encoding than UTF-8: 'utf-16le', 'utf-16be', 'windows-1252' or ''.
    function encodingOf(bytes) {
        if (startsWith(bytes, 0, [0xff, 0xfe]) && !startsWith(bytes, 2, [0, 0])) return 'utf-16le';
        if (startsWith(bytes, 0, [0xfe, 0xff])) return 'utf-16be';
        const sample = bytes.subarray(0, 8192);
        if (!sample.length) return '';
        let strange = 0;
        for (const value of sample) {
            if (value === 0) return '';
            if ((value < 32 && ![9, 10, 12, 13, 27].includes(value)) || value === 127) strange += 1;
        }
        return strange * 100 <= sample.length ? 'windows-1252' : '';
    }

    // { name, view, mime, encoding } from the first bytes: name is '' when nothing is known, view and mime are there when a
    // view of its own can show the file although its ending does not say so, encoding when it is a text after all.
    function sniff(bytes, path) {
        const sign = signOf(bytes, path);
        const mime = VIEWS[sign] || '';
        const view = mime ? { image: 'picture', audio: 'audio', video: 'video' }[mime.split('/')[0]] || 'pdf' : '';
        const encoding = sign ? '' : encodingOf(bytes);
        return { name: sign || (encoding ? 'text' : NAMED[extensionOf(path)] || ''), view, mime, encoding };
    }

    /* ---- Bytes and texts ---- */

    const hex = (value, digits) => value.toString(16).toUpperCase().padStart(digits, '0');

    function hexRowCount(length, columns) { return Math.ceil(length / columns); }

    // One row of the hex view: { offset, values: ['4F', ...], text }. Bytes that are no letter stand as a dot.
    function hexRow(bytes, row, columns, digits = 8) {
        const part = bytes.subarray(row * columns, (row + 1) * columns);
        return {
            offset: hex(row * columns, digits),
            values: Array.from(part, value => hex(value, 2)),
            text: Array.from(part, value => (value > 31 && value < 127 ? String.fromCharCode(value) : '.')).join('')
        };
    }

    // The text of the first bytes of a file. Of a file that goes on only whole lines are taken, and never half a letter.
    function firstText(bytes, complete, encoding = 'utf-8') {
        let end = bytes.length;
        if (!complete) {
            const line = encoding.startsWith('utf-16') ? -1 : bytes.lastIndexOf(10);
            if (line > 0) end = line + 1;
            else if (encoding === 'utf-8') {
                // Back to the first byte of the letter that was cut; without that the end could show a stray sign.
                let at = end - 1;
                while (at > 0 && end - at < 4 && (bytes[at] & 0xc0) === 0x80) at -= 1;
                const needs = bytes[at] >= 0xf0 ? 4 : bytes[at] >= 0xe0 ? 3 : bytes[at] >= 0xc0 ? 2 : 1;
                if (end - at < needs) end = at;
            } else if (encoding.startsWith('utf-16')) end -= end % 2;
        }
        return { text: new TextDecoder(encoding).decode(bytes.subarray(0, end)), bytes: end };
    }

    /* ---- Pictures ---- */

    const ZOOM = Object.freeze({ least: 0.02, most: 64, side: 200000 });
    const STEPS = [0.02, 0.05, 0.1, 0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64];

    // The size an SVG says it has: { width, height, fixed }, null when it says nothing. fixed: false for one that only has a
    // viewBox; the browser would make some size up for it.
    function svgSize(text) {
        const tag = /<svg\b(?:[^>"']|"[^"]*"|'[^']*')*>/i.exec(String(text || '').slice(0, 65536));
        if (!tag) return null;
        const value = name => { const found = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag[0]); return found ? found[1] !== undefined ? found[1] : found[2] : ''; };
        const UNITS = { '': 1, px: 1, pt: 4 / 3, pc: 16, in: 96, cm: 96 / 2.54, mm: 96 / 25.4, em: 16, ex: 8 };
        const length = text => { const found = /^\s*(\d*\.?\d+(?:e[+-]?\d+)?)\s*([a-z]*)\s*$/i.exec(text); return found && Object.hasOwn(UNITS, found[2].toLowerCase()) ? Number(found[1]) * UNITS[found[2].toLowerCase()] : 0; };
        const [, , boxWidth = 0, boxHeight = 0] = value('viewBox').trim().split(/[\s,]+/).map(Number).map(number => (Number.isFinite(number) ? number : 0));
        const width = length(value('width')), height = length(value('height'));
        if (width && height) return { width, height, fixed: true };
        if (!(boxWidth > 0 && boxHeight > 0)) return null;
        if (width) return { width, height: width * boxHeight / boxWidth, fixed: true };
        if (height) return { width: height * boxWidth / boxHeight, height, fixed: true };
        return { width: boxWidth, height: boxHeight, fixed: false };
    }

    function clampZoom(zoom, size) {
        const side = Math.max(size.width, size.height, 1);
        const most = Math.min(ZOOM.most, Math.max(1, ZOOM.side / side));
        return Math.min(most, Math.max(ZOOM.least, zoom));
    }

    // The zoom at which the whole picture is seen. A picture that is smaller than the room keeps its size.
    function fitZoom(size, room, grow = false) {
        if (!(size.width > 0 && size.height > 0 && room.width > 0 && room.height > 0)) return 1;
        const zoom = Math.min(room.width / size.width, room.height / size.height);
        return clampZoom(grow ? zoom : Math.min(1, zoom), size);
    }

    // The next step in a direction. A zoom between two steps goes to the nearer one in that direction.
    function stepZoom(zoom, direction, size) {
        const next = direction > 0 ? STEPS.find(step => step > zoom * 1.001) : [...STEPS].reverse().find(step => step < zoom * 0.999);
        return clampZoom(next || zoom, size);
    }

    // A turn of the wheel or of two fingers on a trackpad, evenly in both directions.
    function wheelZoom(zoom, delta, size) {
        return clampZoom(zoom * Math.exp(-Math.max(-120, Math.min(120, delta)) / 320), size);
    }

    // Where the picture has to stand after a change of the zoom, so that the point under the pointer stays there. place is the
    // left upper corner of the picture seen from the corner of the room, point is seen from there too.
    function zoomAt(place, point, zoom, next) {
        const factor = next / zoom;
        return { x: point.x - (point.x - place.x) * factor, y: point.y - (point.y - place.y) * factor };
    }

    // Keeps a picture in its room: a small one stands in the middle, a large one leaves no gap at an edge.
    function settle(place, size, room) {
        const axis = (at, length, space) => (length <= space ? (space - length) / 2 : Math.min(0, Math.max(space - length, at)));
        return { x: axis(place.x, size.width, room.width), y: axis(place.y, size.height, room.height) };
    }

    return {
        LIMITS, ZOOM, extensionOf, viewOf, hasSource, besideOf, sniff, encodingOf, hexRowCount, hexRow, firstText,
        svgSize, clampZoom, fitZoom, stepZoom, wheelZoom, zoomAt, settle
    };
});
