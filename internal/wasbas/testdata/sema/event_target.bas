Event Changed(value As Integer)
Sub Wrong(value As String)
End Sub
AddHandler Changed, AddressOf Wrong
' expect: WB2011 @4:31
