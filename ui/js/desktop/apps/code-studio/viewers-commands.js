    // What the views add to the settings, the palette and the menus.

    function normalizeViewerSettings(value) {
        return {
            markdownScroll: value.markdownScroll !== false,
            svgOpens: value.svgOpens === 'text' ? 'text' : 'picture',
            pictureGrid: ['light', 'dark', 'none'].includes(value.pictureGrid) ? value.pictureGrid : 'auto'
        };
    }

    // The rows for settingsSections().
    function viewerSettingRows() {
        return [
            settingRow('markdownScroll', { label: tr('codeStudio.markdownScroll', 'Scroll text and preview together'), hint: tr('codeStudio.markdownScrollHint', 'The page beside a Markdown text follows it, and the text follows the page.'),
                words: ['markdown', 'preview', 'sync', 'scroll', 'vorschau', 'gemeinsam', 'mitscrollen'] }, switchSetting()),
            settingRow('svgOpens', { label: tr('codeStudio.settingsSvg', 'SVG files open as'), hint: tr('codeStudio.settingsSvgHint', 'The other view is one click away in both cases.'), words: ['svg', 'image', 'picture', 'source', 'bild', 'quelltext'] }, choiceSetting([
                { value: 'picture', label: tr('codeStudio.settingsSvgPicture', 'Picture') }, { value: 'text', label: tr('codeStudio.settingsSvgText', 'Source') }])),
            settingRow('pictureGrid', { label: tr('codeStudio.pictureGrid', 'Background of transparent pictures'), hint: tr('codeStudio.settingsPictureGridHint', 'Squares show where a picture lets the background through.'),
                words: ['checkerboard', 'transparency', 'alpha', 'schachbrett', 'transparenz', 'bild'] }, choiceSetting([
                { value: 'auto', label: tr('codeStudio.settingsGridAuto', 'Theme') }, { value: 'light', label: tr('codeStudio.settingsGridLight', 'Light') },
                { value: 'dark', label: tr('codeStudio.settingsGridDark', 'Dark') }, { value: 'none', label: tr('codeStudio.settingsGridNone', 'None') }]))
        ];
    }

    function viewInFront() { const tab = activeTab(); return isSourceTab(tab) ? tabView(tab) : ''; }

    // The page beside a text is the command html-preview, as for a web page.
    registerStudioCommands('view', [
        ['view-source', () => tr('codeStudio.viewerSource', 'Show source'), {
            icon: 'code', why: () => tr('codeStudio.viewerNoView', 'The open file has no other view.'), when: () => (!!viewInFront() && VIEWER.hasSource(activeTab().path)) || isBesideTab(activeTab()), run: () => openAsText(activeTab().path)
        }],
        ['view-picture', () => tr('codeStudio.showAsPicture', 'Show as picture'), {
            icon: 'image', why: () => tr('codeStudio.viewerNoView', 'The open file has no other view.'), when: () => isSourceTab(activeTab()) && !viewInFront() && VIEWER.hasSource(activeTab().path), run: () => openAsPicture(activeTab())
        }],
        ['view-bytes', () => tr('codeStudio.viewerShowBytes', 'Show bytes'), {
            icon: 'file-binary', checked: () => viewInFront() === 'bytes', why: () => tr('codeStudio.viewerNoBytes', 'The bytes are for files without an editor, such as pictures.'),
            when: () => !!viewInFront() && (viewInFront() !== 'bytes' || activeTab().problem.kind === 'view'),
            run: () => showFileAs(activeTab(), viewInFront() === 'bytes' ? activeTab().problem.view : 'bytes')
        }]
    ]);
