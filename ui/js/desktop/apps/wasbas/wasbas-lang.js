// WasBas IDE language mode (Part 0 §8.1). WasBasIDE.lang.support(cm, reference) returns the CodeMirror extensions of
// the WasBas mode:
// - a StreamLanguage tokenizer that follows the P1 lexer (internal/wasbas/lexer): "'" and Rem comments, "'''" doc
//   comments, '$ metacommands at the start of a line, /' ... '/ block comments, strings with "" escapes, &H/&O/&B and
//   decimal numbers with their suffixes, labels; keyword, type and builtin names come from the reference document
//   (§4.4) and match without regard to case; in a file whose line 1 is '$DIALECT: QB, the QB statement words
//   (QB_WORDS, P4b §11) are keywords too;
// - an indentation service and a fold service that follow the formatter's block rules (§4.3), with the P4a blocks
//   (Class, Interface, Enum, Property with Get/Set, Operator, Try/Catch/Finally, For Each, multi-line lambdas);
// - the language data for toggleComment ("'"), closeBrackets and indentOnInput.
// The tokenizer and the line scanner are plain functions over strings (WasBasIDE.lang.internal), so
// scripts/wasbas/test-editor-unit.mjs runs them without CodeMirror. Classic script.
(function () {
    'use strict';

    const IDE = window.WasBasIDE = window.WasBasIDE || {};

    // ---- tokenizer ---------------------------------------------------------------------------------------------------

    const IDENT_RE = /^(?:\p{L}|_(?=[\p{L}\p{Nd}_]))[\p{L}\p{Nd}_]*/u;
    const BASED_RE = /^&[hHoObB][0-9A-Za-z_]+/;
    const DECIMAL_RE = /^(?:\d[\d_]*(?:\.(?![\p{L}_])[\d_]*)?|\.\d[\d_]*)(?:[eEdD][+-]?\d[\d_]*)?/u;
    const MODERN_NUMBER_SUFFIX_RE = /^(?:UI|UL|D)(?![\p{L}\p{Nd}_])/iu;
    const DATE_RE = /^#\d{4}-\d{2}-\d{2}#/;
    const OPERATOR_RE = /^(?:<<=|>>=|<<|>>|<>|<=|>=|[-+*\/\\^&]=|[-+*\/\\^&=<>])/;
    const AMP_OPERAND_RE = /[\p{L}\p{Nd}_"(&.]/u;
    const LABEL_TAIL_RE = /^\s*:\s*(?:'.*)?$/;
    const BLANK_TAIL_RE = /^[ \t]*$/;
    const BUILTIN_NAME_RE = /^[\p{L}_][\p{L}\p{Nd}_]*[$%!#]?$/u;
    const BUILTIN_STYLE = 'variableName.special variableName.standard';
    // The name after these keywords is a definition. P4a adds class, interface, enum, property and operator; an
    // operator symbol is no identifier, so "operator" never marks one.
    const DEFINING = new Set(['sub', 'function', 'type', 'class', 'interface', 'enum', 'property', 'operator']);
    const NOT_DEFINING_AFTER = new Set(['end', 'exit', 'continue']);
    const INDENT_ON_INPUT = /^\s*(?:end\s+(?:if|while|with|select|sub|function|type|class|interface|enum|property|get|set|operator|try)|next|loop|wend|else|elseif|case|catch|finally|get|set)$/i;
    // The QB statement words of qbwords.Statements (P4b §4.1, plus the P4c graphics, sound, file and WAIT words). They
    // are keywords only in a file whose line 1 is the '$DIALECT: QB metacommand (source.DetectDialect); a project-wide
    // "dialect": "qb" does not reach the tokenizer.
    const QB_WORDS = new Set(['resume', 'error', 'defint', 'deflng', 'defsng', 'defdbl', 'defstr', 'def', 'declare',
        'common', 'swap', 'mid$', 'write', 'system', 'key', 'sound', 'play', 'screen', 'pset', 'preset', 'circle',
        'paint', 'draw', 'palette', 'open', 'close', 'kill', 'wait']);
    const QB_DIALECT_RE = /^[ \t]*' *\$dialect[ \t]*:[ \t]*qb[ \t]*$/i;
    const THREAD_START_RE = /^[ \t]+(?:\p{L}|_[\p{L}\p{Nd}_])/u;
    const PARALLEL_FOR_RE = /^[ \t]+for(?![\p{L}\p{Nd}_])/iu;
    const BOM = String.fromCodePoint(0xFEFF);

    function list(value) {
        return Array.isArray(value) ? value : [];
    }

    // wordSets(reference) -> {keywords, types, builtins}: lower-case Sets. Builtin names and aliases that are not
    // identifiers ("?", "Line Input") are left out; the tokenizer handles "?" itself.
    function wordSets(reference) {
        const ref = reference && typeof reference === 'object' ? reference : {};
        const keywords = new Set();
        const types = new Set();
        const builtins = new Set();
        list(ref.keywords).forEach(word => keywords.add(String(word).toLowerCase()));
        list(ref.types).forEach(word => types.add(String(word).toLowerCase()));
        list(ref.builtins).forEach(b => {
            if (!b) return;
            [b.name].concat(list(b.aliases)).forEach(name => {
                const key = String(name == null ? '' : name).toLowerCase();
                if (BUILTIN_NAME_RE.test(key)) builtins.add(key);
            });
        });
        return { keywords, types, builtins };
    }

    // settle ends a token that is not a word: the line has started, a member access or a definition name is over.
    function settle(state) {
        state.lineStart = false;
        state.afterDot = false;
        state.defNext = false;
        state.prev = '';
    }

    function blockComment(stream, state) {
        const end = stream.string.indexOf("'/", stream.pos);
        if (end < 0) {
            stream.skipToEnd();
        } else {
            stream.pos = end + 2;
            state.inBlock = false;
        }
        state.lineStart = false;
        return 'blockComment';
    }

    function readString(stream) {
        stream.next();
        while (!stream.eol()) {
            const ch = stream.next();
            if (ch === '"') {
                if (stream.peek() !== '"') return;
                stream.next();
            }
        }
    }

    // numberSuffix consumes %, !, # or the Long suffix &; & is the concatenation operator when an operand follows.
    function numberSuffix(stream, qb) {
        if (!qb && stream.match(MODERN_NUMBER_SUFFIX_RE)) return;
        const ch = stream.peek();
        if (ch === '%' || ch === '!' || ch === '#') {
            stream.next();
            return;
        }
        if (ch === '&') {
            const after = stream.string.charAt(stream.pos + 1);
            if (!after || !AMP_OPERAND_RE.test(after)) stream.next();
        }
    }

    function identifier(stream, state, words, text, atStart) {
        const lower = text.toLowerCase();
        if (lower === 'rem') {
            stream.skipToEnd();
            settle(state);
            return 'lineComment';
        }
        if (words.keywords.has(lower)) {
            const defines = DEFINING.has(lower) && !NOT_DEFINING_AFTER.has(state.prev);
            settle(state);
            state.prev = lower;
            state.defNext = defines;
            return lower === 'true' || lower === 'false' ? 'bool' : 'keyword';
        }
        // Thread (before a name) and Parallel (before For) are contextual words, not reserved ones.
        const context = lower === 'thread' ? THREAD_START_RE : lower === 'parallel' ? PARALLEL_FOR_RE : null;
        if (context && !state.afterDot && !state.defNext && !state.qb && stream.match(context, false)
            && !(lower === 'thread' && /^[ \t]+(?:as|is|isnot|and|or|xor|mod|to|step|then)(?![\p{L}\p{Nd}_])/iu.test(stream.string.slice(stream.pos)))) {
            settle(state);
            state.prev = lower;
            return 'keyword';
        }
        if (lower === 'with' && atStart && !state.qb && /^[ \t]+[^=.(\s]/.test(stream.string.slice(stream.pos))) {
            settle(state);
            state.prev = lower;
            return 'keyword';
        }
        let suffixed = '';
        const next = stream.peek();
        if (next === '$' || next === '%' || next === '!' || next === '#') suffixed = lower + stream.next();
        // MID$ is the QB statement only at the start of a statement; elsewhere it is the function.
        if (state.qb && !state.afterDot && QB_WORDS.has(suffixed || lower) && (atStart || suffixed !== 'mid$')) {
            settle(state);
            state.prev = lower;
            return 'keyword';
        }
        let style = 'variableName';
        if (state.afterDot) style = 'propertyName';
        else if (state.defNext) style = 'variableName.definition';
        else if (atStart && !suffixed && stream.match(LABEL_TAIL_RE, false)) style = 'labelName';
        else if (!suffixed && words.types.has(lower)) style = 'typeName';
        else if (words.builtins.has(suffixed || lower)) style = BUILTIN_STYLE;
        settle(state);
        state.prev = lower;
        return style;
    }

    function readToken(stream, state, words) {
        if (stream.sol()) {
            state.line++;
            if (state.line === 1) {
                const text = stream.string;
                state.qb = QB_DIALECT_RE.test(text.startsWith(BOM) ? text.slice(1) : text);
            }
            state.lineStart = !state.cont && state.paren === 0;
            state.cont = false;
            state.afterDot = false;
            state.defNext = false;
            state.prev = '';
        }
        if (state.inBlock) return blockComment(stream, state);
        if (stream.eatSpace()) return null;
        const atStart = state.lineStart;
        const ch = stream.peek();
        if (ch === "'") {
            const meta = atStart && stream.string.charAt(stream.pos + 1) === '$';
            const doc = stream.string.startsWith("'''", stream.pos);
            stream.skipToEnd();
            settle(state);
            return meta ? 'meta' : doc ? 'docComment' : 'lineComment';
        }
        if (ch === '/' && stream.string.charAt(stream.pos + 1) === "'") {
            stream.pos += 2;
            state.inBlock = true;
            return blockComment(stream, state);
        }
        if (ch === '$' && stream.string.charAt(stream.pos + 1) === '"' && !state.qb) {
            stream.next();
            readString(stream);
            settle(state);
            return 'string';
        }
        if (ch === '"') {
            readString(stream);
            if (!state.qb && /^[cC](?![\p{L}\p{Nd}_])/u.test(stream.string.slice(stream.pos))) stream.next();
            settle(state);
            return 'string';
        }
        if (!state.qb && stream.match(DATE_RE)) {
            settle(state);
            return 'number';
        }
        if (stream.match(BASED_RE) || stream.match(DECIMAL_RE)) {
            numberSuffix(stream, state.qb);
            settle(state);
            return atStart ? 'labelName' : 'number';
        }
        const word = stream.match(IDENT_RE);
        if (word) return identifier(stream, state, words, word[0], atStart);
        if (stream.match(OPERATOR_RE)) {
            settle(state);
            return 'operator';
        }
        stream.next();
        settle(state);
        switch (ch) {
            case '(':
                state.paren++;
                return 'paren';
            case ')':
                if (state.paren > 0) state.paren--;
                return 'paren';
            case '.':
                state.afterDot = true;
                return 'punctuation';
            case ',':
            case ';':
            case ':':
                return 'punctuation';
            case '?':
                return 'keyword';
            case '_':
                if (stream.match(BLANK_TAIL_RE, false)) {
                    state.cont = true;
                    return 'meta';
                }
                return 'invalid';
            case '#':
                // A file number (PRINT #1, ...) in a QB file; the # type suffix is taken with the name.
                return state.qb ? 'punctuation' : 'invalid';
            default:
                return 'invalid';
        }
    }

    // createParser(reference) -> a CodeMirror StreamParser for StreamLanguage.define.
    function createParser(reference) {
        const words = wordSets(reference);
        return {
            name: 'wasbas',
            startState: () => ({ inBlock: false, lineStart: true, cont: false, paren: 0, afterDot: false, defNext: false, prev: '', line: 0, qb: false }),
            // CodeMirror calls blankLine instead of token for an empty line; counting it keeps line 1 exact.
            blankLine: (state) => { state.line++; },
            token: (stream, state) => readToken(stream, state, words),
            languageData: {
                commentTokens: { line: "'" },
                closeBrackets: { brackets: ['(', '"'] },
                indentOnInput: INDENT_ON_INPUT
            }
        };
    }

    // ---- line scanner (indentation and folding, Part 0 §4.3) ---------------------------------------------------------

    const WORD_RE = /\s*([\p{L}_][\p{L}\p{Nd}_]*)([$%!#]?)/uy;
    const NAME_LABEL_RE = /^\s*([\p{L}_][\p{L}\p{Nd}_]*)\s*:\s*$/u;
    const NUMBER_LABEL_RE = /^\s*\d[\d_]*(?=[\s:]|$)/;
    const THEN_END_RE = /(?:^|[^\p{L}\p{Nd}_])then\s*$/iu;
    const CONT_RE = /(?:^|[^\p{L}\p{Nd}_])_\s*$/u;
    const CONT_TAIL_RE = /_\s*$/;
    const IDENT_CHAR_RE = /[\p{L}\p{Nd}_]/u;
    const REM_RE = /^rem(?![\p{L}\p{Nd}_])/iu;
    const CLOSERS = new Set(['if', 'while', 'with', 'select', 'sub', 'function', 'type', 'class', 'interface', 'enum', 'property', 'get', 'set', 'operator', 'try']);
    // MOD_WORDS are the formatter's modifier words (modWords and Shared). Like its skipMods, the scanner skips them
    // only in front of one of DECL_WORDS.
    const MOD_WORDS = new Set(['public', 'private', 'protected', 'shared', 'async', 'iterator', 'overridable', 'overrides', 'mustoverride', 'mustinherit',
        'notinheritable', 'readonly', 'default', 'friend', 'shadows', 'overloads', 'writeonly', 'notoverridable']);
    const DECL_WORDS = new Set(['sub', 'function', 'property', 'operator', 'class', 'interface', 'enum', 'type', 'const', 'dim']);
    // A Get or Set accessor opens its Property block directly in a class or TYPE body.
    const MEMBER_HOSTS = new Set(['class', 'type']);
    const ACCESSOR_RE = /^\s*(?:get|set)/i;
    const LAMBDA_RE = /(^|[^\p{L}\p{Nd}_.])(function|sub)\s*\(/giu;
    const TYPE_CONTEXT_RE = /(?:^|[^\p{L}\p{Nd}_])(?:as|of)\s*$/iu;
    const AS_START_RE = /^\s*as\s/i;
    const NOT_LABELS = new Set(['else', 'end', 'loop', 'next', 'wend', 'do', 'case', 'return', 'stop', 'print', 'input', 'exit', 'continue', 'restore', 'read', 'data']);
    const FOLD_SCAN_LIMIT = 20000;
    const INITIAL_SCAN = Object.freeze({ stack: Object.freeze([]), inBlock: false, paren: 0, pending: null });

    // stripLine(text, inBlock) -> {code, inBlock}: the line without comments; strings become "" so that their
    // content cannot look like code.
    function stripLine(text, inBlock, onString) {
        const source = String(text == null ? '' : text);
        let out = '';
        let block = !!inBlock;
        let i = 0;
        while (i < source.length) {
            if (block) {
                const end = source.indexOf("'/", i);
                if (end < 0) break;
                i = end + 2;
                block = false;
                out += ' ';
                continue;
            }
            const ch = source[i];
            if (ch === '"') {
                let j = i + 1;
                while (j < source.length) {
                    if (source[j] === '"') {
                        if (source[j + 1] === '"') {
                            j += 2;
                            continue;
                        }
                        if (onString) onString(source.slice(i + 1, j).replace(/""/g, '"'));
                        j++;
                        break;
                    }
                    j++;
                }
                out += '""';
                i = j;
                continue;
            }
            if (ch === '/' && source[i + 1] === "'") {
                block = true;
                i += 2;
                out += ' ';
                continue;
            }
            if (ch === "'") break;
            if ((ch === 'r' || ch === 'R') && !(i > 0 && IDENT_CHAR_RE.test(source[i - 1])) && REM_RE.test(source.slice(i, i + 4))) break;
            out += ch;
            i++;
        }
        return { code: out, inBlock: block };
    }

    // Match the compiler's string boundaries without treating disabled
    // loaders or strings embedded in an example as asset dependencies.
    function eachString(text, visit) {
        let block = false;
        for (const line of text.split(/\r\n?|\n/)) block = stripLine(line, block, visit).inBlock;
    }

    // A loader is an executable statement. Find the last safe line break
    // before the cursor, but keep the file's mandatory preamble first.
    function statementBoundary(doc, wanted) {
        let header = true, directive = false, block = false, continued = false, depth = 0, safe = 0;
        for (let n = 1; n <= doc.lines && (header || n <= wanted); n++) {
            const text = doc.line(n).text;
            const line = stripLine(text, block);
            if (!continued) {
                directive = header && (/^\s*(?:Option|Import)\b/i.test(line.code) ||
                    (n === 1 && /^\s*'\$DIALECT\b/i.test(text)));
                if (line.code.trim() && !directive) header = false;
            }
            block = line.inBlock;
            depth = Math.max(0, depth + parenDelta(line.code));
            continued = block || depth > 0 || CONT_RE.test(line.code);
            if (!continued && (n <= wanted || directive)) safe = n;
        }
        return safe;
    }

    function parenDelta(code) {
        let delta = 0;
        for (let i = 0; i < code.length; i++) {
            if (code[i] === '(') delta++;
            else if (code[i] === ')') delta--;
        }
        return delta;
    }

    function close(stack, kind) {
        const at = stack.lastIndexOf(kind);
        if (at >= 0) stack.length = at;
    }

    // statementLead(part) -> {w1, w2, flat}: the first two words of a statement, in lower case. Modifier words are
    // skipped only in front of a declaration keyword, like the formatter's skipMods, so a variable named Default
    // stays a statement word; flat marks a MustOverride header, which has no body.
    function statementLead(part) {
        const words = [];
        WORD_RE.lastIndex = 0;
        let m;
        while (words.length < 8 && (m = WORD_RE.exec(part))) words.push({ word: m[1].toLowerCase(), plain: !m[2] });
        let i = 0;
        while (i < words.length && words[i].plain && MOD_WORDS.has(words[i].word)) i++;
        if (i === words.length || !DECL_WORDS.has(words[i].word)) i = 0;
        const flat = words.slice(0, i).some(w => w.word === 'mustoverride');
        return { w1: words[i] ? words[i].word : '', w2: words[i + 1] ? words[i + 1].word : '', flat };
    }

    // closingParen(code, open) -> index of the ")" that closes the "(" at open, or -1.
    function closingParen(code, open) {
        let depth = 0;
        for (let i = open; i < code.length; i++) {
            if (code[i] === '(') depth++;
            else if (code[i] === ')' && --depth === 0) return i;
        }
        return -1;
    }

    // balanced(code) reports parentheses that close in order and all close.
    function balanced(code) {
        let depth = 0;
        for (const ch of code) {
            if (ch === '(') depth++;
            else if (ch === ')' && --depth < 0) return false;
        }
        return depth === 0;
    }

    // isAccessor(part, word) reports a Get or Set accessor line: Get alone, or Set alone or with its parameter list.
    function isAccessor(part, word) {
        const rest = part.replace(ACCESSOR_RE, '');
        if (!rest.trim()) return true;
        if (word !== 'set' || !/^\s*\(/.test(rest)) return false;
        const end = closingParen(rest, rest.indexOf('('));
        return end >= 0 && !rest.slice(end + 1).trim();
    }

    // lambdaKind(part) -> 'function', 'sub' or '': the kind of a multi-line lambda whose header ends the statement, as
    // in "Dim f As Function(Integer) As Integer = Function(x As Integer) As Integer" or "Return Sub()". Sub( and
    // Function( after As or Of name a function type; a single-line lambda has its body after the ")".
    function lambdaKind(part) {
        LAMBDA_RE.lastIndex = 0;
        let m;
        while ((m = LAMBDA_RE.exec(part))) {
            const at = m.index + m[1].length;
            if (TYPE_CONTEXT_RE.test(part.slice(0, at))) continue;
            const end = closingParen(part, LAMBDA_RE.lastIndex - 1);
            if (end < 0) return '';
            const kind = m[2].toLowerCase();
            const rest = part.slice(end + 1);
            if (!rest.trim()) return kind;
            if (kind === 'function' && AS_START_RE.test(rest) && balanced(rest)) return kind;
        }
        return '';
    }

    // analyze(code, stack) -> {indent, stack, min}: the indentation level of a logical line (from its first
    // statement), the block stack after it and the smallest stack depth reached while it closed blocks. As in the
    // formatter (internal/wasbas/format/layout.go), headers without a body open nothing: interface members,
    // MustOverride members and auto-properties. A line scanner cannot see whether Get or Set follows a Property
    // header, so the first accessor opens the Property block and its own block at once; the levels match the
    // formatter, but the header line does not fold. Catch and Finally sit at the level of their Try.
    function analyze(code, stackIn) {
        const stack = stackIn.slice();
        let min = stack.length;
        let indent = -1;
        const parts = code.split(':');
        for (let k = 0; k < parts.length; k++) {
            const part = parts[k];
            if (!part.trim()) continue;
            const s = statementLead(part);
            let lead = stack.length;
            if (s.w1) {
                const w1 = s.w1;
                const w2 = s.w2;
                const top = stack[stack.length - 1];
                if (w1 === 'if') {
                    // A block If ends its line with Then; a single-line If owns the rest of the line.
                    if (THEN_END_RE.test(parts.slice(k).join(':'))) stack.push('if');
                    if (indent < 0) indent = lead;
                    break;
                }
                switch (w1) {
                    case 'elseif':
                    case 'else':
                        if (top === 'if') lead = stack.length - 1;
                        break;
                    case 'catch':
                    case 'finally':
                        if (top === 'try') lead = stack.length - 1;
                        break;
                    case 'select':
                        if (w2 === 'case') stack.push('select');
                        break;
                    case 'case':
                        if (stack[stack.length - 1] === 'case') stack.pop();
                        min = Math.min(min, stack.length);
                        if (stack[stack.length - 1] === 'select') {
                            lead = stack.length;
                            stack.push('case');
                        }
                        break;
                    case 'end':
                        if (CLOSERS.has(w2)) {
                            close(stack, w2);
                            lead = stack.length;
                        }
                        break;
                    case 'for':
                        // For Each too: its Next closes it, not an enclosing For.
                        stack.push('for');
                        break;
                    case 'next':
                        close(stack, 'for');
                        lead = stack.length;
                        break;
                    case 'do':
                        stack.push('do');
                        break;
                    case 'loop':
                        close(stack, 'do');
                        lead = stack.length;
                        break;
                    case 'while':
                        stack.push('while');
                        break;
                    case 'with':
                        stack.push('with');
                        break;
                    case 'wend':
                        close(stack, 'while');
                        lead = stack.length;
                        break;
                    case 'sub':
                    case 'function':
                        // Interface members and MustOverride headers have no body.
                        if (!s.flat && top !== 'interface') stack.push(w1);
                        break;
                    case 'type':
                    case 'class':
                    case 'interface':
                    case 'enum':
                    case 'operator':
                    case 'try':
                        stack.push(w1);
                        break;
                    case 'get':
                    case 'set':
                        // The first accessor opens the Property block one level below the header.
                        if (!isAccessor(part, w1)) break;
                        if (MEMBER_HOSTS.has(top)) stack.push('property');
                        if (stack[stack.length - 1] === 'property') {
                            lead = stack.length;
                            stack.push(w1);
                        }
                        break;
                    default: {
                        const lambda = lambdaKind(part);
                        if (lambda) stack.push(lambda);
                        break;
                    }
                }
                min = Math.min(min, lead, stack.length);
            }
            if (indent < 0) indent = lead;
        }
        return { indent: indent < 0 ? stackIn.length : indent, stack, min };
    }

    // stepLine(state, text) -> {indent, label, blank, min, opens, next}. state is the scanner state before the line
    // ({stack, inBlock, paren, pending}); next is the state after it. A statement continued with " _" or open
    // parentheses is analyzed once its last line is read; its continuation lines are indented one level deeper.
    function stepLine(state, text) {
        const stripped = stripLine(text, state.inBlock);
        let code = stripped.code;
        const parenAfter = Math.max(0, state.paren + parenDelta(code));
        const continues = CONT_RE.test(code) || parenAfter > 0;
        if (CONT_RE.test(code)) code = code.replace(CONT_TAIL_RE, ' ');
        const next = { stack: state.stack, inBlock: stripped.inBlock, paren: continues ? parenAfter : 0, pending: null };
        if (state.pending !== null) {
            const joined = state.pending + ' ' + code;
            const result = { indent: state.stack.length + 1, label: false, blank: false, min: state.stack.length, opens: false, next };
            if (continues) {
                next.pending = joined;
            } else {
                const a = analyze(joined, state.stack);
                next.stack = a.stack;
                result.min = a.min;
                result.opens = a.stack.length > a.min;
            }
            return result;
        }
        if (!code.trim()) {
            return { indent: state.stack.length, label: false, blank: true, min: state.stack.length, opens: false, next };
        }
        let label = false;
        let body = code;
        const named = NAME_LABEL_RE.exec(code);
        if (named && !NOT_LABELS.has(named[1].toLowerCase())) {
            label = true;
            body = '';
        } else {
            const numbered = NUMBER_LABEL_RE.exec(code);
            if (numbered) {
                label = true;
                body = code.slice(numbered[0].length);
            }
        }
        const a = analyze(body, state.stack);
        if (continues) {
            next.pending = body;
            return { indent: a.indent, label, blank: false, min: state.stack.length, opens: false, next };
        }
        next.stack = a.stack;
        return { indent: a.indent, label, blank: false, min: a.min, opens: a.stack.length > a.min, next };
    }

    // A line source is {count, text(i)} with 0-based line indexes; a cache is {states: []} (states[i] = the scanner
    // state before line i) plus the fold results of foldEnd.
    function arraySource(lines) {
        return { count: lines.length, text: i => lines[i] };
    }

    function scanBefore(source, cache, index) {
        const states = cache.states;
        if (!states.length) states.push(INITIAL_SCAN);
        while (states.length <= index && states.length <= source.count) {
            const i = states.length - 1;
            states.push(stepLine(states[i], source.text(i)).next);
        }
        return states[Math.min(index, states.length - 1)];
    }

    // lineIndent(source, index, cache) -> indentation level of line index; 0 for labels; null inside a block comment.
    function lineIndent(source, index, cache) {
        const before = scanBefore(source, cache || { states: [] }, index);
        if (before.inBlock) return null;
        const result = stepLine(before, source.text(index));
        return result.label ? 0 : result.indent;
    }

    // foldEnd(source, index, cache) -> index of the line that closes the block opened on line index, or -1. One
    // forward pass resolves every block opened on the way, so later requests for nested lines come from the cache.
    function foldEnd(source, index, cache) {
        const c = cache || { states: [] };
        const folds = c.folds || (c.folds = new Map());
        if (folds.has(index)) return folds.get(index);
        const first = stepLine(scanBefore(source, c, index), source.text(index));
        if (!first.opens) {
            folds.set(index, -1);
            return -1;
        }
        const open = [{ line: index, depth: first.next.stack.length }];
        let state = first.next;
        const last = Math.min(source.count, index + 1 + FOLD_SCAN_LIMIT);
        for (let i = index + 1; i < last && open.length; i++) {
            if (c.states.length === i) c.states.push(state);
            const r = stepLine(state, source.text(i));
            while (open.length && r.min < open[open.length - 1].depth) folds.set(open.pop().line, i);
            if (r.opens && !folds.has(i)) open.push({ line: i, depth: r.next.stack.length });
            else if (!folds.has(i)) folds.set(i, -1);
            state = r.next;
        }
        open.forEach(o => folds.set(o.line, -1));
        return folds.get(index);
    }

    // ---- CodeMirror adapters -----------------------------------------------------------------------------------------

    const docCaches = new WeakMap();

    function docSource(doc) {
        return { count: doc.lines, text: i => doc.line(i + 1).text };
    }

    function docCache(doc) {
        let cache = docCaches.get(doc);
        if (!cache) {
            cache = { states: [] };
            docCaches.set(doc, cache);
        }
        return cache;
    }

    // indentAt is the indentService: columns for the line at pos. With a simulated line break (Enter) the part of
    // the line before the break counts as the previous line.
    function indentAt(cx, pos) {
        const doc = cx.state.doc;
        const line = doc.lineAt(pos);
        let before = scanBefore(docSource(doc), docCache(doc), line.number - 1);
        let text = line.text;
        const here = cx.lineAt(pos, 1);
        if (here.from > line.from) {
            before = stepLine(before, line.text.slice(0, here.from - line.from)).next;
            text = here.text;
        }
        if (before.inBlock) return null;
        const result = stepLine(before, text);
        return result.label ? 0 : result.indent * cx.unit;
    }

    // foldAt is the foldService: from the end of an opener line to the end of the line before its closer.
    function foldAt(state, lineStart, lineEnd) {
        const doc = state.doc;
        const line = doc.lineAt(lineStart);
        const end = foldEnd(docSource(doc), line.number - 1, docCache(doc));
        if (end < 0) return null;
        const to = doc.line(end + 1).from - 1;
        return to > lineEnd ? { from: lineEnd, to } : null;
    }

    function support(cm, reference) {
        const language = cm.StreamLanguage.define(createParser(reference));
        return [new cm.LanguageSupport(language, [cm.indentService.of(indentAt), cm.foldService.of(foldAt)])];
    }

    IDE.lang = {
        support, eachString, statementBoundary,
        internal: { createParser, wordSets, stripLine, stepLine, lineIndent, foldEnd, arraySource, initialScan: () => INITIAL_SCAN }
    };
})();
