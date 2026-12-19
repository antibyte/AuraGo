' ctl_select_switch: Select Case on an Integer with many constant cases uses a jump table
Function Dense(n As Integer) As String
    Select Case n
        Case 1
            Dense = "one"
        Case 2, 3
            Dense = "two-three"
        Case 5 To 7
            Dense = "five-seven"
        Case 3, 6, 9
            Dense = "dup"
        Case 9
            Dense = "nine"
        Case Else
            Dense = "other"
    End Select
End Function
Function Edge(n As Integer) As String
    Select Case n
        Case 2147483644
            Edge = "m4"
        Case 2147483645
            Edge = "m3"
        Case 2147483646
            Edge = "m2"
        Case 2147483647
            Edge = "max"
        Case Else
            Edge = "-"
    End Select
End Function
Function Low(n As Integer) As String
    Select Case n
        Case -2147483648
            Low = "min"
        Case -2147483647
            Low = "min1"
        Case -2147483646
            Low = "min2"
        Case -2147483645
            Low = "min3"
        Case Else
            Low = "-"
    End Select
End Function
Function Early(n As Integer) As Integer
    Dim r As Integer = 0
    Select Case n
        Case 0
            r = 10
        Case 1
            r = 20
            Exit Select
        Case 2
            r = 30
        Case 3
            r = 40
    End Select
    Early = r
End Function
Dim i As Integer
For i = 0 To 10
    Print i; Dense(i); " ";
Next
Print
Dim ev(6) As Integer
ev(0) = 2147483643: ev(1) = 2147483644: ev(2) = 2147483645: ev(3) = 2147483647: ev(4) = -2147483648: ev(5) = 0: ev(6) = 1
For i = 0 To 6
    Print Edge(ev(i)); Low(ev(i)); " ";
Next
Print
Print Low(-2147483644); Low(2147483647); Early(0); Early(1); Early(2); Early(3); Early(4)
