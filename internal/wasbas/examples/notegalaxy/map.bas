' map.bas - the map: where a note sits and how a search finds notes. A note's similarities to the six anchors are
' z-scored with the frozen mean and spread of the fit, softened into memberships, and the position is the membership-
' weighted mix of the suns plus a small offset along the note's own first three axes. Search ranks by the processed
' cosine (Similarity) plus half of the shared-sun term.
Import Notes
Import Galaxy
Public Dim hitIdx(2) As Integer
Public Dim hitN As Integer
Public Dim detTheme As Integer
Public Dim wq(NTH - 1) As Double
Dim zt(NTH - 1) As Double
Dim st(NTH - 1) As Double

' PlaceFrom puts note i on the map. Its similarities to the suns are z-scored with the frozen mean and spread,
' softened into memberships, and the position is the membership-weighted mix of the suns plus 0.1 times the
' note's own first three axes (scaled to unit spread). The sun it belongs to is the most similar anchor.
Public Sub PlaceFrom(i As Integer)
    Dim t As Integer, a As Integer, best As Integer, s As Double, ax As Double
    For t = 0 To NTH - 1
        s = UDot(zn, i * NCOMP, za, t * NCOMP)
        st(t) = s
        zt(t) = (s - fmu) / fsd
        If st(t) > st(best) Then best = t
    Next
    Soften zt, wt, i * NTH
    sunOf(i) = best
    px(i) = 0: py(i) = 0: pz(i) = 0
    For t = 0 To NTH - 1
        px(i) = px(i) + wt(i * NTH + t) * sunV(t * 3)
        py(i) = py(i) + wt(i * NTH + t) * sunV(t * 3 + 1)
        pz(i) = pz(i) + wt(i * NTH + t) * sunV(t * 3 + 2)
    Next
    For a = 0 To 2
        ax = 0
        For t = 0 To kept - 1
            ax = ax + (zn(i * NCOMP + t) - p3m(t)) * p3d(a * NCOMP + t)
        Next
        ax = ax / p3s(a) * ALPHA
        If a = 0 Then px(i) = px(i) + ax
        If a = 1 Then py(i) = py(i) + ax
        If a = 2 Then pz(i) = pz(i) + ax
    Next
End Sub

' PlaceAll places the first n notes after a fit.
Public Sub PlaceAll(n As Integer)
    Dim i As Integer
    For i = 0 To n - 1
        PlaceFrom i
    Next
End Sub

' AddNote places a new note with the frozen transform: the suns and the fit stay as they are.
Public Sub AddNote(i As Integer)
    ProjectRow NTH + i, zn, i * NCOMP
    PlaceFrom i
End Sub

' Search scores every placed note against the query in raw row QROW: the processed cosine (Similarity) plus 0.5
' times how much the query and the note belong to the same suns. It keeps the three best in hitIdx.
Public Sub Search(n As Integer)
    Dim t As Integer, j As Integer, c As Integer, m As Double
    Dim q(NCOMP - 1) As Single, v(NCOMP - 1) As Single
    Dim sc(MAXN - 1) As Double
    ProjectRow QROW, zq, 0
    For t = 0 To NTH - 1
        zt(t) = (UDot(zq, 0, za, t * NCOMP) - fmu) / fsd
    Next
    detTheme = 0
    For t = 1 To NTH - 1
        If zt(t) > zt(detTheme) Then detTheme = t
    Next
    Soften zt, wq, 0
    For c = 0 To kept - 1
        q(c) = CSng(zq(c))
    Next
    For j = 0 To n - 1
        For c = 0 To kept - 1
            v(c) = CSng(zn(j * NCOMP + c))
        Next
        m = 0
        For t = 0 To NTH - 1
            m = m + wq(t) * wt(j * NTH + t)
        Next
        sc(j) = Similarity(q, v) + BETA * m
    Next
    TopThree sc, n
End Sub

Public Sub TopThree(sc() As Double, n As Integer)
    Dim j As Integer, k As Integer, best As Integer
    hitN = Min(3, n)
    For k = 0 To hitN - 1
        best = -1
        For j = 0 To n - 1
            If best < 0 OrElse sc(j) > sc(best) Then
                If Not Taken(j, k) Then best = j
            End If
        Next
        hitIdx(k) = best
    Next
End Sub

Public Function Taken(j As Integer, k As Integer) As Boolean
    Dim i As Integer
    For i = 0 To k - 1
        If hitIdx(i) = j Then Return True
    Next
    Return False
End Function
