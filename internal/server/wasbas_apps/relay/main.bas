' Signal Relay / WasBas
Import jobs
Dim connected As Boolean

' <WasBas-Form 15f17135>
GuiAdd "Form", "Main", "Signal Relay", 0, 0, 544, 352
GuiSet "Main", "Theme", "GlossyBlack"
GuiSet "Main", "Icon", "share"
GuiAdd "Shape", "Accent", "", 18, 17, 5, 21
GuiSet "Accent", "Round", "1"
GuiSet "Accent", "BackColor", "#f0b765"
GuiAdd "Label", "Heading", "SIGNAL RELAY", 32, 12, 368, 30
GuiSet "Heading", "Bold", "1"
GuiSet "Heading", "FontSize", "17"
GuiAdd "Label", "Mode", "", 410, 14, 115, 26
GuiSet "Mode", "Bold", "1"
GuiAdd "Label", "Notice", "Connect sends your text to the configured WSS echo service.", 18, 45, 508, 26
GuiAdd "TextBox", "Packet", "WASBAS / ping 01", 18, 83, 508, 34
GuiSet "Packet", "ToolTip", "Public test message"
GuiAdd "CommandButton", "Loopback", "Simulate", 18, 130, 127, 34
GuiSet "Loopback", "Icon", "refresh"
GuiAdd "CommandButton", "Connect", "Connect + send", 157, 130, 171, 34
GuiSet "Connect", "Icon", "plug"
GuiAdd "CommandButton", "Receive", "Read", 340, 130, 86, 34
GuiSet "Receive", "Icon", "download"
GuiAdd "CommandButton", "Disconnect", "Close", 438, 130, 88, 34
GuiSet "Disconnect", "Icon", "close"
GuiAdd "TextArea", "Trace", "", 18, 177, 508, 119
GuiSet "Trace", "ReadOnly", "1"
GuiAdd "Label", "Status", "", 18, 311, 508, 29
GuiSet "Status", "Bold", "1"
Main_Load
Do
    Select Case GuiEvent()
        Case "Main_Close"
            Main_Close
            Exit Do
        Case "Loopback_Click"
            Loopback_Click
        Case "Connect_Click"
            Connect_Click
        Case "Receive_Click"
            Receive_Click
        Case "Disconnect_Click"
            Disconnect_Click
    End Select
    Sleep 16
Loop
' </WasBas-Form>

Sub Main_Load()
    GuiSet "Mode", "Caption", UCase(HostMode())
    GuiSet "Connect", "Enabled", "0"
    GuiSet "Receive", "Enabled", "0"
    GuiSet "Disconnect", "Enabled", "0"
    If HostCan("network.wss") Then GuiSet "Connect", "Enabled", "1"
    Loopback_Click
End Sub

Sub Loopback_Click()
    Dim sample As String = Left(GuiGet("Packet", "Text"), 240)
    GuiSet "Trace", "Text", "TX   " & sample & Chr(10) & "RX   " & sample
    GuiSet "Status", "Caption", "Local echo  /  No connection"
End Sub

Sub Connect_Click()
    If Not HostCan("network.wss") Then Exit Sub
    Dim packetText As String = Left(Trim(GuiGet("Packet", "Text")), 240)
    If packetText = "" Then Exit Sub
    Dim response As String = FinishJob(ServiceSocketOpen("echo"))
    If Not Completed() Then Exit Sub
    connected = True
    GuiSet "Disconnect", "Enabled", "1"
    GuiSet "Receive", "Enabled", "1"
    GuiSet "Loopback", "Enabled", "0"
    GuiSet "Connect", "Caption", "Send again"
    response = FinishJob(ServiceSocketSend("echo", packetText))
    If Not Completed() Then Exit Sub
    GuiSet "Trace", "Text", "TX   " & packetText
    Receive_Click
End Sub

Sub Receive_Click()
    If Not connected Then Exit Sub
    Dim message As String = FinishJob(ServiceSocketReceive("echo"))
    If Not Completed() Then Exit Sub
    If message = "" Then
        GuiSet "Status", "Caption", "No reply yet  /  Try Read again"
        Exit Sub
    End If
    GuiSet "Trace", "Text", Right(GuiGet("Trace", "Text") & Chr(10) & "RX   " & Left(message, 2048), 8000)
    GuiSet "Status", "Caption", "Live WSS  /  echo"
End Sub

Sub Disconnect_Click()
    If Not connected Then Exit Sub
    Dim response As String = FinishJob(ServiceSocketClose("echo"))
    connected = False
    GuiSet "Loopback", "Enabled", "1"
    GuiSet "Receive", "Enabled", "0"
    GuiSet "Disconnect", "Enabled", "0"
    GuiSet "Connect", "Caption", "Connect + send"
    If response = "true" Then GuiSet "Status", "Caption", "Disconnected"
End Sub

Sub Main_Close()
    Disconnect_Click
End Sub
