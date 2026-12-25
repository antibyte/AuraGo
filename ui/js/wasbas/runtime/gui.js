// Form schema and native widgets shared by the designer, sandbox and standalone player.
// No DOM access during module installation or headless execution.
(function () {
    'use strict';
    const kinds = Object.create(null);
    function control(kind, prefix, w, h, caption, event = 'Click', defaults = {}) {
        kinds[kind] = { kind, prefix, w, h, caption, event, defaults };
    }
    const items = { Items: 'Alpha|Beta|Gamma', Value: '0' };
    const range = { Min: '0', Max: '100', Value: '40', Step: '1' };
    control('Form', 'Form', 560, 352, 'Form1', 'Load');
    control('Label', 'Label', 112, 24, 'Label');
    control('TextBox', 'Text', 144, 26, '', 'Change', { Password: '0', ReadOnly: '0' });
    control('CommandButton', 'Command', 112, 32, 'Command');
    control('Icon', 'Icon', 40, 40, '', 'Click', { Icon: 'star', Clickable: '1' });
    control('CheckBox', 'Check', 120, 24, 'Check', 'Click', { Value: '0' });
    control('OptionButton', 'Option', 120, 24, 'Option', 'Click', { Value: '0', Group: 'Options' });
    control('ComboBox', 'Combo', 144, 26, '', 'Change', items);
    control('ListBox', 'List', 144, 96, '', 'Change', items);
    control('Frame', 'Frame', 208, 128, 'Frame');
    control('PictureBox', 'Picture', 128, 96, '', 'Click', { Picture: '0' });
    control('Image', 'Image', 96, 80, '', 'Click', { Picture: '0' });
    control('HScrollBar', 'HScroll', 144, 22, '', 'Change', range);
    control('VScrollBar', 'VScroll', 22, 128, '', 'Change', range);
    control('Slider', 'Slider', 144, 24, '', 'Change', range);
    control('SpinButton', 'Spin', 88, 26, '', 'Change', range);
    control('ProgressBar', 'Progress', 176, 20, '', 'Click', { Value: '60', Max: '100' });
    control('Timer', 'Timer', 32, 32, '', 'Timer', { Interval: '1000' });
    control('Shape', 'Shape', 72, 64, '', 'Click', { BackColor: '#4386ce', Round: '0' });
    control('Line', 'Line', 144, 8, '', 'Click', { ForeColor: '#555555' });
    control('Canvas2D', 'Canvas', 256, 160, '', 'Paint');
    control('Canvas3D', 'Scene', 256, 160, '', 'Paint');
    control('RichTextBox', 'RichText', 192, 96, '', 'Change', { ReadOnly: '0' });
    control('TreeView', 'Tree', 168, 128, '', 'Change', { Items: 'A/Alpha|A/Beta|B/Gamma', Value: '0' });
    control('ListView', 'ListView', 192, 104, '', 'Change', { Items: 'ID,Name|1,Alpha|2,Beta', Value: '0' });
    control('DataGrid', 'Grid', 224, 120, '', 'Change', { Items: 'ID,Name|1,Alpha|2,Beta', Value: '0' });
    control('TabStrip', 'Tabs', 216, 32, '', 'Change', items);
    control('ToolBar', 'Tools', 216, 32, '', 'Click', items);
    control('MenuBar', 'Menu', 216, 28, '', 'Click', items);
    control('StatusBar', 'Status', 240, 24, 'Ready');
    control('DatePicker', 'Date', 144, 28, '', 'Change', { Value: '2026-01-01' });
    control('TimePicker', 'Time', 112, 28, '', 'Change', { Value: '12:00' });
    control('ColorPicker', 'Color', 72, 28, '', 'Change', { Value: '#126ac0' });
    control('LinkLabel', 'Link', 112, 24, 'Link');
    control('TextArea', 'Memo', 192, 88, '', 'Change', { ReadOnly: '0' });
    control('Chart', 'Chart', 280, 160, '', 'Click', { Series: '20|45|30|65', ChartType: 'Line' });

    // Nonvisual designer components describe generated BASIC helpers. They never
    // acquire resources when a project is opened or previewed.
    const components = {
        DataSource: { group:'Data', prefix:'Data', events:['Loaded','Error'], defaults:{ Source:'[20,45,30,65]', Mode:'JSON', Target:'', GridTarget:'', Database:'', Table:'' } },
        Settings: { group:'Data', prefix:'Settings', events:['Loaded','Saved'], defaults:{ Key:'settings', Default:'{}' } },
        FileTransfer: { group:'Data', prefix:'Files', events:['Imported','Exported','Cancelled','Error'], defaults:{ Format:'JSON' } },
        Dialog: { group:'Interaction', prefix:'Dialog', events:['Accepted','Cancelled'], defaults:{ Mode:'Message', Title:'', Text:'' } },
        HttpClient: { group:'Network', prefix:'Http', events:['Response','Error','Cancelled'], defaults:{ Url:'', Method:'GET', Timeout:'10000' } },
        WebSocket: { group:'Network', prefix:'Socket', events:['Opened','Message','Error','Closed'], defaults:{ Url:'' } },
        AudioPlayer: { group:'Media', prefix:'Audio', events:['Started','Stopped','Error'], defaults:{ Path:'', Volume:'100' } },
        ImageSource: { group:'Media', prefix:'ImageSource', events:['Loaded','Error'], defaults:{ Path:'', Target:'' } },
        Speech: { group:'Media', prefix:'Speech', events:['Finished','Error'], defaults:{ Voice:'', Text:'' } },
        Camera: { group:'Devices', prefix:'Camera', events:['Ready','Frame','Error','Stopped'], defaults:{ Target:'' } },
        Microphone: { group:'Devices', prefix:'Mic', events:['Ready','Recorded','Error','Stopped'], defaults:{} },
        TextAI: { group:'Local AI', prefix:'TextAI', events:['Ready','Completed','Error','Cancelled'], defaults:{ Model:'auto', Tokens:'128', Temperature:'0.6' } },
        Transcription: { group:'Local AI', prefix:'Transcribe', events:['Completed','Error','Cancelled'], defaults:{ Language:'' } },
        ImageDescription: { group:'Local AI', prefix:'Describe', events:['Completed','Error','Cancelled'], defaults:{ Language:'' } },
        Document: { group:'Output', prefix:'Document', events:['Created','Error'], defaults:{ Format:'PDF', Path:'report.pdf' } }
    };

    // These are also the public BASIC values. No program-supplied CSS or class names.
    const themes = Object.freeze(['VB6', 'AuraGoDark', 'AuraGoLight', 'iOS', 'Futuristic', 'GlossyBlack', 'Glass', 'Ubuntu', 'Amiga']);
    function themeName(value) {
        const key = String(value).toLowerCase();
        return themes.find(name => name.toLowerCase() === key);
    }
    // Original 24-unit drawings. The silhouette and detail are painted separately for each skin.
    // Only catalog paths ever enter an SVG. Projects store names, never URLs or markup.
    const drawings = {
        files: {
            new: ['M5 2H14L19 7V22H5Z M14 2V7H19', 'M8 14H16M12 10V18'],
            open: ['M2 19V5H9L12 8H20V11M2 19H19L22 11H5Z', 'M6 15H16'],
            save: ['M3 3H17L21 7V21H3Z M7 3V10H16V3', 'M7 21V14H17V21M13 5V8'],
            saveas: ['M10 21H3V3H17L20 6V9M7 3V10H15V3', 'M12 22L13 18L20 11L23 14L16 21Z M18 13L21 16'],
            folder: ['M2 6Q2 4 4 4H9L12 7H20Q22 7 22 9V19Q22 21 20 21H4Q2 21 2 19Z', 'M3 10H21'],
            document: ['M5 2H14L19 7V22H5Z M14 2V7H19', 'M9 10H14M9 14H15M9 18H13'],
            copy: ['M8 8H21V22H8Z', 'M5 16H3V2H16V5 M11 12H18M11 16H16'],
            print: ['M6 16H2V8H22V16H18 M6 8V2H18V8 M6 13H18V22H6Z', 'M17 11H18M9 17H15'],
            upload: ['M3 15V21H21V15', 'M12 17V3M5 10L12 3L19 10'],
            download: ['M3 15V21H21V15', 'M12 3V17M5 10L12 17L19 10']
        },
        edit: {
            edit: ['M3 21L4 15L17 2L22 7L9 20Z', 'M14 5L19 10M5 15L9 19'],
            cut: ['M9 6A3.5 3.5 0 1 1 2 6A3.5 3.5 0 1 1 9 6 M9 18A3.5 3.5 0 1 1 2 18A3.5 3.5 0 1 1 9 18', 'M8 8L21 20M8 16L21 4'],
            paste: ['M8 5H4V22H20V5H16 M8 3H16V8H8Z', 'M8 12H16M8 16H14'],
            undo: ['M3 10H15Q21 10 21 16Q21 20 16 20H13', 'M9 4L3 10L9 16'],
            redo: ['M21 10H9Q3 10 3 16Q3 20 8 20H11', 'M15 4L21 10L15 16'],
            delete: ['M5 6L6 21H18L19 6M3 6H21M9 6V3H15V6', 'M10 10V17M14 10V17'],
            search: ['M17 10A7 7 0 1 1 3 10A7 7 0 1 1 17 10', 'M15 15L22 22'],
            filter: ['M2 4H22L15 12V19L9 22V12Z', 'M7 8H17'],
            link: ['M14 6L16 4A4 4 0 0 1 22 10L17 15Q14 18 11 15M10 18L8 20A4 4 0 0 1 2 14L7 9Q10 6 13 9', 'M8 16L16 8'],
            attach: ['M20 11L11 20A5.6 5.6 0 0 1 3 12L12 3A4 4 0 0 1 18 9L9 18', 'M9 18A2.2 2.2 0 0 1 6 15L14 7']
        },
        nav: {
            home: ['M2 11L12 2L22 11M5 9V21H19V9', 'M10 21V14H14V21'],
            back: ['M3 12H21', 'M11 4L3 12L11 20'],
            forward: ['M3 12H21', 'M13 4L21 12L13 20'],
            up: ['M12 3V21', 'M4 11L12 3L20 11'],
            down: ['M12 3V21', 'M4 13L12 21L20 13'],
            refresh: ['M4 10A8.3 8.3 0 0 1 19 7L21 10M20 14A8.3 8.3 0 0 1 5 17L3 14', 'M21 4V10H15M3 20V14H9'],
            menu: ['M3 5H21M3 19H21', 'M3 12H21'],
            grid: ['M3 3H10V10H3Z M3 14H10V21H3Z M14 14H21V21H14Z', 'M14 3H21V10H14Z'],
            more: ['M6 12A2 2 0 1 1 2 12A2 2 0 1 1 6 12 M22 12A2 2 0 1 1 18 12A2 2 0 1 1 22 12', 'M14 12A2 2 0 1 1 10 12A2 2 0 1 1 14 12'],
            external: ['M11 4H3V21H20V13', 'M10 14L21 3M13 3H21V11']
        },
        actions: {
            add: ['M3 12H21', 'M12 3V21'],
            remove: ['M3 12H21', 'M8 12H16'],
            check: ['M3 12L9 18', 'M9 18L21 5'],
            close: ['M4 4L20 20', 'M20 4L4 20'],
            settings: ['M10 2H14L15 5L18 4L21 8L19 11V13L21 16L18 20L15 19L14 22H10L9 19L6 20L3 16L5 13V11L3 8L6 4L9 5Z', 'M16 12A4 4 0 1 1 8 12A4 4 0 1 1 16 12'],
            sliders: ['M2 6H6M10 6H22M2 12H14M18 12H22M2 18H7M11 18H22', 'M6 4H10V8H6Z M14 10H18V14H14Z M7 16H11V20H7Z'],
            zoomin: ['M17 10A7 7 0 1 1 3 10A7 7 0 1 1 17 10M15 15L22 22', 'M7 10H13M10 7V13'],
            zoomout: ['M17 10A7 7 0 1 1 3 10A7 7 0 1 1 17 10M15 15L22 22', 'M7 10H13'],
            maximize: ['M3 10V3H10M14 21H21V14', 'M14 3H21V10M10 21H3V14'],
            minimize: ['M10 3V10H3M14 21V14H21', 'M14 3V10H21M10 21V14H3']
        },
        status: {
            info: ['M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12', 'M12 7V7.5M10 11H12V17H14'],
            help: ['M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12', 'M9 9A3 3 0 1 1 14 11Q12 12 12 14M12 17V17.5'],
            warning: ['M12 2L22 21H2Z', 'M12 9V14M12 17V17.5'],
            error: ['M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12', 'M8 8L16 16M8 16L16 8'],
            success: ['M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12', 'M7 12L11 16L17 9'],
            star: ['M12 2L15 8L22 9L17 14L18 21L12 18L6 21L7 14L2 9L9 8Z', 'M12 2L15 8L22 9'],
            heart: ['M12 21L4 13C-2 6 6 0 12 6C18 0 26 6 20 13Z', 'M6 10Q5 7 8 7'],
            bell: ['M3 18L5 14V10A7 7 0 0 1 19 10V14L21 18Z', 'M10 21Q12 23 14 21M12 2V3'],
            flag: ['M5 22V3M5 4C11 0 15 8 21 4V14C15 18 11 10 5 14Z', 'M5 3V15'],
            clock: ['M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12', 'M12 6V12L16 15']
        },
        people: {
            user: ['M16 7A4 4 0 1 1 8 7A4 4 0 1 1 16 7', 'M4 21V19Q4 14 12 14Q20 14 20 19V21Z'],
            users: ['M13 8A4 4 0 1 1 5 8A4 4 0 1 1 13 8M2 21V19Q2 15 9 15Q16 15 16 19V21Z', 'M16 4A4 4 0 0 1 16 12M18 15Q22 16 22 21'],
            useradd: ['M13 7A4 4 0 1 1 5 7A4 4 0 1 1 13 7M2 21V19Q2 14 9 14Q16 14 16 19V21Z', 'M19 6V14M15 10H23'],
            mail: ['M2 5H22V19H2Z', 'M2 6L12 14L22 6'],
            send: ['M2 10L22 2L15 22L10 14Z', 'M10 14L22 2'],
            chat: ['M3 4H21V17H11L5 22V17H3Z', 'M7 9H17M7 13H13'],
            phone: ['M5 2L9 3L10 8L7 10Q9 15 14 17L16 14L21 15L22 19Q20 24 13 21Q3 16 2 6Q2 3 5 2Z', 'M14 3Q20 3 21 10'],
            video: ['M2 6H15V18H2Z', 'M15 10L22 6V18L15 14'],
            globe: ['M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12', 'M2 12H22M12 2C6 7 6 17 12 22C18 17 18 7 12 2Z'],
            share: ['M8 12A3 3 0 1 1 2 12A3 3 0 1 1 8 12 M22 5A3 3 0 1 1 16 5A3 3 0 1 1 22 5 M22 19A3 3 0 1 1 16 19A3 3 0 1 1 22 19', 'M8 11L16 6M8 13L16 18']
        },
        media: {
            play: ['M6 3L21 12L6 21Z', 'M6 3V21'],
            pause: ['M5 4H10V20H5Z', 'M14 4H19V20H14Z'],
            stop: ['M4 4H20V20H4Z', 'M4 4H20'],
            previous: ['M19 4L6 12L19 20Z', 'M4 4V20'],
            next: ['M5 4L18 12L5 20Z', 'M20 4V20'],
            volume: ['M2 9H6L12 4V20L6 15H2Z', 'M16 8Q20 12 16 16M19 5Q25 12 19 19'],
            mute: ['M2 9H6L12 4V20L6 15H2Z', 'M16 9L22 15M16 15L22 9'],
            music: ['M9 18V5L21 2V15M9 9L21 6', 'M9 18A3.5 3 0 1 1 2 18A3.5 3 0 1 1 9 18M21 15A3.5 3 0 1 1 14 15A3.5 3 0 1 1 21 15'],
            camera: ['M2 7H7L9 4H15L17 7H22V20H2Z', 'M16 13A4 4 0 1 1 8 13A4 4 0 1 1 16 13'],
            image: ['M2 4H22V20H2Z', 'M3 18L9 12L13 16L17 12L22 17M18 9A2 2 0 1 1 14 9A2 2 0 1 1 18 9']
        },
        data: {
            calendar: ['M3 5H21V21H3ZM3 10H21', 'M8 2V7M16 2V7M7 14H9M13 14H16M7 17H9'],
            calculator: ['M5 2H19V22H5Z M8 5H16V9H8Z', 'M8 13H9M12 13H13M16 13V18M8 17H9M12 17H13'],
            chart: ['M3 3V21H22', 'M8 16V10H10V16Z M14 16V5H16V16Z M20 16V8H21V16Z'],
            pie: ['M10 3A9.5 9.5 0 1 0 21 14H10Z', 'M14 2V10H22Q21 3 14 2Z'],
            table: ['M2 4H22V20H2Z M2 10H22', 'M9 10V20M2 15H22'],
            database: ['M4 6C4 1 20 1 20 6V18C20 23 4 23 4 18Z', 'M4 6C4 11 20 11 20 6M4 12C4 17 20 17 20 12'],
            cloud: ['M6 19A4.5 4.5 0 0 1 5 10A7 7 0 0 1 19 10A4.5 4.5 0 0 1 18 19Z', 'M8 10Q9 7 12 7'],
            server: ['M3 3H21V10H3Z M3 14H21V21H3Z', 'M6 6.5H7M6 17.5H7M13 6.5H18M13 17.5H18'],
            code: ['M7 6L2 12L7 18M17 6L22 12L17 18', 'M14 3L10 21'],
            terminal: ['M2 4H22V20H2Z', 'M6 9L9 12L6 15M12 15H17']
        },
        devices: {
            desktop: ['M2 3H22V17H2Z', 'M12 17V21M7 21H17'],
            laptop: ['M5 4H19V16H5Z', 'M5 16L2 20H22L19 16'],
            mobile: ['M6 2H18V22H6Z', 'M10 5H14M11 19H13'],
            keyboard: ['M2 5H22V19H2Z', 'M5 9H6M9 9H10M14 9H15M18 9H19M6 12H7M11 12H12M16 12H17M8 15H16'],
            mouse: ['M5 10A7 7 0 0 1 19 10V15A7 7 0 0 1 5 15Z', 'M5 11H19M12 3V11'],
            wifi: ['M2 8Q12 0 22 8M5 12Q12 6 19 12', 'M8 16Q12 12 16 16M12 19V20'],
            bluetooth: ['M6 6L18 17L12 22V2L18 7L6 18', 'M12 2V22'],
            battery: ['M2 6H20V18H2Z M22 10V14', 'M6 10V14M10 10V14M14 10V14'],
            power: ['M7 5A9 9 0 1 0 17 5', 'M12 2V12'],
            plug: ['M5 9H19V11Q19 18 12 18Q5 18 5 11Z M12 18V22', 'M9 3V9M15 3V9']
        },
        general: {
            lock: ['M4 10H20V22H4Z M7 10V7A5 5 0 0 1 17 7V10', 'M12 14V18'],
            unlock: ['M4 10H20V22H4Z M7 10V7A5 5 0 0 1 17 7', 'M12 14V18'],
            key: ['M13 15A5.5 5.5 0 1 1 9 11L17 3H22V8H19V11H16V15Z', 'M9 17A1.5 1.5 0 1 1 6 17A1.5 1.5 0 1 1 9 17'],
            shield: ['M12 2L21 6Q21 18 12 22Q3 18 3 6Z', 'M8 12L11 15L16 9'],
            eye: ['M2 12Q12 -2 22 12Q12 26 2 12Z', 'M15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12'],
            hidden: ['M2 12Q12 -2 22 12Q12 26 2 12Z', 'M3 3L21 21'],
            map: ['M2 6L9 3L15 6L22 3V18L15 21L9 18L2 21Z', 'M9 3V18M15 6V21'],
            pin: ['M12 22Q4 14 4 10A8 8 0 1 1 20 10Q20 14 12 22Z', 'M15 10A3 3 0 1 1 9 10A3 3 0 1 1 15 10'],
            cart: ['M2 3H5L8 16H19L22 7H6', 'M11 20A1.5 1.5 0 1 1 8 20A1.5 1.5 0 1 1 11 20M20 20A1.5 1.5 0 1 1 17 20A1.5 1.5 0 1 1 20 20'],
            tag: ['M3 3H13L22 12L12 22L3 13Z', 'M10 8A2 2 0 1 1 6 8A2 2 0 1 1 10 8']
        }
    };
    const iconGroups = Object.fromEntries(Object.entries(drawings).map(([key, group]) => [key, Object.keys(group)]));
    const motifs = new Map(Object.values(drawings).flatMap(Object.entries));
    const iconKinds = 'Form Icon CommandButton Label LinkLabel CheckBox OptionButton Frame StatusBar Image PictureBox'.split(' ');
    const entryKinds = ['MenuBar', 'ToolBar', 'TabStrip', 'TreeView'];
    const iconName = value => String(value || '').trim().toLowerCase();
    const imageCache = new Map();

    const iconColor = value => ['Black', 'White'].find(mode => mode.toLowerCase() === iconName(value)) || 'Color';
    function iconURL(value, theme, color) {
        const name = iconName(value);
        if (!motifs.has(name)) return '';
        const skin = themeName(theme) || 'VB6';
        const mode = iconColor(color);
        const key = skin + ':' + mode + ':' + name;
        if (imageCache.has(key)) return imageCache.get(key);
        const [shape, detail] = motifs.get(name);
        const both = shape + ' ' + detail;
        const path = (d, ink, width, fill = 'none', extra = '') =>
            `<path d="${d}" stroke="${ink}" stroke-width="${width}" fill="${fill}" ${extra}/>`;
        const wash = (a, b, c) => '<defs><linearGradient id="t" x2="0" y2="1">' +
            `<stop stop-color="${a}"/><stop offset=".48" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient></defs>`;
        const edge = (ink, dy) => path(both, ink, 2.5, 'none', `transform="translate(0 ${dy})"`);
        const paint = (line, accent, width, fill) => path(shape, line, width, fill) + path(detail, accent, width);
        let art, join = 'round', rendering = 'geometricPrecision';
        switch (skin) {
        case 'VB6':
            join = 'bevel';
            rendering = 'crispEdges';
            art = edge('#fff', 1) + paint('#101333', '#0045ac', 2, '#fff0a5');
            break;
        case 'AuraGoDark':
            art = path(both, '#0f1d34', 4) + paint('#d7e9ff', '#51e1ca', 2.25, '#203954');
            break;
        case 'AuraGoLight':
            art = path(both, '#ffffff', 3.6) + paint('#1b365a', '#006cad', 1.9, '#cfe9ff');
            break;
        case 'iOS':
            art = wash('#45c9ff', '#147afb', '#3048db') + path(both, '#fff', 4.1) +
                paint('url(#t)', '#065cdb', 2.65, '#fff');
            break;
        case 'Futuristic':
            join = 'bevel';
            art = path(both, '#04dbe6', 5.2, 'none', 'opacity=".32"') + path(both, '#041431', 3.6) +
                paint('#52fcff', '#f897ff', 1.65, '#092642');
            break;
        case 'GlossyBlack':
            art = wash('#fff', '#a8b8cd', '#f6faff') + path(both, '#07080c', 4.4) +
                edge('#262933', 1) + paint('url(#t)', '#fff', 2.3, '#343946');
            break;
        case 'Glass':
            art = wash('#f6fdff', '#b6e5fe', '#bcbdfa') + edge('#3763a0', 1) + path(both, '#fff', 3.8) +
                path(shape, '#274c80', 1.8, 'url(#t)', 'fill-opacity=".72"') + path(detail, '#633fbc', 1.8);
            break;
        case 'Ubuntu':
            art = path(both, '#fff5ef', 3.7) + paint('#44213c', '#d03b08', 2.35, '#ffdabe');
            break;
        case 'Amiga':
            join = 'bevel';
            rendering = 'crispEdges';
            art = path(both, '#001544', 3, 'none', 'transform="translate(1 1)"') +
                path(both, '#fff', 3.4) + paint('#003d98', '#121212', 2, '#ffab32');
            break;
        }
        // Draw both outlines without fills so details survive monochrome rendering.
        if (mode !== 'Color') art = path(both, mode === 'Black' ? '#000' : '#fff', 2);
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="-2 -2 28 28" ` +
            `stroke-linecap="${join === 'round' ? 'round' : 'square'}" stroke-linejoin="${join}" shape-rendering="${rendering}">${art}</svg>`;
        const url = 'data:image/svg+xml,' + encodeURIComponent(svg);
        imageCache.set(key, url);
        return url;
    }

    function iconImage(value, theme, color) {
        const src = iconURL(value, theme, color);
        if (!src) return null;
        const img = element('img');
        img.className = 'wbf-icon';
        img.dataset.wbfIcon = iconName(value);
        img.dataset.wbfColor = iconColor(color);
        img.src = src;
        img.alt = '';
        img.draggable = false;
        return img;
    }
    function titleIcon(frame, value, color) {
        const title = frame.querySelector('.wbf-title');
        const old = title.querySelector('.wbf-icon');
        if (old?.dataset.wbfIcon === iconName(value) && old.dataset.wbfColor === iconColor(color)) return;
        old?.remove();
        const img = iconImage(value, frame.dataset.skin, color);
        if (img) title.prepend(img);
    }

    function applyTheme(stage, value, frame = stage.querySelector('.wbf-window')) {
        const name = themeName(value) || 'VB6';
        if (stage) stage.dataset.wbfTheme = name;
        if (frame.dataset.skin !== name) {
            for (const img of frame.querySelectorAll('img[data-wbf-icon]')) img.src = iconURL(img.dataset.wbfIcon, name, img.dataset.wbfColor);
        }
        frame.dataset.skin = name;
        frame.classList.toggle('wbf-modern', name !== 'VB6');
        return name;
    }
    const types = Object.keys(kinds);
    const identifier = /^[a-z][a-z0-9_]{0,62}$/i;
    const on = v => !/^(?:0|false|off|no|)$/i.test(String(v ?? ''));
    const iconClickable = value => on(value ?? kinds.Icon.defaults.Clickable);
    const number = (v, min, max) => Math.min(max, Math.max(min, Math.trunc(Number(v)) || 0));
    const color = v => /^#[0-9a-f]{6}$/i.test(v) ? v : '';
    const px = v => number(v, -4096, 4096) + 'px';
    const canvasKind = kind => kind === 'Canvas2D' || kind === 'Canvas3D';
    function element(tag, text) {
        const node = document.createElement(tag);
        if (text != null) node.textContent = text;
        return node;
    }
    function style(node, p) {
        const s = node.style;
        s.left = px(p.left);
        s.top = px(p.top);
        s.width = px(p.width);
        s.height = px(p.height);
        s.backgroundColor = color(p.backcolor);
        node.toggleAttribute('data-backcolor', !!s.backgroundColor);
        s.color = color(p.forecolor);
        s.fontSize = p.fontsize ? px(number(p.fontsize, 7, 96)) : '';
        s.fontWeight = on(p.bold) ? 'bold' : '';
        s.fontStyle = on(p.italic) ? 'italic' : '';
        s.textAlign = ['left', 'center', 'right'].includes(p.align) ? p.align : '';
        node.title = p.tooltip || '';
    }

    // Property values are text, numbers or enumerated choices, never markup, selectors or URLs.
    function widget(p, design, change, fire, theme) {
        const k = p.kind;
        const check = k === 'CheckBox' || k === 'OptionButton';
        const list = k === 'ListBox' || k === 'ComboBox';
        const group = ['TabStrip', 'ToolBar', 'MenuBar', 'TreeView', 'ListView', 'DataGrid'].includes(k);
        const input = { TextBox:'text', DatePicker:'date', TimePicker:'time', ColorPicker:'color',
            SpinButton:'number', HScrollBar:'range', VScrollBar:'range', Slider:'range' }[k];
        const memo = k === 'TextArea';
        const rich = k === 'RichTextBox';
        const passiveIcon = k === 'Icon' && !iconClickable(p.clickable);
        const tag = check ? 'label' : input ? 'input' : list ? 'select' : memo ? 'textarea' :
            k === 'CommandButton' || k === 'LinkLabel' || (k === 'Icon' && !passiveIcon) ? 'button' : k === 'ProgressBar' ? 'progress' :
            k === 'Frame' ? 'fieldset' : k === 'Chart' ? 'canvas' : 'div';
        const node = element(tag);
        node.className = 'wbf-control wbf-' + k;
        node.dataset.control = p.name;
        const field = check ? element('input') : node;
        if (check) {
            field.type = k === 'OptionButton' ? 'radio' : 'checkbox';
            node.append(field, element('span', p.caption));
        } else if (input) field.type = input;
        if (list && k === 'ListBox') field.size = 3;
        if (rich) {
            node.contentEditable = !design && !on(p.readonly) ? 'true' : 'false';
            node.setAttribute('role', 'textbox');
            node.setAttribute('aria-multiline', 'true');
            // Accept plain text only. Local selection formatting uses browser editing shortcuts.
            node.ondrop = event => event.preventDefault();
            node.onpaste = event => {
                event.preventDefault();
                const selection = document.getSelection();
                if (!selection?.rangeCount || !node.contains(selection.anchorNode)) return;
                const text = event.clipboardData.getData('text/plain').slice(0, 16384);
                const range = selection.getRangeAt(0);
                range.deleteContents();
                range.insertNode(document.createTextNode(text));
                selection.collapseToEnd();
                node.dispatchEvent(new Event('input'));
            };
            node.oninput = () => {
                if (node.innerText.length > 16384) node.textContent = node.innerText.slice(0, 16384);
                change('caption', node.innerText);
            };
        }
        if (passiveIcon) node.setAttribute('role', 'img');
        field.setAttribute('aria-label', p.tooltip || p.caption || p.name);
        if (list || group) {
            const values = (p.items || '').split('|', 512);
            const icons = entryKinds.includes(k) ? (p.icons || '').split('|', 512) : [];
            const branches = new Map();
            const table = k === 'ListView' || k === 'DataGrid' ? element('table') : null;
            if (table) node.append(table);
            values.forEach((value, i) => {
                if (list) {
                    const option = element('option', value);
                    option.value = String(i);
                    node.append(option);
                    return;
                }
                let parent = table || node;
                if (k === 'TreeView' && value.includes('/')) {
                    const path = value.split('/');
                    value = path.pop();
                    let key = '';
                    for (const part of path.slice(0, 8)) {
                        key += '/' + part;
                        if (!branches.has(key)) {
                            const branch = element('details');
                            branch.open = true;
                            branch.append(element('summary', part));
                            parent.append(branch);
                            branches.set(key, branch);
                        }
                        parent = branches.get(key);
                    }
                }
                const entry = element(table ? 'tr' : 'button');
                if (table) {
                    value.split(',', 32).forEach((cell, index) => {
                        const td = element(i ? 'td' : 'th', cell);
                        if (i && k === 'DataGrid' && !design) {
                            const edit = element('input');
                            edit.value = cell;
                            edit.maxLength = 16384;
                            edit.setAttribute('aria-label', (i + 1) + ', ' + (index + 1));
                            edit.oninput = () => {
                                const cells = values[i].split(',');
                                const room = 16384 - p.items.length + cells[index].length;
                                cells[index] = edit.value.replace(/[|,]/g, ' ').slice(0, room);
                                if (edit.value !== cells[index]) edit.value = cells[index];
                                values[i] = cells.join(',');
                                p.items = values.join('|');
                                p.row = String(i);
                                p.col = String(index);
                                p.cell = cells[index];
                                fire('Change');
                            };
                            td.replaceChildren(edit);
                        }
                        entry.append(td);
                    });
                } else {
                    entry.textContent = value;
                    const img = iconImage(icons[i], theme, p.iconcolor);
                    if (img) {
                        entry.prepend(img);
                        if (!value) entry.setAttribute('aria-label', img.dataset.wbfIcon);
                    }
                }
                if (!table || i) {
                    entry.dataset.index = String(i);
                    entry.classList.toggle('wbf-selected', Number(p.value) === i);
                    entry.onclick = () => {
                        for (const old of node.querySelectorAll('.wbf-selected')) old.classList.remove('wbf-selected');
                        entry.classList.add('wbf-selected');
                        change('value', String(i));
                    };
                }
                parent.append(entry);
            });
        } else if (k === 'Chart') {
            const w = node.width = Math.max(8, number(p.width, 8, 2048));
            const h = node.height = Math.max(8, number(p.height, 8, 1536));
            const ctx = node.getContext('2d');
            const values = String(p.series || '').split('|', 512).filter(v => v.trim() && Number.isFinite(Number(v))).map(Number);
            if (ctx) {
                ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
                const lo = Math.min(0, ...values), hi = Math.max(1, ...values), pad = 12;
                const y = v => h - pad - (v - lo) / (hi - lo) * Math.max(1, h - 2 * pad);
                ctx.strokeStyle = '#9ca3af'; ctx.beginPath(); ctx.moveTo(pad, y(hi)); ctx.lineTo(pad, y(lo)); ctx.lineTo(w-pad, y(lo)); ctx.stroke();
                ctx.strokeStyle = ctx.fillStyle = '#4386ce'; ctx.lineWidth = 2; ctx.beginPath();
                values.forEach((v, i) => {
                    const x = pad + (i + .5) * Math.max(1, w-2*pad) / values.length;
                    if (String(p.charttype).toLowerCase() === 'bar') ctx.fillRect(x-4, Math.min(y(v), y(0)), 8, Math.abs(y(v)-y(0)));
                    else if (!i) ctx.moveTo(x, y(v)); else ctx.lineTo(x, y(v));
                });
                ctx.stroke();
            }
        } else if (k === 'Frame') node.append(element('legend', p.caption));
        else if (k === 'Timer') node.textContent = '◷';
        else if (k === 'Shape') node.style.borderRadius = on(p.round) ? '50%' : '';
        else if (canvasKind(k) && design) node.textContent = k === 'Canvas3D' ? '3D' : '2D';
        else if ((k === 'Image' || k === 'PictureBox') && design) node.textContent = '▧';
        else if (!input && !memo && !check && k !== 'Icon') node.textContent = p.caption;
        if (iconKinds.includes(k)) {
            const img = iconImage(p.icon ?? kinds[k].defaults.Icon, theme, p.iconcolor);
            if (img) {
                if (k === 'Image' || k === 'PictureBox' || k === 'Icon') node.replaceChildren(img);
                else if (check) field.after(img);
                else if (k === 'Frame') node.firstElementChild.prepend(img);
                else node.prepend(img);
            }
        }
        style(node, p);
        if (input || k === 'ProgressBar') {
            if (p.min != null) field.min = p.min;
            if (p.max != null) field.max = p.max;
            if (p.step != null) field.step = p.step;
        }
        const text = memo || k === 'TextBox';
        if (k === 'TextBox' && on(p.password)) field.type = 'password';
        if (text) {
            field.readOnly = on(p.readonly);
            field.maxLength = 16384;
            field.value = p.caption;
        } else if (check) {
            field.checked = on(p.value);
            if (k === 'OptionButton') field.name = p.parent + ':' + (p.group || 'Options');
        } else if (input || list || k === 'ProgressBar') field.value = p.value;
        if (!design) {
            node.hidden = !on(p.visible) || k === 'Timer';
            node.inert = !on(p.enabled);
            if (passiveIcon) return node;
            if ('disabled' in field) field.disabled = node.inert;
            if (p.tabindex != null) field.tabIndex = number(p.tabindex, -1, 32767);
            if (input || memo || list || check) field.oninput = () =>
                change(text ? 'caption' : 'value', check ? (field.checked ? '1' : '0') : field.value);
            node.onclick = e => { if (!check || e.target === field) fire('Click'); };
            node.ondblclick = () => fire('DblClick');
            node.addEventListener('focusin', () => fire('GotFocus'));
            node.addEventListener('focusout', () => fire('LostFocus'));
            node.onkeydown = e => { p.key = e.key; fire('KeyDown'); };
            node.onpointerdown = e => { p.mousex = String(e.offsetX); p.mousey = String(e.offsetY); fire('MouseDown'); };
            node.onpointerup = () => fire('MouseUp');
        }
        return node;
    }

    function downloadResultMessage(msg) {
        return typeof msg.name === 'string' && identifier.test(msg.name) && typeof msg.ok === 'boolean'
            ? { type:msg.type, runId:msg.runId, name:msg.name, ok:msg.ok } : null;
    }
    globalThis.WasBasForms = { kinds, types, components, widget, style, canvasKind, identifier, themes, applyTheme,
        iconKinds, entryKinds, iconGroups, iconURL, iconImage, iconClickable, titleIcon, downloadResultMessage };
    const R = globalThis.WasBasRuntime;
    if (!R) return;
    R.modules.gui = function (host, opts) {
        const controls = new Map();
        const queue = [];
        const surface = opts.guiCanvas;
        // The current parent (declaration order) is independent of the foreground window.
        const windows = new Set();
        const visible = new Set();
        const timers = new Set();
        const dialogs = new Set();
        let binaryOwner;
        // A WasBas string holds one code unit per byte, including NUL and 0x80..0xff.
        // Decoding as text would change both data and offsets.
        function binaryString(bytes) {
            const chunks = [];
            for (let i = 0; i < bytes.length; i += 8192) {
                chunks.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
            }
            return chunks.join('');
        }
        let main, parent, active, viewport, desktop, strip, canvasOwner, observer, depth = 0, picturePixels = 0;
        function enqueue(p, event) {
            const key = p.name + '_' + event;
            if (event === 'Close' && p === main.p) { queue.length = 0; queue.push(key); }
            else if (queue.length < 256 && (event !== 'Change' || queue[queue.length - 1] !== key)) queue.push(key);
        }

        function activate(item) {
            if (active === item) return;
            if (active && surface) {
                active.frame.dataset.active = 'false';
                active.tab.setAttribute('aria-pressed', 'false');
            }
            active = item;
            if (!item) return;
            visible.delete(item);
            visible.add(item);
            if (!surface) return;
            item.frame.style.zIndex = String(++depth);
            item.frame.dataset.active = 'true';
            item.tab.setAttribute('aria-pressed', 'true');
            item.tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }

        function show(item, open) {
            if (surface) {
                item.frame.hidden = !open;
                item.tab.hidden = !open && !item.closed;
                if (open) delete item.tab.dataset.closed;
                else if (item.closed) item.tab.dataset.closed = 'true';
            }
            if (open) {
                item.closed = false;
                activate(item);
            } else {
                visible.delete(item);
                if (active === item) activate(Array.from(visible).at(-1));
            }
        }

        function position(item, x, y, moved) {
            const frame = item.frame;
            const left = Math.round(Math.max(0, Math.min(item.maxX, x)));
            const top = Math.round(Math.max(0, Math.min(item.maxY, y)));
            frame.style.left = left + 'px';
            frame.style.top = top + 'px';
            if (moved) {
                item.auto = false;
                item.p.left = String(left);
                item.p.top = String(top);
            }
        }
        function fit(item) {
            const { frame, p } = item;
            if (frame.hidden || !desktop.clientWidth || !desktop.clientHeight) return;
            const w = frame.offsetWidth, h = frame.offsetHeight;
            const scale = Math.max(.02, Math.min(1, (desktop.clientWidth - 8) / w, (desktop.clientHeight - 8) / h));
            frame.style.transform = 'scale(' + scale + ')';
            item.maxX = Math.max(0, desktop.clientWidth - Math.ceil(w * scale));
            item.maxY = Math.max(0, desktop.clientHeight - Math.ceil(h * scale));
            const offset = item.number * 28;
            const start = space => windows.size === 1 ? space / 2 : offset % Math.max(1, space);
            position(item, item.auto ? start(item.maxX) : number(p.left, 0, item.maxX),
                item.auto ? start(item.maxY) : number(p.top, 0, item.maxY));
        }

        function makeDesktop() {
            viewport = element('div');
            viewport.className = 'wbf-viewport';
            desktop = element('div');
            desktop.className = 'wbf-desktop';
            strip = element('div');
            strip.className = 'wbf-switcher';
            strip.hidden = true;
            viewport.append(desktop, strip);
            document.body.append(viewport);
            observer = new ResizeObserver(() => visible.forEach(fit));
            observer.observe(desktop);
        }

        function movable(item, title) {
            let drag;
            title.tabIndex = 0;
            title.onpointerdown = e => {
                if (drag || e.button !== 0 || e.target.closest('button')) return;
                const frame = item.frame;
                drag = { id: e.pointerId, x: e.clientX - frame.offsetLeft, y: e.clientY - frame.offsetTop,
                    left: item.p.left, top: item.p.top, auto: item.auto };
                if (e.isTrusted) title.setPointerCapture(e.pointerId);
            };
            title.onpointermove = e => {
                if (drag?.id === e.pointerId) position(item, e.clientX - drag.x, e.clientY - drag.y, true);
            };
            title.onpointerup = title.onlostpointercapture = e => {
                if (drag?.id !== e.pointerId) return;
                if (drag.left !== item.p.left || drag.top !== item.p.top) enqueue(item.p, 'Move');
                drag = null;
            };
            title.onpointercancel = e => {
                if (drag?.id !== e.pointerId) return;
                item.p.left = drag.left;
                item.p.top = drag.top;
                item.auto = drag.auto;
                drag = null;
                fit(item);
            };
            title.onkeydown = e => {
                if (e.target !== title) return;
                const delta = { ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1], ArrowDown: [0,1] }[e.key];
                if (!delta) return;
                e.preventDefault();
                const step = e.shiftKey ? 1 : 8;
                position(item, item.frame.offsetLeft + delta[0] * step, item.frame.offsetTop + delta[1] * step, true);
                enqueue(item.p, 'Move');
            };
        }

        function createForm(item) {
            if (!viewport) makeDesktop();
            const p = item.p;
            const frame = item.frame = element('div');
            frame.className = 'wbf-window';
            frame.dataset.form = p.name;
            frame.setAttribute('role', 'group');
            const title = element('div');
            title.className = 'wbf-title';
            const close = element('button', '×');
            close.setAttribute('aria-label', p.name + ' Close');
            close.onclick = () => {
                if (item !== main) {
                    p.visible = '0';
                    item.closed = true;
                    show(item, false);
                }
                enqueue(p, 'Close');
            };
            title.append(element('strong', p.caption), close);
            const client = item.client = element('div');
            client.className = 'wbf-client';
            frame.append(title, client);
            frame.addEventListener('pointerdown', () => activate(item), true);
            frame.addEventListener('focusin', () => activate(item));
            movable(item, title);
            desktop.append(frame);
            const tab = item.tab = element('button');
            tab.dataset.form = p.name;
            tab.onclick = () => {
                p.visible = '1';
                show(item, true);
                fit(item);
                title.focus({ preventScroll: true });
            };
            strip.append(tab);
            strip.hidden = windows.size < 2;
            observer.observe(frame);
            item.auto = p.left === '0' && p.top === '0';
        }
        function picture(node, item) {
            const p = item.p;
            picturePixels -= item.pixels || 0;
            item.pixels = 0;
            const im = host.gfx?.images.get(Number(p.picture));
            if (!im || picturePixels + im.w * im.h > 8388608) return;
            item.pixels = im.w * im.h;
            picturePixels += item.pixels;
            host.gfx.materialize?.(im); // a live camera image keeps its newest frame as a bitmap until something reads the pixels
            const bitmap = element('canvas');
            bitmap.width = im.w;
            bitmap.height = im.h;
            const ctx = bitmap.getContext('2d');
            const img = ctx.createImageData(im.w, im.h);
            for (let i = 0; i < im.pixels.length; i++) {
                const c = im.pixels[i];
                img.data.set([c >> 16 & 255, c >> 8 & 255, c & 255, c < 0 ? 0 : 255], i * 4);
            }
            ctx.putImageData(img, 0, 0);
            node.replaceChildren(bitmap);
        }
        function componentAction(item, action) {
            const p = item.p;
            const done = event => {
                if (!item.closed) enqueue(p, event);
            };
            if (!surface || item.dialog) return;
            const panel = item.dialog = element('dialog');
            dialogs.add(panel);
            const finish = event => {
                if (!dialogs.delete(panel)) return;
                item.dialog = null;
                panel.close();
                panel.remove();
                done(event);
            };
            const button = (label, fn) => {
                const b = element('button', label);
                b.type = 'button';
                b.onclick = fn;
                panel.append(b);
            };
            if (p.kind === 'Dialog' && action === 'show') {
                panel.append(element('h3', p.title || 'Dialog'), element('p', p.caption || p.text || ''));
                let input;
                if (String(p.mode).toLowerCase() === 'input') {
                    input = element('input');
                    input.value = p.text || '';
                    panel.append(input);
                }
                button('OK', () => { p.result = input ? input.value : '1'; finish('Accepted'); });
                if (String(p.mode).toLowerCase() !== 'message') button('×', () => { p.result = '0'; finish('Cancelled'); });
            } else if (p.kind === 'FileTransfer' && ['import','export'].includes(action)) {
                const format = String(p.format).toUpperCase();
                const binary = format === 'BINARY';
                if ((binary && action !== 'import') || (format === 'P8' && action !== 'export')) { finish('Error'); return; }
                panel.append(element('h3', p.title || (action === 'import' ? 'Import' : 'Export')));
                if (action === 'import') {
                    const input = element('input');
                    input.type = 'file';
                    if (binary) {
                        if (/^\.[a-z0-9]{1,8}(,\.[a-z0-9]{1,8}){0,15}$/i.test(p.accept)) input.accept = p.accept;
                    } else input.accept = format === 'CSV' ? '.csv,text/csv' : '.json,application/json';
                    input.onchange = async () => {
                        const file = input.files?.[0];
                        if (!file) return;
                        if (input.disabled || !dialogs.has(panel)) return;
                        input.disabled = true;
                        if (file.size > (binary ? 4194304 : 16384)) { finish('Error'); return; }
                        try {
                            const data = binary ? await file.arrayBuffer() : await file.text();
                            if (!dialogs.has(panel)) return;
                            if (binary) {
                                if (data.byteLength !== file.size) { finish('Error'); return; }
                                // Bound retained binary storage to one image per run.
                                if (binaryOwner) binaryOwner.result = '';
                                binaryOwner = p;
                                p.result = binaryString(new Uint8Array(data));
                            } else {
                                if (data.length > 16384) { finish('Error'); return; }
                                if (format !== 'CSV') JSON.parse(data);
                                if (binaryOwner === p) binaryOwner = null;
                                p.result = data;
                            }
                            p.filename = String(file.name || '').split(/[\\/]/).pop().slice(-255);
                            p.size = String(file.size);
                            finish('Imported');
                        } catch (_) { finish('Error'); }
                    };
                    panel.append(input);
                } else button('Download', () => {
                    const ext = format === 'P8' ? 'p8' : format === 'CSV' ? 'csv' : 'json';
                    let text = p.caption || '';
                    // A complete text cartridge spans several bounded GUI properties.
                    if (ext === 'p8') {
                        for (let i = 1; i <= 7; i++) text += p['part' + i] || '';
                        if (!text.startsWith('pico-8 cartridge // ') || text.includes('\0')) { finish('Error'); return; }
                    }
                    if (!host.downloadText) { finish('Error'); return; }
                    host.downloadText(p.name, ext, text);
                    if (dialogs.delete(panel)) { item.dialog = null; panel.close(); panel.remove(); }
                });
                button('×', () => finish('Cancelled'));
            } else { item.dialog = null; dialogs.delete(panel); return; }
            // Escape belongs to the dialog, even when the guest binds it to Exit.
            panel.addEventListener('keydown', e => e.stopPropagation());
            panel.oncancel = e => { e.preventDefault(); finish('Cancelled'); };
            document.body.append(panel);
            panel.showModal();
        }

        function render(item, prop) {
            if (components[item.p.kind]) return;
            const p = item.p;
            if (p.kind === 'Form') {
                if (surface) {
                    if (!item.frame) createForm(item);
                    if (item.frame.dataset.skin !== p.theme) applyTheme(item === main ? viewport : null, p.theme, item.frame);
                    style(item.client, p);
                    item.client.style.left = item.client.style.top = '0px';
                    item.frame.querySelector('strong').textContent = p.caption;
                    if (!prop || prop === 'icon' || prop === 'iconcolor') titleIcon(item.frame, p.icon, p.iconcolor);
                    item.frame.setAttribute('aria-label', p.caption || p.name);
                    item.tab.textContent = p.caption || p.name;
                    item.tab.title = p.name + ' · ' + (p.caption || p.name);
                    item.client.inert = !on(p.enabled);
                    if (prop === 'left' || prop === 'top') item.auto = false;
                }
                if (!prop || prop === 'visible' || prop === 'active') show(item, on(p.visible));
                if (surface) {
                    fit(item);
                    if (!prop && windows.size === 2) fit(main);
                }
                return;
            }
            if (!surface) return;
            if (p.kind === 'Timer') {
                if (!prop || prop === 'interval' || prop === 'enabled') item.next = performance.now() + number(p.interval, 10, 86400000);
                return;
            }
            // Keep the native editing node alive while an event handler styles or edits it.
            if (item.node && (canvasKind(p.kind) || ['left','top','width','height','backcolor','forecolor',
                'fontsize','bold','italic','align','tooltip','visible'].includes(prop))) {
                style(item.node, p);
                item.node.hidden = !on(p.visible);
                item.node.inert = !on(p.enabled);
                return;
            }
            if (item.node && ['TextBox','TextArea'].includes(p.kind) && prop === 'caption') {
                const input = item.node;
                const start = input.selectionStart, end = input.selectionEnd;
                input.value = p.caption;
                input.setAttribute('aria-label', p.tooltip || p.caption || p.name);
                if (document.activeElement === input) input.setSelectionRange(start, end);
                return;
            }
            if (item.node && p.kind === 'ProgressBar' && prop === 'value') {
                item.node.value = p.value;
                return;
            }
            const node = widget(p, false, (key, value) => {
                if (p.kind === 'OptionButton' && on(value)) uncheckPeers(item);
                if (p[key] !== value) {
                    p[key] = value;
                    enqueue(p, 'Change');
                }
            }, event => enqueue(p, event), item.owner.p.theme);
            if (canvasKind(p.kind)) node.append(surface);
            if (p.kind === 'PictureBox' || p.kind === 'Image') picture(node, item);
            if (item.node) item.node.replaceWith(node);
            else item.owner.client.append(node);
            item.node = node;
        }
        function uncheckPeers(item) {
            for (const other of item.owner.options) {
                if (other !== item && other.p.group === item.p.group) other.p.value = '0';
            }
        }
        host.gui = { downloadResult(name, ok) {
            const item = controls.get(String(name).toLowerCase());
            if (item?.p.kind === 'FileTransfer') enqueue(item.p, ok ? 'Exported' : 'Cancelled');
        }, dispose() {
            for (const dialog of dialogs) { dialog.close(); dialog.remove(); }
            dialogs.clear();
            binaryOwner = null;
            observer?.disconnect();
            if (surface && canvasOwner) document.getElementById('wb-screen').after(surface);
            viewport?.remove();
            controls.clear();
            windows.clear();
            visible.clear();
            timers.clear();
            active = parent = main = canvasOwner = null;
            queue.length = 0;
        } };
        host.imports.wb_gui = {};
        const def = (name, sig, fn) => R.defineImport(host, 'wb_gui', name, sig, fn);
        def('add', 'sssiiii', (kind, name, caption, left, top, width, height) => {
            const key = name.toLowerCase();
            kind = types.find(type => type.toLowerCase() === kind.toLowerCase()) ||
                ['Dialog','FileTransfer'].find(type => type.toLowerCase() === kind.toLowerCase());
            if (!kind || !identifier.test(name) || (kind !== 'Form' && (!parent || parent.count >= 128)) || controls.has(key) || caption.length > 16384 || (canvasKind(kind) && canvasOwner)) return 5;
            const p = Object.assign(Object.create(null), { kind, name, caption, left: String(left), top: String(top),
                width: String(width), height: String(height), visible: '1', enabled: '1', value: '0' });
            for (const [k,v] of Object.entries(kinds[kind]?.defaults || components[kind]?.defaults || {})) p[k.toLowerCase()] = v;
            const item = { p };
            if (kind === 'Form') {
                parent = item;
                main ||= item;
                item.number = windows.size;
                item.count = 0;
                item.options = new Set();
                windows.add(item);
                p.theme = 'VB6';
            } else {
                item.owner = parent;
                p.parent = parent.p.name;
                parent.count++;
                if (kind === 'OptionButton') parent.options.add(item);
                if (kind === 'Timer') timers.add(item);
            }
            if (canvasKind(kind)) canvasOwner = item;
            controls.set(key, item);
            render(item);
            return 0;
        });
        const property = key => key.toLowerCase() === 'text' ? 'caption' : key.toLowerCase();
        def('set', 'sss', (name, prop, value) => {
            const item = controls.get(name.toLowerCase());
            const k = property(prop);
            if (!item || !identifier.test(k) || k === 'name' || k === 'kind' || k === 'parent' || value.length > 16384 ||
                (!(k in item.p) && Object.keys(item.p).length >= 32)) return 5;
            const p = item.p;
            if (canvasKind(p.kind) && k === 'focus') {
                if (surface && on(value)) {
                    surface.tabIndex = 0;
                    surface.focus({ preventScroll:true });
                }
                return 0;
            }
            if (binaryOwner === p && k === 'result') binaryOwner = null;
            if (['Dialog','FileTransfer'].includes(p.kind) && k === 'action') {
                componentAction(item, value.toLowerCase());
                return 0;
            }
            if (p.kind === 'Form' && k === 'active') {
                if (!on(value)) return 5;
                p.visible = '1';
                render(item, k);
                return 0;
            }
            if (p.kind === 'Form' && k === 'theme') {
                value = themeName(value);
                if (!value) return 5;
            }
            if (p.kind === 'OptionButton' && k === 'value' && on(value)) uncheckPeers(item);
            if (p.kind === 'Form' && k === 'visible') {
                if (on(value) === on(p.visible) && !item.closed) { p.visible = value; return 0; }
                item.closed = false;
            }
            if (p[k] !== value || k === 'picture' || (p.kind === 'Form' && ['left', 'top', 'visible'].includes(k))) {
                p[k] = value;
                render(item, k);
            }
            return 0;
        });
        def('get', 'ss', (name, prop) => {
            const p = controls.get(name.toLowerCase())?.p;
            const k = property(prop);
            if (p?.kind === 'Form' && k === 'active') return host.writeStr(active?.p === p ? '1' : '0');
            if (k === 'iconcolor' && (iconKinds.includes(p?.kind) || entryKinds.includes(p?.kind))) return host.writeStr(p[k] ?? 'Color');
            if (p?.items != null && prop.toLowerCase() === 'text') {
                return host.writeStr(p.items.split('|', 512)[Number(p.value)] ?? '');
            }
            return host.writeStr(p?.[k] ?? '');
        });
        def('event', '', () => {
            if (!surface) return host.writeStr(main ? main.p.name + '_Close' : '');
            const now = performance.now();
            for (const item of timers) {
                const { p } = item;
                if (!on(p.enabled) || !(Number(p.interval) > 0) || !on(item.owner.p.visible)) continue;
                if (now >= item.next) {
                    item.next = now + number(p.interval, 10, 86400000);
                    if (!queue.includes(p.name + '_Timer')) enqueue(p, 'Timer');
                }
            }
            return host.writeStr(queue.shift() || '');
        });
    };
})();
