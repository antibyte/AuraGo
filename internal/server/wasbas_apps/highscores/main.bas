' Online Highscores / WasBas
Import jobs
Dim playing As Boolean
Dim points As Integer = 850
Dim meter As Integer
Dim stepSize As Integer

' <WasBas-Form 2370bfbf>
GuiAdd "Form", "Main", "Online Highscores", 0, 0, 544, 378
GuiSet "Main", "Theme", "Futuristic"
GuiSet "Main", "Icon", "star"
GuiAdd "Shape", "Accent", "", 18, 17, 5, 21
GuiSet "Accent", "Round", "1"
GuiSet "Accent", "BackColor", "#70f9d9"
GuiAdd "Label", "Heading", "PRECISION  /  HIGHSCORES", 32, 12, 368, 30
GuiSet "Heading", "Bold", "1"
GuiSet "Heading", "FontSize", "17"
GuiAdd "Label", "Mode", "", 410, 14, 115, 26
GuiSet "Mode", "Bold", "1"
GuiAdd "Label", "Notice", "Stop the meter at 50. Submit saves the score to a shared leaderboard.", 18, 45, 508, 26
GuiAdd "Label", "Points", "", 18, 76, 508, 40
GuiSet "Points", "Bold", "1"
GuiSet "Points", "FontSize", "22"
GuiAdd "ProgressBar", "Needle", "", 18, 132, 508, 18
GuiSet "Needle", "Max", "100"
GuiSet "Needle", "Value", "50"
GuiAdd "Label", "Target", "0                                       50                                        100", 18, 156, 508, 26
GuiAdd "CommandButton", "StartRound", "Play", 18, 195, 118, 34
GuiSet "StartRound", "Icon", "play"
GuiAdd "CommandButton", "Freeze", "Stop", 148, 195, 104, 34
GuiSet "Freeze", "Icon", "stop"
GuiAdd "CommandButton", "Submit", "Submit score", 264, 195, 150, 34
GuiSet "Submit", "Icon", "upload"
GuiAdd "TextArea", "Leaders", "", 18, 244, 508, 80
GuiSet "Leaders", "ReadOnly", "1"
GuiAdd "Timer", "Tick", "", 500, 4, 32, 32
GuiSet "Tick", "Interval", "55"
GuiAdd "Label", "Status", "", 18, 337, 508, 29
GuiSet "Status", "Bold", "1"
Main_Load
Do
    Select Case GuiEvent()
        Case "Main_Close"
            Exit Do
        Case "StartRound_Click"
            StartRound_Click
        Case "Freeze_Click"
            Freeze_Click
        Case "Submit_Click"
            Submit_Click
        Case "Tick_Timer"
            Tick_Timer
    End Select
    Sleep 16
Loop
' </WasBas-Form>

Sub Main_Load()
    GuiSet "Mode", "Caption", UCase(HostMode())
    GuiSet "Points", "Caption", "850 points   /   sample round"
    GuiSet "Leaders", "Text", "Practice board   •   950    850    700"
    GuiSet "Freeze", "Enabled", "0"
    If Not HostCan("server") Then GuiSet "Submit", "Enabled", "0"
    GuiSet "Status", "Caption", "Practice locally or submit the sample score."
End Sub

Sub StartRound_Click()
    meter = 0
    stepSize = 2
    playing = True
    GuiSet "Freeze", "Enabled", "1"
    GuiSet "Submit", "Enabled", "0"
    GuiSet "Points", "Caption", "Aim for the middle!"
    GuiSet "Status", "Caption", "Playing locally"
End Sub

Sub Tick_Timer()
    If Not playing Then Exit Sub
    meter = meter + stepSize
    If meter = 100 Or meter = 0 Then stepSize = -stepSize
    GuiSet "Needle", "Value", Str(meter)
End Sub

Sub Freeze_Click()
    If Not playing Then Exit Sub
    playing = False
    points = 1000 - 20 * Abs(50 - meter)
    GuiSet "Points", "Caption", Str(points) & " points   /   " & Str(meter) & " on the meter"
    GuiSet "Freeze", "Enabled", "0"
    If HostCan("server") Then GuiSet "Submit", "Enabled", "1"
    GuiSet "Status", "Caption", "Local result  /  Play again to improve"
End Sub

Sub Submit_Click()
    If playing Or Not HostCan("server") Then Exit Sub
    Dim payload As String = JsonSet("{}", "/points", Trim(Str(points)))
    Dim board As String = FinishJob(ServerCall("add_score", payload))
    If Not Completed() Then Exit Sub
    If JsonType(board, "") <> "array" Then
        GuiSet "Status", "Caption", "Server rejected score  /  " & Left(JsonGet(board, "/error"), 45)
        Exit Sub
    End If
    Dim ranks As String
    Dim i As Integer
    For i = 0 To 2
        If i < JsonCount(board, "") Then
            ranks = ranks & "#" & Trim(Str(i + 1)) & "     " & JsonGet(board, "/" & Trim(Str(i)) & "/points") & " points" & Chr(10)
        End If
    Next i
    GuiSet "Leaders", "Text", ranks
    GuiSet "Submit", "Enabled", "0"
    GuiSet "Status", "Caption", "Server leaderboard  /  Score saved"
End Sub
