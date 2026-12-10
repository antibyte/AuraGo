' spectralnorm: spectral norm of the N x N matrix A(i, j) = 1 / ((i + j) * (i + j + 1) / 2 + i + 1); prints Int(norm * 1e9)
Const N = 1000

Function EvalA(i As Integer, j As Integer) As Double
    Return 1.0 / ((i + j) * (i + j + 1) \ 2 + i + 1)
End Function

Sub MultiplyAv(src() As Double, dst() As Double)
    Dim i As Integer
    Dim j As Integer
    Dim acc As Double
    For i = 0 To N - 1
        acc = 0
        For j = 0 To N - 1
            acc += EvalA(i, j) * src(j)
        Next
        dst(i) = acc
    Next
End Sub

Sub MultiplyAtv(src() As Double, dst() As Double)
    Dim i As Integer
    Dim j As Integer
    Dim acc As Double
    For i = 0 To N - 1
        acc = 0
        For j = 0 To N - 1
            acc += EvalA(j, i) * src(j)
        Next
        dst(i) = acc
    Next
End Sub

Sub MultiplyAtAv(src() As Double, dst() As Double, tmp() As Double)
    MultiplyAv src, tmp
    MultiplyAtv tmp, dst
End Sub

Dim uVec(N - 1) As Double
Dim vVec(N - 1) As Double
Dim tVec(N - 1) As Double
Dim k As Integer
For k = 0 To N - 1
    uVec(k) = 1
Next
For k = 1 To 10
    MultiplyAtAv uVec, vVec, tVec
    MultiplyAtAv vVec, uVec, tVec
Next
Dim vBv As Double = 0
Dim vv As Double = 0
For k = 0 To N - 1
    vBv += uVec(k) * vVec(k)
    vv += vVec(k) * vVec(k)
Next
Print CLng(Int(Sqr(vBv / vv) * 1e9))
