' proc_function_name_assign: assigning to the function name sets the result; the bare name reads it
Function SumTo(n As Integer) As Long
    Dim i As Integer
    For i = 1 To n
        SumTo = SumTo + i
    Next
End Function
Function Label(n As Integer) As String
    Label = "#"
    If n > 0 Then Label = Label & n
End Function
Print SumTo(100)
Print Label(5); Label(0)
