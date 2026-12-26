' Step Grid / Click the luminous grid to compose a melody. Choose a pattern, change the tempo and enable sound.
Dim notes(127), pitch(7), beat As Integer

' <WasBas-Form 6f44705a>
GuiAdd "Form", "Form1", "Step Grid", 0, 0, 616, 346
GuiSet "Form1", "Theme", "GlossyBlack"
GuiSet "Form1", "Icon", "music"
GuiAdd "Label", "Label1", "STEP GRID    /    16 × 8", 18, 12, 322, 30
GuiSet "Label1", "Bold", "1"
GuiSet "Label1", "FontSize", "17"
GuiAdd "ComboBox", "Combo1", "", 402, 12, 194, 30
GuiSet "Combo1", "Items", "Night drive|Glass rain|Pulse"
GuiSet "Combo1", "Value", "0"
GuiAdd "Canvas2D", "Canvas1", "", 18, 54, 576, 176
GuiAdd "CheckBox", "Check1", "Play", 18, 240, 92, 28
GuiSet "Check1", "Value", "1"
GuiSet "Check1", "Icon", "play"
GuiAdd "CheckBox", "Check2", "Sound", 114, 240, 90, 28
GuiSet "Check2", "Value", "0"
GuiSet "Check2", "Icon", "volume"
GuiAdd "Label", "Label2", "120 BPM", 214, 240, 86, 28
GuiAdd "Slider", "Slider1", "", 300, 239, 166, 30
GuiSet "Slider1", "Min", "60"
GuiSet "Slider1", "Max", "180"
GuiSet "Slider1", "Value", "120"
GuiSet "Slider1", "Step", "1"
GuiAdd "CommandButton", "Command1", "Clear", 480, 238, 114, 32
GuiSet "Command1", "Icon", "delete"
GuiAdd "StatusBar", "Status1", "Click a cell to toggle a note. Enable Sound to listen.", 18, 284, 578, 38
GuiSet "Status1", "Icon", "info"
GuiAdd "Timer", "Timer1", "", 544, 190, 32, 32
GuiSet "Timer1", "Interval", "125"
Screen 576, 176
Form1_Load
Do
    Select Case GuiEvent()
        Case "Form1_Close"
            Exit Do
        Case "Combo1_Change"
            Combo1_Change
        Case "Canvas1_MouseDown"
            Canvas1_MouseDown
        Case "Slider1_Change"
            Slider1_Change
        Case "Command1_Click"
            Command1_Click
        Case "Timer1_Timer"
            Timer1_Timer
    End Select
    Canvas1_Paint
    Flip
Loop
' </WasBas-Form>

Sub Form1_Load()
    SynthPatch 1, "epiano"
    SynthEffect 1, "delay", 0.24, 268
    SynthEffect 1, "chorus", 0.2
    SynthPatch 2, "kick"
    SynthPatch 3, "hat"
    Dim row As Integer
    For row = 0 To 7
        pitch(row) = 55 + (7 - row) * 2
    Next row
    Combo1_Change
End Sub

Sub Command1_Click()
    Dim i As Integer
    For i = 0 To 127
        notes(i) = 0
    Next i
End Sub

Sub Combo1_Change()
    Dim i, pattern, row As Integer
    Command1_Click
    beat = 0
    pattern = CInt(Val(GuiGet("Combo1", "Value")))
    If pattern = 0 Then SynthPatch 1, "epiano"
    If pattern = 1 Then SynthPatch 1, "glass"
    If pattern = 2 Then SynthPatch 1, "pluck"
    For i = 0 To 15
        row = 2 + ((i * 3) Mod 5)
        If pattern = 1 Then row = (i * 5 + i \ 4) Mod 7
        If pattern = 2 Then row = 3 + CInt(Sin(i * 0.8) * 3)
        notes(row * 16 + i) = 1
        If i Mod 4 = 0 Then notes(112 + i) = 1
        If i Mod 4 = 2 Then notes(i) = 1
    Next i
End Sub

Sub Canvas1_MouseDown()
    Dim col, row, slot As Integer
    col = CInt(Int(Val(GuiGet("Canvas1", "MouseX")) / 36))
    row = CInt(Int(Val(GuiGet("Canvas1", "MouseY")) / 22))
    If col < 0 Or col > 15 Or row < 0 Or row > 7 Then Exit Sub
    slot = row * 16 + col
    notes(slot) = 1 - notes(slot)
End Sub

Sub Slider1_Change()
    Dim bpm As Integer
    bpm = CInt(Val(GuiGet("Slider1", "Value")))
    GuiSet "Timer1", "Interval", Str(CInt(15000 / bpm))
    GuiSet "Label2", "Caption", Str(bpm) & " BPM"
End Sub

Sub Timer1_Timer()
    Dim row As Integer
    If GuiGet("Check1", "Value") = "0" Then Exit Sub
    beat = (beat + 1) Mod 16
    If GuiGet("Check2", "Value") = "1" Then
        For row = 0 To 7
            If notes(row * 16 + beat) = 1 Then
                If row = 7 Then SynthNote 2, 35, 205, 0.88
                If row = 0 Then SynthNote 3, 86, 70, 0.38, 0.3
                If row > 0 And row < 7 Then SynthNote 1, pitch(row), 175, 0.61, (row - 3) / 7
            End If
        Next row
    End If
End Sub

Sub Canvas1_Paint()
    Dim col, row, x, y, shade, bright As Integer
    Cls RGB(10, 11, 17)
    For col = 0 To 15
        x = col * 36
        bright = 0
        If col = beat Then bright = 45
        For row = 0 To 7
            y = row * 22
            shade = RGB(28 + bright, 31 + bright, 43 + bright)
            If notes(row * 16 + col) = 1 Then
                shade = RGB(50 + row * 26, 235 - row * 20, 214 + row * 5)
                If col = beat Then shade = RGB(255, 246, 190)
            End If
            Rect x + 2, y + 2, 32, 18, shade
            If notes(row * 16 + col) = 1 Then
                Line x + 3, y + 3, x + 32, y + 3, RGB(213, 244, 255)
            End If
        Next row
        If col Mod 4 = 0 Then Line x, 0, x, 175, RGB(90, 94, 110)
    Next col
End Sub
