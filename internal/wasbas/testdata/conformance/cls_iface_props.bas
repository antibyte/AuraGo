' cls_iface_props: interface properties implemented by an auto-property and by full properties
Interface IHasTitle
    Property Title As String
    ReadOnly Property Size As Integer
End Interface
Class Book
    Implements IHasTitle
    Public Property Title As String = "untitled"
    Public Pages As Integer = 100
    Public ReadOnly Property Size As Integer
        Get
            Return Pages
        End Get
    End Property
End Class
Class Song
    Implements IHasTitle
    Private mT As String
    Public Property Title As String
        Get
            Return "~" & mT & "~"
        End Get
        Set(value As String)
            mT = UCase(value)
        End Set
    End Property
    Public ReadOnly Property Size As Integer
        Get
            Return Len(mT)
        End Get
    End Property
End Class
Sub Retitle(h As IHasTitle, t As String)
    Print "before: " & h.Title & " (" & h.Size & ")"
    h.Title = t
    Print "after: " & h.Title & " (" & h.Size & ")"
End Sub
Dim b As New Book
Retitle b, "Dune"
Print "book field: " & b.Title
Retitle New Song(), "tune"
