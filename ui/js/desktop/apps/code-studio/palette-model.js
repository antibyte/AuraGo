// What the command search finds and in which order. Pure functions, see palette-model.test.cjs.
//
// Every match gets a score of up to about 1000. The steps are far enough apart that the small additions (short path, open
// file, tests last) only decide between matches of the same kind:
//   1000 the whole name, 960 the name without its ending, 880 the beginning, 780 the beginning of a word inside,
//   700 beginnings of several words ("cp" for command-palette), 600 anywhere inside, 470 a typing error, below that letters
//   in the right order.
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioPaletteModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    // Weak matches are only worth showing when there is nothing better. Next to a name that begins with what was typed, one
    // that merely has its letters somewhere is noise.
    const GOOD = 600;
    const SLICE = 1000; // names that are looked at in one step of a search
    const floorFor = best => (best >= 880 ? 400 : best >= GOOD ? 250 : 0);

    /* ---- Text ---- */

    // Lower case without accents. The length stays, so a position in the result is one in the text.
    function fold(text) {
        const value = String(text || '');
        let plain = true;
        for (let i = 0; i < value.length; i += 1) if (value.charCodeAt(i) > 127) { plain = false; break; }
        if (plain) return value.toLowerCase();
        let result = '';
        for (let i = 0; i < value.length; i += 1) {
            const letter = value[i];
            result += letter === 'ß' ? 's' : letter.charCodeAt(0) > 127 ? letter.normalize('NFD')[0].toLowerCase()[0] : letter.toLowerCase();
        }
        return result;
    }

    const isDigit = code => code >= 48 && code <= 57;
    const isUpper = code => (code >= 65 && code <= 90) || (code >= 192 && code <= 222);
    const isLetter = code => (code >= 97 && code <= 122) || isUpper(code) || code > 222;

    // Words begin after a sign, at a capital letter and at a number: command-palette, commandPalette, HTTPServer, http2.
    function startsWord(raw, at) {
        const code = raw.charCodeAt(at);
        if (!isLetter(code) && !isDigit(code)) return false;
        if (at === 0) return true;
        const before = raw.charCodeAt(at - 1);
        if (!isLetter(before)) return isDigit(before) ? isLetter(code) : true;
        if (isDigit(code)) return true;
        return isUpper(code) && (!isUpper(before) || (at + 1 < raw.length && isLetter(raw.charCodeAt(at + 1)) && !isUpper(raw.charCodeAt(at + 1))));
    }

    // One bit per letter and digit. A text without all bits of the query cannot match.
    function letterMask(text) {
        let mask = 0;
        for (let i = 0; i < text.length; i += 1) {
            const code = text.charCodeAt(i);
            if (code >= 97 && code <= 122) mask |= 1 << (code - 97);
            else if (isDigit(code)) mask |= 1 << (26 + (code - 48) % 5);
        }
        return mask;
    }

    function countBits(value) {
        let bits = value >>> 0;
        let count = 0;
        while (bits) { bits &= bits - 1; count += 1; }
        return count;
    }

    /* ---- One word in one text ----
       The search runs over the whole project with every key, so this part works on positions and creates nothing. */

    const LONGEST = 30; // Letters of a word that fit into the bits below. Longer ones are only found as they stand.
    const compiled = new Map();
    const slot = code => (code < 128 ? code : 128 | (code & 127));

    // A word of the query. places has a bit for every position of a letter in the word.
    function compile(text) {
        let word = compiled.get(text);
        if (word) return word;
        const places = new Int32Array(256);
        const short = text.length <= LONGEST;
        for (let i = 0; short && i < text.length; i += 1) places[slot(text.charCodeAt(i))] |= 1 << i;
        word = { text, length: text.length, places, short, full: short ? 1 << text.length : 0, mask: letterMask(text), errors: !short || text.length < 4 ? 0 : text.length < 8 ? 1 : 2 };
        if (compiled.size > 80) compiled.clear();
        compiled.set(text, word);
        return word;
    }

    // Into how many beginnings of words of the text, in order, the word can be split, five at most; 0 when it cannot. "cp" and
    // "compal" are two in command-palette. Bit k of done2 says: the first k letters were found with two pieces. going2 is the
    // same for a piece that ends right here and can go on with the next letter. One pass over the text finds all of them.
    function countRuns(word, text, raw, from) {
        if (!word.short) return 0;
        let at = text.indexOf(word.text[0], from);
        while (at >= 0 && !startsWord(raw, at)) at = text.indexOf(word.text[0], at + 1);
        if (at < 0) return 0;
        const places = word.places;
        let done1 = 0, done2 = 0, done3 = 0, done4 = 0, done5 = 0;
        let going1 = 0, going2 = 0, going3 = 0, going4 = 0, going5 = 0;
        for (let i = at; i < text.length; i += 1) {
            const here = places[slot(text.charCodeAt(i))];
            const active = (going1 | going2 | going3 | going4 | going5) & here;
            const begins = ((1 | done1 | done2 | done3 | done4) & here) !== 0 && startsWord(raw, i) ? here : 0;
            if (!active && !begins) {
                going1 = going2 = going3 = going4 = going5 = 0;
                continue;
            }
            going1 = ((going1 & here) | (begins & 1)) << 1;
            going2 = ((going2 & here) | (begins & done1)) << 1;
            going3 = ((going3 & here) | (begins & done2)) << 1;
            going4 = ((going4 & here) | (begins & done3)) << 1;
            going5 = ((going5 & here) | (begins & done4)) << 1;
            done1 |= going1;
            done2 |= going2;
            done3 |= going3;
            done4 |= going4;
            done5 |= going5;
        }
        const full = word.full;
        return done1 & full ? 1 : done2 & full ? 2 : done3 & full ? 3 : done4 & full ? 4 : done5 & full ? 5 : 0;
    }

    function hasLetters(query, text) {
        let at = 0;
        for (let i = 0; i < text.length && at < query.length; i += 1) if (text.charCodeAt(i) === query.charCodeAt(at)) at += 1;
        return at === query.length;
    }

    let spanStart = 0;
    let spanEnd = 0;

    // The first stretch of the text that has the letters of the query in order, as tight as possible.
    function findSpan(query, text, from) {
        let at = 0;
        for (let i = from; i < text.length; i += 1) {
            if (text.charCodeAt(i) !== query.charCodeAt(at)) continue;
            at += 1;
            if (at < query.length) continue;
            let start = i;
            for (let left = query.length - 1; left >= 0; start -= 1) if (text.charCodeAt(start) === query.charCodeAt(left)) left -= 1;
            spanStart = start + 1;
            spanEnd = i + 1;
            return true;
        }
        return false;
    }

    const ROWS = [new Uint8Array(LONGEST + 4), new Uint8Array(LONGEST + 4), new Uint8Array(LONGEST + 4)];
    const target = new Uint16Array(LONGEST + 4);

    // How many typing errors lie between the query and the beginning of text[from, to): a letter too much, one missing, a wrong
    // one or two in the wrong order. Signs do not count with joined, otherwise the word ends there. limit + 1 means more.
    function typingErrors(query, text, from, to, limit, joined) {
        let size = 0;
        for (let i = from; i < to && size < query.length + limit; i += 1) {
            const code = text.charCodeAt(i);
            if (isLetter(code) || isDigit(code)) { target[size] = code; size += 1; } else if (!joined) break;
        }
        if (size < query.length - limit) return limit + 1;
        let [before, last, row] = ROWS;
        for (let j = 0; j <= size; j += 1) last[j] = j;
        for (let i = 1; i <= query.length; i += 1) {
            const code = query.charCodeAt(i - 1);
            let least = i;
            row[0] = i;
            for (let j = 1; j <= size; j += 1) {
                let cost = Math.min(last[j - 1] + (code === target[j - 1] ? 0 : 1), last[j] + 1, row[j - 1] + 1);
                if (i > 1 && j > 1 && code === target[j - 2] && query.charCodeAt(i - 2) === target[j - 1]) cost = Math.min(cost, before[j - 2] + 1);
                row[j] = cost;
                if (cost < least) least = cost;
            }
            if (least > limit) return limit + 1;
            const spare = before;
            before = last;
            last = row;
            row = spare;
        }
        // The rest of the word is still to be typed, so the best beginning counts.
        let least = limit + 1;
        for (let j = Math.max(0, query.length - limit); j <= size; j += 1) if (last[j] < least) least = last[j];
        return least;
    }

    // The word with a typing error in text[from, to): as the whole of it or as one of its words.
    function mistypedScore(word, text, raw, from, to) {
        if (!word.errors) return 0;
        const first = word.text.charCodeAt(0);
        const second = word.text.charCodeAt(1);
        const near = i => { const code = text.charCodeAt(i); return code === first || code === second || text.charCodeAt(i + 1) === first; };
        let best = 0;
        if (near(from)) {
            const errors = typingErrors(word.text, text, from, to, word.errors, true);
            if (errors <= word.errors) best = 530 - errors * 50 - Math.min(20, Math.abs(to - from - word.length) * 2);
        }
        for (let i = from + 1; i < to && best < 480; i += 1) {
            if (!near(i) || !startsWord(raw, i)) continue;
            const errors = typingErrors(word.text, text, i, to, word.errors, false);
            if (errors <= word.errors) best = Math.max(best, 480 - errors * 50);
        }
        return best;
    }

    // The steps of the list at the top, for the name that begins at from. stem is where its ending (.go) begins. A shorter
    // name is better, except with even: a letter more or less says nothing about a command.
    function nameScore(word, text, raw, from, stem, loose, even) {
        const query = word.text;
        const rest = even ? 0 : text.length - from - word.length;
        let at = text.indexOf(query, from);
        if (at === from) {
            if (text.length === from + word.length) return 1000;
            const next = from + word.length;
            if (next === stem) return 960;
            // "store" is more of store_test than of storefront.
            return 880 - Math.min(30, rest) + (startsWord(raw, next) || !(isLetter(text.charCodeAt(next)) || isDigit(text.charCodeAt(next))) ? 20 : 0);
        }
        const first = at;
        for (; at >= 0; at = text.indexOf(query, at + 1)) if (startsWord(raw, at)) return 780 - Math.min(30, at - from) - Math.min(20, rest >> 1);
        if (word.length > 1) {
            const runs = countRuns(word, text, raw, from);
            if (runs) return 700 - (runs - 2) * 12 + (text.charCodeAt(from) === query.charCodeAt(0) ? 20 : 0) - Math.min(20, rest >> 1);
        }
        if (first > 0) return 600 - Math.min(40, first - from) - Math.min(20, rest >> 1);
        if (!loose || word.length < 3 || !findSpan(query, text, from)) return 0;
        return Math.max(110, 330 + (startsWord(raw, spanStart) ? 40 : 0) - (spanEnd - spanStart - word.length) * 14);
    }

    const wordsOf = text => fold(text).split(/\s+/).filter(Boolean).slice(0, 6);

    /* ---- Files ---- */

    const GENERATED = /(?:^|\/)(?:node_modules|vendor|dist|build|out|target|coverage|bundles?|__pycache__|third_party)\/|\.min\.|\.map$|(?:^|\/)(?:package-lock\.json|yarn\.lock|pnpm-lock\.yaml|go\.sum|cargo\.lock)$/;
    const TEST_FILE = /(?:^|\/)(?:tests?|__tests__|testdata|fixtures?)\/|[._-](?:test|spec)s?\.|(?:^|\/)test_/;

    // The list of the project, prepared for many searches. paths are relative to the workspace. It can be searched while it
    // still grows: addFiles() takes the next names.
    const FILE_COLUMNS = { folder: Int32Array, start: Uint16Array, stem: Uint16Array, mask: Int32Array, nameMask: Int32Array, extra: Int16Array, ids: Int32Array, scores: Int16Array, possible: Int32Array };
    function makeRoom(index, room) {
        for (const [name, Column] of Object.entries(FILE_COLUMNS)) {
            const before = index[name] || [];
            (index[name] = new Column(room)).set(before);
        }
        return index;
    }

    function addFiles(index, paths) {
        const count = index.count + paths.length;
        if (count > index.mask.length) makeRoom(index, Math.max(count, index.mask.length * 2, 1024));
        index.last = null; // What the last search has found is no longer everything.
        for (const path of paths) {
            const i = index.paths.push(path) - 1;
            const text = fold(path);
            const start = text.lastIndexOf('/') + 1;
            const dot = text.lastIndexOf('.');
            const above = text.slice(0, start);
            let folder = index.folderIds.get(above);
            if (folder === undefined) {
                folder = index.folders.push(above.split('/').filter(Boolean)) - 1;
                index.folderIds.set(above, folder);
            }
            index.folder[i] = folder;
            index.lower[i] = text;
            index.start[i] = start;
            index.stem[i] = dot > start ? dot : text.length;
            index.mask[i] = letterMask(text);
            index.nameMask[i] = start ? letterMask(text.slice(start)) : index.mask[i];
            index.extra[i] = -Math.min(8, index.folders[folder].length) - (TEST_FILE.test(text) ? 12 : 0) - (GENERATED.test(text) ? 90 : 0) - (text[0] === '.' || text.includes('/.') ? 20 : 0);
        }
        index.count = count;
        return index;
    }

    const newFileIndex = () => makeRoom({ paths: [], count: 0, folders: [], folderIds: new Map(), lower: [], last: null }, 0);
    const prepareFiles = paths => addFiles(newFileIndex(), paths);

    function segmentScore(query, segment) {
        if (segment === query) return 100;
        if (segment.startsWith(query)) return 80;
        if (segment.includes(query)) return 50;
        return query.length > 1 && countRuns(compile(query), segment, segment, 0) ? 40 : 0;
    }

    // How well the wanted folders fit above the file, from the last one up and in order. 0 when one is missing.
    function folderScore(wanted, folders) {
        let sum = 0;
        let at = folders.length - 1;
        for (let i = wanted.length - 1; i >= 0; i -= 1) {
            let score = 0;
            while (at >= 0 && !score) { score = segmentScore(wanted[i], folders[at]); at -= 1; }
            if (!score) return 0;
            sum += score;
        }
        return wanted.length ? sum / wanted.length : 100;
    }

    // "int/st" or "internal/store.go": the last part belongs to the name, the others to folders above it. Many files share a
    // folder, so its score is remembered for the time of one search.
    function pathWord(query) {
        const parts = query.split('/').filter(Boolean);
        return {
            text: query, path: true, mask: letterMask(query), errors: 0, length: query.length, end: '/' + query,
            name: query.endsWith('/') || !parts.length ? null : compile(parts[parts.length - 1]),
            above: parts.slice(0, -1), parts, aboveScores: [], insideScores: []
        };
    }

    function remembered(scores, folder, wanted, index) {
        if (scores[folder] === undefined) scores[folder] = folderScore(wanted, index.folders[folder]);
        return scores[folder];
    }

    function pathScore(word, index, i) {
        const text = index.lower[i];
        if (text === word.text) return 1000;
        if (text.endsWith(word.end)) return 990;
        const folder = index.folder[i];
        if (word.name && (index.nameMask[i] & word.name.mask) === word.name.mask) {
            const above = remembered(word.aboveScores, folder, word.above, index);
            const own = above ? nameScore(word.name, text, index.paths[i], index.start[i], index.stem[i], true) : 0;
            if (own) return own * 0.82 + above + (text.includes(word.text) ? 30 : 0);
        }
        const inside = word.parts.length ? remembered(word.insideScores, folder, word.parts, index) : 0;
        return inside ? 380 + inside + (text.includes(word.text) ? 30 : 0) : 0;
    }

    function fileScore(word, index, i) {
        if (word.path) return pathScore(word, index, i);
        const text = index.lower[i];
        const raw = index.paths[i];
        const start = index.start[i];
        const inName = (index.nameMask[i] & word.mask) === word.mask;
        if (inName) {
            const own = nameScore(word, text, raw, start, index.stem[i], !start);
            if (own || !start) return own;
        }
        const at = text.indexOf(word.text);
        if (at === 0 || (at > 0 && text[at - 1] === '/')) return 560 + (text[at + word.length] === '/' ? 25 : 0);
        if (at > 0) return startsWord(raw, at) ? 500 : 420;
        if (word.length < 3) return 0;
        if (countRuns(word, text, raw, 0)) return 540; // "apirouter" for api/router.go
        if (inName && findSpan(word.text, text, start)) return Math.max(150, 330 + (startsWord(raw, spanStart) ? 40 : 0) - (spanEnd - spanStart - word.length) * 14);
        return 0; // Letters scattered over the folders and the name are in every second path and mean nothing.
    }

    // Open and recent files come first among matches of the same kind.
    function recentBonus(recent) {
        const lengths = new Set();
        (recent || new Map()).forEach((age, path) => lengths.add(path.length));
        return path => {
            const age = lengths.size && lengths.has(path.length) ? recent.get(path) : undefined;
            return age === undefined ? 0 : Math.max(20, 45 - age * 2);
        };
    }

    // The best matches, the shorter path first where two are equal. Thousands can be equal, so only the best so far are kept.
    function* bestFiles(index, count, floor, limit) {
        const before = (a, b) => b.score - a.score || a.path.length - b.path.length || (a.path < b.path ? -1 : 1);
        const rows = [];
        let total = 0;
        for (let i = 0; i < count; i += 1) {
            if (i % SLICE === SLICE - 1) yield;
            const score = index.scores[i];
            if (score < floor) continue;
            total += 1;
            if (rows.length === limit && score < rows[limit - 1].score) continue;
            const row = { path: index.paths[index.ids[i]], score };
            if (rows.length === limit && before(row, rows[limit - 1]) > 0) continue;
            let low = 0;
            for (let high = rows.length; low < high;) { const mid = (low + high) >> 1; if (before(rows[mid], row) < 0) low = mid + 1; else high = mid; }
            rows.splice(low, 0, row);
            if (rows.length > limit) rows.pop();
        }
        return { rows, total };
    }

    // Returns { rows: [{ path, score }], total }. recent maps a path to how recently it was used, 0 first.
    function findFiles(index, text, options) {
        const search = searchFiles(index, text, options);
        for (;;) { const { done, value } = search.next(); if (done) return value; }
    }

    // The same in steps of SLICE names, for a list that is long. The names may grow meanwhile, they count the next time. When
    // another search has begun on the same list, this one ends with null.
    function* searchFiles(index, text, options) {
        const { recent, limit = 200 } = options || {};
        const turn = index.turn = {};
        const words = wordsOf(text).map(word => (word.includes('/') ? pathWord(word) : compile(word)));
        if (!words.length) return { rows: [], total: 0 };
        const mask = words.reduce((bits, word) => bits | word.mask, 0);
        const bonus = recentBonus(recent);
        const only = words.length === 1 ? words[0].text : '';
        // Typing one more letter can only take files away.
        const narrow = only && index.last && only.startsWith(index.last.text) ? index.last.count : -1;
        const all = index.count;
        const size = narrow < 0 ? all : narrow;
        index.last = null;
        let count = 0;
        let kept = 0;
        let top = 0;
        const take = (i, score, at = count) => {
            const value = Math.max(1, Math.min(1199, Math.round(score) + index.extra[i] + bonus(index.paths[i])));
            if (value > top) top = value;
            index.ids[at] = i;
            index.scores[at] = Math.max(value, at < count ? index.scores[at] : 0);
            if (at === count) count += 1;
        };
        for (let n = 0; n < size; n += 1) {
            if (n % SLICE === SLICE - 1) { yield; if (index.turn !== turn) return null; }
            const i = narrow < 0 ? n : index.possible[n];
            if ((index.mask[i] & mask) !== mask) continue;
            let sum = 0;
            for (let w = 0; w < words.length; w += 1) {
                const score = words[w].path || hasLetters(words[w].text, index.lower[i]) ? fileScore(words[w], index, i) : -1;
                if (only && score >= 0) { index.possible[kept] = i; kept += 1; }
                if (score <= 0) { sum = 0; break; }
                sum += score;
            }
            if (sum) take(i, sum / words.length);
        }
        const rest = function* () {
            if (top < 520) yield* addMistyped(index, all, words, mask, take, count);
            return yield* bestFiles(index, count, Math.max(1, floorFor(top)), limit);
        }();
        for (;;) {
            const { done, value } = rest.next();
            if (done && only && index.count === all) index.last = { text: only, count: kept };
            if (done) return value;
            yield;
            if (index.turn !== turn) return null;
        }
    }

    // Only when nothing fits well: names that differ by a typing error. found: how many files matched anyhow, in the order of the list.
    function* addMistyped(index, all, words, mask, take, found) {
        const errors = words.reduce((sum, word) => sum + word.errors, 0);
        if (!errors || words.some(word => word.path)) return;
        // "stroe.go": the ending is right, and the error lies in the name.
        const stems = words.map(word => compile(word.text.replace(/\.[a-z0-9]{1,4}$/, '') || word.text));
        let at = 0;
        for (let i = 0; i < all; i += 1) {
            if (i % SLICE === SLICE - 1) yield;
            while (at < found && index.ids[at] < i) at += 1;
            if (countBits(mask & ~index.mask[i]) > errors) continue;
            let sum = 0;
            for (let w = 0; w < words.length; w += 1) {
                const typed = countBits(stems[w].mask & ~index.nameMask[i]) <= stems[w].errors
                    ? mistypedScore(stems[w], index.lower[i], index.paths[i], index.start[i], index.stem[i]) : 0;
                const score = typed || (words.length > 1 ? fileScore(words[w], index, i) : 0);
                if (!score) { sum = 0; break; }
                sum += score;
            }
            if (sum) take(i, sum / words.length, at < found && index.ids[at] === i ? at : undefined);
        }
    }

    /* ---- Commands ---- */

    // A command: { id, label, category: text, words: [text, ...], used: 0 for the last one used }. words are what people
    // call it as well, in English and German.
    function commandScore(tokens, whole, command) {
        const label = fold(command.label);
        const other = (command.words || []).map(fold);
        const category = fold(command.category);
        const score = word => nameScore(word, label, command.label, 0, label.length, false, true);
        const phrase = Math.max(score(whole), other.includes(whole.text) ? 900 : 0);
        let sum = 0;
        for (const word of tokens) {
            let best = tokens.length > 1 ? score(word) * 0.9 : phrase;
            other.forEach(text => {
                if (text === word.text) best = Math.max(best, 860);
                else if (text.startsWith(word.text)) best = Math.max(best, 730);
                else if (text.includes(' ' + word.text)) best = Math.max(best, 700);
            });
            if (category && category.startsWith(word.text)) best = Math.max(best, 480);
            if (!best) best = Math.max(0, ...[label, ...other].map(text => mistypedScore(word, text, text, 0, text.length)));
            if (!best) return phrase;
            sum += best;
        }
        return Math.max(phrase, sum / tokens.length);
    }

    function findCommands(commands, text, limit = 200) {
        const tokens = wordsOf(text).map(compile);
        if (!tokens.length) return { rows: [], total: 0 };
        const whole = compile(tokens.map(word => word.text).join(' '));
        const rows = commands.map((command, order) => {
            const score = commandScore(tokens, whole, command);
            return { command, order, score: score ? score + (command.used === undefined ? 0 : Math.max(5, 25 - command.used * 3)) - (command.off ? 300 : 0) : 0 };
        }).filter(row => row.score > 0).sort((a, b) => b.score - a.score || a.order - b.order);
        const floor = rows.length && rows[0].score >= GOOD ? 400 : 0;
        const good = rows.filter(row => row.score >= floor || (row.command.off && row.score >= 300));
        return { rows: good.slice(0, limit), total: good.length };
    }

    /* ---- Symbols ---- */

    // A symbol: { name, container, kind, path, line, column }. "store.put" means put inside of store.
    function findSymbols(symbols, text, limit = 200) {
        const parts = fold(text).split(/[\s.#:]+/).filter(Boolean).slice(0, 5);
        if (!parts.length) return { rows: [], total: 0 };
        const wanted = compile(parts[parts.length - 1]);
        const above = parts.slice(0, -1);
        const typed = String(text).trim().split(/[\s.#:]+/).pop();
        const rows = [];
        symbols.forEach((symbol, order) => {
            const lower = fold(symbol.name);
            let score = nameScore(wanted, lower, symbol.name, 0, lower.length, true) || mistypedScore(wanted, lower, symbol.name, 0, lower.length);
            if (!score) return;
            const place = fold(`${symbol.container || ''} ${symbol.path || ''}`);
            for (const part of above) {
                if (!place.includes(part)) return;
                score += fold(symbol.container) === part ? 20 : 5;
            }
            if (symbol.name.startsWith(typed)) score += 8;
            if (symbol.kind === 'variable') score -= 20;
            if (TEST_FILE.test(fold(symbol.path))) score -= 15;
            rows.push({ symbol, order, score });
        });
        rows.sort((a, b) => b.score - a.score || a.order - b.order);
        const floor = rows.length ? floorFor(rows[0].score) : 0;
        const good = rows.filter(row => row.score >= floor);
        return { rows: good.slice(0, limit), total: good.length };
    }

    /* ---- What is marked in a row ---- */

    // The pieces that countRuns() counts, as few as possible: [start, end, ...], or null.
    function wordRuns(query, text, raw) {
        let budget = 300;
        const walk = (from, at) => {
            if (from === query.length) return [];
            let best = null;
            for (let start = text.indexOf(query[from], at); start >= 0 && budget > 0 && !(best && best.length === 2); start = text.indexOf(query[from], start + 1)) {
                if (!startsWord(raw, start)) continue;
                budget -= 1;
                let length = 1;
                while (from + length < query.length && text[start + length] === query[from + length]) length += 1;
                for (let take = length; take > 0; take -= 1) {
                    const rest = walk(from + take, start + take);
                    if (rest && (!best || rest.length + 2 < best.length)) best = [start, start + take, ...rest];
                }
            }
            return best;
        };
        return walk(0, 0);
    }

    // The parts of the text that were typed, as [[start, end], ...] in order and without overlaps. Letters that are only
    // scattered over it count with loose, as they do in files and symbols.
    function marks(text, query, loose = true) {
        const lower = fold(text);
        const found = [];
        fold(query).split(/[\s/]+/).filter(Boolean).forEach(word => {
            let at = lower.indexOf(word);
            for (let next = at; next >= 0; next = lower.indexOf(word, next + 1)) if (startsWord(text, next)) { at = next; break; }
            const runs = word.length > 1 && !(at >= 0 && startsWord(text, at)) ? wordRuns(word, lower, text) : null;
            if (runs) for (let i = 0; i < runs.length; i += 2) found.push([runs[i], runs[i + 1]]);
            else if (at >= 0) found.push([at, at + word.length]);
            else if (loose && word.length > 2 && findSpan(word, lower, 0)) for (let i = spanStart, from = 0; i < spanEnd; i += 1) if (lower[i] === word[from]) { found.push([i, i + 1]); from += 1; }
        });
        found.sort((a, b) => a[0] - b[0]);
        return found.reduce((list, range) => {
            const last = list[list.length - 1];
            if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
            else list.push([range[0], range[1]]);
            return list;
        }, []);
    }

    return {
        fold, startsWord, newFileIndex, addFiles, prepareFiles, findFiles, searchFiles, findCommands, findSymbols, marks
    };
});
