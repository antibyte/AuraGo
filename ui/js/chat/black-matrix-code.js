/* The signs of the Black Matrix chat theme: an own angular script next to digits, letters and brackets.
   Draws them at the exact size of a cell, sorts them by their ink and spells words for the rain. Painting: black-matrix-world.js. */
(function () {
    'use strict';

    const COLUMNS = 16, ROWS = 8, LEVELS = 8, VARIANTS = 16;
    const WORDS_WIDE = 256, WORDS_HIGH = 128;
    // Own script: strokes on a field of 4 by 6, every pair of digits is a corner.
    const STROKES = [
        '0141 2125 2504', '0040 4043 4306', '1016 1242 4244', '0040 2023 0343 2306', '0141 3136 0536', '0040 4006 2446', '2006 2246', '0242 0444 1016 1636',
        '0006 0040 4042 0242', '0141 0104 0444 4446', '2026 0141 0444', '1013 3033 0545 2526', '0020 2026 2646 4644', '0440 0046', '0242 2206 2246 2022', '0040 0343 0646 4346',
        '0040 0004 0424 2426', '4001 0141 4145 4506', '1030 3033 0343 1316', '0040 1016 1444 4446', '0205 0545 4542 2024', '3006 1242', '0141 1115 3135 1535', '0040 2024 0444 0406',
        '4004 0446 4642', '0141 4104 0446', '0030 3036 0333 0636', '2002 0242 4246 2226', '0101 4141 1316 3336 1333', '0343 2006 2046', '0646 0621 2141 2125', '0040 0002 4042 2226',
        '1016 0232 3230 0535', '0141 2106 2446', '0024 2440 2426', '0343 0301 4346 2126', '0040 4046 1214 1434', '0006 0636 3632 0333', '4000 0046 4606 0604', '2021 0242 0205 4245 2326'
    ];
    const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜß0123456789';
    const POINTS = ".,:;-_=+*/\\|<>{}[]()#@%&!?'\"^~$";
    const TYPED = LETTERS + POINTS, OWN = TYPED.length + 1;                       // slot 0 stays empty, the own script follows the typed signs
    const PLAIN = { 'À': 'A', 'Á': 'A', 'Â': 'A', 'Ã': 'A', 'Å': 'A', 'Æ': 'E', 'Ç': 'C', 'È': 'E', 'É': 'E', 'Ê': 'E', 'Ë': 'E', 'Ì': 'I', 'Í': 'I', 'Î': 'I', 'Ï': 'I', 'Ñ': 'N', 'Ò': 'O', 'Ó': 'O', 'Ô': 'O', 'Õ': 'O', 'Ø': 'O', 'Ù': 'U', 'Ú': 'U', 'Û': 'U', 'Ý': 'Y' };

    /* Place of a character. Scripts without a drawing of their own are written in the signs of the theme. */
    function slotOf(char) {
        const at = TYPED.indexOf(char);
        if (at >= 0) return at + 1;
        const plain = PLAIN[char];
        if (plain) return TYPED.indexOf(plain) + 1;
        return char.trim() ? OWN + char.codePointAt(0) % STROKES.length : 0;
    }
    /* Words as rows of slots, at most `most` signs long. */
    function spell(text, most) {
        const words = [];
        for (const word of String(text || '').toUpperCase().replace(/SS(?=\s|$)/g, 'SS').split(/\s+/)) {
            const slots = Array.from(word).slice(0, most).map(slotOf).filter(Boolean);
            if (slots.length) words.push(slots);
        }
        return words;
    }

    /* All signs, white on nothing, each exactly one cell large. */
    function atlas(width, height, font) {
        const canvas = document.createElement('canvas'), wide = canvas.width = width * COLUMNS, high = canvas.height = height * ROWS, ctx = canvas.getContext('2d', { willReadFrequently: true });
        const size = Math.min(height * 0.80, width * 1.52), put = slot => [slot % COLUMNS * width, Math.floor(slot / COLUMNS) * height];
        ctx.fillStyle = ctx.strokeStyle = '#fff';
        ctx.font = '600 ' + size.toFixed(2) + 'px ' + font;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        const boxed = (slot, draw) => { const [x, y] = put(slot); ctx.save(); ctx.beginPath(); ctx.rect(x, y, width, height); ctx.clip(); ctx.translate(x, y); draw(); ctx.restore(); };
        Array.from(TYPED).forEach((char, i) => boxed(i + 1, () => ctx.fillText(char, width / 2, height * 0.76)));
        const left = width * 0.17, top = height * 0.17, stepX = width * 0.66 / 4, stepY = height * 0.64 / 6;
        ctx.lineWidth = Math.max(1, width * 0.115);
        ctx.lineCap = 'square';
        ctx.lineJoin = 'miter';
        const snap = v => ctx.lineWidth < 2.2 ? Math.round(v - 0.5) + 0.5 : v;     // hairlines stand on whole pixels
        STROKES.forEach((sign, i) => boxed(OWN + i, () => {
            ctx.beginPath();
            for (const line of sign.split(' ')) for (let k = 0; k < line.length; k += 2) ctx[k ? 'lineTo' : 'moveTo'](snap(left + stepX * line[k]), snap(top + stepY * line[k + 1]));
            ctx.stroke();
        }));
        // How much ink has every sign?
        const pixels = ctx.getImageData(0, 0, wide, high).data, ink = [];
        for (let slot = 1; slot < OWN + STROKES.length; slot++) {
            const [x, y] = put(slot);
            let sum = 0;
            for (let row = y; row < y + height; row++) for (let at = (row * wide + x) * 4 + 3, end = at + width * 4; at < end; at += 4) sum += pixels[at];
            ink.push([slot, sum / 255 / width / height]);
        }
        ink.sort((a, b) => a[1] - b[1]);
        // One row per level of light: the darkest is empty, then dots, thin signs and dense signs.
        const ramp = new Uint8Array(VARIANTS * LEVELS), share = ink.length / (LEVELS - 1);
        for (let level = 1; level < LEVELS; level++) {
            const from = Math.floor((level - 1) * share), many = Math.max(1, Math.floor(level * share) - from);
            for (let i = 0; i < VARIANTS; i++) ramp[level * VARIANTS + i] = ink[from + i % many][0];
        }
        return { canvas, ramp, ink };
    }

    /* The sheet of words the rain carries: one column of signs per column of rain, 0 stays free for any sign. */
    function sheet() {
        const signs = new Uint8Array(WORDS_WIDE * WORDS_HIGH);
        let next = 0;
        return {
            signs, wide: WORDS_WIDE, high: WORDS_HIGH,
            /* Writes words into `columns` columns, from top to bottom with gaps between them. */
            write(words, columns) {
                if (!words.length) return;
                for (let c = 0; c < columns; c++) {
                    const column = next = (next + 97) % WORDS_WIDE;                // a step without a common divisor visits every column
                    for (let row = 0; row < WORDS_HIGH; row++) signs[row * WORDS_WIDE + column] = 0;
                    for (let row = 1 + column % 5, i = c; row < WORDS_HIGH; i++) {
                        const word = words[i % words.length];
                        for (const slot of word) if (row < WORDS_HIGH) signs[row++ * WORDS_WIDE + column] = slot;
                        row += 3 + (column + i * 7) % 6;
                    }
                }
            }
        };
    }

    window.AuraMatrixCode = { atlas, spell, slotOf, sheet, COLUMNS, ROWS, LEVELS, VARIANTS, SIGNS: OWN + STROKES.length };
})();
