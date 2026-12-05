/* AuraSaga ai-validate: checks AI interlude and talk payloads against the pack whitelists. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const MOODS = ['neutral', 'warm', 'cold', 'afraid', 'angry', 'sad'];
    const MAX_PARAGRAPHS = 4;
    const MAX_OPTIONS = 2;
    const MAX_LABEL = 60;
    const MAX_FACT = 140;
    const MAX_REPLY_WORDS = 80;
    const CHARS_PER_WORD = 16;
    const MAX_SPRITES = 4;
    const FOREIGN_SHARE = 0.2;
    const LINE_BREAK = /[\r\n\p{Zl}\p{Zp}]/u;
    const CONTROL = /[\p{Cc}\p{Cf}\p{Co}\p{Cs}\p{Zl}\p{Zp}]/u;
    const MARKER = new RegExp('[{}' + String.fromCodePoint(0x2039) + String.fromCodePoint(0x203a) + ']|\\[\\[|\\]\\]', 'u');
    const LETTERS = /\p{L}/gu;
    const LATIN = /\p{Script=Latin}/u;
    const HAN = /\p{Script=Han}/u;
    const JAPANESE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
    const GREEK = /\p{Script=Greek}/u;
    const DEVANAGARI = /\p{Script=Devanagari}/u;

    function own(obj, key) {
        return !!obj && typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, key);
    }

    function isObj(v) {
        return !!v && typeof v === 'object' && !Array.isArray(v);
    }

    function given(v) {
        return v !== undefined && v !== null;
    }

    function trimmed(v) {
        return typeof v === 'string' ? v.trim() : null;
    }

    function charLength(s) {
        return Array.from(s).length;
    }

    function hygiene(text, at, errors) {
        if (LINE_BREAK.test(text)) errors.push(at + ': line break');
        else if (CONTROL.test(text)) errors.push(at + ': control character');
        if (MARKER.test(text)) errors.push(at + ': marker character');
    }

    function done(errors, value) {
        return { ok: errors.length === 0, errors: errors, value: value };
    }

    function scriptOk(text, locale) {
        if (typeof text !== 'string') return false;
        const lang = String(locale || '').toLowerCase().split(/[-_]/)[0];
        const letters = text.match(LETTERS) || [];
        if (!letters.length) return false;
        const scripts = { ja: JAPANESE, zh: HAN, el: GREEK, hi: DEVANAGARI };
        if (own(scripts, lang)) {
            const inside = letters.filter(function (c) { return scripts[lang].test(c); }).length;
            return inside >= letters.length / 2;
        }
        const latin = letters.filter(function (c) { return LATIN.test(c); }).length;
        if (!latin) return false;
        return letters.length - latin <= letters.length * FOREIGN_SHARE;
    }

    function checkParagraphs(w, list, errors, value, texts) {
        if (!Array.isArray(list) || !list.length) {
            errors.push('paragraphs: missing or empty');
            return;
        }
        if (list.length > MAX_PARAGRAPHS) errors.push('paragraphs: more than ' + MAX_PARAGRAPHS);
        const clean = [];
        let count = 0;
        let chars = 0;
        list.forEach(function (para, i) {
            const at = 'paragraphs[' + i + ']';
            const text = trimmed(para);
            if (text === null) { errors.push(at + ': not a string'); return; }
            if (!text) { errors.push(at + ': empty'); return; }
            hygiene(text, at, errors);
            count += SG.text.wordCount(text);
            chars += charLength(text);
            clean.push(text);
            texts.push([at, text]);
        });
        if (count > w.maxWords) errors.push('paragraphs: ' + count + ' words, limit ' + w.maxWords);
        const maxChars = w.maxWords * CHARS_PER_WORD;
        if (chars > maxChars) errors.push('paragraphs: ' + chars + ' characters, limit ' + maxChars);
        value.paragraphs = clean;
    }

    function checkSprites(w, list, errors, value) {
        if (!Array.isArray(list)) {
            errors.push('sprites: not a list');
            return;
        }
        const clean = [];
        if (list.length > MAX_SPRITES) errors.push('sprites: more than ' + MAX_SPRITES);
        list.slice(0, MAX_SPRITES).forEach(function (s, i) {
            const sheet = isObj(s) ? trimmed(s.sheet) : null;
            if (sheet === null || w.sprites.indexOf(sheet) < 0) {
                errors.push('sprites[' + i + ']: sheet not allowed: ' + String(isObj(s) ? s.sheet : s));
                return;
            }
            const out = { sheet: sheet };
            const clip = trimmed(s.clip);
            if (given(s.clip)) {
                if (clip && SG.util.isId(clip)) out.clip = clip;
                else { errors.push('sprites[' + i + ']: clip is not an id'); return; }
            }
            if (given(s.slot)) {
                const slot = typeof s.slot === 'string' ? s.slot.trim() : s.slot;
                if (Number.isInteger(slot) && slot >= 0 && slot <= 9) out.slot = slot;
                else if (typeof slot === 'string' && SG.util.isId(slot)) out.slot = slot;
                else { errors.push('sprites[' + i + ']: slot not allowed'); return; }
            }
            clean.push(out);
        });
        value.sprites = clean;
    }

    function checkOptions(w, list, errors, value, texts) {
        if (!Array.isArray(list)) {
            errors.push('options: not a list');
            return;
        }
        if (list.length > MAX_OPTIONS) errors.push('options: more than ' + MAX_OPTIONS);
        const clean = [];
        list.forEach(function (o, i) {
            const at = 'options[' + i + ']';
            const label = isObj(o) ? trimmed(o.label) : null;
            if (!label) { errors.push(at + ': empty label'); return; }
            if (charLength(label) > MAX_LABEL) { errors.push(at + ': label longer than ' + MAX_LABEL); return; }
            const out = { label: label };
            if (given(o.bundle)) {
                const id = trimmed(o.bundle);
                if (id === null || !own(w.bundles, id)) {
                    errors.push(at + ': bundle not allowed: ' + String(o.bundle));
                    return;
                }
                out.bundle = id;
            }
            hygiene(label, at, errors);
            clean.push(out);
            texts.push([at, label]);
        });
        value.options = clean;
    }

    function checkWindow(pack, windowId, payload, locale) {
        const w = pack && own(pack.windows, windowId) ? pack.windows[windowId] : null;
        if (!w) return done(['unknown window: ' + String(windowId)], {});
        const p = isObj(payload) ? payload : {};
        const errors = [];
        const value = {};
        const texts = [];
        checkParagraphs(w, p.paragraphs, errors, value, texts);
        if (given(p.image)) {
            const id = trimmed(p.image);
            if (id === null || w.images.indexOf(id) < 0) errors.push('image: not allowed: ' + String(p.image));
            else value.image = id;
        }
        if (given(p.sprites)) checkSprites(w, p.sprites, errors, value);
        if (given(p.grade)) {
            const id = trimmed(p.grade);
            const grades = pack.story ? pack.story.grades : null;
            if (id === null || !own(grades, id)) errors.push('grade: unknown: ' + String(p.grade));
            else value.grade = id;
        }
        if (given(p.options)) checkOptions(w, p.options, errors, value, texts);
        if (given(p.fact)) {
            const fact = trimmed(p.fact);
            if (fact === null) errors.push('fact: not a string');
            else if (charLength(fact) > MAX_FACT) errors.push('fact: longer than ' + MAX_FACT);
            else if (fact) {
                hygiene(fact, 'fact', errors);
                value.fact = fact;
                texts.push(['fact', fact]);
            }
        }
        texts.forEach(function (t) {
            if (!scriptOk(t[1], locale)) errors.push('script: ' + t[0] + ' does not fit locale ' + String(locale));
        });
        return done(errors, value);
    }

    function checkTalk(pack, personId, payload, locale) {
        const person = pack && own(pack.people, personId) ? pack.people[personId] : null;
        if (!person) return done(['unknown person: ' + String(personId)], {});
        if (!person.ai) return done(['person has no ai: ' + String(personId)], {});
        const persons = pack.ai ? pack.ai.persons : null;
        const persona = own(persons, person.ai) ? persons[person.ai] : null;
        if (!persona) return done(['persona missing: ' + String(person.ai)], {});
        const p = isObj(payload) ? payload : {};
        const errors = [];
        const value = {};
        const reply = trimmed(p.reply);
        if (!reply) {
            errors.push('reply: missing or empty');
        } else {
            hygiene(reply, 'reply', errors);
            const count = SG.text.wordCount(reply);
            if (count > MAX_REPLY_WORDS) errors.push('reply: ' + count + ' words, limit ' + MAX_REPLY_WORDS);
            const chars = charLength(reply);
            const maxChars = MAX_REPLY_WORDS * CHARS_PER_WORD;
            if (chars > maxChars) errors.push('reply: ' + chars + ' characters, limit ' + maxChars);
            if (!scriptOk(reply, locale)) errors.push('script: reply does not fit locale ' + String(locale));
            value.reply = reply;
        }
        if (given(p.mood)) {
            const mood = trimmed(p.mood);
            if (MOODS.indexOf(mood) < 0) errors.push('mood: unknown: ' + String(p.mood));
            else value.mood = mood;
        }
        if (given(p.topic)) {
            const topic = trimmed(p.topic);
            const topics = Array.isArray(persona.topics) ? persona.topics : [];
            if (topic === null || topics.indexOf(topic) < 0) errors.push('topic: not allowed: ' + String(p.topic));
            else value.topic = topic;
        }
        if (given(p.bundle)) {
            const bundle = trimmed(p.bundle);
            if (bundle === null || !own(persona.talkBundles, bundle)) errors.push('bundle: not allowed: ' + String(p.bundle));
            else value.bundle = bundle;
        }
        if (given(p.end)) value.end = p.end === true;
        return done(errors, value);
    }

    // The model's choice among n numbered sentences: an integer from 0 (none) to n.
    function checkIntent(payload, n) {
        const p = isObj(payload) ? payload : {};
        const max = Number.isInteger(n) && n > 0 ? n : 0;
        if (!Number.isInteger(p.choice)) return done(['choice: not an integer'], {});
        if (p.choice < 0 || p.choice > max) return done(['choice: outside 0 to ' + max], {});
        return done([], { choice: p.choice });
    }

    SG.aiValidate = { window: checkWindow, talk: checkTalk, intent: checkIntent, scriptOk: scriptOk };
})(typeof window !== 'undefined' ? window : globalThis);
