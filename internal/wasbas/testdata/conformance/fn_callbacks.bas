' fn_callbacks: Sub-typed fields, parameters, results and List items hold callbacks; a Nothing callback is skipped
Dim presses As Integer
Class Button
    Public Caption As String
    Public OnPress As Sub(String)
    Sub New(c As String)
        Caption = c
    End Sub
    Sub Press()
        Dim act As Sub(String) = OnPress
        If act Is Nothing Then
            Print Caption & " does nothing"
        Else
            act(Caption)
        End If
    End Sub
End Class
Function Logger(prefix As String) As Sub(String)
    Return Sub(msg) Print prefix & msg
End Function
Function Counter(start As Integer) As Sub()
    Dim n As Integer = start
    Return Sub()
               n += 1
               Print "tick " & n
           End Sub
End Function
Sub Repeat(times As Integer, act As Sub(Integer))
    Dim i As Integer
    For i = 1 To times
        act(i)
    Next
End Sub
Dim btnGo As New Button("go")
btnGo.OnPress = Logger("log: ")
btnGo.Press()
btnGo.OnPress = Sub(s) Print UCase(s) & "!"
btnGo.Press()
Dim btnOk As New Button("ok")
btnOk.OnPress = Sub(t)
                    presses += 1
                    Print "pressed " & presses & " (" & t & ")"
                End Sub
Dim btnCancel As New Button("cancel")
Dim pads() As Button = {btnOk, btnCancel, btnOk}
For Each pad As Button In pads
    pad.Press()
Next
btnCancel.OnPress = Logger("[")
btnCancel.Press()
btnOk.OnPress = Nothing
btnOk.Press()
Dim tickA As Sub() = Counter(10)
Dim tickB As Sub() = Counter(0)
tickA()
tickA()
tickB()
tickA()
Dim collected As String
Dim gather As Sub(Integer) = Sub(k) collected &= k & ","
Repeat(3, gather)
Print "collected " & collected
Dim handlers As New List(Of Sub(String))
handlers.Add(Logger("> "))
handlers.Add(btnGo.OnPress)
Dim bump As Sub(String) = Sub(s3) presses += 1
handlers.Add(bump)
For Each hd As Sub(String) In handlers
    hd("all")
Next
Print "handlers " & handlers.Count & " pressed " & presses
