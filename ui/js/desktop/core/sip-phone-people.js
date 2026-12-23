/* SIP phone: pure data about numbers, people, favourites, matching and call grouping (window.SipPhonePeople).
   No DOM and no bundle globals, so the module can be evaluated on its own. Every function accepts missing or
   broken input without throwing. */
;(function () {
    'use strict';

    const MAX_MATCHES = 3;
    const T9 = { a: 2, b: 2, c: 2, d: 3, e: 3, f: 3, g: 4, h: 4, i: 4, j: 5, k: 5, l: 5, m: 6, n: 6, o: 6, p: 7, q: 7, r: 7, s: 7, t: 8, u: 8, v: 8, w: 9, x: 9, y: 9, z: 9 };
    /* what can be typed into the field and still means a number */
    const DIALISH = /^[\d+*#\s().\/-]+$/;
    const TITLES = /(^|\s)(?:(?:prof|dr|dipl|mag|ing|med|rer|nat|phil|h\.\s?c)\.(?:-\p{L}+\.)?\s*)+/giu;

    let remembered = [];

    const str = value => (value === null || value === undefined ? '' : String(value));
    const list = value => (Array.isArray(value) ? value : []);
    const esc = value => str(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

    /* "Name" <sip:user@host;params> -> { user, host } */
    function address(value) {
        let text = str(value).trim();
        const angled = text.match(/<([^<>]*)>/);
        if (angled) text = angled[1].trim();
        text = text.replace(/^(sips?|tel):/i, '');
        const at = text.indexOf('@');
        const user = (at >= 0 ? text.slice(0, at) : text).split(/[;?]/)[0].trim();
        const host = at >= 0 ? text.slice(at + 1).split(/[;?>]/)[0].trim().toLowerCase() : '';
        return { user, host };
    }

    function digits(value) {
        return address(value).user.replace(/\D/g, '');
    }

    function line(value) {
        const parts = address(value);
        if (/\p{L}/u.test(parts.user)) return { letters: true, user: parts.user.toLowerCase(), host: parts.host };
        let number = parts.user.replace(/[^\d+*#]/g, '');
        let international = false;
        if (number.startsWith('+')) {
            international = true;
            number = number.slice(1);
        } else if (number.startsWith('00')) {
            international = true;
            number = number.slice(2);
        }
        return { letters: false, user: number.replace(/\+/g, ''), host: parts.host, international };
    }

    function nationalTail(national, international) {
        if (national.international || !international.international) return false;
        if (!/^0[1-9]/.test(national.user)) return false;
        if (national.user.length < 7 || international.user.length < 7) return false;
        const rest = national.user.slice(1);
        const country = international.user.length - rest.length;
        return country >= 1 && country <= 3 && international.user.endsWith(rest);
    }

    function sameNumber(a, b) {
        const left = line(a);
        const right = line(b);
        if (!left.user || !right.user || left.letters !== right.letters) return false;
        if (left.letters) return left.user === right.user && (!left.host || !right.host || left.host === right.host);
        return left.user === right.user || nationalTail(left, right) || nationalTail(right, left);
    }

    /* A number as a person reads it: no scheme, and no host behind a plain number. */
    function displayNumber(value) {
        const parts = address(value);
        if (!parts.host || (/^[\d+*#\s().-]+$/.test(parts.user) && parts.user)) return parts.user;
        return parts.user + '@' + parts.host;
    }

    /* ---------- names ---------- */

    function untitled(name) {
        const full = str(name).trim();
        const bare = full.replace(TITLES, '$1').trim();
        return bare || full;
    }

    function initials(name) {
        const words = untitled(name).split(/[\s_]+/)
            .map(word => Array.from(word.replace(/[^\p{L}\p{N}]/gu, '')))
            .filter(word => word.length);
        if (!words.length || !words.some(word => word.some(char => /\p{L}/u.test(char)))) return '';
        const first = words[0][0];
        const second = words.length > 1 ? words[words.length - 1][0] : words[0][1] || '';
        return (first + second).toUpperCase();
    }

    function firstName(name) {
        return untitled(name).split(/\s+/)[0] || '';
    }

    /* ---------- people ---------- */

    function contactName(contact) {
        const name = str(contact.name).trim();
        if (name) return name;
        return [contact.first_name, contact.last_name].map(part => str(part).trim()).filter(Boolean).join(' ');
    }

    function favoriteEntries(favorites) {
        return list(favorites)
            .map(item => (typeof item === 'string' ? { target: item, label: '' } : { target: str(item && item.target).trim(), label: str(item && item.label).trim() }))
            .filter(item => item.target);
    }

    function build(contacts, favorites) {
        const entries = favoriteEntries(Array.isArray(favorites) ? favorites : []);
        const rows = Array.isArray(contacts) ? contacts : list(contacts && contacts.contacts);
        const people = [];
        const keys = new Set();
        const unique = base => {
            let key = base;
            for (let n = 2; keys.has(key); n++) key = base + '#' + n;
            keys.add(key);
            return key;
        };
        for (const contact of rows) {
            if (!contact || typeof contact !== 'object') continue;
            const nums = [];
            for (const kind of ['mobile', 'phone']) {
                const value = str(contact[kind]).trim();
                if (value && !nums.some(num => num.value === value || sameNumber(num.value, value))) nums.push({ kind, value });
            }
            if (!nums.length) continue;
            const name = contactName(contact) || displayNumber(nums[0].value);
            const fav = entries.some(entry => nums.some(num => sameNumber(num.value, entry.target)));
            people.push({ key: unique('c:' + name.toLowerCase() + ':' + line(nums[0].value).user), name, nums, fav, only: false });
        }
        for (const entry of entries) {
            if (people.some(person => person.nums.some(num => num.value === entry.target || sameNumber(num.value, entry.target)))) continue;
            people.push({
                key: unique('f:' + entry.target.toLowerCase()),
                name: entry.label || displayNumber(entry.target) || entry.target,
                nums: [{ kind: 'phone', value: entry.target }],
                fav: true,
                only: true
            });
        }
        return people;
    }

    function byNumber(people, value) {
        const wanted = str(value).trim();
        if (!wanted) return null;
        let fallback = null;
        for (const person of list(people)) {
            const num = list(person && person.nums).find(item => str(item.value).trim().toLowerCase() === wanted.toLowerCase() || sameNumber(item.value, wanted));
            if (!num) continue;
            if (!person.only) return { person, num };
            fallback = fallback || { person, num };
        }
        return fallback;
    }

    function favorites(people, stored) {
        return favoriteEntries(stored).map(entry => {
            const found = byNumber(people, entry.target);
            const person = found ? found.person : null;
            /* a label that only repeats the number gives way to the name of the person it belongs to */
            const repeats = !entry.label || entry.label === entry.target || sameNumber(entry.label, entry.target);
            const label = repeats ? (person && !person.only ? person.name : displayNumber(entry.target) || entry.target) : entry.label;
            return { target: entry.target, label, person };
        });
    }

    /* ---------- matching ---------- */

    function t9Digit(char) {
        const base = char.toLowerCase().replace(/ß/g, 's').normalize('NFD').replace(/[^a-z]/g, '');
        return base ? String(T9[base[0]]) : '';
    }

    function mark(text, from, length) {
        const value = str(text);
        return esc(value.slice(0, from)) + '<mark>' + esc(value.slice(from, from + length)) + '</mark>' + esc(value.slice(from + length));
    }

    /* The first word whose T9 digits start with the typed ones: the range of its letters that were typed. */
    function t9Range(name, typed) {
        const words = /[^\s-]+/g;
        let word;
        while ((word = words.exec(name))) {
            let got = '';
            let index = word.index;
            for (const char of word[0]) {
                got += t9Digit(char);
                index += char.length;
                if (got.length >= typed.length) break;
            }
            if (got === typed) return { from: word.index, length: index - word.index };
        }
        return null;
    }

    /* Where the typed digits sit in the digits of a stored number: { at, length, prefix }. */
    function digitHit(value, typed) {
        const user = address(value).user;
        if (/\p{L}/u.test(user)) return null;
        const all = user.replace(/\D/g, '');
        const skip = !user.trim().startsWith('+') && all.startsWith('00') ? 2 : 0;
        const international = user.trim().startsWith('+') || skip === 2;
        const direct = all.indexOf(typed);
        if (direct === 0) return { at: 0, length: typed.length, prefix: true };
        /* a national number typed with its leading 0 also finds the international spelling */
        if (international && typed.startsWith('0')) {
            const whole = typed.startsWith('00');
            const rest = whole ? typed.slice(2) : typed.slice(1);
            if (rest) {
                for (const offset of whole ? [0] : [1, 2, 3]) {
                    if (all.substr(skip + offset, rest.length) === rest) return { at: skip + offset, length: rest.length, prefix: true };
                }
            }
        }
        return direct > 0 ? { at: direct, length: typed.length, prefix: false } : null;
    }

    function markDigits(text, at, length) {
        const value = str(text);
        let seen = 0;
        let from = -1;
        let to = -1;
        for (let i = 0; i < value.length; i++) {
            if (!/\d/.test(value[i])) continue;
            if (seen === at) from = i;
            if (seen === at + length - 1) {
                to = i;
                break;
            }
            seen++;
        }
        return from >= 0 && to >= 0 ? mark(value, from, to - from + 1) : esc(value);
    }

    /* the stored number text without scheme and, for plain numbers, without host */
    function shownValue(value) {
        const text = str(value).trim().replace(/^sips?:/i, '');
        return /^[\d+*#\s().-]+@/.test(text) ? text.slice(0, text.indexOf('@')) : text;
    }

    function matchDialish(person, query) {
        if (/^\d+$/.test(query)) {
            const range = t9Range(person.name, query);
            if (range && person.nums[0]) {
                return { score: 3, by: 't9', num: person.nums[0], html: { name: mark(person.name, range.from, range.length), sub: null } };
            }
        }
        const typed = query.replace(/\D/g, '');
        if (typed.length < 2) return null;
        for (const num of person.nums) {
            const hit = digitHit(num.value, typed);
            if (!hit) continue;
            return { score: hit.prefix ? 2 : 1, by: 'number', num, html: { name: esc(person.name), sub: markDigits(shownValue(num.value), hit.at, hit.length) } };
        }
        return null;
    }

    function matchText(person, query) {
        const lower = query.toLowerCase();
        const name = str(person.name);
        const at = name.toLowerCase().indexOf(lower);
        if (at >= 0 && person.nums[0]) {
            return { score: at === 0 || name[at - 1] === ' ' ? 3 : 1, by: 'name', num: person.nums[0], html: { name: mark(name, at, query.length), sub: null } };
        }
        const wanted = lower.replace(/^sips?:/, '');
        if (!wanted) return null;
        const num = person.nums.find(item => shownValue(item.value).includes('@') && shownValue(item.value).toLowerCase().startsWith(wanted));
        if (!num) return null;
        return { score: 2, by: 'number', num, html: { name: esc(name), sub: mark(shownValue(num.value), 0, wanted.length) } };
    }

    function match(people, input) {
        const query = str(input).trim();
        if (!query) return [];
        const dialish = DIALISH.test(query) && /[\d*#+]/.test(query);
        const seen = new Set();
        const hits = [];
        for (const person of list(people)) {
            if (!person || !Array.isArray(person.nums) || seen.has(person.key)) continue;
            const hit = dialish ? matchDialish(person, query) : matchText(person, query);
            if (!hit) continue;
            seen.add(person.key);
            hits.push({ person, num: hit.num, html: hit.html, score: hit.score + (person.fav ? 0.5 : 0), by: hit.by });
        }
        return hits.sort((a, b) => b.score - a.score).slice(0, MAX_MATCHES);
    }

    /* ---------- describing the other side ---------- */

    function remember(contacts, stored) {
        remembered = build(contacts, stored);
        return remembered;
    }

    function knownPeople() {
        return remembered;
    }

    function hueOf(name) {
        const look = typeof window !== 'undefined' ? window.SipPhoneLook : null;
        return look && typeof look.hue === 'function' ? look.hue(name) : 250;
    }

    function describe(remoteParty) {
        const number = displayNumber(remoteParty);
        const found = byNumber(remembered, remoteParty);
        if (!found) return { known: false, name: number, number, kind: '', hue: 250, initials: '' };
        const name = found.person.name;
        return { known: true, name, number, kind: found.num.kind, hue: hueOf(name), initials: initials(name) };
    }

    /* ---------- calls ---------- */

    function time(value) {
        const at = value ? Date.parse(value) : NaN;
        return Number.isFinite(at) ? at : NaN;
    }

    function callSeconds(call) {
        const from = time(call && call.answered_at);
        const to = time(call && call.ended_at);
        return Number.isFinite(from) && Number.isFinite(to) ? Math.max(0, Math.round((to - from) / 1000)) : 0;
    }

    const two = value => String(value).padStart(2, '0');
    const whole = seconds => Math.max(0, Math.floor(Number(seconds) || 0));

    function duration(seconds) {
        const total = whole(seconds);
        const hours = Math.floor(total / 3600);
        const minutes = Math.floor(total / 60) % 60;
        return (hours ? hours + ':' + two(minutes) : String(minutes)) + ':' + two(total % 60);
    }

    function clock(seconds) {
        const total = whole(seconds);
        return two(Math.floor(total / 60)) + ':' + two(total % 60);
    }

    /* an unanswered incoming call that ended by a click here, not because the caller gave up */
    const refusedHere = reason => reason === 'rejected' || reason === 'local_hangup';

    /* a call that is still going on is not history yet */
    const isOver = call => !!call.ended_at || !['ringing', 'connecting', 'active', 'ending'].includes(call.state);

    function callKind(call) {
        const inbound = call.direction === 'inbound';
        if (call.answered_at) return inbound ? 'in' : 'out';
        if (!inbound) return 'unreached';
        return refusedHere(call.end_reason) ? 'declined' : 'missed';
    }

    function localised(language, format) {
        try {
            return format(language || undefined);
        } catch (_) {
            return format(undefined);
        }
    }

    function dayHeading(at, now, language) {
        if (!Number.isFinite(at)) return '';
        const day = new Date(at);
        const today = new Date(now);
        const distance = Math.round((Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
            - Date.UTC(day.getFullYear(), day.getMonth(), day.getDate())) / 86400000);
        if (distance === 0 || distance === 1) {
            const text = localised(language, tag => new Intl.RelativeTimeFormat(tag, { numeric: 'auto' }).format(distance ? -1 : 0, 'day'));
            return text.charAt(0).toLocaleUpperCase() + text.slice(1);
        }
        return localised(language, tag => day.toLocaleDateString(tag, { weekday: 'long', day: 'numeric', month: 'long' }));
    }

    function groupCalls(calls, people, options) {
        const opts = options || {};
        const now = Number.isFinite(Number(opts.now)) && opts.now ? Number(opts.now) : Date.now();
        const query = str(opts.query).trim().toLowerCase();
        const queryDigits = DIALISH.test(query) ? query.replace(/\D/g, '') : '';
        const sorted = list(calls)
            .filter(call => call && typeof call === 'object')
            .filter(isOver)
            .map((call, index) => ({ call, index, at: time(call.started_at) }))
            .sort((a, b) => ((b.at || 0) - (a.at || 0)) || a.index - b.index);
        const groups = [];
        let group = null;
        let dayKey = null;
        for (const { call, at } of sorted) {
            const kind = callKind(call);
            if (opts.filter === 'missed' && kind !== 'missed') continue;
            const found = byNumber(people, call.remote_party);
            const person = found ? found.person : null;
            const number = displayNumber(call.remote_party);
            const name = person ? person.name : number;
            if (query && !name.toLowerCase().includes(query) && !number.toLowerCase().includes(query)
                && !(queryDigits && digits(call.remote_party).includes(queryDigits))) continue;
            const key = Number.isFinite(at) ? new Date(at).toDateString() : '';
            if (!group || key !== dayKey) {
                dayKey = key;
                group = { day: dayHeading(at, now, opts.lang), rows: [] };
                groups.push(group);
            }
            const last = group.rows[group.rows.length - 1];
            if (last && last.kind === kind && (str(last.call.remote_party) === str(call.remote_party) || sameNumber(last.call.remote_party, call.remote_party))) {
                last.count++;
                continue;
            }
            group.rows.push({
                key: str(call.id) || str(call.remote_party) + ':' + str(call.started_at),
                person,
                name,
                number,
                kind,
                seconds: callSeconds(call),
                time: Number.isFinite(at) ? localised(opts.lang, tag => new Date(at).toLocaleTimeString(tag, { hour: '2-digit', minute: '2-digit' })) : '',
                count: 1,
                call
            });
        }
        return groups;
    }

    window.SipPhonePeople = {
        digits, sameNumber, build, byNumber, favorites, match, initials, firstName,
        describe, remember, knownPeople, groupCalls, callKind, refusedHere, isOver, callSeconds, duration, clock
    };
})();
