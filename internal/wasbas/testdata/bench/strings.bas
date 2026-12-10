' strings: s = s + x in a loop builds a text of words, then InStr, Mid$ and Len scan it; prints a checksum
Const REPS = 20
Const WORDS = 5000
Const ALPHA = "abcdefghijklmnopqrstuvwxyz"

Function Build(n As Integer, seed As Integer) As String
    Dim s As String = ""
    Dim i As Integer
    For i = 1 To n
        s = s + Mid$(ALPHA, 1 + ((i * 7 + seed) Mod 23), 1 + ((i + seed) Mod 4)) + " "
    Next
    Return s
End Function

Function Score(s As String) As Long
    Dim spaces As Integer = 0
    Dim hits As Integer = 0
    Dim codes As Long = 0
    Dim p As Integer = InStr(s, " ")
    Do While p > 0
        spaces += 1
        p = InStr(p + 1, s, " ")
    Loop
    p = InStr(s, "de")
    Do While p > 0
        hits += 1
        p = InStr(p + 1, s, "de")
    Loop
    Dim k As Integer
    For k = 1 To Len(s) Step 7
        codes += Asc(Mid$(s, k, 1))
    Next
    Return Len(s) + spaces * 3 + hits * 5 + codes
End Function

Dim total As Long = 0
Dim r As Integer
For r = 1 To REPS
    total += Score(Build(WORDS, r))
Next
Print total
