' opt_sccp_div_zero: an integer division by a variable that only sccp proves to be 0 still raises error 11 at its line
' expect-error: 11 @ 11
Function Shares(t As Integer, times As Integer) As Integer
    Dim z As Integer = 0
    Dim i As Integer
    For i = 1 To times
        If z <> 0 Then z = z - 1
    Next
    Print "before"; t
    Dim q As Integer
    q = t \ z
    Shares = q
End Function
Print Shares(12, 3)
