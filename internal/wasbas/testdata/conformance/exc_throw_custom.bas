' exc_throw_custom: user exception classes with fields and an overridden Message
Class GameError
    Inherits Exception
    Public Level As Integer
    Sub New(msg As String, lvl As Integer)
        MyBase.New(msg)
        Level = lvl
    End Sub
End Class
Class OutOfFuel
    Inherits GameError
    Sub New()
        MyBase.New("fuel", 3)
    End Sub
    Overrides ReadOnly Property Message As String
        Get
            Return "out of fuel at level " & Level
        End Get
    End Property
End Class
Sub Fly(stage As Integer)
    If stage = 1 Then Throw New GameError("crash", 2)
    If stage = 2 Then Throw New OutOfFuel()
    If stage = 3 Then Throw New Exception("generic")
    Print "flying " & stage
End Sub
Dim s As Integer
For s = 0 To 3
    Try
        Fly(s)
    Catch f As OutOfFuel
        Print "fuel: " & f.Message & " (" & f.Level & ")"
    Catch g As GameError
        Print "game: " & g.Message & " level " & g.Level
    Catch x As Exception
        Dim ge As GameError = TryCast(x, GameError)
        Print "other: " & x.Message & " " & (ge Is Nothing) & " " & Err.Number
    End Try
Next
Dim boxed As Exception = New OutOfFuel()
Print boxed.Message
