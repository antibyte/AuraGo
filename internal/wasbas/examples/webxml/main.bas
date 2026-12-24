' XML Navigator / Fetch an XML presentation or edit a sample and read slide titles by path.
Dim req As Integer

' <WasBas-Form 6188ec3>
GuiAdd "Form", "Form1", "XML Navigator", 0, 0, 612, 396
GuiSet "Form1", "Theme", "Glass"
GuiSet "Form1", "Icon", "document"
GuiAdd "Label", "Label1", "XML   /   TREE", 20, 14, 290, 30
GuiSet "Label1", "Bold", "1"
GuiSet "Label1", "FontSize", "17"
GuiAdd "Label", "Label2", "Local sample", 302, 16, 288, 26
GuiAdd "TextBox", "Text1", "https://httpbin.org/xml", 20, 58, 450, 34
GuiSet "Text1", "Password", "0"
GuiSet "Text1", "ReadOnly", "0"
GuiSet "Text1", "ToolTip", "Endpoint"
GuiAdd "CommandButton", "Command1", "GET", 480, 58, 112, 34
GuiSet "Command1", "Icon", "download"
GuiAdd "TextBox", "Text2", "/slideshow/slide[2]/title", 20, 104, 450, 34
GuiSet "Text2", "Password", "0"
GuiSet "Text2", "ReadOnly", "0"
GuiSet "Text2", "ToolTip", "Element path"
GuiAdd "CommandButton", "Command2", "Inspect", 480, 104, 112, 34
GuiSet "Command2", "Icon", "search"
GuiAdd "Label", "Label3", "Element text", 20, 148, 570, 26
GuiSet "Label3", "Bold", "1"
GuiAdd "TextArea", "Memo1", "<slideshow author=""Ada""><slide><title>First light</title></slide><slide><title>Orbit &amp; beyond</title></slide></slideshow>", 20, 182, 572, 144
GuiSet "Memo1", "ReadOnly", "0"
GuiAdd "CommandButton", "Command3", "Reset sample", 20, 342, 132, 34
GuiSet "Command3", "Icon", "undo"
GuiAdd "Label", "Label4", "Try /slideshow/slide[1]/title", 166, 342, 424, 34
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
    req = HttpRequest("GET", GuiGet("Text1", "Text"), "{""Accept"":""application/xml""}", "", 12000)
    GuiSet "Label2", "Caption", NetState(req)
End Sub

Sub Command2_Click()
    Dim doc, route As String
    doc = GuiGet("Memo1", "Text")
    route = GuiGet("Text2", "Text")
    If XmlValid(doc) = 0 Then
        GuiSet "Label3", "Caption", XmlError(doc)
        Exit Sub
    End If
    If XmlName(doc, route) = "" Then
        GuiSet "Label3", "Caption", "Path not found"
        Exit Sub
    End If
    GuiSet "Label3", "Caption", XmlName(doc, route) & "   /   " & Left(XmlText(doc, route), 64)
    GuiSet "Label4", "Caption", "Author   /   " & Left(XmlAttr(doc, "/", "author"), 42)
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
    GuiSet "Text2", "Text", "/slideshow/slide[2]/title"
    GuiSet "Memo1", "Text", "<slideshow author=""Ada""><slide><title>First light</title></slide><slide><title>Orbit &amp; beyond</title></slide></slideshow>"
    GuiSet "Label2", "Caption", "Local sample"
    Command2_Click
End Sub
