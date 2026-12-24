' Pico Station - an independent PICO-8 fantasy console in WasBas.
' The MIT cartridges in the library are ordinary .p8 source files.
' Keys 1-3 load a game. P pauses, M controls sound and F7 opens local cartridges.
Import Console
Import Hardware
Import Glyphs

' <WasBas-Form 458a0fe5>
Event wbEvent3_Change()
Event wbEvent11_Click()
Event wbEvent12_Click()
Event wbEvent13_Click()
Event wbEvent14_Click()
Event wbEvent15_Click()
Event wbEvent19_Click()
Event wbEvent20_Click()
Event wbEvent21_Click()
Event wbEvent22_Click()
Event wbEvent26_Imported()
Event wbEvent26_Exported()
Event wbEvent26_Cancelled()
Event wbEvent26_Error()
GuiAdd "Form", "Form1", "Pico Station    /    WasBas", 0, 0, 812, 612
GuiSet "Form1", "Theme", "AuraGoDark"
GuiSet "Form1", "Icon", "desktop"
GuiAdd "Canvas2D", "Display", "", 16, 16, 512, 512
GuiAdd "TextArea", "Editor", "", 16, 16, 512, 512
GuiSet "Editor", "ReadOnly", "0"
GuiSet "Editor", "ToolTip", "Lua source"
GuiSet "Editor", "Visible", "0"
GuiSet "Editor", "FontSize", "14"
GuiSet "Editor", "BackColor", "#11172B"
GuiSet "Editor", "ForeColor", "#CFF8E4"
GuiAdd "TabStrip", "Pages", "", 16, 537, 512, 37
GuiSet "Pages", "Items", "Play|Code|Sprites|Map|SFX|Music"
GuiSet "Pages", "Value", "0"
GuiSet "Pages", "Icons", "play|code|image|map|volume|music"
GuiAdd "Label", "Heading", "PICO STATION", 548, 13, 250, 36
GuiSet "Heading", "FontSize", "23"
GuiSet "Heading", "ForeColor", "#F5F2FB"
GuiSet "Heading", "Bold", "1"
GuiAdd "Shape", "Stripe0", "", 548, 54, 50, 4
GuiSet "Stripe0", "BackColor", "#ff547d"
GuiSet "Stripe0", "Round", "0"
GuiAdd "Shape", "Stripe1", "", 598, 54, 50, 4
GuiSet "Stripe1", "BackColor", "#ffae46"
GuiSet "Stripe1", "Round", "0"
GuiAdd "Shape", "Stripe2", "", 648, 54, 50, 4
GuiSet "Stripe2", "BackColor", "#fcee6d"
GuiSet "Stripe2", "Round", "0"
GuiAdd "Shape", "Stripe3", "", 698, 54, 50, 4
GuiSet "Stripe3", "BackColor", "#38d9bd"
GuiSet "Stripe3", "Round", "0"
GuiAdd "Shape", "Stripe4", "", 748, 54, 48, 4
GuiSet "Stripe4", "BackColor", "#5ab6ff"
GuiSet "Stripe4", "Round", "0"
GuiAdd "Label", "Library", "CARTRIDGES     /     MIT", 548, 73, 250, 25
GuiSet "Library", "FontSize", "12"
GuiSet "Library", "ForeColor", "#91ADC7"
GuiSet "Library", "Bold", "1"
GuiAdd "CommandButton", "Wake", "1     Neon Wake", 548, 102, 248, 43
GuiSet "Wake", "Bold", "1"
GuiSet "Wake", "Icon", "play"
GuiAdd "CommandButton", "Harvest", "2     Moon Orchard", 548, 151, 248, 43
GuiSet "Harvest", "Bold", "1"
GuiSet "Harvest", "Icon", "play"
GuiAdd "CommandButton", "Relay", "3     Relay Zero", 548, 200, 248, 43
GuiSet "Relay", "Bold", "1"
GuiSet "Relay", "Icon", "play"
GuiAdd "CommandButton", "OpenCart", "F7   Open cart", 548, 257, 148, 35
GuiSet "OpenCart", "Icon", "open"
GuiAdd "CommandButton", "NewCart", "New", 704, 257, 92, 35
GuiSet "NewCart", "Icon", "new"
GuiAdd "Label", "NowPlaying", "Neon Wake", 548, 309, 250, 30
GuiSet "NowPlaying", "FontSize", "17"
GuiSet "NowPlaying", "ForeColor", "#F5F2FB"
GuiSet "NowPlaying", "Bold", "1"
GuiAdd "Label", "HintA", "Left / Right    Steer", 548, 346, 250, 26
GuiSet "HintA", "FontSize", "13"
GuiSet "HintA", "ForeColor", "#a4b4d2"
GuiAdd "Label", "HintB", "Z   Race      X   Boost", 548, 371, 250, 26
GuiSet "HintB", "FontSize", "13"
GuiSet "HintB", "ForeColor", "#a4b4d2"
GuiAdd "CommandButton", "HoldBtn", "Pause", 548, 414, 120, 39
GuiSet "HoldBtn", "Icon", "pause"
GuiAdd "CommandButton", "Reboot", "Restart", 676, 414, 120, 39
GuiSet "Reboot", "Icon", "refresh"
GuiAdd "CommandButton", "Sound", "Enable sound", 548, 462, 120, 39
GuiSet "Sound", "Icon", "volume"
GuiAdd "CommandButton", "WriteCart", "Save .p8", 676, 462, 120, 39
GuiSet "WriteCart", "Icon", "save"
GuiAdd "Label", "Details", "128 x 128     /     4 voices", 548, 515, 250, 25
GuiSet "Details", "FontSize", "12"
GuiSet "Details", "ForeColor", "#839ABA"
GuiAdd "Label", "Guide", "P   Pause      M   Audio", 548, 542, 250, 25
GuiSet "Guide", "FontSize", "12"
GuiSet "Guide", "ForeColor", "#a4b4d2"
GuiAdd "StatusBar", "Status", "Starting cartridge", 16, 580, 780, 25
GuiSet "Status", "Icon", "info"
' @component {"kind":"FileTransfer","name":"Files1","props":{"Format":"Binary"}}
Dim wbFiles1Text As String
GuiAdd "FileTransfer", "Files1", "", 0, 0, 0, 0
GuiSet "Files1", "Format", "Binary"
Screen 512, 512
AddHandler wbEvent3_Change, AddressOf wbDispatch3_Change
AddHandler wbEvent11_Click, AddressOf wbDispatch11_Click
AddHandler wbEvent12_Click, AddressOf wbDispatch12_Click
AddHandler wbEvent13_Click, AddressOf wbDispatch13_Click
AddHandler wbEvent14_Click, AddressOf wbDispatch14_Click
AddHandler wbEvent15_Click, AddressOf wbDispatch15_Click
AddHandler wbEvent19_Click, AddressOf wbDispatch19_Click
AddHandler wbEvent20_Click, AddressOf wbDispatch20_Click
AddHandler wbEvent21_Click, AddressOf wbDispatch21_Click
AddHandler wbEvent22_Click, AddressOf wbDispatch22_Click
AddHandler wbEvent26_Imported, AddressOf wbDispatch26_Imported
AddHandler wbEvent26_Exported, AddressOf wbDispatch26_Exported
AddHandler wbEvent26_Cancelled, AddressOf wbDispatch26_Cancelled
AddHandler wbEvent26_Error, AddressOf wbDispatch26_Error
Form1_Load
Do
    Files1_Poll
    Select Case GuiEvent()
        Case "Form1_Close"
            Files1_Stop
            RemoveHandler wbEvent3_Change, AddressOf wbDispatch3_Change
            RemoveHandler wbEvent11_Click, AddressOf wbDispatch11_Click
            RemoveHandler wbEvent12_Click, AddressOf wbDispatch12_Click
            RemoveHandler wbEvent13_Click, AddressOf wbDispatch13_Click
            RemoveHandler wbEvent14_Click, AddressOf wbDispatch14_Click
            RemoveHandler wbEvent15_Click, AddressOf wbDispatch15_Click
            RemoveHandler wbEvent19_Click, AddressOf wbDispatch19_Click
            RemoveHandler wbEvent20_Click, AddressOf wbDispatch20_Click
            RemoveHandler wbEvent21_Click, AddressOf wbDispatch21_Click
            RemoveHandler wbEvent22_Click, AddressOf wbDispatch22_Click
            RemoveHandler wbEvent26_Imported, AddressOf wbDispatch26_Imported
            RemoveHandler wbEvent26_Exported, AddressOf wbDispatch26_Exported
            RemoveHandler wbEvent26_Cancelled, AddressOf wbDispatch26_Cancelled
            RemoveHandler wbEvent26_Error, AddressOf wbDispatch26_Error
            Exit Do
        Case "Pages_Change"
            RaiseEvent wbEvent3_Change()
        Case "Wake_Click"
            RaiseEvent wbEvent11_Click()
        Case "Harvest_Click"
            RaiseEvent wbEvent12_Click()
        Case "Relay_Click"
            RaiseEvent wbEvent13_Click()
        Case "OpenCart_Click"
            RaiseEvent wbEvent14_Click()
        Case "NewCart_Click"
            RaiseEvent wbEvent15_Click()
        Case "HoldBtn_Click"
            RaiseEvent wbEvent19_Click()
        Case "Reboot_Click"
            RaiseEvent wbEvent20_Click()
        Case "Sound_Click"
            RaiseEvent wbEvent21_Click()
        Case "WriteCart_Click"
            RaiseEvent wbEvent22_Click()
        Case "Files1_Imported"
            RaiseEvent wbEvent26_Imported()
        Case "Files1_Exported"
            RaiseEvent wbEvent26_Exported()
        Case "Files1_Cancelled"
            RaiseEvent wbEvent26_Cancelled()
        Case "Files1_Error"
            RaiseEvent wbEvent26_Error()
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
Sub wbDispatch3_Change()
    Pages_Change
End Sub
Sub wbDispatch11_Click()
    Wake_Click
End Sub
Sub wbDispatch12_Click()
    Harvest_Click
End Sub
Sub wbDispatch13_Click()
    Relay_Click
End Sub
Sub wbDispatch14_Click()
    OpenCart_Click
End Sub
Sub wbDispatch15_Click()
    NewCart_Click
End Sub
Sub wbDispatch19_Click()
    HoldBtn_Click
End Sub
Sub wbDispatch20_Click()
    Reboot_Click
End Sub
Sub wbDispatch21_Click()
    Sound_Click
End Sub
Sub wbDispatch22_Click()
    WriteCart_Click
End Sub
Sub wbDispatch26_Imported()
    Files1_Imported
End Sub
Sub wbDispatch26_Exported()
    Files1_Exported
End Sub
Sub wbDispatch26_Cancelled()
    Files1_Cancelled
End Sub
Sub wbDispatch26_Error()
    Files1_Error
End Sub
' </WasBas-Form>

Sub Form1_Load()
    Dim startup As Integer
    InitHardware
    InitFont
    waitingForAudio = True
    Game 1
    For startup = 1 To 4
        ConsoleFrame True
        Flip
    Next
End Sub

Sub Display_Paint()
    If KeyHit(KEY_F7) Then OpenCart_Click
    ConsoleFrame False
End Sub

Sub Wake_Click()
    Game 1
End Sub
Sub Harvest_Click()
    Game 2
End Sub
Sub Relay_Click()
    Game 3
End Sub
Sub OpenCart_Click()
    OpenPicker
End Sub
Sub NewCart_Click()
    BlankCart
End Sub
Sub HoldBtn_Click()
    PauseGame
End Sub
Sub Sound_Click()
    ToggleAudio
End Sub
Sub Reboot_Click()
    RestartGame
End Sub
Sub WriteCart_Click()
    ExportCart
End Sub
Sub Pages_Change()
    SwitchPage CInt(Val(GuiGet("Pages","Value")))
End Sub
Sub Files1_Imported()
    LocalCart GuiGet("Files1","FileName"),Files1_Value()
End Sub
Sub Files1_Exported()
    FileDone "Cartridge saved"
End Sub
Sub Files1_Cancelled()
    FileDone "Cancelled"
End Sub
Sub Files1_Error()
    FileDone "File unavailable in this player or invalid file"
End Sub
