(function () {
    'use strict';

    const LEVELS = ['DEBUG', 'INFO', 'WARN', 'ERROR'];
    const STORAGE_PREFIX = 'aurago.desktop.log_viewer.filters.';
    const MAX_HIGHLIGHT_SPANS = 64;

    function cloneLevels(source) {
        const levels = {};
        LEVELS.forEach((level) => {
            levels[level] = !source || source[level] !== false;
        });
        return levels;
    }

    function compileRegex(query) {
        try {
            return new RegExp(query, 'i');
        } catch (_) {
            return null;
        }
    }

    function validateRegex(query) {
        const raw = String(query == null ? '' : query).trim();
        if (!raw) return { valid: true, regex: null, error: '' };
        try {
            return { valid: true, regex: new RegExp(raw, 'i'), error: '' };
        } catch (err) {
            return { valid: false, regex: null, error: err && err.message ? String(err.message) : 'Invalid regular expression' };
        }
    }

    function highlightParts(text, query, isRegex) {
        const source = String(text == null ? '' : text);
        const rawQuery = String(query == null ? '' : query).trim();
        if (!source || !rawQuery) return [{ text: source, match: false }];

        const parts = [];
        let matches = 0;

        if (isRegex) {
            let re;
            try {
                re = new RegExp(rawQuery, 'gi');
            } catch (_) {
                return [{ text: source, match: false }];
            }
            let lastIndex = 0;
            let m;
            while ((m = re.exec(source)) !== null) {
                if (m[0].length === 0) {
                    re.lastIndex += 1;
                    if (re.lastIndex > source.length) break;
                    continue;
                }
                if (m.index > lastIndex) {
                    parts.push({ text: source.slice(lastIndex, m.index), match: false });
                }
                parts.push({ text: m[0], match: true });
                lastIndex = m.index + m[0].length;
                matches += 1;
                if (matches >= MAX_HIGHLIGHT_SPANS) break;
            }
            if (lastIndex < source.length) {
                parts.push({ text: source.slice(lastIndex), match: false });
            }
            return parts.length ? parts : [{ text: source, match: false }];
        }

        const hayLower = source.toLowerCase();
        const needle = rawQuery.toLowerCase();
        const needleLen = needle.length;
        if (!needleLen) return [{ text: source, match: false }];
        let cursor = 0;
        let idx = hayLower.indexOf(needle, cursor);
        while (idx !== -1 && matches < MAX_HIGHLIGHT_SPANS) {
            if (idx > cursor) {
                parts.push({ text: source.slice(cursor, idx), match: false });
            }
            parts.push({ text: source.slice(idx, idx + needleLen), match: true });
            cursor = idx + needleLen;
            matches += 1;
            idx = hayLower.indexOf(needle, cursor);
        }
        if (cursor < source.length) {
            parts.push({ text: source.slice(cursor), match: false });
        }
        return parts.length ? parts : [{ text: source, match: false }];
    }

    function normalizedLevel(record) {
        const raw = String(record && record.level || '').toUpperCase();
        if (raw === 'DEBUG' || raw === 'INFO' || raw === 'WARN' || raw === 'ERROR') return raw;
        return 'INFO';
    }

    function recordText(record) {
        if (!record) return '';
        const attrs = record.attrs && typeof record.attrs === 'object'
            ? Object.keys(record.attrs).map((key) => key + '=' + record.attrs[key]).join(' ')
            : '';
        return [record.raw, record.msg, record.level, record.time, attrs].join(' ');
    }

    function create(initial) {
        const state = {
            levels: cloneLevels(initial && initial.levels),
            query: String((initial && initial.query) || ''),
            regex: !!(initial && initial.regex)
        };

        function apply(records) {
            const list = Array.isArray(records) ? records : [];
            const query = state.query.trim();
            const matcher = state.regex && query ? compileRegex(query) : null;
            const needle = query.toLowerCase();
            return list.filter((record) => {
                const level = String(record && record.level || '').toUpperCase();
                if (level && state.levels[level] === false) return false;
                if (!level && state.levels.INFO === false) return false;
                if (!query) return true;
                const hay = recordText(record);
                if (state.regex) return !!(matcher && matcher.test(hay));
                return hay.toLowerCase().indexOf(needle) !== -1;
            });
        }

        function countLevels(records) {
            const counts = { DEBUG: 0, INFO: 0, WARN: 0, ERROR: 0 };
            const list = Array.isArray(records) ? records : [];
            for (let i = 0; i < list.length; i += 1) {
                counts[normalizedLevel(list[i])] += 1;
            }
            return counts;
        }

        function toggleLevel(level) {
            const key = String(level || '').toUpperCase();
            if (!Object.prototype.hasOwnProperty.call(state.levels, key)) return state.levels[key];
            state.levels[key] = !state.levels[key];
            return state.levels[key];
        }

        function soloLevel(level) {
            const key = String(level || '').toUpperCase();
            if (!Object.prototype.hasOwnProperty.call(state.levels, key)) return;
            const onlyThisOn = LEVELS.every((item) => (item === key ? state.levels[item] !== false : state.levels[item] === false));
            LEVELS.forEach((item) => {
                state.levels[item] = onlyThisOn ? true : item === key;
            });
        }

        function reset() {
            state.query = '';
            state.regex = false;
            LEVELS.forEach((item) => {
                state.levels[item] = true;
            });
        }

        function hasActiveFilters() {
            if (state.query.trim() !== '') return true;
            return LEVELS.some((item) => state.levels[item] === false);
        }

        function regexInvalid() {
            const trimmed = state.query.trim();
            return !!(state.regex && trimmed && !compileRegex(trimmed));
        }

        function setQuery(query) {
            state.query = String(query == null ? '' : query);
            return state.query;
        }

        function setRegex(enabled) {
            state.regex = !!enabled;
            return state.regex;
        }

        function serialize() {
            return {
                levels: cloneLevels(state.levels),
                query: state.query,
                regex: state.regex
            };
        }

        function deserialize(data) {
            if (!data || typeof data !== 'object') return serialize();
            state.levels = cloneLevels(data.levels);
            state.query = String(data.query || '');
            state.regex = !!data.regex;
            return serialize();
        }

        function persist(windowId) {
            if (!windowId) return;
            try {
                localStorage.setItem(STORAGE_PREFIX + windowId, JSON.stringify(serialize()));
            } catch (_) {}
        }

        function restore(windowId) {
            if (!windowId) return serialize();
            try {
                const raw = localStorage.getItem(STORAGE_PREFIX + windowId);
                if (!raw) return serialize();
                return deserialize(JSON.parse(raw));
            } catch (_) {
                return serialize();
            }
        }

        return {
            levels: state.levels,
            apply,
            countLevels,
            toggleLevel,
            soloLevel,
            reset,
            hasActiveFilters,
            regexInvalid,
            setQuery,
            setRegex,
            serialize,
            deserialize,
            persist,
            restore,
            get query() { return state.query; },
            get regex() { return state.regex; },
            LEVELS
        };
    }

    window.LogViewerFilters = { create, LEVELS, STORAGE_PREFIX, compileRegex, validateRegex, highlightParts };
}());
