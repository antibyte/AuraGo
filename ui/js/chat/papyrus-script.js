/* Hieroglyphs of the Papyrus chat theme: turns words into signs, sets them in columns and writes them one after another.
   Every sign is a genuine one-consonant sign or a determinative; they look to the left, so a text reads from left to right.
   The text itself never leaves the page and is not kept. Used by papyrus-scene.js. */
(function () {
    'use strict';

    const SCALE = 0.54, WIDE = 64, GAP = 6, NEXT = 10, PACE = 0.30, GOLD = [0.94, 0.71, 0.25];
    const LETTERS = { a: 'a', b: 'b', c: 'k', d: 'd', e: 'i', f: 'f', g: 'g', h: 'h', i: 'i', j: 'j', k: 'k', l: 'l', m: 'm', n: 'n', o: 'o', p: 'p', q: 'q', r: 'r', s: 's', t: 't', u: 'u', v: 'f', w: 'u', x: 'ks', y: 'ii', z: 'z' };
    const PAIRS = [['sch', ['sh']], ['sh', ['sh']], ['ch', ['kh']], ['th', ['tj']], ['ph', ['f']], ['aa', ['aa']], ['hh', ['hh']]];
    const OTHERS = ['a', 'b', 'd', 'aa', 'i', 'f', 'g', 'h', 'hh', 'j', 'k', 'l', 'm', 'n', 'o', 'p', 'q', 'r', 's', 't', 'u', 'z', 'sh', 'tj', 'kh'];
    // Silent signs at the end of a word: they tell what kind of word it is.
    const CLOSING = ['scroll', 'man', 'scroll', 'house', 'sun', 'star', 'eye', 'scroll', 'ankh'];
    const FORMULAS = ['ankh udja seneb', 'nefer nefer', 'aurago sesh', 'medu netjer', 'em hotep nefer', 'ra em pet', 'hapi aa', 'djehuti neb sesh', 'per ankh', 'nut mut netjer'];
    const NAME = ['a', 'u', 'r', 'a', 'g', 'o'];
    const DOTS = String.fromCharCode(0x308), SHARP = String.fromCharCode(0xdf);

    const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
    const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

    /* Two dots above a letter are an e behind it, other marks fall away. */
    function spell(word) {
        const plain = word.toLowerCase().split(SHARP).join('ss').normalize('NFD').split(DOTS).join('e').replace(/\p{M}/gu, ''), signs = [];
        for (let i = 0; i < plain.length;) {
            const pair = PAIRS.find(([text]) => plain.startsWith(text, i));
            if (pair) { signs.push(...pair[1]); i += pair[0].length; continue; }
            const letter = String.fromCodePoint(plain.codePointAt(i)), code = plain.codePointAt(i);
            i += letter.length;
            if (LETTERS[letter]) signs.push(...LETTERS[letter]);
            else if (letter >= '0' && letter <= '9') for (let n = Number(letter); n > 0; n--) signs.push('one');
            else if (/\p{L}/u.test(letter)) signs.push(OTHERS[code % OTHERS.length]);
        }
        return signs;
    }
    function encode(text, most) {
        const out = [];
        let red = true;
        for (const word of String(text || '').split(/[^\p{L}\p{M}\p{N}]+/u)) {
            const signs = spell(word);
            if (!signs.length) continue;
            const sum = signs.reduce((all, sign) => all * 3 + sign.charCodeAt(0), word.length) % 97;
            if (signs.length > 2 && sum % 5 < 2) signs.push(CLOSING[sum % CLOSING.length]);
            for (const name of signs) out.push({ name, red });
            // The first words of a text are written in red.
            if (out.length >= 5) red = false;
            if (out.length >= most) break;
        }
        return out;
    }

    window.AuraPapyrusScript = function (size) {
        let columns = [], queue = [], old = [], at = 0, line = null, wait = 0, time = 0, heard = -9, formula = Math.floor(Math.random() * FORMULAS.length), last = null, active = false;
        const pen = { x: 0, y: 0, shown: 0 };
        const dim = name => name === 'one' ? [9, 38] : size('sign-' + name).slice(2).map(v => v * SCALE);

        /* The next row: tall signs stand side by side, flat ones lie on top of each other beside them. */
        function nextRow() {
            const first = queue.shift(), [fw, fh] = dim(first.name), cells = [{ w: fw, h: fh, signs: [[first, fw, fh]] }];
            let wide = fw;
            while (queue.length && queue[0].red === first.red) {
                const [w, h] = dim(queue[0].name), end = cells[cells.length - 1], tall = Math.max(...cells.map(cell => cell.h));
                if (cells.length > 1 && h < 26 && end.signs.every(sign => sign[2] < 26) && end.h + 5 + h <= tall && wide - end.w + Math.max(end.w, w) <= WIDE) {
                    end.signs.push([queue.shift(), w, h]); wide += Math.max(end.w, w) - end.w; end.w = Math.max(end.w, w); end.h += 5 + h;
                } else if (wide + GAP + w <= WIDE) { cells.push({ w, h, signs: [[queue.shift(), w, h]] }); wide += GAP + w; } else break;
            }
            const high = Math.max(...cells.map(cell => cell.h)), items = [];
            let x = -wide / 2;
            for (const cell of cells) {
                let y = (high - cell.h) / 2;
                for (const [sign, w, h] of cell.signs) { items.push({ name: sign.name, red: sign.red, dx: x + cell.w / 2, dy: y + h, w, h, drawn: 0, age: 0 }); y += h + 5; }
                x += cell.w + GAP;
            }
            return { high, items };
        }
        const start = column => column.top + (column.ring ? 196 : 0);
        function clear(column) { for (const item of column.items) old.push({ ...item, x: column.x + item.dx, y: item.y, left: 1, soft: column.soft || 1 }); column.items = []; column.y = start(column); }
        /* Finds room for the next row; a full page begins again with its first column. */
        function place() {
            if (!columns.length) { queue = []; return null; }
            const row = nextRow();
            let column = columns[at];
            if (column.y + row.high > column.bottom) { at = (at + 1) % columns.length; column = columns[at]; clear(column); wait = 0.35; }
            for (const item of row.items) item.y = column.y + item.dy;
            column.y += row.high + NEXT;
            return { column, items: row.items, next: 0 };
        }
        function put(instant) {
            if (!line || line.next >= line.items.length) line = queue.length ? place() : null;
            if (!line) return null;
            const item = line.items[line.next++];
            if (instant) item.drawn = 1, item.age = 9;
            line.column.items.push(item);
            last = { x: line.column.x + item.dx, y: item.y };
            return item;
        }
        let current = null;

        return {
            /* Takes over new columns; what no longer fits is written anew. */
            arrange(list) {
                if (list.length === columns.length && list.every((column, i) => Math.abs(column.x - columns[i].x) + Math.abs(column.top - columns[i].top) + Math.abs(column.bottom - columns[i].bottom) < 1)) return;
                const written = columns.some(column => column.items.length), tallest = Math.max(...list.map(column => column.bottom - column.top));
                const royal = tallest > 330 ? list.findIndex(column => column.bottom - column.top > tallest - 1) : -1;
                columns = list.map((column, i) => ({ ...column, ring: i === royal, items: [], y: 0 }));
                columns.forEach(column => { column.y = start(column); });
                old = []; line = null; current = null; at = 0;
                if (written) this.fill();
            },
            /* A page that has been full of old formulas for a long time. */
            fill() {
                const keep = queue;
                columns.forEach(clear);
                old = []; line = null; current = null; at = 0; queue = [];
                for (const column of columns) {
                    at = columns.indexOf(column);
                    while (column.y < column.bottom - 60) {
                        if (queue.length < 8) queue.push(...encode(FORMULAS[formula++ % FORMULAS.length], 40).map(sign => ({ ...sign, red: sign.red && column === columns[0] && !column.items.length })));
                        const row = nextRow();
                        if (column.y + row.high > column.bottom) break;
                        for (const item of row.items) Object.assign(item, { y: column.y + item.dy, drawn: 1, age: 9 }), column.items.push(item);
                        column.y += row.high + NEXT;
                    }
                }
                queue = keep; at = 0; last = null;
            },
            begin(text) {
                columns.forEach(clear);
                line = null; current = null; at = 0; wait = 0.5; active = true;
                queue = encode(text, 110);
                if (!queue.length) queue = encode(FORMULAS[formula++ % FORMULAS.length], 40);
            },
            rest() { active = false; queue.length = Math.min(queue.length, 8); },
            end() { active = false; queue = []; line = null; return last; },
            writing: () => !!(current || queue.length || (line && line.next < line.items.length)),
            step(dt, busy, more) {
                time += dt;
                for (const item of old) item.left -= dt / 1.1;
                old = old.filter(item => item.left > 0);
                for (const column of columns) for (const item of column.items) item.age += dt;
                wait -= dt;
                if (current) {
                    current.drawn = Math.min(1, current.drawn + dt / PACE);
                    if (current.drawn >= 1) { current = null; wait = Math.max(wait, 0.05); }
                }
                const goal = current || (last && active ? { still: true } : null);
                pen.shown = clamp(pen.shown + (current || (active && this.writing()) ? dt * 3 : -dt * 1.6), 0, 1);
                if (goal && last) {
                    const run = current ? current.drawn : 1, tx = last.x + (current ? (run - 0.5) * current.w * 0.7 : 14), ty = last.y - (current ? current.h * (1 - run) : 0) + (current ? Math.sin(time * 38) * 3 : 0);
                    const rate = Math.min(1, dt * 16);
                    pen.x += (tx - pen.x) * rate; pen.y += (ty - pen.y) * rate;
                }
                if (current || wait > 0 || !columns.length) return null;
                if (!queue.length && busy && active && !(line && line.next < line.items.length)) queue = encode(more() || '', 40).map(sign => ({ ...sign, red: false }));
                if (!queue.length && busy && active && !(line && line.next < line.items.length)) queue = encode(FORMULAS[formula++ % FORMULAS.length], 40);
                current = put(false);
                if (!current) return null;
                if (pen.shown < 0.05) { pen.x = last.x + 30; pen.y = last.y - 40; }
                if (time - heard < 1.5) return null;
                heard = time;
                return last.x;
            },
            draw(paint, night, { INK, OCHRE }) {
                if (!columns.length) return;
                const tone = (base, dark) => mix(base, GOLD, dark), sign = (item, x, y, alpha) => {
                    const dark = night(y - item.h / 2), look = { color: tone(item.red ? OCHRE : INK, dark), alpha: alpha * (0.88 + 0.12 * dark), gold: dark, glow: 0.12 * dark, wet: Math.exp(-item.age * 0.55) * 0.8, drawn: item.drawn };
                    if (item.name === 'one') paint.line(x, y - item.h, x, y - item.h * (1 - item.drawn), 7, look);
                    else paint.sprite('sign-' + item.name, x, y, SCALE, look);
                };
                const rule = (x1, y1, x2, y2) => {
                    const parts = y1 === y2 ? 1 : 6;
                    for (let i = 0; i < parts; i++) {
                        const a = i / parts, b = (i + 1) / parts, dark = night(y1 + (y2 - y1) * (a + b) / 2);
                        paint.line(x1 + (x2 - x1) * a, y1 + (y2 - y1) * a, x1 + (x2 - x1) * b, y1 + (y2 - y1) * b, 4.4, { color: tone(OCHRE, dark), alpha: 0.86 * veil, gold: dark });
                    }
                };
                let veil = 1;
                columns.forEach((column, i) => {
                    veil = column.soft || 1;
                    const { x, top, bottom } = column, half = 42, before = columns[i - 1], next = columns[i + 1], alone = !before || Math.abs(before.x - (x - half * 2)) > 2;
                    if (alone) rule(x - half, top - 18, x - half, bottom + 4);
                    rule(x + half, top - 18, x + half, bottom + 4);
                    rule(x - half, top - 18, x + half, top - 18);
                    if (alone || !next || Math.abs(next.x - (x + half * 2)) > 2) rule(x - half, top - 24, x + half, top - 24);
                    else rule(x - half, top - 24, x + half, top - 24);
                    if (column.ring) {
                        paint.sprite('cartouche', x, top + 184, 0.53, { gold: 1 });
                        let y = top + 12;
                        for (const name of NAME) { const [, , , h] = size('sign-' + name), high = h * 0.275; paint.sprite('sign-' + name, x, y + high, 0.275, { color: INK }); y += high + 4; }
                    }
                    for (const item of column.items) sign(item, x + item.dx, item.y, veil);
                });
                for (const item of old) sign(item, item.x, item.y, clamp(item.left, 0, 1) * item.soft);
            },
            /* The reed pen that writes by itself. */
            pen(paint) { if (pen.shown > 0.01 && columns.length) paint.sprite('pen', pen.x + 2, pen.y + 2, 0.62, { turn: 0.62 + 0.05 * Math.sin(time * 9), alpha: pen.shown, gold: 1 }); },
            state: () => ({ columns: columns.length, signs: columns.reduce((all, column) => all + column.items.length, 0), queue: queue.length, at, pen: pen.shown })
        };
    };
    window.AuraPapyrusScript.encode = encode;
})();
