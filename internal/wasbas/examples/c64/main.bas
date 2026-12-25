' Commodore 64 - a 6510, banked RAM, VIC-II, CIA keyboard and SID-style audio.
' F1 runs NIGHT FLIGHT at $C000. Steer with arrows and hold Space for sound.
' F2 resets, F3 opens help, F4 breaks, F6 tests, F8 boots the ROM, Esc exits.
' Try PRINT 2+3*4, POKE 53280,0 or type a numbered program and RUN.
' This example ships its own mini BASIC and font. See payload.bas for ROMs.
Import Emulator
Import C64Media
Import ImageIO
Import Panel

' <WasBas-Form db0bf1ea>
Event wbEvent4_Click()
Event wbEvent5_Click()
Event wbEvent8_Click()
Event wbEvent9_Click()
Event wbEvent12_Click()
Event wbEvent13_Click()
Event wbEvent14_Click()
Event wbEvent15_Click()
Event wbEvent16_Click()
Event wbEvent17_Click()
Event wbEvent19_Click()
Event wbEvent20_Imported()
Event wbEvent20_Cancelled()
Event wbEvent20_Error()
GuiAdd "Form", "Form1", "Commodore 64", 0, 0, 1070, 584
GuiSet "Form1", "Theme", "AuraGoDark"
GuiSet "Form1", "Icon", "desktop"
GuiAdd "Canvas2D", "Display", "", 16, 16, 768, 480
GuiAdd "Label", "Heading", "C64   /   MEDIA", 804, 13, 246, 30
GuiSet "Heading", "Bold", "1"
GuiSet "Heading", "FontSize", "17"
GuiAdd "Label", "Formats", "TAP   T64   PRG   P00   D64   D71   D81", 804, 45, 250, 22
GuiSet "Formats", "FontSize", "11"
GuiAdd "CommandButton", "Choose", "F7    Open image", 804, 79, 158, 34
GuiSet "Choose", "Icon", "open"
GuiAdd "CommandButton", "Eject", "Eject", 970, 79, 82, 34
GuiSet "Eject", "Icon", "remove"
GuiAdd "Label", "FileLabel", "No image selected", 804, 124, 248, 26
GuiSet "FileLabel", "Bold", "1"
GuiAdd "ListBox", "Programs", "", 804, 154, 248, 212
GuiSet "Programs", "Items", ""
GuiSet "Programs", "Value", "0"
GuiSet "Programs", "ToolTip", "Programs on disk or tape"
GuiAdd "CommandButton", "LoadOnly", "Load", 804, 378, 108, 34
GuiSet "LoadOnly", "Icon", "download"
GuiAdd "CommandButton", "Launch", "Load + Run", 920, 378, 132, 34
GuiSet "Launch", "Icon", "play"
GuiAdd "Label", "Note", "Load starts a fresh ROM session", 804, 424, 250, 24
GuiSet "Note", "FontSize", "12"
GuiAdd "Label", "KeysHint", "Arrows + Space    /    Esc to exit", 804, 456, 250, 24
GuiSet "KeysHint", "FontSize", "12"
GuiAdd "CommandButton", "Demo", "F1   Demo", 16, 509, 121, 34
GuiSet "Demo", "Icon", "grid"
GuiAdd "CommandButton", "ResetBtn", "F2   Reset", 145, 509, 121, 34
GuiSet "ResetBtn", "Icon", "refresh"
GuiAdd "CommandButton", "HelpBtn", "F3   Help", 274, 509, 121, 34
GuiSet "HelpBtn", "Icon", "help"
GuiAdd "CommandButton", "BreakBtn", "F4   Break", 403, 509, 121, 34
GuiSet "BreakBtn", "Icon", "stop"
GuiAdd "CommandButton", "TestBtn", "F6   Test", 532, 509, 121, 34
GuiSet "TestBtn", "Icon", "check"
GuiAdd "CommandButton", "RomBtn", "F8   ROM", 661, 509, 121, 34
GuiSet "RomBtn", "Icon", "database"
GuiAdd "StatusBar", "MachineState", "Commodore 64   /   Ready", 16, 547, 1036, 28
GuiSet "MachineState", "Icon", "info"
GuiAdd "CommandButton", "ReturnKey", "Focus keyboard", 804, 509, 248, 34
GuiSet "ReturnKey", "Icon", "keyboard"
' @component {"kind":"FileTransfer","name":"Files1","props":{"Format":"Binary"}}
Dim wbFiles1Text As String
GuiAdd "FileTransfer", "Files1", "", 0, 0, 0, 0
GuiSet "Files1", "Format", "Binary"
Screen 768, 480
AddHandler wbEvent4_Click, AddressOf wbDispatch4_Click
AddHandler wbEvent5_Click, AddressOf wbDispatch5_Click
AddHandler wbEvent8_Click, AddressOf wbDispatch8_Click
AddHandler wbEvent9_Click, AddressOf wbDispatch9_Click
AddHandler wbEvent12_Click, AddressOf wbDispatch12_Click
AddHandler wbEvent13_Click, AddressOf wbDispatch13_Click
AddHandler wbEvent14_Click, AddressOf wbDispatch14_Click
AddHandler wbEvent15_Click, AddressOf wbDispatch15_Click
AddHandler wbEvent16_Click, AddressOf wbDispatch16_Click
AddHandler wbEvent17_Click, AddressOf wbDispatch17_Click
AddHandler wbEvent19_Click, AddressOf wbDispatch19_Click
AddHandler wbEvent20_Imported, AddressOf wbDispatch20_Imported
AddHandler wbEvent20_Cancelled, AddressOf wbDispatch20_Cancelled
AddHandler wbEvent20_Error, AddressOf wbDispatch20_Error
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
            RemoveHandler wbEvent15_Click, AddressOf wbDispatch15_Click
            RemoveHandler wbEvent16_Click, AddressOf wbDispatch16_Click
            RemoveHandler wbEvent17_Click, AddressOf wbDispatch17_Click
            RemoveHandler wbEvent19_Click, AddressOf wbDispatch19_Click
            RemoveHandler wbEvent20_Imported, AddressOf wbDispatch20_Imported
            RemoveHandler wbEvent20_Cancelled, AddressOf wbDispatch20_Cancelled
            RemoveHandler wbEvent20_Error, AddressOf wbDispatch20_Error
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
        Case "HelpBtn_Click"
            RaiseEvent wbEvent14_Click()
        Case "BreakBtn_Click"
            RaiseEvent wbEvent15_Click()
        Case "TestBtn_Click"
            RaiseEvent wbEvent16_Click()
        Case "RomBtn_Click"
            RaiseEvent wbEvent17_Click()
        Case "ReturnKey_Click"
            RaiseEvent wbEvent19_Click()
        Case "Files1_Imported"
            RaiseEvent wbEvent20_Imported()
        Case "Files1_Cancelled"
            RaiseEvent wbEvent20_Cancelled()
        Case "Files1_Error"
            RaiseEvent wbEvent20_Error()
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
    HelpBtn_Click
End Sub
Sub wbDispatch15_Click()
    BreakBtn_Click
End Sub
Sub wbDispatch16_Click()
    TestBtn_Click
End Sub
Sub wbDispatch17_Click()
    RomBtn_Click
End Sub
Sub wbDispatch19_Click()
    ReturnKey_Click
End Sub
Sub wbDispatch20_Imported()
    Files1_Imported
End Sub
Sub wbDispatch20_Cancelled()
    Files1_Cancelled
End Sub
Sub wbDispatch20_Error()
    Files1_Error
End Sub
' </WasBas-Form>

Sub Form1_Load()
    Dim startup As Integer
    InitSystem
    GuiSet "Files1", "Accept", ".tap,.t64,.prg,.p00,.d64,.d71,.d81"
    GuiSet "Files1", "Title", "C64   /   Tape, disk or program"
    MediaControls
    ' Prime video and keyboard before the first form event, also in headless runs.
    For startup = 1 To 10
        Display_Paint
        Flip
    Next
End Sub

Sub Display_Paint()
    If KeyHit(KEY_F7) Then Choose_Click
    RenderMachine
End Sub

Sub StartSelected(launchNow As Boolean)
    If SelectProgram(CInt(Val(GuiGet("Programs","Value")))) Then
        LoadSelection launchNow
        notice = GuiGet("Programs","Text")
    Else
        notice = mediaError
    End If
    ReturnKey_Click
End Sub

Sub Demo_Click()
    action = 1
    ReturnKey_Click
End Sub

Sub ResetBtn_Click()
    action = 2
    ReturnKey_Click
End Sub

Sub HelpBtn_Click()
    action = 3
    ReturnKey_Click
End Sub

Sub BreakBtn_Click()
    action = 4
    ReturnKey_Click
End Sub

Sub RomBtn_Click()
    action = 5
    ReturnKey_Click
End Sub

Sub TestBtn_Click()
    action = 6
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
