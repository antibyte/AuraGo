/*
 * OpenSCAD language support for the AuraGo desktop editor.
 *
 * The module never imports CodeMirror itself: the editor hands it the loaded
 * bundle namespace (`cm`) and gets plain extensions back, so a missing bundle
 * degrades to the plain textarea editor instead of breaking the app.
 *
 * What it provides:
 *   - a streaming tokenizer (keywords, built-ins, special variables, strings,
 *     numbers, comments, operators) exposed as a StreamLanguage,
 *   - token decorations that reuse the app's `.tok-*` palette, so highlighting
 *     follows the desktop theme instead of CodeMirror's hardcoded colours,
 *   - completion data (built-ins with snippets, keywords, special variables)
 *     plus document symbols scanned from the model,
 *   - brace-block folding for the fold gutter.
 */
(function () {
    'use strict';

    const TOKEN = {
        keyword: 'keyword',
        bool: 'bool',
        atom: 'atom',
        number: 'number',
        string: 'string',
        comment: 'comment',
        operator: 'operator',
        variable: 'variableName',
        special: 'variableName.special',
        call: 'variableName.function',
        define: 'variableName.definition.function',
        builtin: 'variableName.standard.function'
    };

    // Node type name (as produced by the stream language) -> CSS class.
    const TOKEN_CLASSES = {
        'keyword': 'tok-keyword',
        'bool': 'tok-bool',
        'atom': 'tok-bool',
        'number': 'tok-number',
        'string': 'tok-string',
        'comment': 'tok-comment',
        'operator': 'tok-operator',
        'variableName': 'tok-variable',
        'variableName.special': 'tok-special',
        'variableName.function': 'tok-function',
        'variableName.definition.function': 'tok-function tok-definition',
        'variableName.standard.function': 'tok-function tok-builtin'
    };

    const KEYWORDS = new Set(['module', 'function', 'if', 'else', 'for', 'let', 'assign', 'each', 'include', 'use']);
    const DEFINITION_KEYWORDS = new Set(['module', 'function']);
    const DIRECTIVE_KEYWORDS = new Set(['include', 'use']);
    const CONSTANTS = new Set(['true', 'false', 'undef']);

    // [name, signature, snippet, info]
    const MODULE_DEFS = [
        ['cube', 'cube(size, center)', 'cube([${10}, ${10}, ${10}], center = ${false});', 'Box primitive.'],
        ['sphere', 'sphere(r | d)', 'sphere(r = ${10});', 'Sphere primitive.'],
        ['cylinder', 'cylinder(h, r | r1, r2, center)', 'cylinder(h = ${20}, r = ${5}, center = ${false});', 'Cylinder or cone primitive.'],
        ['polyhedron', 'polyhedron(points, faces, convexity)', 'polyhedron(points = [${}], faces = [${}], convexity = ${1});', 'Solid built from points and faces.'],
        ['square', 'square(size, center)', 'square([${10}, ${10}], center = ${false});', '2D square primitive.'],
        ['circle', 'circle(r | d)', 'circle(r = ${10});', '2D circle primitive.'],
        ['polygon', 'polygon(points, paths, convexity)', 'polygon(points = [${}]);', '2D polygon.'],
        ['text', 'text(text, size, font, halign, valign)', 'text("${text}", size = ${10});', '2D text outline.'],
        ['surface', 'surface(file, center, invert, convexity)', null, 'Height map from a file.'],
        ['import', 'import(file, convexity, layer)', 'import("${file.scad}");', 'Import geometry from a file.'],
        ['translate', 'translate(v)', 'translate([${0}, ${0}, ${0}])', 'Move child geometry.'],
        ['rotate', 'rotate(a, v)', 'rotate([${0}, ${0}, ${0}])', 'Rotate child geometry.'],
        ['scale', 'scale(v)', 'scale([${1}, ${1}, ${1}])', 'Scale child geometry.'],
        ['resize', 'resize(newsize, auto)', 'resize([${10}, ${10}, ${10}])', 'Resize to exact dimensions.'],
        ['mirror', 'mirror(v)', 'mirror([${1}, ${0}, ${0}])', 'Mirror across a plane.'],
        ['multmatrix', 'multmatrix(m)', 'multmatrix([${}])', 'Apply an affine matrix.'],
        ['color', 'color(c, alpha)', 'color([${1}, ${0.5}, ${0}])', 'Colour child geometry (preview only).'],
        ['offset', 'offset(r | delta, chamfer)', 'offset(r = ${1})', 'Grow or shrink 2D geometry.'],
        ['hull', 'hull()', 'hull() {\n\t${}\n}', 'Convex hull of the children.'],
        ['minkowski', 'minkowski()', 'minkowski() {\n\t${}\n}', 'Minkowski sum of the children.'],
        ['union', 'union()', 'union() {\n\t${}\n}', 'Merge the children.'],
        ['difference', 'difference()', 'difference() {\n\t${}\n}', 'Subtract later children from the first.'],
        ['intersection', 'intersection()', 'intersection() {\n\t${}\n}', 'Keep the common volume.'],
        ['render', 'render(convexity)', 'render() {\n\t${}\n}', 'Force evaluation of the children.'],
        ['projection', 'projection(cut)', 'projection(cut = ${false})', 'Project 3D geometry to 2D.'],
        ['linear_extrude', 'linear_extrude(height, center, convexity, twist, slices, scale)', 'linear_extrude(height = ${10}, center = ${false})', 'Extrude 2D geometry along Z.'],
        ['rotate_extrude', 'rotate_extrude(angle, convexity)', 'rotate_extrude(angle = ${360})', 'Revolve 2D geometry around Z.'],
        ['children', 'children(i)', 'children(${...});', 'Instantiate the child modules.'],
        ['echo', 'echo(...)', 'echo(${...});', 'Print values to the log.'],
        ['assert', 'assert(cond, message)', 'assert(${condition}, "${message}");', 'Abort when the condition is false.'],
        ['let', 'let(...)', null, 'Bind local variables in an expression.'],
        ['assign', 'assign(...)', null, 'Bind local variables (deprecated).']
    ];

    const FUNCTION_DEFS = [
        ['abs', 'abs(x)', null, 'Absolute value.'],
        ['sign', 'sign(x)', null, 'Sign of a number.'],
        ['sin', 'sin(x)', null, 'Sine of an angle in degrees.'],
        ['cos', 'cos(x)', null, 'Cosine of an angle in degrees.'],
        ['tan', 'tan(x)', null, 'Tangent of an angle in degrees.'],
        ['asin', 'asin(x)', null, 'Arc sine in degrees.'],
        ['acos', 'acos(x)', null, 'Arc cosine in degrees.'],
        ['atan', 'atan(x)', null, 'Arc tangent in degrees.'],
        ['atan2', 'atan2(y, x)', null, 'Two-argument arc tangent in degrees.'],
        ['floor', 'floor(x)', null, 'Round down.'],
        ['round', 'round(x)', null, 'Round to the nearest integer.'],
        ['ceil', 'ceil(x)', null, 'Round up.'],
        ['ln', 'ln(x)', null, 'Natural logarithm.'],
        ['len', 'len(x)', null, 'Length of a string, vector or list.'],
        ['log', 'log(x)', null, 'Base-10 logarithm.'],
        ['pow', 'pow(base, exp)', null, 'Power.'],
        ['sqrt', 'sqrt(x)', null, 'Square root.'],
        ['exp', 'exp(x)', null, 'e to the power of x.'],
        ['rands', 'rands(min, max, count, seed)', null, 'Random numbers in a range.'],
        ['min', 'min(a, b, ...)', null, 'Smallest value.'],
        ['max', 'max(a, b, ...)', null, 'Largest value.'],
        ['concat', 'concat(...)', null, 'Join lists or strings.'],
        ['lookup', 'lookup(key, table)', null, 'Interpolate in a key/value table.'],
        ['str', 'str(...)', null, 'Convert values to a string.'],
        ['chr', 'chr(code)', null, 'Character for a Unicode code point.'],
        ['ord', 'ord(str)', null, 'Code point of a character.'],
        ['search', 'search(match, table, num, index)', null, 'Find matches in a table.'],
        ['version', 'version()', null, 'OpenSCAD version string.'],
        ['version_num', 'version_num()', null, 'OpenSCAD version number.'],
        ['norm', 'norm(v)', null, 'Euclidean norm of a vector.'],
        ['cross', 'cross(a, b)', null, 'Cross product.'],
        ['is_undef', 'is_undef(x)', null, 'True when the value is undef.'],
        ['is_list', 'is_list(x)', null, 'True for lists.'],
        ['is_num', 'is_num(x)', null, 'True for numbers.'],
        ['is_bool', 'is_bool(x)', null, 'True for booleans.'],
        ['is_string', 'is_string(x)', null, 'True for strings.'],
        ['is_function', 'is_function(x)', null, 'True for functions.'],
        ['assert', 'assert(cond, message)', null, 'Abort when the condition is false.'],
        ['echo', 'echo(...)', null, 'Print values to the log.']
    ];

    const KEYWORD_DEFS = [
        ['module', 'module name(params) { ... }', 'module ${name}(${params}) {\n\t${}\n}'],
        ['function', 'function name(params) = expr;', 'function ${name}(${params}) = ${};'],
        ['if', 'if (cond) { ... }', 'if (${condition}) {\n\t${}\n}'],
        ['else', 'else { ... }', 'else {\n\t${}\n}'],
        ['for', 'for (i = [start:end]) { ... }', 'for (${i} = [${0}:${10}]) {\n\t${}\n}'],
        ['let', 'let (a = 1, ...) expr', 'let (${a} = ${1}) '],
        ['assign', 'assign (a = 1, ...) expr', null],
        ['each', 'each list', null],
        ['include', 'include <file>', 'include <${file.scad}>'],
        ['use', 'use <file>', 'use <${file.scad}>']
    ];

    const CONSTANT_DEFS = [
        ['true', 'boolean true'],
        ['false', 'boolean false'],
        ['undef', 'undefined value']
    ];

    const SPECIAL_VARIABLE_DEFS = [
        ['$fa', 'minimum angle per fragment'],
        ['$fs', 'minimum fragment size'],
        ['$fn', 'fragments per full circle'],
        ['$t', 'animation time in seconds'],
        ['$vpr', 'viewport rotation'],
        ['$vpt', 'viewport translation'],
        ['$vpd', 'viewport camera distance'],
        ['$children', 'number of child modules'],
        ['$preview', 'true while previewing'],
        ['$parent_modules', 'number of parent modules']
    ];

    const BUILTIN_NAMES = new Set(
        MODULE_DEFS.map(def => def[0]).concat(FUNCTION_DEFS.map(def => def[0]))
    );
    const SPECIAL_VARIABLE_NAMES = new Set(SPECIAL_VARIABLE_DEFS.map(def => def[0]));

    const NUMBER_RE = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/;
    const SPECIAL_RE = /^\$[A-Za-z_]\w*/;
    const IDENT_RE = /^[A-Za-z_]\w*/;
    const OPERATOR_RE = /^(?:<=|>=|==|!=|&&|\|\||\+=|-=|\*=|\/=|%=|\^=|[-+*/%^<>=!?:])/;

    const languageData = {
        commentTokens: { line: '//', block: { open: '/*', close: '*/' } },
        closeBrackets: { brackets: ['(', '[', '{', '"'] },
        wordChars: '$',
        indentOnInput: /^\s*[}\])]$/
    };

    function startState() {
        return { blockComment: false, defineName: false, directive: false };
    }

    function token(stream, state) {
        if (state.blockComment) {
            if (stream.skipTo('*/')) {
                stream.next();
                stream.next();
                state.blockComment = false;
            } else {
                stream.skipToEnd();
            }
            return TOKEN.comment;
        }
        if (stream.sol()) {
            state.defineName = false;
            state.directive = false;
        }
        if (stream.eatSpace()) return null;
        if (stream.eol()) return null;

        // Flags only survive whitespace, so `module  foo(` and `include <a.scad>` keep working.
        const inDirective = state.directive;
        const expectName = state.defineName;
        state.directive = false;
        state.defineName = false;

        if (stream.match('//')) {
            stream.skipToEnd();
            return TOKEN.comment;
        }
        if (stream.match('/*')) {
            if (stream.skipTo('*/')) {
                stream.next();
                stream.next();
            } else {
                stream.skipToEnd();
                state.blockComment = true;
            }
            return TOKEN.comment;
        }
        if (inDirective && stream.peek() === '<') {
            stream.next();
            while (!stream.eol() && stream.next() !== '>') { /* consume the path */ }
            return TOKEN.string;
        }
        if (stream.peek() === '"') {
            stream.next();
            while (!stream.eol()) {
                const ch = stream.next();
                if (ch === '\\') {
                    if (!stream.eol()) stream.next();
                    continue;
                }
                if (ch === '"') break;
            }
            return TOKEN.string;
        }
        if (stream.match(NUMBER_RE)) return TOKEN.number;
        if (stream.match(SPECIAL_RE)) return TOKEN.special;

        const word = stream.match(IDENT_RE);
        if (word) {
            const name = word[0];
            if (expectName) return TOKEN.define;
            if (KEYWORDS.has(name)) {
                if (DEFINITION_KEYWORDS.has(name)) state.defineName = true;
                if (DIRECTIVE_KEYWORDS.has(name)) state.directive = true;
                return TOKEN.keyword;
            }
            if (CONSTANTS.has(name)) return name === 'undef' ? TOKEN.atom : TOKEN.bool;
            if (BUILTIN_NAMES.has(name)) return TOKEN.builtin;
            if (stream.peek() === '(') return TOKEN.call;
            return TOKEN.variable;
        }
        if (stream.match(OPERATOR_RE)) return TOKEN.operator;
        stream.next();
        return null;
    }

    function countIndent(text, unit) {
        let columns = 0;
        for (let i = 0; i < text.length; i++) {
            const ch = text.charAt(i);
            if (ch === ' ') columns++;
            else if (ch === '\t') columns += unit;
            else break;
        }
        return columns;
    }

    function stripLineComment(text) {
        const at = text.indexOf('//');
        return at < 0 ? text : text.slice(0, at);
    }

    function indent(state, textAfter, cx) {
        const doc = cx.state.doc;
        const line = cx.lineAt(cx.pos);
        const unit = cx.unit || 2;
        let columns = 0;
        if (line.from > 0) {
            const prev = doc.lineAt(line.from - 1);
            columns = countIndent(prev.text, unit);
            if (/[{(\[]\s*$/.test(stripLineComment(prev.text).trim())) columns += unit;
        }
        if (/^\s*[}\])]/.test(textAfter)) columns = Math.max(0, columns - unit);
        return columns;
    }

    function tokenHighlighter(cm) {
        const marks = Object.create(null);

        function mark(className) {
            return marks[className] || (marks[className] = cm.Decoration.mark({ class: className }));
        }

        function build(view) {
            const tree = cm.syntaxTree(view.state);
            const ranges = [];
            const visible = view.visibleRanges;
            for (let i = 0; i < visible.length; i++) {
                tree.iterate({
                    from: visible[i].from,
                    to: visible[i].to,
                    enter: function (node) {
                        const className = TOKEN_CLASSES[node.type.name];
                        if (className && node.to > node.from) ranges.push(mark(className).range(node.from, node.to));
                    }
                });
            }
            return { tree: tree, decorations: cm.Decoration.set(ranges, true) };
        }

        function TokenHighlighter(view) {
            const built = build(view);
            this.tree = built.tree;
            this.decorations = built.decorations;
        }

        TokenHighlighter.prototype.update = function (update) {
            const tree = cm.syntaxTree(update.state);
            if (!update.docChanged && !update.viewportChanged && tree === this.tree) return;
            const built = build(update.view);
            this.tree = built.tree;
            this.decorations = built.decorations;
        };

        return cm.ViewPlugin.fromClass(TokenHighlighter, {
            decorations: function (plugin) { return plugin.decorations; }
        });
    }

    function indexOfUnquoted(text, needle) {
        let inString = false;
        for (let i = 0; i < text.length; i++) {
            const ch = text.charAt(i);
            const next = text.charAt(i + 1);
            if (inString) {
                if (ch === '\\') { i++; continue; }
                if (ch === '"') inString = false;
                continue;
            }
            if (ch === '/' && next === '/') return -1;
            if (ch === '/' && next === '*') return -1;
            if (ch === '"') { inString = true; continue; }
            if (ch === needle) return i;
        }
        return -1;
    }

    // Fold the body of the first `{ ... }` block that opens on the given line.
    function findBraceFold(state, lineStart) {
        const doc = state.doc;
        const first = doc.lineAt(lineStart);
        const open = indexOfUnquoted(first.text, '{');
        if (open < 0) return null;

        let depth = 0;
        let inBlockComment = false;
        const lastLine = Math.min(doc.lines, first.number + 600);
        for (let number = first.number; number <= lastLine; number++) {
            const line = doc.line(number);
            const text = line.text;
            for (let i = number === first.number ? open : 0; i < text.length; i++) {
                const ch = text.charAt(i);
                const next = text.charAt(i + 1);
                if (inBlockComment) {
                    if (ch === '*' && next === '/') { inBlockComment = false; i++; }
                    continue;
                }
                if (ch === '/' && next === '/') break;
                if (ch === '/' && next === '*') { inBlockComment = true; i++; continue; }
                if (ch === '"') {
                    i++;
                    while (i < text.length) {
                        if (text.charAt(i) === '\\') { i += 2; continue; }
                        if (text.charAt(i) === '"') break;
                        i++;
                    }
                    continue;
                }
                if (ch === '{') {
                    depth++;
                } else if (ch === '}') {
                    depth--;
                    if (depth === 0) {
                        const from = first.from + open + 1;
                        const to = line.from + i;
                        if (to <= from || doc.lineAt(from).number === line.number) return null;
                        return { from: from, to: to };
                    }
                }
            }
        }
        return null;
    }

    function createFoldService() {
        const cache = typeof WeakMap === 'function' ? new WeakMap() : null;
        return function (state, lineStart) {
            const doc = state.doc;
            let folds = null;
            if (cache) {
                folds = cache.get(doc);
                if (!folds) {
                    folds = new Map();
                    cache.set(doc, folds);
                }
                const key = doc.lineAt(lineStart).number;
                if (folds.has(key)) return folds.get(key);
                const fold = findBraceFold(state, lineStart);
                folds.set(key, fold);
                return fold;
            }
            return findBraceFold(state, lineStart);
        };
    }

    function collapseParams(params) {
        return String(params || '').replace(/\s+/g, ' ').trim();
    }

    function collectDocSymbols(doc) {
        const text = typeof doc === 'string' ? doc : String(doc && doc.toString ? doc.toString() : '');
        const symbols = [];
        const seen = new Set();
        const add = function (name, type, detail, boost) {
            if (!name || seen.has(name) || KEYWORDS.has(name) || BUILTIN_NAMES.has(name)) return;
            seen.add(name);
            symbols.push({ label: name, type: type, detail: detail, boost: boost });
        };

        const defRe = /(?:^|\n)[ \t]*(module|function)[ \t]+([A-Za-z_]\w*)[ \t]*\(([^)]*)\)/g;
        let match;
        while ((match = defRe.exec(text)) !== null) {
            const kind = match[1] === 'module' ? 'class' : 'function';
            add(match[2], kind, kind + ' ' + match[2] + '(' + collapseParams(match[3]) + ')', 2);
        }

        const varRe = /(?:^|\n)[ \t]*([A-Za-z_]\w*)[ \t]*=(?!=)/g;
        while ((match = varRe.exec(text)) !== null) {
            add(match[1], 'variable', 'variable', 1);
        }
        return symbols;
    }

    function buildStaticOptions(cm) {
        const options = [];
        const push = function (def, type, boost) {
            const base = {
                label: def[0],
                type: type,
                detail: def[1] || '',
                info: def[3] || undefined,
                boost: boost || 0
            };
            options.push(def[2] && cm && cm.snippetCompletion ? cm.snippetCompletion(def[2], base) : base);
        };
        MODULE_DEFS.forEach(def => push(def, 'function', 0));
        FUNCTION_DEFS.forEach(def => push(def, 'function', 0));
        KEYWORD_DEFS.forEach(def => push(def, 'keyword', 0));
        CONSTANT_DEFS.forEach(def => push([def[0], def[1], null, ''], 'constant', 0));
        SPECIAL_VARIABLE_DEFS.forEach(def => push([def[0], def[1], null, ''], 'variable', 0));
        return options;
    }

    function createCompletionSource(cm) {
        let staticOptions = null;
        const symbolCache = typeof WeakMap === 'function' ? new WeakMap() : null;

        function symbolsFor(doc) {
            if (!symbolCache) return collectDocSymbols(doc);
            let symbols = symbolCache.get(doc);
            if (!symbols) {
                symbols = collectDocSymbols(doc);
                symbolCache.set(doc, symbols);
            }
            return symbols;
        }

        return function (context) {
            const word = context.matchBefore(/[\w$]+/);
            if (!word || (word.from === word.to && !context.explicit)) return null;
            if (!staticOptions) staticOptions = buildStaticOptions(cm);
            return {
                from: word.from,
                options: staticOptions.concat(symbolsFor(context.state.doc)),
                validFor: /^[\w$]*$/
            };
        };
    }

    function create(cm) {
        if (!cm || !cm.StreamLanguage || !cm.ViewPlugin || !cm.Decoration || !cm.syntaxTree || !cm.foldService) return null;
        const language = cm.StreamLanguage.define({
            name: 'openscad',
            startState: startState,
            token: token,
            indent: indent,
            blankLine: function () {},
            languageData: languageData
        });
        return [language, tokenHighlighter(cm), cm.foldService.of(createFoldService())];
    }

    window.OpenSCADLanguage = {
        create: create,
        completionSource: createCompletionSource,
        collectSymbols: collectDocSymbols,
        findFold: findBraceFold,
        tokenClasses: TOKEN_CLASSES,
        keywords: KEYWORDS,
        builtins: BUILTIN_NAMES,
        specialVariables: SPECIAL_VARIABLE_NAMES
    };
})();
