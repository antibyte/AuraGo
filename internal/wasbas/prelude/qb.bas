' qb.bas: the QB console forms of the prelude (P4b-18, P4b-20). Sema binds
' CLS, COLOR, LOCATE, SLEEP, INPUT$ and STRING$ in QB files to these
' procedures (builtins.BindPrelude). The file is modern BASIC: every procedure
' is Private and uses only __Raise and modern builtins.

' SLEEP n waits n seconds; SLEEP and SLEEP 0 wait for a key and consume it.
Private Sub __QbSleep(seconds As Integer)
    If seconds > 0 Then
        Dim ms As Integer = Min(seconds, 2147483) * 1000
        Sleep ms
    Else
        Do While InKey() = ""
            Sleep 10
        Loop
    End If
End Sub

' INPUT$(n) reads n keys without echo and waits until they are there.
Private Function __QbInputChars(count As Integer) As String
    If count < 1 OrElse count > 32767 Then __Raise(5)
    Dim r As String = ""
    Dim k As String
    Do While Len(r) < count
        k = InKey()
        If k = "" Then
            Sleep 10
        Else
            r = r & k
        End If
    Loop
    Return r
End Function

' CLS [n]: -1 means omitted; 0, 1 and 2 all clear the text screen.
Private Sub __QbCls(mode As Integer)
    If mode < -1 OrElse mode > 2 Then __Raise(5)
    Cls
End Sub

' COLOR [f][, b]: -1 keeps a colour; f 16-31 is f - 16 (no blinking).
Private Sub __QbColor(fore As Integer, back As Integer)
    Dim f As Integer = fore
    If f >= 16 AndAlso f <= 31 Then f = f - 16
    Color f, back
End Sub

' LOCATE [row][, col]: 0 (omitted) keeps the coordinate (CR-C5). Arguments
' 3 to 5 never arrive here: lowering evaluates and drops them.
Private Sub __QbLocate(row As Integer, col As Integer)
    Dim r As Integer = row
    Dim c As Integer = col
    If r = 0 Then r = -1
    If c = 0 Then c = -1
    Locate r, c
End Sub

' STRING$(n, code): code is a code page 437 character, 0-255.
Private Function __QbString(count As Integer, code As Integer) As String
    If code < 0 OrElse code > 255 Then __Raise(5)
    Return String(count, __QbCp(code))
End Function

' STRING$(n, s$): n copies of the first character of s$.
Private Function __QbStringS(count As Integer, s As String) As String
    Return String(count, s)
End Function

' __QbCp is the character of code page 437 code 0-255. Codes 128-255 come from
' a table of 4-digit hex UTF-16 units; rtlib/cp437.go holds the same table.
' It stays the last procedure of the file: E1 appends after it.
Private Function __QbCp(code As Integer) As String
    If code < 128 Then Return Chr(code)
    Dim t As String = "00C700FC00E900E200E400E000E500E700EA00EB00E800EF00EE00EC00C400C5"
    t = t & "00C900E600C600F400F600F200FB00F900FF00D600DC00A200A300A520A70192"
    t = t & "00E100ED00F300FA00F100D100AA00BA00BF231000AC00BD00BC00A100AB00BB"
    t = t & "259125922593250225242561256225562555256325512557255D255C255B2510"
    t = t & "25142534252C251C2500253C255E255F255A25542569256625602550256C2567"
    t = t & "2568256425652559255825522553256B256A2518250C25882584258C25902580"
    t = t & "03B100DF039303C003A303C300B503C403A6039803A903B4221E03C603B52229"
    t = t & "226100B1226522642320232100F7224800B0221900B7221A207F00B225A000A0"
    Dim v As Integer = 0
    Dim i As Integer
    For i = 1 To 4
        v = v * 16 + InStr("0123456789ABCDEF", Mid(t, (code - 128) * 4 + i, 1)) - 1
    Next
    Return Chr(v)
End Function
