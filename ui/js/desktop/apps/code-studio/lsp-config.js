// What Code Studio tells the language servers: what the page can do, and how they shall work. Pure, tested against the
// recorded answers of the servers in the runtime image (lsp-config.test.cjs).
//
// gopls and TypeScript send no hints unless they are asked to. They are always asked for both kinds, names and types;
// which of them are shown is decided in the page, so that the switches work at once and the same for every server.
// Pyright asks for "python" and "pyright" and does the same with an empty answer as with its defaults. clangd and wasbas-lsp
// ask for nothing.
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioLSPConfig = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const SYMBOL_KINDS = Array.from({ length: 26 }, (_, i) => i + 1);

    // Merged into the capabilities of the client library, which knows none of these. applyEdit, documentChanges, prepareRename
    // and the code action support serve the actions. Servers that can watch files keep doing it themselves (no dynamic
    // registration); Code Studio's own writes are reported with didChangeWatchedFiles either way.
    const CLIENT_CAPABILITIES = {
        workspace: {
            configuration: true,
            applyEdit: true,
            workspaceEdit: { documentChanges: true },
            didChangeWatchedFiles: { dynamicRegistration: false },
            symbol: { symbolKind: { valueSet: SYMBOL_KINDS } },
            inlayHint: { refreshSupport: true }
        },
        textDocument: {
            synchronization: { didSave: true },
            rename: { prepareSupport: true },
            documentSymbol: { hierarchicalDocumentSymbolSupport: true, symbolKind: { valueSet: SYMBOL_KINDS } },
            inlayHint: {},
            callHierarchy: {},
            implementation: { linkSupport: true },
            typeDefinition: { linkSupport: true },
            codeAction: {
                codeActionLiteralSupport: {
                    codeActionKind: {
                        valueSet: ['', 'quickfix', 'refactor', 'refactor.extract', 'refactor.inline', 'refactor.rewrite', 'source',
                            'source.organizeImports', 'source.fixAll']
                    }
                },
                isPreferredSupport: true,
                disabledSupport: true,
                dataSupport: true,
                resolveSupport: { properties: ['edit'] }
            }
        }
    };

    // By the section that a server asks for with workspace/configuration.
    const SECTIONS = {
        gopls: {
            hints: { parameterNames: true, compositeLiteralFields: true, assignVariableTypes: true, rangeVariableTypes: true },
            symbolScope: 'workspace' // Otherwise a search for symbols answers with a hundred of the standard library.
        }
    };

    // Sent with the first request. typescript-language-server reads its preferences only there.
    const INITIALIZATION_OPTIONS = {
        typescript: {
            preferences: {
                includeInlayParameterNameHints: 'all',
                includeInlayParameterNameHintsWhenArgumentMatchesName: false,
                includeInlayVariableTypeHints: true,
                includeInlayVariableTypeHintsWhenTypeMatchesName: false,
                includeInlayPropertyDeclarationTypeHints: true,
                includeInlayFunctionParameterTypeHints: true,
                includeInlayFunctionLikeReturnTypeHints: true
            }
        }
    };

    const own = (table, key) => (Object.prototype.hasOwnProperty.call(table, key) ? table[key] : null);

    function initializationOptions(language) {
        return own(INITIALIZATION_OPTIONS, language) || undefined;
    }

    // One answer for each item, null where there is nothing to say.
    function configuration(params) {
        const items = params && Array.isArray(params.items) ? params.items : [];
        return items.map(item => own(SECTIONS, String(item && item.section || '')));
    }

    // The request that brings hints: LSP 3.17, or the older one of clangd before version 15. '' without support.
    function hintMethod(capabilities) {
        if (!capabilities) return '';
        if (capabilities.inlayHintProvider) return 'textDocument/inlayHint';
        return capabilities.clangdInlayHintsProvider ? 'clangd/inlayHints' : '';
    }

    return { CLIENT_CAPABILITIES, initializationOptions, configuration, hintMethod };
});
