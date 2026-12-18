' parallel_copies: chunks work on copies of module-level objects on one core and on many, a failed loop leaves Rnd alone, loop counts at the Long limits
Class Counter
    Public n As Integer
    Function Bump() As Integer
        Dim x = Me
        x.n = x.n + 1
        Return x.n
    End Function
End Class
Class Tally
    Public cells(3) As Integer
    Function Hit(i As Integer) As Integer
        Dim x = Me
        x.cells(i And 3) += 1
        Return x.cells(i And 3)
    End Function
End Class
Function Check(y As Integer) As Double
    Dim r As Double = Rnd()
    If y = 5 Then Return 1 \ (y - y)
    Return r
End Function
Dim c As New Counter
Dim tl As New Tally
Dim y As Integer
Dim v As Long
Dim pass As Integer
Dim acc As Long
Dim tsum As Long
Dim dsum As Double
Dim cnt As Integer
Dim cnt2 As Integer
Dim first As Double
Dim after As Double
c.n = 5
For pass = 1 To 2
    If pass = 1 Then UseCores 1 Else UseCores CpuCount()
    acc = 0
    tsum = 0
    Parallel For y = 1 To 100
        acc += c.Bump()
    Next
    Parallel For y = 1 To 10
        tsum += tl.Hit(y)
    Next
    Print "pass " & pass & " bump " & acc & " n " & c.n & " tally " & tsum & " cells " & (tl.cells(0) + tl.cells(1) + tl.cells(2) + tl.cells(3))
    Randomize 7
    first = Rnd()
    Randomize 7
    Try
        Parallel For y = 1 To 20
            dsum += Check(y)
        Next
    Catch e As RuntimeError
        Print "failed " & e.Number
    End Try
    after = Rnd()
    Print "rnd " & (first = after)
    cnt = 0
    Parallel For v = -9223372036854775807 To 1 Step 4611686018427387904
        cnt += 1
    Next
    cnt2 = 0
    Parallel For v = 9223372036854775807 To -1 Step (-9223372036854775807 - 1)
        cnt2 += 1
    Next
    Print "long " & cnt & " min " & cnt2
Next
