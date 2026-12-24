' Live Chat / WasBas
Import jobs
Dim joined As Boolean
Dim pending As Integer

' <WasBas-Form f5d2091d>
GuiAdd "Form", "Main", "Live Chat", 0, 0, 544, 376
GuiSet "Main", "Theme", "AuraGoDark"
GuiSet "Main", "Icon", "chat"
GuiAdd "Shape", "Accent", "", 18, 17, 5, 21
GuiSet "Accent", "Round", "1"
GuiSet "Accent", "BackColor", "#c0a3ff"
GuiAdd "Label", "Heading", "LIVE CHAT  /  LOBBY", 32, 12, 368, 30
GuiSet "Heading", "Bold", "1"
GuiSet "Heading", "FontSize", "17"
GuiAdd "Label", "Mode", "", 410, 14, 115, 26
GuiSet "Mode", "Bold", "1"
GuiAdd "Label", "Notice", "After joining, everyone in the room can see your name and messages.", 18, 45, 508, 26
GuiAdd "TextArea", "Log", "", 18, 81, 508, 145
GuiSet "Log", "ReadOnly", "1"
GuiAdd "TextBox", "Message", "Hello from WasBas!", 18, 239, 374, 34
GuiSet "Message", "ToolTip", "Message to the lobby"
GuiAdd "CommandButton", "SendText", "Send locally", 404, 239, 122, 34
GuiSet "SendText", "Icon", "send"
GuiAdd "CommandButton", "Join", "Join lobby", 18, 286, 134, 34
GuiSet "Join", "Icon", "users"
GuiAdd "CommandButton", "Leave", "Leave", 164, 286, 110, 34
GuiSet "Leave", "Icon", "close"
GuiAdd "Label", "Identity", "", 292, 287, 234, 32
GuiAdd "Timer", "Inbox", "", 500, 4, 32, 32
GuiSet "Inbox", "Interval", "800"
GuiAdd "Label", "Status", "", 18, 335, 508, 29
GuiSet "Status", "Bold", "1"
Main_Load
Do
    Select Case GuiEvent()
        Case "Main_Close"
            Main_Close
            Exit Do
        Case "SendText_Click"
            SendText_Click
        Case "Join_Click"
            Join_Click
        Case "Leave_Click"
            Leave_Click
        Case "Inbox_Timer"
            Inbox_Timer
    End Select
    Sleep 16
Loop
' </WasBas-Form>

Sub Main_Load()
    GuiSet "Mode", "Caption", UCase(HostMode())
    GuiSet "Identity", "Caption", ServerUser() & "   /   " & ServerRole()
    GuiSet "Log", "Text", "Sample  /  Ada: Welcome to the lobby!"
    GuiSet "Status", "Caption", "Practice locally  /  No connection"
    GuiSet "Leave", "Enabled", "0"
    If Not HostCan("channels") Then GuiSet "Join", "Enabled", "0"
End Sub

Sub Join_Click()
    If joined Or Not HostCan("channels") Then Exit Sub
    If FinishJob(ChannelOpen("lobby")) <> "true" Then Exit Sub
    joined = True
    GuiSet "Log", "Text", "Connected to the shared lobby."
    GuiSet "Message", "Text", ""
    GuiSet "SendText", "Caption", "Send to all"
    GuiSet "Join", "Enabled", "0"
    GuiSet "Leave", "Enabled", "1"
    GuiSet "Status", "Caption", "Live  /  Messages are visible to the room"
End Sub

Sub AddLine(valueText As String)
    GuiSet "Log", "Text", Right(Left(valueText, 320) & Chr(10) & Left(GuiGet("Log", "Text"), 7000), 8000)
End Sub

Sub SendText_Click()
    Dim lineText As String = Left(Trim(GuiGet("Message", "Text")), 240)
    If lineText = "" Then Exit Sub
    If joined Then
        Dim payload As String = JsonSet("{}", "/text", JsonQuote(lineText))
        Dim response As String = FinishJob(ChannelSend("lobby", payload))
        If Not Completed() Then Exit Sub
        If JsonGet(response, "/ok") <> "true" Then
            GuiSet "Status", "Caption", "Message rejected"
            Exit Sub
        End If
        GuiSet "Status", "Caption", "Sent to lobby"
    Else
        AddLine "Local  /  You: " & lineText
    End If
    GuiSet "Message", "Text", ""
End Sub

Sub Inbox_Timer()
    ' Poll just one outstanding receive so the form stays responsive.
    If Not joined Then Exit Sub
    If pending <> 0 Then
        If HostState(pending) = "pending" Then Exit Sub
        If HostState(pending) = "done" Then
            Dim incoming As String = HostResult(pending)
            If incoming <> "" Then AddLine incoming
        Else
            GuiSet "Status", "Caption", "Receive failed  /  " & HostError(pending)
            HostClose pending
            pending = 0
            Exit Sub
        End If
        HostClose pending
    End If
    pending = ChannelReceive("lobby")
End Sub

Sub Leave_Click()
    If Not joined Then Exit Sub
    If pending <> 0 Then HostClose pending
    pending = 0
    joined = False
    Dim response As String = FinishJob(ChannelClose("lobby"))
    GuiSet "Message", "Text", ""
    GuiSet "SendText", "Caption", "Send locally"
    GuiSet "Join", "Enabled", "1"
    GuiSet "Leave", "Enabled", "0"
    If response = "true" Then GuiSet "Status", "Caption", "Left lobby  /  Practice locally"
End Sub

Sub Main_Close()
    Leave_Click
End Sub
