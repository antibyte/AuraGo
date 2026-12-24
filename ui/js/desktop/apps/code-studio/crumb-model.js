// Which declarations are around the caret, read from the syntax tree of the editor: Store and Put for a Go method, the keys
// of a JSON file, the elements of an HTML page. breadcrumbs.js shows them behind the name of the file.
(function (root, factory) {
    const model = factory();
    if (typeof module === 'object' && module.exports) module.exports = model;
    else root.CodeStudioCrumbModel = model;
})(typeof self !== 'undefined' ? self : this, function () {
    const FUNCTION = 'function';
    const TYPE = 'type';
    const FIELD = 'variable';
    // The nodes of the Lezer grammars that open a crumb. The value is the kind that the outline has for it as well.
    const DECLARATIONS = {
        FunctionDecl: FUNCTION, MethodDecl: FUNCTION, FunctionDeclaration: FUNCTION, FunctionDefinition: FUNCTION, FunctionItem: FUNCTION,
        MethodDeclaration: FUNCTION, ConstructorDeclaration: FUNCTION, MacroDefinition: FUNCTION,
        ClassDeclaration: 'class', ClassDefinition: 'class', ClassSpecifier: 'class',
        TypeSpec: TYPE, InterfaceDeclaration: TYPE, EnumDeclaration: TYPE, TypeAliasDeclaration: TYPE, NamespaceDeclaration: TYPE, NamespaceDefinition: TYPE,
        StructSpecifier: TYPE, UnionSpecifier: TYPE, EnumSpecifier: TYPE, StructItem: TYPE, UnionItem: TYPE, EnumItem: TYPE, TraitItem: TYPE, ImplItem: TYPE, ModItem: TYPE,
        TraitDeclaration: TYPE, RecordDeclaration: TYPE, AnnotationTypeDeclaration: TYPE,
        Property: FIELD, Pair: FIELD, VariableDeclaration: FUNCTION, PropertyDeclaration: FUNCTION, RuleSet: TYPE, MediaStatement: TYPE, KeyframesStatement: TYPE, Element: TYPE
    };
    const NAMES = new Set(['DefName', 'FieldName', 'VariableDefinition', 'TypeDefinition', 'PropertyDefinition', 'PrivatePropertyDefinition', 'VariableName',
        'BoundIdentifier', 'TypeIdentifier', 'Identifier', 'FieldIdentifier', 'ScopedIdentifier', 'Definition', 'Name', 'PropertyName', 'Key', 'TagName', 'KeyframeName']);
    // Where the name is one level deeper than the declaration.
    const NAME_HOLDERS = new Set(['FunctionDeclarator', 'PointerDeclarator', 'ReferenceDeclarator', 'OpenTag', 'SelfClosingTag']);
    const FUNCTION_VALUES = new Set(['ArrowFunction', 'FunctionExpression', 'ClassExpression']);
    const MAX_NAME = 60;

    function children(node) {
        const list = [];
        for (let child = node && node.firstChild; child; child = child.nextSibling) list.push(child);
        return list;
    }

    function clean(text) {
        const line = String(text || '').replace(/\s+/g, ' ').trim();
        return line.length > MAX_NAME ? line.slice(0, MAX_NAME - 1) + String.fromCharCode(0x2026) : line;
    }

    function nameOf(node, read) {
        for (const child of children(node)) {
            if (NAMES.has(child.name)) return clean(read(child.from, child.to));
            if (NAME_HOLDERS.has(child.name)) return nameOf(child, read);
        }
        return '';
    }

    // The type a Go method belongs to: "func (s *Store) Put" => Store
    function receiverOf(node, read) {
        const list = [children(node).find(child => child.name === 'Parameters')];
        while (list.length) {
            const next = list.shift();
            if (!next) continue;
            if (next.name === 'TypeName') return clean(read(next.from, next.to));
            list.push(...children(next));
        }
        return '';
    }

    // The names of one node from the outside in, usually one.
    function describe(node, read) {
        const kind = DECLARATIONS[node.name];
        if (!kind) return [];
        const entry = (name, as = kind) => (name ? [{ name, kind: as, from: node.from }] : []);
        const parts = children(node);
        switch (node.name) {
            case 'MethodDecl': return [...entry(receiverOf(node, read), TYPE), ...entry(nameOf(node, read))];
            // Only a function stored under a name is a place; the variables inside of it are not.
            case 'VariableDeclaration':
            case 'PropertyDeclaration': return parts.some(child => FUNCTION_VALUES.has(child.name)) ? entry(nameOf(node, read)) : [];
            // Go calls every part of a literal like that, and in it there is no tag.
            case 'Element': return parts.some(child => NAME_HOLDERS.has(child.name)) ? entry(nameOf(node, read)) : [];
            case 'Property': {
                // In code only a function; the options in a call are no places.
                if (node.parent && node.parent.name === 'ObjectExpression' && !parts.some(child => FUNCTION_VALUES.has(child.name) || child.name === 'ParamList')) return [];
                const name = nameOf(node, read).replace(/^(["'])(.*)\1$/, '$2');
                return entry(name, parts.some(child => FUNCTION_VALUES.has(child.name) || child.name === 'ParamList') ? FUNCTION : kind);
            }
            case 'Pair': return entry(nameOf(node, read).replace(/^(["'])(.*)\1$/, '$2'));
            case 'ImplItem': {
                const types = parts.filter(child => child.name === 'TypeIdentifier' || child.name === 'GenericType' || child.name === 'ScopedTypeIdentifier');
                const last = types[types.length - 1];
                return entry(last ? clean(read(last.from, last.to)) : '');
            }
            case 'RuleSet':
            case 'MediaStatement': {
                const block = parts.find(child => child.name === 'Block');
                return entry(clean(read(node.from, block ? block.from : node.to)));
            }
            default: return entry(nameOf(node, read));
        }
    }

    // node: the innermost node at the caret. read(from, to) returns the text. => [{ name, kind, from }] from the outside in.
    function symbolsAt(node, read) {
        const path = [];
        for (let at = node; at; at = at.parent) path.unshift(...describe(at, read));
        return path;
    }

    return { symbolsAt };
});
