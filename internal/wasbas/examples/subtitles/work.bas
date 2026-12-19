' work.bas - the transcription jobs, one at a time. StartTranscribe never waits; Pump polls Job.Done every frame and
' reads the Result of the finished job, so the job's place is freed. Error 92 (no model) switches the demo to its
' prepared subtitles for good; any other error shows AiReason() in the banner and the demo goes on.
' Model output is display text: the words are cut to 40, nothing a model says becomes a file name or an index.
Import Clips
Public Dim aiOff As Boolean, asked As Boolean, banner As String, running As Integer = -1
Public Dim hintIdx As Integer, fresh As Integer = -1
Public Dim measuring As Boolean, mWer(MAXC - 1) As Double, mHit(MAXC - 1) As Boolean
Dim job As Job(Of Transcript)
Dim queue(MAXC) As Integer, qn As Integer, t0 As Integer
Dim hints(7) As String

Public Function HintName() As String
    Return hints(hintIdx)
End Function

Public Sub InitWork()
    hints(0) = "auto": hints(1) = "en": hints(2) = "de": hints(3) = "fr": hints(4) = "es": hints(5) = "it": hints(6) = "nl": hints(7) = "pl"
End Sub

Public Sub NextHint()
    hintIdx = (hintIdx + 1) Mod 8
End Sub

' Enqueue puts a card in the queue unless it is queued or running already. It returns False when nothing was added.
Public Function Enqueue(c As Integer) As Boolean
    If aiOff OrElse aState(c) = 1 OrElse aState(c) = 2 OrElse cSnd(c) = 0 Then Return False
    aState(c) = 1
    queue(qn) = c: qn = qn + 1
    Return True
End Function

Sub Drop()
    Dim i As Integer
    For i = 0 To nClips
        If aState(i) = 1 OrElse aState(i) = 2 Then aState(i) = 0
    Next
    qn = 0: running = -1
End Sub

Sub FailAll(number As Integer)
    If number = 92 Then
        aiOff = True
        banner = "AI model not available: prepared subtitles"
    Else
        banner = "AI request failed (" & AiReason() & ")"
    End If
    If measuring Then
        measuring = False
        If number = 92 Then Print "MEASURE unavailable: AI model missing" Else Print "MEASURE stopped: AI request failed"
    End If
    Drop
End Sub

Sub Begin(c As Integer)
    Dim lang As String = ""
    If c = YOU AndAlso hintIdx > 0 Then lang = hints(hintIdx)
    asked = True
    running = c: aState(c) = 2: t0 = Millisecs()
    Try
        job = StartTranscribe(cSnd(c), lang)
    Catch e As RuntimeError
        FailAll e.Number
    End Try
End Sub

' Store copies a finished Transcript into the card's AI arrays (display text only) and compares it.
Sub Store(c As Integer, t As Transcript, ms As Integer)
    Dim i As Integer, n As Integer = Min(t.Words.Count, MAXW), m As Integer
    aN(c) = n
    aLang(c) = Left(t.Language, 3)
    aFull(c) = t.Text
    aMs(c) = ms
    For i = 0 To n - 1
        aTxt(c * MAXW + i) = Left(t.Words.Item(i).Text, 24)
        aSt(c * MAXW + i) = t.Words.Item(i).Start
        aEn(c * MAXW + i) = Max(t.Words.Item(i).Finish, t.Words.Item(i).Start + 0.05)
        aP(c * MAXW + i) = t.Words.Item(i).Probability
        aBad(c * MAXW + i) = False
    Next
    If c <> YOU Then Compare c
    aState(c) = 3
    fresh = c
    If c = YOU Then
        Print "TRANSCRIBE you ms=" & ms & " detected=" & aLang(c) & " words=" & n & " text=" & aFull(c)
    Else
        Print "TRANSCRIBE " & cLang(c) & " ms=" & ms & " detected=" & aLang(c) & " words=" & n & " match=" & CInt(aMatch(c))
        If aLang(c) = cLang(c) Then m = 1
        mHit(c) = (m = 1)
        mWer(c) = aWer(c)
    End If
End Sub

' Pump is called every frame. It starts the next queued card when nothing runs and collects a finished job.
Public Sub Pump()
    Dim t As Transcript, c As Integer, k As Integer
    If running < 0 AndAlso qn > 0 Then
        c = queue(0)
        For k = 1 To qn - 1
            queue(k - 1) = queue(k)
        Next
        qn = qn - 1
        Begin c
        Exit Sub
    End If
    If running < 0 Then Exit Sub
    If Not job.Done Then Exit Sub
    c = running
    running = -1
    Try
        t = job.Result
        Store c, t, Millisecs() - t0
    Catch e As RuntimeError
        If e.Number = 92 Then aState(c) = 0 Else aState(c) = 4
        FailAll e.Number
    End Try
    If measuring AndAlso qn = 0 AndAlso running < 0 Then Finish
End Sub

' StartMeasure queues the seven clips for the M key.
Public Sub StartMeasure()
    Dim c As Integer
    measuring = True
    For c = 0 To nClips - 1
        ' The card that is running keeps its job: resetting it would queue it a second time.
        If aState(c) <> 2 Then
            mHit(c) = False: mWer(c) = 0
            aState(c) = 0
            Enqueue c
        End If
    Next
End Sub

' Finish prints one line per clip and the summary of the M key.
Sub Finish()
    Dim c As Integer, k As Integer, i As Integer, j As Integer, v(MAXC) As Double, tmp As Double, med As Double, n As Integer
    measuring = False
    For c = 0 To nClips - 1
        If aState(c) = 3 Then
            Print "M " & cLang(c) & " detected=" & aLang(c) & " words=" & aN(c) & " wer=" & CInt(aWer(c) * 10) / 10 & " ms=" & aMs(c) & " text=" & aFull(c)
            v(n) = aWer(c): n = n + 1
            If mHit(c) Then k = k + 1
        End If
    Next
    If n = 0 Then Exit Sub
    For i = 0 To n - 2
        For j = i + 1 To n - 1
            If v(j) < v(i) Then tmp = v(i): v(i) = v(j): v(j) = tmp
        Next
    Next
    med = v(n \ 2)
    If n Mod 2 = 0 Then med = (v(n \ 2 - 1) + v(n \ 2)) / 2
    Print "MEASURE wer_median=" & CInt(med * 10) / 10 & " detect=" & k & "/" & n
End Sub
