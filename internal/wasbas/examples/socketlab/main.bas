' Echo Terminal / Connect to a WebSocket echo service, send text and inspect incoming messages.
Dim req As Integer

' <WasBas-Form 18c7f0ea>
GuiAdd "Form", "Form1", "Echo Terminal", 0, 0, 612, 396
GuiSet "Form1", "Theme", "Futuristic"
GuiSet "Form1", "Icon", "terminal"
GuiAdd "Label", "Label1", "WEBSOCKET   /   ECHO", 20, 14, 290, 30
GuiSet "Label1", "Bold", "1"
GuiSet "Label1", "FontSize", "17"
GuiAdd "Label", "Label2", "Ready to connect", 302, 16, 288, 26
GuiAdd "TextBox", "Text1", "wss://echo.websocket.org/", 20, 58, 450, 34
GuiSet "Text1", "Password", "0"
GuiSet "Text1", "ReadOnly", "0"
GuiSet "Text1", "ToolTip", "Endpoint"
GuiAdd "CommandButton", "Command1", "Connect", 480, 58, 112, 34
GuiSet "Command1", "Icon", "plug"
GuiAdd "TextBox", "Text2", "Hello from WasBas", 20, 104, 450, 34
GuiSet "Text2", "Password", "0"
GuiSet "Text2", "ReadOnly", "0"
GuiSet "Text2", "ToolTip", "Message"
GuiAdd "CommandButton", "Command2", "Send", 480, 104, 112, 34
GuiSet "Command2", "Icon", "send"
GuiAdd "Label", "Label3", "Messages", 20, 148, 570, 26
GuiSet "Label3", "Bold", "1"
GuiAdd "TextArea", "Memo1", "", 20, 182, 572, 144
GuiSet "Memo1", "ReadOnly", "1"
GuiAdd "CommandButton", "Command3", "Disconnect", 20, 342, 132, 34
GuiSet "Command3", "Icon", "power"
GuiAdd "Label", "Label4", "Only send public test data.", 166, 342, 424, 34
GuiAdd "Timer", "Timer1", "", 544, 8, 32, 32
GuiSet "Timer1", "Interval", "100"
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

Sub Command1_Click()
    NetClose req
    req = SocketOpen(GuiGet("Text1", "Text"))
    GuiSet "Label2", "Caption", NetState(req)
    GuiSet "Memo1", "Text", ""
End Sub

Sub Command2_Click()
    Dim msg As String
    msg = GuiGet("Text2", "Text")
    If SocketSend(req, msg) = 1 Then
        AddLine "> " & msg
    Else
        GuiSet "Label3", "Caption", "Connect before sending."
    End If
End Sub

Sub AddLine(msg As String)
    GuiSet "Memo1", "Text", Left(msg & Chr(10) & GuiGet("Memo1", "Text"), 8000)
    GuiSet "Label3", "Caption", "Messages   /   newest first"
End Sub

Sub Timer1_Timer()
    If req = 0 Then Exit Sub
    GuiSet "Label2", "Caption", NetState(req) & "  " & NetError(req)
    If SocketAvailable(req) > 0 Then
        AddLine "< " & SocketReceive(req)
    End If
End Sub

Sub Command3_Click()
    NetClose req
    req = 0
    GuiSet "Label2", "Caption", "Disconnected"
End Sub
