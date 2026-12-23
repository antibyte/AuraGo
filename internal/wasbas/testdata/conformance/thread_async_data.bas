' A task can use an explicit thread, callback, array, TYPE and GUI on one path.
Type Pair
    x As Integer
    y As Integer
End Type

Function Background(n As Integer) As Integer
    Return n * 2
End Function

Async Function Values() As Task(Of Integer())
    Dim n = Thread Background(3)
    Dim v() As Integer = {1, 2}
    v(0) = Await n
    Return v
End Function

Async Function Sample(action As Function(Integer) As Integer) As Task(Of Pair)
    Dim p As Pair
    p.x = 2
    Dim a() As Integer = Await Values()
    p.y = action(a(0))
    Return p
End Function

Async Sub Render()
    Dim item As Pair = Await Sample(Function(n As Integer) n + 1)
    GuiSet "output", "Text", Str(item.x + item.y)
End Sub

GuiAdd "Form", "main", "Test", 0, 0, 300, 150
GuiAdd "Label", "output", "", 4, 4, 130, 24
Await Render()
Print GuiGet("output", "Text")
