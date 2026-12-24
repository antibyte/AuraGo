' Host Scope / WasBas
Dim available As Integer

' <WasBas-Form 58bbaad1>
GuiAdd "Form", "Main", "Host Scope", 0, 0, 544, 378
GuiSet "Main", "Theme", "Futuristic"
GuiSet "Main", "Icon", "server"
GuiAdd "Shape", "Accent", "", 18, 17, 5, 21
GuiSet "Accent", "Round", "1"
GuiSet "Accent", "BackColor", "#70f9d9"
GuiAdd "Label", "Heading", "HOST SCOPE", 32, 12, 368, 30
GuiSet "Heading", "Bold", "1"
GuiSet "Heading", "FontSize", "17"
GuiAdd "Label", "Mode", "", 410, 14, 115, 26
GuiSet "Mode", "Bold", "1"
GuiAdd "Label", "Notice", "Inspect permissions without starting any request.", 18, 45, 508, 26
GuiAdd "Label", "Identity", "", 18, 79, 508, 30
GuiSet "Identity", "Bold", "1"
GuiSet "Identity", "FontSize", "14"
GuiSet "Identity", "Icon", "desktop"
GuiAdd "TextArea", "List", "", 18, 121, 247, 168
GuiSet "List", "ReadOnly", "1"
GuiAdd "TextArea", "Tools", "", 279, 121, 247, 168
GuiSet "Tools", "ReadOnly", "1"
GuiAdd "ProgressBar", "Meter", "", 18, 304, 508, 18
GuiSet "Meter", "Max", "100"
GuiSet "Meter", "Value", "0"
GuiAdd "Label", "Status", "", 18, 337, 508, 29
GuiSet "Status", "Bold", "1"
GuiSet "Status", "Icon", "info"
Main_Load
Do
    Select Case GuiEvent()
        Case "Main_Close"
            Exit Do
    End Select
    Sleep 16
Loop
' </WasBas-Form>

Sub Main_Load()
    GuiSet "Mode", "Caption", UCase(HostMode())
    Dim account As String = ServerUser()
    If account = "" Then account = "Guest"
    GuiSet "Identity", "Caption", "API v" & HostVersion() & "    /    " & account & "    " & ServerRole()
    Dim storage As String
    Dim extras As String
    storage = Badge("files.read") & Badge("files.write") & Badge("files.delete")
    storage = storage & Badge("database.open") & Badge("database.create") & Badge("database.read")
    storage = storage & Badge("database.insert") & Badge("database.update") & Badge("database.delete") & Badge("database.named_queries")
    extras = Badge("agent") & Badge("decisions") & Badge("speech")
    extras = extras & Badge("docx") & Badge("xlsx") & Badge("pdf")
    extras = extras & Badge("server") & Badge("channels") & Badge("network.https") & Badge("network.wss")
    GuiSet "List", "Text", storage
    GuiSet "Tools", "Text", extras
    GuiSet "Meter", "Value", Str(available * 5)
    GuiSet "Status", "Caption", Str(available) & " of 20 capabilities available to this program"
End Sub

Function Badge(capability As String) As String
    If HostCan(capability) Then
        available = available + 1
        Return "ON     " & capability & Chr(10)
    End If
    Return "off      " & capability & Chr(10)
End Function
