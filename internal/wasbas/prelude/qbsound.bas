' qbsound.bas: SOUND and PLAY of QB files (P4b-28, P4c Part H). The parser
' turns SOUND f, ticks into __QbSound and PLAY s into __QbPlay (ast.QBCallStmt
' with ast.QBNeedSound). Both queue square-wave tones with the Sound builtin
' (wb_snd.tone); rests and articulation gaps are tones of frequency 0. In MF
' mode (the default) they then wait with Sleep for the total length; in MB mode
' they return at once. The file is modern BASIC: every procedure is Private and
' uses only __Raise and modern builtins.

' The PLAY state lasts for the whole run. Every value is zero until __QsStart
' sets the defaults T120 L4 O4 MN MF on first use.
Private qsReady As Boolean
Private qsTempo As Integer  ' T: quarter notes per minute, 32-255
Private qsLength As Integer ' L: the default note is a 1/L note, 1-64
Private qsOctave As Integer ' O: 0-6; octave 3 starts at middle C
Private qsArt As Integer    ' eighths of a note that sound: MN 7, ML 8, MS 6
Private qsBack As Boolean   ' MB True, MF False

Private Sub __QsStart()
    If Not qsReady Then
        qsReady = True
        qsTempo = 120
        qsLength = 4
        qsOctave = 4
        qsArt = 7
        qsBack = False
    End If
End Sub

' __QsTone queues freq Hz for ms (>= 0) ms as tones of at most 10000 ms.
Private Sub __QsTone(freq As Double, ms As Long)
    Dim remain As Long = ms
    Do While remain > 10000
        Sound freq, 10000, 0
        remain = remain - 10000
    Loop
    If remain > 0 Then Sound freq, CInt(remain), 0
End Sub

' __QsWait sleeps ms in MF mode, in chunks of 1e9 ms; in MB mode it returns.
Private Sub __QsWait(ms As Long)
    Dim remain As Long = ms
    If qsBack Then remain = 0
    Do While remain > 1000000000
        Sleep 1000000000
        remain = remain - 1000000000
    Loop
    If remain > 0 Then Sleep CInt(remain)
End Sub

' SOUND f, ticks: ms = round(ticks * 1000 / 18.2) = Int(ticks * 5000 / 91 + 0.5),
' and 0 ms queues nothing. A frequency below 37 (or NaN) or ticks outside
' 0..65535 raise 5; a frequency above 20000 Hz is silence.
Private Sub __QbSound(freq As Double, ticks As Double)
    Dim f As Double = freq
    Dim ms As Long
    __QsStart
    If Not (freq >= 37) OrElse Not (ticks >= 0 AndAlso ticks <= 65535) Then __Raise(5)
    If freq > 20000 Then f = 0
    ms = CLng(Int(ticks * 5000 / 91 + 0.5))
    If ms > 0 Then
        __QsTone f, ms
        __QsWait ms
    End If
End Sub

' __QsNum reads the decimal number at p and moves p past it; -1 when there is
' none. Values above 999999 stop growing, so a range check rejects them.
Private Function __QsNum(s As String, ByRef p As Integer) As Integer
    Dim v As Integer = -1
    Dim d As Integer
    Do While p <= Len(s)
        d = Asc(Mid(s, p, 1)) - 48
        If d < 0 OrElse d > 9 Then Exit Do
        If v < 0 Then v = 0
        If v < 100000 Then v = v * 10 + d
        p = p + 1
    Loop
    Return v
End Function

' __QsDots counts the dots at p and moves p past them.
Private Function __QsDots(s As String, ByRef p As Integer) As Integer
    Dim n As Integer = 0
    Do While p <= Len(s) AndAlso Mid(s, p, 1) = "."
        n = n + 1
        p = p + 1
    Loop
    Return n
End Function

' __QsFull is the length of a 1/size note: 240000 / (T * size) ms, times 1.5
' per dot. A note longer than one hour (3600000 ms) raises 5.
Private Function __QsFull(size As Integer, dots As Integer) As Double
    Dim ms As Double = 240000 / (qsTempo * size)
    Dim i As Integer
    For i = 1 To dots
        ms = ms * 1.5
        If ms > 3600000 Then __Raise(5)
    Next
    Return ms
End Function

' __QsNote queues note n (1-84) for round(full * qsArt / 8) ms and a rest up to
' round(full); n = 0 is a rest of round(full). It returns round(full).
Private Function __QsNote(n As Integer, full As Double) As Long
    Dim fullMs As Long = CLng(Int(full + 0.5))
    Dim onMs As Long
    If n = 0 Then
        __QsTone 0, fullMs
    Else
        onMs = CLng(Int(full * qsArt / 8 + 0.5))
        __QsTone Int(440 * 2 ^ ((n - 46) / 12) + 0.5), onMs
        If fullMs > onMs Then __QsTone 0, fullMs - onMs
    End If
    Return fullMs
End Function

' PLAY mml: the commands of Part 0 P4b-28. Spaces are skipped and lower case is
' upper case. Any other character, X and = included, raises 5, and so does a
' number out of range; tones already queued stay queued and PLAY does not wait
' then. The MB or MF mode in effect at the end of the string decides the wait.
Private Sub __QbPlay(mml As String)
    Dim s As String = Replace(UCase(mml), " ", "")
    Dim p As Integer = 1
    Dim c As String
    Dim n As Integer
    Dim v As Integer
    Dim total As Long = 0
    __QsStart
    Do While p <= Len(s)
        c = Mid(s, p, 1)
        p = p + 1
        Select Case c
            Case "A", "B", "C", "D", "E", "F", "G"
                ' C is note 1 of octave 0, so O4 C is N49 and O3 A is N46 (440 Hz).
                n = qsOctave * 12 + InStr("C D EF G A B", c)
                c = Mid(s, p, 1)
                If c = "+" OrElse c = "#" Then
                    n = n + 1
                    p = p + 1
                ElseIf c = "-" Then
                    n = n - 1
                    p = p + 1
                End If
                v = __QsNum(s, p)
                If v < 0 Then v = qsLength
                If v < 1 OrElse v > 64 OrElse n < 1 OrElse n > 84 Then __Raise(5)
                total = total + __QsNote(n, __QsFull(v, __QsDots(s, p)))
            Case "N"
                n = __QsNum(s, p)
                If n < 0 OrElse n > 84 Then __Raise(5)
                total = total + __QsNote(n, __QsFull(qsLength, __QsDots(s, p)))
            Case "P"
                v = __QsNum(s, p)
                If v < 1 OrElse v > 64 Then __Raise(5)
                total = total + __QsNote(0, __QsFull(v, __QsDots(s, p)))
            Case "O"
                v = __QsNum(s, p)
                If v < 0 OrElse v > 6 Then __Raise(5)
                qsOctave = v
            Case "<"
                If qsOctave > 0 Then qsOctave = qsOctave - 1
            Case ">"
                If qsOctave < 6 Then qsOctave = qsOctave + 1
            Case "L"
                v = __QsNum(s, p)
                If v < 1 OrElse v > 64 Then __Raise(5)
                qsLength = v
            Case "T"
                v = __QsNum(s, p)
                If v < 32 OrElse v > 255 Then __Raise(5)
                qsTempo = v
            Case "M"
                c = Mid(s, p, 1)
                p = p + 1
                If c = "F" Then
                    qsBack = False
                ElseIf c = "B" Then
                    qsBack = True
                ElseIf c = "N" Then
                    qsArt = 7
                ElseIf c = "L" Then
                    qsArt = 8
                ElseIf c = "S" Then
                    qsArt = 6
                Else
                    __Raise(5)
                End If
            Case Else
                __Raise(5)
        End Select
    Loop
    __QsWait total
End Sub
