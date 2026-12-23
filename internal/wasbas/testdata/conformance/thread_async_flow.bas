' Suspension preserves locals, cleanup, repeated reads and dependency checks.
Dim visits As Integer
Async Function NextItem(n As Integer) As Task(Of Integer)
    visits += 1
    Return n + 1
End Function

Async Function Chain(n As Integer) As Task(Of Integer)
    If n = 0 Then Return 0
    Return 1 + Await Chain(n - 1)
End Function

Async Function Accumulate() As Task(Of Integer)
    Dim total As Integer = 10
    Try
        For i As Integer = 1 To 3
            total += Await NextItem(i) + Await NextItem(10)
        Next
        Return total
    Finally
        Print "release"
    End Try
End Function

Async Function Fail() As Task(Of Integer)
    Await NextItem(10)
    Throw New Exception("retained")
End Function

Async Sub Notify()
    Print "notify"
End Sub

Dim a = Accumulate()
Dim b = Accumulate()
If Not a.Done Then Print "pending"
If Not b.Done Then Print "both pending"
a.Cancel()
Try
    Await a
Catch e As RuntimeError
    Print "cancel"; e.Number
End Try
Print Await b
Print Await b
Print visits
Dim bad = Fail()
For k As Integer = 1 To 2
    Try
        Await bad
    Catch ex As Exception
        Print ex.Message
    End Try
Next
Print Await Chain(40)
Notify()
Print "last"

Dim leftTask As Task
Dim rightTask As Task
Async Sub LeftSide()
    Await rightTask
End Sub
Async Sub RightSide()
    Await leftTask
End Sub
leftTask = LeftSide()
rightTask = RightSide()
Try
    Await leftTask
Catch cycle As ThreadError
    Print "cycle"
End Try
