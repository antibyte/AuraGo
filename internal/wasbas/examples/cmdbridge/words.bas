' words.bas - reads one line of text before anything acts. It mirrors the reference pipeline of the speech probe
' (probe-speech/bridge.mjs) step by step:
'   1 punctuation off   2 heard-as table (spoken lines only)   3 number words to digits, German and English, 0 to 999
'   4 digit by digit sequences joined ("zwei sieben null" = 270)   5 a hailed ship matched against the ship list within
'   two edits   6 the line cut at "und", "and", "then" and "dann" into parts.
' Typed lines are never touched by the heard-as table. Nothing here acts: Prepare only fills parts() and partShip().
Import Nums
Public Const SHIPS = "|Aurora|Polaris|Meridian|Nautilus|Endeavour|Kestrel|"
Public Dim parts(7) As String
Public Dim partShip(7) As String
Dim lvA(40) As Integer
Dim lvB(40) As Integer

' ShipName is ship number 1 to 6 from the list, "" for anything else.
Public Function ShipName(n As Integer) As String
    Dim at As Integer = 1, k As Integer, e As Integer
    If n < 1 OrElse n > 6 Then Return ""
    For k = 1 To n
        e = InStr(at + 1, SHIPS, "|")
        If k = n Then Return Mid(SHIPS, at + 1, e - at - 1)
        at = e
    Next
    Return ""
End Function

' ShipIdx is the number 1 to 6 of a ship written in any case, 0 when it is not on the list.
Public Function ShipIdx(name As String) As Integer
    Dim k As Integer
    If Len(name) < 3 Then Return 0
    For k = 1 To 6
        If LCase(name) = LCase(ShipName(k)) Then Return k
    Next
    Return 0
End Function

' Clean takes the punctuation out and cuts the text into tk(); returns the number of tokens.
Function Clean(s As String) As Integer
    Dim t As String = s, i As Integer, e As Integer
    Dim marks As String = ".,;:!?()'-%" & Chr(34) & "…„“”’–—°"
    For i = 1 To Len(marks)
        t = Replace(t, Mid(marks, i, 1), " ")
    Next
    nTk = 0
    t = Trim(t)
    Do While t <> "" AndAlso nTk < 64
        e = InStr(1, t, " ")
        If e = 0 Then
            tk(nTk) = t: nTk = nTk + 1
            Exit Do
        End If
        tk(nTk) = Left(t, e - 1): nTk = nTk + 1
        t = LTrim(Mid(t, e + 1))
    Loop
    Return nTk
End Function

' Digits converts number words to digits and joins runs of single digits, in place on tk().
Sub Digits()
    Dim out(63) As String, no As Integer, i As Integer, j As Integer, v As Integer, n As Integer, k As Integer
    i = 0
    Do While i < nTk
        v = NumTok(tk(i))
        If v < 0 Then
            out(no) = tk(i): no = no + 1: i = i + 1
        Else
            n = 0
            rv(0) = v: n = 1
            j = i + 1
            Do While j < nTk AndAlso n < 8
                v = NumTok(tk(j))
                If v < 0 Then Exit Do
                rv(n) = v: n = n + 1: j = j + 1
            Loop
            out(no) = "" & RunValue(n): no = no + 1
            i = j
        End If
    Loop
    ' single digits side by side are one number
    nTk = 0
    i = 0
    Do While i < no
        If Len(out(i)) = 1 AndAlso IsDigits(out(i)) Then
            j = i
            k = 0
            Do While j < no AndAlso Len(out(j)) = 1 AndAlso IsDigits(out(j))
                j = j + 1
            Loop
            If j - i >= 2 Then
                tk(nTk) = ""
                For k = i To j - 1
                    tk(nTk) = tk(nTk) & out(k)
                Next
                nTk = nTk + 1
                i = j
            Else
                tk(nTk) = out(i): nTk = nTk + 1: i = i + 1
            End If
        Else
            tk(nTk) = out(i): nTk = nTk + 1: i = i + 1
        End If
    Loop
End Sub

' JoinAnd keeps "and"/"und" that sit inside a number word from cutting the order: "two hundred and seventy" loses its "and" and
' "sieben und zwanzig" becomes one word. Only number words join; typed digits never do ("course 90 and warp 5" stays two parts).
Sub JoinAnd()
    Dim i As Integer, o As Integer, a As Integer, b As Integer, l As String
    i = 0
    Do While i < nTk
        l = LCase(tk(i))
        If (l = "and" OrElse l = "und") AndAlso o > 0 AndAlso i + 1 < nTk Then
            a = NumTok(tk(o - 1))
            b = NumTok(tk(i + 1))
            If a >= 100 AndAlso a Mod 100 = 0 AndAlso b >= 1 AndAlso b < 100 Then
                i = i + 1
            ElseIf l = "und" AndAlso a >= 1 AndAlso a <= 9 AndAlso b >= 20 AndAlso b Mod 10 = 0 Then
                tk(o - 1) = LCase(tk(o - 1)) & "und" & LCase(tk(i + 1))
                i = i + 2
            Else
                tk(o) = tk(i): o = o + 1: i = i + 1
            End If
        Else
            tk(o) = tk(i): o = o + 1: i = i + 1
        End If
    Loop
    nTk = o
End Sub

' HeardAs is the repair table of spoken lines: "kurz" is "kurs" and "wort" is "warp", only when a number follows.
Sub HeardAs()
    Dim i As Integer, w As String
    For i = 0 To nTk - 2
        If IsDigits(tk(i + 1)) Then
            w = LCase(tk(i))
            If w = "kurz" Then tk(i) = "kurs"
            If w = "wort" Then tk(i) = "warp"
        End If
    Next
End Sub

' Lev is the edit distance of two short words; 9 when they differ by more than two letters in length.
Function Lev(a As String, b As String) As Integer
    Dim i As Integer, j As Integer, la As Integer = Len(a), lb As Integer = Len(b), c As Integer, m As Integer
    If la > 38 OrElse lb > 38 OrElse Abs(la - lb) > 2 Then Return 9
    For j = 0 To lb
        lvA(j) = j
    Next
    For i = 1 To la
        lvB(0) = i
        For j = 1 To lb
            c = 1
            If Mid(a, i, 1) = Mid(b, j, 1) Then c = 0
            m = Min(lvA(j) + 1, lvB(j - 1) + 1)
            m = Min(m, lvA(j - 1) + c)
            lvB(j) = m
        Next
        For j = 0 To lb
            lvA(j) = lvB(j)
        Next
    Next
    Return lvA(lb)
End Function

Function IsHailWord(w As String) As Boolean
    Dim l As String = LCase(w)
    Dim list As String = "|rufe|ruf|hail|kanal|channel|kontakt|contact|funk|call|", at As Integer = 2, e As Integer, pre As String
    Do While at <= Len(list)
        e = InStr(at, list, "|")
        If e = 0 Then Exit Do
        pre = Mid(list, at, e - at)
        If pre <> "" AndAlso Left(l, Len(pre)) = pre Then Return True
        at = e + 1
    Loop
    Return False
End Function

' HailShip finds the ship of a hail part in tk(lo..hi) within two edits (also two words glued: "Polar is"); it writes the
' list name over the words and returns the ship number, 0 when no ship is close.
Function HailShip(lo As Integer, hi As Integer) As Integer
    Dim i As Integer, n As Integer, k As Integer, d As Integer, w As String, bestD As Integer = 9, bi As Integer, bn As Integer, bs As Integer
    For i = lo To hi
        For n = 1 To 2
            If i + n - 1 <= hi Then
                w = LCase(tk(i))
                If n = 2 Then w = w & LCase(tk(i + 1))
                For k = 1 To 6
                    d = Lev(w, LCase(ShipName(k)))
                    If d <= 2 AndAlso d < bestD Then bestD = d: bi = i: bn = n: bs = k
                Next
            End If
        Next
    Next
    If bs = 0 Then Return 0
    tk(bi) = ShipName(bs)
    If bn = 2 Then tk(bi + 1) = ""
    Return bs
End Function

' Prepare reads a line and fills parts() and partShip(); it returns the number of parts (0 for an empty line).
Public Function Prepare(ln As String, spoken As Boolean) As Integer
    Dim i As Integer, lo As Integer, n As Integer, hailW As Boolean, k As Integer, cut As Integer, s As String, l As String
    nTk = Clean(ln)
    If nTk = 0 Then Return 0
    JoinAnd
    Digits
    If spoken Then HeardAs
    i = 0
    lo = 0
    Do While i <= nTk
        cut = 0
        If i >= lo + 1 AndAlso i < nTk - 1 Then
            l = LCase(tk(i))
            If (l = "und" AndAlso LCase(tk(i + 1)) = "dann") OrElse (l = "and" AndAlso LCase(tk(i + 1)) = "then") Then
                If i + 2 < nTk Then cut = 2 Else cut = 1
            ElseIf l = "und" OrElse l = "and" OrElse l = "then" OrElse l = "dann" OrElse l = "danach" Then
                cut = 1
            End If
        End If
        If cut > 0 OrElse i = nTk Then
            If n < 8 Then
                hailW = False
                For k = lo To i - 1
                    If IsHailWord(tk(k)) Then hailW = True
                Next
                partShip(n) = ""
                If hailW Then
                    k = HailShip(lo, i - 1)
                    If k > 0 Then partShip(n) = ShipName(k)
                End If
                s = ""
                For k = lo To i - 1
                    If tk(k) <> "" Then s = s & tk(k) & " "
                Next
                parts(n) = Trim(s)
                If parts(n) <> "" Then n = n + 1
            End If
            lo = i + cut
            i = lo
            If cut = 0 Then Exit Do
        Else
            i = i + 1
        End If
    Loop
    Return n
End Function

' IsGerman is True when the line holds a word that only German orders use (for the language of the replies).
Public Function IsGerman(ln As String) As Boolean
    Dim p As String = " " & LCase(ln) & " "
    Dim w As String = "|kurs|rufe|ruf|schilde|schild|und|den|auf|zur|uns|setze|öffne|kanal|bitte|wir|mit|ändere|"
    Dim at As Integer = 2, e As Integer, tok As String
    Do While at <= Len(w)
        e = InStr(at, w, "|")
        If e = 0 Then Exit Do
        tok = Mid(w, at, e - at)
        If tok <> "" AndAlso InStr(1, p, " " & tok & " ") > 0 Then Return True
        at = e + 1
    Loop
    Return False
End Function
