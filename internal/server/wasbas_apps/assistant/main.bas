' AI Assistant / WasBas
Import jobs
Dim firstTip As Boolean = True

' <WasBas-Form 3e2e8843>
GuiAdd "Form", "Main", "AI Assistant", 0, 0, 544, 334
GuiSet "Main", "Theme", "Glass"
GuiSet "Main", "Icon", "chat"
GuiAdd "Shape", "Accent", "", 18, 17, 5, 21
GuiSet "Accent", "Round", "1"
GuiSet "Accent", "BackColor", "#79cfff"
GuiAdd "Label", "Heading", "AI ASSISTANT", 32, 12, 368, 30
GuiSet "Heading", "Bold", "1"
GuiSet "Heading", "FontSize", "17"
GuiAdd "Label", "Mode", "", 410, 14, 115, 26
GuiSet "Mode", "Bold", "1"
GuiAdd "Label", "Notice", "Live prompts and speech may reach a paid provider. Omit private data.", 18, 45, 508, 26
GuiAdd "TextBox", "Prompt", "Give one short tip for taking better notes.", 18, 82, 508, 34
GuiSet "Prompt", "ToolTip", "Your public test question"
GuiAdd "CommandButton", "Sample", "Local tip", 18, 128, 112, 34
GuiSet "Sample", "Icon", "info"
GuiAdd "CommandButton", "Ask", "Ask model", 141, 128, 128, 34
GuiSet "Ask", "Icon", "send"
GuiAdd "CommandButton", "ReadAloud", "Speak", 290, 128, 112, 34
GuiSet "ReadAloud", "Icon", "volume"
GuiAdd "CommandButton", "Silence", "Stop", 413, 128, 113, 34
GuiSet "Silence", "Icon", "stop"
GuiAdd "TextArea", "Reply", "", 18, 177, 508, 102
GuiSet "Reply", "ReadOnly", "1"
GuiAdd "Label", "Status", "", 18, 293, 508, 29
GuiSet "Status", "Bold", "1"
Main_Load
Do
    Select Case GuiEvent()
        Case "Main_Close"
            Main_Close
            Exit Do
        Case "Sample_Click"
            Sample_Click
        Case "Ask_Click"
            Ask_Click
        Case "ReadAloud_Click"
            ReadAloud_Click
        Case "Silence_Click"
            Silence_Click
    End Select
    Sleep 16
Loop
' </WasBas-Form>

Sub Main_Load()
    GuiSet "Mode", "Caption", UCase(HostMode())
    Sample_Click
    If Not HostCan("agent") Then GuiSet "Ask", "Enabled", "0"
End Sub

Sub Sample_Click()
    If firstTip Then
        GuiSet "Reply", "Text", "Use one heading per idea and add a concrete example."
    Else
        GuiSet "Reply", "Text", "Close the notebook and write down three things you remember."
    End If
    firstTip = Not firstTip
    GuiSet "Status", "Caption", "Local tip  /  No model request"
End Sub

Sub Ask_Click()
    Dim question As String = Trim(GuiGet("Prompt", "Text"))
    If question = "" Or Not HostCan("agent") Then Exit Sub
    Dim replyText As String = FinishJob(AgentAsk(question))
    If Not Completed() Then Exit Sub
    GuiSet "Reply", "Text", Left(replyText, 8000)
    GuiSet "Status", "Caption", "Model response  /  Check important facts"
End Sub

Sub ReadAloud_Click()
    StopSpeech
    Speak Left(GuiGet("Reply", "Text"), 800)
    If HostCan("speech") Then
        GuiSet "Status", "Caption", "AuraGo speech requested"
    Else
        GuiSet "Status", "Caption", "Browser speech requested"
    End If
End Sub

Sub Silence_Click()
    StopSpeech
    GuiSet "Status", "Caption", "Speech stopped"
End Sub

Sub Main_Close()
    StopSpeech
End Sub
