// Rebuild the editable designer projects used for Phase 3 acceptance.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ctx = vm.createContext({ WasBasIDE:{} });
ctx.window = ctx;
for (const file of ['ui/js/wasbas/runtime/gui.js', 'ui/js/desktop/apps/wasbas/wasbas-form-source.js']) {
    vm.runInContext(readFileSync(path.join(root, file), 'utf8'), ctx, { filename:file });
}
const S = ctx.WasBasIDE.formSource;
function project(title, icon) {
    const model = S.parse('');
    model.controls[0].caption = title;
    model.controls[0].props.Icon = icon;
    model.controls[0].w = 640;
    model.controls[0].h = 400;
    return model;
}
function add(model, kind, n, x, y, w, h, caption, props = {}) {
    const c = S.make(kind, n, x, y);
    if (w) c.w = w;
    if (h) c.h = h;
    if (caption != null) c.caption = caption;
    Object.assign(c.props, props);
    model.controls.push(c);
    return c;
}
function handler(model, name, body) {
    model.after += '\nSub ' + name + '()\n' + body.map(line => '    ' + line).join('\n') + '\nEnd Sub\n';
}
function save(name, model) {
    const dir = path.join(root, 'internal/wasbas/testdata/projects', name);
    mkdirSync(path.join(dir, 'src'), { recursive:true });
    writeFileSync(path.join(dir, 'wasbas.json'), '{\n  "entry": "src/main.bas"\n}\n');
    writeFileSync(path.join(dir, 'src/main.bas'), S.generate(model));
}

const measurements = project('Messwerte', 'chart');
add(measurements, 'Chart', 1, 16, 16, 360, 208, '');
add(measurements, 'DataGrid', 1, 392, 16, 232, 208, '', { Items:'Sample,Value|1,20|2,45|3,30|4,65' });
add(measurements, 'CommandButton', 1, 16, 248, 152, 32, 'Reload', { Icon:'refresh' });
add(measurements, 'CommandButton', 2, 184, 248, 192, 32, 'Line / Bar', { Icon:'chart' });
add(measurements, 'Label', 1, 16, 300, 600, 32, 'Ready');
add(measurements, 'DataSource', 1, 0, 0, 0, 0, null, { Target:'Chart1', GridTarget:'Grid1' });
add(measurements, 'Settings', 1, 0, 0, 0, 0, null, { Default:'Line' });
handler(measurements, 'Form1_Load', ['Settings1_Load', 'Data1_Reload']);
handler(measurements, 'Command1_Click', ['Data1_Reload']);
handler(measurements, 'Command2_Click', [
    'Dim mode As String', 'mode = Settings1_Value()',
    'If mode = "Line" Then', '    mode = "Bar"', 'Else', '    mode = "Line"', 'End If',
    'GuiSet "Chart1", "ChartType", mode', 'Settings1_Save mode'
]);
handler(measurements, 'Settings1_Loaded', ['GuiSet "Chart1", "ChartType", Settings1_Value()']);
handler(measurements, 'Data1_Loaded', [
    'Dim latest As Double', 'Dim formatted As String', 'Dim interpolated As String',
    'latest = Val(JsonGet(Data1_Value(), "/" + Trim(Str(JsonCount(Data1_Value(), "") - 1))))',
    'formatted = Format(latest, "F2")',
    'interpolated = $"{latest:F2}"',
    'If formatted <> interpolated Then GuiSet "Label1", "Caption", "Formatting mismatch" : Exit Sub',
    'GuiSet "Label1", "Caption", "Latest: " + interpolated'
]);
handler(measurements, 'Data1_Error', ['GuiSet "Label1", "Caption", "Invalid data"']);
save('measurements', measurements);

const media = project('Mediennotiz', 'edit');
media.controls[0].h = 552;
media.before = 'Dim workStage As Integer, lastAction As Integer, photo As Integer, audio As Integer\n' +
    'Dim description As String, transcriptText As String, noteText As String\n';
add(media, 'PictureBox', 1, 16, 16, 208, 144, '', { Icon:'image' });
add(media, 'CommandButton', 1, 240, 16, 176, 32, 'Camera and describe', { Icon:'camera' });
add(media, 'CommandButton', 2, 424, 16, 192, 32, 'Describe image file', { Icon:'image' });
add(media, 'TextBox', 1, 240, 52, 376, 28, 'assets/photo-1.jpg');
add(media, 'CommandButton', 3, 240, 88, 176, 32, 'Record', { Icon:'play' });
add(media, 'CommandButton', 4, 424, 88, 192, 32, 'Stop and transcribe', { Icon:'stop' });
add(media, 'CommandButton', 5, 240, 124, 176, 32, 'Transcribe audio file', { Icon:'music' });
add(media, 'TextBox', 2, 424, 124, 192, 28, 'assets/clip-de.wav');
add(media, 'CommandButton', 6, 240, 164, 176, 32, 'Load text model', { Icon:'open' });
add(media, 'CommandButton', 7, 424, 164, 192, 32, 'Generate note', { Icon:'edit' });
add(media, 'CommandButton', 8, 240, 204, 176, 32, 'Cancel', { Icon:'close' });
add(media, 'CommandButton', 9, 424, 204, 192, 32, 'Retry last action', { Icon:'refresh' });
add(media, 'TextArea', 1, 16, 252, 600, 212, '');
add(media, 'Label', 1, 16, 472, 600, 28, 'Choose an action');
add(media, 'ProgressBar', 1, 16, 508, 600, 24, '', { Value:'0' });
add(media, 'Timer', 1, 0, 0, 32, 32, '', { Interval:'100' });
add(media, 'Camera', 1, 0, 0, 0, 0, null, { Target:'Picture1' });
add(media, 'Microphone', 1, 0, 0, 0, 0);
add(media, 'ImageDescription', 1, 0, 0, 0, 0);
add(media, 'Transcription', 1, 0, 0, 0, 0);
add(media, 'TextAI', 1, 0, 0, 0, 0);
const idle = ['If workStage <> 0 Then', '    SetStatus "Busy. Cancel the current operation first."', '    Exit Sub', 'End If'];
handler(media, 'Command1_Click', [...idle, 'lastAction = 1', 'workStage = 1', 'SetStatus "Waiting for camera frame"', 'Camera1_Start']);
handler(media, 'Camera1_Ready', ['If workStage <> 1 Then Exit Sub', 'Camera1_Snapshot', 'photo = wbCamera1Handle',
    'Camera1_Stop', 'If photo = 0 Then', '    FailWork "Camera snapshot unavailable"', '    Exit Sub', 'End If',
    'workStage = 2', 'SetStatus "Describing image"', 'Describe1_Start photo']);
handler(media, 'Command2_Click', [...idle, 'lastAction = 2', 'SetStatus "Loading image file"',
    'photo = LoadImage(GuiGet("Text1", "Caption"))', 'If photo = 0 Then', '    FailWork "Image file unavailable"', '    Exit Sub', 'End If',
    'GuiSet "Picture1", "Picture", Str(photo)', 'workStage = 2', 'SetStatus "Describing image"', 'Describe1_Start photo']);
handler(media, 'Command3_Click', [...idle, 'lastAction = 3', 'workStage = 3', 'SetStatus "Requesting microphone"', 'Mic1_Start']);
handler(media, 'Mic1_Ready', ['If workStage = 3 Then SetStatus "Recording. Press Stop to transcribe."']);
handler(media, 'Command4_Click', ['If workStage = 3 Then Mic1_RecordStop']);
handler(media, 'Mic1_Recorded', ['If workStage <> 3 Then Exit Sub', 'audio = wbMic1Handle',
    'If audio = 0 Then', '    FailWork "Recording unavailable"', '    Exit Sub', 'End If',
    'workStage = 4', 'SetStatus "Transcribing audio"', 'Transcribe1_Start audio']);
handler(media, 'Command5_Click', [...idle, 'lastAction = 5', 'SetStatus "Loading audio file"',
    'audio = LoadSound(GuiGet("Text2", "Caption"))', 'If audio = 0 Then', '    FailWork "Audio file unavailable"', '    Exit Sub', 'End If',
    'workStage = 4', 'SetStatus "Transcribing audio"', 'Transcribe1_Start audio']);
handler(media, 'Describe1_Completed', ['If workStage <> 2 Then Exit Sub', 'Dim result As Scene', 'result = Describe1_Result()',
    'description = result.Style + " " + result.Background',
    'If result.Objects.Count > 0 Then description = description + " " + result.Objects(0).Name',
    'ReleaseMedia', 'workStage = 0', 'ShowDraft', 'SetStatus "Image described"']);
handler(media, 'Transcribe1_Completed', ['If workStage <> 4 Then Exit Sub', 'transcriptText = Transcribe1_Value()',
    'ReleaseMedia', 'workStage = 0', 'ShowDraft', 'SetStatus "Audio transcribed"']);
handler(media, 'Command6_Click', [...idle, 'lastAction = 6', 'workStage = 5', 'SetStatus "Loading text model"', 'TextAI1_Load']);
handler(media, 'TextAI1_Ready', ['If workStage <> 5 Then Exit Sub', 'workStage = 0', 'SetStatus "Text model ready"']);
handler(media, 'Command7_Click', [...idle, 'If description = "" Or transcriptText = "" Then',
    '    SetStatus "Describe an image and transcribe audio first."', '    Exit Sub', 'End If',
    'lastAction = 7', 'workStage = 6', 'SetStatus "Generating note"',
    'TextAI1_Start "Write a concise German note combining the image description and audio transcript. Image: " + description + " Transcript: " + transcriptText']);
handler(media, 'TextAI1_Completed', ['If workStage <> 6 Then Exit Sub', 'noteText = TextAI1_Value()',
    'workStage = 0', 'ShowDraft', 'SetStatus "Note ready"']);
handler(media, 'Command8_Click', ['CancelWork', 'SetStatus "Cancelled. Retry is available."']);
handler(media, 'Command9_Click', ['If workStage <> 0 Then', '    SetStatus "Busy. Cancel the current operation first."', '    Exit Sub', 'End If',
    'Select Case lastAction', '    Case 1: Command1_Click', '    Case 2: Command2_Click', '    Case 3: Command3_Click',
    '    Case 5: Command5_Click', '    Case 6: Command6_Click', '    Case 7: Command7_Click', 'End Select']);
handler(media, 'Timer1_Timer', ['Dim progress As Double', 'progress = 0',
    'If workStage = 2 Or workStage = 4 Then progress = AiProgress()',
    'If workStage = 5 Then progress = LlmProgress()',
    'GuiSet "Progress1", "Value", Trim(Str(CInt(progress * 100)))']);
handler(media, 'Form1_Close', ['CancelWork', 'TextAI1_Stop']);
handler(media, 'Camera1_Error', ['FailWork "Camera unavailable or permission denied"']);
handler(media, 'Mic1_Error', ['FailWork "Microphone unavailable or permission denied"']);
handler(media, 'Describe1_Error', ['FailWork "Image description unavailable"']);
handler(media, 'Transcribe1_Error', ['FailWork "Transcription unavailable"']);
handler(media, 'TextAI1_Error', ['FailWork TextAI1_ErrorText()']);
media.after += [
    '', 'Sub SetStatus(message As String)', '    GuiSet "Label1", "Caption", message', 'End Sub',
    '', 'Sub ShowDraft()', '    GuiSet "Memo1", "Caption", "Image: " + description + Chr(10) + "Transcript: " + transcriptText + Chr(10) + "Note: " + noteText', 'End Sub',
    '', 'Sub ReleaseMedia()', '    If photo <> 0 Then FreeImage photo', '    If audio <> 0 Then FreeSound audio',
    '    photo = 0', '    audio = 0', 'End Sub',
    '', 'Sub FailWork(message As String)', '    workStage = 0', '    ReleaseMedia', '    SetStatus message', 'End Sub',
    '', 'Sub CancelWork()', '    Select Case workStage', '        Case 1: Camera1_Stop',
    '        Case 2: Describe1_Cancel', '        Case 3: Mic1_Stop',
    '        Case 4: Transcribe1_Cancel', '        Case 5, 6: TextAI1_Cancel', '    End Select',
    '    workStage = 0', '    ReleaseMedia', 'End Sub', ''
].join('\n');
save('medianote', media);
const mediaAssets = path.join(root, 'internal/wasbas/testdata/projects/medianote/assets');
mkdirSync(mediaAssets, { recursive:true });
for (const [source, target] of [
    ['internal/wasbas/examples/lens/assets/photo-1.jpg', 'photo-1.jpg'],
    ['internal/wasbas/examples/subtitles/assets/clip-de.wav', 'clip-de.wav']
]) copyFileSync(path.join(root, source), path.join(mediaAssets, target));
