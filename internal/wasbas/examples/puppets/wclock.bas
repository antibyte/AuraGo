' wclock.bas - the word clocks of the tale. Envelope is the silent mouth (the plan itself); SpeechClock follows the real
' voice: it starts when the voice is heard, runs at the tempo learned from the stretches already spoken, waits while the
' voice is silent, and is tied to the voice at every pause (a dip of the narration level) that matches a comma or stop of
' the plan. ShownWords tells how many words of the line are bright. voice.bas calls these once per frame.
Import util
Import tale

Public Dim lineT, vStart, clk, spd, lastAR, lastAP, lowRun As Double
Public Dim inDip, finalDip As Boolean
Public Dim nextB, dipB As Integer

' Envelope is the silent mouth: a pulse per syllable (about every 0.17 s) inside each word, a little different for each.
Public Function Envelope(t As Double) As Double
    Dim k, ns, s As Integer
    Dim d, ph As Double
    For k = 0 To nW - 1
        If t >= wT0(k) AndAlso t < wT1(k) Then
            d = wT1(k) - wT0(k)
            ns = Max(1, CInt(Int(d / 0.17 + 0.5)))
            ph = (t - wT0(k)) / d * ns
            s = CInt(Int(ph))
            Return Sqr(Sin(PI * (ph - s))) * (0.55 + 0.45 * ((k * 7 + s * 13) Mod 5) / 4.0)
        End If
    Next
    Return 0
End Function

' OnDip is called when the voice has been silent for 0.09 s: it ties the word clock to the plan's next pause when the
' dip fits it (within 1.1 s), learns the tempo of the voice from the stretch just spoken, and notes the final dip.
Sub OnDip()
    Dim m As Double
    Do While nextB < nB AndAlso clk > bT(nextB) + 1.0
        nextB += 1
    Loop
    dipB = -1
    If nextB < nB Then
        If Abs(clk - bT(nextB)) < 1.1 Then
            m = (bT(nextB) - lastAP) / Max(0.3, lineT - vStart - lowRun - lastAR)
            spd = Max(0.75, Min(1.35, 0.5 * spd + 0.5 * m))
            lastAR = lineT - vStart - lowRun
            lastAP = bT(nextB)
            clk = bT(nextB) + lowRun
            dipB = nextB
            nextB += 1
        End If
    ElseIf clk >= wT0(Max(0, nW - 2)) Then
        finalDip = True
    End If
End Sub

' SpeechClock moves the word clock of the line: it starts when the voice is heard, runs on at the learned tempo, stands
' still while the voice is silent (a pause or a slow synthesis), and is tied to the voice at every pause it can find.
Public Sub SpeechClock(lv As Double, dt As Double)
    If vStart < 0 Then
        If lv > 0.04 OrElse lineT > 4 Then
            vStart = lineT
            clk = wT0(0)
            lastAP = clk
        End If
        Exit Sub
    End If
    If lv < 0.1 Then
        lowRun += dt
        If lowRun > 0.09 Then
            If Not inDip Then
                inDip = True
                OnDip
            End If
            Exit Sub
        End If
    ElseIf inDip Then
        If dipB >= 0 Then
            clk = wT0(bW(dipB))
            lastAR = lineT - vStart
            lastAP = clk
        End If
        inDip = False
        lowRun = 0
    Else
        lowRun = 0
    End If
    clk += dt * spd
End Sub

' ShownWords counts the words that are bright: those the word clock has begun, never more than up to the next pause
' while the voice has not paused yet (for at most 0.9 s), and the last one only when the voice is done.
Public Function ShownWords() As Integer
    Dim k As Integer
    If finalDip Then Return nW
    If vStart < 0 Then Return 0
    Do While k < nW AndAlso wT0(k) <= clk
        k += 1
    Loop
    If nextB < nB AndAlso k > bW(nextB) AndAlso clk < bT(nextB) + 0.9 Then k = bW(nextB)
    Return Min(k, nW - 1)
End Function
