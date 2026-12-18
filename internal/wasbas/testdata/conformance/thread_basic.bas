' thread_basic: results, a copied object cycle, a global snapshot, a Sub thread, failure through Try, Cancel, WaitAll and WaitAny
Class Node
    Public Value As Integer
    Public Link As Node
End Class
Dim Scale As Integer = 3
Function SumTo(n As Long) As Long
    Dim s As Long = 0
    Dim i As Long
    For i = 1 To n
        s += i
    Next
    Return s
End Function
Function Scaled(x As Integer) As Integer
    Return x * Scale
End Function
Function RingSum(head As Node) As Integer
    Dim s As Integer = 0
    Dim p As Node = head
    Do
        s += p.Value
        p.Value = 0
        p = p.Link
    Loop Until p Is head
    Return s
End Function
Function Divide(a As Integer, b As Integer) As Integer
    Return a \ b
End Function
Sub Quiet(n As Integer)
    Dim k As Integer = n * 2
End Sub
Dim a = Thread SumTo(1000)
Dim b = Thread SumTo(2000)
Print "sums " & a.Result & " " & b.Result
Dim c = Thread Scaled(7)
Scale = 100
Print "scaled " & c.Result & " main " & Scale
Dim n1 As New Node()
Dim n2 As New Node()
n1.Value = 5
n2.Value = 8
n1.Link = n2
n2.Link = n1
Dim r = Thread RingSum(n1)
Print "ring " & r.Result & " original " & n1.Value + n2.Value
Dim q = Thread Quiet(4)
Print "sub " & q.Result
Dim d = Thread Divide(1, 0)
Try
    Print d.Result
Catch e As ThreadError
    Print "thread error " & e.Number & " line " & e.Line & " " & e.Message
End Try
Dim x = Thread SumTo(50)
x.Cancel()
Try
    Print x.Result
Catch e As RuntimeError
    Print "cancelled " & e.Number & " line " & e.Line & " " & e.Message
End Try
Dim w1 = Thread SumTo(10)
Dim w2 = Thread SumTo(20)
WaitAll w1, w2
Print "waitall " & w1.Done & " " & w2.Done & " " & w1.Result + w2.Result
Dim only = Thread SumTo(3)
Print "waitany " & WaitAny(only) & " " & only.Result
