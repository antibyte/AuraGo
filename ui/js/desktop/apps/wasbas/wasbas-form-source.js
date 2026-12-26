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
        const d = F.kinds[kind] || F.components[kind];
        const name = d.prefix + n;
        const props = { ...d.defaults };
        // New icons start as artwork. Older programs omit Clickable and rely on the button default.
        if (kind === 'Icon') props.Clickable = '0';
        return { kind, name, caption: kind === 'Form' || d.caption === d.prefix ? name : d.caption || '', x, y, w: d.w || 0, h: d.h || 0, props };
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
            if (/^Do\s*$/i.test(line)) break;
            if (line.startsWith("' @component ")) {
                let c;
                try { c = JSON.parse(line.slice(13)); } catch (_) { return null; }
                if (!F.components[c.kind] || !F.identifier.test(c.name) || names.has(c.name.toLowerCase()) ||
                    !c.props || typeof c.props !== 'object') return null;
                names.add(c.name.toLowerCase());
                controls.push({ ...make(c.kind, 1, 0, 0), name:c.name, props:c.props });
                continue;
            }
            const add = line.match(/^\s*GuiAdd\s+"(\w+)"\s*,\s*"(\w+)"\s*,\s*"((?:[^"]|"")*)"\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*$/i);
            if (add) {
                const kind = add[1], key = add[2].toLowerCase();
                if (F.components[kind] && controls.some(c => c.kind === kind && c.name === add[2])) continue;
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
        if (F.components[c.kind]) return F.components[c.kind].events;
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
        const exists = name => handler(name).test(before + '\n' + after);
        const bindings = [];
        for (const [i,c] of controls.entries()) {
            for (const event of events(c)) {
                const procedure = c.name + '_' + event;
                if (['Load','Close','Paint'].includes(event) || !exists(procedure)) continue;
                bindings.push({ procedure, event:'wbEvent' + i + '_' + event, wrapper:'wbDispatch' + i + '_' + event });
            }
        }
        const raise = procedure => {
            const b = bindings.find(b => b.procedure === procedure);
            return b ? 'RaiseEvent ' + b.event + '()' : procedure;
        };
        for (const b of bindings) lines.push('Event ' + b.event + '()');
        for (const c of controls) {
            if (F.components[c.kind]) {
                lines.push("' @component " + JSON.stringify({ kind:c.kind, name:c.name, props:c.props }));
                lines.push(...componentState(c));
                continue;
            }
            lines.push('GuiAdd ' + [quote(c.kind), quote(c.name), quote(c.caption), c.x, c.y, c.w, c.h].join(', '));
            for (const [k,v] of Object.entries(c.props)) {
                lines.push('GuiSet ' + [c.name, k, v].map(quote).join(', '));
            }
        }
        const close = form.name + '_Close';
        if (canvas) lines.push('Screen ' + canvas.w + ', ' + canvas.h);
        for (const b of bindings) lines.push('AddHandler ' + b.event + ', AddressOf ' + b.wrapper);
        for (const c of controls) {
            const setup = c.name + '_Load';
            if (c.kind === 'Form' && exists(setup)) lines.push(setup);
        }
        lines.push('Do');
        for (const c of controls.filter(c => F.components[c.kind])) lines.push('    ' + c.name + '_Poll');
        lines.push('    Select Case GuiEvent()', '        Case "' + close + '"');
        if (exists(close)) lines.push('            ' + close);
        for (const c of controls.filter(c => F.components[c.kind])) lines.push('            ' + c.name + '_Stop');
        for (const b of bindings) lines.push('            RemoveHandler ' + b.event + ', AddressOf ' + b.wrapper);
        lines.push('            Exit Do');
        for (const c of controls) {
            for (const event of events(c)) {
                const name = c.name + '_' + event;
                if (name !== close && event !== 'Paint' && event !== 'Load' && exists(name)) lines.push('        Case "' + name + '"', '            ' + raise(name));
            }
        }
        lines.push('    End Select');
        if (canvas) {
            if (exists(canvas.name + '_Paint')) lines.push('    ' + canvas.name + '_Paint');
            lines.push('    Flip');
        } else lines.push('    Sleep 16');
        lines.push('Loop');
        for (const c of controls.filter(c => F.components[c.kind])) {
            lines.push(...componentHelpers(c, exists, controls, raise));
        }
        for (const b of bindings) lines.push('Sub ' + b.wrapper + '()', '    ' + b.procedure, 'End Sub');
        // Avoid unused generated state in components that do not need handles.
        const all = lines.join('\n') + '\n' + before + '\n' + after;
        const code = lines.filter(line => {
            const declaration = line.match(/^Dim (wb\w+) As /);
            if (!declaration) return true;
            const uses = all.match(new RegExp('\\b' + declaration[1] + '\\b', 'gi'));
            return uses && uses.length > 1;
        }).join('\n');
        const prefix = before && !before.endsWith('\n') ? before + '\n' : before;
        return prefix + begin + signature(code) + '>\n' + code + '\n' + end + (after || '\n');
    }

    // Components are explicit BASIC operations. Opening or previewing a form
    // never starts a request, device, model, or playback session.
    function componentState(c) {
        const n = 'wb' + c.name;
        const lines = ['Dim ' + n + 'Handle As Integer', 'Dim ' + n + 'Active As Integer', 'Dim ' + n + 'Text As String'];
        if (['Dialog','FileTransfer'].includes(c.kind)) {
            lines.push('GuiAdd ' + [quote(c.kind), quote(c.name), '""', 0, 0, 0, 0].join(', '));
            for (const [key,value] of Object.entries(c.props)) lines.push('GuiSet ' + [c.name,key,value].map(quote).join(', '));
        }
        if (c.kind === 'TextAI') lines.push('Dim ' + n + 'Reason As String');
        if (c.kind === 'Camera') lines.push('Dim ' + n + 'Frame As Integer');
        if (c.kind === 'Transcription') lines.push('Dim ' + n + 'Job As Job(Of Transcript)');
        if (c.kind === 'ImageDescription') lines.push('Dim ' + n + 'Job As Job(Of Scene)');
        return lines;
    }

    function componentHelpers(c, exists, controls, raise) {
        const name = c.name, n = 'wb' + name, p = c.props, out = [];
        const sub = (suffix, args, body) => out.push('Sub ' + name + '_' + suffix + '(' + args + ')', ...body.map(s => '    ' + s), 'End Sub');
        const fire = event => exists(name + '_' + event) ? [raise(name + '_' + event)] : [];
        const q = key => quote(p[key] || '');
        const target = controls.find(other => other.name.toLowerCase() === String(p.Target || '').toLowerCase());
        const active = n + 'Active', handle = n + 'Handle';
        let poll = [], stop = [];
        switch (c.kind) {
        case 'Dialog':
            sub('Show', 'Optional text As String = ' + q('Text'), [
                'GuiSet ' + quote(name) + ', "Text", text',
                'GuiSet ' + quote(name) + ', "Action", "Show"'
            ]);
            out.push('Function ' + name + '_Value() As String', '    Return GuiGet(' + quote(name) + ', "Result")', 'End Function'); break;
        case 'FileTransfer':
            sub('Import', '', ['GuiSet ' + quote(name) + ', "Action", "Import"']);
            sub('Export', 'value As String', ['GuiSet ' + quote(name) + ', "Text", value', 'GuiSet ' + quote(name) + ', "Action", "Export"']);
            poll = [n + 'Text = GuiGet(' + quote(name) + ', "Result")'];
            out.push('Function ' + name + '_Value() As String', '    Return ' + n + 'Text', 'End Function'); break;
        case 'Document':
            sub('Create', 'value As String', [
                'If Not HostCan(' + quote(String(p.Format || 'PDF').toLowerCase()) + ') Then', ...fire('Error'), 'Exit Sub', 'End If',
                handle + ' = ' + ({ PDF:'PdfCreate', DOCX:'DocxCreate', XLSX:'XlsxCreate' }[p.Format] || 'PdfCreate') + '(' + q('Path') + ', value)',
                active + ' = 1'
            ]);
            poll = ['If ' + active + ' = 1 Then', 'If HostState(' + handle + ') = "done" Then',
                'HostClose ' + handle, active + ' = 0', ...fire('Created'),
                'ElseIf HostState(' + handle + ') = "error" Then', 'HostClose ' + handle, active + ' = 0', ...fire('Error'), 'End If', 'End If'];
            stop = ['If ' + active + ' = 1 Then HostClose ' + handle, active + ' = 0']; break;
        case 'DataSource': {
            sub('Reload', '', p.Mode === 'Database' ? [
                'If Not HostCan("database.named_queries") Then', ...fire('Error'), 'Exit Sub', 'End If',
                handle + ' = DbQuery(' + q('Database') + ', ' + q('Table') + ', "{}")',
                active + ' = 1', name + '_Poll'
            ] : [name + '_Apply ' + q('Source')]);
            sub('Apply', 'wbData As String', [
                'Dim wbRows As String', 'Dim wbGrid As String', 'Dim wbI As Integer', 'Dim wbJ As Integer',
                'Dim wbPath As String', 'Dim wbKey As String', 'Dim wbValue As String', 'Dim wbNumber As String',
                'If Not JsonValid(wbData) Or JsonType(wbData, "") <> "array" Then', ...fire('Error'), 'Exit Sub', 'End If',
                'wbRows = ""', 'wbGrid = "Sample,Value"',
                'For wbI = 0 To JsonCount(wbData, "") - 1', 'wbPath = "/" + Trim(Str(wbI))',
                'If wbI > 0 Then wbRows = wbRows + "|"',
                'If JsonType(wbData, wbPath) = "object" Then',
                'wbNumber = ""',
                'For wbJ = 0 To JsonCount(wbData, wbPath) - 1',
                'wbKey = JsonKey(wbData, wbPath, wbJ)',
                'wbValue = JsonGet(wbData, wbPath + "/" + wbKey)',
                'If wbNumber = "" And JsonType(wbData, wbPath + "/" + wbKey) = "number" Then wbNumber = wbValue',
                'Next wbJ', 'wbRows = wbRows + wbNumber',
                'wbGrid = wbGrid + "|" + Trim(Str(wbI + 1)) + "," + wbNumber', 'Else',
                'wbValue = JsonGet(wbData, wbPath)', 'wbRows = wbRows + wbValue',
                'wbGrid = wbGrid + "|" + Trim(Str(wbI + 1)) + "," + Replace(Replace(wbValue, "|", " "), ",", " ")',
                'End If', 'Next wbI',
                ...(target ? ['GuiSet ' + quote(target.name) + ', ' + quote(target.kind === 'Chart' ? 'Series' : 'Items') + ', wbRows'] : []),
                ...(p.GridTarget && F.identifier.test(p.GridTarget) ? ['GuiSet ' + quote(p.GridTarget) + ', "Items", wbGrid'] : []),
                n + 'Text = wbData', ...fire('Loaded')
            ]);
            poll = ['If ' + active + ' = 1 Then', 'If HostState(' + handle + ') = "done" Then',
                n + 'Text = HostResult(' + handle + ')', 'HostClose ' + handle, active + ' = 0',
                name + '_Apply ' + n + 'Text',
                'ElseIf HostState(' + handle + ') = "error" Then', 'HostClose ' + handle, active + ' = 0', ...fire('Error'), 'End If', 'End If'];
            out.push('Function ' + name + '_Value() As String', '    Return ' + n + 'Text', 'End Function'); break;
        }
        case 'Settings':
            sub('Load', '', ['Dim wbValue As String', 'wbValue = LoadData(' + q('Key') + ')',
                'If wbValue = "" Then wbValue = ' + q('Default'), n + 'Text = wbValue', ...fire('Loaded')]);
            sub('Save', 'value As String', ['SaveData ' + q('Key') + ', value', ...fire('Saved')]);
            out.push('Function ' + name + '_Value() As String', '    Return ' + n + 'Text', 'End Function'); break;
        case 'HttpClient':
            sub('Start', 'Optional body As String = ""', [name + '_Stop',
                handle + ' = HttpRequest(' + q('Method') + ', ' + q('Url') + ', "{}", body, ' + (Number(p.Timeout) || 10000) + ')', active + ' = 1']);
            poll = ['If ' + active + ' = 1 Then', 'If NetState(' + handle + ') = "done" Then',
                n + 'Text = HttpBody(' + handle + ')',
                'NetClose ' + handle, active + ' = 0', ...fire('Response'),
                'ElseIf NetState(' + handle + ') = "error" Or NetState(' + handle + ') = "offline" Then',
                'NetClose ' + handle, active + ' = 0', ...fire('Error'), 'End If', 'End If'];
            sub('Cancel', '', ['If ' + active + ' = 1 Then', 'NetClose ' + handle, active + ' = 0', ...fire('Cancelled'), 'End If']);
            stop = ['If ' + active + ' = 1 Then NetClose ' + handle, active + ' = 0'];
            out.push('Function ' + name + '_Body() As String', '    Return ' + n + 'Text', 'End Function'); break;
        case 'WebSocket':
            sub('Open', '', [name + '_Stop', handle + ' = SocketOpen(' + q('Url') + ')', active + ' = 1']);
            sub('Send', 'message As String', ['Dim ignored As Integer', 'If ' + active + ' > 0 Then ignored = SocketSend(' + handle + ', message)']);
            poll = ['If ' + active + ' = 1 Then', 'If NetState(' + handle + ') = "open" Then',
                'If ' + active + ' = 1 Then', active + ' = 2', ...fire('Opened'), 'End If',
                'While SocketAvailable(' + handle + ') > 0', n + 'Text = SocketReceive(' + handle + ')', ...fire('Message'), 'Wend',
                'ElseIf NetState(' + handle + ') = "closed" Or NetState(' + handle + ') = "error" Or NetState(' + handle + ') = "offline" Then',
                'NetClose ' + handle, active + ' = 0', ...fire('Closed'), 'End If', 'End If'];
            stop = ['If ' + active + ' > 0 Then NetClose ' + handle, active + ' = 0'];
            poll = poll.map(line => line === 'If ' + active + ' = 1 Then' ? 'If ' + active + ' > 0 Then' : line);
            poll = poll.map((line, i) => line === 'If ' + active + ' > 0 Then' && i === 2 ? 'If ' + active + ' = 1 Then' : line);
            out.push('Function ' + name + '_Message() As String', '    Return ' + n + 'Text', 'End Function'); break;
        case 'AudioPlayer':
            sub('Start', '', [name + '_Stop', handle + ' = LoadSound(' + q('Path') + ')',
                'If ' + handle + ' = 0 Then', ...fire('Error'), 'Exit Sub', 'End If',
                'PlaySound ' + handle + ', ' + Math.max(0, Math.min(100, Number(p.Volume) || 0))/100, active + ' = 1', ...fire('Started')]);
            poll = ['If ' + active + ' = 1 And Not SoundPlaying(' + handle + ') Then', 'FreeSound ' + handle, active + ' = 0', ...fire('Stopped'), 'End If'];
            stop = ['If ' + active + ' = 1 Then', 'StopSound ' + handle, 'FreeSound ' + handle, active + ' = 0', ...fire('Stopped'), 'End If']; break;
        case 'ImageSource':
            sub('Load', '', [name + '_Stop', handle + ' = LoadImage(' + q('Path') + ')',
                'If ' + handle + ' = 0 Then', ...fire('Error'), 'Exit Sub', 'End If', active + ' = 1',
                ...(p.Target && F.identifier.test(p.Target) ? ['GuiSet ' + quote(p.Target) + ', "Picture", Str(' + handle + ')'] : []), ...fire('Loaded')]);
            stop = ['If ' + active + ' = 1 Then FreeImage ' + handle, active + ' = 0']; break;
        case 'Speech':
            sub('Start', 'Optional text As String = ' + q('Text'), ['Narrate text, ' + q('Voice'), active + ' = 1']);
            poll = ['If ' + active + ' = 1 And Not Narrating() Then', active + ' = 0', ...fire('Finished'), 'End If'];
            stop = ['If ' + active + ' = 1 Then StopNarrating', active + ' = 0']; break;
        case 'Camera':
            sub('Start', '', [name + '_Stop', 'If CamRequest(640, 480) Then',
                n + 'Frame = CamFrame()', active + ' = 1', 'Else', ...fire('Error'), 'End If']);
            sub('Snapshot', '', ['If ' + active + ' = 2 And CamOn() Then ' + handle + ' = CamSnapshot()']);
            poll = ['If ' + active + ' > 0 Then', 'If Not CamOn() Then',
                active + ' = 0', ...fire('Error'), 'ElseIf CamFrame() > ' + n + 'Frame Then',
                n + 'Frame = CamFrame()', 'If ' + active + ' = 1 Then', active + ' = 2', ...fire('Ready'), 'End If',
                'If ' + active + ' > 0 Then',
                ...(p.Target && F.identifier.test(p.Target) ? ['GuiSet ' + quote(p.Target) + ', "Picture", Str(CamImage())'] : []),
                ...fire('Frame'), 'End If', 'End If', 'End If'];
            stop = ['CamOff', active + ' = 0', ...fire('Stopped')]; break;
        case 'Microphone':
            sub('Start', '', ['If MicRequest() Then', 'MicStart', active + ' = 1', ...fire('Ready'), 'Else', ...fire('Error'), 'End If']);
            sub('RecordStop', '', ['If ' + active + ' = 1 Then', handle + ' = MicStop()', 'MicOff', active + ' = 0', ...fire('Recorded'), 'End If']);
            stop = ['MicOff', active + ' = 0', ...fire('Stopped')]; break;
        case 'TextAI':
            sub('Load', '', ['If LlmBusy() Then', n + 'Reason = "Model session is busy"', ...fire('Error'), 'Exit Sub', 'End If',
                'If LlmReady() Then', ...fire('Ready'), 'Exit Sub', 'End If',
                'If LlmStartLoad(' + q('Model') + ') Then', active + ' = 1', 'Else',
                n + 'Reason = "Model could not be loaded"', ...fire('Error'), 'End If']);
            sub('Start', 'prompt As String', ['If LlmBusy() Then',
                n + 'Reason = "Model session is busy"', ...fire('Error'), 'Exit Sub', 'End If',
                'If Not LlmReady() Then', n + 'Reason = "Load the local model first"', ...fire('Error'), 'Exit Sub', 'End If',
                'If LlmStart(prompt, ' + Math.max(1, Number(p.Tokens) || 128) + ', ' + (Number(p.Temperature) || 0) + ') Then',
                active + ' = 2', 'Else', n + 'Reason = LlmError()', ...fire('Error'), 'End If']);
            poll = ['If ' + active + ' > 0 And Not LlmBusy() Then',
                'Dim wbPrevious As Integer', 'wbPrevious = ' + active, active + ' = 0',
                'If LlmError() <> "" Then', n + 'Reason = LlmError()', ...fire('Error'),
                'ElseIf wbPrevious = 1 Then', 'If LlmReady() Then', ...fire('Ready'),
                'Else', n + 'Reason = "Model unavailable"', ...fire('Error'), 'End If',
                'ElseIf wbPrevious = 2 Then', n + 'Text = LlmText()', ...fire('Completed'), 'End If', 'End If'];
            sub('Cancel', '', ['If ' + active + ' > 0 Then', 'LlmCancel', active + ' = 0', ...fire('Cancelled'), 'End If']);
            out.push('Function ' + name + '_Value() As String', '    Return ' + n + 'Text', 'End Function');
            out.push('Function ' + name + '_ErrorText() As String', '    Return ' + n + 'Reason', 'End Function');
            stop = ['LlmCancel', 'LlmUnload', active + ' = 0']; break;
        case 'Transcription':
        case 'ImageDescription': {
            const trans = c.kind === 'Transcription';
            if (trans) out.push('Function ' + name + '_Value() As String', '    Return ' + n + 'Text', 'End Function');
            else out.push('Function ' + name + '_Result() As Scene', '    Return ' + n + 'Job.Result', 'End Function');
            sub('Start', 'mediaHandle As Integer', ['If ' + active + ' = 1 Then Exit Sub',
                n + 'Job = ' + (trans ? 'StartTranscribe(mediaHandle, ' + q('Language') + ')' : 'StartDescribe(mediaHandle, "objects,text,scene", ' + q('Language') + ')'), active + ' = 1']);
            poll = ['If ' + active + ' = 1 Then', 'If ' + n + 'Job.Done Then',
                active + ' = 0',
                'If ' + n + 'Job.Success Then', ...(trans ? [n + 'Text = ' + n + 'Job.Result.Text'] : []),
                ...fire('Completed'), 'Else', ...fire('Error'), 'End If', 'End If', 'End If'];
            sub('Cancel', '', ['If ' + active + ' = 1 Then', n + 'Job.Cancel()', active + ' = 0', ...fire('Cancelled'), 'End If']);
            stop = ['If ' + active + ' = 1 Then ' + n + 'Job.Cancel()', active + ' = 0']; break;
        }
        default: break;
        }
        sub('Poll', '', poll);
        sub('Stop', '', stop);
        return out;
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
        form.props.Icon = 'globe';
        form.w = 544;
        form.h = 320;
        function add(kind, x, y, w, h, caption, props) {
            const n = controls.filter(c => c.kind === kind).length + 1;
            const c = make(kind, n, x, y);
            Object.assign(c, { w, h, caption }, { props: { ...c.props, ...props } });
            controls.push(c);
        }
        add('Canvas3D', 12, 12, 320, 256, '');
        add('Frame', 344, 12, 188, 192, 'Orbit', { Icon: 'sliders' });
        add('Label', 360, 40, 152, 20, 'Speed');
        add('Slider', 360, 64, 152, 24, '');
        add('CheckBox', 360, 104, 160, 24, 'Auto', { Value: '1', Icon: 'refresh' });
        add('CommandButton', 360, 144, 152, 36, 'Reset', { Icon: 'undo' });
        add('Label', 348, 220, 180, 20, 'Timer1');
        add('ProgressBar', 348, 248, 180, 20, '');
        add('StatusBar', 12, 280, 520, 28, 'WasBas   /   3D', { Icon: 'info' });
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
