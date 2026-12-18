' thread_names_own: a program without threads can declare its own Thread, Channel, WaitAll, WaitAny, CpuCount, UseCores, ThreadError, ThreadBase and Parallel
Class Channel
    Public N As Integer
End Class
Class ThreadBase
    Public Label As String
End Class
Type ThreadError
    Code As Integer
End Type
Function CpuCount() As Integer
    Return 7
End Function
Sub UseCores(n As Integer)
    Print "cores " & n
End Sub
Sub WaitAll()
    Print "all"
End Sub
Sub WaitAny(n As Integer)
    Print "any " & n
End Sub
Function Twice(n As Integer) As Integer
    Return n * 2
End Function
Sub Thread(n As Integer)
    Print "thread " & n
End Sub
Sub Parallel()
    Print "par"
End Sub
Dim c As New Channel()
c.N = 3
Dim b As New ThreadBase()
b.Label = "base"
Dim e As ThreadError
e.Code = 2
Print c.N & " " & b.Label & " " & e.Code & " " & CpuCount()
UseCores 2
WaitAll
Call WaitAll()
WaitAny 1
Dim k As Integer = 5
Thread k
Thread Twice(3)
Thread(4)
Call Thread(5)
Parallel
Call Parallel()
Parallel()
