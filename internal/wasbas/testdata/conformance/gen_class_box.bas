' gen_class_box: each type argument gives an ordinary class with its own members and its own Shared field
Class Box(Of T)
    Public Shared Made As Integer
    Private held As T
    Sub New(v As T)
        held = v
        Made += 1
    End Sub
    Public Property Content As T
        Get
            Return held
        End Get
        Set(value As T)
            held = value
        End Set
    End Property
    Function Describe() As String
        Return "[" & held & "] made " & Made
    End Function
    Function Copied(other As Box(Of T)) As Box(Of T)
        Return New Box(Of T)(other.Content)
    End Function
End Class
Dim bi As Box(Of Integer) = New Box(Of Integer)(7)
Dim bs As New Box(Of String)("seven")
Dim bd As Box(Of Double) = New Box(Of Double)(0.5)
Print bi.Describe()
Print bs.Describe()
Print bd.Describe()
bi.Content = bi.Content * 6
bs.Content &= "!"
bd.Content += 2
Print bi.Content & " " & bs.Content & " " & bd.Content
Dim bi2 As Box(Of Integer) = bi.Copied(New Box(Of Integer)(9))
Print bi2.Describe() & " / " & bs.Describe()
Print "shared " & bi.Made & " " & bs.Made & " " & bd.Made
