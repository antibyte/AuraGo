' galaxy.bas - the recipe that turns embeddings into a map, step by step. The model gives every text a vector of
' 3072 numbers. Fit follows the measured recipe: centre on the mean, keep the 16 strongest directions (PCA, through
' the n x n Gram matrix and the Jacobi eigen solver of jacobi.bas), scale each by variance^0.25, and compare every
' note with six anchor texts, one per sun: the dot product of the two reduced vectors, z-scored over the whole table and
' turned into shares by a softmax (map.bas places the notes with them; search ranks with Similarity). Without a model,
' words.bas does the job with word lists.
Import Notes
Import Jacobi
Public Const DIMV = 3072
Public Const NCOMP = 16
Public Const QROW = NTH + MAXN
Public Const SUNR = 5.0
Public Const TEMP = 0.1
Public Const ALPHA = 0.1
Public Const BETA = 0.5
Public Dim raw((NTH + MAXN + 1) * DIMV - 1) As Single
Dim mean(DIMV - 1) As Double
Dim cen(MAXN * DIMV - 1) As Double
Dim dirs(NCOMP * DIMV - 1) As Double
Dim lam(NCOMP - 1) As Double
Public Dim zn(MAXN * NCOMP - 1) As Double
Public Dim za(NTH * NCOMP - 1) As Double
Public Dim zq(NCOMP - 1) As Double
Public Dim p3m(NCOMP - 1) As Double
Public Dim p3d(3 * NCOMP - 1) As Double
Public Dim p3s(2) As Double
Public Dim fmu As Double, fsd As Double, kept As Integer
Public Dim nFit As Integer
Public Dim wt(MAXN * NTH - 1) As Double
Public Dim sunOf(MAXN - 1) As Integer
Public Dim px(MAXN - 1) As Double
Public Dim py(MAXN - 1) As Double
Public Dim pz(MAXN - 1) As Double
Public Dim sunV(17) As Double

' StoreVec copies an embedding into row r of raw (rows 0-5 are the anchors, then the notes, the last is the query).
Public Function StoreVec(r As Integer, v() As Single) As Boolean
    Dim d As Integer
    If UBound(v) + 1 <> DIMV Then Return False
    For d = 0 To DIMV - 1
        raw(r * DIMV + d) = v(d)
    Next
    Return True
End Function

Public Sub InitSuns()
    Dim i As Integer
    For i = 0 To 17
        sunV(i) = 0
    Next
    sunV(0) = 1: sunV(3) = -1: sunV(7) = 1: sunV(10) = -1: sunV(14) = 1: sunV(17) = -1
End Sub

' ProjectRow is the transform of the recipe: subtract the mean, take the dot product with each kept direction,
' divide by (eigenvalue / n)^0.25 and normalise to length 1. The result goes to dest, starting at off.
Public Sub ProjectRow(row As Integer, dest() As Double, off As Integer)
    Dim c As Integer, d As Integer, s As Double, len2 As Double
    For c = 0 To kept - 1
        s = 0
        For d = 0 To DIMV - 1
            s = s + (raw(row * DIMV + d) - mean(d)) * dirs(c * DIMV + d)
        Next
        s = s / Sqr(Sqr(lam(c) / nFit))
        dest(off + c) = s
        len2 = len2 + s * s
    Next
    len2 = Sqr(len2)
    If len2 = 0 Then len2 = 1
    For c = 0 To kept - 1
        dest(off + c) = dest(off + c) / len2
    Next
End Sub

Public Function UDot(a() As Double, ao As Integer, b() As Double, bo As Integer) As Double
    Dim c As Integer, s As Double
    For c = 0 To kept - 1
        s = s + a(ao + c) * b(bo + c)
    Next
    Return s
End Function

' Soften turns z-scores into soft memberships: softmax(z / 0.1). The result goes to out, starting at off.
Public Sub Soften(z() As Double, out() As Double, off As Integer)
    Dim t As Integer, mx As Double = z(0), sum As Double
    For t = 1 To NTH - 1
        mx = Max(mx, z(t))
    Next
    For t = 0 To NTH - 1
        out(off + t) = Exp((z(t) - mx) / TEMP)
        sum = sum + out(off + t)
    Next
    For t = 0 To NTH - 1
        out(off + t) = out(off + t) / sum
    Next
End Sub

' Fit learns the transform from the first n notes (their vectors are in raw rows NTH..); PlaceAll in map.bas then places them.
Public Sub Fit(n As Integer)
    Dim i As Integer, j As Integer, c As Integer, d As Integer, t As Integer, k As Integer
    Dim s As Double, sum As Double, sum2 As Double, nn As Double
    nFit = n
    ' 1. the mean of all note vectors, and every vector minus it
    For d = 0 To DIMV - 1
        mean(d) = 0
    Next
    For i = 0 To n - 1
        For d = 0 To DIMV - 1
            mean(d) = mean(d) + raw((NTH + i) * DIMV + d)
        Next
    Next
    For d = 0 To DIMV - 1
        mean(d) = mean(d) / n
    Next
    For i = 0 To n - 1
        For d = 0 To DIMV - 1
            cen(i * DIMV + d) = raw((NTH + i) * DIMV + d) - mean(d)
        Next
    Next
    ' 2. the n x n Gram matrix of the centred vectors, and its eigen decomposition
    For i = 0 To n - 1
        For j = i To n - 1
            s = 0
            For d = 0 To DIMV - 1
                s = s + cen(i * DIMV + d) * cen(j * DIMV + d)
            Next
            jg(i * MAXN + j) = s: jg(j * MAXN + i) = s
        Next
    Next
    Jacobi n
    ' 3. the strongest directions: a combination of the centred vectors, scaled to length 1
    kept = 0
    Unspend
    For c = 0 To Min(NCOMP, n - 1) - 1
        k = Strongest(n)
        If k < 0 OrElse jg(k * MAXN + k) < 0.000000001 Then Exit For
        lam(c) = jg(k * MAXN + k)
        s = 0
        For d = 0 To DIMV - 1
            dirs(c * DIMV + d) = 0
        Next
        For i = 0 To n - 1
            For d = 0 To DIMV - 1
                dirs(c * DIMV + d) = dirs(c * DIMV + d) + jv(i * MAXN + k) * cen(i * DIMV + d)
            Next
        Next
        For d = 0 To DIMV - 1
            s = s + dirs(c * DIMV + d) * dirs(c * DIMV + d)
        Next
        s = Sqr(s)
        For d = 0 To DIMV - 1
            dirs(c * DIMV + d) = dirs(c * DIMV + d) / s
        Next
        kept = kept + 1
    Next
    ' 4. transform the notes and the anchors the same way
    For i = 0 To n - 1
        ProjectRow NTH + i, zn, i * NCOMP
    Next
    For t = 0 To NTH - 1
        ProjectRow t, za, t * NCOMP
    Next
    ' 5. similarity to each anchor, then one mean and spread over the whole n x 6 table
    For i = 0 To n - 1
        For t = 0 To NTH - 1
            s = UDot(zn, i * NCOMP, za, t * NCOMP)
            sum = sum + s
        Next
    Next
    nn = n * NTH
    fmu = sum / nn
    For i = 0 To n - 1
        For t = 0 To NTH - 1
            s = UDot(zn, i * NCOMP, za, t * NCOMP) - fmu
            sum2 = sum2 + s * s
        Next
    Next
    fsd = Sqr(sum2 / nn)
    If fsd = 0 Then fsd = 1
    ' 6. the first three axes of the processed notes, each scaled to unit spread
    FitAxes n
End Sub

Public Sub FitAxes(n As Integer)
    Dim i As Integer, a As Integer, b As Integer, c As Integer, k As Integer
    Dim s As Double, sd As Double
    Unspend
    For c = 0 To kept - 1
        p3m(c) = 0
        For i = 0 To n - 1
            p3m(c) = p3m(c) + zn(i * NCOMP + c) / n
        Next
    Next
    For a = 0 To kept - 1
        For b = a To kept - 1
            s = 0
            For i = 0 To n - 1
                s = s + (zn(i * NCOMP + a) - p3m(a)) * (zn(i * NCOMP + b) - p3m(b))
            Next
            jg(a * MAXN + b) = s: jg(b * MAXN + a) = s
        Next
    Next
    Jacobi kept
    For a = 0 To 2
        k = Strongest(kept)
        sd = 0
        For c = 0 To kept - 1
            p3d(a * NCOMP + c) = jv(c * MAXN + k)
        Next
        For i = 0 To n - 1
            s = 0
            For c = 0 To kept - 1
                s = s + (zn(i * NCOMP + c) - p3m(c)) * p3d(a * NCOMP + c)
            Next
            sd = sd + s * s
        Next
        p3s(a) = Sqr(sd / n)
        If p3s(a) = 0 Then p3s(a) = 1
    Next
End Sub
