' tool_sub: Tool Sub and Tool Function with When trigger words, member tools, and plain names Tool and When
Tool Sub Plain(a As String)
    Print a
End Sub
Tool Sub Open(target As String) When "öffne", "open"
    Print target
End Sub
Public Tool Sub Take(item As String) When "take", "pick up"
    Print item
End Sub
Tool Function Ask(q As String) As String When "ask"
    Return q
End Function
Class Door
    Public Tool Sub Knock(times As Integer) When "knock"
        Print times
    End Sub
    Tool Sub Hide()
    End Sub
End Class
Sub Tool(x As Integer)
    Print x
End Sub
Dim when As Integer = 3
Tool(when)
