' notes.bas - the notes, the six theme anchors and the keyword table of the fallback. The Data lines sit at the end of
' main.bas; LoadNotes reads them: 48 notes (with the theme the author meant, which only the M key uses), six anchor
' texts and six keyword lists.
Public Const MAXN = 96
Public Const NTH = 6
Public Const NBUNDLE = 48
Public Dim noteText(MAXN - 1) As String
Public Dim noteMeant(MAXN - 1) As Integer
Public Dim noteKey(MAXN - 1) As Boolean
Public Dim nNotes As Integer
Public Dim anchorText(NTH - 1) As String
Public Dim thName(NTH - 1) As String
Public Dim thKeys(NTH - 1) As String
Public Dim sunCol(NTH - 1) As Integer

' LoadNotes reads the Data of main.bas. The six themes keep this order everywhere: it is also the order of the
' suns on the octahedron (+x, -x, +y, -y, +z, -z).
Public Sub LoadNotes()
    Dim i As Integer, t As String, m As Integer
    For i = 0 To NBUNDLE - 1
        Read m, t
        noteText(i) = t
        noteMeant(i) = m
    Next
    nNotes = NBUNDLE
    For i = 0 To NTH - 1
        Read thName(i), anchorText(i), thKeys(i)
    Next
    sunCol(0) = RGB(255, 150, 60)
    sunCol(1) = RGB(120, 140, 255)
    sunCol(2) = RGB(90, 235, 120)
    sunCol(3) = RGB(255, 90, 190)
    sunCol(4) = RGB(60, 225, 240)
    sunCol(5) = RGB(255, 215, 80)
End Sub

' Plain lower-cases a text and turns punctuation into spaces, so keywords can be matched as word starts.
Public Function Plain(text As String) As String
    Dim s As String = LCase(text), i As Integer, p As String = ",.:;'?!()-"
    For i = 1 To Len(p)
        s = Replace(s, Mid(p, i, 1), " ")
    Next
    Return s
End Function

' Hits counts the keywords of a theme that occur in a text (the fallback's whole idea of meaning). A keyword is a
' word start such as "bak", so "baking" and "baked" both match.
Public Function Hits(text As String, theme As Integer) As Integer
    Dim s As String = " " & Plain(text) & " ", k As String = thKeys(theme) & ","
    Dim at As Integer = 1, cut As Integer, n As Integer
    Do
        cut = InStr(at, k, ",")
        If cut = 0 Then Exit Do
        If cut > at Then
            If InStr(1, s, " " & Mid(k, at, cut - at)) > 0 Then n = n + 1
        End If
        at = cut + 1
    Loop
    Return n
End Function

' Wrap breaks a text at spaces into lines of at most width letters. The lines go to wrapT, the count is returned.
Public Dim wrapT(11) As String
Public Function Wrap(text As String, width As Integer, most As Integer) As Integer
    Dim rest As String = Trim(text), cut As Integer, n As Integer
    Do While Len(rest) > 0 AndAlso n < most
        If Len(rest) <= width Then
            wrapT(n) = rest
            rest = ""
        Else
            cut = width + 1
            Do While cut > 1 AndAlso Mid(rest, cut, 1) <> " "
                cut = cut - 1
            Loop
            If cut <= 1 Then cut = width + 1
            wrapT(n) = Left(rest, cut - 1)
            rest = Trim(Mid(rest, cut))
        End If
        n = n + 1
    Loop
    If Len(rest) > 0 AndAlso n > 0 Then wrapT(n - 1) = Left(wrapT(n - 1), Max(0, width - 3)) & "..."
    Return n
End Function

' Hsh is a small integer hash for the fallback's scatter and the backdrop.
Public Function Hsh(x As Integer, y As Integer, s As Integer) As Integer
    Dim h As Integer = (x * 1619 + y * 31337 + s * 6971) And 65535
    h = (h * 75 + 74) Mod 65537
    h = (h * 75 + 74) Mod 65537
    Return (h \ 3) And 255
End Function
