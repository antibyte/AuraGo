' exc_line_prelude: errors raised inside the prelude collections file report that file and its lines in RuntimeError
Dim piles As New Stack(Of Integer)
Dim xs As New List(Of Integer)
Dim n As Integer
Dim popLine As Integer
Try
    n = piles.Pop()
Catch e As RuntimeError
    popLine = e.Line
    Print e.Number & " from " & e.File
End Try
Try
    n = xs(3)
Catch e As RuntimeError
    Print e.Number & " from " & e.File
    If popLine > 0 And e.Line > 0 And e.Line <> popLine Then Print "two prelude lines"
End Try
Print "done " & n
