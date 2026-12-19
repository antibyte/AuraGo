' clips.bas - the seven clips and their prepared word tracks (the Data rows at the end of main.bas), the words an AI
' job heard, and the comparison of the two: word match = 100 - word error rate on folded text (lower case, no
' punctuation), the mean start offset of the matching words and the words that differ. Index 7 is the "You" card.
Public Const MAXC = 8
Public Const MAXW = 40
Public Const YOU = 7
Public Const FX = 208
Public Const FY = 8
Public Const FW = 740
Public Const FH = 280
Public Const LNY = 296
Public Const LNH = 120
Public Const LX0 = 250
Public Const LW = 690
Public Dim nClips As Integer
Public Dim cLang(MAXC - 1) As String, cName(MAXC - 1) As String, cCredit(MAXC - 1) As String
Public Dim cDur(MAXC - 1) As Double, cN(MAXC - 1) As Integer, cSnd(MAXC - 1) As Integer
Public Dim wTxt(MAXC * MAXW - 1) As String, wS(MAXC * MAXW - 1) As Double, wE(MAXC * MAXW - 1) As Double
' The AI result per clip: state 0 none, 1 queued, 2 running, 3 done, 4 failed.
Public Dim aState(MAXC - 1) As Integer, aN(MAXC - 1) As Integer, aLang(MAXC - 1) As String, aFull(MAXC - 1) As String
Public Dim aTxt(MAXC * MAXW - 1) As String, aSt(MAXC * MAXW - 1) As Double, aEn(MAXC * MAXW - 1) As Double
Public Dim aP(MAXC * MAXW - 1) As Double, aBad(MAXC * MAXW - 1) As Boolean
Public Dim aMs(MAXC - 1) As Integer, aMatch(MAXC - 1) As Double, aWer(MAXC - 1) As Double, aOff(MAXC - 1) As Double
Public Dim aProb(MAXC - 1) As Double, nDiff(MAXC - 1) As Integer
Public Dim dRef(MAXC * 4 - 1) As String, dHyp(MAXC * 4 - 1) As String
Public Dim vox As Double
Public Dim colA(MAXC - 1) As Integer, colM(MAXC - 1) As Integer, colD(MAXC - 1) As Integer
Dim tmpR(2 * MAXW) As String, tmpH(2 * MAXW) As String, pr(2 * MAXW) As String, ph(2 * MAXW) As String

' LoadClips reads the Data rows: the clip count, then per clip a header and its words (text, start ms, finish ms).
Public Sub LoadClips()
    Dim c As Integer, i As Integer, n As Integer, ms As Integer, t As String, s As Integer, e As Integer
    Read nClips
    For c = 0 To nClips - 1
        Read cLang(c), cName(c), cCredit(c), ms, n
        cDur(c) = ms / 1000
        cN(c) = n
        For i = 0 To n - 1
            Read t, s, e
            wTxt(c * MAXW + i) = t
            wS(c * MAXW + i) = s / 1000
            wE(c * MAXW + i) = e / 1000
        Next
        cSnd(c) = LoadSound("assets/clip-" & cLang(c) & ".wav")
    Next
    cLang(YOU) = "you": cName(YOU) = "You": cCredit(YOU) = "Your own recording"
    colA(0) = RGB(110, 240, 150): colM(0) = RGB(30, 130, 95): colD(0) = RGB(4, 22, 24)
    colA(1) = RGB(175, 145, 255): colM(1) = RGB(85, 60, 180): colD(1) = RGB(10, 8, 34)
    colA(2) = RGB(255, 115, 135): colM(2) = RGB(175, 40, 75): colD(2) = RGB(32, 6, 16)
    colA(3) = RGB(70, 228, 218): colM(3) = RGB(20, 125, 135): colD(3) = RGB(3, 20, 32)
    colA(4) = RGB(255, 165, 85): colM(4) = RGB(185, 85, 30): colD(4) = RGB(34, 14, 6)
    colA(5) = RGB(125, 175, 255): colM(5) = RGB(55, 95, 195): colD(5) = RGB(6, 12, 38)
    colA(6) = RGB(255, 216, 105): colM(6) = RGB(175, 125, 30): colD(6) = RGB(28, 19, 6)
    colA(7) = RGB(232, 238, 248): colM(7) = RGB(105, 115, 150): colD(7) = RGB(12, 14, 24)
End Sub

' The display track of a card: the prepared words, or for "You" the words the model heard.
Public Function DN(c As Integer) As Integer
    If c = YOU Then Return aN(c)
    Return cN(c)
End Function

Public Function DT(c As Integer, i As Integer) As String
    If c = YOU Then Return aTxt(c * MAXW + i)
    Return wTxt(c * MAXW + i)
End Function

Public Function DS(c As Integer, i As Integer) As Double
    If c = YOU Then Return aSt(c * MAXW + i)
    Return wS(c * MAXW + i)
End Function

Public Function DF(c As Integer, i As Integer) As Double
    If c = YOU Then Return aEn(c * MAXW + i)
    Return wE(c * MAXW + i)
End Function

' Hsh is a small integer hash (0 to 255) for the scenery: no Rnd, the same picture every run.
Public Function Hsh(x As Integer, y As Integer, s As Integer) As Integer
    Dim h As Integer = (x * 1619 + y * 31337 + s * 6971) And 65535
    h = (h * 75 + 74) Mod 65537
    h = (h * 75 + 74) Mod 65537
    Return (h \ 3) And 255
End Function

Public Function Clamp01(x As Double) As Double
    If x < 0 Then Return 0
    If x > 1 Then Return 1
    Return x
End Function

Public Function Smooth(x As Double) As Double
    Dim k As Double = Clamp01(x)
    Return k * k * (3 - 2 * k)
End Function

' Fold lower-cases a word (the Polish capitals too), drops punctuation and turns dashes into blanks. The same
' normalisation as the probe's strict word error rate; a printed daß stays different from a heard dass.
Public Function Fold(s As String) As String
    Dim r As String = "", i As Integer, ch As String, c As Integer
    Dim punct As String = ".,;:!?""'()[]{}<>/*&%$#@^_~|" & Chr(8220) & Chr(8221) & Chr(8222) & Chr(8216) & Chr(8217) & Chr(171) & Chr(187) & Chr(8230) & Chr(191) & Chr(161)
    Dim dash As String = "-" & Chr(8211) & Chr(8212)
    For i = 1 To Len(s)
        ch = Mid(s, i, 1)
        c = Asc(ch)
        If InStr(1, punct, ch) = 0 Then
            If InStr(1, dash, ch) > 0 Then
                r = r & " "
            ElseIf c = 260 OrElse c = 262 OrElse c = 280 OrElse c = 321 OrElse c = 323 OrElse c = 346 OrElse c = 377 OrElse c = 379 Then
                r = r & Chr(c + 1)
            Else
                r = r & LCase(ch)
            End If
        End If
    Next
    Return Trim(r)
End Function

' Similar tells whether two folded words look alike: the same first two letters, or one inside the other.
Function Similar(a As String, b As String) As Boolean
    If a = "" OrElse b = "" Then Return False
    Return Left(a, 2) = Left(b, 2) OrElse InStr(1, a, b) > 0 OrElse InStr(1, b, a) > 0
End Function

' JoinPairs fills the differing pairs of a card in text order and joins the ones that only differ by a blank:
' "w nocy -> wnocy" (glued) and "beetgenomen -> beet genomen" (split). The error counts are not touched.
Sub JoinPairs(c As Integer, nt As Integer)
    Dim k As Integer, n As Integer, a As String, b As String, x As String, y As String, r As String, h As String, two As Boolean
    Do While k < nt AndAlso n < 4
        r = pr(k): h = ph(k): two = False
        If k + 1 < nt Then
            a = pr(k): b = pr(k + 1): x = ph(k): y = ph(k + 1)
            If x = "-" AndAlso y <> "-" AndAlso a & b = y Then
                r = a & " " & b: h = y: two = True
            ElseIf y = "-" AndAlso x <> "-" AndAlso a & b = x Then
                r = a & " " & b: h = x: two = True
            ElseIf a = "-" AndAlso b <> "-" AndAlso x & y = b Then
                r = b: h = x & " " & y: two = True
            ElseIf b = "-" AndAlso a <> "-" AndAlso x & y = a Then
                r = a: h = x & " " & y: two = True
            End If
        End If
        dRef(c * 4 + n) = r: dHyp(c * 4 + n) = h
        n = n + 1
        If two Then k = k + 2 Else k = k + 1
    Loop
    nDiff(c) = n
End Sub

' Compare aligns the folded words the model heard with the prepared words (word edit distance) and fills the
' Compare panel: match, mean start offset, mean probability and up to four differing pairs (printed -> heard).
Public Sub Compare(c As Integer)
    Dim rt(MAXW) As String, ht(MAXW) As String, ri(MAXW) As Integer, hi(MAXW) As Integer
    Dim d(MAXW, MAXW) As Integer, nr As Integer, nh As Integer, i As Integer, j As Integer, k As Integer, m As Integer
    Dim diag As Integer, ok As Boolean, sub1 As Integer, del As Integer, ins As Integer, offSum As Double, offN As Integer, nt As Integer, f As String
    For i = 0 To cN(c) - 1
        f = Fold(wTxt(c * MAXW + i))
        If f <> "" Then rt(nr) = f: ri(nr) = i: nr = nr + 1
    Next
    For j = 0 To aN(c) - 1
        f = Fold(aTxt(c * MAXW + j))
        aBad(c * MAXW + j) = False
        If f <> "" Then ht(nh) = f: hi(nh) = j: nh = nh + 1
    Next
    For i = 0 To nr: d(i, 0) = i: Next
    For j = 0 To nh: d(0, j) = j: Next
    For i = 1 To nr
        For j = 1 To nh
            m = d(i - 1, j - 1)
            If rt(i - 1) <> ht(j - 1) Then m = m + 1
            m = Min(m, Min(d(i - 1, j) + 1, d(i, j - 1) + 1))
            d(i, j) = m
        Next
    Next
    i = nr: j = nh
    Do While i > 0 OrElse j > 0
        diag = 1
        ok = False
        If i > 0 AndAlso j > 0 Then
            If rt(i - 1) = ht(j - 1) Then diag = 0
            ok = (d(i, j) = d(i - 1, j - 1) + diag)
            ' on a tie a substitution of two unlike words gives way to a deletion or insertion, so that
            ' similar words are paired: uczyl -> uczul, not nocy -> uczul
            If ok AndAlso diag = 1 AndAlso Not Similar(rt(i - 1), ht(j - 1)) Then
                If d(i, j) = d(i - 1, j) + 1 OrElse d(i, j) = d(i, j - 1) + 1 Then ok = False
            End If
        End If
        If ok Then
            If rt(i - 1) = ht(j - 1) Then
                offSum = offSum + Abs(aSt(c * MAXW + hi(j - 1)) - wS(c * MAXW + ri(i - 1)))
                offN = offN + 1
            Else
                sub1 = sub1 + 1: tmpR(nt) = rt(i - 1): tmpH(nt) = ht(j - 1): nt = nt + 1
                aBad(c * MAXW + hi(j - 1)) = True
            End If
            i = i - 1: j = j - 1
        ElseIf i > 0 AndAlso d(i, j) = d(i - 1, j) + 1 Then
            del = del + 1: tmpR(nt) = rt(i - 1): tmpH(nt) = "-": nt = nt + 1
            i = i - 1
        Else
            ins = ins + 1: tmpR(nt) = "-": tmpH(nt) = ht(j - 1): nt = nt + 1
            aBad(c * MAXW + hi(j - 1)) = True
            j = j - 1
        End If
    Loop
    For k = 0 To nt - 1
        pr(k) = tmpR(nt - 1 - k): ph(k) = tmpH(nt - 1 - k)
    Next
    JoinPairs c, nt
    If nr > 0 Then aWer(c) = (sub1 + del + ins) * 100 / nr Else aWer(c) = 0
    aMatch(c) = Max(0, 100 - aWer(c))
    If offN > 0 Then aOff(c) = offSum / offN * 1000 Else aOff(c) = 0
    offSum = 0
    For j = 0 To aN(c) - 1
        offSum = offSum + aP(c * MAXW + j)
    Next
    If aN(c) > 0 Then aProb(c) = offSum / aN(c) Else aProb(c) = 0
End Sub
