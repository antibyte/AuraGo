' JSON Explorer / Inspect a local JSON sample or fetch an API response and explore it with JSON Pointers.
Dim req As Integer

' <WasBas-Form 350b442f>
GuiAdd "Form", "Form1", "JSON Explorer", 0, 0, 612, 396
GuiSet "Form1", "Theme", "AuraGoDark"
GuiSet "Form1", "Icon", "code"
GuiAdd "Label", "Label1", "JSON   /   API", 20, 14, 290, 30
GuiSet "Label1", "Bold", "1"
GuiSet "Label1", "FontSize", "17"
GuiAdd "Label", "Label2", "Local sample", 302, 16, 288, 26
GuiAdd "TextBox", "Text1", "https://jsonplaceholder.typicode.com/users/1", 20, 58, 450, 34
GuiSet "Text1", "Password", "0"
GuiSet "Text1", "ReadOnly", "0"
GuiSet "Text1", "ToolTip", "Endpoint"
GuiAdd "CommandButton", "Command1", "GET", 480, 58, 112, 34
GuiSet "Command1", "Icon", "download"
GuiAdd "TextBox", "Text2", "/address/city", 20, 104, 450, 34
GuiSet "Text2", "Password", "0"
GuiSet "Text2", "ReadOnly", "0"
GuiSet "Text2", "ToolTip", "JSON Pointer"
GuiAdd "CommandButton", "Command2", "Inspect", 480, 104, 112, 34
GuiSet "Command2", "Icon", "search"
GuiAdd "Label", "Label3", "Value", 20, 148, 570, 26
GuiSet "Label3", "Bold", "1"
GuiAdd "TextArea", "Memo1", "{""name"":""Ada"",""address"":{""city"":""Berlin""},""projects"":[""WasBas"",""AuraGo""]}", 20, 182, 572, 144
GuiSet "Memo1", "ReadOnly", "0"
GuiAdd "CommandButton", "Command3", "Reset sample", 20, 342, 132, 34
GuiSet "Command3", "Icon", "undo"
GuiAdd "Label", "Label4", "Try /name or leave the pointer empty.", 166, 342, 424, 34
GuiAdd "Timer", "Timer1", "", 544, 8, 32, 32
GuiSet "Timer1", "Interval", "100"
Form1_Load
Do
    Select Case GuiEvent()
        Case "Form1_Close"
            Exit Do
        Case "Command1_Click"
            Command1_Click
        Case "Command2_Click"
            Command2_Click
        Case "Command3_Click"
            Command3_Click
        Case "Timer1_Timer"
            Timer1_Timer
    End Select
    Sleep 16
Loop
' </WasBas-Form>

Sub Form1_Load()
    Command2_Click
End Sub

Sub Command1_Click()
    NetClose req
    req = HttpGet(GuiGet("Text1", "Text"))
    GuiSet "Label2", "Caption", NetState(req)
End Sub

Sub Command2_Click()
    Dim doc, route As String
    doc = GuiGet("Memo1", "Text")
    route = GuiGet("Text2", "Text")
    If JsonValid(doc) = 0 Then
        GuiSet "Label3", "Caption", JsonError(doc)
        Exit Sub
    End If
    If JsonHas(doc, route) = 0 Then
        GuiSet "Label3", "Caption", "Path not found"
        Exit Sub
    End If
    GuiSet "Label3", "Caption", JsonType(doc, route) & "   /   " & Left(JsonGet(doc, route), 64)
    If Len(JsonPretty(doc)) < 16000 Then GuiSet "Memo1", "Text", JsonPretty(doc)
End Sub

Sub Timer1_Timer()
    If req = 0 Then Exit Sub
    If NetState(req) = "pending" Then Exit Sub
    If NetState(req) = "done" Then
        GuiSet "Label2", "Caption", "HTTP " & Str(HttpStatus(req))
        If Len(HttpBody(req)) < 16000 Then
            GuiSet "Memo1", "Text", HttpBody(req)
            Command2_Click
        Else
            GuiSet "Label3", "Caption", "Too large for this editor"
        End If
    Else
        GuiSet "Label2", "Caption", NetError(req)
    End If
    NetClose req
    req = 0
End Sub

Sub Command3_Click()
    NetClose req
    req = 0
    GuiSet "Text2", "Text", "/address/city"
    GuiSet "Memo1", "Text", "{""name"":""Ada"",""address"":{""city"":""Berlin""},""projects"":[""WasBas"",""AuraGo""]}"
    GuiSet "Label2", "Caption", "Local sample"
    Command2_Click
End Sub
