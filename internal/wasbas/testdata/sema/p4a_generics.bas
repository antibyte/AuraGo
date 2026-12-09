' p4a_generics: generic classes and procedures, inference and instance errors (Part C, task C3)
Class Box(Of T)
    Public Item As T
    Sub New(v As T)
        Item = v
    End Sub
    Function Peek() As T
        Return Item
    End Function
End Class
Class Pair(Of A, B)
    Public First As A
    Public Second As B
End Class
Class Holder(Of T)
    Public Item As T
    Function Measure() As Double
        Return Item.Area()
    End Function
End Class
Class Square
    Public Side As Double
    Function Area() As Double
        Return Side * Side
    End Function
End Class
Function Pick(Of T)(a As T, b As T) As T
    If a > b Then
        Return a
    End If
    Return b
End Function
Sub Swap(Of T)(ByRef a As T, ByRef b As T)
    Dim keep As T = a
    a = b
    b = keep
End Sub
Function Head(Of T)(xs() As T) As T
    Return xs(0)
End Function
Dim bi As New Box(Of Integer)(5)
Dim bb As Box(Of Box(Of String)) = New Box(Of Box(Of String))(New Box(Of String)("hi"))
Print bi.Peek(); bb.Peek().Peek()
Dim p As New Pair(Of Integer, String)()
p.First = 1
p.Second = "one"
Print p.First; p.Second; Pick(3, 5); Pick(2, 7.5); Pick(Of Long)(1, 2)
Dim x As Integer = 1
Dim y As Integer = 2
Swap x, y
Dim nums() As Integer = {4, 5, 6}
Print x; y; Head(nums)
Dim hs As New Holder(Of Square)()
Print hs.Measure()
Dim hi As New Holder(Of Integer)() ' expect: WB2301 @55:15
Dim b2 As Box(Of Integer, String) ' expect: WB2219 @56:11
Dim b0 As Box ' expect: WB2219 @57:11
Print Pick(1, "a") ' expect: WB2220 @58:7
