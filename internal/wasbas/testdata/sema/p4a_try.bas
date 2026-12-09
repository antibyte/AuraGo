' P4a exceptions: Try, Catch, Finally, Throw and Err
Class Oops
    Inherits Exception
    Public Code As Integer
    Sub New(n As Integer)
        MyBase.New("oops")
        Code = n
    End Sub
End Class
Class Plain
End Class
Sub Work(n As Integer)
    Try
        If n > 2 Then Throw New Oops(n)
        If n = 0 Then Exit Try
        Print n
    Catch e As Oops When e.Code > 3
        Print e.Code; Err.Number; Err.Description
        Throw
    Catch e As Exception
        Print e.Message
        Exit Try
    Finally
        Dim j As Integer
        For j = 1 To 3
            If j = 2 Then Exit For
        Next
        Print "done"
    End Try
End Sub
Function Leave() As Integer
    Try
        Leave = 1
    Finally
        Return 2 ' expect: WB2404 @35:9
    End Try
End Function
Work 1
Print Leave()
Dim k As Integer
For k = 1 To 2
    Try
        Print k
    Finally
        Exit For ' expect: WB2404 @45:9
    End Try
Next
Try
    Throw New Plain() ' expect: WB2401 @49:11
Catch p As Plain ' expect: WB2401 @50:12
    Print Err.Bogus ' expect: WB2122 @51:15
    Err.Number = 5 ' expect: WB2003 @52:5
Finally
    Exit Try ' expect: WB2404 @54:5
End Try
Throw ' expect: WB2402 @56:1
GoTo inside ' expect: WB2403 @57:1
Try
inside:
    Print 1
Catch
End Try
