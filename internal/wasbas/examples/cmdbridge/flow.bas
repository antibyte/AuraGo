' flow.bas - the way of one line through the bridge, like probe-speech/bridge.mjs: Prepare cuts it into parts, then for each part
' the exact verb table goes first, then the AI model (StartUnderstand, polled while the picture keeps moving), and a part the model
' leaves without an action goes to the loose verb table. Without a model (error 92) the banner says so once and the verb tables
' read every part, so the bridge is complete without AI. /dry shows what was understood and acts on nothing.
' Each part prints one line: > part | verb, ai or none | actions (with "dry" in front in dry mode).
Import Words
Import Orders
Import Deck
Import Voice
Public Dim np As Integer, pi As Integer
Public Dim thinking As Boolean, aiOff As Boolean, asked As Boolean, helpOn As Boolean
Dim job As Job(Of Understanding)
Dim u As Understanding
Dim thinkF As Integer, slowF As Integer, stopped As Boolean, spoken As Boolean, r0 As Integer

' LineBusy is True while a line still has parts to read.
Public Function LineBusy() As Boolean
    Return thinking OrElse pi < np
End Function

' Finish prints the transcript line of a part and fills the source chips; way is 1 verb table, 2 AI, 0 nothing understood.
Sub Finish(p As String, way As Integer)
    Dim a As String = actLog, name As String = "verb"
    If a = "" Then a = "none"
    If way = 2 Then name = "ai"
    If way = 0 Then name = "none"
    srcWay = way
    If spoken Then srcFrom = 1 Else srcFrom = 0
    If way = 0 Then Tell Tx("I do not understand. Try: course 270, warp 5, shields 80, hail the nautilus.", "Das verstehe ich nicht. Versuche: kurs 270, warp 5, schilde 80, rufe die nautilus."), 3
    If dry Then Print "dry > " & p & " | " & name & " | " & a Else Print "> " & p & " | " & name & " | " & a
End Sub

' StartPart reads one part: the exact verb table first, then the model (or the loose table without one).
Sub StartPart(p As String)
    Dim h As Boolean
    actLog = ""
    segShip = partShip(pi)
    r0 = refusedN
    If Classic(p, partShip(pi), True) Then Finish p, 1: Exit Sub
    If aiOff Then
        h = Classic(p, partShip(pi), False)
        If h Then Finish p, 1 Else Finish p, 0
        Exit Sub
    End If
    curPart = p
    job = StartUnderstand(p, Course, Speed, Shields, Hail)
    thinking = True
    asked = True
    thinkF = 0
    slowF = 0
    stopped = False
End Sub

' FinishAi reads the answer. Reading Result runs the Tool Subs of the calls the model made and the checks passed.
Sub FinishAi(p As String)
    Dim ok As Boolean, way As Integer = 2, handled As Boolean, answered As Boolean
    Try
        u = job.Result
        ok = True
    Catch e As RuntimeError
        If e.Number = 92 Then
            If banner = "" Then banner = "AI model not available: classic orders"
            aiOff = True
        ElseIf stopped Then
            Tell "The AI took too long and was stopped; the verb table takes over.", 3
        ElseIf AiReason() = "" Then
            Tell "The AI failed; the verb table takes over.", 3
        Else
            Tell "The AI stumbled (" & AiReason() & "); the verb table takes over.", 3
        End If
    End Try
    If ok Then
        conf = AiConfidence()
        confOn = True
        answered = u.Calls.Count > 0 OrElse u.Rejected > 0
        If u.Rejected > 0 AndAlso actLog = "" Then
            Tell "The AI's answer was refused: a value out of range or an unknown tool.", 3
            callA = "refused": callB = "": callBad = True
        End If
    End If
    handled = actLog <> "" OrElse refusedN > r0 OrElse (answered AndAlso u.Rejected > 0)
    If Not handled Then
        handled = Classic(p, partShip(pi), False)
        If handled Then way = 1 Else way = 0
        If answered Then way = 2
    End If
    Finish p, way
End Sub

' Pump moves a line along: it starts the next part, and finishes the one whose Job is done.
Public Sub Pump()
    Do
        If thinking Then
            thinkF = thinkF + 1
            If AiReady() Then slowF = slowF + 1
            If slowF > 1800 Then stopped = True: job.Cancel
            If thinkF < 2 OrElse Not job.Done Then Exit Sub
            FinishAi parts(pi)
            thinking = False
            pi = pi + 1
        ElseIf pi < np Then
            StartPart parts(pi)
            If Not thinking Then pi = pi + 1
        Else
            Exit Sub
        End If
    Loop
End Sub

' ShowHelp opens the help page.
Public Sub ShowHelp()
    helpOn = True
    Print "SWITCH help"
End Sub

' Meta handles the lines that are no orders: /dry, /help and the three voice switches.
Sub Meta(t As String)
    Dim c As String = LCase(Trim(t))
    If c = "/dry" Then
        dry = Not dry
        If dry Then Tell "Dry run: I show what I understood, and nothing happens.", 0 Else Tell "Dry run off: your orders act again.", 0
    ElseIf c = "/help" OrElse c = "h" OrElse c = "?" Then
        ShowHelp
    ElseIf c = "/voice" OrElse c = "v" Then
        ToggleVoice
    ElseIf c = "/hint" OrElse c = "g" Then
        CycleHint
    ElseIf c = "/confirm" OrElse c = "k" Then
        ToggleConfirm
    Else
        Tell "Try /dry, /help, /voice, /hint or /confirm.", 0
    End If
End Sub

' Submit sends one line into the pipeline; fromVoice marks a line that was heard.
Public Sub Submit(ln As String, fromVoice As Boolean)
    Dim t As String = Trim(ln)
    If t = "" Then Exit Sub
    callA = "": callB = ""
    If Not fromVoice Then Tell "> " & t, 1
    If Not fromVoice AndAlso (Left(t, 1) = "/" OrElse Len(t) = 1) Then
        Meta t
        Exit Sub
    End If
    lineDe = IsGerman(t)
    spoken = fromVoice
    np = Prepare(t, fromVoice)
    pi = 0
    If np = 0 Then Tell "I do not understand.", 3
End Sub
