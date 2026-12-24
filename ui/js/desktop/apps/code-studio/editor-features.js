    // What an editor shows besides the text, each with a switch: the minimap, the head lines that stay, the guides of the
    // indentation, the samples of colours, the colours of brackets, and the snippets among the suggestions. The switches are
    // in the settings under "Editor" and in the menu "View"; the parts themselves are in minimap.js, editor-sticky.js,
    // editor-indent.js, editor-swatches.js, editor-pairs.js and editor-snippets.js.

    const EDITOR_FEATURES = ['minimap', 'stickyScroll', 'indentGuides', 'bracketColors', 'colorSwatches', 'snippets'];

    // For normalizeEditorSettings(): all of them are on until somebody switches them off.
    function normalizeEditorFeatures(value) {
        return Object.fromEntries(EDITOR_FEATURES.map(key => [key, value[key] !== false]));
    }

    // An extension of the editor that a setting switches on and off, in every open editor at once.
    function registerSwitchedExtension(name, key, extension) {
        let shown;
        registerEditorExtension(name, {
            ...extension,
            enabled() {
                shown = editorSettings()[key];
                return shown;
            }
        });
        on('settings', ({ source }) => {
            if (source === 'editor' && shown !== undefined && editorSettings()[key] !== shown) reconfigureEditorExtension(name);
        });
    }

    // Whether something lies in another place after an update. Most keys change the text of one row and nothing else, and what
    // is drawn beside the text has nothing to do then. (geometryChanged is true for every change of the text, and so is
    // viewportChanged: the end of the viewport moves on by the new character.)
    function editorMoved(update) {
        return update.heightChanged || update.viewportMoved || (update.docChanged ? update.startState.doc.lines !== update.state.doc.lines : update.geometryChanged);
    }

    function toggleEditorFeature(key) {
        updateEditorSettings({ [key]: !editorSettings()[key] });
    }

    registerStudioCommands('view', [
        ['toggle-minimap', () => tr('codeStudio.minimap', 'Minimap'), {
            icon: 'minimap', words: ['overview', 'code map', 'mini map', 'übersicht', 'miniaturansicht', 'dateivorschau'], checked: () => editorSettings().minimap, run: () => toggleEditorFeature('minimap')
        }],
        ['toggle-sticky-scroll', () => tr('codeStudio.stickyScroll', 'Sticky lines'), {
            icon: 'sticky-scroll', words: ['sticky scroll', 'pinned lines', 'context', 'fixierter bildlauf', 'kopfzeilen', 'angeheftete zeilen'], checked: () => editorSettings().stickyScroll,
            run: () => toggleEditorFeature('stickyScroll')
        }],
        ['toggle-indent-guides', () => tr('codeStudio.indentGuides', 'Indentation guides'), {
            icon: 'indent-guides', words: ['indent guides', 'indentation lines', 'einzugslinien', 'einrückungslinien', 'hilfslinien'], checked: () => editorSettings().indentGuides,
            run: () => toggleEditorFeature('indentGuides')
        }],
        ['toggle-bracket-colors', () => tr('codeStudio.bracketColors', 'Colored brackets'), {
            icon: 'brackets', words: ['bracket pair colorization', 'rainbow brackets', 'parentheses', 'klammerpaare', 'bunte klammern'], checked: () => editorSettings().bracketColors,
            run: () => toggleEditorFeature('bracketColors')
        }],
        ['toggle-color-swatches', () => tr('codeStudio.colorSwatches', 'Color swatches'), {
            icon: 'swatch', words: ['color decorators', 'css colors', 'hex colors', 'farbfelder', 'farbvorschau', 'css-farben'], checked: () => editorSettings().colorSwatches,
            run: () => toggleEditorFeature('colorSwatches')
        }],
        ['toggle-snippets', () => tr('codeStudio.snippets', 'Snippets'), {
            icon: 'snippet', words: ['code templates', 'boilerplate', 'textbausteine', 'codebausteine', 'vorlagen'], checked: () => editorSettings().snippets, run: () => toggleEditorFeature('snippets')
        }]
    ]);

    // The rows for settingsSections(). They are found by the same words as the commands.
    function editorFeatureRows() {
        const row = (key, command, hint) => settingRow(key, { label: commandLabel(command), hint, words: commandTable.get(command).words }, switchSetting());
        return [
            row('minimap', 'toggle-minimap', tr('codeStudio.minimapHint', 'The whole file in small at the right edge, with changes, matches and problems. Narrow editors have none.')),
            row('stickyScroll', 'toggle-sticky-scroll', tr('codeStudio.stickyScrollHint', 'The first lines of the function and the blocks you are in stay at the upper edge.')),
            row('indentGuides', 'toggle-indent-guides', tr('codeStudio.indentGuidesHint', 'Fine lines show each step of the indentation. The block of the cursor stands out.')),
            row('bracketColors', 'toggle-bracket-colors', tr('codeStudio.bracketColorsHint', 'Brackets inside each other take turns with three colors.')),
            row('colorSwatches', 'toggle-color-swatches', tr('codeStudio.colorSwatchesHint', 'A sample in front of every color in CSS, HTML, JavaScript and TypeScript. A click opens the color picker.')),
            row('snippets', 'toggle-snippets', tr('codeStudio.snippetsHint', 'Ready-made code among the suggestions. The Tab key goes from gap to gap.'))
        ];
    }
