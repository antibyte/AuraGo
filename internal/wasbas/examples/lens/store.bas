' store.bas - what Lens knows about each picture. Slots 0 to 7 are the shipped pictures with their prepared results (the
' Data rows at the end of main.bas), slot 8 is the camera snapshot. Per slot: the objects "what the model thinks" (name,
' box, score, colour word, outline), the text items the model read and the scene caption. A live result replaces only
' the parts that were asked for. Everything a model returns is cut, clamped to the picture and copied here: it is
' display text and numbers inside the picture, never a file name, an index without a range check or code.
Public Const NP = 8
Public Const CAMS = 8
Public Const MAXO = 12
Public Const MAXT = 8
Public Const MAXPT = 48
Public Const LX = 126
Public Const LY = 54
Public Const LW = 600
Public Const LH = 384
Public Const PBX = 136
Public Const PBY = 64
Public Const PBW = 580
Public Const PBH = 364
Public Const RX = 738
Public Const RW = 214
Public Dim pFile(CAMS) As String, pW(CAMS) As Integer, pH(CAMS) As Integer, pImg(CAMS) As Integer
Public Dim oCnt(CAMS) As Integer, tCnt(CAMS) As Integer, scBg(CAMS) As String, scSty(CAMS) As String, rd(CAMS) As String, rdU(CAMS) As String
Public Dim srcO(CAMS) As Integer, srcT(CAMS) As Integer, srcS(CAMS) As Integer, liveMs(CAMS) As Integer
Public Dim oName((CAMS + 1) * MAXO - 1) As String, oCol((CAMS + 1) * MAXO - 1) As String
Public Dim oX((CAMS + 1) * MAXO - 1) As Integer, oY((CAMS + 1) * MAXO - 1) As Integer
Public Dim oW((CAMS + 1) * MAXO - 1) As Integer, oH((CAMS + 1) * MAXO - 1) As Integer
Public Dim oSc((CAMS + 1) * MAXO - 1) As Integer, oPn((CAMS + 1) * MAXO - 1) As Integer
Public Dim opX((CAMS + 1) * MAXO * MAXPT - 1) As Integer, opY((CAMS + 1) * MAXO * MAXPT - 1) As Integer
Public Dim tTxt((CAMS + 1) * MAXT - 1) As String
Public Dim tX((CAMS + 1) * MAXT - 1) As Integer, tY((CAMS + 1) * MAXT - 1) As Integer
Public Dim tW((CAMS + 1) * MAXT - 1) As Integer, tH((CAMS + 1) * MAXT - 1) As Integer
Public Dim tSc((CAMS + 1) * MAXT - 1) As Integer, tOff((CAMS + 1) * MAXT - 1) As Integer, tUn((CAMS + 1) * MAXT - 1) As Boolean
' The state of the screen: the picture on show, the layers, the score slider (percent) and the clock.
Public Dim sel As Integer, selObj As Integer = -1, lyO As Boolean = True, lyT As Boolean = True, lyS As Boolean = True
Public Dim thr As Integer = 40, tt As Double, t0 As Double, pickT As Double, dirty As Boolean = True
Public Dim oAt(MAXO - 1) As Double, hue(11) As Integer
' The fitted picture on screen: top left, size and scale (screen pixels per picture pixel).
Public Dim gx As Double, gy As Double, gw As Double, gh As Double, gs As Double

Public Function Clampi(v As Integer, lo As Integer, hi As Integer) As Integer
    If v < lo Then Return lo
    If v > hi Then Return hi
    Return v
End Function

' PxOf turns a number from a model into whole pixels from 0 to hi (a number that is not finite counts as 0).
Public Function PxOf(v As Double, hi As Integer) As Integer
    If Not (v >= 0) Then Return 0
    If v >= hi Then Return hi
    Return CInt(v)
End Function

' Clean keeps display text short and free of control characters.
Public Function Clean(s As String, n As Integer) As String
    Dim r As String = "", i As Integer, ch As String
    For i = 1 To Min(Len(s), n)
        ch = Mid(s, i, 1)
        If Asc(ch) < 32 Then r = r & " " Else r = r & ch
    Next
    Return Trim(r)
End Function

' Fit puts a picture of w by h pixels into the box bx, by, bw, bh with one scale for both directions, centred.
Public Sub Fit(w As Integer, h As Integer, bx As Double, by As Double, bw As Double, bh As Double)
    gs = Min(bw / Max(1, w), bh / Max(1, h))
    gw = w * gs: gh = h * gs
    gx = bx + (bw - gw) / 2: gy = by + (bh - gh) / 2
End Sub

' NVis counts the objects of a slot that the score slider lets through (they are stored best first).
Public Function NVis(s As Integer) As Integer
    Dim i As Integer, n As Integer
    For i = 0 To oCnt(s) - 1
        If oSc(s * MAXO + i) >= thr Then n = n + 1
    Next
    Return n
End Function

Sub ParseOutline(k As Integer, s As String)
    Dim pos As Integer = 1, q As Integer, n As Integer, v As Integer, isY As Boolean
    Do While pos <= Len(s) AndAlso n < MAXPT
        q = InStr(pos, s, " ")
        If q = 0 Then q = Len(s) + 1
        v = CInt(Val(Mid(s, pos, q - pos)))
        If isY Then
            opY(k * MAXPT + n) = v
            n = n + 1
        Else
            opX(k * MAXPT + n) = v
        End If
        isY = Not isY
        pos = q + 1
    Loop
    oPn(k) = n
End Sub

' Unclear says whether a text item looks like noise rather than reading: fewer than three letters, or a digit inside a
' word. The model's scores do not separate the two (the sign lines score 0.34 to 0.66, the market noise 0.38 to 0.40).
Public Function Unclear(t As String) As Boolean
    Dim i As Integer, c As Integer, lt As Integer, dg As Integer
    For i = 1 To Len(t)
        c = Asc(Mid(t, i, 1))
        If (c >= 65 AndAlso c <= 90) OrElse (c >= 97 AndAlso c <= 122) OrElse c >= 192 Then lt = lt + 1
        If c >= 48 AndAlso c <= 57 Then dg = dg + 1
    Next
    Return lt < 3 OrElse (dg > 0 AndAlso lt > 0)
End Function

' BuildRead joins the clear text items of a slot in the model's order (rd). An item that ends in "-" is joined with the
' next item without a space and without its hyphen (the demo's own rule, with a range check). Unclear items are kept
' apart (rdU, tUn) and never stand in the READ text. tOff is where each clear item starts.
Public Sub BuildRead(s As Integer)
    Dim r As String = "", u As String = "", i As Integer, t As String, k As Integer
    For i = 0 To tCnt(s) - 1
        k = s * MAXT + i
        t = tTxt(k)
        tUn(k) = Unclear(t)
        tOff(k) = Len(r)
        If tUn(k) Then
            If u <> "" Then u = u & " "
            u = u & t
        ElseIf i + 1 < tCnt(s) AndAlso Len(t) > 1 AndAlso Right(t, 1) = "-" Then
            r = r & Left(t, Len(t) - 1)
        Else
            r = r & t
            If i + 1 < tCnt(s) Then r = r & " "
        End If
    Next
    rd(s) = Left(Trim(r), 150)
    rdU(s) = Left(u, 60)
End Sub

' LoadData reads the prepared results: the picture count, then per picture a header, its objects, its texts and the scene.
Public Sub LoadData()
    Dim n As Integer, p As Integer, i As Integer, k As Integer, f As String, w As Integer, h As Integer
    Dim nObj As Integer, nTxt As Integer, nm As String, x As Integer, y As Integer, bw As Integer, bh As Integer
    Dim sc As Integer, col As String, ol As String, a As String, b As String
    Read n
    For p = 0 To n - 1
        Read f, w, h, nObj, nTxt
        pFile(p) = f: pW(p) = w: pH(p) = h
        pImg(p) = LoadImage("assets/" & f)
        oCnt(p) = nObj: tCnt(p) = nTxt
        For i = 0 To nObj - 1
            Read nm, x, y, bw, bh, sc, col, ol
            k = p * MAXO + i
            oName(k) = nm: oX(k) = x: oY(k) = y: oW(k) = bw: oH(k) = bh: oSc(k) = sc: oCol(k) = col
            ParseOutline k, ol
        Next
        For i = 0 To nTxt - 1
            Read nm, x, y, bw, bh, sc
            k = p * MAXT + i
            tTxt(k) = nm: tX(k) = x: tY(k) = y: tW(k) = bw: tH(k) = bh: tSc(k) = sc
        Next
        Read a, b
        scBg(p) = a: scSty(p) = b
        BuildRead p
    Next
    pFile(CAMS) = "camera"
    hue(0) = &HFF5C7A: hue(1) = &H5CE8FF: hue(2) = &HFFD060: hue(3) = &H8DF0A0
    hue(4) = &HB08CFF: hue(5) = &HFF9F5C: hue(6) = &H5CA8FF: hue(7) = &HF06CD8
    hue(8) = &HC8F05C: hue(9) = &H5CFFD0: hue(10) = &HFF7C5C: hue(11) = &HE0E0FF
End Sub

' CopyObjects keeps the MAXO best objects of a model answer, best first, inside the picture.
Sub CopyObjects(s As Integer, sc As Scene)
    Dim n As Integer = sc.Objects.Count, r As Integer, i As Integer, best As Integer, bs As Integer, k As Integer
    Dim m As Integer = Min(n, MAXO), d As Double, q As Integer, cnt As Integer, lb As Integer, stp As Integer, pn As Integer
    Dim used(n) As Boolean, o As SceneObject, w As Integer = pW(s), h As Integer = pH(s)
    For r = 0 To m - 1
        best = -1: bs = -1
        For i = 0 To n - 1
            If Not used(i) Then
                d = sc.Objects.Item(i).Score
                If Not (d >= 0) Then d = 0
                If d > 1 Then d = 1
                If CInt(d * 100) > bs Then bs = CInt(d * 100): best = i
            End If
        Next
        used(best) = True
        o = sc.Objects.Item(best)
        k = s * MAXO + r
        oName(k) = Clean(o.Name, 24)
        If oName(k) = "" Then oName(k) = "object"
        oCol(k) = Clean(o.Color, 16)
        oSc(k) = bs
        oX(k) = Clampi(o.X, 0, w): oY(k) = Clampi(o.Y, 0, h)
        oW(k) = Clampi(o.Width, 0, w - oX(k)): oH(k) = Clampi(o.Height, 0, h - oY(k))
        pn = 0
        cnt = UBound(o.Outline) - LBound(o.Outline) + 1
        lb = LBound(o.Outline)
        If cnt >= 3 Then
            stp = (cnt + MAXPT - 1) \ MAXPT
            For q = 0 To cnt - 1 Step stp
                opX(k * MAXPT + pn) = PxOf(o.Outline(lb + q).X, w)
                opY(k * MAXPT + pn) = PxOf(o.Outline(lb + q).Y, h)
                pn = pn + 1
            Next
        End If
        oPn(k) = pn
    Next
    oCnt(s) = m: srcO(s) = 1
End Sub

' CopyTexts keeps the text items of a model answer in the model's order.
Sub CopyTexts(s As Integer, sc As Scene)
    Dim i As Integer, k As Integer, n As Integer, t As String, d As Double, w As Integer = pW(s), h As Integer = pH(s)
    For i = 0 To sc.Texts.Count - 1
        t = Clean(sc.Texts.Item(i).Text, 60)
        If t <> "" AndAlso n < MAXT Then
            k = s * MAXT + n
            tTxt(k) = t
            tX(k) = Clampi(sc.Texts.Item(i).X, 0, w): tY(k) = Clampi(sc.Texts.Item(i).Y, 0, h)
            tW(k) = Clampi(sc.Texts.Item(i).Width, 0, w - tX(k)): tH(k) = Clampi(sc.Texts.Item(i).Height, 0, h - tY(k))
            d = sc.Texts.Item(i).Score
            If Not (d >= 0) Then d = 0
            If d > 1 Then d = 1
            tSc(k) = CInt(d * 100)
            n = n + 1
        End If
    Next
    tCnt(s) = n: srcT(s) = 1
    BuildRead s
End Sub

' StoreScene copies the parts of a finished Describe that were asked for into a slot.
Public Sub StoreScene(s As Integer, sc As Scene, doO As Boolean, doT As Boolean, doS As Boolean, ms As Integer)
    liveMs(s) = ms
    If doO Then CopyObjects s, sc
    If doT Then CopyTexts s, sc
    If doS Then
        scBg(s) = Clean(sc.Background, 40): scSty(s) = Clean(sc.Style, 40): srcS(s) = 1
    End If
End Sub
