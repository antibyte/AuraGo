' Await preserves typed results and continuations across a worker call.
Async Function DoubleValue(value As Integer) As Task(Of Integer)
    Return value * 2
End Function
Async Function Compute(value As Integer) As Task(Of Integer)
    Return Await DoubleValue(value) + 1
End Function
Dim pending As Task(Of Integer) = Compute(21)
Print "started"
Print Await pending
Print Await DoubleValue(4)
Async Function Divide(x As Integer) As Task(Of Integer)
    Return 8 \ x
End Function
Dim failed = Divide(0)
Try
    Print Await failed
Catch e As ThreadError
    Print "worker failure"
End Try
Dim stopped = DoubleValue(5)
stopped.Cancel()
Try
    Print Await stopped
Catch e As RuntimeError
    Print "cancelled"
End Try
