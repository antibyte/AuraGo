// Forms are normal BASIC source. Only rewrite an intact designer-owned region.
// A checksum ignores the formatter's spacing and keyword case, never literal contents.
(function () {
    'use strict';
    const F = window.WasBasForms;
    const begin = "' <WasBas-Form ";
    const end = "' </WasBas-Form>";
    const quote = value => '"' + String(value).replace(/[\r\n]/g, ' ').replace(/"/g, '""') + '"';
    const unquote = value => value.replace(/""/g, '"');
    function signature(text) {
        let hash = 2166136261;
        const tokens = text.match(/"(?:[^"]|"")*"|[^\s"]+/g) || [];
        for (const token of tokens) {
            const s = token[0] === '"' ? token : token.toLowerCase();
            for (let i = 0; i < s.length; i++) hash = Math.imul(hash ^ s.charCodeAt(i), 16777619);
        }
        return (hash >>> 0).toString(16);
    }

    function make(kind, n, x, y) {
        const d = F.kinds[kind];
        const name = d.prefix + n;
        return { kind, name, caption: kind === 'Form' || d.caption === d.prefix ? name : d.caption, x, y, w: d.w, h: d.h, props: { ...d.defaults } };
    }

    function parse(source) {
        const start = source.indexOf(begin);
        if (start < 0 && !source.includes(end)) return { controls: [make('Form', 1, 0, 0)], before: source, after: '', fresh: true };
        const last = source.indexOf(end);
        const firstLine = source.indexOf('\n', start);
        if (start < 0 || last < firstLine || source.indexOf(begin, start + 1) >= 0) return null;
        const body = source.slice(firstLine + 1, last);
        if (source.slice(start, firstLine).trim() !== begin + signature(body) + '>') return null;
        const controls = [];
        const names = new Set();
        let children = 0, canvas = false;
        for (const line of body.split('\n')) {
            const add = line.match(/^\s*GuiAdd\s+"(\w+)"\s*,\s*"(\w+)"\s*,\s*"((?:[^"]|"")*)"\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*$/i);
            if (add) {
                const kind = add[1], key = add[2].toLowerCase();
                if (!F.kinds[kind] || !F.identifier.test(add[2]) || names.has(key)) return null;
                names.add(key);
                if (kind === 'Form') children = 0;
                else if (!controls.length || ++children > 128) return null;
                if (F.canvasKind(kind)) {
                    if (canvas) return null;
                    canvas = true;
                }
                controls.push({ kind: add[1], name: add[2], caption: unquote(add[3]), x: +add[4], y: +add[5], w: +add[6], h: +add[7], props: {} });
            } else if (/^\s*GuiSet\b/i.test(line)) {
                const set = line.match(/^\s*GuiSet\s+"(\w+)"\s*,\s*"([a-z]\w*)"\s*,\s*"((?:[^"]|"")*)"\s*$/i);
                const current = controls.at(-1);
                if (!set || current?.name !== set[1]) return null;
                current.props[set[2]] = unquote(set[3]);
            } else if (/^\s*GuiAdd\b/i.test(line)) return null;
        }
        if (!controls.length) return null;
        return { controls, before: source.slice(0, start), after: source.slice(last + end.length) };
    }

    function events(c) {
        if (c.kind === 'Form') return ['Load', 'Close', 'Move'];
        if (c.kind === 'Timer') return ['Timer'];
        const names = [F.kinds[c.kind].event, 'Click', 'DblClick', 'KeyDown', 'MouseDown', 'MouseUp', 'GotFocus', 'LostFocus'];
        if (['OptionButton', 'CheckBox', 'ToolBar', 'MenuBar'].includes(c.kind)) names.push('Change');
        return [...new Set(names)];
    }
    function handler(name) {
        return new RegExp('^([ \\t]*(?:(?:Public|Private)\\s+)?Sub\\s+)' + name + '\\b', 'im');
    }
    function rename(model, c, name) {
        for (const event of events(c)) {
            const old = handler(c.name + '_' + event);
            for (const side of ['before', 'after']) model[side] = model[side].replace(old, '$1' + name + '_' + event);
        }
        c.name = name;
    }
    function generate(model) {
        const { controls, before, after } = model;
        const form = controls[0];
        const canvas = controls.find(c => F.canvasKind(c.kind));
        const lines = [];
        for (const c of controls) {
            lines.push('GuiAdd ' + [quote(c.kind), quote(c.name), quote(c.caption), c.x, c.y, c.w, c.h].join(', '));
            for (const [k,v] of Object.entries(c.props)) {
                lines.push('GuiSet ' + [c.name, k, v].map(quote).join(', '));
            }
        }
        const exists = name => handler(name).test(before + '\n' + after);
        const close = form.name + '_Close';
        if (canvas) lines.push('Screen ' + canvas.w + ', ' + canvas.h);
        for (const c of controls) {
            const setup = c.name + '_Load';
            if (c.kind === 'Form' && exists(setup)) lines.push(setup);
        }
        lines.push('Do', '    Select Case GuiEvent()', '        Case "' + close + '"');
        if (exists(close)) lines.push('            ' + close);
        lines.push('            Exit Do');
        for (const c of controls) {
            for (const event of events(c)) {
                const name = c.name + '_' + event;
                if (name !== close && event !== 'Paint' && event !== 'Load' && exists(name)) lines.push('        Case "' + name + '"', '            ' + name);
            }
        }
        lines.push('    End Select');
        if (canvas) {
            if (exists(canvas.name + '_Paint')) lines.push('    ' + canvas.name + '_Paint');
            lines.push('    Flip');
        } else lines.push('    Sleep 16');
        lines.push('Loop');
        const code = lines.join('\n');
        const prefix = before && !before.endsWith('\n') ? before + '\n' : before;
        return prefix + begin + signature(code) + '>\n' + code + '\n' + end + (after || '\n');
    }

    function bind(model, c, event) {
        const name = c.name + '_' + event;
        if (!handler(name).test(model.before + '\n' + model.after)) {
            model.after = model.after.trimEnd() + '\n\nSub ' + name + '()\n\nEnd Sub\n';
        }
        return name;
    }
    function template(demo) {
        const form = make('Form', 1, 0, 0);
        const controls = [form];
        if (!demo) return generate({ controls, before: '', after: '' });
        form.caption = 'Form1   •   Orbit';
        form.w = 544;
        form.h = 320;
        function add(kind, x, y, w, h, caption, props) {
            const n = controls.filter(c => c.kind === kind).length + 1;
            const c = make(kind, n, x, y);
            Object.assign(c, { w, h, caption }, { props: { ...c.props, ...props } });
            controls.push(c);
        }
        add('Canvas3D', 12, 12, 320, 256, '');
        add('Frame', 344, 12, 188, 192, 'Orbit');
        add('Label', 360, 40, 152, 20, 'Speed');
        add('Slider', 360, 64, 152, 24, '');
        add('CheckBox', 360, 104, 160, 24, 'Auto', { Value: '1' });
        add('CommandButton', 360, 144, 152, 36, 'Reset');
        add('Label', 348, 220, 180, 20, 'Timer1');
        add('ProgressBar', 348, 248, 180, 20, '');
        add('StatusBar', 12, 280, 520, 28, 'WasBas   /   3D');
        add('Timer', 288, 224, 32, 32, '', { Interval: '250' });
        return generate({ controls, before: 'Dim orbitCamera, orbitMesh, orbitLight, orbitFill, ticks As Integer\n\n', after: [
            '', '', 'Sub Form1_Load()', '    orbitCamera = CreateCamera(46)', '    PositionEntity orbitCamera, 0, 1, 2.8',
            '    LookAt orbitCamera, 0, 0, 0', '    WorldClearColor RGB(17, 33, 59)',
            '    orbitLight = CreateLight("directional", RGB(255, 242, 210), 3)',
            '    orbitFill = CreateLight("ambient", RGB(156, 196, 255), 1.6)',
            '    RotateEntity orbitLight, 45, 35, 0', '    orbitMesh = CreateCube()',
            '    EntityColor orbitMesh, RGB(90, 190, 255)', 'End Sub', '',
            'Sub Scene1_Paint()', '    If GuiGet("Check1", "Value") = "1" Then',
            '        TurnEntity orbitMesh, 0.3, Val(GuiGet("Slider1", "Value")) / 32, 0.15',
            '    End If', '    RenderWorld orbitCamera', 'End Sub', '',
            'Sub Timer1_Timer()', '    ticks = ticks + 1', '    GuiSet "Label2", "Caption", "Timer1   /   " & Str(ticks)',
            '    GuiSet "Progress1", "Value", Str((ticks Mod 21) * 5)', 'End Sub', '',
            'Sub Command1_Click()', '    ticks = 0', '    RotateEntity orbitMesh, 0, 0, 0',
            '    GuiSet "Status1", "Caption", "Command1_Click"', 'End Sub', ''
        ].join('\n') });
    }

    window.WasBasIDE.formSource = { parse, make, generate, bind, handler, rename, events, template };
})();
