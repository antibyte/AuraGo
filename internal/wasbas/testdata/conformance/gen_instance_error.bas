' gen_instance_error: a runtime error inside a generic instance reports the line of the template statement
' expect-error: 9 @ 6
Class Grid(Of T)
    Private cells(3) As T
    Sub Store(i As Integer, v As T)
        cells(i) = v
    End Sub
    Function Fetch(i As Integer) As T
        Return cells(i)
    End Function
End Class
Dim g As New Grid(Of String)
g.Store(1, "one")
Print "got " & g.Fetch(1)
Dim h As New Grid(Of Double)
h.Store(3, 2.5)
Print "got " & h.Fetch(3)
h.Store(4, 1)
Print "never"
