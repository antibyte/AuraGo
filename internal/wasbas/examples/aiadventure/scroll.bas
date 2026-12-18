' scroll.bas - the story log. Say adds word-wrapped lines; the screen shows them with a typewriter reveal, so
' "shown" counts the characters that are visible so far and the newest lines grow letter by letter.
' kind 0 = story, 1 = what you typed, 2 = notes from the parser.
Public Const LOGW = 46
Public Const LOGKEEP = 64
Public Dim logT(LOGKEEP - 1) As String
Public Dim logK(LOGKEEP - 1) As Integer
Public Dim logO(LOGKEEP - 1) As Integer
Public Dim logN As Integer
Public Dim logChars As Integer
Public Dim shown As Integer

Sub AddLine(s As String, kind As Integer)
    Dim i As Integer = logN Mod LOGKEEP
    logT(i) = s
    logK(i) = kind
    logO(i) = logChars
    logChars = logChars + Len(s)
    logN = logN + 1
End Sub

' Say writes the text into the log, broken at spaces into lines of at most LOGW letters.
Public Sub Say(text As String, kind As Integer)
    Dim rest As String = text, cut As Integer
    Do While Len(rest) > LOGW
        cut = LOGW + 1
        Do While cut > 1 AndAlso Mid(rest, cut, 1) <> " "
            cut = cut - 1
        Loop
        If cut <= 1 Then
            AddLine Left(rest, LOGW), kind
            rest = Mid(rest, LOGW + 1)
        Else
            AddLine Left(rest, cut - 1), kind
            rest = Mid(rest, cut + 1)
        End If
    Loop
    AddLine rest, kind
End Sub

' Reveal shows n more letters.
Public Sub Reveal(n As Integer)
    shown = Min(logChars, shown + n)
End Sub

Public Sub SkipTyping()
    shown = logChars
End Sub

Public Function Typing() As Boolean
    Return shown < logChars
End Function
