' cls_iface_basic: unrelated classes implement one interface; calls through it reach each class
Interface IGreeter
    Function Greet(who As String) As String
    Sub Wave(times As Integer)
End Interface
Class English
    Implements IGreeter
    Function Greet(who As String) As String
        Return "hello " & who
    End Function
    Sub Wave(times As Integer)
        Print "waves " & times
    End Sub
End Class
Class Pirate
    Implements IGreeter
    Public Ship As String = "pearl"
    Function Greet(who As String) As String
        Return "ahoy " & who & " from the " & Ship
    End Function
    Sub Wave(times As Integer)
        Dim i As Integer
        For i = 1 To times
            Print "arr";
        Next
        Print
    End Sub
End Class
Sub Meet(g As IGreeter, who As String)
    Print g.Greet(who)
    g.Wave 2
End Sub
Dim e As New English
Dim p As New Pirate
Meet e, "ann"
Meet p, "bob"
Dim g1 As IGreeter = p
Dim g2 As IGreeter = p
Print "same: " & (g1 Is g2) & " " & (g1 Is e)
g1 = Nothing
Print "cleared: " & (g1 Is Nothing)
