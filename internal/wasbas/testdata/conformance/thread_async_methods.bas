' Async methods, delegates and virtual calls keep their receivers across Await.
Dim calls As Integer
Class Meter
    Public amount As Integer

    Public Async Function Add(n As Integer) As Task(Of Meter)
        Me.amount += n
        calls += 1
        Return Me
    End Function

    Public Async Function Twice(Of T)(item As T) As Task(Of T)
        Dim pending As Task(Of Meter) = Me.Add(2)
        Dim same = Await pending
        If same Is Me Then Print "identity"
        Await Me.Add(3)
        Return item
    End Function
End Class

Namespace Helpers.IO
    Public Async Function Pass(Of A)(x As A) As Task(Of A)
        Return x
    End Function
End Namespace

Async Sub Announce(m As Meter)
    Dim word = Await m.Twice("ready")
    Print Await Helpers.IO.Pass(word)
End Sub

Async Function Flush() As Task
    Print "flushed"
End Function

Dim obj As New Meter()
Dim started As Task = Announce(obj)
Print "start"
Await started
Print obj.amount
Print calls
Await Flush()

Delegate Sub Notice(n As Integer)
Event Click As Notice
Async Sub Update(n As Integer)
    Dim lastValue = Await Helpers.IO.Pass(n)
    Print lastValue
End Sub
AddHandler Click, AddressOf Update
RaiseEvent Click(23)
RemoveHandler Click, AddressOf Update
RaiseEvent Click(11)
Print "queued"

Namespace Services.Model
    Public Interface Source(Of U)
        Function Fetch(Of X)(key As U, fallback As X) As Task(Of X)
    End Interface
    Public Class BaseStore
        Implements Source(Of String)
        Public Overridable Async Function Fetch(Of T)(key As String, fallback As T) As Task(Of T)
            Return Await Helpers.IO.Pass(fallback)
        End Function
    End Class
    Public Class Store
        Inherits BaseStore
        Public Overrides Async Function Fetch(Of T)(key As String, fallback As T) As Task(Of T)
            Print key
            Return Await MyBase.Fetch(Of T)(key, fallback)
        End Function
    End Class
End Namespace
Dim store As Services.Model.Source(Of String) = New Services.Model.Store()
Print Await store.Fetch("virtual", 32)
