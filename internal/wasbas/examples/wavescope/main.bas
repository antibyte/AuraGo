' WaveScope / Layer 31 waves, freeze the curves and switch live between all form themes.
Dim phase As Double
Dim lastSpeed As Double = 34
Dim audible As Boolean
Dim scale() As Integer = {48, 55, 62, 63, 67, 70, 74, 79}

' <WasBas-Form a6e982a0>
Event wbEvent3_Change()
Event wbEvent10_Click()
GuiAdd "Form", "Form1", "WaveScope", 0, 0, 616, 346
GuiSet "Form1", "Theme", "Glass"
GuiSet "Form1", "Icon", "sliders"
GuiAdd "Label", "Label1", "Interference", 20, 13, 210, 28
GuiSet "Label1", "Bold", "1"
GuiSet "Label1", "FontSize", "17"
GuiAdd "Label", "Label2", "Theme", 328, 12, 60, 30
GuiSet "Label2", "Align", "right"
GuiAdd "ComboBox", "Combo1", "", 398, 12, 198, 30
GuiSet "Combo1", "Items", "VB6|AuraGo · Dark|AuraGo · Light|iOS|Futuristic|Glossy Black|Glass|Ubuntu|Amiga"
GuiSet "Combo1", "Value", "6"
GuiAdd "Canvas2D", "Canvas1", "", 20, 58, 358, 224
GuiAdd "Frame", "Frame1", "Signal", 398, 53, 198, 231
GuiSet "Frame1", "Icon", "volume"
GuiAdd "Label", "Label3", "Speed", 414, 74, 164, 22
GuiAdd "Slider", "Slider1", "", 414, 99, 164, 24
GuiSet "Slider1", "Min", "0"
GuiSet "Slider1", "Max", "100"
GuiSet "Slider1", "Value", "34"
GuiSet "Slider1", "Step", "1"
GuiAdd "CheckBox", "Check1", "Animation", 414, 136, 166, 24
GuiSet "Check1", "Value", "1"
GuiSet "Check1", "Icon", "play"
GuiAdd "CheckBox", "Check2", "Grid", 414, 168, 166, 24
GuiSet "Check2", "Value", "1"
GuiSet "Check2", "Icon", "grid"
GuiAdd "CommandButton", "Command1", "Reset", 414, 218, 166, 38
GuiSet "Command1", "Icon", "undo"
GuiAdd "Label", "Label4", "Amplitude", 20, 295, 75, 30
GuiAdd "ProgressBar", "Progress1", "", 104, 303, 165, 14
GuiSet "Progress1", "Value", "60"
GuiSet "Progress1", "Max", "100"
GuiAdd "StatusBar", "Status1", "", 287, 296, 309, 28
Screen 358, 224
AddHandler wbEvent3_Change, AddressOf wbDispatch3_Change
AddHandler wbEvent10_Click, AddressOf wbDispatch10_Click
Do
    Select Case GuiEvent()
        Case "Form1_Close"
            RemoveHandler wbEvent3_Change, AddressOf wbDispatch3_Change
            RemoveHandler wbEvent10_Click, AddressOf wbDispatch10_Click
            Exit Do
        Case "Combo1_Change"
            RaiseEvent wbEvent3_Change()
        Case "Command1_Click"
            RaiseEvent wbEvent10_Click()
    End Select
    Canvas1_Paint
    Flip
Loop
Sub wbDispatch3_Change()
    Combo1_Change
End Sub
Sub wbDispatch10_Click()
    Command1_Click
End Sub
' </WasBas-Form>

Sub Combo1_Change()
    Select Case GuiGet("Combo1", "Value")
        Case "0"
            GuiSet "Form1", "Theme", "VB6"
        Case "1"
            GuiSet "Form1", "Theme", "AuraGoDark"
        Case "2"
            GuiSet "Form1", "Theme", "AuraGoLight"
        Case "3"
            GuiSet "Form1", "Theme", "iOS"
        Case "4"
            GuiSet "Form1", "Theme", "Futuristic"
        Case "5"
            GuiSet "Form1", "Theme", "GlossyBlack"
        Case "6"
            GuiSet "Form1", "Theme", "Glass"
        Case "7"
            GuiSet "Form1", "Theme", "Ubuntu"
        Case "8"
            GuiSet "Form1", "Theme", "Amiga"
    End Select
End Sub

Sub Command1_Click()
    phase = 0
    lastSpeed = 34
    audible = False
    SynthStop
    GuiSet "Slider1", "Value", "34"
    GuiSet "Check1", "Value", "1"
    GuiSet "Check2", "Value", "1"
End Sub

Sub Canvas1_Paint()
    Dim x, y, i, prevY, shade As Integer
    Dim a, v, power, u As Double
    Dim speed As Double = Val(GuiGet("Slider1", "Value"))
    Dim previous As Integer = CInt(Int(phase * 2))
    ' Start playing only after a gesture on the slider. Reset silences it.
    If speed <> lastSpeed Then
        If Not audible Then
            SynthPatch 1, "glass"
            SynthPatch 2, "pad"
            SynthEffect 1, "delay", 0.28, 235
            SynthEffect 2, "chorus", 0.35
            SynthEffect 0, "reverb", 0.31
        End If
        lastSpeed = speed
        audible = True
        SynthFilter 1, "lowpass", 550 + speed * 77, 1.2
    End If
    If GuiGet("Check1", "Value") = "1" Then
        phase = phase + speed * 0.001
        Dim pulse As Integer = CInt(Int(phase * 2))
        If audible AndAlso pulse <> previous Then
            SynthNote 1, scale(pulse Mod 8), 185, 0.3, Sin(phase)
            If pulse Mod 4 = 0 Then SynthNote 2, 43 + (pulse Mod 8), 980, 0.24, -Sin(phase)
        End If
    End If
    Cls RGB(8, 17, 38)
    For y = 0 To 223
        Line 0, y, 357, y, RGB(8, CInt(17 + 10 * Sin(y * 0.014)), CInt(38 + 22 * Sin(y * 0.014)))
    Next y
    If GuiGet("Check2", "Value") = "1" Then
        For x = 19 To 340 Step 20
            Line x, 12, x, 211, RGB(19, 44, 71)
        Next x
        For y = 12 To 212 Step 20
            Line 10, y, 347, y, RGB(19, 44, 71)
        Next y
        Line 10, 112, 347, 112, RGB(50, 78, 105)
    End If
    power = 0.78 + 0.21 * Cos(phase * 0.84)
    For i = 0 To 30
        a = i / 30
        shade = RGB(CInt(64 + 173 * a), CInt(226 - 102 * a), 248)
        For x = 0 To 357 Step 2
            u = x / 357
            v = Sin(3.14159 * u) * (Sin(u * 11 + phase + a * 2.4) * 70 + Cos(u * 17 - a * 2 - phase * 0.63) * 29)
            y = CInt(112 + power * v)
            If x > 0 Then Line x - 2, prevY, x, y, shade
            prevY = y
        Next x
    Next i
    GuiSet "Progress1", "Value", Str(Int(power * 100))
    If audible Then
        GuiSet "Status1", "Caption", "RESET TO MUTE   /   " & GuiGet("Form1", "Theme")
    Else
        GuiSet "Status1", "Caption", "MOVE SPEED FOR SOUND   /   " & GuiGet("Form1", "Theme")
    End If
End Sub
