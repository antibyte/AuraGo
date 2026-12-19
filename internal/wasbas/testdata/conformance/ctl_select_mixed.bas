' ctl_select_mixed: tables with a chain behind them, other subject types, Else and Enum
Enum Color
    Red
    Green
    Blue
    Gold
    Pink
End Enum
Dim hits As Integer
Function Probe(v As Integer) As Integer
    hits = hits + 1
    Probe = v
End Function
Function Mixed(n As Integer) As String
    Select Case n
        Case 10
            Mixed = "a"
        Case 11
            Mixed = "b"
        Case 12
            Mixed = "c"
        Case 13
            Mixed = "d"
        Case Probe(20), 21
            Mixed = "probe"
        Case Is > 100
            Mixed = "big"
        Case 14
            Mixed = "late"
    End Select
End Function
Function Small(b As Byte) As String
    Select Case b
        Case 250
            Small = "250"
        Case 251
            Small = "251"
        Case 252
            Small = "252"
        Case 253 To 255
            Small = "hi"
        Case Else
            Small = "-"
    End Select
End Function
Function Shade(c As Color) As String
    Select Case c
        Case Color.Red
            Shade = "red"
        Case Color.Green
            Shade = "green"
        Case Color.Blue
            Shade = "blue"
        Case Color.Gold
            Shade = "gold"
    End Select
End Function
Dim i As Integer
Dim mv(7) As Integer
mv(0) = 9: mv(1) = 10: mv(2) = 13: mv(3) = 14: mv(4) = 20: mv(5) = 21: mv(6) = 101: mv(7) = 5
For i = 0 To 7
    Print "[" & Mixed(mv(i)) & "]";
Next
Print hits
For i = 248 To 255
    Print Small(CByte(i)); " ";
Next
Print
Print Shade(Color.Red); Shade(Color.Gold); Shade(Color.Pink); "|"
