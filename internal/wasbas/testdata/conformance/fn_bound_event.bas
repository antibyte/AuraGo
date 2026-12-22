' Handlers retain order and raising uses a snapshot of the subscribers.
Delegate Sub ChangedHandler(value As Integer)
Event Changed As ChangedHandler
Sub Report(value As Integer)
    Print "A"; value
End Sub
Sub Report(value As String)
    Print "S"; value
End Sub
Sub Second(value As Integer)
    Print "B"; value
    RemoveHandler Changed, AddressOf Report
End Sub
Dim notify As ChangedHandler = AddressOf Report
AddHandler Changed, AddressOf Second
AddHandler Changed, notify
RaiseEvent Changed(1)
RaiseEvent Changed(2)
RemoveHandler Changed, AddressOf Second
RaiseEvent Changed(3)
notify(4)
