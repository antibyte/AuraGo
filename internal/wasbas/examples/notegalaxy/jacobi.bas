' jacobi.bas - the eigen solver of the recipe: Jacobi rotations on a symmetric matrix. The matrix lives in jg and the
' eigenvectors come out as the columns of jv (both with a row stride of MAXN). Strongest then hands out the
' eigenvalues from the largest down.
Import Notes
Public Dim jg(MAXN * MAXN - 1) As Double
Public Dim jv(MAXN * MAXN - 1) As Double
Dim spent(MAXN - 1) As Integer

' Jacobi finds all eigenvalues (diagonal of jg) and eigenvectors (columns of jv) of the symmetric n x n matrix jg.
Public Sub Jacobi(n As Integer)
    Dim i As Integer, p As Integer, q As Integer, k As Integer, sweep As Integer
    Dim app As Double, aqq As Double, apq As Double, th As Double, t As Double, c As Double, s As Double
    Dim x As Double, y As Double, off As Double, tot As Double
    For i = 0 To n * MAXN
        jv(i) = 0
    Next
    For i = 0 To n - 1
        jv(i * MAXN + i) = 1
    Next
    For sweep = 1 To 40
        off = 0: tot = 0
        For p = 0 To n - 1
            tot = tot + jg(p * MAXN + p) * jg(p * MAXN + p)
            For q = p + 1 To n - 1
                off = off + jg(p * MAXN + q) * jg(p * MAXN + q)
            Next
        Next
        If off <= 1E-24 * tot Then Exit For
        For p = 0 To n - 2
            For q = p + 1 To n - 1
                apq = jg(p * MAXN + q)
                app = jg(p * MAXN + p): aqq = jg(q * MAXN + q)
                If Abs(apq) > 1E-18 * (Abs(app) + Abs(aqq)) Then
                    th = (aqq - app) / (2 * apq)
                    If th >= 0 Then t = 1 / (th + Sqr(th * th + 1)) Else t = -1 / (-th + Sqr(th * th + 1))
                    c = 1 / Sqr(t * t + 1): s = t * c
                    For k = 0 To n - 1
                        x = jg(k * MAXN + p): y = jg(k * MAXN + q)
                        jg(k * MAXN + p) = c * x - s * y: jg(k * MAXN + q) = s * x + c * y
                    Next
                    For k = 0 To n - 1
                        x = jg(p * MAXN + k): y = jg(q * MAXN + k)
                        jg(p * MAXN + k) = c * x - s * y: jg(q * MAXN + k) = s * x + c * y
                    Next
                    For k = 0 To n - 1
                        x = jv(k * MAXN + p): y = jv(k * MAXN + q)
                        jv(k * MAXN + p) = c * x - s * y: jv(k * MAXN + q) = s * x + c * y
                    Next
                End If
            Next
        Next
    Next
End Sub

Public Function Strongest(n As Integer) As Integer
    Dim i As Integer, best As Integer = -1, b As Double
    For i = 0 To n - 1
        If spent(i) = 0 Then
            If best < 0 OrElse jg(i * MAXN + i) > b Then best = i: b = jg(i * MAXN + i)
        End If
    Next
    If best >= 0 Then spent(best) = 1
    Return best
End Function

Public Sub Unspend()
    Dim i As Integer
    For i = 0 To MAXN - 1
        spent(i) = 0
    Next
End Sub
