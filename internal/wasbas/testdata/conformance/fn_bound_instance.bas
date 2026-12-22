' Remove a bound method from one instance without losing another receiver.
Class Source
    Public Event Tick(n As Integer)
    Public Sub Fire(n As Integer)
        RaiseEvent Tick(n)
    End Sub
End Class
Class Listener
    Public offset As Integer
    Public Sub Accept(n As Integer)
        Print offset + n
    End Sub
End Class
Dim origin As New Source()
Dim first As New Listener()
Dim second As New Listener()
first.offset = 10
second.offset = 20
Dim selected As Listener = first
AddHandler origin.Tick, AddressOf selected.Accept
selected = second
AddHandler origin.Tick, AddressOf selected.Accept
origin.Fire(2)
RemoveHandler origin.Tick, AddressOf first.Accept
origin.Fire(3)
RemoveHandler origin.Tick, AddressOf second.Accept
origin.Fire(4)
