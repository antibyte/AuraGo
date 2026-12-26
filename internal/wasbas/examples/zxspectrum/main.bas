' main.bas - ZX Spectrum 48K emulator: a Z80, the ULA video and the keyboard, booting the original ROM
' Shows: a complete CPU interpreted in WasmGC (about 7 000 instructions per 1/60 s frame), only changed
' 8x8 cells redrawn. Controls: type on the PC keyboard (SHIFT = CAPS SHIFT, CTRL = SYMBOL SHIFT), F1 types a program (5x speed while typing), F2 resets, F3 toggles turbo x10, 50 Hz paced, beeper sound, Kempston joystick (arrows + TAB).
Import Memory
Import Z80regs
Import Z80
Import Ula
Import Beeper
Import Keys
Import Rom48
Import Deck
Import ImageIO
Import Panel
Dim turbo As Integer, acc As Integer, tlast As Integer

' <WasBas-Form 8c57579b>
Event wbEvent4_Click()
Event wbEvent5_Click()
Event wbEvent8_Click()
Event wbEvent9_Click()
Event wbEvent12_Click()
Event wbEvent13_Click()
Event wbEvent14_Click()
Event wbEvent16_Click()
Event wbEvent17_Imported()
Event wbEvent17_Cancelled()
Event wbEvent17_Error()
GuiAdd "Form", "Form1", "ZX Spectrum 48K", 0, 0, 942, 584
GuiSet "Form1", "Theme", "Futuristic"
GuiSet "Form1", "Icon", "desktop"
GuiAdd "Canvas2D", "Display", "", 16, 16, 640, 480
GuiAdd "Label", "Heading", "ZX 48K   /   MEDIA", 676, 13, 246, 30
GuiSet "Heading", "Bold", "1"
GuiSet "Heading", "FontSize", "17"
GuiAdd "Label", "Formats", "TAP   TZX   DSK   TRD   SCL", 676, 45, 250, 22
GuiSet "Formats", "FontSize", "11"
GuiAdd "CommandButton", "Choose", "F7    Open image", 676, 79, 158, 34
GuiSet "Choose", "Icon", "open"
GuiAdd "CommandButton", "Eject", "Eject", 842, 79, 82, 34
GuiSet "Eject", "Icon", "remove"
GuiAdd "Label", "FileLabel", "No image selected", 676, 124, 248, 26
GuiSet "FileLabel", "Bold", "1"
GuiAdd "ListBox", "Programs", "", 676, 154, 248, 212
GuiSet "Programs", "Items", ""
GuiSet "Programs", "Value", "0"
GuiSet "Programs", "ToolTip", "Programs on disk or tape"
GuiAdd "CommandButton", "LoadOnly", "Load", 676, 378, 108, 34
GuiSet "LoadOnly", "Icon", "download"
GuiAdd "CommandButton", "Launch", "Load + Run", 792, 378, 132, 34
GuiSet "Launch", "Icon", "play"
GuiAdd "Label", "Note", "Load starts a fresh 48K session", 676, 424, 250, 24
GuiSet "Note", "FontSize", "12"
GuiAdd "Label", "KeysHint", "Arrows + Tab    /    Esc to exit", 676, 456, 250, 24
GuiSet "KeysHint", "FontSize", "12"
GuiAdd "CommandButton", "Demo", "F1   Demo", 16, 509, 208, 34
GuiSet "Demo", "Icon", "grid"
GuiAdd "CommandButton", "ResetBtn", "F2   Reset", 232, 509, 208, 34
GuiSet "ResetBtn", "Icon", "refresh"
GuiAdd "CommandButton", "Speed", "F3   Turbo", 448, 509, 208, 34
GuiSet "Speed", "Icon", "next"
GuiAdd "StatusBar", "MachineState", "ZX Spectrum 48K   /   Ready", 16, 547, 908, 28
GuiSet "MachineState", "Icon", "info"
GuiAdd "CommandButton", "ReturnKey", "Focus keyboard", 676, 509, 248, 34
GuiSet "ReturnKey", "Icon", "keyboard"
' @component {"kind":"FileTransfer","name":"Files1","props":{"Format":"Binary"}}
Dim wbFiles1Text As String
GuiAdd "FileTransfer", "Files1", "", 0, 0, 0, 0
GuiSet "Files1", "Format", "Binary"
Screen 640, 480
AddHandler wbEvent4_Click, AddressOf wbDispatch4_Click
AddHandler wbEvent5_Click, AddressOf wbDispatch5_Click
AddHandler wbEvent8_Click, AddressOf wbDispatch8_Click
AddHandler wbEvent9_Click, AddressOf wbDispatch9_Click
AddHandler wbEvent12_Click, AddressOf wbDispatch12_Click
AddHandler wbEvent13_Click, AddressOf wbDispatch13_Click
AddHandler wbEvent14_Click, AddressOf wbDispatch14_Click
AddHandler wbEvent16_Click, AddressOf wbDispatch16_Click
AddHandler wbEvent17_Imported, AddressOf wbDispatch17_Imported
AddHandler wbEvent17_Cancelled, AddressOf wbDispatch17_Cancelled
AddHandler wbEvent17_Error, AddressOf wbDispatch17_Error
Form1_Load
Do
    Files1_Poll
    Select Case GuiEvent()
        Case "Form1_Close"
            Files1_Stop
            RemoveHandler wbEvent4_Click, AddressOf wbDispatch4_Click
            RemoveHandler wbEvent5_Click, AddressOf wbDispatch5_Click
            RemoveHandler wbEvent8_Click, AddressOf wbDispatch8_Click
            RemoveHandler wbEvent9_Click, AddressOf wbDispatch9_Click
            RemoveHandler wbEvent12_Click, AddressOf wbDispatch12_Click
            RemoveHandler wbEvent13_Click, AddressOf wbDispatch13_Click
            RemoveHandler wbEvent14_Click, AddressOf wbDispatch14_Click
            RemoveHandler wbEvent16_Click, AddressOf wbDispatch16_Click
            RemoveHandler wbEvent17_Imported, AddressOf wbDispatch17_Imported
            RemoveHandler wbEvent17_Cancelled, AddressOf wbDispatch17_Cancelled
            RemoveHandler wbEvent17_Error, AddressOf wbDispatch17_Error
            Exit Do
        Case "Choose_Click"
            RaiseEvent wbEvent4_Click()
        Case "Eject_Click"
            RaiseEvent wbEvent5_Click()
        Case "LoadOnly_Click"
            RaiseEvent wbEvent8_Click()
        Case "Launch_Click"
            RaiseEvent wbEvent9_Click()
        Case "Demo_Click"
            RaiseEvent wbEvent12_Click()
        Case "ResetBtn_Click"
            RaiseEvent wbEvent13_Click()
        Case "Speed_Click"
            RaiseEvent wbEvent14_Click()
        Case "ReturnKey_Click"
            RaiseEvent wbEvent16_Click()
        Case "Files1_Imported"
            RaiseEvent wbEvent17_Imported()
        Case "Files1_Cancelled"
            RaiseEvent wbEvent17_Cancelled()
        Case "Files1_Error"
            RaiseEvent wbEvent17_Error()
    End Select
    Display_Paint
    Flip
Loop
Sub Files1_Import()
    GuiSet "Files1", "Action", "Import"
End Sub
Sub Files1_Export(value As String)
    GuiSet "Files1", "Text", value
    GuiSet "Files1", "Action", "Export"
End Sub
Function Files1_Value() As String
    Return wbFiles1Text
End Function
Sub Files1_Poll()
    wbFiles1Text = GuiGet("Files1", "Result")
End Sub
Sub Files1_Stop()
End Sub
Sub wbDispatch4_Click()
    Choose_Click
End Sub
Sub wbDispatch5_Click()
    Eject_Click
End Sub
Sub wbDispatch8_Click()
    LoadOnly_Click
End Sub
Sub wbDispatch9_Click()
    Launch_Click
End Sub
Sub wbDispatch12_Click()
    Demo_Click
End Sub
Sub wbDispatch13_Click()
    ResetBtn_Click
End Sub
Sub wbDispatch14_Click()
    Speed_Click
End Sub
Sub wbDispatch16_Click()
    ReturnKey_Click
End Sub
Sub wbDispatch17_Imported()
    Files1_Imported
End Sub
Sub wbDispatch17_Cancelled()
    Files1_Cancelled
End Sub
Sub wbDispatch17_Error()
    Files1_Error
End Sub
' </WasBas-Form>

Sub Form1_Load()
    Dim startup As Integer
    CpuTables
    UlaInit
    KeysInit
    LoadRom mem
    CpuReset
    KeysClear
    GuiSet "Files1", "Accept", ".tap,.tzx,.dsk,.trd,.scl"
    GuiSet "Files1", "Title", "ZX Spectrum   /   Tape or disk"
    MediaControls
    acc = 20
    tlast = Millisecs()
    ' Prime video and keyboard before the first form event, also in headless runs.
    For startup = 1 To 10
        Display_Paint
        Flip
    Next
End Sub

Sub Display_Paint()
    Dim mult As Integer, total As Integer, i As Integer
    Dim tnow As Integer, dt As Integer, fq As Integer, status As String
    If KeyHit(KEY_ESCAPE) Then End
    If KeyHit(KEY_F1) Then Demo_Click
    If KeyHit(KEY_F2) Then ResetBtn_Click
    If KeyHit(KEY_F3) Then Speed_Click
    If KeyHit(KEY_F7) Then Choose_Click
    ' Real 50 Hz pacing: one machine frame per 20 ms of elapsed time (at most 100 ms per displayed frame).
    tnow = Millisecs()
    dt = tnow - tlast
    tlast = tnow
    If dt < 0 Then dt = 0
    If dt > 100 Then dt = 100
    acc += dt
    mult = 1
    If KeysBusy() <> 0 Or booting Then mult = 5
    If turbo <> 0 Then mult = 10
    total = (acc \ 20) * mult
    acc = acc Mod 20
    For i = 1 To total
        KeysScan
        DeckFrame
        UlaTick
        fq = BeeperFreq()
        ' sound only at normal speed and only for the last machine frame of the displayed frame
        If fq > 0 And mult = 1 And i = total Then Sound fq, 20
    Next
    UlaRender
    Cls
    DrawSprite img, 320, 240, 0, 2
    status = "48K    /    50 Hz"
    If turbo <> 0 Then status = "48K    /    TURBO x10"
    GuiSet "MachineState", "Caption", status & "       " & deckStatus & "       " & notice
End Sub

Sub Demo_Click()
    StopDeck
    KeysAutoRun
    notice = "Typing demo..."
    ReturnKey_Click
End Sub

Sub ResetBtn_Click()
    StopDeck
    KeysClear
    CpuReset
    notice = "Reset"
    ReturnKey_Click
End Sub

Sub Speed_Click()
    turbo = 1 - turbo
    If turbo = 1 Then
        GuiSet "Speed", "Caption", "F3   Normal speed"
    Else
        GuiSet "Speed", "Caption", "F3   Turbo"
    End If
    ReturnKey_Click
End Sub

Sub StartSelected(launchNow As Boolean)
    If QueueFile(CInt(Val(GuiGet("Programs","Value"))),launchNow) Then
        notice = GuiGet("Programs","Text")
    Else
        notice = mediaError
    End If
    ReturnKey_Click
End Sub

Sub ReturnKey_Click()
    GuiSet "Display", "Focus", "1"
End Sub

Sub Choose_Click()
    Files1_Import
End Sub

Sub Files1_Imported()
    Dim title As String = GuiGet("Files1","FileName")
    ShowDirectory title, MountImage(title, Files1_Value())
End Sub

Sub Files1_Error()
    notice = "Cannot read file   /   Maximum size 4 MiB"
    ReturnKey_Click
End Sub

Sub Files1_Cancelled()
    ReturnKey_Click
End Sub

Sub Eject_Click()
    Unmount
    GuiSet "FileLabel", "Caption", "No image selected"
    notice = "Image ejected"
    MediaControls
End Sub

Sub LoadOnly_Click()
    StartSelected False
End Sub

Sub Launch_Click()
    StartSelected True
End Sub
