' qb.bas: the QB console forms, the QB number text and PRINT USING of the
' prelude (P4b-18, P4b-20, CR-C8, Part 0 section 4.6). Sema binds CLS, COLOR,
' LOCATE, SLEEP, INPUT$, STRING$ and STR$ in QB files to these procedures
' (builtins.BindPrelude); lowering calls __QbNum and the __QbUsing procedures.
' The file is modern BASIC: every procedure is Private and uses only __Raise
' and modern builtins.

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
' The QB number text and PRINT USING follow it (P4b E1).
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

' __QbSci returns the significant digits of x (not 0) rounded half away from
' zero to at most digits digits, without trailing zeros, and sets e to the
' decimal exponent of the first digit. The digits come from Str, the shortest
' text that reads back as x (Part 0 section 6.6), so every engine agrees.
Private Function __QbSci(x As Double, digits As Integer, ByRef e As Integer) As String
    Dim s As String = Str(Abs(x))
    Dim ex As Integer = 0
    Dim k As Integer = InStr(s, "E")
    Dim intLen As Integer
    Dim lead As Integer = 0
    Dim i As Integer
    If k > 0 Then
        ex = CInt(Val(Mid(s, k + 1)))
        s = Left(s, k - 1)
    End If
    intLen = InStr(s, ".") - 1
    If intLen < 0 Then
        intLen = Len(s)
    Else
        s = Left(s, intLen) & Mid(s, intLen + 2)
    End If
    Do While lead < Len(s) - 1 AndAlso Mid(s, lead + 1, 1) = "0"
        lead = lead + 1
    Loop
    s = Mid(s, lead + 1)
    e = intLen - lead - 1 + ex
    If Len(s) > digits Then
        If Asc(Mid(s, digits + 1, 1)) >= 53 Then
            i = digits
            Do While i > 0 AndAlso Mid(s, i, 1) = "9"
                i = i - 1
            Loop
            If i = 0 Then
                s = "1"
                e = e + 1
            Else
                s = Left(s, i - 1) & Chr(Asc(Mid(s, i, 1)) + 1)
            End If
        Else
            s = Left(s, digits)
        End If
    End If
    i = Len(s)
    Do While i > 1 AndAlso Mid(s, i, 1) = "0"
        i = i - 1
    Loop
    Return Left(s, i)
End Function

' __QbNum is the text QBasic prints for a Single (digits 7) or a Double
' (digits 16) x, without the sign space (CR-C8, CR-E3): at most digits
' significant digits, no 0 before the point, and d.dddE+nn (D+nn for a
' Double) when the plain form would need more than digits digits.
Private Function __QbNum(x As Double, digits As Integer) As String
    Dim s As String = Str(x)
    Dim e As Integer = 0
    Dim d As String
    Dim n As Integer
    Dim t As String
    If x = 0 OrElse InStr(s, "N") > 0 OrElse InStr(s, "I") > 0 Then Return s
    d = __QbSci(x, digits, e)
    n = Len(d)
    If e >= 0 AndAlso e < digits Then
        If n > e + 1 Then
            t = Left(d, e + 1) & "." & Mid(d, e + 2)
        Else
            t = d & String(e + 1 - n, "0")
        End If
    ElseIf e < 0 AndAlso n - e - 1 <= digits Then
        t = "." & String(-e - 1, "0") & d
    Else
        t = Left(d, 1)
        If n > 1 Then t = t & "." & Mid(d, 2)
        If digits > 7 Then
            t = t & "D"
        Else
            t = t & "E"
        End If
        If e < 0 Then
            t = t & "-"
        Else
            t = t & "+"
        End If
        s = Str(Abs(e))
        If Len(s) < 2 Then s = "0" & s
        t = t & s
    End If
    If x < 0 Then t = "-" & t
    Return t
End Function

' __QbWhole is the decimal digits of a whole number r >= 0.
Private Function __QbWhole(r As Double) As String
    Dim e As Integer = 0
    Dim d As String
    If r < 1 Then Return "0"
    d = __QbSci(r, 17, e)
    Return d & String(e + 1 - Len(d), "0")
End Function

' __QbUsing is the cursor of one PRINT USING statement (Part 0 section 4.6):
' the format, the position after the last field, the literal text before the
' next field and that field. Lowering keeps it for the whole statement.
Class __QbUsing
    Public Fmt As String
    Public At As Integer
    Public Ready As Boolean
    Public Lit As String
    Public Kind As Integer
    Public EndAt As Integer
    Public Size As Integer
    Public Plus As Boolean
    Public Trail As Integer
    Public Star As Boolean
    Public Dollar As Boolean
    Public Comma As Boolean
    Public Before As Integer
    Public After As Integer
    Public HasPoint As Boolean
    Public Carets As Integer
End Class

' __QbUsingStart begins PRINT USING with the format string fmt.
Private Function __QbUsingStart(fmt As String) As __QbUsing
    Dim u As __QbUsing = New __QbUsing()
    u.Fmt = fmt
    u.At = 1
    u.Lit = ""
    Return u
End Function

' __QbUsingField parses the field that starts at position p of u.Fmt into u
' and returns True, or returns False when no field starts there (CR-E2).
' String fields: ! (Size 1), & (Size -1) and \ spaces \ (Size is its width).
' Numeric fields: an optional +, then **$, **, $$, # or .#, then # . and ,
' positions (a comma belongs to the field only before the point and before
' #, a comma or the point), then ^^^^ or ^^^^^, then a trailing + or -.
' EndAt is the position after the field.
Private Function __QbUsingField(u As __QbUsing, p As Integer) As Boolean
    Dim f As String = u.Fmt
    Dim c As String = Mid(f, p, 1)
    Dim q As Integer = p
    Dim nx As String
    u.Kind = 0
    If c = "!" OrElse c = "&" Then
        u.Kind = 2
        u.Size = 1
        If c = "&" Then u.Size = -1
        u.EndAt = p + 1
        Return True
    End If
    If c = "\" Then
        q = p + 1
        Do While Mid(f, q, 1) = " "
            q = q + 1
        Loop
        If Mid(f, q, 1) <> "\" Then Return False
        u.Kind = 2
        u.Size = q - p + 1
        u.EndAt = q + 1
        Return True
    End If
    u.Plus = (c = "+")
    If u.Plus Then q = p + 1
    u.Star = False
    u.Dollar = False
    u.Before = 0
    If Mid(f, q, 3) = "**$" Then
        u.Star = True
        u.Dollar = True
        u.Before = 3
    ElseIf Mid(f, q, 2) = "**" Then
        u.Star = True
        u.Before = 2
    ElseIf Mid(f, q, 2) = "$$" Then
        u.Dollar = True
        u.Before = 2
    ElseIf Mid(f, q, 1) <> "#" AndAlso Mid(f, q, 2) <> ".#" Then
        Return False
    End If
    q = q + u.Before
    u.After = 0
    u.HasPoint = False
    u.Comma = False
    c = Mid(f, q, 1)
    Do While c = "#" OrElse c = "." OrElse c = ","
        nx = Mid(f, q + 1, 1)
        If c = "." Then
            If u.HasPoint Then Exit Do
            u.HasPoint = True
        ElseIf c = "," Then
            If u.HasPoint OrElse (nx <> "#" AndAlso nx <> "," AndAlso nx <> ".") Then Exit Do
            u.Comma = True
            u.Before = u.Before + 1
        ElseIf u.HasPoint Then
            u.After = u.After + 1
        Else
            u.Before = u.Before + 1
        End If
        q = q + 1
        c = Mid(f, q, 1)
    Loop
    u.Carets = 0
    If Mid(f, q, 5) = "^^^^^" Then
        u.Carets = 5
    ElseIf Mid(f, q, 4) = "^^^^" Then
        u.Carets = 4
    End If
    q = q + u.Carets
    c = Mid(f, q, 1)
    u.Trail = 0
    If c = "-" Then
        u.Trail = 2
    ElseIf c = "+" AndAlso Not u.Plus Then
        u.Trail = 1
    End If
    If u.Trail > 0 Then q = q + 1
    u.Kind = 1
    u.EndAt = q
    Return True
End Function

' __QbUsingScan collects the literal text from u.At up to the next field in
' u.Lit (_ makes the next character literal) and parses that field. With
' wrap, the end of the format wraps to its start once; u.Kind stays 0 when
' the format has no field.
Private Sub __QbUsingScan(u As __QbUsing, wrap As Boolean)
    Dim p As Integer = u.At
    Dim c As String
    Dim wrapped As Boolean = False
    u.Lit = ""
    u.Kind = 0
    u.Ready = True
    Do While u.Kind = 0
        If p > Len(u.Fmt) Then
            If Not wrap OrElse wrapped Then Exit Sub
            wrapped = True
            p = 1
        ElseIf Not __QbUsingField(u, p) Then
            c = Mid(u.Fmt, p, 1)
            If c = "_" AndAlso p < Len(u.Fmt) Then
                p = p + 1
                c = Mid(u.Fmt, p, 1)
            End If
            u.Lit = u.Lit & c
            p = p + 1
        End If
    Loop
End Sub

' __QbUsingErr finds the field for the next value (kind 1 number, 2 string)
' and returns the error that value raises: 5 when the format has no field or
' a numeric field has more than 24 positions, 13 when the kinds differ, 0
' otherwise. Lowering raises it at the PRINT USING statement (CR-E1).
Private Function __QbUsingErr(u As __QbUsing, kind As Integer) As Integer
    If Not u.Ready Then __QbUsingScan u, True
    If u.Kind = 0 Then Return 5
    If u.Kind <> kind Then Return 13
    If kind = 1 AndAlso u.Before + u.After > 24 Then Return 5
    Return 0
End Function

' __QbUsingNum returns the literal text before the next field and v in that
' numeric field; __QbUsingErr has checked the field.
Private Function __QbUsingNum(u As __QbUsing, v As Double) As String
    If Not u.Ready Then __QbUsingScan u, True
    u.Ready = False
    u.At = u.EndAt
    Return u.Lit & __QbUsingFormat(u, v)
End Function

' __QbUsingStr returns the literal text before the next field and v in that
' string field: its first character, a fixed width, or all of v.
Private Function __QbUsingStr(u As __QbUsing, v As String) As String
    If Not u.Ready Then __QbUsingScan u, True
    u.Ready = False
    u.At = u.EndAt
    If u.Size < 0 Then Return u.Lit & v
    Return u.Lit & Left(v & Space(u.Size), u.Size)
End Function

' __QbUsingEnd returns the literal text after the last field up to the next
' field or the end of the format, without wrapping.
Private Function __QbUsingEnd(u As __QbUsing) As String
    __QbUsingScan u, False
    Return u.Lit
End Function

' __QbUsingFormat is v in the numeric field of u (CR-E2): rounded half away
' from zero on the Double scaled by 10 ^ After, with the sign (leading, + or
' trailing), $, thousands commas, * or space fill, a 0 before the point when
' there is room, and % before a value that does not fit. Exponent fields go
' to __QbUsingExp.
Private Function __QbUsingFormat(u As __QbUsing, v As Double) As String
    Dim neg As Boolean = v < 0
    Dim a As Double = Abs(v)
    Dim w As Integer = u.Before
    Dim sg As String = ""
    Dim tail As String = ""
    Dim scale As Double = 1
    Dim t As Double
    Dim r As Double
    Dim ds As String
    Dim ip As String
    Dim fp As String = ""
    Dim grouped As String = ""
    Dim body As String
    Dim pt As String = ""
    Dim i As Integer
    If a - a <> 0 Then Return "%" & Str(v)
    If u.Plus Then w = w + 1
    If u.Trail = 1 Then
        tail = "+"
        If neg Then tail = "-"
    ElseIf u.Trail = 2 Then
        tail = " "
        If neg Then tail = "-"
    ElseIf u.Plus Then
        sg = "+"
        If neg Then sg = "-"
    ElseIf neg Then
        sg = "-"
    End If
    If u.Carets > 0 Then Return __QbUsingExp(u, a, sg, tail, w)
    For i = 1 To u.After
        scale = scale * 10
    Next
    t = a * scale
    If t - t <> 0 Then Return "%" & Str(v)
    r = Int(t)
    If t - r >= 0.5 Then r = r + 1
    ds = __QbWhole(r)
    If u.After > 0 Then
        If Len(ds) <= u.After Then ds = String(u.After + 1 - Len(ds), "0") & ds
        ip = Left(ds, Len(ds) - u.After)
        fp = Right(ds, u.After)
    Else
        ip = ds
    End If
    If u.HasPoint Then pt = "."
    If ip = "0" Then ip = ""
    If u.Comma Then
        i = Len(ip)
        Do While i > 3
            grouped = "," & Mid(ip, i - 2, 3) & grouped
            i = i - 3
        Loop
        ip = Left(ip, i) & grouped
    End If
    body = sg
    If u.Dollar Then body = body & "$"
    If ip = "" AndAlso Len(body) < w Then ip = "0"
    body = body & ip
    If Len(body) > w Then Return "%" & body & pt & fp & tail
    If u.Star Then
        body = String(w - Len(body), "*") & body
    Else
        body = Space(w - Len(body)) & body
    End If
    Return body & pt & fp & tail
End Function

' __QbUsingExp is a (>= 0) in the exponent field of u: the first position
' holds the sign unless the field has a + or a trailing sign, the other
' positions before the point and the After positions hold digits, and the
' exponent has Carets - 2 digits. ** and $$ only count as positions here.
Private Function __QbUsingExp(u As __QbUsing, a As Double, sg As String, tail As String, w As Integer) As String
    Dim m As Integer = u.Before
    Dim sig As Integer
    Dim e As Integer = 0
    Dim d As String = "0"
    Dim body As String
    Dim ex As String
    If Not u.Plus AndAlso u.Trail = 0 AndAlso m > 0 Then m = m - 1
    sig = m + u.After
    If sig < 1 Then sig = 1
    If a > 0 Then
        d = __QbSci(a, sig, e)
        e = e - m + 1
    End If
    d = Left(d & String(sig, "0"), sig)
    body = sg & Left(d, m)
    If Len(body) < w Then body = Space(w - Len(body)) & body
    If u.HasPoint Then body = body & "."
    body = body & Mid(d, m + 1, u.After) & "E"
    If e < 0 Then
        body = body & "-"
    Else
        body = body & "+"
    End If
    ex = Str(Abs(e))
    If Len(ex) < u.Carets - 2 Then ex = String(u.Carets - 2 - Len(ex), "0") & ex
    If Len(sg) + m > w OrElse Len(ex) > u.Carets - 2 Then Return "%" & body & ex & tail
    Return body & ex & tail
End Function

' __QbStr is STR$ of a Single (digits 7) or a Double (digits 16) in a QB file
' (P4b E2): a space for a value that is not negative, else a minus sign, then
' the QB number text of the absolute value.
Private Function __QbStr(x As Double, digits As Integer) As String
    If x < 0 Then Return "-" & __QbNum(-x, digits)
    Return " " & __QbNum(x, digits)
End Function

' STR$ in QB files binds by argument type to one of these procedures (the Str
' QB list of builtins). Whole numbers keep all their digits after the sign
' position.
Private Function __QbStrI(x As Integer) As String
    If x < 0 Then Return Str(x)
    Return " " & Str(x)
End Function

Private Function __QbStrL(x As Long) As String
    If x < 0 Then Return Str(x)
    Return " " & Str(x)
End Function

Private Function __QbStrS(x As Single) As String
    Return __QbStr(x, 7)
End Function

Private Function __QbStrD(x As Double) As String
    Return __QbStr(x, 16)
End Function

' A Boolean shows as -1 or 0, the values of a QB comparison.
Private Function __QbStrB(b As Boolean) As String
    If b Then Return "-1"
    Return " 0"
End Function
