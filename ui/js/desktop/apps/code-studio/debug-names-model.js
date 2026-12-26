/* Names in a text and what they mean, read from the syntax tree of the editor (Go, JavaScript with TypeScript, Python). Package D4.
   It asks nothing and draws nothing. A pattern on the text could not tell a call from a value, or two variables of one name.
     language          'go', 'python', or 'js' for everything else
     doc               the text of CodeMirror: line(n), lineAt(pos), sliceString(from, to)
     part              { name } for a.b, { index } for a[1], a["x"] and a[i]. The first one is the variable
     pathText(parts)   the expression in the words of the language

     readOnlyAt({ tree, doc, pos, side, selection }) -> { text, parts, from, to } or null
         The expression below the pointer (side: 1 on the letter behind pos, -1 on the one before it), or exactly the selected one, when it can do nothing but read: names, members, a literal or
         one simple name as index. Never what is called, nor with an operator, an assignment, await, a template or a comment in it.
         A getter, a proxy or a property of Python can still run code when it is read. Nobody can see that in a text.
     isSameVariable({ tree, doc, language, name, a, b })    whether the name at a means the same as at b, where the program stands
     placeOf({ tree, doc, language, line, column, name }) -> { pos, body }    where the program stands. name: that of the frame, for
         a function in one line. body: the node of the function, or the whole text
     usesUpTo({ tree, doc, language, place, line }) -> [{ parts, line, head, defines, paths }]    every name between the beginning of
         the function and this line that means what it means there. head: a parameter where it is declared; defines: it gets its value
         here; paths: all that is read with it, a, a.b, a.b[1] */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDebugNamesModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const LONGEST = 300;    // letters of an expression
    const DEEPEST = 400;    // a chain of ten thousand operators is as deep as it is long
    const WINDOW = 120;     // so many lines above the stop are looked at. Nobody sees more at once, and a function may have thousands

    const words = text => new Set(text.split(' '));
    const GO = { functions: words('FunctionDecl MethodDecl FunctionLiteral'), blocks: words('Block IfStatement ForStatement SwitchStatement TypeSwitchStatement SelectStatement') };
    const JS = { functions: words('FunctionDeclaration FunctionExpression ArrowFunction MethodDeclaration StaticBlock'), blocks: words('Block ForStatement SwitchStatement CatchClause') };
    const PYTHON = {
        functions: words('FunctionDefinition LambdaExpression'),
        blocks: words('ArrayComprehensionExpression SetComprehensionExpression DictionaryComprehensionExpression ComprehensionExpression ClassDefinition')
    };
    const tableOf = language => (language === 'go' ? GO : language === 'python' ? PYTHON : JS);

    const MEMBERS = words('SelectorExpr IndexExpr MemberExpression');
    const CALLS = words('CallExpr CallExpression NewExpression TaggedTemplateExpression');
    const FIELDS = words('FieldName PropertyName PrivatePropertyName');
    const LITERALS = words('String Number Rune');
    const GO_VARIABLES = words('Parameter VarDecl VarSpec ConstSpec RangeClause TypeSwitchStatement ReceiveStatement');

    const NAMES = words('VariableName VariableDefinition DefName PropertyDefinition this');
    const TYPES = words('TypeDef TypeAnnotation TypeArgs TypeArgList Decorator');

    const isSame = (a, b) => a.from === b.from && a.to === b.to && a.name === b.name;

    /* ---- Expressions that only read ---- */

    function childrenOf(node) {
        const children = [];
        for (let child = node.firstChild; child; child = child.nextSibling) {
            children.push(child);
            if (children.length > 6) break;
        }
        return children;
    }

    // [i], ["x"], [1]
    function indexOf(nodes, doc) {
        const [open, value, close, more] = nodes;
        if (more || !close || open.name !== '[' || close.name !== ']') return null;
        const text = doc.sliceString(value.from, value.to);
        const allowed = LITERALS.has(value.name) || (value.name === 'VariableName' && !value.firstChild);
        return allowed && !/[\r\n]/.test(text) ? { index: text } : null;
    }

    // What a member expression adds to the one it begins with.
    function partOf(node, doc) {
        const [, ...rest] = childrenOf(node);
        if (rest.length === 1 && rest[0].name === 'Subscript') return indexOf(childrenOf(rest[0]), doc);
        const maybe = rest[0] && rest[0].name === '?.';
        if (rest.length === 2 && (maybe || rest[0].name === '.') && FIELDS.has(rest[1].name)) return { name: doc.sliceString(rest[1].from, rest[1].to), ...(maybe && { maybe }) };
        const index = indexOf(maybe ? rest.slice(1) : rest, doc);
        return index && maybe ? { ...index, maybe } : index;
    }

    const pathText = parts => parts.map((part, i) => {
        if (!i) return part.name;
        if (part.index !== undefined) return `${part.maybe ? '?.' : ''}[${part.index}]`;
        return (part.maybe ? '?.' : '.') + part.name;
    }).join('');

    function isCalled(node) {
        const { parent } = node;
        if (!parent) return false;
        if (parent.name === 'Decorator') return true;
        if (!CALLS.has(parent.name)) return false;
        const first = parent.firstChild.name === 'new' ? parent.firstChild.nextSibling : parent.firstChild;
        return !!first && isSame(first, node);
    }

    // The name of a variable, not that of a function, a type, a key or a label.
    function isVariable(node, doc) {
        const { name, parent } = node;
        if (!parent || node.firstChild) return false;
        switch (name) {
            case 'this': return true;
            case 'DefName': return GO_VARIABLES.has(parent.name) && doc.sliceString(node.from, node.to) !== '_';
            case 'VariableDefinition': return !/^(?:Function|Class|Import|Enum|Interface|Type|Namespace)/.test(parent.name);
            case 'PropertyDefinition': return parent.name === 'Property' && isSame(parent.firstChild, parent.lastChild); // { a }
            case 'VariableName': return isVariableName(node, parent, doc);
            default: return false;
        }
    }

    function isVariableName(node, parent, doc) {
        const has = (side, kind) => !!node[side] && node[side].name === kind;
        switch (parent.name) {
            case 'Key': case 'TypeDef': case 'ImportStatement': case 'KeywordPattern': return false;
            case 'ClassPattern': return !isSame(parent.firstChild, node);
            case 'FunctionDefinition': case 'ClassDefinition': return false;
            case 'ArgList': return !has('nextSibling', 'AssignOp'); // f(key=1)
            case 'ParamList': return !has('prevSibling', 'AssignOp'); // f(a=b): b is read where the function is made
            default: return doc.sliceString(node.from, node.to) !== '_';
        }
    }

    // The parts of an expression that begins with a variable and only goes to its members. null for anything else.
    function partsOf(node, doc) {
        const parts = [];
        let at = node;
        while (MEMBERS.has(at.name)) {
            const part = partOf(at, doc);
            if (!part || parts.length > 40) return null;
            parts.unshift(part);
            at = at.firstChild;
        }
        return isVariable(at, doc) ? [{ name: doc.sliceString(at.from, at.to) }, ...parts] : null;
    }

    function readOnly(node, doc) {
        if (isCalled(node)) return null;
        const parts = partsOf(node, doc);
        const text = parts && pathText(parts);
        return text && text.length <= LONGEST ? { text, parts, from: node.from, to: node.to } : null;
    }

    function readOnlyAt({ tree, doc, pos, side = 0, selection = null }) {
        if (selection && selection.from < selection.to) {
            const chosen = readOnlySelection(tree, doc, selection);
            if (chosen !== undefined) return chosen;
        }
        // A position lies between two letters, and the pointer on one of them.
        for (const at of side ? [side] : [1, -1]) {
            const node = tree.resolveInner(pos, at);
            const found = node.from <= pos && node.to >= pos ? below(node, doc) : null;
            if (found) return found;
        }
        return null;
    }

    function below(node, doc) {
        if (node.firstChild) return null;
        const { parent } = node;
        if (!parent) return null;
        // a.b on "b", and a[1] on "[1]": as far as the pointer has come. a[i] on "i" is i.
        const member = parent.name === 'Subscript' ? parent.parent : parent;
        const inIndex = node.name === '[' || node.name === ']' || LITERALS.has(node.name);
        if (member && MEMBERS.has(member.name) && (FIELDS.has(node.name) || inIndex)) return readOnly(member, doc);
        return isVariable(node, doc) ? readOnly(node, doc) : null;
    }

    // undefined: only a piece of a word is selected, so what counts is the word.
    function readOnlySelection(tree, doc, { from, to }) {
        const text = doc.sliceString(from, Math.min(to, from + 2 * LONGEST + 1));
        const start = from + text.length - text.trimStart().length;
        const end = to - from > text.length ? to : from + text.trimEnd().length;
        if (start >= end || end - start > 2 * LONGEST) return null;
        let node = tree.resolveInner(start, 1);
        if (!node.firstChild && node.from <= start && node.to >= end && (node.from < start || node.to > end)) return undefined;
        while (node && node.to < end) node = node.parent;
        for (; node && node.from === start && node.to === end; node = node.parent) {
            const found = readOnly(node, doc);
            if (found) return found;
        }
        return null;
    }

    /* ---- Which variable a name means ---- */

    const newScope = (parent, kind) => ({ parent, kind, names: new Map(), outer: null });

    function define(scope, name, from = 0) {
        const known = scope.names.get(name);
        if (known === undefined || from < known) scope.names.set(name, from);
    }

    function functionScope(scope) {
        let at = scope;
        while (at.parent && at.kind !== 'function') at = at.parent;
        return at;
    }

    // Names in a class body are not seen by the methods in it.
    function meaning(scope, name, pos) {
        let passed = false;
        for (let at = scope; at; at = at.parent) {
            if (at.outer && at.outer.has(name)) return null;
            const from = at.kind === 'class' && passed ? undefined : at.names.get(name);
            if (from !== undefined && from <= pos) return at;
            if (at.kind === 'function') passed = true;
        }
        return null;
    }

    // Goes through a function or a whole text once. at: the positions whose scopes are wanted; a function inside that has none of
    // them has variables of its own, so nobody looks into it. from and to: only there. found(node, scope, owner) for every variable,
    // owner: the scope it is defined in by this very name.
    function readScopes({ top, doc, language, at, from = 0, to = Infinity, running = false, found = null }) {
        const table = tableOf(language);
        const scopes = at.map(() => null);
        const cursor = top.cursor();
        const text = () => doc.sliceString(cursor.from, cursor.to);
        const enter = scope => { at.forEach((pos, i) => { if (cursor.from <= pos && cursor.to >= pos) scopes[i] = scope; }); return scope; };

        const variable = (scope, role) => {
            const name = text();
            let owner = null;
            if (role === 'let') define(owner = scope, name, language === 'go' ? afterDefinition(cursor.node) : 0);
            else if (role === 'param' || role === 'var') define(owner = functionScope(scope), name);
            else if (role === 'target') define(owner = aroundLists(scope), name);
            if (found && cursor.from >= from) found(cursor.node, scope, owner, role);
        };

        const visit = (scope, role, depth) => {
            const { name } = cursor;
            if (cursor.to < from || cursor.from > to || depth > DEEPEST || TYPES.has(name)) return;
            if (NAMES.has(name)) {
                // What defines a name says so itself, only not in Python.
                const defines = language === 'python' || name === 'VariableDefinition' || name === 'DefName';
                variable(scope, !defines ? '' : name === 'DefName' && role !== 'param' ? 'let' : role);
                return;
            }
            if (name === 'ScopeStatement') { // global x, nonlocal x: it means the one outside.
                const own = functionScope(scope);
                own.outer = own.outer || new Set();
                cursor.node.getChildren('VariableName').forEach(node => own.outer.add(doc.sliceString(node.from, node.to)));
                return;
            }
            let inner = scope;
            if (table.functions.has(name)) {
                const inside = at.some(pos => cursor.from <= pos && cursor.to >= pos && !(running && language === 'python' && !isInPythonBody(cursor.node, pos)));
                if (depth && !inside) {
                    nameOfFunction(cursor.node, scope);
                    return;
                }
                if (depth) nameOfFunction(cursor.node, scope);
                inner = enter(newScope(scope, 'function'));
            } else if (table.blocks.has(name)) {
                if (name === 'ClassDefinition') nameOfFunction(cursor.node, scope);
                inner = enter(newScope(scope, name === 'ClassDefinition' ? 'class' : name === 'Block' || language !== 'python' ? 'block' : 'list'));
            }
            const roles = rolesIn(cursor, language, role);
            if (!cursor.firstChild()) return;
            let own = inner;
            let i = 0;
            do {
                // The clauses of Go stand side by side, and each has variables of its own.
                if (language === 'go' && cursor.name === 'Case') own = caseScope(inner);
                visit(own, roles(i++), depth + 1);
            } while (cursor.nextSibling());
            cursor.parent();
        };

        const caseScope = scope => {
            const node = cursor.node;
            const end = node.parent.to;
            const own = newScope(scope, 'block');
            let next = node.nextSibling;
            while (next && next.name !== 'Case') next = next.nextSibling;
            at.forEach((pos, i) => { if (node.from <= pos && pos < (next ? next.from : end)) scopes[i] = own; });
            return own;
        };

        const nameOfFunction = (node, scope) => {
            if (language === 'go') return;
            for (let child = node.firstChild; child; child = child.nextSibling) {
                if (child.name === 'ParamList' || child.name === 'ArgList' || child.name === 'Body' || child.name === 'Block') return;
                if (child.name === 'VariableName' || child.name === 'VariableDefinition') define(scope, doc.sliceString(child.from, child.to));
            }
        };

        const root = enter(newScope(null, 'function'));
        visit(root, '', 0);
        return scopes.map(scope => scope || root);
    }

    // x := 1 is not known in itself, but behind it.
    const afterDefinition = node => (node.parent.name === 'TypeSwitchStatement' ? node.to : node.parent.to);

    // A walrus in a list belongs to the function around it, the name behind "for" to the list. That one comes with role 'let'.
    function aroundLists(scope) {
        let at = scope;
        while (at.parent && at.kind === 'list') at = at.parent;
        return at;
    }

    const NONE = () => '';

    // What the variables in the parts of a node are there: '' read, 'param', 'let' (of the nearest block), 'var' (of the function),
    // 'target' of an assignment.
    function rolesIn(cursor, language, role) {
        const { name } = cursor;
        if (language === 'go') return name === 'Parameters' || (name === 'Parameter' && role === 'param') ? () => 'param' : NONE;
        if (language !== 'python') return scriptRoles(cursor, name, role);
        return pythonRoles(cursor.node, name, role);
    }

    function scriptRoles(cursor, name, role) {
        if (name === 'ParamList') return () => 'param';
        if (name === 'VariableDeclaration' || name === 'ForOfSpec' || name === 'ForInSpec') {
            const node = cursor.node;
            const kind = node.getChild('var') ? 'var' : 'let';
            return () => kind;
        }
        if (name === 'CatchClause') return () => 'let';
        if (name === 'AssignmentExpression') return NONE;
        // The names in a pattern are what the pattern is.
        return /Pattern|Property$|^Spread/.test(name) ? () => role : NONE;
    }

    function pythonRoles(node, name, role) {
        const names = childrenNames(node);
        const between = (open, close, kind) => {
            let on = false;
            const roles = names.map(child => {
                if (child === close) on = false;
                const own = on ? kind : '';
                if (child === open) on = true;
                return own;
            });
            return i => roles[i] || '';
        };
        switch (name) {
            case 'ParamList': return i => (names[i] === 'VariableName' && names[i - 1] !== 'AssignOp' ? 'param' : '');
            case 'AssignStatement': { const last = names.lastIndexOf('AssignOp'); return i => (i < last ? 'target' : ''); }
            case 'UpdateStatement': case 'NamedExpression': return i => (i === 0 ? 'target' : '');
            case 'CapturePattern': return () => 'target';
            case 'ForStatement': return between('for', 'in', 'target');
            case 'ArrayComprehensionExpression': case 'SetComprehensionExpression': case 'DictionaryComprehensionExpression': case 'ComprehensionExpression': return between('for', 'in', 'let');
            case 'WithStatement': case 'TryStatement': return i => (names[i - 1] === 'as' ? 'target' : '');
            case 'ImportStatement': return () => 'target';
            case 'TupleExpression': case 'ArrayExpression': case 'ParenthesizedExpression': return () => (role === 'target' || role === 'let' ? role : '');
            default: return NONE;
        }
    }

    function childrenNames(node) {
        const names = [];
        for (let child = node.firstChild; child; child = child.nextSibling) names.push(child.name);
        return names;
    }

    // From the inside to the outside. running: only those that can be running there, else also the classes of Python.
    function functionsAround(tree, pos, language, running = true) {
        const { functions, blocks } = tableOf(language);
        const found = [];
        for (let node = tree.resolveInner(pos, 1); node; node = node.parent) {
            const isClass = !running && node.name === 'ClassDefinition' && blocks.has(node.name);
            if (isClass || (functions.has(node.name) && !(running && language === 'python' && !isInPythonBody(node, pos)))) found.push(node);
        }
        return found;
    }

    // In the line with "def" the function is made, and nothing of it runs.
    function isInPythonBody(node, pos) {
        const from = node.getChild(node.name === 'LambdaExpression' ? ':' : 'Body');
        return !!from && pos >= from.from;
    }

    // A page can have several texts of code in it.
    function wholeText(tree, pos) {
        let node = tree.resolveInner(pos, 1);
        while (node.parent && !node.type.isTop) node = node.parent;
        return node;
    }

    function isSameVariable({ tree, doc, language, name, a, b }) {
        const tops = [a, b].map(pos => functionsAround(tree, pos, language, false).at(-1) || null);
        const both = tops[0] && tops[1] && isSame(tops[0], tops[1]);
        const meant = (top, positions) => {
            if (!top) return positions.map(() => null);
            // Where a name is defined it means what it defines, although it is known only behind that.
            let defined = null;
            const found = (node, _scope, owner) => { if (owner && !(owner.outer && owner.outer.has(name)) && node.from <= a && node.to >= a && doc.sliceString(node.from, node.to) === name) defined = owner; };
            return readScopes({ top, doc, language, at: positions, found }).map((scope, i) => (positions[i] === a && i === 0 && defined) || meaning(scope, name, positions[i]));
        };
        const [first, second] = both ? meant(tops[0], [a, b]) : [...meant(tops[0], [a]), ...meant(tops[1], [b])];
        return first === second;
    }

    /* ---- The function where the program stands ---- */

    // store.(*Store).List.func1 and main.main.func2.1: so many functions lie inside the one that has a name.
    const depthIn = name => ((/((?:\.(?:func)?\d+)+)$/.exec(String(name || '')) || ['', ''])[1].match(/\.(?:func)?\d+/g) || []).length;

    function placeOf({ tree, doc, language, line, column = 0, name = '' }) {
        const { from, to, text } = doc.line(line);
        const first = from + text.length - text.trimStart().length;
        let pos = Math.min(to, column > 1 ? Math.max(first, from + column - 1) : first);
        let around = functionsAround(tree, pos, language);
        const inside = innerPlace(language, name, around.length);
        if (inside) {
            tree.iterate({
                from: pos, to,
                enter: node => {
                    if (node.from < from || !inside.has(node.name) || around.length >= inside.depth) return;
                    const start = node.node.getChild('Block') || node.node.getChild(':') || node;
                    if (inside.depth !== Infinity && start.name !== 'Block') return;
                    pos = Math.min(to, start.from + 1);
                    around = functionsAround(tree, pos, language);
                    if (inside.depth === Infinity) inside.depth = 0;
                }
            });
        }
        return { pos, body: around[0] || wholeText(tree, pos) };
    }

    // A function that stands in the line of its call is found by the name of the frame, when nobody says the column.
    function innerPlace(language, name, depth) {
        const functions = language === 'go' ? GO.functions : /^<lambda>$/.test(name) ? words('LambdaExpression') : /^<(?:list|dict|set)comp>$|^<genexpr>$/.test(name) ? PYTHON.blocks : null;
        if (!functions || (language !== 'go' && language !== 'python')) return null;
        if (language === 'go' && depthIn(name) + 1 <= depth) return null;
        return { depth: language === 'go' ? depthIn(name) + 1 : Infinity, has: kind => kind !== 'ClassDefinition' && functions.has(kind) };
    }

    function usesUpTo({ tree, doc, language, place, line }) {
        const { pos, body } = place;
        const until = doc.line(line).to;
        let from = Math.max(body.from, line > WINDOW ? doc.line(line - WINDOW).from : 0);
        // A block that began above the window has variables nobody would know of.
        for (let node = tree.resolveInner(from, 1); node && node.from >= body.from && node.from < from; node = node.parent) if (node.to < pos) from = node.to;
        const seen = [];
        const isFunction = tableOf(language).functions.has(body.name);
        const [scope] = readScopes({
            top: body, doc, language, at: [pos], from, to: until, running: true,
            found: (node, scope, owner, role) => { if (isVariable(node, doc)) seen.push({ node, scope, owner, role }); }
        });
        const heads = isFunction ? parametersOf(body) : [];
        heads.filter(node => node.from < from).forEach(node => seen.push({ node, scope: null, owner: null, role: 'param' }));
        const here = new Map();
        const now = name => {
            if (!here.has(name)) here.set(name, meaning(scope, name, pos));
            return here.get(name);
        };
        const uses = [];
        seen.forEach(({ node, scope: own, owner, role }) => {
            const name = doc.sliceString(node.from, node.to);
            if (own && now(name) !== (language !== 'python' && owner ? owner : meaning(own, name, node.from))) return;
            const paths = pathsFrom(node, doc);
            if (!paths.length) return;
            const at = doc.lineAt(node.from).number;
            uses.push({ parts: paths[0], line: at, head: role === 'param' && heads.some(head => isSame(head, node)), defines: !!owner && role !== 'param' && !inLoop(node, body), paths });
        });
        return uses;
    }

    // The head of a loop is reached again and again, and then its variables have a value.
    function inLoop(node, body) {
        for (let at = node.parent, i = 0; at && i < 4 && at.from >= body.from; at = at.parent, i++) if (/^For|^RangeClause$/.test(at.name)) return true;
        return false;
    }

    // Not the receiver of a method, and not the results that have names.
    function parametersOf(body) {
        const lists = body.getChildren('Parameters');
        const list = body.name === 'MethodDecl' ? lists[1] : lists[0] || body.getChild('ParamList');
        const found = [];
        if (!list) return found;
        list.cursor().iterate(node => {
            if (['DefName', 'VariableDefinition', 'VariableName'].includes(node.name)) found.push(node.node);
            return !/^(?:TypeDef|FunctionType|ArrowFunction|FunctionExpression|LambdaExpression)$/.test(node.name);
        });
        return found;
    }

    // a, a.b and a.b[1] of a.b[1].c(): c is called.
    function pathsFrom(node, doc) {
        if (isCalled(node)) return [];
        const paths = [[{ name: doc.sliceString(node.from, node.to) }]];
        for (let at = node; at.parent && MEMBERS.has(at.parent.name) && isSame(at.parent.firstChild, at) && paths.length < 12; at = at.parent) {
            const part = isCalled(at.parent) ? null : partOf(at.parent, doc);
            if (!part) break;
            paths.push([...paths.at(-1), part]);
        }
        return paths;
    }

    return { readOnlyAt, isSameVariable, placeOf, usesUpTo, pathText };
});
