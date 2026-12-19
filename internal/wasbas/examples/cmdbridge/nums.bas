' nums.bas - number words to digits for the line reader: German and English, 0 to 999, compounds such as zweihundertsiebzig and
' two hundred seventy, and the one-digit-at-a-time form (zwei sieben null) that RunValue joins. Words.bas owns the pipeline.
Public Dim tk(63) As String
Public Dim nTk As Integer
Public Dim rv(7) As Integer

Function Simple(w As String) As Integer
    Select Case w
        Case "null", "zero": Return 0
        Case "eins", "one": Return 1
        Case "zwei", "zwo", "two": Return 2
        Case "drei", "three": Return 3
        Case "vier", "four": Return 4
        Case "fünf", "funf", "fuenf", "five": Return 5
        Case "sechs", "six": Return 6
        Case "sieben", "seven": Return 7
        Case "acht", "eight": Return 8
        Case "neun", "nine": Return 9
        Case "zehn", "ten": Return 10
        Case "elf", "eleven": Return 11
        Case "zwölf", "zwolf", "zwoelf", "twelve": Return 12
        Case "dreizehn", "thirteen": Return 13
        Case "vierzehn", "fourteen": Return 14
        Case "fünfzehn", "fuenfzehn", "fifteen": Return 15
        Case "sechzehn", "sixteen": Return 16
        Case "siebzehn", "seventeen": Return 17
        Case "achtzehn", "eighteen": Return 18
        Case "neunzehn", "nineteen": Return 19
        Case "zwanzig", "twenty": Return 20
        Case "dreißig", "dreissig", "thirty": Return 30
        Case "vierzig", "forty": Return 40
        Case "fünfzig", "fuenfzig", "fifty": Return 50
        Case "sechzig", "sixty": Return 60
        Case "siebzig", "seventy": Return 70
        Case "achtzig", "eighty": Return 80
        Case "neunzig", "ninety": Return 90
        Case "hundert", "hundred": Return 100
    End Select
    Return -1
End Function

' LastAt is the position of the last occurrence of part in w, 0 when there is none.
Function LastAt(w As String, part As String) As Integer
    Dim at As Integer = InStr(1, w, part), best As Integer
    Do While at > 0
        best = at
        at = InStr(at + 1, w, part)
    Loop
    Return best
End Function

' ParseNum reads a number word or a German compound ("zweihundertsiebzig", "einundzwanzig"); -1 when it is none.
' "ein" alone is an article, so it is no number; before "hundert" it is one (einhundertachtzig, a deviation from the reference).
Function ParseNum(w As String) As Integer
    Dim v As Integer = Simple(w), at As Integer, h As Integer, r As Integer, u As Integer, t As Integer
    Dim m1 As String, m2 As String
    If v >= 0 Then Return v
    at = LastAt(w, "hundert")
    If at > 0 Then
        m1 = Left(w, at - 1): m2 = Mid(w, at + 7)
        If m1 = "" OrElse m1 = "ein" OrElse m1 = "eine" Then h = 1 Else h = ParseNum(m1)
        If m2 = "" Then r = 0 Else r = ParseNum(m2)
        If h >= 1 AndAlso h <= 9 AndAlso r >= 0 AndAlso r < 100 Then Return h * 100 + r
        Return -1
    End If
    at = LastAt(w, "und")
    If at > 1 AndAlso at + 2 < Len(w) Then
        m1 = Left(w, at - 1): m2 = Mid(w, at + 3)
        If m1 = "ein" Then u = 1 Else u = ParseNum(m1)
        t = ParseNum(m2)
        If u >= 1 AndAlso u <= 9 AndAlso t >= 20 AndAlso t Mod 10 = 0 Then Return u + t
    End If
    Return -1
End Function

' IsDigits is True for a token made of digits only.
Public Function IsDigits(s As String) As Boolean
    Dim i As Integer, c As Integer
    If s = "" OrElse Len(s) > 9 Then Return False
    For i = 1 To Len(s)
        c = Asc(Mid(s, i, 1))
        If c < 48 OrElse c > 57 Then Return False
    Next
    Return True
End Function

' RunValue turns a run of number words (values in rv) into one number: 2 7 0 = 270, one eighty = 180, one hundred eighty.
Public Function RunValue(n As Integer) As Integer
    Dim i As Integer, allDig As Boolean = True, cur As Integer, hund As Boolean
    For i = 0 To n - 1
        If rv(i) > 9 Then allDig = False
        If rv(i) = 100 Then hund = True
    Next
    If n >= 2 AndAlso allDig Then
        For i = 0 To n - 1
            cur = cur * 10 + rv(i)
        Next
        Return cur
    End If
    If n >= 2 AndAlso n <= 3 AndAlso rv(0) >= 1 AndAlso rv(0) <= 9 AndAlso rv(1) >= 20 AndAlso rv(1) Mod 10 = 0 AndAlso Not hund Then
        cur = rv(0) * 100 + rv(1)
        If n = 3 Then cur = cur + rv(2)
        Return cur
    End If
    For i = 0 To n - 1
        If rv(i) = 100 Then
            If cur = 0 Then cur = 1
            cur = cur * 100
        Else
            cur = cur + rv(i)
        End If
    Next
    Return cur
End Function

Public Function NumTok(w As String) As Integer
    If IsDigits(w) Then Return -1
    Return ParseNum(LCase(w))
End Function
