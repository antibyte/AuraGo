// What the form designer knows about every element: its picture, its group and the fields the inspector offers.
(function () {
    'use strict';
    const IDE = window.WasBasIDE;
    const F = window.WasBasForms;

    const box = (x, y, w, h, r = 3, c = 's') => '<rect class="' + c + '" x="' + x + '" y="' + y + '" width="' + w +
        '" height="' + h + '" rx="' + r + '"/>';
    const path = (d, c = 's') => '<path class="' + c + '" d="' + d + '"/>';
    const dot = (x, y, r, c = 's') => '<circle class="' + c + '" cx="' + x + '" cy="' + y + '" r="' + r + '"/>';
    const text = (s, x, y, size = 13, c = 't') => '<text class="' + c + '" x="' + x + '" y="' + y + '" font-size="' +
        size + '">' + s + '</text>';

    // Small pictures of the elements themselves on a 64 x 32 field. The classes are colored by the stylesheet:
    // s stroke, m muted stroke, k accent stroke, a accent fill, o stroke on accent, f and g soft fills.
    const pictures = {
        Form: box(8, 4, 48, 24) + path('M8 11h48') + dot(13, 7.5, 1, 'a'),
        Label: text('Aa', 32, 21, 16),
        TextBox: box(6, 9, 52, 14) + path('M12 16h15', 'm') + path('M31 12v8', 'k'),
        CommandButton: box(10, 7, 44, 18, 5, 'a') + path('M23 16h18', 'o'),
        Icon: path('M32 3L36 12L46 13L39 20L41 29L32 24L23 29L25 20L18 13L28 12Z', 'a'),
        CheckBox: box(9, 10, 12, 12, 3, 'a') + path('M12 16l2.4 2.6 4-5', 'o') + path('M28 16h26', 'm'),
        OptionButton: dot(15, 16, 6) + dot(15, 16, 2.8, 'a') + path('M28 16h26', 'm'),
        ComboBox: box(6, 9, 52, 14) + path('M12 16h19', 'm') + path('M46 14.5l3 3 3-3', 'k'),
        Frame: path('M23 8H11a3 3 0 0 0-3 3v13a3 3 0 0 0 3 3h42a3 3 0 0 0 3-3V11a3 3 0 0 0-3-3H41') + path('M27 8h10', 'k'),
        PictureBox: box(14, 4, 36, 24) + path('M15 25l10-10 7 7 5-4 12 8') + dot(41, 11, 2.6, 'a'),
        TextArea: box(8, 4, 48, 24) + path('M14 11h30M14 16h36M14 21h18', 'm') + path('M36 18.5v5', 'k'),
        RichTextBox: box(8, 4, 48, 24) + text('B', 19, 21, 13, 'b') + text('I', 32, 21, 13, 'i') + text('U', 45, 21, 13, 'u'),
        SpinButton: box(11, 9, 42, 14) + text('12', 23, 20, 11) + path('M43 9v14') + path('M46 14.2l2-2 2 2M46 17.8l2 2 2-2', 'k'),
        Slider: path('M7 16h50', 'm') + path('M7 16h26', 'k') + dot(34, 16, 5, 'a'),
        DatePicker: box(17, 5, 30, 23) + path('M17 12h30M25 3v5M39 3v5') + box(34, 18, 6, 5, 1, 'a') + path('M23 17h1M29 17h1M23 22h1M29 22h1', 'm'),
        TimePicker: dot(32, 16, 11.5) + path('M32 9v7l5 3', 'k'),
        ColorPicker: box(12, 8, 11, 16, 3, 'a') + box(26.5, 8, 11, 16, 3, 'f') + box(41, 8, 11, 16, 3, 'g'),
        ListBox: box(12, 4, 40, 24) + box(13, 12, 38, 8, 0, 'g') + path('M18 9h20M18 16h24M18 23h16', 'm'),
        TreeView: path('M16 6v18M16 12h8M16 24h8') + path('M12 6h20', 'm') + path('M28 12h22M28 24h16', 'm') + path('M28 18h12', 'k'),
        ListView: path('M10 8h3M10 16h3M10 24h3', 'k') + path('M19 8h14M19 16h14M19 24h14M39 8h15M39 16h10M39 24h15', 'm'),
        DataGrid: box(9, 4, 46, 24) + box(9.8, 4.8, 44.4, 6.6, 2, 'g') + path('M9 12h46M9 20h46M24.3 4v24M39.6 4v24'),
        Chart: path('M10 4v23h45') + path('M15 21l9-8 8 5 9-11 10 4', 'k'),
        TabStrip: path('M6 26h52') + path('M8 26V11a3 3 0 0 1 3-3h11a3 3 0 0 1 3 3v15', 'k') + path('M31 17h8M46 17h8', 'm'),
        ToolBar: box(6, 7, 52, 18) + box(11, 11, 10, 10, 2, 'a') + box(26, 11, 10, 10, 2) + box(41, 11, 10, 10, 2),
        MenuBar: path('M8 8h9M23 8h9M38 8h9', 'm') + path('M23 8h9', 'k') + box(22, 13, 26, 15, 2) + path('M27 18h14M27 23h9', 'm'),
        StatusBar: path('M8 20V8a3 3 0 0 1 3-3h42a3 3 0 0 1 3 3v12') + box(8, 20, 48, 8, 2, 'g') + path('M13 24h14', 'k') + path('M44 24h7', 'm'),
        LinkLabel: path('M14 22h36', 'k') + text('Link', 32, 19, 13, 'l'),
        Canvas2D: box(10, 4, 44, 24) + path('M16 21c5-14 10-14 14-5s8 7 18-7', 'k'),
        Canvas3D: path('M32 4l12 6v12l-12 6-12-6V10z') + path('M20 10l12 6 12-6M32 16v12', 'k'),
        Image: path('M10 26l14-15 9 9 6-5 15 11z', 'f') + dot(44, 8.5, 3.4, 'a'),
        Shape: box(14, 8, 18, 18, 2, 'f') + dot(39, 16, 9.5, 'k'),
        Line: path('M11 25L53 7', 'k') + dot(11, 25, 2, 'a') + dot(53, 7, 2, 'a'),
        ProgressBar: box(6, 11, 52, 10, 5) + box(8, 13, 30, 6, 3, 'a'),
        Timer: dot(32, 18, 10) + path('M28 3h8M32 3v5M40 10l2-2') + path('M32 12v6l3.6 2.4', 'k'),
        HScrollBar: box(6, 11, 52, 10, 5) + box(18, 13, 19, 6, 3, 'f') + path('M12 14l-2 2 2 2M52 14l2 2-2 2', 'm'),
        VScrollBar: box(27, 2, 10, 28, 5) + box(29, 9, 6, 11, 3, 'f'),
        DataSource: path('M20 8c0-2.2 5.4-4 12-4s12 1.8 12 4-5.4 4-12 4-12-1.8-12-4zM20 8v16c0 2.2 5.4 4 12 4s12-1.8 12-4V8') +
            path('M20 16c0 2.2 5.4 4 12 4s12-1.8 12-4', 'k'),
        Settings: path('M16 8h32M16 16h32M16 24h32', 'm') + dot(39, 8, 3, 'a') + dot(24, 16, 3, 'a') + dot(34, 24, 3, 'a'),
        FileTransfer: path('M25 26V7M19.5 12.5L25 7l5.5 5.5', 'k') + path('M39 6v19M33.5 19.5L39 25l5.5-5.5'),
        Dialog: box(12, 5, 40, 22, 4) + path('M19 12h20', 'm') + box(34, 18, 13, 5, 2, 'a'),
        HttpClient: dot(32, 16, 11.5) + path('M20.5 16h23M32 4.5c-8 7-8 16 0 23M32 4.5c8 7 8 16 0 23') + dot(32, 16, 2.2, 'a'),
        WebSocket: path('M14 11h30M39 6l5 5-5 5', 'k') + path('M50 21H20M25 16l-5 5 5 5'),
        AudioPlayer: path('M20 12h6l8-7v22l-8-7h-6z', 'f') + path('M39 11c3 3 3 7 0 10M44 7c5.5 5 5.5 13 0 18', 'k'),
        ImageSource: box(14, 4, 30, 24) + path('M15 25l9-9 6 6 4-3 9 7') + path('M50 10v12M46.5 18.5L50 22l3.5-3.5', 'k'),
        Speech: path('M14 6h30a4 4 0 0 1 4 4v9a4 4 0 0 1-4 4H28l-7 5v-5h-7a4 4 0 0 1-4-4v-9a4 4 0 0 1 4-4z') +
            path('M21 14.5v0M25 11.5v6M29 9.5v10M33 12v5M37 14.5v0', 'k'),
        Camera: path('M17 9h6l3-4h12l3 4h6a3 3 0 0 1 3 3v13a3 3 0 0 1-3 3H17a3 3 0 0 1-3-3V12a3 3 0 0 1 3-3z') + dot(32, 18, 5.5, 'k'),
        Microphone: box(27, 3, 10, 16, 5) + path('M21 15c0 14 22 14 22 0M32 25.5V29M27 29h10', 'k'),
        TextAI: path('M29 5l3.3 8.2L41 16.5l-8.7 3.3L29 28l-3.3-8.2L17 16.5l8.7-3.3z', 'a') + path('M45 5v7M41.5 8.5h7', 'k'),
        Transcription: path('M11 16v0M16 11v10M21 6v20M26 12v8', 'k') + path('M34 9h20M34 16h15M34 23h18', 'm'),
        ImageDescription: box(9, 6, 24, 20) + path('M10 23l7-7 5 5 3-2 7 6') + path('M39 9h16M39 16h12M39 23h14', 'k'),
        Document: path('M23 3h13l8 8v16a2 2 0 0 1-2 2H23a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z') + path('M36 3v8h8') + path('M26 17h12M26 23h8', 'k')
    };

    // 16 x 16 line icons of the designer chrome.
    const glyphs = {
        left: '<rect x="2" y="3" width="12" height="10" rx="2"/><path d="M6.5 3v10"/>',
        right: '<rect x="2" y="3" width="12" height="10" rx="2"/><path d="M9.5 3v10"/>',
        plus: '<path d="M8 3v10M3 8h10"/>',
        minus: '<path d="M3 8h10"/>',
        undo: '<path d="M5.5 3L2.5 6l3 3M2.5 6H10a3.5 3.5 0 0 1 0 7H7"/>',
        redo: '<path d="M10.5 3l3 3-3 3M13.5 6H6a3.5 3.5 0 0 0 0 7h3"/>',
        grid: '<path d="M4 4h0M8 4h0M12 4h0M4 8h0M8 8h0M12 8h0M4 12h0M8 12h0M12 12h0" stroke-width="2.2"/>',
        order: '<path d="M2.5 4.5L4 3.5V8M2.5 12.5h3M8 5h5.5M8 11h5.5"/>',
        fit: '<path d="M2.5 6V3.5a1 1 0 0 1 1-1H6M10 2.5h2.5a1 1 0 0 1 1 1V6M13.5 10v2.5a1 1 0 0 1-1 1H10M6 13.5H3.5a1 1 0 0 1-1-1V10"/>',
        search: '<circle cx="7" cy="7" r="4.3"/><path d="M10.3 10.3l3.2 3.2"/>',
        bolt: '<path d="M9 1.5L3.5 9H8l-1 5.5L12.5 7H8z"/>',
        text: '<path d="M3 4V3h10v1M8 3v10M6 13h4"/>',
        copy: '<rect x="5.5" y="5.5" width="8" height="8" rx="2"/><path d="M10.5 3.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1"/>',
        trash: '<path d="M2.5 4.5h11M6 4.5v-2h4v2M4 4.5l.7 9h6.6l.7-9M6.7 7v4M9.3 7v4"/>',
        more: '<path d="M3.5 8h0M8 8h0M12.5 8h0" stroke-width="2.4"/>',
        keys: '<rect x="1.5" y="4" width="13" height="8.5" rx="2"/><path d="M4 7h0M6.7 7h0M9.3 7h0M12 7h0M5 10h6"/>',
        al: '<path d="M2.5 2v12"/><rect x="5" y="4" width="8" height="3" rx="1"/><rect x="5" y="9" width="5" height="3" rx="1"/>',
        ac: '<path d="M8 2v12"/><rect x="3.5" y="4" width="9" height="3" rx="1"/><rect x="5" y="9" width="6" height="3" rx="1"/>',
        ar: '<path d="M13.5 2v12"/><rect x="3" y="4" width="8" height="3" rx="1"/><rect x="6" y="9" width="5" height="3" rx="1"/>',
        at: '<path d="M2 2.5h12"/><rect x="4" y="5" width="3" height="8" rx="1"/><rect x="9" y="5" width="3" height="5" rx="1"/>',
        am: '<path d="M2 8h12"/><rect x="4" y="3.5" width="3" height="9" rx="1"/><rect x="9" y="5" width="3" height="6" rx="1"/>',
        ab: '<path d="M2 13.5h12"/><rect x="4" y="3" width="3" height="8" rx="1"/><rect x="9" y="6" width="3" height="5" rx="1"/>',
        dh: '<path d="M2.5 2.5v11M13.5 2.5v11"/><rect x="6" y="4.5" width="4" height="7" rx="1"/>',
        dv: '<path d="M2.5 2.5h11M2.5 13.5h11"/><rect x="4.5" y="6" width="7" height="4" rx="1"/>',
        tl: '<path d="M3 4h10M3 8h6M3 12h8"/>',
        tc: '<path d="M3 4h10M5 8h6M4 12h8"/>',
        tr: '<path d="M3 4h10M7 8h6M5 12h8"/>',
        sameW: '<path d="M2 8h12M4.5 5.5L2 8l2.5 2.5M11.5 5.5L14 8l-2.5 2.5"/>',
        sameH: '<path d="M8 2v12M5.5 4.5L8 2l2.5 2.5M5.5 11.5L8 14l2.5-2.5"/>',
        close: '<path d="M4 4l8 8M12 4l-8 8"/>',
        reset: '<path d="M4.6 4.4A5 5 0 1 1 3 8M4.6 1.8v2.6h2.6"/>',
        chevron: '<path d="M6 4l4 4-4 4"/>',
        check: '<path d="M3 8.5l3.2 3.2L13 4.8"/>'
    };

    const art = kind => '<svg class="wb-fd-art" viewBox="0 0 64 32" aria-hidden="true">' + (pictures[kind] || '') + '</svg>';
    const icon = name => '<svg class="wb-fd-i" viewBox="0 0 16 16" aria-hidden="true">' + (glyphs[name] || '') + '</svg>';

    const words = list => Object.freeze(list.split(' '));
    const groups = Object.freeze([
        ['basic', 'Label TextBox CommandButton Icon CheckBox OptionButton ComboBox Frame PictureBox'],
        ['input', 'TextArea RichTextBox SpinButton Slider DatePicker TimePicker ColorPicker'],
        ['lists', 'ListBox TreeView ListView DataGrid Chart'],
        ['nav', 'TabStrip ToolBar MenuBar StatusBar LinkLabel'],
        ['draw', 'Canvas2D Canvas3D Image Shape Line'],
        ['flow', 'ProgressBar Timer HScrollBar VScrollBar'],
        ['components', 'DataSource Settings FileTransfer Dialog HttpClient WebSocket AudioPlayer ImageSource Speech Camera ' +
            'Microphone TextAI Transcription ImageDescription Document']
    ].map(([id, kinds]) => Object.freeze({ id, kinds: words(kinds) })));

    const CAPTIONED = words('Form Label TextBox CommandButton CheckBox OptionButton Frame StatusBar LinkLabel TextArea RichTextBox');
    const FOCUSABLE = words('TextBox CommandButton Icon CheckBox OptionButton ComboBox ListBox HScrollBar VScrollBar Slider SpinButton ' +
        'DatePicker TimePicker ColorPicker LinkLabel TextArea RichTextBox TreeView DataGrid TabStrip ToolBar MenuBar');
    // Drawn without any text, so their font settings only show up under "More properties".
    const TEXTLESS = words('Icon PictureBox Image HScrollBar VScrollBar Slider ProgressBar Shape Line Canvas2D Canvas3D ColorPicker');
    const TARGETS = words('Chart DataGrid ListView PictureBox Image');
    const FILES = { ImageSource: /\.(png|jpe?g|webp|gif)$/i, AudioPlayer: /\.(wav|mp3|ogg|flac|m4a)$/i };

    const captioned = kind => CAPTIONED.includes(kind);
    const listed = kind => F.kinds[kind]?.defaults.Items != null;
    const focusable = c => FOCUSABLE.includes(c.kind) && (c.kind !== 'Icon' || F.iconClickable(c.props.Clickable));

    function defaults(c) {
        if (F.components[c.kind]) return { ...F.components[c.kind].defaults };
        const own = F.kinds[c.kind].defaults;
        if (c.kind === 'Timer') return { Enabled: '1', ...own };
        return { Enabled: '1', Visible: '1', BackColor: '', ForeColor: '', FontSize: '', Bold: '0', Italic: '0',
            Align: '', ToolTip: '', TabIndex: '', ...(F.iconKinds.includes(c.kind) && { Icon: '' }),
            ...(F.entryKinds.includes(c.kind) && { Icons: '' }),
            ...((F.iconKinds.includes(c.kind) || F.entryKinds.includes(c.kind)) && { IconColor: 'Color' }), ...own };
    }

    const literal = values => values.map(value => [value, null, value]);
    const keyed = values => values.map(value => [value, 'prop.' + value]);
    const SWITCHES = words('Enabled Visible Clickable ReadOnly Password Bold Italic Round');
    const NUMBERS = {
        FontSize: { min: 7, max: 96 }, Interval: { min: 1, step: 100 }, TabIndex: { min: -1, max: 32767 },
        Min: {}, Max: {}, Step: {}, Picture: { min: 0 }, Timeout: { min: 0, step: 1000 },
        Volume: { min: 0, max: 100, unit: '%' }, Tokens: { min: 1 }, Temperature: { min: 0, max: 2, step: 0.1 }
    };
    const PICKERS = { DatePicker: 'date', TimePicker: 'time', ColorPicker: 'color' };

    // One entry per selectable index. Trees show their paths; tables start below the header row.
    function entries(c, value) {
        const items = String(c.props.Items ?? F.kinds[c.kind].defaults.Items).split('|', 512);
        const table = c.kind === 'ListView' || c.kind === 'DataGrid';
        const options = items.map((item, i) => [String(i), null, table ? item.split(',').join(', ') : item])
            .slice(table ? 1 : 0);
        if (!options.some(option => option[0] === String(value))) options.unshift([String(value), 'none', '']);
        return options;
    }

    function valueField(c, value) {
        const k = c.kind;
        if (k === 'CheckBox') return { type: 'switch', label: 'prop.Checked' };
        if (k === 'OptionButton') return { type: 'switch', label: 'prop.Selected' };
        if (listed(k)) return { type: 'select-index', label: 'prop.Choice', options: entries(c, value) };
        if (PICKERS[k]) return { type: PICKERS[k] };
        const p = c.props;
        return { type: 'number', min: Number(p.Min ?? 0), max: Number(p.Max ?? 100), step: Number(p.Step) || 1 };
    }

    // The control that shows one property. value is the current one, for the entry picker.
    function field(c, key, value) {
        const out = { key, type: 'text', label: 'prop.' + key };
        if (NUMBERS[key]) return Object.assign(out, { type: 'number' }, NUMBERS[key]);
        if (SWITCHES.includes(key)) return Object.assign(out, { type: 'switch' });
        switch (key) {
        case 'Icon': case 'Icons': out.type = 'icon'; break;
        case 'IconColor': Object.assign(out, { type: 'segment', options: keyed(['Color', 'Black', 'White']) }); break;
        case 'Caption':
            if (c.kind === 'Form') out.label = 'prop.Title';
            break;
        case 'Value': return Object.assign(out, valueField(c, value));
        case 'Items':
            if (c.kind === 'ListView' || c.kind === 'DataGrid') out.type = 'table';
            else Object.assign(out, { type: 'items', hint: c.kind === 'TreeView' ? 'treeHint' : 'itemsHint' });
            break;
        case 'Series': Object.assign(out, { type: 'series', hint: 'seriesHint' }); break;
        case 'BackColor': case 'ForeColor': out.type = 'color'; break;
        case 'Align':
            Object.assign(out, { type: 'segment', options: keyed(['left', 'center', 'right']) });
            break;
        case 'ChartType': Object.assign(out, { type: 'segment', options: keyed(['Line', 'Bar']) }); break;
        case 'Mode':
            Object.assign(out, { type: 'choice',
                options: keyed(c.kind === 'DataSource' ? ['JSON', 'Database'] : ['Message', 'Confirm', 'Input']) });
            break;
        case 'Format':
            Object.assign(out, { type: 'choice',
                options: literal(c.kind === 'Document' ? ['PDF', 'DOCX', 'XLSX'] : ['JSON', 'CSV']) });
            break;
        case 'Method': Object.assign(out, { type: 'choice', options: literal(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) }); break;
        case 'Model': Object.assign(out, { type: 'choice', options: literal(['auto', 'hf', 'local']) }); break;
        // The inspector fills these two from the project: asset paths by ext, controls by kinds.
        case 'Path':
            if (FILES[c.kind]) Object.assign(out, { type: 'file', ext: FILES[c.kind] });
            break;
        case 'Target': case 'GridTarget': Object.assign(out, { type: 'target', kinds: TARGETS }); break;
        default: break;
        }
        return out;
    }

    const CONTENT = words('Caption Items Icon Icons IconColor Value Min Max Step Series ChartType Picture Interval Round');
    const FONT = words('FontSize Bold Italic Align');
    const BEHAVIOR = words('Enabled Visible Clickable ReadOnly Password Group ToolTip TabIndex');

    function place(c, key) {
        const k = c.kind;
        if (F.components[k]) return 'content';
        if (key === 'Caption') return captioned(k) ? 'content' : 'other';
        if (CONTENT.includes(key)) return 'content';
        if (key === 'BackColor' || key === 'ForeColor') return 'colors';
        if (FONT.includes(key)) return TEXTLESS.includes(k) ? 'other' : 'font';
        if (key === 'TabIndex') return focusable(c) ? 'behavior' : 'other';
        return BEHAVIOR.includes(key) ? 'behavior' : 'other';
    }

    // Name sits in the inspector head and Theme in its design section, so neither appears here.
    // Empty sections are left out; a component without properties gets an empty array.
    function sections(c) {
        const sections = { content: [], position: [], font: [], colors: [], behavior: [], other: [] };
        const known = defaults(c);
        const component = !!F.components[c.kind];
        const keys = Object.keys(known);
        // Timer and the canvases never had a caption field.
        if (!component && c.kind !== 'Timer' && !F.canvasKind(c.kind)) keys.unshift('Caption');
        keys.sort((a, b) => (CONTENT.indexOf(a) + 1 || 99) - (CONTENT.indexOf(b) + 1 || 99));
        for (const key of keys) {
            sections[place(c, key)].push(field(c, key, c.props[key] ?? known[key]));
        }
        if (!component) {
            const position = [['Left', { letter: 'X' }], ['Top', { letter: 'Y' }]];
            if (c.kind !== 'Timer') position.push(['Width', { letterKey: 'prop.w' }], ['Height', { letterKey: 'prop.h' }]);
            sections.position = position.map(([key, letter]) =>
                ({ key, type: 'number', label: 'prop.' + key, step: 1, ...letter }));
        }
        // Whatever the source says beyond this is kept and editable as plain text.
        for (const key of Object.keys(c.props)) {
            if (!(key in known) && !(c.kind === 'Form' && key === 'Theme')) {
                sections.other.push({ key, type: 'text', label: null });
            }
        }
        return Object.entries(sections).filter(([, fields]) => fields.length).map(([id, fields]) => ({ id, fields }));
    }

    IDE.designerCatalog = { art, icon, groups, captioned, listed, focusable, sections, defaults };
})();
