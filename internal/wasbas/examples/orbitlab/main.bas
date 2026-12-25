' Orbit Lab / Choreograph 96 lit 3D blocks. Switch between a solar crown, a double helix and a gravity well, then tilt the camera.
Dim cam, sunlight, fillLight, blocks(95) As Integer
Dim phase As Double

' <WasBas-Form 43fe32d8>
GuiAdd "Form", "Form1", "Orbit Lab", 0, 0, 616, 346
GuiSet "Form1", "Theme", "Futuristic"
GuiSet "Form1", "Icon", "globe"
GuiAdd "Label", "Label1", "ORBIT   /   KINETIC SCULPTURE", 18, 10, 354, 30
GuiSet "Label1", "Bold", "1"
GuiSet "Label1", "FontSize", "16"
GuiAdd "Canvas3D", "Scene1", "", 18, 48, 368, 242
GuiAdd "Frame", "Frame1", "Geometry", 402, 40, 196, 250
GuiSet "Frame1", "Icon", "sliders"
GuiAdd "ComboBox", "Combo1", "", 416, 66, 168, 32
GuiSet "Combo1", "Items", "Solar crown|Double helix|Gravity well"
GuiSet "Combo1", "Value", "0"
GuiAdd "Label", "Label2", "Rotation", 416, 108, 168, 20
GuiAdd "Slider", "Slider1", "", 416, 131, 168, 24
GuiSet "Slider1", "Min", "0"
GuiSet "Slider1", "Max", "100"
GuiSet "Slider1", "Value", "40"
GuiSet "Slider1", "Step", "1"
GuiAdd "Label", "Label3", "Tilt", 416, 162, 168, 20
GuiAdd "Slider", "Slider2", "", 416, 185, 168, 24
GuiSet "Slider2", "Min", "0"
GuiSet "Slider2", "Max", "100"
GuiSet "Slider2", "Value", "45"
GuiSet "Slider2", "Step", "1"
GuiAdd "CheckBox", "Check1", "Auto orbit", 416, 214, 164, 26
GuiSet "Check1", "Value", "1"
GuiSet "Check1", "Icon", "refresh"
GuiAdd "CommandButton", "Command1", "Reset", 416, 246, 168, 32
GuiSet "Command1", "Icon", "undo"
GuiAdd "StatusBar", "Status1", "REALTIME    /    96 OBJECTS    /    3D", 18, 300, 580, 30
GuiSet "Status1", "Icon", "info"
Screen 368, 242
Form1_Load
Do
    Select Case GuiEvent()
        Case "Form1_Close"
            Exit Do
        Case "Command1_Click"
            Command1_Click
    End Select
    Scene1_Paint
    Flip
Loop
' </WasBas-Form>

Sub Form1_Load()
    Dim i As Integer
    cam = CreateCamera(42)
    WorldClearColor RGB(5, 13, 30)
    sunlight = CreateLight("directional", RGB(255, 242, 240), 3)
    fillLight = CreateLight("ambient", RGB(142, 172, 255), 1.5)
    RotateEntity sunlight, 50, 25, 0
    For i = 0 To 95
        blocks(i) = CreateCube()
        If i Mod 2 = 0 Then
            EntityColor blocks(i), RGB(12, 208, 244)
        Else
            EntityColor blocks(i), RGB(255, 113, 56)
        End If
    Next i
End Sub

Sub Command1_Click()
    phase = 0
    GuiSet "Slider1", "Value", "40"
    GuiSet "Slider2", "Value", "45"
    GuiSet "Check1", "Value", "1"
End Sub

Sub Scene1_Paint()
    Dim i, obj, shape As Integer
    Dim a, radius, elevation, twist, phi, high, polarity As Double
    If GuiGet("Check1", "Value") = "1" Then
        phase = phase + Val(GuiGet("Slider1", "Value")) * 0.00055
    End If
    shape = CInt(Val(GuiGet("Combo1", "Value")))
    phi = Val(GuiGet("Slider2", "Value")) * 0.015
    PositionEntity cam, 0, Sin(phi) * 9, Cos(phi) * 9
    LookAt cam, 0, 0, 0
    For i = 0 To 95
        obj = blocks(i)
        a = i * 6.283185 / 96 + phase
        twist = a * 5 + phase * 2
        polarity = 1 - 2 * (i Mod 2)
        radius = 2.35 + Cos(twist) * 0.44
        elevation = Sin(twist) * 0.65
        high = 1.3 + Cos(twist) * 0.7
        If shape = 1 Then
            a = a * 2 + (i Mod 2) * 3.141593
            radius = 1.45
            elevation = (i - 47.5) * 0.05
            high = 0.66
        ElseIf shape = 2 Then
            radius = 0.4 + i * 0.029
            a = a * 5 + phase
            elevation = 1.3 - radius * 0.72 + Sin(twist) * 0.3
            high = 0.24 + i * 0.006
        End If
        PositionEntity obj, Cos(a) * radius, elevation, Sin(a) * radius
        ScaleEntity obj, 0.12, high, 0.23
        RotateEntity obj, 32 * Sin(twist) * polarity, -a * 57.2958, 24 * Cos(twist)
    Next i
    RenderWorld cam
End Sub
