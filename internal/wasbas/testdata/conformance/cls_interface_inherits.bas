' An inherited interface member dispatches through the base interface.
Interface IBase
    Function GetValue() As Integer
End Interface
Interface IDerived
    Inherits IBase
    Function Twice() As Integer
End Interface
Class Box
    Implements IDerived
    Public Function GetValue() As Integer
        Return 21
    End Function
    Public Function Twice() As Integer
        Return 42
    End Function
End Class
Dim b As New Box
Dim d As IDerived = b
Dim a As IBase = d
Print d.GetValue(); d.Twice(); a.GetValue()
