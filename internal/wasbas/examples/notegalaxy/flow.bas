' flow.bas - what happens when you act: select a note, add a note, search, refit. A note you type or a search is a
' StartEmbed Job like the first 54; PumpPending polls it once per frame and, when it is done, places the note with
' the frozen transform (AddNote) or ranks the notes (Search) and flies the camera to the top three.
Import Notes
Import Galaxy
Import Map
Import Words
Import Scene
Import Layout
Import Camera
Public Dim ft As Integer, stage As Integer, aiOff As Boolean, nReady As Integer, refitAt As Integer
Public Dim pend As Job(Of Single()), pendKind As Integer, pendNote As Integer
Public Dim sel As Integer = -1, hitsOn As Boolean, query As String
Public Dim helpOn As Boolean, typing As Integer, buf As String
Public Dim notice As String, noticeT As Integer

Public Sub Notify(text As String)
    notice = text
    noticeT = ft + 90
End Sub

' Refit learns the transform again from all notes; the suns stay, the stars glide to their new places.
Public Sub Refit()
    Dim i As Integer
    Fit nReady
    PlaceAll nReady
    For i = 0 To nReady - 1
        If noteKey(i) Then PlaceKeyword i
        PlaceStar i, ft, 0
    Next
    refitAt = nReady + nReady \ 2
    Notify "The map was refitted: stars move, the suns stay."
End Sub

Public Sub Choose(i As Integer)
    sel = i
    hitsOn = False
    If i >= 0 Then CameraGoal YawNow(), 0.34, 15, tgx(i), tgy(i), tgz(i)
End Sub

Public Sub StepNote(d As Integer)
    If nReady = 0 Then Exit Sub
    Dim k As Integer = 0
    If sel >= 0 Then k = (sel + d + nReady) Mod nReady
    Choose k
End Sub

' SameSun jumps to the next note of the same sun as the selected one.
Public Sub SameSun(d As Integer)
    Dim i As Integer, k As Integer
    If sel < 0 Then StepNote 1: Exit Sub
    For k = 1 To nReady - 1
        i = (sel + d * k + nReady * 2) Mod nReady
        If sunOf(i) = sunOf(sel) Then Choose i: Exit Sub
    Next
End Sub

' SubmitNote adds your own note: embedded in the background, then placed with the frozen transform.
Public Sub SubmitNote(text As String)
    Dim i As Integer = nNotes
    If i >= MAXN Then Notify "The galaxy is full (" & MAXN & " notes).": Exit Sub
    noteText(i) = text: noteMeant(i) = -1: noteKey(i) = False
    nNotes = nNotes + 1
    SpawnStar i
    If aiOff Then
        PlaceKeyword i
        PlaceStar i, ft, 0
        nReady = nNotes
        Choose i
    Else
        pend = StartEmbed(text): pendKind = 1: pendNote = i
        Notify "Embedding your note ..."
    End If
End Sub

Public Sub SubmitQuery(text As String)
    query = text
    If aiOff Then
        SearchWords text, nReady
        ShowHits
    Else
        pend = StartEmbed(text): pendKind = 2
        Notify "Embedding your search ..."
    End If
End Sub

Public Sub ShowHits()
    Dim k As Integer, x As Double, y As Double, z As Double, r As Double, th As String = "none", hl As String
    If hitN = 0 Then Exit Sub
    hitsOn = True: sel = -1
    For k = 0 To hitN - 1
        x = x + tgx(hitIdx(k)) / hitN: y = y + tgy(hitIdx(k)) / hitN: z = z + tgz(hitIdx(k)) / hitN
    Next
    ' the view looks at the hits, shifted a little towards their sun so that the sun stays in the picture
    If detTheme >= 0 Then x = x * 0.7 + sunX(detTheme) * 0.3: y = y * 0.7 + sunY(detTheme) * 0.3: z = z * 0.7 + sunZ(detTheme) * 0.3
    For k = 0 To hitN - 1
        r = Max(r, Sqr(Sq(tgx(hitIdx(k)) - x) + Sq(tgy(hitIdx(k)) - y) + Sq(tgz(hitIdx(k)) - z)))
    Next
    CameraGoal YawNow(), 0.3, Max(12, 8.5 + r * 1.5), x, y, z
    If detTheme >= 0 Then th = LCase(thName(detTheme))
    ' only the hits that exist are printed (with fewer than three notes there are fewer than three hits)
    hl = "" & hitIdx(0)
    For k = 1 To hitN - 1
        hl = hl & " " & hitIdx(k)
    Next
    Print "SEARCH " & query & " | " & hl & " | theme " & th
End Sub

' KeywordNote places note i by keyword match because the model could not read it, and the card says so. A copy of the
' mean vector fills its row, so a later refit does not see an outlier; the refit places the note by keywords again.
Sub KeywordNote(i As Integer, why As String)
    Dim d As Integer, r As Integer, s As Double
    If nReady > 0 Then
        For d = 0 To DIMV - 1
            s = 0
            For r = 0 To nReady - 1
                s = s + raw((NTH + r) * DIMV + d)
            Next
            raw((NTH + i) * DIMV + d) = CSng(s / nReady)
        Next
    End If
    PlaceKeyword i
    noteKey(i) = True
    PlaceStar i, ft, 0
    nReady = nNotes
    Choose i
    Notify "The model could not read your note (" & why & "): placed by keyword match."
End Sub

' PumpPending finishes the note or search that is being embedded.
Public Sub PumpPending()
    Dim v() As Single, kind As Integer = pendKind
    If pendKind = 0 Then Exit Sub
    If Not pend.Done Then Exit Sub
    pendKind = 0
    noticeT = 0
    Try
        v = pend.Result
        If kind = 1 Then
            If StoreVec(NTH + pendNote, v) Then
                AddNote pendNote
                PlaceStar pendNote, ft, 0
                nReady = nNotes
                Choose pendNote
                If nReady >= refitAt Then Refit
            Else
                KeywordNote pendNote, "unexpected answer"
            End If
        Else
            If StoreVec(QROW, v) Then Search nReady: ShowHits Else Notify "The model could not read that search."
        End If
    Catch e As RuntimeError
        If kind = 1 Then KeywordNote pendNote, "error " & e.Number Else Notify "The model could not read that (error " & e.Number & ")."
    End Try
End Sub

Public Sub Pick(mx As Integer, my As Integer)
    Dim i As Integer, best As Integer = -1, d As Double, bd As Double = 400
    For i = 0 To nReady - 1
        Project cx(i), cy(i), cz(i)
        If pjOk Then
            d = (pjx - mx) * (pjx - mx) + (pjy - my) * (pjy - my)
            If d < bd Then bd = d: best = i
        End If
    Next
    If best >= 0 Then Choose best
End Sub
