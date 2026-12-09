' exc_dispatch_unwind: user exceptions thrown from virtual and interface calls unwind through Finally blocks to the first matching Catch
Class AppError
    Inherits Exception
    Public Code As Integer
    Sub New(msg As String, c As Integer)
        MyBase.New(msg)
        Code = c
    End Sub
End Class
Class ParseError
    Inherits AppError
    Sub New(msg As String)
        MyBase.New("parse: " & msg, 2)
    End Sub
End Class
Interface IStep
    Function Run(n As Integer) As Integer
End Interface
Class Halver
    Implements IStep
    Overridable Function Run(n As Integer) As Integer
        If n Mod 2 = 1 Then Throw New ParseError("odd " & n)
        Return n \ 2
    End Function
End Class
Class Checked
    Inherits Halver
    Overrides Function Run(n As Integer) As Integer
        If n > 100 Then Throw New AppError("too big " & n, n \ 100)
        Try
            Return MyBase.Run(n)
        Finally
            Print "  checked " & n
        End Try
    End Function
End Class
Function Chain(s As IStep, n As Integer) As Integer
    Try
        Do While n > 1
            n = s.Run(n)
        Loop
    Finally
        Print "  chain ended at " & n
    End Try
    Return n
End Function
Sub Attempt(s As IStep, n As Integer)
    Try
        Print "result " & Chain(s, n)
    Catch pe As ParseError
        Print "parse error " & pe.Code & ": " & pe.Message
    Catch ae As AppError When ae.Code > 5
        Print "app error " & ae.Code & ": " & ae.Message
    Catch ex As Exception
        Print "other: " & ex.Message & " " & Err.Number
    End Try
End Sub
Function Guarded(s As IStep, n As Integer) As String
    Dim outcome As String = "skipped"
    Try
        If n = 0 Then Exit Try
        outcome = "half " & s.Run(n)
    Catch pe2 As ParseError
        If n > 10 Then Throw
        outcome = "caught " & n
    Finally
        Print "  guarded " & n
    End Try
    Return outcome
End Function
Attempt(New Halver(), 8)
Attempt(New Checked(), 6)
Attempt(New Checked(), 400)
Attempt(New Checked(), 900)
Print Guarded(New Halver(), 0) & ", " & Guarded(New Halver(), 4) & ", " & Guarded(New Halver(), 5)
Try
    Print Guarded(New Halver(), 11)
Catch ex2 As Exception
    Print "rethrown " & ex2.Message & " " & Err.Number
End Try
