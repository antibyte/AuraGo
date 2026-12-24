// Complete starting programs for an empty design surface. word(key) supplies the localized texts, which only ever
// reach the source as captions, properties or quoted strings.
(function () {
    'use strict';
    const IDE = window.WasBasIDE;
    const quote = value => '"' + String(value).replace(/[\r\n]+/g, ' ').replace(/"/g, '""') + '"';
    const source = lines => '\n\n' + lines.join('\n') + '\n';
    const click = (name, body) => ['Sub ' + name + '_Click()', '    ' + body, 'End Sub', ''];

    // A form plus add(kind, name, x, y, w, h, caption, props). Names say what an element is for.
    function window_(caption, w, h, icon) {
        const S = IDE.formSource;
        const form = Object.assign(S.make('Form', 1, 0, 0), { caption, w, h });
        form.props.Icon = icon;
        const controls = [form];
        const add = (kind, name, x, y, width, height, text = '', props = {}) => {
            const c = S.make(kind, 1, x, y);
            Object.assign(c, { name, w: width, h: height, caption: text });
            Object.assign(c.props, props);
            controls.push(c);
        };
        return { controls, add };
    }
    const heading = { FontSize: '20', Bold: '1' };

    function login(word) {
        const { controls, add } = window_(word('tpl.login'), 360, 344, 'lock');
        add('Label', 'Heading', 24, 16, 312, 32, word('tpl.login'), heading);
        add('Label', 'UserLabel', 24, 64, 312, 24, word('tpl.user'), { Icon: 'user' });
        add('TextBox', 'UserBox', 24, 88, 312, 32, '', { TabIndex: '1' });
        add('Label', 'PasswordLabel', 24, 136, 312, 24, word('tpl.password'), { Icon: 'key' });
        add('TextBox', 'PasswordBox', 24, 160, 312, 32, '', { Password: '1', TabIndex: '2' });
        add('CheckBox', 'StaySignedIn', 24, 208, 312, 24, word('tpl.remember'), { TabIndex: '3' });
        add('CommandButton', 'CancelButton', 24, 248, 152, 32, word('tpl.cancel'), { TabIndex: '5', Icon: 'close' });
        add('CommandButton', 'SignInButton', 184, 248, 152, 32, word('tpl.signIn'), { TabIndex: '4', Icon: 'check' });
        add('Label', 'StatusText', 24, 288, 312, 40);
        return { controls, before: '', after: source([
            '\' Both fields are needed before anyone is welcomed.',
            'Sub SignInButton_Click()',
            '    Dim person As String',
            '    person = Trim(GuiGet("UserBox", "Text"))',
            '    If person = "" Or GuiGet("PasswordBox", "Text") = "" Then',
            '        GuiSet "StatusText", "Caption", ' + quote(word('tpl.missing')),
            '    Else',
            '        GuiSet "StatusText", "Caption", ' + quote(word('tpl.welcome') + ' ') + ' & person',
            '    End If',
            'End Sub',
            '',
            '\' Cancel empties the form again.',
            'Sub CancelButton_Click()',
            '    GuiSet "UserBox", "Text", ""',
            '    GuiSet "PasswordBox", "Text", ""',
            '    GuiSet "StaySignedIn", "Value", "0"',
            '    GuiSet "StatusText", "Caption", ""',
            'End Sub'
        ]) };
    }

    // Four columns of 64 x 48 keys, 8 px apart, below the display.
    const KEYS = [
        ['KeyClear', 'C', 'ClearAll'], ['KeySign', '±', 'ToggleSign'], ['KeyPercent', '%', 'Percent'], ['KeyDivide', '÷', 'SetOperation "/"'],
        ['Key7', '7', 'AddDigit "7"'], ['Key8', '8', 'AddDigit "8"'], ['Key9', '9', 'AddDigit "9"'], ['KeyTimes', '×', 'SetOperation "*"'],
        ['Key4', '4', 'AddDigit "4"'], ['Key5', '5', 'AddDigit "5"'], ['Key6', '6', 'AddDigit "6"'], ['KeyMinus', '−', 'SetOperation "-"'],
        ['Key1', '1', 'AddDigit "1"'], ['Key2', '2', 'AddDigit "2"'], ['Key3', '3', 'AddDigit "3"'], ['KeyPlus', '+', 'SetOperation "+"'],
        ['Key0', '0', 'AddDigit "0"'], ['KeyPoint', '.', 'AddPoint'], ['KeyBack', '⌫', 'DeleteDigit'], ['KeyEquals', '=', 'Calculate']
    ];

    function calc(word) {
        const { controls, add } = window_(word('tpl.calc'), 312, 368, 'calculator');
        add('TextBox', 'Display', 16, 16, 280, 48, '0', { ReadOnly: '1', Align: 'right', FontSize: '28', TabIndex: '-1' });
        KEYS.forEach(([name, caption], i) => add('CommandButton', name, 16 + i % 4 * 72, 80 + Math.floor(i / 4) * 56, 64, 48,
            caption, { FontSize: '18', TabIndex: String(i + 1) }));
        return { controls, before: [
            '\' The number on the left of the waiting operation, that operation, and whether',
            '\' the next digit starts a new number.',
            'Dim total As Double',
            'Dim pending As String',
            'Dim startNew As Integer',
            '', ''
        ].join('\n'), after: source([
            'Function Shown() As String',
            '    Return GuiGet("Display", "Text")',
            'End Function',
            '',
            'Sub ShowText(value As String)',
            '    GuiSet "Display", "Text", value',
            'End Sub',
            '',
            '\' Rounding hides the last binary digits, so 0.1 + 0.2 reads 0.3.',
            'Sub ShowNumber(value As Double)',
            '    If Abs(value) < 1000000 Then value = Int(value * 1000000000.0 + 0.5) / 1000000000.0',
            '    ShowText Trim(Str(value))',
            'End Sub',
            '',
            '\' The display shows a dash after a division by zero.',
            'Sub AddDigit(digit As String)',
            '    Dim number As String',
            '    number = Shown()',
            '    If startNew = 1 Or number = "0" Or number = "-" Then number = ""',
            '    startNew = 0',
            '    If Len(number) < 15 Then ShowText number & digit',
            'End Sub',
            '',
            'Sub AddPoint()',
            '    If startNew = 1 Or Shown() = "-" Then',
            '        ShowText "0."',
            '        startNew = 0',
            '    ElseIf InStr(Shown(), ".") = 0 Then',
            '        ShowText Shown() & "."',
            '    End If',
            'End Sub',
            '',
            'Sub DeleteDigit()',
            '    Dim number As String',
            '    number = Shown()',
            '    If startNew = 1 Or Len(number) < 2 Then number = "0" Else number = Left(number, Len(number) - 1)',
            '    If number = "-" Then number = "0"',
            '    ShowText number',
            'End Sub',
            '',
            'Sub ToggleSign()',
            '    If Left(Shown(), 1) = "-" Then',
            '        If Len(Shown()) > 1 Then ShowText Mid(Shown(), 2)',
            '    ElseIf Shown() <> "0" Then',
            '        ShowText "-" & Shown()',
            '    End If',
            'End Sub',
            '',
            '\' After + or -, percent means percent of the number on the left.',
            'Sub Percent()',
            '    If Shown() = "-" Then Exit Sub',
            '    Dim part As Double',
            '    part = Val(Shown()) / 100',
            '    If pending = "+" Or pending = "-" Then part = total * part',
            '    ShowNumber part',
            '    startNew = 0',
            'End Sub',
            '',
            'Sub Calculate()',
            '    Dim number As Double',
            '    Dim result As Double',
            '    If pending = "" Or Shown() = "-" Then Exit Sub',
            '    number = Val(Shown())',
            '    Select Case pending',
            '        Case "+"',
            '            result = total + number',
            '        Case "-"',
            '            result = total - number',
            '        Case "*"',
            '            result = total * number',
            '        Case "/"',
            '            If number = 0 Then',
            '                ClearAll',
            '                ShowText "-"',
            '                Exit Sub',
            '            End If',
            '            result = total / number',
            '    End Select',
            '    pending = ""',
            '    startNew = 1',
            '    ShowNumber result',
            'End Sub',
            '',
            '\' A second operation first finishes the one before.',
            'Sub SetOperation(operation As String)',
            '    If startNew = 0 Then Calculate',
            '    If Shown() = "-" Then Exit Sub',
            '    total = Val(Shown())',
            '    pending = operation',
            '    startNew = 1',
            'End Sub',
            '',
            'Sub ClearAll()',
            '    total = 0',
            '    pending = ""',
            '    startNew = 0',
            '    ShowText "0"',
            'End Sub',
            '',
            ...KEYS.flatMap(([name, , body]) => click(name, body))
        ]) };
    }

    function settings(word) {
        const pages = word('tpl.pages');
        const { controls, add } = window_(word('tpl.settings'), 360, 368, 'settings');
        add('Label', 'Heading', 24, 16, 312, 32, word('tpl.settings'), heading);
        add('Label', 'NameLabel', 24, 64, 312, 24, word('tpl.name'), { Icon: 'user' });
        add('TextBox', 'NameBox', 24, 88, 312, 32, '', { TabIndex: '1' });
        add('Label', 'PageLabel', 24, 136, 312, 24, word('tpl.start'), { Icon: 'home' });
        add('ComboBox', 'StartPage', 24, 160, 312, 32, '', { Items: pages, TabIndex: '2' });
        add('Label', 'SizeLabel', 24, 208, 256, 24, word('tpl.size'), { Icon: 'sliders' });
        add('Label', 'SizeValue', 288, 208, 48, 24, '14', { Align: 'right' });
        add('Slider', 'SizeSlider', 24, 232, 312, 24, '', { Min: '10', Max: '32', Value: '14', TabIndex: '3' });
        add('CheckBox', 'Sounds', 24, 272, 312, 24, word('tpl.sounds'), { Value: '1', TabIndex: '4' });
        add('Label', 'StatusText', 24, 312, 152, 40);
        add('CommandButton', 'SaveButton', 184, 320, 152, 32, word('tpl.save'), { TabIndex: '5', Icon: 'save' });
        return { controls, before: '', after: source([
            '\' Puts a stored value back. Nothing stored keeps what the designer set.',
            'Sub ApplyStored(element As String, prop As String, storeKey As String)',
            '    Dim stored As String',
            '    stored = LoadData(storeKey)',
            '    If stored <> "" Then GuiSet element, prop, stored',
            'End Sub',
            '',
            'Sub Form1_Load()',
            '    ApplyStored "NameBox", "Text", "settings-name"',
            '    ApplyStored "StartPage", "Value", "settings-page"',
            '    ApplyStored "SizeSlider", "Value", "settings-size"',
            '    ApplyStored "Sounds", "Value", "settings-sounds"',
            '    SizeSlider_Change',
            'End Sub',
            '',
            'Sub SizeSlider_Change()',
            '    GuiSet "SizeValue", "Caption", GuiGet("SizeSlider", "Value")',
            'End Sub',
            '',
            'Sub SaveButton_Click()',
            '    SaveData "settings-name", GuiGet("NameBox", "Text")',
            '    SaveData "settings-page", GuiGet("StartPage", "Value")',
            '    SaveData "settings-size", GuiGet("SizeSlider", "Value")',
            '    SaveData "settings-sounds", GuiGet("Sounds", "Value")',
            '    GuiSet "StatusText", "Caption", ' + quote(word('tpl.saved')),
            'End Sub'
        ]) };
    }

    const builders = { login, calc, settings, orbit: () => IDE.formSource.parse(IDE.formSource.template(true)) };

    IDE.designerTemplate = function (id, word, theme) {
        if (!Object.hasOwn(builders, id)) return null;
        const model = builders[id](word);
        if (theme && theme !== 'VB6') model.controls[0].props.Theme = theme;
        return model;
    };
})();
