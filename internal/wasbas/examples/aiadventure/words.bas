' words.bas - small string tools for reading player text in English and German.
' Fold turns a sentence into plain lower case with no umlauts or punctuation, so "Schlüssel!" and "schluessel"
' both become words the tables know. A "padded" text has one space on each side (" take the lantern "), which makes
' whole-word searches simple. Word lists look like "|go|walk*|run|"; a trailing * accepts a few more letters, so
' "geh*" finds geh, gehe and gehen.

' Fold lower-cases the text, removes umlauts and punctuation and collapses spaces.
Public Function Fold(s As String) As String
    Dim t As String = LCase(s)
    t = Replace(t, "ä", "a"): t = Replace(t, "ö", "o"): t = Replace(t, "ü", "u"): t = Replace(t, "ß", "ss")
    t = Replace(t, ".", " "): t = Replace(t, ",", " "): t = Replace(t, "!", " "): t = Replace(t, "?", " ")
    t = Replace(t, ";", " "): t = Replace(t, ":", " "): t = Replace(t, "'", " "): t = Replace(t, Chr(34), " ")
    t = Replace(t, "-", " "): t = Replace(t, "(", " "): t = Replace(t, ")", " ")
    Do While InStr(1, t, "  ") > 0
        t = Replace(t, "  ", " ")
    Loop
    Return Trim(t)
End Function

' Pad folds the text and puts a space on both sides.
Public Function Pad(s As String) As String
    Return " " & Fold(s) & " "
End Function

' HasWord is True when the padded text p holds the word a, followed by at most extra more letters.
Public Function HasWord(p As String, a As String, extra As Integer) As Boolean
    Dim at As Integer = InStr(1, p, " " & a)
    Dim e As Integer, n As Integer
    Do While at > 0
        e = at + 1 + Len(a)
        n = 0
        Do While e + n <= Len(p) AndAlso Mid(p, e + n, 1) <> " "
            n = n + 1
        Loop
        If n <= extra Then Return True
        at = InStr(at + 1, p, " " & a)
    Loop
    Return False
End Function

' HasAny is True when one word of the list "|a|b*|" occurs in p. Plain words allow plain more letters, a word
' with a star allows four.
Public Function HasAny(p As String, list As String, plain As Integer) As Boolean
    Dim s As Integer = 2, e As Integer, tok As String
    Do While s <= Len(list)
        e = InStr(s, list, "|")
        If e = 0 Then Exit Do
        tok = Mid(list, s, e - s)
        If Right(tok, 1) = "*" Then
            If HasWord(p, Left(tok, Len(tok) - 1), 4) Then Return True
        ElseIf tok <> "" Then
            If HasWord(p, tok, plain) Then Return True
        End If
        s = e + 1
    Loop
    Return False
End Function

' FirstWord is the first word of a padded text.
Public Function FirstWord(p As String) As String
    Dim e As Integer = InStr(2, p, " ")
    If e = 0 Then Return ""
    Return Mid(p, 2, e - 2)
End Function

' InList is True when the exact word w is in the list "|a|b|".
Public Function InList(list As String, w As String) As Boolean
    If w = "" Then Return False
    Return InStr(1, list, "|" & w & "|") > 0
End Function

' Cap capitalises the first letter.
Public Function Cap(s As String) As String
    Return UCase(Left(s, 1)) & Mid(s, 2)
End Function

' Hsh is a small hash of x, y and a seed, 0 to 255, for the pictures (the demos use no Rnd).
Public Function Hsh(x As Integer, y As Integer, s As Integer) As Integer
    Dim h As Integer = (x * 1619 + y * 31337 + s * 6971) And 65535
    h = (h * 75 + 74) Mod 65537
    h = (h * 75 + 74) Mod 65537
    Return (h \ 3) And 255
End Function
